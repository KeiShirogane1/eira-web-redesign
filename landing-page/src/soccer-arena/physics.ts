import type {
  ArenaDimensions,
  BallState,
  DriveInput,
  MatchState,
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
  robotRadius: 0.27,
  ballRadius: 0.135,
};

/** Speed level (0-9) -> Arduino PWM (0-255), matching Erobot V1.5 firmware presets */
export const SPEED_PWM_TABLE = [0, 75, 98, 120, 142, 163, 186, 209, 232, 255] as const;
export const DEFAULT_SPEED_LEVEL = 6;

const PHYSICS_SUBSTEPS = 4;

const MAX_LINEAR_SPEED = 2.65; // m/s at 255 PWM
const MAX_ANGULAR_SPEED = 4.4; // responsive yet smooth turn rate (rad/s)
const WHEELBASE = 0.28; // effective differential-drive track width
const WHEEL_RADIUS = 0.065;
const ROBOT_LINEAR_DAMPING = 9.5;
const ROBOT_ANGULAR_DAMPING = 12.0;

const BALL_FRICTION = 1.45; // exponential drag per second
const BALL_MAX_SPEED = 4.2;
const BALL_WALL_RESTITUTION = 0.72;
const BALL_ROBOT_RESTITUTION = 0.06; // smooth solid pushing instead of bouncy/kicking rebounds

const GOAL_CELEBRATION_SECONDS = 2.2;
const DUAL_TOUCH_BOUNCE_SECONDS = 3.0; // silent 3s timer before 2-robot ball battle pops out
const IDLE_TRIGGER_DELAY = 2.0; // seconds stationary before countdown appears
const IDLE_COUNTDOWN_SECONDS = 6.0; // seconds shown in "BALL IDLE — CENTER IN 6.0s"
const IDLE_SPEED_EPSILON = 0.07;
const IDLE_CENTER_EPSILON = 0.32;

// Front C-shaped scoop geometry in robot local space (+X = forward)
const SCOOP_PRONG_X = 0.31;
const SCOOP_PRONG_Z = 0.175;
const SCOOP_PRONG_RADIUS = 0.052;

interface ContactNormal {
  nx: number;
  nz: number;
  source: 'orange' | 'blue' | 'wall';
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
  const idx = clamp(Math.round(level), 0, 9);
  return SPEED_PWM_TABLE[idx];
}

function createRobot(id: TeamSide, x: number, z: number, heading: number): RobotState {
  return {
    id,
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
  cpuEnabled = true,
  speedLevel = DEFAULT_SPEED_LEVEL,
): MatchState {
  const speedPwm = speedLevelToPwm(speedLevel);
  return {
    phase: 'READY',
    scoreOrange: 0,
    scoreBlue: 0,
    lastScorer: null,
    goalBannerTimer: 0,
    idleCountdown: null,
    idleElapsed: 0,
    dualTouchElapsed: 0,
    elapsedTime: 0,
    cpuEnabled,
    player: createRobot('orange', -1.65, 0, 0),
    cpu: createRobot('blue', 1.65, 0, Math.PI),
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

/** Reset robots and ball to center kickoff while keeping the current score */
export function resetPositionsForKickoff(state: MatchState): void {
  state.player.x = -1.65;
  state.player.z = 0;
  state.player.heading = 0;
  state.player.vx = 0;
  state.player.vz = 0;
  state.player.omega = 0;
  state.player.pwmLeft = 0;
  state.player.pwmRight = 0;

  state.cpu.x = 1.65;
  state.cpu.z = 0;
  state.cpu.heading = Math.PI;
  state.cpu.vx = 0;
  state.cpu.vz = 0;
  state.cpu.omega = 0;
  state.cpu.pwmLeft = 0;
  state.cpu.pwmRight = 0;

  state.ball.x = 0;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vz = 0;

  state.idleElapsed = 0;
  state.idleCountdown = null;
  state.dualTouchElapsed = 0;
}

/** Full match reset: 0:0 score and kickoff positions */
export function resetFullMatch(state: MatchState): void {
  state.scoreOrange = 0;
  state.scoreBlue = 0;
  state.lastScorer = null;
  state.goalBannerTimer = 0;
  resetPositionsForKickoff(state);
  if (state.phase === 'GOAL_CELEBRATION') {
    state.phase = 'PLAYING';
  }
}

/**
 * Clamp a circular body (robot or ball) inside the stadium-oval arena boundary.
 * Returns the inward wall normal if a wall contact occurred (used for anti-pinch).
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

  // 1. Curved oval corner arcs (eliminates 90-degree dead corners)
  if (Math.abs(body.x) > innerX && Math.abs(body.z) > innerZ) {
    const cx = Math.sign(body.x) * innerX;
    const cz = Math.sign(body.z) * innerZ;
    const dx = body.x - cx;
    const dz = body.z - cz;
    const dist = Math.hypot(dx, dz);
    const maxDist = Math.max(0.05, cornerRadius - radius);

    if (dist > maxDist && dist > 0.0001) {
      // Inward normal pointing toward corner arc center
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

  // 2. Straight top & bottom side walls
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

  // 3. Straight left & right end walls (with goal mouth opening for the ball)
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

/** Convert throttle [-1,1], turn [-1,1] (+1 = left/CCW), and speedLevel to signed wheel PWM */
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

/**
 * Compute smooth, intuitive player wheel PWM:
 * - 'arcade' (Overhead camera): Robot smoothly glides & arcs directly toward stick/WASD direction.
 * - 'car' (Chase camera): Smooth, precision-curved car steering (gentle near center, crisp at full lock).
 */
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

    // Deadband eliminates micro-wobble when driving straight
    const turnCmd = absErr < 0.04 ? 0 : clamp(angleErr / 0.55, -1, 1);

    // Smoothly carve arcs instead of hard-stopping on sharp reversals
    const alignFactor = Math.max(0.18, Math.cos(Math.min(absErr, Math.PI * 0.65)));
    const fwdCmd = mag * alignFactor;

    // Directly mix forward + turn for silky arcade feel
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

  // Chase ('car') mode: apply gentle steering curve so small joystick tilts feel buttery smooth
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

  // Smooth first-order motor inertia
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

  // Spin wheels proportionally to PWM
  robot.wheelAngleLeft += (vL / WHEEL_RADIUS) * dt;
  robot.wheelAngleRight += (vR / WHEEL_RADIUS) * dt;

  // Keep robot smoothly inside the oval arena perimeter
  clampCircleToOvalArena(robot, ARENA_DIM.robotRadius, 0.05, false);
}

/** Compute balanced mid-level CPU SoccerBot AI drive commands (Blue attacks Left Goal) */
function computeCpuInput(state: MatchState): DriveInput {
  const cpu = state.cpu;
  const ball = state.ball;

  const attackGoalX = -ARENA_DIM.pitchHalfX;
  const attackGoalZ = 0;

  const gx = ball.x - attackGoalX;
  const gz = ball.z - attackGoalZ;
  const gLen = Math.hypot(gx, gz) || 1;
  const dirX = gx / gLen;
  const dirZ = gz / gLen;

  let targetX = ball.x;
  let targetZ = ball.z;

  const behindOffset = 0.5;
  const isWrongSide = cpu.x < ball.x - 0.12;
  const distToBall = Math.hypot(ball.x - cpu.x, ball.z - cpu.z);

  if (isWrongSide) {
    const flankZ = ball.z >= 0 ? -0.65 : 0.65;
    targetX = clamp(ball.x + 0.55, -ARENA_DIM.pitchHalfX + 0.45, ARENA_DIM.pitchHalfX - 0.45);
    targetZ = clamp(ball.z + flankZ, -ARENA_DIM.pitchHalfZ + 0.45, ARENA_DIM.pitchHalfZ - 0.45);
  } else if (distToBall > 0.62) {
    targetX = clamp(ball.x + dirX * behindOffset, -ARENA_DIM.pitchHalfX + 0.45, ARENA_DIM.pitchHalfX - 0.45);
    targetZ = clamp(ball.z + dirZ * behindOffset, -ARENA_DIM.pitchHalfZ + 0.45, ARENA_DIM.pitchHalfZ - 0.45);
  } else {
    targetX = ball.x - dirX * 0.18;
    targetZ = ball.z - dirZ * 0.18;
  }

  // Slight natural aim variance for fair, competitive mid-level play
  targetZ += Math.sin(state.elapsedTime * 1.5) * 0.15;

  const dx = targetX - cpu.x;
  const dz = targetZ - cpu.z;
  const desiredHeading = Math.atan2(-dz, dx);
  const angleErr = normalizeAngle(desiredHeading - cpu.heading);

  const turn = clamp(angleErr / 1.18, -1, 1);
  const alignment = Math.cos(clamp(angleErr, -Math.PI, Math.PI));
  const throttle = alignment > 0.25 ? clamp(alignment, 0.3, 0.84) : 0.12;

  return {
    throttle,
    turn,
    speedLevel: 3, // Balanced mid-level pace (~120 PWM)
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
      const impulse = -vn * 0.65;
      a.vx -= nx * impulse;
      a.vz -= nz * impulse;
      b.vx += nx * impulse;
      b.vz += nz * impulse;
    }

    // Re-clamp both robots inside oval walls after separation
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

    // Share separation gently with the robot so opposing pushes never crush/teleport the ball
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
      // Pure push impulse (no artificial kick charge) so the ball rolls smoothly with the robot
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

  const pushBack = (px: number, pz: number) => {
    robot.x += px;
    robot.z += pz;
  };

  // 1. Main robot chassis collision (smooth push, zero kick charge)
  const forwardSpeed = robot.vx * fx + robot.vz * fz;
  const bodyHit = resolveCircleBallCollision(
    robot.x,
    robot.z,
    ARENA_DIM.robotRadius,
    robot.vx,
    robot.vz,
    ball,
    BALL_ROBOT_RESTITUTION,
    pushBack,
  );
  if (bodyHit.hit) {
    contacts.push({ nx: bodyHit.nx, nz: bodyHit.nz, source: robot.id });
  }

  // 2. Left & right front scoop prong colliders (soft guiding rails, no bounce kick)
  const leftProngX = robot.x + fx * SCOOP_PRONG_X - rx * SCOOP_PRONG_Z;
  const leftProngZ = robot.z + fz * SCOOP_PRONG_X - rz * SCOOP_PRONG_Z;
  const rightProngX = robot.x + fx * SCOOP_PRONG_X + rx * SCOOP_PRONG_Z;
  const rightProngZ = robot.z + fz * SCOOP_PRONG_X + rz * SCOOP_PRONG_Z;

  const leftHit = resolveCircleBallCollision(
    leftProngX,
    leftProngZ,
    SCOOP_PRONG_RADIUS,
    robot.vx,
    robot.vz,
    ball,
    0.04,
  );
  const rightHit = resolveCircleBallCollision(
    rightProngX,
    rightProngZ,
    SCOOP_PRONG_RADIUS,
    robot.vx,
    robot.vz,
    ball,
    0.04,
  );
  if ((leftHit.hit || rightHit.hit) && !bodyHit.hit) {
    const h = leftHit.hit ? leftHit : rightHit;
    contacts.push({ nx: h.nx, nz: h.nz, source: robot.id });
  }

  // 3. Gentle scoop pocket dribbling assist when ball is nestled inside the C-fork
  const relX = ball.x - robot.x;
  const relZ = ball.z - robot.z;
  const localX = relX * fx + relZ * fz;
  const localZ = relX * rx + relZ * rz;

  if (localX > 0.16 && localX < 0.48 && Math.abs(localZ) < 0.17 && forwardSpeed > -0.15) {
    const lateralPull = -localZ * 3.6 * dt;
    ball.vx += rx * lateralPull;
    ball.vz += rz * lateralPull;
  }
}

/**
 * Prevent the ball from clipping when crushed between a robot and a wall.
 * (2-robot battles are handled separately by the silent 3-second dual-touch bounce-out.)
 */
function resolveWallPinch(
  ball: BallState,
  player: RobotState,
  cpu: RobotState,
  contacts: ContactNormal[],
): void {
  if (contacts.length < 2) return;

  for (let i = 0; i < contacts.length; i++) {
    for (let j = i + 1; j < contacts.length; j++) {
      const a = contacts[i];
      const b = contacts[j];
      if (a.source === b.source) continue;

      const isWallPinch = a.source === 'wall' || b.source === 'wall';
      if (!isWallPinch) continue;

      const dot = a.nx * b.nx + a.nz * b.nz;
      if (dot < -0.45) {
        const px1 = -a.nz;
        const pz1 = a.nx;
        const px2 = a.nz;
        const pz2 = -a.nx;

        const toCenterX = -ball.x;
        const toCenterZ = -ball.z;
        const useFirst = px1 * toCenterX + pz1 * toCenterZ >= px2 * toCenterX + pz2 * toCenterZ;
        const ex = useFirst ? px1 : px2;
        const ez = useFirst ? pz1 : pz2;

        ball.x += ex * 0.22;
        ball.z += ez * 0.22;
        ball.vx = ex * 2.1;
        ball.vz = ez * 2.1;

        if (a.source === 'orange' || b.source === 'orange') {
          const n = a.source === 'orange' ? a : b;
          player.x -= n.nx * 0.08;
          player.z -= n.nz * 0.08;
          clampCircleToOvalArena(player, ARENA_DIM.robotRadius, 0.05, false);
        }
        if (a.source === 'blue' || b.source === 'blue') {
          const n = a.source === 'blue' ? a : b;
          cpu.x -= n.nx * 0.08;
          cpu.z -= n.nz * 0.08;
          clampCircleToOvalArena(cpu, ARENA_DIM.robotRadius, 0.05, false);
        }

        clampCircleToOvalArena(ball, ball.radius, BALL_WALL_RESTITUTION, true);
        return;
      }
    }
  }
}

/** Bounce the ball cleanly out sideways after both cars have been locked on it for 3 seconds */
function bounceOutFromDualTouch(state: MatchState): void {
  const { ball, player, cpu } = state;
  const dx = cpu.x - player.x;
  const dz = cpu.z - player.z;
  const dist = Math.hypot(dx, dz) || 1;
  const ax = dx / dist;
  const az = dz / dist;

  // Perpendicular escape directions
  const px1 = -az;
  const pz1 = ax;
  const px2 = az;
  const pz2 = -ax;

  // Favor bouncing toward open space (away from nearest side wall / toward center)
  const toCenterX = -ball.x;
  const toCenterZ = -ball.z;
  const centerDist = Math.hypot(toCenterX, toCenterZ);
  const useFirst =
    centerDist < 0.08
      ? ball.z >= 0
      : px1 * toCenterX + pz1 * toCenterZ >= px2 * toCenterX + pz2 * toCenterZ;
  const ex = useFirst ? px1 : px2;
  const ez = useFirst ? pz1 : pz2;

  ball.x += ex * 0.34;
  ball.z += ez * 0.34;
  ball.vx = ex * 1.65;
  ball.vz = ez * 1.65;

  // Light recoil on both robots so they separate cleanly
  player.x -= ax * 0.08;
  player.z -= az * 0.08;
  player.vx -= ax * 0.45;
  player.vz -= az * 0.45;

  cpu.x += ax * 0.08;
  cpu.z += az * 0.08;
  cpu.vx += ax * 0.45;
  cpu.vz += az * 0.45;

  clampCircleToOvalArena(player, ARENA_DIM.robotRadius, 0.05, false);
  clampCircleToOvalArena(cpu, ARENA_DIM.robotRadius, 0.05, false);
  clampCircleToOvalArena(ball, ball.radius, BALL_WALL_RESTITUTION, true);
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
  const wallRes = clampCircleToOvalArena(ball, r, BALL_WALL_RESTITUTION, true);
  if (wallRes.hitWall) {
    contacts.push({ nx: wallRes.nx, nz: wallRes.nz, source: 'wall' });
  }

  const inGoalMouthZ = Math.abs(ball.z) < ARENA_DIM.goalHalfZ - r * 0.35;
  if (inGoalMouthZ) {
    // Clamp inside goal net depth
    const backNetX = ARENA_DIM.pitchHalfX + ARENA_DIM.goalDepth - r;
    if (ball.x < -backNetX) {
      ball.x = -backNetX;
      ball.vx = Math.abs(ball.vx) * 0.25;
    } else if (ball.x > backNetX) {
      ball.x = backNetX;
      ball.vx = -Math.abs(ball.vx) * 0.25;
    }

    // Check goal line crossing
    if (ball.x > ARENA_DIM.pitchHalfX + r * 0.4) {
      return 'orange';
    }
    if (ball.x < -(ARENA_DIM.pitchHalfX + r * 0.4)) {
      return 'blue';
    }
  }

  // Goalpost corner bumpers (4 posts)
  const posts: ReadonlyArray<[number, number]> = [
    [-ARENA_DIM.pitchHalfX, -ARENA_DIM.goalHalfZ],
    [-ARENA_DIM.pitchHalfX, ARENA_DIM.goalHalfZ],
    [ARENA_DIM.pitchHalfX, -ARENA_DIM.goalHalfZ],
    [ARENA_DIM.pitchHalfX, ARENA_DIM.goalHalfZ],
  ];
  for (const [px, pz] of posts) {
    const postHit = resolveCircleBallCollision(px, pz, 0.045, 0, 0, ball, 0.72);
    if (postHit.hit) {
      contacts.push({ nx: postHit.nx, nz: postHit.nz, source: 'wall' });
    }
  }

  return null;
}

/** Advance match physics by dt seconds using sub-stepping for rock-solid collisions */
export function stepMatchPhysics(
  state: MatchState,
  playerInput: DriveInput,
  rawDt: number,
): void {
  const dt = clamp(rawDt, 0.001, 0.05);
  const speedPwm = speedLevelToPwm(playerInput.speedLevel);
  state.telemetry.speedLevel = clamp(Math.round(playerInput.speedLevel), 0, 9);
  state.telemetry.speedPwm = speedPwm;

  if (state.phase === 'READY' || state.phase === 'PAUSED') {
    state.telemetry.pwmLeft = 0;
    state.telemetry.pwmRight = 0;
    state.telemetry.ballSpeed = Math.hypot(state.ball.vx, state.ball.vz);
    return;
  }

  if (state.phase === 'GOAL_CELEBRATION') {
    state.goalBannerTimer -= dt;
    state.ball.vx *= Math.exp(-4.0 * dt);
    state.ball.vz *= Math.exp(-4.0 * dt);
    state.ball.x += state.ball.vx * dt;
    state.ball.z += state.ball.vz * dt;

    if (state.goalBannerTimer <= 0) {
      resetPositionsForKickoff(state);
      state.lastScorer = null;
      state.goalBannerTimer = 0;
      state.phase = 'PLAYING';
    }
    return;
  }

  state.elapsedTime += dt;

  const playerPwm = computePlayerPwm(state.player, playerInput);
  const cpuPwm = state.cpuEnabled
    ? (() => {
        const cpuInput = computeCpuInput(state);
        return computeDifferentialPwm(
          cpuInput.throttle,
          cpuInput.turn,
          cpuInput.speedLevel,
          false,
        );
      })()
    : null;

  const subDt = dt / PHYSICS_SUBSTEPS;
  let scorer: TeamSide | null = null;
  let orangeTouchedBall = false;
  let blueTouchedBall = false;

  for (let step = 0; step < PHYSICS_SUBSTEPS; step++) {
    const contacts: ContactNormal[] = [];

    stepRobotKinematics(state.player, playerPwm.pwmLeft, playerPwm.pwmRight, subDt);

    if (state.cpuEnabled && cpuPwm) {
      stepRobotKinematics(state.cpu, cpuPwm.pwmLeft, cpuPwm.pwmRight, subDt);
      resolveRobotVsRobot(state.player, state.cpu);
    }

    resolveRobotVsBall(state.player, state.ball, subDt, contacts);
    if (state.cpuEnabled) {
      resolveRobotVsBall(state.cpu, state.ball, subDt, contacts);
    }

    let subOrange = false;
    let subBlue = false;
    for (const c of contacts) {
      if (c.source === 'orange') {
        orangeTouchedBall = true;
        subOrange = true;
      }
      if (c.source === 'blue') {
        blueTouchedBall = true;
        subBlue = true;
      }
    }

    // When both robots press the ball at once, blend smoothly to their net push velocity
    // instead of bouncing/charging back and forth between the two scoops
    if (subOrange && subBlue) {
      const avgVx = (state.player.vx + state.cpu.vx) * 0.5;
      const avgVz = (state.player.vz + state.cpu.vz) * 0.5;
      state.ball.vx = state.ball.vx * 0.35 + avgVx * 0.65;
      state.ball.vz = state.ball.vz * 0.35 + avgVz * 0.65;
    }

    scorer = stepBallPhysics(state.ball, subDt, contacts);
    if (scorer) break;

    // Prevent robot+wall crushing/clipping immediately
    resolveWallPinch(state.ball, state.player, state.cpu, contacts);
  }

  // Silent 3-second dual-touch bounce-out when both cars are locked on the ball (no countdown UI)
  if (!scorer && state.cpuEnabled) {
    const battleRange = ARENA_DIM.robotRadius + state.ball.radius + 0.14;
    const playerDist = Math.hypot(state.ball.x - state.player.x, state.ball.z - state.player.z);
    const cpuDist = Math.hypot(state.ball.x - state.cpu.x, state.ball.z - state.cpu.z);
    const bothEngaged =
      (orangeTouchedBall && blueTouchedBall) ||
      (playerDist <= battleRange && cpuDist <= battleRange);

    if (bothEngaged) {
      state.dualTouchElapsed += dt;
      if (state.dualTouchElapsed >= DUAL_TOUCH_BOUNCE_SECONDS) {
        bounceOutFromDualTouch(state);
        state.dualTouchElapsed = 0;
      }
    } else {
      state.dualTouchElapsed = 0;
    }
  } else {
    state.dualTouchElapsed = 0;
  }

  if (scorer) {
    if (scorer === 'orange') {
      state.scoreOrange += 1;
    } else {
      state.scoreBlue += 1;
    }
    state.lastScorer = scorer;
    state.goalBannerTimer = GOAL_CELEBRATION_SECONDS;
    state.idleElapsed = 0;
    state.idleCountdown = null;
    state.phase = 'GOAL_CELEBRATION';
  } else {
    // Idle-ball auto-center check
    const ballSpeed = Math.hypot(state.ball.vx, state.ball.vz);
    const distFromCenter = Math.hypot(state.ball.x, state.ball.z);
    if (ballSpeed < IDLE_SPEED_EPSILON && distFromCenter > IDLE_CENTER_EPSILON) {
      state.idleElapsed += dt;
      if (state.idleElapsed >= IDLE_TRIGGER_DELAY) {
        const remaining = IDLE_COUNTDOWN_SECONDS - (state.idleElapsed - IDLE_TRIGGER_DELAY);
        if (remaining <= 0) {
          state.ball.x = 0;
          state.ball.z = 0;
          state.ball.vx = 0;
          state.ball.vz = 0;
          state.idleElapsed = 0;
          state.idleCountdown = null;
        } else {
          state.idleCountdown = remaining;
        }
      }
    } else {
      state.idleElapsed = 0;
      state.idleCountdown = null;
    }
  }

  state.telemetry.pwmLeft = playerPwm.pwmLeft;
  state.telemetry.pwmRight = playerPwm.pwmRight;
  state.telemetry.ballSpeed = Math.hypot(state.ball.vx, state.ball.vz);
}
