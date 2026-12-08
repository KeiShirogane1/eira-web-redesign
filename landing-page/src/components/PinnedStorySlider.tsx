import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { PROGRAMS, type ProgramItem, type ProgramTab } from '../data/eiraData';
import { GlitchCarousel } from './GlitchCarousel';
import { SafeImage } from './SafeImage';

export interface PinnedStorySliderProps {
  onStartTrial: () => void;
  onBrowseTracks: (tab: ProgramTab) => void;
  onSelectProgram?: (program: ProgramItem) => void;
}

const RAIL_STEPS = [
  { num: '01', label: 'Learn' },
  { num: '02', label: 'Practice' },
  { num: '03', label: 'Get certified' },
  { num: '04', label: 'Compete' },
] as const;

const PRACTICE_OPTIONS = [
  { code: 'A', label: 'Ultrasonic sensor', correct: false },
  { code: 'B', label: 'Infrared (IR) sensor', correct: true },
  { code: 'C', label: 'Temperature sensor', correct: false },
] as const;

const TOTAL_SHOWCASE_CARDS = 5; // 01..04 + 05 Your Turn

const FLAGSHIP_PROGRAMS: ProgramItem[] = [
  ...PROGRAMS.filter((p) => p.tab === 'certifications').slice(0, 4),
  ...PROGRAMS.filter((p) => p.tab === 'training').slice(0, 1),
  ...PROGRAMS.filter((p) => p.tab === 'review').slice(0, 1),
];

const PANEL_COUNT = FLAGSHIP_PROGRAMS.length;
const MOBILE_STEP_COOLDOWN_MS = 240;

export function PinnedStorySlider({
  onStartTrial,
  onBrowseTracks,
  onSelectProgram,
}: PinnedStorySliderProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const whatIsEiraTrackRef = useRef<HTMLDivElement>(null);
  const whatIsEiraStageRef = useRef<HTMLDivElement>(null);
  const rotundaTrackRef = useRef<HTMLDivElement>(null);
  const rotundaStageRef = useRef<HTMLDivElement>(null);
  const syncLockUntilRef = useRef<number>(0);
  const lastMobileCardStepRef = useRef<number>(0);
  const lastMobileRotundaStepRef = useRef<number>(0);

  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );

  // Top "What is EIRA?" 5-card horizontal peeking showcase state (0..4)
  const [activeCard, setActiveCard] = useState(0);
  const activeCardRef = useRef(0);
  activeCardRef.current = activeCard;

  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(1);
  const [certHighlighted, setCertHighlighted] = useState(false);

  // Bottom Glitch Carousel state (0..5 -> 01/06..06/06)
  const [activeIdx, setActiveIdx] = useState(0);
  const activeIdxRef = useRef(0);
  activeIdxRef.current = activeIdx;

  const activeRailIdx = Math.min(activeCard, RAIL_STEPS.length - 1);
  const railProgressPct = ((activeRailIdx + 1) / RAIL_STEPS.length) * 100;

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Unified passive scroll-driven progress for both sticky tracks (desktop + mobile)
  // Zero wheel hijacking: native mouse wheel, trackpad inertia, scrollbar, keyboard, and touch all glide smoothly.
  useEffect(() => {
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let scrollRaf = 0;

    const onScroll = () => {
      if (scrollRaf) return;
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = 0;
        if (mqReduce.matches) return;

        const nowMs = performance.now();
        if (nowMs < syncLockUntilRef.current) return;

        const vh = window.innerHeight;
        const desktop = window.innerWidth >= 1024;
        const stickyTopOffset = desktop ? 0 : 64;

        // 1. 02 / WHAT IS EIRA? sticky track (01/05 -> 05/05)
        const trackEl = whatIsEiraTrackRef.current;
        if (trackEl) {
          const tRect = trackEl.getBoundingClientRect();
          const scrollable = Math.max(1, trackEl.offsetHeight - vh);
          if (tRect.top <= stickyTopOffset + 48 && tRect.bottom >= vh * 0.35) {
            const tp = Math.max(0, Math.min(0.9999, (stickyTopOffset - tRect.top) / scrollable));
            const rawCard = Math.min(
              TOTAL_SHOWCASE_CARDS - 1,
              Math.floor(tp * TOTAL_SHOWCASE_CARDS),
            );
            const curCard = activeCardRef.current;
            if (rawCard !== curCard) {
              if (desktop) {
                activeCardRef.current = rawCard;
                setActiveCard(rawCard);
              } else if (nowMs - lastMobileCardStepRef.current >= MOBILE_STEP_COOLDOWN_MS) {
                const nextCard = curCard + Math.sign(rawCard - curCard);
                lastMobileCardStepRef.current = nowMs;
                activeCardRef.current = nextCard;
                setActiveCard(nextCard);
              }
            }
          } else if (tRect.top > vh * 0.6 && activeCardRef.current !== 0) {
            activeCardRef.current = 0;
            setActiveCard(0);
          } else if (tRect.bottom < vh * 0.25 && activeCardRef.current !== TOTAL_SHOWCASE_CARDS - 1) {
            activeCardRef.current = TOTAL_SHOWCASE_CARDS - 1;
            setActiveCard(TOTAL_SHOWCASE_CARDS - 1);
          }
        }

        // 2. Flagship tracks rotunda sticky track (01/06 -> 06/06)
        const rTrackEl = rotundaTrackRef.current;
        if (rTrackEl) {
          const rRect = rTrackEl.getBoundingClientRect();
          const rScrollable = Math.max(1, rTrackEl.offsetHeight - vh);
          if (rRect.top <= stickyTopOffset + 48 && rRect.bottom >= vh * 0.35) {
            const rp = Math.max(0, Math.min(0.9999, (stickyTopOffset - rRect.top) / rScrollable));
            const rawIdx = Math.min(PANEL_COUNT - 1, Math.floor(rp * PANEL_COUNT));
            const curIdx = activeIdxRef.current;
            if (rawIdx !== curIdx) {
              if (desktop) {
                activeIdxRef.current = rawIdx;
                setActiveIdx(rawIdx);
              } else if (nowMs - lastMobileRotundaStepRef.current >= MOBILE_STEP_COOLDOWN_MS) {
                const nextIdx = curIdx + Math.sign(rawIdx - curIdx);
                lastMobileRotundaStepRef.current = nowMs;
                activeIdxRef.current = nextIdx;
                setActiveIdx(nextIdx);
              }
            }
          } else if (rRect.top > vh * 0.6 && activeIdxRef.current !== 0) {
            activeIdxRef.current = 0;
            setActiveIdx(0);
          } else if (rRect.bottom < vh * 0.25 && activeIdxRef.current !== PANEL_COUNT - 1) {
            activeIdxRef.current = PANEL_COUNT - 1;
            setActiveIdx(PANEL_COUNT - 1);
          }
        }
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
    };
  }, []);

  // Keep scroll position aligned when user clicks arrows/tabs/dots inside a sticky track
  const syncScrollToStep = (trackEl: HTMLDivElement | null, idx: number, total: number) => {
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const vh = window.innerHeight;
    const desktop = window.innerWidth >= 1024;
    const stickyTopOffset = desktop ? 0 : 64;
    // Only adjust page scroll when this track is currently sticky in view
    if (rect.top > stickyTopOffset + 120 || rect.bottom < vh * 0.3) return;
    const scrollable = Math.max(1, trackEl.offsetHeight - vh);
    const trackDocTop = rect.top + window.scrollY;
    const stepProgress = (idx + 0.5) / total;
    const targetY = Math.round(trackDocTop - stickyTopOffset + stepProgress * scrollable);
    syncLockUntilRef.current = performance.now() + 450;
    window.scrollTo({ top: targetY, behavior: 'smooth' });
  };

  const stepRotunda = (deltaSteps: number) => {
    const next = (activeIdxRef.current + deltaSteps + PANEL_COUNT) % PANEL_COUNT;
    activeIdxRef.current = next;
    setActiveIdx(next);
    syncScrollToStep(rotundaTrackRef.current, next, PANEL_COUNT);
  };

  const focusPanel = (targetIdx: number) => {
    activeIdxRef.current = targetIdx;
    setActiveIdx(targetIdx);
    syncScrollToStep(rotundaTrackRef.current, targetIdx, PANEL_COUNT);
  };

  const handleOpenProgram = (program: ProgramItem) => {
    if (onSelectProgram) {
      onSelectProgram(program);
    } else {
      onBrowseTracks(program.tab);
    }
  };

  const selectShowcaseCard = (targetIdx: number) => {
    const clamped = Math.min(TOTAL_SHOWCASE_CARDS - 1, Math.max(0, targetIdx));
    activeCardRef.current = clamped;
    setActiveCard(clamped);
    syncScrollToStep(whatIsEiraTrackRef.current, clamped, TOTAL_SHOWCASE_CARDS);
  };

  const stepShowcase = (delta: number) => {
    selectShowcaseCard(activeCardRef.current + delta);
  };

  const outlinedNumStyle = {
    WebkitTextStroke: '1.5px var(--sc-accent)',
    color: 'transparent',
  } as const;

  const desktopTrackTransform =
    activeCard === 0
      ? 'translate3d(0, 0, 0)'
      : activeCard === TOTAL_SHOWCASE_CARDS - 1
        ? `translate3d(calc(-${activeCard} * (78% + 24px) + 22%), 0, 0)`
        : `translate3d(calc(-${activeCard} * (78% + 24px) + 11%), 0, 0)`;

  const cardPeekClass = (idx: number) =>
    idx === activeCard
      ? 'opacity-100 scale-100'
      : 'cursor-pointer opacity-55 lg:scale-[0.97] hover:opacity-80';

  return (
    <section
      ref={sectionRef}
      id="story"
      data-sc-act="flow"
      className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)]/50 py-6 pb-16 sm:py-16 lg:py-0"
    >
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Screen-reader live region announcing scrollytelling narrative beats */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {`What is EIRA step ${activeCard + 1} of ${TOTAL_SHOWCASE_CARDS}: ${
            RAIL_STEPS[activeCard]?.label ?? 'Start your journey'
          }. Flagship track ${activeIdx + 1} of ${PANEL_COUNT}: ${
            FLAGSHIP_PROGRAMS[activeIdx]?.title ?? ''
          }.`}
        </div>

        {/* Top Full-Viewport Frame: 02 / WHAT IS EIRA? 5-Step Sticky Scroll Track (01/05 -> 05/05) */}
        <div
          ref={whatIsEiraTrackRef}
          className="relative min-h-[340vh] max-lg:min-h-[420vh] motion-reduce:min-h-0"
        >
          <div
            ref={whatIsEiraStageRef}
            className="sticky top-16 flex h-[calc(100svh-4rem)] flex-col justify-center overflow-hidden pb-16 pt-2 lg:top-0 lg:h-[100svh] lg:max-h-[100svh] lg:pb-4 lg:pt-16 motion-reduce:static motion-reduce:h-auto motion-reduce:max-h-none motion-reduce:py-10"
          >
          {/* Header Row */}
          <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-accent)] tabular-nums">
                02 / WHAT IS EIRA?
              </span>
              <h2 className="mt-1 font-display text-xl font-medium tracking-tight text-[var(--sc-ink)] sm:mt-1.5 sm:text-3xl lg:text-[32px] lg:leading-[1.12]">
                From your first lesson to a{' '}
                <em className="italic text-[var(--sc-accent)]">verified</em> certificate
              </h2>
            </div>

            <div className="flex flex-col items-start gap-2 lg:items-end">
              <p className="max-w-sm text-xs leading-relaxed text-[var(--sc-ink-soft)] sm:text-sm lg:text-right">
                EIRA is a microcredentials platform: learn, practice, get certified, and compete,
                all in one place.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stepShowcase(-1)}
                  disabled={activeCard === 0}
                  aria-label="Previous EIRA step"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:pointer-events-none disabled:opacity-35 sm:h-10 sm:w-10"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
                </button>
                <span className="min-w-[4rem] text-center font-mono text-xs text-[var(--sc-ink-muted)] tabular-nums">
                  0{activeCard + 1} / 0{TOTAL_SHOWCASE_CARDS}
                </span>
                <button
                  type="button"
                  onClick={() => stepShowcase(1)}
                  disabled={activeCard === TOTAL_SHOWCASE_CARDS - 1}
                  aria-label="Next EIRA step"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:pointer-events-none disabled:opacity-35 sm:h-10 sm:w-10"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          </div>

          {/* 5-Card Horizontal Peeking Showcase Viewport */}
          <div className="mt-3 overflow-hidden lg:mt-4">
            <div
              className="flex transition-transform duration-300 ease-out motion-reduce:transition-none lg:gap-6"
              style={{
                transform: isDesktop
                  ? desktopTrackTransform
                  : `translate3d(-${activeCard * 100}%, 0, 0)`,
              }}
            >
              {/* CARD 01 · STEP 1 · LEARN */}
              <div
                onClick={() => activeCard !== 0 && selectShowcaseCard(0)}
                className={`grid w-full shrink-0 grid-cols-1 overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] shadow-[var(--sc-e2)] transition-[opacity,transform] duration-300 ease-out md:h-[min(360px,calc(100svh-14.5rem))] md:grid-cols-12 lg:w-[78%] xl:h-[min(390px,calc(100svh-14.5rem))] ${cardPeekClass(0)}`}
              >
                <div className="relative h-[148px] overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-raised)] sm:h-auto sm:min-h-[210px] md:col-span-6 md:h-full md:min-h-0 md:border-b-0 md:border-r">
                  <SafeImage
                    src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                    alt="Erovoutika robotics learning booth and hands-on tracks"
                    fallbackLabel="EIRA robotics labs"
                    className="h-full w-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/40 to-transparent"
                  />
                  <div className="absolute inset-x-4 bottom-3.5 flex flex-wrap gap-1.5">
                    {['Robotics', 'AI', 'Cybersecurity', 'Electronics', 'Blockchain'].map(
                      (topic) => (
                        <span
                          key={topic}
                          className="rounded-full border border-white/20 bg-black/60 px-2.5 py-0.5 font-mono text-[11px] text-white backdrop-blur-xs"
                        >
                          {topic}
                        </span>
                      ),
                    )}
                  </div>
                </div>

                <div className="relative flex flex-col justify-between p-3.5 sm:p-4 md:col-span-6 lg:p-6">
                  <span
                    aria-hidden="true"
                    style={outlinedNumStyle}
                    className="pointer-events-none absolute right-5 top-4 font-display text-5xl font-normal leading-none opacity-80 sm:text-6xl"
                  >
                    01
                  </span>
                  <div className="pr-14">
                    <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-accent)]">
                      STEP 1 · LEARN
                    </span>
                    <h3 className="mt-1 font-display text-lg font-medium tracking-tight text-[var(--sc-ink)] sm:mt-2 sm:text-2xl">
                      Start with industry-aligned tracks
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--sc-ink-soft)] sm:mt-2.5 sm:text-sm">
                      Build real hardware and software foundations at your own pace with structured
                      modules crafted by practicing Filipino engineers.
                    </p>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 border-t border-[var(--sc-hairline)] pt-2.5 text-xs text-[var(--sc-ink)] sm:mt-4 sm:space-y-2 sm:pt-4 sm:text-sm">
                    {[
                      'Self-paced lessons & modules',
                      'Taught by 170+ expert teachers',
                      'Pay with GCash, Maya or bank transfer',
                    ].map((bullet) => (
                      <li key={bullet} className="flex items-center gap-2.5">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--sc-accent)]" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* CARD 02 · STEP 2 · PRACTICE */}
              <div
                onClick={() => activeCard !== 1 && selectShowcaseCard(1)}
                className={`grid w-full shrink-0 grid-cols-1 overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] shadow-[var(--sc-e2)] transition-[opacity,transform] duration-300 ease-out md:h-[min(360px,calc(100svh-14.5rem))] md:grid-cols-12 lg:w-[78%] xl:h-[min(390px,calc(100svh-14.5rem))] ${cardPeekClass(1)}`}
              >
                <div className="flex flex-col justify-center border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)]/70 p-3 sm:p-5 md:col-span-6 md:h-full md:border-b-0 md:border-r">
                  <div className="rounded-[14px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] p-3 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        <span className="font-medium text-[var(--sc-ink)]">10/20</span>
                        <span className="text-[var(--sc-accent)]">55:45</span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3fa876]/35 bg-[#3fa876]/12 px-2.5 py-0.5 font-mono text-[11px] text-[#3fa876]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#3fa876]" />
                        Focus monitoring on
                      </span>
                    </div>

                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--sc-raised)]">
                      <div className="h-full w-1/2 rounded-full bg-[var(--sc-accent)]" />
                    </div>

                    <p className="mt-3 text-sm font-medium leading-snug text-[var(--sc-ink)]">
                      Which sensor lets a line-following robot detect the track?
                    </p>

                    <div className="mt-3 space-y-1.5">
                      {PRACTICE_OPTIONS.map((opt, idx) => {
                        const chosen = selectedAnswer === idx;
                        let cls =
                          'border-[var(--sc-hairline)] bg-[var(--sc-surface)] hover:border-[var(--sc-hairline-strong)]';
                        if (chosen && opt.correct) {
                          cls = 'border-[#3fa876]/70 bg-[#3fa876]/12';
                        } else if (chosen && !opt.correct) {
                          cls = 'border-[#dc4c52]/70 bg-[#dc4c52]/12';
                        }

                        return (
                          <button
                            key={opt.code}
                            type="button"
                            onClick={() => setSelectedAnswer(idx)}
                            className={`flex min-h-[34px] w-full items-center justify-between gap-2.5 rounded-[10px] border px-3 py-1.5 text-left text-xs transition-colors duration-150 sm:min-h-[40px] sm:py-2 ${cls}`}
                          >
                            <span className="flex items-center gap-2.5">
                              <span className="font-mono text-xs font-medium text-[var(--sc-ink-muted)]">
                                {opt.code}
                              </span>
                              <span className="text-[var(--sc-ink)]">{opt.label}</span>
                            </span>
                            {chosen && (
                              <span
                                className={`font-mono text-[11px] font-medium ${
                                  opt.correct ? 'text-[#3fa876]' : 'text-[#dc4c52]'
                                }`}
                              >
                                {opt.correct ? 'Correct' : 'Try again'}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="relative flex flex-col justify-between p-3.5 sm:p-4 md:col-span-6 lg:p-6">
                  <span
                    aria-hidden="true"
                    style={outlinedNumStyle}
                    className="pointer-events-none absolute right-5 top-4 font-display text-5xl font-normal leading-none opacity-80 sm:text-6xl"
                  >
                    02
                  </span>
                  <div className="pr-14">
                    <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-accent)]">
                      STEP 2 · PRACTICE
                    </span>
                    <h3 className="mt-1 font-display text-lg font-medium tracking-tight text-[var(--sc-ink)] sm:mt-2 sm:text-2xl">
                      Prove it in proctored exams
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--sc-ink-soft)] sm:mt-2.5 sm:text-sm">
                      Test your robotics, electronics, and AI reasoning in timed exam rooms with
                      automated scoring and instant performance tracking.
                    </p>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 border-t border-[var(--sc-hairline)] pt-2.5 text-xs text-[var(--sc-ink)] sm:mt-4 sm:space-y-2 sm:pt-4 sm:text-sm">
                    {[
                      'Timed, auto-checked exams',
                      'Focus monitoring on every attempt',
                      'Progress and report cards',
                    ].map((bullet) => (
                      <li key={bullet} className="flex items-center gap-2.5">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--sc-accent)]" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* CARD 03 · STEP 3 · GET CERTIFIED (Authentic Double-Gold EIRA Certificate) */}
              <div
                onClick={() => activeCard !== 2 && selectShowcaseCard(2)}
                className={`grid w-full shrink-0 grid-cols-1 overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] shadow-[var(--sc-e2)] transition-[opacity,transform] duration-300 ease-out md:h-[min(360px,calc(100svh-14.5rem))] md:grid-cols-12 lg:w-[78%] xl:h-[min(390px,calc(100svh-14.5rem))] ${cardPeekClass(2)}`}
              >
                <div className="relative flex items-center justify-center border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)]/80 px-3 pb-3 pt-10 sm:px-5 sm:pb-4 sm:pt-11 md:col-span-6 md:h-full md:border-b-0 md:border-r">
                  {/* Top-Right Emerald Verified Credential Pill (cleanly above certificate) */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCertHighlighted((v) => !v);
                    }}
                    className="absolute right-3.5 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#3fa876]/55 bg-[#12261e] px-3 py-1 font-mono text-[11px] font-medium text-[#6ee7b7] shadow-sm transition-colors duration-150 hover:border-[#6ee7b7]"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
                    <span>
                      {certHighlighted ? 'ID EIRA-2026-88412 · Valid' : 'Verified credential'}
                    </span>
                  </button>

                  {/* Authentic Warm Ivory Double-Gold Border Certificate */}
                  <div
                    className={`relative w-full max-w-[380px] rounded-[11px] border-2 bg-[#FFFEF9] px-4 py-3 text-[#0F172A] shadow-xl transition-colors duration-200 md:px-5 md:py-3.5 lg:-rotate-1 ${
                      certHighlighted ? 'border-[#3fa876]' : 'border-[#C9A24B]'
                    }`}
                  >
                    {/* Inner Gold Inset Frame */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-[5px] rounded-[8px] border border-[#DFC070]"
                    />

                    {/* 3-Column Top Header */}
                    <div className="relative flex items-center justify-between gap-2 border-b border-[#E8DFC5] pb-2.5">
                      <img
                        src="https://eira.erovoutika.ph/eiralogo.png"
                        alt="EIRA"
                        className="h-5 w-auto shrink-0 object-contain"
                      />
                      <div className="min-w-0 text-center">
                        <p className="truncate text-[8.5px] font-bold uppercase tracking-[0.14em] text-[#111827]">
                          EROVOUTIKA INTERNATIONAL ACADEMY
                        </p>
                        <p className="truncate text-[7.5px] text-[#64748B]">
                          Electronics · Robotics · AI · Automation
                        </p>
                      </div>
                      <img
                        src="https://eira.erovoutika.ph/ErovoutikaLogo.png"
                        alt="Erovoutika"
                        className="h-5 w-auto shrink-0 object-contain"
                      />
                    </div>

                    {/* Metallic Gold Title & Editorial Body */}
                    <div className="relative mt-3 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B6892C]">
                        CERTIFICATE OF PROFESSIONAL ACHIEVEMENT
                      </p>
                      <p className="mt-1.5 text-[9.5px] text-[#64748B]">This is to certify that</p>
                      <h4 className="mt-0.5 font-serif text-xl italic leading-tight text-[#0F172A] sm:text-[24px]">
                        Juan Dela Cruz
                      </h4>
                      <p className="mt-1 text-[9.5px] leading-relaxed text-[#475569]">
                        has successfully passed the{' '}
                        <strong className="font-semibold text-[#0F172A]">
                          AI Robotics · Entry Level
                        </strong>{' '}
                        certification
                      </p>
                    </div>

                    {/* 3-Column Footer: Signature | Gold Seal | High-Density QR */}
                    <div className="relative mt-3.5 grid grid-cols-3 items-end gap-2 border-t border-[#E8DFC5] pt-2.5">
                      <div className="flex flex-col items-start">
                        <img
                          src="https://eira.erovoutika.ph/noel-sign.png"
                          alt="Noel Deplomo signature"
                          className="h-7 w-auto object-contain"
                        />
                        <div className="mt-0.5 w-20 border-t border-[#CBD5E1]" />
                        <span className="mt-0.5 text-[8px] font-bold uppercase text-[#0F172A]">
                          NOEL DEPLOMO
                        </span>
                        <span className="text-[7.5px] text-[#64748B]">President</span>
                      </div>

                      <div className="flex justify-center pb-0.5">
                        <img
                          src="https://eira.erovoutika.ph/seal.png"
                          alt="EIRA official gold seal"
                          className="h-8 w-8 object-contain"
                        />
                      </div>

                      <div className="flex flex-col items-end">
                        <svg
                          width="40"
                          height="40"
                          viewBox="0 0 33 33"
                          fill="none"
                          xmlns="http://www.w3.org/2000/svg"
                          aria-label="Certificate QR code"
                          className="h-10 w-10 rounded-[4px] border border-[#E2E8F0] bg-white p-0.5"
                        >
                          {/* 3 Finder Patterns */}
                          <rect x="2" y="2" width="7" height="7" stroke="#0F172A" strokeWidth="1.8" />
                          <rect x="4.5" y="4.5" width="2" height="2" fill="#0F172A" />
                          <rect x="24" y="2" width="7" height="7" stroke="#0F172A" strokeWidth="1.8" />
                          <rect x="26.5" y="4.5" width="2" height="2" fill="#0F172A" />
                          <rect x="2" y="24" width="7" height="7" stroke="#0F172A" strokeWidth="1.8" />
                          <rect x="4.5" y="26.5" width="2" height="2" fill="#0F172A" />
                          {/* High-density data matrix modules */}
                          <rect x="12" y="2" width="2" height="2" fill="#0F172A" />
                          <rect x="16" y="2" width="2" height="4" fill="#0F172A" />
                          <rect x="20" y="3" width="2" height="2" fill="#0F172A" />
                          <rect x="12" y="6" width="3" height="2" fill="#0F172A" />
                          <rect x="19" y="7" width="3" height="2" fill="#0F172A" />
                          <rect x="2" y="12" width="3" height="2" fill="#0F172A" />
                          <rect x="7" y="12" width="2" height="4" fill="#0F172A" />
                          <rect x="11" y="11" width="3" height="3" fill="#0F172A" />
                          <rect x="15" y="11" width="3" height="3" fill="#0F172A" />
                          <rect x="20" y="12" width="2" height="3" fill="#0F172A" />
                          <rect x="24" y="12" width="3" height="2" fill="#0F172A" />
                          <rect x="29" y="12" width="2" height="4" fill="#0F172A" />
                          <rect x="3" y="16" width="2" height="3" fill="#0F172A" />
                          <rect x="11" y="16" width="2" height="3" fill="#0F172A" />
                          <rect x="15" y="16" width="4" height="2" fill="#0F172A" />
                          <rect x="21" y="17" width="3" height="2" fill="#0F172A" />
                          <rect x="26" y="16" width="2" height="3" fill="#0F172A" />
                          <rect x="2" y="20" width="4" height="2" fill="#0F172A" />
                          <rect x="8" y="19" width="2" height="3" fill="#0F172A" />
                          <rect x="13" y="20" width="3" height="2" fill="#0F172A" />
                          <rect x="18" y="20" width="2" height="4" fill="#0F172A" />
                          <rect x="22" y="21" width="3" height="3" fill="#0F172A" />
                          <rect x="27" y="21" width="4" height="2" fill="#0F172A" />
                          <rect x="12" y="25" width="2" height="4" fill="#0F172A" />
                          <rect x="16" y="26" width="3" height="2" fill="#0F172A" />
                          <rect x="21" y="26" width="2" height="5" fill="#0F172A" />
                          <rect x="25" y="25" width="3" height="3" fill="#0F172A" />
                          <rect x="29" y="27" width="2" height="4" fill="#0F172A" />
                          <rect x="15" y="29" width="4" height="2" fill="#0F172A" />
                        </svg>
                        <span className="mt-0.5 font-mono text-[7px] text-[#64748B]">
                          Scan to verify
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="relative flex flex-col justify-between p-3.5 sm:p-4 md:col-span-6 lg:p-6">
                  <span
                    aria-hidden="true"
                    style={outlinedNumStyle}
                    className="pointer-events-none absolute right-5 top-4 font-display text-5xl font-normal leading-none opacity-80 sm:text-6xl"
                  >
                    03
                  </span>
                  <div className="pr-14">
                    <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-accent)]">
                      STEP 3 · GET CERTIFIED
                    </span>
                    <h3 className="mt-1 font-display text-lg font-medium tracking-tight text-[var(--sc-ink)] sm:mt-2 sm:text-2xl">
                      Earn a verifiable microcredential
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--sc-ink-soft)] sm:mt-2.5 sm:text-sm">
                      Every passing exam issues an official digital certificate with a scannable QR
                      code employers and universities can verify in seconds.
                    </p>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 border-t border-[var(--sc-hairline)] pt-2.5 text-xs text-[var(--sc-ink)] sm:mt-4 sm:space-y-2 sm:pt-4 sm:text-sm">
                    {[
                      'QR-verifiable certificates',
                      'CompTIA-authorized training',
                      'PRC-accredited CPD programs',
                    ].map((bullet) => (
                      <li key={bullet} className="flex items-center gap-2.5">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--sc-accent)]" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* CARD 04 · STEP 4 · COMPETE */}
              <div
                onClick={() => activeCard !== 3 && selectShowcaseCard(3)}
                className={`grid w-full shrink-0 grid-cols-1 overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] shadow-[var(--sc-e2)] transition-[opacity,transform] duration-300 ease-out md:h-[min(360px,calc(100svh-14.5rem))] md:grid-cols-12 lg:w-[78%] xl:h-[min(390px,calc(100svh-14.5rem))] ${cardPeekClass(3)}`}
              >
                <div className="relative h-[148px] overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-raised)] sm:h-auto sm:min-h-[210px] md:col-span-6 md:h-full md:min-h-0 md:border-b-0 md:border-r">
                  <SafeImage
                    src="https://eira.erovoutika.ph/hero/sumo-arena.jpg"
                    alt="Autonomous sumo robots competing inside the Erovoutika arena"
                    fallbackLabel="Robolutions and ERamps arena"
                    className="h-full w-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/40 to-transparent"
                  />
                  <div className="absolute inset-x-4 bottom-3.5 flex flex-wrap gap-1.5">
                    {['Robolutions', 'ERamps', 'CRABS'].map((event) => (
                      <span
                        key={event}
                        className="rounded-full border border-white/20 bg-black/60 px-3 py-0.5 font-mono text-[11px] text-white backdrop-blur-xs"
                      >
                        {event}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="relative flex flex-col justify-between p-3.5 sm:p-4 md:col-span-6 lg:p-6">
                  <span
                    aria-hidden="true"
                    style={outlinedNumStyle}
                    className="pointer-events-none absolute right-5 top-4 font-display text-5xl font-normal leading-none opacity-80 sm:text-6xl"
                  >
                    04
                  </span>
                  <div className="pr-14">
                    <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-accent)]">
                      STEP 4 · COMPETE
                    </span>
                    <h3 className="mt-1 font-display text-lg font-medium tracking-tight text-[var(--sc-ink)] sm:mt-2 sm:text-2xl">
                      Showcase your skills on a bigger stage
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--sc-ink-soft)] sm:mt-2.5 sm:text-sm">
                      Put your engineering builds to the test in nationwide qualifiers, autonomous
                      arenas, and international robotics leagues.
                    </p>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 border-t border-[var(--sc-hairline)] pt-2.5 text-xs text-[var(--sc-ink)] sm:mt-4 sm:space-y-2 sm:pt-4 sm:text-sm">
                    {[
                      'Robolutions & ERamps events',
                      'CRABS robotics competitions',
                      'Winners featured on EIRA',
                    ].map((bullet) => (
                      <li key={bullet} className="flex items-center gap-2.5">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--sc-accent)]" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* CARD 05 · YOUR TURN */}
              <div
                onClick={() => activeCard !== 4 && selectShowcaseCard(4)}
                className={`flex w-full shrink-0 flex-col items-center justify-center overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] p-6 text-center shadow-[var(--sc-e2)] transition-[opacity,transform] duration-300 ease-out sm:p-10 lg:h-[360px] lg:w-[78%] xl:h-[390px] ${cardPeekClass(4)}`}
              >
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--sc-accent)]">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                  YOUR TURN
                </span>
                <h3 className="mt-2.5 font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-3xl">
                  Start your journey
                </h3>
                <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                  Join 56,000+ learners building verified robotics skills with EIRA.
                </p>
                <div className="mt-6 flex w-full max-w-sm flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row">
                  <button
                    type="button"
                    onClick={onStartTrial}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-[var(--sc-accent)] px-6 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] sm:min-h-0 sm:h-10"
                  >
                    Start free trial
                  </button>
                  <button
                    type="button"
                    onClick={() => onBrowseTracks('certifications')}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-6 text-sm font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:bg-[var(--sc-raised)] sm:min-h-0 sm:h-10"
                  >
                    Browse certifications
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Clickable Bottom 4-Step Progress Rail */}
          <div className="mt-2.5 lg:mt-4">
            <div className="h-[2px] w-full overflow-hidden rounded-full bg-[var(--sc-hairline-strong)]">
              <div
                className="h-full bg-[var(--sc-accent)] transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                style={{ width: `${railProgressPct}%` }}
              />
            </div>

            <div
              role="tablist"
              aria-label="What is EIRA steps"
              className="mt-2 grid grid-cols-4 gap-1 sm:mt-2.5 sm:gap-2"
            >
              {RAIL_STEPS.map((step, idx) => {
                const isCurrent = activeCard === idx;
                const isPassed = activeCard >= idx;
                return (
                  <button
                    key={step.num}
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    onClick={() => selectShowcaseCard(idx)}
                    className={`flex min-h-[34px] items-center justify-center gap-1 rounded-[10px] border px-1.5 py-1 text-left transition-colors duration-150 sm:min-h-0 sm:justify-start sm:gap-2 sm:px-3 sm:py-1.5 ${
                      isCurrent
                        ? 'border-[var(--sc-accent)] bg-[var(--sc-canvas)] text-[var(--sc-ink)]'
                        : 'border-transparent bg-transparent text-[var(--sc-ink-soft)] hover:border-[var(--sc-hairline)] hover:bg-[var(--sc-canvas)]/50 hover:text-[var(--sc-ink)]'
                    }`}
                  >
                    <span
                      className={`font-mono text-[10px] tabular-nums sm:text-xs ${
                        isPassed ? 'text-[var(--sc-accent)]' : 'text-[var(--sc-ink-muted)]'
                      }`}
                    >
                      {step.num}
                    </span>
                    <span className="truncate font-display text-[10px] font-medium sm:text-sm">
                      {step.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        </div>

        {/* Dedicated Full-Viewport Rotunda Frame inside Slide 02: 6-Step Sticky Scroll Track (01/06 -> 06/06) */}
        <div
          ref={rotundaTrackRef}
          className="relative min-h-[400vh] max-lg:min-h-[500vh] motion-reduce:min-h-0"
        >
        <div
          ref={rotundaStageRef}
          data-rotunda-stage="true"
          className="sticky top-16 flex h-[calc(100svh-4rem)] flex-col justify-center overflow-hidden border-t border-[var(--sc-hairline)] pb-16 pt-2 lg:top-0 lg:h-[100svh] lg:max-h-[100svh] lg:pb-4 lg:pt-20 motion-reduce:static motion-reduce:h-auto motion-reduce:max-h-none motion-reduce:py-10"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-ink-muted)] tabular-nums">
                Tracks &amp; programs
              </span>
              <h3 className="mt-1.5 font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-3xl">
                Flagship tracks rotunda
              </h3>
              <p className="mt-1.5 text-sm text-[var(--sc-ink-soft)]">
                Scroll, drag, or click any flagship panel to inspect exam specs and enroll.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepRotunda(-1)}
                aria-label="Previous flagship program"
                className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] sm:h-10 sm:w-10"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <span className="min-w-[4.5rem] text-center font-mono text-xs text-[var(--sc-ink-muted)] tabular-nums">
                0{activeIdx + 1} / 0{PANEL_COUNT}
              </span>
              <button
                type="button"
                onClick={() => stepRotunda(1)}
                aria-label="Next flagship program"
                className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] sm:h-10 sm:w-10"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* OriginKit-inspired Curling Glitch Carousel (base preset) */}
          <div className="mt-4">
            <GlitchCarousel
              programs={FLAGSHIP_PROGRAMS}
              activeIdx={activeIdx}
              onSelectIndex={focusPanel}
              onOpenProgram={handleOpenProgram}
            />

            <div className="mt-2 flex items-center justify-center gap-1">
              {FLAGSHIP_PROGRAMS.map((program, idx) => {
                const current = idx === activeIdx;
                return (
                  <button
                    key={program.id}
                    type="button"
                    onClick={() => focusPanel(idx)}
                    aria-label={`Focus ${program.title}`}
                    className="inline-flex min-h-[36px] items-center justify-center px-1.5 py-2"
                  >
                    <span
                      className={`block h-2 rounded-full transition-[width,background-color] duration-200 ${
                        current
                          ? 'w-7 bg-[var(--sc-accent)]'
                          : 'w-2 bg-[var(--sc-hairline-strong)] hover:bg-[var(--sc-ink-muted)]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        </div>
      </div>
    </section>
  );
}
