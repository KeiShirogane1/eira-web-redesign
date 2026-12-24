import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  FlipHorizontal2,
  Gamepad2,
  Keyboard,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Palette,
  QrCode,
  RotateCcw,
  Settings,
  Smartphone,
  Swords,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import QRCode from 'qrcode';
import { ColorWheelPicker } from './ColorWheelPicker';
import { ErovoutikaSteerWing, ErovoutikaThrottleWing } from './ErovoutikaSideDock';
import { MobileJoystick, type JoystickOutput } from './MobileJoystick';
import {
  BOOST_SPEED_LEVEL,
  createInitialMatchState,
  DEFAULT_SPEED_LEVEL,
  setRobotColors,
  setTargetScore,
  startCountdownInPlace,
  stepMatchPhysics,
} from './physics';
import { SnapshotInterpolator } from './netInterp';
import { createSoccerArenaScene, type SoccerArenaSceneController } from './scene';
import { createInitialSumoMatch, stepSumoPhysics } from '../sumo-arena/sumoPhysics';
import { createSumoArenaSceneCompat } from '../sumo-arena/sumoScene';
import type { SumoInput, SumoMatchPhase, SumoMatchState } from '../sumo-arena/types';
import {
  isSoundMuted,
  playBallKick,
  playBoostWhoosh,
  playChampionFanfare,
  playCountdownTick,
  playGoalHorn,
  playOpponentArrived,
  playOvertimeSiren,
  playReadyClick,
  playRobotClash,
  playWallHit,
  playWhistleStart,
  setSoundMuted,
  unlockAudio,
} from './soundFx';
import {
  cameraModeLabel,
  nextCameraMode,
  pickArenaBackdropFromSeed,
  resolveRobotHex,
  type CameraMode,
  type ControlMode,
  type DriveInput,
  type MatchPhase,
  type MatchPhysicsEvent,
  type MatchState,
  type PlayerSlot,
  type RobotColor,
} from './types';
import {
  buildRoomJoinUrl,
  connectMatchmakingQueue,
  connectPhoneController,
  connectSpectatorClient,
  createArenaWirelessHost,
  getActiveRelayWsBase,
  isLanRelayActive,
  publishLiveRoomToRelay,
  removeLiveRoomFromRelay,
  type ArenaWirelessHost,
  type LobbySnapshot,
  type MatchmakingQueueClient,
  type PhoneControllerClient,
  type QueueMatchFoundPacket,
  type SpectatorClient,
  type SpectatorStateSnapshot,
  type WirelessHostStatus,
} from './wirelessLink';

export interface OnlineQueuePageProps {
  onBack: () => void;
  gameType?: 'soccer' | 'sumo';
}

type QueueStage = 'setup' | 'queueing' | 'vs_intro' | 'arena';
type SpeedPreset = 'low' | 'med' | 'high';
type InputMode = 'keyboard' | 'phone';
type KeybindAction = 'forward' | 'reverse' | 'steerLeft' | 'steerRight' | 'boost' | 'ready';

interface KeyboardBindings {
  forward: string;
  reverse: string;
  steerLeft: string;
  steerRight: string;
  boost: string;
  ready: string;
}

const QUEUE_PREFS_KEY = 'eira_queue_player_prefs_v1';
const QUEUE_TARGET_SCORE = 7;
const LIVE_ROOMS_STORAGE_KEY = 'erovoutika_live_rooms_v1';
const LIVE_ROOMS_CHANNEL = 'erovoutika-live-rooms-v1';
const LIVE_ROOM_STALE_MS = 12_000;

interface LiveRoomDirectoryEntry {
  roomCode: string;
  gameType?: 'soccer' | 'sumo';
  category: 'pvp' | 'practice';
  mode: '1v1-cpu' | '2p-1v1' | '2v2-cpu' | '3v3-cpu';
  homeName: string;
  awayName: string;
  scoreHome: number;
  scoreAway: number;
  phase: MatchPhase;
  updatedAt: number;
}

function upsertLiveRoomEntry(entry: LiveRoomDirectoryEntry, channel: BroadcastChannel | null): void {
  try {
    const raw = window.localStorage.getItem(LIVE_ROOMS_STORAGE_KEY);
    const record: Record<string, LiveRoomDirectoryEntry> = raw ? JSON.parse(raw) : {};
    const now = entry.updatedAt;
    for (const [code, item] of Object.entries(record)) {
      if (!item || typeof item.updatedAt !== 'number' || now - item.updatedAt > LIVE_ROOM_STALE_MS) {
        delete record[code];
      }
    }
    record[entry.roomCode] = entry;
    window.localStorage.setItem(LIVE_ROOMS_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // ignore storage quota/privacy errors
  }
  try {
    channel?.postMessage({ type: 'upsert', room: entry });
  } catch {
    // ignore channel errors
  }
}

function removeLiveRoomEntry(roomCode: string, channel: BroadcastChannel | null): void {
  if (!roomCode) return;
  try {
    const raw = window.localStorage.getItem(LIVE_ROOMS_STORAGE_KEY);
    if (raw) {
      const record: Record<string, LiveRoomDirectoryEntry> = JSON.parse(raw);
      if (roomCode in record) {
        delete record[roomCode];
        window.localStorage.setItem(LIVE_ROOMS_STORAGE_KEY, JSON.stringify(record));
      }
    }
  } catch {
    // ignore storage errors
  }
  try {
    channel?.postMessage({ type: 'remove', roomCode });
  } catch {
    // ignore channel errors
  }
}

const SPEED_PRESET_LEVEL: Record<SpeedPreset, number> = {
  low: 5,
  med: 7,
  high: 9,
};

const LEFT_SIDE_DEFAULT_BINDS: KeyboardBindings = {
  forward: 'KeyD',
  reverse: 'KeyA',
  steerLeft: 'KeyW',
  steerRight: 'KeyS',
  boost: 'Space',
  ready: 'KeyR',
};

const RIGHT_SIDE_DEFAULT_BINDS: KeyboardBindings = {
  forward: 'KeyA',
  reverse: 'KeyD',
  steerLeft: 'KeyS',
  steerRight: 'KeyW',
  boost: 'Space',
  ready: 'KeyR',
};

const KEYBIND_LABELS: { action: KeybindAction; label: string }[] = [
  { action: 'forward', label: 'Forward' },
  { action: 'reverse', label: 'Reverse' },
  { action: 'steerLeft', label: 'Steer Left' },
  { action: 'steerRight', label: 'Steer Right' },
  { action: 'boost', label: 'Boost' },
  { action: 'ready', label: 'Ready' },
];

function formatKeyCode(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'SPACE';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
  if (code === 'AltLeft' || code === 'AltRight') return 'ALT';
  if (code === 'Enter') return 'ENTER';
  return code.toUpperCase().slice(0, 6);
}

interface QueueHudSnapshot {
  phase: MatchPhase;
  sumoPhase?: SumoMatchPhase;
  scoreHome: number;
  scoreAway: number;
  matchTimeRemaining: number;
  overtime: boolean;
  countdownInt: number;
  startFlash: boolean;
  goalBanner: boolean;
  lastScorer: 'home' | 'away' | null;
  deadlockCount: 1 | 2 | 3 | null;
  idleCountdown: number | null;
  homeName: string;
  awayName: string;
  homeReady: boolean;
  awayReady: boolean;
  phoneLinked: boolean;
}

function loadQueuePrefs(): {
  name: string;
  bodyColor: string;
  armColor: string;
  hasCustomColor: boolean;
  controlMode: ControlMode;
  invertSteer: boolean;
  customKeybinds: KeyboardBindings | null;
} {
  try {
    const raw = window.localStorage.getItem(QUEUE_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const kb = parsed.customKeybinds as Partial<KeyboardBindings> | null | undefined;
      const validKb =
        kb &&
        typeof kb.forward === 'string' &&
        typeof kb.reverse === 'string' &&
        typeof kb.steerLeft === 'string' &&
        typeof kb.steerRight === 'string' &&
        typeof kb.boost === 'string' &&
        typeof kb.ready === 'string'
          ? (kb as KeyboardBindings)
          : null;
      return {
        name: typeof parsed.name === 'string' ? parsed.name.slice(0, 12) : '',
        bodyColor: typeof parsed.bodyColor === 'string' ? resolveRobotHex(parsed.bodyColor) : '#F05A1A',
        armColor: typeof parsed.armColor === 'string' ? resolveRobotHex(parsed.armColor) : '#F05A1A',
        hasCustomColor: Boolean(parsed.hasCustomColor),
        controlMode: parsed.controlMode === 'arcade' ? 'arcade' : 'car',
        invertSteer: Boolean(parsed.invertSteer),
        customKeybinds: validKb,
      };
    }
  } catch {
    // ignore
  }
  return {
    name: '',
    bodyColor: '#F05A1A',
    armColor: '#F05A1A',
    hasCustomColor: false,
    controlMode: 'car',
    invertSteer: false,
    customKeybinds: null,
  };
}

function saveQueuePrefs(prefs: {
  name: string;
  bodyColor: string;
  armColor: string;
  hasCustomColor: boolean;
  controlMode: ControlMode;
  invertSteer: boolean;
  customKeybinds: KeyboardBindings | null;
}) {
  try {
    window.localStorage.setItem(QUEUE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatMatchTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function OnlineQueuePage({ onBack, gameType = 'soccer' }: OnlineQueuePageProps) {
  const isSumo = gameType === 'sumo';
  const targetScore = isSumo ? 3 : QUEUE_TARGET_SCORE;
  const initPrefs = useRef(loadQueuePrefs());

  const [stage, setStage] = useState<QueueStage>('setup');
  const [playerName, setPlayerName] = useState<string>(initPrefs.current.name);
  const [nameError, setNameError] = useState<string>('');
  const [bodyColor, setBodyColor] = useState<RobotColor>(initPrefs.current.bodyColor);
  const [armColor, setArmColor] = useState<RobotColor>(initPrefs.current.armColor);
  const [hasCustomColor, setHasCustomColor] = useState<boolean>(initPrefs.current.hasCustomColor);
  const [activeWheel, setActiveWheel] = useState<'body' | 'arm' | null>(null);

  // Pre-queue input choice: PC Keyboard vs Phone Controller!
  const [inputMode, setInputMode] = useState<InputMode>('keyboard');
  const inputModeRef = useRef<InputMode>('keyboard');
  inputModeRef.current = inputMode;

  // Built-in mobile touch controls (Erovoutika Pad or 360° Joystick) for playing PVP directly on phones/tablets
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent ?? '');
    return coarse || uaMobile || 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
  });
  const [touchControlStyle, setTouchControlStyle] = useState<'erovoutika' | 'joystick'>('erovoutika');
  const [touchBoostHeld, setTouchBoostHeld] = useState<boolean>(false);
  const touchDriveRef = useRef<{ throttle: number; turn: number; active: boolean; mode: 'car' | 'arcade' }>({
    throttle: 0,
    turn: 0,
    active: false,
    mode: 'car',
  });
  const touchBoostRef = useRef<boolean>(false);
  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)');
    const onChange = () => {
      const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent ?? '');
      setIsTouchDevice(Boolean(mq?.matches) || uaMobile || 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0);
    };
    mq?.addEventListener?.('change', onChange);
    return () => mq?.removeEventListener?.('change', onChange);
  }, []);

  // Keyboard-exclusive customizable keybindings (null = Side-Aware Auto: D forward on Left, A forward on Right!)
  const [customKeybinds, setCustomKeybinds] = useState<KeyboardBindings | null>(
    initPrefs.current.customKeybinds,
  );
  const customKeybindsRef = useRef<KeyboardBindings | null>(customKeybinds);
  customKeybindsRef.current = customKeybinds;
  const [capturingAction, setCapturingAction] = useState<KeybindAction | null>(null);
  const [setupKeybindsOpen, setSetupKeybindsOpen] = useState<boolean>(false);

  // Pre-queue Phone Controller pairing host (when Phone Controller is selected BEFORE queueing)
  const preQueueHostRef = useRef<ArenaWirelessHost | null>(null);
  const [preQueueRoomCode, setPreQueueRoomCode] = useState<string>('');
  const [preQueueQrUrl, setPreQueueQrUrl] = useState<string>('');
  const [preQueuePhoneConnected, setPreQueuePhoneConnected] = useState<boolean>(false);
  const preQueuePhoneConnectedRef = useRef<boolean>(false);
  preQueuePhoneConnectedRef.current = preQueuePhoneConnected;
  const [copiedPreQr, setCopiedPreQr] = useState<boolean>(false);

  // Queueing state
  const [queueSeconds, setQueueSeconds] = useState<number>(0);
  const [queueOnline, setQueueOnline] = useState<boolean>(false);
  const [queueStatusText, setQueueStatusText] = useState<string>('Connecting to matchmaking…');
  const queueClientRef = useRef<MatchmakingQueueClient | null>(null);

  // Matched state
  const [matchInfo, setMatchInfo] = useState<QueueMatchFoundPacket | null>(null);
  const matchInfoRef = useRef<QueueMatchFoundPacket | null>(null);
  matchInfoRef.current = matchInfo;
  const [vsCountdown, setVsCountdown] = useState<number>(3);
  const [opponentDisconnected, setOpponentDisconnected] = useState<boolean>(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const pingMsRef = useRef<number | null>(null);
  pingMsRef.current = pingMs;
  const [readyDeadlineSec, setReadyDeadlineSec] = useState<number | null>(null);
  const [reconnectingSec, setReconnectingSec] = useState<number | null>(null);
  const [autoPerfToast, setAutoPerfToast] = useState<boolean>(false);
  const authWsRef = useRef<WebSocket | null>(null);

  // Arena controls & settings
  const [controlMode, setControlMode] = useState<ControlMode>(initPrefs.current.controlMode);
  const controlModeRef = useRef<ControlMode>(controlMode);
  controlModeRef.current = controlMode;
  const [invertSteer, setInvertSteer] = useState<boolean>(initPrefs.current.invertSteer);
  const invertSteerRef = useRef<boolean>(invertSteer);
  invertSteerRef.current = invertSteer;
  const [speedPreset, setSpeedPreset] = useState<SpeedPreset>('med');
  const speedPresetRef = useRef<SpeedPreset>('med');
  speedPresetRef.current = speedPreset;
  const [boostEnergy, setBoostEnergy] = useState<number>(100);
  const boostEnergyRef = useRef<number>(100);
  const [boostHeld, setBoostHeld] = useState<boolean>(false);
  const boostHeldRef = useRef<boolean>(false);

  const [cameraMode, setCameraMode] = useState<CameraMode>('overhead');
  const cameraModeRef = useRef<CameraMode>('overhead');
  cameraModeRef.current = cameraMode;
  const cameraModeBySlotRef = useRef<{ p1: CameraMode; p2: CameraMode }>({
    p1: 'overhead',
    p2: 'overhead',
  });
  const [flippedOverhead, setFlippedOverhead] = useState<boolean>(false);
  const flippedOverheadRef = useRef<boolean>(false);
  flippedOverheadRef.current = flippedOverhead;
  // Auto-flip Away/Blue (p2) so Blue plays Left -> Right on their own screen while Orange plays Left -> Right on theirs!
  const flippedOverheadBySlotRef = useRef<{ p1: boolean; p2: boolean }>({
    p1: false,
    p2: true,
  });
  const guestSignalHandledRef = useRef<string | null>(null);
  const queueAgainActionRef = useRef<(() => void) | null>(null);
  const backToMenuActionRef = useRef<(() => void) | null>(null);
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const isFullscreenRef = useRef<boolean>(false);
  isFullscreenRef.current = isFullscreen;
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState<boolean>(false);
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedQr, setCopiedQr] = useState<boolean>(false);

  const [localReady, setLocalReady] = useState<boolean>(false);
  const localReadyRef = useRef<boolean>(false);
  localReadyRef.current = localReady;

  const [hud, setHud] = useState<QueueHudSnapshot>({
    phase: 'READY',
    scoreHome: 0,
    scoreAway: 0,
    matchTimeRemaining: 180,
    overtime: false,
    countdownInt: 0,
    startFlash: false,
    goalBanner: false,
    lastScorer: null,
    deadlockCount: null,
    idleCountdown: null,
    homeName: 'PLAYER 1',
    awayName: 'PLAYER 2',
    homeReady: false,
    awayReady: false,
    phoneLinked: false,
  });

  // Refs for networking & 3D scene
  const arenaWrapRef = useRef<HTMLDivElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SoccerArenaSceneController | null>(null);
  const hostRef = useRef<ArenaWirelessHost | null>(null);
  const hostStatusRef = useRef<WirelessHostStatus | null>(null);
  const guestCtrlRef = useRef<PhoneControllerClient | null>(null);
  const guestSpecRef = useRef<SpectatorClient | null>(null);
  const guestLobbyRef = useRef<LobbySnapshot | null>(null);
  const guestFrameRef = useRef<SpectatorStateSnapshot | null>(null);
  const guestInterpRef = useRef<SnapshotInterpolator>(new SnapshotInterpolator());
  const hostMatchRef = useRef<MatchState | null>(null);
  const hostSumoRef = useRef<SumoMatchState | null>(null);
  const hostRemoteDrivesRef = useRef<Partial<Record<PlayerSlot, DriveInput>>>({});
  const hostTeamNamesRef = useRef<{ home: string; away: string }>({ home: 'PLAYER 1', away: 'PLAYER 2' });
  const hostLastLobbyPhaseRef = useRef<MatchPhase>('READY');
  const guestSeenOpponentRef = useRef<boolean>(false);
  const hostSeenGuestRef = useRef<boolean>(false);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const stepHostPhysicsRef = useRef<((now: number, render3D: boolean) => void) | null>(null);
  const lastBgStepAtRef = useRef<number>(0);

  const bodyHex = resolveRobotHex(bodyColor);
  const armHex = resolveRobotHex(armColor);
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;
  const bodyHexRef = useRef(bodyHex);
  bodyHexRef.current = bodyHex;
  const armHexRef = useRef(armHex);
  armHexRef.current = armHex;

  // Persist user preferences (including keyboard-exclusive keybinds!)
  useEffect(() => {
    saveQueuePrefs({
      name: playerName,
      bodyColor: bodyHex,
      armColor: armHex,
      hasCustomColor,
      controlMode,
      invertSteer,
      customKeybinds,
    });
  }, [playerName, bodyHex, armHex, hasCustomColor, controlMode, invertSteer, customKeybinds]);

  // Compute active keyboard bindings for visual side (visually on LEFT => D Forward; visually on RIGHT => A Forward!)
  const getActiveBindings = useCallback((side: 'home' | 'away'): KeyboardBindings => {
    if (customKeybindsRef.current) return customKeybindsRef.current;
    const visuallyOnRight =
      (side === 'away' && !flippedOverheadRef.current) ||
      (side === 'home' && flippedOverheadRef.current);
    return visuallyOnRight ? RIGHT_SIDE_DEFAULT_BINDS : LEFT_SIDE_DEFAULT_BINDS;
  }, []);

  const destroyPreQueueHost = useCallback(() => {
    preQueueHostRef.current?.destroy();
    preQueueHostRef.current = null;
    setPreQueueRoomCode('');
    setPreQueueQrUrl('');
    setPreQueuePhoneConnected(false);
    preQueuePhoneConnectedRef.current = false;
  }, []);

  const cleanupNetwork = useCallback(
    (preservePreQueue = false) => {
      queueClientRef.current?.cancel();
      queueClientRef.current = null;
      hostRef.current?.destroy();
      hostRef.current = null;
      hostStatusRef.current = null;
      guestCtrlRef.current?.disconnect();
      guestCtrlRef.current = null;
      guestSpecRef.current?.disconnect();
      guestSpecRef.current = null;
      if (authWsRef.current) {
        try {
          authWsRef.current.close();
        } catch {
          // ignore
        }
        authWsRef.current = null;
      }
      setPingMs(null);
      setReadyDeadlineSec(null);
      setReconnectingSec(null);
      guestLobbyRef.current = null;
      guestFrameRef.current = null;
      guestInterpRef.current.reset();
      hostMatchRef.current = null;
      hostSumoRef.current = null;
      hostRemoteDrivesRef.current = {};
      hostSeenGuestRef.current = false;
      guestSeenOpponentRef.current = false;
      cameraModeBySlotRef.current = { p1: 'overhead', p2: 'overhead' };
      flippedOverheadBySlotRef.current = { p1: false, p2: true };
      guestSignalHandledRef.current = null;
      setCameraMode('overhead');
      cameraModeRef.current = 'overhead';
      setFlippedOverhead(false);
      flippedOverheadRef.current = false;
      if (!preservePreQueue) {
        destroyPreQueueHost();
      }
      setOpponentDisconnected(false);
      setLocalReady(false);
      localReadyRef.current = false;
      setQrModalOpen(false);
      setSettingsOpen(false);
      setLeaveConfirmOpen(false);
      setCapturingAction(null);
    },
    [destroyPreQueueHost],
  );

  useEffect(() => {
    return () => {
      cleanupNetwork(false);
    };
  }, [cleanupNetwork]);

  // ============================================================================
  // KEYBIND CAPTURE LISTENER (Exclusive to PC Keyboard!)
  // ============================================================================
  useEffect(() => {
    if (!capturingAction) return;
    const onCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingAction(null);
        return;
      }
      const side = matchInfoRef.current?.side ?? 'home';
      const base: KeyboardBindings = { ...getActiveBindings(side) };
      base[capturingAction] = e.code;
      setCustomKeybinds(base);
      customKeybindsRef.current = base;
      setCapturingAction(null);
    };
    window.addEventListener('keydown', onCapture, true);
    return () => window.removeEventListener('keydown', onCapture, true);
  }, [capturingAction, getActiveBindings]);

  // Helper: spin up a Pre-Queue Phone Standby Host (used both in Setup AND for seamless zero-rescan Queue Again!)
  const createStandbyPreQueueHost = useCallback(() => {
    const cleanName = playerNameRef.current.trim().toUpperCase().slice(0, 12) || 'PLAYER';
    const host = createArenaWirelessHost({
      initialMode: '2p-1v1',
      initialTeamNames: { home: cleanName, away: 'QUEUE' },
      initialMatchPhase: 'READY',
      onStatus: (status) => {
        const linked = Boolean(status.connectedSlots.p1);
        setPreQueuePhoneConnected(linked);
        preQueuePhoneConnectedRef.current = linked;
        const prof = status.profiles.p1;
        if (linked && prof) {
          const pName = prof.playerName.trim().toUpperCase().slice(0, 12);
          if (pName && !/^PLAYER\s*1$/i.test(pName) && !playerNameRef.current.trim()) {
            setPlayerName(pName);
          }
          if (prof.bodyColor) {
            setBodyColor(prof.bodyColor);
            setHasCustomColor(true);
          }
          if (prof.armColor) {
            setArmColor(prof.armColor);
            setHasCustomColor(true);
          }
        }
      },
      onProfileChange: (prof) => {
        if (prof.slot !== 'p1') return;
        const pName = prof.playerName.trim().toUpperCase().slice(0, 12);
        if (pName && !/^PLAYER\s*1$/i.test(pName)) {
          setPlayerName(pName);
        }
        if (prof.bodyColor) {
          setBodyColor(prof.bodyColor);
          setHasCustomColor(true);
        }
        if (prof.armColor) {
          setArmColor(prof.armColor);
          setHasCustomColor(true);
        }
      },
      onDrive: () => {},
      onAction: () => {},
    });

    preQueueHostRef.current = host;
    setPreQueueRoomCode(host.roomCode);
    host.updateLobbyMeta('2p-1v1', { home: cleanName, away: 'QUEUE' }, 'READY', {
      waitingForOpponent: true,
      roomLabel: '1v1 PVP Online Standby',
      allowPlayerPause: false,
      tournamentStarted: false,
      isQueueMatch: true,
    });

    const url = buildRoomJoinUrl(host.roomCode, '2p-1v1', {
      side: 'home',
      teamName: cleanName,
    });
    void QRCode.toDataURL(url, {
      width: 220,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then(setPreQueueQrUrl);
    return host;
  }, []);

  // ============================================================================
  // PRE-QUEUE PHONE CONTROLLER PAIRING HOST (When "Phone Controller" selected in Setup)
  // ============================================================================
  useEffect(() => {
    if (stage !== 'setup' || inputMode !== 'phone') {
      if (stage === 'setup') {
        destroyPreQueueHost();
      }
      return;
    }
    if (preQueueHostRef.current) return;
    createStandbyPreQueueHost();
  }, [stage, inputMode, destroyPreQueueHost, createStandbyPreQueueHost]);

  // Helper: read current keyboard input as DriveInput (Side-Aware defaults + Custom Keybindings + Finite Boost!)
  const readLocalDriveInput = useCallback((): { drive: DriveInput; active: boolean } => {
    const keys = keysPressedRef.current;
    const side = matchInfoRef.current?.side ?? 'home';
    const mode = controlModeRef.current;
    const binds = getActiveBindings(side);
    const hasCustom = customKeybindsRef.current !== null;

    let throttle = 0;
    let turn = 0;

    if (mode === 'arcade') {
      // 360° Arcade: screen-relative directions (D moves right for Left side, A moves left for Right side!)
      const up = keys.has('KeyW') || keys.has('ArrowUp');
      const down = keys.has('KeyS') || keys.has('ArrowDown');
      const left = keys.has('KeyA') || keys.has('ArrowLeft');
      const right = keys.has('KeyD') || keys.has('ArrowRight');
      throttle = (up ? 1 : 0) - (down ? 1 : 0);
      turn = (left ? 1 : 0) - (right ? 1 : 0);
    } else {
      // Car Steering:
      // Visually on LEFT (Home normal OR Away flipped): D / ArrowRight = Forward, W / ArrowUp = Steer Left
      // Visually on RIGHT (Away normal OR Home flipped): A / ArrowLeft = Forward, S / ArrowDown = Steer Left
      const visuallyOnRight =
        (side === 'away' && !flippedOverheadRef.current) ||
        (side === 'home' && flippedOverheadRef.current);
      const fwd =
        keys.has(binds.forward) ||
        (!hasCustom && (visuallyOnRight ? keys.has('ArrowLeft') : keys.has('ArrowRight')));
      const rev =
        keys.has(binds.reverse) ||
        (!hasCustom && (visuallyOnRight ? keys.has('ArrowRight') : keys.has('ArrowLeft')));
      const sLeft =
        keys.has(binds.steerLeft) ||
        (!hasCustom && (visuallyOnRight ? keys.has('ArrowDown') : keys.has('ArrowUp')));
      const sRight =
        keys.has(binds.steerRight) ||
        (!hasCustom && (visuallyOnRight ? keys.has('ArrowUp') : keys.has('ArrowDown')));

      throttle = (fwd ? 1 : 0) - (rev ? 1 : 0);
      turn = (sLeft ? 1 : 0) - (sRight ? 1 : 0);
      if (invertSteerRef.current) {
        turn = -turn;
      }
    }

    const td = touchDriveRef.current;
    let outMode: 'car' | 'arcade' = mode;
    if (td.active) {
      throttle = td.throttle;
      turn = td.turn;
      outMode = td.mode;
    }

    const active = Math.abs(throttle) > 0.01 || Math.abs(turn) > 0.01;
    // Strict finite boost: ONLY boost when boostEnergy > 0.5% (NEVER unlimited!)
    const wantsBoost = boostHeldRef.current || touchBoostRef.current;
    const canBoost = wantsBoost && boostEnergyRef.current > 0.5 && active;
    const speedLevel = canBoost
      ? BOOST_SPEED_LEVEL
      : SPEED_PRESET_LEVEL[speedPresetRef.current];

    return {
      drive: {
        throttle,
        turn,
        speedLevel,
        controlMode: outMode,
      },
      active,
    };
  }, [getActiveBindings]);

  // Build snapshot from Host's MatchState
  const buildHostSnapshot = useCallback((m: MatchState, roomCode: string): SpectatorStateSnapshot => {
    const sm = hostSumoRef.current;
    return {
      roomCode,
      gameType: isSumo ? 'sumo' : 'soccer',
      ...(isSumo && sm
        ? {
            sumoPhase: sm.phase,
            sumoP1Ready: sm.p1Ready,
            sumoP2Ready: sm.p2Ready,
            sumoRoundNumber: sm.roundNumber,
          }
        : {}),
      mode: '2p-1v1',
      phase: m.phase,
      scoreHome: m.scoreHome,
      scoreAway: m.scoreAway,
      matchTimeRemaining: m.matchTimeRemaining,
      overtime: m.overtime,
      targetScore: m.targetScore,
      teamNames: { ...hostTeamNamesRef.current },
      arenaBackdrop: m.arenaBackdrop,
      lastScorer: m.lastScorer,
      goalBannerTimer: m.goalBannerTimer,
      countdownTimer: m.countdownTimer,
      startFlashTimer: m.startFlashTimer,
      deadlockCount: m.deadlockCount,
      idleCountdown: m.idleCountdown,
      ball: {
        x: m.ball.x,
        z: m.ball.z,
        vx: m.ball.vx,
        vz: m.ball.vz,
        radius: m.ball.radius,
      },
      robots: m.robots
        .filter((r) => !r.hidden)
        .map((r) => ({
          id: r.id,
          slot: r.slot,
          team: r.team,
          color: r.color,
          armColor: r.armColor,
          playerName: r.playerName,
          isReady: r.isReady,
          x: r.x,
          z: r.z,
          heading: r.heading,
          wheelAngleLeft: r.wheelAngleLeft,
          wheelAngleRight: r.wheelAngleRight,
        })),
    };
  }, [isSumo]);

  // Helper: broadcast authoritative Queue Lobby metadata (including per-slot camera mode, flipped POV & isQueueMatch)
  const syncHostLobbyMeta = useCallback(
    (phase: MatchPhase, guestQueueSignal?: 'queue_again' | 'queue_menu' | null) => {
      hostRef.current?.updateLobbyMeta('2p-1v1', hostTeamNamesRef.current, phase, {
        waitingForOpponent: false,
        roomLabel: isSumo ? '1v1 E-Sumo PVP Online' : '1v1 PVP Online Match',
        allowPlayerPause: false,
        tournamentStarted: true,
        isQueueMatch: true,
        cameraMode: cameraModeBySlotRef.current.p1,
        cameraModeBySlot: { ...cameraModeBySlotRef.current },
        flippedOverhead: flippedOverheadBySlotRef.current.p1,
        flippedOverheadBySlot: { ...flippedOverheadBySlotRef.current },
        ...(guestQueueSignal !== undefined ? { guestQueueSignal } : {}),
      });
    },
    [],
  );

  // Live profile sync when player changes colors or name in Setup or Settings (works for Host, Guest Keyboard, AND Guest Phone mode!)
  const syncMyProfileLive = useCallback(
    (nextName: string, nextBody: string, nextArm: string) => {
      const mInfo = matchInfoRef.current;
      const resolvedBody = resolveRobotHex(nextBody);
      const resolvedArm = resolveRobotHex(nextArm);
      bodyHexRef.current = resolvedBody;
      armHexRef.current = resolvedArm;

      if (!mInfo) {
        const cleanSetupName = nextName.trim().toUpperCase().slice(0, 12) || 'PLAYER';
        preQueueHostRef.current?.updateHostProfile({
          slot: 'p1',
          playerName: cleanSetupName,
          teamName: cleanSetupName,
          bodyColor: resolvedBody,
          armColor: resolvedArm,
        });
        return;
      }

      const cleanName =
        nextName.trim().toUpperCase().slice(0, 12) || (mInfo.side === 'home' ? 'PLAYER 1' : 'PLAYER 2');

      if (mInfo.role === 'host') {
        hostTeamNamesRef.current = { ...hostTeamNamesRef.current, home: cleanName };
        if (hostMatchRef.current) {
          setRobotColors(hostMatchRef.current, 'p1', resolvedBody, resolvedArm, cleanName);
          if (hostRef.current) {
            hostRef.current.updateHostProfile({
              slot: 'p1',
              playerName: cleanName,
              teamName: cleanName,
              bodyColor: resolvedBody,
              armColor: resolvedArm,
            });
            hostRef.current.broadcastSpectatorFrame(
              buildHostSnapshot(hostMatchRef.current, hostRef.current.roomCode),
            );
          }
        }
      } else if (guestCtrlRef.current) {
        guestCtrlRef.current.updateProfile({
          slot: 'p2',
          playerName: cleanName,
          teamName: cleanName,
          bodyColor: resolvedBody,
          armColor: resolvedArm,
        });
      } else if (guestSpecRef.current) {
        guestSpecRef.current.updateSlotProfile({
          slot: 'p2',
          playerName: cleanName,
          teamName: cleanName,
          bodyColor: resolvedBody,
          armColor: resolvedArm,
        });
      }
    },
    [buildHostSnapshot],
  );

  // Start Queueing!
  const startQueue = useCallback(
    (overrideName?: string, forceKeepPreQueue = true) => {
      const clean = (overrideName ?? playerNameRef.current).trim().toUpperCase().slice(0, 12);
      if (!clean) {
        setNameError('Please enter your player name first.');
        return;
      }
      if (inputModeRef.current === 'phone' && forceKeepPreQueue && !preQueuePhoneConnectedRef.current && stage === 'setup') {
        setNameError('Connect your phone controller via QR first to queue in Phone mode.');
        return;
      }
      unlockAudio();
      const usingPreQueuePhone =
        inputModeRef.current === 'phone' && forceKeepPreQueue && Boolean(preQueueHostRef.current);
      cleanupNetwork(usingPreQueuePhone);
      setNameError('');
      setPlayerName(clean);
      setQueueSeconds(0);
      setQueueOnline(false);
      setQueueStatusText('Connecting to matchmaking…');
      setMatchInfo(null);
      setStage('queueing');

      const qClient = connectMatchmakingQueue({
        playerName: clean,
        bodyColor: bodyHexRef.current,
        armColor: armHexRef.current,
        queueId: isSumo ? '__sumo_queue__' : undefined,
        onConnected: () => {
          setQueueOnline(true);
          setQueueStatusText('Waiting for another player in queue…');
        },
        onStatus: (waitingCount) => {
          setQueueOnline(true);
          setQueueStatusText(
            waitingCount <= 1
              ? 'Waiting for an opponent to join queue…'
              : `${waitingCount} players in queue — pairing now…`,
          );
        },
        onDisconnected: (reason) => {
          setQueueOnline(false);
          setQueueStatusText(reason || 'Reconnecting to matchmaking…');
        },
        onMatchFound: (pkt) => {
          queueClientRef.current = null;
          if (pkt.side === 'away' && !hasCustomColor) {
            setBodyColor('#38BDF8');
            setArmColor('#38BDF8');
          }
          // Auto-flip Away/Blue POV so Blue plays Left -> Right just like Orange plays Left -> Right!
          const initFlipped = pkt.side === 'away';
          flippedOverheadRef.current = initFlipped;
          setFlippedOverhead(initFlipped);
          flippedOverheadBySlotRef.current = { p1: false, p2: true };
          setMatchInfo(pkt);
          matchInfoRef.current = pkt;
          setVsCountdown(3);
          setHud((prev) => ({
            ...prev,
            phase: 'READY',
            scoreHome: 0,
            scoreAway: 0,
            matchTimeRemaining: 180,
            overtime: false,
            homeName: pkt.homeName,
            awayName: pkt.awayName,
            homeReady: false,
            awayReady: false,
            phoneLinked: false,
          }));
          setStage('vs_intro');
          playOpponentArrived();

          // If player queued with a paired Phone Controller, silently auto-transfer their phone into the live match room!
          const preHost = preQueueHostRef.current;
          if (preHost && preQueuePhoneConnectedRef.current) {
            const targetSlot: PlayerSlot = pkt.side === 'away' ? 'p2' : 'p1';
            const delayMs = pkt.role === 'host' ? 280 : 720;
            window.setTimeout(() => {
              preHost.transferSlot('p1', pkt.roomCode, targetSlot, '2p-1v1', '', {
                silentDirectSwitch: true,
              });
              window.setTimeout(() => {
                if (preQueueHostRef.current === preHost) {
                  destroyPreQueueHost();
                }
              }, 950);
            }, delayMs);
          } else {
            destroyPreQueueHost();
          }
        },
      });
      queueClientRef.current = qClient;
    },
    [cleanupNetwork, destroyPreQueueHost, hasCustomColor, stage],
  );

  const handleSetupSubmit = (e: FormEvent) => {
    e.preventDefault();
    startQueue(playerName, true);
  };

  // Queue elapsed timer (ticks every 1s while queueing)
  useEffect(() => {
    if (stage !== 'queueing') return;
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setQueueSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [stage]);

  // VS Intro 3-second countdown -> automatically enters Arena!
  useEffect(() => {
    if (stage !== 'vs_intro' || !matchInfo) return;
    setVsCountdown(3);
    const t1 = window.setTimeout(() => setVsCountdown(2), 950);
    const t2 = window.setTimeout(() => setVsCountdown(1), 1900);
    const t3 = window.setTimeout(() => {
      setStage('arena');
    }, 2850);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [stage, matchInfo]);

  // Generate in-game Phone Controller QR URL whenever matchInfo is active (for mid-game connect/reconnect!)
  useEffect(() => {
    if (!matchInfo) {
      setQrDataUrl('');
      return;
    }
    const myName = matchInfo.side === 'home' ? matchInfo.homeName : matchInfo.awayName;
    const joinUrl = buildRoomJoinUrl(matchInfo.roomCode, '2p-1v1', {
      side: matchInfo.side,
      teamName: myName,
    });
    void QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then(setQrDataUrl);
  }, [matchInfo]);

  // ============================================================================
  // SERVER-AUTHORITATIVE 1V1 CLIENT (Cloudflare Public Web — zero cross-player freeze!)
  // ============================================================================
  useEffect(() => {
    if (!matchInfo || isLanRelayActive() || isSumo) return;
    if (stage !== 'vs_intro' && stage !== 'arena') return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let driveTimer: number | null = null;
    let lastDriveSig = '';

    const openAuthWs = () => {
      if (cancelled) return;
      const wsUrl = `${getActiveRelayWsBase()}/ws/room/${matchInfo.roomCode}?auth=1v1&side=${matchInfo.side}`;
      const ws = new WebSocket(wsUrl);
      authWsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        ws.send(
          JSON.stringify({
            kind: 'init',
            homeName: matchInfo.homeName,
            awayName: matchInfo.awayName,
            homeBodyColor: matchInfo.homeBodyColor,
            homeArmColor: matchInfo.homeArmColor,
            awayBodyColor: matchInfo.awayBodyColor,
            awayArmColor: matchInfo.awayArmColor,
          }),
        );
        ws.send(
          JSON.stringify({
            kind: 'view',
            flippedOverhead: flippedOverheadRef.current,
            cameraMode: cameraModeRef.current,
          }),
        );
        ws.send(JSON.stringify({ kind: 'ready', ready: localReadyRef.current }));
        ws.send(JSON.stringify({ kind: 'ping', t: performance.now() }));
      };

      ws.onmessage = (ev) => {
        if (cancelled || typeof ev.data !== 'string') return;
        let pkt: {
          kind?: string;
          t?: number;
          frame?: SpectatorStateSnapshot;
          secondsLeft?: number;
          side?: 'home' | 'away';
        };
        try {
          pkt = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (pkt.kind === 'pong' && typeof pkt.t === 'number') {
          setPingMs(Math.max(1, Math.round(performance.now() - pkt.t)));
          return;
        }
        if (pkt.kind === 'auth_frame' && pkt.frame) {
          guestFrameRef.current = pkt.frame;
          guestInterpRef.current.push(pkt.frame, performance.now());
          if (pkt.frame.phase !== 'READY') {
            setReadyDeadlineSec(null);
          }
          return;
        }
        if (pkt.kind === 'ready_countdown' && typeof pkt.secondsLeft === 'number') {
          setReadyDeadlineSec(pkt.secondsLeft);
          return;
        }
        if (pkt.kind === 'ready_timeout') {
          setReadyDeadlineSec(null);
          backToMenuActionRef.current?.();
          return;
        }
        if (pkt.kind === 'opponent_reconnecting' && pkt.side && pkt.side !== matchInfo.side) {
          setReconnectingSec(pkt.secondsLeft ?? 15);
          return;
        }
        if (pkt.kind === 'opponent_reconnected' && pkt.side && pkt.side !== matchInfo.side) {
          setReconnectingSec(null);
          setOpponentDisconnected(false);
          return;
        }
        if (pkt.kind === 'opponent_forfeit' && pkt.side && pkt.side !== matchInfo.side) {
          setReconnectingSec(null);
          setOpponentDisconnected(true);
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        if (guestFrameRef.current?.phase !== 'GAME_OVER') {
          reconnectTimer = window.setTimeout(openAuthWs, 1200);
        }
      };
    };

    openAuthWs();

    pingTimer = window.setInterval(() => {
      const ws = authWsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ kind: 'ping', t: performance.now() }));
      }
    }, 2000);

    driveTimer = window.setInterval(() => {
      const ws = authWsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const phoneSlot = hostStatusRef.current?.connectedSlots.p1 ? hostRemoteDrivesRef.current.p1 : null;
      const drive = phoneSlot ?? readLocalDriveInput().drive;
      const sig = `${drive.throttle}|${drive.turn}|${drive.speedLevel}|${drive.controlMode}`;
      if (sig === lastDriveSig && drive.throttle === 0 && drive.turn === 0) return;
      lastDriveSig = sig;
      ws.send(
        JSON.stringify({
          kind: 'drive',
          throttle: drive.throttle,
          turn: drive.turn,
          speedLevel: drive.speedLevel,
          controlMode: drive.controlMode,
        }),
      );
    }, 16);

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (driveTimer !== null) window.clearInterval(driveTimer);
      if (authWsRef.current) {
        try {
          authWsRef.current.close();
        } catch {
          // ignore
        }
        authWsRef.current = null;
      }
    };
  }, [matchInfo, stage, readLocalDriveInput]);

  useEffect(() => {
    const ws = authWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          kind: 'view',
          flippedOverhead,
          cameraMode,
        }),
      );
    }
  }, [flippedOverhead, cameraMode]);

  // ============================================================================
  // HOST NETWORKING (Starts immediately on match_found so Guest connects during VS splash!)
  // ============================================================================
  useEffect(() => {
    if (!matchInfo || matchInfo.role !== 'host') return;
    if (stage !== 'vs_intro' && stage !== 'arena') return;
    if (hostRef.current && hostRef.current.roomCode === matchInfo.roomCode) return;

    const m = createInitialMatchState(
      '2p-1v1',
      DEFAULT_SPEED_LEVEL,
      pickArenaBackdropFromSeed(matchInfo.roomCode),
    );
    setTargetScore(m, targetScore);
    m.phase = 'READY';
    setRobotColors(m, 'p1', matchInfo.homeBodyColor, matchInfo.homeArmColor, matchInfo.homeName);
    setRobotColors(m, 'p2', matchInfo.awayBodyColor, matchInfo.awayArmColor, matchInfo.awayName);
    hostMatchRef.current = m;
    if (isSumo) {
      const sm = createInitialSumoMatch({
        playMode: '1v1-local',
        difficulty: 'medium',
        targetWins: targetScore,
      });
      sm.phase = 'POSITIONING';
      sm.p1Ready = false;
      sm.p2Ready = false;
      sm.bots[0].name = matchInfo.homeName;
      sm.bots[1].name = matchInfo.awayName;
      hostSumoRef.current = sm;
    } else {
      hostSumoRef.current = null;
    }
    hostTeamNamesRef.current = { home: matchInfo.homeName, away: matchInfo.awayName };
    hostLastLobbyPhaseRef.current = 'READY';
    hostRemoteDrivesRef.current = {};
    hostSeenGuestRef.current = false;

    const checkAndStartCountdown = () => {
      const curMatch = hostMatchRef.current;
      const st = hostStatusRef.current;
      if (!curMatch || curMatch.phase !== 'READY') return;
      const p1Phone = Boolean(st?.connectedSlots.p1);
      const p2Conn = Boolean(st?.connectedSlots.p2);
      const homeRdy = p1Phone ? Boolean(st?.readySlots.p1) : localReadyRef.current;
      const awayRdy = p2Conn && Boolean(st?.readySlots.p2);
      if (curMatch.robots[0]) curMatch.robots[0].isReady = homeRdy;
      if (curMatch.robots[1]) curMatch.robots[1].isReady = awayRdy;
      if (isSumo && hostSumoRef.current) {
        hostSumoRef.current.p1Ready = homeRdy;
        hostSumoRef.current.p2Ready = awayRdy;
        return;
      }
      if (homeRdy && awayRdy) {
        startCountdownInPlace(curMatch);
        hostLastLobbyPhaseRef.current = 'COUNTDOWN';
        syncHostLobbyMeta('COUNTDOWN');
      }
    };

    const host = createArenaWirelessHost({
      roomCode: matchInfo.roomCode,
      initialMode: '2p-1v1',
      initialTeamNames: { home: matchInfo.homeName, away: matchInfo.awayName },
      initialMatchPhase: 'READY',
      onStatus: (status) => {
        hostStatusRef.current = status;
        if (status.connectedSlots.p2) {
          hostSeenGuestRef.current = true;
          setOpponentDisconnected(false);
        } else if (hostSeenGuestRef.current && hostMatchRef.current?.phase !== 'GAME_OVER') {
          window.setTimeout(() => {
            if (
              hostStatusRef.current &&
              !hostStatusRef.current.connectedSlots.p2 &&
              hostMatchRef.current &&
              hostMatchRef.current.phase !== 'GAME_OVER'
            ) {
              setOpponentDisconnected(true);
            }
          }, 120_000);
        }
        if (!status.connectedSlots.p1) {
          delete hostRemoteDrivesRef.current.p1;
        }
        if (!status.connectedSlots.p2) {
          delete hostRemoteDrivesRef.current.p2;
        }
        checkAndStartCountdown();
      },
      onProfileChange: (prof) => {
        const curMatch = hostMatchRef.current;
        if (!curMatch) return;
        const cleanName = prof.playerName.trim().toUpperCase().slice(0, 12);
        setRobotColors(curMatch, prof.slot, prof.bodyColor, prof.armColor, cleanName || undefined);
        if (cleanName) {
          if (prof.slot === 'p1') {
            hostTeamNamesRef.current = { ...hostTeamNamesRef.current, home: cleanName };
            setBodyColor(prof.bodyColor);
            setArmColor(prof.armColor);
          } else if (prof.slot === 'p2') {
            hostTeamNamesRef.current = { ...hostTeamNamesRef.current, away: cleanName };
          }
        }
        if (hostRef.current) {
          hostRef.current.broadcastSpectatorFrame(
            buildHostSnapshot(curMatch, hostRef.current.roomCode),
          );
        }
      },
      onDrive: (pkt) => {
        hostRemoteDrivesRef.current[pkt.slot] = {
          throttle: pkt.throttle,
          turn: pkt.turn,
          speedLevel: pkt.speedLevel,
          controlMode: pkt.controlMode === 'arcade' ? 'arcade' : 'car',
        };
        if (document.hidden) {
          const now = performance.now();
          if (now - lastBgStepAtRef.current >= 22) {
            lastBgStepAtRef.current = now;
            stepHostPhysicsRef.current?.(now, false);
          }
        }
      },
      onAction: (pkt) => {
        if (pkt.action === 'camera') {
          const targetSlot: 'p1' | 'p2' = pkt.slot === 'p2' ? 'p2' : 'p1';
          const nextCam: CameraMode =
            pkt.payload === 'overhead' || pkt.payload === 'top' || pkt.payload === 'chase'
              ? pkt.payload
              : nextCameraMode(cameraModeBySlotRef.current[targetSlot]);
          cameraModeBySlotRef.current = {
            ...cameraModeBySlotRef.current,
            [targetSlot]: nextCam,
          };
          if (targetSlot === 'p1') {
            setCameraMode(nextCam);
            cameraModeRef.current = nextCam;
          }
          syncHostLobbyMeta(hostMatchRef.current?.phase ?? 'READY');
          return;
        }
        if (pkt.action === 'flip_camera') {
          const targetSlot: 'p1' | 'p2' = pkt.slot === 'p2' ? 'p2' : 'p1';
          const nextFlip = !flippedOverheadBySlotRef.current[targetSlot];
          flippedOverheadBySlotRef.current = {
            ...flippedOverheadBySlotRef.current,
            [targetSlot]: nextFlip,
          };
          if (targetSlot === 'p1') {
            setFlippedOverhead(nextFlip);
            flippedOverheadRef.current = nextFlip;
          }
          syncHostLobbyMeta(hostMatchRef.current?.phase ?? 'READY');
          return;
        }
        if (pkt.action === 'queue_transfer_p2' && pkt.payload) {
          // Guest PC spun up a fresh standby Pre-Queue host -> silently transfer Guest's phone into it (zero re-scan!)
          hostRef.current?.transferSlot('p2', pkt.payload, 'p1', '2p-1v1', 'Returning to Queue…', {
            silentDirectSwitch: true,
          });
          return;
        }
        if (pkt.action === 'queue_again') {
          if (pkt.slot === 'p2') {
            syncHostLobbyMeta(hostMatchRef.current?.phase ?? 'GAME_OVER', 'queue_again');
          } else {
            queueAgainActionRef.current?.();
          }
          return;
        }
        if (pkt.action === 'queue_menu') {
          if (pkt.slot === 'p2') {
            syncHostLobbyMeta(hostMatchRef.current?.phase ?? 'GAME_OVER', 'queue_menu');
          } else {
            backToMenuActionRef.current?.();
          }
        }
      },
    });

    hostRef.current = host;
    syncHostLobbyMeta('READY', null);
    host.broadcastSpectatorFrame(buildHostSnapshot(m, host.roomCode));
  }, [matchInfo, stage, buildHostSnapshot, syncHostLobbyMeta]);

  // Host local READY toggle -> update match & check countdown
  useEffect(() => {
    if (!matchInfo || matchInfo.role !== 'host') return;
    const m = hostMatchRef.current;
    const st = hostStatusRef.current;
    if (!m || m.phase !== 'READY') return;
    const p1Phone = Boolean(st?.connectedSlots.p1);
    const homeRdy = p1Phone ? Boolean(st?.readySlots.p1) : localReady;
    const awayRdy = Boolean(st?.connectedSlots.p2 && st?.readySlots.p2);
    if (m.robots[0]) m.robots[0].isReady = homeRdy;
    if (m.robots[1]) m.robots[1].isReady = awayRdy;
    if (isSumo && hostSumoRef.current) {
      hostSumoRef.current.p1Ready = homeRdy;
      hostSumoRef.current.p2Ready = awayRdy;
      return;
    }
    if (homeRdy && awayRdy) {
      startCountdownInPlace(m);
      hostLastLobbyPhaseRef.current = 'COUNTDOWN';
      syncHostLobbyMeta('COUNTDOWN');
    }
  }, [isSumo, localReady, matchInfo, syncHostLobbyMeta]);

  // ============================================================================
  // GUEST NETWORKING (Keyboard Controller mode vs Phone QR Spectator mode)
  // ============================================================================
  useEffect(() => {
    if (!matchInfo || matchInfo.role !== 'guest') return;
    if (stage !== 'vs_intro' && stage !== 'arena') return;

    guestCtrlRef.current?.disconnect();
    guestCtrlRef.current = null;
    guestSpecRef.current?.disconnect();
    guestSpecRef.current = null;

    let cancelled = false;
    let retryTimer: number | null = null;

    const handleIncomingFrame = (frame: SpectatorStateSnapshot) => {
      if (cancelled) return;
      guestFrameRef.current = frame;
      guestInterpRef.current.push(frame, performance.now());
      guestSeenOpponentRef.current = true;
      setOpponentDisconnected((prev) => (prev ? false : prev));
    };

    const handleIncomingLobby = (snap: LobbySnapshot) => {
      if (cancelled) return;
      guestLobbyRef.current = snap;
      const p2 = snap.slots.p2;
      if (p2) {
        setLocalReady(Boolean(p2.ready));
        if (p2.bodyColor) {
          const nextB = resolveRobotHex(p2.bodyColor);
          if (nextB !== bodyHexRef.current) {
            bodyHexRef.current = nextB;
            setBodyColor(nextB);
          }
        }
        if (p2.armColor) {
          const nextA = resolveRobotHex(p2.armColor);
          if (nextA !== armHexRef.current) {
            armHexRef.current = nextA;
            setArmColor(nextA);
          }
        }
      }
      const nextP2Cam = snap.cameraModeBySlot?.p2;
      if (nextP2Cam && nextP2Cam !== cameraModeRef.current) {
        cameraModeRef.current = nextP2Cam;
        setCameraMode(nextP2Cam);
      }
      const nextP2Flip = snap.flippedOverheadBySlot?.p2;
      if (typeof nextP2Flip === 'boolean' && nextP2Flip !== flippedOverheadRef.current) {
        flippedOverheadRef.current = nextP2Flip;
        setFlippedOverhead(nextP2Flip);
      }
      const sig = snap.guestQueueSignal;
      if (sig && guestSignalHandledRef.current !== `${matchInfo.roomCode}:${sig}`) {
        guestSignalHandledRef.current = `${matchInfo.roomCode}:${sig}`;
        if (sig === 'queue_again') {
          queueAgainActionRef.current?.();
        } else if (sig === 'queue_menu') {
          backToMenuActionRef.current?.();
        }
      }
    };

    const connectGuest = () => {
      if (cancelled) return;
      if (inputMode === 'keyboard') {
        const ctrl = connectPhoneController({
          roomCode: matchInfo.roomCode,
          onLobbyUpdate: handleIncomingLobby,
          onFrame: handleIncomingFrame,
          onStateChange: (st) => {
            if (cancelled) return;
            if (st === 'lobby') {
              ctrl.joinSlot({
                slot: 'p2',
                playerName:
                  playerNameRef.current.trim().toUpperCase().slice(0, 12) || matchInfo.awayName,
                teamName:
                  playerNameRef.current.trim().toUpperCase().slice(0, 12) || matchInfo.awayName,
                bodyColor: bodyHexRef.current,
                armColor: armHexRef.current,
              });
            } else if (st === 'connected') {
              guestSeenOpponentRef.current = true;
              setOpponentDisconnected(false);
            } else if (st === 'disconnected') {
              if (guestFrameRef.current?.phase !== 'GAME_OVER') {
                if (retryTimer === null) {
                  retryTimer = window.setTimeout(() => {
                    retryTimer = null;
                    connectGuest();
                  }, 1200);
                }
              }
            }
          },
        });
        guestCtrlRef.current = ctrl;
      } else {
        // Phone Controller mode: PC spectates live 3D while Guest's Phone holds p2 directly!
        const spec = connectSpectatorClient({
          roomCode: matchInfo.roomCode,
          onLobbyUpdate: handleIncomingLobby,
          onFrame: handleIncomingFrame,
          onStateChange: (st) => {
            if (cancelled) return;
            if (st === 'disconnected' && guestFrameRef.current?.phase !== 'GAME_OVER') {
              if (retryTimer === null) {
                retryTimer = window.setTimeout(() => {
                  retryTimer = null;
                  connectGuest();
                }, 1400);
              }
            }
          },
        });
        guestSpecRef.current = spec;
      }
    };

    const initTimer = window.setTimeout(connectGuest, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      guestCtrlRef.current?.disconnect();
      guestCtrlRef.current = null;
      guestSpecRef.current?.disconnect();
      guestSpecRef.current = null;
      if (authWsRef.current) {
        try {
          authWsRef.current.close();
        } catch {
          // ignore
        }
        authWsRef.current = null;
      }
      setPingMs(null);
      setReadyDeadlineSec(null);
      setReconnectingSec(null);
    };
  }, [matchInfo, stage, inputMode]);

  // ============================================================================
  // KEYBOARD CONTROLS + FINITE BOOST ENERGY BAR + GUEST 30Hz DRIVE STREAM
  // ============================================================================
  const toggleReady = useCallback(() => {
    const mInfo = matchInfoRef.current;
    if (!mInfo) return;
    unlockAudio();
    if (!isLanRelayActive() && !isSumo && authWsRef.current) {
      setLocalReady((prev) => {
        const next = !prev;
        localReadyRef.current = next;
        if (authWsRef.current?.readyState === WebSocket.OPEN) {
          authWsRef.current.send(JSON.stringify({ kind: 'ready', ready: next }));
        }
        playReadyClick(next);
        return next;
      });
      return;
    }
    if (mInfo.role === 'host') {
      if (hostStatusRef.current?.connectedSlots.p1) return;
      setLocalReady((prev) => {
        const next = !prev;
        localReadyRef.current = next;
        playReadyClick(next);
        return next;
      });
    } else if (inputModeRef.current === 'keyboard' && guestCtrlRef.current) {
      setLocalReady((prev) => {
        const next = !prev;
        localReadyRef.current = next;
        guestCtrlRef.current?.setReady(next);
        playReadyClick(next);
        return next;
      });
    }
  }, []);

  useEffect(() => {
    if (stage !== 'arena' || capturingAction) {
      keysPressedRef.current.clear();
      boostHeldRef.current = false;
      setBoostHeld(false);
      return;
    }

    const isBoostCode = (code: string) => {
      const binds = getActiveBindings(matchInfoRef.current?.side ?? 'home');
      if (customKeybindsRef.current) return code === binds.boost;
      return code === binds.boost || code === 'ShiftLeft' || code === 'ShiftRight' || code === 'Space';
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const binds = getActiveBindings(matchInfoRef.current?.side ?? 'home');
      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space' ||
        e.code === binds.boost
      ) {
        e.preventDefault();
      }
      if (isBoostCode(e.code)) {
        boostHeldRef.current = true;
        setBoostHeld(true);
        return;
      }
      if (e.code === 'Digit1') {
        setSpeedPreset('low');
        speedPresetRef.current = 'low';
        return;
      }
      if (e.code === 'Digit2') {
        setSpeedPreset('med');
        speedPresetRef.current = 'med';
        return;
      }
      if (e.code === 'Digit3') {
        setSpeedPreset('high');
        speedPresetRef.current = 'high';
        return;
      }
      if (e.code === binds.ready && !e.repeat && hud.phase === 'READY') {
        toggleReady();
        return;
      }
      keysPressedRef.current.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isBoostCode(e.code)) {
        boostHeldRef.current = false;
        setBoostHeld(false);
        return;
      }
      keysPressedRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysPressedRef.current.clear();
      boostHeldRef.current = false;
      setBoostHeld(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [stage, hud.phase, capturingAction, getActiveBindings, toggleReady]);

  // Strict Finite Boost Energy Bar: drains during BOTH READY and PLAYING (NOT unlimited!), resets to 100% on COUNTDOWN!
  useEffect(() => {
    if (stage !== 'arena') return;
    if (hud.phase === 'COUNTDOWN') {
      boostEnergyRef.current = 100;
      setBoostEnergy(100);
      return;
    }
    let lastT = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;

      // For Host, stay locked to authoritative physics boostEnergy when in host mode
      if (matchInfoRef.current?.role === 'host' && hostMatchRef.current?.robots[0]) {
        const authEnergy = hostMatchRef.current.robots[0].boostEnergy ?? 100;
        boostEnergyRef.current = authEnergy;
        setBoostEnergy(Math.round(authEnergy));
        return;
      }

      const { active } = readLocalDriveInput();
      const prev = boostEnergyRef.current;
      let next = prev;
      if (boostHeldRef.current && active && prev > 0.5) {
        next = Math.max(0, prev - 38 * dt);
      } else if ((!boostHeldRef.current || !active) && prev < 100) {
        next = Math.min(100, prev + 16 * dt);
      }
      boostEnergyRef.current = next;
      if (Math.round(next) !== Math.round(prev)) {
        setBoostEnergy(Math.round(next));
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [stage, hud.phase, readLocalDriveInput]);

  // Guest 30Hz keyboard drive emitter
  useEffect(() => {
    if (stage !== 'arena' || !matchInfo || matchInfo.role !== 'guest' || inputMode !== 'keyboard') {
      return;
    }
    let lastSentSig = '';
    const id = window.setInterval(() => {
      const ctrl = guestCtrlRef.current;
      if (!ctrl) return;
      const { drive, active } = readLocalDriveInput();
      const sig = `${drive.throttle.toFixed(2)}|${drive.turn.toFixed(2)}|${drive.speedLevel}|${active}|${drive.controlMode}`;
      if (active || sig !== lastSentSig) {
        lastSentSig = sig;
        ctrl.sendDrive(drive.throttle, drive.turn, drive.speedLevel, active, drive.controlMode);
      }
    }, 33);
    return () => window.clearInterval(id);
  }, [stage, matchInfo, inputMode, readLocalDriveInput]);

  // ============================================================================
  // 3D ARENA SCENE + PHYSICS LOOP (Mounted when stage === 'arena')
  // ============================================================================
  useEffect(() => {
    const container = canvasWrapRef.current;
    const mInfo = matchInfo;
    if (stage !== 'arena' || !container || !mInfo) return;

    const controller = isSumo
      ? createSumoArenaSceneCompat(container, {
          cameraMode: cameraModeRef.current,
          flippedOverhead: flippedOverheadRef.current,
        })
      : createSoccerArenaScene(container, {
          darkMode: true,
          cameraMode: cameraModeRef.current,
          flippedOverhead: flippedOverheadRef.current,
          onAutoPerfDowngrade: () => {
            setAutoPerfToast(true);
            window.setTimeout(() => setAutoPerfToast(false), 4500);
          },
        });
    controller.setSpectateTarget(mInfo.side === 'away' ? 'p2' : 'p1');
    controller.setFocusMode(isFullscreenRef.current);
    sceneRef.current = controller;

    const ro = new ResizeObserver(() => controller.resize());
    ro.observe(container);
    const resizeTimer = window.setTimeout(() => controller.resize(), 80);

    const guestRenderState = createInitialMatchState('2p-1v1', DEFAULT_SPEED_LEVEL);
    setTargetScore(guestRenderState, targetScore);
    guestRenderState.phase = 'READY';
    setRobotColors(guestRenderState, 'p1', mInfo.homeBodyColor, mInfo.homeArmColor, mInfo.homeName);
    setRobotColors(guestRenderState, 'p2', mInfo.awayBodyColor, mInfo.awayArmColor, mInfo.awayName);

    let rafId = 0;
    let lastTime = performance.now();
    let lastBroadcastAt = 0;
    let lastHudAt = 0;
    let prevPhase: MatchPhase = 'READY';
    let prevCountdown = 0;
    let prevScoreHome = 0;
    let prevScoreAway = 0;
    let prevOvertime = false;
    const framePhysicsEvents: MatchPhysicsEvent[] = [];

    const playSoccerPhysicsAudio = (events?: MatchPhysicsEvent[]) => {
      if (!events || events.length === 0) return;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.type === 'ball_kick') {
          playBallKick(ev.intensity);
        } else if (ev.type === 'wall_hit') {
          playWallHit(ev.intensity, false);
        } else if (ev.type === 'post_hit') {
          playWallHit(ev.intensity, true);
        } else if (ev.type === 'robot_clash') {
          playRobotClash(ev.intensity);
        } else if (ev.type === 'boost_start') {
          playBoostWhoosh();
        } else if (ev.type === 'breakdown') {
          playRobotClash(1.0);
        }
      }
    };

    const triggerAudio = (
      phase: MatchPhase,
      cInt: number,
      sHome: number,
      sAway: number,
      ot: boolean,
    ) => {
      if (phase === 'COUNTDOWN' && cInt > 0 && cInt !== prevCountdown) {
        playCountdownTick(cInt as 1 | 2 | 3);
      }
      if (prevPhase === 'COUNTDOWN' && phase === 'PLAYING') {
        playWhistleStart();
      }
      if (phase !== 'GAME_OVER') {
        if (sHome > prevScoreHome) playGoalHorn('home');
        else if (sAway > prevScoreAway) playGoalHorn('away');
      }
      if (!prevOvertime && ot) {
        playOvertimeSiren();
      }
      if (prevPhase !== 'GAME_OVER' && phase === 'GAME_OVER') {
        const myWon =
          (mInfo.side === 'home' && sHome > sAway) ||
          (mInfo.side === 'away' && sAway > sHome);
        if (myWon) playChampionFanfare();
      }
      prevPhase = phase;
      prevCountdown = cInt;
      prevScoreHome = sHome;
      prevScoreAway = sAway;
      prevOvertime = ot;
    };

    const stepHost = (now: number, render3D: boolean) => {
      const m = hostMatchRef.current;
      if (!m) return;
      const rawDt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.45);
      lastTime = now;
      const subSteps = rawDt > 0.04 ? Math.min(12, Math.ceil(rawDt / 0.025)) : 1;
      const stepDt = rawDt / subSteps;

      const st = hostStatusRef.current;
      const p1PhoneConnected = Boolean(st?.connectedSlots.p1);
      const localInput = readLocalDriveInput().drive;
      const p1Input: DriveInput =
        p1PhoneConnected && hostRemoteDrivesRef.current.p1
          ? hostRemoteDrivesRef.current.p1
          : localInput;
      const p2Input: DriveInput = hostRemoteDrivesRef.current.p2 ?? {
        throttle: 0,
        turn: 0,
        speedLevel: DEFAULT_SPEED_LEVEL,
        controlMode: 'car',
      };

      const remotes: Partial<Record<PlayerSlot, DriveInput>> = {
        p1: p1Input,
        p2: p2Input,
      };

      if (isSumo && hostSumoRef.current) {
        const sm = hostSumoRef.current;
        const p1Rdy = p1PhoneConnected ? Boolean(st?.readySlots.p1) : localReadyRef.current;
        const p2Rdy = Boolean(st?.connectedSlots.p2 && st?.readySlots.p2);
        if (sm.phase === 'POSITIONING') {
          sm.p1Ready = p1Rdy;
          sm.p2Ready = p2Rdy;
        }
        const p1Flip = flippedOverheadBySlotRef.current.p1 && p1Input.controlMode === 'arcade' ? -1 : 1;
        const p2Flip = flippedOverheadBySlotRef.current.p2 && p2Input.controlMode === 'arcade' ? -1 : 1;
        const p1SumoIn: SumoInput = {
          throttle: p1Input.throttle * p1Flip,
          steer: -p1Input.turn * p1Flip,
          boost: p1Input.speedLevel >= 10,
          speedLevel: 9,
          controlMode: p1Input.controlMode === 'car' ? 'car' : 'arcade',
        };
        const p2SumoIn: SumoInput = {
          throttle: p2Input.throttle * p2Flip,
          steer: -p2Input.turn * p2Flip,
          boost: p2Input.speedLevel >= 10,
          speedLevel: 9,
          controlMode: p2Input.controlMode === 'car' ? 'car' : 'arcade',
        };
        const prevSumoPhase = sm.phase;
        const nowSec = now / 1000;
        for (let k = 0; k < subSteps; k++) {
          stepSumoPhysics(sm, p1SumoIn, p2SumoIn, stepDt, nowSec);
        }
        if (prevSumoPhase === 'ROUND_OVER' && sm.phase === 'POSITIONING') {
          sm.p1Ready = false;
          sm.p2Ready = false;
          localReadyRef.current = false;
          setLocalReady(false);
          hostRef.current?.resetReadyStates();
        }
        m.scoreHome = sm.scoreP1;
        m.scoreAway = sm.scoreP2;
        m.matchTimeRemaining = sm.roundTimeLeft;
        m.countdownTimer = sm.countdownTimer;
        m.phase =
          sm.phase === 'MATCH_OVER'
            ? 'GAME_OVER'
            : sm.phase === 'COUNTDOWN'
              ? 'COUNTDOWN'
              : sm.phase === 'POSITIONING' || sm.phase === 'READY'
                ? 'READY'
                : 'PLAYING';
        if (m.robots[0]) {
          m.robots[0].x = sm.bots[0].x;
          m.robots[0].z = sm.bots[0].z;
          m.robots[0].heading = sm.bots[0].yaw;
          m.robots[0].vx = sm.bots[0].vx;
          m.robots[0].vz = sm.bots[0].vz;
          m.robots[0].boostEnergy = Math.round(sm.bots[0].boostEnergy * 100);
          m.robots[0].isReady = sm.p1Ready;
          m.robots[0].wheelAngleLeft = sm.bots[0].wheelDist * 8;
          m.robots[0].wheelAngleRight = sm.bots[0].wheelDist * 8;
        }
        if (m.robots[1]) {
          m.robots[1].x = sm.bots[1].x;
          m.robots[1].z = sm.bots[1].z;
          m.robots[1].heading = sm.bots[1].yaw;
          m.robots[1].vx = sm.bots[1].vx;
          m.robots[1].vz = sm.bots[1].vz;
          m.robots[1].boostEnergy = Math.round(sm.bots[1].boostEnergy * 100);
          m.robots[1].isReady = sm.p2Ready;
          m.robots[1].wheelAngleLeft = sm.bots[1].wheelDist * 8;
          m.robots[1].wheelAngleRight = sm.bots[1].wheelDist * 8;
        }
      } else {
        framePhysicsEvents.length = 0;
        for (let k = 0; k < subSteps; k++) {
          stepMatchPhysics(m, p1Input, p2Input, stepDt, remotes, {
            allowUnconnectedCpuFallback: false,
            chaseSlots: {
              p1: cameraModeBySlotRef.current.p1 === 'chase',
              p2: cameraModeBySlotRef.current.p2 === 'chase',
            },
            flippedOverheadSlots: {
              p1: flippedOverheadBySlotRef.current.p1,
              p2: flippedOverheadBySlotRef.current.p2,
            },
          });
          if (subSteps > 1 && m.events && m.events.length > 0) {
            for (let ei = 0; ei < m.events.length && framePhysicsEvents.length < 24; ei++) {
              framePhysicsEvents.push(m.events[ei]);
            }
          }
        }
        if (subSteps > 1) {
          if (!m.events) m.events = [];
          m.events.length = 0;
          for (let ei = 0; ei < framePhysicsEvents.length; ei++) {
            m.events.push(framePhysicsEvents[ei]);
          }
        }
      }

      if (m.robots[0]) {
        m.robots[0].isReady = p1PhoneConnected ? Boolean(st?.readySlots.p1) : localReadyRef.current;
      }
      if (m.robots[1]) {
        m.robots[1].isReady = Boolean(st?.connectedSlots.p2 && st?.readySlots.p2);
      }

      if (m.phase !== hostLastLobbyPhaseRef.current) {
        hostLastLobbyPhaseRef.current = m.phase;
        syncHostLobbyMeta(m.phase);
      }

      if (hostRef.current && now - lastBroadcastAt >= 16) {
        lastBroadcastAt = now;
        hostRef.current.broadcastSpectatorFrame(buildHostSnapshot(m, hostRef.current.roomCode));
      }

      if (render3D) {
        if (isSumo && hostSumoRef.current) {
          const sm = hostSumoRef.current;
          const mExt = m as MatchState & {
            sumoPhase?: SumoMatchPhase;
            hideOpponentSide?: 'left' | 'right' | null;
            sumoP1Ready?: boolean;
            sumoP2Ready?: boolean;
            sumoRoundNumber?: number;
          };
          mExt.sumoPhase = sm.phase;
          mExt.sumoP1Ready = sm.p1Ready;
          mExt.sumoP2Ready = sm.p2Ready;
          mExt.sumoRoundNumber = sm.roundNumber;
          mExt.hideOpponentSide = sm.phase === 'POSITIONING' ? 'right' : null;
        }
        controller.syncState(m, rawDt);
        if (!isSumo) {
          playSoccerPhysicsAudio(m.events);
        }
        const cInt = m.phase === 'COUNTDOWN' ? Math.max(1, Math.min(3, Math.ceil(m.countdownTimer))) : 0;
        triggerAudio(m.phase, cInt, m.scoreHome, m.scoreAway, m.overtime);
        if (now - lastHudAt >= 100) {
          lastHudAt = now;
          const nextClock = Math.max(0, Math.ceil(m.matchTimeRemaining));
          const nextIdle = m.idleCountdown !== null ? Number(m.idleCountdown.toFixed(1)) : null;
          const nextStartFlash = m.startFlashTimer > 0;
          const nextGoalBanner = m.goalBannerTimer > 0;
          const nextHomeName = hostTeamNamesRef.current.home;
          const nextAwayName = hostTeamNamesRef.current.away;
          const nextHomeReady = Boolean(m.robots[0]?.isReady);
          const nextAwayReady = Boolean(m.robots[1]?.isReady);
          setHud((prev) =>
            prev.phase === m.phase &&
            prev.scoreHome === m.scoreHome &&
            prev.scoreAway === m.scoreAway &&
            prev.matchTimeRemaining === nextClock &&
            prev.overtime === m.overtime &&
            prev.countdownInt === cInt &&
            prev.startFlash === nextStartFlash &&
            prev.goalBanner === nextGoalBanner &&
            prev.lastScorer === m.lastScorer &&
            prev.deadlockCount === m.deadlockCount &&
            prev.idleCountdown === nextIdle &&
            prev.homeName === nextHomeName &&
            prev.awayName === nextAwayName &&
            prev.homeReady === nextHomeReady &&
            prev.awayReady === nextAwayReady &&
            prev.phoneLinked === p1PhoneConnected
              ? prev
              : {
                  phase: m.phase,
                  scoreHome: m.scoreHome,
                  scoreAway: m.scoreAway,
                  matchTimeRemaining: nextClock,
                  overtime: m.overtime,
                  countdownInt: cInt,
                  startFlash: nextStartFlash,
                  goalBanner: nextGoalBanner,
                  lastScorer: m.lastScorer,
                  deadlockCount: m.deadlockCount,
                  idleCountdown: nextIdle,
                  homeName: nextHomeName,
                  awayName: nextAwayName,
                  homeReady: nextHomeReady,
                  awayReady: nextAwayReady,
                  phoneLinked: p1PhoneConnected,
                },
          );
        }
      }
    };

    stepHostPhysicsRef.current = stepHost;

    const tick = (now: number) => {
      if (mInfo.role === 'host' && (isLanRelayActive() || isSumo)) {
        stepHost(now, true);
      } else {
        const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.05);
        lastTime = now;
        const phoneDrive = hostStatusRef.current?.connectedSlots.p1
          ? hostRemoteDrivesRef.current.p1
          : null;
        const localDrive = phoneDrive ?? readLocalDriveInput().drive;
        const frame = guestInterpRef.current.applyToMatch(guestRenderState, now, {
          hideMissingSlots: false,
          localPrediction: isSumo
            ? undefined
            : {
                slot: mInfo.side === 'away' ? 'p2' : 'p1',
                throttle: localDrive.throttle,
                turn: localDrive.turn,
                speedLevel: localDrive.speedLevel,
                controlMode: localDrive.controlMode === 'arcade' ? 'arcade' : 'car',
                dt,
                flippedOverhead: flippedOverheadRef.current,
                isChase: cameraModeRef.current === 'chase',
                rttMs: pingMsRef.current ?? 40,
              },
        });
        if (frame) {
          if (isSumo) {
            const gExt = guestRenderState as MatchState & {
              sumoPhase?: SumoMatchPhase;
              hideOpponentSide?: 'left' | 'right' | null;
              sumoP1Ready?: boolean;
              sumoP2Ready?: boolean;
              sumoRoundNumber?: number;
            };
            gExt.sumoPhase = frame.sumoPhase;
            gExt.sumoP1Ready = frame.sumoP1Ready;
            gExt.sumoP2Ready = frame.sumoP2Ready;
            gExt.sumoRoundNumber = frame.sumoRoundNumber;
            gExt.hideOpponentSide =
              frame.sumoPhase === 'POSITIONING'
                ? mInfo.side === 'away'
                  ? 'left'
                  : 'right'
                : null;
          }
          controller.syncState(guestRenderState, dt);
          const cInt =
            frame.phase === 'COUNTDOWN'
              ? Math.max(1, Math.min(3, Math.ceil(frame.countdownTimer)))
              : 0;
          triggerAudio(frame.phase, cInt, frame.scoreHome, frame.scoreAway, Boolean(frame.overtime));

          if (now - lastHudAt >= 100) {
            lastHudAt = now;
            const p2PhoneLinked =
              inputModeRef.current === 'phone' &&
              Boolean(guestLobbyRef.current?.slots.p2?.connected);
            const nextClock = Math.max(0, Math.ceil(frame.matchTimeRemaining));
            const nextIdle = frame.idleCountdown !== null ? Number(frame.idleCountdown.toFixed(1)) : null;
            const nextStartFlash = frame.startFlashTimer > 0;
            const nextGoalBanner = frame.goalBannerTimer > 0;
            const nextHomeName = frame.teamNames.home || mInfo.homeName;
            const nextAwayName = frame.teamNames.away || mInfo.awayName;
            const nextHomeReady = Boolean(frame.robots.find((r) => r.slot === 'p1')?.isReady);
            const nextAwayReady = Boolean(frame.robots.find((r) => r.slot === 'p2')?.isReady);
            setHud((prev) =>
              prev.phase === frame.phase &&
              prev.scoreHome === frame.scoreHome &&
              prev.scoreAway === frame.scoreAway &&
              prev.matchTimeRemaining === nextClock &&
              prev.overtime === Boolean(frame.overtime) &&
              prev.countdownInt === cInt &&
              prev.startFlash === nextStartFlash &&
              prev.goalBanner === nextGoalBanner &&
              prev.lastScorer === frame.lastScorer &&
              prev.deadlockCount === frame.deadlockCount &&
              prev.idleCountdown === nextIdle &&
              prev.homeName === nextHomeName &&
              prev.awayName === nextAwayName &&
              prev.homeReady === nextHomeReady &&
              prev.awayReady === nextAwayReady &&
              prev.phoneLinked === p2PhoneLinked
                ? prev
                : {
                    phase: frame.phase,
                    scoreHome: frame.scoreHome,
                    scoreAway: frame.scoreAway,
                    matchTimeRemaining: nextClock,
                    overtime: Boolean(frame.overtime),
                    countdownInt: cInt,
                    startFlash: nextStartFlash,
                    goalBanner: nextGoalBanner,
                    lastScorer: frame.lastScorer,
                    deadlockCount: frame.deadlockCount,
                    idleCountdown: nextIdle,
                    homeName: nextHomeName,
                    awayName: nextAwayName,
                    homeReady: nextHomeReady,
                    awayReady: nextAwayReady,
                    phoneLinked: p2PhoneLinked,
                  },
            );
          }
        } else {
          controller.syncState(guestRenderState, dt);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      stepHostPhysicsRef.current = null;
      window.clearTimeout(resizeTimer);
      ro.disconnect();
      window.cancelAnimationFrame(rafId);
      controller.dispose();
      sceneRef.current = null;
    };
  }, [stage, matchInfo, readLocalDriveInput, buildHostSnapshot, syncHostLobbyMeta]);

  // Camera & 180° Flipped Overhead POV sync
  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
    sceneRef.current?.setFlippedOverhead(flippedOverhead);
    if (matchInfo) {
      sceneRef.current?.setSpectateTarget(matchInfo.side === 'away' ? 'p2' : 'p1');
    }
  }, [cameraMode, flippedOverhead, matchInfo]);

  // Publish active PVP Online room to Spectator Hub directory (localStorage + BroadcastChannel every 1.5s)
  useEffect(() => {
    if (stage !== 'arena' || !matchInfo || matchInfo.role !== 'host') return;
    const roomCode = matchInfo.roomCode;
    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(LIVE_ROOMS_CHANNEL) : null;

    const publish = () => {
      const m = hostMatchRef.current;
      if (!m) return;
      const entry = {
        roomCode,
        gameType: isSumo ? ('sumo' as const) : ('soccer' as const),
        category: 'pvp' as const,
        mode: '2p-1v1' as const,
        homeName: hostTeamNamesRef.current.home || matchInfo.homeName,
        awayName: hostTeamNamesRef.current.away || matchInfo.awayName,
        scoreHome: m.scoreHome,
        scoreAway: m.scoreAway,
        phase: m.phase,
        updatedAt: Date.now(),
      };
      upsertLiveRoomEntry(entry, channel);
      publishLiveRoomToRelay(entry);
    };

    publish();
    const id = window.setInterval(publish, 2000);
    return () => {
      window.clearInterval(id);
      removeLiveRoomEntry(roomCode, channel);
      removeLiveRoomFromRelay(roomCode);
      channel?.close();
    };
  }, [stage, matchInfo]);

  // Fullscreen listener + Focus Mode sync
  useEffect(() => {
    const onFs = () => {
      const nextFs = Boolean(document.fullscreenElement);
      setIsFullscreen(nextFs);
      sceneRef.current?.setFocusMode(nextFs);
      window.setTimeout(() => sceneRef.current?.resize(), 60);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    sceneRef.current?.setFocusMode(
      isFullscreen || hud.phase === 'PLAYING' || hud.phase === 'COUNTDOWN',
    );
  }, [isFullscreen, hud.phase]);

  const handleToggleFullscreen = () => {
    const el = arenaWrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void el.requestFullscreen?.();
    }
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      setSoundMuted(next);
      return next;
    });
  };

  const handleCopyPreQueueLink = () => {
    if (!preQueueRoomCode) return;
    const cleanName = playerName.trim().toUpperCase().slice(0, 12) || 'PLAYER';
    const url = buildRoomJoinUrl(preQueueRoomCode, '2p-1v1', {
      side: 'home',
      teamName: cleanName,
    });
    void navigator.clipboard?.writeText(url);
    setCopiedPreQr(true);
    window.setTimeout(() => setCopiedPreQr(false), 1800);
  };

  const handleCopyPhoneLink = () => {
    if (!matchInfo) return;
    const myName = matchInfo.side === 'home' ? matchInfo.homeName : matchInfo.awayName;
    const url = buildRoomJoinUrl(matchInfo.roomCode, '2p-1v1', {
      side: matchInfo.side,
      teamName: myName,
    });
    void navigator.clipboard?.writeText(url);
    setCopiedQr(true);
    window.setTimeout(() => setCopiedQr(false), 1800);
  };

  const handleToggleCamera = useCallback(() => {
    const mInfo = matchInfoRef.current;
    const next: CameraMode = nextCameraMode(cameraModeRef.current);
    cameraModeRef.current = next;
    setCameraMode(next);
    if (!mInfo) return;
    if (mInfo.role === 'host') {
      cameraModeBySlotRef.current = { ...cameraModeBySlotRef.current, p1: next };
      syncHostLobbyMeta(hostMatchRef.current?.phase ?? 'READY');
    } else if (guestCtrlRef.current) {
      guestCtrlRef.current.sendAction('camera');
    } else if (guestSpecRef.current) {
      guestSpecRef.current.sendAction('p2', 'camera');
    }
  }, [syncHostLobbyMeta]);

  const handleToggleFlipCamera = useCallback(() => {
    const mInfo = matchInfoRef.current;
    const next = !flippedOverheadRef.current;
    flippedOverheadRef.current = next;
    setFlippedOverhead(next);
    if (!mInfo) return;
    if (mInfo.role === 'host') {
      flippedOverheadBySlotRef.current = { ...flippedOverheadBySlotRef.current, p1: next };
      syncHostLobbyMeta(hostMatchRef.current?.phase ?? 'READY');
    } else if (guestCtrlRef.current) {
      guestCtrlRef.current.sendAction('flip_camera');
    } else if (guestSpecRef.current) {
      guestSpecRef.current.sendAction('p2', 'flip_camera');
    }
  }, [syncHostLobbyMeta]);

  const handleQueueAgain = useCallback(() => {
    const mInfo = matchInfoRef.current;
    const hasConnectedPhone =
      inputModeRef.current === 'phone' ||
      (mInfo?.role === 'host' && Boolean(hostStatusRef.current?.connectedSlots.p1)) ||
      (mInfo?.role === 'guest' && Boolean(guestLobbyRef.current?.slots.p2?.connected));

    if (!hasConnectedPhone || !mInfo) {
      cleanupNetwork(false);
      startQueue(playerNameRef.current, false);
      return;
    }

    // Seamless Queue Again: keep the EXACT SAME connected phone controller (zero re-scan!)
    setInputMode('phone');
    inputModeRef.current = 'phone';
    const newPreHost = createStandbyPreQueueHost();
    preQueuePhoneConnectedRef.current = true;
    setPreQueuePhoneConnected(true);

    if (mInfo.role === 'host') {
      hostRef.current?.transferSlot('p1', newPreHost.roomCode, 'p1', '2p-1v1', 'Returning to Queue…', {
        silentDirectSwitch: true,
      });
    } else if (guestSpecRef.current) {
      guestSpecRef.current.sendAction('p2', 'queue_transfer_p2', newPreHost.roomCode);
    } else if (guestCtrlRef.current) {
      guestCtrlRef.current.sendAction('queue_transfer_p2', newPreHost.roomCode);
    }

    window.setTimeout(() => {
      startQueue(playerNameRef.current, true);
    }, 300);
  }, [cleanupNetwork, createStandbyPreQueueHost, startQueue]);

  const handleBackToMenu = useCallback(() => {
    cleanupNetwork(false);
    onBack();
  }, [cleanupNetwork, onBack]);

  queueAgainActionRef.current = handleQueueAgain;
  backToMenuActionRef.current = handleBackToMenu;

  const mySide = matchInfo?.side ?? 'home';
  const myReady = mySide === 'home' ? hud.homeReady : hud.awayReady;
  const readyTotal = (hud.homeReady ? 1 : 0) + (hud.awayReady ? 1 : 0);
  const myWon =
    hud.phase === 'GAME_OVER' &&
    ((mySide === 'home' && hud.scoreHome >= hud.scoreAway) ||
      (mySide === 'away' && hud.scoreAway > hud.scoreHome));
  const activeBinds = getActiveBindings(mySide);
  const isKeyboardActive = inputMode === 'keyboard' && !hud.phoneLinked;

  // Reusable Keyboard-Exclusive Keybinding Editor
  const renderKeybindEditor = (sidePreview: 'home' | 'away') => {
    const curBinds = getActiveBindings(sidePreview);
    return (
      <div className="flex flex-col gap-2 rounded-2xl border border-sky-400/35 bg-slate-950/90 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300">
            <Keyboard className="h-3.5 w-3.5" />
            Keyboard Keybindings (Keyboard Only)
          </span>
          <button
            type="button"
            title="Reset keybindings to automatic side-aware defaults (D forward on Left, A forward on Right)"
            onClick={() => {
              setCustomKeybinds(null);
              customKeybindsRef.current = null;
              setCapturingAction(null);
            }}
            className="cursor-pointer rounded bg-slate-800 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-300 hover:bg-slate-700"
          >
            Auto Side Defaults
          </button>
        </div>

        <p className="font-mono text-[9.5px] leading-snug text-slate-400">
          {customKeybinds ? (
            <>Custom keybindings active. Tap any key to rebind (Esc cancels).</>
          ) : (
            <>
              Auto Side-Aware: <strong className="text-[#F05A1A]">Left Side = D Forward</strong> ·{' '}
              <strong className="text-sky-300">Right Side = A Forward</strong>. Click any action to
              customize!
            </>
          )}
        </p>

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {KEYBIND_LABELS.map(({ action, label }) => {
            const isCap = capturingAction === action;
            return (
              <button
                key={action}
                type="button"
                title={
                  isCap
                    ? 'Press any key to bind, or Esc to cancel'
                    : `Click to rebind ${label} key`
                }
                onClick={() => setCapturingAction(isCap ? null : action)}
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-2.5 py-1.5 font-mono text-[10px] font-bold transition-colors ${
                  isCap
                    ? 'animate-pulse border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400/60'
                }`}
              >
                <span className="truncate text-slate-400">{label}</span>
                <span className="ml-1 rounded bg-slate-950 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                  {isCap ? 'PRESS…' : formatKeyCode(curBinds[action])}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  // ============================================================================
  // STAGE 1: INPUT NAME + CHOOSE PC KEYBOARD OR PHONE CONTROLLER BEFORE QUEUEING
  // ============================================================================
  if (stage === 'setup') {
    const canStartQueue =
      playerName.trim().length > 0 && (inputMode === 'keyboard' || preQueuePhoneConnected);

    return (
      <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#060d19] text-slate-100">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-slate-950/95 px-3 py-2.5 sm:px-4">
          <button
            type="button"
            title="Return to E-Robot Soccer main menu"
            onClick={handleBackToMenu}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div className="flex min-w-0 items-center gap-2">
            <img
              src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
              alt="Erovoutika"
              className="h-7 w-auto shrink-0 object-contain sm:h-8"
            />
            <span className="hidden items-center gap-1 rounded-full border border-[#F05A1A]/35 bg-[#F05A1A]/12 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-orange-300 sm:inline-flex">
              <Zap className="h-3 w-3 shrink-0 text-[#F05A1A]" />
              PVP Online 1v1
            </span>
          </div>
          <div className="hidden w-16 sm:block" />
        </header>

        <main className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-4 py-3">
          <div className="text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F05A1A]/45 bg-[#F05A1A]/15 px-3 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-orange-300">
              <Swords className="h-3 w-3" />
              {isSumo ? `E-Sumo PVP Online · First to ${targetScore}` : `PVP Online 1v1 · Race to ${targetScore}`}
            </span>
            <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              PVP Online 1v1
            </h1>
            <p className="mt-0.5 font-mono text-[11px] text-slate-400">
              Enter your name, choose <strong className="text-white">PC Keyboard</strong> or{' '}
              <strong className="text-white">Phone Controller</strong>, then start queueing!
            </p>
          </div>

          <form
            onSubmit={handleSetupSubmit}
            className={`grid w-full gap-4 rounded-3xl border border-[#F05A1A]/35 bg-slate-900/95 p-4 shadow-2xl sm:p-5 ${
              inputMode === 'phone' ? 'max-w-3xl grid-cols-1 md:grid-cols-12' : 'max-w-lg grid-cols-1'
            }`}
          >
            {/* Left / Main Column */}
            <div className={`flex flex-col gap-3 ${inputMode === 'phone' ? 'md:col-span-7' : ''}`}>
              {/* 1. Player Name */}
              <div className="flex flex-col gap-1">
                <label className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Your Player Name
                </label>
                <input
                  type="text"
                  autoFocus
                  value={playerName}
                  onChange={(e) => {
                    setPlayerName(e.target.value.slice(0, 12));
                    setNameError('');
                  }}
                  placeholder="e.g. MARK, KENJI, NEO"
                  maxLength={12}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 font-mono text-sm font-extrabold uppercase tracking-wider text-white outline-none focus:border-[#F05A1A]"
                />
                {nameError && (
                  <span className="font-mono text-[11px] font-bold text-rose-400">{nameError}</span>
                )}
              </div>

              {/* 2. Choose Control Type BEFORE Queueing (PC Keyboard vs Phone Controller) */}
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Select Control Method
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    title="Drive using PC keyboard controls with customizable keybindings"
                    onClick={() => {
                      setInputMode('keyboard');
                      setNameError('');
                    }}
                    className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 px-3 py-2.5 font-mono text-xs font-extrabold transition-all ${
                      inputMode === 'keyboard'
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200 shadow-lg shadow-sky-500/15'
                        : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                    }`}
                  >
                    <Keyboard className="h-4 w-4" />
                    <span>PC Keyboard</span>
                    <span className="text-[9px] font-normal opacity-80">D/A Side-Aware + Keybinds</span>
                  </button>
                  <button
                    type="button"
                    title="Pair your phone via QR code to drive using touch controls"
                    onClick={() => {
                      setInputMode('phone');
                      setSetupKeybindsOpen(false);
                      setCapturingAction(null);
                      setNameError('');
                    }}
                    className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 px-3 py-2.5 font-mono text-xs font-extrabold transition-all ${
                      inputMode === 'phone'
                        ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-orange-200 shadow-lg shadow-[#F05A1A]/15'
                        : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                    }`}
                  >
                    <Smartphone className="h-4 w-4" />
                    <span>Phone Controller</span>
                    <span className="text-[9px] font-normal opacity-80">Scan QR to Connect &amp; Queue</span>
                  </button>
                </div>
              </div>

              {/* 3. Robot Colors */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Palette className="h-3 w-3 text-[#F05A1A]" />
                    Robot Colors (Optional)
                  </span>
                  {hasCustomColor && (
                    <button
                      type="button"
                      title="Reset robot body and arm colors to default"
                      onClick={() => {
                        setHasCustomColor(false);
                        setBodyColor('#F05A1A');
                        setArmColor('#F05A1A');
                      }}
                      className="cursor-pointer rounded bg-slate-800 px-2 py-0.5 font-mono text-[9px] font-bold text-sky-300 hover:bg-slate-700"
                    >
                      Reset Default
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    title="Pick custom robot body color"
                    onClick={() => setActiveWheel((w) => (w === 'body' ? null : 'body'))}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-1.5 font-mono text-xs font-bold ${
                      activeWheel === 'body'
                        ? 'border-white bg-slate-800 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-200'
                    }`}
                  >
                    <span>Body</span>
                    <span
                      className="h-4 w-4 rounded-full border border-white/70"
                      style={{ backgroundColor: bodyHex }}
                    />
                  </button>
                  <button
                    type="button"
                    title="Pick custom robot arm / scoop color"
                    onClick={() => setActiveWheel((w) => (w === 'arm' ? null : 'arm'))}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-1.5 font-mono text-xs font-bold ${
                      activeWheel === 'arm'
                        ? 'border-white bg-slate-800 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-200'
                    }`}
                  >
                    <span>Arm</span>
                    <span
                      className="h-4 w-4 rounded-full border border-white/70"
                      style={{ backgroundColor: armHex }}
                    />
                  </button>
                </div>
                {activeWheel && (
                  <div className="flex flex-col items-center rounded-2xl border border-slate-700 bg-slate-950 p-2">
                    <ColorWheelPicker
                      size={116}
                      value={activeWheel === 'body' ? bodyHex : armHex}
                      onChange={(hex) => {
                        setHasCustomColor(true);
                        if (activeWheel === 'body') {
                          bodyHexRef.current = hex;
                          setBodyColor(hex);
                          syncMyProfileLive(playerNameRef.current, hex, armHexRef.current);
                        } else {
                          armHexRef.current = hex;
                          setArmColor(hex);
                          syncMyProfileLive(playerNameRef.current, bodyHexRef.current, hex);
                        }
                      }}
                    />
                  </div>
                )}
              </div>

              {/* 4. Keyboard-Exclusive Custom Keybindings Toggle & Panel (HIDDEN when Phone Controller selected!) */}
              {inputMode === 'keyboard' && (
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    title="Show or hide custom keyboard keybindings"
                    onClick={() => setSetupKeybindsOpen((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-sky-400/40 bg-sky-500/10 px-3 py-2 font-mono text-[11px] font-bold text-sky-200 hover:bg-sky-500/20"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Keyboard className="h-3.5 w-3.5 text-sky-400" />
                      Customize Keyboard Keybindings
                    </span>
                    <span className="text-[10px] text-amber-300">
                      {setupKeybindsOpen ? 'Hide' : customKeybinds ? 'Custom' : 'D / A Auto'}
                    </span>
                  </button>
                  {setupKeybindsOpen && renderKeybindEditor('home')}
                </div>
              )}

              {/* 5. Start Queue Button (Locked until Phone connects when in Phone Controller mode!) */}
              <button
                type="submit"
                disabled={!canStartQueue}
                title={
                  canStartQueue
                    ? 'Enter 1v1 PVP online matchmaking queue'
                    : 'Enter your name and connect Phone Controller before queueing'
                }
                className={`mt-1 inline-flex w-full items-center justify-center gap-2 rounded-2xl py-2.5 font-display text-base font-extrabold tracking-wide shadow-lg transition-all ${
                  canStartQueue
                    ? 'cursor-pointer bg-[#F05A1A] text-white shadow-[#F05A1A]/30 hover:brightness-110 active:scale-[0.98]'
                    : 'cursor-not-allowed border border-amber-400/40 bg-slate-800 text-amber-200/80'
                }`}
              >
                {inputMode === 'phone' && !preQueuePhoneConnected ? (
                  <>
                    <Lock className="h-4 w-4" />
                    Connect Phone Controller to Queue
                  </>
                ) : (
                  <>
                    <Zap className="h-4 w-4" />
                    Start Queue
                  </>
                )}
              </button>
            </div>

            {/* Right Column: Live Pre-Queue Phone Controller QR Pairing Card */}
            {inputMode === 'phone' && (
              <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#F05A1A]/45 bg-slate-950/90 p-4 text-center md:col-span-5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[10px] font-extrabold uppercase ${
                    preQueuePhoneConnected
                      ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                      : 'border border-amber-400/50 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {preQueuePhoneConnected ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Phone Connected ✓
                    </>
                  ) : (
                    <>
                      <Smartphone className="h-3.5 w-3.5 animate-pulse" />
                      Scan QR on Phone First
                    </>
                  )}
                </span>

                <div className="rounded-2xl bg-white p-2 shadow-xl">
                  {preQueueQrUrl ? (
                    <img
                      src={preQueueQrUrl}
                      alt="Scan QR to pair Phone Controller before Queue"
                      className="h-36 w-36"
                    />
                  ) : (
                    <div className="h-36 w-36 animate-pulse rounded-xl bg-slate-200" />
                  )}
                </div>

                <span className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 font-mono text-xs font-bold text-white">
                  PAIR CODE: <span className="text-[#F05A1A]">{preQueueRoomCode || '----'}</span>
                </span>

                <button
                  type="button"
                  title="Copy direct Phone Controller pairing URL to clipboard"
                  onClick={handleCopyPreQueueLink}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 py-1.5 font-mono text-[11px] font-bold text-sky-300 hover:bg-sky-500/25"
                >
                  {copiedPreQr ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedPreQr ? 'Copied Phone Link!' : 'Copy Phone Link'}
                </button>

                <p className="font-mono text-[9.5px] leading-snug text-slate-400">
                  Once paired, tap <strong className="text-white">Start Queue</strong> — your phone
                  transfers automatically into the 1v1 arena when a match is found!
                </p>
              </div>
            )}
          </form>
        </main>
      </div>
    );
  }

  // ============================================================================
  // STAGE 2: SEARCHING / QUEUEING WITH LIVE ELAPSED TIMER
  // ============================================================================
  if (stage === 'queueing') {
    return (
      <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#060d19] text-slate-100">
        <header className="flex shrink-0 items-center justify-between border-b border-white/10 bg-slate-950/90 px-4 py-3 backdrop-blur-md">
          <button
            type="button"
            title="Cancel matchmaking queue and return to setup"
            onClick={() => {
              cleanupNetwork(inputMode === 'phone' && Boolean(preQueueHostRef.current));
              setStage('setup');
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Cancel Queue
          </button>
          <img
            src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
            alt="Erovoutika"
            className="hidden h-7 w-auto shrink-0 object-contain sm:block sm:h-8"
          />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-3 py-1 font-mono text-[10px] font-bold uppercase text-emerald-300">
            <Wifi className="h-3 w-3" />
            {queueOnline ? 'PVP Online' : 'Connecting…'}
          </span>
        </header>

        <main className="mx-auto my-auto flex w-full max-w-md flex-col items-center gap-5 px-4 text-center">
          <div className="relative flex h-32 w-32 items-center justify-center">
            <div className="absolute inset-0 animate-ping rounded-full border-2 border-[#F05A1A]/35" />
            <div className="absolute inset-3 animate-pulse rounded-full border-2 border-sky-400/50 bg-[#F05A1A]/10" />
            <div className="relative flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#F05A1A] bg-slate-900 shadow-2xl shadow-[#F05A1A]/30">
              <Loader2 className="h-9 w-9 animate-spin text-orange-300" />
            </div>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.25em] text-orange-300">
              PVP Online 1v1 Matchmaking
            </p>
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-white">
              SEARCHING FOR OPPONENT…
            </h1>
            <p className="font-mono text-xs text-slate-400">{queueStatusText}</p>
          </div>

          <div className="flex flex-col items-center gap-1 rounded-2xl border border-[#F05A1A]/45 bg-slate-900/95 px-8 py-4 shadow-2xl">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
              <Clock className="h-3.5 w-3.5 text-amber-300" />
              Queue Time
            </span>
            <span className="font-mono text-4xl font-black tracking-widest text-white">
              {formatClock(queueSeconds)}
            </span>
            <div className="mt-1 flex items-center gap-2 rounded-full border border-slate-700 bg-slate-950 px-3 py-1 font-mono text-[11px] font-bold text-slate-200">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: bodyHex }} />
              <span
                className="h-2.5 w-2.5 rounded-full border border-white/60"
                style={{ backgroundColor: armHex }}
              />
              <span>{playerName.toUpperCase()}</span>
              <span className="text-slate-500">·</span>
              <span className={inputMode === 'phone' ? 'text-emerald-300' : 'text-sky-300'}>
                {inputMode === 'phone' ? 'Phone Ready' : 'PC Keyboard'}
              </span>
            </div>
          </div>

          <button
            type="button"
            title="Cancel matchmaking search and return to setup"
            onClick={() => {
              cleanupNetwork(inputMode === 'phone' && Boolean(preQueueHostRef.current));
              setStage('setup');
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-6 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-rose-300 hover:bg-rose-500/25"
          >
            <X className="h-3.5 w-3.5" />
            Cancel Queue
          </button>
        </main>
      </div>
    );
  }

  // ============================================================================
  // STAGE 3: MATCH FOUND! DRAMATIC "NAME VS. NAME" SHOWDOWN SCREEN
  // ============================================================================
  if (stage === 'vs_intro' && matchInfo) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_center,_rgba(240,90,26,0.22),_#060d19_68%)] px-4 text-slate-100">
        <div className="flex w-full max-w-3xl flex-col items-center gap-6 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/60 bg-emerald-500/20 px-4 py-1.5 font-mono text-xs font-extrabold uppercase tracking-[0.25em] text-emerald-300 shadow-lg shadow-emerald-500/20">
            <Swords className="h-4 w-4" />
            Match Found!
          </div>

          <div className="grid w-full grid-cols-1 items-center gap-4 sm:grid-cols-7">
            <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-[#F05A1A]/75 bg-gradient-to-br from-[#F05A1A]/20 via-slate-900 to-slate-950 p-6 shadow-2xl shadow-[#F05A1A]/20 sm:col-span-3">
              <div className="flex items-center gap-1.5">
                <span
                  className="h-4 w-4 rounded-full border border-white/60"
                  style={{ backgroundColor: resolveRobotHex(matchInfo.homeBodyColor) }}
                />
                <span
                  className="h-4 w-4 rounded-full border border-white/60"
                  style={{ backgroundColor: resolveRobotHex(matchInfo.homeArmColor) }}
                />
              </div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#F05A1A]">
                {matchInfo.side === 'home' ? 'YOU · LEFT SIDE (P1)' : 'OPPONENT · LEFT SIDE (P1)'}
              </span>
              <h2 className="w-full truncate font-display text-3xl font-black tracking-tight text-white sm:text-4xl">
                {matchInfo.homeName}
              </h2>
            </div>

            <div className="flex flex-col items-center justify-center sm:col-span-1">
              <div className="flex h-16 w-16 animate-bounce items-center justify-center rounded-2xl border-2 border-amber-400/80 bg-gradient-to-br from-amber-400 to-[#F05A1A] font-display text-2xl font-black text-slate-950 shadow-2xl shadow-amber-500/40">
                VS
              </div>
            </div>

            <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-sky-400/75 bg-gradient-to-br from-sky-500/20 via-slate-900 to-slate-950 p-6 shadow-2xl shadow-sky-500/20 sm:col-span-3">
              <div className="flex items-center gap-1.5">
                <span
                  className="h-4 w-4 rounded-full border border-white/60"
                  style={{ backgroundColor: resolveRobotHex(matchInfo.awayBodyColor) }}
                />
                <span
                  className="h-4 w-4 rounded-full border border-white/60"
                  style={{ backgroundColor: resolveRobotHex(matchInfo.awayArmColor) }}
                />
              </div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-sky-300">
                {matchInfo.side === 'away' ? 'YOU · RIGHT SIDE (P2)' : 'OPPONENT · RIGHT SIDE (P2)'}
              </span>
              <h2 className="w-full truncate font-display text-3xl font-black tracking-tight text-white sm:text-4xl">
                {matchInfo.awayName}
              </h2>
            </div>
          </div>

          <div className="flex flex-col items-center gap-1 font-mono text-xs text-slate-300">
            <span>
              Entering 1v1 Arena in{' '}
              <strong className="text-base font-black text-amber-300">{vsCountdown}</strong>…
            </span>
            <span className="text-[10px] text-slate-500">
              Room {matchInfo.roomCode} · {isSumo ? `First to ${targetScore} Ring-Outs` : `Race to ${targetScore}`} · Both players must tap READY
            </span>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // STAGE 4: LIVE ONLINE 1V1 ARENA (BARRIER + READY + 3-2-1 + KEYBOARD / PHONE QR)
  // ============================================================================
  return (
    <div
      ref={arenaWrapRef}
      className="flex h-[100dvh] w-[100dvw] flex-col overflow-hidden bg-[#060d19] text-slate-100 select-none"
    >
      {/* Top Arena HUD Bar — zero backdrop-blur for locked 60fps 3D gameplay */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/95 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            title="Leave current 1v1 online match"
            onClick={() => {
              if (hud.phase === 'GAME_OVER' || opponentDisconnected) {
                handleBackToMenu();
              } else {
                setLeaveConfirmOpen(true);
              }
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Leave
          </button>
          <span className="hidden rounded-full border border-[#F05A1A]/40 bg-[#F05A1A]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-orange-300 lg:inline-flex">
            {isSumo ? `E-Sumo PVP · FT ${targetScore}` : `PVP Online · FT ${targetScore}`}
          </span>

          {/* Clear On-Screen Controller Status Pill (Zero backdrop-blur!) */}
          {hud.phoneLinked ? (
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              title="Phone Controller Connected — Click to view Phone QR"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/60 bg-emerald-500/20 px-2.5 py-1 font-mono text-[10px] font-extrabold text-emerald-300 transition-colors hover:bg-emerald-500/30"
            >
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400" />
              <span>Phone Connected</span>
            </button>
          ) : inputMode === 'phone' ? (
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              title="Phone Controller Disconnected — Click to open Phone QR and reconnect"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-rose-500/60 bg-rose-500/20 px-2.5 py-1 font-mono text-[10px] font-extrabold text-rose-200 transition-colors hover:bg-rose-500/30"
            >
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-rose-400" />
              <span>Controller Not Connected</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/45 bg-sky-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-sky-200">
              <Keyboard className="h-3 w-3 shrink-0 text-sky-300" />
              <span>Keyboard Active</span>
            </span>
          )}
          {pingMs !== null && (
            <span
              title="Live round-trip latency to Cloudflare Edge"
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 font-mono text-[10px] font-bold ${
                pingMs < 60
                  ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                  : pingMs <= 140
                    ? 'border-amber-400/45 bg-amber-500/15 text-amber-300'
                    : 'border-rose-400/55 bg-rose-500/20 text-rose-200'
              }`}
            >
              {pingMs} ms · {pingMs < 60 ? 'Good' : pingMs <= 140 ? 'Fair' : 'Unstable'}
            </span>
          )}
        </div>

        {/* Center Scoreboard & Match Timer (Mirrors Left/Right automatically when Flipped POV is active!) */}
        <div className="flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/95 px-3 py-1 font-mono">
          {flippedOverhead ? (
            <>
              <span
                className={`max-w-[90px] truncate text-xs font-extrabold sm:max-w-[130px] ${
                  mySide === 'away' ? 'text-sky-300' : 'text-slate-200'
                }`}
              >
                {hud.awayName}
              </span>
              <span className="rounded-lg bg-slate-950 px-2.5 py-0.5 text-sm font-black text-white">
                {hud.scoreAway} : {hud.scoreHome}
              </span>
              <span
                className={`max-w-[90px] truncate text-xs font-extrabold sm:max-w-[130px] ${
                  mySide === 'home' ? 'text-[#F05A1A]' : 'text-slate-200'
                }`}
              >
                {hud.homeName}
              </span>
            </>
          ) : (
            <>
              <span
                className={`max-w-[90px] truncate text-xs font-extrabold sm:max-w-[130px] ${
                  mySide === 'home' ? 'text-[#F05A1A]' : 'text-slate-200'
                }`}
              >
                {hud.homeName}
              </span>
              <span className="rounded-lg bg-slate-950 px-2.5 py-0.5 text-sm font-black text-white">
                {hud.scoreHome} : {hud.scoreAway}
              </span>
              <span
                className={`max-w-[90px] truncate text-xs font-extrabold sm:max-w-[130px] ${
                  mySide === 'away' ? 'text-sky-300' : 'text-slate-200'
                }`}
              >
                {hud.awayName}
              </span>
            </>
          )}
          <span
            className={`ml-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
              hud.overtime
                ? 'animate-pulse bg-amber-500/20 text-amber-300'
                : 'bg-slate-800 text-slate-200'
            }`}
          >
            {hud.overtime ? 'OT' : formatMatchTimer(hud.matchTimeRemaining)}
          </span>
        </div>

        {/* Right Controls: Camera, Sound, Phone QR (connect mid-game anytime!), Settings, Fullscreen */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleCamera}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-[11px] font-bold text-slate-200 hover:bg-slate-800"
            title="Switch Camera (Overhead / Top View / Chase)"
          >
            <Camera className="h-3.5 w-3.5 text-sky-400" />
            <span className="hidden md:inline">{cameraModeLabel(cameraMode)}</span>
          </button>
          <button
            type="button"
            onClick={handleToggleFlipCamera}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1.5 font-mono text-[11px] font-bold transition-colors ${
              flippedOverhead
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
            }`}
            title="Flip Camera Side (Put Your Team on the Left)"
          >
            <FlipHorizontal2 className="h-3.5 w-3.5 text-sky-400" />
            <span className="hidden md:inline">Flip</span>
          </button>
          <button
            type="button"
            onClick={handleToggleMute}
            className="inline-flex cursor-pointer items-center rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-200 hover:bg-slate-800"
            title={muted ? 'Unmute Sound' : 'Mute Sound'}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5 text-emerald-400" />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (matchInfo?.role === 'guest') {
                setInputMode('phone');
              }
              setQrModalOpen(true);
            }}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-bold ${
              hud.phoneLinked
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                : inputMode === 'phone'
                  ? 'border-rose-500/60 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                  : 'border-[#F05A1A]/50 bg-[#F05A1A]/15 text-[#F05A1A] hover:bg-[#F05A1A]/25'
            }`}
            title="Connect Phone Controller via QR (even mid-game!)"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {hud.phoneLinked ? 'Phone Linked' : 'Phone QR'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-200 hover:bg-slate-800"
            title="Settings, Colors & Keyboard Keybinds"
          >
            <Settings className="h-3.5 w-3.5 text-[#F05A1A]" />
            <span className="hidden sm:inline">Settings</span>
          </button>
          {isTouchDevice && !hud.phoneLinked && (
            <button
              type="button"
              onClick={() => {
                setTouchControlStyle((prev) => (prev === 'erovoutika' ? 'joystick' : 'erovoutika'));
                window.setTimeout(() => sceneRef.current?.resize(), 60);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2 py-1 font-mono text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
              title="Switch Touch Controls (Erovoutika Pad vs 360° Joystick)"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              <span>{touchControlStyle === 'erovoutika' ? 'Pad' : 'Stick'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="inline-flex cursor-pointer items-center rounded-lg border border-sky-400/45 bg-sky-500/15 p-1.5 text-sky-300 hover:bg-sky-500/25"
            title="Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* Main 3D Arena Viewport (with Mobile Erovoutika Wings / Joystick when playing PVP on phone) */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {isTouchDevice && !hud.phoneLinked && hud.phase !== 'GAME_OVER' && touchControlStyle === 'erovoutika' && (
          <ErovoutikaThrottleWing
            speedLevel={SPEED_PRESET_LEVEL[speedPreset]}
            onThrottleChange={(t, active) => {
              touchDriveRef.current = {
                ...touchDriveRef.current,
                throttle: t,
                active: active || Math.abs(touchDriveRef.current.turn) > 0.01,
                mode: 'car',
              };
            }}
            onSpeedChange={(lv) => {
              const next: SpeedPreset = lv <= 4 ? 'low' : lv <= 7 ? 'med' : 'high';
              setSpeedPreset(next);
              speedPresetRef.current = next;
            }}
            onStop={() => {
              touchDriveRef.current = { throttle: 0, turn: 0, active: false, mode: 'car' };
              touchBoostRef.current = false;
              boostHeldRef.current = false;
              setTouchBoostHeld(false);
              setBoostHeld(false);
            }}
          />
        )}

        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div ref={canvasWrapRef} className="h-full w-full" />

          {isTouchDevice && !hud.phoneLinked && hud.phase !== 'GAME_OVER' && touchControlStyle === 'joystick' && (
            <MobileJoystick
              darkMode
              speedLevel={SPEED_PRESET_LEVEL[speedPreset]}
              boosting={touchBoostHeld}
              boostEnergy={boostEnergy}
              onChange={(out: JoystickOutput) => {
                touchDriveRef.current = {
                  throttle: out.throttle,
                  turn: out.turn,
                  active: out.active,
                  mode: 'arcade',
                };
              }}
              onSpeedChange={(lv) => {
                const next: SpeedPreset = lv <= 4 ? 'low' : lv <= 7 ? 'med' : 'high';
                setSpeedPreset(next);
                speedPresetRef.current = next;
              }}
              onStop={() => {
                touchDriveRef.current = { throttle: 0, turn: 0, active: false, mode: 'arcade' };
                touchBoostRef.current = false;
                boostHeldRef.current = false;
                setTouchBoostHeld(false);
                setBoostHeld(false);
              }}
              onBoostChange={(b) => {
                touchBoostRef.current = b;
                boostHeldRef.current = b;
                setTouchBoostHeld(b);
                setBoostHeld(b);
              }}
            />
          )}

        {/* Pre-Match Barrier & Ready Top Pill */}
        {hud.phase === 'READY' && !opponentDisconnected && (
          <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3">
            <div className="flex flex-col items-center gap-0.5 rounded-2xl border border-amber-400/65 bg-slate-950/95 px-5 py-2 text-center shadow-2xl">
              <span className="font-mono text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                Center Barrier Active · Position on Your Side &amp; Tap READY ({readyTotal}/2)
                {readyDeadlineSec !== null ? ` · ${readyDeadlineSec}s` : ''}
              </span>
              <span className="font-mono text-[10px] text-slate-300">
                Barrier drops automatically after both players are READY and 3 · 2 · 1 finishes!
              </span>
            </div>
          </div>
        )}

        {/* Non-blocking Opponent Reconnecting Pill (15s grace period without freezing your screen) */}
        {reconnectingSec !== null && !opponentDisconnected && hud.phase !== 'GAME_OVER' && (
          <div className="pointer-events-none absolute inset-x-0 top-14 z-30 flex justify-center px-3">
            <span className="rounded-full border border-amber-400/70 bg-slate-950/95 px-4 py-1 font-mono text-[11px] font-extrabold text-amber-200 shadow-xl">
              Opponent Reconnecting… ({reconnectingSec}s) · Your arena stays live
            </span>
          </div>
        )}

        {autoPerfToast && (
          <div className="pointer-events-none absolute inset-x-0 bottom-14 z-30 flex justify-center px-3">
            <span className="rounded-full border border-sky-400/60 bg-slate-950/95 px-4 py-1 font-mono text-[11px] font-bold text-sky-200 shadow-xl">
              Auto-Performance Mode enabled for smoother FPS
            </span>
          </div>
        )}

        {/* 3 · 2 · 1 Kickoff Countdown Overlay */}
        {hud.phase === 'COUNTDOWN' && hud.countdownInt > 0 && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/40">
            <div className="flex flex-col items-center gap-1 rounded-3xl border-2 border-sky-400/80 bg-slate-900/95 px-12 py-7 text-center shadow-2xl">
              <span className="font-mono text-xs font-extrabold uppercase tracking-[0.25em] text-sky-300">
                Barrier Dropping In
              </span>
              <span className="animate-bounce font-display text-7xl font-black text-white">
                {hud.countdownInt}
              </span>
            </div>
          </div>
        )}

        {/* GO! Start Flash */}
        {hud.startFlash && hud.phase === 'PLAYING' && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <span className="rounded-3xl border-2 border-emerald-400 bg-slate-950/90 px-10 py-4 font-display text-5xl font-black tracking-wider text-emerald-300 shadow-2xl">
              GO!
            </span>
          </div>
        )}

        {/* GOAL! Banner */}
        {hud.goalBanner && hud.lastScorer && hud.phase !== 'GAME_OVER' && (
          <div className="pointer-events-none absolute inset-x-0 top-6 z-30 flex justify-center">
            <div className="rounded-2xl border-2 border-amber-400 bg-slate-950/90 px-7 py-2.5 text-center shadow-2xl">
              <span className="font-display text-3xl font-black tracking-wider text-amber-300">
                GOAL! · {hud.lastScorer === 'home' ? hud.homeName : hud.awayName}
              </span>
            </div>
          </div>
        )}

        {/* Floating Deadlock / Idle Ball Reset Pill */}
        {hud.phase === 'PLAYING' && (hud.deadlockCount !== null || hud.idleCountdown !== null) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center">
            <span className="rounded-full border border-amber-400/80 bg-slate-950/95 px-4 py-1 font-mono text-xs font-extrabold text-amber-200 shadow-lg">
              {hud.deadlockCount !== null
                ? `BALL LOCKED · ${hud.deadlockCount} / 3`
                : `IDLE RESET · ${hud.idleCountdown?.toFixed(1)}s`}
            </span>
          </div>
        )}

        {/* Opponent Disconnected Overlay */}
        {opponentDisconnected && hud.phase !== 'GAME_OVER' && (
          <div
            className={`absolute inset-0 z-40 flex items-center justify-center p-4 ${
              isFullscreen ? 'bg-slate-950/90' : 'bg-slate-950/80 backdrop-blur-sm'
            }`}
          >
            <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl border border-rose-500/60 bg-slate-900 p-6 text-center shadow-2xl">
              <h2 className="font-display text-2xl font-extrabold text-rose-400">
                Opponent Left Match
              </h2>
              <p className="font-mono text-xs text-slate-300">
                Your opponent disconnected from the 1v1 room. Jump back into queue for a fresh match!
              </p>
              <div className="flex w-full gap-2">
                <button
                  type="button"
                  title="Find a new 1v1 online opponent"
                  onClick={() => {
                    cleanupNetwork(false);
                    if (inputMode === 'phone') {
                      setStage('setup');
                    } else {
                      startQueue(playerName, false);
                    }
                  }}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#F05A1A] py-2.5 font-display text-xs font-extrabold text-white hover:brightness-110"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Queue Again
                </button>
                <button
                  type="button"
                  title="Return to E-Robot Soccer main menu"
                  onClick={handleBackToMenu}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* GAME OVER: YOU WIN! / YOU LOSE */}
        {hud.phase === 'GAME_OVER' && (
          <div
            className={`absolute inset-0 z-40 flex items-center justify-center p-4 ${
              isFullscreen ? 'bg-slate-950/90' : 'bg-slate-950/80 backdrop-blur-md'
            }`}
          >
            <div
              className={`flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border-2 bg-slate-900/95 p-7 text-center shadow-2xl ${
                myWon ? 'border-emerald-400/80 shadow-emerald-500/20' : 'border-rose-500/80 shadow-rose-500/20'
              }`}
            >
              {myWon && <Crown className="h-12 w-12 text-amber-400" />}
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-slate-400">
                1v1 Match Complete
              </span>
              <h2
                className={`font-display text-5xl font-black tracking-tight ${
                  myWon ? 'text-emerald-300' : 'text-rose-400'
                }`}
              >
                {myWon ? 'YOU WIN!' : 'YOU LOSE'}
              </h2>
              <div className="rounded-2xl border border-slate-700 bg-slate-950 px-5 py-2 font-mono text-base font-extrabold text-white">
                {hud.homeName} <span className="mx-2 text-amber-300">{hud.scoreHome} – {hud.scoreAway}</span>{' '}
                {hud.awayName}
              </div>
              <div className="mt-2 flex w-full gap-2.5">
                <button
                  type="button"
                  title="Queue for another 1v1 online match"
                  onClick={handleQueueAgain}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#F05A1A] py-3 font-display text-sm font-extrabold text-white shadow-lg hover:brightness-110"
                >
                  <Zap className="h-4 w-4" />
                  Queue Again
                </button>
                <button
                  type="button"
                  title="Return to E-Robot Soccer main menu"
                  onClick={handleBackToMenu}
                  className="cursor-pointer rounded-2xl border border-slate-700 bg-slate-800 px-5 py-3 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        )}
        </div>

        {isTouchDevice && !hud.phoneLinked && hud.phase !== 'GAME_OVER' && touchControlStyle === 'erovoutika' && (
          <ErovoutikaSteerWing
            boosting={touchBoostHeld}
            boostEnergy={boostEnergy}
            invertSteer={invertSteer}
            onTurnChange={(turn, active) => {
              touchDriveRef.current = {
                ...touchDriveRef.current,
                turn,
                active: active || Math.abs(touchDriveRef.current.throttle) > 0.01,
                mode: 'car',
              };
            }}
            onBoostChange={(b) => {
              touchBoostRef.current = b;
              boostHeldRef.current = b;
              setTouchBoostHeld(b);
              setBoostHeld(b);
            }}
          />
        )}
      </div>

      {/* Bottom Compact Control & Ready Strip */}
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-slate-950/95 px-3 py-2">
        {/* Left: Speed Presets (Soccer only) + Finite Boost Energy Bar */}
        <div className="flex items-center gap-2.5">
          {!isSumo && (
          <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 p-0.5 font-mono text-[10px]">
            {(['low', 'med', 'high'] as const).map((p, idx) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setSpeedPreset(p);
                  speedPresetRef.current = p;
                }}
                className={`cursor-pointer rounded-lg px-2.5 py-1 font-bold uppercase ${
                  speedPreset === p
                    ? 'bg-[#F05A1A] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
                title={`Speed ${p.toUpperCase()} (Key ${idx + 1})`}
              >
                {p}
              </button>
            ))}
          </div>
          )}

          <div
            className={`flex items-center gap-2 rounded-xl border px-2.5 py-1 ${
              boostEnergy <= 0
                ? 'border-rose-500/60 bg-rose-500/15'
                : 'border-amber-400/40 bg-amber-500/10'
            }`}
          >
            <Zap
              className={`h-3.5 w-3.5 ${
                boostEnergy <= 0
                  ? 'text-rose-400'
                  : boostHeld
                    ? 'text-amber-300'
                    : 'text-amber-400/80'
              }`}
            />
            <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-900 sm:w-28">
              <div
                className={`h-full rounded-full transition-[width] duration-75 ${
                  boostEnergy <= 15
                    ? 'bg-rose-500'
                    : boostHeld
                      ? 'bg-white'
                      : 'bg-gradient-to-r from-amber-400 to-emerald-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, boostEnergy))}%` }}
              />
            </div>
            <span
              className={`font-mono text-[10px] font-bold ${
                boostEnergy <= 0 ? 'text-rose-300' : 'text-amber-200'
              }`}
            >
              {boostEnergy <= 0 ? 'EMPTY' : `${boostEnergy}%`}
            </span>
          </div>
        </div>

        {/* Center: Prominent READY button during READY phase */}
        {hud.phase === 'READY' && (
          <button
            type="button"
            disabled={hud.phoneLinked}
            title={
              hud.phoneLinked
                ? 'Tap READY on your paired Phone Controller'
                : myReady
                  ? 'Cancel your ready status'
                  : 'Mark yourself ready to begin the 3-2-1 kickoff countdown'
            }
            onClick={toggleReady}
            className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-5 py-1.5 font-display text-xs font-extrabold uppercase tracking-wider transition-all ${
              hud.phoneLinked
                ? 'cursor-not-allowed border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                : myReady
                  ? 'cursor-pointer border-rose-400 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                  : 'animate-pulse cursor-pointer border-emerald-400 bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30 hover:bg-emerald-400'
            }`}
          >
            {hud.phoneLinked ? (
              <>
                <Smartphone className="h-3.5 w-3.5" />
                {myReady ? 'Phone READY ✓' : 'Tap READY on Phone'}
              </>
            ) : myReady ? (
              <>
                <X className="h-3.5 w-3.5" />
                Cancel Ready ({readyTotal}/2)
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                READY ({readyTotal}/2)
              </>
            )}
          </button>
        )}

        {/* Right: Active Input Hint (Shows side-aware D/A forward or custom keys!) */}
        <div className="hidden items-center gap-2 font-mono text-[10px] text-slate-400 md:flex">
          {hud.phoneLinked || inputMode === 'phone' ? (
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <Smartphone className="h-3.5 w-3.5" />
              Phone Controller Mode
            </span>
          ) : controlMode === 'arcade' ? (
            <span>
              <strong className="text-slate-200">WASD / Arrows</strong> 360° Move ·{' '}
              <strong className="text-amber-300">{formatKeyCode(activeBinds.boost)}</strong> Boost ·{' '}
              <strong className="text-emerald-300">{formatKeyCode(activeBinds.ready)}</strong> Ready
            </span>
          ) : (
            <span>
              <strong className="text-white">{formatKeyCode(activeBinds.forward)}</strong> Fwd ·{' '}
              <strong className="text-slate-200">{formatKeyCode(activeBinds.reverse)}</strong> Rev ·{' '}
              <strong className="text-slate-200">
                {formatKeyCode(activeBinds.steerLeft)}/{formatKeyCode(activeBinds.steerRight)}
              </strong>{' '}
              Steer ·{' '}
              <strong className="text-amber-300">{formatKeyCode(activeBinds.boost)}</strong> Boost ·{' '}
              <strong className="text-emerald-300">{formatKeyCode(activeBinds.ready)}</strong> Ready
            </span>
          )}
        </div>
      </footer>

      {/* PHONE CONTROLLER QR MODAL (Connect or Reconnect Phone anytime, even mid-game!) */}
      {qrModalOpen && matchInfo && (
        <div
          onClick={() => setQrModalOpen(false)}
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
            isFullscreen ? 'bg-slate-950/95' : 'bg-slate-950/85 backdrop-blur-md'
          }`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl border border-[#F05A1A]/50 bg-slate-900 p-5 text-center shadow-2xl"
          >
            <div className="flex w-full items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[#F05A1A]" />
                <h3 className="font-display text-sm font-extrabold text-white">
                  Phone Controller QR ({mySide === 'home' ? 'P1' : 'P2'})
                </h3>
              </div>
              <button
                type="button"
                title="Close Phone Controller QR modal"
                onClick={() => setQrModalOpen(false)}
                className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-white p-2.5 shadow-xl">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Phone Controller QR" className="h-44 w-44" />
              ) : (
                <div className="h-44 w-44 animate-pulse rounded-xl bg-slate-200" />
              )}
            </div>

            <div className="flex items-center gap-2 font-mono text-xs">
              <span className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 font-bold text-white">
                CODE: <span className="text-[#F05A1A]">{matchInfo.roomCode}</span>
              </span>
              <span
                className={`rounded-lg px-2.5 py-1 text-[10.5px] font-bold ${
                  hud.phoneLinked
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {hud.phoneLinked ? 'PHONE LINKED ✓' : 'SCAN ON PHONE'}
              </span>
            </div>

            <button
              type="button"
              title="Copy direct Phone Controller join link to clipboard"
              onClick={handleCopyPhoneLink}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 py-2 font-mono text-xs font-bold text-sky-300 hover:bg-sky-500/25"
            >
              {copiedQr ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedQr ? 'Copied Controller Link!' : 'Copy Phone Controller Link'}
            </button>

            {matchInfo.role === 'guest' && inputMode === 'phone' && (
              <button
                type="button"
                title="Switch control input back to PC Keyboard"
                onClick={() => {
                  setInputMode('keyboard');
                  setQrModalOpen(false);
                }}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 py-2 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                <Keyboard className="h-3.5 w-3.5" />
                Switch Back to PC Keyboard
              </button>
            )}
          </div>
        </div>
      )}

      {/* SETTINGS MODAL (Colors, Name, Input Source, AND Keyboard-Exclusive Keybindings!) */}
      {settingsOpen && (
        <div
          onClick={() => {
            setActiveWheel(null);
            setCapturingAction(null);
            setSettingsOpen(false);
          }}
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
            isFullscreen ? 'bg-slate-950/95' : 'bg-slate-950/85 backdrop-blur-md'
          }`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[#F05A1A]" />
                <h2 className="font-display text-base font-extrabold text-white">
                  Match Settings &amp; Controls
                </h2>
              </div>
              <button
                type="button"
                title="Close Match Settings"
                onClick={() => {
                  setActiveWheel(null);
                  setCapturingAction(null);
                  setSettingsOpen(false);
                }}
                className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live Robot Colors & Name */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Palette className="h-3 w-3 text-[#F05A1A]" />
                  Robot Colors &amp; Name (Live Sync)
                </span>
                <button
                  type="button"
                  title="Reset robot colors to team default"
                  onClick={() => {
                    const defHex = mySide === 'home' ? '#F05A1A' : '#38BDF8';
                    setHasCustomColor(false);
                    setBodyColor(defHex);
                    setArmColor(defHex);
                    syncMyProfileLive(playerName, defHex, defHex);
                  }}
                  className="cursor-pointer rounded bg-slate-800 px-2 py-0.5 font-mono text-[9px] font-bold text-sky-300 hover:bg-slate-700"
                >
                  Team Default
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  title="Pick custom robot body color"
                  onClick={() => setActiveWheel((w) => (w === 'body' ? null : 'body'))}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 font-mono text-xs font-bold ${
                    activeWheel === 'body'
                      ? 'border-white bg-slate-800 text-white'
                      : 'border-slate-700 bg-slate-950 text-slate-200'
                  }`}
                >
                  <span>Body</span>
                  <span className="h-4 w-4 rounded-full border border-white/70" style={{ backgroundColor: bodyHex }} />
                </button>
                <button
                  type="button"
                  title="Pick custom robot arm / scoop color"
                  onClick={() => setActiveWheel((w) => (w === 'arm' ? null : 'arm'))}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 font-mono text-xs font-bold ${
                    activeWheel === 'arm'
                      ? 'border-white bg-slate-800 text-white'
                      : 'border-slate-700 bg-slate-950 text-slate-200'
                  }`}
                >
                  <span>Arm</span>
                  <span className="h-4 w-4 rounded-full border border-white/70" style={{ backgroundColor: armHex }} />
                </button>
              </div>
              {activeWheel && (
                <div className="flex flex-col items-center rounded-xl border border-slate-700 bg-slate-950 p-2.5">
                  <ColorWheelPicker
                    value={activeWheel === 'body' ? bodyHex : armHex}
                    onChange={(hex) => {
                      setHasCustomColor(true);
                      if (activeWheel === 'body') {
                        bodyHexRef.current = hex;
                        setBodyColor(hex);
                        syncMyProfileLive(playerNameRef.current, hex, armHexRef.current);
                      } else {
                        armHexRef.current = hex;
                        setArmColor(hex);
                        syncMyProfileLive(playerNameRef.current, bodyHexRef.current, hex);
                      }
                    }}
                  />
                </div>
              )}
              <input
                type="text"
                value={playerName}
                onChange={(e) => {
                  const next = e.target.value.slice(0, 12);
                  setPlayerName(next);
                  syncMyProfileLive(next, bodyHex, armHex);
                }}
                placeholder="PLAYER NAME"
                maxLength={12}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs font-bold uppercase text-white outline-none focus:border-[#F05A1A]"
              />
            </div>

            {/* Input Source: Keyboard vs Phone Controller (Connect mid-game anytime!) */}
            <div className="flex flex-col gap-1.5 border-t border-slate-800 pt-2.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Controller Input
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  title="Drive using PC Keyboard"
                  onClick={() => setInputMode('keyboard')}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border py-2 font-mono text-xs font-bold ${
                    isKeyboardActive
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  PC Keyboard
                </button>
                <button
                  type="button"
                  title="Open Phone Controller QR pairing modal"
                  onClick={() => {
                    if (matchInfo?.role === 'guest') setInputMode('phone');
                    setCapturingAction(null);
                    setSettingsOpen(false);
                    setQrModalOpen(true);
                  }}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border py-2 font-mono text-xs font-bold ${
                    !isKeyboardActive
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Phone QR
                </button>
              </div>
            </div>

            {/* Keyboard-Exclusive Driving Mode & Customizable Keybindings (HIDDEN when Phone Controller is active!) */}
            {isKeyboardActive && (
              <>
                <div className="grid grid-cols-3 gap-1.5 border-t border-slate-800 pt-2.5">
                  <button
                    type="button"
                    title="Car Steering: forward/reverse throttle with left/right steering"
                    onClick={() => {
                      setControlMode('car');
                      controlModeRef.current = 'car';
                    }}
                    className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2 font-mono text-[10px] font-bold ${
                      controlMode === 'car'
                        ? 'border-sky-400 bg-sky-500/20 text-sky-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    <Gamepad2 className="h-3.5 w-3.5" />
                    Car Steer
                  </button>
                  <button
                    type="button"
                    title="360° Arcade: screen-relative directional movement"
                    onClick={() => {
                      setControlMode('arcade');
                      controlModeRef.current = 'arcade';
                    }}
                    className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2 font-mono text-[10px] font-bold ${
                      controlMode === 'arcade'
                        ? 'border-sky-400 bg-sky-500/20 text-sky-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    360° Arcade
                  </button>
                  <button
                    type="button"
                    title="Invert left/right car steering direction"
                    onClick={() => {
                      setInvertSteer((v) => !v);
                      invertSteerRef.current = !invertSteerRef.current;
                    }}
                    className={`cursor-pointer rounded-xl border py-2 font-mono text-[10px] font-bold ${
                      invertSteer
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    Invert: {invertSteer ? 'ON' : 'OFF'}
                  </button>
                </div>

                {renderKeybindEditor(mySide)}
              </>
            )}

            <button
              type="button"
              title="Close Match Settings"
              onClick={() => {
                setActiveWheel(null);
                setCapturingAction(null);
                setSettingsOpen(false);
              }}
              className="w-full cursor-pointer rounded-xl bg-emerald-500 py-2.5 font-display text-sm font-extrabold text-slate-950 hover:bg-emerald-400"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* LEAVE LIVE 1V1 MATCH CONFIRMATION MODAL */}
      {leaveConfirmOpen && (
        <div
          onClick={() => setLeaveConfirmOpen(false)}
          className={`fixed inset-0 z-[70] flex items-center justify-center p-4 ${
            isFullscreen ? 'bg-slate-950/95' : 'bg-slate-950/85 backdrop-blur-md'
          }`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-sm flex-col gap-3.5 rounded-3xl border border-slate-700 bg-slate-900 p-5 text-center shadow-2xl"
          >
            <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
              Leave 1v1 Match?
            </span>
            <h3 className="font-display text-xl font-extrabold text-white">
              Quit Current Match?
            </h3>
            <p className="font-mono text-xs leading-relaxed text-slate-300">
              You are currently in a live 1v1 match against{' '}
              <strong className="text-white">
                {mySide === 'home' ? hud.awayName : hud.homeName}
              </strong>
              . Leaving now will disconnect the match.
            </p>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                title="Stay in the current 1v1 match"
                onClick={() => setLeaveConfirmOpen(false)}
                className="flex-1 cursor-pointer rounded-xl bg-emerald-500 py-2.5 font-display text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                Continue Playing
              </button>
              <button
                type="button"
                title="Disconnect and exit to the main menu"
                onClick={handleBackToMenu}
                className="flex-1 cursor-pointer rounded-xl border border-rose-500/50 bg-rose-500/15 py-2.5 font-mono text-xs font-extrabold text-rose-300 hover:bg-rose-500/25"
              >
                Leave Match
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
