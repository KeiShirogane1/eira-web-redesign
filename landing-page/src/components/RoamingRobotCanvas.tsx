import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface RoamingRobotCanvasProps {
  darkMode: boolean;
  suppressedSectionIds?: string[];
}

const DEFAULT_SUPPRESSED_SECTION_IDS: readonly string[] = [
  'hero',
  'editorial-reel',
  'fleet',
  'lab',
  'contact',
  'finale',
];

type RoamingRobotId =
  | 'linebot'
  | 'soccerbot'
  | 'megasumo'
  | 'mazebot'
  | 'archery'
  | 'yanshee';

interface RoamingRobotSpec {
  id: RoamingRobotId;
  path: string;
  targetSize: number;
  isWheeled: boolean;
  isHumanoid?: boolean;
  desktopOnly?: boolean;
  midScrollP: number;
}

const ROAMING_ROBOT_SPECS: readonly RoamingRobotSpec[] = [
  {
    id: 'linebot',
    path: 'robots/e-linebot-v1.glb',
    targetSize: 1.54,
    isWheeled: true,
    midScrollP: 0.16,
  },
  {
    id: 'soccerbot',
    path: 'robots/e-soccerbot-v1.glb',
    targetSize: 1.48,
    isWheeled: true,
    midScrollP: 0.18,
  },
  {
    id: 'megasumo',
    path: 'robots/e-mega-sumo-v1.glb',
    targetSize: 1.54,
    isWheeled: true,
    midScrollP: 0.49,
  },
  {
    id: 'mazebot',
    path: 'robots/e-mazebot-v1.glb',
    targetSize: 1.46,
    isWheeled: true,
    midScrollP: 0.51,
  },
  {
    id: 'archery',
    path: 'robots/e-archery-v1.glb',
    targetSize: 1.56,
    isWheeled: false,
    midScrollP: 0.74,
  },
  {
    id: 'yanshee',
    path: 'yanshee/yanshee-robot.glb',
    targetSize: 1.62,
    isWheeled: false,
    isHumanoid: true,
    desktopOnly: true,
    midScrollP: 0.54,
  },
] as const;

interface WheelSpinHandle {
  obj: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  radius: number;
}

interface HumanoidJoints {
  head: THREE.Object3D | null;
  armL: THREE.Object3D | null;
  armR: THREE.Object3D | null;
  headBaseY: number;
  armLBaseX: number;
  armRBaseX: number;
}

interface LoadedRobotRig {
  wrapper: THREE.Group;
  shadowMat: THREE.MeshBasicMaterial;
  wheels: WheelSpinHandle[];
  joints?: HumanoidJoints;
}

type MobileCorner = 'upper-right' | 'lower-left';

interface MobileSlotSpec {
  id: Exclude<RoamingRobotId, 'yanshee'>;
  corner: MobileCorner;
  start: number;
  fadeIn: number;
  fadeOut: number;
  end: number;
}

// Single alternating sleek corner robots on phones (320px-767px), avoiding top-left logo & bottom-right chat FAB
const MOBILE_CORNER_SLOTS: readonly MobileSlotSpec[] = [
  { id: 'linebot', corner: 'upper-right', start: 0.055, fadeIn: 0.080, fadeOut: 0.160, end: 0.180 },
  { id: 'soccerbot', corner: 'lower-left', start: 0.175, fadeIn: 0.195, fadeOut: 0.260, end: 0.285 },
  { id: 'megasumo', corner: 'lower-left', start: 0.355, fadeIn: 0.380, fadeOut: 0.480, end: 0.502 },
  { id: 'mazebot', corner: 'upper-right', start: 0.498, fadeIn: 0.520, fadeOut: 0.610, end: 0.635 },
  { id: 'archery', corner: 'lower-left', start: 0.635, fadeIn: 0.658, fadeOut: 0.742, end: 0.765 },
  { id: 'linebot', corner: 'upper-right', start: 0.760, fadeIn: 0.782, fadeOut: 0.842, end: 0.868 },
] as const;

const CAMERA_FOV_DEG = 36;
const CAMERA_Z_WIDESCREEN = 7.8;
const CAMERA_Y = 0.2;
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV_DEG * 0.5));

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function bandEnvelope(
  p: number,
  start: number,
  fadeIn: number,
  fadeOut: number,
  end: number,
): number {
  return smoothstep(start, fadeIn, p) * (1 - smoothstep(fadeOut, end, p));
}

function getResponsiveCameraZ(viewportW: number): number {
  if (viewportW >= 1680) return CAMERA_Z_WIDESCREEN;
  if (viewportW >= 1280) {
    return lerp(8.35, CAMERA_Z_WIDESCREEN, (viewportW - 1280) / 400);
  }
  if (viewportW >= 768) {
    return lerp(9.0, 8.35, (viewportW - 768) / 512);
  }
  return 9.8;
}

function getTargetDpr(viewportW: number): number {
  const nativeDpr = window.devicePixelRatio || 1;
  return viewportW < 768 ? Math.min(nativeDpr, 1.25) : Math.min(nativeDpr, 1.45);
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
  for (let i = 0; i < toRemove.length; i++) {
    const node = toRemove[i];
    node.parent?.remove(node);
    disposeObject3D(node);
  }
  root.updateMatrixWorld(true);
}

function tuneHumanoidMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      if (/visor|glass/i.test(m.name)) {
        m.color.setHex(0x05070c);
        m.roughness = 0.08;
        m.envMapIntensity = 0.55;
        m.needsUpdate = true;
      } else if (/aluminum|silver/i.test(m.name)) {
        m.metalness = 0.8;
        m.roughness = 0.28;
        m.envMapIntensity = 1.12;
        m.needsUpdate = true;
      }
    }
  });
}

function disposeMaterial(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial & {
    specularMap?: THREE.Texture | null;
    clearcoatMap?: THREE.Texture | null;
    clearcoatRoughnessMap?: THREE.Texture | null;
    clearcoatNormalMap?: THREE.Texture | null;
  };
  const textures: (THREE.Texture | null | undefined)[] = [
    std.map,
    std.normalMap,
    std.roughnessMap,
    std.metalnessMap,
    std.emissiveMap,
    std.aoMap,
    std.bumpMap,
    std.alphaMap,
    std.lightMap,
    std.specularMap,
    std.clearcoatMap,
    std.clearcoatRoughnessMap,
    std.clearcoatNormalMap,
  ];
  for (let i = 0; i < textures.length; i++) {
    textures[i]?.dispose();
  }
  mat.dispose();
}

function disposeObject3D(root: THREE.Object3D): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry && !seenGeos.has(obj.geometry)) {
      seenGeos.add(obj.geometry);
      obj.geometry.dispose();
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (m && !seenMats.has(m)) {
        seenMats.add(m);
        disposeMaterial(m);
      }
    }
  });
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 118);
    grad.addColorStop(0, 'rgba(6, 10, 18, 0.36)');
    grad.addColorStop(0.48, 'rgba(6, 10, 18, 0.14)');
    grad.addColorStop(1, 'rgba(6, 10, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getDocumentScrollProgress(): number {
  const docEl = document.documentElement;
  const body = document.body;
  const docH = Math.max(
    docEl.scrollHeight,
    body ? body.scrollHeight : 0,
    window.innerHeight,
  );
  const maxScroll = Math.max(1, docH - window.innerHeight);
  return clamp(window.scrollY / maxScroll, 0, 1);
}

function computeSuppressionVisibility(sectionIds: readonly string[]): number {
  const vh = Math.max(window.innerHeight, 1);
  let maxSuppression = 0;

  for (let i = 0; i < sectionIds.length; i++) {
    const el = document.getElementById(sectionIds[i]);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) continue;
    const overlapPx = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
    if (overlapPx <= 0) continue;

    const overlapRatio = overlapPx / vh;
    const suppression = smoothstep(0.01, 0.10, overlapRatio);
    if (suppression > maxSuppression) {
      maxSuppression = suppression;
    }
    if (maxSuppression >= 0.999) return 0;
  }

  return 1 - maxSuppression;
}

function computeMobileCornerClearance(
  corner: MobileCorner,
  vw: number,
  vh: number,
  obstacleEls: readonly Element[],
): number {
  const boxW = clamp(vw * 0.25, 76, 108);
  const boxH = boxW;
  const pad = 14;
  let zoneLeft: number;
  let zoneRight: number;
  let zoneTop: number;
  let zoneBottom: number;

  if (corner === 'upper-right') {
    const centerY = Math.max(76 + boxH * 0.5, vh * 0.17);
    zoneRight = vw;
    zoneLeft = vw - boxW - 8;
    zoneTop = centerY - boxH * 0.55;
    zoneBottom = centerY + boxH * 0.55;
  } else {
    const centerY = Math.min(vh - 18 - boxH * 0.5, vh * 0.85);
    zoneLeft = 0;
    zoneRight = boxW + 8;
    zoneTop = centerY - boxH * 0.55;
    zoneBottom = centerY + boxH * 0.55;
  }

  for (let i = 0; i < obstacleEls.length; i++) {
    const rect = obstacleEls[i].getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) continue;
    if (rect.bottom < 0 || rect.top > vh) continue;
    // Skip full-viewport structural containers so only real cards/badges/text/CTAs trigger clearance
    if (rect.width > vw * 0.96 && rect.height > vh * 0.62) continue;

    const overlaps =
      rect.right + pad > zoneLeft &&
      rect.left - pad < zoneRight &&
      rect.bottom + pad > zoneTop &&
      rect.top - pad < zoneBottom;
    if (overlaps) {
      return 0;
    }
  }

  return 1;
}

export function RoamingRobotCanvas({
  darkMode,
  suppressedSectionIds,
}: RoamingRobotCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const darkModeRef = useRef<boolean>(darkMode);
  const suppressedIdsRef = useRef<readonly string[]>(
    suppressedSectionIds ?? DEFAULT_SUPPRESSED_SECTION_IDS,
  );
  const wakeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    darkModeRef.current = darkMode;
    wakeRef.current?.();
  }, [darkMode]);

  useEffect(() => {
    suppressedIdsRef.current = suppressedSectionIds ?? DEFAULT_SUPPRESSED_SECTION_IDS;
    wakeRef.current?.();
  }, [suppressedSectionIds]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof window === 'undefined') return;

    let disposed = false;
    let rafId = 0;
    let envTimerId: number | null = null;
    const loadTimers: number[] = [];

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = reducedMotionQuery.matches;
    let isPageVisible = !document.hidden;
    let isCanvasInView = true;
    let isContextLost = false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      host.style.opacity = '0';
      return;
    }

    const initW = Math.max(host.clientWidth || window.innerWidth, 320);
    const initH = Math.max(host.clientHeight || window.innerHeight, 320);
    let activeCameraZ = getResponsiveCameraZ(initW);

    renderer.setPixelRatio(getTargetDpr(initW));
    renderer.setSize(initW, initH, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = darkModeRef.current ? 1.10 : 1.03;

    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.pointerEvents = 'none';

    host.innerHTML = '';
    host.appendChild(renderer.domElement);
    host.style.opacity = '0';

    const scene = new THREE.Scene();
    let envTarget: THREE.WebGLRenderTarget | null = null;

    envTimerId = window.setTimeout(() => {
      if (disposed || isContextLost) return;
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const roomEnv = new RoomEnvironment();
        envTarget = pmrem.fromScene(roomEnv, 0.04);
        scene.environment = envTarget.texture;
        roomEnv.dispose();
        pmrem.dispose();
        wakeLoop();
      } catch {
        // Directional studio lights remain active as fallback
      }
    }, 90);

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, initW / initH, 0.1, 45);
    camera.position.set(0, CAMERA_Y, activeCameraZ);
    camera.lookAt(0, 0, 0);

    // Bilateral 4-Point Studio Rig with key, cool fill & opposing Erovoutika #F05A1A / #38BDF8 rim lights
    const ambientLight = new THREE.AmbientLight(0xffffff, darkModeRef.current ? 0.54 : 0.68);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, darkModeRef.current ? 1.50 : 1.58);
    keyLight.position.set(2.8, 5.2, 5.4);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, darkModeRef.current ? 0.78 : 0.66);
    fillLight.position.set(-4.2, 2.4, 4.0);
    scene.add(fillLight);

    const orangeRim = new THREE.DirectionalLight(0xf05a1a, darkModeRef.current ? 1.65 : 1.24);
    orangeRim.position.set(-3.8, 2.4, -3.4);
    scene.add(orangeRim);

    const cyanRim = new THREE.DirectionalLight(0x38bdf8, darkModeRef.current ? 1.48 : 1.12);
    cyanRim.position.set(3.8, -0.4, -3.4);
    scene.add(cyanRim);

    const shadowTex = createContactShadowTexture();
    const sharedShadowGeo = new THREE.PlaneGeometry(1, 1);

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);

    const rigs = new Map<RoamingRobotId, LoadedRobotRig>();
    const requestedIds = new Set<RoamingRobotId>();
    const loadedSceneRoots: THREE.Object3D[] = [];

    const loadRobotSpec = (spec: RoamingRobotSpec) => {
      if (disposed || requestedIds.has(spec.id)) return;
      requestedIds.add(spec.id);

      gltfLoader.load(
        `${import.meta.env.BASE_URL}${spec.path}`,
        (gltf) => {
          const model = gltf.scene;
          if (disposed) {
            disposeObject3D(model);
            return;
          }

          // Strip baked Studio_Floor / ground / backdrop meshes BEFORE Box3 normalization
          stripBakedFloorMeshes(model);

          if (spec.isHumanoid) {
            tuneHumanoidMaterials(model);
          }

          const rawBox = new THREE.Box3().setFromObject(model);
          const rawSize = new THREE.Vector3();
          rawBox.getSize(rawSize);
          const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
          const normScale = spec.targetSize / maxDim;
          model.scale.setScalar(normScale);
          model.updateMatrixWorld(true);

          const wheels: WheelSpinHandle[] = [];
          if (spec.isWheeled) {
            model.traverse((obj) => {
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
                    radius: Math.max(0.05, wheelDiam * 0.5 * normScale),
                  });
                }
              }
            });
          }

          let joints: HumanoidJoints | undefined;
          if (spec.isHumanoid) {
            const head = model.getObjectByName('Head') ?? null;
            const armL = model.getObjectByName('Arm_L') ?? null;
            const armR = model.getObjectByName('Arm_R') ?? null;
            joints = {
              head,
              armL,
              armR,
              headBaseY: head ? head.rotation.y : 0,
              armLBaseX: armL ? armL.rotation.x : 0,
              armRBaseX: armR ? armR.rotation.x : 0,
            };
          }

          const normBox = new THREE.Box3().setFromObject(model);
          const normCenter = new THREE.Vector3();
          const finalSize = new THREE.Vector3();
          normBox.getCenter(normCenter);
          normBox.getSize(finalSize);
          // Center around local origin so pitch, yaw, roll & 360° spins pivot cleanly
          model.position.set(-normCenter.x, -normCenter.y, -normCenter.z);

          const wrapper = new THREE.Group();
          wrapper.visible = false;
          wrapper.add(model);

          // Per-robot soft contact shadow sized to each robot's normalized X/Z footprint
          const shadowMat = new THREE.MeshBasicMaterial({
            map: shadowTex,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          const shadowDisc = new THREE.Mesh(sharedShadowGeo, shadowMat);
          shadowDisc.rotation.x = -Math.PI * 0.5;
          shadowDisc.scale.set(
            Math.max(0.75, finalSize.x * 1.38),
            Math.max(0.75, finalSize.z * 1.38),
            1,
          );
          shadowDisc.position.set(0, -finalSize.y * 0.5 - 0.03, 0);
          wrapper.add(shadowDisc);

          scene.add(wrapper);
          loadedSceneRoots.push(model);
          rigs.set(spec.id, { wrapper, shadowMat, wheels, joints });
          wakeLoop();
        },
        undefined,
        () => {
          // Graceful no-op if an individual GLB fails to fetch
        },
      );
    };

    // Motion & state accumulators (zero React setState inside rAF / listeners)
    const initialP = getDocumentScrollProgress();
    let viewportW = initW;
    let viewportH = initH;
    let rawP = initialP;
    let smoothP = initialP;
    let prevSmoothP = initialP;
    let velSmoothed = 0;
    let targetPtrX = 0;
    let targetPtrY = 0;
    let smoothPtrX = 0;
    let smoothPtrY = 0;
    let suppressionVis = computeSuppressionVisibility(suppressedIdsRef.current);
    let mobileCtaClearance = 1;
    let lastMobileCtaCheckTime = 0;
    let lastMobileCornerChecked: MobileCorner | null = null;
    let cachedMobileInteractives: Element[] = [];
    let lastInteractiveCacheTime = 0;
    let lastScrollActivityTime = performance.now();
    let curOpacity = 0;
    let darkBlend = darkModeRef.current ? 1 : 0;
    let lastTimestamp = 0;
    let elapsed = 0;
    let metricsDirty = true;

    const refreshMobileObstacleCache = (now: number) => {
      if (now - lastInteractiveCacheTime < 1500 && cachedMobileInteractives.length > 0) {
        return;
      }
      lastInteractiveCacheTime = now;
      const root = document.getElementById('main-content') ?? document.body;
      if (!root) {
        cachedMobileInteractives = [];
        return;
      }
      const candidates = root.querySelectorAll(
        'button, a[href], input, select, textarea, [role="button"], article, [data-card], h1, h2, h3, h4, p, li, span',
      );
      const filtered: Element[] = [];
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        if (el.tagName === 'SPAN') {
          if (!el.textContent || el.textContent.trim().length === 0) continue;
          if (el.children.length > 1) continue;
        }
        filtered.push(el);
      }
      cachedMobileInteractives = filtered;
    };

    const ensureModelsLoaded = () => {
      if (disposed || prefersReducedMotion) return;
      const isPhoneViewport = viewportW < 768;
      const startP = getDocumentScrollProgress();
      const eligibleSpecs = ROAMING_ROBOT_SPECS.filter(
        (spec) => !requestedIds.has(spec.id) && (!spec.desktopOnly || !isPhoneViewport),
      );
      if (eligibleSpecs.length === 0) return;

      const sortedSpecs = [...eligibleSpecs].sort((a, b) => {
        if (Boolean(a.desktopOnly) !== Boolean(b.desktopOnly)) {
          return a.desktopOnly ? 1 : -1;
        }
        return Math.abs(a.midScrollP - startP) - Math.abs(b.midScrollP - startP);
      });

      const baseDelay = isPhoneViewport ? 180 : 0;
      const stepDelay = isPhoneViewport ? 160 : 85;
      sortedSpecs.forEach((spec, idx) => {
        const delay = baseDelay + idx * stepDelay;
        if (delay === 0) {
          loadRobotSpec(spec);
        } else {
          const tid = window.setTimeout(() => loadRobotSpec(spec), delay);
          loadTimers.push(tid);
        }
      });
    };

    ensureModelsLoaded();

    const setWheelTravel = (rig: LoadedRobotRig, travel: number) => {
      for (let i = 0; i < rig.wheels.length; i++) {
        const w = rig.wheels[i];
        // Local -Z is nose-forward on wheeled Erovoutika GLBs; negative rotation rolls forward
        w.obj.rotation[w.axis] = -(travel / w.radius);
      }
    };

    const getFrustumHalfExtents = (z: number) => {
      const dist = Math.max(0.5, activeCameraZ - z);
      const halfH = dist * TAN_HALF_FOV;
      const halfW = halfH * camera.aspect;
      return { halfW, halfH };
    };

    const hideAllRigs = () => {
      rigs.forEach((rig) => {
        rig.wrapper.visible = false;
      });
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastTimestamp = 0;
    };

    const updateFrame = (now: number) => {
      rafId = 0;
      if (disposed || prefersReducedMotion || !isPageVisible || !isCanvasInView || isContextLost) {
        host.style.opacity = '0';
        return;
      }

      const dt = lastTimestamp > 0 ? Math.min((now - lastTimestamp) / 1000, 0.05) : 1 / 60;
      lastTimestamp = now;
      elapsed += dt;

      const isPhone = viewportW < 768;
      const isTablet = viewportW >= 768 && viewportW < 1280;

      const wasMetricsDirty = metricsDirty;
      if (metricsDirty) {
        rawP = getDocumentScrollProgress();
        suppressionVis = computeSuppressionVisibility(suppressedIdsRef.current);
        metricsDirty = false;
      }

      // Frame-rate-independent damped scroll spring (~0.085 per frame at 60fps)
      const springAlpha = 1 - Math.exp(-dt * 5.33);
      prevSmoothP = smoothP;
      smoothP += (rawP - smoothP) * springAlpha;
      const instantVel = (smoothP - prevSmoothP) / Math.max(dt, 1 / 120);
      const velAlpha = 1 - Math.exp(-dt * 8.0);
      velSmoothed += (instantVel - velSmoothed) * velAlpha;

      // Silky spring-lerped pointer parallax for interactive 3D camera depth
      const ptrAlpha = 1 - Math.exp(-dt * 5.8);
      smoothPtrX += (targetPtrX - smoothPtrX) * ptrAlpha;
      smoothPtrY += (targetPtrY - smoothPtrY) * ptrAlpha;

      // Smooth dark/light studio lighting adaptation without recreating WebGL context
      const targetDark = darkModeRef.current ? 1 : 0;
      darkBlend += (targetDark - darkBlend) * (1 - Math.exp(-dt * 6.0));
      ambientLight.intensity = lerp(0.68, 0.54, darkBlend);
      keyLight.intensity = lerp(1.58, 1.50, darkBlend);
      fillLight.intensity = lerp(0.66, 0.78, darkBlend);
      orangeRim.intensity = lerp(1.24, 1.65, darkBlend);
      cyanRim.intensity = lerp(1.12, 1.48, darkBlend);
      renderer.toneMappingExposure = lerp(1.03, 1.10, darkBlend);

      const p = smoothP;
      const shadowBaseOp = lerp(0.14, 0.22, darkBlend);

      // Apply camera position + interactive mouse parallax depth (±0.28 world units on widescreen, ±0.06 rad)
      const parallaxStrength = isPhone
        ? 0
        : isTablet
          ? 0.45
          : viewportW < 1680
            ? 0.72
            : 1.0;
      const camPanX = smoothPtrX * 0.28 * parallaxStrength;
      const camPanY = smoothPtrY * 0.22 * parallaxStrength;
      camera.position.set(camPanX, CAMERA_Y + camPanY, activeCameraZ);
      camera.lookAt(0, 0, 0);
      if (parallaxStrength > 0) {
        camera.rotation.y += smoothPtrX * 0.022 * parallaxStrength;
        camera.rotation.x += -smoothPtrY * 0.024 * parallaxStrength;
        camera.rotation.z += -smoothPtrX * 0.016 * parallaxStrength;
      }

      // =========================================================================
      // MOBILE PHONE MODE (320px-767px, Android & iOS):
      // Single alternating sleek corner cruiser (0.28-0.34x scale, |xNorm| >= 0.87,
      // opacity <= 0.42) with strict card, badge, headline & CTA avoidance.
      // =========================================================================
      if (isPhone) {
        let activeSlot: MobileSlotSpec | null = null;
        let activeSlotEnv = 0;

        for (let i = 0; i < MOBILE_CORNER_SLOTS.length; i++) {
          const slot = MOBILE_CORNER_SLOTS[i];
          const env = bandEnvelope(p, slot.start, slot.fadeIn, slot.fadeOut, slot.end);
          if (env > activeSlotEnv) {
            activeSlotEnv = env;
            activeSlot = slot;
          }
        }

        if (activeSlot && activeSlotEnv > 0.005) {
          if (
            wasMetricsDirty ||
            activeSlot.corner !== lastMobileCornerChecked ||
            now - lastMobileCtaCheckTime >= 90
          ) {
            lastMobileCtaCheckTime = now;
            lastMobileCornerChecked = activeSlot.corner;
            refreshMobileObstacleCache(now);
            mobileCtaClearance = computeMobileCornerClearance(
              activeSlot.corner,
              viewportW,
              viewportH,
              cachedMobileInteractives,
            );
          }
        } else {
          mobileCtaClearance = 0;
          lastMobileCornerChecked = null;
        }

        const activeRig = activeSlot ? rigs.get(activeSlot.id) : undefined;
        const msSinceScroll = now - lastScrollActivityTime;
        const motionBoost =
          msSinceScroll < 1400
            ? 1.0
            : lerp(1.0, 0.35, clamp((msSinceScroll - 1400) / 1100, 0, 1));
        const mobileMaxOpacity = 0.42 * motionBoost;
        const targetOpacity =
          activeRig && activeSlot && activeSlotEnv > 0.005
            ? activeSlotEnv * suppressionVis * mobileCtaClearance * mobileMaxOpacity
            : 0;

        if (
          (suppressionVis <= 0.001 || mobileCtaClearance <= 0.001) &&
          (Math.abs(rawP - smoothP) > 0.012 || curOpacity < 0.14)
        ) {
          curOpacity = 0;
        } else {
          const fadeRate = targetOpacity < curOpacity ? 28.0 : 8.0;
          curOpacity += (targetOpacity - curOpacity) * (1 - Math.exp(-dt * fadeRate));
        }

        if (curOpacity < 0.004 && targetOpacity < 0.004) {
          curOpacity = 0;
          host.style.opacity = '0';
          hideAllRigs();
          const settled =
            Math.abs(rawP - smoothP) < 0.00025 &&
            Math.abs(velSmoothed) < 0.001 &&
            Math.abs(targetDark - darkBlend) < 0.005;
          if (!settled) {
            rafId = window.requestAnimationFrame(updateFrame);
          } else {
            lastTimestamp = 0;
          }
          return;
        }

        host.style.opacity = curOpacity.toFixed(3);
        hideAllRigs();

        if (activeSlot && activeRig && activeSlotEnv > 0.005) {
          activeRig.wrapper.visible = true;
          const span = Math.max(0.01, activeSlot.end - activeSlot.start);
          const u = clamp((p - activeSlot.start) / span, 0, 1);
          const arc = Math.sin(u * Math.PI);
          const mobileScaleBase = lerp(0.28, 0.34, clamp((viewportW - 320) / 447, 0, 1));
          const scaleFactor = mobileScaleBase * lerp(0.78, 1.0, activeSlotEnv);
          const bob = Math.sin(elapsed * 1.45) * 0.025;

          const z = -0.35 + arc * 0.45;
          const { halfW, halfH } = getFrustumHalfExtents(z);
          const edgeSlide = smoothstep(0, 0.75, activeSlotEnv);

          if (activeSlot.corner === 'upper-right') {
            activeRig.wrapper.position.set(
              lerp(1.18, 0.91 - arc * 0.04, edgeSlide) * halfW,
              (0.66 + Math.sin(u * Math.PI) * 0.03) * halfH + bob,
              z,
            );
            activeRig.wrapper.rotation.set(
              0.22 + clamp(-velSmoothed * 1.4, -0.22, 0.22),
              Math.PI * 0.35 - u * Math.PI * 1.55,
              clamp(velSmoothed * 1.8, -0.22, 0.22),
            );
          } else {
            activeRig.wrapper.position.set(
              -lerp(1.18, 0.91 - arc * 0.04, edgeSlide) * halfW,
              (-0.70 + Math.sin(u * Math.PI) * 0.04) * halfH + bob,
              z,
            );
            activeRig.wrapper.rotation.set(
              0.24 + clamp(-velSmoothed * 1.4, -0.22, 0.22),
              -Math.PI * 0.35 + u * Math.PI * 1.55,
              clamp(-velSmoothed * 1.8, -0.22, 0.22),
            );
          }

          activeRig.wrapper.scale.setScalar(scaleFactor);
          activeRig.shadowMat.opacity = shadowBaseOp * activeSlotEnv * 0.72;
          if (activeRig.wheels.length > 0) {
            setWheelTravel(activeRig, u * 14.0);
          }
        }

        renderer.render(scene, camera);
        rafId = window.requestAnimationFrame(updateFrame);
        return;
      }

      // =========================================================================
      // DESKTOP & TABLET BILATERAL CINEMA MODE (768px -> 1920px+):
      // Simultaneous LEFT + RIGHT outer-corridor 3D flanks + gap-aligned Yanshee sweeps
      // =========================================================================
      // Proportional scale calibrated so flanks frame outer cinema edges with zero headline/card occlusion:
      // ~0.46-0.55x on tablets (768-1279), ~0.68x at 1440px, 0.86x at 1920px+ (with portrait aspect guard)
      const baseResponsiveScale = isTablet
        ? lerp(0.46, 0.56, (viewportW - 768) / 512)
        : viewportW < 1920
          ? lerp(0.62, 0.86, (viewportW - 1280) / 640)
          : 0.86;
      const aspectComp = camera.aspect < 1.15 ? clamp(camera.aspect / 1.15, 0.58, 1.0) : 1.0;
      const responsiveScale = baseResponsiveScale * aspectComp;

      // Push bilateral corridors cleanly into the outer margins on 768px-1680px so central cards stay 100% clear
      const corridorPush =
        viewportW >= 1760
          ? 0
          : viewportW >= 1280
            ? lerp(0.085, 0, (viewportW - 1280) / 480)
            : lerp(0.10, 0.085, (viewportW - 768) / 512);

      // Foreground diagonal movie sweeps (Yanshee placed strictly in cross-fade transition gaps)
      const envSweep1 = bandEnvelope(p, 0.268, 0.288, 0.326, 0.352);
      const envSweep2 = bandEnvelope(p, 0.610, 0.626, 0.646, 0.664);
      const envYanshee = Math.max(envSweep1, envSweep2);

      // Attenuate flank bands whenever Yanshee sweeps so two 3D rigs never visually stack or collide
      const flankAttenuation = 1 - smoothstep(0.02, 0.35, envYanshee);

      // Bilateral Band Envelopes (0.06 -> 0.868, strictly clear of #finale)
      const envBandA = bandEnvelope(p, 0.055, 0.086, 0.238, 0.270) * flankAttenuation;
      const envBandB = bandEnvelope(p, 0.356, 0.386, 0.584, 0.614) * flankAttenuation;
      const envBandC = bandEnvelope(p, 0.654, 0.680, 0.838, 0.868) * flankAttenuation;

      const activeBandPresence = Math.max(envBandA, envBandB, envBandC, envYanshee);
      const hasVisibleRig =
        (envBandA > 0.005 && (rigs.has('linebot') || rigs.has('soccerbot'))) ||
        (envBandB > 0.005 && (rigs.has('megasumo') || rigs.has('mazebot'))) ||
        (envBandC > 0.005 && (rigs.has('archery') || rigs.has('linebot'))) ||
        (envYanshee > 0.005 && rigs.has('yanshee'));

      const maxOpacity = isTablet ? 0.86 : 0.94;
      const targetOpacity = hasVisibleRig ? activeBandPresence * suppressionVis * maxOpacity : 0;

      // Immediate zero-ghost cut when jumping onto a suppressed interactive section
      if (suppressionVis <= 0.001 && (Math.abs(rawP - smoothP) > 0.015 || curOpacity < 0.12)) {
        curOpacity = 0;
      } else {
        const fadeRate = targetOpacity < curOpacity ? 28.0 : 8.0;
        const opacityAlpha = 1 - Math.exp(-dt * fadeRate);
        curOpacity += (targetOpacity - curOpacity) * opacityAlpha;
      }

      if (curOpacity < 0.004 && targetOpacity < 0.004) {
        curOpacity = 0;
        host.style.opacity = '0';
        hideAllRigs();
        const settled =
          Math.abs(rawP - smoothP) < 0.00025 &&
          Math.abs(velSmoothed) < 0.001 &&
          Math.abs(targetPtrX - smoothPtrX) < 0.002 &&
          Math.abs(targetPtrY - smoothPtrY) < 0.002 &&
          Math.abs(targetDark - darkBlend) < 0.005;
        if (!settled) {
          rafId = window.requestAnimationFrame(updateFrame);
        } else {
          lastTimestamp = 0;
        }
        return;
      }

      host.style.opacity = curOpacity.toFixed(3);
      hideAllRigs();

      // -------------------------------------------------------------------------
      // BAND A (0.055 -> 0.270, Story & Pillars):
      // LEFT FLANK: E-LineBot V1 dives from top-left along outer corridor (z <= 0.60)
      // RIGHT FLANK: E-SoccerBot V1 climbs in exact opposing parallax along outer right
      // -------------------------------------------------------------------------
      const uA = clamp((p - 0.055) / 0.215, 0, 1);
      const arcA = Math.sin(uA * Math.PI);
      const entryA = smoothstep(0, 0.78, envBandA);

      const linebotRig = rigs.get('linebot');
      if (linebotRig && envBandA > 0.005) {
        linebotRig.wrapper.visible = true;
        const z = lerp(-0.85, 0.60, arcA);
        const { halfW, halfH } = getFrustumHalfExtents(z);
        const targetX = clamp(lerp(0.95, 0.90, arcA) + corridorPush, 0.90, 0.995);
        const xNorm = -lerp(1.18, targetX, entryA);
        const bob = Math.sin(elapsed * 1.55) * 0.04;

        linebotRig.wrapper.position.set(
          xNorm * halfW,
          lerp(0.42, -0.34, uA) * halfH + bob,
          z,
        );
        linebotRig.wrapper.scale.setScalar(responsiveScale * 0.95 * lerp(0.72, 1.0, envBandA));
        linebotRig.wrapper.rotation.set(
          0.22 + arcA * 0.14 + clamp(-velSmoothed * 2.0, -0.34, 0.34),
          -Math.PI * 0.44 + Math.sin(uA * Math.PI * 1.8) * 0.38 + clamp(velSmoothed * 2.4, -0.45, 0.45),
          Math.sin(uA * Math.PI * 2) * 0.22 + clamp(-velSmoothed * 2.6, -0.36, 0.36),
        );
        linebotRig.shadowMat.opacity = shadowBaseOp * envBandA;
        setWheelTravel(linebotRig, uA * 22.0);
      }

      const soccerRig = rigs.get('soccerbot');
      if (soccerRig && envBandA > 0.005) {
        soccerRig.wrapper.visible = true;
        const z = lerp(-0.80, 0.56, arcA);
        const { halfW, halfH } = getFrustumHalfExtents(z);
        const targetX = clamp(lerp(0.95, 0.90, arcA) + corridorPush, 0.90, 0.995);
        const xNorm = lerp(1.18, targetX, entryA);
        const bob = Math.sin(elapsed * 1.38 + 1.4) * 0.04;

        soccerRig.wrapper.position.set(
          xNorm * halfW,
          lerp(-0.40, 0.40, uA) * halfH + bob,
          z,
        );
        soccerRig.wrapper.scale.setScalar(responsiveScale * 0.90 * lerp(0.72, 1.0, envBandA));
        soccerRig.wrapper.rotation.set(
          0.24 + arcA * 0.12 + clamp(-velSmoothed * 1.8, -0.28, 0.28),
          Math.PI * 0.46 - uA * Math.PI * 1.65 + clamp(-velSmoothed * 2.0, -0.38, 0.38),
          -Math.sin(uA * Math.PI * 2) * 0.18 + clamp(velSmoothed * 2.2, -0.30, 0.30),
        );
        soccerRig.shadowMat.opacity = shadowBaseOp * envBandA;
        setWheelTravel(soccerRig, uA * 19.0);
      }

      // -------------------------------------------------------------------------
      // BAND B (0.356 -> 0.614, How It Works & Arenas):
      // LEFT FLANK: E-MEGA SUMO V1 charges along outer left margin (z <= 0.65, 360° spin)
      // RIGHT FLANK: ERO-MAZEBOT V1 orbits down outer right corridor (z <= 0.58)
      // -------------------------------------------------------------------------
      const uB = clamp((p - 0.356) / 0.258, 0, 1);
      const arcB = Math.sin(uB * Math.PI);
      const entryB = smoothstep(0, 0.78, envBandB);

      const sumoRig = rigs.get('megasumo');
      if (sumoRig && envBandB > 0.005) {
        sumoRig.wrapper.visible = true;
        const z = lerp(-0.90, 0.65, arcB);
        const { halfW, halfH } = getFrustumHalfExtents(z);
        const targetX = clamp(0.94 - arcB * 0.03 + corridorPush, 0.91, 0.995);
        const xNorm = -lerp(1.18, targetX, entryB);
        const bob = Math.sin(elapsed * 1.25 + 2.2) * 0.04;

        sumoRig.wrapper.position.set(
          xNorm * halfW,
          lerp(0.38, -0.36, uB) * halfH + bob,
          z,
        );
        sumoRig.wrapper.scale.setScalar(responsiveScale * 0.94 * lerp(0.70, 1.0, envBandB));
        sumoRig.wrapper.rotation.set(
          0.26 + arcB * 0.12 + clamp(-velSmoothed * 1.6, -0.26, 0.26),
          -0.42 + uB * Math.PI * 2.18,
          Math.sin(uB * Math.PI * 2) * 0.14 + clamp(-velSmoothed * 2.0, -0.28, 0.28),
        );
        sumoRig.shadowMat.opacity = shadowBaseOp * envBandB;
        setWheelTravel(sumoRig, uB * 24.0);
      }

      const mazeRig = rigs.get('mazebot');
      if (mazeRig && envBandB > 0.005) {
        mazeRig.wrapper.visible = true;
        const thetaB = lerp(-Math.PI * 0.60, Math.PI * 0.95, uB);
        const z = lerp(-0.85, 0.58, arcB);
        const { halfW, halfH } = getFrustumHalfExtents(z);
        const targetX = clamp(0.93 + Math.cos(thetaB) * 0.02 + corridorPush, 0.91, 0.995);
        const xNorm = lerp(1.18, targetX, entryB);
        const bob = Math.sin(elapsed * 1.48 + 3.1) * 0.038;

        mazeRig.wrapper.position.set(
          xNorm * halfW,
          (lerp(-0.36, 0.36, uB) + Math.sin(thetaB) * 0.10) * halfH + bob,
          z,
        );
        mazeRig.wrapper.scale.setScalar(responsiveScale * 0.89 * lerp(0.70, 1.0, envBandB));
        mazeRig.wrapper.rotation.set(
          0.24 + Math.sin(thetaB) * 0.15 + clamp(-velSmoothed * 1.5, -0.24, 0.24),
          0.48 - uB * Math.PI * 2.15,
          Math.cos(thetaB) * 0.14 + clamp(velSmoothed * 1.8, -0.24, 0.24),
        );
        mazeRig.shadowMat.opacity = shadowBaseOp * envBandB;
        setWheelTravel(mazeRig, uB * 20.0);
      }

      // -------------------------------------------------------------------------
      // BAND C (0.654 -> 0.868, Credentials, Catalog & Network):
      // LEFT FLANK: E-Archery V1 rises along outer left edge (aiming diagonally right, z <= 0.58)
      // RIGHT FLANK: E-LineBot V1 banks smoothly down outer right margin (z <= 0.56)
      // Strictly fades out cleanly by scrollP = 0.868 (clear of #finale)
      // -------------------------------------------------------------------------
      const uC = clamp((p - 0.654) / 0.214, 0, 1);
      const arcC = Math.sin(uC * Math.PI);
      const entryC = smoothstep(0, 0.78, envBandC);

      const archeryRig = rigs.get('archery');
      if (archeryRig && envBandC > 0.005) {
        archeryRig.wrapper.visible = true;
        const z = lerp(-0.85, 0.58, arcC);
        const { halfW, halfH } = getFrustumHalfExtents(z);
        const targetX = clamp(0.91 + (1 - arcC) * 0.03 + corridorPush, 0.91, 0.995);
        const xNorm = -lerp(1.18, targetX, entryC);
        const bob = Math.sin(elapsed * 1.32 + 4.0) * 0.038;

        archeryRig.wrapper.position.set(
          xNorm * halfW,
          lerp(-0.40, 0.38, uC) * halfH + bob,
          z,
        );
        archeryRig.wrapper.scale.setScalar(responsiveScale * 0.93 * lerp(0.70, 1.0, envBandC));
        // Oriented diagonally right across the page with poised draw elevation
        archeryRig.wrapper.rotation.set(
          0.22 - uC * 0.16 + clamp(-velSmoothed * 1.3, -0.22, 0.22),
          -Math.PI * 0.32 + Math.sin(uC * Math.PI) * 0.34 + clamp(velSmoothed * 1.6, -0.32, 0.32),
          0.08 - Math.sin(uC * Math.PI) * 0.14 + clamp(-velSmoothed * 1.5, -0.20, 0.20),
        );
        archeryRig.shadowMat.opacity = shadowBaseOp * envBandC;
      }

      if (linebotRig && envBandC > 0.005) {
        linebotRig.wrapper.visible = true;
        const z = lerp(-0.82, 0.56, arcC);
        const { halfW, halfH } = getFrustumHalfExtents(z);
        const targetX = clamp(0.91 + (1 - arcC) * 0.03 + corridorPush, 0.91, 0.995);
        const xNorm = lerp(1.18, targetX, entryC);
        const bob = Math.sin(elapsed * 1.52 + 0.8) * 0.038;

        linebotRig.wrapper.position.set(
          xNorm * halfW,
          lerp(0.40, -0.38, uC) * halfH + bob,
          z,
        );
        linebotRig.wrapper.scale.setScalar(responsiveScale * 0.90 * lerp(0.70, 1.0, envBandC));
        linebotRig.wrapper.rotation.set(
          0.24 + arcC * 0.12 + clamp(-velSmoothed * 1.8, -0.30, 0.30),
          Math.PI * 0.46 + Math.sin(uC * Math.PI * 1.6) * 0.36 + clamp(-velSmoothed * 2.0, -0.38, 0.38),
          -Math.sin(uC * Math.PI * 2) * 0.20 + clamp(velSmoothed * 2.4, -0.34, 0.34),
        );
        linebotRig.shadowMat.opacity = shadowBaseOp * envBandC;
        setWheelTravel(linebotRig, uC * 22.0);
      }

      // -------------------------------------------------------------------------
      // FOREGROUND DIAGONAL MOVIE SWEEPS (Yanshee Full-Body 3/4 Orbital Fly-By):
      // Strictly scheduled inside cross-fade gaps (0.268->0.352 & 0.610->0.664)
      // while flank bands attenuate to zero, eliminating any rig stacking/collision.
      // -------------------------------------------------------------------------
      const yansheeRig = rigs.get('yanshee');
      if (yansheeRig && envYanshee > 0.005) {
        yansheeRig.wrapper.visible = true;
        const isFirstSweep = envSweep1 >= envSweep2;
        const uS = isFirstSweep
          ? clamp((p - 0.268) / 0.084, 0, 1)
          : clamp((p - 0.610) / 0.054, 0, 1);
        const arcS = Math.sin(uS * Math.PI);
        // Fast-center whoosh curve: lingers heroically on outer thirds, slices swiftly across seam
        const sweepEase = clamp(uS - 0.11 * Math.sin(uS * Math.PI * 2), 0, 1);
        const z = lerp(-0.70, 0.72, arcS);
        const { halfW, halfH } = getFrustumHalfExtents(z);
        const bob = Math.sin(elapsed * 1.6) * 0.032;

        const dir = isFirstSweep ? 1 : -1; // Sweep 1: upper-left -> lower-right; Sweep 2: upper-right -> lower-left
        const xNorm = lerp(-1.14 * dir, 1.14 * dir, sweepEase);
        // Clamped within ±0.35*halfH so Yanshee keeps 100% head-to-feet clearance at peak zoom
        const yNorm = lerp(0.35, -0.33, uS);

        yansheeRig.wrapper.position.set(xNorm * halfW, yNorm * halfH + bob, z);
        yansheeRig.wrapper.scale.setScalar(responsiveScale * 0.88 * lerp(0.76, 1.0, envYanshee));
        // Full-body 3/4 orbital framing (face + chest core always visible; never flat 90° profile)
        yansheeRig.wrapper.rotation.set(
          0.10 + arcS * 0.06 + clamp(-velSmoothed * 0.9, -0.14, 0.14),
          dir * lerp(-0.48, 0.48, uS) + smoothPtrX * 0.16,
          -dir * Math.sin(uS * Math.PI) * 0.12 + clamp(velSmoothed * 0.8, -0.14, 0.14),
        );
        yansheeRig.shadowMat.opacity = shadowBaseOp * envYanshee * 0.65;

        if (yansheeRig.joints) {
          const { head, armL, armR, headBaseY, armLBaseX, armRBaseX } = yansheeRig.joints;
          if (head) {
            head.rotation.y = headBaseY + Math.sin(elapsed * 1.4) * 0.09 + smoothPtrX * 0.14;
          }
          if (armL) {
            armL.rotation.x = armLBaseX - 0.18 * arcS + Math.sin(elapsed * 1.8) * 0.05;
          }
          if (armR) {
            armR.rotation.x = armRBaseX + 0.14 * arcS - Math.sin(elapsed * 1.8) * 0.05;
          }
        }
      }

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(updateFrame);
    };

    const wakeLoop = () => {
      metricsDirty = true;
      if (disposed || prefersReducedMotion || !isPageVisible || !isCanvasInView || isContextLost) {
        return;
      }
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateFrame);
      }
    };

    wakeRef.current = wakeLoop;

    const syncViewport = () => {
      const w = Math.max(host.clientWidth || window.innerWidth, 320);
      const h = Math.max(host.clientHeight || window.innerHeight, 320);
      if (w !== viewportW || h !== viewportH) {
        viewportW = w;
        viewportH = h;
        activeCameraZ = getResponsiveCameraZ(w);
        renderer.setPixelRatio(getTargetDpr(w));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        lastInteractiveCacheTime = 0;
        ensureModelsLoaded();
      }
      wakeLoop();
    };

    const onScroll = () => {
      lastScrollActivityTime = performance.now();
      metricsDirty = true;
      wakeLoop();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || prefersReducedMotion || viewportW < 768) return;
      targetPtrX = clamp((e.clientX / Math.max(viewportW, 1)) * 2 - 1, -1, 1);
      targetPtrY = clamp(-((e.clientY / Math.max(viewportH, 1)) * 2 - 1), -1, 1);
      if (curOpacity > 0.004 || suppressionVis > 0.05) {
        if (!rafId && isPageVisible && isCanvasInView && !isContextLost && !disposed) {
          rafId = window.requestAnimationFrame(updateFrame);
        }
      }
    };

    const resetPointer = () => {
      targetPtrX = 0;
      targetPtrY = 0;
      if (curOpacity > 0.004 && !rafId && isPageVisible && isCanvasInView && !isContextLost && !disposed) {
        rafId = window.requestAnimationFrame(updateFrame);
      }
    };

    const onVisibilityChange = () => {
      isPageVisible = !document.hidden;
      if (isPageVisible) {
        wakeLoop();
      } else {
        stopLoop();
      }
    };

    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      if (prefersReducedMotion) {
        stopLoop();
        host.style.opacity = '0';
      } else {
        ensureModelsLoaded();
        wakeLoop();
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      stopLoop();
      host.style.opacity = '0';
    };

    const onContextRestored = () => {
      isContextLost = false;
      wakeLoop();
    };

    const resizeObserver = new ResizeObserver(syncViewport);
    resizeObserver.observe(host);
    if (document.body) {
      resizeObserver.observe(document.body);
    }

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isCanvasInView = Boolean(entries[0]?.isIntersecting);
        if (isCanvasInView) {
          wakeLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.01 },
    );
    intersectionObserver.observe(host);

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', syncViewport, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', resetPointer, { passive: true });
    window.addEventListener('blur', resetPointer);
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotionQuery.addEventListener('change', onReducedMotionChange);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    if (!prefersReducedMotion) {
      wakeLoop();
    }

    return () => {
      disposed = true;
      wakeRef.current = null;
      stopLoop();

      if (envTimerId !== null) {
        window.clearTimeout(envTimerId);
      }
      for (let i = 0; i < loadTimers.length; i++) {
        window.clearTimeout(loadTimers[i]);
      }

      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('pointerleave', resetPointer);
      window.removeEventListener('blur', resetPointer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      for (let i = 0; i < loadedSceneRoots.length; i++) {
        disposeObject3D(loadedSceneRoots[i]);
      }
      rigs.forEach((rig) => {
        rig.shadowMat.dispose();
        scene.remove(rig.wrapper);
      });
      rigs.clear();

      sharedShadowGeo.dispose();
      shadowTex.dispose();
      envTarget?.dispose();
      dracoLoader.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[15]"
      style={{ opacity: 0, willChange: 'opacity' }}
    />
  );
}

export default RoamingRobotCanvas;
