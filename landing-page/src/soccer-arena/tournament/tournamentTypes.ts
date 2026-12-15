import type { GameMode, MatchPhase } from '../types';

export type BracketSize = 4 | 8;
export type BracketRound = 'QF' | 'SF' | 'FINAL';

export interface BracketMatch {
  id: string;
  round: BracketRound;
  /** Which Management room (1..6) hosts this match */
  roomIndex: number;
  label: string;
  homeTeam: string;
  awayTeam: string;
  scoreHome: number;
  scoreAway: number;
  status: 'WAITING' | 'POSITIONING' | 'LIVE' | 'FINISHED';
  winner: 'home' | 'away' | null;
  /** Next bracket match ID & side where the winner advances */
  nextMatchId: string | null;
  nextSide: 'home' | 'away' | null;
}

export interface RoomRuntimeSummary {
  roomIndex: number; // 1..6
  roomCode: string;
  matchId: string | null;
  mode: GameMode;
  phase: MatchPhase;
  teamHome: string;
  teamAway: string;
  scoreHome: number;
  scoreAway: number;
  timeRemaining: number;
  connectedCount: number;
  readyCount: number;
  maxSlots: number;
  spectatorCount: number;
}

export function createInitialBracket(size: BracketSize): BracketMatch[] {
  if (size === 4) {
    return [
      {
        id: 'sf-1',
        round: 'SF',
        roomIndex: 1,
        label: 'Room 1 · SF 1',
        homeTeam: 'TEAM ALPHA',
        awayTeam: 'TEAM BRAVO',
        scoreHome: 0,
        scoreAway: 0,
        status: 'WAITING',
        winner: null,
        nextMatchId: 'final-1',
        nextSide: 'home',
      },
      {
        id: 'sf-2',
        round: 'SF',
        roomIndex: 2,
        label: 'Room 2 · SF 2',
        homeTeam: 'TEAM CHARLIE',
        awayTeam: 'TEAM DELTA',
        scoreHome: 0,
        scoreAway: 0,
        status: 'WAITING',
        winner: null,
        nextMatchId: 'final-1',
        nextSide: 'away',
      },
      {
        id: 'final-1',
        round: 'FINAL',
        roomIndex: 3,
        label: 'Room 3 · FINAL',
        homeTeam: 'TBD',
        awayTeam: 'TBD',
        scoreHome: 0,
        scoreAway: 0,
        status: 'WAITING',
        winner: null,
        nextMatchId: null,
        nextSide: null,
      },
    ];
  }

  return [
    {
      id: 'qf-1',
      round: 'QF',
      roomIndex: 1,
      label: 'Room 1',
      homeTeam: 'TEAM 1',
      awayTeam: 'TEAM 2',
      scoreHome: 0,
      scoreAway: 0,
      status: 'WAITING',
      winner: null,
      nextMatchId: 'sf-1',
      nextSide: 'home',
    },
    {
      id: 'qf-2',
      round: 'QF',
      roomIndex: 2,
      label: 'Room 2',
      homeTeam: 'TEAM 3',
      awayTeam: 'TEAM 4',
      scoreHome: 0,
      scoreAway: 0,
      status: 'WAITING',
      winner: null,
      nextMatchId: 'sf-1',
      nextSide: 'away',
    },
    {
      id: 'qf-3',
      round: 'QF',
      roomIndex: 3,
      label: 'Room 3',
      homeTeam: 'TEAM 5',
      awayTeam: 'TEAM 6',
      scoreHome: 0,
      scoreAway: 0,
      status: 'WAITING',
      winner: null,
      nextMatchId: 'sf-2',
      nextSide: 'home',
    },
    {
      id: 'qf-4',
      round: 'QF',
      roomIndex: 4,
      label: 'Room 4',
      homeTeam: 'TEAM 7',
      awayTeam: 'TEAM 8',
      scoreHome: 0,
      scoreAway: 0,
      status: 'WAITING',
      winner: null,
      nextMatchId: 'sf-2',
      nextSide: 'away',
    },
    {
      id: 'sf-1',
      round: 'SF',
      roomIndex: 5,
      label: 'Room 5 · SF 1',
      homeTeam: 'TBD',
      awayTeam: 'TBD',
      scoreHome: 0,
      scoreAway: 0,
      status: 'WAITING',
      winner: null,
      nextMatchId: 'final-1',
      nextSide: 'home',
    },
    {
      id: 'sf-2',
      round: 'SF',
      roomIndex: 6,
      label: 'Room 6 · SF 2',
      homeTeam: 'TBD',
      awayTeam: 'TBD',
      scoreHome: 0,
      scoreAway: 0,
      status: 'WAITING',
      winner: null,
      nextMatchId: 'final-1',
      nextSide: 'away',
    },
    {
      id: 'final-1',
      round: 'FINAL',
      roomIndex: 1,
      label: 'Room 1 · FINAL',
      homeTeam: 'TBD',
      awayTeam: 'TBD',
      scoreHome: 0,
      scoreAway: 0,
      status: 'WAITING',
      winner: null,
      nextMatchId: null,
      nextSide: null,
    },
  ];
}
