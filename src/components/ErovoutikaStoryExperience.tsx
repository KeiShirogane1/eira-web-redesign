import { useEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { GalleryTunnel } from './GalleryTunnel';
import { SafeImage } from './SafeImage';

export interface ErovoutikaStoryExperienceProps {
  onEnterLanding: () => void;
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
}: ErovoutikaStoryExperienceProps) {
  const act1Ref = useRef<HTMLElement | null>(null);
  const act2Ref = useRef<HTMLElement | null>(null);
  const act3Ref = useRef<HTMLElement | null>(null);
  const tunnelRef = useRef<HTMLElement | null>(null);
  const isSlidingRef = useRef(false);
  const slideTimerRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);

  const [reducedMotion, setReducedMotion] = useState(false);
  const [scrollState, setScrollState] = useState({
    p1: 0,
    p2: 0,
    p3: 0,
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    reducedMotionRef.current = mq.matches;
    const onMqChange = (e: MediaQueryListEvent) => {
      setReducedMotion(e.matches);
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', onMqChange);

    let rafId = 0;

    const measure = () => {
      rafId = 0;
      const vh = window.innerHeight || 800;

      // Act 1: 0 at top of page, 1 as Act 1 scrolls out
      let p1 = 0;
      if (act1Ref.current) {
        const r1 = act1Ref.current.getBoundingClientRect();
        p1 = clamp01(-r1.top / Math.max(1, r1.height));
      }

      // Act 2: manifesto progress 0..1 (smoothly handles both desktop sticky stage and mobile natural flow)
      let p2 = 0;
      if (act2Ref.current) {
        const r2 = act2Ref.current.getBoundingClientRect();
        if (r2.height > vh * 1.15) {
          const start = vh * 0.2;
          const end = -(r2.height - vh);
          p2 = clamp01((start - r2.top) / Math.max(1, start - end));
        } else {
          const start = vh * 0.8;
          const end = vh * 0.14;
          p2 = clamp01((start - r2.top) / Math.max(1, start - end));
        }
      }

      // Act 3: vertical signal spine progress 0..1 as center of viewport traverses Act 3
      let p3 = 0;
      if (act3Ref.current) {
        const r3 = act3Ref.current.getBoundingClientRect();
        const startOffset = vh * 0.65;
        p3 = clamp01((startOffset - r3.top) / Math.max(1, r3.height));
      }

      setScrollState((prev) => {
        if (
          Math.abs(prev.p1 - p1) < 0.002 &&
          Math.abs(prev.p2 - p2) < 0.002 &&
          Math.abs(prev.p3 - p3) < 0.002
        ) {
          return prev;
        }
        return { p1, p2, p3 };
      });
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

    const handleWheel = (e: WheelEvent) => {
      if (!tunnelRef.current || e.buttons !== 0) return;

      if (isSlidingRef.current) {
        e.preventDefault();
        return;
      }

      const tunnelTop = tunnelRef.current.offsetTop;
      const storyBottomY = Math.max(0, tunnelTop - window.innerHeight);
      const y = window.scrollY;

      // Scrolling UP once while on #tunnel-slide -> slide back to bottom of Act 3
      if (y >= tunnelTop - 80 && e.deltaY < -8) {
        e.preventDefault();
        triggerSlideTo(storyBottomY);
        return;
      }

      // Scrolling DOWN once while at the bottom of the story -> slide full-screen onto #tunnel-slide
      if (y >= storyBottomY - 120 && y < tunnelTop - 80 && e.deltaY > 8) {
        e.preventDefault();
        triggerSlideTo(tunnelTop);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!tunnelRef.current) return;
      if (
        (e.key === 'ArrowUp' || e.key === 'PageUp') &&
        window.scrollY >= tunnelRef.current.offsetTop - 80
      ) {
        e.preventDefault();
        triggerSlideTo(Math.max(0, tunnelRef.current.offsetTop - window.innerHeight));
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('keydown', handleKeyDown);
      if (slideTimerRef.current !== null) {
        window.clearTimeout(slideTimerRef.current);
        slideTimerRef.current = null;
      }
      isSlidingRef.current = false;
    };
  }, []);

  const { p1, p2, p3 } = scrollState;

  // Act 1 depth zoom-out frame
  const heroScale = reducedMotion ? 1 : 1.12 - p1 * 0.12;
  const heroInset = reducedMotion ? 0 : p1 * 3.5;

  // Act 3 effective spine progress
  const spineProgress = reducedMotion ? 1 : p3;

  return (
    <div
      id="story-experience"
      className="relative w-full overflow-x-clip bg-[#11151e] text-[#e9edf5]"
    >
      {/* =================================================================== */}
      {/* ACT 1: PORTAL OPENING (100svh full-bleed robotics arena + zoom-out) */}
      {/* =================================================================== */}
      <section
        ref={act1Ref}
        aria-label="Erovoutika introduction"
        className="relative flex min-h-[100svh] w-full flex-col justify-between overflow-hidden"
      >
        {/* Full-bleed arena photography with scroll-driven depth zoom-out */}
        <div
          aria-hidden="true"
          style={{
            clipPath: `inset(${heroInset.toFixed(2)}% round ${(heroInset * 5).toFixed(1)}px)`,
          }}
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <div
            style={{
              transform: `scale(${heroScale.toFixed(4)})`,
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
          {/* Targeted dark scrims preserving arena clarity while locking text contrast */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#11151e] via-[#11151e]/65 to-[#11151e]/45" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#11151e]/80 via-transparent to-[#11151e]/55" />
        </div>

        {/* Top hairline brand mark */}
        <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-5 pt-8 sm:px-8">
          <div className="flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-[#a5b0c2]">
            <span className="inline-block h-2 w-2 rounded-full bg-[#f05a1a]" />
            <span>EROVOUTIKA · PHILIPPINES</span>
          </div>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#7b879b]">
            EST. 25+ YEARS
          </span>
        </div>

        {/* Center monumental title */}
        <div className="relative z-10 mx-auto w-full max-w-6xl px-5 py-16 sm:px-8">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#f05a1a]">
            Interactive Story
          </p>
          <h1 className="mt-4 max-w-4xl font-display text-[clamp(2.4rem,5.8vw,4.75rem)] font-medium leading-[1.03] tracking-[-0.03em] text-[#e9edf5]">
            Robotics, Automation &amp; ICT Innovation in the Philippines
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-relaxed text-[#a5b0c2] sm:text-lg">
            From industrial automation engineering to national autonomous arenas and the EIRA
            certification platform, follow the signal that powers Filipino builders.
          </p>
        </div>

        {/* Quiet scroll cue at bottom */}
        <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-5 pb-8 sm:px-8">
          <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[#a5b0c2]">
            <ArrowDown className="h-3.5 w-3.5 text-[#f05a1a]" aria-hidden="true" />
            <span>Scroll to begin</span>
          </div>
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
        className={`relative border-t border-[rgba(233,237,245,0.09)] bg-[#11151e] ${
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
              style={{
                transform: reducedMotion
                  ? 'none'
                  : `translate3d(0, ${((0.5 - p2) * 34).toFixed(1)}px, 0)`,
              }}
              className="hidden lg:col-span-3 lg:block will-change-transform"
            >
              <div className="overflow-hidden rounded-[16px] border border-[rgba(233,237,245,0.14)] bg-[#181e2b]">
                <SafeImage
                  src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                  alt="Erovoutika robotics engineering lab showcase"
                  fallbackLabel="Erovoutika Lab"
                  className="aspect-[3/4] w-full object-cover"
                />
              </div>
              <p className="mt-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#7b879b]">
                FIG 01 · HARDWARE LABS
              </p>
            </div>

            {/* Center word-by-word scroll-illuminated statement */}
            <div className="lg:col-span-6">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#f05a1a]">
                02 / Origin Manifesto
              </p>

              <p className="mt-5 font-display text-[clamp(1.75rem,3.3vw,2.75rem)] font-medium leading-[1.2] tracking-[-0.02em]">
                {MANIFESTO_WORDS.map((word, idx) => {
                  const wordStart = idx / MANIFESTO_WORDS.length;
                  const wordEnd = (idx + 1.6) / MANIFESTO_WORDS.length;
                  const litFactor = reducedMotion
                    ? 1
                    : clamp01((p2 - wordStart * 0.85) / Math.max(0.04, wordEnd - wordStart));
                  const opacity = 0.22 + litFactor * 0.78;
                  const isAccent = ACCENT_WORDS.has(word);

                  return (
                    <span
                      key={`${word}-${idx}`}
                      style={{
                        opacity: Number(opacity.toFixed(3)),
                        color: isAccent && litFactor > 0.45 ? '#f05a1a' : '#e9edf5',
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
                <div className="overflow-hidden rounded-[12px] border border-[rgba(233,237,245,0.14)] bg-[#181e2b]">
                  <SafeImage
                    src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                    alt="Erovoutika robotics engineering lab showcase"
                    fallbackLabel="Erovoutika Lab"
                    className="aspect-[4/3] w-full object-cover"
                  />
                </div>
                <div className="overflow-hidden rounded-[12px] border border-[rgba(233,237,245,0.14)] bg-[#181e2b]">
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
              style={{
                transform: reducedMotion
                  ? 'none'
                  : `translate3d(0, ${((p2 - 0.5) * 34).toFixed(1)}px, 0)`,
              }}
              className="hidden lg:col-span-3 lg:block will-change-transform"
            >
              <div className="overflow-hidden rounded-[16px] border border-[rgba(233,237,245,0.14)] bg-[#181e2b]">
                <SafeImage
                  src="https://eira.erovoutika.ph/hero/robotics-humanoid.jpg"
                  alt="Humanoid robotics demonstration at Erovoutika"
                  fallbackLabel="Humanoid Robotics"
                  className="aspect-[3/4] w-full object-cover"
                />
              </div>
              <p className="mt-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#7b879b]">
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
        className="relative border-t border-[rgba(233,237,245,0.09)] bg-[#11151e] py-24 sm:py-32"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mb-16 text-left lg:text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#f05a1a]">
              03 / Signal Spine · Capabilities &amp; Arenas
            </p>
            <h2 className="mt-3 font-display text-[clamp(1.9rem,3.6vw,3rem)] font-medium tracking-[-0.025em] text-[#e9edf5]">
              Four pillars powering Philippine robotics
            </h2>
          </div>

          <div className="relative">
            {/* Base vertical hairline rail */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-4 top-0 w-px bg-[rgba(233,237,245,0.14)] lg:left-1/2 lg:-translate-x-1/2"
            />

            {/* Active descending orange signal trace */}
            <div
              aria-hidden="true"
              style={{
                transform: `scaleY(${spineProgress.toFixed(4)})`,
              }}
              className="pointer-events-none absolute bottom-0 left-4 top-0 w-[2px] origin-top bg-[#f05a1a] will-change-transform lg:left-1/2 lg:-translate-x-1/2"
            />

            {/* Traveling glowing live pulse node */}
            <div
              aria-hidden="true"
              style={{
                top: `${(spineProgress * 100).toFixed(2)}%`,
              }}
              className="pointer-events-none absolute left-4 z-20 -translate-x-1/2 -translate-y-1/2 lg:left-1/2"
            >
              <span className="block h-3.5 w-3.5 rounded-full border-2 border-[#e9edf5] bg-[#f05a1a] shadow-[0_0_16px_rgba(240,90,26,0.85)]" />
            </div>

            {/* 4 Alternating Capability & Event Chapters */}
            <div className="space-y-20 lg:space-y-28">
              {SPINE_CHAPTERS.map((chapter) => {
                const lit = spineProgress >= chapter.threshold;
                const isLeft = chapter.side === 'left';

                return (
                  <article
                    key={chapter.index}
                    className="relative grid grid-cols-1 items-center gap-6 pl-11 lg:grid-cols-12 lg:gap-12 lg:pl-0"
                  >
                    {/* Milestone hardware node on the spine */}
                    <div
                      aria-hidden="true"
                      className="absolute left-4 top-5 z-10 -translate-x-1/2 lg:left-1/2 lg:top-1/2 lg:-translate-y-1/2"
                    >
                      <div
                        className="flex h-6 w-6 items-center justify-center rounded-full border transition-colors duration-300"
                        style={{
                          borderColor: lit ? '#f05a1a' : 'rgba(233,237,245,0.2)',
                          backgroundColor: '#11151e',
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full transition-colors duration-300"
                          style={{
                            backgroundColor: lit ? '#f05a1a' : '#7b879b',
                          }}
                        />
                      </div>
                    </div>

                    {/* Text column */}
                    <div
                      style={{
                        opacity: lit || reducedMotion ? 1 : 0.42,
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
                      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#f05a1a]">
                        {chapter.index} · {chapter.tag}
                      </p>
                      <h3 className="mt-2 font-display text-2xl font-medium leading-tight text-[#e9edf5] sm:text-[1.75rem]">
                        {chapter.title}
                      </h3>
                      <p className="mt-3 text-sm leading-relaxed text-[#a5b0c2] sm:text-base">
                        {chapter.description}
                      </p>
                      <p className="mt-4 font-mono text-xs tracking-[0.06em] text-[#7b879b]">
                        {chapter.metric}
                      </p>
                    </div>

                    {/* Photo column */}
                    <div
                      style={{
                        opacity: lit || reducedMotion ? 1 : 0.38,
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
                        className="overflow-hidden rounded-[16px] border bg-[#181e2b] transition-colors duration-300"
                        style={{
                          borderColor: lit
                            ? 'rgba(240, 90, 26, 0.55)'
                            : 'rgba(233, 237, 245, 0.14)',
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
        className="relative h-[100svh] w-full snap-start overflow-hidden border-t border-[rgba(233,237,245,0.12)] bg-[#090c12]"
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
