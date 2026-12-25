import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  GraduationCap,
  LayoutDashboard,
  QrCode,
  ShieldCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  ACCREDITATIONS,
  ECOSYSTEM_NODES,
  FAQ_ITEMS,
  HERO_METRICS,
  TESTIMONIALS,
} from '../data/eiraData';
import type { ProgramItem, ProgramTab } from '../data/eiraData';
import { InfinityLabAndNetwork } from './InfinityLabAndNetwork';
import {
  CinematicLensSpotlight,
  CurtainShutterReveal,
  HorizontalEditorialReel,
  MagazineBrochureSpread,
  OpposingSplitHeadline,
  VelocityCreditMarquee,
  type BrochureFeatureCard,
} from './KineticMagazineEngine';
import { RoamingRobotCanvas } from './RoamingRobotCanvas';
import { RoboticArmHero } from './RoboticArmHero';
import { RotundaTracks } from './RotundaTracks';
import { SafeImage } from './SafeImage';
import {
  ParallaxDepthStage,
  RoboticArmGrabReveal,
  ScrollScrubHeadline,
  ZoomSlideTransition,
} from './ScrollytellingLayers';
import { YansheeRobot3D } from './YansheeRobot3D';

const RobotFleet3D = lazy(() =>
  import('./RobotFleet3D').then((m) => ({ default: m.RobotFleet3D })),
);

export interface StraightScrollLandingProps {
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

/* Scoped CSS token palettes so embedded child components always maintain
 * WCAG AA+ contrast across rich dual-mode Erovoutika color chapters
 * (Marine Navy, Arena Emerald, Robotics Cobalt, Sunlit Cream, Warm Stone). */
const NAVY_DARK_SC_VARS = {
  '--sc-canvas': '#07162E',
  '--sc-surface': '#0E2347',
  '--sc-raised': '#153263',
  '--sc-ink': '#F8FAFC',
  '--sc-ink-soft': '#CBD5E1',
  '--sc-ink-muted': '#94A3B8',
  '--sc-accent': '#C2410C',
  '--sc-accent-text': '#FF8A4C',
  '--sc-accent-hover': '#9A3412',
  '--sc-accent-ink': '#FFFFFF',
  '--sc-hairline': 'rgba(148, 163, 184, 0.22)',
  '--sc-hairline-strong': 'rgba(56, 189, 248, 0.34)',
} as CSSProperties;

const EMERALD_DARK_SC_VARS = {
  '--sc-canvas': '#042F2E',
  '--sc-surface': '#083F3D',
  '--sc-raised': '#0B4F4C',
  '--sc-ink': '#ECFDF5',
  '--sc-ink-soft': '#CCFBF1',
  '--sc-ink-muted': '#99F6E4',
  '--sc-accent': '#C2410C',
  '--sc-accent-text': '#FF8A4C',
  '--sc-accent-hover': '#9A3412',
  '--sc-accent-ink': '#FFFFFF',
  '--sc-hairline': 'rgba(45, 212, 191, 0.24)',
  '--sc-hairline-strong': 'rgba(45, 212, 191, 0.42)',
} as CSSProperties;

const COBALT_DARK_SC_VARS = {
  '--sc-canvas': '#0B2559',
  '--sc-surface': '#123273',
  '--sc-raised': '#183E8A',
  '--sc-ink': '#F8FAFC',
  '--sc-ink-soft': '#E0F2FE',
  '--sc-ink-muted': '#BAE6FD',
  '--sc-accent': '#C2410C',
  '--sc-accent-text': '#FF8A4C',
  '--sc-accent-hover': '#9A3412',
  '--sc-accent-ink': '#FFFFFF',
  '--sc-hairline': 'rgba(56, 189, 248, 0.24)',
  '--sc-hairline-strong': 'rgba(56, 189, 248, 0.42)',
} as CSSProperties;

const LIGHT_CREAM_SC_VARS = {
  '--sc-canvas': '#FBF6EE',
  '--sc-surface': '#FFFFFF',
  '--sc-raised': '#F5EFE6',
  '--sc-ink': '#07162E',
  '--sc-ink-soft': '#334155',
  '--sc-ink-muted': '#475569',
  '--sc-accent': '#C2410C',
  '--sc-accent-text': '#C2410C',
  '--sc-accent-hover': '#9A3412',
  '--sc-accent-ink': '#FFFFFF',
  '--sc-hairline': 'rgba(7, 22, 46, 0.16)',
  '--sc-hairline-strong': 'rgba(29, 78, 216, 0.30)',
} as CSSProperties;

const LIGHT_EMERALD_SC_VARS = {
  '--sc-canvas': '#ECFDF5',
  '--sc-surface': '#FFFFFF',
  '--sc-raised': '#D1FAE5',
  '--sc-ink': '#042F2E',
  '--sc-ink-soft': '#115E59',
  '--sc-ink-muted': '#0F766E',
  '--sc-accent': '#C2410C',
  '--sc-accent-text': '#C2410C',
  '--sc-accent-hover': '#9A3412',
  '--sc-accent-ink': '#FFFFFF',
  '--sc-hairline': 'rgba(4, 47, 46, 0.16)',
  '--sc-hairline-strong': 'rgba(13, 148, 136, 0.34)',
} as CSSProperties;

const LIGHT_GALLERY_SC_VARS = {
  '--sc-canvas': '#FFFFFF',
  '--sc-surface': '#FBF6EE',
  '--sc-raised': '#EFF6FF',
  '--sc-ink': '#07162E',
  '--sc-ink-soft': '#334155',
  '--sc-ink-muted': '#475569',
  '--sc-accent': '#C2410C',
  '--sc-accent-text': '#C2410C',
  '--sc-accent-hover': '#9A3412',
  '--sc-accent-ink': '#FFFFFF',
  '--sc-hairline': 'rgba(7, 22, 46, 0.14)',
  '--sc-hairline-strong': 'rgba(29, 78, 216, 0.28)',
} as CSSProperties;

const MISSION_HIGHLIGHTS = [
  {
    label: '25+ Years',
    detail: 'Philippine robotics & automation engineering',
    accent: '#F05A1A',
  },
  {
    label: '61 Partner Schools',
    detail: 'Universities & technical colleges nationwide',
    accent: '#2563EB',
  },
  {
    label: 'CompTIA & PRC CPD',
    detail: 'Authorized training · Provider ECE-2022-014',
    accent: '#0D9488',
  },
] as const;

const WORKFLOW_PLATES = [
  {
    step: '01',
    code: 'MOD-01 // IDENTITY',
    title: 'Register',
    subtitle: 'Create your EIRA account in under a minute.',
    icon: UserPlus,
    accent: '#F05A1A',
  },
  {
    step: '02',
    code: 'MOD-02 // TELEMETRY',
    title: 'Login & Dashboard',
    subtitle: 'Track courses, lab kits, and progress live.',
    icon: LayoutDashboard,
    accent: '#2563EB',
  },
  {
    step: '03',
    code: 'MOD-03 // GATEWAY',
    title: 'Pay via E-Wallet',
    subtitle: 'Settle securely via GCash, Maya, or bank.',
    icon: Wallet,
    accent: '#0D9488',
  },
  {
    step: '04',
    code: 'MOD-04 // LMS CORE',
    title: 'Access LMS',
    subtitle: 'Unlock self-paced modules and QR certificates.',
    icon: GraduationCap,
    accent: '#D97706',
  },
] as const;

const ECOSYSTEM_ACCENTS_DARK = ['#FF8A4C', '#60A5FA', '#2DD4BF', '#FBBF24'] as const;
const ECOSYSTEM_ACCENTS_LIGHT = ['#C2410C', '#1D4ED8', '#0F766E', '#92400E'] as const;

const CHAPTER_RAIL = [
  { id: 'hero', num: '00', label: 'Hero' },
  { id: 'story', num: '01', label: 'Mission' },
  { id: 'pillars', num: '02', label: 'Pillars' },
  { id: 'editorial-reel', num: '02B', label: 'Archive Reel' },
  { id: 'fleet', num: '03', label: '3D Fleet' },
  { id: 'lab', num: '04', label: 'Arm Lab' },
  { id: 'how-it-works', num: '05', label: 'How It Works' },
  { id: 'arenas', num: '06', label: 'Arenas' },
  { id: 'catalog', num: '07', label: 'Programs' },
  { id: 'ecosystem', num: '08', label: 'Ecosystem' },
  { id: 'partners', num: '09', label: 'Network' },
] as const;

export function StraightScrollLanding({
  darkMode,
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  enrolledIds,
  onStartTrial,
  onSelectProgram,
  onScrollTo,
}: StraightScrollLandingProps) {
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const [currentChapter, setCurrentChapter] = useState<string>('hero');
  const heroRef = useRef<HTMLElement>(null);
  const prefersReduced = useReducedMotion();

  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });

  // Hero 3-plane Z-depth opposing choreography (BelArosa + AmandaLeePeers inspired, GPU only)
  const heroWatermarkX = useTransform(heroProgress, [0, 1], ['0%', '-12%']);
  const heroHudY = useTransform(heroProgress, [0, 1], [0, -76]);
  const heroCopyY = useTransform(heroProgress, [0, 1], [0, -34]);
  const heroRobotY = useTransform(heroProgress, [0, 1], [0, 32]);
  const heroSubjectScale = useTransform(heroProgress, [0, 1], [1, 0.94]);

  // Track active chapter for right-edge proportional rail
  useEffect(() => {
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const y = window.scrollY;
      const probeY = y + Math.min(260, window.innerHeight * 0.34);
      let active: string = CHAPTER_RAIL[0].id;
      for (const item of CHAPTER_RAIL) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top + y;
        if (top <= probeY) {
          active = item.id;
        }
      }
      setCurrentChapter((prev) => (prev === active ? prev : active));
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // WCAG AA+ small-text accents for dark & light surfaces (>= 4.5:1 across all chapters)
  const smallAccentOrange = darkMode ? '#FF8A4C' : '#C2410C';
  const smallAccentTeal = darkMode ? '#2DD4BF' : '#0F766E';
  const textAccents = darkMode ? ECOSYSTEM_ACCENTS_DARK : ECOSYSTEM_ACCENTS_LIGHT;

  // Asymmetric multi-speed magazine brochure cards powered by verified Erovoutika assets
  const pillarCards: BrochureFeatureCard[] = [
    {
      id: 'pillar-engineering',
      index: '01',
      tag: 'ENGINEERING CORE',
      badge: '25+ YEARS',
      title: 'Hands-On Robotics & Automation Engineering',
      subtitle:
        'Train directly on industrial automation benches, embedded microcontrollers, and academic robotics kits engineered by Erovoutika for working deployment.',
      metric: 'HARDWARE + EMBEDDED SYSTEMS',
      imageSrc: 'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
      imageAlt: 'Microcontroller and electronics assembly workbench at Erovoutika',
      accentColor: darkMode ? '#F05A1A' : '#C2410C',
      onClick: () => onScrollTo('fleet'),
      ctaLabel: 'Inspect 3D Fleet',
    },
    {
      id: 'pillar-arenas',
      index: '02',
      tag: 'NATIONAL TOURNAMENTS',
      badge: 'LIVE ARENAS',
      title: 'Robolutions, eROBOLUTION & CRABS Arenas',
      subtitle:
        'Compete across national and international autonomous robotics tracks connecting student builders, team coaches, and university squads.',
      metric: '20+ COMPETITION CATEGORIES',
      imageSrc: 'https://eira.erovoutika.ph/hero/robot-soccer.jpg',
      imageAlt: 'Autonomous robot soccer arena during Erovoutika national competition',
      accentColor: darkMode ? '#2563EB' : '#1D4ED8',
      onClick: () => {
        onTabChange('competitions');
        onScrollTo('catalog');
      },
      ctaLabel: 'View Qualifiers',
    },
    {
      id: 'pillar-academy',
      index: '03',
      tag: 'ACCREDITED ACADEMY',
      badge: 'PRC CPD',
      title: 'CompTIA & PRC-Accredited Credentials',
      subtitle:
        'Earn employer-verifiable microcredentials and PRC Accredited CPD Provider (ECE-2022-014) units bridging university coursework with engineering careers.',
      metric: 'COMPTIA · PRC ECE-2022-014',
      imageSrc: 'https://eira.erovoutika.ph/hero/hands-on-sumo.jpg',
      imageAlt: 'Students calibrating autonomous sumo robots in an EIRA engineering workshop',
      accentColor: darkMode ? '#0D9488' : '#0F766E',
      onClick: () => {
        onTabChange('certifications');
        onScrollTo('catalog');
      },
      ctaLabel: 'Certifications',
    },
    {
      id: 'pillar-community',
      index: '04',
      tag: 'NATIONWIDE COMMUNITY',
      badge: '61 SCHOOLS',
      title: '61 Partner Schools & 56,000+ Learners',
      subtitle:
        'Join a nationwide Philippine STEM network linking partner universities, 170+ dedicated instructors, and industry sponsors across Luzon, Visayas, and Mindanao.',
      metric: '56,000+ LEARNERS · 170+ INSTRUCTORS',
      imageSrc: 'https://eira.erovoutika.ph/hero/competition-track.jpg',
      imageAlt: 'Autonomous line-following robotics competition track in the Philippines',
      accentColor: darkMode ? '#D97706' : '#B45309',
      onClick: () => onScrollTo('partners'),
      ctaLabel: 'Partner Network',
    },
  ];

  // Rich dual-mode hero palette: Marine Navy (#07162E) dark | Sunlit Warm Cream (#FBF6EE) light
  const heroBg = darkMode ? '#07162E' : '#FBF6EE';
  const heroInk = darkMode ? '#F8FAFC' : '#07162E';
  const heroMuted = darkMode ? '#CBD5E1' : '#334155';
  const heroSubtle = darkMode ? '#94A3B8' : '#475569';
  const heroHairline = darkMode ? 'rgba(148, 163, 184, 0.24)' : 'rgba(7, 22, 46, 0.16)';
  const heroGridLine = darkMode ? 'rgba(56, 189, 248, 0.08)' : 'rgba(217, 119, 6, 0.075)';
  const heroWatermarkColor = darkMode
    ? 'rgba(56, 189, 248, 0.055)'
    : 'rgba(240, 90, 26, 0.055)';

  // Story chapter palette tokens (dark obsidian-navy vs gallery white inside CurtainShutterReveal)
  const storyInk = darkMode ? '#F8FAFC' : '#07162E';
  const storyMuted = darkMode ? '#CBD5E1' : '#334155';
  const storyHairline = darkMode ? 'rgba(148, 163, 184, 0.22)' : 'rgba(7, 22, 46, 0.15)';
  const storySurface = darkMode ? '#0E2347' : '#FBF6EE';

  // Workflow CAD plates palette (Cobalt dark | Sunlit Cream light)
  const plateBg = darkMode ? '#0E2347' : '#FFFFFF';
  const plateHover = darkMode ? 'hover:bg-[#123273]' : 'hover:bg-[#F5EFE6]';
  const plateInk = darkMode ? '#F8FAFC' : '#07162E';
  const plateMuted = darkMode ? '#BAE6FD' : '#475569';
  const plateBorder = darkMode ? 'rgba(56, 189, 248, 0.26)' : 'rgba(7, 22, 46, 0.20)';
  const plateDivider = darkMode ? 'rgba(56, 189, 248, 0.18)' : 'rgba(7, 22, 46, 0.14)';
  const plateChipBg = darkMode ? '#07162E' : '#FBF6EE';

  // Arenas & Credentials chapter tokens (Marine Navy dark | Cobalt Ice light)
  const arenaInk = darkMode ? '#F8FAFC' : '#0B2559';
  const arenaMuted = darkMode ? '#CBD5E1' : '#334155';
  const arenaHairline = darkMode ? 'rgba(148, 163, 184, 0.22)' : 'rgba(11, 37, 89, 0.16)';
  const arenaChipBg = darkMode ? 'rgba(14, 35, 71, 0.85)' : '#FFFFFF';

  // Ecosystem & Community chapter tokens (Marine Navy dark | Warm Stone light)
  const ecoInk = darkMode ? '#F8FAFC' : '#07162E';
  const ecoMuted = darkMode ? '#CBD5E1' : '#334155';
  const ecoHairline = darkMode ? 'rgba(148, 163, 184, 0.22)' : 'rgba(7, 22, 46, 0.15)';

  return (
    <div
      style={{
        backgroundColor: darkMode ? '#07162E' : '#FBF6EE',
        color: darkMode ? '#F8FAFC' : '#07162E',
      }}
      className="relative w-full overflow-x-clip"
    >
      {/* PERSISTENT ROAMING 3D ROBOT OVERLAY (Suppressed cleanly over Hero, Editorial Reel, Fleet, Lab, Contact & Finale) */}
      <RoamingRobotCanvas
        darkMode={darkMode}
        suppressedSectionIds={['hero', 'editorial-reel', 'fleet', 'lab', 'contact', 'finale']}
      />

      {/* PROPORTIONAL RIGHT-EDGE CHAPTER RAIL (xl+ desktop only — zero bottom overlap) */}
      <aside
        aria-label="Chapter progress rail"
        className="fixed right-3.5 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-end gap-2 xl:flex"
      >
        {CHAPTER_RAIL.map((item) => {
          const isActive = currentChapter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onScrollTo(item.id)}
              aria-label={`Jump to ${item.label}`}
              className="group flex items-center gap-2 py-0.5"
            >
              <span
                className={`font-mono text-[9px] font-semibold uppercase tracking-[0.14em] transition-opacity ${
                  isActive
                    ? darkMode
                      ? 'opacity-100 text-[#FF8A4C]'
                      : 'opacity-100 text-[#C2410C]'
                    : darkMode
                      ? 'opacity-0 text-[#94A3B8] group-hover:opacity-100'
                      : 'opacity-0 text-[#475569] group-hover:opacity-100'
                }`}
              >
                {item.num}
              </span>
              <span
                className={`block rounded-full transition-transform duration-150 ${
                  isActive
                    ? 'h-5 w-1.5 bg-[#F05A1A]'
                    : 'h-2 w-1 bg-[#64748B]/60 group-hover:bg-[#38BDF8]'
                }`}
              />
            </button>
          );
        })}
      </aside>

      {/* ====================================================================
       * 00. HERO — MARINE NAVY (DARK) / SUNLIT CREAM (LIGHT) 3-PLANE STAGE
       * OpposingSplitHeadline + Opposing Z-Depth Yanshee + Perimeter HUD
       * ==================================================================== */}
      <section
        ref={heroRef}
        id="hero"
        style={{ backgroundColor: heroBg, color: heroInk }}
        className="relative z-10 flex min-h-dvh flex-col justify-between overflow-x-clip pt-[calc(5rem+env(safe-area-inset-top))] pb-8 md:pt-[calc(6rem+env(safe-area-inset-top))] md:pb-10"
      >
        {/* PLANE 1 (Back, z-0): 64px CAD Grid + Vibrant Studio Glow + Giant Watermark */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
        >
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: `linear-gradient(to right, ${heroGridLine} 1px, transparent 1px), linear-gradient(to bottom, ${heroGridLine} 1px, transparent 1px)`,
              backgroundSize: '64px 64px',
            }}
          />

          {/* Rich Erovoutika Ambient Lighting (Strict Orange + Cobalt/Cyan + Warm Amber, Zero Violet) */}
          <div
            className="absolute inset-0"
            style={{
              background: darkMode
                ? 'radial-gradient(50% 56% at 76% 44%, rgba(56,189,248,0.18) 0%, transparent 66%), radial-gradient(40% 44% at 68% 66%, rgba(240,90,26,0.18) 0%, transparent 64%), radial-gradient(38% 36% at 14% 20%, rgba(29,78,216,0.22) 0%, transparent 68%)'
                : 'radial-gradient(52% 54% at 75% 44%, rgba(240,90,26,0.14) 0%, transparent 66%), radial-gradient(42% 44% at 68% 68%, rgba(29,78,216,0.11) 0%, transparent 64%), radial-gradient(42% 38% at 14% 18%, rgba(217,119,6,0.12) 0%, transparent 68%)',
            }}
          />

          {/* Giant Architectural Display Watermark */}
          <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
            <motion.span
              style={
                prefersReduced
                  ? { color: heroWatermarkColor }
                  : { x: heroWatermarkX, color: heroWatermarkColor }
              }
              className="font-display text-[clamp(6rem,17vw,15.5rem)] font-bold leading-none tracking-[-0.045em] uppercase whitespace-nowrap will-change-transform"
            >
              EROVOUTIKA · EIRA
            </motion.span>
          </div>
        </div>

        {/* PLANE 3 (Front, z-20): Foreground Floating CAD Crosshairs (xl+ gutters) */}
        <motion.div
          aria-hidden="true"
          style={prefersReduced ? undefined : { y: heroHudY }}
          className="pointer-events-none absolute inset-0 z-20 hidden select-none xl:block will-change-transform"
        >
          <div className="absolute left-6 top-28 flex items-center gap-2 opacity-85">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <line x1="8" y1="0" x2="8" y2="16" stroke="#F05A1A" strokeWidth="1.2" />
              <line x1="0" y1="8" x2="16" y2="8" stroke="#F05A1A" strokeWidth="1.2" />
              <circle cx="8" cy="8" r="2.5" stroke="#F05A1A" strokeWidth="1.2" />
            </svg>
            <span
              style={{ color: heroSubtle }}
              className="font-mono text-[10px] tracking-[0.14em] tabular-nums"
            >
              MAKATI LAB · 25+ YRS
            </span>
          </div>

          <div className="absolute right-12 top-28 flex items-center gap-2 opacity-85">
            <span
              style={{ color: heroSubtle }}
              className="font-mono text-[10px] uppercase tracking-[0.14em] tabular-nums"
            >
              YANSHEE · 17-DOF HUMANOID
            </span>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <line x1="8" y1="0" x2="8" y2="16" stroke={darkMode ? '#38BDF8' : '#1D4ED8'} strokeWidth="1.2" />
              <line x1="0" y1="8" x2="16" y2="8" stroke={darkMode ? '#38BDF8' : '#1D4ED8'} strokeWidth="1.2" />
              <circle cx="8" cy="8" r="2.5" stroke={darkMode ? '#38BDF8' : '#1D4ED8'} strokeWidth="1.2" />
            </svg>
          </div>
        </motion.div>

        {/* PLANE 2 (Mid, z-10): Kinetic Opposing Headline + Unboxed 3D Yanshee */}
        <motion.div
          style={prefersReduced ? undefined : { scale: heroSubjectScale }}
          className="relative z-10 mx-auto my-auto w-full max-w-[1280px] 2xl:max-w-[1440px] px-4 min-[375px]:px-5 py-5 sm:px-8 sm:py-6 lg:px-12 will-change-transform"
        >
          <div className="grid items-center gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-10">
            <motion.div
              style={prefersReduced ? undefined : { y: heroCopyY }}
              className="text-center lg:col-span-7 lg:text-left will-change-transform"
            >
              {/* Official Brand Credit Lockup */}
              <div
                style={{ borderBottomColor: heroHairline }}
                className="mx-auto inline-flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 border-b pb-2.5 lg:mx-0 lg:justify-start"
              >
                <img
                  src={
                    darkMode
                      ? 'https://eira.erovoutika.ph/eiraLogoWhite.png'
                      : 'https://eira.erovoutika.ph/eiralogo.png'
                  }
                  alt="EIRA — Erovoutika International Robotics Academy"
                  className="h-5 w-auto object-contain"
                />
                <span
                  style={{ backgroundColor: heroHairline }}
                  className="h-3.5 w-px"
                  aria-hidden="true"
                />
                <span
                  style={{ color: smallAccentOrange }}
                  className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] sm:text-[11px] sm:tracking-[0.15em]"
                >
                  Erovoutika International Robotics Academy · PH
                </span>
              </div>

              {/* Immediately Kinetic Opposing Multi-Line Display Headline */}
              <div className="mt-4 sm:mt-5">
                <OpposingSplitHeadline
                  as="h1"
                  startAtTop
                  theme={darkMode ? 'navy' : 'cream'}
                  travelPx={92}
                  accentColor="#F05A1A"
                  lineClassName="text-[clamp(1.85rem,4.7vw,4.3rem)] leading-[0.98] text-center lg:text-left"
                  lines={[
                    { text: 'Real robots.' },
                    { text: 'Real engineering labs.', accent: true },
                    { text: 'Certified in the Philippines.' },
                  ]}
                />
              </div>

              <p
                style={{ color: heroMuted }}
                className="mx-auto mt-4 sm:mt-5 max-w-xl text-sm leading-relaxed text-pretty sm:text-base lg:mx-0"
              >
                Build real robotics and electronics with Erovoutika Robotics &amp; Automation
                Solutions—earn CompTIA Authorized &amp; PRC CPD (ECE-2022-014) credentials across
                61 partner schools and compete in national arenas.
              </p>

              <div className="mt-6 sm:mt-7 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center lg:justify-start">
                <button
                  type="button"
                  onClick={onStartTrial}
                  className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#C2410C] px-6 text-sm font-semibold text-white transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-[#9A3412] active:translate-y-0 sm:min-h-[44px] sm:w-auto"
                >
                  <span>Start Free Trial</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onScrollTo('catalog')}
                  style={{
                    borderColor: darkMode ? 'rgba(56, 189, 248, 0.36)' : 'rgba(7, 22, 46, 0.28)',
                    color: heroInk,
                    backgroundColor: darkMode ? 'rgba(14, 35, 71, 0.65)' : 'rgba(255, 255, 255, 0.72)',
                  }}
                  className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border px-6 text-sm font-semibold transition-colors duration-150 hover:border-[#F05A1A] sm:min-h-[44px] sm:w-auto"
                >
                  <span>Explore Programs</span>
                  <ArrowRight className="h-4 w-4 text-[#F05A1A]" aria-hidden="true" />
                </button>
              </div>
            </motion.div>

            {/* Unboxed 3D Yanshee Subject Counter-Gliding in Z-Depth */}
            <motion.div
              style={prefersReduced ? undefined : { y: heroRobotY }}
              className="relative mx-auto w-full max-w-md lg:col-span-5 lg:max-w-none will-change-transform"
            >
              <div className="h-[240px] min-[375px]:h-[290px] w-full sm:h-[380px] lg:h-[460px]">
                <YansheeRobot3D darkMode={darkMode} />
              </div>
            </motion.div>
          </div>
        </motion.div>

        {/* AURORA PERIMETER HUD: Hairline 3-Col Verified Metrics Strip + Scroll Cue */}
        <div className="relative z-10 mx-auto w-full max-w-[1280px] 2xl:max-w-[1440px] px-4 min-[375px]:px-5 pt-4 sm:px-8 lg:px-12">
          <div
            style={{ borderTopColor: heroHairline }}
            className="grid grid-cols-3 border-t pt-4 sm:pt-5"
          >
            {HERO_METRICS.map((m, idx) => (
              <div
                key={m.label}
                style={{ borderLeftColor: idx > 0 ? heroHairline : undefined }}
                className={`min-w-0 ${idx > 0 ? 'border-l pl-2 min-[375px]:pl-3 sm:pl-6' : 'pr-2 min-[375px]:pr-3 sm:pr-6'}`}
              >
                <p
                  style={{ color: idx === 0 ? smallAccentOrange : heroInk }}
                  className="font-display text-[clamp(1rem,4.5vw,1.875rem)] font-semibold tracking-tight tabular-nums"
                >
                  {m.value}
                </p>
                <p
                  style={{ color: heroSubtle }}
                  className="mt-0.5 font-mono text-[8.5px] min-[375px]:text-[10px] uppercase tracking-[0.06em] sm:text-[11px] sm:tracking-[0.11em]"
                >
                  {m.label}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onScrollTo('story')}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 font-mono text-[10.5px] sm:text-[11px] uppercase tracking-[0.14em] sm:tracking-[0.16em] transition-opacity duration-150 hover:opacity-80"
            >
              <ArrowDown className="h-3.5 w-3.5 shrink-0 text-[#F05A1A]" aria-hidden="true" />
              <span style={{ color: heroSubtle }}>Scroll to launch 3D brochure</span>
            </button>
            <span
              style={{ color: darkMode ? '#38BDF8' : '#1D4ED8' }}
              className="hidden font-mono text-[10px] font-semibold uppercase tracking-[0.14em] sm:inline"
            >
              61 PARTNER SCHOOLS · COMPTIA AUTHORIZED · PRC CPD ECE-2022-014
            </span>
          </div>
        </div>
      </section>

      {/* ====================================================================
       * 00B. KINETIC ORANGE + NAVY VELOCITY CREDIT RIBBON (INSTANT MOVEMENT)
       * Celebrates verified Philippine robotics credentials right off the fold
       * ==================================================================== */}
      <VelocityCreditMarquee
        id="credits-ribbon"
        theme="ember"
        darkMode={darkMode}
        tilted
      />

      {/* ====================================================================
       * 01. MISSION STATEMENT — CURTAIN SHUTTER REVEAL + OPPOSING HEADLINE
       * Twin opposing architectural shutters + expanding clip-path aperture
       * ==================================================================== */}
      <CurtainShutterReveal
        id="story"
        chapterIndex="01"
        chapterLabel="WHY EROVOUTIKA MATTERS · OUR MISSION"
        variant="hybrid"
        theme={darkMode ? 'dark' : 'light'}
        shutterTheme={darkMode ? 'cobalt' : 'navy'}
        darkMode={darkMode}
        accentColor="#F05A1A"
      >
        <div className="mx-auto w-full max-w-[1280px] 2xl:max-w-[1440px] px-4 min-[375px]:px-5 py-16 sm:px-8 sm:py-20 md:py-28 lg:px-12">
          <div
            style={{ borderBottomColor: storyHairline }}
            className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b pb-4"
          >
            <div className="flex items-center gap-3 font-mono text-[10.5px] sm:text-[11px] uppercase tracking-[0.14em] sm:tracking-[0.16em]">
              <span style={{ color: smallAccentOrange }} className="font-semibold tabular-nums">01</span>
              <span style={{ backgroundColor: storyHairline }} className="h-3.5 w-px" aria-hidden="true" />
              <span style={{ color: storyMuted }}>WHY EROVOUTIKA MATTERS · MAKATI, PH</span>
            </div>
            <span
              style={{ color: darkMode ? '#38BDF8' : '#1D4ED8' }}
              className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] tabular-nums"
            >
              56,000+ LEARNERS · 170+ INSTRUCTORS · 25+ YRS · 61 SCHOOLS
            </span>
          </div>

          <OpposingSplitHeadline
            as="h2"
            theme={darkMode ? 'dark' : 'light'}
            travelPx={104}
            accentColor="#F05A1A"
            lineClassName="text-[clamp(1.75rem,5vw,4.35rem)]"
            lines={[
              { text: '25+ years building' },
              { text: 'Philippine robotics.', accent: true },
            ]}
          />

          <div className="mt-12 grid items-center gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-7">
              <ScrollScrubHeadline
                text="Erovoutika opens real robotics labs to Filipino learners—turning classrooms into working engineering benches and autonomous national arenas."
                as="h3"
                accentWords={['Erovoutika', 'Filipino', 'arenas.']}
                accentColor={darkMode ? '#FF8A4C' : '#C2410C'}
                className="text-[clamp(1.5rem,2.6vw,2.35rem)] font-semibold"
              />
              <p
                style={{ color: storyMuted }}
                className="mt-5 max-w-xl text-sm leading-relaxed text-pretty sm:text-base"
              >
                Founded by practicing engineers in Makati City, Erovoutika Robotics &amp;
                Automation Solutions bridges classroom theory with real microcontrollers,
                industrial sensors, and competition-grade hardware across Luzon, Visayas, and
                Mindanao.
              </p>

              <dl className="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {MISSION_HIGHLIGHTS.map((item) => (
                  <div
                    key={item.label}
                    style={{
                      backgroundColor: storySurface,
                      borderRightColor: storyHairline,
                      borderBottomColor: storyHairline,
                      borderLeftColor: storyHairline,
                      borderTopColor: item.accent,
                    }}
                    className="border border-t-[3px] p-4"
                  >
                    <dt
                      style={{ color: storyInk }}
                      className="font-display text-lg font-semibold tracking-tight tabular-nums"
                    >
                      {item.label}
                    </dt>
                    <dd
                      style={{ color: storyMuted }}
                      className="mt-1.5 text-xs leading-relaxed text-pretty"
                    >
                      {item.detail}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Unboxed Full-Bleed Erovoutika Hardware Photography (Zero Captions Under Images) */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
              <div className="aspect-[16/10] w-full overflow-hidden rounded-sm">
                <SafeImage
                  src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                  alt="Erovoutika robotics hardware lab and exhibition bench"
                  className="h-full w-full object-cover object-center transition-transform duration-500 hover:scale-[1.03]"
                />
              </div>
              <div className="aspect-[16/10] w-full overflow-hidden rounded-sm">
                <SafeImage
                  src="https://eira.erovoutika.ph/hero/robotics-humanoid.jpg"
                  alt="Autonomous humanoid robotics systems at Erovoutika"
                  className="h-full w-full object-cover object-center transition-transform duration-500 hover:scale-[1.03]"
                />
              </div>
            </div>
          </div>
        </div>
      </CurtainShutterReveal>

      {/* ====================================================================
       * 02. FOUR PILLARS — ASYMMETRIC MULTI-SPEED MAGAZINE BROCHURE SPREAD
       * Robotics Cobalt (#0B2559) dark | Cobalt Ice (#EFF6FF) light
       * ==================================================================== */}
      <MagazineBrochureSpread
        id="pillars"
        theme={darkMode ? 'cobalt' : 'cobalt-light'}
        darkMode={darkMode}
        wide
        eyebrow="02 · WHAT YOU BUILD · WHO CERTIFIES YOU · WHERE YOU COMPETE"
        heading="Four pillars powering Philippine robotics"
        subheading="Hardware-first laboratories, national competition arenas, CompTIA & PRC accreditations, and a nationwide 61-school engineering network."
        cards={pillarCards}
      />

      {/* ====================================================================
       * 02A. CINEMATIC LENS SPOTLIGHT — VIEWER EMPHASIS: WHAT YOU BUILD
       * Bilateral foreground parallax optical ring + viewfinder pull-badges
       * ==================================================================== */}
      <CinematicLensSpotlight
        id="spotlight-build"
        theme={darkMode ? 'navy' : 'cream'}
        darkMode={darkMode}
        reelCode="REEL 01 // BUILD"
        eyebrow="WHAT YOU BUILD · REAL ROBOTICS HARDWARE"
        headline="SIX LIVE 3D ROBOTS."
        accentLine="ONE REAL WORKBENCH."
        subline="From high-speed IR line followers and heavy sumo wedges to 6-DOF industrial kinematics — EIRA learners build, wire, and test working hardware."
        watermark="WHAT YOU BUILD"
        leftBadge={{
          code: 'LEFT // HARDWARE',
          label: 'WHAT YOU BUILD',
          value: '6 LIVE 3D PLATFORMS',
        }}
        rightBadge={{
          code: 'RIGHT // HERITAGE',
          label: 'MAKATI ENGINEERING',
          value: '25+ YRS · PH',
        }}
        stats={[
          { label: 'LEARNERS NATIONWIDE', value: '56,000+ LEARNERS', accent: '#F05A1A' },
          { label: 'LIVE HARDWARE FLEET', value: '6 3D ROBOT PLATFORMS', accent: '#38BDF8' },
          { label: 'PRACTICING MENTORS', value: '170+ INSTRUCTORS', accent: '#0D9488' },
        ]}
        ctaLabel="Inspect 3D Fleet"
        onCtaClick={() => onScrollTo('fleet')}
      />

      {/* ====================================================================
       * 02B. HORIZONTAL EDITORIAL BROCHURE REEL (PINNED 260vh SWEEP ON DESKTOP)
       * Marine Navy (#07162E) dark | Sunlit Warm Cream (#FBF6EE) light
       * ==================================================================== */}
      <HorizontalEditorialReel
        id="editorial-reel"
        theme={darkMode ? 'navy' : 'cream'}
        darkMode={darkMode}
        wide
        eyebrow="02B · EROVOUTIKA MAGAZINE ARCHIVE · 01 — 06"
        heading="Inside Philippine robotics, arenas, and accredited labs"
        subheading="Scroll down to sweep across six verified chapters of Erovoutika engineering—from Makati build benches to national arenas."
      />

      {/* ====================================================================
       * 03. ROBOTS & LABS / WORKS — BILATERAL MOUSE-IK TWIN ROBOTIC ARMS
       * Arena Emerald (#042F2E) dark | Emerald Mint (#ECFDF5) light
       * RoamingRobotCanvas automatically fades to 0 over #fleet!
       * ==================================================================== */}
      <RoboticArmGrabReveal
        id="fleet"
        theme={darkMode ? 'emerald' : 'emerald-light'}
        armLabel="EIRA-6DOF · GRAB"
        leftArmLabel="OPT-4DOF · SCAN"
        interactiveIK
        showLeftArm
        pinned
        className={
          darkMode
            ? 'bg-[#042F2E] py-12 text-[#ECFDF5] lg:py-10'
            : 'bg-[#ECFDF5] py-12 text-[#042F2E] lg:py-10'
        }
      >
        <div
          style={darkMode ? EMERALD_DARK_SC_VARS : LIGHT_EMERALD_SC_VARS}
          className="mx-auto w-full max-w-[1280px] 2xl:max-w-[1440px] px-4 min-[375px]:px-5 sm:px-8 lg:px-12"
        >
          {/* Single concise headline with generous top-right clearance for the mouse-tracking 6-DOF arm */}
          <div
            style={{
              borderBottomColor: darkMode ? 'rgba(45, 212, 191, 0.24)' : 'rgba(4, 47, 46, 0.16)',
            }}
            className="mb-6 max-w-xl border-b pb-5 lg:max-w-[54%]"
          >
            <div className="flex items-center gap-3 font-mono text-[10.5px] sm:text-[11px] uppercase tracking-[0.14em] sm:tracking-[0.16em]">
              <span style={{ color: smallAccentOrange }} className="font-semibold tabular-nums">03</span>
              <span
                style={{
                  backgroundColor: darkMode ? 'rgba(45, 212, 191, 0.28)' : 'rgba(4, 47, 46, 0.20)',
                }}
                className="h-3.5 w-px"
                aria-hidden="true"
              />
              <span style={{ color: darkMode ? '#99F6E4' : '#115E59' }}>
                WHAT YOU BUILD · 3D HARDWARE FLEET
              </span>
            </div>
            <ScrollScrubHeadline
              text="Meet the robots you'll build and compete with"
              as="h2"
              accentWords={['robots', 'compete']}
              accentColor="orange"
              className="mt-3 text-[clamp(1.65rem,3.4vw,2.9rem)] font-semibold"
            />
          </div>

          {/* Hide RobotFleet3D's redundant internal header so only ONE crisp heading exists */}
          <div className="[&>div]:max-w-none [&>div>div:first-child]:hidden [&>div>div:nth-child(2)]:mt-0">
            <Suspense fallback={<div className="mx-auto h-[420px] max-w-6xl" />}>
              <RobotFleet3D darkMode={darkMode} />
            </Suspense>
          </div>
        </div>
      </RoboticArmGrabReveal>

      {/* ====================================================================
       * 04. 5-TASK ROBOTIC ARM LAB
       * Intentionally NO transform/contain ancestor so mobile Fullscreen
       * fixed inset-0 fills 100dvh cleanly. Suppressed in RoamingRobotCanvas.
       * ==================================================================== */}
      <section
        id="lab"
        style={{
          ...(darkMode
            ? {
                ...NAVY_DARK_SC_VARS,
                '--sc-accent': '#FF8A4C',
                '--sc-accent-hover': '#F05A1A',
                '--sc-accent-ink': '#05070B',
              }
            : LIGHT_CREAM_SC_VARS),
          backgroundColor: darkMode ? '#05070B' : '#F5EFE6',
          color: darkMode ? '#F8FAFC' : '#07162E',
          borderTopColor: darkMode ? 'rgba(148, 163, 184, 0.16)' : 'rgba(7, 22, 46, 0.14)',
        }}
        className="relative border-t px-4 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto max-w-[1280px] 2xl:max-w-[1440px]">
          <div
            style={{
              borderBottomColor: darkMode ? 'rgba(148, 163, 184, 0.18)' : 'rgba(7, 22, 46, 0.15)',
            }}
            className="mb-8 flex items-center justify-between border-b pb-4"
          >
            <div className="flex items-center gap-3 font-mono text-[10.5px] sm:text-[11px] uppercase tracking-[0.14em] sm:tracking-[0.16em]">
              <span style={{ color: smallAccentOrange }} className="font-semibold tabular-nums">04</span>
              <span
                style={{
                  backgroundColor: darkMode ? 'rgba(148, 163, 184, 0.25)' : 'rgba(7, 22, 46, 0.18)',
                }}
                className="h-3.5 w-px"
                aria-hidden="true"
              />
              <span style={{ color: darkMode ? '#94A3B8' : '#475569' }}>
                WHAT YOU BUILD · INTERACTIVE 6-DOF ROBOTIC ARM LAB
              </span>
            </div>
            <span
              style={{ color: darkMode ? '#38BDF8' : '#1D4ED8' }}
              className="hidden font-mono text-[10px] font-semibold uppercase tracking-[0.14em] sm:inline"
            >
              LIVE KINEMATICS
            </span>
          </div>

          <RoboticArmHero
            embedded
            onStartTrial={onStartTrial}
            onExploreTracks={() => onScrollTo('catalog')}
          />
        </div>
      </section>

      {/* ====================================================================
       * 05. HOW IT WORKS — SHARP TILE.PT CAD ENGINEERING PLATES
       * Robotics Cobalt (#0B2559) dark | Sunlit Cream (#FBF6EE) light
       * ==================================================================== */}
      <ParallaxDepthStage
        id="how-it-works"
        watermark="WORKFLOW"
        chapterNum="05"
        chapterLabel="START FREE TRIAL · 4-STEP ENROLLMENT PIPELINE"
        folioLabel="EIRA // START FREE TRIAL · MAKATI, PH"
        foregroundLayers
        theme={darkMode ? 'cobalt' : 'cream'}
        curvedMask
        floatingTokens={[
          { label: 'ONBOARDING', value: '4 STAGES', side: 'left' },
          { label: 'PAYMENTS', value: 'GCASH · MAYA', side: 'right' },
        ]}
      >
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <ScrollScrubHeadline
              text="Start your robotics journey in four direct steps"
              as="h2"
              accentWords={['robotics', 'four', 'direct']}
              accentColor="orange"
              className="text-[clamp(1.85rem,3.8vw,3.2rem)] font-semibold"
            />
            <p
              style={{ color: plateMuted }}
              className="mt-4 max-w-xl text-sm leading-relaxed text-pretty sm:text-base"
            >
              Create your free account, open your learner hub, settle via GCash or Maya when
              enrolling, and begin your first hands-on robotics module.
            </p>
          </div>
          <div
            style={{ color: plateMuted }}
            className="shrink-0 font-mono text-[11px] uppercase tracking-[0.14em]"
          >
            SPEC SHEET · ONBOARDING PIPELINE
          </div>
        </div>

        {/* Crisp Flat 4-Column Architectural CAD Plate Ledger (Zero Shadows, Zero Rounded SaaS Bloat) */}
        <div
          style={{
            borderColor: plateBorder,
            backgroundColor: plateBg,
          }}
          className="mt-10 grid grid-cols-1 border md:grid-cols-2 lg:grid-cols-4"
        >
          {WORKFLOW_PLATES.map((plate, idx) => {
            const Icon = plate.icon;
            const plateTextAccent = textAccents[idx % textAccents.length];
            return (
              <article
                key={plate.step}
                style={{
                  borderRightColor: plateDivider,
                  borderBottomColor: plateDivider,
                  borderLeftColor: plateDivider,
                  borderTopColor: plate.accent,
                }}
                className={`flex flex-col justify-between border-b border-t-[3px] p-6 transition-colors duration-150 md:border-r lg:border-b-0 last:border-b-0 lg:last:border-r-0 ${plateHover}`}
              >
                <div>
                  {/* CAD Plate Header Strip */}
                  <div
                    style={{ borderColor: plateDivider }}
                    className="flex items-center justify-between border-b pb-3 font-mono text-[10px] uppercase tracking-[0.12em]"
                  >
                    <span style={{ color: plateMuted }}>{plate.code}</span>
                    <span
                      style={{ color: plateTextAccent }}
                      className="font-semibold tabular-nums"
                    >
                      {plate.step} / 04
                    </span>
                  </div>

                  {/* Step Numeral & Icon */}
                  <div className="mt-5 flex items-center justify-between">
                    <span
                      style={{ color: plateInk }}
                      className="font-display text-4xl font-semibold leading-none tracking-[-0.04em] tabular-nums"
                    >
                      {plate.step}
                    </span>
                    <span
                      style={{
                        borderColor: plateDivider,
                        backgroundColor: plateChipBg,
                        color: plateTextAccent,
                      }}
                      className="inline-flex h-9 w-9 items-center justify-center border"
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  </div>

                  <h3
                    style={{ color: plateInk }}
                    className="mt-5 font-display text-xl font-semibold tracking-[-0.02em]"
                  >
                    {plate.title}
                  </h3>
                  <p
                    style={{ color: plateMuted }}
                    className="mt-1.5 text-sm leading-relaxed text-pretty"
                  >
                    {plate.subtitle}
                  </p>
                </div>

                {/* Crisp Flat Spec Readout per Stage */}
                <div
                  style={{ borderColor: plateDivider }}
                  className="mt-6 border-t pt-4"
                >
                  {idx === 0 && (
                    <div className="space-y-2 font-mono text-[11px]">
                      <div
                        style={{ borderColor: plateDivider }}
                        className="grid grid-cols-2 border"
                      >
                        <span className="bg-[#C2410C] py-1 text-center font-semibold text-white">
                          STUDENT
                        </span>
                        <span
                          style={{ backgroundColor: plateChipBg, color: plateMuted }}
                          className="py-1 text-center"
                        >
                          INSTRUCTOR
                        </span>
                      </div>
                      <div
                        style={{
                          borderColor: plateDivider,
                          backgroundColor: plateChipBg,
                          color: plateInk,
                        }}
                        className="flex items-center justify-between border px-2.5 py-1.5"
                      >
                        <span>juan@eira.ph</span>
                        <span
                          style={{ color: smallAccentTeal }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold"
                        >
                          <Check className="h-3 w-3" aria-hidden="true" /> FREE TRIAL
                        </span>
                      </div>
                    </div>
                  )}

                  {idx === 1 && (
                    <div className="space-y-2 font-mono text-[11px]">
                      <div
                        style={{ color: plateInk }}
                        className="flex items-center justify-between"
                      >
                        <span>2 ENROLLED</span>
                        <span
                          style={{ color: smallAccentOrange }}
                          className="font-semibold tabular-nums"
                        >
                          84%
                        </span>
                      </div>
                      <div
                        style={{ backgroundColor: plateDivider }}
                        className="h-1.5 w-full"
                      >
                        <div className="h-full w-[84%] bg-[#F05A1A]" />
                      </div>
                      <div
                        style={{ color: plateMuted }}
                        className="text-[10px] uppercase tracking-[0.1em]"
                      >
                        NEXT · AI ROBOTICS LAB
                      </div>
                    </div>
                  )}

                  {idx === 2 && (
                    <div className="space-y-2 font-mono text-[10px]">
                      <div className="flex flex-wrap gap-1.5">
                        <span className="bg-[#1D4ED8] px-2.5 py-1 font-semibold text-white">
                          GCASH
                        </span>
                        <span className="bg-[#0F766E] px-2.5 py-1 font-semibold text-white">
                          MAYA
                        </span>
                        <span
                          style={{ borderColor: plateDivider, color: plateInk }}
                          className="border px-2.5 py-1 font-semibold"
                        >
                          BANK
                        </span>
                      </div>
                      <div
                        style={{ color: smallAccentTeal }}
                        className="flex items-center gap-1.5 font-semibold"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>INSTANT LMS ACTIVATION</span>
                      </div>
                    </div>
                  )}

                  {idx === 3 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em]">
                        <span
                          style={{ color: plateInk }}
                          className="inline-flex items-center gap-1 font-semibold"
                        >
                          <Check className="h-3.5 w-3.5 text-[#F05A1A]" aria-hidden="true" />
                          QR-VERIFIED CERT
                        </span>
                        <QrCode className="h-4 w-4 text-[#F05A1A]" aria-hidden="true" />
                      </div>
                      <button
                        type="button"
                        onClick={onStartTrial}
                        className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 bg-[#C2410C] px-4 text-xs font-semibold uppercase tracking-[0.1em] text-white transition-colors duration-150 hover:bg-[#9A3412]"
                      >
                        <span>Start Free Trial</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </ParallaxDepthStage>

      {/* ====================================================================
       * 06. NATIONAL ARENAS & VERIFIED CREDENTIALS — CURTAIN SHUTTER REVEAL
       * Marine Navy (#07162E) dark | Cobalt Ice (#EFF6FF) light
       * ==================================================================== */}
      <CurtainShutterReveal
        id="arenas"
        chapterIndex="06"
        chapterLabel="WHERE YOU COMPETE · WHO CERTIFIES YOU"
        variant="hybrid"
        theme={darkMode ? 'navy' : 'cobalt-light'}
        shutterTheme={darkMode ? 'ember' : 'navy'}
        darkMode={darkMode}
        accentColor="#F05A1A"
      >
        <div className="mx-auto w-full max-w-[1280px] 2xl:max-w-[1440px] px-4 min-[375px]:px-5 py-16 sm:px-8 sm:py-20 md:py-28 lg:px-12">
          <div
            style={{ borderBottomColor: arenaHairline }}
            className="mb-10 flex items-center justify-between gap-3 border-b pb-4"
          >
            <div className="flex items-center gap-3 font-mono text-[10.5px] sm:text-[11px] uppercase tracking-[0.14em] sm:tracking-[0.16em]">
              <span style={{ color: smallAccentOrange }} className="font-semibold tabular-nums">06</span>
              <span style={{ backgroundColor: arenaHairline }} className="h-3.5 w-px" aria-hidden="true" />
              <span style={{ color: arenaMuted }}>WHERE YOU COMPETE · WHO CERTIFIES YOU</span>
            </div>
            <span
              style={{ color: darkMode ? '#38BDF8' : '#1D4ED8' }}
              className="hidden font-mono text-[10px] font-semibold uppercase tracking-[0.14em] sm:inline"
            >
              ROBOLUTIONS · ERAMPS · CRABS
            </span>
          </div>

          <OpposingSplitHeadline
            as="h2"
            theme={darkMode ? 'navy' : 'cobalt-light'}
            travelPx={96}
            accentColor="#F05A1A"
            lineClassName="text-[clamp(1.75rem,4.4vw,3.75rem)]"
            lines={[
              { text: 'Compete at Robolutions,' },
              { text: 'eROBOLUTION & CRABS.', accent: true },
            ]}
          />

          <div className="mt-12 grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p
                style={{ color: arenaMuted }}
                className="text-sm leading-relaxed text-pretty sm:text-base"
              >
                Put your autonomous robots to the test on live competition mats alongside student
                teams, mentors, and schools from Luzon, Visayas, and Mindanao.
              </p>
              <div className="mt-6 flex flex-wrap gap-2 font-mono text-xs font-semibold">
                <span
                  style={{
                    borderTopColor: '#F05A1A',
                    borderRightColor: '#F05A1A',
                    borderBottomColor: '#F05A1A',
                    borderLeftColor: '#F05A1A',
                    backgroundColor: arenaChipBg,
                    color: arenaInk,
                  }}
                  className="border-l-2 border px-3 py-1.5"
                >
                  Autonomous Sumo
                </span>
                <span
                  style={{
                    borderTopColor: darkMode ? '#38BDF8' : '#2563EB',
                    borderRightColor: darkMode ? '#38BDF8' : '#2563EB',
                    borderBottomColor: darkMode ? '#38BDF8' : '#2563EB',
                    borderLeftColor: darkMode ? '#38BDF8' : '#2563EB',
                    backgroundColor: arenaChipBg,
                    color: arenaInk,
                  }}
                  className="border-l-2 border px-3 py-1.5"
                >
                  Robot Soccer
                </span>
                <span
                  style={{
                    borderTopColor: '#0D9488',
                    borderRightColor: '#0D9488',
                    borderBottomColor: '#0D9488',
                    borderLeftColor: '#0D9488',
                    backgroundColor: arenaChipBg,
                    color: arenaInk,
                  }}
                  className="border-l-2 border px-3 py-1.5"
                >
                  Line Tracing
                </span>
              </div>
            </div>

            {/* Unboxed Real Competition Photography (Zero Captions Under Images) */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:col-span-7">
              <div className="aspect-[4/3] overflow-hidden rounded-sm">
                <SafeImage
                  src="https://eira.erovoutika.ph/hero/sumo-arena.jpg"
                  alt="EIRA autonomous sumo arena"
                  className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                />
              </div>
              <div className="aspect-[4/3] overflow-hidden rounded-sm">
                <SafeImage
                  src="https://eira.erovoutika.ph/hero/competition-track.jpg"
                  alt="EIRA competition track"
                  className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                />
              </div>
            </div>
          </div>

          {/* Verified Credentials Architectural 3-Column Ledger */}
          <div
            id="credentials"
            style={{ borderColor: arenaHairline }}
            className="mt-20 border-t pt-14"
          >
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-2xl">
                <p
                  style={{ color: smallAccentOrange }}
                  className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.16em]"
                >
                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Verified Philippine credentials</span>
                </p>
                <h2
                  style={{ color: arenaInk }}
                  className="mt-2 font-display text-2xl font-semibold tracking-[-0.025em] sm:text-4xl"
                >
                  Industry-recognized accreditations you can trust
                </h2>
              </div>
              <span
                style={{ color: darkMode ? '#38BDF8' : '#1D4ED8' }}
                className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] tabular-nums"
              >
                PRC CPD ECE-2022-014
              </span>
            </div>

            <div
              style={{ borderColor: arenaHairline }}
              className="mt-10 grid divide-y border-y lg:grid-cols-3 lg:divide-x lg:divide-y-0"
            >
              {ACCREDITATIONS.slice(0, 3).map((acc, idx) => {
                const badgeAccent = textAccents[idx % textAccents.length];
                return (
                  <div
                    key={acc.id}
                    style={{ borderColor: arenaHairline }}
                    className="flex flex-col justify-between py-6 lg:px-7 lg:first:pl-0 lg:last:pr-0"
                  >
                    <div>
                      <div
                        style={{ color: badgeAccent }}
                        className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.1em]"
                      >
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{acc.issuer}</span>
                      </div>
                      <h3
                        style={{ color: arenaInk }}
                        className="mt-3 font-display text-xl font-semibold"
                      >
                        {acc.title}
                      </h3>
                      <p
                        style={{ color: arenaMuted }}
                        className="mt-2 text-sm leading-relaxed text-pretty"
                      >
                        {acc.detail}
                      </p>
                    </div>
                    {acc.code && (
                      <p
                        style={{
                          borderColor: arenaHairline,
                          color: darkMode ? '#38BDF8' : '#1D4ED8',
                        }}
                        className="mt-6 border-t pt-3 font-mono text-xs font-semibold tabular-nums"
                      >
                        {acc.code}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </CurtainShutterReveal>

      {/* ====================================================================
       * 06B. CINEMATIC LENS SPOTLIGHT — WHO CERTIFIES YOU · START FREE TRIAL
       * Opposing bilateral cinema badges + verified CompTIA & PRC CPD proof
       * ==================================================================== */}
      <CinematicLensSpotlight
        id="spotlight-certify"
        theme={darkMode ? 'cobalt' : 'cream'}
        darkMode={darkMode}
        reelCode="REEL 02 // CREDENTIALS"
        eyebrow="WHO CERTIFIES YOU · WHERE YOU COMPETE"
        headline="COMPTIA AUTHORIZED."
        accentLine="PRC CPD ACCREDITED."
        subline="Earn employer-verifiable microcredentials backed by 61 Philippine partner schools and PRC Accredited CPD Provider ECE-2022-014 — start your first track free."
        watermark="CERTIFIED"
        leftBadge={{
          code: 'LEFT // ARENAS',
          label: 'WHERE YOU COMPETE',
          value: 'ROBOLUTIONS · CRABS',
        }}
        rightBadge={{
          code: 'RIGHT // CREDITS',
          label: 'WHO CERTIFIES YOU',
          value: 'PRC CPD ECE-2022-014',
        }}
        stats={[
          { label: 'ACADEMIC NETWORK', value: '61 PARTNER SCHOOLS', accent: '#F05A1A' },
          { label: 'GLOBAL IT PARTNER', value: 'COMPTIA AUTHORIZED', accent: '#38BDF8' },
          { label: 'LICENSED CPD PROVIDER', value: 'PRC CPD ECE-2022-014', accent: '#0D9488' },
        ]}
        ctaLabel="Start Free Trial"
        onCtaClick={onStartTrial}
      />

      {/* ====================================================================
       * 07. PROGRAMS & CERTIFICATIONS CATALOG — 3-PLANE PARALLAX STAGE
       * Deep Arena Emerald (#042F2E) dark | Gallery White (#FFFFFF) light
       * ==================================================================== */}
      <ParallaxDepthStage
        id="catalog"
        watermark="PROGRAMS"
        chapterNum="07"
        chapterLabel="CERTIFICATIONS, TRAINING & COMPETITIONS"
        folioLabel="EIRA // ACCREDITED TRACKS · 2026"
        foregroundLayers
        theme={darkMode ? 'emerald' : 'light'}
        curvedMask
        floatingTokens={[
          { label: 'PATHWAYS', value: '04 TRACKS', side: 'left' },
          { label: 'ARENAS', value: '20+ EVENTS', side: 'right' },
        ]}
      >
        <div
          data-catalog-theme={darkMode ? 'dark' : 'light'}
          style={darkMode ? EMERALD_DARK_SC_VARS : LIGHT_GALLERY_SC_VARS}
          className="-mx-4 min-[375px]:-mx-5 sm:-mx-8 lg:-mx-12"
        >
          <style>{`
            [data-catalog-theme="light"] [class*="text-[#3fa876]"] { color: #047857 !important; }
            [data-catalog-theme="dark"] [class*="text-[#3fa876]"] { color: #34D399 !important; }
            [data-catalog-theme="dark"] [class*="text-[var(--sc-accent)]"] { color: #FF8A4C !important; }
          `}</style>
          <RotundaTracks
            activeTab={activeTab}
            onTabChange={onTabChange}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
            onSelectProgram={onSelectProgram}
            enrolledIds={enrolledIds}
          />
        </div>
      </ParallaxDepthStage>

      {/* ====================================================================
       * 08. ECOSYSTEM & COMMUNITY VOICES / FAQ — ZOOM SLIDE TRANSITION
       * Marine Navy (#07162E) dark | Warm Stone (#F5EFE6) light
       * ==================================================================== */}
      <ZoomSlideTransition
        id="ecosystem"
        theme={darkMode ? 'navy' : 'stone'}
        className="py-4 md:py-6"
      >
        <div className="mx-auto w-full max-w-[1280px] 2xl:max-w-[1440px] px-4 min-[375px]:px-5 py-16 sm:px-8 sm:py-20 md:py-28 lg:px-12">
          <div
            style={{ borderColor: ecoHairline }}
            className="mb-10 flex items-center justify-between border-b pb-4"
          >
            <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.16em]">
              <span style={{ color: smallAccentOrange }} className="font-semibold tabular-nums">08</span>
              <span style={{ backgroundColor: ecoHairline }} className="h-3.5 w-px" aria-hidden="true" />
              <span style={{ color: ecoMuted }}>CONNECTED ECOSYSTEM &amp; COMMUNITY</span>
            </div>
            <span
              style={{ color: darkMode ? '#38BDF8' : '#1D4ED8' }}
              className="hidden font-mono text-[10px] font-semibold uppercase tracking-[0.14em] sm:inline"
            >
              CTC · EROVOUTIKA · ROBOLUTIONS · ERAMPS
            </span>
          </div>

          <ScrollScrubHeadline
            text="One unified robotics & ICT ecosystem"
            as="h2"
            accentWords={['unified', 'ecosystem']}
            accentColor="orange"
            className="max-w-3xl text-[clamp(1.85rem,3.8vw,3.2rem)] font-semibold"
          />

          <div className="mt-10 grid grid-cols-1 gap-x-12 gap-y-8 sm:grid-cols-2">
            {ECOSYSTEM_NODES.map((node, idx) => {
              const barColor = textAccents[idx % textAccents.length];
              return (
                <div
                  key={node.id}
                  style={{ borderLeftColor: barColor }}
                  className="group flex h-full flex-col border-l-[3px] pl-5"
                >
                  <span
                    style={{ color: barColor }}
                    className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]"
                  >
                    {node.subtitle}
                  </span>
                  <h3
                    style={{ color: ecoInk }}
                    className="mt-1.5 font-display text-xl font-semibold"
                  >
                    {node.name}
                  </h3>
                  <p
                    style={{ color: ecoMuted }}
                    className="mt-2 text-sm leading-relaxed text-pretty"
                  >
                    {node.description}
                  </p>
                  {node.url ? (
                    <a
                      href={node.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: smallAccentOrange }}
                      className="mt-auto inline-flex min-h-[44px] items-center gap-1 pt-3 text-xs font-semibold hover:underline"
                    >
                      <span>{node.ctaLabel}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (node.targetTab) onTabChange(node.targetTab);
                        onScrollTo('catalog');
                      }}
                      style={{ color: smallAccentOrange }}
                      className="mt-auto inline-flex min-h-[44px] cursor-pointer items-center gap-1 pt-3 text-xs font-semibold hover:underline"
                    >
                      <span>{node.ctaLabel}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Community Voices & Hairline FAQ Accordion */}
          <div
            id="community"
            style={{ borderColor: ecoHairline }}
            className="mt-20 grid gap-12 border-t pt-14 lg:grid-cols-12"
          >
            <div className="lg:col-span-5">
              <p
                style={{ color: smallAccentOrange }}
                className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em]"
              >
                Community voices
              </p>
              <h2
                style={{ color: ecoInk }}
                className="mt-2 font-display text-2xl font-semibold tracking-[-0.025em] sm:text-3xl"
              >
                Hear from Filipino learners &amp; coaches
              </h2>
              <div className="mt-6 space-y-6">
                {TESTIMONIALS.slice(0, 2).map((t) => (
                  <blockquote key={t.id} className="border-l-2 border-[#F05A1A] pl-5">
                    <p
                      style={{ color: ecoInk }}
                      className="text-[15px] leading-relaxed text-pretty"
                    >
                      “{t.quote}”
                    </p>
                    <footer style={{ color: ecoMuted }} className="mt-2.5 text-xs">
                      <span style={{ color: smallAccentOrange }} className="font-semibold">
                        {t.author}
                      </span>{' '}
                      · {t.role}, {t.institution}
                    </footer>
                  </blockquote>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <p
                style={{ color: smallAccentOrange }}
                className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em]"
              >
                Frequently asked questions
              </p>
              <div
                style={{ borderColor: ecoHairline }}
                className="mt-4 divide-y border-y"
              >
                {FAQ_ITEMS.slice(0, 5).map((item) => {
                  const open = openFaqId === item.id;
                  return (
                    <div key={item.id} style={{ borderColor: ecoHairline }}>
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpenFaqId(open ? null : item.id)}
                        style={{ color: ecoInk }}
                        className="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-4 py-3.5 text-left text-sm font-semibold transition-colors duration-150 hover:text-[#F05A1A]"
                      >
                        <span>{item.question}</span>
                        <ChevronDown
                          aria-hidden="true"
                          className={`h-4 w-4 shrink-0 text-[#F05A1A] transition-transform duration-150 ${
                            open ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {open && (
                        <p
                          style={{ color: ecoMuted }}
                          className="pb-4 text-sm leading-relaxed text-pretty"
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
      </ZoomSlideTransition>

      {/* ====================================================================
       * 08B. SECOND KINETIC CREDIT INTERLUDE (BEFORE 61-PARTNER NETWORK)
       * ==================================================================== */}
      <VelocityCreditMarquee
        id="credits-ribbon-2"
        theme={darkMode ? 'navy' : 'ember'}
        darkMode={darkMode}
        topItems={[
          'PHILIPPINE ROBOTICS & AUTOMATION',
          'HANDS-ON HARDWARE KITS',
          'QR-VERIFIED MICROCREDENTIALS',
          'LUZON · VISAYAS · MINDANAO',
        ]}
        bottomItems={[
          '56,000+ LEARNERS',
          '170+ EXPERT INSTRUCTORS',
          '61 PARTNER SCHOOLS',
          'COMPTIA & PRC CPD ECE-2022-014',
        ]}
      />

      {/* ====================================================================
       * 09. PARTNER NETWORK — 3-PLANE PARALLAX STAGE
       * Robotics Cobalt (#0B2559) dark | Sunlit Cream (#FBF6EE) light
       * ==================================================================== */}
      <ParallaxDepthStage
        watermark="NETWORK"
        chapterNum="09"
        chapterLabel="NATIONWIDE ACADEMIC & INDUSTRY NETWORK"
        folioLabel="EIRA // 61 PARTNER SCHOOLS · PH"
        foregroundLayers
        theme={darkMode ? 'cobalt' : 'cream'}
        curvedMask={false}
        floatingTokens={[
          { label: 'PARTNERS', value: '61 SCHOOLS', side: 'left' },
          { label: 'LEARNERS', value: '56,000+', side: 'right' },
        ]}
      >
        <div
          style={darkMode ? COBALT_DARK_SC_VARS : LIGHT_CREAM_SC_VARS}
          className="-mx-4 min-[375px]:-mx-5 sm:-mx-8 lg:-mx-12"
        >
          <InfinityLabAndNetwork />
        </div>
      </ParallaxDepthStage>
    </div>
  );
}
