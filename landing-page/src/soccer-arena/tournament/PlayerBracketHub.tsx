import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Crown,
  Eye,
  Gamepad2,
  Loader2,
  Lock,
  LogOut,
  Pause,
  Radio,
  RefreshCw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { createInitialMatchState } from '../physics';
import { createSoccerArenaScene, type SoccerArenaSceneController } from '../scene';
import {
  isSoundMuted,
  playChampionFanfare,
  playCountdownTick,
  playDeadlockTick,
  playEliminationStamp,
  playGoalHorn,
  playOvertimeSiren,
  playWhistleStart,
  playYourTurnAlert,
  setSoundMuted,
  triggerHaptic,
  unlockAudio,
} from '../soundFx';
import {
  nextCameraMode,
  resolveRobotHex,
  type CameraMode,
  type MatchPhase,
  type MatchState,
  type PlayerSlot,
} from '../types';
import {
  connectSpectatorClient,
  sanitizeRoomCode,
  type SpectatorBracketItem,
  type SpectatorClient,
  type SpectatorRoomDirectoryItem,
  type SpectatorStateSnapshot,
} from '../wirelessLink';

export interface PlayerBracketHubContext {
  mode: 'winner_waiting' | 'eliminated';
  sourceMatchId?: string;
  destMatchId?: string;
  destRoomCode?: string;
  destRoomLabel?: string;
  winnerSide?: 'home' | 'away';
  loserSide?: 'home' | 'away';
  winnerName?: string;
  loserName?: string;
  scoreHome?: number;
  scoreAway?: number;
  passedByeIds?: string[];
  myTeamName?: string;
  bannerMessage?: string;
  opponentAlreadyHere?: boolean;
}

export interface YourTurnNotice {
  roomLabel: string;
  homeTeam: string;
  awayTeam: string;
  myTeamName?: string;
}

export interface PlayerBracketHubProps {
  context: PlayerBracketHubContext;
  bracket: SpectatorBracketItem[];
  availableRooms: SpectatorRoomDirectoryItem[];
  ownRoomConnected: boolean;
  ownRoomLabel?: string;
  yourTurn: YourTurnNotice | null;
  onEnterOwnRoom: () => void;
  onWarmUpCar?: () => void;
  onExitToSetup?: () => void;
}

const INTERP_DELAY_MS = 45;
const MAX_EXTRAP_MS = 60;
const TELEPORT_SNAP_DIST = 1.1;
const RECONNECT_DELAYS_MS = [1000, 2000, 4000] as const;
const YOUR_TURN_AUTO_MS = 2200;

interface TimedSnapshot {
  frame: SpectatorStateSnapshot;
  receivedAt: number;
}

interface InterpBuffer {
  snapshots: TimedSnapshot[];
  needsSnap: boolean;
}

interface AudioTransitionState {
  roomCode: string;
  phase: MatchPhase;
  countdownInt: number;
  startFlashActive: boolean;
  scoreHome: number;
  scoreAway: number;
  overtime: boolean;
  deadlockCount: 1 | 2 | 3 | null;
  championFired: boolean;
}

interface WatchableRoomOption {
  roomCode: string;
  label: string;
  homeTeam: string;
  awayTeam: string;
  scoreHome: number;
  scoreAway: number;
  isLive: boolean;
  isFinished: boolean;
  statusTag: string;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function isTbdTeam(name: string | undefined): boolean {
  if (!name) return true;
  const cleaned = name.trim().toUpperCase();
  return cleaned === '' || cleaned === 'TBD';
}

function normalizeTeamName(name: string | undefined): string {
  return (name ?? '').trim().toUpperCase();
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function isLivePhase(phase: MatchPhase): boolean {
  return (
    phase === 'PLAYING' ||
    phase === 'COUNTDOWN' ||
    phase === 'GOAL_CELEBRATION' ||
    phase === 'PAUSED'
  );
}

function computeHudSignature(f: SpectatorStateSnapshot): string {
  const idleDeci = f.idleCountdown === null ? 'n' : String(Math.round(f.idleCountdown * 10));
  const roster = f.robots
    .map((r) => `${r.slot}:${r.playerName ?? ''}:${r.color}:${r.armColor}:${r.isReady ? 1 : 0}`)
    .join(',');
  return [
    f.roomCode,
    f.roomLabel ?? '',
    f.mode,
    f.phase,
    f.overtime ? 1 : 0,
    f.scoreHome,
    f.scoreAway,
    Math.ceil(f.matchTimeRemaining),
    f.targetScore ?? 'dm',
    f.waitingForOpponent ? 1 : 0,
    f.isGrandFinal ? 1 : 0,
    f.championName ?? '',
    f.lastScorer ?? '',
    f.goalBannerTimer > 0 ? 1 : 0,
    Math.ceil(f.countdownTimer),
    f.startFlashTimer > 0 ? 1 : 0,
    f.deadlockCount ?? 'n',
    idleDeci,
    f.connectedCount ?? 'n',
    f.readyCount ?? 'n',
    f.maxSlots ?? 'n',
    f.teamNames.home,
    f.teamNames.away,
    roster,
  ].join('|');
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

interface InlineSpectatorViewerProps {
  roomCode: string;
  watchableRooms: WatchableRoomOption[];
  mode: 'winner_waiting' | 'eliminated';
  ownDestCode: string;
  ownRoomLabel: string;
  ownRoomConnected: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onSelectRoom: (roomCode: string) => void;
  onClose: () => void;
  onTournamentMeta?: (meta: {
    availableRooms: SpectatorRoomDirectoryItem[];
    bracket: SpectatorBracketItem[];
  }) => void;
}

function InlineSpectatorViewer({
  roomCode,
  watchableRooms,
  mode,
  ownDestCode,
  ownRoomLabel,
  ownRoomConnected,
  muted,
  onToggleMute,
  onSelectRoom,
  onClose,
  onTournamentMeta,
}: InlineSpectatorViewerProps): JSX.Element {
  const cleanRoomCode = sanitizeRoomCode(roomCode);
  const [connState, setConnState] = useState<'connecting' | 'connected' | 'disconnected'>(
    'connecting',
  );
  const [statusMsg, setStatusMsg] = useState<string>(`Connecting to Room ${cleanRoomCode}…`);
  const [reconnectAttempt, setReconnectAttempt] = useState<number>(0);
  const [hardDisconnected, setHardDisconnected] = useState<boolean>(false);
  const [reconnectNonce, setReconnectNonce] = useState<number>(0);
  const [cameraMode, setCameraMode] = useState<CameraMode>('overhead');
  const [followTarget, setFollowTarget] = useState<PlayerSlot | 'all'>('all');
  const [frameHud, setFrameHud] = useState<SpectatorStateSnapshot | null>(null);
  const [overtimeFlash, setOvertimeFlash] = useState<boolean>(false);
  const [transferToast, setTransferToast] = useState<string | null>(null);
  const [dismissedChampion, setDismissedChampion] = useState<boolean>(false);

  const canvasHostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SoccerArenaSceneController | null>(null);
  const clientRef = useRef<SpectatorClient | null>(null);
  const matchRef = useRef<MatchState>(createInitialMatchState('3v3-cpu'));
  const interpRef = useRef<InterpBuffer>({ snapshots: [], needsSnap: true });
  const lastHudSigRef = useRef<string>('');
  const audioStateRef = useRef<AudioTransitionState | null>(null);

  const cameraModeRef = useRef<CameraMode>('overhead');
  cameraModeRef.current = cameraMode;
  const followTargetRef = useRef<PlayerSlot | 'all'>('all');
  followTargetRef.current = followTarget;
  const onSelectRoomRef = useRef(onSelectRoom);
  onSelectRoomRef.current = onSelectRoom;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onTournamentMetaRef = useRef(onTournamentMeta);
  onTournamentMetaRef.current = onTournamentMeta;

  const reconnectTimerRef = useRef<number | null>(null);
  const transferTimerRef = useRef<number | null>(null);
  const transferToastTimerRef = useRef<number | null>(null);
  const overtimeFlashTimerRef = useRef<number | null>(null);
  const championSoundTimerRef = useRef<number | null>(null);

  const povDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (transferTimerRef.current !== null) {
      window.clearTimeout(transferTimerRef.current);
      transferTimerRef.current = null;
    }
    if (overtimeFlashTimerRef.current !== null) {
      window.clearTimeout(overtimeFlashTimerRef.current);
      overtimeFlashTimerRef.current = null;
    }
    if (championSoundTimerRef.current !== null) {
      window.clearTimeout(championSoundTimerRef.current);
      championSoundTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    sceneRef.current?.setSpectateTarget(followTarget);
  }, [followTarget]);

  // Mount Three.js 3D Arena Scene + 60fps 2-snapshot interpolation loop
  useEffect(() => {
    const container = canvasHostRef.current;
    if (!container) return;

    const scene = createSoccerArenaScene(container, {
      darkMode: true,
      cameraMode: cameraModeRef.current,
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

      const buf = interpRef.current;
      const snaps = buf.snapshots;

      if (snaps.length > 0) {
        const renderTime = now - INTERP_DELAY_MS;

        while (snaps.length > 2 && snaps[1].receivedAt <= renderTime) {
          snaps.shift();
        }

        let prevSnap: TimedSnapshot;
        let nextSnap: TimedSnapshot;
        let t = 1;

        if (snaps.length === 1) {
          prevSnap = snaps[0];
          nextSnap = snaps[0];
          t = 1;
        } else if (renderTime <= snaps[0].receivedAt) {
          prevSnap = snaps[0];
          nextSnap = snaps[1];
          t = 0;
        } else if (renderTime >= snaps[snaps.length - 1].receivedAt) {
          prevSnap = snaps[snaps.length - 2];
          nextSnap = snaps[snaps.length - 1];
          const spanMs = Math.max(16, nextSnap.receivedAt - prevSnap.receivedAt);
          const phase = nextSnap.frame.phase;
          const allowExtrap =
            spanMs <= 250 && phase !== 'PAUSED' && phase !== 'GAME_OVER' && !buf.needsSnap;
          if (allowExtrap) {
            const extrapMs = Math.min(renderTime - nextSnap.receivedAt, MAX_EXTRAP_MS);
            t = Math.min(1 + extrapMs / spanMs, 2.2);
          } else {
            t = 1;
          }
        } else {
          prevSnap = snaps[0];
          nextSnap = snaps[1];
          for (let i = 0; i < snaps.length - 1; i++) {
            if (snaps[i].receivedAt <= renderTime && renderTime <= snaps[i + 1].receivedAt) {
              prevSnap = snaps[i];
              nextSnap = snaps[i + 1];
              break;
            }
          }
          const spanMs = nextSnap.receivedAt - prevSnap.receivedAt;
          t = spanMs > 0.5 ? (renderTime - prevSnap.receivedAt) / spanMs : 1;
        }

        const prevF = prevSnap.frame;
        const nextF = nextSnap.frame;
        const roomOrModeChanged =
          buf.needsSnap || prevF.roomCode !== nextF.roomCode || prevF.mode !== nextF.mode;
        const spanSec = Math.max((nextSnap.receivedAt - prevSnap.receivedAt) / 1000, 0.016);

        const s = matchRef.current;
        s.mode = nextF.mode;
        s.phase = nextF.phase;
        s.overtime = Boolean(nextF.overtime);
        s.scoreHome = nextF.scoreHome;
        s.scoreAway = nextF.scoreAway;
        s.matchTimeRemaining = nextF.matchTimeRemaining;
        s.targetScore = nextF.targetScore;
        s.lastScorer = nextF.lastScorer;
        s.goalBannerTimer = nextF.goalBannerTimer;
        s.countdownTimer = nextF.countdownTimer;
        s.startFlashTimer = nextF.startFlashTimer;
        s.deadlockCount = nextF.deadlockCount;
        s.idleCountdown = nextF.idleCountdown;

        // Ball interpolation with >1.1m teleport snap threshold
        const ballDist = Math.hypot(nextF.ball.x - prevF.ball.x, nextF.ball.z - prevF.ball.z);
        const snapBall = roomOrModeChanged || ballDist > TELEPORT_SNAP_DIST;
        if (snapBall) {
          s.ball.x = nextF.ball.x;
          s.ball.z = nextF.ball.z;
        } else {
          s.ball.x = prevF.ball.x + (nextF.ball.x - prevF.ball.x) * t;
          s.ball.z = prevF.ball.z + (nextF.ball.z - prevF.ball.z) * t;
        }
        s.ball.vx = nextF.ball.vx;
        s.ball.vz = nextF.ball.vz;
        s.ball.radius = nextF.ball.radius;

        // Robot interpolation with >1.1m teleport snap threshold
        const needsRebuild =
          s.robots.length !== nextF.robots.length ||
          nextF.robots.some((r, idx) => s.robots[idx]?.id !== r.id || s.robots[idx]?.slot !== r.slot);

        if (needsRebuild) {
          s.robots = nextF.robots.map((r) => ({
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
          for (let i = 0; i < nextF.robots.length; i++) {
            const rNext = nextF.robots[i];
            const dst = s.robots[i];
            const rPrev =
              prevF.robots[i]?.id === rNext.id
                ? prevF.robots[i]
                : prevF.robots.find((r) => r.id === rNext.id);

            dst.id = rNext.id;
            dst.slot = rNext.slot;
            dst.team = rNext.team;
            dst.color = rNext.color;
            dst.armColor = rNext.armColor;
            dst.playerName = rNext.playerName;
            dst.isReady = rNext.isReady;

            const robotDist = rPrev
              ? Math.hypot(rNext.x - rPrev.x, rNext.z - rPrev.z)
              : Infinity;
            const snapRobot = !rPrev || roomOrModeChanged || robotDist > TELEPORT_SNAP_DIST;

            if (snapRobot) {
              dst.x = rNext.x;
              dst.z = rNext.z;
              dst.heading = rNext.heading;
              dst.vx = 0;
              dst.vz = 0;
              dst.wheelAngleLeft = rNext.wheelAngleLeft;
              dst.wheelAngleRight = rNext.wheelAngleRight;
            } else {
              dst.x = rPrev.x + (rNext.x - rPrev.x) * t;
              dst.z = rPrev.z + (rNext.z - rPrev.z) * t;
              const dh = normalizeAngleDelta(rNext.heading - rPrev.heading);
              dst.heading = rPrev.heading + dh * t;
              dst.vx = (rNext.x - rPrev.x) / spanSec;
              dst.vz = (rNext.z - rPrev.z) / spanSec;

              const dWL = rNext.wheelAngleLeft - rPrev.wheelAngleLeft;
              const dWR = rNext.wheelAngleRight - rPrev.wheelAngleRight;
              dst.wheelAngleLeft =
                Math.abs(dWL) > 10 ? rNext.wheelAngleLeft : rPrev.wheelAngleLeft + dWL * t;
              dst.wheelAngleRight =
                Math.abs(dWR) > 10 ? rNext.wheelAngleRight : rPrev.wheelAngleRight + dWR * t;
            }
          }
        }

        if (roomOrModeChanged) {
          scene.setSpectateTarget(followTargetRef.current);
        }
        buf.needsSnap = false;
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

  const handleAudioAndEvents = useCallback((frame: SpectatorStateSnapshot) => {
    const curCountdown =
      frame.phase === 'COUNTDOWN'
        ? Math.min(3, Math.max(1, Math.ceil(frame.countdownTimer)))
        : 0;
    const curStartFlash = frame.phase === 'PLAYING' && frame.startFlashTimer > 0;
    const curOvertime = Boolean(frame.overtime);
    const isChampionNow =
      frame.phase === 'GAME_OVER' && Boolean(frame.isGrandFinal && frame.championName);

    const prev = audioStateRef.current;
    if (!prev || prev.roomCode !== frame.roomCode) {
      audioStateRef.current = {
        roomCode: frame.roomCode,
        phase: frame.phase,
        countdownInt: curCountdown,
        startFlashActive: curStartFlash,
        scoreHome: frame.scoreHome,
        scoreAway: frame.scoreAway,
        overtime: curOvertime,
        deadlockCount: frame.deadlockCount,
        championFired: isChampionNow,
      };
      return;
    }

    if (curCountdown >= 1 && curCountdown <= 3 && curCountdown !== prev.countdownInt) {
      playCountdownTick(curCountdown as 3 | 2 | 1);
    }

    if (
      (prev.phase === 'COUNTDOWN' && frame.phase === 'PLAYING') ||
      (!prev.startFlashActive && curStartFlash)
    ) {
      playWhistleStart();
    }

    const homeScored = frame.scoreHome > prev.scoreHome;
    const awayScored = frame.scoreAway > prev.scoreAway;
    const justScored = homeScored || awayScored;
    const championJustTriggered = isChampionNow && !prev.championFired;

    if (justScored) {
      playGoalHorn(homeScored ? 'home' : 'away');
    }

    if (!prev.overtime && curOvertime && frame.phase === 'PLAYING') {
      playOvertimeSiren();
      setOvertimeFlash(true);
      if (overtimeFlashTimerRef.current !== null) {
        window.clearTimeout(overtimeFlashTimerRef.current);
      }
      overtimeFlashTimerRef.current = window.setTimeout(() => {
        setOvertimeFlash(false);
        overtimeFlashTimerRef.current = null;
      }, 3000);
    }

    if (
      frame.phase === 'PLAYING' &&
      frame.deadlockCount !== null &&
      frame.deadlockCount !== prev.deadlockCount
    ) {
      playDeadlockTick(frame.deadlockCount);
    }

    if (championJustTriggered) {
      if (championSoundTimerRef.current !== null) {
        window.clearTimeout(championSoundTimerRef.current);
        championSoundTimerRef.current = null;
      }
      if (justScored) {
        championSoundTimerRef.current = window.setTimeout(() => {
          playChampionFanfare();
          championSoundTimerRef.current = null;
        }, 450);
      } else {
        playChampionFanfare();
      }
    }

    audioStateRef.current = {
      roomCode: frame.roomCode,
      phase: frame.phase,
      countdownInt: curCountdown,
      startFlashActive: curStartFlash,
      scoreHome: frame.scoreHome,
      scoreAway: frame.scoreAway,
      overtime: curOvertime,
      deadlockCount: frame.deadlockCount,
      championFired: frame.phase === 'GAME_OVER' ? prev.championFired || isChampionNow : false,
    };
  }, []);

  // Connect & cleanly disconnect Spectator WebRTC client on room switch / unmount
  useEffect(() => {
    let active = true;
    let attempt = 0;

    clearTimers();
    setFrameHud(null);
    setConnState('connecting');
    setStatusMsg(`Connecting to Room ${cleanRoomCode}…`);
    setReconnectAttempt(0);
    setHardDisconnected(false);
    setDismissedChampion(false);
    setOvertimeFlash(false);
    setFollowTarget('all');
    sceneRef.current?.setSpectateTarget('all');
    lastHudSigRef.current = '';
    interpRef.current = { snapshots: [], needsSnap: true };
    audioStateRef.current = null;

    const connectAttempt = () => {
      if (!active) return;
      clientRef.current?.disconnect();
      let handledDisconnect = false;

      const client = connectSpectatorClient({
        roomCode: cleanRoomCode,
        onFrame: (frame) => {
          if (!active) return;
          const now = performance.now();
          const snaps = interpRef.current.snapshots;
          const prevLast = snaps[snaps.length - 1];
          if (!prevLast || prevLast.frame.roomCode !== frame.roomCode) {
            interpRef.current = {
              snapshots: [{ frame, receivedAt: now }],
              needsSnap: true,
            };
          } else {
            const receivedAt = now > prevLast.receivedAt ? now : prevLast.receivedAt + 1;
            snaps.push({ frame, receivedAt });
            if (snaps.length > 8) {
              snaps.splice(0, snaps.length - 8);
            }
          }

          handleAudioAndEvents(frame);

          const sig = computeHudSignature(frame);
          if (sig !== lastHudSigRef.current) {
            lastHudSigRef.current = sig;
            if (frame.phase !== 'GAME_OVER') {
              setDismissedChampion(false);
            }
            setFrameHud(frame);
          }
        },
        onTournamentMeta: (meta) => {
          if (!active) return;
          onTournamentMetaRef.current?.(meta);
        },
        onTransfer: (pkt) => {
          if (!active) return;
          const nextCode = sanitizeRoomCode(pkt.targetRoomCode);
          if (ownDestCode && nextCode === ownDestCode) {
            // Winner from this room just advanced into OUR waiting room — return to bracket while turn alert fires!
            setTransferToast(`Match finished — Winner advancing to ${pkt.roomLabel}!`);
            if (transferTimerRef.current !== null) {
              window.clearTimeout(transferTimerRef.current);
            }
            transferTimerRef.current = window.setTimeout(() => {
              transferTimerRef.current = null;
              if (active) onCloseRef.current();
            }, 300);
            return;
          }

          const note = `Winners advanced → Following to ${pkt.roomLabel}…`;
          setTransferToast(note);
          if (transferTimerRef.current !== null) {
            window.clearTimeout(transferTimerRef.current);
          }
          transferTimerRef.current = window.setTimeout(() => {
            transferTimerRef.current = null;
            if (active && nextCode.length >= 4) {
              onSelectRoomRef.current(nextCode);
            }
          }, 220);
          if (transferToastTimerRef.current !== null) {
            window.clearTimeout(transferToastTimerRef.current);
          }
          transferToastTimerRef.current = window.setTimeout(() => {
            setTransferToast((cur) => (cur === note ? null : cur));
            transferToastTimerRef.current = null;
          }, 3600);
        },
        onStateChange: (state, msg) => {
          if (!active) return;
          setConnState(state);
          if (msg) setStatusMsg(msg);

          if (state === 'connected') {
            attempt = 0;
            setReconnectAttempt(0);
            setHardDisconnected(false);
            return;
          }

          if (state === 'disconnected' && !handledDisconnect) {
            handledDisconnect = true;
            client.disconnect();
            if (attempt < RECONNECT_DELAYS_MS.length) {
              const delay = RECONNECT_DELAYS_MS[attempt];
              attempt += 1;
              setReconnectAttempt(attempt);
              reconnectTimerRef.current = window.setTimeout(() => {
                reconnectTimerRef.current = null;
                connectAttempt();
              }, delay);
            } else {
              setReconnectAttempt(0);
              setHardDisconnected(true);
              setStatusMsg(msg || `Lost connection to Room ${cleanRoomCode}.`);
            }
          }
        },
      });

      clientRef.current = client;
    };

    connectAttempt();

    return () => {
      active = false;
      clearTimers();
      if (transferToastTimerRef.current !== null) {
        window.clearTimeout(transferToastTimerRef.current);
        transferToastTimerRef.current = null;
      }
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, [cleanRoomCode, clearTimers, handleAudioAndEvents, ownDestCode, reconnectNonce]);

  // Room stepping among watchable rooms (never steps into player's own waiting room)
  const stepRooms = useMemo(() => {
    const hasCurrent = watchableRooms.some((r) => r.roomCode === cleanRoomCode);
    if (hasCurrent) return watchableRooms;
    return [
      {
        roomCode: cleanRoomCode,
        label: frameHud?.roomLabel || `Room ${cleanRoomCode}`,
        homeTeam: frameHud?.teamNames.home || 'HOME',
        awayTeam: frameHud?.teamNames.away || 'AWAY',
        scoreHome: frameHud?.scoreHome ?? 0,
        scoreAway: frameHud?.scoreAway ?? 0,
        isLive: true,
        isFinished: false,
        statusTag: 'LIVE',
      },
      ...watchableRooms,
    ];
  }, [cleanRoomCode, frameHud, watchableRooms]);

  const currentIdx = stepRooms.findIndex((r) => r.roomCode === cleanRoomCode);

  const handleStepRoom = useCallback(
    (delta: -1 | 1) => {
      if (stepRooms.length <= 1) return;
      const base = currentIdx >= 0 ? currentIdx : 0;
      const nextIdx = (base + delta + stepRooms.length) % stepRooms.length;
      const target = stepRooms[nextIdx];
      if (target && target.roomCode !== cleanRoomCode) {
        onSelectRoom(target.roomCode);
      }
    },
    [cleanRoomCode, currentIdx, onSelectRoom, stepRooms],
  );

  // Keyboard shortcuts while inline spectator is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepRoom(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepRoom(1);
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        setCameraMode((m) => nextCameraMode(m));
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        onToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStepRoom, onClose, onToggleMute]);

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

  const currentMeta = stepRooms.find((r) => r.roomCode === cleanRoomCode);
  const displayRoomLabel = frameHud?.roomLabel || currentMeta?.label || `Room ${cleanRoomCode}`;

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

  const isOvertimePlaying = Boolean(frameHud?.overtime && frameHud.phase === 'PLAYING');
  const isFinalTen = Boolean(
    frameHud &&
      frameHud.phase === 'PLAYING' &&
      !frameHud.overtime &&
      frameHud.matchTimeRemaining > 0 &&
      frameHud.matchTimeRemaining <= 10,
  );
  const isGrandFinalChampion = Boolean(
    frameHud && frameHud.phase === 'GAME_OVER' && frameHud.isGrandFinal && frameHud.championName,
  );
  const homeIsBlue =
    frameHud?.mode === '5v5-cpu' || frameHud?.mode === '3v3-cpu' || frameHud?.mode === '2v2-cpu';

  const warmupReadyCount =
    frameHud?.readyCount !== undefined
      ? frameHud.readyCount
      : (frameHud?.robots.filter((r) => r.isReady).length ?? 0);
  const warmupTotalCount =
    frameHud?.connectedCount !== undefined && frameHud.connectedCount > 0
      ? frameHud.connectedCount
      : (frameHud?.maxSlots ?? frameHud?.robots.length ?? 0);

  return (
    <div className="fixed inset-0 z-50 flex h-[100dvh] w-[100dvw] flex-col bg-[#060d19] text-slate-100">
      {/* Compact Inline Spectator Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 bg-slate-950/95 px-2.5 py-1.5 backdrop-blur-md sm:px-4 sm:py-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/55 bg-amber-500/15 px-2.5 py-1.5 font-mono text-[11px] font-extrabold text-amber-200 transition-colors hover:border-amber-300 hover:bg-amber-500/25 hover:text-white"
            title="Return to Bracket (Esc)"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Bracket</span>
          </button>

          {/* Room Prev / Next Switcher */}
          <div className="flex items-center gap-0.5 rounded-xl border border-slate-700/90 bg-slate-900 p-0.5 font-mono text-[11px]">
            <button
              type="button"
              disabled={stepRooms.length <= 1}
              onClick={() => handleStepRoom(-1)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
              title="Previous Room (←)"
              aria-label="Previous Room"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="max-w-[130px] truncate px-1.5 font-bold text-white sm:max-w-none">
              {displayRoomLabel}
            </span>
            <button
              type="button"
              disabled={stepRooms.length <= 1}
              onClick={() => handleStepRoom(1)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
              title="Next Room (→)"
              aria-label="Next Room"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <span className="hidden items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] font-bold text-slate-300 md:inline-flex">
            {connState === 'connected' ? (
              <Wifi className="h-3 w-3 text-emerald-400" />
            ) : reconnectAttempt > 0 || connState === 'connecting' ? (
              <Loader2 className="h-3 w-3 animate-spin text-amber-300" />
            ) : (
              <WifiOff className="h-3 w-3 text-red-400" />
            )}
            {connState === 'connected'
              ? `LIVE · ${cleanRoomCode}`
              : reconnectAttempt > 0
                ? `RETRY ${reconnectAttempt}/3`
                : connState.toUpperCase()}
          </span>
        </div>

        {/* Camera Mode & Audio Controls */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-xl border border-slate-700 bg-slate-900 p-0.5 font-mono text-[10px] sm:text-[11px]">
            <button
              type="button"
              onClick={() => setCameraMode('overhead')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-bold transition-colors sm:px-2.5 ${
                cameraMode === 'overhead'
                  ? 'bg-[#F05A1A] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="Overhead Camera (C)"
            >
              <Camera className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>Overhead</span>
            </button>
            <button
              type="button"
              onClick={() => setCameraMode('top')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-bold transition-colors sm:px-2.5 ${
                cameraMode === 'top'
                  ? 'bg-[#F05A1A] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="Top View Camera (C)"
            >
              <Camera className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>Top View</span>
            </button>
            <button
              type="button"
              onClick={() => setCameraMode('chase')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-bold transition-colors sm:px-2.5 ${
                cameraMode === 'chase'
                  ? 'bg-[#F05A1A] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="Chase POV Camera (C)"
            >
              <Camera className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>Chase POV</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            className={`inline-flex cursor-pointer items-center justify-center rounded-xl border px-2 py-1.5 font-mono text-[11px] font-bold transition-colors ${
              muted
                ? 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                : 'border-sky-500/45 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
            }`}
            title={muted ? 'Unmute Sound (M)' : 'Mute Sound (M)'}
            aria-label={muted ? 'Unmute Sound' : 'Mute Sound'}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Live 3D Spectator Canvas & Overlays */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => sceneRef.current?.resetChasePov()}
        className="relative min-h-0 flex-1 overflow-hidden"
      >
        <div ref={canvasHostRef} className="h-full w-full" />

        {/* Initial Connecting / Reconnect Pill */}
        {!frameHud && !hardDisconnected && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
            <div className="flex items-center gap-2.5 rounded-2xl border border-sky-400/45 bg-slate-950/90 px-5 py-3 font-mono text-xs font-bold text-sky-200 shadow-2xl">
              <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
              <span>{statusMsg}</span>
            </div>
          </div>
        )}

        {/* Reconnecting Banner */}
        {frameHud && reconnectAttempt > 0 && !hardDisconnected && (
          <div className="pointer-events-none absolute inset-x-0 top-16 z-30 flex justify-center px-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/60 bg-slate-950/90 px-3.5 py-1.5 font-mono text-[11px] font-extrabold text-amber-200 shadow-xl backdrop-blur-md">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
              <span>
                Reconnecting to {cleanRoomCode}… ({reconnectAttempt}/3)
              </span>
            </div>
          </div>
        )}

        {/* Hard Disconnect Recovery Modal */}
        {hardDisconnected && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
            <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl border border-slate-700 bg-slate-900 p-5 text-center shadow-2xl">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
                <WifiOff className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-extrabold text-white">
                Spectator Stream Interrupted
              </h3>
              <p className="font-mono text-xs text-slate-400">{statusMsg}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReconnectNonce((n) => n + 1)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry Stream
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Bracket
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Side Floating Room Switch Arrows on wider screens */}
        {stepRooms.length > 1 && !hardDisconnected && (
          <>
            <button
              type="button"
              onClick={() => handleStepRoom(-1)}
              aria-label="Previous Room"
              title="Previous Room (←)"
              className="absolute left-2.5 top-1/2 z-20 hidden h-11 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-2xl border border-white/15 bg-slate-950/75 text-white shadow-xl backdrop-blur-md transition-all hover:scale-105 hover:border-sky-400 hover:bg-slate-900 sm:flex"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => handleStepRoom(1)}
              aria-label="Next Room"
              title="Next Room (→)"
              className="absolute right-2.5 top-1/2 z-20 hidden h-11 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-2xl border border-white/15 bg-slate-950/75 text-white shadow-xl backdrop-blur-md transition-all hover:scale-105 hover:border-sky-400 hover:bg-slate-900 sm:flex"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}

        {/* Broadcast Scoreboard */}
        {frameHud && (
          <div className="pointer-events-none absolute inset-x-0 top-2.5 z-20 flex items-start justify-between gap-2 px-3 sm:px-6">
            <div
              className={`inline-flex max-w-[34%] items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono text-xs font-extrabold shadow-lg backdrop-blur-md sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-base ${
                homeIsBlue
                  ? 'border-sky-400/40 bg-sky-950/85 text-sky-300'
                  : 'border-[#F05A1A]/45 bg-[#26120b]/85 text-[#F05A1A]'
              }`}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${homeIsBlue ? 'bg-sky-400' : 'bg-[#F05A1A]'}`}
              />
              <span className="truncate uppercase">{frameHud.teamNames.home || 'LEFT'}</span>
              <span className="shrink-0 text-white">{frameHud.scoreHome}</span>
            </div>

            <div className="flex flex-col items-center gap-0.5">
              <div className="flex items-center gap-1.5">
                <div
                  className={`rounded-xl border px-3 py-1 font-mono text-sm font-extrabold tracking-widest shadow-lg backdrop-blur-md transition-colors sm:px-4 sm:py-1.5 sm:text-lg ${
                    isOvertimePlaying
                      ? 'animate-pulse border-amber-400 bg-amber-950/90 text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.45)]'
                      : isFinalTen
                        ? 'animate-pulse border-red-500/85 bg-red-950/90 text-red-200 shadow-[0_0_24px_rgba(239,68,68,0.55)]'
                        : 'border-white/15 bg-slate-950/90 text-white'
                  }`}
                >
                  {isOvertimePlaying ? 'OT' : formatClock(frameHud.matchTimeRemaining)}
                </div>

                {isOvertimePlaying && (
                  <span className="hidden animate-pulse items-center gap-1 rounded-full border border-amber-400/80 bg-amber-500/25 px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-200 shadow-lg backdrop-blur-md sm:inline-flex">
                    <Zap className="h-3 w-3 text-amber-300" />
                    OT · GOLDEN GOAL
                  </span>
                )}
              </div>

              <span className="rounded-full border border-white/10 bg-slate-950/80 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-300">
                {isOvertimePlaying
                  ? 'OT · Golden Goal'
                  : frameHud.targetScore !== null
                    ? `First to ${frameHud.targetScore}`
                    : 'Deathmatch · 3:00'}
              </span>
            </div>

            <div
              className={`inline-flex max-w-[34%] items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono text-xs font-extrabold shadow-lg backdrop-blur-md sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-base ${
                homeIsBlue
                  ? 'border-[#F05A1A]/45 bg-[#26120b]/85 text-[#F05A1A]'
                  : 'border-sky-400/40 bg-sky-950/85 text-sky-300'
              }`}
            >
              <span className="shrink-0 text-white">{frameHud.scoreAway}</span>
              <span className="truncate uppercase">{frameHud.teamNames.away || 'RIGHT'}</span>
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${homeIsBlue ? 'bg-[#F05A1A]' : 'bg-sky-400'}`}
              />
            </div>
          </div>
        )}

        {/* Pre-Match Warmup Readiness Status Pill */}
        {frameHud &&
          frameHud.phase === 'READY' &&
          !frameHud.waitingForOpponent &&
          reconnectAttempt === 0 && (
            <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4 sm:top-20">
              <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/45 bg-slate-950/85 px-3.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-200 shadow-xl backdrop-blur-md sm:text-[11px]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    warmupTotalCount > 0 && warmupReadyCount >= warmupTotalCount
                      ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                      : 'animate-pulse bg-sky-400'
                  }`}
                />
                <span>
                  PRE-MATCH WARMUP · {warmupReadyCount}/{warmupTotalCount} READY
                </span>
              </div>
            </div>
          )}

        {/* WAITING FOR NEXT OPPONENTS Banner */}
        {frameHud && frameHud.waitingForOpponent && frameHud.phase === 'READY' && (
          <div className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-4 sm:top-24">
            <div className="rounded-2xl border-2 border-amber-400/80 bg-slate-950/90 px-5 py-3 text-center shadow-2xl backdrop-blur-md sm:rounded-3xl sm:px-7 sm:py-4">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-sky-300 sm:text-xs">
                {frameHud.roomLabel || 'WAITING ROOM'}
              </p>
              <h2 className="mt-0.5 font-display text-lg font-extrabold uppercase tracking-wide text-amber-300 sm:text-3xl">
                Waiting for Next Opponents
              </h2>
              <p className="mt-1 font-mono text-[11px] text-slate-200 sm:text-xs">
                {!isTbdTeam(frameHud.teamNames.home)
                  ? frameHud.teamNames.home
                  : !isTbdTeam(frameHud.teamNames.away)
                    ? frameHud.teamNames.away
                    : 'Advancing Team'}{' '}
                is warming up on the pitch
              </p>
            </div>
          </div>
        )}

        {/* Overtime Flash Banner */}
        {overtimeFlash && isOvertimePlaying && (
          <div className="pointer-events-none absolute inset-x-0 top-20 z-30 flex justify-center px-4">
            <div className="flex flex-col items-center gap-0.5 rounded-2xl border-2 border-amber-400 bg-gradient-to-r from-amber-600/95 via-orange-500/95 to-amber-600/95 px-6 py-2.5 text-center text-slate-950 shadow-[0_0_40px_rgba(245,158,11,0.6)]">
              <div className="flex items-center gap-1.5 font-display text-lg font-black uppercase tracking-wider sm:text-2xl">
                <Zap className="h-5 w-5" />
                OVERTIME · GOLDEN GOAL!
              </div>
              <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-950">
                Sudden Death — Next Goal Wins
              </span>
            </div>
          </div>
        )}

        {/* Match Paused Overlay */}
        {frameHud && frameHud.phase === 'PAUSED' && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]">
            <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-amber-400/70 bg-slate-950/92 px-7 py-5 text-center shadow-2xl">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
                <Pause className="h-5 w-5" />
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-wider text-amber-300 sm:text-3xl">
                PAUSED
              </h2>
              <p className="font-mono text-xs text-slate-300">
                Standing by for organizer to resume play
              </p>
            </div>
          </div>
        )}

        {/* Countdown Overlay (3 - 2 - 1 - START!) */}
        {countdownLabel && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div
              className={`rounded-2xl border px-7 py-3.5 font-display font-extrabold text-white shadow-2xl ${
                countdownLabel === 'START!'
                  ? 'border-emerald-400/70 bg-emerald-500/90 text-3xl sm:text-5xl'
                  : 'border-[#F05A1A]/70 bg-slate-950/90 text-4xl sm:text-6xl'
              }`}
            >
              {countdownLabel}
            </div>
          </div>
        )}

        {/* GOAL! Banner */}
        {frameHud &&
          frameHud.goalBannerTimer > 0 &&
          frameHud.lastScorer &&
          frameHud.phase === 'PLAYING' && (
            <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4 sm:top-20">
              <div
                className={`rounded-2xl border border-white/25 px-5 py-2 font-display text-lg font-extrabold text-white shadow-2xl sm:text-xl ${
                  (frameHud.lastScorer === 'home') === homeIsBlue
                    ? 'bg-sky-500/90'
                    : 'bg-[#F05A1A]/90'
                }`}
              >
                GOAL! ·{' '}
                {frameHud.lastScorer === 'home'
                  ? frameHud.teamNames.home || 'LEFT TEAM'
                  : frameHud.teamNames.away || 'RIGHT TEAM'}{' '}
                SCORES!
              </div>
            </div>
          )}

        {/* BALL LOCKED [1/2/3] */}
        {frameHud && frameHud.phase === 'PLAYING' && frameHud.deadlockCount !== null && (
          <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4 sm:top-20">
            <div className="flex items-center gap-2 rounded-full border border-[#F05A1A]/70 bg-slate-950/90 px-3.5 py-1 font-mono text-xs font-bold tracking-wider text-white shadow-xl backdrop-blur-md">
              <span className="text-amber-300">BALL LOCKED</span>
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#F05A1A] font-display text-xs font-extrabold text-white">
                {frameHud.deadlockCount}
              </span>
            </div>
          </div>
        )}

        {/* IDLE RESET */}
        {frameHud &&
          frameHud.phase === 'PLAYING' &&
          frameHud.deadlockCount === null &&
          frameHud.idleCountdown !== null && (
            <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4 sm:top-20">
              <div className="rounded-full border border-amber-400/60 bg-slate-950/90 px-3.5 py-1 font-mono text-xs font-bold text-amber-300 shadow-lg backdrop-blur-md">
                IDLE RESET — {frameHud.idleCountdown.toFixed(1)}s
              </div>
            </div>
          )}

        {/* Grand Final Champion Overlay */}
        {isGrandFinalChampion && !dismissedChampion && frameHud && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
            <div className="relative flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border-2 border-amber-400/85 bg-gradient-to-b from-amber-950/90 via-slate-950/95 to-slate-950/95 px-6 py-5 text-center shadow-[0_0_70px_rgba(245,158,11,0.4)]">
              <button
                type="button"
                onClick={() => setDismissedChampion(true)}
                className="absolute right-3 top-3 cursor-pointer rounded-lg border border-amber-400/30 bg-slate-900/80 p-1 text-slate-300 hover:border-amber-400 hover:text-white"
                aria-label="Hide Champion Banner"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-amber-300/80 bg-amber-400/20">
                <Crown className="h-8 w-8 text-amber-300" />
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/70 bg-amber-400/20 px-3 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.22em] text-amber-200">
                <Trophy className="h-3 w-3 text-amber-300" />
                TOURNAMENT CHAMPION
              </span>
              <h2 className="font-display text-2xl font-black uppercase text-white sm:text-4xl">
                {frameHud.championName}
              </h2>
              <div className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-slate-900/90 px-4 py-1.5 font-mono text-sm font-extrabold text-slate-200">
                <span className="uppercase">{frameHud.teamNames.home}</span>
                <span className="text-lg text-amber-300">
                  {frameHud.scoreHome} — {frameHud.scoreAway}
                </span>
                <span className="uppercase">{frameHud.teamNames.away}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2 font-mono text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300"
              >
                <Trophy className="h-3.5 w-3.5" />
                Back to Bracket
              </button>
            </div>
          </div>
        )}

        {/* Standard Match Complete Overlay */}
        {frameHud && frameHud.phase === 'GAME_OVER' && !isGrandFinalChampion && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/55 p-4">
            <div className="pointer-events-auto flex flex-col items-center gap-2 rounded-3xl border-2 border-emerald-400/60 bg-slate-950/95 px-7 py-5 text-center shadow-2xl">
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
                MATCH COMPLETE
              </p>
              <h2 className="font-display text-2xl font-extrabold text-emerald-300 sm:text-3xl">
                {frameHud.scoreHome > frameHud.scoreAway
                  ? `${frameHud.teamNames.home || 'LEFT'} WINS!`
                  : frameHud.scoreAway > frameHud.scoreHome
                    ? `${frameHud.teamNames.away || 'RIGHT'} WINS!`
                    : 'DRAW MATCH!'}
              </h2>
              <p className="font-mono text-lg font-extrabold text-white">
                {frameHud.scoreHome} — {frameHud.scoreAway}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/55 bg-amber-500/20 px-4 py-1.5 font-mono text-xs font-extrabold text-amber-200 hover:bg-amber-500/30"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Bracket
              </button>
            </div>
          </div>
        )}

        {/* Auto-Follow Spectator Toast */}
        {transferToast && (
          <div className="pointer-events-none absolute inset-x-0 bottom-20 z-30 flex justify-center px-4">
            <div className="rounded-full border border-emerald-400/60 bg-emerald-500/20 px-4 py-1.5 font-mono text-xs font-extrabold text-emerald-200 shadow-xl backdrop-blur-md">
              {transferToast}
            </div>
          </div>
        )}

        {/* Floating Bottom Controls Stack (Waiting-Room Pill + Chase POV Slot Pills) */}
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex flex-col items-center gap-2 px-3">
          {mode === 'winner_waiting' && (
            <div
              className={`inline-flex max-w-full items-center gap-2 rounded-full border px-3.5 py-1.5 font-mono text-[10px] font-extrabold shadow-2xl backdrop-blur-md sm:text-xs ${
                ownRoomConnected
                  ? 'border-emerald-400/65 bg-slate-950/90 text-emerald-200 shadow-[0_0_24px_rgba(16,185,129,0.28)]'
                  : 'border-amber-400/65 bg-slate-950/90 text-amber-200 shadow-[0_0_24px_rgba(245,158,11,0.28)]'
              }`}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  ownRoomConnected
                    ? 'animate-pulse bg-emerald-400 shadow-[0_0_8px_#34d399]'
                    : 'animate-ping bg-amber-400'
                }`}
              />
              <span className="truncate">
                YOUR ROOM: <strong className="text-white">{ownRoomLabel}</strong> · Waiting for
                opponent — Auto-switches when it&apos;s your turn!
              </span>
            </div>
          )}

          {cameraMode === 'chase' && frameHud && (
            <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/15 bg-slate-950/90 p-1.5 shadow-2xl backdrop-blur-md">
              <span className="px-1 font-mono text-[10px] font-bold uppercase text-slate-400">
                POV:
              </span>
              <button
                type="button"
                onClick={() => setFollowTarget('all')}
                className={`cursor-pointer rounded-xl px-2 py-1 font-mono text-[10px] font-bold transition-colors sm:text-[11px] ${
                  followTarget === 'all'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                All
              </button>
              {frameHud.robots.map((r) => {
                const active = followTarget === r.slot;
                return (
                  <button
                    key={r.slot}
                    type="button"
                    onClick={() => setFollowTarget(r.slot)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2 py-1 font-mono text-[10px] font-bold transition-colors sm:text-[11px] ${
                      active
                        ? 'border-white bg-[#F05A1A] text-white shadow'
                        : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: resolveRobotHex(r.color) }}
                    />
                    <span>{r.playerName ? r.playerName : r.slot.toUpperCase()}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PlayerBracketHub(props: PlayerBracketHubProps): JSX.Element {
  const {
    context,
    bracket: propBracket,
    availableRooms: propRooms,
    ownRoomConnected,
    ownRoomLabel,
    yourTurn,
    onEnterOwnRoom,
    onWarmUpCar,
    onExitToSetup,
  } = props;

  // Keep live bracket/rooms synced from parent props AND allow inline spectator updates (especially helpful for eliminated viewers)
  const [liveBracket, setLiveBracket] = useState<SpectatorBracketItem[]>(propBracket);
  const [liveRooms, setLiveRooms] = useState<SpectatorRoomDirectoryItem[]>(propRooms);

  useEffect(() => {
    setLiveBracket(propBracket);
  }, [propBracket]);

  useEffect(() => {
    setLiveRooms(propRooms);
  }, [propRooms]);

  const [revealStage, setRevealStage] = useState<0 | 1 | 2>(0);
  const [watchingRoomCode, setWatchingRoomCode] = useState<string | null>(null);
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  const [turnCountdownSec, setTurnCountdownSec] = useState<number>(2);

  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const stampedKeyRef = useRef<string>('');
  const prevYourTurnKeyRef = useRef<string>('');
  const enteredTurnRef = useRef<boolean>(false);
  const onEnterOwnRoomRef = useRef(onEnterOwnRoom);
  onEnterOwnRoomRef.current = onEnterOwnRoom;

  const setCardRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) {
      cardRefs.current.set(id, el);
    } else {
      cardRefs.current.delete(id);
    }
  }, []);

  // Unlock Web Audio cleanly on first user interaction
  useEffect(() => {
    const onFirstGesture = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture);
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  // Staged Reveal Animation:
  // t=0ms: focus sourceMatchId
  // t=450ms: Slam RED ✕ stamp onto losing team + playEliminationStamp() + triggerHaptic('elim_stamp') ONCE
  // t=1150ms (winner_waiting): Highlight advancing winner into destMatchId + BYE pass nodes
  const revealKey = `${context.mode}|${context.sourceMatchId ?? ''}|${context.destMatchId ?? ''}`;

  useEffect(() => {
    setRevealStage(0);

    // Gently center sourceMatchId on mount
    if (context.sourceMatchId) {
      const el = cardRefs.current.get(context.sourceMatchId);
      el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }

    const stampTimer = window.setTimeout(() => {
      setRevealStage(1);
      if (stampedKeyRef.current !== revealKey) {
        stampedKeyRef.current = revealKey;
        playEliminationStamp();
        triggerHaptic('elim_stamp');
      }
    }, 450);

    let advanceTimer: number | null = null;
    if (context.mode === 'winner_waiting') {
      advanceTimer = window.setTimeout(() => {
        setRevealStage(2);
        if (context.destMatchId) {
          const destEl = cardRefs.current.get(context.destMatchId);
          destEl?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
      }, 1150);
    }

    return () => {
      window.clearTimeout(stampTimer);
      if (advanceTimer !== null) {
        window.clearTimeout(advanceTimer);
      }
    };
  }, [context.destMatchId, context.mode, context.sourceMatchId, revealKey]);

  const fireEnterOwnRoomOnce = useCallback(() => {
    if (enteredTurnRef.current) return;
    enteredTurnRef.current = true;
    onEnterOwnRoomRef.current();
  }, []);

  const yourTurnKey = yourTurn
    ? `${yourTurn.roomLabel}|${yourTurn.homeTeam}|${yourTurn.awayTeam}`
    : '';

  // "IT'S YOUR TURN!" transition handling:
  // - Immediately close any open inline 3D spectator
  // - Fire playYourTurnAlert() + triggerHaptic('your_turn') ONCE
  // - Auto-transition countdown (2... 1...) -> onEnterOwnRoom() after ~2.2s (guarded once)
  useEffect(() => {
    const prevKey = prevYourTurnKeyRef.current;
    prevYourTurnKeyRef.current = yourTurnKey;

    if (!yourTurnKey) {
      enteredTurnRef.current = false;
      setTurnCountdownSec(2);
      return;
    }

    // Immediately close any open inline spectator
    setWatchingRoomCode(null);

    // Trigger alert once on empty -> active transition (or new turn room)
    if (prevKey !== yourTurnKey) {
      enteredTurnRef.current = false;
      setTurnCountdownSec(2);
      playYourTurnAlert();
      triggerHaptic('your_turn');
    }

    const tickToOne = window.setTimeout(() => {
      setTurnCountdownSec(1);
    }, 1100);

    const autoEnter = window.setTimeout(() => {
      fireEnterOwnRoomOnce();
    }, YOUR_TURN_AUTO_MS);

    return () => {
      window.clearTimeout(tickToOne);
      window.clearTimeout(autoEnter);
    };
  }, [fireEnterOwnRoomOnce, yourTurnKey]);

  const toggleMute = useCallback(() => {
    unlockAudio();
    setMuted((prev) => {
      const next = !prev;
      setSoundMuted(next);
      return next;
    });
  }, []);

  const handleSpectatorMeta = useCallback(
    (meta: { availableRooms: SpectatorRoomDirectoryItem[]; bracket: SpectatorBracketItem[] }) => {
      if (meta.bracket.length > 0) setLiveBracket(meta.bracket);
      if (meta.availableRooms.length > 0) setLiveRooms(meta.availableRooms);
    },
    [],
  );

  const ownDestCode = context.destRoomCode ? sanitizeRoomCode(context.destRoomCode) : '';
  const passedByeSet = useMemo(() => new Set(context.passedByeIds ?? []), [context.passedByeIds]);

  const roomDirByCode = useMemo(() => {
    const map = new Map<string, SpectatorRoomDirectoryItem>();
    for (const r of liveRooms) {
      map.set(sanitizeRoomCode(r.roomCode), r);
    }
    return map;
  }, [liveRooms]);

  // Group bracket items by roundIndex
  const bracketRounds = useMemo(() => {
    if (liveBracket.length === 0) return [] as SpectatorBracketItem[][];
    const maxRound = liveBracket.reduce((acc, m) => Math.max(acc, m.roundIndex), 0);
    const rounds: SpectatorBracketItem[][] = [];
    for (let r = 0; r <= maxRound; r++) {
      const items = liveBracket.filter((m) => m.roundIndex === r);
      if (items.length > 0) {
        rounds.push(items);
      }
    }
    return rounds;
  }, [liveBracket]);

  const destMatchObj = useMemo(
    () => (context.destMatchId ? liveBracket.find((b) => b.id === context.destMatchId) : undefined),
    [context.destMatchId, liveBracket],
  );

  const resolvedDestLabel = useMemo(() => {
    const rawDest = context.destRoomLabel?.trim();
    if (rawDest && rawDest.length <= 28 && !rawDest.toUpperCase().startsWith('YOU WON')) {
      return rawDest;
    }
    return destMatchObj?.label || ownRoomLabel || rawDest || 'NEXT STAGE';
  }, [context.destRoomLabel, destMatchObj?.label, ownRoomLabel]);

  // Deduplicated watchable rooms list (LIVE first, then active/waiting, excluding own waiting room & empty TBD rooms)
  const watchableRooms = useMemo<WatchableRoomOption[]>(() => {
    const byCode = new Map<string, WatchableRoomOption>();

    for (const m of liveBracket) {
      if (!m.roomCode || m.isBye) continue;
      const code = sanitizeRoomCode(m.roomCode);
      if (!code || (ownDestCode && code === ownDestCode)) continue;
      if (isTbdTeam(m.homeTeam) && isTbdTeam(m.awayTeam)) continue;

      const dir = roomDirByCode.get(code);
      const isLive = m.status === 'LIVE' || (dir ? isLivePhase(dir.phase) : false);
      const isFinished = m.status === 'FINISHED' && (!dir || dir.phase === 'GAME_OVER');

      // Only keep finished rooms in quick-switch if the room directory still lists them
      if (isFinished && !dir) continue;

      byCode.set(code, {
        roomCode: code,
        label: m.label,
        homeTeam: dir?.teamHome || m.homeTeam,
        awayTeam: dir?.teamAway || m.awayTeam,
        scoreHome: dir?.scoreHome ?? m.scoreHome,
        scoreAway: dir?.scoreAway ?? m.scoreAway,
        isLive,
        isFinished,
        statusTag: isLive ? 'LIVE' : isFinished ? 'DONE' : m.status === 'POSITIONING' ? 'READY' : 'WAIT',
      });
    }

    for (const r of liveRooms) {
      const code = sanitizeRoomCode(r.roomCode);
      if (!code || (ownDestCode && code === ownDestCode)) continue;
      if (isTbdTeam(r.teamHome) && isTbdTeam(r.teamAway)) continue;
      if (byCode.has(code)) continue;

      const isLive = isLivePhase(r.phase);
      const isFinished = r.phase === 'GAME_OVER';
      byCode.set(code, {
        roomCode: code,
        label: r.label,
        homeTeam: r.teamHome,
        awayTeam: r.teamAway,
        scoreHome: r.scoreHome,
        scoreAway: r.scoreAway,
        isLive,
        isFinished,
        statusTag: isLive ? 'LIVE' : isFinished ? 'DONE' : 'WAIT',
      });
    }

    return Array.from(byCode.values()).sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      if (a.isFinished !== b.isFinished) return a.isFinished ? 1 : -1;
      return a.label.localeCompare(b.label);
    });
  }, [liveBracket, liveRooms, ownDestCode, roomDirByCode]);

  const activeQuickBarRooms = useMemo(
    () => watchableRooms.filter((r) => !r.isFinished),
    [watchableRooms],
  );

  const myTeamUpper = normalizeTeamName(context.myTeamName || context.winnerName);
  const winnerDisplay = context.winnerName || context.myTeamName || 'YOUR TEAM';
  const loserDisplay = context.loserName || 'OPPONENT';
  const hasMatchScore =
    typeof context.scoreHome === 'number' && typeof context.scoreAway === 'number';

  return (
    <div className="fixed inset-0 z-50 flex h-[100dvh] w-[100dvw] flex-col overflow-hidden bg-[#060d19] text-slate-100">
      <style>{`
        @keyframes pbh-stamp-slam {
          0% { opacity: 0; transform: scale(2.5) rotate(-20deg); }
          55% { opacity: 1; transform: scale(0.9) rotate(4deg); }
          78% { transform: scale(1.06) rotate(-2deg); }
          100% { opacity: 1; transform: scale(1) rotate(0deg); }
        }
        @keyframes pbh-row-flash {
          0% { background-color: rgba(239, 68, 68, 0.55); }
          100% { background-color: rgba(239, 68, 68, 0.18); }
        }
        @keyframes pbh-advance-glow {
          0%, 100% { box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.7), 0 0 22px rgba(16, 185, 129, 0.32); }
          50% { box-shadow: 0 0 0 2px rgba(240, 90, 26, 0.85), 0 0 32px rgba(240, 90, 26, 0.45); }
        }
        @keyframes pbh-turn-pop {
          0% { opacity: 0; transform: scale(0.84) translateY(12px); }
          70% { opacity: 1; transform: scale(1.03) translateY(-2px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes pbh-countdown-fill {
          0% { transform: scaleX(1); }
          100% { transform: scaleX(0); }
        }
        .pbh-stamp-slam {
          animation: pbh-stamp-slam 420ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .pbh-row-flash {
          animation: pbh-row-flash 550ms ease-out forwards;
        }
        .pbh-advance-glow {
          animation: pbh-advance-glow 2s ease-in-out infinite;
        }
        .pbh-turn-pop {
          animation: pbh-turn-pop 380ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .pbh-countdown-bar {
          transform-origin: left center;
          animation: pbh-countdown-fill ${YOUR_TURN_AUTO_MS}ms linear forwards;
        }
      `}</style>

      {/* Ambient Broadcast Backdrop Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden opacity-45"
      >
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-sky-500/20 blur-3xl" />
        <div
          className={`absolute -right-24 top-0 h-72 w-72 rounded-full blur-3xl ${
            context.mode === 'winner_waiting' ? 'bg-emerald-500/20' : 'bg-red-500/20'
          }`}
        />
      </div>

      {/* 1. CLEAR TOP STATUS BANNER */}
      <header
        className={`relative z-10 flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 backdrop-blur-md sm:px-5 sm:py-3 ${
          context.mode === 'winner_waiting'
            ? 'border-emerald-500/35 bg-gradient-to-r from-emerald-950/75 via-slate-950/95 to-slate-950/95'
            : 'border-red-500/35 bg-gradient-to-r from-red-950/75 via-slate-950/95 to-slate-950/95'
        }`}
      >
        {context.mode === 'winner_waiting' ? (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5">
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/55 bg-amber-500/20 px-2.5 py-1 font-mono text-[11px] font-black uppercase tracking-wider text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.28)]">
                <Trophy className="h-3.5 w-3.5 text-amber-300" />
                YOU WON!
              </span>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 font-display text-xs font-extrabold uppercase tracking-wide text-white sm:text-base">
                  <span className="truncate text-emerald-300">{winnerDisplay}</span>
                  <span className="text-slate-400">ADVANCED TO</span>
                  <span className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-200 sm:text-xs">
                    {resolvedDestLabel}
                  </span>
                  {hasMatchScore && (
                    <span className="rounded-md bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                      {context.scoreHome} — {context.scoreAway}
                    </span>
                  )}
                </div>
              </div>

              {/* Live Next-Room Connection Pill */}
              <span
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                  ownRoomConnected
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    ownRoomConnected
                      ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                      : 'animate-ping bg-amber-400'
                  }`}
                />
                {ownRoomConnected ? '● Slot Locked' : '◌ Linking next room…'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="hidden font-mono text-[11px] text-slate-300 lg:inline">
                {context.opponentAlreadyHere
                  ? 'Opponent ready — Preparing your match…'
                  : 'Waiting on Bracket — Click any LIVE room below to spectate!'}
              </span>

              <button
                type="button"
                onClick={toggleMute}
                className={`inline-flex cursor-pointer items-center justify-center rounded-xl border px-2 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                  muted
                    ? 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    : 'border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                }`}
                title={muted ? 'Unmute Sound' : 'Mute Sound'}
                aria-label={muted ? 'Unmute Sound' : 'Mute Sound'}
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>

              {onWarmUpCar && !yourTurn && (
                <button
                  type="button"
                  onClick={onWarmUpCar}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-400/55 bg-sky-500/15 px-3 py-1.5 font-mono text-[11px] font-extrabold text-sky-200 transition-colors hover:border-sky-300 hover:bg-sky-500/25 hover:text-white"
                >
                  <Gamepad2 className="h-3.5 w-3.5" />
                  <span>Warm Up Car</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/70 bg-red-500/25 px-2.5 py-1 font-mono text-[11px] font-black uppercase tracking-wider text-red-200 shadow-[0_0_18px_rgba(239,68,68,0.35)]">
                <X className="h-3.5 w-3.5 stroke-[3] text-red-300" />
                ELIMINATED
              </span>

              <div className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono text-xs font-bold text-slate-200 sm:text-sm">
                <span className="truncate uppercase text-emerald-300">{winnerDisplay}</span>
                <span className="text-slate-500">vs</span>
                <span className="truncate uppercase text-red-300 line-through">{loserDisplay}</span>
                {hasMatchScore && (
                  <span className="rounded-lg border border-white/10 bg-slate-900 px-2 py-0.5 text-[11px] font-extrabold text-white">
                    {context.scoreHome} — {context.scoreAway}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="hidden font-mono text-[11px] text-slate-300 md:inline">
                Click any live room below to watch the tournament
              </span>

              <button
                type="button"
                onClick={toggleMute}
                className={`inline-flex cursor-pointer items-center justify-center rounded-xl border px-2 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                  muted
                    ? 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    : 'border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                }`}
                title={muted ? 'Unmute Sound' : 'Mute Sound'}
                aria-label={muted ? 'Unmute Sound' : 'Mute Sound'}
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>

              {onExitToSetup && (
                <button
                  type="button"
                  onClick={onExitToSetup}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-[11px] font-bold text-slate-200 transition-colors hover:border-red-400/60 hover:bg-slate-800 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Exit to Setup</span>
                </button>
              )}
            </div>
          </>
        )}
      </header>

      {/* Mobile Subtitle Strip (visible on small screens where header subtitle collapses) */}
      <div className="relative z-10 border-b border-white/5 bg-slate-950/75 px-3 py-1 font-mono text-[10px] text-slate-300 lg:hidden">
        {context.mode === 'winner_waiting'
          ? context.opponentAlreadyHere
            ? 'Opponent ready — Preparing your match…'
            : 'Waiting on Bracket — Click any LIVE room below to spectate!'
          : 'Click any live room below to watch the tournament'}
      </div>

      {/* 2. QUICK-BAR OF LIVE / ACTIVE ROOMS RIGHT ABOVE BRACKET */}
      <div className="relative z-10 flex items-center gap-2 border-b border-white/10 bg-slate-900/70 px-3 py-2 backdrop-blur-sm sm:px-5">
        <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
          <Radio
            className={`h-3.5 w-3.5 ${
              activeQuickBarRooms.some((r) => r.isLive)
                ? 'animate-pulse text-red-400'
                : 'text-slate-400'
            }`}
          />
          <span className="hidden sm:inline">Live Rooms</span>
          <span className="sm:hidden">Live</span>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-0.5">
          {activeQuickBarRooms.length > 0 ? (
            activeQuickBarRooms.map((r) => (
              <button
                key={r.roomCode}
                type="button"
                onClick={() => {
                  unlockAudio();
                  setWatchingRoomCode(r.roomCode);
                }}
                className={`group inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold transition-all ${
                  r.isLive
                    ? 'border-red-500/60 bg-gradient-to-r from-red-500/15 via-slate-900/95 to-sky-500/15 text-white shadow-[0_0_16px_rgba(239,68,68,0.2)] hover:border-sky-400 hover:bg-slate-800'
                    : 'border-slate-700/90 bg-slate-900/90 text-slate-200 hover:border-sky-400 hover:bg-slate-800'
                }`}
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  {r.isLive && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${
                      r.isLive ? 'bg-red-500' : 'bg-sky-400'
                    }`}
                  />
                </span>
                <span className="text-sky-300">{r.label}</span>
                <span className="max-w-[140px] truncate uppercase text-slate-200">
                  {r.homeTeam}{' '}
                  <span className="text-amber-300">
                    {r.scoreHome}-{r.scoreAway}
                  </span>{' '}
                  {r.awayTeam}
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-200 group-hover:bg-sky-400 group-hover:text-slate-950">
                  <Eye className="h-3 w-3" />
                  Watch
                </span>
              </button>
            ))
          ) : (
            <span className="font-mono text-[11px] text-slate-400">
              No other active matches right now — live bracket updates automatically
            </span>
          )}
        </div>
      </div>

      {/* 3. ANIMATED HORIZONTAL SCROLLABLE BRACKET COLUMNS */}
      <main className="relative z-10 min-h-0 flex-1 overflow-auto p-3 sm:p-5">
        {bracketRounds.length > 0 ? (
          <div
            className="mx-auto grid min-h-full max-w-6xl items-center gap-4 sm:gap-6"
            style={{
              gridTemplateColumns: `repeat(${bracketRounds.length}, minmax(225px, 1fr))`,
            }}
          >
            {bracketRounds.map((roundList, rIdx) => {
              const isGrandFinalCol = rIdx === bracketRounds.length - 1;
              return (
                <div key={rIdx} className="flex flex-col justify-around gap-3.5 sm:gap-4">
                  <div className="flex items-center justify-center gap-1.5">
                    {isGrandFinalCol && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                    <span
                      className={`font-mono text-[11px] font-extrabold uppercase tracking-[0.18em] ${
                        isGrandFinalCol ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {roundList[0]?.roundTitle ?? `Round ${rIdx + 1}`}
                    </span>
                  </div>

                  {roundList.map((m) => {
                    const code = m.roomCode ? sanitizeRoomCode(m.roomCode) : '';
                    const dir = code ? roomDirByCode.get(code) : undefined;
                    const isBothTbd = isTbdTeam(m.homeTeam) && isTbdTeam(m.awayTeam);
                    const isSourceMatch = Boolean(
                      context.sourceMatchId && m.id === context.sourceMatchId,
                    );
                    const isDestMatch = Boolean(
                      context.mode === 'winner_waiting' &&
                        ((context.destMatchId && m.id === context.destMatchId) ||
                          (ownDestCode && code === ownDestCode)),
                    );
                    const isPassedBye = passedByeSet.has(m.id);
                    const isOwnWaitingRoom = Boolean(
                      context.mode === 'winner_waiting' &&
                        ((ownDestCode && code === ownDestCode) || isDestMatch),
                    );

                    const effectiveWinner: 'home' | 'away' | null =
                      m.winner ??
                      (isSourceMatch
                        ? context.winnerSide ??
                          (context.loserSide
                            ? context.loserSide === 'home'
                              ? 'away'
                              : 'home'
                            : null)
                        : null);

                    const isMatchFinished = m.status === 'FINISHED' || (isSourceMatch && effectiveWinner !== null);
                    const showSourceStampNow = !isSourceMatch || revealStage >= 1;
                    const animateSourceStamp = isSourceMatch && revealStage >= 1;
                    const showAdvanceHighlight = isDestMatch && revealStage >= 2;
                    const showByePassHighlight = isPassedBye && revealStage >= 2;

                    // Determine which slot in destMatchId is the player's advancing team
                    const homeIsMyAdvancingSlot =
                      showAdvanceHighlight &&
                      Boolean(myTeamUpper) &&
                      normalizeTeamName(m.homeTeam) === myTeamUpper;
                    const awayIsMyAdvancingSlot =
                      showAdvanceHighlight &&
                      !homeIsMyAdvancingSlot &&
                      Boolean(myTeamUpper) &&
                      normalizeTeamName(m.awayTeam) === myTeamUpper;

                    const isLiveRoom =
                      m.status === 'LIVE' || (dir ? isLivePhase(dir.phase) : false);
                    const isActiveNonFinished =
                      !isMatchFinished &&
                      (m.status === 'LIVE' ||
                        m.status === 'WAITING' ||
                        m.status === 'POSITIONING');

                    const canWatchRoom = Boolean(
                      code && !m.isBye && !isBothTbd && !isOwnWaitingRoom,
                    );
                    const canViewFinished = Boolean(canWatchRoom && isMatchFinished && dir);

                    const liveHomeScore = dir?.scoreHome ?? m.scoreHome;
                    const liveAwayScore = dir?.scoreAway ?? m.scoreAway;

                    const renderTeamRow = (side: 'home' | 'away') => {
                      const rawTeam = side === 'home' ? m.homeTeam : m.awayTeam;
                      const score = side === 'home' ? liveHomeScore : liveAwayScore;
                      const isByeSlot = side === 'away' && m.isBye;
                      const isWinner =
                        isMatchFinished && effectiveWinner === side && showSourceStampNow;
                      const isLoser =
                        isMatchFinished &&
                        effectiveWinner !== null &&
                        effectiveWinner !== side &&
                        showSourceStampNow;
                      const isMyNextSlot =
                        side === 'home' ? homeIsMyAdvancingSlot : awayIsMyAdvancingSlot;
                      const isEmptyTbd = !isByeSlot && isTbdTeam(rawTeam);

                      return (
                        <div
                          className={`relative flex items-center justify-between gap-2 overflow-hidden rounded-xl border px-2.5 py-2 font-mono text-[11px] font-bold transition-all ${
                            isByeSlot
                              ? 'border-dashed border-amber-500/45 bg-amber-500/10 text-amber-300'
                              : isMyNextSlot
                                ? 'pbh-advance-glow border-emerald-400 bg-gradient-to-r from-emerald-500/25 via-emerald-950/70 to-[#F05A1A]/20 text-white'
                                : isWinner
                                  ? 'border-emerald-400/80 bg-emerald-500/20 text-emerald-100'
                                  : isLoser
                                    ? `${
                                        animateSourceStamp ? 'pbh-row-flash' : ''
                                      } border-red-500/85 bg-red-500/20 text-red-200/85`
                                    : isEmptyTbd
                                      ? 'border-slate-800/75 bg-slate-950/65 text-slate-500'
                                      : 'border-slate-800 bg-slate-950/90 text-white'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-1.5">
                            {isLoser && (
                              <span
                                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-red-600 text-white shadow-[0_0_12px_rgba(239,68,68,0.85)] ${
                                  animateSourceStamp ? 'pbh-stamp-slam' : ''
                                }`}
                                aria-label="Eliminated"
                              >
                                <svg
                                  viewBox="0 0 24 24"
                                  className="h-3.5 w-3.5 stroke-current"
                                  fill="none"
                                  strokeWidth="3.5"
                                  strokeLinecap="round"
                                >
                                  <line x1="5" y1="5" x2="19" y2="19" />
                                  <line x1="19" y1="5" x2="5" y2="19" />
                                </svg>
                              </span>
                            )}

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`truncate uppercase ${
                                    isLoser ? 'text-red-300/90 line-through decoration-red-500 decoration-2' : ''
                                  }`}
                                >
                                  {isByeSlot ? 'BYE' : rawTeam}
                                </span>
                              </div>
                              {isMyNextSlot && (
                                <span className="mt-0.5 inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-emerald-300">
                                  ▲ YOUR TEAM · NEXT STAGE
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {isWinner && (
                              <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-300">
                                WIN
                              </span>
                            )}
                            {isLoser && (
                              <span
                                className={`rounded border border-red-400/70 bg-red-600/35 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-red-200 ${
                                  animateSourceStamp ? 'pbh-stamp-slam' : ''
                                }`}
                              >
                                ✕ LOSE
                              </span>
                            )}
                            {!m.isBye && (
                              <span
                                className={`min-w-[16px] text-right font-extrabold ${
                                  isWinner
                                    ? 'text-emerald-200'
                                    : isLoser
                                      ? 'text-red-300/80'
                                      : 'text-white'
                                }`}
                              >
                                {score}
                              </span>
                            )}
                          </div>

                          {/* Dramatic translucent red cross overlay on sourceMatchId loser stamp */}
                          {isLoser && isSourceMatch && (
                            <div
                              aria-hidden="true"
                              className="pbh-stamp-slam pointer-events-none absolute right-9 top-1/2 -translate-y-1/2 opacity-30"
                            >
                              <svg
                                viewBox="0 0 36 36"
                                className="h-8 w-8 text-red-500 drop-shadow-[0_0_8px_rgba(239,68,68,0.9)]"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="4.5"
                                strokeLinecap="round"
                              >
                                <line x1="6" y1="6" x2="30" y2="30" />
                                <line x1="30" y1="6" x2="6" y2="30" />
                              </svg>
                            </div>
                          )}
                        </div>
                      );
                    };

                    return (
                      <div
                        key={m.id}
                        ref={(el) => setCardRef(m.id, el)}
                        className={`relative flex flex-col gap-2 rounded-2xl border p-3 transition-all ${
                          showAdvanceHighlight
                            ? 'pbh-advance-glow border-emerald-400 bg-gradient-to-b from-emerald-950/60 via-slate-900/95 to-slate-950/95'
                            : showByePassHighlight
                              ? 'border-amber-400 bg-amber-500/15 shadow-[0_0_24px_rgba(245,158,11,0.35)]'
                              : isSourceMatch
                                ? context.mode === 'eliminated'
                                  ? 'border-red-500/75 bg-slate-900/95 shadow-[0_0_24px_rgba(239,68,68,0.22)]'
                                  : 'border-emerald-400/65 bg-slate-900/95 shadow-[0_0_20px_rgba(16,185,129,0.2)]'
                                : isLiveRoom
                                  ? 'border-sky-400/75 bg-slate-900/95 shadow-[0_0_22px_rgba(56,189,248,0.22)]'
                                  : m.isBye
                                    ? 'border-amber-500/40 bg-amber-500/5'
                                    : isBothTbd || !code
                                      ? 'border-slate-800/80 bg-slate-900/45 opacity-60'
                                      : 'border-slate-700/90 bg-slate-900/90'
                        }`}
                      >
                        {/* Card Header */}
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            {isLiveRoom && (
                              <span className="relative flex h-2 w-2 shrink-0">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-80" />
                                <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                              </span>
                            )}
                            <span className="truncate font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                              {m.label}
                            </span>
                          </div>

                          <span
                            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                              isOwnWaitingRoom
                                ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                : showByePassHighlight
                                  ? 'border border-amber-300/80 bg-amber-400/25 text-amber-200'
                                  : m.isBye
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : isLiveRoom
                                      ? 'bg-red-500/25 text-red-200 ring-1 ring-red-400/60'
                                      : isBothTbd || !code
                                        ? 'bg-slate-800/90 text-slate-500'
                                        : isMatchFinished
                                          ? 'bg-emerald-500/15 text-emerald-300'
                                          : 'bg-sky-500/15 text-sky-300'
                            }`}
                          >
                            {isOwnWaitingRoom ? (
                              <>
                                <Sparkles className="h-2.5 w-2.5" />
                                YOUR ROOM
                              </>
                            ) : showByePassHighlight ? (
                              'BYE PASS'
                            ) : m.isBye ? (
                              'BYE'
                            ) : isLiveRoom ? (
                              'LIVE'
                            ) : isBothTbd || !code ? (
                              <>
                                <Lock className="h-2.5 w-2.5" />
                                UPCOMING
                              </>
                            ) : (
                              m.status
                            )}
                          </span>
                        </div>

                        {/* Format & Win Rule Mini-Badges */}
                        {!m.isBye && (
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1">
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F05A1A]">
                                {m.mode === '3v3-cpu' ? '3v3' : m.mode === '2v2-cpu' ? '2v2' : '1v1'}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                                {m.targetScore === null ? 'DM 3:00' : `FT ${m.targetScore}`}
                              </span>
                            </div>

                            {showAdvanceHighlight && !homeIsMyAdvancingSlot && !awayIsMyAdvancingSlot && (
                              <span className="font-mono text-[9px] font-extrabold text-emerald-300">
                                ▲ YOUR TEAM · NEXT STAGE
                              </span>
                            )}
                          </div>
                        )}

                        {/* Home & Away Team Rows */}
                        <div className="flex flex-col gap-1.5">
                          {renderTeamRow('home')}
                          {renderTeamRow('away')}
                        </div>

                        {/* Card Footer Action: Watch Live / View / Own Room Status */}
                        {isOwnWaitingRoom ? (
                          <div className="mt-0.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[10px] font-bold text-emerald-200">
                            <span className="truncate">
                              {ownRoomConnected ? '● Waiting here for opponent' : '◌ Linking slot…'}
                            </span>
                            {onWarmUpCar && !yourTurn && (
                              <button
                                type="button"
                                onClick={onWarmUpCar}
                                className="shrink-0 cursor-pointer rounded-lg bg-emerald-400/20 px-2 py-0.5 text-[10px] font-extrabold text-emerald-100 hover:bg-emerald-400/35"
                              >
                                Warm Up
                              </button>
                            )}
                          </div>
                        ) : canWatchRoom && isActiveNonFinished ? (
                          <button
                            type="button"
                            onClick={() => {
                              unlockAudio();
                              setWatchingRoomCode(code);
                            }}
                            className={`mt-0.5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider transition-all active:scale-[0.98] ${
                              isLiveRoom
                                ? 'bg-gradient-to-r from-sky-400 to-cyan-300 text-slate-950 shadow-[0_0_18px_rgba(56,189,248,0.4)] hover:from-sky-300 hover:to-cyan-200'
                                : 'border border-sky-400/50 bg-sky-500/15 text-sky-200 hover:border-sky-300 hover:bg-sky-500/25 hover:text-white'
                            }`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Watch Live</span>
                          </button>
                        ) : canViewFinished ? (
                          <button
                            type="button"
                            onClick={() => {
                              unlockAudio();
                              setWatchingRoomCode(code);
                            }}
                            className="mt-0.5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/75 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300 transition-colors hover:border-slate-500 hover:bg-slate-800 hover:text-white"
                          >
                            <Eye className="h-3 w-3" />
                            <span>View Room</span>
                          </button>
                        ) : isMatchFinished ? (
                          <div className="mt-0.5 text-center font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Finished
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ) : (
          /* Fallback Card while waiting for first tournament_meta bracket snapshot */
          <div className="flex h-full items-center justify-center p-4">
            <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border border-slate-700/90 bg-slate-900/90 p-6 text-center shadow-2xl">
              <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
              <h2 className="font-display text-lg font-extrabold uppercase text-white">
                Syncing Tournament Bracket…
              </h2>
              {context.bannerMessage && (
                <p className="font-mono text-xs text-slate-300">{context.bannerMessage}</p>
              )}
              {hasMatchScore && (
                <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/90 px-4 py-2 font-mono text-xs font-extrabold">
                  <span className="text-emerald-300 uppercase">{winnerDisplay}</span>
                  <span className="text-white">
                    {context.scoreHome} — {context.scoreAway}
                  </span>
                  <span className="text-red-300 uppercase line-through">{loserDisplay}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* 4. EMBEDDED FULL-SCREEN INLINE 3D SPECTATOR VIEWER (auto-unmounts cleanly if yourTurn becomes non-null!) */}
      {watchingRoomCode && !yourTurn && (
        <InlineSpectatorViewer
          roomCode={watchingRoomCode}
          watchableRooms={watchableRooms}
          mode={context.mode}
          ownDestCode={ownDestCode}
          ownRoomLabel={resolvedDestLabel}
          ownRoomConnected={ownRoomConnected}
          muted={muted}
          onToggleMute={toggleMute}
          onSelectRoom={(nextCode) => setWatchingRoomCode(sanitizeRoomCode(nextCode))}
          onClose={() => setWatchingRoomCode(null)}
          onTournamentMeta={handleSpectatorMeta}
        />
      )}

      {/* 5. "IT'S YOUR TURN!" AUTO-TRANSITION MODAL OVERLAY */}
      {yourTurn && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="pbh-turn-pop relative flex w-full max-w-md flex-col items-center gap-3.5 overflow-hidden rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-amber-950/90 via-slate-950/98 to-slate-950 px-6 py-6 text-center shadow-[0_0_90px_rgba(245,158,11,0.45)]">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-amber-300/80 bg-amber-400/20 shadow-[0_0_32px_rgba(251,191,36,0.55)]">
              <Zap className="h-9 w-9 animate-pulse text-amber-300" />
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/60 bg-emerald-500/20 px-3.5 py-1 font-mono text-[11px] font-extrabold uppercase tracking-[0.2em] text-emerald-200">
              Entering {yourTurn.roomLabel}
            </span>

            <h2 className="font-display text-3xl font-black uppercase tracking-wide text-white drop-shadow-[0_2px_18px_rgba(251,191,36,0.45)] sm:text-4xl">
              ⚡ IT&apos;S YOUR TURN!
            </h2>

            {/* Matchup Banner */}
            <div className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/15 bg-slate-900/95 px-4 py-3 font-mono text-sm font-extrabold sm:text-base">
              <span
                className={`truncate uppercase ${
                  yourTurn.myTeamName &&
                  normalizeTeamName(yourTurn.homeTeam) === normalizeTeamName(yourTurn.myTeamName)
                    ? 'text-emerald-300'
                    : 'text-sky-300'
                }`}
              >
                {yourTurn.homeTeam}
              </span>
              <span className="shrink-0 rounded-md bg-amber-400/20 px-2 py-0.5 text-xs font-black text-amber-300">
                VS
              </span>
              <span
                className={`truncate uppercase ${
                  yourTurn.myTeamName &&
                  normalizeTeamName(yourTurn.awayTeam) === normalizeTeamName(yourTurn.myTeamName)
                    ? 'text-emerald-300'
                    : 'text-[#F05A1A]'
                }`}
              >
                {yourTurn.awayTeam}
              </span>
            </div>

            <p className="font-mono text-xs font-semibold leading-relaxed text-slate-200">
              Fix your robot setup &amp; position first — Match starts when everyone is READY!
            </p>

            {/* Countdown Progress Bar */}
            <div className="w-full space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[11px] font-bold text-amber-200">
                <span>Auto-entering match room…</span>
                <span className="tabular-nums text-amber-300">{turnCountdownSec}…</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div className="pbh-countdown-bar h-full w-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-[#F05A1A]" />
              </div>
            </div>

            <button
              type="button"
              onClick={fireEnterOwnRoomOnce}
              className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-300 px-6 py-3 font-mono text-sm font-black uppercase tracking-wider text-slate-950 shadow-[0_0_24px_rgba(16,185,129,0.45)] transition-transform hover:scale-[1.02] hover:from-emerald-300 hover:to-teal-200 active:scale-[0.98]"
            >
              <span>Enter My Room Now</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
