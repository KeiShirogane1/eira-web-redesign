import { useEffect, useRef, useState } from 'react';
import { Bot, Check, Copy, Eye } from 'lucide-react';
import { computeShortestPathToFinish } from './mazeGenerator';
import {
  getMazeSlotRoomCode,
  mazeRoomBroadcastChannel,
  type MazeTournamentPlayerRow,
} from './mazeTournamentLink';
import type { MazeData } from './types';

interface LiveFeedPacket {
  kind?: string;
  x?: number;
  z?: number;
  yaw?: number;
  elapsedMs?: number;
  wallBumps?: number;
  mappedPct?: number;
  finished?: boolean;
  finishDiscovered?: boolean;
  wallIds?: string[];
  trail?: Array<{ x: number; z: number }>;
}

interface LiveCameraState {
  x: number;
  z: number;
  yaw: number;
  trail: Array<{ x: number; z: number }>;
  discoveredWallIds: Set<string>;
  mappedPct: number;
  elapsedMs: number;
  finished: boolean;
  finishDiscovered: boolean;
  hasLiveStream: boolean;
}

export interface MazeLiveCameraCardProps {
  tournamentId: string;
  player: MazeTournamentPlayerRow;
  rank?: number;
  maze: MazeData;
  viewMode: 'pov' | 'god';
  focused?: boolean;
  /** @deprecated cards never open new tabs; kept so existing callers compile */
  watchUrl?: string;
  /** @deprecated cards never open new tabs; kept so existing callers compile */
  godUrl?: string;
  onSelect?: () => void;
  onView?: () => void;
  hideWalls?: boolean;
  hideFinish?: boolean;
  compact?: boolean;
  /** taller canvas for in-page view modals */
  large?: boolean;
}

function fmtCardTime(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
}

export function MazeLiveCameraCard({
  tournamentId,
  player,
  rank,
  maze,
  viewMode,
  focused = false,
  onSelect,
  onView,
  hideWalls = false,
  hideFinish = false,
  compact = false,
  large = false,
}: MazeLiveCameraCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const liveRef = useRef<LiveCameraState>({
    x: typeof player.posX === 'number' && Number.isFinite(player.posX) ? player.posX : maze.start.x,
    z: typeof player.posZ === 'number' && Number.isFinite(player.posZ) ? player.posZ : maze.start.z,
    yaw: typeof player.yaw === 'number' && Number.isFinite(player.yaw) ? player.yaw : maze.start.yaw,
    trail: [{ x: maze.start.x, z: maze.start.z }],
    discoveredWallIds: new Set<string>(),
    mappedPct: player.mappedPct ?? 0,
    elapsedMs: player.clearTimeMs ?? player.elapsedMs ?? 0,
    finished: player.runStatus === 'FINISHED',
    finishDiscovered: player.runStatus === 'FINISHED',
    hasLiveStream: false,
  });
  const [liveHud, setLiveHud] = useState<{
    mappedPct: number;
    elapsedMs: number;
    distanceM: number | null;
    finished: boolean;
    streaming: boolean;
  }>({
    mappedPct: player.mappedPct ?? 0,
    elapsedMs: player.clearTimeMs ?? player.elapsedMs ?? 0,
    distanceM: player.distanceToFinishM ?? null,
    finished: player.runStatus === 'FINISHED',
    streaming: false,
  });

  const drawFrameRef = useRef<() => void>(() => undefined);

  const scheduleDraw = () => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      drawFrameRef.current();
    });
  };

  // Reset cached trail/walls when the maze seed/layout changes
  useEffect(() => {
    liveRef.current = {
      x: typeof player.posX === 'number' && Number.isFinite(player.posX) ? player.posX : maze.start.x,
      z: typeof player.posZ === 'number' && Number.isFinite(player.posZ) ? player.posZ : maze.start.z,
      yaw: typeof player.yaw === 'number' && Number.isFinite(player.yaw) ? player.yaw : maze.start.yaw,
      trail: [{ x: maze.start.x, z: maze.start.z }],
      discoveredWallIds: new Set<string>(),
      mappedPct: player.mappedPct ?? 0,
      elapsedMs: player.clearTimeMs ?? player.elapsedMs ?? 0,
      finished: player.runStatus === 'FINISHED',
      finishDiscovered: player.runStatus === 'FINISHED',
      hasLiveStream: false,
    };
    setLiveHud({
      mappedPct: player.mappedPct ?? 0,
      elapsedMs: player.clearTimeMs ?? player.elapsedMs ?? 0,
      distanceM: player.distanceToFinishM ?? null,
      finished: player.runStatus === 'FINISHED',
      streaming: false,
    });
    scheduleDraw();
    // Intentionally reset on maze layout or player identity change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maze.seed, maze.difficulty, maze.algorithm, maze.finishPlacement, maze.cols, maze.rows, player.playerId]);

  // Keep fallback snapshot telemetry synced when BroadcastChannel isn't feeding this card
  useEffect(() => {
    const cur = liveRef.current;
    if (!cur.hasLiveStream) {
      if (Array.isArray(player.wallIds) && player.wallIds.length > 0) {
        for (const wid of player.wallIds) cur.discoveredWallIds.add(wid);
      }
      if (Array.isArray(player.trail) && player.trail.length > 0) {
        cur.trail = player.trail
          .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
          .map(([tx, tz]) => ({ x: tx, z: tz }));
      }
      if (typeof player.posX === 'number' && Number.isFinite(player.posX) && typeof player.posZ === 'number' && Number.isFinite(player.posZ)) {
        cur.x = player.posX;
        cur.z = player.posZ;
        if (typeof player.yaw === 'number' && Number.isFinite(player.yaw)) cur.yaw = player.yaw;
        if (!Array.isArray(player.trail) || player.trail.length === 0) {
          const last = cur.trail[cur.trail.length - 1];
          const jumpDist = last ? Math.hypot(cur.x - last.x, cur.z - last.z) : 0;
          if (!last || jumpDist > maze.cellSize * 1.45) {
            // Never draw a straight diagonal line through walls when joining mid-run without trail history
            cur.trail = [{ x: cur.x, z: cur.z }];
          } else if (jumpDist > 0.05) {
            cur.trail.push({ x: cur.x, z: cur.z });
            if (cur.trail.length > 220) cur.trail.shift();
          }
        }
      } else if (player.runStatus === 'STANDBY') {
        cur.x = maze.start.x;
        cur.z = maze.start.z;
        cur.yaw = maze.start.yaw;
        cur.trail = [{ x: maze.start.x, z: maze.start.z }];
        cur.discoveredWallIds.clear();
      }
      cur.mappedPct = player.mappedPct ?? 0;
      cur.elapsedMs = player.clearTimeMs ?? player.elapsedMs ?? 0;
      cur.finished = player.runStatus === 'FINISHED';
      setLiveHud({
        mappedPct: cur.mappedPct,
        elapsedMs: cur.elapsedMs,
        distanceM: player.distanceToFinishM ?? null,
        finished: cur.finished,
        streaming: Boolean(player.runStatus === 'RACING' || (player.trail && player.trail.length > 1)),
      });
    } else if (player.runStatus === 'STANDBY' && player.elapsedMs === 0) {
      // Heat was reset
      cur.x = maze.start.x;
      cur.z = maze.start.z;
      cur.yaw = maze.start.yaw;
      cur.trail = [{ x: maze.start.x, z: maze.start.z }];
      cur.discoveredWallIds.clear();
      cur.mappedPct = 0;
      cur.elapsedMs = 0;
      cur.finished = false;
      cur.finishDiscovered = false;
      cur.hasLiveStream = false;
      setLiveHud({
        mappedPct: 0,
        elapsedMs: 0,
        distanceM: player.distanceToFinishM ?? null,
        finished: false,
        streaming: false,
      });
    } else if (player.runStatus === 'FINISHED') {
      cur.finished = true;
      cur.elapsedMs = player.clearTimeMs ?? cur.elapsedMs;
    }
    scheduleDraw();
  }, [
    maze.cellSize,
    maze.start.x,
    maze.start.yaw,
    maze.start.z,
    player.clearTimeMs,
    player.distanceToFinishM,
    player.elapsedMs,
    player.mappedPct,
    player.posX,
    player.posZ,
    player.runStatus,
    player.trail,
    player.wallIds,
    player.yaw,
  ]);

  const slotRoomCode = player.roomCode || getMazeSlotRoomCode(tournamentId, player.playerId);
  const [copiedRoom, setCopiedRoom] = useState(false);

  // Subscribe to same-browser BroadcastChannel for smooth live trail & discovered walls
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    let bc: BroadcastChannel | null = null;
    let lastHudSyncAt = 0;
    try {
      bc = new BroadcastChannel(mazeRoomBroadcastChannel(slotRoomCode));
      bc.onmessage = (ev) => {
        const pkt = ev.data as LiveFeedPacket | null;
        if (!pkt || typeof pkt !== 'object' || pkt.kind !== 'maze_state') return;
        const cur = liveRef.current;
        cur.hasLiveStream = true;
        if (typeof pkt.x === 'number' && Number.isFinite(pkt.x)) cur.x = pkt.x;
        if (typeof pkt.z === 'number' && Number.isFinite(pkt.z)) cur.z = pkt.z;
        if (typeof pkt.yaw === 'number' && Number.isFinite(pkt.yaw)) cur.yaw = pkt.yaw;
        if (typeof pkt.mappedPct === 'number' && Number.isFinite(pkt.mappedPct)) {
          cur.mappedPct = Math.max(0, Math.min(100, Math.round(pkt.mappedPct)));
        }
        if (typeof pkt.elapsedMs === 'number' && Number.isFinite(pkt.elapsedMs)) {
          cur.elapsedMs = Math.max(0, Math.round(pkt.elapsedMs));
        }
        if (typeof pkt.finished === 'boolean') cur.finished = pkt.finished;
        if (typeof pkt.finishDiscovered === 'boolean') cur.finishDiscovered = pkt.finishDiscovered;
        if (Array.isArray(pkt.wallIds)) {
          for (let i = 0; i < pkt.wallIds.length; i++) {
            cur.discoveredWallIds.add(pkt.wallIds[i]);
          }
        }
        if (Array.isArray(pkt.trail) && pkt.trail.length > 0) {
          cur.trail = pkt.trail;
        } else {
          const last = cur.trail[cur.trail.length - 1];
          if (!last || Math.hypot(cur.x - last.x, cur.z - last.z) > 0.04) {
            cur.trail.push({ x: cur.x, z: cur.z });
            if (cur.trail.length > 220) cur.trail.shift();
          }
        }

        scheduleDraw();

        const now = performance.now();
        if (now - lastHudSyncAt >= 200 || pkt.finished) {
          lastHudSyncAt = now;
          const distM = cur.finished
            ? 0
            : computeShortestPathToFinish(maze, cur.x, cur.z).distanceM;
          setLiveHud({
            mappedPct: cur.mappedPct,
            elapsedMs: cur.elapsedMs,
            distanceM: Number(distM.toFixed(2)),
            finished: cur.finished,
            streaming: true,
          });
        }
      };
    } catch {
      bc = null;
    }

    return () => {
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore
        }
      }
    };
  }, [maze, slotRoomCode]);

  drawFrameRef.current = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    if (!cssW || !cssH) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#020408';
    ctx.fillRect(0, 0, cssW, cssH);

    const pad = 12;
    const scale = Math.min((cssW - pad * 2) / maze.width, (cssH - pad * 2) / maze.height);
    const cx = cssW / 2;
    const cy = cssH / 2;
    const px = (x: number) => cx + x * scale;
    const py = (z: number) => cy + z * scale;

    const live = liveRef.current;
    const showAllWalls = viewMode === 'god';
    const isFinished = live.finished || player.runStatus === 'FINISHED';
    const isRacing = !isFinished && player.runStatus === 'RACING';

    // Subtle outer boundary frame
    ctx.strokeStyle = showAllWalls ? 'rgba(56,189,248,0.25)' : 'rgba(148,163,184,0.18)';
    ctx.lineWidth = 1;
    ctx.setLineDash(showAllWalls ? [] : [4, 4]);
    ctx.strokeRect(
      px(-maze.width / 2),
      py(-maze.height / 2),
      maze.width * scale,
      maze.height * scale,
    );
    ctx.setLineDash([]);

    // Maze walls
    ctx.lineCap = 'round';
    if (hideWalls) {
      // walls hidden by operator toggle
    } else if (showAllWalls) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(1.2, Math.min(2.4, scale * 0.055));
      ctx.beginPath();
      for (let i = 0; i < maze.walls.length; i++) {
        const w = maze.walls[i];
        ctx.moveTo(px(w.x1), py(w.z1));
        ctx.lineTo(px(w.x2), py(w.z2));
      }
      ctx.stroke();
    } else {
      // Subtle silhouette outline in POV so referees still read spatial scale
      ctx.strokeStyle = 'rgba(51,65,85,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < maze.walls.length; i++) {
        const w = maze.walls[i];
        ctx.moveTo(px(w.x1), py(w.z1));
        ctx.lineTo(px(w.x2), py(w.z2));
      }
      ctx.stroke();

      // Discovered walls in crisp cyan
      if (live.discoveredWallIds.size > 0) {
        ctx.strokeStyle = '#06B6D4';
        ctx.lineWidth = Math.max(1.4, Math.min(2.6, scale * 0.06));
        ctx.beginPath();
        for (let i = 0; i < maze.walls.length; i++) {
          const w = maze.walls[i];
          if (!live.discoveredWallIds.has(w.id)) continue;
          ctx.moveTo(px(w.x1), py(w.z1));
          ctx.lineTo(px(w.x2), py(w.z2));
        }
        ctx.stroke();
      }
    }

    // Green orthogonal shortest-path remaining route when racing/unfinished
    if (!hideFinish && !isFinished && player.runStatus !== 'DQ' && (showAllWalls || isRacing || live.finishDiscovered)) {
      const rem = computeShortestPathToFinish(maze, live.x, live.z);
      if (rem.waypoints.length >= 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(16,185,129,0.72)';
        ctx.lineWidth = Math.max(1.4, Math.min(2.6, scale * 0.055));
        ctx.setLineDash([4, 4]);
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(px(rem.waypoints[0].x), py(rem.waypoints[0].z));
        for (let i = 1; i < rem.waypoints.length; i++) {
          ctx.lineTo(px(rem.waypoints[i].x), py(rem.waypoints[i].z));
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // Live player trail (#F05A1A -> #F59E0B -> #10B981)
    const pts: Array<{ x: number; z: number }> = [];
    if (live.trail.length === 0) {
      pts.push({ x: maze.start.x, z: maze.start.z });
    } else {
      for (let i = 0; i < live.trail.length; i++) pts.push(live.trail[i]);
    }
    const lastPt = pts[pts.length - 1];
    if (!lastPt || Math.hypot(live.x - lastPt.x, live.z - lastPt.z) > 0.02) {
      pts.push({ x: live.x, z: live.z });
    }
    if (pts.length >= 2) {
      const grad = ctx.createLinearGradient(
        px(pts[0].x),
        py(pts[0].z),
        px(pts[pts.length - 1].x),
        py(pts[pts.length - 1].z),
      );
      grad.addColorStop(0, '#F05A1A');
      grad.addColorStop(0.55, '#F59E0B');
      grad.addColorStop(1, '#10B981');
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(1.8, Math.min(3.4, scale * 0.08));
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px(pts[0].x), py(pts[0].z));
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(px(pts[i].x), py(pts[i].z));
      }
      ctx.stroke();
    }

    // START marker
    const sx = px(maze.start.x);
    const sy = py(maze.start.z);
    ctx.fillStyle = '#F05A1A';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(3, Math.min(5, scale * 0.14)), 0, Math.PI * 2);
    ctx.fill();

    // FINISH marker
    if (!hideFinish) {
      const fx = px(maze.finish.x);
      const fy = py(maze.finish.z);
      const fRad = Math.max(4, Math.min(8, maze.finish.radius * scale));
      ctx.strokeStyle = showAllWalls || live.finishDiscovered || isFinished ? '#10B981' : 'rgba(16,185,129,0.45)';
      ctx.lineWidth = 1.6;
      ctx.fillStyle = 'rgba(16,185,129,0.22)';
      ctx.beginPath();
      ctx.arc(fx, fy, fRad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Robot arrow at live (x, z, yaw)
    const rx = px(live.x);
    const ry = py(live.z);
    const arrowSz = Math.max(5.5, Math.min(9.5, scale * 0.24));
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(Math.atan2(Math.cos(live.yaw), Math.sin(live.yaw)));
    ctx.fillStyle = isFinished ? '#10B981' : '#F59E0B';
    ctx.strokeStyle = '#020408';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(arrowSz, 0);
    ctx.lineTo(-arrowSz * 0.72, -arrowSz * 0.62);
    ctx.lineTo(-arrowSz * 0.35, 0);
    ctx.lineTo(-arrowSz * 0.72, arrowSz * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  // ResizeObserver & immediate redraw on viewMode/player status changes
  useEffect(() => {
    scheduleDraw();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => scheduleDraw());
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [maze, viewMode, hideWalls, hideFinish]);

  const statusLabel =
    player.runStatus === 'FINISHED'
      ? 'FINISHED'
      : player.runStatus === 'RACING'
        ? 'RACING'
        : player.runStatus === 'DQ'
          ? 'DQ'
          : player.ready
            ? 'READY'
            : 'STANDBY';

  const statusCls =
    statusLabel === 'FINISHED'
      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
      : statusLabel === 'RACING'
        ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
        : statusLabel === 'READY'
          ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
          : statusLabel === 'DQ'
            ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
            : 'border-slate-700 bg-slate-800/80 text-slate-400';

  const shownTimeMs =
    player.clearTimeMs !== null
      ? player.clearTimeMs
      : liveHud.streaming
        ? liveHud.elapsedMs
        : player.elapsedMs;
  const shownPct = liveHud.streaming ? liveHud.mappedPct : player.mappedPct;
  const shownDist =
    player.runStatus === 'FINISHED' || liveHud.finished
      ? 0
      : liveHud.streaming && liveHud.distanceM !== null
        ? liveHud.distanceM
        : typeof player.distanceToFinishM === 'number' && Number.isFinite(player.distanceToFinishM)
          ? player.distanceToFinishM
          : null;

  return (
    <div
      role={onSelect ? 'button' : undefined}
      tabIndex={onSelect ? 0 : undefined}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (onSelect && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`flex min-w-0 flex-col overflow-hidden rounded-xl border bg-[#060D19] transition-colors ${
        player.runStatus === 'FINISHED' || liveHud.finished
          ? 'border-emerald-400/85 ring-1 ring-emerald-400/40 shadow-[0_0_18px_rgba(16,185,129,0.2)]'
          : focused
            ? 'border-cyan-400/80 ring-1 ring-cyan-400/40'
            : 'border-white/[0.1] hover:border-cyan-400/40'
      } ${onSelect ? 'cursor-pointer' : ''} ${player.runStatus === 'DQ' ? 'opacity-60' : ''}`}
    >
      {/* Header strip */}
      <div className={`flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#040914] font-mono ${compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[10.5px]'}`}>
        <div className="flex min-w-0 items-center gap-1.5">
          {typeof rank === 'number' && player.runStatus !== 'DQ' && (
            <span
              className={`shrink-0 font-extrabold tabular-nums ${
                rank === 1
                  ? 'text-amber-300'
                  : rank === 2
                    ? 'text-slate-200'
                    : rank === 3
                      ? 'text-orange-300'
                      : 'text-slate-500'
              }`}
            >
              #{rank}
            </span>
          )}
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              player.connected ? 'bg-emerald-400' : 'bg-slate-600'
            }`}
          />
          <span className="truncate font-bold text-white">{player.name}</span>
          {player.isAi && (
            <Bot className="h-3 w-3 shrink-0 text-amber-300" aria-label="AI runner" />
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            title={`Copy slot room code ${slotRoomCode} for Spectator`}
            onClick={(e) => {
              e.stopPropagation();
              try {
                void navigator.clipboard?.writeText(slotRoomCode);
              } catch {
                // ignore
              }
              setCopiedRoom(true);
              window.setTimeout(() => setCopiedRoom(false), 1200);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/10 bg-[#071122] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-cyan-200 transition-colors hover:border-cyan-400/50 hover:text-white"
          >
            <span>{slotRoomCode}</span>
            {copiedRoom ? (
              <Check className="h-2.5 w-2.5 text-emerald-300" />
            ) : (
              <Copy className="h-2.5 w-2.5 opacity-60" />
            )}
          </button>
          <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-extrabold ${statusCls}`}>
            {statusLabel}
          </span>
        </div>
      </div>

      {/* Live 2D Canvas */}
      <div className={`relative w-full bg-[#020408] ${large ? 'aspect-[4/3] max-h-[62dvh]' : compact ? 'aspect-square' : 'aspect-square max-h-[260px]'}`}>
        <canvas ref={canvasRef} className="block h-full w-full" />
        <span className="pointer-events-none absolute left-1.5 top-1.5 rounded border border-white/10 bg-[#040914]/90 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-slate-300">
          {viewMode === 'god' ? 'God View' : 'POV'}
        </span>
        {liveHud.streaming && (
          <span className="pointer-events-none absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-[#040914]/90 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Live
          </span>
        )}
      </div>

      {/* Footer telemetry + 3D links */}
      <div className={`flex flex-col gap-1.5 border-t border-white/[0.07] bg-[#040914] font-mono text-[10px] ${compact ? 'p-1.5' : 'p-2'}`}>
        <div className="grid grid-cols-3 gap-1 tabular-nums">
          <div className="rounded border border-white/[0.06] bg-[#060D19] px-1.5 py-1 text-center">
            <span className="block text-[8.5px] uppercase text-slate-500">Mapped</span>
            <strong className="text-cyan-300">{shownPct}%</strong>
          </div>
          <div className="rounded border border-white/[0.06] bg-[#060D19] px-1.5 py-1 text-center">
            <span className="block text-[8.5px] uppercase text-slate-500">To Finish</span>
            <strong className="text-emerald-300">
              {shownDist === 0
                ? 'Done'
                : shownDist !== null
                  ? `${shownDist.toFixed(2)} m`
                  : '—'}
            </strong>
          </div>
          <div className="rounded border border-white/[0.06] bg-[#060D19] px-1.5 py-1 text-center">
            <span className="block text-[8.5px] uppercase text-slate-500">Time</span>
            <strong className={player.runStatus === 'FINISHED' ? 'text-emerald-300' : 'text-white'}>
              {player.runStatus === 'RACING' || player.clearTimeMs !== null
                ? fmtCardTime(shownTimeMs)
                : '—'}
            </strong>
          </div>
        </div>

        {(onView ?? onSelect) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              (onView ?? onSelect)?.();
            }}
            className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2 py-1 text-[10px] font-bold text-cyan-200 transition-colors hover:bg-cyan-500/25 active:scale-[0.98]"
          >
            <Eye className="h-3 w-3" />
            View
          </button>
        )}
      </div>
    </div>
  );
}
