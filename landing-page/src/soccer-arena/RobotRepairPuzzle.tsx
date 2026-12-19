import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { Minus, Plus, RotateCcw, Wrench } from 'lucide-react';
import { resolveRobotHex, type RepairProgress, type RobotColor } from './types';

// Compact workbench coordinate space so scattered parts stay close & easy to grab
const BOARD_W = 580;
const BOARD_H = 390;
const CAR_CX = BOARD_W / 2;
const CAR_CY = BOARD_H / 2;
const CAR_BOX_W = 360;
const CAR_BOX_H = 240;
const CAR_BOX_LEFT = CAR_CX - CAR_BOX_W / 2;
const CAR_BOX_TOP = CAR_CY - CAR_BOX_H / 2;

const SNAP_RADIUS = 64;

type PartId = 'wheelL' | 'wheelR' | 'bat1' | 'bat2';

interface TargetRect {
  x: number; // center X in workbench coords
  y: number; // center Y in workbench coords
  w: number;
  h: number;
}

type TargetRectMap = Record<PartId, TargetRect>;

const FALLBACK_TARGETS: TargetRectMap = {
  wheelL: { x: CAR_CX - 62, y: CAR_CY - 62, w: 72, h: 36 },
  wheelR: { x: CAR_CX - 62, y: CAR_CY + 62, w: 72, h: 36 },
  bat1: { x: CAR_CX - 28, y: CAR_CY + 13, w: 66, h: 20 },
  bat2: { x: CAR_CX - 28, y: CAR_CY - 13, w: 66, h: 20 },
};

function sanitizeTargetRect(rect: TargetRect | null, fallback: TargetRect): TargetRect {
  if (!rect) return fallback;
  if (
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.w) ||
    !Number.isFinite(rect.h)
  ) {
    return fallback;
  }
  // Projected guide MUST stay inside the 3D car viewport box — otherwise camera matrices were unready
  if (
    rect.x < CAR_BOX_LEFT + 8 ||
    rect.x > CAR_BOX_LEFT + CAR_BOX_W - 8 ||
    rect.y < CAR_BOX_TOP + 8 ||
    rect.y > CAR_BOX_TOP + CAR_BOX_H - 8 ||
    rect.w > CAR_BOX_W * 0.7 ||
    rect.h > CAR_BOX_H * 0.7
  ) {
    return fallback;
  }
  return rect;
}

interface ScatteredPart {
  id: PartId;
  x: number;
  y: number;
  rot: number;
  attached: boolean;
}

// Module-level cached GLB promise + resolved cache so opening Repair Puzzle / Ally PiP Camera is 0ms instant!
let cachedRobotGlbPromise: Promise<THREE.Group | null> | null = null;
let cachedRobotGlbSync: THREE.Group | null = null;

export function preloadRepairRobotGlb(): Promise<THREE.Group | null> {
  if (cachedRobotGlbPromise) return cachedRobotGlbPromise;
  cachedRobotGlbPromise = new Promise((resolve) => {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    loader.load(
      `${import.meta.env.BASE_URL}robots/e-soccerbot-v1.glb`,
      (gltf) => {
        dracoLoader.dispose();
        cachedRobotGlbSync = gltf.scene;
        resolve(gltf.scene);
      },
      undefined,
      () => {
        dracoLoader.dispose();
        resolve(null);
      },
    );
  });
  return cachedRobotGlbPromise;
}

function randomInRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function createInitialParts(): Record<PartId, ScatteredPart> {
  // Keep scattered parts comfortably close around the 3D car (never far off-screen)
  const spots = [
    { x: randomInRange(74, 145), y: randomInRange(62, 118) },
    { x: randomInRange(435, 506), y: randomInRange(62, 118) },
    { x: randomInRange(74, 145), y: randomInRange(272, 328) },
    { x: randomInRange(435, 506), y: randomInRange(272, 328) },
  ];
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  return {
    wheelL: { id: 'wheelL', x: spots[0].x, y: spots[0].y, rot: randomInRange(-32, 32), attached: false },
    wheelR: { id: 'wheelR', x: spots[1].x, y: spots[1].y, rot: randomInRange(-32, 32), attached: false },
    bat1: { id: 'bat1', x: spots[2].x, y: spots[2].y, rot: randomInRange(-24, 24), attached: false },
    bat2: { id: 'bat2', x: spots[3].x, y: spots[3].y, rot: randomInRange(-24, 24), attached: false },
  };
}

/** Project a 3D Object3D's world bounding box to workbench coordinates using the active Three.js camera */
function projectObjToWorkbench(
  obj: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  boxW: number,
  boxH: number,
  boxLeft: number,
  boxTop: number,
): TargetRect | null {
  const prevVis = obj.visible;
  obj.visible = true;
  obj.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(obj);
  obj.visible = prevVis;
  if (box.isEmpty()) return null;

  const corners = [
    new THREE.Vector3(box.min.x, box.min.y, box.min.z),
    new THREE.Vector3(box.min.x, box.min.y, box.max.z),
    new THREE.Vector3(box.min.x, box.max.y, box.min.z),
    new THREE.Vector3(box.min.x, box.max.y, box.max.z),
    new THREE.Vector3(box.max.x, box.min.y, box.min.z),
    new THREE.Vector3(box.max.x, box.min.y, box.max.z),
    new THREE.Vector3(box.max.x, box.max.y, box.min.z),
    new THREE.Vector3(box.max.x, box.max.y, box.max.z),
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of corners) {
    c.project(camera);
    const sx = boxLeft + ((c.x + 1) * 0.5) * boxW;
    const sy = boxTop + ((1 - c.y) * 0.5) * boxH;
    if (sx < minX) minX = sx;
    if (sx > maxX) maxX = sx;
    if (sy < minY) minY = sy;
    if (sy > maxY) maxY = sy;
  }
  return {
    x: (minX + maxX) * 0.5,
    y: (minY + maxY) * 0.5,
    w: Math.max(40, maxX - minX),
    h: Math.max(20, maxY - minY),
  };
}

/**
 * Real 3D E-SoccerBot viewer (Three.js + e-soccerbot-v1.glb) with:
 * - Car facing RIGHT (+X) matching Blender Top & Bottom views
 * - Exact player bodyColor & armColor tinting
 * - Exact millimeter-accurate 3D 18650 cells nested inside the black dual-18650 holder bays
 * - Live 3D -> 2D projection of exact wheel & battery snap guide boxes
 * - Snappy real 3D 180° flip between Top View (wheels) and Bottom View (batteries)
 */
function RepairRobot3DCanvas({
  stage,
  bodyHex,
  armHex,
  wheelL,
  wheelR,
  bat1,
  bat2,
  compact = false,
  onTargetsMeasured,
}: {
  stage: 'wheels' | 'battery';
  bodyHex: string;
  armHex: string;
  wheelL: boolean;
  wheelR: boolean;
  bat1: boolean;
  bat2: boolean;
  compact?: boolean;
  onTargetsMeasured?: (targets: TargetRectMap) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ stage, bodyHex, armHex, wheelL, wheelR, bat1, bat2 });
  stateRef.current = { stage, bodyHex, armHex, wheelL, wheelR, bat1, bat2 };
  const onTargetsMeasuredRef = useRef(onTargetsMeasured);
  onTargetsMeasuredRef.current = onTargetsMeasured;
  const wakeRenderRef = useRef<(() => void) | null>(null);

  // Wake demand-driven 3D renderer immediately whenever stage, colors, or part visibility changes
  useEffect(() => {
    wakeRenderRef.current?.();
  }, [stage, bodyHex, armHex, wheelL, wheelR, bat1, bat2]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, CAR_BOX_W / CAR_BOX_H, 0.05, 10);
    // Clean slight-angle top-down camera so 3D depth & 180° flip read crisply while keeping guides exact
    camera.position.set(0.0, 0.44, 0.02);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

    const dpr = Math.min(window.devicePixelRatio || 1, compact ? 1.25 : 1.5);
    const renderer = new THREE.WebGLRenderer({
      antialias: !compact && dpr <= 1.25,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Crisp studio 3-point lighting so both top & underside details pop clearly
    const hemi = new THREE.HemisphereLight(0xf0f7ff, 0x1e293b, 1.35);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.85);
    key.position.set(0.35, 0.9, 0.4);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x93c5fd, 0.9);
    fill.position.set(-0.45, 0.55, -0.35);
    scene.add(fill);

    // Pivot group that smoothly flips 0 -> Math.PI around X-axis (Top View -> Bottom View)
    const flipPivot = new THREE.Group();
    scene.add(flipPivot);

    const modelWrap = new THREE.Group();
    flipPivot.add(modelWrap);

    const wheelLObjs: THREE.Object3D[] = [];
    const wheelRObjs: THREE.Object3D[] = [];
    const bodyMats: THREE.MeshStandardMaterial[] = [];
    const armMats: THREE.MeshStandardMaterial[] = [];

    // Two individual 3D glossy cobalt-blue 18650 cells in exact Blender/glTF local coords!
    // In glTF (Y-up) exported from Blender:
    //   Blender (X, Y, Z) -> glTF (X, Z, -Y)
    //   Cell 1 (Blender X=-9.7mm, Y=-19.0mm, Z=30.6mm) -> glTF (-0.0097, 0.0306, +0.0190)
    //   Cell 2 (Blender X=+9.7mm, Y=-16.7mm, Z=30.6mm) -> glTF (+0.0097, 0.0306, +0.0167)
    // Cylinder length runs along Blender Y = glTF Z!
    const cellGeo = new THREE.CylinderGeometry(0.0087, 0.0087, 0.060, 22);
    cellGeo.rotateX(Math.PI / 2); // align cylinder axis along glTF Z
    const cellMat = new THREE.MeshStandardMaterial({
      color: 0x1f6feb,
      metalness: 0.12,
      roughness: 0.22,
    });
    const capGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.0024, 14);
    capGeo.rotateX(Math.PI / 2);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.88,
      roughness: 0.2,
    });

    const makeLocalCellGroup = (xPos: number, yPos: number, zPos: number, capSignZ: number) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(cellGeo, cellMat);
      g.add(body);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.z = capSignZ * 0.031;
      g.add(cap);
      g.position.set(xPos, yPos, zPos);
      return g;
    };

    const cell1Mesh = makeLocalCellGroup(-0.0097, 0.0306, 0.019, 1);
    const cell2Mesh = makeLocalCellGroup(0.0097, 0.0306, 0.0167, -1);

    const applyColors = (bHex: string, aHex: string) => {
      for (const m of bodyMats) m.color.set(bHex);
      for (const m of armMats) m.color.set(aHex);
    };

    const syncResize = () => {
      if (!container || disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      wakeRenderRef.current?.();
    };
    syncResize();

    let currentFlip = stateRef.current.stage === 'battery' ? Math.PI : 0;
    let lastBody = stateRef.current.bodyHex;
    let lastArm = stateRef.current.armHex;
    let prevTime = performance.now();

    const renderFrameNow = (dt: number): boolean => {
      const s = stateRef.current;
      if (s.bodyHex !== lastBody || s.armHex !== lastArm) {
        lastBody = s.bodyHex;
        lastArm = s.armHex;
        applyColors(s.bodyHex, s.armHex);
      }

      // FAST, snappy real 3D 180° flip between Top View (0) and Bottom View (Math.PI) (~0.18s)
      const targetFlip = s.stage === 'battery' ? Math.PI : 0;
      const alpha = 1 - Math.exp(-20 * dt);
      currentFlip += (targetFlip - currentFlip) * alpha;
      const stillFlipping = Math.abs(targetFlip - currentFlip) >= 0.004;
      if (!stillFlipping) {
        currentFlip = targetFlip;
      }
      flipPivot.rotation.x = currentFlip;
      flipPivot.position.y = Math.sin(currentFlip) * 0.025;

      // Live visibility of 3D wheels & individual 18650 batteries
      for (const obj of wheelLObjs) obj.visible = s.wheelL;
      for (const obj of wheelRObjs) obj.visible = s.wheelR;
      cell1Mesh.visible = s.bat1;
      cell2Mesh.visible = s.bat2;

      renderer.render(scene, camera);
      return stillFlipping;
    };

    const tick = (now: number) => {
      rafId = 0;
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      if (renderFrameNow(dt)) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const wakeRender = () => {
      if (disposed) return;
      prevTime = performance.now();
      // Render synchronously right now for 0ms latency, then animate only if mid-flip!
      const needsMore = renderFrameNow(0.016);
      if (needsMore && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    wakeRenderRef.current = wakeRender;

    const mountGlbSource = (source: THREE.Group | null) => {
      if (disposed || !source) return;
      const clone = source.clone(true);

      // Attach individual 18650 cells as children of clone BEFORE rotation & centering
      // so they sit inside the black dual-18650 holder bays to exact millimeter precision!
      clone.add(cell1Mesh);
      clone.add(cell2Mesh);

      // Rotate -90 deg around Y so front scoop (glTF -Z) faces RIGHT (+X on screen)!
      clone.rotation.y = -Math.PI / 2;
      clone.updateMatrixWorld(true);

      // Center the robot cleanly at (0, 0, 0) inside flipPivot
      const box = new THREE.Box3().setFromObject(clone);
      const center = box.getCenter(new THREE.Vector3());
      clone.position.sub(center);

      clone.traverse((node) => {
        if (/^Wheel_L/i.test(node.name)) wheelLObjs.push(node);
        if (/^Wheel_R/i.test(node.name)) wheelRObjs.push(node);

        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          if (mesh === cell1Mesh.children[0] || mesh === cell1Mesh.children[1] || mesh === cell2Mesh.children[0] || mesh === cell2Mesh.children[1]) {
            return;
          }
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const clonedMats = mats.map((rawMat) => {
            const mat = (rawMat as THREE.MeshStandardMaterial).clone();
            const matName = (mat.name || '').toLowerCase();

            // Hide built-in blue 18650 cells primitive so our 2 individual cells snap in 1 by 1
            if (matName.includes('18650_cell_blue')) {
              mesh.visible = false;
            }

            let isScoop = false;
            let isChassis = false;
            let cur: THREE.Object3D | null = mesh;
            while (cur) {
              if (/front_scoop|scoop|arm|claw/i.test(cur.name)) isScoop = true;
              if (/chassis/i.test(cur.name)) isChassis = true;
              cur = cur.parent;
            }
            if (isScoop && (matName.includes('orange') || matName.includes('pla') || mats.length === 1)) {
              armMats.push(mat);
            } else if (isChassis && (matName.includes('orange') || matName.includes('pla'))) {
              bodyMats.push(mat);
            }
            return mat;
          });
          mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
        }
      });

      modelWrap.add(clone);
      applyColors(stateRef.current.bodyHex, stateRef.current.armHex);

      // Measure EXACT 3D -> 2D projected guide rectangles for Top View (wheels) and Bottom View (batteries)!
      if (onTargetsMeasuredRef.current) {
        camera.aspect = CAR_BOX_W / CAR_BOX_H;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
        camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

        const savedRotX = flipPivot.rotation.x;
        const savedPosY = flipPivot.position.y;
        flipPivot.position.y = 0;

        flipPivot.rotation.x = 0;
        scene.updateMatrixWorld(true);
        const wLProj = wheelLObjs[0]
          ? projectObjToWorkbench(wheelLObjs[0], camera, CAR_BOX_W, CAR_BOX_H, CAR_BOX_LEFT, CAR_BOX_TOP)
          : null;
        const wRProj = wheelRObjs[0]
          ? projectObjToWorkbench(wheelRObjs[0], camera, CAR_BOX_W, CAR_BOX_H, CAR_BOX_LEFT, CAR_BOX_TOP)
          : null;

        flipPivot.rotation.x = Math.PI;
        scene.updateMatrixWorld(true);
        const b1Proj = projectObjToWorkbench(cell1Mesh, camera, CAR_BOX_W, CAR_BOX_H, CAR_BOX_LEFT, CAR_BOX_TOP);
        const b2Proj = projectObjToWorkbench(cell2Mesh, camera, CAR_BOX_W, CAR_BOX_H, CAR_BOX_LEFT, CAR_BOX_TOP);

        flipPivot.rotation.x = savedRotX;
        flipPivot.position.y = savedPosY;
        scene.updateMatrixWorld(true);

        onTargetsMeasuredRef.current({
          wheelL: sanitizeTargetRect(wLProj, FALLBACK_TARGETS.wheelL),
          wheelR: sanitizeTargetRect(wRProj, FALLBACK_TARGETS.wheelR),
          bat1: sanitizeTargetRect(b1Proj, FALLBACK_TARGETS.bat1),
          bat2: sanitizeTargetRect(b2Proj, FALLBACK_TARGETS.bat2),
        });
      }

      // Synchronous Frame-0 render — ZERO late pop-in!
      wakeRender();
    };

    // If GLB is already preloaded in memory, mount & render synchronously on Frame 0!
    if (cachedRobotGlbSync) {
      mountGlbSource(cachedRobotGlbSync);
    } else {
      void preloadRepairRobotGlb().then(mountGlbSource);
    }

    const ro = new ResizeObserver(syncResize);
    ro.observe(container);

    return () => {
      disposed = true;
      wakeRenderRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      cellGeo.dispose();
      cellMat.dispose();
      capGeo.dispose();
      capMat.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [compact]);

  return <div ref={hostRef} className="w-full h-full pointer-events-none" />;
}

/** Draggable loose part (Wheel or 18650 Battery) rendered on the workbench */
function LoosePartVisual({ id }: { id: PartId }) {
  if (id === 'wheelL' || id === 'wheelR') {
    return (
      <svg viewBox="-50 -24 100 48" className="w-[86px] h-[40px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)] pointer-events-none">
        <rect x="-44" y="-18" width="88" height="36" rx="7" fill="#181C24" stroke="#38BDF8" strokeWidth="2.2" />
        {[-32, -20, -8, 4, 16, 28].map((tx) => (
          <line key={tx} x1={tx} y1="-16" x2={tx + 5} y2="16" stroke="#475569" strokeWidth="3.5" />
        ))}
        <circle cx="0" cy="0" r="6" fill="#EAB308" stroke="#FDE047" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="-50 -18 100 36" className="w-[84px] h-[30px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)] pointer-events-none">
      <rect x="-42" y="-13" width="84" height="26" rx="6" fill="#1D6FEB" stroke="#93C5FD" strokeWidth="2" />
      <rect x="42" y="-5" width="5" height="10" rx="1.5" fill="#E2E8F0" />
      <rect x="-36" y="-8" width="70" height="4" rx="2" fill="#BFDBFE" fillOpacity="0.5" />
      <text x="0" y="4" textAnchor="middle" fill="#EFF6FF" fontSize="8.5" fontWeight="700" fontFamily="monospace">
        18650
      </text>
    </svg>
  );
}

export interface RobotRepairPuzzleProps {
  bodyColor: RobotColor;
  armColor: RobotColor;
  playerLabel?: string;
  onProgressChange?: (progress: RepairProgress) => void;
  onRepaired: () => void;
}

export function RobotRepairPuzzle({
  bodyColor,
  armColor,
  playerLabel,
  onProgressChange,
  onRepaired,
}: RobotRepairPuzzleProps) {
  const bodyHex = useMemo(() => resolveRobotHex(bodyColor), [bodyColor]);
  const armHex = useMemo(() => resolveRobotHex(armColor), [armColor]);

  const [parts, setParts] = useState<Record<PartId, ScatteredPart>>(() => createInitialParts());
  const [targets, setTargets] = useState<TargetRectMap>(FALLBACK_TARGETS);
  const [stage, setStage] = useState<'wheels' | 'battery'>('wheels');
  const repairedFiredRef = useRef(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingPartRef = useRef<{
    id: PartId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const readVisualViewport = useCallback(() => {
    if (typeof window === 'undefined') {
      return { w: 1280, h: 720, top: 0, left: 0 };
    }
    const vv = window.visualViewport;
    return {
      w: Math.round(vv ? vv.width : window.innerWidth),
      h: Math.round(vv ? vv.height : window.innerHeight),
      top: Math.round(vv ? vv.offsetTop : 0),
      left: Math.round(vv ? vv.offsetLeft : 0),
    };
  }, []);

  const [vp, setVp] = useState(readVisualViewport);

  // Auto-fit initial zoom & keep it fitted on mobile orientation / visualViewport / container size changes
  const computeFitZoom = useCallback(() => {
    if (typeof window === 'undefined') return 0.98;
    const el = containerRef.current;
    const vv = window.visualViewport;
    const cw = el && el.clientWidth > 0 ? el.clientWidth : (vv ? vv.width : window.innerWidth) - 12;
    const ch = el && el.clientHeight > 0 ? el.clientHeight : (vv ? vv.height : window.innerHeight) - 56;
    const fitW = (cw - 12) / BOARD_W;
    const fitH = (ch - 12) / BOARD_H;
    return Number(Math.min(1.05, Math.max(0.36, Math.min(fitW, fitH))).toFixed(2));
  }, []);
  const [zoom, setZoom] = useState(computeFitZoom);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const syncLayout = () => {
      setVp(readVisualViewport());
      if (!draggingPartRef.current) {
        setZoom(computeFitZoom());
        setPan({ x: 0, y: 0 });
      }
    };
    syncLayout();
    const ro =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(syncLayout)
        : null;
    if (ro && containerRef.current) {
      ro.observe(containerRef.current);
    }
    window.addEventListener('resize', syncLayout);
    window.addEventListener('orientationchange', syncLayout);
    window.visualViewport?.addEventListener('resize', syncLayout);
    window.visualViewport?.addEventListener('scroll', syncLayout);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncLayout);
      window.removeEventListener('orientationchange', syncLayout);
      window.visualViewport?.removeEventListener('resize', syncLayout);
      window.visualViewport?.removeEventListener('scroll', syncLayout);
    };
  }, [computeFitZoom, readVisualViewport]);
  const panningRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);

  const [draggingId, setDraggingId] = useState<PartId | null>(null);
  const [nearTargetId, setNearTargetId] = useState<PartId | null>(null);

  const onProgressRef = useRef(onProgressChange);
  onProgressRef.current = onProgressChange;
  const onRepairedRef = useRef(onRepaired);
  onRepairedRef.current = onRepaired;

  const clientToBoard = useCallback(
    (clientX: number, clientY: number) => {
      const el = containerRef.current;
      if (!el) return { x: CAR_CX, y: CAR_CY };
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return {
        x: CAR_CX + (clientX - cx - pan.x) / zoom,
        y: CAR_CY + (clientY - cy - pan.y) / zoom,
      };
    },
    [pan.x, pan.y, zoom],
  );

  // Emit live repair progress to host -> ally-only PiP camera
  useEffect(() => {
    onProgressRef.current?.({
      stage,
      wheelL: parts.wheelL.attached,
      wheelR: parts.wheelR.attached,
      bat1: parts.bat1.attached,
      bat2: parts.bat2.attached,
    });
  }, [stage, parts.wheelL.attached, parts.wheelR.attached, parts.bat1.attached, parts.bat2.attached]);

  // Fast flip to Stage 2 (Bottom View) immediately after both wheels snap in
  useEffect(() => {
    if (stage === 'wheels' && parts.wheelL.attached && parts.wheelR.attached) {
      const t = window.setTimeout(() => {
        setStage('battery');
        setPan({ x: 0, y: 0 });
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [stage, parts.wheelL.attached, parts.wheelR.attached]);

  const getMatchingTargets = useCallback(
    (id: PartId): Array<{ targetId: PartId; x: number; y: number }> => {
      if (id === 'wheelL' || id === 'wheelR') {
        const list: Array<{ targetId: PartId; x: number; y: number }> = [];
        if (!parts.wheelL.attached) list.push({ targetId: 'wheelL', x: targets.wheelL.x, y: targets.wheelL.y });
        if (!parts.wheelR.attached) list.push({ targetId: 'wheelR', x: targets.wheelR.x, y: targets.wheelR.y });
        return list;
      }
      const list: Array<{ targetId: PartId; x: number; y: number }> = [];
      if (!parts.bat1.attached) list.push({ targetId: 'bat1', x: targets.bat1.x, y: targets.bat1.y });
      if (!parts.bat2.attached) list.push({ targetId: 'bat2', x: targets.bat2.x, y: targets.bat2.y });
      return list;
    },
    [parts.bat1.attached, parts.bat2.attached, parts.wheelL.attached, parts.wheelR.attached, targets],
  );

  const handlePartPointerDown = (e: React.PointerEvent, id: PartId) => {
    if (repairedFiredRef.current) return;
    e.stopPropagation();
    // Capture pointer on containerRef (which owns onPointerMove & onPointerUp) so mobile touch drag NEVER drops!
    if (containerRef.current) {
      try {
        containerRef.current.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer cannot be captured
      }
    }
    const boardPt = clientToBoard(e.clientX, e.clientY);
    const p = parts[id];
    draggingPartRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: p.x - boardPt.x,
      offsetY: p.y - boardPt.y,
    };
    setDraggingId(id);
  };

  const handleBoardPointerDown = (e: React.PointerEvent) => {
    activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeTouchesRef.current.size === 2) {
      const pts = Array.from(activeTouchesRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(10, dist), zoom };
      panningRef.current = null;
      return;
    }
    if (draggingPartRef.current) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    panningRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    if (activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activeTouchesRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activeTouchesRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextZoom = Math.min(
        1.65,
        Math.max(0.36, pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist)),
      );
      setZoom(nextZoom);
      return;
    }

    const drag = draggingPartRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const boardPt = clientToBoard(e.clientX, e.clientY);
      const nx = Math.min(BOARD_W - 36, Math.max(36, boardPt.x + drag.offsetX));
      const ny = Math.min(BOARD_H - 36, Math.max(36, boardPt.y + drag.offsetY));
      const matchList = getMatchingTargets(drag.id);
      let closest: PartId | null = null;
      let bestDist = SNAP_RADIUS;
      for (const t of matchList) {
        const d = Math.hypot(nx - t.x, ny - t.y);
        if (d < bestDist) {
          bestDist = d;
          closest = t.targetId;
        }
      }
      setNearTargetId(closest);
      setParts((prev) => ({
        ...prev,
        [drag.id]: {
          ...prev[drag.id],
          x: nx,
          y: ny,
          rot: closest ? 0 : prev[drag.id].rot * 0.85,
        },
      }));
      return;
    }

    const panDrag = panningRef.current;
    if (panDrag && panDrag.pointerId === e.pointerId) {
      const dx = e.clientX - panDrag.startX;
      const dy = e.clientY - panDrag.startY;
      const maxPanX = Math.max(80, Math.round(BOARD_W * zoom * 0.45));
      const maxPanY = Math.max(60, Math.round(BOARD_H * zoom * 0.45));
      setPan({
        x: Math.min(maxPanX, Math.max(-maxPanX, panDrag.origPanX + dx)),
        y: Math.min(maxPanY, Math.max(-maxPanY, panDrag.origPanY + dy)),
      });
    }
  };

  const handleBoardPointerUp = (e: React.PointerEvent) => {
    activeTouchesRef.current.delete(e.pointerId);
    if (activeTouchesRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    const drag = draggingPartRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const p = parts[drag.id];
      const matchList = getMatchingTargets(drag.id);
      let snappedTarget: PartId | null = null;
      let bestDist = SNAP_RADIUS;
      for (const t of matchList) {
        const d = Math.hypot(p.x - t.x, p.y - t.y);
        if (d < bestDist) {
          bestDist = d;
          snappedTarget = t.targetId;
        }
      }
      if (snappedTarget) {
        const next: Record<PartId, ScatteredPart> = { ...parts };
        if (snappedTarget === drag.id) {
          next[drag.id] = { ...parts[drag.id], attached: true };
        } else {
          next[snappedTarget] = { ...parts[snappedTarget], attached: true };
          next[drag.id] = {
            ...parts[snappedTarget],
            id: drag.id,
            attached: false,
          };
        }
        setParts(next);

        // Instant synchronous exit straight back to controls the moment 4/4 completes!
        if (
          stage === 'battery' &&
          next.bat1.attached &&
          next.bat2.attached &&
          !repairedFiredRef.current
        ) {
          repairedFiredRef.current = true;
          onRepairedRef.current();
        }
      }
      draggingPartRef.current = null;
      setDraggingId(null);
      setNearTargetId(null);
    }

    if (panningRef.current?.pointerId === e.pointerId) {
      panningRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    setZoom((z) => Math.min(1.65, Math.max(0.36, Number((z + delta).toFixed(2)))));
  };

  const activeLooseParts: ScatteredPart[] =
    stage === 'wheels'
      ? [parts.wheelL, parts.wheelR].filter((p) => !p.attached)
      : [parts.bat1, parts.bat2].filter((p) => !p.attached);

  const attachedCount =
    (parts.wheelL.attached ? 1 : 0) +
    (parts.wheelR.attached ? 1 : 0) +
    (parts.bat1.attached ? 1 : 0) +
    (parts.bat2.attached ? 1 : 0);

  const isShortScreen = vp.h <= 390;
  const isNarrowScreen = vp.w < 420;

  return (
    <div
      className="fixed z-50 flex flex-col overflow-hidden overscroll-none bg-slate-950/95 backdrop-blur-md text-white select-none touch-none"
      style={{
        top: `${vp.top}px`,
        left: `${vp.left}px`,
        width: `${vp.w}px`,
        height: `${vp.h}px`,
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
      }}
    >
      {/* Top Status Bar */}
      <div
        className={`shrink-0 flex items-center justify-between gap-2 bg-slate-900/90 border-b border-amber-500/30 ${
          isShortScreen ? 'px-2.5 py-1' : 'px-3 py-2'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center justify-center rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 shrink-0 ${
              isShortScreen ? 'w-6 h-6' : 'w-7 h-7'
            }`}
          >
            <Wrench className={isShortScreen ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] sm:text-sm font-black tracking-wide uppercase text-amber-300 truncate">
                {stage === 'wheels'
                  ? isNarrowScreen
                    ? '1/2 · ATTACH WHEELS'
                    : 'STEP 1/2 · ATTACH BOTH WHEELS (3D TOP VIEW)'
                  : isNarrowScreen
                    ? '2/2 · INSERT BATTERIES'
                    : 'STEP 2/2 · INSERT BOTH 18650 BATTERIES (3D BOTTOM VIEW)'}
              </span>
              {playerLabel && (
                <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-slate-300">
                  {playerLabel}
                </span>
              )}
            </div>
            {!isShortScreen && (
              <p className="text-[10px] sm:text-xs text-slate-300/90 truncate">
                Drag each part onto its glowing guide (pinch or use − / + to zoom).
              </p>
            )}
          </div>
        </div>

        {/* Zoom & Fit Controls */}
        <div className="flex items-center gap-1 shrink-0 sm:gap-1.5">
          <span className="px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-md bg-slate-800 border border-white/10 font-mono text-[11px] sm:text-xs font-bold text-emerald-300">
            {attachedCount}/4
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.36, Number((z - 0.14).toFixed(2))))}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-white"
            title="Zoom Out"
          >
            <Minus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <span className="hidden sm:inline-block w-11 text-center font-mono text-xs text-slate-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.65, Number((z + 0.14).toFixed(2))))}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-white"
            title="Zoom In"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(computeFitZoom());
              setPan({ x: 0, y: 0 });
            }}
            className="h-7 sm:h-8 px-1.5 sm:px-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center gap-1 text-[11px] font-semibold text-sky-300"
            title="Fit Workbench"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Fit All</span>
          </button>
        </div>
      </div>

      {/* Interactive Zoomable / Pannable Workbench */}
      <div
        ref={containerRef}
        onPointerDown={handleBoardPointerDown}
        onPointerMove={handleBoardPointerMove}
        onPointerUp={handleBoardPointerUp}
        onPointerCancel={handleBoardPointerUp}
        onWheel={handleWheel}
        className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(148,163,184,0.16) 1px, transparent 0)',
          backgroundSize: '28px 28px',
        }}
      >
        <div
          className="absolute left-1/2 top-1/2 origin-center"
          style={{
            width: BOARD_W,
            height: BOARD_H,
            transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px)) scale(${zoom})`,
          }}
        >
          {/* Workbench boundary frame */}
          <div className="absolute inset-3 rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/35 pointer-events-none" />

          {/* Real 3D E-SoccerBot Model with exact 3D->2D projected snap guides */}
          <div
            className="absolute pointer-events-none"
            style={{
              left: CAR_BOX_LEFT,
              top: CAR_BOX_TOP,
              width: CAR_BOX_W,
              height: CAR_BOX_H,
            }}
          >
            <RepairRobot3DCanvas
              stage={stage}
              bodyHex={bodyHex}
              armHex={armHex}
              wheelL={parts.wheelL.attached}
              wheelR={parts.wheelR.attached}
              bat1={parts.bat1.attached}
              bat2={parts.bat2.attached}
              onTargetsMeasured={setTargets}
            />
          </div>

          {/* Pixel-Accurate Glowing Snap Guides Projected Directly From 3D Meshes */}
          {stage === 'wheels' && !parts.wheelL.attached && (
            <div
              data-guide="wheelL"
              className={`pointer-events-none absolute flex items-center justify-center rounded-lg border-2 border-dashed font-mono text-[9px] font-extrabold transition-colors ${
                nearTargetId === 'wheelL'
                  ? 'border-sky-300 bg-sky-400/35 text-white'
                  : 'border-sky-400/85 bg-sky-500/15 text-sky-200'
              }`}
              style={{
                left: targets.wheelL.x - targets.wheelL.w / 2,
                top: targets.wheelL.y - targets.wheelL.h / 2,
                width: targets.wheelL.w,
                height: targets.wheelL.h,
              }}
            >
              WHEEL
            </div>
          )}
          {stage === 'wheels' && !parts.wheelR.attached && (
            <div
              data-guide="wheelR"
              className={`pointer-events-none absolute flex items-center justify-center rounded-lg border-2 border-dashed font-mono text-[9px] font-extrabold transition-colors ${
                nearTargetId === 'wheelR'
                  ? 'border-sky-300 bg-sky-400/35 text-white'
                  : 'border-sky-400/85 bg-sky-500/15 text-sky-200'
              }`}
              style={{
                left: targets.wheelR.x - targets.wheelR.w / 2,
                top: targets.wheelR.y - targets.wheelR.h / 2,
                width: targets.wheelR.w,
                height: targets.wheelR.h,
              }}
            >
              WHEEL
            </div>
          )}
          {stage === 'battery' && !parts.bat1.attached && (
            <div
              data-guide="bat1"
              className={`pointer-events-none absolute flex items-center justify-center rounded-md border-2 border-dashed font-mono text-[8.5px] font-extrabold transition-colors ${
                nearTargetId === 'bat1'
                  ? 'border-blue-300 bg-blue-400/40 text-white'
                  : 'border-blue-400/90 bg-blue-500/20 text-blue-100'
              }`}
              style={{
                left: targets.bat1.x - targets.bat1.w / 2,
                top: targets.bat1.y - targets.bat1.h / 2,
                width: targets.bat1.w,
                height: targets.bat1.h,
              }}
            >
              18650
            </div>
          )}
          {stage === 'battery' && !parts.bat2.attached && (
            <div
              data-guide="bat2"
              className={`pointer-events-none absolute flex items-center justify-center rounded-md border-2 border-dashed font-mono text-[8.5px] font-extrabold transition-colors ${
                nearTargetId === 'bat2'
                  ? 'border-blue-300 bg-blue-400/40 text-white'
                  : 'border-blue-400/90 bg-blue-500/20 text-blue-100'
              }`}
              style={{
                left: targets.bat2.x - targets.bat2.w / 2,
                top: targets.bat2.y - targets.bat2.h / 2,
                width: targets.bat2.w,
                height: targets.bat2.h,
              }}
            >
              18650
            </div>
          )}

          {/* Scattered Loose Parts for the current stage */}
          {activeLooseParts.map((part) => {
            const isDragging = draggingId === part.id;
            return (
              <div
                key={part.id}
                data-part={part.id}
                onPointerDown={(e) => handlePartPointerDown(e, part.id)}
                className={`absolute -m-3 p-3 box-content flex flex-col items-center justify-center cursor-grab active:cursor-grabbing transition-shadow ${
                  isDragging ? 'z-30 scale-110' : 'z-20 hover:scale-105'
                }`}
                style={{
                  left: part.x - 48,
                  top: part.y - 28,
                  width: 96,
                  height: 56,
                  transform: `rotate(${part.rot}deg)`,
                }}
              >
                <LoosePartVisual id={part.id} />
                <span className="mt-0.5 px-1.5 py-0.5 rounded bg-slate-950/90 border border-sky-400/40 text-[8.5px] font-mono font-bold text-sky-200 pointer-events-none">
                  {part.id === 'wheelL' || part.id === 'wheelR' ? 'DRAG WHEEL' : 'DRAG 18650'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Ally-only bottom-right 3D Repair PiP Camera (visible ONLY to teammates, disappears once fixed) */
export function AllyRepairPipCamera({
  allies,
}: {
  allies: Array<{
    id: string;
    label: string;
    bodyColor: RobotColor;
    armColor: RobotColor;
    progress?: RepairProgress;
  }>;
}) {
  if (allies.length === 0) return null;
  const primary = allies[0];
  const prog: RepairProgress = primary.progress ?? {
    stage: 'wheels',
    wheelL: false,
    wheelR: false,
    bat1: false,
    bat2: false,
  };
  const doneCount =
    (prog.wheelL ? 1 : 0) + (prog.wheelR ? 1 : 0) + (prog.bat1 ? 1 : 0) + (prog.bat2 ? 1 : 0);

  return (
    <div className="pointer-events-none fixed bottom-14 right-3 z-30 w-[204px] sm:w-[232px] rounded-xl bg-slate-950/92 border border-amber-400/45 shadow-2xl backdrop-blur-md overflow-hidden">
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-amber-500/15 border-b border-amber-400/25">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
          <span className="text-[10px] font-black tracking-wider uppercase text-amber-200 truncate">
            ALLY REPAIR · {primary.label}
          </span>
        </div>
        <span className="font-mono text-[10px] font-bold text-emerald-300 shrink-0">
          {doneCount}/4
        </span>
      </div>

      <div className="relative h-[116px] sm:h-[130px] bg-slate-900/80">
        <RepairRobot3DCanvas
          stage={prog.stage}
          bodyHex={resolveRobotHex(primary.bodyColor)}
          armHex={resolveRobotHex(primary.armColor)}
          wheelL={prog.wheelL}
          wheelR={prog.wheelR}
          bat1={prog.bat1}
          bat2={prog.bat2}
          compact
        />
        <span className="absolute bottom-1.5 left-2 px-1.5 py-0.5 rounded bg-slate-950/85 text-[9px] font-mono text-slate-300">
          {prog.stage === 'wheels' ? '3D TOP · WHEELS' : '3D BOTTOM · 18650'}
        </span>
        {allies.length > 1 && (
          <span className="absolute bottom-1.5 right-2 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-mono text-amber-200">
            +{allies.length - 1} ally
          </span>
        )}
      </div>
    </div>
  );
}
