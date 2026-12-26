import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadCachedGlbScene } from '../shared/sharedDracoLoader';
import { ARENA_DIM, getArenaDimForMode } from './physics';
import { normalizeArenaBackdrop, resolveRobotHex } from './types';
import type { BroadcastCameraOverride } from '../shared/cinematics';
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

export type { BroadcastCameraOverride };
export type GraphicsQuality = 'high' | 'fast';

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
  setCinematicOverride(override: BroadcastCameraOverride | null): void;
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

interface GoalNetPanel {
  geometry: THREE.BufferGeometry;
  restPos: Float32Array;
  pinWeight: Float32Array;
  role: 'back' | 'left' | 'right' | 'roof';
}

interface GoalVisual {
  group: THREE.Group;
  postMat: THREE.MeshStandardMaterial;
  ledMat: THREE.MeshStandardMaterial;
  netMat: THREE.MeshStandardMaterial;
  floorMat: THREE.MeshStandardMaterial;
  triggerRipple: (impactY: number, impactZ: number, impactSpeed: number) => void;
  resetRipple: () => void;
  updateNetPhysics: (
    dt: number,
    ballLocalX: number | null,
    ballLocalY: number,
    ballLocalZ: number,
    ballRadius: number,
    goalFlashIntensity: number,
  ) => void;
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
  deckColor: number;
  railColor: number;
  railEmissive: number;
  rimLightColor: number;
  skyZenith: number;
  skyHorizon: number;
  skyGround: number;
  skyGlow: number;
  fogColor: number;
  fogDensity: number;
  stadiumBodyColor: number;
  stadiumRibColor: number;
  ribbonPrimary: number;
  ribbonSecondary: number;
  spotlightColor: number;
  particleColorA: number;
  particleColorB: number;
  particleDriftMode: number;
}

const DEFAULT_ARENA_THEME_VISUAL: ArenaThemeVisual = {
  floorInner: '#14335c',
  floorOuter: '#0b1e38',
  lineColor: 'rgba(241, 245, 249, 0.88)',
  creaseLeftColor: 'rgba(241, 245, 249, 0.88)',
  creaseRightColor: 'rgba(241, 245, 249, 0.88)',
  wallColor: 0x1c293d,
  wallRoughness: 0.36,
  wallMetalness: 0.52,
  baseColor: 0x0d1626,
  deckColor: 0x101c2f,
  railColor: 0x38bdf8,
  railEmissive: 0x0ea5e9,
  rimLightColor: 0x60a5fa,
  skyZenith: 0x030812,
  skyHorizon: 0x0c213d,
  skyGround: 0x02060e,
  skyGlow: 0x0ea5e9,
  fogColor: 0x071529,
  fogDensity: 0.021,
  stadiumBodyColor: 0x0e1929,
  stadiumRibColor: 0x1b2c45,
  ribbonPrimary: 0x38bdf8,
  ribbonSecondary: 0xf05a1a,
  spotlightColor: 0x7dd3fc,
  particleColorA: 0x38bdf8,
  particleColorB: 0xfbbf24,
  particleDriftMode: 0,
};

const ARENA_THEME_VISUALS: Record<ArenaBackdropId, ArenaThemeVisual> = {
  winter: {
    floorInner: '#13345e',
    floorOuter: '#081a36',
    lineColor: 'rgba(235, 248, 255, 0.92)',
    creaseLeftColor: 'rgba(186, 230, 253, 0.94)',
    creaseRightColor: 'rgba(186, 230, 253, 0.94)',
    wallColor: 0x7e9bb8,
    wallRoughness: 0.42,
    wallMetalness: 0.38,
    baseColor: 0x15253b,
    deckColor: 0x1b304a,
    railColor: 0x67e8f9,
    railEmissive: 0x38bdf8,
    rimLightColor: 0x7dd3fc,
    skyZenith: 0x040d1d,
    skyHorizon: 0x12395e,
    skyGround: 0x030a16,
    skyGlow: 0x67e8f9,
    fogColor: 0x0b2542,
    fogDensity: 0.023,
    stadiumBodyColor: 0x14263d,
    stadiumRibColor: 0x264161,
    ribbonPrimary: 0x67e8f9,
    ribbonSecondary: 0xbae6fd,
    spotlightColor: 0xa5f3fc,
    particleColorA: 0xe0f2fe,
    particleColorB: 0x67e8f9,
    particleDriftMode: 1,
  },
  volcano: {
    floorInner: '#1e171b',
    floorOuter: '#0e0b0f',
    lineColor: 'rgba(248, 236, 224, 0.86)',
    creaseLeftColor: 'rgba(248, 113, 113, 0.92)',
    creaseRightColor: 'rgba(251, 146, 60, 0.92)',
    wallColor: 0x2f1f1d,
    wallRoughness: 0.56,
    wallMetalness: 0.42,
    baseColor: 0x170d0d,
    deckColor: 0x211312,
    railColor: 0xf97316,
    railEmissive: 0xea580c,
    rimLightColor: 0xfb923c,
    skyZenith: 0x0d0404,
    skyHorizon: 0x3a120a,
    skyGround: 0x080202,
    skyGlow: 0xf97316,
    fogColor: 0x1d0906,
    fogDensity: 0.024,
    stadiumBodyColor: 0x1a1010,
    stadiumRibColor: 0x301b18,
    ribbonPrimary: 0xf97316,
    ribbonSecondary: 0xef4444,
    spotlightColor: 0xfb923c,
    particleColorA: 0xfb923c,
    particleColorB: 0xfde047,
    particleDriftMode: 2,
  },
  forest: {
    floorInner: '#122324',
    floorOuter: '#081214',
    lineColor: 'rgba(236, 253, 245, 0.88)',
    creaseLeftColor: 'rgba(34, 211, 238, 0.92)',
    creaseRightColor: 'rgba(251, 191, 36, 0.92)',
    wallColor: 0x1d362d,
    wallRoughness: 0.44,
    wallMetalness: 0.44,
    baseColor: 0x0c1a15,
    deckColor: 0x12261f,
    railColor: 0x34d399,
    railEmissive: 0x10b981,
    rimLightColor: 0x34d399,
    skyZenith: 0x030e0b,
    skyHorizon: 0x0b3228,
    skyGround: 0x020807,
    skyGlow: 0x10b981,
    fogColor: 0x07201a,
    fogDensity: 0.023,
    stadiumBodyColor: 0x0d1f19,
    stadiumRibColor: 0x18382e,
    ribbonPrimary: 0x34d399,
    ribbonSecondary: 0xfbbf24,
    spotlightColor: 0x6ee7b7,
    particleColorA: 0x34d399,
    particleColorB: 0xfde047,
    particleDriftMode: 3,
  },
  summer: {
    floorInner: '#15304a',
    floorOuter: '#0a1b2e',
    lineColor: 'rgba(248, 250, 252, 0.9)',
    creaseLeftColor: 'rgba(56, 189, 248, 0.94)',
    creaseRightColor: 'rgba(251, 191, 36, 0.94)',
    wallColor: 0x2d4a66,
    wallRoughness: 0.36,
    wallMetalness: 0.48,
    baseColor: 0x102336,
    deckColor: 0x163047,
    railColor: 0x22d3ee,
    railEmissive: 0x06b6d4,
    rimLightColor: 0xfbbf24,
    skyZenith: 0x051426,
    skyHorizon: 0x113d5c,
    skyGround: 0x040d19,
    skyGlow: 0x22d3ee,
    fogColor: 0x0b283f,
    fogDensity: 0.02,
    stadiumBodyColor: 0x12283d,
    stadiumRibColor: 0x1e3f5c,
    ribbonPrimary: 0x22d3ee,
    ribbonSecondary: 0xf59e0b,
    spotlightColor: 0xfde68a,
    particleColorA: 0xfbbf24,
    particleColorB: 0x22d3ee,
    particleDriftMode: 0,
  },
  galaxy: {
    floorInner: '#0e1d3b',
    floorOuter: '#040a18',
    lineColor: 'rgba(226, 244, 255, 0.9)',
    creaseLeftColor: 'rgba(56, 189, 248, 0.95)',
    creaseRightColor: 'rgba(251, 191, 36, 0.94)',
    wallColor: 0x22334d,
    wallRoughness: 0.3,
    wallMetalness: 0.62,
    baseColor: 0x081224,
    deckColor: 0x0e1c36,
    railColor: 0x38bdf8,
    railEmissive: 0x0ea5e9,
    rimLightColor: 0x7dd3fc,
    skyZenith: 0x020612,
    skyHorizon: 0x0b2042,
    skyGround: 0x01040b,
    skyGlow: 0x38bdf8,
    fogColor: 0x051128,
    fogDensity: 0.017,
    stadiumBodyColor: 0x0b162b,
    stadiumRibColor: 0x182b4a,
    ribbonPrimary: 0x38bdf8,
    ribbonSecondary: 0xfbbf24,
    spotlightColor: 0x7dd3fc,
    particleColorA: 0xe0f2fe,
    particleColorB: 0xfbbf24,
    particleDriftMode: 0,
  },
};

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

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

function createPitchTexture(maxAnisotropy = 16): PitchTextureController {
  // Crisp 2x high-DPI supersampled canvas (2400 x 1600) so field lines, center emblem & arc text stay razor-sharp at any zoom
  const w = 1200;
  const h = 800;
  const texScale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = w * texScale;
  canvas.height = h * texScale;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(maxAnisotropy, 16);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;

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
    ctx.setTransform(texScale, 0, 0, texScale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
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

function createSoccerBallTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const texScale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = w * texScale;
  canvas.height = h * texScale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }
  ctx.setTransform(texScale, 0, 0, texScale, 0, 0);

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
  texture.anisotropy = Math.min(maxAnisotropy, 16);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

/**
 * High-DPI tileable woven diamond-cord goal net RGBA texture (512 x 512).
 * Leaves open transparent gaps so the ball stays clearly visible inside the net while braided
 * cords & woven knots read crisply at both Overhead telephoto and slow-mo replay distances.
 */
function createGoalNetTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    // Ultra-subtle translucent cloth sheen so the mesh volume reads cleanly against dark arena floors
    ctx.fillStyle = 'rgba(226, 232, 240, 0.045)';
    ctx.fillRect(0, 0, size, size);

    const cells = 4;
    const step = size / cells;
    const strokeDiagonals = (color: string, width: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'square';
      ctx.beginPath();
      for (let i = -cells; i <= cells * 2; i++) {
        const offset = i * step;
        ctx.moveTo(offset, 0);
        ctx.lineTo(offset + size, size);
        ctx.moveTo(offset, size);
        ctx.lineTo(offset + size, 0);
      }
      ctx.stroke();
    };

    // Subtle dark-slate rope shadow outline, crisp braided white-silver cord core, bright specular thread
    strokeDiagonals('rgba(15, 23, 42, 0.42)', 11);
    strokeDiagonals('rgba(241, 245, 249, 0.94)', 6.8);
    strokeDiagonals('rgba(255, 255, 255, 0.98)', 2.4);

    // Woven knot highlights at every diamond intersection
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    for (let ix = 0; ix <= cells * 2; ix++) {
      for (let iy = 0; iy <= cells * 2; iy++) {
        if ((ix + iy) % 2 !== 0) continue;
        const kx = ix * (step * 0.5);
        const ky = iy * (step * 0.5);
        ctx.beginPath();
        ctx.arc(kx, ky, 5.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  return tex;
}

function buildSubdividedNetPanel(
  p00: [number, number, number],
  p10: [number, number, number],
  p01: [number, number, number],
  p11: [number, number, number],
  segU: number,
  segV: number,
  role: GoalNetPanel['role'],
  sag: [number, number, number],
  pinFn: (u: number, v: number) => number,
): GoalNetPanel {
  const cols = segU + 1;
  const rows = segV + 1;
  const vertCount = cols * rows;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const pinWeight = new Float32Array(vertCount);

  // Measure real-world span along U and V so net diamond cells are 100% uniform across back, roof & side panels
  const spanU =
    (Math.hypot(p10[0] - p00[0], p10[1] - p00[1], p10[2] - p00[2]) +
      Math.hypot(p11[0] - p01[0], p11[1] - p01[1], p11[2] - p01[2])) *
    0.5;
  const spanV =
    (Math.hypot(p01[0] - p00[0], p01[1] - p00[1], p01[2] - p00[2]) +
      Math.hypot(p11[0] - p10[0], p11[1] - p10[1], p11[2] - p10[2])) *
    0.5;
  const tilesPerMeter = 3.1; // 3.1 tiles/m * 4 diamonds/tile = ~12.4 crisp cells/m

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const invV = 1 - v;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const invU = 1 - u;
      const idx = iv * cols + iu;
      const w00 = invU * invV;
      const w10 = u * invV;
      const w01 = invU * v;
      const w11 = u * v;
      const drape = Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      positions[idx * 3] =
        p00[0] * w00 + p10[0] * w10 + p01[0] * w01 + p11[0] * w11 + sag[0] * drape;
      positions[idx * 3 + 1] =
        p00[1] * w00 + p10[1] * w10 + p01[1] * w01 + p11[1] * w11 + sag[1] * drape;
      positions[idx * 3 + 2] =
        p00[2] * w00 + p10[2] * w10 + p01[2] * w01 + p11[2] * w11 + sag[2] * drape;
      uvs[idx * 2] = u * spanU * tilesPerMeter;
      uvs[idx * 2 + 1] = v * spanV * tilesPerMeter;
      pinWeight[idx] = clamp(pinFn(u, v), 0, 1);
    }
  }

  const indices: number[] = [];
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return {
    geometry,
    restPos: new Float32Array(positions),
    pinWeight,
    role,
  };
}

function buildGoalMesh(side: 'home' | 'away', sharedNetTexture: THREE.CanvasTexture): GoalVisual {
  const group = new THREE.Group();
  const accentColor = side === 'home' ? 0xf05a1a : 0x38bdf8;
  const postRadius = 0.028;
  const supportRadius = 0.017;
  const gw = ARENA_DIM.goalWidth;
  const hw = gw / 2;
  const gh = ARENA_DIM.goalHeight;
  const gd = ARENA_DIM.goalDepth;
  const dir = side === 'home' ? -1 : 1;

  const topRearX = dir * gd * 0.84;
  const topRearY = gh * 0.9;
  const botRearX = dir * gd;
  const botY = 0.018;

  // Sleek metallic tubular front goal frame (subtly team-colored brushed anodized finish)
  const postMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.24,
    metalness: 0.66,
    fog: false,
  });

  // Engineered gunmetal rear stanchions & base frame
  const supportMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.3,
    metalness: 0.72,
    fog: false,
  });

  // Crisp glowing team LED goal-line bar & inner post/crossbar edge accents
  const ledMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.15,
    fog: false,
  });

  const addTubeBetween = (
    a: [number, number, number],
    b: [number, number, number],
    radius: number,
    mat: THREE.Material,
    radialSegs = 12,
  ) => {
    const va = new THREE.Vector3(a[0], a[1], a[2]);
    const vb = new THREE.Vector3(b[0], b[1], b[2]);
    const delta = new THREE.Vector3().subVectors(vb, va);
    const len = delta.length();
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, len, radialSegs),
      mat,
    );
    mesh.position.copy(va).add(vb).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    group.add(mesh);
  };

  // Front vertical posts & crossbar + seamless spherical elbow joints + ground collars
  addTubeBetween([0, 0, -hw], [0, gh, -hw], postRadius, postMat, 16);
  addTubeBetween([0, 0, hw], [0, gh, hw], postRadius, postMat, 16);
  addTubeBetween([0, gh, -hw], [0, gh, hw], postRadius, postMat, 16);

  const elbowGeo = new THREE.SphereGeometry(postRadius * 1.04, 12, 10);
  const elbowL = new THREE.Mesh(elbowGeo, postMat);
  elbowL.position.set(0, gh, -hw);
  const elbowR = new THREE.Mesh(elbowGeo, postMat);
  elbowR.position.set(0, gh, hw);
  group.add(elbowL, elbowR);

  const collarGeo = new THREE.CylinderGeometry(postRadius * 1.42, postRadius * 1.56, 0.024, 14);
  const collarFL = new THREE.Mesh(collarGeo, supportMat);
  collarFL.position.set(0, 0.012, -hw);
  const collarFR = new THREE.Mesh(collarGeo, supportMat);
  collarFR.position.set(0, 0.012, hw);
  group.add(collarFL, collarFR);

  // Slim engineered rear support stanchions & ground frame matching exact net silhouette
  addTubeBetween([0, gh, -hw], [topRearX, topRearY, -hw], supportRadius, supportMat, 10);
  addTubeBetween([0, gh, hw], [topRearX, topRearY, hw], supportRadius, supportMat, 10);
  addTubeBetween([topRearX, topRearY, -hw], [botRearX, botY, -hw], supportRadius, supportMat, 10);
  addTubeBetween([topRearX, topRearY, hw], [botRearX, botY, hw], supportRadius, supportMat, 10);
  addTubeBetween([topRearX, topRearY, -hw], [topRearX, topRearY, hw], supportRadius, supportMat, 10);
  addTubeBetween([botRearX, botY, -hw], [botRearX, botY, hw], supportRadius, supportMat, 10);
  addTubeBetween([0, botY, -hw], [botRearX, botY, -hw], supportRadius * 0.9, supportMat, 10);
  addTubeBetween([0, botY, hw], [botRearX, botY, hw], supportRadius * 0.9, supportMat, 10);

  // Subtle glowing goal-line LED strip + slim inner frame edge accents
  const goalLineLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.008, gw - postRadius * 2.2),
    ledMat,
  );
  goalLineLed.position.set(0, 0.006, 0);
  group.add(goalLineLed);

  const crossbarLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.012, gw - postRadius * 2.1),
    ledMat,
  );
  crossbarLed.position.set(-dir * (postRadius * 0.85), gh - postRadius * 0.55, 0);
  group.add(crossbarLed);

  const postLedGeo = new THREE.BoxGeometry(0.012, gh - postRadius * 1.4, 0.012);
  const postLedL = new THREE.Mesh(postLedGeo, ledMat);
  postLedL.position.set(-dir * (postRadius * 0.82), gh * 0.5, -hw + postRadius * 0.52);
  const postLedR = new THREE.Mesh(postLedGeo, ledMat);
  postLedR.position.set(-dir * (postRadius * 0.82), gh * 0.5, hw - postRadius * 0.52);
  group.add(postLedL, postLedR);

  // Realistic translucent woven mesh net material (crisp white-silver cords + subtle team emissive sheen)
  const netMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    map: sharedNetTexture,
    emissive: accentColor,
    emissiveIntensity: 0.14,
    transparent: true,
    opacity: 0.92,
    roughness: 0.56,
    metalness: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
  });

  // 4 Subdivided deformable woven net panels with stored rest positions & frame-edge pin weights
  const backPanel = buildSubdividedNetPanel(
    [topRearX, topRearY, -hw],
    [topRearX, topRearY, hw],
    [botRearX, botY, -hw],
    [botRearX, botY, hw],
    16,
    8,
    'back',
    [-dir * 0.014, -0.012, 0],
    (u, v) => Math.pow(Math.sin(u * Math.PI) * Math.sin(v * Math.PI), 0.62),
  );
  const leftSidePanel = buildSubdividedNetPanel(
    [0, gh, -hw],
    [topRearX, topRearY, -hw],
    [0, botY, -hw],
    [botRearX, botY, -hw],
    8,
    8,
    'left',
    [0, -0.008, 0.008],
    (u, v) => Math.pow(Math.sin(u * Math.PI * 0.82) * Math.sin(v * Math.PI), 0.72),
  );
  const rightSidePanel = buildSubdividedNetPanel(
    [0, gh, hw],
    [topRearX, topRearY, hw],
    [0, botY, hw],
    [botRearX, botY, hw],
    8,
    8,
    'right',
    [0, -0.008, -0.008],
    (u, v) => Math.pow(Math.sin(u * Math.PI * 0.82) * Math.sin(v * Math.PI), 0.72),
  );
  const roofPanel = buildSubdividedNetPanel(
    [0, gh, -hw],
    [0, gh, hw],
    [topRearX, topRearY, -hw],
    [topRearX, topRearY, hw],
    14,
    6,
    'roof',
    [0, -0.012, 0],
    (u, v) => Math.pow(Math.sin(u * Math.PI) * Math.sin(v * Math.PI), 0.68),
  );

  const panels: GoalNetPanel[] = [backPanel, leftSidePanel, rightSidePanel, roofPanel];
  for (const panel of panels) {
    const netMesh = new THREE.Mesh(panel.geometry, netMat);
    netMesh.renderOrder = 4;
    group.add(netMesh);
  }

  const floorMat = new THREE.MeshStandardMaterial({
    color: side === 'home' ? 0x2b1710 : 0x0f253a,
    roughness: 0.88,
    fog: false,
  });
  const goalFloor = new THREE.Mesh(new THREE.BoxGeometry(gd, 0.02, gw), floorMat);
  goalFloor.position.set(dir * (gd * 0.5), -0.01, 0);
  group.add(goalFloor);

  // 60fps Dynamic Damped Spring-Wave Net Ripple + Physical Ball-Contact Pocket Bulge
  let rippleActive = false;
  let rippleTime = 0;
  let impactY = 0.16;
  let impactZ = 0;
  let rippleStrength = 0;
  let isDeformed = false;
  const impactX = dir * gd * 0.92;

  const restorePanelsToRest = () => {
    for (let p = 0; p < panels.length; p++) {
      const panel = panels[p];
      const posAttr = panel.geometry.attributes.position as THREE.BufferAttribute;
      (posAttr.array as Float32Array).set(panel.restPos);
      posAttr.needsUpdate = true;
    }
    isDeformed = false;
  };

  const triggerRipple = (y: number, z: number, speed: number) => {
    rippleActive = true;
    rippleTime = 0;
    impactY = clamp(y, 0.1, gh * 0.72);
    impactZ = clamp(z, -hw * 0.86, hw * 0.86);
    rippleStrength = clamp(0.068 + speed * 0.036, 0.075, 0.22);
  };

  const resetRipple = () => {
    rippleActive = false;
    rippleTime = 0;
    rippleStrength = 0;
    if (isDeformed) {
      restorePanelsToRest();
    }
  };

  const updateNetPhysics = (
    dt: number,
    ballLocalX: number | null,
    ballLocalY: number,
    ballLocalZ: number,
    ballRadius: number,
    goalFlashIntensity: number,
  ) => {
    ledMat.emissiveIntensity = 0.55 + goalFlashIntensity * 1.65;
    netMat.emissiveIntensity = 0.12 + goalFlashIntensity * 0.45;
    netMat.opacity = 0.92 + goalFlashIntensity * 0.06;

    if (!rippleActive && ballLocalX === null) {
      if (isDeformed) {
        restorePanelsToRest();
      }
      return;
    }

    if (rippleActive) {
      rippleTime += dt;
      if (rippleTime > 1.85 && ballLocalX === null) {
        rippleActive = false;
        restorePanelsToRest();
        return;
      }
    }

    const ramp = Math.min(1, rippleTime / 0.042);
    const waveEnv = rippleActive ? Math.exp(-2.85 * rippleTime) * ramp : 0;
    const primaryPulse = rippleActive ? 0.52 * Math.exp(-2.1 * rippleTime) : 0;

    for (let p = 0; p < panels.length; p++) {
      const panel = panels[p];
      const posAttr = panel.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const rest = panel.restPos;
      const pins = panel.pinWeight;
      const vCount = pins.length;

      for (let i = 0; i < vCount; i++) {
        const i3 = i * 3;
        const rx = rest[i3];
        const ry = rest[i3 + 1];
        const rz = rest[i3 + 2];
        const w = pins[i];

        if (w <= 0.001) {
          arr[i3] = rx;
          arr[i3 + 1] = ry;
          arr[i3 + 2] = rz;
          continue;
        }

        let nx = rx;
        let ny = ry;
        let nz = rz;

        if (waveEnv > 0.002) {
          const d = Math.hypot(rx - impactX, ry - impactY, rz - impactZ);
          const spatial = Math.exp(-d * d * 2.5);
          const osc = Math.sin(20.5 * rippleTime - d * 9.5);
          const disp = waveEnv * rippleStrength * spatial * (primaryPulse + 0.62 * osc) * w;

          if (panel.role === 'back') {
            nx += dir * disp;
            const pull = Math.abs(disp) * 0.32;
            ny += (impactY - ry) * pull;
            nz += (impactZ - rz) * pull;
          } else if (panel.role === 'left') {
            nz -= disp * 0.7;
            nx += dir * disp * 0.36;
          } else if (panel.role === 'right') {
            nz += disp * 0.7;
            nx += dir * disp * 0.36;
          } else {
            ny += disp * 0.55;
            nx += dir * disp * 0.34;
          }
        }

        // Physical ball-pocket wrap bulge whenever the ball presses against the woven net
        if (ballLocalX !== null) {
          if (panel.role === 'back') {
            const ballTipDepth = ballLocalX * dir + ballRadius * 1.12;
            const restDepth = nx * dir;
            if (ballTipDepth > restDepth - 0.05) {
              const dYZ = Math.hypot(ry - ballLocalY, rz - ballLocalZ);
              const influence = ballRadius * 2.7;
              if (dYZ < influence) {
                const u = 1 - dYZ / influence;
                const push = Math.max(0, ballTipDepth - restDepth + 0.045) * u * u * w;
                nx += dir * push;
              }
            }
          } else if (panel.role === 'left' && ballLocalZ < -hw + ballRadius * 1.55) {
            const dXY = Math.hypot(rx - ballLocalX, ry - ballLocalY);
            const influence = ballRadius * 2.4;
            if (dXY < influence) {
              const u = 1 - dXY / influence;
              const pen = Math.max(0, -hw + ballRadius * 1.15 - ballLocalZ);
              nz -= (0.025 + pen) * u * u * w;
            }
          } else if (panel.role === 'right' && ballLocalZ > hw - ballRadius * 1.55) {
            const dXY = Math.hypot(rx - ballLocalX, ry - ballLocalY);
            const influence = ballRadius * 2.4;
            if (dXY < influence) {
              const u = 1 - dXY / influence;
              const pen = Math.max(0, ballLocalZ - (hw - ballRadius * 1.15));
              nz += (0.025 + pen) * u * u * w;
            }
          }
        }

        arr[i3] = nx;
        arr[i3 + 1] = ny;
        arr[i3 + 2] = nz;
      }

      posAttr.needsUpdate = true;
    }
    isDeformed = true;
  };

  return {
    group,
    postMat,
    ledMat,
    netMat,
    floorMat,
    triggerRipple,
    resetRipple,
    updateNetPhysics,
  };
}

function buildArenaBoard(maxAnisotropy = 16): {
  board: THREE.Group;
  leftGoal: GoalVisual;
  rightGoal: GoalVisual;
  railMat: THREE.MeshStandardMaterial;
  outerLedMat: THREE.MeshStandardMaterial;
  centerGlowMat: THREE.MeshBasicMaterial;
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
      dim.pitchHalfX + 0.18,
      dim.pitchHalfZ + 0.18,
      dim.cornerRadius + 0.18,
    );
    return new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.17,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.03,
      bevelSegments: 2,
      curveSegments: 28,
    });
  };

  // Elevated beveled metallic arena apron deck surrounding the rink plinth
  const buildDeckGeo = (dim: ArenaDimensions) => {
    const deckShape = createRoundedRectShape(
      dim.pitchHalfX + 0.72,
      dim.pitchHalfZ + 0.64,
      dim.cornerRadius + 0.64,
    );
    return new THREE.ExtrudeGeometry(deckShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.09,
      bevelSegments: 2,
      curveSegments: 28,
    });
  };

  // Continuous outer animated LED perimeter trim ribbon hugging the beveled metallic deck
  const buildOuterLedGeo = (dim: ArenaDimensions) => {
    const outerHalfX = dim.pitchHalfX + 0.77;
    const outerHalfZ = dim.pitchHalfZ + 0.69;
    const outerR = dim.cornerRadius + 0.69;
    const shape = createRoundedRectShape(outerHalfX, outerHalfZ, outerR);
    const hole = createRoundedRectShape(outerHalfX - 0.075, outerHalfZ - 0.075, outerR - 0.075);
    shape.holes.push(hole);
    return new THREE.ExtrudeGeometry(shape, {
      depth: 0.036,
      bevelEnabled: false,
      curveSegments: 28,
    });
  };

  const wallExtrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: ARENA_DIM.wallHeight,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
    curveSegments: 28,
  };

  const railExtrude: THREE.ExtrudeGeometryOptions = {
    depth: 0.024,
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
        dim.pitchHalfX + 0.018,
        dim.pitchHalfZ + 0.018,
        dim.cornerRadius + 0.018,
        0.048,
        dim.goalHalfZ,
        isTopHalf,
      ),
      railExtrude,
    );

  // 1. Stadium-oval pitch floor with normalized UVs matching the crisp 2400x1600 HD canvas texture
  const pitchTexCtrl = createPitchTexture(maxAnisotropy);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTexCtrl.texture,
    roughness: 0.62,
    metalness: 0.1,
    fog: false,
  });
  const pitchMesh = new THREE.Mesh(buildFloorGeo(ARENA_DIM), pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.y = 0.002;
  board.add(pitchMesh);

  // 1b. Subtle glowing arena center ring framing the official Erovoutika gear emblem
  const centerGlowMat = new THREE.MeshBasicMaterial({
    color: DEFAULT_ARENA_THEME_VISUAL.railColor,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const centerGlowMesh = new THREE.Mesh(new THREE.RingGeometry(0.51, 0.62, 36), centerGlowMat);
  centerGlowMesh.rotation.x = -Math.PI / 2;
  centerGlowMesh.position.y = 0.004;
  board.add(centerGlowMesh);

  // 2. Matching extruded oval plinth base underneath
  const baseMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_ARENA_THEME_VISUAL.baseColor,
    roughness: 0.52,
    metalness: 0.45,
    fog: false,
  });
  const baseMesh = new THREE.Mesh(buildBaseGeo(ARENA_DIM), baseMat);
  baseMesh.rotation.x = -Math.PI / 2;
  baseMesh.position.y = -0.205;
  board.add(baseMesh);

  // 2b. Elevated beveled metallic arena deck & under-pitch structural plinth
  const deckMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_ARENA_THEME_VISUAL.deckColor,
    roughness: 0.42,
    metalness: 0.58,
    fog: false,
  });
  const deckMesh = new THREE.Mesh(buildDeckGeo(ARENA_DIM), deckMat);
  deckMesh.rotation.x = -Math.PI / 2;
  deckMesh.position.y = -0.46;
  board.add(deckMesh);

  // 2c. Outer animated LED perimeter trim strip hugging the beveled deck
  const outerLedMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_ARENA_THEME_VISUAL.railColor,
    emissive: DEFAULT_ARENA_THEME_VISUAL.railEmissive,
    emissiveIntensity: 0.55,
    roughness: 0.3,
    metalness: 0.2,
    fog: false,
  });
  const outerLedMesh = new THREE.Mesh(buildOuterLedGeo(ARENA_DIM), outerLedMat);
  outerLedMesh.rotation.x = -Math.PI / 2;
  outerLedMesh.position.y = -0.178;
  board.add(outerLedMesh);

  // 3. Crisp brushed-anodized curved oval stadium perimeter walls
  const wallMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_ARENA_THEME_VISUAL.wallColor,
    roughness: DEFAULT_ARENA_THEME_VISUAL.wallRoughness,
    metalness: DEFAULT_ARENA_THEME_VISUAL.wallMetalness,
    fog: false,
  });

  const topWall = new THREE.Mesh(buildWallGeo(ARENA_DIM, true), wallMat);
  topWall.rotation.x = -Math.PI / 2;
  board.add(topWall);

  const bottomWall = new THREE.Mesh(buildWallGeo(ARENA_DIM, false), wallMat);
  bottomWall.rotation.x = -Math.PI / 2;
  board.add(bottomWall);

  // 4. Curved glowing LED accent rail atop the oval perimeter wall
  const railMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_ARENA_THEME_VISUAL.railColor,
    emissive: DEFAULT_ARENA_THEME_VISUAL.railEmissive,
    emissiveIntensity: 0.42,
    roughness: 0.3,
    metalness: 0.2,
    fog: false,
  });
  const topRail = new THREE.Mesh(buildRailGeo(ARENA_DIM, true), railMat);
  topRail.rotation.x = -Math.PI / 2;
  topRail.position.y = ARENA_DIM.wallHeight + 0.015;
  board.add(topRail);

  const bottomRail = new THREE.Mesh(buildRailGeo(ARENA_DIM, false), railMat);
  bottomRail.rotation.x = -Math.PI / 2;
  bottomRail.position.y = ARENA_DIM.wallHeight + 0.015;
  board.add(bottomRail);

  // 5. Left Goal (Home defends) & Right Goal (Away defends) — championship 3D woven-net goals!
  const sharedNetTexture = createGoalNetTexture(maxAnisotropy);
  const leftGoal = buildGoalMesh('home', sharedNetTexture);
  leftGoal.group.position.set(-ARENA_DIM.pitchHalfX, 0, 0);
  board.add(leftGoal.group);

  const rightGoal = buildGoalMesh('away', sharedNetTexture);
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
    swapGeo(deckMesh, buildDeckGeo(dim));
    swapGeo(outerLedMesh, buildOuterLedGeo(dim));
    swapGeo(topWall, buildWallGeo(dim, true));
    swapGeo(bottomWall, buildWallGeo(dim, false));
    swapGeo(topRail, buildRailGeo(dim, true));
    swapGeo(bottomRail, buildRailGeo(dim, false));
    const centerScale = clamp(dim.pitchWidth / ARENA_DIM.pitchWidth, 1, 1.45);
    centerGlowMesh.scale.setScalar(centerScale);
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
    deckMat.color.setHex(tv.deckColor);
    return tv;
  };

  return {
    board,
    leftGoal,
    rightGoal,
    railMat,
    outerLedMat,
    centerGlowMat,
    pitchTexCtrl,
    setArenaTheme,
    updateDimensions,
  };
}

interface ChampionshipStadiumController {
  group: THREE.Group;
  skyDome: THREE.Mesh;
  setTargetTheme: (theme: ArenaThemeVisual, instant?: boolean) => void;
  setQuality: (q: GraphicsQuality) => void;
  update: (
    dt: number,
    elapsed: number,
    pulse: { intensity: number; colorHex: number | null; isIntro: boolean },
  ) => void;
  dispose: () => void;
}

/**
 * Architectural 3D Erovoutika Robotics Championship Stadium:
 * - Atmospheric Sky Dome with radial horizon glow + FogExp2 (zero violet/lavender)
 * - 16-sided / 3-tier esports stadium bowl + holographic fascia & spectator light ribbons (InstancedMesh)
 * - 4 angled diagonal stadium truss light towers + 2 spanning overhead arches (InstancedMesh)
 * - 4 additive volumetric spotlight cones (1 InstancedMesh draw call, soft fresnel+axial fade shader)
 * - 120 (high) / 40 (fast) GPU-animated 3D ambient arena particles (1 Points draw call)
 * Total draw calls: ~9, zero shadow maps, zero per-frame allocations!
 */
function buildChampionshipStadium(
  scene: THREE.Scene,
  initialTheme: ArenaThemeVisual,
  initialQuality: GraphicsQuality,
): ChampionshipStadiumController {
  const group = new THREE.Group();

  // Target & live colors for silky-smooth theme transitions
  const targetZenith = new THREE.Color(initialTheme.skyZenith);
  const targetHorizon = new THREE.Color(initialTheme.skyHorizon);
  const targetGround = new THREE.Color(initialTheme.skyGround);
  const targetGlow = new THREE.Color(initialTheme.skyGlow);
  const targetFog = new THREE.Color(initialTheme.fogColor);
  const targetBody = new THREE.Color(initialTheme.stadiumBodyColor);
  const targetRib = new THREE.Color(initialTheme.stadiumRibColor);
  const targetRibbonPrimary = new THREE.Color(initialTheme.ribbonPrimary);
  const targetRibbonSecondary = new THREE.Color(initialTheme.ribbonSecondary);
  const targetSpotlight = new THREE.Color(initialTheme.spotlightColor);
  const targetParticleA = new THREE.Color(initialTheme.particleColorA);
  const targetParticleB = new THREE.Color(initialTheme.particleColorB);
  let targetFogDensity = initialTheme.fogDensity;
  let currentDriftMode = initialTheme.particleDriftMode;
  let quality: GraphicsQuality = initialQuality;

  const liveRibbonPrimary = targetRibbonPrimary.clone();
  const liveRibbonSecondary = targetRibbonSecondary.clone();
  const liveSpotlight = targetSpotlight.clone();
  const pulseColorScratch = new THREE.Color();
  const blendedColorScratch = new THREE.Color();

  // 1. Atmospheric Sky Dome (unscaled at scene root, radius 62m)
  const skyUniforms = {
    uZenith: { value: targetZenith.clone() },
    uHorizon: { value: targetHorizon.clone() },
    uGround: { value: targetGround.clone() },
    uGlow: { value: targetGlow.clone() },
    uTime: { value: 0 },
    uPulse: { value: 0 },
  };
  const skyGeo = new THREE.SphereGeometry(62, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uGlow;
      uniform float uTime;
      uniform float uPulse;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -1.0, 1.0);
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(h, 0.56))
          : mix(uHorizon, uGround, clamp(-h * 3.0, 0.0, 1.0));
        // Championship horizon halo band
        float az = atan(vDir.z, vDir.x);
        float sweep = 0.78 + 0.22 * sin(az * 4.0 + uTime * 0.32);
        float horizonGlow = exp(-abs(h - 0.035) * 9.0) * (0.34 + 0.22 * uPulse) * sweep;
        // Subtle architectural dome latitude tech rings in upper sky
        float domeRings = smoothstep(0.965, 1.0, cos(h * 46.0)) * smoothstep(0.08, 0.42, h) * (1.0 - smoothstep(0.7, 0.95, h)) * 0.085;
        col += uGlow * (horizonGlow + domeRings);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;

  // Matching exponential atmospheric fog
  const fog = new THREE.FogExp2(initialTheme.fogColor, initialTheme.fogDensity);
  scene.fog = fog;
  scene.background = targetGround.clone();

  // 2. Under-pitch dark architectural stadium subfloor disc & concentric floor accent ring
  const subfloorGeo = new THREE.CylinderGeometry(15.2, 16.0, 0.16, 32);
  const subfloorMat = new THREE.MeshStandardMaterial({
    color: initialTheme.stadiumBodyColor,
    roughness: 0.76,
    metalness: 0.28,
  });
  const subfloorMesh = new THREE.Mesh(subfloorGeo, subfloorMat);
  subfloorMesh.position.y = -0.62;
  group.add(subfloorMesh);

  const subfloorRingGeo = new THREE.RingGeometry(5.15, 5.27, 48);
  const subfloorRingMat = new THREE.MeshBasicMaterial({
    color: initialTheme.ribbonPrimary,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const subfloorRing = new THREE.Mesh(subfloorRingGeo, subfloorRingMat);
  subfloorRing.rotation.x = -Math.PI / 2;
  subfloorRing.scale.set(1.24, 1.0, 1.0);
  subfloorRing.position.y = -0.525;
  group.add(subfloorRing);

  // 3. 16-sided / 3-tier Elliptical Esports Stadium Bowl (1 InstancedMesh = 48 blocks)
  const SEGMENTS = 16;
  const TIERS = [
    { rx: 7.2, rz: 5.7, y: 0.0, h: 0.86, depth: 1.18 },
    { rx: 8.85, rz: 7.1, y: 1.04, h: 1.12, depth: 1.4 },
    { rx: 10.65, rz: 8.6, y: 2.34, h: 1.38, depth: 1.62 },
  ] as const;

  const tierGeo = new THREE.BoxGeometry(1, 1, 1);
  const tierMat = new THREE.MeshStandardMaterial({
    color: initialTheme.stadiumBodyColor,
    roughness: 0.62,
    metalness: 0.34,
  });
  const tierBlocksMesh = new THREE.InstancedMesh(tierGeo, tierMat, SEGMENTS * TIERS.length);
  tierBlocksMesh.frustumCulled = false;

  // 4. Holographic LED Fascia Ribbons along the front lip of all 3 tiers (1 InstancedMesh = 48 ribbons)
  const ribbonGeo = new THREE.BoxGeometry(1, 0.095, 0.08);
  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.84,
  });
  const ribbonFasciaMesh = new THREE.InstancedMesh(ribbonGeo, ribbonMat, SEGMENTS * TIERS.length);
  ribbonFasciaMesh.frustumCulled = false;

  // 5. Holographic Spectator Light Clusters across tiers (1 InstancedMesh = 96 high / 40 fast)
  const MAX_SPECTATOR_NODES = 96;
  const specGeo = new THREE.BoxGeometry(0.16, 0.2, 0.07);
  const specMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const spectatorNodesMesh = new THREE.InstancedMesh(specGeo, specMat, MAX_SPECTATOR_NODES);
  spectatorNodesMesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const ribbonTierIndex: number[] = [];
  const specNodeTone: number[] = [];

  let blockIdx = 0;
  for (let t = 0; t < TIERS.length; t++) {
    const tier = TIERS[t];
    for (let s = 0; s < SEGMENTS; s++) {
      const a0 = (s / SEGMENTS) * Math.PI * 2;
      const a1 = ((s + 1) / SEGMENTS) * Math.PI * 2;
      const x0 = Math.cos(a0) * tier.rx;
      const z0 = Math.sin(a0) * tier.rz;
      const x1 = Math.cos(a1) * tier.rx;
      const z1 = Math.sin(a1) * tier.rz;
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      const segW = Math.hypot(x1 - x0, z1 - z0) * 1.05;
      const yaw = Math.atan2(x1 - x0, z1 - z0);

      // Architectural tier block
      dummy.position.set(mx, tier.y, mz);
      dummy.rotation.set(0, yaw - Math.PI / 2, 0);
      dummy.scale.set(segW, tier.h, tier.depth);
      dummy.updateMatrix();
      tierBlocksMesh.setMatrixAt(blockIdx, dummy.matrix);

      // Glowing fascia LED ribbon sitting on the inward top edge of the tier
      const inLen = Math.hypot(mx, mz) || 1;
      const inX = -mx / inLen;
      const inZ = -mz / inLen;
      const lipOffset = tier.depth * 0.5 + 0.02;
      dummy.position.set(mx + inX * lipOffset, tier.y + tier.h * 0.36, mz + inZ * lipOffset);
      dummy.rotation.set(0, yaw - Math.PI / 2, 0);
      dummy.scale.set(segW * 0.96, 1, 1);
      dummy.updateMatrix();
      ribbonFasciaMesh.setMatrixAt(blockIdx, dummy.matrix);
      ribbonTierIndex.push(t);
      blockIdx++;
    }
  }
  tierBlocksMesh.instanceMatrix.needsUpdate = true;
  ribbonFasciaMesh.instanceMatrix.needsUpdate = true;

  // Place deterministic holographic spectator light beacons around the 3 stadium seating decks
  for (let i = 0; i < MAX_SPECTATOR_NODES; i++) {
    const t = i % TIERS.length;
    const tier = TIERS[t];
    const angle = ((i * 2.3999632) % (Math.PI * 2)); // golden-angle distribution
    const rJitter = 0.94 + ((i * 17) % 11) * 0.012;
    const px = Math.cos(angle) * tier.rx * rJitter;
    const pz = Math.sin(angle) * tier.rz * rJitter;
    const py = tier.y + tier.h * 0.52 + ((i * 13) % 5) * 0.05;
    dummy.position.set(px, py, pz);
    dummy.lookAt(0, py, 0);
    dummy.scale.set(0.85 + (i % 3) * 0.3, 0.7 + ((i * 7) % 4) * 0.25, 1);
    dummy.updateMatrix();
    spectatorNodesMesh.setMatrixAt(i, dummy.matrix);
    specNodeTone.push(i % 3);
  }
  spectatorNodesMesh.instanceMatrix.needsUpdate = true;
  spectatorNodesMesh.count = quality === 'fast' ? 40 : MAX_SPECTATOR_NODES;

  group.add(tierBlocksMesh, ribbonFasciaMesh, spectatorNodesMesh);

  // 6. Architectural Buttress Ribs + 4 Angled Stadium Truss Light Towers + 2 Overhead Arches (1 InstancedMesh!)
  const structureMatrices: THREE.Matrix4[] = [];
  const pushBeamBetween = (a: THREE.Vector3, b: THREE.Vector3, thickX: number, thickZ: number) => {
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize(),
    );
    const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(thickX, len, thickZ));
    structureMatrices.push(mat);
  };

  // 16 outer stadium structural buttress pillars supporting the 3 tiers
  for (let s = 0; s < SEGMENTS; s++) {
    const a = (s / SEGMENTS) * Math.PI * 2;
    const baseP = new THREE.Vector3(Math.cos(a) * 11.4, -0.55, Math.sin(a) * 9.2);
    const topP = new THREE.Vector3(Math.cos(a) * 10.6, 3.65, Math.sin(a) * 8.55);
    pushBeamBetween(baseP, topP, 0.24, 0.34);
  }

  // 4 Angled Championship Truss Light Towers at the 4 diagonal corners
  const towerCorners: Array<{ sx: number; sz: number }> = [
    { sx: -1, sz: -1 },
    { sx: 1, sz: -1 },
    { sx: -1, sz: 1 },
    { sx: 1, sz: 1 },
  ];
  const towerHeads: THREE.Vector3[] = [];
  const lampMatrices: THREE.Matrix4[] = [];

  for (const c of towerCorners) {
    const baseOuter = new THREE.Vector3(c.sx * 7.8, -0.55, c.sz * 6.0);
    const headPos = new THREE.Vector3(c.sx * 5.35, 6.25, c.sz * 4.05);
    towerHeads.push(headPos);

    // Twin parallel truss columns leaning inward over the arena
    const tangent = new THREE.Vector3(-c.sz * 0.34, 0, c.sx * 0.26);
    const b1 = baseOuter.clone().add(tangent);
    const h1 = headPos.clone().add(tangent);
    const b2 = baseOuter.clone().sub(tangent);
    const h2 = headPos.clone().sub(tangent);
    pushBeamBetween(b1, h1, 0.16, 0.16);
    pushBeamBetween(b2, h2, 0.16, 0.16);

    // 3 diagonal/horizontal cross-braces between the twin columns
    for (let k = 1; k <= 3; k++) {
      const f = k * 0.26;
      const pL = b1.clone().lerp(h1, f);
      const pR = b2.clone().lerp(h2, f + 0.08);
      pushBeamBetween(pL, pR, 0.09, 0.09);
    }

    // Floodlight gantry head bar facing inward toward pitch center
    const gL = headPos.clone().addScaledVector(tangent, 1.8);
    const gR = headPos.clone().addScaledVector(tangent, -1.8);
    pushBeamBetween(gL, gR, 0.26, 0.32);

    // 2 bright glowing LED floodlight lamp fixtures mounted on the underside of each gantry head
    for (const sideMul of [-0.9, 0.9]) {
      const lampPos = headPos
        .clone()
        .addScaledVector(tangent, sideMul)
        .add(new THREE.Vector3(-c.sx * 0.14, -0.14, -c.sz * 0.12));
      dummy.position.copy(lampPos);
      dummy.lookAt(c.sx * 1.4, 0, c.sz * 0.5);
      dummy.scale.set(0.55, 0.16, 0.1);
      dummy.updateMatrix();
      lampMatrices.push(dummy.matrix.clone());
    }
  }

  // 2 Graceful Overhead Championship Arches spanning between North & South towers (high at y=6.25..7.55, visible in OTS/wide shots!)
  for (const sx of [-1, 1]) {
    const north = new THREE.Vector3(sx * 5.35, 6.25, -4.05);
    const south = new THREE.Vector3(sx * 5.35, 6.25, 4.05);
    const archSteps = 6;
    for (let k = 0; k < archSteps; k++) {
      const f0 = k / archSteps;
      const f1 = (k + 1) / archSteps;
      const p0 = north.clone().lerp(south, f0);
      p0.y += Math.sin(f0 * Math.PI) * 1.45;
      const p1 = north.clone().lerp(south, f1);
      p1.y += Math.sin(f1 * Math.PI) * 1.45;
      pushBeamBetween(p0, p1, 0.17, 0.22);
    }
  }

  const structureGeo = new THREE.BoxGeometry(1, 1, 1);
  const structureMat = new THREE.MeshStandardMaterial({
    color: initialTheme.stadiumRibColor,
    roughness: 0.44,
    metalness: 0.58,
  });
  const structureMesh = new THREE.InstancedMesh(structureGeo, structureMat, structureMatrices.length);
  structureMesh.frustumCulled = false;
  for (let i = 0; i < structureMatrices.length; i++) {
    structureMesh.setMatrixAt(i, structureMatrices[i]);
  }
  structureMesh.instanceMatrix.needsUpdate = true;
  group.add(structureMesh);

  const lampGeo = new THREE.BoxGeometry(1, 1, 1);
  const lampMat = new THREE.MeshBasicMaterial({
    color: initialTheme.spotlightColor,
  });
  const lampBarsMesh = new THREE.InstancedMesh(lampGeo, lampMat, lampMatrices.length);
  lampBarsMesh.frustumCulled = false;
  for (let i = 0; i < lampMatrices.length; i++) {
    lampBarsMesh.setMatrixAt(i, lampMatrices[i]);
  }
  lampBarsMesh.instanceMatrix.needsUpdate = true;
  group.add(lampBarsMesh);

  // 7. 4 Additive Volumetric Spotlight Cones (1 single InstancedMesh draw call!)
  const coneHeight = 7.4;
  const coneGeo = new THREE.ConeGeometry(2.35, coneHeight, 16, 1, true);
  // Shift geometry so the cone tip sits at local origin (0,0,0) and opens down along -Y
  coneGeo.translate(0, -coneHeight * 0.5, 0);

  const spotUniforms = {
    uColor: { value: targetSpotlight.clone() },
    uOpacity: { value: quality === 'fast' ? 0.075 : 0.12 },
  };
  const spotMat = new THREE.ShaderMaterial({
    uniforms: spotUniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        mat3 nMat = mat3(modelViewMatrix * instanceMatrix);
        vNormalView = normalize(nMat * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        // vUv.y = 1 at lamp apex, 0 at wide bottom near pitch
        float tipFade = smoothstep(1.0, 0.86, vUv.y);
        float bottomFade = pow(clamp(vUv.y, 0.0, 1.0), 1.45);
        float edgeFade = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.35);
        float alpha = tipFade * bottomFade * edgeFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });

  const spotConesMesh = new THREE.InstancedMesh(coneGeo, spotMat, towerHeads.length);
  spotConesMesh.frustumCulled = false;
  const downAxis = new THREE.Vector3(0, -1, 0);
  for (let i = 0; i < towerHeads.length; i++) {
    const c = towerCorners[i];
    const origin = towerHeads[i].clone().add(new THREE.Vector3(-c.sx * 0.12, -0.1, -c.sz * 0.1));
    const aim = new THREE.Vector3(c.sx * 1.45, -0.2, c.sz * 0.55);
    const dir = aim.sub(origin).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(downAxis, dir);
    const mat = new THREE.Matrix4().compose(origin, quat, new THREE.Vector3(1, 1, 1));
    spotConesMesh.setMatrixAt(i, mat);
  }
  spotConesMesh.instanceMatrix.needsUpdate = true;
  group.add(spotConesMesh);

  // 8. Lightweight Floating 3D Ambient Arena Particles (1 Points draw call, 100% GPU animated!)
  const MAX_AMBIENT_PARTICLES = 120;
  const pPositions = new Float32Array(MAX_AMBIENT_PARTICLES * 3);
  const pSeeds = new Float32Array(MAX_AMBIENT_PARTICLES * 3); // [phase, speed, tone01]
  for (let i = 0; i < MAX_AMBIENT_PARTICLES; i++) {
    const a = ((i * 2.3999632) % (Math.PI * 2));
    const radFactor = 0.42 + ((i * 37) % 100) / 100 * 0.65;
    // Concentrate around the stadium rim & upper air so pitch visibility stays razor-sharp
    const rx = (3.4 + radFactor * 5.8) * Math.cos(a);
    const rz = (2.5 + radFactor * 4.5) * Math.sin(a);
    const py = 0.35 + ((i * 53) % 100) / 100 * 4.9;
    pPositions[i * 3] = rx;
    pPositions[i * 3 + 1] = py;
    pPositions[i * 3 + 2] = rz;
    pSeeds[i * 3] = (i * 0.73) % 6.28318;
    pSeeds[i * 3 + 1] = 0.55 + ((i * 19) % 10) * 0.08;
    pSeeds[i * 3 + 2] = i % 2 === 0 ? 0.0 : 1.0;
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  particleGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeeds, 3));
  particleGeo.setDrawRange(0, quality === 'fast' ? 40 : MAX_AMBIENT_PARTICLES);

  const particleUniforms = {
    uTime: { value: 0 },
    uDriftMode: { value: initialTheme.particleDriftMode },
    uColorA: { value: targetParticleA.clone() },
    uColorB: { value: targetParticleB.clone() },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
  };
  const particleMat = new THREE.ShaderMaterial({
    uniforms: particleUniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uDriftMode;
      uniform float uPixelRatio;
      varying float vTone;
      varying float vTwinkle;
      void main() {
        vec3 p = position;
        float ph = aSeed.x;
        float spd = aSeed.y;
        vTone = aSeed.z;
        float t = uTime * spd;
        if (uDriftMode > 0.5 && uDriftMode < 1.5) {
          // Winter frost crystals: gentle downward swirl
          p.y = 0.3 + mod(p.y - t * 0.42 + 5.2, 5.2);
          p.x += sin(t * 0.9 + ph) * 0.35;
          p.z += cos(t * 0.8 + ph) * 0.35;
        } else if (uDriftMode >= 1.5 && uDriftMode < 2.5) {
          // Volcano rising molten embers
          p.y = 0.25 + mod(p.y + t * 0.72, 5.2);
          p.x += sin(t * 1.4 + ph) * 0.28;
          p.z += cos(t * 1.2 + ph) * 0.28;
        } else if (uDriftMode >= 2.5) {
          // Forest floating emerald fireflies
          p.x += sin(t * 0.65 + ph) * 0.55;
          p.y += sin(t * 0.9 + ph * 1.7) * 0.38;
          p.z += cos(t * 0.55 + ph * 1.3) * 0.55;
        } else {
          // Default / Summer / Galaxy cyber sparks
          p.y = 0.3 + mod(p.y + t * 0.28, 5.2);
          p.x += sin(t * 0.7 + ph) * 0.24;
          p.z += cos(t * 0.65 + ph) * 0.24;
        }
        vTwinkle = 0.52 + 0.48 * sin(uTime * (2.2 + spd) + ph * 2.0);
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPos;
        gl_PointSize = clamp((28.0 * uPixelRatio) / max(-mvPos.z, 1.0), 2.5, 9.5);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying float vTone;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float soft = smoothstep(0.5, 0.08, d);
        vec3 col = mix(uColorA, uColorB, vTone);
        gl_FragColor = vec4(col, soft * vTwinkle * 0.78);
      }
    `,
  });
  const ambientParticles = new THREE.Points(particleGeo, particleMat);
  ambientParticles.frustumCulled = false;
  group.add(ambientParticles);

  // Sync per-instance ribbon & spectator node colors cleanly
  const paintInstanceColors = (
    primaryCol: THREE.Color,
    secondaryCol: THREE.Color,
    pulseStrength: number,
  ) => {
    for (let i = 0; i < ribbonTierIndex.length; i++) {
      const col = ribbonTierIndex[i] === 1 ? secondaryCol : primaryCol;
      ribbonFasciaMesh.setColorAt(i, col);
    }
    if (ribbonFasciaMesh.instanceColor) ribbonFasciaMesh.instanceColor.needsUpdate = true;

    const warmWhite = blendedColorScratch.setHex(0xf8fafc);
    for (let i = 0; i < MAX_SPECTATOR_NODES; i++) {
      const tone = specNodeTone[i];
      const col = tone === 0 ? primaryCol : tone === 1 ? secondaryCol : warmWhite;
      spectatorNodesMesh.setColorAt(i, col);
    }
    if (spectatorNodesMesh.instanceColor) spectatorNodesMesh.instanceColor.needsUpdate = true;

    ribbonMat.opacity = 0.72 + pulseStrength * 0.28;
  };
  paintInstanceColors(liveRibbonPrimary, liveRibbonSecondary, 0);

  let colorDirty = false;
  let lastPulseColorHex: number | null = null;
  let lastPulseIntensityBucket = -1;

  const setTargetTheme = (theme: ArenaThemeVisual, instant = false) => {
    targetZenith.setHex(theme.skyZenith);
    targetHorizon.setHex(theme.skyHorizon);
    targetGround.setHex(theme.skyGround);
    targetGlow.setHex(theme.skyGlow);
    targetFog.setHex(theme.fogColor);
    targetFogDensity = theme.fogDensity;
    targetBody.setHex(theme.stadiumBodyColor);
    targetRib.setHex(theme.stadiumRibColor);
    targetRibbonPrimary.setHex(theme.ribbonPrimary);
    targetRibbonSecondary.setHex(theme.ribbonSecondary);
    targetSpotlight.setHex(theme.spotlightColor);
    targetParticleA.setHex(theme.particleColorA);
    targetParticleB.setHex(theme.particleColorB);
    currentDriftMode = theme.particleDriftMode;
    particleUniforms.uDriftMode.value = currentDriftMode;

    if (instant) {
      skyUniforms.uZenith.value.copy(targetZenith);
      skyUniforms.uHorizon.value.copy(targetHorizon);
      skyUniforms.uGround.value.copy(targetGround);
      skyUniforms.uGlow.value.copy(targetGlow);
      fog.color.copy(targetFog);
      fog.density = targetFogDensity;
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(targetGround);
      }
      subfloorMat.color.copy(targetBody);
      tierMat.color.copy(targetBody);
      structureMat.color.copy(targetRib);
      liveRibbonPrimary.copy(targetRibbonPrimary);
      liveRibbonSecondary.copy(targetRibbonSecondary);
      liveSpotlight.copy(targetSpotlight);
      spotUniforms.uColor.value.copy(liveSpotlight);
      lampMat.color.copy(liveSpotlight);
      subfloorRingMat.color.copy(liveRibbonPrimary);
      particleUniforms.uColorA.value.copy(targetParticleA);
      particleUniforms.uColorB.value.copy(targetParticleB);
      paintInstanceColors(liveRibbonPrimary, liveRibbonSecondary, 0);
      colorDirty = false;
    } else {
      colorDirty = true;
    }
  };

  const setQuality = (q: GraphicsQuality) => {
    quality = q;
    spectatorNodesMesh.count = q === 'fast' ? 40 : MAX_SPECTATOR_NODES;
    particleGeo.setDrawRange(0, q === 'fast' ? 40 : MAX_AMBIENT_PARTICLES);
    particleUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, q === 'fast' ? 1.0 : 1.5);
  };

  const update = (
    dt: number,
    elapsed: number,
    pulse: { intensity: number; colorHex: number | null; isIntro: boolean },
  ) => {
    skyUniforms.uTime.value = elapsed;
    particleUniforms.uTime.value = elapsed;

    // Smoothly interpolate stadium atmosphere colors on theme change
    if (colorDirty) {
      const a = 1 - Math.exp(-5.2 * dt);
      skyUniforms.uZenith.value.lerp(targetZenith, a);
      skyUniforms.uHorizon.value.lerp(targetHorizon, a);
      skyUniforms.uGround.value.lerp(targetGround, a);
      skyUniforms.uGlow.value.lerp(targetGlow, a);
      fog.color.lerp(targetFog, a);
      fog.density += (targetFogDensity - fog.density) * a;
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(skyUniforms.uGround.value);
      }
      subfloorMat.color.lerp(targetBody, a);
      tierMat.color.lerp(targetBody, a);
      structureMat.color.lerp(targetRib, a);
      liveRibbonPrimary.lerp(targetRibbonPrimary, a);
      liveRibbonSecondary.lerp(targetRibbonSecondary, a);
      liveSpotlight.lerp(targetSpotlight, a);
      particleUniforms.uColorA.value.lerp(targetParticleA, a);
      particleUniforms.uColorB.value.lerp(targetParticleB, a);

      if (
        Math.abs(liveRibbonPrimary.r - targetRibbonPrimary.r) < 0.004 &&
        Math.abs(liveRibbonPrimary.g - targetRibbonPrimary.g) < 0.004 &&
        Math.abs(liveRibbonPrimary.b - targetRibbonPrimary.b) < 0.004 &&
        Math.abs(fog.density - targetFogDensity) < 0.0002
      ) {
        colorDirty = false;
      }
    }

    const pulseAmt = clamp(pulse.intensity, 0, 1);
    const wave = 0.5 + 0.5 * Math.sin(elapsed * (pulseAmt > 0.15 ? 16 : 2.6));
    const introBoost = pulse.isIntro ? 0.35 : 0;
    const baseSpotOpacity = quality === 'fast' ? 0.075 : 0.125;
    spotUniforms.uOpacity.value = baseSpotOpacity + introBoost * 0.08 + pulseAmt * (0.09 + 0.06 * wave);
    skyUniforms.uPulse.value = clamp(pulseAmt + introBoost * 0.5, 0, 1);
    specMat.opacity = (quality === 'fast' ? 0.58 : 0.68) + wave * 0.14 + pulseAmt * 0.18;
    subfloorRingMat.opacity = 0.2 + pulseAmt * 0.32 + introBoost * 0.12;

    if (pulse.colorHex !== null && pulseAmt > 0.05) {
      pulseColorScratch.setHex(pulse.colorHex);
      spotUniforms.uColor.value.copy(liveSpotlight).lerp(pulseColorScratch, pulseAmt * 0.85);
      lampMat.color.copy(spotUniforms.uColor.value);
      subfloorRingMat.color.copy(liveRibbonPrimary).lerp(pulseColorScratch, pulseAmt * 0.9);
      const bucket = Math.round(pulseAmt * 10);
      if (colorDirty || lastPulseColorHex !== pulse.colorHex || lastPulseIntensityBucket !== bucket) {
        lastPulseColorHex = pulse.colorHex;
        lastPulseIntensityBucket = bucket;
        const pCol = blendedColorScratch.copy(liveRibbonPrimary).lerp(pulseColorScratch, pulseAmt * 0.92);
        paintInstanceColors(pCol, pulseColorScratch, pulseAmt);
      }
    } else {
      spotUniforms.uColor.value.copy(liveSpotlight);
      lampMat.color.copy(liveSpotlight);
      subfloorRingMat.color.copy(liveRibbonPrimary);
      if (colorDirty || lastPulseColorHex !== null || lastPulseIntensityBucket !== 0) {
        lastPulseColorHex = null;
        lastPulseIntensityBucket = 0;
        paintInstanceColors(liveRibbonPrimary, liveRibbonSecondary, introBoost * 0.5);
      }
    }
  };

  const dispose = () => {
    scene.fog = null;
    skyGeo.dispose();
    skyMat.dispose();
    subfloorGeo.dispose();
    subfloorMat.dispose();
    subfloorRingGeo.dispose();
    subfloorRingMat.dispose();
    tierGeo.dispose();
    tierMat.dispose();
    ribbonGeo.dispose();
    ribbonMat.dispose();
    specGeo.dispose();
    specMat.dispose();
    structureGeo.dispose();
    structureMat.dispose();
    lampGeo.dispose();
    lampMat.dispose();
    coneGeo.dispose();
    spotMat.dispose();
    particleGeo.dispose();
    particleMat.dispose();
  };

  return { group, skyDome, setTargetTheme, setQuality, update, dispose };
}

function drawRobotLabelCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D | null,
  label: string,
  bodyColor: RobotColor,
  armColor: RobotColor,
): void {
  if (!ctx) return;
  const w = 256;
  const h = 72;
  const scaleX = canvas.width / w;
  const scaleY = canvas.height / h;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // Dark rounded pill background
  ctx.fillStyle = 'rgba(7, 13, 25, 0.88)';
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
  maxAnisotropy = 16,
): {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  drawRobotLabelCanvas(canvas, ctx, label, bodyColor, armColor);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(maxAnisotropy, 16);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.56, 0.16, 1);
  sprite.renderOrder = 20;
  return { sprite, canvas, ctx, texture };
}

function createReadyBadgeSprite(maxAnisotropy = 16): THREE.Sprite {
  const w = 220;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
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
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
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
  maxAnisotropy = 16,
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

  const label = createRobotLabelSprite(labelText, color, armColor, maxAnisotropy);
  const readySprite = createReadyBadgeSprite(maxAnisotropy);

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
            clonedMat.fog = false;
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

  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
  let focusMode = false;
  let graphicsQuality: GraphicsQuality = options.graphicsQuality ?? getStoredGraphicsQuality();
  // Adaptive GPU resolution scale: protects 60fps on slower GPUs while NEVER silently downgrading below 1.0x native CSS pixels!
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
          ? 1.25
          : 1.5
        : isCoarsePointer
          ? 1.75
          : 2.0;
    // Never drop below 1.0 CSS pixel ratio (even when browser zoom reduces window.devicePixelRatio < 1)
    return Math.max(1.0, Math.min(liveDpr, baseCap) * adaptiveDprScale);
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
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);
  lastAppliedDpr = Math.round(computeTargetDpr() * 20) / 20;
  renderer.setPixelRatio(lastAppliedDpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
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
    'position:absolute;right:12px;bottom:12px;z-index:25;pointer-events:none;padding:4px 10px;border-radius:9999px;border:1px solid rgba(56,189,248,0.45);background:rgba(4,9,20,0.9);color:#e2e8f0;font:700 11px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:0.04em;opacity:0;transition:opacity 180ms ease;';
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
  let isDarkMode = options.darkMode;
  let activeBackdropId: ArenaBackdropId | null = normalizeArenaBackdrop(options.arenaBackdrop);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();
  pmrem.dispose();

  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.95);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.55);
  dirLight.position.set(3.2, 6.8, 3.6);
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.65);
  rimLight.position.set(-3.5, 3.0, -3.5);
  scene.add(rimLight);

  const initW = Math.max(container.clientWidth, 300);
  const initH = Math.max(container.clientHeight, 260);
  let cachedW = initW;
  let cachedH = initH;
  let cachedIsMobileDevice =
    isCoarsePointer ||
    Math.min(window.innerWidth, window.innerHeight) < 540 ||
    window.innerWidth < 900;
  // Clean telephoto broadcast FOV (32°) for Overhead & Top View eliminates wide-angle skew & leaning goalposts
  const OVERHEAD_CAM_FOV = 32;
  const CHASE_CAM_FOV = 42;
  const REPLAY_CAM_FOV = 36;
  const camera = new THREE.PerspectiveCamera(
    cameraMode === 'chase' ? CHASE_CAM_FOV : OVERHEAD_CAM_FOV,
    initW / initH,
    0.1,
    160,
  );
  const cameraP2 = new THREE.PerspectiveCamera(CHASE_CAM_FOV, initW / initH, 0.1, 160);
  renderer.setSize(initW, initH, false);

  const syncRendererSizeAndDpr = () => {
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
  };
  const handleWindowDprResize = () => {
    syncRendererSizeAndDpr();
  };
  window.addEventListener('resize', handleWindowDprResize);

  const initZSign = flippedOverhead ? -1 : 1;
  const camPos = new THREE.Vector3(0, 10.1, 2.45 * initZSign);
  const camTarget = new THREE.Vector3(0, 0, 0.06 * initZSign);
  const desiredCamPos = new THREE.Vector3();
  const desiredCamTarget = new THREE.Vector3();
  const gameplayPosScratch = new THREE.Vector3();
  const gameplayTargetScratch = new THREE.Vector3();
  const widePosScratch = new THREE.Vector3();
  const tightPosScratch = new THREE.Vector3();

  const camP2Pos = new THREE.Vector3(1.65, 3.6, 2.2);
  const camP2Target = new THREE.Vector3(1.65, 0, 0);
  const desiredCamP2Pos = new THREE.Vector3();
  const desiredCamP2Target = new THREE.Vector3();
  let smoothChaseYawP2 = Math.PI;

  // 6-screen Chase camera pool for 3v3 (3 columns x 2 rows)
  const sixCams = Array.from({ length: 6 }, (_, idx) => ({
    cam: new THREE.PerspectiveCamera(46, 1.4, 0.1, 110),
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

  // 1. 3D Oval Arena Board + Living 3D Erovoutika Robotics Championship Stadium
  const {
    board: arenaBoard,
    leftGoal,
    rightGoal,
    railMat,
    outerLedMat,
    centerGlowMat,
    pitchTexCtrl,
    setArenaTheme,
    updateDimensions: updateArenaDimensions,
  } = buildArenaBoard(maxAnisotropy);
  let currentArenaKey = '';
  let appliedArenaTheme: ArenaBackdropId | null | undefined = undefined;
  let activeThemeVisual: ArenaThemeVisual = getArenaThemeVisual(activeBackdropId);

  const stadium = buildChampionshipStadium(scene, activeThemeVisual, graphicsQuality);
  scene.add(stadium.skyDome);
  scene.add(stadium.group);

  const applyThemeExposure = () => {
    renderer.toneMappingExposure = isDarkMode ? 1.1 : 1.15;
  };
  applyThemeExposure();

  const applyGraphicsQuality = (q: GraphicsQuality) => {
    graphicsQuality = q;
    stadium.setQuality(q);
    if (q === 'fast') {
      // Esports / Lite 3D Mode: disable heavy PBR RoomEnvironment IBL & rim light for ~55% lower GPU cost!
      scene.environment = null;
      rimLight.visible = false;
      hemiLight.intensity = 1.18;
      dirLight.intensity = 1.85;
    } else {
      scene.environment = envTarget.texture;
      rimLight.visible = true;
      hemiLight.intensity = 0.72;
      dirLight.intensity = 1.55;
    }
    applyDprIfChanged();
  };
  if (graphicsQuality === 'fast') {
    applyGraphicsQuality('fast');
  }

  const syncArenaTheme = (theme: ArenaBackdropId | null, instant = false) => {
    if (appliedArenaTheme === theme) return;
    appliedArenaTheme = theme;
    activeThemeVisual = setArenaTheme(theme);
    rimLight.color.setHex(activeThemeVisual.rimLightColor);
    stadium.setTargetTheme(activeThemeVisual, instant);
  };
  syncArenaTheme(activeBackdropId, true);
  scene.add(arenaBoard);
  let lastGoalThemeMode: GameMode | null = null;

  const syncGoalTheme = (mode: GameMode) => {
    if (lastGoalThemeMode === mode) return;
    lastGoalThemeMode = mode;
    pitchTexCtrl.setGoalGlowMode(mode);
    if (mode === '3v3-cpu' || mode === '2v2-cpu' || mode === '5v5-cpu') {
      // 3v3: Blue Body Team (Home/Left) vs Orange Body Team (Away/Right)
      leftGoal.postMat.color.setHex(0x38bdf8);
      leftGoal.ledMat.color.setHex(0x38bdf8);
      leftGoal.ledMat.emissive.setHex(0x38bdf8);
      leftGoal.netMat.emissive.setHex(0x38bdf8);
      leftGoal.floorMat.color.setHex(0x0f253a);
      rightGoal.postMat.color.setHex(0xf05a1a);
      rightGoal.ledMat.color.setHex(0xf05a1a);
      rightGoal.ledMat.emissive.setHex(0xf05a1a);
      rightGoal.netMat.emissive.setHex(0xf05a1a);
      rightGoal.floorMat.color.setHex(0x2b1710);
    } else {
      // 1v1: Orange (Home/Left) vs Blue (Away/Right)
      leftGoal.postMat.color.setHex(0xf05a1a);
      leftGoal.ledMat.color.setHex(0xf05a1a);
      leftGoal.ledMat.emissive.setHex(0xf05a1a);
      leftGoal.netMat.emissive.setHex(0xf05a1a);
      leftGoal.floorMat.color.setHex(0x2b1710);
      rightGoal.postMat.color.setHex(0x38bdf8);
      rightGoal.ledMat.color.setHex(0x38bdf8);
      rightGoal.ledMat.emissive.setHex(0x38bdf8);
      rightGoal.netMat.emissive.setHex(0x38bdf8);
      rightGoal.floorMat.color.setHex(0x0f253a);
    }
  };

  // 2. 3D Soccer Ball + contact shadow + deadlock/idle warning ring
  const ballTex = createSoccerBallTexture(maxAnisotropy);
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(ARENA_DIM.ballRadius, 28, 20),
    new THREE.MeshStandardMaterial({
      map: ballTex,
      roughness: 0.4,
      metalness: 0.06,
      fog: false,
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

  // Camera trauma, +4° Chase boost FOV punch, and Tekken broadcast cinematic rig state
  const BASE_CAM_FOV = CHASE_CAM_FOV;
  const CHASE_BOOST_FOV_BONUS = 4;
  let cameraTrauma = 0;
  let prevGoalBannerTimer = 0;
  let prevBallInLeftPocket = false;
  let prevBallInRightPocket = false;
  let prevBallHitLeftBackNet = false;
  let prevBallHitRightBackNet = false;
  let lastReplaySparkClock = -Infinity;
  let lastReplayGoalSparkClock = -Infinity;
  let lastReplayEventType = '';
  let lastReplayEventX = Number.NaN;
  let lastReplayEventZ = Number.NaN;
  let smoothChaseFov = cameraMode === 'chase' ? CHASE_CAM_FOV : OVERHEAD_CAM_FOV;
  let smoothChaseFovP2 = CHASE_CAM_FOV;
  let cinematicOverride: BroadcastCameraOverride | null = null;
  let lastCinematicMode: BroadcastCameraOverride['mode'] | null = null;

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

    const created = buildProceduralRobot(effColor, effArmColor, labelText, maxAnisotropy);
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

  void loadCachedGlbScene(`${import.meta.env.BASE_URL}robots/e-soccerbot-v1.glb`).then(
    (clonedScene) => {
      if (disposed) {
        disposeObject3D(clonedScene);
        return;
      }
      loadedGlbSource = clonedScene;
      for (const visual of robotVisuals.values()) {
        upgradeVisualWithGlb(visual);
      }
      options.onModelLoaded?.(true);
    },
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

  const computeGameplayCameraPose = (
    state: MatchState,
    clampedDt: number,
    outPos: THREE.Vector3,
    outTarget: THREE.Vector3,
  ): boolean => {
    const aspect = camera.aspect || 1.6;
    if (cameraMode === 'overhead' || cameraMode === 'top') {
      // Scale cleanly for narrower screens so both goals + stadium border fit with equal margins on all 4 sides
      const aspectBoost = aspect < 1.55 ? Math.min(2.75, 1.55 / Math.max(aspect, 0.48)) : 1;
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
        outPos.set(0, 10.6 * aspectBoost * arenaScale, 0.01 * zSign);
        outTarget.set(0, 0, 0);
      } else {
        // Telephoto 32° broadcast framing: calm perspective, straight goalposts, exact symmetric 180° flip
        outPos.set(
          0,
          10.1 * aspectBoost * arenaScale,
          2.45 * aspectBoost * arenaScale * zSign,
        );
        outTarget.set(0, 0, 0.06 * arenaScale * zSign);
      }
      return true;
    }

    const p =
      spectateTarget !== 'all'
        ? (state.robots.find((r) => r.slot === spectateTarget) ?? state.robots[0])
        : state.robots[0];
    if (!p) return false;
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

    outPos.set(p.x - fx * horizDist, height, p.z - fz * horizDist);
    outTarget.set(p.x + fx * 0.85, 0.15, p.z + fz * 0.85);
    return true;
  };

  const updateCinematicCamera = (
    state: MatchState,
    override: BroadcastCameraOverride,
    dt: number,
    isShotCut: boolean,
  ) => {
    const clampedDt = Math.min(dt, 0.05);
    const p = clamp(override.progress, 0, 1);
    const arenaDim = getArenaDimForMode(state.mode);
    const arenaScale = Math.max(
      arenaDim.pitchLength / ARENA_DIM.pitchLength,
      arenaDim.pitchWidth / ARENA_DIM.pitchWidth,
    );

    const homeBot =
      state.robots.find((r) => !r.hidden && r.team === 'home') ?? state.robots[0] ?? null;
    const awayBot =
      state.robots.find((r) => !r.hidden && r.team === 'away') ??
      state.robots[1] ??
      homeBot;

    let targetFov = 45;
    let lerpRate = 12;

    if (override.mode === 'ots_home' || override.mode === 'ots_away') {
      const isHomeShot = override.mode === 'ots_home';
      const actor = isHomeShot ? homeBot : awayBot;
      const opponent = isHomeShot ? awayBot : homeBot;
      const e = easeOutCubic(p);

      const ax = actor ? actor.x : isHomeShot ? -1.45 : 1.45;
      const az = actor ? actor.z : 0;
      const ox = opponent ? opponent.x : isHomeShot ? 1.45 : -1.45;
      const oz = opponent ? opponent.z : 0;

      let dx = ox - ax;
      let dz = oz - az;
      let dist = Math.hypot(dx, dz);
      if (dist < 0.08) {
        const heading = actor ? actor.heading : isHomeShot ? 0 : Math.PI;
        dx = Math.cos(heading);
        dz = -Math.sin(heading);
        dist = 1.8;
      }
      const fx = dx / dist;
      const fz = dz / dist;
      // Right vector (forward x up): keep both shots on the +Z side for clean Tekken 180-degree visual continuity
      const rx = -fz;
      const rz = fx;
      const sideSign = isHomeShot ? 1 : -1;

      const backDist = 1.66 - 0.64 * e;
      const sideOff = (0.58 - 0.24 * e) * sideSign;
      const camY = 0.92 - 0.5 * e;
      const lookFrac = 0.46 + 0.22 * e;

      desiredCamPos.set(
        ax - fx * backDist + rx * sideOff,
        camY,
        az - fz * backDist + rz * sideOff,
      );
      desiredCamTarget.set(
        ax + fx * (dist * lookFrac),
        0.18 - 0.03 * e,
        az + fz * (dist * lookFrac),
      );
      targetFov = 44 + 4.2 * e;
      lerpRate = 14;
    } else if (override.mode === 'zoom_out_in') {
      const zSign = flippedOverhead ? -1 : 1;
      const hasGp = computeGameplayCameraPose(
        state,
        clampedDt,
        gameplayPosScratch,
        gameplayTargetScratch,
      );
      if (!hasGp) {
        gameplayPosScratch.set(0, 10.1 * arenaScale, 2.45 * arenaScale * zSign);
        gameplayTargetScratch.set(0, 0, 0.06 * arenaScale * zSign);
      }

      tightPosScratch.set(0, 2.25 * arenaScale, 2.45 * arenaScale * zSign);
      widePosScratch
        .copy(gameplayPosScratch)
        .sub(gameplayTargetScratch)
        .multiplyScalar(1.18)
        .add(gameplayTargetScratch);
      widePosScratch.y += 0.4 * arenaScale;

      const endGameplayFov = cameraMode === 'chase' ? CHASE_CAM_FOV : OVERHEAD_CAM_FOV;
      if (p <= 0.65) {
        const u = easeInOutCubic(p / 0.65);
        desiredCamPos.copy(tightPosScratch).lerp(widePosScratch, u);
        desiredCamTarget.set(0, 0.08, 0).lerp(gameplayTargetScratch, u);
        targetFov = 44 + 4.0 * u; // 44 -> 48 wide arena sweep
      } else {
        const u = easeOutCubic((p - 0.65) / 0.35);
        desiredCamPos.copy(widePosScratch).lerp(gameplayPosScratch, u);
        desiredCamTarget.copy(gameplayTargetScratch);
        targetFov = 48 - (48 - endGameplayFov) * u; // crisp inward punch into exact gameplay FOV
      }
      lerpRate = 16;
    } else if (override.mode === 'winner_closeup') {
      const e = easeOutCubic(p);
      const refX = override.focusX ?? state.ball.x;
      const refZ = override.focusZ ?? state.ball.z;

      let heroBot: RobotState | null = null;
      let bestDist = Infinity;
      for (let i = 0; i < state.robots.length; i++) {
        const r = state.robots[i];
        if (r.hidden) continue;
        if (override.winnerSide && r.team !== override.winnerSide) continue;
        const d = Math.hypot(r.x - refX, r.z - refZ);
        if (d < bestDist) {
          bestDist = d;
          heroBot = r;
        }
      }
      if (!heroBot) {
        heroBot = override.winnerSide === 'away' ? awayBot : homeBot;
      }

      const hx = heroBot ? heroBot.x : refX;
      const hz = heroBot ? heroBot.z : refZ;
      const baseHeading = heroBot ? heroBot.heading : 0;
      const orbitAngle = baseHeading + 0.62 - 0.78 * e;
      const orbitDist = 1.98 - 0.8 * e;
      const camY = 0.96 - 0.48 * e;

      desiredCamPos.set(
        hx + Math.cos(orbitAngle) * orbitDist,
        camY,
        hz - Math.sin(orbitAngle) * orbitDist,
      );
      desiredCamTarget.set(hx, 0.16, hz);
      targetFov = 46 - 3.0 * e;
      lerpRate = 12;
    } else {
      // 'highlight_track' (8.0s Slow-Mo Final Goal Replay): telephoto broadcast zoom framing the ball & net ripple cleanly
      const zSign = flippedOverhead ? -1 : 1;
      const hasLiveBall =
        Number.isFinite(state.ball.x) &&
        Number.isFinite(state.ball.z) &&
        (Math.hypot(state.ball.x, state.ball.z) > 0.005 ||
          Math.hypot(state.ball.vx, state.ball.vz) > 0.01 ||
          override.focusX === undefined);
      const rawX = hasLiveBall ? state.ball.x : (override.focusX ?? 0);
      const rawZ = hasLiveBall ? state.ball.z : (override.focusZ ?? 0);
      const tx = clamp(rawX, -arenaDim.pitchHalfX * 1.06, arenaDim.pitchHalfX * 1.06);
      const tz = clamp(rawZ, -arenaDim.pitchHalfZ * 0.86, arenaDim.pitchHalfZ * 0.86);

      const scaleCap = Math.min(arenaScale, 1.35);
      const sweep = (p - 0.5) * 0.38;
      const zoomDist = 3.75 * scaleCap;
      const camY = 2.65 * scaleCap;

      desiredCamPos.set(
        tx + Math.sin(sweep) * zoomDist * 0.58,
        camY,
        tz + Math.cos(sweep) * zoomDist * 0.78 * zSign,
      );
      desiredCamTarget.set(tx, 0.14, tz);
      targetFov = REPLAY_CAM_FOV;
      lerpRate = 8.5;
    }

    if (isShotCut) {
      camPos.copy(desiredCamPos);
      camTarget.copy(desiredCamTarget);
      smoothChaseFov = targetFov;
    } else {
      const alpha = 1 - Math.exp(-lerpRate * clampedDt);
      camPos.lerp(desiredCamPos, alpha);
      camTarget.lerp(desiredCamTarget, alpha);
      smoothChaseFov += (targetFov - smoothChaseFov) * (1 - Math.exp(-10 * clampedDt));
    }

    if (Math.abs(camera.fov - smoothChaseFov) > 0.02) {
      camera.fov = smoothChaseFov;
      camera.updateProjectionMatrix();
    }

    camera.position.copy(camPos);
    const suppressReplayShake =
      override.mode === 'highlight_track' || override.mode === 'winner_closeup';
    if (!suppressReplayShake && cameraTrauma > 0.005) {
      const shake = cameraTrauma * cameraTrauma * 0.085;
      camera.position.x += Math.sin(animClock * 47.3) * shake;
      camera.position.y += Math.cos(animClock * 61.7) * shake * 0.6;
      camera.position.z += Math.sin(animClock * 53.1 + 1.4) * shake;
    }
    camera.lookAt(camTarget);
  };

  const updateSingleCamera = (state: MatchState, dt: number) => {
    const clampedDt = Math.min(dt, 0.05);
    if (!computeGameplayCameraPose(state, clampedDt, desiredCamPos, desiredCamTarget)) return;

    if (cameraMode === 'overhead' || cameraMode === 'top') {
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

    if (cameraMode !== 'chase' && Math.abs(camera.fov - OVERHEAD_CAM_FOV) > 0.02) {
      smoothChaseFov = OVERHEAD_CAM_FOV;
      camera.fov = OVERHEAD_CAM_FOV;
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

      // Adaptive GPU resolution governor: protects 60fps on slower hardware without ever dipping below 1.0x native CSS pixels
      const rawFrameMs = dt * 1000;
      if (rawFrameMs >= 4 && rawFrameMs <= 60) {
        frameEmaMs += (rawFrameMs - frameEmaMs) * 0.12;
      }
      if (frameEmaMs > 26) {
        slowFrameStreak += 1;
        fastFrameStreak = 0;
        if (slowFrameStreak >= 30) {
          slowFrameStreak = 0;
          if (adaptiveDprScale > 0.85) {
            adaptiveDprScale = Math.max(0.85, adaptiveDprScale - 0.08);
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
      }
      syncArenaTheme(activeBackdropId);

      // Detect Tekken cinematic shot cuts & replay time-jumps cleanly
      const activeCinematic = cinematicOverride;
      const activeCinematicMode = activeCinematic?.mode ?? null;
      const isShotCut = activeCinematicMode !== lastCinematicMode;
      const isReplayOrCloseup =
        activeCinematicMode === 'highlight_track' || activeCinematicMode === 'winner_closeup';
      const enteredOrExitedReplay =
        isShotCut &&
        (activeCinematicMode === 'highlight_track' || lastCinematicMode === 'highlight_track');
      lastCinematicMode = activeCinematicMode;

      if (enteredOrExitedReplay || (isShotCut && activeCinematicMode === 'winner_closeup')) {
        lastBallX = state.ball.x;
        lastBallZ = state.ball.z;
        prevGoalBannerTimer = state.goalBannerTimer ?? 0;
        prevGoalRespawnTimer = state.goalRespawnTimer ?? 0;
        ballPopTimer = 0;
        cameraTrauma = 0;
        lastReplaySparkClock = -Infinity;
        lastReplayGoalSparkClock = -Infinity;
        lastReplayEventType = '';
        lastReplayEventX = Number.NaN;
        lastReplayEventZ = Number.NaN;
        prevBallInLeftPocket = false;
        prevBallInRightPocket = false;
        prevBallHitLeftBackNet = false;
        prevBallHitRightBackNet = false;
        leftGoal.resetRipple();
        rightGoal.resetRipple();
        for (let i = 0; i < TRAIL_SEGMENTS; i++) trailPts[i].alpha = 0;
        trailMesh.visible = false;
      }

      const is3v3Mode =
        state.mode === '3v3-cpu' || state.mode === '2v2-cpu' || state.mode === '5v5-cpu';
      const sideHex = (side: 'home' | 'away') =>
        side === 'home' ? (is3v3Mode ? 0x38bdf8 : 0xf05a1a) : is3v3Mode ? 0xf05a1a : 0x38bdf8;

      // Sync perimeter neon rail, beveled deck LED trim, center ring glow, and 3D stadium spotlights
      let stadiumPulseIntensity = 0;
      let stadiumPulseColorHex: number | null = null;
      const isIntroCinematic =
        activeCinematicMode === 'ots_home' ||
        activeCinematicMode === 'ots_away' ||
        activeCinematicMode === 'zoom_out_in' ||
        state.phase === 'COUNTDOWN';

      let leftGoalFlash = 0;
      let rightGoalFlash = 0;
      if (state.goalBannerTimer > 1.2 && state.lastScorer) {
        const scorerHex = sideHex(state.lastScorer);
        const intensity = clamp((state.goalBannerTimer - 1.2) / 0.8, 0, 1);
        const flash = 0.55 + 0.45 * Math.sin(animClock * 24);
        railMat.color.setHex(scorerHex);
        railMat.emissive.setHex(scorerHex);
        railMat.emissiveIntensity = 0.35 + intensity * (0.95 + 0.45 * flash);
        outerLedMat.color.setHex(scorerHex);
        outerLedMat.emissive.setHex(scorerHex);
        outerLedMat.emissiveIntensity = 0.5 + intensity * (1.1 + 0.55 * flash);
        centerGlowMat.color.setHex(scorerHex);
        centerGlowMat.opacity = 0.22 + intensity * (0.28 + 0.14 * flash);

        stadiumPulseIntensity = clamp(0.45 + intensity * 0.55, 0, 1);
        stadiumPulseColorHex = scorerHex;

        // Home scores in Right goal; Away scores in Left goal
        const scoredGoal = state.lastScorer === 'home' ? rightGoal : leftGoal;
        const otherGoal = state.lastScorer === 'home' ? leftGoal : rightGoal;
        scoredGoal.postMat.emissive.setHex(scorerHex);
        scoredGoal.postMat.emissiveIntensity = intensity * (0.85 + 0.45 * flash);
        otherGoal.postMat.emissiveIntensity = 0;
        const flashPower = intensity * (0.65 + 0.35 * flash);
        if (state.lastScorer === 'home') {
          rightGoalFlash = flashPower;
        } else {
          leftGoalFlash = flashPower;
        }
      } else {
        leftGoal.postMat.emissiveIntensity = 0;
        rightGoal.postMat.emissiveIntensity = 0;

        if (activeCinematicMode === 'winner_closeup' && activeCinematic?.winnerSide) {
          const winHex = sideHex(activeCinematic.winnerSide);
          const heroPulse = 0.5 + 0.5 * Math.sin(animClock * 9.0);
          railMat.color.setHex(winHex);
          railMat.emissive.setHex(winHex);
          railMat.emissiveIntensity = 0.55 + heroPulse * 0.55;
          outerLedMat.color.setHex(winHex);
          outerLedMat.emissive.setHex(winHex);
          outerLedMat.emissiveIntensity = 0.65 + heroPulse * 0.65;
          centerGlowMat.color.setHex(winHex);
          centerGlowMat.opacity = 0.26 + heroPulse * 0.2;
          stadiumPulseIntensity = 0.72;
          stadiumPulseColorHex = winHex;
        } else if (isIntroCinematic) {
          const introPulse = 0.5 + 0.5 * Math.sin(animClock * 11.0);
          const accentHex =
            activeCinematicMode === 'ots_home'
              ? sideHex('home')
              : activeCinematicMode === 'ots_away'
                ? sideHex('away')
                : activeThemeVisual.railColor;
          railMat.color.setHex(accentHex);
          railMat.emissive.setHex(accentHex);
          railMat.emissiveIntensity = 0.48 + introPulse * 0.52;
          outerLedMat.color.setHex(accentHex);
          outerLedMat.emissive.setHex(accentHex);
          outerLedMat.emissiveIntensity = 0.58 + introPulse * 0.62;
          centerGlowMat.color.setHex(accentHex);
          centerGlowMat.opacity = 0.24 + introPulse * 0.18;
          stadiumPulseIntensity = 0.55;
          stadiumPulseColorHex =
            activeCinematicMode === 'ots_home' || activeCinematicMode === 'ots_away'
              ? accentHex
              : null;
        } else if (state.overtime && state.phase === 'PLAYING') {
          const otPulse = 0.5 + 0.5 * Math.sin(animClock * 6.5);
          railMat.color.setHex(0xf59e0b);
          railMat.emissive.setHex(0xf59e0b);
          railMat.emissiveIntensity = 0.34 + otPulse * 0.36;
          outerLedMat.color.setHex(0xf59e0b);
          outerLedMat.emissive.setHex(0xf59e0b);
          outerLedMat.emissiveIntensity = 0.48 + otPulse * 0.42;
          centerGlowMat.color.setHex(0xf59e0b);
          centerGlowMat.opacity = 0.2 + otPulse * 0.14;
          stadiumPulseIntensity = 0.35 + otPulse * 0.2;
          stadiumPulseColorHex = 0xf59e0b;
        } else {
          const idlePulse = 0.5 + 0.5 * Math.sin(animClock * 2.4);
          railMat.color.setHex(activeThemeVisual.railColor);
          railMat.emissive.setHex(activeThemeVisual.railEmissive);
          railMat.emissiveIntensity = 0.36 + idlePulse * 0.1;
          outerLedMat.color.setHex(activeThemeVisual.railColor);
          outerLedMat.emissive.setHex(activeThemeVisual.railEmissive);
          outerLedMat.emissiveIntensity = 0.48 + idlePulse * 0.18;
          centerGlowMat.color.setHex(activeThemeVisual.railColor);
          centerGlowMat.opacity = 0.16 + idlePulse * 0.06;
        }
      }

      // Sync 3D arena, center barrier, and surrounding Championship Stadium scale for 1v1, 2v2, 3v3, and 5v5
      // Goals stay exact fixed 1v1 dimensions while only the playable field & walls expand!
      const nextDim = getArenaDimForMode(state.mode);
      const nextArenaKey = `${nextDim.pitchLength}x${nextDim.pitchWidth}`;
      if (nextArenaKey !== currentArenaKey) {
        currentArenaKey = nextArenaKey;
        updateArenaDimensions(nextDim);
        centerBarrierGroup.scale.set(1, 1, nextDim.pitchWidth / ARENA_DIM.pitchWidth);
        const stadiumScale = Math.max(
          nextDim.pitchHalfX / ARENA_DIM.pitchHalfX,
          nextDim.pitchHalfZ / ARENA_DIM.pitchHalfZ,
        );
        stadium.group.scale.set(stadiumScale, 1, stadiumScale);
      }

      stadium.update(clampedDt, animClock, {
        intensity: stadiumPulseIntensity,
        colorHex: stadiumPulseColorHex,
        isIntro: isIntroCinematic,
      });

      // Consume typed physics events for camera trauma shake & 1-draw-call instanced sparks.
      // During 'highlight_track' and 'winner_closeup', 30Hz replay snapshots repeat at 60-120Hz:
      // suppress all cameraTrauma accumulation and throttle/dedupe replay spark bursts.
      if (isReplayOrCloseup) {
        cameraTrauma = 0;
        if (activeCinematicMode === 'highlight_track') {
          if (state.events && state.events.length > 0 && animClock - lastReplaySparkClock >= 0.22) {
            const firstEv = state.events[0];
            const isSameEvent =
              firstEv.type === lastReplayEventType &&
              Math.abs(firstEv.x - lastReplayEventX) < 1e-4 &&
              Math.abs(firstEv.z - lastReplayEventZ) < 1e-4;
            if (!isSameEvent) {
              lastReplayEventType = firstEv.type;
              lastReplayEventX = firstEv.x;
              lastReplayEventZ = firstEv.z;
              lastReplaySparkClock = animClock;
              for (let i = 0; i < state.events.length; i++) {
                const ev = state.events[i];
                if (ev.type === 'post_hit') {
                  spawnSparkBurst(ev.x, 0.16, ev.z, 6, 0xfef08a, 0.8 + ev.intensity * 0.6);
                } else if (ev.type === 'robot_clash' && ev.intensity > 0.32) {
                  spawnSparkBurst(ev.x, 0.14, ev.z, 6, 0xfdba74, 0.7 + ev.intensity * 0.6);
                } else if (ev.type === 'breakdown_strain') {
                  spawnSparkBurst(ev.x, 0.16, ev.z, 4, 0xf59e0b, 0.75);
                } else if (ev.type === 'breakdown') {
                  spawnSparkBurst(ev.x, 0.18, ev.z, 12, 0xef4444, 1.25);
                } else if (ev.type === 'ball_kick' && ev.intensity > 0.72) {
                  spawnSparkBurst(ev.x, 0.12, ev.z, 3, 0x38bdf8, 0.65);
                }
              }
            }
          }
          if (
            state.goalBannerTimer > 1.2 &&
            state.goalBannerTimer > prevGoalBannerTimer + 0.35 &&
            animClock - lastReplayGoalSparkClock >= 0.8
          ) {
            lastReplayGoalSparkClock = animClock;
            const goalSparkColor = state.lastScorer === 'home' ? 0xf97316 : 0x38bdf8;
            spawnSparkBurst(state.ball.x, 0.22, state.ball.z, 14, goalSparkColor, 1.35);
          }
        }
      } else {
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
        cameraTrauma = Math.max(0, cameraTrauma - clampedDt * 2.1);
      }
      prevGoalBannerTimer = state.goalBannerTimer ?? 0;

      // Sync active robots and hide any unused robot visuals from previous modes (zero-GC pre-allocated Set)
      const hideCloseUpSprites =
        activeCinematicMode === 'ots_home' ||
        activeCinematicMode === 'ots_away' ||
        activeCinematicMode === 'winner_closeup';
      activeIds.clear();
      for (let i = 0; i < state.robots.length; i++) {
        const robot = state.robots[i];
        if (robot.hidden) continue;
        activeIds.add(robot.id);
        const visual = getOrCreateRobotVisual(robot, state.mode);
        visual.root.visible = true;
        applyRobotVisual(visual, robot, state.phase, clampedDt);
        visual.labelSprite.visible = !hideCloseUpSprites;
        if (activeCinematic) {
          visual.readySprite.visible = false;
        }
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

      // Smooth ball pop-in scale right after goal respawn (suppressed on replay jump frames)
      const isReplayMode = activeCinematicMode === 'highlight_track';
      const respawnFinished =
        !isReplayMode && prevGoalRespawnTimer > 0 && state.goalRespawnTimer <= 0;
      const jumpedToCenter =
        !isReplayMode &&
        dist > 1.2 &&
        Math.hypot(state.ball.x, state.ball.z) < 1.65 &&
        state.phase === 'PLAYING';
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

      // Real 60fps Dynamic Goal Net Ripple Physics (works identically in live play AND 8.0s slow-mo final goal replay!)
      const ballInGoalZ = Math.abs(state.ball.z) <= nextDim.goalHalfZ + state.ball.radius;
      const inLeftPocket = ballInGoalZ && state.ball.x < -(nextDim.pitchHalfX + 0.02);
      const inRightPocket = ballInGoalZ && state.ball.x > nextDim.pitchHalfX + 0.02;
      const leftLocalX = state.ball.x + nextDim.pitchHalfX; // negative inside left goal
      const rightLocalX = state.ball.x - nextDim.pitchHalfX; // positive inside right goal
      const backTriggerDepth = nextDim.goalDepth - state.ball.radius * 1.45;
      const hitLeftBack = inLeftPocket && -leftLocalX >= backTriggerDepth;
      const hitRightBack = inRightPocket && rightLocalX >= backTriggerDepth;
      const liveBallSpeed = Math.max(
        Math.hypot(state.ball.vx, state.ball.vz),
        dist < 1.2 ? dist / Math.max(clampedDt, 0.001) : 0,
        1.5,
      );

      if ((inLeftPocket && !prevBallInLeftPocket) || (hitLeftBack && !prevBallHitLeftBackNet)) {
        leftGoal.triggerRipple(state.ball.radius * 1.2, state.ball.z, liveBallSpeed);
      }
      if ((inRightPocket && !prevBallInRightPocket) || (hitRightBack && !prevBallHitRightBackNet)) {
        rightGoal.triggerRipple(state.ball.radius * 1.2, state.ball.z, liveBallSpeed);
      }
      prevBallInLeftPocket = inLeftPocket;
      prevBallInRightPocket = inRightPocket;
      prevBallHitLeftBackNet = hitLeftBack;
      prevBallHitRightBackNet = hitRightBack;

      // Scale net wave speed cleanly in slow-mo replay so the elastic fabric wave rolls in slow motion with the ball!
      const netDt = isReplayMode ? clampedDt * 0.42 : clampedDt;
      leftGoal.updateNetPhysics(
        netDt,
        inLeftPocket ? leftLocalX : null,
        state.ball.radius * ballScale,
        state.ball.z,
        state.ball.radius,
        Math.max(leftGoalFlash, inLeftPocket ? 0.55 : 0),
      );
      rightGoal.updateNetPhysics(
        netDt,
        inRightPocket ? rightLocalX : null,
        state.ball.radius * ballScale,
        state.ball.z,
        state.ball.radius,
        Math.max(rightGoalFlash, inRightPocket ? 0.55 : 0),
      );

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

      // Show glowing Center Energy Barrier during READY & 3-2-1 COUNTDOWN (hidden during OTS face-off, replay & post-fight punch!)
      const showCenterBarrier =
        (state.phase === 'READY' || state.phase === 'COUNTDOWN') &&
        activeCinematicMode !== 'ots_home' &&
        activeCinematicMode !== 'ots_away' &&
        activeCinematicMode !== 'winner_closeup' &&
        activeCinematicMode !== 'highlight_track' &&
        !(activeCinematicMode === 'zoom_out_in' && (activeCinematic?.progress ?? 0) > 0.82);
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

      // Full-bleed broadcast cinema view whenever a Tekken intro, winner close-up, or 5.0s highlight replay is active
      if (activeCinematic) {
        const nextFullAspect = fullW / fullH;
        if (
          Math.abs(camera.aspect - nextFullAspect) > 1e-4 ||
          Math.abs(camera.zoom - 1.0) > 1e-4
        ) {
          camera.aspect = nextFullAspect;
          camera.zoom = 1.0;
          camera.updateProjectionMatrix();
        }
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, fullW, fullH);

        updateCinematicCamera(state, activeCinematic, clampedDt, isShotCut);
        renderer.render(scene, camera);
        return;
      }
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
      // Instant exact 180° symmetric mirror around (0, 0, 0) in Overhead / Top View
      if (cameraMode !== 'chase') {
        camPos.z = -camPos.z;
        camTarget.z = -camTarget.z;
        camera.position.copy(camPos);
        camera.lookAt(camTarget);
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

    setCinematicOverride(override: BroadcastCameraOverride | null) {
      cinematicOverride = override;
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
      applyThemeExposure();
    },

    setArenaBackdrop(backdrop: ArenaBackdropId | null) {
      const nextBackdrop = normalizeArenaBackdrop(backdrop);
      if (disposed || activeBackdropId === nextBackdrop) return;
      activeBackdropId = nextBackdrop;
      syncArenaTheme(nextBackdrop, false);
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
      syncRendererSizeAndDpr();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      container.removeEventListener('wheel', handleContainerWheelZoom);
      window.removeEventListener('keydown', handleWindowKeyZoom);
      window.removeEventListener('resize', handleWindowDprResize);
      if (zoomPillHideTimer !== null) {
        window.clearTimeout(zoomPillHideTimer);
        zoomPillHideTimer = null;
      }
      if (zoomPill.parentNode === container) {
        container.removeChild(zoomPill);
      }
      envTarget.dispose();
      stadium.dispose();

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
