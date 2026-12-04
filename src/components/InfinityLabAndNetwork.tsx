import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, GraduationCap, Handshake, Move, RotateCcw, Search } from 'lucide-react';
import { ACCREDITATIONS, PARTNER_COUNTS, PARTNERS, type PartnerItem } from '../data/eiraData';

type PartnerGroup = 'schools' | 'industry' | 'sponsors';
type DepthLayer = 'far' | 'mid' | 'near';

interface LabPhotoTile {
  id: string;
  src: string;
  caption: string;
  layer: DepthLayer;
  left: string;
  top: string;
}

const LAB_PHOTOS: LabPhotoTile[] = [
  // Far layer (soft depth backdrop)
  {
    id: 'automation-house',
    src: 'https://eira.erovoutika.ph/hero/automation-house.jpg',
    caption: 'Smart Automation House',
    layer: 'far',
    left: '4%',
    top: '8%',
  },
  {
    id: 'erovoutika-booth',
    src: 'https://eira.erovoutika.ph/hero/erovoutika-booth.jpg',
    caption: 'Erovoutika Expo Booth',
    layer: 'far',
    left: '78%',
    top: '7%',
  },
  {
    id: 'community-teach',
    src: 'https://eira.erovoutika.ph/community/teach.jpg',
    caption: 'Instructor Lab Coaching',
    layer: 'far',
    left: '6%',
    top: '68%',
  },
  {
    id: 'sumo-arena',
    src: 'https://eira.erovoutika.ph/hero/sumo-arena.jpg',
    caption: 'National Sumo Arena',
    layer: 'far',
    left: '75%',
    top: '68%',
  },
  // Mid layer
  {
    id: 'competition-track',
    src: 'https://eira.erovoutika.ph/hero/competition-track.jpg',
    caption: 'Autonomous Track Arena',
    layer: 'mid',
    left: '24%',
    top: '11%',
  },
  {
    id: 'robot-soccer',
    src: 'https://eira.erovoutika.ph/hero/robot-soccer.jpg',
    caption: 'Robot Soccer Qualifier',
    layer: 'mid',
    left: '56%',
    top: '13%',
  },
  {
    id: 'community-learn',
    src: 'https://eira.erovoutika.ph/community/learn.jpg',
    caption: 'Student Cohort Lab',
    layer: 'mid',
    left: '52%',
    top: '62%',
  },
  // Near layer (crisp foreground)
  {
    id: 'robotics-humanoid',
    src: 'https://eira.erovoutika.ph/hero/robotics-humanoid.jpg',
    caption: 'Humanoid & Sumo Robotics',
    layer: 'near',
    left: '14%',
    top: '39%',
  },
  {
    id: 'erobot-electronics',
    src: 'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
    caption: 'Embedded Electronics Lab',
    layer: 'near',
    left: '39%',
    top: '35%',
  },
  {
    id: 'hands-on-sumo',
    src: 'https://eira.erovoutika.ph/hero/hands-on-sumo.jpg',
    caption: 'Hands-On Hardware Build',
    layer: 'near',
    left: '65%',
    top: '39%',
  },
];

const LAYER_CONFIG: Record<
  DepthLayer,
  {
    factor: number;
    scrollX: number;
    scrollY: number;
    scrollScale: number;
    sizeClass: string;
    baseOpacity: string;
    zClass: string;
  }
> = {
  far: {
    factor: 0.36,
    scrollX: -22,
    scrollY: -28,
    scrollScale: 0.02,
    sizeClass: 'w-36 sm:w-44 aspect-[4/3]',
    baseOpacity: 'opacity-65 hover:opacity-100 focus-within:opacity-100',
    zClass: 'z-10',
  },
  mid: {
    factor: 0.72,
    scrollX: 16,
    scrollY: -12,
    scrollScale: 0.035,
    sizeClass: 'w-44 sm:w-56 aspect-[16/10]',
    baseOpacity: 'opacity-88 hover:opacity-100 focus-within:opacity-100',
    zClass: 'z-20',
  },
  near: {
    factor: 1.15,
    scrollX: -36,
    scrollY: 22,
    scrollScale: 0.055,
    sizeClass: 'w-48 sm:w-64 aspect-[16/10]',
    baseOpacity: 'opacity-100',
    zClass: 'z-30',
  },
};

const trimmedLogoCache = new Map<string, string | null>();
const pendingTrimCache = new Map<string, Promise<string | null>>();

function getPartnerInitials(name: string): string {
  const stopWords = new Set(['of', 'the', 'and', 'de', 'ng', 'in', 'at', 'for']);
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !stopWords.has(w.toLowerCase()));
  if (words.length === 0) return 'EP';
  return words
    .slice(0, 4)
    .map((w) => w[0].toUpperCase())
    .join('');
}

function findSpan(counts: Uint32Array, minCount: number): [number, number] | null {
  let start = -1;
  let end = -1;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] >= minCount) {
      start = i;
      break;
    }
  }
  if (start === -1) return null;
  for (let i = counts.length - 1; i >= start; i--) {
    if (counts[i] >= minCount) {
      end = i;
      break;
    }
  }
  return [start, end];
}

function trimLogoWhitespace(url: string): Promise<string | null> {
  if (trimmedLogoCache.has(url)) {
    return Promise.resolve(trimmedLogoCache.get(url) ?? null);
  }

  const pending = pendingTrimCache.get(url);
  if (pending) return pending;

  const task = (async (): Promise<string | null> => {
    let objectUrl: string | null = null;
    try {
      const res = await fetch(url, { mode: 'cors' });
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.startsWith('image/')) {
        trimmedLogoCache.set(url, null);
        return null;
      }
      const blob = await res.blob();
      objectUrl = URL.createObjectURL(blob);

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objectUrl!;
      });

      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h) return url;

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return url;

      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, w, h);

      // Detect uniform light background color from the four corner pixels
      const cornerCoords = [
        [0, 0],
        [w - 1, 0],
        [0, h - 1],
        [w - 1, h - 1],
      ];
      const lightCorners: [number, number, number][] = [];
      for (const [cx, cy] of cornerCoords) {
        const idx = (cy * w + cx) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];
        if (a > 200 && r > 215 && g > 215 && b > 215) {
          lightCorners.push([r, g, b]);
        }
      }

      let hasLightBg = false;
      let bgR = 255;
      let bgG = 255;
      let bgB = 255;
      if (lightCorners.length >= 3) {
        bgR = Math.round(lightCorners.reduce((s, c) => s + c[0], 0) / lightCorners.length);
        bgG = Math.round(lightCorners.reduce((s, c) => s + c[1], 0) / lightCorners.length);
        bgB = Math.round(lightCorners.reduce((s, c) => s + c[2], 0) / lightCorners.length);
        hasLightBg = lightCorners.every(
          ([r, g, b]) =>
            Math.abs(r - bgR) <= 20 && Math.abs(g - bgG) <= 20 && Math.abs(b - bgB) <= 20,
        );
      }

      const isInk = (idx: number): boolean => {
        const a = data[idx + 3];
        if (a <= 30) return false;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        if (r > 235 && g > 235 && b > 235) return false;
        if (
          hasLightBg &&
          Math.abs(r - bgR) <= 18 &&
          Math.abs(g - bgG) <= 18 &&
          Math.abs(b - bgB) <= 18
        ) {
          return false;
        }
        return true;
      };

      // Pass 1: density-filtered row and column ink counts to reject stray 1-2px noise specs
      const rowCounts = new Uint32Array(h);
      const colCounts = new Uint32Array(w);
      for (let y = 0; y < h; y++) {
        const rowOffset = y * w;
        for (let x = 0; x < w; x++) {
          if (isInk((rowOffset + x) * 4)) {
            rowCounts[y]++;
            colCounts[x]++;
          }
        }
      }

      const minRowInk = Math.max(2, Math.floor(w * 0.002));
      const minColInk = Math.max(2, Math.floor(h * 0.002));
      const ySpan1 = findSpan(rowCounts, minRowInk) ?? findSpan(rowCounts, 1);
      const xSpan1 = findSpan(colCounts, minColInk) ?? findSpan(colCounts, 1);
      if (!ySpan1 || !xSpan1) return url;

      // Pass 2: tight refinement strictly inside the Pass 1 bounds
      const [y1Start, y1End] = ySpan1;
      const [x1Start, x1End] = xSpan1;
      const boxH = y1End - y1Start + 1;
      const boxW = x1End - x1Start + 1;
      const tightRowCounts = new Uint32Array(boxH);
      const tightColCounts = new Uint32Array(boxW);

      for (let y = y1Start; y <= y1End; y++) {
        const rowOffset = y * w;
        for (let x = x1Start; x <= x1End; x++) {
          if (isInk((rowOffset + x) * 4)) {
            tightRowCounts[y - y1Start]++;
            tightColCounts[x - x1Start]++;
          }
        }
      }

      const ySpan2 =
        findSpan(tightRowCounts, Math.max(1, Math.floor(boxW * 0.002))) ??
        findSpan(tightRowCounts, 1);
      const xSpan2 =
        findSpan(tightColCounts, Math.max(1, Math.floor(boxH * 0.002))) ??
        findSpan(tightColCounts, 1);
      if (!ySpan2 || !xSpan2) return url;

      const minY = y1Start + ySpan2[0];
      const maxY = y1Start + ySpan2[1];
      const minX = x1Start + xSpan2[0];
      const maxX = x1Start + xSpan2[1];

      const rawW = maxX - minX + 1;
      const rawH = maxY - minY + 1;
      const pad = Math.min(4, Math.max(2, Math.round(Math.min(rawW, rawH) * 0.01)));
      const sx = Math.max(0, minX - pad);
      const sy = Math.max(0, minY - pad);
      const sw = Math.min(w - sx, rawW + pad * 2);
      const sh = Math.min(h - sy, rawH + pad * 2);
      if (sw <= 0 || sh <= 0) return url;

      const maxDim = 640;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const outW = Math.max(1, Math.round(sw * scale));
      const outH = Math.max(1, Math.round(sh * scale));

      const out = document.createElement('canvas');
      out.width = outW;
      out.height = outH;
      const outCtx = out.getContext('2d');
      if (!outCtx) return url;

      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, outW, outH);
      const trimmedUrl = out.toDataURL('image/png');
      trimmedLogoCache.set(url, trimmedUrl);
      return trimmedUrl;
    } catch {
      return url;
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      pendingTrimCache.delete(url);
    }
  })();

  pendingTrimCache.set(url, task);
  return task;
}

function InfinityDepthCanvas() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const farRef = useRef<HTMLDivElement | null>(null);
  const midRef = useRef<HTMLDivElement | null>(null);
  const nearRef = useRef<HTMLDivElement | null>(null);

  const [reducedMotion, setReducedMotion] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hasDragged, setHasDragged] = useState(false);

  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const currentRef = useRef({ x: 0, y: 0 });
  const scrollTargetRef = useRef(0);
  const scrollCurrentRef = useRef(0);
  const draggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    let rafId = 0;
    let scrollMeasureQueued = false;

    const measureScrollProgress = () => {
      scrollMeasureQueued = false;
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return;
      const vh = window.innerHeight || 1;
      const centerY = rect.top + rect.height * 0.5;
      const raw = (vh * 0.5 - centerY) / (vh * 0.5 + rect.height * 0.5);
      scrollTargetRef.current = Math.max(-1, Math.min(1, raw));
    };

    const onScrollOrResize = () => {
      if (scrollMeasureQueued) return;
      scrollMeasureQueued = true;
      window.requestAnimationFrame(measureScrollProgress);
    };

    measureScrollProgress();
    scrollCurrentRef.current = scrollTargetRef.current;

    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    const applyLayer = (el: HTMLDivElement | null, cfg: (typeof LAYER_CONFIG)[DepthLayer], cx: number, cy: number, s: number) => {
      if (!el) return;
      const x = cx * cfg.factor + s * cfg.scrollX;
      const y = cy * cfg.factor + s * cfg.scrollY;
      const scale = 1 + s * cfg.scrollScale;
      el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    };

    const tick = () => {
      const tx = pointerTargetRef.current.x + dragOffsetRef.current.x;
      const ty = pointerTargetRef.current.y + dragOffsetRef.current.y;
      const cur = currentRef.current;

      cur.x += (tx - cur.x) * 0.09;
      cur.y += (ty - cur.y) * 0.09;
      scrollCurrentRef.current += (scrollTargetRef.current - scrollCurrentRef.current) * 0.12;

      const s = scrollCurrentRef.current;
      applyLayer(farRef.current, LAYER_CONFIG.far, cur.x, cur.y, s);
      applyLayer(midRef.current, LAYER_CONFIG.mid, cur.x, cur.y, s);
      applyLayer(nearRef.current, LAYER_CONFIG.near, cur.x, cur.y, s);

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [reducedMotion]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;

    if (draggingRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      dragOffsetRef.current = {
        x: Math.max(-160, Math.min(160, dragStartRef.current.ox + dx)),
        y: Math.max(-85, Math.min(85, dragStartRef.current.oy + dy)),
      };
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) setHasDragged(true);
      return;
    }

    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    pointerTargetRef.current = {
      x: -nx * 46,
      y: -ny * 26,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    draggingRef.current = true;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: dragOffsetRef.current.x,
      oy: dragOffsetRef.current.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handlePointerLeave = () => {
    if (!draggingRef.current) {
      pointerTargetRef.current = { x: 0, y: 0 };
    }
  };

  const resetView = () => {
    pointerTargetRef.current = { x: 0, y: 0 };
    dragOffsetRef.current = { x: 0, y: 0 };
    setHasDragged(false);
  };

  const groupedLayers = useMemo(
    () => ({
      far: LAB_PHOTOS.filter((p) => p.layer === 'far'),
      mid: LAB_PHOTOS.filter((p) => p.layer === 'mid'),
      near: LAB_PHOTOS.filter((p) => p.layer === 'near'),
    }),
    [],
  );

  if (reducedMotion) {
    return (
      <div className="overflow-hidden rounded-[18px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {LAB_PHOTOS.map((tile) => (
            <figure
              key={tile.id}
              className="overflow-hidden rounded-[12px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)]"
            >
              <img
                src={tile.src}
                alt={tile.caption}
                loading="lazy"
                className="aspect-[16/10] w-full object-cover"
              />
              <figcaption className="px-2.5 py-1.5 text-[11px] font-medium text-[var(--sc-ink-soft)]">
                {tile.caption}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    );
  }

  const renderLayer = (
    layerKey: DepthLayer,
    items: LabPhotoTile[],
    ref: React.RefObject<HTMLDivElement | null>,
  ) => {
    const cfg = LAYER_CONFIG[layerKey];
    return (
      <div
        ref={ref}
        className={`pointer-events-none absolute inset-0 will-change-transform ${cfg.zClass}`}
      >
        {items.map((tile) => {
          const isFocused = activeId === tile.id;
          return (
            <figure
              key={tile.id}
              tabIndex={0}
              onMouseEnter={() => setActiveId(tile.id)}
              onMouseLeave={() => setActiveId((prev) => (prev === tile.id ? null : prev))}
              onFocus={() => setActiveId(tile.id)}
              onBlur={() => setActiveId((prev) => (prev === tile.id ? null : prev))}
              style={{ left: tile.left, top: tile.top }}
              className={`pointer-events-auto absolute overflow-hidden rounded-[12px] border bg-[var(--sc-surface)] shadow-md transition-opacity duration-200 focus:outline-none ${cfg.sizeClass} ${
                isFocused
                  ? 'z-50 border-[var(--sc-accent)] opacity-100 ring-1 ring-[var(--sc-accent)]'
                  : `border-[var(--sc-hairline-strong)] ${cfg.baseOpacity}`
              }`}
            >
              <img
                src={tile.src}
                alt={tile.caption}
                draggable={false}
                loading="lazy"
                className="h-full w-full select-none object-cover"
              />
              <figcaption
                className={`pointer-events-none absolute inset-x-2 bottom-2 truncate rounded-[8px] border border-white/15 bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs transition-opacity duration-200 ${
                  isFocused || layerKey === 'near' ? 'opacity-100' : 'opacity-0'
                }`}
              >
                {tile.caption}
              </figcaption>
            </figure>
          );
        })}
      </div>
    );
  };

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      role="region"
      aria-label="Interactive EIRA robotics lab photo archive"
      className="relative h-[340px] cursor-grab select-none overflow-hidden rounded-[18px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] active:cursor-grabbing sm:h-[420px]"
    >
      {/* Subtle architectural lab grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-35"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, var(--sc-hairline-strong) 1px, transparent 0)',
          backgroundSize: '28px 28px',
        }}
      />

      {renderLayer('far', groupedLayers.far, farRef)}
      {renderLayer('mid', groupedLayers.mid, midRef)}
      {renderLayer('near', groupedLayers.near, nearRef)}

      {/* Subtle corner edge vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-40 rounded-[18px] shadow-[inset_0_0_64px_rgba(0,0,0,0.22)]"
      />

      {/* Compact HUD bar */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-40 flex items-center justify-between gap-2">
        <span className="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/90 px-2.5 font-mono text-[11px] text-[var(--sc-ink-soft)] backdrop-blur-xs">
          <Move className="h-3 w-3 shrink-0 text-[var(--sc-accent)]" strokeWidth={1.75} />
          <span className="truncate">Scroll, move, or drag to explore 10 lab scenes</span>
        </span>
        {hasDragged && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={resetView}
            className="pointer-events-auto inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/95 px-3 text-xs font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)]"
          >
            <RotateCcw className="h-3 w-3 shrink-0" strokeWidth={1.75} />
            Reset view
          </button>
        )}
      </div>
    </div>
  );
}

function PartnerLogoCard({ partner }: { partner: PartnerItem }) {
  const [imgFailed, setImgFailed] = useState(false);
  const [displaySrc, setDisplaySrc] = useState<string | null>(() =>
    partner.logo ? (trimmedLogoCache.get(partner.logo) ?? null) : null,
  );
  const [loading, setLoading] = useState<boolean>(
    () => Boolean(partner.logo) && !trimmedLogoCache.has(partner.logo!),
  );

  useEffect(() => {
    let active = true;
    if (!partner.logo) {
      setDisplaySrc(null);
      setLoading(false);
      return;
    }

    if (trimmedLogoCache.has(partner.logo)) {
      const cached = trimmedLogoCache.get(partner.logo) ?? null;
      setDisplaySrc(cached);
      setImgFailed(cached === null);
      setLoading(false);
      return;
    }

    setDisplaySrc(null);
    setImgFailed(false);
    setLoading(true);

    trimLogoWhitespace(partner.logo).then((trimmed) => {
      if (!active) return;
      setDisplaySrc(trimmed);
      setImgFailed(trimmed === null);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [partner.logo]);

  return (
    <div
      title={partner.name}
      tabIndex={0}
      className="flex h-36 w-56 shrink-0 flex-col items-center justify-between gap-2 rounded-[14px] border border-[var(--sc-hairline)] bg-white px-3 py-3 text-[#111827] shadow-xs sm:w-60"
    >
      <div className="flex h-[76px] w-[88%] items-center justify-center">
        {displaySrc && !imgFailed ? (
          <img
            src={displaySrc}
            alt={partner.name}
            onError={() => setImgFailed(true)}
            className="h-full w-full object-contain"
          />
        ) : loading ? (
          <div className="h-12 w-28 rounded-lg bg-[#eceff4]" />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-14 w-14 flex-col items-center justify-center rounded-full border border-[#d6dce6] bg-[#f4f6fa] text-[#1e293b]"
          >
            <span className="font-display text-xs font-medium tracking-tight">
              {getPartnerInitials(partner.name)}
            </span>
          </div>
        )}
      </div>
      <div className="flex h-8 w-full items-center justify-center">
        <span className="line-clamp-2 text-center text-xs font-medium leading-snug text-[#111827]">
          {partner.name}
        </span>
      </div>
    </div>
  );
}

function MarqueeRow({
  items,
  direction,
}: {
  items: PartnerItem[];
  direction: 'left' | 'right';
}) {
  const trackClass = direction === 'left' ? 'marquee-track-left' : 'marquee-track-right';

  return (
    <div className="marquee-row overflow-hidden py-1.5">
      <div className={`flex w-max gap-4 ${trackClass}`}>
        {items.map((partner, idx) => (
          <PartnerLogoCard key={`${partner.name}-a-${idx}`} partner={partner} />
        ))}
        {items.map((partner, idx) => (
          <PartnerLogoCard key={`${partner.name}-b-${idx}`} partner={partner} />
        ))}
      </div>
    </div>
  );
}

export function InfinityLabAndNetwork() {
  const [activeGroup, setActiveGroup] = useState<PartnerGroup>('schools');
  const [query, setQuery] = useState('');

  const groupPartners = useMemo(
    () => PARTNERS.filter((p) => p.group === activeGroup),
    [activeGroup],
  );

  const filteredPartners = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groupPartners;
    return groupPartners.filter((p) => p.name.toLowerCase().includes(q));
  }, [groupPartners, query]);

  const schoolRows = useMemo(() => {
    const schools = PARTNERS.filter((p) => p.group === 'schools');
    const size = Math.ceil(schools.length / 3);
    return [
      schools.slice(0, size),
      schools.slice(size, size * 2),
      schools.slice(size * 2),
    ];
  }, []);

  const sponsorRows = useMemo(() => {
    const sponsors = PARTNERS.filter((p) => p.group === 'sponsors');
    const mid = Math.ceil(sponsors.length / 2);
    return [sponsors.slice(0, mid), sponsors.slice(mid)];
  }, []);

  const industryRow = useMemo(
    () => PARTNERS.filter((p) => p.group === 'industry'),
    [],
  );

  return (
    <section
      id="partners"
      data-sc-act="flow"
      className="overflow-x-clip border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)] py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Chapter 4 Header & Interactive 3D Depth Infinity Canvas */}
        <div data-sc-in className="max-w-2xl">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--sc-accent)]">
            Chapter 04 · Live Labs &amp; National Network
          </p>
          <h2 className="mt-2 font-display text-2xl font-medium leading-tight tracking-tight text-[var(--sc-ink)] sm:text-3xl lg:text-4xl">
            Inside EIRA arenas, backed by 61 Philippine partners
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--sc-ink-soft)] sm:text-base">
            Explore real robotics build benches, competition tracks, and accredited training
            cohorts recognized by CompTIA and PRC.
          </p>
        </div>

        <div data-sc-in className="mt-8">
          <InfinityDepthCanvas />
        </div>

        {/* Real EIRA Figures (scroll-craft count) */}
        <dl
          data-sc-in
          data-sc-stagger="60"
          className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 border-y border-[var(--sc-hairline)] py-8 sm:mt-14 sm:gap-8 sm:py-10 lg:grid-cols-4"
        >
          <div>
            <dd className="font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-3xl lg:text-4xl">
              <span data-sc-count="0 56,000">56,000</span>+
            </dd>
            <dt className="mt-1.5 text-xs text-[var(--sc-ink-soft)] sm:text-sm">
              Learners enrolled
            </dt>
          </div>
          <div>
            <dd className="font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-3xl lg:text-4xl">
              <span data-sc-count="0 170">170</span>+
            </dd>
            <dt className="mt-1.5 text-xs text-[var(--sc-ink-soft)] sm:text-sm">
              Expert instructors
            </dt>
          </div>
          <div>
            <dd className="font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-3xl lg:text-4xl">
              <span data-sc-count="0 25">25</span>+
            </dd>
            <dt className="mt-1.5 text-xs text-[var(--sc-ink-soft)] sm:text-sm">
              Years of experience
            </dt>
          </div>
          <div>
            <dd className="font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-3xl lg:text-4xl">
              <span data-sc-count="0 61">61</span>
            </dd>
            <dt className="mt-1.5 text-xs text-[var(--sc-ink-soft)] sm:text-sm">
              School, industry and sponsor partners
            </dt>
          </div>
        </dl>

        {/* Compact Hairline Accreditations Row */}
        <div
          data-sc-in
          data-sc-stagger="50"
          className="mt-8 grid grid-cols-1 gap-3 border-b border-[var(--sc-hairline)] pb-10 sm:grid-cols-2 sm:pb-12 lg:grid-cols-5"
        >
          {ACCREDITATIONS.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between rounded-[12px] border border-[var(--sc-hairline)] bg-[var(--sc-raised)] p-4"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--sc-ink)]">{item.issuer}</span>
                  <span className="shrink-0 font-mono text-[10px] text-[var(--sc-ink-muted)]">
                    {item.code ?? 'Active'}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium leading-snug text-[var(--sc-accent)]">
                  {item.title}
                </p>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--sc-ink-soft)]">
                {item.detail}
              </p>
            </div>
          ))}
        </div>

        {/* 61-Partner Network */}
        <div className="mt-12 sm:mt-14">
          <div
            data-sc-in
            className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-6"
          >
            <div className="max-w-xl">
              <h3 className="font-display text-xl font-medium leading-snug tracking-tight text-[var(--sc-ink)] sm:text-2xl">
                Trusted by 61 schools, industry leaders, and sponsors nationwide
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                Academe, government agencies, hardware makers, and competition sponsors across the
                Philippines.
              </p>
            </div>

            {/* Filter Controls */}
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <div
                className="grid w-full grid-cols-3 gap-1 rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-1 sm:inline-flex sm:h-10 sm:w-auto sm:items-center"
                role="tablist"
                aria-label="Partner category filter"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeGroup === 'schools'}
                  onClick={() => setActiveGroup('schools')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] px-2 text-xs font-medium transition-colors duration-150 sm:h-8 sm:min-h-0 sm:px-3 ${
                    activeGroup === 'schools'
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
                  }`}
                >
                  <GraduationCap className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>{PARTNER_COUNTS.schools} Schools</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeGroup === 'industry'}
                  onClick={() => setActiveGroup('industry')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] px-2 text-xs font-medium transition-colors duration-150 sm:h-8 sm:min-h-0 sm:px-3 ${
                    activeGroup === 'industry'
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>{PARTNER_COUNTS.industry} Industry</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeGroup === 'sponsors'}
                  onClick={() => setActiveGroup('sponsors')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] px-2 text-xs font-medium transition-colors duration-150 sm:h-8 sm:min-h-0 sm:px-3 ${
                    activeGroup === 'sponsors'
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
                  }`}
                >
                  <Handshake className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>{PARTNER_COUNTS.sponsors} Sponsors</span>
                </button>
              </div>

              <div className="relative w-full sm:w-52">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--sc-ink-muted)]"
                  strokeWidth={1.5}
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search partners"
                  aria-label="Search partners"
                  className="h-11 min-h-[44px] w-full rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] pl-9 pr-3 text-sm text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:h-10 sm:min-h-0 sm:text-xs"
                />
              </div>
            </div>
          </div>

          <div data-sc-in>
            {query.trim() ? (
              <div className="mt-8 grid grid-cols-1 justify-items-center gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {filteredPartners.map((partner) => (
                  <PartnerLogoCard key={partner.name} partner={partner} />
                ))}
                {filteredPartners.length === 0 && (
                  <div className="col-span-full w-full rounded-[14px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-6 text-center text-sm text-[var(--sc-ink-soft)]">
                    No partners match “{query}”.{' '}
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="font-medium text-[var(--sc-accent)] underline"
                    >
                      Clear search
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="relative mt-8">
                {/* Edge Fades */}
                <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-[var(--sc-surface)] to-transparent sm:w-24" />
                <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-[var(--sc-surface)] to-transparent sm:w-24" />

                {activeGroup === 'schools' && (
                  <div className="space-y-3">
                    <MarqueeRow items={schoolRows[0]} direction="left" />
                    <MarqueeRow items={schoolRows[1]} direction="right" />
                    <MarqueeRow items={schoolRows[2]} direction="left" />
                  </div>
                )}

                {activeGroup === 'industry' && (
                  <div className="space-y-3">
                    <MarqueeRow items={industryRow} direction="left" />
                  </div>
                )}

                {activeGroup === 'sponsors' && (
                  <div className="space-y-3">
                    <MarqueeRow items={sponsorRows[0]} direction="left" />
                    <MarqueeRow items={sponsorRows[1]} direction="right" />
                  </div>
                )}

                <p className="mt-5 text-center text-xs text-[var(--sc-ink-muted)]">
                  Hover any row to pause scrolling
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
