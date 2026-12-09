import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUpRight,
  Moon,
  Sun,
} from 'lucide-react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GalleryTunnel } from '../components/GalleryTunnel';

interface StorySlide {
  num: string;
  chapter: string;
  title: string;
  body: string;
  camPos: [number, number, number];
  lookAt: [number, number, number];
  robotYaw: number;
  headYaw: number;
  headPitch: number;
  armR: number;
  armL: number;
  pelvisShift: number;
  align: 'left' | 'right';
  rimWarm: number;
  rimCool: number;
}

interface TapRipple {
  id: number;
  x: number;
  y: number;
}

const DARK_BG = '#06080d';
const LIGHT_BG = '#f5f7fb';

// Deliberately offset lookAt.x on Slides 2-6 so the robot occupies one clean half
// and editorial copy sits in pure negative studio space on the opposite half.
const SLIDES: StorySlide[] = [
  {
    num: '01',
    chapter: 'Welcome',
    title: 'Welcome to Erovoutika International Academy',
    body: 'Where curiosity grows into real-world robotics engineering. Join learners across the Philippines building autonomous machines, embedded AI, and hands-on hardware.',
    camPos: [0, 1.25, 1.16],
    lookAt: [0, 1.25, 0],
    robotYaw: 0,
    headYaw: 0,
    headPitch: 0,
    armR: 0,
    armL: 0,
    pelvisShift: 0,
    align: 'left',
    rimWarm: 1.0,
    rimCool: 1.0,
  },
  {
    num: '02',
    chapter: 'Computer Vision',
    title: 'See, sense, and decide in real time',
    body: 'Learn to build vision and voice pipelines directly on programmable humanoid robots with Python, ROS, and guided mentor support.',
    camPos: [-0.62, 0.92, 2.78],
    lookAt: [-0.52, 0.88, 0],
    robotYaw: -0.22,
    headYaw: -0.14,
    headPitch: 0.01,
    armR: 0.1,
    armL: -0.06,
    pelvisShift: -0.02,
    align: 'left',
    rimWarm: 1.0,
    rimCool: 1.25,
  },
  {
    num: '03',
    chapter: 'Hands-On Hardware',
    title: 'Learn on real hardware, not just slides',
    body: 'Every program pairs clear fundamentals with real servo actuation, sensor calibration, and live circuit labs designed for beginners and builders alike.',
    camPos: [0.64, 0.56, 2.38],
    lookAt: [0.54, 0.54, 0],
    robotYaw: 0.24,
    headYaw: 0.14,
    headPitch: 0.02,
    armR: 0.24,
    armL: -0.04,
    pelvisShift: 0.03,
    align: 'right',
    rimWarm: 1.35,
    rimCool: 0.9,
  },
  {
    num: '04',
    chapter: 'Verified Credentials',
    title: 'Earn skills that schools and employers trust',
    body: 'Complete structured assessments to earn QR-verifiable certificates aligned with CompTIA and PRC-accredited cohorts.',
    camPos: [-0.62, 0.22, 2.38],
    lookAt: [-0.52, 0.2, 0],
    robotYaw: -0.24,
    headYaw: -0.14,
    headPitch: 0.02,
    armR: 0.04,
    armL: -0.24,
    pelvisShift: -0.03,
    align: 'left',
    rimWarm: 1.1,
    rimCool: 1.2,
  },
  {
    num: '05',
    chapter: 'National Arenas',
    title: 'Compete together at Robolutions, ERamps & CRABS',
    body: 'Bring your team onto national and international competition mats with autonomous robots engineered inside EIRA cohorts.',
    camPos: [0.62, -0.1, 2.48],
    lookAt: [0.52, -0.12, 0],
    robotYaw: 0.2,
    headYaw: 0.1,
    headPitch: 0.02,
    armR: 0.28,
    armL: -0.06,
    pelvisShift: 0.04,
    align: 'right',
    rimWarm: 1.35,
    rimCool: 0.95,
  },
  {
    num: '06',
    chapter: 'Nationwide Community',
    title: '56,000+ learners. 61 Philippine partners.',
    body: 'Join a welcoming community of universities, schools, instructors, and industry leaders advancing robotics from Luzon to Mindanao.',
    camPos: [-0.58, -0.68, 2.58],
    lookAt: [-0.48, -0.7, 0],
    robotYaw: -0.12,
    headYaw: 0.0,
    headPitch: 0.02,
    armR: 0.04,
    armL: -0.04,
    pelvisShift: 0.02,
    align: 'left',
    rimWarm: 1.3,
    rimCool: 1.0,
  },
  {
    num: '07',
    chapter: 'Welcome In',
    title: 'We are ready when you are',
    body: 'Step into Erovoutika International Academy and start building with us.',
    camPos: [0, 1.275, 0.78],
    lookAt: [0, 1.275, 0],
    robotYaw: 0,
    headYaw: 0,
    headPitch: 0,
    armR: 0,
    armL: 0,
    pelvisShift: 0,
    align: 'left',
    rimWarm: 1.0,
    rimCool: 1.15,
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function formatSignedDeg(rad: number): string {
  const deg = (rad * 180) / Math.PI;
  const sign = deg >= 0 ? '+' : '';
  return `${sign}${deg.toFixed(1)}°`;
}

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

function createGlowingEyeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 118);
    grad.addColorStop(0, 'rgba(191, 219, 254, 1)');
    grad.addColorStop(0.24, 'rgba(59, 130, 246, 0.98)');
    grad.addColorStop(0.48, 'rgba(37, 99, 235, 0.72)');
    grad.addColorStop(0.75, 'rgba(29, 78, 216, 0.22)');
    grad.addColorStop(1, 'rgba(29, 78, 216, 0)');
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
  if (!pos) return false;

  const isMedallionVert = (idx: number) => {
    const x = pos.getX(idx);
    const y = pos.getY(idx);
    const z = pos.getZ(idx);
    return z > 0.0582 && Math.abs(x) < 0.0165 && y > 0.327 && y < 0.361;
  };

  const indexAttr = geo.getIndex();
  const rest: number[] = [];
  const emblem: number[] = [];

  if (indexAttr) {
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

  return false;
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

function createMonarchWingTexture(isBlueVariant: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich monarch orange or morpho blue gradient base
    const grad = ctx.createRadialGradient(40, 128, 12, 130, 128, 175);
    if (isBlueVariant) {
      grad.addColorStop(0, '#0284c7');
      grad.addColorStop(0.55, '#38bdf8');
      grad.addColorStop(0.82, '#0c4a6e');
      grad.addColorStop(1, '#090d16');
    } else {
      grad.addColorStop(0, '#f97316');
      grad.addColorStop(0.58, '#fb923c');
      grad.addColorStop(0.82, '#c2410c');
      grad.addColorStop(1, '#111827');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Dark monarch wing veins
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.lineWidth = 6;
    const veins = [
      [0, 128, 220, 40],
      [0, 128, 240, 95],
      [0, 128, 245, 145],
      [0, 128, 215, 200],
      [0, 128, 150, 240],
    ];
    for (const [x1, y1, x2, y2] of veins) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Crisp white edge spots like a real Monarch butterfly
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    const spots = [
      [212, 34], [228, 62], [236, 94], [238, 126], [232, 160], [216, 192], [190, 218],
    ];
    for (const [sx, sy] of spots) {
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createButterfly3D(isBlueVariant: boolean) {
  const root = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.55,
    metalness: 0.1,
  });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.038, 4, 8), bodyMat);
  body.rotation.x = Math.PI / 2;
  root.add(body);

  // Sculpted monarch wing silhouette (normalized UVs so wing texture maps cleanly)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.008);
  wingShape.bezierCurveTo(0.032, 0.068, 0.105, 0.072, 0.095, 0.015);
  wingShape.bezierCurveTo(0.088, -0.012, 0.056, -0.014, 0.042, -0.02);
  wingShape.bezierCurveTo(0.072, -0.032, 0.068, -0.075, 0.026, -0.068);
  wingShape.bezierCurveTo(0.008, -0.062, 0.004, -0.028, 0, -0.012);
  wingShape.closePath();

  const wingGeo = new THREE.ShapeGeometry(wingShape, 12);
  const posAttr = wingGeo.getAttribute('position');
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    uvArr[i * 2] = Math.min(1, Math.max(0, posAttr.getX(i) / 0.105));
    uvArr[i * 2 + 1] = Math.min(1, Math.max(0, (posAttr.getY(i) + 0.075) / 0.15));
  }
  wingGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));

  const wingTex = createMonarchWingTexture(isBlueVariant);
  const wingMat = new THREE.MeshStandardMaterial({
    map: wingTex,
    roughness: 0.42,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const rightPivot = new THREE.Group();
  const rightWing = new THREE.Mesh(wingGeo, wingMat);
  rightWing.rotation.x = -Math.PI / 2;
  rightPivot.add(rightWing);
  root.add(rightPivot);

  const leftPivot = new THREE.Group();
  const leftWing = new THREE.Mesh(wingGeo, wingMat);
  leftWing.rotation.x = -Math.PI / 2;
  leftWing.scale.x = -1;
  leftPivot.add(leftWing);
  root.add(leftPivot);

  return { root, leftPivot, rightPivot };
}

function createSongbird3D() {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const orangeFeatherMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    roughness: 0.5,
    metalness: 0.04,
  });
  const wingTipMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a8a,
    roughness: 0.56,
    metalness: 0.05,
  });
  const creamBellyMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    roughness: 0.72,
    metalness: 0.02,
  });
  const beakMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.32,
    metalness: 0.1,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.1,
    metalness: 0.25,
  });

  // Plump stylized orange songbird torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.056, 18, 16), orangeFeatherMat);
  torso.scale.set(0.84, 0.82, 1.28);
  torso.position.set(0, 0.06, 0);
  bodyPivot.add(torso);

  // Soft cream breast
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.047, 16, 14), creamBellyMat);
  belly.scale.set(0.82, 0.76, 1.06);
  belly.position.set(0, 0.048, 0.022);
  bodyPivot.add(belly);

  // Sculpted fanned tail feathers (no rectangular box)
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.012, 0);
  tailShape.quadraticCurveTo(-0.028, -0.05, -0.022, -0.088);
  tailShape.quadraticCurveTo(0, -0.1, 0.022, -0.088);
  tailShape.quadraticCurveTo(0.028, -0.05, 0.012, 0);
  tailShape.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.005,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  const tail = new THREE.Mesh(tailGeo, wingTipMat);
  tail.rotation.x = Math.PI / 2 + 0.28;
  tail.position.set(0, 0.058, -0.055);
  bodyPivot.add(tail);

  // Articulated head + glossy eyes + tapping beak
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.1, 0.052);
  bodyPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.037, 16, 14), orangeFeatherMat);
  headPivot.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.038, 10), beakMat);
  beak.rotation.x = Math.PI / 2 + 0.14;
  beak.position.set(0, -0.003, 0.046);
  headPivot.add(beak);

  const eyeGeo = new THREE.SphereGeometry(0.0062, 10, 10);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.021, 0.01, 0.024);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.021, 0.01, 0.024);
  headPivot.add(eyeL, eyeR);

  // Sculpted curved feather wing shape (tapered organic airfoil, no rectangles)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.022);
  wingShape.bezierCurveTo(0.035, 0.036, 0.085, 0.028, 0.125, -0.004);
  wingShape.bezierCurveTo(0.11, -0.024, 0.082, -0.036, 0.054, -0.034);
  wingShape.bezierCurveTo(0.032, -0.032, 0.012, -0.024, 0, -0.018);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.005,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0025,
    bevelSegments: 2,
  });

  const buildWing = (mirror: boolean) => {
    const pivot = new THREE.Group();
    const mainFeather = new THREE.Mesh(wingGeo, orangeFeatherMat);
    mainFeather.rotation.x = -Math.PI / 2;
    if (mirror) mainFeather.scale.x = -1;
    pivot.add(mainFeather);

    // Subtle dark slate primary feather tip layer
    const tipFeather = new THREE.Mesh(wingGeo, wingTipMat);
    tipFeather.rotation.x = -Math.PI / 2;
    tipFeather.scale.set(mirror ? -0.78 : 0.78, 0.72, 0.8);
    tipFeather.position.set(mirror ? -0.026 : 0.026, -0.002, -0.012);
    pivot.add(tipFeather);

    return pivot;
  };

  const wingR = buildWing(false);
  wingR.position.set(0.04, 0.072, 0.006);
  bodyPivot.add(wingR);

  const wingL = buildWing(true);
  wingL.position.set(-0.04, 0.072, 0.006);
  bodyPivot.add(wingL);

  // Sculpted 3D folded wings wrapped snugly along flanks when perched (no flat sticking-out planks)
  const foldedWings = new THREE.Group();
  const foldedGeo = new THREE.SphereGeometry(0.046, 16, 14);
  const foldedTipGeo = new THREE.ConeGeometry(0.022, 0.072, 12);

  for (const side of [-1, 1]) {
    const flank = new THREE.Group();
    flank.position.set(side * 0.041, 0.062, -0.01);
    flank.rotation.set(-0.26, side * 0.14, side * -0.12);

    const covert = new THREE.Mesh(foldedGeo, orangeFeatherMat);
    covert.scale.set(0.32, 0.68, 1.38);
    flank.add(covert);

    const primaryTip = new THREE.Mesh(foldedTipGeo, wingTipMat);
    primaryTip.rotation.x = -Math.PI / 2 - 0.12;
    primaryTip.scale.set(0.42, 1, 0.72);
    primaryTip.position.set(0, -0.008, -0.058);
    flank.add(primaryTip);

    foldedWings.add(flank);
  }
  bodyPivot.add(foldedWings);

  // Tiny legs & perched feet
  const legGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.032, 6);
  const legL = new THREE.Mesh(legGeo, beakMat);
  legL.position.set(-0.015, 0.016, 0.004);
  const legR = new THREE.Mesh(legGeo, beakMat);
  legR.position.set(0.015, 0.016, 0.004);
  root.add(legL, legR);

  return { root, bodyPivot, headPivot, wingL, wingR, foldedWings };
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 122);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
    grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.28)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  return new THREE.CanvasTexture(canvas);
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        for (const val of Object.values(m)) {
          if (val instanceof THREE.Texture) val.dispose();
        }
        m.dispose();
      });
    }
  });
}

export interface YansheeStoryTestProps {
  darkMode?: boolean;
  onToggleDark?: () => void;
  onEnterAcademy?: () => void;
}

export function YansheeStoryTest({
  darkMode,
  onToggleDark,
  onEnterAcademy,
}: YansheeStoryTestProps = {}) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const animeBgRef = useRef<HTMLImageElement | null>(null);
  const fireflyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageShakeRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const shoulderDegRef = useRef<HTMLSpanElement | null>(null);
  const headDegRef = useRef<HTMLSpanElement | null>(null);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const activeSlideRef = useRef(0);
  const scrollProgressRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const isLightRef = useRef(false);
  const syncRendererBgRef = useRef<((light: boolean) => void) | null>(null);

  const [wakeTaps, setWakeTaps] = useState<0 | 1 | 2 | 3>(0);
  const wakeTapsRef = useRef<0 | 1 | 2 | 3>(0);
  const shakeIntensityRef = useRef(0);
  const wakeOpenRef = useRef(0);
  const tapAgeRef = useRef(99);
  const wakeBootAgeRef = useRef(99);
  const blinkTimerRef = useRef(3.8);

  const [activeSlide, setActiveSlide] = useState(0);
  const [internalIsLight, setInternalIsLight] = useState(() =>
    darkMode !== undefined ? !darkMode : false,
  );
  const isLight = darkMode !== undefined ? !darkMode : internalIsLight;

  const handleToggleTheme = () => {
    if (onToggleDark) {
      onToggleDark();
    } else {
      setInternalIsLight((v) => !v);
    }
  };

  const handleExitToAcademy = () => {
    if (onEnterAcademy) {
      onEnterAcademy();
    } else {
      window.location.assign('/?entered=1');
    }
  };
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [modelReady, setModelReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [ripples, setRipples] = useState<TapRipple[]>([]);
  const rippleIdRef = useRef(0);
  const [isWarping, setIsWarping] = useState(false);
  const [showTunnel, setShowTunnel] = useState(false);
  const [isAtEyeLevel, setIsAtEyeLevel] = useState(false);
  const eyeLevelRef = useRef(false);
  const finaleSnapLockRef = useRef(false);
  const warpActiveRef = useRef(false);
  const warpStartTimeRef = useRef<number | null>(null);
  const warpAgeRef = useRef(0);
  const tunnelShownRef = useRef(false);
  const warpTunnelTimerRef = useRef<number>(0);
  const warpStartCamRef = useRef<{ x: number; y: number; z: number } | null>(null);

  activeSlideRef.current = activeSlide;
  isLightRef.current = isLight;
  wakeTapsRef.current = wakeTaps;

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Atomic Dark <-> Light sync across html.dark, body, and Three.js renderer
  useEffect(() => {
    const bg = isLight ? LIGHT_BG : DARK_BG;
    const fg = isLight ? '#0b1324' : '#f8fafc';
    document.documentElement.classList.toggle('dark', !isLight);
    document.documentElement.style.backgroundColor = bg;
    document.body.style.transition = 'none';
    document.body.style.backgroundColor = bg;
    document.body.style.color = fg;
    syncRendererBgRef.current?.(isLight);
  }, [isLight]);

  useEffect(() => {
    return () => {
      document.documentElement.style.backgroundColor = '';
      document.documentElement.style.overflow = '';
      document.body.style.transition = '';
      document.body.style.backgroundColor = '';
      document.body.style.color = '';
      document.body.style.overflow = '';
    };
  }, []);

  const spawnRipple = (clientX: number, clientY: number) => {
    const id = ++rippleIdRef.current;
    setRipples((prev) => [...prev.slice(-4), { id, x: clientX, y: clientY }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 560);
  };

  const triggerWakeTap = (clientX?: number, clientY?: number) => {
    if (activeSlideRef.current !== 0 || wakeTapsRef.current >= 3) return;
    const next = Math.min(3, wakeTapsRef.current + 1) as 0 | 1 | 2 | 3;
    wakeTapsRef.current = next;
    setWakeTaps(next);
    // Escalating mechanical shake: Medium (Tap 1) -> High (Tap 2) -> Very High (Tap 3)
    shakeIntensityRef.current = next === 3 ? 2.05 : next === 2 ? 1.25 : 0.72;
    tapAgeRef.current = 0;
    if (next === 3) {
      wakeBootAgeRef.current = 0;
      blinkTimerRef.current = 4.2;
    }
    const rx = clientX ?? window.innerWidth / 2;
    const ry = clientY ?? window.innerHeight / 2;
    spawnRipple(rx, ry);
  };

  const handleStageTap = (e: MouseEvent<HTMLDivElement>) => {
    triggerWakeTap(e.clientX, e.clientY);
  };

  const jumpToSlide = (idx: number) => {
    if (wakeTapsRef.current < 3 && idx > 0) return;
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, idx));
    const el = slideRefs.current[clamped];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleEnterWarp = () => {
    if (warpActiveRef.current) return;
    warpActiveRef.current = true;
    warpStartTimeRef.current = performance.now();
    warpAgeRef.current = 0;
    tunnelShownRef.current = false;
    warpStartCamRef.current = null;
    setShowTunnel(false);
    setIsWarping(true);
    if (warpTunnelTimerRef.current) window.clearTimeout(warpTunnelTimerRef.current);
    warpTunnelTimerRef.current = window.setTimeout(() => {
      if (warpActiveRef.current && !tunnelShownRef.current) {
        tunnelShownRef.current = true;
        setShowTunnel(true);
      }
    }, 2050);
  };

  // Block wheel/touch scroll during warp without mutating overflow (prevents scrollY reset)
  useEffect(() => {
    if (!isWarping) return;
    const blockScroll = (e: Event) => {
      e.preventDefault();
    };
    window.addEventListener('wheel', blockScroll, { passive: false });
    window.addEventListener('touchmove', blockScroll, { passive: false });
    return () => {
      window.removeEventListener('wheel', blockScroll);
      window.removeEventListener('touchmove', blockScroll);
    };
  }, [isWarping]);

  useEffect(() => {
    return () => {
      if (warpTunnelTimerRef.current) window.clearTimeout(warpTunnelTimerRef.current);
    };
  }, []);

  // Lock page scrolling completely until Yanshee is woken up (3 taps)
  useEffect(() => {
    if (wakeTaps >= 3) {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      return;
    }

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    scrollProgressRef.current = 0;

    const blockScroll = (e: Event) => {
      e.preventDefault();
    };
    window.addEventListener('wheel', blockScroll, { passive: false });
    window.addEventListener('touchmove', blockScroll, { passive: false });

    return () => {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      window.removeEventListener('wheel', blockScroll);
      window.removeEventListener('touchmove', blockScroll);
    };
  }, [wakeTaps]);

  // Smooth native 1-slide-per-swipe scroll snap on mobile phones once Yanshee is awake
  useEffect(() => {
    const useMobileSnap = !isDesktop && wakeTaps >= 3;
    document.documentElement.style.scrollSnapType = useMobileSnap ? 'y mandatory' : '';
    return () => {
      document.documentElement.style.scrollSnapType = '';
    };
  }, [isDesktop, wakeTaps]);

  // Continuous fractional scroll progress [0, SLIDES.length - 1] + active slide tracking
  useEffect(() => {
    let slide6PauseUntil = 0;
    let slide6DetentTimer = 0;
    let slide6DetentAttached = false;
    let hasPausedAtSlide6 = false;
    let finaleSettleTimer = 0;
    let lastScrollDir: 'down' | 'up' = 'down';
    const blockSlide6Momentum = (e: Event) => {
      if (performance.now() < slide6PauseUntil) {
        e.preventDefault();
      }
    };
    const detachSlide6Detent = () => {
      if (slide6DetentTimer) {
        window.clearTimeout(slide6DetentTimer);
        slide6DetentTimer = 0;
      }
      if (slide6DetentAttached) {
        slide6DetentAttached = false;
        window.removeEventListener('wheel', blockSlide6Momentum);
      }
    };
    const activateSlide6Detent = () => {
      slide6PauseUntil = performance.now() + 200;
      if (!slide6DetentAttached) {
        slide6DetentAttached = true;
        window.addEventListener('wheel', blockSlide6Momentum, { passive: false });
      }
      if (slide6DetentTimer) window.clearTimeout(slide6DetentTimer);
      slide6DetentTimer = window.setTimeout(detachSlide6Detent, 210);
    };

    const updateScroll = () => {
      if (wakeTapsRef.current < 3) {
        if (window.scrollY !== 0) {
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }
        scrollProgressRef.current = 0;
        if (activeSlideRef.current !== 0) {
          setActiveSlide(0);
        }
        return;
      }
      const isDesktopWidth = window.innerWidth >= 768;
      const maxScrollY = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const prevProgress = scrollProgressRef.current;
      const rawProgress = Math.max(
        0,
        Math.min(SLIDES.length - 1, (window.scrollY / maxScrollY) * (SLIDES.length - 1)),
      );
      const slide6Idx = SLIDES.length - 2;
      const slide6Top = Math.round((slide6Idx / (SLIDES.length - 1)) * maxScrollY);
      const slide7Top = maxScrollY;

      if (isDesktopWidth) {
        // Re-arm the 0.2s Slide 6 pause once user scrolls back above Slide 6
        if (rawProgress < slide6Idx - 0.15) {
          hasPausedAtSlide6 = false;
        }

        // Catch downward momentum for 0.2s right when arriving at Slide 06 / 07
        if (!hasPausedAtSlide6 && prevProgress < slide6Idx && rawProgress >= slide6Idx) {
          hasPausedAtSlide6 = true;
          activateSlide6Detent();
          window.scrollTo({ top: slide6Top, behavior: 'instant' as ScrollBehavior });
          scrollProgressRef.current = slide6Idx;
          if (activeSlideRef.current !== slide6Idx) setActiveSlide(slide6Idx);
          return;
        }
        if (performance.now() < slide6PauseUntil) {
          window.scrollTo({ top: slide6Top, behavior: 'instant' as ScrollBehavior });
          scrollProgressRef.current = slide6Idx;
          return;
        }
      }

      const progress = rawProgress;
      scrollProgressRef.current = progress;

      // On Slide 6/7 (desktop), a single downward scroll glides smoothly to eye level (Slide 7),
      // and a short settle timer guarantees repeated scrolls never strand the camera mid-way.
      if (isDesktopWidth) {
        if (progress > prevProgress + 0.001) {
          lastScrollDir = 'down';
        } else if (progress < prevProgress - 0.001) {
          lastScrollDir = 'up';
        }

        if (
          progress > prevProgress &&
          prevProgress <= SLIDES.length - 1.8 &&
          progress > SLIDES.length - 1.94 &&
          progress < SLIDES.length - 1.05 &&
          !finaleSnapLockRef.current
        ) {
          finaleSnapLockRef.current = true;
          window.scrollTo({ top: slide7Top, behavior: 'smooth' });
        } else if (progress <= SLIDES.length - 1.98 || progress >= SLIDES.length - 1.02) {
          finaleSnapLockRef.current = false;
        }

        if (finaleSettleTimer) {
          window.clearTimeout(finaleSettleTimer);
          finaleSettleTimer = 0;
        }

        if (progress > slide6Idx + 0.04 && progress < SLIDES.length - 1.01) {
          finaleSettleTimer = window.setTimeout(() => {
            finaleSettleTimer = 0;
            if (wakeTapsRef.current < 3 || warpActiveRef.current) return;
            const curMaxY = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
            const curP = (window.scrollY / curMaxY) * (SLIDES.length - 1);
            if (curP > slide6Idx + 0.04 && curP < SLIDES.length - 1.01) {
              if (lastScrollDir === 'down' || curP >= slide6Idx + 0.35) {
                window.scrollTo({ top: curMaxY, behavior: 'smooth' });
              } else {
                const backTop = Math.round((slide6Idx / (SLIDES.length - 1)) * curMaxY);
                window.scrollTo({ top: backTop, behavior: 'smooth' });
              }
            }
          }, 140);
        }
      }

      const nearest = Math.round(progress);
      if (nearest !== activeSlideRef.current) {
        setActiveSlide(nearest);
      }
    };

    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = Number((entry.target as HTMLElement).dataset.slideIndex);
            if (!Number.isNaN(idx) && Math.abs(scrollProgressRef.current - idx) < 0.45) {
              setActiveSlide(idx);
            }
          }
        }
      },
      { threshold: 0.55 },
    );

    slideRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => {
      detachSlide6Detent();
      if (finaleSettleTimer) window.clearTimeout(finaleSettleTimer);
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
      observer.disconnect();
    };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        jumpToSlide(activeSlideRef.current + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        jumpToSlide(activeSlideRef.current - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Three.js living PBR Yanshee stage
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    // Transparent WebGL stage in both Dark (moonlit anime night) & Light (sunlit anime day)
    scene.background = null;
    renderer.setClearColor(0x000000, 0);

    // Pre-rendered 64x64 radial firefly glow sprite (avoids 36 per-frame createRadialGradient allocations)
    const fireflySprite = document.createElement('canvas');
    fireflySprite.width = 64;
    fireflySprite.height = 64;
    const fCtx = fireflySprite.getContext('2d');
    if (fCtx) {
      const g = fCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(254, 249, 195, 0.98)');
      g.addColorStop(0.28, 'rgba(251, 191, 36, 0.72)');
      g.addColorStop(0.65, 'rgba(245, 158, 11, 0.22)');
      g.addColorStop(1, 'rgba(245, 158, 11, 0)');
      fCtx.fillStyle = g;
      fCtx.fillRect(0, 0, 64, 64);
    }

    // 36 organic flying golden fireflies for Dark Mode
    const fireflies = Array.from({ length: 36 }, (_, idx) => {
      const seed = (idx + 1) * 1.6180339;
      return {
        x: ((seed * 37.3) % 1),
        y: ((seed * 61.7) % 1),
        r: 1.6 + ((idx * 17) % 10) * 0.24,
        speedX: (idx % 2 === 0 ? 1 : -1) * (0.004 + ((idx * 13) % 7) * 0.0014),
        speedY: -0.003 - ((idx * 19) % 8) * 0.0011,
        wobbleFreq: 0.7 + ((idx * 11) % 9) * 0.14,
        wobblePhase: seed * 6.28,
        pulseFreq: 0.9 + ((idx * 23) % 11) * 0.16,
        pulsePhase: seed * 11.4,
      };
    });

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    const camera = new THREE.PerspectiveCamera(32, width / height, 0.02, 30);
    camera.position.set(...SLIDES[0].camPos);

    // Sculpted 4-point metallic studio lighting (prevents blown-out white aluminum)
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.28);
    keyLight.position.set(2.8, 4.8, 4.4);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x3b82f6, 0.72);
    fillLight.position.set(-4.0, 2.2, 3.0);
    scene.add(fillLight);

    const orangeRim = new THREE.DirectionalLight(0xf05a1a, 1.25);
    orangeRim.position.set(-2.8, 2.0, -3.8);
    scene.add(orangeRim);

    const cyanRim = new THREE.DirectionalLight(0x38bdf8, 1.05);
    cyanRim.position.set(3.0, -1.2, -3.4);
    scene.add(cyanRim);

    const robotRoot = new THREE.Group();
    scene.add(robotRoot);

    // Light Mode living wildlife: 2 butterflies (head-level & mid-level) + interactive songbird
    // Automatically upgrades to user-downloaded Sketchfab GLBs if placed in /public/yanshee/
    const wildlifeGroup = new THREE.Group();
    wildlifeGroup.visible = isLightRef.current;
    robotRoot.add(wildlifeGroup);

    const headButterfly = createButterfly3D(false);
    headButterfly.root.scale.setScalar(0.95);
    wildlifeGroup.add(headButterfly.root);

    const midButterfly = createButterfly3D(true);
    midButterfly.root.scale.setScalar(0.85);
    wildlifeGroup.add(midButterfly.root);

    const songbird = createSongbird3D();
    wildlifeGroup.add(songbird.root);

    const wildlifeMixers: THREE.AnimationMixer[] = [];
    let hasGlbBird = false;
    let hasGlbButterfly = false;

    // Grounded contact shadow disc beneath feet
    const contactShadowTex = createContactShadowTexture();
    const contactShadowGeo = new THREE.PlaneGeometry(2.1, 2.1);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = -1.435;
    robotRoot.add(contactShadow);

    const brushedTex = createBrushedAluminumTexture();
    const speakerTex = createSpeakerGrilleTexture();
    const eyeTex = createGlowingEyeTexture();
    const chestOffColor = new THREE.Color('#3b4048');
    const chestOnColor = new THREE.Color('#1d4ed8');
    const chestEmblem3DMat = new THREE.MeshStandardMaterial({
      color: chestOffColor.clone(),
      emissive: new THREE.Color('#2563eb'),
      emissiveIntensity: 0,
      roughness: 0.24,
      metalness: 0.32,
      envMapIntensity: 1.2,
    });
    let disposed = false;
    let loadedModel: THREE.Group | null = null;
    let headNode: THREE.Object3D | null = null;
    let torsoNode: THREE.Object3D | null = null;
    let pelvisNode: THREE.Object3D | null = null;
    let armRNode: THREE.Object3D | null = null;
    let armLNode: THREE.Object3D | null = null;
    let visorMat: THREE.MeshStandardMaterial | null = null;
    let leftEyeMesh: THREE.Mesh | null = null;
    let rightEyeMesh: THREE.Mesh | null = null;
    let leftEyeMat: THREE.MeshBasicMaterial | null = null;
    let rightEyeMat: THREE.MeshBasicMaterial | null = null;

    let baseHeadRot = { x: 0, y: 0, z: 0 };
    let baseTorsoPos = { y: 0 };
    let basePelvisRot = { y: 0 };
    let baseArmRRot = { x: 0, z: 0 };
    let baseArmLRot = { x: 0, z: 0 };
    let baseLeftEyePos = { x: 0, y: 0, z: 0 };
    let baseRightEyePos = { x: 0, y: 0, z: 0 };
    let maxEyeShiftX = 0;
    let maxEyeShiftY = 0;

    const curCamPos = new THREE.Vector3(...SLIDES[0].camPos);
    const curLookAt = new THREE.Vector3(...SLIDES[0].lookAt);
    const desiredCamPos = new THREE.Vector3();
    const desiredLookAt = new THREE.Vector3();
    let curRobotYaw = SLIDES[0].robotYaw;
    let curHeadYaw = SLIDES[0].headYaw;
    let curHeadPitch = 0;
    let curArmR = SLIDES[0].armR;
    let curArmL = SLIDES[0].armL;
    let curPelvisShift = SLIDES[0].pelvisShift;
    let awakeBlend = 0;
    let eyeTrackX = 0;
    let eyeTrackY = 0;

    syncRendererBgRef.current = (light: boolean) => {
      if (disposed) return;
      scene.background = null;
      renderer.setClearColor(0x000000, 0);
      if (light) {
        keyLight.color.setHex(0xfff5e0);
        fillLight.color.setHex(0x7dd3fc);
      } else {
        keyLight.color.setHex(0xdbeafe);
        fillLight.color.setHex(0x3b82f6);
      }
      contactShadowMat.opacity = light ? 0.36 : 0.62;
      renderer.render(scene, camera);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion) return;
      pointerRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerRef.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let lastTime = performance.now();
    let elapsed = 0;
    let rafId = 0;
    let isPageVisible = !document.hidden;

    const renderFrame = (now: number) => {
      if (disposed || !isPageVisible) {
        rafId = 0;
        return;
      }

      const rawDt = Math.max(0.001, (now - lastTime) / 1000);
      const dt = Math.min(0.05, rawDt);
      const camDt = Math.min(0.25, rawDt);
      lastTime = now;
      elapsed += dt;

      const taps = wakeTapsRef.current;
      const isAwake = taps >= 3;
      const isWarpActive = warpActiveRef.current;
      if (isWarpActive) {
        if (warpStartTimeRef.current === null) {
          warpStartTimeRef.current = now;
        }
        warpAgeRef.current = Math.max(0, (now - warpStartTimeRef.current) / 1000);
      }
      const wt = warpAgeRef.current;
      tapAgeRef.current += dt;
      if (isAwake) {
        wakeBootAgeRef.current += dt;
      }

      // Escalating damped tap screen shake (Medium -> High -> Very High)
      const shakeDecay = taps === 3 ? 6.8 : taps === 2 ? 8.5 : 10.5;
      if (shakeIntensityRef.current > 0.004) {
        shakeIntensityRef.current *= Math.exp(-dt * shakeDecay);
      } else {
        shakeIntensityRef.current = 0;
      }
      const shake = reducedMotion ? 0 : shakeIntensityRef.current;
      const shakeCamX =
        shake > 0
          ? (Math.sin(elapsed * 82) * 0.72 + Math.sin(elapsed * 139) * 0.28) * shake * 0.048
          : 0;
      const shakeCamY =
        shake > 0
          ? (Math.cos(elapsed * 98) * 0.72 + Math.cos(elapsed * 157) * 0.28) * shake * 0.038
          : 0;
      const shakeRoll = shake > 0 ? Math.sin(elapsed * 64) * shake * 0.016 : 0;

      // Clear any leftover DOM transform — shake runs 100% on WebGL camera + GPU backdrop (zero DOM lag)
      if (stageShakeRef.current && stageShakeRef.current.style.transform) {
        stageShakeRef.current.style.transform = '';
      }

      // Continuous fractional slide interpolation + top progress bar scaleX
      const p = Math.max(0, Math.min(SLIDES.length - 1, scrollProgressRef.current));
      const norm = p / (SLIDES.length - 1);
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${norm.toFixed(4)})`;
      }

      // Render live flying golden fireflies in Dark Mode
      const ffCanvas = fireflyCanvasRef.current;
      if (ffCanvas) {
        const ctx = ffCanvas.getContext('2d');
        if (ctx) {
          const cw = container.clientWidth;
          const ch = container.clientHeight;
          if (ffCanvas.width !== cw || ffCanvas.height !== ch) {
            ffCanvas.width = cw;
            ffCanvas.height = ch;
          }
          ctx.clearRect(0, 0, cw, ch);
          if (!isLightRef.current) {
            // Makoto Shinkai shooting stars behind Yanshee along top-left -> bottom-right diagonal (1 -> 2 -> 1 loop)
            if (!reducedMotion) {
              const starCycle = elapsed % 14.0;
              const starEvents: {
                t0: number;
                dur: number;
                x0: number;
                y0: number;
                x1: number;
                y1: number;
                len: number;
                size: number;
              }[] = [
                // Beat 1: 1 shooting star
                { t0: 0.8, dur: 1.45, x0: 0.06, y0: 0.03, x1: 0.96, y1: 0.74, len: 0.22, size: 1.0 },
                // Beat 2: 2 shooting stars (twin meteors slightly staggered)
                { t0: 4.8, dur: 1.45, x0: 0.05, y0: 0.04, x1: 0.95, y1: 0.75, len: 0.24, size: 1.08 },
                { t0: 5.08, dur: 1.4, x0: 0.12, y0: 0.01, x1: 0.99, y1: 0.67, len: 0.19, size: 0.86 },
                // Beat 3: 1 shooting star again
                { t0: 9.4, dur: 1.45, x0: 0.04, y0: 0.06, x1: 0.94, y1: 0.78, len: 0.22, size: 1.0 },
              ];

              for (let s = 0; s < starEvents.length; s++) {
                const ev = starEvents[s];
                const u = (starCycle - ev.t0) / ev.dur;
                if (u < 0 || u > 1) continue;

                const easeU = 1 - Math.pow(1 - u, 1.35);
                const fade = Math.sin(u * Math.PI);
                const hx = lerp(ev.x0, ev.x1, easeU) * cw;
                const hy = lerp(ev.y0, ev.y1, easeU) * ch;
                const tailU = Math.max(0, easeU - ev.len);
                const tx = lerp(ev.x0, ev.x1, tailU) * cw;
                const ty = lerp(ev.y0, ev.y1, tailU) * ch;

                // Soft cyan-white outer comet glow
                const outerGrad = ctx.createLinearGradient(hx, hy, tx, ty);
                outerGrad.addColorStop(0, `rgba(224, 242, 254, ${(fade * 0.85).toFixed(3)})`);
                outerGrad.addColorStop(0.35, `rgba(125, 211, 252, ${(fade * 0.42).toFixed(3)})`);
                outerGrad.addColorStop(0.75, `rgba(251, 191, 36, ${(fade * 0.12).toFixed(3)})`);
                outerGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
                ctx.strokeStyle = outerGrad;
                ctx.lineWidth = 5.5 * ev.size;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(hx, hy);
                ctx.lineTo(tx, ty);
                ctx.stroke();

                // Razor-bright white core streak
                const coreGrad = ctx.createLinearGradient(hx, hy, tx, ty);
                coreGrad.addColorStop(0, `rgba(255, 255, 255, ${(fade * 0.98).toFixed(3)})`);
                coreGrad.addColorStop(0.45, `rgba(186, 230, 253, ${(fade * 0.65).toFixed(3)})`);
                coreGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
                ctx.strokeStyle = coreGrad;
                ctx.lineWidth = 2.0 * ev.size;
                ctx.beginPath();
                ctx.moveTo(hx, hy);
                ctx.lineTo(tx, ty);
                ctx.stroke();

                // Luminous meteor head bloom
                const headR = 11 * ev.size;
                const headGrad = ctx.createRadialGradient(hx, hy, 0, hx, hy, headR);
                headGrad.addColorStop(0, `rgba(255, 255, 255, ${(fade * 1.0).toFixed(3)})`);
                headGrad.addColorStop(0.35, `rgba(186, 230, 253, ${(fade * 0.72).toFixed(3)})`);
                headGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
                ctx.fillStyle = headGrad;
                ctx.beginPath();
                ctx.arc(hx, hy, headR, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            for (let i = 0; i < fireflies.length; i++) {
              const f = fireflies[i];
              if (!reducedMotion) {
                f.x = (f.x + f.speedX * dt + 1) % 1;
                f.y = (f.y + f.speedY * dt + 1) % 1;
              }
              const wobbleX = reducedMotion ? 0 : Math.sin(elapsed * f.wobbleFreq + f.wobblePhase) * 18;
              const wobbleY = reducedMotion ? 0 : Math.cos(elapsed * f.wobbleFreq * 0.8 + f.wobblePhase) * 12;
              const px = f.x * cw + wobbleX;
              const py = ((f.y * 1.25 - norm * 0.25 + 1) % 1) * ch + wobbleY;
              const glow = reducedMotion
                ? 0.72
                : 0.18 + (Math.sin(elapsed * f.pulseFreq + f.pulsePhase) * 0.5 + 0.5) * 0.82;
              const haloR = f.r * (4.2 + glow * 2.6);
              ctx.globalAlpha = glow;
              ctx.drawImage(fireflySprite, px - haloR, py - haloR, haloR * 2, haloR * 2);
            }
            ctx.globalAlpha = 1;
          }
        }
      }

      const i0 = Math.floor(p);
      const i1 = Math.min(SLIDES.length - 1, i0 + 1);
      const rawT = p - i0;
      const frac = smoothstep(rawT);
      const s0 = SLIDES[i0];
      const s1 = SLIDES[i1];

      // Slide 6 -> 7: two-stage L-path — move horizontally to the exact middle of his feet FIRST (0 -> 0.34),
      // then rise straight up his centerline (0.34 -> 1.0) and zoom into eye-level POV
      const isFinaleRise = i0 === SLIDES.length - 2;
      const xFrac = isFinaleRise ? smoothstep(Math.min(1, rawT / 0.34)) : frac;
      const yFrac = isFinaleRise ? smoothstep(Math.max(0, (rawT - 0.34) / 0.66)) : frac;
      const zFrac = isFinaleRise ? smoothstep(Math.max(0, (rawT - 0.4) / 0.6)) : frac;
      // On Slide 7, smoothly lock out all idle sway and cursor tracking so he holds a still eye-to-eye gaze
      const finaleLock = smoothstep(Math.max(0, (p - (SLIDES.length - 1.35)) / 0.35));
      const liveMotion = 1 - finaleLock;

      const isPortrait = camera.aspect < 0.85;
      const narrowRatio = isPortrait
        ? Math.min(1.25, Math.max(0, (0.85 - camera.aspect) / 0.39))
        : 0;
      const wStart = Math.max(0, 1 - p);
      const wFinale = Math.max(0, p - (SLIDES.length - 2));
      const wMid = Math.max(0, 1 - wStart - wFinale);
      const xScale = isPortrait ? 0.04 : 1;
      const zPad = isPortrait ? narrowRatio * (0.92 * wStart + 1.25 * wMid + 0.62 * wFinale) : 0;
      const yMobileOffset = isPortrait
        ? narrowRatio * (-0.02 * wStart - 0.34 * wMid + 0.0 * wFinale)
        : 0;

      const parallaxScale = (isAwake ? awakeBlend : 0) * liveMotion;
      const parallaxX = reducedMotion ? 0 : pointerRef.current.x * 0.035 * parallaxScale;
      const parallaxY = reducedMotion ? 0 : -pointerRef.current.y * 0.022 * parallaxScale;

      const targetCamX = lerp(s0.camPos[0], s1.camPos[0], xFrac) * xScale + parallaxX;
      const targetCamY = lerp(s0.camPos[1], s1.camPos[1], yFrac) + yMobileOffset + parallaxY;
      const targetCamZ = lerp(s0.camPos[2], s1.camPos[2], zFrac) + zPad;

      const targetLookX = lerp(s0.lookAt[0], s1.lookAt[0], xFrac) * xScale;
      const targetLookY = lerp(s0.lookAt[1], s1.lookAt[1], yFrac) + yMobileOffset;
      const targetLookZ = lerp(s0.lookAt[2], s1.lookAt[2], zFrac);

      const damp = reducedMotion ? 1 : 1 - Math.exp(-camDt * 6.5);
      desiredCamPos.set(targetCamX, targetCamY, targetCamZ);
      desiredLookAt.set(targetLookX, targetLookY, targetLookZ);

      if (isWarpActive) {
        if (!warpStartCamRef.current) {
          warpStartCamRef.current = { x: curCamPos.x, y: curCamPos.y, z: curCamPos.z };
        }
        const ws = warpStartCamRef.current;
        // Step 1 (0.00s -> 0.75s): Hold camera steady while eyes shut down completely first.
        // Step 2 (0.75s -> 2.15s): Slowly zoom straight into the exact center of his black visor (y=1.280, z=0.305)
        //                          so his black visor covers 100% of the screen on desktop and phone without near-clipping.
        const diveRaw = Math.max(0, Math.min(1, (wt - 0.75) / 1.4));
        const diveEase = diveRaw * diveRaw * (3 - 2 * diveRaw);
        const warpX = lerp(ws.x, 0, diveEase);
        const warpY = lerp(ws.y, 1.28, diveEase);
        const warpZ = lerp(ws.z, 0.305, diveEase);
        curCamPos.set(warpX, warpY, warpZ);
        curLookAt.set(0, 1.28, 0);

        // Step 3 (wt >= 2.05s): Once black visor fills the screen, slowly fade in the 3s auto-running EIRA tunnel
        if (wt >= 2.05 && !tunnelShownRef.current) {
          tunnelShownRef.current = true;
          setShowTunnel(true);
        }
      } else {
        curCamPos.lerp(desiredCamPos, damp);
        curLookAt.lerp(desiredLookAt, damp);
      }
      camera.position.set(curCamPos.x + shakeCamX, curCamPos.y + shakeCamY, curCamPos.z);
      camera.lookAt(curLookAt.x + shakeCamX * 0.4, curLookAt.y + shakeCamY * 0.4, curLookAt.z);
      if (shakeRoll !== 0) {
        camera.rotation.z += shakeRoll;
      }

      // Only show the Enter EIRA button once the camera has arrived at eye level on Slide 7
      const atEyesNow =
        !isWarpActive && p >= SLIDES.length - 1.15 && Math.abs(curCamPos.y - 1.275) < 0.16;
      if (atEyesNow !== eyeLevelRef.current) {
        eyeLevelRef.current = atEyesNow;
        setIsAtEyeLevel(atEyesNow);
      }

      // Sync anime backdrop vertical pan with actual camera elevation (sky at head/eyes, meadow at feet)
      if (animeBgRef.current) {
        const bgElevationNorm = Math.max(0, Math.min(1, (1.25 - curCamPos.y) / (1.25 - -0.68)));
        const bgShiftY = -(bgElevationNorm * 34) + shakeCamY * 22;
        const bgShiftX = (reducedMotion ? 0 : -pointerRef.current.x * 1.2 * liveMotion) - shakeCamX * 26;
        const bgScale = lerp(1.08, 1.02, bgElevationNorm);
        animeBgRef.current.style.transform = `translate3d(${bgShiftX.toFixed(2)}%, ${bgShiftY.toFixed(2)}%, 0) scale(${bgScale.toFixed(3)})`;
      }

      // Sunlit (Day) vs Moonlit (Night) lighting adaptation
      const lightMode = isLightRef.current;
      keyLight.color.setHex(lightMode ? 0xfff5e0 : 0xdbeafe);
      fillLight.color.setHex(lightMode ? 0x7dd3fc : 0x3b82f6);
      contactShadowMat.opacity = lightMode ? 0.36 : 0.62;

      const wakeLightFactor = taps === 0 ? 0.44 : taps === 1 ? 0.6 : taps === 2 ? 0.8 : 1.0;
      const rimWarmTarget = lerp(s0.rimWarm, s1.rimWarm, frac);
      const rimCoolTarget = lerp(s0.rimCool, s1.rimCool, frac);

      keyLight.intensity +=
        ((lightMode ? 1.32 : 1.24) * wakeLightFactor - keyLight.intensity) * damp;
      fillLight.intensity +=
        ((lightMode ? 0.78 : 0.74) * wakeLightFactor - fillLight.intensity) * damp;
      orangeRim.intensity +=
        ((lightMode ? 0.75 : rimWarmTarget) * wakeLightFactor - orangeRim.intensity) * damp;
      cyanRim.intensity +=
        ((lightMode ? 0.62 : rimCoolTarget) * wakeLightFactor - cyanRim.intensity) * damp;
      keyLight.position.x = lightMode ? -2.6 + curLookAt.x * 0.8 : 2.8 + curLookAt.x * 1.1;
      keyLight.position.y = lightMode ? 4.6 + curLookAt.y * 0.8 : 4.4 + curLookAt.y * 1.0;

      // Cinematic eye-opening boot sequence + periodic natural blink + cursor eye-tracking
      let eyeScaleX = 1;
      let eyeScaleY = 0.001;
      let eyeOpacity = 0;
      let visorFlash = 0.02;

      if (reducedMotion) {
        const staticOpen = taps === 0 ? 0 : taps === 1 ? 0.16 : taps === 2 ? 0.44 : 1.0;
        wakeOpenRef.current = staticOpen;
        eyeScaleY = Math.max(0.001, staticOpen);
        eyeOpacity = staticOpen;
      } else if (taps === 0) {
        wakeOpenRef.current = lerp(wakeOpenRef.current, 0, 1 - Math.exp(-dt * 10));
        eyeScaleY = Math.max(0.001, wakeOpenRef.current);
        eyeOpacity = wakeOpenRef.current;
      } else if (taps === 1) {
        // Cold-boot spark flicker: brief double-pulse horizontal slit
        const t1 = tapAgeRef.current;
        const spark =
          t1 < 0.09
            ? 0.24
            : t1 < 0.17
              ? 0.03
              : t1 < 0.27
                ? 0.18
                : 0.09;
        wakeOpenRef.current = lerp(wakeOpenRef.current, spark, 1 - Math.exp(-dt * 18));
        eyeScaleX = 1.18;
        eyeScaleY = Math.max(0.001, wakeOpenRef.current);
        eyeOpacity = Math.min(0.85, wakeOpenRef.current * 4.2);
        visorFlash = t1 < 0.28 ? 0.1 : 0.03;
      } else if (taps === 2) {
        // Half-open optical calibration slit with surge
        const t2 = tapAgeRef.current;
        const surge = t2 < 0.18 ? 0.48 : 0.34;
        wakeOpenRef.current = lerp(wakeOpenRef.current, surge, 1 - Math.exp(-dt * 14));
        eyeScaleX = lerp(1.16, 1.06, Math.min(1, t2 * 3));
        eyeScaleY = Math.max(0.001, wakeOpenRef.current);
        eyeOpacity = Math.min(0.95, wakeOpenRef.current * 2.4);
        visorFlash = t2 < 0.25 ? 0.16 : 0.04;
      } else {
        // Tap 3: Cinematic full boot-up -> horizontal flash -> smooth iris bloom -> focus blink
        const tb = wakeBootAgeRef.current;
        let bootScaleY = 1;
        let bootScaleX = 1;
        let bootOpacity = 1;

        if (tb < 0.16) {
          // Stage A: intense horizontal power-on slit flare
          const k = smoothstep(tb / 0.16);
          bootScaleX = lerp(1.42, 1.18, k);
          bootScaleY = lerp(0.05, 0.18, k);
          bootOpacity = lerp(0.55, 1.0, k);
          visorFlash = lerp(0.28, 0.14, k);
        } else if (tb < 0.58) {
          // Stage B: cinematic iris open with subtle spring overshoot
          const k = (tb - 0.16) / 0.42;
          const ease = 1 - Math.pow(1 - Math.min(1, k), 3);
          const overshoot = Math.sin(Math.min(1, k) * Math.PI) * 0.1;
          bootScaleX = lerp(1.18, 1.0, ease);
          bootScaleY = lerp(0.18, 1.0, ease) + overshoot;
          bootOpacity = 1;
          visorFlash = lerp(0.14, 0.03, ease);
        } else if (tb < 0.88) {
          // Stage C: natural first post-boot focus blink
          const blinkPhase = (tb - 0.66) / 0.16;
          if (blinkPhase > 0 && blinkPhase < 1) {
            bootScaleY = Math.max(0.1, Math.abs(blinkPhase - 0.5) * 2);
          }
          visorFlash = 0.025;
        } else {
          // Steady awake state with natural periodic blinking
          blinkTimerRef.current -= dt;
          if (blinkTimerRef.current <= 0) {
            blinkTimerRef.current = 3.6 + (Math.sin(elapsed * 7.3) + 1) * 0.6;
          } else if (blinkTimerRef.current < 0.14) {
            bootScaleY = Math.max(0.08, Math.abs((blinkTimerRef.current - 0.07) / 0.07));
          }
          visorFlash = 0.02;
        }

        wakeOpenRef.current = 1;
        eyeScaleX = bootScaleX;
        eyeScaleY = Math.max(0.001, bootScaleY);
        eyeOpacity = bootOpacity;
      }

      if (isWarpActive) {
        // Step 1 (0.00s -> 0.65s): Eyes smoothly shut down completely FIRST before the slow zoom begins
        const shutK = Math.min(1, wt / 0.65);
        if (shutK < 0.55) {
          const p1 = smoothstep(shutK / 0.55);
          eyeScaleX = lerp(1.0, 1.35, p1);
          eyeScaleY = lerp(1.0, 0.05, p1);
          eyeOpacity = lerp(1.0, 0.92, p1);
          visorFlash = lerp(0.06, 0.12, p1);
        } else {
          const p2 = smoothstep((shutK - 0.55) / 0.45);
          eyeScaleX = lerp(1.35, 0.01, p2);
          eyeScaleY = lerp(0.05, 0.001, p2);
          eyeOpacity = lerp(0.92, 0, p2);
          visorFlash = lerp(0.12, 0, p2);
        }
      }

      const eyeDamp = reducedMotion ? 1 : 1 - Math.exp(-dt * 8.0);
      const targetEyeX = isAwake && !reducedMotion ? pointerRef.current.x * maxEyeShiftX * liveMotion : 0;
      const targetEyeY = isAwake && !reducedMotion ? -pointerRef.current.y * maxEyeShiftY * liveMotion : 0;
      eyeTrackX = lerp(eyeTrackX, targetEyeX, eyeDamp);
      eyeTrackY = lerp(eyeTrackY, targetEyeY, eyeDamp);

      if (leftEyeMesh && rightEyeMesh && leftEyeMat && rightEyeMat) {
        leftEyeMesh.scale.x = eyeScaleX;
        rightEyeMesh.scale.x = eyeScaleX;
        leftEyeMesh.scale.y = eyeScaleY;
        rightEyeMesh.scale.y = eyeScaleY;
        leftEyeMesh.position.x = baseLeftEyePos.x + eyeTrackX;
        leftEyeMesh.position.y = baseLeftEyePos.y + eyeTrackY;
        rightEyeMesh.position.x = baseRightEyePos.x + eyeTrackX;
        rightEyeMesh.position.y = baseRightEyePos.y + eyeTrackY;
        leftEyeMat.opacity = eyeOpacity;
        rightEyeMat.opacity = eyeOpacity;
        leftEyeMesh.visible = eyeOpacity > 0.01;
        rightEyeMesh.visible = eyeOpacity > 0.01;
      }

      // Smoothly ramp living motion from 0 (still when asleep) to 1 (awake)
      awakeBlend = lerp(awakeBlend, isAwake ? 1 : 0, reducedMotion ? 1 : 1 - Math.exp(-dt * 4.5));

      // Actual 3D chest medallion geometry (ring + V-arms + 6 dots) turns glowing royal blue when awake
      const emblemPulse = reducedMotion ? 1 : 0.92 + Math.sin(elapsed * 2.1) * 0.08;
      chestEmblem3DMat.color.lerpColors(chestOffColor, chestOnColor, awakeBlend);
      chestEmblem3DMat.emissiveIntensity = awakeBlend * 1.15 * emblemPulse;

      const desiredHeadPitch = lerp(s0.headPitch, s1.headPitch, frac);
      curRobotYaw = lerp(curRobotYaw, lerp(s0.robotYaw, s1.robotYaw, frac), damp);
      curHeadYaw = lerp(curHeadYaw, lerp(s0.headYaw, s1.headYaw, frac), damp);
      curHeadPitch = lerp(curHeadPitch, desiredHeadPitch, damp);
      curArmR = lerp(curArmR, lerp(s0.armR, s1.armR, frac), damp);
      curArmL = lerp(curArmL, lerp(s0.armL, s1.armL, frac), damp);
      curPelvisShift = lerp(curPelvisShift, lerp(s0.pelvisShift, s1.pelvisShift, frac), damp);

      robotRoot.rotation.y = curRobotYaw * xScale;

      let liveShoulderRad = curArmR;
      let liveHeadYawRad = curHeadYaw;

      // Light Mode wildlife: 2 butterflies flying left->right (head & middle) + songbird landing on shoulder & tapping head
      wildlifeGroup.visible = lightMode;
      let birdHeadTapImpulse = 0;

      if (lightMode && !reducedMotion) {
        for (let m = 0; m < wildlifeMixers.length; m++) {
          wildlifeMixers[m].update(dt);
        }

        // Butterfly 1 (head level, left -> right, wings flapping UPWARD cleanly)
        const bf1Cycle = (elapsed * 0.145) % 1.35;
        const bf1Active = bf1Cycle <= 1;
        headButterfly.root.visible = bf1Active;
        if (bf1Active) {
          const bx = lerp(-2.2, 2.2, bf1Cycle);
          const by = 1.2 + Math.sin(elapsed * 2.8) * 0.12 + Math.sin(bf1Cycle * Math.PI) * 0.08;
          const bz = 0.42 + Math.cos(elapsed * 2.1) * 0.16;
          headButterfly.root.position.set(bx, by, bz);
          headButterfly.root.rotation.set(
            0.12,
            Math.PI / 2 + Math.cos(elapsed * 2.1) * 0.22,
            Math.cos(elapsed * 2.8) * 0.14,
          );
          if (!hasGlbButterfly) {
            const flap1 = 0.18 + Math.abs(Math.sin(elapsed * 16.5)) * 0.95;
            headButterfly.rightPivot.rotation.z = flap1;
            headButterfly.leftPivot.rotation.z = -flap1;
          }
        }

        // Butterfly 2 (middle / chest level, left -> right, staggered phase)
        const bf2Cycle = ((elapsed + 3.4) * 0.125) % 1.45;
        const bf2Active = bf2Cycle <= 1;
        midButterfly.root.visible = bf2Active;
        if (bf2Active) {
          const bx = lerp(-2.3, 2.3, bf2Cycle);
          const by = 0.42 + Math.sin(elapsed * 2.4 + 1.3) * 0.15;
          const bz = 0.48 + Math.sin(elapsed * 1.8) * 0.14;
          midButterfly.root.position.set(bx, by, bz);
          midButterfly.root.rotation.set(
            0.1,
            Math.PI / 2 + Math.cos(elapsed * 1.8) * 0.2,
            Math.cos(elapsed * 2.4 + 1.3) * 0.14,
          );
          if (!hasGlbButterfly) {
            const flap2 = 0.18 + Math.abs(Math.sin(elapsed * 14.8 + 0.9)) * 0.9;
            midButterfly.rightPivot.rotation.z = flap2;
            midButterfly.leftPivot.rotation.z = -flap2;
          }
        }

        // Songbird choreography (~16.5s loop): Fly in -> Shoulder perch (y=1.088) -> Hop to Top of Head (y=1.434) -> Tap beak on head -> Fly away
        const bt = elapsed % 16.5;
        const pStart = new THREE.Vector3(2.25, 1.85, -0.55);
        const pShoulder = new THREE.Vector3(0.42, 1.088, 0.04);
        const pHead = new THREE.Vector3(0.04, 1.434, 0.04);
        const pExit = new THREE.Vector3(-2.35, 1.95, -0.45);

        let isFlying = false;
        let wingAngle = 0;
        let bodyPitch = 0;
        let birdYaw = -0.45;
        let birdHeadPitch = 0;
        let birdHeadYaw = 0;

        if (bt < 2.5) {
          // 1. Fly in from upper-right to Yanshee's shoulder
          const k = smoothstep(bt / 2.5);
          const pos = new THREE.Vector3().lerpVectors(pStart, pShoulder, k);
          pos.y += Math.sin(k * Math.PI) * 0.26;
          songbird.root.position.copy(pos);
          songbird.root.visible = true;
          birdYaw = lerp(-1.25, -0.45, k);
          isFlying = true;
          wingAngle = Math.sin(elapsed * 26) * 0.78;
          bodyPitch = lerp(0.18, 0, k);
        } else if (bt < 5.3) {
          // 2. Perched on shoulder with sculpted 3D folded wings hugging flanks
          const local = bt - 2.5;
          songbird.root.position.copy(pShoulder);
          songbird.root.position.y += Math.abs(Math.sin(local * 2.5)) * 0.008;
          songbird.root.visible = true;
          birdYaw = -0.65;
          birdHeadYaw = Math.sin(local * 2.4) * 0.45;
          birdHeadPitch = -0.15 + Math.sin(local * 1.8) * 0.1;
          isFlying = false;
        } else if (bt < 6.6) {
          // 3. Flutter hop from shoulder onto top of Yanshee's head
          const k = smoothstep((bt - 5.3) / 1.3);
          const pos = new THREE.Vector3().lerpVectors(pShoulder, pHead, k);
          pos.y += Math.sin(k * Math.PI) * 0.24;
          songbird.root.position.copy(pos);
          songbird.root.visible = true;
          birdYaw = lerp(-0.65, -0.15, k);
          isFlying = true;
          wingAngle = Math.sin(elapsed * 28) * 0.82;
        } else if (bt < 11.4) {
          // 4. Perched on top of head: two cute bursts of 3 quick beak taps!
          const local = bt - 6.6;
          songbird.root.position.copy(pHead);
          songbird.root.visible = true;
          birdYaw = -0.15;
          isFlying = false;

          const inBurst1 = local >= 0.5 && local < 1.7;
          const inBurst2 = local >= 2.6 && local < 3.8;
          if (inBurst1 || inBurst2) {
            const burstLocal = inBurst1 ? local - 0.5 : local - 2.6;
            const peckWave = Math.max(0, Math.sin(burstLocal * Math.PI * 5));
            const peckSharp = Math.pow(peckWave, 2.2);
            bodyPitch = peckSharp * 0.48;
            birdHeadPitch = peckSharp * 0.55;
            birdHeadTapImpulse = peckSharp * 0.018;
          } else {
            birdHeadYaw = Math.sin(local * 2.6) * 0.42;
            birdHeadPitch = 0.08;
          }
        } else if (bt < 14.0) {
          // 5. Take off and glide away off-screen
          const k = smoothstep((bt - 11.4) / 2.6);
          const pos = new THREE.Vector3().lerpVectors(pHead, pExit, k);
          pos.y += Math.sin(k * Math.PI) * 0.28;
          songbird.root.position.copy(pos);
          songbird.root.visible = true;
          birdYaw = lerp(-0.15, -1.9, k);
          isFlying = true;
          wingAngle = Math.sin(elapsed * 25) * 0.8;
          bodyPitch = -0.12;
        } else {
          // 6. Brief rest off-screen before returning
          songbird.root.visible = false;
        }

        songbird.root.rotation.y = birdYaw;
        songbird.bodyPivot.rotation.x = bodyPitch;
        if (!hasGlbBird) {
          songbird.headPivot.rotation.x = birdHeadPitch;
          songbird.headPivot.rotation.y = birdHeadYaw;
          songbird.wingR.visible = isFlying;
          songbird.wingL.visible = isFlying;
          songbird.foldedWings.visible = !isFlying;
          if (isFlying) {
            songbird.wingR.rotation.z = wingAngle;
            songbird.wingL.rotation.z = -wingAngle;
            songbird.wingR.rotation.y = 0;
            songbird.wingL.rotation.y = 0;
          }
        }
      }

      if (!reducedMotion) {
        const motionBlend = awakeBlend * liveMotion;
        const breath = Math.sin(elapsed * 1.15) * motionBlend;
        const microLook = Math.sin(elapsed * 0.75) * 0.028 * motionBlend;
        const microNod = Math.sin(elapsed * 1.05) * 0.006 * motionBlend;
        const armWave = Math.sin(elapsed * 0.95) * 0.01 * motionBlend;

        robotRoot.position.y = breath * 0.0022;

        if (torsoNode) {
          torsoNode.position.y = baseTorsoPos.y + breath * 0.0005;
        }
        if (pelvisNode) {
          pelvisNode.rotation.y = basePelvisRot.y + curPelvisShift * xScale;
        }
        if (headNode) {
          liveHeadYawRad =
            curHeadYaw +
            microLook +
            pointerRef.current.x * 0.045 * motionBlend +
            shake * Math.sin(elapsed * 55) * 0.05;
          headNode.rotation.y = baseHeadRot.y + liveHeadYawRad;
          headNode.rotation.x =
            baseHeadRot.x +
            curHeadPitch +
            microNod +
            pointerRef.current.y * 0.025 * motionBlend +
            birdHeadTapImpulse * motionBlend;
        }
        if (armRNode) {
          liveShoulderRad = curArmR - armWave;
          armRNode.rotation.x = baseArmRRot.x - liveShoulderRad;
        }
        if (armLNode) {
          armLNode.rotation.x =
            baseArmLRot.x + curArmL - Math.sin(elapsed * 0.95 + 0.8) * 0.009 * motionBlend;
        }
        if (visorMat) {
          visorMat.emissiveIntensity = visorFlash;
        }
      }

      if (shoulderDegRef.current) {
        shoulderDegRef.current.textContent = formatSignedDeg(liveShoulderRad);
      }
      if (headDegRef.current) {
        headDegRef.current.textContent = formatSignedDeg(liveHeadYawRad);
      }

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
      if (disposed || !loadedModel || !isPageVisible || rafId) return;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(renderFrame);
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    let lastW = 0;
    let lastH = 0;
    const syncSize = () => {
      const w = Math.max(container.clientWidth, 300);
      const h = Math.max(container.clientHeight, 300);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (loadedModel && !rafId && isPageVisible) {
        renderer.render(scene, camera);
      }
    };
    syncSize();
    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(container);

    const loader = new GLTFLoader();
    loader.load(
      `${import.meta.env.BASE_URL}yanshee/yanshee-robot.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }

        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const targetHeight = 2.86;
        const scale = size.y > 0 ? targetHeight / size.y : 1;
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
              visorMat = mat;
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

        // Attach glowing blue eyes directly onto the front of the Visor mesh
        if (visorMesh) {
          const vm = visorMesh as THREE.Mesh;
          vm.geometry.computeBoundingBox();
          const bb = vm.geometry.boundingBox;
          if (bb) {
            const visorCenter = new THREE.Vector3();
            const visorSize = new THREE.Vector3();
            bb.getCenter(visorCenter);
            bb.getSize(visorSize);

            const eyeSize = Math.min(visorSize.x * 0.19, visorSize.y * 0.46);
            const eyeOffsetX = visorSize.x * 0.19;
            const eyeZ = bb.max.z + Math.max(0.002, visorSize.z * 0.05);

            maxEyeShiftX = visorSize.x * 0.042;
            maxEyeShiftY = visorSize.y * 0.065;

            const eyeGeo = new THREE.PlaneGeometry(eyeSize, eyeSize);
            leftEyeMat = new THREE.MeshBasicMaterial({
              map: eyeTex,
              transparent: true,
              opacity: 0,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            });
            rightEyeMat = leftEyeMat.clone();

            baseLeftEyePos = { x: visorCenter.x - eyeOffsetX, y: visorCenter.y, z: eyeZ };
            baseRightEyePos = { x: visorCenter.x + eyeOffsetX, y: visorCenter.y, z: eyeZ };

            leftEyeMesh = new THREE.Mesh(eyeGeo, leftEyeMat);
            leftEyeMesh.position.set(baseLeftEyePos.x, baseLeftEyePos.y, baseLeftEyePos.z);
            leftEyeMesh.renderOrder = 2;
            leftEyeMesh.visible = false;

            rightEyeMesh = new THREE.Mesh(eyeGeo.clone(), rightEyeMat);
            rightEyeMesh.position.set(baseRightEyePos.x, baseRightEyePos.y, baseRightEyePos.z);
            rightEyeMesh.renderOrder = 2;
            rightEyeMesh.visible = false;

            vm.add(leftEyeMesh);
            vm.add(rightEyeMesh);
          }
        }

        headNode = model.getObjectByName('Head') ?? null;
        torsoNode = model.getObjectByName('Torso') ?? null;
        pelvisNode = model.getObjectByName('Pelvis') ?? null;
        armRNode = model.getObjectByName('Arm_R') ?? null;
        armLNode = model.getObjectByName('Arm_L') ?? null;

        if (headNode) {
          baseHeadRot = { x: headNode.rotation.x, y: headNode.rotation.y, z: headNode.rotation.z };
        }
        if (torsoNode) {
          baseTorsoPos = { y: torsoNode.position.y };
          // Split the actual 3D chest medallion ring, V-arms, and 6 dots onto chestEmblem3DMat
          // and remove the misplaced grey pin on the upper-left chest so we can place the true black pinhole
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

          // Crisp pure-black microphone pinhole positioned directly above the upper-left corner of the white chest plate
          const pinholeGroup = new THREE.Group();
          pinholeGroup.position.set(-0.0322, 0.3518, 0.05518);
          const pinholeRim = new THREE.Mesh(
            new THREE.RingGeometry(0.00112, 0.00142, 24),
            new THREE.MeshStandardMaterial({
              color: 0x111318,
              roughness: 0.72,
              metalness: 0.12,
            }),
          );
          const pinholeCore = new THREE.Mesh(
            new THREE.CircleGeometry(0.00115, 24),
            new THREE.MeshBasicMaterial({ color: 0x030406 }),
          );
          pinholeCore.position.z = 0.00008;
          pinholeGroup.add(pinholeRim, pinholeCore);
          torsoNode.add(pinholeGroup);
        }
        if (pelvisNode) {
          basePelvisRot = { y: pelvisNode.rotation.y };
        }
        if (armRNode) {
          baseArmRRot = { x: armRNode.rotation.x, z: armRNode.rotation.z };
          armRNode.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            const mat = Array.isArray(child.material) ? child.material[0] : child.material;
            if (mat instanceof THREE.MeshStandardMaterial && mat.name === 'Mat_Aluminum_Silver') {
              stripArmElbowSidePlate(child);
            }
          });
        }
        if (armLNode) {
          baseArmLRot = { x: armLNode.rotation.x, z: armLNode.rotation.z };
          armLNode.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            const mat = Array.isArray(child.material) ? child.material[0] : child.material;
            if (mat instanceof THREE.MeshStandardMaterial && mat.name === 'Mat_Aluminum_Silver') {
              stripArmElbowSidePlate(child);
            }
          });
        }

        loadedModel = model;
        robotRoot.add(model);
        setModelReady(true);
        startLoop();
      },
      undefined,
      () => {
        if (!disposed) setWebglFailed(true);
      },
    );

    // Optional Sketchfab GLB drop-in upgrades (auto-loaded if saved in public/yanshee/)
    loader.load(
      `${import.meta.env.BASE_URL}yanshee/bird-orange.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }
        const bm = gltf.scene;
        const bb = new THREE.Box3().setFromObject(bm);
        const sz = new THREE.Vector3();
        bb.getSize(sz);
        const s = sz.y > 0 ? 0.24 / sz.y : 1;
        bm.scale.setScalar(s);
        const sb = new THREE.Box3().setFromObject(bm);
        const c = new THREE.Vector3();
        sb.getCenter(c);
        bm.position.set(-c.x, -sb.min.y, -c.z);
        songbird.root.clear();
        songbird.bodyPivot.clear();
        songbird.bodyPivot.add(bm);
        songbird.root.add(songbird.bodyPivot);
        hasGlbBird = true;
        if (gltf.animations.length > 0) {
          const mixer = new THREE.AnimationMixer(bm);
          gltf.animations.forEach((clip) => mixer.clipAction(clip).play());
          wildlifeMixers.push(mixer);
        }
      },
      undefined,
      () => {
        // Fallback procedural bird remains active until bird-orange.glb is placed in public/yanshee/
      },
    );

    loader.load(
      `${import.meta.env.BASE_URL}yanshee/monarch-butterfly.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }
        const mountButterfly = (target: THREE.Group, targetSpan: number, timeOffset: number) => {
          const m = gltf.scene.clone(true);
          const bb = new THREE.Box3().setFromObject(m);
          const sz = new THREE.Vector3();
          bb.getSize(sz);
          const maxDim = Math.max(sz.x, sz.y, sz.z) || 1;
          m.scale.setScalar(targetSpan / maxDim);
          const sb = new THREE.Box3().setFromObject(m);
          const c = new THREE.Vector3();
          sb.getCenter(c);
          m.position.set(-c.x, -c.y, -c.z);
          target.clear();
          target.add(m);
          if (gltf.animations.length > 0) {
            const mixer = new THREE.AnimationMixer(m);
            gltf.animations.forEach((clip) => {
              const action = mixer.clipAction(clip);
              action.play();
              action.time = timeOffset;
            });
            wildlifeMixers.push(mixer);
          }
        };
        mountButterfly(headButterfly.root, 0.24, 0);
        mountButterfly(midButterfly.root, 0.2, 0.35);
        hasGlbButterfly = true;
      },
      undefined,
      () => {
        // Fallback textured Monarch butterflies remain active until monarch-butterfly.glb is placed in public/yanshee/
      },
    );

    const handleVisibility = () => {
      isPageVisible = !document.hidden;
      if (isPageVisible) startLoop();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      syncRendererBgRef.current = null;
      stopLoop();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      if (loadedModel) disposeObject3D(loadedModel);
      disposeObject3D(wildlifeGroup);
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      contactShadowTex.dispose();
      brushedTex.dispose();
      speakerTex.dispose();
      eyeTex.dispose();
      chestEmblem3DMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const currentSlide = SLIDES[activeSlide] ?? SLIDES[0];
  const isSleepingOnSlide1 = activeSlide === 0 && wakeTaps < 3;
  const isRightAligned = isDesktop && currentSlide.align === 'right';

  const wakeLabel =
    wakeTaps === 0
      ? 'Tap 3 times to wake Yanshee'
      : wakeTaps === 1
        ? 'Tap again (2 left)'
        : 'One more tap';

  const accentColor = isLight ? '#d9480f' : '#f05a1a';
  const primaryInk = isLight ? '#0b1324' : '#f8fafc';
  const secondaryInk = isLight ? '#1e293b' : '#cbd5e1';
  const mutedInk = isLight ? '#475569' : '#94a3b8';
  const hairlineColor = isLight ? 'rgba(11, 19, 36, 0.14)' : 'rgba(248, 250, 252, 0.16)';

  const renderChapterDetail = () => {
    const justifyStyle = { justifyContent: isRightAligned ? 'flex-end' : 'flex-start' } as const;

    if (activeSlide === 1) {
      return (
        <div
          style={{ borderColor: hairlineColor, ...justifyStyle }}
          className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t pt-4 font-mono text-xs"
        >
          <span style={{ color: primaryInk }} className="font-medium">
            17-DOF Humanoid
          </span>
          <span style={{ color: mutedInk }} aria-hidden="true">
            |
          </span>
          <span style={{ color: secondaryInk }}>Raspberry Pi · OpenCV · ROS</span>
        </div>
      );
    }

    if (activeSlide === 2) {
      return (
        <div
          style={{ borderColor: hairlineColor, ...justifyStyle }}
          className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t pt-4 font-mono text-xs tabular-nums"
        >
          <span className="inline-flex items-center gap-1.5">
            <span style={{ color: mutedInk }}>SHOULDER</span>
            <span ref={shoulderDegRef} style={{ color: accentColor }} className="font-medium">
              +13.8°
            </span>
          </span>
          <span style={{ color: mutedInk }} aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span style={{ color: mutedInk }}>HEAD</span>
            <span ref={headDegRef} style={{ color: primaryInk }} className="font-medium">
              +8.0°
            </span>
          </span>
        </div>
      );
    }

    if (activeSlide === 3) {
      return (
        <div
          style={{ borderColor: hairlineColor, ...justifyStyle }}
          className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t pt-4 font-mono text-xs"
        >
          <span style={{ color: primaryInk }} className="font-medium">
            CompTIA Authorized
          </span>
          <span style={{ color: mutedInk }} aria-hidden="true">
            ·
          </span>
          <span style={{ color: secondaryInk }}>PRC CPD</span>
          <span style={{ color: mutedInk }} aria-hidden="true">
            ·
          </span>
          <span style={{ color: accentColor }} className="font-medium">
            QR-Verified
          </span>
        </div>
      );
    }

    if (activeSlide === 4) {
      return (
        <div
          style={{ borderColor: hairlineColor, ...justifyStyle }}
          className="mt-6 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t pt-4 font-mono text-xs"
        >
          <span style={{ color: secondaryInk }}>Qualifiers</span>
          <span style={{ color: accentColor }} aria-hidden="true">
            →
          </span>
          <span style={{ color: primaryInk }} className="font-medium">
            Robolutions &amp; ERamps
          </span>
          <span style={{ color: accentColor }} aria-hidden="true">
            →
          </span>
          <span style={{ color: primaryInk }} className="font-medium">
            CRABS
          </span>
        </div>
      );
    }

    if (activeSlide === 5) {
      return (
        <div style={{ borderColor: hairlineColor }} className="mt-6 border-t pt-5">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              gap: '8px 14px',
              ...justifyStyle,
            }}
            className="font-mono text-xs tabular-nums"
          >
            <span>
              <strong style={{ color: primaryInk }} className="font-semibold">
                56,000+
              </strong>{' '}
              <span style={{ color: mutedInk }}>learners</span>
            </span>
            <span style={{ color: mutedInk }} aria-hidden="true">
              ·
            </span>
            <span>
              <strong style={{ color: primaryInk }} className="font-semibold">
                61
              </strong>{' '}
              <span style={{ color: mutedInk }}>partners</span>
            </span>
            <span style={{ color: mutedInk }} aria-hidden="true">
              ·
            </span>
            <span>
              <strong style={{ color: primaryInk }} className="font-semibold">
                170+
              </strong>{' '}
              <span style={{ color: mutedInk }}>instructors</span>
            </span>
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        style={{
          backgroundColor: isLight ? LIGHT_BG : DARK_BG,
          color: primaryInk,
        }}
        className="relative min-h-screen w-full overflow-x-clip"
      >
        {/* Top 2px GPU-composited reading progress bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[2px]"
          style={{ backgroundColor: isLight ? 'rgba(11, 19, 36, 0.08)' : 'rgba(248, 250, 252, 0.08)' }}
        >
          <div
            ref={progressBarRef}
            className="h-full w-full origin-left will-change-transform"
            style={{ backgroundColor: accentColor, transform: 'scaleX(0)' }}
          />
        </div>

        {/* Accessibility live step announcer */}
        <div className="sr-only" aria-live="polite">
          {isSleepingOnSlide1
            ? `Yanshee is asleep. ${wakeLabel}.`
            : `Slide ${activeSlide + 1} of ${SLIDES.length}: ${currentSlide.title}`}
        </div>

        {/* Refined Studio Header with subtle top scrim so header links never wash out over sky/robot */}
        <header
          style={{
            background: isLight
              ? 'linear-gradient(to bottom, rgba(240,247,255,0.36) 0%, rgba(240,247,255,0.12) 62%, rgba(240,247,255,0) 100%)'
              : 'linear-gradient(to bottom, rgba(6,8,13,0.56) 0%, rgba(6,8,13,0.22) 62%, rgba(6,8,13,0) 100%)',
          }}
          className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-3 px-4 pb-5 pt-3.5 sm:px-10 sm:pb-6 sm:pt-5"
        >
          <div className="pointer-events-auto flex items-center gap-3">
            <span
              style={{
                backgroundColor: isLight
                  ? 'rgba(255, 255, 255, 0.85)'
                  : 'rgba(15, 23, 42, 0.72)',
                borderColor: isLight
                  ? 'rgba(11, 19, 36, 0.14)'
                  : 'rgba(248, 250, 252, 0.18)',
              }}
              className="inline-flex h-10 items-center justify-center rounded-xl border px-2.5 backdrop-blur-md"
            >
              <img
                src={
                  isLight
                    ? 'https://eira.erovoutika.ph/eiralogo.png'
                    : 'https://eira.erovoutika.ph/eiraLogoWhite.png'
                }
                alt="EIRA — Erovoutika International Robotics Academy"
                className="h-6 w-auto object-contain sm:h-7"
              />
            </span>
            <div className="flex flex-col leading-none">
              <span
                style={{
                  color: primaryInk,
                  textShadow: isLight
                    ? '0 1px 10px rgba(255,255,255,0.85)'
                    : '0 2px 12px rgba(4,8,18,0.85)',
                }}
                className="font-display text-xs font-semibold tracking-tight sm:text-sm"
              >
                Erovoutika <span className="hidden sm:inline">International Academy</span>
              </span>
              <span
                style={{ color: accentColor }}
                className="mt-0.5 font-mono text-[9px] font-medium uppercase tracking-[0.14em] sm:text-[10px]"
              >
                Robotics &amp; Automation Solutions
              </span>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3.5">
            <button
              type="button"
              onClick={handleExitToAcademy}
              style={{ color: secondaryInk }}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 px-2 text-xs font-medium tracking-tight transition-opacity duration-150 hover:opacity-75 sm:text-sm"
            >
              <span>Skip to EIRA</span>
              <ArrowUpRight className="h-3.5 w-3.5" style={{ color: accentColor }} />
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={
                isLight ? 'Switch to dark studio background' : 'Switch to light studio background'
              }
              style={{
                width: 44,
                height: 44,
                borderRadius: 9999,
                color: primaryInk,
                backgroundColor: isLight
                  ? 'rgba(255, 255, 255, 0.9)'
                  : 'rgba(15, 23, 42, 0.78)',
                borderColor: isLight ? 'rgba(11, 19, 36, 0.2)' : 'rgba(248, 250, 252, 0.26)',
              }}
              className="inline-flex shrink-0 cursor-pointer items-center justify-center border backdrop-blur-sm transition-colors duration-150"
            >
              {isLight ? (
                <Moon className="h-4 w-4" style={{ color: '#0b1324' }} />
              ) : (
                <Sun className="h-4 w-4" style={{ color: '#f8fafc' }} />
              )}
            </button>
          </div>
        </header>

        {/* Tactile Tap Ripple Rings */}
        <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden" aria-hidden="true">
          <AnimatePresence>
            {ripples.map((r) => (
              <motion.span
                key={r.id}
                initial={{ opacity: 0.85, scale: 0.2 }}
                animate={{ opacity: 0, scale: 2.5 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  left: r.x - 36,
                  top: r.y - 36,
                  width: 72,
                  height: 72,
                  borderColor: '#38bdf8',
                }}
                className="absolute rounded-full border-2 shadow-[0_0_20px_rgba(56,189,248,0.45)]"
              />
            ))}
          </AnimatePresence>
        </div>

        {/* Sticky 100svh 3D Stage + Editorial Typography Directly on Plain Canvas */}
        <div className="relative">
          <div
            ref={stageShakeRef}
            onClick={handleStageTap}
            role={isSleepingOnSlide1 ? 'button' : undefined}
            tabIndex={isSleepingOnSlide1 ? 0 : undefined}
            onKeyDown={(e) => {
              if (isSleepingOnSlide1 && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                triggerWakeTap();
              }
            }}
            aria-label={isSleepingOnSlide1 ? wakeLabel : undefined}
            className={`sticky top-0 z-10 h-[100svh] w-full overflow-hidden ${
              isSleepingOnSlide1 ? 'cursor-pointer select-none' : ''
            }`}
          >
            {/* Day (Sun + Clouds + Ocean + Meadow) & Night (Moon + Stars + Ocean + Meadow) Anime Backdrop */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
            >
              <img
                ref={animeBgRef}
                src={
                  isLight
                    ? `${import.meta.env.BASE_URL}yanshee/anime-light-bg.jpg`
                    : `${import.meta.env.BASE_URL}yanshee/anime-dark-bg.jpg`
                }
                alt=""
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '-8%',
                  width: '116%',
                  maxWidth: 'none',
                  height: '158%',
                  objectFit: 'cover',
                  objectPosition: 'center top',
                  transform: 'translate3d(0%, 0%, 0) scale(1.08)',
                  willChange: 'transform',
                }}
              />
            </div>

            {/* Live Flying Glowing Fireflies Layer (Dark Mode) */}
            <canvas
              ref={fireflyCanvasRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
            />

            <div ref={canvasMountRef} className="relative z-[2] h-full w-full" />

            {!modelReady && !webglFailed && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span style={{ color: mutedInk }} className="font-mono text-xs tracking-wide">
                  Loading 3D studio…
                </span>
              </div>
            )}
            {webglFailed && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center">
                <p style={{ color: secondaryInk }} className="text-xs">
                  WebGL unavailable: unable to render 3D Yanshee stage.
                </p>
              </div>
            )}

            {/* Directional studio scrim behind text half on Desktop (Slides 2-6) */}
            {activeSlide >= 1 && activeSlide < SLIDES.length - 1 && isDesktop && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: isRightAligned ? 'auto' : 0,
                  right: isRightAligned ? 0 : 'auto',
                  width: isLight ? '44%' : '46%',
                  zIndex: 5,
                  pointerEvents: 'none',
                  background: isRightAligned
                    ? isLight
                      ? 'linear-gradient(to left, rgba(240,247,255,0.44) 0%, rgba(240,247,255,0.22) 50%, rgba(240,247,255,0) 100%)'
                      : 'linear-gradient(to left, rgba(6,8,13,0.68) 0%, rgba(6,8,13,0.36) 52%, rgba(6,8,13,0) 100%)'
                    : isLight
                      ? 'linear-gradient(to right, rgba(240,247,255,0.44) 0%, rgba(240,247,255,0.22) 50%, rgba(240,247,255,0) 100%)'
                      : 'linear-gradient(to right, rgba(6,8,13,0.68) 0%, rgba(6,8,13,0.36) 52%, rgba(6,8,13,0) 100%)',
                }}
              />
            )}

            {/* Mobile bottom scrim (Slides 2-6) */}
            {activeSlide >= 1 && activeSlide < SLIDES.length - 1 && !isDesktop && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: '46%',
                  zIndex: 5,
                  pointerEvents: 'none',
                  background: isLight
                    ? 'linear-gradient(to top, rgba(240,247,255,0.74) 0%, rgba(240,247,255,0.46) 64%, rgba(240,247,255,0) 100%)'
                    : 'linear-gradient(to top, rgba(6,8,13,0.98) 0%, rgba(6,8,13,0.92) 64%, rgba(6,8,13,0) 100%)',
                }}
              />
            )}

            {/* Sleeping 3-Tap Wake-Up Prompt on Slide 1 (left sky space beside Yanshee's head) */}
            {isSleepingOnSlide1 && (
              <div
                style={
                  isDesktop
                    ? {
                        position: 'absolute',
                        left: '6%',
                        top: '34%',
                        width: 'min(310px, 26vw)',
                        zIndex: 30,
                        pointerEvents: 'none',
                        textAlign: 'left',
                      }
                    : {
                        position: 'absolute',
                        left: 20,
                        right: 20,
                        top: 82,
                        zIndex: 30,
                        pointerEvents: 'none',
                        textAlign: 'center',
                      }
                }
              >
                <div
                  style={{
                    justifyContent: isDesktop ? 'flex-start' : 'center',
                  }}
                  className="flex items-center gap-2.5"
                >
                  {[1, 2, 3].map((step) => {
                    const lit = wakeTaps >= step;
                    return (
                      <span
                        key={step}
                        style={{
                          backgroundColor: lit
                            ? '#38bdf8'
                            : isLight
                              ? 'rgba(11, 19, 36, 0.28)'
                              : 'rgba(248, 250, 252, 0.34)',
                        }}
                        className={`h-2.5 w-2.5 rounded-full transition-[transform,background-color,box-shadow] duration-200 ${
                          lit ? 'scale-125 shadow-[0_0_12px_#38bdf8]' : ''
                        }`}
                      />
                    );
                  })}
                  <span
                    style={{
                      color: isLight ? '#0369a1' : '#7dd3fc',
                      textShadow: isLight
                        ? '0 1px 10px rgba(255,255,255,0.85)'
                        : '0 2px 12px rgba(4,8,18,0.85)',
                    }}
                    className="ml-1 font-mono text-[11px] font-medium uppercase tracking-[0.14em]"
                  >
                    {wakeTaps} / 3
                  </span>
                </div>

                <p
                  style={{
                    color: primaryInk,
                    fontSize: isDesktop ? 'clamp(1.65rem, 2.5vw, 2.35rem)' : '1.3rem',
                    lineHeight: 1.08,
                    letterSpacing: '-0.03em',
                    textShadow: isLight
                      ? '0 2px 16px rgba(255, 255, 255, 0.92)'
                      : '0 3px 20px rgba(4, 8, 18, 0.9)',
                  }}
                  className="mt-2.5 font-display font-medium"
                >
                  {wakeLabel}
                </p>

                <p
                  style={{
                    color: secondaryInk,
                    textShadow: isLight
                      ? '0 1px 12px rgba(255, 255, 255, 0.85)'
                      : '0 2px 14px rgba(4, 8, 18, 0.85)',
                  }}
                  className="mt-2 text-xs tracking-wide sm:text-sm"
                >
                  {isDesktop
                    ? 'Click anywhere on screen to power on.'
                    : 'Tap anywhere on screen to power on.'}
                </p>
              </div>
            )}

            {/* Direct Editorial Typography positioned strictly in negative space (Slides 2-6) */}
            <AnimatePresence mode="wait">
              {activeSlide >= 1 && activeSlide < SLIDES.length - 1 && (
                <div
                  key={currentSlide.num}
                  style={
                    isDesktop
                      ? {
                          position: 'absolute',
                          top: 0,
                          bottom: 0,
                          left: isRightAligned ? 'auto' : '6%',
                          right: isRightAligned ? '8%' : 'auto',
                          width: 'min(410px, 38vw)',
                          display: 'flex',
                          alignItems: 'center',
                          paddingTop: 56,
                          paddingBottom: 24,
                          textAlign: isRightAligned ? 'right' : 'left',
                          zIndex: 15,
                          pointerEvents: 'none',
                        }
                      : {
                          position: 'absolute',
                          left: 24,
                          right: 48,
                          bottom: 32,
                          textAlign: 'left',
                          zIndex: 15,
                          pointerEvents: 'none',
                        }
                  }
                >
                  <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    style={{
                      textShadow: isLight
                        ? '0 1px 14px rgba(255, 255, 255, 0.72)'
                        : '0 2px 18px rgba(4, 8, 18, 0.78)',
                    }}
                    className="w-full"
                  >
                    <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] tabular-nums">
                      <span style={{ color: accentColor }}>{currentSlide.num}</span>
                      <span style={{ color: mutedInk }}> / 0{SLIDES.length} · </span>
                      <span style={{ color: secondaryInk }}>{currentSlide.chapter}</span>
                    </p>

                    <h1
                      style={{
                        color: primaryInk,
                        fontSize: isDesktop ? 'clamp(2.1rem, 3.6vw, 3.25rem)' : '1.85rem',
                        lineHeight: 1.05,
                        letterSpacing: '-0.035em',
                      }}
                      className="mt-3 font-display font-medium"
                    >
                      {currentSlide.title}
                    </h1>

                    <p
                      style={{ color: secondaryInk }}
                      className="mt-4 text-sm leading-relaxed sm:text-base"
                    >
                      {currentSlide.body}
                    </p>

                    {renderChapterDetail()}
                  </motion.div>
                </div>
              )}
            </AnimatePresence>

            {/* Sleek right-edge architectural tick rail (tucked ultra-slim on phone so it never overlaps face) */}
            <nav
              aria-label="Story slides"
              onClick={(e) => e.stopPropagation()}
              className={`fixed top-1/2 z-30 flex -translate-y-1/2 flex-col items-end ${
                isDesktop ? 'right-6' : 'right-1.5'
              }`}
            >
              {SLIDES.map((s, idx) => {
                const active = idx === activeSlide;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => jumpToSlide(idx)}
                    aria-label={`Jump to slide ${idx + 1}: ${s.chapter}`}
                    aria-current={active ? 'step' : undefined}
                    style={{
                      minHeight: isDesktop ? 44 : 36,
                      minWidth: isDesktop ? 44 : 24,
                    }}
                    className="group flex cursor-pointer items-center justify-end gap-2 px-0.5 sm:px-1"
                  >
                    {isDesktop && (
                      <span
                        style={{ color: active ? accentColor : secondaryInk }}
                        className={`font-mono text-[11px] font-medium tabular-nums transition-opacity duration-200 ${
                          active ? 'opacity-100' : 'opacity-0 group-hover:opacity-75'
                        }`}
                      >
                        {s.num}
                      </span>
                    )}
                    <span
                      style={{
                        width: isDesktop ? (active ? 24 : 10) : active ? 12 : 5,
                        backgroundColor: active
                          ? accentColor
                          : isLight
                            ? 'rgba(11, 19, 36, 0.38)'
                            : 'rgba(248, 250, 252, 0.38)',
                      }}
                      className="block h-[2px] rounded-full transition-[width,background-color] duration-200"
                    />
                  </button>
                );
              })}
            </nav>

            {/* Popup "Enter EIRA" button on Slide 7 (appears once camera arrives at eye level or on Slide 7 fallback) */}
            <AnimatePresence>
              {(isAtEyeLevel || (activeSlide === SLIDES.length - 1 && (webglFailed || !modelReady))) &&
                !isWarping && (
                <div
                  style={{
                    position: 'absolute',
                    left: 16,
                    right: 16,
                    bottom: isDesktop ? '6%' : '11%',
                    zIndex: 30,
                    pointerEvents: 'none',
                    display: 'flex',
                    justifyContent: 'center',
                  }}
                >
                  <motion.div
                    initial={{ opacity: 0, y: 18, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.94 }}
                    transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                    style={{
                      pointerEvents: 'auto',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      data-testid="enter-eira-warp"
                      aria-label="Enter EIRA"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleEnterWarp();
                      }}
                      style={{
                        backgroundColor: accentColor,
                        color: '#ffffff',
                        minHeight: 48,
                        paddingLeft: 26,
                        paddingRight: 26,
                        boxShadow: '0 10px 30px rgba(240, 90, 26, 0.42)',
                        whiteSpace: 'nowrap',
                      }}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full text-sm font-semibold tracking-tight transition-[transform,opacity] duration-150 hover:-translate-y-0.5 hover:opacity-95 active:scale-95 sm:text-base"
                    >
                      <span>Enter EIRA Academy</span>
                      <ArrowUpRight className="h-4 w-4 shrink-0" />
                    </button>
                    <span
                      style={{
                        color: isLight ? 'rgba(11, 19, 36, 0.82)' : 'rgba(248, 250, 252, 0.82)',
                        textShadow: isLight
                          ? '0 1px 10px rgba(255, 255, 255, 0.85)'
                          : '0 2px 12px rgba(0, 0, 0, 0.85)',
                      }}
                      className="font-mono text-[10px] uppercase tracking-[0.16em]"
                    >
                      Erovoutika International Robotics Academy · Welcome
                    </span>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>

            {/* Clean scroll prompt once awake on Slide 1 */}
            {activeSlide === 0 && wakeTaps >= 3 && (
              <div
                style={
                  isDesktop
                    ? {
                        position: 'absolute',
                        left: '6%',
                        top: '38%',
                        width: 'min(300px, 26vw)',
                        zIndex: 30,
                        pointerEvents: 'none',
                        color: primaryInk,
                      }
                    : {
                        position: 'absolute',
                        left: 24,
                        right: 24,
                        top: 96,
                        zIndex: 30,
                        pointerEvents: 'none',
                        color: primaryInk,
                        display: 'flex',
                        justifyContent: 'center',
                      }
                }
              >
                <div
                  style={{
                    textShadow: isLight
                      ? '0 1px 12px rgba(255, 255, 255, 0.9)'
                      : '0 2px 16px rgba(4, 8, 18, 0.88)',
                  }}
                  className="inline-flex items-center gap-2 text-sm font-medium tracking-tight sm:text-base"
                >
                  <span>Yanshee is online · Scroll to begin</span>
                  <ArrowDown className="h-4 w-4 animate-bounce" style={{ color: accentColor }} />
                </div>
              </div>
            )}
          </div>

          {/* 7 Native Scroll Triggers (each number = 1 slide) */}
          <div className="pointer-events-none relative z-0 -mt-[100svh]">
            {SLIDES.map((s, idx) => (
              <section
                key={s.num}
                ref={(el) => {
                  slideRefs.current[idx] = el;
                }}
                data-slide-index={idx}
                aria-label={`Slide ${idx + 1}: ${s.title}`}
                className="h-[100svh] w-full snap-start [scroll-snap-stop:always]"
              />
            ))}
          </div>
        </div>

        {/* Step 3: Root-level full-viewport EIRA GalleryTunnel overlay (never clipped by sticky stage) */}
        <AnimatePresence>
          {showTunnel && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 1.0, ease: [0.22, 1, 0.36, 1] }}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 70,
                width: '100vw',
                height: '100svh',
                backgroundColor: '#090C12',
              }}
            >
              <GalleryTunnel
                autoRun
                onEnterLanding={handleExitToAcademy}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
