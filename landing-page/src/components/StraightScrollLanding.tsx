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
        className="relative mx-auto flex min-h-[100svh] max-w-7xl flex-col justify-center px-5 pt-20 pb-10 sm:px-8 lg:px-12"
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

            <div className="mt-6 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center lg:justify-start">
              <button
                type="button"
                onClick={onStartTrial}
                className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#F05A1A] px-6 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(240,90,26,0.32)] transition-[transform,opacity] hover:-translate-y-0.5 hover:opacity-95 sm:min-h-[44px] sm:w-auto"
              >
                <span>Start free trial</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onScrollTo('tracks')}
                style={{ borderColor: hairline, color: inkPrimary, backgroundColor: cardBg }}
                className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border px-5 text-sm font-medium transition-colors hover:border-[#F05A1A]/60 sm:min-h-[44px] sm:w-auto"
              >
                <span>Explore tracks</span>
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
          </div>

          <div className="relative mx-auto w-full max-w-md lg:col-span-5 lg:max-w-none">
            <div className="h-[280px] w-full sm:h-[380px] lg:h-[400px]">
              <YansheeRobot3D />
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] lg:justify-start">
          <ArrowDown className="h-3.5 w-3.5 animate-bounce text-[#F05A1A]" />
          <span style={{ color: inkSecondary }}>Scroll to explore EIRA</span>
        </div>
      </section>

      {/* 2. MISSION STATEMENT (STRAIGHT VERTICAL — NO STICKY PIN) */}
      <section
        id="story"
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-14 sm:px-8 sm:py-20 lg:px-12 lg:py-28"
      >
        <div className="mx-auto max-w-6xl">
          <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-8">
            <figure className="w-full max-w-none sm:max-w-sm">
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

            <div className="flex sm:justify-end">
              <figure className="w-full max-w-none sm:max-w-sm">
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
                  className="mt-2 text-left font-mono text-[10px] uppercase tracking-[0.16em] sm:text-right"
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
                style={{ color: ACCENT_WORDS.has(word) ? '#F05A1A' : inkPrimary }}
                className="mr-[0.26em] inline-block"
              >
                {word}
              </span>
            ))}
          </p>
        </div>
      </section>

      {/* 3. FOUR PILLARS */}
      <section
        id="pillars"
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-14 sm:px-8 sm:py-20 lg:px-12 lg:py-28"
      >
        <div className="mx-auto max-w-6xl">
          <div className="text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F05A1A]">
              03 / Capabilities &amp; Arenas
            </p>
            <h2 className="mt-3 font-display text-[clamp(1.9rem,4vw,3.35rem)] font-medium leading-[1.06] tracking-[-0.03em]">
              Four pillars powering Philippine robotics
            </h2>
          </div>

          <div className="relative mt-14 space-y-14 lg:space-y-20">
            {SPINE_CHAPTERS.map((ch) => {
              const isLeft = ch.side === 'left';
              return (
                <div
                  key={ch.index}
                  className="mx-auto grid max-w-xl items-center gap-6 text-center lg:max-w-none lg:grid-cols-2 lg:gap-16 lg:text-left"
                >
                  <div className={isLeft ? 'lg:pr-8 lg:text-right' : 'lg:order-2 lg:pl-8 lg:text-left'}>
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
                  </div>

                  <div className={isLeft ? 'lg:pl-8' : 'lg:order-1 lg:pr-8'}>
                    <div
                      style={{ borderColor: hairline }}
                      className="aspect-[16/10] overflow-hidden rounded-xl border"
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

      {/* 4. 3D HARDWARE FLEET SHOWCASE (ON-DEMAND WEBGL + LOCAL DRACO) */}
      <section
        id="fleet"
        style={{ borderColor: hairline }}
        className="sc-below-fold relative border-t px-4 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <Suspense fallback={<div className="mx-auto h-[420px] max-w-6xl" />}>
          <RobotFleet3D darkMode={darkMode} />
        </Suspense>
      </section>

      {/* 5. 5-TASK ROBOTIC ARM LAB (STRAIGHT VERTICAL SECTION) */}
      <section
        id="tracks"
        style={{ borderColor: hairline }}
        className="sc-below-fold relative border-t px-4 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <RoboticArmHero
            embedded
            onStartTrial={onStartTrial}
            onExploreTracks={() => onScrollTo('catalog')}
          />
        </div>
      </section>

      {/* 5. HOW IT WORKS — 4 EASY STEPS (STRAIGHT VERTICAL SECTION) */}
      <section
        id="how-it-works"
        style={{ borderColor: hairline }}
        className="relative border-t px-4 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <EnrollmentSplitSteps
            embedded
            externalProgress={openStepsProgress}
            onStartTrial={onStartTrial}
          />
        </div>
      </section>

      {/* 6. NATIONAL ARENAS */}
      <section
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto grid w-full max-w-6xl items-center gap-8 text-center lg:grid-cols-12 lg:text-left">
          <div className="lg:col-span-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#F05A1A]">
              05 / National Arenas
            </p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-4xl">
              Robolutions, ERamps &amp; CRABS
            </h2>
            <p style={{ color: inkSecondary }} className="mx-auto mt-4 max-w-xl text-sm leading-relaxed sm:text-base lg:mx-0">
              Test autonomous robots on live competition mats alongside university and high-school
              teams from Luzon, Visayas, and Mindanao.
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
          </div>
          <div className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-4 lg:col-span-7 lg:max-w-none">
            <div style={{ borderColor: hairline }} className="aspect-[4/3] overflow-hidden rounded-xl border">
              <SafeImage
                src="https://eira.erovoutika.ph/hero/sumo-arena.jpg"
                alt="EIRA autonomous sumo arena"
                className="h-full w-full object-cover"
              />
            </div>
            <div style={{ borderColor: hairline }} className="aspect-[4/3] overflow-hidden rounded-xl border">
              <SafeImage
                src="https://eira.erovoutika.ph/hero/competition-track.jpg"
                alt="EIRA competition track"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 7. VERIFIED CREDENTIALS */}
      <section
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto w-full max-w-6xl text-center lg:text-left">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#F05A1A]">
            06 / Verified Credentials
          </p>
          <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-4xl">
            Industry-recognized accreditations
          </h2>
          <div className="mt-8 grid gap-4 text-left sm:grid-cols-2 lg:grid-cols-3">
            {ACCREDITATIONS.slice(0, 3).map((acc) => (
              <div
                key={acc.id}
                style={{ backgroundColor: cardBg, borderColor: hairline }}
                className="rounded-xl border p-5"
              >
                <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#F05A1A]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{acc.issuer}</span>
                </div>
                <h3 className="mt-3 font-display text-lg font-medium">{acc.title}</h3>
                <p style={{ color: inkSecondary }} className="mt-2 text-sm leading-relaxed">
                  {acc.detail}
                </p>
                {acc.code && <p className="mt-3 font-mono text-xs text-[#F05A1A]">{acc.code}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8. COMPLETE CERTIFICATIONS & PROGRAMS CATALOG */}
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

      {/* 9. CONNECTED ECOSYSTEM */}
      <section
        id="ecosystem"
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto w-full max-w-6xl text-center lg:text-left">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#F05A1A]">
            07 / Connected Ecosystem
          </p>
          <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-4xl">
            One unified robotics &amp; ICT ecosystem
          </h2>
          <div className="mt-8 grid grid-cols-1 gap-4 text-left sm:grid-cols-2 lg:grid-cols-4">
            {ECOSYSTEM_NODES.map((node) => (
              <div
                key={node.id}
                style={{ backgroundColor: cardBg, borderColor: hairline }}
                className="flex flex-col rounded-xl border p-5"
              >
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F05A1A]">
                  {node.subtitle}
                </span>
                <h3 className="mt-2 font-display text-lg font-medium">{node.name}</h3>
                <p style={{ color: inkSecondary }} className="mt-2 text-sm leading-relaxed">
                  {node.description}
                </p>
                {node.url ? (
                  <a
                    href={node.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-auto inline-flex min-h-[44px] items-center gap-1 py-2 font-mono text-xs text-[#F05A1A] hover:underline"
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
                    className="mt-auto inline-flex min-h-[44px] cursor-pointer items-center gap-1 py-2 font-mono text-xs text-[#F05A1A] hover:underline"
                  >
                    <span>{node.ctaLabel}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 10. COMMUNITY VOICES & FAQ */}
      <section
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 lg:px-12 lg:py-24"
      >
        <div className="mx-auto grid w-full max-w-6xl gap-8 lg:grid-cols-12">
          <div className="text-center lg:col-span-5 lg:text-left">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#F05A1A]">
              08 / Community Voices
            </p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">
              Built with Filipino learners &amp; coaches
            </h2>
            <div className="mt-5 space-y-3 text-left">
              {TESTIMONIALS.slice(0, 2).map((t) => (
                <blockquote
                  key={t.id}
                  style={{ backgroundColor: cardBg, borderColor: hairline }}
                  className="rounded-xl border p-4"
                >
                  <p style={{ color: inkPrimary }} className="text-sm leading-relaxed">
                    “{t.quote}”
                  </p>
                  <footer className="mt-2.5 font-mono text-[10px] text-[#F05A1A]">
                    {t.author} · {t.role}, {t.institution}
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>

          <div className="text-center lg:col-span-7 lg:text-left">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#F05A1A]">
              Frequently Asked Questions
            </p>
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
          </div>
        </div>
      </section>

      {/* 11. PARTNER NETWORK & FINAL CTA */}
      <div id="network" style={{ borderColor: hairline }} className="relative border-t">
        <InfinityLabAndNetwork />
      </div>

      <section
        style={{ borderColor: hairline }}
        className="relative border-t px-5 py-16 sm:px-8 lg:px-12"
      >
        <div className="mx-auto max-w-6xl">
          <div
            style={{ backgroundColor: cardBg, borderColor: hairline }}
            className="flex flex-col items-center justify-between gap-6 rounded-2xl border p-5 text-center sm:flex-row sm:p-10 sm:text-left"
          >
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F05A1A]">
                09 / Begin Your Track
              </p>
              <h3 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">
                Ready to build real robotics with EIRA?
              </h3>
            </div>
            <div className="flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
              <button
                type="button"
                onClick={onStartTrial}
                className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#F05A1A] px-6 text-sm font-semibold text-white transition-[transform,opacity] hover:-translate-y-0.5 hover:opacity-95 sm:w-auto"
              >
                <span>Start free trial</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <a
                href={`${import.meta.env.BASE_URL}story-test.html`}
                style={{ borderColor: hairline, color: inkPrimary }}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border px-5 text-sm font-medium transition-colors hover:border-[#F05A1A]/60 sm:w-auto"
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
