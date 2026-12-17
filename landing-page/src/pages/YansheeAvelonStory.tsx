import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight, ChevronLeft, ChevronRight, MapPin, X } from 'lucide-react';
import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface YansheeAvelonStoryProps {
  darkMode?: boolean;
  onToggleDark?: () => void;
  onEnterAcademy?: () => void;
}

interface FleetModelSpec {
  id: string;
  name: string;
  tag: string;
  summary: string;
  glb: string | null; // null = Yanshee primary model
  specs: { label: string; value: string }[];
}

const SHOWCASE_MODELS: FleetModelSpec[] = [
  {
    id: 'yanshee',
    name: 'Yanshee Humanoid',
    tag: '17-DOF Humanoid',
    summary: 'Programmable open-source humanoid built for Python, ROS, and real-time computer vision labs.',
    glb: null,
    specs: [
      { label: 'Degrees of Freedom', value: '17 Smart Digital Servos' },
      { label: 'Onboard Compute', value: 'Raspberry Pi + STM32 Co-Processor' },
      { label: 'Programming Stack', value: 'Python, C/C++, ROS & Blockly' },
      { label: 'Sensors & Vision', value: 'HD Camera, 9-Axis IMU, Mic Array' },
      { label: 'Accreditation', value: 'CompTIA Authorized · PRC ECE-2022-014' },
    ],
  },
  {
    id: 'linebot',
    name: 'E-LineBot V1',
    tag: 'High-Speed Line Follower',
    summary: '15-channel curved-arc IR array with CD74HC4067 mux, dual micro gearmotors, and 2S stacked LiPo.',
    glb: 'robots/e-linebot-v1.glb',
    specs: [
      { label: 'Sensor Array', value: '15-Ch Curved IR + CD74HC4067 Mux' },
      { label: 'Drive System', value: 'Dual High-RPM Micro Gearmotors' },
      { label: 'Power Pack', value: '2S Stacked Rechargeable LiPo' },
      { label: 'Competition Track', value: 'Robolutions & CRABS Line Tracing' },
      { label: 'Chassis', value: 'Matte-Black Horseshoe Wishbone Frame' },
    ],
  },
  {
    id: 'soccerbot',
    name: 'E-SoccerBot V1',
    tag: 'Autonomous Soccer',
    summary: 'Dual TT gearmotor drivetrain with front kicker scoop, custom controller shield, and 2x 18650 power.',
    glb: 'robots/e-soccerbot-v1.glb',
    specs: [
      { label: 'Drivetrain', value: 'Dual High-Torque TT Gearmotors' },
      { label: 'Front Actuator', value: 'Reinforced Ball-Control Kicker Scoop' },
      { label: 'Power Supply', value: 'Dual 18650 Li-Ion Battery Pack' },
      { label: 'Control Mode', value: 'Autonomous & Wireless Arena Control' },
      { label: 'Competition Track', value: 'eROBOLUTION Robot Soccer Arena' },
    ],
  },
  {
    id: 'megasumo',
    name: 'E-MEGA SUMO V1',
    tag: 'Heavy Sumo Arena',
    summary: '4WD high-torque traction chassis with 3-facet Sharp IR opponent array and angled steel plow.',
    glb: 'robots/e-mega-sumo-v1.glb',
    specs: [
      { label: 'Drivetrain', value: '4WD High-Grip Heavy-Duty Wheels' },
      { label: 'Opponent Detection', value: '3-Facet Sharp IR Distance Array' },
      { label: 'Front Wedge', value: 'Low-Clearance Angled Steel Plow' },
      { label: 'Controller', value: 'Arduino Nano Custom Shield' },
      { label: 'Competition Track', value: 'National Autonomous Sumo Dojo' },
    ],
  },
  {
    id: 'mazebot',
    name: 'ERO-MAZEBOT V1',
    tag: 'Autonomous Maze',
    summary: '5-sensor Sharp IR wall-mapping suite paired with GY-521 MPU-6050 IMU for flood-fill navigation.',
    glb: 'robots/e-mazebot-v1.glb',
    specs: [
      { label: 'Wall Mapping', value: '5x Sharp IR Range Sensors' },
      { label: 'Heading IMU', value: 'GY-521 MPU-6050 6-Axis Gyro/Accel' },
      { label: 'Algorithm Support', value: 'Left/Right Hand & Flood-Fill Solver' },
      { label: 'Wheels', value: 'Precision 7-Hole Gripper Wheels' },
      { label: 'Competition Track', value: 'Autonomous Micromouse & Maze' },
    ],
  },
  {
    id: 'archery',
    name: 'E-Archery V1',
    tag: 'Autonomous Bow Launcher',
    summary: 'Recurve bow launcher with MG996R elevation servo, HC-SR04 ultrasonic targeting, and ESP32 + 2×18650 power.',
    glb: 'robots/e-archery-v1.glb',
    specs: [
      { label: 'Launcher System', value: 'Recurve Bow Launcher' },
      { label: 'Elevation Control', value: 'MG996R Elevation Servo' },
      { label: 'Range Targeting', value: 'HC-SR04 Ultrasonic Sensor' },
      { label: 'Compute & Power', value: 'ESP32 + 2×18650 Battery Pack' },
      { label: 'Competition Track', value: 'eROBOLUTION Autonomous Target Arena' },
    ],
  },
];

const FLEET_CAR_PATHS = [
  { id: 'linebot', path: 'robots/e-linebot-v1.glb', targetSize: 1.34, isWheeled: true },
  { id: 'soccerbot', path: 'robots/e-soccerbot-v1.glb', targetSize: 1.34, isWheeled: true },
  { id: 'megasumo', path: 'robots/e-mega-sumo-v1.glb', targetSize: 1.38, isWheeled: true },
  { id: 'mazebot', path: 'robots/e-mazebot-v1.glb', targetSize: 1.28, isWheeled: true },
  { id: 'archery', path: 'robots/e-archery-v1.glb', targetSize: 1.48, isWheeled: false },
] as const;

const PARADE_ORDER = [
  { id: 'linebot', label: 'E-LineBot V1' },
  { id: 'soccerbot', label: 'E-SoccerBot V1' },
  { id: 'megasumo', label: 'E-MEGA SUMO V1' },
  { id: 'mazebot', label: 'ERO-MAZEBOT V1' },
  { id: 'archery', label: 'E-Archery V1' },
] as const;

interface WheelSpinHandle {
  obj: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  radius: number;
}

function getLineTrackPoint(u: number): { x: number; z: number } {
  const t = clamp(u, 0, 1);
  return {
    x: lerp(0.05, 1.85, t),
    z: Math.sin(t * Math.PI * 2 - Math.PI * 0.5) * 0.68,
  };
}

function createLineFollowerTrackMesh(): THREE.Mesh {
  const segments = 64;
  const halfWidth = 0.034;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const p = getLineTrackPoint(u);
    const pPrev = getLineTrackPoint(Math.max(0, u - 0.005));
    const pNext = getLineTrackPoint(Math.min(1, u + 0.005));
    const tx = pNext.x - pPrev.x;
    const tz = pNext.z - pPrev.z;
    const len = Math.hypot(tx, tz) || 1;
    // Perpendicular on XZ plane
    const nx = -tz / len;
    const nz = tx / len;

    positions.push(p.x - nx * halfWidth, -1.429, p.z - nz * halfWidth);
    positions.push(p.x + nx * halfWidth, -1.429, p.z + nz * halfWidth);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    color: 0x18181b,
    transparent: true,
    opacity: 0.84,
    side: THREE.DoubleSide,
    depthWrite: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  return mesh;
}

const MANIFESTO_WORDS =
  'A real robotics academy, not a slide deck: from Yanshee humanoids to autonomous sumobots, every learner builds, programs, and certifies on live hardware across the Philippines.'.split(
    ' ',
  );

const IMPACT_STATS = [
  { value: '25+ Years', label: 'Philippine robotics & automation engineering' },
  { value: '56,000+', label: 'Learners trained across Luzon, Visayas & Mindanao' },
  { value: '61 Schools', label: 'Partner universities, colleges & STEM academies' },
  { value: 'CompTIA & PRC', label: 'Authorized Partner · PRC CPD ECE-2022-014' },
] as const;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// --- Exact original Yanshee procedural textures & mesh helpers from YansheeStoryTest.tsx ---

function createBrushedAluminumTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const shade = 110 + Math.floor(Math.sin(y * 1.9) * 14 + ((y * 37) % 20));
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 256, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function createSpeakerGrilleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#14161a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#040507';
    for (let y = 8; y < 256; y += 10) {
      for (let x = 8; x < 256; x += 10) {
        ctx.beginPath();
        ctx.arc(x, y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createYansheePinpointEyeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const grad = ctx.createRadialGradient(128, 128, 2, 128, 128, 120);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.16, 'rgba(232, 245, 255, 0.98)');
    grad.addColorStop(0.28, 'rgba(125, 185, 255, 0.82)');
    grad.addColorStop(0.46, 'rgba(59, 130, 246, 0.26)');
    grad.addColorStop(0.74, 'rgba(37, 99, 235, 0.04)');
    grad.addColorStop(1.0, 'rgba(37, 99, 235, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createYansheeChestCoreTexture(): THREE.CanvasTexture {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // Subtle outer royal-blue ambient halo
    const outerGlow = ctx.createRadialGradient(cx, cy, 175, cx, cy, 252);
    outerGlow.addColorStop(0, 'rgba(37, 99, 235, 0.65)');
    outerGlow.addColorStop(0.45, 'rgba(59, 130, 246, 0.24)');
    outerGlow.addColorStop(1, 'rgba(37, 99, 235, 0)');
    ctx.fillStyle = outerGlow;
    ctx.fillRect(0, 0, size, size);

    // Crisp bright white/ice-blue glowing inner disc
    const discGrad = ctx.createRadialGradient(cx, cy - 12, 16, cx, cy, 194);
    discGrad.addColorStop(0, '#ffffff');
    discGrad.addColorStop(0.62, '#eef6ff');
    discGrad.addColorStop(0.88, '#dbeafe');
    discGrad.addColorStop(1, '#bfdbfe');
    ctx.beginPath();
    ctx.arc(cx, cy, 192, 0, Math.PI * 2);
    ctx.fillStyle = discGrad;
    ctx.fill();

    // Distinct royal-blue outer ring
    ctx.beginPath();
    ctx.arc(cx, cy, 194, 0, Math.PI * 2);
    ctx.lineWidth = 20;
    ctx.strokeStyle = '#2563eb';
    ctx.stroke();

    // Inner bright sky-blue rim highlight
    ctx.beginPath();
    ctx.arc(cx, cy, 180, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(147, 197, 253, 0.85)';
    ctx.stroke();

    // Geometric Yanshee V + 3-dots emblem in crisp royal/sky blue
    ctx.save();
    ctx.strokeStyle = '#3b82f6';
    ctx.fillStyle = '#3b82f6';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(37, 99, 235, 0.45)';
    ctx.shadowBlur = 10;

    // Central V chevron
    ctx.beginPath();
    ctx.moveTo(cx - 72, cy - 22);
    ctx.lineTo(cx, cy + 52);
    ctx.lineTo(cx + 72, cy - 22);
    ctx.lineWidth = 26;
    ctx.stroke();

    // Top center dot
    ctx.beginPath();
    ctx.arc(cx, cy - 66, 22, 0, Math.PI * 2);
    ctx.fill();

    // Lower-left & lower-right dots
    ctx.beginPath();
    ctx.arc(cx - 64, cy + 56, 19, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx + 64, cy + 56, 19, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function stripBakedFloorMeshes(root: THREE.Object3D): void {
  const toRemove: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (/studio_floor|ground|floor|backdrop/i.test(obj.name)) {
      toRemove.push(obj);
      return;
    }
    if (obj instanceof THREE.Mesh && obj.geometry) {
      obj.geometry.computeBoundingBox();
      const gb = obj.geometry.boundingBox;
      if (gb) {
        const gs = new THREE.Vector3();
        gb.getSize(gs);
        const horiz = Math.max(gs.x, gs.z);
        if (horiz > 1.0 && gs.y < 0.008) {
          toRemove.push(obj);
        }
      }
    }
  });
  toRemove.forEach((f) => f.parent?.remove(f));
  root.updateMatrixWorld(true);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 118);
    grad.addColorStop(0, 'rgba(10, 10, 16, 0.34)');
    grad.addColorStop(0.45, 'rgba(10, 10, 16, 0.13)');
    grad.addColorStop(1, 'rgba(10, 10, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function splitChestMedallionTriangles(
  mesh: THREE.Mesh,
  origMat: THREE.MeshStandardMaterial,
  emblemMat: THREE.MeshStandardMaterial,
): boolean {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  const indexAttr = geo.getIndex();
  if (!pos || !indexAttr) return false;

  const isMedallionVert = (idx: number) => {
    const x = pos.getX(idx);
    const y = pos.getY(idx);
    const z = pos.getZ(idx);
    return z > 0.0582 && Math.abs(x) < 0.0165 && y > 0.327 && y < 0.361;
  };

  const rest: number[] = [];
  const emblem: number[] = [];
  for (let i = 0; i < indexAttr.count; i += 3) {
    const a = indexAttr.getX(i);
    const b = indexAttr.getX(i + 1);
    const c = indexAttr.getX(i + 2);
    if (isMedallionVert(a) && isMedallionVert(b) && isMedallionVert(c)) {
      emblem.push(a, b, c);
    } else {
      rest.push(a, b, c);
    }
  }
  if (emblem.length === 0) return false;
  geo.setIndex([...rest, ...emblem]);
  geo.clearGroups();
  geo.addGroup(0, rest.length, 0);
  geo.addGroup(rest.length, emblem.length, 1);
  mesh.material = [origMat, emblemMat];
  return true;
}

function stripArmElbowSidePlate(mesh: THREE.Mesh): void {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  const indexAttr = geo.getIndex();
  if (!pos || !indexAttr) return;

  const isSidePlateVert = (vi: number) => {
    const x = Math.abs(pos.getX(vi));
    const y = pos.getY(vi);
    const z = Math.abs(pos.getZ(vi));
    return x >= 0.1084 && x <= 0.1122 && y >= 0.2679 && y <= 0.2972 && z <= 0.0182;
  };

  const kept: number[] = [];
  for (let i = 0; i < indexAttr.count; i += 3) {
    const a = indexAttr.getX(i);
    const b = indexAttr.getX(i + 1);
    const c = indexAttr.getX(i + 2);
    if (isSidePlateVert(a) && isSidePlateVert(b) && isSidePlateVert(c)) continue;
    kept.push(a, b, c);
  }
  if (kept.length !== indexAttr.count) {
    geo.setIndex(kept);
  }
}

function stripTorsoGreyPin(mesh: THREE.Mesh): void {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  const indexAttr = geo.getIndex();
  if (!pos || !indexAttr) return;

  const isGreyPinVert = (vi: number) => {
    const x = pos.getX(vi);
    const y = pos.getY(vi);
    const z = pos.getZ(vi);
    return x >= -0.036 && x <= -0.032 && y >= 0.352 && y <= 0.356 && z >= 0.053;
  };

  const kept: number[] = [];
  for (let i = 0; i < indexAttr.count; i += 3) {
    const a = indexAttr.getX(i);
    const b = indexAttr.getX(i + 1);
    const c = indexAttr.getX(i + 2);
    if (isGreyPinVert(a) && isGreyPinVert(b) && isGreyPinVert(c)) continue;
    kept.push(a, b, c);
  }
  if (kept.length !== indexAttr.count) {
    geo.setIndex(kept);
  }
}

export function YansheeAvelonStory({ onEnterAcademy }: YansheeAvelonStoryProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const scrollPRef = useRef(0);
  const selectedModelIdxRef = useRef(0);
  const dragOrbitRef = useRef({ dragging: false, lastX: 0, yawOffset: 0, targetYawOffset: 0 });
  const pointerRef = useRef({ nx: 0, ny: 0, targetNx: 0, targetNy: 0 });

  const [scrollP, setScrollP] = useState(0);
  const [modelReady, setModelReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [selectedModelIdx, setSelectedModelIdx] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  selectedModelIdxRef.current = selectedModelIdx;

  const handleEnter = () => {
    if (onEnterAcademy) {
      onEnterAcademy();
    } else {
      window.location.assign(`${import.meta.env.BASE_URL}?entered=1`);
    }
  };

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = () => setPrefersReducedMotion(mq.matches);
    window.addEventListener('resize', onResize, { passive: true });
    mq.addEventListener('change', onMotion);
    return () => {
      window.removeEventListener('resize', onResize);
      mq.removeEventListener('change', onMotion);
    };
  }, []);

  // Keyboard switching for Ch 8 showcase & Escape for specifications dialog
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && specsOpen) {
        setSpecsOpen(false);
        return;
      }
      if (specsOpen || scrollPRef.current < 0.86) return;
      if (e.key === 'ArrowLeft') {
        setSelectedModelIdx((prev) => (prev - 1 + SHOWCASE_MODELS.length) % SHOWCASE_MODELS.length);
        dragOrbitRef.current.targetYawOffset = 0;
      } else if (e.key === 'ArrowRight') {
        setSelectedModelIdx((prev) => (prev + 1) % SHOWCASE_MODELS.length);
        dragOrbitRef.current.targetYawOffset = 0;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [specsOpen]);

  // Smooth 0..1 scroll progress across 1050vh (8 rich chapters — zero scroll locks)
  useEffect(() => {
    let rafId = 0;
    const sync = () => {
      rafId = 0;
      const track = trackRef.current;
      if (!track) return;
      const maxScroll = Math.max(1, track.offsetHeight - window.innerHeight);
      const p = clamp(window.scrollY / maxScroll, 0, 1);
      scrollPRef.current = p;
      setScrollP(p);
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(sync);
    };

    sync();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const jumpToProgress = (targetP: number) => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = Math.max(0, track.offsetHeight - window.innerHeight);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: Math.round(maxScroll * clamp(targetP, 0, 1)),
      behavior: reduced ? 'auto' : 'smooth',
    });
  };

  const handleStepShowcaseModel = (delta: number) => {
    setSelectedModelIdx((prev) => (prev + delta + SHOWCASE_MODELS.length) % SHOWCASE_MODELS.length);
    dragOrbitRef.current.targetYawOffset = 0;
  };

  // Single Unified Three.js WebGL Studio: Original Yanshee + 4 Real 3D Erovoutika Robot Cars
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let disposed = false;
    let rafId = 0;
    let envTimerId: number | null = null;
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        stencil: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const initW = Math.max(host.clientWidth, 320);
    const initH = Math.max(host.clientHeight, 320);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    renderer.setSize(initW, initH, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    let envTarget: THREE.WebGLRenderTarget | null = null;

    // Defer RoomEnvironment PMREM bake slightly after first frame so page never stalls on load,
    // giving original Yanshee its exact authentic brushed aluminum + visor reflections!
    envTimerId = window.setTimeout(() => {
      if (disposed) return;
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const roomEnv = new RoomEnvironment();
        envTarget = pmrem.fromScene(roomEnv, 0.04);
        scene.environment = envTarget.texture;
        roomEnv.dispose();
        pmrem.dispose();
      } catch {
        // Fallback studio lights already illuminate scene cleanly
      }
    }, 120);

    const camera = new THREE.PerspectiveCamera(32, initW / initH, 0.02, 40);
    camera.position.set(0.0, 1.25, 1.18);
    camera.lookAt(0.0, 1.25, 0.0);

    // Exact original Yanshee studio lighting + balanced fill for white gallery chapters
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.42);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.38);
    keyLight.position.set(2.8, 4.8, 4.4);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.78);
    fillLight.position.set(-4.0, 2.2, 3.0);
    scene.add(fillLight);

    const orangeRim = new THREE.DirectionalLight(0xf05a1a, 1.22);
    orangeRim.position.set(-2.8, 2.0, -3.8);
    scene.add(orangeRim);

    const cyanRim = new THREE.DirectionalLight(0x38bdf8, 1.02);
    cyanRim.position.set(3.0, -1.2, -3.4);
    scene.add(cyanRim);

    // Grounded contact shadow plane
    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), shadowMat);
    shadowPlane.rotation.x = -Math.PI * 0.5;
    shadowPlane.position.set(0, -1.435, 0);
    scene.add(shadowPlane);

    // Procedural textures matching real Yanshee hardware
    const brushedTex = createBrushedAluminumTexture();
    const speakerTex = createSpeakerGrilleTexture();
    const eyeTex = createYansheePinpointEyeTexture();
    const chestCoreTex = createYansheeChestCoreTexture();

    const chestEmblem3DMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2563eb'),
      emissive: new THREE.Color('#3b82f6'),
      emissiveIntensity: 1.15,
      roughness: 0.22,
      metalness: 0.15,
    });

    const chestCoreDiscMat = new THREE.MeshBasicMaterial({
      map: chestCoreTex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });

    // Primary Yanshee group
    const yansheeRoot = new THREE.Group();
    scene.add(yansheeRoot);

    let headNode: THREE.Object3D | null = null;
    let torsoNode: THREE.Object3D | null = null;
    let armRNode: THREE.Object3D | null = null;
    let armLNode: THREE.Object3D | null = null;
    let leftEyeMat: THREE.MeshBasicMaterial | null = null;
    let rightEyeMat: THREE.MeshBasicMaterial | null = null;
    const baseHeadRot = new THREE.Euler();
    let baseTorsoY = 0;
    const baseArmRRot = new THREE.Euler();
    const baseArmLRot = new THREE.Euler();

    // 5 Real 3D Erovoutika Fleet Platforms (4 Wheeled Cars + E-Archery V1) + per-robot contact shadows
    const fleetGroup = new THREE.Group();
    scene.add(fleetGroup);
    const carRoots = new Map<string, THREE.Group>();
    const carWheels = new Map<string, WheelSpinHandle[]>();
    const carShadowMats: THREE.MeshBasicMaterial[] = [];

    // Curved matte line-follower track ribbon flush on floor for Ch 6 real S-curve drive
    const trackMesh = createLineFollowerTrackMesh();
    scene.add(trackMesh);

    const draco = new DRACOLoader();
    draco.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);

    // 1. Load ORIGINAL Yanshee GLB (100% faithful to YansheeStoryTest.tsx)
    loader.load(
      `${import.meta.env.BASE_URL}yanshee/yanshee-robot.glb`,
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = size.y > 0 ? 2.86 / size.y : 1;
        model.scale.setScalar(scale);

        const scaledBox = new THREE.Box3().setFromObject(model);
        const center = new THREE.Vector3();
        scaledBox.getCenter(center);
        model.position.set(-center.x, -scaledBox.min.y - 1.43, -center.z);

        let visorMesh: THREE.Mesh | null = null;

        model.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((mat) => {
            if (!(mat instanceof THREE.MeshStandardMaterial)) return;
            if (mat.name === 'Mat_Aluminum_Silver') {
              mat.color.setHex(0xe8ecf2);
              mat.bumpMap = brushedTex;
              mat.bumpScale = 0.003;
              mat.envMapIntensity = 1.08;
              mat.roughness = 0.30;
              mat.metalness = 0.42;
              mat.needsUpdate = true;
            } else if (mat.name === 'Mat_Matte_Black') {
              mat.color.setHex(0x0b0d12);
              mat.roughness = 0.64;
              mat.metalness = 0.14;
              mat.envMapIntensity = 0.72;
              mat.needsUpdate = true;
            } else if (mat.name === 'Mat_Dark_Gunmetal') {
              mat.color.setHex(0x14171f);
              mat.roughness = 0.52;
              mat.metalness = 0.24;
              mat.envMapIntensity = 0.85;
              mat.needsUpdate = true;
            } else if (mat.name === 'Mat_Visor_Glass') {
              mat.color.setHex(0x04060a);
              mat.roughness = 0.07;
              mat.envMapIntensity = 0.50;
              mat.emissive = new THREE.Color('#060c18');
              mat.emissiveIntensity = 0.01;
              mat.needsUpdate = true;
              visorMesh = obj;
            } else if (mat.name === 'Mat_Ear_Bezel') {
              mat.roughness = 0.08;
              mat.envMapIntensity = 1.35;
            } else if (mat.name === 'Mat_Gold_Pins') {
              mat.envMapIntensity = 1.5;
              mat.metalness = 0.92;
              mat.roughness = 0.18;
            } else if (mat.name === 'Mat_Ear_Grille') {
              mat.map = speakerTex;
              mat.color.setHex(0xffffff);
              mat.roughness = 0.72;
              mat.needsUpdate = true;
            } else {
              mat.envMapIntensity = 1.02;
            }
          });
        });

        // Pinpoint pale-blue/white LED eyes matching real Yanshee visor
        if (visorMesh) {
          const vm = visorMesh as THREE.Mesh;
          vm.geometry.computeBoundingBox();
          const bb = vm.geometry.boundingBox;
          if (bb) {
            const vc = new THREE.Vector3();
            const vs = new THREE.Vector3();
            bb.getCenter(vc);
            bb.getSize(vs);
            const eyeSize = Math.min(vs.x * 0.13, vs.y * 0.32);
            const eyeOffsetX = vs.x * 0.23;
            const eyeY = vc.y + vs.y * 0.02;
            const eyeZ = bb.max.z + Math.max(0.0022, vs.z * 0.06);

            const eyeGeo = new THREE.PlaneGeometry(eyeSize, eyeSize);
            leftEyeMat = new THREE.MeshBasicMaterial({
              map: eyeTex,
              transparent: true,
              opacity: 0.96,
              blending: THREE.NormalBlending,
              depthWrite: false,
              toneMapped: false,
            });
            rightEyeMat = leftEyeMat.clone();

            const leftEye = new THREE.Mesh(eyeGeo, leftEyeMat);
            leftEye.position.set(vc.x - eyeOffsetX, eyeY, eyeZ);
            leftEye.renderOrder = 3;

            const rightEye = new THREE.Mesh(eyeGeo.clone(), rightEyeMat);
            rightEye.position.set(vc.x + eyeOffsetX, eyeY, eyeZ);
            rightEye.renderOrder = 3;

            vm.add(leftEye, rightEye);
          }
        }

        headNode = model.getObjectByName('Head') ?? null;
        torsoNode = model.getObjectByName('Torso') ?? null;
        armRNode = model.getObjectByName('Arm_R') ?? null;
        armLNode = model.getObjectByName('Arm_L') ?? null;

        if (headNode) baseHeadRot.copy(headNode.rotation);
        if (torsoNode) {
          baseTorsoY = torsoNode.position.y;
          torsoNode.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            const mat = Array.isArray(child.material) ? child.material[0] : child.material;
            if (mat instanceof THREE.MeshStandardMaterial && mat.name === 'Mat_Dark_Gunmetal') {
              stripTorsoGreyPin(child);
            }
            if (
              mat instanceof THREE.MeshStandardMaterial &&
              (mat.name === 'Mat_Dark_Gunmetal' || mat.name === 'Mat_Matte_Black')
            ) {
              splitChestMedallionTriangles(child, mat, chestEmblem3DMat);
            }
          });

          // Crisp glowing Yanshee circular chest core (white/ice-blue disc + royal-blue ring + V+3-dots emblem)
          const chestCoreMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(0.036, 0.036),
            chestCoreDiscMat,
          );
          chestCoreMesh.position.set(0.0, 0.344, 0.0626);
          chestCoreMesh.renderOrder = 4;
          torsoNode.add(chestCoreMesh);

          // Original black microphone pinhole above upper-left chest plate
          const pinholeGroup = new THREE.Group();
          pinholeGroup.position.set(-0.0322, 0.3518, 0.05518);
          const pinholeRim = new THREE.Mesh(
            new THREE.RingGeometry(0.00112, 0.00142, 24),
            new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.72, metalness: 0.12 }),
          );
          const pinholeCore = new THREE.Mesh(
            new THREE.CircleGeometry(0.00115, 24),
            new THREE.MeshBasicMaterial({ color: 0x030406 }),
          );
          pinholeCore.position.z = 0.00008;
          pinholeGroup.add(pinholeRim, pinholeCore);
          torsoNode.add(pinholeGroup);
        }

        if (armRNode) {
          baseArmRRot.copy(armRNode.rotation);
          armRNode.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            const mat = Array.isArray(child.material) ? child.material[0] : child.material;
            if (mat instanceof THREE.MeshStandardMaterial && mat.name === 'Mat_Aluminum_Silver') {
              stripArmElbowSidePlate(child);
            }
          });
        }
        if (armLNode) {
          baseArmLRot.copy(armLNode.rotation);
          armLNode.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            const mat = Array.isArray(child.material) ? child.material[0] : child.material;
            if (mat instanceof THREE.MeshStandardMaterial && mat.name === 'Mat_Aluminum_Silver') {
              stripArmElbowSidePlate(child);
            }
          });
        }

        yansheeRoot.add(model);
        setModelReady(true);

        // 2. After Yanshee mounts, asynchronously load all 5 real 3D Erovoutika platforms
        FLEET_CAR_PATHS.forEach((carSpec) => {
          loader.load(
            `${import.meta.env.BASE_URL}${carSpec.path}`,
            (carGltf) => {
              if (disposed) return;
              const car = carGltf.scene;
              // Strip baked Studio_Floor / backdrop planes BEFORE Box3 normalization
              stripBakedFloorMeshes(car);

              const cb = new THREE.Box3().setFromObject(car);
              const cs = new THREE.Vector3();
              cb.getSize(cs);
              const maxDim = Math.max(cs.x, cs.y, cs.z, 0.001);
              const normScale = carSpec.targetSize / maxDim;
              car.scale.setScalar(normScale);
              car.updateMatrixWorld(true);

              // Collect & re-center wheel pivots on wheeled cars so tires roll cleanly in place
              if (carSpec.isWheeled) {
                const wheels: WheelSpinHandle[] = [];
                car.traverse((obj) => {
                  if (!/wheel/i.test(obj.name) || /controller|shield|pcb/i.test(obj.name)) return;
                  if (obj instanceof THREE.Mesh && obj.geometry) {
                    obj.geometry.computeBoundingBox();
                    const wb = obj.geometry.boundingBox;
                    if (wb) {
                      const wCtr = new THREE.Vector3();
                      const wSize = new THREE.Vector3();
                      wb.getCenter(wCtr);
                      wb.getSize(wSize);
                      if (wCtr.length() > 0.0015) {
                        obj.geometry.translate(-wCtr.x, -wCtr.y, -wCtr.z);
                        obj.position.add(wCtr);
                      }
                      const axis: 'x' | 'y' | 'z' =
                        wSize.x <= wSize.y && wSize.x <= wSize.z
                          ? 'x'
                          : wSize.y <= wSize.z
                            ? 'y'
                            : 'z';
                      const wheelDiam =
                        axis === 'x'
                          ? Math.max(wSize.y, wSize.z)
                          : axis === 'y'
                            ? Math.max(wSize.x, wSize.z)
                            : Math.max(wSize.x, wSize.y);
                      wheels.push({
                        obj,
                        axis,
                        radius: Math.max(0.05, (wheelDiam * 0.5) * normScale),
                      });
                    }
                  }
                });
                carWheels.set(carSpec.id, wheels);
              }

              const sb = new THREE.Box3().setFromObject(car);
              const sc = new THREE.Vector3();
              const finalSize = new THREE.Vector3();
              sb.getCenter(sc);
              sb.getSize(finalSize);
              car.position.set(-sc.x, -sb.min.y - 1.43, -sc.z);

              const wrapper = new THREE.Group();
              wrapper.visible = false;
              wrapper.add(car);

              // Per-robot grounded contact shadow
              const carShadowMat = new THREE.MeshBasicMaterial({
                map: shadowTex,
                transparent: true,
                opacity: 0,
                depthWrite: false,
              });
              carShadowMats.push(carShadowMat);
              const footX = Math.max(0.75, finalSize.x * 1.42);
              const footZ = Math.max(0.75, finalSize.z * 1.42);
              const carShadow = new THREE.Mesh(
                new THREE.PlaneGeometry(footX, footZ),
                carShadowMat,
              );
              carShadow.rotation.x = -Math.PI * 0.5;
              carShadow.position.set(0, -1.428, 0);
              wrapper.add(carShadow);

              fleetGroup.add(wrapper);
              carRoots.set(carSpec.id, wrapper);
            },
            undefined,
            () => {
              // Non-fatal if a secondary robot fails to fetch
            },
          );
        });
      },
      undefined,
      () => {
        if (!disposed) setWebglFailed(true);
      },
    );

    const onWindowResize = () => {
      if (disposed) return;
      const w = Math.max(window.innerWidth, 1);
      const h = Math.max(window.innerHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    window.addEventListener('resize', onWindowResize, { passive: true });

    const curCamPos = new THREE.Vector3(0.0, 1.25, 1.18);
    const curLookAt = new THREE.Vector3(0.0, 1.25, 0.0);
    let curYansheeYaw = 0.0;
    let curYansheeX = 0.0;
    let curHeadYaw = 0.0;

    const targetCamPos = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    let lastNow = performance.now();
    let lastRenderAt = 0;

    const renderLoop = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(renderLoop);
      if (document.hidden) return;
      if (now - lastRenderAt < 22) return; // Crisp ~45fps cap — buttery & zero-stall
      lastRenderAt = now;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const damp = reducedMotion ? 1 : 1 - Math.exp(-dt * 7.2);

      const p = scrollPRef.current;
      const activeIdx = selectedModelIdxRef.current;

      // Damped normalized pointer for subtle studio camera & head response (no card tilt)
      if (finePointer && !reducedMotion) {
        pointerRef.current.nx = lerp(pointerRef.current.nx, pointerRef.current.targetNx, damp * 0.7);
        pointerRef.current.ny = lerp(pointerRef.current.ny, pointerRef.current.targetNy, damp * 0.7);
      } else {
        pointerRef.current.nx = 0;
        pointerRef.current.ny = 0;
      }

      // Reset all car visibilities & track ribbon each frame before computing chapter state
      carRoots.forEach((g) => {
        g.visible = false;
        g.rotation.set(0, 0, 0);
        g.scale.setScalar(1);
      });
      trackMesh.visible = false;

      const setCarWheelTravel = (id: string, distTraveled: number) => {
        const wheels = carWheels.get(id);
        if (!wheels) return;
        const dist = reducedMotion ? 0 : distTraveled;
        for (let i = 0; i < wheels.length; i++) {
          const w = wheels[i];
          // Local -Z is nose-forward on all 4 wheeled GLBs; negative X rotation rolls top of tire toward -Z
          w.obj.rotation[w.axis] = -(dist / w.radius);
        }
      };

      let tYansheeVis = true;
      let tYansheeX = 0.0;
      let tYansheeYaw = 0.0;
      let tHeadYaw = 0.0;
      let tShadowX = 0.0;
      let tShadowScale = 1.0;

      const isPortrait = camera.aspect < 0.85;

      if (p < 0.14) {
        // CH 1: Dramatic Head Zoom Hero on pure black (0.00 -> 0.14)
        const t = smoothstep(0.0, 0.14, p);
        targetCamPos.set(lerp(0.0, -0.35, t), lerp(1.25, 1.02, t), lerp(1.18, 2.05, t));
        targetLookAt.set(lerp(0.0, -0.18, t), lerp(1.25, 0.96, t), 0.0);
        tYansheeYaw = lerp(0.0, 0.22, t);
        tHeadYaw = lerp(0.0, -0.10, t);
      } else if (p < 0.26) {
        // CH 2: Sweep Out & Reveal Glowing Blue Chest Core (Yanshee on right, text on left)
        const t = smoothstep(0.14, 0.26, p);
        targetCamPos.set(lerp(-0.35, -0.84, t), lerp(1.02, 0.42, t), lerp(2.05, 3.65, t));
        targetLookAt.set(lerp(-0.18, -0.74, t), lerp(0.96, 0.24, t), 0.0);
        tYansheeX = lerp(0.0, 0.24, t);
        tYansheeYaw = lerp(0.22, -0.24, t);
        tHeadYaw = lerp(-0.10, -0.06, t);
      } else if (p < 0.38) {
        // CH 3: Dark-to-White Card Morph + Crisp 90° Side Profile
        const t = smoothstep(0.26, 0.38, p);
        targetCamPos.set(lerp(-0.84, 0.0, t), lerp(0.42, 0.08, t), lerp(3.65, 4.95, t));
        targetLookAt.set(lerp(-0.74, 0.0, t), lerp(0.24, 0.04, t), 0.0);
        tYansheeX = lerp(0.24, 0.0, t);
        tYansheeYaw = lerp(-0.24, Math.PI * 0.5, t);
        tHeadYaw = 0.0;
      } else if (p < 0.49) {
        // CH 4: Pure White Blur-to-Sharp Manifesto in Upper Space + Yanshee Gliding Strictly Below
        const t = smoothstep(0.38, 0.49, p);
        targetCamPos.set(lerp(0.0, 0.58, t), lerp(0.18, 0.26, t), lerp(5.45, 5.75, t));
        targetLookAt.set(0.0, lerp(0.96, 1.38, t), 0.0);
        tYansheeYaw = lerp(Math.PI * 0.5, 0.28, t);
        tYansheeX = lerp(0.0, -0.35, t);
      } else if (p < 0.63) {
        // CH 5: 3D FLEET FORWARD DRIVE-BY PARADE (4 Wheeled Cars Driving Forward Left->Right + E-Archery V1)
        const t = clamp((p - 0.49) / 0.14, 0, 1);
        const travel = t * 9.2;
        tYansheeVis = false;
        targetCamPos.set(0.0, 0.24, 5.85);
        targetLookAt.set(0.0, -0.76, 0.0);

        PARADE_ORDER.forEach((item, idx) => {
          const g = carRoots.get(item.id);
          if (!g) return;
          g.visible = true;
          // Drive LEFT-TO-RIGHT (-X -> +X) so every wheeled car drives forward nose-first with spinning wheels
          const xPos = -1.7 + travel - idx * 1.55;
          const zPos = idx % 2 === 0 ? 0.14 : -0.14;
          if (item.id === 'archery') {
            // Slightly scaled down & floor-compensated so tall yellow bow has crisp clearance below subcopy
            const archeryScale = 0.86;
            g.scale.setScalar(archeryScale);
            g.position.set(xPos, 1.43 * (archeryScale - 1), zPos);
            g.rotation.set(0.0, 0.42, 0.0);
          } else {
            g.position.set(xPos, 0.0, zPos);
            // Local -Z faces +X at yaw = -PI/2; slight camera-facing 3/4 yaw shows nose + spinning side wheels
            g.rotation.set(0.0, -Math.PI * 0.45, 0.0);
            setCarWheelTravel(item.id, travel);
          }
        });
      } else if (p < 0.75) {
        // CH 6: Hero E-LineBot V1 REAL Sweeping S-Curve Line-Follower Track Drive (NO turntable rotation!)
        const t = smoothstep(0.63, 0.75, p);
        const u = reducedMotion ? 0.5 : t;
        tYansheeVis = false;
        trackMesh.visible = true;

        const pt = getLineTrackPoint(u);
        const ptPrev = getLineTrackPoint(Math.max(0, u - 0.008));
        const ptNext = getLineTrackPoint(Math.min(1, u + 0.008));
        const dx = ptNext.x - ptPrev.x;
        const dz = ptNext.z - ptPrev.z;
        const headingYaw = Math.atan2(-dx, -dz);

        // Curvature estimate for subtle cornering body lean (±0.03 rad)
        const ptPrev2 = getLineTrackPoint(Math.max(0, u - 0.025));
        const ptNext2 = getLineTrackPoint(Math.min(1, u + 0.025));
        const yawA = Math.atan2(-(pt.x - ptPrev2.x), -(pt.z - ptPrev2.z));
        const yawB = Math.atan2(-(ptNext2.x - pt.x), -(ptNext2.z - pt.z));
        const cornerLean = reducedMotion ? 0 : clamp((yawB - yawA) * 0.14, -0.032, 0.032);

        const linebot = carRoots.get('linebot');
        if (linebot) {
          const lineScale = 1.18;
          linebot.visible = true;
          // Compensate Y for wrapper scale so tires sit flush ON TOP of y = -1.43 floor & track ribbon
          linebot.position.set(pt.x, 1.43 * (lineScale - 1), pt.z);
          linebot.scale.setScalar(lineScale);
          linebot.rotation.set(0.0, headingYaw, cornerLean);
          setCarWheelTravel('linebot', u * 3.85);
        }

        // Camera smoothly tracks/chases the driving E-LineBot V1 while keeping left copy & track cleanly separated
        if (isPortrait) {
          targetCamPos.set(pt.x, 0.72, 4.65 + pt.z * 0.35);
          targetLookAt.set(pt.x, -0.96, pt.z * 0.5);
        } else {
          targetCamPos.set(pt.x - 1.38, 0.64, 4.45 + pt.z * 0.35);
          targetLookAt.set(pt.x - 0.82, -1.04, pt.z * 0.5);
        }
      } else if (p < 0.87) {
        // CH 7: Obsidian Contrast Chapter — Yanshee + E-MEGA SUMO V1 Driving Forward into Formation & Braking
        const t = smoothstep(0.75, 0.87, p);
        const driveT = reducedMotion ? 1.0 : smoothstep(0.0, 0.72, t);
        targetCamPos.set(0.92, 0.22, 6.35);
        targetLookAt.set(0.88, 0.08, 0.0);
        tYansheeX = -0.35;
        tYansheeYaw = lerp(0.18, 0.36, t);
        tHeadYaw = 0.08;

        const sumo = carRoots.get('megasumo');
        if (sumo) {
          sumo.visible = true;
          const startX = 2.65;
          const startZ = 1.45;
          const endX = 0.76;
          const endZ = 0.25;
          const sx = lerp(startX, endX, driveT);
          const sz = lerp(startZ, endZ, driveT);
          const travelDist = Math.hypot(endX - startX, endZ - startZ);
          const approachYaw = Math.atan2(-(endX - startX), -(endZ - startZ));
          // Subtle braking nose-dip as SUMO settles into formation beside Yanshee
          const brakePhase = clamp((t - 0.58) / 0.22, 0, 1);
          const brakeDip = reducedMotion ? 0 : Math.sin(brakePhase * Math.PI) * 0.032;

          sumo.position.set(sx, 0.0, sz);
          sumo.scale.setScalar(0.90);
          sumo.rotation.set(brakeDip, approachYaw, 0.0);
          setCarWheelTravel('megasumo', driveT * travelDist);
        }
        tShadowX = -0.35;
      } else {
        // CH 8: Avelon Interactive 6-Model 3D Studio Finale + Bottom Bento Bar
        const activeModel = SHOWCASE_MODELS[activeIdx] ?? SHOWCASE_MODELS[0];
        if (activeModel.glb === null) {
          tYansheeVis = true;
          tYansheeX = 0.0;
          tYansheeYaw = 0.22;
          targetCamPos.set(0.0, 0.18, 7.45);
          targetLookAt.set(0.0, isPortrait ? -0.22 : -0.12, 0.0);
        } else if (activeModel.id === 'archery') {
          // Tall recurve bow launcher framed cleanly between navbar and bottom bento bar
          tYansheeVis = false;
          targetCamPos.set(0.0, 0.15, isPortrait ? 4.85 : 4.25);
          targetLookAt.set(0.0, isPortrait ? -0.95 : -0.82, 0.0);
          const archery = carRoots.get('archery');
          if (archery) {
            archery.visible = true;
            archery.position.set(0.0, 0.0, 0.0);
            archery.scale.setScalar(1.05);
            const autoTurn = reducedMotion ? 0.45 : 0.45 + Math.sin(now * 0.00055) * 0.30;
            archery.rotation.set(0.0, autoTurn + dragOrbitRef.current.yawOffset, 0.0);
          }
        } else {
          tYansheeVis = false;
          targetCamPos.set(0.0, 0.48, 4.15);
          targetLookAt.set(0.0, -1.32, 0.0);
          const car = carRoots.get(activeModel.id);
          if (car) {
            car.visible = true;
            car.position.set(0.0, 0.0, 0.0);
            car.scale.setScalar(1.18);
            const autoTurn = reducedMotion ? 0.55 : 0.55 + Math.sin(now * 0.00055) * 0.32;
            car.rotation.set(0.04, autoTurn + dragOrbitRef.current.yawOffset, 0.0);
            setCarWheelTravel(activeModel.id, 0);
          }
        }
      }

      // Portrait / mobile camera framing compensation — keep robots cleanly below upper text
      if (isPortrait) {
        const pf = clamp((0.85 - camera.aspect) / 0.4, 0, 1);
        if (p < 0.63 || p >= 0.75) {
          targetCamPos.x *= 0.22;
          targetLookAt.x *= 0.22;
        }
        targetCamPos.z += pf * 1.65;
        if (p >= 0.38 && p < 0.63) {
          targetLookAt.y += pf * 0.32;
        }
      }

      // Apply subtle damped pointer camera parallax (fine pointer & non-reduced-motion only)
      targetCamPos.x += pointerRef.current.nx * 0.08;
      targetCamPos.y -= pointerRef.current.ny * 0.04;

      curCamPos.lerp(targetCamPos, damp);
      curLookAt.lerp(targetLookAt, damp);
      curYansheeYaw = lerp(curYansheeYaw, tYansheeYaw, damp);
      curYansheeX = lerp(curYansheeX, tYansheeX, damp);
      curHeadYaw = lerp(curHeadYaw, tHeadYaw, damp);
      dragOrbitRef.current.yawOffset = lerp(
        dragOrbitRef.current.yawOffset,
        dragOrbitRef.current.targetYawOffset,
        damp,
      );

      // Tiny slow natural breathing only (±0.008 rad shoulders, no exaggerated arm movement)
      const breathPhase = reducedMotion ? 0 : Math.sin(now * 0.00105);
      yansheeRoot.visible = tYansheeVis;
      yansheeRoot.position.set(curYansheeX, breathPhase * 0.005, 0.0);
      yansheeRoot.rotation.y =
        curYansheeYaw + (p >= 0.87 && activeIdx === 0 ? dragOrbitRef.current.yawOffset : 0);

      if (torsoNode) {
        torsoNode.position.y = baseTorsoY + breathPhase * 0.0025;
      }
      if (headNode) {
        headNode.rotation.y = baseHeadRot.y + curHeadYaw + pointerRef.current.nx * 0.11;
        headNode.rotation.x =
          baseHeadRot.x + breathPhase * 0.006 + pointerRef.current.ny * 0.055;
      }
      if (armRNode) {
        armRNode.rotation.x = baseArmRRot.x + breathPhase * 0.008;
      }
      if (armLNode) {
        armLNode.rotation.x = baseArmLRot.x + breathPhase * 0.008;
      }

      // Calm natural blink every ~4.8s on pinpoint pale-blue/white LED eyes
      if (leftEyeMat && rightEyeMat) {
        const blinkCycle = (now * 0.001) % 4.8;
        const blink =
          !reducedMotion && blinkCycle > 4.65
            ? Math.abs(Math.cos(((blinkCycle - 4.65) / 0.15) * Math.PI))
            : 1.0;
        const eyeOp = 0.96 * blink;
        leftEyeMat.opacity = eyeOp;
        rightEyeMat.opacity = eyeOp;
      }

      // Lighting adapts seamlessly across Dark Hero -> White Gallery -> Obsidian Band -> White Finale
      const inWhite1 = smoothstep(0.28, 0.36, p) * (1 - smoothstep(0.73, 0.79, p));
      const inWhite2 = smoothstep(0.85, 0.90, p);
      const lightFactor = clamp(inWhite1 + inWhite2, 0, 1);

      ambientLight.intensity = lerp(0.38, 0.74, lightFactor);
      keyLight.intensity = lerp(1.38, 1.72, lightFactor);
      fillLight.intensity = lerp(0.74, 1.04, lightFactor);
      orangeRim.intensity = lerp(1.18, 0.32, lightFactor);
      cyanRim.intensity = lerp(0.96, 0.28, lightFactor);

      // Yanshee contact shadow only when Yanshee is visible; cars carry their own per-car shadows
      shadowPlane.position.x = lerp(shadowPlane.position.x, tShadowX, damp);
      shadowPlane.scale.setScalar(lerp(shadowPlane.scale.x, tShadowScale, damp));
      shadowMat.opacity = tYansheeVis ? lerp(0.0, 0.42, lightFactor) : 0.0;

      const carShadowOp = lerp(0.0, 0.26, lightFactor);
      for (let i = 0; i < carShadowMats.length; i++) {
        carShadowMats[i].opacity = carShadowOp;
      }

      camera.position.copy(curCamPos);
      camera.lookAt(curLookAt);
      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(renderLoop);

    return () => {
      disposed = true;
      if (envTimerId !== null) window.clearTimeout(envTimerId);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onWindowResize);
      draco.dispose();
      brushedTex.dispose();
      speakerTex.dispose();
      eyeTex.dispose();
      chestCoreTex.dispose();
      chestCoreDiscMat.dispose();
      shadowTex.dispose();
      shadowMat.dispose();
      carShadowMats.forEach((m) => m.dispose());
      trackMesh.geometry.dispose();
      (trackMesh.material as THREE.Material).dispose();
      chestEmblem3DMat.dispose();
      envTarget?.dispose();
      renderer.dispose();
    };
  }, []);

  // Chapter transition curves across 1050vh
  const heroOverlayOpacity = 1 - smoothstep(0.02, 0.11, scrollP);
  const heroOverlayBlur = smoothstep(0.02, 0.11, scrollP) * 8;

  const ch2Opacity = smoothstep(0.14, 0.18, scrollP) * (1 - smoothstep(0.23, 0.27, scrollP));

  // White gallery ground active during Ch3..Ch6 (0.28..0.75) and Ch8 Finale (0.86..1.0)
  const whitePhase1 = smoothstep(0.26, 0.34, scrollP) * (1 - smoothstep(0.73, 0.78, scrollP));
  const whitePhase2 = smoothstep(0.85, 0.90, scrollP);
  const lightCanvasProgress = clamp(whitePhase1 + whitePhase2, 0, 1);
  const isLightTheme = lightCanvasProgress >= 0.45;

  // Avelon dark-to-white rounded card morph during Ch3 (0.25..0.38)
  const cardMorph = smoothstep(0.25, 0.31, scrollP) * (1 - smoothstep(0.34, 0.40, scrollP));
  const stageScale = 1 - cardMorph * (isMobile ? 0.08 : 0.16);
  const stageRadius = Math.round(cardMorph * 24);
  const darkStageOpacity = 1 - lightCanvasProgress;

  // Ch4 Manifesto word-by-word blur reveal (0.38..0.49)
  const manifestoOpacity =
    smoothstep(0.38, 0.41, scrollP) * (1 - smoothstep(0.47, 0.50, scrollP));
  const manifestoWordProgress = clamp((scrollP - 0.39) / 0.08, 0, 1);

  // Ch5 3D Fleet Parade header & active center-stage indicator (0.49..0.63)
  const paradeOpacity = smoothstep(0.49, 0.53, scrollP) * (1 - smoothstep(0.60, 0.63, scrollP));
  const paradeT = clamp((scrollP - 0.49) / 0.14, 0, 1);
  let activeParadeIdx = 0;
  let minParadeDist = Infinity;
  PARADE_ORDER.forEach((_, idx) => {
    const dist = Math.abs(-1.7 + paradeT * 9.2 - idx * 1.55);
    if (dist < minParadeDist) {
      minParadeDist = dist;
      activeParadeIdx = idx;
    }
  });

  // Ch6 Hero 3D Car 180° Orbit — National Arenas (0.63..0.75)
  const arenasOpacity = smoothstep(0.63, 0.67, scrollP) * (1 - smoothstep(0.72, 0.75, scrollP));

  // Ch7 Obsidian Contrast Impact Band (0.75..0.87)
  const impactOpacity = smoothstep(0.76, 0.80, scrollP) * (1 - smoothstep(0.84, 0.87, scrollP));

  // Ch8 Bottom Avelon 5-Model Bento Bar (0.88..1.0)
  const bentoReveal = smoothstep(0.88, 0.94, scrollP);
  const activeShowcase = SHOWCASE_MODELS[selectedModelIdx] ?? SHOWCASE_MODELS[0];

  const activeChapterNum =
    scrollP < 0.14
      ? '01'
      : scrollP < 0.26
        ? '02'
        : scrollP < 0.38
          ? '03'
          : scrollP < 0.49
            ? '04'
            : scrollP < 0.63
              ? '05'
              : scrollP < 0.75
                ? '06'
                : scrollP < 0.87
                  ? '07'
                  : '08';

  const activeNav =
    scrollP < 0.26
      ? 'overview'
      : scrollP < 0.49
        ? 'philosophy'
        : scrollP < 0.75
          ? 'fleet'
          : scrollP < 0.88
            ? 'impact'
            : 'showcase';

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragOrbitRef.current.dragging = true;
    dragOrbitRef.current.lastX = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      pointerRef.current.targetNx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      pointerRef.current.targetNy = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    }
    if (!dragOrbitRef.current.dragging) return;
    const dx = e.clientX - dragOrbitRef.current.lastX;
    dragOrbitRef.current.lastX = e.clientX;
    dragOrbitRef.current.targetYawOffset += dx * 0.0085;
  };

  const handleStagePointerLeave = () => {
    pointerRef.current.targetNx = 0;
    pointerRef.current.targetNy = 0;
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOrbitRef.current.dragging) return;
    dragOrbitRef.current.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      ref={trackRef}
      style={{
        backgroundColor: isLightTheme ? '#FFFFFF' : '#000000',
        transition: 'background-color 320ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className="relative h-[1050vh] w-full overflow-x-clip font-sans antialiased"
    >
      <style>{`
        @keyframes eiraScrollGlide {
          0%, 100% { transform: translateY(0); opacity: 0.72; }
          50% { transform: translateY(4px); opacity: 1; }
        }
      `}</style>
      {/* Top Frosted Minimal Avelon Navigation Bar */}
      <header
        style={{
          color: isLightTheme ? '#0A0A0A' : '#FFFFFF',
          backgroundColor: isLightTheme ? 'rgba(255, 255, 255, 0.88)' : 'rgba(0, 0, 0, 0.68)',
          borderColor: isLightTheme ? 'rgba(10, 10, 10, 0.08)' : 'rgba(255, 255, 255, 0.08)',
        }}
        className="fixed inset-x-0 top-0 z-40 h-16 border-b backdrop-blur-md transition-colors duration-300 sm:h-[72px]"
      >
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between px-5 sm:px-8 lg:px-10">
          <button
            type="button"
            onClick={() => jumpToProgress(0)}
            className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-left transition-opacity hover:opacity-80"
            aria-label="Erovoutika International Academy top"
          >
            <img
              src={
                isLightTheme
                  ? 'https://eira.erovoutika.ph/eiralogo.png'
                  : 'https://eira.erovoutika.ph/eiraLogoWhite.png'
              }
              alt="EIRA"
              className="h-6 w-auto object-contain sm:h-7"
            />
            <span className="font-display text-sm font-medium tracking-[-0.02em] sm:text-[15px]">
              Erovoutika
            </span>
          </button>

          <nav
            aria-label="Story chapters"
            className="hidden items-center gap-7 text-[13px] font-medium md:flex"
          >
            {(
              [
                { id: 'overview', label: 'Overview', p: 0.0 },
                { id: 'philosophy', label: 'Mission', p: 0.43 },
                { id: 'fleet', label: '3D Fleet', p: 0.56 },
                { id: 'impact', label: 'Impact', p: 0.81 },
                { id: 'showcase', label: 'Showcase', p: 1.0 },
              ] as const
            ).map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpToProgress(item.p)}
                  className={`cursor-pointer py-1 transition-opacity duration-200 ${
                    active ? 'opacity-100' : 'opacity-45 hover:opacity-80'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            data-testid="enter-eira-nav"
            onClick={handleEnter}
            style={{
              backgroundColor: isLightTheme ? '#0A0A0A' : '#FFFFFF',
              color: isLightTheme ? '#FFFFFF' : '#0A0A0A',
            }}
            className="inline-flex h-10 min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[10px] px-4 text-xs font-medium tracking-[-0.01em] transition-all duration-200 hover:-translate-y-0.5 hover:opacity-90 active:translate-y-0 sm:h-10 sm:min-h-0 sm:px-5 sm:text-[13px]"
          >
            <span>Enter EIRA</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Sticky 100svh Full-Viewport 3D + Editorial Stage */}
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden">
        {/* White Gallery Ground Layer */}
        <div
          aria-hidden="true"
          style={{ opacity: lightCanvasProgress }}
          className="pointer-events-none absolute inset-0 bg-[#FFFFFF]"
        />

        {/* Morphing Studio Frame holding Unified Three.js Canvas */}
        <div
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          onPointerLeave={handleStagePointerLeave}
          style={{
            transform: `scale(${stageScale.toFixed(4)})`,
            borderRadius: `${stageRadius}px`,
            border:
              cardMorph > 0.04
                ? `1px solid rgba(10, 10, 10, ${(cardMorph * 0.09).toFixed(3)})`
                : '1px solid transparent',
            backgroundColor: `rgba(0, 0, 0, ${darkStageOpacity.toFixed(3)})`,
            touchAction: 'pan-y',
          }}
          className="relative h-full w-full cursor-grab overflow-hidden active:cursor-grabbing"
        >
          {/* Subtle studio floor glow in dark chapters */}
          <div
            aria-hidden="true"
            style={{
              opacity: darkStageOpacity * 0.85,
              background:
                'radial-gradient(46% 42% at 50% 54%, rgba(56, 189, 248, 0.12) 0%, rgba(240, 90, 26, 0.06) 44%, rgba(0, 0, 0, 0) 75%)',
            }}
            className="pointer-events-none absolute inset-0"
          />

          <div ref={canvasHostRef} className="relative z-10 h-full w-full" />

          {!modelReady && !webglFailed && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <span
                style={{ color: isLightTheme ? '#71717A' : '#A1A1AA' }}
                className="text-xs font-medium tracking-wide"
              >
                Loading Erovoutika 3D studio…
              </span>
            </div>
          )}

          {webglFailed && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-6 text-center">
              <p style={{ color: isLightTheme ? '#52525B' : '#A1A1AA' }} className="text-sm">
                3D studio preview unavailable on this device. Click Enter EIRA above to continue.
              </p>
            </div>
          )}
        </div>

        {/* Subtle Right-Edge Vertical Chapter Progress Hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed right-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-center gap-2.5 sm:flex lg:right-6"
        >
          <span
            style={{ color: isLightTheme ? 'rgba(10, 10, 10, 0.5)' : 'rgba(255, 255, 255, 0.5)' }}
            className="font-mono text-[10px] font-medium tracking-wider tabular-nums transition-colors duration-300"
          >
            {activeChapterNum}
          </span>
          <div
            style={{
              backgroundColor: isLightTheme ? 'rgba(10, 10, 10, 0.12)' : 'rgba(255, 255, 255, 0.16)',
            }}
            className="relative h-24 w-[2px] overflow-hidden rounded-full transition-colors duration-300"
          >
            <div
              style={{
                height: `${Math.max(8, scrollP * 100).toFixed(1)}%`,
                backgroundColor: '#F05A1A',
              }}
              className="w-full rounded-full"
            />
          </div>
          <span
            style={{ color: isLightTheme ? 'rgba(10, 10, 10, 0.32)' : 'rgba(255, 255, 255, 0.32)' }}
            className="font-mono text-[10px] font-medium tracking-wider tabular-nums transition-colors duration-300"
          >
            08
          </span>
        </div>

        {/* CHAPTER 1: Pure Black Head Zoom Hero */}
        {heroOverlayOpacity > 0.01 && (
          <div
            style={{
              opacity: heroOverlayOpacity,
              filter: !prefersReducedMotion && heroOverlayBlur > 0.2 ? `blur(${heroOverlayBlur.toFixed(1)}px)` : 'none',
            }}
            className="pointer-events-none absolute inset-0 z-20"
          >
            {/* Bottom gradient scrim so white hero typography & scroll cue stay crisp over bright white armor */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/85 via-black/40 to-transparent"
            />
            <div className="relative mx-auto flex h-full max-w-[1360px] flex-col justify-between px-5 pb-8 pt-20 sm:px-8 sm:pb-10 sm:pt-28 lg:px-10">
              <div className="mt-1 max-w-[320px] sm:my-auto sm:max-w-[360px]">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/10 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md">
                  <MapPin className="h-3.5 w-3.5 text-[#F05A1A]" strokeWidth={2} />
                  <span>Makati, Philippines</span>
                </span>
                <p className="mt-3 text-sm leading-[1.55] text-white/85 sm:mt-4 sm:text-[15px]">
                  17-DOF humanoids &amp; competition kits engineered in Makati — 61 Philippine
                  schools, 56,000+ learners.
                </p>
              </div>

              <div className="flex items-end justify-between gap-4">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-white/90 sm:text-[13px]">
                  <span>Scroll</span>
                  <ArrowDown
                    style={
                      prefersReducedMotion
                        ? undefined
                        : { animation: 'eiraScrollGlide 2.5s ease-in-out infinite' }
                    }
                    className="h-3.5 w-3.5 text-white"
                  />
                </div>

                <div className="flex items-end gap-3 text-right sm:gap-5">
                  <span className="hidden font-display text-[clamp(1.6rem,3.6vw,3.4rem)] font-medium leading-[0.95] tracking-[-0.035em] text-white/55 sm:inline">
                    Humanoid
                  </span>
                  <h1 className="font-display text-[clamp(2.1rem,5.2vw,4.6rem)] font-medium leading-[0.94] tracking-[-0.04em] text-white">
                    Robotics
                    <br />
                    Academy
                  </h1>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* CHAPTER 2: What Erovoutika Builds (Left negative space, Yanshee blue core on right) */}
        {ch2Opacity > 0.01 && (
          <div
            style={{ opacity: ch2Opacity }}
            className="pointer-events-none absolute inset-0 z-20 mx-auto flex max-w-[1360px] items-end px-5 pb-12 sm:items-center sm:px-8 sm:pb-0 lg:px-10"
          >
            <div className="max-w-md rounded-2xl bg-black/60 p-5 backdrop-blur-md sm:max-w-[360px] sm:bg-transparent sm:p-0 sm:backdrop-blur-none lg:max-w-[390px]">
              <div className="flex items-center gap-2.5 text-xs font-medium">
                <span className="font-mono text-white/45 tabular-nums">02 / 08</span>
                <span className="text-[#F05A1A]">What Erovoutika does</span>
              </div>
              <h2 className="mt-2.5 font-display text-2xl font-medium leading-[1.04] tracking-[-0.035em] text-white sm:text-4xl">
                Built by practicing engineers for real classrooms
              </h2>
              <p className="mt-3.5 text-sm leading-[1.55] text-white/75 sm:text-[15px]">
                Erovoutika Robotics &amp; Automation Solutions designs academic hardware kits,
                programmable humanoids, and hands-on lab curricula so Filipino learners master
                embedded AI, electronics, and automation from day one.
              </p>
            </div>
          </div>
        )}

        {/* CHAPTER 3: Side-Profile Morph Pill */}
        {cardMorph > 0.15 && (
          <div
            style={{ opacity: cardMorph }}
            className="pointer-events-none absolute bottom-8 left-1/2 z-20 -translate-x-1/2 sm:bottom-10"
          >
            <div className="rounded-full bg-[#0A0A0A]/85 px-4 py-2 text-xs font-medium text-white backdrop-blur-md">
              17-DOF Articulated Frame · 90° Profile
            </div>
          </div>
        )}

        {/* CHAPTER 4: Centered Blur-to-Sharp Editorial Manifesto (Unobstructed Upper White Space) */}
        {manifestoOpacity > 0.01 && (
          <div
            style={{ opacity: manifestoOpacity }}
            className="pointer-events-none absolute inset-x-0 top-[82px] z-20 mx-auto max-w-3xl px-6 text-center sm:top-[86px]"
          >
            <p className="font-display text-[clamp(1.15rem,2.05vw,1.85rem)] font-medium leading-[1.22] tracking-[-0.028em] text-[#0A0A0A]">
              {MANIFESTO_WORDS.map((word, idx) => {
                const wordStart = (idx / MANIFESTO_WORDS.length) * 0.82;
                const wordT = prefersReducedMotion
                  ? 1
                  : clamp((manifestoWordProgress - wordStart) / 0.18, 0, 1);
                const blurPx = (1 - wordT) * 9;
                const opacity = 0.14 + wordT * 0.86;
                return (
                  <span
                    key={`${word}-${idx}`}
                    style={{
                      opacity: Number(opacity.toFixed(3)),
                      filter: blurPx > 0.25 ? `blur(${blurPx.toFixed(1)}px)` : 'none',
                    }}
                    className="mr-[0.26em] inline-block will-change-[opacity,filter]"
                  >
                    {word}
                  </span>
                );
              })}
            </p>
          </div>
        )}

        {/* CHAPTER 5: 3D Robot Car Drive-By Parade Headline + Bottom Model Indicator Strip */}
        {paradeOpacity > 0.01 && (
          <div
            style={{ opacity: paradeOpacity }}
            className="pointer-events-none absolute inset-0 z-20 mx-auto flex max-w-[1360px] flex-col items-center justify-between px-5 pb-7 pt-[88px] text-center sm:px-8 sm:pb-9 sm:pt-[102px] lg:px-10"
          >
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2.5 text-xs font-medium">
                <span className="font-mono text-[#0A0A0A]/40 tabular-nums">05 / 08</span>
                <span className="text-[#F05A1A]">Erovoutika Hardware Fleet</span>
              </div>
              <h2 className="mt-2 font-display text-2xl font-medium leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-4xl">
                Engineered in Makati. Built to compete.
              </h2>
              <p className="mx-auto mt-2.5 max-w-lg text-sm leading-[1.55] text-[#52525B] sm:text-[15px]">
                E-LineBot, E-SoccerBot, E-MEGA SUMO, ERO-MAZEBOT, and E-Archery — real autonomous
                platforms programmed by students across the Philippines.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-[#0A0A0A]/8 bg-[#F4F4F5]/90 px-3 py-1.5 backdrop-blur-md">
              {PARADE_ORDER.map((item, idx) => {
                const isActive = idx === activeParadeIdx;
                return (
                  <span
                    key={item.id}
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors duration-200 ${
                      isActive ? 'bg-[#0A0A0A] text-white' : 'text-[#52525B]'
                    }`}
                  >
                    {item.label}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* CHAPTER 6: Hero 3D Car 180° Orbit — National Arenas (Left White Space) */}
        {arenasOpacity > 0.01 && (
          <div
            style={{ opacity: arenasOpacity }}
            className="pointer-events-none absolute inset-0 z-20 mx-auto flex max-w-[1360px] items-start px-5 pt-24 sm:items-center sm:px-8 sm:pt-0 lg:px-10"
          >
            <div className="max-w-md">
              <div className="flex items-center gap-2.5 text-xs font-medium">
                <span className="font-mono text-[#0A0A0A]/40 tabular-nums">06 / 08</span>
                <span className="text-[#F05A1A]">National arenas</span>
              </div>
              <h2 className="mt-2.5 font-display text-2xl font-medium leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-4xl">
                Robolutions, ERamps &amp; CRABS
              </h2>
              <p className="mt-3.5 text-sm leading-[1.55] text-[#52525B] sm:text-[15px]">
                Every year, student teams bring their custom-tuned line followers, sumo bots, and
                soccer robots onto live national competition mats across 20+ official categories.
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-medium text-[#0A0A0A]">
                <span className="rounded-full border border-[#0A0A0A]/8 bg-[#F4F4F5] px-3 py-1">
                  Line Tracing
                </span>
                <span className="rounded-full border border-[#0A0A0A]/8 bg-[#F4F4F5] px-3 py-1">
                  Autonomous Sumo
                </span>
                <span className="rounded-full border border-[#0A0A0A]/8 bg-[#F4F4F5] px-3 py-1">
                  Robot Soccer
                </span>
              </div>
            </div>
          </div>
        )}

        {/* CHAPTER 7: Obsidian Contrast Band — Impact & Accreditations (Right Negative Space) */}
        {impactOpacity > 0.01 && (
          <div
            style={{ opacity: impactOpacity }}
            className="pointer-events-none absolute inset-0 z-20 mx-auto flex max-w-[1360px] items-end justify-end px-5 pb-10 sm:items-center sm:px-8 sm:pb-0 lg:px-10"
          >
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-black/70 p-5 backdrop-blur-md sm:border-transparent sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
              <div className="flex items-center gap-2.5 text-xs font-medium">
                <span className="font-mono text-white/45 tabular-nums">07 / 08</span>
                <span className="text-[#F05A1A]">Verified credentials &amp; reach</span>
              </div>
              <h2 className="mt-2.5 font-display text-2xl font-medium leading-[1.04] tracking-[-0.035em] text-white sm:text-4xl">
                Trusted by schools and employers nationwide
              </h2>
              <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 border-t border-white/15 pt-5">
                {IMPACT_STATS.map((s) => (
                  <div key={s.value}>
                    <dt className="font-display text-lg font-medium tracking-tight text-white tabular-nums sm:text-2xl">
                      {s.value}
                    </dt>
                    <dd className="mt-1 text-xs leading-snug text-white/70">
                      {s.label}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        )}

        {/* CHAPTER 8: Avelon 5-Module Interactive 3D Fleet & Yanshee Bento Bar */}
        {bentoReveal > 0.01 && (
          <div
            style={{
              opacity: bentoReveal,
              transform: `translate3d(0, ${((1 - bentoReveal) * 32).toFixed(1)}px, 0)`,
            }}
            className="pointer-events-none absolute inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[1360px] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-6 lg:px-10"
          >
            <div className="pointer-events-auto grid grid-cols-1 gap-2.5 md:grid-cols-[56px_minmax(0,1fr)_auto_auto_56px] md:items-stretch">
              <button
                type="button"
                aria-label="Previous 3D robot model"
                onClick={() => handleStepShowcaseModel(-1)}
                className="hidden cursor-pointer items-center justify-center rounded-2xl border border-[#0A0A0A]/8 bg-[#F4F4F5] text-[#0A0A0A] transition-colors hover:bg-[#E4E4E7] active:scale-[0.98] md:flex"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.75} />
              </button>

              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#0A0A0A]/8 bg-[#F4F4F5] p-4 sm:flex-row sm:items-end sm:p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-xl font-medium tracking-[-0.025em] text-[#0A0A0A] sm:text-2xl">
                      {activeShowcase.name}
                    </h2>
                    <span className="rounded-full bg-[#E4E4E7] px-2.5 py-0.5 text-xs font-medium text-[#3F3F46]">
                      {activeShowcase.tag}
                    </span>
                  </div>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#52525B] sm:text-sm">
                    {activeShowcase.summary}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous 3D robot model"
                    onClick={() => handleStepShowcaseModel(-1)}
                    className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl bg-[#E4E4E7] text-[#0A0A0A] md:hidden"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next 3D robot model"
                    onClick={() => handleStepShowcaseModel(1)}
                    className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl bg-[#E4E4E7] text-[#0A0A0A] md:hidden"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpecsOpen(true)}
                    className="inline-flex h-11 min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-[#E4E4E7] px-4 text-xs font-medium text-[#0A0A0A] transition-colors hover:bg-[#D4D4D8] sm:h-9 sm:min-h-0"
                  >
                    Specifications
                  </button>
                </div>
              </div>

              <div className="hidden flex-col items-center justify-center gap-2 rounded-2xl border border-[#0A0A0A]/8 bg-[#F4F4F5] px-5 py-4 md:flex">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E4E4E7] px-3 py-1 text-xs font-medium text-[#0A0A0A]">
                  <MapPin className="h-3 w-3 text-[#F05A1A]" />
                  <span>Philippines</span>
                </span>
                <span className="rounded-full bg-[#E4E4E7] px-3 py-1 text-xs font-medium text-[#52525B] tabular-nums">
                  {selectedModelIdx + 1} / {SHOWCASE_MODELS.length} Models
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#0A0A0A]/8 bg-[#F4F4F5] px-5 py-3.5 md:flex-col md:justify-center md:gap-2">
                <div className="text-left md:text-center">
                  <div className="text-xs font-medium text-[#52525B]">Start learning</div>
                  <div className="font-display text-lg font-medium tracking-tight text-[#0A0A0A] sm:text-xl">
                    Free Trial
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="enter-eira-bento"
                  onClick={handleEnter}
                  className="inline-flex h-11 min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0A0A0A] px-5 text-xs font-medium text-white transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#27272A] active:translate-y-0 sm:h-10 sm:min-h-0"
                >
                  <span>Enter EIRA</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                aria-label="Next 3D robot model"
                onClick={() => handleStepShowcaseModel(1)}
                className="hidden cursor-pointer items-center justify-center rounded-2xl border border-[#0A0A0A]/8 bg-[#F4F4F5] text-[#0A0A0A] transition-colors hover:bg-[#E4E4E7] active:scale-[0.98] md:flex"
              >
                <ChevronRight className="h-5 w-5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Dynamic Specifications Sheet Modal for Active Model */}
      {specsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activeShowcase.name} specifications`}
          onClick={() => setSpecsOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 backdrop-blur-xs sm:items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 text-[#0A0A0A] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-medium tracking-tight">
                  {activeShowcase.name}
                </h3>
                <p className="mt-0.5 text-xs text-[#71717A]">
                  Erovoutika International Robotics Academy
                </p>
              </div>
              <button
                type="button"
                aria-label="Close specifications"
                onClick={() => setSpecsOpen(false)}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-[#F4F4F5] text-[#0A0A0A] hover:bg-[#E4E4E7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-5 divide-y divide-[#E4E4E7] border-y border-[#E4E4E7]">
              {activeShowcase.specs.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-4 py-3 text-xs sm:text-sm">
                  <dt className="text-[#71717A]">{row.label}</dt>
                  <dd className="text-right font-medium text-[#0A0A0A]">{row.value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setSpecsOpen(false)}
                className="h-10 cursor-pointer rounded-xl bg-[#F4F4F5] px-4 text-xs font-medium text-[#0A0A0A] hover:bg-[#E4E4E7]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setSpecsOpen(false);
                  handleEnter();
                }}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-[#0A0A0A] px-5 text-xs font-medium text-white hover:bg-[#27272A]"
              >
                <span>Enter EIRA</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
