import { BOOST_SPEED_LEVEL } from '../soccer-arena/physics';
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
export const WALL_HALF_THICK_M = 0.009;
export const EFFECTIVE_COLLISION_RADIUS_M = ROBOT_RADIUS_M + WALL_HALF_THICK_M;
export const SWEEP_RAY_COUNT = 25;
export const BUMP_COOLDOWN_MS = 350;
export const TRAIL_STEP_M = 0.06;
export const DEFAULT_SENSOR_RANGE_CM = 110;
export const WARN_DISTANCE_CM = 22;

export interface TrailPoint {
  x: number;
  z: number;
  t?: number;
  bumped?: boolean;
}

const MAZE_BOOST_DRAIN_PER_SEC = 25;
const MAZE_BOOST_RECHARGE_PER_SEC = 18;
const WALL_INDEX_PAD_M = 0.02;
const BOOST_LOCKOUT_CLEAR_ENERGY = 8;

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
  return {
    x: maze.start.x,
    z: maze.start.z,
    yaw: maze.start.yaw,
    vx: 0,
    vz: 0,
    omega: 0,
    speedLevel,
    boostEnergy: 100,
    boosting: false,
  };
}

export interface MazeStepResult {
  state: MazeBotState;
  sensors: SensorReading[];
  stats: MazeRunStats;
  discovered: ReadonlySet<string>;
  discoveredWallIds: string[];
  /** wall id -> timestamp (ms, same clock as `nowMs` passed to step) of the last sensor hit */
  lastHitTimes: Record<string, number>;
  trail: TrailPoint[];
  finishDiscovered: boolean;
  bumpedThisStep: boolean;
}

export class MazeSim {
  readonly maze: MazeData;
  state: MazeBotState;
  sensors: SensorReading[] = [];
  discovered = new Set<string>();
  lastHitTimes: Record<string, number> = {};
  trail: TrailPoint[];
  finishDiscovered = false;
  finished = false;
  wallBumps = 0;
  elapsedMs = 0;
  distanceM = 0;
  sensorRangeCm = DEFAULT_SENSOR_RANGE_CM;
  private lastBumpMs = -Infinity;
  private lastTrail: { x: number; z: number };
  private boostLockout = false;
  private sweepTick = 0;
  private cachedDiscoveredIds: string[] = [];
  private discoveredDirty = true;

  private readonly gridCellSize: number;
  private readonly gridCols: number;
  private readonly gridRows: number;
  private readonly gridOriginX: number;
  private readonly gridOriginZ: number;
  private readonly wallGrid: number[][];
  private readonly overflowWalls: number[] = [];
  private readonly wallStamp: Int32Array;
  private stampCounter = 0;

  constructor(maze: MazeData, speedLevel = 5) {
    this.maze = maze;
    this.gridCellSize = Math.max(1e-3, maze.cellSize);
    this.gridCols = Math.max(1, maze.cols);
    this.gridRows = Math.max(1, maze.rows);
    this.gridOriginX = -maze.width / 2;
    this.gridOriginZ = -maze.height / 2;
    this.wallGrid = Array.from({ length: this.gridCols * this.gridRows }, () => []);
    this.wallStamp = new Int32Array(maze.walls.length);
    this.buildSpatialIndex();

    this.state = createInitialBotState(maze, speedLevel);
    this.lastTrail = { x: this.state.x, z: this.state.z };
    this.trail = [{ ...this.lastTrail }];
    this.scan(0);
  }

  private buildSpatialIndex(): void {
    const pad = WALL_INDEX_PAD_M;
    const minGridX = this.gridOriginX - pad;
    const maxGridX = this.gridOriginX + this.gridCols * this.gridCellSize + pad;
    const minGridZ = this.gridOriginZ - pad;
    const maxGridZ = this.gridOriginZ + this.gridRows * this.gridCellSize + pad;

    for (let i = 0; i < this.maze.walls.length; i++) {
      const w = this.maze.walls[i];
      const minX = Math.min(w.x1, w.x2) - pad;
      const maxX = Math.max(w.x1, w.x2) + pad;
      const minZ = Math.min(w.z1, w.z2) - pad;
      const maxZ = Math.max(w.z1, w.z2) + pad;

      if (maxX < minGridX || minX > maxGridX || maxZ < minGridZ || minZ > maxGridZ) {
        this.overflowWalls.push(i);
        continue;
      }

      const c0 = this.toCol(minX);
      const c1 = this.toCol(maxX);
      const r0 = this.toRow(minZ);
      const r1 = this.toRow(maxZ);
      for (let r = r0; r <= r1; r++) {
        const rowOffset = r * this.gridCols;
        for (let c = c0; c <= c1; c++) {
          this.wallGrid[rowOffset + c].push(i);
        }
      }
    }
  }

  private toCol(x: number): number {
    const c = Math.floor((x - this.gridOriginX) / this.gridCellSize);
    return c < 0 ? 0 : c >= this.gridCols ? this.gridCols - 1 : c;
  }

  private toRow(z: number): number {
    const r = Math.floor((z - this.gridOriginZ) / this.gridCellSize);
    return r < 0 ? 0 : r >= this.gridRows ? this.gridRows - 1 : r;
  }

  private nextStamp(): number {
    if (this.stampCounter === 0x7fffffff) {
      this.wallStamp.fill(0);
      this.stampCounter = 1;
      return 1;
    }
    return ++this.stampCounter;
  }

  reset(): void {
    const lvl = this.state.speedLevel;
    this.state = createInitialBotState(this.maze, lvl);
    this.boostLockout = false;
    this.sweepTick = 0;
    this.sensors = [];
    this.discovered.clear();
    this.cachedDiscoveredIds = [];
    this.discoveredDirty = true;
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
  step(
    input: MazeDriveInput,
    dt: number,
    nowMs: number,
    sensorRangeCm?: number,
    blindAssist = false,
  ): MazeStepResult {
    if (sensorRangeCm !== undefined) this.sensorRangeCm = sensorRangeCm;
    dt = Math.min(Math.max(dt, 0), 0.05);
    const s = this.state;
    const baseSpeedLevel = Math.min(
      9,
      Math.max(
        1,
        Math.round(
          input.speedLevel >= BOOST_SPEED_LEVEL ? s.speedLevel : input.speedLevel || s.speedLevel,
        ),
      ),
    );
    s.speedLevel = baseSpeedLevel;
    let bumped = false;

    if (!this.finished && dt > 0) {
      this.elapsedMs += dt * 1000;
      const wantBoost =
        (Boolean(input.boost) || input.speedLevel >= BOOST_SPEED_LEVEL) &&
        !this.boostLockout &&
        s.boostEnergy > 0;
      if (wantBoost) {
        s.boosting = true;
        s.boostEnergy = Math.max(0, s.boostEnergy - MAZE_BOOST_DRAIN_PER_SEC * dt);
        if (s.boostEnergy === 0) {
          this.boostLockout = true;
          s.boosting = false;
        }
      } else {
        s.boosting = false;
        s.boostEnergy = Math.min(100, s.boostEnergy + MAZE_BOOST_RECHARGE_PER_SEC * dt);
        if (s.boostEnergy >= BOOST_LOCKOUT_CLEAR_ENERGY) {
          this.boostLockout = false;
        }
      }

      const maxV = blindAssist
        ? (0.19 + baseSpeedLevel * 0.052) * (s.boosting ? 1.52 : 1.0)
        : (0.22 + baseSpeedLevel * 0.065) * (s.boosting ? 1.72 : 1.0);
      const maxW = blindAssist
        ? (1.30 + baseSpeedLevel * 0.17) * (s.boosting ? 1.08 : 1.0)
        : (1.7 + baseSpeedLevel * 0.25) * (s.boosting ? 1.15 : 1.0);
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
      const accel = (2.3 + baseSpeedLevel * 0.45) * (s.boosting ? 1.45 : 1.0);
      const brakeMult = wantV === 0 ? (blindAssist ? 2.3 : 1.6) : 1;
      const nextV = approach(curV, wantV, accel * dt * brakeMult);
      const omegaRate = blindAssist ? (wantW === 0 ? 22 : 16) : 14;
      s.omega = approach(s.omega, wantW, omegaRate * dt);
      s.yaw = normAngle(s.yaw + s.omega * dt);
      const hx = Math.sin(s.yaw);
      const hz = Math.cos(s.yaw);
      // Preserve tangential slide velocity across steps while applying heading drive
      const prevFwd = s.vx * hx + s.vz * hz;
      const latX = s.vx - hx * prevFwd;
      const latZ = s.vz - hz * prevFwd;
      const latDecay = Math.exp(-dt * 14);
      s.vx = hx * nextV + latX * latDecay;
      s.vz = hz * nextV + latZ * latDecay;

      const px = s.x;
      const pz = s.z;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      bumped = this.resolveCollisions(nowMs);
      this.distanceM += Math.hypot(s.x - px, s.z - pz);
    } else if (this.finished) {
      s.boosting = false;
    }
    this.scan(nowMs);

    const distFromLastTrail = Math.hypot(this.lastTrail.x - s.x, this.lastTrail.z - s.z);
    if (distFromLastTrail >= TRAIL_STEP_M) {
      this.lastTrail = { x: s.x, z: s.z };
      this.trail.push(bumped ? { x: s.x, z: s.z, t: nowMs, bumped: true } : { x: s.x, z: s.z, t: nowMs });
    } else if (bumped) {
      if (distFromLastTrail >= 0.015) {
        this.lastTrail = { x: s.x, z: s.z };
        this.trail.push({ x: s.x, z: s.z, t: nowMs, bumped: true });
      } else if (this.trail.length > 0) {
        this.trail[this.trail.length - 1].bumped = true;
      }
    }
    const f = this.maze.finish;
    if (!this.finished && Math.hypot(s.x - f.x, s.z - f.z) < f.radius + 0.04) {
      this.finished = true;
      this.finishDiscovered = true;
      s.boosting = false;
      s.vx = 0;
      s.vz = 0;
      s.omega = 0;
    }
    return { ...this.snapshotFull(), bumpedThisStep: bumped };
  }

  private resolveWallCollision(w: WallSegment): boolean {
    const s = this.state;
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
    if (d >= EFFECTIVE_COLLISION_RADIUS_M) return false;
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
    const push = EFFECTIVE_COLLISION_RADIUS_M - d;
    s.x += dx * push;
    s.z += dz * push;
    // Subtle doorway corner-bevel nudge when grazing a segment endpoint
    if (t === 0 || t === 1) {
      const tx = -dz;
      const tz = dx;
      const vt = s.vx * tx + s.vz * tz;
      if (Math.abs(vt) > 0.02) {
        const bevel = Math.min(0.0045, push * 0.45) * Math.sign(vt);
        s.x += tx * bevel;
        s.z += tz * bevel;
      }
    }
    // remove velocity into the wall so tangential slide velocity is preserved
    const vn = s.vx * dx + s.vz * dz;
    if (vn < 0) {
      s.vx -= vn * dx;
      s.vz -= vn * dz;
    }
    return push > 0.002;
  }

  private resolveCollisions(nowMs: number): boolean {
    const s = this.state;
    const pad = EFFECTIVE_COLLISION_RADIUS_M + WALL_INDEX_PAD_M;
    const walls = this.maze.walls;
    let hit = false;
    for (let iter = 0; iter < 2; iter++) {
      const stamp = this.nextStamp();
      const c0 = this.toCol(s.x - pad);
      const c1 = this.toCol(s.x + pad);
      const r0 = this.toRow(s.z - pad);
      const r1 = this.toRow(s.z + pad);
      for (let r = r0; r <= r1; r++) {
        const rowOffset = r * this.gridCols;
        for (let c = c0; c <= c1; c++) {
          const bucket = this.wallGrid[rowOffset + c];
          for (let k = 0; k < bucket.length; k++) {
            const wi = bucket[k];
            if (this.wallStamp[wi] === stamp) continue;
            this.wallStamp[wi] = stamp;
            if (this.resolveWallCollision(walls[wi])) hit = true;
          }
        }
      }
      for (let k = 0; k < this.overflowWalls.length; k++) {
        const wi = this.overflowWalls[k];
        if (this.wallStamp[wi] === stamp) continue;
        this.wallStamp[wi] = stamp;
        if (this.resolveWallCollision(walls[wi])) hit = true;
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
    const ex = ox + dx * rangeM;
    const ez = oz + dz * rangeM;
    const c0 = this.toCol(Math.min(ox, ex));
    const c1 = this.toCol(Math.max(ox, ex));
    const r0 = this.toRow(Math.min(oz, ez));
    const r1 = this.toRow(Math.max(oz, ez));
    const stamp = this.nextStamp();
    const walls = this.maze.walls;
    let bestT = rangeM;
    let bestWall: WallSegment | null = null;

    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * this.gridCols;
      for (let c = c0; c <= c1; c++) {
        const bucket = this.wallGrid[rowOffset + c];
        for (let k = 0; k < bucket.length; k++) {
          const wi = bucket[k];
          if (this.wallStamp[wi] === stamp) continue;
          this.wallStamp[wi] = stamp;
          const w = walls[wi];
          const t = raySegment(ox, oz, dx, dz, w);
          if (t !== null && t <= bestT && (bestWall === null || t < bestT)) {
            bestT = t;
            bestWall = w;
          }
        }
      }
    }
    for (let k = 0; k < this.overflowWalls.length; k++) {
      const wi = this.overflowWalls[k];
      if (this.wallStamp[wi] === stamp) continue;
      this.wallStamp[wi] = stamp;
      const w = walls[wi];
      const t = raySegment(ox, oz, dx, dz, w);
      if (t !== null && t <= bestT && (bestWall === null || t < bestT)) {
        bestT = t;
        bestWall = w;
      }
    }
    return bestWall ? { t: bestT, wall: bestWall } : null;
  }

  private scan(nowMs: number): void {
    const s = this.state;
    const rangeM = this.sensorRangeCm / 100;
    const runSweep = (this.sweepTick & 1) === 0 || this.elapsedMs === 0;
    this.sweepTick++;
    // Alternating-tick 180° discovery sweep (25 rays, 7.5° spacing); 5 telemetry rays always run.
    if (runSweep) {
      for (let i = 0; i < SWEEP_RAY_COUNT; i++) {
        const rel = (-90 + (180 * i) / (SWEEP_RAY_COUNT - 1)) * DEG;
        const hit = this.cast(s.x, s.z, s.yaw - rel, rangeM);
        if (hit) {
          if (!this.discovered.has(hit.wall.id)) {
            this.discovered.add(hit.wall.id);
            this.discoveredDirty = true;
          }
          this.lastHitTimes[hit.wall.id] = nowMs;
        }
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

  private getDiscoveredWallIds(): string[] {
    if (this.discoveredDirty) {
      this.cachedDiscoveredIds = Array.from(this.discovered);
      this.discoveredDirty = false;
    }
    return this.cachedDiscoveredIds;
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
      discoveredWallIds: this.getDiscoveredWallIds(),
      trail: this.trail,
      finishDiscovered: this.finishDiscovered,
    };
  }

  private snapshotFull() {
    return {
      state: this.state,
      sensors: this.sensors,
      stats: this.stats(),
      discovered: this.discovered,
      discoveredWallIds: this.getDiscoveredWallIds(),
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
