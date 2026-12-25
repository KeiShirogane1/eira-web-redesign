import { useEffect, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const DEFAULT_CAM_Z = 5.75;
const MIN_CAM_Z = 2.6;
const MAX_CAM_Z = 7.4;
const ZOOM_STEP = 0.75;
const HUD_IDLE_HIDE_MS = 1500;
const MAX_PAN_Y = 1.25;

function clampCamZ(z: number) {
  return Math.max(MIN_CAM_Z, Math.min(MAX_CAM_Z, z));
}

function getMaxPanForDistance(dist: number) {
  if (dist >= DEFAULT_CAM_Z - 0.05) return 0;
  const t = Math.min(1, Math.max(0, (DEFAULT_CAM_Z - dist) / (DEFAULT_CAM_Z - MIN_CAM_Z)));
  return t * MAX_PAN_Y;
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 14, 128, 128, 124);
    grad.addColorStop(0, 'rgba(0,0,0,0.58)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  return new THREE.CanvasTexture(canvas);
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

function createGlowingEyeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const halo = ctx.createRadialGradient(128, 128, 8, 128, 128, 118);
    halo.addColorStop(0, 'rgba(255, 255, 255, 1)');
    halo.addColorStop(0.24, 'rgba(186, 230, 253, 0.96)');
    halo.addColorStop(0.48, 'rgba(56, 189, 248, 0.72)');
    halo.addColorStop(0.75, 'rgba(37, 99, 235, 0.28)');
    halo.addColorStop(1, 'rgba(37, 99, 235, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function splitChestMedallionTriangles(
  mesh: THREE.Mesh,
  origMat: THREE.Material,
  emblemMat: THREE.Material,
): boolean {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  const indexAttr = geo.getIndex();
  if (!pos || !indexAttr) return false;

  const isMedallionVert = (vi: number) => {
    const x = pos.getX(vi);
    const y = pos.getY(vi);
    const z = pos.getZ(vi);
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

export interface YansheeRobot3DProps {
  darkMode?: boolean;
}

export function YansheeRobot3D({ darkMode = true }: YansheeRobot3DProps = {}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const orbitRef = useRef({
    dragging: false,
    lastPointerTime: 0,
    lastX: 0,
    lastY: 0,
    targetYaw: 0.36,
    targetPitch: 0.08,
    targetDistance: DEFAULT_CAM_Z,
    targetPanY: 0,
  });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartCamZRef = useRef<number>(DEFAULT_CAM_Z);
  const hudTimerRef = useRef<number | null>(null);
  const panDraggingRef = useRef(false);
  const panRailRef = useRef<HTMLDivElement | null>(null);

  const wakeLoopRef = useRef<(() => void) | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [panRatio, setPanRatio] = useState(0.5); // 0 = top (head), 0.5 = center, 1 = bottom (feet)
  const [hudVisible, setHudVisible] = useState(true);

  const revealHud = (keepOpen = false) => {
    setHudVisible(true);
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }
    if (!keepOpen) {
      hudTimerRef.current = window.setTimeout(() => {
        if (!orbitRef.current.dragging && !panDraggingRef.current) {
          setHudVisible(false);
        }
        hudTimerRef.current = null;
      }, HUD_IDLE_HIDE_MS);
    }
  };

  const applyZoomTarget = (nextZ: number) => {
    const clamped = clampCamZ(nextZ);
    orbitRef.current.targetDistance = clamped;
    orbitRef.current.lastPointerTime = performance.now();
    const maxPan = getMaxPanForDistance(clamped);
    if (maxPan <= 0.001) {
      orbitRef.current.targetPanY = 0;
      setPanRatio(0.5);
    } else {
      const clampedPan = Math.max(-maxPan, Math.min(maxPan, orbitRef.current.targetPanY));
      orbitRef.current.targetPanY = clampedPan;
      setPanRatio(0.5 - clampedPan / (2 * maxPan));
    }
    setZoomPct(Math.round((DEFAULT_CAM_Z / clamped) * 100));
    revealHud();
    wakeLoopRef.current?.();
  };

  const applyPanFromRatio = (ratio: number) => {
    const clampedRatio = Math.max(0, Math.min(1, ratio));
    const maxPan = getMaxPanForDistance(orbitRef.current.targetDistance);
    orbitRef.current.targetPanY = (0.5 - clampedRatio) * 2 * maxPan;
    orbitRef.current.lastPointerTime = performance.now();
    setPanRatio(clampedRatio);
    wakeLoopRef.current?.();
  };

  useEffect(() => {
    const container = mountRef.current;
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
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const width = Math.max(container.clientWidth, 280);
    const height = Math.max(container.clientHeight, 300);
    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 40);
    camera.position.set(0, 0.04, 5.75);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(3.2, 5.2, 4.8);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xa5c8ff, 0.78);
    fillLight.position.set(-4.2, 2.0, 3.2);
    scene.add(fillLight);

    const orangeRim = new THREE.DirectionalLight(0xf05a1a, 0.9);
    orangeRim.position.set(-3.0, 2.2, -4.0);
    scene.add(orangeRim);

    const cyanRim = new THREE.DirectionalLight(0x38bdf8, 0.85);
    cyanRim.position.set(3.0, -1.4, -3.5);
    scene.add(cyanRim);

    const stageGroup = new THREE.Group();
    stageGroup.rotation.order = 'YXZ';
    scene.add(stageGroup);

    const robotRoot = new THREE.Group();
    robotRoot.position.y = 0.04;
    stageGroup.add(robotRoot);

    const shadowTex = createSoftShadowTexture();
    const brushedTex = createBrushedAluminumTexture();
    const speakerTex = createSpeakerGrilleTexture();
    const eyeTex = createGlowingEyeTexture();
    const chestEmblem3DMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1d4ed8'),
      emissive: new THREE.Color('#2563eb'),
      emissiveIntensity: 1.15,
      roughness: 0.24,
      metalness: 0.32,
      envMapIntensity: 1.2,
    });

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 2.2),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.43;
    robotRoot.add(shadowPlane);

    let disposed = false;
    let headNode: THREE.Object3D | null = null;
    let leftEyeMesh: THREE.Mesh | null = null;
    let rightEyeMesh: THREE.Mesh | null = null;
    let blinkTimer = 3.4;
    let loadedModel: THREE.Group | null = null;
    let currentYaw = orbitRef.current.targetYaw;
    let currentPitch = orbitRef.current.targetPitch;
    let currentDistance = orbitRef.current.targetDistance;
    let currentPanY = orbitRef.current.targetPanY;
    let lastTime = performance.now();
    let elapsed = 0;
    let rafId = 0;
    let isVisible = true;
    let isPageVisible = !document.hidden;

    const renderFrame = (now: number) => {
      if (disposed || !isVisible || !isPageVisible) {
        rafId = 0;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      const orb = orbitRef.current;
      const idleAfterDrag = now - orb.lastPointerTime > 3500;
      if (!orb.dragging && idleAfterDrag && !reducedMotion) {
        orb.targetYaw += dt * 0.32;
        orb.targetPitch += (0.08 - orb.targetPitch) * Math.min(1, dt * 1.5);
      }

      const damp = 1 - Math.exp(-dt * 11);
      currentYaw += (orb.targetYaw - currentYaw) * damp;
      currentPitch += (orb.targetPitch - currentPitch) * damp;
      currentDistance += (orb.targetDistance - currentDistance) * damp;
      currentPanY += (orb.targetPanY - currentPanY) * damp;

      stageGroup.rotation.y = currentYaw;
      stageGroup.rotation.x = currentPitch;
      camera.position.z = currentDistance;
      camera.position.y = 0.04 + currentPanY;
      camera.lookAt(0, 0.04 + currentPanY, 0);

      if (!reducedMotion) {
        if (headNode) {
          headNode.rotation.y = Math.sin(elapsed * 1.1) * 0.08;
        }
        robotRoot.position.y = 0.04 + Math.sin(elapsed * 1.5) * 0.012;

        // Subtle royal-blue chest medallion breathing pulse + natural periodic eye blink
        chestEmblem3DMat.emissiveIntensity = 1.15 * (0.92 + Math.sin(elapsed * 2.1) * 0.08);
        if (leftEyeMesh && rightEyeMesh) {
          blinkTimer -= dt;
          let eyeScaleY = 1;
          if (blinkTimer <= 0) {
            blinkTimer = 3.6 + (Math.sin(elapsed * 7.3) + 1) * 0.6;
          } else if (blinkTimer < 0.14) {
            eyeScaleY = Math.max(0.08, Math.abs((blinkTimer - 0.07) / 0.07));
          }
          leftEyeMesh.scale.y = eyeScaleY;
          rightEyeMesh.scale.y = eyeScaleY;
        }
      }

      renderer.render(scene, camera);

      const settled =
        reducedMotion &&
        !orb.dragging &&
        Math.abs(orb.targetYaw - currentYaw) < 0.0005 &&
        Math.abs(orb.targetPitch - currentPitch) < 0.0005 &&
        Math.abs(orb.targetDistance - currentDistance) < 0.001 &&
        Math.abs(orb.targetPanY - currentPanY) < 0.001;
      if (settled) {
        rafId = 0;
        return;
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (disposed || !loadedModel || !isVisible || !isPageVisible || rafId) return;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(renderFrame);
    };

    wakeLoopRef.current = startLoop;

    let lastWidth = 0;
    let lastHeight = 0;
    const syncSize = () => {
      const w = Math.max(container.clientWidth, 240);
      const h = Math.max(container.clientHeight, 260);
      if (w === lastWidth && h === lastHeight) return;
      lastWidth = w;
      lastHeight = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (loadedModel && !rafId && isVisible && isPageVisible) {
        renderer.render(scene, camera);
      }
    };
    syncSize();

    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(container);

    const loader = new GLTFLoader();
    const modelUrl = `${import.meta.env.BASE_URL}yanshee/yanshee-robot.glb`;
    loader.load(
      modelUrl,
      (gltf) => {
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }

        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const targetHeight = 2.82;
        const scale = size.y > 0 ? targetHeight / size.y : 1;
        model.scale.setScalar(scale);

        const scaledBox = new THREE.Box3().setFromObject(model);
        const center = new THREE.Vector3();
        scaledBox.getCenter(center);
        model.position.set(-center.x, -scaledBox.min.y - 1.42, -center.z);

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
              mat.envMapIntensity = 1.15;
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
              mat.envMapIntensity = 1.08;
            }
          });
        });

        // Attach glowing electric-blue 3D eyes directly onto the front of the Visor mesh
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

            const eyeGeo = new THREE.PlaneGeometry(eyeSize, eyeSize);
            const eyeMat = new THREE.MeshBasicMaterial({
              map: eyeTex,
              transparent: true,
              opacity: 1,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            });

            leftEyeMesh = new THREE.Mesh(eyeGeo, eyeMat);
            leftEyeMesh.position.set(visorCenter.x - eyeOffsetX, visorCenter.y, eyeZ);
            leftEyeMesh.renderOrder = 2;

            rightEyeMesh = new THREE.Mesh(eyeGeo.clone(), eyeMat.clone());
            rightEyeMesh.position.set(visorCenter.x + eyeOffsetX, visorCenter.y, eyeZ);
            rightEyeMesh.renderOrder = 2;

            vm.add(leftEyeMesh);
            vm.add(rightEyeMesh);
          }
        }

        // Upgrade Torso: glowing royal-blue 3D chest medallion + true flush black microphone pinhole
        const torsoNode = model.getObjectByName('Torso');
        if (torsoNode) {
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

        // Remove stray outer vertical white elbow side plates on both arms
        for (const armName of ['Arm_R', 'Arm_L'] as const) {
          const armNode = model.getObjectByName(armName);
          if (armNode) {
            armNode.traverse((child) => {
              if (!(child instanceof THREE.Mesh)) return;
              const mat = Array.isArray(child.material) ? child.material[0] : child.material;
              if (mat instanceof THREE.MeshStandardMaterial && mat.name === 'Mat_Aluminum_Silver') {
                stripArmElbowSidePlate(child);
              }
            });
          }
        }

        headNode = model.getObjectByName('Head') ?? null;
        loadedModel = model;
        robotRoot.add(model);
        startLoop();
      },
      undefined,
      () => {
        if (!disposed) setWebglFailed(true);
      },
    );

    const handleVisibilityChange = () => {
      isPageVisible = !document.hidden;
      if (isPageVisible) {
        startLoop();
      } else {
        stopLoop();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        const nextVisible = Boolean(entry?.isIntersecting);
        if (nextVisible === isVisible) return;
        isVisible = nextVisible;
        if (isVisible) {
          startLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.01 },
    );
    intersectionObserver.observe(container);

    const handleContainerWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const step = Math.sign(e.deltaY) * 0.45;
      applyZoomTarget(orbitRef.current.targetDistance + step);
    };
    container.addEventListener('wheel', handleContainerWheel, { passive: false });

    const handleWindowScroll = () => {
      if (isVisible) revealHud();
    };
    window.addEventListener('scroll', handleWindowScroll, { passive: true });
    revealHud();

    return () => {
      disposed = true;
      wakeLoopRef.current = null;
      if (hudTimerRef.current !== null) {
        window.clearTimeout(hudTimerRef.current);
        hudTimerRef.current = null;
      }
      window.removeEventListener('scroll', handleWindowScroll);
      container.removeEventListener('wheel', handleContainerWheel);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      stopLoop();

      if (loadedModel) {
        disposeObject3D(loadedModel);
      }
      shadowPlane.geometry.dispose();
      (shadowPlane.material as THREE.Material).dispose();
      shadowTex.dispose();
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

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pointers = activePointersRef.current;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType !== 'touch') {
      e.currentTarget.setPointerCapture(e.pointerId);
    }

    const orb = orbitRef.current;
    orb.lastPointerTime = performance.now();
    revealHud(true);

    if (pointers.size === 2) {
      const [p1, p2] = Array.from(pointers.values());
      pinchStartDistRef.current = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      pinchStartCamZRef.current = orb.targetDistance;
      orb.dragging = false;
    } else if (pointers.size === 1) {
      orb.dragging = true;
      orb.lastX = e.clientX;
      orb.lastY = e.clientY;
    }
    wakeLoopRef.current?.();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pointers = activePointersRef.current;
    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointers.size === 2 && pinchStartDistRef.current) {
      const [p1, p2] = Array.from(pointers.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (dist > 0) {
        const ratio = pinchStartDistRef.current / dist;
        applyZoomTarget(pinchStartCamZRef.current * ratio);
      }
      return;
    }

    const orb = orbitRef.current;
    if (!orb.dragging) return;
    const dx = e.clientX - orb.lastX;
    const dy = e.clientY - orb.lastY;
    orb.lastX = e.clientX;
    orb.lastY = e.clientY;
    orb.lastPointerTime = performance.now();

    orb.targetYaw += dx * 0.012;
    orb.targetPitch = Math.max(-1.18, Math.min(0.95, orb.targetPitch + dy * 0.01));
    wakeLoopRef.current?.();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const pointers = activePointersRef.current;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) {
      pinchStartDistRef.current = null;
    }
    if (pointers.size === 0) {
      orbitRef.current.dragging = false;
      revealHud();
    }
    orbitRef.current.lastPointerTime = performance.now();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handlePanPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    panDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    revealHud(true);
    const rect = panRailRef.current?.getBoundingClientRect();
    if (rect && rect.height > 0) {
      applyPanFromRatio((e.clientY - rect.top) / rect.height);
    }
  };

  const handlePanPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panDraggingRef.current) return;
    e.stopPropagation();
    const rect = panRailRef.current?.getBoundingClientRect();
    if (rect && rect.height > 0) {
      applyPanFromRatio((e.clientY - rect.top) / rect.height);
    }
  };

  const handlePanPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panDraggingRef.current) return;
    e.stopPropagation();
    panDraggingRef.current = false;
    revealHud();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleDoubleClick = () => {
    const zoomedIn = orbitRef.current.targetDistance < DEFAULT_CAM_Z - 0.5;
    applyZoomTarget(zoomedIn ? DEFAULT_CAM_Z : 3.4);
  };

  const handleResetView = () => {
    orbitRef.current.targetYaw = 0.36;
    orbitRef.current.targetPitch = 0.08;
    orbitRef.current.targetPanY = 0;
    setPanRatio(0.5);
    applyZoomTarget(DEFAULT_CAM_Z);
  };

  return (
    <div className="relative flex w-full max-w-[440px] flex-col items-center">
      {/* Nameplate on top of the robot */}
      <div className="mb-0.5 flex flex-col items-center text-center sm:mb-1">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.16em] backdrop-blur-xs sm:px-3 sm:text-[10px] ${
            darkMode
              ? 'border-[#38bdf8]/35 bg-[#11151e]/80 text-[#38bdf8]'
              : 'border-[#2563EB]/30 bg-[#F7F7F5] text-[#1D4ED8]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${darkMode ? 'bg-[#38bdf8]' : 'bg-[#2563EB]'}`}
          />
          EROBOT · 17-DOF HUMANOID
        </span>
        <h2
          className={`mt-1 font-display text-base font-semibold tracking-[0.06em] sm:mt-1.5 sm:text-xl ${
            darkMode ? 'text-[#e9edf5]' : 'text-[#05070B]'
          }`}
        >
          YANSHEE ROBOT
        </h2>
      </div>

      {/* Clean, Uncluttered 3D Spherical Orbit Viewport */}
      <div
        ref={mountRef}
        data-pan-y-canvas
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        role="img"
        aria-label="Interactive 3D Yanshee Humanoid Robot — drag to rotate, pinch or use zoom controls to zoom"
        style={{ touchAction: 'pan-y' }}
        className="relative h-[clamp(210px,33dvh,320px)] w-full cursor-grab select-none active:cursor-grabbing sm:h-[360px] lg:h-[420px]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 -z-10 rounded-full bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.16),rgba(240,90,26,0.08)_48%,transparent_75%)]"
        />

        {!webglFailed && (
          <>
            {/* Finger-friendly vertical pan scrollbar when zoomed in (inspect head -> feet) */}
            {zoomPct > 100 && (
              <div
                ref={panRailRef}
                role="slider"
                aria-label="Pan zoomed robot view vertically from head to feet"
                aria-orientation="vertical"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(panRatio * 100)}
                onPointerDown={handlePanPointerDown}
                onPointerMove={handlePanPointerMove}
                onPointerUp={handlePanPointerUp}
                onPointerCancel={handlePanPointerUp}
                onDoubleClick={(e) => e.stopPropagation()}
                style={{ touchAction: 'none' }}
                className={`absolute right-1 top-1/2 z-10 flex h-52 w-11 -translate-y-1/2 cursor-ns-resize items-center justify-center rounded-full transition-opacity duration-300 ${
                  hudVisible ? 'opacity-85' : 'pointer-events-none opacity-0'
                }`}
              >
                {/* Wide visible track rail */}
                <div className="relative h-full w-3 rounded-full border border-[#38bdf8]/35 bg-[#11151e]/75 backdrop-blur-xs">
                  {/* Large finger-clickable thumb */}
                  <div
                    style={{ top: `calc(${panRatio * 100}% - 22px)` }}
                    className="absolute left-1/2 flex h-11 w-9 -translate-x-1/2 flex-col items-center justify-center gap-1 rounded-full border border-[#38bdf8]/70 bg-[#14223b]/95 shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
                  >
                    <span className="h-0.5 w-3.5 rounded-full bg-[#93c5fd]" />
                    <span className="h-0.5 w-3.5 rounded-full bg-[#f97316]" />
                    <span className="h-0.5 w-3.5 rounded-full bg-[#93c5fd]" />
                  </div>
                </div>
              </div>
            )}

            {/* Auto-hiding semi-translucent zoom pill (fades after 1.5s, reappears on tap/scroll) */}
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                revealHud();
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              className={`absolute bottom-2 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-[#38bdf8]/35 bg-[#11151e]/65 px-2 py-1 backdrop-blur-xs transition-opacity duration-300 ${
                hudVisible ? 'opacity-85' : 'pointer-events-none opacity-0'
              }`}
            >
              <button
                type="button"
                onClick={() => applyZoomTarget(orbitRef.current.targetDistance + ZOOM_STEP)}
                disabled={orbitRef.current.targetDistance >= MAX_CAM_Z - 0.05}
                aria-label="Zoom out"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-white disabled:opacity-35"
              >
                <ZoomOut className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <span className="min-w-[2.75rem] text-center font-mono text-[11px] tabular-nums text-[#e9edf5]">
                {zoomPct}%
              </span>
              <button
                type="button"
                onClick={() => applyZoomTarget(orbitRef.current.targetDistance - ZOOM_STEP)}
                disabled={orbitRef.current.targetDistance <= MIN_CAM_Z + 0.05}
                aria-label="Zoom in"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-white disabled:opacity-35"
              >
                <ZoomIn className="h-4 w-4" strokeWidth={1.75} />
              </button>
              {zoomPct !== 100 && (
                <button
                  type="button"
                  onClick={handleResetView}
                  aria-label="Reset robot view"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#38bdf8] transition-colors hover:bg-white/10"
                >
                  <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </>
        )}

        {webglFailed && (
          <div className="flex h-full w-full items-center justify-center rounded-2xl border border-white/15 bg-[#181e2b]/80 p-6 text-center text-sm text-[#a5b0c2]">
            Yanshee 17-DOF Humanoid Robot
          </div>
        )}
      </div>
    </div>
  );
}
