import {
  pickRandomArenaBackdrop,
  type ArenaBackdropId,
  type ArenaDimensions,
  type BallState,
  type CpuDifficulty,
  type CpuStrategy,
  type DriveInput,
  type GameMode,
  type MatchPhysicsEvent,
  type MatchPhysicsEventType,
  type MatchState,
  type PlayerSlot,
  type RepairProgress,
  type RobotColor,
  type RobotController,
  type RobotRole,
  type RobotState,
  type TeamSide,
} from './types';

export const ARENA_DIM: ArenaDimensions = {
  pitchLength: 6.0,
  pitchWidth: 4.0,
  pitchHalfX: 3.0,
  pitchHalfZ: 2.0,
  cornerRadius: 1.15,
  wallHeight: 0.28,
  goalWidth: 1.36,
  goalHalfZ: 0.68,
  goalDepth: 0.52,
  goalHeight: 0.56,
  robotRadius: 0.25,
  ballRadius: 0.135,
};

function createScaledArenaDim(scaleX: number, scaleZ: number = scaleX): ArenaDimensions {
  return {
    pitchLength: ARENA_DIM.pitchLength * scaleX,
    pitchWidth: ARENA_DIM.pitchWidth * scaleZ,
    pitchHalfX: ARENA_DIM.pitchHalfX * scaleX,
    pitchHalfZ: ARENA_DIM.pitchHalfZ * scaleZ,
    cornerRadius: ARENA_DIM.cornerRadius * Math.min(scaleX, scaleZ),
    wallHeight: ARENA_DIM.wallHeight,
    // Keep goal size fixed (same as 1v1) — only expand the playable field area
    goalWidth: ARENA_DIM.goalWidth,
    goalHalfZ: ARENA_DIM.goalHalfZ,
    goalDepth: ARENA_DIM.goalDepth,
    goalHeight: ARENA_DIM.goalHeight,
    robotRadius: ARENA_DIM.robotRadius,
    ballRadius: ARENA_DIM.ballRadius,
  };
}

const ARENA_DIM_1V1: ArenaDimensions = createScaledArenaDim(1.05);
const ARENA_DIM_2V2: ArenaDimensions = createScaledArenaDim(1.21);
const ARENA_DIM_3V3: ArenaDimensions = createScaledArenaDim(1.38);
const ARENA_DIM_5V5: ArenaDimensions = createScaledArenaDim(1.38 * 1.5, 1.38 * 1.4);

/** Returns horizontal field expansion multiplier (goals stay fixed): 1v1 = 1.05x, 2v2 = 1.21x, 3v3 = 1.38x, 5v5 = 2.07x */
export function getArenaScaleForMode(mode?: GameMode): number {
  if (mode === '5v5-cpu') return 1.38 * 1.5;
  if (mode === '3v3-cpu') return 1.38;
  if (mode === '2v2-cpu') return 1.21;
  return 1.05;
}

/** Pre-allocated mode-specific arena dimensions (zero-GC hot-path lookup) */
export function getArenaDimForMode(mode?: GameMode): ArenaDimensions {
  if (mode === '5v5-cpu') return ARENA_DIM_5V5;
  if (mode === '3v3-cpu') return ARENA_DIM_3V3;
  if (mode === '2v2-cpu') return ARENA_DIM_2V2;
  return ARENA_DIM_1V1;
}

/** Active synchronous physics arena dimensions (set per stepMatchPhysics call) */
let activeDim: ArenaDimensions = ARENA_DIM;

/** Speed level (0-9) -> Arduino PWM (0-255), plus level 10 = Turbo Boost (340 PWM) */
export const SPEED_PWM_TABLE = [0, 75, 98, 120, 142, 163, 186, 209, 232, 255, 340] as const;
export const DEFAULT_SPEED_LEVEL = 6;
export const BOOST_SPEED_LEVEL = 10;
/** Boost energy drain rate (% per second while holding boost — ~2.6s full burst) */
export const BOOST_DRAIN_PER_SEC = 38;
/** Boost energy slow recharge rate (% per second when not boosting — ~6.2s empty to full) */
export const BOOST_RECHARGE_PER_SEC = 16;
export const MATCH_DURATION_SECONDS = 180; // 3-minute match timer (1v1/2v2/3v3)
export const MATCH_DURATION_5V5_SECONDS = 300; // 5-minute match timer (5v5)

export function getMatchDurationSeconds(mode: GameMode): number {
  return mode === '5v5-cpu' ? MATCH_DURATION_5V5_SECONDS : MATCH_DURATION_SECONDS;
}
export const DEFAULT_TARGET_SCORE: number | null = 5; // default: first to 5 points wins
export const DEFAULT_CPU_DIFFICULTY: CpuDifficulty = 'medium';

const PHYSICS_SUBSTEPS = 6;

const MAX_LINEAR_SPEED = 2.65; // m/s at 255 PWM
const MAX_ANGULAR_SPEED = 4.4; // responsive yet smooth turn rate (rad/s)
const WHEELBASE = 0.28;
const WHEEL_RADIUS = 0.065;
const ROBOT_LINEAR_DAMPING = 9.5;
const ROBOT_ANGULAR_DAMPING = 12.0;

const BALL_FRICTION = 0.72; // smooth natural roll-out when car stops
const BALL_MAX_SPEED = 4.5;
const BALL_WALL_RESTITUTION = 0.72;
const BALL_ROBOT_RESTITUTION = 0.02; // smooth solid contact with zero micro-bounce jitter

const GOAL_CELEBRATION_SECONDS = 2.0; // non-blocking GOAL! flash duration while play continues
const GOAL_RESPAWN_DELAY_SECONDS = 0.72; // crisp net-catch & ripple delay before center-line respawn
const COUNTDOWN_SECONDS = 5.25; // Synchronized to paced broadcast intro (OTS Home -> OTS Away -> 2.0s READY -> 1.0s FIGHT!)
const START_FLASH_SECONDS = 0.65; // brief "START!" banner after 3-2-1
const DUAL_TOUCH_BOUNCE_SECONDS = 3.0; // 1 -> 2 -> 3 timer before stalled ball pops to center line
const BETWEEN_CARS_MAX_SPEED = 0.24; // if moving faster than this between cars, keep ball there (no pop)
const BETWEEN_CARS_MAX_DISP = 0.18;
const CORNER_STUCK_MAX_SPEED = 0.45; // in corner, even a little wiggle still counts toward pop
const CORNER_STUCK_MAX_DISP = 0.26;
const IDLE_TRIGGER_DELAY = 2.0;
const IDLE_COUNTDOWN_SECONDS = 6.0;
const IDLE_SPEED_EPSILON = 0.07;
const IDLE_CENTER_EPSILON = 0.32;

// Solid circular goalpost radius at all 4 goalposts (±pitchHalfX, ±goalHalfZ)
const GOAL_POST_RADIUS = 0.055;

// Front C-shaped scoop geometry in robot local space (+X = forward)
// Body ball collider is recessed slightly backward so the ball cradles INSIDE the U-arm.
// Continuous left/right capsule rails eliminate discrete-circle notches & snags on inside and outside of the arm.
const BODY_BALL_OFFSET_X = -0.08;
const BODY_BALL_RADIUS = 0.165;
const SCOOP_RAIL_START_X = 0.02;
const SCOOP_RAIL_START_Z = 0.195;
const SCOOP_RAIL_END_X = 0.30;
const SCOOP_RAIL_END_Z = 0.205;
const SCOOP_RAIL_RADIUS = 0.038;

interface ContactNormal {
  nx: number;
  nz: number;
  source: string;
  team: TeamSide | 'wall';
}

interface PeakEventSlot {
  active: boolean;
  x: number;
  z: number;
  intensity: number;
  slot?: PlayerSlot;
}

const MAX_EVENTS_PER_STEP = 24;
const WALL_PINCH_POP_SPEED = 0.25;
const WALL_PINCH_POP_SECONDS = 0.6;
const BALL_MAGNUS_COEFF = 0.22;
const BALL_SPIN_DECAY = 1.8;
const BALL_MAX_SPIN = 6.5;
const WALL_STRAIN_DECAY_PER_SEC = 25;

/** Per-ball wall-pinch timer (isolated per MatchState ball instance, zero leaks) */
const ballWallPinchTimers = new WeakMap<BallState, number>();

function emitPhysicsEvent(
  state: MatchState,
  type: MatchPhysicsEventType,
  x: number,
  z: number,
  intensity: number,
  slot?: PlayerSlot,
): void {
  if (!state.events) state.events = [];
  if (state.events.length >= MAX_EVENTS_PER_STEP) return;
  const ev: MatchPhysicsEvent = {
    type,
    x,
    z,
    intensity: clamp(intensity, 0.05, 1),
  };
  if (slot !== undefined) ev.slot = slot;
  state.events.push(ev);
}

function recordPeakEvent(
  peak: PeakEventSlot,
  x: number,
  z: number,
  intensity: number,
  slot?: PlayerSlot,
): void {
  const clamped = clamp(intensity, 0, 1);
  if (!peak.active || clamped > peak.intensity) {
    peak.active = true;
    peak.x = x;
    peak.z = z;
    peak.intensity = clamped;
    peak.slot = slot;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function speedLevelToPwm(level: number): number {
  const idx = clamp(Math.round(level), 0, BOOST_SPEED_LEVEL);
  return SPEED_PWM_TABLE[idx];
}

function createRobot(
  id: string,
  slot: PlayerSlot,
  team: TeamSide,
  color: RobotColor,
  armColor: RobotColor,
  controller: RobotController,
  role: RobotRole,
  x: number,
  z: number,
  heading: number,
): RobotState {
  return {
    id,
    slot,
    team,
    color,
    armColor,
    controller,
    role,
    homeX: x,
    homeZ: z,
    homeHeading: heading,
    x,
    z,
    heading,
    vx: 0,
    vz: 0,
    omega: 0,
    pwmLeft: 0,
    pwmRight: 0,
    wheelAngleLeft: 0,
    wheelAngleRight: 0,
    boostEnergy: 100,
    wallStrain: 0,
    aiSeed: Math.random() * 1000,
  };
}

const AI_ATTACK_STRATEGIES: readonly CpuStrategy[] = [
  'aggressive',
  'flanker',
  'counter',
  'balanced',
];
const AI_ALL_STRATEGIES: readonly CpuStrategy[] = [
  'aggressive',
  'flanker',
  'counter',
  'balanced',
  'sweeper',
];

function assignDiverseTeamStrategies(robots: RobotState[]): RobotState[] {
  const usedBySide: Record<TeamSide, Set<CpuStrategy>> = {
    home: new Set(),
    away: new Set(),
  };
  const countBySide: Record<TeamSide, number> = { home: 0, away: 0 };

  for (const r of robots) {
    const idx = countBySide[r.team]++;
    const pool = idx === 0 ? AI_ATTACK_STRATEGIES : AI_ALL_STRATEGIES;
    const unused = pool.filter((s) => !usedBySide[r.team].has(s));
    const candidates = unused.length > 0 ? unused : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    r.aiStrategy = picked;
    r.aiSeed = Math.random() * 1000;
    usedBySide[r.team].add(picked);
  }
  return robots;
}

function createRobotsForMode(mode: GameMode): RobotState[] {
  if (mode === '2p-1v1') {
    // 1v1 2-Player: Orange body + Orange arm vs Blue body + Blue arm
    return assignDiverseTeamStrategies([
      createRobot('p1', 'p1', 'home', 'orange', 'orange', 'player1', 'striker', -1.65, 0, 0),
      createRobot('p2', 'p2', 'away', 'blue', 'blue', 'player2', 'striker', 1.65, 0, Math.PI),
    ]);
  }

  if (mode === '2v2-cpu') {
    // 2v2 Arena (+10% expanded field):
    // Home (Blue Body Team): Orange arm (striker), Red arm (defender)
    // Away (Orange Body Team): Orange arm (striker), Blue arm (defender)
    return assignDiverseTeamStrategies([
      createRobot('blue-orange-arm', 'p1', 'home', 'blue', 'orange', 'player1', 'striker', -1.26, -0.5, 0),
      createRobot('blue-red-arm', 'p2', 'home', 'blue', 'red', 'cpu', 'defender', -2.2, 0.5, 0),
      createRobot('orange-orange-arm', 'p3', 'away', 'orange', 'orange', 'cpu', 'striker', 1.26, 0.5, Math.PI),
      createRobot('orange-blue-arm', 'p4', 'away', 'orange', 'blue', 'cpu', 'defender', 2.2, -0.5, Math.PI),
    ]);
  }

  if (mode === '3v3-cpu') {
    // 3v3 Arena (+20% expanded field):
    // Home (Blue Body Team): Orange arm, Red arm, Blue arm
    // Away (Orange Body Team): Orange arm, Red arm, Blue arm
    return assignDiverseTeamStrategies([
      createRobot('blue-orange-arm', 'p1', 'home', 'blue', 'orange', 'player1', 'striker', -1.26, 0, 0),
      createRobot('blue-red-arm', 'p2', 'home', 'blue', 'red', 'cpu', 'wing', -2.04, -1.14, 0),
      createRobot('blue-blue-arm', 'p3', 'home', 'blue', 'blue', 'cpu', 'defender', -2.7, 0.66, 0),
      createRobot('orange-orange-arm', 'p4', 'away', 'orange', 'orange', 'cpu', 'striker', 1.26, 0, Math.PI),
      createRobot('orange-red-arm', 'p5', 'away', 'orange', 'red', 'cpu', 'wing', 2.04, 1.14, Math.PI),
      createRobot('orange-blue-arm', 'p6', 'away', 'orange', 'blue', 'cpu', 'defender', 2.7, -0.66, Math.PI),
    ]);
  }

  if (mode === '5v5-cpu') {
    // 5v5 Arena (+50% width, +40% height over 3v3, fixed goals):
    return assignDiverseTeamStrategies([
      createRobot('blue-orange-arm', 'p1', 'home', 'blue', 'orange', 'player1', 'striker', -1.65, 0, 0),
      createRobot('blue-red-arm', 'p2', 'home', 'blue', 'red', 'cpu', 'wing', -2.85, -1.75, 0),
      createRobot('blue-blue-arm', 'p3', 'home', 'blue', 'blue', 'cpu', 'wing', -2.85, 1.75, 0),
      createRobot('blue-green-arm', 'p4', 'home', 'blue', 'green', 'cpu', 'defender', -4.35, -1.05, 0),
      createRobot('blue-yellow-arm', 'p5', 'home', 'blue', 'yellow', 'cpu', 'defender', -4.35, 1.05, 0),
      createRobot('orange-orange-arm', 'p6', 'away', 'orange', 'orange', 'cpu', 'striker', 1.65, 0, Math.PI),
      createRobot('orange-red-arm', 'p7', 'away', 'orange', 'red', 'cpu', 'wing', 2.85, 1.75, Math.PI),
      createRobot('orange-blue-arm', 'p8', 'away', 'orange', 'blue', 'cpu', 'wing', 2.85, -1.75, Math.PI),
      createRobot('orange-green-arm', 'p9', 'away', 'orange', 'green', 'cpu', 'defender', 4.35, 1.05, Math.PI),
      createRobot('orange-yellow-arm', 'p10', 'away', 'orange', 'yellow', 'cpu', 'defender', 4.35, -1.05, Math.PI),
    ]);
  }

  // Default: 1v1 vs CPU (Orange body + Orange arm vs Blue body + Blue arm)
  return assignDiverseTeamStrategies([
    createRobot('p1', 'p1', 'home', 'orange', 'orange', 'player1', 'striker', -1.65, 0, 0),
    createRobot('cpu-1', 'p2', 'away', 'blue', 'blue', 'cpu', 'striker', 1.65, 0, Math.PI),
  ]);
}

function createBall(): BallState {
  return {
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    radius: ARENA_DIM.ballRadius,
    spin: 0,
  };
}

export function createInitialMatchState(
  mode: GameMode = '1v1-cpu',
  speedLevel = DEFAULT_SPEED_LEVEL,
  arenaBackdrop?: ArenaBackdropId,
): MatchState {
  const speedPwm = speedLevelToPwm(speedLevel);
  return {
    mode,
    arenaBackdrop: arenaBackdrop ?? pickRandomArenaBackdrop(),
    phase: 'READY',
    scoreHome: 0,
    scoreAway: 0,
    lastScorer: null,
    goalBannerTimer: 0,
    countdownTimer: 0,
    startFlashTimer: 0,
    idleCountdown: null,
    idleElapsed: 0,
    dualTouchElapsed: 0,
    deadlockCount: null,
    deadlockAnchorX: 0,
    deadlockAnchorZ: 0,
    matchTimeRemaining: getMatchDurationSeconds(mode),
    overtime: false,
    goalRespawnTimer: 0,
    targetScore: DEFAULT_TARGET_SCORE,
    cpuDifficulty: DEFAULT_CPU_DIFFICULTY,
    aiMatchSeed: Math.random() * 1000,
    elapsedTime: 0,
    robots: createRobotsForMode(mode),
    ball: createBall(),
    telemetry: {
      pwmLeft: 0,
      pwmRight: 0,
      speedPwm,
      speedLevel,
      ballSpeed: 0,
    },
    events: [],
  };
}

/** Begin a 3-2-1 kickoff countdown from kickoff positions */
export function startKickoffCountdown(state: MatchState): void {
  resetPositionsForKickoff(state);
  state.lastScorer = null;
  state.goalBannerTimer = 0;
  state.goalRespawnTimer = 0;
  if (state.matchTimeRemaining > 0) {
    state.overtime = false;
  }
  state.countdownTimer = COUNTDOWN_SECONDS;
  state.startFlashTimer = 0;
  state.phase = 'COUNTDOWN';
}

/**
 * Start a 3-2-1 countdown keeping robots in their pre-match positioned spots!
 * Resets score to 0:0, match timer to 3:00, zeroes velocities, and places the ball at center (or beside a blocking robot).
 */
export function startCountdownInPlace(state: MatchState): void {
  state.scoreHome = 0;
  state.scoreAway = 0;
  state.lastScorer = null;
  state.goalBannerTimer = 0;
  state.overtime = false;
  state.goalRespawnTimer = 0;
  state.matchTimeRemaining = getMatchDurationSeconds(state.mode);
  for (const r of state.robots) {
    r.vx = 0;
    r.vz = 0;
    r.omega = 0;
    r.pwmLeft = 0;
    r.pwmRight = 0;
    r.boostEnergy = 100;
    r.boostSpentInBurst = 0;
    r.broken = false;
    r.wallStrain = 0;
    r.repairProgress = undefined;
    r.breakdownCooldown = 0;
    r.boostHitTimestamps = undefined;
    r.cpuRepairTimer = 0;
  }
  respawnBallAfterGoal(state);
  state.countdownTimer = COUNTDOWN_SECONDS;
  state.startFlashTimer = 0;
  state.phase = 'COUNTDOWN';
}

/**
 * Resumes a paused match with a 3-2-1 countdown WITHOUT resetting scores, clock, overtime, or robot/ball positions.
 */
export function resumeCountdownFromPause(state: MatchState): void {
  for (const r of state.robots) {
    r.vx = 0;
    r.vz = 0;
    r.omega = 0;
    r.pwmLeft = 0;
    r.pwmRight = 0;
  }
  state.ball.vx = 0;
  state.ball.vz = 0;
  state.countdownTimer = 0.05;
  state.startFlashTimer = 0;
  state.phase = 'COUNTDOWN';
}

/** Switch game mode, reset score to 0:0, and spawn mode-specific robots */
export function setMatchMode(state: MatchState, mode: GameMode): void {
  state.mode = mode;
  state.scoreHome = 0;
  state.scoreAway = 0;
  state.lastScorer = null;
  state.goalBannerTimer = 0;
  state.overtime = false;
  state.goalRespawnTimer = 0;
  state.countdownTimer = 0;
  state.startFlashTimer = 0;
  state.idleElapsed = 0;
  state.idleCountdown = null;
  state.dualTouchElapsed = 0;
  state.deadlockCount = null;
  state.deadlockAnchorX = 0;
  state.deadlockAnchorZ = 0;
  state.matchTimeRemaining = getMatchDurationSeconds(mode);
  state.robots = createRobotsForMode(mode);
  state.ball.x = 0;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vz = 0;
  state.ball.spin = 0;
  ballWallPinchTimers.set(state.ball, 0);
}

/** Reset robots and ball to kickoff positions while keeping current score */
export function resetPositionsForKickoff(state: MatchState): void {
  for (const r of state.robots) {
    r.x = r.homeX;
    r.z = r.homeZ;
    r.heading = r.homeHeading;
    r.vx = 0;
    r.vz = 0;
    r.omega = 0;
    r.pwmLeft = 0;
    r.pwmRight = 0;
    r.boostEnergy = 100;
    r.boostSpentInBurst = 0;
    r.wallStrain = 0;
  }

  state.ball.x = 0;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vz = 0;
  state.ball.spin = 0;
  ballWallPinchTimers.set(state.ball, 0);

  state.goalRespawnTimer = 0;
  state.idleElapsed = 0;
  state.idleCountdown = null;
  state.dualTouchElapsed = 0;
  state.deadlockCount = null;
  state.deadlockAnchorX = 0;
  state.deadlockAnchorZ = 0;
}

/** Full match restart: 0:0 score, 3:00 timer, and kickoff positions in the current mode */
export function resetFullMatch(state: MatchState): void {
  state.scoreHome = 0;
  state.scoreAway = 0;
  state.lastScorer = null;
  state.goalBannerTimer = 0;
  state.overtime = false;
  for (const r of state.robots) {
    r.broken = false;
    r.wallStrain = 0;
    r.repairProgress = undefined;
    r.breakdownCooldown = 0;
    r.boostHitTimestamps = undefined;
    r.cpuRepairTimer = 0;
  }
  state.goalRespawnTimer = 0;
  state.matchTimeRemaining = getMatchDurationSeconds(state.mode);
  resetPositionsForKickoff(state);
  if (state.phase === 'GOAL_CELEBRATION' || state.phase === 'GAME_OVER') {
    state.phase = 'PLAYING';
  }
}

/** Set win condition: first to N points (3/5/10) or null for 3:00 Deathmatch */
export function setTargetScore(state: MatchState, target: number | null): void {
  state.targetScore = target;
}

/** Update CPU opponent difficulty ('easy' | 'medium' | 'hard') */
export function setCpuDifficulty(state: MatchState, difficulty: CpuDifficulty): void {
  state.cpuDifficulty = difficulty;
}

/** Customize a robot's body/arm colors and optional player name live by player slot */
export function setRobotColors(
  state: MatchState,
  slot: PlayerSlot,
  bodyColor: RobotColor,
  armColor: RobotColor,
  playerName?: string,
): void {
  const robot = state.robots.find((r) => r.slot === slot);
  if (!robot) return;
  robot.color = bodyColor;
  robot.armColor = armColor;
  if (playerName !== undefined) {
    const trimmed = playerName.trim().slice(0, 12);
    robot.playerName = trimmed.length > 0 ? trimmed : undefined;
  }
}

/**
 * Clamp a circular body (robot or ball) inside the stadium-oval arena boundary.
 */
function clampCircleToOvalArena(
  body: { x: number; z: number; vx: number; vz: number },
  radius: number,
  restitution: number,
  allowGoalMouth: boolean,
): { hitWall: boolean; nx: number; nz: number } {
  const { pitchHalfX, pitchHalfZ, cornerRadius, goalHalfZ } = activeDim;
  const innerX = pitchHalfX - cornerRadius;
  const innerZ = pitchHalfZ - cornerRadius;

  let hitWall = false;
  let wallNx = 0;
  let wallNz = 0;

  if (Math.abs(body.x) > innerX && Math.abs(body.z) > innerZ) {
    const cx = Math.sign(body.x) * innerX;
    const cz = Math.sign(body.z) * innerZ;
    const dx = body.x - cx;
    const dz = body.z - cz;
    const dist = Math.hypot(dx, dz);
    const maxDist = Math.max(0.05, cornerRadius - radius);

    if (dist > maxDist && dist > 0.0001) {
      const nx = -dx / dist;
      const nz = -dz / dist;
      body.x = cx - nx * maxDist;
      body.z = cz - nz * maxDist;

      const vn = body.vx * nx + body.vz * nz;
      if (vn < 0) {
        body.vx -= (1 + restitution) * vn * nx;
        body.vz -= (1 + restitution) * vn * nz;
      }
      return { hitWall: true, nx, nz };
    }
  }

  const maxZ = pitchHalfZ - radius;
  if (body.z < -maxZ) {
    body.z = -maxZ;
    if (body.vz < 0) body.vz = -body.vz * restitution;
    hitWall = true;
    wallNz = 1;
  } else if (body.z > maxZ) {
    body.z = maxZ;
    if (body.vz > 0) body.vz = -body.vz * restitution;
    hitWall = true;
    wallNz = -1;
  }

  const inGoalMouthZ =
    allowGoalMouth && Math.abs(body.z) <= goalHalfZ - GOAL_POST_RADIUS - radius * 0.45;
  if (!inGoalMouthZ) {
    const maxX = pitchHalfX - radius;
    if (body.x < -maxX) {
      body.x = -maxX;
      if (body.vx < 0) body.vx = -body.vx * restitution;
      hitWall = true;
      wallNx = 1;
    } else if (body.x > maxX) {
      body.x = maxX;
      if (body.vx > 0) body.vx = -body.vx * restitution;
      hitWall = true;
      wallNx = -1;
    }
  }

  if (hitWall) {
    const len = Math.hypot(wallNx, wallNz) || 1;
    return { hitWall: true, nx: wallNx / len, nz: wallNz / len };
  }
  return { hitWall: false, nx: 0, nz: 0 };
}

function computeDifferentialPwm(
  throttle: number,
  turn: number,
  speedLevel: number,
  invertReverseTurn = false,
): { pwmLeft: number; pwmRight: number; speedPwm: number } {
  const speedPwm = speedLevelToPwm(speedLevel);
  if (speedPwm === 0) {
    return { pwmLeft: 0, pwmRight: 0, speedPwm: 0 };
  }

  const effectiveTurn = invertReverseTurn && throttle < -0.1 ? -turn : turn;
  const turnGain = Math.abs(throttle) > 0.1 ? 0.44 : 0.56;
  let left = throttle - effectiveTurn * turnGain;
  let right = throttle + effectiveTurn * turnGain;

  const peak = Math.max(1, Math.abs(left), Math.abs(right));
  left /= peak;
  right /= peak;

  return {
    pwmLeft: Math.round(clamp(left, -1, 1) * speedPwm),
    pwmRight: Math.round(clamp(right, -1, 1) * speedPwm),
    speedPwm,
  };
}

function computePlayerPwm(
  robot: RobotState,
  input: DriveInput,
  isChaseView = false,
  isFlippedOverhead = false,
): { pwmLeft: number; pwmRight: number; speedPwm: number } {
  const speedPwm = speedLevelToPwm(input.speedLevel);
  if (speedPwm === 0) {
    return { pwmLeft: 0, pwmRight: 0, speedPwm: 0 };
  }

  // Smooth Chase-Camera steering: when driving in 3rd-person Chase View, Joystick (arcade) AND Pad/Keyboard
  // steer strictly relative to the Chase Camera behind the robot (LEFT always turns LEFT, RIGHT always turns RIGHT)!
  if (isChaseView) {
    const smoothTurn = Math.sign(input.turn) * Math.pow(Math.abs(input.turn), 1.38);
    if (input.controlMode === 'arcade') {
      const mag = Math.min(1, Math.hypot(input.turn, input.throttle));
      if (mag < 0.04) {
        return { pwmLeft: 0, pwmRight: 0, speedPwm };
      }
      const turnGain = Math.abs(input.throttle) > 0.14 ? 0.38 : 0.46;
      // Only invert reverse steering when clearly pulling back (not when thumb drifts slightly below horizontal during a turn)
      const isClearReverse =
        input.throttle < -0.52 && Math.abs(input.throttle) > Math.abs(input.turn) * 0.75;
      const effectiveTurn = isClearReverse ? -smoothTurn : smoothTurn;
      let left = input.throttle - effectiveTurn * turnGain;
      let right = input.throttle + effectiveTurn * turnGain;
      const peak = Math.max(1, Math.abs(left), Math.abs(right));
      left /= peak;
      right /= peak;
      return {
        pwmLeft: Math.round(clamp(left, -1, 1) * speedPwm),
        pwmRight: Math.round(clamp(right, -1, 1) * speedPwm),
        speedPwm,
      };
    }
    return computeDifferentialPwm(input.throttle, smoothTurn * 0.92, input.speedLevel, true);
  }

  if (input.controlMode === 'arcade') {
    const flipSign = isFlippedOverhead ? -1 : 1;
    const dirX = -input.turn * flipSign; // Normal: +1 right (+X); Flipped 180°: +1 right (-X)
    const dirUp = input.throttle * flipSign; // Normal: +1 up (-Z); Flipped 180°: +1 up (+Z)
    const mag = Math.min(1, Math.hypot(dirX, dirUp));
    if (mag < 0.04) {
      return { pwmLeft: 0, pwmRight: 0, speedPwm };
    }

    const desiredHeading = Math.atan2(dirUp, dirX);
    const angleErr = normalizeAngle(desiredHeading - robot.heading);
    const absErr = Math.abs(angleErr);

    const turnCmd = absErr < 0.04 ? 0 : clamp(angleErr / 0.55, -1, 1);
    // Drop forward creep smoothly to 0 when reversing > 115° so joystick robots pivot tightly out of corners
    const reversePivotCutoff = (115 * Math.PI) / 180;
    const alignFactor =
      absErr >= reversePivotCutoff
        ? 0
        : Math.pow(Math.cos((absErr / reversePivotCutoff) * (Math.PI * 0.5)), 1.15);
    const fwdCmd = mag * alignFactor;

    const turnGain = 0.68;
    let left = fwdCmd - turnCmd * turnGain;
    let right = fwdCmd + turnCmd * turnGain;
    const peak = Math.max(1, Math.abs(left), Math.abs(right));
    left /= peak;
    right /= peak;

    return {
      pwmLeft: Math.round(clamp(left, -1, 1) * speedPwm),
      pwmRight: Math.round(clamp(right, -1, 1) * speedPwm),
      speedPwm,
    };
  }

  const curvedTurn = Math.sign(input.turn) * Math.pow(Math.abs(input.turn), 1.45);
  return computeDifferentialPwm(input.throttle, curvedTurn, input.speedLevel, true);
}

/** Mark a robot as broken (wheels & batteries popped out) and initialize its repair puzzle state */
export function triggerRobotBreakdown(robot: RobotState): void {
  robot.broken = true;
  robot.wallStrain = 0;
  robot.repairProgress = {
    stage: 'wheels',
    wheelL: false,
    wheelR: false,
    bat1: false,
    bat2: false,
  };
  robot.vx *= 0.22;
  robot.vz *= 0.22;
  robot.omega = 0;
  robot.pwmLeft = 0;
  robot.pwmRight = 0;
  robot.boostHitTimestamps = undefined;
  robot.cpuRepairTimer = 0;
}

/** Update live pit-stop repair progress for a broken robot (used for ally-only PiP camera) */
export function updateRobotRepairProgress(
  state: MatchState,
  slot: PlayerSlot,
  progress: RepairProgress,
): void {
  const robot = state.robots.find((r) => r.slot === slot);
  if (!robot || !robot.broken) return;
  robot.repairProgress = {
    stage: progress.stage === 'battery' ? 'battery' : 'wheels',
    wheelL: Boolean(progress.wheelL),
    wheelR: Boolean(progress.wheelR),
    bat1: Boolean(progress.bat1),
    bat2: Boolean(progress.bat2),
  };
}

/** Complete repair for a broken robot: restores driving and grants 3s post-repair immunity */
export function repairRobot(state: MatchState, slot: PlayerSlot): boolean {
  const robot = state.robots.find((r) => r.slot === slot);
  if (!robot || !robot.broken) return false;
  robot.broken = false;
  robot.wallStrain = 0;
  robot.repairProgress = undefined;
  robot.breakdownCooldown = 3.0;
  robot.boostHitTimestamps = undefined;
  robot.cpuRepairTimer = 0;
  return true;
}

/**
 * Distance (m) from a robot's outer rim to the TOP / BOTTOM SIDEWALLS ONLY.
 * Returns Infinity on the left/right goal sides and goal poles so breakdowns NEVER trigger there.
 */
function distanceToSidewallOnly(robot: RobotState): number {
  const r = ARENA_DIM.robotRadius;
  // Strictly exclude left/right goal mouths and goal poles
  if (Math.abs(robot.z) <= activeDim.goalHalfZ + 0.35) {
    return Infinity;
  }

  // Straight top/bottom sidewalls
  const cx = activeDim.pitchHalfX - activeDim.cornerRadius;
  const cz = activeDim.pitchHalfZ - activeDim.cornerRadius;
  if (Math.abs(robot.x) <= cx) {
    return Math.max(0, activeDim.pitchHalfZ - r - Math.abs(robot.z));
  }

  // Curved corner: ONLY count the sidewall-facing half (|dz| > |dx|), never the goal-side half!
  if (Math.abs(robot.z) > cz) {
    const dx = Math.abs(robot.x) - cx;
    const dz = Math.abs(robot.z) - cz;
    if (dz > dx) {
      const maxCornerR = Math.max(0.05, activeDim.cornerRadius - r);
      return Math.max(0, maxCornerR - Math.hypot(dx, dz));
    }
  }
  return Infinity;
}

/** Collide a robot chassis against all 4 solid goalposts so wall-hugging robots cannot wedge across the pole */
function resolveRobotVsGoalposts(robot: RobotState): boolean {
  const minDist = ARENA_DIM.robotRadius + GOAL_POST_RADIUS;
  const minDistSq = minDist * minDist;
  const pxAbs = activeDim.pitchHalfX;
  const pzAbs = activeDim.goalHalfZ;
  let hitAny = false;

  for (let sx = -1; sx <= 1; sx += 2) {
    const px = sx * pxAbs;
    for (let sz = -1; sz <= 1; sz += 2) {
      const pz = sz * pzAbs;
      const dx = robot.x - px;
      const dz = robot.z - pz;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDistSq) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 0.0001 ? dx / dist : -sx;
        const nz = dist > 0.0001 ? dz / dist : sz;
        const overlap = minDist - dist;
        robot.x += nx * overlap;
        robot.z += nz * overlap;
        const vn = robot.vx * nx + robot.vz * nz;
        if (vn < 0) {
          robot.vx -= 1.05 * vn * nx;
          robot.vz -= 1.05 * vn * nz;
        }
        hitAny = true;
      }
    }
  }
  return hitAny;
}

function stepRobotKinematics(
  robot: RobotState,
  pwmLeft: number,
  pwmRight: number,
  dt: number,
): boolean {
  if (robot.broken) {
    robot.pwmLeft = 0;
    robot.pwmRight = 0;
    const brokenLinAlpha = 1 - Math.exp(-ROBOT_LINEAR_DAMPING * 1.45 * dt);
    const brokenAngAlpha = 1 - Math.exp(-ROBOT_ANGULAR_DAMPING * 1.5 * dt);
    robot.vx += (0 - robot.vx) * brokenLinAlpha;
    robot.vz += (0 - robot.vz) * brokenLinAlpha;
    robot.omega += (0 - robot.omega) * brokenAngAlpha;
    robot.heading = normalizeAngle(robot.heading + robot.omega * dt);
    robot.x += robot.vx * dt;
    robot.z += robot.vz * dt;
    const hitWall = clampCircleToOvalArena(robot, ARENA_DIM.robotRadius, 0.05, false).hitWall;
    if (resolveRobotVsGoalposts(robot)) {
      clampCircleToOvalArena(robot, ARENA_DIM.robotRadius, 0.05, false);
    }
    return hitWall;
  }

  robot.pwmLeft = pwmLeft;
  robot.pwmRight = pwmRight;

  const vL = (pwmLeft / 255) * MAX_LINEAR_SPEED;
  const vR = (pwmRight / 255) * MAX_LINEAR_SPEED;

  const targetLinear = (vL + vR) * 0.5;
  const targetOmega = clamp((vR - vL) / WHEELBASE, -MAX_ANGULAR_SPEED, MAX_ANGULAR_SPEED);

  const linAlpha = 1 - Math.exp(-ROBOT_LINEAR_DAMPING * dt);
  const angAlpha = 1 - Math.exp(-ROBOT_ANGULAR_DAMPING * dt);

  robot.omega += (targetOmega - robot.omega) * angAlpha;
  robot.heading = normalizeAngle(robot.heading + robot.omega * dt);

  const fx = Math.cos(robot.heading);
  const fz = -Math.sin(robot.heading);

  const targetVx = fx * targetLinear;
  const targetVz = fz * targetLinear;

  robot.vx += (targetVx - robot.vx) * linAlpha;
  robot.vz += (targetVz - robot.vz) * linAlpha;

  robot.x += robot.vx * dt;
  robot.z += robot.vz * dt;

  robot.wheelAngleLeft += (vL / WHEEL_RADIUS) * dt;
  robot.wheelAngleRight += (vR / WHEEL_RADIUS) * dt;

  const hitWall = clampCircleToOvalArena(robot, ARENA_DIM.robotRadius, 0.05, false).hitWall;
  if (resolveRobotVsGoalposts(robot)) {
    clampCircleToOvalArena(robot, ARENA_DIM.robotRadius, 0.05, false);
  }
  return hitWall;
}

interface CpuTuning {
  speedLevel: number;
  boostSpeedLevel: number;
  /** Fraction of each boost energy cycle during which CPU can fire turbo boost (0..1) */
  boostDuty: number;
  /** Boost energy cycle period in seconds */
  boostCycleSec: number;
  maxThrottle: number;
  minThrottle: number;
  turnDivisor: number;
  aimJitter: number;
  leadSec: number;
  flankDist: number;
  /** How strongly CPU aims away from opposing goalie toward open goal corner (0..1) */
  cornerAimWeight: number;
  defendTrackScale: number;
  /** Whether CPU actively executes corner centering passes & goal-line emergency clears */
  smartTactics: boolean;
}

function getCpuTuning(difficulty: CpuDifficulty, isHomeTeammate: boolean): CpuTuning {
  // Tuned against a typical player (default Lv 6 = 186 PWM + Shift/Touch Boost):
  // Easy  -> ~70% player win chance
  // Medium -> ~50% player win chance
  // Hard  -> ~30% player win chance (strong tactical AI + turbo boost, with real counter-attack windows)
  if (difficulty === 'easy') {
    return {
      speedLevel: 3, // 120 PWM relaxed cruise
      boostSpeedLevel: 5, // 163 PWM light burst
      boostDuty: 0.18,
      boostCycleSec: 5.0,
      maxThrottle: 0.72,
      minThrottle: 0.12,
      turnDivisor: 1.38,
      aimJitter: 0.28,
      leadSec: 0.05,
      flankDist: 0.72,
      cornerAimWeight: 0.15,
      defendTrackScale: 0.45,
      smartTactics: false,
    };
  }
  if (difficulty === 'hard') {
    if (isHomeTeammate) {
      return {
        speedLevel: 5,
        boostSpeedLevel: 8,
        boostDuty: 0.3,
        boostCycleSec: 3.8,
        maxThrottle: 0.88,
        minThrottle: 0.16,
        turnDivisor: 1.04,
        aimJitter: 0.12,
        leadSec: 0.15,
        flankDist: 0.62,
        cornerAimWeight: 0.5,
        defendTrackScale: 0.6,
        smartTactics: true,
      };
    }
    return {
      speedLevel: 6, // Matches player Lv 6 base speed (186 PWM) so Hard is fair & beatable (~30% player win chance)
      boostSpeedLevel: BOOST_SPEED_LEVEL, // Real 340 PWM turbo boost shots & saves during burst windows!
      boostDuty: 0.44, // ~1.5s boost window, ~1.9s cooldown so skilled players can counter-attack
      boostCycleSec: 3.4,
      maxThrottle: 0.96,
      minThrottle: 0.2,
      turnDivisor: 0.86,
      aimJitter: 0.06,
      leadSec: 0.2,
      flankDist: 0.56,
      cornerAimWeight: 0.78,
      defendTrackScale: 0.76,
      smartTactics: true,
    };
  }
  return {
    speedLevel: 5, // 163 PWM balanced competitive pace (~50% player win chance)
    boostSpeedLevel: 8, // 232 PWM crisp tactical boost
    boostDuty: 0.3,
    boostCycleSec: 4.0,
    maxThrottle: 0.88,
    minThrottle: 0.15,
    turnDivisor: 1.08,
    aimJitter: 0.14,
    leadSec: 0.14,
    flankDist: 0.64,
    cornerAimWeight: 0.45,
    defendTrackScale: 0.6,
    smartTactics: true,
  };
}

/**
 * Strategic role-based CPU AI with real Turbo Boost bursts, dynamic 3v3 role rotation,
 * direct C-arm scoop attacking (never drags ball to own side), open-corner shot aiming,
 * corner centering, goal-line saves, and calibrated Easy (~70%) / Medium (~50%) / Hard (~30%) player win rates.
 */
function computeCpuInput(
  robot: RobotState,
  state: MatchState,
  index: number,
  overrideDifficulty?: CpuDifficulty,
  hasHumanHomeTeammate = false,
): DriveInput {
  const ball = state.ball;
  const difficulty: CpuDifficulty = overrideDifficulty ?? state.cpuDifficulty ?? DEFAULT_CPU_DIFFICULTY;
  // Fair CPU-vs-CPU parity: only soften Home AI teammates when a real human is playing on Home (Practice mode)!
  const tuning = getCpuTuning(difficulty, hasHumanHomeTeammate && robot.team === 'home');

  // Per-robot & per-match seed + score-adaptive tactical personality (eliminates cloned rooms!)
  const seed = (robot.aiSeed ?? index * 13.37) + (state.aiMatchSeed ?? 0) * 0.37;
  const baseStrategy: CpuStrategy = robot.aiStrategy ?? 'balanced';
  const myScore = robot.team === 'home' ? state.scoreHome : state.scoreAway;
  const oppScore = robot.team === 'home' ? state.scoreAway : state.scoreHome;
  const scoreDiff = myScore - oppScore;
  const shiftPeriod = 10 + (seed % 4.5);
  const shiftSlot = Math.floor((state.elapsedTime + (seed % 7.3)) / shiftPeriod) % 4;
  let effStrategy: CpuStrategy = baseStrategy;
  if (scoreDiff <= -2) {
    effStrategy = shiftSlot === 0 ? 'flanker' : 'aggressive';
  } else if (scoreDiff >= 2 && state.matchTimeRemaining < 65) {
    effStrategy = shiftSlot === 0 ? 'sweeper' : 'counter';
  } else if (shiftSlot === 3) {
    effStrategy = AI_ALL_STRATEGIES[(Math.floor(seed) + Math.floor(state.elapsedTime / shiftPeriod)) % AI_ALL_STRATEGIES.length];
  }

  const stratLeadMult = effStrategy === 'counter' ? 1.24 : effStrategy === 'aggressive' ? 1.08 : 1;
  const stratFlankMult = effStrategy === 'flanker' ? 1.18 : effStrategy === 'aggressive' ? 0.9 : 1;
  const stratCornerMult = effStrategy === 'flanker' ? 1.15 : effStrategy === 'sweeper' ? 0.85 : 1;
  const stratBoostDutyBonus =
    effStrategy === 'aggressive' ? 0.07 : effStrategy === 'counter' ? 0.04 : 0;
  const effectiveBoostDuty = clamp(tuning.boostDuty + stratBoostDutyBonus, 0.12, 0.62);
  const effectiveCornerAim = clamp(tuning.cornerAimWeight * stratCornerMult, 0, 1);
  const effectiveFlankDist = tuning.flankDist * stratFlankMult;

  const attackDir = robot.team === 'home' ? 1 : -1; // home attacks +X, away attacks -X
  const attackGoalX = attackDir * activeDim.pitchHalfX;
  const defendGoalX = -attackDir * activeDim.pitchHalfX;
  const ballSpeed = Math.hypot(ball.vx, ball.vz);

  const rawDistToBall = Math.hypot(ball.x - robot.x, ball.z - robot.z);
  const fx = Math.cos(robot.heading);
  const fz = -Math.sin(robot.heading);

  // Detect whether the ball is currently right inside/against our front C-arm scoop!
  const toBallDotFwd =
    rawDistToBall > 0.001
      ? ((ball.x - robot.x) * fx + (ball.z - robot.z) * fz) / rawDistToBall
      : 1;
  const ballInScoop = rawDistToBall < 0.46 && toBallDotFwd > 0.42;

  // Fade lookahead down to 0 when close to the ball so close-range shooting NEVER overshoots or triggers false wrong-side retreats!
  const leadScale = rawDistToBall < 0.55 ? 0 : clamp((rawDistToBall - 0.55) / 1.4, 0, 1.0);
  const dynamicLead = clamp(tuning.leadSec * stratLeadMult * leadScale, 0, 0.28);
  const predBallX = clamp(
    ball.x + ball.vx * dynamicLead,
    -activeDim.pitchHalfX + 0.18,
    activeDim.pitchHalfX - 0.18,
  );
  const predBallZ = clamp(
    ball.z + ball.vz * dynamicLead,
    -activeDim.pitchHalfZ + 0.18,
    activeDim.pitchHalfZ - 0.18,
  );

  // 1. Dynamic Team Role Assignment (prevents 3v3 ball-chasing pileups!)
  const visibleTeammates = state.robots.filter((r) => !r.hidden && r.team === robot.team);
  const visibleOpponents = state.robots.filter((r) => !r.hidden && r.team !== robot.team);

  let myRank = 0;
  if (visibleTeammates.length > 1) {
    const scored = visibleTeammates
      .map((tm) => {
        const d = Math.hypot(ball.x - tm.x, ball.z - tm.z);
        const wrongSide = attackDir === 1 ? tm.x > ball.x + 0.18 : tm.x < ball.x - 0.18;
        const tmStrat = tm.aiStrategy ?? 'balanced';
        const stratBias =
          tmStrat === 'aggressive' ? -0.16 : tmStrat === 'sweeper' ? 0.2 : tmStrat === 'flanker' ? -0.05 : 0;
        const roleBias = (tm.role === 'striker' ? -0.12 : tm.role === 'defender' ? 0.14 : 0) + stratBias;
        return { id: tm.id, score: d + (wrongSide ? 0.48 : 0) + roleBias };
      })
      .sort((a, b) => a.score - b.score);
    myRank = Math.max(0, scored.findIndex((s) => s.id === robot.id));
  }

  const ballTowardOwnGoal = ball.vx * -attackDir > 0.48;
  const distBallToOwnGoal = Math.hypot(ball.x - defendGoalX, ball.z);
  const distBallToAttackGoal = Math.hypot(ball.x - attackGoalX, ball.z);
  const ballInOwnHalf = attackDir === 1 ? ball.x < -0.15 : ball.x > 0.15;
  const ballInDangerBox = distBallToOwnGoal < 1.75 || (ballTowardOwnGoal && ballInOwnHalf);

  // Nearest opponent to target goal -> aim into the open corner away from the defender
  let aimGoalZ = 0;
  if (effectiveCornerAim > 0 && visibleOpponents.length > 0) {
    let oppGoalie = visibleOpponents[0];
    let bestOppGoalDist = Math.hypot(oppGoalie.x - attackGoalX, oppGoalie.z);
    for (let i = 1; i < visibleOpponents.length; i++) {
      const opp = visibleOpponents[i];
      const d = Math.hypot(opp.x - attackGoalX, opp.z);
      if (d < bestOppGoalDist) {
        bestOppGoalDist = d;
        oppGoalie = opp;
      }
    }
    if (bestOppGoalDist < 2.2) {
      const openCornerZ = oppGoalie.z >= 0 ? -0.34 : 0.34;
      aimGoalZ = openCornerZ * effectiveCornerAim;
    }
  }

  const isKickoffBall = Math.abs(ball.x) < 0.25 && Math.abs(ball.z) < 0.25 && ballSpeed < 0.25;

  let targetX = predBallX;
  let targetZ = predBallZ;
  let wantBoost = false;
  let urgentDefense = false;
  let alignedForShot = false;
  let holdStation = false;

  // 2. Role-Specific Positioning & Attack/Defense Logic
  const isSweeper = visibleTeammates.length >= 3 && myRank === visibleTeammates.length - 1;
  const isMidDefender = visibleTeammates.length >= 4 && myRank === visibleTeammates.length - 2;
  const isSupport =
    visibleTeammates.length >= 2 &&
    (myRank === 1 || (visibleTeammates.length >= 5 && myRank === 2));

  if (ballInScoop && myRank === 0) {
    // DIRECT POSSESSION ATTACK: Ball is in our C-arm scoop!
    // ALWAYS drive & push it toward the OPPONENT'S GOAL — NEVER retreat to own side!
    const facingTowardOppGoal = fx * attackDir > -0.1;
    if (facingTowardOppGoal) {
      targetX = attackGoalX;
      targetZ = aimGoalZ;
      alignedForShot = true;
      wantBoost = true;
    } else {
      // Currently facing our own half with the ball in front — pivot cleanly upfield around it without pushing toward own goal!
      const turnDirZ = robot.z >= 0 ? -0.9 : 0.9;
      targetX = ball.x + attackDir * 1.4;
      targetZ = clamp(ball.z + turnDirZ, -activeDim.pitchHalfZ + 0.4, activeDim.pitchHalfZ - 0.4);
      const pivotHeading = Math.atan2(-(targetZ - robot.z), targetX - robot.x);
      const pivotErr = normalizeAngle(pivotHeading - robot.heading);
      return {
        throttle: 0.08,
        turn: clamp(pivotErr / (tuning.turnDivisor * 0.85), -1, 1),
        speedLevel: Math.max(4, tuning.speedLevel),
      };
    }
  } else if (isSweeper && !ballInDangerBox) {
    const guardBase = ballInOwnHalf ? 0.58 : 0.92;
    const guardDepth = effStrategy === 'sweeper' ? guardBase * 0.85 : guardBase;
    targetX = defendGoalX + attackDir * guardDepth;
    targetZ = clamp(predBallZ * tuning.defendTrackScale, -0.62, 0.62);
    holdStation = true;
  } else if (isMidDefender && !ballInDangerBox) {
    const midDepth = ballInOwnHalf ? 1.55 : 2.35;
    targetX = defendGoalX + attackDir * midDepth;
    targetZ = clamp(predBallZ * 0.75, -1.35, 1.35);
    holdStation = true;
  } else if (isSupport && !ballInDangerBox && rawDistToBall > 1.05) {
    const baseLaneZ =
      effStrategy === 'flanker'
        ? predBallZ >= 0
          ? -1.18
          : 1.18
        : predBallZ >= 0
          ? -0.92
          : 0.92;
    const oppLaneZ = myRank === 2 ? -baseLaneZ * 1.45 : baseLaneZ * (visibleTeammates.length >= 5 ? 1.45 : 1);
    const supportShiftX = effStrategy === 'counter' ? -0.25 : 0;
    const supportX = ballInOwnHalf
      ? clamp(predBallX + attackDir * (0.35 + supportShiftX), -activeDim.pitchHalfX + 0.85, activeDim.pitchHalfX - 0.85)
      : clamp(predBallX - attackDir * (0.42 - supportShiftX), -activeDim.pitchHalfX + 0.75, activeDim.pitchHalfX - 0.65);
    targetX = supportX;
    targetZ = oppLaneZ;
    holdStation = true;
  } else {
    // Primary Challenger / Striker: ALWAYS judge wrong-side against REAL ball.x so lookahead never tricks CPU into backing off!
    const isWrongSide =
      attackDir === 1 ? robot.x > ball.x + 0.16 : robot.x < ball.x - 0.16;

    if (isWrongSide) {
      // Flank cleanly around the ball to get goal-side (between ball and own goal), then immediately attack forward!
      let flankSign = ball.z >= 0 ? -1 : 1;
      if (Math.abs(ball.z) < 0.45) {
        flankSign =
          effStrategy === 'flanker'
            ? Math.sin(seed) >= 0
              ? 1
              : -1
            : robot.z >= ball.z
              ? 1
              : -1;
      }
      targetX = clamp(
        ball.x - attackDir * 0.52,
        -activeDim.pitchHalfX + 0.45,
        activeDim.pitchHalfX - 0.45,
      );
      targetZ = clamp(
        ball.z + flankSign * effectiveFlankDist,
        -activeDim.pitchHalfZ + 0.45,
        activeDim.pitchHalfZ - 0.45,
      );
      if (ballInDangerBox && ballTowardOwnGoal) {
        urgentDefense = true;
        wantBoost = true;
      }
    } else {
      // Goal-side of the ball: ALWAYS attack forward toward the opponent's goal!
      let aimTargetX = attackGoalX;
      let aimTargetZ = aimGoalZ;

      const inOffensiveCorner =
        tuning.smartTactics &&
        Math.abs(ball.x - attackGoalX) < 0.9 &&
        Math.abs(ball.z) > 1.1;

      if (inOffensiveCorner) {
        // Centering cross pass in front of the opponent's goal mouth instead of wedging into the corner
        aimTargetX = attackGoalX - attackDir * 0.45;
        aimTargetZ = 0;
      } else if (distBallToOwnGoal < 1.35) {
        // Immediate upfield counter-attack clear straight toward opponent's goal (never sideways into own half!)
        aimTargetX = attackGoalX;
        aimTargetZ = clamp(ball.z * 0.35, -0.45, 0.45);
        urgentDefense = true;
      }

      const gx = predBallX - aimTargetX;
      const gz = predBallZ - aimTargetZ;
      const gLen = Math.hypot(gx, gz) || 1;
      const dirX = gx / gLen; // points from target back through ball
      const dirZ = gz / gLen;

      if (isKickoffBall && myRank === 0) {
        // Seeded kickoff micro-strategy: direct power burst, angled cut-in, or subtle spin edge so every room breaks differently!
        const kickoffStyle = Math.sin(seed + state.scoreHome * 2.3 + state.scoreAway * 3.1);
        const kickoffZOffset =
          effStrategy === 'flanker'
            ? kickoffStyle * 0.24
            : effStrategy === 'aggressive'
              ? kickoffStyle * 0.16
              : kickoffStyle * 0.18;
        targetX = ball.x + attackDir * (effStrategy === 'counter' ? 0.2 : 0.35);
        targetZ = clamp(
          ball.z + kickoffZOffset,
          -activeDim.pitchHalfZ + 0.4,
          activeDim.pitchHalfZ - 0.4,
        );
        alignedForShot = true;
        wantBoost = effStrategy !== 'counter' || rawDistToBall < 0.95;
      } else if (rawDistToBall > 0.62) {
        // Approach behind the ball along the forward shot vector
        const baseOffset = effStrategy === 'aggressive' ? 0.26 : 0.3;
        const approachOffset = clamp(rawDistToBall * baseOffset, baseOffset, 0.5);
        targetX = clamp(
          predBallX + dirX * approachOffset,
          -activeDim.pitchHalfX + 0.42,
          activeDim.pitchHalfX - 0.42,
        );
        targetZ = clamp(
          predBallZ + dirZ * approachOffset,
          -activeDim.pitchHalfZ + 0.42,
          activeDim.pitchHalfZ - 0.42,
        );
        if (rawDistToBall > 1.35 && distBallToAttackGoal < 3.6) {
          wantBoost = true;
        }
      } else {
        // Close contact: drive decisively THROUGH the ball straight into the opponent's goal!
        targetX = ball.x - dirX * 0.45;
        targetZ = ball.z - dirZ * 0.45;
        alignedForShot = true;
        wantBoost = true;
      }
    }
  }

  // 3. Teammate Anti-Clumping Spacing (keeps 3v3 AI teammates cleanly spread out)
  if (visibleTeammates.length > 1 && !alignedForShot) {
    for (const tm of visibleTeammates) {
      if (tm.id === robot.id) continue;
      const sx = robot.x - tm.x;
      const sz = robot.z - tm.z;
      const sDist = Math.hypot(sx, sz);
      if (sDist > 0.01 && sDist < 0.68) {
        const push = (0.68 - sDist) * 0.55;
        targetX += (sx / sDist) * push;
        targetZ += (sz / sDist) * push;
      }
    }
  }

  // Clamp final target inside playable bounds + scaled aim jitter
  // When aligned for a shot into the goal mouth, allow targetX past the goal line so CPU finishes pushing the ball into the net!
  targetZ += Math.sin(state.elapsedTime * (1.2 + (seed % 0.65)) + seed) * tuning.aimJitter;
  if (alignedForShot && Math.abs(targetZ) < activeDim.goalHalfZ + 0.15) {
    targetX = clamp(targetX, -(activeDim.pitchHalfX + 0.45), activeDim.pitchHalfX + 0.45);
  } else {
    targetX = clamp(targetX, -activeDim.pitchHalfX + 0.32, activeDim.pitchHalfX - 0.32);
  }
  targetZ = clamp(targetZ, -activeDim.pitchHalfZ + 0.32, activeDim.pitchHalfZ - 0.32);

  const dx = targetX - robot.x;
  const dz = targetZ - robot.z;
  const distToTarget = Math.hypot(dx, dz);

  // Hold station cleanly & face the ball when stationed on support/goalie spot
  if (holdStation && distToTarget < 0.22 && rawDistToBall > 1.1) {
    const faceBallHeading = Math.atan2(-(ball.z - robot.z), ball.x - robot.x);
    const faceErr = normalizeAngle(faceBallHeading - robot.heading);
    return {
      throttle: 0,
      turn: clamp(faceErr / tuning.turnDivisor, -0.65, 0.65),
      speedLevel: tuning.speedLevel,
    };
  }

  const desiredHeading = Math.atan2(-dz, dx);
  const angleErr = normalizeAngle(desiredHeading - robot.heading);
  const absAngleErr = Math.abs(angleErr);

  // 4. Wall-Unstuck Smart Reverse: if nose-pinned near wall and target is behind us, back out smoothly (never during a goal push!)
  const nearWall =
    Math.abs(robot.x) > activeDim.pitchHalfX - 0.44 ||
    Math.abs(robot.z) > activeDim.pitchHalfZ - 0.44;
  if (!alignedForShot && nearWall && absAngleErr > 2.25 && distToTarget > 0.35) {
    return {
      throttle: -0.65,
      turn: angleErr >= 0 ? -0.75 : 0.75,
      speedLevel: Math.max(3, tuning.speedLevel),
    };
  }

  const turn = clamp(angleErr / tuning.turnDivisor, -1, 1);
  const alignment = Math.cos(clamp(angleErr, -Math.PI, Math.PI));
  let throttle =
    alignment > 0.2
      ? clamp(alignment, 0.32, tuning.maxThrottle)
      : absAngleErr > 2.4 && rawDistToBall > 0.85
        ? -0.25
        : tuning.minThrottle;

  // 5. Authoritative Tactical Turbo Boost Rhythm (gated by real boostEnergy via applyBoostGauge — no infinite bypass!)
  const curBoostEnergy = robot.boostEnergy ?? 100;
  const phaseTime = (state.elapsedTime + (seed % 9.7)) % tuning.boostCycleSec;
  const boostAvailable = phaseTime < tuning.boostCycleSec * effectiveBoostDuty;
  const urgentWindow = (urgentDefense || isKickoffBall) && difficulty !== 'easy';
  const wellAlignedForBoost = absAngleErr < 0.38 && alignment > 0.84;
  // Require real energy (> 8% to start a new burst, or > 1% to sustain an active burst)
  const hasRealEnergy = (robot.boostSpentInBurst ?? 0) > 0 ? curBoostEnergy > 1 : curBoostEnergy > 8;

  const fireBoost =
    wantBoost && wellAlignedForBoost && hasRealEnergy && (boostAvailable || urgentWindow);

  if (fireBoost) {
    throttle = 1.0;
  }

  return {
    throttle,
    turn,
    speedLevel: fireBoost ? tuning.boostSpeedLevel : tuning.speedLevel,
  };
}

const MAX_ROBOT_PUSH_SPEED = MAX_LINEAR_SPEED * 1.42;

function clampRobotSpeed(r: RobotState): void {
  if (!Number.isFinite(r.vx) || !Number.isFinite(r.vz)) {
    r.vx = 0;
    r.vz = 0;
    return;
  }
  const spd = Math.hypot(r.vx, r.vz);
  if (spd > MAX_ROBOT_PUSH_SPEED) {
    const s = MAX_ROBOT_PUSH_SPEED / spd;
    r.vx *= s;
    r.vz *= s;
  }
}

function clampBallSpeed(ball: BallState): void {
  if (!Number.isFinite(ball.x) || !Number.isFinite(ball.z)) {
    ball.x = 0;
    ball.z = 0;
  }
  if (!Number.isFinite(ball.vx) || !Number.isFinite(ball.vz)) {
    ball.vx = 0;
    ball.vz = 0;
    return;
  }
  const spd = Math.hypot(ball.vx, ball.vz);
  if (spd > BALL_MAX_SPEED) {
    const s = BALL_MAX_SPEED / spd;
    ball.vx *= s;
    ball.vz *= s;
  }
}

function resolveRobotVsRobot(
  a: RobotState,
  b: RobotState,
  wallHitIds?: Set<string>,
  frameContactPairs?: Set<string>,
  peakClash?: PeakEventSlot,
): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  const minDist = ARENA_DIM.robotRadius * 2 + 0.02;

  // Record physically linked/touching cars for live wall-pin chain detection (slight +0.05m bumper contact tolerance)
  if (frameContactPairs && dist < minDist + 0.05) {
    frameContactPairs.add(`${a.id}|${b.id}`);
  }

  if (dist < minDist) {
    const nx = dist > 0.0001 ? dx / dist : 1;
    const nz = dist > 0.0001 ? dz / dist : 0;
    const totalOverlap = minDist - dist;

    // Estimate each robot's active motor drive along the collision normal
    const aFwdX = Math.cos(a.heading);
    const aFwdZ = -Math.sin(a.heading);
    const aMotorLin = a.broken ? 0 : (((a.pwmLeft + a.pwmRight) * 0.5) / 255) * MAX_LINEAR_SPEED;
    const aMotorN = Math.max(0, aFwdX * aMotorLin * nx + aFwdZ * aMotorLin * nz);
    const aVelN = Math.max(0, a.vx * nx + a.vz * nz);
    const aBoosting = !a.broken && Math.max(Math.abs(a.pwmLeft), Math.abs(a.pwmRight)) > 255;

    const bFwdX = Math.cos(b.heading);
    const bFwdZ = -Math.sin(b.heading);
    const bMotorLin = b.broken ? 0 : (((b.pwmLeft + b.pwmRight) * 0.5) / 255) * MAX_LINEAR_SPEED;
    const bMotorN = Math.max(0, -(bFwdX * bMotorLin * nx + bFwdZ * bMotorLin * nz));
    const bVelN = Math.max(0, -(b.vx * nx + b.vz * nz));
    const bBoosting = !b.broken && Math.max(Math.abs(b.pwmLeft), Math.abs(b.pwmRight)) > 255;

    // Momentum- & thrust-weighted separation: a broken robot acts as heavy dead-weight (can be pushed slowly)
    const aPower = (a.broken ? 0.95 : 0.35) + aMotorN * (aBoosting ? 1.55 : 1.0) + aVelN * 0.45;
    const bPower = (b.broken ? 0.95 : 0.35) + bMotorN * (bBoosting ? 1.55 : 1.0) + bVelN * 0.45;
    const bShare = clamp(aPower / (aPower + bPower), 0.16, b.broken ? 0.52 : 0.86);
    const aShare = a.broken ? Math.min(0.52, 1 - bShare) : 1 - bShare;

    a.x -= nx * totalOverlap * aShare;
    a.z -= nz * totalOverlap * aShare;
    b.x += nx * totalOverlap * bShare;
    b.z += nz * totalOverlap * bShare;

    // Low-restitution weighted impulse prevents bounce jitter while transferring momentum cleanly
    const rvx = b.vx - a.vx;
    const rvz = b.vz - a.vz;
    const vn = rvx * nx + rvz * nz;
    if (vn < 0) {
      const impactSpeed = -vn;
      if (peakClash && impactSpeed > 0.65) {
        const boostBonus = aBoosting || bBoosting ? 0.22 : 0;
        recordPeakEvent(
          peakClash,
          (a.x + b.x) * 0.5,
          (a.z + b.z) * 0.5,
          clamp((impactSpeed - 0.5) / 2.8 + boostBonus, 0.15, 1),
          aBoosting ? a.slot : bBoosting ? b.slot : a.slot,
        );
      }
      const j = clamp(-(1 + 0.08) * vn, 0, 3.6);
      a.vx -= nx * j * aShare * (a.broken ? 0.42 : 1.0);
      a.vz -= nz * j * aShare * (a.broken ? 0.42 : 1.0);
      b.vx += nx * j * bShare * (b.broken ? 0.42 : 1.0);
      b.vz += nz * j * bShare * (b.broken ? 0.42 : 1.0);
    }

    // Sustained push transfer: counteracts opposing robot's linear damping when actively shoved
    const aEffPush = aMotorN * (aBoosting ? 1.25 : 1.0);
    const bEffPush = bMotorN * (bBoosting ? 1.25 : 1.0);
    if (aEffPush > bEffPush + 0.12) {
      const shoveTarget = clamp(
        (aEffPush - bEffPush) * (b.broken ? 0.36 : aBoosting ? 0.92 : 0.74),
        0,
        b.broken ? 0.85 : aBoosting ? 3.1 : 2.2,
      );
      const bCurN = b.vx * nx + b.vz * nz;
      if (bCurN < shoveTarget) {
        const dv = (shoveTarget - bCurN) * (b.broken ? 0.32 : 0.48);
        b.vx += nx * dv;
        b.vz += nz * dv;
      }
    } else if (bEffPush > aEffPush + 0.12) {
      const shoveTarget = clamp(
        (bEffPush - aEffPush) * (a.broken ? 0.36 : bBoosting ? 0.92 : 0.74),
        0,
        a.broken ? 0.85 : bBoosting ? 3.1 : 2.2,
      );
      const aCurNegN = -(a.vx * nx + a.vz * nz);
      if (aCurNegN < shoveTarget) {
        const dv = (shoveTarget - aCurNegN) * (a.broken ? 0.32 : 0.48);
        a.vx -= nx * dv;
        a.vz -= nz * dv;
      }
    }

    clampRobotSpeed(a);
    clampRobotSpeed(b);
    if (clampCircleToOvalArena(a, ARENA_DIM.robotRadius, 0.05, false).hitWall && wallHitIds) {
      wallHitIds.add(a.id);
    }
    if (resolveRobotVsGoalposts(a)) {
      clampCircleToOvalArena(a, ARENA_DIM.robotRadius, 0.05, false);
    }
    if (clampCircleToOvalArena(b, ARENA_DIM.robotRadius, 0.05, false).hitWall && wallHitIds) {
      wallHitIds.add(b.id);
    }
    if (resolveRobotVsGoalposts(b)) {
      clampCircleToOvalArena(b, ARENA_DIM.robotRadius, 0.05, false);
    }
  }
}

function resolveCircleBallCollision(
  cx: number,
  cz: number,
  radius: number,
  cvx: number,
  cvz: number,
  ball: BallState,
  restitution: number,
  pushRobotBack?: (dx: number, dz: number) => void,
): { hit: boolean; nx: number; nz: number; impactSpeed: number } {
  const dx = ball.x - cx;
  const dz = ball.z - cz;
  const dist = Math.hypot(dx, dz);
  const minDist = radius + ball.radius;

  if (dist < minDist) {
    const nx = dist > 0.0001 ? dx / dist : 1;
    const nz = dist > 0.0001 ? dz / dist : 0;
    const overlap = Math.min(minDist - dist, 0.15);

    if (pushRobotBack) {
      ball.x += nx * overlap * 0.55;
      ball.z += nz * overlap * 0.55;
      pushRobotBack(-nx * overlap * 0.45, -nz * overlap * 0.45);
    } else {
      ball.x += nx * overlap;
      ball.z += nz * overlap;
    }

    const rvx = ball.vx - cvx;
    const rvz = ball.vz - cvz;
    const vn = rvx * nx + rvz * nz;

    if (vn < 0) {
      const j = clamp(-(1 + restitution) * vn, 0, 6.5);
      ball.vx += nx * j;
      ball.vz += nz * j;
      clampBallSpeed(ball);
      return { hit: true, nx, nz, impactSpeed: -vn };
    }
    return { hit: true, nx, nz, impactSpeed: 0 };
  }
  return { hit: false, nx: 0, nz: 0, impactSpeed: 0 };
}

/**
 * Smooth continuous capsule / line-segment collider against the ball.
 * Computes exact closest point on segment (ax, az) -> (bx, bz) and exact tangential
 * rotational velocity (omega x leverArm) at that contact point so C-arm rails never snag.
 */
function resolveSegmentBallCollision(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  radius: number,
  robot: RobotState,
  ball: BallState,
  restitution: number,
): { hit: boolean; nx: number; nz: number; impactSpeed: number; contactVx: number; contactVz: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  const t =
    abLenSq > 1e-8
      ? clamp(((ball.x - ax) * abx + (ball.z - az) * abz) / abLenSq, 0, 1)
      : 0;
  const cx = ax + abx * t;
  const cz = az + abz * t;

  const ox = cx - robot.x;
  const oz = cz - robot.z;
  const contactVx = robot.vx + oz * robot.omega;
  const contactVz = robot.vz - ox * robot.omega;

  const hit = resolveCircleBallCollision(cx, cz, radius, contactVx, contactVz, ball, restitution);
  return {
    hit: hit.hit,
    nx: hit.nx,
    nz: hit.nz,
    impactSpeed: hit.impactSpeed,
    contactVx,
    contactVz,
  };
}

function resolveRobotVsBall(
  robot: RobotState,
  ball: BallState,
  dt: number,
  contacts: ContactNormal[],
  peakBallKick?: PeakEventSlot,
): void {
  const fx = Math.cos(robot.heading);
  const fz = -Math.sin(robot.heading);
  const rx = -fz;
  const rz = fx;

  const forwardSpeed = robot.vx * fx + robot.vz * fz;
  const isBoosting = Math.max(Math.abs(robot.pwmLeft), Math.abs(robot.pwmRight)) > 255;
  // Recessed inner chassis circle lets the ball nestle deeply INSIDE the C-shaped pusher arm.
  // Heavy robot does not jitter backward from ball contact.
  const bodyCx = robot.x + fx * BODY_BALL_OFFSET_X;
  const bodyCz = robot.z + fz * BODY_BALL_OFFSET_X;
  const bodyHit = resolveCircleBallCollision(
    bodyCx,
    bodyCz,
    BODY_BALL_RADIUS,
    robot.vx,
    robot.vz,
    ball,
    BALL_ROBOT_RESTITUTION,
  );
  if (bodyHit.hit) {
    contacts.push({ nx: bodyHit.nx, nz: bodyHit.nz, source: robot.id, team: robot.team });
    if (peakBallKick && bodyHit.impactSpeed > 0.48) {
      recordPeakEvent(
        peakBallKick,
        ball.x,
        ball.z,
        clamp(bodyHit.impactSpeed / 3.2 + (isBoosting ? 0.2 : 0), 0.15, 1),
        robot.slot,
      );
    }
  }

  // Smooth continuous left & right C-arm capsule rails:
  // (0.02, -0.195) -> (0.30, -0.205) and (0.02, +0.195) -> (0.30, +0.205), radius 0.038
  let armHitNx = 0;
  let armHitNz = 0;
  let armDidHit = false;

  for (let side = -1; side <= 1; side += 2) {
    const ax = robot.x + fx * SCOOP_RAIL_START_X + rx * (SCOOP_RAIL_START_Z * side);
    const az = robot.z + fz * SCOOP_RAIL_START_X + rz * (SCOOP_RAIL_START_Z * side);
    const bx = robot.x + fx * SCOOP_RAIL_END_X + rx * (SCOOP_RAIL_END_Z * side);
    const bz = robot.z + fz * SCOOP_RAIL_END_X + rz * (SCOOP_RAIL_END_Z * side);

    const hit = resolveSegmentBallCollision(
      ax,
      az,
      bx,
      bz,
      SCOOP_RAIL_RADIUS,
      robot,
      ball,
      BALL_ROBOT_RESTITUTION,
    );
    if (hit.hit) {
      if (!armDidHit) {
        armDidHit = true;
        armHitNx = hit.nx;
        armHitNz = hit.nz;
      }
      // Impart gentle spin from tangential C-scoop rail velocity + chassis yaw rate
      const tx = -hit.nz;
      const tz = hit.nx;
      const tangentialVel = (hit.contactVx - ball.vx) * tx + (hit.contactVz - ball.vz) * tz;
      const spinDelta = tangentialVel * 0.42 + robot.omega * 0.16;
      ball.spin = clamp((ball.spin ?? 0) + spinDelta, -BALL_MAX_SPIN, BALL_MAX_SPIN);

      if (peakBallKick && hit.impactSpeed > 0.45) {
        recordPeakEvent(
          peakBallKick,
          ball.x,
          ball.z,
          clamp(hit.impactSpeed / 3.0 + (isBoosting ? 0.22 : 0), 0.15, 1),
          robot.slot,
        );
      }
    }
  }
  if (armDidHit && !bodyHit.hit) {
    contacts.push({ nx: armHitNx, nz: armHitNz, source: robot.id, team: robot.team });
  }

  const relX = ball.x - robot.x;
  const relZ = ball.z - robot.z;
  const localX = relX * fx + relZ * fz;
  const localZ = relX * rx + relZ * rz;

  // Forward momentum transfer ONLY when the ball is cleanly centered INSIDE the open arm mouth
  // (never pulls from the outside/side of the arm, so the ball can never stick to the arm)
  if (localX > 0.14 && localX < 0.36 && Math.abs(localZ) < 0.13 && forwardSpeed > 0.1) {
    const ballFwd = ball.vx * fx + ball.vz * fz;
    const ballLat = ball.vx * rx + ball.vz * rz;

    // Responsive cradle on normal drive (1.05x); crisp shot kick impulse when turbo boosting (1.32x)
    const kickMultiplier = isBoosting ? 1.32 : 1.05;
    const targetFwd = Math.max(ballFwd, forwardSpeed * kickMultiplier);
    const fwdAlpha = 1 - Math.exp(-(isBoosting ? 42 : 26) * dt);
    let newFwd = ballFwd + (targetFwd - ballFwd) * fwdAlpha;
    // Prevent ball from lagging behind the back-plate during hard boost acceleration
    if (localX < 0.25 && newFwd < forwardSpeed) {
      newFwd = forwardSpeed;
    }

    // Only damp excess lateral jitter; do NOT magnet-pull the ball sideways
    const latDamp = Math.exp(-(isBoosting ? 9 : 7) * dt);
    const newLat = ballLat * latDamp;

    ball.vx = fx * newFwd + rx * newLat;
    ball.vz = fz * newFwd + rz * newLat;
    // Slight angular spin transfer when turning while cradling inside the C-scoop
    if (Math.abs(robot.omega) > 0.25) {
      ball.spin = clamp((ball.spin ?? 0) + robot.omega * 0.35 * dt * 8, -BALL_MAX_SPIN, BALL_MAX_SPIN);
    }
    if (peakBallKick && isBoosting && targetFwd - ballFwd > 0.35) {
      recordPeakEvent(peakBallKick, ball.x, ball.z, clamp(newFwd / BALL_MAX_SPEED, 0.45, 1), robot.slot);
    }
    clampBallSpeed(ball);
  }
}

function resolveWallPinch(
  ball: BallState,
  _robots: RobotState[],
  contacts: ContactNormal[],
  dt: number,
  peakWallHit?: PeakEventSlot,
): void {
  const prevPinchTime = ballWallPinchTimers.get(ball) ?? 0;
  if (contacts.length < 2) {
    if (prevPinchTime > 0) {
      ballWallPinchTimers.set(ball, Math.max(0, prevPinchTime - dt * 3));
    }
    return;
  }

  for (let i = 0; i < contacts.length; i++) {
    for (let j = i + 1; j < contacts.length; j++) {
      const a = contacts[i];
      const b = contacts[j];
      if (a.source === b.source) continue;

      const dot = a.nx * b.nx + a.nz * b.nz;
      if (dot < -0.52) {
        const px1 = -a.nz;
        const pz1 = a.nx;
        const px2 = a.nz;
        const pz2 = -a.nx;

        const isWallPinch = a.team === 'wall' || b.team === 'wall';
        // Prefer tangent direction toward arena center (or matching current tangential momentum)
        const refX = -ball.x + ball.vx * 0.35;
        const refZ = -ball.z + ball.vz * 0.35;
        const useFirst = px1 * refX + pz1 * refZ >= px2 * refX + pz2 * refZ;
        const ex = useFirst ? px1 : px2;
        const ez = useFirst ? pz1 : pz2;

        if (isWallPinch) {
          const ballSpeed = Math.hypot(ball.vx, ball.vz);
          if (ballSpeed < WALL_PINCH_POP_SPEED) {
            const nextPinchTime = prevPinchTime + dt;
            if (nextPinchTime >= WALL_PINCH_POP_SECONDS) {
              // Crisp radial pop impulse inward so play flows without waiting for 3s deadlock teleports
              ballWallPinchTimers.set(ball, 0);
              const wallContact = a.team === 'wall' ? a : b;
              const toCenterLen = Math.hypot(ball.x, ball.z) || 1;
              const cx = -ball.x / toCenterLen;
              const cz = -ball.z / toCenterLen;
              let popX = wallContact.nx * 0.55 + cx * 0.45 + ex * 0.2;
              let popZ = wallContact.nz * 0.55 + cz * 0.45 + ez * 0.2;
              const popLen = Math.hypot(popX, popZ) || 1;
              popX /= popLen;
              popZ /= popLen;

              ball.vx = popX * 2.15;
              ball.vz = popZ * 2.15;
              ball.x += popX * 0.045;
              ball.z += popZ * 0.045;
              if (peakWallHit) {
                recordPeakEvent(peakWallHit, ball.x, ball.z, 0.52);
              }
              clampCircleToOvalArena(ball, ball.radius, 0, true);
              clampBallSpeed(ball);
              return;
            }
            ballWallPinchTimers.set(ball, nextPinchTime);
          } else if (prevPinchTime > 0) {
            ballWallPinchTimers.set(ball, Math.max(0, prevPinchTime - dt * 2.5));
          }
          // Smooth tangent slide along wall instead of jarring teleport snap
          ball.vx += ex * 3.0 * dt;
          ball.vz += ez * 3.0 * dt;
        } else {
          if (prevPinchTime > 0) {
            ballWallPinchTimers.set(ball, Math.max(0, prevPinchTime - dt * 3));
          }
          // Multi-robot squeeze: smoothly eject perpendicular to the pinch so ball never tunnels into a chassis
          ball.vx += ex * 2.6 * dt;
          ball.vz += ez * 2.6 * dt;
          ball.x += ex * 0.006;
          ball.z += ez * 0.006;
        }
        clampCircleToOvalArena(ball, ball.radius, 0, true);
        clampBallSpeed(ball);
        return;
      }
    }
  }

  if (prevPinchTime > 0) {
    ballWallPinchTimers.set(ball, Math.max(0, prevPinchTime - dt * 3));
  }
}

function isBallInCornerZone(ball: BallState): boolean {
  const ix = activeDim.pitchHalfX - activeDim.cornerRadius;
  const iz = activeDim.pitchHalfZ - activeDim.cornerRadius;
  const ax = Math.abs(ball.x);
  const az = Math.abs(ball.z);
  if (ax < ix - 0.1 || az < iz - 0.1) return false;
  const dx = Math.max(0, ax - ix);
  const dz = Math.max(0, az - iz);
  const radialFromCornerCenter = Math.hypot(dx, dz);
  return radialFromCornerCenter >= activeDim.cornerRadius - 0.52;
}

/**
 * Randomly pop the ball anywhere along the vertical white center halfway line (x = 0),
 * picking a spot clear of nearby robots so it never spawns inside a car.
 */
function popBallToCenterLine(state: MatchState): void {
  const { ball, robots } = state;
  const maxZ = getArenaDimForMode(state.mode).pitchHalfZ - 0.34;
  let bestZ = 0;
  let bestMinClearance = -1;

  for (let attempt = 0; attempt < 16; attempt++) {
    const candidateZ = (Math.random() * 2 - 1) * maxZ;
    let minDist = Infinity;
    for (const r of robots) {
      if (r.hidden) continue;
      const d = Math.hypot(0 - r.x, candidateZ - r.z);
      if (d < minDist) minDist = d;
    }
    if (minDist >= 0.6) {
      bestZ = candidateZ;
      break;
    }
    if (minDist > bestMinClearance) {
      bestMinClearance = minDist;
      bestZ = candidateZ;
    }
  }

  ball.x = 0;
  ball.z = bestZ;
  ball.vx = 0;
  ball.vz = 0;
  ball.spin = 0;
  ballWallPinchTimers.set(ball, 0);
  state.dualTouchElapsed = 0;
  state.deadlockCount = null;
  state.deadlockAnchorX = 0;
  state.deadlockAnchorZ = bestZ;
  state.idleElapsed = 0;
  state.idleCountdown = null;
}

/**
 * On goal:
 * - In 1v1 modes (`1v1-cpu`, `2p-1v1`) when `randomize1v1` is true, randomly spawn the ball along
 *   the center line (x = 0, z in [-pitchHalfZ * 0.68, +pitchHalfZ * 0.68]) clear of robots.
 * - In 2v2 / 3v3 (or initial kickoff), respawn at exact center (0, 0) whenever clear;
 *   if a robot is occupying the center, place it just to the side of that robot along x = 0.
 */
function respawnBallAfterGoal(state: MatchState, randomize1v1 = false): void {
  const { ball, robots } = state;
  const dim = getArenaDimForMode(state.mode);
  const safeClearance = ARENA_DIM.robotRadius + ball.radius + 0.14;
  const maxZ = dim.pitchHalfZ - 0.32;

  const minRobotDistAt = (z: number): number => {
    let minD = Infinity;
    for (const r of robots) {
      if (r.hidden) continue;
      const d = Math.hypot(0 - r.x, z - r.z);
      if (d < minD) minD = d;
    }
    return minD;
  };

  let chosenZ = 0;
  const is1v1Mode = state.mode === '1v1-cpu' || state.mode === '2p-1v1';
  if (randomize1v1 && is1v1Mode) {
    // Sample along the full center line (x = 0) and randomly pick among the spots FARTHEST from all robots!
    const candidates: Array<{ z: number; dist: number }> = [];
    for (let i = 0; i < 24; i++) {
      const candidateZ = (Math.random() * 2 - 1) * maxZ;
      candidates.push({ z: candidateZ, dist: minRobotDistAt(candidateZ) });
    }
    candidates.sort((a, b) => b.dist - a.dist);
    const farPool = candidates.slice(0, 6);
    const picked = farPool[Math.floor(Math.random() * farPool.length)] ?? candidates[0];
    chosenZ = clamp(picked.z, -maxZ, maxZ);
  } else if (minRobotDistAt(0) < safeClearance) {
    // Robot is in the middle — try closest side offsets along the center line (x = 0)
    const offsets = [0.55, -0.55, 0.85, -0.85, 1.15, -1.15, 1.45, -1.45];
    let foundClear = false;
    let bestZ = 0;
    let bestDist = -1;

    for (const rawZ of offsets) {
      const z = clamp(rawZ, -maxZ, maxZ);
      const d = minRobotDistAt(z);
      if (d >= safeClearance) {
        chosenZ = z;
        foundClear = true;
        break;
      }
      if (d > bestDist) {
        bestDist = d;
        bestZ = z;
      }
    }
    if (!foundClear) {
      chosenZ = bestZ;
    }
  }

  ball.x = 0;
  ball.z = chosenZ;
  ball.vx = 0;
  ball.vz = 0;
  ball.spin = 0;
  ballWallPinchTimers.set(ball, 0);
  state.dualTouchElapsed = 0;
  state.deadlockCount = null;
  state.deadlockAnchorX = 0;
  state.deadlockAnchorZ = chosenZ;
  state.idleElapsed = 0;
  state.idleCountdown = null;
}

/**
 * Enforce oval arena walls, all 4 solid goalposts, anti-wall-glitch post guard,
 * and solid goal side-net & back-net walls on the ball.
 * Called BOTH before goal scoring in stepBallPhysics AND after resolveWallPinch.
 */
function enforceBallArenaAndGoalposts(
  ball: BallState,
  prevX: number,
  prevZ: number,
  wallRestitution: number,
  pressedByRobot: boolean,
  contacts: ContactNormal[] | null,
  peakWallHit?: PeakEventSlot,
  peakPostHit?: PeakEventSlot,
): void {
  const r = ball.radius;
  const preWallVx = ball.vx;
  const preWallVz = ball.vz;

  const wallRes = clampCircleToOvalArena(ball, r, wallRestitution, true);
  if (wallRes.hitWall) {
    if (contacts) {
      contacts.push({ nx: wallRes.nx, nz: wallRes.nz, source: 'wall', team: 'wall' });
    }
    if (!pressedByRobot && peakWallHit) {
      const wallImpact = -(preWallVx * wallRes.nx + preWallVz * wallRes.nz);
      if (wallImpact > 0.55) {
        recordPeakEvent(peakWallHit, ball.x, ball.z, clamp(wallImpact / 3.8, 0.15, 1));
      }
    }
  }

  const postGuardZ = activeDim.goalHalfZ - GOAL_POST_RADIUS - r * 0.65;
  const pitchSideGuardX = activeDim.pitchHalfX - r * 0.25;
  const startedOnPitch = Math.abs(prevX) <= activeDim.pitchHalfX;
  let blockedByPostGuard = false;

  for (let sx = -1; sx <= 1; sx += 2) {
    const px = sx * activeDim.pitchHalfX;
    for (let sz = -1; sz <= 1; sz += 2) {
      const pz = sz * activeDim.goalHalfZ;
      const postHit = resolveCircleBallCollision(
        px,
        pz,
        GOAL_POST_RADIUS,
        0,
        0,
        ball,
        wallRestitution,
      );
      if (postHit.hit) {
        if (contacts) {
          contacts.push({ nx: postHit.nx, nz: postHit.nz, source: 'wall', team: 'wall' });
        }
        if (peakPostHit && postHit.impactSpeed > 0.35) {
          recordPeakEvent(peakPostHit, px, pz, clamp(postHit.impactSpeed / 3.4, 0.2, 1));
        }
        // Anti-wall-glitch post guard: never allow a pitch-side post squeeze to slingshot ball into goal
        if (startedOnPitch && Math.abs(ball.z) >= postGuardZ) {
          blockedByPostGuard = true;
          if (ball.x * sx > pitchSideGuardX) {
            ball.x = sx * pitchSideGuardX;
          }
          if (ball.vx * sx > -0.2) {
            ball.vx = -sx * Math.max(Math.abs(ball.vx) * 0.45, 0.35);
          }
        }
      }
    }
  }

  // Anti-tunnel guard if a pitch-side ball pressed near the post/wall got squeezed across the goal line
  if (
    startedOnPitch &&
    Math.abs(ball.x) > pitchSideGuardX &&
    (Math.abs(ball.z) >= postGuardZ || Math.abs(prevZ) >= activeDim.goalHalfZ - GOAL_POST_RADIUS)
  ) {
    blockedByPostGuard = true;
    const signX = Math.sign(ball.x) || Math.sign(prevX) || 1;
    ball.x = signX * pitchSideGuardX;
    if (ball.vx * signX > -0.2) {
      ball.vx = -signX * Math.max(Math.abs(ball.vx) * 0.45, 0.35);
    }
  }

  // Solid goal side-net walls & back-net inside the goal tunnel (|x| > pitchHalfX - r)
  const maxGoalSideZ = Math.max(0.05, activeDim.goalHalfZ - GOAL_POST_RADIUS - r);
  if (!blockedByPostGuard && Math.abs(ball.x) > activeDim.pitchHalfX - r) {
    const insideGoalTunnel = Math.abs(ball.x) > activeDim.pitchHalfX;
    const enteredThroughMouth = insideGoalTunnel || Math.abs(prevZ) < postGuardZ;
    if (enteredThroughMouth && Math.abs(ball.z) >= maxGoalSideZ) {
      const signZ = Math.sign(ball.z) || 1;
      ball.z = signZ * maxGoalSideZ;
      if (ball.vz * signZ > 0) {
        ball.vz = -signZ * Math.abs(ball.vz) * Math.min(wallRestitution, 0.35);
      }
      if (contacts) {
        contacts.push({ nx: 0, nz: -signZ, source: 'wall', team: 'wall' });
      }
    }

    const backNetX = activeDim.pitchHalfX + activeDim.goalDepth - r;
    if (ball.x < -backNetX) {
      ball.x = -backNetX;
      ball.vx = Math.abs(ball.vx) * 0.25;
    } else if (ball.x > backNetX) {
      ball.x = backNetX;
      ball.vx = -Math.abs(ball.vx) * 0.25;
    }
  }

  // Final solid end-wall enforcement if post deflection nudged ball outside the open goal mouth
  clampCircleToOvalArena(ball, r, 0, true);
}

function stepBallPhysics(
  ball: BallState,
  dt: number,
  contacts: ContactNormal[],
  peakWallHit?: PeakEventSlot,
  peakPostHit?: PeakEventSlot,
  subPrevX?: number,
  subPrevZ?: number,
): TeamSide | null {
  const prevX = subPrevX ?? ball.x;
  const prevZ = subPrevZ ?? ball.z;

  // Subtle Magnus curve from C-scoop spin with exponential spin decay
  const spin = ball.spin ?? 0;
  if (Math.abs(spin) > 0.02) {
    const ax = -ball.vz * spin * BALL_MAGNUS_COEFF;
    const az = ball.vx * spin * BALL_MAGNUS_COEFF;
    ball.vx += ax * dt;
    ball.vz += az * dt;
    const nextSpin = spin * Math.exp(-BALL_SPIN_DECAY * dt);
    ball.spin = Math.abs(nextSpin) < 0.02 ? 0 : nextSpin;
  }

  const drag = Math.exp(-BALL_FRICTION * dt);
  ball.vx *= drag;
  ball.vz *= drag;

  const speed = Math.hypot(ball.vx, ball.vz);
  if (speed > BALL_MAX_SPEED) {
    const s = BALL_MAX_SPEED / speed;
    ball.vx *= s;
    ball.vz *= s;
  } else if (speed < 0.01) {
    ball.vx = 0;
    ball.vz = 0;
    ball.spin = 0;
  }

  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;

  const r = ball.radius;
  // When a robot is actively pressing the ball into the wall, use 0 restitution (no bounce/rattle)
  const pressedByRobot = contacts.some((c) => c.team !== 'wall');
  const wallRestitution = pressedByRobot ? 0 : BALL_WALL_RESTITUTION;

  // Resolve oval wall, all 4 solid goalposts, anti-wall-glitch guard & goal side-net BEFORE checking goal scoring!
  enforceBallArenaAndGoalposts(
    ball,
    prevX,
    prevZ,
    wallRestitution,
    pressedByRobot,
    contacts,
    peakWallHit,
    peakPostHit,
  );

  // Only award a goal if the ball cleanly crossed past the goal line inside the true clear mouth between posts
  const clearMouthZ = activeDim.goalHalfZ - GOAL_POST_RADIUS - r * 0.2;
  if (Math.abs(ball.z) < clearMouthZ) {
    if (ball.x > activeDim.pitchHalfX + r * 0.4) {
      return 'home';
    }
    if (ball.x < -(activeDim.pitchHalfX + r * 0.4)) {
      return 'away';
    }
  }

  return null;
}

export interface StepMatchPhysicsOptions {
  /** When true, any non-hidden robot slot missing from remoteInputs (including p1/p2) falls back to CPU AI */
  allowUnconnectedCpuFallback?: boolean;
  /** When true, ONLY slots explicitly enabled in cpuControlledSlots run CPU AI; other unconnected slots stay parked */
  manualCpuOnly?: boolean;
  /** Slots explicitly assigned to CPU AI (e.g. Management manual Add CPU Bot or BYE vs AI) */
  cpuControlledSlots?: Partial<Record<PlayerSlot, boolean>>;
  /** Optional per-side CPU AI difficulty overrides (home vs away can fight at different levels) */
  cpuDifficultyBySide?: { home?: CpuDifficulty; away?: CpuDifficulty };
  /** Per-slot Chase View flag: enables smooth Chase-Camera-relative steering (fixes Joystick Left/Right in Chase POV!) */
  chaseSlots?: Partial<Record<PlayerSlot, boolean>>;
  /** Per-slot 180° Flipped Overhead POV flag: rotates 360° Arcade/Joystick screen directions so Blue/Away plays Left -> Right! */
  flippedOverheadSlots?: Partial<Record<PlayerSlot, boolean>>;
}

export interface GoalNetStepResult {
  hitBackNet: boolean;
  hitSideNet: boolean;
  impactSpeed: number;
}

/**
 * Simulates realistic woven-net catch, drag, and damped pocket bounce once a scored ball
 * enters a goal pocket, keeping it cradled inside the back-net & side-net bounds without clipping.
 */
export function stepBallInGoalNet(
  ball: BallState,
  dt: number,
  dim: ArenaDimensions = activeDim,
): GoalNetStepResult {
  const r = ball.radius;
  const backNetX = dim.pitchHalfX + dim.goalDepth - r;
  const minGoalX = dim.pitchHalfX + r * 0.35;
  const maxGoalZ = Math.max(0.05, dim.goalHalfZ - GOAL_POST_RADIUS - r);

  const nearFabric =
    Math.abs(ball.x) >= backNetX - 0.08 || Math.abs(ball.z) >= maxGoalZ - 0.06;
  const netDrag = Math.exp(-(nearFabric ? 8.2 : 4.2) * dt);
  ball.vx *= netDrag;
  ball.vz *= netDrag;
  if (ball.spin) {
    ball.spin *= Math.exp(-5.0 * dt);
    if (Math.abs(ball.spin) < 0.02) ball.spin = 0;
  }

  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;

  let hitBackNet = false;
  let hitSideNet = false;
  let impactSpeed = 0;

  if (ball.x >= 0) {
    if (ball.x > backNetX) {
      impactSpeed = Math.max(impactSpeed, Math.abs(ball.vx));
      ball.x = backNetX;
      ball.vx = -Math.abs(ball.vx) * 0.24;
      ball.vz *= 0.65;
      hitBackNet = true;
    } else if (ball.x < minGoalX) {
      ball.x = minGoalX;
      if (ball.vx < 0) ball.vx = Math.abs(ball.vx) * 0.14;
    }
  } else {
    if (ball.x < -backNetX) {
      impactSpeed = Math.max(impactSpeed, Math.abs(ball.vx));
      ball.x = -backNetX;
      ball.vx = Math.abs(ball.vx) * 0.24;
      ball.vz *= 0.65;
      hitBackNet = true;
    } else if (ball.x > -minGoalX) {
      ball.x = -minGoalX;
      if (ball.vx > 0) ball.vx = -Math.abs(ball.vx) * 0.14;
    }
  }

  if (ball.z > maxGoalZ) {
    impactSpeed = Math.max(impactSpeed, Math.abs(ball.vz));
    ball.z = maxGoalZ;
    ball.vz = -Math.abs(ball.vz) * 0.24;
    ball.vx *= 0.72;
    hitSideNet = true;
  } else if (ball.z < -maxGoalZ) {
    impactSpeed = Math.max(impactSpeed, Math.abs(ball.vz));
    ball.z = -maxGoalZ;
    ball.vz = Math.abs(ball.vz) * 0.24;
    ball.vx *= 0.72;
    hitSideNet = true;
  }

  if (Math.hypot(ball.vx, ball.vz) < 0.015) {
    ball.vx = 0;
    ball.vz = 0;
  }

  return { hitBackNet, hitSideNet, impactSpeed };
}

/** Advance match physics by dt seconds using sub-stepping for all active robots */
export function stepMatchPhysics(
  state: MatchState,
  player1Input: DriveInput,
  player2Input: DriveInput | null,
  rawDt: number,
  remoteInputs?: Partial<Record<PlayerSlot, DriveInput>>,
  options?: StepMatchPhysicsOptions,
): void {
  activeDim = getArenaDimForMode(state.mode);
  if (!state.events) state.events = [];
  else state.events.length = 0;

  const dt = clamp(rawDt, 0.001, 0.05);
  const speedPwm = speedLevelToPwm(player1Input.speedLevel);
  state.telemetry.speedLevel = clamp(Math.round(player1Input.speedLevel), 0, BOOST_SPEED_LEVEL);
  state.telemetry.speedPwm = speedPwm;

  if (
    state.phase === 'MODE_SELECT' ||
    state.phase === 'PAUSED' ||
    state.phase === 'GAME_OVER'
  ) {
    // Allow a match-winning ball inside the goal pocket to finish its realistic net catch & settle cleanly
    if (
      state.phase === 'GAME_OVER' &&
      Math.abs(state.ball.x) > activeDim.pitchHalfX &&
      Math.hypot(state.ball.vx, state.ball.vz) > 0.015
    ) {
      const settleSubDt = dt / PHYSICS_SUBSTEPS;
      for (let step = 0; step < PHYSICS_SUBSTEPS; step++) {
        stepBallInGoalNet(state.ball, settleSubDt, activeDim);
      }
    }
    state.telemetry.pwmLeft = 0;
    state.telemetry.pwmRight = 0;
    state.telemetry.ballSpeed = Math.hypot(state.ball.vx, state.ball.vz);
    return;
  }

  // Helper: drain boost energy while boosting, slowly recharge while not boosting.
  // Used authoritatively by BOTH human players AND CPU bots (identical 38%/s drain & 16%/s recharge).
  // Also tracks continuous boost energy spent in this burst and emits 'boost_start' on burst edge.
  const applyBoostGauge = (
    robot: RobotState,
    input: DriveInput,
    fallbackSpeedLevel: number = DEFAULT_SPEED_LEVEL,
    wantsBoostOverride?: boolean,
  ): DriveInput => {
    const curEnergy = robot.boostEnergy ?? 100;
    const prevSpent = robot.boostSpentInBurst ?? 0;
    const wantsBoost = wantsBoostOverride ?? input.speedLevel >= BOOST_SPEED_LEVEL;
    if (wantsBoost) {
      if (curEnergy > 0.5) {
        const nextEnergy = Math.max(0, curEnergy - BOOST_DRAIN_PER_SEC * dt);
        robot.boostEnergy = nextEnergy;
        robot.boostSpentInBurst = prevSpent + (curEnergy - nextEnergy);
        if (prevSpent <= 0 && curEnergy >= 8) {
          emitPhysicsEvent(
            state,
            'boost_start',
            robot.x,
            robot.z,
            clamp(curEnergy / 100, 0.25, 1),
            robot.slot,
          );
        }
        return input;
      }
      robot.boostSpentInBurst = 0;
      return { ...input, speedLevel: fallbackSpeedLevel };
    }
    robot.boostEnergy = Math.min(100, curEnergy + BOOST_RECHARGE_PER_SEC * dt);
    robot.boostSpentInBurst = 0;
    return input;
  };

  // Pre-match positioning warmup: connected phone/keyboard players can drive their robots into formation before READY!
  if (state.phase === 'READY') {
    const hasWarmupRemotes = Boolean(remoteInputs && Object.keys(remoteInputs).length > 0);
    if (!hasWarmupRemotes) {
      state.telemetry.pwmLeft = 0;
      state.telemetry.pwmRight = 0;
      state.telemetry.ballSpeed = 0;
      return;
    }

    const warmupPwms = state.robots.map((robot) => {
      if (robot.hidden) return { pwmLeft: 0, pwmRight: 0, speedPwm: 0 };
      const remote = remoteInputs?.[robot.slot];
      if (remote) {
        return computePlayerPwm(
          robot,
          applyBoostGauge(robot, remote),
          Boolean(options?.chaseSlots?.[robot.slot]),
          Boolean(options?.flippedOverheadSlots?.[robot.slot]),
        );
      }
      robot.boostEnergy = Math.min(100, (robot.boostEnergy ?? 100) + BOOST_RECHARGE_PER_SEC * dt);
      return { pwmLeft: 0, pwmRight: 0, speedPwm: 0 };
    });

    const subDt = dt / PHYSICS_SUBSTEPS;
    for (let step = 0; step < PHYSICS_SUBSTEPS; step++) {
      for (let i = 0; i < state.robots.length; i++) {
        const r = state.robots[i];
        if (!r.hidden && remoteInputs?.[r.slot]) {
          stepRobotKinematics(r, warmupPwms[i].pwmLeft, warmupPwms[i].pwmRight, subDt);
        } else {
          r.vx = 0;
          r.vz = 0;
          r.omega = 0;
          r.pwmLeft = 0;
          r.pwmRight = 0;
        }
      }
      for (let i = 0; i < state.robots.length; i++) {
        if (state.robots[i].hidden) continue;
        for (let j = i + 1; j < state.robots.length; j++) {
          if (state.robots[j].hidden) continue;
          resolveRobotVsRobot(state.robots[i], state.robots[j]);
        }
      }
      // Strict pre-match Center Barrier along x = 0: neither team can cross into the opposing half
      // until BOTH teams are READY and the 3-2-1 countdown finishes!
      for (const r of state.robots) {
        if (r.hidden) continue;
        const barrierStopX = ARENA_DIM.robotRadius + 0.05;
        if (r.team === 'home' && r.x > -barrierStopX) {
          r.x = -barrierStopX;
          if (r.vx > 0) r.vx = -r.vx * 0.25;
        } else if (r.team === 'away' && r.x < barrierStopX) {
          r.x = barrierStopX;
          if (r.vx < 0) r.vx = -r.vx * 0.25;
        }
      }
    }

    // Keep ball parked at center during positioning warmup
    state.ball.x = 0;
    state.ball.z = 0;
    state.ball.vx = 0;
    state.ball.vz = 0;
    state.telemetry.pwmLeft = state.robots[0]?.pwmLeft ?? 0;
    state.telemetry.pwmRight = state.robots[0]?.pwmRight ?? 0;
    state.telemetry.ballSpeed = 0;
    return;
  }

  if (state.phase === 'COUNTDOWN') {
    // Strictly freeze ALL robots and the ball during 3 · 2 · 1 countdown (and keep them behind the center barrier!)
    for (const r of state.robots) {
      if (!r.hidden) {
        const barrierStopX = ARENA_DIM.robotRadius + 0.05;
        if (r.team === 'home' && r.x > -barrierStopX) r.x = -barrierStopX;
        else if (r.team === 'away' && r.x < barrierStopX) r.x = barrierStopX;
      }
      r.vx = 0;
      r.vz = 0;
      r.omega = 0;
      r.pwmLeft = 0;
      r.pwmRight = 0;
    }
    state.ball.vx = 0;
    state.ball.vz = 0;
    state.countdownTimer -= dt;
    state.telemetry.pwmLeft = 0;
    state.telemetry.pwmRight = 0;
    state.telemetry.ballSpeed = 0;
    if (state.countdownTimer <= 0) {
      state.countdownTimer = 0;
      state.startFlashTimer = START_FLASH_SECONDS;
      state.phase = 'PLAYING';
    }
    return;
  }

  if (state.startFlashTimer > 0) {
    state.startFlashTimer = Math.max(0, state.startFlashTimer - dt);
  }
  if (state.goalBannerTimer > 0 && state.phase === 'PLAYING') {
    state.goalBannerTimer = Math.max(0, state.goalBannerTimer - dt);
    if (state.goalBannerTimer === 0) {
      state.lastScorer = null;
    }
  }

  if (state.phase === 'GOAL_CELEBRATION') {
    state.goalBannerTimer -= dt;
    const celebSubDt = dt / PHYSICS_SUBSTEPS;
    for (let step = 0; step < PHYSICS_SUBSTEPS; step++) {
      stepBallInGoalNet(state.ball, celebSubDt, activeDim);
    }

    if (state.goalBannerTimer <= 0) {
      startKickoffCountdown(state);
    }
    return;
  }

  state.elapsedTime += dt;
  if (!state.overtime) {
    state.matchTimeRemaining = Math.max(0, state.matchTimeRemaining - dt);
    if (state.matchTimeRemaining <= 0) {
      state.matchTimeRemaining = 0;
      if (state.scoreHome === state.scoreAway) {
        // Sudden-Death Overtime (Golden Goal): tied at 0:00 -> next goal wins immediately!
        state.overtime = true;
      } else {
        state.deadlockCount = null;
        state.dualTouchElapsed = 0;
        state.idleCountdown = null;
        state.idleElapsed = 0;
        state.goalRespawnTimer = 0;
        state.ball.vx = 0;
        state.ball.vz = 0;
        for (const r of state.robots) {
          r.vx = 0;
          r.vz = 0;
          r.omega = 0;
          r.pwmLeft = 0;
          r.pwmRight = 0;
        }
        state.telemetry.pwmLeft = 0;
        state.telemetry.pwmRight = 0;
        state.telemetry.ballSpeed = 0;
        state.phase = 'GAME_OVER';
        return;
      }
    }
  }

  // Compute wheel PWM for each active robot once per frame
  const pwms = state.robots.map((robot, idx) => {
    if (robot.hidden) {
      return { pwmLeft: 0, pwmRight: 0, speedPwm: 0 };
    }
    const remote = remoteInputs?.[robot.slot];
    const isHumanSlot =
      Boolean(remote) ||
      (!options?.manualCpuOnly &&
        !options?.allowUnconnectedCpuFallback &&
        (robot.controller === 'player1' || (robot.controller === 'player2' && Boolean(player2Input))));

    if (robot.broken) {
      // Broken robots cannot drive or boost until repaired!
      // If CPU-controlled, simulate a smooth 4.5s pit-stop repair so CPU bots aren't stuck permanently.
      if (!isHumanSlot) {
        robot.cpuRepairTimer = (robot.cpuRepairTimer ?? 0) + dt;
        const t = robot.cpuRepairTimer;
        if (t >= 4.5) {
          repairRobot(state, robot.slot);
        } else {
          robot.repairProgress = {
            stage: t >= 2.2 ? 'battery' : 'wheels',
            wheelL: t >= 1.1,
            wheelR: t >= 2.2,
            bat1: t >= 3.3,
            bat2: false,
          };
        }
      }
      return { pwmLeft: 0, pwmRight: 0, speedPwm: 0 };
    }

    const isChase = Boolean(options?.chaseSlots?.[robot.slot]);
    const isFlipped = Boolean(options?.flippedOverheadSlots?.[robot.slot]);
    if (remote) {
      return computePlayerPwm(robot, applyBoostGauge(robot, remote), isChase, isFlipped);
    }
    if (options?.manualCpuOnly) {
      if (!options.cpuControlledSlots?.[robot.slot]) {
        robot.boostEnergy = Math.min(100, (robot.boostEnergy ?? 100) + BOOST_RECHARGE_PER_SEC * dt);
        robot.boostSpentInBurst = 0;
        return { pwmLeft: 0, pwmRight: 0, speedPwm: 0 };
      }
      const hasHumanHome = state.robots.some(
        (r) => !r.hidden && r.team === 'home' && Boolean(remoteInputs?.[r.slot]),
      );
      const effDiff = options.cpuDifficultyBySide?.[robot.team] ?? state.cpuDifficulty ?? DEFAULT_CPU_DIFFICULTY;
      const baseCpuTuning = getCpuTuning(effDiff, hasHumanHome && robot.team === 'home');
      const rawCpuIn = computeCpuInput(
        robot,
        state,
        idx,
        options.cpuDifficultyBySide?.[robot.team],
        hasHumanHome,
      );
      const cpuWantsBoost = rawCpuIn.speedLevel > baseCpuTuning.speedLevel;
      const gatedCpuIn = applyBoostGauge(robot, rawCpuIn, baseCpuTuning.speedLevel, cpuWantsBoost);
      return computeDifferentialPwm(gatedCpuIn.throttle, gatedCpuIn.turn, gatedCpuIn.speedLevel, false);
    }
    if (!options?.allowUnconnectedCpuFallback) {
      if (robot.controller === 'player1') {
        return computePlayerPwm(robot, applyBoostGauge(robot, player1Input), isChase, isFlipped);
      }
      if (robot.controller === 'player2' && player2Input) {
        return computePlayerPwm(robot, applyBoostGauge(robot, player2Input), isChase, isFlipped);
      }
    }
    const hasHumanHomeTeammate =
      state.mode === '3v3-cpu' || state.mode === '2v2-cpu' || state.mode === '5v5-cpu';
    const effDiff = options?.cpuDifficultyBySide?.[robot.team] ?? state.cpuDifficulty ?? DEFAULT_CPU_DIFFICULTY;
    const baseCpuTuning = getCpuTuning(effDiff, hasHumanHomeTeammate && robot.team === 'home');
    const rawCpuIn = computeCpuInput(
      robot,
      state,
      idx,
      options?.cpuDifficultyBySide?.[robot.team],
      hasHumanHomeTeammate,
    );
    const cpuWantsBoost = rawCpuIn.speedLevel > baseCpuTuning.speedLevel;
    const gatedCpuIn = applyBoostGauge(robot, rawCpuIn, baseCpuTuning.speedLevel, cpuWantsBoost);
    return computeDifferentialPwm(gatedCpuIn.throttle, gatedCpuIn.turn, gatedCpuIn.speedLevel, false);
  });

  const inGoalRipple = state.goalRespawnTimer > 0;
  const subDt = dt / PHYSICS_SUBSTEPS;
  let scorer: TeamSide | null = null;
  let homeTouchedBall = false;
  let awayTouchedBall = false;
  const wallHitIds = new Set<string>();
  const frameContactPairs = new Set<string>();
  const peakBallKick: PeakEventSlot = { active: false, x: 0, z: 0, intensity: 0 };
  const peakWallHit: PeakEventSlot = { active: false, x: 0, z: 0, intensity: 0 };
  const peakPostHit: PeakEventSlot = { active: false, x: 0, z: 0, intensity: 0 };
  const peakClash: PeakEventSlot = { active: false, x: 0, z: 0, intensity: 0 };

  for (let step = 0; step < PHYSICS_SUBSTEPS; step++) {
    const contacts: ContactNormal[] = [];
    const subPrevX = state.ball.x;
    const subPrevZ = state.ball.z;

    // 1. Step all active robot kinematics
    for (let i = 0; i < state.robots.length; i++) {
      const r = state.robots[i];
      if (r.hidden) {
        r.vx = 0;
        r.vz = 0;
        r.omega = 0;
        r.pwmLeft = 0;
        r.pwmRight = 0;
        continue;
      }
      if (stepRobotKinematics(r, pwms[i].pwmLeft, pwms[i].pwmRight, subDt)) {
        wallHitIds.add(r.id);
      }
    }

    // 2. Pairwise robot-vs-robot collisions (skip hidden robots)
    for (let i = 0; i < state.robots.length; i++) {
      if (state.robots[i].hidden) continue;
      for (let j = i + 1; j < state.robots.length; j++) {
        if (state.robots[j].hidden) continue;
        resolveRobotVsRobot(
          state.robots[i],
          state.robots[j],
          wallHitIds,
          frameContactPairs,
          peakClash,
        );
      }
    }

    if (inGoalRipple) {
      // Ball visibly catches, ripples, softly bounces, and settles cradled inside the woven goal net
      stepBallInGoalNet(state.ball, subDt, activeDim);
      continue;
    }

    // 3. Robot-vs-ball collisions (skip hidden robots)
    for (const robot of state.robots) {
      if (robot.hidden) continue;
      resolveRobotVsBall(robot, state.ball, subDt, contacts, peakBallKick);
    }

    // 4. Smooth net-push blending when 2+ robots touch the ball simultaneously
    const touchingBots = new Set<string>();
    for (const c of contacts) {
      if (c.team === 'home') {
        homeTouchedBall = true;
        touchingBots.add(c.source);
      } else if (c.team === 'away') {
        awayTouchedBall = true;
        touchingBots.add(c.source);
      }
    }

    if (touchingBots.size >= 2) {
      let sumVx = 0;
      let sumVz = 0;
      let count = 0;
      for (const r of state.robots) {
        if (!r.hidden && touchingBots.has(r.id)) {
          sumVx += r.vx;
          sumVz += r.vz;
          count++;
        }
      }
      if (count > 0) {
        const blend = 1 - Math.exp(-16 * subDt);
        state.ball.vx += (sumVx / count - state.ball.vx) * blend;
        state.ball.vz += (sumVz / count - state.ball.vz) * blend;
        clampBallSpeed(state.ball);
      }
    }

    scorer = stepBallPhysics(
      state.ball,
      subDt,
      contacts,
      peakWallHit,
      peakPostHit,
      subPrevX,
      subPrevZ,
    );
    if (scorer) break;

    resolveWallPinch(state.ball, state.robots, contacts, subDt, peakWallHit);
    // Post-pinch solid-wall + goalpost enforcement so wall-pinch ejection can NEVER push ball through a post
    enforceBallArenaAndGoalposts(
      state.ball,
      subPrevX,
      subPrevZ,
      0,
      true,
      null,
    );
  }

  // Flush peak per-frame collision events onto the typed physics event bus
  if (peakBallKick.active) {
    emitPhysicsEvent(state, 'ball_kick', peakBallKick.x, peakBallKick.z, peakBallKick.intensity, peakBallKick.slot);
  }
  if (peakPostHit.active) {
    emitPhysicsEvent(state, 'post_hit', peakPostHit.x, peakPostHit.z, peakPostHit.intensity);
  } else if (peakWallHit.active) {
    emitPhysicsEvent(state, 'wall_hit', peakWallHit.x, peakWallHit.z, peakWallHit.intensity);
  }
  if (peakClash.active) {
    emitPhysicsEvent(state, 'robot_clash', peakClash.x, peakClash.z, peakClash.intensity, peakClash.slot);
  }

  // Evaluate Deterministic Linked-Chain Sidewall Strain Breakdown (replaces RNG rolls!):
  // While pinned against a sidewall by N boosting opponents (>= 15% boost spent), wallStrain climbs to 100
  // (emitting 'breakdown_strain' warnings at >= 40 and triggering breakdown at >= 100); decays at 25/s when free.
  if (state.breakdownEnabled !== false) {
    for (const r of state.robots) {
      if ((r.breakdownCooldown ?? 0) > 0) {
        r.breakdownCooldown = Math.max(0, (r.breakdownCooldown ?? 0) - dt);
      }
    }

    const pinnedVictimIds = new Set<string>();

    if (frameContactPairs.size > 0) {
      const defaultRequiredAttackers =
        state.mode === '3v3-cpu'
          ? 3
          : state.mode === '2v2-cpu'
            ? 2
            : 1;
      const requiredAttackers =
        typeof state.breakdownRequiredAttackers === 'number' &&
        Number.isFinite(state.breakdownRequiredAttackers)
          ? Math.max(1, Math.min(5, Math.round(state.breakdownRequiredAttackers)))
          : defaultRequiredAttackers;
      const defaultChancePct =
        state.mode === '3v3-cpu' || state.mode === '5v5-cpu'
          ? 50
          : state.mode === '2v2-cpu'
            ? 40
            : 30;
      const effChancePct =
        typeof state.breakdownChancePct === 'number' && Number.isFinite(state.breakdownChancePct)
          ? clamp(state.breakdownChancePct, 0, 100)
          : defaultChancePct;

      if (effChancePct > 0) {
        // Build live adjacency map of robots physically touching in this frame
        const adj = new Map<string, string[]>();
        for (const pair of frameContactPairs) {
          const sep = pair.indexOf('|');
          const idA = pair.slice(0, sep);
          const idB = pair.slice(sep + 1);
          let listA = adj.get(idA);
          if (!listA) { listA = []; adj.set(idA, listA); }
          listA.push(idB);
          let listB = adj.get(idB);
          if (!listB) { listB = []; adj.set(idB, listB); }
          listB.push(idA);
        }

        const byId = new Map<string, RobotState>();
        const isBoostingById = new Set<string>();
        for (let i = 0; i < state.robots.length; i++) {
          const r = state.robots[i];
          if (r.hidden) continue;
          byId.set(r.id, r);
          const maxPwm = Math.max(Math.abs(pwms[i].pwmLeft), Math.abs(pwms[i].pwmRight));
          const isActivelyBoosting = maxPwm > 255 || (r.controller === 'cpu' && maxPwm >= 230);
          // Attacker must have spent at least 15% of their boost bar on this push (1% taps never trigger repair!)
          if (!r.broken && isActivelyBoosting && (r.boostSpentInBurst ?? 0) >= 15) {
            isBoostingById.add(r.id);
          }
        }

        // BFS each physically connected cluster of cars
        const visited = new Set<string>();
        for (const startId of adj.keys()) {
          if (visited.has(startId)) continue;
          const cluster: RobotState[] = [];
          const queue: string[] = [startId];
          visited.add(startId);
          while (queue.length > 0) {
            const cur = queue.pop()!;
            const bot = byId.get(cur);
            if (bot) cluster.push(bot);
            const nbrs = adj.get(cur);
            if (nbrs) {
              for (const nxt of nbrs) {
                if (!visited.has(nxt)) {
                  visited.add(nxt);
                  queue.push(nxt);
                }
              }
            }
          }
          if (cluster.length < 2) continue;

          // Check each attacking team ('home' and 'away') inside this connected contact chain
          for (const attackTeam of ['home', 'away'] as const) {
            let boostingAttackers = 0;
            for (const bot of cluster) {
              if (bot.team === attackTeam && isBoostingById.has(bot.id)) {
                boostingAttackers += 1;
              }
            }
            if (boostingAttackers < requiredAttackers) continue;

            // Pick ONLY the single opposing robot in this chain that is touching & CLOSEST to a SIDEWALL!
            // (Goal poles and left/right goal-side walls return Infinity and NEVER trigger breakdown.)
            let closestVictim: RobotState | null = null;
            let closestWallDist = Infinity;
            for (const bot of cluster) {
              if (bot.team === attackTeam || bot.broken) continue;
              const dWall = distanceToSidewallOnly(bot);
              if (dWall > 0.14) continue;
              if (dWall < closestWallDist) {
                closestWallDist = dWall;
                closestVictim = bot;
              }
            }

            if (closestVictim && (closestVictim.breakdownCooldown ?? 0) <= 0) {
              pinnedVictimIds.add(closestVictim.id);
              const prevStrain = closestVictim.wallStrain ?? 0;
              const extraAttackerMult = 1 + Math.max(0, boostingAttackers - requiredAttackers) * 0.25;
              const strainRate = (55 + effChancePct * 0.9) * extraAttackerMult;
              const nextStrain = clamp(prevStrain + strainRate * dt, 0, 100);
              closestVictim.wallStrain = nextStrain;

              if (nextStrain >= 100) {
                closestVictim.wallStrain = 0;
                closestVictim.breakdownCooldown = 1.6;
                triggerRobotBreakdown(closestVictim);
                emitPhysicsEvent(
                  state,
                  'breakdown',
                  closestVictim.x,
                  closestVictim.z,
                  1,
                  closestVictim.slot,
                );
              } else if (
                nextStrain >= 40 &&
                (prevStrain < 40 || Math.floor(nextStrain / 15) > Math.floor(prevStrain / 15))
              ) {
                emitPhysicsEvent(
                  state,
                  'breakdown_strain',
                  closestVictim.x,
                  closestVictim.z,
                  clamp(nextStrain / 100, 0.4, 0.95),
                  closestVictim.slot,
                );
              }
            }
          }
        }
      }
    }

    // Decay wallStrain smoothly at 25/s once the robot is free from the sidewall pin
    for (const r of state.robots) {
      if (r.broken || pinnedVictimIds.has(r.id)) continue;
      if ((r.wallStrain ?? 0) > 0) {
        r.wallStrain = Math.max(0, (r.wallStrain ?? 0) - WALL_STRAIN_DECAY_PER_SEC * dt);
      }
    }
  }

  // Advance post-goal net-ripple delay and respawn ball cleanly on center line when finished
  if (inGoalRipple) {
    state.goalRespawnTimer = Math.max(0, state.goalRespawnTimer - dt);
    if (state.goalRespawnTimer === 0) {
      respawnBallAfterGoal(state, true);
    }
    const p1Pwm = pwms[0] ?? { pwmLeft: 0, pwmRight: 0 };
    state.telemetry.pwmLeft = p1Pwm.pwmLeft;
    state.telemetry.pwmRight = p1Pwm.pwmRight;
    state.telemetry.ballSpeed = Math.hypot(state.ball.vx, state.ball.vz);
    return;
  }

  // 1-2-3 Deadlock countdown -> random pop onto center halfway line (x = 0):
  // - Between cars: counts 1-2-3 ONLY if ball is stalled (if still moving, keep ball there!)
  // - In corner: counts 1-2-3 even with small wiggle/little movement, then pops to center line
  if (!scorer) {
    const battleRange = ARENA_DIM.robotRadius + state.ball.radius + 0.16;
    let homeNear = false;
    let awayNear = false;
    let nearCount = 0;
    for (const r of state.robots) {
      if (r.hidden) continue;
      if (Math.hypot(state.ball.x - r.x, state.ball.z - r.z) <= battleRange) {
        nearCount += 1;
        if (r.team === 'home') homeNear = true;
        else awayNear = true;
      }
    }
    const betweenCars =
      (homeTouchedBall && awayTouchedBall) || (homeNear && awayNear) || nearCount >= 2;
    const inCorner = isBallInCornerZone(state.ball);
    const ballSpeed = Math.hypot(state.ball.vx, state.ball.vz);

    if (betweenCars || inCorner) {
      if (state.dualTouchElapsed === 0) {
        state.deadlockAnchorX = state.ball.x;
        state.deadlockAnchorZ = state.ball.z;
      }
      const disp = Math.hypot(
        state.ball.x - state.deadlockAnchorX,
        state.ball.z - state.deadlockAnchorZ,
      );

      const isStalled = inCorner
        ? ballSpeed < CORNER_STUCK_MAX_SPEED && disp < CORNER_STUCK_MAX_DISP
        : ballSpeed < BETWEEN_CARS_MAX_SPEED && disp < BETWEEN_CARS_MAX_DISP;

      if (isStalled) {
        state.dualTouchElapsed += dt;
        if (state.dualTouchElapsed >= DUAL_TOUCH_BOUNCE_SECONDS) {
          popBallToCenterLine(state);
        } else {
          const stepNum = Math.floor(state.dualTouchElapsed) + 1;
          state.deadlockCount = stepNum >= 3 ? 3 : stepNum === 2 ? 2 : 1;
        }
      } else {
        // Ball is still actively moving — keep it there and reset deadlock anchor
        state.dualTouchElapsed = 0;
        state.deadlockCount = null;
        state.deadlockAnchorX = state.ball.x;
        state.deadlockAnchorZ = state.ball.z;
      }
    } else {
      state.dualTouchElapsed = 0;
      state.deadlockCount = null;
    }
  } else {
    state.dualTouchElapsed = 0;
    state.deadlockCount = null;
  }

  if (scorer && state.goalRespawnTimer <= 0) {
    if (scorer === 'home') {
      state.scoreHome += 1;
    } else {
      state.scoreAway += 1;
    }
    state.lastScorer = scorer;
    state.goalBannerTimer = GOAL_CELEBRATION_SECONDS;
    state.deadlockCount = null;
    state.dualTouchElapsed = 0;
    state.idleCountdown = null;
    state.idleElapsed = 0;

    const reachedTarget =
      state.targetScore !== null &&
      (state.scoreHome >= state.targetScore || state.scoreAway >= state.targetScore);

    // Immediate woven-net entry drag so shots cushion cleanly into the goal pocket
    const goalDir = scorer === 'home' ? 1 : -1;
    state.ball.vx *= 0.65;
    state.ball.vz *= 0.78;
    if (state.ball.vx * goalDir < 0.45) {
      state.ball.vx = goalDir * 0.45;
    }
    // Clamp cleanly inside net mouth bounds on scoring frame
    const entryMaxZ = Math.max(0.05, activeDim.goalHalfZ - GOAL_POST_RADIUS - state.ball.radius);
    state.ball.z = clamp(state.ball.z, -entryMaxZ, entryMaxZ);

    if (reachedTarget || state.overtime) {
      state.goalRespawnTimer = 0;
      for (const r of state.robots) {
        r.vx = 0;
        r.vz = 0;
        r.omega = 0;
        r.pwmLeft = 0;
        r.pwmRight = 0;
      }
      state.telemetry.pwmLeft = 0;
      state.telemetry.pwmRight = 0;
      state.telemetry.ballSpeed = Math.hypot(state.ball.vx, state.ball.vz);
      state.phase = 'GAME_OVER';
    } else {
      // Crisp net-catch & ripple delay so players/spectators see the ball hit & settle in the net before center respawn
      state.goalRespawnTimer = GOAL_RESPAWN_DELAY_SECONDS;
    }
  } else if (!scorer) {
    const ballSpeed = Math.hypot(state.ball.vx, state.ball.vz);
    const distFromCenter = Math.hypot(state.ball.x, state.ball.z);
    if (ballSpeed < IDLE_SPEED_EPSILON && distFromCenter > IDLE_CENTER_EPSILON) {
      state.idleElapsed += dt;
      if (state.idleElapsed >= IDLE_TRIGGER_DELAY) {
        const remaining = IDLE_COUNTDOWN_SECONDS - (state.idleElapsed - IDLE_TRIGGER_DELAY);
        if (remaining <= 0) {
          // Safe respawn along center line so ball never spawns inside a parked robot
          respawnBallAfterGoal(state);
        } else {
          state.idleCountdown = remaining;
        }
      }
    } else {
      state.idleElapsed = 0;
      state.idleCountdown = null;
    }
  }

  const p1Pwm = pwms[0] ?? { pwmLeft: 0, pwmRight: 0 };
  state.telemetry.pwmLeft = p1Pwm.pwmLeft;
  state.telemetry.pwmRight = p1Pwm.pwmRight;
  state.telemetry.ballSpeed = Math.hypot(state.ball.vx, state.ball.vz);
}
