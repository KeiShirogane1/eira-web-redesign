export type TeamSide = 'orange' | 'blue';

export type MatchPhase = 'READY' | 'PLAYING' | 'PAUSED' | 'GOAL_CELEBRATION';

export type CameraMode = 'overhead' | 'chase';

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

export interface RobotState {
  id: TeamSide;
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
}

export interface BallState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
}

export interface ArenaTelemetry {
  pwmLeft: number;
  pwmRight: number;
  speedPwm: number;
  speedLevel: number;
  ballSpeed: number;
}

export interface MatchState {
  phase: MatchPhase;
  scoreOrange: number;
  scoreBlue: number;
  lastScorer: TeamSide | null;
  goalBannerTimer: number;
  /** Seconds remaining before an idle/wedged ball resets to center, or null if active */
  idleCountdown: number | null;
  idleElapsed: number;
  /** Silent timer tracking how long both robots have been battling over the ball */
  dualTouchElapsed: number;
  elapsedTime: number;
  cpuEnabled: boolean;
  player: RobotState;
  cpu: RobotState;
  ball: BallState;
  telemetry: ArenaTelemetry;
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
