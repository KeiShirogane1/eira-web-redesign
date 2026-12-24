import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import { computeShortestPathToFinish, generateMaze, type RemainingPathResult } from './mazeGenerator';
import type { MazeAlgorithm, MazeBotState, MazeData, MazeVisionMode } from './types';

export interface MinimapRival {
  id?: string;
  x: number;
  z: number;
  bodyColor?: string;
  name?: string;
}

export interface MinimapData {
  maze: MazeData;
  state: MazeBotState;
  discoveredWallIds: string[];
  trail: Array<{ x: number; z: number; t?: number; bumped?: boolean }>;
  finishDiscovered: boolean;
  wallBumps: number;
  mappedPct: number;
  rivals?: MinimapRival[];
}

const BRIGHT_RECENT = 14;
const LOCAL_RADAR_DIAMETER_M = 5.2;
const TOTAL_BLACKOUT_RADAR_DIAMETER_M = 8.4;

function drawMap(
  canvas: HTMLCanvasElement,
  data: MinimapData,
  wallIndex: Map<string, MazeData['walls'][number]>,
  revealAll: boolean,
  circular: boolean,
  visionMode?: MazeVisionMode,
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
  const isTotalBlackout = visionMode === 'total-blackout' && !revealAll;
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

  // Circular radar uses a robot-centered local window (~5.2m, or wider ~8.4m in total-blackout
  // so the player can read their trail clearly); modal fits the full maze bounding box.
  const radarDiameterM = isTotalBlackout ? TOTAL_BLACKOUT_RADAR_DIAMETER_M : LOCAL_RADAR_DIAMETER_M;
  const scale = circular
    ? (radius * 2) / radarDiameterM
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

  if (!circular && !isTotalBlackout) {
    ctx.strokeStyle = 'rgba(148,163,184,0.16)';
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(px(-maze.width / 2), py(-maze.height / 2), maze.width * scale, maze.height * scale);
    ctx.setLineDash([]);
  }

  // Discovered walls: muted slate for older walls, crisp cyan for recently sensed walls.
  // Total Blackout draws ZERO walls on the minimap.
  if (!isTotalBlackout) {
    const localHalfSpan = circular ? radarDiameterM * 0.6 : Infinity;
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
  }

  // Trail
  if (isTotalBlackout) {
    const pts = data.trail.length > 0 ? [...data.trail, { x: state.x, z: state.z }] : [];
    if (pts.length > 1) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      const grad = ctx.createLinearGradient(px(first.x), py(first.z), px(last.x), py(last.z));
      grad.addColorStop(0, '#F05A1A');
      grad.addColorStop(0.55, '#F59E0B');
      grad.addColorStop(1, '#06B6D4');
      const traceTrail = () => {
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const tx = px(pts[i].x);
          const ty = py(pts[i].z);
          if (i === 0) ctx.moveTo(tx, ty);
          else ctx.lineTo(tx, ty);
        }
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      traceTrail();
      ctx.strokeStyle = 'rgba(6,182,212,0.22)';
      ctx.lineWidth = circular ? 5 : 6;
      ctx.stroke();
      traceTrail();
      ctx.strokeStyle = grad;
      ctx.lineWidth = circular ? 2.4 : 2.8;
      ctx.stroke();
    }
  } else if (data.trail.length > 1) {
    ctx.beginPath();
    data.trail.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p.x), py(p.z)) : ctx.lineTo(px(p.x), py(p.z))));
    ctx.strokeStyle = 'rgba(240,90,26,0.34)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  // Finish marker (always guided in total-blackout; otherwise once found or God View)
  if (isTotalBlackout) {
    const fx = px(maze.finish.x);
    const fy = py(maze.finish.z);
    const dx = fx - cx;
    const dy = fy - cy;
    const distPx = Math.hypot(dx, dy);
    const rimR = radius - 10;
    if (!circular || distPx <= rimR) {
      const r = Math.max(4.5, maze.finish.radius * scale);
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16,185,129,0.32)';
      ctx.fill();
      ctx.strokeStyle = '#10B981';
      ctx.shadowColor = '#10B981';
      ctx.shadowBlur = 6;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = '#34D399';
      ctx.fill();
    } else if (distPx > 1e-4) {
      // Glowing emerald directional chevron/arrow on the outer radar rim pointing toward Finish
      const ux = dx / distPx;
      const uy = dy / distPx;
      const pxv = -uy;
      const pyv = ux;
      const tipR = radius - 4.5;
      const wingR = tipR - 9.5;
      const notchR = tipR - 6.5;
      const halfW = 5.5;
      ctx.save();
      ctx.shadowColor = '#10B981';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#10B981';
      ctx.strokeStyle = '#6EE7B7';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx + ux * tipR, cy + uy * tipR);
      ctx.lineTo(cx + ux * wingR + pxv * halfW, cy + uy * wingR + pyv * halfW);
      ctx.lineTo(cx + ux * notchR, cy + uy * notchR);
      ctx.lineTo(cx + ux * wingR - pxv * halfW, cy + uy * wingR - pyv * halfW);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (data.finishDiscovered || revealAll) {
    const r = Math.max(4, maze.finish.radius * scale);
    ctx.beginPath();
    ctx.arc(px(maze.finish.x), py(maze.finish.z), r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(16,185,129,0.28)';
    ctx.fill();
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Rival dots (Tournament / PvP live opponents)
  if (data.rivals && data.rivals.length > 0) {
    const dotR = circular ? 3.8 : 5.2;
    for (let i = 0; i < data.rivals.length; i++) {
      const rv = data.rivals[i];
      if (!Number.isFinite(rv.x) || !Number.isFinite(rv.z)) continue;
      const rvx = px(rv.x);
      const rvy = py(rv.z);
      if (circular) {
        const dFromC = Math.hypot(rvx - cx, rvy - cy);
        if (dFromC > radius - 4) continue;
      }
      const fill = rv.bodyColor && /^#[0-9a-fA-F]{6}$/.test(rv.bodyColor) ? rv.bodyColor : '#22d3ee';
      ctx.save();
      ctx.beginPath();
      ctx.arc(rvx, rvy, dotR, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.shadowColor = fill;
      ctx.shadowBlur = circular ? 5 : 7;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#020408';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      if (!circular && rv.name) {
        ctx.font = '600 9px ui-monospace, monospace';
        ctx.fillStyle = '#e2e8f0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(rv.name.slice(0, 10), rvx, rvy - dotR - 2);
      }
      ctx.restore();
    }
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
  visionMode?: MazeVisionMode,
  layoutKey?: number | string,
) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wallIndex = useMemo(() => new Map(data.maze.walls.map((w) => [w.id, w])), [data.maze]);
  useEffect(() => {
    if (!active || !ref.current) return;
    drawMap(ref.current, data, wallIndex, revealAll, circular, visionMode);
  }, [data, wallIndex, revealAll, circular, active, visionMode, layoutKey]);
  useEffect(() => {
    if (!active) return;
    const canvas = ref.current;
    const redraw = () => {
      if (ref.current) {
        drawMap(ref.current, data, wallIndex, revealAll, circular, visionMode);
      }
    };
    window.addEventListener('resize', redraw);
    let ro: ResizeObserver | null = null;
    if (canvas && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(redraw);
      ro.observe(canvas);
    }
    return () => {
      window.removeEventListener('resize', redraw);
      ro?.disconnect();
    };
  }, [data, wallIndex, revealAll, circular, active, visionMode, layoutKey]);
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

const REPLAY_SPEEDS = [0.5, 1, 1.5, 2] as const;

function computeReplayDurationSec(elapsedMs: number): number {
  const runSec = Math.max(0, elapsedMs) / 1000;
  if (runSec <= 15) return Math.max(4, Math.min(6, runSec * 0.6));
  if (runSec <= 60) return 6 + ((runSec - 15) / 45) * 4;
  if (runSec <= 120) return 10 + ((runSec - 60) / 60) * 5;
  return Math.min(20, 15 + ((runSec - 120) / 120) * 5);
}

function fmtReplayClock(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
}

interface TrailPolyline {
  pts: Array<{ x: number; z: number; bumped?: boolean }>;
  cumDist: number[];
  totalDist: number;
  bumps: Array<{ x: number; z: number; dist: number }>;
}

function buildTrailPolyline(data: MinimapData): TrailPolyline {
  const pts: Array<{ x: number; z: number; bumped?: boolean }> = [
    { x: data.maze.start.x, z: data.maze.start.z },
    ...data.trail,
    { x: data.state.x, z: data.state.z },
  ];
  const cumDist: number[] = [0];
  const bumps: Array<{ x: number; z: number; dist: number }> = [];
  let totalDist = 0;
  for (let i = 1; i < pts.length; i++) {
    totalDist += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    cumDist.push(totalDist);
    if (pts[i].bumped) {
      bumps.push({ x: pts[i].x, z: pts[i].z, dist: totalDist });
    }
  }
  return { pts, cumDist, totalDist, bumps };
}

function sampleTrailAt(
  poly: TrailPolyline,
  progress: number,
  fallbackYaw: number,
): { activePts: Array<{ x: number; z: number }>; hx: number; hz: number } {
  const { pts, cumDist, totalDist } = poly;
  if (pts.length <= 1 || totalDist <= 1e-6) {
    return { activePts: pts, hx: Math.sin(fallbackYaw), hz: Math.cos(fallbackYaw) };
  }
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped >= 0.9999) {
    return { activePts: pts, hx: Math.sin(fallbackYaw), hz: Math.cos(fallbackYaw) };
  }
  const targetD = clamped * totalDist;
  const activePts: Array<{ x: number; z: number }> = [pts[0]];
  let hx = Math.sin(fallbackYaw);
  let hz = Math.cos(fallbackYaw);

  for (let i = 1; i < pts.length; i++) {
    const prevD = cumDist[i - 1];
    const curD = cumDist[i];
    if (curD <= targetD) {
      activePts.push(pts[i]);
      const dx = pts[i].x - pts[i - 1].x;
      const dz = pts[i].z - pts[i - 1].z;
      const segLen = Math.hypot(dx, dz);
      if (segLen > 1e-5) {
        hx = dx / segLen;
        hz = dz / segLen;
      }
    } else {
      const segLen = Math.max(1e-6, curD - prevD);
      const t = (targetD - prevD) / segLen;
      const ix = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t;
      const iz = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * t;
      activePts.push({ x: ix, z: iz });
      const dx = pts[i].x - pts[i - 1].x;
      const dz = pts[i].z - pts[i - 1].z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-5) {
        hx = dx / d;
        hz = dz / d;
      }
      break;
    }
  }
  return { activePts, hx, hz };
}

function drawTrailHistory(
  canvas: HTMLCanvasElement,
  data: MinimapData,
  poly: TrailPolyline,
  finished: boolean,
  progress: number,
  remainingPath: RemainingPathResult | null,
) {
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (!cssW || !cssH) return;
  const ctx = setupCanvas(canvas, cssW, cssH);
  if (!ctx) return;
  const { maze, state } = data;
  ctx.fillStyle = '#020408';
  ctx.fillRect(0, 0, cssW, cssH);
  const scale = Math.min((cssW * 0.84) / maze.width, (cssH * 0.72) / maze.height);
  const px = (x: number) => cssW / 2 + x * scale;
  const py = (z: number) => cssH / 2 + 10 + z * scale;

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1;
  ctx.strokeRect(
    Math.round(px(-maze.width / 2)) + 0.5,
    Math.round(py(-maze.height / 2)) + 0.5,
    Math.round(maze.width * scale),
    Math.round(maze.height * scale),
  );
  strokeWalls(ctx, maze, px, py, '#38bdf8', Math.max(1.4, Math.min(2.4, scale * 0.06)));

  const endColor = finished ? '#10B981' : '#38bdf8';

  // Subtle ghost preview of the complete route so the fast-forward replay feels anchored
  if (poly.pts.length > 1) {
    ctx.beginPath();
    poly.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p.x), py(p.z)) : ctx.lineTo(px(p.x), py(p.z))));
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(148,163,184,0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Active traced trail up to current replay progress
  const { activePts, hx, hz } = sampleTrailAt(poly, progress, state.yaw);
  if (activePts.length > 1) {
    const a = poly.pts[0];
    const b = poly.pts[poly.pts.length - 1];
    const grad = ctx.createLinearGradient(px(a.x), py(a.z), px(b.x), py(b.z));
    grad.addColorStop(0, '#F05A1A');
    grad.addColorStop(0.5, '#F59E0B');
    grad.addColorStop(1, endColor);
    const trace = () => {
      ctx.beginPath();
      activePts.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p.x), py(p.z)) : ctx.lineTo(px(p.x), py(p.z))));
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    trace();
    ctx.strokeStyle = 'rgba(245,158,11,0.22)';
    ctx.lineWidth = 6;
    ctx.stroke();
    trace();
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }

  // Subtle red '×' bump markers along the traced replay trail
  if (poly.bumps.length > 0) {
    const targetD = Math.max(0, Math.min(1, progress)) * poly.totalDist;
    const arm = 3.5;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < poly.bumps.length; i++) {
      const bp = poly.bumps[i];
      if (bp.dist > targetD + 1e-4) break;
      const bx = px(bp.x);
      const by = py(bp.z);
      ctx.strokeStyle = 'rgba(2,4,8,0.85)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(bx - arm, by - arm);
      ctx.lineTo(bx + arm, by + arm);
      ctx.moveTo(bx + arm, by - arm);
      ctx.lineTo(bx - arm, by + arm);
      ctx.stroke();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx - arm, by - arm);
      ctx.lineTo(bx + arm, by + arm);
      ctx.moveTo(bx + arm, by - arm);
      ctx.lineTo(bx - arm, by + arm);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Best possible wall-respecting remaining route to finish (for unfinished runs)
  if (!finished && remainingPath && remainingPath.waypoints.length >= 2) {
    const traceRem = () => {
      ctx.beginPath();
      remainingPath.waypoints.forEach((p, i) =>
        i === 0 ? ctx.moveTo(px(p.x), py(p.z)) : ctx.lineTo(px(p.x), py(p.z)),
      );
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    traceRem();
    ctx.strokeStyle = 'rgba(34,197,94,0.28)';
    ctx.lineWidth = 5;
    ctx.stroke();
    traceRem();
    ctx.strokeStyle = '#22c55e';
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
  ctx.arc(px(maze.start.x), py(maze.start.z), 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#F05A1A';
  ctx.fill();
  ctx.strokeStyle = '#020408';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#F05A1A';
  ctx.textBaseline = 'top';
  ctx.fillText('START', px(maze.start.x), py(maze.start.z) + 7);

  // Animated robot arrow at current replay head
  const head = activePts[activePts.length - 1] ?? state;
  const rx = px(head.x);
  const ry = py(head.z);
  const len = 10.5;
  ctx.beginPath();
  ctx.arc(rx, ry, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = finished && progress >= 0.999 ? 'rgba(16,185,129,0.22)' : 'rgba(240,90,26,0.18)';
  ctx.fill();
  ctx.fillStyle = progress >= 0.999 ? endColor : '#fb923c';
  ctx.strokeStyle = '#020408';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(rx + hx * len, ry + hz * len);
  ctx.lineTo(rx - hx * len * 0.55 - hz * len * 0.5, ry - hz * len * 0.55 + hx * len * 0.5);
  ctx.lineTo(rx - hx * len * 0.55 + hz * len * 0.5, ry - hz * len * 0.55 - hx * len * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

export function TrailHistoryMap({
  data,
  finished,
  elapsedMs = 0,
}: {
  data: MinimapData;
  finished: boolean;
  elapsedMs?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const replayKey = `${data.maze.seed}|${data.maze.cols}x${data.maze.rows}|${Math.round(elapsedMs)}|${finished}`;
  const [frozen, setFrozen] = useState<{ key: string; data: MinimapData }>(() => ({
    key: replayKey,
    data,
  }));
  const activeData = frozen.key === replayKey ? frozen.data : data;

  const poly = useMemo(() => buildTrailPolyline(activeData), [activeData]);
  const remainingPath = useMemo(() => {
    if (finished) return null;
    const finalPt = poly.pts[poly.pts.length - 1] ?? activeData.state;
    return computeShortestPathToFinish(activeData.maze, finalPt.x, finalPt.z);
  }, [activeData, poly, finished]);
  const baseDurationSec = useMemo(() => computeReplayDurationSec(elapsedMs), [elapsedMs]);
  const runSec = Math.max(0, elapsedMs) / 1000;

  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState<(typeof REPLAY_SPEEDS)[number]>(1);

  const progressRef = useRef(0);
  const playingRef = useRef(true);
  const speedRef = useRef<(typeof REPLAY_SPEEDS)[number]>(1);
  speedRef.current = speed;
  playingRef.current = playing;

  // Reset & auto-play ONLY when the run identity (replayKey) actually changes
  useEffect(() => {
    setFrozen({ key: replayKey, data });
    progressRef.current = 0;
    playingRef.current = true;
    setProgress(0);
    setPlaying(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayKey]);

  // Keep canvas crisp on resize even while paused/ended
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    drawTrailHistory(canvas, activeData, poly, finished, progressRef.current, remainingPath);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() =>
      drawTrailHistory(canvas, activeData, poly, finished, progressRef.current, remainingPath),
    );
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [activeData, poly, finished, remainingPath]);

  // Smooth 60 FPS fast-forward replay loop
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let lastT = performance.now();
    let lastUiT = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
      lastT = now;
      const next = Math.min(1, progressRef.current + (dt * speedRef.current) / baseDurationSec);
      progressRef.current = next;

      const canvas = ref.current;
      if (canvas) drawTrailHistory(canvas, activeData, poly, finished, next, remainingPath);

      if (next >= 1) {
        playingRef.current = false;
        setProgress(1);
        setPlaying(false);
        return;
      }
      if (now - lastUiT >= 45) {
        lastUiT = now;
        setProgress(next);
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, activeData, poly, finished, baseDurationSec]);

  const handleRestart = () => {
    progressRef.current = 0;
    playingRef.current = true;
    setProgress(0);
    setPlaying(true);
    const canvas = ref.current;
    if (canvas) drawTrailHistory(canvas, activeData, poly, finished, 0, remainingPath);
  };

  const handleTogglePlay = () => {
    if (progressRef.current >= 0.999) {
      handleRestart();
      return;
    }
    setPlaying((p) => !p);
  };

  const handleScrub = (val: number) => {
    const next = Math.max(0, Math.min(1, val / 1000));
    progressRef.current = next;
    setProgress(next);
    const canvas = ref.current;
    if (canvas) drawTrailHistory(canvas, activeData, poly, finished, next, remainingPath);
  };

  const isEnded = progress >= 0.999 && !playing;
  const effRate = runSec > 0.2 ? runSec / (baseDurationSec / speed) : speed;
  const simElapsedMs = elapsedMs * progress;
  const replayElapsedSec = progress * baseDurationSec;

  return (
    <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
      {/* Left: Replay Viewport */}
      <div className="relative overflow-hidden rounded-xl border border-white/12 bg-[#020408]">
        <canvas
          ref={ref}
          role="img"
          aria-label="Fast-forward replay of your full maze run"
          className="block h-[240px] w-full bg-[#020408] sm:h-[272px]"
        />

        {/* Top-left Replay status & fast-forward multiplier badge */}
        <div className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#040914]/90 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              playing ? 'animate-pulse bg-[#F05A1A]' : isEnded ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <span className="text-slate-100">
            {playing ? 'REPLAY' : isEnded ? 'ENDED' : 'PAUSED'}
          </span>
          <span className="text-cyan-300">{effRate.toFixed(1)}×</span>
        </div>

        {/* Top-right live simulated run clock */}
        <div className="pointer-events-none absolute top-2 right-2 rounded-full border border-white/12 bg-[#040914]/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-slate-200">
          {fmtReplayClock(simElapsedMs)}
          <span className="text-slate-500"> / {fmtReplayClock(elapsedMs)}</span>
        </div>

        {/* Bottom-left shortest-path distance left badge (unfinished runs only) */}
        {!finished && remainingPath && (
          <div className="pointer-events-none absolute bottom-2 left-2 rounded-full border border-emerald-400/40 bg-[#040914]/92 px-2.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-emerald-300">
            TO FINISH · {remainingPath.distanceM.toFixed(2)} m
          </div>
        )}

        {/* End-of-video floating Restart Video button */}
        {isEnded && (
          <button
            type="button"
            onClick={handleRestart}
            className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-[#F05A1A]/70 bg-[#040914]/95 px-4 py-1.5 font-mono text-xs font-extrabold text-white shadow-[0_8px_24px_rgba(0,0,0,0.8)] transition-colors hover:bg-[#F05A1A]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Restart Video</span>
          </button>
        )}
      </div>

      {/* Right: Controls & Legend Rail */}
      <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-white/[0.1] bg-[#040914] p-3 font-mono text-[10px]">
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isEnded ? 'Restart video' : playing ? 'Pause replay' : 'Play replay'}
            className={`inline-flex min-h-[38px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-[11px] font-extrabold tracking-wide transition-colors ${
              isEnded || !playing
                ? 'border-[#F05A1A]/70 bg-[#F05A1A] text-white hover:bg-[#d94e12]'
                : 'border-white/20 bg-white/[0.08] text-slate-100 hover:border-[#F05A1A]/60 hover:bg-white/[0.14]'
            }`}
          >
            {isEnded ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restart Video</span>
              </>
            ) : playing ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 translate-x-[0.5px]" aria-hidden="true" />
                <span>Play</span>
              </>
            )}
          </button>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[9.5px] font-semibold tracking-wider text-slate-400">
              <span>TIMELINE</span>
              <span className="tabular-nums text-slate-200">
                {replayElapsedSec.toFixed(0).padStart(2, '0')}s
                <span className="text-slate-500"> / {Math.round(baseDurationSec)}s</span>
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1000}
              value={Math.round(progress * 1000)}
              onChange={(e) => handleScrub(Number(e.target.value))}
              aria-label="Replay timeline scrubber"
              className="h-1.5 w-full cursor-pointer accent-[#F05A1A]"
            />
          </div>

          <div className="space-y-1">
            <div className="text-[9.5px] font-semibold tracking-wider text-slate-400">SPEED</div>
            <div className="grid grid-cols-2 gap-1">
              {REPLAY_SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  aria-pressed={speed === s}
                  className={`w-full cursor-pointer rounded-md border py-1 text-[10px] font-bold transition-colors ${
                    speed === s
                      ? 'border-[#F05A1A] bg-[#F05A1A] text-white'
                      : 'border-white/10 bg-[#020408] text-slate-400 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {s}×
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-2 gap-y-1 border-t border-white/[0.08] pt-2 text-[9.5px] text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-0.5 w-2.5 shrink-0 bg-[#38bdf8]" />All Walls
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-1 w-2.5 shrink-0 rounded-full bg-gradient-to-r from-[#F05A1A] via-[#F59E0B] to-[#10B981]" />
            Path Trail
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#F05A1A]" />Start
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2 w-2 shrink-0 rounded-full border border-[#10B981]" />Finish
          </span>
          <span className="col-span-2 inline-flex items-center gap-1.5">
            <i className={`inline-block h-2 w-2 shrink-0 rounded-full ${finished ? 'bg-[#10B981]' : 'bg-[#38bdf8]'}`} />
            Final Spot
          </span>
          {poly.bumps.length > 0 && (
            <span className="col-span-2 inline-flex items-center gap-1.5 text-rose-400">
              <span className="inline-block w-2.5 text-center font-bold leading-none">×</span>
              Wall Bumps ({poly.bumps.length})
            </span>
          )}
          {!finished && remainingPath && (
            <span className="col-span-2 inline-flex items-center gap-1.5 text-emerald-300">
              <i className="inline-block h-0.5 w-2.5 shrink-0 bg-[#22c55e]" />
              Best Route Left ({remainingPath.distanceM.toFixed(2)} m)
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export interface BlindMinimapProps {
  data: MinimapData;
  revealAll: boolean;
  onOpen: () => void;
  visionMode?: MazeVisionMode;
}

export function BlindMinimap({
  data,
  revealAll,
  onOpen,
  visionMode,
}: BlindMinimapProps) {
  const isTotalBlackout = visionMode === 'total-blackout' && !revealAll;
  const { ref } = useMapCanvas(data, revealAll, true, true, visionMode);
  const finishDistM = Math.hypot(
    data.maze.finish.x - data.state.x,
    data.maze.finish.z - data.state.z,
  );
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={
        isTotalBlackout
          ? `Open full map. Finish ${finishDistM.toFixed(1)} meters away`
          : `Open full map. ${data.mappedPct}% mapped`
      }
      className={`group relative shrink-0 cursor-pointer overflow-hidden rounded-full border bg-[#020408] shadow-[0_0_24px_rgba(2,4,8,0.85)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F05A1A] ${
        isTotalBlackout
          ? 'h-[128px] w-[128px] border-emerald-400/40 hover:border-emerald-400/75 sm:h-[164px] sm:w-[164px] [@media(max-height:500px)]:!h-[108px] [@media(max-height:500px)]:!w-[108px]'
          : 'h-[118px] w-[118px] border-slate-500/40 hover:border-cyan-400/70 sm:h-[156px] sm:w-[156px] [@media(max-height:500px)]:!h-[92px] [@media(max-height:500px)]:!w-[92px]'
      }`}
    >
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      <span
        className={`absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#020408]/90 px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider sm:text-[10px] [@media(max-height:500px)]:bottom-1 [@media(max-height:500px)]:px-1.5 [@media(max-height:500px)]:text-[8px] ${
          isTotalBlackout ? 'text-emerald-300' : 'text-cyan-300'
        }`}
      >
        {isTotalBlackout ? `FINISH · ${finishDistM.toFixed(1)}m` : `${data.mappedPct}% MAPPED`}
      </span>
    </button>
  );
}

export function FullMapModal({
  data,
  revealAll,
  open,
  onClose,
  visionMode,
}: {
  data: MinimapData;
  revealAll: boolean;
  open: boolean;
  onClose: () => void;
  visionMode?: MazeVisionMode;
}) {
  const isTotalBlackout = visionMode === 'total-blackout' && !revealAll;
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1024,
    vh: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  useEffect(() => {
    if (!open) return;
    const syncViewport = () => {
      setViewport({ vw: window.innerWidth, vh: window.innerHeight });
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, [open]);

  const isShortLandscape = viewport.vh <= 520 && viewport.vw > viewport.vh;
  const canvasSize = isShortLandscape
    ? Math.round(Math.max(200, Math.min(viewport.vw * 0.56, viewport.vh - 48)))
    : Math.round(Math.max(180, Math.min(500, viewport.vw - 64, viewport.vh - 190)));

  const { ref } = useMapCanvas(
    data,
    revealAll,
    false,
    open,
    visionMode,
    `${isShortLandscape ? 'L' : 'P'}-${canvasSize}`,
  );
  const finishDistM = Math.hypot(
    data.maze.finish.x - data.state.x,
    data.maze.finish.z - data.state.z,
  );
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

  const title = isTotalBlackout ? 'Trail Radar' : 'Explored Map';
  const bumpLabel = `${data.wallBumps} wall ${data.wallBumps === 1 ? 'bump' : 'bumps'}`;
  const subtitle = isTotalBlackout
    ? `Finish · ${finishDistM.toFixed(1)}m · ${bumpLabel}`
    : `${data.mappedPct}% mapped · ${bumpLabel}`;

  return (
    <div
      className={`fixed inset-0 z-[70] flex items-center justify-center bg-black/80 ${
        isShortLandscape ? 'p-2' : 'p-4'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Full map"
    >
      {isShortLandscape ? (
        <div
          className="flex max-h-[94dvh] max-w-[96vw] flex-row items-stretch gap-3 rounded-xl border border-white/10 bg-[#060D19] p-3 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <canvas
            ref={ref}
            style={{ width: canvasSize, height: canvasSize }}
            className="block shrink-0 rounded-lg border border-white/10 bg-[#020408]"
          />
          <div className="flex w-[190px] shrink-0 flex-col justify-between gap-2 sm:w-[220px]">
            <div className="space-y-2.5">
              <div className="border-b border-white/[0.08] pb-2">
                <h2 className="font-['Space_Grotesk'] text-base font-semibold leading-tight text-white">
                  {title}
                </h2>
                <p className="mt-0.5 font-mono text-[11px] leading-snug text-slate-400">
                  {subtitle}
                </p>
              </div>
              <div className="flex flex-col gap-1.5 font-mono text-[10.5px] text-slate-300">
                {!isTotalBlackout && (
                  <>
                    <span className="inline-flex items-center gap-2">
                      <i className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#06B6D4]" />
                      Sensed wall
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <i className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#475569]" />
                      Older wall
                    </span>
                  </>
                )}
                {isTotalBlackout && (
                  <span className="inline-flex items-center gap-2">
                    <i className="inline-block h-1.5 w-3 shrink-0 rounded-full bg-gradient-to-r from-[#F05A1A] to-[#06B6D4]" />
                    Trail
                  </span>
                )}
                <span className="inline-flex items-center gap-2">
                  <i className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#F05A1A]" />
                  Robot
                </span>
                <span className="inline-flex items-center gap-2">
                  <i className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
                  {isTotalBlackout ? 'Finish' : 'Finish (once found)'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close map"
              className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/[0.14] bg-white/[0.06] px-3 font-mono text-xs font-semibold text-white transition-colors hover:border-white/30 hover:bg-white/[0.12] active:bg-white/[0.16] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          className="flex max-h-[92dvh] w-full max-w-[560px] flex-col rounded-xl border border-white/10 bg-[#060D19] p-4 shadow-2xl sm:p-5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-3 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
            <div>
              <h2 className="font-['Space_Grotesk'] text-lg font-semibold text-white">
                {title}
              </h2>
              <p className="font-mono text-xs text-slate-400">{subtitle}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close map"
              className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-300 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center justify-center">
            <canvas
              ref={ref}
              style={{ width: canvasSize, height: canvasSize }}
              className="block shrink-0 rounded-lg border border-white/10 bg-[#020408]"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-300">
            {!isTotalBlackout && (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
                  <i className="inline-block h-2 w-2 rounded-full bg-[#06B6D4]" />Sensed wall
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
                  <i className="inline-block h-2 w-2 rounded-full bg-[#475569]" />Older wall
                </span>
              </>
            )}
            {isTotalBlackout && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
                <i className="inline-block h-1.5 w-3 rounded-full bg-gradient-to-r from-[#F05A1A] to-[#06B6D4]" />Trail
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
              <i className="inline-block h-2 w-2 rounded-full bg-[#F05A1A]" />Robot
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
              <i className="inline-block h-2 w-2 rounded-full bg-[#10B981]" />
              {isTotalBlackout ? 'Finish' : 'Finish (once found)'}
            </span>
            <span className="ml-auto text-slate-400">Esc to close</span>
          </div>
        </div>
      )}
    </div>
  );
}
