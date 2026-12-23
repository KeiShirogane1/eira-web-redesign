import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  DOHYO_RADIUS,
  SHIKIRI_OFFSET_X,
  TAWARA_INNER_RADIUS,
  type SumoBotState,
  type SumoCameraMode,
  type SumoMatchState,
} from './types';
import { createInitialSumoMatch, syncMatchStateToSumoView } from './sumoPhysics';
import {
  resolveRobotHex,
  type CameraMode,
  type MatchState,
} from '../soccer-arena/types';
import type { SoccerArenaSceneController } from '../soccer-arena/scene';

export interface SumoSceneController {
  updateFrame(state: SumoMatchState, dt: number): void;
  setCameraMode(mode: SumoCameraMode): void;
  setFlippedOverhead(flipped: boolean): void;
  setBotColors(p1Hex: string, p2Hex: string, p1ArmHex?: string, p2ArmHex?: string): void;
  resize(): void;
  dispose(): void;
}

interface WheelHandle {
  obj: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
}

function createDohyoTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.495;
  const innerR = outerR * (TAWARA_INNER_RADIUS / DOHYO_RADIUS);

  // Crisp white outer Tawara ring
  ctx.fillStyle = '#e8edf3';
  ctx.fillRect(0, 0, size, size);

  // Matte-black scuffed competition Dohyo surface
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(cx, cy, innerR * 0.08, cx, cy, innerR);
  grad.addColorStop(0, '#191d24');
  grad.addColorStop(0.7, '#11151b');
  grad.addColorStop(1, '#0b0e13');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, innerR - 2, 0, Math.PI * 2);
  ctx.clip();
  let seed = 0x918273;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 38;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle = `rgba(255,255,255,${(0.012 + rand() * 0.025).toFixed(3)})`;
    ctx.lineWidth = 1 + rand() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Subtle center seam line
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - innerR, cy);
  ctx.lineTo(cx + innerR, cy);
  ctx.stroke();

  // Official parallel Shikiri starting lines
  const shikiriPx = (SHIKIRI_OFFSET_X / DOHYO_RADIUS) * outerR;
  const lineHalfH = size * 0.078;
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.88)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(cx - shikiriPx, cy - lineHalfH);
  ctx.lineTo(cx - shikiriPx, cy + lineHalfH);
  ctx.moveTo(cx + shikiriPx, cy - lineHalfH);
  ctx.lineTo(cx + shikiriPx, cy + lineHalfH);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildFallbackSumoBot(accentHex: string): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.11, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.42, metalness: 0.25 }),
  );
  body.name = 'Sumo_Chassis_Mesh';
  body.position.y = 0.085;
  g.add(body);

  const plow = new THREE.Mesh(
    new THREE.BoxGeometry(0.30, 0.09, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x222936, roughness: 0.35, metalness: 0.6 }),
  );
  plow.name = 'Sumo_Front_Blade_Mesh';
  plow.position.set(0, 0.055, 0.2);
  plow.rotation.x = 0.35;
  g.add(plow);

  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.02, 0.18),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    }),
  );
  strip.position.y = 0.145;
  g.add(strip);
  return g;
}

export function createSumoArenaScene(
  container: HTMLElement,
  initialCamera: SumoCameraMode = 'overhead',
): SumoSceneController {
  let flippedOverhead = false;
  const width = Math.max(container.clientWidth, 320);
  const height = Math.max(container.clientHeight, 240);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 60);
  camera.position.set(0, 3.05, 2.85);
  camera.lookAt(0, 0, 0);

  // 3-point stadium lighting (zero violet/lavender)
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.95);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.85);
  keyLight.position.set(3.2, 6.2, 3.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 18;
  keyLight.shadow.camera.left = -2.6;
  keyLight.shadow.camera.right = 2.6;
  keyLight.shadow.camera.top = 2.6;
  keyLight.shadow.camera.bottom = -2.6;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimOrange = new THREE.DirectionalLight(0xf05a1a, 0.8);
  rimOrange.position.set(-4.0, 2.6, -2.5);
  scene.add(rimOrange);

  const rimCyan = new THREE.DirectionalLight(0x0ea5e9, 0.8);
  rimCyan.position.set(4.0, 2.6, -2.5);
  scene.add(rimCyan);

  // Pure dark studio arena ground (zero background image — pure focus on the Dohyo & SumoBots)
  const base = import.meta.env.BASE_URL;
  let cameraMode: SumoCameraMode = initialCamera;
  scene.background = new THREE.Color(0x060d19);
  scene.fog = new THREE.FogExp2(0x060d19, 0.055);

  const arenaFloor = new THREE.Mesh(
    new THREE.CircleGeometry(14, 64),
    new THREE.MeshStandardMaterial({ color: 0x070e1c, roughness: 0.88, metalness: 0.12 }),
  );
  arenaFloor.rotation.x = -Math.PI / 2;
  arenaFloor.position.y = -0.36;
  arenaFloor.receiveShadow = true;
  scene.add(arenaFloor);

  // Raised Official Circular Dohyo Platform
  const dohyoTex = createDohyoTexture();
  const dohyoTop = new THREE.Mesh(
    new THREE.CylinderGeometry(DOHYO_RADIUS, DOHYO_RADIUS, 0.14, 72),
    [
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.45 }),
      new THREE.MeshStandardMaterial({ map: dohyoTex, roughness: 0.56, metalness: 0.08 }),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }),
    ],
  );
  dohyoTop.position.y = -0.07;
  dohyoTop.receiveShadow = true;
  scene.add(dohyoTop);

  // Outer industrial stadium collar & perimeter glow ring
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(DOHYO_RADIUS + 0.17, DOHYO_RADIUS + 0.27, 0.22, 72),
    new THREE.MeshStandardMaterial({ color: 0x0b1324, roughness: 0.38, metalness: 0.65 }),
  );
  collar.position.y = -0.25;
  scene.add(collar);

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf05a1a,
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });
  const trimRing = new THREE.Mesh(new THREE.TorusGeometry(DOHYO_RADIUS + 0.03, 0.018, 12, 96), trimMat);
  trimRing.rotation.x = Math.PI / 2;
  trimRing.position.y = -0.02;
  scene.add(trimRing);

  // Center Divider Line (x = 0) & Hidden-Opponent Half-Dohyo Veil during POSITIONING phase
  const centerLineMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.9,
  });
  const centerDividerLine = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.014, TAWARA_INNER_RADIUS * 2),
    centerLineMat,
  );
  centerDividerLine.position.set(0, 0.01, 0);
  centerDividerLine.visible = false;
  scene.add(centerDividerLine);

  // Opaque dark privacy veils covering either right half (x > 0) or left half (x < 0) during blind POSITIONING
  const veilMat = new THREE.MeshBasicMaterial({
    color: 0x060d19,
    transparent: true,
    opacity: 0.96,
    side: THREE.DoubleSide,
  });
  const rightVeilGeo = new THREE.CircleGeometry(TAWARA_INNER_RADIUS + 0.02, 48, -Math.PI / 2, Math.PI);
  const opponentVeil = new THREE.Mesh(rightVeilGeo, veilMat);
  opponentVeil.rotation.x = -Math.PI / 2;
  opponentVeil.position.set(0.012, 0.018, 0);
  opponentVeil.visible = false;
  scene.add(opponentVeil);

  const leftVeilGeo = new THREE.CircleGeometry(TAWARA_INNER_RADIUS + 0.02, 48, Math.PI / 2, Math.PI);
  const leftOpponentVeil = new THREE.Mesh(leftVeilGeo, veilMat);
  leftOpponentVeil.rotation.x = -Math.PI / 2;
  leftOpponentVeil.position.set(-0.012, 0.018, 0);
  leftOpponentVeil.visible = false;
  scene.add(leftOpponentVeil);

  // Crisp floating robot nameplate sprite (matches Soccer's ● P1 · YOU / ● CPU pill)
  const makeNameplate = (label: string, accent: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(6, 13, 25, 0.9)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(14, 12, 228, 40, 20);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(40, 32, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 21px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 140, 33);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.56, 0.14, 1);
    sprite.position.set(0, 0.04, 0.31);
    sprite.renderOrder = 20;
    return { sprite, tex, mat };
  };

  // Robot Rigs (P1 Orange, P2 Sky Blue)
  const makeBotRig = (accent: string, label: string) => {
    const root = new THREE.Group();
    const modelWrap = new THREE.Group();
    modelWrap.add(buildFallbackSumoBot(accent));
    root.add(modelWrap);

    const ringMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    });
    const idRing = new THREE.Mesh(new THREE.RingGeometry(0.21, 0.245, 36), ringMat);
    idRing.rotation.x = -Math.PI / 2;
    idRing.position.y = 0.008;
    root.add(idRing);

    const boostLight = new THREE.PointLight(accent, 0, 1.35);
    boostLight.position.set(0, 0.12, -0.22);
    root.add(boostLight);

    const plate = makeNameplate(label, accent);
    scene.add(plate.sprite);

    scene.add(root);
    return { root, modelWrap, idRing, ringMat, boostLight, plate, wheels: [] as WheelHandle[] };
  };

  const p1Rig = makeBotRig('#F05A1A', 'P1 · YOU');
  const p2Rig = makeBotRig('#0EA5E9', 'CPU');

  // Pooled steel-clash shockwave & sparks
  const clashRingMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const clashRing = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.11, 32), clashRingMat);
  clashRing.rotation.x = -Math.PI / 2;
  clashRing.position.y = 0.12;
  clashRing.visible = false;
  scene.add(clashRing);

  // Realistic Metal-Welding Spark Pool (48 incandescent streaks + white-hot welding arc flash)
  const weldFlashLight = new THREE.PointLight(0xfff3c4, 0, 2.8);
  weldFlashLight.position.set(0, 0.16, 0);
  scene.add(weldFlashLight);

  const sparkGeo = new THREE.BoxGeometry(0.007, 0.007, 0.13);
  const weldHotColor = new THREE.Color(0xfffce8);
  const weldGoldColor = new THREE.Color(0xfde047);
  const weldOrangeColor = new THREE.Color(0xf97316);
  const weldEmberColor = new THREE.Color(0xb91c1c);
  const sparkLookTarget = new THREE.Vector3();

  const sparks: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
  }> = [];
  for (let i = 0; i < 48; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfffce8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    sparks.push({
      mesh,
      mat,
      x: 0,
      y: 0.1,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 1,
      maxLife: 0.5,
    });
  }

  const spawnWeldingBurst = (cx: number, cz: number, intensity: number) => {
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      const ang = Math.random() * Math.PI * 2;
      const speed = (1.6 + Math.random() * 3.4) * (0.75 + intensity * 0.45);
      const lift = 1.2 + Math.random() * 2.8;
      sp.x = cx + (Math.random() - 0.5) * 0.04;
      sp.y = 0.09 + Math.random() * 0.05;
      sp.z = cz + (Math.random() - 0.5) * 0.04;
      sp.vx = Math.cos(ang) * speed;
      sp.vy = lift;
      sp.vz = Math.sin(ang) * speed;
      sp.life = 0;
      sp.maxLife = 0.28 + Math.random() * 0.44;
      sp.mesh.visible = true;
    }
  };

  // Load real E-Mega Sumo V1 GLB
  let disposed = false;
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(`${base}draco/`);
  loader.setDRACOLoader(draco);

  let curP1Hex = '#F05A1A';
  let curP2Hex = '#0EA5E9';
  let curP1ArmHex = '#1E293B';
  let curP2ArmHex = '#1E293B';

  const applyRigColor = (
    rig: ReturnType<typeof makeBotRig>,
    bodyHex: string,
    armHex: string,
  ) => {
    const bodyCol = new THREE.Color(bodyHex);
    const armCol = new THREE.Color(armHex);
    rig.ringMat.color.copy(bodyCol);
    rig.boostLight.color.copy(bodyCol);
    rig.modelWrap.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            const name = (child.name + ' ' + (mat.name || '')).toLowerCase();
            // Separate front blade / plow arm from chassis body so both are independently customizable
            const isBlade =
              name.includes('blade') ||
              name.includes('plow') ||
              name.includes('scoop') ||
              name.includes('wedge') ||
              name.includes('arm');
            if (isBlade) {
              mat.color.copy(armCol);
              mat.needsUpdate = true;
              continue;
            }
            const isChassis =
              name.includes('body') ||
              name.includes('chassis') ||
              name.includes('frame') ||
              name.includes('shell') ||
              name.includes('cover') ||
              name.includes('pla') ||
              name.includes('accent');
            if (isChassis) {
              mat.color.copy(bodyCol);
              mat.needsUpdate = true;
            }
          }
        }
      }
    });
  };

  const mountGlbIntoRig = (
    source: THREE.Group,
    rig: ReturnType<typeof makeBotRig>,
    bodyHex: string,
    armHex: string,
  ) => {
    const clone = source.clone(true);
    const toRemove: THREE.Object3D[] = [];
    clone.traverse((obj) => {
      if (/studio_floor/i.test(obj.name)) toRemove.push(obj);
    });
    toRemove.forEach((o) => o.parent?.remove(o));

    const box = new THREE.Box3().setFromObject(clone);
    const sz = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(sz.x, sz.z, 0.001);
    const scale = 0.44 / maxDim;
    clone.scale.setScalar(scale);

    // Local -Z is nose-forward on e-mega-sumo-v1.glb -> rotate PI so +Z is nose-forward (matches sin(yaw), cos(yaw))
    clone.rotation.y = Math.PI;
    clone.updateMatrixWorld(true);

    const box2 = new THREE.Box3().setFromObject(clone);
    const center = box2.getCenter(new THREE.Vector3());
    clone.position.set(-center.x, -box2.min.y, -center.z);

    const wheels: WheelHandle[] = [];
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        // Deep-clone materials per rig so P1 and P2 NEVER share materials!
        if (Array.isArray(m.material)) {
          m.material = m.material.map((mt) => mt.clone());
        } else if (m.material) {
          m.material = m.material.clone();
        }
      }
      if (/wheel|tire|rim/i.test(obj.name) && obj.children.length === 0) {
        wheels.push({ obj, axis: 'x' });
      }
    });

    rig.modelWrap.clear();
    rig.modelWrap.add(clone);
    rig.wheels = wheels;
    applyRigColor(rig, bodyHex, armHex);
  };

  loader.load(
    `${base}robots/e-mega-sumo-v1.glb`,
    (gltf) => {
      if (disposed) return;
      mountGlbIntoRig(gltf.scene, p1Rig, curP1Hex, curP1ArmHex);
      mountGlbIntoRig(gltf.scene, p2Rig, curP2Hex, curP2ArmHex);
    },
    undefined,
    () => {
      // Fallback procedural sumo bot stays visible
    },
  );

  const curCamPos = new THREE.Vector3(0, 3.05, 2.85);
  const curLookAt = new THREE.Vector3(0, 0, 0);
  const targetCamPos = new THREE.Vector3();
  const targetLookAt = new THREE.Vector3();
  let lastCollisionTime = -1;
  let collisionAge = 99;
  let collisionX = 0;
  let collisionZ = 0;
  let collisionIntensity = 0;

  const syncBotRig = (bot: SumoBotState, rig: ReturnType<typeof makeBotRig>) => {
    rig.root.position.set(bot.x, bot.fallY, bot.z);
    rig.root.rotation.order = 'YXZ';
    rig.root.rotation.set(bot.fallPitch, bot.yaw, bot.fallRoll);
    rig.idRing.visible = !bot.ringOut;
    rig.plate.sprite.position.set(bot.x, Math.max(0.03, bot.fallY + 0.03), bot.z + (flippedOverhead ? -0.34 : 0.34));
    rig.plate.sprite.visible = !bot.ringOut && rig.root.visible;
    rig.boostLight.intensity = bot.boostActive ? 2.4 : 0;
    for (let i = 0; i < rig.wheels.length; i++) {
      rig.wheels[i].obj.rotation[rig.wheels[i].axis] = -bot.wheelDist * 8.5;
    }
  };

  return {
    setCameraMode(mode: SumoCameraMode) {
      cameraMode = mode;
    },

    setFlippedOverhead(flipped: boolean) {
      flippedOverhead = flipped;
    },

    setBotColors(p1Hex: string, p2Hex: string, p1ArmHex?: string, p2ArmHex?: string) {
      curP1Hex = p1Hex;
      curP2Hex = p2Hex;
      if (p1ArmHex) curP1ArmHex = p1ArmHex;
      if (p2ArmHex) curP2ArmHex = p2ArmHex;
      applyRigColor(p1Rig, curP1Hex, curP1ArmHex);
      applyRigColor(p2Rig, curP2Hex, curP2ArmHex);
    },

    updateFrame(state: SumoMatchState, dt: number) {
      if (disposed) return;
      const p1 = state.bots[0];
      const p2 = state.bots[1];

      // Center divider line & hidden opponent veil during POSITIONING phase (supports both Home & Away blind sides!)
      const isPositioning = state.phase === 'POSITIONING';
      const veilSide: 'left' | 'right' | null = isPositioning
        ? state.hideOpponentSide !== undefined
          ? state.hideOpponentSide
          : state.playMode === '1vcpu'
            ? 'right'
            : null
        : null;
      const hideOpponent = veilSide === 'right' || Boolean(p2.hidden);
      const hideP1 = veilSide === 'left' || Boolean(p1.hidden);
      p1Rig.root.visible = !hideP1;
      p2Rig.root.visible = !hideOpponent;
      centerDividerLine.visible = isPositioning || state.phase === 'READY';
      opponentVeil.visible = veilSide === 'right';
      leftOpponentVeil.visible = veilSide === 'left';

      syncBotRig(p1, p1Rig);
      syncBotRig(p2, p2Rig);
      p1Rig.plate.sprite.visible = !hideP1 && !p1.ringOut;
      p2Rig.plate.sprite.visible = !hideOpponent && !p2.ringOut;

      // Edge-danger perimeter ring glow
      const maxDanger = Math.max(p1.edgeDanger, p2.edgeDanger);
      trimMat.emissiveIntensity = 0.75 + maxDanger * 1.35;

      // Track latest welding-spark collision burst
      if (state.lastCollision && state.lastCollision.time !== lastCollisionTime) {
        lastCollisionTime = state.lastCollision.time;
        collisionAge = 0;
        collisionX = state.lastCollision.x;
        collisionZ = state.lastCollision.z;
        collisionIntensity = state.lastCollision.intensity;
        spawnWeldingBurst(collisionX, collisionZ, collisionIntensity);
      }

      if (collisionAge < 0.78) {
        const stepDt = Math.min(0.05, Math.max(dt, 0.001));
        collisionAge += stepDt;

        // Brief incandescent welding arc flash + expanding heat ring
        if (collisionAge < 0.18) {
          const ft = collisionAge / 0.18;
          weldFlashLight.position.set(collisionX, 0.16, collisionZ);
          weldFlashLight.intensity = (1 - ft) * (6.5 + collisionIntensity * 4.5);
          clashRing.visible = true;
          clashRing.position.set(collisionX, 0.12, collisionZ);
          clashRing.scale.setScalar(0.35 + ft * 1.9);
          clashRingMat.opacity = (1 - ft) * 0.85;
        } else {
          weldFlashLight.intensity = 0;
          clashRing.visible = false;
        }

        // Simulate realistic ballistic welding sparks with Dohyo floor bounces & blackbody cooling
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i];
          sp.life += stepDt;
          if (sp.life >= sp.maxLife) {
            sp.mesh.visible = false;
            continue;
          }
          sp.vy -= 9.8 * stepDt;
          sp.vx *= Math.exp(-stepDt * 1.4);
          sp.vz *= Math.exp(-stepDt * 1.4);
          sp.x += sp.vx * stepDt;
          sp.y += sp.vy * stepDt;
          sp.z += sp.vz * stepDt;

          // Bounce off the Dohyo surface with micro-scatter
          if (sp.y <= 0.015) {
            sp.y = 0.015;
            sp.vy = Math.abs(sp.vy) * 0.42;
            sp.vx *= 0.76;
            sp.vz *= 0.76;
          }

          const p = sp.life / sp.maxLife;
          const spd = Math.hypot(sp.vx, sp.vy, sp.vz);
          sp.mesh.visible = true;
          sp.mesh.position.set(sp.x, sp.y, sp.z);
          sparkLookTarget.set(sp.x + sp.vx, sp.y + sp.vy, sp.z + sp.vz);
          sp.mesh.lookAt(sparkLookTarget);
          sp.mesh.scale.set(1, 1, Math.max(0.28, Math.min(1.65, spd * 0.42)));

          // Incandescent cooling: white-hot -> yellow -> molten orange -> ember red
          if (p < 0.22) {
            sp.mat.color.copy(weldHotColor).lerp(weldGoldColor, p / 0.22);
          } else if (p < 0.58) {
            sp.mat.color.copy(weldGoldColor).lerp(weldOrangeColor, (p - 0.22) / 0.36);
          } else {
            sp.mat.color.copy(weldOrangeColor).lerp(weldEmberColor, (p - 0.58) / 0.42);
          }
          sp.mat.opacity = Math.max(0, 1 - p * p);
        }
      } else {
        weldFlashLight.intensity = 0;
        clashRing.visible = false;
        for (let i = 0; i < sparks.length; i++) sparks[i].mesh.visible = false;
      }

      // Smooth camera tracking — EXACT Soccer POV naming & angles:
      // 'overhead' = angled 3/4 stadium overhead (Soccer default), 'top' = straight top-down, 'chase' = behind P1
      const midX = hideOpponent ? p1.x * 0.45 : hideP1 ? p2.x * 0.45 : (p1.x + p2.x) * 0.5;
      const midZ = hideOpponent ? p1.z * 0.45 : hideP1 ? p2.z * 0.45 : (p1.z + p2.z) * 0.5;
      const aspect = camera.aspect || 1.6;
      const portraitZoom = aspect < 1 ? 1.38 : 1.0;
      const flipSign = flippedOverhead ? -1 : 1;

      if (cameraMode === 'top') {
        targetCamPos.set(0, 4.65 * portraitZoom, 0.01 * flipSign);
        targetLookAt.set(0, 0, 0);
      } else if (cameraMode === 'chase') {
        const bx = p1.x - Math.sin(p1.yaw) * 1.35;
        const bz = p1.z - Math.cos(p1.yaw) * 1.35;
        targetCamPos.set(bx, 0.95, bz);
        targetLookAt.set(
          p1.x + Math.sin(p1.yaw) * 0.65,
          0.1,
          p1.z + Math.cos(p1.yaw) * 0.65,
        );
      } else {
        // Default Overhead — slightly lowered 3/4 overhead angle for clear 3D robot wedge depth + full Dohyo view
        targetCamPos.set(midX * 0.14, 3.05 * portraitZoom, 2.85 * portraitZoom * flipSign);
        targetLookAt.set(midX * 0.10, -0.03, midZ * 0.10);
      }

      const damp = dt > 0 ? 1 - Math.exp(-dt * 7.5) : 1;
      curCamPos.lerp(targetCamPos, damp);
      curLookAt.lerp(targetLookAt, damp);

      const sx = state.shakeIntensity > 0.002 ? (Math.random() - 0.5) * state.shakeIntensity : 0;
      const sy =
        state.shakeIntensity > 0.002 ? (Math.random() - 0.5) * state.shakeIntensity * 0.7 : 0;
      camera.position.set(curCamPos.x + sx, curCamPos.y + sy, curCamPos.z);
      camera.lookAt(curLookAt);
      renderer.render(scene, camera);
    },

    resize() {
      if (disposed) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    },

    dispose() {
      disposed = true;
      draco.dispose();
      dohyoTex.dispose();
      envTex.dispose();
      arenaFloor.geometry.dispose();
      (arenaFloor.material as THREE.Material).dispose();
      sparkGeo.dispose();
      sparks.forEach((s) => s.mat.dispose());
      clashRing.geometry.dispose();
      clashRingMat.dispose();
      renderer.dispose();
    },
  };
}

function mapSoccerCamToSumo(mode: CameraMode): SumoCameraMode {
  if (mode === 'chase') return 'chase';
  if (mode === 'top') return 'top';
  return 'overhead';
}

/**
 * Adapter that wraps createSumoArenaScene behind SoccerArenaSceneController
 * so TournamentTeamPortal and SpectatorPage render the 3D Sumo Dohyo identically
 * with zero duplicated Three.js lifecycle code.
 */
export function createSumoArenaSceneCompat(
  container: HTMLElement,
  opts?: {
    cameraMode?: CameraMode;
    flippedOverhead?: boolean;
  },
): SoccerArenaSceneController {
  const sumoScene = createSumoArenaScene(
    container,
    opts?.cameraMode ? mapSoccerCamToSumo(opts.cameraMode) : 'overhead',
  );
  if (opts?.flippedOverhead) {
    sumoScene.setFlippedOverhead(true);
  }
  const viewState = createInitialSumoMatch({
    playMode: '1v1-local',
    difficulty: 'medium',
    targetWins: 2,
  });
  let lastColorSig = '';

  return {
    syncState(state: MatchState, dt: number) {
      const r0 = state.robots[0];
      const r1 = state.robots[1];
      const p1Hex = r0 ? resolveRobotHex(r0.color) : '#F05A1A';
      const p2Hex = r1 ? resolveRobotHex(r1.color) : '#0EA5E9';
      const p1ArmHex = r0?.armColor ? resolveRobotHex(r0.armColor) : '#1E293B';
      const p2ArmHex = r1?.armColor ? resolveRobotHex(r1.armColor) : '#1E293B';
      const sig = `${p1Hex}|${p2Hex}|${p1ArmHex}|${p2ArmHex}`;
      if (sig !== lastColorSig) {
        lastColorSig = sig;
        sumoScene.setBotColors(p1Hex, p2Hex, p1ArmHex, p2ArmHex);
      }
      syncMatchStateToSumoView(
        state as MatchState & {
          sumoPhase?: SumoMatchState['phase'];
          hideOpponentSide?: 'left' | 'right' | null;
          sumoP1Ready?: boolean;
          sumoP2Ready?: boolean;
          sumoRoundNumber?: number;
        },
        viewState,
      );
      sumoScene.updateFrame(viewState, dt);
    },
    setCameraMode(mode: CameraMode) {
      sumoScene.setCameraMode(mapSoccerCamToSumo(mode));
    },
    setFlippedOverhead(flipped: boolean) {
      sumoScene.setFlippedOverhead(flipped);
    },
    setSpectateTarget() {
      // 1v1 Dohyo always frames both SumoBots
    },
    rotateChasePov() {
      // no-op on Dohyo
    },
    resetChasePov() {
      // no-op on Dohyo
    },
    setTheme() {
      // Dohyo uses dark competition lighting
    },
    setArenaBackdrop() {
      // Pure dark Dohyo without backdrop image
    },
    setFocusMode() {
      // no-op
    },
    setGraphicsQuality() {
      // no-op
    },
    resize() {
      sumoScene.resize();
    },
    dispose() {
      sumoScene.dispose();
    },
  };
}
