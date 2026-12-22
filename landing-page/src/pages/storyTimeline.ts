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
    accentHex: '#0EA5E9',
    theme: 'light',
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
    accentHex: '#F59E0B',
    theme: 'light',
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
    accentHex: '#14B8A6',
    theme: 'light',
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
    accentHex: '#10B981',
    theme: 'light',
  },
  {
    index: 9,
    num: '10',
    id: 'megasumo',
    title: 'E-Mega Sumo V1',
    shortLabel: 'Sumo Clash',
    startP: 0.62,
    focusP: 0.682,
    endP: 0.745,
    accentHex: '#EA580C',
    theme: 'light',
  },
  {
    index: 10,
    num: '11',
    id: 'soccerbot',
    title: 'E-SoccerBot V1',
    shortLabel: 'Arena Goal',
    startP: 0.745,
    focusP: 0.83,
    endP: 0.915,
    accentHex: '#10B981',
    theme: 'dark',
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
  rim: Rgb;
  vignetteAlpha: number;
}

// Continuous 13-beat cinema LUT color grading (zero violet/lavender — strict Erovoutika industrial palette).
const PALETTE_STOPS: readonly PaletteStop[] = [
  // Ch 01: Pure Obsidian Awakening + Cool Visor Cyan
  { p: 0.0, bg: [3, 5, 10], glowA: [56, 189, 248], glowAAlpha: 0.16, glowB: [240, 90, 26], glowBAlpha: 0.07, accent: [56, 189, 248], rim: [56, 189, 248], vignetteAlpha: 0.42 },
  // Ch 02: Deep Carbon Navy + Erovoutika Warm Ember
  { p: 0.082, bg: [6, 11, 20], glowA: [240, 90, 26], glowAAlpha: 0.15, glowB: [14, 165, 233], glowBAlpha: 0.1, accent: [240, 90, 26], rim: [240, 90, 26], vignetteAlpha: 0.36 },
  // Ch 03: Crisp Gallery White Transition + Cool Silver Mist
  { p: 0.145, bg: [247, 250, 252], glowA: [14, 165, 233], glowAAlpha: 0.08, glowB: [148, 163, 184], glowBAlpha: 0.09, accent: [14, 165, 233], rim: [186, 230, 253], vignetteAlpha: 0.04 },
  // Ch 04: Pure Editorial White + Warm Brand Accent
  { p: 0.188, bg: [255, 255, 255], glowA: [240, 90, 26], glowAAlpha: 0.06, glowB: [14, 165, 233], glowBAlpha: 0.05, accent: [240, 90, 26], rim: [255, 237, 213], vignetteAlpha: 0.03 },
  // Ch 05: Fleet Parade — Clean Studio Pearl + Orange Energy
  { p: 0.245, bg: [245, 248, 252], glowA: [240, 90, 26], glowAAlpha: 0.09, glowB: [56, 189, 248], glowBAlpha: 0.07, accent: [240, 90, 26], rim: [253, 186, 116], vignetteAlpha: 0.05 },
  // Ch 06: Ero-MazeBot — Cool Sonar Ice Mist + Cyan/Emerald Wash
  { p: 0.32, bg: [238, 247, 251], glowA: [6, 182, 212], glowAAlpha: 0.13, glowB: [16, 185, 129], glowBAlpha: 0.08, accent: [6, 182, 212], rim: [103, 232, 249], vignetteAlpha: 0.06 },
  // Ch 07: E-LineBot Robolutions — Warm Architectural Ivory + Racing Amber
  { p: 0.43, bg: [250, 248, 244], glowA: [245, 158, 11], glowAAlpha: 0.11, glowB: [240, 90, 26], glowBAlpha: 0.07, accent: [245, 158, 11], rim: [253, 230, 138], vignetteAlpha: 0.05 },
  // Ch 08-09: E-Archery — Crisp Precision Mint-Slate + Teal/Emerald
  { p: 0.56, bg: [239, 248, 245], glowA: [20, 184, 166], glowAAlpha: 0.13, glowB: [16, 185, 129], glowBAlpha: 0.09, accent: [16, 185, 129], rim: [110, 231, 183], vignetteAlpha: 0.06 },
  // Ch 10: E-Mega Sumo — Warm Ember Sand + High-Energy Clash Orange
  { p: 0.685, bg: [252, 244, 238], glowA: [234, 88, 12], glowAAlpha: 0.15, glowB: [245, 158, 11], glowBAlpha: 0.1, accent: [234, 88, 12], rim: [251, 146, 60], vignetteAlpha: 0.08 },
  // Ch 11: E-SoccerBot Arena — Stadium Midnight Navy + Pitch Emerald & Electric Sky
  { p: 0.752, bg: [4, 11, 24], glowA: [16, 185, 129], glowAAlpha: 0.16, glowB: [14, 165, 233], glowBAlpha: 0.14, accent: [16, 185, 129], rim: [52, 211, 153], vignetteAlpha: 0.42 },
  { p: 0.86, bg: [5, 13, 28], glowA: [14, 165, 233], glowAAlpha: 0.17, glowB: [240, 90, 26], glowBAlpha: 0.11, accent: [14, 165, 233], rim: [56, 189, 248], vignetteAlpha: 0.4 },
  // Ch 12: Monumental Obsidian Impact — Deep Obsidian + Volumetric Gold/Amber
  { p: 0.935, bg: [4, 7, 13], glowA: [245, 158, 11], glowAAlpha: 0.17, glowB: [240, 90, 26], glowBAlpha: 0.11, accent: [245, 158, 11], rim: [251, 191, 36], vignetteAlpha: 0.46 },
  // Ch 13: Interactive 6-Model Studio Finale — Clean Gallery Pearl
  { p: 0.978, bg: [248, 250, 252], glowA: [14, 165, 233], glowAAlpha: 0.07, glowB: [240, 90, 26], glowBAlpha: 0.06, accent: [240, 90, 26], rim: [226, 232, 240], vignetteAlpha: 0.04 },
  { p: 1.0, bg: [255, 255, 255], glowA: [14, 165, 233], glowAAlpha: 0.06, glowB: [240, 90, 26], glowBAlpha: 0.05, accent: [240, 90, 26], rim: [226, 232, 240], vignetteAlpha: 0.03 },
] as const;

export interface StoryColorGrade {
  bgCss: string;
  glowPrimaryCss: string;
  glowSecondaryCss: string;
  accentHex: string;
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
  const [ar, ag, ab] = mixRgb(a.glowA, b.glowA, t);
  const [cr, cg, cb] = mixRgb(a.glowB, b.glowB, t);
  const [xr, xg, xb] = mixRgb(a.accent, b.accent, t);
  const [rr, rg, rb] = mixRgb(a.rim, b.rim, t);

  const alphaA = a.glowAAlpha + (b.glowAAlpha - a.glowAAlpha) * t;
  const alphaB = a.glowBAlpha + (b.glowBAlpha - a.glowBAlpha) * t;
  const vignetteAlpha = a.vignetteAlpha + (b.vignetteAlpha - a.vignetteAlpha) * t;

  // Perceived luminance determines clean dark vs light typography contrast
  const luminance = (0.299 * br + 0.587 * bg + 0.114 * bb) / 255;

  return {
    bgCss: `rgb(${br}, ${bg}, ${bb})`,
    glowPrimaryCss: `rgba(${ar}, ${ag}, ${ab}, ${alphaA.toFixed(3)})`,
    glowSecondaryCss: `rgba(${cr}, ${cg}, ${cb}, ${alphaB.toFixed(3)})`,
    accentHex: rgbToHex(xr, xg, xb),
    rimHex: (rr << 16) | (rg << 8) | rb,
    vignetteAlpha,
    isLight: luminance > 0.52,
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
