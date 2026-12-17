import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight, ChevronLeft, ChevronRight, MapPin, X } from 'lucide-react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface YansheeAvelonStoryProps {
  darkMode?: boolean;
  onToggleDark?: () => void;
  onEnterAcademy?: () => void;
}

interface CameraPreset {
  id: string;
  label: string;
  angleTag: string;
  summary: string;
  camPos: [number, number, number];
  lookAt: [number, number, number];
  robotYaw: number;
  headYaw: number;
  headPitch: number;
  armR: number;
  armL: number;
}

const CAMERA_ANGLES: CameraPreset[] = [
  {
    id: 'hero',
    label: 'Yanshee Vision Head',
    angleTag: 'Head Zoom · Visor Optics',
    summary: 'Integrated HD camera, glowing optical visor, dual microphones, and stereo speakers.',
    camPos: [0.0, 1.24, 1.24],
    lookAt: [0.0, 1.20, 0.0],
    robotYaw: 0.0,
    headYaw: 0.0,
    headPitch: 0.0,
    armR: 0.0,
    armL: 0.0,
  },
  {
    id: 'core',
    label: 'Yanshee Core & Torso',
    angleTag: 'Dynamic 3/4 Sweep',
    summary: 'Pearl-white aluminum chassis with glowing blue core medallion and 17 smart digital servos.',
    camPos: [-1.18, 0.52, 3.25],
    lookAt: [0.18, 0.28, 0.0],
    robotYaw: 0.46,
    headYaw: -0.16,
    headPitch: 0.02,
    armR: 0.0,
    armL: 0.0,
  },
  {
    id: 'profile',
    label: 'Precision Side Profile',
    angleTag: '90° Orthographic Profile',
    summary: 'Balanced center-of-gravity humanoid frame built for smooth bipedal kinematics.',
    camPos: [0.0, 0.08, 4.95],
    lookAt: [0.0, 0.05, 0.0],
    robotYaw: Math.PI * 0.5,
    headYaw: 0.0,
    headPitch: 0.0,
    armR: 0.0,
    armL: 0.0,
  },
  {
    id: 'orbit',
    label: 'Dynamic Low-Angle Orbit',
    angleTag: 'Gallery Orbit View',
    summary: 'Open Raspberry Pi compute bay and modular bus wiring ready for hands-on Python & ROS labs.',
    camPos: [1.25, 0.12, 5.45],
    lookAt: [0.0, 0.98, 0.0],
    robotYaw: -0.52,
    headYaw: 0.14,
    headPitch: 0.0,
    armR: 0.0,
    armL: 0.0,
  },
  {
    id: 'showcase',
    label: 'Yanshee Humanoid',
    angleTag: 'Full Studio View',
    summary: 'Train on real hardware in EIRA cohorts, earn CompTIA & PRC credentials, and compete nationwide.',
    camPos: [0.0, 0.08, 5.15],
    lookAt: [0.0, -0.32, 0.0],
    robotYaw: 0.22,
    headYaw: 0.0,
    headPitch: 0.0,
    armR: 0.0,
    armL: 0.0,
  },
];

const MANIFESTO_WORDS =
  'A real robotics academy, not a slide deck: from Yanshee humanoids to autonomous sumobots, every learner builds, programs, and certifies on live hardware across the Philippines.'.split(
    ' ',
  );

const YANSHEE_SPECS = [
  { label: 'Degrees of Freedom', value: '17 Smart Digital Servos' },
  { label: 'Onboard Compute', value: 'Raspberry Pi + STM32 Co-Processor' },
  { label: 'Programming Stack', value: 'Python, C/C++, ROS & Blockly' },
  { label: 'Sensors & Vision', value: 'HD Camera, 9-Axis IMU, Mic Array' },
  { label: 'Accreditation', value: 'CompTIA Authorized · PRC ECE-2022-014' },
  { label: 'Partner Network', value: '61 Philippine Schools · 56,000+ Learners' },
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

function createGlowEyeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 58);
    grad.addColorStop(0, 'rgba(224, 242, 254, 1)');
    grad.addColorStop(0.28, 'rgba(56, 189, 248, 0.96)');
    grad.addColorStop(0.55, 'rgba(37, 99, 235, 0.55)');
    grad.addColorStop(1, 'rgba(37, 99, 235, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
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
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 118);
    grad.addColorStop(0, 'rgba(10, 10, 14, 0.36)');
    grad.addColorStop(0.45, 'rgba(10, 10, 14, 0.14)');
    grad.addColorStop(1, 'rgba(10, 10, 14, 0)');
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
  const manualAngleRef = useRef<number | null>(null);
  const dragOrbitRef = useRef({ dragging: false, lastX: 0, yawOffset: 0, targetYawOffset: 0 });

  const [scrollP, setScrollP] = useState(0);
  const [modelReady, setModelReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [showcaseAngleIdx, setShowcaseAngleIdx] = useState(4);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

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

  // Scroll progress tracking (0..1 across 540vh runway — zero scroll locking)
  useEffect(() => {
    let rafId = 0;
    const sync = () => {
      rafId = 0;
      const track = trackRef.current;
      if (!track) return;
      const maxScroll = Math.max(1, track.offsetHeight - window.innerHeight);
      const p = clamp(window.scrollY / maxScroll, 0, 1);
      scrollPRef.current = p;
      // Release manual angle override if user scrolls back up out of the finale
      if (p < 0.82 && manualAngleRef.current !== null) {
        manualAngleRef.current = null;
      }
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

  const handleStepShowcaseAngle = (delta: number) => {
    setShowcaseAngleIdx((prev) => {
      const next = (prev + delta + CAMERA_ANGLES.length) % CAMERA_ANGLES.length;
      manualAngleRef.current = next;
      dragOrbitRef.current.targetYawOffset = 0;
      return next;
    });
  };

  // Three.js WebGL Stage: Yanshee GLB + smooth multi-angle scroll choreography
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let disposed = false;
    let rafId = 0;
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(initW, initH, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(32, initW / initH, 0.05, 30);
    camera.position.set(...CAMERA_ANGLES[0].camPos);
    camera.lookAt(...CAMERA_ANGLES[0].lookAt);

    // Bright, crisp 360-degree studio lighting so pearl-white Yanshee never looks dark grey/black
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.72);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xdbeafe, 1.35);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(2.4, 4.8, 4.6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xf0f7ff, 1.15);
    fillLight.position.set(-4.0, 2.2, 3.2);
    scene.add(fillLight);

    const backFill = new THREE.DirectionalLight(0xf8fafc, 1.05);
    backFill.position.set(0.0, 2.6, -4.4);
    scene.add(backFill);

    const orangeRim = new THREE.DirectionalLight(0xf05a1a, 1.15);
    orangeRim.position.set(-3.0, 2.0, -3.2);
    scene.add(orangeRim);

    const cobaltRim = new THREE.DirectionalLight(0x38bdf8, 1.05);
    cobaltRim.position.set(3.0, 1.2, -3.0);
    scene.add(cobaltRim);

    // Subtle grounded shadow disk (fades in on pure white gallery chapters)
    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), shadowMat);
    shadowPlane.rotation.x = -Math.PI * 0.5;
    shadowPlane.position.set(0, -1.435, 0);
    scene.add(shadowPlane);

    const robotRoot = new THREE.Group();
    scene.add(robotRoot);

    let headNode: THREE.Object3D | null = null;
    let armRNode: THREE.Object3D | null = null;
    let armLNode: THREE.Object3D | null = null;
    const baseHeadRot = new THREE.Euler();
    const baseArmRRot = new THREE.Euler();
    const baseArmLRot = new THREE.Euler();

    const eyeTex = createGlowEyeTexture();
    const eyeMat = new THREE.MeshBasicMaterial({
      map: eyeTex,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const chestEmblemMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2563eb'),
      emissive: new THREE.Color('#3b82f6'),
      emissiveIntensity: 1.75,
      roughness: 0.2,
      metalness: 0.1,
    });

    const loader = new GLTFLoader();
    loader.load(
      `${import.meta.env.BASE_URL}yanshee/yanshee-robot.glb`,
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = size.y > 0.001 ? 2.86 / size.y : 1;
        model.scale.setScalar(scale);

        const scaledBox = new THREE.Box3().setFromObject(model);
        const center = new THREE.Vector3();
        scaledBox.getCenter(center);
        model.position.set(-center.x, -scaledBox.min.y - 1.43, -center.z);

        let visorMesh: THREE.Mesh | null = null;
        let torsoNode: THREE.Object3D | null = null;
        model.traverse((child) => {
          if (child.name === 'Head') {
            headNode = child;
            baseHeadRot.copy(child.rotation);
          } else if (child.name === 'Torso') {
            torsoNode = child;
          } else if (child.name === 'Arm_R') {
            armRNode = child;
            baseArmRRot.copy(child.rotation);
          } else if (child.name === 'Arm_L') {
            armLNode = child;
            baseArmLRot.copy(child.rotation);
          }
          if ((child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            const mat = m.material as THREE.MeshStandardMaterial | undefined;
            if (mat && mat.name === 'Mat_Visor_Glass') {
              visorMesh = m;
              mat.color = new THREE.Color('#090d16');
              mat.roughness = 0.08;
              mat.metalness = 0.15;
            } else if (mat && mat.name === 'Mat_Aluminum_Silver') {
              // Crisp pearl-white Yanshee shell (low metalness so it stays bright white without PMREM)
              mat.color = new THREE.Color('#eef2f7');
              mat.roughness = 0.34;
              mat.metalness = 0.14;
            } else if (mat && mat.name === 'Mat_Ear_Bezel') {
              mat.color = new THREE.Color('#e2e8f0');
              mat.roughness = 0.32;
              mat.metalness = 0.18;
            }
          }
        });

        // Clean torso pin + apply glowing royal-blue chest core medallion!
        if (torsoNode) {
          (torsoNode as THREE.Object3D).traverse((sub) => {
            if ((sub as THREE.Mesh).isMesh) {
              const sm = sub as THREE.Mesh;
              const mat = sm.material as THREE.MeshStandardMaterial | undefined;
              if (mat && mat.name === 'Mat_Aluminum_Silver') {
                stripTorsoGreyPin(sm);
                splitChestMedallionTriangles(sm, mat, chestEmblemMat);
              }
            }
          });
        }

        // Clean protruding elbow side plates on both arms
        for (const armObj of [armRNode, armLNode]) {
          if (!armObj) continue;
          (armObj as THREE.Object3D).traverse((sub) => {
            if ((sub as THREE.Mesh).isMesh) {
              stripArmElbowSidePlate(sub as THREE.Mesh);
            }
          });
        }

        // Attach subtle glowing cyan optical eyes on visor front
        if (visorMesh) {
          const vm = visorMesh as THREE.Mesh;
          vm.geometry.computeBoundingBox();
          const vb = vm.geometry.boundingBox;
          if (vb) {
            const vc = new THREE.Vector3();
            const vs = new THREE.Vector3();
            vb.getCenter(vc);
            vb.getSize(vs);
            const eyeSize = Math.max(vs.y * 0.42, 0.04);
            const eyeGeo = new THREE.PlaneGeometry(eyeSize, eyeSize);
            for (const sx of [-1, 1]) {
              const eye = new THREE.Mesh(eyeGeo, eyeMat);
              eye.position.set(vc.x + sx * vs.x * 0.22, vc.y + vs.y * 0.04, vb.max.z + 0.008);
              vm.add(eye);
            }
          }
        }

        robotRoot.add(model);
        setModelReady(true);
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

    const curCamPos = new THREE.Vector3(...CAMERA_ANGLES[0].camPos);
    const curLookAt = new THREE.Vector3(...CAMERA_ANGLES[0].lookAt);
    let curYaw = CAMERA_ANGLES[0].robotYaw;
    let curHeadYaw = CAMERA_ANGLES[0].headYaw;
    let curHeadPitch = CAMERA_ANGLES[0].headPitch;
    let curArmR = CAMERA_ANGLES[0].armR;
    let curArmL = CAMERA_ANGLES[0].armL;

    const targetCamPos = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lastNow = performance.now();
    let lastRenderAt = 0;

    const renderLoop = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(renderLoop);
      if (document.hidden) return;
      // Throttle to ~30fps max so software WebGL / laptops stay silky and never starve main thread
      if (now - lastRenderAt < 30) return;
      lastRenderAt = now;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const p = scrollPRef.current;
      const manualIdx = manualAngleRef.current;

      let tYaw: number;
      let tHeadYaw: number;
      let tHeadPitch: number;
      let tArmR: number;
      let tArmL: number;

      if (manualIdx !== null && p >= 0.82) {
        const preset = CAMERA_ANGLES[manualIdx] ?? CAMERA_ANGLES[4];
        targetCamPos.set(...preset.camPos);
        targetLookAt.set(...preset.lookAt);
        tYaw = preset.robotYaw;
        tHeadYaw = preset.headYaw;
        tHeadPitch = preset.headPitch;
        tArmR = preset.armR;
        tArmL = preset.armL;
      } else {
        // Map scroll progress 0..1 smoothly across the 5 cinematic camera angles
        const scaled = p * (CAMERA_ANGLES.length - 1);
        const i0 = Math.min(CAMERA_ANGLES.length - 1, Math.floor(scaled));
        const i1 = Math.min(CAMERA_ANGLES.length - 1, i0 + 1);
        const f = smoothstep(0, 1, scaled - i0);
        const a0 = CAMERA_ANGLES[i0];
        const a1 = CAMERA_ANGLES[i1];

        targetCamPos.set(
          lerp(a0.camPos[0], a1.camPos[0], f),
          lerp(a0.camPos[1], a1.camPos[1], f),
          lerp(a0.camPos[2], a1.camPos[2], f),
        );
        targetLookAt.set(
          lerp(a0.lookAt[0], a1.lookAt[0], f),
          lerp(a0.lookAt[1], a1.lookAt[1], f),
          lerp(a0.lookAt[2], a1.lookAt[2], f),
        );
        tYaw = lerp(a0.robotYaw, a1.robotYaw, f);
        tHeadYaw = lerp(a0.headYaw, a1.headYaw, f);
        tHeadPitch = lerp(a0.headPitch, a1.headPitch, f);
        tArmR = lerp(a0.armR, a1.armR, f);
        tArmL = lerp(a0.armL, a1.armL, f);
      }

      // Portrait / narrow mobile camera compensation so Yanshee stays generously framed
      if (camera.aspect < 0.85) {
        const portraitFactor = clamp((0.85 - camera.aspect) / 0.4, 0, 1);
        targetCamPos.x *= 0.25;
        targetLookAt.x *= 0.25;
        targetCamPos.z += portraitFactor * 1.45;
      }

      // Push robot slightly lower during the white manifesto chapter (p = 0.50..0.76) so text has clean air above
      const manifestoPush =
        smoothstep(0.46, 0.56, p) * (1 - smoothstep(0.74, 0.84, p));
      targetLookAt.y += manifestoPush * 0.42;

      const damp = reducedMotion ? 1 : 1 - Math.exp(-dt * 7.2);
      curCamPos.lerp(targetCamPos, damp);
      curLookAt.lerp(targetLookAt, damp);
      curYaw = lerp(curYaw, tYaw, damp);
      curHeadYaw = lerp(curHeadYaw, tHeadYaw, damp);
      curHeadPitch = lerp(curHeadPitch, tHeadPitch, damp);
      curArmR = lerp(curArmR, tArmR, damp);
      curArmL = lerp(curArmL, tArmL, damp);

      // Interactive horizontal drag-to-orbit
      dragOrbitRef.current.yawOffset = lerp(
        dragOrbitRef.current.yawOffset,
        dragOrbitRef.current.targetYawOffset,
        damp,
      );

      // Subtle living breath when not reduced motion
      const breath = reducedMotion ? 0 : Math.sin(now * 0.0018) * 0.014;
      robotRoot.position.y = breath;
      robotRoot.rotation.y = curYaw + dragOrbitRef.current.yawOffset;

      if (headNode) {
        headNode.rotation.y = baseHeadRot.y + curHeadYaw;
        headNode.rotation.x = baseHeadRot.x + curHeadPitch;
      }
      // Keep arms cleanly seated in shoulder sockets with subtle natural living sway only
      const armSway = reducedMotion ? 0 : Math.sin(now * 0.0014) * 0.025;
      if (armRNode) {
        armRNode.rotation.x = baseArmRRot.x + armSway;
      }
      if (armLNode) {
        armLNode.rotation.x = baseArmLRot.x - armSway;
      }

      // Adapt lighting smoothly from dark dramatic rim (p < 0.36) to bright gallery studio (p > 0.48)
      const lightPhase = smoothstep(0.32, 0.48, p);
      ambientLight.intensity = lerp(0.62, 0.92, lightPhase);
      hemiLight.intensity = lerp(1.15, 1.55, lightPhase);
      keyLight.intensity = lerp(1.75, 2.05, lightPhase);
      fillLight.intensity = lerp(1.0, 1.3, lightPhase);
      orangeRim.intensity = lerp(1.25, 0.35, lightPhase);
      cobaltRim.intensity = lerp(1.15, 0.35, lightPhase);
      shadowMat.opacity = lerp(0.0, 0.85, lightPhase);

      camera.position.copy(curCamPos);
      camera.lookAt(curLookAt);
      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(renderLoop);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onWindowResize);
      shadowTex.dispose();
      shadowMat.dispose();
      eyeTex.dispose();
      eyeMat.dispose();
      chestEmblemMat.dispose();
      renderer.dispose();
    };
  }, []);

  // Derive smooth Avelon Drive scroll choreography phases from scrollP (0..1)
  const heroOverlayOpacity = 1 - smoothstep(0.03, 0.16, scrollP);
  const heroOverlayBlur = smoothstep(0.03, 0.16, scrollP) * 8;

  // Dark-to-White morph: pure black hero (0..0.24) -> rounded dark studio frame morphing into pure white gallery (0.24..0.46)
  const lightCanvasProgress = smoothstep(0.24, 0.36, scrollP);
  const isLightTheme = scrollP >= 0.31;

  // Stage frame shrink/expand (Avelon Drive signature card-morph between dark hero and white gallery!)
  const morphIn = smoothstep(0.22, 0.34, scrollP);
  const morphOut = smoothstep(0.38, 0.50, scrollP);
  const cardMorph = morphIn * (1 - morphOut);
  const stageScale = 1 - cardMorph * (isMobile ? 0.08 : 0.16);
  const stageRadius = Math.round(cardMorph * 24);
  const darkStageOpacity = 1 - smoothstep(0.38, 0.48, scrollP);

  // Mid-page centered manifesto blur-to-sharp reveal (0.48..0.76)
  const manifestoIn = smoothstep(0.46, 0.53, scrollP);
  const manifestoOut = 1 - smoothstep(0.74, 0.82, scrollP);
  const manifestoOpacity = manifestoIn * manifestoOut;
  const manifestoWordProgress = clamp((scrollP - 0.50) / 0.22, 0, 1);

  // Bottom Avelon bento showcase bar (0.82..1.0)
  const bentoReveal = smoothstep(0.81, 0.91, scrollP);
  const activePreset =
    manualAngleRef.current !== null && scrollP >= 0.82
      ? CAMERA_ANGLES[showcaseAngleIdx]
      : CAMERA_ANGLES[Math.min(CAMERA_ANGLES.length - 1, Math.round(scrollP * (CAMERA_ANGLES.length - 1)))];

  // Active top nav section
  const activeNav =
    scrollP < 0.28
      ? 'overview'
      : scrollP < 0.5
        ? 'profile'
        : scrollP < 0.8
          ? 'philosophy'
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
        backgroundColor: lightCanvasProgress > 0.5 ? '#FFFFFF' : '#000000',
        transition: 'background-color 320ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className="relative h-[540vh] w-full overflow-x-clip font-sans antialiased"
    >
      {/* Top Minimal Avelon-Style Fixed Navigation Bar (always legible over dark or white) */}
      <header
        style={{
          color: isLightTheme ? '#0A0A0A' : '#FFFFFF',
          backgroundColor: isLightTheme ? 'rgba(255, 255, 255, 0.88)' : 'rgba(0, 0, 0, 0.65)',
          borderColor: isLightTheme ? 'rgba(10, 10, 10, 0.08)' : 'rgba(255, 255, 255, 0.08)',
        }}
        className="fixed inset-x-0 top-0 z-40 h-16 border-b backdrop-blur-md transition-colors duration-300 sm:h-[72px]"
      >
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between px-5 sm:px-8 lg:px-10">
          {/* Left: Clean EIRA Brand Lockup */}
          <button
            type="button"
            onClick={() => jumpToProgress(0)}
            className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-left transition-opacity hover:opacity-80"
            aria-label="EIRA Academy top"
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

          {/* Center: Minimal 4-Link Chapter Navigation (active bright, inactive dimmed) */}
          <nav
            aria-label="Story chapters"
            className="hidden items-center gap-7 text-[13px] font-medium md:flex"
          >
            {(
              [
                { id: 'overview', label: 'Overview', p: 0.0 },
                { id: 'profile', label: 'Profile', p: 0.42 },
                { id: 'philosophy', label: 'Philosophy', p: 0.65 },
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

          {/* Right: High-Contrast Solid Action CTA */}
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

      {/* Sticky 100svh Full-Viewport Stage */}
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden">
        {/* White Gallery Ground Layer (reveals smoothly behind morphing dark card) */}
        <div
          aria-hidden="true"
          style={{ opacity: lightCanvasProgress }}
          className="pointer-events-none absolute inset-0 bg-[#FFFFFF]"
        />

        {/* Morphing Studio Frame holding the 3D Yanshee Canvas */}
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
          {/* Subtle studio radial floor spotlight in dark chapters */}
          <div
            aria-hidden="true"
            style={{
              opacity: darkStageOpacity * 0.85,
              background:
                'radial-gradient(48% 42% at 52% 54%, rgba(56, 189, 248, 0.14) 0%, rgba(240, 90, 26, 0.08) 42%, rgba(0, 0, 0, 0) 74%)',
            }}
            className="pointer-events-none absolute inset-0"
          />

          {/* Three.js Yanshee 3D Mount */}
          <div ref={canvasHostRef} className="relative z-10 h-full w-full" />

          {!modelReady && !webglFailed && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <span
                style={{ color: isLightTheme ? '#71717A' : '#A1A1AA' }}
                className="text-xs font-medium tracking-wide"
              >
                Loading Yanshee 3D…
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

        {/* ACT I: Hero Editorial Overlays (Pure Avelon Drive Spatial Rhythm) */}
        {heroOverlayOpacity > 0.01 && (
          <div
            style={{
              opacity: heroOverlayOpacity,
              filter: heroOverlayBlur > 0.2 ? `blur(${heroOverlayBlur.toFixed(1)}px)` : 'none',
            }}
            className="pointer-events-none absolute inset-0 z-20 mx-auto flex max-w-[1360px] flex-col justify-between px-5 pb-8 pt-24 sm:px-8 sm:pb-10 sm:pt-28 lg:px-10"
          >
            {/* Mid-Left Location Pill & Tight 3-Line Copy */}
            <div className="my-auto max-w-[300px] sm:max-w-[340px]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md">
                <MapPin className="h-3.5 w-3.5 text-[#F05A1A]" strokeWidth={2} />
                <span>Makati, Philippines</span>
              </span>
              <p className="mt-4 text-sm leading-[1.45] text-white/85 sm:text-[15px]">
                Real robotics, built by hand.
                <br />
                No slide decks, no theory-only courses — just working hardware.
              </p>
            </div>

            {/* Bottom Row: Left "Scroll ↓" + Right Two-Tone Stacked Display Title */}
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

        {/* ACT II: Minimal Angle Indicator Pill during Side-Profile Morph (0.28..0.46) */}
        {cardMorph > 0.12 && (
          <div
            style={{ opacity: cardMorph }}
            className="pointer-events-none absolute bottom-8 left-1/2 z-20 -translate-x-1/2 sm:bottom-10"
          >
            <div className="rounded-full bg-[#0A0A0A]/85 px-4 py-2 text-xs font-medium text-white backdrop-blur-md">
              {activePreset.angleTag} · Drag to orbit
            </div>
          </div>
        )}

        {/* ACT III: Centered Scroll-Driven Word-by-Word Blur-to-Sharp Manifesto in Pure Upper White Space */}
        {manifestoOpacity > 0.01 && (
          <div
            style={{ opacity: manifestoOpacity }}
            className="pointer-events-none absolute inset-x-0 top-[92px] z-20 mx-auto max-w-2xl px-6 text-center sm:top-[104px]"
          >
            <p className="font-display text-[clamp(1.2rem,2.35vw,2.05rem)] font-medium leading-[1.24] tracking-[-0.025em] text-[#0A0A0A]">
              {MANIFESTO_WORDS.map((word, idx) => {
                const wordStart = (idx / MANIFESTO_WORDS.length) * 0.85;
                const wordT = clamp((manifestoWordProgress - wordStart) / 0.16, 0, 1);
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

        {/* ACT IV: Avelon Drive Bottom 5-Module Bento Showcase Bar (0.81..1.0) */}
        {bentoReveal > 0.01 && (
          <div
            style={{
              opacity: bentoReveal,
              transform: `translate3d(0, ${((1 - bentoReveal) * 32).toFixed(1)}px, 0)`,
            }}
            className="pointer-events-none absolute inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[1360px] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-6 lg:px-10"
          >
            <div className="pointer-events-auto grid grid-cols-1 gap-2.5 md:grid-cols-[56px_minmax(0,1fr)_auto_auto_56px] md:items-stretch">
              {/* Prev Angle Card (Desktop) */}
              <button
                type="button"
                aria-label="Previous camera angle"
                onClick={() => handleStepShowcaseAngle(-1)}
                className="hidden cursor-pointer items-center justify-center rounded-2xl bg-[#F4F4F5] text-[#0A0A0A] transition-colors hover:bg-[#E4E4E7] active:scale-[0.98] md:flex"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.75} />
              </button>

              {/* Main Model Dossier Card */}
              <div className="flex flex-col justify-between gap-3 rounded-2xl bg-[#F4F4F5] p-4 sm:flex-row sm:items-end sm:p-5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-xl font-medium tracking-[-0.025em] text-[#0A0A0A] sm:text-2xl">
                      {activePreset.label}
                    </h2>
                    <span className="rounded-full bg-[#E4E4E7] px-2.5 py-0.5 text-[11px] font-medium text-[#3F3F46]">
                      {activePreset.angleTag}
                    </span>
                  </div>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#52525B] sm:text-[13px]">
                    {activePreset.summary}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {/* Mobile angle steppers */}
                  <button
                    type="button"
                    aria-label="Previous camera angle"
                    onClick={() => handleStepShowcaseAngle(-1)}
                    className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl bg-[#E4E4E7] text-[#0A0A0A] md:hidden"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next camera angle"
                    onClick={() => handleStepShowcaseAngle(1)}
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

              {/* Location & Reach Card */}
              <div className="hidden flex-col items-center justify-center gap-2 rounded-2xl bg-[#F4F4F5] px-5 py-4 md:flex">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E4E4E7] px-3 py-1 text-xs font-medium text-[#0A0A0A]">
                  <MapPin className="h-3 w-3 text-[#F05A1A]" />
                  <span>Philippines</span>
                </span>
                <span className="rounded-full bg-[#E4E4E7] px-3 py-1 text-xs font-medium text-[#52525B]">
                  61+ Schools
                </span>
              </div>

              {/* Enter EIRA Primary Action Card */}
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

              {/* Next Angle Card (Desktop) */}
              <button
                type="button"
                aria-label="Next camera angle"
                onClick={() => handleStepShowcaseAngle(1)}
                className="hidden cursor-pointer items-center justify-center rounded-2xl bg-[#F4F4F5] text-[#0A0A0A] transition-colors hover:bg-[#E4E4E7] active:scale-[0.98] md:flex"
              >
                <ChevronRight className="h-5 w-5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Clean Specifications Sheet Modal */}
      {specsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Yanshee humanoid specifications"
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
                  Yanshee Humanoid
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
              {YANSHEE_SPECS.map((row) => (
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
