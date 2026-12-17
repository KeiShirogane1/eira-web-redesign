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
];

const FLEET_CAR_PATHS = [
  { id: 'linebot', path: 'robots/e-linebot-v1.glb', targetSize: 1.55 },
  { id: 'soccerbot', path: 'robots/e-soccerbot-v1.glb', targetSize: 1.55 },
  { id: 'megasumo', path: 'robots/e-mega-sumo-v1.glb', targetSize: 1.62 },
  { id: 'mazebot', path: 'robots/e-mazebot-v1.glb', targetSize: 1.48 },
] as const;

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

function createOriginalYansheeEyeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 114);
    grad.addColorStop(0, 'rgba(191, 219, 254, 0.96)');
    grad.addColorStop(0.24, 'rgba(59, 130, 246, 0.90)');
    grad.addColorStop(0.48, 'rgba(37, 99, 235, 0.56)');
    grad.addColorStop(0.74, 'rgba(29, 78, 216, 0.16)');
    grad.addColorStop(1, 'rgba(29, 78, 216, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

  const [scrollP, setScrollP] = useState(0);
  const [modelReady, setModelReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [selectedModelIdx, setSelectedModelIdx] = useState(0);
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
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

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

    // Procedural textures matching original YansheeStoryTest.tsx
    const brushedTex = createBrushedAluminumTexture();
    const speakerTex = createSpeakerGrilleTexture();
    const eyeTex = createOriginalYansheeEyeTexture();

    const chestEmblem3DMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2563eb'),
      emissive: new THREE.Color('#3b82f6'),
      emissiveIntensity: 1.45,
      roughness: 0.22,
      metalness: 0.15,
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

    // 4 Real 3D Erovoutika Robot Cars (Draco GLBs)
    const fleetGroup = new THREE.Group();
    scene.add(fleetGroup);
    const carRoots = new Map<string, THREE.Group>();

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
              mat.color.setHex(0xd4dae4);
              mat.bumpMap = brushedTex;
              mat.bumpScale = 0.006;
              mat.envMapIntensity = 1.12;
              mat.roughness = 0.28;
              mat.metalness = 0.82;
              mat.needsUpdate = true;
            } else if (mat.name === 'Mat_Visor_Glass') {
              mat.color.setHex(0x05070c);
              mat.roughness = 0.08;
              mat.envMapIntensity = 0.55;
              mat.emissive = new THREE.Color('#0b1628');
              mat.emissiveIntensity = 0.02;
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
              mat.envMapIntensity = 1.05;
            }
          });
        });

        // Original subtle 1st-version blue eyes (NOT overly bright/glowy!)
        if (visorMesh) {
          const vm = visorMesh as THREE.Mesh;
          vm.geometry.computeBoundingBox();
          const bb = vm.geometry.boundingBox;
          if (bb) {
            const vc = new THREE.Vector3();
            const vs = new THREE.Vector3();
            bb.getCenter(vc);
            bb.getSize(vs);
            const eyeSize = Math.min(vs.x * 0.19, vs.y * 0.46);
            const eyeOffsetX = vs.x * 0.19;
            const eyeZ = bb.max.z + Math.max(0.002, vs.z * 0.05);

            const eyeGeo = new THREE.PlaneGeometry(eyeSize, eyeSize);
            leftEyeMat = new THREE.MeshBasicMaterial({
              map: eyeTex,
              transparent: true,
              opacity: 0.72,
              blending: THREE.NormalBlending,
              depthWrite: false,
            });
            rightEyeMat = leftEyeMat.clone();

            const leftEye = new THREE.Mesh(eyeGeo, leftEyeMat);
            leftEye.position.set(vc.x - eyeOffsetX, vc.y, eyeZ);
            leftEye.renderOrder = 2;

            const rightEye = new THREE.Mesh(eyeGeo.clone(), rightEyeMat);
            rightEye.position.set(vc.x + eyeOffsetX, vc.y, eyeZ);
            rightEye.renderOrder = 2;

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

        // 2. After Yanshee mounts, asynchronously load the 4 real 3D Erovoutika robot cars!
        FLEET_CAR_PATHS.forEach((carSpec) => {
          loader.load(
            `${import.meta.env.BASE_URL}${carSpec.path}`,
            (carGltf) => {
              if (disposed) return;
              const car = carGltf.scene;
              const cb = new THREE.Box3().setFromObject(car);
              const cs = new THREE.Vector3();
              cb.getSize(cs);
              const maxDim = Math.max(cs.x, cs.y, cs.z, 0.001);
              car.scale.setScalar(carSpec.targetSize / maxDim);

              const sb = new THREE.Box3().setFromObject(car);
              const sc = new THREE.Vector3();
              sb.getCenter(sc);
              car.position.set(-sc.x, -sb.min.y - 1.43, -sc.z);

              const wrapper = new THREE.Group();
              wrapper.visible = false;
              wrapper.add(car);
              fleetGroup.add(wrapper);
              carRoots.set(carSpec.id, wrapper);
            },
            undefined,
            () => {
              // Non-fatal if a secondary car fails to fetch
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
    let lastNow = performance.now();
    let lastRenderAt = 0;

    const renderLoop = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(renderLoop);
      if (document.hidden) return;
      if (now - lastRenderAt < 28) return; // Smooth ~35fps cap — silky & zero-stall
      lastRenderAt = now;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const damp = reducedMotion ? 1 : 1 - Math.exp(-dt * 6.5);

      const p = scrollPRef.current;
      const activeIdx = selectedModelIdxRef.current;

      // Reset all car visibilities each frame before computing chapter state
      carRoots.forEach((g) => {
        g.visible = false;
        g.rotation.set(0, 0, 0);
        g.scale.setScalar(1);
      });

      let tYansheeVis = true;
      let tYansheeX = 0.0;
      let tYansheeYaw = 0.0;
      let tHeadYaw = 0.0;
      let tShadowX = 0.0;
      let tShadowScale = 1.0;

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
        targetCamPos.set(lerp(-0.35, -0.78, t), lerp(1.02, 0.42, t), lerp(2.05, 3.45, t));
        targetLookAt.set(lerp(-0.18, -0.62, t), lerp(0.96, 0.24, t), 0.0);
        tYansheeYaw = lerp(0.22, -0.26, t);
        tHeadYaw = lerp(-0.10, -0.08, t);
      } else if (p < 0.38) {
        // CH 3: Dark-to-White Card Morph + Crisp 90° Side Profile
        const t = smoothstep(0.26, 0.38, p);
        targetCamPos.set(lerp(-0.78, 0.0, t), lerp(0.42, 0.08, t), lerp(3.45, 4.95, t));
        targetLookAt.set(lerp(-0.62, 0.0, t), lerp(0.24, 0.04, t), 0.0);
        tYansheeYaw = lerp(-0.26, Math.PI * 0.5, t);
        tHeadYaw = 0.0;
      } else if (p < 0.49) {
        // CH 4: Pure White Blur-to-Sharp Manifesto in Upper Space + Yanshee Gliding Cleanly Below
        const t = smoothstep(0.38, 0.49, p);
        targetCamPos.set(lerp(0.0, 0.65, t), lerp(0.08, 0.22, t), lerp(4.95, 5.45, t));
        targetLookAt.set(0.0, lerp(0.04, 1.08, t), 0.0);
        tYansheeYaw = lerp(Math.PI * 0.5, 0.28, t);
        tYansheeX = lerp(0.0, -0.35, t);
      } else if (p < 0.63) {
        // CH 5: 3D ROBOT CAR DRIVE-BY PARADE (4 Real 3D Cars Driving Across the Screen on Scroll!)
        const t = clamp((p - 0.49) / 0.14, 0, 1);
        tYansheeVis = false;
        targetCamPos.set(0.0, 0.55, 5.1);
        targetLookAt.set(0.0, -0.45, 0.0);
        tShadowScale = 1.65;

        const order = ['linebot', 'soccerbot', 'megasumo', 'mazebot'];
        order.forEach((id, idx) => {
          const g = carRoots.get(id);
          if (!g) return;
          g.visible = true;
          // Spread 4 cars evenly across a sweeping convoy driving right-to-left tied to scroll!
          const xPos = 4.6 - t * 9.8 + idx * 2.15;
          g.position.set(xPos, 0.0, (idx % 2 === 0 ? 0.18 : -0.18));
          // Face left (-X) with dynamic 3/4 road presentation angle
          g.rotation.set(0.04, -Math.PI * 0.42 + Math.sin(t * Math.PI + idx) * 0.12, 0.0);
        });
      } else if (p < 0.75) {
        // CH 6: Hero 3D Car 180° Scroll Orbit (E-LineBot V1 on right, Competition Copy on left)
        const t = smoothstep(0.63, 0.75, p);
        tYansheeVis = false;
        targetCamPos.set(-0.45, lerp(1.35, 0.42, t), lerp(3.45, 3.25, t));
        targetLookAt.set(-0.55, -0.82, 0.0);
        const linebot = carRoots.get('linebot');
        if (linebot) {
          linebot.visible = true;
          linebot.position.set(0.32, 0.0, 0.0);
          linebot.scale.setScalar(1.32);
          linebot.rotation.set(lerp(0.28, 0.04, t), lerp(-0.85, Math.PI * 0.95, t), 0.0);
        }
        tShadowX = 0.32;
      } else if (p < 0.87) {
        // CH 7: Obsidian Contrast Chapter — Original Yanshee + E-MEGA SUMO V1 Duo on Left, Impact Stats on Right
        const t = smoothstep(0.75, 0.87, p);
        targetCamPos.set(0.85, 0.25, 4.85);
        targetLookAt.set(0.82, -0.05, 0.0);
        tYansheeX = -0.35;
        tYansheeYaw = lerp(0.18, 0.42, t);
        tHeadYaw = 0.08;
        const sumo = carRoots.get('megasumo');
        if (sumo) {
          sumo.visible = true;
          sumo.position.set(0.78, 0.0, 0.45);
          sumo.scale.setScalar(0.95);
          sumo.rotation.set(0.0, lerp(-0.5, 0.35, t), 0.0);
        }
        tShadowX = 0.1;
      } else {
        // CH 8: Avelon Interactive 5-Model 3D Studio Finale + Bottom Bento Bar
        const activeModel = SHOWCASE_MODELS[activeIdx] ?? SHOWCASE_MODELS[0];
        if (activeModel.glb === null) {
          // Yanshee centered cleanly above bottom bento bar
          tYansheeVis = true;
          tYansheeX = 0.0;
          tYansheeYaw = 0.22;
          targetCamPos.set(0.0, 0.10, 5.05);
          targetLookAt.set(0.0, -0.32, 0.0);
        } else {
          // Selected 3D robot car centered cleanly in full studio view
          tYansheeVis = false;
          targetCamPos.set(0.0, 0.45, 3.15);
          targetLookAt.set(0.0, -1.02, 0.0);
          const car = carRoots.get(activeModel.id);
          if (car) {
            car.visible = true;
            car.position.set(0.0, 0.0, 0.0);
            car.scale.setScalar(1.38);
            const autoTurn = reducedMotion ? 0.55 : 0.55 + Math.sin(now * 0.0006) * 0.32;
            car.rotation.set(0.04, autoTurn + dragOrbitRef.current.yawOffset, 0.0);
          }
        }
      }

      // Portrait / mobile camera framing compensation
      if (camera.aspect < 0.85) {
        const pf = clamp((0.85 - camera.aspect) / 0.4, 0, 1);
        targetCamPos.x *= 0.22;
        targetLookAt.x *= 0.22;
        targetCamPos.z += pf * 1.55;
      }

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

      // Slow, gentle breathing only (subtle torso & tiny shoulder breath — never stiff or fast!)
      const breathPhase = reducedMotion ? 0 : Math.sin(now * 0.0011);
      yansheeRoot.visible = tYansheeVis;
      yansheeRoot.position.set(curYansheeX, breathPhase * 0.006, 0.0);
      yansheeRoot.rotation.y =
        curYansheeYaw + (p >= 0.87 && activeIdx === 0 ? dragOrbitRef.current.yawOffset : 0);

      if (torsoNode) {
        torsoNode.position.y = baseTorsoY + breathPhase * 0.003;
      }
      if (headNode) {
        headNode.rotation.y = baseHeadRot.y + curHeadYaw;
        headNode.rotation.x = baseHeadRot.x + breathPhase * 0.008;
      }
      if (armRNode) {
        armRNode.rotation.x = baseArmRRot.x + breathPhase * 0.008;
      }
      if (armLNode) {
        armLNode.rotation.x = baseArmLRot.x + breathPhase * 0.008;
      }

      // Calm natural blink every ~4.5s on original subtle blue eyes
      if (leftEyeMat && rightEyeMat) {
        const blinkCycle = (now * 0.001) % 4.6;
        const blink = blinkCycle > 4.44 ? Math.abs(Math.cos(((blinkCycle - 4.44) / 0.16) * Math.PI)) : 1.0;
        const eyeOp = 0.72 * blink;
        leftEyeMat.opacity = eyeOp;
        rightEyeMat.opacity = eyeOp;
      }

      // Lighting adapts seamlessly across Dark Hero -> White Gallery -> Obsidian Band -> White Finale
      const inWhite1 = smoothstep(0.28, 0.36, p) * (1 - smoothstep(0.73, 0.79, p));
      const inWhite2 = smoothstep(0.85, 0.90, p);
      const lightFactor = clamp(inWhite1 + inWhite2, 0, 1);

      ambientLight.intensity = lerp(0.38, 0.72, lightFactor);
      keyLight.intensity = lerp(1.38, 1.75, lightFactor);
      fillLight.intensity = lerp(0.74, 1.05, lightFactor);
      orangeRim.intensity = lerp(1.22, 0.35, lightFactor);
      cyanRim.intensity = lerp(1.02, 0.32, lightFactor);

      shadowPlane.position.x = lerp(shadowPlane.position.x, tShadowX, damp);
      shadowPlane.scale.setScalar(lerp(shadowPlane.scale.x, tShadowScale, damp));
      shadowMat.opacity = lerp(0.0, 0.85, lightFactor);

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
      shadowTex.dispose();
      shadowMat.dispose();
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

  // Ch5 3D Robot Car Parade header (0.49..0.63)
  const paradeOpacity = smoothstep(0.49, 0.53, scrollP) * (1 - smoothstep(0.60, 0.63, scrollP));

  // Ch6 Hero 3D Car 180° Orbit — National Arenas (0.63..0.75)
  const arenasOpacity = smoothstep(0.63, 0.67, scrollP) * (1 - smoothstep(0.72, 0.75, scrollP));

  // Ch7 Obsidian Contrast Impact Band (0.75..0.87)
  const impactOpacity = smoothstep(0.76, 0.80, scrollP) * (1 - smoothstep(0.84, 0.87, scrollP));

  // Ch8 Bottom Avelon 5-Model Bento Bar (0.88..1.0)
  const bentoReveal = smoothstep(0.88, 0.94, scrollP);
  const activeShowcase = SHOWCASE_MODELS[selectedModelIdx] ?? SHOWCASE_MODELS[0];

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
    if (!dragOrbitRef.current.dragging) return;
    const dx = e.clientX - dragOrbitRef.current.lastX;
    dragOrbitRef.current.lastX = e.clientX;
    dragOrbitRef.current.targetYawOffset += dx * 0.0085;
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
          style={{
            transform: `scale(${stageScale.toFixed(4)})`,
            borderRadius: `${stageRadius}px`,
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

        {/* CHAPTER 1: Pure Black Head Zoom Hero */}
        {heroOverlayOpacity > 0.01 && (
          <div
            style={{
              opacity: heroOverlayOpacity,
              filter: heroOverlayBlur > 0.2 ? `blur(${heroOverlayBlur.toFixed(1)}px)` : 'none',
            }}
            className="pointer-events-none absolute inset-0 z-20 mx-auto flex max-w-[1360px] flex-col justify-between px-5 pb-8 pt-24 sm:px-8 sm:pb-10 sm:pt-28 lg:px-10"
          >
            <div className="my-auto max-w-[310px] sm:max-w-[350px]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md">
                <MapPin className="h-3.5 w-3.5 text-[#F05A1A]" strokeWidth={2} />
                <span>Makati, Philippines</span>
              </span>
              <p className="mt-4 text-sm leading-[1.48] text-white/85 sm:text-[15px]">
                Real robotics, built by hand.
                <br />
                No slide decks, no theory-only courses — just working hardware.
              </p>
            </div>

            <div className="flex items-end justify-between gap-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 sm:text-[13px]">
                <span>Scroll</span>
                <ArrowDown className="h-3.5 w-3.5 animate-bounce text-white" />
              </div>

              <div className="flex items-end gap-3 text-right sm:gap-5">
                <span className="hidden font-display text-[clamp(1.6rem,3.6vw,3.4rem)] font-medium leading-[0.95] tracking-[-0.035em] text-white/40 sm:inline">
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
        )}

        {/* CHAPTER 2: What Erovoutika Builds (Left negative space, Yanshee blue core on right) */}
        {ch2Opacity > 0.01 && (
          <div
            style={{ opacity: ch2Opacity }}
            className="pointer-events-none absolute inset-0 z-20 mx-auto flex max-w-[1360px] items-end px-5 pb-12 sm:items-center sm:px-8 sm:pb-0 lg:px-10"
          >
            <div className="max-w-md rounded-2xl bg-black/55 p-5 backdrop-blur-md sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
              <p className="text-xs font-medium text-[#F05A1A]">What Erovoutika does</p>
              <h2 className="mt-2 font-display text-2xl font-medium leading-[1.08] tracking-[-0.03em] text-white sm:text-4xl">
                Built by practicing engineers for real classrooms
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-white/75 sm:text-[15px]">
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
            className="pointer-events-none absolute inset-x-0 top-[92px] z-20 mx-auto max-w-2xl px-6 text-center sm:top-[104px]"
          >
            <p className="font-display text-[clamp(1.2rem,2.4vw,2.15rem)] font-medium leading-[1.22] tracking-[-0.028em] text-[#0A0A0A]">
              {MANIFESTO_WORDS.map((word, idx) => {
                const wordStart = (idx / MANIFESTO_WORDS.length) * 0.82;
                const wordT = clamp((manifestoWordProgress - wordStart) / 0.18, 0, 1);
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

        {/* CHAPTER 5: 3D Robot Car Drive-By Parade Headline (Pure Upper White Space) */}
        {paradeOpacity > 0.01 && (
          <div
            style={{ opacity: paradeOpacity }}
            className="pointer-events-none absolute inset-x-0 top-[94px] z-20 mx-auto max-w-2xl px-6 text-center sm:top-[108px]"
          >
            <p className="text-xs font-medium text-[#F05A1A]">Erovoutika Hardware Fleet</p>
            <h2 className="mt-2 font-display text-2xl font-medium leading-[1.08] tracking-[-0.03em] text-[#0A0A0A] sm:text-4xl">
              Engineered in Makati. Built to compete.
            </h2>
            <p className="mx-auto mt-2.5 max-w-lg text-xs leading-relaxed text-[#52525B] sm:text-sm">
              E-LineBot, E-SoccerBot, E-MEGA SUMO, and ERO-MAZEBOT — real autonomous platforms
              programmed by students across the Philippines.
            </p>
          </div>
        )}

        {/* CHAPTER 6: Hero 3D Car 180° Orbit — National Arenas (Left White Space) */}
        {arenasOpacity > 0.01 && (
          <div
            style={{ opacity: arenasOpacity }}
            className="pointer-events-none absolute inset-0 z-20 mx-auto flex max-w-[1360px] items-start px-5 pt-24 sm:items-center sm:px-8 sm:pt-0 lg:px-10"
          >
            <div className="max-w-md">
              <p className="text-xs font-medium text-[#F05A1A]">National arenas</p>
              <h2 className="mt-2 font-display text-2xl font-medium leading-[1.08] tracking-[-0.03em] text-[#0A0A0A] sm:text-4xl">
                Robolutions, ERamps &amp; CRABS
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#52525B] sm:text-[15px]">
                Every year, student teams bring their custom-tuned line followers, sumo bots, and
                soccer robots onto live national competition mats across 20+ official categories.
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-medium text-[#0A0A0A]">
                <span className="rounded-full bg-[#F4F4F5] px-3 py-1">Line Tracing</span>
                <span className="rounded-full bg-[#F4F4F5] px-3 py-1">Autonomous Sumo</span>
                <span className="rounded-full bg-[#F4F4F5] px-3 py-1">Robot Soccer</span>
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
            <div className="w-full max-w-md rounded-2xl bg-black/65 p-5 backdrop-blur-md sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
              <p className="text-xs font-medium text-[#F05A1A]">Verified credentials &amp; reach</p>
              <h2 className="mt-2 font-display text-2xl font-medium leading-[1.08] tracking-[-0.03em] text-white sm:text-4xl">
                Trusted by schools and employers nationwide
              </h2>
              <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 border-t border-white/15 pt-5">
                {IMPACT_STATS.map((s) => (
                  <div key={s.value}>
                    <dt className="font-display text-lg font-medium tracking-tight text-white sm:text-2xl">
                      {s.value}
                    </dt>
                    <dd className="mt-0.5 text-[11px] leading-snug text-white/65 sm:text-xs">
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
                className="hidden cursor-pointer items-center justify-center rounded-2xl bg-[#F4F4F5] text-[#0A0A0A] transition-colors hover:bg-[#E4E4E7] active:scale-[0.98] md:flex"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.75} />
              </button>

              <div className="flex flex-col justify-between gap-3 rounded-2xl bg-[#F4F4F5] p-4 sm:flex-row sm:items-end sm:p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-xl font-medium tracking-[-0.025em] text-[#0A0A0A] sm:text-2xl">
                      {activeShowcase.name}
                    </h2>
                    <span className="rounded-full bg-[#E4E4E7] px-2.5 py-0.5 text-[11px] font-medium text-[#3F3F46]">
                      {activeShowcase.tag}
                    </span>
                  </div>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#52525B] sm:text-[13px]">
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

              <div className="hidden flex-col items-center justify-center gap-2 rounded-2xl bg-[#F4F4F5] px-5 py-4 md:flex">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E4E4E7] px-3 py-1 text-xs font-medium text-[#0A0A0A]">
                  <MapPin className="h-3 w-3 text-[#F05A1A]" />
                  <span>Philippines</span>
                </span>
                <span className="rounded-full bg-[#E4E4E7] px-3 py-1 text-xs font-medium text-[#52525B]">
                  {selectedModelIdx + 1} / {SHOWCASE_MODELS.length} Models
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F4F4F5] px-5 py-3.5 md:flex-col md:justify-center md:gap-2">
                <div className="text-left md:text-center">
                  <div className="text-[11px] font-medium text-[#71717A]">Start learning</div>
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
                className="hidden cursor-pointer items-center justify-center rounded-2xl bg-[#F4F4F5] text-[#0A0A0A] transition-colors hover:bg-[#E4E4E7] active:scale-[0.98] md:flex"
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
