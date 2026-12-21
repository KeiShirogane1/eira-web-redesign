export type MazeDifficulty = 'easy' | 'medium' | 'hard';
export type MazeAlgorithm = 'dfs-corridor' | 'prim-branching' | 'braided-loops';
export type FinishPlacement = 'corner-end' | 'center-core';
export type MazeRobotModel = 'v2' | 'v1';
export type MazeMode = 'practice' | 'pvp-queue' | 'spectator' | 'management';
export type MazeCameraMode = 'chase' | 'overhead' | 'top';
export type MazeControlMode = 'car' | 'arcade';
export type MazeVisionMode = 'blind' | 'total-blackout' | 'open-eyes';

export interface WallSegment {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  isOuter: boolean;
}

export interface SensorReading {
  id: 'L' | 'FL' | 'F' | 'FR' | 'R';
  label: string;
  angleDeg: number;
  distanceCm: number | null;
  hitX: number | null;
  hitZ: number | null;
  hitWallId: string | null;
}

export interface MazeData {
  seed: string;
  difficulty: MazeDifficulty;
  algorithm: MazeAlgorithm;
  finishPlacement: FinishPlacement;
  cols: number;
  rows: number;
  cellSize: number;
  width: number;
  height: number;
  walls: WallSegment[];
  start: { x: number; z: number; yaw: number };
  finish: { x: number; z: number; radius: number };
}

/** yaw = 0 faces +Z; heading vector = (sin yaw, cos yaw); +yaw turns left (CCW seen from above). */
export interface MazeBotState {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  omega: number;
  speedLevel: number;
  boostEnergy: number;
  boosting: boolean;
}

export interface MazeRunStats {
  elapsedMs: number;
  wallBumps: number;
  wallsDiscovered: number;
  totalWalls: number;
  distanceTraveledM: number;
  finished: boolean;
  finishDiscovered: boolean;
}

export interface MazeOptions {
  robotModel: MazeRobotModel;
  cameraMode: MazeCameraMode;
  controlMode: MazeControlMode;
  speedLevel: number;
  sensorRangeCm: number;
  soundFx: boolean;
  visionMode: MazeVisionMode;
  bodyColor?: string;
}

export interface MazeHudSnapshot {
  state: MazeBotState;
  sensors: SensorReading[];
  stats: MazeRunStats;
  discoveredWallIds: string[];
  trail: Array<{ x: number; z: number }>;
  finishDiscovered: boolean;
}

export interface MazeDriveInput {
  throttle: number;
  turn: number;
  speedLevel: number;
  controlMode?: MazeControlMode;
  boost?: boolean;
}
