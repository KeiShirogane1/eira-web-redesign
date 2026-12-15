import type {
  ArenaDimensions,
  BallState,
  CpuDifficulty,
  DriveInput,
  GameMode,
  MatchState,
  PlayerSlot,
  RobotColor,
  RobotController,
  RobotRole,
  RobotState,
  TeamSide,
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

/** Speed level (0-9) -> Arduino PWM (0-255), plus level 10 = Turbo Boost (340 PWM) */
export const SPEED_PWM_TABLE = [0, 75, 98, 120, 142, 163, 186, 209, 232, 255, 340] as const;
export const DEFAULT_SPEED_LEVEL = 6;
export const BOOST_SPEED_LEVEL = 10;
export const MATCH_DURATION_SECONDS = 180; // 3-minute match timer
export const DEFAULT_TARGET_SCORE: number | null = 5; // default: first to 5 points wins
export const DEFAULT_CPU_DIFFICULTY: CpuDifficulty = 'medium';

const PHYSICS_SUBSTEPS = 4;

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
const GOAL_RESPAWN_DELAY_SECONDS = 0.55; // snappy net-ripple delay before center-line respawn
const COUNTDOWN_SECONDS = 3.0; // 3, 2, 1 before kickoff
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

// Front C-shaped scoop geometry in robot local space (+X = forward)
// Body ball collider is recessed slightly backward so the ball cradles INSIDE the U-arm.
// Mid-arm circles close the side gap between body and prong tips so the ball can never wedge on the outside of the arm.
const BODY_BALL_OFFSET_X = -0.08;
const BODY_BALL_RADIUS = 0.165;
const SCOOP_MID_X = 0.15;
const SCOOP_MID_Z = 0.20;
const SCOOP_MID_RADIUS = 0.045;
const SCOOP_PRONG_X = 0.30;
const SCOOP_PRONG_Z = 0.205;
const SCOOP_PRONG_RADIUS = 0.036;

interface ContactNormal {
  nx: number;
  nz: number;
  source: string;
  team: TeamSide | 'wall';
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
  };
}

function createRobotsForMode(mode: GameMode): RobotState[] {
  if (mode === '2p-1v1') {
    // 1v1 2-Player: Orange body + Orange arm vs Blue body + Blue arm
    return [
      createRobot('p1', 'p1', 'home', 'orange', 'orange', 'player1', 'striker', -1.65, 0, 0),
      createRobot('p2', 'p2', 'away', 'blue', 'blue', 'player2', 'striker', 1.65, 0, Math.PI),
    ];
  }

  if (mode === '3v3-cpu') {
    // 3v3 Arena:
    // Home (Blue Body Team): Orange arm, Red arm, Blue arm
    // Away (Orange Body Team): Orange arm, Red arm, Blue arm
    return [
      createRobot('blue-orange-arm', 'p1', 'home', 'blue', 'orange', 'player1', 'striker', -1.05, 0, 0),
      createRobot('blue-red-arm', 'p2', 'home', 'blue', 'red', 'cpu', 'wing', -1.7, -0.95, 0),
      createRobot('blue-blue-arm', 'p3', 'home', 'blue', 'blue', 'cpu', 'defender', -2.25, 0.55, 0),
      createRobot('orange-orange-arm', 'p4', 'away', 'orange', 'orange', 'cpu', 'striker', 1.05, 0, Math.PI),
      createRobot('orange-red-arm', 'p5', 'away', 'orange', 'red', 'cpu', 'wing', 1.7, 0.95, Math.PI),
      createRobot('orange-blue-arm', 'p6', 'away', 'orange', 'blue', 'cpu', 'defender', 2.25, -0.55, Math.PI),
    ];
  }

  // Default: 1v1 vs CPU (Orange body + Orange arm vs Blue body + Blue arm)
  return [
    createRobot('p1', 'p1', 'home', 'orange', 'orange', 'player1', 'striker', -1.65, 0, 0),
    createRobot('cpu-1', 'p2', 'away', 'blue', 'blue', 'cpu', 'striker', 1.65, 0, Math.PI),
  ];
}

function createBall(): BallState {
  return {
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    radius: ARENA_DIM.ballRadius,
  };
}

export function createInitialMatchState(
  mode: GameMode = '1v1-cpu',
  speedLevel = DEFAULT_SPEED_LEVEL,
): MatchState {
  const speedPwm = speedLevelToPwm(speedLevel);
  return {
    mode,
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
    matchTimeRemaining: MATCH_DURATION_SECONDS,
    overtime: false,
    goalRespawnTimer: 0,
    targetScore: DEFAULT_TARGET_SCORE,
    cpuDifficulty: DEFAULT_CPU_DIFFICULTY,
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
  state.matchTimeRemaining = MATCH_DURATION_SECONDS;
  for (const r of state.robots) {
    r.vx = 0;
    r.vz = 0;
    r.omega = 0;
    r.pwmLeft = 0;
    r.pwmRight = 0;
  }
  respawnBallAfterGoal(state);
  state.countdownTimer = COUNTDOWN_SECONDS;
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
  state.matchTimeRemaining = MATCH_DURATION_SECONDS;
  state.robots = createRobotsForMode(mode);
  state.ball.x = 0;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vz = 0;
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
  }

  state.ball.x = 0;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vz = 0;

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
  state.goalRespawnTimer = 0;
  state.matchTimeRemaining = MATCH_DURATION_SECONDS;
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
  const { pitchHalfX, pitchHalfZ, cornerRadius, goalHalfZ } = ARENA_DIM;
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

  const inGoalMouthZ = allowGoalMouth && Math.abs(body.z) < goalHalfZ - radius * 0.35;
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
): { pwmLeft: number; pwmRight: number; speedPwm: number } {
  const speedPwm = speedLevelToPwm(input.speedLevel);
  if (speedPwm === 0) {
    return { pwmLeft: 0, pwmRight: 0, speedPwm: 0 };
  }

  if (input.controlMode === 'arcade') {
    const dirX = -input.turn; // +1 right (+X), -1 left (-X)
    const dirUp = input.throttle; // +1 up (-Z), -1 down (+Z)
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

function stepRobotKinematics(
  robot: RobotState,
  pwmLeft: number,
  pwmRight: number,
  dt: number,
): void {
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

  clampCircleToOvalArena(robot, ARENA_DIM.robotRadius, 0.05, false);
}

interface CpuTuning {
  speedLevel: number;
  boostSpeedLevel: number;
  maxThrottle: number;
  minThrottle: number;
  turnDivisor: number;
  aimJitter: number;
  leadSec: number;
  flankDist: number;
  wingEngageDist: number;
  defendTrackScale: number;
}

function getCpuTuning(difficulty: CpuDifficulty, isHomeTeammate: boolean): CpuTuning {
  if (difficulty === 'easy') {
    return {
      speedLevel: 2,
      boostSpeedLevel: 2,
      maxThrottle: 0.68,
      minThrottle: 0.1,
      turnDivisor: 1.48,
      aimJitter: 0.3,
      leadSec: 0,
      flankDist: 0.78,
      wingEngageDist: 1.15,
      defendTrackScale: 0.45,
    };
  }
  if (difficulty === 'hard') {
    // In 3v3 Solo Hard, keep your Home CPU teammates solid (Lv 5) while Away opponents play full Championship pace (Lv 7-8)
    if (isHomeTeammate) {
      return {
        speedLevel: 5,
        boostSpeedLevel: 6,
        maxThrottle: 0.9,
        minThrottle: 0.14,
        turnDivisor: 1.05,
        aimJitter: 0.1,
        leadSec: 0.2,
        flankDist: 0.62,
        wingEngageDist: 1.4,
        defendTrackScale: 0.62,
      };
    }
    return {
      speedLevel: 7,
      boostSpeedLevel: 8,
      maxThrottle: 0.98,
      minThrottle: 0.18,
      turnDivisor: 0.84,
      aimJitter: 0.04,
      leadSec: 0.32,
      flankDist: 0.56,
      wingEngageDist: 1.65,
      defendTrackScale: 0.76,
    };
  }
  return {
    speedLevel: 4,
    boostSpeedLevel: 4,
    maxThrottle: 0.86,
    minThrottle: 0.12,
    turnDivisor: 1.15,
    aimJitter: 0.13,
    leadSec: 0.16,
    flankDist: 0.65,
    wingEngageDist: 1.35,
    defendTrackScale: 0.58,
  };
}

/**
 * Role-based CPU AI supporting Easy, Medium, and Hard difficulties for both Home teammates and Away opponents.
 */
function computeCpuInput(robot: RobotState, state: MatchState, index: number): DriveInput {
  const ball = state.ball;
  const difficulty: CpuDifficulty = state.cpuDifficulty ?? DEFAULT_CPU_DIFFICULTY;
  const tuning = getCpuTuning(difficulty, robot.team === 'home' && state.mode === '3v3-cpu');

  const attackDir = robot.team === 'home' ? 1 : -1; // home attacks +X, away attacks -X
  const attackGoalX = attackDir * ARENA_DIM.pitchHalfX;
  const defendGoalX = -attackDir * ARENA_DIM.pitchHalfX;

  // Predict ball position slightly ahead on Medium / Hard so AI intercepts moving shots cleanly
  const predBallX = clamp(
    ball.x + ball.vx * tuning.leadSec,
    -ARENA_DIM.pitchHalfX + 0.2,
    ARENA_DIM.pitchHalfX - 0.2,
  );
  const predBallZ = clamp(
    ball.z + ball.vz * tuning.leadSec,
    -ARENA_DIM.pitchHalfZ + 0.2,
    ARENA_DIM.pitchHalfZ - 0.2,
  );

  let targetX = predBallX;
  let targetZ = predBallZ;

  const ballInDefHalf = attackDir === 1 ? predBallX < -0.45 : predBallX > 0.45;
  const distToBall = Math.hypot(ball.x - robot.x, ball.z - robot.z);
  let alignedForShot = false;

  if (robot.role === 'defender' && !ballInDefHalf) {
    // Guard goal crease and track ball Z smoothly
    targetX = defendGoalX + attackDir * 0.85;
    targetZ = clamp(predBallZ * tuning.defendTrackScale, -0.82, 0.82);
  } else if (robot.role === 'wing' && distToBall > tuning.wingEngageDist) {
    // Hold wide support lane until ball comes near
    const laneZ = robot.homeZ >= 0 ? 0.9 : -0.9;
    targetX = clamp(
      predBallX - attackDir * 0.45,
      -ARENA_DIM.pitchHalfX + 0.6,
      ARENA_DIM.pitchHalfX - 0.6,
    );
    targetZ = laneZ;
  } else {
    // Striker or active challenger: align behind ball toward target goal
    const gx = predBallX - attackGoalX;
    const gz = predBallZ;
    const gLen = Math.hypot(gx, gz) || 1;
    const dirX = gx / gLen;
    const dirZ = gz / gLen;

    const isWrongSide =
      attackDir === 1 ? robot.x > predBallX + 0.14 : robot.x < predBallX - 0.14;

    if (isWrongSide) {
      const flankZ = predBallZ >= 0 ? -tuning.flankDist : tuning.flankDist;
      targetX = clamp(
        predBallX - attackDir * 0.55,
        -ARENA_DIM.pitchHalfX + 0.5,
        ARENA_DIM.pitchHalfX - 0.5,
      );
      targetZ = clamp(
        predBallZ + flankZ,
        -ARENA_DIM.pitchHalfZ + 0.5,
        ARENA_DIM.pitchHalfZ - 0.5,
      );
    } else if (distToBall > 0.6) {
      targetX = clamp(
        predBallX + dirX * 0.48,
        -ARENA_DIM.pitchHalfX + 0.48,
        ARENA_DIM.pitchHalfX - 0.48,
      );
      targetZ = clamp(
        predBallZ + dirZ * 0.48,
        -ARENA_DIM.pitchHalfZ + 0.48,
        ARENA_DIM.pitchHalfZ - 0.48,
      );
    } else {
      targetX = predBallX - dirX * 0.18;
      targetZ = predBallZ - dirZ * 0.18;
      alignedForShot = true;
    }
  }

  // Per-bot phase-shifted aim variance scaled by difficulty
  targetZ += Math.sin(state.elapsedTime * 1.45 + index * 1.7) * tuning.aimJitter;

  const dx = targetX - robot.x;
  const dz = targetZ - robot.z;
  const distToTarget = Math.hypot(dx, dz);

  // Stop gently when already stationed at defensive/wing spot
  if (robot.role !== 'striker' && distToTarget < 0.18 && distToBall > 1.2) {
    const faceBallHeading = Math.atan2(-(ball.z - robot.z), ball.x - robot.x);
    const faceErr = normalizeAngle(faceBallHeading - robot.heading);
    return {
      throttle: 0,
      turn: clamp(faceErr / tuning.turnDivisor, -0.6, 0.6),
      speedLevel: tuning.speedLevel,
    };
  }

  const desiredHeading = Math.atan2(-dz, dx);
  const angleErr = normalizeAngle(desiredHeading - robot.heading);

  const turn = clamp(angleErr / tuning.turnDivisor, -1, 1);
  const alignment = Math.cos(clamp(angleErr, -Math.PI, Math.PI));
  const throttle =
    alignment > 0.25 ? clamp(alignment, 0.3, tuning.maxThrottle) : tuning.minThrottle;
  const useBurst = alignedForShot && alignment > 0.85 && Math.abs(angleErr) < 0.4;

  return {
    throttle,
    turn,
    speedLevel: useBurst ? tuning.boostSpeedLevel : tuning.speedLevel,
  };
}

function resolveRobotVsRobot(a: RobotState, b: RobotState): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  const minDist = ARENA_DIM.robotRadius * 2 + 0.02;

  if (dist > 0.0001 && dist < minDist) {
    const nx = dx / dist;
    const nz = dz / dist;
    const overlap = (minDist - dist) * 0.5;

    a.x -= nx * overlap;
    a.z -= nz * overlap;
    b.x += nx * overlap;
    b.z += nz * overlap;

    const rvx = b.vx - a.vx;
    const rvz = b.vz - a.vz;
    const vn = rvx * nx + rvz * nz;
    if (vn < 0) {
      const impulse = -vn * 0.6;
      a.vx -= nx * impulse;
      a.vz -= nz * impulse;
      b.vx += nx * impulse;
      b.vz += nz * impulse;
    }

    clampCircleToOvalArena(a, ARENA_DIM.robotRadius, 0.05, false);
    clampCircleToOvalArena(b, ARENA_DIM.robotRadius, 0.05, false);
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
): { hit: boolean; nx: number; nz: number } {
  const dx = ball.x - cx;
  const dz = ball.z - cz;
  const dist = Math.hypot(dx, dz);
  const minDist = radius + ball.radius;

  if (dist < minDist) {
    const nx = dist > 0.0001 ? dx / dist : 1;
    const nz = dist > 0.0001 ? dz / dist : 0;
    const overlap = minDist - dist;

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
      const j = clamp(-(1 + restitution) * vn, 0, 2.2);
      ball.vx += nx * j;
      ball.vz += nz * j;
    }
    return { hit: true, nx, nz };
  }
  return { hit: false, nx: 0, nz: 0 };
}

function resolveRobotVsBall(
  robot: RobotState,
  ball: BallState,
  dt: number,
  contacts: ContactNormal[],
): void {
  const fx = Math.cos(robot.heading);
  const fz = -Math.sin(robot.heading);
  const rx = -fz;
  const rz = fx;

  const forwardSpeed = robot.vx * fx + robot.vz * fz;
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
  }

  // Continuous left & right arm walls (mid-arm + prong tips) prevent outside side-notches
  const armCircles: ReadonlyArray<[number, number, number]> = [
    [robot.x + fx * SCOOP_MID_X - rx * SCOOP_MID_Z, robot.z + fz * SCOOP_MID_X - rz * SCOOP_MID_Z, SCOOP_MID_RADIUS],
    [robot.x + fx * SCOOP_MID_X + rx * SCOOP_MID_Z, robot.z + fz * SCOOP_MID_X + rz * SCOOP_MID_Z, SCOOP_MID_RADIUS],
    [robot.x + fx * SCOOP_PRONG_X - rx * SCOOP_PRONG_Z, robot.z + fz * SCOOP_PRONG_X - rz * SCOOP_PRONG_Z, SCOOP_PRONG_RADIUS],
    [robot.x + fx * SCOOP_PRONG_X + rx * SCOOP_PRONG_Z, robot.z + fz * SCOOP_PRONG_X + rz * SCOOP_PRONG_Z, SCOOP_PRONG_RADIUS],
  ];

  let armHitNormal: { nx: number; nz: number } | null = null;
  for (const [ax, az, ar] of armCircles) {
    // Include tangential rotational velocity (omega x leverArm) so turning hooks/flicks the ball cleanly
    const ox = ax - robot.x;
    const oz = az - robot.z;
    const armVx = robot.vx + oz * robot.omega;
    const armVz = robot.vz - ox * robot.omega;
    const hit = resolveCircleBallCollision(ax, az, ar, armVx, armVz, ball, 0.02);
    if (hit.hit && !armHitNormal) {
      armHitNormal = { nx: hit.nx, nz: hit.nz };
    }
  }
  if (armHitNormal && !bodyHit.hit) {
    contacts.push({ nx: armHitNormal.nx, nz: armHitNormal.nz, source: robot.id, team: robot.team });
  }

  const relX = ball.x - robot.x;
  const relZ = ball.z - robot.z;
  const localX = relX * fx + relZ * fz;
  const localZ = relX * rx + relZ * rz;

  // Forward momentum transfer ONLY when the ball is cleanly centered INSIDE the open arm mouth
  // (never pulls from the outside/side of the arm, so the ball can never stick to the arm)
  if (localX > 0.16 && localX < 0.34 && Math.abs(localZ) < 0.11 && forwardSpeed > 0.1) {
    const ballFwd = ball.vx * fx + ball.vz * fz;
    const ballLat = ball.vx * rx + ball.vz * rz;

    const isBoosting = Math.max(Math.abs(robot.pwmLeft), Math.abs(robot.pwmRight)) > 255;
    // Gentle cradle on normal drive (1.04x); crisp shot kick impulse when turbo boosting (1.30x)
    const kickMultiplier = isBoosting ? 1.3 : 1.04;
    const targetFwd = Math.max(ballFwd, forwardSpeed * kickMultiplier);
    const fwdAlpha = 1 - Math.exp(-(isBoosting ? 22 : 14) * dt);
    const newFwd = ballFwd + (targetFwd - ballFwd) * fwdAlpha;

    // Only damp excess lateral jitter; do NOT magnet-pull the ball sideways
    const latDamp = Math.exp(-(isBoosting ? 8 : 6.5) * dt);
    const newLat = ballLat * latDamp;

    ball.vx = fx * newFwd + rx * newLat;
    ball.vz = fz * newFwd + rz * newLat;
  }
}

function resolveWallPinch(
  ball: BallState,
  _robots: RobotState[],
  contacts: ContactNormal[],
  dt: number,
): void {
  if (contacts.length < 2) return;

  for (let i = 0; i < contacts.length; i++) {
    for (let j = i + 1; j < contacts.length; j++) {
      const a = contacts[i];
      const b = contacts[j];
      if (a.source === b.source) continue;

      const isWallPinch = a.team === 'wall' || b.team === 'wall';
      if (!isWallPinch) continue;

      const dot = a.nx * b.nx + a.nz * b.nz;
      if (dot < -0.5) {
        const px1 = -a.nz;
        const pz1 = a.nx;
        const px2 = a.nz;
        const pz2 = -a.nx;

        const toCenterX = -ball.x;
        const toCenterZ = -ball.z;
        const useFirst = px1 * toCenterX + pz1 * toCenterZ >= px2 * toCenterX + pz2 * toCenterZ;
        const ex = useFirst ? px1 : px2;
        const ez = useFirst ? pz1 : pz2;

        // Smooth tangent slide instead of jarring teleport snap
        ball.vx += ex * 3.2 * dt;
        ball.vz += ez * 3.2 * dt;
        return;
      }
    }
  }
}

function isBallInCornerZone(ball: BallState): boolean {
  const ix = ARENA_DIM.pitchHalfX - ARENA_DIM.cornerRadius;
  const iz = ARENA_DIM.pitchHalfZ - ARENA_DIM.cornerRadius;
  const ax = Math.abs(ball.x);
  const az = Math.abs(ball.z);
  if (ax < ix - 0.1 || az < iz - 0.1) return false;
  const dx = Math.max(0, ax - ix);
  const dz = Math.max(0, az - iz);
  const radialFromCornerCenter = Math.hypot(dx, dz);
  return radialFromCornerCenter >= ARENA_DIM.cornerRadius - 0.52;
}

/**
 * Randomly pop the ball anywhere along the vertical white center halfway line (x = 0),
 * picking a spot clear of nearby robots so it never spawns inside a car.
 */
function popBallToCenterLine(state: MatchState): void {
  const { ball, robots } = state;
  const maxZ = ARENA_DIM.pitchHalfZ - 0.34;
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
  state.dualTouchElapsed = 0;
  state.deadlockCount = null;
  state.deadlockAnchorX = 0;
  state.deadlockAnchorZ = bestZ;
  state.idleElapsed = 0;
  state.idleCountdown = null;
}

/**
 * On goal: respawn the ball right at the exact center (0, 0) whenever clear;
 * if a robot is occupying the center, place it just to the side of that robot along x = 0.
 */
function respawnBallAfterGoal(state: MatchState): void {
  const { ball, robots } = state;
  const safeClearance = ARENA_DIM.robotRadius + ball.radius + 0.14;
  const maxZ = ARENA_DIM.pitchHalfZ - 0.32;

  const minRobotDistAt = (z: number): number => {
    let minD = Infinity;
    for (const r of robots) {
      if (r.hidden) continue;
      const d = Math.hypot(0 - r.x, z - r.z);
      if (d < minD) minD = d;
    }
    return minD;
  };

  // 1. Prefer exact center (0, 0) if clear
  let chosenZ = 0;
  if (minRobotDistAt(0) < safeClearance) {
    // 2. Robot is in the middle — try closest side offsets along the center line (x = 0)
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
  state.dualTouchElapsed = 0;
  state.deadlockCount = null;
  state.deadlockAnchorX = 0;
  state.deadlockAnchorZ = chosenZ;
  state.idleElapsed = 0;
  state.idleCountdown = null;
}

function stepBallPhysics(
  ball: BallState,
  dt: number,
  contacts: ContactNormal[],
): TeamSide | null {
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
  }

  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;

  const r = ball.radius;
  // When a robot is actively pressing the ball into the wall, use 0 restitution (no bounce/rattle)
  const pressedByRobot = contacts.some((c) => c.team !== 'wall');
  const wallRestitution = pressedByRobot ? 0 : BALL_WALL_RESTITUTION;
  const wallRes = clampCircleToOvalArena(ball, r, wallRestitution, true);
  if (wallRes.hitWall) {
    contacts.push({ nx: wallRes.nx, nz: wallRes.nz, source: 'wall', team: 'wall' });
  }

  const inGoalMouthZ = Math.abs(ball.z) < ARENA_DIM.goalHalfZ - r * 0.35;
  if (inGoalMouthZ) {
    const backNetX = ARENA_DIM.pitchHalfX + ARENA_DIM.goalDepth - r;
    if (ball.x < -backNetX) {
      ball.x = -backNetX;
      ball.vx = Math.abs(ball.vx) * 0.25;
    } else if (ball.x > backNetX) {
      ball.x = backNetX;
      ball.vx = -Math.abs(ball.vx) * 0.25;
    }

    if (ball.x > ARENA_DIM.pitchHalfX + r * 0.4) {
      return 'home';
    }
    if (ball.x < -(ARENA_DIM.pitchHalfX + r * 0.4)) {
      return 'away';
    }
  }

  const posts: ReadonlyArray<[number, number]> = [
    [-ARENA_DIM.pitchHalfX, -ARENA_DIM.goalHalfZ],
    [-ARENA_DIM.pitchHalfX, ARENA_DIM.goalHalfZ],
    [ARENA_DIM.pitchHalfX, -ARENA_DIM.goalHalfZ],
    [ARENA_DIM.pitchHalfX, ARENA_DIM.goalHalfZ],
  ];
  for (const [px, pz] of posts) {
    const postHit = resolveCircleBallCollision(px, pz, 0.045, 0, 0, ball, wallRestitution);
    if (postHit.hit) {
      contacts.push({ nx: postHit.nx, nz: postHit.nz, source: 'wall', team: 'wall' });
    }
  }

  return null;
}

export interface StepMatchPhysicsOptions {
  /** When true, any non-hidden robot slot missing from remoteInputs (including p1/p2) falls back to CPU AI */
  allowUnconnectedCpuFallback?: boolean;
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
  const dt = clamp(rawDt, 0.001, 0.05);
  const speedPwm = speedLevelToPwm(player1Input.speedLevel);
  state.telemetry.speedLevel = clamp(Math.round(player1Input.speedLevel), 0, BOOST_SPEED_LEVEL);
  state.telemetry.speedPwm = speedPwm;

  if (
    state.phase === 'MODE_SELECT' ||
    state.phase === 'PAUSED' ||
    state.phase === 'GAME_OVER'
  ) {
    state.telemetry.pwmLeft = 0;
    state.telemetry.pwmRight = 0;
    state.telemetry.ballSpeed = Math.hypot(state.ball.vx, state.ball.vz);
    return;
  }

  // Pre-match positioning warmup: connected phone players can drive their robots into formation before READY!
  if (state.phase === 'READY') {
    const hasWarmupRemotes = Boolean(remoteInputs && Object.keys(remoteInputs).length > 0);
    if (!hasWarmupRemotes) {
      state.telemetry.pwmLeft = 0;
      state.telemetry.pwmRight = 0;
      state.telemetry.ballSpeed = 0;
      return;
    }

    const bothTeamsPresent = !state.robots.some((r) => r.hidden);
    const warmupPwms = state.robots.map((robot) => {
      if (robot.hidden) return { pwmLeft: 0, pwmRight: 0, speedPwm: 0 };
      const remote = remoteInputs?.[robot.slot];
      if (remote) {
        return computePlayerPwm(robot, remote);
      }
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
      // Warmup half clamp when both teams are present so nobody spawn-camps the opponent's goal
      if (bothTeamsPresent) {
        for (const r of state.robots) {
          if (r.hidden) continue;
          if (r.team === 'home' && r.x > 0.22) {
            r.x = 0.22;
            if (r.vx > 0) r.vx = 0;
          } else if (r.team === 'away' && r.x < -0.22) {
            r.x = -0.22;
            if (r.vx < 0) r.vx = 0;
          }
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
    state.ball.vx *= Math.exp(-4.0 * dt);
    state.ball.vz *= Math.exp(-4.0 * dt);
    state.ball.x += state.ball.vx * dt;
    state.ball.z += state.ball.vz * dt;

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
    if (remote) {
      return computePlayerPwm(robot, remote);
    }
    if (!options?.allowUnconnectedCpuFallback) {
      if (robot.controller === 'player1') {
        return computePlayerPwm(robot, player1Input);
      }
      if (robot.controller === 'player2' && player2Input) {
        return computePlayerPwm(robot, player2Input);
      }
    }
    const cpuIn = computeCpuInput(robot, state, idx);
    return computeDifferentialPwm(cpuIn.throttle, cpuIn.turn, cpuIn.speedLevel, false);
  });

  const inGoalRipple = state.goalRespawnTimer > 0;
  const subDt = dt / PHYSICS_SUBSTEPS;
  let scorer: TeamSide | null = null;
  let homeTouchedBall = false;
  let awayTouchedBall = false;

  for (let step = 0; step < PHYSICS_SUBSTEPS; step++) {
    const contacts: ContactNormal[] = [];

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
      stepRobotKinematics(r, pwms[i].pwmLeft, pwms[i].pwmRight, subDt);
    }

    // 2. Pairwise robot-vs-robot collisions (skip hidden robots)
    for (let i = 0; i < state.robots.length; i++) {
      if (state.robots[i].hidden) continue;
      for (let j = i + 1; j < state.robots.length; j++) {
        if (state.robots[j].hidden) continue;
        resolveRobotVsRobot(state.robots[i], state.robots[j]);
      }
    }

    if (inGoalRipple) {
      // Ball visibly ripples and settles inside the goal net for 0.55s before center-line respawn
      const netDrag = Math.exp(-6.5 * subDt);
      state.ball.vx *= netDrag;
      state.ball.vz *= netDrag;
      state.ball.x += state.ball.vx * subDt;
      state.ball.z += state.ball.vz * subDt;

      const r = state.ball.radius;
      const backNetX = ARENA_DIM.pitchHalfX + ARENA_DIM.goalDepth - r;
      const minGoalX = ARENA_DIM.pitchHalfX + r * 0.25;
      const maxGoalZ = Math.max(0.05, ARENA_DIM.goalHalfZ - r);

      if (state.ball.x >= 0) {
        if (state.ball.x > backNetX) {
          state.ball.x = backNetX;
          state.ball.vx = -Math.abs(state.ball.vx) * 0.2;
        } else if (state.ball.x < minGoalX) {
          state.ball.x = minGoalX;
          state.ball.vx = Math.abs(state.ball.vx) * 0.2;
        }
      } else {
        if (state.ball.x < -backNetX) {
          state.ball.x = -backNetX;
          state.ball.vx = Math.abs(state.ball.vx) * 0.2;
        } else if (state.ball.x > -minGoalX) {
          state.ball.x = -minGoalX;
          state.ball.vx = -Math.abs(state.ball.vx) * 0.2;
        }
      }
      if (state.ball.z > maxGoalZ) {
        state.ball.z = maxGoalZ;
        state.ball.vz = -Math.abs(state.ball.vz) * 0.2;
      } else if (state.ball.z < -maxGoalZ) {
        state.ball.z = -maxGoalZ;
        state.ball.vz = Math.abs(state.ball.vz) * 0.2;
      }
      continue;
    }

    // 3. Robot-vs-ball collisions (skip hidden robots)
    for (const robot of state.robots) {
      if (robot.hidden) continue;
      resolveRobotVsBall(robot, state.ball, subDt, contacts);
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
      }
    }

    scorer = stepBallPhysics(state.ball, subDt, contacts);
    if (scorer) break;

    resolveWallPinch(state.ball, state.robots, contacts, subDt);
  }

  // Advance post-goal net-ripple delay and respawn ball cleanly on center line when finished
  if (inGoalRipple) {
    state.goalRespawnTimer = Math.max(0, state.goalRespawnTimer - dt);
    if (state.goalRespawnTimer === 0) {
      respawnBallAfterGoal(state);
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

    if (reachedTarget || state.overtime) {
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
    } else {
      // Snappy 0.55s net-ripple delay so players/spectators see the ball hit the net before live center respawn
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
