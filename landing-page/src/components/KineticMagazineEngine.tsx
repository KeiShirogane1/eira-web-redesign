import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
  type MotionValue,
} from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { SafeImage } from './SafeImage';

/* ============================================================================
 * KineticMagazineEngine.tsx
 * High-movement luxury magazine brochure + video-like scroll motion engine
 * distilled from live inspections of belarosa-chalet.ch/en,
 * amandaleepeers.com, osos.webflow.io, and ui-skills.com/skills/frontend.
 *
 * Strict Guardrails:
 *   - Compositor-only GPU animations (transform, clipPath, opacity ONLY)
 *   - Spring-damped inertia: { stiffness: 80, damping: 24, mass: 0.35 }
 *   - Zero React setState inside scroll/rAF loops
 *   - Full prefers-reduced-motion static fallback
 *   - Rich Erovoutika dual-mode palette (ZERO violet/lavender, WCAG AA+):
 *       Obsidian #05070B | Marine Navy #07162E | Cobalt #0B2559 / #EFF6FF
 *       Arena Emerald #042F2E / #ECFDF5 | Sunlit Cream #FBF6EE | Stone #F5EFE6
 *       Gallery White #FFFFFF | Kinetic Orange #F05A1A | Cyan #38BDF8
 *       Robotics Blue #2563EB | Teal #0D9488 | Amber Gold #D97706
 * ========================================================================== */

const LUXURY_SPRING = { stiffness: 80, damping: 24, mass: 0.35 } as const;

export type MagazineTheme =
  | 'dark'
  | 'navy'
  | 'cobalt'
  | 'emerald'
  | 'light'
  | 'cream'
  | 'stone'
  | 'cobalt-light'
  | 'emerald-light'
  | 'ember';

export interface MagazineThemeTokens {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  hairline: string;
  gridLine: string;
  accent: string;
  accentText: string;
  secondary: string;
  isDark: boolean;
}

export const MAGAZINE_THEMES: Record<MagazineTheme, MagazineThemeTokens> = {
  dark: {
    bg: '#05070B',
    surface: '#0D1320',
    text: '#FFFFFF',
    muted: '#94A3B8',
    hairline: 'rgba(255, 255, 255, 0.14)',
    gridLine: 'rgba(56, 189, 248, 0.065)',
    accent: '#F05A1A',
    accentText: '#FF8A4C',
    secondary: '#38BDF8',
    isDark: true,
  },
  navy: {
    bg: '#07162E',
    surface: '#0E2347',
    text: '#F8FAFC',
    muted: '#94A3B8',
    hairline: 'rgba(148, 163, 184, 0.22)',
    gridLine: 'rgba(56, 189, 248, 0.075)',
    accent: '#F05A1A',
    accentText: '#FF8A4C',
    secondary: '#38BDF8',
    isDark: true,
  },
  cobalt: {
    bg: '#0B2559',
    surface: '#123273',
    text: '#F8FAFC',
    muted: '#BAE6FD',
    hairline: 'rgba(56, 189, 248, 0.24)',
    gridLine: 'rgba(56, 189, 248, 0.085)',
    accent: '#F05A1A',
    accentText: '#FF8A4C',
    secondary: '#38BDF8',
    isDark: true,
  },
  emerald: {
    bg: '#042F2E',
    surface: '#083F3D',
    text: '#ECFDF5',
    muted: '#99F6E4',
    hairline: 'rgba(45, 212, 191, 0.24)',
    gridLine: 'rgba(45, 212, 191, 0.08)',
    accent: '#F05A1A',
    accentText: '#FF8A4C',
    secondary: '#2DD4BF',
    isDark: true,
  },
  light: {
    bg: '#FFFFFF',
    surface: '#F7F7F5',
    text: '#05070B',
    muted: '#475569',
    hairline: 'rgba(5, 7, 11, 0.14)',
    gridLine: 'rgba(37, 99, 235, 0.055)',
    accent: '#F05A1A',
    accentText: '#C2410C',
    secondary: '#1D4ED8',
    isDark: false,
  },
  cream: {
    bg: '#FBF6EE',
    surface: '#FFFFFF',
    text: '#07162E',
    muted: '#475569',
    hairline: 'rgba(7, 22, 46, 0.15)',
    gridLine: 'rgba(217, 119, 6, 0.075)',
    accent: '#F05A1A',
    accentText: '#C2410C',
    secondary: '#1D4ED8',
    isDark: false,
  },
  stone: {
    bg: '#F5EFE6',
    surface: '#FBF6EE',
    text: '#07162E',
    muted: '#475569',
    hairline: 'rgba(7, 22, 46, 0.15)',
    gridLine: 'rgba(7, 22, 46, 0.055)',
    accent: '#F05A1A',
    accentText: '#C2410C',
    secondary: '#1D4ED8',
    isDark: false,
  },
  'cobalt-light': {
    bg: '#EFF6FF',
    surface: '#FFFFFF',
    text: '#0B2559',
    muted: '#334155',
    hairline: 'rgba(11, 37, 89, 0.16)',
    gridLine: 'rgba(37, 99, 235, 0.07)',
    accent: '#F05A1A',
    accentText: '#C2410C',
    secondary: '#1D4ED8',
    isDark: false,
  },
  'emerald-light': {
    bg: '#ECFDF5',
    surface: '#FFFFFF',
    text: '#042F2E',
    muted: '#115E59',
    hairline: 'rgba(4, 47, 46, 0.16)',
    gridLine: 'rgba(13, 148, 136, 0.075)',
    accent: '#F05A1A',
    accentText: '#C2410C',
    secondary: '#0F766E',
    isDark: false,
  },
  ember: {
    bg: '#F05A1A',
    surface: '#07162E',
    text: '#FFFFFF',
    muted: '#FFF7ED',
    hairline: 'rgba(7, 22, 46, 0.22)',
    gridLine: 'rgba(7, 22, 46, 0.07)',
    accent: '#07162E',
    accentText: '#07162E',
    secondary: '#FFFFFF',
    isDark: true,
  },
};

/** Ensure small white text on solid accent badges/buttons always passes WCAG AA (>= 5.0:1). */
function getHighContrastButtonBg(accentHex: string): string {
  const normalized = accentHex.toUpperCase();
  if (normalized === '#F05A1A') return '#C2410C';
  if (normalized === '#D97706') return '#B45309';
  if (normalized === '#0D9488') return '#0F766E';
  if (normalized === '#38BDF8') return '#0369A1';
  if (normalized === '#2563EB') return '#1D4ED8';
  return accentHex;
}

/** Ensure small text accents stay WCAG AA+ on light and dark backgrounds. */
function getSmallAccentTextColor(accentHex: string, palette: MagazineThemeTokens): string {
  const normalized = accentHex.toUpperCase();
  if (normalized === '#F05A1A') return palette.accentText;
  if (!palette.isDark) {
    if (normalized === '#D97706') return '#B45309';
    if (normalized === '#0D9488') return '#0F766E';
    if (normalized === '#38BDF8') return '#0369A1';
  } else {
    if (normalized === '#2563EB' || normalized === '#1D4ED8') return '#60A5FA';
    if (normalized === '#0D9488') return '#2DD4BF';
    if (normalized === '#D97706') return '#FBBF24';
  }
  return accentHex;
}

function resolveTheme(theme?: MagazineTheme, darkMode?: boolean, fallbackLight: MagazineTheme = 'cream', fallbackDark: MagazineTheme = 'navy'): MagazineThemeTokens {
  if (theme) return MAGAZINE_THEMES[theme];
  if (typeof darkMode === 'boolean') {
    return MAGAZINE_THEMES[darkMode ? fallbackDark : fallbackLight];
  }
  return MAGAZINE_THEMES[fallbackDark];
}

function getEditorialGridStyle(gridLine: string): React.CSSProperties {
  return {
    backgroundImage: `linear-gradient(to right, ${gridLine} 1px, transparent 1px), linear-gradient(to bottom, ${gridLine} 1px, transparent 1px)`,
    backgroundSize: '72px 72px',
  };
}

/**
 * Breakpoint detector that updates ONLY when crossing the breakpoint threshold
 * (never during scroll) so mobile (<768px) stays strictly 0px-overflow safe.
 */
function useMediaQueryMatch(query: string, defaultValue = true): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return defaultValue;
    }
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(query);
    const handleChange = () => setMatches(mql.matches);
    handleChange();
    mql.addEventListener('change', handleChange);
    return () => mql.removeEventListener('change', handleChange);
  }, [query]);

  return matches;
}

/* ============================================================================
 * 1. CurtainShutterReveal
 * Belarosa + OSOS-inspired dramatic architectural curtain/shutter wipe:
 *   - Expanding GPU clip-path aperture:
 *       inset(14% 6% 14% 6% round 36px) -> inset(0% 0% 0% 0% round 0px)
 *   - Twin opposing dark/light architectural shutter blades sweeping apart
 *   - Chapter index counter sliding smoothly across the seam as the slide opens
 *   - Inner content is immediately rendered (one-wave choreography, zero queue)
 *   - Reaches 100% open cleanly so anchor landings & content are unobstructed
 * ========================================================================== */

export type CurtainShutterVariant = 'aperture' | 'twin-shutter' | 'hybrid';

export interface CurtainShutterRevealProps {
  children: React.ReactNode;
  chapterIndex?: string;
  chapterLabel?: string;
  variant?: CurtainShutterVariant;
  theme?: MagazineTheme;
  shutterTheme?: MagazineTheme;
  darkMode?: boolean;
  accentColor?: string;
  className?: string;
  id?: string;
}

export const CurtainShutterReveal: React.FC<CurtainShutterRevealProps> = ({
  children,
  chapterIndex = '01',
  chapterLabel = 'EROVOUTIKA EDITORIAL',
  variant = 'hybrid',
  theme,
  shutterTheme,
  darkMode,
  accentColor = '#F05A1A',
  className = '',
  id,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReduced = Boolean(useReducedMotion());

  const stagePalette = resolveTheme(theme, darkMode, 'cream', 'navy');
  const outerPalette = shutterTheme
    ? MAGAZINE_THEMES[shutterTheme]
    : stagePalette.isDark
      ? MAGAZINE_THEMES.cream
      : MAGAZINE_THEMES.navy;

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start 0.96', 'start 0.18'],
  });

  const smoothProgress = useSpring(scrollYProgress, LUXURY_SPRING);

  // Expanding GPU clip-path aperture (Belarosa/OSOS luxury magazine portal)
  const clipPath = useTransform(smoothProgress, (p): string => {
    const t = Math.min(1, Math.max(0, p));
    const verticalInset = (14 * (1 - t)).toFixed(2);
    const horizontalInset = (6 * (1 - t)).toFixed(2);
    const radius = (36 * (1 - t)).toFixed(1);
    return `inset(${verticalInset}% ${horizontalInset}% ${verticalInset}% ${horizontalInset}% round ${radius}px)`;
  });

  // Subtle scale-settle on revealed stage (zero nested fade queue)
  const stageScale = useTransform(smoothProgress, [0, 1], [0.95, 1]);

  // Twin opposing architectural shutter blades sweeping cleanly off-screen
  const leftShutterX = useTransform(smoothProgress, [0, 0.88], ['0%', '-104%']);
  const rightShutterX = useTransform(smoothProgress, [0, 0.88], ['0%', '104%']);
  const shutterOpacity = useTransform(smoothProgress, [0, 0.72, 0.94], [1, 1, 0]);

  // Chapter index counter sliding across the opening seam
  const seamCounterX = useTransform(smoothProgress, [0, 0.78], ['-18%', '36%']);
  const seamCounterOpacity = useTransform(smoothProgress, [0, 0.15, 0.62, 0.84], [0.92, 1, 0.88, 0]);
  const seamLineScaleY = useTransform(smoothProgress, [0, 0.75], [1, 0]);

  const showAperture = !prefersReduced && (variant === 'aperture' || variant === 'hybrid');
  const showShutters = !prefersReduced && (variant === 'twin-shutter' || variant === 'hybrid');

  return (
    <div
      ref={containerRef}
      id={id}
      style={{ backgroundColor: outerPalette.bg }}
      className={`relative w-full overflow-x-clip ${className}`}
    >
      {/* Revealed Content Aperture */}
      <motion.div
        style={{
          backgroundColor: stagePalette.bg,
          color: stagePalette.text,
          ...(showAperture ? { clipPath, scale: stageScale } : undefined),
        }}
        className="relative z-10 w-full will-change-transform"
      >
        {children}
      </motion.div>

      {/* Twin Opposing Architectural Shutter Blades + Seam Chapter Counter */}
      {showShutters && (
        <motion.div
          aria-hidden="true"
          style={{ opacity: shutterOpacity }}
          className="pointer-events-none select-none absolute inset-0 z-20 overflow-hidden"
        >
          {/* Left Shutter Blade */}
          <motion.div
            style={{
              x: leftShutterX,
              backgroundColor: outerPalette.bg,
              borderColor: accentColor,
            }}
            className="absolute inset-y-0 left-0 w-[50.5%] border-r-2 will-change-transform"
          >
            <div
              className="absolute inset-0 opacity-70"
              style={getEditorialGridStyle(outerPalette.gridLine)}
            />
            <div className="absolute right-5 top-8 hidden sm:flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em]">
              <span style={{ color: outerPalette.muted }}>CH · {chapterIndex}</span>
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: accentColor }}
              />
            </div>
          </motion.div>

          {/* Right Shutter Blade */}
          <motion.div
            style={{
              x: rightShutterX,
              backgroundColor: outerPalette.bg,
              borderColor: accentColor,
            }}
            className="absolute inset-y-0 right-0 w-[50.5%] border-l-2 will-change-transform"
          >
            <div
              className="absolute inset-0 opacity-70"
              style={getEditorialGridStyle(outerPalette.gridLine)}
            />
            <div className="absolute left-5 top-8 hidden sm:flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em]">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: outerPalette.secondary }}
              />
              <span style={{ color: outerPalette.muted }}>{chapterLabel}</span>
            </div>
          </motion.div>

          {/* Vertical Kinetic Orange Seam Hairline */}
          <motion.div
            style={{
              scaleY: seamLineScaleY,
              backgroundColor: accentColor,
            }}
            className="absolute left-1/2 top-0 bottom-0 w-[2px] -translate-x-1/2 origin-center will-change-transform"
          />

          {/* Chapter Index Counter Sliding Across the Opening Seam (320px safe) */}
          <motion.div
            style={{
              x: seamCounterX,
              opacity: seamCounterOpacity,
              backgroundColor: stagePalette.bg,
              borderColor: accentColor,
              color: stagePalette.text,
            }}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex max-w-[calc(100%-1.5rem)] items-center gap-2.5 sm:gap-3 border px-3 py-2 sm:px-6 sm:py-3.5 shadow-[0_18px_40px_rgba(5,7,11,0.32)] will-change-transform"
          >
            <span
              style={{ color: accentColor }}
              className="font-display text-2xl sm:text-5xl font-bold leading-none tracking-[-0.04em] tabular-nums shrink-0"
            >
              {chapterIndex}
            </span>
            <span
              style={{ backgroundColor: stagePalette.hairline }}
              className="h-6 sm:h-7 w-px shrink-0"
            />
            <span className="font-mono text-[9px] min-[375px]:text-[10px] sm:text-xs uppercase tracking-[0.11em] sm:tracking-[0.16em] truncate">
              {chapterLabel}
            </span>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
};

/* ============================================================================
 * 2. OpposingSplitHeadline
 * Amandaleepeers + OSOS-inspired kinetic multi-line display typography:
 *   - Odd lines (0, 2, 4...) glide LEFT  (+110px -> -70px desktop)
 *   - Even lines (1, 3, 5...) glide RIGHT (-110px -> +70px desktop)
 *   - Automatically scales travel cleanly on mobile (<768px) inside an
 *     overflow-x-clip container so 390px screens have 0px horizontal overflow
 *   - Optional #F05A1A accent highlight & OSOS hollow-stroke contrast line
 * ========================================================================== */

export interface SplitHeadlineLine {
  text: string;
  accent?: boolean;
  outline?: boolean;
  align?: 'left' | 'center' | 'right';
}

export interface OpposingSplitHeadlineProps {
  lines: Array<string | SplitHeadlineLine>;
  as?: 'h1' | 'h2' | 'h3' | 'div';
  theme?: MagazineTheme;
  darkMode?: boolean;
  accentColor?: string;
  travelPx?: number;
  startAtTop?: boolean;
  eyebrow?: string;
  eyebrowIndex?: string;
  className?: string;
  lineClassName?: string;
}

interface OpposingLineRowProps {
  item: SplitHeadlineLine;
  index: number;
  progress: MotionValue<number>;
  isDesktop: boolean;
  isSmallPhone: boolean;
  prefersReduced: boolean;
  desktopStart: number;
  desktopEnd: number;
  startAtTop: boolean;
  accentColor: string;
  textColor: string;
  lineClassName: string;
}

const OpposingLineRow: React.FC<OpposingLineRowProps> = ({
  item,
  index,
  progress,
  isDesktop,
  isSmallPhone,
  prefersReduced,
  desktopStart,
  desktopEnd,
  startAtTop,
  accentColor,
  textColor,
  lineClassName,
}) => {
  const isOddLine = index % 2 === 0; // Line 1 (index 0), Line 3 (index 2) glide LEFT
  const travel = isDesktop
    ? desktopStart
    : isSmallPhone
      ? Math.min(12, Math.round(desktopStart * 0.12))
      : Math.round(desktopStart * 0.24);
  const centerEnd = isDesktop
    ? desktopEnd
    : isSmallPhone
      ? Math.min(8, Math.round(desktopEnd * 0.12))
      : Math.round(desktopEnd * 0.24);
  const align = item.align ?? 'left';

  // For above-the-fold Hero (startAtTop), rest at 0px on Frame 1 (y = 0) and
  // split smoothly in opposing directions the instant scrolling begins.
  // Otherwise keep left-aligned travel non-negative (+travel -> 0 / 0 -> +travel)
  // so leading characters are never clipped.
  let fromX: number;
  let toX: number;
  if (startAtTop) {
    fromX = 0;
    toX = isOddLine ? -Math.round(travel * 0.55) : Math.round(travel * 0.65);
  } else if (align === 'center') {
    fromX = isOddLine ? travel : -travel;
    toX = isOddLine ? -centerEnd : centerEnd;
  } else if (align === 'right') {
    fromX = isOddLine ? 0 : -travel;
    toX = isOddLine ? -travel : 0;
  } else {
    fromX = isOddLine ? travel : 0;
    toX = isOddLine ? 0 : travel;
  }

  const x = useTransform(progress, [0, 1], [fromX, toX]);

  const alignClass =
    align === 'center'
      ? 'text-center'
      : align === 'right'
        ? 'text-right'
        : 'text-left';

  const colorStyle: React.CSSProperties = item.outline
    ? {
        color: 'transparent',
        WebkitTextStroke: `1.5px ${item.accent ? accentColor : textColor}`,
      }
    : {
        color: item.accent ? accentColor : textColor,
      };

  return (
    <motion.span
      style={prefersReduced ? colorStyle : { ...colorStyle, x }}
      className={`block font-display font-semibold leading-[0.98] tracking-[-0.036em] text-balance will-change-transform ${alignClass} ${lineClassName}`}
    >
      {item.text}
    </motion.span>
  );
};

export const OpposingSplitHeadline: React.FC<OpposingSplitHeadlineProps> = ({
  lines,
  as = 'h2',
  theme,
  darkMode,
  accentColor = '#F05A1A',
  travelPx = 110,
  startAtTop = false,
  eyebrow,
  eyebrowIndex,
  className = '',
  lineClassName = 'text-[clamp(1.75rem,6.2vw,5.4rem)]',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReduced = Boolean(useReducedMotion());
  const isDesktop = useMediaQueryMatch('(min-width: 768px)', true);
  const isSmallPhone = useMediaQueryMatch('(max-width: 639px)', false);
  const palette = resolveTheme(theme, darkMode, 'cream', 'navy');

  const { scrollYProgress: elementScrollProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });
  const { scrollY } = useScroll();
  const topScrollProgress = useTransform(scrollY, [0, 520], [0, 1], { clamp: true });
  const smoothProgress = useSpring(
    startAtTop ? topScrollProgress : elementScrollProgress,
    LUXURY_SPRING,
  );

  const endPx = Math.round(travelPx * (70 / 110));
  const eyebrowAccent = getSmallAccentTextColor(accentColor, palette);
  const normalizedLines: SplitHeadlineLine[] = lines.map((entry) =>
    typeof entry === 'string' ? { text: entry } : entry,
  );

  const Tag = as;

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {(eyebrow || eyebrowIndex) && (
        <div className="mb-4 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.16em]">
          {eyebrowIndex && (
            <span
              style={{ color: eyebrowAccent }}
              className="font-semibold tabular-nums shrink-0"
            >
              {eyebrowIndex}
            </span>
          )}
          {eyebrowIndex && eyebrow && (
            <span
              style={{ backgroundColor: palette.hairline }}
              className="h-3.5 w-px shrink-0"
              aria-hidden="true"
            />
          )}
          {eyebrow && (
            <span style={{ color: palette.muted }}>{eyebrow}</span>
          )}
        </div>
      )}

      <Tag className="flex flex-col gap-1 sm:gap-1.5">
        {normalizedLines.map((line, idx) => (
          <OpposingLineRow
            key={`${line.text}-${idx}`}
            item={line}
            index={idx}
            progress={smoothProgress}
            isDesktop={isDesktop}
            isSmallPhone={isSmallPhone}
            prefersReduced={prefersReduced}
            desktopStart={travelPx}
            desktopEnd={endPx}
            startAtTop={startAtTop}
            accentColor={accentColor}
            textColor={palette.text}
            lineClassName={lineClassName}
          />
        ))}
      </Tag>
    </div>
  );
};

/* ============================================================================
 * 3. MagazineBrochureSpread
 * Osos + Amandaleepeers-inspired interactive asymmetric editorial brochure:
 *   - Contrasting vertical parallax speeds per card slot:
 *       [-95px, +115px, -60px, +85px] (opposing trajectories!)
 *   - Subtle scroll-linked tilts (-3.5deg -> +2deg) on desktop
 *   - Dynamic image inner-zoom (scale: 1.18 -> 1.0) + vertical portal drift
 *   - Zero bare captions under images (structured card body separated cleanly)
 * ========================================================================== */

export interface BrochureFeatureCard {
  id?: string;
  tag: string;
  index: string;
  title: string;
  subtitle: string;
  metric: string;
  imageSrc?: string;
  imageAlt?: string;
  accentColor?: string;
  badge?: string;
  onClick?: () => void;
  ctaLabel?: string;
}

export interface MagazineBrochureSpreadProps {
  cards: BrochureFeatureCard[];
  theme?: MagazineTheme;
  darkMode?: boolean;
  eyebrow?: string;
  heading?: string;
  subheading?: string;
  wide?: boolean;
  className?: string;
  id?: string;
}

const DEFAULT_CARD_ACCENTS = ['#F05A1A', '#2563EB', '#0D9488', '#D97706'] as const;

interface CardKineticProfile {
  yStart: number;
  yEnd: number;
  rotStart: number;
  rotEnd: number;
  colSpanClass: string;
  offsetClass: string;
}

const BROCHURE_SLOT_PROFILES: CardKineticProfile[] = [
  {
    yStart: 95,
    yEnd: -95,
    rotStart: -3.5,
    rotEnd: 2.0,
    colSpanClass: 'lg:col-span-7',
    offsetClass: 'lg:mt-0',
  },
  {
    yStart: -115,
    yEnd: 115,
    rotStart: 3.2,
    rotEnd: -2.0,
    colSpanClass: 'lg:col-span-5',
    offsetClass: 'lg:mt-20',
  },
  {
    yStart: 60,
    yEnd: -60,
    rotStart: -2.6,
    rotEnd: 1.8,
    colSpanClass: 'lg:col-span-5',
    offsetClass: 'lg:-mt-6',
  },
  {
    yStart: -85,
    yEnd: 85,
    rotStart: 2.8,
    rotEnd: -1.8,
    colSpanClass: 'lg:col-span-7',
    offsetClass: 'lg:mt-14',
  },
];

interface BrochureSpreadCardItemProps {
  card: BrochureFeatureCard;
  slotIndex: number;
  progress: MotionValue<number>;
  palette: MagazineThemeTokens;
  isDesktop: boolean;
  prefersReduced: boolean;
}

const BrochureSpreadCardItem: React.FC<BrochureSpreadCardItemProps> = ({
  card,
  slotIndex,
  progress,
  palette,
  isDesktop,
  prefersReduced,
}) => {
  const profile = BROCHURE_SLOT_PROFILES[slotIndex % BROCHURE_SLOT_PROFILES.length];
  const cardAccent =
    card.accentColor ?? DEFAULT_CARD_ACCENTS[slotIndex % DEFAULT_CARD_ACCENTS.length];
  const badgeButtonBg = getHighContrastButtonBg(cardAccent);
  const numeralAccent = getSmallAccentTextColor(cardAccent, palette);
  const isPoster = Boolean(card.imageSrc?.includes('/posters/'));

  const y = useTransform(
    progress,
    [0, 1],
    isDesktop
      ? [profile.yStart, profile.yEnd]
      : [Math.round(profile.yStart * 0.16), Math.round(profile.yEnd * 0.16)],
  );
  const rotate = useTransform(
    progress,
    [0, 1],
    isDesktop ? [profile.rotStart, profile.rotEnd] : [0, 0],
  );
  const imageScale = useTransform(
    progress,
    [0, 0.55, 1],
    isPoster ? [1.08, 1.04, 1.0] : [1.18, 1.06, 1.0],
  );
  const imageY = useTransform(progress, [0, 1], isPoster ? ['-2%', '2%'] : ['-6%', '6%']);

  return (
    <motion.article
      style={{
        backgroundColor: palette.surface,
        borderColor: palette.hairline,
        ...(prefersReduced ? undefined : { y, rotate }),
      }}
      className={`group relative flex flex-col border transition-colors duration-150 ease-out will-change-transform ${profile.colSpanClass} ${profile.offsetClass}`}
    >
      {/* Top Vivid Editorial Accent Bar */}
      <div
        className="h-[3px] w-full shrink-0"
        style={{ backgroundColor: cardAccent }}
        aria-hidden="true"
      />

      {/* Editorial Header Ledger (Index + Tag + Optional Credential Stamp) */}
      <div
        style={{ borderColor: palette.hairline }}
        className="flex items-center justify-between gap-3 border-b px-5 py-3.5 sm:px-6"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            style={{ color: numeralAccent }}
            className="font-display text-lg font-bold tracking-[-0.03em] tabular-nums shrink-0"
          >
            {card.index}
          </span>
          <span
            style={{ backgroundColor: palette.hairline }}
            className="h-3.5 w-px shrink-0"
            aria-hidden="true"
          />
          <span
            style={{ color: palette.muted }}
            className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.15em] truncate"
          >
            {card.tag}
          </span>
        </div>

        {card.badge && (
          <span
            style={{
              backgroundColor: badgeButtonBg,
              color: '#FFFFFF',
            }}
            className="shrink-0 px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.14em]"
          >
            {card.badge}
          </span>
        )}
      </div>

      {/* Dynamic Portal Media Window (scale: 1.18 -> 1.0 + inner parallax) */}
      {card.imageSrc && (
        <div className="relative aspect-[16/10] w-full overflow-hidden">
          <motion.div
            style={prefersReduced ? undefined : { scale: imageScale, y: imageY }}
            className="h-full w-full will-change-transform"
          >
            <SafeImage
              src={card.imageSrc}
              alt={card.imageAlt || card.title}
              className={`h-full w-full object-cover ${isPoster ? 'object-[50%_84%]' : 'object-center'}`}
            />
          </motion.div>
        </div>
      )}

      {/* Structured Editorial Content Body */}
      <div className="flex flex-1 flex-col justify-between p-5 sm:p-7">
        <div>
          <h3
            style={{ color: palette.text }}
            className="font-display text-xl sm:text-2xl lg:text-[1.7rem] font-semibold leading-[1.12] tracking-[-0.028em] text-balance"
          >
            {card.title}
          </h3>
          <p
            style={{ color: palette.muted }}
            className="mt-3 text-sm sm:text-[15px] leading-relaxed text-pretty"
          >
            {card.subtitle}
          </p>
        </div>

        <div
          style={{ borderColor: palette.hairline }}
          className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: cardAccent }}
              aria-hidden="true"
            />
            <span
              style={{ color: palette.text }}
              className="font-mono text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.1em] tabular-nums truncate"
            >
              {card.metric}
            </span>
          </div>

          {card.onClick && (
            <button
              type="button"
              onClick={card.onClick}
              style={{
                backgroundColor: badgeButtonBg,
                color: '#FFFFFF',
              }}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 px-3.5 sm:px-4 text-xs font-semibold uppercase tracking-[0.1em] transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F05A1A]"
            >
              <span>{card.ctaLabel ?? 'View Details'}</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </motion.article>
  );
};

export const MagazineBrochureSpread: React.FC<MagazineBrochureSpreadProps> = ({
  cards,
  theme,
  darkMode,
  eyebrow,
  heading,
  subheading,
  wide = false,
  className = '',
  id,
}) => {
  const spreadRef = useRef<HTMLDivElement>(null);
  const prefersReduced = Boolean(useReducedMotion());
  const isDesktop = useMediaQueryMatch('(min-width: 1024px)', true);
  const palette = resolveTheme(theme, darkMode, 'cream', 'navy');

  const { scrollYProgress } = useScroll({
    target: spreadRef,
    offset: ['start end', 'end start'],
  });
  const smoothProgress = useSpring(scrollYProgress, LUXURY_SPRING);

  return (
    <div
      ref={spreadRef}
      id={id}
      style={{ backgroundColor: palette.bg, color: palette.text }}
      className={`relative w-full overflow-x-clip py-14 sm:py-16 md:py-24 ${className}`}
    >
      <div
        className={`mx-auto w-full ${
          wide ? 'max-w-[1440px]' : 'max-w-[1280px]'
        } px-4 min-[375px]:px-5 sm:px-8 lg:px-12`}
      >
        {(eyebrow || heading || subheading) && (
          <div className="mb-10 sm:mb-12 md:mb-16 max-w-3xl">
            {eyebrow && (
              <p
                style={{ color: palette.accentText }}
                className="font-mono text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.15em] sm:tracking-[0.16em]"
              >
                {eyebrow}
              </p>
            )}
            {heading && (
              <h2
                style={{ color: palette.text }}
                className="mt-2.5 font-display text-[clamp(1.6rem,4.4vw,3.35rem)] font-semibold leading-[1.06] tracking-[-0.03em] text-balance"
              >
                {heading}
              </h2>
            )}
            {subheading && (
              <p
                style={{ color: palette.muted }}
                className="mt-4 max-w-2xl text-sm sm:text-base leading-relaxed text-pretty"
              >
                {subheading}
              </p>
            )}
          </div>
        )}

        {/* Asymmetric Overlapping Multi-Column Magazine Grid */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-x-10 lg:gap-y-16 lg:py-12">
          {cards.map((card, idx) => (
            <BrochureSpreadCardItem
              key={card.id ?? `${card.index}-${card.title}-${idx}`}
              card={card}
              slotIndex={idx}
              progress={smoothProgress}
              palette={palette}
              isDesktop={isDesktop}
              prefersReduced={prefersReduced}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. HorizontalEditorialReel
 * Tall pinned desktop scroll runway (lg:min-h-[260vh], h-dvh sticky viewport;
 * clean snap-scroll cards on mobile/tablet) converting vertical scrolling into
 * a sweeping horizontal luxury magazine brochure gallery (x: 3% -> -60%) with:
 *   - Live scroll progress hairline bar (GPU scaleX)
 *   - Large editorial spread numerals (01..06)
 *   - Internal image counter-parallax (x: -10% -> +10%, scale 1.18) inside frames
 *   - Verified Philippine Erovoutika defaults (zero fabricated stats)
 * ========================================================================== */

export interface EditorialReelItem {
  id?: string;
  index?: string;
  tag: string;
  title: string;
  subtitle: string;
  metric: string;
  imageSrc: string;
  imageAlt: string;
  accentColor?: string;
  locationOrCode?: string;
}

export interface HorizontalEditorialReelProps {
  items?: EditorialReelItem[];
  eyebrow?: string;
  heading?: string;
  subheading?: string;
  theme?: MagazineTheme;
  darkMode?: boolean;
  wide?: boolean;
  className?: string;
  id?: string;
}

const assetBase = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
  ? import.meta.env.BASE_URL
  : '/';

export const DEFAULT_EROVOUTIKA_REEL_ITEMS: EditorialReelItem[] = [
  {
    id: 'heritage',
    index: '01',
    tag: 'ENGINEERING HERITAGE',
    title: '25+ Years Pioneering Philippine Robotics Labs',
    subtitle:
      'Engineered in Makati and deployed nationwide—replacing slide-only theory with physical microcontroller benches, industrial sensors, and real actuators.',
    metric: '25+ YEARS · MAKATI, PH',
    imageSrc: 'https://eira.erovoutika.ph/hero/erovoutika-booth.jpg',
    imageAlt: 'Erovoutika hardware laboratory and engineering exhibition bench',
    accentColor: '#F05A1A',
    locationOrCode: 'EST. PHILIPPINES',
  },
  {
    id: 'soccer-arena',
    index: '02',
    tag: 'eROBOLUTION & CRABS ARENAS',
    title: 'Autonomous Robot Soccer & National Tracks',
    subtitle:
      'Student engineering squads program, calibrate, and compete on live autonomous soccer pitches and speed tracks across Luzon, Visayas, and Mindanao.',
    metric: '20+ COMPETITION CATEGORIES',
    imageSrc: `${assetBase}posters/e-robot-soccer-poster.webp`,
    imageAlt: 'Erovoutika E-Robot Soccer autonomous competition arena',
    accentColor: '#2563EB',
    locationOrCode: 'LIVE ARENA',
  },
  {
    id: 'embedded-labs',
    index: '03',
    tag: 'HANDS-ON WORKBENCHES',
    title: '56,000+ Learners Building Real Electronics',
    subtitle:
      'From wiring custom motor drivers to tuning PID loops, learners train alongside 170+ practicing instructors on competition-grade hardware kits.',
    metric: '56,000+ LEARNERS · 170+ INSTRUCTORS',
    imageSrc: 'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
    imageAlt: 'Microcontroller and embedded electronics hardware workbench at EIRA',
    accentColor: '#0D9488',
    locationOrCode: 'HARDWARE BENCH',
  },
  {
    id: 'sumo-dohyo',
    index: '04',
    tag: 'AUTONOMOUS COMBAT',
    title: 'E-Sumo Precision Blades & High-Torque Chassis',
    subtitle:
      'Machined wedges, ultrasonic opponent detection, and edge-ring Tawara recovery built and stress-tested for national sumo robotics tournaments.',
    metric: 'AUTONOMOUS DOHYO ENGINEERING',
    imageSrc: `${assetBase}posters/e-sumo-poster.webp`,
    imageAlt: 'Erovoutika E-Sumo autonomous robot combat ring',
    accentColor: '#D97706',
    locationOrCode: 'E-SUMO RING',
  },
  {
    id: 'accreditations',
    index: '05',
    tag: 'VERIFIED CREDENTIALS',
    title: 'CompTIA Authorized & PRC Accredited CPD',
    subtitle:
      'Official CompTIA Authorized Training Partner and PRC Accredited CPD Provider bridging student certifications with licensed engineering careers.',
    metric: 'COMPTIA · PRC CPD ECE-2022-014',
    imageSrc: 'https://eira.erovoutika.ph/hero/robotics-humanoid.jpg',
    imageAlt: 'Humanoid robotics calibration and certification session at EIRA',
    accentColor: '#38BDF8',
    locationOrCode: 'ECE-2022-014',
  },
  {
    id: 'school-network',
    index: '06',
    tag: 'NATIONWIDE NETWORK',
    title: '61 Partner Schools & Autonomous Labyrinth Labs',
    subtitle:
      'Connecting universities, technical colleges, and industry sponsors across the Philippines with ultrasonic maze navigation and robotics competitions.',
    metric: '61 PARTNER SCHOOLS NATIONWIDE',
    imageSrc: `${assetBase}posters/ero-mazebot-poster.webp`,
    imageAlt: 'Ero-MazeBot autonomous ultrasonic labyrinth arena',
    accentColor: '#F05A1A',
    locationOrCode: 'LUZON · VISAYAS · MINDANAO',
  },
];

interface DesktopReelFrameProps {
  item: EditorialReelItem;
  idx: number;
  progress: MotionValue<number>;
  palette: MagazineThemeTokens;
  prefersReduced: boolean;
}

const DesktopReelFrame: React.FC<DesktopReelFrameProps> = ({
  item,
  idx,
  progress,
  palette,
  prefersReduced,
}) => {
  const spreadNum = item.index ?? String(idx + 1).padStart(2, '0');
  const frameAccent = item.accentColor ?? DEFAULT_CARD_ACCENTS[idx % DEFAULT_CARD_ACCENTS.length];
  const readableNumAccent = getSmallAccentTextColor(frameAccent, palette);
  const isPoster = item.imageSrc.includes('/posters/');

  // Internal image counter-parallax: posters use gentler scale & lower focal point
  // so 3D arenas fill cleanly without half-sliced baked poster header text.
  const imgX = useTransform(progress, [0, 1], isPoster ? ['-4%', '4%'] : ['-10%', '10%']);
  const imgScale = isPoster ? 1.08 : 1.18;

  return (
    <article
      style={{
        backgroundColor: palette.surface,
        borderColor: palette.hairline,
      }}
      className="relative flex w-[clamp(22rem,34vw,30rem)] shrink-0 flex-col border overflow-hidden"
    >
      {/* Top Vivid Color Rule */}
      <div
        className="h-[3px] w-full shrink-0"
        style={{ backgroundColor: frameAccent }}
        aria-hidden="true"
      />

      {/* Top Editorial Spread Numeral & Metadata Bar */}
      <div
        style={{ borderColor: palette.hairline }}
        className="flex items-end justify-between gap-3 border-b px-5 py-2.5"
      >
        <div className="flex items-baseline gap-3 min-w-0">
          <span
            style={{ color: readableNumAccent }}
            className="font-display text-3xl xl:text-4xl font-bold leading-none tracking-[-0.045em] tabular-nums shrink-0"
          >
            {spreadNum}
          </span>
          <span
            style={{ color: palette.muted }}
            className="font-mono text-[10px] uppercase tracking-[0.16em] truncate"
          >
            {item.tag}
          </span>
        </div>

        {item.locationOrCode && (
          <span
            style={{
              color: palette.text,
              borderColor: palette.hairline,
            }}
            className="shrink-0 border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] tabular-nums"
          >
            {item.locationOrCode}
          </span>
        )}
      </div>

      {/* Compact Media Window sized cleanly for 1440x900 sticky viewport (cardBottom <= 815px) */}
      <div className="relative h-[185px] xl:h-[205px] w-full shrink-0 overflow-hidden">
        <motion.div
          style={prefersReduced ? undefined : { x: imgX, scale: imgScale }}
          className="h-full w-full will-change-transform"
        >
          <SafeImage
            src={item.imageSrc}
            alt={item.imageAlt}
            className={`h-full w-full object-cover ${isPoster ? 'object-[50%_84%]' : 'object-center'}`}
          />
        </motion.div>
      </div>

      {/* Editorial Story & Verified Credential Footer */}
      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <h3
            style={{ color: palette.text }}
            className="font-display text-lg xl:text-[1.32rem] font-semibold leading-[1.14] tracking-[-0.024em] text-balance line-clamp-2"
          >
            {item.title}
          </h3>
          <p
            style={{ color: palette.muted }}
            className="mt-2 text-xs xl:text-[13px] leading-relaxed text-pretty line-clamp-2"
          >
            {item.subtitle}
          </p>
        </div>

        <div
          style={{ borderColor: palette.hairline }}
          className="mt-3.5 flex items-center gap-2.5 border-t pt-3 font-mono text-[10px] xl:text-[11px] font-semibold uppercase tracking-[0.11em] tabular-nums"
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: frameAccent }}
            aria-hidden="true"
          />
          <span style={{ color: palette.text }}>{item.metric}</span>
        </div>
      </div>
    </article>
  );
};

interface ReelSpreadPipProps {
  label: string;
  idx: number;
  total: number;
  progress: MotionValue<number>;
  accentColor: string;
  prefersReduced: boolean;
}

const ReelSpreadPip: React.FC<ReelSpreadPipProps> = ({
  label,
  idx,
  total,
  progress,
  accentColor,
  prefersReduced,
}) => {
  const center = total > 1 ? idx / (total - 1) : 0;
  const radius = total > 1 ? 0.85 / (total - 1) : 1;
  const lo = Math.max(0, center - radius);
  const hi = Math.min(1, center + radius);

  const opacity = useTransform(progress, (p): number => {
    if (p <= lo || p >= hi) return 0.38;
    const dist = Math.abs(p - center) / Math.max(0.001, radius);
    return 1 - dist * 0.62;
  });

  const scale = useTransform(progress, (p): number => {
    if (p <= lo || p >= hi) return 0.94;
    const dist = Math.abs(p - center) / Math.max(0.001, radius);
    return 1.12 - dist * 0.18;
  });

  return (
    <motion.span
      style={
        prefersReduced
          ? { color: idx === 0 ? accentColor : undefined, opacity: idx === 0 ? 1 : 0.65 }
          : { opacity, scale, color: accentColor }
      }
      className="inline-block font-semibold will-change-transform"
    >
      {label}
    </motion.span>
  );
};

export const HorizontalEditorialReel: React.FC<HorizontalEditorialReelProps> = ({
  items = DEFAULT_EROVOUTIKA_REEL_ITEMS,
  eyebrow = 'EROVOUTIKA MAGAZINE ARCHIVE · 01 — 06',
  heading = 'Inside Philippine robotics, arenas, and accredited labs',
  subheading = 'Scroll down to sweep across six verified chapters of Erovoutika hardware, national competitions, and CompTIA & PRC credentials.',
  theme,
  darkMode,
  wide = false,
  className = '',
  id,
}) => {
  const runwayRef = useRef<HTMLElement>(null);
  const prefersReduced = Boolean(useReducedMotion());
  const palette = resolveTheme(theme, darkMode, 'cobalt-light', 'cobalt');

  const { scrollYProgress } = useScroll({
    target: runwayRef,
    offset: ['start start', 'end end'],
  });
  const smoothProgress = useSpring(scrollYProgress, LUXURY_SPRING);

  // Convert vertical scroll into sweeping horizontal luxury magazine brochure glide
  const endOffsetPercent = items.length >= 6 ? -60 : -Math.max(36, (items.length - 1) * 14);
  const trackX = useTransform(smoothProgress, [0, 1], ['3%', `${endOffsetPercent}%`]);

  // Live spread numeral readout driven directly by MotionValue (ZERO React re-renders!)
  const activeSpreadReadout = useTransform(smoothProgress, (p): string => {
    const clamped = Math.min(0.999, Math.max(0, p));
    const num = Math.min(items.length, Math.floor(clamped * items.length) + 1);
    return String(num).padStart(2, '0');
  });

  const totalLabel = String(items.length).padStart(2, '0');
  const usePinnedRunway = !prefersReduced;

  return (
    <section
      ref={runwayRef}
      id={id}
      style={{
        backgroundColor: palette.bg,
        color: palette.text,
      }}
      className={`relative w-full overflow-x-clip ${
        usePinnedRunway ? 'lg:min-h-[260vh]' : ''
      } ${className}`}
    >
      {/* Subtle Architectural Blueprint Grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 z-0 opacity-75"
        style={getEditorialGridStyle(palette.gridLine)}
      />

      {/* DESKTOP (lg+): Pinned Full-Viewport Horizontal Brochure Stage (h-dvh) */}
      <div
        className={`relative z-10 hidden lg:flex lg:flex-col lg:justify-between ${
          usePinnedRunway
            ? 'lg:sticky lg:top-0 lg:h-dvh lg:overflow-hidden'
            : 'lg:py-20'
        }`}
      >
        {/* Top Editorial Masthead + Axis Cue (compact rhythm so cardBottom <= 815px at 1440x900) */}
        <div
          className={`mx-auto w-full ${
            wide ? 'max-w-[1440px]' : 'max-w-[1280px]'
          } px-12 pt-16 pb-3`}
        >
          <div
            style={{ borderColor: palette.hairline }}
            className="flex items-end justify-between gap-8 border-b pb-3.5"
          >
            <div className="max-w-2xl">
              <p
                style={{ color: palette.accentText }}
                className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em]"
              >
                {eyebrow}
              </p>
              <h2
                style={{ color: palette.text }}
                className="mt-1.5 font-display text-[clamp(1.65rem,2.7vw,2.45rem)] font-semibold leading-[1.06] tracking-[-0.03em] text-balance"
              >
                {heading}
              </h2>
              {subheading && (
                <p
                  style={{ color: palette.muted }}
                  className="mt-1.5 text-xs xl:text-sm leading-relaxed text-pretty max-w-xl line-clamp-2"
                >
                  {subheading}
                </p>
              )}
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <div
                style={{
                  borderColor: palette.hairline,
                  color: palette.text,
                }}
                className="inline-flex items-center gap-2 border px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em]"
              >
                <span style={{ color: palette.accentText }}>‹</span>
                <span>SCROLL DOWN TO MOVE RIGHT</span>
                <span style={{ color: palette.accentText }}>→ ›</span>
              </div>

              <div className="flex items-baseline gap-1.5 font-mono text-xs uppercase tracking-[0.14em] tabular-nums">
                <span style={{ color: palette.muted }}>SPREAD</span>
                <motion.span
                  style={{ color: palette.accentText }}
                  className="font-display text-lg font-bold"
                >
                  {prefersReduced ? '01' : activeSpreadReadout}
                </motion.span>
                <span style={{ color: palette.muted }}>/ {totalLabel}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Sweeping Horizontal Brochure Track */}
        <div className="relative my-auto w-full overflow-hidden py-2">
          <motion.div
            style={prefersReduced ? undefined : { x: trackX }}
            className={`flex items-stretch gap-7 will-change-transform ${
              prefersReduced ? 'overflow-x-auto px-12 pb-2' : 'w-max px-12'
            }`}
          >
            {items.map((item, idx) => (
              <DesktopReelFrame
                key={item.id ?? `${item.title}-${idx}`}
                item={item}
                idx={idx}
                progress={smoothProgress}
                palette={palette}
                prefersReduced={prefersReduced}
              />
            ))}
          </motion.div>
        </div>

        {/* Bottom Live Hairline Progress Bar + Spread Numerals */}
        <div
          className={`mx-auto w-full ${
            wide ? 'max-w-[1440px]' : 'max-w-[1280px]'
          } px-12 pb-5 pt-1`}
        >
          <div className="flex items-center justify-between gap-6">
            <div className="flex items-center gap-5 font-mono text-[10px] uppercase tracking-[0.16em] tabular-nums">
              {items.map((item, idx) => (
                <ReelSpreadPip
                  key={item.id ?? idx}
                  label={item.index ?? String(idx + 1).padStart(2, '0')}
                  idx={idx}
                  total={items.length}
                  progress={smoothProgress}
                  accentColor={getSmallAccentTextColor(item.accentColor ?? palette.accent, palette)}
                  prefersReduced={prefersReduced}
                />
              ))}
            </div>

            {/* Live Hairline Progress Bar */}
            <div
              style={{ backgroundColor: palette.hairline }}
              className="relative h-[2px] flex-1 overflow-hidden"
            >
              <motion.div
                style={{
                  scaleX: prefersReduced ? 1 : smoothProgress,
                  backgroundColor: palette.accent,
                }}
                className="absolute inset-0 origin-left will-change-transform"
              />
            </div>

            <span
              style={{ color: palette.muted }}
              className="font-mono text-[10px] uppercase tracking-[0.16em] shrink-0"
            >
              EIRA · BROCHURE REEL
            </span>
          </div>
        </div>
      </div>

      {/* MOBILE / TABLET (< lg): Clean Snap-Scroll Editorial Gallery (Zero Dead Runway, 320px Safe) */}
      <div className="relative z-10 lg:hidden py-12 sm:py-16 pb-[calc(3rem+env(safe-area-inset-bottom,0px))]">
        <div className="mx-auto max-w-[1280px] px-4 min-[375px]:px-5 sm:px-8">
          <p
            style={{ color: palette.accentText }}
            className="font-mono text-[10px] font-semibold uppercase tracking-[0.15em]"
          >
            {eyebrow}
          </p>
          <h2
            style={{ color: palette.text }}
            className="mt-2 font-display text-[clamp(1.45rem,5vw,2.2rem)] font-semibold leading-[1.08] tracking-[-0.028em] text-balance"
          >
            {heading}
          </h2>
          <p
            style={{ color: palette.muted }}
            className="mt-2.5 text-sm leading-relaxed text-pretty"
          >
            Swipe sideways to browse all {items.length} chapters.
          </p>
        </div>

        <div className="mt-6 flex gap-3.5 sm:gap-4 overflow-x-auto snap-x snap-mandatory px-4 min-[375px]:px-5 sm:px-8 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.map((item, idx) => {
            const spreadNum = item.index ?? String(idx + 1).padStart(2, '0');
            const frameAccent =
              item.accentColor ?? DEFAULT_CARD_ACCENTS[idx % DEFAULT_CARD_ACCENTS.length];
            const readableNumAccent = getSmallAccentTextColor(frameAccent, palette);
            const isPoster = item.imageSrc.includes('/posters/');
            return (
              <article
                key={item.id ?? `${item.title}-${idx}`}
                style={{
                  backgroundColor: palette.surface,
                  borderColor: palette.hairline,
                }}
                className="flex w-[84vw] max-w-[340px] shrink-0 snap-start flex-col border overflow-hidden"
              >
                <div
                  className="h-[3px] w-full"
                  style={{ backgroundColor: frameAccent }}
                  aria-hidden="true"
                />
                <div
                  style={{ borderColor: palette.hairline }}
                  className="flex items-center justify-between gap-2 border-b px-4 py-3"
                >
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <span
                      style={{ color: readableNumAccent }}
                      className="font-display text-2xl font-bold leading-none tabular-nums"
                    >
                      {spreadNum}
                    </span>
                    <span
                      style={{ color: palette.muted }}
                      className="font-mono text-[9px] uppercase tracking-[0.14em] truncate"
                    >
                      {item.tag}
                    </span>
                  </div>
                </div>
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <SafeImage
                    src={item.imageSrc}
                    alt={item.imageAlt}
                    className={`h-full w-full object-cover ${isPoster ? 'object-[50%_84%]' : 'object-center'}`}
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3
                      style={{ color: palette.text }}
                      className="font-display text-lg font-semibold leading-snug tracking-[-0.02em] text-balance"
                    >
                      {item.title}
                    </h3>
                    <p
                      style={{ color: palette.muted }}
                      className="mt-2 text-xs sm:text-sm leading-relaxed text-pretty"
                    >
                      {item.subtitle}
                    </p>
                  </div>
                  <div
                    style={{ borderColor: palette.hairline }}
                    className="mt-4 flex items-center gap-2 border-t pt-3 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] tabular-nums"
                  >
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: frameAccent }}
                      aria-hidden="true"
                    />
                    <span style={{ color: palette.text }}>{item.metric}</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};

/* ============================================================================
 * 5. VelocityCreditMarquee
 * Dual opposing full-bleed kinetic credit ribbons inspired by osos.webflow.io:
 *   - Top & bottom ribbons scrub in OPPOSITE directions with scroll progress
 *     AND accelerate dynamically with scroll velocity (spring-damped!)
 *   - Automatically pauses idle drift when off-screen or document.hidden
 *   - Dual-polarity vibrant Erovoutika color bands (default Kinetic Orange
 *     #F05A1A + Marine Navy #07162E) with crisp WCAG AA+ contrast in both modes
 *   - Celebrates verified Philippine Erovoutika credentials ONLY
 * ========================================================================== */

export interface VelocityCreditMarqueeProps {
  topItems?: string[];
  bottomItems?: string[];
  theme?: MagazineTheme;
  darkMode?: boolean;
  tilted?: boolean;
  className?: string;
  id?: string;
}

const DEFAULT_TOP_CREDITS = [
  '25+ YEARS',
  '56,000+ LEARNERS',
  '170+ INSTRUCTORS',
  '61 PARTNER SCHOOLS',
  'EROVOUTIKA INTERNATIONAL ROBOTICS ACADEMY',
];

const DEFAULT_BOTTOM_CREDITS = [
  'COMPTIA AUTHORIZED TRAINING PARTNER',
  'PRC CPD PROVIDER ECE-2022-014',
  'eROBOLUTION & CRABS NATIONAL ARENAS',
  'PHILIPPINE ROBOTICS & AUTOMATION LABS',
];

function wrapPercent(min: number, max: number, value: number): number {
  const span = max - min;
  return ((((value - min) % span) + span) % span) + min;
}

interface MarqueeRibbonSpec {
  topBg: string;
  topInk: string;
  topDot: string;
  bottomBg: string;
  bottomInk: string;
  bottomDot: string;
  border: string;
}

function getMarqueeRibbonSpec(theme?: MagazineTheme, darkMode?: boolean): MarqueeRibbonSpec {
  switch (theme) {
    case 'navy':
      return {
        topBg: '#07162E',
        topInk: '#F8FAFC',
        topDot: '#F05A1A',
        bottomBg: '#F05A1A',
        bottomInk: '#07162E',
        bottomDot: '#FFFFFF',
        border: 'rgba(255, 255, 255, 0.14)',
      };
    case 'cobalt':
    case 'cobalt-light':
      return {
        topBg: '#0B2559',
        topInk: '#F8FAFC',
        topDot: '#38BDF8',
        bottomBg: '#EFF6FF',
        bottomInk: '#0B2559',
        bottomDot: '#F05A1A',
        border: 'rgba(56, 189, 248, 0.22)',
      };
    case 'emerald':
    case 'emerald-light':
      return {
        topBg: '#042F2E',
        topInk: '#ECFDF5',
        topDot: '#F05A1A',
        bottomBg: '#ECFDF5',
        bottomInk: '#042F2E',
        bottomDot: '#0D9488',
        border: 'rgba(45, 212, 191, 0.24)',
      };
    case 'cream':
    case 'stone':
    case 'light':
      return {
        topBg: '#F05A1A',
        topInk: '#07162E',
        topDot: '#FFFFFF',
        bottomBg: '#FBF6EE',
        bottomInk: '#07162E',
        bottomDot: '#F05A1A',
        border: 'rgba(7, 22, 46, 0.16)',
      };
    case 'ember':
    default:
      // Vibrant dual-polarity Kinetic Erovoutika Orange + Marine Navy in both dark & light modes
      return darkMode === false
        ? {
            topBg: '#F05A1A',
            topInk: '#07162E',
            topDot: '#FFFFFF',
            bottomBg: '#07162E',
            bottomInk: '#FBF6EE',
            bottomDot: '#F05A1A',
            border: 'rgba(7, 22, 46, 0.20)',
          }
        : {
            topBg: '#F05A1A',
            topInk: '#07162E',
            topDot: '#FFFFFF',
            bottomBg: '#07162E',
            bottomInk: '#F8FAFC',
            bottomDot: '#38BDF8',
            border: 'rgba(255, 255, 255, 0.14)',
          };
  }
}

export const VelocityCreditMarquee: React.FC<VelocityCreditMarqueeProps> = ({
  topItems = DEFAULT_TOP_CREDITS,
  bottomItems = DEFAULT_BOTTOM_CREDITS,
  theme = 'ember',
  darkMode,
  tilted = false,
  className = '',
  id,
}) => {
  const sectionRef = useRef<HTMLDivElement>(null);
  const inViewRef = useRef<boolean>(false);
  const prefersReduced = Boolean(useReducedMotion());
  const spec = getMarqueeRibbonSpec(theme, darkMode);

  // Pause idle rAF loop whenever off-screen (ui-skills animation-performance rule)
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      inViewRef.current = true;
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        inViewRef.current = Boolean(entries[0]?.isIntersecting);
      },
      { rootMargin: '140px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Section scroll progress drives immediate deterministic opposing displacement
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });
  const smoothScroll = useSpring(scrollYProgress, LUXURY_SPRING);

  // Page scroll velocity boosts marquee acceleration smoothly
  const { scrollY } = useScroll();
  const scrollVelocity = useVelocity(scrollY);
  const smoothVelocity = useSpring(scrollVelocity, {
    stiffness: 90,
    damping: 30,
    mass: 0.35,
  });

  const drift = useMotionValue(0);

  useAnimationFrame((_, delta) => {
    if (prefersReduced || !inViewRef.current || (typeof document !== 'undefined' && document.hidden)) {
      return;
    }
    const clampedDelta = Math.min(delta, 48); // prevent large jump after tab switch
    const baseSpeed = 1.65; // % per second gentle luxury editorial cruise
    const velocityBoost = Math.min(18, Math.abs(smoothVelocity.get()) * 0.0085);
    const direction = smoothVelocity.get() < -40 ? -1 : 1;
    const step = ((baseSpeed + velocityBoost) * direction * clampedDelta) / 1000;
    drift.set(wrapPercent(-50, 0, drift.get() - step));
  });

  // Combine deterministic scroll-progress parallax + velocity-boosted seamless loop
  const topX = useTransform([drift, smoothScroll], ([d, s]: number[]) => {
    const combined = wrapPercent(-50, 0, d - s * 16);
    return `${combined.toFixed(3)}%`;
  });

  const bottomX = useTransform([drift, smoothScroll], ([d, s]: number[]) => {
    const combined = wrapPercent(-50, 0, -50 - d + s * 16);
    return `${combined.toFixed(3)}%`;
  });

  // Duplicate 4x to guarantee seamless coverage on ultra-wide monitors
  const repeatedTop = [...topItems, ...topItems, ...topItems, ...topItems];
  const repeatedBottom = [...bottomItems, ...bottomItems, ...bottomItems, ...bottomItems];

  return (
    <div
      ref={sectionRef}
      id={id}
      className={`relative w-full overflow-x-clip ${
        tilted ? 'flex flex-col gap-5 sm:gap-7 py-6 sm:py-7' : ''
      } ${className}`}
    >
      {/* Screen-reader accessible summary of verified Erovoutika credentials */}
      <p className="sr-only">
        Erovoutika International Robotics Academy credentials:{' '}
        {[...topItems, ...bottomItems].join(', ')}.
      </p>

      {/* Top Opposing Ribbon (Glides LEFT with scroll acceleration) */}
      <div
        aria-hidden="true"
        style={{
          backgroundColor: spec.topBg,
          color: spec.topInk,
          borderColor: spec.border,
          transform: tilted ? 'rotate(-0.7deg) scale(1.02)' : undefined,
        }}
        className="relative w-full overflow-hidden border-y py-3.5 sm:py-4"
      >
        <motion.div
          style={prefersReduced ? undefined : { x: topX }}
          className="flex w-max items-center gap-4 sm:gap-8 will-change-transform"
        >
          {repeatedTop.map((item, idx) => (
            <span
              key={`top-${idx}`}
              className="inline-flex items-center gap-4 sm:gap-8 whitespace-nowrap font-display text-[clamp(1rem,3.6vw,1.75rem)] font-bold uppercase tracking-[-0.02em] tabular-nums"
            >
              <span>{item}</span>
              <span
                style={{ backgroundColor: spec.topDot }}
                className="inline-block h-2 w-2 shrink-0 rotate-45"
              />
            </span>
          ))}
        </motion.div>
      </div>

      {/* Bottom Opposing Ribbon (Glides RIGHT with scroll acceleration) */}
      <div
        aria-hidden="true"
        style={{
          backgroundColor: spec.bottomBg,
          color: spec.bottomInk,
          borderColor: spec.border,
          transform: tilted ? 'rotate(0.7deg) scale(1.02)' : undefined,
        }}
        className={`relative w-full overflow-hidden ${tilted ? 'border-y' : 'border-b'} py-3 sm:py-3.5`}
      >
        <motion.div
          style={prefersReduced ? undefined : { x: bottomX }}
          className="flex w-max items-center gap-4 sm:gap-8 will-change-transform"
        >
          {repeatedBottom.map((item, idx) => (
            <span
              key={`bot-${idx}`}
              className="inline-flex items-center gap-4 sm:gap-8 whitespace-nowrap font-mono text-[clamp(0.6875rem,2vw,0.9375rem)] font-semibold uppercase tracking-[0.14em] sm:tracking-[0.16em] tabular-nums"
            >
              <span>{item}</span>
              <span
                style={{ backgroundColor: spec.bottomDot }}
                className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
              />
            </span>
          ))}
        </motion.div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. CinematicLensSpotlight
 * Dramatic big foreground movie-frame / magazine pull-quote transition band:
 *   - Animated GPU clip-path cinema aperture reveal across section transitions
 *   - Giant bold scroll-scrubbed opposing pull-quote headlines (e.g.
 *     "56,000+ FILIPINO BUILDERS", "6 LIVE 3D ROBOT PLATFORMS",
 *     "COMPTIA + PRC CPD ACCREDITED")
 *   - Opposing bilateral foreground parallax badges & translucent cinema lens
 *     rings framing BOTH left (1.55x) and right (1.65x) flanks on lg+
 *   - 100% responsive 320px -> 1920px+, Dual-Mode WCAG AA+, zero violet
 * ========================================================================== */

export interface CinematicSpotlightBadge {
  code: string;
  label: string;
  value?: string;
}

export interface CinematicSpotlightStat {
  label: string;
  value: string;
  accent?: string;
}

export interface CinematicLensSpotlightProps {
  eyebrow?: string;
  reelCode?: string;
  headline: string;
  accentLine?: string;
  subline?: string;
  watermark?: string;
  leftBadge?: CinematicSpotlightBadge;
  rightBadge?: CinematicSpotlightBadge;
  stats?: CinematicSpotlightStat[];
  ctaLabel?: string;
  onCtaClick?: () => void;
  theme?: MagazineTheme;
  darkMode?: boolean;
  accentColor?: string;
  wide?: boolean;
  className?: string;
  id?: string;
}

const DEFAULT_SPOTLIGHT_STATS: CinematicSpotlightStat[] = [
  { label: 'LEARNERS NATIONWIDE', value: '56,000+ FILIPINO BUILDERS', accent: '#F05A1A' },
  { label: 'INTERACTIVE HARDWARE', value: '6 LIVE 3D ROBOT PLATFORMS', accent: '#2563EB' },
  { label: 'VERIFIED ACCREDITATION', value: 'COMPTIA + PRC CPD ACCREDITED', accent: '#0D9488' },
];

export const CinematicLensSpotlight: React.FC<CinematicLensSpotlightProps> = ({
  eyebrow = 'EROVOUTIKA CINEMA DISPATCH · ISSUE 2026',
  reelCode = 'REEL // 01',
  headline,
  accentLine,
  subline,
  watermark = 'EIRA · 2026',
  leftBadge = { code: 'LAB // PH', label: 'MAKATI · 61 SCHOOLS', value: '25+ YRS' },
  rightBadge = { code: 'PRC CPD', label: 'ECE-2022-014', value: 'COMPTIA' },
  stats = DEFAULT_SPOTLIGHT_STATS,
  ctaLabel,
  onCtaClick,
  theme,
  darkMode,
  accentColor = '#F05A1A',
  wide = false,
  className = '',
  id,
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const prefersReduced = Boolean(useReducedMotion());
  const isDesktop = useMediaQueryMatch('(min-width: 1024px)', true);
  const isSmallPhone = useMediaQueryMatch('(max-width: 639px)', false);
  const palette = resolveTheme(theme, darkMode, 'cream', 'navy');

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });
  const smoothProgress = useSpring(scrollYProgress, LUXURY_SPRING);

  // Expanding GPU clip-path cinema movie-frame aperture
  const frameClipPath = useTransform(smoothProgress, (p): string => {
    // Opens smoothly across entry (0.04..0.34), stays crisp wide-open through center, tapers slightly on exit
    const openT = Math.min(1, Math.max(0, (p - 0.04) / 0.3));
    const closeT = Math.min(1, Math.max(0, (p - 0.78) / 0.22));
    const insetFactor = Math.max(1 - openT, closeT * 0.45);
    const vInset = (10 * insetFactor).toFixed(2);
    const hInset = (4 * insetFactor).toFixed(2);
    const radius = (28 * insetFactor).toFixed(1);
    return `inset(${vInset}% ${hInset}% ${vInset}% ${hInset}% round ${radius}px)`;
  });

  // Back plane giant watermark drift
  const watermarkX = useTransform(smoothProgress, [0, 1], ['-14%', '14%']);

  // Mid plane opposing headline glide (320px safe travel)
  const lineTravel = isDesktop ? 64 : isSmallPhone ? 8 : 22;
  const line1X = useTransform(smoothProgress, [0, 1], [lineTravel, -lineTravel]);
  const line2X = useTransform(smoothProgress, [0, 1], [-lineTravel, lineTravel]);

  // Bilateral foreground movie-depth layers (1.55x left vs 1.65x opposing right)
  const leftBadgeY = useTransform(smoothProgress, [0, 1], [110, -110]);
  const rightBadgeY = useTransform(smoothProgress, [0, 1], [-120, 120]);
  const lensSpin = useTransform(smoothProgress, [0, 1], [-48, 48]);

  // Live zero-rerender cinema frame counter (FR 001 / 120)
  const frameCounter = useTransform(smoothProgress, (p): string => {
    const num = Math.max(1, Math.min(120, Math.round(p * 119) + 1));
    return `FR ${String(num).padStart(3, '0')} / 120`;
  });

  const displayAccentColor =
    theme === 'ember'
      ? '#07162E'
      : palette.isDark
        ? accentColor
        : getSmallAccentTextColor(accentColor, palette);
  const ctaBg = getHighContrastButtonBg(accentColor);

  return (
    <section
      ref={sectionRef}
      id={id}
      style={{
        backgroundColor: palette.bg,
        color: palette.text,
      }}
      className={`relative w-full overflow-x-clip py-12 sm:py-16 md:py-22 ${className}`}
    >
      {/* PLANE 1 (Back, z-0): Blueprint Grid + Studio Glow (Zero Violet) + Sweeping Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden"
      >
        <div
          className="absolute inset-0 opacity-80"
          style={getEditorialGridStyle(palette.gridLine)}
        />
        <div
          className="absolute inset-0"
          style={{
            background: palette.isDark
              ? 'radial-gradient(46% 62% at 16% 50%, rgba(240,90,26,0.16) 0%, transparent 70%), radial-gradient(46% 62% at 84% 50%, rgba(56,189,248,0.16) 0%, transparent 70%)'
              : 'radial-gradient(46% 62% at 16% 50%, rgba(240,90,26,0.10) 0%, transparent 70%), radial-gradient(46% 62% at 84% 50%, rgba(29,78,216,0.09) 0%, transparent 70%)',
          }}
        />
        <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
          <motion.span
            style={
              prefersReduced
                ? { color: palette.hairline }
                : { x: watermarkX, color: palette.hairline }
            }
            className="font-display text-[clamp(4rem,16vw,14rem)] font-bold uppercase leading-none tracking-[-0.045em] opacity-40 whitespace-nowrap will-change-transform"
          >
            {watermark}
          </motion.span>
        </div>
      </div>

      {/* PLANE 2 (Mid, z-10): GPU Clip-Path Cinema Movie Frame */}
      <div
        className={`relative z-10 mx-auto w-full ${
          wide ? 'max-w-[1440px]' : 'max-w-[1280px]'
        } px-4 min-[375px]:px-5 sm:px-8 lg:px-12`}
      >
        <motion.div
          style={{
            backgroundColor: palette.surface,
            borderTopColor: accentColor,
            borderRightColor: palette.hairline,
            borderBottomColor: palette.hairline,
            borderLeftColor: palette.hairline,
            ...(prefersReduced ? undefined : { clipPath: frameClipPath }),
          }}
          className="relative overflow-hidden border border-t-[3px] px-4 py-8 min-[375px]:px-6 sm:px-10 sm:py-12 lg:px-14 lg:py-14 will-change-transform"
        >
          {/* Top Cinema Filmstrip Metadata Bar */}
          <div
            style={{ borderBottomColor: palette.hairline }}
            className="flex flex-wrap items-center justify-between gap-2 border-b pb-3.5 font-mono text-[9.5px] sm:text-[11px] uppercase tracking-[0.14em]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                style={{ backgroundColor: accentColor }}
                className="inline-block h-2 w-2 shrink-0 rounded-full"
              />
              <span style={{ color: palette.accentText }} className="font-semibold shrink-0">
                {reelCode}
              </span>
              <span
                style={{ backgroundColor: palette.hairline }}
                className="h-3 w-px shrink-0"
                aria-hidden="true"
              />
              <span style={{ color: palette.muted }} className="truncate">
                {eyebrow}
              </span>
            </div>

            <div
              style={{ color: palette.secondary }}
              className="font-semibold tabular-nums shrink-0"
            >
              <motion.span>{prefersReduced ? 'FR 060 / 120' : frameCounter}</motion.span>
            </div>
          </div>

          {/* Center Giant Opposing Scroll-Scrubbed Pull-Quote Headline */}
          <div className="py-7 sm:py-10 lg:py-12 text-center">
            <h2 className="flex flex-col items-center gap-1.5 sm:gap-2">
              <motion.span
                style={prefersReduced ? { color: palette.text } : { color: palette.text, x: line1X }}
                className="block font-display text-[clamp(1.65rem,5.5vw,4.5rem)] font-bold uppercase leading-[0.98] tracking-[-0.036em] text-balance will-change-transform"
              >
                {headline}
              </motion.span>
              {accentLine && (
                <motion.span
                  style={
                    prefersReduced
                      ? { color: displayAccentColor }
                      : { color: displayAccentColor, x: line2X }
                  }
                  className="block font-display text-[clamp(1.65rem,5.5vw,4.5rem)] font-bold uppercase leading-[0.98] tracking-[-0.036em] text-balance will-change-transform"
                >
                  {accentLine}
                </motion.span>
              )}
            </h2>

            {subline && (
              <p
                style={{ color: palette.muted }}
                className="mx-auto mt-4 sm:mt-5 max-w-2xl text-xs sm:text-sm md:text-base leading-relaxed text-pretty"
              >
                {subline}
              </p>
            )}

            {ctaLabel && onCtaClick && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={onCtaClick}
                  style={{ backgroundColor: ctaBg, color: '#FFFFFF' }}
                  className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-lg px-6 text-xs sm:text-sm font-semibold uppercase tracking-[0.11em] transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F05A1A]"
                >
                  <span>{ctaLabel}</span>
                  <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* Bottom Architectural Verified Editorial Credit Strip (320px safe) */}
          {stats.length > 0 && (
            <div
              style={{ borderTopColor: palette.hairline }}
              className="grid grid-cols-1 gap-4 border-t pt-5 sm:grid-cols-3 sm:gap-0 sm:divide-x"
            >
              {stats.map((stat, idx) => {
                const statAccent = getSmallAccentTextColor(
                  stat.accent ?? DEFAULT_CARD_ACCENTS[idx % DEFAULT_CARD_ACCENTS.length],
                  palette,
                );
                return (
                  <div
                    key={`${stat.label}-${idx}`}
                    style={{ borderColor: palette.hairline }}
                    className="flex flex-col items-center text-center sm:px-4"
                  >
                    <span
                      style={{ color: palette.muted }}
                      className="font-mono text-[9.5px] sm:text-[10px] uppercase tracking-[0.14em]"
                    >
                      {stat.label}
                    </span>
                    <span
                      style={{ color: statAccent }}
                      className="mt-1 font-display text-sm sm:text-base lg:text-lg font-bold tracking-[-0.02em] tabular-nums"
                    >
                      {stat.value}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>
      </div>

      {/* PLANE 3 (Front, z-[25]): BIG BILATERAL FOREGROUND CINEMA LENS + OPPOSING BADGES (lg+) */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none hidden lg:block absolute inset-0 z-[25] overflow-hidden"
      >
        {/* LEFT FOREGROUND BADGE + ROTATING OPTICAL LENS RING (1.55x parallax) */}
        <motion.div
          data-spotlight-plane="left"
          style={prefersReduced ? undefined : { y: leftBadgeY }}
          className="absolute left-3 xl:left-6 top-1/2 -translate-y-1/2 flex flex-col items-start gap-3 will-change-transform"
        >
          <motion.svg
            width="136"
            height="136"
            viewBox="0 0 140 140"
            fill="none"
            style={prefersReduced ? undefined : { rotate: lensSpin }}
            className="-ml-16 xl:-ml-12 opacity-85 will-change-transform"
          >
            <circle cx="70" cy="70" r="64" stroke={palette.secondary} strokeOpacity="0.4" strokeWidth="1.4" strokeDasharray="4 6" />
            <circle cx="70" cy="70" r="50" stroke={accentColor} strokeOpacity="0.7" strokeWidth="2.5" strokeDasharray="72 44" />
            <circle cx="70" cy="70" r="28" stroke={palette.secondary} strokeOpacity="0.65" strokeWidth="1.4" />
            <circle cx="70" cy="70" r="4" fill={accentColor} />
          </motion.svg>

          {leftBadge && (
            <div
              style={{
                backgroundColor: palette.bg,
                borderTopColor: palette.hairline,
                borderRightColor: palette.hairline,
                borderBottomColor: palette.hairline,
                borderLeftColor: accentColor,
              }}
              className="hidden xl:block border border-l-2 px-3 py-2 shadow-[0_12px_28px_rgba(5,7,11,0.24)]"
            >
              <div
                style={{ color: palette.accentText }}
                className="font-mono text-[9px] font-semibold uppercase tracking-[0.16em]"
              >
                {leftBadge.code}
              </div>
              <div
                style={{ color: palette.text }}
                className="mt-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em]"
              >
                {leftBadge.label}
              </div>
              {leftBadge.value && (
                <div
                  style={{ color: palette.muted }}
                  className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.12em] tabular-nums"
                >
                  {leftBadge.value}
                </div>
              )}
            </div>
          )}
        </motion.div>

        {/* RIGHT FOREGROUND VIEWFINDER BRACKET + OPPOSING PULL-BADGE (1.65x opposing parallax, clear of fixed right chapter rail) */}
        <motion.div
          data-spotlight-plane="right"
          style={prefersReduced ? undefined : { y: rightBadgeY }}
          className="absolute right-10 xl:right-14 2xl:right-16 top-1/2 -translate-y-1/2 flex flex-col items-end gap-3 will-change-transform"
        >
          {rightBadge && (
            <div
              style={{
                backgroundColor: palette.bg,
                borderTopColor: palette.hairline,
                borderRightColor: palette.secondary,
                borderBottomColor: palette.hairline,
                borderLeftColor: palette.hairline,
              }}
              className="hidden xl:block border border-r-2 px-3 py-2 text-right shadow-[0_12px_28px_rgba(5,7,11,0.24)]"
            >
              <div
                style={{ color: palette.secondary }}
                className="font-mono text-[9px] font-semibold uppercase tracking-[0.16em]"
              >
                {rightBadge.code}
              </div>
              <div
                style={{ color: palette.text }}
                className="mt-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] tabular-nums"
              >
                {rightBadge.label}
              </div>
              {rightBadge.value && (
                <div
                  style={{ color: palette.muted }}
                  className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.12em]"
                >
                  {rightBadge.value}
                </div>
              )}
            </div>
          )}

          {/* Cinema Viewfinder Corner Reticle */}
          <svg
            width="84"
            height="84"
            viewBox="0 0 84 84"
            fill="none"
            className="opacity-80"
          >
            <path d="M 24 8 L 76 8 L 76 60" stroke={accentColor} strokeWidth="2.5" />
            <path d="M 60 76 L 8 76 L 8 24" stroke={palette.secondary} strokeOpacity="0.6" strokeWidth="1.5" />
            <circle cx="42" cy="42" r="14" stroke={palette.secondary} strokeOpacity="0.55" strokeWidth="1.2" strokeDasharray="4 4" />
            <circle cx="42" cy="42" r="3" fill={accentColor} />
          </svg>
        </motion.div>
      </div>
    </section>
  );
};
