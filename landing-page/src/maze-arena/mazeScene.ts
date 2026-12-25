import * as THREE from 'three';
import { loadCachedGlbScene } from '../shared/sharedDracoLoader';
import type {
  MazeBotState,
  MazeData,
  MazeOptions,
  MazeRobotModel,
  SensorReading,
} from './types';
import type { BroadcastCameraOverride } from '../shared/cinematics';

const C = {
  bg: 0x010205,
  wallBase: 0x253142,
  wallTrim: 0x38485e,
  wallGodKnown: 0x263649,
  wallGodUnknown: 0x16202f,
  wallGodTrimKnown: 0x06b6d4,
  wallGodTrimUnknown: 0x334155,
  bodyAtmo: 0xdbeafe,
  bodyAtmoBoost: 0xf59e0b,
  emerald: 0x10b981,
  amber: 0xf59e0b,
  orange: 0xf05a1a,
  white: 0xe2e8f0,
};

const ROBOT_WIDTH_M = 0.155;
const GLB_WHEEL_RADIUS_LOCAL = 0.0172;
const WHEEL_HALF_TRACK_M = 0.068;
const FALLBACK_WHEEL_RADIUS_M = 0.025;
const WALL_HEIGHT = 0.4;
const WALL_THICK = 0.018;
const BLIND_BG = 0x010205;
const WALL_INDEX_PAD_M = 0.02;
const WALL_LOCAL_QUERY_R_M = 2.2;
const BLIND_WALL_QUERY_R_M = 0.55;
const BLIND_WALL_VIS_R_M = 0.31;
const BLIND_WALL_VIS_R_SQ = BLIND_WALL_VIS_R_M * BLIND_WALL_VIS_R_M;
const TOTAL_BLACKOUT_WALL_QUERY_R_M = 0.40;
const TOTAL_BLACKOUT_WALL_VIS_R_M = 0.22;
const TOTAL_BLACKOUT_WALL_VIS_R_SQ = TOTAL_BLACKOUT_WALL_VIS_R_M * TOTAL_BLACKOUT_WALL_VIS_R_M;
const BLIND_FINISH_DIST_M = 0.35;
const CHASE_BACK_M = 0.48;
const CHASE_HEIGHT_M = 0.24;
const CHASE_MAX_HEIGHT_M = 0.29;
const CHASE_MIN_BACK_M = 0.18;
const CHASE_WALL_PAD_M = 0.045;
const CHASE_LOOK_FORWARD_M = 0.40;
const CHASE_LOOK_Y_M = -0.045;
const CHASE_FOV = 58;
const CHASE_BOOST_FOV = 64;
const DEFAULT_FOV = 50;
const FLOOR_SIZE_M = 24;
const FLOOR_TEX_REPEAT = 30;
const ATMO_DIST_NORMAL_M = 1.55;
const ATMO_DIST_BOOST_M = 1.90;
const ATMO_INTENSITY_NORMAL = 2.4;
const ATMO_INTENSITY_BOOST = 3.0;
const ATMO_DECAY = 1.75;
const PERF_SLOW_DT_S = 0.028;
const PERF_SLOW_HOLD_S = 2.0;
const SHAKE_DURATION_S = 0.18;
const SONAR_ECHO_MS = 600;
const MAX_TRAIL_INSTANCES = 240;

export interface MazeSceneController {
  loadMaze(maze: MazeData): void;
  setOptions(opts: Partial<MazeOptions>): void;
  setRevealAll(reveal: boolean): void;
  setCinematicOverride(override: BroadcastCameraOverride | null): void;
  /** lastHitTimes uses the performance.now() clock (ms). */
  updateFrame(
    state: MazeBotState,
    sensors: SensorReading[],
    discoveredWallIds: ReadonlySet<string> | Iterable<string>,
    lastHitTimes: Record<string, number>,
    finishDiscovered: boolean,
    trail: Array<{ x: number; z: number }>,
    dt: number,
    bumpedThisStep?: boolean,
  ): void;
  resize(): void;
  dispose(): void;
}

type WallMatMode = 'normal' | 'godKnown' | 'godUnknown' | 'echoHot' | 'echoMid' | 'echoFade';

interface WallVisual {
  idx: number;
  id: string;
  group: THREE.Group;
  face: THREE.Mesh;
  edge: THREE.Mesh;
  matMode: WallMatMode;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  cx: number;
  cz: number;
  halfLen: number;
}

const DEFAULT_BODY_COLOR = '#181c24';

const DEFAULT_OPTIONS: MazeOptions = {
  robotModel: 'v2',
  cameraMode: 'chase',
  controlMode: 'car',
  speedLevel: 5,
  sensorRangeCm: 80,
  soundFx: true,
  visionMode: 'blind',
  bodyColor: DEFAULT_BODY_COLOR,
};

function pointSegDistSq(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): number {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-12) {
    const dx = px - x1;
    const dz = pz - z1;
    return dx * dx + dz * dz;
  }
  let t = ((px - x1) * vx + (pz - z1) * vz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const dx = px - (x1 + t * vx);
  const dz = pz - (z1 + t * vz);
  return dx * dx + dz * dz;
}

function createConcreteFloorTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  // Pitch-dark matte concrete micro-grain (#05070b base, zero grid lines).
  let seed = 0x51a7f3;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    const coarse = (rand() - 0.5) * 8;
    const fine = (rand() - 0.5) * 6;
    const n = coarse + fine;
    d[idx] = Math.min(255, Math.max(0, 5 + n));
    d[idx + 1] = Math.min(255, Math.max(0, 7 + n * 1.1));
    d[idx + 2] = Math.min(255, Math.max(0, 11 + n * 1.25));
    d[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  // Broad organic mottling patches so movement reads smoothly inside the atmosphere pool.
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 16 + rand() * 34;
    const light = rand() > 0.45;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, light ? 'rgba(26, 36, 52, 0.22)' : 'rgba(1, 2, 5, 0.30)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(FLOOR_TEX_REPEAT, FLOOR_TEX_REPEAT);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createWallNoiseTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;

  // Neutral high-value noise so MeshStandardMaterial.color (#1b2432) stays rich, not double-darkened.
  let seed = 0x2f91c4;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < h; y++) {
    // Subtle vertical grime near bottom of wall (horror wear).
    const baseFade = 0.78 + 0.22 * (1 - Math.pow(y / h, 2.2));
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const g = (212 + (rand() - 0.5) * 46) * baseFade;
      const v = Math.min(255, Math.max(0, g));
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = Math.min(255, v * 1.03);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  for (let i = 0; i < 24; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 10 + rand() * 24;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(30, 41, 59, 0.22)');
    grad.addColorStop(1, 'rgba(30, 41, 59, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createMazeScene(
  container: HTMLElement,
  initialOptions: Partial<MazeOptions> = {},
): MazeSceneController {
  let options: MazeOptions = { ...DEFAULT_OPTIONS, ...initialOptions };
  let revealAll = false;
  let disposed = false;
  let maze: MazeData | null = null;

  let currentPixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
  let perfDropped = currentPixelRatio <= 1.0;
  let smoothedDt = 0.016;
  let slowAccumS = 0;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(currentPixelRatio);
  renderer.setClearColor(C.bg, 1);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.bg);
  const normalFog = new THREE.Fog(C.bg, 0.30, 1.92);
  const godFog = new THREE.Fog(C.bg, 4.0, 22.0);
  scene.fog = normalFog;

  const initialFov = options.cameraMode === 'chase' ? CHASE_FOV : DEFAULT_FOV;
  const camera = new THREE.PerspectiveCamera(initialFov, 1, 0.03, 60);
  camera.position.set(0, CHASE_HEIGHT_M, -CHASE_BACK_M);

  // ---- pitch-dark matte industrial concrete floor (unified Phong lighting)
  const floorTex = createConcreteFloorTexture();
  const floorMat = new THREE.MeshPhongMaterial({
    color: 0xffffff,
    map: floorTex,
    shininess: 3,
    specular: 0x0b1220,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR_SIZE_M, FLOOR_SIZE_M), floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // ---- unified low-pass lighting rig: 1 ambient light + 1 dynamic point light
  const ambientLight = new THREE.AmbientLight(0x334155, 0.30);
  scene.add(ambientLight);

  // Single dynamic radial body atmosphere light centered on the robot.
  const bodyAtmoLight = new THREE.PointLight(
    C.bodyAtmo,
    ATMO_INTENSITY_NORMAL,
    ATMO_DIST_NORMAL_M,
    ATMO_DECAY,
  );
  scene.add(bodyAtmoLight);
  const cAtmoNormal = new THREE.Color(C.bodyAtmo);
  const cAtmoBoost = new THREE.Color(C.bodyAtmoBoost);

  // ---- robot
  const robotPivot = new THREE.Group();
  scene.add(robotPivot);

  // Soft radial atmospheric boost underglow sitting flat under the robot.
  const boostGlowCanvas = document.createElement('canvas');
  boostGlowCanvas.width = boostGlowCanvas.height = 128;
  {
    const g = boostGlowCanvas.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 160, 72, 0.95)');
    grad.addColorStop(0.38, 'rgba(240, 90, 26, 0.52)');
    grad.addColorStop(0.72, 'rgba(240, 90, 26, 0.16)');
    grad.addColorStop(1, 'rgba(240, 90, 26, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const boostGlowTex = new THREE.CanvasTexture(boostGlowCanvas);
  boostGlowTex.colorSpace = THREE.SRGBColorSpace;
  const boostRingMat = new THREE.MeshBasicMaterial({
    map: boostGlowTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const boostRing = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), boostRingMat);
  boostRing.rotation.x = -Math.PI / 2;
  boostRing.position.y = 0.005;
  boostRing.visible = false;
  robotPivot.add(boostRing);

  const fallback = new THREE.Group();
  const fallbackLeftWheelPivot = new THREE.Group();
  const fallbackRightWheelPivot = new THREE.Group();
  const fallbackBodyMat = new THREE.MeshStandardMaterial({
    color: options.bodyColor ?? DEFAULT_BODY_COLOR,
    roughness: 0.45,
    metalness: 0.12,
  });
  {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(ROBOT_WIDTH_M - 0.032, 0.045, 0.165),
      fallbackBodyMat,
    );
    body.position.y = 0.04;
    const nose = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.028, 0.028),
      new THREE.MeshStandardMaterial({ color: C.white, roughness: 0.4 }),
    );
    nose.position.set(0, 0.05, -0.088); // front is local -Z

    const wheelGeo = new THREE.CylinderGeometry(FALLBACK_WHEEL_RADIUS_M, FALLBACK_WHEEL_RADIUS_M, 0.018, 16);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const leftMesh = new THREE.Mesh(wheelGeo, wheelMat);
    leftMesh.rotation.z = Math.PI / 2;
    fallbackLeftWheelPivot.position.set(-WHEEL_HALF_TRACK_M, FALLBACK_WHEEL_RADIUS_M, 0.01);
    fallbackLeftWheelPivot.add(leftMesh);

    const rightMesh = new THREE.Mesh(wheelGeo.clone(), wheelMat.clone());
    rightMesh.rotation.z = Math.PI / 2;
    fallbackRightWheelPivot.position.set(WHEEL_HALF_TRACK_M, FALLBACK_WHEEL_RADIUS_M, 0.01);
    fallbackRightWheelPivot.add(rightMesh);

    fallback.add(body, nose, fallbackLeftWheelPivot, fallbackRightWheelPivot);
  }
  robotPivot.add(fallback);
  let robotModelRoot: THREE.Object3D | null = null;
  let modelLeftWheel: THREE.Object3D | null = null;
  let modelRightWheel: THREE.Object3D | null = null;
  let chassisMats: THREE.MeshStandardMaterial[] = [];
  let scaledWheelRadius = FALLBACK_WHEEL_RADIUS_M;

  const applyBodyColor = (hex: string | undefined) => {
    const clean = hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : DEFAULT_BODY_COLOR;
    fallbackBodyMat.color.set(clean);
    for (const mat of chassisMats) {
      mat.color.set(clean);
      mat.needsUpdate = true;
    }
  };

  let loadToken = 0;

  const loadRobot = (model: MazeRobotModel) => {
    const token = ++loadToken;
    const url = `${import.meta.env.BASE_URL}robots/e-mazebot-${model}.glb`;
    void loadCachedGlbScene(url).then(
      (root) => {
        if (disposed || token !== loadToken) {
          disposeObject(root);
          return;
        }
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const width = Math.max(size.x, 1e-6);
        const k = ROBOT_WIDTH_M / width;
        root.scale.multiplyScalar(k);
        const box2 = new THREE.Box3().setFromObject(root);
        const center = box2.getCenter(new THREE.Vector3());
        root.position.x -= center.x;
        root.position.z -= center.z;
        root.position.y -= box2.min.y;

        let foundL: THREE.Object3D | null = null;
        let foundR: THREE.Object3D | null = null;
        const nextChassisMats: THREE.MeshStandardMaterial[] = [];
        root.traverse((obj) => {
          if (!foundL && /wheel_l$/i.test(obj.name)) foundL = obj;
          else if (!foundR && /wheel_r$/i.test(obj.name)) foundR = obj;
          if (!(obj instanceof THREE.Mesh)) return;
          // Restrict color swap STRICTLY to the black PLA chassis body mesh (never motors, sensors, wheels, PCB, or wires).
          const isChassisNode =
            /chassis/i.test(obj.name) || /chassis/i.test(obj.parent?.name ?? '');
          if (!isChassisNode) return;
          const cloneIfBlackPla = (m: THREE.Material): THREE.Material => {
            if (m instanceof THREE.MeshStandardMaterial && m.name === 'MAT_Maze_Black_PLA') {
              const cloned = m.clone();
              nextChassisMats.push(cloned);
              return cloned;
            }
            return m;
          };
          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map(cloneIfBlackPla);
          } else if (obj.material) {
            obj.material = cloneIfBlackPla(obj.material);
          }
        });

        const wrapper = new THREE.Group();
        wrapper.add(root);
        if (robotModelRoot) {
          robotPivot.remove(robotModelRoot);
          disposeObject(robotModelRoot);
        }
        robotModelRoot = wrapper;
        modelLeftWheel = foundL;
        modelRightWheel = foundR;
        chassisMats = nextChassisMats;
        scaledWheelRadius = Math.max(0.005, GLB_WHEEL_RADIUS_LOCAL * k);
        applyBodyColor(options.bodyColor);
        robotPivot.add(wrapper);
        fallback.visible = false;
      },
      () => {
        /* offline: keep procedural fallback */
      },
    );
  };
  loadRobot(options.robotModel);

  // ---- walls (2 shared opaque Phong materials + 4 shared God View materials)
  const wallTex = createWallNoiseTexture();
  const wallFaceMat = new THREE.MeshPhongMaterial({
    color: C.wallBase,
    map: wallTex,
    shininess: 0,
    specular: 0x000000,
  });
  const wallTrimMat = new THREE.MeshPhongMaterial({
    color: C.wallTrim,
    shininess: 14,
    specular: 0x1e293b,
  });
  const godKnownFaceMat = new THREE.MeshPhongMaterial({
    color: C.wallGodKnown,
    map: wallTex,
    emissive: 0x0a1c2e,
    emissiveIntensity: 0.4,
    shininess: 6,
    specular: 0x111827,
    transparent: true,
    opacity: 0.85,
    depthWrite: true,
  });
  const godKnownTrimMat = new THREE.MeshPhongMaterial({
    color: C.wallGodTrimKnown,
    emissive: 0x0891b2,
    emissiveIntensity: 0.4,
    shininess: 14,
    specular: 0x06b6d4,
    transparent: true,
    opacity: 0.92,
    depthWrite: true,
  });
  const godUnknownFaceMat = new THREE.MeshPhongMaterial({
    color: C.wallGodUnknown,
    map: wallTex,
    emissive: 0x060b12,
    emissiveIntensity: 0.14,
    shininess: 4,
    specular: 0x0b1220,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const godUnknownTrimMat = new THREE.MeshPhongMaterial({
    color: C.wallGodTrimUnknown,
    shininess: 8,
    specular: 0x1e293b,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  // Shared 3-tier sonar wall echo materials (cyan -> cyan-amber -> warm amber decay over 0.6s, zero cloning)
  const echoHotFaceMat = new THREE.MeshPhongMaterial({
    color: C.wallBase,
    map: wallTex,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.72,
    shininess: 10,
    specular: 0x22d3ee,
  });
  const echoHotTrimMat = new THREE.MeshPhongMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 0.95,
    shininess: 18,
    specular: 0x67e8f9,
  });
  const echoMidFaceMat = new THREE.MeshPhongMaterial({
    color: C.wallBase,
    map: wallTex,
    emissive: 0x0e7490,
    emissiveIntensity: 0.42,
    shininess: 6,
    specular: 0x06b6d4,
  });
  const echoMidTrimMat = new THREE.MeshPhongMaterial({
    color: 0x38bdf8,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.55,
    shininess: 14,
    specular: 0xf59e0b,
  });
  const echoFadeFaceMat = new THREE.MeshPhongMaterial({
    color: C.wallBase,
    map: wallTex,
    emissive: 0x92400e,
    emissiveIntensity: 0.22,
    shininess: 4,
    specular: 0x78350f,
  });
  const echoFadeTrimMat = new THREE.MeshPhongMaterial({
    color: C.wallTrim,
    emissive: 0xd97706,
    emissiveIntensity: 0.28,
    shininess: 10,
    specular: 0x92400e,
  });

  const wallRoot = new THREE.Group();
  scene.add(wallRoot);
  let wallVisuals: WallVisual[] = [];
  const activeVisibleWalls = new Set<WallVisual>();
  const faceGeo = new THREE.BoxGeometry(1, WALL_HEIGHT, WALL_THICK);
  const edgeGeo = new THREE.BoxGeometry(1, 0.012, WALL_THICK + 0.006);

  // Lightweight vertical corner posts (single InstancedMesh at every grid vertex with >=1 wall)
  const cornerPostGeo = new THREE.BoxGeometry(
    WALL_THICK + 0.008,
    WALL_HEIGHT + 0.014,
    WALL_THICK + 0.008,
  );
  const cornerPostMat = new THREE.MeshPhongMaterial({
    color: 0x475569,
    emissive: 0x0c2438,
    emissiveIntensity: 0.35,
    shininess: 16,
    specular: 0x38bdf8,
  });
  let cornerPostsMesh: THREE.InstancedMesh | null = null;

  // Pooled 3D breadcrumb trail (single InstancedMesh, capped at 240 instances, fading with age)
  const trailChevronShape = new THREE.Shape();
  trailChevronShape.moveTo(0, 0.022);
  trailChevronShape.lineTo(0.016, -0.012);
  trailChevronShape.lineTo(0, -0.004);
  trailChevronShape.lineTo(-0.016, -0.012);
  trailChevronShape.closePath();
  const trailGeo = new THREE.ShapeGeometry(trailChevronShape);
  trailGeo.rotateX(-Math.PI / 2);
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const trailMesh = new THREE.InstancedMesh(trailGeo, trailMat, MAX_TRAIL_INSTANCES);
  trailMesh.count = 0;
  trailMesh.frustumCulled = false;
  scene.add(trailMesh);
  const trailDummy = new THREE.Object3D();
  const trailColorOld = new THREE.Color(0x0b3a4a);
  const trailColorNew = new THREE.Color(0x22d3ee);
  const trailColorTmp = new THREE.Color();
  let lastTrailLen = -1;
  let lastTrailEndX = NaN;
  let lastTrailEndZ = NaN;

  // Uniform spatial wall grid for O(local) visibility culling and camera wall-clip checks.
  let gridCellSize = 0.4;
  let gridCols = 1;
  let gridRows = 1;
  let gridOriginX = 0;
  let gridOriginZ = 0;
  let wallGrid: WallVisual[][] = [[]];
  let overflowWalls: WallVisual[] = [];
  let wallStamp = new Int32Array(0);
  let visStamp = new Int32Array(0);
  let stampCounter = 0;

  const toCol = (x: number): number => {
    const c = Math.floor((x - gridOriginX) / gridCellSize);
    return c < 0 ? 0 : c >= gridCols ? gridCols - 1 : c;
  };
  const toRow = (z: number): number => {
    const r = Math.floor((z - gridOriginZ) / gridCellSize);
    return r < 0 ? 0 : r >= gridRows ? gridRows - 1 : r;
  };
  const nextStamp = (): number => {
    if (stampCounter === 0x7fffffff) {
      wallStamp.fill(0);
      visStamp.fill(0);
      stampCounter = 1;
      return 1;
    }
    return ++stampCounter;
  };

  const castRaySpatial = (
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    maxDist: number,
  ): number => {
    const ex = ox + dx * maxDist;
    const ez = oz + dz * maxDist;
    const c0 = toCol(Math.min(ox, ex));
    const c1 = toCol(Math.max(ox, ex));
    const r0 = toRow(Math.min(oz, ez));
    const r1 = toRow(Math.max(oz, ez));
    const stamp = nextStamp();
    let closest = maxDist;

    const testWall = (v: WallVisual) => {
      if (wallStamp[v.idx] === stamp) return;
      wallStamp[v.idx] = stamp;
      const sx = v.x2 - v.x1;
      const sz = v.z2 - v.z1;
      const denom = dx * sz - dz * sx;
      if (Math.abs(denom) < 1e-8) return;
      const qpx = v.x1 - ox;
      const qpz = v.z1 - oz;
      const t = (qpx * sz - qpz * sx) / denom;
      if (t < 0 || t >= closest) return;
      const u = (qpx * dz - qpz * dx) / denom;
      if (u >= 0 && u <= 1) closest = t;
    };

    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * gridCols;
      for (let c = c0; c <= c1; c++) {
        const bucket = wallGrid[rowOffset + c];
        for (let k = 0; k < bucket.length; k++) testWall(bucket[k]);
      }
    }
    for (let k = 0; k < overflowWalls.length; k++) testWall(overflowWalls[k]);
    return closest;
  };

  // ---- finish
  const finishGroup = new THREE.Group();
  scene.add(finishGroup);
  const finishMats: THREE.MeshBasicMaterial[] = [];
  let beacon: THREE.Mesh | null = null;
  let beaconMat: THREE.MeshBasicMaterial | null = null;
  let beaconCore: THREE.Mesh | null = null;
  let beaconCoreMat: THREE.MeshBasicMaterial | null = null;

  const clearFinish = () => {
    finishGroup.children.slice().forEach((c) => {
      finishGroup.remove(c);
      disposeObject(c);
    });
    finishMats.length = 0;
    beacon = null;
    beaconMat = null;
    beaconCore = null;
    beaconCoreMat = null;
  };

  // ---- camera follow state
  const camPos = new THREE.Vector3(0, CHASE_HEIGHT_M, -CHASE_BACK_M);
  const camLook = new THREE.Vector3();
  const followPos = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const cinFollowPos = new THREE.Vector3();
  const cinLookTarget = new THREE.Vector3();
  let cinematicOverride: BroadcastCameraOverride | null = null;
  let prevCinematicMode: BroadcastCameraOverride['mode'] | null = null;
  let firstFrame = true;
  let clock = 0;
  let boostGlow = 0;
  let shakeTimeLeft = 0;
  const shakeOffset = new THREE.Vector3();

  const resize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const buildWalls = (m: MazeData) => {
    wallRoot.children.slice().forEach((c) => wallRoot.remove(c));
    wallVisuals = [];
    activeVisibleWalls.clear();
    if (cornerPostsMesh) {
      scene.remove(cornerPostsMesh);
      cornerPostsMesh.dispose();
      cornerPostsMesh = null;
    }
    trailMesh.count = 0;
    lastTrailLen = -1;
    lastTrailEndX = NaN;
    lastTrailEndZ = NaN;

    const vertexMap = new Map<string, { x: number; z: number }>();
    const addVertex = (vx: number, vz: number) => {
      const key = `${Math.round(vx * 1000)}_${Math.round(vz * 1000)}`;
      if (!vertexMap.has(key)) vertexMap.set(key, { x: vx, z: vz });
    };

    gridCellSize = Math.max(1e-3, m.cellSize);
    gridCols = Math.max(1, m.cols);
    gridRows = Math.max(1, m.rows);
    gridOriginX = -m.width / 2;
    gridOriginZ = -m.height / 2;
    wallGrid = Array.from({ length: gridCols * gridRows }, () => []);
    overflowWalls = [];
    wallStamp = new Int32Array(m.walls.length);
    visStamp = new Int32Array(m.walls.length);
    stampCounter = 0;

    const minGridX = gridOriginX - WALL_INDEX_PAD_M;
    const maxGridX = gridOriginX + gridCols * gridCellSize + WALL_INDEX_PAD_M;
    const minGridZ = gridOriginZ - WALL_INDEX_PAD_M;
    const maxGridZ = gridOriginZ + gridRows * gridCellSize + WALL_INDEX_PAD_M;

    for (let i = 0; i < m.walls.length; i++) {
      const w = m.walls[i];
      addVertex(w.x1, w.z1);
      addVertex(w.x2, w.z2);
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const segLen = Math.hypot(dx, dz);
      const len = segLen + WALL_THICK;
      const cx = (w.x1 + w.x2) * 0.5;
      const cz = (w.z1 + w.z2) * 0.5;
      const group = new THREE.Group();
      group.position.set(cx, 0, cz);
      group.rotation.y = Math.atan2(-dz, dx);
      const face = new THREE.Mesh(faceGeo, wallFaceMat);
      face.scale.x = len;
      face.position.y = WALL_HEIGHT / 2;
      const edge = new THREE.Mesh(edgeGeo, wallTrimMat);
      edge.scale.x = len;
      edge.position.y = WALL_HEIGHT;
      group.add(face, edge);
      group.visible = false;
      wallRoot.add(group);
      const visual: WallVisual = {
        idx: i,
        id: w.id,
        group,
        face,
        edge,
        matMode: 'normal',
        x1: w.x1,
        z1: w.z1,
        x2: w.x2,
        z2: w.z2,
        cx,
        cz,
        halfLen: segLen * 0.5,
      };
      wallVisuals.push(visual);

      const minX = Math.min(w.x1, w.x2) - WALL_INDEX_PAD_M;
      const maxX = Math.max(w.x1, w.x2) + WALL_INDEX_PAD_M;
      const minZ = Math.min(w.z1, w.z2) - WALL_INDEX_PAD_M;
      const maxZ = Math.max(w.z1, w.z2) + WALL_INDEX_PAD_M;
      if (maxX < minGridX || minX > maxGridX || maxZ < minGridZ || minZ > maxGridZ) {
        overflowWalls.push(visual);
      } else {
        const c0 = toCol(minX);
        const c1 = toCol(maxX);
        const r0 = toRow(minZ);
        const r1 = toRow(maxZ);
        for (let r = r0; r <= r1; r++) {
          const rowOffset = r * gridCols;
          for (let c = c0; c <= c1; c++) {
            wallGrid[rowOffset + c].push(visual);
          }
        }
      }
    }

    if (vertexMap.size > 0) {
      const posts = new THREE.InstancedMesh(cornerPostGeo, cornerPostMat, vertexMap.size);
      const dummy = new THREE.Object3D();
      let idx = 0;
      for (const v of vertexMap.values()) {
        dummy.position.set(v.x, (WALL_HEIGHT + 0.014) * 0.5, v.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(idx++, dummy.matrix);
      }
      posts.instanceMatrix.needsUpdate = true;
      posts.frustumCulled = false;
      cornerPostsMesh = posts;
      scene.add(posts);
    }
  };

  const buildFinish = (m: MazeData) => {
    clearFinish();
    const r = m.finish.radius;
    const segs = 24;
    for (let ring = 0; ring < 2; ring++) {
      const inner = r * (ring === 0 ? 0.55 : 0.1);
      const outer = r * (ring === 0 ? 1 : 0.55);
      for (let i = 0; i < segs; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: (i + ring) % 2 === 0 ? C.emerald : C.amber,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const geo = new THREE.RingGeometry(
          inner,
          outer,
          1,
          1,
          (i / segs) * Math.PI * 2,
          (Math.PI * 2) / segs,
        );
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.004;
        finishGroup.add(mesh);
        finishMats.push(mat);
      }
    }
    beaconMat = new THREE.MeshBasicMaterial({
      color: C.emerald,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.06, 1.35, 16, 1, true),
      beaconMat,
    );
    beacon.position.y = 0.675;
    finishGroup.add(beacon);

    beaconCoreMat = new THREE.MeshBasicMaterial({
      color: C.amber,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    beaconCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.022, 1.35, 12, 1, true),
      beaconCoreMat,
    );
    beaconCore.position.y = 0.675;
    finishGroup.add(beaconCore);

    finishGroup.position.set(m.finish.x, 0, m.finish.z);
  };

  const applyRevealLighting = (): { isBlind: boolean; isTotalBlackout: boolean } => {
    const visionMode = options.visionMode ?? 'blind';
    const isTotalBlackout = !revealAll && visionMode === 'total-blackout';
    const isBlind = !revealAll && visionMode === 'blind';
    if (revealAll) {
      if (scene.fog !== godFog) scene.fog = godFog;
      (scene.background as THREE.Color).setHex(C.bg);
      ambientLight.intensity = 1.15;
    } else if (isTotalBlackout) {
      if (scene.fog !== normalFog) scene.fog = normalFog;
      (scene.background as THREE.Color).setHex(BLIND_BG);
      normalFog.color.setHex(BLIND_BG);
      ambientLight.intensity = 0.04;
    } else if (isBlind) {
      if (scene.fog !== normalFog) scene.fog = normalFog;
      (scene.background as THREE.Color).setHex(BLIND_BG);
      normalFog.color.setHex(BLIND_BG);
      ambientLight.intensity = 0.08;
    } else {
      if (scene.fog !== normalFog) scene.fog = normalFog;
      (scene.background as THREE.Color).setHex(C.bg);
      normalFog.color.setHex(C.bg);
      ambientLight.intensity = 0.30;
    }
    return { isBlind, isTotalBlackout };
  };

  const controller: MazeSceneController = {
    loadMaze(m) {
      maze = m;
      buildWalls(m);
      buildFinish(m);
      firstFrame = true;
    },
    setOptions(opts) {
      const prevModel = options.robotModel;
      const prevBody = options.bodyColor;
      options = { ...options, ...opts };
      if (options.robotModel !== prevModel) loadRobot(options.robotModel);
      if (options.bodyColor !== prevBody) applyBodyColor(options.bodyColor);
    },
    setRevealAll(reveal) {
      revealAll = reveal;
      applyRevealLighting();
    },
    setCinematicOverride(override) {
      cinematicOverride = override;
    },
    updateFrame(
      state,
      _sensors,
      discoveredWallIds,
      lastHitTimes,
      finishDiscovered,
      trail,
      dt,
      bumpedThisStep,
    ) {
      if (disposed) return;
      const rawDt = Math.min(Math.max(dt, 0), 0.1);
      if (bumpedThisStep) {
        shakeTimeLeft = SHAKE_DURATION_S;
      }
      if (!perfDropped && rawDt > 0) {
        smoothedDt += (rawDt - smoothedDt) * 0.08;
        if (smoothedDt > PERF_SLOW_DT_S) {
          slowAccumS += rawDt;
          if (slowAccumS >= PERF_SLOW_HOLD_S) {
            perfDropped = true;
            currentPixelRatio = 1.0;
            renderer.setPixelRatio(1.0);
            resize();
          }
        } else {
          slowAccumS = Math.max(0, slowAccumS - rawDt * 0.5);
        }
      }
      dt = rawDt;
      clock += dt;
      const sinYaw = Math.sin(state.yaw);
      const cosYaw = Math.cos(state.yaw);
      const mode = options.cameraMode;
      const boosting = Boolean(state.boosting);

      const { isBlind, isTotalBlackout } = applyRevealLighting();
      const isDarkMode = isBlind || isTotalBlackout;
      const cinMode = cinematicOverride?.mode ?? null;
      const isFinishCinematic = cinMode === 'winner_closeup' || cinMode === 'highlight_track';
      // Only slightly lift atmosphere readability during POST-FINISH celebration/replay;
      // NEVER loosen blind lighting/fog during maze_flydown or zoom_out_in so blind walls stay unspoiled!
      const replayLightScale = isFinishCinematic ? 1.35 : 1.0;

      // GLB nose is -Z; physics forward is (sin(yaw), cos(yaw))
      robotPivot.position.set(state.x, 0, state.z);
      robotPivot.rotation.y = state.yaw + Math.PI;

      // Differential-drive wheel spin (GLB nose is -Z, so negative rotation.x rolls forward).
      const forwardV = state.vx * sinYaw + state.vz * cosYaw;
      const vL = forwardV - state.omega * WHEEL_HALF_TRACK_M;
      const vR = forwardV + state.omega * WHEEL_HALF_TRACK_M;
      if (modelLeftWheel && modelRightWheel) {
        modelLeftWheel.rotation.x -= (vL / scaledWheelRadius) * dt;
        modelRightWheel.rotation.x -= (vR / scaledWheelRadius) * dt;
      } else {
        fallbackLeftWheelPivot.rotation.x -= (vL / FALLBACK_WHEEL_RADIUS_M) * dt;
        fallbackRightWheelPivot.rotation.x -= (vR / FALLBACK_WHEEL_RADIUS_M) * dt;
      }

      // Smooth boost state for atmosphere light, underglow ring, and chase FOV kick.
      const boostLerp = firstFrame ? 1 : 1 - Math.exp(-dt * 10);
      boostGlow += ((boosting ? 1 : 0) - boostGlow) * boostLerp;
      if (boostGlow < 0.004 && !boosting) boostGlow = 0;

      // Single dynamic radial body atmosphere light:
      // - Total Blackout: dimmer & tighter (~0.21m radius, ~60% of blind intensity) under-car glow.
      // - Blind mode: tight ~0.36m pool shifted slightly back/low for crisp rear readability in Chase view.
      // - Open Eyes / God mode: wide 1.55-1.90m atmosphere pool softened near walls to prevent glare.
      bodyAtmoLight.color.copy(cAtmoNormal).lerp(cAtmoBoost, boostGlow);
      if (isTotalBlackout) {
        let minDistM = 1.0;
        for (const s of _sensors) {
          if (s && s.distanceCm !== null) {
            const dm = s.distanceCm / 100;
            if (dm < minDistM) minDistM = dm;
          }
        }
        const nearSoften = 0.62 + 0.38 * Math.min(1, Math.max(0, minDistM / 0.20));
        bodyAtmoLight.position.set(state.x - sinYaw * 0.03, 0.14, state.z - cosYaw * 0.03);
        bodyAtmoLight.decay = 2.0;
        bodyAtmoLight.intensity = (0.81 + 0.27 * boostGlow) * nearSoften * replayLightScale;
        bodyAtmoLight.distance = (0.21 + 0.02 * boostGlow) * replayLightScale;
      } else if (isBlind) {
        let minDistM = 1.0;
        for (const s of _sensors) {
          if (s && s.distanceCm !== null) {
            const dm = s.distanceCm / 100;
            if (dm < minDistM) minDistM = dm;
          }
        }
        const nearSoften = 0.58 + 0.42 * Math.min(1, Math.max(0, minDistM / 0.24));
        bodyAtmoLight.position.set(state.x - sinYaw * 0.05, 0.17, state.z - cosYaw * 0.05);
        bodyAtmoLight.decay = 2.0;
        bodyAtmoLight.intensity = (1.35 + 0.45 * boostGlow) * nearSoften * replayLightScale;
        bodyAtmoLight.distance = (0.36 + 0.05 * boostGlow) * replayLightScale;
      } else {
        let minDistM = 1.0;
        for (const s of _sensors) {
          if (s && s.distanceCm !== null) {
            const dm = s.distanceCm / 100;
            if (dm < minDistM) minDistM = dm;
          }
        }
        const nearSoften = 0.52 + 0.48 * Math.min(1, Math.max(0, minDistM / 0.34));
        bodyAtmoLight.position.set(state.x, 0.24, state.z);
        bodyAtmoLight.decay = ATMO_DECAY;
        bodyAtmoLight.intensity =
          (ATMO_INTENSITY_NORMAL + (ATMO_INTENSITY_BOOST - ATMO_INTENSITY_NORMAL) * boostGlow) *
          nearSoften *
          replayLightScale;
        bodyAtmoLight.distance =
          (ATMO_DIST_NORMAL_M + (ATMO_DIST_BOOST_M - ATMO_DIST_NORMAL_M) * boostGlow) *
          replayLightScale;
      }

      // Boost chassis underglow ring under the robot.
      if (boostGlow > 0.004) {
        const ringPulse = 0.88 + 0.12 * Math.sin(clock * 16);
        boostRingMat.opacity = boostGlow * (isTotalBlackout ? 0.42 : 0.72) * ringPulse;
        boostRing.visible = true;
      } else {
        boostRingMat.opacity = 0;
        boostRing.visible = false;
      }

      // Walls: spatial grid culling in normal play, shared opaque Phong materials (zero cloning/mutation).
      const discovered: ReadonlySet<string> =
        discoveredWallIds instanceof Set
          ? discoveredWallIds
          : new Set(discoveredWallIds);

      if (revealAll) {
        for (let i = 0; i < wallVisuals.length; i++) {
          const v = wallVisuals[i];
          const targetMode: WallMatMode = discovered.has(v.id) ? 'godKnown' : 'godUnknown';
          if (v.matMode !== targetMode) {
            v.face.material = targetMode === 'godKnown' ? godKnownFaceMat : godUnknownFaceMat;
            v.edge.material = targetMode === 'godKnown' ? godKnownTrimMat : godUnknownTrimMat;
            v.matMode = targetMode;
          }
          if (!v.group.visible) v.group.visible = true;
          activeVisibleWalls.add(v);
        }
      } else {
        const nowMs = performance.now();
        const queryR = isTotalBlackout
          ? Math.max(TOTAL_BLACKOUT_WALL_QUERY_R_M, 0.72)
          : isBlind
            ? Math.max(BLIND_WALL_QUERY_R_M, 1.18)
            : WALL_LOCAL_QUERY_R_M;
        const darkVisRSq = isTotalBlackout ? TOTAL_BLACKOUT_WALL_VIS_R_SQ : BLIND_WALL_VIS_R_SQ;
        const echoVisRSq = isTotalBlackout ? 0.65 * 0.65 : 1.15 * 1.15;
        const baseCullR = boosting ? 1.92 : 1.72;
        const stamp = nextStamp();
        const c0 = toCol(state.x - queryR);
        const c1 = toCol(state.x + queryR);
        const r0 = toRow(state.z - queryR);
        const r1 = toRow(state.z + queryR);

        const visitCandidate = (v: WallVisual) => {
          if (wallStamp[v.idx] === stamp) return;
          wallStamp[v.idx] = stamp;
          let targetMatMode: WallMatMode = 'normal';
          if (isDarkMode) {
            const distSq = pointSegDistSq(state.x, state.z, v.x1, v.z1, v.x2, v.z2);
            const hitT = lastHitTimes[v.id];
            const ageMs = typeof hitT === 'number' ? nowMs - hitT : Infinity;
            const hasEcho = ageMs >= 0 && ageMs <= SONAR_ECHO_MS && distSq < echoVisRSq;
            if (!hasEcho && distSq >= darkVisRSq) {
              return;
            }
            if (hasEcho) {
              targetMatMode =
                ageMs < 200 ? 'echoHot' : ageMs < 420 ? 'echoMid' : 'echoFade';
            }
          } else {
            if (!discovered.has(v.id)) return;
            const maxR = baseCullR + v.halfLen;
            const dcx = v.cx - state.x;
            const dcz = v.cz - state.z;
            if (dcx * dcx + dcz * dcz > maxR * maxR) return;
          }
          if (mode === 'chase') {
            const fwd1 = (v.x1 - state.x) * sinYaw + (v.z1 - state.z) * cosYaw;
            const fwd2 = (v.x2 - state.x) * sinYaw + (v.z2 - state.z) * cosYaw;
            if (fwd1 < -0.06 && fwd2 < -0.06) return;
          }
          visStamp[v.idx] = stamp;
          if (v.matMode !== targetMatMode) {
            if (targetMatMode === 'echoHot') {
              v.face.material = echoHotFaceMat;
              v.edge.material = echoHotTrimMat;
            } else if (targetMatMode === 'echoMid') {
              v.face.material = echoMidFaceMat;
              v.edge.material = echoMidTrimMat;
            } else if (targetMatMode === 'echoFade') {
              v.face.material = echoFadeFaceMat;
              v.edge.material = echoFadeTrimMat;
            } else {
              v.face.material = wallFaceMat;
              v.edge.material = wallTrimMat;
            }
            v.matMode = targetMatMode;
          }
          if (!v.group.visible) v.group.visible = true;
          activeVisibleWalls.add(v);
        };

        for (let r = r0; r <= r1; r++) {
          const rowOffset = r * gridCols;
          for (let c = c0; c <= c1; c++) {
            const bucket = wallGrid[rowOffset + c];
            for (let k = 0; k < bucket.length; k++) visitCandidate(bucket[k]);
          }
        }
        for (let k = 0; k < overflowWalls.length; k++) visitCandidate(overflowWalls[k]);

        for (const v of activeVisibleWalls) {
          if (visStamp[v.idx] !== stamp) {
            v.group.visible = false;
            activeVisibleWalls.delete(v);
          }
        }
      }

      // Corner posts visibility: crisp 90-degree doorway landmarks in all modes (slightly softer in total-blackout)
      if (cornerPostsMesh) {
        cornerPostMat.emissiveIntensity = revealAll ? 0.25 : isTotalBlackout ? 0.14 : isBlind ? 0.38 : 0.22;
      }

      // 3D Breadcrumb trail (pooled InstancedMesh, capped at 240 instances, fading with age)
      const tLen = trail.length;
      const tailPt = tLen > 0 ? trail[tLen - 1] : null;
      if (
        tLen !== lastTrailLen ||
        (tailPt && (tailPt.x !== lastTrailEndX || tailPt.z !== lastTrailEndZ))
      ) {
        lastTrailLen = tLen;
        lastTrailEndX = tailPt ? tailPt.x : NaN;
        lastTrailEndZ = tailPt ? tailPt.z : NaN;
        const startIdx = Math.max(0, tLen - MAX_TRAIL_INSTANCES);
        const count = Math.max(0, tLen - startIdx);
        for (let i = 0; i < count; i++) {
          const p = trail[startIdx + i];
          const prev = startIdx + i > 0 ? trail[startIdx + i - 1] : p;
          const dx = p.x - prev.x;
          const dz = p.z - prev.z;
          const ang = dx * dx + dz * dz > 1e-8 ? Math.atan2(dx, dz) : state.yaw;
          const ageT = count > 1 ? i / (count - 1) : 1;
          const scale = 0.65 + 0.45 * ageT;
          trailDummy.position.set(p.x, 0.005, p.z);
          trailDummy.rotation.set(0, ang, 0);
          trailDummy.scale.set(scale, 1, scale);
          trailDummy.updateMatrix();
          trailMesh.setMatrixAt(i, trailDummy.matrix);
          trailColorTmp.copy(trailColorOld).lerp(trailColorNew, ageT * ageT);
          trailMesh.setColorAt(i, trailColorTmp);
        }
        trailMesh.count = count;
        trailMesh.instanceMatrix.needsUpdate = true;
        if (trailMesh.instanceColor) trailMesh.instanceColor.needsUpdate = true;
      }

      // Finish zone: hidden until discovered/revealAll (or faint floor pulse when very close).
      // In total-blackout, keep the glowing emerald/gold finish beacon pillar visible in the distance.
      if (maze) {
        const d = Math.hypot(state.x - maze.finish.x, state.z - maze.finish.z);
        const full = finishDiscovered || revealAll || isFinishCinematic;
        const finishHintR = isTotalBlackout ? 0.25 : isBlind ? BLIND_FINISH_DIST_M : 0.55;
        const pulse = 0.5 + 0.5 * Math.sin(clock * (isFinishCinematic ? 5.2 : 3));
        let floorOp = 0;
        if (full) floorOp = Math.min(1, (isFinishCinematic ? 0.82 : 0.68) + 0.24 * pulse);
        else if (d < finishHintR) floorOp = 0.16 * pulse * (1 - d / finishHintR);
        finishMats.forEach((m) => (m.opacity = floorOp));
        const showBeacon = full || isTotalBlackout;
        if (beaconMat) {
          beaconMat.opacity = full
            ? Math.min(0.85, (isFinishCinematic ? 0.48 : 0.28) + 0.18 * pulse)
            : isTotalBlackout
              ? 0.34 + 0.22 * pulse
              : 0;
        }
        if (beaconCoreMat) {
          beaconCoreMat.opacity = full
            ? Math.min(0.95, (isFinishCinematic ? 0.65 : 0.42) + 0.22 * pulse)
            : isTotalBlackout
              ? 0.52 + 0.26 * pulse
              : 0;
        }
        if (beacon) beacon.visible = showBeacon;
        if (beaconCore) beaconCore.visible = showBeacon;
      }

      // Camera modes: low rear 'chase' (default), 'overhead', 'top' + Broadcast Cinematic Overrides.
      const normalFov =
        mode === 'chase'
          ? CHASE_FOV + (CHASE_BOOST_FOV - CHASE_FOV) * boostGlow
          : DEFAULT_FOV;

      const span = maze ? Math.max(maze.width, maze.height) : 4;
      const topCamY = Math.max(1.6, span * 0.55);
      // Scale fog distance to active camera altitude so the 1.5m robot atmosphere
      // pool cuts off cleanly around the robot across every camera mode in Open Eyes.
      if (!isDarkMode) {
        if (mode === 'top') {
          normalFog.near = topCamY - 0.15;
          normalFog.far = topCamY + 1.35;
        } else if (mode === 'overhead') {
          normalFog.near = 1.15;
          normalFog.far = 2.65;
        } else {
          normalFog.near = 0.30;
          normalFog.far = 1.92;
        }
      }

      if (mode === 'top') {
        followPos.set(state.x, topCamY, state.z + 0.001);
        lookTarget.set(state.x, 0, state.z);
        camera.up.set(0, 0, -1);
      } else if (mode === 'overhead') {
        followPos.set(state.x, 1.25, state.z + 1.0);
        lookTarget.set(state.x, 0, state.z);
        camera.up.set(0, 1, 0);
      } else {
        // Backward ray wall-clip guard so Chase camera never clips outside a maze wall.
        const backX = -sinYaw;
        const backZ = -cosYaw;
        const hitDist = maze
          ? castRaySpatial(state.x, state.z, backX, backZ, CHASE_BACK_M)
          : CHASE_BACK_M;
        const blocked = hitDist < CHASE_BACK_M;
        const safeBack = blocked
          ? Math.max(CHASE_MIN_BACK_M, hitDist - CHASE_WALL_PAD_M)
          : CHASE_BACK_M;
        const liftT = blocked
          ? 1 - Math.min(1, Math.max(0, (safeBack - CHASE_MIN_BACK_M) / (CHASE_BACK_M - CHASE_MIN_BACK_M)))
          : 0;
        const safeHeight = CHASE_HEIGHT_M + liftT * (CHASE_MAX_HEIGHT_M - CHASE_HEIGHT_M);
        followPos.set(state.x + backX * safeBack, safeHeight, state.z + backZ * safeBack);
        lookTarget.set(
          state.x + sinYaw * CHASE_LOOK_FORWARD_M,
          CHASE_LOOK_Y_M,
          state.z + cosYaw * CHASE_LOOK_FORWARD_M,
        );
        camera.up.set(0, 1, 0);
      }

      let targetFov = normalFov;
      let snapCam = firstFrame;
      let posRate = mode === 'chase' ? 9.5 : 4.5;
      let lookRate = mode === 'chase' ? 14 : 8;

      if (cinematicOverride) {
        const p = Math.max(0, Math.min(1, cinematicOverride.progress));
        const easeOut = 1 - Math.pow(1 - p, 3);
        const backX = -sinYaw;
        const backZ = -cosYaw;
        const rightX = cosYaw;
        const rightZ = -sinYaw;

        if (cinematicOverride.mode === 'maze_flydown') {
          // Crisp drone zoom-in-down behind the MazeBot at the start gate (wall-raycast guarded, zero blind spoilers)
          const rawBack = 0.78 - (0.78 - CHASE_BACK_M) * easeOut;
          const rawSide = 0.14 * (1 - easeOut);
          const offX = backX * rawBack + rightX * rawSide;
          const offZ = backZ * rawBack + rightZ * rawSide;
          const rawDist = Math.hypot(offX, offZ) || 0.001;
          const dirX = offX / rawDist;
          const dirZ = offZ / rawDist;
          const hitDist = maze ? castRaySpatial(state.x, state.z, dirX, dirZ, rawDist) : rawDist;
          const safeDist =
            hitDist < rawDist ? Math.max(CHASE_MIN_BACK_M, hitDist - CHASE_WALL_PAD_M) : rawDist;
          const wallLift = hitDist < rawDist ? (1 - safeDist / rawDist) * 0.16 : 0;
          const droneH = 0.58 - (0.58 - CHASE_HEIGHT_M) * easeOut + wallLift;
          cinFollowPos.set(state.x + dirX * safeDist, droneH, state.z + dirZ * safeDist);
          cinLookTarget.set(
            state.x + sinYaw * (0.16 + 0.24 * easeOut),
            0.045 - 0.09 * easeOut,
            state.z + cosYaw * (0.16 + 0.24 * easeOut),
          );
          camera.up.set(0, 1, 0);
          targetFov = 66 - (66 - CHASE_FOV) * easeOut;
          snapCam = snapCam || prevCinematicMode !== 'maze_flydown';
          posRate = 12;
          lookRate = 14;
          followPos.copy(cinFollowPos);
          lookTarget.copy(cinLookTarget);
        } else if (cinematicOverride.mode === 'zoom_out_in') {
          // Smooth swell out and punch right into the active gameplay Chase/Overhead/Top camera on READY -> GO!
          const bell =
            p < 0.55
              ? Math.sin((p / 0.55) * (Math.PI / 2))
              : Math.cos(((p - 0.55) / 0.45) * (Math.PI / 2));
          if (mode === 'chase') {
            const extraBack = CHASE_BACK_M + 0.15 * bell;
            const hitDist = maze
              ? castRaySpatial(state.x, state.z, backX, backZ, extraBack)
              : extraBack;
            const safeBack =
              hitDist < extraBack
                ? Math.max(CHASE_MIN_BACK_M, hitDist - CHASE_WALL_PAD_M)
                : extraBack;
            const wallLift = hitDist < extraBack ? 0.05 : 0;
            followPos.set(
              state.x + backX * safeBack,
              followPos.y + 0.08 * bell + wallLift,
              state.z + backZ * safeBack,
            );
          } else {
            followPos.y += 0.38 * bell;
          }
          targetFov = normalFov + 4.5 * bell;
          posRate = 11.5;
          lookRate = 14;
        } else if (cinematicOverride.mode === 'winner_closeup') {
          // Dramatic low celebratory orbit on the MazeBot inside the glowing emerald Finish chamber
          const fx =
            typeof cinematicOverride.focusX === 'number' ? cinematicOverride.focusX : state.x;
          const fz =
            typeof cinematicOverride.focusZ === 'number' ? cinematicOverride.focusZ : state.z;
          const orbitAng = state.yaw + 0.65 - easeOut * 1.15;
          const dirX = Math.sin(orbitAng);
          const dirZ = Math.cos(orbitAng);
          const desiredR = 0.58 - 0.15 * easeOut;
          const hitDist = maze ? castRaySpatial(fx, fz, dirX, dirZ, desiredR) : desiredR;
          const safeR =
            hitDist < desiredR ? Math.max(0.18, hitDist - CHASE_WALL_PAD_M) : desiredR;
          const wallLift = hitDist < desiredR ? (1 - safeR / desiredR) * 0.24 : 0;
          const camY = 0.38 - 0.11 * easeOut + wallLift;
          cinFollowPos.set(fx + dirX * safeR, camY, fz + dirZ * safeR);
          cinLookTarget.set(fx, 0.055, fz);
          camera.up.set(0, 1, 0);
          targetFov = 50 - 6 * easeOut;
          snapCam = snapCam || prevCinematicMode !== 'winner_closeup';
          posRate = 10;
          lookRate = 13;
          followPos.copy(cinFollowPos);
          lookTarget.copy(cinLookTarget);
        } else if (cinematicOverride.mode === 'highlight_track') {
          // 5.0s Finish-Line Highlight Replay tracking the MazeBot crossing into the Finish chamber
          const sideAmt = Math.sin(p * Math.PI) * 0.14;
          const rawBack = 0.54 - 0.08 * p;
          const offX = backX * rawBack + rightX * sideAmt;
          const offZ = backZ * rawBack + rightZ * sideAmt;
          const rawDist = Math.hypot(offX, offZ) || 0.001;
          const dirX = offX / rawDist;
          const dirZ = offZ / rawDist;
          const hitDist = maze ? castRaySpatial(state.x, state.z, dirX, dirZ, rawDist) : rawDist;
          const safeDist =
            hitDist < rawDist ? Math.max(CHASE_MIN_BACK_M, hitDist - CHASE_WALL_PAD_M) : rawDist;
          const wallLift = hitDist < rawDist ? (1 - safeDist / rawDist) * 0.16 : 0;
          const camY = 0.35 - 0.07 * p + wallLift;
          cinFollowPos.set(state.x + dirX * safeDist, camY, state.z + dirZ * safeDist);
          cinLookTarget.set(
            state.x + sinYaw * 0.26,
            0.02,
            state.z + cosYaw * 0.26,
          );
          camera.up.set(0, 1, 0);
          targetFov = 54 - 4 * p;
          snapCam = snapCam || prevCinematicMode !== 'highlight_track';
          posRate = 11;
          lookRate = 14;
          followPos.copy(cinFollowPos);
          lookTarget.copy(cinLookTarget);
        }
        prevCinematicMode = cinematicOverride.mode;
      } else {
        prevCinematicMode = null;
      }

      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = snapCam
          ? targetFov
          : camera.fov + (targetFov - camera.fov) * (1 - Math.exp(-dt * 8));
        if (Math.abs(camera.fov - targetFov) <= 0.05) camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }

      const posK = snapCam ? 1 : 1 - Math.exp(-dt * posRate);
      const lookK = snapCam ? 1 : 1 - Math.exp(-dt * lookRate);

      camPos.lerp(followPos, posK);
      camLook.lerp(lookTarget, lookK);

      // Extra hard guard in Chase / Cinematic modes so fast turns can't interpolate through a nearby wall.
      if ((mode === 'chase' || Boolean(cinematicOverride)) && maze) {
        const dx = camPos.x - state.x;
        const dz = camPos.z - state.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001) {
          const hit = castRaySpatial(state.x, state.z, dx / dist, dz / dist, dist);
          if (hit < dist) {
            const clamped = Math.max(CHASE_MIN_BACK_M, hit - CHASE_WALL_PAD_M);
            camPos.x = state.x + (dx / dist) * clamped;
            camPos.z = state.z + (dz / dist) * clamped;
            const liftT =
              1 - Math.min(1, Math.max(0, (clamped - CHASE_MIN_BACK_M) / (CHASE_BACK_M - CHASE_MIN_BACK_M)));
            camPos.y = Math.max(
              camPos.y,
              CHASE_HEIGHT_M + liftT * (CHASE_MAX_HEIGHT_M - CHASE_HEIGHT_M),
            );
          }
        }
      }

      if (isDarkMode) {
        const camDistToRobot = Math.hypot(
          camPos.x - state.x,
          camPos.y - 0.04,
          camPos.z - state.z,
        );
        const replayFogBoost = isFinishCinematic ? 0.28 : 0;
        if (isTotalBlackout) {
          normalFog.near = Math.max(0.05, camDistToRobot + 0.03);
          normalFog.far = camDistToRobot + 0.22 + replayFogBoost;
        } else {
          normalFog.near = Math.max(0.05, camDistToRobot + 0.06);
          normalFog.far = camDistToRobot + 0.34 + replayFogBoost;
        }
      }

      camera.position.copy(camPos);
      if (shakeTimeLeft > 0) {
        shakeTimeLeft = Math.max(0, shakeTimeLeft - dt);
        const u = shakeTimeLeft / SHAKE_DURATION_S;
        const amp = u * u * (mode === 'chase' ? 0.022 : 0.045);
        shakeOffset.set(
          Math.sin(clock * 68) * amp,
          Math.cos(clock * 54) * amp * 0.7,
          Math.sin(clock * 61 + 1.3) * amp,
        );
        camera.position.add(shakeOffset);
        camera.lookAt(
          camLook.x + shakeOffset.x * 0.35,
          camLook.y + shakeOffset.y * 0.35,
          camLook.z + shakeOffset.z * 0.35,
        );
      } else {
        camera.lookAt(camLook);
      }
      firstFrame = false;

      renderer.render(scene, camera);
    },
    resize,
    dispose() {
      if (disposed) return;
      disposed = true;
      ro.disconnect();
      const geos = new Set<THREE.BufferGeometry>([faceGeo, edgeGeo, cornerPostGeo, trailGeo]);
      const mats = new Set<THREE.Material>([
        wallFaceMat,
        wallTrimMat,
        godKnownFaceMat,
        godKnownTrimMat,
        godUnknownFaceMat,
        godUnknownTrimMat,
        echoHotFaceMat,
        echoHotTrimMat,
        echoMidFaceMat,
        echoMidTrimMat,
        echoFadeFaceMat,
        echoFadeTrimMat,
        cornerPostMat,
        trailMat,
      ]);
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) geos.add(mesh.geometry);
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => mats.add(m));
        else if (mat) mats.add(mat);
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      floorTex.dispose();
      wallTex.dispose();
      boostGlowTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
  return controller;
}

function disposeObject(obj: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) geos.add(mesh.geometry);
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => mats.add(m));
    else if (mat) mats.add(mat);
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}
