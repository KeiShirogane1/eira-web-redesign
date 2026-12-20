import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  MazeBotState,
  MazeData,
  MazeOptions,
  MazeRobotModel,
  SensorReading,
} from './types';

const C = {
  bg: 0x04070d,
  floor: 0x080e18,
  cyan: 0x06b6d4,
  teal: 0x0e7490,
  amber: 0xf59e0b,
  emerald: 0x10b981,
  orange: 0xf05a1a,
  white: 0xe2e8f0,
};

const ROBOT_WIDTH_M = 0.155;
const WALL_HEIGHT = 0.2;
const WALL_THICK = 0.018;
const ACTIVE_FADE_S = 0.45;
const WARN_M = 0.22;
const SWEEP_RAYS = 37;
const MAX_TRAIL = 6000;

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
  faceMat: THREE.MeshBasicMaterial;
  edgeMat: THREE.MeshBasicMaterial;
  cx: number;
  cz: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  glow: number;
}

const DEFAULT_OPTIONS: MazeOptions = {
  robotModel: 'v2',
  cameraMode: 'overhead',
  controlMode: 'car',
  speedLevel: 5,
  sensorRangeCm: 80,
  soundFx: true,
};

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
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 60);
  camera.position.set(0, 2.2, 1.6);

  // ---- floor with faint grid, only visible where the robot's light pool reaches
  const gridCanvas = document.createElement('canvas');
  gridCanvas.width = gridCanvas.height = 128;
  {
    const g = gridCanvas.getContext('2d')!;
    g.fillStyle = '#080E18';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#1B3550';
    g.lineWidth = 2;
    g.strokeRect(0, 0, 128, 128);
  }
  const gridTex = new THREE.CanvasTexture(gridCanvas);
  gridTex.wrapS = gridTex.wrapT = THREE.RepeatWrapping;
  gridTex.repeat.set(60, 60);
  gridTex.colorSpace = THREE.SRGBColorSpace;
  gridTex.anisotropy = 4;
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: gridTex,
    roughness: 0.95,
    metalness: 0,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // ---- local lights following the robot
  const spot = new THREE.SpotLight(0xdbeafe, 6, 0, Math.PI / 5.5, 0.7, 0);
  spot.position.set(0, 1.1, 0);
  const spotTarget = new THREE.Object3D();
  scene.add(spotTarget);
  spot.target = spotTarget;
  scene.add(spot);
  const point = new THREE.PointLight(C.cyan, 0.9, 0.9, 2);
  scene.add(point);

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

  // ---- walls
  const wallRoot = new THREE.Group();
  scene.add(wallRoot);
  let wallVisuals = new Map<string, WallVisual>();
  const faceGeo = new THREE.BoxGeometry(1, WALL_HEIGHT, WALL_THICK);
  const edgeGeo = new THREE.BoxGeometry(1, 0.012, WALL_THICK + 0.006);
  const cCyan = new THREE.Color(C.cyan);
  const cAmber = new THREE.Color(C.amber);
  const cTeal = new THREE.Color(C.teal);
  const tmp = new THREE.Color();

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

  // ---- sonar sweep + beams
  const sweepGroup = new THREE.Group();
  scene.add(sweepGroup);
  const sweepLines: Array<{ line: THREE.Line; mat: THREE.LineBasicMaterial }> = [];
  const unitArc = new Float32Array((SWEEP_RAYS) * 3);
  for (let i = 0; i < SWEEP_RAYS; i++) {
    const a = ((-90 + (180 * i) / (SWEEP_RAYS - 1)) * Math.PI) / 180;
    unitArc[i * 3] = Math.sin(a);
    unitArc[i * 3 + 1] = 0;
    unitArc[i * 3 + 2] = Math.cos(a);
  }
  for (let i = 0; i < 3; i++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(unitArc.slice(), 3));
    const mat = new THREE.LineBasicMaterial({
      color: C.cyan,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    sweepGroup.add(line);
    sweepLines.push({ line, mat });
  }

  const beamLines: THREE.Line[] = [];
  const beamHits: THREE.Mesh[] = [];
  const hitGeo = new THREE.SphereGeometry(0.014, 12, 10);
  for (let i = 0; i < 5; i++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const line = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    line.frustumCulled = false;
    scene.add(line);
    beamLines.push(line);
    const hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ color: C.cyan }));
    hit.visible = false;
    scene.add(hit);
    beamHits.push(hit);
  }

  // ---- trail
  const trailPositions = new Float32Array(MAX_TRAIL * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  trailGeo.setDrawRange(0, 0);
  const trailLine = new THREE.Line(
    trailGeo,
    new THREE.LineBasicMaterial({ color: C.teal, transparent: true, opacity: 0.55 }),
  );
  trailLine.frustumCulled = false;
  scene.add(trailLine);

  // ---- camera follow state
  const camPos = new THREE.Vector3(0, 2.2, 1.6);
  const camLook = new THREE.Vector3();
  const followPos = new THREE.Vector3();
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
      const faceMat = new THREE.MeshBasicMaterial({
        color: C.cyan,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const edgeMat = new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0 });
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
        cx: group.position.x,
        cz: group.position.z,
        x1: w.x1,
        z1: w.z1,
        x2: w.x2,
        z2: w.z2,
        glow: 0,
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
        const geo = new THREE.RingGeometry(inner, outer, 1, 1, (i / segs) * Math.PI * 2, (Math.PI * 2) / segs);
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
    beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, 1.2, 16, 1, true), beaconMat);
    beacon.position.y = 0.6;
    finishGroup.add(beacon);
    finishGroup.position.set(m.finish.x, 0, m.finish.z);
  };

  const controller: MazeSceneController = {
    loadMaze(m) {
      maze = m;
      buildWalls(m);
      buildFinish(m);
      trailGeo.setDrawRange(0, 0);
      firstFrame = true;
    },
    setOptions(opts) {
      const prevModel = options.robotModel;
      options = { ...options, ...opts };
      if (options.robotModel !== prevModel) loadRobot(options.robotModel);
    },
    setRevealAll(reveal) {
      revealAll = reveal;
    },
    updateFrame(state, sensors, discoveredWallIds, lastHitTimes, finishDiscovered, trail, dt) {
      if (disposed) return;
      dt = Math.min(Math.max(dt, 0), 0.1);
      clock += dt;
      const now = performance.now();
      const rangeM = options.sensorRangeCm / 100;

      robotPivot.position.set(state.x, 0, state.z);
      robotPivot.rotation.y = state.yaw + Math.PI; // GLB nose is -Z; heading is +Z at yaw 0
      const lk = 1 - Math.exp(-dt * 10);
      spot.position.x += (state.x - spot.position.x) * lk;
      spot.position.z += (state.z - spot.position.z) * lk;
      spotTarget.position.set(spot.position.x, 0, spot.position.z);
      point.position.set(state.x, 0.35, state.z);
      if (firstFrame) {
        spot.position.set(state.x, 1.1, state.z);
      }

      // walls
      const discovered = new Set(discoveredWallIds);
      wallVisuals.forEach((v, id) => {
        const known = discovered.has(id);
        if (!known && !revealAll) {
          v.group.visible = false;
          return;
        }
        v.group.visible = true;
        const t = lastHitTimes[id];
        const age = t === undefined ? Infinity : (now - t) / 1000;
        const target = age < ACTIVE_FADE_S ? 1 - age / ACTIVE_FADE_S : 0;
        v.glow += (target - v.glow) * (target > v.glow ? 1 : 1 - Math.exp(-dt * 5));
        const g = known ? v.glow : 0;
        const near = pointSegDist(state.x, state.z, v.x1, v.z1, v.x2, v.z2) < WARN_M;
        tmp.copy(cTeal).lerp(near ? cAmber : cCyan, g);
        v.faceMat.color.copy(tmp);
        v.edgeMat.color.copy(tmp).lerp(cCyan.clone().multiplyScalar(1.4), g * 0.5);
        const rest = known ? 0.26 : 0.1;
        v.faceMat.opacity = rest + (0.62 - rest) * g;
        v.edgeMat.opacity = (known ? 0.6 : 0.25) + 0.4 * g;
      });

      // sweep arcs
      for (let i = 0; i < sweepLines.length; i++) {
        const ph = (clock * 0.9 + i / sweepLines.length) % 1;
        const radius = Math.max(0.02, ph * rangeM);
        const { line, mat } = sweepLines[i];
        line.scale.set(radius, 1, radius);
        mat.opacity = (1 - ph) * 0.55;
      }
      sweepGroup.position.set(state.x, 0.03, state.z);
      sweepGroup.rotation.y = state.yaw;

      // beams
      for (let i = 0; i < 5; i++) {
        const s = sensors[i];
        const line = beamLines[i];
        const hit = beamHits[i];
        if (!s) {
          line.visible = hit.visible = false;
          continue;
        }
        const ang = state.yaw - (s.angleDeg * Math.PI) / 180;
        const reach = s.distanceCm === null ? rangeM : s.distanceCm / 100;
        const arr = (line.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
        arr[0] = state.x;
        arr[1] = 0.06;
        arr[2] = state.z;
        arr[3] = state.x + Math.sin(ang) * reach;
        arr[4] = 0.06;
        arr[5] = state.z + Math.cos(ang) * reach;
        line.geometry.getAttribute('position').needsUpdate = true;
        line.visible = true;
        const warn = s.distanceCm !== null && s.distanceCm < 22;
        const col = warn ? C.amber : C.cyan;
        (line.material as THREE.LineBasicMaterial).color.setHex(col);
        (line.material as THREE.LineBasicMaterial).opacity = s.distanceCm === null ? 0.22 : 0.85;
        if (s.hitX !== null && s.hitZ !== null) {
          hit.visible = true;
          hit.position.set(s.hitX, 0.06, s.hitZ);
          (hit.material as THREE.MeshBasicMaterial).color.setHex(col);
          hit.scale.setScalar(1 + 0.25 * Math.sin(clock * 10 + i));
        } else {
          hit.visible = false;
        }
      }

      // finish
      if (maze) {
        const d = Math.hypot(state.x - maze.finish.x, state.z - maze.finish.z);
        const full = finishDiscovered || revealAll;
        const pulse = 0.5 + 0.5 * Math.sin(clock * 3);
        let floorOp = 0;
        if (full) floorOp = 0.7 + 0.25 * pulse;
        else if (d < 0.6) floorOp = 0.16 * pulse * (1 - d / 0.6);
        finishMats.forEach((m) => (m.opacity = floorOp));
        if (beaconMat) beaconMat.opacity = full ? 0.28 + 0.2 * pulse : 0;
        if (beacon) beacon.visible = full;
      }

      // trail
      const n = Math.min(trail.length, MAX_TRAIL);
      const off = trail.length - n;
      for (let i = 0; i < n; i++) {
        const p = trail[off + i];
        trailPositions[i * 3] = p.x;
        trailPositions[i * 3 + 1] = 0.006;
        trailPositions[i * 3 + 2] = p.z;
      }
      trailGeo.attributes.position.needsUpdate = true;
      trailGeo.setDrawRange(0, n);

      // camera
      const top = options.cameraMode === 'top';
      const span = maze ? Math.max(maze.width, maze.height) : 4;
      if (top) {
        followPos.set(state.x, Math.max(1.6, span * 0.55), state.z + 0.001);
        camera.up.set(0, 0, -1);
      } else {
        followPos.set(state.x, 1.25, state.z + 1.0);
        camera.up.set(0, 1, 0);
      }
      const ck = firstFrame ? 1 : 1 - Math.exp(-dt * 4.5);
      camPos.lerp(followPos, ck);
      camLook.lerp(new THREE.Vector3(state.x, 0, state.z), firstFrame ? 1 : 1 - Math.exp(-dt * 8));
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
      gridTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
  return controller;
}

function pointSegDist(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const sx = x2 - x1;
  const sz = z2 - z1;
  let t = ((px - x1) * sx + (pz - z1) * sz) / (sx * sx + sz * sz);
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
