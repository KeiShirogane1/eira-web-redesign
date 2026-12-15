import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Camera,
  Check,
  Copy,
  Crown,
  Eye,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  createInitialMatchState,
  DEFAULT_SPEED_LEVEL,
  DEFAULT_TARGET_SCORE,
  resetFullMatch,
  setMatchMode,
  setRobotColors,
  setTargetScore,
  startCountdownInPlace,
  stepMatchPhysics,
} from '../physics';
import { createSoccerArenaScene, type SoccerArenaSceneController } from '../scene';
import {
  resolveRobotHex,
  type CameraMode,
  type DriveInput,
  type GameMode,
  type MatchState,
  type PlayerSlot,
} from '../types';
import {
  buildRoomJoinUrl,
  buildSpectatorUrl,
  createArenaWirelessHost,
  type ArenaWirelessHost,
  type SpectatorStateSnapshot,
  type WirelessHostStatus,
} from '../wirelessLink';
import { MiniPitchPreview } from './MiniPitchPreview';
import {
  createInitialBracket,
  type BracketMatch,
  type BracketSize,
  type RoomRuntimeSummary,
} from './tournamentTypes';

const STORAGE_KEY = 'erovoutika-tournament-bracket-v1';
const INITIAL_ROOM_IDS = [1, 2, 3, 4, 5, 6];
const ALL_SLOTS: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];

interface RoomRuntime {
  roomIndex: number;
  match: MatchState;
  host: ArenaWirelessHost;
  status: WirelessHostStatus | null;
  teamNames: { home: string; away: string };
  remoteSlots: Record<
    PlayerSlot,
    {
      throttle: number;
      turn: number;
      speedLevel: number;
      active: boolean;
      connected: boolean;
      controlMode: 'arcade' | 'car';
    }
  >;
  autoStartTimer: number | null;
  lastBroadcastAt: number;
  finishedReported: boolean;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function activeSlotsForMode(mode: GameMode): PlayerSlot[] {
  if (mode === '1v1-cpu') return ['p1'];
  if (mode === '2p-1v1') return ['p1', 'p2'];
  return ALL_SLOTS;
}

function buildSnapshot(rt: RoomRuntime): SpectatorStateSnapshot {
  const s = rt.match;
  return {
    roomCode: rt.host.roomCode,
    roomLabel: `Room ${rt.roomIndex}`,
    mode: s.mode,
    phase: s.phase,
    scoreHome: s.scoreHome,
    scoreAway: s.scoreAway,
    matchTimeRemaining: s.matchTimeRemaining,
    targetScore: s.targetScore,
    teamNames: { ...rt.teamNames },
    lastScorer: s.lastScorer,
    goalBannerTimer: s.goalBannerTimer,
    countdownTimer: s.countdownTimer,
    startFlashTimer: s.startFlashTimer,
    ball: {
      x: Number(s.ball.x.toFixed(3)),
      z: Number(s.ball.z.toFixed(3)),
      vx: Number(s.ball.vx.toFixed(2)),
      vz: Number(s.ball.vz.toFixed(2)),
      radius: s.ball.radius,
    },
    robots: s.robots.map((r) => ({
      id: r.id,
      slot: r.slot,
      team: r.team,
      color: r.color,
      armColor: r.armColor,
      playerName: r.playerName,
      isReady: r.isReady,
      x: Number(r.x.toFixed(3)),
      z: Number(r.z.toFixed(3)),
      heading: Number(r.heading.toFixed(3)),
      wheelAngleLeft: Number(r.wheelAngleLeft.toFixed(2)),
      wheelAngleRight: Number(r.wheelAngleRight.toFixed(2)),
    })),
  };
}

export function TournamentHubPage() {
  const [bracketSize, setBracketSize] = useState<BracketSize>(8);
  const [tournamentMode, setTournamentMode] = useState<GameMode>('3v3-cpu');
  const [targetScoreState, setTargetScoreState] = useState<number | null>(DEFAULT_TARGET_SCORE);
  const [bracket, setBracket] = useState<BracketMatch[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as BracketMatch[];
        if (Array.isArray(parsed) && parsed.length >= 3) return parsed;
      }
    } catch {
      // ignore
    }
    return createInitialBracket(8);
  });

  const [roomIds, setRoomIds] = useState<number[]>(INITIAL_ROOM_IDS);
  const [spotlightRoom, setSpotlightRoom] = useState<number>(1);
  const roomIdsRef = useRef<number[]>(roomIds);
  roomIdsRef.current = roomIds;
  const [cameraMode, setCameraMode] = useState<CameraMode>('overhead');
  const [followTarget, setFollowTarget] = useState<PlayerSlot | 'all'>('all');
  const [specFullscreen, setSpecFullscreen] = useState(false);

  const [roomSummaries, setRoomSummaries] = useState<RoomRuntimeSummary[]>([]);
  const [qrModalRoom, setQrModalRoom] = useState<number | null>(null);
  const [qrImages, setQrImages] = useState<{ player: string; spectator: string }>({
    player: '',
    spectator: '',
  });
  const [copiedType, setCopiedType] = useState<'player' | 'spectator' | null>(null);

  const roomsRef = useRef<Map<number, RoomRuntime>>(new Map());
  const bracketRef = useRef<BracketMatch[]>(bracket);
  bracketRef.current = bracket;
  const spotlightRoomRef = useRef<number>(spotlightRoom);
  spotlightRoomRef.current = spotlightRoom;
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;

  const spectatorWrapRef = useRef<HTMLDivElement>(null);
  const spectatorCanvasRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SoccerArenaSceneController | null>(null);
  const povDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  // Persist bracket changes to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bracket));
    } catch {
      // ignore
    }
  }, [bracket]);

  // Helper: advance winner in bracket when a room finishes
  const advanceMatchWinner = useCallback(
    (roomIndex: number, scoreHome: number, scoreAway: number, forcedWinner?: 'home' | 'away') => {
      setBracket((prev) => {
        // Find the active (non-finished) bracket match assigned to this room
        const idx = prev.findIndex((m) => m.roomIndex === roomIndex && m.status !== 'FINISHED');
        if (idx === -1) return prev;
        const target = prev[idx];
        const winner: 'home' | 'away' =
          forcedWinner ?? (scoreHome >= scoreAway ? 'home' : 'away');
        const winnerName = winner === 'home' ? target.homeTeam : target.awayTeam;

        const next = prev.map((m) => ({ ...m }));
        next[idx] = {
          ...next[idx],
          scoreHome,
          scoreAway,
          status: 'FINISHED',
          winner,
        };

        if (target.nextMatchId && target.nextSide) {
          const nextIdx = next.findIndex((m) => m.id === target.nextMatchId);
          if (nextIdx !== -1) {
            if (target.nextSide === 'home') {
              next[nextIdx].homeTeam = winnerName;
            } else {
              next[nextIdx].awayTeam = winnerName;
            }
          }
        }
        return next;
      });
    },
    [],
  );

  // Start a specific room (called by Auto-Start when all ready OR Room Manager button)
  const startRoomMatch = useCallback((roomIndex: number) => {
    const rt = roomsRef.current.get(roomIndex);
    if (!rt) return;
    if (rt.autoStartTimer !== null) {
      window.clearTimeout(rt.autoStartTimer);
      rt.autoStartTimer = null;
    }
    rt.finishedReported = false;
    for (const r of rt.match.robots) {
      r.isReady = false;
    }
    startCountdownInPlace(rt.match);
    rt.host.resetReadyStates();
    rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase);
  }, []);

  const togglePauseRoom = useCallback((roomIndex: number) => {
    const rt = roomsRef.current.get(roomIndex);
    if (!rt) return;
    if (rt.match.phase === 'PLAYING' || rt.match.phase === 'COUNTDOWN') {
      rt.match.phase = 'PAUSED';
    } else if (rt.match.phase === 'PAUSED') {
      rt.match.phase = 'PLAYING';
    }
    rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase);
  }, []);

  const resetRoomMatch = useCallback((roomIndex: number) => {
    const rt = roomsRef.current.get(roomIndex);
    if (!rt) return;
    if (rt.autoStartTimer !== null) {
      window.clearTimeout(rt.autoStartTimer);
      rt.autoStartTimer = null;
    }
    rt.finishedReported = false;
    resetFullMatch(rt.match);
    rt.match.phase = 'READY';
    for (const r of rt.match.robots) {
      r.isReady = false;
    }
    rt.host.resetReadyStates();
    rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, 'READY');
  }, []);

  const spawnRoom = useCallback(
    (idx: number) => {
      const map = roomsRef.current;
      if (map.has(idx)) return;
      const match = createInitialMatchState(tournamentMode, DEFAULT_SPEED_LEVEL);
      setTargetScore(match, targetScoreState);
      match.phase = 'READY';

      const assigned = bracketRef.current.find((m) => m.roomIndex === idx && m.status !== 'FINISHED');
      const initTeams = {
        home: assigned?.homeTeam || `ROOM ${idx} L`,
        away: assigned?.awayTeam || `ROOM ${idx} R`,
      };

      const rt: RoomRuntime = {
        roomIndex: idx,
        match,
        host: null as unknown as ArenaWirelessHost,
        status: null,
        teamNames: initTeams,
        remoteSlots: {
          p1: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
          p2: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
          p3: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
          p4: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
          p5: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
          p6: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
        },
        autoStartTimer: null,
        lastBroadcastAt: 0,
        finishedReported: false,
      };

      rt.host = createArenaWirelessHost({
        initialMode: tournamentMode,
        initialTeamNames: initTeams,
        initialMatchPhase: 'READY',
        onStatus: (status) => {
          rt.status = status;
          for (const s of ALL_SLOTS) {
            rt.remoteSlots[s].connected = status.connectedSlots[s];
            if (!status.connectedSlots[s]) {
              rt.remoteSlots[s].throttle = 0;
              rt.remoteSlots[s].turn = 0;
              rt.remoteSlots[s].active = false;
            }
            const robot = rt.match.robots.find((r) => r.slot === s);
            if (robot) {
              robot.isReady = Boolean(status.readySlots[s]);
            }
          }

          // Auto-start when ALL connected players in this room are READY!
          if (rt.match.phase === 'READY') {
            const avail = activeSlotsForMode(rt.match.mode);
            const conn = avail.filter((s) => status.connectedSlots[s]);
            const rdy = avail.filter((s) => status.readySlots[s]);
            const minReq = rt.match.mode === '1v1-cpu' ? 1 : 2;
            if (conn.length >= minReq && rdy.length === conn.length) {
              if (rt.autoStartTimer === null) {
                const delay = conn.length === avail.length ? 350 : 2200;
                rt.autoStartTimer = window.setTimeout(() => {
                  rt.autoStartTimer = null;
                  if (rt.match.phase === 'READY') {
                    startRoomMatch(idx);
                  }
                }, delay);
              }
            } else if (rt.autoStartTimer !== null) {
              window.clearTimeout(rt.autoStartTimer);
              rt.autoStartTimer = null;
            }
          }
        },
        onProfileChange: (profile) => {
          setRobotColors(
            rt.match,
            profile.slot,
            profile.bodyColor,
            profile.armColor,
            profile.playerName,
          );
        },
        onDrive: (pkt) => {
          rt.remoteSlots[pkt.slot] = {
            throttle: pkt.throttle,
            turn: pkt.turn,
            speedLevel: pkt.speedLevel,
            active: pkt.active,
            connected: true,
            controlMode: pkt.controlMode === 'arcade' ? 'arcade' : 'car',
          };
        },
        onAction: (pkt) => {
          if (pkt.action === 'pause') {
            togglePauseRoom(idx);
          }
        },
      });

      map.set(idx, rt);
    },
    [startRoomMatch, targetScoreState, togglePauseRoom, tournamentMode],
  );

  const handleAddRoom = useCallback(() => {
    setRoomIds((prev) => {
      const nextId = prev.length > 0 ? Math.max(...prev) + 1 : 1;
      spawnRoom(nextId);
      setSpotlightRoom(nextId);
      return [...prev, nextId];
    });
  }, [spawnRoom]);

  const handleRemoveRoom = useCallback((idx: number) => {
    setRoomIds((prev) => {
      if (prev.length <= 1) return prev;
      const rt = roomsRef.current.get(idx);
      if (rt) {
        if (rt.autoStartTimer !== null) window.clearTimeout(rt.autoStartTimer);
        rt.host.destroy();
        roomsRef.current.delete(idx);
      }
      const next = prev.filter((id) => id !== idx);
      if (spotlightRoomRef.current === idx && next.length > 0) {
        setSpotlightRoom(next[0]);
      }
      return next;
    });
  }, []);

  // Initialize initial rooms + independent PeerJS Room Hosts once
  useEffect(() => {
    const map = roomsRef.current;
    for (const idx of INITIAL_ROOM_IDS) {
      spawnRoom(idx);
    }

    return () => {
      for (const rt of map.values()) {
        if (rt.autoStartTimer !== null) window.clearTimeout(rt.autoStartTimer);
        rt.host.destroy();
      }
      map.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync tournamentMode, targetScoreState, and bracket team names into all active rooms
  useEffect(() => {
    for (const idx of roomIds) {
      const rt = roomsRef.current.get(idx);
      if (!rt) continue;
      if (rt.match.mode !== tournamentMode) {
        setMatchMode(rt.match, tournamentMode);
        rt.match.phase = 'READY';
        rt.finishedReported = false;
      }
      setTargetScore(rt.match, targetScoreState);
      const assigned = bracket.find((m) => m.roomIndex === idx && m.status !== 'FINISHED');
      if (assigned) {
        rt.teamNames = { home: assigned.homeTeam, away: assigned.awayTeam };
      }
      rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase);
    }
  }, [bracket, roomIds, tournamentMode, targetScoreState]);

  // Mount SINGLE Three.js 3D Spectator Scene + unified 6-room physics loop
  useEffect(() => {
    const container = spectatorCanvasRef.current;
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
    let hudTimer = 0;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // Step headless physics for all 6 rooms (< 0.5ms total!)
      for (const rt of roomsRef.current.values()) {
        const remoteInputs: Partial<Record<PlayerSlot, DriveInput>> = {};
        for (const s of ALL_SLOTS) {
          const rs = rt.remoteSlots[s];
          if (rs.connected) {
            remoteInputs[s] = {
              throttle: rs.throttle,
              turn: rs.turn,
              speedLevel: rs.speedLevel,
              controlMode: cameraModeRef.current === 'chase' && rt.roomIndex === spotlightRoomRef.current
                ? 'car'
                : rs.controlMode,
            };
          }
        }

        const p1Fallback: DriveInput = remoteInputs.p1 ?? {
          throttle: 0,
          turn: 0,
          speedLevel: DEFAULT_SPEED_LEVEL,
          controlMode: 'car',
        };
        const p2Fallback: DriveInput | null =
          rt.match.mode === '2p-1v1'
            ? (remoteInputs.p2 ?? {
                throttle: 0,
                turn: 0,
                speedLevel: DEFAULT_SPEED_LEVEL,
                controlMode: 'car',
              })
            : null;

        stepMatchPhysics(rt.match, p1Fallback, p2Fallback, dt, remoteInputs);

        // Auto-advance bracket when a room reaches GAME_OVER
        if (rt.match.phase === 'GAME_OVER' && !rt.finishedReported) {
          rt.finishedReported = true;
          rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, 'GAME_OVER');
          advanceMatchWinner(rt.roomIndex, rt.match.scoreHome, rt.match.scoreAway);
        }

        // Broadcast ~25Hz frame to any remote Watch-Only Spectators subscribed to this room
        if (rt.host.getSpectatorCount() > 0 && now - rt.lastBroadcastAt >= 40) {
          rt.lastBroadcastAt = now;
          rt.host.broadcastSpectatorFrame(buildSnapshot(rt));
        }
      }

      // Render ONLY the spotlighted room in the single 3D Spectator WebGL canvas!
      const spot = roomsRef.current.get(spotlightRoomRef.current);
      if (spot) {
        scene.syncState(spot.match, dt);
      }

      // Sync React HUD summaries at ~6Hz
      hudTimer += dt;
      if (hudTimer >= 0.16) {
        hudTimer = 0;
        const summaries: RoomRuntimeSummary[] = roomIdsRef.current.map((idx) => {
          const rt = roomsRef.current.get(idx);
          const avail = activeSlotsForMode(rt?.match.mode ?? '3v3-cpu');
          const connectedCount = rt
            ? avail.filter((s) => rt.status?.connectedSlots[s]).length
            : 0;
          const readyCount = rt ? avail.filter((s) => rt.status?.readySlots[s]).length : 0;
          const assigned = bracketRef.current.find(
            (m) => m.roomIndex === idx && m.status !== 'FINISHED',
          );
          return {
            roomIndex: idx,
            roomCode: rt?.host.roomCode ?? '----',
            matchId: assigned?.id ?? null,
            mode: rt?.match.mode ?? '3v3-cpu',
            phase: rt?.match.phase ?? 'READY',
            teamHome: rt?.teamNames.home ?? `ROOM ${idx} L`,
            teamAway: rt?.teamNames.away ?? `ROOM ${idx} R`,
            scoreHome: rt?.match.scoreHome ?? 0,
            scoreAway: rt?.match.scoreAway ?? 0,
            timeRemaining: rt?.match.matchTimeRemaining ?? 180,
            connectedCount,
            readyCount,
            maxSlots: avail.length,
            spectatorCount: rt?.host.getSpectatorCount() ?? 0,
          };
        });
        setRoomSummaries(summaries);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [advanceMatchWinner]);

  // Sync camera mode & follow player into 3D spectator scene
  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    sceneRef.current?.setSpectateTarget(followTarget);
  }, [followTarget]);

  useEffect(() => {
    const onFs = () => setSpecFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Generate QR images whenever a room's QR modal is opened
  useEffect(() => {
    if (qrModalRoom === null) return;
    const rt = roomsRef.current.get(qrModalRoom);
    if (!rt) return;
    const playerUrl = buildRoomJoinUrl(rt.host.roomCode, rt.match.mode);
    const specUrl = buildSpectatorUrl(rt.host.roomCode);
    void Promise.all([
      QRCode.toDataURL(playerUrl, { width: 220, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } }),
      QRCode.toDataURL(specUrl, { width: 220, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } }),
    ]).then(([player, spectator]) => setQrImages({ player, spectator }));
  }, [qrModalRoom]);

  const handleResetTournament = (nextSize: BracketSize) => {
    setBracketSize(nextSize);
    const fresh = createInitialBracket(nextSize);
    setBracket(fresh);
    for (const idx of roomIdsRef.current) {
      resetRoomMatch(idx);
    }
  };

  const handleEditTeamName = (matchId: string, side: 'home' | 'away', val: string) => {
    const cleaned = val.slice(0, 14).toUpperCase();
    setBracket((prev) =>
      prev.map((m) =>
        m.id === matchId
          ? side === 'home'
            ? { ...m, homeTeam: cleaned }
            : { ...m, awayTeam: cleaned }
          : m,
      ),
    );
  };

  const toggleSpecFullscreen = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else if (spectatorWrapRef.current?.requestFullscreen) {
      await spectatorWrapRef.current.requestFullscreen().catch(() => {});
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

  const spotSummary = roomSummaries.find((r) => r.roomIndex === spotlightRoom);
  const spotMatchState = roomsRef.current.get(spotlightRoom)?.match;

  const qfMatches = bracket.filter((m) => m.round === 'QF');
  const sfMatches = bracket.filter((m) => m.round === 'SF');
  const finalMatches = bracket.filter((m) => m.round === 'FINAL');
  const championMatch = finalMatches[0];
  const championName =
    championMatch?.winner === 'home'
      ? championMatch.homeTeam
      : championMatch?.winner === 'away'
        ? championMatch.awayTeam
        : null;

  const renderBracketCard = (m: BracketMatch) => {
    const liveRoom = roomSummaries.find((r) => r.roomIndex === m.roomIndex && r.matchId === m.id);
    const isSpot = spotlightRoom === m.roomIndex && m.status !== 'FINISHED';
    const scoreH = m.status === 'FINISHED' ? m.scoreHome : (liveRoom?.scoreHome ?? m.scoreHome);
    const scoreA = m.status === 'FINISHED' ? m.scoreAway : (liveRoom?.scoreAway ?? m.scoreAway);

    return (
      <div
        key={m.id}
        onClick={() => setSpotlightRoom(m.roomIndex)}
        className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border p-2.5 transition-all ${
          isSpot
            ? 'border-sky-400 bg-sky-500/10 shadow-lg shadow-sky-500/10'
            : m.status === 'FINISHED'
              ? 'border-emerald-500/40 bg-slate-900/70'
              : 'border-slate-700/80 bg-slate-900/90 hover:border-slate-500'
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300">
            {m.label}
          </span>
          <span
            className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
              m.status === 'FINISHED'
                ? 'bg-emerald-500/20 text-emerald-300'
                : liveRoom?.phase === 'PLAYING'
                  ? 'bg-[#F05A1A]/25 text-[#F05A1A]'
                  : 'bg-slate-800 text-slate-400'
            }`}
          >
            {m.status === 'FINISHED'
              ? 'DONE'
              : liveRoom?.phase === 'PLAYING'
                ? 'LIVE'
                : liveRoom
                  ? `${liveRoom.readyCount}/${liveRoom.connectedCount} RDY`
                  : 'WAIT'}
          </span>
        </div>

        {/* Left Team Row */}
        <div
          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 ${
            m.winner === 'home'
              ? 'border-emerald-400/60 bg-emerald-500/15'
              : 'border-slate-800 bg-slate-950/80'
          }`}
        >
          <input
            type="text"
            value={m.homeTeam}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => handleEditTeamName(m.id, 'home', e.target.value)}
            maxLength={14}
            className="min-w-0 flex-1 bg-transparent font-mono text-[11px] font-bold uppercase text-white outline-none"
          />
          <span className="font-mono text-xs font-extrabold text-sky-300">{scoreH}</span>
        </div>

        {/* Right Team Row */}
        <div
          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 ${
            m.winner === 'away'
              ? 'border-emerald-400/60 bg-emerald-500/15'
              : 'border-slate-800 bg-slate-950/80'
          }`}
        >
          <input
            type="text"
            value={m.awayTeam}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => handleEditTeamName(m.id, 'away', e.target.value)}
            maxLength={14}
            className="min-w-0 flex-1 bg-transparent font-mono text-[11px] font-bold uppercase text-white outline-none"
          />
          <span className="font-mono text-xs font-extrabold text-[#F05A1A]">{scoreA}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      {/* Tournament Settings Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" />
          <span className="font-display text-xs font-extrabold uppercase tracking-wider text-white sm:text-sm">
            Tournament &amp; Room Management
          </span>
          {championName && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-amber-300">
              <Crown className="h-3.5 w-3.5" />
              CHAMPION: {championName}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
          {/* Bracket Size */}
          <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            {([4, 8] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => handleResetTournament(sz)}
                className={`cursor-pointer rounded-md px-2 py-1 font-bold ${
                  bracketSize === sz ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {sz} Teams
              </button>
            ))}
          </div>

          {/* Match Format */}
          <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            {(
              [
                { id: '2p-1v1', label: '1v1' },
                { id: '3v3-cpu', label: '3v3' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTournamentMode(opt.id)}
                className={`cursor-pointer rounded-md px-2 py-1 font-bold ${
                  tournamentMode === opt.id
                    ? 'bg-[#F05A1A] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Win Rule */}
          <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            {(
              [
                { target: 3, label: 'FT3' },
                { target: 5, label: 'FT5' },
                { target: null, label: '3:00' },
              ] as const
            ).map((w) => (
              <button
                key={w.label}
                type="button"
                onClick={() => setTargetScoreState(w.target)}
                className={`cursor-pointer rounded-md px-2 py-1 font-bold ${
                  targetScoreState === w.target
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => handleResetTournament(bracketSize)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Bracket
          </button>
        </div>
      </div>

      {/* MAIN 3-PANEL LAYOUT (Left: Tournament Bracket · Top-Right: 3D Spectator · Bottom-Right: 6-Room Management) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-12">
        {/* LEFT PANEL (5 cols): TOURNAMENT BRACKET */}
        <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950/75 p-3.5 xl:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h2 className="font-mono text-xs font-extrabold uppercase tracking-[0.2em] text-sky-300">
              Tournament Bracket
            </h2>
            <span className="font-mono text-[10px] text-slate-400">
              Click any room to Spectate · Auto-Advances Winners
            </span>
          </div>

          <div
            className={`grid flex-1 items-center gap-3 ${
              qfMatches.length > 0 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {qfMatches.length > 0 && (
              <div className="flex flex-col gap-2.5">
                <span className="text-center font-mono text-[10px] font-bold uppercase text-slate-500">
                  Quarterfinals
                </span>
                {qfMatches.map(renderBracketCard)}
              </div>
            )}

            <div className="flex flex-col justify-around gap-4">
              <span className="text-center font-mono text-[10px] font-bold uppercase text-slate-500">
                Semifinals
              </span>
              {sfMatches.map(renderBracketCard)}
            </div>

            <div className="flex flex-col justify-center gap-3">
              <span className="text-center font-mono text-[10px] font-bold uppercase text-amber-400">
                Grand Final
              </span>
              {finalMatches.map(renderBracketCard)}
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN (7 cols): TOP SPECTATOR + BOTTOM MANAGEMENT */}
        <div className="flex min-h-0 flex-col gap-3 xl:col-span-7">
          {/* TOP-RIGHT: LIVE 3D SPECTATOR VIEWPORT */}
          <section
            ref={spectatorWrapRef}
            className="flex flex-col overflow-hidden rounded-2xl border border-sky-500/40 bg-slate-950 shadow-2xl"
          >
            {/* Spectator Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                  <Eye className="h-3 w-3" />
                  SPECTATOR · ROOM {spotlightRoom}
                </span>
                {spotSummary && (
                  <span className="font-mono text-[11px] font-bold text-slate-300">
                    CODE: <strong className="text-amber-300">{spotSummary.roomCode}</strong>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 font-mono text-[10px]">
                  <button
                    type="button"
                    onClick={() => setCameraMode('overhead')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-bold ${
                      cameraMode === 'overhead' ? 'bg-[#F05A1A] text-white' : 'text-slate-300'
                    }`}
                  >
                    <Camera className="h-3 w-3" />
                    Overhead
                  </button>
                  <button
                    type="button"
                    onClick={() => setCameraMode('chase')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-bold ${
                      cameraMode === 'chase' ? 'bg-[#F05A1A] text-white' : 'text-slate-300'
                    }`}
                  >
                    <Camera className="h-3 w-3" />
                    Chase
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setQrModalRoom(spotlightRoom)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-sky-300 hover:bg-sky-500/25"
                >
                  <QrCode className="h-3 w-3" />
                  Room QR
                </button>

                <button
                  type="button"
                  onClick={() => void toggleSpecFullscreen()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] font-bold text-slate-200 hover:bg-slate-800"
                  title="Fullscreen Spectator Projector"
                >
                  {specFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* 3D Canvas Area */}
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onDoubleClick={() => sceneRef.current?.resetChasePov()}
              className={`relative w-full overflow-hidden ${
                specFullscreen ? 'min-h-0 flex-1' : 'aspect-[16/9] max-h-[340px]'
              }`}
            >
              <div ref={spectatorCanvasRef} className="h-full w-full" />

              {/* Scoreboard Overlay */}
              {spotSummary && (
                <div className="pointer-events-none absolute inset-x-0 top-2.5 z-20 flex items-center justify-between px-3">
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-950/85 px-2.5 py-1 font-mono text-xs font-extrabold text-sky-300 backdrop-blur-sm">
                    <span>{spotSummary.teamHome}</span>
                    <span className="text-white">{spotSummary.scoreHome}</span>
                  </div>
                  <div className="rounded-lg border border-white/15 bg-slate-950/85 px-3 py-1 font-mono text-xs font-extrabold text-white backdrop-blur-sm">
                    {formatClock(spotSummary.timeRemaining)}
                  </div>
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#F05A1A]/45 bg-[#26120b]/85 px-2.5 py-1 font-mono text-xs font-extrabold text-[#F05A1A] backdrop-blur-sm">
                    <span className="text-white">{spotSummary.scoreAway}</span>
                    <span>{spotSummary.teamAway}</span>
                  </div>
                </div>
              )}

              {/* Chase POV Player Switcher (P1..P6 or All Split) */}
              {cameraMode === 'chase' && spotMatchState && (
                <div className="pointer-events-none absolute inset-x-0 bottom-2.5 z-20 flex justify-center px-2">
                  <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-xl border border-white/15 bg-slate-950/90 p-1.5 backdrop-blur-md">
                    <button
                      type="button"
                      onClick={() => setFollowTarget('all')}
                      className={`cursor-pointer rounded-lg px-2 py-1 font-mono text-[10px] font-bold ${
                        followTarget === 'all'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      All
                    </button>
                    {spotMatchState.robots.map((r) => (
                      <button
                        key={r.slot}
                        type="button"
                        onClick={() => setFollowTarget(r.slot)}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-bold ${
                          followTarget === r.slot
                            ? 'border-white bg-[#F05A1A] text-white'
                            : 'border-slate-700 bg-slate-900 text-slate-200'
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: resolveRobotHex(r.color) }}
                        />
                        <span>{r.playerName || r.slot.toUpperCase()}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* BOTTOM-RIGHT: MANAGEMENT ROOM GRID (Add / Remove Rooms dynamically!) */}
          <section className="flex flex-col gap-2.5 rounded-2xl border border-slate-800 bg-slate-950/75 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-xs font-extrabold uppercase tracking-[0.2em] text-[#F05A1A]">
                  Management · {roomIds.length} Rooms
                </h2>
                <span className="hidden font-mono text-[10px] text-slate-400 sm:inline">
                  Auto-Starts when all READY · Manager can Start anytime
                </span>
              </div>
              <button
                type="button"
                onClick={handleAddRoom}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 font-mono text-[11px] font-extrabold text-slate-950 shadow hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add New Room
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {roomIds.map((idx) => {
                const summary = roomSummaries.find((r) => r.roomIndex === idx);
                const isSpot = spotlightRoom === idx;
                const isPlaying =
                  summary?.phase === 'PLAYING' || summary?.phase === 'COUNTDOWN';

                return (
                  <div
                    key={idx}
                    className={`flex flex-col gap-2 rounded-xl border p-2.5 transition-all ${
                      isSpot
                        ? 'border-sky-400 bg-sky-500/10'
                        : 'border-slate-800 bg-slate-900/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-xs font-extrabold text-white">
                        Room {idx}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-300">
                          <Users className="h-3 w-3 text-emerald-400" />
                          {summary?.connectedCount ?? 0}/{summary?.maxSlots ?? 6}
                          {summary && summary.phase === 'READY' && summary.connectedCount > 0 && (
                            <span className="text-emerald-300">({summary.readyCount}✓)</span>
                          )}
                        </span>
                        {roomIds.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRoom(idx)}
                            title={`Remove Room ${idx}`}
                            className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-red-500/15 hover:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      onClick={() => setSpotlightRoom(idx)}
                      className="cursor-pointer"
                      title={`Spectate Room ${idx}`}
                    >
                      <MiniPitchPreview
                        getState={() => roomsRef.current.get(idx)?.match}
                        active={isSpot}
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg bg-slate-950 px-2 py-1 font-mono text-[10px]">
                      <span className="text-slate-400">
                        CODE:{' '}
                        <strong className="tracking-widest text-amber-300">
                          {summary?.roomCode ?? '----'}
                        </strong>
                      </span>
                      <span className="font-bold text-white">
                        {summary?.scoreHome ?? 0} - {summary?.scoreAway ?? 0}
                      </span>
                    </div>

                    {/* Room Manager Action Row */}
                    <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
                      <button
                        type="button"
                        onClick={() => setQrModalRoom(idx)}
                        className="inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg border border-sky-400/40 bg-sky-500/15 py-1.5 font-bold text-sky-300 hover:bg-sky-500/25"
                        title="Show Player & Spectator QR Codes"
                      >
                        <QrCode className="h-3 w-3" />
                        QR
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpotlightRoom(idx)}
                        className={`inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg border py-1.5 font-bold ${
                          isSpot
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                            : 'border-slate-700 bg-slate-950 text-slate-300 hover:text-white'
                        }`}
                        title="Spotlight in 3D Spectator"
                      >
                        <Eye className="h-3 w-3" />
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          isPlaying ? togglePauseRoom(idx) : startRoomMatch(idx)
                        }
                        className={`inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg py-1.5 font-extrabold ${
                          isPlaying
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        }`}
                        title={isPlaying ? 'Pause Room' : 'Manager Start Game'}
                      >
                        {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        {isPlaying ? 'Pause' : 'Start'}
                      </button>
                      <button
                        type="button"
                        onClick={() => resetRoomMatch(idx)}
                        className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-950 py-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                        title="Reset Room to Pre-Match Positioning"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* PER-ROOM QR MODAL (Player Controller QR + Watch-Only Spectator QR) */}
      {qrModalRoom !== null && (
        <div
          onClick={() => setQrModalRoom(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-xl rounded-3xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setQrModalRoom(null)}
              className="absolute right-4 top-4 cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>

            <h3 className="font-display text-lg font-extrabold text-white">
              Room {qrModalRoom} QR Codes ·{' '}
              <span className="font-mono text-amber-300">
                CODE {roomsRef.current.get(qrModalRoom)?.host.roomCode}
              </span>
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Players scan the <strong className="text-emerald-300">Player Join QR</strong> to pick
              their robot &amp; tap READY. Projectors or viewers scan the{' '}
              <strong className="text-sky-300">Spectator QR</strong> to watch only.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Player Controller QR */}
              <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-slate-950/80 p-4">
                <span className="font-mono text-[11px] font-extrabold uppercase text-emerald-300">
                  1. Player Controller QR
                </span>
                {qrImages.player ? (
                  <img
                    src={qrImages.player}
                    alt="Player Join QR"
                    className="h-44 w-44 rounded-xl bg-white p-2"
                  />
                ) : (
                  <div className="h-44 w-44 animate-pulse rounded-xl bg-slate-800" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    const rt = roomsRef.current.get(qrModalRoom);
                    if (!rt) return;
                    void navigator.clipboard?.writeText(
                      buildRoomJoinUrl(rt.host.roomCode, rt.match.mode),
                    );
                    setCopiedType('player');
                    window.setTimeout(() => setCopiedType(null), 1500);
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  {copiedType === 'player' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedType === 'player' ? 'Copied Player Link!' : 'Copy Player Link'}
                </button>
              </div>

              {/* Watch-Only Spectator QR */}
              <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-sky-500/40 bg-slate-950/80 p-4">
                <span className="font-mono text-[11px] font-extrabold uppercase text-sky-300">
                  2. Watch-Only Spectator QR
                </span>
                {qrImages.spectator ? (
                  <img
                    src={qrImages.spectator}
                    alt="Spectator Watch QR"
                    className="h-44 w-44 rounded-xl bg-white p-2"
                  />
                ) : (
                  <div className="h-44 w-44 animate-pulse rounded-xl bg-slate-800" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    const rt = roomsRef.current.get(qrModalRoom);
                    if (!rt) return;
                    void navigator.clipboard?.writeText(buildSpectatorUrl(rt.host.roomCode));
                    setCopiedType('spectator');
                    window.setTimeout(() => setCopiedType(null), 1500);
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/20 py-2 font-mono text-xs font-bold text-sky-200 hover:bg-sky-500/30"
                >
                  {copiedType === 'spectator' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedType === 'spectator' ? 'Copied Spectator Link!' : 'Copy Spectator Link'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
