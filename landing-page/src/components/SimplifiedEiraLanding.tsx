import { useEffect, useRef, useState } from 'react';
import { useMotionValue } from 'framer-motion';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2, ChevronDown } from 'lucide-react';
import {
  ACCREDITATIONS,
  ECOSYSTEM_NODES,
  FAQ_ITEMS,
  HERO_METRICS,
  TESTIMONIALS,
  type ProgramItem,
  type ProgramTab,
} from '../data/eiraData';
import { EnrollmentSplitSteps } from './EnrollmentSplitSteps';
import { InfinityLabAndNetwork } from './InfinityLabAndNetwork';
import { RoboticArmHero } from './RoboticArmHero';
import { RotundaTracks } from './RotundaTracks';
import { SafeImage } from './SafeImage';
import { YansheeRobot3D } from './YansheeRobot3D';

export interface SimplifiedEiraLandingProps {
  darkMode: boolean;
  activeTab: ProgramTab;
  onTabChange: (tab: ProgramTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  enrolledIds: string[];
  onStartTrial: () => void;
  onSelectProgram: (program: ProgramItem) => void;
  onScrollTo: (id: string) => void;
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

const SPINE_CHAPTERS = [
  {
    index: '01',
    tag: 'Engineering Core',
    title: 'Robotics & Automation Engineering',
    description:
      'Industrial automation solutions, embedded microcontroller hardware, and academic robotics kits engineered for real-world deployment.',
    metric: 'Hardware + Embedded Systems',
    image: 'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
    alt: 'Microcontroller and electronics assembly lab at Erovoutika',
    threshold: 0.14,
    side: 'left' as const,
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
    threshold: 0.38,
    side: 'right' as const,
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
    side: 'left' as const,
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
    side: 'right' as const,
  },
];

const HORIZONTAL_PANELS = [
  { id: '01', label: '5-Task Lab' },
  { id: '02', label: 'How it works' },
  { id: '03', label: 'Arenas' },
  { id: '04', label: 'Accreditation' },
] as const;

const LEFT_PANELS = [
  { id: '01', label: 'Ecosystem' },
  { id: '02', label: 'Voices & FAQ' },
] as const;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function SimplifiedEiraLanding({
  darkMode,
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  enrolledIds,
  onStartTrial,
  onSelectProgram,
  onScrollTo,
}: SimplifiedEiraLandingProps) {
  const act2Ref = useRef<HTMLElement | null>(null);
  const act3Ref = useRef<HTMLElement | null>(null);
  const horizSectionRef = useRef<HTMLElement | null>(null);
  const horizTrackRef = useRef<HTMLDivElement | null>(null);
  const horizLineRef = useRef<HTMLDivElement | null>(null);
  const horizDotRef = useRef<HTMLDivElement | null>(null);
  const leftSectionRef = useRef<HTMLElement | null>(null);
  const leftTrackRef = useRef<HTMLDivElement | null>(null);
  const leftLineRef = useRef<HTMLDivElement | null>(null);
  const leftDotRef = useRef<HTMLDivElement | null>(null);
  const spineTrackRef = useRef<HTMLDivElement | null>(null);
  const spineLineRef = useRef<HTMLDivElement | null>(null);
  const spinePulseRef = useRef<HTMLDivElement | null>(null);
  const leftPhotoRef = useRef<HTMLDivElement | null>(null);
  const rightPhotoRef = useRef<HTMLDivElement | null>(null);
  const manifestoWordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const miniMapDotRef = useRef<SVGCircleElement | null>(null);
  const miniMapPathRef = useRef<SVGPathElement | null>(null);

  const [activeChapters, setActiveChapters] = useState<boolean[]>([false, false, false, false]);
  const [activeHorizPanel, setActiveHorizPanel] = useState(0);
  const [activeLeftPanel, setActiveLeftPanel] = useState(0);
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const activeHorizRef = useRef(0);
  const activeLeftRef = useRef(0);
  const litCountRef = useRef(0);
  const stepsProgress = useMotionValue(0);

  const jumpToHorizPanel = (panelIdx: number) => {
    const sec = horizSectionRef.current;
    if (!sec) return;
    const rectTop = sec.getBoundingClientRect().top + window.scrollY;
    const vh = Math.max(window.innerHeight, 1);
    const maxScroll = Math.max(1, sec.offsetHeight - vh);
    // Panel 02 target lands at 0.54 (centered on Panel 02 with all 4 step cards flipped open)
    const panelTargets = [0, 0.54, 0.79, 1];
    const ratio = panelTargets[Math.max(0, Math.min(panelTargets.length - 1, panelIdx))] ?? 0;
    window.scrollTo({ top: rectTop + ratio * maxScroll, behavior: 'smooth' });
  };

  const jumpToLeftPanel = (panelIdx: number) => {
    const sec = leftSectionRef.current;
    if (!sec) return;
    const rectTop = sec.getBoundingClientRect().top + window.scrollY;
    const vh = Math.max(window.innerHeight, 1);
    const maxScroll = Math.max(1, sec.offsetHeight - vh);
    const ratio = panelIdx / (LEFT_PANELS.length - 1);
    window.scrollTo({ top: rectTop + ratio * maxScroll, behavior: 'smooth' });
  };

  useEffect(() => {
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId = 0;
    let prevScrollY = window.scrollY;
    let horizPauseUntil = 0;
    let horizPauseTarget = 0;
    let hasPausedAtHorizTop = false;
    let hasPausedAtHorizBottom = false;
    let hasPausedAtLeftTop = false;
    let hasPausedAtLeftBottom = false;

    const onWheelOrTouch = (e: Event) => {
      if (performance.now() < horizPauseUntil) {
        e.preventDefault();
      }
    };

    const update = () => {
      rafId = 0;
      const vh = Math.max(window.innerHeight, 1);
      const scrollY = window.scrollY;
      const docHeight = Math.max(1, document.documentElement.scrollHeight - vh);
      const reduced = mqReduce.matches;

      // 1. Pinned Manifesto word-by-word scroll reveal + opposing photo parallax
      if (act2Ref.current) {
        const rect = act2Ref.current.getBoundingClientRect();
        const maxAct2Scroll = Math.max(1, act2Ref.current.offsetHeight - vh);
        const progress = reduced ? 1 : clamp01(-rect.top / maxAct2Scroll);
        const revealP = clamp01((progress - 0.04) / 0.84);
        const nextLit = Math.round(revealP * MANIFESTO_WORDS.length);
        if (nextLit !== litCountRef.current) {
          litCountRef.current = nextLit;
          for (let i = 0; i < MANIFESTO_WORDS.length; i++) {
            const el = manifestoWordRefs.current[i];
            if (!el) continue;
            const lit = i < nextLit;
            el.style.opacity = lit ? '1' : '0.14';
            el.style.transform = lit ? 'translate3d(0, 0, 0)' : 'translate3d(0, 8px, 0)';
          }
        }
        if (!reduced) {
          const shift = (progress - 0.5) * 64;
          if (leftPhotoRef.current) {
            leftPhotoRef.current.style.transform = `translate3d(0, ${(-shift).toFixed(1)}px, 0)`;
          }
          if (rightPhotoRef.current) {
            rightPhotoRef.current.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
          }
        }
      }

      // 2. Vertical Signal Spine progress
      if (act3Ref.current && spineTrackRef.current) {
        const rect = spineTrackRef.current.getBoundingClientRect();
        const spineP = reduced
          ? 1
          : clamp01((vh * 0.55 - rect.top) / Math.max(1, rect.height));
        if (spineLineRef.current) {
          spineLineRef.current.style.transform = `scaleY(${spineP.toFixed(4)})`;
        }
        if (spinePulseRef.current) {
          spinePulseRef.current.style.top = `${(spineP * 100).toFixed(2)}%`;
        }
        setActiveChapters((prev) => {
          let changed = false;
          const next = SPINE_CHAPTERS.map((ch, idx) => {
            const lit = spineP >= ch.threshold;
            if (lit !== prev[idx]) changed = true;
            return lit;
          });
          return changed ? next : prev;
        });
      }

      // 3. Horizontal Pan Right (All screen sizes: desktop, tablet, mobile + 0.2s entry/exit pause)
      let horizP = 0;
      let hStartDoc = 0;
      let hEndDoc = 0;
      if (horizSectionRef.current && horizTrackRef.current) {
        const sec = horizSectionRef.current;
        const rect = sec.getBoundingClientRect();
        const entryTop = Math.round(rect.top + scrollY);
        const maxScroll = Math.max(1, sec.offsetHeight - vh);
        const exitTop = entryTop + maxScroll;
        hStartDoc = entryTop;
        hEndDoc = exitTop;

        if (scrollY < entryTop - 80) hasPausedAtHorizTop = false;
        if (scrollY > exitTop + 80) hasPausedAtHorizBottom = false;

        if (!reduced && !hasPausedAtHorizTop && prevScrollY < entryTop && scrollY >= entryTop) {
          hasPausedAtHorizTop = true;
          horizPauseTarget = entryTop;
          horizPauseUntil = performance.now() + 200;
          window.scrollTo({ top: entryTop, behavior: 'instant' as ScrollBehavior });
        } else if (
          !reduced &&
          !hasPausedAtHorizBottom &&
          prevScrollY > exitTop &&
          scrollY <= exitTop
        ) {
          hasPausedAtHorizBottom = true;
          horizPauseTarget = exitTop;
          horizPauseUntil = performance.now() + 200;
          window.scrollTo({ top: exitTop, behavior: 'instant' as ScrollBehavior });
        } else if (performance.now() < horizPauseUntil) {
          window.scrollTo({ top: horizPauseTarget, behavior: 'instant' as ScrollBehavior });
        }

        const effectiveScrollY =
          performance.now() < horizPauseUntil ? horizPauseTarget : window.scrollY;
        horizP = clamp01((effectiveScrollY - entryTop) / maxScroll);

        // Piecewise horizontal pan with dedicated dwell on Panel 02 (How it works):
        // 0.00 -> 0.22: Pan Panel 01 -> Panel 02 (0vw -> -100vw), stepsProgress = 0
        // 0.22 -> 0.58: PAUSE centered on Panel 02 (-100vw), drive stepsProgress 0 -> 1 (Blueprint -> Split -> Flip OPEN)
        // 0.58 -> 0.79: Pan Panel 02 -> Panel 03 (-100vw -> -200vw), stepsProgress = 1
        // 0.79 -> 1.00: Pan Panel 03 -> Panel 04 (-200vw -> -300vw), stepsProgress = 1
        let panelPos = 0;
        let stepP = 0;
        if (reduced) {
          panelPos = horizP * (HORIZONTAL_PANELS.length - 1);
          stepP = 1;
        } else if (horizP <= 0.22) {
          panelPos = horizP / 0.22;
          stepP = 0;
        } else if (horizP <= 0.58) {
          panelPos = 1;
          stepP = clamp01((horizP - 0.22) / 0.36);
        } else if (horizP <= 0.79) {
          panelPos = 1 + (horizP - 0.58) / 0.21;
          stepP = 1;
        } else {
          panelPos = 2 + (horizP - 0.79) / 0.21;
          stepP = 1;
        }
        const shiftX = panelPos * window.innerWidth;
        horizTrackRef.current.style.transform = `translate3d(-${shiftX.toFixed(1)}px, 0, 0)`;
        stepsProgress.set(stepP);

        if (horizLineRef.current) {
          horizLineRef.current.style.transform = `scaleX(${horizP.toFixed(4)})`;
        }
        if (horizDotRef.current) {
          horizDotRef.current.style.left = `${(horizP * 100).toFixed(2)}%`;
        }

        const nearestPanel =
          horizP < 0.14 ? 0 : horizP < 0.68 ? 1 : horizP < 0.9 ? 2 : 3;
        if (nearestPanel !== activeHorizRef.current) {
          activeHorizRef.current = nearestPanel;
          setActiveHorizPanel(nearestPanel);
        }
      }

      // 3b. Horizontal Pan LEFT (Segment 4 — All screen sizes: desktop, tablet, mobile)
      let leftP = 0;
      let lStartDoc = 0;
      let lEndDoc = 0;
      if (leftSectionRef.current && leftTrackRef.current) {
        const lSec = leftSectionRef.current;
        const lRect = lSec.getBoundingClientRect();
        const lMax = Math.max(1, lSec.offsetHeight - vh);
        lStartDoc = Math.round(lRect.top + scrollY);
        lEndDoc = lStartDoc + lMax;

        if (scrollY < lStartDoc - 80) hasPausedAtLeftTop = false;
        if (scrollY > lEndDoc + 80) hasPausedAtLeftBottom = false;

        if (!reduced && !hasPausedAtLeftTop && prevScrollY < lStartDoc && scrollY >= lStartDoc) {
          hasPausedAtLeftTop = true;
          horizPauseTarget = lStartDoc;
          horizPauseUntil = performance.now() + 200;
          window.scrollTo({ top: lStartDoc, behavior: 'instant' as ScrollBehavior });
        } else if (
          !reduced &&
          !hasPausedAtLeftBottom &&
          prevScrollY > lEndDoc &&
          scrollY <= lEndDoc
        ) {
          hasPausedAtLeftBottom = true;
          horizPauseTarget = lEndDoc;
          horizPauseUntil = performance.now() + 200;
          window.scrollTo({ top: lEndDoc, behavior: 'instant' as ScrollBehavior });
        } else if (performance.now() < horizPauseUntil) {
          window.scrollTo({ top: horizPauseTarget, behavior: 'instant' as ScrollBehavior });
        }

        const effectiveLeftScrollY =
          performance.now() < horizPauseUntil ? horizPauseTarget : window.scrollY;
        leftP = clamp01((effectiveLeftScrollY - lStartDoc) / lMax);
        const maxLeftShift = (LEFT_PANELS.length - 1) * window.innerWidth;
        const shiftLeftX = (1 - leftP) * maxLeftShift;
        leftTrackRef.current.style.transform = `translate3d(-${shiftLeftX.toFixed(1)}px, 0, 0)`;

        if (leftLineRef.current) {
          leftLineRef.current.style.transform = `scaleX(${leftP.toFixed(4)})`;
        }
        if (leftDotRef.current) {
          leftDotRef.current.style.right = `${(leftP * 100).toFixed(2)}%`;
        }
        const nearestLeft = Math.round(leftP * (LEFT_PANELS.length - 1));
        if (nearestLeft !== activeLeftRef.current) {
          activeLeftRef.current = nearestLeft;
          setActiveLeftPanel(nearestLeft);
        }
      }
      prevScrollY = window.scrollY;

      // 4. Accurately map the 5 real page segments onto the ↓ -> ↓ <- ↓ mini-map SVG path
      // Path lengths: Down1 (36) + Right (20) + Down2 (40) + Left (20) + Down3 (60) = 176 total
      if (miniMapDotRef.current && miniMapPathRef.current) {
        const totalLen = miniMapPathRef.current.getTotalLength();
        let pathFrac = clamp01(scrollY / docHeight);
        if (hEndDoc > hStartDoc && lEndDoc > lStartDoc) {
          const curY = window.scrollY;
          if (curY < hStartDoc) {
            pathFrac = clamp01(curY / Math.max(1, hStartDoc)) * (36 / 176);
          } else if (curY <= hEndDoc) {
            pathFrac = (36 + horizP * 20) / 176;
          } else if (curY < lStartDoc) {
            const segP = clamp01((curY - hEndDoc) / Math.max(1, lStartDoc - hEndDoc));
            pathFrac = (56 + segP * 40) / 176;
          } else if (curY <= lEndDoc) {
            pathFrac = (96 + leftP * 20) / 176;
          } else {
            const segP = clamp01((curY - lEndDoc) / Math.max(1, docHeight - lEndDoc));
            pathFrac = (116 + segP * 60) / 176;
          }
        }
        const pt = miniMapPathRef.current.getPointAtLength(clamp01(pathFrac) * totalLen);
        miniMapDotRef.current.setAttribute('cx', pt.x.toFixed(1));
        miniMapDotRef.current.setAttribute('cy', pt.y.toFixed(1));
      }
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('wheel', onWheelOrTouch, { passive: false });
    window.addEventListener('touchmove', onWheelOrTouch, { passive: false });
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('wheel', onWheelOrTouch);
      window.removeEventListener('touchmove', onWheelOrTouch);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const surfaceBg = darkMode ? '#0B1324' : '#F8FAFC';
  const cardBg = darkMode ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.88)';
  const hairline = darkMode ? 'rgba(233, 237, 245, 0.12)' : 'rgba(11, 19, 36, 0.11)';
  const inkPrimary = darkMode ? '#E9EDF5' : '#0B1324';
  const inkSecondary = darkMode ? '#94A3B8' : '#475569';

  return (
    <div style={{ backgroundColor: surfaceBg, color: inkPrimary }} className="relative w-full">
      {/* Interactive Down -> Right -> Down -> Left -> Down Signal Path Mini-Map (Desktop Right Edge) */}
      <aside
        aria-label="Section signal map"
        style={{
          backgroundColor: darkMode ? 'rgba(11, 19, 36, 0.82)' : 'rgba(255, 255, 255, 0.9)',
          borderColor: hairline,
        }}
        className="fixed right-3 top-1/2 z-30 hidden -translate-y-1/2 lg:flex flex-col items-center gap-1.5 rounded-full border px-1.5 py-2.5 shadow-sm backdrop-blur-md"
      >
        <svg width="36" height="152" viewBox="0 0 36 152" fill="none">
          <path
            d="M 8 8 L 8 44 L 28 44 L 28 84 L 8 84 L 8 144"
            stroke={darkMode ? 'rgba(233,237,245,0.2)' : 'rgba(11,19,36,0.2)'}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            ref={miniMapPathRef}
            d="M 8 8 L 8 44 L 28 44 L 28 84 L 8 84 L 8 144"
            stroke="rgba(240,90,26,0.55)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {[
            { cx: 8, cy: 8, id: 'hero', label: 'Hero' },
            { cx: 8, cy: 44, id: 'tracks', label: '5-Task Lab & Tracks' },
            { cx: 28, cy: 44, id: 'catalog', label: 'Programs Catalog' },
            { cx: 28, cy: 84, id: 'ecosystem', label: 'Ecosystem & FAQ' },
            { cx: 8, cy: 84, id: 'network', label: 'Partner Network' },
            { cx: 8, cy: 144, id: 'contact', label: 'Contact' },
          ].map((node) => (
            <circle
              key={node.id}
              cx={node.cx}
              cy={node.cy}
              r="4"
              fill={darkMode ? '#1E293B' : '#CBD5E1'}
              className="cursor-pointer transition-colors hover:fill-[#F05A1A]"
              onClick={() => onScrollTo(node.id)}
            >
              <title>{node.label}</title>
            </circle>
          ))}
          <circle
            ref={miniMapDotRef}
            cx="8"
            cy="8"
            r="4.5"
            fill="#F05A1A"
            className="pointer-events-none"
            style={{ filter: 'drop-shadow(0 0 6px rgba(240,90,26,0.95))' }}
          />
        </svg>
        <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-[#F05A1A]">
          ↓→↓←↓
        </span>
      </aside>

      {/* =================================================================== */}
      {/* SEGMENT 1 (DOWN): HERO + MANIFESTO + SIGNAL SPINE                   */}
      {/* =================================================================== */}
      <section
        id="hero"
        className="relative mx-auto flex min-h-[100svh] max-w-7xl flex-col justify-center px-5 pt-20 pb-8 sm:px-8 lg:pl-12 lg:pr-20"
      >
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="text-center lg:col-span-7 lg:text-left">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F05A1A]">
              01 / Interactive Academy · EIRA Philippines
            </p>
            <h1
              style={{ color: inkPrimary }}
              className="mx-auto mt-3 max-w-2xl font-display text-[clamp(2rem,4.4vw,3.75rem)] font-medium leading-[1.04] tracking-[-0.035em] lg:mx-0 lg:max-w-none"
            >
              Robotics, Automation &amp; ICT Innovation in the Philippines
            </h1>
            <p
              style={{ color: inkSecondary }}
              className="mx-auto mt-4 max-w-xl text-sm leading-relaxed sm:text-base lg:mx-0"
            >
              Build embedded AI and real hardware systems through structured labs, CompTIA &amp; PRC
              accredited certifications, and national robotics arenas.
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
              <button
                type="button"
                onClick={onStartTrial}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-[#F05A1A] px-6 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(240,90,26,0.32)] transition-[transform,opacity] hover:-translate-y-0.5 hover:opacity-95"
              >
                <span>Start free trial</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onScrollTo('tracks')}
                style={{ borderColor: hairline, color: inkPrimary, backgroundColor: cardBg }}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-5 text-sm font-medium transition-colors hover:border-[#F05A1A]/60"
              >
                <span>Explore tracks</span>
                <ArrowRight className="h-4 w-4 text-[#F05A1A]" />
              </button>
            </div>

            <div
              style={{ borderColor: hairline }}
              className="mx-auto mt-7 grid max-w-lg grid-cols-3 gap-4 border-t pt-5 sm:gap-5 lg:mx-0"
            >
              {HERO_METRICS.map((m) => (
                <div key={m.label}>
                  <p className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
                    {m.value}
                  </p>
                  <p style={{ color: inkSecondary }} className="mt-1 text-xs">
                    {m.label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md lg:col-span-5 lg:max-w-none">
            <div className="h-[320px] w-full sm:h-[400px]">
              <YansheeRobot3D />
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] lg:justify-start">
          <ArrowDown className="h-3.5 w-3.5 animate-bounce text-[#F05A1A]" />
          <span style={{ color: inkSecondary }}>Scroll down to follow the signal</span>
        </div>
      </section>

      {/* Pinned Editorial Manifesto with Word-by-Word Scroll Motion + Opposing Photo Parallax */}
      <section
        id="story"
        ref={act2Ref}
        style={{ borderColor: hairline }}
        className="relative h-[210svh] border-t"
      >
        <div className="sticky top-0 flex h-[100svh] w-full items-center overflow-hidden px-5 sm:px-8 lg:pl-12 lg:pr-20">
          <div className="relative mx-auto w-full max-w-6xl">
            <div className="mb-8 grid grid-cols-2 gap-4 sm:mb-10 sm:gap-8">
              <div ref={leftPhotoRef} className="will-change-transform">
                <figure className="max-w-xs sm:max-w-sm">
                  <div
                    style={{ borderColor: hairline }}
                    className="aspect-[16/10] overflow-hidden rounded-xl border"
                  >
                    <SafeImage
                      src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                      alt="Erovoutika robotics hardware lab"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <figcaption
                    style={{ color: inkSecondary }}
                    className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em]"
                  >
                    FIG 01 · HARDWARE LABS
                  </figcaption>
                </figure>
              </div>
              <div ref={rightPhotoRef} className="flex justify-end will-change-transform">
                <figure className="w-full max-w-xs sm:max-w-sm">
                  <div
                    style={{ borderColor: hairline }}
                    className="aspect-[16/10] overflow-hidden rounded-xl border"
                  >
                    <SafeImage
                      src="https://eira.erovoutika.ph/hero/robotics-humanoid.jpg"
                      alt="Autonomous humanoid robotics systems"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <figcaption
                    style={{ color: inkSecondary }}
                    className="mt-2 text-right font-mono text-[10px] uppercase tracking-[0.16em]"
                  >
                    FIG 02 · AUTONOMOUS SYSTEMS
                  </figcaption>
                </figure>
              </div>
            </div>

            <p className="text-center font-mono text-[11px] uppercase tracking-[0.2em] text-[#F05A1A] lg:text-left">
              02 / Mission Statement
            </p>
            <p className="mx-auto mt-4 max-w-4xl text-center font-display text-[clamp(1.5rem,3.6vw,3.15rem)] font-medium leading-[1.15] tracking-[-0.028em] lg:mx-0 lg:max-w-none lg:text-left">
              {MANIFESTO_WORDS.map((word, idx) => (
                <span
                  key={`${word}-${idx}`}
                  ref={(el) => {
                    manifestoWordRefs.current[idx] = el;
                  }}
                  style={{
                    opacity: 0.14,
                    transform: 'translate3d(0, 8px, 0)',
                    color: ACCENT_WORDS.has(word) ? '#F05A1A' : inkPrimary,
                    transition: 'opacity 220ms ease-out, transform 240ms cubic-bezier(0.22,1,0.36,1)',
                  }}
                  className="mr-[0.26em] inline-block will-change-[opacity,transform]"
                >
                  {word}
                </span>
              ))}
            </p>
          </div>
        </div>
      </section>

      {/* Vertical Signal Spine (Image 2 signature aesthetic) */}
      <section
        id="pillars"
        ref={act3Ref}
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-24 sm:px-8 lg:pl-12 lg:pr-20 lg:py-32"
      >
        <div className="mx-auto max-w-6xl">
          <div className="text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F05A1A]">
              03 / Signal Spine · Capabilities &amp; Arenas
            </p>
            <h2 className="mt-3 font-display text-[clamp(1.9rem,4vw,3.35rem)] font-medium leading-[1.06] tracking-[-0.03em]">
              Four pillars powering Philippine robotics
            </h2>
          </div>

          <div ref={spineTrackRef} className="relative mt-16 space-y-16 lg:space-y-24">
            {/* Vertical Center Spine Track (Desktop) */}
            <div
              aria-hidden="true"
              style={{ backgroundColor: hairline }}
              className="pointer-events-none absolute bottom-0 left-1/2 top-0 hidden w-px -translate-x-1/2 lg:block"
            >
              <div
                ref={spineLineRef}
                style={{ transform: 'scaleY(0)' }}
                className="h-full w-full origin-top bg-[#F05A1A] will-change-transform"
              />
              <div
                ref={spinePulseRef}
                style={{ top: '0%' }}
                className="absolute left-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F05A1A] shadow-[0_0_16px_#F05A1A]"
              />
            </div>

            {SPINE_CHAPTERS.map((ch, idx) => {
              const lit = activeChapters[idx];
              const isLeft = ch.side === 'left';
              return (
                <div
                  key={ch.index}
                  className="relative mx-auto grid max-w-xl items-center gap-6 text-center lg:max-w-none lg:grid-cols-2 lg:gap-16 lg:text-left"
                >
                  <div
                    className={
                      isLeft
                        ? 'lg:pr-8 lg:text-right'
                        : 'lg:order-2 lg:pl-8 lg:text-left'
                    }
                  >
                    <p
                      className="font-mono text-[11px] uppercase tracking-[0.18em]"
                      style={{ color: lit ? '#F05A1A' : inkSecondary }}
                    >
                      {ch.index} · {ch.tag}
                    </p>
                    <h3 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">
                      {ch.title}
                    </h3>
                    <p style={{ color: inkSecondary }} className="mt-3 text-sm leading-relaxed sm:text-base">
                      {ch.description}
                    </p>
                    <p className="mt-4 font-mono text-xs text-[#F05A1A]">{ch.metric}</p>
                  </div>

                  <div className={isLeft ? 'lg:pl-8' : 'lg:order-1 lg:pr-8'}>
                    <div
                      style={{
                        borderColor: lit ? 'rgba(240,90,26,0.45)' : hairline,
                      }}
                      className="aspect-[16/10] overflow-hidden rounded-xl border transition-colors duration-300"
                    >
                      <SafeImage
                        src={ch.image}
                        alt={ch.alt}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* SEGMENT 2 (PAN RIGHT): SCROLL/SWIPE DOWN -> HORIZONTAL POV RIGHT    */}
      {/* Active across Desktop, Tablet, and Mobile viewports                 */}
      {/* =================================================================== */}
      <section
        id="tracks"
        ref={horizSectionRef}
        style={{ borderColor: hairline }}
        className="relative h-[460svh] border-t sm:h-[500svh] lg:h-[520svh]"
      >
        <div
          id="how-it-works"
          className="sticky top-0 flex h-[100svh] w-full flex-col overflow-hidden pt-16"
        >
          {/* Horizontal Orange Signal Bar (All screen sizes — compact single/two-line) */}
          <div className="mx-auto w-full max-w-7xl shrink-0 px-4 pt-1.5 sm:px-8 sm:pt-2.5 lg:pl-12 lg:pr-20">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 sm:justify-between">
              <div className="flex items-center gap-1.5 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.14em] text-[#F05A1A] sm:text-[11px] sm:tracking-[0.18em]">
                <span>04 / Signal Track</span>
                <ArrowRight className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline" style={{ color: inkSecondary }}>
                  Scroll to pan right
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-1.5">
                {HORIZONTAL_PANELS.map((panel, idx) => {
                  const active = idx === activeHorizPanel;
                  return (
                    <button
                      key={panel.id}
                      type="button"
                      onClick={() => jumpToHorizPanel(idx)}
                      style={{
                        borderColor: active ? '#F05A1A' : hairline,
                        backgroundColor: active ? 'rgba(240,90,26,0.14)' : 'transparent',
                        color: active ? '#F05A1A' : inkSecondary,
                      }}
                      className="cursor-pointer whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] transition-colors sm:px-2.5 sm:py-0.5 sm:text-[10px] sm:tracking-[0.1em]"
                    >
                      {panel.id} · {panel.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              style={{ backgroundColor: hairline }}
              className="relative mt-1.5 h-[2px] w-full sm:mt-2"
            >
              <div
                ref={horizLineRef}
                style={{ transform: 'scaleX(0)' }}
                className="h-full w-full origin-left bg-[#F05A1A] will-change-transform"
              />
              <div
                ref={horizDotRef}
                style={{ left: '0%' }}
                className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F05A1A] shadow-[0_0_14px_#F05A1A] sm:h-3 sm:w-3"
              />
            </div>
          </div>

          {/* 400vw Horizontal Track across all viewports (ZERO inner scrollbars) */}
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <div
              ref={horizTrackRef}
              className="flex h-full w-[400vw] flex-row will-change-transform"
            >
              {/* PANEL 1: Interactive 5-Task Robotic Arm Lab */}
              <div className="flex h-full w-[100vw] shrink-0 items-center justify-center overflow-hidden px-3 py-2 sm:px-6 lg:pl-10 lg:pr-20 lg:py-2">
                <div className="mx-auto w-full max-w-6xl">
                  <RoboticArmHero
                    embedded
                    onStartTrial={onStartTrial}
                    onExploreTracks={() => onScrollTo('catalog')}
                  />
                </div>
              </div>

              {/* PANEL 2: How Enrollment Works */}
              <div className="flex h-full w-[100vw] shrink-0 items-center justify-center overflow-hidden px-3 py-2 sm:px-6 lg:pl-10 lg:pr-20 lg:py-2">
                <EnrollmentSplitSteps
                  embedded
                  externalProgress={stepsProgress}
                  onStartTrial={onStartTrial}
                />
              </div>

              {/* PANEL 3: National Arenas */}
              <div className="flex h-full w-[100vw] shrink-0 items-center justify-center overflow-hidden px-4 py-3 sm:px-8 lg:pl-12 lg:pr-20 lg:py-6">
                <div className="mx-auto grid w-full max-w-6xl items-center gap-4 text-center sm:gap-6 lg:grid-cols-12 lg:gap-8 lg:text-left">
                  <div className="lg:col-span-5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F05A1A] sm:text-[11px]">
                      03 / 04 · National Arenas
                    </p>
                    <h2 className="mt-1.5 font-display text-xl font-medium tracking-tight sm:mt-2 sm:text-3xl lg:text-4xl">
                      Robolutions, ERamps &amp; CRABS
                    </h2>
                    <p style={{ color: inkSecondary }} className="mx-auto mt-2 max-w-xl text-xs leading-relaxed sm:mt-3 sm:text-sm lg:mx-0 lg:text-base">
                      Test autonomous robots on live competition mats alongside university and
                      high-school teams from Luzon, Visayas, and Mindanao.
                    </p>
                    <div className="mt-3 flex flex-wrap justify-center gap-1.5 font-mono text-[11px] sm:mt-5 sm:gap-2 sm:text-xs lg:justify-start">
                      <span
                        style={{ borderColor: hairline, backgroundColor: cardBg }}
                        className="rounded-lg border px-2.5 py-1 sm:px-3 sm:py-1.5"
                      >
                        Autonomous Sumo
                      </span>
                      <span
                        style={{ borderColor: hairline, backgroundColor: cardBg }}
                        className="rounded-lg border px-2.5 py-1 sm:px-3 sm:py-1.5"
                      >
                        Robot Soccer
                      </span>
                      <span
                        style={{ borderColor: hairline, backgroundColor: cardBg }}
                        className="rounded-lg border px-2.5 py-1 sm:px-3 sm:py-1.5"
                      >
                        Line Tracing
                      </span>
                    </div>
                  </div>
                  <div className="mx-auto grid w-full max-w-xl grid-cols-2 gap-3 sm:gap-4 lg:col-span-7 lg:max-w-none">
                    <div
                      style={{ borderColor: hairline }}
                      className="aspect-[4/3] max-h-[210px] overflow-hidden rounded-xl border sm:max-h-[250px] lg:max-h-none"
                    >
                      <SafeImage
                        src="https://eira.erovoutika.ph/hero/sumo-arena.jpg"
                        alt="EIRA autonomous sumo arena"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div
                      style={{ borderColor: hairline }}
                      className="aspect-[4/3] max-h-[210px] overflow-hidden rounded-xl border sm:max-h-[250px] lg:max-h-none"
                    >
                      <SafeImage
                        src="https://eira.erovoutika.ph/hero/competition-track.jpg"
                        alt="EIRA competition track"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* PANEL 4: Accredited Credentials */}
              <div className="flex h-full w-[100vw] shrink-0 items-center justify-center overflow-hidden px-4 py-3 sm:px-8 lg:pl-12 lg:pr-20 lg:py-6">
                <div className="mx-auto w-full max-w-6xl text-center lg:text-left">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F05A1A] sm:text-[11px]">
                    04 / 04 · Verified Credentials
                  </p>
                  <h2 className="mt-1.5 font-display text-xl font-medium tracking-tight sm:mt-2 sm:text-3xl lg:text-4xl">
                    Industry-recognized accreditations
                  </h2>
                  <div className="mt-4 grid gap-2.5 text-left sm:mt-6 sm:grid-cols-3 sm:gap-4">
                    {ACCREDITATIONS.slice(0, 3).map((acc) => (
                      <div
                        key={acc.id}
                        style={{ backgroundColor: cardBg, borderColor: hairline }}
                        className="rounded-xl border p-3 sm:p-4 lg:p-5"
                      >
                        <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#F05A1A] sm:text-[11px]">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                          <span>{acc.issuer}</span>
                        </div>
                        <h3 className="mt-1.5 font-display text-sm font-medium sm:mt-2.5 sm:text-base lg:text-lg">
                          {acc.title}
                        </h3>
                        <p style={{ color: inkSecondary }} className="mt-1 line-clamp-2 text-[11px] leading-relaxed sm:mt-2 sm:line-clamp-none sm:text-xs lg:text-sm">
                          {acc.detail}
                        </p>
                        {acc.code && (
                          <p className="mt-1.5 font-mono text-[10px] text-[#F05A1A] sm:mt-2.5 sm:text-xs">{acc.code}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* SEGMENT 3 (DOWN): COMPLETE CERTIFICATIONS & PROGRAMS CATALOG        */}
      {/* =================================================================== */}
      <div id="catalog" style={{ borderColor: hairline }} className="relative border-t">
        <RotundaTracks
          activeTab={activeTab}
          onTabChange={onTabChange}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          onSelectProgram={onSelectProgram}
          enrolledIds={enrolledIds}
        />
      </div>

      {/* =================================================================== */}
      {/* SEGMENT 4 (PAN LEFT): SWIPE DOWN -> POV PANS LEFT (ECOSYSTEM & FAQ) */}
      {/* Active across Desktop, Tablet, and Mobile viewports                 */}
      {/* =================================================================== */}
      <section
        id="ecosystem"
        ref={leftSectionRef}
        style={{ borderColor: hairline }}
        className="relative h-[220svh] border-t"
      >
        <div className="sticky top-0 flex h-[100svh] w-full flex-col overflow-hidden pt-16">
          <div className="mx-auto w-full max-w-7xl shrink-0 px-4 pt-1.5 sm:px-8 sm:pt-2.5 lg:pl-12 lg:pr-20">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 sm:justify-between">
              <div className="flex items-center gap-1.5 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.14em] text-[#F05A1A] sm:text-[11px] sm:tracking-[0.18em]">
                <ArrowLeft className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
                <span>05 / Reverse Track</span>
                <span className="hidden sm:inline" style={{ color: inkSecondary }}>
                  Scroll to pan left
                </span>
              </div>
              <div className="flex items-center justify-center gap-1.5">
                {LEFT_PANELS.map((panel, idx) => {
                  const active = idx === activeLeftPanel;
                  return (
                    <button
                      key={panel.id}
                      type="button"
                      onClick={() => jumpToLeftPanel(idx)}
                      style={{
                        borderColor: active ? '#F05A1A' : hairline,
                        backgroundColor: active ? 'rgba(240,90,26,0.14)' : 'transparent',
                        color: active ? '#F05A1A' : inkSecondary,
                      }}
                      className="cursor-pointer whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] transition-colors sm:px-3 sm:text-[10px] sm:tracking-[0.1em]"
                    >
                      {panel.id} · {panel.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ backgroundColor: hairline }} className="relative mt-1.5 h-[2px] w-full sm:mt-2">
              <div
                ref={leftLineRef}
                style={{ transform: 'scaleX(0)' }}
                className="h-full w-full origin-right bg-[#F05A1A] will-change-transform"
              />
              <div
                ref={leftDotRef}
                style={{ right: '0%' }}
                className="absolute top-1/2 h-2.5 w-2.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F05A1A] shadow-[0_0_14px_#F05A1A] sm:h-3 sm:w-3"
              />
            </div>
          </div>

          <div className="relative min-h-0 flex-1 overflow-hidden">
            <div
              ref={leftTrackRef}
              className="flex h-full w-[200vw] flex-row will-change-transform"
            >
              {/* LEFT PANEL 2 (Destination on pan-left): Voices & Interactive FAQs (ZERO inner scrollbars) */}
              <div className="flex h-full w-[100vw] shrink-0 items-center justify-center overflow-hidden px-4 py-2 sm:px-8 lg:pl-12 lg:pr-20 lg:py-4">
                <div className="mx-auto grid w-full max-w-6xl items-center gap-3 sm:gap-5 lg:grid-cols-12 lg:gap-8">
                  <div className="text-center lg:col-span-5 lg:text-left">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F05A1A] sm:text-[11px]">
                      02 / 02 · Community Voices
                    </p>
                    <h2 className="mt-1 font-display text-lg font-medium tracking-tight sm:mt-1.5 sm:text-2xl lg:text-3xl">
                      Built with Filipino learners &amp; coaches
                    </h2>
                    <div className="mt-2.5 space-y-2.5 text-left sm:mt-4">
                      {TESTIMONIALS.slice(0, 2).map((t, idx) => (
                        <blockquote
                          key={t.id}
                          style={{ backgroundColor: cardBg, borderColor: hairline }}
                          className={`rounded-xl border p-3 sm:p-3.5 lg:p-4 ${idx === 1 ? 'hidden lg:block' : ''}`}
                        >
                          <p style={{ color: inkPrimary }} className="line-clamp-3 text-[11px] leading-relaxed sm:text-xs lg:line-clamp-none lg:text-sm">
                            “{t.quote}”
                          </p>
                          <footer className="mt-1.5 font-mono text-[9px] text-[#F05A1A] sm:mt-2 sm:text-[10px]">
                            {t.author} · {t.role}, {t.institution}
                          </footer>
                        </blockquote>
                      ))}
                    </div>
                  </div>
                  <div className="text-center lg:col-span-7 lg:text-left">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F05A1A] sm:text-[11px]">
                      Frequently Asked Questions
                    </p>
                    <div className="mt-2 space-y-1.5 text-left sm:mt-3 sm:space-y-2">
                      {FAQ_ITEMS.slice(0, 4).map((item) => {
                        const open = openFaqId === item.id;
                        return (
                          <div
                            key={item.id}
                            style={{ backgroundColor: cardBg, borderColor: hairline }}
                            className="overflow-hidden rounded-xl border"
                          >
                            <button
                              type="button"
                              onClick={() => setOpenFaqId(open ? null : item.id)}
                              className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left text-[11px] font-medium sm:px-4 sm:py-2.5 sm:text-xs lg:text-sm"
                            >
                              <span>{item.question}</span>
                              <ChevronDown
                                className={`h-3.5 w-3.5 shrink-0 text-[#F05A1A] transition-transform sm:h-4 sm:w-4 ${
                                  open ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                            {open && (
                              <p
                                style={{ color: inkSecondary, borderColor: hairline }}
                                className="border-t px-3.5 py-2 text-[11px] leading-relaxed sm:px-4 sm:py-2.5 sm:text-xs lg:text-sm"
                              >
                                {item.answer}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* LEFT PANEL 1 (Entry panel when scrolling down): EIRA Ecosystem (ZERO inner scrollbars) */}
              <div className="flex h-full w-[100vw] shrink-0 items-center justify-center overflow-hidden px-4 py-2 sm:px-8 lg:pl-12 lg:pr-20 lg:py-4">
                <div className="mx-auto w-full max-w-6xl text-center lg:text-left">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F05A1A] sm:text-[11px]">
                    01 / 02 · Connected Ecosystem
                  </p>
                  <h2 className="mt-1 font-display text-xl font-medium tracking-tight sm:mt-2 sm:text-3xl lg:text-4xl">
                    One unified robotics &amp; ICT ecosystem
                  </h2>
                  <div className="mt-4 grid grid-cols-2 gap-2.5 text-left sm:mt-6 sm:gap-4 lg:grid-cols-4">
                    {ECOSYSTEM_NODES.map((node) => (
                      <div
                        key={node.id}
                        style={{ backgroundColor: cardBg, borderColor: hairline }}
                        className="flex flex-col rounded-xl border p-3 sm:p-4 lg:p-5"
                      >
                        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#F05A1A] sm:text-[10px]">
                          {node.subtitle}
                        </span>
                        <h3 className="mt-1 font-display text-xs font-medium sm:mt-1.5 sm:text-base lg:text-lg">
                          {node.name}
                        </h3>
                        <p style={{ color: inkSecondary }} className="mt-1 line-clamp-3 text-[11px] leading-relaxed sm:mt-1.5 sm:line-clamp-none sm:text-xs lg:text-sm">
                          {node.description}
                        </p>
                        {node.url ? (
                          <a
                            href={node.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-auto inline-flex items-center gap-1 pt-2 font-mono text-[10px] text-[#F05A1A] hover:underline sm:pt-3 sm:text-xs"
                          >
                            <span>{node.ctaLabel}</span>
                            <ArrowUpRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (node.targetTab) onTabChange(node.targetTab);
                              onScrollTo('catalog');
                            }}
                            className="mt-auto inline-flex cursor-pointer items-center gap-1 pt-2 font-mono text-[10px] text-[#F05A1A] hover:underline sm:pt-3 sm:text-xs"
                          >
                            <span>{node.ctaLabel}</span>
                            <ArrowUpRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* SEGMENT 5 (DOWN AGAIN): ALL 61 PARTNERS, LABS & FINAL CTA           */}
      {/* =================================================================== */}
      <div id="network" style={{ borderColor: hairline }} className="relative border-t">
        <InfinityLabAndNetwork />
      </div>

      <section
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 lg:pl-12 lg:pr-20"
      >
        <div className="mx-auto max-w-6xl">
          <div
            style={{ backgroundColor: cardBg, borderColor: hairline }}
            className="flex flex-col items-center justify-between gap-6 rounded-2xl border p-7 text-center sm:flex-row sm:p-10 sm:text-left"
          >
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F05A1A]">
                06 / Begin Your Track
              </p>
              <h3 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">
                Ready to build real robotics with EIRA?
              </h3>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-end">
              <button
                type="button"
                onClick={onStartTrial}
                className="inline-flex min-h-[46px] cursor-pointer items-center gap-2 rounded-lg bg-[#F05A1A] px-6 text-sm font-semibold text-white transition-[transform,opacity] hover:-translate-y-0.5 hover:opacity-95"
              >
                <span>Start free trial</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <a
                href={`${import.meta.env.BASE_URL}story-test.html`}
                style={{ borderColor: hairline, color: inkPrimary }}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg border px-5 text-sm font-medium transition-colors hover:border-[#F05A1A]/60"
              >
                <span>3D Yanshee Story</span>
                <ArrowUpRight className="h-4 w-4 text-[#F05A1A]" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
