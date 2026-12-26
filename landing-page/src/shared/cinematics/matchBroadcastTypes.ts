export type BroadcastGameType = 'soccer' | 'sumo' | 'mazebot';

export type BroadcastCinematicPhase =
  | 'idle'
  | 'intro_shot_1'
  | 'intro_shot_2'
  | 'intro_zoom_ready'
  | 'intro_fight'
  | 'end_banner'
  | 'end_highlight';

export type BroadcastCameraMode =
  | 'ots_home'
  | 'ots_away'
  | 'zoom_out_in'
  | 'winner_closeup'
  | 'highlight_track'
  | 'maze_flydown';

export interface BroadcastCameraOverride {
  mode: BroadcastCameraMode;
  progress: number;
  focusX?: number;
  focusZ?: number;
  winnerSide?: 'home' | 'away' | null;
}

export type BroadcastStakesTone = 'crimson' | 'gold' | 'amber' | 'sky';

export type BroadcastOutcomeKind = 'win' | 'lose' | 'finish' | 'draw';

export interface BroadcastStakesInput {
  gameType: BroadcastGameType;
  placementTier?: string | null;
  roundTitle?: string | null;
  matchLabel?: string | null;
  matchStakes?: string | null;
  roundNumber?: number | null;
  winnerPlacement?: number | null;
  isTournament?: boolean;
  isSingleElim?: boolean;
}

export type AnnouncerClipKey =
  | 'get-ready'
  | 'ready'
  | 'fight'
  | 'you-win'
  | 'you-lose'
  | 'next-battle'
  | 'elimination'
  | 'quarterfinal'
  | 'semifinal'
  | 'grand-final'
  | 'fight-3rd'
  | 'fight-5th'
  | 'fight-7th'
  | 'round-1'
  | 'round-2'
  | 'round-3'
  | 'round-4'
  | 'final-round'
  | 'go'
  | 'maze-start'
  | 'finish'
  | 'champion';

export interface BroadcastStakesBanner {
  headline: string;
  subline?: string;
  tone: BroadcastStakesTone;
  voiceLine: string;
  clipKey?: AnnouncerClipKey;
}

const SPOKEN_ORDINALS: Readonly<Record<number, string>> = {
  1: 'first',
  2: 'second',
  3: 'third',
  4: 'fourth',
  5: 'fifth',
  6: 'sixth',
  7: 'seventh',
  8: 'eighth',
  9: 'ninth',
  10: 'tenth',
  11: 'eleventh',
  12: 'twelfth',
  13: 'thirteenth',
  14: 'fourteenth',
  15: 'fifteenth',
  16: 'sixteenth',
  17: 'seventeenth',
  18: 'eighteenth',
  19: 'nineteenth',
  20: 'twentieth',
  21: 'twenty-first',
  22: 'twenty-second',
  23: 'twenty-third',
  24: 'twenty-fourth',
  25: 'twenty-fifth',
  26: 'twenty-sixth',
  27: 'twenty-seventh',
  28: 'twenty-eighth',
  29: 'twenty-ninth',
  30: 'thirtieth',
  31: 'thirty-first',
  32: 'thirty-second',
};

function formatOrdinalUpper(rank: number): string {
  const n = Math.max(1, Math.floor(rank));
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}TH`;
  const mod10 = n % 10;
  if (mod10 === 1) return `${n}ST`;
  if (mod10 === 2) return `${n}ND`;
  if (mod10 === 3) return `${n}RD`;
  return `${n}TH`;
}

function toSpokenOrdinal(rank: number): string {
  const n = Math.max(1, Math.floor(rank));
  return SPOKEN_ORDINALS[n] ?? formatOrdinalUpper(n).toLowerCase();
}

function cleanSubline(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parsePlacementRank(
  tier: string,
  primaryText: string,
  winnerPlacement: number | null | undefined,
): number | null {
  const tierMatch = tier.match(/^(\d+)(?:st|nd|rd|th)(?:-place)?$/i);
  if (tierMatch) {
    const parsed = Number.parseInt(tierMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 2) return parsed;
  }
  const textMatch = primaryText.match(/\b(\d+)(?:st|nd|rd|th)\s*place\b/i);
  if (textMatch) {
    const parsed = Number.parseInt(textMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 2) return parsed;
  }
  if (typeof winnerPlacement === 'number' && Number.isFinite(winnerPlacement) && winnerPlacement >= 2) {
    return Math.floor(winnerPlacement);
  }
  return null;
}

export function deriveStakesBanner(input: BroadcastStakesInput): BroadcastStakesBanner {
  const tier = (input.placementTier ?? '').trim().toLowerCase();
  const primaryText = [input.placementTier, input.roundTitle, input.matchLabel]
    .filter((part): part is string => Boolean(part && part.trim().length > 0))
    .join(' ');
  const stakesText = (input.matchStakes ?? '').trim();
  const fallbackText = primaryText.length > 0 ? primaryText : stakesText;
  const sublineFromStakes = cleanSubline(input.matchStakes);

  if (input.gameType === 'mazebot') {
    const isSpeedrunTournament =
      Boolean(input.isTournament) || /tournament|qualifier|speedrun/i.test(fallbackText);
    return {
      headline: isSpeedrunTournament ? 'SPEEDRUN TOURNAMENT' : 'MAZE TIME TRIAL',
      subline:
        sublineFromStakes ??
        cleanSubline(input.roundTitle) ??
        (isSpeedrunTournament ? 'FASTEST TIME WINS' : 'BLIND NAVIGATION RUN'),
      tone: 'sky',
      voiceLine: 'Maze speedrun. Ready to navigate.',
      clipKey: 'maze-start',
    };
  }

  if (tier === 'grand-final' || /\bgrand\s*final\b/i.test(fallbackText)) {
    return {
      headline: 'GRAND FINAL · CHAMPIONSHIP',
      subline: sublineFromStakes ?? 'CHAMPIONSHIP DECIDER',
      tone: 'gold',
      voiceLine: 'Grand final. Championship battle.',
      clipKey: 'grand-final',
    };
  }

  if (tier === '3rd-place' || /\b3rd(?!\s*round\b)/i.test(fallbackText) || input.winnerPlacement === 3) {
    return {
      headline: 'FIGHT FOR 3RD PLACE',
      subline: sublineFromStakes ?? 'BRONZE PODIUM DECIDER',
      tone: 'amber',
      voiceLine: 'Fight for third place.',
      clipKey: 'fight-3rd',
    };
  }

  if (tier === '5th-place' || /\b5th(?!\s*round\b)/i.test(fallbackText) || input.winnerPlacement === 5) {
    return {
      headline: 'FIGHT FOR 5TH PLACE',
      subline: sublineFromStakes ?? 'PLACEMENT BATTLE',
      tone: 'crimson',
      voiceLine: 'Fight for fifth place.',
      clipKey: 'fight-5th',
    };
  }

  if (tier === '7th-place' || /\b7th(?!\s*round\b)/i.test(fallbackText) || input.winnerPlacement === 7) {
    return {
      headline: 'FIGHT FOR 7TH PLACE',
      subline: sublineFromStakes ?? 'PLACEMENT BATTLE',
      tone: 'crimson',
      voiceLine: 'Fight for seventh place.',
      clipKey: 'fight-7th',
    };
  }

  const otherRank = parsePlacementRank(tier, primaryText, input.winnerPlacement);
  if (otherRank !== null) {
    const ordinal = formatOrdinalUpper(otherRank);
    const spoken = toSpokenOrdinal(otherRank);
    return {
      headline: `FIGHT FOR ${ordinal} PLACE`,
      subline: sublineFromStakes ?? (otherRank === 2 ? 'RUNNER-UP DECIDER' : 'PLACEMENT BATTLE'),
      tone: otherRank === 2 ? 'gold' : 'crimson',
      voiceLine: `Fight for ${spoken} place.`,
    };
  }

  if (/semifinal|\bsf\d*\b/i.test(fallbackText)) {
    return {
      headline: 'SEMIFINAL BATTLE',
      subline: sublineFromStakes ?? 'ROAD TO THE GRAND FINAL',
      tone: 'crimson',
      voiceLine: 'Semifinal battle.',
      clipKey: 'semifinal',
    };
  }

  if (/quarterfinal|\bqf\d*\b/i.test(fallbackText)) {
    return {
      headline: 'QUARTERFINAL BATTLE',
      subline: sublineFromStakes ?? 'KNOCKOUT STAGE',
      tone: 'crimson',
      voiceLine: 'Quarterfinal battle.',
      clipKey: 'quarterfinal',
    };
  }

  if (input.isSingleElim || /\b(elimination|knockout)\b/i.test(fallbackText)) {
    return {
      headline: 'ELIMINATION MATCH',
      subline: sublineFromStakes ?? cleanSubline(input.roundTitle)?.toUpperCase() ?? 'WIN OR GO HOME',
      tone: 'crimson',
      voiceLine: 'Elimination match.',
      clipKey: 'elimination',
    };
  }

  if (typeof input.roundNumber === 'number' && Number.isFinite(input.roundNumber) && input.roundNumber >= 1) {
    const rn = Math.floor(input.roundNumber);
    const roundClip: AnnouncerClipKey =
      rn === 1
        ? 'round-1'
        : rn === 2
          ? 'round-2'
          : rn === 3
            ? 'round-3'
            : rn === 4
              ? 'round-4'
              : 'final-round';
    return {
      headline: `ROUND ${rn}`,
      subline:
        sublineFromStakes ??
        (input.isTournament
          ? 'TOURNAMENT MATCH'
          : input.gameType === 'sumo'
            ? 'DOHYO CLASH'
            : 'ARENA BATTLE'),
      tone: 'crimson',
      voiceLine: 'Get ready for the next battle.',
      clipKey: roundClip,
    };
  }

  if (input.isTournament) {
    const roundMatch = primaryText.match(/\bround\s*(\d+)\b/i);
    const rn = roundMatch ? Number.parseInt(roundMatch[1], 10) : 1;
    const roundClip: AnnouncerClipKey =
      rn === 1 ? 'round-1' : rn === 2 ? 'round-2' : rn === 3 ? 'round-3' : rn === 4 ? 'round-4' : 'get-ready';
    return {
      headline: roundMatch ? `ROUND ${roundMatch[1]}` : 'ROUND 1',
      subline: sublineFromStakes ?? cleanSubline(input.roundTitle)?.toUpperCase() ?? 'TOURNAMENT MATCH',
      tone: 'crimson',
      voiceLine: 'Get ready for the next battle.',
      clipKey: roundClip,
    };
  }

  return {
    headline: 'EXHIBITION BATTLE',
    subline:
      sublineFromStakes ?? (input.gameType === 'sumo' ? 'E-SUMO DOHYO ARENA' : 'SOCCERBOT ARENA'),
    tone: 'crimson',
    voiceLine: 'Get ready for the next battle.',
    clipKey: 'get-ready',
  };
}

export interface ReplayFrame<T> {
  tMs: number;
  data: T;
}

export class ReplayRingBuffer<T> {
  private readonly capacity: number;
  private readonly sampleIntervalMs: number;
  private readonly slots: Array<ReplayFrame<T> | undefined>;
  private head = 0;
  private count = 0;
  private lastRecordedMs = -Infinity;

  constructor(maxFrames = 160, sampleIntervalMs = 33) {
    this.capacity = Math.max(1, Math.floor(maxFrames));
    this.sampleIntervalMs = Math.max(0, sampleIntervalMs);
    this.slots = new Array<ReplayFrame<T> | undefined>(this.capacity);
  }

  record(nowMs: number, cloneFrame: () => T): void {
    if (!Number.isFinite(nowMs)) return;

    if (this.count > 0) {
      if (nowMs < this.lastRecordedMs) {
        this.clear();
      } else if (nowMs - this.lastRecordedMs < this.sampleIntervalMs) {
        return;
      }
    }

    const data = cloneFrame();
    const existing = this.slots[this.head];
    if (existing) {
      existing.tMs = nowMs;
      existing.data = data;
    } else {
      this.slots[this.head] = { tMs: nowMs, data };
    }

    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count += 1;
    }
    this.lastRecordedMs = nowMs;
  }

  freezeForPlayback(durationMs = 5000): Array<ReplayFrame<T>> {
    if (this.count === 0) return [];
    const oldestIdx = this.count < this.capacity ? 0 : this.head;
    const latestIdx = (this.head - 1 + this.capacity) % this.capacity;
    const latestSlot = this.slots[latestIdx];
    if (!latestSlot) return [];

    const cutoffMs = latestSlot.tMs - Math.max(0, durationMs);
    const frozen: Array<ReplayFrame<T>> = [];

    for (let i = 0; i < this.count; i += 1) {
      const slot = this.slots[(oldestIdx + i) % this.capacity];
      if (slot && slot.tMs >= cutoffMs) {
        frozen.push({ tMs: slot.tMs, data: slot.data });
      }
    }

    return frozen;
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i += 1) {
      this.slots[i] = undefined;
    }
    this.head = 0;
    this.count = 0;
    this.lastRecordedMs = -Infinity;
  }

  get size(): number {
    return this.count;
  }
}

export interface ReplayFramePair<T> {
  a: T;
  b: T;
  alpha: number;
}

const TWO_PI = Math.PI * 2;

export function lerpAngle(a: number, b: number, t: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return Number.isFinite(b) ? b : Number.isFinite(a) ? a : 0;
  }
  const clampedT = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 0;
  let diff = (b - a) % TWO_PI;
  if (diff > Math.PI) diff -= TWO_PI;
  else if (diff < -Math.PI) diff += TWO_PI;

  let result = a + diff * clampedT;
  if (result > Math.PI) result -= TWO_PI;
  else if (result < -Math.PI) result += TWO_PI;
  return result;
}

export function sampleReplayFramePair<T>(
  frames: ReadonlyArray<ReplayFrame<T>>,
  progress: number,
  out?: ReplayFramePair<T>,
): { a: T; b: T; alpha: number } | null {
  const len = frames.length;
  if (len === 0) return null;

  let a: T;
  let b: T;
  let alpha = 0;

  if (len === 1) {
    a = frames[0].data;
    b = frames[0].data;
  } else {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
    const startMs = frames[0].tMs;
    const endMs = frames[len - 1].tMs;

    if (endMs <= startMs) {
      const scaled = clamped * (len - 1);
      const idx = Math.min(len - 1, Math.floor(scaled));
      const nextIdx = Math.min(len - 1, idx + 1);
      a = frames[idx].data;
      b = frames[nextIdx].data;
      alpha = nextIdx === idx ? 0 : scaled - idx;
    } else {
      const targetMs = startMs + (endMs - startMs) * clamped;
      let lo = 0;
      let hi = len - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (frames[mid].tMs <= targetMs) {
          lo = mid;
        } else {
          hi = mid - 1;
        }
      }
      if (lo >= len - 1) {
        a = frames[len - 1].data;
        b = frames[len - 1].data;
        alpha = 0;
      } else {
        const next = lo + 1;
        const span = frames[next].tMs - frames[lo].tMs;
        a = frames[lo].data;
        b = frames[next].data;
        alpha = span > 0 ? Math.max(0, Math.min(1, (targetMs - frames[lo].tMs) / span)) : 0;
      }
    }
  }

  if (out) {
    out.a = a;
    out.b = b;
    out.alpha = alpha;
    return out;
  }
  return { a, b, alpha };
}

export function sampleReplayFrameAt<T>(
  frames: ReadonlyArray<ReplayFrame<T>>,
  progress: number,
): T | null {
  const len = frames.length;
  if (len === 0) return null;
  if (len === 1) return frames[0].data;

  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const startMs = frames[0].tMs;
  const endMs = frames[len - 1].tMs;
  if (endMs <= startMs) {
    const idx = Math.min(len - 1, Math.floor(clamped * (len - 1)));
    return frames[idx].data;
  }

  const targetMs = startMs + (endMs - startMs) * clamped;
  let lo = 0;
  let hi = len - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid].tMs <= targetMs) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return frames[lo].data;
}

export interface HighlightVisualState {
  mappedProgress: number;
  isSlowMo: boolean;
  speedLabel: string;
  impactFlashOpacity: number;
  fadeOutOpacity: number;
}

/**
 * Maps linear wall-clock highlight progress [0, 1] (default 8.0s) into replay clip progress [0, 1]:
 * - [0.00, 0.50] (0.0s -> 4.0s): normal-speed build-up covering 0.00 -> 0.78 of the clip
 * - (0.50, 0.88] (4.0s -> 7.04s): 3.04s dramatic slow-motion ease-out covering 0.78 -> 1.00 (~0.22x speed)
 * - (0.88, 1.00] (7.04s -> 8.0s): holds iconic finish frame at 1.0 while smoothly fading out
 */
export function mapSlowMoReplayProgress(linearT: number): number {
  if (!Number.isFinite(linearT) || linearT <= 0) return 0;
  if (linearT >= 1) return 1;
  if (linearT <= 0.5) {
    return (linearT / 0.5) * 0.78;
  }
  if (linearT <= 0.88) {
    const u = (linearT - 0.5) / 0.38;
    return 0.78 + 0.22 * (1 - Math.pow(1 - u, 1.45));
  }
  return 1;
}

/**
 * Derives slow-motion HUD badge, climax impact pulse, and obsidian fade-out curtain opacity
 * from linear replay progress [0, 1].
 */
export function getHighlightVisualState(linearT: number): HighlightVisualState {
  const t = !Number.isFinite(linearT) ? 0 : Math.max(0, Math.min(1, linearT));
  const mappedProgress = mapSlowMoReplayProgress(t);
  const isSlowMo = t >= 0.48 && t <= 0.92;
  const speedLabel = isSlowMo ? 'SLOW-MO · 0.25×' : '1.0×';

  // Brief golden/crimson climax flash peaking right at the decisive goal / ring-out moment (t ~= 0.82)
  const impactDist = Math.abs(t - 0.82);
  const impactFlashOpacity =
    impactDist >= 0.06 ? 0 : Math.pow(1 - impactDist / 0.06, 2) * 0.42;

  const fadeOutOpacity = t <= 0.86 ? 0 : Math.min(1, (t - 0.86) / 0.14);

  return {
    mappedProgress,
    isSlowMo,
    speedLabel,
    impactFlashOpacity,
    fadeOutOpacity,
  };
}
