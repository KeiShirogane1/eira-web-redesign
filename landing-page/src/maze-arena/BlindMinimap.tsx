import { useEffect, useMemo, useRef } from 'react';
import type { MazeBotState, MazeData } from './types';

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
const CLOSE_WARN_M = 0.28;
const CLOSE_DANGER_M = 0.17;
const LOCAL_RADAR_DIAMETER_M = 5.2;

function pointSegDist(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const sx = x2 - x1;
  const sz = z2 - z1;
  const denom = sx * sx + sz * sz;
  if (denom < 1e-10) return Math.hypot(px - x1, pz - z1);
  let t = ((px - x1) * sx + (pz - z1) * sz) / denom;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(px - (x1 + sx * t), pz - (z1 + sz * t));
}

function closestDiscoveredWallDist(
  data: MinimapData,
  wallIndex: Map<string, MazeData['walls'][number]>,
): number {
  let minD = Infinity;
  const { x, z } = data.state;
  for (let i = 0; i < data.discoveredWallIds.length; i++) {
    const w = wallIndex.get(data.discoveredWallIds[i]);
    if (!w) continue;
    const d = pointSegDist(x, z, w.x1, w.z1, w.x2, w.z2);
    if (d < minD) minD = d;
  }
  return minD;
}

function drawMap(
  canvas: HTMLCanvasElement,
  data: MinimapData,
  wallIndex: Map<string, MazeData['walls'][number]>,
  revealAll: boolean,
  circular: boolean,
  closestWallM: number,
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

  // Subtle crimson proximity tint ring when walls are very close (blind radar only).
  if (circular && !revealAll && closestWallM < CLOSE_WARN_M) {
    const danger = Math.min(1, Math.max(0, (CLOSE_WARN_M - closestWallM) / (CLOSE_WARN_M - CLOSE_DANGER_M)));
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.45, cx, cy, radius);
    grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
    grad.addColorStop(1, `rgba(185, 28, 28, ${(0.12 + 0.34 * danger).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cssW, cssH);
  }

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
  const closestWallM = useMemo(
    () => (circular && !revealAll ? closestDiscoveredWallDist(data, wallIndex) : Infinity),
    [data, wallIndex, circular, revealAll],
  );
  useEffect(() => {
    if (!active || !ref.current) return;
    drawMap(ref.current, data, wallIndex, revealAll, circular, closestWallM);
  }, [data, wallIndex, revealAll, circular, active, closestWallM]);
  useEffect(() => {
    if (!active) return;
    const onResize = () =>
      ref.current && drawMap(ref.current, data, wallIndex, revealAll, circular, closestWallM);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [data, wallIndex, revealAll, circular, active, closestWallM]);
  return { ref, closestWallM };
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
  const { ref, closestWallM } = useMapCanvas(data, revealAll, true, true);
  const isDanger = !revealAll && closestWallM < CLOSE_WARN_M;
  const ringClass = isDanger
    ? 'border-red-500/65 shadow-[0_0_24px_rgba(239,68,68,0.28)] hover:border-red-400'
    : 'border-slate-500/40 shadow-[0_0_24px_rgba(2,4,8,0.85)] hover:border-cyan-400/70';
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open full map. ${data.mappedPct}% mapped`}
      className={`group relative h-[112px] w-[112px] shrink-0 cursor-pointer overflow-hidden rounded-full border bg-[#020408] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F05A1A] sm:h-[164px] sm:w-[164px] [@media(max-height:500px)]:h-[104px] [@media(max-height:500px)]:w-[104px] ${ringClass}`}
    >
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      <span
        className={`absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-[#020408]/90 px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider sm:text-[10px] ${
          isDanger ? 'text-red-300' : 'text-cyan-300'
        }`}
      >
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
        className="w-full max-w-[640px] rounded-xl border border-white/10 bg-[#060D19] p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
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
            className="h-9 w-9 rounded-lg border border-white/10 text-slate-300 hover:bg-white/5"
          >
            ×
          </button>
        </div>
        <canvas ref={ref} className="aspect-square w-full rounded-lg border border-white/10 bg-[#020408]" />
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-slate-400">
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#06B6D4]" />Sensed wall</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#475569]" />Older wall</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#F05A1A]" />Robot</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#10B981]" />Finish (once found)</span>
          <span className="ml-auto">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
