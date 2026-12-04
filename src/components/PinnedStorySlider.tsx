import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { PROGRAMS, type ProgramItem, type ProgramTab } from '../data/eiraData';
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
const STEP_DEG = 360 / PANEL_COUNT;
const RADIUS_PX = 340;
const STORY_WHEEL_COOLDOWN_MS = 150;
const WHEEL_STEP_COOLDOWN_MS = 130;

export function PinnedStorySlider({
  onStartTrial,
  onBrowseTracks,
  onSelectProgram,
}: PinnedStorySliderProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const whatIsEiraStageRef = useRef<HTMLDivElement>(null);
  const rotundaStageRef = useRef<HTMLDivElement>(null);
  const mobileStripRef = useRef<HTMLDivElement>(null);
  const dragStartXRef = useRef<number | null>(null);
  const didDragRef = useRef(false);
  const lastStoryWheelRef = useRef<number>(0);
  const lastWheelStepRef = useRef<number>(0);
  const parkRafRef = useRef<number>(0);
  const mobileTouchLockRef = useRef<number>(0);

  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );

  // Top "What is EIRA?" 5-card horizontal peeking showcase state (0..4)
  const [activeCard, setActiveCard] = useState(0);
  const activeCardRef = useRef(0);
  activeCardRef.current = activeCard;

  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(1);
  const [certHighlighted, setCertHighlighted] = useState(false);

  // Bottom wheel-stepped 3D Rotunda state (0..5 -> 01/06..06/06)
  const [activeIdx, setActiveIdx] = useState(0);
  const activeIdxRef = useRef(0);
  activeIdxRef.current = activeIdx;

  const [dragOffsetDeg, setDragOffsetDeg] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const rotundaComplete = activeIdx >= PANEL_COUNT - 1;
  const storyFullyComplete = activeCard >= TOTAL_SHOWCASE_CARDS - 1 && rotundaComplete;
  const activeRailIdx = Math.min(activeCard, RAIL_STEPS.length - 1);
  const railProgressPct = ((activeRailIdx + 1) / RAIL_STEPS.length) * 100;

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const centerMobileCard = (idx: number) => {
    const strip = mobileStripRef.current;
    if (!strip) return;
    const card = strip.children[idx] as HTMLElement | undefined;
    if (!card) return;
    const targetLeft = card.offsetLeft - (strip.clientWidth - card.clientWidth) / 2;
    strip.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  };

  useEffect(() => {
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');

    const fastScrollTo = (targetY: number, duration = 280) => {
      if (parkRafRef.current) window.cancelAnimationFrame(parkRafRef.current);
      const startY = window.scrollY;
      const delta = targetY - startY;
      if (Math.abs(delta) < 2) return;
      let startTime: number | null = null;

      const step = (now: number) => {
        if (startTime === null) startTime = now;
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        window.scrollTo({ top: startY + delta * eased, behavior: 'instant' as ScrollBehavior });
        if (t < 1) {
          parkRafRef.current = window.requestAnimationFrame(step);
        } else {
          parkRafRef.current = 0;
        }
      };

      parkRafRef.current = window.requestAnimationFrame(step);
    };

    const onWheel = (e: WheelEvent) => {
      if (window.innerWidth < 1024 || mqReduce.matches) return;
      if (e.ctrlKey || e.metaKey) return;
      if ((e.target as HTMLElement | null)?.closest?.('[role="dialog"]')) return;

      const vh = window.innerHeight;
      const now = performance.now();

      // 1. Check top "02 / WHAT IS EIRA?" horizontal peeking stage first
      const storyStageEl = whatIsEiraStageRef.current;
      if (storyStageEl) {
        const sRect = storyStageEl.getBoundingClientRect();
        const onWhatIsEira = sRect.top <= vh * 0.45 && sRect.top >= -120;
        if (onWhatIsEira) {
          const curCard = activeCardRef.current;
          const storyStageTopDoc = sRect.top + window.scrollY;

          if (e.deltaY > 10 && curCard < TOTAL_SHOWCASE_CARDS - 1) {
            e.preventDefault();
            e.stopImmediatePropagation();

            if (Math.abs(sRect.top) > 24) {
              fastScrollTo(storyStageTopDoc, 260);
              lastStoryWheelRef.current = now;
              return;
            }

            if (now - lastStoryWheelRef.current >= STORY_WHEEL_COOLDOWN_MS) {
              lastStoryWheelRef.current = now;
              const nextCard = Math.min(TOTAL_SHOWCASE_CARDS - 1, curCard + 1);
              activeCardRef.current = nextCard;
              setActiveCard(nextCard);
            }
            return;
          }

          if (e.deltaY < -10 && curCard > 0) {
            e.preventDefault();
            e.stopImmediatePropagation();

            if (Math.abs(sRect.top) > 24) {
              fastScrollTo(storyStageTopDoc, 260);
              lastStoryWheelRef.current = now;
              return;
            }

            if (now - lastStoryWheelRef.current >= STORY_WHEEL_COOLDOWN_MS) {
              lastStoryWheelRef.current = now;
              const prevCard = Math.max(0, curCard - 1);
              activeCardRef.current = prevCard;
              setActiveCard(prevCard);
            }
            return;
          }
        }
      }

      // 2. Check bottom "Flagship tracks rotunda" stage (01/06 -> 06/06)
      const sectionEl = sectionRef.current;
      const stageEl = rotundaStageRef.current;
      if (!sectionEl || !stageEl) return;

      const stageRect = stageEl.getBoundingClientRect();
      const stageTopDoc = stageRect.top + window.scrollY;

      const enteringOrOnRotunda = stageRect.top <= vh * 0.55 && stageRect.top >= -120;
      if (!enteringOrOnRotunda) return;

      const cur = activeIdxRef.current;

      if (e.deltaY > 6 && cur < PANEL_COUNT - 1) {
        e.preventDefault();
        e.stopImmediatePropagation();

        if (Math.abs(stageRect.top) > 24) {
          fastScrollTo(stageTopDoc, 280);
          lastWheelStepRef.current = now;
          return;
        }

        if (now - lastWheelStepRef.current >= WHEEL_STEP_COOLDOWN_MS) {
          lastWheelStepRef.current = now;
          const next = Math.min(PANEL_COUNT - 1, cur + 1);
          activeIdxRef.current = next;
          setActiveIdx(next);
        }
        return;
      }

      if (e.deltaY < -6 && cur > 0) {
        e.preventDefault();
        e.stopImmediatePropagation();

        if (Math.abs(stageRect.top) > 24) {
          fastScrollTo(stageTopDoc, 280);
          lastWheelStepRef.current = now;
          return;
        }

        if (now - lastWheelStepRef.current >= WHEEL_STEP_COOLDOWN_MS) {
          lastWheelStepRef.current = now;
          const prev = Math.max(0, cur - 1);
          activeIdxRef.current = prev;
          setActiveIdx(prev);
        }
      }
    };

    let mobileRaf = 0;
    const onScroll = () => {
      const sectionEl = sectionRef.current;
      if (!sectionEl) return;
      const storyRect = sectionEl.getBoundingClientRect();

      // Auto-reset both showcase & Rotunda when scrolling back up to Hero Slide 1
      if (storyRect.top > window.innerHeight * 0.6) {
        if (activeCardRef.current !== 0) {
          activeCardRef.current = 0;
          setActiveCard(0);
        }
        if (activeIdxRef.current !== 0) {
          activeIdxRef.current = 0;
          setActiveIdx(0);
        }
        return;
      }

      // Mobile (< 1024px) scroll-linked Rotunda highlight & strip sync
      if (window.innerWidth < 1024 && !mqReduce.matches) {
        if (performance.now() < mobileTouchLockRef.current) return;
        if (mobileRaf) return;
        mobileRaf = window.requestAnimationFrame(() => {
          mobileRaf = 0;
          const stageEl = rotundaStageRef.current;
          if (!stageEl) return;
          const r = stageEl.getBoundingClientRect();
          const vh = window.innerHeight;
          const start = vh * 0.85;
          const end = vh * 0.1;
          if (r.top > start || r.bottom < 0) return;

          const p = Math.min(0.9999, Math.max(0, (start - r.top) / Math.max(start - end, 1)));
          const nextIdx = Math.min(PANEL_COUNT - 1, Math.floor(p * PANEL_COUNT));
          if (nextIdx !== activeIdxRef.current) {
            activeIdxRef.current = nextIdx;
            setActiveIdx(nextIdx);
            centerMobileCard(nextIdx);
          }
        });
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('scroll', onScroll);
      if (parkRafRef.current) window.cancelAnimationFrame(parkRafRef.current);
      if (mobileRaf) window.cancelAnimationFrame(mobileRaf);
    };
  }, []);

  const ringAngle = -activeIdx * STEP_DEG + dragOffsetDeg;

  const stepRotunda = (deltaSteps: number) => {
    mobileTouchLockRef.current = performance.now() + 1400;
    const next = (activeIdxRef.current + deltaSteps + PANEL_COUNT) % PANEL_COUNT;
    activeIdxRef.current = next;
    setActiveIdx(next);
    if (window.innerWidth < 1024) centerMobileCard(next);
  };

  const focusPanel = (targetIdx: number) => {
    mobileTouchLockRef.current = performance.now() + 1400;
    activeIdxRef.current = targetIdx;
    setActiveIdx(targetIdx);
    if (window.innerWidth < 1024) centerMobileCard(targetIdx);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragStartXRef.current = e.clientX;
    didDragRef.current = false;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    if (Math.abs(dx) > 8) {
      didDragRef.current = true;
    }
    setDragOffsetDeg(dx * 0.24);
  };

  const finishDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    setIsDragging(false);

    if (Math.abs(dx) > 30) {
      const stepsDelta = Math.round((-dx * 0.24) / STEP_DEG) || (dx > 0 ? -1 : 1);
      setActiveIdx((prev) => Math.min(PANEL_COUNT - 1, Math.max(0, prev + stepsDelta)));
    }
    setDragOffsetDeg(0);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleOpenProgram = (program: ProgramItem) => {
    if (onSelectProgram) {
      onSelectProgram(program);
    } else {
      onBrowseTracks(program.tab);
    }
  };

  const handlePanelClick = (program: ProgramItem) => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    handleOpenProgram(program);
  };

  const stepShowcase = (delta: number) => {
    setActiveCard((prev) => Math.min(TOTAL_SHOWCASE_CARDS - 1, Math.max(0, prev + delta)));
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
      data-rotunda-complete={storyFullyComplete ? 'true' : 'false'}
      className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)] py-16 sm:py-24 lg:py-0"
    >
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Top Full-Viewport Frame: 02 / WHAT IS EIRA? 4-Step Horizontal Peeking Showcase */}
        <div
          ref={whatIsEiraStageRef}
          className="lg:flex lg:h-[100svh] lg:max-h-[100svh] lg:flex-col lg:justify-center lg:overflow-hidden lg:py-4"
        >
          {/* Header Row */}
          <div
            data-sc-in
            className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"
          >
            <div className="max-w-2xl">
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-accent)] tabular-nums">
                02 / WHAT IS EIRA?
              </span>
              <h2 className="mt-1.5 font-display text-2xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-3xl lg:text-[32px] lg:leading-[1.12]">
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
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:pointer-events-none disabled:opacity-35"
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
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)] disabled:pointer-events-none disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          </div>

          {/* 5-Card Horizontal Peeking Showcase Viewport */}
          <div className="mt-4 overflow-hidden">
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
                onClick={() => activeCard !== 0 && setActiveCard(0)}
                className={`grid w-full shrink-0 grid-cols-1 overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] shadow-[var(--sc-e2)] transition-[opacity,transform] duration-300 ease-out lg:h-[360px] lg:w-[78%] lg:grid-cols-12 xl:h-[390px] ${cardPeekClass(0)}`}
              >
                <div className="relative min-h-[220px] overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-raised)] lg:col-span-6 lg:h-full lg:min-h-0 lg:border-b-0 lg:border-r">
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

                <div className="relative flex flex-col justify-between p-5 lg:col-span-6 lg:p-7">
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
                    <h3 className="mt-2 font-display text-xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-2xl">
                      Start with industry-aligned tracks
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                      Build real hardware and software foundations at your own pace with structured
                      modules crafted by practicing Filipino engineers.
                    </p>
                  </div>
                  <ul className="mt-4 space-y-2 border-t border-[var(--sc-hairline)] pt-4 text-sm text-[var(--sc-ink)]">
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
                onClick={() => activeCard !== 1 && setActiveCard(1)}
                className={`grid w-full shrink-0 grid-cols-1 overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] shadow-[var(--sc-e2)] transition-[opacity,transform] duration-300 ease-out lg:h-[360px] lg:w-[78%] lg:grid-cols-12 xl:h-[390px] ${cardPeekClass(1)}`}
              >
                <div className="flex flex-col justify-center border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)]/70 p-4 sm:p-5 lg:col-span-6 lg:h-full lg:border-b-0 lg:border-r">
                  <div className="rounded-[14px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] p-4">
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
                            className={`flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-[10px] border px-3 py-2 text-left text-xs transition-colors duration-150 ${cls}`}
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

                <div className="relative flex flex-col justify-between p-5 lg:col-span-6 lg:p-7">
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
                    <h3 className="mt-2 font-display text-xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-2xl">
                      Prove it in proctored exams
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                      Test your robotics, electronics, and AI reasoning in timed exam rooms with
                      automated scoring and instant performance tracking.
                    </p>
                  </div>
                  <ul className="mt-4 space-y-2 border-t border-[var(--sc-hairline)] pt-4 text-sm text-[var(--sc-ink)]">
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
                onClick={() => activeCard !== 2 && setActiveCard(2)}
                className={`grid w-full shrink-0 grid-cols-1 overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] shadow-[var(--sc-e2)] transition-[opacity,transform] duration-300 ease-out lg:h-[360px] lg:w-[78%] lg:grid-cols-12 xl:h-[390px] ${cardPeekClass(2)}`}
              >
                <div className="relative flex items-center justify-center border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)]/80 px-5 pb-5 pt-12 sm:px-6 lg:col-span-6 lg:h-full lg:border-b-0 lg:border-r">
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
                    className={`relative w-full max-w-[400px] rounded-[11px] border-2 bg-[#FFFEF9] px-5 py-4 text-[#0F172A] shadow-xl transition-colors duration-200 lg:-rotate-1 ${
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

                <div className="relative flex flex-col justify-between p-5 lg:col-span-6 lg:p-7">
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
                    <h3 className="mt-2 font-display text-xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-2xl">
                      Earn a verifiable microcredential
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                      Every passing exam issues an official digital certificate with a scannable QR
                      code employers and universities can verify in seconds.
                    </p>
                  </div>
                  <ul className="mt-4 space-y-2 border-t border-[var(--sc-hairline)] pt-4 text-sm text-[var(--sc-ink)]">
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
                onClick={() => activeCard !== 3 && setActiveCard(3)}
                className={`grid w-full shrink-0 grid-cols-1 overflow-hidden rounded-[20px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] shadow-[var(--sc-e2)] transition-[opacity,transform] duration-300 ease-out lg:h-[360px] lg:w-[78%] lg:grid-cols-12 xl:h-[390px] ${cardPeekClass(3)}`}
              >
                <div className="relative min-h-[220px] overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-raised)] lg:col-span-6 lg:h-full lg:min-h-0 lg:border-b-0 lg:border-r">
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

                <div className="relative flex flex-col justify-between p-5 lg:col-span-6 lg:p-7">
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
                    <h3 className="mt-2 font-display text-xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-2xl">
                      Showcase your skills on a bigger stage
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                      Put your engineering builds to the test in nationwide qualifiers, autonomous
                      arenas, and international robotics leagues.
                    </p>
                  </div>
                  <ul className="mt-4 space-y-2 border-t border-[var(--sc-hairline)] pt-4 text-sm text-[var(--sc-ink)]">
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
                onClick={() => activeCard !== 4 && setActiveCard(4)}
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
          <div className="mt-4">
            <div className="h-[2px] w-full overflow-hidden rounded-full bg-[var(--sc-hairline-strong)]">
              <div
                className="h-full bg-[var(--sc-accent)] transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                style={{ width: `${railProgressPct}%` }}
              />
            </div>

            <div
              role="tablist"
              aria-label="What is EIRA steps"
              className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4"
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
                    onClick={() => setActiveCard(idx)}
                    className={`flex min-h-[40px] items-center gap-2 rounded-[10px] border px-3 py-1.5 text-left transition-colors duration-150 sm:min-h-0 ${
                      isCurrent
                        ? 'border-[var(--sc-accent)] bg-[var(--sc-canvas)] text-[var(--sc-ink)]'
                        : 'border-transparent bg-transparent text-[var(--sc-ink-soft)] hover:border-[var(--sc-hairline)] hover:bg-[var(--sc-canvas)]/50 hover:text-[var(--sc-ink)]'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isPassed ? 'text-[var(--sc-accent)]' : 'text-[var(--sc-ink-muted)]'
                      }`}
                    >
                      {step.num}
                    </span>
                    <span className="truncate font-display text-xs font-medium sm:text-sm">
                      {step.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Dedicated Full-Viewport Rotunda Frame inside Slide 02 (fits 1280x650 cleanly) */}
        <div
          ref={rotundaStageRef}
          className="mt-12 border-t border-[var(--sc-hairline)] pt-10 lg:mt-0 lg:flex lg:h-[100svh] lg:max-h-[100svh] lg:flex-col lg:justify-center lg:overflow-hidden lg:py-5"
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

            <div className="flex items-center gap-2 motion-reduce:hidden">
              <button
                type="button"
                onClick={() => stepRotunda(-1)}
                aria-label="Previous flagship program"
                className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)]"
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
                className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)]"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* 3D Rotunda Stage (sm+ and motion allowed) */}
          <div className="mt-4 hidden sm:block motion-reduce:hidden">
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishDrag}
              onPointerCancel={finishDrag}
              className="relative mx-auto h-[325px] w-full max-w-5xl select-none overflow-hidden rounded-[20px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/70 cursor-grab active:cursor-grabbing xl:h-[350px]"
              style={{ perspective: '1200px', touchAction: 'pan-y' }}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,var(--sc-surface)_100%)] opacity-60"
              />

              <div className="relative flex h-full w-full items-center justify-center">
                <div
                  className={
                    isDragging
                      ? 'relative h-[268px] w-[264px] will-change-transform'
                      : 'relative h-[268px] w-[264px] transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'
                  }
                  style={{
                    transformStyle: 'preserve-3d',
                    transform: `translateZ(-${RADIUS_PX}px) rotateY(${ringAngle.toFixed(2)}deg)`,
                  }}
                >
                  {FLAGSHIP_PROGRAMS.map((program, idx) => {
                    const isFront = idx === activeIdx;
                    return (
                      <div
                        key={program.id}
                        style={{
                          transform: `rotateY(${idx * STEP_DEG}deg) translateZ(${RADIUS_PX}px)`,
                          backfaceVisibility: 'hidden',
                        }}
                        className="absolute inset-0"
                      >
                        <button
                          type="button"
                          onClick={() => handlePanelClick(program)}
                          className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-[16px] border text-left transition-colors duration-200 ${
                            isFront
                              ? 'border-[var(--sc-accent)] bg-[var(--sc-surface)] shadow-[var(--sc-e3)]'
                              : 'border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/90 opacity-85 hover:opacity-100'
                          }`}
                        >
                          <div className="relative h-28 w-full overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-raised)]">
                            <SafeImage
                              src={program.thumbnail}
                              alt={program.title}
                              fallbackLabel={program.title}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute left-2.5 top-2.5 rounded-[6px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)]/85 px-2 py-0.5 font-mono text-[10px] text-[var(--sc-ink)]">
                              {program.level}
                            </span>
                          </div>

                          <div className="flex flex-1 flex-col justify-between p-4">
                            <div>
                              <p className="font-mono text-[11px] text-[var(--sc-ink-muted)]">
                                {program.category}
                              </p>
                              <h4 className="mt-1 line-clamp-2 font-display text-sm font-medium leading-snug text-[var(--sc-ink)]">
                                {program.title}
                              </h4>
                            </div>

                            <div className="mt-2.5 flex items-center justify-between border-t border-[var(--sc-hairline)] pt-2">
                              <span
                                className={`font-mono text-xs font-medium tabular-nums ${
                                  program.isFree ? 'text-[#3fa876]' : 'text-[var(--sc-ink)]'
                                }`}
                              >
                                {program.price}
                              </span>
                              <span className="text-xs font-medium text-[var(--sc-accent)]">
                                Inspect track
                              </span>
                            </div>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/85 px-3 py-1 font-mono text-[10px] text-[var(--sc-ink-muted)] backdrop-blur-xs">
                Scroll, drag, or click any panel
              </div>
            </div>

            <div className="mt-4 flex items-center justify-center gap-2">
              {FLAGSHIP_PROGRAMS.map((program, idx) => {
                const current = idx === activeIdx;
                return (
                  <button
                    key={program.id}
                    type="button"
                    onClick={() => focusPanel(idx)}
                    aria-label={`Focus ${program.title}`}
                    className={`h-2 rounded-full transition-[width,background-color] duration-200 ${
                      current
                        ? 'w-7 bg-[var(--sc-accent)]'
                        : 'w-2 bg-[var(--sc-hairline-strong)] hover:bg-[var(--sc-ink-muted)]'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Mobile (< 640px) & Reduced-Motion Horizontal Snap Strip */}
          <div
            ref={mobileStripRef}
            onTouchStart={() => {
              mobileTouchLockRef.current = performance.now() + 1800;
            }}
            className="mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 sm:hidden motion-reduce:flex"
          >
            {FLAGSHIP_PROGRAMS.map((program, idx) => {
              const isCurrent = idx === activeIdx;
              return (
                <button
                  key={program.id}
                  type="button"
                  onClick={() => handleOpenProgram(program)}
                  className={`flex w-[16.5rem] shrink-0 snap-center flex-col overflow-hidden rounded-[14px] border bg-[var(--sc-canvas)] text-left transition-colors duration-200 ${
                    isCurrent
                      ? 'border-[var(--sc-accent)]'
                      : 'border-[var(--sc-hairline-strong)]'
                  }`}
                >
                  <div className="h-32 w-full overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-raised)]">
                    <SafeImage
                      src={program.thumbnail}
                      alt={program.title}
                      fallbackLabel={program.title}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="p-4">
                    <span className="font-mono text-[11px] text-[var(--sc-ink-muted)]">
                      {program.category}
                    </span>
                    <h4 className="mt-1 line-clamp-2 font-display text-sm font-medium text-[var(--sc-ink)]">
                      {program.title}
                    </h4>
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="font-mono text-[var(--sc-ink)] tabular-nums">
                        {program.price}
                      </span>
                      <span className="font-medium text-[var(--sc-accent)]">View details</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
