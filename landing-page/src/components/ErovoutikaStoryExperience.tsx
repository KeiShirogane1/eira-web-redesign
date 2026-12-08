import { useEffect, useRef, useState } from 'react';
import { ArrowDown, Moon, Sun } from 'lucide-react';
import { GalleryTunnel } from './GalleryTunnel';
import { SafeImage } from './SafeImage';
import { YansheeRobot3D } from './YansheeRobot3D';

export interface ErovoutikaStoryExperienceProps {
  onEnterLanding: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
}

const MANIFESTO_TEXT =
  'For over twenty-five years, Erovoutika has built real robotics labs, trained Filipino engineers, and turned classrooms into autonomous arenas.';

const ACCENT_WORDS = new Set([
  'Erovoutika',
  'robotics',
  'labs,',
  'Filipino',
  'engineers,',
  'autonomous',
  'arenas.',
]);

const MANIFESTO_WORDS = MANIFESTO_TEXT.split(' ');

interface SpineChapter {
  index: string;
  tag: string;
  title: string;
  description: string;
  metric: string;
  image: string;
  alt: string;
  threshold: number;
  side: 'left' | 'right';
}

const SPINE_CHAPTERS: SpineChapter[] = [
  {
    index: '01',
    tag: 'Engineering Core',
    title: 'Robotics & Automation Engineering',
    description:
      'Industrial automation solutions, embedded microcontroller hardware, and academic robotics kits engineered for real-world deployment.',
    metric: 'Hardware + Embedded Systems',
    image: 'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
    alt: 'Microcontroller and electronics assembly lab at Erovoutika',
    threshold: 0.12,
    side: 'left',
  },
  {
    index: '02',
    tag: 'National Tournaments',
    title: 'Robolutions & CRABS National Arenas',
    description:
      'Annual national and international robotics tournaments uniting student teams, mentors, and coaches across autonomous competition tracks.',
    metric: '20+ Competition Categories',
    image: 'https://eira.erovoutika.ph/hero/robot-soccer.jpg',
    alt: 'Autonomous robot soccer arena during Erovoutika competition',
    threshold: 0.36,
    side: 'right',
  },
  {
    index: '03',
    tag: 'Accredited Academy',
    title: 'CompTIA & PRC Accredited Academy',
    description:
      'Industry-aligned technical certifications and PRC CPD Provider (ECE-2022-014) programs bridging academic study and engineering careers.',
    metric: 'CompTIA · PRC ECE-2022-014',
    image: 'https://eira.erovoutika.ph/hero/hands-on-sumo.jpg',
    alt: 'Students calibrating autonomous sumo robots in an EIRA workshop',
    threshold: 0.62,
    side: 'left',
  },
  {
    index: '04',
    tag: 'Nationwide Ecosystem',
    title: '61 Schools, Industry & 56,000+ Learners',
    description:
      'A growing Philippine STEM ecosystem connecting partner universities, technical instructors, and industry sponsors with the next generation of builders.',
    metric: '56,000+ Learners · 170+ Instructors',
    image: 'https://eira.erovoutika.ph/hero/competition-track.jpg',
    alt: 'Autonomous line-following robotics competition track',
    threshold: 0.85,
    side: 'right',
  },
];

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function ErovoutikaStoryExperience({
  onEnterLanding,
  darkMode,
  onToggleDark,
}: ErovoutikaStoryExperienceProps) {
  const act1Ref = useRef<HTMLElement | null>(null);
  const act2Ref = useRef<HTMLElement | null>(null);
  const act3Ref = useRef<HTMLElement | null>(null);
  const heroClipRef = useRef<HTMLDivElement | null>(null);
  const heroScaleRef = useRef<HTMLDivElement | null>(null);
  const leftPhotoRef = useRef<HTMLDivElement | null>(null);
  const rightPhotoRef = useRef<HTMLDivElement | null>(null);
  const manifestoWordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const spineTrackRef = useRef<HTMLDivElement | null>(null);
  const spineLineRef = useRef<HTMLDivElement | null>(null);
  const spinePulseRef = useRef<HTMLDivElement | null>(null);
  const lastNodeRef = useRef<HTMLDivElement | null>(null);
  const tunnelRef = useRef<HTMLElement | null>(null);
  const tunnelTopDocRef = useRef<number>(0);
  const isSlidingRef = useRef(false);
  const slideTimerRef = useRef<number | null>(null);
  const act3PauseUntilRef = useRef(0);
  const hasPausedAtAct3EndRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const litCountRef = useRef(0);

  const [reducedMotion, setReducedMotion] = useState(false);
  const [litCount, setLitCount] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    reducedMotionRef.current = mq.matches;
    const onMqChange = (e: MediaQueryListEvent) => {
      setReducedMotion(e.matches);
      reducedMotionRef.current = e.matches;
      schedule();
    };
    mq.addEventListener('change', onMqChange);

    let rafId = 0;

    const measure = () => {
      rafId = 0;
      const vh = window.innerHeight || 800;
      const y = window.scrollY;
      const isReduced = reducedMotionRef.current;

      // Act 1: 0 at top of page, 1 as Act 1 scrolls out (direct DOM writes, zero React re-render)
      if (act1Ref.current) {
        const r1 = act1Ref.current.getBoundingClientRect();
        if (r1.bottom > -120 && r1.top < vh + 120) {
          const p1 = clamp01(-r1.top / Math.max(1, r1.height));
          const heroScale = isReduced ? 1 : 1.12 - p1 * 0.12;
          const heroInset = isReduced ? 0 : p1 * 3.5;
          if (heroClipRef.current) {
            heroClipRef.current.style.clipPath = `inset(${heroInset.toFixed(2)}% round ${(heroInset * 5).toFixed(1)}px)`;
          }
          if (heroScaleRef.current) {
            heroScaleRef.current.style.transform = `scale(${heroScale.toFixed(4)})`;
          }
        }
      }

      // Act 2: manifesto progress 0..1 (direct DOM writes, zero React re-render)
      if (act2Ref.current) {
        const r2 = act2Ref.current.getBoundingClientRect();
        if (r2.bottom > -120 && r2.top < vh + 120) {
          let p2 = 0;
          if (r2.height > vh * 1.15) {
            const start = vh * 0.2;
            const end = -(r2.height - vh);
            p2 = clamp01((start - r2.top) / Math.max(1, start - end));
          } else {
            const start = vh * 0.8;
            const end = vh * 0.14;
            p2 = clamp01((start - r2.top) / Math.max(1, start - end));
          }

          if (leftPhotoRef.current) {
            leftPhotoRef.current.style.transform = isReduced
              ? 'none'
              : `translate3d(0, ${((0.5 - p2) * 34).toFixed(1)}px, 0)`;
          }
          if (rightPhotoRef.current) {
            rightPhotoRef.current.style.transform = isReduced
              ? 'none'
              : `translate3d(0, ${((p2 - 0.5) * 34).toFixed(1)}px, 0)`;
          }

          const totalWords = MANIFESTO_WORDS.length;
          for (let idx = 0; idx < totalWords; idx++) {
            const span = manifestoWordRefs.current[idx];
            if (!span) continue;
            const wordStart = idx / totalWords;
            const wordEnd = (idx + 1.6) / totalWords;
            const litFactor = isReduced
              ? 1
              : clamp01((p2 - wordStart * 0.85) / Math.max(0.04, wordEnd - wordStart));
            const opacity = 0.24 + litFactor * 0.76;
            span.style.opacity = opacity.toFixed(3);
            if (ACCENT_WORDS.has(MANIFESTO_WORDS[idx])) {
              span.style.color = litFactor > 0.45 ? 'var(--sc-accent)' : 'var(--sc-ink)';
            }
          }
        }
      }

      // Act 3: vertical signal spine progress aligned dead-center to the 4th milestone node at storyBottomY
      if (spineTrackRef.current && tunnelRef.current) {
        const trackRect = spineTrackRef.current.getBoundingClientRect();
        const trackTopDoc = trackRect.top + y;
        const tunnelTopDoc = Math.round(tunnelRef.current.getBoundingClientRect().top + y);
        tunnelTopDocRef.current = tunnelTopDoc;
        const storyBottomY = Math.max(0, tunnelTopDoc - vh);
        const startY = trackTopDoc - vh * 0.65;
        const rawP3 = clamp01((y - startY) / Math.max(1, storyBottomY - startY));

        let maxNodeProgress = 0.91;
        if (lastNodeRef.current) {
          const nodeRect = lastNodeRef.current.getBoundingClientRect();
          const nodeCenterOffset = nodeRect.top + nodeRect.height / 2 - trackRect.top;
          maxNodeProgress = clamp01(nodeCenterOffset / Math.max(1, trackRect.height));
        }
        const spineProgress = isReduced ? 1 : rawP3 * maxNodeProgress;

        if (spineLineRef.current) {
          spineLineRef.current.style.transform = `scaleY(${spineProgress.toFixed(4)})`;
        }
        if (spinePulseRef.current) {
          const pulseY = spineProgress * trackRect.height;
          spinePulseRef.current.style.transform = `translate3d(-50%, ${pulseY.toFixed(1)}px, 0) translateY(-50%)`;
        }

        let nextLitCount = 0;
        for (let i = 0; i < SPINE_CHAPTERS.length; i++) {
          if (spineProgress >= SPINE_CHAPTERS[i].threshold) {
            nextLitCount = i + 1;
          }
        }
        if (nextLitCount !== litCountRef.current) {
          litCountRef.current = nextLitCount;
          setLitCount(nextLitCount);
        }
      }
    };

    const schedule = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      mq.removeEventListener('change', onMqChange);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Crisp 1-scroll slide transition between bottom of Story (Act 3) and full-screen #tunnel-slide
  useEffect(() => {
    const triggerSlideTo = (targetY: number) => {
      isSlidingRef.current = true;
      window.scrollTo({
        top: targetY,
        behavior: reducedMotionRef.current ? 'auto' : 'smooth',
      });
      if (slideTimerRef.current !== null) {
        window.clearTimeout(slideTimerRef.current);
      }
      slideTimerRef.current = window.setTimeout(() => {
        isSlidingRef.current = false;
        slideTimerRef.current = null;
      }, 700);
    };

    const getTunnelBounds = () => {
      if (!tunnelRef.current) return null;
      const y = window.scrollY;
      const tunnelTop = Math.round(tunnelRef.current.getBoundingClientRect().top + y);
      const storyBottomY = Math.max(0, tunnelTop - window.innerHeight);
      return { y, tunnelTop, storyBottomY };
    };

    const handleWheel = (e: WheelEvent) => {
      if (!tunnelRef.current || e.buttons !== 0) return;

      if (isSlidingRef.current) {
        e.preventDefault();
        return;
      }

      const bounds = getTunnelBounds();
      if (!bounds) return;
      const { y, tunnelTop, storyBottomY } = bounds;

      if (y < storyBottomY - 200 && e.deltaY < 0) {
        hasPausedAtAct3EndRef.current = false;
        act3PauseUntilRef.current = 0;
      }

      // Scrolling UP once while on #tunnel-slide -> slide back to bottom of Act 3
      if (y >= tunnelTop - 80 && e.deltaY < -8) {
        e.preventDefault();
        hasPausedAtAct3EndRef.current = true;
        act3PauseUntilRef.current = performance.now() + 500;
        triggerSlideTo(storyBottomY);
        return;
      }

      // Scrolling DOWN near or crossing storyBottomY -> pause 0.5s on 04 · NATIONWIDE ECOSYSTEM with zero #tunnel-slide peek
      if (e.deltaY > 4 && y < tunnelTop - 80) {
        const projectedY = y + Math.max(e.deltaY, 80);
        if (y >= storyBottomY - 80 || projectedY >= storyBottomY) {
          e.preventDefault();
          if (!hasPausedAtAct3EndRef.current) {
            hasPausedAtAct3EndRef.current = true;
            act3PauseUntilRef.current = performance.now() + 500;
            if (y > storyBottomY) {
              window.scrollTo({ top: storyBottomY, behavior: 'instant' as ScrollBehavior });
            } else if (Math.abs(y - storyBottomY) > 4) {
              window.scrollTo({
                top: storyBottomY,
                behavior: reducedMotionRef.current ? 'auto' : 'smooth',
              });
            }
            return;
          }
          if (performance.now() < act3PauseUntilRef.current) {
            if (window.scrollY > storyBottomY + 1) {
              window.scrollTo({ top: storyBottomY, behavior: 'instant' as ScrollBehavior });
            }
            return;
          }
          triggerSlideTo(tunnelTop);
        }
      }
    };

    const handleScrollGuard = () => {
      if (window.innerWidth < 1024 || isSlidingRef.current) return;
      const tunnelTop = tunnelTopDocRef.current;
      if (!tunnelTop) return;
      const y = window.scrollY;
      const storyBottomY = Math.max(0, tunnelTop - window.innerHeight);
      if (y > storyBottomY + 1 && y < tunnelTop - 80) {
        if (!hasPausedAtAct3EndRef.current) {
          hasPausedAtAct3EndRef.current = true;
          act3PauseUntilRef.current = performance.now() + 500;
        }
        if (performance.now() < act3PauseUntilRef.current) {
          window.scrollTo({ top: storyBottomY, behavior: 'instant' as ScrollBehavior });
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const bounds = getTunnelBounds();
      if (!bounds) return;
      if (
        (e.key === 'ArrowUp' || e.key === 'PageUp') &&
        bounds.y >= bounds.tunnelTop - 80
      ) {
        e.preventDefault();
        hasPausedAtAct3EndRef.current = true;
        act3PauseUntilRef.current = performance.now() + 500;
        triggerSlideTo(bounds.storyBottomY);
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('scroll', handleScrollGuard, { passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('scroll', handleScrollGuard);
      window.removeEventListener('keydown', handleKeyDown);
      if (slideTimerRef.current !== null) {
        window.clearTimeout(slideTimerRef.current);
        slideTimerRef.current = null;
      }
      isSlidingRef.current = false;
    };
  }, []);

  return (
    <div
      id="story-experience"
      className="relative w-full overflow-x-clip bg-[var(--sc-canvas)] text-[var(--sc-ink)]"
    >
      {/* =================================================================== */}
      {/* ACT 1: PORTAL OPENING (100svh full-bleed robotics arena + zoom-out) */}
      {/* =================================================================== */}
      <section
        ref={act1Ref}
        aria-label="Erovoutika introduction"
        className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-hidden"
      >
        {/* Full-bleed arena photography with scroll-driven depth zoom-out */}
        <div
          ref={heroClipRef}
          aria-hidden="true"
          style={{
            clipPath: 'inset(0% round 0px)',
          }}
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <div
            ref={heroScaleRef}
            style={{
              transform: reducedMotion ? 'scale(1)' : 'scale(1.12)',
            }}
            className="h-full w-full will-change-transform"
          >
            <SafeImage
              src="https://eira.erovoutika.ph/hero/sumo-arena.jpg"
              alt="Erovoutika autonomous sumo robotics arena"
              fallbackLabel="Erovoutika Robotics Arena"
              className="h-full w-full object-cover object-center"
            />
          </div>
          {/* Targeted navy-blue scrims preserving arena clarity & text contrast in both modes */}
          <div
            className={
              darkMode
                ? 'absolute inset-0 bg-gradient-to-t from-[#0b1324] via-[#0b1324]/70 to-[#0b1324]/50'
                : 'absolute inset-0 bg-gradient-to-t from-[#0d1f3c]/90 via-[#0d1f3c]/68 to-[#1d4ed8]/38'
            }
          />
          <div
            className={
              darkMode
                ? 'absolute inset-0 bg-gradient-to-r from-[#0b1324]/85 via-transparent to-[#0b1324]/60'
                : 'absolute inset-0 bg-gradient-to-r from-[#0d1f3c]/88 via-[#0d1f3c]/35 to-[#0d1f3c]/60'
            }
          />
        </div>

        {/* Top hairline brand mark + Light/Dark toggle */}
        <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-5 pt-4 sm:px-8 sm:pt-8">
          <div className="flex items-center gap-3">
            <img
              src="https://eira.erovoutika.ph/eiraLogoWhite.png"
              alt="EIRA — Erovoutika International Academy"
              className="h-7 w-auto object-contain sm:h-8"
            />
            <span aria-hidden="true" className="h-4 w-px bg-white/25" />
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[#cbd5e1]">
              <span className="inline-block h-2 w-2 rounded-full bg-[#f05a1a]" />
              <span className="whitespace-nowrap text-[10px] sm:text-[11px]">EROVOUTIKA · PHILIPPINES</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden font-mono text-[11px] uppercase tracking-[0.14em] text-[#94a3b8] sm:inline">
              EST. 25+ YEARS
            </span>
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-white/25 bg-[#0d1f3c]/70 text-white backdrop-blur-xs transition-colors duration-150 hover:border-[#f05a1a] hover:text-[#f05a1a]"
            >
              {darkMode ? (
                <Sun className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>

        {/* Center monumental title + Interactive 3D Yanshee Robot */}
        <div className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-3 px-5 py-2 sm:gap-6 sm:px-8 sm:py-6 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-7">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#f05a1a] sm:text-xs">
              Interactive Story
            </p>
            <h1 className="mt-2 max-w-4xl font-display text-[clamp(1.65rem,5.4vw,4.1rem)] font-medium leading-[1.04] tracking-[-0.03em] text-[#e9edf5] sm:mt-4">
              Robotics, Automation &amp; ICT Innovation in the Philippines
            </h1>
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#a5b0c2] sm:mt-5 sm:text-lg">
              From industrial automation engineering to national autonomous arenas and the EIRA
              certification platform, follow the signal that powers Filipino builders.
            </p>
          </div>
          <div className="flex justify-center lg:col-span-5 lg:justify-end">
            <YansheeRobot3D />
          </div>
        </div>

        {/* Quiet clickable scroll cue at bottom */}
        <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-5 pb-4 sm:px-8 sm:pb-8">
          <button
            type="button"
            onClick={() =>
              act2Ref.current?.scrollIntoView({
                behavior: reducedMotion ? 'auto' : 'smooth',
                block: 'start',
              })
            }
            className="group inline-flex min-h-[44px] cursor-pointer items-center gap-3 rounded-full pr-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[#a5b0c2] transition-colors duration-150 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f05a1a]"
          >
            <ArrowDown
              className="h-3.5 w-3.5 text-[#f05a1a] transition-transform duration-150 group-hover:translate-y-0.5"
              aria-hidden="true"
            />
            <span>Scroll to begin</span>
          </button>
          <span className="font-mono text-[11px] tabular-nums tracking-[0.12em] text-[#7b879b]">
            01 / 04
          </span>
        </div>
      </section>

      {/* =================================================================== */}
      {/* ACT 2: WORD-BY-WORD SCROLL-ILLUMINATED ORIGIN MANIFESTO             */}
      {/* =================================================================== */}
      <section
        ref={act2Ref}
        aria-label="Erovoutika origin manifesto"
        className={`relative border-t border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] ${
          reducedMotion ? 'py-20' : 'py-20 lg:min-h-[160vh] lg:py-0'
        }`}
      >
        <div
          className={
            reducedMotion
              ? 'mx-auto max-w-7xl px-5 sm:px-8'
              : 'mx-auto max-w-7xl px-5 sm:px-8 lg:sticky lg:top-0 lg:flex lg:h-[100svh] lg:items-center'
          }
        >
          <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-10">
            {/* Left flanking photo */}
            <div
              ref={leftPhotoRef}
              style={{
                transform: reducedMotion ? 'none' : 'translate3d(0, 17px, 0)',
              }}
              className="hidden lg:col-span-3 lg:block will-change-transform"
            >
              <div className="overflow-hidden rounded-[16px] border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] shadow-[var(--sc-card-shadow)]">
                <SafeImage
                  src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                  alt="Erovoutika robotics engineering lab showcase"
                  fallbackLabel="Erovoutika Lab"
                  className="aspect-[3/4] w-full object-cover"
                />
              </div>
              <p className="mt-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--sc-ink-muted)]">
                FIG 01 · HARDWARE LABS
              </p>
            </div>

            {/* Center word-by-word scroll-illuminated statement */}
            <div className="lg:col-span-6">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-accent)]">
                02 / Origin Manifesto
              </p>

              <p className="mt-5 font-display text-[clamp(1.75rem,3.3vw,2.75rem)] font-medium leading-[1.2] tracking-[-0.02em]">
                {MANIFESTO_WORDS.map((word, idx) => {
                  const isAccent = ACCENT_WORDS.has(word);

                  return (
                    <span
                      key={`${word}-${idx}`}
                      ref={(el) => {
                        manifestoWordRefs.current[idx] = el;
                      }}
                      style={{
                        opacity: reducedMotion ? 1 : 0.24,
                        color: reducedMotion && isAccent ? 'var(--sc-accent)' : 'var(--sc-ink)',
                      }}
                      className="mr-[0.28em] inline-block transition-colors duration-200"
                    >
                      {word}
                    </span>
                  );
                })}
              </p>

              {/* Mobile photos strip */}
              <div className="mt-8 grid grid-cols-2 gap-3 lg:hidden">
                <div className="overflow-hidden rounded-[12px] border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]">
                  <SafeImage
                    src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                    alt="Erovoutika robotics engineering lab showcase"
                    fallbackLabel="Erovoutika Lab"
                    className="aspect-[4/3] w-full object-cover"
                  />
                </div>
                <div className="overflow-hidden rounded-[12px] border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]">
                  <SafeImage
                    src="https://eira.erovoutika.ph/hero/robotics-humanoid.jpg"
                    alt="Humanoid robotics demonstration at Erovoutika"
                    fallbackLabel="Humanoid Robotics"
                    className="aspect-[4/3] w-full object-cover"
                  />
                </div>
              </div>
            </div>

            {/* Right flanking photo */}
            <div
              ref={rightPhotoRef}
              style={{
                transform: reducedMotion ? 'none' : 'translate3d(0, -17px, 0)',
              }}
              className="hidden lg:col-span-3 lg:block will-change-transform"
            >
              <div className="overflow-hidden rounded-[16px] border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] shadow-[var(--sc-card-shadow)]">
                <SafeImage
                  src="https://eira.erovoutika.ph/hero/robotics-humanoid.jpg"
                  alt="Humanoid robotics demonstration at Erovoutika"
                  fallbackLabel="Humanoid Robotics"
                  className="aspect-[3/4] w-full object-cover"
                />
              </div>
              <p className="mt-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--sc-ink-muted)]">
                FIG 02 · AUTONOMOUS SYSTEMS
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* ACT 3: CONTINUOUS DESCENDING SIGNAL SPINE (4 ALTERNATING PILLARS)   */}
      {/* =================================================================== */}
      <section
        ref={act3Ref}
        aria-label="What Erovoutika builds and hosts"
        className="relative border-t border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] py-24 sm:py-32"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mb-16 text-left lg:text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-accent)]">
              03 / Signal Spine · Capabilities &amp; Arenas
            </p>
            <h2 className="mt-3 font-display text-[clamp(1.9rem,3.6vw,3rem)] font-medium tracking-[-0.025em] text-[var(--sc-ink)]">
              Four pillars powering Philippine robotics
            </h2>
          </div>

          <div ref={spineTrackRef} className="relative">
            {/* Base vertical hairline rail */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-4 top-0 w-px bg-[var(--sc-hairline-strong)] lg:left-1/2 lg:-translate-x-1/2"
            />

            {/* Active descending orange signal trace */}
            <div
              ref={spineLineRef}
              aria-hidden="true"
              style={{
                transform: reducedMotion ? 'scaleY(1)' : 'scaleY(0)',
              }}
              className="pointer-events-none absolute bottom-0 left-4 top-0 w-[2px] origin-top bg-[var(--sc-accent)] will-change-transform lg:left-1/2 lg:-translate-x-1/2"
            />

            {/* Traveling glowing live pulse node */}
            <div
              ref={spinePulseRef}
              aria-hidden="true"
              style={{
                top: 0,
                transform: 'translate3d(-50%, 0px, 0) translateY(-50%)',
              }}
              className="pointer-events-none absolute left-4 z-20 will-change-transform lg:left-1/2"
            >
              <span className="block h-3.5 w-3.5 rounded-full border-2 border-[var(--sc-surface)] bg-[var(--sc-accent)] shadow-[0_0_16px_rgba(240,90,26,0.85)]" />
            </div>

            {/* 4 Alternating Capability & Event Chapters */}
            <div className="space-y-20 lg:space-y-28">
              {SPINE_CHAPTERS.map((chapter, idx) => {
                const lit = reducedMotion || idx < litCount;
                const isLeft = chapter.side === 'left';

                return (
                  <article
                    key={chapter.index}
                    className="relative grid grid-cols-1 items-center gap-6 pl-11 lg:grid-cols-12 lg:gap-12 lg:pl-0"
                  >
                    {/* Milestone hardware node on the spine */}
                    <div
                      ref={idx === SPINE_CHAPTERS.length - 1 ? lastNodeRef : undefined}
                      aria-hidden="true"
                      className="absolute left-4 top-5 z-10 -translate-x-1/2 lg:left-1/2 lg:top-1/2 lg:-translate-y-1/2"
                    >
                      <div
                        className="flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] transition-colors duration-300"
                        style={{
                          borderColor: lit ? 'var(--sc-accent)' : 'var(--sc-hairline-strong)',
                          backgroundColor: 'var(--sc-surface)',
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full transition-colors duration-300"
                          style={{
                            backgroundColor: lit ? 'var(--sc-accent)' : 'var(--sc-ink-muted)',
                          }}
                        />
                      </div>
                    </div>

                    {/* Text column */}
                    <div
                      style={{
                        opacity: lit || reducedMotion ? 1 : 0.48,
                        transform:
                          lit || reducedMotion
                            ? 'translate3d(0, 0, 0)'
                            : `translate3d(${isLeft ? '-14px' : '14px'}, 0, 0)`,
                      }}
                      className={`transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isLeft
                          ? 'lg:col-span-5 lg:col-start-1 lg:text-right'
                          : 'lg:col-span-5 lg:col-start-8 lg:order-2 lg:text-left'
                      }`}
                    >
                      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--sc-accent)]">
                        {chapter.index} · {chapter.tag}
                      </p>
                      <h3 className="mt-2 font-display text-2xl font-medium leading-tight text-[var(--sc-ink)] sm:text-[1.75rem]">
                        {chapter.title}
                      </h3>
                      <p className="mt-3 text-sm leading-relaxed text-[var(--sc-ink-soft)] sm:text-base">
                        {chapter.description}
                      </p>
                      <p className="mt-4 font-mono text-xs tracking-[0.06em] text-[var(--sc-blue)]">
                        {chapter.metric}
                      </p>
                    </div>

                    {/* Photo column */}
                    <div
                      style={{
                        opacity: lit || reducedMotion ? 1 : 0.42,
                        transform:
                          lit || reducedMotion
                            ? 'translate3d(0, 0, 0)'
                            : `translate3d(${isLeft ? '14px' : '-14px'}, 0, 0)`,
                      }}
                      className={`transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isLeft
                          ? 'lg:col-span-5 lg:col-start-8'
                          : 'lg:col-span-5 lg:col-start-1 lg:order-1'
                      }`}
                    >
                      <div
                        className="overflow-hidden rounded-[16px] border-[1.5px] bg-[var(--sc-canvas)] shadow-[var(--sc-card-shadow)] transition-colors duration-300"
                        style={{
                          borderColor: lit ? 'var(--sc-accent)' : 'var(--sc-hairline-strong)',
                        }}
                      >
                        <SafeImage
                          src={chapter.image}
                          alt={chapter.alt}
                          fallbackLabel={chapter.title}
                          className="aspect-[16/10] w-full object-cover"
                        />
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* FINAL SLIDE: FULL-SCREEN 3D GALLERY TUNNEL PORTAL (3s HOLD -> FLASH) */}
      {/* =================================================================== */}
      <section
        ref={tunnelRef}
        id="tunnel-slide"
        aria-label="3D Erovoutika Gallery Tunnel Portal"
        className="relative h-[100dvh] min-h-[100svh] w-full overflow-hidden border-t border-[rgba(233,237,245,0.12)] bg-[#090c12]"
      >
        <GalleryTunnel onEnterLanding={onEnterLanding} />

        {/* Sleek non-blocking top overlay title inside the full-screen tunnel slide */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col items-center px-5 pt-8 text-center sm:pt-10">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#f05a1a]">
            04 / Portal Threshold
          </p>
          <h2 className="mt-2 font-display text-[clamp(1.75rem,4vw,3.25rem)] font-medium leading-[1.05] tracking-[-0.03em] text-[#e9edf5] drop-shadow-[0_2px_16px_rgba(9,12,18,0.85)]">
            READY TO <span className="text-[#f05a1a]">ENTER EIRA?</span>
          </h2>
        </div>
      </section>
    </div>
  );
}
