import { lazy, Suspense, useState } from 'react';
import { useMotionValue } from 'framer-motion';
import { ArrowDown, ArrowRight, ArrowUpRight, CheckCircle2, ChevronDown } from 'lucide-react';
import {
  ACCREDITATIONS,
  ECOSYSTEM_NODES,
  FAQ_ITEMS,
  HERO_METRICS,
  TESTIMONIALS,
} from '../data/eiraData';
import type { ProgramItem, ProgramTab } from '../data/eiraData';
import { EnrollmentSplitSteps } from './EnrollmentSplitSteps';
import { InfinityLabAndNetwork } from './InfinityLabAndNetwork';
import { RoboticArmHero } from './RoboticArmHero';
import { RotundaTracks } from './RotundaTracks';
import { SafeImage } from './SafeImage';
import { ScrollReveal } from './ScrollReveal';
import { YansheeRobot3D } from './YansheeRobot3D';

const RobotFleet3D = lazy(() =>
  import('./RobotFleet3D').then((m) => ({ default: m.RobotFleet3D })),
);
const SoccerBotArena = lazy(() =>
  import('../soccer-arena/SoccerBotArena').then((m) => ({ default: m.SoccerBotArena })),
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

const MISSION_HIGHLIGHTS = [
  { label: '25+ Years', detail: 'Philippine robotics & automation engineering' },
  { label: 'Luzon to Mindanao', detail: '61 partner schools, colleges & universities' },
  { label: 'Hardware-First', detail: 'Trained on real kits, never just slides' },
];

const SPINE_CHAPTERS = [
  {
    index: '01',
    tag: 'Engineering Core',
    title: 'Hands-On Robotics & Automation Engineering',
    description:
      'Learn on industrial automation kits, embedded microcontrollers, and academic robotics platforms engineered by Erovoutika for real-world deployment.',
    metric: 'Hardware + Embedded Systems',
    image: 'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
    alt: 'Microcontroller and electronics assembly lab at Erovoutika',
    side: 'left' as const,
  },
  {
    index: '02',
    tag: 'National Tournaments',
    title: 'Robolutions & CRABS National Arenas',
    description:
      'Step onto annual national and international robotics arenas that bring together student teams, mentors, and coaches across exciting autonomous tracks.',
    metric: '20+ Competition Categories',
    image: 'https://eira.erovoutika.ph/hero/robot-soccer.jpg',
    alt: 'Autonomous robot soccer arena during Erovoutika competition',
    side: 'right' as const,
  },
  {
    index: '03',
    tag: 'Accredited Academy',
    title: 'CompTIA & PRC-Accredited Academy',
    description:
      'Earn industry-aligned technical certifications and PRC CPD Provider (ECE-2022-014) credentials designed to bridge classroom learning and engineering careers.',
    metric: 'CompTIA · PRC ECE-2022-014',
    image: 'https://eira.erovoutika.ph/hero/hands-on-sumo.jpg',
    alt: 'Students calibrating autonomous sumo robots in an EIRA workshop',
    side: 'left' as const,
  },
  {
    index: '04',
    tag: 'Nationwide Community',
    title: '61 Partner Schools & 56,000+ Learners',
    description:
      'Be part of a welcoming Philippine STEM community connecting partner universities, dedicated instructors, and industry sponsors with the next generation of builders.',
    metric: '56,000+ Learners · 170+ Instructors',
    image: 'https://eira.erovoutika.ph/hero/competition-track.jpg',
    alt: 'Autonomous line-following robotics competition track',
    side: 'right' as const,
  },
];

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
  const openStepsProgress = useMotionValue(1);

  const cardBg = darkMode ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.88)';
  const hairline = darkMode ? 'rgba(233, 237, 245, 0.12)' : 'rgba(11, 19, 36, 0.11)';
  const inkPrimary = darkMode ? '#E9EDF5' : '#0B1324';
  const inkSecondary = darkMode ? '#94A3B8' : '#475569';

  return (
    <div style={{ color: inkPrimary }} className="relative w-full overflow-x-clip">
      {/* 1. HERO + 3D YANSHEE */}
      <section
        id="hero"
        className="relative mx-auto flex min-h-[calc(100svh-4rem)] max-w-7xl flex-col justify-center px-5 pt-24 pb-12 sm:px-8 lg:min-h-[100svh] lg:px-12"
      >
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <ScrollReveal y={18} className="text-center lg:col-span-7 lg:text-left">
            {/* Official Company & Academy Brand Credit Lockup */}
            <div
              style={{ borderColor: hairline, backgroundColor: cardBg }}
              className="mx-auto inline-flex items-center gap-3 rounded-full border px-3.5 py-1.5 backdrop-blur-md lg:mx-0"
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
                style={{ backgroundColor: hairline }}
                className="h-3.5 w-px"
                aria-hidden="true"
              />
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#F05A1A] sm:text-[11px]">
                Erovoutika International Robotics Academy · PH
              </span>
            </div>

            <h1
              style={{ color: inkPrimary }}
              className="mx-auto mt-5 max-w-2xl font-display text-[clamp(2.1rem,4.5vw,3.85rem)] font-medium leading-[1.03] tracking-[-0.035em] lg:mx-0 lg:max-w-none"
            >
              Real robots. Real labs. Certified in the Philippines.
            </h1>
            <p
              style={{ color: inkSecondary }}
              className="mx-auto mt-4 max-w-xl text-sm leading-relaxed sm:text-base lg:mx-0"
            >
              Welcome to EIRA, the training academy of Erovoutika Robotics &amp; Automation
              Solutions. Build hands-on electronics, earn CompTIA and PRC-accredited credentials,
              and compete on national robotics arenas.
            </p>

            <div className="mt-6 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center lg:justify-start">
              <button
                type="button"
                onClick={onStartTrial}
                className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#F05A1A] px-6 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(240,90,26,0.32)] transition-[transform,opacity] hover:-translate-y-0.5 hover:opacity-95 sm:min-h-[44px] sm:w-auto"
              >
                <span>Join Free Trial</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onScrollTo('catalog')}
                style={{ borderColor: hairline, color: inkPrimary, backgroundColor: cardBg }}
                className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border px-5 text-sm font-medium transition-colors hover:border-[#F05A1A]/60 sm:min-h-[44px] sm:w-auto"
              >
                <span>Explore Programs</span>
                <ArrowRight className="h-4 w-4 text-[#F05A1A]" />
              </button>
            </div>

            <div
              style={{ borderColor: hairline }}
              className="mx-auto mt-7 grid max-w-lg grid-cols-3 gap-3 border-t pt-5 sm:gap-5 lg:mx-0"
            >
              {HERO_METRICS.map((m) => (
                <div key={m.label}>
                  <p className="font-display text-xl font-semibold tracking-tight sm:text-3xl">
                    {m.value}
                  </p>
                  <p style={{ color: inkSecondary }} className="mt-1 text-xs">
                    {m.label}
                  </p>
                </div>
              ))}
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.12} y={24} className="relative mx-auto w-full max-w-md lg:col-span-5 lg:max-w-none">
            <div className="h-[280px] w-full sm:h-[380px] lg:h-[400px]">
              <YansheeRobot3D />
            </div>
          </ScrollReveal>
        </div>

        <button
          type="button"
          onClick={() => onScrollTo('story')}
          className="mt-6 inline-flex cursor-pointer items-center justify-center gap-2 self-center font-mono text-[11px] uppercase tracking-[0.18em] transition-opacity hover:opacity-80 lg:self-start"
        >
          <ArrowDown className="h-3.5 w-3.5 animate-bounce text-[#F05A1A]" />
          <span style={{ color: inkSecondary }}>Scroll to explore EIRA</span>
        </button>
      </section>

      {/* 2. MISSION STATEMENT — Asymmetric Editorial Split + Layered Photo Composition */}
      <section
        id="story"
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 sm:py-24 lg:px-12 lg:py-28"
      >
        <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-12 lg:gap-14">
          {/* Left: Editorial Statement + Proof Strip */}
          <ScrollReveal y={18} className="text-center lg:col-span-7 lg:text-left">
            <p className="text-sm font-medium text-[#F05A1A]">
              Our mission at Erovoutika
            </p>
            <h2
              style={{ color: inkPrimary }}
              className="mt-3 font-display text-[clamp(1.65rem,3.3vw,2.85rem)] font-medium leading-[1.12] tracking-[-0.03em]"
            >
              For over twenty-five years, Erovoutika has opened real robotics labs to Filipino
              learners—turning classrooms into working engineering benches and autonomous arenas.
            </h2>
            <p
              style={{ color: inkSecondary }}
              className="mx-auto mt-5 max-w-xl text-sm leading-relaxed sm:text-base lg:mx-0"
            >
              Founded by practicing engineers in the Philippines, Erovoutika Robotics &amp;
              Automation Solutions bridges classroom theory with real microcontrollers, sensors,
              and competition-grade hardware.
            </p>

            <dl
              style={{ borderColor: hairline }}
              className="mt-8 grid grid-cols-1 gap-5 border-t pt-6 text-center sm:grid-cols-3 sm:text-left"
            >
              {MISSION_HIGHLIGHTS.map((item) => (
                <div key={item.label}>
                  <dt
                    style={{ color: inkPrimary }}
                    className="font-display text-base font-semibold tracking-tight"
                  >
                    {item.label}
                  </dt>
                  <dd style={{ color: inkSecondary }} className="mt-1 text-xs leading-relaxed">
                    {item.detail}
                  </dd>
                </div>
              ))}
            </dl>
          </ScrollReveal>

          {/* Right: Clean Non-Overlapping Editorial Photo Stack (responsive mobile / tablet / desktop) */}
          <ScrollReveal
            delay={0.1}
            y={22}
            className="mx-auto w-full max-w-2xl lg:col-span-5 lg:max-w-none"
          >
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1">
              <figure
                style={{ borderColor: hairline, backgroundColor: cardBg }}
                className="overflow-hidden rounded-2xl border shadow-[var(--sc-e2)]"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <SafeImage
                    src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                    alt="Erovoutika robotics hardware lab and exhibition bench"
                    className="h-full w-full object-cover object-center transition-transform duration-500 hover:scale-[1.03]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/75 via-black/30 to-transparent"
                  />
                  <figcaption className="absolute inset-x-3.5 top-2.5 flex items-center justify-between gap-2 text-xs font-medium text-white/95 sm:inset-x-4 sm:top-3">
                    <span>Erovoutika Hardware Labs</span>
                    <span className="font-mono text-[10px] text-white/80">Makati &amp; Nationwide</span>
                  </figcaption>
                </div>
              </figure>

              <figure
                style={{ borderColor: hairline, backgroundColor: cardBg }}
                className="overflow-hidden rounded-2xl border shadow-[var(--sc-e2)]"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <SafeImage
                    src="https://eira.erovoutika.ph/hero/robotics-humanoid.jpg"
                    alt="Autonomous humanoid robotics systems at Erovoutika"
                    className="h-full w-full object-cover object-center transition-transform duration-500 hover:scale-[1.03]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
                  />
                  <figcaption className="absolute inset-x-3.5 bottom-2.5 flex items-center justify-between gap-2 text-xs font-medium text-white/95 sm:inset-x-4 sm:bottom-3">
                    <span>Autonomous Humanoid Systems</span>
                    <span className="font-mono text-[10px] text-white/75">AI &amp; Vision</span>
                  </figcaption>
                </div>
              </figure>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 3. FOUR PILLARS */}
      <section
        id="pillars"
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 sm:py-22 lg:px-12 lg:py-28"
      >
        <div className="mx-auto max-w-6xl">
          <ScrollReveal y={18} className="text-center">
            <p className="text-sm font-medium text-[#F05A1A]">Why learners choose EIRA</p>
            <h2 className="mt-2 font-display text-[clamp(1.9rem,4vw,3.35rem)] font-medium leading-[1.06] tracking-[-0.03em]">
              Four pillars powering Philippine robotics
            </h2>
          </ScrollReveal>

          <div className="relative mt-14 space-y-14 lg:space-y-20">
            {SPINE_CHAPTERS.map((ch) => {
              const isLeft = ch.side === 'left';
              return (
                <div
                  key={ch.index}
                  className="mx-auto grid max-w-xl items-center gap-6 text-center lg:max-w-none lg:grid-cols-2 lg:gap-16 lg:text-left"
                >
                  <ScrollReveal
                    x={isLeft ? -18 : 18}
                    y={14}
                    className={isLeft ? 'lg:pr-8 lg:text-right' : 'lg:order-2 lg:pl-8 lg:text-left'}
                  >
                    <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#F05A1A]">
                      {ch.index} · {ch.tag}
                    </p>
                    <h3 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">
                      {ch.title}
                    </h3>
                    <p style={{ color: inkSecondary }} className="mt-3 text-sm leading-relaxed sm:text-base">
                      {ch.description}
                    </p>
                    <p className="mt-4 font-mono text-xs text-[#F05A1A]">{ch.metric}</p>
                  </ScrollReveal>

                  <ScrollReveal
                    x={isLeft ? 18 : -18}
                    y={14}
                    delay={0.08}
                    className={isLeft ? 'lg:pl-8' : 'lg:order-1 lg:pr-8'}
                  >
                    <div
                      style={{ borderColor: hairline }}
                      className="aspect-[16/10] overflow-hidden rounded-xl border"
                    >
                      <SafeImage
                        src={ch.image}
                        alt={ch.alt}
                        className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                      />
                    </div>
                  </ScrollReveal>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. 3D HARDWARE FLEET SHOWCASE (ON-DEMAND WEBGL + LOCAL DRACO) */}
      <section
        id="fleet"
        style={{ borderColor: hairline }}
        className="sc-below-fold relative border-t px-4 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <ScrollReveal y={20}>
          <Suspense fallback={<div className="mx-auto h-[420px] max-w-6xl" />}>
            <RobotFleet3D darkMode={darkMode} />
          </Suspense>
        </ScrollReveal>
      </section>

      {/* 5. 5-TASK ROBOTIC ARM LAB (no contain/transform wrapper so mobile Fullscreen fixed inset-0 fills 100dvh) */}
      <section
        id="lab"
        style={{ borderColor: hairline }}
        className="relative border-t px-4 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <RoboticArmHero
            embedded
            onStartTrial={onStartTrial}
            onExploreTracks={() => onScrollTo('catalog')}
          />
        </div>
      </section>

      {/* 5B. 3D SOCCERBOT ARENA (no contain/transform wrapper so mobile Fullscreen fixed inset-0 fills 100dvh) */}
      <section
        id="soccer-arena"
        style={{ borderColor: hairline }}
        className="relative border-t px-4 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <Suspense fallback={<div className="mx-auto h-[540px] max-w-6xl" />}>
          <SoccerBotArena darkMode={darkMode} />
        </Suspense>
      </section>

      {/* 6. HOW IT WORKS — 4 SIMPLE STEPS */}
      <section
        id="how-it-works"
        style={{ borderColor: hairline }}
        className="relative border-t px-4 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <ScrollReveal y={20} className="mx-auto max-w-6xl">
          <EnrollmentSplitSteps
            embedded
            externalProgress={openStepsProgress}
            onStartTrial={onStartTrial}
          />
        </ScrollReveal>
      </section>

      {/* 7. NATIONAL ARENAS */}
      <section
        id="arenas"
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto grid w-full max-w-6xl items-center gap-8 text-center lg:grid-cols-12 lg:text-left">
          <ScrollReveal y={18} className="lg:col-span-5">
            <p className="text-sm font-medium text-[#F05A1A]">National arenas</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-4xl">
              Compete at Robolutions, ERamps &amp; CRABS
            </h2>
            <p style={{ color: inkSecondary }} className="mx-auto mt-4 max-w-xl text-sm leading-relaxed sm:text-base lg:mx-0">
              Put your autonomous robots to the test on live competition mats alongside student
              teams, mentors, and schools from Luzon, Visayas, and Mindanao.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2 font-mono text-xs lg:justify-start">
              <span style={{ borderColor: hairline, backgroundColor: cardBg }} className="rounded-lg border px-3 py-1.5">
                Autonomous Sumo
              </span>
              <span style={{ borderColor: hairline, backgroundColor: cardBg }} className="rounded-lg border px-3 py-1.5">
                Robot Soccer
              </span>
              <span style={{ borderColor: hairline, backgroundColor: cardBg }} className="rounded-lg border px-3 py-1.5">
                Line Tracing
              </span>
            </div>
          </ScrollReveal>
          <ScrollReveal delay={0.1} y={20} className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-4 lg:col-span-7 lg:max-w-none">
            <div style={{ borderColor: hairline }} className="aspect-[4/3] overflow-hidden rounded-xl border">
              <SafeImage
                src="https://eira.erovoutika.ph/hero/sumo-arena.jpg"
                alt="EIRA autonomous sumo arena"
                className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
              />
            </div>
            <div style={{ borderColor: hairline }} className="aspect-[4/3] overflow-hidden rounded-xl border">
              <SafeImage
                src="https://eira.erovoutika.ph/hero/competition-track.jpg"
                alt="EIRA competition track"
                className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
              />
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 8. VERIFIED CREDENTIALS — Architectural 3-Column Credential Ledger */}
      <section
        id="credentials"
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto w-full max-w-6xl text-center lg:text-left">
          <ScrollReveal y={18}>
            <p className="text-sm font-medium text-[#F05A1A]">Verified credentials</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-4xl">
              Industry-recognized accreditations you can trust
            </h2>
          </ScrollReveal>
          <ScrollReveal delay={0.08} y={20}>
            <div
              style={{ backgroundColor: cardBg, borderColor: hairline }}
              className="mt-8 grid divide-y rounded-2xl border text-left backdrop-blur-md lg:grid-cols-3 lg:divide-x lg:divide-y-0"
            >
              {ACCREDITATIONS.slice(0, 3).map((acc) => (
                <div
                  key={acc.id}
                  style={{ borderColor: hairline }}
                  className="flex flex-col justify-between p-6 sm:p-7"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs font-medium text-[#F05A1A]">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>{acc.issuer}</span>
                    </div>
                    <h3 className="mt-3 font-display text-lg font-medium">{acc.title}</h3>
                    <p style={{ color: inkSecondary }} className="mt-2 text-sm leading-relaxed">
                      {acc.detail}
                    </p>
                  </div>
                  {acc.code && (
                    <p
                      style={{ borderColor: hairline }}
                      className="mt-5 border-t pt-3 font-mono text-xs text-[#F05A1A]"
                    >
                      {acc.code}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 9. COMPLETE CERTIFICATIONS & PROGRAMS CATALOG */}
      <div id="catalog" style={{ borderColor: hairline }} className="relative border-t">
        <ScrollReveal y={18}>
          <RotundaTracks
            activeTab={activeTab}
            onTabChange={onTabChange}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
            onSelectProgram={onSelectProgram}
            enrolledIds={enrolledIds}
          />
        </ScrollReveal>
      </div>

      {/* 10. CONNECTED ECOSYSTEM — 2x2 Directory with Left Accent Rule */}
      <section
        id="ecosystem"
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto w-full max-w-6xl text-center lg:text-left">
          <ScrollReveal y={18}>
            <p className="text-sm font-medium text-[#F05A1A]">Connected ecosystem</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-4xl">
              One unified robotics &amp; ICT ecosystem
            </h2>
          </ScrollReveal>
          <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-6 text-left sm:grid-cols-2">
            {ECOSYSTEM_NODES.map((node, idx) => (
              <ScrollReveal key={node.id} delay={idx * 0.05} y={16}>
                <div
                  style={{ borderColor: hairline }}
                  className="group flex h-full flex-col border-l-2 pl-5 transition-colors hover:border-[#F05A1A]"
                >
                  <span style={{ color: inkSecondary }} className="text-xs font-medium">
                    {node.subtitle}
                  </span>
                  <h3 className="mt-1 font-display text-xl font-medium">{node.name}</h3>
                  <p style={{ color: inkSecondary }} className="mt-2 text-sm leading-relaxed">
                    {node.description}
                  </p>
                  {node.url ? (
                    <a
                      href={node.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-auto inline-flex min-h-[44px] items-center gap-1 pt-3 text-xs font-semibold text-[#F05A1A] hover:underline"
                    >
                      <span>{node.ctaLabel}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (node.targetTab) onTabChange(node.targetTab);
                        onScrollTo('catalog');
                      }}
                      className="mt-auto inline-flex min-h-[44px] cursor-pointer items-center gap-1 pt-3 text-xs font-semibold text-[#F05A1A] hover:underline"
                    >
                      <span>{node.ctaLabel}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* 11. COMMUNITY VOICES & FAQ */}
      <section
        id="community"
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto grid w-full max-w-6xl gap-10 lg:grid-cols-12">
          <ScrollReveal y={18} className="text-center lg:col-span-5 lg:text-left">
            <p className="text-sm font-medium text-[#F05A1A]">Community voices</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">
              Hear from Filipino learners &amp; coaches
            </h2>
            <div className="mt-6 space-y-6 text-left">
              {TESTIMONIALS.slice(0, 2).map((t) => (
                <blockquote
                  key={t.id}
                  className="border-l-2 border-[#F05A1A] pl-5"
                >
                  <p style={{ color: inkPrimary }} className="text-[15px] leading-relaxed">
                    “{t.quote}”
                  </p>
                  <footer style={{ color: inkSecondary }} className="mt-2.5 text-xs">
                    <span className="font-medium text-[#F05A1A]">{t.author}</span> · {t.role},{' '}
                    {t.institution}
                  </footer>
                </blockquote>
              ))}
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.1} y={18} className="text-center lg:col-span-7 lg:text-left">
            <p className="text-sm font-medium text-[#F05A1A]">Frequently asked questions</p>
            <div className="mt-4 space-y-2.5 text-left">
              {FAQ_ITEMS.slice(0, 5).map((item) => {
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
                      className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium"
                    >
                      <span>{item.question}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#F05A1A] transition-transform ${
                          open ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {open && (
                      <p
                        style={{ color: inkSecondary, borderColor: hairline }}
                        className="border-t px-4 py-3 text-sm leading-relaxed"
                      >
                        {item.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 12. PARTNER NETWORK */}
      <div style={{ borderColor: hairline }} className="relative border-t">
        <InfinityLabAndNetwork />
      </div>
    </div>
  );
}
