import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';

export interface StoryBarProps {
  onJump: (sectionId: string) => void;
}

const CHAPTERS = [
  { id: 'hero', num: '01', label: 'Hero' },
  { id: 'story', num: '02', label: 'How It Works' },
  { id: 'tracks', num: '03', label: 'Certifications' },
  { id: 'steps', num: '04', label: '4 Easy Steps' },
  { id: 'partners', num: '05', label: 'Live Labs & Network' },
] as const;

export function StoryBar({ onJump }: StoryBarProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [railHovered, setRailHovered] = useState(false);
  const rafRef = useRef<number>(0);
  const activeIdxRef = useRef<number>(0);
  const railTrackRef = useRef<HTMLDivElement | null>(null);
  const tapeFillRef = useRef<HTMLDivElement | null>(null);
  const robotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const update = () => {
      rafRef.current = 0;
      const doc = document.documentElement;
      const maxScroll = Math.max(doc.scrollHeight - window.innerHeight, 1);
      const p = Math.min(1, Math.max(0, window.scrollY / maxScroll));

      if (tapeFillRef.current) {
        tapeFillRef.current.style.transform = `translateX(-50%) scaleY(${p.toFixed(4)})`;
      }
      if (robotRef.current && railTrackRef.current) {
        const travelPx = Math.max(0, railTrackRef.current.clientHeight - 12);
        robotRef.current.style.transform = `translate3d(-50%, ${(6 + travelPx * p).toFixed(1)}px, 0) translateY(-50%)`;
      }

      const triggerY = window.innerHeight * 0.45;
      let current = 0;
      for (let i = 0; i < CHAPTERS.length; i++) {
        const el = document.getElementById(CHAPTERS[i].id);
        if (el && el.getBoundingClientRect().top <= triggerY) {
          current = i;
        }
      }
      if (current !== activeIdxRef.current) {
        activeIdxRef.current = current;
        setActiveIdx(current);
      }
    };

    const onScroll = () => {
      if (!rafRef.current) {
        rafRef.current = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const current = CHAPTERS[activeIdx] ?? CHAPTERS[0];
  const tooltipChapter = hoveredIdx !== null ? CHAPTERS[hoveredIdx] : current;
  const showTooltip = railHovered || hoveredIdx !== null;
  const hasPrev = activeIdx > 0;
  const hasNext = activeIdx < CHAPTERS.length - 1;

  return (
    <>
      {/* Desktop (md+): Ultra-slim vertical right-edge robotics scrollbar */}
      <aside
        aria-label="5-slide vertical robotics scrollbar"
        onMouseEnter={() => setRailHovered(true)}
        onMouseLeave={() => {
          setRailHovered(false);
          setHoveredIdx(null);
        }}
        className="fixed right-2.5 top-1/2 z-30 hidden -translate-y-1/2 md:flex"
      >
        {/* Compact chapter tooltip revealed to the left on hover */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute right-full top-1/2 mr-2.5 -translate-y-1/2 whitespace-nowrap rounded-full border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/95 px-3 py-1 font-mono text-[11px] shadow-[var(--sc-e2)] backdrop-blur-md transition-opacity duration-150 tabular-nums ${
            showTooltip ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <span className="font-medium text-[var(--sc-accent)]">{tooltipChapter.num}</span>
          <span className="text-[var(--sc-ink-muted)]"> / 0{CHAPTERS.length} · </span>
          <span className="text-[var(--sc-ink)]">{tooltipChapter.label}</span>
        </div>

        <div className="flex w-9 flex-col items-center gap-2.5 rounded-full border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/92 py-2.5 shadow-lg backdrop-blur-md">
          {/* Previous chapter (Up) */}
          <button
            type="button"
            onClick={() => hasPrev && onJump(CHAPTERS[activeIdx - 1].id)}
            disabled={!hasPrev}
            aria-label="Previous chapter"
            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/75 text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>

          {/* Compact chapter number */}
          <span className="font-mono text-[10px] font-medium leading-none text-[var(--sc-accent)] tabular-nums">
            {current.num}
          </span>

          {/* Vertical competition-mat tape rail + vertical SVG robot */}
          <div ref={railTrackRef} className="relative flex h-48 w-4 flex-col items-center justify-between py-1">
            {/* Base vertical hairline */}
            <div className="absolute inset-y-1.5 left-1/2 w-[2px] -translate-x-1/2 rounded-full bg-[var(--sc-hairline-strong)]" />

            {/* Traversed orange competition tape (top-to-bottom) */}
            <div
              ref={tapeFillRef}
              className="absolute inset-y-1.5 left-1/2 w-[2px] origin-top rounded-full bg-[var(--sc-accent)] will-change-transform"
              style={{
                transform: 'translateX(-50%) scaleY(0)',
              }}
            />

            {/* Miniature vertical SVG line-following robot (wheels left/right, IR sensor at front/bottom) */}
            <div
              ref={robotRef}
              aria-hidden="true"
              style={{ top: 0, transform: 'translate3d(-50%, 6px, 0) translateY(-50%)' }}
              className="pointer-events-none absolute left-1/2 z-20 will-change-transform"
            >
              <svg
                width="16"
                height="20"
                viewBox="0 0 16 20"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                {/* Left & right drive wheels */}
                <rect x="1" y="5" width="2.2" height="9" rx="1" fill="var(--sc-ink-soft)" />
                <rect x="12.8" y="5" width="2.2" height="9" rx="1" fill="var(--sc-ink-soft)" />
                {/* Chassis */}
                <rect
                  x="3.2"
                  y="3"
                  width="9.6"
                  height="13"
                  rx="2.5"
                  fill="var(--sc-canvas)"
                  stroke="var(--sc-ink)"
                  strokeWidth="1.2"
                />
                {/* Status LED */}
                <circle cx="8" cy="8.5" r="1.4" fill="var(--sc-accent)" />
                {/* Front/bottom IR sensor bar */}
                <rect x="5" y="13.5" width="6" height="2" rx="0.8" fill="var(--sc-accent)" />
              </svg>
            </div>

            {/* 6 clickable checkpoint dots */}
            {CHAPTERS.map((ch, idx) => {
              const passed = idx <= activeIdx;
              const isCurrent = idx === activeIdx;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onJump(ch.id)}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(idx)}
                  onBlur={() => setHoveredIdx(null)}
                  aria-label={`Go to chapter ${ch.num}: ${ch.label}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  className="group relative z-10 flex h-4 w-4 items-center justify-center"
                >
                  <span
                    className={`block rounded-full transition-colors duration-150 ${
                      isCurrent
                        ? 'h-2.5 w-2.5 bg-[var(--sc-accent)]'
                        : passed
                          ? 'h-1.5 w-1.5 bg-[var(--sc-ink-soft)] group-hover:bg-[var(--sc-ink)]'
                          : 'h-1.5 w-1.5 bg-[var(--sc-hairline-strong)] group-hover:bg-[var(--sc-ink-soft)]'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Next chapter (Down) */}
          <button
            type="button"
            onClick={() => hasNext && onJump(CHAPTERS[activeIdx + 1].id)}
            disabled={!hasNext}
            aria-label="Next chapter"
            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/75 text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </aside>

      {/* Mobile (< md): Compact bottom pill that clears the bottom-left chat FAB on 320px+ phones */}
      <aside
        aria-label="5-slide story bar"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-end pl-[80px] pr-3 sm:justify-center sm:px-3 md:hidden"
      >
        <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/92 px-2 py-1.5 shadow-[var(--sc-e2)] backdrop-blur-md sm:gap-2.5 sm:px-2.5">
          <button
            type="button"
            onClick={() => hasPrev && onJump(CHAPTERS[activeIdx - 1].id)}
            disabled={!hasPrev}
            aria-label="Previous chapter"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/75 text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>

          <div className="flex min-w-0 items-center justify-center gap-1 font-mono text-[10.5px] tabular-nums sm:min-w-[7.25rem] sm:gap-1.5 sm:text-[11px]">
            <span className="shrink-0 font-medium text-[var(--sc-accent)]">{current.num}</span>
            <span className="shrink-0 text-[var(--sc-ink-muted)]">/ 0{CHAPTERS.length}</span>
            <span className="shrink-0 text-[var(--sc-ink-muted)]" aria-hidden="true">
              ·
            </span>
            <span className="max-w-[92px] truncate text-[var(--sc-ink)] sm:max-w-none">{current.label}</span>
          </div>

          <button
            type="button"
            onClick={() => hasNext && onJump(CHAPTERS[activeIdx + 1].id)}
            disabled={!hasNext}
            aria-label="Next chapter"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/75 text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </aside>
    </>
  );
}
