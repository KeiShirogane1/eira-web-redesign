import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { Check, Minus, Plus, RotateCcw, Wrench } from 'lucide-react';
import { resolveRobotHex, type RepairProgress, type RobotColor } from './types';

// Workbench virtual coordinate space (bigger than a phone viewport so zoom/pan matters)
const BOARD_W = 920;
const BOARD_H = 600;
const CAR_CX = BOARD_W / 2;
const CAR_CY = BOARD_H / 2;

// Target snap coordinates in workbench space (aligned to the 3D car's wheels & 18650 bays)
const TARGET_WHEEL_L = { x: CAR_CX - 54, y: CAR_CY - 82 };
const TARGET_WHEEL_R = { x: CAR_CX - 54, y: CAR_CY + 82 };
const TARGET_BAT_1 = { x: CAR_CX - 22, y: CAR_CY - 16 };
const TARGET_BAT_2 = { x: CAR_CX - 22, y: CAR_CY + 16 };

const SNAP_RADIUS = 66;

type PartId = 'wheelL' | 'wheelR' | 'bat1' | 'bat2';

interface ScatteredPart {
  id: PartId;
  x: number;
  y: number;
  rot: number;
  attached: boolean;
}

// Module-level cached GLB promise so opening Repair Puzzle / Ally PiP Camera is instant
let cachedRobotGlbPromise: Promise<THREE.Group | null> | null = null;

function loadCachedSoccerBotGlb(): Promise<THREE.Group | null> {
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
  const corners = [
    { x: randomInRange(85, 215), y: randomInRange(85, 190) },
    { x: randomInRange(705, 835), y: randomInRange(85, 190) },
    { x: randomInRange(85, 215), y: randomInRange(415, 515) },
    { x: randomInRange(705, 835), y: randomInRange(415, 515) },
  ];
  for (let i = corners.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [corners[i], corners[j]] = [corners[j], corners[i]];
  }
  return {
    wheelL: { id: 'wheelL', x: corners[0].x, y: corners[0].y, rot: randomInRange(-45, 45), attached: false },
    wheelR: { id: 'wheelR', x: corners[1].x, y: corners[1].y, rot: randomInRange(-45, 45), attached: false },
    bat1: { id: 'bat1', x: corners[2].x, y: corners[2].y, rot: randomInRange(-35, 35), attached: false },
    bat2: { id: 'bat2', x: corners[3].x, y: corners[3].y, rot: randomInRange(-35, 35), attached: false },
  };
}

/**
 * Real 3D E-SoccerBot viewer (Three.js + e-soccerbot-v1.glb) with:
 * - Exact player bodyColor & armColor tinting
 * - Live visibility for Wheel_L, Wheel_R, and individual 3D 18650 cells
 * - Smooth real 3D 180° flip between Top View (wheels) and Bottom View (batteries)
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
}: {
  stage: 'wheels' | 'battery';
  bodyHex: string;
  armHex: string;
  wheelL: boolean;
  wheelR: boolean;
  bat1: boolean;
  bat2: boolean;
  compact?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ stage, bodyHex, armHex, wheelL, wheelR, bat1, bat2 });
  stateRef.current = { stage, bodyHex, armHex, wheelL, wheelR, bat1, bat2 };

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1.5, 0.05, 10);
    // Slight angled top-down studio camera so the 3D depth & 180° flip read clearly
    camera.position.set(0.0, 0.44, 0.045);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1.5 : 2));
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

    // Inner orientation group: aligns GLB (+Y up, -Z forward in glTF -> face +X right on screen)
    const modelWrap = new THREE.Group();
    flipPivot.add(modelWrap);

    const wheelLObjs: THREE.Object3D[] = [];
    const wheelRObjs: THREE.Object3D[] = [];
    const bodyMats: THREE.MeshStandardMaterial[] = [];
    const armMats: THREE.MeshStandardMaterial[] = [];

    // Two individual 3D glossy cobalt-blue 18650 cells placed in the exact underside holder bays
    const cellGeo = new THREE.CylinderGeometry(0.0088, 0.0088, 0.062, 22);
    cellGeo.rotateZ(Math.PI / 2); // align along X (car length axis after wrap rotation)
    const cellMat = new THREE.MeshStandardMaterial({
      color: 0x1f6feb,
      metalness: 0.12,
      roughness: 0.22,
    });
    const capGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 0.0025, 14);
    capGeo.rotateZ(Math.PI / 2);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4f0,
      metalness: 0.85,
      roughness: 0.22,
    });

    const makeCellGroup = (zOffset: number, capSign: number) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(cellGeo, cellMat);
      g.add(body);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.x = capSign * 0.032;
      g.add(cap);
      g.position.set(-0.017, -0.0185, zOffset);
      return g;
    };

    const cell1Mesh = makeCellGroup(-0.0098, 1);
    const cell2Mesh = makeCellGroup(0.0098, -1);
    flipPivot.add(cell1Mesh);
    flipPivot.add(cell2Mesh);

    const applyColors = (bHex: string, aHex: string) => {
      for (const m of bodyMats) m.color.set(bHex);
      for (const m of armMats) m.color.set(aHex);
    };

    void loadCachedSoccerBotGlb().then((source) => {
      if (disposed || !source) return;
      const clone = source.clone(true);

      // Rotate so robot faces +X (Right on screen, matching Blender Top & Bottom screenshots)
      // In Blender e-soccerbot-v1.blend, front scoop is along +Y -> in glTF export (Y-up), +Y becomes -Z
      clone.rotation.y = Math.PI / 2;
      clone.updateMatrixWorld(true);

      // Center bounding box cleanly at (0,0,0) inside flipPivot
      const box = new THREE.Box3().setFromObject(clone);
      const center = box.getCenter(new THREE.Vector3());
      clone.position.sub(center);

      // Position individual 3D 18650 cells right inside the centered battery holder bays
      const holderObj = clone.getObjectByName('Battery_Pack_18650');
      if (holderObj) {
        clone.updateMatrixWorld(true);
        const hBox = new THREE.Box3().setFromObject(holderObj);
        const hCenter = hBox.getCenter(new THREE.Vector3());
        // Center of battery bays is slightly forward of rear cap (+X in screen space)
        cell1Mesh.position.set(hCenter.x + 0.012, hBox.min.y + 0.0095, hCenter.z - 0.0097);
        cell2Mesh.position.set(hCenter.x + 0.012, hBox.min.y + 0.0095, hCenter.z + 0.0097);
      }

      clone.traverse((node) => {
        if (/^Wheel_L/i.test(node.name)) wheelLObjs.push(node);
        if (/^Wheel_R/i.test(node.name)) wheelRObjs.push(node);

        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const clonedMats = mats.map((rawMat) => {
            const mat = (rawMat as THREE.MeshStandardMaterial).clone();
            const matName = (mat.name || '').toLowerCase();

            // Hide built-in blue 18650 cells primitive so our 2 individual cells snap in 1 by 1!
            if (matName.includes('18650_cell_blue')) {
              mesh.visible = false;
            }

            // Detect arm/scoop vs chassis PLA materials for exact player color tinting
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
    });

    const syncResize = () => {
      if (!container || disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    syncResize();
    const ro = new ResizeObserver(syncResize);
    ro.observe(container);

    let currentFlip = stateRef.current.stage === 'battery' ? Math.PI : 0;
    let lastBody = stateRef.current.bodyHex;
    let lastArm = stateRef.current.armHex;
    let prevTime = performance.now();

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const s = stateRef.current;
      if (s.bodyHex !== lastBody || s.armHex !== lastArm) {
        lastBody = s.bodyHex;
        lastArm = s.armHex;
        applyColors(s.bodyHex, s.armHex);
      }

      // Smooth real 3D 180° flip between Top View (0) and Bottom View (Math.PI)
      const targetFlip = s.stage === 'battery' ? Math.PI : 0;
      const alpha = 1 - Math.exp(-8.5 * dt);
      currentFlip += (targetFlip - currentFlip) * alpha;
      if (Math.abs(targetFlip - currentFlip) < 0.002) {
        currentFlip = targetFlip;
      }
      flipPivot.rotation.x = currentFlip;

      // Subtle alive float during the flip so it feels physical and 3D
      const midFlipLift = Math.sin(currentFlip) * 0.035;
      flipPivot.position.y = midFlipLift;

      // Live visibility of wheels & individual 18650 batteries
      for (const obj of wheelLObjs) obj.visible = s.wheelL;
      for (const obj of wheelRObjs) obj.visible = s.wheelR;
      cell1Mesh.visible = s.bat1;
      cell2Mesh.visible = s.bat2;

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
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
      <svg viewBox="-50 -24 100 48" className="w-[92px] h-[44px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)] pointer-events-none">
        <rect x="-44" y="-18" width="88" height="36" rx="7" fill="#181C24" stroke="#38BDF8" strokeWidth="2.2" />
        {[-32, -20, -8, 4, 16, 28].map((tx) => (
          <line key={tx} x1={tx} y1="-16" x2={tx + 5} y2="16" stroke="#475569" strokeWidth="3.5" />
        ))}
        <circle cx="0" cy="0" r="6" fill="#EAB308" stroke="#FDE047" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="-50 -18 100 36" className="w-[92px] h-[34px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)] pointer-events-none">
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
  const [stage, setStage] = useState<'wheels' | 'battery'>('wheels');
  const [completed, setCompleted] = useState(false);

  // Zoom & Pan state (starts slightly zoomed in so players zoom out or pan to find scattered parts)
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingPartRef = useRef<{
    id: PartId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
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

  // Emit progress updates whenever parts or stage change
  useEffect(() => {
    onProgressRef.current?.({
      stage,
      wheelL: parts.wheelL.attached,
      wheelR: parts.wheelR.attached,
      bat1: parts.bat1.attached,
      bat2: parts.bat2.attached,
    });
  }, [stage, parts.wheelL.attached, parts.wheelR.attached, parts.bat1.attached, parts.bat2.attached]);

  // Cleanly flip to Stage 2 (real 3D 180° flip to Bottom View!) once both wheels are attached
  useEffect(() => {
    if (stage === 'wheels' && parts.wheelL.attached && parts.wheelR.attached) {
      const t = window.setTimeout(() => {
        setStage('battery');
        setPan({ x: 0, y: 0 });
      }, 220);
      return () => window.clearTimeout(t);
    }
  }, [stage, parts.wheelL.attached, parts.wheelR.attached]);

  // Complete repair automatically when both batteries are attached
  useEffect(() => {
    if (stage === 'battery' && parts.bat1.attached && parts.bat2.attached && !completed) {
      setCompleted(true);
      const t = window.setTimeout(() => {
        onRepairedRef.current();
      }, 420);
      return () => window.clearTimeout(t);
    }
  }, [stage, parts.bat1.attached, parts.bat2.attached, completed]);

  const getMatchingTargets = useCallback(
    (id: PartId): Array<{ targetId: PartId; x: number; y: number }> => {
      if (id === 'wheelL' || id === 'wheelR') {
        const list: Array<{ targetId: PartId; x: number; y: number }> = [];
        if (!parts.wheelL.attached) list.push({ targetId: 'wheelL', ...TARGET_WHEEL_L });
        if (!parts.wheelR.attached) list.push({ targetId: 'wheelR', ...TARGET_WHEEL_R });
        return list;
      }
      const list: Array<{ targetId: PartId; x: number; y: number }> = [];
      if (!parts.bat1.attached) list.push({ targetId: 'bat1', ...TARGET_BAT_1 });
      if (!parts.bat2.attached) list.push({ targetId: 'bat2', ...TARGET_BAT_2 });
      return list;
    },
    [parts.bat1.attached, parts.bat2.attached, parts.wheelL.attached, parts.wheelR.attached],
  );

  const handlePartPointerDown = (e: React.PointerEvent, id: PartId) => {
    if (completed) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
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
      const nextZoom = Math.min(1.65, Math.max(0.45, pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist)));
      setZoom(nextZoom);
      return;
    }

    const drag = draggingPartRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const boardPt = clientToBoard(e.clientX, e.clientY);
      const nx = Math.min(BOARD_W - 40, Math.max(40, boardPt.x + drag.offsetX));
      const ny = Math.min(BOARD_H - 40, Math.max(40, boardPt.y + drag.offsetY));
      const targets = getMatchingTargets(drag.id);
      let closest: PartId | null = null;
      let bestDist = SNAP_RADIUS;
      for (const t of targets) {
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
      setPan({
        x: Math.min(340, Math.max(-340, panDrag.origPanX + dx)),
        y: Math.min(240, Math.max(-240, panDrag.origPanY + dy)),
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
      const targets = getMatchingTargets(drag.id);
      let snappedTarget: PartId | null = null;
      let bestDist = SNAP_RADIUS;
      for (const t of targets) {
        const d = Math.hypot(p.x - t.x, p.y - t.y);
        if (d < bestDist) {
          bestDist = d;
          snappedTarget = t.targetId;
        }
      }
      if (snappedTarget) {
        setParts((prev) => {
          const next = { ...prev };
          if (snappedTarget === drag.id) {
            next[drag.id] = { ...prev[drag.id], attached: true };
          } else {
            next[snappedTarget] = { ...prev[snappedTarget], attached: true };
            next[drag.id] = {
              ...prev[snappedTarget],
              id: drag.id,
              attached: false,
            };
          }
          return next;
        });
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
    setZoom((z) => Math.min(1.65, Math.max(0.45, Number((z + delta).toFixed(2)))));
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

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 backdrop-blur-md text-white select-none touch-none">
      {/* Top Status Bar */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 bg-slate-900/90 border-b border-amber-500/30">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 shrink-0">
            <Wrench className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-black tracking-wide uppercase text-amber-300 truncate">
                {completed
                  ? 'ROBOT REPAIRED!'
                  : stage === 'wheels'
                  ? 'STEP 1/2 · REATTACH BOTH WHEELS (3D TOP VIEW)'
                  : 'STEP 2/2 · INSERT BOTH 18650 BATTERIES (3D BOTTOM VIEW)'}
              </span>
              {playerLabel && (
                <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-slate-300">
                  {playerLabel}
                </span>
              )}
            </div>
            <p className="text-[10px] sm:text-xs text-slate-300/90 truncate">
              {completed
                ? 'Returning to live driving controls...'
                : 'Zoom out or drag the workbench to find scattered parts, then drag them onto the glowing guides.'}
            </p>
          </div>
        </div>

        {/* Zoom & Fit Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="px-2 py-1 rounded-md bg-slate-800 border border-white/10 font-mono text-xs font-bold text-emerald-300">
            {attachedCount}/4
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.18).toFixed(2))))}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-white"
            title="Zoom Out (find scattered parts)"
          >
            <Minus className="w-4 h-4" />
          </button>
          <span className="hidden sm:inline-block w-11 text-center font-mono text-xs text-slate-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.65, Number((z + 0.18).toFixed(2))))}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-white"
            title="Zoom In"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(0.62);
              setPan({ x: 0, y: 0 });
            }}
            className="h-8 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center gap-1 text-[11px] font-semibold text-sky-300"
            title="Fit Whole Workbench"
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
          <div className="absolute inset-4 rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/35 pointer-events-none" />

          {/* Real 3D E-SoccerBot Model with live 180° flip */}
          <div
            className="absolute pointer-events-none"
            style={{
              left: CAR_CX - 210,
              top: CAR_CY - 140,
              width: 420,
              height: 280,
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
            />
          </div>

          {/* Glowing Snap Guide Outlines over the 3D Car */}
          {stage === 'wheels' && !parts.wheelL.attached && (
            <div
              className={`pointer-events-none absolute flex items-center justify-center rounded-lg border-2 border-dashed font-mono text-[10px] font-extrabold transition-colors ${
                nearTargetId === 'wheelL'
                  ? 'border-sky-300 bg-sky-400/30 text-white'
                  : 'border-sky-400/80 bg-sky-500/12 text-sky-200'
              }`}
              style={{
                left: TARGET_WHEEL_L.x - 46,
                top: TARGET_WHEEL_L.y - 18,
                width: 92,
                height: 36,
              }}
            >
              LEFT WHEEL
            </div>
          )}
          {stage === 'wheels' && !parts.wheelR.attached && (
            <div
              className={`pointer-events-none absolute flex items-center justify-center rounded-lg border-2 border-dashed font-mono text-[10px] font-extrabold transition-colors ${
                nearTargetId === 'wheelR'
                  ? 'border-sky-300 bg-sky-400/30 text-white'
                  : 'border-sky-400/80 bg-sky-500/12 text-sky-200'
              }`}
              style={{
                left: TARGET_WHEEL_R.x - 46,
                top: TARGET_WHEEL_R.y - 18,
                width: 92,
                height: 36,
              }}
            >
              RIGHT WHEEL
            </div>
          )}
          {stage === 'battery' && !parts.bat1.attached && (
            <div
              className={`pointer-events-none absolute flex items-center justify-center rounded-md border-2 border-dashed font-mono text-[9px] font-extrabold transition-colors ${
                nearTargetId === 'bat1'
                  ? 'border-blue-300 bg-blue-400/35 text-white'
                  : 'border-blue-400/85 bg-blue-500/15 text-blue-100'
              }`}
              style={{
                left: TARGET_BAT_1.x - 44,
                top: TARGET_BAT_1.y - 13,
                width: 88,
                height: 26,
              }}
            >
              18650 CELL A
            </div>
          )}
          {stage === 'battery' && !parts.bat2.attached && (
            <div
              className={`pointer-events-none absolute flex items-center justify-center rounded-md border-2 border-dashed font-mono text-[9px] font-extrabold transition-colors ${
                nearTargetId === 'bat2'
                  ? 'border-blue-300 bg-blue-400/35 text-white'
                  : 'border-blue-400/85 bg-blue-500/15 text-blue-100'
              }`}
              style={{
                left: TARGET_BAT_2.x - 44,
                top: TARGET_BAT_2.y - 13,
                width: 88,
                height: 26,
              }}
            >
              18650 CELL B
            </div>
          )}

          {/* Scattered Loose Parts for the current stage */}
          {activeLooseParts.map((part) => {
            const isDragging = draggingId === part.id;
            return (
              <div
                key={part.id}
                onPointerDown={(e) => handlePartPointerDown(e, part.id)}
                className={`absolute flex flex-col items-center justify-center cursor-grab active:cursor-grabbing transition-shadow ${
                  isDragging ? 'z-30 scale-110' : 'z-20 hover:scale-105'
                }`}
                style={{
                  left: part.x - 52,
                  top: part.y - 32,
                  width: 104,
                  height: 64,
                  transform: `rotate(${part.rot}deg)`,
                }}
              >
                <LoosePartVisual id={part.id} />
                <span className="mt-0.5 px-1.5 py-0.5 rounded bg-slate-950/90 border border-sky-400/40 text-[9px] font-mono font-bold text-sky-200 pointer-events-none">
                  {part.id === 'wheelL' || part.id === 'wheelR' ? 'DRAG WHEEL' : 'DRAG 18650'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Completion Flash */}
        {completed && (
          <div className="absolute inset-0 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs pointer-events-none">
            <div className="flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-emerald-600/95 border border-emerald-300/60 shadow-2xl">
              <Check className="w-6 h-6 text-white" />
              <span className="text-base font-black tracking-wide uppercase">Repaired! Back to Driving</span>
            </div>
          </div>
        )}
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
