import type { GameMode, MatchPhase, TournamentControlPolicy } from '../types';

export interface SeedRoomConfig {
  roomId: number;
  mode: GameMode;
  homeTeam: string;
  awayTeam: string;
  /** Unique PC portal session IDs so 2 PCs never overwrite or collide with each other */
  homeClientId?: string;
  awayClientId?: string;
  /** Live connected player names for each team (shown on Live Bracket) */
  homePlayers?: string[];
  awayPlayers?: string[];
  /** null = 3:00 Deathmatch; positive integer = First to N points */
  targetScore?: number | null;
}

export interface BracketMatch {
  id: string;
  /** 0 = Round 1 (Seed Rooms), 1 = Round 2, ..., totalRounds - 1 = Grand Final */
  roundIndex: number;
  roundTitle: string;
  /** Assigned room ID (1..N for Round 1 rooms; 101+ for Waiting Stage rooms; null for pure BYE pass-through) */
  roomId: number | null;
  label: string;
  mode: GameMode;
  /** null = 3:00 Deathmatch; positive integer = First to N points */
  targetScore: number | null;
  homeTeam: string;
  awayTeam: string;
  homeClientId?: string;
  awayClientId?: string;
  homePlayers?: string[];
  awayPlayers?: string[];
  scoreHome: number;
  scoreAway: number;
  isBye: boolean;
  status: 'WAITING' | 'POSITIONING' | 'LIVE' | 'FINISHED';
  winner: 'home' | 'away' | null;
  /** Next bracket match ID & side where the winner advances */
  nextMatchId: string | null;
  nextSide: 'home' | 'away' | null;
  /** Next placement match ID & side where the LOSER advances (e.g. SF loser -> 3rd Place Match, QF loser -> 5th Place Playoff) */
  loserNextMatchId?: string | null;
  loserNextSide?: 'home' | 'away' | null;
  /** Placement tier tag for lower placement bracket row */
  placementTier?: 'grand-final' | '2nd-place' | '3rd-place' | '5th-sf' | '5th-place' | '7th-place' | null;
  /** Short placement header label (e.g. '1ST / 2ND', '2ND / 3RD', '3RD / 4TH', '5TH / 6TH', '7TH / 8TH') */
  placementBadge?: string;
  /** True exclusively on a Semifinals BYE slot where Hard-Mode AI challenges the lone human semifinalist */
  isSfAiBye?: boolean;
}

export const SF_AI_HARD_NAME = 'EIRA AI (HARD)';

export function isAiOpponentName(name?: string | null): boolean {
  if (!name) return false;
  const u = name.trim().toUpperCase();
  return u === SF_AI_HARD_NAME || u === 'EIRA AI (BYE)' || u.startsWith('EIRA AI');
}

export interface RoomRuntimeSummary {
  roomId: number;
  roomCode: string;
  matchId: string;
  label: string;
  isWaitingStage: boolean;
  waitingForOpponent: boolean;
  mode: GameMode;
  phase: MatchPhase;
  teamHome: string;
  teamAway: string;
  scoreHome: number;
  scoreAway: number;
  timeRemaining: number;
  overtime?: boolean;
  autoStartPending?: boolean;
  connectedCount: number;
  readyCount: number;
  maxSlots: number;
  spectatorCount: number;
}

function getRoundTitle(roundIndex: number, totalRounds: number): string {
  if (totalRounds === 1) return 'Grand Final';
  if (roundIndex === totalRounds - 1) return 'Grand Final';
  if (roundIndex === totalRounds - 2) return 'Semifinals';
  if (roundIndex === totalRounds - 3) return 'Quarterfinals';
  return `Round ${roundIndex + 1}`;
}

/**
 * Dynamically builds a single-elimination bracket for ANY number of Round-1 rooms (1, 2, 3, 4, 5, ...).
 * - Automatically inserts a BYE when a round has an odd number of matches (e.g. 3 rooms -> Room 3 winner gets BYE!).
 * - Assigns dedicated Waiting Room IDs (101, 102, ...) for subsequent rounds so winning teams transfer automatically
 *   and can move their robots while waiting for the opposing match winner to join them!
 */
export function defaultRaceTargetForMode(mode: GameMode): number {
  if (mode === '3v3-cpu') return 15;
  if (mode === '2v2-cpu') return 11;
  return 7;
}

export const DEFAULT_TOP_PLACERS = 3;

export function formatOrdinalPlacement(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}TH`;
  const mod10 = n % 10;
  if (mod10 === 1) return `${n}ST`;
  if (mod10 === 2) return `${n}ND`;
  if (mod10 === 3) return `${n}RD`;
  return `${n}TH`;
}

export interface PlacementVisualStyle {
  rowBorder: string;
  rowBg: string;
  badgeClass: string;
  rankText: string;
  hexBorder: string;
  hexText: string;
  hexBg: string;
  label: string;
}

/**
 * Taste-skill compliant podium & placer color coding (zero violet/lavender):
 * 1st = Gold, 2nd = Silver, 3rd = Bronze, 4th = Sky Blue, 5th = Emerald, 6th+ within topPlacers = Teal, rest = default slate.
 */
export function getPlacementVisualStyle(
  rank: number,
  topPlacersCount: number = DEFAULT_TOP_PLACERS,
): PlacementVisualStyle {
  const isPlacer = rank >= 1 && rank <= Math.max(2, topPlacersCount);
  if (rank === 1 && isPlacer) {
    return {
      rowBorder: 'border-amber-400/75',
      rowBg: 'bg-amber-400/10',
      badgeClass: 'border border-amber-400/60 bg-amber-400/20 text-amber-300',
      rankText: 'text-amber-300',
      hexBorder: '#F59E0B',
      hexText: '#B45309',
      hexBg: '#FFFBEB',
      label: '1ST PLACE',
    };
  }
  if (rank === 2 && isPlacer) {
    return {
      rowBorder: 'border-slate-300/75',
      rowBg: 'bg-slate-300/10',
      badgeClass: 'border border-slate-300/55 bg-slate-300/20 text-slate-100',
      rankText: 'text-slate-200',
      hexBorder: '#CBD5E1',
      hexText: '#475569',
      hexBg: '#F8FAFC',
      label: '2ND PLACE',
    };
  }
  if (rank === 3 && isPlacer) {
    return {
      rowBorder: 'border-orange-500/75',
      rowBg: 'bg-orange-500/10',
      badgeClass: 'border border-orange-500/55 bg-orange-500/20 text-orange-300',
      rankText: 'text-orange-300',
      hexBorder: '#EA580C',
      hexText: '#C2410C',
      hexBg: '#FFF7ED',
      label: '3RD PLACE',
    };
  }
  if (rank === 4 && isPlacer) {
    return {
      rowBorder: 'border-sky-400/75',
      rowBg: 'bg-sky-400/10',
      badgeClass: 'border border-sky-400/55 bg-sky-400/20 text-sky-300',
      rankText: 'text-sky-300',
      hexBorder: '#38BDF8',
      hexText: '#0369A1',
      hexBg: '#F0F9FF',
      label: '4TH PLACE',
    };
  }
  if (rank === 5 && isPlacer) {
    return {
      rowBorder: 'border-emerald-400/75',
      rowBg: 'bg-emerald-400/10',
      badgeClass: 'border border-emerald-400/55 bg-emerald-400/20 text-emerald-300',
      rankText: 'text-emerald-300',
      hexBorder: '#10B981',
      hexText: '#047857',
      hexBg: '#ECFDF5',
      label: '5TH PLACE',
    };
  }
  if (isPlacer) {
    return {
      rowBorder: 'border-teal-400/65',
      rowBg: 'bg-teal-400/10',
      badgeClass: 'border border-teal-400/50 bg-teal-400/15 text-teal-300',
      rankText: 'text-teal-300',
      hexBorder: '#14B8A6',
      hexText: '#0F766E',
      hexBg: '#F0FDFA',
      label: `${formatOrdinalPlacement(rank)} PLACE`,
    };
  }
  return {
    rowBorder: 'border-slate-800',
    rowBg: 'bg-transparent',
    badgeClass: 'border border-slate-700 bg-slate-800/80 text-slate-400',
    rankText: 'text-slate-400',
    hexBorder: '#CBD5E1',
    hexText: '#475569',
    hexBg: '#FFFFFF',
    label: `#${rank}`,
  };
}

export function buildDynamicBracket(
  seedRooms: SeedRoomConfig[],
  topPlacersCount: number = DEFAULT_TOP_PLACERS,
): BracketMatch[] {
  if (seedRooms.length === 0) return [];

  // Compute total rounds needed
  let count = seedRooms.length;
  let totalRounds = 1;
  while (count > 1) {
    count = Math.ceil(count / 2);
    totalRounds++;
  }

  const allMatches: BracketMatch[] = [];
  const roundsByIndex: BracketMatch[][] = [];
  let nextStageRoomId = 101;

  // Round 0: the Manager's Round-1 rooms
  let prevRound: BracketMatch[] = seedRooms.map((cfg, idx) => ({
    id: `r0-m${idx}`,
    roundIndex: 0,
    roundTitle: getRoundTitle(0, totalRounds),
    roomId: cfg.roomId,
    label: `Room ${cfg.roomId}`,
    mode: cfg.mode,
    targetScore: cfg.targetScore !== undefined ? cfg.targetScore : defaultRaceTargetForMode(cfg.mode),
    homeTeam: cfg.homeTeam || `TEAM ${idx * 2 + 1}`,
    awayTeam: cfg.awayTeam || `TEAM ${idx * 2 + 2}`,
    homeClientId: cfg.homeClientId,
    awayClientId: cfg.awayClientId,
    homePlayers: cfg.homePlayers,
    awayPlayers: cfg.awayPlayers,
    scoreHome: 0,
    scoreAway: 0,
    isBye: false,
    status: 'WAITING',
    winner: null,
    nextMatchId: null,
    nextSide: null,
    loserNextMatchId: null,
    loserNextSide: null,
    placementTier: totalRounds === 1 ? 'grand-final' : null,
    placementBadge: totalRounds === 1 ? '1ST / 2ND' : undefined,
  }));

  allMatches.push(...prevRound);
  roundsByIndex.push(prevRound);

  // Subsequent rounds (QF, SF, Final, etc.)
  for (let r = 1; r < totalRounds; r++) {
    const title = getRoundTitle(r, totalRounds);
    const nextRound: BracketMatch[] = [];
    const pairs = Math.ceil(prevRound.length / 2);

    for (let p = 0; p < pairs; p++) {
      const leftSrc = prevRound[p * 2];
      const rightSrc = prevRound[p * 2 + 1]; // undefined if odd -> BYE!
      const isSemifinalRound = totalRounds >= 2 && r === totalRounds - 2;
      const isSfAiBye = !rightSrc && isSemifinalRound;
      const isBye = !rightSrc && !isSfAiBye;
      const matchId = `r${r}-m${p}`;
      const stageRoomId = isBye ? null : nextStageRoomId++;
      const shortRound =
        r === totalRounds - 1
          ? 'Final'
          : r === totalRounds - 2
            ? 'SF'
            : r === totalRounds - 3
              ? 'QF'
              : `R${r + 1}`;
      const isGrandFinal = r === totalRounds - 1 && !isBye;
      const stageLabel = isSfAiBye
        ? `${shortRound} ${p + 1} · VS AI HARD`
        : isBye
          ? `${shortRound} ${p + 1} · BYE`
          : isGrandFinal
            ? 'Grand Final'
            : `${shortRound} ${p + 1}`;

      // Mixed-mode bracket protection: never downgrade a higher-player-count winner (3v3 > 2v2 > 1v1)
      const stageMode: GameMode =
        leftSrc.mode === '3v3-cpu' || rightSrc?.mode === '3v3-cpu'
          ? '3v3-cpu'
          : leftSrc.mode === '2v2-cpu' || rightSrc?.mode === '2v2-cpu'
            ? '2v2-cpu'
            : leftSrc.mode;

      const matchNode: BracketMatch = {
        id: matchId,
        roundIndex: r,
        roundTitle: title,
        roomId: stageRoomId,
        label: stageLabel,
        mode: stageMode,
        targetScore: leftSrc.targetScore,
        homeTeam: 'TBD',
        awayTeam: isSfAiBye ? SF_AI_HARD_NAME : isBye ? 'BYE' : 'TBD',
        scoreHome: 0,
        scoreAway: 0,
        isBye,
        isSfAiBye: isSfAiBye || undefined,
        status: 'WAITING',
        winner: null,
        nextMatchId: null,
        nextSide: null,
        loserNextMatchId: null,
        loserNextSide: null,
        placementTier: isGrandFinal ? 'grand-final' : null,
        placementBadge: isGrandFinal ? '1ST / 2ND' : undefined,
      };

      leftSrc.nextMatchId = matchId;
      leftSrc.nextSide = 'home';
      if (rightSrc) {
        rightSrc.nextMatchId = matchId;
        rightSrc.nextSide = 'away';
      }

      nextRound.push(matchNode);
    }

    allMatches.push(...nextRound);
    roundsByIndex.push(nextRound);
    prevRound = nextRound;
  }

  // ============================================================================
  // PLACEMENT MATCHES (Customizable Top-N Placers: 3rd/4th, 5th/6th, 7th/8th)
  // ============================================================================
  const placers = Math.max(2, Math.min(16, Math.round(topPlacersCount || DEFAULT_TOP_PLACERS)));
  const grandFinal = roundsByIndex[totalRounds - 1]?.[0];
  const baseMode: GameMode = grandFinal?.mode ?? seedRooms[0].mode;
  const baseTarget: number | null =
    grandFinal?.targetScore !== undefined ? grandFinal.targetScore : seedRooms[0].targetScore ?? 7;

  // 1. 3RD / 4TH PLACE MATCH (fed by the 2 Semifinal Losers when placers >= 3 & >= 2 non-BYE SFs)
  if (placers >= 3 && totalRounds >= 2) {
    const sfRound = (roundsByIndex[totalRounds - 2] ?? []).filter((m) => !m.isBye);
    if (sfRound.length >= 2) {
      const thirdId = 'placement-3rd';
      const thirdMatch: BracketMatch = {
        id: thirdId,
        roundIndex: totalRounds - 1,
        roundTitle: 'Placement Matches',
        roomId: nextStageRoomId++,
        label: '3rd Place Match',
        mode: baseMode,
        targetScore: baseTarget,
        homeTeam: 'TBD',
        awayTeam: 'TBD',
        scoreHome: 0,
        scoreAway: 0,
        isBye: false,
        status: 'WAITING',
        winner: null,
        nextMatchId: null,
        nextSide: null,
        loserNextMatchId: null,
        loserNextSide: null,
        placementTier: '3rd-place',
        placementBadge: '3RD / 4TH',
      };
      sfRound[0].loserNextMatchId = thirdId;
      sfRound[0].loserNextSide = 'home';
      sfRound[1].loserNextMatchId = thirdId;
      sfRound[1].loserNextSide = 'away';
      allMatches.push(thirdMatch);
    }
  }

  // 2. 5TH / 6TH PLACE MINI-BRACKET (fed by Quarterfinal Losers when placers >= 5 & >= 3 QFs)
  if (placers >= 5 && totalRounds >= 3) {
    const qfRound = (roundsByIndex[totalRounds - 3] ?? []).filter((m) => !m.isBye);
    if (qfRound.length >= 3) {
      const sf5aId = 'placement-5th-sf1';
      const sf5bId = 'placement-5th-sf2';
      const fifthId = 'placement-5th';

      const sf5a: BracketMatch = {
        id: sf5aId,
        roundIndex: totalRounds - 2,
        roundTitle: '5th Place Playoff',
        roomId: nextStageRoomId++,
        label: '5th SF 1',
        mode: baseMode,
        targetScore: baseTarget,
        homeTeam: 'TBD',
        awayTeam: 'TBD',
        scoreHome: 0,
        scoreAway: 0,
        isBye: false,
        status: 'WAITING',
        winner: null,
        nextMatchId: fifthId,
        nextSide: 'home',
        loserNextMatchId: null,
        loserNextSide: null,
        placementTier: '5th-sf',
        placementBadge: '5TH PLAYOFF',
      };
      qfRound[0].loserNextMatchId = sf5aId;
      qfRound[0].loserNextSide = 'home';
      qfRound[1].loserNextMatchId = sf5aId;
      qfRound[1].loserNextSide = 'away';
      allMatches.push(sf5a);

      const has4thQf = Boolean(qfRound[3]);
      const sf5b: BracketMatch = {
        id: sf5bId,
        roundIndex: totalRounds - 2,
        roundTitle: '5th Place Playoff',
        roomId: has4thQf ? nextStageRoomId++ : null,
        label: has4thQf ? '5th SF 2' : '5th SF 2 · BYE',
        mode: baseMode,
        targetScore: baseTarget,
        homeTeam: 'TBD',
        awayTeam: has4thQf ? 'TBD' : 'BYE',
        scoreHome: 0,
        scoreAway: 0,
        isBye: !has4thQf,
        status: 'WAITING',
        winner: null,
        nextMatchId: fifthId,
        nextSide: 'away',
        loserNextMatchId: null,
        loserNextSide: null,
        placementTier: '5th-sf',
        placementBadge: '5TH PLAYOFF',
      };
      qfRound[2].loserNextMatchId = sf5bId;
      qfRound[2].loserNextSide = 'home';
      if (qfRound[3]) {
        qfRound[3].loserNextMatchId = sf5bId;
        qfRound[3].loserNextSide = 'away';
      }
      allMatches.push(sf5b);

      const fifthMatch: BracketMatch = {
        id: fifthId,
        roundIndex: totalRounds - 1,
        roundTitle: 'Placement Matches',
        roomId: nextStageRoomId++,
        label: '5th Place Match',
        mode: baseMode,
        targetScore: baseTarget,
        homeTeam: 'TBD',
        awayTeam: 'TBD',
        scoreHome: 0,
        scoreAway: 0,
        isBye: false,
        status: 'WAITING',
        winner: null,
        nextMatchId: null,
        nextSide: null,
        loserNextMatchId: null,
        loserNextSide: null,
        placementTier: '5th-place',
        placementBadge: '5TH / 6TH',
      };
      allMatches.push(fifthMatch);

      // 3. 7TH / 8TH PLACE MATCH (fed by losers of 5th SF 1 & 5th SF 2 when placers >= 7 & 4 QFs)
      if (placers >= 7 && has4thQf) {
        const seventhId = 'placement-7th';
        const seventhMatch: BracketMatch = {
          id: seventhId,
          roundIndex: totalRounds - 1,
          roundTitle: 'Placement Matches',
          roomId: nextStageRoomId++,
          label: '7th Place Match',
          mode: baseMode,
          targetScore: baseTarget,
          homeTeam: 'TBD',
          awayTeam: 'TBD',
          scoreHome: 0,
          scoreAway: 0,
          isBye: false,
          status: 'WAITING',
          winner: null,
          nextMatchId: null,
          nextSide: null,
          loserNextMatchId: null,
          loserNextSide: null,
          placementTier: '7th-place',
          placementBadge: '7TH / 8TH',
        };
        sf5a.loserNextMatchId = seventhId;
        sf5a.loserNextSide = 'home';
        sf5b.loserNextMatchId = seventhId;
        sf5b.loserNextSide = 'away';
        allMatches.push(seventhMatch);
      }
    }
  }

  return allMatches;
}

/**
 * Trace past any BYE nodes to find the actual next Waiting Room match & side for a winning team.
 */
export function resolveDestinationAfterWin(
  bracket: BracketMatch[],
  finishedMatchId: string,
): {
  passedByeIds: string[];
  destMatch: BracketMatch | null;
  destSide: 'home' | 'away' | null;
} {
  const byId = new Map(bracket.map((m) => [m.id, m]));
  const passedByeIds: string[] = [];
  let cur = byId.get(finishedMatchId);

  while (cur && cur.nextMatchId && cur.nextSide) {
    const next = byId.get(cur.nextMatchId);
    if (!next) break;
    if (next.isBye) {
      passedByeIds.push(next.id);
      cur = next;
      continue;
    }
    return { passedByeIds, destMatch: next, destSide: cur.nextSide };
  }

  return { passedByeIds, destMatch: null, destSide: null };
}

/**
 * Trace past any BYE nodes on the LOSER placement path (e.g. SF loser -> 3rd Place Match, QF loser -> 5th Place Playoff).
 */
export function resolveDestinationAfterLoss(
  bracket: BracketMatch[],
  finishedMatchId: string,
): {
  passedByeIds: string[];
  destMatch: BracketMatch | null;
  destSide: 'home' | 'away' | null;
} {
  const byId = new Map(bracket.map((m) => [m.id, m]));
  const passedByeIds: string[] = [];
  const start = byId.get(finishedMatchId);
  if (!start || !start.loserNextMatchId || !start.loserNextSide) {
    return { passedByeIds, destMatch: null, destSide: null };
  }
  const first = byId.get(start.loserNextMatchId);
  if (!first) return { passedByeIds, destMatch: null, destSide: null };
  if (!first.isBye) {
    return { passedByeIds, destMatch: first, destSide: start.loserNextSide };
  }
  passedByeIds.push(first.id);
  let cur: BracketMatch | undefined = first;
  while (cur && cur.nextMatchId && cur.nextSide) {
    const next = byId.get(cur.nextMatchId);
    if (!next) break;
    if (next.isBye) {
      passedByeIds.push(next.id);
      cur = next;
      continue;
    }
    return { passedByeIds, destMatch: next, destSide: cur.nextSide };
  }
  return { passedByeIds, destMatch: null, destSide: null };
}

// ============================================================================
// UNIQUE ONLINE TOURNAMENT ID & SHARED STORAGE / LIVE MANAGEMENT SYNC
// ============================================================================

export type TournamentStartStatus = 'STANDBY' | 'COUNTDOWN' | 'STARTED' | 'PAUSED' | 'FINISHED';

export const TOURNAMENT_STORAGE_KEY = 'erovoutika-tournament-state-v2';
export const TOURNAMENT_SYNC_CHANNEL = 'erovoutika-tournament-sync';

const TID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTournamentId(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += TID_ALPHABET[Math.floor(Math.random() * TID_ALPHABET.length)];
  }
  return out;
}

export function sanitizeTournamentId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let candidate = raw.trim();
  // Allow pasting a full tournament URL (e.g. https://.../soccer.html?tid=AB12CD)
  if (candidate.includes('tid=') || candidate.includes('tournament=')) {
    try {
      const u = new URL(candidate, window.location.origin);
      candidate = u.searchParams.get('tid') || u.searchParams.get('tournament') || candidate;
    } catch {
      const m = candidate.match(/[?&](?:tid|tournament)=([A-Za-z0-9_-]+)/i);
      if (m) candidate = m[1];
    }
  }
  const clean = candidate.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  return clean.length >= 4 ? clean : null;
}

export function getTournamentIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return sanitizeTournamentId(params.get('tid') || params.get('tournament'));
}

export function getManagementHubPeerId(tournamentId?: string | null): string {
  const clean = sanitizeTournamentId(tournamentId);
  if (clean) return `erovoutika-mgmt-hub-${clean.toLowerCase()}`;
  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  return isLocal ? 'erovoutika-mgmt-hub-local' : 'erovoutika-mgmt-hub-v1';
}

export function getTournamentStorageKey(tournamentId?: string | null): string {
  const clean = sanitizeTournamentId(tournamentId);
  return clean ? `${TOURNAMENT_STORAGE_KEY}-${clean}` : TOURNAMENT_STORAGE_KEY;
}

export function getTournamentSyncChannel(tournamentId?: string | null): string {
  const clean = sanitizeTournamentId(tournamentId);
  return clean ? `${TOURNAMENT_SYNC_CHANNEL}-${clean}` : TOURNAMENT_SYNC_CHANNEL;
}

export const DEFAULT_SEED_ROOMS: SeedRoomConfig[] = [];

export interface TournamentLeaderboardEntry {
  teamName: string;
  rank: number;
  wins: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  status: 'CHAMPION' | 'FINALIST' | 'ACTIVE' | 'ELIMINATED';
  /** Exact placement decided by a placement match (1=1st, 2=2nd, 3=3rd, 4=4th, 5=5th, etc.) */
  finalPlacement?: number | null;
  /** Readable placement label (e.g. '1ST PLACE', '3RD PLACE', '5TH PLACE') */
  placementLabel?: string;
}

export interface TournamentEventSchedule {
  eventName: string;
  eventDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm (24h)
  endTime: string; // HH:mm (24h)
  /** Locked tournament match format chosen by Management (1v1 / 2v2 / 3v3) */
  format?: GameMode;
}

export function getTodayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDefaultTournamentEventMeta(): TournamentEventSchedule {
  return {
    eventName: 'Tournament 1',
    eventDate: getTodayIsoDate(),
    startTime: '09:00',
    endTime: '11:00',
    format: '2v2-cpu',
  };
}

export const DEFAULT_TOURNAMENT_EVENT_META: TournamentEventSchedule = {
  eventName: 'Tournament 1',
  eventDate: getTodayIsoDate(),
  startTime: '09:00',
  endTime: '11:00',
  format: '2v2-cpu',
};

export interface ArchivedTournamentRecord {
  id: string;
  label: string;
  eventName?: string;
  eventDate?: string;
  startTime?: string;
  endTime?: string;
  completedAt: number;
  format: GameMode;
  championName: string;
  runnerUpName: string;
  topPlacersCount?: number;
  matches: BracketMatch[];
  leaderboard: TournamentLeaderboardEntry[];
  visibleToPublic: boolean;
}

export interface TournamentVisibilitySettings {
  showBracket: boolean;
  showLeaderboard: boolean;
  showHistory: boolean;
}

export interface PublicTournamentSummary {
  id: string;
  eventMeta: TournamentEventSchedule;
  format?: GameMode;
  targetScore?: number | null;
  tournamentLocked: boolean;
  tournamentStatus: TournamentStartStatus;
  roomCount: number;
  championName: string | null;
  isActive: boolean;
}

export interface SavedTournamentSlot {
  id: string;
  eventMeta: TournamentEventSchedule;
  seedRooms: SeedRoomConfig[];
  bracket: BracketMatch[];
  targetScore: number | null;
  topPlacersCount?: number;
  breakdownEnabled?: boolean;
  breakdownChancePct?: number;
  breakdownRequiredAttackers?: number;
  controlPolicy?: TournamentControlPolicy;
  tournamentStatus: TournamentStartStatus;
  tournamentLocked: boolean;
  visibility: TournamentVisibilitySettings;
  championName: string | null;
  updatedAt: number;
}

export const TOURNAMENTS_LIST_STORAGE_KEY = 'erovoutika_tournaments_list_v1';

export const DEFAULT_TOURNAMENT_VISIBILITY: TournamentVisibilitySettings = {
  showBracket: true,
  showLeaderboard: true,
  showHistory: true,
};

export interface DeletedRoomNotice {
  epoch: number;
  roomId: number;
  label: string;
  teamNames: string[];
  clientIds: string[];
}

export interface SavedTournamentState {
  tournamentId?: string;
  tournamentStatus?: TournamentStartStatus;
  /** 3 | 2 | 1 = starting countdown, 0 = "TOURNAMENT STARTED!" flash, null = idle */
  tournamentCountdown?: 3 | 2 | 1 | 0 | null;
  seedRooms: SeedRoomConfig[];
  bracket: BracketMatch[];
  targetScore: number | null;
  /** Management-only setting: how many official placers to award (e.g. 3 = Top 3, 5 = Top 5) */
  topPlacersCount?: number;
  /** Management-controlled sidewall repair toggle */
  breakdownEnabled?: boolean;
  /** Management-controlled sidewall repair trigger probability (0–100%) */
  breakdownChancePct?: number;
  /** Management-controlled number of boosting opponents required to push a victim into the sidewall for repair (1–3) */
  breakdownRequiredAttackers?: number;
  /** Management-controlled player controller policy ('any' = player chooses, 'joystick' / 'erovoutika' = locked, no PC keyboard) */
  controlPolicy?: TournamentControlPolicy;
  /** Live Management WebRTC room codes keyed by BracketMatch.id so Team Screens auto-link to the exact room! */
  roomCodesByMatchId?: Record<string, string>;
  /** Archived snapshots of completed tournaments (persisted across resets) */
  archivedTournaments?: ArchivedTournamentRecord[];
  /** Management-controlled public visibility settings */
  visibility?: TournamentVisibilitySettings;
  /** Event name, date, format, and start-end time window */
  eventMeta?: TournamentEventSchedule;
  /** True once Management has explicitly created a tournament with a chosen format */
  tournamentCreated?: boolean;
  /** When true, Management has locked joining (blocks new team / 1v1 registration) */
  tournamentLocked?: boolean;
  /** Currently active multi-tournament slot ID on Management */
  activeSlotId?: string;
  /** Public directory of all created tournaments so players can see choices & lock status */
  availableTournaments?: PublicTournamentSummary[];
  /** Monotonic timestamp bumped on Tournament Delete or Reset/Cancel to force-disconnect all connected PCs & phones */
  disconnectAllEpoch?: number;
  /** Human-readable reason shown to disconnected players when disconnectAllEpoch advances */
  disconnectAllReason?: string;
  /** Targeted notice broadcast when Management deletes a specific room */
  deletedRoomNotice?: DeletedRoomNotice;
  updatedAt?: number;
  lastRegisteredTeam?: string;
}

export function isPlaceholderTeamName(name: string): boolean {
  const n = name.trim().toUpperCase();
  return !n || n === 'TBD' || n === 'WAITING' || n === 'HOME' || n === 'AWAY' || /^TEAM\s+\d+$/.test(n);
}

export function loadSavedTournamentState(
  defaultTargetScore: number | null = 5,
  tournamentId?: string | null,
): SavedTournamentState {
  const tid = sanitizeTournamentId(tournamentId) ?? getTournamentIdFromUrl();
  const storageKey = getTournamentStorageKey(tid);
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedTournamentState>;
      if (Array.isArray(parsed.seedRooms)) {
        // Auto-clear legacy default placeholder rooms (TEAM 1..6) ONLY when tournament was NOT explicitly created by Management
        const allLegacyTeamPlaceholders =
          !parsed.tournamentCreated &&
          parsed.seedRooms.length > 0 &&
          parsed.seedRooms.every(
            (r) =>
              (/^TEAM\s+\d+$/i.test(r.homeTeam.trim()) || isPlaceholderTeamName(r.homeTeam)) &&
              (/^TEAM\s+\d+$/i.test(r.awayTeam.trim()) || isPlaceholderTeamName(r.awayTeam)),
          );
        const cleanSeeds = allLegacyTeamPlaceholders ? [] : parsed.seedRooms;
        const topPlacers = parsed.topPlacersCount;
        const freshCount = buildDynamicBracket(cleanSeeds, topPlacers).length;
        const bracket =
          !allLegacyTeamPlaceholders &&
          Array.isArray(parsed.bracket) &&
          parsed.bracket.length === freshCount
            ? parsed.bracket
            : buildDynamicBracket(cleanSeeds, topPlacers);
        const inferredFormat: GameMode =
          parsed.eventMeta?.format ?? cleanSeeds[0]?.mode ?? '2v2-cpu';
        return {
          tournamentId: parsed.tournamentId ?? tid ?? undefined,
          tournamentStatus: cleanSeeds.length === 0 ? 'STANDBY' : (parsed.tournamentStatus ?? 'STANDBY'),
          tournamentCountdown: cleanSeeds.length === 0 ? null : (parsed.tournamentCountdown ?? null),
          seedRooms: cleanSeeds,
          bracket,
          targetScore: parsed.targetScore !== undefined ? parsed.targetScore : defaultTargetScore,
          topPlacersCount: topPlacers,
          breakdownEnabled: parsed.breakdownEnabled,
          breakdownChancePct: parsed.breakdownChancePct,
          breakdownRequiredAttackers: parsed.breakdownRequiredAttackers,
          controlPolicy: parsed.controlPolicy,
          roomCodesByMatchId: allLegacyTeamPlaceholders ? {} : parsed.roomCodesByMatchId,
          archivedTournaments: Array.isArray(parsed.archivedTournaments)
            ? parsed.archivedTournaments
            : [],
          visibility: parsed.visibility
            ? {
                showBracket: parsed.visibility.showBracket ?? true,
                showLeaderboard: parsed.visibility.showLeaderboard ?? true,
                showHistory: parsed.visibility.showHistory ?? true,
              }
            : { ...DEFAULT_TOURNAMENT_VISIBILITY },
          eventMeta: parsed.eventMeta
            ? {
                eventName: parsed.eventMeta.eventName || 'Tournament 1',
                eventDate: parsed.eventMeta.eventDate || getTodayIsoDate(),
                startTime: parsed.eventMeta.startTime || '09:00',
                endTime: parsed.eventMeta.endTime || '11:00',
                format: inferredFormat,
              }
            : getDefaultTournamentEventMeta(),
          tournamentCreated:
            parsed.tournamentCreated !== undefined
              ? Boolean(parsed.tournamentCreated)
              : cleanSeeds.length > 0,
          tournamentLocked: Boolean(parsed.tournamentLocked),
          activeSlotId: parsed.activeSlotId,
          availableTournaments: Array.isArray(parsed.availableTournaments)
            ? parsed.availableTournaments
            : undefined,
          updatedAt: parsed.updatedAt,
          lastRegisteredTeam: parsed.lastRegisteredTeam,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    tournamentId: tid ?? undefined,
    tournamentStatus: 'STANDBY',
    tournamentCountdown: null,
    seedRooms: DEFAULT_SEED_ROOMS,
    bracket: buildDynamicBracket(DEFAULT_SEED_ROOMS),
    targetScore: defaultTargetScore,
    archivedTournaments: [],
    visibility: { ...DEFAULT_TOURNAMENT_VISIBILITY },
    eventMeta: getDefaultTournamentEventMeta(),
    tournamentCreated: false,
    tournamentLocked: false,
  };
}

export function saveAndBroadcastTournamentState(
  state: SavedTournamentState,
  tournamentId?: string | null,
): void {
  const tid = sanitizeTournamentId(tournamentId ?? state.tournamentId) ?? getTournamentIdFromUrl();
  const storageKey = getTournamentStorageKey(tid);
  const syncChannel = getTournamentSyncChannel(tid);
  const payload: SavedTournamentState = {
    ...state,
    tournamentId: tid ?? state.tournamentId,
    tournamentStatus: state.tournamentStatus ?? 'STANDBY',
    tournamentCountdown: state.tournamentCountdown ?? null,
    archivedTournaments: state.archivedTournaments ?? [],
    visibility: state.visibility ?? { ...DEFAULT_TOURNAMENT_VISIBILITY },
    eventMeta: state.eventMeta ?? getDefaultTournamentEventMeta(),
    tournamentLocked: Boolean(state.tournamentLocked),
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(syncChannel);
      ch.postMessage({ type: 'TOURNAMENT_STATE_SYNC', payload });
      ch.close();
    }
  } catch {
    // ignore broadcast errors
  }
}

/**
 * Registers a newly created team from the PC Tournament portal directly into
 * the Management Bracket:
 * - If all existing rooms are untouched default placeholders (TEAM 1..6), starts a clean bracket with Room 1.
 * - Otherwise pairs into the first open TBD/placeholder slot of the same mode, or creates a new Round-1 room.
 * - Rebuilds the dynamic bracket (including BYEs & waiting rounds), saves to localStorage, and broadcasts live to Management.
 */
export function registerTournamentTeamToManagement(opts: {
  teamName: string;
  mode: GameMode;
  targetScore: number | null;
  clientId?: string;
  currentState?: SavedTournamentState;
  /** When false (default for Management-created tournaments), NEVER auto-create a new room on join — fill existing Management rooms only! */
  allowAutoCreateRoom?: boolean;
}): {
  assignedRoomId: number;
  assignedSide: 'home' | 'away';
  opponentName: string;
  fullOrNoRooms?: boolean;
  state: SavedTournamentState;
} {
  const cleanName = opts.teamName.trim().toUpperCase().slice(0, 14) || 'NEW TEAM';
  const current = opts.currentState ?? loadSavedTournamentState(opts.targetScore);
  const effectiveMode: GameMode = current.eventMeta?.format ?? opts.mode;
  const effectiveTarget: number | null =
    current.targetScore !== undefined ? current.targetScore : opts.targetScore;
  const allowAutoCreate = opts.allowAutoCreateRoom ?? false;

  // 1. Check if this clientId OR exact team name is ALREADY seated in ANY room (prevents duplicates!)
  const existingIdx = current.seedRooms.findIndex((r) => {
    const cidHome = Boolean(opts.clientId && r.homeClientId === opts.clientId);
    const cidAway = Boolean(opts.clientId && r.awayClientId === opts.clientId);
    const nameHome = !isPlaceholderTeamName(r.homeTeam) && r.homeTeam.trim().toUpperCase() === cleanName;
    const nameAway = !isPlaceholderTeamName(r.awayTeam) && r.awayTeam.trim().toUpperCase() === cleanName;
    return cidHome || cidAway || nameHome || nameAway;
  });

  if (existingIdx >= 0) {
    const existing = current.seedRooms[existingIdx];
    const isHome =
      (opts.clientId && existing.homeClientId === opts.clientId) ||
      (!isPlaceholderTeamName(existing.homeTeam) &&
        existing.homeTeam.trim().toUpperCase() === cleanName);
    const nextSeeds = current.seedRooms.map((r, i) =>
      i === existingIdx
        ? isHome
          ? { ...r, mode: effectiveMode, targetScore: effectiveTarget, homeTeam: cleanName, homeClientId: opts.clientId ?? r.homeClientId }
          : { ...r, mode: effectiveMode, targetScore: effectiveTarget, awayTeam: cleanName, awayClientId: opts.clientId ?? r.awayClientId }
        : r,
    );
    const freshBracket = buildDynamicBracket(nextSeeds, current.topPlacersCount);
    const nextState: SavedTournamentState = {
      ...current,
      seedRooms: nextSeeds,
      bracket: freshBracket,
      targetScore: effectiveTarget,
      lastRegisteredTeam: cleanName,
    };
    saveAndBroadcastTournamentState(nextState);
    return {
      assignedRoomId: existing.roomId,
      assignedSide: isHome ? 'home' : 'away',
      opponentName: isHome ? existing.awayTeam : existing.homeTeam,
      state: nextState,
    };
  }

  // 2. First look for rooms that ALREADY have a real homeTeam and an open awayTeam (pairs teams cleanly first!)
  const openAwayIndices: number[] = [];
  const openEmptyHomeIndices: number[] = [];
  current.seedRooms.forEach((r, idx) => {
    const homeReal = !isPlaceholderTeamName(r.homeTeam);
    const awayReal = !isPlaceholderTeamName(r.awayTeam);
    if (homeReal && !awayReal) {
      openAwayIndices.push(idx);
    } else if (!homeReal && !awayReal) {
      openEmptyHomeIndices.push(idx);
    } else if (!homeReal && awayReal) {
      openEmptyHomeIndices.push(idx);
    }
  });

  let nextSeeds: SeedRoomConfig[];
  let assignedRoomId = 0;
  let assignedSide: 'home' | 'away' = 'home';
  let opponentName = 'TBD';

  if (openAwayIndices.length > 0) {
    const openIdx = openAwayIndices[Math.floor(Math.random() * openAwayIndices.length)];
    nextSeeds = current.seedRooms.map((r, i) =>
      i === openIdx
        ? { ...r, mode: effectiveMode, targetScore: effectiveTarget, awayTeam: cleanName, awayClientId: opts.clientId }
        : r,
    );
    assignedRoomId = nextSeeds[openIdx].roomId;
    assignedSide = 'away';
    opponentName = nextSeeds[openIdx].homeTeam;
  } else if (openEmptyHomeIndices.length > 0) {
    const openIdx = openEmptyHomeIndices[0];
    nextSeeds = current.seedRooms.map((r, i) =>
      i === openIdx
        ? { ...r, mode: effectiveMode, targetScore: effectiveTarget, homeTeam: cleanName, homeClientId: opts.clientId }
        : r,
    );
    assignedRoomId = nextSeeds[openIdx].roomId;
    assignedSide = 'home';
    opponentName = nextSeeds[openIdx].awayTeam;
  } else if (allowAutoCreate) {
    const nextRoomId =
      current.seedRooms.length > 0
        ? Math.max(...current.seedRooms.map((r) => r.roomId)) + 1
        : 1;
    nextSeeds = [
      ...current.seedRooms,
      {
        roomId: nextRoomId,
        mode: effectiveMode,
        targetScore: effectiveTarget,
        homeTeam: cleanName,
        awayTeam: 'TBD',
        homeClientId: opts.clientId,
      },
    ];
    assignedRoomId = nextRoomId;
    assignedSide = 'home';
    opponentName = 'TBD';
  } else {
    // Management controls room count — NEVER auto-create a new room when joining!
    return {
      assignedRoomId: 0,
      assignedSide: 'home',
      opponentName: 'TBD',
      fullOrNoRooms: true,
      state: current,
    };
  }

  const freshBracket = buildDynamicBracket(nextSeeds, current.topPlacersCount);
  const nextState: SavedTournamentState = {
    ...current,
    seedRooms: nextSeeds,
    bracket: freshBracket,
    targetScore: effectiveTarget,
    lastRegisteredTeam: cleanName,
  };
  saveAndBroadcastTournamentState(nextState);

  return {
    assignedRoomId,
    assignedSide,
    opponentName,
    state: nextState,
  };
}

/**
 * Cleanly removes a team from the live Management Bracket when a player cancels/deletes their team
 * so it never leaves a hanging slot or empty room behind.
 */
export function unregisterTournamentTeamFromManagement(
  teamName: string,
  opts?: { clientId?: string; currentState?: SavedTournamentState },
): SavedTournamentState {
  const target = teamName.trim().toUpperCase();
  const cid = opts?.clientId;
  const current = opts?.currentState ?? loadSavedTournamentState(5);

  const nextSeeds: SeedRoomConfig[] = [];
  for (const r of current.seedRooms) {
    const homeMatch = cid
      ? r.homeClientId === cid || (!r.homeClientId && r.homeTeam.trim().toUpperCase() === target)
      : r.homeTeam.trim().toUpperCase() === target;
    const awayMatch = cid
      ? r.awayClientId === cid || (!r.awayClientId && r.awayTeam.trim().toUpperCase() === target)
      : r.awayTeam.trim().toUpperCase() === target;

    if (!homeMatch && !awayMatch) {
      nextSeeds.push(r);
      continue;
    }

    let nextHome = homeMatch ? 'TBD' : r.homeTeam;
    let nextAway = awayMatch ? 'TBD' : r.awayTeam;
    let nextHomeCid = homeMatch ? undefined : r.homeClientId;
    let nextAwayCid = awayMatch ? undefined : r.awayClientId;

    // If home was removed and away is a real team, promote away to home so the room stays neat
    if (isPlaceholderTeamName(nextHome) && !isPlaceholderTeamName(nextAway)) {
      nextHome = nextAway;
      nextHomeCid = nextAwayCid;
      nextAway = 'TBD';
      nextAwayCid = undefined;
    }

    // Preserve Management-created room slots cleanly as TBD vs TBD instead of deleting Management's room!
    if (current.tournamentCreated || !isPlaceholderTeamName(nextHome) || !isPlaceholderTeamName(nextAway)) {
      nextSeeds.push({
        ...r,
        homeTeam: nextHome,
        awayTeam: nextAway,
        homeClientId: nextHomeCid,
        awayClientId: nextAwayCid,
      });
    }
  }

  const freshBracket = buildDynamicBracket(nextSeeds, current.topPlacersCount);
  const nextState: SavedTournamentState = {
    tournamentId: current.tournamentId,
    tournamentStatus: current.tournamentStatus,
    tournamentCountdown: current.tournamentCountdown,
    seedRooms: nextSeeds,
    bracket: freshBracket,
    targetScore: current.targetScore,
    topPlacersCount: current.topPlacersCount,
    roomCodesByMatchId: current.roomCodesByMatchId,
    archivedTournaments: current.archivedTournaments,
    visibility: current.visibility,
    eventMeta: current.eventMeta,
    tournamentLocked: current.tournamentLocked,
  };
  saveAndBroadcastTournamentState(nextState);
  return nextState;
}

const RANDOM_1V1_OPPONENTS = [
  'EIRA-BOT α',
  'CYBER-X',
  'TURBO-07',
  'NOVA-BOT',
  'STRIKER-9',
  'VOLT-MECH',
  'APEX-BOT',
];

/**
 * Registers or updates a 1v1 Instant-QR matchup in the live Management Bracket:
 * - If 2 people scanned the same 1v1 QR (`awayName` provided), pairs them directly in the same Room (`homeName vs awayName`).
 * - If only 1 person scanned and requests a random opponent (`pickRandomOpponent: true`), randomly pairs them
 *   with another waiting 1v1 player in the bracket (if any exist), otherwise assigns a random Erovoutika opponent.
 */
export function register1v1InstantMatch(opts: {
  homeName: string;
  awayName?: string;
  targetScore: number | null;
  pickRandomOpponent?: boolean;
  clientId?: string;
  currentState?: SavedTournamentState;
  allowAutoCreateRoom?: boolean;
}): {
  roomId: number;
  homeTeam: string;
  awayTeam: string;
  fullOrNoRooms?: boolean;
  state: SavedTournamentState;
} {
  const cleanHome = opts.homeName.trim().toUpperCase().slice(0, 14) || 'PLAYER 1';
  const cid = opts.clientId;
  const current = opts.currentState ?? loadSavedTournamentState(opts.targetScore);
  const effectiveTarget =
    current.targetScore !== undefined ? current.targetScore : opts.targetScore;
  const allowAutoCreate = opts.allowAutoCreateRoom ?? false;

  let nextSeeds: SeedRoomConfig[] = [...current.seedRooms];

  // Identify if THIS exact PC (by clientId) or team name is already registered in a 1v1 room!
  // Using clientId guarantees 2 separate PCs NEVER collide even if both leave the default name "PLAYER 1".
  const existingIdx = cid
    ? nextSeeds.findIndex(
        (r) => r.mode === '2p-1v1' && (r.homeClientId === cid || r.awayClientId === cid),
      )
    : nextSeeds.findIndex(
        (r) =>
          r.mode === '2p-1v1' &&
          (r.homeTeam.trim().toUpperCase() === cleanHome ||
            r.awayTeam.trim().toUpperCase() === cleanHome),
      );

  // If THIS player/PC is ALREADY registered in a 1v1 room, preserve their opponent and ONLY update their own side!
  if (existingIdx >= 0) {
    const existing = nextSeeds[existingIdx];
    const isAlreadyAway = cid
      ? existing.awayClientId === cid
      : existing.awayTeam.trim().toUpperCase() === cleanHome;
    if (isAlreadyAway) {
      const safeAway =
        cleanHome === existing.homeTeam.trim().toUpperCase()
          ? cleanHome === 'PLAYER 1'
            ? 'PLAYER 2'
            : `${cleanHome.slice(0, 11)} 2`
          : cleanHome;
      nextSeeds[existingIdx] = {
        ...existing,
        awayTeam: safeAway,
        awayClientId: cid ?? existing.awayClientId,
      };
      const freshBracket = buildDynamicBracket(nextSeeds, current.topPlacersCount);
      const nextState: SavedTournamentState = {
        tournamentId: current.tournamentId,
        tournamentStatus: current.tournamentStatus,
        tournamentCountdown: current.tournamentCountdown,
        seedRooms: nextSeeds,
        bracket: freshBracket,
        targetScore: opts.targetScore,
        topPlacersCount: current.topPlacersCount,
        roomCodesByMatchId: current.roomCodesByMatchId,
        archivedTournaments: current.archivedTournaments,
        visibility: current.visibility,
        eventMeta: current.eventMeta,
        tournamentLocked: current.tournamentLocked,
        lastRegisteredTeam: safeAway,
      };
      saveAndBroadcastTournamentState(nextState);
      return {
        roomId: existing.roomId,
        homeTeam: existing.homeTeam,
        awayTeam: safeAway,
        state: nextState,
      };
    }

    // Already Home in this room: NEVER wipe an existing real awayTeam back to TBD!
    const existingHasRealAway = !isPlaceholderTeamName(existing.awayTeam);
    if (existingHasRealAway) {
      nextSeeds[existingIdx] = {
        ...existing,
        homeTeam: cleanHome,
        homeClientId: cid ?? existing.homeClientId,
      };
      const freshBracket = buildDynamicBracket(nextSeeds, current.topPlacersCount);
      const nextState: SavedTournamentState = {
        tournamentId: current.tournamentId,
        tournamentStatus: current.tournamentStatus,
        tournamentCountdown: current.tournamentCountdown,
        seedRooms: nextSeeds,
        bracket: freshBracket,
        targetScore: opts.targetScore,
        topPlacersCount: current.topPlacersCount,
        roomCodesByMatchId: current.roomCodesByMatchId,
        archivedTournaments: current.archivedTournaments,
        visibility: current.visibility,
        eventMeta: current.eventMeta,
        tournamentLocked: current.tournamentLocked,
        lastRegisteredTeam: cleanHome,
      };
      saveAndBroadcastTournamentState(nextState);
      return {
        roomId: existing.roomId,
        homeTeam: cleanHome,
        awayTeam: existing.awayTeam,
        state: nextState,
      };
    }
  }

  let resolvedAway = opts.awayName?.trim().toUpperCase().slice(0, 14) || 'TBD';

  // Always auto-pair into an existing waiting 1v1 room (awayTeam === TBD, same win rule)
  // so 2 PCs scanning their own QRs automatically become opponents in Room 1 instead of creating 2 separate rooms!
  if (isPlaceholderTeamName(resolvedAway)) {
    const waitingCandidates = nextSeeds.filter(
      (r, idx) =>
        idx !== existingIdx &&
        r.mode === '2p-1v1' &&
        (r.targetScore ?? 7) === (opts.targetScore === null ? null : opts.targetScore) &&
        !isPlaceholderTeamName(r.homeTeam) &&
        isPlaceholderTeamName(r.awayTeam) &&
        (cid ? r.homeClientId !== cid : r.homeTeam.trim().toUpperCase() !== cleanHome),
    );

    if (waitingCandidates.length > 0) {
      const picked = waitingCandidates[Math.floor(Math.random() * waitingCandidates.length)];
      const existingHome = picked.homeTeam;
      // Auto-disambiguate if both players kept the exact same name (e.g. both "PLAYER 1")
      const assignedAwayName =
        cleanHome === existingHome.trim().toUpperCase()
          ? cleanHome === 'PLAYER 1'
            ? 'PLAYER 2'
            : `${cleanHome.slice(0, 11)} 2`
          : cleanHome;
      // Pair into picked's open away slot (and drop any old solo waiting room for this PC)
      nextSeeds = nextSeeds
        .filter((_, idx) => idx !== existingIdx)
        .map((r) =>
          r.roomId === picked.roomId
            ? { ...r, awayTeam: assignedAwayName, awayClientId: cid }
            : r,
        );
      const freshBracket = buildDynamicBracket(nextSeeds, current.topPlacersCount);
      const nextState: SavedTournamentState = {
        tournamentId: current.tournamentId,
        tournamentStatus: current.tournamentStatus,
        tournamentCountdown: current.tournamentCountdown,
        seedRooms: nextSeeds,
        bracket: freshBracket,
        targetScore: opts.targetScore,
        topPlacersCount: current.topPlacersCount,
        roomCodesByMatchId: current.roomCodesByMatchId,
        archivedTournaments: current.archivedTournaments,
        visibility: current.visibility,
        eventMeta: current.eventMeta,
        tournamentLocked: current.tournamentLocked,
        lastRegisteredTeam: assignedAwayName,
      };
      saveAndBroadcastTournamentState(nextState);
      return {
        roomId: picked.roomId,
        homeTeam: existingHome,
        awayTeam: assignedAwayName,
        state: nextState,
      };
    }

    if (opts.pickRandomOpponent) {
      resolvedAway =
        RANDOM_1V1_OPPONENTS[Math.floor(Math.random() * RANDOM_1V1_OPPONENTS.length)];
    }
  }

  let assignedRoomId: number;
  if (existingIdx >= 0) {
    assignedRoomId = nextSeeds[existingIdx].roomId;
    nextSeeds[existingIdx] = {
      ...nextSeeds[existingIdx],
      homeTeam: cleanHome,
      homeClientId: cid ?? nextSeeds[existingIdx].homeClientId,
      awayTeam: resolvedAway,
      targetScore: effectiveTarget,
    };
  } else {
    // Fill an empty Management-created 1v1 room first before ever considering auto-creating!
    const emptyIdx = nextSeeds.findIndex(
      (r) => r.mode === '2p-1v1' && isPlaceholderTeamName(r.homeTeam) && isPlaceholderTeamName(r.awayTeam),
    );
    if (emptyIdx >= 0) {
      assignedRoomId = nextSeeds[emptyIdx].roomId;
      nextSeeds[emptyIdx] = {
        ...nextSeeds[emptyIdx],
        mode: '2p-1v1',
        targetScore: effectiveTarget,
        homeTeam: cleanHome,
        homeClientId: cid,
        awayTeam: resolvedAway,
      };
    } else if (allowAutoCreate) {
      assignedRoomId =
        nextSeeds.length > 0 ? Math.max(...nextSeeds.map((r) => r.roomId)) + 1 : 1;
      nextSeeds.push({
        roomId: assignedRoomId,
        mode: '2p-1v1',
        targetScore: effectiveTarget,
        homeTeam: cleanHome,
        homeClientId: cid,
        awayTeam: resolvedAway,
      });
    } else {
      return {
        roomId: 0,
        homeTeam: cleanHome,
        awayTeam: 'TBD',
        fullOrNoRooms: true,
        state: current,
      };
    }
  }

  const freshBracket = buildDynamicBracket(nextSeeds, current.topPlacersCount);
  const nextState: SavedTournamentState = {
    ...current,
    seedRooms: nextSeeds,
    bracket: freshBracket,
    targetScore: effectiveTarget,
    lastRegisteredTeam: cleanHome,
  };
  saveAndBroadcastTournamentState(nextState);
  return { roomId: assignedRoomId, homeTeam: cleanHome, awayTeam: resolvedAway, state: nextState };
}

/**
 * Syncs connected mobile player names for a 2v2 / 3v3 team into the live bracket
 * AND randomly pairs with any other waiting team of the same format & rule when connected.
 */
export function syncTeamPlayersAndRandomEnemy(opts: {
  teamName: string;
  mode: GameMode;
  targetScore: number | null;
  playerNames: string[];
  currentState?: SavedTournamentState;
}): SavedTournamentState {
  const target = opts.teamName.trim().toUpperCase();
  const cleanPlayers = opts.playerNames
    .map((n) => n.trim().toUpperCase().slice(0, 12))
    .filter(Boolean);
  const current = opts.currentState ?? loadSavedTournamentState(opts.targetScore);

  let nextSeeds = current.seedRooms.map((r) => {
    if (r.homeTeam.trim().toUpperCase() === target) {
      return { ...r, homePlayers: cleanPlayers };
    }
    if (r.awayTeam.trim().toUpperCase() === target) {
      return { ...r, awayPlayers: cleanPlayers };
    }
    return r;
  });

  const tournamentInProgress =
    current.tournamentStatus === 'STARTED' ||
    current.tournamentStatus === 'PAUSED' ||
    current.tournamentStatus === 'FINISHED' ||
    current.bracket.some((m) => !m.isBye && (m.status === 'FINISHED' || m.status === 'LIVE'));

  // Only attempt random pairing of solo waiting rooms BEFORE the tournament starts!
  // Never rebuild the bracket once matches are LIVE or FINISHED (that would wipe scores & SF/Final advancements!).
  let didPairRooms = false;
  if (!tournamentInProgress) {
    const myRoomIdx = nextSeeds.findIndex(
      (r) =>
        r.mode === opts.mode &&
        r.homeTeam.trim().toUpperCase() === target &&
        isPlaceholderTeamName(r.awayTeam),
    );
    if (myRoomIdx >= 0 && cleanPlayers.length > 0) {
      const waitingEnemies = nextSeeds.filter(
        (r, idx) =>
          idx !== myRoomIdx &&
          r.mode === opts.mode &&
          (r.targetScore ?? defaultRaceTargetForMode(r.mode)) ===
            (opts.targetScore === null ? null : opts.targetScore) &&
          !isPlaceholderTeamName(r.homeTeam) &&
          isPlaceholderTeamName(r.awayTeam),
      );
      if (waitingEnemies.length > 0) {
        const picked = waitingEnemies[Math.floor(Math.random() * waitingEnemies.length)];
        nextSeeds = nextSeeds
          .filter((r) => r.roomId !== picked.roomId)
          .map((r) =>
            r.homeTeam.trim().toUpperCase() === target
              ? {
                  ...r,
                  awayTeam: picked.homeTeam,
                  awayClientId: picked.homeClientId,
                  awayPlayers: picked.homePlayers,
                }
              : r,
          );
        didPairRooms = true;
      }
    }
  }

  // Patch player rosters in-place on existing bracket nodes unless we paired two waiting rooms in STANDBY!
  const nextBracket = didPairRooms
    ? buildDynamicBracket(nextSeeds, current.topPlacersCount)
    : current.bracket.map((bm) => {
        const matchHome = bm.homeTeam.trim().toUpperCase() === target;
        const matchAway = bm.awayTeam.trim().toUpperCase() === target;
        if (!matchHome && !matchAway) return bm;
        return {
          ...bm,
          homePlayers: matchHome ? cleanPlayers : bm.homePlayers,
          awayPlayers: matchAway ? cleanPlayers : bm.awayPlayers,
        };
      });

  const nextState: SavedTournamentState = {
    tournamentId: current.tournamentId,
    tournamentStatus: current.tournamentStatus,
    tournamentCountdown: current.tournamentCountdown,
    seedRooms: nextSeeds,
    bracket: nextBracket,
    targetScore: current.targetScore,
    topPlacersCount: current.topPlacersCount,
    roomCodesByMatchId: current.roomCodesByMatchId,
    archivedTournaments: current.archivedTournaments,
    visibility: current.visibility,
    eventMeta: current.eventMeta,
    tournamentLocked: current.tournamentLocked,
    lastRegisteredTeam: target,
  };
  saveAndBroadcastTournamentState(nextState);
  return nextState;
}

export interface RejoinableTeamEntry {
  teamName: string;
  mode: GameMode;
  targetScore: number | null;
  matchId: string;
  roomId: number | null;
  roomLabel: string;
  roundTitle: string;
  side: 'home' | 'away';
  opponentName: string;
  waitingForOpponent: boolean;
  status: 'LIVE' | 'POSITIONING' | 'WAITING';
  players: string[];
  scoreHome: number;
  scoreAway: number;
}

/**
 * Returns true once a tournament has started, paused, finished, or has any live/finished match.
 * Used to guarantee bracket structure is NEVER rebuilt or wiped mid-tournament.
 */
export function hasTournamentStartedOrProgressed(
  state: Pick<SavedTournamentState, 'tournamentStatus' | 'bracket'>,
): boolean {
  return (
    state.tournamentStatus === 'COUNTDOWN' ||
    state.tournamentStatus === 'STARTED' ||
    state.tournamentStatus === 'PAUSED' ||
    state.tournamentStatus === 'FINISHED' ||
    state.bracket.some((m) => !m.isBye && (m.status === 'LIVE' || m.status === 'FINISHED'))
  );
}

/**
 * Lists every active, non-eliminated team across 1v1, 2v2, and 3v3 in the live Management bracket
 * so players can immediately rejoin after accidental Back clicks, tab closes, PC reboots, or PC swaps.
 */
export function listActiveRejoinableTeams(bracket: BracketMatch[]): RejoinableTeamEntry[] {
  const byTeamKey = new Map<
    string,
    { teamName: string; mode: GameMode; matches: Array<{ match: BracketMatch; side: 'home' | 'away' }> }
  >();

  for (const m of bracket) {
    if (m.isBye) continue;
    const sides: Array<{ side: 'home' | 'away'; name: string }> = [
      { side: 'home', name: m.homeTeam },
      { side: 'away', name: m.awayTeam },
    ];
    for (const { side, name } of sides) {
      const clean = name.trim().toUpperCase();
      if (!clean || clean === 'BYE' || isPlaceholderTeamName(clean)) continue;
      const key = `${m.mode}::${clean}`;
      let bucket = byTeamKey.get(key);
      if (!bucket) {
        bucket = { teamName: name.trim(), mode: m.mode, matches: [] };
        byTeamKey.set(key, bucket);
      }
      bucket.matches.push({ match: m, side });
    }
  }

  const results: RejoinableTeamEntry[] = [];
  for (const { teamName, mode, matches } of byTeamKey.values()) {
    const sorted = [...matches].sort((a, b) => b.match.roundIndex - a.match.roundIndex);
    const active = sorted.find((x) => x.match.status !== 'FINISHED') ?? sorted[0];
    if (!active) continue;

    const { match, side } = active;
    const wonCurrent = match.status === 'FINISHED' && match.winner === side;
    const lostCurrent =
      match.status === 'FINISHED' && match.winner !== null && match.winner !== side;
    const hasMoreFights =
      match.status !== 'FINISHED' ||
      (wonCurrent && Boolean(match.nextMatchId)) ||
      (lostCurrent && Boolean(match.loserNextMatchId));

    if (!hasMoreFights) continue;

    const opponentName = side === 'home' ? match.awayTeam : match.homeTeam;
    const waitingForOpponent = isPlaceholderTeamName(opponentName);
    const players = (side === 'home' ? match.homePlayers : match.awayPlayers) ?? [];

    results.push({
      teamName,
      mode,
      targetScore: match.targetScore,
      matchId: match.id,
      roomId: match.roomId,
      roomLabel: match.label,
      roundTitle: match.roundTitle,
      side,
      opponentName,
      waitingForOpponent,
      status:
        match.status === 'LIVE'
          ? 'LIVE'
          : match.status === 'POSITIONING'
            ? 'POSITIONING'
            : 'WAITING',
      players,
      scoreHome: match.scoreHome,
      scoreAway: match.scoreAway,
    });
  }

  const modeOrder: Record<GameMode, number> = {
    '3v3-cpu': 0,
    '2v2-cpu': 1,
    '2p-1v1': 2,
    '1v1-cpu': 3,
    '5v5-cpu': 4,
  };
  const statusOrder: Record<RejoinableTeamEntry['status'], number> = {
    LIVE: 0,
    POSITIONING: 1,
    WAITING: 2,
  };

  return results.sort((a, b) => {
    const sDiff = statusOrder[a.status] - statusOrder[b.status];
    if (sDiff !== 0) return sDiff;
    const mDiff = (modeOrder[a.mode] ?? 9) - (modeOrder[b.mode] ?? 9);
    if (mDiff !== 0) return mDiff;
    return a.teamName.localeCompare(b.teamName);
  });
}

/**
 * Reclaims an already-registered team's seat on a new or restarted PC by updating
 * `homeClientId` / `awayClientId` IN-PLACE across the active bracket and seed rooms.
 * NEVER rebuilds the bracket (`buildDynamicBracket`) so live scores, match statuses,
 * and round advancements are 100% preserved even when the tournament is LOCKED or STARTED.
 */
export function reclaimTournamentTeamInManagement(opts: {
  teamName: string;
  mode?: GameMode;
  clientId: string;
  matchId?: string;
  currentState?: SavedTournamentState;
}): {
  matched: boolean;
  match: BracketMatch | null;
  side: 'home' | 'away' | null;
  state: SavedTournamentState;
} {
  const cleanName = opts.teamName.trim().toUpperCase();
  const cid = opts.clientId.trim();
  const current = opts.currentState ?? loadSavedTournamentState(7);

  if (!cleanName || cleanName === 'BYE' || isPlaceholderTeamName(cleanName) || !cid) {
    return { matched: false, match: null, side: null, state: current };
  }

  const matchesForTeam = current.bracket
    .filter(
      (m) =>
        !m.isBye &&
        (!opts.mode || m.mode === opts.mode) &&
        (m.homeTeam.trim().toUpperCase() === cleanName ||
          m.awayTeam.trim().toUpperCase() === cleanName),
    )
    .sort((a, b) => b.roundIndex - a.roundIndex);

  const targetMatch =
    (opts.matchId ? matchesForTeam.find((m) => m.id === opts.matchId) : undefined) ??
    matchesForTeam.find((m) => m.status !== 'FINISHED') ??
    matchesForTeam[0] ??
    null;

  const hasSeedMatch = current.seedRooms.some(
    (sr) =>
      (!opts.mode || sr.mode === opts.mode) &&
      (sr.homeTeam.trim().toUpperCase() === cleanName ||
        sr.awayTeam.trim().toUpperCase() === cleanName),
  );

  if (!targetMatch && !hasSeedMatch) {
    return { matched: false, match: null, side: null, state: current };
  }

  const nextBracket = current.bracket.map((bm) => {
    if (opts.mode && bm.mode !== opts.mode) return bm;
    const isHome = bm.homeTeam.trim().toUpperCase() === cleanName;
    const isAway = bm.awayTeam.trim().toUpperCase() === cleanName;
    if (!isHome && !isAway) return bm;
    return {
      ...bm,
      homeClientId: isHome ? cid : bm.homeClientId,
      awayClientId: isAway ? cid : bm.awayClientId,
    };
  });

  const nextSeeds = current.seedRooms.map((sr) => {
    if (opts.mode && sr.mode !== opts.mode) return sr;
    const isHome = sr.homeTeam.trim().toUpperCase() === cleanName;
    const isAway = sr.awayTeam.trim().toUpperCase() === cleanName;
    if (!isHome && !isAway) return sr;
    return {
      ...sr,
      homeClientId: isHome ? cid : sr.homeClientId,
      awayClientId: isAway ? cid : sr.awayClientId,
    };
  });

  const updatedMatch = targetMatch
    ? nextBracket.find((m) => m.id === targetMatch.id) ?? targetMatch
    : null;
  const side: 'home' | 'away' | null = updatedMatch
    ? updatedMatch.homeTeam.trim().toUpperCase() === cleanName
      ? 'home'
      : 'away'
    : null;

  const nextState: SavedTournamentState = {
    ...current,
    seedRooms: nextSeeds,
    bracket: nextBracket,
  };
  saveAndBroadcastTournamentState(nextState);
  return {
    matched: true,
    match: updatedMatch,
    side,
    state: nextState,
  };
}

/**
 * Management Drag-and-Drop Bracket Team Switcher:
 * Swaps two teams (or transfers a team into an empty TBD slot) between any two non-BYE bracket matches,
 * updating BOTH `bracket` and `seedRooms` (when Round 0) in-place so live PC screens & phones follow smoothly!
 */
export function swapOrTransferBracketTeams(opts: {
  fromMatchId: string;
  fromSide: 'home' | 'away';
  toMatchId: string;
  toSide: 'home' | 'away';
  currentState: SavedTournamentState;
}): {
  changed: boolean;
  error?: string;
  fromTeam: string;
  toTeam: string;
  affectedRoomIds: number[];
  state: SavedTournamentState;
} {
  const { fromMatchId, fromSide, toMatchId, toSide, currentState } = opts;
  if (fromMatchId === toMatchId && fromSide === toSide) {
    return { changed: false, fromTeam: '', toTeam: '', affectedRoomIds: [], state: currentState };
  }

  const srcMatch = currentState.bracket.find((m) => m.id === fromMatchId && !m.isBye);
  const dstMatch = currentState.bracket.find((m) => m.id === toMatchId && !m.isBye);
  if (!srcMatch || !dstMatch) {
    return { changed: false, fromTeam: '', toTeam: '', affectedRoomIds: [], state: currentState };
  }

  const readSlot = (m: BracketMatch, side: 'home' | 'away') => ({
    team: side === 'home' ? m.homeTeam : m.awayTeam,
    clientId: side === 'home' ? m.homeClientId : m.awayClientId,
    players: side === 'home' ? (m.homePlayers ? [...m.homePlayers] : undefined) : (m.awayPlayers ? [...m.awayPlayers] : undefined),
  });

  const srcSlot = readSlot(srcMatch, fromSide);
  const dstSlot = readSlot(dstMatch, toSide);

  if (isPlaceholderTeamName(srcSlot.team)) {
    return { changed: false, fromTeam: srcSlot.team, toTeam: dstSlot.team, affectedRoomIds: [], state: currentState };
  }

  // Prevent placing the same team in both slots of a single room
  if (fromMatchId !== toMatchId) {
    const sameTeam = (
      a: { team: string; clientId?: string },
      b: { team: string; clientId?: string },
    ) => {
      if (isPlaceholderTeamName(a.team) || isPlaceholderTeamName(b.team)) return false;
      if (a.clientId && b.clientId && a.clientId === b.clientId) return true;
      return a.team.trim().toUpperCase() === b.team.trim().toUpperCase();
    };
    const dstOther = readSlot(dstMatch, toSide === 'home' ? 'away' : 'home');
    const srcOther = readSlot(srcMatch, fromSide === 'home' ? 'away' : 'home');
    if (sameTeam(srcSlot, dstOther) || sameTeam(dstSlot, srcOther)) {
      return {
        changed: false,
        error: 'Cannot place the same team in both Home and Away slots of the same room.',
        fromTeam: srcSlot.team,
        toTeam: dstSlot.team,
        affectedRoomIds: [],
        state: currentState,
      };
    }
  }

  const writeSlot = (
    m: BracketMatch,
    side: 'home' | 'away',
    slot: { team: string; clientId?: string; players?: string[] },
  ): BracketMatch =>
    side === 'home'
      ? { ...m, homeTeam: slot.team, homeClientId: slot.clientId, homePlayers: slot.players }
      : { ...m, awayTeam: slot.team, awayClientId: slot.clientId, awayPlayers: slot.players };

  const nextBracket = currentState.bracket.map((m) => {
    let updated = m;
    if (m.id === fromMatchId) {
      updated = writeSlot(updated, fromSide, dstSlot);
    }
    if (m.id === toMatchId) {
      updated = writeSlot(updated, toSide, srcSlot);
    }
    return updated;
  });

  // Keep seedRooms in sync for any Round-1 matches affected
  const nextSeeds = currentState.seedRooms.map((sr) => {
    let updated = sr;
    if (srcMatch.roundIndex === 0 && srcMatch.roomId === sr.roomId) {
      updated =
        fromSide === 'home'
          ? { ...updated, homeTeam: dstSlot.team, homeClientId: dstSlot.clientId, homePlayers: dstSlot.players }
          : { ...updated, awayTeam: dstSlot.team, awayClientId: dstSlot.clientId, awayPlayers: dstSlot.players };
    }
    if (dstMatch.roundIndex === 0 && dstMatch.roomId === sr.roomId) {
      updated =
        toSide === 'home'
          ? { ...updated, homeTeam: srcSlot.team, homeClientId: srcSlot.clientId, homePlayers: srcSlot.players }
          : { ...updated, awayTeam: srcSlot.team, awayClientId: srcSlot.clientId, awayPlayers: srcSlot.players };
    }
    return updated;
  });

  const affectedRoomIds = Array.from(
    new Set(
      [srcMatch.roomId, dstMatch.roomId].filter((id): id is number => typeof id === 'number'),
    ),
  );

  const nextState: SavedTournamentState = {
    ...currentState,
    seedRooms: nextSeeds,
    bracket: nextBracket,
    updatedAt: Date.now(),
  };

  return {
    changed: true,
    fromTeam: srcSlot.team,
    toTeam: dstSlot.team,
    affectedRoomIds,
    state: nextState,
  };
}
