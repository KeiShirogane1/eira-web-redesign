export type SumoPlayMode = '1vcpu' | '1v1-local';
export type SumoDifficulty = 'easy' | 'medium' | 'hard';
export type SumoCameraMode = 'broadcast' | 'overhead' | 'chase';
export type SumoBackdropId = 'summer' | 'volcano' | 'winter' | 'forest' | 'galaxy';
export type SumoMatchPhase = 'READY' | 'COUNTDOWN' | 'PLAYING' | 'ROUND_OVER' | 'MATCH_OVER';

export const DOHYO_RADIUS = 1.54;
export const TAWARA_INNER_RADIUS = 1.41;
export const ROBOT_RADIUS = 0.225;
export const SHIKIRI_OFFSET_X = 0.42;
export const ROUND_DURATION_S = 180;

export interface SumoInput {
  throttle: number; // -1..1
  steer: number; // -1..1 (+1 = right, -1 = left)
  boost: boolean;
  speedLevel: number; // 1..9
}

export interface SumoBotState {
  id: 'p1' | 'p2';
  name: string;
  colorHex: string;
  isCpu: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Heading in radians (0 = +Z, PI/2 = +X, -PI/2 = -X) */
  yaw: number;
  omega: number;
  boostEnergy: number; // 0..100
  boostActive: boolean;
  wheelDist: number;
  edgeDanger: number; // 0..1 proximity to white Tawara border
  ringOut: boolean;
  fallY: number;
  fallVy: number;
  fallPitch: number;
  fallRoll: number;
}

export interface SumoCollisionFX {
  time: number;
  x: number;
  z: number;
  intensity: number;
}

export interface SumoMatchState {
  playMode: SumoPlayMode;
  difficulty: SumoDifficulty;
  phase: SumoMatchPhase;
  targetWins: number;
  roundNumber: number;
  scoreP1: number;
  scoreP2: number;
  roundTimeLeft: number;
  countdownTimer: number;
  roundOverTimer: number;
  lastRoundWinner: 'p1' | 'p2' | 'draw' | null;
  lastRoundReason: string;
  matchWinner: 'p1' | 'p2' | null;
  bots: [SumoBotState, SumoBotState];
  lastCollision: SumoCollisionFX | null;
  shakeIntensity: number;
}

export interface SumoStepEvents {
  countdownTick?: number;
  clashIntensity?: number;
  boostStarted?: boolean;
  ringOutWinner?: 'p1' | 'p2' | 'draw';
}
