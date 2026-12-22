import type {
  FinishPlacement,
  MazeAlgorithm,
  MazeData,
  MazeDifficulty,
  MazeVisionMode,
  WallSegment,
} from './types';

export const MAZE_GRID: Record<MazeDifficulty, { cols: number; rows: number; cellSize: number }> = {
  easy: { cols: 10, rows: 10, cellSize: 0.72 },
  medium: { cols: 15, rows: 15, cellSize: 0.68 },
  hard: { cols: 21, rows: 21, cellSize: 0.64 },
};

export const BLIND_MAZE_GRID: Record<MazeDifficulty, { cols: number; rows: number; cellSize: number }> = {
  easy: { cols: 9, rows: 9, cellSize: 0.80 },
  medium: { cols: 12, rows: 12, cellSize: 0.76 },
  hard: { cols: 16, rows: 16, cellSize: 0.72 },
};

export const TOTAL_BLACKOUT_MAZE_GRID: Record<
  MazeDifficulty,
  { cols: number; rows: number; cellSize: number }
> = {
  easy: { cols: 11, rows: 11, cellSize: 0.78 },
  medium: { cols: 15, rows: 15, cellSize: 0.74 },
  hard: { cols: 19, rows: 19, cellSize: 0.70 },
};

export function getMazeGrid(
  difficulty: MazeDifficulty,
  visionMode: MazeVisionMode = 'open-eyes',
): { cols: number; rows: number; cellSize: number } {
  if (visionMode === 'total-blackout') return TOTAL_BLACKOUT_MAZE_GRID[difficulty];
  if (visionMode === 'blind') return BLIND_MAZE_GRID[difficulty];
  return MAZE_GRID[difficulty];
}

const ALGORITHMS: MazeAlgorithm[] = ['dfs-corridor', 'prim-branching', 'braided-loops'];
const PLACEMENTS: FinishPlacement[] = ['corner-end', 'center-core'];

function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed: string): () => number {
  return mulberry32(xmur3(seed)());
}

export function randomSeed(): string {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}

// Directions: 0=N(-z) 1=E(+x) 2=S(+z) 3=W(-x)
const DX = [0, 1, 0, -1];
const DZ = [-1, 0, 1, 0];

export interface GenerateMazeOptions {
  seed?: string;
  difficulty?: MazeDifficulty;
  algorithm?: MazeAlgorithm;
  finishPlacement?: FinishPlacement;
  visionMode?: MazeVisionMode;
}

export function generateMaze(opts: GenerateMazeOptions = {}): MazeData {
  const seed = opts.seed && opts.seed.length > 0 ? opts.seed : randomSeed();
  const difficulty = opts.difficulty ?? 'easy';
  const visionMode = opts.visionMode ?? 'open-eyes';
  const { cols, rows, cellSize } = getMazeGrid(difficulty, visionMode);
  const rng = makeRng(
    visionMode === 'total-blackout'
      ? `${seed}|${difficulty}|total-blackout`
      : visionMode === 'blind'
        ? `${seed}|${difficulty}|blind`
        : `${seed}|${difficulty}`,
  );
  // Always consume the choices so identical seeds stay deterministic.
  const algoPick = ALGORITHMS[Math.floor(rng() * ALGORITHMS.length)];
  const placePick = PLACEMENTS[Math.floor(rng() * PLACEMENTS.length)];
  const algorithm = opts.algorithm ?? algoPick;
  const finishPlacement = opts.finishPlacement ?? placePick;

  // open[c][r][d] = passage exists from cell (c,r) in direction d
  const open: boolean[][][] = Array.from({ length: cols }, () =>
    Array.from({ length: rows }, () => [false, false, false, false]),
  );
  const inside = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows;
  const carve = (c: number, r: number, d: number) => {
    open[c][r][d] = true;
    open[c + DX[d]][r + DZ[d]][(d + 2) % 4] = true;
  };
  const shuffle = <T,>(arr: T[]): T[] => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const visited = Array.from({ length: cols }, () => new Array<boolean>(rows).fill(false));
  if (algorithm === 'prim-branching') {
    const frontier: Array<[number, number, number]> = [];
    const addFrontier = (c: number, r: number) => {
      visited[c][r] = true;
      for (let d = 0; d < 4; d++) {
        const nc = c + DX[d];
        const nr = r + DZ[d];
        if (inside(nc, nr) && !visited[nc][nr]) frontier.push([c, r, d]);
      }
    };
    addFrontier(0, 0);
    while (frontier.length) {
      const idx = Math.floor(rng() * frontier.length);
      const [c, r, d] = frontier[idx];
      frontier[idx] = frontier[frontier.length - 1];
      frontier.pop();
      const nc = c + DX[d];
      const nr = r + DZ[d];
      if (visited[nc][nr]) continue;
      carve(c, r, d);
      addFrontier(nc, nr);
    }
  } else {
    const stack: Array<[number, number]> = [[0, 0]];
    visited[0][0] = true;
    while (stack.length) {
      const [c, r] = stack[stack.length - 1];
      const dirs = shuffle([0, 1, 2, 3]).filter((d) => {
        const nc = c + DX[d];
        const nr = r + DZ[d];
        return inside(nc, nr) && !visited[nc][nr];
      });
      if (!dirs.length) {
        stack.pop();
        continue;
      }
      const d = dirs[0];
      carve(c, r, d);
      visited[c + DX[d]][r + DZ[d]] = true;
      stack.push([c + DX[d], r + DZ[d]]);
    }
    if (algorithm === 'braided-loops') {
      const candidates: Array<[number, number, number]> = [];
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          if (c + 1 < cols && !open[c][r][1]) candidates.push([c, r, 1]);
          if (r + 1 < rows && !open[c][r][2]) candidates.push([c, r, 2]);
        }
      }
      const target = Math.round(candidates.length * 0.22);
      shuffle(candidates)
        .slice(0, target)
        .forEach(([c, r, d]) => carve(c, r, d));
    }
  }

  // Start / finish cells
  // When finishPlacement is 'corner-end' (default), pick a deterministic seeded cell
  // anywhere in the far 38% of BFS-reachable chambers (not always top-right).
  const startCell: [number, number] = [0, rows - 1];
  let finishCell: [number, number] = [Math.floor(cols / 2), Math.floor(rows / 2)];
  if (finishPlacement === 'corner-end') {
    const dist = Array.from({ length: cols }, () => new Array<number>(rows).fill(-1));
    const bfsQ: Array<[number, number]> = [startCell];
    dist[startCell[0]][startCell[1]] = 0;
    let maxDist = 0;
    for (let qi = 0; qi < bfsQ.length; qi++) {
      const [c, r] = bfsQ[qi];
      const nextD = dist[c][r] + 1;
      for (let d = 0; d < 4; d++) {
        if (!open[c][r][d]) continue;
        const nc = c + DX[d];
        const nr = r + DZ[d];
        if (dist[nc][nr] === -1) {
          dist[nc][nr] = nextD;
          if (nextD > maxDist) maxDist = nextD;
          bfsQ.push([nc, nr]);
        }
      }
    }
    const minFarDist = Math.max(3, Math.floor(maxDist * 0.62));
    const farCells: Array<[number, number]> = [];
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (c === startCell[0] && r === startCell[1]) continue;
        if (dist[c][r] >= minFarDist) farCells.push([c, r]);
      }
    }
    finishCell = farCells.length
      ? farCells[Math.floor(rng() * farCells.length)]
      : [cols - 1, 0];
  }

  // Dead-end cap: total-blackout uses denser dead ends (easy: 5, medium: 6, hard: 7);
  // blind & open-eyes stay compact (easy: 1-2, medium: 3, hard: 4).
  const targetDeadEnds =
    visionMode === 'total-blackout'
      ? difficulty === 'easy'
        ? 5
        : difficulty === 'medium'
          ? 6
          : 7
      : difficulty === 'easy'
        ? rng() < 0.35
          ? 1
          : 2
        : difficulty === 'medium'
          ? 3
          : 4;
  pruneDeadEndsToTarget(open, cols, rows, startCell, finishCell, targetDeadEnds, rng);

  // BFS solvability check (spanning tree guarantees this; verified anyway)
  const seen = Array.from({ length: cols }, () => new Array<boolean>(rows).fill(false));
  const queue: Array<[number, number]> = [startCell];
  seen[startCell[0]][startCell[1]] = true;
  for (let qi = 0; qi < queue.length; qi++) {
    const [c, r] = queue[qi];
    for (let d = 0; d < 4; d++) {
      if (!open[c][r][d]) continue;
      const nc = c + DX[d];
      const nr = r + DZ[d];
      if (!seen[nc][nr]) {
        seen[nc][nr] = true;
        queue.push([nc, nr]);
      }
    }
  }
  if (!seen[finishCell[0]][finishCell[1]]) {
    throw new Error('Maze generation produced an unsolvable maze');
  }

  const width = cols * cellSize;
  const height = rows * cellSize;
  const x0 = -width / 2;
  const z0 = -height / 2;
  const walls: WallSegment[] = [];
  // Horizontal walls (along x) on grid line r (0..rows); vertical walls (along z) on grid line c (0..cols)
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c < cols; c++) {
      const solid = r === 0 ? true : r === rows ? true : !open[c][r][0];
      if (!solid) continue;
      walls.push({
        id: `h-${c}-${r}`,
        x1: x0 + c * cellSize,
        z1: z0 + r * cellSize,
        x2: x0 + (c + 1) * cellSize,
        z2: z0 + r * cellSize,
        isOuter: r === 0 || r === rows,
      });
    }
  }
  for (let c = 0; c <= cols; c++) {
    for (let r = 0; r < rows; r++) {
      const solid = c === 0 ? true : c === cols ? true : !open[c][r][3];
      if (!solid) continue;
      walls.push({
        id: `v-${c}-${r}`,
        x1: x0 + c * cellSize,
        z1: z0 + r * cellSize,
        x2: x0 + c * cellSize,
        z2: z0 + (r + 1) * cellSize,
        isOuter: c === 0 || c === cols,
      });
    }
  }

  const cellCenter = (c: number, r: number) => ({
    x: x0 + (c + 0.5) * cellSize,
    z: z0 + (r + 0.5) * cellSize,
  });
  const s = cellCenter(startCell[0], startCell[1]);
  const openDirs = [0, 1, 2, 3].filter((d) => open[startCell[0]][startCell[1]][d]);
  const faceDir = openDirs.length ? openDirs[0] : 0;
  const yaw = Math.atan2(DX[faceDir], DZ[faceDir]);
  const f = cellCenter(finishCell[0], finishCell[1]);

  return {
    seed,
    difficulty,
    algorithm,
    finishPlacement,
    cols,
    rows,
    cellSize,
    width,
    height,
    walls,
    start: { x: s.x, z: s.z, yaw },
    finish: { x: f.x, z: f.z, radius: cellSize * 0.3 },
  };
}

function pruneDeadEndsToTarget(
  open: boolean[][][],
  cols: number,
  rows: number,
  startCell: [number, number],
  finishCell: [number, number],
  targetDeadEnds: number,
  rng: () => number,
): void {
  const inside = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows;
  const isSpecial = (c: number, r: number) =>
    (c === startCell[0] && r === startCell[1]) || (c === finishCell[0] && r === finishCell[1]);
  const degree = (c: number, r: number) =>
    (open[c][r][0] ? 1 : 0) +
    (open[c][r][1] ? 1 : 0) +
    (open[c][r][2] ? 1 : 0) +
    (open[c][r][3] ? 1 : 0);
  const carve = (c: number, r: number, d: number) => {
    open[c][r][d] = true;
    open[c + DX[d]][r + DZ[d]][(d + 2) % 4] = true;
  };
  const creates2x2Open = (c: number, r: number, d: number): boolean => {
    const nc = c + DX[d];
    const nr = r + DZ[d];
    // Temporarily open
    open[c][r][d] = true;
    open[nc][nr][(d + 2) % 4] = true;
    let found = false;
    const minC = Math.max(0, Math.min(c, nc) - 1);
    const maxC = Math.min(cols - 2, Math.max(c, nc));
    const minR = Math.max(0, Math.min(r, nr) - 1);
    const maxR = Math.min(rows - 2, Math.max(r, nr));
    for (let x = minC; x <= maxC && !found; x++) {
      for (let y = minR; y <= maxR && !found; y++) {
        // 2x2 block is completely open when all 4 internal edges between these 4 cells are open
        if (open[x][y][1] && open[x][y][2] && open[x + 1][y][2] && open[x][y + 1][1]) {
          found = true;
        }
      }
    }
    open[c][r][d] = false;
    open[nc][nr][(d + 2) % 4] = false;
    return found;
  };

  const collectDeadEnds = (): Array<[number, number]> => {
    const list: Array<[number, number]> = [];
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (!isSpecial(c, r) && degree(c, r) === 1) list.push([c, r]);
      }
    }
    return list;
  };

  const maxIter = cols * rows * 2;
  for (let iter = 0; iter < maxIter; iter++) {
    const deadEnds = collectDeadEnds();
    const excess = deadEnds.length - targetDeadEnds;
    if (excess <= 0) break;

    // Shuffle-order pick of a dead end that has at least one closed internal wall.
    const startIdx = Math.floor(rng() * deadEnds.length);
    let carved = false;
    for (let k = 0; k < deadEnds.length; k++) {
      const [c, r] = deadEnds[(startIdx + k) % deadEnds.length];
      const closedDirs: Array<{
        d: number;
        createsBox: boolean;
        nIsDead: boolean;
        nDeg: number;
        tie: number;
      }> = [];
      for (let d = 0; d < 4; d++) {
        if (open[c][r][d]) continue;
        const nc = c + DX[d];
        const nr = r + DZ[d];
        if (!inside(nc, nr)) continue;
        const nDeg = degree(nc, nr);
        closedDirs.push({
          d,
          createsBox: creates2x2Open(c, r, d),
          nIsDead: !isSpecial(nc, nr) && nDeg === 1,
          nDeg,
          tie: rng(),
        });
      }
      if (!closedDirs.length) continue;

      closedDirs.sort((a, b) => {
        if (a.createsBox !== b.createsBox) return a.createsBox ? 1 : -1;
        // When excess === 1, avoid removing 2 dead ends at once so we hit targetDeadEnds exactly.
        if (excess === 1 && a.nIsDead !== b.nIsDead) return a.nIsDead ? 1 : -1;
        // When excess >= 2, prefer connecting two adjacent dead ends to keep corridors tidy.
        if (excess >= 2 && a.nIsDead !== b.nIsDead) return a.nIsDead ? -1 : 1;
        if (a.nDeg !== b.nDeg) return a.nDeg - b.nDeg;
        return a.tie - b.tie;
      });
      carve(c, r, closedDirs[0].d);
      carved = true;
      break;
    }
    if (!carved) break;
  }
}

export interface RemainingPathResult {
  distanceM: number;
  waypoints: Array<{ x: number; z: number }>;
  cellSteps: number;
}

/**
 * Exact wall-respecting shortest corridor path (BFS) from (fromX, fromZ) to the maze finish.
 * Zero straight-line shortcuts through walls.
 */
export function computeShortestPathToFinish(
  maze: MazeData,
  fromX: number,
  fromZ: number,
): RemainingPathResult {
  const { cols, rows, cellSize, width, height, finish, walls } = maze;
  const x0 = -width / 2;
  const z0 = -height / 2;
  const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
  const toCell = (x: number, z: number): [number, number] => [
    clamp(Math.floor((x - x0) / cellSize), 0, cols - 1),
    clamp(Math.floor((z - z0) / cellSize), 0, rows - 1),
  ];
  const cellCenter = (c: number, r: number) => ({
    x: x0 + (c + 0.5) * cellSize,
    z: z0 + (r + 0.5) * cellSize,
  });

  const [sc, sr] = toCell(fromX, fromZ);
  const [fc, fr] = toCell(finish.x, finish.z);

  if (sc === fc && sr === fr) {
    const directDist = Math.hypot(finish.x - fromX, finish.z - fromZ);
    if (directDist <= finish.radius) {
      return {
        distanceM: 0,
        waypoints: [{ x: fromX, z: fromZ }],
        cellSteps: 0,
      };
    }
    return {
      distanceM: directDist,
      waypoints: [
        { x: fromX, z: fromZ },
        { x: finish.x, z: finish.z },
      ],
      cellSteps: 0,
    };
  }

  // Reconstruct blocked internal edges from maze.walls midpoints.
  const blocked = new Set<string>();
  const edgeKey = (c1: number, r1: number, c2: number, r2: number) =>
    c1 < c2 || (c1 === c2 && r1 < r2)
      ? `${c1},${r1}|${c2},${r2}`
      : `${c2},${r2}|${c1},${r1}`;
  for (const w of walls) {
    if (w.isOuter) continue;
    const mx = (w.x1 + w.x2) / 2;
    const mz = (w.z1 + w.z2) / 2;
    if (Math.abs(w.x1 - w.x2) < 1e-4) {
      const cLeft = Math.round((mx - x0) / cellSize) - 1;
      const r = Math.floor((mz - z0) / cellSize);
      if (cLeft >= 0 && cLeft + 1 < cols && r >= 0 && r < rows) {
        blocked.add(edgeKey(cLeft, r, cLeft + 1, r));
      }
    } else {
      const c = Math.floor((mx - x0) / cellSize);
      const rTop = Math.round((mz - z0) / cellSize) - 1;
      if (c >= 0 && c < cols && rTop >= 0 && rTop + 1 < rows) {
        blocked.add(edgeKey(c, rTop, c, rTop + 1));
      }
    }
  }

  // BFS from finish cell back to player cell for exact minimum corridor steps.
  const total = cols * rows;
  const dist = new Int32Array(total).fill(-1);
  const nextCell = new Int32Array(total).fill(-1);
  const q: number[] = [fr * cols + fc];
  dist[fr * cols + fc] = 0;
  for (let head = 0; head < q.length; head++) {
    const cur = q[head];
    const c = cur % cols;
    const r = (cur - c) / cols;
    if (c === sc && r === sr) break;
    const nd = dist[cur] + 1;
    for (let d = 0; d < 4; d++) {
      const nc = c + DX[d];
      const nr = r + DZ[d];
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      if (blocked.has(edgeKey(c, r, nc, nr))) continue;
      const ni = nr * cols + nc;
      if (dist[ni] !== -1) continue;
      dist[ni] = nd;
      nextCell[ni] = cur;
      q.push(ni);
    }
  }

  const startIdx = sr * cols + sc;
  if (dist[startIdx] < 0) {
    // Fallback if somehow isolated (never happens on valid mazes).
    const directDist = Math.hypot(finish.x - fromX, finish.z - fromZ);
    return {
      distanceM: directDist,
      waypoints: [
        { x: fromX, z: fromZ },
        { x: finish.x, z: finish.z },
      ],
      cellSteps: 0,
    };
  }

  // Reconstruct cell sequence from player's cell to finish cell.
  const cells: Array<[number, number]> = [];
  let cur = startIdx;
  while (cur !== -1) {
    const c = cur % cols;
    const r = (cur - c) / cols;
    cells.push([c, r]);
    if (c === fc && r === fr) break;
    cur = nextCell[cur];
  }

  // Build clean orthogonal corridor-center polyline:
  // (fromX, fromZ) -> orthogonal elbow inside start cell aligned toward cells[1] -> intermediate centers -> finish
  const waypoints: Array<{ x: number; z: number }> = [{ x: fromX, z: fromZ }];
  const [c1] = cells[1];
  const sCenter = cellCenter(sc, sr);
  const elbow =
    c1 !== sc
      ? { x: fromX, z: sCenter.z }
      : { x: sCenter.x, z: fromZ };
  if (Math.hypot(elbow.x - fromX, elbow.z - fromZ) > 0.01) {
    waypoints.push(elbow);
  }
  for (let i = 1; i < cells.length - 1; i++) {
    waypoints.push(cellCenter(cells[i][0], cells[i][1]));
  }
  waypoints.push({ x: finish.x, z: finish.z });

  let distanceM = 0;
  for (let i = 1; i < waypoints.length; i++) {
    distanceM += Math.hypot(
      waypoints[i].x - waypoints[i - 1].x,
      waypoints[i].z - waypoints[i - 1].z,
    );
  }

  return {
    distanceM,
    waypoints,
    cellSteps: cells.length - 1,
  };
}
