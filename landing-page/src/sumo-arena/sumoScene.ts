import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadCachedGlbScene } from '../shared/sharedDracoLoader';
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
import type { BroadcastCameraOverride } from '../shared/cinematics';

export interface SumoSceneController {
  updateFrame(state: SumoMatchState, dt: number): void;
  setCameraMode(mode: SumoCameraMode): void;
  setFlippedOverhead(flipped: boolean): void;
  setBotColors(p1Hex: string, p2Hex: string, p1ArmHex?: string, p2ArmHex?: string): void;
  setCinematicOverride(override: BroadcastCameraOverride | null): void;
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

function createSpotlightConeTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  grad.addColorStop(0.10, 'rgba(255,255,255,0.88)');
  grad.addColorStop(0.36, 'rgba(255,255,255,0.44)');
  grad.addColorStop(0.72, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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

  // Subtle dark architectural octagonal Dojo stadium pillars, upper truss ring, perimeter LED floor rings & 4 volumetric spotlights
  const PILLAR_COUNT = 8;
  const PILLAR_RING_R = 4.65;
  const pillarGeo = new THREE.BoxGeometry(0.30, 3.85, 0.24);
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x0b1324,
    roughness: 0.44,
    metalness: 0.68,
  });
  const pillarsInstanced = new THREE.InstancedMesh(pillarGeo, pillarMat, PILLAR_COUNT);
  pillarsInstanced.frustumCulled = false;

  const pillarTrimGeo = new THREE.BoxGeometry(0.036, 3.15, 0.036);
  const pillarTrimMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pillarTrimsInstanced = new THREE.InstancedMesh(pillarTrimGeo, pillarTrimMat, PILLAR_COUNT);
  pillarTrimsInstanced.frustumCulled = false;

  const pillarDummy = new THREE.Object3D();
  const dojoOrangeCol = new THREE.Color(0xf05a1a);
  const dojoCyanCol = new THREE.Color(0x0ea5e9);
  const dojoGoldCol = new THREE.Color(0xf59e0b);
  for (let i = 0; i < PILLAR_COUNT; i++) {
    const ang = (i + 0.5) * ((Math.PI * 2) / PILLAR_COUNT);
    const px = Math.cos(ang) * PILLAR_RING_R;
    const pz = Math.sin(ang) * PILLAR_RING_R;
    pillarDummy.position.set(px, 1.54, pz);
    pillarDummy.rotation.set(0, -ang + Math.PI / 2, 0);
    pillarDummy.scale.set(1, 1, 1);
    pillarDummy.updateMatrix();
    pillarsInstanced.setMatrixAt(i, pillarDummy.matrix);

    const tx = Math.cos(ang) * (PILLAR_RING_R - 0.145);
    const tz = Math.sin(ang) * (PILLAR_RING_R - 0.145);
    pillarDummy.position.set(tx, 1.48, tz);
    pillarDummy.updateMatrix();
    pillarTrimsInstanced.setMatrixAt(i, pillarDummy.matrix);
    pillarTrimsInstanced.setColorAt(i, px < 0 ? dojoOrangeCol : dojoCyanCol);
  }
  pillarsInstanced.instanceMatrix.needsUpdate = true;
  pillarTrimsInstanced.instanceMatrix.needsUpdate = true;
  if (pillarTrimsInstanced.instanceColor) pillarTrimsInstanced.instanceColor.needsUpdate = true;
  scene.add(pillarsInstanced);
  scene.add(pillarTrimsInstanced);

  const upperGantryGeo = new THREE.TorusGeometry(PILLAR_RING_R, 0.07, 6, PILLAR_COUNT);
  upperGantryGeo.rotateX(Math.PI / 2);
  upperGantryGeo.rotateY(Math.PI / PILLAR_COUNT);
  const upperGantryMat = new THREE.MeshStandardMaterial({
    color: 0x0e172a,
    roughness: 0.36,
    metalness: 0.75,
  });
  const upperGantry = new THREE.Mesh(upperGantryGeo, upperGantryMat);
  upperGantry.position.y = 3.38;
  scene.add(upperGantry);

  // Perimeter LED Energy Floor Ring + subtle outer octagonal circuit accent
  const energyFloorRingGeo = new THREE.RingGeometry(DOHYO_RADIUS + 0.36, DOHYO_RADIUS + 0.46, 72);
  const energyFloorRingMat = new THREE.MeshBasicMaterial({
    color: 0xf05a1a,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const energyFloorRing = new THREE.Mesh(energyFloorRingGeo, energyFloorRingMat);
  energyFloorRing.rotation.x = -Math.PI / 2;
  energyFloorRing.position.y = -0.352;
  scene.add(energyFloorRing);

  const outerCircuitRingGeo = new THREE.RingGeometry(3.48, 3.55, PILLAR_COUNT);
  outerCircuitRingGeo.rotateX(-Math.PI / 2);
  outerCircuitRingGeo.rotateY(Math.PI / PILLAR_COUNT);
  const outerCircuitRingMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outerCircuitRing = new THREE.Mesh(outerCircuitRingGeo, outerCircuitRingMat);
  outerCircuitRing.position.y = -0.354;
  scene.add(outerCircuitRing);

  // 4 Soft Volumetric Overhead Spotlights (AdditiveBlending, depthWrite: false, 2 shared materials)
  const spotlightTex = createSpotlightConeTexture();
  const spotlightConeGeo = new THREE.ConeGeometry(1.08, 5.4, 24, 1, true);
  spotlightConeGeo.translate(0, -2.7, 0);
  spotlightConeGeo.rotateX(-Math.PI / 2);

  const spotOrangeMat = new THREE.MeshBasicMaterial({
    color: 0xf05a1a,
    map: spotlightTex,
    transparent: true,
    opacity: 0.068,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const spotCyanMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    map: spotlightTex,
    transparent: true,
    opacity: 0.068,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const spotlightSpecs: Array<{
    pos: [number, number, number];
    aim: [number, number, number];
    mat: THREE.MeshBasicMaterial;
  }> = [
    { pos: [-2.55, 3.3, 2.05], aim: [-0.36, -0.25, 0], mat: spotOrangeMat },
    { pos: [-2.55, 3.3, -2.05], aim: [-0.36, -0.25, 0], mat: spotOrangeMat },
    { pos: [2.55, 3.3, 2.05], aim: [0.36, -0.25, 0], mat: spotCyanMat },
    { pos: [2.55, 3.3, -2.05], aim: [0.36, -0.25, 0], mat: spotCyanMat },
  ];
  for (const spec of spotlightSpecs) {
    const cone = new THREE.Mesh(spotlightConeGeo, spec.mat);
    cone.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    cone.lookAt(spec.aim[0], spec.aim[1], spec.aim[2]);
    scene.add(cone);
  }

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

  // Full pure-black Dohyo veil for 1v1-local blind positioning on a shared screen
  const fullBlackoutMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    side: THREE.DoubleSide,
  });
  const fullBlackoutGeo = new THREE.CircleGeometry(DOHYO_RADIUS + 0.35, 64);
  const fullBlackoutVeil = new THREE.Mesh(fullBlackoutGeo, fullBlackoutMat);
  fullBlackoutVeil.rotation.x = -Math.PI / 2;
  fullBlackoutVeil.position.set(0, 0.024, 0);
  fullBlackoutVeil.visible = false;
  scene.add(fullBlackoutVeil);

  // Crisp floating robot nameplate sprite (dynamically reflects bot.name: P1 · YOU / P1 / P2 / CPU / Player Name)
  const makeNameplate = (initialLabel: string, accent: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    let currentLabel = '';
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const setLabel = (nextLabel: string) => {
      const clean = (nextLabel || initialLabel).slice(0, 12);
      if (clean === currentLabel) return;
      currentLabel = clean;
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
      ctx.fillText(clean, 140, 33);
      tex.needsUpdate = true;
    };
    setLabel(initialLabel);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.56, 0.14, 1);
    sprite.position.set(0, 0.04, 0.31);
    sprite.renderOrder = 20;
    return { sprite, tex, mat, setLabel };
  };

  // Crisp emerald "✓ READY" floating badge rendered right on top of each ready SumoBot
  const makeReadyBadge = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 220, 64);
    ctx.fillStyle = 'rgba(6, 78, 59, 0.94)';
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(14, 12, 192, 40, 20);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ecfdf5';
    ctx.font = '800 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✓ READY', 110, 33);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.46, 0.135, 1);
    sprite.visible = false;
    sprite.renderOrder = 25;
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

    const readyBadge = makeReadyBadge();
    scene.add(readyBadge.sprite);

    scene.add(root);
    return { root, modelWrap, idRing, ringMat, boostLight, plate, readyBadge, wheels: [] as WheelHandle[] };
  };

  const p1Rig = makeBotRig('#F05A1A', 'P1 · YOU');
  const p2Rig = makeBotRig('#0EA5E9', 'CPU');

  // Directional red-amber danger arc on the threatened sector of the Tawara rim
  const dangerArcGroup = new THREE.Group();
  dangerArcGroup.position.y = 0.009;
  const dangerArcGeo = new THREE.RingGeometry(
    TAWARA_INNER_RADIUS - 0.015,
    DOHYO_RADIUS + 0.025,
    24,
    1,
    -Math.PI / 2 - 0.45,
    0.90,
  );
  const dangerArcMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const dangerArcMesh = new THREE.Mesh(dangerArcGeo, dangerArcMat);
  dangerArcMesh.rotation.x = -Math.PI / 2;
  dangerArcGroup.add(dangerArcMesh);
  dangerArcGroup.visible = false;
  scene.add(dangerArcGroup);

  // Pooled 32-instance flat rubber skid mark ring buffer on the Dohyo (y = 0.004)
  const SKID_COUNT = 32;
  const skidGeo = new THREE.PlaneGeometry(0.06, 0.14);
  skidGeo.rotateX(-Math.PI / 2);
  const skidMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const skidInstanced = new THREE.InstancedMesh(skidGeo, skidMat, SKID_COUNT);
  skidInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  skidInstanced.frustumCulled = false;
  scene.add(skidInstanced);

  const skidDummy = new THREE.Object3D();
  const skidDarkColor = new THREE.Color(0x05070b);
  const skidFadeColor = new THREE.Color(0x141820);
  const skidTmpColor = new THREE.Color();
  const skids: Array<{
    x: number;
    z: number;
    yaw: number;
    age: number;
    maxAge: number;
    active: boolean;
  }> = [];
  let skidCursor = 0;
  let p1SkidCooldown = 0;
  let p2SkidCooldown = 0;
  for (let i = 0; i < SKID_COUNT; i++) {
    skids.push({ x: 0, z: 0, yaw: 0, age: 99, maxAge: 3.5, active: false });
    skidDummy.position.set(0, -10, 0);
    skidDummy.scale.set(0, 0, 0);
    skidDummy.updateMatrix();
    skidInstanced.setMatrixAt(i, skidDummy.matrix);
    skidInstanced.setColorAt(i, skidDarkColor);
  }
  skidInstanced.instanceMatrix.needsUpdate = true;
  if (skidInstanced.instanceColor) skidInstanced.instanceColor.needsUpdate = true;

  const clearAllSkids = () => {
    skidDummy.position.set(0, -10, 0);
    skidDummy.scale.set(0, 0, 0);
    skidDummy.updateMatrix();
    for (let i = 0; i < SKID_COUNT; i++) {
      skids[i].active = false;
      skids[i].age = 99;
      skidInstanced.setMatrixAt(i, skidDummy.matrix);
    }
    skidInstanced.instanceMatrix.needsUpdate = true;
  };

  const spawnSkidPair = (bot: SumoBotState) => {
    const fx = Math.sin(bot.yaw);
    const fz = Math.cos(bot.yaw);
    const rx = fz;
    const rz = -fx;
    for (const side of [-1, 1] as const) {
      const slot = skids[skidCursor];
      skidCursor = (skidCursor + 1) % SKID_COUNT;
      slot.x = bot.x + rx * side * 0.11 - fx * 0.04;
      slot.z = bot.z + rz * side * 0.11 - fz * 0.04;
      slot.yaw = bot.yaw;
      slot.age = 0;
      slot.maxAge = 3.2;
      slot.active = true;
    }
  };

  // Pooled steel-clash shockwave & instanced sparks (1 draw call for all 48 sparks)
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

  // Realistic Metal-Welding Spark Pool (48 incandescent streaks in 1 InstancedMesh + white-hot welding arc flash)
  const weldFlashLight = new THREE.PointLight(0xfff3c4, 0, 2.8);
  weldFlashLight.position.set(0, 0.16, 0);
  scene.add(weldFlashLight);

  const SPARK_COUNT = 48;
  const sparkGeo = new THREE.BoxGeometry(0.007, 0.007, 0.13);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkInstanced = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
  sparkInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkInstanced.frustumCulled = false;
  scene.add(sparkInstanced);

  const weldHotColor = new THREE.Color(0xfffce8);
  const weldGoldColor = new THREE.Color(0xfde047);
  const weldOrangeColor = new THREE.Color(0xf97316);
  const weldEmberColor = new THREE.Color(0xb91c1c);
  const sparkTmpColor = new THREE.Color();
  const sparkDummy = new THREE.Object3D();
  const sparkLookTarget = new THREE.Vector3();

  const sparks: Array<{
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
    active: boolean;
  }> = [];
  for (let i = 0; i < SPARK_COUNT; i++) {
    sparks.push({
      x: 0,
      y: 0.1,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 1,
      maxLife: 0.5,
      active: false,
    });
    sparkDummy.position.set(0, -10, 0);
    sparkDummy.scale.set(0, 0, 0);
    sparkDummy.updateMatrix();
    sparkInstanced.setMatrixAt(i, sparkDummy.matrix);
    sparkInstanced.setColorAt(i, weldHotColor);
  }
  sparkInstanced.instanceMatrix.needsUpdate = true;
  if (sparkInstanced.instanceColor) sparkInstanced.instanceColor.needsUpdate = true;

  const spawnWeldingBurst = (
    cx: number,
    cz: number,
    intensity: number,
    type: 'bump' | 'scoop' | 'brace' | 'clash' | 'clinch' = 'clash',
  ) => {
    const activeCount =
      type === 'clash'
        ? SPARK_COUNT
        : type === 'brace'
          ? 28
          : type === 'scoop'
            ? 20
            : type === 'clinch'
              ? 14
              : 12;
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      if (i >= activeCount) {
        sp.active = false;
        sp.life = sp.maxLife;
        continue;
      }
      const ang = Math.random() * Math.PI * 2;
      const speed = (1.4 + Math.random() * 3.2) * (0.65 + intensity * 0.5);
      const lift = (type === 'clash' || type === 'brace' ? 1.2 : 0.7) + Math.random() * 2.4;
      sp.x = cx + (Math.random() - 0.5) * 0.04;
      sp.y = 0.09 + Math.random() * 0.05;
      sp.z = cz + (Math.random() - 0.5) * 0.04;
      sp.vx = Math.cos(ang) * speed;
      sp.vy = lift;
      sp.vz = Math.sin(ang) * speed;
      sp.life = 0;
      sp.maxLife = (type === 'clash' ? 0.28 : 0.18) + Math.random() * 0.36;
      sp.active = true;
    }
  };

  // Load real E-Mega Sumo V1 GLB via shared singleton DRACO cache (zero WASM OOM)
  let disposed = false;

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

  void loadCachedGlbScene(`${base}robots/e-mega-sumo-v1.glb`).then(
    (clonedScene) => {
      if (disposed) return;
      mountGlbIntoRig(clonedScene, p1Rig, curP1Hex, curP1ArmHex);
      mountGlbIntoRig(clonedScene, p2Rig, curP2Hex, curP2ArmHex);
    },
    () => {
      // Fallback procedural sumo bot stays visible
    },
  );

  const curCamPos = new THREE.Vector3(0, 3.05, 2.85);
  const curLookAt = new THREE.Vector3(0, 0, 0);
  const targetCamPos = new THREE.Vector3();
  const targetLookAt = new THREE.Vector3();
  const normalCamPos = new THREE.Vector3();
  const normalLookAt = new THREE.Vector3();
  const energyMixCol = new THREE.Color();
  let cinematicOverride: BroadcastCameraOverride | null = null;
  let prevCinematicMode: BroadcastCameraOverride['mode'] | null = null;
  let lastCollisionTime = -1;
  let collisionAge = 99;
  let collisionX = 0;
  let collisionZ = 0;
  let collisionIntensity = 0;
  let lastRoundSeen = -1;
  let elapsedVisualSec = 0;

  const anchorGoldColor = new THREE.Color(0xf59e0b);
  const overheatRedColor = new THREE.Color(0xef4444);
  const dangerAmberColor = new THREE.Color(0xf59e0b);
  const dangerRedColor = new THREE.Color(0xef4444);
  const p1BaseCol = new THREE.Color(curP1Hex);
  const p2BaseCol = new THREE.Color(curP2Hex);

  const syncBotRig = (
    bot: SumoBotState,
    rig: ReturnType<typeof makeBotRig>,
    baseColor: THREE.Color,
  ) => {
    const scoopedAlpha = Math.min(1, (bot.scoopedTimer ?? 0) / 0.2);
    const anchorSquat = bot.anchorActive && !bot.ringOut ? -0.018 : 0;
    const scoopLiftY = scoopedAlpha > 0 && !bot.ringOut ? 0.035 * scoopedAlpha : 0;
    // In Three.js right-handed coords (+Z forward), negative X pitch lifts the +Z nose UP (+0.22 rad nose-up)
    const scoopPitch = scoopedAlpha > 0 && !bot.ringOut ? -0.22 * scoopedAlpha : 0;

    rig.root.position.set(bot.x, bot.fallY + scoopLiftY + anchorSquat, bot.z);
    rig.root.rotation.order = 'YXZ';
    rig.root.rotation.set(bot.fallPitch + scoopPitch, bot.yaw, bot.fallRoll);
    rig.idRing.visible = !bot.ringOut;
    rig.idRing.position.y = 0.008 - scoopLiftY - anchorSquat;

    // Diegetic on-bot capacitor ring: reflects boostEnergy, amber-gold on Anchor-Lock, pulses red while recharging to 15%
    const overheated = Boolean(bot.boostLockedOut) || (bot.overheatTimer ?? 0) > 0;
    if (overheated) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsedVisualSec * 18);
      rig.ringMat.color.copy(overheatRedColor);
      rig.ringMat.opacity = 0.42 + pulse * 0.55;
      rig.idRing.scale.setScalar(0.95 + pulse * 0.12);
    } else if (bot.anchorActive) {
      rig.ringMat.color.copy(anchorGoldColor);
      rig.ringMat.opacity = 0.94;
      rig.idRing.scale.setScalar(1.12);
    } else {
      const e = Math.max(0, Math.min(1, bot.boostEnergy));
      rig.ringMat.color.copy(baseColor);
      rig.ringMat.opacity = 0.30 + e * 0.62;
      rig.idRing.scale.setScalar(0.84 + e * 0.20);
    }

    rig.plate.setLabel(bot.name);
    rig.plate.sprite.position.set(
      bot.x,
      Math.max(0.03, bot.fallY + 0.03),
      bot.z + (flippedOverhead ? -0.34 : 0.34),
    );
    rig.plate.sprite.visible = !bot.ringOut && rig.root.visible;
    rig.boostLight.intensity = bot.boostActive ? 2.4 : bot.anchorActive ? 1.4 : 0;
    rig.boostLight.color.copy(bot.anchorActive ? anchorGoldColor : baseColor);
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
      p1BaseCol.set(p1Hex);
      p2BaseCol.set(p2Hex);
      if (p1ArmHex) curP1ArmHex = p1ArmHex;
      if (p2ArmHex) curP2ArmHex = p2ArmHex;
      applyRigColor(p1Rig, curP1Hex, curP1ArmHex);
      applyRigColor(p2Rig, curP2Hex, curP2ArmHex);
    },

    setCinematicOverride(override: BroadcastCameraOverride | null) {
      cinematicOverride = override;
    },

    updateFrame(state: SumoMatchState, dt: number) {
      if (disposed) return;
      const stepDt = Math.min(0.05, Math.max(dt, 0));
      elapsedVisualSec += stepDt;
      const p1 = state.bots[0];
      const p2 = state.bots[1];

      // Wipe pooled skid marks cleanly on round reset
      if (
        state.roundNumber !== lastRoundSeen ||
        state.phase === 'POSITIONING' ||
        state.phase === 'READY'
      ) {
        if (state.roundNumber !== lastRoundSeen) {
          lastRoundSeen = state.roundNumber;
          clearAllSkids();
        } else if (state.phase === 'POSITIONING' || state.phase === 'READY') {
          clearAllSkids();
        }
      }

      // Center divider line & hidden opponent veil during POSITIONING phase (supports Home, Away, and full 'both' blackout)
      const isPositioning = state.phase === 'POSITIONING';
      const veilSide: 'left' | 'right' | 'both' | null = isPositioning
        ? state.hideOpponentSide !== undefined
          ? state.hideOpponentSide
          : state.playMode === '1vcpu'
            ? 'right'
            : state.playMode === '1v1-local'
              ? 'both'
              : null
        : null;
      const hideBoth = veilSide === 'both';
      const hideOpponent = hideBoth || veilSide === 'right' || Boolean(p2.hidden);
      const hideP1 = hideBoth || veilSide === 'left' || Boolean(p1.hidden);
      p1Rig.root.visible = !hideP1;
      p2Rig.root.visible = !hideOpponent;
      centerDividerLine.visible = !hideBoth && (isPositioning || state.phase === 'READY');
      opponentVeil.visible = veilSide === 'right';
      leftOpponentVeil.visible = veilSide === 'left';
      fullBlackoutVeil.visible = hideBoth;

      syncBotRig(p1, p1Rig, p1BaseCol);
      syncBotRig(p2, p2Rig, p2BaseCol);
      p1Rig.plate.sprite.visible = !hideP1 && !p1.ringOut;
      p2Rig.plate.sprite.visible = !hideOpponent && !p2.ringOut;

      const showReadyBadges = state.phase === 'POSITIONING' || state.phase === 'READY';
      p1Rig.readyBadge.sprite.position.set(p1.x, Math.max(0.36, p1.fallY + 0.36), p1.z);
      p1Rig.readyBadge.sprite.visible = showReadyBadges && Boolean(state.p1Ready) && !hideP1 && !p1.ringOut;
      p2Rig.readyBadge.sprite.position.set(p2.x, Math.max(0.36, p2.fallY + 0.36), p2.z);
      p2Rig.readyBadge.sprite.visible = showReadyBadges && Boolean(state.p2Ready) && !hideOpponent && !p2.ringOut;

      // Edge-danger perimeter ring glow + directional red-amber danger arc on threatened Tawara sector
      const maxDanger = Math.max(p1.edgeDanger, p2.edgeDanger);
      trimMat.emissiveIntensity = 0.75 + maxDanger * 1.35;

      const threatenedBot =
        !p1.ringOut && p1.edgeDanger >= p2.edgeDanger
          ? p1
          : !p2.ringOut
            ? p2
            : null;
      if (threatenedBot && threatenedBot.edgeDanger > 0.18 && state.phase === 'PLAYING') {
        dangerArcGroup.visible = true;
        // Align arc center with the bot's radial angle around the Dohyo
        dangerArcGroup.rotation.y = Math.atan2(threatenedBot.x, threatenedBot.z);
        const dangerT = Math.max(0, Math.min(1, (threatenedBot.edgeDanger - 0.18) / 0.82));
        dangerArcMat.color.copy(dangerAmberColor).lerp(dangerRedColor, dangerT);
        const clingPulse =
          (threatenedBot.edgeClingTimer ?? 0) > 0
            ? 0.25 * Math.sin(elapsedVisualSec * 26)
            : 0;
        dangerArcMat.opacity = Math.max(0, Math.min(0.95, 0.22 + dangerT * 0.65 + clingPulse));
      } else {
        dangerArcGroup.visible = false;
      }

      // Pooled flat rubber skid marks on Dohyo during hard lateral slip, Snap-Pivot, or Anchor drag
      if (state.phase === 'PLAYING' && stepDt > 0) {
        p1SkidCooldown = Math.max(0, p1SkidCooldown - stepDt);
        p2SkidCooldown = Math.max(0, p2SkidCooldown - stepDt);
        const checkBotSkid = (bot: SumoBotState, cd: number): number => {
          if (bot.ringOut || cd > 0) return cd;
          if (Math.hypot(bot.x, bot.z) > DOHYO_RADIUS - 0.05) return cd;
          const fx = Math.sin(bot.yaw);
          const fz = Math.cos(bot.yaw);
          const latSpeed = Math.abs(bot.vx * fz - bot.vz * fx);
          const speed = Math.hypot(bot.vx, bot.vz);
          const slipping =
            latSpeed > 0.65 ||
            (bot.snapPivotTimer ?? 0) > 0 ||
            (bot.anchorActive && speed > 0.22) ||
            (bot.boostActive && speed > 1.75);
          if (slipping) {
            spawnSkidPair(bot);
            return 0.055;
          }
          return cd;
        };
        p1SkidCooldown = checkBotSkid(p1, p1SkidCooldown);
        p2SkidCooldown = checkBotSkid(p2, p2SkidCooldown);

        let skidDirty = false;
        for (let i = 0; i < SKID_COUNT; i++) {
          const sk = skids[i];
          if (!sk.active) continue;
          sk.age += stepDt;
          skidDirty = true;
          if (sk.age >= sk.maxAge) {
            sk.active = false;
            skidDummy.position.set(0, -10, 0);
            skidDummy.scale.set(0, 0, 0);
            skidDummy.updateMatrix();
            skidInstanced.setMatrixAt(i, skidDummy.matrix);
          } else {
            const p = sk.age / sk.maxAge;
            const scaleFade = 1 - p * 0.35;
            skidDummy.position.set(sk.x, 0.004, sk.z);
            skidDummy.rotation.set(0, sk.yaw, 0);
            skidDummy.scale.set(scaleFade, 1, scaleFade);
            skidDummy.updateMatrix();
            skidInstanced.setMatrixAt(i, skidDummy.matrix);
            skidTmpColor.copy(skidDarkColor).lerp(skidFadeColor, p);
            skidInstanced.setColorAt(i, skidTmpColor);
          }
        }
        if (skidDirty) {
          skidInstanced.instanceMatrix.needsUpdate = true;
          if (skidInstanced.instanceColor) skidInstanced.instanceColor.needsUpdate = true;
        }
      }

      // Track latest welding-spark collision burst (1 draw call via InstancedMesh)
      if (state.lastCollision && state.lastCollision.time !== lastCollisionTime) {
        lastCollisionTime = state.lastCollision.time;
        collisionAge = 0;
        collisionX = state.lastCollision.x;
        collisionZ = state.lastCollision.z;
        collisionIntensity = state.lastCollision.intensity;
        spawnWeldingBurst(
          collisionX,
          collisionZ,
          collisionIntensity,
          state.lastCollision.type ?? 'clash',
        );
      }

      if (collisionAge < 0.78) {
        const sparkDt = Math.min(0.05, Math.max(dt, 0.001));
        collisionAge += sparkDt;

        // Brief incandescent welding arc flash + expanding heat ring
        if (collisionAge < 0.18) {
          const ft = collisionAge / 0.18;
          weldFlashLight.position.set(collisionX, 0.16, collisionZ);
          weldFlashLight.intensity = (1 - ft) * (5.0 + collisionIntensity * 5.0);
          clashRing.visible = true;
          clashRing.position.set(collisionX, 0.12, collisionZ);
          clashRing.scale.setScalar(0.35 + ft * (1.2 + collisionIntensity * 0.8));
          clashRingMat.opacity = (1 - ft) * 0.85;
        } else {
          weldFlashLight.intensity = 0;
          clashRing.visible = false;
        }

        // Simulate realistic ballistic welding sparks with Dohyo floor bounces & blackbody cooling
        for (let i = 0; i < SPARK_COUNT; i++) {
          const sp = sparks[i];
          if (!sp.active) {
            sparkDummy.position.set(0, -10, 0);
            sparkDummy.scale.set(0, 0, 0);
            sparkDummy.updateMatrix();
            sparkInstanced.setMatrixAt(i, sparkDummy.matrix);
            continue;
          }
          sp.life += sparkDt;
          if (sp.life >= sp.maxLife) {
            sp.active = false;
            sparkDummy.position.set(0, -10, 0);
            sparkDummy.scale.set(0, 0, 0);
            sparkDummy.updateMatrix();
            sparkInstanced.setMatrixAt(i, sparkDummy.matrix);
            continue;
          }
          sp.vy -= 9.8 * sparkDt;
          sp.vx *= Math.exp(-sparkDt * 1.4);
          sp.vz *= Math.exp(-sparkDt * 1.4);
          sp.x += sp.vx * sparkDt;
          sp.y += sp.vy * sparkDt;
          sp.z += sp.vz * sparkDt;

          // Bounce off the Dohyo surface with micro-scatter
          if (sp.y <= 0.015) {
            sp.y = 0.015;
            sp.vy = Math.abs(sp.vy) * 0.42;
            sp.vx *= 0.76;
            sp.vz *= 0.76;
          }

          const p = sp.life / sp.maxLife;
          const spd = Math.hypot(sp.vx, sp.vy, sp.vz);
          const fadeScale = Math.max(0.05, 1 - p * p);
          sparkDummy.position.set(sp.x, sp.y, sp.z);
          sparkLookTarget.set(sp.x + sp.vx, sp.y + sp.vy, sp.z + sp.vz);
          sparkDummy.lookAt(sparkLookTarget);
          sparkDummy.scale.set(
            fadeScale,
            fadeScale,
            Math.max(0.28, Math.min(1.65, spd * 0.42)) * fadeScale,
          );
          sparkDummy.updateMatrix();
          sparkInstanced.setMatrixAt(i, sparkDummy.matrix);

          // Incandescent cooling: white-hot -> yellow -> molten orange -> ember red
          if (p < 0.22) {
            sparkTmpColor.copy(weldHotColor).lerp(weldGoldColor, p / 0.22);
          } else if (p < 0.58) {
            sparkTmpColor.copy(weldGoldColor).lerp(weldOrangeColor, (p - 0.22) / 0.36);
          } else {
            sparkTmpColor.copy(weldOrangeColor).lerp(weldEmberColor, (p - 0.58) / 0.42);
          }
          sparkInstanced.setColorAt(i, sparkTmpColor);
        }
        sparkInstanced.instanceMatrix.needsUpdate = true;
        if (sparkInstanced.instanceColor) sparkInstanced.instanceColor.needsUpdate = true;
      } else {
        weldFlashLight.intensity = 0;
        clashRing.visible = false;
        let anyActive = false;
        for (let i = 0; i < SPARK_COUNT; i++) {
          if (sparks[i].active) {
            sparks[i].active = false;
            sparkDummy.position.set(0, -10, 0);
            sparkDummy.scale.set(0, 0, 0);
            sparkDummy.updateMatrix();
            sparkInstanced.setMatrixAt(i, sparkDummy.matrix);
            anyActive = true;
          }
        }
        if (anyActive) sparkInstanced.instanceMatrix.needsUpdate = true;
      }

      // Dynamic Dojo Stadium Spotlights + Perimeter LED Energy Ring pulse (Intro / Clash / Ring-Out)
      const clashPulse =
        collisionAge < 0.55 ? (1 - collisionAge / 0.55) * (0.45 + collisionIntensity * 0.55) : 0;
      const cinMode = cinematicOverride?.mode ?? null;
      const isIntroCin = cinMode === 'ots_home' || cinMode === 'ots_away' || cinMode === 'zoom_out_in';
      const isWinCin =
        cinMode === 'winner_closeup' ||
        state.phase === 'ROUND_OVER' ||
        state.phase === 'MATCH_OVER';
      const winSideForGlow: 'p1' | 'p2' | null =
        cinematicOverride?.winnerSide === 'home'
          ? 'p1'
          : cinematicOverride?.winnerSide === 'away'
            ? 'p2'
            : state.matchWinner ?? (state.lastRoundWinner === 'p1' || state.lastRoundWinner === 'p2' ? state.lastRoundWinner : null);
      const breathe = 0.5 + 0.5 * Math.sin(elapsedVisualSec * 3.2);
      const fastPulse = 0.5 + 0.5 * Math.sin(elapsedVisualSec * 9.5);

      let orangeSpotOp = 0.062 + breathe * 0.016 + clashPulse * 0.11;
      let cyanSpotOp = 0.062 + (1 - breathe) * 0.016 + clashPulse * 0.11;
      if (cinMode === 'ots_home') {
        orangeSpotOp = 0.145 + fastPulse * 0.035;
        cyanSpotOp = 0.045;
      } else if (cinMode === 'ots_away') {
        orangeSpotOp = 0.045;
        cyanSpotOp = 0.145 + fastPulse * 0.035;
      } else if (cinMode === 'zoom_out_in') {
        orangeSpotOp = 0.115 + fastPulse * 0.04;
        cyanSpotOp = 0.115 + fastPulse * 0.04;
      } else if (isWinCin && winSideForGlow) {
        orangeSpotOp = winSideForGlow === 'p1' ? 0.14 + fastPulse * 0.05 : 0.032;
        cyanSpotOp = winSideForGlow === 'p2' ? 0.14 + fastPulse * 0.05 : 0.032;
      }
      spotOrangeMat.opacity = Math.min(0.24, orangeSpotOp);
      spotCyanMat.opacity = Math.min(0.24, cyanSpotOp);

      if (clashPulse > 0.05) {
        energyMixCol.copy(dojoGoldCol).lerp(dojoOrangeCol, 0.35);
        energyFloorRingMat.color.copy(energyMixCol);
        energyFloorRingMat.opacity = Math.min(0.72, 0.30 + clashPulse * 0.42);
      } else if (isWinCin && winSideForGlow) {
        energyFloorRingMat.color.copy(winSideForGlow === 'p1' ? dojoOrangeCol : dojoCyanCol);
        energyFloorRingMat.opacity = 0.36 + fastPulse * 0.26;
      } else if (isIntroCin) {
        energyFloorRingMat.color.copy(cinMode === 'ots_away' ? dojoCyanCol : dojoOrangeCol);
        energyFloorRingMat.opacity = 0.32 + fastPulse * 0.18;
      } else {
        energyMixCol.copy(dojoOrangeCol).lerp(dojoCyanCol, 0.5 + 0.5 * Math.sin(elapsedVisualSec * 1.1));
        energyFloorRingMat.color.copy(energyMixCol);
        energyFloorRingMat.opacity = 0.18 + maxDanger * 0.24 + breathe * 0.05;
      }
      outerCircuitRingMat.opacity = 0.11 + clashPulse * 0.22 + (isIntroCin || isWinCin ? 0.09 : 0);
      pillarTrimMat.opacity = 0.36 + clashPulse * 0.42 + (isIntroCin || isWinCin ? 0.16 : breathe * 0.08);

      // Smooth camera tracking — EXACT Soccer POV naming & angles + Tekken Broadcast Cinematics:
      // 'overhead' = angled 3/4 stadium overhead (Soccer default), 'top' = straight top-down, 'chase' = behind P1
      const midX = hideBoth ? 0 : hideOpponent ? p1.x * 0.45 : hideP1 ? p2.x * 0.45 : (p1.x + p2.x) * 0.5;
      const midZ = hideBoth ? 0 : hideOpponent ? p1.z * 0.45 : hideP1 ? p2.z * 0.45 : (p1.z + p2.z) * 0.5;
      const aspect = camera.aspect || 1.6;
      const portraitZoom = aspect < 1 ? 1.38 : 1.0;
      const flipSign = flippedOverhead ? -1 : 1;

      if (cameraMode === 'top') {
        normalCamPos.set(0, 4.65 * portraitZoom, 0.01 * flipSign);
        normalLookAt.set(0, 0, 0);
      } else if (cameraMode === 'chase') {
        const bx = p1.x - Math.sin(p1.yaw) * 1.35;
        const bz = p1.z - Math.cos(p1.yaw) * 1.35;
        normalCamPos.set(bx, 0.95, bz);
        normalLookAt.set(
          p1.x + Math.sin(p1.yaw) * 0.65,
          0.1,
          p1.z + Math.cos(p1.yaw) * 0.65,
        );
      } else {
        // Default Overhead — slightly lowered 3/4 overhead angle for clear 3D robot wedge depth + full Dohyo view
        normalCamPos.set(midX * 0.14, 3.05 * portraitZoom, 2.85 * portraitZoom * flipSign);
        normalLookAt.set(midX * 0.10, -0.03, midZ * 0.10);
      }

      const baseFov = 44;
      const heavyImpactActive =
        (state.hitstopTimer ?? 0) > 0 || (collisionAge < 0.16 && collisionIntensity >= 0.72);
      const anyTurbo = p1.boostActive || p2.boostActive;
      let targetFov = heavyImpactActive
        ? baseFov - 2.0
        : anyTurbo
          ? baseFov + 2.5
          : baseFov;

      let snapCamera = false;
      let camLerpRate = 7.5;

      if (cinematicOverride) {
        const p = Math.max(0, Math.min(1, cinematicOverride.progress));
        const easeOut = 1 - Math.pow(1 - p, 3);
        const dx = p2.x - p1.x;
        const dz = p2.z - p1.z;
        const sep = Math.hypot(dx, dz);
        const dirX = sep > 0.05 ? dx / sep : 1;
        const dirZ = sep > 0.05 ? dz / sep : 0;
        // Audience-side perpendicular (+Z side when P1 is left, P2 is right) preserves 180-degree screen continuity
        const perpX = -dirZ * flipSign;
        const perpZ = dirX * flipSign;

        if (cinematicOverride.mode === 'ots_home') {
          const back = (1.36 - 0.34 * easeOut) * (aspect < 1 ? 1.18 : 1.0);
          const camY = 0.92 - 0.44 * easeOut;
          const side = 0.42 - 0.08 * easeOut;
          targetCamPos.set(
            p1.x - dirX * back + perpX * side,
            camY,
            p1.z - dirZ * back + perpZ * side,
          );
          const lookDist = Math.min(Math.max(sep * 0.72, 0.55), 1.12);
          targetLookAt.set(
            p1.x + dirX * lookDist,
            0.14 - 0.03 * easeOut,
            p1.z + dirZ * lookDist,
          );
          targetFov = 48 - 4 * easeOut;
          snapCamera = prevCinematicMode !== 'ots_home';
          camLerpRate = 12;
        } else if (cinematicOverride.mode === 'ots_away') {
          const back = (1.36 - 0.34 * easeOut) * (aspect < 1 ? 1.18 : 1.0);
          const camY = 0.92 - 0.44 * easeOut;
          const side = 0.42 - 0.08 * easeOut;
          targetCamPos.set(
            p2.x + dirX * back + perpX * side,
            camY,
            p2.z + dirZ * back + perpZ * side,
          );
          const lookDist = Math.min(Math.max(sep * 0.72, 0.55), 1.12);
          targetLookAt.set(
            p2.x - dirX * lookDist,
            0.14 - 0.03 * easeOut,
            p2.z - dirZ * lookDist,
          );
          targetFov = 48 - 4 * easeOut;
          snapCamera = prevCinematicMode !== 'ots_away';
          camLerpRate = 12;
        } else if (cinematicOverride.mode === 'zoom_out_in') {
          if (p < 0.62) {
            const u = p / 0.62;
            const s = u * u * (3 - 2 * u);
            const wideX = normalCamPos.x * 1.14;
            const wideY = normalCamPos.y * 1.16;
            const wideZ = normalCamPos.z * 1.16;
            const startX = midX * 0.25;
            const startY = 2.05 * portraitZoom;
            const startZ = 2.15 * portraitZoom * flipSign;
            targetCamPos.set(
              startX + (wideX - startX) * s,
              startY + (wideY - startY) * s,
              startZ + (wideZ - startZ) * s,
            );
            targetLookAt.copy(normalLookAt);
            targetFov = 45 + 3.5 * s;
          } else {
            const u = (p - 0.62) / 0.38;
            const punch = 1 - Math.pow(1 - u, 3);
            const scale = 1.16 - 0.16 * punch;
            targetCamPos.set(
              normalCamPos.x * scale,
              normalCamPos.y * scale,
              normalCamPos.z * scale,
            );
            targetLookAt.copy(normalLookAt);
            targetFov = 48.5 - 4.5 * punch;
          }
          camLerpRate = 11.5;
        } else if (cinematicOverride.mode === 'winner_closeup') {
          const winBot =
            cinematicOverride.winnerSide === 'home'
              ? p1
              : cinematicOverride.winnerSide === 'away'
                ? p2
                : state.matchWinner === 'p2' || state.lastRoundWinner === 'p2'
                  ? p2
                  : p1;
          const hx =
            typeof cinematicOverride.focusX === 'number'
              ? cinematicOverride.focusX
              : Math.max(-DOHYO_RADIUS * 0.92, Math.min(DOHYO_RADIUS * 0.92, winBot.x));
          const hz =
            typeof cinematicOverride.focusZ === 'number'
              ? cinematicOverride.focusZ
              : Math.max(-DOHYO_RADIUS * 0.92, Math.min(DOHYO_RADIUS * 0.92, winBot.z));
          const orbitAng = winBot.yaw + 0.55 - easeOut * 0.85;
          const radius = (1.24 - 0.30 * easeOut) * (aspect < 1 ? 1.16 : 1.0);
          const camY = 0.72 - 0.28 * easeOut;
          targetCamPos.set(
            hx + Math.sin(orbitAng) * radius,
            camY,
            hz + Math.cos(orbitAng) * radius,
          );
          targetLookAt.set(hx, Math.max(0.08, winBot.fallY + 0.13), hz);
          targetFov = 44 - 5 * easeOut;
          snapCamera = prevCinematicMode !== 'winner_closeup';
          camLerpRate = 9.5;
        } else if (cinematicOverride.mode === 'highlight_track') {
          const d1 = Math.hypot(p1.x, p1.z);
          const d2 = Math.hypot(p2.x, p2.z);
          const focusBot = d1 >= d2 ? p1 : p2;
          const fx =
            typeof cinematicOverride.focusX === 'number'
              ? cinematicOverride.focusX
              : focusBot.x * 0.62 + midX * 0.38;
          const fz =
            typeof cinematicOverride.focusZ === 'number'
              ? cinematicOverride.focusZ
              : focusBot.z * 0.62 + midZ * 0.38;
          const sweepX = Math.sin(p * Math.PI * 0.7) * 0.42;
          targetCamPos.set(
            fx * 0.65 + sweepX,
            1.88 * portraitZoom,
            fz * 0.55 + 1.82 * portraitZoom * flipSign,
          );
          targetLookAt.set(fx * 0.85, Math.max(-0.18, focusBot.fallY * 0.5 + 0.06), fz * 0.85);
          targetFov = 41 - 2 * p;
          snapCamera = prevCinematicMode !== 'highlight_track';
          camLerpRate = 10.5;
        } else {
          targetCamPos.copy(normalCamPos);
          targetLookAt.copy(normalLookAt);
        }
        prevCinematicMode = cinematicOverride.mode;
      } else {
        targetCamPos.copy(normalCamPos);
        targetLookAt.copy(normalLookAt);
        prevCinematicMode = null;
      }

      const fovDamp = stepDt > 0 ? 1 - Math.exp(-stepDt * 8.5) : 1;
      const nextFov = snapCamera ? targetFov : camera.fov + (targetFov - camera.fov) * fovDamp;
      if (Math.abs(nextFov - camera.fov) > 0.01) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }

      const damp = snapCamera || dt <= 0 ? 1 : 1 - Math.exp(-dt * camLerpRate);
      curCamPos.lerp(targetCamPos, damp);
      curLookAt.lerp(targetLookAt, damp);

      const suppressReplayShake =
        cinematicOverride?.mode === 'highlight_track' ||
        cinematicOverride?.mode === 'winner_closeup';
      const sx =
        !suppressReplayShake && state.shakeIntensity > 0.002
          ? (Math.random() - 0.5) * state.shakeIntensity
          : 0;
      const sy =
        !suppressReplayShake && state.shakeIntensity > 0.002
          ? (Math.random() - 0.5) * state.shakeIntensity * 0.7
          : 0;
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
      // Shared DRACOLoader singleton stays alive across arena mounts
      dohyoTex.dispose();
      envTex.dispose();
      arenaFloor.geometry.dispose();
      (arenaFloor.material as THREE.Material).dispose();
      pillarGeo.dispose();
      pillarMat.dispose();
      pillarTrimGeo.dispose();
      pillarTrimMat.dispose();
      upperGantryGeo.dispose();
      upperGantryMat.dispose();
      energyFloorRingGeo.dispose();
      energyFloorRingMat.dispose();
      outerCircuitRingGeo.dispose();
      outerCircuitRingMat.dispose();
      spotlightConeGeo.dispose();
      spotOrangeMat.dispose();
      spotCyanMat.dispose();
      spotlightTex.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      skidGeo.dispose();
      skidMat.dispose();
      dangerArcGeo.dispose();
      dangerArcMat.dispose();
      fullBlackoutGeo.dispose();
      fullBlackoutMat.dispose();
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
          hideOpponentSide?: 'left' | 'right' | 'both' | null;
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
    setCinematicOverride(override: BroadcastCameraOverride | null) {
      sumoScene.setCinematicOverride(override);
    },
    resize() {
      sumoScene.resize();
    },
    dispose() {
      sumoScene.dispose();
    },
  };
}
