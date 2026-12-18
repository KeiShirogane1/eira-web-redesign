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

const ARCHER_STAGE_X = 3.6;
const ARCHER_STAGE_Z = -0.32;
const ARCHER_BOW_WORLD_Y = -0.46;
const TARGET_STAGE_X = -4.85;

// Authentic 5-Sector Philippine Robolutions Line-Follower Course Spline (x: -9.6 -> +7.8)
const ROBOLUTIONS_COURSE_CURVE = new THREE.CatmullRomCurve3(
  [
    // Sector 1: Start Gate & Double S-Chicane
    new THREE.Vector3(-9.6, 0, 0.20),
    new THREE.Vector3(-8.4, 0, 0.20),
    new THREE.Vector3(-7.3, 0, 1.02),
    new THREE.Vector3(-6.2, 0, -0.74),
    new THREE.Vector3(-5.2, 0, 0.24),
    // Sector 2: Sharp 90° Competition Zigzag
    new THREE.Vector3(-4.2, 0, 0.24),
    new THREE.Vector3(-4.08, 0, -0.88),
    new THREE.Vector3(-2.92, 0, -0.88),
    new THREE.Vector3(-2.80, 0, 0.90),
    new THREE.Vector3(-1.68, 0, 0.90),
    new THREE.Vector3(-1.55, 0, 0.14),
    // Sector 3: Cross-Intersection (+ Junction) & Decoy T-Branch
    new THREE.Vector3(-0.55, 0, 0.14),
    new THREE.Vector3(0.20, 0, 0.14),
    new THREE.Vector3(0.80, 0, 0.14),
    // Sector 4: Inverted-Color Competition Tile (0.80 -> 2.40)
    new THREE.Vector3(1.60, 0, 0.20),
    new THREE.Vector3(2.40, 0, 0.26),
    // Sector 5: Final Straight Past E-Archery V1 (x = +3.6) & Exit Right
    new THREE.Vector3(3.60, 0, 0.28),
    new THREE.Vector3(5.60, 0, 0.26),
    new THREE.Vector3(7.80, 0, 0.24),
  ],
  false,
  'centripetal',
  0.5,
);

const ROBOLUTIONS_COURSE_LENGTH = ROBOLUTIONS_COURSE_CURVE.getLength();

function buildRibbonGeometryFromSamples(
  samples: THREE.Vector3[],
  halfWidth: number,
  yHeight: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i];
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(samples.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    positions.push(cur.x - nx * halfWidth, yHeight, cur.z - nz * halfWidth);
    positions.push(cur.x + nx * halfWidth, yHeight, cur.z + nz * halfWidth);
    if (i < samples.length - 1) {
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
  return geo;
}

function createCheckeredStartTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cell = 32;
    for (let r = 0; r < h / cell; r++) {
      for (let c = 0; c < w / cell; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#18181b' : '#f8fafc';
        ctx.fillRect(c * cell, r * cell, cell, cell);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRobolutionsCourseGroup(): {
  group: THREE.Group;
  sensorDot: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const blackLineMat = new THREE.MeshBasicMaterial({
    color: 0x18181b,
    transparent: true,
    opacity: 0.90,
    side: THREE.DoubleSide,
    depthWrite: true,
  });
  const whiteLineMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    depthWrite: true,
  });
  const orangeTickMat = new THREE.MeshBasicMaterial({
    color: 0xf05a1a,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const darkTileMat = new THREE.MeshBasicMaterial({
    color: 0x18181b,
    side: THREE.DoubleSide,
    depthWrite: true,
  });
  const tileBorderMat = new THREE.MeshBasicMaterial({
    color: 0x3f3f46,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  mats.push(blackLineMat, whiteLineMat, orangeTickMat, darkTileMat, tileBorderMat);

  // Sample continuous spline & split cleanly across Inverted-Color Tile (x: 0.80 -> 2.40)
  const totalSamples = 260;
  const preTileSamples: THREE.Vector3[] = [];
  const inTileSamples: THREE.Vector3[] = [];
  const postTileSamples: THREE.Vector3[] = [];

  for (let i = 0; i <= totalSamples; i++) {
    const pt = ROBOLUTIONS_COURSE_CURVE.getPointAt(i / totalSamples);
    if (pt.x <= 0.82) preTileSamples.push(pt);
    if (pt.x >= 0.79 && pt.x <= 2.41) inTileSamples.push(pt);
    if (pt.x >= 2.38) postTileSamples.push(pt);
  }

  const preGeo = buildRibbonGeometryFromSamples(preTileSamples, 0.038, -1.429);
  const inGeo = buildRibbonGeometryFromSamples(inTileSamples, 0.038, -1.427);
  const postGeo = buildRibbonGeometryFromSamples(postTileSamples, 0.038, -1.429);
  geos.push(preGeo, inGeo, postGeo);

  group.add(
    new THREE.Mesh(preGeo, blackLineMat),
    new THREE.Mesh(inGeo, whiteLineMat),
    new THREE.Mesh(postGeo, blackLineMat),
  );

  // Sector 1: Checkered Start Gate Strip at x = -9.15
  const startTex = createCheckeredStartTexture();
  const startMat = new THREE.MeshBasicMaterial({ map: startTex, side: THREE.DoubleSide });
  mats.push(startMat);
  const startGeo = new THREE.PlaneGeometry(0.18, 0.96);
  geos.push(startGeo);
  const startGate = new THREE.Mesh(startGeo, startMat);
  startGate.rotation.x = -Math.PI * 0.5;
  startGate.position.set(-9.15, -1.428, 0.20);
  group.add(startGate);

  // Sector 1 & 2: Subtle Orange #F05A1A Corner Apex Tick Marks
  const apexTicks: [number, number, number][] = [
    [-7.30, 1.24, 0],
    [-6.20, -0.96, 0],
    [-4.22, -1.06, Math.PI * 0.25],
    [-2.82, 1.12, -Math.PI * 0.25],
    [-1.58, 1.10, Math.PI * 0.25],
  ];
  const tickGeo = new THREE.PlaneGeometry(0.16, 0.034);
  geos.push(tickGeo);
  apexTicks.forEach(([tx, tz, rot]) => {
    const tick = new THREE.Mesh(tickGeo, orangeTickMat);
    tick.rotation.x = -Math.PI * 0.5;
    tick.rotation.z = rot;
    tick.position.set(tx, -1.428, tz);
    group.add(tick);
  });

  // Sector 3: Cross-Intersection (+ Junction at x = -0.55) & Decoy T-Branch / Loop (x = +0.20)
  const crossGeo = new THREE.PlaneGeometry(0.072, 2.35);
  geos.push(crossGeo);
  const crossLine = new THREE.Mesh(crossGeo, blackLineMat);
  crossLine.rotation.x = -Math.PI * 0.5;
  crossLine.position.set(-0.55, -1.429, 0.14);
  group.add(crossLine);

  const decoyCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0.20, 0, 0.14),
      new THREE.Vector3(0.20, 0, -0.82),
      new THREE.Vector3(-0.32, 0, -1.04),
      new THREE.Vector3(-0.98, 0, -0.78),
    ],
    false,
    'centripetal',
    0.5,
  );
  const decoySamples: THREE.Vector3[] = [];
  for (let i = 0; i <= 36; i++) decoySamples.push(decoyCurve.getPointAt(i / 36));
  const decoyGeo = buildRibbonGeometryFromSamples(decoySamples, 0.032, -1.429);
  geos.push(decoyGeo);
  group.add(new THREE.Mesh(decoyGeo, blackLineMat));

  // Secondary subtle parallel lane spur on +Z side at x = +0.20
  const spurGeo = new THREE.PlaneGeometry(0.064, 0.92);
  geos.push(spurGeo);
  const spurMesh = new THREE.Mesh(spurGeo, blackLineMat);
  spurMesh.rotation.x = -Math.PI * 0.5;
  spurMesh.position.set(0.20, -1.429, 0.60);
  group.add(spurMesh);

  // Sector 4: Inverted-Color Competition Mat Tile (x: 0.80 -> 2.40, sleek matte charcoal with crisp white line above)
  const tileGeo = new THREE.PlaneGeometry(1.62, 1.72);
  geos.push(tileGeo);
  const tileMesh = new THREE.Mesh(tileGeo, darkTileMat);
  tileMesh.rotation.x = -Math.PI * 0.5;
  tileMesh.position.set(1.60, -1.430, 0.20);
  group.add(tileMesh);

  const tileFrameGeo = new THREE.PlaneGeometry(1.68, 1.78);
  geos.push(tileFrameGeo);
  const tileFrame = new THREE.Mesh(tileFrameGeo, tileBorderMat);
  tileFrame.rotation.x = -Math.PI * 0.5;
  tileFrame.position.set(1.60, -1.431, 0.20);
  group.add(tileFrame);

  // Tiny glowing orange IR sensor-lock dot riding directly beneath E-LineBot V1's curved 15-channel arc nose
  const sensorDot = new THREE.Group();
  const dotCoreGeo = new THREE.CircleGeometry(0.042, 20);
  const dotRingGeo = new THREE.RingGeometry(0.058, 0.078, 24);
  geos.push(dotCoreGeo, dotRingGeo);
  const dotCoreMat = new THREE.MeshBasicMaterial({
    color: 0xf05a1a,
    transparent: true,
    opacity: 0.95,
    toneMapped: false,
    depthWrite: false,
  });
  const dotRingMat = new THREE.MeshBasicMaterial({
    color: 0xf05a1a,
    transparent: true,
    opacity: 0.42,
    toneMapped: false,
    depthWrite: false,
  });
  mats.push(dotCoreMat, dotRingMat);
  const dotCore = new THREE.Mesh(dotCoreGeo, dotCoreMat);
  dotCore.rotation.x = -Math.PI * 0.5;
  const dotRing = new THREE.Mesh(dotRingGeo, dotRingMat);
  dotRing.rotation.x = -Math.PI * 0.5;
  sensorDot.add(dotCore, dotRing);
  sensorDot.position.set(-9.6, -1.425, 0.20);
  sensorDot.visible = false;
  group.add(sensorDot);

  group.visible = false;
  return {
    group,
    sensorDot,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      startTex.dispose();
    },
  };
}

// Realistic sharpened wooden stick (warm natural wood shaft + tapered wood point at -X, ZERO feathers)
function createWoodenStickGroup(): THREE.Group {
  const group = new THREE.Group();
  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0xcfa065,
    roughness: 0.78,
    metalness: 0.02,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xdfba84,
    roughness: 0.68,
    metalness: 0.02,
  });

  // Shaft centered along X, total stick length ~1.06 units (tail at +0.46, sharp tip at -0.60)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.92, 12), shaftMat);
  shaft.rotation.z = Math.PI * 0.5;
  group.add(shaft);

  // Tapered sharpened wood point pointing strictly -X
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0145, 0.14, 12), tipMat);
  tip.rotation.z = Math.PI * 0.5;
  tip.position.x = -0.53;
  group.add(tip);

  group.visible = false;
  return group;
}

function createBullseyeFaceTexture(): THREE.CanvasTexture {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rings = [
      { r: 252, fill: '#f8fafc', stroke: '#cbd5e1' },
      { r: 204, fill: '#18181b', stroke: '#3f3f46' },
      { r: 156, fill: '#0284c7', stroke: '#0369a1' },
      { r: 108, fill: '#dc2626', stroke: '#991b1b' },
      { r: 60, fill: '#facc15', stroke: '#ca8a04' },
      { r: 22, fill: '#eab308', stroke: '#a16207' },
    ];
    rings.forEach((ring) => {
      ctx.beginPath();
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
      ctx.fillStyle = ring.fill;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = ring.stroke;
      ctx.stroke();
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createArcheryTargetGroup(shadowTex: THREE.CanvasTexture): {
  group: THREE.Group;
  bullseyeTex: THREE.CanvasTexture;
} {
  const group = new THREE.Group();
  const bullseyeTex = createBullseyeFaceTexture();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8c6239, roughness: 0.82, metalness: 0.04 });
  const drumMat = new THREE.MeshStandardMaterial({ color: 0xd6c7a9, roughness: 0.88, metalness: 0.02 });
  const faceMat = new THREE.MeshStandardMaterial({ map: bullseyeTex, roughness: 0.55, metalness: 0.02 });

  // Target foam/straw drum centered at ARCHER_BOW_WORLD_Y (-0.52), facing +X
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.14, 36), drumMat);
  drum.rotation.z = Math.PI * 0.5;
  drum.position.set(0, ARCHER_BOW_WORLD_Y, 0);
  group.add(drum);

  const face = new THREE.Mesh(new THREE.CircleGeometry(0.535, 36), faceMat);
  face.rotation.y = Math.PI * 0.5;
  face.position.set(0.072, ARCHER_BOW_WORLD_Y, 0);
  group.add(face);

  // Clean matte-wood 3-leg easel tripod grounded squarely at y = -1.43
  const legGeo = new THREE.CylinderGeometry(0.024, 0.028, 1.38, 10);
  const legFL = new THREE.Mesh(legGeo, woodMat);
  legFL.position.set(0.04, -0.78, 0.34);
  legFL.rotation.x = -0.22;
  group.add(legFL);

  const legFR = new THREE.Mesh(legGeo, woodMat);
  legFR.position.set(0.04, -0.78, -0.34);
  legFR.rotation.x = 0.22;
  group.add(legFR);

  const legRear = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.44, 10), woodMat);
  legRear.position.set(-0.34, -0.78, 0);
  legRear.rotation.z = -0.36;
  group.add(legRear);

  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.86), woodMat);
  crossbar.position.set(0.02, -1.06, 0);
  group.add(crossbar);

  const targetShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }),
  );
  targetShadow.rotation.x = -Math.PI * 0.5;
  targetShadow.position.set(-0.08, -1.428, 0);
  group.add(targetShadow);

  group.position.set(TARGET_STAGE_X, 0, ARCHER_STAGE_Z);
  group.visible = false;
  return { group, bullseyeTex };
}

function orientBandSegment(
  mesh: THREE.Mesh,
  a: THREE.Vector3,
  b: THREE.Vector3,
  upAxis: THREE.Vector3,
  tmpDir: THREE.Vector3,
): void {
  tmpDir.subVectors(b, a);
  const len = tmpDir.length();
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.scale.set(1, Math.max(0.001, len), 1);
  if (len > 0.0001) {
    tmpDir.divideScalar(len);
    mesh.quaternion.setFromUnitVectors(upAxis, tmpDir);
  }
}

function createSoccerBallTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    // Subtle geometric seam grid
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    for (let x = 0; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Classic black pentagon patches distributed across sphere UVs
    const drawPentagon = (cx: number, cy: number, r: number) => {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const ang = (i * Math.PI * 2) / 5 - Math.PI / 2;
        const px = cx + Math.cos(ang) * r;
        const py = cy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#111827';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#334155';
      ctx.stroke();
    };

    const patches = [
      [64, 64, 24],
      [192, 64, 24],
      [320, 64, 24],
      [448, 64, 24],
      [0, 128, 26],
      [128, 128, 26],
      [256, 128, 26],
      [384, 128, 26],
      [512, 128, 26],
      [64, 192, 24],
      [192, 192, 24],
      [320, 192, 24],
      [448, 192, 24],
    ];
    patches.forEach(([px, py, pr]) => drawPentagon(px, py, pr));
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createSoccerNetTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 3;
    const step = 32;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function createSoccerPitchGroup(): THREE.Group {
  const group = new THREE.Group();
  const lineMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const y = -1.428;
  const addLine = (cx: number, cz: number, w: number, d: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
    m.rotation.x = -Math.PI * 0.5;
    m.position.set(cx, y, cz);
    group.add(m);
  };

  // Touchlines & goal line
  addLine(-0.4, -2.45, 9.6, 0.032);
  addLine(-0.4, 2.45, 9.6, 0.032);
  addLine(4.4, 0, 0.038, 4.94);

  // Halfway line & center circle
  addLine(-2.4, 0, 0.032, 4.94);
  const centerRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.855, 48), lineMat);
  centerRing.rotation.x = -Math.PI * 0.5;
  centerRing.position.set(-2.4, y, 0);
  group.add(centerRing);

  // Penalty box (x: 2.15..4.4, z: -1.55..1.55)
  addLine(2.15, 0, 0.032, 3.14);
  addLine(3.275, -1.55, 2.28, 0.032);
  addLine(3.275, 1.55, 2.28, 0.032);

  // 6-yard box (x: 3.55..4.4, z: -0.95..0.95)
  addLine(3.55, 0, 0.028, 1.93);
  addLine(3.975, -0.95, 0.88, 0.028);
  addLine(3.975, 0.95, 0.88, 0.028);

  // Penalty spot
  const spot = new THREE.Mesh(new THREE.CircleGeometry(0.055, 20), lineMat);
  spot.rotation.x = -Math.PI * 0.5;
  spot.position.set(2.85, y, 0);
  group.add(spot);

  group.visible = false;
  return group;
}

function createSoccerGoalGroup(): {
  group: THREE.Group;
  netTex: THREE.CanvasTexture;
  backNetGeo: THREE.PlaneGeometry;
  backNetBasePos: Float32Array;
} {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.28,
    metalness: 0.25,
  });
  const netTex = createSoccerNetTexture();
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.58,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const goalH = 1.04;
  const goalW = 1.88;
  const goalD = 0.78;
  const floorY = -1.43;
  const postR = 0.032;

  // Front vertical posts & top crossbar at local x = 0
  const postGeo = new THREE.CylinderGeometry(postR, postR, goalH, 14);
  const postL = new THREE.Mesh(postGeo, postMat);
  postL.position.set(0, floorY + goalH * 0.5, -goalW * 0.5);
  group.add(postL);

  const postRMesh = new THREE.Mesh(postGeo, postMat);
  postRMesh.position.set(0, floorY + goalH * 0.5, goalW * 0.5);
  group.add(postRMesh);

  const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, goalW + postR * 2, 14), postMat);
  crossbar.rotation.x = Math.PI * 0.5;
  crossbar.position.set(0, floorY + goalH, 0);
  group.add(crossbar);

  // Rear support stanchions & ground bar
  const rearBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, goalW, 10), postMat);
  rearBar.rotation.x = Math.PI * 0.5;
  rearBar.position.set(goalD, floorY + 0.02, 0);
  group.add(rearBar);

  const topBackBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, goalW, 10), postMat);
  topBackBar.rotation.x = Math.PI * 0.5;
  topBackBar.position.set(goalD * 0.82, floorY + goalH, 0);
  group.add(topBackBar);

  const sideTopGeo = new THREE.CylinderGeometry(0.02, 0.02, goalD * 0.82, 10);
  sideTopGeo.rotateZ(Math.PI * 0.5);
  [-goalW * 0.5, goalW * 0.5].forEach((zSide) => {
    const sTop = new THREE.Mesh(sideTopGeo, postMat);
    sTop.position.set(goalD * 0.41, floorY + goalH, zSide);
    group.add(sTop);

    const sBack = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, goalH + 0.04, 10), postMat);
    sBack.position.set(goalD * 0.91, floorY + goalH * 0.5, zSide);
    sBack.rotation.z = 0.16;
    group.add(sBack);
  });

  // Top & side net panels
  const topNet = new THREE.Mesh(new THREE.PlaneGeometry(goalD * 0.82, goalW), netMat);
  topNet.rotation.x = -Math.PI * 0.5;
  topNet.position.set(goalD * 0.41, floorY + goalH, 0);
  group.add(topNet);

  [-goalW * 0.5, goalW * 0.5].forEach((zSide) => {
    const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(goalD * 0.9, goalH), netMat);
    sideNet.position.set(goalD * 0.45, floorY + goalH * 0.5, zSide);
    group.add(sideNet);
  });

  // Subdivided back net plane so it bulges/ripples outward (+X) when the soccer ball slams into it!
  const backNetGeo = new THREE.PlaneGeometry(goalW, goalH, 10, 6);
  backNetGeo.rotateY(Math.PI * 0.5);
  const backNetBasePos = new Float32Array(backNetGeo.attributes.position.array);
  const backNet = new THREE.Mesh(backNetGeo, netMat);
  backNet.position.set(goalD * 0.91, floorY + goalH * 0.5, 0);
  group.add(backNet);

  group.position.set(4.4, 0, 0);
  group.visible = false;
  return { group, netTex, backNetGeo, backNetBasePos };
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


function createSmokePuffTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 120);
    grad.addColorStop(0, 'rgba(203, 213, 225, 0.92)');
    grad.addColorStop(0.42, 'rgba(148, 163, 184, 0.52)');
    grad.addColorStop(0.76, 'rgba(148, 163, 184, 0.16)');
    grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSpotlightBeamTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const img = ctx.createImageData(w, h);
    const data = img.data;
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1); // 0 = top, 1 = bottom
      // Smooth vertical fade: 0 at top, strongest through upper-mid, gentle fade to 0 at bottom
      const vFade =
        Math.pow(Math.sin(Math.min(1, v / 0.22) * Math.PI * 0.5), 1.6) *
        Math.pow(1 - Math.max(0, (v - 0.18) / 0.82), 1.35);
      // Cone widens gently from top (0.14) to bottom (0.46) with silky Gaussian horizontal falloff to 0 at left/right edges
      const halfSpread = 0.14 + v * 0.32;
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1) - 0.5;
        const hGauss = Math.exp(-Math.pow(u / halfSpread, 2) * 2.6);
        const edgeMask = Math.max(0, 1 - Math.pow(Math.abs(u) / 0.49, 4));
        const alpha = Math.max(0, Math.min(1, vFade * hGauss * edgeMask * 0.22));
        const idx = (y * w + x) * 4;
        data[idx] = 198;
        data[idx + 1] = 232;
        data[idx + 2] = 254;
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMoteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.35, 'rgba(224, 242, 254, 0.65)');
    grad.addColorStop(1.0, 'rgba(125, 211, 252, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createObsidianStageGroup(): {
  group: THREE.Group;
  moteGeo: THREE.BufferGeometry;
  moteBasePos: Float32Array;
  beamMat: THREE.MeshBasicMaterial;
  moteMat: THREE.PointsMaterial;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // Stepped dark anodized aluminum robotics pedestal (top surface flush at y = -1.43)
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: 0x0c0e13,
    roughness: 0.36,
    metalness: 0.72,
  });
  mats.push(pedestalMat);

  const upperDeckGeo = new THREE.CylinderGeometry(1.18, 1.24, 0.14, 64);
  geos.push(upperDeckGeo);
  const upperDeck = new THREE.Mesh(upperDeckGeo, pedestalMat);
  upperDeck.position.set(0, -1.50, 0);
  group.add(upperDeck);

  const lowerStepGeo = new THREE.CylinderGeometry(1.40, 1.48, 0.08, 64);
  geos.push(lowerStepGeo);
  const lowerStep = new THREE.Mesh(lowerStepGeo, pedestalMat);
  lowerStep.position.set(0, -1.61, 0);
  group.add(lowerStep);

  // Recessed glowing cool ice-blue inner rim ring
  const blueRingGeo = new THREE.RingGeometry(1.06, 1.12, 64);
  geos.push(blueRingGeo);
  const blueRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    toneMapped: false,
    depthWrite: false,
  });
  mats.push(blueRingMat);
  const blueRing = new THREE.Mesh(blueRingGeo, blueRingMat);
  blueRing.rotation.x = -Math.PI * 0.5;
  blueRing.position.set(0, -1.428, 0);
  group.add(blueRing);

  // Warm Erovoutika orange outer accent hairline
  const orangeRingGeo = new THREE.RingGeometry(1.19, 1.216, 64);
  geos.push(orangeRingGeo);
  const orangeRingMat = new THREE.MeshBasicMaterial({
    color: 0xf05a1a,
    transparent: true,
    opacity: 0.80,
    side: THREE.DoubleSide,
    toneMapped: false,
    depthWrite: false,
  });
  mats.push(orangeRingMat);
  const orangeRing = new THREE.Mesh(orangeRingGeo, orangeRingMat);
  orangeRing.rotation.x = -Math.PI * 0.5;
  orangeRing.position.set(0, -1.429, 0);
  group.add(orangeRing);

  // Subtle concentric architectural floor grid rings fading into the obsidian void
  const gridConfigs = [
    { inner: 1.66, outer: 1.678, op: 0.20 },
    { inner: 2.24, outer: 2.256, op: 0.09 },
  ];
  gridConfigs.forEach((cfg) => {
    const gGeo = new THREE.RingGeometry(cfg.inner, cfg.outer, 64);
    geos.push(gGeo);
    const gMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: cfg.op,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    mats.push(gMat);
    const gMesh = new THREE.Mesh(gGeo, gMat);
    gMesh.rotation.x = -Math.PI * 0.5;
    gMesh.position.set(0, -1.431, 0);
    group.add(gMesh);
  });

  // Silky 4-edge-faded volumetric spotlight shaft positioned slightly behind Yanshee (z = -0.28)
  // so there are ZERO hard triangle edges and Yanshee's jet-black visor stays razor-crisp!
  const beamTex = createSpotlightBeamTexture();
  const beamGeo = new THREE.PlaneGeometry(3.8, 4.9);
  geos.push(beamGeo);
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  mats.push(beamMat);
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.set(0, 0.92, -0.28);
  beamMesh.renderOrder = 1;
  group.add(beamMesh);

  // 36 slow-drifting atmospheric light motes inside the spotlight volume
  const moteCount = 36;
  const motePositions = new Float32Array(moteCount * 3);
  const moteColors = new Float32Array(moteCount * 3);
  const cWarm = new THREE.Color(0xf8fafc);
  const cIce = new THREE.Color(0x7dd3fc);
  for (let i = 0; i < moteCount; i++) {
    const angle = i * 2.39996; // Golden angle distribution
    const radius = 0.28 + ((i * 37) % 100) / 100 * 1.12;
    const y = -1.28 + ((i * 53) % 100) / 100 * 2.95;
    motePositions[i * 3] = Math.cos(angle) * radius;
    motePositions[i * 3 + 1] = y;
    motePositions[i * 3 + 2] = Math.sin(angle) * radius;
    const col = i % 3 === 0 ? cIce : cWarm;
    moteColors[i * 3] = col.r;
    moteColors[i * 3 + 1] = col.g;
    moteColors[i * 3 + 2] = col.b;
  }
  const moteBasePos = new Float32Array(motePositions);
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
  geos.push(moteGeo);

  const moteTex = createMoteTexture();
  const moteMat = new THREE.PointsMaterial({
    size: 0.042,
    map: moteTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  mats.push(moteMat);
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.renderOrder = 3;
  group.add(motes);

  group.visible = false;
  return {
    group,
    moteGeo,
    moteBasePos,
    beamMat,
    moteMat,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      beamTex.dispose();
      moteTex.dispose();
    },
  };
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
      if (specsOpen || scrollPRef.current < 0.955) return;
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

  // Smooth 0..1 scroll progress across 6000vh (12 rich chapters — zero scroll locks)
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

    // Authentic 5-sector Philippine Robolutions multi-line competition course for Ch 6
    const robolutionsCourse = createRobolutionsCourseGroup();
    scene.add(robolutionsCourse.group);

    // Sharpened wooden stick projectile (no feathers) & 3D bullseye target for Ch 7-8
    const woodenStick = createWoodenStickGroup();
    scene.add(woodenStick);

    const { group: archeryTarget, bullseyeTex } = createArcheryTargetGroup(shadowTex);
    scene.add(archeryTarget);

    // Ch 10 Dark Pitch, 3D Goal (with animated net bulge), and patterned rolling Soccer Ball
    const soccerPitch = createSoccerPitchGroup();
    scene.add(soccerPitch);

    const {
      group: soccerGoal,
      netTex: soccerNetTex,
      backNetGeo: soccerBackNetGeo,
      backNetBasePos: soccerBackNetBasePos,
    } = createSoccerGoalGroup();
    scene.add(soccerGoal);

    const soccerBallTex = createSoccerBallTexture();
    const soccerBallMat = new THREE.MeshStandardMaterial({
      map: soccerBallTex,
      roughness: 0.42,
      metalness: 0.05,
    });
    const soccerBall = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 24), soccerBallMat);
    soccerBall.visible = false;
    scene.add(soccerBall);

    // Ch 11 Monumental Obsidian Robotics Pedestal + Volumetric Spotlight + 36 Atmospheric Motes
    const obsidianStage = createObsidianStageGroup();
    scene.add(obsidianStage.group);

    // Reusable 12-puff 3D impact smoke/dust billboard pool for Ch 9 Sumo landing & plow SLAM
    const smokePuffTex = createSmokePuffTexture();
    const smokePuffGeo = new THREE.PlaneGeometry(0.62, 0.62);
    const smokeGroup = new THREE.Group();
    scene.add(smokeGroup);
    const smokePuffs: {
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      dirX: number;
      dirY: number;
      dirZ: number;
      spread: number;
      spin: number;
    }[] = [];
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: smokePuffTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(smokePuffGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      smokeGroup.add(mesh);
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2);
      smokePuffs.push({
        mesh,
        mat,
        dirX: side * (0.38 + (tier % 3) * 0.28),
        dirY: 0.14 + (tier % 4) * 0.085,
        dirZ: ((i % 3) - 1) * 0.26,
        spread: 0.85 + (tier % 3) * 0.22,
        spin: side * (0.4 + tier * 0.12),
      });
    }

    // Steel-to-steel Sumo slam effects: expanding shockwave ring + 14 flying spark streaks
    const clashEffectGroup = new THREE.Group();
    scene.add(clashEffectGroup);
    const clashRingGeo = new THREE.RingGeometry(0.05, 0.115, 36);
    const clashRingMat = new THREE.MeshBasicMaterial({
      color: 0xf05a1a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const clashRing = new THREE.Mesh(clashRingGeo, clashRingMat);
    clashRing.visible = false;
    clashRing.renderOrder = 4;
    clashEffectGroup.add(clashRing);

    const clashSparkGeo = new THREE.PlaneGeometry(0.11, 0.018);
    const clashSparks: {
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      vx: number;
      vy: number;
      vz: number;
    }[] = [];
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfbbf24 : 0xf05a1a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(clashSparkGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      clashEffectGroup.add(mesh);
      const angle = (i / 13) * Math.PI * 0.88 + Math.PI * 0.06;
      const speed = 0.72 + (i % 4) * 0.24;
      clashSparks.push({
        mesh,
        mat,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 1.15 + 0.18,
        vz: ((i % 3) - 1) * 0.28,
      });
    }

    // Dynamic teal elastic band, sliding sight block & release lever references inside E-Archery V1
    let archerCarNode: THREE.Object3D | null = null;
    let archerStaticBand: THREE.Object3D | null = null;
    let archerReleaseLever: THREE.Object3D | null = null;
    let archerSliderBlock: THREE.Object3D | null = null;
    const archerSliderBasePos = new THREE.Vector3();
    let archerLeverBaseRotX = 0;
    let archerDynBandTop: THREE.Mesh | null = null;
    let archerDynBandBot: THREE.Mesh | null = null;
    const bandTopAnchor = new THREE.Vector3(0, 0.2655, 0.0402);
    const bandBotAnchor = new THREE.Vector3(0, 0.111, 0.0889);
    const bandRestNock = new THREE.Vector3(0, 0.188, 0.0636);
    const bandDrawnNock = new THREE.Vector3(0, 0.149, -0.072);
    const bandUpAxis = new THREE.Vector3(0, 1, 0);
    const bandTmpDir = new THREE.Vector3();
    const bandCurNock = new THREE.Vector3();
    const bandDeltaLocal = new THREE.Vector3();
    const worldRestNock = new THREE.Vector3();
    const worldDrawnNock = new THREE.Vector3();
    const worldCurNock = new THREE.Vector3();
    const railForwardDir = new THREE.Vector3();
    const railNormalDir = new THREE.Vector3();
    const muzzleStickCenter = new THREE.Vector3();
    const dynBandGeo = new THREE.CylinderGeometry(0.0024, 0.0024, 1, 10);
    const dynBandMat = new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      roughness: 0.42,
      metalness: 0.05,
    });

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

              // Attach 2-segment dynamic teal elastic band AFTER Box3 normalization so unit cylinder doesn't skew bounds
              if (carSpec.id === 'archery') {
                archerCarNode = car;
                archerStaticBand = car.getObjectByName('Teal_Elastic_Band') ?? null;
                archerReleaseLever = car.getObjectByName('Red_Release_Lever') ?? null;
                archerSliderBlock = car.getObjectByName('Crossbow_Sight_Block') ?? null;
                if (archerReleaseLever) {
                  archerLeverBaseRotX = archerReleaseLever.rotation.x;
                }
                if (archerSliderBlock) {
                  archerSliderBasePos.copy(archerSliderBlock.position);
                }
                archerDynBandTop = new THREE.Mesh(dynBandGeo, dynBandMat);
                archerDynBandBot = new THREE.Mesh(dynBandGeo, dynBandMat);
                archerDynBandTop.visible = false;
                archerDynBandBot.visible = false;
                car.add(archerDynBandTop, archerDynBandBot);
              }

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

              // Clone a second E-MEGA SUMO V1 (sumoRival) for the Ch 9 face-to-face dojo showdown
              if (carSpec.id === 'megasumo') {
                const rivalCar = car.clone(true);
                const rivalWheels: WheelSpinHandle[] = [];
                rivalCar.traverse((obj) => {
                  if (!/wheel/i.test(obj.name) || /controller|shield|pcb/i.test(obj.name)) return;
                  if (obj instanceof THREE.Mesh && obj.geometry) {
                    obj.geometry.computeBoundingBox();
                    const wb = obj.geometry.boundingBox;
                    if (wb) {
                      const wSize = new THREE.Vector3();
                      wb.getSize(wSize);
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
                      rivalWheels.push({
                        obj,
                        axis,
                        radius: Math.max(0.05, (wheelDiam * 0.5) * normScale),
                      });
                    }
                  }
                });
                carWheels.set('megasumo_rival', rivalWheels);

                const rivalWrapper = new THREE.Group();
                rivalWrapper.visible = false;
                rivalWrapper.add(rivalCar);

                const rivalShadowMat = new THREE.MeshBasicMaterial({
                  map: shadowTex,
                  transparent: true,
                  opacity: 0,
                  depthWrite: false,
                });
                carShadowMats.push(rivalShadowMat);
                const rivalShadow = new THREE.Mesh(
                  new THREE.PlaneGeometry(footX, footZ),
                  rivalShadowMat,
                );
                rivalShadow.rotation.x = -Math.PI * 0.5;
                rivalShadow.position.set(0, -1.428, 0);
                rivalWrapper.add(rivalShadow);

                fleetGroup.add(rivalWrapper);
                carRoots.set('megasumo_rival', rivalWrapper);
              }

              // Clone 2 opponent E-SoccerBot V1 defenders with subtle dark-slate/crimson accent tint so Hero's orange pops
              if (carSpec.id === 'soccerbot') {
                const oppIds = ['soccer_opp_1', 'soccer_opp_2'] as const;
                oppIds.forEach((oppId, oppIdx) => {
                  const oppCar = car.clone(true);
                  const oppWheels: WheelSpinHandle[] = [];
                  oppCar.traverse((obj) => {
                    if (obj instanceof THREE.Mesh) {
                      // Clone material & tint orange/warm hero scoop into cool dark-slate / crimson defender trim
                      const cloneTint = (m: THREE.Material) => {
                        const c = m.clone();
                        if (c instanceof THREE.MeshStandardMaterial) {
                          if (c.name === 'MAT_Erovoutika_Orange_PLA') {
                            c.color.setHex(oppIdx === 0 ? 0x27272a : 0x991b1b);
                            c.roughness = 0.44;
                            c.metalness = 0.14;
                          } else if (c.name === 'MAT_Yellow_Wheel_Hub') {
                            c.color.setHex(oppIdx === 0 ? 0x52525b : 0xb91c1c);
                          }
                        }
                        return c;
                      };
                      obj.material = Array.isArray(obj.material)
                        ? obj.material.map(cloneTint)
                        : cloneTint(obj.material);

                      if (/wheel/i.test(obj.name) && !/controller|shield|pcb/i.test(obj.name) && obj.geometry) {
                        obj.geometry.computeBoundingBox();
                        const wb = obj.geometry.boundingBox;
                        if (wb) {
                          const wSize = new THREE.Vector3();
                          wb.getSize(wSize);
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
                          oppWheels.push({
                            obj,
                            axis,
                            radius: Math.max(0.05, (wheelDiam * 0.5) * normScale),
                          });
                        }
                      }
                    }
                  });
                  carWheels.set(oppId, oppWheels);

                  const oppWrapper = new THREE.Group();
                  oppWrapper.visible = false;
                  oppWrapper.add(oppCar);

                  const oppShadowMat = new THREE.MeshBasicMaterial({
                    map: shadowTex,
                    transparent: true,
                    opacity: 0,
                    depthWrite: false,
                  });
                  carShadowMats.push(oppShadowMat);
                  const oppShadow = new THREE.Mesh(
                    new THREE.PlaneGeometry(footX, footZ),
                    oppShadowMat,
                  );
                  oppShadow.rotation.x = -Math.PI * 0.5;
                  oppShadow.position.set(0, -1.428, 0);
                  oppWrapper.add(oppShadow);

                  fleetGroup.add(oppWrapper);
                  carRoots.set(oppId, oppWrapper);
                });
              }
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
    let smoothP = scrollPRef.current;

    const targetCamPos = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();
    const scCam1 = new THREE.Vector3();
    const scCam2 = new THREE.Vector3();
    const scCam3 = new THREE.Vector3();
    const scCam4 = new THREE.Vector3();
    const scCam5 = new THREE.Vector3();
    const scLook1 = new THREE.Vector3();
    const scLook2 = new THREE.Vector3();
    const scLook3 = new THREE.Vector3();
    const scLook4 = new THREE.Vector3();
    const scLook5 = new THREE.Vector3();
    const coursePt = new THREE.Vector3();
    const courseTan = new THREE.Vector3();
    const courseTanPrev = new THREE.Vector3();
    const courseTanNext = new THREE.Vector3();
    const ch6CamA = new THREE.Vector3();
    const ch6CamB = new THREE.Vector3();
    const ch6CamC = new THREE.Vector3();
    const ch6LookA = new THREE.Vector3();
    const ch6LookB = new THREE.Vector3();
    const ch6LookC = new THREE.Vector3();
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
      const damp = reducedMotion ? 1 : 1 - Math.exp(-dt * 4.8);
      const scrollDamp = reducedMotion ? 1 : 1 - Math.exp(-dt * 6.5);
      smoothP = lerp(smoothP, scrollPRef.current, scrollDamp);

      const p = smoothP;
      const activeIdx = selectedModelIdxRef.current;

      // Damped normalized pointer for subtle studio camera & head response (no card tilt)
      if (finePointer && !reducedMotion) {
        pointerRef.current.nx = lerp(pointerRef.current.nx, pointerRef.current.targetNx, damp * 0.7);
        pointerRef.current.ny = lerp(pointerRef.current.ny, pointerRef.current.targetNy, damp * 0.7);
      } else {
        pointerRef.current.nx = 0;
        pointerRef.current.ny = 0;
      }

      // Reset all robot visibilities & storyboard props each frame before computing chapter state
      carRoots.forEach((g) => {
        g.visible = false;
        g.rotation.set(0, 0, 0);
        g.scale.setScalar(1);
      });
      robolutionsCourse.group.visible = false;
      robolutionsCourse.sensorDot.visible = false;
      woodenStick.visible = false;
      woodenStick.rotation.set(0, 0, 0);
      archeryTarget.visible = false;
      archeryTarget.position.set(TARGET_STAGE_X, 0, ARCHER_STAGE_Z);
      soccerPitch.visible = false;
      soccerGoal.visible = false;
      soccerBall.visible = false;
      obsidianStage.group.visible = false;
      for (let i = 0; i < smokePuffs.length; i++) {
        smokePuffs[i].mesh.visible = false;
        smokePuffs[i].mat.opacity = 0;
      }
      clashRing.visible = false;
      clashRingMat.opacity = 0;
      for (let i = 0; i < clashSparks.length; i++) {
        clashSparks[i].mesh.visible = false;
        clashSparks[i].mat.opacity = 0;
      }
      if (archerStaticBand) archerStaticBand.visible = true;
      if (archerDynBandTop) archerDynBandTop.visible = false;
      if (archerDynBandBot) archerDynBandBot.visible = false;
      if (archerReleaseLever) archerReleaseLever.rotation.x = archerLeverBaseRotX;
      if (archerSliderBlock) archerSliderBlock.position.copy(archerSliderBasePos);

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

      const setArcherDynamicBand = (drawAmount: number, snapVibration = 0) => {
        if (!archerDynBandTop || !archerDynBandBot) return;
        if (archerStaticBand) archerStaticBand.visible = false;
        archerDynBandTop.visible = true;
        archerDynBandBot.visible = true;
        bandCurNock.lerpVectors(bandRestNock, bandDrawnNock, clamp(drawAmount, 0, 1));
        bandCurNock.z += snapVibration;
        orientBandSegment(archerDynBandTop, bandTopAnchor, bandCurNock, bandUpAxis, bandTmpDir);
        orientBandSegment(archerDynBandBot, bandBotAnchor, bandCurNock, bandUpAxis, bandTmpDir);
        // Move Crossbow_Sight_Block backward/forward in exact 1:1 lockstep with the teal rubber band nock
        if (archerSliderBlock) {
          bandDeltaLocal.subVectors(bandCurNock, bandRestNock);
          archerSliderBlock.position.copy(archerSliderBasePos).add(bandDeltaLocal);
        }
      };

      let tYansheeVis = true;
      let tYansheeX = 0.0;
      let tYansheeYaw = 0.0;
      let tHeadYaw = 0.0;
      let tShadowX = 0.0;
      let tShadowScale = 1.0;
      let tSumoShadowMult = 1.0;

      const isPortrait = camera.aspect < 0.85;

      if (p < 0.058) {
        // CH 1: Dramatic Head Zoom Hero on pure black (0.000 -> 0.058)
        const t = smoothstep(0.0, 0.058, p);
        targetCamPos.set(lerp(0.0, -0.35, t), lerp(1.25, 1.02, t), lerp(1.18, 2.05, t));
        targetLookAt.set(lerp(0.0, -0.18, t), lerp(1.25, 0.96, t), 0.0);
        tYansheeYaw = lerp(0.0, 0.22, t);
        tHeadYaw = lerp(0.0, -0.10, t);
      } else if (p < 0.118) {
        // CH 2: Sweep Out & Reveal Glowing Blue Chest Core (0.058 -> 0.118)
        const t = smoothstep(0.058, 0.118, p);
        targetCamPos.set(lerp(-0.35, -0.84, t), lerp(1.02, 0.42, t), lerp(2.05, 3.65, t));
        targetLookAt.set(lerp(-0.18, -0.74, t), lerp(0.96, 0.24, t), 0.0);
        tYansheeX = lerp(0.0, 0.24, t);
        tYansheeYaw = lerp(0.22, -0.24, t);
        tHeadYaw = lerp(-0.10, -0.06, t);
      } else if (p < 0.175) {
        // CH 3: Dynamic Full-Body 3/4 Orbital Crane Sweep during Dark-to-White Card Morph (0.118 -> 0.175)
        const t = smoothstep(0.118, 0.175, p);
        targetCamPos.set(lerp(-0.55, 0.0, t), lerp(-0.38, 0.28, t), lerp(5.75, 6.15, t));
        targetLookAt.set(lerp(-0.28, 0.0, t), lerp(-0.08, -0.02, t), 0.0);
        tYansheeX = lerp(0.18, 0.0, t);
        tYansheeYaw = lerp(-0.42, 0.46, t);
        tHeadYaw = lerp(-0.06, 0.04, t);
      } else if (p < 0.232) {
        // CH 4: Pure White Blur-to-Sharp Manifesto in Upper Space + Yanshee Gliding Strictly Below (0.175 -> 0.232)
        const t = smoothstep(0.175, 0.232, p);
        targetCamPos.set(lerp(0.0, 0.58, t), lerp(0.24, 0.26, t), lerp(5.85, 5.75, t));
        targetLookAt.set(0.0, lerp(0.96, 1.38, t), 0.0);
        tYansheeYaw = lerp(0.46, 0.24, t);
        tYansheeX = lerp(0.0, -0.35, t);
      } else if (p < 0.305) {
        // CH 5: 5-Platform Forward Drive-By Parade (0.232 -> 0.305)
        const t = clamp((p - 0.232) / 0.073, 0, 1);
        const travel = t * 9.2;
        tYansheeVis = false;
        targetCamPos.set(0.0, 0.24, 5.85);
        targetLookAt.set(0.0, -0.76, 0.0);

        PARADE_ORDER.forEach((item, idx) => {
          const g = carRoots.get(item.id);
          if (!g) return;
          g.visible = true;
          const xPos = -1.7 + travel - idx * 1.55;
          const zPos = idx % 2 === 0 ? 0.14 : -0.14;
          if (item.id === 'archery') {
            const archeryScale = 0.86;
            g.scale.setScalar(archeryScale);
            g.position.set(xPos, 1.43 * (archeryScale - 1), zPos);
            g.rotation.set(0.0, Math.PI * 0.45, 0.0);
          } else {
            g.position.set(xPos, 0.0, zPos);
            g.rotation.set(0.0, -Math.PI * 0.45, 0.0);
            setCarWheelTravel(item.id, travel);
          }
        });
      } else if (p < 0.450) {
        // CH 6: Authentic 5-Sector Philippine Robolutions Line-Follower Course -> Camera Locks & Zooms IN on E-Archery V1 Base (0.305 -> 0.450, 870vh!)
        const u = clamp((p - 0.305) / 0.145, 0, 1);
        tYansheeVis = false;
        robolutionsCourse.group.visible = true;

        ROBOLUTIONS_COURSE_CURVE.getPointAt(u, coursePt);
        ROBOLUTIONS_COURSE_CURVE.getTangentAt(u, courseTan);
        ROBOLUTIONS_COURSE_CURVE.getTangentAt(Math.max(0, u - 0.014), courseTanPrev);
        ROBOLUTIONS_COURSE_CURVE.getTangentAt(Math.min(1, u + 0.014), courseTanNext);

        const headingYaw = Math.atan2(-courseTan.x, -courseTan.z);
        const turnCross = courseTanPrev.x * courseTanNext.z - courseTanPrev.z * courseTanNext.x;
        const leanRoll = reducedMotion ? 0 : clamp(turnCross * 0.22, -0.075, 0.075);

        const linebot = carRoots.get('linebot');
        if (linebot) {
          const lineScale = 1.06;
          linebot.visible = true;
          linebot.position.set(coursePt.x, 1.43 * (lineScale - 1), coursePt.z);
          linebot.scale.setScalar(lineScale);
          linebot.rotation.set(0.0, headingYaw, leanRoll);
          setCarWheelTravel('linebot', u * ROBOLUTIONS_COURSE_LENGTH);
        }

        // Tiny glowing orange IR sensor-lock dot riding directly beneath E-LineBot V1's curved 15-channel front arc
        if (coursePt.x < 6.6) {
          robolutionsCourse.sensorDot.visible = true;
          robolutionsCourse.sensorDot.position.set(
            coursePt.x + courseTan.x * 0.56,
            -1.425,
            coursePt.z + courseTan.z * 0.56,
          );
          const pulse = reducedMotion ? 1.0 : 0.92 + Math.sin(now * 0.014) * 0.14;
          robolutionsCourse.sensorDot.scale.setScalar(pulse);
        }

        const archery = carRoots.get('archery');
        if (archery) {
          archery.visible = true;
          archery.position.set(ARCHER_STAGE_X, 0.0, ARCHER_STAGE_Z);
          archery.rotation.set(0.0, -Math.PI * 0.5, 0.0);
        }

        // Continuous 3-angle smoothstep Steadicam across Ch 6 (ZERO hard camera cuts):
        // Angle A (u: 0.00->0.30): Low front-3/4 hero chase through Start Gate & Double S-Chicane
        ch6CamA.set(
          coursePt.x + (isPortrait ? 0.55 : 0.95),
          isPortrait ? -0.18 : -0.34,
          isPortrait ? 3.95 : 2.85,
        );
        ch6LookA.set(coursePt.x + 0.12, -1.06, coursePt.z * 0.65);

        // Angle B (u: 0.30->0.68): Elevated tactical crane showcasing 90° zigzag, + junction, decoy branches & inverted tile
        ch6CamB.set(
          coursePt.x + (isPortrait ? 0.15 : 0.25),
          isPortrait ? 2.25 : 1.78,
          isPortrait ? 5.35 : 4.45,
        );
        ch6LookB.set(coursePt.x + 0.35, -1.16, coursePt.z * 0.32);

        // Angle C (u: 0.68->1.00): Swoops back low alongside E-LineBot past E-Archery -> locks & zooms into E-Archery base
        const camFollowX = Math.min(coursePt.x, ARCHER_STAGE_X);
        const lockBlend = smoothstep(0.76, 0.94, u);
        const baseZoomBlend = smoothstep(0.86, 1.0, u);
        ch6CamC.set(
          lerp(camFollowX - (isPortrait ? 0 : 0.28), ARCHER_STAGE_X, lockBlend),
          lerp(0.12, -1.04, baseZoomBlend),
          lerp(isPortrait ? 4.45 : 3.85, isPortrait ? 3.1 : 2.45, baseZoomBlend),
        );
        ch6LookC.set(
          lerp(camFollowX, ARCHER_STAGE_X, lockBlend),
          lerp(-1.05, -1.18, baseZoomBlend),
          lerp(coursePt.z * 0.4, ARCHER_STAGE_Z, lockBlend),
        );

        const bAB = smoothstep(0.24, 0.36, u);
        const bBC = smoothstep(0.64, 0.76, u);
        targetCamPos.copy(ch6CamA).lerp(ch6CamB, bAB).lerp(ch6CamC, bBC);
        targetLookAt.copy(ch6LookA).lerp(ch6LookB, bAB).lerp(ch6LookC, bBC);
      } else if (p < 0.525) {
        // CH 7: Bottom Base Close-Up -> Slow Tilt UP to Top Bow Close-Up -> Slider + Teal V-Band Recharge -> Fire Straight Along Rail (0.450 -> 0.525)
        tYansheeVis = false;
        robolutionsCourse.group.visible = true;

        const archery = carRoots.get('archery');
        if (archery) {
          archery.visible = true;
          archery.position.set(ARCHER_STAGE_X, 0.0, ARCHER_STAGE_Z);
          archery.rotation.set(0.0, -Math.PI * 0.5, 0.0);
          archery.updateMatrixWorld(true);
        }

        let railPitch = -0.27;
        if (archerCarNode) {
          worldRestNock.copy(bandRestNock);
          worldDrawnNock.copy(bandDrawnNock);
          archerCarNode.localToWorld(worldRestNock);
          archerCarNode.localToWorld(worldDrawnNock);
          railForwardDir.subVectors(worldRestNock, worldDrawnNock).normalize();
          railNormalDir.set(railForwardDir.y, -railForwardDir.x, 0).normalize();
          if (railNormalDir.y < 0) railNormalDir.negate();
          railPitch = Math.atan2(-railForwardDir.y, -railForwardDir.x);
          muzzleStickCenter
            .copy(worldRestNock)
            .addScaledVector(railForwardDir, 0.46)
            .addScaledVector(railNormalDir, 0.018);
        }

        const tiltT = smoothstep(0.454, 0.484, p);
        const drawT = smoothstep(0.484, 0.512, p);
        const fireT = clamp((p - 0.512) / 0.013, 0, 1);

        const baseZ = isPortrait ? 3.1 : 2.45;
        const bowZ = isPortrait ? 2.45 : 1.98;
        targetCamPos.set(
          ARCHER_STAGE_X - lerp(0.0, 0.06, tiltT),
          lerp(-1.04, -0.32, tiltT),
          lerp(baseZ, bowZ, tiltT),
        );
        targetLookAt.set(
          ARCHER_STAGE_X - lerp(0.0, 0.08, tiltT),
          lerp(-1.18, -0.26, tiltT),
          ARCHER_STAGE_Z,
        );

        if (p < 0.512) {
          const effDraw = reducedMotion ? 0.85 : drawT;
          setArcherDynamicBand(effDraw, 0);
          if (archerReleaseLever) {
            archerReleaseLever.rotation.x = archerLeverBaseRotX - effDraw * 0.24;
          }
          if (p >= 0.472 && archerCarNode) {
            woodenStick.visible = true;
            worldCurNock.lerpVectors(worldRestNock, worldDrawnNock, effDraw);
            woodenStick.rotation.set(0, 0, railPitch);
            woodenStick.position
              .copy(worldCurNock)
              .addScaledVector(railForwardDir, 0.46)
              .addScaledVector(railNormalDir, 0.018);
          }
        } else {
          const snapAmt = Math.max(0, 1 - fireT * 4.5);
          const vib = reducedMotion ? 0 : Math.sin(fireT * Math.PI * 6) * Math.exp(-fireT * 5) * 0.015;
          setArcherDynamicBand(snapAmt, vib);
          if (archerReleaseLever) {
            archerReleaseLever.rotation.x = archerLeverBaseRotX + 0.22;
          }
          woodenStick.visible = true;
          woodenStick.rotation.set(0, 0, railPitch);
          woodenStick.position
            .copy(muzzleStickCenter)
            .addScaledVector(railForwardDir, fireT * 1.35);
        }
      } else if (p < 0.585) {
        // CH 8: Closer Follow Zoom on Flying Wooden Stick -> Smooth Leveling -> Dead-Center Bullseye Target Impact (0.525 -> 0.585)
        tYansheeVis = false;
        archeryTarget.visible = true;

        const archery = carRoots.get('archery');
        if (archery) {
          archery.visible = true;
          archery.position.set(ARCHER_STAGE_X, 0.0, ARCHER_STAGE_Z);
          archery.rotation.set(0.0, -Math.PI * 0.5, 0.0);
          archery.updateMatrixWorld(true);
        }

        let railPitch = -0.27;
        let launchStartX = ARCHER_STAGE_X - 1.35;
        let launchStartY = ARCHER_BOW_WORLD_Y + 0.32;
        if (archerCarNode) {
          worldRestNock.copy(bandRestNock);
          worldDrawnNock.copy(bandDrawnNock);
          archerCarNode.localToWorld(worldRestNock);
          archerCarNode.localToWorld(worldDrawnNock);
          railForwardDir.subVectors(worldRestNock, worldDrawnNock).normalize();
          railNormalDir.set(railForwardDir.y, -railForwardDir.x, 0).normalize();
          if (railNormalDir.y < 0) railNormalDir.negate();
          railPitch = Math.atan2(-railForwardDir.y, -railForwardDir.x);
          muzzleStickCenter
            .copy(worldRestNock)
            .addScaledVector(railForwardDir, 0.46)
            .addScaledVector(railNormalDir, 0.018)
            .addScaledVector(railForwardDir, 1.35);
          launchStartX = muzzleStickCenter.x;
          launchStartY = muzzleStickCenter.y;
        }

        const flightT = clamp((p - 0.525) / 0.046, 0, 1); // Hits bullseye at p = 0.571
        const impactT = clamp((p - 0.571) / 0.014, 0, 1);
        const embedCenterX = TARGET_STAGE_X + 0.56;
        const stickX = lerp(launchStartX, embedCenterX, flightT);
        const stickY =
          lerp(launchStartY, ARCHER_BOW_WORLD_Y, smoothstep(0.0, 0.78, flightT)) +
          Math.sin(flightT * Math.PI) * 0.06;
        const stickPitch = lerp(railPitch, 0.0, smoothstep(0.06, 0.72, flightT));

        woodenStick.visible = true;
        woodenStick.position.set(stickX, stickY, ARCHER_STAGE_Z);
        if (impactT > 0 && !reducedMotion) {
          const quiver = Math.sin(impactT * Math.PI * 8) * Math.exp(-impactT * 4.5) * 0.038;
          woodenStick.rotation.z = quiver;
        } else {
          woodenStick.rotation.z = stickPitch;
        }

        const settleBlend = smoothstep(0.561, 0.581, p);
        const camX = lerp(stickX + 0.25, TARGET_STAGE_X + 1.55, settleBlend);
        const camZ = isPortrait ? lerp(2.75, 4.15, settleBlend) : lerp(2.12, 3.25, settleBlend);
        targetCamPos.set(
          camX,
          lerp(stickY + 0.08, ARCHER_BOW_WORLD_Y + 0.22, settleBlend),
          camZ,
        );
        targetLookAt.set(
          lerp(stickX - 0.14, TARGET_STAGE_X + 0.18, settleBlend),
          lerp(stickY, ARCHER_BOW_WORLD_Y + 0.14, settleBlend),
          ARCHER_STAGE_Z,
        );
      } else if (p < 0.720) {
        // CH 9: Unhurried 6-Beat Sumo Showdown (0.585 -> 0.720, 810vh!):
        // 9A (0.585->0.602) Target Exits 100% Off LEFT -> 9B (0.602->0.620) Left Sumo Fast Drop + 12-Puff Smoke
        // -> 9C (0.620->0.650) Drive Right to Standby Right Sumo + Tight Face-Off (2.08)
        // -> 9D (0.650->0.668) Zoom OUT (3.55) & Wind-Up (0.90->1.24)
        // -> 9E (0.668->0.703) Deliberate SLAM (1.24->0.740, dead-flush steel-to-steel + shockwave/sparks) + Unhurried Pushing Battle
        // -> 9F (0.703->0.720) Middle-Gap Plunge (0.45) -> White Flash (0.715) -> Pure Black (0.720)
        tYansheeVis = false;
        const dojoX = TARGET_STAGE_X + 1.55; // -3.30
        const sumo1StartX = dojoX - 2.45; // -5.75
        const sumo = carRoots.get('megasumo');
        const sumoRival = carRoots.get('megasumo_rival');
        const sumoScale = 1.06;

        const updateSmokeBurst = (centerX: number, centerZ: number, burstT: number, intensity = 0.68) => {
          if (reducedMotion || burstT <= 0.001 || burstT >= 0.999) return;
          const easeOut = 1 - Math.pow(1 - burstT, 2.2);
          const fade = Math.sin(burstT * Math.PI) * intensity;
          const sc = lerp(0.35, 1.28, easeOut);
          for (let i = 0; i < smokePuffs.length; i++) {
            const sp = smokePuffs[i];
            sp.mesh.visible = true;
            sp.mesh.position.set(
              centerX + sp.dirX * easeOut * 1.15 * sp.spread,
              -1.36 + sp.dirY * easeOut * 0.95,
              centerZ + sp.dirZ * easeOut * 0.85,
            );
            sp.mesh.scale.setScalar(sc * (0.82 + (i % 3) * 0.16));
            sp.mesh.rotation.z = sp.spin * easeOut;
            sp.mat.opacity = fade * (0.75 + (i % 2) * 0.25);
          }
        };

        if (p < 0.602) {
          // BEAT 9A (0.585 -> 0.602): Target + embedded stick exit 100% off LEFT edge — NO Sumos visible!
          const slideT = smoothstep(0.585, 0.600, p);
          const targetSlideX = lerp(TARGET_STAGE_X, TARGET_STAGE_X - 7.0, slideT);
          if (targetSlideX > -10.5) {
            archeryTarget.visible = true;
            archeryTarget.position.set(targetSlideX, 0, ARCHER_STAGE_Z);
            woodenStick.visible = true;
            woodenStick.position.set(targetSlideX + 0.56, ARCHER_BOW_WORLD_Y, ARCHER_STAGE_Z);
          }
          const prePan = smoothstep(0.594, 0.602, p);
          targetCamPos.set(
            lerp(dojoX, sumo1StartX, prePan),
            lerp(ARCHER_BOW_WORLD_Y + 0.22, -0.58, prePan),
            lerp(isPortrait ? 4.15 : 3.25, isPortrait ? 4.1 : 3.05, prePan),
          );
          targetLookAt.set(
            lerp(TARGET_STAGE_X + 0.18, sumo1StartX, prePan),
            lerp(ARCHER_BOW_WORLD_Y + 0.14, -0.78, prePan),
            lerp(ARCHER_STAGE_Z, 0.15, prePan),
          );
        } else {
          // Beats 9B -> 9F: Target is 100% GONE!
          const dropT = clamp((p - 0.602) / 0.016, 0, 1); // 0.602 -> 0.618 (fast drop + bounce)
          const landingSmokeT = clamp((p - 0.614) / 0.022, 0, 1); // 0.614 -> 0.636 (12-puff bottom smoke burst)
          const driveT = smoothstep(0.620, 0.650, p); // 0.620 -> 0.650 (Left Sumo drives right to standby Right Sumo)
          const faceOffBlend = smoothstep(0.635, 0.650, p);
          const zoomOutT = smoothstep(0.650, 0.668, p); // 0.650 -> 0.668 (Zoom OUT & wind-up 0.90 -> 1.24)
          const slamT = smoothstep(0.668, 0.679, p); // 0.668 -> 0.679 (Deliberate SLAM 1.24 -> 0.740)
          const slamSmokeT = clamp((p - 0.676) / 0.017, 0, 1);
          const pushT = clamp((p - 0.679) / 0.024, 0, 1); // 0.679 -> 0.703 (Unhurried Left <-> Right pushing battle)
          const gapZoomT = smoothstep(0.703, 0.720, p); // 0.703 -> 0.720 (Middle-gap plunge)

          let sumoY = 0.0;
          if (!reducedMotion && p < 0.620) {
            if (dropT < 0.74) {
              const g = dropT / 0.74;
              sumoY = lerp(2.4, 0.0, g * g);
              tSumoShadowMult = clamp(g * g, 0.1, 1.0);
            } else {
              const b = (dropT - 0.74) / 0.26;
              sumoY = Math.sin(b * Math.PI) * 0.11;
              tSumoShadowMult = 1.0;
            }
          }

          let sumo1X = sumo1StartX;
          let sumo2X = dojoX + 0.90;
          let shudder = 0;
          let shakeX = 0;
          let shakeY = 0;
          let sumo1Wheels = 0;
          let sumo2Wheels = 0;

          if (p < 0.650) {
            sumo1X = lerp(sumo1StartX, dojoX - 0.90, driveT);
            sumo2X = dojoX + 0.90;
            sumo1Wheels = driveT * 3.15;
            sumo2Wheels = 0;
            if (landingSmokeT > 0 && landingSmokeT < 1) {
              updateSmokeBurst(sumo1StartX, 0.25, landingSmokeT, 0.66);
            }
          } else if (p < 0.668) {
            const halfGap = lerp(0.90, 1.24, zoomOutT);
            sumo1X = dojoX - halfGap;
            sumo2X = dojoX + halfGap;
            sumo1Wheels = 3.15 - zoomOutT * 0.65;
            sumo2Wheels = -zoomOutT * 0.65;
          } else {
            // Dead-flush steel-to-steel plow contact at halfGap = 0.740 (ZERO white gap!) + shockwave & spark burst
            const slamRecoil =
              !reducedMotion && p >= 0.677 && p < 0.684
                ? Math.sin(((p - 0.677) / 0.007) * Math.PI) * 0.012
                : 0;
            const halfGap = lerp(1.24, 0.740, slamT) + slamRecoil;
            const pushOffset =
              p >= 0.679 && !reducedMotion
                ? Math.sin(pushT * Math.PI * 3.0) * 0.42 * (1 - gapZoomT * 0.88)
                : 0;
            sumo1X = dojoX - halfGap + pushOffset;
            sumo2X = dojoX + halfGap + pushOffset;
            if (!reducedMotion && p < 0.703) {
              shudder = Math.sin((slamT + pushT) * Math.PI * 18) * 0.024;
              const impactShake =
                p >= 0.676 && p < 0.685
                  ? Math.sin(((p - 0.676) / 0.009) * Math.PI * 5) * Math.exp(-(p - 0.676) * 220) * 0.072
                  : 0;
              shakeX = impactShake;
              shakeY = Math.abs(impactShake) * 0.65;
            }
            const seamX = (sumo1X + sumo2X) * 0.5;
            if (slamSmokeT > 0 && slamSmokeT < 1) {
              updateSmokeBurst(seamX, 0.25, slamSmokeT, 0.76);
            }
            // Shockwave ring + 14 flying steel-clash sparks right at the plow contact seam
            const clashFxT = clamp((p - 0.676) / 0.019, 0, 1);
            if (!reducedMotion && clashFxT > 0 && clashFxT < 1) {
              clashRing.visible = true;
              clashRing.position.set(seamX, -1.22, 0.22);
              clashRing.scale.setScalar(lerp(0.25, 4.2, clashFxT));
              clashRingMat.opacity = Math.sin(clashFxT * Math.PI) * (1 - clashFxT * 0.45) * 0.85;

              for (let i = 0; i < clashSparks.length; i++) {
                const sp = clashSparks[i];
                sp.mesh.visible = true;
                const sx = seamX + sp.vx * clashFxT * 1.15;
                const sy = -1.24 + sp.vy * clashFxT * 1.1 - 0.85 * clashFxT * clashFxT;
                const sz = 0.24 + sp.vz * clashFxT;
                sp.mesh.position.set(sx, Math.max(-1.41, sy), sz);
                const dy = sp.vy * 1.1 - 1.7 * clashFxT;
                sp.mesh.rotation.set(0, 0, Math.atan2(dy, sp.vx * 1.15));
                sp.mesh.scale.set(lerp(1.25, 0.35, clashFxT), 1, 1);
                sp.mat.opacity = Math.sin(clashFxT * Math.PI) * 0.95;
              }
            }
            sumo1Wheels = 2.5 + slamT * 1.5 + pushT * 4.8;
            sumo2Wheels = -0.65 + slamT * 1.5 + pushT * 4.8;
          }

          if (sumo) {
            sumo.visible = true;
            sumo.scale.setScalar(sumoScale);
            sumo.position.set(sumo1X, sumoY + 1.43 * (sumoScale - 1), 0.15);
            sumo.rotation.set(shudder, -Math.PI * 0.5, 0.0);
            setCarWheelTravel('megasumo', sumo1Wheels);
          }

          if (sumoRival && p >= 0.620) {
            sumoRival.visible = true;
            sumoRival.scale.setScalar(sumoScale);
            sumoRival.position.set(sumo2X, 1.43 * (sumoScale - 1), 0.15);
            sumoRival.rotation.set(-shudder, Math.PI * 0.5, 0.0);
            setCarWheelTravel('megasumo_rival', sumo2Wheels);
          }

          // Continuous smoothstep-blended steadicam across 9B -> 9C -> 9D -> 9E -> 9F (ZERO hard jumps!)
          const dropLookLift = (1 - smoothstep(0.602, 0.620, p)) * 0.24;
          const centerX = (sumo1X + sumo2X) * 0.5;
          const trackCamX = lerp(lerp(sumo1X + 0.08, dojoX, faceOffBlend), centerX, zoomOutT);
          const camZ_bc = lerp(isPortrait ? 4.1 : 3.05, isPortrait ? 3.15 : 2.08, driveT);
          const camZ_de = lerp(camZ_bc, isPortrait ? 4.85 : 3.55, zoomOutT);
          const camZ = lerp(camZ_de, 0.45, gapZoomT);

          const camY_bc = lerp(-0.66 + dropLookLift * 0.35, isPortrait ? -0.68 : -0.78, driveT);
          const camY_de = lerp(camY_bc, isPortrait ? -0.48 : -0.56, zoomOutT);
          const camY = lerp(camY_de, -1.04, gapZoomT);

          const lookY_bc = lerp(-0.94 + dropLookLift, isPortrait ? -0.92 : -0.94, driveT);
          const lookY_de = lerp(lookY_bc, -0.90, zoomOutT);
          const lookY = lerp(lookY_de, -1.08, gapZoomT);

          targetCamPos.set(trackCamX + shakeX, camY + shakeY, camZ);
          targetLookAt.set(trackCamX, lookY, 0.15);
        }
      } else if (p < 0.910) {
        // CH 10: PURE BLACK DARK PITCH — E-SoccerBot V1 "La Croqueta" vs. 2 Opponents -> Chase -> GOAL! (0.720 -> 0.910, 1140vh!)
        tYansheeVis = false;
        soccerPitch.visible = true;
        soccerGoal.visible = true;
        soccerBall.visible = true;

        const hero = carRoots.get('soccerbot');
        const opp1 = carRoots.get('soccer_opp_1');
        const opp2 = carRoots.get('soccer_opp_2');

        const sT = clamp((p - 0.720) / 0.190, 0, 1);

        let heroX = -4.2;
        let heroZ = 0.0;
        let heroYaw = -Math.PI * 0.5;
        let heroRoll = 0.0;
        let heroPitch = 0.0;
        let ballLateralLead = 0.0;

        if (p < 0.758) {
          // Angle 1 Approach (0.720 -> 0.758)
          const u = smoothstep(0.720, 0.758, p);
          heroX = lerp(-4.2, -2.35, u);
          heroZ = 0.0;
          heroYaw = -Math.PI * 0.5;
          heroPitch = !reducedMotion ? Math.sin(u * Math.PI) * 0.035 : 0;
        } else if (p < 0.802) {
          // Angle 2 LA CROQUETA (0.758 -> 0.802): wide collision-free lateral cut (+1.28 -> -1.18) with lean-in body roll
          const u = clamp((p - 0.758) / 0.044, 0, 1);
          heroX = lerp(-2.35, 1.62, u);
          if (u < 0.48) {
            const c1 = smoothstep(0.0, 0.48, u);
            heroZ = Math.sin(c1 * Math.PI) * 1.28;
            const dZ = Math.cos(c1 * Math.PI);
            heroYaw = -Math.PI * 0.5 - dZ * 0.38;
            heroRoll = !reducedMotion ? dZ * 0.075 : 0;
            ballLateralLead = dZ * 0.11;
          } else {
            const c2 = smoothstep(0.48, 1.0, u);
            heroZ = -Math.sin(c2 * Math.PI) * 1.18;
            const dZ = -Math.cos(c2 * Math.PI);
            heroYaw = -Math.PI * 0.5 - dZ * 0.36;
            heroRoll = !reducedMotion ? dZ * 0.075 : 0;
            ballLateralLead = dZ * 0.11;
          }
        } else if (p < 0.844) {
          // Angle 3 Breakaway Sprint (0.802 -> 0.844)
          const u = smoothstep(0.802, 0.844, p);
          heroX = lerp(1.62, 2.42, u);
          heroZ = lerp(0.0, 0.04, u);
          heroYaw = -Math.PI * 0.5;
          heroPitch = !reducedMotion ? Math.sin(u * Math.PI) * 0.045 : 0;
        } else if (p < 0.878) {
          // Angle 4 Strike Follow-Through (0.844 -> 0.878)
          const u = smoothstep(0.844, 0.878, p);
          heroX = lerp(2.42, 2.74, u);
          heroZ = 0.04;
          heroYaw = -Math.PI * 0.5;
          heroPitch = !reducedMotion ? -Math.sin(Math.min(1, u * 2.2) * Math.PI) * 0.055 : 0;
        } else {
          // Angle 5 GOAL Celebration Victory Turn (0.878 -> 0.910)
          const u = smoothstep(0.878, 0.910, p);
          heroX = 2.74;
          heroZ = 0.04;
          heroYaw = reducedMotion ? -Math.PI * 0.5 : lerp(-Math.PI * 0.5, -Math.PI * 0.78, u);
        }

        const soccerScale = 0.96;
        if (hero) {
          hero.visible = true;
          hero.scale.setScalar(soccerScale);
          hero.position.set(heroX, 1.43 * (soccerScale - 1), heroZ);
          hero.rotation.set(heroPitch, heroYaw, heroRoll);
          setCarWheelTravel('soccerbot', Math.min(sT, 0.82) * 14.2);
        }

        // Opponent #1 & #2: Strict collision-free spacing (>= 1.85 center-to-center buffer across every frame!)
        let opp1X = -0.35;
        let opp1Z = -0.32;
        let opp1Yaw = Math.PI * 0.5;
        let opp1Roll = 0.0;
        let opp1Pitch = 0.0;
        let opp2X = 1.85;
        let opp2Z = 0.56;
        let opp2Yaw = Math.PI * 0.5;
        let opp2Roll = 0.0;
        let opp2Pitch = 0.0;
        let oppTravel = 0;

        if (p < 0.758) {
          const u = smoothstep(0.720, 0.758, p);
          opp1X = lerp(-0.15, -0.35, u);
          opp1Z = -0.32;
          opp2X = lerp(2.05, 1.85, u);
          opp2Z = 0.56;
          oppTravel = u * 0.55;
        } else if (p < 0.802) {
          const u = smoothstep(0.758, 0.802, p);
          const l1 = smoothstep(0.0, 0.48, u);
          opp1X = lerp(-0.35, -1.05, l1);
          opp1Z = lerp(-0.32, -1.16, l1);
          opp1Yaw = lerp(Math.PI * 0.5, -Math.PI * 0.36, smoothstep(0.54, 1.0, u));
          opp1Roll = !reducedMotion ? -Math.sin(l1 * Math.PI) * 0.06 : 0;

          const l2 = smoothstep(0.38, 0.88, u);
          opp2X = lerp(1.85, 0.65, l2);
          opp2Z = lerp(0.56, 1.28, l2);
          opp2Yaw = lerp(Math.PI * 0.5, -Math.PI * 0.42, smoothstep(0.76, 1.0, u));
          opp2Roll = !reducedMotion ? Math.sin(l2 * Math.PI) * 0.06 : 0;
          oppTravel = 0.55 + u * 1.65;
        } else if (p < 0.878) {
          const u = smoothstep(0.802, 0.878, p);
          opp1X = lerp(-1.05, 0.68, u);
          opp1Z = lerp(-1.16, -1.14, u);
          opp1Yaw = -Math.PI * 0.52;
          opp1Pitch = !reducedMotion ? Math.sin(u * Math.PI) * 0.04 : 0;

          opp2X = lerp(0.65, 1.12, u);
          opp2Z = lerp(1.28, 1.24, u);
          opp2Yaw = -Math.PI * 0.48;
          opp2Pitch = !reducedMotion ? Math.sin(u * Math.PI) * 0.04 : 0;
          oppTravel = 2.2 + u * 6.4;
        } else {
          // Brake cleanly outside box with >= 1.88 center-to-center clearance from Hero (ZERO scoop/wheel overlap!)
          const u = smoothstep(0.878, 0.902, p);
          opp1X = lerp(0.68, 0.86, u);
          opp1Z = -1.14;
          opp1Yaw = -Math.PI * 0.52;
          opp1Pitch = !reducedMotion ? -Math.sin(u * Math.PI) * 0.05 : 0;

          opp2X = lerp(1.12, 1.24, u);
          opp2Z = 1.24;
          opp2Yaw = -Math.PI * 0.48;
          opp2Pitch = !reducedMotion ? -Math.sin(u * Math.PI) * 0.05 : 0;
          oppTravel = 8.6 + u * 0.45;
        }

        if (opp1) {
          opp1.visible = true;
          opp1.scale.setScalar(soccerScale);
          opp1.position.set(opp1X, 1.43 * (soccerScale - 1), opp1Z);
          opp1.rotation.set(opp1Pitch, opp1Yaw, opp1Roll);
          setCarWheelTravel('soccer_opp_1', oppTravel);
        }
        if (opp2) {
          opp2.visible = true;
          opp2.scale.setScalar(soccerScale);
          opp2.position.set(opp2X, 1.43 * (soccerScale - 1), opp2Z);
          opp2.rotation.set(opp2Pitch, opp2Yaw, opp2Roll);
          setCarWheelTravel('soccer_opp_2', oppTravel);
        }

        let ballX = heroX + 0.56;
        let ballY = -1.27;
        let ballZ = heroZ;
        let netBulge = 0;

        if (p < 0.844) {
          const fwdX = -Math.sin(heroYaw);
          const fwdZ = -Math.cos(heroYaw);
          ballX = heroX + fwdX * 0.56;
          ballZ = heroZ + fwdZ * 0.56 + ballLateralLead;
          ballY = -1.27;
        } else if (p < 0.879) {
          const kickT = clamp((p - 0.844) / 0.035, 0, 1);
          ballX = lerp(2.98, 4.96, kickT);
          ballY = -1.27 + Math.sin(kickT * Math.PI * 0.78) * 0.38;
          ballZ = lerp(0.04, -0.14, kickT);
        } else {
          const settleT = clamp((p - 0.879) / 0.031, 0, 1);
          ballX = lerp(4.96, 4.74, smoothstep(0.0, 0.52, settleT));
          const bounceArc = !reducedMotion
            ? Math.abs(Math.sin(settleT * Math.PI * 2.1)) * Math.exp(-settleT * 3.4) * 0.28
            : 0;
          ballY = -1.27 + bounceArc;
          ballZ = -0.14;
          netBulge = reducedMotion
            ? 0.16
            : Math.sin(Math.min(1, settleT * 2.4) * Math.PI) * 0.28 +
              Math.exp(-settleT * 4) * 0.12;
        }

        soccerBall.position.set(ballX, ballY, ballZ);
        if (!reducedMotion) {
          soccerBall.rotation.z = -(ballX / 0.16);
          soccerBall.rotation.x = ballZ / 0.16;
        }

        const netPosAttr = soccerBackNetGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < netPosAttr.count; i++) {
          const bx = soccerBackNetBasePos[i * 3];
          const by = soccerBackNetBasePos[i * 3 + 1];
          const bz = soccerBackNetBasePos[i * 3 + 2];
          if (netBulge > 0.002) {
            const dz = bz - ballZ;
            const dy = by - (ballY - (-1.43 + 0.52));
            const falloff = Math.exp(-(dz * dz + dy * dy) * 3.8);
            netPosAttr.setXYZ(i, bx + netBulge * falloff, by, bz);
          } else {
            netPosAttr.setXYZ(i, bx, by, bz);
          }
        }
        netPosAttr.needsUpdate = true;

        // CONTINUOUS STADIUM SPIDERCAM / STEADICAM BLEND across all 5 broadcast angles (ZERO hard teleports!)
        scCam1.set(heroX + 2.35, -0.68, isPortrait ? 3.55 : 2.55);
        scLook1.set(heroX + 0.45, -1.08, heroZ);

        scCam2.set(heroX - 0.15, isPortrait ? 2.65 : 2.15, isPortrait ? 5.65 : 4.55);
        scLook2.set(heroX + 0.25, isPortrait ? -0.68 : -0.82, 0.0);

        scCam3.set(heroX - 3.35, -0.58, isPortrait ? 1.85 : 1.15);
        scLook3.set(heroX + 1.15, -1.06, 0.0);

        scCam4.set(3.55, -0.45, isPortrait ? 4.35 : 3.25);
        scLook4.set(3.55, -1.04, 0.0);

        scCam5.set(2.55, isPortrait ? 0.55 : 0.42, isPortrait ? 5.25 : 3.85);
        scLook5.set(3.55, isPortrait ? -0.72 : -0.88, 0.0);

        const b12 = smoothstep(0.748, 0.768, p);
        const b23 = smoothstep(0.792, 0.812, p);
        const b34 = smoothstep(0.834, 0.854, p);
        const b45 = smoothstep(0.868, 0.888, p);

        targetCamPos
          .copy(scCam1)
          .lerp(scCam2, b12)
          .lerp(scCam3, b23)
          .lerp(scCam4, b34)
          .lerp(scCam5, b45);
        targetLookAt
          .copy(scLook1)
          .lerp(scLook2, b12)
          .lerp(scLook3, b23)
          .lerp(scLook4, b34)
          .lerp(scLook5, b45);
      } else if (p < 0.958) {
        // CH 11: Monumental Obsidian Impact Stage — Pedestal + Volumetric Spotlight + Motes + Low-Angle Hero Push-In (0.910 -> 0.958)
        const t = smoothstep(0.910, 0.958, p);
        const stageX = isPortrait ? 0.0 : -0.35;
        obsidianStage.group.visible = true;
        obsidianStage.group.position.set(stageX, 0.0, 0.0);

        // Gently drift the 36 atmospheric light motes upward inside the spotlight volume (static under reduced motion)
        const motePosAttr = obsidianStage.moteGeo.attributes.position as THREE.BufferAttribute;
        const drift = reducedMotion ? 0 : (now * 0.00018) % 2.95;
        for (let i = 0; i < motePosAttr.count; i++) {
          const bx = obsidianStage.moteBasePos[i * 3];
          const by = obsidianStage.moteBasePos[i * 3 + 1];
          const bz = obsidianStage.moteBasePos[i * 3 + 2];
          let ny = by + drift;
          if (ny > 1.67) ny -= 2.95;
          const sway = reducedMotion ? 0 : Math.sin(now * 0.0007 + i) * 0.03;
          motePosAttr.setXYZ(i, bx + sway, ny, bz);
        }
        motePosAttr.needsUpdate = true;

        if (isPortrait) {
          targetCamPos.set(0.0, lerp(-0.18, 0.02, t), lerp(7.8, 7.1, t));
          targetLookAt.set(0.0, lerp(-0.24, -0.20, t), 0.0);
        } else {
          targetCamPos.set(lerp(0.62, 0.72, t), lerp(-0.14, 0.04, t), lerp(7.05, 6.35, t));
          targetLookAt.set(lerp(0.48, 0.56, t), lerp(0.06, 0.02, t), 0.0);
        }
        tYansheeX = stageX;
        tYansheeYaw = lerp(-0.22, 0.28, t);
        tHeadYaw = lerp(0.10, -0.06, t);
        tShadowX = stageX;
      } else {
        // CH 12: Avelon Interactive 6-Model 3D Studio Finale + Bottom Bento Bar (0.955 -> 1.000)
        const activeModel = SHOWCASE_MODELS[activeIdx] ?? SHOWCASE_MODELS[0];
        if (activeModel.glb === null) {
          tYansheeVis = true;
          tYansheeX = 0.0;
          tYansheeYaw = 0.22;
          targetCamPos.set(0.0, 0.18, 7.45);
          targetLookAt.set(0.0, isPortrait ? -0.22 : -0.12, 0.0);
        } else if (activeModel.id === 'archery') {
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

      // Portrait / mobile camera framing compensation
      if (isPortrait) {
        const pf = clamp((0.85 - camera.aspect) / 0.4, 0, 1);
        if (p < 0.305 || p >= 0.958) {
          targetCamPos.x *= 0.22;
          targetLookAt.x *= 0.22;
        }
        if (p < 0.450 || p >= 0.958) {
          targetCamPos.z += pf * 1.55;
        }
        if (p >= 0.175 && p < 0.305) {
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
        curYansheeYaw + (p >= 0.958 && activeIdx === 0 ? dragOrbitRef.current.yawOffset : 0);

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

      // Lighting adapts seamlessly across Dark Hero -> White Gallery -> Pure Black Pitch -> Dramatic Chiaroscuro Ch 11 -> White Finale
      const inWhite1 = smoothstep(0.118, 0.162, p) * (1 - smoothstep(0.713, 0.720, p));
      const inWhite2 = smoothstep(0.946, 0.970, p);
      const lightFactor = clamp(inWhite1 + inWhite2, 0, 1);
      const ch11Drama = smoothstep(0.902, 0.918, p) * (1 - smoothstep(0.952, 0.964, p));

      ambientLight.intensity = lerp(lerp(0.38, 0.74, lightFactor), 0.22, ch11Drama);
      keyLight.intensity = lerp(lerp(1.38, 1.72, lightFactor), 1.22, ch11Drama);
      fillLight.intensity = lerp(lerp(0.74, 1.04, lightFactor), 0.56, ch11Drama);
      orangeRim.intensity = lerp(lerp(1.18, 0.32, lightFactor), 2.45, ch11Drama);
      cyanRim.intensity = lerp(lerp(0.96, 0.28, lightFactor), 2.15, ch11Drama);
      obsidianStage.beamMat.opacity = 0.85 * ch11Drama;
      obsidianStage.moteMat.opacity = 0.45 * ch11Drama;

      // Yanshee contact shadow only when Yanshee is visible; robots carry their own per-robot shadows
      shadowPlane.position.x = lerp(shadowPlane.position.x, tShadowX, damp);
      shadowPlane.scale.setScalar(lerp(shadowPlane.scale.x, tShadowScale, damp));
      shadowMat.opacity = tYansheeVis ? lerp(0.0, 0.42, lightFactor) : 0.0;

      const carShadowOp = lerp(0.0, 0.26, lightFactor) * tSumoShadowMult;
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
      robolutionsCourse.dispose();
      bullseyeTex.dispose();
      soccerNetTex.dispose();
      soccerBallTex.dispose();
      soccerBallMat.dispose();
      soccerBackNetGeo.dispose();
      smokePuffTex.dispose();
      smokePuffGeo.dispose();
      smokePuffs.forEach((sp) => sp.mat.dispose());
      clashRingGeo.dispose();
      clashRingMat.dispose();
      clashSparkGeo.dispose();
      clashSparks.forEach((sp) => sp.mat.dispose());
      obsidianStage.dispose();
      dynBandGeo.dispose();
      dynBandMat.dispose();
      chestEmblem3DMat.dispose();
      envTarget?.dispose();
      renderer.dispose();
    };
  }, []);

  // Chapter transition curves across 6000vh (12 continuous chapters — extended 5-sector Ch 6 Robolutions course)
  const heroOverlayOpacity = 1 - smoothstep(0.010, 0.048, scrollP);
  const heroOverlayBlur = smoothstep(0.010, 0.048, scrollP) * 8;

  const ch2Opacity = smoothstep(0.062, 0.080, scrollP) * (1 - smoothstep(0.106, 0.120, scrollP));

  // White gallery ground active during Ch3..Ch9 (0.118..0.720) and Ch12 Finale (0.958..1.0)
  const whitePhase1 = smoothstep(0.118, 0.162, scrollP) * (1 - smoothstep(0.713, 0.720, scrollP));
  const whitePhase2 = smoothstep(0.946, 0.970, scrollP);
  const lightCanvasProgress = clamp(whitePhase1 + whitePhase2, 0, 1);
  const isLightTheme = lightCanvasProgress >= 0.45;

  // Ch9 -> Ch10 White Impact Flash peaking at p = 0.715 before cutting cleanly to Pure Black at 0.720
  const impactFlashOpacity = prefersReducedMotion
    ? 0
    : smoothstep(0.707, 0.715, scrollP) * (1 - smoothstep(0.715, 0.723, scrollP));

  // Avelon dark-to-white rounded card morph during Ch3 (0.118..0.175)
  const cardMorph = smoothstep(0.118, 0.144, scrollP) * (1 - smoothstep(0.162, 0.184, scrollP));
  const stageScale = 1 - cardMorph * (isMobile ? 0.08 : 0.16);
  const stageRadius = Math.round(cardMorph * 24);
  const darkStageOpacity = 1 - lightCanvasProgress;

  // Ch4 Manifesto word-by-word blur reveal (0.175..0.232)
  const manifestoOpacity =
    smoothstep(0.175, 0.192, scrollP) * (1 - smoothstep(0.220, 0.234, scrollP));
  const manifestoWordProgress = clamp((scrollP - 0.182) / 0.038, 0, 1);

  // Ch5 5-Platform Forward Parade (0.232..0.305)
  const paradeOpacity = smoothstep(0.234, 0.252, scrollP) * (1 - smoothstep(0.292, 0.305, scrollP));
  const paradeT = clamp((scrollP - 0.232) / 0.073, 0, 1);
  let activeParadeIdx = 0;
  let minParadeDist = Infinity;
  PARADE_ORDER.forEach((_, idx) => {
    const dist = Math.abs(-1.7 + paradeT * 9.2 - idx * 1.55);
    if (dist < minParadeDist) {
      minParadeDist = dist;
      activeParadeIdx = idx;
    }
  });

  // Ch6 5-Sector Robolutions Line-Follower Course -> Lock on E-Archery V1 (0.305..0.450, 870vh)
  const trackRunOpacity = smoothstep(0.309, 0.326, scrollP) * (1 - smoothstep(0.404, 0.420, scrollP));

  // Ch7 Archer Recharge & Fire Sharpened Wooden Stick (0.450..0.525)
  const archerOpacity = smoothstep(0.454, 0.470, scrollP) * (1 - smoothstep(0.512, 0.525, scrollP));

  // Ch8 Flying Wooden Stick -> Bullseye Target Impact (0.525..0.585)
  const targetHitOpacity = smoothstep(0.529, 0.544, scrollP) * (1 - smoothstep(0.573, 0.585, scrollP));

  // Ch9 E-MEGA SUMO V1 Drop + Smoke -> Face-Off -> Zoom Out -> Deliberate Slam & Pushing Battle -> Flash (0.585..0.720)
  const sumoPovOpacity = smoothstep(0.602, 0.616, scrollP) * (1 - smoothstep(0.701, 0.711, scrollP));

  // Ch10 Dark Pitch E-SoccerBot V1 "La Croqueta" -> Chase -> GOAL! (0.720..0.910)
  const soccerOpacity = smoothstep(0.725, 0.741, scrollP) * (1 - smoothstep(0.897, 0.910, scrollP));

  // Ch11 Obsidian Contrast Impact Band — Solo Yanshee (0.910..0.958)
  const impactOpacity = smoothstep(0.914, 0.927, scrollP) * (1 - smoothstep(0.947, 0.958, scrollP));

  // Ch12 Bottom Avelon 6-Model Bento Bar (0.958..1.000)
  const bentoReveal = smoothstep(0.958, 0.980, scrollP);
  const activeShowcase = SHOWCASE_MODELS[selectedModelIdx] ?? SHOWCASE_MODELS[0];

  const activeChapterNum =
    scrollP < 0.058
      ? '01'
      : scrollP < 0.118
        ? '02'
        : scrollP < 0.175
          ? '03'
          : scrollP < 0.232
            ? '04'
            : scrollP < 0.305
              ? '05'
              : scrollP < 0.450
                ? '06'
                : scrollP < 0.525
                  ? '07'
                  : scrollP < 0.585
                    ? '08'
                    : scrollP < 0.720
                      ? '09'
                      : scrollP < 0.910
                        ? '10'
                        : scrollP < 0.958
                          ? '11'
                          : '12';

  const activeNav =
    scrollP < 0.118
      ? 'overview'
      : scrollP < 0.232
        ? 'philosophy'
        : scrollP < 0.910
          ? 'fleet'
          : scrollP < 0.958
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
      className="relative h-[6000vh] w-full overflow-x-clip font-sans antialiased"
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
                { id: 'philosophy', label: 'Mission', p: 0.205 },
                { id: 'fleet', label: '3D Fleet', p: 0.268 },
                { id: 'impact', label: 'Impact', p: 0.934 },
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
            12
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
                <span className="font-mono text-white/45 tabular-nums">02 / 12</span>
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

        {/* CHAPTER 3: Full-Body 3/4 Orbital Crane Sweep — Clean Editorial Spec Callouts Flanking Yanshee */}
        {cardMorph > 0.12 && (
          <div
            style={{ opacity: cardMorph }}
            className="pointer-events-none absolute inset-0 z-20 mx-auto flex max-w-[1360px] flex-col justify-end px-5 pb-8 sm:flex-row sm:items-center sm:justify-between sm:px-10 sm:pb-0 lg:px-16"
          >
            {/* Left Studio Callout (Desktop) */}
            <div className="hidden max-w-[230px] flex-col gap-5 sm:flex">
              <div
                style={{
                  borderColor: isLightTheme ? 'rgba(10,10,10,0.14)' : 'rgba(255,255,255,0.18)',
                }}
                className="border-t pt-3 transition-colors duration-300"
              >
                <div className="flex items-center gap-2 text-[11px] font-medium">
                  <span
                    style={{ color: isLightTheme ? 'rgba(10,10,10,0.4)' : 'rgba(255,255,255,0.45)' }}
                    className="font-mono tabular-nums"
                  >
                    03 / 12
                  </span>
                  <span className="text-[#F05A1A]">Hardware Architecture</span>
                </div>
                <p
                  style={{ color: isLightTheme ? '#0A0A0A' : '#FFFFFF' }}
                  className="mt-1.5 font-display text-lg font-medium tracking-[-0.025em] transition-colors duration-300"
                >
                  17-DOF Servo Frame
                </p>
                <p
                  style={{ color: isLightTheme ? '#52525B' : 'rgba(255,255,255,0.68)' }}
                  className="mt-1 text-xs leading-relaxed transition-colors duration-300"
                >
                  Anodized aluminum shell with smart digital bus actuators.
                </p>
              </div>
            </div>

            {/* Right Studio Callouts (Desktop) */}
            <div className="hidden max-w-[230px] flex-col gap-5 text-right sm:flex">
              <div
                style={{
                  borderColor: isLightTheme ? 'rgba(10,10,10,0.14)' : 'rgba(255,255,255,0.18)',
                }}
                className="border-t pt-3 transition-colors duration-300"
              >
                <p
                  style={{ color: isLightTheme ? '#0A0A0A' : '#FFFFFF' }}
                  className="font-display text-base font-medium tracking-[-0.02em] transition-colors duration-300"
                >
                  Python · ROS · OpenCV
                </p>
                <p
                  style={{ color: isLightTheme ? '#52525B' : 'rgba(255,255,255,0.68)' }}
                  className="mt-1 text-xs leading-relaxed transition-colors duration-300"
                >
                  Open-source SDK for vision, kinematics, and classroom labs.
                </p>
              </div>
              <div
                style={{
                  borderColor: isLightTheme ? 'rgba(10,10,10,0.14)' : 'rgba(255,255,255,0.18)',
                }}
                className="border-t pt-3 transition-colors duration-300"
              >
                <p
                  style={{ color: isLightTheme ? '#0A0A0A' : '#FFFFFF' }}
                  className="font-display text-base font-medium tracking-[-0.02em] transition-colors duration-300"
                >
                  Raspberry Pi 4 Core
                </p>
                <p
                  style={{ color: isLightTheme ? '#52525B' : 'rgba(255,255,255,0.68)' }}
                  className="mt-1 text-xs leading-relaxed transition-colors duration-300"
                >
                  Paired with STM32 co-processor, HD camera, and 9-axis IMU.
                </p>
              </div>
            </div>

            {/* Compact Mobile Callout Strip (Cleanly below Yanshee) */}
            <div
              style={{
                backgroundColor: isLightTheme ? 'rgba(244,244,245,0.9)' : 'rgba(10,10,10,0.82)',
                color: isLightTheme ? '#0A0A0A' : '#FFFFFF',
                borderColor: isLightTheme ? 'rgba(10,10,10,0.08)' : 'rgba(255,255,255,0.12)',
              }}
              className="mx-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full border px-4 py-2 text-[11px] font-medium backdrop-blur-md sm:hidden"
            >
              <span>17-DOF Servo Frame</span>
              <span className="opacity-35">·</span>
              <span>Python · ROS · OpenCV</span>
              <span className="opacity-35">·</span>
              <span>Raspberry Pi 4</span>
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
                <span className="font-mono text-[#0A0A0A]/40 tabular-nums">05 / 12</span>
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

        {/* CHAPTER 6: 5-Sector Robolutions Competition Course -> Lock on E-Archery V1 (Upper Clean White Space) */}
        {trackRunOpacity > 0.01 && (
          <div
            style={{ opacity: trackRunOpacity }}
            className="pointer-events-none absolute inset-x-0 top-[78px] z-20 mx-auto max-w-2xl px-6 text-center sm:top-[88px]"
          >
            <div className="inline-flex items-center gap-2.5 text-xs font-medium">
              <span className="font-mono text-[#0A0A0A]/40 tabular-nums">06 / 12</span>
              <span className="text-[#F05A1A]">Autonomous Line Tracing</span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-medium leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-4xl">
              {scrollP < 0.352
                ? '15-channel IR precision at race pace'
                : scrollP < 0.402
                  ? '90° chicane & cross-junction lock'
                  : 'Inverted-line sensor tracking'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-lg text-sm leading-[1.5] text-[#52525B]">
              {scrollP < 0.352
                ? 'E-LineBot V1 launches through the Robolutions start gate and carves the opening S-chicane.'
                : scrollP < 0.402
                  ? 'PID steering snaps through 90° hairpins and holds straight across decoy T-branches.'
                  : 'Automatic polarity inversion locks the white line across the charcoal tile past E-Archery V1.'}
            </p>
          </div>
        )}

        {/* CHAPTER 7: E-Archery V1 Bottom-to-Top Tilt -> Recharge & Launch (Upper Clean White Space) */}
        {archerOpacity > 0.01 && (
          <div
            style={{ opacity: archerOpacity }}
            className="pointer-events-none absolute inset-x-0 top-[86px] z-20 mx-auto max-w-2xl px-6 text-center sm:top-[96px]"
          >
            <div className="inline-flex items-center gap-2.5 text-xs font-medium">
              <span className="font-mono text-[#0A0A0A]/40 tabular-nums">07 / 12</span>
              <span className="text-[#F05A1A]">E-Archery V1 Launcher</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-medium leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-4xl">
              {scrollP < 0.510 ? 'Draw tension. Lock elevation.' : 'Release. Straight on target.'}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-[1.55] text-[#52525B]">
              MG996R elevation control and ultrasonic rangefinding prime the recurve elastic band before launch.
            </p>
          </div>
        )}

        {/* CHAPTER 8: Follow Flying Wooden Stick -> Bullseye Target Impact (Upper Clean White Space) */}
        {targetHitOpacity > 0.01 && (
          <div
            style={{ opacity: targetHitOpacity }}
            className="pointer-events-none absolute inset-x-0 top-[86px] z-20 mx-auto max-w-2xl px-6 text-center sm:top-[96px]"
          >
            <div className="inline-flex items-center gap-2.5 text-xs font-medium">
              <span className="font-mono text-[#0A0A0A]/40 tabular-nums">08 / 12</span>
              <span className="text-[#F05A1A]">National Arenas</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-medium leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-4xl">
              {scrollP < 0.568 ? 'Robolutions, ERamps & CRABS' : 'Dead-center bullseye accuracy'}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-[1.55] text-[#52525B]">
              Student teams calibrate sensors, actuators, and firmware across 20+ official competition categories.
            </p>
          </div>
        )}

        {/* CHAPTER 9: E-MEGA SUMO V1 Drop -> Standby Face-Off -> Pushing Battle (Upper Clean White Space) */}
        {sumoPovOpacity > 0.01 && (
          <div
            style={{ opacity: sumoPovOpacity }}
            className="pointer-events-none absolute inset-x-0 top-[86px] z-20 mx-auto max-w-2xl px-6 text-center sm:top-[96px]"
          >
            <div className="inline-flex items-center gap-2.5 text-xs font-medium">
              <span className="font-mono text-[#0A0A0A]/40 tabular-nums">09 / 12</span>
              <span className="text-[#F05A1A]">E-MEGA SUMO V1</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-medium leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-4xl">
              {scrollP < 0.668 ? 'Heavy-traction 4WD. Built for the dojo.' : 'Steel to steel. Full-torque clash.'}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-[1.55] text-[#52525B]">
              Low-clearance angled steel plow and 3-facet Sharp IR opponent detection array.
            </p>
          </div>
        )}

        {/* Ch 9 -> Ch 10 Full-Screen White Impact Flash (disabled under prefers-reduced-motion) */}
        {impactFlashOpacity > 0.01 && (
          <div
            aria-hidden="true"
            style={{ opacity: impactFlashOpacity }}
            className="pointer-events-none fixed inset-0 z-30 bg-white"
          />
        )}

        {/* CHAPTER 10: Pure Black Dark Pitch — E-SoccerBot V1 "La Croqueta" vs. 2 Opponents -> GOAL! */}
        {soccerOpacity > 0.01 && (
          <div
            style={{ opacity: soccerOpacity }}
            className="pointer-events-none absolute inset-x-0 top-[86px] z-20 mx-auto max-w-2xl px-6 text-center sm:top-[96px]"
          >
            <div className="inline-flex items-center gap-2.5 text-xs font-medium">
              <span className="font-mono text-white/45 tabular-nums">10 / 12</span>
              <span className="text-[#F05A1A]">eROBOLUTION Robot Soccer</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-medium leading-[1.04] tracking-[-0.035em] text-white sm:text-4xl">
              {scrollP < 0.758
                ? 'Ball control at arena speed.'
                : scrollP < 0.802
                  ? 'La Croqueta. Past two defenders.'
                  : scrollP < 0.844
                    ? 'Breakaway sprint to the box.'
                    : scrollP < 0.878
                      ? 'Kicker scoop fires.'
                      : 'GOAL.'}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-[1.55] text-white/70">
              Dual TT gearmotors, reinforced front kicker scoop, and 2×18650 power engineered for autonomous arena play.
            </p>
          </div>
        )}

        {/* CHAPTER 11: Monumental Obsidian Impact Band — Architectural Credentials (Right Negative Space) */}
        {impactOpacity > 0.01 && (
          <div
            style={{ opacity: impactOpacity }}
            className="pointer-events-none absolute inset-0 z-20"
          >
            {/* Subtle dark architectural vignette behind right-side credentials so Yanshee stays the visual hero */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 hidden w-[46%] bg-gradient-to-l from-black/75 via-black/35 to-transparent sm:block"
            />
            <div className="relative mx-auto flex h-full max-w-[1360px] items-end justify-end px-5 pb-8 sm:items-center sm:px-8 sm:pb-0 lg:px-12">
              <div className="w-full max-w-md rounded-2xl border border-white/12 bg-black/75 p-5 backdrop-blur-md sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
                <div className="flex items-center gap-2.5 text-xs font-medium">
                  <span className="font-mono text-white/45 tabular-nums">11 / 12</span>
                  <span className="text-[#F05A1A]">Verified credentials &amp; reach</span>
                </div>
                <h2 className="mt-2.5 font-display text-2xl font-medium leading-[1.04] tracking-[-0.035em] text-white sm:text-4xl">
                  Trusted by schools and employers nationwide
                </h2>
                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-white/12 pt-5">
                  {IMPACT_STATS.map((s) => (
                    <div key={s.value} className="border-l border-white/12 pl-3.5">
                      <dt className="font-display text-lg font-medium tracking-tight text-white tabular-nums sm:text-2xl">
                        {s.value}
                      </dt>
                      <dd className="mt-1 text-xs leading-snug text-white/65">
                        {s.label}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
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
