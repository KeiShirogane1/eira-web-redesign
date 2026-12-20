import type {
  MazeBotState,
  MazeData,
  MazeDriveInput,
  MazeHudSnapshot,
  MazeRunStats,
  SensorReading,
  WallSegment,
} from './types';

export const ROBOT_RADIUS_M = 0.085;
export const SWEEP_RAY_COUNT = 37;
export const BUMP_COOLDOWN_MS = 350;
export const TRAIL_STEP_M = 0.06;
export const DEFAULT_SENSOR_RANGE_CM = 80;
export const WARN_DISTANCE_CM = 22;

const SENSOR_DEFS: Array<{ id: SensorReading['id']; label: string; angleDeg: number }> = [
  { id: 'L', label: 'Left', angleDeg: -90 },
  { id: 'FL', label: 'Front-Left', angleDeg: -48 },
  { id: 'F', label: 'Front', angleDeg: 0 },
  { id: 'FR', label: 'Front-Right', angleDeg: 48 },
  { id: 'R', label: 'Right', angleDeg: 90 },
];

const DEG = Math.PI / 180;

function normAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Ray vs segment. Returns distance t along the (unit) direction or null. */
function raySegment(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  w: WallSegment,
): number | null {
  const sx = w.x2 - w.x1;
  const sz = w.z2 - w.z1;
  const denom = dx * sz - dz * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const qx = w.x1 - ox;
  const qz = w.z1 - oz;
  const t = (qx * sz - qz * sx) / denom;
  const u = (qx * dz - qz * dx) / denom;
  if (t < 0 || u < 0 || u > 1) return null;
  return t;
}

export function createInitialBotState(maze: MazeData, speedLevel = 5): MazeBotState {
  return { x: maze.start.x, z: maze.start.z, yaw: maze.start.yaw, vx: 0, vz: 0, omega: 0, speedLevel };
}

export interface MazeStepResult {
  state: MazeBotState;
  sensors: SensorReading[];
  stats: MazeRunStats;
  discoveredWallIds: string[];
  /** wall id -> timestamp (ms, same clock as `nowMs` passed to step) of the last sensor hit */
  lastHitTimes: Record<string, number>;
  trail: Array<{ x: number; z: number }>;
  finishDiscovered: boolean;
  bumpedThisStep: boolean;
}

export class MazeSim {
  readonly maze: MazeData;
  state: MazeBotState;
  sensors: SensorReading[] = [];
  discovered = new Set<string>();
  lastHitTimes: Record<string, number> = {};
  trail: Array<{ x: number; z: number }>;
  finishDiscovered = false;
  finished = false;
  wallBumps = 0;
  elapsedMs = 0;
  distanceM = 0;
  sensorRangeCm = DEFAULT_SENSOR_RANGE_CM;
  private lastBumpMs = -Infinity;
  private lastTrail: { x: number; z: number };

  constructor(maze: MazeData, speedLevel = 5) {
    this.maze = maze;
    this.state = createInitialBotState(maze, speedLevel);
    this.lastTrail = { x: this.state.x, z: this.state.z };
    this.trail = [{ ...this.lastTrail }];
    this.scan(0);
  }

  reset(): void {
    const lvl = this.state.speedLevel;
    this.state = createInitialBotState(this.maze, lvl);
    this.sensors = [];
    this.discovered.clear();
    this.lastHitTimes = {};
    this.finishDiscovered = false;
    this.finished = false;
    this.wallBumps = 0;
    this.elapsedMs = 0;
    this.distanceM = 0;
    this.lastBumpMs = -Infinity;
    this.lastTrail = { x: this.state.x, z: this.state.z };
    this.trail = [{ ...this.lastTrail }];
    this.scan(0);
  }

  /** nowMs: monotonic clock (e.g. performance.now()); dt in seconds. */
  step(input: MazeDriveInput, dt: number, nowMs: number, sensorRangeCm?: number): MazeStepResult {
    if (sensorRangeCm !== undefined) this.sensorRangeCm = sensorRangeCm;
    dt = Math.min(Math.max(dt, 0), 0.05);
    const s = this.state;
    s.speedLevel = Math.min(9, Math.max(1, Math.round(input.speedLevel || s.speedLevel)));
    let bumped = false;

    if (!this.finished && dt > 0) {
      this.elapsedMs += dt * 1000;
      const maxV = 0.1 + s.speedLevel * 0.04;
      const maxW = 1.5 + s.speedLevel * 0.22;
      const throttle = clamp(input.throttle, -1, 1);
      const turn = clamp(input.turn, -1, 1);
      const mode = input.controlMode ?? 'car';
      let wantV = 0;
      let wantW = 0;

      if (mode === 'car') {
        wantV = throttle * maxV;
        wantW = turn * maxW;
      } else {
        // Screen-relative: Up = -Z, Right = +X. turn is +left, so screen X = -turn.
        const sx = -turn;
        const sz = -throttle;
        const mag = Math.min(1, Math.hypot(sx, sz));
        if (mag > 0.05) {
          const desired = Math.atan2(sx, sz);
          const diff = normAngle(desired - s.yaw);
          wantW = clamp(diff * 6, -maxW, maxW);
          const align = Math.max(0, Math.cos(diff));
          wantV = mag * maxV * align * align;
        }
      }

      // Smooth acceleration (differential-drive feel)
      const curV = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
      const accel = 1.6 + s.speedLevel * 0.35;
      const nextV = approach(curV, wantV, accel * dt * (wantV === 0 ? 1.6 : 1));
      s.omega = approach(s.omega, wantW, 14 * dt);
      s.yaw = normAngle(s.yaw + s.omega * dt);
      s.vx = Math.sin(s.yaw) * nextV;
      s.vz = Math.cos(s.yaw) * nextV;

      const px = s.x;
      const pz = s.z;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      bumped = this.resolveCollisions(nowMs);
      if (bumped) {
        const real = Math.hypot(s.x - px, s.z - pz) / Math.max(dt, 1e-6);
        const speed = Math.abs(nextV);
        if (real < speed) {
          const k = speed > 1e-6 ? real / speed : 0;
          s.vx *= k;
          s.vz *= k;
        }
      }
      this.distanceM += Math.hypot(s.x - px, s.z - pz);
    }
    this.scan(nowMs);

    if (Math.hypot(this.lastTrail.x - s.x, this.lastTrail.z - s.z) >= TRAIL_STEP_M) {
      this.lastTrail = { x: s.x, z: s.z };
      this.trail.push({ ...this.lastTrail });
    }
    const f = this.maze.finish;
    if (!this.finished && Math.hypot(s.x - f.x, s.z - f.z) < f.radius + 0.04) {
      this.finished = true;
      this.finishDiscovered = true;
      s.vx = 0;
      s.vz = 0;
      s.omega = 0;
    }
    return { ...this.snapshotFull(), bumpedThisStep: bumped };
  }

  private resolveCollisions(nowMs: number): boolean {
    const s = this.state;
    let hit = false;
    for (let iter = 0; iter < 2; iter++) {
      for (const w of this.maze.walls) {
        const sx = w.x2 - w.x1;
        const sz = w.z2 - w.z1;
        const len2 = sx * sx + sz * sz;
        let t = ((s.x - w.x1) * sx + (s.z - w.z1) * sz) / len2;
        t = Math.min(1, Math.max(0, t));
        const cx = w.x1 + sx * t;
        const cz = w.z1 + sz * t;
        let dx = s.x - cx;
        let dz = s.z - cz;
        const d = Math.hypot(dx, dz);
        if (d >= ROBOT_RADIUS_M) continue;
        if (d < 1e-6) {
          // centre exactly on the wall: push along the wall normal
          dx = -sz;
          dz = sx;
          const n = Math.hypot(dx, dz);
          dx /= n;
          dz /= n;
        } else {
          dx /= d;
          dz /= d;
        }
        const push = ROBOT_RADIUS_M - d;
        s.x += dx * push;
        s.z += dz * push;
        // remove velocity into the wall so it slides
        const vn = s.vx * dx + s.vz * dz;
        if (vn < 0) {
          s.vx -= vn * dx;
          s.vz -= vn * dz;
        }
        if (push > 0.002) hit = true;
      }
    }
    if (hit && nowMs - this.lastBumpMs >= BUMP_COOLDOWN_MS) {
      this.wallBumps++;
      this.lastBumpMs = nowMs;
      return true;
    }
    return false;
  }

  private cast(ox: number, oz: number, ang: number, rangeM: number): { t: number; wall: WallSegment } | null {
    const dx = Math.sin(ang);
    const dz = Math.cos(ang);
    let best: { t: number; wall: WallSegment } | null = null;
    for (const w of this.maze.walls) {
      const t = raySegment(ox, oz, dx, dz, w);
      if (t !== null && t <= rangeM && (!best || t < best.t)) best = { t, wall: w };
    }
    return best;
  }

  private scan(nowMs: number): void {
    const s = this.state;
    const rangeM = this.sensorRangeCm / 100;
    // Ray angles: relative angle a (negative = left) maps to world yaw - a.
    for (let i = 0; i < SWEEP_RAY_COUNT; i++) {
      const rel = (-90 + (180 * i) / (SWEEP_RAY_COUNT - 1)) * DEG;
      const hit = this.cast(s.x, s.z, s.yaw - rel, rangeM);
      if (hit) {
        this.discovered.add(hit.wall.id);
        this.lastHitTimes[hit.wall.id] = nowMs;
      }
    }
    this.sensors = SENSOR_DEFS.map((def) => {
      const ang = s.yaw - def.angleDeg * DEG;
      const hit = this.cast(s.x, s.z, ang, rangeM);
      if (!hit) {
        return { ...def, distanceCm: null, hitX: null, hitZ: null, hitWallId: null };
      }
      return {
        ...def,
        distanceCm: Math.round(hit.t * 1000) / 10,
        hitX: s.x + Math.sin(ang) * hit.t,
        hitZ: s.z + Math.cos(ang) * hit.t,
        hitWallId: hit.wall.id,
      };
    });
    if (!this.finishDiscovered) {
      const f = this.maze.finish;
      const dx = f.x - s.x;
      const dz = f.z - s.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= rangeM + f.radius) {
        const rel = Math.abs(normAngle(Math.atan2(dx, dz) - s.yaw));
        const halfWidth = dist > f.radius ? Math.asin(Math.min(1, f.radius / dist)) : Math.PI;
        if (rel <= Math.PI / 2 + halfWidth) {
          const a = Math.atan2(dx, dz);
          const block = this.cast(s.x, s.z, a, Math.max(0, dist - 1e-4));
          if (!block) this.finishDiscovered = true;
        }
      }
    }
  }

  stats(): MazeRunStats {
    return {
      elapsedMs: this.elapsedMs,
      wallBumps: this.wallBumps,
      wallsDiscovered: this.discovered.size,
      totalWalls: this.maze.walls.length,
      distanceTraveledM: this.distanceM,
      finished: this.finished,
      finishDiscovered: this.finishDiscovered,
    };
  }

  snapshot(): MazeHudSnapshot {
    return {
      state: { ...this.state },
      sensors: this.sensors,
      stats: this.stats(),
      discoveredWallIds: Array.from(this.discovered),
      trail: this.trail,
      finishDiscovered: this.finishDiscovered,
    };
  }

  private snapshotFull() {
    return {
      state: this.state,
      sensors: this.sensors,
      stats: this.stats(),
      discoveredWallIds: Array.from(this.discovered),
      lastHitTimes: this.lastHitTimes,
      trail: this.trail,
      finishDiscovered: this.finishDiscovered,
    };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));
}

function approach(cur: number, target: number, maxDelta: number): number {
  if (cur < target) return Math.min(target, cur + maxDelta);
  return Math.max(target, cur - maxDelta);
}
