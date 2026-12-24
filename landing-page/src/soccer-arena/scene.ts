import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ARENA_DIM, getArenaDimForMode } from './physics';
import { normalizeArenaBackdrop, resolveRobotHex } from './types';
import type {
  ArenaBackdropId,
  ArenaDimensions,
  CameraMode,
  GameMode,
  MatchState,
  PlayerSlot,
  RobotColor,
  RobotState,
} from './types';

export type GraphicsQuality = 'high' | 'fast';

const BACKDROP_ASPECT = 1000 / 524;
const arenaBackdropImageCache = new Map<ArenaBackdropId, HTMLImageElement>();
const arenaBackdropPending = new Map<ArenaBackdropId, Set<(img: HTMLImageElement) => void>>();

function loadArenaBackdropImage(
  id: ArenaBackdropId,
  onLoad: (img: HTMLImageElement) => void,
): void {
  const safeId = normalizeArenaBackdrop(id) ?? 'winter';
  const cached = arenaBackdropImageCache.get(safeId);
  if (cached) {
    onLoad(cached);
    return;
  }
  let listeners = arenaBackdropPending.get(safeId);
  if (listeners) {
    listeners.add(onLoad);
    return;
  }
  listeners = new Set([onLoad]);
  arenaBackdropPending.set(safeId, listeners);

  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    arenaBackdropImageCache.set(safeId, img);
    const cbs = arenaBackdropPending.get(safeId);
    arenaBackdropPending.delete(safeId);
    if (cbs) {
      for (const cb of cbs) cb(img);
    }
  };
  img.onerror = () => {
    arenaBackdropPending.delete(safeId);
  };
  const base = (import.meta.env?.BASE_URL as string | undefined) || '/';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  img.src = `${cleanBase}arena-bg/${safeId}.webp?v=3`;
}

function applyBackdropCoverMapping(tex: THREE.Texture, viewW: number, viewH: number): void {
  const img = tex.image as HTMLImageElement | undefined;
  const imgAspect =
    img && img.naturalWidth > 0 && img.naturalHeight > 0
      ? img.naturalWidth / img.naturalHeight
      : BACKDROP_ASPECT;
  const viewAspect = viewW / Math.max(viewH, 1);
  tex.center.set(0.5, 0.5);
  tex.offset.set(0, 0);
  if (viewAspect > imgAspect) {
    tex.repeat.set(1, imgAspect / viewAspect);
  } else {
    tex.repeat.set(viewAspect / imgAspect, 1);
  }
}

const GFX_QUALITY_STORAGE_KEY = 'eira_soccer_gfx_quality_v1';

export function getStoredGraphicsQuality(): GraphicsQuality {
  if (typeof window === 'undefined') return 'high';
  try {
    const v = window.localStorage.getItem(GFX_QUALITY_STORAGE_KEY);
    if (v === 'fast' || v === 'high') return v;
  } catch {
    // ignore
  }
  return 'high';
}

export function setStoredGraphicsQuality(quality: GraphicsQuality): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GFX_QUALITY_STORAGE_KEY, quality);
  } catch {
    // ignore
  }
}

export interface SoccerArenaSceneOptions {
  darkMode: boolean;
  cameraMode?: CameraMode;
  flippedOverhead?: boolean;
  graphicsQuality?: GraphicsQuality;
  arenaBackdrop?: ArenaBackdropId | null;
  onModelLoaded?: (loaded: boolean) => void;
  onAutoPerfDowngrade?: () => void;
}

export interface SoccerArenaSceneController {
  syncState(state: MatchState, dt: number): void;
  setCameraMode(mode: CameraMode): void;
  setFlippedOverhead(flipped: boolean): void;
  setSpectateTarget(target: PlayerSlot | 'all'): void;
  rotateChasePov(deltaYaw: number, deltaPitch: number): void;
  resetChasePov(): void;
  setTheme(darkMode: boolean): void;
  setArenaBackdrop(backdrop: ArenaBackdropId | null): void;
  setFocusMode(focused: boolean): void;
  setGraphicsQuality(quality: GraphicsQuality): void;
  resize(): void;
  dispose(): void;
}

interface RobotVisual {
  color: RobotColor;
  armColor: RobotColor;
  labelText: string;
  root: THREE.Group;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelCtx: CanvasRenderingContext2D | null;
  labelTexture: THREE.CanvasTexture;
  readySprite: THREE.Sprite;
  ringMat: THREE.MeshBasicMaterial;
  boostRing: THREE.Mesh;
  boostRingMat: THREE.MeshBasicMaterial;
  boostGlow: number;
  prevWheelL: number;
  prevWheelR: number;
  modelSlot: THREE.Group;
  bodyPlaMats: THREE.MeshStandardMaterial[];
  armPlaMats: THREE.MeshStandardMaterial[];
  proceduralChassisMat: THREE.MeshStandardMaterial | null;
  proceduralScoopMat: THREE.MeshStandardMaterial | null;
  proceduralRimMat: THREE.MeshStandardMaterial | null;
  leftWheel: THREE.Object3D | null;
  rightWheel: THREE.Object3D | null;
  wheelSpinAxis: 'x' | 'z';
  hasGlb: boolean;
}

interface GoalVisual {
  group: THREE.Group;
  postMat: THREE.MeshStandardMaterial;
  netMat: THREE.MeshStandardMaterial;
  floorMat: THREE.MeshStandardMaterial;
}

interface PitchTextureController {
  texture: THREE.CanvasTexture;
  setGoalGlowMode: (mode: GameMode) => void;
  setArenaTheme: (theme: ArenaBackdropId | null) => void;
}

interface ArenaThemeVisual {
  floorInner: string;
  floorOuter: string;
  lineColor: string;
  creaseLeftColor: string;
  creaseRightColor: string;
  wallColor: number;
  wallRoughness: number;
  wallMetalness: number;
  baseColor: number;
  railColor: number;
  railEmissive: number;
  rimLightColor: number;
}

const DEFAULT_ARENA_THEME_VISUAL: ArenaThemeVisual = {
  floorInner: '#14335c',
  floorOuter: '#0b1e38',
  lineColor: 'rgba(241, 245, 249, 0.88)',
  creaseLeftColor: 'rgba(241, 245, 249, 0.88)',
  creaseRightColor: 'rgba(241, 245, 249, 0.88)',
  wallColor: 0x1e293b,
  wallRoughness: 0.48,
  wallMetalness: 0.35,
  baseColor: 0x0f172a,
  railColor: 0x38bdf8,
  railEmissive: 0x38bdf8,
  rimLightColor: 0x60a5fa,
};

const ARENA_THEME_VISUALS: Record<ArenaBackdropId, ArenaThemeVisual> = {
  winter: {
    floorInner: '#13345e',
    floorOuter: '#081a36',
    lineColor: 'rgba(235, 248, 255, 0.92)',
    creaseLeftColor: 'rgba(186, 230, 253, 0.94)',
    creaseRightColor: 'rgba(186, 230, 253, 0.94)',
    wallColor: 0x8ea8c4,
    wallRoughness: 0.58,
    wallMetalness: 0.15,
    baseColor: 0x1b2d45,
    railColor: 0x67e8f9,
    railEmissive: 0x38bdf8,
    rimLightColor: 0x7dd3fc,
  },
  volcano: {
    floorInner: '#1e171b',
    floorOuter: '#0e0b0f',
    lineColor: 'rgba(248, 236, 224, 0.86)',
    creaseLeftColor: 'rgba(248, 113, 113, 0.92)',
    creaseRightColor: 'rgba(251, 146, 60, 0.92)',
    wallColor: 0x2b1d1c,
    wallRoughness: 0.78,
    wallMetalness: 0.22,
    baseColor: 0x160d0e,
    railColor: 0xf97316,
    railEmissive: 0xea580c,
    rimLightColor: 0xfb923c,
  },
  forest: {
    floorInner: '#122324',
    floorOuter: '#081214',
    lineColor: 'rgba(236, 253, 245, 0.88)',
    creaseLeftColor: 'rgba(34, 211, 238, 0.92)',
    creaseRightColor: 'rgba(251, 191, 36, 0.92)',
    wallColor: 0x1f362d,
    wallRoughness: 0.62,
    wallMetalness: 0.32,
    baseColor: 0x0d1b16,
    railColor: 0x34d399,
    railEmissive: 0x10b981,
    rimLightColor: 0x34d399,
  },
  summer: {
    floorInner: '#15304a',
    floorOuter: '#0a1b2e',
    lineColor: 'rgba(248, 250, 252, 0.9)',
    creaseLeftColor: 'rgba(56, 189, 248, 0.94)',
    creaseRightColor: 'rgba(251, 191, 36, 0.94)',
    wallColor: 0x35506b,
    wallRoughness: 0.44,
    wallMetalness: 0.38,
    baseColor: 0x12263a,
    railColor: 0x22d3ee,
    railEmissive: 0x06b6d4,
    rimLightColor: 0xfbbf24,
  },
  galaxy: {
    floorInner: '#0e1d3b',
    floorOuter: '#040a18',
    lineColor: 'rgba(226, 244, 255, 0.9)',
    creaseLeftColor: 'rgba(56, 189, 248, 0.95)',
    creaseRightColor: 'rgba(251, 191, 36, 0.94)',
    wallColor: 0x26354d,
    wallRoughness: 0.34,
    wallMetalness: 0.56,
    baseColor: 0x091326,
    railColor: 0x38bdf8,
    railEmissive: 0x0ea5e9,
    rimLightColor: 0x7dd3fc,
  },
};

function getArenaThemeVisual(theme: ArenaBackdropId | null): ArenaThemeVisual {
  const safeTheme = normalizeArenaBackdrop(theme);
  return safeTheme ? ARENA_THEME_VISUALS[safeTheme] : DEFAULT_ARENA_THEME_VISUAL;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createRoundedRectShape(halfX: number, halfY: number, radius: number): THREE.Shape {
  const r = Math.min(radius, halfX, halfY);
  const s = new THREE.Shape();
  s.moveTo(-halfX + r, -halfY);
  s.lineTo(halfX - r, -halfY);
  s.absarc(halfX - r, -halfY + r, r, -Math.PI / 2, 0, false);
  s.lineTo(halfX, halfY - r);
  s.absarc(halfX - r, halfY - r, r, 0, Math.PI / 2, false);
  s.lineTo(-halfX + r, halfY);
  s.absarc(-halfX + r, halfY - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-halfX, -halfY + r);
  s.absarc(-halfX + r, -halfY + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/**
 * Build one continuous curved stadium wall half (top half: y >= goalHalfZ, or bottom half: y <= -goalHalfZ)
 * with smooth outer & inner corner arcs and clean goal-post openings.
 */
function createHalfOvalWallShape(
  innerHalfX: number,
  innerHalfY: number,
  innerRadius: number,
  wallThick: number,
  goalHalfY: number,
  isTopHalf: boolean,
): THREE.Shape {
  const sgn = isTopHalf ? 1 : -1;
  const outerHalfX = innerHalfX + wallThick;
  const outerHalfY = innerHalfY + wallThick;
  const outerRadius = innerRadius + wallThick;
  const ix = innerHalfX - innerRadius;
  const iy = innerHalfY - innerRadius;

  const shape = new THREE.Shape();
  if (isTopHalf) {
    // Inner edge from left goal post -> left-top arc -> top straight -> right-top arc -> right goal post
    shape.moveTo(-innerHalfX, goalHalfY);
    shape.lineTo(-innerHalfX, iy);
    shape.absarc(-ix, iy, innerRadius, Math.PI, Math.PI / 2, true);
    shape.lineTo(ix, innerHalfY);
    shape.absarc(ix, iy, innerRadius, Math.PI / 2, 0, true);
    shape.lineTo(innerHalfX, goalHalfY);

    // Step outward at right goal post, then trace outer edge back to left goal post
    shape.lineTo(outerHalfX, goalHalfY);
    shape.lineTo(outerHalfX, iy);
    shape.absarc(ix, iy, outerRadius, 0, Math.PI / 2, false);
    shape.lineTo(-ix, outerHalfY);
    shape.absarc(-ix, iy, outerRadius, Math.PI / 2, Math.PI, false);
    shape.lineTo(-outerHalfX, goalHalfY);
    shape.closePath();
  } else {
    // Mirror for bottom half (y <= -goalHalfY)
    shape.moveTo(-innerHalfX, sgn * goalHalfY);
    shape.lineTo(-innerHalfX, -iy);
    shape.absarc(-ix, -iy, innerRadius, Math.PI, Math.PI * 1.5, false);
    shape.lineTo(ix, -innerHalfY);
    shape.absarc(ix, -iy, innerRadius, Math.PI * 1.5, Math.PI * 2, false);
    shape.lineTo(innerHalfX, sgn * goalHalfY);

    shape.lineTo(outerHalfX, sgn * goalHalfY);
    shape.lineTo(outerHalfX, -iy);
    shape.absarc(ix, -iy, outerRadius, Math.PI * 2, Math.PI * 1.5, true);
    shape.lineTo(-ix, -outerHalfY);
    shape.absarc(-ix, -iy, outerRadius, Math.PI * 1.5, Math.PI, true);
    shape.lineTo(-outerHalfX, sgn * goalHalfY);
    shape.closePath();
  }

  return shape;
}

function drawErovoutikaGearE(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  alpha = 0.9,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alpha;

  // 1. 8-tooth metallic robotics gear silhouette
  const teeth = 8;
  const innerGearR = outerR * 0.76;
  const toothTipR = outerR;
  const step = (Math.PI * 2) / teeth;

  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step - Math.PI / 2;
    const a1 = a0 + step * 0.16;
    const a2 = a0 + step * 0.24;
    const a3 = a0 + step * 0.56;
    const a4 = a0 + step * 0.64;
    const p0x = Math.cos(a0) * innerGearR;
    const p0y = Math.sin(a0) * innerGearR;
    if (i === 0) ctx.moveTo(p0x, p0y);
    else ctx.lineTo(p0x, p0y);
    ctx.lineTo(Math.cos(a1) * innerGearR, Math.sin(a1) * innerGearR);
    ctx.lineTo(Math.cos(a2) * toothTipR, Math.sin(a2) * toothTipR);
    ctx.lineTo(Math.cos(a3) * toothTipR, Math.sin(a3) * toothTipR);
    ctx.lineTo(Math.cos(a4) * innerGearR, Math.sin(a4) * innerGearR);
  }
  ctx.closePath();

  const gearGrad = ctx.createLinearGradient(-outerR, -outerR, outerR, outerR);
  gearGrad.addColorStop(0, '#cbd5e1');
  gearGrad.addColorStop(0.5, '#94a3b8');
  gearGrad.addColorStop(1, '#475569');
  ctx.fillStyle = gearGrad;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, outerR * 0.032);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
  ctx.stroke();

  // 2. Royal-blue circular robotics core
  const coreR = outerR * 0.58;
  const coreGrad = ctx.createRadialGradient(-coreR * 0.25, -coreR * 0.25, coreR * 0.1, 0, 0, coreR);
  coreGrad.addColorStop(0, '#2563eb');
  coreGrad.addColorStop(0.6, '#1d4ed8');
  coreGrad.addColorStop(1, '#0f256e');
  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, Math.PI * 2);
  ctx.fillStyle = coreGrad;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, outerR * 0.035);
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  // 3. Crisp geometric white Erovoutika "E" with robotics circuit bar
  const eW = coreR * 0.96;
  const eH = coreR * 1.04;
  const barH = eH * 0.22;
  const stemW = eW * 0.28;
  const left = -eW * 0.48;
  const top = -eH * 0.5;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(left, top, stemW, eH);
  ctx.fillRect(left, top, eW, barH);
  ctx.fillRect(left, -barH * 0.5, eW * 0.86, barH);
  ctx.fillRect(left, top + eH - barH, eW, barH);

  // Small cyan circuit node at the end of the middle bar
  ctx.beginPath();
  ctx.arc(left + eW * 0.94, 0, barH * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();

  ctx.restore();
}

function drawCurvedArcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  faceInward: boolean,
): void {
  const chars = text.split('');
  if (chars.length === 0) return;
  const totalAngle = endAngle - startAngle;
  const step = chars.length > 1 ? totalAngle / (chars.length - 1) : 0;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) {
    const angle = startAngle + step * i;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle + (faceInward ? -Math.PI / 2 : Math.PI / 2));
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

function createPitchTexture(): PitchTextureController {
  const w = 1200;
  const h = 800;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  if (!ctx) {
    return {
      texture,
      setGoalGlowMode: () => {},
      setArenaTheme: () => {},
    };
  }

  let currentMode: GameMode = '1v1-cpu';
  let currentTheme: ArenaBackdropId | null = null;
  let officialFullLogo: HTMLImageElement | null = null;
  let officialGearEmblem: HTMLImageElement | null = null;

  const paintThemeBackdropDetails = (theme: ArenaBackdropId | null) => {
    if (theme === 'winter') {
      // Frosted snow-drift & icy rim crust along perimeter + subtle rink scuff lines
      ctx.save();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.1)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 16; i++) {
        const sx = 120 + ((i * 193) % (w - 240));
        const sy = 90 + ((i * 137) % (h - 180));
        ctx.beginPath();
        ctx.arc(sx, sy, 38 + (i % 4) * 14, i * 0.4, i * 0.4 + 1.1);
        ctx.stroke();
      }
      // Translucent snow drifts hugging all 4 rounded corners
      const frostSpots = [
        [75, 75, 190],
        [w - 75, 75, 190],
        [75, h - 75, 190],
        [w - 75, h - 75, 190],
        [w / 2, 16, 220],
        [w / 2, h - 16, 220],
      ];
      for (const [fx, fy, fr] of frostSpots) {
        const fg = ctx.createRadialGradient(fx, fy, 10, fx, fy, fr);
        fg.addColorStop(0, 'rgba(224, 242, 254, 0.34)');
        fg.addColorStop(0.55, 'rgba(147, 197, 253, 0.12)');
        fg.addColorStop(1, 'rgba(147, 197, 253, 0)');
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, w, h);
      }
      // Tiny ice-crystal sparkles near edges
      ctx.fillStyle = 'rgba(240, 249, 255, 0.55)';
      for (let i = 0; i < 42; i++) {
        const px = 28 + ((i * 271) % (w - 56));
        const py = i % 2 === 0 ? 18 + ((i * 29) % 58) : h - 18 - ((i * 31) % 58);
        ctx.beginPath();
        ctx.arc(px, py, 1.5 + (i % 3) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (theme === 'volcano') {
      // Molten lava rim fissures & glowing embers around the basalt edge
      ctx.save();
      const lavaSpots = [
        [95, 80, 175],
        [w - 95, 80, 175],
        [95, h - 80, 175],
        [w - 95, h - 80, 175],
      ];
      for (const [lx, ly, lr] of lavaSpots) {
        const lg = ctx.createRadialGradient(lx, ly, 8, lx, ly, lr);
        lg.addColorStop(0, 'rgba(249, 115, 22, 0.34)');
        lg.addColorStop(0.5, 'rgba(220, 38, 38, 0.14)');
        lg.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = lg;
        ctx.fillRect(0, 0, w, h);
      }
      // Glowing magma crack veins along top & bottom edges
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
      ctx.lineWidth = 2.5;
      const veins = [
        [140, 24, 185, 58, 225, 44],
        [w - 150, 24, w - 195, 62, w - 245, 52],
        [160, h - 24, 210, h - 64, 258, h - 48],
        [w - 160, h - 24, w - 215, h - 60, w - 265, h - 46],
      ];
      for (const [x0, y0, x1, y1, x2, y2] of veins) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      // Warm glowing embers
      ctx.fillStyle = 'rgba(253, 186, 116, 0.65)';
      for (let i = 0; i < 36; i++) {
        const ex = 40 + ((i * 223) % (w - 80));
        const ey = i % 2 === 0 ? 16 + ((i * 19) % 52) : h - 16 - ((i * 23) % 52);
        ctx.beginPath();
        ctx.arc(ex, ey, 1.4 + (i % 2), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (theme === 'forest') {
      // Subtle diagonal tech-carbon weave + mossy emerald corner accents & fireflies
      ctx.save();
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.06)';
      ctx.lineWidth = 1;
      for (let d = -h; d < w + h; d += 26) {
        ctx.beginPath();
        ctx.moveTo(d, 0);
        ctx.lineTo(d + h * 0.6, h);
        ctx.stroke();
      }
      const mossSpots = [
        [70, 70, 185],
        [w - 70, 70, 185],
        [70, h - 70, 185],
        [w - 70, h - 70, 185],
      ];
      for (const [mx, my, mr] of mossSpots) {
        const mg = ctx.createRadialGradient(mx, my, 8, mx, my, mr);
        mg.addColorStop(0, 'rgba(16, 185, 129, 0.28)');
        mg.addColorStop(0.55, 'rgba(5, 150, 105, 0.12)');
        mg.addColorStop(1, 'rgba(5, 150, 105, 0)');
        ctx.fillStyle = mg;
        ctx.fillRect(0, 0, w, h);
      }
      // Gentle aqua & warm gold fireflies around the outer perimeter
      for (let i = 0; i < 34; i++) {
        const fx = 36 + ((i * 251) % (w - 72));
        const fy = i % 2 === 0 ? 18 + ((i * 29) % 56) : h - 18 - ((i * 31) % 56);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(253, 224, 71, 0.7)' : 'rgba(110, 231, 183, 0.65)';
        ctx.beginPath();
        ctx.arc(fx, fy, 1.8 + (i % 2) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (theme === 'summer') {
      // Sunlit deck weave + turquoise left & warm sunset-gold right corner flares
      ctx.save();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.06)';
      ctx.lineWidth = 1;
      for (let d = -h; d < w + h; d += 28) {
        ctx.beginPath();
        ctx.moveTo(d, 0);
        ctx.lineTo(d + h * 0.55, h);
        ctx.stroke();
      }
      const leftSun = ctx.createRadialGradient(85, 85, 10, 85, 85, 220);
      leftSun.addColorStop(0, 'rgba(34, 211, 238, 0.28)');
      leftSun.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = leftSun;
      ctx.fillRect(0, 0, w / 2, h);

      const rightSun = ctx.createRadialGradient(w - 85, 85, 10, w - 85, 85, 230);
      rightSun.addColorStop(0, 'rgba(251, 191, 36, 0.26)');
      rightSun.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = rightSun;
      ctx.fillRect(w / 2, 0, w / 2, h);
      ctx.restore();
    } else if (theme === 'galaxy') {
      // Deep-space sapphire & solar-gold corner nebula glows + orbital telemetry rings + starlight specks
      ctx.save();
      const leftNebula = ctx.createRadialGradient(90, 90, 12, 90, 90, 235);
      leftNebula.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
      leftNebula.addColorStop(0.55, 'rgba(14, 165, 233, 0.08)');
      leftNebula.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = leftNebula;
      ctx.fillRect(0, 0, w / 2, h);

      const rightNebula = ctx.createRadialGradient(w - 90, h - 90, 12, w - 90, h - 90, 235);
      rightNebula.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
      rightNebula.addColorStop(0.55, 'rgba(245, 158, 11, 0.08)');
      rightNebula.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = rightNebula;
      ctx.fillRect(w / 2, 0, w / 2, h);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.11)';
      ctx.lineWidth = 1.25;
      for (const r of [195, 310, 435]) {
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let i = 0; i < 44; i++) {
        const sx = 36 + ((i * 239) % (w - 72));
        const sy = i % 2 === 0 ? 18 + ((i * 29) % 58) : h - 18 - ((i * 31) % 58);
        ctx.fillStyle = i % 4 === 0 ? 'rgba(253, 224, 71, 0.72)' : 'rgba(224, 242, 254, 0.65)';
        ctx.beginPath();
        ctx.arc(sx, sy, 1.1 + (i % 3) * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  };

  // Helper to paint all pitch markings + themed deck details + official Erovoutika gear emblem & full logo cleanly
  const renderPitch = () => {
    const tv = getArenaThemeVisual(currentTheme);
    const is3v3 =
      currentMode === '3v3-cpu' || currentMode === '2v2-cpu' || currentMode === '5v5-cpu';
    const leftRgb = is3v3 ? '56, 189, 248' : '240, 90, 26';
    const rightRgb = is3v3 ? '240, 90, 26' : '56, 189, 248';

    // Theme-matched stadium floor base
    const grad = ctx.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, w * 0.65);
    grad.addColorStop(0, tv.floorInner);
    grad.addColorStop(1, tv.floorOuter);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle calibration grid
    ctx.strokeStyle =
      currentTheme === 'volcano'
        ? 'rgba(251, 146, 60, 0.09)'
        : currentTheme === 'forest'
          ? 'rgba(52, 211, 153, 0.09)'
          : currentTheme === 'galaxy'
            ? 'rgba(96, 165, 250, 0.11)'
            : 'rgba(148, 197, 255, 0.11)';
    ctx.lineWidth = 1;
    const step = 40;
    for (let x = 0; x <= w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const pad = 22;
    paintThemeBackdropDetails(currentTheme);

    // Dynamic team-side floor glow accents near goals (matches 1v1 Orange/Blue and 3v3 Blue/Orange)
    const leftGlow = ctx.createRadialGradient(40, h / 2, 10, 40, h / 2, 230);
    leftGlow.addColorStop(0, `rgba(${leftRgb}, 0.25)`);
    leftGlow.addColorStop(1, `rgba(${leftRgb}, 0)`);
    ctx.fillStyle = leftGlow;
    ctx.fillRect(0, 0, 290, h);

    const rightGlow = ctx.createRadialGradient(w - 40, h / 2, 10, w - 40, h / 2, 230);
    rightGlow.addColorStop(0, `rgba(${rightRgb}, 0.25)`);
    rightGlow.addColorStop(1, `rgba(${rightRgb}, 0)`);
    ctx.fillStyle = rightGlow;
    ctx.fillRect(w - 290, 0, 290, h);

    // Crisp stadium-oval pitch markings
    ctx.strokeStyle = tv.lineColor;
    ctx.fillStyle = tv.lineColor;
    ctx.lineWidth = 6;

    const cornerR = (ARENA_DIM.cornerRadius / ARENA_DIM.pitchLength) * w - pad;

    // Rounded-oval outer touchline matching the 3D stadium wall
    ctx.beginPath();
    ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, Math.max(40, cornerR));
    ctx.stroke();

    // Halfway line (stops cleanly outside center circle and above bottom official Erovoutika logo)
    ctx.beginPath();
    ctx.moveTo(w / 2, pad);
    ctx.lineTo(w / 2, h / 2 - 108);
    ctx.moveTo(w / 2, h / 2 + 108);
    ctx.lineTo(w / 2, h - 118);
    ctx.stroke();

    // Center circle
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 108, 0, Math.PI * 2);
    ctx.stroke();

    // Center-circle Official Erovoutika "E" Gear Emblem
    if (
      officialGearEmblem &&
      officialGearEmblem.naturalWidth > 0 &&
      officialGearEmblem.naturalHeight > 0
    ) {
      const emblemSize = 176;
      const ew = emblemSize;
      const eh = (officialGearEmblem.naturalHeight / officialGearEmblem.naturalWidth) * ew;
      ctx.save();
      ctx.globalAlpha = 0.94;
      ctx.shadowColor = 'rgba(255, 255, 255, 0.38)';
      ctx.shadowBlur = 12;
      ctx.drawImage(officialGearEmblem, w / 2 - ew / 2, h / 2 - eh / 2, ew, eh);
      ctx.restore();
    } else {
      drawErovoutikaGearE(ctx, w / 2, h / 2, 86, 0.88);
    }

    // Left & right goal creases (semicircular hockey/soccer arcs with theme accent)
    const creaseR = 148;
    ctx.save();
    ctx.strokeStyle = tv.creaseLeftColor;
    ctx.beginPath();
    ctx.arc(pad, h / 2, creaseR, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();

    ctx.strokeStyle = tv.creaseRightColor;
    ctx.beginPath();
    ctx.arc(w - pad, h / 2, creaseR, Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();
    ctx.restore();

    // Curved "EROVOUTIKA" name hugging both goal creases
    ctx.save();
    ctx.font = '800 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillStyle = tv.lineColor;
    drawCurvedArcText(ctx, 'EROVOUTIKA', pad, h / 2, creaseR - 24, -Math.PI * 0.35, Math.PI * 0.35, false);
    drawCurvedArcText(ctx, 'EROVOUTIKA', w - pad, h / 2, creaseR - 24, Math.PI * 1.35, Math.PI * 0.65, true);
    ctx.restore();

    // Penalty spots
    ctx.save();
    ctx.fillStyle = tv.creaseLeftColor;
    ctx.beginPath();
    ctx.arc(pad + 190, h / 2, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = tv.creaseRightColor;
    ctx.beginPath();
    ctx.arc(w - pad - 190, h / 2, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Bottom sideline Official Erovoutika Logo (Gear + Robotic Arm + ROVOUTIKA)
    if (
      officialFullLogo &&
      officialFullLogo.naturalWidth > 0 &&
      officialFullLogo.naturalHeight > 0
    ) {
      const targetH = 82;
      const targetW = (officialFullLogo.naturalWidth / officialFullLogo.naturalHeight) * targetH;
      const drawX = w / 2 - targetW / 2;
      const drawY = h - pad - targetH - 6;
      ctx.save();
      // Subtle dark frosted pill backing so the official logo stays razor-sharp on all 5 arena floors
      ctx.fillStyle = 'rgba(6, 12, 24, 0.42)';
      ctx.beginPath();
      ctx.roundRect(drawX - 16, drawY + 6, targetW + 32, targetH - 12, 20);
      ctx.fill();
      ctx.shadowColor = 'rgba(248, 250, 252, 0.38)';
      ctx.shadowBlur = 6;
      ctx.globalAlpha = 0.98;
      ctx.drawImage(officialFullLogo, drawX, drawY, targetW, targetH);
      ctx.restore();
    } else {
      const brandY = h - 52;
      ctx.save();
      ctx.textBaseline = 'middle';
      const mainText = 'EROVOUTIKA';
      ctx.font = '800 28px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      const mainW = ctx.measureText(mainText).width;
      const gearR = 20;
      const totalW = gearR * 2 + 14 + mainW;
      const curX = w / 2 - totalW / 2;
      drawErovoutikaGearE(ctx, curX + gearR, brandY - 1, gearR, 0.94);
      ctx.globalAlpha = 0.88;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(mainText, curX + gearR * 2 + 14, brandY);
      ctx.restore();
    }
  };

  renderPitch();

  const fullImg = new Image();
  fullImg.crossOrigin = 'anonymous';
  fullImg.onload = () => {
    officialFullLogo = fullImg;
    renderPitch();
    texture.needsUpdate = true;
  };
  fullImg.src = `${import.meta.env.BASE_URL}erovoutika-official-logo.png`;

  const gearImg = new Image();
  gearImg.crossOrigin = 'anonymous';
  gearImg.onload = () => {
    officialGearEmblem = gearImg;
    renderPitch();
    texture.needsUpdate = true;
  };
  gearImg.src = `${import.meta.env.BASE_URL}erovoutika-gear-emblem.png`;

  return {
    texture,
    setGoalGlowMode(mode: GameMode) {
      if (currentMode === mode) return;
      currentMode = mode;
      renderPitch();
      texture.needsUpdate = true;
    },
    setArenaTheme(theme: ArenaBackdropId | null) {
      if (currentTheme === theme) return;
      currentTheme = theme;
      renderPitch();
      texture.needsUpdate = true;
    },
  };
}

function createSoccerBallTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);

  const drawPentagon = (cx: number, cy: number, r: number, color: string) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.stroke();
  };

  for (let i = 0; i < 6; i++) {
    const cx = (i + 0.5) * (w / 6);
    const cy = h * 0.5 + (i % 2 === 0 ? -18 : 18);
    drawPentagon(cx, cy, 26, i % 2 === 0 ? '#f05a1a' : '#1e293b');
  }
  for (let i = 0; i < 6; i++) {
    const cx = i * (w / 6) + 20;
    drawPentagon(cx, h * 0.18, 22, '#1e293b');
    drawPentagon(cx + 22, h * 0.82, 22, '#f05a1a');
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildGoalMesh(side: 'home' | 'away'): GoalVisual {
  const group = new THREE.Group();
  const accentColor = side === 'home' ? 0xf05a1a : 0x38bdf8;
  const postRadius = 0.032;
  const gw = ARENA_DIM.goalWidth;
  const gh = ARENA_DIM.goalHeight;
  const gd = ARENA_DIM.goalDepth;
  const dir = side === 'home' ? -1 : 1;

  const postMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.3,
    metalness: 0.45,
  });

  const postGeo = new THREE.CylinderGeometry(postRadius, postRadius, gh, 12);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(0, gh / 2, -gw / 2);
  leftPost.castShadow = true;
  group.add(leftPost);

  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(0, gh / 2, gw / 2);
  rightPost.castShadow = true;
  group.add(rightPost);

  const crossbarGeo = new THREE.CylinderGeometry(postRadius, postRadius, gw + postRadius * 2, 12);
  const crossbar = new THREE.Mesh(crossbarGeo, postMat);
  crossbar.rotation.x = Math.PI / 2;
  crossbar.position.set(0, gh, 0);
  crossbar.castShadow = true;
  group.add(crossbar);

  const backBottom = new THREE.Mesh(crossbarGeo, postMat);
  backBottom.rotation.x = Math.PI / 2;
  backBottom.position.set(dir * gd, postRadius, 0);
  group.add(backBottom);

  const backTop = new THREE.Mesh(crossbarGeo, postMat);
  backTop.rotation.x = Math.PI / 2;
  backTop.position.set(dir * gd * 0.82, gh * 0.88, 0);
  group.add(backTop);

  const netMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.18,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });

  const backNet = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh * 0.92), netMat);
  backNet.rotation.y = Math.PI / 2;
  backNet.position.set(dir * gd * 0.92, gh * 0.46, 0);
  group.add(backNet);

  const sideNetGeo = new THREE.PlaneGeometry(gd, gh * 0.92);
  const sideNetL = new THREE.Mesh(sideNetGeo, netMat);
  sideNetL.position.set(dir * (gd * 0.48), gh * 0.46, -gw / 2);
  group.add(sideNetL);

  const sideNetR = new THREE.Mesh(sideNetGeo, netMat);
  sideNetR.position.set(dir * (gd * 0.48), gh * 0.46, gw / 2);
  group.add(sideNetR);

  const topNet = new THREE.Mesh(new THREE.PlaneGeometry(gd * 0.85, gw), netMat);
  topNet.rotation.x = -Math.PI / 2;
  topNet.position.set(dir * (gd * 0.42), gh * 0.94, 0);
  group.add(topNet);

  const floorMat = new THREE.MeshStandardMaterial({
    color: side === 'home' ? 0x2b1710 : 0x0f253a,
    roughness: 0.9,
  });
  const goalFloor = new THREE.Mesh(new THREE.BoxGeometry(gd, 0.02, gw), floorMat);
  goalFloor.position.set(dir * (gd * 0.5), -0.01, 0);
  goalFloor.receiveShadow = true;
  group.add(goalFloor);

  return { group, postMat, netMat, floorMat };
}

function buildArenaBoard(): {
  board: THREE.Group;
  leftGoal: GoalVisual;
  rightGoal: GoalVisual;
  railMat: THREE.MeshStandardMaterial;
  pitchTexCtrl: PitchTextureController;
  setArenaTheme: (theme: ArenaBackdropId | null) => ArenaThemeVisual;
  updateDimensions: (dim: ArenaDimensions) => void;
} {
  const board = new THREE.Group();
  const wallThick = 0.11;

  const buildFloorGeo = (dim: ArenaDimensions) => {
    const floorShape = createRoundedRectShape(dim.pitchHalfX, dim.pitchHalfZ, dim.cornerRadius);
    const geo = new THREE.ShapeGeometry(floorShape, 28);
    const posAttr = geo.attributes.position;
    const uvArr = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      uvArr[i * 2] = (x + dim.pitchHalfX) / dim.pitchLength;
      uvArr[i * 2 + 1] = (y + dim.pitchHalfZ) / dim.pitchWidth;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    return geo;
  };

  const buildBaseGeo = (dim: ArenaDimensions) => {
    const baseShape = createRoundedRectShape(
      dim.pitchHalfX + 0.16,
      dim.pitchHalfZ + 0.16,
      dim.cornerRadius + 0.16,
    );
    return new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.16,
      bevelEnabled: false,
      curveSegments: 28,
    });
  };

  const wallExtrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: ARENA_DIM.wallHeight,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 28,
  };

  const railExtrude: THREE.ExtrudeGeometryOptions = {
    depth: 0.022,
    bevelEnabled: false,
    curveSegments: 28,
  };

  const buildWallGeo = (dim: ArenaDimensions, isTopHalf: boolean) =>
    new THREE.ExtrudeGeometry(
      createHalfOvalWallShape(
        dim.pitchHalfX,
        dim.pitchHalfZ,
        dim.cornerRadius,
        wallThick,
        dim.goalHalfZ,
        isTopHalf,
      ),
      wallExtrudeSettings,
    );

  const buildRailGeo = (dim: ArenaDimensions, isTopHalf: boolean) =>
    new THREE.ExtrudeGeometry(
      createHalfOvalWallShape(
        dim.pitchHalfX + 0.02,
        dim.pitchHalfZ + 0.02,
        dim.cornerRadius + 0.02,
        0.045,
        dim.goalHalfZ,
        isTopHalf,
      ),
      railExtrude,
    );

  // 1. Stadium-oval pitch floor with normalized UVs matching the canvas texture
  const pitchTexCtrl = createPitchTexture();
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTexCtrl.texture,
    roughness: 0.72,
    metalness: 0.08,
  });
  const pitchMesh = new THREE.Mesh(buildFloorGeo(ARENA_DIM), pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.receiveShadow = true;
  board.add(pitchMesh);

  // 2. Matching extruded oval plinth base underneath
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.65,
    metalness: 0.35,
  });
  const baseMesh = new THREE.Mesh(buildBaseGeo(ARENA_DIM), baseMat);
  baseMesh.rotation.x = -Math.PI / 2;
  baseMesh.position.y = -0.165;
  baseMesh.receiveShadow = true;
  board.add(baseMesh);

  // 3. Smooth curved oval stadium perimeter walls (split cleanly at the fixed-width goal mouths)
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.48,
    metalness: 0.35,
  });

  const topWall = new THREE.Mesh(buildWallGeo(ARENA_DIM, true), wallMat);
  topWall.rotation.x = -Math.PI / 2;
  topWall.castShadow = true;
  topWall.receiveShadow = true;
  board.add(topWall);

  const bottomWall = new THREE.Mesh(buildWallGeo(ARENA_DIM, false), wallMat);
  bottomWall.rotation.x = -Math.PI / 2;
  bottomWall.castShadow = true;
  bottomWall.receiveShadow = true;
  board.add(bottomWall);

  // 4. Curved glowing accent rail atop the oval perimeter wall
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.3,
    roughness: 0.35,
  });
  const topRail = new THREE.Mesh(buildRailGeo(ARENA_DIM, true), railMat);
  topRail.rotation.x = -Math.PI / 2;
  topRail.position.y = ARENA_DIM.wallHeight + 0.014;
  board.add(topRail);

  const bottomRail = new THREE.Mesh(buildRailGeo(ARENA_DIM, false), railMat);
  bottomRail.rotation.x = -Math.PI / 2;
  bottomRail.position.y = ARENA_DIM.wallHeight + 0.014;
  board.add(bottomRail);

  // 5. Left Goal (Home defends) & Right Goal (Away defends) — always fixed 1v1 size!
  const leftGoal = buildGoalMesh('home');
  leftGoal.group.position.set(-ARENA_DIM.pitchHalfX, 0, 0);
  board.add(leftGoal.group);

  const rightGoal = buildGoalMesh('away');
  rightGoal.group.position.set(ARENA_DIM.pitchHalfX, 0, 0);
  board.add(rightGoal.group);

  const updateDimensions = (dim: ArenaDimensions) => {
    const swapGeo = (mesh: THREE.Mesh, nextGeo: THREE.BufferGeometry) => {
      const prev = mesh.geometry;
      mesh.geometry = nextGeo;
      prev.dispose();
    };
    swapGeo(pitchMesh, buildFloorGeo(dim));
    swapGeo(baseMesh, buildBaseGeo(dim));
    swapGeo(topWall, buildWallGeo(dim, true));
    swapGeo(bottomWall, buildWallGeo(dim, false));
    swapGeo(topRail, buildRailGeo(dim, true));
    swapGeo(bottomRail, buildRailGeo(dim, false));
    leftGoal.group.position.set(-dim.pitchHalfX, 0, 0);
    rightGoal.group.position.set(dim.pitchHalfX, 0, 0);
  };

  const setArenaTheme = (theme: ArenaBackdropId | null): ArenaThemeVisual => {
    const tv = getArenaThemeVisual(theme);
    pitchTexCtrl.setArenaTheme(theme);
    wallMat.color.setHex(tv.wallColor);
    wallMat.roughness = tv.wallRoughness;
    wallMat.metalness = tv.wallMetalness;
    baseMat.color.setHex(tv.baseColor);
    return tv;
  };

  return { board, leftGoal, rightGoal, railMat, pitchTexCtrl, setArenaTheme, updateDimensions };
}

function drawRobotLabelCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D | null,
  label: string,
  bodyColor: RobotColor,
  armColor: RobotColor,
): void {
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Dark rounded pill background
  ctx.fillStyle = 'rgba(7, 13, 25, 0.86)';
  ctx.strokeStyle = resolveRobotHex(bodyColor);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(12, 10, w - 24, h - 20, 24);
  ctx.fill();
  ctx.stroke();

  // Small arm-color indicator dot on left
  ctx.fillStyle = resolveRobotHex(armColor);
  ctx.beginPath();
  ctx.arc(46, h / 2, 10, 0, Math.PI * 2);
  ctx.fill();

  // Crisp bold player label
  ctx.font = '800 32px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(label, w / 2 + 12, h / 2 + 1);
}

/** Procedural Erobot V1.5 SoccerBot fallback (front scoop faces +X) */
function createRobotLabelSprite(
  label: string,
  bodyColor: RobotColor,
  armColor: RobotColor,
): {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  texture: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 72;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  drawRobotLabelCanvas(canvas, ctx, label, bodyColor, armColor);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.56, 0.16, 1);
  sprite.renderOrder = 20;
  return { sprite, canvas, ctx, texture };
}

function createReadyBadgeSprite(): THREE.Sprite {
  const w = 220;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(10, 8, w - 20, h - 16, 22);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 30px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#052e16';
    ctx.fillText('✓ READY', w / 2, h / 2 + 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.54, 0.16, 1);
  sprite.renderOrder = 25;
  sprite.visible = false;
  return sprite;
}

function getRobotLabel(robot: RobotState, mode: GameMode): string {
  if (robot.playerName && robot.playerName.trim().length > 0) {
    return robot.playerName.trim().toUpperCase().slice(0, 10);
  }
  if (mode === '1v1-cpu') {
    return robot.slot === 'p1' ? 'P1 · YOU' : 'CPU';
  }
  return robot.slot.toUpperCase();
}

function buildProceduralRobot(
  color: RobotColor,
  armColor: RobotColor,
  labelText: string,
): RobotVisual {
  const root = new THREE.Group();
  const modelSlot = new THREE.Group();
  root.add(modelSlot);

  const primaryColor = new THREE.Color(resolveRobotHex(color));
  const armHex = new THREE.Color(resolveRobotHex(armColor));
  const accentColor = armHex;

  // Soft ground contact shadow disc (0-cost alternative to expensive per-mesh shadow maps)
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.27, 20),
    new THREE.MeshBasicMaterial({
      color: 0x020617,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.004;
  root.add(shadowDisc);

  const ringMat = new THREE.MeshBasicMaterial({
    color: primaryColor,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.295, 24), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.007;
  root.add(ring);

  // Turbo boost underglow ring (revealed when |pwm| > 255 or high wheel speed)
  const boostRingMat = new THREE.MeshBasicMaterial({
    color: armHex,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const boostRing = new THREE.Mesh(new THREE.RingGeometry(0.265, 0.365, 28), boostRingMat);
  boostRing.rotation.x = -Math.PI / 2;
  boostRing.position.y = 0.009;
  boostRing.visible = false;
  root.add(boostRing);

  const chassisMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.38,
    metalness: 0.25,
  });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.28), chassisMat);
  chassis.position.set(-0.02, 0.105, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  modelSlot.add(chassis);

  const pcbMat = new THREE.MeshStandardMaterial({
    color: 0x0f3b75,
    roughness: 0.4,
    metalness: 0.35,
  });
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.2), pcbMat);
  pcb.position.set(-0.03, 0.172, 0);
  pcb.castShadow = true;
  modelSlot.add(pcb);

  const scoopMat = new THREE.MeshStandardMaterial({
    color: armHex,
    roughness: 0.36,
    metalness: 0.28,
  });
  const scoopBar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, 0.34), scoopMat);
  scoopBar.position.set(0.175, 0.065, 0);
  scoopBar.castShadow = true;
  modelSlot.add(scoopBar);

  const prongGeo = new THREE.BoxGeometry(0.17, 0.07, 0.032);
  const leftProng = new THREE.Mesh(prongGeo, scoopMat);
  leftProng.position.set(0.255, 0.065, -0.155);
  leftProng.castShadow = true;
  modelSlot.add(leftProng);

  const rightProng = new THREE.Mesh(prongGeo, scoopMat);
  rightProng.position.set(0.255, 0.065, 0.155);
  rightProng.castShadow = true;
  modelSlot.add(rightProng);

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.35, metalness: 0.2 });

  const makeWheel = (zPos: number) => {
    const wGroup = new THREE.Group();
    wGroup.position.set(-0.03, 0.075, zPos);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.044, 20), tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    wGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.048, 12), rimMat);
    rim.rotation.x = Math.PI / 2;
    wGroup.add(rim);

    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.014, 0.052), tireMat);
    wGroup.add(spoke);
    return wGroup;
  };

  const leftWheel = makeWheel(-0.165);
  const rightWheel = makeWheel(0.165);
  modelSlot.add(leftWheel, rightWheel);

  const label = createRobotLabelSprite(labelText, color, armColor);
  const readySprite = createReadyBadgeSprite();

  return {
    color,
    armColor,
    labelText,
    root,
    labelSprite: label.sprite,
    labelCanvas: label.canvas,
    labelCtx: label.ctx,
    labelTexture: label.texture,
    readySprite,
    ringMat,
    boostRing,
    boostRingMat,
    boostGlow: 0,
    prevWheelL: 0,
    prevWheelR: 0,
    modelSlot,
    bodyPlaMats: [],
    armPlaMats: [],
    proceduralChassisMat: chassisMat,
    proceduralScoopMat: scoopMat,
    proceduralRimMat: rimMat,
    leftWheel,
    rightWheel,
    wheelSpinAxis: 'z',
    hasGlb: false,
  };
}

function isArmNode(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (/front_scoop|scoop|arm|claw|prong|hand/i.test(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

interface PreparedGlbRobot {
  wrapper: THREE.Group;
  bodyPlaMats: THREE.MeshStandardMaterial[];
  armPlaMats: THREE.MeshStandardMaterial[];
  leftWheel: THREE.Object3D | null;
  rightWheel: THREE.Object3D | null;
}

/**
 * Normalize loaded e-soccerbot-v1.glb to arena scale and clone per-robot PLA body/arm materials
 * so colors can be updated in-place via `.color.set(hex)` without sharing mutable materials
 * or ever disposing shared GLB geometries/textures.
 */
function prepareGlbRobot(
  source: THREE.Group,
  bodyColor: RobotColor,
  armColor: RobotColor,
): PreparedGlbRobot {
  const clone = source.clone(true);

  const toRemove: THREE.Object3D[] = [];
  clone.traverse((obj) => {
    if (/studio_floor/i.test(obj.name)) toRemove.push(obj);
  });
  toRemove.forEach((f) => f.parent?.remove(f));

  const rawBox = new THREE.Box3().setFromObject(clone);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const horizMax = Math.max(rawSize.x, rawSize.z) || 1;
  const scale = 0.54 / horizMax;
  clone.scale.setScalar(scale);

  const wrapper = new THREE.Group();
  wrapper.add(clone);

  const scaledBox = new THREE.Box3().setFromObject(clone);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  clone.position.set(-center.x, -scaledBox.min.y, -center.z);

  // Orient the E-SoccerBot GLB so its front C-scoop prongs face +X (physics forward)
  wrapper.rotation.y = rawSize.z > rawSize.x * 1.08 ? -Math.PI / 2 : Math.PI;

  const bodyMatByTemplate = new Map<string, THREE.MeshStandardMaterial>();
  const armMatByTemplate = new Map<string, THREE.MeshStandardMaterial>();
  const bodyHex = resolveRobotHex(bodyColor);
  const armHex = resolveRobotHex(armColor);
  let leftWheel: THREE.Object3D | null = null;
  let rightWheel: THREE.Object3D | null = null;

  clone.traverse((obj) => {
    if (!leftWheel && /^(wheel[_-]?l|left[_-]?wheel)/i.test(obj.name)) {
      leftWheel = obj;
    } else if (!rightWheel && /^(wheel[_-]?r|right[_-]?wheel)/i.test(obj.name)) {
      rightWheel = obj;
    }

    if (obj instanceof THREE.Mesh) {
      // Disable expensive per-mesh shadow passes (using 0-cost contact shadow discs instead)
      obj.castShadow = false;
      obj.receiveShadow = false;

      const armNode = isArmNode(obj);
      if (obj.material) {
        const tintMaterial = (mat: THREE.Material): THREE.Material => {
          // Only clone & recolor the 3D-printed PLA body/arm material; keep PCB, motors, tires, switches & gold pins shared!
          const isPlaMat = /erovoutika_orange_pla/i.test(mat.name);
          if (!isPlaMat) return mat;

          const perRobotMap = armNode ? armMatByTemplate : bodyMatByTemplate;
          const existingMat = perRobotMap.get(mat.uuid);
          if (existingMat) return existingMat;

          const clonedMat = mat.clone();
          if (clonedMat instanceof THREE.MeshStandardMaterial) {
            clonedMat.color.set(armNode ? armHex : bodyHex);
            perRobotMap.set(mat.uuid, clonedMat);
            return clonedMat;
          }
          return clonedMat;
        };

        obj.material = Array.isArray(obj.material)
          ? obj.material.map(tintMaterial)
          : tintMaterial(obj.material);
      }
    }
  });

  return {
    wrapper,
    bodyPlaMats: Array.from(bodyMatByTemplate.values()),
    armPlaMats: Array.from(armMatByTemplate.values()),
    leftWheel,
    rightWheel,
  };
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if ('map' in m && m.map instanceof THREE.Texture) {
          m.map.dispose();
        }
        m.dispose();
      }
    }
  });
}

export function createSoccerArenaScene(
  container: HTMLElement,
  options: SoccerArenaSceneOptions,
): SoccerArenaSceneController {
  let disposed = false;
  let cameraMode: CameraMode = options.cameraMode ?? 'overhead';
  let flippedOverhead = Boolean(options.flippedOverhead);
  let spectateTarget: PlayerSlot | 'all' = 'all';

  // Smooth third-person rotating POV state
  let smoothChaseYaw = 0;
  let chaseYawOffset = 0;
  let chasePitchAngle = 0.56; // elevation angle in radians (~32 deg)
  let needsChaseYawSeed = true;
  let lastRobots: RobotState[] = [];

  const dpr = window.devicePixelRatio || 1;
  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
  let focusMode = false;
  let graphicsQuality: GraphicsQuality = options.graphicsQuality ?? getStoredGraphicsQuality();
  // Adaptive GPU resolution scale: automatically steps down if frame time > 22ms (<45fps)
  // and steps back up when GPU has headroom (<14ms), keeping every laptop/phone locked at 60fps.
  let adaptiveDprScale = 1.0;
  let frameEmaMs = 16.6;
  let slowFrameStreak = 0;
  let fastFrameStreak = 0;
  let lastAppliedDpr = 0;
  let autoPerfNotified = false;
  const computeTargetDpr = () => {
    const liveDpr = window.devicePixelRatio || 1;
    const baseCap =
      graphicsQuality === 'fast'
        ? isCoarsePointer
          ? 0.85
          : 1.0
        : focusMode
          ? isCoarsePointer
            ? 1.0
            : 1.15
          : isCoarsePointer
            ? 1.1
            : 1.25;
    return Math.max(0.7, Math.min(liveDpr, baseCap) * adaptiveDprScale);
  };
  const applyDprIfChanged = () => {
    const nextDpr = Math.round(computeTargetDpr() * 20) / 20;
    if (Math.abs(nextDpr - lastAppliedDpr) >= 0.04) {
      lastAppliedDpr = nextDpr;
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(cachedW, cachedH, false);
    }
  };
  const renderer = new THREE.WebGLRenderer({
    antialias: dpr <= 1.25 && !isCoarsePointer,
    alpha: false,
    powerPreference: 'high-performance',
  });
  lastAppliedDpr = Math.round(computeTargetDpr() * 20) / 20;
  renderer.setPixelRatio(lastAppliedDpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  // Disable real-time shadow map pass (huge FPS win in 3v3 with 6 GLB robots; contact shadows used instead)
  renderer.shadowMap.enabled = false;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';

  container.innerHTML = '';
  if (typeof window !== 'undefined' && window.getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }
  container.appendChild(renderer.domElement);

  const MIN_CAMERA_ZOOM = 0.55;
  const MAX_CAMERA_ZOOM = 2.2;
  let targetCameraZoom = 1.0;
  let smoothCameraZoom = 1.0;
  let zoomPillHideTimer: number | null = null;
  const zoomPill = document.createElement('div');
  zoomPill.style.cssText =
    'position:absolute;right:12px;bottom:12px;z-index:25;pointer-events:none;padding:4px 10px;border-radius:9999px;border:1px solid rgba(56,189,248,0.45);background:rgba(4,9,20,0.82);color:#e2e8f0;font:700 11px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:0.04em;opacity:0;transition:opacity 180ms ease;backdrop-filter:blur(6px);';
  container.appendChild(zoomPill);

  const showZoomPill = (zoomVal: number) => {
    const pct = Math.round(zoomVal * 100);
    zoomPill.textContent = `Zoom ${pct}% · Ctrl+0 Reset`;
    zoomPill.style.opacity = '1';
    if (zoomPillHideTimer !== null) {
      window.clearTimeout(zoomPillHideTimer);
    }
    zoomPillHideTimer = window.setTimeout(() => {
      zoomPillHideTimer = null;
      if (!disposed) zoomPill.style.opacity = '0';
    }, 1500);
  };

  const applyCameraZoom = (nextZoom: number) => {
    if (disposed) return;
    targetCameraZoom = clamp(nextZoom, MIN_CAMERA_ZOOM, MAX_CAMERA_ZOOM);
    showZoomPill(targetCameraZoom);
  };

  const handleContainerWheelZoom = (e: WheelEvent) => {
    if (disposed || (!e.ctrlKey && !e.metaKey)) return;
    e.preventDefault();
    e.stopPropagation();
    const factor = Math.exp(-e.deltaY * 0.0018);
    applyCameraZoom(targetCameraZoom * factor);
  };

  const handleWindowKeyZoom = (e: KeyboardEvent) => {
    if (disposed || (!e.ctrlKey && !e.metaKey) || e.altKey) return;
    if (container.offsetParent === null || container.clientWidth < 100) return;
    const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
    if (
      activeTag === 'INPUT' ||
      activeTag === 'TEXTAREA' ||
      activeTag === 'SELECT' ||
      (document.activeElement as HTMLElement | null)?.isContentEditable
    ) {
      return;
    }
    if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
      e.preventDefault();
      applyCameraZoom(targetCameraZoom * 1.12);
    } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
      e.preventDefault();
      applyCameraZoom(targetCameraZoom / 1.12);
    } else if (e.key === '0' || e.code === 'Numpad0') {
      e.preventDefault();
      applyCameraZoom(1.0);
    }
  };

  container.addEventListener('wheel', handleContainerWheelZoom, { passive: false });
  window.addEventListener('keydown', handleWindowKeyZoom);

  const scene = new THREE.Scene();
  const darkBg = new THREE.Color(0x070d19);
  const lightBg = new THREE.Color(0xe6edf6);
  let isDarkMode = options.darkMode;
  let activeBackdropId: ArenaBackdropId | null = normalizeArenaBackdrop(options.arenaBackdrop);
  const backdropTextures = new Map<ArenaBackdropId, THREE.Texture>();
  scene.background = isDarkMode ? darkBg : lightBg;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();
  pmrem.dispose();

  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.65);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
  dirLight.position.set(3.2, 6.8, 3.6);
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
  rimLight.position.set(-3.5, 3.0, -3.5);
  scene.add(rimLight);

  const applyGraphicsQuality = (q: GraphicsQuality) => {
    graphicsQuality = q;
    if (q === 'fast') {
      // Esports / Lite 3D Mode: disable heavy PBR RoomEnvironment IBL & rim light for ~55% lower GPU cost!
      scene.environment = null;
      rimLight.visible = false;
      hemiLight.intensity = 1.15;
      dirLight.intensity = 1.85;
    } else {
      scene.environment = envTarget.texture;
      rimLight.visible = true;
      hemiLight.intensity = 0.65;
      dirLight.intensity = 1.5;
    }
    applyDprIfChanged();
  };
  if (graphicsQuality === 'fast') {
    applyGraphicsQuality('fast');
  }

  const initW = Math.max(container.clientWidth, 300);
  const initH = Math.max(container.clientHeight, 260);
  let cachedW = initW;
  let cachedH = initH;

  const getOrCreateBackdropTexture = (id: ArenaBackdropId, img: HTMLImageElement): THREE.Texture => {
    let tex = backdropTextures.get(id);
    if (!tex) {
      tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      backdropTextures.set(id, tex);
    }
    return tex;
  };

  const applyActiveBackground = () => {
    if (disposed) return;
    if (!activeBackdropId) {
      scene.background = isDarkMode ? darkBg : lightBg;
      return;
    }
    const targetId = activeBackdropId;
    const readyTex = backdropTextures.get(targetId);
    if (readyTex) {
      applyBackdropCoverMapping(readyTex, cachedW, cachedH);
      scene.background = readyTex;
      return;
    }
    scene.background = isDarkMode ? darkBg : lightBg;
    loadArenaBackdropImage(targetId, (img) => {
      if (disposed) return;
      getOrCreateBackdropTexture(targetId, img);
      if (activeBackdropId === targetId) {
        applyActiveBackground();
      }
    });
  };
  applyActiveBackground();
  let cachedIsMobileDevice =
    isCoarsePointer ||
    Math.min(window.innerWidth, window.innerHeight) < 540 ||
    window.innerWidth < 900;
  const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 65);
  const cameraP2 = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 65);
  renderer.setSize(initW, initH, false);

  const initZSign = flippedOverhead ? -1 : 1;
  const camPos = new THREE.Vector3(0, 5.1, 3.7 * initZSign);
  const camTarget = new THREE.Vector3(0, 0, 0.12 * initZSign);
  const desiredCamPos = new THREE.Vector3();
  const desiredCamTarget = new THREE.Vector3();

  const camP2Pos = new THREE.Vector3(1.65, 3.6, 2.2);
  const camP2Target = new THREE.Vector3(1.65, 0, 0);
  const desiredCamP2Pos = new THREE.Vector3();
  const desiredCamP2Target = new THREE.Vector3();
  let smoothChaseYawP2 = Math.PI;

  // 6-screen Chase camera pool for 3v3 (3 columns x 2 rows)
  const sixCams = Array.from({ length: 6 }, (_, idx) => ({
    cam: new THREE.PerspectiveCamera(46, 1.4, 0.1, 40),
    pos: new THREE.Vector3(idx < 3 ? -2.2 : 2.2, 1.1, 0),
    target: new THREE.Vector3(0, 0.15, 0),
    desiredPos: new THREE.Vector3(),
    desiredTarget: new THREE.Vector3(),
    yaw: idx < 3 ? 0 : Math.PI,
  }));

  camera.position.copy(camPos);
  camera.lookAt(camTarget);
  cameraP2.position.copy(camP2Pos);
  cameraP2.lookAt(camP2Target);

  // 1. 3D Oval Arena Board
  const {
    board: arenaBoard,
    leftGoal,
    rightGoal,
    railMat,
    pitchTexCtrl,
    setArenaTheme,
    updateDimensions: updateArenaDimensions,
  } = buildArenaBoard();
  let currentArenaKey = '';
  let appliedArenaTheme: ArenaBackdropId | null | undefined = undefined;
  let activeThemeVisual: ArenaThemeVisual = DEFAULT_ARENA_THEME_VISUAL;
  const syncArenaTheme = (theme: ArenaBackdropId | null) => {
    if (appliedArenaTheme === theme) return;
    appliedArenaTheme = theme;
    activeThemeVisual = setArenaTheme(theme);
    rimLight.color.setHex(activeThemeVisual.rimLightColor);
  };
  syncArenaTheme(activeBackdropId);
  scene.add(arenaBoard);
  let lastGoalThemeMode: GameMode | null = null;

  const syncGoalTheme = (mode: GameMode) => {
    if (lastGoalThemeMode === mode) return;
    lastGoalThemeMode = mode;
    pitchTexCtrl.setGoalGlowMode(mode);
    if (mode === '3v3-cpu' || mode === '2v2-cpu' || mode === '5v5-cpu') {
      // 3v3: Blue Body Team (Home/Left) vs Orange Body Team (Away/Right)
      leftGoal.postMat.color.setHex(0x38bdf8);
      leftGoal.netMat.color.setHex(0x38bdf8);
      leftGoal.floorMat.color.setHex(0x0f253a);
      rightGoal.postMat.color.setHex(0xf05a1a);
      rightGoal.netMat.color.setHex(0xf05a1a);
      rightGoal.floorMat.color.setHex(0x2b1710);
    } else {
      // 1v1: Orange (Home/Left) vs Blue (Away/Right)
      leftGoal.postMat.color.setHex(0xf05a1a);
      leftGoal.netMat.color.setHex(0xf05a1a);
      leftGoal.floorMat.color.setHex(0x2b1710);
      rightGoal.postMat.color.setHex(0x38bdf8);
      rightGoal.netMat.color.setHex(0x38bdf8);
      rightGoal.floorMat.color.setHex(0x0f253a);
    }
  };

  // 2. 3D Soccer Ball + contact shadow + deadlock/idle warning ring
  const ballTex = createSoccerBallTexture();
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(ARENA_DIM.ballRadius, 28, 20),
    new THREE.MeshStandardMaterial({
      map: ballTex,
      roughness: 0.42,
      metalness: 0.05,
    }),
  );
  ballMesh.position.set(0, ARENA_DIM.ballRadius, 0);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = true;
  scene.add(ballMesh);

  const ballShadow = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_DIM.ballRadius * 1.08, 24),
    new THREE.MeshBasicMaterial({
      color: 0x020617,
      transparent: true,
      opacity: 0.34,
    }),
  );
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.set(0, 0.005, 0);
  scene.add(ballShadow);

  const ballWarningMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ballWarningRing = new THREE.Mesh(
    new THREE.RingGeometry(ARENA_DIM.ballRadius * 1.25, ARENA_DIM.ballRadius * 1.78, 28),
    ballWarningMat,
  );
  ballWarningRing.rotation.x = -Math.PI / 2;
  ballWarningRing.position.set(0, 0.011, 0);
  ballWarningRing.visible = false;
  scene.add(ballWarningRing);

  // 2a. Instanced Spark Pool (1 draw call, 24 sparks) for goals, clashes, post hits & wall-strain warnings
  const MAX_SPARKS = 24;
  interface SparkSlot {
    active: boolean;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
    scale: number;
  }
  const sparkPool: SparkSlot[] = Array.from({ length: MAX_SPARKS }, () => ({
    active: false,
    x: 0,
    y: -10,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 0.35,
    scale: 1,
  }));
  let sparkCursor = 0;
  const sparkGeo = new THREE.OctahedronGeometry(0.038, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkMesh.frustumCulled = false;
  sparkMesh.visible = false;
  const vfxDummy = new THREE.Object3D();
  const vfxColor = new THREE.Color(0xffffff);
  vfxDummy.scale.setScalar(0);
  vfxDummy.updateMatrix();
  for (let i = 0; i < MAX_SPARKS; i++) {
    sparkMesh.setMatrixAt(i, vfxDummy.matrix);
    sparkMesh.setColorAt(i, vfxColor);
  }
  sparkMesh.instanceMatrix.needsUpdate = true;
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  scene.add(sparkMesh);

  const spawnSparkBurst = (
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speedScale = 1,
  ) => {
    vfxColor.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const slot = sparkPool[sparkCursor];
      sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
      const angle = (Math.PI * 2 * i) / Math.max(count, 1) + (Math.random() - 0.5) * 0.65;
      const spd = (1.1 + Math.random() * 1.9) * speedScale;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = (1.1 + Math.random() * 1.5) * speedScale;
      slot.vz = Math.sin(angle) * spd;
      slot.maxLife = 0.24 + Math.random() * 0.22;
      slot.life = slot.maxLife;
      slot.scale = 0.75 + Math.random() * 0.75;
      sparkMesh.setColorAt(sparkCursor === 0 ? MAX_SPARKS - 1 : sparkCursor - 1, vfxColor);
    }
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
    sparkMesh.visible = true;
  };

  const updateSparks = (dt: number) => {
    if (!sparkMesh.visible) return;
    let aliveCount = 0;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = sparkPool[i];
      if (!s.active) {
        vfxDummy.position.set(0, -10, 0);
        vfxDummy.scale.setScalar(0);
        vfxDummy.updateMatrix();
        sparkMesh.setMatrixAt(i, vfxDummy.matrix);
        continue;
      }
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        vfxDummy.position.set(0, -10, 0);
        vfxDummy.scale.setScalar(0);
        vfxDummy.updateMatrix();
        sparkMesh.setMatrixAt(i, vfxDummy.matrix);
        continue;
      }
      aliveCount += 1;
      s.vy -= 7.2 * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.02, s.y + s.vy * dt);
      s.z += s.vz * dt;
      const ratio = s.life / s.maxLife;
      vfxDummy.position.set(s.x, s.y, s.z);
      vfxDummy.rotation.set(s.life * 12, s.life * 9, 0);
      vfxDummy.scale.setScalar(s.scale * ratio);
      vfxDummy.updateMatrix();
      sparkMesh.setMatrixAt(i, vfxDummy.matrix);
    }
    sparkMesh.instanceMatrix.needsUpdate = true;
    sparkMesh.visible = aliveCount > 0;
  };

  // 2a-ii. Lightweight 10-segment high-speed ball trail (1 draw call, active when ballSpeed > 2.8 m/s)
  const TRAIL_SEGMENTS = 10;
  const trailPts = Array.from({ length: TRAIL_SEGMENTS }, () => ({
    x: 0,
    y: ARENA_DIM.ballRadius,
    z: 0,
    alpha: 0,
  }));
  let trailHead = 0;
  let trailSampleAccum = 0;
  const trailGeo = new THREE.SphereGeometry(ARENA_DIM.ballRadius * 0.72, 8, 6);
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trailMesh = new THREE.InstancedMesh(trailGeo, trailMat, TRAIL_SEGMENTS);
  trailMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  trailMesh.frustumCulled = false;
  trailMesh.visible = false;
  for (let i = 0; i < TRAIL_SEGMENTS; i++) {
    vfxDummy.scale.setScalar(0);
    vfxDummy.updateMatrix();
    trailMesh.setMatrixAt(i, vfxDummy.matrix);
  }
  trailMesh.instanceMatrix.needsUpdate = true;
  scene.add(trailMesh);

  const updateBallTrail = (bx: number, by: number, bz: number, speed: number, dt: number, jumped: boolean) => {
    if (jumped) {
      for (let i = 0; i < TRAIL_SEGMENTS; i++) trailPts[i].alpha = 0;
      trailMesh.visible = false;
      return;
    }
    const isFast = speed > 2.8;
    trailSampleAccum += dt;
    if (isFast && trailSampleAccum >= 0.015) {
      trailSampleAccum = 0;
      const pt = trailPts[trailHead];
      pt.x = bx;
      pt.y = by;
      pt.z = bz;
      pt.alpha = clamp((speed - 2.6) / 1.8, 0.35, 1);
      trailHead = (trailHead + 1) % TRAIL_SEGMENTS;
    }
    let anyVisible = false;
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const idx = (trailHead - 1 - i + TRAIL_SEGMENTS) % TRAIL_SEGMENTS;
      const pt = trailPts[idx];
      if (pt.alpha > 0) {
        pt.alpha = Math.max(0, pt.alpha - dt * (isFast ? 4.2 : 7.5));
      }
      if (pt.alpha > 0.03) {
        anyVisible = true;
        const ageScale = 1 - i / TRAIL_SEGMENTS;
        vfxDummy.position.set(pt.x, pt.y, pt.z);
        vfxDummy.rotation.set(0, 0, 0);
        vfxDummy.scale.setScalar(Math.max(0.12, ageScale * pt.alpha * 0.92));
        vfxDummy.updateMatrix();
        trailMesh.setMatrixAt(i, vfxDummy.matrix);
      } else {
        vfxDummy.position.set(0, -10, 0);
        vfxDummy.scale.setScalar(0);
        vfxDummy.updateMatrix();
        trailMesh.setMatrixAt(i, vfxDummy.matrix);
      }
    }
    trailMesh.visible = anyVisible;
    if (anyVisible) {
      trailMesh.instanceMatrix.needsUpdate = true;
    }
  };

  // Camera trauma & +4° Chase boost FOV punch state
  const BASE_CAM_FOV = 42;
  const CHASE_BOOST_FOV_BONUS = 4;
  let cameraTrauma = 0;
  let prevGoalBannerTimer = 0;
  let smoothChaseFov = BASE_CAM_FOV;
  let smoothChaseFovP2 = BASE_CAM_FOV;

  // 2b. Pre-Match Center Energy Barrier along x = 0 (blocks teams from entering opposing half until READY + 3-2-1 finishes!)
  const centerBarrierGroup = new THREE.Group();
  const barrierWidthZ = ARENA_DIM.pitchWidth - 0.08;
  const barrierHeight = 0.42;
  const barrierWallMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const barrierWall = new THREE.Mesh(
    new THREE.PlaneGeometry(barrierWidthZ, barrierHeight),
    barrierWallMat,
  );
  barrierWall.rotation.y = Math.PI / 2;
  barrierWall.position.set(0, barrierHeight / 2 + 0.01, 0);
  centerBarrierGroup.add(barrierWall);

  const barrierRailMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.9,
  });
  const topRail = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.028, barrierWidthZ),
    barrierRailMat,
  );
  topRail.position.set(0, barrierHeight + 0.01, 0);
  centerBarrierGroup.add(topRail);

  const midRail = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.014, barrierWidthZ),
    barrierRailMat,
  );
  midRail.position.set(0, barrierHeight * 0.5 + 0.01, 0);
  centerBarrierGroup.add(midRail);

  const bottomRail = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.016, barrierWidthZ),
    barrierRailMat,
  );
  bottomRail.position.set(0, 0.014, 0);
  centerBarrierGroup.add(bottomRail);

  // Vertical laser posts along the center barrier for unmistakable 3D readability
  const postGeoB = new THREE.CylinderGeometry(0.018, 0.018, barrierHeight + 0.03, 10);
  for (const pz of [-barrierWidthZ / 2, -barrierWidthZ / 4, barrierWidthZ / 4, barrierWidthZ / 2]) {
    const post = new THREE.Mesh(postGeoB, barrierRailMat);
    post.position.set(0, barrierHeight / 2 + 0.015, pz);
    centerBarrierGroup.add(post);
  }
  centerBarrierGroup.visible = false;
  scene.add(centerBarrierGroup);

  // 3. Dynamic Robot Pool (in-place color & nameplate updates — NEVER disposes shared GLB geometry/materials!)
  const robotVisuals = new Map<string, RobotVisual>();
  let loadedGlbSource: THREE.Group | null = null;

  const upgradeVisualWithGlb = (visual: RobotVisual) => {
    if (!loadedGlbSource || visual.hasGlb) return;
    const prepared = prepareGlbRobot(loadedGlbSource, visual.color, visual.armColor);
    // Safe: modelSlot currently holds only this robot's exclusive procedural meshes
    disposeObject3D(visual.modelSlot);
    visual.modelSlot.clear();
    visual.modelSlot.add(prepared.wrapper);
    visual.bodyPlaMats = prepared.bodyPlaMats;
    visual.armPlaMats = prepared.armPlaMats;
    visual.proceduralChassisMat = null;
    visual.proceduralScoopMat = null;
    visual.proceduralRimMat = null;
    visual.leftWheel = prepared.leftWheel;
    visual.rightWheel = prepared.rightWheel;
    visual.wheelSpinAxis = 'x';
    visual.hasGlb = true;
  };

  const getOrCreateRobotVisual = (robot: RobotState, mode: GameMode): RobotVisual => {
    const labelText = getRobotLabel(robot, mode);
    const existing = robotVisuals.get(robot.id);
    const effColor = robot.broken ? '#6B7280' : robot.color;
    const effArmColor = robot.broken ? '#4B5563' : robot.armColor;

    if (existing) {
      const colorChanged = existing.color !== effColor;
      const armColorChanged = existing.armColor !== effArmColor;
      const labelChanged = existing.labelText !== labelText;

      if (colorChanged || armColorChanged) {
        existing.color = effColor;
        existing.armColor = effArmColor;
        const bodyHex = resolveRobotHex(effColor);
        const armHex = resolveRobotHex(effArmColor);

        existing.ringMat.color.set(bodyHex);
        existing.boostRingMat.color.set(armHex);
        for (const m of existing.bodyPlaMats) {
          m.color.set(bodyHex);
        }
        for (const m of existing.armPlaMats) {
          m.color.set(armHex);
        }
        if (!existing.hasGlb) {
          existing.proceduralChassisMat?.color.set(bodyHex);
          existing.proceduralScoopMat?.color.set(armHex);
          existing.proceduralRimMat?.color.set(armHex);
        }
      }

      if (labelChanged || colorChanged || armColorChanged) {
        existing.labelText = labelText;
        drawRobotLabelCanvas(
          existing.labelCanvas,
          existing.labelCtx,
          labelText,
          effColor,
          effArmColor,
        );
        existing.labelTexture.needsUpdate = true;
      }
      return existing;
    }

    const created = buildProceduralRobot(effColor, effArmColor, labelText);
    created.prevWheelL = robot.wheelAngleLeft;
    created.prevWheelR = robot.wheelAngleRight;
    if (loadedGlbSource) {
      upgradeVisualWithGlb(created);
    }
    scene.add(created.root);
    scene.add(created.labelSprite);
    scene.add(created.readySprite);
    robotVisuals.set(robot.id, created);
    return created;
  };

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  gltfLoader.load(
    `${import.meta.env.BASE_URL}robots/e-soccerbot-v1.glb`,
    (gltf) => {
      if (disposed) {
        disposeObject3D(gltf.scene);
        return;
      }
      loadedGlbSource = gltf.scene;
      for (const visual of robotVisuals.values()) {
        upgradeVisualWithGlb(visual);
      }
      options.onModelLoaded?.(true);
    },
    undefined,
    () => {
      if (!disposed) {
        options.onModelLoaded?.(false);
      }
    },
  );

  // Rolling ball + visual juice state + pre-allocated zero-GC scratch objects for hot render loop
  let lastBallX = 0;
  let lastBallZ = 0;
  let prevGoalRespawnTimer = 0;
  let ballPopTimer = 0;
  let animClock = 0;
  const rollAxis = new THREE.Vector3();
  const rollQuat = new THREE.Quaternion();
  const scratchVecA = new THREE.Vector3();
  const scratchVecB = new THREE.Vector3();
  const activeIds = new Set<string>();
  const hideInactiveVisual = (visual: RobotVisual, id: string) => {
    if (!activeIds.has(id)) {
      visual.root.visible = false;
      visual.labelSprite.visible = false;
      visual.readySprite.visible = false;
      visual.boostRing.visible = false;
    }
  };

  const applyRobotVisual = (
    visual: RobotVisual,
    robot: RobotState,
    phase: MatchState['phase'],
    dt: number,
  ) => {
    visual.root.position.set(robot.x, 0, robot.z);
    visual.root.rotation.y = robot.heading;
    const showReady = phase === 'READY' && Boolean(robot.isReady);
    visual.readySprite.visible = showReady;

    // Place crisp name badge right below the robot in Overhead & Top View (respecting 180° Flipped POV!)
    if (cameraMode !== 'chase') {
      const zSign = flippedOverhead ? -1 : 1;
      visual.labelSprite.position.set(robot.x, 0.06, robot.z + 0.38 * zSign);
      visual.labelSprite.scale.set(0.56, 0.16, 1);
      if (showReady) {
        // Floating READY badge right on top of the robot (disappears when match starts!)
        visual.readySprite.position.set(robot.x, 0.28, robot.z - 0.34 * zSign);
        visual.readySprite.scale.set(0.54, 0.16, 1);
      }
    } else {
      visual.labelSprite.position.set(robot.x, 0.42, robot.z);
      visual.labelSprite.scale.set(0.46, 0.13, 1);
      if (showReady) {
        visual.readySprite.position.set(robot.x, 0.62, robot.z);
        visual.readySprite.scale.set(0.48, 0.14, 1);
      }
    }

    // Wheel rotation (works on both GLB Wheel_L/Wheel_R and procedural fallback)
    if (visual.leftWheel) {
      if (visual.wheelSpinAxis === 'x') {
        visual.leftWheel.rotation.x = -robot.wheelAngleLeft;
      } else {
        visual.leftWheel.rotation.z = -robot.wheelAngleLeft;
      }
    }
    if (visual.rightWheel) {
      if (visual.wheelSpinAxis === 'x') {
        visual.rightWheel.rotation.x = -robot.wheelAngleRight;
      } else {
        visual.rightWheel.rotation.z = -robot.wheelAngleRight;
      }
    }

    // Subtle boost underglow ring when robot is turbo boosting (|pwm| > 255, speed > 2.75, or high wheel rate)
    const safeDt = Math.max(dt, 0.001);
    const dWL = Math.abs(robot.wheelAngleLeft - visual.prevWheelL);
    const dWR = Math.abs(robot.wheelAngleRight - visual.prevWheelR);
    visual.prevWheelL = robot.wheelAngleLeft;
    visual.prevWheelR = robot.wheelAngleRight;
    const wheelRate = Math.max(dWL, dWR) < 12 ? Math.max(dWL, dWR) / safeDt : 0;

    const isBoosting =
      (phase === 'PLAYING' || phase === 'READY') &&
      (Math.max(Math.abs(robot.pwmLeft), Math.abs(robot.pwmRight)) > 255 ||
        Math.hypot(robot.vx, robot.vz) > 2.75 ||
        wheelRate > 43.0);

    const glowAlpha = 1 - Math.exp(-(isBoosting ? 18 : 10) * Math.min(dt, 0.05));
    visual.boostGlow += ((isBoosting ? 1 : 0) - visual.boostGlow) * glowAlpha;
    if (visual.boostGlow > 0.03) {
      const pulse = 0.96 + 0.08 * Math.sin(animClock * 20);
      visual.boostRing.visible = true;
      visual.boostRing.scale.setScalar(pulse * (0.94 + 0.12 * visual.boostGlow));
      visual.boostRingMat.opacity = visual.boostGlow * 0.62;
    } else {
      visual.boostRing.visible = false;
      visual.boostRingMat.opacity = 0;
    }
  };

  const seedChaseYawFromRobots = (robots: RobotState[]) => {
    const target =
      spectateTarget !== 'all'
        ? (robots.find((r) => r.slot === spectateTarget && !r.hidden) ??
          robots.find((r) => !r.hidden) ??
          robots[0])
        : (robots.find((r) => !r.hidden) ?? robots[0]);
    if (target) {
      smoothChaseYaw = target.heading;
    }
    if (robots[1]) {
      smoothChaseYawP2 = robots[1].heading;
    }
    for (let i = 0; i < Math.min(6, robots.length); i++) {
      sixCams[i].yaw = robots[i].heading;
    }
  };

  const updateSingleCamera = (state: MatchState, dt: number) => {
    const aspect = camera.aspect || 1.6;
    const clampedDt = Math.min(dt, 0.05);

    if (cameraMode === 'overhead' || cameraMode === 'top') {
      const aspectBoost = aspect < 1.3 ? Math.min(2.4, 1.35 / Math.max(aspect, 0.55)) : 1;

      // Pure 90-degree Top View (like the phone view) when 'top' is selected, or on mobile during active play!
      const usePureTopView =
        cameraMode === 'top' ||
        (cachedIsMobileDevice && state.phase !== 'READY' && state.phase !== 'MODE_SELECT');

      const zSign = flippedOverhead ? -1 : 1;
      const arenaDim = getArenaDimForMode(state.mode);
      const arenaScale = Math.max(
        arenaDim.pitchLength / ARENA_DIM.pitchLength,
        arenaDim.pitchWidth / ARENA_DIM.pitchWidth,
      );
      if (usePureTopView) {
        desiredCamPos.set(0, 6.25 * aspectBoost * arenaScale, 0.01 * zSign);
        desiredCamTarget.set(0, 0, 0);
      } else {
        desiredCamPos.set(
          0,
          4.95 * aspectBoost * arenaScale,
          3.65 * aspectBoost * arenaScale * zSign,
        );
        desiredCamTarget.set(0, 0, 0.14 * zSign);
      }

      const lerpRate = state.phase === 'COUNTDOWN' ? 3.2 : 6.5;
      const alpha = 1 - Math.exp(-lerpRate * clampedDt);
      camPos.lerp(desiredCamPos, alpha);
      camTarget.lerp(desiredCamTarget, alpha);
    } else {
      const p =
        spectateTarget !== 'all'
          ? (state.robots.find((r) => r.slot === spectateTarget) ?? state.robots[0])
          : state.robots[0];
      if (!p) return;
      if (needsChaseYawSeed) {
        smoothChaseYaw = p.heading;
        needsChaseYawSeed = false;
      }
      const yawErr = normalizeAngle(p.heading - smoothChaseYaw);
      const yawAlpha = 1 - Math.exp(-6.2 * clampedDt);
      smoothChaseYaw = normalizeAngle(smoothChaseYaw + yawErr * yawAlpha);

      const viewYaw = smoothChaseYaw + chaseYawOffset;
      const fx = Math.cos(viewYaw);
      const fz = -Math.sin(viewYaw);

      const orbitDist = 1.9;
      const horizDist = Math.cos(chasePitchAngle) * orbitDist;
      const height = 0.24 + Math.sin(chasePitchAngle) * orbitDist;

      scratchVecA.set(p.x - fx * horizDist, height, p.z - fz * horizDist);
      scratchVecB.set(p.x + fx * 0.85, 0.15, p.z + fz * 0.85);
      desiredCamPos.copy(scratchVecA);
      desiredCamTarget.copy(scratchVecB);

      const posAlpha = 1 - Math.exp(-10.5 * clampedDt);
      camPos.lerp(desiredCamPos, posAlpha);
      camTarget.lerp(desiredCamTarget, posAlpha);

      // +4° Chase boost FOV punch
      const pBoosting =
        (state.phase === 'PLAYING' || state.phase === 'READY') &&
        (Math.max(Math.abs(p.pwmLeft), Math.abs(p.pwmRight)) > 255 ||
          Math.hypot(p.vx, p.vz) > 2.75);
      const targetFov = BASE_CAM_FOV + (pBoosting ? CHASE_BOOST_FOV_BONUS : 0);
      smoothChaseFov += (targetFov - smoothChaseFov) * (1 - Math.exp(-10 * clampedDt));
      if (Math.abs(camera.fov - smoothChaseFov) > 0.02) {
        camera.fov = smoothChaseFov;
        camera.updateProjectionMatrix();
      }
    }

    if (cameraMode !== 'chase' && Math.abs(camera.fov - BASE_CAM_FOV) > 0.02) {
      smoothChaseFov = BASE_CAM_FOV;
      camera.fov = BASE_CAM_FOV;
      camera.updateProjectionMatrix();
    }

    camera.position.copy(camPos);
    if (cameraTrauma > 0.005) {
      const shake = cameraTrauma * cameraTrauma * (cameraMode === 'chase' ? 0.065 : 0.12);
      camera.position.x += Math.sin(animClock * 47.3) * shake;
      camera.position.y += Math.cos(animClock * 61.7) * shake * 0.6;
      camera.position.z += Math.sin(animClock * 53.1 + 1.4) * shake;
    }
    camera.lookAt(camTarget);
  };

  const updateSplitCameras = (state: MatchState, dt: number) => {
    const p1 = state.robots[0];
    const p2 = state.robots[1];
    if (!p1 || !p2) return;

    const clampedDt = Math.min(dt, 0.05);

    if (cameraMode === 'overhead' || cameraMode === 'top') {
      // Overhead / Top View follow camera centered over each player's robot
      const isTop = cameraMode === 'top' || cachedIsMobileDevice;
      const yH = isTop ? 4.35 : 3.7;
      const zOff = isTop ? 0.01 : 2.15;

      desiredCamPos.set(p1.x, yH, p1.z + zOff);
      desiredCamTarget.set(p1.x, 0, p1.z);

      desiredCamP2Pos.set(p2.x, yH, p2.z + zOff);
      desiredCamP2Target.set(p2.x, 0, p2.z);

      const alpha = 1 - Math.exp(-8.0 * clampedDt);
      camPos.lerp(desiredCamPos, alpha);
      camTarget.lerp(desiredCamTarget, alpha);
      camP2Pos.lerp(desiredCamP2Pos, alpha);
      camP2Target.lerp(desiredCamP2Target, alpha);
    } else {
      // Third-person chase split-screen: P1 on left, P2 on right (honoring chasePitchAngle)
      if (needsChaseYawSeed) {
        smoothChaseYaw = p1.heading;
        smoothChaseYawP2 = p2.heading;
        needsChaseYawSeed = false;
      }
      const yawAlpha = 1 - Math.exp(-9.5 * clampedDt);
      const posAlpha = 1 - Math.exp(-12.0 * clampedDt);
      const splitOrbit = 1.85;
      const splitHoriz = Math.cos(chasePitchAngle) * splitOrbit;
      const splitHeight = 0.24 + Math.sin(chasePitchAngle) * splitOrbit;

      smoothChaseYaw = normalizeAngle(
        smoothChaseYaw + normalizeAngle(p1.heading - smoothChaseYaw) * yawAlpha,
      );
      const fx1 = Math.cos(smoothChaseYaw + chaseYawOffset);
      const fz1 = -Math.sin(smoothChaseYaw + chaseYawOffset);
      desiredCamPos.set(p1.x - fx1 * splitHoriz, splitHeight, p1.z - fz1 * splitHoriz);
      desiredCamTarget.set(p1.x + fx1 * 0.85, 0.15, p1.z + fz1 * 0.85);
      camPos.lerp(desiredCamPos, posAlpha);
      camTarget.lerp(desiredCamTarget, posAlpha);

      smoothChaseYawP2 = normalizeAngle(
        smoothChaseYawP2 + normalizeAngle(p2.heading - smoothChaseYawP2) * yawAlpha,
      );
      const fx2 = Math.cos(smoothChaseYawP2);
      const fz2 = -Math.sin(smoothChaseYawP2);
      desiredCamP2Pos.set(p2.x - fx2 * splitHoriz, splitHeight, p2.z - fz2 * splitHoriz);
      desiredCamP2Target.set(p2.x + fx2 * 0.85, 0.15, p2.z + fz2 * 0.85);
      camP2Pos.lerp(desiredCamP2Pos, posAlpha);
      camP2Target.lerp(desiredCamP2Target, posAlpha);

      // +4° Chase boost FOV punch for both P1 and P2 split-screen cameras
      const p1Boost =
        (state.phase === 'PLAYING' || state.phase === 'READY') &&
        (Math.max(Math.abs(p1.pwmLeft), Math.abs(p1.pwmRight)) > 255 ||
          Math.hypot(p1.vx, p1.vz) > 2.75);
      const p2Boost =
        (state.phase === 'PLAYING' || state.phase === 'READY') &&
        (Math.max(Math.abs(p2.pwmLeft), Math.abs(p2.pwmRight)) > 255 ||
          Math.hypot(p2.vx, p2.vz) > 2.75);
      const fovAlpha = 1 - Math.exp(-10 * clampedDt);
      smoothChaseFov += (BASE_CAM_FOV + (p1Boost ? CHASE_BOOST_FOV_BONUS : 0) - smoothChaseFov) * fovAlpha;
      smoothChaseFovP2 += (BASE_CAM_FOV + (p2Boost ? CHASE_BOOST_FOV_BONUS : 0) - smoothChaseFovP2) * fovAlpha;
      if (Math.abs(camera.fov - smoothChaseFov) > 0.02) {
        camera.fov = smoothChaseFov;
        camera.updateProjectionMatrix();
      }
      if (Math.abs(cameraP2.fov - smoothChaseFovP2) > 0.02) {
        cameraP2.fov = smoothChaseFovP2;
        cameraP2.updateProjectionMatrix();
      }
    }

    if (cameraMode !== 'chase') {
      if (Math.abs(camera.fov - BASE_CAM_FOV) > 0.02) {
        smoothChaseFov = BASE_CAM_FOV;
        camera.fov = BASE_CAM_FOV;
        camera.updateProjectionMatrix();
      }
      if (Math.abs(cameraP2.fov - BASE_CAM_FOV) > 0.02) {
        smoothChaseFovP2 = BASE_CAM_FOV;
        cameraP2.fov = BASE_CAM_FOV;
        cameraP2.updateProjectionMatrix();
      }
    }

    camera.position.copy(camPos);
    cameraP2.position.copy(camP2Pos);
    if (cameraTrauma > 0.005) {
      const shake = cameraTrauma * cameraTrauma * (cameraMode === 'chase' ? 0.06 : 0.11);
      const sx = Math.sin(animClock * 47.3) * shake;
      const sy = Math.cos(animClock * 61.7) * shake * 0.6;
      const sz = Math.sin(animClock * 53.1 + 1.4) * shake;
      camera.position.x += sx;
      camera.position.y += sy;
      camera.position.z += sz;
      cameraP2.position.x += sx;
      cameraP2.position.y += sy;
      cameraP2.position.z += sz;
    }
    camera.lookAt(camTarget);
    cameraP2.lookAt(camP2Target);
  };

  return {
    syncState(state: MatchState, dt: number) {
      if (disposed) return;
      const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
      animClock += clampedDt;
      lastRobots = state.robots;

      // Adaptive GPU resolution governor (steps down smoothly if GPU drops below ~45fps, then auto-enables Fast 3D!)
      const frameMs = Math.min(Math.max(dt * 1000, 4), 80);
      frameEmaMs += (frameMs - frameEmaMs) * 0.12;
      if (frameEmaMs > 23) {
        slowFrameStreak += 1;
        fastFrameStreak = 0;
        if (slowFrameStreak >= 24) {
          slowFrameStreak = 0;
          if (adaptiveDprScale > 0.72) {
            adaptiveDprScale = Math.max(0.72, adaptiveDprScale - 0.12);
            applyDprIfChanged();
          } else if (graphicsQuality !== 'fast') {
            applyGraphicsQuality('fast');
            if (!autoPerfNotified) {
              autoPerfNotified = true;
              options.onAutoPerfDowngrade?.();
            }
          }
        }
      } else if (frameEmaMs < 15.5) {
        fastFrameStreak += 1;
        slowFrameStreak = 0;
        if (fastFrameStreak >= 120 && adaptiveDprScale < 1.0) {
          fastFrameStreak = 0;
          adaptiveDprScale = Math.min(1.0, adaptiveDprScale + 0.08);
          applyDprIfChanged();
        }
      } else {
        slowFrameStreak = 0;
        fastFrameStreak = 0;
      }

      syncGoalTheme(state.mode);
      const nextBackdrop = normalizeArenaBackdrop(state.arenaBackdrop);
      if (nextBackdrop && nextBackdrop !== activeBackdropId) {
        activeBackdropId = nextBackdrop;
        applyActiveBackground();
      }
      syncArenaTheme(activeBackdropId);

      // Sync perimeter neon rail & goal glow juice (goal flash -> overtime gold -> default cyan)
      if (state.goalBannerTimer > 1.2 && state.lastScorer) {
        const is3v3 =
          state.mode === '3v3-cpu' || state.mode === '2v2-cpu' || state.mode === '5v5-cpu';
        const scorerHex =
          state.lastScorer === 'home'
            ? is3v3
              ? 0x38bdf8
              : 0xf05a1a
            : is3v3
              ? 0xf05a1a
              : 0x38bdf8;
        const intensity = clamp((state.goalBannerTimer - 1.2) / 0.8, 0, 1);
        const flash = 0.55 + 0.45 * Math.sin(animClock * 24);
        railMat.color.setHex(scorerHex);
        railMat.emissive.setHex(scorerHex);
        railMat.emissiveIntensity = 0.35 + intensity * (0.95 + 0.45 * flash);

        // Home scores in Right goal; Away scores in Left goal
        const scoredGoal = state.lastScorer === 'home' ? rightGoal : leftGoal;
        const otherGoal = state.lastScorer === 'home' ? leftGoal : rightGoal;
        scoredGoal.postMat.emissive.setHex(scorerHex);
        scoredGoal.postMat.emissiveIntensity = intensity * (0.85 + 0.45 * flash);
        scoredGoal.netMat.opacity = 0.18 + intensity * 0.32;
        otherGoal.postMat.emissiveIntensity = 0;
        otherGoal.netMat.opacity = 0.18;
      } else {
        leftGoal.postMat.emissiveIntensity = 0;
        leftGoal.netMat.opacity = 0.18;
        rightGoal.postMat.emissiveIntensity = 0;
        rightGoal.netMat.opacity = 0.18;
        if (state.overtime && state.phase === 'PLAYING') {
          const otPulse = 0.5 + 0.5 * Math.sin(animClock * 6.5);
          railMat.color.setHex(0xf59e0b);
          railMat.emissive.setHex(0xf59e0b);
          railMat.emissiveIntensity = 0.32 + otPulse * 0.34;
        } else {
          railMat.color.setHex(activeThemeVisual.railColor);
          railMat.emissive.setHex(activeThemeVisual.railEmissive);
          railMat.emissiveIntensity = 0.32;
        }
      }

      // Sync 3D arena & center barrier scale for 1v1, 2v2, 3v3, and 5v5 (+50% W, +40% H over 3v3)
      // Goals stay exact fixed 1v1 dimensions while only the playable field & walls expand!
      const nextDim = getArenaDimForMode(state.mode);
      const nextArenaKey = `${nextDim.pitchLength}x${nextDim.pitchWidth}`;
      if (nextArenaKey !== currentArenaKey) {
        currentArenaKey = nextArenaKey;
        updateArenaDimensions(nextDim);
        centerBarrierGroup.scale.set(1, 1, nextDim.pitchWidth / ARENA_DIM.pitchWidth);
      }

      // Consume typed physics events for camera trauma shake & 1-draw-call instanced sparks
      if (state.events && state.events.length > 0) {
        for (let i = 0; i < state.events.length; i++) {
          const ev = state.events[i];
          if (ev.type === 'post_hit') {
            cameraTrauma = Math.min(1, cameraTrauma + 0.24 + ev.intensity * 0.34);
            spawnSparkBurst(ev.x, 0.16, ev.z, 6, 0xfef08a, 0.8 + ev.intensity * 0.6);
          } else if (ev.type === 'robot_clash') {
            if (ev.intensity > 0.32) {
              cameraTrauma = Math.min(1, cameraTrauma + ev.intensity * 0.34);
              spawnSparkBurst(ev.x, 0.14, ev.z, 6, 0xfdba74, 0.7 + ev.intensity * 0.6);
            }
          } else if (ev.type === 'breakdown_strain') {
            spawnSparkBurst(ev.x, 0.16, ev.z, 4, 0xf59e0b, 0.75);
          } else if (ev.type === 'breakdown') {
            cameraTrauma = Math.min(1, cameraTrauma + 0.56);
            spawnSparkBurst(ev.x, 0.18, ev.z, 12, 0xef4444, 1.25);
          } else if (ev.type === 'ball_kick' && ev.intensity > 0.72) {
            cameraTrauma = Math.min(1, cameraTrauma + 0.1);
            spawnSparkBurst(ev.x, 0.12, ev.z, 3, 0x38bdf8, 0.65);
          }
        }
      }
      if (state.goalBannerTimer > 1.2 && state.goalBannerTimer > prevGoalBannerTimer + 0.35) {
        cameraTrauma = Math.min(1, cameraTrauma + 0.65);
        const goalSparkColor = state.lastScorer === 'home' ? 0xf97316 : 0x38bdf8;
        spawnSparkBurst(state.ball.x, 0.22, state.ball.z, 14, goalSparkColor, 1.35);
      }
      prevGoalBannerTimer = state.goalBannerTimer ?? 0;
      cameraTrauma = Math.max(0, cameraTrauma - clampedDt * 2.1);

      // Sync active robots and hide any unused robot visuals from previous modes (zero-GC pre-allocated Set)
      activeIds.clear();
      for (let i = 0; i < state.robots.length; i++) {
        const robot = state.robots[i];
        if (robot.hidden) continue;
        activeIds.add(robot.id);
        const visual = getOrCreateRobotVisual(robot, state.mode);
        visual.root.visible = true;
        visual.labelSprite.visible = true;
        applyRobotVisual(visual, robot, state.phase, clampedDt);
      }
      robotVisuals.forEach(hideInactiveVisual);

      const dx = state.ball.x - lastBallX;
      const dz = state.ball.z - lastBallZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.0001 && dist < 1.2) {
        rollAxis.set(dz / dist, 0, -dx / dist);
        rollQuat.setFromAxisAngle(rollAxis, dist / state.ball.radius);
        ballMesh.quaternion.premultiply(rollQuat);
      }

      // Smooth ball pop-in scale right after goal respawn (works on both Host and Spectator streams)
      const respawnFinished = prevGoalRespawnTimer > 0 && state.goalRespawnTimer <= 0;
      const jumpedToCenter =
        dist > 1.2 && Math.hypot(state.ball.x, state.ball.z) < 1.65 && state.phase === 'PLAYING';
      if (respawnFinished || jumpedToCenter) {
        ballPopTimer = 0.28;
      }
      prevGoalRespawnTimer = state.goalRespawnTimer ?? 0;
      lastBallX = state.ball.x;
      lastBallZ = state.ball.z;

      let ballScale = 1;
      if (ballPopTimer > 0) {
        ballPopTimer = Math.max(0, ballPopTimer - clampedDt);
        const t = 1 - ballPopTimer / 0.28;
        ballScale = t < 0.7 ? 0.22 + (t / 0.7) * 0.9 : 1.12 - ((t - 0.7) / 0.3) * 0.12;
      }
      ballMesh.scale.setScalar(ballScale);
      ballShadow.scale.setScalar(ballScale);
      ballMesh.position.set(state.ball.x, state.ball.radius * ballScale, state.ball.z);
      ballShadow.position.set(state.ball.x, 0.005, state.ball.z);
      updateSparks(clampedDt);
      updateBallTrail(
        state.ball.x,
        state.ball.radius * ballScale,
        state.ball.z,
        Math.hypot(state.ball.vx, state.ball.vz),
        clampedDt,
        respawnFinished || jumpedToCenter,
      );

      // Pulsing amber/red warning ring around ball on deadlock or idle countdown
      if (state.phase === 'PLAYING' && (state.deadlockCount !== null || state.idleCountdown !== null)) {
        const isUrgent =
          state.deadlockCount === 3 || (state.idleCountdown !== null && state.idleCountdown < 2.5);
        const freq = state.deadlockCount !== null ? 14 : 7;
        const wave = 0.5 + 0.5 * Math.sin(animClock * freq);
        ballWarningRing.visible = true;
        ballWarningRing.position.set(state.ball.x, 0.011, state.ball.z);
        ballWarningRing.scale.setScalar(1.0 + wave * 0.24);
        ballWarningMat.color.setHex(isUrgent ? 0xef4444 : 0xf59e0b);
        ballWarningMat.opacity = 0.4 + wave * 0.45;
      } else {
        ballWarningRing.visible = false;
      }

      // Show glowing Center Energy Barrier during READY & 3-2-1 COUNTDOWN; drop immediately on PLAYING!
      const showCenterBarrier = state.phase === 'READY' || state.phase === 'COUNTDOWN';
      centerBarrierGroup.visible = showCenterBarrier;
      if (showCenterBarrier) {
        const wave = 0.5 + 0.5 * Math.sin(animClock * (state.phase === 'COUNTDOWN' ? 14 : 5));
        barrierWallMat.color.setHex(state.phase === 'COUNTDOWN' ? 0x38bdf8 : 0xf59e0b);
        barrierWallMat.opacity = 0.16 + wave * 0.14;
        barrierRailMat.color.setHex(state.phase === 'COUNTDOWN' ? 0x7dd3fc : 0xfbbf24);
        barrierRailMat.opacity = 0.72 + wave * 0.25;
      }

      // Skip GPU render pass when tab/document is hidden to save 100% GPU work
      if (typeof document !== 'undefined' && document.hidden) return;

      const zoomAlpha = 1 - Math.exp(-14 * clampedDt);
      smoothCameraZoom += (targetCameraZoom - smoothCameraZoom) * zoomAlpha;
      if (Math.abs(targetCameraZoom - smoothCameraZoom) < 0.0005) {
        smoothCameraZoom = targetCameraZoom;
      }

      const fullW = cachedW;
      const fullH = cachedH;
      const isSixScreenChase =
        cameraMode === 'chase' &&
        spectateTarget === 'all' &&
        state.mode === '3v3-cpu' &&
        state.phase !== 'READY' &&
        state.phase !== 'MODE_SELECT' &&
        state.robots.length >= 6;
      const isFourScreenChase =
        cameraMode === 'chase' &&
        spectateTarget === 'all' &&
        state.mode === '2v2-cpu' &&
        state.phase !== 'READY' &&
        state.phase !== 'MODE_SELECT' &&
        state.robots.length >= 4;
      const isSplitScreen =
        cameraMode === 'chase' &&
        spectateTarget === 'all' &&
        state.mode === '2p-1v1' &&
        state.phase !== 'READY' &&
        state.phase !== 'MODE_SELECT' &&
        state.robots.length >= 2;

      if (isSixScreenChase || isFourScreenChase) {
        const camCount = isSixScreenChase ? 6 : 4;
        if (needsChaseYawSeed) {
          for (let i = 0; i < camCount; i++) {
            sixCams[i].yaw = state.robots[i].heading;
          }
          needsChaseYawSeed = false;
        }
        const yawAlpha = 1 - Math.exp(-9.5 * clampedDt);
        const posAlpha = 1 - Math.exp(-12.0 * clampedDt);
        const sixOrbit = 1.75;
        const sixHoriz = Math.cos(chasePitchAngle) * sixOrbit;
        const sixHeight = 0.22 + Math.sin(chasePitchAngle) * sixOrbit;
        const cols = isSixScreenChase ? 3 : 2;
        const rows = 2;
        const cellW = Math.floor(fullW / cols);
        const cellH = Math.floor(fullH / rows);

        renderer.setScissorTest(true);
        for (let i = 0; i < camCount; i++) {
          const robot = state.robots[i];
          const sc = sixCams[i];
          const col = i % cols;
          const row = Math.floor(i / cols); // 0 = top row (P1-P3), 1 = bottom row (P4-P6)
          const vx = col * cellW;
          const vw = col === cols - 1 ? fullW - vx : cellW;
          // WebGL y=0 is bottom, so row 0 sits at top (y = fullH - cellH)
          const vy = row === 0 ? fullH - cellH : 0;
          const vh = row === 0 ? cellH : fullH - cellH;

          sc.yaw = normalizeAngle(sc.yaw + normalizeAngle(robot.heading - sc.yaw) * yawAlpha);
          const fx = Math.cos(sc.yaw);
          const fz = -Math.sin(sc.yaw);
          sc.desiredPos.set(robot.x - fx * sixHoriz, sixHeight, robot.z - fz * sixHoriz);
          sc.desiredTarget.set(robot.x + fx * 0.85, 0.15, robot.z + fz * 0.85);
          sc.pos.lerp(sc.desiredPos, posAlpha);
          sc.target.lerp(sc.desiredTarget, posAlpha);

          const nextCellAspect = vw / Math.max(vh, 1);
          if (
            Math.abs(sc.cam.aspect - nextCellAspect) > 1e-4 ||
            Math.abs(sc.cam.zoom - smoothCameraZoom) > 1e-4
          ) {
            sc.cam.aspect = nextCellAspect;
            sc.cam.zoom = smoothCameraZoom;
            sc.cam.updateProjectionMatrix();
          }
          sc.cam.position.copy(sc.pos);
          sc.cam.lookAt(sc.target);

          renderer.setViewport(vx, vy, vw, vh);
          renderer.setScissor(vx, vy, vw, vh);
          renderer.render(scene, sc.cam);
        }
        renderer.setScissorTest(false);
      } else if (isSplitScreen) {
        const halfW = Math.floor(fullW / 2);
        const rightW = fullW - halfW;

        const nextAspect1 = halfW / fullH;
        if (
          Math.abs(camera.aspect - nextAspect1) > 1e-4 ||
          Math.abs(camera.zoom - smoothCameraZoom) > 1e-4
        ) {
          camera.aspect = nextAspect1;
          camera.zoom = smoothCameraZoom;
          camera.updateProjectionMatrix();
        }
        const nextAspect2 = rightW / fullH;
        if (
          Math.abs(cameraP2.aspect - nextAspect2) > 1e-4 ||
          Math.abs(cameraP2.zoom - smoothCameraZoom) > 1e-4
        ) {
          cameraP2.aspect = nextAspect2;
          cameraP2.zoom = smoothCameraZoom;
          cameraP2.updateProjectionMatrix();
        }

        updateSplitCameras(state, dt);

        renderer.setScissorTest(true);

        // Left half: Player 1 (Orange) overhead/chase
        renderer.setViewport(0, 0, halfW, fullH);
        renderer.setScissor(0, 0, halfW, fullH);
        renderer.render(scene, camera);

        // Right half: Player 2 (Blue) overhead/chase
        renderer.setViewport(halfW, 0, rightW, fullH);
        renderer.setScissor(halfW, 0, rightW, fullH);
        renderer.render(scene, cameraP2);

        renderer.setScissorTest(false);
      } else {
        const nextFullAspect = fullW / fullH;
        if (
          Math.abs(camera.aspect - nextFullAspect) > 1e-4 ||
          Math.abs(camera.zoom - smoothCameraZoom) > 1e-4
        ) {
          camera.aspect = nextFullAspect;
          camera.zoom = smoothCameraZoom;
          camera.updateProjectionMatrix();
        }
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, fullW, fullH);

        updateSingleCamera(state, dt);
        renderer.render(scene, camera);
      }
    },

    setCameraMode(mode: CameraMode) {
      cameraMode = mode;
      if (mode === 'chase') {
        // Seed smoothChaseYaw immediately to the chased robot's heading so camera never whips from yaw 0
        chaseYawOffset = 0;
        chasePitchAngle = 0.56;
        needsChaseYawSeed = true;
        if (lastRobots.length > 0) {
          seedChaseYawFromRobots(lastRobots);
        }
      }
    },

    setFlippedOverhead(flipped: boolean) {
      if (flippedOverhead === flipped) return;
      flippedOverhead = flipped;
      // Instant clean 180° side-swap in Overhead / Top View so the camera never passes through the zenith gimbal singularity
      if (cameraMode !== 'chase') {
        camPos.z = -camPos.z;
        camTarget.z = -camTarget.z;
      }
    },

    setSpectateTarget(target: PlayerSlot | 'all') {
      spectateTarget = target;
      chaseYawOffset = 0;
      needsChaseYawSeed = true;
      if (lastRobots.length > 0) {
        seedChaseYawFromRobots(lastRobots);
      }
    },

    rotateChasePov(deltaYaw: number, deltaPitch: number) {
      if (cameraMode !== 'chase') return;
      chaseYawOffset = normalizeAngle(chaseYawOffset + deltaYaw);
      chasePitchAngle = clamp(chasePitchAngle + deltaPitch, 0.22, 1.12);
    },

    resetChasePov() {
      chaseYawOffset = 0;
      chasePitchAngle = 0.56;
    },

    setTheme(darkMode: boolean) {
      isDarkMode = darkMode;
      applyActiveBackground();
    },

    setArenaBackdrop(backdrop: ArenaBackdropId | null) {
      const nextBackdrop = normalizeArenaBackdrop(backdrop);
      if (disposed || activeBackdropId === nextBackdrop) return;
      activeBackdropId = nextBackdrop;
      applyActiveBackground();
      syncArenaTheme(nextBackdrop);
    },

    setFocusMode(focused: boolean) {
      if (disposed || focusMode === focused) return;
      focusMode = focused;
      applyDprIfChanged();
    },

    setGraphicsQuality(quality: GraphicsQuality) {
      if (disposed || graphicsQuality === quality) return;
      applyGraphicsQuality(quality);
    },

    resize() {
      if (disposed) return;
      cachedW = Math.max(container.clientWidth, 260);
      cachedH = Math.max(container.clientHeight, 220);
      cachedIsMobileDevice =
        isCoarsePointer ||
        Math.min(window.innerWidth, window.innerHeight) < 540 ||
        window.innerWidth < 900;
      lastAppliedDpr = Math.round(computeTargetDpr() * 20) / 20;
      renderer.setPixelRatio(lastAppliedDpr);
      camera.aspect = cachedW / cachedH;
      camera.updateProjectionMatrix();
      renderer.setSize(cachedW, cachedH, false);
      applyActiveBackground();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      container.removeEventListener('wheel', handleContainerWheelZoom);
      window.removeEventListener('keydown', handleWindowKeyZoom);
      if (zoomPillHideTimer !== null) {
        window.clearTimeout(zoomPillHideTimer);
        zoomPillHideTimer = null;
      }
      if (zoomPill.parentNode === container) {
        container.removeChild(zoomPill);
      }
      dracoLoader.dispose();
      envTarget.dispose();
      for (const tex of backdropTextures.values()) {
        tex.dispose();
      }
      backdropTextures.clear();

      // Dispose per-robot owned resources without touching shared GLB geometries/non-PLA materials
      for (const visual of robotVisuals.values()) {
        scene.remove(visual.root);
        scene.remove(visual.labelSprite);
        scene.remove(visual.readySprite);
        visual.labelTexture.dispose();
        visual.labelSprite.material.dispose();
        visual.readySprite.material.map?.dispose();
        visual.readySprite.material.dispose();
        for (const m of visual.bodyPlaMats) m.dispose();
        for (const m of visual.armPlaMats) m.dispose();
        if (!visual.hasGlb) {
          disposeObject3D(visual.modelSlot);
        } else {
          visual.modelSlot.clear();
        }
        // Dispose ground shadow disc & ring geometries owned by visual.root
        for (const child of visual.root.children) {
          if (child === visual.modelSlot) continue;
          if (child instanceof THREE.Mesh) {
            child.geometry?.dispose();
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) m?.dispose();
          }
        }
      }
      robotVisuals.clear();

      if (loadedGlbSource) {
        disposeObject3D(loadedGlbSource);
        loadedGlbSource = null;
      }

      disposeObject3D(arenaBoard);
      disposeObject3D(ballMesh);
      disposeObject3D(ballShadow);
      disposeObject3D(ballWarningRing);
      disposeObject3D(centerBarrierGroup);
      sparkGeo.dispose();
      sparkMat.dispose();
      trailGeo.dispose();
      trailMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
