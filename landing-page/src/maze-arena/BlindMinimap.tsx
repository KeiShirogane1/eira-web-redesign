import { useEffect, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import { generateMaze } from './mazeGenerator';
import type { MazeAlgorithm, MazeBotState, MazeData } from './types';

export interface MinimapData {
  maze: MazeData;
  state: MazeBotState;
  discoveredWallIds: string[];
  trail: Array<{ x: number; z: number }>;
  finishDiscovered: boolean;
  wallBumps: number;
  mappedPct: number;
}

const BRIGHT_RECENT = 14;
const LOCAL_RADAR_DIAMETER_M = 5.2;

function drawMap(
  canvas: HTMLCanvasElement,
  data: MinimapData,
  wallIndex: Map<string, MazeData['walls'][number]>,
  revealAll: boolean,
  circular: boolean,
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (!cssW || !cssH) return;
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const { maze, state } = data;
  const cx = cssW / 2;
  const cy = cssH / 2;
  const radius = Math.min(cssW, cssH) / 2;

  ctx.save();
  if (circular) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 1, 0, Math.PI * 2);
    ctx.clip();
  }
  ctx.fillStyle = '#020408';
  ctx.fillRect(0, 0, cssW, cssH);

  // Circular radar uses a robot-centered local window (~5.2m diameter) so corridors stay
  // crisp on larger mazes; modal fits the full maze bounding box.
  const scale = circular
    ? (radius * 2) / LOCAL_RADAR_DIAMETER_M
    : Math.min((cssW * 0.92) / maze.width, (cssH * 0.92) / maze.height);
  const px = circular
    ? (x: number) => cx + (x - state.x) * scale
    : (x: number) => cx + x * scale;
  const py = circular
    ? (z: number) => cy + (z - state.z) * scale
    : (z: number) => cy + z * scale;

  // Muted slate radar rings + crosshair
  ctx.strokeStyle = 'rgba(148,163,184,0.10)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, (radius * i) / 3.2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();

  if (!circular) {
    ctx.strokeStyle = 'rgba(148,163,184,0.16)';
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(px(-maze.width / 2), py(-maze.height / 2), maze.width * scale, maze.height * scale);
    ctx.setLineDash([]);
  }

  // Discovered walls: muted slate for older walls, crisp cyan for recently sensed walls.
  const localHalfSpan = circular ? LOCAL_RADAR_DIAMETER_M * 0.6 : Infinity;
  ctx.lineCap = 'round';
  const wallPass = (bright: boolean) => {
    ctx.beginPath();
    if (revealAll) {
      if (!bright) {
        ctx.shadowBlur = 0;
        return;
      }
      for (let i = 0; i < maze.walls.length; i++) {
        const w = maze.walls[i];
        if (circular) {
          const minX = Math.min(w.x1, w.x2);
          const maxX = Math.max(w.x1, w.x2);
          const minZ = Math.min(w.z1, w.z2);
          const maxZ = Math.max(w.z1, w.z2);
          if (
            maxX < state.x - localHalfSpan ||
            minX > state.x + localHalfSpan ||
            maxZ < state.z - localHalfSpan ||
            minZ > state.z + localHalfSpan
          ) {
            continue;
          }
        }
        ctx.moveTo(px(w.x1), py(w.z1));
        ctx.lineTo(px(w.x2), py(w.z2));
      }
    } else {
      const ids = data.discoveredWallIds;
      const recentFrom = Math.max(0, ids.length - BRIGHT_RECENT);
      for (let i = 0; i < ids.length; i++) {
        const isBright = i >= recentFrom;
        if (isBright !== bright) continue;
        const w = wallIndex.get(ids[i]);
        if (!w) continue;
        if (circular) {
          const minX = Math.min(w.x1, w.x2);
          const maxX = Math.max(w.x1, w.x2);
          const minZ = Math.min(w.z1, w.z2);
          const maxZ = Math.max(w.z1, w.z2);
          if (
            maxX < state.x - localHalfSpan ||
            minX > state.x + localHalfSpan ||
            maxZ < state.z - localHalfSpan ||
            minZ > state.z + localHalfSpan
          ) {
            continue;
          }
        }
        ctx.moveTo(px(w.x1), py(w.z1));
        ctx.lineTo(px(w.x2), py(w.z2));
      }
    }
    if (bright) {
      ctx.strokeStyle = '#06B6D4';
      ctx.shadowColor = '#06B6D4';
      ctx.shadowBlur = circular ? 4 : 6;
      ctx.lineWidth = circular ? 1.8 : 2.6;
    } else {
      ctx.strokeStyle = '#475569';
      ctx.shadowBlur = 0;
      ctx.lineWidth = circular ? 1.4 : 2.1;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  };
  wallPass(false);
  wallPass(true);

  // Trail
  if (data.trail.length > 1) {
    ctx.beginPath();
    data.trail.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p.x), py(p.z)) : ctx.lineTo(px(p.x), py(p.z))));
    ctx.strokeStyle = 'rgba(240,90,26,0.34)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  // Finish (only once found or God View)
  if (data.finishDiscovered || revealAll) {
    const r = Math.max(4, maze.finish.radius * scale);
    ctx.beginPath();
    ctx.arc(px(maze.finish.x), py(maze.finish.z), r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(16,185,129,0.28)';
    ctx.fill();
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Robot + heading arrow (crisp orange)
  const rx = px(state.x);
  const ry = py(state.z);
  const hx = Math.sin(state.yaw);
  const hz = Math.cos(state.yaw);
  const len = circular ? 9 : 14;
  ctx.fillStyle = '#F05A1A';
  ctx.beginPath();
  ctx.moveTo(rx + hx * len, ry + hz * len);
  ctx.lineTo(rx - hx * len * 0.55 - hz * len * 0.5, ry - hz * len * 0.55 + hx * len * 0.5);
  ctx.lineTo(rx - hx * len * 0.55 + hz * len * 0.5, ry - hz * len * 0.55 - hx * len * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function useMapCanvas(
  data: MinimapData,
  revealAll: boolean,
  circular: boolean,
  active: boolean,
) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wallIndex = useMemo(() => new Map(data.maze.walls.map((w) => [w.id, w])), [data.maze]);
  useEffect(() => {
    if (!active || !ref.current) return;
    drawMap(ref.current, data, wallIndex, revealAll, circular);
  }, [data, wallIndex, revealAll, circular, active]);
  useEffect(() => {
    if (!active) return;
    const onResize = () =>
      ref.current && drawMap(ref.current, data, wallIndex, revealAll, circular);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [data, wallIndex, revealAll, circular, active]);
  return { ref };
}

export const MAZE_ALGORITHM_INFO: Record<MazeAlgorithm, { title: string; summary: string }> = {
  'dfs-corridor': {
    title: 'DFS Corridor',
    summary: 'Long winding single-path tunnels with deep dead ends.',
  },
  'prim-branching': {
    title: 'Prim Branching',
    summary: 'Short frequent forks and tree-like junctions from start.',
  },
  'braided-loops': {
    title: 'Braided Loops',
    summary: 'Interconnected loops with alternate routes and fewer dead ends.',
  },
};

function setupCanvas(canvas: HTMLCanvasElement, cssW: number, cssH: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  return ctx;
}

function strokeWalls(
  ctx: CanvasRenderingContext2D,
  maze: MazeData,
  px: (x: number) => number,
  py: (z: number) => number,
  color: string,
  width: number,
) {
  ctx.beginPath();
  for (const w of maze.walls) {
    ctx.moveTo(px(w.x1), py(w.z1));
    ctx.lineTo(px(w.x2), py(w.z2));
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

const PREVIEW_SIZE = 144;

export function MazeAlgoPreview({
  algorithm,
  className,
}: {
  algorithm: MazeAlgorithm;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const maze = useMemo(
    () =>
      generateMaze({
        seed: 'REF-MAP',
        difficulty: 'easy',
        algorithm,
        finishPlacement: 'corner-end',
        visionMode: 'blind',
      }),
    [algorithm],
  );
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = setupCanvas(canvas, PREVIEW_SIZE, PREVIEW_SIZE);
    if (!ctx) return;
    ctx.fillStyle = '#020408';
    ctx.fillRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    const scale = Math.min((PREVIEW_SIZE - 12) / maze.width, (PREVIEW_SIZE - 12) / maze.height);
    const px = (x: number) => PREVIEW_SIZE / 2 + x * scale;
    const py = (z: number) => PREVIEW_SIZE / 2 + z * scale;
    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(px(-maze.width / 2)) + 0.5,
      Math.round(py(-maze.height / 2)) + 0.5,
      Math.round(maze.width * scale),
      Math.round(maze.height * scale),
    );
    strokeWalls(ctx, maze, px, py, '#22d3ee', 1.4);
    ctx.fillStyle = '#F05A1A';
    ctx.beginPath();
    ctx.arc(px(maze.start.x), py(maze.start.z), 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    ctx.arc(px(maze.finish.x), py(maze.finish.z), 3.4, 0, Math.PI * 2);
    ctx.fill();
  }, [maze]);
  const info = MAZE_ALGORITHM_INFO[algorithm];
  return (
    <div
      className={`rounded-xl border border-cyan-400/35 bg-[#060D19] p-2.5 shadow-2xl ${className ?? ''}`}
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`${info.title} reference maze`}
        width={PREVIEW_SIZE}
        height={PREVIEW_SIZE}
        style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE }}
        className="mx-auto block rounded-md bg-[#020408]"
      />
      <p className="mt-2 font-['Space_Grotesk'] text-sm font-semibold text-white">{info.title}</p>
      <p className="mt-0.5 max-w-[144px] text-[11px] leading-snug text-slate-400">{info.summary}</p>
    </div>
  );
}

function drawTrailHistory(canvas: HTMLCanvasElement, data: MinimapData, finished: boolean) {
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (!cssW || !cssH) return;
  const ctx = setupCanvas(canvas, cssW, cssH);
  if (!ctx) return;
  const { maze, state } = data;
  ctx.fillStyle = '#020408';
  ctx.fillRect(0, 0, cssW, cssH);
  const scale = Math.min((cssW * 0.92) / maze.width, (cssH * 0.92) / maze.height);
  const px = (x: number) => cssW / 2 + x * scale;
  const py = (z: number) => cssH / 2 + z * scale;

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1;
  ctx.strokeRect(
    Math.round(px(-maze.width / 2)) + 0.5,
    Math.round(py(-maze.height / 2)) + 0.5,
    Math.round(maze.width * scale),
    Math.round(maze.height * scale),
  );
  strokeWalls(ctx, maze, px, py, '#38bdf8', Math.max(1.4, Math.min(2.4, scale * 0.06)));

  const pts = [{ x: maze.start.x, z: maze.start.z }, ...data.trail, { x: state.x, z: state.z }];
  const endColor = finished ? '#10B981' : '#38bdf8';
  if (pts.length > 1) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    const grad = ctx.createLinearGradient(px(a.x), py(a.z), px(b.x), py(b.z));
    grad.addColorStop(0, '#F05A1A');
    grad.addColorStop(0.5, '#F59E0B');
    grad.addColorStop(1, endColor);
    const trace = () => {
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p.x), py(p.z)) : ctx.lineTo(px(p.x), py(p.z))));
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    trace();
    ctx.strokeStyle = 'rgba(245,158,11,0.22)';
    ctx.lineWidth = 6;
    ctx.stroke();
    trace();
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  // Finish target ring
  const fr = Math.max(6, maze.finish.radius * scale);
  ctx.beginPath();
  ctx.arc(px(maze.finish.x), py(maze.finish.z), fr, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(16,185,129,0.22)';
  ctx.fill();
  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#10B981';
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('FINISH', px(maze.finish.x), py(maze.finish.z) - fr - 2);

  // Start marker
  ctx.beginPath();
  ctx.arc(px(maze.start.x), py(maze.start.z), 5, 0, Math.PI * 2);
  ctx.fillStyle = '#F05A1A';
  ctx.fill();
  ctx.strokeStyle = '#020408';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#F05A1A';
  ctx.textBaseline = 'top';
  ctx.fillText('START', px(maze.start.x), py(maze.start.z) + 8);

  // Final robot arrow
  const rx = px(state.x);
  const ry = py(state.z);
  const hx = Math.sin(state.yaw);
  const hz = Math.cos(state.yaw);
  const len = 10;
  ctx.fillStyle = endColor;
  ctx.strokeStyle = '#020408';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rx + hx * len, ry + hz * len);
  ctx.lineTo(rx - hx * len * 0.55 - hz * len * 0.5, ry - hz * len * 0.55 + hx * len * 0.5);
  ctx.lineTo(rx - hx * len * 0.55 + hz * len * 0.5, ry - hz * len * 0.55 - hx * len * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

export function TrailHistoryMap({ data, finished }: { data: MinimapData; finished: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    drawTrailHistory(canvas, data, finished);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => drawTrailHistory(canvas, data, finished));
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [data, finished]);
  const chip =
    'inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5';
  return (
    <div className="w-full">
      <canvas
        ref={ref}
        role="img"
        aria-label="Full maze with your complete path trail"
        className="mx-auto block aspect-square max-h-[260px] w-full rounded-xl border border-white/12 bg-[#020408]"
      />
      <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 font-mono text-[10px] text-slate-300">
        <span className={chip}>
          <i className="inline-block h-0.5 w-3 bg-[#38bdf8]" />All Walls
        </span>
        <span className={chip}>
          <i className="inline-block h-1 w-3 rounded-full bg-gradient-to-r from-[#F05A1A] via-[#F59E0B] to-[#10B981]" />
          Your Path Trail
        </span>
        <span className={chip}>
          <i className="inline-block h-2 w-2 rounded-full bg-[#F05A1A]" />Start
        </span>
        <span className={chip}>
          <i className="inline-block h-2 w-2 rounded-full border border-[#10B981]" />Finish
        </span>
        <span className={chip}>
          <i className={`inline-block h-2 w-2 rounded-full ${finished ? 'bg-[#10B981]' : 'bg-[#38bdf8]'}`} />
          Final Spot
        </span>
      </div>
    </div>
  );
}

export function BlindMinimap({
  data,
  revealAll,
  onOpen,
}: {
  data: MinimapData;
  revealAll: boolean;
  onOpen: () => void;
}) {
  const { ref } = useMapCanvas(data, revealAll, true, true);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open full map. ${data.mappedPct}% mapped`}
      className="group relative h-[124px] w-[124px] shrink-0 cursor-pointer overflow-hidden rounded-full border border-slate-500/40 bg-[#020408] shadow-[0_0_24px_rgba(2,4,8,0.85)] transition-colors hover:border-cyan-400/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F05A1A] sm:h-[196px] sm:w-[196px] [@media(max-height:500px)]:h-[112px] [@media(max-height:500px)]:w-[112px]"
    >
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-[#020408]/90 px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-cyan-300 sm:text-[10px]">
        {data.mappedPct}% MAPPED
      </span>
    </button>
  );
}

export function FullMapModal({
  data,
  revealAll,
  open,
  onClose,
}: {
  data: MinimapData;
  revealAll: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const { ref } = useMapCanvas(data, revealAll, false, open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Full map"
    >
      <div
        className="w-full max-w-[640px] rounded-xl border border-white/10 bg-[#060D19] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <h2 className="font-['Space_Grotesk'] text-lg font-semibold text-white">Explored map</h2>
            <p className="font-mono text-xs text-slate-400">
              {data.mappedPct}% mapped · {data.wallBumps} wall {data.wallBumps === 1 ? 'bump' : 'bumps'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-300 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <canvas ref={ref} className="aspect-square w-full rounded-lg border border-white/10 bg-[#020408]" />
        <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
            <i className="inline-block h-2 w-2 rounded-full bg-[#06B6D4]" />Sensed wall
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
            <i className="inline-block h-2 w-2 rounded-full bg-[#475569]" />Older wall
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
            <i className="inline-block h-2 w-2 rounded-full bg-[#F05A1A]" />Robot
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
            <i className="inline-block h-2 w-2 rounded-full bg-[#10B981]" />Finish (once found)
          </span>
          <span className="ml-auto text-slate-400">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
