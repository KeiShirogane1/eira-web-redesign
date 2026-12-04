import { useEffect, useMemo, useState } from 'react';
import { Building2, GraduationCap, Handshake, Search } from 'lucide-react';
import { ACCREDITATIONS, PARTNER_COUNTS, PARTNERS, type PartnerItem } from '../data/eiraData';

type PartnerGroup = 'schools' | 'industry' | 'sponsors';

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
          ([r, g, b]) => Math.abs(r - bgR) <= 20 && Math.abs(g - bgG) <= 20 && Math.abs(b - bgB) <= 20,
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
      className="flex h-36 w-56 shrink-0 flex-col items-center justify-between gap-2 rounded-[14px] bg-white px-3 py-3 text-[#111827] shadow-xs sm:w-60"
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

export function AccreditationsAndPartners() {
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
    <>
      {/* Slide 2: Real EIRA Figures (count) & Accreditations */}
      <section
        id="credentials"
        data-sc-act="flow"
        className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)] py-20 sm:py-24 lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Real EIRA figures with scroll-craft count */}
          <dl
            data-sc-in
            data-sc-stagger="60"
            className="grid grid-cols-2 gap-8 border-b border-[var(--sc-hairline)] pb-14 lg:grid-cols-4"
          >
            <div>
              <dd className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-4xl">
                <span data-sc-count="0 56,000">56,000</span>+
              </dd>
              <dt className="mt-2 text-sm text-[var(--sc-ink-soft)]">Learners enrolled</dt>
            </div>
            <div>
              <dd className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-4xl">
                <span data-sc-count="0 170">170</span>+
              </dd>
              <dt className="mt-2 text-sm text-[var(--sc-ink-soft)]">Expert instructors</dt>
            </div>
            <div>
              <dd className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-4xl">
                <span data-sc-count="0 25">25</span>+
              </dd>
              <dt className="mt-2 text-sm text-[var(--sc-ink-soft)]">Years of experience</dt>
            </div>
            <div>
              <dd className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] tabular-nums sm:text-4xl">
                <span data-sc-count="0 61">61</span>
              </dd>
              <dt className="mt-2 text-sm text-[var(--sc-ink-soft)]">
                School, industry and sponsor partners
              </dt>
            </div>
          </dl>

          {/* Hairline-structured accreditations (no SaaS card grid) */}
          <div className="mt-14 grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div data-sc-in className="lg:col-span-4">
              <h2 className="font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-3xl">
                Recognized credentials and national accreditations
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                Authorized by CompTIA and accredited by the Professional Regulation Commission for
                continuing professional development.
              </p>
            </div>

            <div
              data-sc-in
              data-sc-stagger="60"
              className="divide-y divide-[var(--sc-hairline)] border-t border-[var(--sc-hairline)] lg:col-span-8 lg:border-t-0"
            >
              {ACCREDITATIONS.map((item) => (
                <div
                  key={item.id}
                  className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:items-baseline sm:gap-4"
                >
                  <div className="text-sm font-medium text-[var(--sc-ink)] sm:col-span-4">
                    {item.issuer}
                  </div>
                  <div className="sm:col-span-6">
                    <div className="text-sm font-medium text-[var(--sc-ink)]">{item.title}</div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--sc-ink-soft)]">
                      {item.detail}
                    </p>
                  </div>
                  <div className="font-mono text-xs text-[var(--sc-ink-muted)] sm:col-span-2 sm:text-right">
                    {item.code ?? 'Active'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Slide 3: Partner Network (3-layer Schools marquee preserved) */}
      <section
        id="network"
        data-sc-act="flow"
        className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)] py-20 sm:py-24 lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div
            data-sc-in
            className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between"
          >
            <div className="max-w-xl">
              <h2 className="font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-3xl">
                Trusted by 61 schools, industry leaders, and sponsors nationwide
              </h2>
              <p className="mt-3 text-base text-[var(--sc-ink-soft)]">
                Academe, government agencies, hardware makers, and competition sponsors across the
                Philippines.
              </p>
            </div>

            {/* Filter Controls */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div
                className="inline-flex rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] p-1"
                role="tablist"
                aria-label="Partner category filter"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeGroup === 'schools'}
                  onClick={() => setActiveGroup('schools')}
                  className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                    activeGroup === 'schools'
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
                  }`}
                >
                  <GraduationCap className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {PARTNER_COUNTS.schools} Schools
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeGroup === 'industry'}
                  onClick={() => setActiveGroup('industry')}
                  className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                    activeGroup === 'industry'
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {PARTNER_COUNTS.industry} Industry
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeGroup === 'sponsors'}
                  onClick={() => setActiveGroup('sponsors')}
                  className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                    activeGroup === 'sponsors'
                      ? 'bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                      : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
                  }`}
                >
                  <Handshake className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {PARTNER_COUNTS.sponsors} Sponsors
                </button>
              </div>

              <div className="relative">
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
                  className="h-9 w-full rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] pl-8 pr-3 text-xs text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:w-44"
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
                  <div className="col-span-full w-full rounded-[14px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] p-6 text-center text-sm text-[var(--sc-ink-soft)]">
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
              <div className="relative mt-10">
                {/* Edge Fades */}
                <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-[var(--sc-canvas)] to-transparent sm:w-24" />
                <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-[var(--sc-canvas)] to-transparent sm:w-24" />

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
      </section>
    </>
  );
}
