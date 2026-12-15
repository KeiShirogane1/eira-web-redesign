import type { GameMode, MatchPhase } from '../types';

export interface SeedRoomConfig {
  roomId: number;
  mode: GameMode;
  homeTeam: string;
  awayTeam: string;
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
  scoreHome: number;
  scoreAway: number;
  isBye: boolean;
  status: 'WAITING' | 'POSITIONING' | 'LIVE' | 'FINISHED';
  winner: 'home' | 'away' | null;
  /** Next bracket match ID & side where the winner advances */
  nextMatchId: string | null;
  nextSide: 'home' | 'away' | null;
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
export function buildDynamicBracket(seedRooms: SeedRoomConfig[]): BracketMatch[] {
  if (seedRooms.length === 0) return [];

  // Compute total rounds needed
  let count = seedRooms.length;
  let totalRounds = 1;
  while (count > 1) {
    count = Math.ceil(count / 2);
    totalRounds++;
  }

  const allMatches: BracketMatch[] = [];
  let nextStageRoomId = 101;

  // Round 0: the Manager's Round-1 rooms
  let prevRound: BracketMatch[] = seedRooms.map((cfg, idx) => ({
    id: `r0-m${idx}`,
    roundIndex: 0,
    roundTitle: getRoundTitle(0, totalRounds),
    roomId: cfg.roomId,
    label: `Room ${cfg.roomId}`,
    mode: cfg.mode,
    targetScore: cfg.targetScore !== undefined ? cfg.targetScore : 5,
    homeTeam: cfg.homeTeam || `TEAM ${idx * 2 + 1}`,
    awayTeam: cfg.awayTeam || `TEAM ${idx * 2 + 2}`,
    scoreHome: 0,
    scoreAway: 0,
    isBye: false,
    status: 'WAITING',
    winner: null,
    nextMatchId: null,
    nextSide: null,
  }));

  allMatches.push(...prevRound);

  // Subsequent rounds (SF, Final, etc.)
  for (let r = 1; r < totalRounds; r++) {
    const title = getRoundTitle(r, totalRounds);
    const nextRound: BracketMatch[] = [];
    const pairs = Math.ceil(prevRound.length / 2);

    for (let p = 0; p < pairs; p++) {
      const leftSrc = prevRound[p * 2];
      const rightSrc = prevRound[p * 2 + 1]; // undefined if odd -> BYE!
      const isBye = !rightSrc;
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
      const stageLabel = isBye
        ? `${shortRound} ${p + 1} · BYE`
        : r === totalRounds - 1
          ? 'Grand Final'
          : `${shortRound} ${p + 1}`;

      // Mixed-mode bracket protection: never downgrade a 3v3 winner into a 1v1 stage room
      const stageMode: GameMode =
        leftSrc.mode === '3v3-cpu' || rightSrc?.mode === '3v3-cpu'
          ? '3v3-cpu'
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
        awayTeam: isBye ? 'BYE' : 'TBD',
        scoreHome: 0,
        scoreAway: 0,
        isBye,
        status: 'WAITING',
        winner: null,
        nextMatchId: null,
        nextSide: null,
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
    prevRound = nextRound;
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
