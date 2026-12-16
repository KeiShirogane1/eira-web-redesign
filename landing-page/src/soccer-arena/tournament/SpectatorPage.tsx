import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Crown,
  Eye,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  RefreshCw,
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
  playGoalHorn,
  playOvertimeSiren,
  playWhistleStart,
  setSoundMuted,
  unlockAudio,
} from '../soundFx';
import {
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

export interface SpectatorPageProps {
  onBack?: () => void;
}

const INTERP_DELAY_MS = 45;
const MAX_EXTRAP_MS = 60;
const TELEPORT_SNAP_DIST = 1.1;
const RECONNECT_DELAYS_MS = [1000, 2000, 4000] as const;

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

function getInitialRoomCode(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return sanitizeRoomCode(params.get('room') || '');
}

function syncRoomUrlParam(code: string): void {
  if (typeof window === 'undefined' || !code) return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('room') !== code) {
      url.searchParams.set('room', code);
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // ignore restricted history environments
  }
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function isTbdTeam(name: string): boolean {
  return name.trim().toUpperCase() === 'TBD';
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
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

function computeMetaSignature(
  rooms: SpectatorRoomDirectoryItem[],
  bracket: SpectatorBracketItem[],
): string {
  const rSig = rooms
    .map(
      (r) =>
        `${r.roomId}:${r.roomCode}:${r.label}:${r.teamHome}:${r.teamAway}:${r.scoreHome}-${r.scoreAway}:${r.phase}`,
    )
    .join(';');
  const bSig = bracket
    .map(
      (m) =>
        `${m.id}:${m.roomCode ?? ''}:${m.status}:${m.homeTeam}:${m.awayTeam}:${m.scoreHome}-${m.scoreAway}:${m.winner ?? ''}:${m.isBye ? 1 : 0}`,
    )
    .join(';');
  return `${rSig}||${bSig}`;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function SpectatorPage({ onBack }: SpectatorPageProps = {}) {
  const [roomInput, setRoomInput] = useState<string>(getInitialRoomCode);
  const [activeRoomCode, setActiveRoomCode] = useState<string>(getInitialRoomCode);
  const [connState, setConnState] = useState<'idle' | 'connecting' | 'connected' | 'disconnected'>(
    () => (getInitialRoomCode().length >= 4 ? 'connecting' : 'idle'),
  );
  const [hasConnectedOnce, setHasConnectedOnce] = useState<boolean>(false);
  const [hardDisconnected, setHardDisconnected] = useState<boolean>(false);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState<number>(0);
  const [statusMsg, setStatusMsg] = useState<string>('Enter a 4-letter Room Code to spectate');
  const [transferToast, setTransferToast] = useState<string | null>(null);
  const [overtimeFlash, setOvertimeFlash] = useState<boolean>(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('overhead');
  const [followTarget, setFollowTarget] = useState<PlayerSlot | 'all'>('all');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  const [switchModalOpen, setSwitchModalOpen] = useState(false);
  const [dismissedChampion, setDismissedChampion] = useState(false);
  const [bracketView, setBracketView] = useState<'hidden' | 'compact' | 'fullscreen'>('hidden');
  const [frameHud, setFrameHud] = useState<SpectatorStateSnapshot | null>(null);
  const [availableRooms, setAvailableRooms] = useState<SpectatorRoomDirectoryItem[]>([]);
  const [bracketItems, setBracketItems] = useState<SpectatorBracketItem[]>([]);

  const canvasHostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SoccerArenaSceneController | null>(null);
  const clientRef = useRef<SpectatorClient | null>(null);
  const matchRef = useRef<MatchState>(createInitialMatchState('3v3-cpu'));
  const interpRef = useRef<InterpBuffer>({ snapshots: [], needsSnap: true });
  const lastHudSigRef = useRef<string>('');
  const lastMetaSigRef = useRef<string>('');
  const receivedSplitMetaRef = useRef<boolean>(false);
  const audioStateRef = useRef<AudioTransitionState | null>(null);

  const hasConnectedOnceRef = useRef<boolean>(false);
  const activeRoomCodeRef = useRef<string>(getInitialRoomCode());
  const connectSeqRef = useRef<number>(0);
  const reconnectAttemptRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const transferTimerRef = useRef<number | null>(null);
  const transferToastTimerRef = useRef<number | null>(null);
  const overtimeFlashTimerRef = useRef<number | null>(null);
  const championSoundTimerRef = useRef<number | null>(null);

  const availableRoomsRef = useRef<SpectatorRoomDirectoryItem[]>([]);
  availableRoomsRef.current = availableRooms;
  const followTargetRef = useRef<PlayerSlot | 'all'>('all');
  followTargetRef.current = followTarget;

  const povDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  const clearPendingTimers = useCallback(() => {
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

  // Unlock Web Audio cleanly on the first user interaction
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

  // Mount Three.js 3D Spectator Scene + silky 60fps 2-snapshot interpolation loop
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

      const buf = interpRef.current;
      const snaps = buf.snapshots;

      if (snaps.length > 0) {
        const renderTime = now - INTERP_DELAY_MS;

        // Prune snapshots well behind the render playhead, keeping at least 2 frames for interpolation/extrapolation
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
          // Find the straddling pair [prevSnap, nextSnap] where prevSnap.receivedAt <= renderTime <= nextSnap.receivedAt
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

        // Ball interpolation with teleport snap threshold (> 1.1m or room switch)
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

        // Robot interpolation with per-robot teleport snap threshold (> 1.1m or room switch)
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

  const applyMetaIfChanged = useCallback(
    (rooms: SpectatorRoomDirectoryItem[], bracket: SpectatorBracketItem[]) => {
      const sig = computeMetaSignature(rooms, bracket);
      if (sig === lastMetaSigRef.current) return;
      lastMetaSigRef.current = sig;
      setAvailableRooms(rooms);
      setBracketItems(bracket);
    },
    [],
  );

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
    // Seed state silently on the first frame of a room so room switches never fire phantom audio cues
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

  const connectToRoomRef = useRef<
    (
      codeOverride?: string,
      opts?: { label?: string; isReconnect?: boolean; manualEntry?: boolean },
    ) => void
  >(() => {});

  const connectToRoom = useCallback(
    (
      codeOverride?: string,
      opts?: { label?: string; isReconnect?: boolean; manualEntry?: boolean },
    ) => {
      const code = sanitizeRoomCode(codeOverride ?? roomInput);
      if (code.length < 4) {
        setStatusMsg('Enter a 4-letter Room Code');
        return;
      }

      const isReconnect = Boolean(opts?.isReconnect);
      const isRoomChange = code !== activeRoomCodeRef.current;

      clearPendingTimers();
      connectSeqRef.current += 1;
      const mySeq = connectSeqRef.current;

      setActiveRoomCode(code);
      activeRoomCodeRef.current = code;
      setHardDisconnected(false);
      syncRoomUrlParam(code);

      if (!isReconnect) {
        setRoomInput(code);
        setSwitchModalOpen(false);
        setDismissedChampion(false);
        reconnectAttemptRef.current = 0;
        setReconnectAttempt(0);
        // Clean room switch hygiene: clear stale HUD, reset follow POV, snap interpolation, reset audio tracker
        setFrameHud(null);
        lastHudSigRef.current = '';
        setFollowTarget('all');
        sceneRef.current?.setSpectateTarget('all');
        interpRef.current = { snapshots: [], needsSnap: true };
        audioStateRef.current = null;
        setOvertimeFlash(false);

        // If user manually typed a code outside the known tournament directory, clear stale tournament metadata
        if (
          opts?.manualEntry &&
          availableRoomsRef.current.length > 0 &&
          !availableRoomsRef.current.some((r) => r.roomCode === code)
        ) {
          lastMetaSigRef.current = '';
          setAvailableRooms([]);
          setBracketItems([]);
        }

        if (hasConnectedOnceRef.current) {
          const matchedRoom = availableRoomsRef.current.find((r) => r.roomCode === code);
          setSwitchingTo(opts?.label || matchedRoom?.label || `Room ${code}`);
        }
      } else if (isRoomChange) {
        interpRef.current = { snapshots: [], needsSnap: true };
      }

      receivedSplitMetaRef.current = false;
      clientRef.current?.disconnect();

      let handledDisconnect = false;
      const client = connectSpectatorClient({
        roomCode: code,
        onFrame: (frame) => {
          if (connectSeqRef.current !== mySeq) return;

          // 1. Push into 2-snapshot interpolation buffer (zero React state update at 28Hz)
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

          // 2. Broadcast audio cues + overtime flash transition detection
          handleAudioAndEvents(frame);

          // 3. Fallback for legacy hosts that still embed availableRooms / bracket inline on frames
          if (
            !receivedSplitMetaRef.current &&
            (frame.availableRooms !== undefined || frame.bracket !== undefined)
          ) {
            applyMetaIfChanged(frame.availableRooms ?? [], frame.bracket ?? []);
          }

          // 4. Diff-based React HUD state update (avoids 28Hz full-tree re-renders)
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
          if (connectSeqRef.current !== mySeq) return;
          receivedSplitMetaRef.current = true;
          applyMetaIfChanged(meta.availableRooms, meta.bracket);
        },
        onTransfer: (pkt) => {
          if (connectSeqRef.current !== mySeq) return;
          const note = `Winners advanced → Following to ${pkt.roomLabel}…`;
          setTransferToast(note);
          if (transferTimerRef.current !== null) {
            window.clearTimeout(transferTimerRef.current);
          }
          transferTimerRef.current = window.setTimeout(() => {
            transferTimerRef.current = null;
            connectToRoomRef.current(pkt.targetRoomCode, { label: pkt.roomLabel });
          }, 150);
          if (transferToastTimerRef.current !== null) {
            window.clearTimeout(transferToastTimerRef.current);
          }
          transferToastTimerRef.current = window.setTimeout(() => {
            setTransferToast((cur) => (cur === note ? null : cur));
            transferToastTimerRef.current = null;
          }, 4200);
        },
        onStateChange: (state, msg) => {
          if (connectSeqRef.current !== mySeq) return;
          setConnState(state);
          if (msg) setStatusMsg(msg);

          if (state === 'connected') {
            hasConnectedOnceRef.current = true;
            setHasConnectedOnce(true);
            setHardDisconnected(false);
            setSwitchingTo(null);
            reconnectAttemptRef.current = 0;
            setReconnectAttempt(0);
            return;
          }

          if (state === 'disconnected' && !handledDisconnect) {
            handledDisconnect = true;
            // Ensure no further timeout/close callbacks fire from this dead connection instance
            client.disconnect();

            if (hasConnectedOnceRef.current) {
              const attempt = reconnectAttemptRef.current;
              if (attempt < RECONNECT_DELAYS_MS.length) {
                const nextAttempt = attempt + 1;
                reconnectAttemptRef.current = nextAttempt;
                setReconnectAttempt(nextAttempt);
                setSwitchingTo(null);
                const delay = RECONNECT_DELAYS_MS[attempt];
                reconnectTimerRef.current = window.setTimeout(() => {
                  reconnectTimerRef.current = null;
                  if (connectSeqRef.current !== mySeq) return;
                  connectToRoomRef.current(code, { isReconnect: true });
                }, delay);
              } else {
                reconnectAttemptRef.current = 0;
                setReconnectAttempt(0);
                setSwitchingTo(null);
                setHardDisconnected(true);
                setStatusMsg(msg || `Lost connection to Room ${code} after 3 attempts.`);
              }
            }
          }
        },
      });
      clientRef.current = client;
    },
    [applyMetaIfChanged, clearPendingTimers, handleAudioAndEvents, roomInput],
  );

  connectToRoomRef.current = connectToRoom;

  useEffect(() => {
    const initial = getInitialRoomCode();
    if (initial.length >= 4) {
      connectToRoomRef.current(initial);
    }
    return () => {
      clearPendingTimers();
      if (transferToastTimerRef.current !== null) {
        window.clearTimeout(transferToastTimerRef.current);
      }
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, [clearPendingTimers]);

  // Filter out empty TBD vs TBD rooms when stepping with Prev / Next arrows
  const watchableRooms = availableRooms.filter(
    (r) =>
      r.roomCode === activeRoomCode || !(isTbdTeam(r.teamHome) && isTbdTeam(r.teamAway)),
  );
  const stepRooms = watchableRooms.length > 0 ? watchableRooms : availableRooms;
  const currentRoomIdx = stepRooms.findIndex((r) => r.roomCode === activeRoomCode);

  const handleStepRoom = useCallback(
    (delta: -1 | 1) => {
      if (stepRooms.length <= 1) return;
      const base = currentRoomIdx >= 0 ? currentRoomIdx : 0;
      const nextIdx = (base + delta + stepRooms.length) % stepRooms.length;
      const target = stepRooms[nextIdx];
      if (target && target.roomCode !== activeRoomCode) {
        connectToRoom(target.roomCode, { label: target.label });
      }
    },
    [activeRoomCode, connectToRoom, currentRoomIdx, stepRooms],
  );

  const toggleFullscreen = useCallback(async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else {
      await document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const toggleMute = useCallback(() => {
    unlockAudio();
    setMuted((prev) => {
      const next = !prev;
      setSoundMuted(next);
      return next;
    });
  }, []);

  const showJoinModal = !hasConnectedOnce || hardDisconnected || switchModalOpen;

  // Broadcast keyboard shortcuts (ignored when typing inside inputs or when Join modal is open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      if (e.key === 'Escape') {
        if (bracketView !== 'hidden') {
          setBracketView('hidden');
        } else if (switchModalOpen && hasConnectedOnce && !hardDisconnected) {
          setSwitchModalOpen(false);
        }
        return;
      }

      if (showJoinModal) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepRoom(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepRoom(1);
      } else if (e.key === 'b' || e.key === 'B') {
        if (bracketItems.length > 0) {
          e.preventDefault();
          setBracketView((v) => (v === 'hidden' ? 'compact' : 'hidden'));
        }
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        setCameraMode((m) => (m === 'overhead' ? 'chase' : 'overhead'));
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bracketItems.length,
    bracketView,
    handleStepRoom,
    hardDisconnected,
    hasConnectedOnce,
    showJoinModal,
    switchModalOpen,
    toggleFullscreen,
    toggleMute,
  ]);

  const handleJoinSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    unlockAudio();
    connectToRoom(roomInput, { manualEntry: true });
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

  // Align team colors dynamically with 3D pitch goal glows (3v3: Left=Blue / Right=Orange; 1v1: Left=Orange / Right=Blue)
  const is3v3Mode = frameHud?.mode === '3v3-cpu' || frameHud?.mode === '2v2-cpu';
  const homeIsBlue = is3v3Mode;

  // Warmup readiness counters
  const warmupReadyCount =
    frameHud?.readyCount !== undefined
      ? frameHud.readyCount
      : (frameHud?.robots.filter((r) => r.isReady).length ?? 0);
  const warmupTotalCount =
    frameHud?.connectedCount !== undefined && frameHud.connectedCount > 0
      ? frameHud.connectedCount
      : (frameHud?.maxSlots ?? frameHud?.robots.length ?? 0);

  // Group bracket items by roundIndex for the Show Bracket modal
  const maxRound = bracketItems.reduce((acc, m) => Math.max(acc, m.roundIndex), 0);
  const bracketRounds: SpectatorBracketItem[][] = [];
  if (bracketItems.length > 0) {
    for (let r = 0; r <= maxRound; r++) {
      bracketRounds.push(bracketItems.filter((m) => m.roundIndex === r));
    }
  }

  const activeRoomDirectoryMatch = availableRooms.find((r) => r.roomCode === activeRoomCode);
  const displayRoomLabel =
    frameHud?.roomLabel ||
    activeRoomDirectoryMatch?.label ||
    `Room ${activeRoomCode || roomInput || '----'}`;

  const isConnectingModal = showJoinModal && connState === 'connecting';

  return (
    <div className="fixed inset-0 flex h-[100dvh] w-[100dvw] flex-col bg-[#060d19] text-slate-100">
      {/* Watch-Only Spectator Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/90 px-3 py-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 hover:text-white"
              title="Back to Choose Your Role"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Back</span>
            </button>
          )}

          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300">
            <Eye className="h-3.5 w-3.5" />
            SPECTATOR
          </span>

          {/* Left / Right Arrows + Current Room Switcher */}
          <div className="flex items-center gap-1 rounded-xl border border-slate-700/90 bg-slate-900 p-0.5 font-mono text-[11px]">
            <button
              type="button"
              disabled={stepRooms.length <= 1}
              onClick={() => handleStepRoom(-1)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
              title="Previous Room (←)"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 font-bold whitespace-nowrap text-white">{displayRoomLabel}</span>
            <button
              type="button"
              disabled={stepRooms.length <= 1}
              onClick={() => handleStepRoom(1)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
              title="Next Room (→)"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Show Bracket Button */}
          {bracketItems.length > 0 && (
            <button
              type="button"
              onClick={() => setBracketView((v) => (v === 'hidden' ? 'compact' : 'hidden'))}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                bracketView !== 'hidden'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                  : 'border-amber-400/45 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
              }`}
              title="Toggle Live Bracket (B)"
            >
              <Trophy className="h-3.5 w-3.5" />
              {bracketView === 'hidden' ? 'Show Bracket' : 'Hide Bracket'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setSwitchModalOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[10px] font-bold text-slate-200 hover:border-sky-400 hover:text-sky-300"
            title="Change Room by Code"
          >
            {connState === 'connected' ? (
              <Wifi className="h-3 w-3 text-emerald-400" />
            ) : switchingTo || reconnectAttempt > 0 ? (
              <Loader2 className="h-3 w-3 animate-spin text-amber-300" />
            ) : (
              <WifiOff className="h-3 w-3 text-amber-400" />
            )}
            {connState === 'connected'
              ? `CODE ${activeRoomCode}`
              : reconnectAttempt > 0
                ? `RETRY ${reconnectAttempt}/3`
                : switchingTo
                  ? 'SWITCHING'
                  : connState.toUpperCase()}
          </button>
        </div>

        {/* Camera Mode, Sound Mute & Fullscreen Controls */}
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
              title="Overhead Camera (C)"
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
              title="Chase POV Camera (C)"
            >
              <Camera className="h-3.5 w-3.5" />
              Chase POV
            </button>
          </div>

          <button
            type="button"
            onClick={toggleMute}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold transition-colors ${
              muted
                ? 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                : 'border-sky-500/45 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
            }`}
            title={muted ? 'Unmute Broadcast Audio (M)' : 'Mute Broadcast Audio (M)'}
            aria-label={muted ? 'Unmute Sound' : 'Mute Sound'}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-200 hover:bg-slate-800"
            title="Toggle Fullscreen (F)"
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

        {/* Non-Blocking Room Switch Glass Pill (no full-screen modal flash!) */}
        {switchingTo && !showJoinModal && (
          <div className="pointer-events-none absolute inset-x-0 top-20 z-30 flex justify-center px-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/50 bg-slate-950/85 px-4 py-2 font-mono text-xs font-extrabold text-sky-200 shadow-2xl backdrop-blur-md">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
              <span>Switching to {switchingTo}…</span>
            </div>
          </div>
        )}

        {/* Non-Blocking Auto-Reconnect Badge (1s -> 2s -> 4s backoff) */}
        {reconnectAttempt > 0 && !showJoinModal && (
          <div className="pointer-events-none absolute inset-x-0 top-20 z-30 flex justify-center px-4">
            <div className="pointer-events-auto inline-flex items-center gap-2.5 rounded-full border border-amber-400/60 bg-slate-950/90 px-4 py-2 font-mono text-xs font-extrabold text-amber-200 shadow-2xl backdrop-blur-md">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
              <span>Reconnecting to {activeRoomCode}… ({reconnectAttempt}/3)</span>
              <button
                type="button"
                onClick={() => setSwitchModalOpen(true)}
                className="cursor-pointer rounded-full border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-100 hover:bg-amber-500/35"
              >
                Change Room
              </button>
            </div>
          </div>
        )}

        {/* Side Floating Left / Right Room Switcher Arrows */}
        {stepRooms.length > 1 && hasConnectedOnce && !showJoinModal && bracketView === 'hidden' && (
          <>
            <button
              type="button"
              onClick={() => handleStepRoom(-1)}
              aria-label="Previous Room"
              title="Previous Room (←)"
              className="absolute left-3 top-1/2 z-20 flex h-12 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-2xl border border-white/15 bg-slate-950/75 text-white shadow-xl backdrop-blur-md transition-all hover:scale-105 hover:border-sky-400 hover:bg-slate-900"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => handleStepRoom(1)}
              aria-label="Next Room"
              title="Next Room (→)"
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
            <div
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-1.5 font-mono text-sm font-extrabold shadow-lg backdrop-blur-md sm:text-lg ${
                homeIsBlue
                  ? 'border-sky-400/40 bg-sky-950/85 text-sky-300'
                  : 'border-[#F05A1A]/45 bg-[#26120b]/85 text-[#F05A1A]'
              }`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${homeIsBlue ? 'bg-sky-400' : 'bg-[#F05A1A]'}`}
              />
              <span>{frameHud.teamNames.home || 'LEFT'}</span>
              <span className="text-white">{frameHud.scoreHome}</span>
            </div>

            <div className="flex flex-col items-center gap-1">
              <div className="flex items-center gap-2">
                <div
                  className={`rounded-xl border px-4 py-1.5 font-mono text-base font-extrabold tracking-widest shadow-lg backdrop-blur-md transition-colors sm:text-xl ${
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
                  <span className="inline-flex animate-pulse items-center gap-1 rounded-full border border-amber-400/80 bg-amber-500/25 px-3 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-200 shadow-lg backdrop-blur-md sm:text-xs">
                    <Zap className="h-3.5 w-3.5 text-amber-300" />
                    OVERTIME · GOLDEN GOAL
                  </span>
                )}
              </div>

              <span className="rounded-full border border-white/10 bg-slate-950/80 px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-300">
                {isOvertimePlaying
                  ? 'Sudden Death · Next Goal Wins'
                  : frameHud.targetScore !== null
                    ? `First to ${frameHud.targetScore}`
                    : 'Deathmatch · 3:00'}
              </span>
            </div>

            <div
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-1.5 font-mono text-sm font-extrabold shadow-lg backdrop-blur-md sm:text-lg ${
                homeIsBlue
                  ? 'border-[#F05A1A]/45 bg-[#26120b]/85 text-[#F05A1A]'
                  : 'border-sky-400/40 bg-sky-950/85 text-sky-300'
              }`}
            >
              <span className="text-white">{frameHud.scoreAway}</span>
              <span>{frameHud.teamNames.away || 'RIGHT'}</span>
              <span
                className={`h-2.5 w-2.5 rounded-full ${homeIsBlue ? 'bg-[#F05A1A]' : 'bg-sky-400'}`}
              />
            </div>
          </div>
        )}

        {/* Pre-Match Warmup Readiness Status Pill */}
        {frameHud &&
          frameHud.phase === 'READY' &&
          !frameHud.waitingForOpponent &&
          bracketView === 'hidden' &&
          !switchingTo &&
          reconnectAttempt === 0 && (
            <div className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/45 bg-slate-950/85 px-4 py-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-sky-200 shadow-xl backdrop-blur-md">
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

        {/* BIG WAITING FOR THE NEXT OPPONENTS BANNER */}
        {frameHud &&
          frameHud.waitingForOpponent &&
          frameHud.phase === 'READY' &&
          bracketView === 'hidden' && (
            <div className="pointer-events-none absolute inset-x-0 top-24 z-20 flex justify-center px-4">
              <div className="rounded-3xl border-2 border-amber-400/80 bg-slate-950/90 px-7 py-4 text-center shadow-2xl backdrop-blur-md">
                <p className="font-mono text-xs font-bold uppercase tracking-[0.25em] text-sky-300">
                  {frameHud.roomLabel || 'WAITING ROOM'}
                </p>
                <h2 className="mt-1 font-display text-2xl font-extrabold uppercase tracking-wide text-amber-300 sm:text-4xl">
                  Waiting for the Next Opponents
                </h2>
                <p className="mt-1 font-mono text-xs text-slate-200 sm:text-sm">
                  {!isTbdTeam(frameHud.teamNames.home)
                    ? frameHud.teamNames.home
                    : !isTbdTeam(frameHud.teamNames.away)
                      ? frameHud.teamNames.away
                      : 'Winning Team'}{' '}
                  is warming up on the pitch · Please standby
                </p>
              </div>
            </div>
          )}

        {/* Overtime Begins Flash Banner */}
        {overtimeFlash && isOvertimePlaying && bracketView === 'hidden' && (
          <div className="pointer-events-none absolute inset-x-0 top-24 z-30 flex justify-center px-4">
            <div className="flex flex-col items-center gap-0.5 rounded-2xl border-2 border-amber-400 bg-gradient-to-r from-amber-600/95 via-orange-500/95 to-amber-600/95 px-7 py-3 text-center text-slate-950 shadow-[0_0_40px_rgba(245,158,11,0.6)]">
              <div className="flex items-center gap-1.5 font-display text-xl font-black uppercase tracking-wider sm:text-3xl">
                <Zap className="h-5 w-5 sm:h-7 sm:w-7" />
                OVERTIME · GOLDEN GOAL!
              </div>
              <span className="font-mono text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-950">
                Sudden Death — Next Goal Wins the Match
              </span>
            </div>
          </div>
        )}

        {/* Match Paused Broadcast Banner */}
        {frameHud && frameHud.phase === 'PAUSED' && bracketView === 'hidden' && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]">
            <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-amber-400/70 bg-slate-950/92 px-8 py-5 text-center shadow-2xl">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
                <Pause className="h-6 w-6" />
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-wider text-amber-300 sm:text-4xl">
                Match Paused
              </h2>
              <p className="font-mono text-xs text-slate-300">
                Standing by for organizer to resume play
              </p>
            </div>
          </div>
        )}

        {/* Countdown Banner (3 - 2 - 1 - START!) */}
        {countdownLabel && bracketView === 'hidden' && (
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
        {frameHud &&
          frameHud.goalBannerTimer > 0 &&
          frameHud.lastScorer &&
          frameHud.phase === 'PLAYING' &&
          bracketView === 'hidden' && (
            <div className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-4">
              <div
                className={`rounded-2xl border border-white/25 px-6 py-2.5 font-display text-xl font-extrabold text-white shadow-2xl ${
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

        {/* Stuck-Ball 1 - 2 - 3 Reset Countdown */}
        {frameHud &&
          frameHud.phase === 'PLAYING' &&
          frameHud.deadlockCount !== null &&
          bracketView === 'hidden' && (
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
          frameHud.idleCountdown !== null &&
          bracketView === 'hidden' && (
            <div className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-4">
              <div className="rounded-full border border-amber-400/60 bg-slate-950/90 px-4 py-1.5 font-mono text-xs font-bold text-amber-300 shadow-lg backdrop-blur-md">
                BALL IDLE — CENTER IN {frameHud.idleCountdown.toFixed(1)}s
              </div>
            </div>
          )}

        {/* GRAND FINAL TOURNAMENT CHAMPION CELEBRATION OVERLAY */}
        {isGrandFinalChampion && !dismissedChampion && frameHud && bracketView === 'hidden' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
            <div className="relative flex w-full max-w-lg flex-col items-center gap-3.5 rounded-3xl border-2 border-amber-400/85 bg-gradient-to-b from-amber-950/90 via-slate-950/95 to-slate-950/95 px-8 py-7 text-center shadow-[0_0_80px_rgba(245,158,11,0.4)]">
              <button
                type="button"
                onClick={() => setDismissedChampion(true)}
                className="absolute right-4 top-4 cursor-pointer rounded-lg border border-amber-400/30 bg-slate-900/80 p-1.5 text-slate-300 hover:border-amber-400 hover:text-white"
                title="Hide Champion Banner"
                aria-label="Hide Champion Banner"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-300/80 bg-amber-400/20 shadow-[0_0_32px_rgba(251,191,36,0.55)]">
                <Crown className="h-11 w-11 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.9)]" />
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/70 bg-amber-400/20 px-4 py-1 font-mono text-[11px] font-extrabold uppercase tracking-[0.26em] text-amber-200 shadow">
                <Trophy className="h-3.5 w-3.5 text-amber-300" />
                TOURNAMENT CHAMPION
              </span>

              <h2 className="font-display text-3xl font-black uppercase tracking-wide text-white drop-shadow-[0_2px_18px_rgba(251,191,36,0.45)] sm:text-5xl">
                {frameHud.championName}
              </h2>

              <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-slate-900/90 px-5 py-2 font-mono text-sm font-extrabold text-slate-200 sm:text-lg">
                <span className="uppercase">{frameHud.teamNames.home || 'LEFT'}</span>
                <span className="text-xl text-amber-300 sm:text-2xl">
                  {frameHud.scoreHome} — {frameHud.scoreAway}
                </span>
                <span className="uppercase">{frameHud.teamNames.away || 'RIGHT'}</span>
              </div>

              {frameHud.overtime && (
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
                  Decided in Sudden-Death Golden Goal
                </span>
              )}

              {bracketItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBracketView('fullscreen')}
                  className="mt-1 inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-amber-400 px-6 py-2.5 font-mono text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg transition-transform hover:scale-[1.03] hover:bg-amber-300 active:scale-[0.98]"
                >
                  <Trophy className="h-4 w-4" />
                  View Final Bracket
                </button>
              )}
            </div>
          </div>
        )}

        {/* Standard Full-Time / Target Score Winner Announcement */}
        {frameHud &&
          frameHud.phase === 'GAME_OVER' &&
          !isGrandFinalChampion &&
          bracketView === 'hidden' && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4">
              <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-emerald-400/60 bg-slate-950/95 px-8 py-6 text-center shadow-2xl">
                <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-amber-300">
                  {frameHud.overtime
                    ? 'GOLDEN GOAL OVERTIME · MATCH COMPLETE'
                    : frameHud.targetScore !== null &&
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

        {/* INTERACTIVE SPECTATOR BRACKET OVERLAY (Minimize / Fullscreen / Click any active room to watch!) */}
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
                  · Click any active room to watch live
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
                  title="Close Bracket (B / Esc)"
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
                      const isBothTbd = isTbdTeam(m.homeTeam) && isTbdTeam(m.awayTeam);
                      const isWatching = Boolean(m.roomCode && m.roomCode === activeRoomCode);
                      const canWatch = Boolean(m.roomCode && !m.isBye && !isBothTbd);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={!canWatch}
                          title={
                            isBothTbd
                              ? 'Upcoming match — waiting for qualifying teams'
                              : m.isBye
                                ? 'Automatic BYE advance'
                                : canWatch
                                  ? `Watch ${m.label}`
                                  : 'Room not yet active'
                          }
                          onClick={() => {
                            if (!canWatch || !m.roomCode) return;
                            if (m.roomCode !== activeRoomCode) {
                              connectToRoom(m.roomCode, { label: m.label });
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
                                  : 'cursor-not-allowed border-slate-800/80 bg-slate-900/40 opacity-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate whitespace-nowrap font-mono text-[10px] font-extrabold uppercase text-sky-300">
                              {m.label}
                            </span>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                                isWatching
                                  ? 'bg-sky-400 text-slate-950'
                                  : m.isBye
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : isBothTbd || !m.roomCode
                                      ? 'bg-slate-800/90 text-slate-500'
                                      : m.status === 'FINISHED'
                                        ? 'bg-emerald-500/20 text-emerald-300'
                                        : m.status === 'LIVE'
                                          ? 'bg-[#F05A1A]/25 text-[#F05A1A]'
                                          : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {isWatching ? (
                                'WATCHING'
                              ) : m.isBye ? (
                                'BYE'
                              ) : isBothTbd || !m.roomCode ? (
                                <>
                                  <Lock className="h-2.5 w-2.5" />
                                  UPCOMING
                                </>
                              ) : (
                                m.status
                              )}
                            </span>
                          </div>

                          {!m.isBye && (
                            <div className="flex items-center gap-1">
                              <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F05A1A]">
                                {m.mode === '3v3-cpu' ? '3v3' : m.mode === '2v2-cpu' ? '2v2' : '1v1'}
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
                                  : isTbdTeam(m.homeTeam)
                                    ? 'border-slate-800/70 bg-slate-950/70 text-slate-500'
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
                                    : isTbdTeam(m.awayTeam)
                                      ? 'border-slate-800/70 bg-slate-950/70 text-slate-500'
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

        {/* Room Code Join / Change Room / Hard-Disconnect Overlay */}
        {showJoinModal && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
            <div className="flex w-full max-w-sm flex-col items-center gap-3.5 rounded-3xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
                {isConnectingModal ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <Eye className="h-6 w-6" />
                )}
              </div>
              <h1 className="font-display text-lg font-extrabold text-white">
                {hardDisconnected
                  ? 'Reconnect to Match'
                  : switchModalOpen
                    ? 'Switch Spectator Room'
                    : 'Spectate Live Match'}
              </h1>
              <p className="font-mono text-xs text-slate-400">{statusMsg}</p>
              <form onSubmit={handleJoinSubmit} className="flex w-full items-center gap-2">
                <input
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(sanitizeRoomCode(e.target.value))}
                  placeholder="ROOM CODE"
                  maxLength={6}
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-center font-mono text-sm font-bold uppercase tracking-widest text-white outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={isConnectingModal || sanitizeRoomCode(roomInput).length < 4}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 font-mono text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {isConnectingModal ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Joining
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Watch
                    </>
                  )}
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
                {switchModalOpen && hasConnectedOnce && !hardDisconnected && (
                  <button
                    type="button"
                    onClick={() => setSwitchModalOpen(false)}
                    className="cursor-pointer font-mono text-xs text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                )}
                {onBack && (!switchModalOpen || !hasConnectedOnce || hardDisconnected) && (
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex cursor-pointer items-center gap-1 font-mono text-xs text-slate-400 hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Choose Role
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
