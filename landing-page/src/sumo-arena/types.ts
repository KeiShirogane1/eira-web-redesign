export type SumoPlayMode = '1vcpu' | '1v1-local';
export type SumoDifficulty = 'easy' | 'medium' | 'hard';
export type SumoCameraMode = 'overhead' | 'top' | 'chase';
export type SumoControlStyle = 'joystick' | 'erovoutika';
export type SumoMatchPhase =
  | 'READY'
  | 'POSITIONING'
  | 'REVEAL'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'ROUND_OVER'
  | 'MATCH_OVER';

export const DOHYO_RADIUS = 1.694;
export const TAWARA_INNER_RADIUS = 1.551;
export const ROBOT_RADIUS = 0.225;
export const SHIKIRI_OFFSET_X = 0.462;
export const ROUND_DURATION_S = 180;

export interface SumoInput {
  throttle: number; // -1..1 (car: forward/rev; arcade: screen up/down)
  steer: number; // -1..1 (car: +1 right / -1 left; arcade: screen right/left)
  boost: boolean;
  anchor?: boolean;
  snapPivot?: -1 | 0 | 1;
  speedLevel: number; // 1..9
  /** 'arcade' = screen-relative steering (Overhead/Broadcast), 'car' = forward/reverse + steer (Chase/Erovoutika) */
  controlMode?: 'arcade' | 'car';
}

export type SumoAiArchetype = 'bull' | 'flanker' | 'matador' | 'tactician' | 'wildcard';
export type SumoAiTactic = 'charge' | 'flank' | 'feint' | 'bait' | 'center_claim';

export interface SumoAiBrain {
  archetype: SumoAiArchetype;
  preferredSide: 1 | -1;
  aggression: number; // 0.35..1.0
  flankRadius: number; // 0.24..0.52 m
  leadFactor: number; // 0.08..0.34 s velocity prediction
  phaseOffset: number; // unique per-bot phase offset
  tactic: SumoAiTactic;
  tacticUntil: number;
  tacticSide: 1 | -1;
  sidestepUntil: number;
  sidestepDir: 1 | -1;
  boostCooldownUntil: number;
}

export interface SumoBotState {
  id: 'p1' | 'p2';
  name: string;
  colorHex: string;
  isCpu: boolean;
  aiBrain?: SumoAiBrain;
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Heading in radians (0 = +Z, PI/2 = +X, -PI/2 = -X) */
  yaw: number;
  omega: number;
  boostEnergy: number; // 0..1
  boostActive: boolean;
  anchorActive?: boolean;
  anchorHoldTime?: number;
  scoopedTimer?: number;
  staggerTimer?: number;
  overheatTimer?: number;
  boostLockedOut?: boolean;
  boostCooldownTimer?: number;
  boostCommitTimer?: number;
  snapPivotTimer?: number;
  snapPivotCooldown?: number;
  snapPivotDir?: -1 | 0 | 1;
  edgeClingTimer?: number;
  launchSurgeTimer?: number;
  launchPenaltyTimer?: number;
  wheelDist: number;
  edgeDanger: number; // 0..1 proximity to white Tawara border
  ringOut: boolean;
  /** True when opponent slot is waiting/TBD and must not be rendered on the Dohyo */
  hidden?: boolean;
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
  type?: 'bump' | 'scoop' | 'brace' | 'clash' | 'clinch';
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
  revealTimer: number;
  roundOverTimer: number;
  p1Ready: boolean;
  p2Ready: boolean;
  /** Which half of the Dohyo is veiled during POSITIONING ('right' for Home/1vCPU, 'left' for Away, 'both' for 1v1-local main screen, null for Management/Spectator) */
  hideOpponentSide?: 'left' | 'right' | 'both' | null;
  lastRoundWinner: 'p1' | 'p2' | 'draw' | null;
  lastRoundReason: string;
  /** Which bot crossed the ring-out boundary first (the loser of a ring-out round), or null if not a ring-out */
  firstOutSlot?: 'p1' | 'p2' | null;
  /** True when both bots went out of the Dohyo / into the void (same tick or follow-through during ROUND_OVER) */
  bothOut?: boolean;
  matchWinner: 'p1' | 'p2' | null;
  bots: [SumoBotState, SumoBotState];
  lastCollision: SumoCollisionFX | null;
  shakeIntensity: number;
  hitstopTimer?: number;
  clinchActive?: boolean;
  clinchAdvantage?: number;
}

export interface SumoStepEvents {
  countdownTick?: number;
  clashIntensity?: number;
  impactType?: SumoCollisionFX['type'];
  tireSlip?: number;
  perfectBrace?: boolean;
  launchCue?: 'perfect' | 'early';
  boostStarted?: boolean;
  ringOutWinner?: 'p1' | 'p2' | 'draw';
}
