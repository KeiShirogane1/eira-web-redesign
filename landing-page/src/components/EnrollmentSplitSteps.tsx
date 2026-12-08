import { useEffect, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import {
  ArrowRight,
  Check,
  GraduationCap,
  LayoutDashboard,
  QrCode,
  ShieldCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';

export interface EnrollmentSplitStepsProps {
  onStartTrial: () => void;
  /** Optional 0..1 progress driven by an outer pinned/horizontal track */
  externalProgress?: MotionValue<number>;
  /** Compact embedded mode (no inner 240vh sticky runway; fits cleanly inside a 100svh panel) */
  embedded?: boolean;
}

interface StepCardData {
  step: string;
  modCode: string;
  title: string;
  subtitle: string;
  splitX: number;
  waveY: number;
  fanDeg: number;
  flipRange: [number, number];
  icon: typeof UserPlus;
}

const STEP_CARDS: StepCardData[] = [
  {
    step: '01',
    modCode: 'MOD-01 // IDENTITY',
    title: 'Register',
    subtitle: 'Create your EIRA account',
    splitX: -18,
    waveY: -10,
    fanDeg: -2.2,
    flipRange: [0.42, 0.64],
    icon: UserPlus,
  },
  {
    step: '02',
    modCode: 'MOD-02 // TELEMETRY',
    title: 'Login & Dashboard',
    subtitle: 'Access your learner hub',
    splitX: -6,
    waveY: 10,
    fanDeg: -0.8,
    flipRange: [0.48, 0.7],
    icon: LayoutDashboard,
  },
  {
    step: '03',
    modCode: 'MOD-03 // GATEWAY',
    title: 'Pay via E-Wallet',
    subtitle: 'GCash, Maya, or bank',
    splitX: 6,
    waveY: -10,
    fanDeg: 0.8,
    flipRange: [0.54, 0.76],
    icon: Wallet,
  },
  {
    step: '04',
    modCode: 'MOD-04 // LMS CORE',
    title: 'Access LMS',
    subtitle: 'Start learning immediately',
    splitX: 18,
    waveY: 10,
    fanDeg: 2.2,
    flipRange: [0.6, 0.82],
    icon: GraduationCap,
  },
];

/**
 * Renders one 25% slice (250px wide) of a continuous 1000x360 panoramic
 * EIRA Robotics PCB & Hardware Blueprint so all 4 joined panels connect seamlessly.
 */
function PanoramicPcbSlice({ index }: { index: number }) {
  const vx = index * 250;
  return (
    <svg
      viewBox={`${vx} 0 250 360`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={`eira-pcb-grid-${index}`}
          width="25"
          height="25"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 25 0 L 0 0 0 25"
            fill="none"
            stroke="var(--sc-hairline)"
            strokeWidth="0.9"
          />
        </pattern>
      </defs>

      {/* Drafting micro-grid */}
      <rect x={vx} y="0" width="250" height="360" fill={`url(#eira-pcb-grid-${index})`} />

      {/* Continuous panoramic copper/orange main signal bus (0 -> 1000) */}
      <path
        d="M 0 128 L 118 128 L 154 96 L 340 96 L 386 142 L 612 142 L 656 98 L 844 98 L 882 134 L 1000 134"
        fill="none"
        stroke="var(--sc-accent)"
        strokeWidth="2.2"
        strokeOpacity="0.82"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Continuous panoramic secondary cyan telemetry trace (0 -> 1000) */}
      <path
        d="M 0 248 L 160 248 L 198 214 L 412 214 L 448 250 L 680 250 L 722 212 L 908 212 L 946 244 L 1000 244"
        fill="none"
        stroke="#0891b2"
        strokeWidth="1.75"
        strokeOpacity="0.65"
        strokeDasharray="6 4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Subtle structural hairline bus */}
      <path
        d="M 0 186 L 290 186 L 318 162 L 540 162 L 574 194 L 788 194 L 820 166 L 1000 166"
        fill="none"
        stroke="var(--sc-hairline-strong)"
        strokeWidth="1.25"
      />

      {/* Circuit vias & IC solder nodes positioned across all 4 slices */}
      <circle cx="118" cy="128" r="4.2" fill="var(--sc-surface)" stroke="var(--sc-accent)" strokeWidth="2" />
      <circle cx="198" cy="214" r="3.6" fill="#22d3ee" fillOpacity="0.85" />
      <rect x="74" y="168" width="44" height="32" rx="5" fill="var(--sc-raised)" stroke="var(--sc-hairline-strong)" strokeWidth="1.2" />

      <circle cx="340" cy="96" r="4.2" fill="var(--sc-surface)" stroke="var(--sc-accent)" strokeWidth="2" />
      <circle cx="448" cy="250" r="3.6" fill="#22d3ee" fillOpacity="0.85" />
      <rect x="330" y="168" width="52" height="30" rx="5" fill="var(--sc-raised)" stroke="var(--sc-hairline-strong)" strokeWidth="1.2" />

      <circle cx="612" cy="142" r="4.2" fill="var(--sc-surface)" stroke="var(--sc-accent)" strokeWidth="2" />
      <circle cx="680" cy="250" r="3.6" fill="#22d3ee" fillOpacity="0.85" />
      <rect x="582" y="172" width="48" height="32" rx="5" fill="var(--sc-raised)" stroke="var(--sc-hairline-strong)" strokeWidth="1.2" />

      <circle cx="844" cy="98" r="4.2" fill="var(--sc-surface)" stroke="var(--sc-accent)" strokeWidth="2" />
      <circle cx="908" cy="212" r="3.6" fill="#22d3ee" fillOpacity="0.85" />
      <rect x="836" y="164" width="50" height="32" rx="5" fill="var(--sc-raised)" stroke="var(--sc-hairline-strong)" strokeWidth="1.2" />
    </svg>
  );
}

/** Bespoke mini UI preview rendered on the back face of each flipped step card */
function StepMiniUi({
  index,
  onStartTrial,
}: {
  index: number;
  onStartTrial: () => void;
}) {
  if (index === 0) {
    return (
      <div className="space-y-2.5 rounded-[12px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)]/75 p-3">
        <div className="grid grid-cols-2 gap-1 rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-raised)] p-0.5 font-mono text-[10px]">
          <span className="rounded-[6px] bg-[var(--sc-accent)] py-1 text-center font-medium text-white">
            Student
          </span>
          <span className="py-1 text-center text-[var(--sc-ink-muted)]">Instructor</span>
        </div>
        <div className="flex items-center justify-between rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--sc-ink)]">
          <span>juan@eira.ph</span>
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
          <Check className="h-3 w-3" aria-hidden="true" />
          <span>Free trial unlocked</span>
        </div>
      </div>
    );
  }

  if (index === 1) {
    return (
      <div className="space-y-2.5 rounded-[12px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)]/75 p-3">
        <div className="flex items-center justify-between font-mono text-[10.5px]">
          <span className="rounded-[6px] border border-[var(--sc-hairline)] bg-[var(--sc-raised)] px-2 py-0.5 text-[var(--sc-ink)]">
            2 Enrolled
          </span>
          <span className="font-medium text-[var(--sc-accent)]">84%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--sc-raised)]">
          <div className="h-full w-[84%] rounded-full bg-[var(--sc-accent)]" />
        </div>
        <div className="rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-2.5 py-1.5">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--sc-ink-muted)]">
            Up next
          </p>
          <p className="text-[11px] font-medium text-[var(--sc-ink)]">AI Robotics Lab</p>
        </div>
      </div>
    );
  }

  if (index === 2) {
    return (
      <div className="space-y-2.5 rounded-[12px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)]/75 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-[6px] bg-[#007dfe] px-2.5 py-1 font-mono text-[10px] font-medium text-white">
            GCash
          </span>
          <span className="rounded-[6px] bg-[#10b981] px-2.5 py-1 font-mono text-[10px] font-medium text-white">
            Maya
          </span>
          <span className="rounded-[6px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-2.5 py-1 font-mono text-[10px] font-medium text-[var(--sc-ink)]">
            Bank
          </span>
        </div>
        <div className="flex items-center gap-1.5 rounded-[8px] border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Instant LMS activation</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 rounded-[12px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)]/75 p-3">
      <div className="flex items-center justify-between text-[11px] text-[var(--sc-ink)]">
        <span className="flex items-center gap-1.5">
          <Check className="h-3.5 w-3.5 text-[var(--sc-accent)]" aria-hidden="true" />
          <span>Self-paced modules</span>
        </span>
        <QrCode className="h-4 w-4 text-[var(--sc-accent)]" aria-hidden="true" />
      </div>
      <div className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--sc-ink-muted)]">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
        <span>QR-verifiable certificate</span>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onStartTrial();
        }}
        className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] bg-[var(--sc-accent)] px-3 text-xs font-medium text-white transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
      >
        <span>Start free trial</span>
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

function DesktopSplitCard({
  card,
  index,
  isMobile,
  embedded,
  scrollYProgress,
  onStartTrial,
}: {
  card: StepCardData;
  index: number;
  isMobile: boolean;
  embedded?: boolean;
  scrollYProgress: MotionValue<number>;
  onStartTrial: () => void;
}) {
  const Icon = card.icon;

  // Phase 1 (0.06 -> 0.42): Symmetric 2x2 split on mobile; 4-column wave-fan split on desktop
  const mobileSplitX = index % 2 === 0 ? -3 : 3;
  const mobileSplitY = index < 2 ? -3 : 3;
  const desktopSplitX = embedded ? card.splitX * 0.65 : card.splitX;
  const x = useTransform(scrollYProgress, [0.06, 0.42], [0, isMobile ? mobileSplitX : desktopSplitX]);
  const y = useTransform(
    scrollYProgress,
    [0.06, 0.26, 0.44],
    isMobile ? [0, mobileSplitY, mobileSplitY] : [0, card.waveY, 0],
  );
  const rotateZ = useTransform(
    scrollYProgress,
    [0.06, 0.26, 0.44],
    [0, isMobile ? 0 : card.fanDeg, 0],
  );
  const leftRadius = useTransform(
    scrollYProgress,
    [0.06, 0.42],
    [isMobile ? 12 : index === 0 ? 16 : 0, 16],
  );
  const rightRadius = useTransform(
    scrollYProgress,
    [0.06, 0.42],
    [isMobile ? 12 : index === 3 ? 16 : 0, 16],
  );

  // Phase 2 (0.42 -> 0.82 staggered): 3D Y-axis flip to reveal bespoke mini UI preview cards
  const scrollRotateY = useTransform(scrollYProgress, card.flipRange, [0, 180]);
  const displayRotateY = useMotionValue(scrollRotateY.get());
  const manualOverrideRef = useRef<{ target: number; anchorProgress: number } | null>(null);

  useEffect(() => {
    displayRotateY.set(scrollRotateY.get());
    const unsubRot = scrollRotateY.on('change', (v) => {
      const ov = manualOverrideRef.current;
      if (!ov) {
        displayRotateY.set(v);
      } else if (Math.abs(scrollYProgress.get() - ov.anchorProgress) > 0.08) {
        manualOverrideRef.current = null;
        displayRotateY.set(v);
      }
    });
    return () => {
      unsubRot();
    };
  }, [displayRotateY, scrollRotateY, scrollYProgress]);

  const handleToggleFlip = () => {
    const current = displayRotateY.get();
    const target = current >= 90 ? 0 : 180;
    manualOverrideRef.current = { target, anchorProgress: scrollYProgress.get() };
    animate(displayRotateY, target, { duration: 0.45, ease: [0.22, 1, 0.36, 1] });
  };

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label={`Step ${card.step}: ${card.title}. Click to flip card.`}
      onClick={handleToggleFlip}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleToggleFlip();
        }
      }}
      style={{ x, y, rotateZ, perspective: 1200 }}
      className="relative h-[272px] w-full cursor-pointer select-none sm:h-[290px] lg:h-[min(340px,calc(100svh-240px))] lg:min-h-[270px] xl:h-[min(360px,calc(100svh-240px))] will-change-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-accent)] focus-visible:rounded-[16px]"
    >
      <motion.div
        style={{
          rotateY: displayRotateY,
          transformStyle: 'preserve-3d',
          borderTopLeftRadius: leftRadius,
          borderBottomLeftRadius: leftRadius,
          borderTopRightRadius: rightRadius,
          borderBottomRightRadius: rightRadius,
        }}
        className="relative h-full w-full will-change-transform"
      >
        {/* FRONT FACE: Modular Hardware Cartridge with Seamless Panoramic PCB Blueprint */}
        <motion.div
          style={{
            backfaceVisibility: 'hidden',
            borderTopLeftRadius: leftRadius,
            borderBottomLeftRadius: leftRadius,
            borderTopRightRadius: rightRadius,
            borderBottomRightRadius: rightRadius,
          }}
          className="absolute inset-0 flex flex-col justify-between overflow-hidden border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] p-3 shadow-[var(--sc-card-shadow)] lg:p-5"
        >
          <PanoramicPcbSlice index={index} />

          {/* Top cartridge pin header & module code */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-medium tracking-[0.08em] text-[var(--sc-ink-muted)]">
              {card.modCode}
            </span>
            <div className="flex items-center gap-1" aria-hidden="true">
              <span className="h-2.5 w-1 rounded-[1px] bg-[var(--sc-accent)]" />
              <span className="h-2.5 w-1 rounded-[1px] bg-[var(--sc-hairline-strong)]" />
              <span className="h-2.5 w-1 rounded-[1px] bg-[var(--sc-hairline-strong)]" />
              <span className="h-2.5 w-1 rounded-[1px] bg-[#22d3ee]" />
            </div>
          </div>

          {/* Center oversized hollow architectural numeral */}
          <div className="relative z-10 my-auto flex items-center justify-between">
            <span
              className="font-display text-[4.25rem] font-medium leading-none tracking-[-0.04em] select-none"
              style={{
                color: 'transparent',
                WebkitTextStroke: '1.5px var(--sc-accent)',
              }}
            >
              {card.step}
            </span>
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)]/90 text-[var(--sc-ink)] backdrop-blur-sm">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          {/* Bottom cartridge title */}
          <div className="relative z-10 border-t border-[var(--sc-hairline)] pt-3">
            <p className="font-display text-lg font-medium leading-tight text-[var(--sc-ink)]">
              {card.title}
            </p>
            <p className="mt-1 text-xs text-[var(--sc-ink-soft)]">{card.subtitle}</p>
          </div>
        </motion.div>

        {/* BACK FACE: Bespoke Mini UI Preview Card */}
        <motion.div
          style={{
            backfaceVisibility: 'hidden',
            transform: 'rotateY(180deg)',
            borderTopLeftRadius: leftRadius,
            borderBottomLeftRadius: leftRadius,
            borderTopRightRadius: rightRadius,
            borderBottomRightRadius: rightRadius,
          }}
          className="absolute inset-0 flex flex-col justify-between overflow-hidden border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] p-3 shadow-[var(--sc-card-shadow)] lg:p-5"
        >
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] text-[var(--sc-accent)] lg:h-9 lg:w-9 lg:rounded-[10px]">
                <Icon className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden="true" />
              </div>
              <span className="font-mono text-[10px] font-medium tracking-[0.08em] text-[var(--sc-accent)] lg:text-xs">
                {card.step} / 04
              </span>
            </div>

            <h3 className="mt-2 font-display text-sm font-medium leading-tight text-[var(--sc-ink)] lg:mt-3.5 lg:text-lg">
              {card.title}
            </h3>
            <p className="mt-0.5 text-[11px] leading-snug text-[var(--sc-ink-soft)] lg:mt-1 lg:text-xs">
              {card.subtitle}
            </p>
          </div>

          <StepMiniUi index={index} onStartTrial={onStartTrial} />
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

export function EnrollmentSplitSteps({
  onStartTrial,
  externalProgress,
  embedded = false,
}: EnrollmentSplitStepsProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const [isMobile, setIsMobile] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth < 1024 : false),
  );
  const [mobileFlipped, setMobileFlipped] = useState<boolean[]>([true, true, true, true]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const { scrollYProgress: localScrollProgress } = useScroll(
    embedded
      ? undefined
      : {
          target: trackRef,
          offset: ['start start', 'end end'],
        },
  );

  const activeProgress = externalProgress ?? localScrollProgress;
  const progressScaleX = useTransform(activeProgress, [0, 1], [0.06, 1]);

  // Embedded desktop mode: centered cleanly inside horizontal panel with external scroll-dwell progress
  if (embedded && !isMobile && !prefersReducedMotion) {
    return (
      <div
        id="steps"
        aria-label="Get started in 4 easy steps"
        className="mx-auto w-full max-w-5xl px-4 sm:px-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--sc-accent)]">
              02 / 04 · HOW IT WORKS
            </p>
            <h2 className="mt-1.5 font-display text-[clamp(1.65rem,3vw,2.5rem)] font-medium leading-[1.08] tracking-[-0.025em] text-[var(--sc-ink)]">
              Get started in just 4 easy steps
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
              Create your account, open your dashboard, settle via GCash or Maya if needed, and
              launch your first LMS module.
            </p>
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-3.5 py-1.5 font-mono text-[11px] tracking-[0.06em] text-[var(--sc-ink-soft)]">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--sc-accent)]" />
              <span>Blueprint → Split → Flip</span>
            </div>
            <div className="h-1 w-40 overflow-hidden rounded-full bg-[var(--sc-hairline)]">
              <motion.div
                style={{ scaleX: progressScaleX }}
                className="h-full w-full origin-left bg-[var(--sc-accent)]"
              />
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-4 gap-0 px-3">
          {STEP_CARDS.map((card, idx) => (
            <DesktopSplitCard
              key={card.step}
              card={card}
              index={idx}
              isMobile={false}
              embedded
              scrollYProgress={activeProgress}
              onStartTrial={onStartTrial}
            />
          ))}
        </div>

        <p className="mt-5 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--sc-ink-muted)]">
          Scroll to split &amp; flip · Click any card to inspect
        </p>
      </div>
    );
  }

  // Embedded mobile/tablet mode (<1024px): centered 2x2 grid that fits cleanly inside the 100svh horizontal panel
  if (embedded && isMobile && !prefersReducedMotion) {
    return (
      <div
        id="steps"
        aria-label="Get started in 4 easy steps"
        className="mx-auto w-full max-w-2xl px-4 py-2 text-center sm:px-6"
      >
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--sc-accent)] sm:text-[11px]">
          02 / 04 · HOW IT WORKS
        </p>
        <h2 className="mt-1 font-display text-lg font-medium leading-[1.1] tracking-[-0.025em] text-[var(--sc-ink)] sm:text-2xl">
          Get started in just 4 easy steps
        </h2>
        <p className="mx-auto mt-1 max-w-lg text-[11px] leading-relaxed text-[var(--sc-ink-soft)] sm:text-xs">
          Create your account, open your dashboard, settle via GCash or Maya, and launch your first
          LMS module. Tap any card to flip.
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2.5 text-left sm:mt-4 sm:gap-3">
          {STEP_CARDS.map((card, idx) => {
            const Icon = card.icon;
            const isOpen = mobileFlipped[idx];
            return (
              <div
                key={card.step}
                role="button"
                tabIndex={0}
                aria-label={`Step ${card.step}: ${card.title}. Tap to flip.`}
                onClick={() =>
                  setMobileFlipped((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setMobileFlipped((prev) => prev.map((v, i) => (i === idx ? !v : v)));
                  }
                }}
                style={{ perspective: 1000 }}
                className="relative h-[188px] w-full cursor-pointer select-none focus:outline-none focus-visible:rounded-[16px] focus-visible:ring-2 focus-visible:ring-[var(--sc-accent)] sm:h-[212px]"
              >
                <motion.div
                  animate={{ rotateY: isOpen ? 180 : 0 }}
                  transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                  style={{ transformStyle: 'preserve-3d' }}
                  className="relative h-full w-full"
                >
                  {/* Front: PCB Blueprint */}
                  <div
                    style={{ backfaceVisibility: 'hidden' }}
                    className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[16px] border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] p-3 shadow-[var(--sc-card-shadow)] sm:p-4"
                  >
                    <PanoramicPcbSlice index={idx} />
                    <div className="relative z-10 flex items-center justify-between">
                      <span className="font-mono text-[9px] font-medium tracking-[0.08em] text-[var(--sc-ink-muted)] sm:text-[10px]">
                        {card.modCode}
                      </span>
                      <span className="font-mono text-[9px] text-[var(--sc-accent)] sm:text-[10px]">
                        Tap to open
                      </span>
                    </div>
                    <div className="relative z-10 flex items-center justify-between">
                      <span
                        className="font-display text-4xl font-medium leading-none tracking-[-0.04em] sm:text-5xl"
                        style={{ color: 'transparent', WebkitTextStroke: '1.5px var(--sc-accent)' }}
                      >
                        {card.step}
                      </span>
                      <div className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)]/90 text-[var(--sc-ink)] sm:h-10 sm:w-10">
                        <Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                      </div>
                    </div>
                    <div className="relative z-10 border-t border-[var(--sc-hairline)] pt-2 sm:pt-2.5">
                      <p className="font-display text-sm font-medium text-[var(--sc-ink)] sm:text-base">
                        {card.title}
                      </p>
                      <p className="text-[11px] text-[var(--sc-ink-soft)] sm:text-xs">{card.subtitle}</p>
                    </div>
                  </div>

                  {/* Back: Open Step Card */}
                  <div
                    style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                    className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[16px] border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] p-3 shadow-[var(--sc-card-shadow)] sm:p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] text-[var(--sc-accent)] sm:h-8 sm:w-8">
                          <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                        </div>
                        <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-[var(--sc-accent)] sm:text-xs">
                          {card.step} / 04
                        </span>
                      </div>
                      <h3 className="mt-2 font-display text-sm font-medium leading-tight text-[var(--sc-ink)] sm:mt-2.5 sm:text-base">
                        {card.title}
                      </h3>
                      <p className="mt-0.5 text-[11px] leading-snug text-[var(--sc-ink-soft)] sm:text-xs">
                        {card.subtitle}
                      </p>
                    </div>

                    {/* Compact 1-row footer on phones (<640px) so cards never clip */}
                    <div className="sm:hidden">
                      {idx === 0 && (
                        <div className="flex items-center justify-between rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-raised)] p-1 text-[10px]">
                          <span className="rounded-[6px] bg-[var(--sc-accent)] px-2 py-0.5 font-medium text-[var(--sc-accent-ink)]">
                            Student
                          </span>
                          <span className="px-2 py-0.5 text-[var(--sc-ink-soft)]">Instructor</span>
                        </div>
                      )}
                      {idx === 1 && (
                        <div className="rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-raised)] px-2 py-1.5">
                          <div className="flex items-center justify-between text-[10px] text-[var(--sc-ink-soft)]">
                            <span>3 tracks</span>
                            <span className="font-mono font-medium text-[var(--sc-ink)]">68%</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--sc-hairline)]">
                            <div className="h-full w-[68%] rounded-full bg-[var(--sc-accent)]" />
                          </div>
                        </div>
                      )}
                      {idx === 2 && (
                        <div className="grid grid-cols-2 gap-1.5 text-center text-[10px] font-semibold text-white">
                          <span className="rounded-[6px] bg-[#007dfe] py-1">GCash</span>
                          <span className="rounded-[6px] bg-[#00b14f] py-1">Maya</span>
                        </div>
                      )}
                      {idx === 3 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartTrial();
                          }}
                          className="inline-flex h-7 w-full cursor-pointer items-center justify-center gap-1 rounded-[7px] bg-[var(--sc-accent)] px-2 text-[10px] font-medium text-[var(--sc-accent-ink)]"
                        >
                          <span>Start free trial</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {/* Full mini UI on >= sm (640px+) */}
                    <div className="hidden sm:block">
                      <StepMiniUi index={idx} onStartTrial={onStartTrial} />
                    </div>
                  </div>
                </motion.div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <section
      id="steps"
      data-sc-act="flow"
      aria-label="Get started in 4 easy steps"
      className={`relative bg-transparent ${embedded ? '' : 'border-b border-[var(--sc-hairline)]'}`}
    >
      {/* Standalone Responsive Sticky Scroll-Split + 3D Flip Stage */}
      {!prefersReducedMotion && (
        <div ref={trackRef} className="relative min-h-[210vh] lg:min-h-[240vh]">
          <div className="sticky top-14 flex min-h-[calc(100svh-3.5rem)] flex-col justify-center overflow-hidden py-4 lg:top-0 lg:h-[100svh] lg:max-h-[100svh] lg:py-5">
            <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
              {/* Compact header row */}
              <div className="flex flex-wrap items-end justify-between gap-3 lg:gap-6">
                <div className="max-w-2xl">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--sc-accent)] lg:text-xs">
                    04 / GET STARTED
                  </p>
                  <h2 className="mt-1 font-display text-[clamp(1.5rem,5vw,2.75rem)] font-medium leading-[1.08] tracking-[-0.025em] text-[var(--sc-ink)]">
                    Get started in just 4 easy steps
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--sc-ink-soft)] sm:text-sm">
                    Create your account, open your dashboard, settle via GCash or Maya if needed,
                    and launch your first LMS module.
                  </p>
                </div>

                {/* Subtle scroll-progress pill */}
                <div className="hidden flex-col items-end gap-2 sm:flex">
                  <div className="inline-flex items-center gap-2 rounded-full border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-3.5 py-1.5 font-mono text-[11px] tracking-[0.06em] text-[var(--sc-ink-soft)]">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--sc-accent)]" />
                    <span>Blueprint → Split → Flip</span>
                  </div>
                  <div className="h-1 w-40 overflow-hidden rounded-full bg-[var(--sc-hairline)]">
                    <motion.div
                      style={{ scaleX: progressScaleX }}
                      className="h-full w-full origin-left bg-[var(--sc-accent)]"
                    />
                  </div>
                </div>
              </div>

              {/* 4-Panel Panoramic PCB Blueprint -> Split -> 3D Flip Stage (2x2 on mobile, 4x1 on lg) */}
              <div className="mt-4 grid grid-cols-2 gap-3 px-1 lg:mt-5 lg:grid-cols-4 lg:gap-0 lg:px-4">
                {STEP_CARDS.map((card, idx) => (
                  <DesktopSplitCard
                    key={card.step}
                    card={card}
                    index={idx}
                    isMobile={isMobile}
                    scrollYProgress={activeProgress}
                    onStartTrial={onStartTrial}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* prefers-reduced-motion fallback: Static 2x2 card grid */}
      {prefersReducedMotion && (
      <div className="block">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--sc-accent)]">
            04 / GET STARTED
          </p>
          <h2 className="mt-2 font-display text-[clamp(1.75rem,5vw,2.5rem)] font-medium leading-[1.1] tracking-[-0.025em] text-[var(--sc-ink)]">
            Get started in just 4 easy steps
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--sc-ink-soft)] sm:text-base">
            Create your account, open your dashboard, settle via GCash or Maya if needed, and
            launch your first LMS module.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {STEP_CARDS.map((card, idx) => {
              const Icon = card.icon;
              return (
                <article
                  key={card.step}
                  className="flex flex-col justify-between gap-4 rounded-[16px] border-[1.5px] border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] p-5 shadow-[var(--sc-card-shadow)]"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] text-[var(--sc-accent)]">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <span className="font-mono text-xs font-medium tracking-[0.08em] text-[var(--sc-accent)]">
                        {card.step} / 04
                      </span>
                    </div>
                    <h3 className="mt-4 font-display text-lg font-medium text-[var(--sc-ink)]">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-xs text-[var(--sc-ink-soft)]">{card.subtitle}</p>
                  </div>

                  <StepMiniUi index={idx} onStartTrial={onStartTrial} />
                </article>
              );
            })}
          </div>
        </div>
      </div>
      )}
    </section>
  );
}
