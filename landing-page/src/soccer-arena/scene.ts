import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ARENA_DIM } from './physics';
import { resolveRobotHex } from './types';
import type { CameraMode, GameMode, MatchState, PlayerSlot, RobotColor, RobotState } from './types';

export interface SoccerArenaSceneOptions {
  darkMode: boolean;
  cameraMode?: CameraMode;
  onModelLoaded?: (loaded: boolean) => void;
}

export interface SoccerArenaSceneController {
  syncState(state: MatchState, dt: number): void;
  setCameraMode(mode: CameraMode): void;
  setSpectateTarget(target: PlayerSlot | 'all'): void;
  rotateChasePov(deltaYaw: number, deltaPitch: number): void;
  resetChasePov(): void;
  setTheme(darkMode: boolean): void;
  resize(): void;
  dispose(): void;
}

interface RobotVisual {
  color: RobotColor;
  armColor: RobotColor;
  labelText: string;
  root: THREE.Group;
  labelSprite: THREE.Sprite;
  readySprite: THREE.Sprite;
  modelSlot: THREE.Group;
  proceduralLeftWheel: THREE.Object3D | null;
  proceduralRightWheel: THREE.Object3D | null;
  hasGlb: boolean;
}

interface GoalVisual {
  group: THREE.Group;
  postMat: THREE.MeshStandardMaterial;
  netMat: THREE.MeshStandardMaterial;
  floorMat: THREE.MeshStandardMaterial;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createRoundedRectShape(halfX: number, halfY: number, radius: number): THREE.Shape {
  const r = Math.min(radius, halfX, halfY);
  const s = new THREE.Shape();
  s.moveTo(-halfX + r, -halfY);
  s.lineTo(halfX - r, -halfY);
  s.absarc(halfX - r, -halfY + r, r, -Math.PI / 2, 0, false);
  s.lineTo(halfX, halfY - r);
  s.absarc(halfX - r, halfY - r, r, 0, Math.PI / 2, false);
  s.lineTo(-halfX + r, halfY);
  s.absarc(-halfX + r, halfY - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-halfX, -halfY + r);
  s.absarc(-halfX + r, -halfY + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/**
 * Build one continuous curved stadium wall half (top half: y >= goalHalfZ, or bottom half: y <= -goalHalfZ)
 * with smooth outer & inner corner arcs and clean goal-post openings.
 */
function createHalfOvalWallShape(
  innerHalfX: number,
  innerHalfY: number,
  innerRadius: number,
  wallThick: number,
  goalHalfY: number,
  isTopHalf: boolean,
): THREE.Shape {
  const sgn = isTopHalf ? 1 : -1;
  const outerHalfX = innerHalfX + wallThick;
  const outerHalfY = innerHalfY + wallThick;
  const outerRadius = innerRadius + wallThick;
  const ix = innerHalfX - innerRadius;
  const iy = innerHalfY - innerRadius;

  const shape = new THREE.Shape();
  if (isTopHalf) {
    // Inner edge from left goal post -> left-top arc -> top straight -> right-top arc -> right goal post
    shape.moveTo(-innerHalfX, goalHalfY);
    shape.lineTo(-innerHalfX, iy);
    shape.absarc(-ix, iy, innerRadius, Math.PI, Math.PI / 2, true);
    shape.lineTo(ix, innerHalfY);
    shape.absarc(ix, iy, innerRadius, Math.PI / 2, 0, true);
    shape.lineTo(innerHalfX, goalHalfY);

    // Step outward at right goal post, then trace outer edge back to left goal post
    shape.lineTo(outerHalfX, goalHalfY);
    shape.lineTo(outerHalfX, iy);
    shape.absarc(ix, iy, outerRadius, 0, Math.PI / 2, false);
    shape.lineTo(-ix, outerHalfY);
    shape.absarc(-ix, iy, outerRadius, Math.PI / 2, Math.PI, false);
    shape.lineTo(-outerHalfX, goalHalfY);
    shape.closePath();
  } else {
    // Mirror for bottom half (y <= -goalHalfY)
    shape.moveTo(-innerHalfX, sgn * goalHalfY);
    shape.lineTo(-innerHalfX, -iy);
    shape.absarc(-ix, -iy, innerRadius, Math.PI, Math.PI * 1.5, false);
    shape.lineTo(ix, -innerHalfY);
    shape.absarc(ix, -iy, innerRadius, Math.PI * 1.5, Math.PI * 2, false);
    shape.lineTo(innerHalfX, sgn * goalHalfY);

    shape.lineTo(outerHalfX, sgn * goalHalfY);
    shape.lineTo(outerHalfX, -iy);
    shape.absarc(ix, -iy, outerRadius, Math.PI * 2, Math.PI * 1.5, true);
    shape.lineTo(-ix, -outerHalfY);
    shape.absarc(-ix, -iy, outerRadius, Math.PI * 1.5, Math.PI, true);
    shape.lineTo(-outerHalfX, sgn * goalHalfY);
    shape.closePath();
  }

  return shape;
}

function createPitchTexture(): THREE.CanvasTexture {
  const w = 1200;
  const h = 800;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }

  // Helper to paint all pitch markings + ERovoutika logo & text cleanly
  const renderPitch = (logoImg?: HTMLImageElement) => {
    // Deep indoor robotics arena blue-slate base
    const grad = ctx.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, w * 0.65);
    grad.addColorStop(0, '#14335c');
    grad.addColorStop(1, '#0b1e38');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle calibration grid
    ctx.strokeStyle = 'rgba(148, 197, 255, 0.11)';
    ctx.lineWidth = 1;
    const step = 40;
    for (let x = 0; x <= w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Subtle team-side floor glow accents near goals
    const leftGlow = ctx.createRadialGradient(40, h / 2, 10, 40, h / 2, 230);
    leftGlow.addColorStop(0, 'rgba(240, 90, 26, 0.24)');
    leftGlow.addColorStop(1, 'rgba(240, 90, 26, 0)');
    ctx.fillStyle = leftGlow;
    ctx.fillRect(0, 0, 290, h);

    const rightGlow = ctx.createRadialGradient(w - 40, h / 2, 10, w - 40, h / 2, 230);
    rightGlow.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
    rightGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = rightGlow;
    ctx.fillRect(w - 290, 0, 290, h);

    // Center-circle ERovoutika logo watermark (championship court style)
    if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
      const targetW = 164;
      const targetH = (logoImg.naturalHeight / logoImg.naturalWidth) * targetW;
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.drawImage(logoImg, w / 2 - targetW / 2, h / 2 - targetH / 2 - 4, targetW, targetH);
      ctx.restore();
    }

    // Crisp white stadium-oval pitch markings
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.lineWidth = 6;

    const pad = 22;
    const cornerR = (ARENA_DIM.cornerRadius / ARENA_DIM.pitchLength) * w - pad;

    // Rounded-oval outer touchline matching the 3D stadium wall
    ctx.beginPath();
    ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, Math.max(40, cornerR));
    ctx.stroke();

    // Halfway line (stops cleanly above bottom ERovoutika brand strip so line never cuts through text)
    ctx.beginPath();
    ctx.moveTo(w / 2, pad);
    ctx.lineTo(w / 2, h - 84);
    ctx.stroke();

    // Center circle & center spot
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 108, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 11, 0, Math.PI * 2);
    ctx.fill();

    // Left & right goal creases (semicircular hockey/soccer arcs)
    const creaseR = 148;
    ctx.beginPath();
    ctx.arc(pad, h / 2, creaseR, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(w - pad, h / 2, creaseR, Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();

    // Penalty spots
    ctx.beginPath();
    ctx.arc(pad + 190, h / 2, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(w - pad - 190, h / 2, 7, 0, Math.PI * 2);
    ctx.fill();

    // Bottom sideline ERovoutika logo + text lockup
    const brandY = h - 52;
    ctx.save();
    ctx.textBaseline = 'middle';
    const mainText = 'EROVOUTIKA';
    const subText = 'SOCCER ARENA';
    ctx.font = '800 28px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    const mainW = ctx.measureText(mainText).width;
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    const subW = ctx.measureText(subText).width;

    const hasLogo = Boolean(logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0);
    const logoH = 44;
    const logoW = hasLogo && logoImg ? (logoImg.naturalWidth / logoImg.naturalHeight) * logoH : 0;
    const gap1 = hasLogo ? 14 : 0;
    const dotGap = 24;
    const totalW = logoW + gap1 + mainW + dotGap + subW;
    let curX = w / 2 - totalW / 2;

    if (hasLogo && logoImg) {
      ctx.globalAlpha = 0.88;
      ctx.drawImage(logoImg, curX, brandY - logoH / 2 - 2, logoW, logoH);
      curX += logoW + gap1;
    }

    ctx.globalAlpha = 0.86;
    ctx.textAlign = 'left';
    ctx.font = '800 28px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(mainText, curX, brandY);
    curX += mainW + dotGap / 2;

    // Erovoutika orange accent separator dot
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(curX, brandY, 3.5, 0, Math.PI * 2);
    ctx.fill();
    curX += dotGap / 2;

    ctx.globalAlpha = 0.62;
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(subText, curX, brandY + 1);
    ctx.restore();
  };

  renderPitch();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  const logoImg = new Image();
  logoImg.crossOrigin = 'anonymous';
  logoImg.onload = () => {
    renderPitch(logoImg);
    texture.needsUpdate = true;
  };
  logoImg.src = `${import.meta.env.BASE_URL}erovoutika-logo-white.png`;

  return texture;
}

function createSoccerBallTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);

  const drawPentagon = (cx: number, cy: number, r: number, color: string) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.stroke();
  };

  for (let i = 0; i < 6; i++) {
    const cx = (i + 0.5) * (w / 6);
    const cy = h * 0.5 + (i % 2 === 0 ? -18 : 18);
    drawPentagon(cx, cy, 26, i % 2 === 0 ? '#f05a1a' : '#1e293b');
  }
  for (let i = 0; i < 6; i++) {
    const cx = i * (w / 6) + 20;
    drawPentagon(cx, h * 0.18, 22, '#1e293b');
    drawPentagon(cx + 22, h * 0.82, 22, '#f05a1a');
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildGoalMesh(side: 'home' | 'away'): GoalVisual {
  const group = new THREE.Group();
  const accentColor = side === 'home' ? 0xf05a1a : 0x38bdf8;
  const postRadius = 0.032;
  const gw = ARENA_DIM.goalWidth;
  const gh = ARENA_DIM.goalHeight;
  const gd = ARENA_DIM.goalDepth;
  const dir = side === 'home' ? -1 : 1;

  const postMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.3,
    metalness: 0.45,
  });

  const postGeo = new THREE.CylinderGeometry(postRadius, postRadius, gh, 12);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(0, gh / 2, -gw / 2);
  leftPost.castShadow = true;
  group.add(leftPost);

  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(0, gh / 2, gw / 2);
  rightPost.castShadow = true;
  group.add(rightPost);

  const crossbarGeo = new THREE.CylinderGeometry(postRadius, postRadius, gw + postRadius * 2, 12);
  const crossbar = new THREE.Mesh(crossbarGeo, postMat);
  crossbar.rotation.x = Math.PI / 2;
  crossbar.position.set(0, gh, 0);
  crossbar.castShadow = true;
  group.add(crossbar);

  const backBottom = new THREE.Mesh(crossbarGeo, postMat);
  backBottom.rotation.x = Math.PI / 2;
  backBottom.position.set(dir * gd, postRadius, 0);
  group.add(backBottom);

  const backTop = new THREE.Mesh(crossbarGeo, postMat);
  backTop.rotation.x = Math.PI / 2;
  backTop.position.set(dir * gd * 0.82, gh * 0.88, 0);
  group.add(backTop);

  const netMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.18,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });

  const backNet = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh * 0.92), netMat);
  backNet.rotation.y = Math.PI / 2;
  backNet.position.set(dir * gd * 0.92, gh * 0.46, 0);
  group.add(backNet);

  const sideNetGeo = new THREE.PlaneGeometry(gd, gh * 0.92);
  const sideNetL = new THREE.Mesh(sideNetGeo, netMat);
  sideNetL.position.set(dir * (gd * 0.48), gh * 0.46, -gw / 2);
  group.add(sideNetL);

  const sideNetR = new THREE.Mesh(sideNetGeo, netMat);
  sideNetR.position.set(dir * (gd * 0.48), gh * 0.46, gw / 2);
  group.add(sideNetR);

  const topNet = new THREE.Mesh(new THREE.PlaneGeometry(gd * 0.85, gw), netMat);
  topNet.rotation.x = -Math.PI / 2;
  topNet.position.set(dir * (gd * 0.42), gh * 0.94, 0);
  group.add(topNet);

  const floorMat = new THREE.MeshStandardMaterial({
    color: side === 'home' ? 0x2b1710 : 0x0f253a,
    roughness: 0.9,
  });
  const goalFloor = new THREE.Mesh(new THREE.BoxGeometry(gd, 0.02, gw), floorMat);
  goalFloor.position.set(dir * (gd * 0.5), -0.01, 0);
  goalFloor.receiveShadow = true;
  group.add(goalFloor);

  return { group, postMat, netMat, floorMat };
}

function buildArenaBoard(): { board: THREE.Group; leftGoal: GoalVisual; rightGoal: GoalVisual } {
  const board = new THREE.Group();
  const { pitchLength, pitchWidth, pitchHalfX, pitchHalfZ, cornerRadius, wallHeight, goalHalfZ } =
    ARENA_DIM;

  // 1. Stadium-oval pitch floor with normalized UVs matching the canvas texture
  const floorShape = createRoundedRectShape(pitchHalfX, pitchHalfZ, cornerRadius);
  const floorGeo = new THREE.ShapeGeometry(floorShape, 28);
  const posAttr = floorGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    uvArr[i * 2] = (x + pitchHalfX) / pitchLength;
    uvArr[i * 2 + 1] = (y + pitchHalfZ) / pitchWidth;
  }
  floorGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));

  const pitchTex = createPitchTexture();
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: 0.72,
    metalness: 0.08,
  });
  const pitchMesh = new THREE.Mesh(floorGeo, pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.receiveShadow = true;
  board.add(pitchMesh);

  // 2. Matching extruded oval plinth base underneath
  const baseShape = createRoundedRectShape(pitchHalfX + 0.16, pitchHalfZ + 0.16, cornerRadius + 0.16);
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.16,
    bevelEnabled: false,
    curveSegments: 28,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.65,
    metalness: 0.35,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.rotation.x = -Math.PI / 2;
  baseMesh.position.y = -0.165;
  baseMesh.receiveShadow = true;
  board.add(baseMesh);

  // 3. Smooth curved oval stadium perimeter walls (split cleanly at the two goal mouths)
  const wallThick = 0.11;
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.48,
    metalness: 0.35,
  });

  const topWallShape = createHalfOvalWallShape(
    pitchHalfX,
    pitchHalfZ,
    cornerRadius,
    wallThick,
    goalHalfZ,
    true,
  );
  const bottomWallShape = createHalfOvalWallShape(
    pitchHalfX,
    pitchHalfZ,
    cornerRadius,
    wallThick,
    goalHalfZ,
    false,
  );

  const wallExtrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: wallHeight,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 28,
  };

  const topWall = new THREE.Mesh(new THREE.ExtrudeGeometry(topWallShape, wallExtrudeSettings), wallMat);
  topWall.rotation.x = -Math.PI / 2;
  topWall.castShadow = true;
  topWall.receiveShadow = true;
  board.add(topWall);

  const bottomWall = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bottomWallShape, wallExtrudeSettings),
    wallMat,
  );
  bottomWall.rotation.x = -Math.PI / 2;
  bottomWall.castShadow = true;
  bottomWall.receiveShadow = true;
  board.add(bottomWall);

  // 4. Curved glowing accent rail atop the oval perimeter wall
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.3,
    roughness: 0.35,
  });
  const railExtrude: THREE.ExtrudeGeometryOptions = {
    depth: 0.022,
    bevelEnabled: false,
    curveSegments: 28,
  };
  const topRail = new THREE.Mesh(
    new THREE.ExtrudeGeometry(
      createHalfOvalWallShape(
        pitchHalfX + 0.02,
        pitchHalfZ + 0.02,
        cornerRadius + 0.02,
        0.045,
        goalHalfZ,
        true,
      ),
      railExtrude,
    ),
    railMat,
  );
  topRail.rotation.x = -Math.PI / 2;
  topRail.position.y = wallHeight + 0.014;
  board.add(topRail);

  const bottomRail = new THREE.Mesh(
    new THREE.ExtrudeGeometry(
      createHalfOvalWallShape(
        pitchHalfX + 0.02,
        pitchHalfZ + 0.02,
        cornerRadius + 0.02,
        0.045,
        goalHalfZ,
        false,
      ),
      railExtrude,
    ),
    railMat,
  );
  bottomRail.rotation.x = -Math.PI / 2;
  bottomRail.position.y = wallHeight + 0.014;
  board.add(bottomRail);

  // 5. Left Goal (Home defends) & Right Goal (Away defends)
  const leftGoal = buildGoalMesh('home');
  leftGoal.group.position.set(-pitchHalfX, 0, 0);
  board.add(leftGoal.group);

  const rightGoal = buildGoalMesh('away');
  rightGoal.group.position.set(pitchHalfX, 0, 0);
  board.add(rightGoal.group);

  return { board, leftGoal, rightGoal };
}

/** Procedural Erobot V1.5 SoccerBot fallback (front scoop faces +X) */
function createRobotLabelSprite(
  label: string,
  bodyColor: RobotColor,
  armColor: RobotColor,
): THREE.Sprite {
  const w = 256;
  const h = 72;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Dark rounded pill background
    ctx.fillStyle = 'rgba(7, 13, 25, 0.86)';
    ctx.strokeStyle = resolveRobotHex(bodyColor);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(12, 10, w - 24, h - 20, 24);
    ctx.fill();
    ctx.stroke();

    // Small arm-color indicator dot on left
    ctx.fillStyle = resolveRobotHex(armColor);
    ctx.beginPath();
    ctx.arc(46, h / 2, 10, 0, Math.PI * 2);
    ctx.fill();

    // Crisp bold player label
    ctx.font = '800 32px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, w / 2 + 12, h / 2 + 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.56, 0.16, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function createReadyBadgeSprite(): THREE.Sprite {
  const w = 220;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(10, 8, w - 20, h - 16, 22);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 30px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#052e16';
    ctx.fillText('✓ READY', w / 2, h / 2 + 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.54, 0.16, 1);
  sprite.renderOrder = 25;
  sprite.visible = false;
  return sprite;
}

function getRobotLabel(robot: RobotState, mode: GameMode): string {
  if (robot.playerName && robot.playerName.trim().length > 0) {
    return robot.playerName.trim().toUpperCase().slice(0, 10);
  }
  if (mode === '1v1-cpu') {
    return robot.slot === 'p1' ? 'P1 · YOU' : 'CPU';
  }
  return robot.slot.toUpperCase();
}

function buildProceduralRobot(
  color: RobotColor,
  armColor: RobotColor,
  labelText: string,
): RobotVisual {
  const root = new THREE.Group();
  const modelSlot = new THREE.Group();
  root.add(modelSlot);

  const primaryColor = new THREE.Color(resolveRobotHex(color));
  const armHex = new THREE.Color(resolveRobotHex(armColor));
  const accentColor = armHex;

  // Soft ground contact shadow disc (0-cost alternative to expensive per-mesh shadow maps)
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.27, 20),
    new THREE.MeshBasicMaterial({
      color: 0x020617,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.004;
  root.add(shadowDisc);

  const ringMat = new THREE.MeshBasicMaterial({
    color: primaryColor,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.295, 24), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.007;
  root.add(ring);

  const chassisMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.38,
    metalness: 0.25,
  });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.28), chassisMat);
  chassis.position.set(-0.02, 0.105, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  modelSlot.add(chassis);

  const pcbMat = new THREE.MeshStandardMaterial({
    color: 0x0f3b75,
    roughness: 0.4,
    metalness: 0.35,
  });
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.2), pcbMat);
  pcb.position.set(-0.03, 0.172, 0);
  pcb.castShadow = true;
  modelSlot.add(pcb);

  const scoopMat = new THREE.MeshStandardMaterial({
    color: armHex,
    roughness: 0.36,
    metalness: 0.28,
  });
  const scoopBar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, 0.34), scoopMat);
  scoopBar.position.set(0.175, 0.065, 0);
  scoopBar.castShadow = true;
  modelSlot.add(scoopBar);

  const prongGeo = new THREE.BoxGeometry(0.17, 0.07, 0.032);
  const leftProng = new THREE.Mesh(prongGeo, scoopMat);
  leftProng.position.set(0.255, 0.065, -0.155);
  leftProng.castShadow = true;
  modelSlot.add(leftProng);

  const rightProng = new THREE.Mesh(prongGeo, scoopMat);
  rightProng.position.set(0.255, 0.065, 0.155);
  rightProng.castShadow = true;
  modelSlot.add(rightProng);

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.35, metalness: 0.2 });

  const makeWheel = (zPos: number) => {
    const wGroup = new THREE.Group();
    wGroup.position.set(-0.03, 0.075, zPos);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.044, 20), tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    wGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.048, 12), rimMat);
    rim.rotation.x = Math.PI / 2;
    wGroup.add(rim);

    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.014, 0.052), tireMat);
    wGroup.add(spoke);
    return wGroup;
  };

  const leftWheel = makeWheel(-0.165);
  const rightWheel = makeWheel(0.165);
  modelSlot.add(leftWheel, rightWheel);

  const labelSprite = createRobotLabelSprite(labelText, color, armColor);
  const readySprite = createReadyBadgeSprite();

  return {
    color,
    armColor,
    labelText,
    root,
    labelSprite,
    readySprite,
    modelSlot,
    proceduralLeftWheel: leftWheel,
    proceduralRightWheel: rightWheel,
    hasGlb: false,
  };
}

function isArmNode(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (/front_scoop|scoop|arm|claw|prong|hand/i.test(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

/** Normalize loaded e-soccerbot-v1.glb to arena scale and tint Body (Chassis) & Arm (Front_Scoop) independently */
function prepareGlbRobot(
  source: THREE.Group,
  bodyColor: RobotColor,
  armColor: RobotColor,
  sharedTintCache: Map<string, THREE.Material>,
): THREE.Group {
  const clone = source.clone(true);

  const toRemove: THREE.Object3D[] = [];
  clone.traverse((obj) => {
    if (/studio_floor/i.test(obj.name)) toRemove.push(obj);
  });
  toRemove.forEach((f) => f.parent?.remove(f));

  const rawBox = new THREE.Box3().setFromObject(clone);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const horizMax = Math.max(rawSize.x, rawSize.z) || 1;
  const scale = 0.54 / horizMax;
  clone.scale.setScalar(scale);

  const wrapper = new THREE.Group();
  wrapper.add(clone);

  const scaledBox = new THREE.Box3().setFromObject(clone);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  clone.position.set(-center.x, -scaledBox.min.y, -center.z);

  // Orient the E-SoccerBot GLB so its front C-scoop prongs face +X (physics forward)
  wrapper.rotation.y = rawSize.z > rawSize.x * 1.08 ? -Math.PI / 2 : Math.PI;

  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      // Disable expensive per-mesh shadow passes (using 0-cost contact shadow discs instead)
      obj.castShadow = false;
      obj.receiveShadow = false;

      const targetColor = isArmNode(obj) ? armColor : bodyColor;
      if (obj.material) {
        const tintMaterial = (mat: THREE.Material): THREE.Material => {
          // Only recolor the 3D-printed PLA body/arm material; keep PCB, motors, tires, switches & gold pins authentic!
          const isPlaMat = /erovoutika_orange_pla/i.test(mat.name);
          if (!isPlaMat) return mat;

          const resolvedHex = resolveRobotHex(targetColor);
          const cacheKey = `pla:${resolvedHex}:${mat.uuid}`;
          const cached = sharedTintCache.get(cacheKey);
          if (cached) return cached;

          const clonedMat = mat.clone();
          if (clonedMat instanceof THREE.MeshStandardMaterial) {
            clonedMat.color.set(resolvedHex);
          }
          sharedTintCache.set(cacheKey, clonedMat);
          return clonedMat;
        };

        obj.material = Array.isArray(obj.material)
          ? obj.material.map(tintMaterial)
          : tintMaterial(obj.material);
      }
    }
  });

  return wrapper;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if ('map' in m && m.map instanceof THREE.Texture) {
          m.map.dispose();
        }
        m.dispose();
      }
    }
  });
}

export function createSoccerArenaScene(
  container: HTMLElement,
  options: SoccerArenaSceneOptions,
): SoccerArenaSceneController {
  let disposed = false;
  let cameraMode: CameraMode = options.cameraMode ?? 'overhead';
  let spectateTarget: PlayerSlot | 'all' = 'all';

  // Smooth third-person rotating POV state
  let smoothChaseYaw = 0;
  let chaseYawOffset = 0;
  let chasePitchAngle = 0.56; // elevation angle in radians (~32 deg)

  const dpr = window.devicePixelRatio || 1;
  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({
    antialias: dpr <= 1.5 && !isCoarsePointer,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(dpr, isCoarsePointer ? 1.2 : 1.4));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  // Disable real-time shadow map pass (huge FPS win in 3v3 with 6 GLB robots; contact shadows used instead)
  renderer.shadowMap.enabled = false;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';

  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const darkBg = new THREE.Color(0x070d19);
  const lightBg = new THREE.Color(0xe6edf6);
  scene.background = options.darkMode ? darkBg : lightBg;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();
  pmrem.dispose();

  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.65);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
  dirLight.position.set(3.2, 6.8, 3.6);
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
  rimLight.position.set(-3.5, 3.0, -3.5);
  scene.add(rimLight);

  const initW = Math.max(container.clientWidth, 300);
  const initH = Math.max(container.clientHeight, 260);
  const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 40);
  const cameraP2 = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 40);
  renderer.setSize(initW, initH, false);

  const camPos = new THREE.Vector3(0, 5.1, 3.7);
  const camTarget = new THREE.Vector3(0, 0, 0.12);
  const desiredCamPos = new THREE.Vector3();
  const desiredCamTarget = new THREE.Vector3();

  const camP2Pos = new THREE.Vector3(1.65, 3.6, 2.2);
  const camP2Target = new THREE.Vector3(1.65, 0, 0);
  const desiredCamP2Pos = new THREE.Vector3();
  const desiredCamP2Target = new THREE.Vector3();
  let smoothChaseYawP2 = Math.PI;

  // 6-screen Chase camera pool for 3v3 (3 columns x 2 rows)
  const sixCams = Array.from({ length: 6 }, (_, idx) => ({
    cam: new THREE.PerspectiveCamera(46, 1.4, 0.1, 40),
    pos: new THREE.Vector3(idx < 3 ? -2.2 : 2.2, 1.1, 0),
    target: new THREE.Vector3(0, 0.15, 0),
    desiredPos: new THREE.Vector3(),
    desiredTarget: new THREE.Vector3(),
    yaw: idx < 3 ? 0 : Math.PI,
  }));

  camera.position.copy(camPos);
  camera.lookAt(camTarget);
  cameraP2.position.copy(camP2Pos);
  cameraP2.lookAt(camP2Target);

  // 1. 3D Oval Arena Board
  const { board: arenaBoard, leftGoal, rightGoal } = buildArenaBoard();
  scene.add(arenaBoard);
  let lastGoalThemeMode: GameMode | null = null;

  const syncGoalTheme = (mode: GameMode) => {
    if (lastGoalThemeMode === mode) return;
    lastGoalThemeMode = mode;
    if (mode === '3v3-cpu') {
      // 3v3: Blue Body Team (Home/Left) vs Orange Body Team (Away/Right)
      leftGoal.postMat.color.setHex(0x38bdf8);
      leftGoal.netMat.color.setHex(0x38bdf8);
      leftGoal.floorMat.color.setHex(0x0f253a);
      rightGoal.postMat.color.setHex(0xf05a1a);
      rightGoal.netMat.color.setHex(0xf05a1a);
      rightGoal.floorMat.color.setHex(0x2b1710);
    } else {
      // 1v1: Orange (Home/Left) vs Blue (Away/Right)
      leftGoal.postMat.color.setHex(0xf05a1a);
      leftGoal.netMat.color.setHex(0xf05a1a);
      leftGoal.floorMat.color.setHex(0x2b1710);
      rightGoal.postMat.color.setHex(0x38bdf8);
      rightGoal.netMat.color.setHex(0x38bdf8);
      rightGoal.floorMat.color.setHex(0x0f253a);
    }
  };

  // 2. 3D Soccer Ball + contact shadow
  const ballTex = createSoccerBallTexture();
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(ARENA_DIM.ballRadius, 28, 20),
    new THREE.MeshStandardMaterial({
      map: ballTex,
      roughness: 0.42,
      metalness: 0.05,
    }),
  );
  ballMesh.position.set(0, ARENA_DIM.ballRadius, 0);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = true;
  scene.add(ballMesh);

  const ballShadow = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_DIM.ballRadius * 1.08, 24),
    new THREE.MeshBasicMaterial({
      color: 0x020617,
      transparent: true,
      opacity: 0.34,
    }),
  );
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.set(0, 0.005, 0);
  scene.add(ballShadow);

  // 3. Dynamic Robot Pool (supports 2 robots in 1v1 and 6 robots in 3v3 with shared materials)
  const robotVisuals = new Map<string, RobotVisual>();
  const sharedTintCache = new Map<string, THREE.Material>();
  let loadedGlbSource: THREE.Group | null = null;

  const upgradeVisualWithGlb = (visual: RobotVisual) => {
    if (!loadedGlbSource || visual.hasGlb) return;
    const glbClone = prepareGlbRobot(loadedGlbSource, visual.color, visual.armColor, sharedTintCache);
    disposeObject3D(visual.modelSlot);
    visual.modelSlot.clear();
    visual.modelSlot.add(glbClone);
    visual.proceduralLeftWheel = null;
    visual.proceduralRightWheel = null;
    visual.hasGlb = true;
  };

  const getOrCreateRobotVisual = (robot: RobotState, mode: GameMode): RobotVisual => {
    const labelText = getRobotLabel(robot, mode);
    const existing = robotVisuals.get(robot.id);
    if (
      existing &&
      existing.color === robot.color &&
      existing.armColor === robot.armColor &&
      existing.labelText === labelText
    ) {
      return existing;
    }
    if (existing) {
      scene.remove(existing.root);
      scene.remove(existing.labelSprite);
      scene.remove(existing.readySprite);
      existing.labelSprite.material.map?.dispose();
      existing.labelSprite.material.dispose();
      existing.readySprite.material.map?.dispose();
      existing.readySprite.material.dispose();
      disposeObject3D(existing.root);
      robotVisuals.delete(robot.id);
    }
    const created = buildProceduralRobot(robot.color, robot.armColor, labelText);
    if (loadedGlbSource) {
      upgradeVisualWithGlb(created);
    }
    scene.add(created.root);
    scene.add(created.labelSprite);
    scene.add(created.readySprite);
    robotVisuals.set(robot.id, created);
    return created;
  };

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  gltfLoader.load(
    `${import.meta.env.BASE_URL}robots/e-soccerbot-v1.glb`,
    (gltf) => {
      if (disposed) return;
      loadedGlbSource = gltf.scene;
      for (const visual of robotVisuals.values()) {
        upgradeVisualWithGlb(visual);
      }
      options.onModelLoaded?.(true);
    },
    undefined,
    () => {
      if (!disposed) {
        options.onModelLoaded?.(false);
      }
    },
  );

  // Rolling ball state
  let lastBallX = 0;
  let lastBallZ = 0;
  const rollAxis = new THREE.Vector3();
  const rollQuat = new THREE.Quaternion();

  const applyRobotVisual = (visual: RobotVisual, robot: RobotState, phase: MatchState['phase']) => {
    visual.root.position.set(robot.x, 0, robot.z);
    visual.root.rotation.y = robot.heading;
    const showReady = phase === 'READY' && Boolean(robot.isReady);
    visual.readySprite.visible = showReady;

    // Place crisp name badge right below the robot in Overhead view (and cleanly above in Chase view)
    if (cameraMode === 'overhead') {
      visual.labelSprite.position.set(robot.x, 0.06, robot.z + 0.38);
      visual.labelSprite.scale.set(0.56, 0.16, 1);
      if (showReady) {
        // Floating READY badge right on top of the robot (disappears when match starts!)
        visual.readySprite.position.set(robot.x, 0.28, robot.z - 0.34);
        visual.readySprite.scale.set(0.54, 0.16, 1);
      }
    } else {
      visual.labelSprite.position.set(robot.x, 0.42, robot.z);
      visual.labelSprite.scale.set(0.46, 0.13, 1);
      if (showReady) {
        visual.readySprite.position.set(robot.x, 0.62, robot.z);
        visual.readySprite.scale.set(0.48, 0.14, 1);
      }
    }
    if (visual.proceduralLeftWheel) {
      visual.proceduralLeftWheel.rotation.z = -robot.wheelAngleLeft;
    }
    if (visual.proceduralRightWheel) {
      visual.proceduralRightWheel.rotation.z = -robot.wheelAngleRight;
    }
  };

  const updateSingleCamera = (state: MatchState, dt: number) => {
    const aspect = camera.aspect || 1.6;
    const clampedDt = Math.min(dt, 0.05);

    if (cameraMode === 'overhead') {
      const aspectBoost = aspect < 1.3 ? Math.min(2.4, 1.35 / Math.max(aspect, 0.55)) : 1;
      const isMobileDevice =
        isCoarsePointer ||
        Math.min(window.innerWidth, window.innerHeight) < 540 ||
        window.innerWidth < 900;

      // Mobile starts in the angled 3D preview view, then smoothly sweeps up to pure 90-deg top view on Start!
      const useMobileTopView =
        isMobileDevice && state.phase !== 'READY' && state.phase !== 'MODE_SELECT';

      if (useMobileTopView) {
        desiredCamPos.set(0, 6.25 * aspectBoost, 0.01);
        desiredCamTarget.set(0, 0, 0);
      } else {
        desiredCamPos.set(0, 4.95 * aspectBoost, 3.65 * aspectBoost);
        desiredCamTarget.set(0, 0, 0.14);
      }

      const lerpRate = state.phase === 'COUNTDOWN' ? 3.2 : 6.5;
      const alpha = 1 - Math.exp(-lerpRate * clampedDt);
      camPos.lerp(desiredCamPos, alpha);
      camTarget.lerp(desiredCamTarget, alpha);
    } else {
      const p =
        spectateTarget !== 'all'
          ? (state.robots.find((r) => r.slot === spectateTarget) ?? state.robots[0])
          : state.robots[0];
      if (!p) return;
      const yawErr = normalizeAngle(p.heading - smoothChaseYaw);
      const yawAlpha = 1 - Math.exp(-9.5 * clampedDt);
      smoothChaseYaw = normalizeAngle(smoothChaseYaw + yawErr * yawAlpha);

      const viewYaw = smoothChaseYaw + chaseYawOffset;
      const fx = Math.cos(viewYaw);
      const fz = -Math.sin(viewYaw);

      const orbitDist = 1.9;
      const horizDist = Math.cos(chasePitchAngle) * orbitDist;
      const height = 0.24 + Math.sin(chasePitchAngle) * orbitDist;

      desiredCamPos.set(p.x - fx * horizDist, height, p.z - fz * horizDist);
      desiredCamTarget.set(p.x + fx * 0.85, 0.15, p.z + fz * 0.85);

      const posAlpha = 1 - Math.exp(-12.0 * clampedDt);
      camPos.lerp(desiredCamPos, posAlpha);
      camTarget.lerp(desiredCamTarget, posAlpha);
    }

    camera.position.copy(camPos);
    camera.lookAt(camTarget);
  };

  const updateSplitCameras = (state: MatchState, dt: number) => {
    const p1 = state.robots[0];
    const p2 = state.robots[1];
    if (!p1 || !p2) return;

    const clampedDt = Math.min(dt, 0.05);
    const isMobileDevice =
      isCoarsePointer ||
      Math.min(window.innerWidth, window.innerHeight) < 540 ||
      window.innerWidth < 900;

    if (cameraMode === 'overhead') {
      // Overhead follow camera centered over each player's robot
      const yH = isMobileDevice ? 4.35 : 3.7;
      const zOff = isMobileDevice ? 0.01 : 2.15;

      desiredCamPos.set(p1.x, yH, p1.z + zOff);
      desiredCamTarget.set(p1.x, 0, p1.z);

      desiredCamP2Pos.set(p2.x, yH, p2.z + zOff);
      desiredCamP2Target.set(p2.x, 0, p2.z);

      const alpha = 1 - Math.exp(-8.0 * clampedDt);
      camPos.lerp(desiredCamPos, alpha);
      camTarget.lerp(desiredCamTarget, alpha);
      camP2Pos.lerp(desiredCamP2Pos, alpha);
      camP2Target.lerp(desiredCamP2Target, alpha);
    } else {
      // Third-person chase split-screen: P1 on left, P2 on right
      const yawAlpha = 1 - Math.exp(-9.5 * clampedDt);
      const posAlpha = 1 - Math.exp(-12.0 * clampedDt);

      smoothChaseYaw = normalizeAngle(
        smoothChaseYaw + normalizeAngle(p1.heading - smoothChaseYaw) * yawAlpha,
      );
      const fx1 = Math.cos(smoothChaseYaw + chaseYawOffset);
      const fz1 = -Math.sin(smoothChaseYaw + chaseYawOffset);
      desiredCamPos.set(p1.x - fx1 * 1.65, 1.05, p1.z - fz1 * 1.65);
      desiredCamTarget.set(p1.x + fx1 * 0.85, 0.15, p1.z + fz1 * 0.85);
      camPos.lerp(desiredCamPos, posAlpha);
      camTarget.lerp(desiredCamTarget, posAlpha);

      smoothChaseYawP2 = normalizeAngle(
        smoothChaseYawP2 + normalizeAngle(p2.heading - smoothChaseYawP2) * yawAlpha,
      );
      const fx2 = Math.cos(smoothChaseYawP2);
      const fz2 = -Math.sin(smoothChaseYawP2);
      desiredCamP2Pos.set(p2.x - fx2 * 1.65, 1.05, p2.z - fz2 * 1.65);
      desiredCamP2Target.set(p2.x + fx2 * 0.85, 0.15, p2.z + fz2 * 0.85);
      camP2Pos.lerp(desiredCamP2Pos, posAlpha);
      camP2Target.lerp(desiredCamP2Target, posAlpha);
    }

    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    cameraP2.position.copy(camP2Pos);
    cameraP2.lookAt(camP2Target);
  };

  return {
    syncState(state: MatchState, dt: number) {
      if (disposed) return;

      syncGoalTheme(state.mode);

      // Sync active robots and hide any unused robot visuals from previous modes
      const activeIds = new Set<string>();
      for (const robot of state.robots) {
        if (robot.hidden) continue;
        activeIds.add(robot.id);
        const visual = getOrCreateRobotVisual(robot, state.mode);
        visual.root.visible = true;
        visual.labelSprite.visible = true;
        applyRobotVisual(visual, robot, state.phase);
      }
      for (const [id, visual] of robotVisuals.entries()) {
        if (!activeIds.has(id)) {
          visual.root.visible = false;
          visual.labelSprite.visible = false;
          visual.readySprite.visible = false;
        }
      }

      const dx = state.ball.x - lastBallX;
      const dz = state.ball.z - lastBallZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.0001 && dist < 1.2) {
        rollAxis.set(dz / dist, 0, -dx / dist);
        rollQuat.setFromAxisAngle(rollAxis, dist / state.ball.radius);
        ballMesh.quaternion.premultiply(rollQuat);
      }
      lastBallX = state.ball.x;
      lastBallZ = state.ball.z;

      ballMesh.position.set(state.ball.x, state.ball.radius, state.ball.z);
      ballShadow.position.set(state.ball.x, 0.005, state.ball.z);

      const fullW = Math.max(container.clientWidth, 260);
      const fullH = Math.max(container.clientHeight, 220);
      const isSixScreenChase =
        cameraMode === 'chase' &&
        spectateTarget === 'all' &&
        state.mode === '3v3-cpu' &&
        state.phase !== 'READY' &&
        state.phase !== 'MODE_SELECT' &&
        state.robots.length >= 6;
      const isSplitScreen =
        cameraMode === 'chase' &&
        spectateTarget === 'all' &&
        state.mode === '2p-1v1' &&
        state.phase !== 'READY' &&
        state.phase !== 'MODE_SELECT' &&
        state.robots.length >= 2;

      if (isSixScreenChase) {
        const clampedDt = Math.min(dt, 0.05);
        const yawAlpha = 1 - Math.exp(-9.5 * clampedDt);
        const posAlpha = 1 - Math.exp(-12.0 * clampedDt);
        const cols = 3;
        const rows = 2;
        const cellW = Math.floor(fullW / cols);
        const cellH = Math.floor(fullH / rows);

        renderer.setScissorTest(true);
        for (let i = 0; i < 6; i++) {
          const robot = state.robots[i];
          const sc = sixCams[i];
          const col = i % cols;
          const row = Math.floor(i / cols); // 0 = top row (P1-P3), 1 = bottom row (P4-P6)
          const vx = col * cellW;
          const vw = col === cols - 1 ? fullW - vx : cellW;
          // WebGL y=0 is bottom, so row 0 sits at top (y = fullH - cellH)
          const vy = row === 0 ? fullH - cellH : 0;
          const vh = row === 0 ? cellH : fullH - cellH;

          sc.yaw = normalizeAngle(sc.yaw + normalizeAngle(robot.heading - sc.yaw) * yawAlpha);
          const fx = Math.cos(sc.yaw);
          const fz = -Math.sin(sc.yaw);
          sc.desiredPos.set(robot.x - fx * 1.55, 1.0, robot.z - fz * 1.55);
          sc.desiredTarget.set(robot.x + fx * 0.85, 0.15, robot.z + fz * 0.85);
          sc.pos.lerp(sc.desiredPos, posAlpha);
          sc.target.lerp(sc.desiredTarget, posAlpha);

          sc.cam.aspect = vw / Math.max(vh, 1);
          sc.cam.updateProjectionMatrix();
          sc.cam.position.copy(sc.pos);
          sc.cam.lookAt(sc.target);

          renderer.setViewport(vx, vy, vw, vh);
          renderer.setScissor(vx, vy, vw, vh);
          renderer.render(scene, sc.cam);
        }
        renderer.setScissorTest(false);
      } else if (isSplitScreen) {
        const halfW = Math.floor(fullW / 2);
        const rightW = fullW - halfW;

        camera.aspect = halfW / fullH;
        camera.updateProjectionMatrix();
        cameraP2.aspect = rightW / fullH;
        cameraP2.updateProjectionMatrix();

        updateSplitCameras(state, dt);

        renderer.setScissorTest(true);

        // Left half: Player 1 (Orange) overhead/chase
        renderer.setViewport(0, 0, halfW, fullH);
        renderer.setScissor(0, 0, halfW, fullH);
        renderer.render(scene, camera);

        // Right half: Player 2 (Blue) overhead/chase
        renderer.setViewport(halfW, 0, rightW, fullH);
        renderer.setScissor(halfW, 0, rightW, fullH);
        renderer.render(scene, cameraP2);

        renderer.setScissorTest(false);
      } else {
        camera.aspect = fullW / fullH;
        camera.updateProjectionMatrix();
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, fullW, fullH);

        updateSingleCamera(state, dt);
        renderer.render(scene, camera);
      }
    },

    setCameraMode(mode: CameraMode) {
      cameraMode = mode;
      if (mode === 'chase') {
        // Snap smoothly behind player's current heading on entering Chase mode
        chaseYawOffset = 0;
        chasePitchAngle = 0.56;
      }
    },

    setSpectateTarget(target: PlayerSlot | 'all') {
      spectateTarget = target;
      chaseYawOffset = 0;
    },

    rotateChasePov(deltaYaw: number, deltaPitch: number) {
      if (cameraMode !== 'chase') return;
      chaseYawOffset = normalizeAngle(chaseYawOffset + deltaYaw);
      chasePitchAngle = clamp(chasePitchAngle + deltaPitch, 0.22, 1.12);
    },

    resetChasePov() {
      chaseYawOffset = 0;
      chasePitchAngle = 0.56;
    },

    setTheme(darkMode: boolean) {
      scene.background = darkMode ? darkBg : lightBg;
    },

    resize() {
      if (disposed) return;
      const w = Math.max(container.clientWidth, 260);
      const h = Math.max(container.clientHeight, 220);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      dracoLoader.dispose();
      envTarget.dispose();
      for (const m of sharedTintCache.values()) {
        m.dispose();
      }
      sharedTintCache.clear();
      disposeObject3D(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
