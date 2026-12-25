export interface StoryChapterMeta {
  index: number;
  num: string;
  id: string;
  title: string;
  shortLabel: string;
  startP: number;
  focusP: number;
  endP: number;
  accentHex: string;
  theme: 'dark' | 'light';
  /** Active Erovoutika hardware platform or academy milestone highlighted in this chapter */
  platform: string;
  /** Verified hardware specification or credential badge */
  specBadge: string;
  /** Official arena, school reach, or accreditation credit */
  arenaCredit: string;
  /** Compact editorial reel tag for cinema HUD overlays */
  viewerTag: string;
  /** Back-plane 3-plane Z-depth architectural display watermark */
  watermark: string;
}

export const STORY_CHAPTERS: readonly StoryChapterMeta[] = [
  {
    index: 0,
    num: '01',
    id: 'hero',
    title: 'Robotics Academy',
    shortLabel: 'Awakening',
    startP: 0.0,
    focusP: 0.0,
    endP: 0.052,
    accentHex: '#38BDF8',
    theme: 'dark',
    platform: 'Yanshee 17-DOF Humanoid',
    specBadge: '17 Smart Servos · RPi 4B',
    arenaCredit: 'Makati, PH · 61 Partner Schools',
    viewerTag: 'REEL 01 // AWAKENING',
    watermark: 'YANSHEE',
  },
  {
    index: 1,
    num: '02',
    id: 'mission',
    title: 'Built by Engineers',
    shortLabel: 'Classroom Mission',
    startP: 0.052,
    focusP: 0.078,
    endP: 0.106,
    accentHex: '#F05A1A',
    theme: 'dark',
    platform: 'EIRA Robotics Curriculum',
    specBadge: '56,000+ Learners · 170+ Mentors',
    arenaCredit: 'CompTIA Authorized · PRC ECE-2022-014',
    viewerTag: 'REEL 02 // CLASSROOM',
    watermark: 'ENGINEERED',
  },
  {
    index: 2,
    num: '03',
    id: 'architecture',
    title: '17-DOF Architecture',
    shortLabel: 'Hardware Frame',
    startP: 0.106,
    focusP: 0.132,
    endP: 0.158,
    accentHex: '#1D4ED8',
    theme: 'light',
    platform: 'Yanshee 17-DOF Frame',
    specBadge: 'STM32 + RPi 4 · ROS & OpenCV',
    arenaCredit: 'CompTIA Authorized · Open SDK',
    viewerTag: 'REEL 03 // ARCHITECTURE',
    watermark: '17-DOF',
  },
  {
    index: 3,
    num: '04',
    id: 'manifesto',
    title: 'Engineering Manifesto',
    shortLabel: 'Manifesto',
    startP: 0.158,
    focusP: 0.184,
    endP: 0.21,
    accentHex: '#F05A1A',
    theme: 'light',
    platform: 'Erovoutika Engineering',
    specBadge: '25+ Years · 61 PH Schools',
    arenaCredit: 'PRC CPD ECE-2022-014 · PESMS Awardee',
    viewerTag: 'REEL 04 // MANIFESTO',
    watermark: 'MANIFESTO',
  },
  {
    index: 4,
    num: '05',
    id: 'parade',
    title: '5-Platform Fleet',
    shortLabel: 'Fleet Parade',
    startP: 0.21,
    focusP: 0.242,
    endP: 0.275,
    accentHex: '#F05A1A',
    theme: 'light',
    platform: '5-Platform Robot Fleet',
    specBadge: 'Maze · Line · Archery · Sumo · Soccer',
    arenaCredit: 'Engineered in Makati · Built to Compete',
    viewerTag: 'REEL 05 // FLEET PARADE',
    watermark: 'THE FLEET',
  },
  {
    index: 5,
    num: '06',
    id: 'mazebot',
    title: 'Ero-MazeBot V1',
    shortLabel: 'Autonomous Maze',
    startP: 0.275,
    focusP: 0.318,
    endP: 0.365,
    accentHex: '#06B6D4',
    theme: 'light',
    platform: 'ERO-MAZEBOT V1',
    specBadge: '5× Sharp IR · GY-521 6-Axis IMU',
    arenaCredit: 'Flood-Fill Solver · 4×3 Micromouse',
    viewerTag: 'REEL 06 // MAZEBOT',
    watermark: 'SOLVE',
  },
  {
    index: 6,
    num: '07',
    id: 'linebot',
    title: 'E-LineBot V1',
    shortLabel: 'Line Follower',
    startP: 0.365,
    focusP: 0.422,
    endP: 0.495,
    accentHex: '#F05A1A',
    theme: 'light',
    platform: 'E-LineBot V1',
    specBadge: '15-Ch Curved IR · CD74HC4067 Mux',
    arenaCredit: 'Robolutions & CRABS Line Tracing',
    viewerTag: 'REEL 07 // LINEBOT',
    watermark: 'TRACE',
  },
  {
    index: 7,
    num: '08',
    id: 'archery-draw',
    title: 'E-Archery V1',
    shortLabel: 'Bow Draw',
    startP: 0.495,
    focusP: 0.53,
    endP: 0.565,
    accentHex: '#0D9488',
    theme: 'light',
    platform: 'E-Archery V1',
    specBadge: 'MG996R Elevation · HC-SR04 Sonar',
    arenaCredit: 'ESP32 + 2×18650 · Recurve Launcher',
    viewerTag: 'REEL 08 // ARCHERY',
    watermark: 'LOCK ON',
  },
  {
    index: 8,
    num: '09',
    id: 'archery-hit',
    title: 'Precision Impact',
    shortLabel: 'Bullseye Hit',
    startP: 0.565,
    focusP: 0.592,
    endP: 0.62,
    accentHex: '#047857',
    theme: 'light',
    platform: 'E-Archery V1 Arena',
    specBadge: '20+ Official Competition Categories',
    arenaCredit: 'Robolutions · ERamps · CRABS',
    viewerTag: 'REEL 09 // BULLSEYE',
    watermark: 'BULLSEYE',
  },
  {
    index: 9,
    num: '10',
    id: 'megasumo',
    title: 'E-Mega Sumo V1',
    shortLabel: 'Sumo Clash',
    startP: 0.62,
    focusP: 0.705,
    endP: 0.785,
    accentHex: '#EA580C',
    theme: 'light',
    platform: 'E-MEGA SUMO V1',
    specBadge: '4WD High-Grip · 3-Facet Sharp IR',
    arenaCredit: 'Angled Steel Plow · National Dojo',
    viewerTag: 'REEL 10 // MEGA SUMO',
    watermark: 'CLASH',
  },
  {
    index: 10,
    num: '11',
    id: 'soccerbot',
    title: 'E-SoccerBot V1',
    shortLabel: 'Arena Goal',
    startP: 0.785,
    focusP: 0.85,
    endP: 0.915,
    accentHex: '#10B981',
    theme: 'dark',
    platform: 'E-SoccerBot V1',
    specBadge: 'Dual TT Motors · Front Kicker Scoop',
    arenaCredit: 'eROBOLUTION 3v3 Autonomous Pitch',
    viewerTag: 'REEL 11 // SOCCERBOT',
    watermark: 'CROQUETA',
  },
  {
    index: 11,
    num: '12',
    id: 'impact',
    title: 'National Impact',
    shortLabel: 'Obsidian Stage',
    startP: 0.915,
    focusP: 0.938,
    endP: 0.96,
    accentHex: '#F59E0B',
    theme: 'dark',
    platform: 'EIRA National Reach',
    specBadge: '56,000+ Learners · 61 PH Schools',
    arenaCredit: 'CompTIA Authorized · PRC ECE-2022-014',
    viewerTag: 'REEL 12 // IMPACT',
    watermark: 'IMPACT',
  },
  {
    index: 12,
    num: '13',
    id: 'showcase',
    title: 'Interactive 3D Studio',
    shortLabel: '6-Model Studio',
    startP: 0.96,
    focusP: 1.0,
    endP: 1.0,
    accentHex: '#F05A1A',
    theme: 'light',
    platform: '6-Model 3D Robotics Studio',
    specBadge: 'Live Interactive Orbit · 1:1 Scale',
    arenaCredit: 'Erovoutika Academy · Makati, PH',
    viewerTag: 'REEL 13 // 3D STUDIO',
    watermark: 'EROVOUTIKA',
  },
] as const;

type Rgb = readonly [number, number, number];

interface PaletteStop {
  p: number;
  bg: Rgb;
  glowA: Rgb;
  glowAAlpha: number;
  glowB: Rgb;
  glowBAlpha: number;
  accent: Rgb;
  /** Strict WCAG AA+ (>= 4.5:1) small-text accent hex paired with this stop's background */
  accentTextHex: string;
  rim: Rgb;
  vignetteAlpha: number;
}

// Continuous 13-beat cinema LUT color grading across harmonious Erovoutika Brand Color Worlds
// (ZERO violet/lavender at stops or transition midpoints; plateaus hold crisp saturation across each chapter).
const PALETTE_STOPS: readonly PaletteStop[] = [
  // Ch 01 Awakening: Deep Marine Navy (#061329) + Electric Sky #38BDF8 & Kinetic Orange #F05A1A
  { p: 0.0, bg: [6, 19, 41], glowA: [56, 189, 248], glowAAlpha: 0.2, glowB: [240, 90, 26], glowBAlpha: 0.1, accent: [56, 189, 248], accentTextHex: '#38BDF8', rim: [56, 189, 248], vignetteAlpha: 0.42 },
  { p: 0.044, bg: [6, 19, 41], glowA: [56, 189, 248], glowAAlpha: 0.2, glowB: [240, 90, 26], glowBAlpha: 0.1, accent: [56, 189, 248], accentTextHex: '#38BDF8', rim: [56, 189, 248], vignetteAlpha: 0.42 },

  // Ch 02 Classroom Mission: Blueprint Navy (#081B38) + Warm Ember #F05A1A & Cyan #38BDF8
  { p: 0.058, bg: [8, 27, 56], glowA: [56, 189, 248], glowAAlpha: 0.14, glowB: [240, 90, 26], glowBAlpha: 0.18, accent: [240, 90, 26], accentTextHex: '#FF8A4C', rim: [240, 90, 26], vignetteAlpha: 0.36 },
  { p: 0.098, bg: [8, 27, 56], glowA: [56, 189, 248], glowAAlpha: 0.14, glowB: [240, 90, 26], glowBAlpha: 0.18, accent: [240, 90, 26], accentTextHex: '#FF8A4C', rim: [240, 90, 26], vignetteAlpha: 0.36 },

  // Ch 03 Architecture: Sunlit Editorial Cream (#FAF4EA) + Robotics Cobalt #1D4ED8
  { p: 0.114, bg: [250, 244, 234], glowA: [29, 78, 216], glowAAlpha: 0.115, glowB: [240, 90, 26], glowBAlpha: 0.07, accent: [29, 78, 216], accentTextHex: '#1D4ED8', rim: [96, 165, 250], vignetteAlpha: 0.05 },
  { p: 0.15, bg: [250, 244, 234], glowA: [29, 78, 216], glowAAlpha: 0.115, glowB: [240, 90, 26], glowBAlpha: 0.07, accent: [29, 78, 216], accentTextHex: '#1D4ED8', rim: [96, 165, 250], vignetteAlpha: 0.05 },

  // Ch 04 Manifesto: Warm Editorial Ivory (#FBF6EE) + Kinetic Orange #C2410C / #F05A1A
  { p: 0.166, bg: [251, 246, 238], glowA: [37, 99, 235], glowAAlpha: 0.065, glowB: [240, 90, 26], glowBAlpha: 0.11, accent: [240, 90, 26], accentTextHex: '#C2410C', rim: [251, 146, 60], vignetteAlpha: 0.04 },
  { p: 0.202, bg: [251, 246, 238], glowA: [37, 99, 235], glowAAlpha: 0.065, glowB: [240, 90, 26], glowBAlpha: 0.11, accent: [240, 90, 26], accentTextHex: '#C2410C', rim: [251, 146, 60], vignetteAlpha: 0.04 },

  // Ch 05 Fleet Parade: Crisp Cobalt Ice (#EAF2FF) + Kinetic Orange #F05A1A + Cobalt #2563EB
  { p: 0.22, bg: [234, 242, 255], glowA: [37, 99, 235], glowAAlpha: 0.14, glowB: [240, 90, 26], glowBAlpha: 0.105, accent: [240, 90, 26], accentTextHex: '#1D4ED8', rim: [96, 165, 250], vignetteAlpha: 0.06 },
  { p: 0.266, bg: [234, 242, 255], glowA: [37, 99, 235], glowAAlpha: 0.14, glowB: [240, 90, 26], glowBAlpha: 0.105, accent: [240, 90, 26], accentTextHex: '#1D4ED8', rim: [96, 165, 250], vignetteAlpha: 0.06 },

  // Ch 06 Ero-MazeBot: Sonar Teal-Mint (#E2F5F2) + Deep Teal #0F766E / Cyan #06B6D4
  { p: 0.285, bg: [226, 245, 242], glowA: [6, 182, 212], glowAAlpha: 0.165, glowB: [15, 118, 110], glowBAlpha: 0.115, accent: [6, 182, 212], accentTextHex: '#0F766E', rim: [45, 212, 191], vignetteAlpha: 0.07 },
  { p: 0.356, bg: [226, 245, 242], glowA: [6, 182, 212], glowAAlpha: 0.165, glowB: [15, 118, 110], glowBAlpha: 0.115, accent: [6, 182, 212], accentTextHex: '#0F766E', rim: [45, 212, 191], vignetteAlpha: 0.07 },

  // Ch 07 E-LineBot: Warm Racing Sand (#FDF4E7) + Amber #B45309 / Orange #F05A1A
  { p: 0.376, bg: [253, 244, 231], glowA: [245, 158, 11], glowAAlpha: 0.155, glowB: [240, 90, 26], glowBAlpha: 0.105, accent: [240, 90, 26], accentTextHex: '#B45309', rim: [245, 158, 11], vignetteAlpha: 0.06 },
  { p: 0.484, bg: [253, 244, 231], glowA: [245, 158, 11], glowAAlpha: 0.155, glowB: [240, 90, 26], glowBAlpha: 0.105, accent: [240, 90, 26], accentTextHex: '#B45309', rim: [245, 158, 11], vignetteAlpha: 0.06 },

  // Ch 08-09 E-Archery: Emerald Studio Mist (#E3F5EE) + Emerald #047857 / Teal #0D9488
  { p: 0.506, bg: [227, 245, 238], glowA: [13, 148, 136], glowAAlpha: 0.16, glowB: [4, 120, 87], glowBAlpha: 0.115, accent: [13, 148, 136], accentTextHex: '#047857', rim: [52, 211, 153], vignetteAlpha: 0.07 },
  { p: 0.61, bg: [227, 245, 238], glowA: [13, 148, 136], glowAAlpha: 0.16, glowB: [4, 120, 87], glowBAlpha: 0.115, accent: [13, 148, 136], accentTextHex: '#047857', rim: [52, 211, 153], vignetteAlpha: 0.07 },

  // Ch 10 E-Mega Sumo: Warm Terracotta Sand (#FDEBE0) + High-Torque Burnt Orange #9A3412 / #EA580C
  { p: 0.632, bg: [253, 235, 224], glowA: [234, 88, 12], glowAAlpha: 0.185, glowB: [194, 65, 12], glowBAlpha: 0.12, accent: [234, 88, 12], accentTextHex: '#9A3412', rim: [234, 88, 12], vignetteAlpha: 0.085 },
  { p: 0.774, bg: [253, 235, 224], glowA: [234, 88, 12], glowAAlpha: 0.185, glowB: [194, 65, 12], glowBAlpha: 0.12, accent: [234, 88, 12], accentTextHex: '#9A3412', rim: [234, 88, 12], vignetteAlpha: 0.085 },

  // Ch 11 E-SoccerBot: Stadium Midnight Navy (#05132B) + Pitch Emerald #10B981 & Electric Sky #38BDF8
  { p: 0.788, bg: [5, 19, 43], glowA: [16, 185, 129], glowAAlpha: 0.21, glowB: [56, 189, 248], glowBAlpha: 0.16, accent: [16, 185, 129], accentTextHex: '#34D399', rim: [52, 211, 153], vignetteAlpha: 0.42 },
  { p: 0.905, bg: [5, 19, 43], glowA: [16, 185, 129], glowAAlpha: 0.21, glowB: [56, 189, 248], glowBAlpha: 0.16, accent: [16, 185, 129], accentTextHex: '#34D399', rim: [52, 211, 153], vignetteAlpha: 0.42 },

  // Ch 12 Monumental Impact: Deep Obsidian Marine Navy (#061329) + Warm Gold #F59E0B & Ember #F05A1A
  { p: 0.922, bg: [6, 19, 41], glowA: [245, 158, 11], glowAAlpha: 0.2, glowB: [240, 90, 26], glowBAlpha: 0.13, accent: [245, 158, 11], accentTextHex: '#FBBF24', rim: [251, 191, 36], vignetteAlpha: 0.46 },
  { p: 0.953, bg: [6, 19, 41], glowA: [245, 158, 11], glowAAlpha: 0.2, glowB: [240, 90, 26], glowBAlpha: 0.13, accent: [245, 158, 11], accentTextHex: '#FBBF24', rim: [251, 191, 36], vignetteAlpha: 0.46 },

  // Ch 13 Interactive 6-Model Studio: Sunlit Cream (#FBF6EE) + Erovoutika Orange #C2410C
  { p: 0.968, bg: [251, 246, 238], glowA: [240, 90, 26], glowAAlpha: 0.115, glowB: [56, 189, 248], glowBAlpha: 0.08, accent: [240, 90, 26], accentTextHex: '#C2410C', rim: [251, 146, 60], vignetteAlpha: 0.045 },
  { p: 1.0, bg: [251, 246, 238], glowA: [240, 90, 26], glowAAlpha: 0.115, glowB: [56, 189, 248], glowBAlpha: 0.08, accent: [240, 90, 26], accentTextHex: '#C2410C', rim: [251, 146, 60], vignetteAlpha: 0.045 },
] as const;

export interface StoryColorGrade {
  bgCss: string;
  glowPrimaryCss: string;
  glowSecondaryCss: string;
  accentHex: string;
  /** Strict WCAG AA+ (>= 4.5:1) small-text color matching the current light/dark world */
  accentTextHex: string;
  rimHex: number;
  vignetteAlpha: number;
  isLight: boolean;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smooth(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function mixRgb(a: Rgb, b: Rgb, t: number): [number, number, number] {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

/**
 * Mix two accent/rim colors while preventing warm-red <-> deep-blue seams
 * from crossing through violet/purple midpoints.
 */
function mixBrandAccentRgb(a: Rgb, b: Rgb, t: number): [number, number, number] {
  const raw = mixRgb(a, b, t);
  const crossesViolet = raw[0] > raw[1] + 10 && raw[2] > raw[1] + 10;
  if (crossesViolet) {
    const src = t < 0.5 ? a : b;
    return [src[0], src[1], src[2]];
  }
  return raw;
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function sampleStoryColorGrade(rawP: number): StoryColorGrade {
  const p = clamp01(rawP);
  let i = 0;
  while (i < PALETTE_STOPS.length - 2 && p > PALETTE_STOPS[i + 1].p) {
    i++;
  }
  const a = PALETTE_STOPS[i];
  const b = PALETTE_STOPS[Math.min(i + 1, PALETTE_STOPS.length - 1)];
  const span = Math.max(1e-5, b.p - a.p);
  const t = smooth((p - a.p) / span);

  const [br, bg, bb] = mixRgb(a.bg, b.bg, t);
  const [ar, ag, ab] = mixBrandAccentRgb(a.glowA, b.glowA, t);
  const [cr, cg, cb] = mixBrandAccentRgb(a.glowB, b.glowB, t);
  const [xr, xg, xb] = mixBrandAccentRgb(a.accent, b.accent, t);
  const [rr, rg, rb] = mixBrandAccentRgb(a.rim, b.rim, t);

  const alphaA = a.glowAAlpha + (b.glowAAlpha - a.glowAAlpha) * t;
  const alphaB = a.glowBAlpha + (b.glowBAlpha - a.glowBAlpha) * t;
  const vignetteAlpha = a.vignetteAlpha + (b.vignetteAlpha - a.vignetteAlpha) * t;

  // Perceived luminance determines clean dark vs light typography contrast
  const luminance = (0.299 * br + 0.587 * bg + 0.114 * bb) / 255;
  const isLight = luminance > 0.52;

  // Select WCAG AA+ small-text color matching active polarity (never blends across violet/low-contrast midpoints)
  const aLum = (0.299 * a.bg[0] + 0.587 * a.bg[1] + 0.114 * a.bg[2]) / 255;
  const bLum = (0.299 * b.bg[0] + 0.587 * b.bg[1] + 0.114 * b.bg[2]) / 255;
  const aIsLight = aLum > 0.52;
  const bIsLight = bLum > 0.52;
  let accentTextHex: string;
  if (aIsLight === bIsLight) {
    accentTextHex = t < 0.5 ? a.accentTextHex : b.accentTextHex;
  } else {
    accentTextHex = isLight === aIsLight ? a.accentTextHex : b.accentTextHex;
  }

  return {
    bgCss: `rgb(${br}, ${bg}, ${bb})`,
    glowPrimaryCss: `rgba(${ar}, ${ag}, ${ab}, ${alphaA.toFixed(3)})`,
    glowSecondaryCss: `rgba(${cr}, ${cg}, ${cb}, ${alphaB.toFixed(3)})`,
    accentHex: rgbToHex(xr, xg, xb),
    accentTextHex,
    rimHex: (rr << 16) | (rg << 8) | rb,
    vignetteAlpha,
    isLight,
  };
}

export function getActiveStoryChapter(rawP: number): StoryChapterMeta {
  const p = clamp01(rawP);
  for (let i = 0; i < STORY_CHAPTERS.length; i++) {
    const ch = STORY_CHAPTERS[i];
    if (p < ch.endP || i === STORY_CHAPTERS.length - 1) {
      return ch;
    }
  }
  return STORY_CHAPTERS[0];
}

export interface HyperframeStepOptions {
  /** Coarse/touch pointer (phone/tablet) gets a stricter cinema speed ceiling against inertial thumb flings. */
  isTouch?: boolean;
  /** True briefly after an explicit nav/chapter-dot jump so intentional jumps arrive briskly. */
  isJump?: boolean;
}

/**
 * Velocity-capped cinema hyperframe scroll smoother.
 * Even when a visitor flings their thumb fast on a phone, the 3D story plays through
 * every robot beat at a controlled film-reel pace instead of teleporting past chapters.
 */
export function stepHyperframeProgress(
  current: number,
  target: number,
  dt: number,
  reducedMotion: boolean,
  opts: HyperframeStepOptions = {},
): number {
  if (reducedMotion) return target;
  const delta = target - current;
  if (Math.abs(delta) < 0.00004) return target;

  const isJump = Boolean(opts.isJump);
  const isTouch = Boolean(opts.isTouch);
  const lambda = isJump ? 9.5 : isTouch ? 5.0 : 6.2;
  const maxRate = isJump ? 0.48 : isTouch ? 0.062 : 0.11;

  const rawStep = delta * (1 - Math.exp(-dt * lambda));
  const maxStep = maxRate * dt;
  const clampedStep =
    Math.abs(rawStep) > maxStep ? Math.sign(rawStep) * maxStep : rawStep;

  return current + clampedStep;
}
