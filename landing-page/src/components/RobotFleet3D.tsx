import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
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
}

const FLEET_VIDEOS = [
  { id: '01', title: 'E-SoccerBot V1', src: 'videos/fleet-soccerbot.mp4' },
  { id: '02', title: 'E-MEGA SUMO V1', src: 'videos/fleet-megasumo.mp4' },
  { id: '03', title: 'ERO-MAZEBOT V1', src: 'videos/fleet-mazebot.mp4' },
  { id: '04', title: 'E-Pick-and-Place V1', src: 'videos/fleet-pick-and-place.mp4' },
] as const;

const FLEET_ROBOTS: RobotFleetItem[] = [
  {
    id: 'soccerbot',
    code: '01',
    name: 'E-SoccerBot V1',
    category: 'Autonomous Soccer',
    specs: 'Dual TT Gearmotors · Front Kicker Scoop · 2×18650 Pack · Custom Shield',
    glb: 'robots/e-soccerbot-v1.glb',
  },
  {
    id: 'megasumo',
    code: '02',
    name: 'E-MEGA SUMO V1',
    category: 'Heavy Sumo Arena',
    specs: '4WD High-Torque Wheels · 3-Facet Sharp IR Array · Steel Plow · Nano Shield',
    glb: 'robots/e-mega-sumo-v1.glb',
  },
  {
    id: 'mazebot',
    code: '03',
    name: 'ERO-MAZEBOT V1',
    category: 'Autonomous Maze',
    specs: '5× Sharp IR Sensors · GY-521 MPU-6050 IMU · Orange 7-Hole Wheels · Nano Shield',
    glb: 'robots/e-mazebot-v1.glb',
  },
  {
    id: 'archery',
    code: '04',
    name: 'E-Archery V1',
    category: 'Autonomous Archery',
    specs: 'Recurve Bow Launcher · MG996R Elevation Servo · HC-SR04 Ultrasonic · ESP32 + 2×18650 Pack',
    glb: 'robots/e-archery-v1.glb',
  },
  {
    id: 'linebot',
    code: '05',
    name: 'E-LineBot V1',
    category: 'High-Speed Line Follower',
    specs: '15-Ch Curved IR Array + CD74HC4067 Mux · Dual Micro Gearmotors · 2S Stacked LiPo',
    glb: 'robots/e-linebot-v1.glb',
  },
];

export interface RobotFleet3DProps {
  darkMode: boolean;
}

export function RobotFleet3D({ darkMode }: RobotFleet3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string>(FLEET_ROBOTS[4].id);
  const [videoIndex, setVideoIndex] = useState<number>(() =>
    Math.floor(Math.random() * FLEET_VIDEOS.length),
  );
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
  const activeVideo = FLEET_VIDEOS[videoIndex] ?? FLEET_VIDEOS[0];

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
    setSelectedId(id);
    switchModelRef.current?.(id);
  };

  const handleVideoEnded = () => {
    setVideoIndex((prev) => {
      if (FLEET_VIDEOS.length <= 1) return prev;
      let next = Math.floor(Math.random() * FLEET_VIDEOS.length);
      if (next === prev) {
        next = (prev + 1 + Math.floor(Math.random() * (FLEET_VIDEOS.length - 1))) % FLEET_VIDEOS.length;
      }
      return next;
    });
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
  const accentTextClass = darkMode ? 'text-[#FF8A4C]' : 'text-[#C2410C]';

  return (
    <div ref={hostRef} className="mx-auto w-full max-w-6xl">
      <div className="text-center lg:text-left">
        <p className={`text-sm font-medium ${accentTextClass}`}>
          Erovoutika hardware fleet
        </p>
        <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-4xl">
          Meet the robots you&apos;ll build and compete with
        </h2>
      </div>

      <div
        style={{ borderColor: hairline, backgroundColor: cardBg }}
        className="relative mt-6 overflow-hidden rounded-2xl border"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2">
          {/* LEFT: Interactive 3D Robot Stage */}
          <div
            data-pan-y-canvas
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative h-[280px] w-full cursor-grab touch-pan-y select-none active:cursor-grabbing sm:h-[360px] lg:h-[400px]"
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
              className="pointer-events-none absolute left-3 top-3 max-w-[calc(100%-7.5rem)] rounded-lg border px-3 py-1.5 backdrop-blur-sm"
            >
              <span className={`font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${accentTextClass}`}>
                {activeRobot.code} / {String(FLEET_ROBOTS.length).padStart(2, '0')}
              </span>
              <p className="truncate font-display text-xs font-semibold leading-tight sm:text-sm">
                {activeRobot.name}
              </p>
            </div>

            <button
              type="button"
              onClick={handleResetView}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ borderColor: hairline, backgroundColor: cardBg }}
              className="absolute right-3 top-3 inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors hover:border-[#F05A1A] sm:min-h-0 sm:px-2.5 sm:py-1.5"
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
              className="absolute left-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border shadow-sm backdrop-blur-sm transition-colors hover:border-[#F05A1A] hover:text-[#F05A1A] sm:h-9 sm:w-9"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label="Next 3D robot model"
              onClick={() => handleStepRobot(1)}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ borderColor: hairline, backgroundColor: cardBg }}
              className="absolute right-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border shadow-sm backdrop-blur-sm transition-colors hover:border-[#F05A1A] hover:text-[#F05A1A] sm:h-9 sm:w-9"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* RIGHT: Full-Bleed GIF-like Random Auto-Playing Video Showcase */}
          <div
            style={{ borderColor: hairline }}
            className="relative h-[220px] w-full overflow-hidden border-t bg-black sm:h-[320px] lg:h-[400px] lg:border-l lg:border-t-0"
          >
            {nearViewport ? (
              <video
                key={activeVideo.src}
                src={`${import.meta.env.BASE_URL}${activeVideo.src}`}
                autoPlay
                muted
                playsInline
                disablePictureInPicture
                controlsList="nodownload nofullscreen noremoteplayback"
                preload="auto"
                onEnded={handleVideoEnded}
                className="pointer-events-none h-full w-full select-none object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center font-mono text-xs text-slate-400">
                Loading video showcase…
              </div>
            )}
          </div>
        </div>

        <div
          style={{ borderColor: hairline }}
          className="flex flex-col items-center justify-between gap-2 border-t px-4 py-3.5 text-center sm:flex-row sm:px-5 sm:text-left"
        >
          <div>
            <span className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${accentTextClass}`}>
              {activeRobot.category}
            </span>
            <p className="font-display text-base font-medium sm:text-lg">{activeRobot.name}</p>
          </div>
          <p style={{ color: inkSecondary }} className="font-mono text-xs leading-relaxed sm:text-[11px]">
            {activeRobot.specs} · Drag 3D to orbit
          </p>
        </div>
      </div>
    </div>
  );
}
