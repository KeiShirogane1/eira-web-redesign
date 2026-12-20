import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  MazeBotState,
  MazeData,
  MazeOptions,
  MazeRobotModel,
  SensorReading,
  WallSegment,
} from './types';

const C = {
  bg: 0x010205,
  wallBase: 0x1b2432,
  wallTrim: 0x263244,
  wallGodKnown: 0x263649,
  wallGodUnknown: 0x16202f,
  wallGodTrimKnown: 0x06b6d4,
  wallGodTrimUnknown: 0x334155,
  emissiveFloor: 0x060b12,
  emissiveAmber: 0x78350f,
  emissiveCrimsonDark: 0x991b1b,
  emissiveCrimsonBright: 0xef4444,
  flashlight: 0xdbeafe,
  rimLight: 0xcbd5e1,
  dangerRed: 0xef4444,
  emerald: 0x10b981,
  amber: 0xf59e0b,
  orange: 0xf05a1a,
  white: 0xe2e8f0,
};

const ROBOT_WIDTH_M = 0.155;
const WALL_HEIGHT = 0.2;
const WALL_THICK = 0.018;
const ACTIVE_FADE_S = 0.45;
const CHASE_BACK_M = 0.42;
const CHASE_HEIGHT_M = 0.20;
const CHASE_MAX_HEIGHT_M = 0.25;
const CHASE_MIN_BACK_M = 0.18;
const CHASE_WALL_PAD_M = 0.045;
const CHASE_LOOK_FORWARD_M = 0.42;
const CHASE_LOOK_Y_M = 0.018;
const CHASE_FOV = 58;
const DEFAULT_FOV = 50;

export interface MazeSceneController {
  loadMaze(maze: MazeData): void;
  setOptions(opts: Partial<MazeOptions>): void;
  setRevealAll(reveal: boolean): void;
  /** lastHitTimes uses the performance.now() clock (ms). */
  updateFrame(
    state: MazeBotState,
    sensors: SensorReading[],
    discoveredWallIds: Iterable<string>,
    lastHitTimes: Record<string, number>,
    finishDiscovered: boolean,
    trail: Array<{ x: number; z: number }>,
    dt: number,
  ): void;
  resize(): void;
  dispose(): void;
}

interface WallVisual {
  group: THREE.Group;
  face: THREE.Mesh;
  edge: THREE.Mesh;
  faceMat: THREE.MeshStandardMaterial;
  edgeMat: THREE.MeshStandardMaterial;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  glow: number;
  opacity: number;
}

const DEFAULT_OPTIONS: MazeOptions = {
  robotModel: 'v2',
  cameraMode: 'chase',
  controlMode: 'car',
  speedLevel: 5,
  sensorRangeCm: 80,
  soundFx: true,
};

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

  // Broad organic mottling patches so movement reads smoothly inside the headlight beam.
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
  tex.repeat.set(20, 20);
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

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(C.bg, 1);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.bg);
  const normalFog = new THREE.Fog(C.bg, 0.38, 2.15);
  const godFog = new THREE.Fog(C.bg, 3.0, 14.0);
  scene.fog = normalFog;

  const initialFov = options.cameraMode === 'chase' ? CHASE_FOV : DEFAULT_FOV;
  const camera = new THREE.PerspectiveCamera(initialFov, 1, 0.03, 60);
  camera.position.set(0, CHASE_HEIGHT_M, -CHASE_BACK_M);

  // ---- pitch-dark matte industrial concrete floor (zero grid lines)
  const floorTex = createConcreteFloorTexture();
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: floorTex,
    roughness: 0.94,
    metalness: 0.04,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // ---- thriller lighting rig
  // Near-zero ambient in normal play; gentle slate ambient/hemi fill in God View (revealAll).
  const godAmbient = new THREE.HemisphereLight(0x94a3b8, 0x0f172a, 0.02);
  scene.add(godAmbient);
  const godOverhead = new THREE.DirectionalLight(0xcbd5e1, 0);
  godOverhead.position.set(3, 8, 2);
  scene.add(godOverhead);

  // Forward ~2m cool eerie flashlight headlight mounted at robot front.
  const headlight = new THREE.SpotLight(
    C.flashlight,
    3.6,
    2.05,
    Math.PI * 0.34,
    0.72,
    1.75,
  );
  const headlightTarget = new THREE.Object3D();
  scene.add(headlightTarget);
  headlight.target = headlightTarget;
  scene.add(headlight);

  // Subtle rear chassis rim light so orange wheels, motors, battery, and blue PCB stay legible in Chase view.
  const rearRimLight = new THREE.PointLight(C.rimLight, 0.55, 0.55, 2.0);
  scene.add(rearRimLight);

  // Close-wall horror proximity danger pulse light.
  const dangerLight = new THREE.PointLight(C.dangerRed, 0, 0.75, 2.0);
  scene.add(dangerLight);

  // ---- robot
  const robotPivot = new THREE.Group();
  scene.add(robotPivot);
  const fallback = new THREE.Group();
  {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(ROBOT_WIDTH_M, 0.05, 0.17),
      new THREE.MeshStandardMaterial({ color: C.orange, roughness: 0.5 }),
    );
    body.position.y = 0.04;
    const nose = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.03, 0.03),
      new THREE.MeshStandardMaterial({ color: C.white, roughness: 0.4 }),
    );
    nose.position.set(0, 0.05, -0.09); // front is local -Z
    fallback.add(body, nose);
  }
  robotPivot.add(fallback);
  let robotModelRoot: THREE.Object3D | null = null;

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);
  let loadToken = 0;

  const loadRobot = (model: MazeRobotModel) => {
    const token = ++loadToken;
    const url = `${import.meta.env.BASE_URL}robots/e-mazebot-${model}.glb`;
    gltfLoader.load(
      url,
      (gltf) => {
        if (disposed || token !== loadToken) {
          disposeObject(gltf.scene);
          return;
        }
        const root = gltf.scene;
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
        const wrapper = new THREE.Group();
        wrapper.add(root);
        if (robotModelRoot) {
          robotPivot.remove(robotModelRoot);
          disposeObject(robotModelRoot);
        }
        robotModelRoot = wrapper;
        robotPivot.add(wrapper);
        fallback.visible = false;
      },
      undefined,
      () => {
        /* offline: keep procedural fallback */
      },
    );
  };
  loadRobot(options.robotModel);

  // ---- walls (lit matte PBR materials with dark surface noise)
  const wallTex = createWallNoiseTexture();
  const wallRoot = new THREE.Group();
  scene.add(wallRoot);
  let wallVisuals = new Map<string, WallVisual>();
  const faceGeo = new THREE.BoxGeometry(1, WALL_HEIGHT, WALL_THICK);
  const edgeGeo = new THREE.BoxGeometry(1, 0.012, WALL_THICK + 0.006);
  const cWallBase = new THREE.Color(C.wallBase);
  const cWallTrim = new THREE.Color(C.wallTrim);
  const cEmissiveFloor = new THREE.Color(C.emissiveFloor);
  const cEmissiveAmber = new THREE.Color(C.emissiveAmber);
  const cCrimsonDark = new THREE.Color(C.emissiveCrimsonDark);
  const cCrimsonBright = new THREE.Color(C.emissiveCrimsonBright);
  const cGodKnown = new THREE.Color(C.wallGodKnown);
  const cGodUnknown = new THREE.Color(C.wallGodUnknown);
  const cGodTrimKnown = new THREE.Color(C.wallGodTrimKnown);
  const cGodTrimUnknown = new THREE.Color(C.wallGodTrimUnknown);
  const tmpColor = new THREE.Color();

  // ---- finish
  const finishGroup = new THREE.Group();
  scene.add(finishGroup);
  const finishMats: THREE.MeshBasicMaterial[] = [];
  let beacon: THREE.Mesh | null = null;
  let beaconMat: THREE.MeshBasicMaterial | null = null;

  const clearFinish = () => {
    finishGroup.children.slice().forEach((c) => {
      finishGroup.remove(c);
      disposeObject(c);
    });
    finishMats.length = 0;
    beacon = null;
    beaconMat = null;
  };

  // ---- camera follow state
  const camPos = new THREE.Vector3(0, CHASE_HEIGHT_M, -CHASE_BACK_M);
  const camLook = new THREE.Vector3();
  const followPos = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  let firstFrame = true;
  let clock = 0;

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
    wallVisuals.forEach((v) => {
      v.faceMat.dispose();
      v.edgeMat.dispose();
    });
    wallVisuals = new Map();
    for (const w of m.walls) {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const len = Math.hypot(dx, dz) + WALL_THICK;
      const group = new THREE.Group();
      group.position.set((w.x1 + w.x2) / 2, 0, (w.z1 + w.z2) / 2);
      group.rotation.y = Math.atan2(-dz, dx);
      const faceMat = new THREE.MeshStandardMaterial({
        color: C.wallBase,
        map: wallTex,
        roughness: 0.88,
        metalness: 0.12,
        emissive: 0x000000,
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const edgeMat = new THREE.MeshStandardMaterial({
        color: C.wallTrim,
        roughness: 0.65,
        metalness: 0.35,
        emissive: 0x000000,
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const face = new THREE.Mesh(faceGeo, faceMat);
      face.scale.x = len;
      face.position.y = WALL_HEIGHT / 2;
      const edge = new THREE.Mesh(edgeGeo, edgeMat);
      edge.scale.x = len;
      edge.position.y = WALL_HEIGHT;
      group.add(face, edge);
      group.visible = false;
      wallRoot.add(group);
      wallVisuals.set(w.id, {
        group,
        face,
        edge,
        faceMat,
        edgeMat,
        x1: w.x1,
        z1: w.z1,
        x2: w.x2,
        z2: w.z2,
        glow: 0,
        opacity: 0,
      });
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
    });
    beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.05, 1.2, 16, 1, true),
      beaconMat,
    );
    beacon.position.y = 0.6;
    finishGroup.add(beacon);
    finishGroup.position.set(m.finish.x, 0, m.finish.z);
  };

  const applyRevealLighting = () => {
    if (revealAll) {
      if (scene.fog !== godFog) scene.fog = godFog;
      godAmbient.intensity = 1.1;
      godOverhead.intensity = 0.65;
    } else {
      if (scene.fog !== normalFog) scene.fog = normalFog;
      godAmbient.intensity = 0.02;
      godOverhead.intensity = 0;
    }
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
      options = { ...options, ...opts };
      if (options.robotModel !== prevModel) loadRobot(options.robotModel);
    },
    setRevealAll(reveal) {
      revealAll = reveal;
      applyRevealLighting();
    },
    updateFrame(
      state,
      sensors,
      discoveredWallIds,
      lastHitTimes,
      finishDiscovered,
      _trail,
      dt,
    ) {
      if (disposed) return;
      dt = Math.min(Math.max(dt, 0), 0.1);
      clock += dt;
      const now = performance.now();
      const sinYaw = Math.sin(state.yaw);
      const cosYaw = Math.cos(state.yaw);

      applyRevealLighting();

      // GLB nose is -Z; physics forward is (sin(yaw), cos(yaw))
      robotPivot.position.set(state.x, 0, state.z);
      robotPivot.rotation.y = state.yaw + Math.PI;

      // Forward ~2m flashlight headlight locked tightly to chassis nose.
      // Clamp reach and taper intensity against the front sensor hit to prevent
      // blown-out white hotspots at close range and beam bleed behind walls.
      let frontDistM = 2.05;
      for (const s of sensors) {
        if (s && s.id === 'F' && s.distanceCm !== null) {
          frontDistM = Math.max(0.05, s.distanceCm / 100);
          break;
        }
      }
      const closeFactor = Math.min(1, Math.max(0, (frontDistM - 0.10) / 0.50));
      headlight.distance = Math.min(2.05, frontDistM + 0.14);
      headlight.intensity = revealAll ? 2.4 : 0.45 + 3.15 * closeFactor * closeFactor;
      headlight.position.set(state.x + sinYaw * 0.075, 0.088, state.z + cosYaw * 0.075);
      headlightTarget.position.set(
        state.x + sinYaw * Math.min(1.65, Math.max(0.35, frontDistM + 0.15)),
        0.025,
        state.z + cosYaw * Math.min(1.65, Math.max(0.35, frontDistM + 0.15)),
      );

      // Subtle rear chassis rim light so wheels, motors, battery, and blue PCB stay legible in Chase view.
      rearRimLight.position.set(
        state.x - sinYaw * 0.12,
        0.16,
        state.z - cosYaw * 0.12,
      );

      // Close-wall horror proximity danger light driven by ultrasonic sensors.
      let minDistCm = 999;
      for (const s of sensors) {
        if (s && s.distanceCm !== null && s.distanceCm < minDistCm) {
          minDistCm = s.distanceCm;
        }
      }
      dangerLight.position.set(state.x, 0.12, state.z);
      if (!revealAll && minDistCm < 32) {
        const proximity = Math.min(1, Math.max(0, (32 - minDistCm) / (32 - 10)));
        const pulse = 0.8 + 0.2 * Math.sin(clock * (5.5 + proximity * 8.5));
        dangerLight.intensity = 0.95 * proximity * pulse;
      } else {
        dangerLight.intensity = 0;
      }

      // Walls: undiscovered stay hidden until sensed (unless God View).
      const discovered = new Set(discoveredWallIds);
      const crimsonPulse = 0.5 + 0.5 * Math.sin(clock * 8.5);
      const fadeStep = firstFrame ? 1 : 1 - Math.exp(-dt * 5.5);

      wallVisuals.forEach((v, id) => {
        const known = discovered.has(id);
        if (!known && !revealAll) {
          v.group.visible = false;
          v.opacity = 0;
          v.faceMat.opacity = 0;
          v.edgeMat.opacity = 0;
          v.faceMat.depthWrite = false;
          v.edgeMat.depthWrite = false;
          return;
        }
        v.group.visible = true;

        const t = lastHitTimes[id];
        const age = t === undefined ? Infinity : (now - t) / 1000;
        const glowTarget = age < ACTIVE_FADE_S ? 1 - age / ACTIVE_FADE_S : 0;
        v.glow += (glowTarget - v.glow) * (glowTarget > v.glow ? 1 : 1 - Math.exp(-dt * 5));

        if (revealAll) {
          v.opacity = 1;
          v.faceMat.color.copy(known ? cGodKnown : cGodUnknown);
          v.edgeMat.color.copy(known ? cGodTrimKnown : cGodTrimUnknown);
          v.faceMat.emissive.setHex(known ? 0x0a1c2e : 0x060b12);
          v.faceMat.emissiveIntensity = known ? 0.36 + 0.18 * v.glow : 0.14;
          v.edgeMat.emissive.setHex(known ? 0x0891b2 : 0x000000);
          v.edgeMat.emissiveIntensity = known ? 0.32 + 0.25 * v.glow : 0;
          v.faceMat.opacity = known ? 0.85 : 0.45;
          v.edgeMat.opacity = known ? 0.92 : 0.55;
          v.faceMat.depthWrite = known;
          v.edgeMat.depthWrite = known;
          return;
        }

        // Smooth fade-in up to 1.0 once discovered; fog hides walls beyond ~2m.
        v.opacity = Math.min(1, v.opacity + (1 - v.opacity) * fadeStep);
        if (v.opacity > 0.985) v.opacity = 1;

        const dist = pointSegDist(state.x, state.z, v.x1, v.z1, v.x2, v.z2);
        v.faceMat.color.copy(cWallBase);
        v.edgeMat.color.copy(cWallTrim);

        if (dist < 0.18) {
          const danger = Math.min(1, Math.max(0, (0.18 - dist) / 0.12));
          tmpColor.copy(cCrimsonDark).lerp(cCrimsonBright, 0.2 + 0.55 * crimsonPulse);
          v.faceMat.emissive.copy(tmpColor);
          v.faceMat.emissiveIntensity = 0.22 + 0.22 * (danger * 0.6 + crimsonPulse * 0.4);
          v.edgeMat.emissive.copy(tmpColor);
          v.edgeMat.emissiveIntensity = v.faceMat.emissiveIntensity * 0.65;
        } else if (dist < 0.32) {
          const warn = (0.32 - dist) / (0.32 - 0.18);
          v.faceMat.emissive.copy(cEmissiveAmber);
          v.faceMat.emissiveIntensity = 0.15 + 0.24 * warn;
          v.edgeMat.emissive.copy(cEmissiveAmber);
          v.edgeMat.emissiveIntensity = v.faceMat.emissiveIntensity * 0.5;
        } else if (dist < 1.4) {
          v.faceMat.emissive.copy(cEmissiveFloor);
          v.faceMat.emissiveIntensity = 0.12 + 0.08 * v.glow;
          v.edgeMat.emissive.copy(cEmissiveFloor);
          v.edgeMat.emissiveIntensity = 0.1 + 0.12 * v.glow;
        } else {
          v.faceMat.emissive.setHex(0x000000);
          v.faceMat.emissiveIntensity = 0;
          v.edgeMat.emissive.setHex(0x000000);
          v.edgeMat.emissiveIntensity = 0;
        }

        v.faceMat.opacity = v.opacity;
        v.edgeMat.opacity = v.opacity;
        v.faceMat.depthWrite = v.opacity > 0.5;
        v.edgeMat.depthWrite = v.opacity > 0.5;
      });

      // Finish zone: hidden until discovered/revealAll (or faint floor pulse when < 0.55m).
      if (maze) {
        const d = Math.hypot(state.x - maze.finish.x, state.z - maze.finish.z);
        const full = finishDiscovered || revealAll;
        const pulse = 0.5 + 0.5 * Math.sin(clock * 3);
        let floorOp = 0;
        if (full) floorOp = 0.68 + 0.24 * pulse;
        else if (d < 0.55) floorOp = 0.16 * pulse * (1 - d / 0.55);
        finishMats.forEach((m) => (m.opacity = floorOp));
        if (beaconMat) beaconMat.opacity = full ? 0.26 + 0.18 * pulse : 0;
        if (beacon) beacon.visible = full;
      }

      // Camera modes: low rear 'chase' (default), 'overhead', 'top'.
      const mode = options.cameraMode;
      const targetFov = mode === 'chase' ? CHASE_FOV : DEFAULT_FOV;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = firstFrame
          ? targetFov
          : camera.fov + (targetFov - camera.fov) * (1 - Math.exp(-dt * 8));
        if (Math.abs(camera.fov - targetFov) <= 0.05) camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }

      const span = maze ? Math.max(maze.width, maze.height) : 4;
      const topCamY = Math.max(1.6, span * 0.55);
      // Scale fog distance to active camera altitude so Top/Overhead views keep
      // the ~2m robot light pool crystal clear instead of blacking out behind fog.
      if (mode === 'top') {
        normalFog.near = topCamY - 0.15;
        normalFog.far = topCamY + 1.2;
      } else if (mode === 'overhead') {
        normalFog.near = 1.25;
        normalFog.far = 3.0;
      } else {
        normalFog.near = 0.38;
        normalFog.far = 2.15;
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
          ? castRayWalls(state.x, state.z, backX, backZ, CHASE_BACK_M, maze.walls)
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

      const posK = firstFrame
        ? 1
        : mode === 'chase'
          ? 1 - Math.exp(-dt * 9.5)
          : 1 - Math.exp(-dt * 4.5);
      const lookK = firstFrame
        ? 1
        : mode === 'chase'
          ? 1 - Math.exp(-dt * 14)
          : 1 - Math.exp(-dt * 8);

      camPos.lerp(followPos, posK);
      camLook.lerp(lookTarget, lookK);

      // Extra hard guard in Chase mode so fast turns can't interpolate through a nearby wall.
      if (mode === 'chase' && maze) {
        const dx = camPos.x - state.x;
        const dz = camPos.z - state.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001) {
          const hit = castRayWalls(state.x, state.z, dx / dist, dz / dist, dist, maze.walls);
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

      camera.position.copy(camPos);
      camera.lookAt(camLook);
      firstFrame = false;

      renderer.render(scene, camera);
    },
    resize,
    dispose() {
      if (disposed) return;
      disposed = true;
      ro.disconnect();
      dracoLoader.dispose();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      floorTex.dispose();
      wallTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
  return controller;
}

function castRayWalls(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDist: number,
  walls: WallSegment[],
): number {
  let closest = maxDist;
  for (const w of walls) {
    const sx = w.x2 - w.x1;
    const sz = w.z2 - w.z1;
    const denom = dx * sz - dz * sx;
    if (Math.abs(denom) < 1e-8) continue;
    const qpx = w.x1 - ox;
    const qpz = w.z1 - oz;
    const t = (qpx * sz - qpz * sx) / denom;
    if (t < 0 || t >= closest) continue;
    const u = (qpx * dz - qpz * dx) / denom;
    if (u >= 0 && u <= 1) {
      closest = t;
    }
  }
  return closest;
}

function pointSegDist(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const sx = x2 - x1;
  const sz = z2 - z1;
  const denom = sx * sx + sz * sz;
  if (denom < 1e-10) return Math.hypot(px - x1, pz - z1);
  let t = ((px - x1) * sx + (pz - z1) * sz) / denom;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(px - (x1 + sx * t), pz - (z1 + sz * t));
}

function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  });
}
