import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface LineFollowerTrackProps {
  onJump: (sectionId: string) => void;
}

const SLIDES = [
  { id: 'hero', num: '01', label: 'Start' },
  { id: 'credentials', num: '02', label: 'Credentials' },
  { id: 'network', num: '03', label: 'Network' },
  { id: 'about', num: '04', label: 'Journey' },
  { id: 'courses', num: '05', label: 'Programs' },
  { id: 'fields', num: '06', label: 'Fields' },
  { id: 'ecosystem', num: '07', label: 'Ecosystem' },
  { id: 'enroll', num: '08', label: 'Enroll' },
  { id: 'contact', num: '09', label: 'Finish' },
];

/**
 * Bespoke scroll-craft signature move:
 * Bottom-center Cinematic Slide Controller + competition-floor line-follower track.
 * Displays current slide index (01 / 09), Prev/Next slide navigation, clickable
 * checkpoints along the orange tape, and the miniature SVG robot cruising as you scroll.
 */
export function LineFollowerTrack({ onJump }: LineFollowerTrackProps) {
  const [activeIdx, setActiveIdx] = useState(0);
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
        tapeFillRef.current.style.transform = `translateY(-50%) scaleX(${p.toFixed(4)})`;
      }
      if (robotRef.current && railTrackRef.current) {
        const travelPx = Math.max(0, railTrackRef.current.clientWidth - 12);
        robotRef.current.style.transform = `translate3d(${(6 + travelPx * p).toFixed(1)}px, -50%, 0) translateX(-50%)`;
      }

      const triggerY = window.innerHeight * 0.45;
      let current = 0;
      for (let i = 0; i < SLIDES.length; i++) {
        const el = document.getElementById(SLIDES[i].id);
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

  const currentSlide = SLIDES[activeIdx] ?? SLIDES[0];
  const hasPrev = activeIdx > 0;
  const hasNext = activeIdx < SLIDES.length - 1;

  const handlePrev = () => {
    if (!hasPrev) return;
    onJump(SLIDES[activeIdx - 1].id);
  };

  const handleNext = () => {
    if (!hasNext) return;
    onJump(SLIDES[activeIdx + 1].id);
  };

  return (
    <aside
      aria-label="Cinematic slide controller and line-follower track"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-3 sm:px-4"
    >
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/92 px-2.5 py-1.5 shadow-[var(--sc-e2)] backdrop-blur-md sm:gap-3.5 sm:px-3.5">
        {/* Previous slide */}
        <button
          type="button"
          onClick={handlePrev}
          disabled={!hasPrev}
          aria-label="Previous slide"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/70 text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:pointer-events-none disabled:opacity-35"
        >
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>

        {/* Current slide readout */}
        <div className="flex min-w-[7.5rem] items-center justify-center gap-1.5 font-mono text-[11px] tabular-nums sm:min-w-[8.75rem]">
          <span className="font-medium text-[var(--sc-accent)]">{currentSlide.num}</span>
          <span className="text-[var(--sc-ink-muted)]">/ 0{SLIDES.length}</span>
          <span className="text-[var(--sc-ink-muted)]" aria-hidden="true">
            ·
          </span>
          <span className="truncate text-[var(--sc-ink)]">{currentSlide.label}</span>
        </div>

        {/* Competition tape rail + SVG line-follower robot (md+) */}
        <div ref={railTrackRef} className="relative hidden h-6 w-48 items-center justify-between md:flex lg:w-56">
          {/* Base tape line */}
          <div className="absolute inset-x-1.5 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-[var(--sc-hairline-strong)]" />

          {/* Traversed orange competition tape */}
          <div
            ref={tapeFillRef}
            className="absolute inset-x-1.5 top-1/2 h-[2px] origin-left rounded-full bg-[var(--sc-accent)] will-change-transform"
            style={{
              transform: 'translateY(-50%) scaleX(0)',
            }}
          />

          {/* Miniature SVG autonomous line-following robot driving left-to-right */}
          <div
            ref={robotRef}
            aria-hidden="true"
            style={{ left: 0, transform: 'translate3d(6px, -50%, 0) translateX(-50%)' }}
            className="pointer-events-none absolute top-1/2 z-20 will-change-transform"
          >
            <svg
              width="20"
              height="16"
              viewBox="0 0 20 16"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              {/* Top & bottom wheels */}
              <rect x="5" y="1" width="9" height="2.2" rx="1" fill="var(--sc-ink-soft)" />
              <rect x="5" y="12.8" width="9" height="2.2" rx="1" fill="var(--sc-ink-soft)" />
              {/* Chassis */}
              <rect
                x="3"
                y="3.2"
                width="13"
                height="9.6"
                rx="2.5"
                fill="var(--sc-canvas)"
                stroke="var(--sc-ink)"
                strokeWidth="1.2"
              />
              {/* Front IR sensor bar on right */}
              <rect x="13.5" y="5" width="2" height="6" rx="0.8" fill="var(--sc-accent)" />
              {/* Status LED */}
              <circle cx="8.5" cy="8" r="1.4" fill="var(--sc-accent)" />
            </svg>
          </div>

          {/* Clickable slide checkpoints */}
          {SLIDES.map((slide, idx) => {
            const passed = idx <= activeIdx;
            const current = idx === activeIdx;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => onJump(slide.id)}
                title={`${slide.num} · ${slide.label}`}
                aria-label={`Go to slide ${slide.num}: ${slide.label}`}
                aria-current={current ? 'step' : undefined}
                className="group relative z-10 flex h-5 w-4 items-center justify-center"
              >
                <span
                  className={`block rounded-full transition-colors duration-150 ${
                    current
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

        {/* Next slide */}
        <button
          type="button"
          onClick={handleNext}
          disabled={!hasNext}
          aria-label="Next slide"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/70 text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:pointer-events-none disabled:opacity-35"
        >
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>
    </aside>
  );
}
