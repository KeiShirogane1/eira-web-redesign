import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { loadCachedGlbScene } from '../sharedDracoLoader';
import { resolveRobotHex } from '../../soccer-arena/types';

export interface RobotHeroPreview3DProps {
  gameType: 'soccer' | 'sumo';
  bodyColor?: string;
  armColor?: string;
  facing: 'left' | 'right' | 'front';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Readonly<Record<'sm' | 'md' | 'lg', string>> = {
  sm: 'h-24 w-28 sm:h-28 sm:w-36',
  md: 'h-32 w-40 sm:h-44 sm:w-56',
  lg: 'h-44 w-56 sm:h-56 sm:w-72 md:h-64 md:w-80',
};

function resolveHeroHex(raw: string | undefined, fallback: string): string {
  if (!raw || !raw.trim()) return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'sky' || lower === 'cyan') return '#0EA5E9';
  if (lower === 'amber' || lower === 'gold') return '#F59E0B';
  if (lower === 'emerald') return '#10B981';
  if (lower === 'crimson' || lower === 'rose') return '#EF4444';
  if (lower === 'silver' || lower === 'slate') return '#94A3B8';
  return resolveRobotHex(trimmed);
}

function isSoccerArmNode(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (/front_scoop|scoop|arm|claw|prong|hand/i.test(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

function isSumoArmNode(meshName: string, matName: string): boolean {
  const combined = `${meshName} ${matName}`.toLowerCase();
  return (
    combined.includes('blade') ||
    combined.includes('plow') ||
    combined.includes('scoop') ||
    combined.includes('wedge') ||
    combined.includes('arm')
  );
}

function isSumoBodyNode(meshName: string, matName: string): boolean {
  const combined = `${meshName} ${matName}`.toLowerCase();
  return (
    combined.includes('body') ||
    combined.includes('chassis') ||
    combined.includes('frame') ||
    combined.includes('shell') ||
    combined.includes('cover') ||
    combined.includes('pla') ||
    combined.includes('accent')
  );
}

function createUnderGlowTexture(hex: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, `${hex}B8`);
  grad.addColorStop(0.45, `${hex}44`);
  grad.addColorStop(1, 'rgba(2, 6, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

interface ColorRefs {
  bodyMats: THREE.MeshStandardMaterial[];
  armMats: THREE.MeshStandardMaterial[];
  rimLight: THREE.DirectionalLight | null;
  glowMat: THREE.MeshBasicMaterial | null;
}

/** Graceful low-angle technical silhouette fallback when WebGL context is unavailable */
const StaticRobotFallback: React.FC<{
  gameType: 'soccer' | 'sumo';
  bodyHex: string;
  armHex: string;
  facing: 'left' | 'right' | 'front';
}> = ({ gameType, bodyHex, armHex, facing }) => {
  const flipX = facing === 'left' ? 'scale(-1, 1) translate(-220, 0)' : undefined;
  return (
    <svg
      viewBox="0 0 220 160"
      className="h-full w-full overflow-visible drop-shadow-[0_14px_22px_rgba(2,6,18,0.85)]"
      role="img"
      aria-label={`${gameType === 'sumo' ? 'E-Sumo' : 'E-Soccer'} competition robot`}
    >
      <defs>
        <radialGradient id={`hero-floor-${facing}-${gameType}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={bodyHex} stopOpacity="0.45" />
          <stop offset="100%" stopColor="#020612" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="110" cy="126" rx="76" ry="18" fill={`url(#hero-floor-${facing}-${gameType})`} />
      <g transform={flipX}>
        {facing === 'front' ? (
          <>
            {/* Wheels */}
            <rect x="44" y="76" width="20" height="44" rx="6" fill="#0F172A" stroke="#475569" strokeWidth="2.5" />
            <rect x="156" y="76" width="20" height="44" rx="6" fill="#0F172A" stroke="#475569" strokeWidth="2.5" />
            {/* Chassis */}
            <path
              d="M62 66 L158 66 L166 108 L54 108 Z"
              fill={bodyHex}
              stroke="#F8FAFC"
              strokeOpacity="0.4"
              strokeWidth="2"
            />
            <rect x="74" y="54" width="72" height="16" rx="4" fill="#1E293B" stroke={bodyHex} strokeWidth="2" />
            {/* Front scoop / wedge blade */}
            {gameType === 'sumo' ? (
              <path
                d="M52 106 L168 106 L178 124 L42 124 Z"
                fill={armHex}
                stroke="#F8FAFC"
                strokeOpacity="0.55"
                strokeWidth="2"
              />
            ) : (
              <path
                d="M56 96 L74 96 L78 118 L142 118 L146 96 L164 96 L160 126 L60 126 Z"
                fill={armHex}
                stroke="#F8FAFC"
                strokeOpacity="0.5"
                strokeWidth="2"
              />
            )}
            <circle cx="94" cy="84" r="4" fill="#F8FAFC" />
            <circle cx="126" cy="84" r="4" fill="#F8FAFC" />
          </>
        ) : (
          <>
            {/* Angled 3/4 low-eye hero silhouette */}
            <ellipse cx="82" cy="108" rx="18" ry="20" fill="#0F172A" stroke="#64748B" strokeWidth="3" />
            <ellipse cx="144" cy="112" rx="16" ry="18" fill="#0F172A" stroke="#64748B" strokeWidth="3" />
            <path
              d="M52 84 L126 60 L164 82 L152 112 L58 108 Z"
              fill={bodyHex}
              stroke="#F8FAFC"
              strokeOpacity="0.45"
              strokeWidth="2"
            />
            <path d="M74 68 L118 54 L138 66 L94 80 Z" fill="#1E293B" stroke={bodyHex} strokeWidth="2" />
            {gameType === 'sumo' ? (
              <path
                d="M148 86 L186 116 L142 122 L134 98 Z"
                fill={armHex}
                stroke="#F8FAFC"
                strokeOpacity="0.6"
                strokeWidth="2"
              />
            ) : (
              <path
                d="M148 84 L184 96 L180 116 L146 114 L154 102 L144 96 Z"
                fill={armHex}
                stroke="#F8FAFC"
                strokeOpacity="0.55"
                strokeWidth="2"
              />
            )}
          </>
        )}
      </g>
    </svg>
  );
};

export const RobotHeroPreview3D: React.FC<RobotHeroPreview3DProps> = ({
  gameType,
  bodyColor,
  armColor,
  facing,
  size = 'md',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);

  const bodyHex = resolveHeroHex(bodyColor, '#F05A1A');
  const armHex = resolveHeroHex(armColor, bodyHex);
  const latestHexRef = useRef<{ bodyHex: string; armHex: string }>({ bodyHex, armHex });
  latestHexRef.current = { bodyHex, armHex };

  const colorRefs = useRef<ColorRefs>({
    bodyMats: [],
    armMats: [],
    rimLight: null,
    glowMat: null,
  });

  // Update cloned materials, rim light, and under-glow cleanly if colors change without recreating WebGL context
  useEffect(() => {
    const refs = colorRefs.current;
    const bCol = new THREE.Color(bodyHex);
    const aCol = new THREE.Color(armHex);
    for (const m of refs.bodyMats) {
      m.color.copy(bCol);
      m.needsUpdate = true;
    }
    for (const m of refs.armMats) {
      m.color.copy(aCol);
      m.needsUpdate = true;
    }
    if (refs.rimLight) {
      refs.rimLight.color.copy(bCol);
    }
    if (refs.glowMat) {
      const nextGlowTex = createUnderGlowTexture(bodyHex);
      if (nextGlowTex) {
        const prevMap = refs.glowMat.map;
        refs.glowMat.map = nextGlowTex;
        refs.glowMat.needsUpdate = true;
        prevMap?.dispose();
      }
    }
  }, [bodyHex, armHex]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') {
      setFallbackMode(true);
      return;
    }

    let disposed = false;
    setFallbackMode(false);
    setModelLoaded(false);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackMode(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.pointerEvents = 'none';
    container.innerHTML = '';
    container.appendChild(canvas);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) setFallbackMode(true);
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();

    // Dynamic Low 3/4 Hero Camera (true eye-level sports broadcast portrait — NEVER top-down!)
    const width = Math.max(1, container.clientWidth || 240);
    const height = Math.max(1, container.clientHeight || 190);
    renderer.setSize(width, height, false);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 20);
    if (facing === 'front') {
      camera.position.set(0, 0.30, 1.48);
      camera.lookAt(0, 0.18, 0);
    } else {
      // Slight lateral counterbalance so angled robot stays dead-center in frame at heroic low angle
      const camX = facing === 'right' ? 0.08 : -0.08;
      camera.position.set(camX, 0.27, 1.42);
      camera.lookAt(0, 0.17, 0);
    }

    // 3-Point Stadium Broadcast Lighting (Key + Cool Fill + Vivid Team Rim Backlight)
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x0b1222, 1.05);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.5);
    keyLight.position.set(facing === 'left' ? -2.2 : 2.2, 2.4, 2.6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xbae6fd, 1.15);
    fillLight.position.set(facing === 'left' ? 2.4 : -2.4, 1.1, 1.6);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(new THREE.Color(bodyHex), 2.4);
    rimLight.position.set(facing === 'left' ? 1.4 : -1.4, 1.5, -2.5);
    scene.add(rimLight);

    const underKey = new THREE.PointLight(0xffffff, 0.65, 3.2);
    underKey.position.set(0, 0.15, 0.9);
    scene.add(underKey);

    // Owned studio under-glow reflection disc (disposed safely on unmount)
    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];
    const ownedTextures: THREE.Texture[] = [];

    const glowGeo = new THREE.PlaneGeometry(1.38, 1.38);
    ownedGeometries.push(glowGeo);
    const glowTex = createUnderGlowTexture(bodyHex);
    if (glowTex) ownedTextures.push(glowTex);
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowTex ?? undefined,
      color: glowTex ? 0xffffff : new THREE.Color(bodyHex),
      transparent: true,
      opacity: glowTex ? 0.85 : 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    ownedMaterials.push(glowMat);
    const glowDisc = new THREE.Mesh(glowGeo, glowMat);
    glowDisc.rotation.x = -Math.PI / 2;
    glowDisc.position.y = 0.002;
    scene.add(glowDisc);

    const heroStage = new THREE.Group();
    scene.add(heroStage);

    // Base yaw: 'right' faces +38 deg toward right rival; 'left' faces -38 deg toward left rival; 'front' faces viewer with hero 3/4 presence
    const baseYaw =
      facing === 'right'
        ? 0.66
        : facing === 'left'
          ? -0.66
          : 0.20;
    heroStage.rotation.y = baseYaw;

    colorRefs.current = {
      bodyMats: [],
      armMats: [],
      rimLight,
      glowMat,
    };

    const baseUrl =
      typeof import.meta !== 'undefined' &&
      import.meta.env &&
      typeof import.meta.env.BASE_URL === 'string'
        ? import.meta.env.BASE_URL
        : '/';
    const normBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const glbUrl =
      gameType === 'sumo'
        ? `${normBase}robots/e-mega-sumo-v1.glb`
        : `${normBase}robots/e-soccerbot-v1.glb`;

    void loadCachedGlbScene(glbUrl).then(
      (clonedScene) => {
        if (disposed) return;

        const toRemove: THREE.Object3D[] = [];
        clonedScene.traverse((obj) => {
          if (/studio_floor/i.test(obj.name)) toRemove.push(obj);
        });
        toRemove.forEach((f) => f.parent?.remove(f));

        const rawBox = new THREE.Box3().setFromObject(clonedScene);
        const rawSize = new THREE.Vector3();
        rawBox.getSize(rawSize);
        const horizMax = Math.max(rawSize.x, rawSize.z, 0.001);
        const targetSpan = gameType === 'sumo' ? 0.88 : 0.92;
        clonedScene.scale.setScalar(targetSpan / horizMax);

        const orientWrap = new THREE.Group();
        orientWrap.add(clonedScene);

        // Normalize so the robot's front scoop / sumo plow ALWAYS faces +Z (toward camera) before heroStage yaw
        if (gameType === 'sumo') {
          clonedScene.rotation.y = Math.PI;
        } else {
          // scene.ts uses -PI/2 (if rawSize.z > rawSize.x*1.08) or PI to face +X; subtract PI/2 to face +Z
          clonedScene.rotation.y = rawSize.z > rawSize.x * 1.08 ? Math.PI : Math.PI / 2;
        }
        orientWrap.updateMatrixWorld(true);

        const normBox = new THREE.Box3().setFromObject(orientWrap);
        const normCenter = new THREE.Vector3();
        normBox.getCenter(normCenter);
        clonedScene.position.set(-normCenter.x, -normBox.min.y, -normCenter.z);

        // Always tint from latestHexRef.current so async GLB completion never paints stale initial defaults!
        const bCol = new THREE.Color(latestHexRef.current.bodyHex);
        const aCol = new THREE.Color(latestHexRef.current.armHex);
        const bodyMats: THREE.MeshStandardMaterial[] = [];
        const armMats: THREE.MeshStandardMaterial[] = [];

        // Deep-clone materials (never mutate cached template!) and tint body vs arm/plow accurately
        clonedScene.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) || !obj.material) return;
          obj.castShadow = false;
          obj.receiveShadow = false;

          const cloneAndTint = (mat: THREE.Material): THREE.Material => {
            const cloned = mat.clone();
            ownedMaterials.push(cloned);
            if (!(cloned instanceof THREE.MeshStandardMaterial)) return cloned;

            if (gameType === 'sumo') {
              if (isSumoArmNode(obj.name, cloned.name)) {
                cloned.color.copy(aCol);
                armMats.push(cloned);
              } else if (isSumoBodyNode(obj.name, cloned.name)) {
                cloned.color.copy(bCol);
                bodyMats.push(cloned);
              }
            } else {
              const isPlaMat = /erovoutika_orange_pla/i.test(cloned.name);
              const armNode = isSoccerArmNode(obj);
              if (isPlaMat) {
                if (armNode) {
                  cloned.color.copy(aCol);
                  armMats.push(cloned);
                } else {
                  cloned.color.copy(bCol);
                  bodyMats.push(cloned);
                }
              }
            }
            cloned.needsUpdate = true;
            return cloned;
          };

          obj.material = Array.isArray(obj.material)
            ? obj.material.map(cloneAndTint)
            : cloneAndTint(obj.material);
        });

        colorRefs.current.bodyMats = bodyMats;
        colorRefs.current.armMats = armMats;

        heroStage.clear();
        heroStage.add(orientWrap);
        setModelLoaded(true);
        renderer.render(scene, camera);
      },
      () => {
        if (!disposed) setFallbackMode(true);
      },
    );

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            if (disposed) return;
            const rect = entries[0]?.contentRect;
            if (!rect || rect.width < 2 || rect.height < 2) return;
            camera.aspect = rect.width / rect.height;
            camera.updateProjectionMatrix();
            renderer.setSize(rect.width, rect.height, false);
            renderer.render(scene, camera);
          })
        : null;
    resizeObserver?.observe(container);

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const swayAmplitude = facing === 'front' ? 0.11 : 0.065; // ~±6.3 deg on podium, ~±3.7 deg in VS face-off

    const animate = (now: number) => {
      if (disposed) return;
      const elapsedSec = (now - t0) * 0.001;
      heroStage.rotation.y = baseYaw + Math.sin(elapsedSec * 1.45) * swayAmplitude;
      heroStage.position.y = Math.sin(elapsedSec * 2.1) * 0.009;
      glowDisc.scale.setScalar(0.96 + Math.sin(elapsedSec * 2.1) * 0.04);
      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };

    if (prefersReducedMotion) {
      renderer.render(scene, camera);
    } else {
      rafId = window.requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost, false);

      // Dispose ONLY owned geometries/materials/textures — NEVER shared cached GLB geometries/textures!
      for (const mat of ownedMaterials) mat.dispose();
      for (const geo of ownedGeometries) geo.dispose();
      for (const tex of ownedTextures) tex.dispose();

      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
      colorRefs.current = { bodyMats: [], armMats: [], rimLight: null, glowMat: null };
    };
  }, [gameType, facing]);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center select-none ${SIZE_CLASSES[size]} ${className}`}
      data-robot-hero-3d={gameType}
      data-robot-facing={facing}
    >
      {fallbackMode ? (
        <StaticRobotFallback
          gameType={gameType}
          bodyHex={bodyHex}
          armHex={armHex}
          facing={facing}
        />
      ) : (
        <>
          <div ref={containerRef} className="h-full w-full" />
          {!modelLoaded && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-75">
              <StaticRobotFallback
                gameType={gameType}
                bodyHex={bodyHex}
                armHex={armHex}
                facing={facing}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
};
