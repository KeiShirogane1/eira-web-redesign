import React, { useEffect, useId, useRef } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';

/* ============================================================================
 * Shared Palette & Theme Tokens (Strict Erovoutika Palette — Zero Violet)
 *   Pitch Obsidian : #05070B
 *   Gallery White  : #FFFFFF
 *   Warm Stone     : #F7F7F5
 *   Erovoutika Org : #F05A1A  (Small text: #C2410C light / #FF8A4C dark)
 *   Robotics Cyan  : #38BDF8 / #1D4ED8
 * ========================================================================== */

export type ScrollyTheme =
  | 'dark'
  | 'light'
  | 'stone'
  | 'navy'
  | 'cream'
  | 'cobalt'
  | 'cobalt-light'
  | 'emerald'
  | 'emerald-light'
  | 'ember';

interface ThemePalette {
  bg: string;
  text: string;
  muted: string;
  hairline: string;
  gridLine: string;
  watermark: string;
  tokenBg: string;
  tokenBorder: string;
  cadVector: string;
  cadVectorStrong: string;
  accentText: string;
  accentSecondary: string;
  lensGlass: string;
  bracketFill: string;
  isDark: boolean;
}

const THEME_PALETTES: Record<ScrollyTheme, ThemePalette> = {
  dark: {
    bg: '#05070B',
    text: '#FFFFFF',
    muted: '#94A3B8',
    hairline: 'rgba(255, 255, 255, 0.12)',
    gridLine: 'rgba(56, 189, 248, 0.065)',
    watermark: 'rgba(255, 255, 255, 0.045)',
    tokenBg: 'rgba(5, 7, 11, 0.88)',
    tokenBorder: 'rgba(56, 189, 248, 0.30)',
    cadVector: 'rgba(56, 189, 248, 0.24)',
    cadVectorStrong: 'rgba(240, 90, 26, 0.68)',
    accentText: '#FF8A4C',
    accentSecondary: '#38BDF8',
    lensGlass: 'rgba(56, 189, 248, 0.08)',
    bracketFill: 'rgba(13, 24, 46, 0.72)',
    isDark: true,
  },
  navy: {
    bg: '#07162E',
    text: '#F8FAFC',
    muted: '#94A3B8',
    hairline: 'rgba(148, 163, 184, 0.18)',
    gridLine: 'rgba(56, 189, 248, 0.08)',
    watermark: 'rgba(56, 189, 248, 0.055)',
    tokenBg: 'rgba(7, 22, 46, 0.92)',
    tokenBorder: 'rgba(240, 90, 26, 0.38)',
    cadVector: 'rgba(56, 189, 248, 0.28)',
    cadVectorStrong: 'rgba(240, 90, 26, 0.75)',
    accentText: '#FF8A4C',
    accentSecondary: '#38BDF8',
    lensGlass: 'rgba(56, 189, 248, 0.09)',
    bracketFill: 'rgba(7, 22, 46, 0.78)',
    isDark: true,
  },
  cobalt: {
    bg: '#0B2559',
    text: '#F8FAFC',
    muted: '#BAE6FD',
    hairline: 'rgba(56, 189, 248, 0.22)',
    gridLine: 'rgba(56, 189, 248, 0.09)',
    watermark: 'rgba(56, 189, 248, 0.065)',
    tokenBg: 'rgba(11, 37, 89, 0.92)',
    tokenBorder: 'rgba(56, 189, 248, 0.40)',
    cadVector: 'rgba(56, 189, 248, 0.32)',
    cadVectorStrong: 'rgba(240, 90, 26, 0.80)',
    accentText: '#FF8A4C',
    accentSecondary: '#38BDF8',
    lensGlass: 'rgba(56, 189, 248, 0.10)',
    bracketFill: 'rgba(11, 37, 89, 0.78)',
    isDark: true,
  },
  emerald: {
    bg: '#042F2E',
    text: '#ECFDF5',
    muted: '#99F6E4',
    hairline: 'rgba(45, 212, 191, 0.22)',
    gridLine: 'rgba(45, 212, 191, 0.08)',
    watermark: 'rgba(45, 212, 191, 0.06)',
    tokenBg: 'rgba(4, 47, 46, 0.92)',
    tokenBorder: 'rgba(45, 212, 191, 0.36)',
    cadVector: 'rgba(45, 212, 191, 0.30)',
    cadVectorStrong: 'rgba(240, 90, 26, 0.80)',
    accentText: '#FF8A4C',
    accentSecondary: '#2DD4BF',
    lensGlass: 'rgba(45, 212, 191, 0.09)',
    bracketFill: 'rgba(4, 47, 46, 0.78)',
    isDark: true,
  },
  light: {
    bg: '#FFFFFF',
    text: '#05070B',
    muted: '#475569',
    hairline: 'rgba(5, 7, 11, 0.12)',
    gridLine: 'rgba(37, 99, 235, 0.06)',
    watermark: 'rgba(5, 7, 11, 0.044)',
    tokenBg: 'rgba(255, 255, 255, 0.94)',
    tokenBorder: 'rgba(5, 7, 11, 0.18)',
    cadVector: 'rgba(29, 78, 216, 0.24)',
    cadVectorStrong: 'rgba(194, 65, 12, 0.68)',
    accentText: '#C2410C',
    accentSecondary: '#1D4ED8',
    lensGlass: 'rgba(29, 78, 216, 0.06)',
    bracketFill: 'rgba(247, 247, 245, 0.84)',
    isDark: false,
  },
  cream: {
    bg: '#FBF6EE',
    text: '#07162E',
    muted: '#475569',
    hairline: 'rgba(7, 22, 46, 0.14)',
    gridLine: 'rgba(217, 119, 6, 0.075)',
    watermark: 'rgba(240, 90, 26, 0.055)',
    tokenBg: 'rgba(251, 246, 238, 0.95)',
    tokenBorder: 'rgba(7, 22, 46, 0.20)',
    cadVector: 'rgba(29, 78, 216, 0.24)',
    cadVectorStrong: 'rgba(194, 65, 12, 0.72)',
    accentText: '#C2410C',
    accentSecondary: '#1D4ED8',
    lensGlass: 'rgba(29, 78, 216, 0.06)',
    bracketFill: 'rgba(245, 239, 230, 0.86)',
    isDark: false,
  },
  stone: {
    bg: '#F5EFE6',
    text: '#07162E',
    muted: '#475569',
    hairline: 'rgba(7, 22, 46, 0.14)',
    gridLine: 'rgba(7, 22, 46, 0.055)',
    watermark: 'rgba(7, 22, 46, 0.048)',
    tokenBg: 'rgba(245, 239, 230, 0.94)',
    tokenBorder: 'rgba(7, 22, 46, 0.18)',
    cadVector: 'rgba(7, 22, 46, 0.22)',
    cadVectorStrong: 'rgba(194, 65, 12, 0.70)',
    accentText: '#C2410C',
    accentSecondary: '#1D4ED8',
    lensGlass: 'rgba(7, 22, 46, 0.05)',
    bracketFill: 'rgba(251, 246, 238, 0.86)',
    isDark: false,
  },
  'cobalt-light': {
    bg: '#EFF6FF',
    text: '#0B2559',
    muted: '#334155',
    hairline: 'rgba(11, 37, 89, 0.15)',
    gridLine: 'rgba(29, 78, 216, 0.07)',
    watermark: 'rgba(29, 78, 216, 0.055)',
    tokenBg: 'rgba(239, 246, 255, 0.95)',
    tokenBorder: 'rgba(29, 78, 216, 0.26)',
    cadVector: 'rgba(29, 78, 216, 0.28)',
    cadVectorStrong: 'rgba(194, 65, 12, 0.72)',
    accentText: '#C2410C',
    accentSecondary: '#1D4ED8',
    lensGlass: 'rgba(29, 78, 216, 0.07)',
    bracketFill: 'rgba(255, 255, 255, 0.84)',
    isDark: false,
  },
  'emerald-light': {
    bg: '#ECFDF5',
    text: '#042F2E',
    muted: '#115E59',
    hairline: 'rgba(4, 47, 46, 0.15)',
    gridLine: 'rgba(13, 148, 136, 0.075)',
    watermark: 'rgba(13, 148, 136, 0.06)',
    tokenBg: 'rgba(236, 253, 245, 0.95)',
    tokenBorder: 'rgba(13, 148, 136, 0.28)',
    cadVector: 'rgba(13, 148, 136, 0.28)',
    cadVectorStrong: 'rgba(194, 65, 12, 0.72)',
    accentText: '#C2410C',
    accentSecondary: '#0F766E',
    lensGlass: 'rgba(13, 148, 136, 0.07)',
    bracketFill: 'rgba(255, 255, 255, 0.84)',
    isDark: false,
  },
  ember: {
    bg: '#F05A1A',
    text: '#FFFFFF',
    muted: '#FFF7ED',
    hairline: 'rgba(7, 22, 46, 0.22)',
    gridLine: 'rgba(7, 22, 46, 0.075)',
    watermark: 'rgba(7, 22, 46, 0.08)',
    tokenBg: 'rgba(7, 22, 46, 0.92)',
    tokenBorder: 'rgba(255, 255, 255, 0.34)',
    cadVector: 'rgba(7, 22, 46, 0.28)',
    cadVectorStrong: 'rgba(255, 255, 255, 0.80)',
    accentText: '#07162E',
    accentSecondary: '#07162E',
    lensGlass: 'rgba(7, 22, 46, 0.10)',
    bracketFill: 'rgba(7, 22, 46, 0.78)',
    isDark: true,
  },
};

function getCadGridStyle(gridLine: string): React.CSSProperties {
  return {
    backgroundImage: `linear-gradient(to right, ${gridLine} 1px, transparent 1px), linear-gradient(to bottom, ${gridLine} 1px, transparent 1px)`,
    backgroundSize: '64px 64px',
  };
}

/* ============================================================================
 * 2-Link Planar Inverse Kinematics (Law of Cosines) for Bilateral Arms
 * Pure functions — zero allocations per frame, branch-cut free angle wrapping.
 * ========================================================================== */

const IK_SPRING = { stiffness: 115, damping: 20, mass: 0.42 } as const;
const CLAMP_SPRING = { stiffness: 320, damping: 22, mass: 0.28 } as const;

// Right 6-DOF Grab Arm exact SVG geometry (viewBox 860x520, shoulder at 744,88)
const R_SHOULDER_X = 744;
const R_SHOULDER_Y = 88;
const R_L1 = Math.hypot(-256, 126); // 285.33
const R_L2 = Math.hypot(-238, 136); // 274.12
const R_REST_THETA1 = Math.atan2(126, -256); // ~+153.79 deg
const R_REST_THETA2 = Math.atan2(136, -238); // ~+150.26 deg
const R_REST_WRIST = Math.PI; // 180 deg (-X)

// Left 4-DOF Optical Scanner Arm exact SVG geometry (viewBox 600x440, shoulder at 68,220)
const L_SHOULDER_X = 68;
const L_SHOULDER_Y = 220;
const L_L1 = Math.hypot(156, -74); // 172.66
const L_L2 = Math.hypot(148, 66); // 162.05
const L_REST_THETA1 = Math.atan2(-74, 156); // ~-25.38 deg
const L_REST_THETA2 = Math.atan2(66, 148); // ~+24.04 deg
const L_REST_WRIST = 0; // 0 deg (+X)

function clampNum(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function radToDeg(r: number): number {
  return (r * 180) / Math.PI;
}

function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

function normalizeAngleDeg(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

function formatDeg(v: number): string {
  const rounded = Math.round(v);
  return `${rounded >= 0 ? '+' : ''}${rounded}°`;
}

interface JointAngles {
  j1: number;
  j2: number;
  j3: number;
}

function solveRightArmIK(rawDx: number, rawDy: number): JointAngles {
  // Ensure target remains in the left-facing workspace of the right-mounted arm
  const safeDx = Math.min(rawDx, -72);
  const rawDist = Math.hypot(safeDx, rawDy);
  const phi = Math.atan2(rawDy, safeDx);

  // Compress viewport reach softly into physical 2-link reach envelope [270, L1+L2-14]
  const minReach = Math.abs(R_L1 - R_L2) + 258;
  const maxReach = R_L1 + R_L2 - 14;
  const d = clampNum(rawDist * 0.56, minReach, maxReach);

  const cosAlpha = clampNum(
    (R_L1 * R_L1 + d * d - R_L2 * R_L2) / (2 * R_L1 * d),
    -1,
    1,
  );
  const alpha = Math.acos(cosAlpha);

  // Elbow-up posture for left-reaching arm (+alpha lifts elbow above target line)
  const theta1 = phi + alpha;
  const ex = R_L1 * Math.cos(theta1);
  const ey = R_L1 * Math.sin(theta1);
  const tx = d * Math.cos(phi);
  const ty = d * Math.sin(phi);
  const theta2 = Math.atan2(ty - ey, tx - ex);

  const j1 = clampNum(normalizeAngleDeg(radToDeg(theta1 - R_REST_THETA1)), -42, 38);
  const j2 = clampNum(
    normalizeAngleDeg(radToDeg(theta2 - R_REST_THETA2) - j1),
    -64,
    54,
  );

  // Aim gripper & laser beam directly from physical wrist pin toward true cursor
  const actualT1 = R_REST_THETA1 + degToRad(j1);
  const actualT2 = R_REST_THETA2 + degToRad(j1 + j2);
  const wx = R_L1 * Math.cos(actualT1) + R_L2 * Math.cos(actualT2);
  const wy = R_L1 * Math.sin(actualT1) + R_L2 * Math.sin(actualT2);
  const aimAngle = Math.atan2(rawDy - wy, rawDx - wx);
  const j3 = clampNum(
    normalizeAngleDeg(radToDeg(aimAngle - R_REST_WRIST) - j1 - j2),
    -48,
    48,
  );

  return { j1, j2, j3 };
}

function solveLeftArmIK(rawDx: number, rawDy: number): JointAngles {
  // Ensure target remains in the right-facing workspace of the left-mounted arm
  const safeDx = Math.max(rawDx, 68);
  // Amplify vertical parallax slightly across widescreen spans so elevation aims clearly
  const boostedDy = Math.abs(safeDx) > 480 ? rawDy * 1.45 : rawDy;
  const rawDist = Math.hypot(safeDx, boostedDy);
  const phi = Math.atan2(boostedDy, safeDx);

  const minReach = Math.abs(L_L1 - L_L2) + 178;
  const maxReach = L_L1 + L_L2 - 12;
  const d = clampNum(rawDist * 0.44, minReach, maxReach);

  const cosAlpha = clampNum(
    (L_L1 * L_L1 + d * d - L_L2 * L_L2) / (2 * L_L1 * d),
    -1,
    1,
  );
  const alpha = Math.acos(cosAlpha);

  // Elbow-up posture for right-reaching arm (-alpha lifts elbow in SVG coords)
  const theta1 = phi - alpha;
  const ex = L_L1 * Math.cos(theta1);
  const ey = L_L1 * Math.sin(theta1);
  const tx = d * Math.cos(phi);
  const ty = d * Math.sin(phi);
  const theta2 = Math.atan2(ty - ey, tx - ex);

  const j1 = clampNum(normalizeAngleDeg(radToDeg(theta1 - L_REST_THETA1)), -42, 38);
  const j2 = clampNum(
    normalizeAngleDeg(radToDeg(theta2 - L_REST_THETA2) - j1),
    -58,
    54,
  );

  // Aim optical scanner head & LIDAR beam directly toward true cursor
  const actualT1 = L_REST_THETA1 + degToRad(j1);
  const actualT2 = L_REST_THETA2 + degToRad(j1 + j2);
  const wx = L_L1 * Math.cos(actualT1) + L_L2 * Math.cos(actualT2);
  const wy = L_L1 * Math.sin(actualT1) + L_L2 * Math.sin(actualT2);
  const aimAngle = Math.atan2(boostedDy - wy, safeDx - wx);
  const j3 = clampNum(
    normalizeAngleDeg(radToDeg(aimAngle - L_REST_WRIST) - j1 - j2),
    -46,
    46,
  );

  return { j1, j2, j3 };
}

/* ============================================================================
 * 1. RoboticArmGrabReveal (Bilateral Real-Time Mouse-Following 2-Link IK)
 * Sticky/pinned desktop cinema runway (lg:min-h-[152vh], lg:sticky lg:top-[76px])
 * featuring BOTH:
 *   - RIGHT 6-DOF PRIMARY GRAB ARM: real 2-link planar IK aiming toward the
 *     user's pointer + pointerdown jaw clamp & laser reticle pulse + zero-
 *     rerender direct DOM HUD telemetry (X / Y / J1 / J2 / LOCK).
 *   - LEFT 4-DOF OPTICAL SCANNER / STABILIZER ARM: opposing left-edge sweep
 *     with glowing #38BDF8 cyan optical lens ring, machined struts, #F05A1A
 *     servo joints, and tandem 2-link planar IK framing the 3D fleet on BOTH
 *     sides!
 *   - Mobile/Small Phone (320px–639px): compact top-left & top-right twin-arm
 *     header strip with zero headline/3D overlap and 0px horizontal overflow.
 * ========================================================================== */

export interface RoboticArmGrabRevealProps {
  children: React.ReactNode;
  className?: string;
  armLabel?: string;
  leftArmLabel?: string;
  theme?: ScrollyTheme;
  id?: string;
  /** Enable sticky cinema runway on desktop (lg+), default true */
  pinned?: boolean;
  /** Enable live mouse/touch 2-link planar IK tracking, default true */
  interactiveIK?: boolean;
  /** Show matching bilateral left-edge 4-DOF optical scanner arm, default true */
  showLeftArm?: boolean;
}

interface IndustrialArmSvgProps {
  uid: string;
  armLabel: string;
  svgRef?: React.RefObject<SVGSVGElement | null>;
  hudTextRef?: React.RefObject<SVGTextElement | null>;
  shoulderDeg: MotionValue<number>;
  elbowDeg: MotionValue<number>;
  wristDeg: MotionValue<number>;
  upperJawDeg: MotionValue<number>;
  lowerJawDeg: MotionValue<number>;
  clampGlowOpacity: MotionValue<number>;
  laserOpacity: MotionValue<number>;
  clampPress: MotionValue<number>;
  prefersReduced: boolean;
}

/**
 * Bind a MotionValue directly to a native SVG `transform` attribute (`rotate(...)` / `scale(...)`).
 * Native SVG transforms ALWAYS pivot strictly at local user-space (0, 0), eliminating Chromium/Framer
 * CSS `transform-box: fill-box` drift that detaches hierarchical robotic joints.
 */
function useSvgRotateAttr(
  ref: React.RefObject<SVGGElement | null>,
  deg: MotionValue<number>,
  disabled: boolean,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (disabled) {
      el.setAttribute('transform', 'rotate(0)');
      return;
    }
    const apply = (a: number) => {
      el.setAttribute('transform', `rotate(${a.toFixed(2)})`);
    };
    apply(deg.get());
    return deg.on('change', apply);
  }, [ref, deg, disabled]);
}

function useSvgReticleAttr(
  ref: React.RefObject<SVGGElement | null>,
  press: MotionValue<number>,
  disabled: boolean,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (disabled) {
      el.setAttribute('transform', 'scale(1) rotate(0)');
      return;
    }
    const apply = (p: number) => {
      el.setAttribute('transform', `scale(${(1 + p * 0.32).toFixed(3)}) rotate(${(p * 45).toFixed(1)})`);
    };
    apply(press.get());
    return press.on('change', apply);
  }, [ref, press, disabled]);
}

const IndustrialArmSvg: React.FC<IndustrialArmSvgProps> = ({
  uid,
  armLabel,
  svgRef,
  hudTextRef,
  shoulderDeg,
  elbowDeg,
  wristDeg,
  upperJawDeg,
  lowerJawDeg,
  clampGlowOpacity,
  laserOpacity,
  clampPress,
  prefersReduced,
}) => {
  const shoulderRef = useRef<SVGGElement | null>(null);
  const elbowRef = useRef<SVGGElement | null>(null);
  const wristRef = useRef<SVGGElement | null>(null);
  const upperJawRef = useRef<SVGGElement | null>(null);
  const lowerJawRef = useRef<SVGGElement | null>(null);
  const reticleRef = useRef<SVGGElement | null>(null);

  useSvgRotateAttr(shoulderRef, shoulderDeg, prefersReduced);
  useSvgRotateAttr(elbowRef, elbowDeg, prefersReduced);
  useSvgRotateAttr(wristRef, wristDeg, prefersReduced);
  useSvgRotateAttr(upperJawRef, upperJawDeg, prefersReduced);
  useSvgRotateAttr(lowerJawRef, lowerJawDeg, prefersReduced);
  useSvgReticleAttr(reticleRef, clampPress, prefersReduced);

  const accentOrange = '#F05A1A';
  const accentHot = '#FF7A3D';
  const accentCyan = '#38BDF8';
  const jointCore = '#05070B';
  const bodyStroke = '#334155';

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 860 520"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-auto overflow-visible drop-shadow-[0_24px_48px_rgba(5,7,11,0.58)]"
    >
      <defs>
        <linearGradient id={`${uid}-gunmetal`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2A374C" />
          <stop offset="48%" stopColor="#131C2E" />
          <stop offset="100%" stopColor="#070B14" />
        </linearGradient>
        <linearGradient id={`${uid}-bevel`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#475569" stopOpacity="0.8" />
          <stop offset="50%" stopColor="#1E293B" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#090E18" />
        </linearGradient>
        <linearGradient id={`${uid}-chrome`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#E2E8F0" />
          <stop offset="50%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
        <radialGradient id={`${uid}-orange-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={accentOrange} stopOpacity="0.68" />
          <stop offset="55%" stopColor={accentOrange} stopOpacity="0.22" />
          <stop offset="100%" stopColor={accentOrange} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-cyan-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={accentCyan} stopOpacity="0.60" />
          <stop offset="60%" stopColor={accentCyan} stopOpacity="0.18" />
          <stop offset="100%" stopColor={accentCyan} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* BASE TURRET ANCHOR (Top-Right Machined Pedestal) */}
      <g transform={`translate(${R_SHOULDER_X}, ${R_SHOULDER_Y})`}>
        <path
          d="M -68 -64 L 122 -64 L 122 72 L -54 72 C -70 72 -82 60 -82 44 L -82 -50 C -82 -58 -76 -64 -68 -64 Z"
          fill={`url(#${uid}-gunmetal)`}
          stroke={bodyStroke}
          strokeWidth="2.5"
        />
        <path
          d="M -64 -58 L 116 -58 L 116 -46 L -64 -46 Z"
          fill={`url(#${uid}-bevel)`}
          opacity="0.7"
        />
        <path
          d="M 52 -42 L 66 -42 L 54 -22 L 40 -22 Z M 74 -42 L 88 -42 L 76 -22 L 62 -22 Z M 96 -42 L 110 -42 L 98 -22 L 84 -22 Z"
          fill={accentOrange}
          opacity="0.88"
        />
        <line x1="36" y1="8" x2="104" y2="8" stroke="#64748B" strokeWidth="3.5" strokeLinecap="round" opacity="0.6" />
        <line x1="36" y1="22" x2="104" y2="22" stroke="#64748B" strokeWidth="3.5" strokeLinecap="round" opacity="0.6" />
        <line x1="36" y1="36" x2="104" y2="36" stroke="#64748B" strokeWidth="3.5" strokeLinecap="round" opacity="0.6" />
        <circle cx="-54" cy="-42" r="4.5" fill="#94A3B8" stroke={jointCore} strokeWidth="1.5" />
        <circle cx="-54" cy="48" r="4.5" fill="#94A3B8" stroke={jointCore} strokeWidth="1.5" />
        <circle cx="96" cy="54" r="4.5" fill="#94A3B8" stroke={jointCore} strokeWidth="1.5" />

        {/* SHOULDER JOINT J1 (Native SVG rotate — strictly welded at local 0,0) */}
        <g
          ref={shoulderRef}
          data-arm="right"
          data-joint="shoulder"
          transform="rotate(0)"
        >
          <motion.circle
            cx="0"
            cy="0"
            r="72"
            fill={`url(#${uid}-orange-glow)`}
            style={prefersReduced ? { opacity: 0.5 } : { opacity: clampGlowOpacity }}
          />

          {/* Twin Hydraulic Cylinder Assembly */}
          <line
            x1="-18"
            y1="-46"
            x2="-228"
            y2="62"
            stroke="#475569"
            strokeWidth="16"
            strokeLinecap="round"
          />
          <line
            x1="-18"
            y1="-46"
            x2="-168"
            y2="31"
            stroke={`url(#${uid}-chrome)`}
            strokeWidth="7"
            strokeLinecap="round"
          />
          <circle cx="-18" cy="-46" r="8" fill={jointCore} stroke="#94A3B8" strokeWidth="2.5" />

          {/* Upper Arm Machined Main Boom */}
          <path
            d="M 16 -34 L -272 94 C -294 104 -300 132 -288 152 C -276 172 -250 176 -228 164 L 30 38 Z"
            fill={`url(#${uid}-gunmetal)`}
            stroke={bodyStroke}
            strokeWidth="3"
          />
          <path
            d="M 6 -28 L -264 94"
            stroke="#64748B"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.7"
          />
          <path
            d="M -42 2 L -218 82 L -202 114 L -26 34 Z"
            fill={jointCore}
            stroke={accentCyan}
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />
          <line
            x1="-46"
            y1="16"
            x2="-204"
            y2="88"
            stroke={accentCyan}
            strokeWidth="2"
            strokeDasharray="10 6"
            opacity="0.7"
          />
          <path
            d="M -8 -36 C -94 -4 -176 34 -252 86"
            stroke={accentOrange}
            strokeWidth="5.5"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M -8 -36 C -94 -4 -176 34 -252 86"
            stroke={accentHot}
            strokeWidth="1.5"
            strokeDasharray="6 8"
            strokeLinecap="round"
            fill="none"
          />

          {/* Shoulder Servo Housing + Illuminated Torque Arc */}
          <circle cx="0" cy="0" r="46" fill={jointCore} stroke={bodyStroke} strokeWidth="2.5" />
          <motion.circle
            cx="0"
            cy="0"
            r="41"
            stroke={accentOrange}
            strokeWidth="7"
            strokeDasharray="180 78"
            strokeLinecap="round"
            style={prefersReduced ? { opacity: 0.9 } : { opacity: clampGlowOpacity }}
          />
          <circle
            cx="0"
            cy="0"
            r="28"
            fill="#131C2E"
            stroke={accentCyan}
            strokeWidth="1.8"
            strokeDasharray="6 5"
          />
          <circle cx="0" cy="0" r="11" fill={accentOrange} />
          <circle cx="0" cy="0" r="4.5" fill={jointCore} />

          {/* ELBOW JOINT J2 (Translated to -256, 126; native SVG rotate strictly at 0,0) */}
          <g transform="translate(-256, 126)">
            <g
              ref={elbowRef}
              data-arm="right"
              data-joint="elbow"
              transform="rotate(0)"
            >
              <motion.circle
                cx="0"
                cy="0"
                r="58"
                fill={`url(#${uid}-orange-glow)`}
                style={prefersReduced ? { opacity: 0.45 } : { opacity: clampGlowOpacity }}
              />

              {/* Secondary Pneumatic Actuator Cylinder */}
              <line
                x1="-12"
                y1="38"
                x2="-212"
                y2="152"
                stroke="#475569"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <line
                x1="-74"
                y1="73"
                x2="-212"
                y2="152"
                stroke={`url(#${uid}-chrome)`}
                strokeWidth="5.5"
                strokeLinecap="round"
              />

              {/* Forearm Tapered CNC Housing */}
              <path
                d="M 16 -26 L -246 106 C -264 115 -270 136 -260 154 C -250 172 -228 176 -210 166 L 34 28 Z"
                fill={`url(#${uid}-gunmetal)`}
                stroke={bodyStroke}
                strokeWidth="3"
              />
              <path
                d="M 8 -20 L -238 106"
                stroke="#64748B"
                strokeWidth="1.8"
                opacity="0.65"
              />

              {/* Forearm Live OLED Stencil Telemetry Plate (Direct DOM ref — zero React re-renders) */}
              <g transform="translate(-194, 55) rotate(-27)">
                <rect
                  x="0"
                  y="0"
                  width="162"
                  height="26"
                  rx="4"
                  fill={jointCore}
                  stroke={accentCyan}
                  strokeOpacity="0.62"
                  strokeWidth="1.2"
                />
                <circle cx="12" cy="13" r="3.5" fill={accentOrange} />
                <text
                  ref={hudTextRef}
                  x="22"
                  y="16.5"
                  fill={accentCyan}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="var(--font-mono, monospace)"
                  letterSpacing="0.06em"
                >
                  {armLabel.slice(0, 20)}
                </text>
              </g>

              {/* Elbow Servo Ring */}
              <circle cx="0" cy="0" r="38" fill={jointCore} stroke={bodyStroke} strokeWidth="2" />
              <motion.circle
                cx="0"
                cy="0"
                r="33"
                stroke={accentOrange}
                strokeWidth="6.5"
                strokeDasharray="148 60"
                strokeLinecap="round"
                style={prefersReduced ? { opacity: 0.9 } : { opacity: clampGlowOpacity }}
              />
              <circle
                cx="0"
                cy="0"
                r="22"
                fill="#131C2E"
                stroke={accentCyan}
                strokeWidth="1.6"
                strokeDasharray="5 4"
              />
              <circle cx="0" cy="0" r="8.5" fill={accentOrange} />

              {/* WRIST & DUAL-JAW GRIPPER ASSEMBLY J3 (Translated to -238, 136) */}
              <g transform="translate(-238, 136)">
                <g
                  ref={wristRef}
                  data-arm="right"
                  data-joint="wrist"
                  transform="rotate(0)"
                >
                  <rect
                    x="-66"
                    y="-28"
                    width="68"
                    height="56"
                    rx="8"
                    fill={`url(#${uid}-gunmetal)`}
                    stroke={bodyStroke}
                    strokeWidth="2.5"
                  />
                  <line x1="-46" y1="-26" x2="-46" y2="26" stroke={accentOrange} strokeWidth="3.5" />
                  <line x1="-34" y1="-26" x2="-34" y2="26" stroke={accentCyan} strokeWidth="1.5" opacity="0.65" />

                  {/* UPPER HEAVY-DUTY SERRATED GRIPPER JAW */}
                  <g transform="translate(-58, -18)">
                    <g
                      ref={upperJawRef}
                      data-arm="right"
                      data-joint="upper-jaw"
                      transform="rotate(0)"
                    >
                      <path
                        d="M 0 0 L -54 -40 L -116 -22 L -108 -3 L -54 -18 L -8 12 Z"
                        fill={`url(#${uid}-gunmetal)`}
                        stroke={accentOrange}
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M -22 -6 L -54 -28 L -88 -18"
                        stroke="#94A3B8"
                        strokeWidth="1.6"
                        opacity="0.65"
                      />
                      <line
                        x1="-112"
                        y1="-18"
                        x2="-90"
                        y2="-4"
                        stroke={accentCyan}
                        strokeWidth="5.5"
                        strokeLinecap="round"
                      />
                      <circle cx="0" cy="0" r="6.5" fill={accentOrange} stroke={jointCore} strokeWidth="2" />
                    </g>
                  </g>

                  {/* LOWER HEAVY-DUTY SERRATED GRIPPER JAW */}
                  <g transform="translate(-58, 18)">
                    <g
                      ref={lowerJawRef}
                      data-arm="right"
                      data-joint="lower-jaw"
                      transform="rotate(0)"
                    >
                      <path
                        d="M 0 0 L -54 40 L -116 22 L -108 3 L -54 18 L -8 -12 Z"
                        fill={`url(#${uid}-gunmetal)`}
                        stroke={accentOrange}
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M -22 6 L -54 28 L -88 18"
                        stroke="#94A3B8"
                        strokeWidth="1.6"
                        opacity="0.65"
                      />
                      <line
                        x1="-112"
                        y1="18"
                        x2="-90"
                        y2="4"
                        stroke={accentCyan}
                        strokeWidth="5.5"
                        strokeLinecap="round"
                      />
                      <circle cx="0" cy="0" r="6.5" fill={accentOrange} stroke={jointCore} strokeWidth="2" />
                    </g>
                  </g>

                  {/* OPTICAL LASER-CLAMP RETICLE BETWEEN CLAWS (Pulses on pointerdown) */}
                  <motion.g
                    style={prefersReduced ? { opacity: 0.85 } : { opacity: laserOpacity }}
                  >
                    <line
                      x1="-66"
                      y1="0"
                      x2="-168"
                      y2="0"
                      stroke={accentCyan}
                      strokeWidth="1.8"
                      strokeDasharray="4 4"
                      opacity="0.88"
                    />
                    <g transform="translate(-164, 0)">
                      <g ref={reticleRef} transform="scale(1) rotate(0)">
                        <circle cx="0" cy="0" r="36" fill={`url(#${uid}-cyan-glow)`} />
                        <circle
                          cx="0"
                          cy="0"
                          r="21"
                          stroke={accentCyan}
                          strokeWidth="1.9"
                          strokeDasharray="5 4"
                        />
                        <circle cx="0" cy="0" r="10.5" stroke={accentOrange} strokeWidth="2" />
                        <circle cx="0" cy="0" r="3.8" fill={accentOrange} />
                        <line x1="-30" y1="0" x2="-14" y2="0" stroke={accentCyan} strokeWidth="1.6" />
                        <line x1="14" y1="0" x2="30" y2="0" stroke={accentCyan} strokeWidth="1.6" />
                        <line x1="0" y1="-30" x2="0" y2="-14" stroke={accentCyan} strokeWidth="1.6" />
                        <line x1="0" y1="14" x2="0" y2="30" stroke={accentCyan} strokeWidth="1.6" />
                      </g>
                    </g>
                  </motion.g>

                  {/* Wrist Servo Hub */}
                  <circle cx="0" cy="0" r="29" fill={jointCore} stroke={accentOrange} strokeWidth="5.5" />
                  <circle cx="0" cy="0" r="15" fill="#131C2E" stroke={accentCyan} strokeWidth="1.6" />
                  <circle cx="0" cy="0" r="6" fill={accentOrange} />
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
};

/* ============================================================================
 * LEFT 4-DOF OPTICAL SCANNER / STABILIZER ARM SVG
 * Opposing bilateral twin framing the left flank with glowing #38BDF8 optical
 * lens ring, machined CNC struts, #F05A1A servo torque rings, and LIDAR cone.
 * ========================================================================== */

interface LeftOpticalArmSvgProps {
  uid: string;
  armLabel: string;
  svgRef?: React.RefObject<SVGSVGElement | null>;
  hudTextRef?: React.RefObject<SVGTextElement | null>;
  shoulderDeg: MotionValue<number>;
  elbowDeg: MotionValue<number>;
  wristDeg: MotionValue<number>;
  caliperUpperDeg: MotionValue<number>;
  caliperLowerDeg: MotionValue<number>;
  clampGlowOpacity: MotionValue<number>;
  laserOpacity: MotionValue<number>;
  clampPress: MotionValue<number>;
  prefersReduced: boolean;
}

const LeftOpticalArmSvg: React.FC<LeftOpticalArmSvgProps> = ({
  uid,
  armLabel,
  svgRef,
  hudTextRef,
  shoulderDeg,
  elbowDeg,
  wristDeg,
  caliperUpperDeg,
  caliperLowerDeg,
  clampGlowOpacity,
  laserOpacity,
  clampPress,
  prefersReduced,
}) => {
  const shoulderRef = useRef<SVGGElement | null>(null);
  const elbowRef = useRef<SVGGElement | null>(null);
  const wristRef = useRef<SVGGElement | null>(null);
  const upperCalRef = useRef<SVGGElement | null>(null);
  const lowerCalRef = useRef<SVGGElement | null>(null);
  const reticleRef = useRef<SVGGElement | null>(null);

  useSvgRotateAttr(shoulderRef, shoulderDeg, prefersReduced);
  useSvgRotateAttr(elbowRef, elbowDeg, prefersReduced);
  useSvgRotateAttr(wristRef, wristDeg, prefersReduced);
  useSvgRotateAttr(upperCalRef, caliperUpperDeg, prefersReduced);
  useSvgRotateAttr(lowerCalRef, caliperLowerDeg, prefersReduced);
  useSvgReticleAttr(reticleRef, clampPress, prefersReduced);

  const accentOrange = '#F05A1A';
  const accentCyan = '#38BDF8';
  const jointCore = '#05070B';
  const bodyStroke = '#334155';

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 600 440"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-auto overflow-visible drop-shadow-[0_22px_44px_rgba(5,7,11,0.52)]"
    >
      <defs>
        <linearGradient id={`${uid}-l-gunmetal`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#263449" />
          <stop offset="52%" stopColor="#121C2E" />
          <stop offset="100%" stopColor="#070B14" />
        </linearGradient>
        <linearGradient id={`${uid}-l-chrome`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#E2E8F0" />
          <stop offset="50%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
        <linearGradient id={`${uid}-l-scancone`} x1="0" y1="0.5" x2="1" y2="0.5">
          <stop offset="0%" stopColor={accentCyan} stopOpacity="0.34" />
          <stop offset="65%" stopColor={accentCyan} stopOpacity="0.09" />
          <stop offset="100%" stopColor={accentCyan} stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${uid}-l-orange-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={accentOrange} stopOpacity="0.62" />
          <stop offset="58%" stopColor={accentOrange} stopOpacity="0.18" />
          <stop offset="100%" stopColor={accentOrange} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-l-cyan-lens`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.95" />
          <stop offset="35%" stopColor={accentCyan} stopOpacity="0.72" />
          <stop offset="72%" stopColor="#0369A1" stopOpacity="0.28" />
          <stop offset="100%" stopColor={accentCyan} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* BASE WALL PEDESTAL (Left Edge Machined Mount) */}
      <g transform={`translate(${L_SHOULDER_X}, ${L_SHOULDER_Y})`}>
        <path
          d="M -88 -62 L 42 -62 C 56 -62 66 -52 66 -38 L 66 38 C 66 52 56 62 42 62 L -88 62 Z"
          fill={`url(#${uid}-l-gunmetal)`}
          stroke={bodyStroke}
          strokeWidth="2.5"
        />
        {/* Caution Accent Bars */}
        <path
          d="M -68 -44 L -56 -44 L -46 -26 L -58 -26 Z M -48 -44 L -36 -44 L -26 -26 L -38 -26 Z"
          fill={accentOrange}
          opacity="0.88"
        />
        {/* Status Indicator Strips */}
        <line x1="-68" y1="16" x2="-24" y2="16" stroke={accentCyan} strokeWidth="2.5" strokeLinecap="round" opacity="0.75" />
        <line x1="-68" y1="28" x2="-34" y2="28" stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" opacity="0.65" />
        <circle cx="42" cy="-42" r="4" fill="#94A3B8" stroke={jointCore} strokeWidth="1.5" />
        <circle cx="42" cy="42" r="4" fill="#94A3B8" stroke={jointCore} strokeWidth="1.5" />

        {/* SHOULDER JOINT L_J1 (Native SVG rotate — strictly welded at local 0,0) */}
        <g
          ref={shoulderRef}
          data-arm="left"
          data-joint="shoulder"
          transform="rotate(0)"
        >
          <motion.circle
            cx="0"
            cy="0"
            r="58"
            fill={`url(#${uid}-l-orange-glow)`}
            style={prefersReduced ? { opacity: 0.45 } : { opacity: clampGlowOpacity }}
          />

          {/* Lower Stabilizer Damper Piston */}
          <line
            x1="14"
            y1="34"
            x2="146"
            y2="-40"
            stroke="#475569"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <line
            x1="46"
            y1="16"
            x2="138"
            y2="-36"
            stroke={`url(#${uid}-l-chrome)`}
            strokeWidth="5"
            strokeLinecap="round"
          />

          {/* Upper Machined CNC Boom (0,0 -> 156,-74) */}
          <path
            d="M -10 -26 L 146 -98 C 166 -107 186 -94 186 -72 C 186 -54 174 -42 158 -36 L 12 28 Z"
            fill={`url(#${uid}-l-gunmetal)`}
            stroke={bodyStroke}
            strokeWidth="2.6"
          />
          {/* Milled Weight-Relief Slot + Glowing Cyan Optical Fiber */}
          <path
            d="M 28 -22 L 128 -68 L 138 -48 L 38 -2 Z"
            fill={jointCore}
            stroke={accentCyan}
            strokeOpacity="0.52"
            strokeWidth="1.4"
          />
          <line
            x1="34"
            y1="-14"
            x2="130"
            y2="-58"
            stroke={accentCyan}
            strokeWidth="2"
            strokeDasharray="8 5"
            opacity="0.82"
          />
          {/* Orange Servo Harness */}
          <path
            d="M 10 -32 C 58 -54 102 -78 144 -92"
            stroke={accentOrange}
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />

          {/* Shoulder Servo Hub */}
          <circle cx="0" cy="0" r="38" fill={jointCore} stroke={bodyStroke} strokeWidth="2.2" />
          <motion.circle
            cx="0"
            cy="0"
            r="33"
            stroke={accentOrange}
            strokeWidth="6"
            strokeDasharray="148 58"
            strokeLinecap="round"
            style={prefersReduced ? { opacity: 0.9 } : { opacity: clampGlowOpacity }}
          />
          <circle cx="0" cy="0" r="22" fill="#131C2E" stroke={accentCyan} strokeWidth="1.6" strokeDasharray="5 4" />
          <circle cx="0" cy="0" r="8.5" fill={accentOrange} />

          {/* ELBOW JOINT L_J2 (Translated to 156, -74; native SVG rotate strictly at 0,0) */}
          <g transform="translate(156, -74)">
            <g
              ref={elbowRef}
              data-arm="left"
              data-joint="elbow"
              transform="rotate(0)"
            >
              {/* Forearm Optical Stabilizer Boom (0,0 -> 148, 66) */}
              <path
                d="M 10 -22 L 156 44 C 172 52 178 70 170 84 C 162 98 144 102 128 94 L -12 22 Z"
                fill={`url(#${uid}-l-gunmetal)`}
                stroke={bodyStroke}
                strokeWidth="2.6"
              />
              {/* Forearm Live OLED Telemetry Badge */}
              <g transform="translate(26, -2) rotate(24)">
                <rect
                  x="0"
                  y="0"
                  width="124"
                  height="22"
                  rx="3.5"
                  fill={jointCore}
                  stroke={accentCyan}
                  strokeOpacity="0.6"
                  strokeWidth="1.1"
                />
                <circle cx="10" cy="11" r="3" fill={accentCyan} />
                <text
                  ref={hudTextRef}
                  x="19"
                  y="14"
                  fill={accentCyan}
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="var(--font-mono, monospace)"
                  letterSpacing="0.06em"
                >
                  {armLabel.slice(0, 17)}
                </text>
              </g>

              {/* Elbow Servo Hub */}
              <circle cx="0" cy="0" r="30" fill={jointCore} stroke={bodyStroke} strokeWidth="2" />
              <motion.circle
                cx="0"
                cy="0"
                r="26"
                stroke={accentOrange}
                strokeWidth="5"
                strokeDasharray="116 48"
                strokeLinecap="round"
                style={prefersReduced ? { opacity: 0.9 } : { opacity: clampGlowOpacity }}
              />
              <circle cx="0" cy="0" r="16" fill="#131C2E" stroke={accentCyan} strokeWidth="1.5" />
              <circle cx="0" cy="0" r="6.5" fill={accentCyan} />

              {/* OPTICAL SCANNER GIMBAL HEAD L_J3 (Translated to 148, 66) */}
              <g transform="translate(148, 66)">
                <g
                  ref={wristRef}
                  data-arm="left"
                  data-joint="wrist"
                  transform="rotate(0)"
                >
                  {/* LIDAR Optical Scan Cone */}
                  <motion.g style={prefersReduced ? { opacity: 0.72 } : { opacity: laserOpacity }}>
                    <polygon
                      points="44,-14 176,-54 176,54 44,14"
                      fill={`url(#${uid}-l-scancone)`}
                    />
                    <line
                      x1="46"
                      y1="0"
                      x2="152"
                      y2="0"
                      stroke={accentCyan}
                      strokeWidth="1.5"
                      strokeDasharray="5 4"
                      opacity="0.82"
                    />
                    {/* Concentric Optical Target Reticle */}
                    <g transform="translate(152, 0)">
                      <g ref={reticleRef} transform="scale(1) rotate(0)">
                        <circle cx="0" cy="0" r="24" stroke={accentCyan} strokeWidth="1.6" strokeDasharray="6 4" />
                        <circle cx="0" cy="0" r="10" stroke={accentOrange} strokeWidth="1.6" />
                        <circle cx="0" cy="0" r="3" fill={accentCyan} />
                        <line x1="-18" y1="0" x2="-8" y2="0" stroke={accentCyan} strokeWidth="1.4" />
                        <line x1="8" y1="0" x2="18" y2="0" stroke={accentCyan} strokeWidth="1.4" />
                      </g>
                    </g>
                  </motion.g>

                  {/* Upper Stabilizer Caliper Prong */}
                  <g transform="translate(36, -18)">
                    <g
                      ref={upperCalRef}
                      data-arm="left"
                      data-joint="upper-caliper"
                      transform="rotate(0)"
                    >
                      <path
                        d="M 0 0 L 28 -20 L 66 -12 L 62 -2 L 26 -9 L 4 8 Z"
                        fill={`url(#${uid}-l-gunmetal)`}
                        stroke={accentOrange}
                        strokeWidth="2"
                        strokeLinejoin="round"
                      />
                      <circle cx="0" cy="0" r="4.5" fill={accentOrange} stroke={jointCore} strokeWidth="1.5" />
                    </g>
                  </g>

                  {/* Lower Stabilizer Caliper Prong */}
                  <g transform="translate(36, 18)">
                    <g
                      ref={lowerCalRef}
                      data-arm="left"
                      data-joint="lower-caliper"
                      transform="rotate(0)"
                    >
                      <path
                        d="M 0 0 L 28 20 L 66 12 L 62 2 L 26 9 L 4 -8 Z"
                        fill={`url(#${uid}-l-gunmetal)`}
                        stroke={accentOrange}
                        strokeWidth="2"
                        strokeLinejoin="round"
                      />
                      <circle cx="0" cy="0" r="4.5" fill={accentOrange} stroke={jointCore} strokeWidth="1.5" />
                    </g>
                  </g>

                  {/* Optical Camera / Scanner Housing Collar */}
                  <rect
                    x="-10"
                    y="-26"
                    width="56"
                    height="52"
                    rx="10"
                    fill={`url(#${uid}-l-gunmetal)`}
                    stroke={bodyStroke}
                    strokeWidth="2.4"
                  />
                  <line x1="16" y1="-24" x2="16" y2="24" stroke={accentOrange} strokeWidth="3" />

                  {/* Glowing #38BDF8 Cyan Optical Lens Ring */}
                  <circle cx="38" cy="0" r="24" fill={`url(#${uid}-l-cyan-lens)`} />
                  <circle cx="38" cy="0" r="18" fill={jointCore} stroke={accentCyan} strokeWidth="3.5" />
                  <circle cx="38" cy="0" r="11" fill="#0B2559" stroke={accentCyan} strokeWidth="1.6" strokeDasharray="4 3" />
                  <circle cx="38" cy="0" r="5" fill={accentCyan} />
                  <circle cx="35.5" cy="-2.5" r="1.8" fill="#FFFFFF" opacity="0.9" />

                  {/* Gimbal Pivot Core */}
                  <circle cx="0" cy="0" r="20" fill={jointCore} stroke={accentOrange} strokeWidth="4" />
                  <circle cx="0" cy="0" r="8" fill={accentCyan} />
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
};

export const RoboticArmGrabReveal: React.FC<RoboticArmGrabRevealProps> = ({
  children,
  className = '',
  armLabel = 'EIRA-6DOF · LOCK',
  leftArmLabel = 'OPT-4DOF · SCAN',
  theme = 'dark',
  id,
  pinned = true,
  interactiveIK = true,
  showLeftArm = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inViewRef = useRef<boolean>(false);
  const rightDesktopSvgRef = useRef<SVGSVGElement | null>(null);
  const leftDesktopSvgRef = useRef<SVGSVGElement | null>(null);
  const rightArmWrapRef = useRef<HTMLDivElement | null>(null);
  const leftArmWrapRef = useRef<HTMLDivElement | null>(null);

  // Direct DOM telemetry refs (ZERO React re-renders during pointer/scroll motion!)
  const hudCoordXRef = useRef<HTMLSpanElement | null>(null);
  const hudCoordYRef = useRef<HTMLSpanElement | null>(null);
  const hudRightJ1Ref = useRef<HTMLSpanElement | null>(null);
  const hudRightJ2Ref = useRef<HTMLSpanElement | null>(null);
  const hudLockRef = useRef<HTMLSpanElement | null>(null);
  const hudLeftJ1Ref = useRef<HTMLSpanElement | null>(null);
  const hudLeftJ2Ref = useRef<HTMLSpanElement | null>(null);
  const hudLeftModeRef = useRef<HTMLSpanElement | null>(null);
  const mobileJ1Ref = useRef<HTMLSpanElement | null>(null);
  const mobileJ2Ref = useRef<HTMLSpanElement | null>(null);
  const mobileLockRef = useRef<HTMLSpanElement | null>(null);
  const rightSvgHudRef = useRef<SVGTextElement | null>(null);
  const leftSvgHudRef = useRef<SVGTextElement | null>(null);

  const prefersReduced = Boolean(useReducedMotion());
  const uid = useId().replace(/:/g, '');
  const palette = THEME_PALETTES[theme];

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });

  // -------------------------------------------------------------------------
  // Real-time Mouse / Pointer 2-Link Inverse Kinematics MotionValues
  // -------------------------------------------------------------------------
  const pointerActiveRaw = useMotionValue(0);
  const pointerActive = useSpring(pointerActiveRaw, { stiffness: 75, damping: 22 });

  const clampPressRaw = useMotionValue(0);
  const clampPress = useSpring(clampPressRaw, CLAMP_SPRING);

  const ikRightJ1Raw = useMotionValue(4);
  const ikRightJ2Raw = useMotionValue(-14);
  const ikRightJ3Raw = useMotionValue(4);
  const ikRightJ1 = useSpring(ikRightJ1Raw, IK_SPRING);
  const ikRightJ2 = useSpring(ikRightJ2Raw, IK_SPRING);
  const ikRightJ3 = useSpring(ikRightJ3Raw, IK_SPRING);

  const ikLeftJ1Raw = useMotionValue(0);
  const ikLeftJ2Raw = useMotionValue(-10);
  const ikLeftJ3Raw = useMotionValue(4);
  const ikLeftJ1 = useSpring(ikLeftJ1Raw, IK_SPRING);
  const ikLeftJ2 = useSpring(ikLeftJ2Raw, IK_SPRING);
  const ikLeftJ3 = useSpring(ikLeftJ3Raw, IK_SPRING);

  // Scroll-driven sweep entrance & baseline articulation
  const rightArmX = useTransform(scrollYProgress, [0, 0.28, 0.52, 0.74, 1], ['24%', '0%', '-2%', '2%', '20%']);
  const rightArmY = useTransform(scrollYProgress, [0, 0.28, 0.52, 0.74, 1], ['-9%', '0%', '2%', '-2%', '-9%']);
  const leftArmX = useTransform(scrollYProgress, [0, 0.28, 0.52, 0.74, 1], ['-24%', '0%', '2%', '-1%', '-20%']);
  const leftArmY = useTransform(scrollYProgress, [0, 0.28, 0.52, 0.74, 1], ['10%', '0%', '-2%', '2%', '10%']);
  const armOpacity = useTransform(scrollYProgress, [0, 0.12, 0.84, 1], [0.76, 1, 1, 0.55]);

  // Mobile dedicated bilateral sweep
  const mobileRightArmX = useTransform(scrollYProgress, [0, 0.32, 0.7, 1], ['10%', '0%', '-1%', '8%']);
  const mobileLeftArmX = useTransform(scrollYProgress, [0, 0.32, 0.7, 1], ['-10%', '0%', '1%', '-8%']);

  // Baseline scroll joint trajectories (smoothly blended with live IK when pointer moves)
  const scrollRightJ1 = useTransform(scrollYProgress, [0, 0.3, 0.54, 0.74, 1], [-22, 6, 2, -2, -18]);
  const scrollRightJ2 = useTransform(scrollYProgress, [0, 0.3, 0.54, 0.74, 1], [32, -10, -6, 0, 26]);
  const scrollRightJ3 = useTransform(scrollYProgress, [0, 0.32, 0.54, 0.74, 1], [-16, 7, 4, 2, -12]);

  const scrollLeftJ1 = useTransform(scrollYProgress, [0, 0.3, 0.54, 0.74, 1], [20, -4, 3, -6, 18]);
  const scrollLeftJ2 = useTransform(scrollYProgress, [0, 0.3, 0.54, 0.74, 1], [-26, 8, -4, 10, -22]);
  const scrollLeftJ3 = useTransform(scrollYProgress, [0, 0.32, 0.54, 0.74, 1], [14, -4, 6, -4, 12]);

  // Blended joint angles (scroll choreography + live 2-link IK)
  const rightShoulderDeg = useTransform(
    [scrollRightJ1, ikRightJ1, pointerActive],
    ([s, ik, w]: number[]) => s * (1 - w * 0.85) + ik * w,
  );
  const rightElbowDeg = useTransform(
    [scrollRightJ2, ikRightJ2, pointerActive],
    ([s, ik, w]: number[]) => s * (1 - w * 0.85) + ik * w,
  );
  const rightWristDeg = useTransform(
    [scrollRightJ3, ikRightJ3, pointerActive],
    ([s, ik, w]: number[]) => s * (1 - w * 0.85) + ik * w,
  );

  const leftShoulderDeg = useTransform(
    [scrollLeftJ1, ikLeftJ1, pointerActive],
    ([s, ik, w]: number[]) => s * (1 - w * 0.85) + ik * w,
  );
  const leftElbowDeg = useTransform(
    [scrollLeftJ2, ikLeftJ2, pointerActive],
    ([s, ik, w]: number[]) => s * (1 - w * 0.85) + ik * w,
  );
  const leftWristDeg = useTransform(
    [scrollLeftJ3, ikLeftJ3, pointerActive],
    ([s, ik, w]: number[]) => s * (1 - w * 0.85) + ik * w,
  );

  // Dual gripper jaws: scroll approach + instant tight snap on pointerdown (numeric degrees for native SVG rotate!)
  const baseUpperJaw = useTransform(scrollYProgress, [0, 0.26, 0.4, 0.7, 0.86], [-26, -20, -6, -6, -22]);
  const baseLowerJaw = useTransform(scrollYProgress, [0, 0.26, 0.4, 0.7, 0.86], [26, 20, 6, 6, 22]);

  const upperJawDeg = useTransform(
    [baseUpperJaw, clampPress],
    ([base, press]: number[]) => clampNum(base + press * 18, -28, 8),
  );
  const lowerJawDeg = useTransform(
    [baseLowerJaw, clampPress],
    ([base, press]: number[]) => clampNum(base - press * 18, -8, 28),
  );

  const leftCaliperUpperDeg = useTransform(clampPress, (press) => -10 + press * 14);
  const leftCaliperLowerDeg = useTransform(clampPress, (press) => 10 - press * 14);

  // Servo glow & laser target reticle pulse on pointerdown
  const baseGlow = useTransform(scrollYProgress, [0.14, 0.36, 0.72, 0.9], [0.42, 0.92, 0.92, 0.42]);
  const clampGlowOpacity = useTransform(
    [baseGlow, clampPress],
    ([base, press]: number[]) => clampNum(base + press * 0.28, 0.35, 1),
  );
  const baseLaser = useTransform(scrollYProgress, [0.16, 0.34, 0.74, 0.9], [0.55, 0.92, 0.92, 0.45]);
  const laserOpacity = useTransform(
    [baseLaser, clampPress],
    ([base, press]: number[]) => clampNum(base + press * 0.25, 0.4, 1),
  );

  // Track intersection visibility so window pointer listeners idle completely off-screen
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      inViewRef.current = true;
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        inViewRef.current = Boolean(entries[0]?.isIntersecting);
      },
      { rootMargin: '180px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Passive window pointermove / pointerdown / pointerup IK driver (ZERO React setState!)
  useEffect(() => {
    if (prefersReduced || !interactiveIK || typeof window === 'undefined') return;

    let isDown = false;
    let lastClientX = window.innerWidth * 0.5;
    let lastClientY = window.innerHeight * 0.5;

    const updateTelemetryLock = (locked: boolean) => {
      const label = locked ? 'CLAMPED' : pointerActiveRaw.get() > 0.5 ? 'IK TRACK' : 'LOCKED';
      const scanLabel = locked ? 'SCAN LOCK' : pointerActiveRaw.get() > 0.5 ? 'OPT TRACK' : 'SCANNING';
      if (hudLockRef.current) hudLockRef.current.textContent = label;
      if (mobileLockRef.current) mobileLockRef.current.textContent = label;
      if (hudLeftModeRef.current) hudLeftModeRef.current.textContent = scanLabel;
      if (rightArmWrapRef.current) rightArmWrapRef.current.dataset.ikLock = label;
      if (leftArmWrapRef.current) leftArmWrapRef.current.dataset.ikLock = scanLabel;
    };

    const solveForPointer = (clientX: number, clientY: number) => {
      lastClientX = clientX;
      lastClientY = clientY;
      pointerActiveRaw.set(1);

      const vw = Math.max(window.innerWidth, 1);
      const vh = Math.max(window.innerHeight, 1);

      // RIGHT 6-DOF ARM IK
      const rSvg = rightDesktopSvgRef.current;
      const rRect = rSvg?.getBoundingClientRect();
      let rRawDx: number;
      let rRawDy: number;
      if (rRect && rRect.width > 40) {
        const scale = rRect.width / 860;
        const shX = rRect.left + R_SHOULDER_X * scale;
        const shY = rRect.top + R_SHOULDER_Y * scale;
        rRawDx = (clientX - shX) / scale;
        rRawDy = (clientY - shY) / scale;
      } else {
        // Mobile / fallback viewport-mapped IK coordinates
        rRawDx = -((1 - clampNum(clientX / vw, 0, 1)) * 780 + 140);
        rRawDy = clampNum(clientY / vh, 0, 1) * 520 + 60;
      }
      const rIK = solveRightArmIK(rRawDx, rRawDy);
      ikRightJ1Raw.set(rIK.j1);
      ikRightJ2Raw.set(rIK.j2);
      ikRightJ3Raw.set(rIK.j3);

      // LEFT 4-DOF OPTICAL ARM IK
      if (showLeftArm) {
        const lSvg = leftDesktopSvgRef.current;
        const lRect = lSvg?.getBoundingClientRect();
        let lRawDx: number;
        let lRawDy: number;
        if (lRect && lRect.width > 40) {
          const scale = lRect.width / 600;
          const shX = lRect.left + L_SHOULDER_X * scale;
          const shY = lRect.top + L_SHOULDER_Y * scale;
          lRawDx = (clientX - shX) / scale;
          lRawDy = (clientY - shY) / scale;
        } else {
          lRawDx = clampNum(clientX / vw, 0, 1) * 620 + 120;
          lRawDy = (clampNum(clientY / vh, 0, 1) - 0.5) * 440;
        }
        const lIK = solveLeftArmIK(lRawDx, lRawDy);
        ikLeftJ1Raw.set(lIK.j1);
        ikLeftJ2Raw.set(lIK.j2);
        ikLeftJ3Raw.set(lIK.j3);
      }

      // Direct DOM coordinate updates (zero React re-renders!)
      const xStr = String(Math.round(clientX)).padStart(4, '0');
      const yStr = String(Math.round(clientY)).padStart(4, '0');
      if (hudCoordXRef.current) hudCoordXRef.current.textContent = xStr;
      if (hudCoordYRef.current) hudCoordYRef.current.textContent = yStr;
      if (rightArmWrapRef.current) {
        rightArmWrapRef.current.dataset.ikX = xStr;
        rightArmWrapRef.current.dataset.ikY = yStr;
      }
      if (leftArmWrapRef.current) {
        leftArmWrapRef.current.dataset.ikX = xStr;
        leftArmWrapRef.current.dataset.ikY = yStr;
      }
      updateTelemetryLock(isDown);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!inViewRef.current) return;
      solveForPointer(e.clientX, e.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!inViewRef.current || e.touches.length === 0) return;
      const touch = e.touches[0];
      solveForPointer(touch.clientX, touch.clientY);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!inViewRef.current) return;
      isDown = true;
      clampPressRaw.set(1);
      solveForPointer(e.clientX, e.clientY);
    };

    const onPointerUp = () => {
      if (!isDown) return;
      isDown = false;
      clampPressRaw.set(0);
      updateTelemetryLock(false);
    };

    // Keep live joint angle DOM refs synced continuously as springs glide
    const unsubRJ1 = rightShoulderDeg.on('change', (v) => {
      const txt = formatDeg(v);
      if (hudRightJ1Ref.current) hudRightJ1Ref.current.textContent = txt;
      if (mobileJ1Ref.current) mobileJ1Ref.current.textContent = txt;
      if (rightArmWrapRef.current) rightArmWrapRef.current.dataset.ikJ1 = v.toFixed(1);
      if (rightSvgHudRef.current) {
        rightSvgHudRef.current.textContent = `J1 ${txt} · J2 ${formatDeg(rightElbowDeg.get())}`;
      }
    });
    const unsubRJ2 = rightElbowDeg.on('change', (v) => {
      const txt = formatDeg(v);
      if (hudRightJ2Ref.current) hudRightJ2Ref.current.textContent = txt;
      if (mobileJ2Ref.current) mobileJ2Ref.current.textContent = txt;
      if (rightArmWrapRef.current) rightArmWrapRef.current.dataset.ikJ2 = v.toFixed(1);
    });
    const unsubRJ3 = rightWristDeg.on('change', (v) => {
      if (rightArmWrapRef.current) rightArmWrapRef.current.dataset.ikJ3 = v.toFixed(1);
    });
    const unsubLJ1 = leftShoulderDeg.on('change', (v) => {
      const txt = formatDeg(v);
      if (hudLeftJ1Ref.current) hudLeftJ1Ref.current.textContent = txt;
      if (leftArmWrapRef.current) leftArmWrapRef.current.dataset.ikJ1 = v.toFixed(1);
      if (leftSvgHudRef.current) {
        leftSvgHudRef.current.textContent = `OPT ${txt} · ${formatDeg(leftElbowDeg.get())}`;
      }
    });
    const unsubLJ2 = leftElbowDeg.on('change', (v) => {
      const txt = formatDeg(v);
      if (hudLeftJ2Ref.current) hudLeftJ2Ref.current.textContent = txt;
      if (leftArmWrapRef.current) leftArmWrapRef.current.dataset.ikJ2 = v.toFixed(1);
    });
    const unsubLJ3 = leftWristDeg.on('change', (v) => {
      if (leftArmWrapRef.current) leftArmWrapRef.current.dataset.ikJ3 = v.toFixed(1);
    });

    // Re-solve smoothly on scroll if pointer was already active so aim stays locked
    const unsubScroll = scrollYProgress.on('change', () => {
      if (inViewRef.current && pointerActiveRaw.get() > 0.5) {
        solveForPointer(lastClientX, lastClientY);
      }
    });

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true, capture: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true, capture: true });

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('pointerup', onPointerUp, { capture: true });
      window.removeEventListener('pointercancel', onPointerUp, { capture: true });
      unsubRJ1();
      unsubRJ2();
      unsubRJ3();
      unsubLJ1();
      unsubLJ2();
      unsubLJ3();
      unsubScroll();
    };
  }, [
    prefersReduced,
    interactiveIK,
    showLeftArm,
    pointerActiveRaw,
    clampPressRaw,
    ikRightJ1Raw,
    ikRightJ2Raw,
    ikRightJ3Raw,
    ikLeftJ1Raw,
    ikLeftJ2Raw,
    ikLeftJ3Raw,
    rightShoulderDeg,
    rightElbowDeg,
    rightWristDeg,
    leftShoulderDeg,
    leftElbowDeg,
    leftWristDeg,
    scrollYProgress,
  ]);

  // Target showcase pulled & zoomed smoothly into center focus
  const contentScale = useTransform(scrollYProgress, [0, 0.34, 0.56, 0.76, 1], [0.87, 0.97, 1, 1, 0.96]);
  const contentX = useTransform(scrollYProgress, [0, 0.36, 0.56, 0.78, 1], ['3%', '1%', '0%', '0%', '-1%']);
  const contentY = useTransform(scrollYProgress, [0, 0.34, 0.56, 0.82, 1], [24, 6, 0, 0, -12]);
  const contentOpacity = useTransform(scrollYProgress, [0, 0.2, 0.86, 1], [0.76, 1, 1, 0.92]);

  const useStickyRunway = pinned && !prefersReduced;

  return (
    <div
      ref={containerRef}
      id={id}
      className={`relative overflow-x-clip ${
        useStickyRunway ? 'lg:min-h-[152vh]' : ''
      } ${className}`}
    >
      {/* Subtle CAD backdrop grid behind the cinema runway */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 z-0 opacity-75"
        style={getCadGridStyle(palette.gridLine)}
      />

      {/* Sticky Cinema Stage on Desktop (lg+); natural flow on mobile/tablet */}
      <div
        className={
          useStickyRunway
            ? 'relative lg:sticky lg:top-[76px] lg:min-h-[calc(100svh-4.75rem)] lg:flex lg:flex-col lg:justify-center'
            : 'relative'
        }
      >
        {/* MOBILE/TABLET (< lg): Compact Bilateral Twin-Arm Header Strip (320px+ safe, ZERO overlap on headlines/3D) */}
        <div
          aria-hidden="true"
          className="pointer-events-none select-none lg:hidden relative z-30 w-full overflow-hidden pb-2 pt-1"
        >
          <div className="flex items-end justify-between gap-2 px-3 sm:px-5">
            {showLeftArm ? (
              <motion.div
                style={prefersReduced ? undefined : { x: mobileLeftArmX }}
                className="w-[126px] min-[375px]:w-[144px] sm:w-[200px] -ml-4 -mb-2 shrink-0 will-change-transform"
              >
                <LeftOpticalArmSvg
                  uid={`${uid}-lm`}
                  armLabel={leftArmLabel}
                  shoulderDeg={leftShoulderDeg}
                  elbowDeg={leftElbowDeg}
                  wristDeg={leftWristDeg}
                  caliperUpperDeg={leftCaliperUpperDeg}
                  caliperLowerDeg={leftCaliperLowerDeg}
                  clampGlowOpacity={clampGlowOpacity}
                  laserOpacity={laserOpacity}
                  clampPress={clampPress}
                  prefersReduced={prefersReduced}
                />
              </motion.div>
            ) : (
              <div className="w-2 shrink-0" />
            )}

            <motion.div
              style={prefersReduced ? undefined : { x: mobileRightArmX }}
              className="w-[138px] min-[375px]:w-[158px] sm:w-[224px] -mr-4 -mb-2 shrink-0 will-change-transform"
            >
              <IndustrialArmSvg
                uid={`${uid}-rm`}
                armLabel={armLabel}
                shoulderDeg={rightShoulderDeg}
                elbowDeg={rightElbowDeg}
                wristDeg={rightWristDeg}
                upperJawDeg={upperJawDeg}
                lowerJawDeg={lowerJawDeg}
                clampGlowOpacity={clampGlowOpacity}
                laserOpacity={laserOpacity}
                clampPress={clampPress}
                prefersReduced={prefersReduced}
              />
            </motion.div>
          </div>

          {/* Compact Dual-Arm Telemetry Pill safely tucked between strip & headline */}
          <div className="mt-1.5 flex justify-center px-3">
            <div
              style={{
                backgroundColor: palette.tokenBg,
                borderTopColor: palette.tokenBorder,
                borderRightColor: palette.tokenBorder,
                borderBottomColor: palette.tokenBorder,
                borderLeftColor: '#F05A1A',
              }}
              className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 border border-l-2 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.11em] tabular-nums"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F05A1A]" />
              <span style={{ color: palette.muted }}>
                J1{' '}
                <span ref={mobileJ1Ref} style={{ color: palette.text }} className="font-semibold">
                  +04°
                </span>
              </span>
              <span style={{ color: palette.muted }}>
                J2{' '}
                <span ref={mobileJ2Ref} style={{ color: palette.text }} className="font-semibold">
                  -14°
                </span>
              </span>
              <span style={{ color: palette.muted }}>
                <span
                  ref={mobileLockRef}
                  style={{ color: palette.accentSecondary }}
                  className="font-semibold"
                >
                  LOCKED
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Mid-ground Showcase Target pulled & zoomed into center focus */}
        <motion.div
          style={
            prefersReduced
              ? undefined
              : {
                  scale: contentScale,
                  x: contentX,
                  y: contentY,
                  opacity: contentOpacity,
                }
          }
          className="relative z-10 w-full will-change-transform"
        >
          {children}
        </motion.div>

        {/* DESKTOP (lg+) LEFT 4-DOF FOREGROUND OPTICAL SCANNER / STABILIZER ARM (z-30, non-blocking, below top-left headline) */}
        {showLeftArm && (
          <motion.div
            ref={leftArmWrapRef}
            data-robotic-arm="left-optical"
            data-ik-j1="0.0"
            data-ik-j2="-10.0"
            data-ik-j3="4.0"
            data-ik-lock="SCANNING"
            aria-hidden="true"
            style={
              prefersReduced
                ? undefined
                : {
                    x: leftArmX,
                    y: leftArmY,
                    opacity: armOpacity,
                  }
            }
            className="pointer-events-none select-none hidden lg:block absolute top-[62%] -translate-y-1/2 -left-8 xl:-left-6 2xl:-left-4 z-30 w-[340px] xl:w-[410px] 2xl:w-[480px] will-change-transform"
          >
            <LeftOpticalArmSvg
              uid={`${uid}-ld`}
              armLabel={leftArmLabel}
              svgRef={leftDesktopSvgRef}
              hudTextRef={leftSvgHudRef}
              shoulderDeg={leftShoulderDeg}
              elbowDeg={leftElbowDeg}
              wristDeg={leftWristDeg}
              caliperUpperDeg={leftCaliperUpperDeg}
              caliperLowerDeg={leftCaliperLowerDeg}
              clampGlowOpacity={clampGlowOpacity}
              laserOpacity={laserOpacity}
              clampPress={clampPress}
              prefersReduced={prefersReduced}
            />

            {/* Left Optical Turret Telemetry Pill anchored cleanly BELOW arm pedestal (clear of 05/05 E-LineBot card badge) */}
            <div
              style={{
                backgroundColor: palette.tokenBg,
                borderTopColor: palette.tokenBorder,
                borderRightColor: palette.tokenBorder,
                borderBottomColor: palette.tokenBorder,
                borderLeftColor: '#38BDF8',
              }}
              className="ml-10 xl:ml-12 -mt-6 w-fit flex items-center gap-2.5 border border-l-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.13em] tabular-nums shadow-[0_8px_24px_rgba(5,7,11,0.28)]"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#38BDF8]" />
              <span style={{ color: palette.muted }}>
                L-J1{' '}
                <span ref={hudLeftJ1Ref} style={{ color: palette.text }} className="font-semibold">
                  +00°
                </span>
              </span>
              <span style={{ backgroundColor: palette.hairline }} className="h-3 w-px" />
              <span style={{ color: palette.muted }}>
                L-J2{' '}
                <span ref={hudLeftJ2Ref} style={{ color: palette.text }} className="font-semibold">
                  -10°
                </span>
              </span>
              <span style={{ backgroundColor: palette.hairline }} className="h-3 w-px" />
              <span
                ref={hudLeftModeRef}
                style={{ color: palette.accentSecondary }}
                className="font-semibold"
              >
                SCANNING
              </span>
            </div>
          </motion.div>
        )}

        {/* DESKTOP (lg+) RIGHT 6-DOF FOREGROUND ARTICULATED INDUSTRIAL GRAB ARM (z-30, non-blocking, mouse-tracking IK) */}
        <motion.div
          ref={rightArmWrapRef}
          data-robotic-arm="right-grab"
          data-ik-j1="4.0"
          data-ik-j2="-14.0"
          data-ik-j3="4.0"
          data-ik-x="0720"
          data-ik-y="0450"
          data-ik-lock="LOCKED"
          aria-hidden="true"
          style={
            prefersReduced
              ? undefined
              : {
                  x: rightArmX,
                  y: rightArmY,
                  opacity: armOpacity,
                }
          }
          className="pointer-events-none select-none hidden lg:block absolute top-2 xl:top-3 -right-14 xl:-right-10 2xl:-right-6 z-30 w-[560px] xl:w-[660px] 2xl:w-[760px] will-change-transform"
        >
          {/* Live IK & Joint Telemetry Pill anchored cleanly inside top-right viewport below navbar */}
          <div
            style={{
              backgroundColor: palette.tokenBg,
              borderTopColor: palette.tokenBorder,
              borderRightColor: '#F05A1A',
              borderBottomColor: palette.tokenBorder,
              borderLeftColor: palette.tokenBorder,
            }}
            className="ml-auto mr-16 xl:mr-20 mb-1 w-fit flex items-center gap-2.5 border border-r-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.13em] tabular-nums shadow-[0_8px_24px_rgba(5,7,11,0.28)]"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#F05A1A]" />
            <span style={{ color: palette.muted }}>
              X{' '}
              <span ref={hudCoordXRef} style={{ color: palette.text }} className="font-semibold">
                0720
              </span>
            </span>
            <span style={{ color: palette.muted }}>
              Y{' '}
              <span ref={hudCoordYRef} style={{ color: palette.text }} className="font-semibold">
                0450
              </span>
            </span>
            <span style={{ backgroundColor: palette.hairline }} className="h-3 w-px" />
            <span style={{ color: palette.muted }}>
              J1{' '}
              <span ref={hudRightJ1Ref} style={{ color: palette.text }} className="font-semibold">
                +04°
              </span>
            </span>
            <span style={{ color: palette.muted }}>
              J2{' '}
              <span ref={hudRightJ2Ref} style={{ color: palette.text }} className="font-semibold">
                -14°
              </span>
            </span>
            <span style={{ backgroundColor: palette.hairline }} className="h-3 w-px" />
            <span
              ref={hudLockRef}
              style={{ color: palette.accentSecondary }}
              className="font-semibold"
            >
              LOCKED
            </span>
          </div>

          <IndustrialArmSvg
            uid={`${uid}-rd`}
            armLabel={armLabel}
            svgRef={rightDesktopSvgRef}
            hudTextRef={rightSvgHudRef}
            shoulderDeg={rightShoulderDeg}
            elbowDeg={rightElbowDeg}
            wristDeg={rightWristDeg}
            upperJawDeg={upperJawDeg}
            lowerJawDeg={lowerJawDeg}
            clampGlowOpacity={clampGlowOpacity}
            laserOpacity={laserOpacity}
            clampPress={clampPress}
            prefersReduced={prefersReduced}
          />
        </motion.div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. ParallaxDepthStage (Cinema Movie-Depth Bilateral Edition)
 * 3-Plane Z-Depth Section Wrapper with BIG Foreground Left + Right Layers:
 *   Plane 1 (Back, z-0)   : 64px Tile.pt CAD blueprint grid + giant drifting
 *                           watermark at 4-6% opacity.
 *   Plane 2 (Mid, z-10)   : Children content with scroll-linked zoom/scale
 *                           (0.94 -> 1.0 -> 0.97) + sculptural curved mask.
 *   Plane 3 (Front, z-25) : Big unmistakable opposing foreground movie layers:
 *     - LEFT PLANE (1.55x) : Oversized translucent machined Servo Ring &
 *                            Optical Inspection Loupe (220–276px rotating
 *                            like a cinema lens) + vertical editorial folio
 *                            strip (`EIRA // ISSUE 2026 · MAKATI, PH`).
 *     - RIGHT PLANE (1.65x): Opposing scrolling CAD Vernier Caliper Scale &
 *                            Anodized Corner Bracket with live #F05A1A depth
 *                            indicator + gutter spec tokens.
 *     - Adapted cleanly on sm/md (corner optical glass + bracket) & 320px safe.
 * ========================================================================== */

export interface FloatingToken {
  label: string;
  value: string;
  side: 'left' | 'right';
}

export interface ParallaxDepthStageProps {
  watermark: string;
  chapterNum: string;
  chapterLabel: string;
  theme: ScrollyTheme;
  showCadGrid?: boolean;
  floatingTokens?: FloatingToken[];
  children: React.ReactNode;
  className?: string;
  id?: string;
  curvedMask?: boolean;
  /** Render oversized bilateral foreground movie/magazine optical + caliper layers, default true */
  foregroundLayers?: boolean;
  /** Vertical editorial folio text on the left foreground flank */
  folioLabel?: string;
  /** Allow wider 1440px container on ultrawide screens */
  wide?: boolean;
}

export const ParallaxDepthStage: React.FC<ParallaxDepthStageProps> = ({
  watermark,
  chapterNum,
  chapterLabel,
  theme,
  showCadGrid = true,
  floatingTokens = [],
  children,
  className = '',
  id,
  curvedMask = true,
  foregroundLayers = true,
  folioLabel = 'EIRA // ISSUE 2026 · MAKATI, PH',
  wide = false,
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const prefersReduced = Boolean(useReducedMotion());
  const uid = useId().replace(/:/g, '');
  const palette = THEME_PALETTES[theme];

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });

  // Plane 1: Horizontal watermark drift
  const watermarkX = useTransform(scrollYProgress, [0, 1], ['-10%', '10%']);

  // Plane 2: Mid-ground smooth zoom/scale (0.94 -> 1.0 -> 0.97)
  const midScale = useTransform(scrollYProgress, [0, 0.3, 0.72, 1], [0.95, 1, 1, 0.97]);
  const midOpacity = useTransform(scrollYProgress, [0, 0.16, 0.86, 1], [0.8, 1, 1, 0.92]);

  // Plane 3A (Left, 1.55x parallax): Cinema Servo Ring & Optical Inspection Loupe + Folio
  const leftPlaneY = useTransform(scrollYProgress, [0, 1], [148, -148]);
  const loupeRotate = useTransform(scrollYProgress, [0, 1], [-46, 46]);
  const loupeCounterRotate = useTransform(scrollYProgress, [0, 1], [34, -34]);

  // Plane 3B (Right, 1.65x opposing parallax): Giant CAD Vernier Caliper & Anodized Bracket
  const rightPlaneY = useTransform(scrollYProgress, [0, 1], [-156, 156]);
  const vernierY = useTransform(scrollYProgress, [0, 1], [-88, 88]);
  const coordTick = useTransform(scrollYProgress, (p) =>
    `Z ${(p * 120).toFixed(1).padStart(5, '0')}`,
  );
  const caliperDepthReadout = useTransform(scrollYProgress, (p) =>
    `${(p * 240).toFixed(0).padStart(3, '0')}MM`,
  );

  const leftTokens = floatingTokens.filter((t) => t.side === 'left');
  const rightTokens = floatingTokens.filter((t) => t.side === 'right');

  return (
    <section
      ref={sectionRef}
      id={id}
      style={{
        backgroundColor: palette.bg,
        color: palette.text,
      }}
      className={`relative overflow-x-clip py-14 sm:py-20 md:py-28 lg:py-32 ${
        curvedMask ? 'rounded-b-[28px] sm:rounded-b-[36px] md:rounded-b-[52px]' : ''
      } ${className}`}
    >
      {/* PLANE 1 (Back, z-0): 64px CAD Blueprint Grid + Giant Drifting Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden"
      >
        {showCadGrid && (
          <div
            className="absolute inset-0"
            style={getCadGridStyle(palette.gridLine)}
          />
        )}

        <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
          <motion.span
            style={
              prefersReduced
                ? { color: palette.watermark }
                : { x: watermarkX, color: palette.watermark }
            }
            className="font-display font-bold uppercase whitespace-nowrap leading-none tracking-[-0.04em] text-[clamp(3.75rem,15vw,15rem)] will-change-transform"
          >
            {watermark}
          </motion.span>
        </div>
      </div>

      {/* PLANE 2 (Mid, z-10): Chapter Header + Scroll-Linked Zoom Children */}
      <motion.div
        style={
          prefersReduced
            ? undefined
            : {
                scale: midScale,
                opacity: midOpacity,
              }
        }
        className={`relative z-10 mx-auto w-full ${
          wide ? 'max-w-[1440px]' : 'max-w-[1280px]'
        } px-4 min-[375px]:px-5 sm:px-8 lg:px-12 will-change-transform`}
      >
        {/* Architectural CAD Chapter Strip */}
        <div
          style={{ borderBottomColor: palette.hairline }}
          className="mb-8 sm:mb-10 md:mb-14 flex items-center justify-between gap-3 border-b pb-3.5 sm:pb-4"
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <span
              style={{ color: palette.accentText }}
              className="font-mono text-xs font-semibold tracking-[0.14em] tabular-nums shrink-0"
            >
              {chapterNum}
            </span>
            <span
              style={{ backgroundColor: palette.hairline }}
              className="h-3.5 w-px shrink-0"
              aria-hidden="true"
            />
            <span
              style={{ color: palette.muted }}
              className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.14em] sm:tracking-[0.16em] truncate"
            >
              {chapterLabel}
            </span>
          </div>

          <div
            style={{ color: palette.muted }}
            className="hidden sm:flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.14em] tabular-nums shrink-0"
          >
            <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#38BDF8]" />
            <span>SEC · {chapterNum}</span>
            <span style={{ backgroundColor: palette.hairline }} className="h-3 w-px" />
            <motion.span>{prefersReduced ? 'Z 060.0' : coordTick}</motion.span>
          </div>
        </div>

        {/* Main Content Slot */}
        {children}
      </motion.div>

      {/* PLANE 3 (Front, z-[25]): BIG BILATERAL FOREGROUND MOVIE / MAGAZINE DEPTH LAYERS */}
      {foregroundLayers && (
        <>
          {/* TABLET / MEDIUM (sm..lg) Clean Corner-Tucked Optical Arc & Anodized Corner Bracket */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none hidden sm:block lg:hidden absolute inset-0 z-[25] overflow-hidden"
          >
            <motion.div
              style={prefersReduced ? undefined : { rotate: loupeRotate }}
              className="absolute -left-20 top-10 opacity-45 will-change-transform"
            >
              <OpticalInspectionLoupe
                uid={`${uid}-m`}
                size={156}
                strokeColor={palette.cadVector}
                accentColor={palette.cadVectorStrong}
                glassFill={palette.lensGlass}
                secondaryColor={palette.accentSecondary}
                counterRotate={loupeCounterRotate}
                prefersReduced={prefersReduced}
              />
            </motion.div>
            <div className="absolute right-2 top-12 opacity-45">
              <AnodizedCornerBracket
                strokeColor={palette.cadVector}
                accentColor={palette.cadVectorStrong}
                fillColor={palette.bracketFill}
              />
            </div>
          </div>

          {/* DESKTOP (lg+): LEFT FOREGROUND PLANE (1.55x Parallax) — Oversized Optical Loupe + Folio Strip */}
          <motion.div
            data-parallax-plane="left-foreground"
            aria-hidden="true"
            style={prefersReduced ? undefined : { y: leftPlaneY }}
            className="pointer-events-none select-none hidden lg:block absolute inset-y-0 left-0 z-[25] w-[260px] xl:w-[300px] will-change-transform"
          >
            {/* Oversized Translucent Machined Servo Ring & Optical Inspection Loupe (224–276px) */}
            <motion.div
              style={prefersReduced ? undefined : { rotate: loupeRotate }}
              className="absolute -left-[124px] xl:-left-[108px] 2xl:-left-[76px] top-[12%] opacity-90 will-change-transform"
            >
              <div className="w-[224px] xl:w-[264px] 2xl:w-[280px]">
                <OpticalInspectionLoupe
                  uid={`${uid}-d`}
                  size={276}
                  strokeColor={palette.cadVector}
                  accentColor={palette.cadVectorStrong}
                  glassFill={palette.lensGlass}
                  secondaryColor={palette.accentSecondary}
                  counterRotate={loupeCounterRotate}
                  prefersReduced={prefersReduced}
                />
              </div>
            </motion.div>

            {/* Bold Vertical Editorial Folio Strip (EIRA // ISSUE 2026 · MAKATI, PH) */}
            <div
              style={{
                borderRightColor: palette.hairline,
                color: palette.muted,
              }}
              className="hidden xl:flex absolute left-4 top-[54%] -translate-y-1/2 items-center gap-3 border-r pr-2.5 py-3"
            >
              <span
                className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] whitespace-nowrap"
                style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
              >
                <span style={{ color: palette.accentText }}>●</span>{' '}
                {folioLabel}
              </span>
            </div>

            {/* Top-Left CAD Crosshair (Elevated clear of bottom-left Chat FAB) */}
            <div className="hidden xl:flex absolute left-5 top-14 items-center gap-2 opacity-80">
              <CadCrosshair color="#F05A1A" />
              <span
                style={{ color: palette.muted }}
                className="font-mono text-[10px] tracking-[0.14em] tabular-nums"
              >
                X 0064.0
              </span>
            </div>

            {/* Left Gutter Floating Micro-Spec Tokens (Elevated at top-[28%] above Chat FAB) */}
            {leftTokens.length > 0 && (
              <div className="hidden xl:flex absolute left-4 top-[28%] flex-col gap-3 max-w-[146px]">
                {leftTokens.map((token, idx) => (
                  <div
                    key={`left-${token.label}-${idx}`}
                    style={{
                      backgroundColor: palette.tokenBg,
                      borderTopColor: palette.tokenBorder,
                      borderRightColor: palette.tokenBorder,
                      borderBottomColor: palette.tokenBorder,
                      borderLeftColor: '#F05A1A',
                    }}
                    className="border border-l-2 px-2.5 py-2 backdrop-blur-[2px]"
                  >
                    <div
                      style={{ color: palette.muted }}
                      className="font-mono text-[9px] uppercase tracking-[0.14em] leading-tight"
                    >
                      {token.label}
                    </div>
                    <div
                      style={{ color: palette.accentText }}
                      className="mt-0.5 font-mono text-[11px] font-semibold tracking-[0.06em] tabular-nums"
                    >
                      {token.value}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>

          {/* DESKTOP (lg+): RIGHT FOREGROUND PLANE (1.65x Opposing Parallax) — Giant Vernier Caliper + Anodized Bracket */}
          <motion.div
            data-parallax-plane="right-foreground"
            aria-hidden="true"
            style={prefersReduced ? undefined : { y: rightPlaneY }}
            className="pointer-events-none select-none hidden lg:block absolute inset-y-0 right-0 z-[25] w-[180px] xl:w-[220px] will-change-transform"
          >
            {/* Top-Right Anodized CNC Corner Bracket */}
            <div className="absolute right-4 xl:right-8 top-[12%] opacity-85">
              <AnodizedCornerBracket
                strokeColor={palette.cadVector}
                accentColor={palette.cadVectorStrong}
                fillColor={palette.bracketFill}
              />
            </div>

            {/* Giant Scrolling CAD Vernier Caliper Scale with Live Orange Depth Indicator */}
            <div className="absolute right-2 xl:right-5 top-[48%] -translate-y-1/2 opacity-90 flex items-center gap-1.5">
              <div
                style={{
                  backgroundColor: palette.tokenBg,
                  borderTopColor: palette.tokenBorder,
                  borderRightColor: '#F05A1A',
                  borderBottomColor: palette.tokenBorder,
                  borderLeftColor: palette.tokenBorder,
                }}
                className="hidden 2xl:block border border-r-2 px-2 py-1 font-mono text-[9px] font-semibold tracking-[0.12em] tabular-nums"
              >
                <motion.span style={{ color: palette.accentText }}>
                  {prefersReduced ? '120MM' : caliperDepthReadout}
                </motion.span>
              </div>
              <CadCaliperScale
                strokeColor={palette.cadVector}
                accentColor={palette.cadVectorStrong}
                bracketFill={palette.bracketFill}
                vernierY={vernierY}
                prefersReduced={prefersReduced}
              />
            </div>

            {/* Bottom-Right CAD Crosshair */}
            <div className="hidden xl:flex absolute right-8 bottom-24 items-center gap-2 opacity-80">
              <span
                style={{ color: palette.muted }}
                className="font-mono text-[10px] tracking-[0.14em] tabular-nums"
              >
                Y 0128.0
              </span>
              <CadCrosshair color="#38BDF8" />
            </div>

            {/* Right Gutter Floating Micro-Spec Tokens */}
            {rightTokens.length > 0 && (
              <div className="hidden xl:flex absolute right-10 top-[24%] flex-col gap-3 max-w-[146px]">
                {rightTokens.map((token, idx) => (
                  <div
                    key={`right-${token.label}-${idx}`}
                    style={{
                      backgroundColor: palette.tokenBg,
                      borderTopColor: palette.tokenBorder,
                      borderRightColor: palette.accentSecondary,
                      borderBottomColor: palette.tokenBorder,
                      borderLeftColor: palette.tokenBorder,
                    }}
                    className="border border-r-2 px-2.5 py-2 text-right backdrop-blur-[2px]"
                  >
                    <div
                      style={{ color: palette.muted }}
                      className="font-mono text-[9px] uppercase tracking-[0.14em] leading-tight"
                    >
                      {token.label}
                    </div>
                    <div
                      style={{ color: palette.accentSecondary }}
                      className="mt-0.5 font-mono text-[11px] font-semibold tracking-[0.06em] tabular-nums"
                    >
                      {token.value}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        </>
      )}
    </section>
  );
};

const CadCrosshair: React.FC<{ color: string }> = ({ color }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <line x1="8" y1="0" x2="8" y2="16" stroke={color} strokeWidth="1.2" />
    <line x1="0" y1="8" x2="16" y2="8" stroke={color} strokeWidth="1.2" />
    <circle cx="8" cy="8" r="2.5" stroke={color} strokeWidth="1.2" />
  </svg>
);

const OpticalInspectionLoupe: React.FC<{
  uid: string;
  size: number;
  strokeColor: string;
  accentColor: string;
  glassFill: string;
  secondaryColor: string;
  counterRotate: MotionValue<number>;
  prefersReduced: boolean;
}> = ({
  uid,
  size,
  strokeColor,
  accentColor,
  glassFill,
  secondaryColor,
  counterRotate,
  prefersReduced,
}) => {
  const innerTransform = useTransform(counterRotate, (r) => `rotate(${r.toFixed(2)}deg)`);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 280 280"
      fill="none"
      className="w-full h-auto"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${uid}-loupe-glass`} cx="38%" cy="34%" r="66%">
          <stop offset="0%" stopColor={secondaryColor} stopOpacity="0.22" />
          <stop offset="52%" stopColor={glassFill} stopOpacity="1" />
          <stop offset="100%" stopColor={secondaryColor} stopOpacity="0.02" />
        </radialGradient>
      </defs>

      {/* Translucent Optical Glass Disc */}
      <circle cx="140" cy="140" r="122" fill={`url(#${uid}-loupe-glass)`} />

      {/* Outer Knurled Servo Bezel */}
      <circle cx="140" cy="140" r="132" stroke={strokeColor} strokeWidth="1.4" strokeDasharray="3 5" />
      <circle cx="140" cy="140" r="118" stroke={strokeColor} strokeWidth="2.2" />
      <circle cx="140" cy="140" r="98" stroke={strokeColor} strokeWidth="1.2" />

      {/* Machined Orange Focus Arcs */}
      <path
        d="M 140 16 A 124 124 0 0 1 258 104"
        stroke={accentColor}
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path
        d="M 140 264 A 124 124 0 0 1 36 206"
        stroke={secondaryColor}
        strokeOpacity="0.65"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Precision 15-degree Vernier Lens Ticks */}
      {Array.from({ length: 24 }).map((_, idx) => {
        const deg = idx * 15;
        const major = deg % 45 === 0;
        return (
          <line
            key={deg}
            x1="140"
            y1={major ? '12' : '18'}
            x2="140"
            y2="30"
            stroke={major ? accentColor : strokeColor}
            strokeWidth={major ? '2.2' : '1.1'}
            transform={`rotate(${deg} 140 140)`}
          />
        );
      })}

      {/* Counter-Rotating Inner Cinema Aperture Iris */}
      <g transform="translate(140, 140)">
        <motion.g
          style={
            prefersReduced
              ? undefined
              : { transform: innerTransform, transformOrigin: '0px 0px' }
          }
        >
          <circle cx="0" cy="0" r="72" stroke={secondaryColor} strokeOpacity="0.55" strokeWidth="1.4" strokeDasharray="16 8" />
          <circle cx="0" cy="0" r="44" stroke={accentColor} strokeOpacity="0.7" strokeWidth="1.5" />
          <line x1="-88" y1="0" x2="-52" y2="0" stroke={strokeColor} strokeWidth="1.2" />
          <line x1="52" y1="0" x2="88" y2="0" stroke={strokeColor} strokeWidth="1.2" />
          <line x1="0" y1="-88" x2="0" y2="-52" stroke={strokeColor} strokeWidth="1.2" />
          <line x1="0" y1="52" x2="0" y2="88" stroke={strokeColor} strokeWidth="1.2" />
          <circle cx="0" cy="0" r="5" fill={accentColor} />
        </motion.g>
      </g>
    </svg>
  );
};

const AnodizedCornerBracket: React.FC<{
  strokeColor: string;
  accentColor: string;
  fillColor: string;
}> = ({ strokeColor, accentColor, fillColor }) => (
  <svg width="86" height="86" viewBox="0 0 86 86" fill="none" aria-hidden="true">
    <path
      d="M 6 6 L 80 6 L 80 80 L 62 80 L 62 24 L 6 24 Z"
      fill={fillColor}
      stroke={strokeColor}
      strokeWidth="1.5"
    />
    <path d="M 22 6 L 80 6 L 80 34" stroke={accentColor} strokeWidth="3" />
    <circle cx="71" cy="15" r="3" fill={accentColor} />
    <circle cx="15" cy="15" r="2.2" stroke={strokeColor} strokeWidth="1.2" />
    <circle cx="71" cy="71" r="2.2" stroke={strokeColor} strokeWidth="1.2" />
  </svg>
);

const CadCaliperScale: React.FC<{
  strokeColor: string;
  accentColor: string;
  bracketFill: string;
  vernierY: MotionValue<number>;
  prefersReduced: boolean;
}> = ({ strokeColor, accentColor, bracketFill, vernierY, prefersReduced }) => (
  <svg width="68" height="310" viewBox="0 0 68 310" fill="none" aria-hidden="true">
    {/* Machined Caliper Spine Rail */}
    <rect
      x="38"
      y="8"
      width="22"
      height="294"
      rx="3"
      fill={bracketFill}
      stroke={strokeColor}
      strokeWidth="1.4"
    />
    <line x1="38" y1="8" x2="38" y2="302" stroke={strokeColor} strokeWidth="1.4" />
    {Array.from({ length: 29 }).map((_, idx) => {
      const y = 16 + idx * 10;
      const major = idx % 5 === 0;
      return (
        <line
          key={idx}
          x1={major ? '20' : '30'}
          y1={y}
          x2={major ? '52' : '44'}
          y2={y}
          stroke={major ? accentColor : strokeColor}
          strokeWidth={major ? '1.8' : '1'}
        />
      );
    })}

    {/* Sliding Live Orange Vernier Depth Jaw */}
    <g transform="translate(0, 155)">
      <motion.g style={prefersReduced ? undefined : { y: vernierY }}>
        <path
          d="M 4 -12 L 24 -12 L 34 0 L 24 12 L 4 12 Z"
          fill={bracketFill}
          stroke="#F05A1A"
          strokeWidth="1.8"
        />
        <polygon points="10,-4 20,0 10,4" fill="#F05A1A" />
        <line x1="20" y1="0" x2="64" y2="0" stroke="#F05A1A" strokeWidth="2" />
        <circle cx="52" cy="0" r="3" fill="#38BDF8" />
      </motion.g>
    </g>
  </svg>
);

/* ============================================================================
 * 3. ScrollScrubHeadline (Extra High v2)
 * Splits a headline string into words and scrubs each word's opacity
 * (0.18 -> 1.0) and micro-lift (8px -> 0px) strictly tied to container scroll
 * progress. Tightened offset ['start 0.92', 'center 0.54'] ensures 100% of
 * words reach full opacity when the section is centered in viewport.
 * ========================================================================== */

export interface ScrollScrubHeadlineProps {
  text: string;
  as?: 'h1' | 'h2' | 'h3' | 'p';
  className?: string;
  accentWords?: string[];
  accentColor?: 'orange' | 'cyan' | 'cobalt' | 'emerald' | 'amber' | (string & {});
}

interface ScrubWordProps {
  word: string;
  progress: MotionValue<number>;
  range: [number, number];
  isAccent: boolean;
  accentHex: string;
  reduced: boolean;
}

const ScrubWord: React.FC<ScrubWordProps> = ({
  word,
  progress,
  range,
  isAccent,
  accentHex,
  reduced,
}) => {
  const opacity = useTransform(progress, range, [0.18, 1]);
  const y = useTransform(progress, range, [8, 0]);

  if (reduced) {
    return (
      <span
        style={isAccent ? { color: accentHex } : undefined}
        className="inline-block mr-[0.26em] last:mr-0"
      >
        {word}
      </span>
    );
  }

  return (
    <motion.span
      style={{
        opacity,
        y,
        color: isAccent ? accentHex : undefined,
      }}
      className="inline-block mr-[0.26em] last:mr-0 will-change-transform"
    >
      {word}
    </motion.span>
  );
};

export const ScrollScrubHeadline: React.FC<ScrollScrubHeadlineProps> = ({
  text,
  as = 'h2',
  className = '',
  accentWords = [],
  accentColor = 'orange',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReduced = Boolean(useReducedMotion());

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start 0.92', 'center 0.54'],
  });

  const words = text.trim().split(/\s+/).filter(Boolean);
  const accentSet = new Set(accentWords.map((w) => w.toLowerCase()));
  const accentHexMap: Record<string, string> = {
    orange: '#F05A1A',
    cyan: '#38BDF8',
    cobalt: '#1D4ED8',
    emerald: '#0D9488',
    amber: '#D97706',
  };
  const accentHex = accentHexMap[accentColor] ?? accentColor;

  const Tag = as;
  const total = Math.max(words.length, 1);
  const windowSize = Math.min(0.28, Math.max(0.14, 1.4 / total));

  return (
    <div ref={containerRef} className="min-w-0">
      <Tag className={`font-display leading-[1.08] tracking-[-0.025em] text-balance ${className}`}>
        {words.map((word, idx) => {
          const cleanWord = word.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
          const isAccent = accentSet.has(cleanWord) || accentSet.has(word.toLowerCase());
          const start = total > 1 ? (idx / (total - 1)) * (1 - windowSize) : 0;
          const end = Math.min(1, start + windowSize);

          return (
            <ScrubWord
              key={`${word}-${idx}`}
              word={word}
              progress={scrollYProgress}
              range={[start, end]}
              isAccent={isAccent}
              accentHex={accentHex}
              reduced={prefersReduced}
            />
          );
        })}
      </Tag>
    </div>
  );
};

/* ============================================================================
 * 4. ZoomSlideTransition (Extra High v2)
 * Dramatic cinema zoom-in / zoom-out slide container
 * (scale: 0.87 -> 1.0 -> 0.94, borderRadius: 44px -> 0px -> 44px)
 * ========================================================================== */

export interface ZoomSlideTransitionProps {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
  theme?: ScrollyTheme;
  id?: string;
}

export const ZoomSlideTransition: React.FC<ZoomSlideTransitionProps> = ({
  children,
  className = '',
  innerClassName = '',
  theme = 'dark',
  id,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const palette = THEME_PALETTES[theme];

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });

  const scale = useTransform(scrollYProgress, [0, 0.24, 0.76, 1], [0.89, 1, 1, 0.95]);
  const borderRadius = useTransform(scrollYProgress, [0, 0.24, 0.76, 1], [44, 0, 0, 44]);
  const y = useTransform(scrollYProgress, [0, 0.24, 0.76, 1], [24, 0, 0, -18]);
  const opacity = useTransform(scrollYProgress, [0, 0.14, 0.86, 1], [0.8, 1, 1, 0.9]);

  return (
    <div ref={containerRef} id={id} className={`relative w-full overflow-x-clip ${className}`}>
      <motion.div
        style={
          prefersReduced
            ? { backgroundColor: palette.bg, color: palette.text }
            : {
                scale,
                borderRadius,
                y,
                opacity,
                backgroundColor: palette.bg,
                color: palette.text,
              }
        }
        className={`relative w-full overflow-hidden will-change-transform ${innerClassName}`}
      >
        {children}
      </motion.div>
    </div>
  );
};

/* ============================================================================
 * 5. CurtainLiftFinale (Extra High v2 — True Inkwell Sticky Curtain Reveal)
 * Dark rounded sculptural curtain (z-20) physically scrolls upward to uncover
 * a sticky bottom-0 architectural finale stage with full-contrast edge-to-edge
 * EROVOUTIKA wordmark, clean CTA bar, safe-area inset padding, and crisp
 * Tile.pt CAD title-block strip (320px–1920px+ verified).
 * ========================================================================== */

export interface CurtainLiftCTA {
  label: string;
  href?: string;
  onClick?: () => void;
  variant?: 'primary' | 'secondary';
}

export interface CurtainLiftFinaleProps {
  curtainContent?: React.ReactNode;
  ctas?: CurtainLiftCTA[];
  eyebrow?: string;
  headline?: string;
  wordmark?: string;
  copyright?: string | null;
  stageTheme?: 'light' | 'cream';
  curtainTheme?: 'dark' | 'navy' | 'cobalt' | 'emerald';
  className?: string;
  id?: string;
}

const DEFAULT_CTAS: CurtainLiftCTA[] = [
  { label: 'Launch Virtual Arena', href: '#arena', variant: 'primary' },
  { label: 'Explore EIRA Programs', href: '#programs', variant: 'secondary' },
];

export const CurtainLiftFinale: React.FC<CurtainLiftFinaleProps> = ({
  curtainContent,
  ctas = DEFAULT_CTAS,
  eyebrow = 'EROVOUTIKA INTERNATIONAL ROBOTICS ACADEMY · MAKATI, PH',
  headline = 'Built for real hardware, live arenas, and industry certification.',
  wordmark = 'EROVOUTIKA',
  copyright = '© 2026 Erovoutika Robotics & Automation Solutions. All rights reserved.',
  stageTheme = 'cream',
  curtainTheme = 'navy',
  className = '',
  id,
}) => {
  const footerRef = useRef<HTMLElement>(null);
  const prefersReduced = Boolean(useReducedMotion());

  const { scrollYProgress } = useScroll({
    target: footerRef,
    offset: ['start end', 'end end'],
  });

  const wordmarkY = useTransform(scrollYProgress, [0.35, 0.92], [28, 0]);
  const wordmarkScale = useTransform(scrollYProgress, [0.35, 0.92], [0.96, 1]);
  const wordmarkOpacity = useTransform(scrollYProgress, [0.25, 0.55], [0.84, 1]);

  const stageBg = stageTheme === 'cream' ? '#FBF6EE' : '#FFFFFF';
  const stageInk = stageTheme === 'cream' ? '#07162E' : '#05070B';
  const titleBlockBg = stageTheme === 'cream' ? '#F5EFE6' : '#F7F7F5';
  const curtainPalette = THEME_PALETTES[curtainTheme];

  return (
    <footer
      ref={footerRef}
      id={id}
      style={{ backgroundColor: stageBg, color: stageInk }}
      className={`relative overflow-x-clip ${className}`}
    >
      {/* RISING SCULPTURAL CURTAIN (z-20) */}
      <div
        style={{ backgroundColor: curtainPalette.bg, color: curtainPalette.text }}
        className="relative z-20 overflow-hidden rounded-b-[28px] sm:rounded-b-[40px] md:rounded-b-[56px] shadow-[0_32px_64px_rgba(7,22,46,0.42)]"
      >
        {curtainContent ? (
          curtainContent
        ) : (
          <div className="h-10 sm:h-12 md:h-16 w-full" aria-hidden="true" />
        )}
      </div>

      {/* UNCOVERED ARCHITECTURAL FINALE (z-10, True Inkwell sticky bottom-0 + iOS safe-area bottom inset) */}
      <div
        className={`relative z-10 pt-12 sm:pt-14 md:pt-20 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] md:pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] ${
          prefersReduced ? '' : 'md:sticky md:bottom-0'
        }`}
        style={{
          backgroundColor: stageBg,
          ...getCadGridStyle(
            stageTheme === 'cream'
              ? 'rgba(217, 119, 6, 0.075)'
              : 'rgba(5, 7, 11, 0.048)',
          ),
        }}
      >
        {/* Top Clean CTA Bar */}
        <div className="mx-auto max-w-[1280px] px-4 min-[375px]:px-5 sm:px-8 lg:px-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[#07162E]/16 pb-8 sm:pb-9 md:pb-12">
            <div className="min-w-0">
              <div className="flex items-start sm:items-center gap-2 font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.14em] sm:tracking-[0.16em] text-[#475569]">
                <span className="mt-1 sm:mt-0 inline-block h-2 w-2 shrink-0 rounded-full bg-[#F05A1A]" />
                <span className="leading-snug break-words">{eyebrow}</span>
              </div>
              <p
                style={{ color: stageInk }}
                className="mt-3 font-display text-[clamp(1.35rem,4.4vw,2.35rem)] font-semibold leading-[1.12] tracking-[-0.025em] max-w-xl text-balance"
              >
                {headline}
              </p>
            </div>

            {ctas.length > 0 && (
              <div className="flex w-full sm:w-auto flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 shrink-0">
                {ctas.map((cta, idx) => {
                  const isPrimary = (cta.variant ?? (idx === 0 ? 'primary' : 'secondary')) === 'primary';
                  const baseClasses =
                    'inline-flex items-center justify-center min-h-[44px] w-full sm:w-auto px-5 sm:px-6 py-2.5 text-sm font-semibold tracking-[-0.01em] rounded-lg transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F05A1A]';
                  const variantClasses = isPrimary
                    ? 'bg-[#C2410C] text-[#FFFFFF] hover:bg-[#9A3412]'
                    : 'bg-transparent text-[#07162E] border border-[#07162E]/30 hover:border-[#07162E] hover:bg-[#07162E]/5';

                  if (cta.href && !cta.onClick) {
                    return (
                      <a
                        key={`${cta.label}-${idx}`}
                        href={cta.href}
                        className={`${baseClasses} ${variantClasses}`}
                      >
                        {cta.label}
                      </a>
                    );
                  }

                  return (
                    <button
                      key={`${cta.label}-${idx}`}
                      type="button"
                      onClick={cta.onClick}
                      className={`${baseClasses} ${variantClasses}`}
                    >
                      {cta.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Colossal Crisp Full-Contrast Edge-to-Edge EROVOUTIKA Wordmark */}
        <motion.div
          style={
            prefersReduced
              ? undefined
              : {
                  y: wordmarkY,
                  scale: wordmarkScale,
                  opacity: wordmarkOpacity,
                }
          }
          className="w-full px-2 sm:px-4 md:px-6 pt-8 pb-6 md:pt-14 md:pb-12 will-change-transform overflow-hidden"
        >
          <svg
            viewBox="0 0 1200 185"
            className="w-full h-auto block select-none"
            role="img"
            aria-label={wordmark}
          >
            <text
              x="600"
              y="152"
              textAnchor="middle"
              textLength="1184"
              lengthAdjust="spacingAndGlyphs"
              fill={stageInk}
              fontFamily="var(--font-display, 'Space Grotesk', system-ui, sans-serif)"
              fontWeight="700"
              fontSize="168"
              letterSpacing="-0.03em"
            >
              {wordmark}
            </text>
          </svg>
        </motion.div>

        {/* Tile.pt Architectural CAD Title-Block Strip (320px safe) */}
        <div className="mx-auto max-w-[1280px] px-4 min-[375px]:px-5 sm:px-8 lg:px-12">
          <div
            style={{ backgroundColor: titleBlockBg, color: stageInk }}
            className="grid grid-cols-1 md:grid-cols-3 border border-[#07162E]/22 font-mono text-[9.5px] min-[375px]:text-[10px] sm:text-[11px] uppercase tracking-[0.09em] sm:tracking-[0.11em]"
          >
            <div className="flex items-center justify-start gap-2 px-3.5 sm:px-4 py-2.5 sm:py-3 border-b md:border-b-0 md:border-r border-[#07162E]/20 min-w-0">
              <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#F05A1A]" />
              <span className="break-words">DRAWN BY EROVOUTIKA · MAKATI, PH</span>
            </div>
            <div className="flex items-center justify-start md:justify-center gap-2 px-3.5 sm:px-4 py-2.5 sm:py-3 border-b md:border-b-0 md:border-r border-[#07162E]/20 tabular-nums min-w-0">
              <span>SHEET 01 / 01 · SCALE 1:1</span>
            </div>
            <div className="flex items-center justify-start md:justify-end gap-2 px-3.5 sm:px-4 py-2.5 sm:py-3 min-w-0">
              <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#1D4ED8]" />
              <span className="break-words">COMPTIA AUTHORIZED · PRC CPD ECE-2022-014</span>
            </div>
          </div>

          {copyright && (
            <div className="mt-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 font-mono text-[9.5px] sm:text-[10px] text-[#475569] tracking-[0.05em] sm:tracking-[0.06em]">
              <span>{copyright}</span>
              <span>EIRA · ROBOTICS · AI · AUTOMATION</span>
            </div>
          )}
        </div>
      </div>
    </footer>
  );
};
