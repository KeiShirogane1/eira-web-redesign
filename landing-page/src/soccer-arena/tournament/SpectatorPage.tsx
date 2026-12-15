import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  Maximize2,
  Minimize2,
  RefreshCw,
  Trophy,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { createInitialMatchState } from '../physics';
import { createSoccerArenaScene, type SoccerArenaSceneController } from '../scene';
import {
  resolveRobotHex,
  type CameraMode,
  type MatchState,
  type PlayerSlot,
} from '../types';
import {
  connectSpectatorClient,
  sanitizeRoomCode,
  type SpectatorBracketItem,
  type SpectatorClient,
  type SpectatorStateSnapshot,
} from '../wirelessLink';

function getInitialRoomCode(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return sanitizeRoomCode(params.get('room') || '');
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function SpectatorPage() {
  const [roomInput, setRoomInput] = useState<string>(getInitialRoomCode);
  const [connState, setConnState] = useState<'idle' | 'connecting' | 'connected' | 'disconnected'>(
    () => (getInitialRoomCode().length >= 4 ? 'connecting' : 'idle'),
  );
  const [statusMsg, setStatusMsg] = useState<string>('Enter a 4-letter Room Code to spectate');
  const [transferToast, setTransferToast] = useState<string | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraMode>('overhead');
  const [followTarget, setFollowTarget] = useState<PlayerSlot | 'all'>('all');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [switchModalOpen, setSwitchModalOpen] = useState(false);
  const [bracketView, setBracketView] = useState<'hidden' | 'compact' | 'fullscreen'>('hidden');
  const [frameHud, setFrameHud] = useState<SpectatorStateSnapshot | null>(null);

  const canvasHostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SoccerArenaSceneController | null>(null);
  const clientRef = useRef<SpectatorClient | null>(null);
  const matchRef = useRef<MatchState>(createInitialMatchState('3v3-cpu'));
  const latestFrameRef = useRef<SpectatorStateSnapshot | null>(null);
  const povDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    sceneRef.current?.setSpectateTarget(followTarget);
  }, [followTarget]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Mount Three.js 3D Spectator Scene + smooth 60fps render loop
  useEffect(() => {
    const container = canvasHostRef.current;
    if (!container) return;

    const scene = createSoccerArenaScene(container, {
      darkMode: true,
      cameraMode: 'overhead',
    });
    sceneRef.current = scene;

    const ro = new ResizeObserver(() => scene.resize());
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const f = latestFrameRef.current;
      if (f) {
        const s = matchRef.current;
        s.mode = f.mode;
        s.phase = f.phase;
        s.scoreHome = f.scoreHome;
        s.scoreAway = f.scoreAway;
        s.matchTimeRemaining = f.matchTimeRemaining;
        s.targetScore = f.targetScore;
        s.lastScorer = f.lastScorer;
        s.goalBannerTimer = f.goalBannerTimer;
        s.countdownTimer = f.countdownTimer;
        s.startFlashTimer = f.startFlashTimer;
        s.deadlockCount = f.deadlockCount;
        s.idleCountdown = f.idleCountdown;

        const alpha = 1 - Math.exp(-22 * dt);
        s.ball.x += (f.ball.x - s.ball.x) * alpha;
        s.ball.z += (f.ball.z - s.ball.z) * alpha;
        s.ball.vx = f.ball.vx;
        s.ball.vz = f.ball.vz;
        s.ball.radius = f.ball.radius;

        if (s.robots.length !== f.robots.length) {
          s.robots = f.robots.map((r) => ({
            id: r.id,
            slot: r.slot,
            team: r.team,
            color: r.color,
            armColor: r.armColor,
            playerName: r.playerName,
            isReady: r.isReady,
            controller: 'cpu',
            role: 'striker',
            homeX: r.x,
            homeZ: r.z,
            homeHeading: r.heading,
            x: r.x,
            z: r.z,
            heading: r.heading,
            vx: 0,
            vz: 0,
            omega: 0,
            pwmLeft: 0,
            pwmRight: 0,
            wheelAngleLeft: r.wheelAngleLeft,
            wheelAngleRight: r.wheelAngleRight,
          }));
        } else {
          for (let i = 0; i < f.robots.length; i++) {
            const src = f.robots[i];
            const dst = s.robots[i];
            dst.id = src.id;
            dst.slot = src.slot;
            dst.team = src.team;
            dst.color = src.color;
            dst.armColor = src.armColor;
            dst.playerName = src.playerName;
            dst.isReady = src.isReady;
            dst.x += (src.x - dst.x) * alpha;
            dst.z += (src.z - dst.z) * alpha;
            let dh = src.heading - dst.heading;
            while (dh > Math.PI) dh -= Math.PI * 2;
            while (dh < -Math.PI) dh += Math.PI * 2;
            dst.heading += dh * alpha;
            dst.wheelAngleLeft = src.wheelAngleLeft;
            dst.wheelAngleRight = src.wheelAngleRight;
          }
        }
      }

      scene.syncState(matchRef.current, dt);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  const handleConnect = useCallback(
    (codeOverride?: string) => {
      const code = sanitizeRoomCode(codeOverride ?? roomInput);
      if (code.length < 4) {
        setStatusMsg('Enter a 4-letter Room Code');
        return;
      }
      setRoomInput(code);
      setSwitchModalOpen(false);
      latestFrameRef.current = null;
      clientRef.current?.disconnect();
      clientRef.current = connectSpectatorClient({
        roomCode: code,
        onFrame: (frame) => {
          latestFrameRef.current = frame;
          setFrameHud(frame);
        },
        onTransfer: (pkt) => {
          // Automatically follow winning team to the new Waiting Room!
          const note = `Winners advanced → Following to ${pkt.roomLabel}…`;
          setTransferToast(note);
          window.setTimeout(() => {
            handleConnect(pkt.targetRoomCode);
          }, 150);
          window.setTimeout(() => {
            setTransferToast((cur) => (cur === note ? null : cur));
          }, 4200);
        },
        onStateChange: (state, msg) => {
          setConnState(state);
          if (msg) setStatusMsg(msg);
        },
      });
    },
    [roomInput],
  );

  useEffect(() => {
    const initial = getInitialRoomCode();
    if (initial.length >= 4) {
      handleConnect(initial);
    }
    return () => {
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const availableRooms = frameHud?.availableRooms ?? [];
  const currentRoomIdx = availableRooms.findIndex((r) => r.roomCode === frameHud?.roomCode);

  const handleStepRoom = (delta: -1 | 1) => {
    if (availableRooms.length <= 1) return;
    const base = currentRoomIdx >= 0 ? currentRoomIdx : 0;
    const nextIdx = (base + delta + availableRooms.length) % availableRooms.length;
    const target = availableRooms[nextIdx];
    if (target && target.roomCode !== frameHud?.roomCode) {
      handleConnect(target.roomCode);
    }
  };

  const toggleFullscreen = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else {
      await document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (cameraMode !== 'chase' || povDragRef.current.pointerId !== null) return;
    povDragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (povDragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - povDragRef.current.lastX;
    const dy = e.clientY - povDragRef.current.lastY;
    povDragRef.current.lastX = e.clientX;
    povDragRef.current.lastY = e.clientY;
    sceneRef.current?.rotateChasePov(-dx * 0.007, dy * 0.005);
  };
  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (povDragRef.current.pointerId !== e.pointerId) return;
    povDragRef.current.pointerId = null;
  };

  const countdownLabel =
    frameHud?.phase === 'COUNTDOWN'
      ? Math.ceil(frameHud.countdownTimer) >= 3
        ? '3'
        : Math.ceil(frameHud.countdownTimer) === 2
          ? '2'
          : '1'
      : frameHud?.phase === 'PLAYING' && frameHud.startFlashTimer > 0
        ? 'START!'
        : null;

  // Group bracket items by roundIndex for the Show Bracket modal
  const bracketItems = frameHud?.bracket ?? [];
  const maxRound = bracketItems.reduce((acc, m) => Math.max(acc, m.roundIndex), 0);
  const bracketRounds: SpectatorBracketItem[][] = [];
  if (bracketItems.length > 0) {
    for (let r = 0; r <= maxRound; r++) {
      bracketRounds.push(bracketItems.filter((m) => m.roundIndex === r));
    }
  }

  return (
    <div className="fixed inset-0 flex h-[100dvh] w-[100dvw] flex-col bg-[#060d19] text-slate-100">
      {/* Watch-Only Spectator Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/90 px-3 py-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300">
            <Eye className="h-3.5 w-3.5" />
            SPECTATOR
          </span>

          {/* Left / Right Arrows + Current Room Switcher */}
          <div className="flex items-center gap-1 rounded-xl border border-slate-700/90 bg-slate-900 p-0.5 font-mono text-[11px]">
            <button
              type="button"
              disabled={availableRooms.length <= 1}
              onClick={() => handleStepRoom(-1)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
              title="Previous Room"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 font-bold whitespace-nowrap text-white">
              {frameHud?.roomLabel || `Room ${roomInput || '----'}`}
            </span>
            <button
              type="button"
              disabled={availableRooms.length <= 1}
              onClick={() => handleStepRoom(1)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
              title="Next Room"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Show Bracket Button */}
          {bracketItems.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setBracketView((v) => (v === 'hidden' ? 'compact' : 'hidden'))
              }
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                bracketView !== 'hidden'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                  : 'border-amber-400/45 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              {bracketView === 'hidden' ? 'Show Bracket' : 'Hide Bracket'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setSwitchModalOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[10px] font-bold text-slate-200 hover:border-sky-400 hover:text-sky-300"
            title="Switch Room by Code"
          >
            {connState === 'connected' ? (
              <Wifi className="h-3 w-3 text-emerald-400" />
            ) : (
              <WifiOff className="h-3 w-3 text-amber-400" />
            )}
            {connState === 'connected' ? `CODE ${roomInput}` : connState.toUpperCase()}
          </button>
        </div>

        {/* Camera Mode & Fullscreen Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center rounded-xl border border-slate-700 bg-slate-900 p-0.5 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setCameraMode('overhead')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-bold transition-colors ${
                cameraMode === 'overhead'
                  ? 'bg-[#F05A1A] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Overhead
            </button>
            <button
              type="button"
              onClick={() => setCameraMode('chase')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-bold transition-colors ${
                cameraMode === 'chase'
                  ? 'bg-[#F05A1A] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Chase POV
            </button>
          </div>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-200 hover:bg-slate-800"
            title="Fullscreen Spectator Display"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit FS' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>

      {/* Live 3D Spectator Viewport */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => sceneRef.current?.resetChasePov()}
        className="relative min-h-0 flex-1 overflow-hidden"
      >
        <div ref={canvasHostRef} className="h-full w-full" />

        {/* Side Floating Left / Right Room Switcher Arrows */}
        {availableRooms.length > 1 && connState === 'connected' && bracketView === 'hidden' && (
          <>
            <button
              type="button"
              onClick={() => handleStepRoom(-1)}
              aria-label="Previous Room"
              className="absolute left-3 top-1/2 z-20 flex h-12 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-2xl border border-white/15 bg-slate-950/75 text-white shadow-xl backdrop-blur-md transition-all hover:scale-105 hover:border-sky-400 hover:bg-slate-900"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => handleStepRoom(1)}
              aria-label="Next Room"
              className="absolute right-3 top-1/2 z-20 flex h-12 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-2xl border border-white/15 bg-slate-950/75 text-white shadow-xl backdrop-blur-md transition-all hover:scale-105 hover:border-sky-400 hover:bg-slate-900"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}

        {/* Auto-Transfer Toast */}
        {transferToast && (
          <div className="pointer-events-none absolute inset-x-0 bottom-16 z-30 flex justify-center px-4">
            <div className="rounded-full border border-emerald-400/60 bg-emerald-500/20 px-4 py-1.5 font-mono text-xs font-extrabold text-emerald-200 shadow-xl backdrop-blur-md">
              {transferToast}
            </div>
          </div>
        )}

        {/* Broadcast Scoreboard (Home Score · Center Timer & Win Rule · Away Score) */}
        {frameHud && (
          <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex items-start justify-between px-4 sm:px-6">
            <div className="inline-flex items-center gap-2 rounded-xl border border-sky-400/40 bg-sky-950/85 px-3.5 py-1.5 font-mono text-sm font-extrabold text-sky-300 shadow-lg backdrop-blur-md sm:text-lg">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
              <span>{frameHud.teamNames.home || 'LEFT'}</span>
              <span className="text-white">{frameHud.scoreHome}</span>
            </div>

            <div className="flex flex-col items-center gap-1">
              <div className="rounded-xl border border-white/15 bg-slate-950/90 px-4 py-1.5 font-mono text-base font-extrabold tracking-widest text-white shadow-lg backdrop-blur-md sm:text-xl">
                {formatClock(frameHud.matchTimeRemaining)}
              </div>
              <span className="rounded-full border border-white/10 bg-slate-950/80 px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-300">
                {frameHud.targetScore !== null
                  ? `First to ${frameHud.targetScore}`
                  : 'Deathmatch · 3:00'}
              </span>
            </div>

            <div className="inline-flex items-center gap-2 rounded-xl border border-[#F05A1A]/45 bg-[#26120b]/85 px-3.5 py-1.5 font-mono text-sm font-extrabold text-[#F05A1A] shadow-lg backdrop-blur-md sm:text-lg">
              <span className="text-white">{frameHud.scoreAway}</span>
              <span>{frameHud.teamNames.away || 'RIGHT'}</span>
              <span className="h-2.5 w-2.5 rounded-full bg-[#F05A1A]" />
            </div>
          </div>
        )}

        {/* BIG WAITING FOR THE NEXT OPPONENTS BANNER */}
        {frameHud && frameHud.waitingForOpponent && frameHud.phase === 'READY' && bracketView === 'hidden' && (
          <div className="pointer-events-none absolute inset-x-0 top-24 z-20 flex justify-center px-4">
            <div className="rounded-3xl border-2 border-amber-400/80 bg-slate-950/90 px-7 py-4 text-center shadow-2xl backdrop-blur-md">
              <p className="font-mono text-xs font-bold uppercase tracking-[0.25em] text-sky-300">
                {frameHud.roomLabel || 'WAITING ROOM'}
              </p>
              <h2 className="mt-1 font-display text-2xl font-extrabold uppercase tracking-wide text-amber-300 sm:text-4xl">
                Waiting for the Next Opponents
              </h2>
              <p className="mt-1 font-mono text-xs text-slate-200 sm:text-sm">
                {frameHud.teamNames.home !== 'TBD'
                  ? frameHud.teamNames.home
                  : frameHud.teamNames.away !== 'TBD'
                    ? frameHud.teamNames.away
                    : 'Winning Team'}{' '}
                is warming up on the pitch · Please standby
              </p>
            </div>
          </div>
        )}

        {/* Countdown Banner (3 - 2 - 1 - START!) */}
        {countdownLabel && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div
              className={`rounded-2xl border px-8 py-4 font-display font-extrabold text-white shadow-2xl ${
                countdownLabel === 'START!'
                  ? 'border-emerald-400/70 bg-emerald-500/90 text-4xl sm:text-5xl'
                  : 'border-[#F05A1A]/70 bg-slate-950/90 text-5xl sm:text-6xl'
              }`}
            >
              {countdownLabel}
            </div>
          </div>
        )}

        {/* Goal Banner */}
        {frameHud && frameHud.goalBannerTimer > 0 && frameHud.lastScorer && frameHud.phase === 'PLAYING' && (
          <div className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-4">
            <div className="rounded-2xl border border-white/25 bg-[#F05A1A]/90 px-6 py-2.5 font-display text-xl font-extrabold text-white shadow-2xl">
              GOAL! ·{' '}
              {frameHud.lastScorer === 'home'
                ? frameHud.teamNames.home || 'LEFT TEAM'
                : frameHud.teamNames.away || 'RIGHT TEAM'}{' '}
              SCORES!
            </div>
          </div>
        )}

        {/* Stuck-Ball 1 - 2 - 3 Reset Countdown */}
        {frameHud && frameHud.phase === 'PLAYING' && frameHud.deadlockCount !== null && (
          <div className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-4">
            <div className="flex items-center gap-2.5 rounded-full border border-[#F05A1A]/70 bg-slate-950/90 px-4 py-1.5 font-mono text-xs font-bold tracking-wider text-white shadow-xl backdrop-blur-md">
              <span className="text-amber-300">BALL LOCKED · RESET</span>
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#F05A1A] font-display text-sm font-extrabold text-white">
                {frameHud.deadlockCount}
              </span>
            </div>
          </div>
        )}

        {/* Idle-Ball Auto-Reset Countdown */}
        {frameHud &&
          frameHud.phase === 'PLAYING' &&
          frameHud.deadlockCount === null &&
          frameHud.idleCountdown !== null && (
            <div className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-4">
              <div className="rounded-full border border-amber-400/60 bg-slate-950/90 px-4 py-1.5 font-mono text-xs font-bold text-amber-300 shadow-lg backdrop-blur-md">
                BALL IDLE — CENTER IN {frameHud.idleCountdown.toFixed(1)}s
              </div>
            </div>
          )}

        {/* Full-Time / Target Score Winner Announcement */}
        {frameHud && frameHud.phase === 'GAME_OVER' && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-emerald-400/60 bg-slate-950/95 px-8 py-6 text-center shadow-2xl">
              <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-amber-300">
                {frameHud.targetScore !== null &&
                (frameHud.scoreHome >= frameHud.targetScore ||
                  frameHud.scoreAway >= frameHud.targetScore)
                  ? `FIRST TO ${frameHud.targetScore} · MATCH COMPLETE`
                  : 'FULL TIME · 3:00 COMPLETE'}
              </p>
              <h2 className="font-display text-3xl font-extrabold text-emerald-300 sm:text-4xl">
                {frameHud.scoreHome > frameHud.scoreAway
                  ? `${frameHud.teamNames.home || 'LEFT'} WINS!`
                  : frameHud.scoreAway > frameHud.scoreHome
                    ? `${frameHud.teamNames.away || 'RIGHT'} WINS!`
                    : 'DRAW MATCH!'}
              </h2>
              <p className="font-mono text-lg font-extrabold text-white">
                {frameHud.scoreHome} — {frameHud.scoreAway}
              </p>
            </div>
          </div>
        )}

        {/* Chase POV Player Switcher Bar */}
        {cameraMode === 'chase' && frameHud && bracketView === 'hidden' && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-3">
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-slate-950/90 p-2 shadow-2xl backdrop-blur-md">
              <span className="px-1.5 font-mono text-[10px] font-bold uppercase text-slate-400">
                Follow POV:
              </span>
              <button
                type="button"
                onClick={() => setFollowTarget('all')}
                className={`cursor-pointer rounded-xl px-2.5 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                  followTarget === 'all'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                All Split
              </button>
              {frameHud.robots.map((r) => {
                const active = followTarget === r.slot;
                return (
                  <button
                    key={r.slot}
                    type="button"
                    onClick={() => setFollowTarget(r.slot)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                      active
                        ? 'border-white bg-[#F05A1A] text-white shadow'
                        : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: resolveRobotHex(r.color) }}
                    />
                    <span>{r.playerName ? r.playerName : r.slot.toUpperCase()}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* INTERACTIVE SPECTATOR BRACKET OVERLAY (Minimize / Fullscreen / Click any room to watch!) */}
        {bracketView !== 'hidden' && bracketRounds.length > 0 && (
          <div
            className={`absolute z-40 flex flex-col overflow-hidden border border-amber-400/45 bg-slate-950/95 shadow-2xl backdrop-blur-md transition-all ${
              bracketView === 'fullscreen'
                ? 'inset-0 rounded-none p-5'
                : 'inset-x-4 bottom-4 top-16 mx-auto max-w-4xl rounded-3xl p-4'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-400" />
                <h2 className="font-display text-base font-extrabold uppercase tracking-wider text-white sm:text-lg">
                  Live Tournament Bracket
                </h2>
                <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
                  · Click any room to watch live
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setBracketView((v) => (v === 'fullscreen' ? 'compact' : 'fullscreen'))
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3 py-1.5 font-mono text-[11px] font-bold text-sky-300 hover:bg-sky-500/25"
                >
                  {bracketView === 'fullscreen' ? (
                    <>
                      <Minimize2 className="h-3.5 w-3.5" />
                      Compact
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3.5 w-3.5" />
                      Fullscreen Bracket
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setBracketView('hidden')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-[11px] font-bold text-slate-200 hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                  Minimize
                </button>
              </div>
            </div>

            <div className="mt-4 flex-1 overflow-auto">
              <div
                className="grid min-h-full items-center gap-4"
                style={{
                  gridTemplateColumns: `repeat(${bracketRounds.length}, minmax(185px, 1fr))`,
                }}
              >
                {bracketRounds.map((roundList, rIdx) => (
                  <div key={rIdx} className="flex flex-col justify-around gap-3">
                    <span
                      className={`text-center font-mono text-[11px] font-extrabold uppercase tracking-wider ${
                        rIdx === bracketRounds.length - 1 ? 'text-amber-400' : 'text-slate-400'
                      }`}
                    >
                      {roundList[0]?.roundTitle ?? `Round ${rIdx + 1}`}
                    </span>

                    {roundList.map((m) => {
                      const isWatching = Boolean(m.roomCode && m.roomCode === frameHud?.roomCode);
                      const canWatch = Boolean(m.roomCode && !m.isBye);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={!canWatch}
                          onClick={() => {
                            if (!m.roomCode) return;
                            if (m.roomCode !== frameHud?.roomCode) {
                              handleConnect(m.roomCode);
                            }
                            setBracketView('hidden');
                          }}
                          className={`flex flex-col gap-1.5 rounded-2xl border p-3 text-left transition-all ${
                            m.isBye
                              ? 'cursor-default border-amber-500/40 bg-amber-500/5'
                              : isWatching
                                ? 'cursor-pointer border-sky-400 bg-sky-500/15 ring-2 ring-sky-400/50'
                                : canWatch
                                  ? 'cursor-pointer border-slate-700 bg-slate-900/90 hover:border-emerald-400 hover:bg-slate-800/90'
                                  : 'cursor-default border-slate-800 bg-slate-900/50 opacity-60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate whitespace-nowrap font-mono text-[10px] font-extrabold uppercase text-sky-300">
                              {m.label}
                            </span>
                            <span
                              className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                                isWatching
                                  ? 'bg-sky-400 text-slate-950'
                                  : m.isBye
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : m.status === 'FINISHED'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : m.status === 'LIVE'
                                        ? 'bg-[#F05A1A]/25 text-[#F05A1A]'
                                        : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {isWatching ? 'WATCHING' : m.isBye ? 'BYE' : m.status}
                            </span>
                          </div>

                          {!m.isBye && (
                            <div className="flex items-center gap-1">
                              <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F05A1A]">
                                {m.mode === '3v3-cpu' ? '3v3' : '1v1'}
                              </span>
                              <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                                {m.targetScore === null ? 'DM 3:00' : `FT ${m.targetScore}`}
                              </span>
                            </div>
                          )}

                          {/* Home Row (Green WIN / Red LOSE) */}
                          <div
                            className={`flex items-center justify-between rounded-lg border px-2 py-1 font-mono text-[11px] font-bold ${
                              m.status === 'FINISHED' && m.winner === 'home'
                                ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                                : m.status === 'FINISHED' && m.winner === 'away'
                                  ? 'border-red-500/80 bg-red-500/20 text-red-200 line-through'
                                  : 'border-slate-800 bg-slate-950 text-white'
                            }`}
                          >
                            <span className="truncate uppercase">{m.homeTeam}</span>
                            {!m.isBye && <span>{m.scoreHome}</span>}
                          </div>

                          {/* Away Row */}
                          <div
                            className={`flex items-center justify-between rounded-lg border px-2 py-1 font-mono text-[11px] font-bold ${
                              m.isBye
                                ? 'border-dashed border-amber-500/40 bg-amber-500/10 text-amber-300'
                                : m.status === 'FINISHED' && m.winner === 'away'
                                  ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                                  : m.status === 'FINISHED' && m.winner === 'home'
                                    ? 'border-red-500/80 bg-red-500/20 text-red-200 line-through'
                                    : 'border-slate-800 bg-slate-950 text-white'
                            }`}
                          >
                            <span className="truncate uppercase">
                              {m.isBye ? 'BYE' : m.awayTeam}
                            </span>
                            {!m.isBye && <span>{m.scoreAway}</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Room Code Join / Switch Room Overlay */}
        {(connState !== 'connected' || switchModalOpen) && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
            <div className="flex w-full max-w-sm flex-col items-center gap-3.5 rounded-3xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
                <Eye className="h-6 w-6" />
              </div>
              <h1 className="font-display text-lg font-extrabold text-white">
                {switchModalOpen ? 'Switch Spectator Room' : 'Spectate Live Match'}
              </h1>
              <p className="font-mono text-xs text-slate-400">{statusMsg}</p>
              <div className="flex w-full items-center gap-2">
                <input
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(sanitizeRoomCode(e.target.value))}
                  placeholder="ROOM CODE"
                  maxLength={6}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-center font-mono text-sm font-bold uppercase tracking-widest text-white outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  onClick={() => handleConnect(roomInput)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Watch
                </button>
              </div>
              {switchModalOpen && connState === 'connected' && (
                <button
                  type="button"
                  onClick={() => setSwitchModalOpen(false)}
                  className="cursor-pointer font-mono text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
