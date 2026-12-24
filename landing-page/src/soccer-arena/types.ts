export type TeamSide = 'home' | 'away';

export type CpuStrategy = 'aggressive' | 'flanker' | 'counter' | 'balanced' | 'sweeper';

export type TournamentControlPolicy = 'any' | 'joystick' | 'erovoutika';

export type RobotColor = string;

export const ROBOT_COLOR_PRESETS: Record<string, string> = {
  orange: '#F05A1A',
  blue: '#2563EB',
  red: '#EF4444',
  green: '#22C55E',
  yellow: '#EAB308',
  purple: '#A855F7',
};

export function resolveRobotHex(color: RobotColor): string {
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color.toUpperCase();
  return ROBOT_COLOR_PRESETS[color.toLowerCase()] ?? '#F05A1A';
}

export type ArenaBackdropId = 'volcano' | 'summer' | 'winter' | 'galaxy' | 'forest';

export const ARENA_BACKDROPS: readonly ArenaBackdropId[] = [
  'volcano',
  'summer',
  'winter',
  'galaxy',
  'forest',
] as const;

export function normalizeArenaBackdrop(id?: string | null): ArenaBackdropId | null {
  if (!id) return null;
  if (
    id === 'volcano' ||
    id === 'summer' ||
    id === 'winter' ||
    id === 'galaxy' ||
    id === 'forest'
  ) {
    return id;
  }
  return 'winter';
}

export function pickRandomArenaBackdrop(exclude?: ArenaBackdropId): ArenaBackdropId {
  const pool = exclude ? ARENA_BACKDROPS.filter((id) => id !== exclude) : ARENA_BACKDROPS;
  return pool[Math.floor(Math.random() * pool.length)] ?? ARENA_BACKDROPS[0];
}

export function pickArenaBackdropFromSeed(seed?: string | null): ArenaBackdropId {
  const clean = seed?.trim().toUpperCase();
  if (!clean) return pickRandomArenaBackdrop();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ARENA_BACKDROPS[(hash >>> 0) % ARENA_BACKDROPS.length] ?? ARENA_BACKDROPS[0];
}

export type PlayerSlot = 'p1' | 'p2' | 'p3' | 'p4' | 'p5' | 'p6' | 'p7' | 'p8' | 'p9' | 'p10';

export const ALL_PLAYER_SLOTS: readonly PlayerSlot[] = [
  'p1',
  'p2',
  'p3',
  'p4',
  'p5',
  'p6',
  'p7',
  'p8',
  'p9',
  'p10',
] as const;

export type GameMode = '1v1-cpu' | '2p-1v1' | '2v2-cpu' | '3v3-cpu' | '5v5-cpu';

export type CpuDifficulty = 'easy' | 'medium' | 'hard';

export type RobotController = 'player1' | 'player2' | 'cpu';

export type RobotRole = 'striker' | 'wing' | 'defender';

export type MatchPhase =
  | 'READY'
  | 'MODE_SELECT'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'PAUSED'
  | 'GOAL_CELEBRATION'
  | 'GAME_OVER';

export type CameraMode = 'overhead' | 'top' | 'chase';

export function nextCameraMode(mode: CameraMode): CameraMode {
  return mode === 'overhead' ? 'top' : mode === 'top' ? 'chase' : 'overhead';
}

export function cameraModeLabel(mode: CameraMode): string {
  return mode === 'top' ? 'Top View' : mode === 'chase' ? 'Chase' : 'Overhead';
}

export type ControlMode = 'arcade' | 'car';

export interface DriveInput {
  /** Forward/reverse (car) or screen Up/Down (arcade) in [-1, 1] */
  throttle: number;
  /** Left/right turn (car) or screen Left/Right (arcade) in [-1, 1] (+1 = left, -1 = right) */
  turn: number;
  /** Speed level 0-9 mapped to PWM 0-255 */
  speedLevel: number;
  /** 'arcade' = screen-relative steering (Overhead), 'car' = forward/reverse + steer (Chase) */
  controlMode?: ControlMode;
}

export interface RepairProgress {
  stage: 'wheels' | 'battery';
  wheelL: boolean;
  wheelR: boolean;
  bat1: boolean;
  bat2: boolean;
}

export interface RobotState {
  id: string;
  slot: PlayerSlot;
  team: TeamSide;
  /** Body / chassis color */
  color: RobotColor;
  /** Front C-arm / scoop hand color */
  armColor: RobotColor;
  /** Optional custom player name shown below robot and in live lobby roster */
  playerName?: string;
  /** True when player tapped READY during pre-match positioning (shows READY badge above robot) */
  isReady?: boolean;
  /** True when this side is still TBD in a Waiting Room (empty side until opponent arrives) */
  hidden?: boolean;
  controller: RobotController;
  role: RobotRole;
  homeX: number;
  homeZ: number;
  homeHeading: number;
  x: number;
  z: number;
  /** Heading in radians (Three.js rotation.y: 0 faces +X, PI faces -X, +PI/2 faces -Z) */
  heading: number;
  vx: number;
  vz: number;
  omega: number;
  /** Signed wheel PWM in [-255, 255] */
  pwmLeft: number;
  pwmRight: number;
  /** Wheel spin angle accumulators (radians) for 3D wheel animation */
  wheelAngleLeft: number;
  wheelAngleRight: number;
  /** Boost energy gauge in [0, 100]: drains while boosting, slowly recharges when idle, usable even if partially charged */
  boostEnergy?: number;
  /** Boost energy (%) continuously spent in the current boost push (must reach >= 30% to trigger sidewall breakdown) */
  boostSpentInBurst?: number;
  /** True when the robot suffered a wall-slam breakdown and must be repaired before driving again */
  broken?: boolean;
  /** Deterministic sidewall pin strain gauge in [0, 100]; triggers breakdown at 100 and decays when free */
  wallStrain?: number;
  /** Live pit-stop repair progress (synced to ally-only PiP camera) */
  repairProgress?: RepairProgress;
  /** Internal cooldown (seconds) before next breakdown roll can trigger */
  breakdownCooldown?: number;
  /** Internal elapsedTime map of opposing robots actively boosting into this robot */
  boostHitTimestamps?: Record<string, number>;
  /** Internal timer for CPU auto-repair so CPU bots don't stay disabled forever */
  cpuRepairTimer?: number;
  /** Per-robot tactical personality & random seed for varied, realistic CPU play */
  aiStrategy?: CpuStrategy;
  aiSeed?: number;
}

export interface BallState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  /** Angular spin (rad/s) imparted by C-scoop tangential contact for subtle Magnus curve */
  spin?: number;
}

export type MatchPhysicsEventType =
  | 'ball_kick'
  | 'wall_hit'
  | 'post_hit'
  | 'robot_clash'
  | 'boost_start'
  | 'breakdown_strain'
  | 'breakdown';

export interface MatchPhysicsEvent {
  type: MatchPhysicsEventType;
  x: number;
  z: number;
  intensity: number;
  slot?: PlayerSlot;
}

export interface ArenaTelemetry {
  pwmLeft: number;
  pwmRight: number;
  speedPwm: number;
  speedLevel: number;
  ballSpeed: number;
}

export interface MatchState {
  mode: GameMode;
  phase: MatchPhase;
  scoreHome: number;
  scoreAway: number;
  lastScorer: TeamSide | null;
  goalBannerTimer: number;
  /** Kickoff 3-2-1 countdown timer in seconds (when phase === 'COUNTDOWN') */
  countdownTimer: number;
  /** Brief "START!" flash timer right after countdown finishes */
  startFlashTimer: number;
  /** Seconds remaining before an idle/wedged ball resets to center, or null if active */
  idleCountdown: number | null;
  idleElapsed: number;
  /** Timer tracking how long the ball is stalled between cars or in a corner (0..3s) */
  dualTouchElapsed: number;
  /** Visible 1 -> 2 -> 3 count when ball is deadlocked between cars or stuck in a corner */
  deadlockCount: 1 | 2 | 3 | null;
  /** Anchor position where current deadlock check started (to distinguish moving vs stalled ball) */
  deadlockAnchorX: number;
  deadlockAnchorZ: number;
  /** Match countdown timer in seconds (starts at 180 = 3:00, enters Golden Goal overtime if tied) */
  matchTimeRemaining: number;
  /** True when match is tied at 0:00 and enters Sudden-Death Golden Goal overtime (next goal wins) */
  overtime: boolean;
  /** Brief net-ripple delay (seconds) after scoring before ball respawns on the center line */
  goalRespawnTimer: number;
  /** Target score to win (e.g. 3, 5, 10), or null for 3:00 Deathmatch (highest score at timeout wins) */
  targetScore: number | null;
  /** AI difficulty level when playing against CPU opponents ('easy' | 'medium' | 'hard') */
  cpuDifficulty?: CpuDifficulty;
  /** Per-match seed so simultaneous CPU matches take distinct kickoffs & strategies */
  aiMatchSeed?: number;
  /** Whether the wall-slam Breakdown Challenge is active (default true) */
  breakdownEnabled?: boolean;
  /** Optional Management override for breakdown probability percentage (0–100); defaults to 30% 1v1 / 40% 2v2 / 50% 3v3 */
  breakdownChancePct?: number;
  /** Optional Management override for how many boosting opponents must push a victim into the sidewall to trigger repair (1–3) */
  breakdownRequiredAttackers?: number;
  /** Realistic environmental backdrop theme rendered behind the floating 3D arena */
  arenaBackdrop?: ArenaBackdropId;
  elapsedTime: number;
  robots: RobotState[];
  ball: BallState;
  telemetry: ArenaTelemetry;
  /** Per-step physics events (reused/cleared at start of stepMatchPhysics) for audio & VFX */
  events?: MatchPhysicsEvent[];
}

export interface ArenaDimensions {
  pitchLength: number;
  pitchWidth: number;
  pitchHalfX: number;
  pitchHalfZ: number;
  /** Stadium/oval corner radius eliminating 90-degree dead corners */
  cornerRadius: number;
  wallHeight: number;
  goalWidth: number;
  goalHalfZ: number;
  goalDepth: number;
  goalHeight: number;
  robotRadius: number;
  ballRadius: number;
}
