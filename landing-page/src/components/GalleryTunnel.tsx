import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import * as THREE from 'three';

export interface GalleryTunnelProps {
  onEnterLanding: () => void;
  autoRun?: boolean;
}

const EIRA_PHOTOS = [
  'https://eira.erovoutika.ph/hero/sumo-arena.jpg',
  'https://eira.erovoutika.ph/hero/erovoutika-booth.jpg',
  'https://eira.erovoutika.ph/hero/competition-track.jpg',
  'https://eira.erovoutika.ph/hero/hands-on-sumo.jpg',
  'https://eira.erovoutika.ph/hero/robot-soccer.jpg',
  'https://eira.erovoutika.ph/hero/robotics-humanoid.jpg',
  'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
  'https://eira.erovoutika.ph/community/learn.jpg',
  'https://eira.erovoutika.ph/community/teach.jpg',
  'https://eira.erovoutika.ph/hero/automation-house.jpg',
] as const;

const SLAB_ACCENTS = [
  '#F05A1A',
  '#EA580C',
  '#1E293B',
  '#334155',
  '#FF7A33',
  '#0F172A',
] as const;

const HOLD_DURATION_SEC = 3.0;
const TUNNEL_W = 11.6;
const TUNNEL_H = 7.4;
const RING_SPACING = 6.0;
const RING_COUNT = 16;
const TUNNEL_LENGTH = RING_SPACING * RING_COUNT;
const SLAB_COUNT = 20;
const RING_CIRCUMFERENCE = 2 * Math.PI * 34;

export function GalleryTunnel({ onEnterLanding, autoRun = false }: GalleryTunnelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const cursorPillRef = useRef<HTMLDivElement>(null);
  const cursorTextRef = useRef<HTMLSpanElement>(null);
  const hudRingRef = useRef<SVGCircleElement>(null);
  const hudBarRef = useRef<HTMLDivElement>(null);
  const hudLabelRef = useRef<HTMLSpanElement>(null);
  const hudPercentRef = useRef<HTMLSpanElement>(null);

  const onEnterRef = useRef(onEnterLanding);
  onEnterRef.current = onEnterLanding;

  const pressedRef = useRef(false);
  const holdProgressRef = useRef(0);
  const triggeredRef = useRef(false);
  const pointerNormRef = useRef({ x: 0, y: 0 });
  const flashTimerRef = useRef<number>(0);

  const [isHolding, setIsHolding] = useState(false);
  const [cursorInside, setCursorInside] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    // Reset progress cleanly on mount (React StrictMode double-mount safe)
    holdProgressRef.current = 0;
    triggeredRef.current = false;

    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    let scene: THREE.Scene | null = null;
    let camera: THREE.PerspectiveCamera | null = null;
    const gridRings: THREE.LineLoop[] = [];
    const slabGroups: THREE.Group[] = [];

    const cfg = {
      cruise: 5.5,
      boost: 16.5,
    };

    try {
      const initW = host.clientWidth || window.innerWidth;
      const initH = host.clientHeight || window.innerHeight;
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(initW, initH, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      renderer.setClearColor('#090C12', 1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      host.innerHTML = '';
      host.appendChild(renderer.domElement);

      scene = new THREE.Scene();
      scene.background = new THREE.Color('#090C12');
      scene.fog = new THREE.FogExp2('#090C12', 0.032);

      camera = new THREE.PerspectiveCamera(62, initW / Math.max(initH, 1), 0.1, 160);
      camera.position.set(0, 0, 2);

      // Tunnel architectural wireframe grid (#B0B0B0 at 45% opacity)
      const gridMat = new THREE.LineBasicMaterial({
        color: '#B0B0B0',
        transparent: true,
        opacity: 0.45,
      });
      materials.push(gridMat);

      const hw = TUNNEL_W / 2;
      const hh = TUNNEL_H / 2;
      const ringGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-hw, -hh, 0),
        new THREE.Vector3(hw, -hh, 0),
        new THREE.Vector3(hw, hh, 0),
        new THREE.Vector3(-hw, hh, 0),
      ]);
      geometries.push(ringGeo);

      for (let i = 0; i < RING_COUNT; i++) {
        const loop = new THREE.LineLoop(ringGeo, gridMat);
        loop.position.z = 4 - i * RING_SPACING;
        scene.add(loop);
        gridRings.push(loop);
      }

      // Longitudinal corridor rails (corners + mid-wall guides)
      const railCoords: [number, number][] = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
        [-hw, 0],
        [hw, 0],
        [0, -hh],
        [0, hh],
      ];
      railCoords.forEach(([x, y]) => {
        const railGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(x, y, 8),
          new THREE.Vector3(x, y, -TUNNEL_LENGTH),
        ]);
        geometries.push(railGeo);
        scene!.add(new THREE.Line(railGeo, gridMat));
      });

      // Load real EIRA photography textures with CORS anonymous
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');

      const photoTextures = EIRA_PHOTOS.map((url) => {
        const tex = loader.load(url);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        textures.push(tex);
        return tex;
      });

      // Gallery photo slabs lining the left and right tunnel walls
      const frameGeo = new THREE.PlaneGeometry(3.85, 2.55);
      const photoGeo = new THREE.PlaneGeometry(3.62, 2.32);
      geometries.push(frameGeo, photoGeo);

      for (let i = 0; i < SLAB_COUNT; i++) {
        const group = new THREE.Group();
        const isLeft = i % 2 === 0;
        const accentHex = SLAB_ACCENTS[i % SLAB_ACCENTS.length];
        const tex = photoTextures[i % photoTextures.length];

        const frameMat = new THREE.MeshBasicMaterial({
          color: accentHex,
          side: THREE.DoubleSide,
        });
        const photoMat = new THREE.MeshBasicMaterial({
          map: tex,
          color: '#ffffff',
          side: THREE.DoubleSide,
        });
        materials.push(frameMat, photoMat);

        const frameMesh = new THREE.Mesh(frameGeo, frameMat);
        const photoMesh = new THREE.Mesh(photoGeo, photoMat);
        photoMesh.position.z = 0.03;

        group.add(frameMesh);
        group.add(photoMesh);

        const wallX = isLeft ? -hw + 0.55 : hw - 0.55;
        const offsetY = ((i % 3) - 1) * 1.15;
        const zPos = -2 - (i / SLAB_COUNT) * TUNNEL_LENGTH;

        group.position.set(wallX, offsetY, zPos);
        group.rotation.y = isLeft ? Math.PI / 2 : -Math.PI / 2;

        scene.add(group);
        slabGroups.push(group);
      }
    } catch {
      setWebglFallback(true);
    }

    const handleResize = () => {
      if (!renderer || !camera || !host) return;
      const w = host.clientWidth || window.innerWidth;
      const h = host.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    window.addEventListener('resize', handleResize, { passive: true });

    let lastNow = performance.now();
    let currentSpeed = cfg.cruise;
    let isInView = false;
    let lastHudProgress = -1;
    let lastHudHolding: boolean | null = null;
    let lastHudTriggered: boolean | null = null;

    const updateHudDom = (progress: number, holding: boolean, triggered: boolean) => {
      const clamped = Math.min(1, Math.max(0, progress));
      if (
        Math.abs(clamped - lastHudProgress) < 0.0005 &&
        holding === lastHudHolding &&
        triggered === lastHudTriggered
      ) {
        return;
      }
      lastHudProgress = clamped;
      lastHudHolding = holding;
      lastHudTriggered = triggered;

      const remaining = Math.max(0, HOLD_DURATION_SEC * (1 - clamped));
      const pct = Math.round(clamped * 100);

      if (hudRingRef.current) {
        hudRingRef.current.style.strokeDashoffset = (RING_CIRCUMFERENCE * (1 - clamped)).toFixed(2);
      }
      if (hudBarRef.current) {
        hudBarRef.current.style.transform = `scaleX(${clamped.toFixed(4)})`;
      }
      if (hudPercentRef.current) {
        hudPercentRef.current.textContent = `${String(pct).padStart(2, '0')}%`;
      }

      const labelText = triggered
        ? 'ENGAGING...'
        : autoRun
          ? `Entering EIRA · ${remaining.toFixed(1)}s`
          : holding
            ? `Warp charging · ${remaining.toFixed(1)}s`
            : 'Hold 3.0s to enter EIRA';

      if (hudLabelRef.current) {
        hudLabelRef.current.textContent = labelText;
      }
      if (cursorTextRef.current) {
        cursorTextRef.current.textContent = triggered
          ? 'ENGAGING...'
          : holding
            ? `Hold ${remaining.toFixed(1)}s`
            : 'Hold 3s to Enter EIRA';
      }
    };

    const animate = (now: number) => {
      rafId = 0;
      if (!isInView || document.hidden) return;

      const rawDt = Math.max(0, (now - lastNow) / 1000);
      const dt = Math.min(rawDt, 0.1);
      const progressDt = Math.min(rawDt, 0.35);
      lastNow = now;

      const holding = autoRun || pressedRef.current;
      const triggered = triggeredRef.current;

      if (holding && !triggered) {
        holdProgressRef.current = Math.min(1, holdProgressRef.current + progressDt / HOLD_DURATION_SEC);
      } else if (!holding && !triggered) {
        holdProgressRef.current = Math.max(0, holdProgressRef.current - progressDt * 1.6);
      }

      const hp = holdProgressRef.current;

      if (hp >= 1 && !triggeredRef.current) {
        triggeredRef.current = true;
        setFlashActive(true);
        flashTimerRef.current = window.setTimeout(() => {
          onEnterRef.current();
        }, 260);
      }

      updateHudDom(hp, holding, triggeredRef.current);

      if (renderer && scene && camera) {
        const targetSpeed = mqReduce.matches
          ? 0
          : holding || triggeredRef.current
            ? cfg.boost * (1 + hp * 2.5)
            : cfg.cruise;

        currentSpeed += (targetSpeed - currentSpeed) * Math.min(1, dt * 5.5);
        const dz = currentSpeed * dt;

        for (let i = 0; i < gridRings.length; i++) {
          const ring = gridRings[i];
          ring.position.z += dz;
          if (ring.position.z > 6) {
            ring.position.z -= TUNNEL_LENGTH;
          }
        }

        for (let i = 0; i < slabGroups.length; i++) {
          const slab = slabGroups[i];
          slab.position.z += dz;
          if (slab.position.z > 6) {
            slab.position.z -= TUNNEL_LENGTH;
          }
        }

        // Smooth camera chase + warp FOV widening
        const targetX = mqReduce.matches ? 0 : pointerNormRef.current.x * 1.45;
        const targetY = mqReduce.matches ? 0 : pointerNormRef.current.y * 0.95;
        camera.position.x += (targetX - camera.position.x) * Math.min(1, dt * 4.5);
        camera.position.y += (targetY - camera.position.y) * Math.min(1, dt * 4.5);
        camera.rotation.z = -camera.position.x * 0.045;
        camera.lookAt(camera.position.x * 0.35, camera.position.y * 0.35, -24);

        const targetFov = mqReduce.matches ? 62 : 62 + hp * 24;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
          camera.updateProjectionMatrix();
        }

        renderer.render(scene, camera);
      }

      rafId = window.requestAnimationFrame(animate);
    };

    const syncLoop = () => {
      if (isInView && !document.hidden) {
        if (!rafId) {
          lastNow = performance.now();
          rafId = window.requestAnimationFrame(animate);
        }
      } else if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    // Paint one initial frame so the canvas is never blank before first intersection
    if (renderer && scene && camera) {
      camera.lookAt(0, 0, -24);
      renderer.render(scene, camera);
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        isInView = Boolean(entry?.isIntersecting);
        syncLoop();
      },
      { rootMargin: '200px 0px' },
    );
    if (autoRun) {
      isInView = true;
      syncLoop();
    } else if (containerRef.current) {
      observer.observe(containerRef.current);
    } else {
      isInView = true;
      syncLoop();
    }

    document.addEventListener('visibilitychange', syncLoop);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', syncLoop);
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode) {
          renderer.domElement.parentNode.removeChild(renderer.domElement);
        }
      }
    };
  }, []);

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    pointerNormRef.current.x = (x / Math.max(rect.width, 1)) * 2 - 1;
    pointerNormRef.current.y = -((y / Math.max(rect.height, 1)) * 2 - 1);

    if (cursorPillRef.current && e.pointerType === 'mouse') {
      cursorPillRef.current.style.transform = `translate3d(${(x + 16).toFixed(1)}px, ${(y + 16).toFixed(1)}px, 0)`;
    }
  };

  const startHold = (e: PointerEvent<HTMLDivElement>) => {
    if (triggeredRef.current) return;
    pressedRef.current = true;
    setIsHolding(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events without active pointer
    }
  };

  const endHold = (e: PointerEvent<HTMLDivElement>) => {
    pressedRef.current = false;
    setIsHolding(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      pressedRef.current = true;
      setIsHolding(true);
    }
  };

  const handleKeyUp = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      pressedRef.current = false;
      setIsHolding(false);
    }
  };

  return (
    <div
      ref={containerRef}
      role="button"
      tabIndex={0}
      aria-label="Hold for 3 seconds to warp into the EIRA platform"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setCursorInside(true);
      }}
      onPointerLeave={(e) => {
        setCursorInside(false);
        endHold(e);
      }}
      onPointerMove={handlePointerMove}
      onPointerDown={startHold}
      onPointerUp={endHold}
      onPointerCancel={endHold}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      className="relative h-full w-full select-none overflow-hidden bg-[#090C12] text-[#E9EDF5] outline-none"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: '100svh',
        backgroundColor: '#090C12',
        color: '#E9EDF5',
        overflow: 'hidden',
        touchAction: 'pan-y',
      }}
    >
      {/* Three.js WebGL Tunnel Host */}
      <div
        ref={canvasHostRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />

      {/* Graceful CSS fallback if WebGL is unavailable */}
      {webglFallback && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center bg-[#090C12]"
        >
          <div className="grid max-w-4xl grid-cols-2 gap-4 px-6 opacity-45 sm:grid-cols-3">
            {EIRA_PHOTOS.slice(0, 6).map((src) => (
              <img
                key={src}
                src={src}
                alt=""
                className="h-32 w-full rounded-[10px] border border-[#F05A1A]/40 object-cover"
              />
            ))}
          </div>
        </div>
      )}

      {/* Subtle top/bottom vignette for HUD legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_32%,rgba(9,12,18,0.82)_100%)]"
      />

      {/* Centered 3-Second Warp Charge HUD */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 10,
          pointerEvents: 'none',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          paddingLeft: 24,
          paddingRight: 24,
          textAlign: 'center',
        }}
      >
        <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F05A1A]">
          Portal Sequence
        </span>
        <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#E9EDF5] sm:text-5xl">
          {autoRun ? 'Entering EIRA' : 'Enter the EIRA Arena'}
        </h2>

        {/* Radial Charge Ring */}
        <div className="relative mt-7 flex h-24 w-24 items-center justify-center">
          <svg
            width="84"
            height="84"
            viewBox="0 0 84 84"
            className="-rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="42"
              cy="42"
              r="34"
              fill="rgba(17, 21, 30, 0.72)"
              stroke="rgba(176, 176, 176, 0.35)"
              strokeWidth="2.5"
            />
            <circle
              ref={hudRingRef}
              cx="42"
              cy="42"
              r="34"
              fill="none"
              stroke="#F05A1A"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={RING_CIRCUMFERENCE}
            />
          </svg>
          <span
            ref={hudPercentRef}
            className="absolute font-mono text-sm font-medium text-[#E9EDF5] tabular-nums"
          >
            00%
          </span>
        </div>

        {/* Linear Warp Bar + Live Countdown */}
        <div className="mt-5 w-64 max-w-full">
          <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/15">
            <div
              ref={hudBarRef}
              className="h-full w-full origin-left bg-[#F05A1A] will-change-transform"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>
          <span
            ref={hudLabelRef}
            className="mt-3 block font-mono text-xs tracking-wide text-[#E9EDF5]/90 tabular-nums"
          >
            {autoRun ? 'Entering EIRA · 3.0s' : 'Hold 3.0s to enter EIRA'}
          </span>
        </div>

        <p className="mt-2 text-xs text-[#A5B0C2]">
          {autoRun
            ? 'Loading Erovoutika International Robotics Academy'
            : isHolding
              ? 'Keep holding to lock warp jump'
              : 'Press and hold anywhere in the tunnel'}
        </p>
      </div>

      {/* Floating Desktop Cursor Pill */}
      {!autoRun && (
        <div
          ref={cursorPillRef}
          aria-hidden="true"
          className={`pointer-events-none absolute left-0 top-0 z-20 hidden items-center gap-2 rounded-full border border-[#F05A1A]/60 bg-[#11151E]/90 px-3.5 py-1.5 font-mono text-[11px] text-[#E9EDF5] shadow-lg backdrop-blur-md transition-opacity duration-150 md:inline-flex ${
            cursorInside ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isHolding ? 'bg-[#F05A1A]' : 'bg-[#F05A1A]/70'
            }`}
          />
          <span ref={cursorTextRef} className="tabular-nums">
            Hold 3s to Enter EIRA
          </span>
        </div>
      )}

      {/* Peak White Warp Flash Overlay */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 80,
          pointerEvents: 'none',
          backgroundColor: '#ffffff',
          opacity: flashActive ? 1 : 0,
          transition: 'opacity 260ms ease-out',
        }}
      />
    </div>
  );
}
