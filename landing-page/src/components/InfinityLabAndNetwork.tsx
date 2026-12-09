import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, GraduationCap, Handshake, MoveHorizontal, Search } from 'lucide-react';
import { ACCREDITATIONS, PARTNER_COUNTS, PARTNERS, type PartnerItem } from '../data/eiraData';

type PartnerGroup = 'schools' | 'industry' | 'sponsors';

interface LabPhotoTile {
  id: string;
  src: string;
  caption: string;
}

const LAB_PHOTOS: LabPhotoTile[] = [
  {
    id: 'automation-house',
    src: 'https://eira.erovoutika.ph/hero/automation-house.jpg',
    caption: 'Smart Automation House',
  },
  {
    id: 'erovoutika-booth',
    src: 'https://eira.erovoutika.ph/hero/erovoutika-booth.jpg',
    caption: 'Erovoutika Expo Booth',
  },
  {
    id: 'community-teach',
    src: 'https://eira.erovoutika.ph/community/teach.jpg',
    caption: 'Instructor Lab Coaching',
  },
  {
    id: 'sumo-arena',
    src: 'https://eira.erovoutika.ph/hero/sumo-arena.jpg',
    caption: 'National Sumo Arena',
  },
  {
    id: 'competition-track',
    src: 'https://eira.erovoutika.ph/hero/competition-track.jpg',
    caption: 'Autonomous Track Arena',
  },
  {
    id: 'robot-soccer',
    src: 'https://eira.erovoutika.ph/hero/robot-soccer.jpg',
    caption: 'Robot Soccer Qualifier',
  },
  {
    id: 'community-learn',
    src: 'https://eira.erovoutika.ph/community/learn.jpg',
    caption: 'Student Cohort Lab',
  },
  {
    id: 'robotics-humanoid',
    src: 'https://eira.erovoutika.ph/hero/robotics-humanoid.jpg',
    caption: 'Humanoid & Sumo Robotics',
  },
  {
    id: 'erobot-electronics',
    src: 'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
    caption: 'Embedded Electronics Lab',
  },
  {
    id: 'hands-on-sumo',
    src: 'https://eira.erovoutika.ph/hero/hands-on-sumo.jpg',
    caption: 'Hands-On Hardware Build',
  },
];

const trimmedLogoCache = new Map<string, string | null>();
const pendingTrimCache = new Map<string, Promise<string | null>>();
const MAX_CONCURRENT_TRIMS = 2;
let activeTrimCount = 0;
const trimWaitQueue: Array<() => void> = [];

async function runWithTrimSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeTrimCount >= MAX_CONCURRENT_TRIMS) {
    await new Promise<void>((resolve) => {
      trimWaitQueue.push(resolve);
    });
  }
  activeTrimCount += 1;
  try {
    return await fn();
  } finally {
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0);
    });
    activeTrimCount -= 1;
    const next = trimWaitQueue.shift();
    if (next) next();
  }
}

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

  const task = runWithTrimSlot(async (): Promise<string | null> => {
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

      // Downscale to <=320px for fast pixel scanning, then crop directly from full-res img
      const maxAnalysisDim = 320;
      const analysisScale = Math.min(1, maxAnalysisDim / Math.max(w, h));
      const aw = Math.max(1, Math.round(w * analysisScale));
      const ah = Math.max(1, Math.round(h * analysisScale));

      const canvas = document.createElement('canvas');
      canvas.width = aw;
      canvas.height = ah;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return url;

      ctx.drawImage(img, 0, 0, aw, ah);
      const { data } = ctx.getImageData(0, 0, aw, ah);

      // Detect uniform light background color from the four corner pixels
      const cornerCoords = [
        [0, 0],
        [aw - 1, 0],
        [0, ah - 1],
        [aw - 1, ah - 1],
      ];
      const lightCorners: [number, number, number][] = [];
      for (const [cx, cy] of cornerCoords) {
        const idx = (cy * aw + cx) * 4;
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
      const rowCounts = new Uint32Array(ah);
      const colCounts = new Uint32Array(aw);
      for (let y = 0; y < ah; y++) {
        const rowOffset = y * aw;
        for (let x = 0; x < aw; x++) {
          if (isInk((rowOffset + x) * 4)) {
            rowCounts[y]++;
            colCounts[x]++;
          }
        }
      }

      const minRowInk = Math.max(2, Math.floor(aw * 0.002));
      const minColInk = Math.max(2, Math.floor(ah * 0.002));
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
        const rowOffset = y * aw;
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

      const aMinY = y1Start + ySpan2[0];
      const aMaxY = y1Start + ySpan2[1];
      const aMinX = x1Start + xSpan2[0];
      const aMaxX = x1Start + xSpan2[1];

      const minX = Math.max(0, Math.floor(aMinX / analysisScale));
      const maxX = Math.min(w - 1, Math.ceil((aMaxX + 1) / analysisScale) - 1);
      const minY = Math.max(0, Math.floor(aMinY / analysisScale));
      const maxY = Math.min(h - 1, Math.ceil((aMaxY + 1) / analysisScale) - 1);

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
      outCtx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
      const trimmedUrl = out.toDataURL('image/png');
      trimmedLogoCache.set(url, trimmedUrl);
      return trimmedUrl;
    } catch {
      return url;
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      pendingTrimCache.delete(url);
    }
  });

  pendingTrimCache.set(url, task);
  return task;
}

function InfinityDepthCanvas() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const drumRef = useRef<HTMLDivElement | null>(null);
  const panelRefs = useRef<Array<HTMLElement | null>>([]);

  const [reducedMotion, setReducedMotion] = useState(false);
  const [stageDims, setStageDims] = useState({ w: 960, h: 380 });

  const spinRef = useRef({
    angle: 0,
    velocity: 0,
    dragging: false,
    lastX: 0,
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const syncDims = () => {
      setStageDims({
        w: Math.max(300, el.clientWidth),
        h: Math.max(240, el.clientHeight),
      });
    };
    syncDims();
    const ro = new ResizeObserver(syncDims);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const count = LAB_PHOTOS.length;
  const stepDeg = 360 / count;
  const isCompact = stageDims.w < 640;
  const panelW = isCompact
    ? Math.round(stageDims.w * 0.7)
    : Math.min(440, Math.round(stageDims.w * 0.43));
  const panelH = Math.round(stageDims.h * (isCompact ? 0.72 : 0.78));
  const gapPx = isCompact ? 10 : 12;
  const radius = Math.round((panelW + gapPx) / (2 * Math.tan(Math.PI / count)));
  const perspectivePx = Math.round(radius * 1.15);

  useEffect(() => {
    if (reducedMotion) return;
    let rafId = 0;
    let isVisible = true;
    let lastTime = performance.now();

    const applyFrame = () => {
      const a = spinRef.current.angle;
      if (drumRef.current) {
        drumRef.current.style.transform = `translateZ(${radius}px) rotateY(${a.toFixed(3)}deg)`;
      }
      for (let i = 0; i < count; i++) {
        const panel = panelRefs.current[i];
        if (!panel) continue;
        const relRad = ((i * stepDeg + a) * Math.PI) / 180;
        const cosVal = Math.cos(relRad);
        // Show only the concave front arc facing the viewer; cleanly fade out rear cylinder panels
        const opacity = cosVal <= 0.12 ? 0 : Math.min(1, (cosVal - 0.12) / 0.45);
        panel.style.opacity = opacity.toFixed(3);
      }
    };

    const tick = (now: number) => {
      if (!isVisible) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const s = spinRef.current;
      if (!s.dragging) {
        s.angle += (s.velocity - 9.5) * dt;
        s.velocity *= Math.exp(-dt * 4.5);
      }

      applyFrame();
      rafId = window.requestAnimationFrame(tick);
    };

    applyFrame();

    const observer = new IntersectionObserver(
      ([entry]) => {
        const nextVisible = Boolean(entry?.isIntersecting);
        if (nextVisible === isVisible) return;
        isVisible = nextVisible;
        if (isVisible && !rafId) {
          lastTime = performance.now();
          rafId = window.requestAnimationFrame(tick);
        } else if (!isVisible && rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { rootMargin: '200px 0px' },
    );

    if (stageRef.current) observer.observe(stageRef.current);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion, radius, count, stepDeg]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    spinRef.current.dragging = true;
    spinRef.current.lastX = e.clientX;
    spinRef.current.velocity = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = spinRef.current;
    if (!s.dragging || reducedMotion) return;
    const dx = e.clientX - s.lastX;
    s.lastX = e.clientX;
    const deltaDeg = -dx * (isCompact ? 0.24 : 0.16);
    s.angle += deltaDeg;
    s.velocity = deltaDeg * 24;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!spinRef.current.dragging) return;
    spinRef.current.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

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

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      role="region"
      aria-label="Continuous 3D panoramic loop of 10 EIRA robotics lab scenes"
      style={{ perspective: `${perspectivePx}px`, touchAction: 'pan-y' }}
      className="relative h-[270px] w-full cursor-grab select-none overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[#0b0e15] active:cursor-grabbing sm:h-[360px] lg:h-[410px]"
    >
      {/* Concave 3D Cylindrical Rotunda Drum */}
      <div
        ref={drumRef}
        className="absolute inset-0 will-change-transform"
        style={{ transformStyle: 'preserve-3d' }}
      >
        {LAB_PHOTOS.map((tile, i) => (
          <figure
            key={tile.id}
            ref={(el) => {
              panelRefs.current[i] = el;
            }}
            style={{
              width: `${panelW}px`,
              height: `${panelH}px`,
              left: '50%',
              top: '50%',
              transform: `translate(-50%, -50%) rotateY(${i * stepDeg}deg) translateZ(${-radius}px)`,
              backfaceVisibility: 'hidden',
            }}
            className="absolute overflow-hidden rounded-[14px] border border-white/12 bg-[#141925] shadow-[0_18px_36px_rgba(0,0,0,0.45)]"
          >
            <img
              src={tile.src}
              alt={tile.caption}
              draggable={false}
              loading="lazy"
              className="h-full w-full select-none object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/30 to-transparent"
            />
            <figcaption className="pointer-events-none absolute inset-x-3 bottom-2.5 truncate font-mono text-[11px] font-medium tracking-[0.04em] text-white/95">
              {tile.caption}
            </figcaption>
          </figure>
        ))}
      </div>

      {/* Subtle left/right cinema edge fades */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 z-20 w-10 bg-gradient-to-r from-[#0b0e15] to-transparent sm:w-20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-20 w-10 bg-gradient-to-l from-[#0b0e15] to-transparent sm:w-20"
      />

      {/* Quiet bottom drag indicator */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-30 -translate-x-1/2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-black/55 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-white/75 backdrop-blur-xs">
          <MoveHorizontal className="h-3 w-3 text-[#f05a1a]" strokeWidth={1.75} />
          Drag to spin 360°
        </span>
      </div>
    </div>
  );
}

function PartnerLogoCard({
  partner,
  enabled,
}: {
  partner: PartnerItem;
  enabled: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [displaySrc, setDisplaySrc] = useState<string | null>(() =>
    partner.logo ? (trimmedLogoCache.get(partner.logo) ?? null) : null,
  );
  const [loading, setLoading] = useState<boolean>(
    () => enabled && Boolean(partner.logo) && !trimmedLogoCache.has(partner.logo!),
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

    if (!enabled) {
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
  }, [partner.logo, enabled]);

  return (
    <div
      title={partner.name}
      tabIndex={0}
      className="flex h-36 w-48 shrink-0 flex-col items-center justify-between gap-2 rounded-[14px] border border-[var(--sc-hairline)] bg-white px-3 py-3 text-[#111827] shadow-xs sm:w-60"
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
  enabled,
}: {
  items: PartnerItem[];
  direction: 'left' | 'right';
  enabled: boolean;
}) {
  const trackClass = direction === 'left' ? 'marquee-track-left' : 'marquee-track-right';

  return (
    <div className="marquee-row overflow-hidden py-1.5">
      <div className={`flex w-max gap-4 ${trackClass}`}>
        {items.map((partner, idx) => (
          <PartnerLogoCard key={`${partner.name}-a-${idx}`} partner={partner} enabled={enabled} />
        ))}
        {items.map((partner, idx) => (
          <PartnerLogoCard key={`${partner.name}-b-${idx}`} partner={partner} enabled={enabled} />
        ))}
      </div>
    </div>
  );
}

function CountUpStat({
  target,
  suffix = '',
}: {
  target: number;
  suffix?: string;
}) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const [val, setVal] = useState(0);
  const startedRef = useRef(false);

  useEffect(() => {
    const el = spanRef.current;
    if (!el || startedRef.current) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      startedRef.current = true;
      setVal(target);
      return;
    }

    let rafId = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || startedRef.current) return;
        startedRef.current = true;
        observer.disconnect();
        const start = performance.now();
        const duration = 850;
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          setVal(Math.round(target * eased));
          if (t < 1) {
            rafId = window.requestAnimationFrame(step);
          } else {
            setVal(target);
          }
        };
        rafId = window.requestAnimationFrame(step);
      },
      { threshold: 0.15 },
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [target]);

  return (
    <span ref={spanRef}>
      {val.toLocaleString()}
      {suffix}
    </span>
  );
}

export function InfinityLabAndNetwork() {
  const [activeGroup, setActiveGroup] = useState<PartnerGroup>('schools');
  const [query, setQuery] = useState('');
  const [partnersVisible, setPartnersVisible] = useState(false);
  const partnersRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (partnersVisible) return;
    const target = partnersRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setPartnersVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '500px 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [partnersVisible]);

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
      className="overflow-x-clip border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)]/50 py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Chapter 12 Header & Interactive 3D Depth Infinity Canvas */}
        <div data-sc-in className="max-w-2xl">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--sc-accent)]">
            12 / Live Labs &amp; National Network
          </p>
          <h2 className="mt-2 font-display text-2xl font-medium leading-tight tracking-tight text-[var(--sc-ink)] sm:text-3xl lg:text-4xl">
            Inside EIRA arenas, backed by 61 Philippine partners
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--sc-ink-soft)] sm:text-base">
            Step inside our real robotics build benches, competition tracks, and CompTIA- and
            PRC-recognized training cohorts across the country.
          </p>
        </div>

        <div data-sc-in className="mt-8">
          <InfinityDepthCanvas />
        </div>

        {/* Real EIRA Figures */}
        <dl
          data-sc-in
          data-sc-stagger="60"
          className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 border-y border-[var(--sc-hairline)] py-8 sm:mt-14 sm:gap-8 sm:py-10 lg:grid-cols-4"
        >
          <div>
            <dd className="font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-3xl lg:text-4xl">
              <CountUpStat target={56000} suffix="+" />
            </dd>
            <dt className="mt-1.5 text-xs text-[var(--sc-ink-soft)] sm:text-sm">
              Learners enrolled
            </dt>
          </div>
          <div>
            <dd className="font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-3xl lg:text-4xl">
              <CountUpStat target={170} suffix="+" />
            </dd>
            <dt className="mt-1.5 text-xs text-[var(--sc-ink-soft)] sm:text-sm">
              Expert instructors
            </dt>
          </div>
          <div>
            <dd className="font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-3xl lg:text-4xl">
              <CountUpStat target={25} suffix="+" />
            </dd>
            <dt className="mt-1.5 text-xs text-[var(--sc-ink-soft)] sm:text-sm">
              Years of experience
            </dt>
          </div>
          <div>
            <dd className="font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-3xl lg:text-4xl">
              <CountUpStat target={61} />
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
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-[7px] px-1.5 text-[11px] font-medium transition-colors duration-150 sm:h-8 sm:min-h-0 sm:gap-1.5 sm:px-3 sm:text-xs ${
                    activeGroup === 'schools'
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
                  }`}
                >
                  <GraduationCap className="hidden h-3.5 w-3.5 shrink-0 sm:inline-block" strokeWidth={1.5} />
                  <span>{PARTNER_COUNTS.schools} Schools</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeGroup === 'industry'}
                  onClick={() => setActiveGroup('industry')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-[7px] px-1.5 text-[11px] font-medium transition-colors duration-150 sm:h-8 sm:min-h-0 sm:gap-1.5 sm:px-3 sm:text-xs ${
                    activeGroup === 'industry'
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
                  }`}
                >
                  <Building2 className="hidden h-3.5 w-3.5 shrink-0 sm:inline-block" strokeWidth={1.5} />
                  <span>{PARTNER_COUNTS.industry} Industry</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeGroup === 'sponsors'}
                  onClick={() => setActiveGroup('sponsors')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-[7px] px-1.5 text-[11px] font-medium transition-colors duration-150 sm:h-8 sm:min-h-0 sm:gap-1.5 sm:px-3 sm:text-xs ${
                    activeGroup === 'sponsors'
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
                  }`}
                >
                  <Handshake className="hidden h-3.5 w-3.5 shrink-0 sm:inline-block" strokeWidth={1.5} />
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
                  className="h-11 min-h-[44px] w-full rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] pl-9 pr-3 text-base text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:h-10 sm:min-h-0 sm:text-xs"
                />
              </div>
            </div>
          </div>

          <div ref={partnersRef} data-sc-in>
            {query.trim() ? (
              <div className="mt-8 grid grid-cols-1 justify-items-center gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {filteredPartners.map((partner) => (
                  <PartnerLogoCard
                    key={partner.name}
                    partner={partner}
                    enabled={partnersVisible}
                  />
                ))}
                {filteredPartners.length === 0 && (
                  <div className="col-span-full w-full rounded-[14px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-6 text-center text-sm text-[var(--sc-ink-soft)]">
                    No partners match “{query}”.{' '}
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="inline-flex min-h-[44px] cursor-pointer items-center px-2 font-medium text-[var(--sc-accent)] underline"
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
                    <MarqueeRow items={schoolRows[0]} direction="left" enabled={partnersVisible} />
                    <MarqueeRow items={schoolRows[1]} direction="right" enabled={partnersVisible} />
                    <MarqueeRow items={schoolRows[2]} direction="left" enabled={partnersVisible} />
                  </div>
                )}

                {activeGroup === 'industry' && (
                  <div className="space-y-3">
                    <MarqueeRow items={industryRow} direction="left" enabled={partnersVisible} />
                  </div>
                )}

                {activeGroup === 'sponsors' && (
                  <div className="space-y-3">
                    <MarqueeRow items={sponsorRows[0]} direction="left" enabled={partnersVisible} />
                    <MarqueeRow items={sponsorRows[1]} direction="right" enabled={partnersVisible} />
                  </div>
                )}

                <p className="mt-5 text-center text-xs text-[var(--sc-ink-muted)]">
                  Tap or hover any row to pause
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
