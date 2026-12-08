import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface RobotFleetItem {
  id: string;
  code: string;
  name: string;
  category: string;
  specs: string;
  glb: string;
  defaultReelIndex: number;
}

const FACEBOOK_REELS = [
  { id: '01', label: 'Reel 01', url: 'https://www.facebook.com/share/r/18kGaVUaEr/' },
  { id: '02', label: 'Reel 02', url: 'https://www.facebook.com/reel/1818973509528323' },
  { id: '03', label: 'Reel 03', url: 'https://www.facebook.com/reel/1647961503706442' },
  { id: '04', label: 'Reel 04', url: 'https://www.facebook.com/reel/1995823044629106' },
  { id: '05', label: 'Reel 05', url: 'https://www.facebook.com/reel/1500485205117728' },
  { id: '06', label: 'Reel 06', url: 'https://www.facebook.com/share/r/1A81KA8AFM/' },
  { id: '07', label: 'Reel 07', url: 'https://www.facebook.com/reel/1365454994841410' },
  { id: '08', label: 'Reel 08', url: 'https://www.facebook.com/reel/1515641152889389' },
] as const;

const FLEET_ROBOTS: RobotFleetItem[] = [
  {
    id: 'soccerbot',
    code: '01',
    name: 'E-SoccerBot V1',
    category: 'Autonomous Soccer',
    specs: 'Dual TT Gearmotors · Front Kicker Scoop · 2×18650 Pack · Custom Shield',
    glb: 'robots/e-soccerbot-v1.glb',
    defaultReelIndex: 0,
  },
  {
    id: 'megasumo',
    code: '02',
    name: 'E-MEGA SUMO V1',
    category: 'Heavy Sumo Arena',
    specs: '4WD High-Torque Wheels · 3-Facet Sharp IR Array · Steel Plow · Nano Shield',
    glb: 'robots/e-mega-sumo-v1.glb',
    defaultReelIndex: 1,
  },
  {
    id: 'mazebot',
    code: '03',
    name: 'ERO-MAZEBOT V1',
    category: 'Autonomous Maze',
    specs: '5× Sharp IR Sensors · GY-521 MPU-6050 IMU · Orange 7-Hole Wheels · Nano Shield',
    glb: 'robots/e-mazebot-v1.glb',
    defaultReelIndex: 2,
  },
  {
    id: 'pickplace',
    code: '04',
    name: 'E-Pick-and-Place V1',
    category: 'Mobile Manipulator',
    specs: '4-DOF SG90 Arm + Gear Gripper · Uno R3 + L298N + HC-05 · Center Swivel Caster',
    glb: 'robots/e-pick-and-place-v1.glb',
    defaultReelIndex: 3,
  },
];

export interface RobotFleet3DProps {
  darkMode: boolean;
}

export function RobotFleet3D({ darkMode }: RobotFleet3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string>(FLEET_ROBOTS[3].id);
  const [reelIndex, setReelIndex] = useState<number>(FLEET_ROBOTS[3].defaultReelIndex);
  const [nearViewport, setNearViewport] = useState(false);
  const [loadingRobot, setLoadingRobot] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  const orbitRef = useRef({
    yaw: Math.PI * 0.22,
    pitch: 0.34,
    targetYaw: Math.PI * 0.22,
    targetPitch: 0.34,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });
  const switchModelRef = useRef<((id: string) => void) | null>(null);
  const wakeRenderRef = useRef<(() => void) | null>(null);

  const activeRobot = FLEET_ROBOTS.find((r) => r.id === selectedId) ?? FLEET_ROBOTS[0];
  const activeReel = FACEBOOK_REELS[reelIndex] ?? FACEBOOK_REELS[0];

  // Lazy-mount WebGL only when scrolled near the showcase
  useEffect(() => {
    const el = hostRef.current;
    if (!el || nearViewport) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setNearViewport(true);
          io.disconnect();
        }
      },
      { rootMargin: '320px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [nearViewport]);

  // Single shared Three.js WebGL context + local Draco decoder + cached GLB Map
  useEffect(() => {
    if (!nearViewport) return;
    const container = canvasRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let isInView = true;
    let isPageVisible = !document.hidden;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setLoadError(true);
      setLoadingRobot(false);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const initW = Math.max(container.clientWidth, 300);
    const initH = Math.max(container.clientHeight, 280);
    const camera = new THREE.PerspectiveCamera(34, initW / initH, 0.02, 20);
    camera.position.set(0.32, 0.24, 0.42);
    camera.lookAt(0, 0.04, 0);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(1.5, 2.2, 1.8);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    fillLight.position.set(-1.6, 0.9, -1.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xf05a1a, 0.55);
    rimLight.position.set(0.8, 1.2, -1.8);
    scene.add(rimLight);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);

    const cache = new Map<string, THREE.Group>();
    const pendingLoads = new Set<string>();
    let currentGroup: THREE.Group | null = null;

    const mountModel = (group: THREE.Group) => {
      if (currentGroup && currentGroup.parent === stageGroup) {
        stageGroup.remove(currentGroup);
      }
      currentGroup = group;
      stageGroup.add(group);
      setLoadingRobot(false);
      setLoadError(false);
      wakeRender();
    };

    const loadRobotById = (id: string) => {
      const spec = FLEET_ROBOTS.find((r) => r.id === id) ?? FLEET_ROBOTS[0];
      const cached = cache.get(spec.id);
      if (cached) {
        mountModel(cached);
        return;
      }
      setLoadingRobot(true);
      setLoadError(false);
      if (pendingLoads.has(spec.id)) return;
      pendingLoads.add(spec.id);

      gltfLoader.load(
        `${import.meta.env.BASE_URL}${spec.glb}`,
        (gltf) => {
          pendingLoads.delete(spec.id);
          if (disposed) return;

          const model = gltf.scene;
          const floorsToRemove: THREE.Object3D[] = [];
          model.traverse((obj) => {
            if (/studio_floor/i.test(obj.name)) floorsToRemove.push(obj);
          });
          floorsToRemove.forEach((f) => f.parent?.remove(f));

          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z) || 1;
          const scale = 0.28 / maxDim;
          model.scale.setScalar(scale);

          const scaledBox = new THREE.Box3().setFromObject(model);
          const center = new THREE.Vector3();
          scaledBox.getCenter(center);
          model.position.set(-center.x, -scaledBox.min.y - 0.04, -center.z);

          cache.set(spec.id, model);
          if (selectedRef.current === spec.id) {
            mountModel(model);
          }
        },
        undefined,
        () => {
          pendingLoads.delete(spec.id);
          if (!disposed && selectedRef.current === spec.id) {
            setLoadError(true);
            setLoadingRobot(false);
          }
        },
      );
    };

    switchModelRef.current = loadRobotById;

    const camRadius = 0.48;
    const renderFrame = () => {
      rafId = 0;
      if (disposed || !isInView || !isPageVisible) return;

      const orb = orbitRef.current;
      if (!orb.dragging) {
        orb.targetYaw += 0.0045;
      }
      orb.yaw += (orb.targetYaw - orb.yaw) * 0.16;
      orb.pitch += (orb.targetPitch - orb.pitch) * 0.16;

      const cp = Math.cos(orb.pitch);
      camera.position.set(
        camRadius * cp * Math.sin(orb.yaw),
        camRadius * Math.sin(orb.pitch) + 0.04,
        camRadius * cp * Math.cos(orb.yaw),
      );
      camera.lookAt(0, 0.04, 0);
      renderer.render(scene, camera);

      rafId = window.requestAnimationFrame(renderFrame);
    };

    const wakeRender = () => {
      if (disposed || !isInView || !isPageVisible || rafId) return;
      rafId = window.requestAnimationFrame(renderFrame);
    };

    const stopRender = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    wakeRenderRef.current = wakeRender;

    const syncSize = () => {
      const w = Math.max(container.clientWidth, 260);
      const h = Math.max(container.clientHeight, 260);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (isInView && isPageVisible) renderer.render(scene, camera);
    };
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);

    const io = new IntersectionObserver(
      (entries) => {
        isInView = Boolean(entries[0]?.isIntersecting);
        if (isInView) wakeRender();
        else stopRender();
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    const onVis = () => {
      isPageVisible = !document.hidden;
      if (isPageVisible) wakeRender();
      else stopRender();
    };
    document.addEventListener('visibilitychange', onVis);

    loadRobotById(selectedRef.current);

    return () => {
      disposed = true;
      switchModelRef.current = null;
      wakeRenderRef.current = null;
      stopRender();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      cache.clear();
      dracoLoader.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [nearViewport]);

  const handleSelectRobot = (id: string) => {
    const nextRobot = FLEET_ROBOTS.find((r) => r.id === id);
    setSelectedId(id);
    if (nextRobot) {
      setReelIndex(nextRobot.defaultReelIndex);
    }
    switchModelRef.current?.(id);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    orbitRef.current.dragging = true;
    orbitRef.current.lastX = e.clientX;
    orbitRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
    wakeRenderRef.current?.();
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!orbitRef.current.dragging) return;
    const dx = e.clientX - orbitRef.current.lastX;
    const dy = e.clientY - orbitRef.current.lastY;
    orbitRef.current.lastX = e.clientX;
    orbitRef.current.lastY = e.clientY;
    orbitRef.current.targetYaw -= dx * 0.01;
    orbitRef.current.targetPitch = Math.max(
      0.08,
      Math.min(1.15, orbitRef.current.targetPitch + dy * 0.008),
    );
  };

  const handlePointerUp = () => {
    orbitRef.current.dragging = false;
  };

  const handleResetView = () => {
    orbitRef.current.targetYaw = Math.PI * 0.22;
    orbitRef.current.targetPitch = 0.34;
    wakeRenderRef.current?.();
  };

  const handleStepRobot = (delta: number) => {
    const curIdx = FLEET_ROBOTS.findIndex((r) => r.id === selectedId);
    const nextIdx = (curIdx + delta + FLEET_ROBOTS.length) % FLEET_ROBOTS.length;
    handleSelectRobot(FLEET_ROBOTS[nextIdx].id);
  };

  const hairline = darkMode ? 'rgba(233, 237, 245, 0.12)' : 'rgba(11, 19, 36, 0.11)';
  const cardBg = darkMode ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.9)';
  const inkSecondary = darkMode ? '#94A3B8' : '#475569';

  return (
    <div ref={hostRef} className="mx-auto w-full max-w-6xl">
      <div className="text-center lg:text-left">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F05A1A]">
          04 / Hardware Fleet · Interactive 3D Models
        </p>
        <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-4xl">
          Inspect our competition &amp; training robots
        </h2>
      </div>

      <div
        style={{ borderColor: hairline, backgroundColor: cardBg }}
        className="relative mt-6 overflow-hidden rounded-2xl border"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2">
          {/* LEFT: Interactive 3D Robot Stage */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative h-[300px] w-full cursor-grab touch-pan-y select-none active:cursor-grabbing sm:h-[360px] lg:h-[400px]"
          >
            <div ref={canvasRef} className="h-full w-full" />

            {loadingRobot && !loadError && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span style={{ color: inkSecondary }} className="font-mono text-xs">
                  Loading {activeRobot.name} 3D…
                </span>
              </div>
            )}

            {loadError && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center">
                <span style={{ color: inkSecondary }} className="font-mono text-xs">
                  Unable to initialize 3D preview for {activeRobot.name}.
                </span>
              </div>
            )}

            <div
              style={{ borderColor: hairline, backgroundColor: cardBg }}
              className="pointer-events-none absolute left-3 top-3 rounded-lg border px-3 py-1.5 backdrop-blur-sm"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#F05A1A]">
                {activeRobot.code} / 04
              </span>
              <p className="font-display text-xs font-semibold leading-tight sm:text-sm">
                {activeRobot.name}
              </p>
            </div>

            <button
              type="button"
              onClick={handleResetView}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ borderColor: hairline, backgroundColor: cardBg }}
              className="absolute right-3 top-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors hover:border-[#F05A1A]"
            >
              <RotateCcw className="h-3 w-3 text-[#F05A1A]" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              aria-label="Previous 3D robot model"
              onClick={() => handleStepRobot(-1)}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ borderColor: hairline, backgroundColor: cardBg }}
              className="absolute left-3 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border shadow-sm backdrop-blur-sm transition-colors hover:border-[#F05A1A] hover:text-[#F05A1A]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label="Next 3D robot model"
              onClick={() => handleStepRobot(1)}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ borderColor: hairline, backgroundColor: cardBg }}
              className="absolute right-3 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border shadow-sm backdrop-blur-sm transition-colors hover:border-[#F05A1A] hover:text-[#F05A1A]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* RIGHT: Erovoutika Facebook Reels Video Showcase (8 Reels) */}
          <div
            style={{ borderColor: hairline }}
            className="relative flex h-[340px] w-full flex-col overflow-hidden border-t bg-[#070b14] sm:h-[380px] lg:h-[400px] lg:border-l lg:border-t-0"
          >
            <div
              style={{ borderColor: hairline }}
              className="flex shrink-0 items-center justify-between border-b px-3.5 py-2"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F05A1A]">
                Live Reel · {activeReel.id} / {String(FACEBOOK_REELS.length).padStart(2, '0')}
              </span>
              <a
                href={activeReel.url}
                target="_blank"
                rel="noreferrer"
                style={{ color: inkSecondary }}
                className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors hover:text-[#F05A1A]"
              >
                <span>Open on Facebook</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div className="relative min-h-0 flex-1 bg-black">
              {nearViewport ? (
                <iframe
                  key={activeReel.url}
                  title={`Erovoutika ${activeReel.label}`}
                  src={`https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(activeReel.url)}&show_text=false&t=0`}
                  className="h-full w-full border-0"
                  loading="lazy"
                  allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : (
                <div className="flex h-full items-center justify-center font-mono text-xs text-slate-400">
                  Loading video showcase…
                </div>
              )}
            </div>

            <div
              style={{ borderColor: hairline }}
              className="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2"
            >
              <button
                type="button"
                aria-label="Previous reel"
                onClick={() =>
                  setReelIndex((i) => (i - 1 + FACEBOOK_REELS.length) % FACEBOOK_REELS.length)
                }
                style={{ borderColor: hairline, color: inkSecondary }}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border transition-colors hover:border-[#F05A1A] hover:text-[#F05A1A]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>

              <div className="flex flex-wrap items-center justify-center gap-1">
                {FACEBOOK_REELS.map((reel, idx) => {
                  const isActive = idx === reelIndex;
                  return (
                    <button
                      key={reel.id}
                      type="button"
                      onClick={() => setReelIndex(idx)}
                      style={{
                        borderColor: isActive ? '#F05A1A' : hairline,
                        backgroundColor: isActive ? 'rgba(240,90,26,0.16)' : 'transparent',
                        color: isActive ? '#F05A1A' : inkSecondary,
                      }}
                      className="h-7 min-w-[28px] cursor-pointer rounded-md border px-2 font-mono text-[10px] transition-colors"
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-label="Next reel"
                onClick={() => setReelIndex((i) => (i + 1) % FACEBOOK_REELS.length)}
                style={{ borderColor: hairline, color: inkSecondary }}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border transition-colors hover:border-[#F05A1A] hover:text-[#F05A1A]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div
          style={{ borderColor: hairline }}
          className="flex flex-col items-center justify-between gap-2 border-t px-5 py-3.5 text-center sm:flex-row sm:text-left"
        >
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#F05A1A]">
              {activeRobot.category}
            </span>
            <p className="font-display text-base font-medium sm:text-lg">{activeRobot.name}</p>
          </div>
          <p style={{ color: inkSecondary }} className="font-mono text-[11px]">
            {activeRobot.specs} · Drag 3D to orbit
          </p>
        </div>
      </div>
    </div>
  );
}
