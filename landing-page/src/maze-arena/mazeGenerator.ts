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

export function getMazeGrid(
  difficulty: MazeDifficulty,
  visionMode: MazeVisionMode = 'open-eyes',
): { cols: number; rows: number; cellSize: number } {
  return visionMode === 'blind' ? BLIND_MAZE_GRID[difficulty] : MAZE_GRID[difficulty];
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
    visionMode === 'blind' ? `${seed}|${difficulty}|blind` : `${seed}|${difficulty}`,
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
  const startCell: [number, number] = [0, rows - 1];
  const finishCell: [number, number] =
    finishPlacement === 'corner-end' ? [cols - 1, 0] : [Math.floor(cols / 2), Math.floor(rows / 2)];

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
