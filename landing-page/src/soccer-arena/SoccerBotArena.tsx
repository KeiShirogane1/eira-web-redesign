import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Bot,
  Camera,
  Check,
  Copy,
  Eye,
  FlipHorizontal2,
  Gamepad2,
  Keyboard,
  Lock,
  Maximize2,
  Minimize2,
  Palette,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Unplug,
  Users,
  Swords,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import QRCode from 'qrcode';
import { ColorWheelPicker } from './ColorWheelPicker';
import {
  loadPcKeybinds,
  PC_KEYBINDS_UPDATED_EVENT,
  type PcKeybinds,
} from '../shared/pcKeybinds';
import { PcKeyMountPanel } from '../shared/PcKeyMountPanel';
import { GameSettingsMenuModal } from '../shared/GameSettingsMenuModal';
import { AllyRepairPipCamera, preloadRepairRobotGlb, RobotRepairPuzzle } from './RobotRepairPuzzle';
import { FinalTenCountdown } from './tournament/ChampionConfetti';
import { ErovoutikaSteerWing, ErovoutikaThrottleWing } from './ErovoutikaSideDock';
import { MobileJoystick, type JoystickOutput } from './MobileJoystick';
import {
  buildRoomJoinUrl,
  createArenaWirelessHost,
  publishLiveRoomToRelay,
  removeLiveRoomFromRelay,
  type ArenaWirelessHost,
  type RestartVoteInfo,
  type WirelessHostStatus,
} from './wirelessLink';
import {
  BOOST_SPEED_LEVEL,
  createInitialMatchState,
  DEFAULT_CPU_DIFFICULTY,
  DEFAULT_SPEED_LEVEL,
  DEFAULT_TARGET_SCORE,
  getArenaDimForMode,
  getMatchDurationSeconds,
  repairRobot,
  resetFullMatch,
  setCpuDifficulty,
  setMatchMode,
  setRobotColors,
  setTargetScore,
  speedLevelToPwm,
  startCountdownInPlace,
  startKickoffCountdown,
  stepBallInGoalNet,
  stepMatchPhysics,
  triggerRobotBreakdown,
  updateRobotRepairProgress,
} from './physics';
import {
  deriveStakesBanner,
  MatchBroadcastOverlay,
  ReplayRingBuffer,
  unlockRobotAnnouncer,
  useMatchBroadcastSequence,
  type BroadcastCinematicPhase,
  type BroadcastOutcomeKind,
  type ReplayFrame,
} from '../shared/cinematics';
import {
  lerpAngle,
  sampleReplayFramePair,
} from '../shared/cinematics/matchBroadcastTypes';
import { createSoccerArenaScene, type SoccerArenaSceneController } from './scene';
import {
  isSoundMuted,
  playBallKick,
  playBoostWhoosh,
  playCountdownTick,
  playDeadlockTick,
  playGoalHorn,
  playOvertimeSiren,
  playRobotClash,
  playWallHit,
  playWhistleStart,
  setSoundMuted,
  unlockAudio,
} from './soundFx';
import {
  ALL_PLAYER_SLOTS,
  cameraModeLabel,
  nextCameraMode,
  pickRandomArenaBackdrop,
  resolveRobotHex,
  type CameraMode,
  type CpuDifficulty,
  type DriveInput,
  type GameMode,
  type MatchPhase,
  type MatchState,
  type PlayerSlot,
  type RobotColor,
  type TeamSide,
} from './types';

export interface SoccerBotArenaProps {
  darkMode: boolean;
  /** Solo/local Practice Match mode: opens straight into 1vCPU, 1v1, and 3v3 Solo Player without multi-phone QR setup */
  practiceSolo?: boolean;
}

interface SlotDescriptor {
  slot: PlayerSlot;
  label: string;
  teamLabel: string;
  body: RobotColor;
  arm: RobotColor;
}

function formatMatchClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function isTeamPracticeMode(mode: GameMode): boolean {
  return mode === '2v2-cpu' || mode === '3v3-cpu' || mode === '5v5-cpu';
}

function isHomeSlotForMode(slot: PlayerSlot, mode: GameMode): boolean {
  if (mode === '5v5-cpu') {
    return slot === 'p1' || slot === 'p2' || slot === 'p3' || slot === 'p4' || slot === 'p5';
  }
  if (mode === '3v3-cpu') return slot === 'p1' || slot === 'p2' || slot === 'p3';
  if (mode === '2v2-cpu') return slot === 'p1' || slot === 'p2';
  return slot === 'p1';
}

function defaultTeamNamesForMode(mode: GameMode): { home: string; away: string } {
  if (isTeamPracticeMode(mode)) return { home: 'BLUE', away: 'ORANGE' };
  if (mode === '2p-1v1') return { home: 'P1', away: 'P2' };
  return { home: 'YOU', away: 'CPU' };
}

function getSlotsForMode(mode: GameMode): SlotDescriptor[] {
  if (mode === '1v1-cpu') {
    return [{ slot: 'p1', label: 'Player 1', teamLabel: 'Orange', body: 'orange', arm: 'orange' }];
  }
  if (mode === '2p-1v1') {
    return [
      { slot: 'p1', label: 'Player 1', teamLabel: 'Orange', body: 'orange', arm: 'orange' },
      { slot: 'p2', label: 'Player 2', teamLabel: 'Blue', body: 'blue', arm: 'blue' },
    ];
  }
  if (mode === '2v2-cpu') {
    return [
      { slot: 'p1', label: 'Player 1', teamLabel: 'Blue Team', body: 'blue', arm: 'orange' },
      { slot: 'p2', label: 'Player 2', teamLabel: 'Blue Team', body: 'blue', arm: 'red' },
      { slot: 'p3', label: 'Player 3', teamLabel: 'Orange Team', body: 'orange', arm: 'orange' },
      { slot: 'p4', label: 'Player 4', teamLabel: 'Orange Team', body: 'orange', arm: 'blue' },
    ];
  }
  if (mode === '5v5-cpu') {
    return [
      { slot: 'p1', label: 'Player 1', teamLabel: 'Blue Team', body: 'blue', arm: 'orange' },
      { slot: 'p2', label: 'Player 2', teamLabel: 'Blue Team', body: 'blue', arm: 'red' },
      { slot: 'p3', label: 'Player 3', teamLabel: 'Blue Team', body: 'blue', arm: 'blue' },
      { slot: 'p4', label: 'Player 4', teamLabel: 'Blue Team', body: 'blue', arm: 'green' },
      { slot: 'p5', label: 'Player 5', teamLabel: 'Blue Team', body: 'blue', arm: 'yellow' },
      { slot: 'p6', label: 'Player 6', teamLabel: 'Orange Team', body: 'orange', arm: 'orange' },
      { slot: 'p7', label: 'Player 7', teamLabel: 'Orange Team', body: 'orange', arm: 'red' },
      { slot: 'p8', label: 'Player 8', teamLabel: 'Orange Team', body: 'orange', arm: 'blue' },
      { slot: 'p9', label: 'Player 9', teamLabel: 'Orange Team', body: 'orange', arm: 'green' },
      { slot: 'p10', label: 'Player 10', teamLabel: 'Orange Team', body: 'orange', arm: 'yellow' },
    ];
  }
  return [
    { slot: 'p1', label: 'Player 1', teamLabel: 'Blue Team', body: 'blue', arm: 'orange' },
    { slot: 'p2', label: 'Player 2', teamLabel: 'Blue Team', body: 'blue', arm: 'red' },
    { slot: 'p3', label: 'Player 3', teamLabel: 'Blue Team', body: 'blue', arm: 'blue' },
    { slot: 'p4', label: 'Player 4', teamLabel: 'Orange Team', body: 'orange', arm: 'orange' },
    { slot: 'p5', label: 'Player 5', teamLabel: 'Orange Team', body: 'orange', arm: 'red' },
    { slot: 'p6', label: 'Player 6', teamLabel: 'Orange Team', body: 'orange', arm: 'blue' },
  ];
}

interface HudSnapshot {
  mode: GameMode;
  phase: MatchPhase;
  scoreHome: number;
  scoreAway: number;
  matchTimeRemaining: number;
  overtime: boolean;
  lastScorer: TeamSide | null;
  goalBannerActive: boolean;
  countdownLabel: '3' | '2' | '1' | 'START!' | null;
  deadlockCount: 1 | 2 | 3 | null;
  idleCountdown: number | null;
  pwmLeft: number;
  pwmRight: number;
  speedPwm: number;
  boostEnergy: number;
}

type TouchControlStyle = 'erovoutika' | 'joystick';
type PhoneBoostMode = 'hold' | 'toggle';
const PRACTICE_CONTROL_STYLE_KEY = 'erovoutika-practice-control-style';
const PHONE_BOOST_MODE_KEY = 'erovoutika-phone-boost-mode';
const PHONE_INVERT_STEER_KEY = 'erovoutika-phone-invert-steer';
const LIVE_ROOMS_STORAGE_KEY = 'erovoutika_live_rooms_v1';
const LIVE_ROOMS_CHANNEL = 'erovoutika-live-rooms-v1';
const LIVE_ROOM_STALE_MS = 12_000;

interface LiveRoomDirectoryEntry {
  roomCode: string;
  category: 'pvp' | 'practice';
  mode: GameMode;
  homeName: string;
  awayName: string;
  scoreHome: number;
  scoreAway: number;
  phase: MatchPhase;
  updatedAt: number;
}

function upsertPracticeLiveRoom(entry: LiveRoomDirectoryEntry, channel: BroadcastChannel | null): void {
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
    // ignore storage errors
  }
  try {
    channel?.postMessage({ type: 'upsert', room: entry });
  } catch {
    // ignore channel errors
  }
}

function removePracticeLiveRoom(roomCode: string, channel: BroadcastChannel | null): void {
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

const PRACTICE_COLOR_PRESETS = [
  '#F05A1A',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#F8FAFC',
] as const;

function loadTouchControlStyle(): TouchControlStyle {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(PRACTICE_CONTROL_STYLE_KEY);
      if (saved === 'erovoutika' || saved === 'joystick') return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'joystick';
}

function loadPhoneBoostMode(): PhoneBoostMode {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(PHONE_BOOST_MODE_KEY);
      if (saved === 'hold' || saved === 'toggle') return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'hold';
}

function loadPhoneInvertSteer(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(PHONE_INVERT_STEER_KEY) === 'true';
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

function detectMobileViewport(w: number, h: number, coarse: boolean): boolean {
  const minDim = Math.min(w, h);
  const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  return coarse || (touchPoints > 0 && minDim < 1024) || minDim <= 500;
}

interface SoccerReplayRobot {
  id: string;
  slot: PlayerSlot;
  team: TeamSide;
  color: RobotColor;
  armColor: RobotColor;
  playerName?: string;
  hidden?: boolean;
  broken?: boolean;
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  pwmLeft: number;
  pwmRight: number;
  wheelAngleLeft: number;
  wheelAngleRight: number;
}

interface SoccerReplaySnapshot {
  mode: GameMode;
  arenaBackdrop: MatchState['arenaBackdrop'];
  scoreHome: number;
  scoreAway: number;
  lastScorer: TeamSide | null;
  goalBannerTimer: number;
  goalRespawnTimer: number;
  overtime: boolean;
  ballX: number;
  ballZ: number;
  ballVx: number;
  ballVz: number;
  ballRadius: number;
  robots: SoccerReplayRobot[];
}

function cloneSoccerReplaySnapshot(s: MatchState): SoccerReplaySnapshot {
  const robots: SoccerReplayRobot[] = new Array(s.robots.length);
  for (let i = 0; i < s.robots.length; i++) {
    const r = s.robots[i];
    robots[i] = {
      id: r.id,
      slot: r.slot,
      team: r.team,
      color: r.color,
      armColor: r.armColor,
      playerName: r.playerName,
      hidden: r.hidden,
      broken: r.broken,
      x: r.x,
      z: r.z,
      heading: r.heading,
      vx: r.vx,
      vz: r.vz,
      pwmLeft: r.pwmLeft,
      pwmRight: r.pwmRight,
      wheelAngleLeft: r.wheelAngleLeft,
      wheelAngleRight: r.wheelAngleRight,
    };
  }
  return {
    mode: s.mode,
    arenaBackdrop: s.arenaBackdrop,
    scoreHome: s.scoreHome,
    scoreAway: s.scoreAway,
    lastScorer: s.lastScorer,
    goalBannerTimer: s.goalBannerTimer,
    goalRespawnTimer: s.goalRespawnTimer,
    overtime: s.overtime,
    ballX: s.ball.x,
    ballZ: s.ball.z,
    ballVx: s.ball.vx,
    ballVz: s.ball.vz,
    ballRadius: s.ball.radius,
    robots,
  };
}

function hydrateReplayMatchState(
  target: MatchState,
  snapA: SoccerReplaySnapshot,
  snapB: SoccerReplaySnapshot,
  alpha: number,
): MatchState {
  const t = Math.max(0, Math.min(1, alpha));
  const pick = t >= 0.5 ? snapB : snapA;
  target.mode = pick.mode;
  target.phase = 'PLAYING';
  target.arenaBackdrop = pick.arenaBackdrop;
  target.scoreHome = pick.scoreHome;
  target.scoreAway = pick.scoreAway;
  target.lastScorer = pick.lastScorer;
  target.goalBannerTimer = pick.goalBannerTimer;
  target.goalRespawnTimer = pick.goalRespawnTimer;
  target.overtime = pick.overtime;
  target.deadlockCount = null;
  target.idleCountdown = null;
  target.ball.x = snapA.ballX + (snapB.ballX - snapA.ballX) * t;
  target.ball.z = snapA.ballZ + (snapB.ballZ - snapA.ballZ) * t;
  target.ball.vx = snapA.ballVx + (snapB.ballVx - snapA.ballVx) * t;
  target.ball.vz = snapA.ballVz + (snapB.ballVz - snapA.ballVz) * t;
  target.ball.radius = pick.ballRadius;
  if (target.events) target.events.length = 0;

  // Resize/reuse robot objects in-place (zero per-frame GC during 60fps replay playback)
  const robotsA = snapA.robots;
  const robotsB = snapB.robots;
  while (target.robots.length > robotsA.length) {
    target.robots.pop();
  }
  for (let i = 0; i < robotsA.length; i++) {
    const ra = robotsA[i];
    let rb = i < robotsB.length && robotsB[i].id === ra.id ? robotsB[i] : ra;
    if (rb === ra && robotsB !== robotsA) {
      for (let j = 0; j < robotsB.length; j++) {
        if (robotsB[j].id === ra.id) {
          rb = robotsB[j];
          break;
        }
      }
    }
    const rPick = t >= 0.5 ? rb : ra;
    const x = ra.x + (rb.x - ra.x) * t;
    const z = ra.z + (rb.z - ra.z) * t;
    const heading = lerpAngle(ra.heading, rb.heading, t);
    const vx = ra.vx + (rb.vx - ra.vx) * t;
    const vz = ra.vz + (rb.vz - ra.vz) * t;
    const wheelAngleLeft = ra.wheelAngleLeft + (rb.wheelAngleLeft - ra.wheelAngleLeft) * t;
    const wheelAngleRight = ra.wheelAngleRight + (rb.wheelAngleRight - ra.wheelAngleRight) * t;
    let dst = target.robots[i];
    if (!dst) {
      dst = {
        id: rPick.id,
        slot: rPick.slot,
        team: rPick.team,
        color: rPick.color,
        armColor: rPick.armColor,
        playerName: rPick.playerName,
        hidden: rPick.hidden,
        broken: rPick.broken,
        controller: 'cpu',
        role: 'striker',
        homeX: x,
        homeZ: z,
        homeHeading: heading,
        x,
        z,
        heading,
        vx,
        vz,
        omega: 0,
        pwmLeft: rPick.pwmLeft,
        pwmRight: rPick.pwmRight,
        wheelAngleLeft,
        wheelAngleRight,
      };
      target.robots.push(dst);
    } else {
      dst.id = rPick.id;
      dst.slot = rPick.slot;
      dst.team = rPick.team;
      dst.color = rPick.color;
      dst.armColor = rPick.armColor;
      dst.playerName = rPick.playerName;
      dst.hidden = rPick.hidden;
      dst.broken = rPick.broken;
      dst.isReady = false;
      dst.x = x;
      dst.z = z;
      dst.heading = heading;
      dst.vx = vx;
      dst.vz = vz;
      dst.pwmLeft = rPick.pwmLeft;
      dst.pwmRight = rPick.pwmRight;
      dst.wheelAngleLeft = wheelAngleLeft;
      dst.wheelAngleRight = wheelAngleRight;
    }
  }
  return target;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function SoccerBotArena({ darkMode, practiceSolo = false }: SoccerBotArenaProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);

  const [nearViewport, setNearViewport] = useState(false);
  const [inView, setInView] = useState(false);
  const [arenaFocused, setArenaFocused] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const fullscreenRef = useRef(false);
  fullscreenRef.current = fullscreen;
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => {
    if (typeof window === 'undefined') return { w: 1280, h: 800 };
    const vv = window.visualViewport;
    return {
      w: Math.round(vv?.width ?? window.innerWidth),
      h: Math.round(vv?.height ?? window.innerHeight),
    };
  });
  const [coarsePointer, setCoarsePointer] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse)');
    const onChange = () => setCoarsePointer(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  const isMobileDevice = detectMobileViewport(viewport.w, viewport.h, coarsePointer);

  const [cameraMode, setCameraMode] = useState<CameraMode>('overhead');
  const [speedLevel, setSpeedLevel] = useState<number>(DEFAULT_SPEED_LEVEL);
  const [showJoystick, setShowJoystick] = useState<boolean>(() => isMobileDevice);
  const [touchControlStyle, setTouchControlStyle] = useState<TouchControlStyle>(
    loadTouchControlStyle,
  );
  const [phoneBoostMode, setPhoneBoostMode] = useState<PhoneBoostMode>(loadPhoneBoostMode);
  const [phoneInvertSteer, setPhoneInvertSteer] = useState<boolean>(loadPhoneInvertSteer);
  const [phoneSettingsOpen, setPhoneSettingsOpen] = useState(false);
  const [phoneColorModalOpen, setPhoneColorModalOpen] = useState(false);
  const [phoneColorPart, setPhoneColorPart] = useState<'body' | 'arm'>('body');
  const pausedByPhoneSettingsRef = useRef(false);
  const [gameMenuOpen, setGameMenuOpen] = useState(false);
  const pausedByGameMenuRef = useRef(false);
  const pausedByKbControlsRef = useRef(false);

  const touchControlStyleRef = useRef<TouchControlStyle>(touchControlStyle);
  touchControlStyleRef.current = touchControlStyle;

  useEffect(() => {
    setShowJoystick(isMobileDevice);
    if (isMobileDevice) {
      setKbControlsOpen(false);
    } else {
      setPhoneSettingsOpen(false);
    }
  }, [isMobileDevice]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(PRACTICE_CONTROL_STYLE_KEY, touchControlStyle);
      }
    } catch {
      // ignore storage errors
    }
  }, [touchControlStyle]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(PHONE_BOOST_MODE_KEY, phoneBoostMode);
      }
    } catch {
      // ignore storage errors
    }
  }, [phoneBoostMode]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(PHONE_INVERT_STEER_KEY, phoneInvertSteer ? 'true' : 'false');
      }
    } catch {
      // ignore storage errors
    }
  }, [phoneInvertSteer]);
  const [joystickBoosting, setJoystickBoosting] = useState(false);
  const [modePicked, setModePicked] = useState(false);
  const [cpuDifficulty, setCpuDifficultyState] = useState<CpuDifficulty>(DEFAULT_CPU_DIFFICULTY);
  const cpuDifficultyRef = useRef<CpuDifficulty>(cpuDifficulty);
  cpuDifficultyRef.current = cpuDifficulty;
  const [targetScoreState, setTargetScoreState] = useState<number | null>(DEFAULT_TARGET_SCORE);
  const targetScoreStateRef = useRef<number | null>(targetScoreState);
  targetScoreStateRef.current = targetScoreState;
  const [customScoreInput, setCustomScoreInput] = useState<string>(
    DEFAULT_TARGET_SCORE !== null ? String(DEFAULT_TARGET_SCORE) : '5',
  );
  const [, setGlbReady] = useState<boolean | null>(null);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [autoPerfToast, setAutoPerfToast] = useState(false);
  const qrAutoMinimizedForRoomRef = useRef<string | null>(null);
  const [startPromptOpen, setStartPromptOpen] = useState(false);
  const [boardMinimized, setBoardMinimized] = useState(false);
  const [kbControlsOpen, setKbControlsOpen] = useState(false);
  const [pcKeybinds, setPcKeybinds] = useState<PcKeybinds>(() => loadPcKeybinds());
  const pcKeybindsRef = useRef<PcKeybinds>(pcKeybinds);
  pcKeybindsRef.current = pcKeybinds;
  useEffect(() => {
    const sync = () => setPcKeybinds(loadPcKeybinds());
    window.addEventListener(PC_KEYBINDS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PC_KEYBINDS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  const audioUnlockedRef = useRef<boolean>(false);
  const audioPrevRef = useRef<{
    phase: MatchPhase;
    countdownInt: number;
    scoreHome: number;
    scoreAway: number;
    overtime: boolean;
    deadlock: 1 | 2 | 3 | null;
  } | null>(null);

  const ensureAudioUnlocked = useCallback(() => {
    if (audioUnlockedRef.current) return;
    audioUnlockedRef.current = true;
    unlockAudio();
    unlockRobotAnnouncer();
  }, []);

  // Tekken broadcast intro + 2.5s YOU WIN/YOU LOSE + 8.0s Slow-Mo Winning-Goal Highlight Replay controller
  const broadcast = useMatchBroadcastSequence();
  const {
    phase: broadcastPhase,
    isIntroActive: broadcastIntroActive,
    isEndActive: broadcastEndActive,
    cameraOverrideRef: broadcastCameraOverrideRef,
    highlightProgressRef: broadcastHighlightProgressRef,
    stakes: broadcastStakes,
    homeName: broadcastHomeName,
    awayName: broadcastAwayName,
    outcome: broadcastOutcome,
    outcomeSubtitle: broadcastOutcomeSubtitle,
    highlightProgress: broadcastHighlightProgress,
    highlightLinearProgress: broadcastHighlightLinearProgress,
    startIntro: startBroadcastIntro,
    startEndSequence: startBroadcastEndSequence,
    skipHighlight: skipBroadcastHighlight,
    resetSequence: resetBroadcastSequence,
  } = broadcast;
  const broadcastPhaseRef = useRef<BroadcastCinematicPhase>('idle');
  broadcastPhaseRef.current = broadcastPhase;
  const broadcastIntroActiveRef = useRef<boolean>(false);
  broadcastIntroActiveRef.current = broadcastIntroActive;
  const broadcastEndActiveRef = useRef<boolean>(false);
  broadcastEndActiveRef.current = broadcastEndActive;
  const introLockRef = useRef<boolean>(false);
  const endTriggeredRef = useRef<boolean>(false);
  const replayBufferRef = useRef<ReplayRingBuffer<SoccerReplaySnapshot>>(
    new ReplayRingBuffer<SoccerReplaySnapshot>(180, 33),
  );
  const frozenReplayFramesRef = useRef<Array<ReplayFrame<SoccerReplaySnapshot>>>([]);
  const replayStateScratchRef = useRef<MatchState | null>(null);
  const [showGameOverModal, setShowGameOverModal] = useState<boolean>(false);
  const [endScoreText, setEndScoreText] = useState<string>('');

  const handleToggleMute = useCallback(() => {
    ensureAudioUnlocked();
    setMuted((prev) => {
      const next = !prev;
      setSoundMuted(next);
      return next;
    });
  }, [ensureAudioUnlocked]);
  const [kbDriveStyle, setKbDriveStyle] = useState<'auto' | 'car' | 'arcade'>('auto');
  const [kbInvertSteer, setKbInvertSteer] = useState(false);
  const kbDriveStyleRef = useRef<'auto' | 'car' | 'arcade'>(kbDriveStyle);
  kbDriveStyleRef.current = kbDriveStyle;
  const kbInvertSteerRef = useRef<boolean>(kbInvertSteer);
  kbInvertSteerRef.current = kbInvertSteer;
  const [phoneHostStatus, setPhoneHostStatus] = useState<WirelessHostStatus | null>(null);

  // Sync PC/Laptop screen mute state to connected Phone Controllers (Phone stays silent unless screen is muted!)
  useEffect(() => {
    const host = phoneHostRef.current;
    if (!host) return;
    host.updateLobbyMeta(matchRef.current.mode, teamNamesRef.current, matchRef.current.phase, {
      screenMuted: muted,
    });
  }, [muted, phoneHostStatus?.hostReady, phoneHostStatus?.connectedSlots]);
  const [restartVoteUi, setRestartVoteUi] = useState<RestartVoteInfo | null>(null);
  const restartVoteSlotsRef = useRef<Set<PlayerSlot>>(new Set());
  const restartVoteSecondsRef = useRef<number | null>(null);
  const restartVoteTimerRef = useRef<number | null>(null);
  const everConnectedPhoneRef = useRef<Set<PlayerSlot>>(new Set());
  const [roomQrDataUrl, setRoomQrDataUrl] = useState<string>('');
  const [copiedJoinLink, setCopiedJoinLink] = useState(false);
  const [teamNames, setTeamNames] = useState<{ home: string; away: string }>(() =>
    defaultTeamNamesForMode('1v1-cpu'),
  );
  const teamNamesRef = useRef(teamNames);
  teamNamesRef.current = teamNames;
  const [customColors, setCustomColors] = useState<
    Partial<Record<PlayerSlot, { body: RobotColor; arm: RobotColor; name?: string }>>
  >({});
  const customColorsRef = useRef(customColors);
  customColorsRef.current = customColors;
  const [activeColorWheel, setActiveColorWheel] = useState<{
    slot: PlayerSlot;
    part: 'body' | 'arm';
  } | null>(null);
  const [readyColorSlot, setReadyColorSlot] = useState<'p1' | 'p2'>('p1');
  const [readyColorPart, setReadyColorPart] = useState<'body' | 'arm'>('body');
  const [readyColorWheelOpen, setReadyColorWheelOpen] = useState<boolean>(false);

  const matchRef = useRef(
    (() => {
      const m = createInitialMatchState('1v1-cpu', DEFAULT_SPEED_LEVEL);
      if (practiceSolo) m.phase = 'MODE_SELECT';
      return m;
    })(),
  );
  const sceneRef = useRef<SoccerArenaSceneController | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const nativeFsEnteredRef = useRef(false);
  const joystickRef = useRef<JoystickOutput>({ throttle: 0, turn: 0, active: false });
  const joystickP2Ref = useRef<JoystickOutput>({ throttle: 0, turn: 0, active: false });
  const erovoutikaInputRef = useRef<{
    throttle: number;
    throttleActive: boolean;
    turn: number;
    turnActive: boolean;
  }>({ throttle: 0, throttleActive: false, turn: 0, turnActive: false });
  const joystickBoostRef = useRef(false);
  const remoteSlotsRef = useRef<
    Record<
      PlayerSlot,
      {
        throttle: number;
        turn: number;
        speedLevel: number;
        active: boolean;
        connected: boolean;
        controlMode: 'arcade' | 'car';
      }
    >
  >({
    p1: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
    p2: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
    p3: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
    p4: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
    p5: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
    p6: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
    p7: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
    p8: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
    p9: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
    p10: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, active: false, connected: false, controlMode: 'car' },
  });
  const phoneHostRef = useRef<ArenaWirelessHost | null>(null);
  const smoothInputRef = useRef<{ throttle: number; turn: number }>({ throttle: 0, turn: 0 });
  const smoothP2InputRef = useRef<{ throttle: number; turn: number }>({ throttle: 0, turn: 0 });
  const lastP1ControlModeRef = useRef<'arcade' | 'car'>('arcade');
  const lastP2ControlModeRef = useRef<'arcade' | 'car'>('arcade');
  const povDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const [flippedOverhead, setFlippedOverhead] = useState(false);
  const flippedOverheadRef = useRef(false);
  flippedOverheadRef.current = flippedOverhead;
  const speedLevelRef = useRef(speedLevel);
  speedLevelRef.current = speedLevel;

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    mode: '1v1-cpu',
    phase: practiceSolo ? 'MODE_SELECT' : 'READY',
    scoreHome: 0,
    scoreAway: 0,
    matchTimeRemaining: getMatchDurationSeconds('1v1-cpu'),
    overtime: false,
    lastScorer: null,
    goalBannerActive: false,
    countdownLabel: null,
    deadlockCount: null,
    idleCountdown: null,
    pwmLeft: 0,
    pwmRight: 0,
    speedPwm: speedLevelToPwm(DEFAULT_SPEED_LEVEL),
    boostEnergy: 100,
  }));
  const deathmatchTimeLabel = hud.mode === '5v5-cpu' ? '5:00' : '3:00';
  const deathmatchMinutesWord = hud.mode === '5v5-cpu' ? '5-minute' : '3-minute';

  // Direct DOM refs for 60Hz-smooth telemetry & boost bar without triggering 8Hz full-component React re-renders
  const pwmLeftRef = useRef<HTMLSpanElement | null>(null);
  const pwmRightRef = useRef<HTMLSpanElement | null>(null);
  const boostFillRef = useRef<HTMLDivElement | null>(null);
  const boostTextRef = useRef<HTMLSpanElement | null>(null);
  const [brokenSlotsState, setBrokenSlotsState] = useState<
    Partial<Record<PlayerSlot, { stage: 'wheels' | 'battery'; wheelL: boolean; wheelR: boolean; bat1: boolean; bat2: boolean }>>
  >({});
  const [liveViewerCount, setLiveViewerCount] = useState<number>(0);
  const brokenSigRef = useRef<string>('');

  const syncBrokenSlots = useCallback(() => {
    const s = matchRef.current;
    const next: Partial<
      Record<PlayerSlot, { stage: 'wheels' | 'battery'; wheelL: boolean; wheelR: boolean; bat1: boolean; bat2: boolean }>
    > = {};
    for (const r of s.robots) {
      if (r.broken && !r.hidden) {
        next[r.slot] = r.repairProgress ?? {
          stage: 'wheels',
          wheelL: false,
          wheelR: false,
          bat1: false,
          bat2: false,
        };
      }
    }
    const sig = JSON.stringify(next);
    if (sig !== brokenSigRef.current) {
      brokenSigRef.current = sig;
      setBrokenSlotsState(next);
      phoneHostRef.current?.updateLobbyMeta(s.mode, teamNamesRef.current, s.phase, {
        brokenSlots: next,
      });
    }
    const vCount = phoneHostRef.current?.getSpectatorCount() ?? 0;
    setLiveViewerCount((prev) => (prev === vCount ? prev : vCount));
  }, []);

  const syncHudFromState = useCallback(() => {
    const s = matchRef.current;
    const rawBoost = Math.max(0, Math.min(100, Math.round(s.robots[0]?.boostEnergy ?? 100)));
    if (pwmLeftRef.current) pwmLeftRef.current.textContent = `L:${s.telemetry.pwmLeft}`;
    if (pwmRightRef.current) pwmRightRef.current.textContent = `R:${s.telemetry.pwmRight}`;
    if (boostFillRef.current) boostFillRef.current.style.width = `${rawBoost}%`;
    if (boostTextRef.current) boostTextRef.current.textContent = `${rawBoost}%`;

    setHud((prev) => {
      const nextIdle = s.idleCountdown !== null ? Number(s.idleCountdown.toFixed(1)) : null;
      const nextClock = Math.ceil(s.matchTimeRemaining);
      const nextGoalBanner = s.goalBannerTimer > 0 && s.lastScorer !== null;
      // Quantize React boostEnergy to 10% steps + critical thresholds (0, 15, 100) so driving/boosting doesn't re-render the 4,400-line tree at 8Hz
      const nextBoostEnergy =
        rawBoost <= 0 ? 0 : rawBoost <= 15 ? 15 : rawBoost >= 100 ? 100 : Math.round(rawBoost / 10) * 10;
      let nextCountdown: '3' | '2' | '1' | 'START!' | null = null;
      if (!broadcastIntroActiveRef.current && s.phase === 'PLAYING' && s.startFlashTimer > 0) {
        nextCountdown = 'START!';
      }

      if (
        prev.mode === s.mode &&
        prev.phase === s.phase &&
        prev.scoreHome === s.scoreHome &&
        prev.scoreAway === s.scoreAway &&
        prev.matchTimeRemaining === nextClock &&
        prev.overtime === s.overtime &&
        prev.lastScorer === s.lastScorer &&
        prev.goalBannerActive === nextGoalBanner &&
        prev.countdownLabel === nextCountdown &&
        prev.deadlockCount === s.deadlockCount &&
        prev.idleCountdown === nextIdle &&
        prev.speedPwm === s.telemetry.speedPwm &&
        prev.boostEnergy === nextBoostEnergy
      ) {
        return prev;
      }
      return {
        mode: s.mode,
        phase: s.phase,
        scoreHome: s.scoreHome,
        scoreAway: s.scoreAway,
        matchTimeRemaining: nextClock,
        overtime: s.overtime,
        lastScorer: s.lastScorer,
        goalBannerActive: nextGoalBanner,
        countdownLabel: nextCountdown,
        deadlockCount: s.deadlockCount,
        idleCountdown: nextIdle,
        pwmLeft: s.telemetry.pwmLeft,
        pwmRight: s.telemetry.pwmRight,
        speedPwm: s.telemetry.speedPwm,
        boostEnergy: nextBoostEnergy,
      };
    });
  }, []);

  // Optional ?testRepair=1 query trigger for instant QA verification of the 3D Repair Puzzle
  useEffect(() => {
    void preloadRepairRobotGlb();
    if (typeof window === 'undefined') return;
    if (!new URLSearchParams(window.location.search).has('testRepair')) return;
    const s = matchRef.current;
    s.phase = 'PLAYING';
    const p1 = s.robots[0];
    if (p1) {
      p1.color = '#EC4899';
      p1.armColor = '#EAB308';
      triggerRobotBreakdown(p1);
      syncBrokenSlots();
      syncHudFromState();
    }
  }, [syncBrokenSlots, syncHudFromState]);

  // Lazy-mount WebGL when scrolled near & pause animation when offscreen
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const mountObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setNearViewport(true);
          mountObserver.disconnect();
        }
      },
      { rootMargin: '360px' },
    );
    mountObserver.observe(el);

    const viewObserver = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.05 },
    );
    viewObserver.observe(el);

    return () => {
      mountObserver.disconnect();
      viewObserver.disconnect();
    };
  }, []);

  // Track viewport size & orientation across iOS Safari, Android Chrome, Samsung Internet, Firefox, Brave & Edge
  useEffect(() => {
    const updateViewport = () => {
      const vv = window.visualViewport;
      const w = Math.round(vv?.width ?? window.innerWidth);
      const h = Math.round(vv?.height ?? window.innerHeight);
      setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    window.visualViewport?.addEventListener('resize', updateViewport);
    window.visualViewport?.addEventListener('scroll', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      window.visualViewport?.removeEventListener('resize', updateViewport);
      window.visualViewport?.removeEventListener('scroll', updateViewport);
    };
  }, []);

  // Keep React fullscreen state synced if user exits native browser fullscreen (Esc / Back gesture / vendor prefixes)
  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        mozFullScreenElement?: Element | null;
        msFullscreenElement?: Element | null;
      };
      const fsEl =
        doc.fullscreenElement ??
        doc.webkitFullscreenElement ??
        doc.mozFullScreenElement ??
        doc.msFullscreenElement;
      if (fsEl) {
        nativeFsEnteredRef.current = true;
      } else if (nativeFsEnteredRef.current) {
        nativeFsEnteredRef.current = false;
        setFullscreen(false);
        const orient = screen.orientation as { unlock?: () => void } | undefined;
        const legacyScreen = screen as Screen & {
          unlockOrientation?: () => boolean;
          mozUnlockOrientation?: () => boolean;
          msUnlockOrientation?: () => boolean;
        };
        try {
          orient?.unlock?.();
          legacyScreen.unlockOrientation?.();
          legacyScreen.mozUnlockOrientation?.();
          legacyScreen.msUnlockOrientation?.();
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    document.addEventListener('mozfullscreenchange', onFsChange);
    document.addEventListener('MSFullscreenChange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      document.removeEventListener('mozfullscreenchange', onFsChange);
      document.removeEventListener('MSFullscreenChange', onFsChange);
    };
  }, []);

  // Universal Always-Landscape Fullscreen: ANY portrait phone or tablet entering fullscreen rotates cleanly to landscape!
  const isCssRotatedLandscape = fullscreen && viewport.h > viewport.w;
  const effectiveW = isCssRotatedLandscape ? viewport.h : viewport.w;
  const effectiveH = isCssRotatedLandscape ? viewport.w : viewport.h;
  const isShortLandscape = effectiveH <= 480 && effectiveW > effectiveH;

  // Lock body scroll, prevent pull-to-refresh/overscroll bounce, and hide global navbar/chat widget in fullscreen mode
  useEffect(() => {
    if (!fullscreen) return;
    const prevOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.overscrollBehavior = 'none';
    document.body.classList.add('eira-lab-fullscreen');
    return () => {
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      document.body.classList.remove('eira-lab-fullscreen');
    };
  }, [fullscreen]);

  // Mount Three.js scene once nearViewport
  useEffect(() => {
    if (!nearViewport) return;
    const container = canvasHostRef.current;
    if (!container) return;

    const controller = createSoccerArenaScene(container, {
      darkMode,
      cameraMode,
      flippedOverhead: flippedOverheadRef.current,
      onModelLoaded: (ok) => setGlbReady(ok),
      onAutoPerfDowngrade: () => {
        setAutoPerfToast(true);
        window.setTimeout(() => setAutoPerfToast(false), 4500);
      },
    });
    sceneRef.current = controller;
    controller.setFocusMode(fullscreenRef.current);
    controller.setSpectateTarget(
      practiceSolo && isTeamPracticeMode(matchRef.current.mode)
        ? 'p1'
        : 'all',
    );

    // Initial render
    controller.syncState(matchRef.current, 0.016);

    const ro = new ResizeObserver(() => {
      controller.resize();
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      controller.dispose();
      sceneRef.current = null;
    };
    // Theme & cameraMode are updated reactively via dedicated effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearViewport]);

  // Sync dark/light theme to Three.js background
  useEffect(() => {
    sceneRef.current?.setTheme(darkMode);
  }, [darkMode]);

  // Activate Three.js Focus Mode (sharp DPR cap for locked 60fps) whenever fullscreen or active play is running
  useEffect(() => {
    sceneRef.current?.setFocusMode(
      fullscreen || hud.phase === 'PLAYING' || hud.phase === 'COUNTDOWN',
    );
  }, [fullscreen, hud.phase]);

  // Sync camera mode & 180° Flipped Overhead POV to 3D scene AND connected Phone Controllers
  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
    sceneRef.current?.setFlippedOverhead(flippedOverhead);
    phoneHostRef.current?.updateLobbyMeta(matchRef.current.mode, teamNames, matchRef.current.phase, {
      cameraMode,
      flippedOverhead,
    });
  }, [cameraMode, flippedOverhead, teamNames]);

  // In Solo Practice 2v2/3v3/5v5, follow P1 full-screen in Chase POV instead of a multi-screen CPU grid
  useEffect(() => {
    sceneRef.current?.setSpectateTarget(
      practiceSolo && isTeamPracticeMode(hud.mode) ? 'p1' : 'all',
    );
  }, [practiceSolo, hud.mode, cameraMode]);

  const erovoutikaDockVisible =
    isMobileDevice &&
    showJoystick &&
    touchControlStyle === 'erovoutika' &&
    hud.mode !== '2p-1v1' &&
    hud.phase !== 'READY' &&
    hud.phase !== 'MODE_SELECT' &&
    hud.phase !== 'PAUSED' &&
    hud.phase !== 'GAME_OVER';
  const isCompactHud = fullscreen || isShortLandscape || effectiveW < 900 || erovoutikaDockVisible;

  // Resize when toggling fullscreen, rotating into landscape, or toggling Erovoutika side dock wings
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      sceneRef.current?.resize();
    });
    const t = window.setTimeout(() => {
      sceneRef.current?.resize();
    }, 180);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [fullscreen, isCssRotatedLandscape, viewport.w, viewport.h, erovoutikaDockVisible]);

  const enterFullscreen = useCallback(async () => {
    setFullscreen(true);
    if (isMobileDevice) {
      setShowJoystick(true);
    }

    // Request true browser fullscreen on <html> with full cross-browser vendor fallbacks (Chrome, Safari, Firefox, Edge, Samsung)
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
      mozRequestFullScreen?: () => Promise<void> | void;
      msRequestFullscreen?: () => Promise<void> | void;
    };
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      mozFullScreenElement?: Element | null;
      msFullscreenElement?: Element | null;
    };
    const fsEl =
      doc.fullscreenElement ??
      doc.webkitFullscreenElement ??
      doc.mozFullScreenElement ??
      doc.msFullscreenElement;

    if (!fsEl) {
      let entered = false;
      if (rootEl.requestFullscreen) {
        try {
          await rootEl.requestFullscreen({ navigationUI: 'hide' });
          entered = true;
        } catch {
          try {
            await rootEl.requestFullscreen();
            entered = true;
          } catch {
            // fall through to vendor prefixes
          }
        }
      }
      if (!entered && rootEl.webkitRequestFullscreen) {
        try {
          await rootEl.webkitRequestFullscreen();
          entered = true;
        } catch {
          // ignore
        }
      }
      if (!entered && rootEl.mozRequestFullScreen) {
        try {
          await rootEl.mozRequestFullScreen();
          entered = true;
        } catch {
          // ignore
        }
      }
      if (!entered && rootEl.msRequestFullscreen) {
        try {
          await rootEl.msRequestFullscreen();
          entered = true;
        } catch {
          // ignore
        }
      }
      if (entered) {
        nativeFsEnteredRef.current = true;
      }
    }

    // Lock to landscape across mobile browsers (falls back cleanly to isCssRotatedLandscape on iOS Safari!)
    if (isMobileDevice) {
      const orient = screen.orientation as { lock?: (mode: string) => Promise<void> } | undefined;
      const legacyScreen = screen as Screen & {
        lockOrientation?: (mode: string) => boolean;
        mozLockOrientation?: (mode: string) => boolean;
        msLockOrientation?: (mode: string) => boolean;
      };
      let locked = false;
      if (orient?.lock) {
        try {
          await orient.lock('landscape');
          locked = true;
        } catch {
          try {
            await orient.lock('landscape-primary');
            locked = true;
          } catch {
            // ignore
          }
        }
      }
      if (!locked) {
        try {
          legacyScreen.lockOrientation?.('landscape') ||
            legacyScreen.mozLockOrientation?.('landscape') ||
            legacyScreen.msLockOrientation?.('landscape');
        } catch {
          // isCssRotatedLandscape automatically rotates stageRef 90deg into landscape
        }
      }
    }
  }, [isMobileDevice]);

  const exitFullscreen = useCallback(async () => {
    setFullscreen(false);
    nativeFsEnteredRef.current = false;
    try {
      const orient = screen.orientation as { unlock?: () => void } | undefined;
      const legacyScreen = screen as Screen & {
        unlockOrientation?: () => boolean;
        mozUnlockOrientation?: () => boolean;
        msUnlockOrientation?: () => boolean;
      };
      orient?.unlock?.();
      legacyScreen.unlockOrientation?.();
      legacyScreen.mozUnlockOrientation?.();
      legacyScreen.msUnlockOrientation?.();
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        mozFullScreenElement?: Element | null;
        msFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
        mozCancelFullScreen?: () => Promise<void> | void;
        msExitFullscreen?: () => Promise<void> | void;
      };
      if (doc.fullscreenElement && doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      } else if (doc.mozFullScreenElement && doc.mozCancelFullScreen) {
        await doc.mozCancelFullScreen();
      } else if (doc.msFullscreenElement && doc.msExitFullscreen) {
        await doc.msExitFullscreen();
      }
    } catch {
      // ignore
    }
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    if (fullscreen) {
      await exitFullscreen();
    } else {
      await enterFullscreen();
    }
  }, [fullscreen, enterFullscreen, exitFullscreen]);

  const clearTouchDriveInputs = useCallback(() => {
    joystickRef.current = { throttle: 0, turn: 0, active: false };
    joystickP2Ref.current = { throttle: 0, turn: 0, active: false };
    erovoutikaInputRef.current = { throttle: 0, throttleActive: false, turn: 0, turnActive: false };
    joystickBoostRef.current = false;
    setJoystickBoosting(false);
  }, []);

  // Clear held touch wing / joystick / boost states whenever leaving active play or switching control style
  useEffect(() => {
    if (
      hud.phase === 'PAUSED' ||
      hud.phase === 'GAME_OVER' ||
      hud.phase === 'READY' ||
      hud.phase === 'MODE_SELECT'
    ) {
      clearTouchDriveInputs();
    }
  }, [hud.phase, clearTouchDriveInputs]);

  useEffect(() => {
    clearTouchDriveInputs();
  }, [touchControlStyle, showJoystick, clearTouchDriveInputs]);

  const resetBroadcastState = useCallback(() => {
    introLockRef.current = false;
    endTriggeredRef.current = false;
    frozenReplayFramesRef.current = [];
    replayBufferRef.current.clear();
    setShowGameOverModal(false);
    setEndScoreText('');
    resetBroadcastSequence();
    sceneRef.current?.setCinematicOverride(null);
  }, [resetBroadcastSequence]);

  const triggerBroadcastIntro = useCallback(() => {
    ensureAudioUnlocked();
    endTriggeredRef.current = false;
    frozenReplayFramesRef.current = [];
    replayBufferRef.current.clear();
    setShowGameOverModal(false);
    setEndScoreText('');
    introLockRef.current = true;

    const s = matchRef.current;
    const defaults = defaultTeamNamesForMode(s.mode);
    const homeLabel = teamNamesRef.current.home.trim() || defaults.home;
    const awayLabel = teamNamesRef.current.away.trim() || defaults.away;
    const targetScore = targetScoreStateRef.current;
    const dmLabel = s.mode === '5v5-cpu' ? '5:00' : '3:00';
    const stakes = deriveStakesBanner({
      gameType: 'soccer',
      isTournament: false,
      matchStakes:
        targetScore !== null ? `FIRST TO ${targetScore} GOALS` : `${dmLabel} DEATHMATCH`,
    });

    startBroadcastIntro({
      gameType: 'soccer',
      stakes,
      homeName: homeLabel,
      awayName: awayLabel,
      onUnlockControls: () => {
        introLockRef.current = false;
        const cur = matchRef.current;
        if (cur.phase === 'COUNTDOWN') {
          cur.countdownTimer = 0;
          cur.startFlashTimer = 0;
          cur.phase = 'PLAYING';
          syncHudFromState();
        }
      },
      onComplete: () => {
        introLockRef.current = false;
        sceneRef.current?.setCinematicOverride(null);
      },
    });
  }, [ensureAudioUnlocked, startBroadcastIntro, syncHudFromState]);

  // Actions
  const handleOpenModeSelect = useCallback(() => {
    resetBroadcastState();
    const s = matchRef.current;
    s.phase = 'MODE_SELECT';
    keysRef.current.clear();
    clearTouchDriveInputs();
    setArenaFocused(true);
    syncHudFromState();
  }, [clearTouchDriveInputs, resetBroadcastState, syncHudFromState]);

  const handleSelectMode = useCallback(
    (mode: GameMode) => {
      resetBroadcastState();
      const nextTeams = defaultTeamNamesForMode(mode);
      setTeamNames(nextTeams);
      setCustomColors({});
      setActiveColorWheel(null);
      setReadyColorWheelOpen(false);
      setReadyColorSlot('p1');
      setPhoneModalOpen(false);
      setBoardMinimized(false);
      setModePicked(true);
      const s = matchRef.current;
      s.arenaBackdrop = pickRandomArenaBackdrop(s.arenaBackdrop);
      setMatchMode(s, mode);
      // Do NOT auto-start yet — pause in READY so players can connect controllers / customize colors first!
      s.phase = 'READY';
      keysRef.current.clear();
      clearTouchDriveInputs();
      smoothInputRef.current = { throttle: 0, turn: 0 };
      smoothP2InputRef.current = { throttle: 0, turn: 0 };
      setArenaFocused(true);
      syncHudFromState();
      sceneRef.current?.syncState(s, 0.016);
      phoneHostRef.current?.updateLobbyMeta(mode, nextTeams);
      if (phoneHostRef.current) {
        const url = buildRoomJoinUrl(phoneHostRef.current.roomCode, mode);
        void QRCode.toDataURL(url, {
          width: 240,
          margin: 1,
          color: { dark: '#0f172a', light: '#ffffff' },
        }).then(setRoomQrDataUrl);
      }
    },
    [clearTouchDriveInputs, resetBroadcastState, syncHudFromState],
  );

  const handleTogglePlay = useCallback(() => {
    const s = matchRef.current;
    if (s.phase === 'PLAYING' || s.phase === 'COUNTDOWN') {
      if (introLockRef.current || broadcastIntroActiveRef.current) {
        introLockRef.current = false;
        resetBroadcastSequence();
        sceneRef.current?.setCinematicOverride(null);
      }
      s.phase = 'PAUSED';
      syncHudFromState();
    } else if (s.phase === 'READY') {
      handleOpenModeSelect();
    } else if (s.phase === 'MODE_SELECT') {
      handleSelectMode(s.mode);
    } else if (s.phase === 'PAUSED') {
      s.phase = s.countdownTimer > 0 ? 'COUNTDOWN' : 'PLAYING';
      setArenaFocused(true);
      syncHudFromState();
    } else if (s.phase === 'GAME_OVER') {
      if (broadcastEndActiveRef.current) {
        skipBroadcastHighlight();
      }
    } else {
      s.phase = 'PLAYING';
      setArenaFocused(true);
      syncHudFromState();
    }
  }, [handleOpenModeSelect, handleSelectMode, resetBroadcastSequence, skipBroadcastHighlight, syncHudFromState]);

  const clearRestartVote = useCallback(() => {
    if (restartVoteTimerRef.current !== null) {
      window.clearInterval(restartVoteTimerRef.current);
      restartVoteTimerRef.current = null;
    }
    restartVoteSlotsRef.current.clear();
    restartVoteSecondsRef.current = null;
    setRestartVoteUi(null);
    phoneHostRef.current?.updateLobbyMeta(
      matchRef.current.mode,
      teamNamesRef.current,
      matchRef.current.phase,
      { restartVote: null },
    );
  }, []);

  /** Reset = Open game mode picker so player can choose a new mode */
  const handleReset = useCallback(() => {
    clearRestartVote();
    phoneHostRef.current?.resetReadyStates();
    handleOpenModeSelect();
  }, [clearRestartVote, handleOpenModeSelect]);

  const handleStartOver = useCallback(() => {
    if (restartVoteTimerRef.current !== null) {
      window.clearInterval(restartVoteTimerRef.current);
      restartVoteTimerRef.current = null;
    }
    restartVoteSlotsRef.current.clear();
    restartVoteSecondsRef.current = null;
    setRestartVoteUi(null);

    keysRef.current.clear();
    clearTouchDriveInputs();
    smoothInputRef.current = { throttle: 0, turn: 0 };
    smoothP2InputRef.current = { throttle: 0, turn: 0 };

    const s = matchRef.current;
    resetFullMatch(s);
    setTargetScore(s, targetScoreStateRef.current);
    setCpuDifficulty(s, cpuDifficultyRef.current);
    // Preserve all connected phones' custom colors, names, and CPU-fallback state across rematches (zero disconnect!)
    const overrides = customColorsRef.current;
    for (const r of s.robots) {
      r.boostEnergy = 100;
      r.isReady = false;
      r.broken = false;
      r.repairProgress = undefined;
      const ov = overrides[r.slot];
      if (ov) {
        setRobotColors(s, r.slot, ov.body, ov.arm, ov.name);
      }
      // If a phone previously joined this slot and left, keep CPU driving it
      if (everConnectedPhoneRef.current.has(r.slot) && !remoteSlotsRef.current[r.slot].connected) {
        r.controller = 'cpu';
      }
    }
    startKickoffCountdown(s);
    phoneHostRef.current?.resetReadyStates();
    brokenSigRef.current = '{}';
    setBrokenSlotsState({});
    setArenaFocused(true);
    triggerBroadcastIntro();
    syncHudFromState();
    sceneRef.current?.setCinematicOverride(broadcastCameraOverrideRef.current);
    sceneRef.current?.syncState(s, 0.016);
    phoneHostRef.current?.updateLobbyMeta(s.mode, teamNamesRef.current, s.phase, {
      restartVote: null,
      brokenSlots: {},
    });
    // Push an immediate COUNTDOWN frame so connected phone controllers dismiss GAME_OVER instantly in the same room
    if (phoneHostRef.current && phoneHostRef.current.getTotalConnectionCount() > 0) {
      const activeSlotDescs = getSlotsForMode(s.mode);
      const connectedCount = activeSlotDescs.filter(
        (d) => remoteSlotsRef.current[d.slot].connected,
      ).length;
      phoneHostRef.current.broadcastSpectatorFrame({
        roomCode: phoneHostRef.current.roomCode,
        mode: s.mode,
        phase: s.phase,
        scoreHome: s.scoreHome,
        scoreAway: s.scoreAway,
        matchTimeRemaining: s.matchTimeRemaining,
        overtime: s.overtime,
        connectedCount,
        readyCount: 0,
        maxSlots: activeSlotDescs.length,
        targetScore: s.targetScore,
        teamNames: { ...teamNamesRef.current },
        arenaBackdrop: s.arenaBackdrop,
        lastScorer: s.lastScorer,
        goalBannerTimer: s.goalBannerTimer,
        countdownTimer: s.countdownTimer,
        startFlashTimer: s.startFlashTimer,
        deadlockCount: s.deadlockCount,
        idleCountdown: s.idleCountdown,
        ball: {
          x: s.ball.x,
          z: s.ball.z,
          vx: s.ball.vx,
          vz: s.ball.vz,
          radius: s.ball.radius,
        },
        robots: s.robots.map((r) => ({
          id: r.id,
          slot: r.slot,
          team: r.team,
          color: r.color,
          armColor: r.armColor,
          playerName: r.playerName,
          isReady: Boolean(r.isReady),
          hidden: Boolean(r.hidden),
          broken: false,
          x: Number(r.x.toFixed(3)),
          z: Number(r.z.toFixed(3)),
          heading: Number(r.heading.toFixed(3)),
          vx: Number(r.vx.toFixed(2)),
          vz: Number(r.vz.toFixed(2)),
          wheelAngleLeft: Number(r.wheelAngleLeft.toFixed(2)),
          wheelAngleRight: Number(r.wheelAngleRight.toFixed(2)),
        })),
      });
    }
  }, [broadcastCameraOverrideRef, clearTouchDriveInputs, syncHudFromState, triggerBroadcastIntro]);

  const handleStartOverRef = useRef(handleStartOver);
  handleStartOverRef.current = handleStartOver;

  const evaluateRestartVote = useCallback(
    (connectedMap?: Record<PlayerSlot, boolean>) => {
      if (restartVoteSecondsRef.current === null) return;
      const activeSlots = getSlotsForMode(matchRef.current.mode).map((d) => d.slot);
      const connectedSlots = activeSlots.filter((s) =>
        connectedMap ? Boolean(connectedMap[s]) : remoteSlotsRef.current[s].connected,
      );
      // Prune anyone who left so vote count stays accurate
      for (const voted of Array.from(restartVoteSlotsRef.current)) {
        if (!connectedSlots.includes(voted)) {
          restartVoteSlotsRef.current.delete(voted);
        }
      }
      const total = connectedSlots.length;
      const votedSlots = Array.from(restartVoteSlotsRef.current);
      const agreed = votedSlots.length;
      if (total === 0) {
        clearRestartVote();
        return;
      }
      const requiredVotes =
        matchRef.current.mode === '5v5-cpu' || total >= 4 ? Math.ceil(total / 2) : total;
      if (agreed >= requiredVotes) {
        handleStartOverRef.current();
        return;
      }
      const info: RestartVoteInfo = {
        agreed,
        total: requiredVotes,
        secondsLeft: restartVoteSecondsRef.current,
        votedSlots,
      };
      setRestartVoteUi(info);
      phoneHostRef.current?.updateLobbyMeta(
        matchRef.current.mode,
        teamNamesRef.current,
        matchRef.current.phase,
        { restartVote: info },
      );
    },
    [clearRestartVote],
  );
  const evaluateRestartVoteRef = useRef(evaluateRestartVote);
  evaluateRestartVoteRef.current = evaluateRestartVote;

  const registerPhoneRestartVote = useCallback(
    (slot: PlayerSlot) => {
      const phase = matchRef.current.phase;
      if (phase !== 'GAME_OVER' && phase !== 'PAUSED' && phase !== 'READY') return;
      const activeSlots = getSlotsForMode(matchRef.current.mode).map((d) => d.slot);
      const connectedSlots = activeSlots.filter((s) => remoteSlotsRef.current[s].connected);
      if (connectedSlots.length <= 1) {
        handleStartOverRef.current();
        return;
      }
      restartVoteSlotsRef.current.add(slot);
      if (restartVoteSecondsRef.current === null) {
        restartVoteSecondsRef.current = 25;
        if (restartVoteTimerRef.current !== null) {
          window.clearInterval(restartVoteTimerRef.current);
        }
        restartVoteTimerRef.current = window.setInterval(() => {
          if (restartVoteSecondsRef.current === null) return;
          const next = restartVoteSecondsRef.current - 1;
          if (next <= 0) {
            clearRestartVote();
            return;
          }
          restartVoteSecondsRef.current = next;
          evaluateRestartVoteRef.current();
        }, 1000);
      }
      evaluateRestartVoteRef.current();
    },
    [clearRestartVote],
  );
  const registerPhoneRestartVoteRef = useRef(registerPhoneRestartVote);
  registerPhoneRestartVoteRef.current = registerPhoneRestartVote;

  const handleStopNow = useCallback(() => {
    keysRef.current.clear();
    clearTouchDriveInputs();
    smoothInputRef.current = { throttle: 0, turn: 0 };
    const p1 = matchRef.current.robots[0];
    if (p1) {
      p1.vx = 0;
      p1.vz = 0;
      p1.omega = 0;
      p1.pwmLeft = 0;
      p1.pwmRight = 0;
    }
    syncHudFromState();
  }, [clearTouchDriveInputs, syncHudFromState]);

  const handleErovoutikaThrottle = useCallback((throttle: number, active: boolean) => {
    erovoutikaInputRef.current.throttle = throttle;
    erovoutikaInputRef.current.throttleActive = active;
    if (active) setArenaFocused(true);
  }, []);

  const handleErovoutikaTurn = useCallback((turn: number, active: boolean) => {
    erovoutikaInputRef.current.turn = turn;
    erovoutikaInputRef.current.turnActive = active;
    if (active) setArenaFocused(true);
  }, []);

  const handleTouchBoostChange = useCallback((boosting: boolean) => {
    joystickBoostRef.current = boosting;
    setJoystickBoosting(boosting);
  }, []);

  const handleJoystickChange = useCallback(
    (output: JoystickOutput) => {
      joystickRef.current = output;
      if (output.active && (Math.abs(output.throttle) > 0.05 || Math.abs(output.turn) > 0.05)) {
        const s = matchRef.current;
        // Never skip pre-match READY/countdown when touching the joystick; only resume from PAUSED
        if (s.phase === 'PAUSED') {
          s.phase = s.countdownTimer > 0 ? 'COUNTDOWN' : 'PLAYING';
          syncHudFromState();
        }
        setArenaFocused(true);
      }
    },
    [syncHudFromState],
  );

  const handleJoystickP2Change = useCallback(
    (output: JoystickOutput) => {
      joystickP2Ref.current = output;
      if (output.active && (Math.abs(output.throttle) > 0.05 || Math.abs(output.turn) > 0.05)) {
        const s = matchRef.current;
        if (s.phase === 'PAUSED') {
          s.phase = s.countdownTimer > 0 ? 'COUNTDOWN' : 'PLAYING';
          syncHudFromState();
        }
        setArenaFocused(true);
      }
    },
    [syncHudFromState],
  );

  // Desktop keyboard controls (WASD / Arrows / 0-9 / Shift+Space Boost / P Pause / Esc)
  useEffect(() => {
    const DRIVE_CODES = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'KeyQ',
      'KeyE',
      'ShiftLeft',
      'ShiftRight',
      'Space',
    ]);

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;

      const isActive = arenaFocused || fullscreen;

      if (e.code === 'Escape' && isActive) {
        keysRef.current.clear();
        setKbControlsOpen(false);
        setArenaFocused(false);
        if (fullscreen) void exitFullscreen();
        return;
      }

      if (!isActive) return;

      // Speed keys 0-9
      if (e.key >= '0' && e.key <= '9' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setSpeedLevel(Number(e.key));
        return;
      }

      if (e.code === 'KeyR' && cameraModeRef.current === 'chase') {
        sceneRef.current?.resetChasePov();
        return;
      }

      if (e.code === 'KeyP') {
        e.preventDefault();
        handleTogglePlay();
        return;
      }

      const kb = pcKeybindsRef.current;
      const isCustomBound =
        e.code === kb.forward ||
        e.code === kb.backward ||
        e.code === kb.left ||
        e.code === kb.right ||
        e.code === kb.boost ||
        e.code === kb.p2Forward ||
        e.code === kb.p2Backward ||
        e.code === kb.p2Left ||
        e.code === kb.p2Right ||
        e.code === kb.p2Boost;

      if (DRIVE_CODES.has(e.code) || isCustomBound) {
        e.preventDefault();
        keysRef.current.add(e.code);
        if (
          e.code !== 'KeyQ' &&
          e.code !== 'KeyE' &&
          e.code !== 'ShiftLeft' &&
          e.code !== 'ShiftRight' &&
          e.code !== 'Space'
        ) {
          const s = matchRef.current;
          if (s.phase === 'PAUSED') {
            s.phase = s.countdownTimer > 0 ? 'COUNTDOWN' : 'PLAYING';
            syncHudFromState();
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (DRIVE_CODES.has(e.code)) {
        keysRef.current.delete(e.code);
      }
    };

    const pauseIfCpuMatch = () => {
      keysRef.current.clear();
      smoothInputRef.current = { throttle: 0, turn: 0 };
      smoothP2InputRef.current = { throttle: 0, turn: 0 };
      const s = matchRef.current;
      // Auto-pause vs CPU when switching tabs or leaving the window; keep 1v1 human matches running (local keys released only)
      if (s.mode !== '2p-1v1' && (s.phase === 'PLAYING' || s.phase === 'COUNTDOWN')) {
        s.phase = 'PAUSED';
        syncHudFromState();
      }
    };

    const onBlur = () => {
      pauseIfCpuMatch();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        pauseIfCpuMatch();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [arenaFocused, fullscreen, exitFullscreen, handleTogglePlay, syncHudFromState]);

  // Clean up Wireless Phone Host on unmount
  useEffect(() => {
    return () => {
      phoneHostRef.current?.destroy();
      phoneHostRef.current = null;
    };
  }, []);

  const ensureWirelessHost = useCallback((): ArenaWirelessHost => {
    if (phoneHostRef.current) return phoneHostRef.current;

    const currentMode = matchRef.current.mode;
    const host = createArenaWirelessHost({
      initialMode: currentMode,
      initialTeamNames: teamNames,
      initialMatchPhase: matchRef.current.phase,
      onStatus: (status) => {
        setPhoneHostStatus(status);
        ALL_PLAYER_SLOTS.forEach((s) => {
          const isConn = status.connectedSlots[s];
          if (isConn) {
            everConnectedPhoneRef.current.add(s);
          }
          remoteSlotsRef.current[s].connected = isConn;
          if (!isConn) {
            remoteSlotsRef.current[s].throttle = 0;
            remoteSlotsRef.current[s].turn = 0;
            remoteSlotsRef.current[s].active = false;
          }
          const robot = matchRef.current.robots.find((r) => r.slot === s);
          if (robot) {
            robot.isReady = Boolean(status.readySlots[s]);
            // When a connected phone player leaves, CPU immediately replaces their empty car!
            if (isConn) {
              if (s === 'p1') robot.controller = 'player1';
              else if (s === 'p2' && matchRef.current.mode === '2p-1v1') robot.controller = 'player2';
            } else if (everConnectedPhoneRef.current.has(s)) {
              robot.controller = 'cpu';
            }
          }
        });
        // Re-check any active rematch vote if someone leaves!
        evaluateRestartVoteRef.current(status.connectedSlots);
      },
      onProfileChange: (profile) => {
        setCustomColors((prev) => ({
          ...prev,
          [profile.slot]: {
            body: profile.bodyColor,
            arm: profile.armColor,
            name: profile.playerName,
          },
        }));
        setRobotColors(
          matchRef.current,
          profile.slot,
          profile.bodyColor,
          profile.armColor,
          profile.playerName,
        );
        const cleanGroup = profile.teamName?.trim().toUpperCase().slice(0, 14);
        if (cleanGroup) {
          const isHome = isHomeSlotForMode(profile.slot, matchRef.current.mode);
          const nextTeams = isHome
            ? { ...teamNamesRef.current, home: cleanGroup }
            : { ...teamNamesRef.current, away: cleanGroup };
          teamNamesRef.current = nextTeams;
          setTeamNames(nextTeams);
          phoneHostRef.current?.updateLobbyMeta(
            matchRef.current.mode,
            nextTeams,
            matchRef.current.phase,
          );
        }
      },
      onDrive: (pkt) => {
        remoteSlotsRef.current[pkt.slot] = {
          throttle: pkt.throttle,
          turn: pkt.turn,
          speedLevel: pkt.speedLevel,
          active: pkt.active,
          connected: true,
          controlMode: pkt.controlMode === 'arcade' ? 'arcade' : 'car',
        };
        if (pkt.slot === 'p1' && pkt.speedLevel <= 9) {
          setSpeedLevel(pkt.speedLevel);
        }
      },
      onAction: (pkt) => {
        if (pkt.action === 'camera') {
          setCameraMode((prev) =>
            pkt.payload === 'overhead' || pkt.payload === 'top' || pkt.payload === 'chase'
              ? pkt.payload
              : nextCameraMode(prev),
          );
          return;
        }
        if (pkt.action === 'flip_camera') {
          setFlippedOverhead((prev) => !prev);
          return;
        }
        // Ignore remote 'pause' during READY, MODE_SELECT, or GAME_OVER so tapping Pause before kickoff never opens Mode Select!
        if (pkt.action === 'pause') {
          const phase = matchRef.current.phase;
          if (phase === 'PLAYING' || phase === 'COUNTDOWN' || phase === 'PAUSED') {
            handleTogglePlay();
          }
        } else if (pkt.action === 'restart') {
          registerPhoneRestartVoteRef.current(pkt.slot);
        } else if (pkt.action === 'repair_progress' && pkt.payload) {
          try {
            const parsed = JSON.parse(pkt.payload) as {
              stage: 'wheels' | 'battery';
              wheelL: boolean;
              wheelR: boolean;
              bat1: boolean;
              bat2: boolean;
            };
            updateRobotRepairProgress(matchRef.current, pkt.slot, parsed);
            syncBrokenSlots();
          } catch {
            // ignore malformed payload
          }
        } else if (pkt.action === 'repair_complete') {
          if (repairRobot(matchRef.current, pkt.slot)) {
            syncBrokenSlots();
          }
        }
      },
    });
    phoneHostRef.current = host;
    host.updateLobbyMeta(currentMode, teamNames, matchRef.current.phase, {
      cameraMode: cameraModeRef.current,
      flippedOverhead: flippedOverheadRef.current,
    });

    const url = buildRoomJoinUrl(host.roomCode, currentMode);
    void QRCode.toDataURL(url, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then(setRoomQrDataUrl);

    return host;
  }, [handleTogglePlay, teamNames]);

  const getEffectiveSlot = useCallback(
    (desc: SlotDescriptor): SlotDescriptor & { playerName?: string } => {
      const ov = customColors[desc.slot];
      if (!ov) return desc;
      return { ...desc, body: ov.body, arm: ov.arm, playerName: ov.name };
    },
    [customColors],
  );

  const handleCustomizeColor = useCallback(
    (desc: SlotDescriptor, part: 'body' | 'arm', nextColor: RobotColor) => {
      const current = customColorsRef.current[desc.slot] ?? {
        body: desc.body,
        arm: desc.arm,
        name: '',
      };
      const updated =
        part === 'body' ? { ...current, body: nextColor } : { ...current, arm: nextColor };
      customColorsRef.current = { ...customColorsRef.current, [desc.slot]: updated };
      setCustomColors(customColorsRef.current);
      setRobotColors(matchRef.current, desc.slot, updated.body, updated.arm, updated.name);
      sceneRef.current?.syncState(matchRef.current, 0.016);
      phoneHostRef.current?.updateHostProfile({
        slot: desc.slot,
        playerName: updated.name ?? '',
        bodyColor: updated.body,
        armColor: updated.arm,
      });
    },
    [],
  );

  const handleUpdateTeamName = useCallback(
    (side: 'home' | 'away', raw: string) => {
      const cleaned = raw.slice(0, 14);
      setTeamNames((prev) => {
        const next = { ...prev, [side]: cleaned };
        phoneHostRef.current?.updateLobbyMeta(matchRef.current.mode, next);
        return next;
      });
    },
    [],
  );

  const handleChangeTargetScore = useCallback((nextTarget: number | null) => {
    setTargetScoreState(nextTarget);
    setTargetScore(matchRef.current, nextTarget);
  }, []);

  const handleChangeCpuDifficulty = useCallback((nextDiff: CpuDifficulty) => {
    setCpuDifficultyState(nextDiff);
    setCpuDifficulty(matchRef.current, nextDiff);
  }, []);

  const handleOpenPhoneSettings = useCallback(() => {
    const s = matchRef.current;
    if (s.phase === 'PLAYING' || s.phase === 'COUNTDOWN') {
      s.phase = 'PAUSED';
      pausedByPhoneSettingsRef.current = true;
      syncHudFromState();
    } else {
      pausedByPhoneSettingsRef.current = false;
    }
    clearTouchDriveInputs();
    setPhoneSettingsOpen(true);
  }, [clearTouchDriveInputs, syncHudFromState]);

  const handleClosePhoneSettings = useCallback(() => {
    setPhoneSettingsOpen(false);
    if (pausedByPhoneSettingsRef.current) {
      pausedByPhoneSettingsRef.current = false;
      const s = matchRef.current;
      if (s.phase === 'PAUSED') {
        s.phase = s.countdownTimer > 0 ? 'COUNTDOWN' : 'PLAYING';
        syncHudFromState();
      }
    }
  }, [syncHudFromState]);

  const handleCloseKbControls = useCallback(() => {
    setKbControlsOpen(false);
    if (pausedByKbControlsRef.current) {
      pausedByKbControlsRef.current = false;
      const s = matchRef.current;
      if (s.phase === 'PAUSED') {
        s.phase = s.countdownTimer > 0 ? 'COUNTDOWN' : 'PLAYING';
        setArenaFocused(true);
        syncHudFromState();
      }
    }
  }, [syncHudFromState]);

  const handleOpenGameMenu = useCallback(() => {
    const s = matchRef.current;
    if (s.phase === 'PLAYING' || s.phase === 'COUNTDOWN') {
      s.phase = 'PAUSED';
      pausedByGameMenuRef.current = true;
      syncHudFromState();
    } else {
      pausedByGameMenuRef.current = false;
    }
    keysRef.current.clear();
    clearTouchDriveInputs();
    setGameMenuOpen(true);
  }, [clearTouchDriveInputs, syncHudFromState]);

  const handleCloseGameMenu = useCallback(
    (resumeIfPaused = true) => {
      setGameMenuOpen(false);
      if (resumeIfPaused && pausedByGameMenuRef.current) {
        pausedByGameMenuRef.current = false;
        const s = matchRef.current;
        if (s.phase === 'PAUSED') {
          s.phase = s.countdownTimer > 0 ? 'COUNTDOWN' : 'PLAYING';
          setArenaFocused(true);
          syncHudFromState();
        }
      } else if (!resumeIfPaused) {
        pausedByGameMenuRef.current = false;
      }
    },
    [syncHudFromState],
  );

  const handleStartGameFromHub = useCallback(() => {
    setStartPromptOpen(false);
    setActiveColorWheel(null);
    setReadyColorWheelOpen(false);
    setPhoneModalOpen(false);
    setPhoneSettingsOpen(false);
    setBoardMinimized(false);
    setTargetScore(matchRef.current, targetScoreState);
    setCpuDifficulty(matchRef.current, cpuDifficulty);
    const hasConnectedPhones = Boolean(
      phoneHostStatus && Object.values(phoneHostStatus.connectedSlots).some(Boolean),
    );
    for (const r of matchRef.current.robots) {
      r.isReady = false;
    }
    if (hasConnectedPhones) {
      // Preserve player-chosen robot positions from pre-match positioning warmup
      startCountdownInPlace(matchRef.current);
    } else {
      resetFullMatch(matchRef.current);
      startKickoffCountdown(matchRef.current);
    }
    phoneHostRef.current?.resetReadyStates();
    triggerBroadcastIntro();
    syncHudFromState();

    if (isMobileDevice) {
      setShowJoystick(true);
      setCameraMode('overhead');
      sceneRef.current?.setCameraMode('overhead');
      if (!fullscreen) {
        void enterFullscreen();
      }
    }
  }, [cpuDifficulty, fullscreen, enterFullscreen, isMobileDevice, phoneHostStatus, syncHudFromState, targetScoreState, triggerBroadcastIntro]);

  const handleRequestStartGame = useCallback(() => {
    const hasConnectedPhones = Boolean(
      phoneHostStatus && Object.values(phoneHostStatus.connectedSlots).some(Boolean),
    );
    if (hasConnectedPhones || isMobileDevice) {
      setStartPromptOpen(false);
      handleStartGameFromHub();
      return;
    }
    setStartPromptOpen(true);
  }, [handleStartGameFromHub, isMobileDevice, phoneHostStatus]);

  // Keep connected phones synced with live matchPhase, mode, and teamNames
  useEffect(() => {
    if (phoneHostRef.current) {
      phoneHostRef.current.updateLobbyMeta(hud.mode, teamNames, hud.phase);
    }
  }, [hud.mode, hud.phase, teamNames]);

  // Auto-minimize QR modal & get ready once all players for the mode are connected
  useEffect(() => {
    if (!phoneModalOpen || hud.phase !== 'READY' || !phoneHostStatus?.roomCode) return;
    const activeSlots = getSlotsForMode(hud.mode);
    if (activeSlots.length === 0) return;
    const connectedCount = activeSlots.filter((d) => phoneHostStatus.connectedSlots[d.slot]).length;
    if (
      connectedCount >= activeSlots.length &&
      qrAutoMinimizedForRoomRef.current !== phoneHostStatus.roomCode
    ) {
      qrAutoMinimizedForRoomRef.current = phoneHostStatus.roomCode;
      setActiveColorWheel(null);
      setPhoneModalOpen(false);
      setBoardMinimized(true);
      setArenaFocused(true);
    }
  }, [hud.mode, hud.phase, phoneHostStatus, phoneModalOpen]);

  useEffect(() => {
    qrAutoMinimizedForRoomRef.current = null;
  }, [hud.mode]);

  // Auto-start match when all connected phone players press READY (no need to press Start on laptop!)
  useEffect(() => {
    if (hud.phase !== 'READY' || !phoneHostStatus) return;
    const activeSlots = getSlotsForMode(hud.mode);
    const connected = activeSlots.filter((d) => phoneHostStatus.connectedSlots[d.slot]);
    const ready = activeSlots.filter((d) => phoneHostStatus.readySlots[d.slot]);
    const minRequired =
      hud.mode === '1v1-cpu' || (practiceSolo && isTeamPracticeMode(hud.mode))
        ? 1
        : 2;
    if (connected.length < minRequired || ready.length !== connected.length) return;

    // Start immediately when every slot for the mode is connected & ready; otherwise brief 2.5s grace window
    const delayMs = connected.length === activeSlots.length ? 350 : 2500;
    const timer = window.setTimeout(() => {
      if (matchRef.current.phase !== 'READY') return;
      setActiveColorWheel(null);
      setPhoneModalOpen(false);
      setBoardMinimized(false);
      setTargetScore(matchRef.current, targetScoreState);
    setCpuDifficulty(matchRef.current, cpuDifficulty);
      for (const r of matchRef.current.robots) {
        r.isReady = false;
      }
      startCountdownInPlace(matchRef.current);
      phoneHostRef.current?.resetReadyStates();
      triggerBroadcastIntro();
      syncHudFromState();
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [cpuDifficulty, hud.mode, hud.phase, phoneHostStatus, practiceSolo, syncHudFromState, targetScoreState, triggerBroadcastIntro]);

  useEffect(() => {
    if (phoneModalOpen) {
      const host = ensureWirelessHost();
      host.updateLobbyMeta(matchRef.current.mode, teamNames);
      const url = buildRoomJoinUrl(host.roomCode, matchRef.current.mode);
      void QRCode.toDataURL(url, {
        width: 240,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' },
      }).then(setRoomQrDataUrl);
    }
  }, [phoneModalOpen, ensureWirelessHost, teamNames, hud.mode]);

  // Publish active Practice room to Spectator Hub directory (localStorage + BroadcastChannel every 1.5s)
  useEffect(() => {
    if (!nearViewport || hud.phase === 'MODE_SELECT') return;
    const host = ensureWirelessHost();
    const roomCode = host.roomCode;
    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(LIVE_ROOMS_CHANNEL) : null;

    const publish = () => {
      const s = matchRef.current;
      if (s.phase === 'MODE_SELECT') return;
      const defaults = defaultTeamNamesForMode(s.mode);
      const entry = {
        roomCode,
        category: 'practice' as const,
        mode: s.mode,
        homeName: teamNamesRef.current.home.trim() || defaults.home,
        awayName: teamNamesRef.current.away.trim() || defaults.away,
        scoreHome: s.scoreHome,
        scoreAway: s.scoreAway,
        phase: s.phase,
        updatedAt: Date.now(),
      };
      upsertPracticeLiveRoom(entry, channel);
      publishLiveRoomToRelay(entry);
    };

    publish();
    const id = window.setInterval(publish, 2000);
    return () => {
      window.clearInterval(id);
      removePracticeLiveRoom(roomCode, channel);
      removeLiveRoomFromRelay(roomCode);
      channel?.close();
    };
  }, [nearViewport, hud.phase, ensureWirelessHost]);

  const handleOpenPhoneHub = useCallback(() => {
    setActiveColorWheel(null);
    setBoardMinimized(false);
    setPhoneModalOpen(true);
  }, []);

  const handleMinimizePhoneHub = useCallback(() => {
    setActiveColorWheel(null);
    setPhoneModalOpen(false);
    setBoardMinimized(true);
  }, []);

  const handleCopyJoinUrl = useCallback(() => {
    const code = phoneHostRef.current?.roomCode;
    if (!code) return;
    const url = buildRoomJoinUrl(code, matchRef.current.mode);
    void navigator.clipboard?.writeText(url);
    setCopiedJoinLink(true);
    window.setTimeout(() => setCopiedJoinLink(false), 1600);
  }, []);

  // Main simulation & render loop (only runs while visible)
  useEffect(() => {
    if (!nearViewport || (!inView && !fullscreen)) return;

    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;
    let streamTimer = 0;
    let hitstopTimer = 0;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // Merge keyboard + mobile joystick inputs
      const keys = keysRef.current;
      const isTwoPlayer = matchRef.current.mode === '2p-1v1';

      const kb = pcKeybindsRef.current;
      let p1Throttle = 0;
      let p1Turn = 0;
      if (keys.has(kb.forward) || (!isTwoPlayer && keys.has('ArrowUp'))) p1Throttle += 1;
      if (keys.has(kb.backward) || (!isTwoPlayer && keys.has('ArrowDown'))) p1Throttle -= 1;
      if (keys.has(kb.left) || (!isTwoPlayer && keys.has('ArrowLeft'))) p1Turn += 1;
      if (keys.has(kb.right) || (!isTwoPlayer && keys.has('ArrowRight'))) p1Turn -= 1;

      if (joystickRef.current.active) {
        p1Throttle = joystickRef.current.throttle;
        p1Turn = joystickRef.current.turn;
      }
      const erovoutikaActive =
        !isTwoPlayer &&
        (erovoutikaInputRef.current.throttleActive || erovoutikaInputRef.current.turnActive);
      if (erovoutikaActive) {
        p1Throttle = erovoutikaInputRef.current.throttle;
        p1Turn = erovoutikaInputRef.current.turn;
      }
      if (remoteSlotsRef.current.p1.active) {
        p1Throttle = remoteSlotsRef.current.p1.throttle;
        p1Turn = remoteSlotsRef.current.p1.turn;
      }

      const p1Boost =
        keys.has(kb.boost) ||
        (!isTwoPlayer && keys.has('ShiftRight')) ||
        joystickBoostRef.current;
      const p2Boost = isTwoPlayer && (keys.has(kb.p2Boost) || keys.has('ShiftRight'));
      const erovoutikaBoostOnly =
        !isTwoPlayer &&
        joystickBoostRef.current &&
        touchControlStyleRef.current === 'erovoutika' &&
        !erovoutikaInputRef.current.throttleActive;
      if (
        p1Boost &&
        p1Throttle === 0 &&
        !joystickRef.current.active &&
        !erovoutikaInputRef.current.throttleActive &&
        !remoteSlotsRef.current.p1.active
      ) {
        p1Throttle = 1;
      }
      const resolvedKbMode: 'arcade' | 'car' =
        kbDriveStyleRef.current === 'auto'
          ? cameraModeRef.current !== 'chase'
            ? 'arcade'
            : 'car'
          : kbDriveStyleRef.current;
      const steerSign = resolvedKbMode === 'car' && kbInvertSteerRef.current ? -1 : 1;

      if (
        p1Turn !== 0 &&
        !joystickRef.current.active &&
        !erovoutikaActive &&
        !remoteSlotsRef.current.p1.active
      ) {
        p1Turn *= steerSign;
      }

      const p1KbActive =
        keys.has(kb.forward) ||
        keys.has(kb.backward) ||
        keys.has(kb.left) ||
        keys.has(kb.right) ||
        (!isTwoPlayer &&
          (keys.has('ArrowUp') ||
            keys.has('ArrowDown') ||
            keys.has('ArrowLeft') ||
            keys.has('ArrowRight')));
      if (remoteSlotsRef.current.p1.active) {
        lastP1ControlModeRef.current = remoteSlotsRef.current.p1.controlMode;
      } else if (joystickRef.current.active) {
        lastP1ControlModeRef.current = 'arcade';
      } else if (erovoutikaActive || erovoutikaBoostOnly) {
        lastP1ControlModeRef.current = 'car';
      } else if (p1KbActive) {
        lastP1ControlModeRef.current = resolvedKbMode;
      }
      const resolvedP1ControlMode = lastP1ControlModeRef.current;

      // Exponential low-pass filter on drive inputs so thumb/key transitions feel silky smooth
      const inputAlpha = 1 - Math.exp(-15 * dt);
      smoothInputRef.current.throttle += (p1Throttle - smoothInputRef.current.throttle) * inputAlpha;
      smoothInputRef.current.turn += (p1Turn - smoothInputRef.current.turn) * inputAlpha;
      if (Math.abs(smoothInputRef.current.throttle) < 0.005) smoothInputRef.current.throttle = 0;
      if (Math.abs(smoothInputRef.current.turn) < 0.005) smoothInputRef.current.turn = 0;

      let p2Input: DriveInput | null = null;
      if (isTwoPlayer) {
        let p2Throttle = 0;
        let p2Turn = 0;
        const p2KbActive =
          keys.has(kb.p2Forward) ||
          keys.has(kb.p2Backward) ||
          keys.has(kb.p2Left) ||
          keys.has(kb.p2Right);
        if (keys.has(kb.p2Forward)) p2Throttle += 1;
        if (keys.has(kb.p2Backward)) p2Throttle -= 1;
        if (keys.has(kb.p2Left)) p2Turn += 1;
        if (keys.has(kb.p2Right)) p2Turn -= 1;
        if (p2Turn !== 0) p2Turn *= steerSign;

        if (joystickP2Ref.current.active) {
          p2Throttle = joystickP2Ref.current.throttle;
          p2Turn = joystickP2Ref.current.turn;
        }
        if (remoteSlotsRef.current.p2.active) {
          p2Throttle = remoteSlotsRef.current.p2.throttle;
          p2Turn = remoteSlotsRef.current.p2.turn;
        }

        if (remoteSlotsRef.current.p2.active) {
          lastP2ControlModeRef.current = remoteSlotsRef.current.p2.controlMode;
        } else if (joystickP2Ref.current.active) {
          lastP2ControlModeRef.current = 'arcade';
        } else if (p2KbActive) {
          lastP2ControlModeRef.current = resolvedKbMode;
        }

        smoothP2InputRef.current.throttle +=
          (p2Throttle - smoothP2InputRef.current.throttle) * inputAlpha;
        smoothP2InputRef.current.turn += (p2Turn - smoothP2InputRef.current.turn) * inputAlpha;
        if (Math.abs(smoothP2InputRef.current.throttle) < 0.005) {
          smoothP2InputRef.current.throttle = 0;
        }
        if (Math.abs(smoothP2InputRef.current.turn) < 0.005) {
          smoothP2InputRef.current.turn = 0;
        }
        p2Input = {
          throttle: smoothP2InputRef.current.throttle,
          turn: smoothP2InputRef.current.turn,
          speedLevel: p2Boost
            ? BOOST_SPEED_LEVEL
            : remoteSlotsRef.current.p2.connected
              ? remoteSlotsRef.current.p2.speedLevel
              : speedLevelRef.current,
          controlMode: lastP2ControlModeRef.current,
        };
      }

      // Build remote phone inputs map for all connected slots (p1..p10)
      // Phone Joystick uses 360-degree screen-aligned 'arcade' in Overhead view, and smooth Chase-relative
      // steering in Chase view via chaseSlots (LEFT always turns LEFT, RIGHT always turns RIGHT!).
      const remoteInputs: Partial<Record<PlayerSlot, DriveInput>> = {};
      ALL_PLAYER_SLOTS.forEach((slotKey) => {
        const rs = remoteSlotsRef.current[slotKey];
        if (!rs.connected) return;
        // During READY positioning warmup, include all connected phones (including p1 & p2) so players can position their cars!
        if (matchRef.current.phase === 'READY' || (slotKey !== 'p1' && !(isTwoPlayer && slotKey === 'p2'))) {
          remoteInputs[slotKey] = {
            throttle: rs.throttle,
            turn: rs.turn,
            speedLevel: rs.speedLevel,
            controlMode: rs.controlMode,
          };
        }
      });

      // Also allow PC / Laptop keyboard & touch joystick players to drive & position their cars during READY warmup!
      if (matchRef.current.phase === 'READY') {
        if (!remoteInputs.p1 && (Math.abs(smoothInputRef.current.throttle) > 0 || Math.abs(smoothInputRef.current.turn) > 0)) {
          remoteInputs.p1 = {
            throttle: smoothInputRef.current.throttle,
            turn: smoothInputRef.current.turn,
            speedLevel: p1Boost ? 9 : speedLevelRef.current,
            controlMode: resolvedP1ControlMode,
          };
        }
        if (
          isTwoPlayer &&
          p2Input &&
          !remoteInputs.p2 &&
          (Math.abs(p2Input.throttle) > 0 || Math.abs(p2Input.turn) > 0)
        ) {
          remoteInputs.p2 = p2Input;
        }
      }

      // Keyboard Q/E third-person POV orbit
      if (cameraModeRef.current === 'chase') {
        let povTurn = 0;
        if (keys.has('KeyQ')) povTurn += 1;
        if (keys.has('KeyE')) povTurn -= 1;
        if (povTurn !== 0) {
          sceneRef.current?.rotateChasePov(povTurn * 2.1 * dt, 0);
        }
      }

      const isChaseNow = cameraModeRef.current === 'chase';
      const isFlippedNow = flippedOverheadRef.current;
      if (introLockRef.current) {
        // Hold match cleanly during Tekken pre-fight camera cuts until FIGHT! unlocks controls
        if (matchRef.current.events) matchRef.current.events.length = 0;
      } else if (hitstopTimer > 0) {
        hitstopTimer = Math.max(0, hitstopTimer - dt);
        if (matchRef.current.events) matchRef.current.events.length = 0;
      } else if (matchRef.current.phase !== 'GAME_OVER') {
        stepMatchPhysics(
          matchRef.current,
          {
            throttle: smoothInputRef.current.throttle,
            turn: smoothInputRef.current.turn,
            speedLevel: remoteSlotsRef.current.p1.connected
              ? remoteSlotsRef.current.p1.speedLevel
              : p1Boost
                ? BOOST_SPEED_LEVEL
                : speedLevelRef.current,
            controlMode: resolvedP1ControlMode,
          },
          p2Input,
          dt,
          remoteInputs,
          isChaseNow || isFlippedNow
            ? {
                ...(isChaseNow
                  ? {
                      chaseSlots: {
                        p1: true,
                        p2: true,
                        p3: true,
                        p4: true,
                        p5: true,
                        p6: true,
                        p7: true,
                        p8: true,
                        p9: true,
                        p10: true,
                      },
                    }
                  : {}),
                ...(isFlippedNow
                  ? {
                      flippedOverheadSlots: {
                        p1: true,
                        p2: true,
                        p3: true,
                        p4: true,
                        p5: true,
                        p6: true,
                        p7: true,
                        p8: true,
                        p9: true,
                        p10: true,
                      },
                    }
                  : {}),
              }
            : undefined,
        );

        // Record lightweight 30Hz snapshots into ReplayRingBuffer during active play & goal celebrations
        const liveState = matchRef.current;
        if (liveState.phase === 'PLAYING' || liveState.phase === 'GOAL_CELEBRATION') {
          replayBufferRef.current.record(now, () => cloneSoccerReplaySnapshot(liveState));
        }

        // Trigger 2.5s YOU WIN / YOU LOSE -> 8.0s Slow-Mo Winning-Goal Highlight Replay -> Game Over Modal
        if (liveState.phase === 'GAME_OVER' && !endTriggeredRef.current) {
          endTriggeredRef.current = true;
          const dim = getArenaDimForMode(liveState.mode);
          const endedOnGoal =
            liveState.lastScorer !== null && Math.abs(liveState.ball.x) > dim.pitchHalfX;
          if (endedOnGoal) {
            // Capture the winning ball slamming into the back woven net, rebounding softly, and settling
            const simBall = { ...liveState.ball };
            const baseSnap = cloneSoccerReplaySnapshot(liveState);
            replayBufferRef.current.record(now + 20, () => ({ ...baseSnap }));
            const tailFrames = 18;
            const tailFrameMs = 33;
            const tailSubDt = (tailFrameMs / 1000) / 6;
            for (let f = 1; f <= tailFrames; f += 1) {
              for (let s = 0; s < 6; s += 1) {
                stepBallInGoalNet(simBall, tailSubDt, dim);
              }
              const snapBallX = simBall.x;
              const snapBallZ = simBall.z;
              const snapBallVx = simBall.vx;
              const snapBallVz = simBall.vz;
              replayBufferRef.current.record(now + 20 + f * tailFrameMs, () => ({
                ...baseSnap,
                ballX: snapBallX,
                ballZ: snapBallZ,
                ballVx: snapBallVx,
                ballVz: snapBallVz,
              }));
            }
          } else {
            // Capture final climax frame right before freezing the last 5.0 seconds
            replayBufferRef.current.record(now + 40, () => cloneSoccerReplaySnapshot(liveState));
          }
          const frozen = replayBufferRef.current.freezeForPlayback(5000);
          frozenReplayFramesRef.current = frozen;

          const defaults = defaultTeamNamesForMode(liveState.mode);
          const homeLabel = teamNamesRef.current.home.trim() || defaults.home;
          const awayLabel = teamNamesRef.current.away.trim() || defaults.away;
          const winnerSide: 'home' | 'away' | null =
            liveState.scoreHome > liveState.scoreAway
              ? 'home'
              : liveState.scoreAway > liveState.scoreHome
                ? 'away'
                : null;
          let outcomeKind: BroadcastOutcomeKind = 'draw';
          let subtitle = 'FULL TIME';
          let voiceLine: string | undefined;
          if (winnerSide === null) {
            outcomeKind = 'draw';
            subtitle = 'MATCH TIED';
          } else if (liveState.mode === '2p-1v1') {
            outcomeKind = 'win';
            const winnerName = winnerSide === 'home' ? homeLabel : awayLabel;
            subtitle = `${winnerName} VICTORY`;
            voiceLine = `${winnerName} wins.`;
          } else {
            outcomeKind = winnerSide === 'home' ? 'win' : 'lose';
            subtitle = liveState.overtime
              ? 'GOLDEN GOAL DECIDER'
              : winnerSide === 'home'
                ? `${homeLabel} VICTORY`
                : `${awayLabel} WINS`;
          }
          setEndScoreText(
            `${homeLabel} ${liveState.scoreHome} - ${liveState.scoreAway} ${awayLabel}`,
          );
          setShowGameOverModal(false);
          syncHudFromState();
          startBroadcastEndSequence({
            outcome: outcomeKind,
            outcomeSubtitle: subtitle,
            winnerSide,
            focusX: liveState.ball.x,
            focusZ: liveState.ball.z,
            voiceLine,
            hasHighlight: frozen.length >= 2,
            bannerDurationMs: 2500,
            highlightDurationMs: 8000,
            onComplete: () => {
              setShowGameOverModal(true);
            },
          });
        }
      } else if (
        matchRef.current.phase === 'GAME_OVER' &&
        Math.hypot(matchRef.current.ball.vx, matchRef.current.ball.vz) > 0.015
      ) {
        // Continue live net-catch settle during the 2.5s YOU WIN banner so the ball visibly cradles into the net
        const dim = getArenaDimForMode(matchRef.current.mode);
        if (Math.abs(matchRef.current.ball.x) > dim.pitchHalfX) {
          const settleSubDt = dt / 6;
          for (let s = 0; s < 6; s += 1) {
            stepBallInGoalNet(matchRef.current.ball, settleSubDt, dim);
          }
        }
      }

      // Sync active Tekken broadcast camera override + render live state or 5.0s Winning-Goal Highlight Replay
      sceneRef.current?.setCinematicOverride(broadcastCameraOverrideRef.current);
      if (
        broadcastPhaseRef.current === 'end_highlight' &&
        frozenReplayFramesRef.current.length > 0
      ) {
        const pair = sampleReplayFramePair(
          frozenReplayFramesRef.current,
          broadcastHighlightProgressRef.current,
        );
        if (pair) {
          if (!replayStateScratchRef.current) {
            replayStateScratchRef.current = createInitialMatchState(pair.a.mode, DEFAULT_SPEED_LEVEL);
          }
          const replayState = hydrateReplayMatchState(
            replayStateScratchRef.current,
            pair.a,
            pair.b,
            pair.alpha,
          );
          sceneRef.current?.syncState(replayState, dt);
        } else {
          sceneRef.current?.syncState(matchRef.current, dt);
        }
      } else {
        sceneRef.current?.syncState(matchRef.current, dt);
      }

      // Consume typed physics events for kinetic Web Audio & brief micro-hitstop on heavy impacts
      {
        const events = matchRef.current.events;
        if (events && events.length > 0) {
          for (let i = 0; i < events.length; i++) {
            const ev = events[i];
            if (ev.type === 'ball_kick') {
              playBallKick(ev.intensity);
            } else if (ev.type === 'wall_hit') {
              playWallHit(ev.intensity, false);
            } else if (ev.type === 'post_hit') {
              playWallHit(ev.intensity, true);
              if (ev.intensity > 0.65) hitstopTimer = Math.max(hitstopTimer, 0.036);
            } else if (ev.type === 'robot_clash') {
              playRobotClash(ev.intensity);
              if (ev.intensity > 0.85) hitstopTimer = Math.max(hitstopTimer, 0.032);
            } else if (ev.type === 'boost_start') {
              playBoostWhoosh();
            } else if (ev.type === 'breakdown') {
              playRobotClash(1.0);
              hitstopTimer = Math.max(hitstopTimer, 0.042);
            }
          }
        }
      }

      // Subtle Web Audio cues on state transitions (respects mute state)
      {
        const s = matchRef.current;
        const cInt =
          s.phase === 'COUNTDOWN' ? Math.max(1, Math.min(3, Math.ceil(s.countdownTimer))) : 0;
        const prev = audioPrevRef.current;
        if (!prev) {
          audioPrevRef.current = {
            phase: s.phase,
            countdownInt: cInt,
            scoreHome: s.scoreHome,
            scoreAway: s.scoreAway,
            overtime: s.overtime,
            deadlock: s.deadlockCount,
          };
        } else {
          if (
            !broadcastIntroActiveRef.current &&
            s.phase === 'COUNTDOWN' &&
            cInt > 0 &&
            cInt !== prev.countdownInt
          ) {
            playCountdownTick(cInt as 1 | 2 | 3);
          }
          if (!broadcastIntroActiveRef.current && prev.phase === 'COUNTDOWN' && s.phase === 'PLAYING') {
            playWhistleStart();
          }
          if (s.scoreHome > prev.scoreHome) {
            playGoalHorn('home');
          } else if (s.scoreAway > prev.scoreAway) {
            playGoalHorn('away');
          }
          if (!prev.overtime && s.overtime) {
            playOvertimeSiren();
          }
          if (s.deadlockCount !== null && s.deadlockCount !== prev.deadlock) {
            playDeadlockTick(s.deadlockCount);
          }
          prev.phase = s.phase;
          prev.countdownInt = cInt;
          prev.scoreHome = s.scoreHome;
          prev.scoreAway = s.scoreAway;
          prev.overtime = s.overtime;
          prev.deadlock = s.deadlockCount;
        }
      }

      // Stream live arena snapshot (~20Hz) to connected phone/laptop controllers & spectators
      streamTimer += dt;
      if (streamTimer >= 0.05 && phoneHostRef.current && phoneHostRef.current.getTotalConnectionCount() > 0) {
        streamTimer = 0;
        const s = matchRef.current;
        const activeSlotDescs = getSlotsForMode(s.mode);
        const connectedCount = activeSlotDescs.filter(
          (d) => remoteSlotsRef.current[d.slot].connected,
        ).length;
        const readyCount = activeSlotDescs.filter((d) => {
          const r = s.robots.find((bot) => bot.slot === d.slot);
          return Boolean(remoteSlotsRef.current[d.slot].connected && r?.isReady);
        }).length;
        phoneHostRef.current.broadcastSpectatorFrame({
          roomCode: phoneHostRef.current.roomCode,
          mode: s.mode,
          phase: s.phase,
          scoreHome: s.scoreHome,
          scoreAway: s.scoreAway,
          matchTimeRemaining: s.matchTimeRemaining,
          overtime: s.overtime,
          connectedCount,
          readyCount,
          maxSlots: activeSlotDescs.length,
          targetScore: s.targetScore,
          teamNames: { ...teamNamesRef.current },
          arenaBackdrop: s.arenaBackdrop,
          lastScorer: s.lastScorer,
          goalBannerTimer: s.goalBannerTimer,
          countdownTimer: s.countdownTimer,
          startFlashTimer: s.startFlashTimer,
          deadlockCount: s.deadlockCount,
          idleCountdown: s.idleCountdown !== null ? Number(s.idleCountdown.toFixed(1)) : null,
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
            broken: r.broken,
            repairProgress: r.repairProgress,
          })),
        });
      }

      // Sync broken robot state immediately whenever a breakdown or repair step occurs
      syncBrokenSlots();

      // Throttle React HUD state updates to ~8Hz for smooth 60fps WebGL
      hudTimer += dt;
      if (hudTimer >= 0.125) {
        hudTimer = 0;
        syncHudFromState();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    broadcastCameraOverrideRef,
    broadcastHighlightProgressRef,
    fullscreen,
    inView,
    nearViewport,
    startBroadcastEndSequence,
    syncBrokenSlots,
    syncHudFromState,
  ]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (cameraMode !== 'chase' || povDragRef.current.pointerId !== null) return;
    povDragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (povDragRef.current.pointerId !== e.pointerId) return;
    const rawDx = e.clientX - povDragRef.current.lastX;
    const rawDy = e.clientY - povDragRef.current.lastY;
    povDragRef.current.lastX = e.clientX;
    povDragRef.current.lastY = e.clientY;
    const dx = isCssRotatedLandscape ? rawDy : rawDx;
    const dy = isCssRotatedLandscape ? -rawDx : rawDy;
    sceneRef.current?.rotateChasePov(-dx * 0.007, dy * 0.005);
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (povDragRef.current.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    povDragRef.current.pointerId = null;
  };

  const cardBg = darkMode ? 'rgba(15, 23, 42, 0.78)' : 'rgba(255, 255, 255, 0.9)';
  const hairline = darkMode ? 'rgba(233, 237, 245, 0.14)' : 'rgba(11, 19, 36, 0.12)';
  const inkSecondary = darkMode ? '#94A3B8' : '#475569';

  const isPlaying =
    hud.phase === 'PLAYING' ||
    hud.phase === 'COUNTDOWN' ||
    hud.phase === 'GOAL_CELEBRATION';

  return (
    <div
      ref={hostRef}
      className={
        practiceSolo
          ? 'mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col'
          : 'mx-auto w-full max-w-6xl'
      }
    >
      {/* Section Header (hidden in standalone Practice Match so mobile phones get maximum arena height!) */}
      {!practiceSolo && (
        <div className="mb-6 flex flex-col items-center justify-between gap-4 text-center sm:mb-8 lg:flex-row lg:items-end lg:text-left">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#F05A1A]">
              Interactive 3D Robotics Game
            </p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-4xl">
              E-SoccerBot V1 Arena
            </h2>
            <p
              style={{ color: inkSecondary }}
              className="mt-2 max-w-2xl text-sm leading-relaxed sm:text-base"
            >
              {isMobileDevice ? (
                <>
                  Drive the Erobot V1.5 SoccerBot on our 3D indoor pitch using the{' '}
                  <span className="font-mono text-xs font-semibold text-[#F05A1A]">
                    Erovoutika Pad
                  </span>{' '}
                  or 360° touch joystick. Trap the ball in the front scoop, outmaneuver the CPU bot,
                  and score.
                </>
              ) : (
                <>
                  Drive the Erobot V1.5 SoccerBot on our 3D indoor pitch using{' '}
                  <span className="font-mono text-xs font-semibold text-[#F05A1A]">WASD</span> /
                  Arrow keys and Shift Boost. Trap the ball in the front scoop, outmaneuver the CPU
                  bot, and score.
                </>
              )}
            </p>
          </div>

          {/* Live Telemetry Chip */}
          <div
            style={{ borderColor: hairline, backgroundColor: cardBg }}
            className="inline-flex items-center gap-3 rounded-xl border px-3.5 py-2 font-mono text-[11px]"
          >
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  isPlaying ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span>{isPlaying ? 'LIVE' : 'STANDBY'}</span>
            </span>
            <span className="opacity-30">|</span>
            <span ref={pwmLeftRef}>L:{hud.pwmLeft}</span>
            <span ref={pwmRightRef}>R:{hud.pwmRight}</span>
            <span className="text-[#F05A1A]">SPD:{hud.speedPwm}</span>
          </div>
        </div>
      )}

      {/* Fullscreen dark backdrop behind rotated landscape container */}
      {fullscreen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[74] bg-[#070d19]"
        />
      )}

      {/* Main Arena Stage (supports full-viewport mobile landscape fullscreen) */}
      <div
        ref={stageRef}
        tabIndex={0}
        onPointerDown={ensureAudioUnlocked}
        onClick={() => setArenaFocused(true)}
        onFocus={() => setArenaFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setArenaFocused(false);
          }
        }}
        style={
          isCssRotatedLandscape
            ? {
                borderColor: arenaFocused ? '#F05A1A' : hairline,
                width: `${viewport.h}px`,
                height: `${viewport.w}px`,
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%) rotate(90deg)',
                transformOrigin: 'center center',
                paddingTop: 'env(safe-area-inset-right, 0px)',
                paddingRight: 'env(safe-area-inset-bottom, 0px)',
                paddingBottom: 'env(safe-area-inset-left, 0px)',
                paddingLeft: 'env(safe-area-inset-top, 0px)',
              }
            : fullscreen
              ? {
                  borderColor: arenaFocused ? '#F05A1A' : hairline,
                  paddingTop: 'env(safe-area-inset-top, 0px)',
                  paddingRight: 'env(safe-area-inset-right, 0px)',
                  paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                  paddingLeft: 'env(safe-area-inset-left, 0px)',
                }
              : { borderColor: arenaFocused ? '#F05A1A' : hairline }
        }
        className={
          fullscreen
            ? isCssRotatedLandscape
              ? 'fixed z-[75] flex flex-col bg-[#070d19] outline-none'
              : 'fixed inset-0 z-[75] flex flex-col bg-[#070d19] outline-none'
            : `relative overflow-hidden rounded-2xl border shadow-[var(--sc-e3)] outline-none transition-colors ${
                practiceSolo ? 'flex min-h-0 flex-1 flex-col' : ''
              } ${
                arenaFocused ? 'ring-2 ring-[#F05A1A]/35' : ''
              }`
        }
      >
        {/* Top HUD Bar — zero-overflow responsive row & zero backdrop-blur for locked 60fps */}
        <div
          className={`z-20 flex gap-1.5 border-b px-2 py-1 sm:px-3 sm:py-1.5 ${
            fullscreen || isShortLandscape
              ? 'flex-row items-center justify-between'
              : 'flex-col sm:flex-row sm:items-center sm:justify-between'
          } ${
            darkMode || fullscreen
              ? 'border-white/10 bg-slate-950/95 text-slate-100'
              : 'border-slate-900/10 bg-white/95 text-slate-900'
          }`}
        >
          {/* Arena Title + Live Controller Status Pill + (non-fullscreen portrait mobile) Fullscreen button */}
          <div className="flex min-w-0 shrink-0 items-center justify-between gap-2">
            <div className="flex min-w-0 shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[10px] font-bold tracking-wider sm:text-[11px]">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#F05A1A]" />
              <span className={fullscreen ? 'hidden xl:inline opacity-85' : 'opacity-85'}>
                EROVOUTIKA ARENA
              </span>
              {fullscreen && <span className="opacity-85 xl:hidden">ARENA</span>}
            </div>

            {/* Clear On-Screen Controller Status Pill (Zero backdrop-blur, zero per-frame re-renders!) */}
            {!isMobileDevice &&
              (() => {
                const modeSlots = getSlotsForMode(hud.mode);
                const connectedPhoneCount = phoneHostStatus
                  ? modeSlots.filter((d) => phoneHostStatus.connectedSlots[d.slot]).length
                  : 0;
                const hasPhone = connectedPhoneCount > 0;
                return (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenPhoneHub();
                    }}
                    title={
                      hasPhone
                        ? `Phone Controller Connected (${connectedPhoneCount}/${modeSlots.length}) — Click to manage Phone QR Hub`
                        : 'Controller Not Connected · Playing on Keyboard — Click to connect Phone via QR'
                    }
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                      hasPhone
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                        : darkMode || fullscreen
                          ? 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                          : 'border-amber-600/40 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        hasPhone ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    {hasPhone ? (
                      <span>
                        Phone Connected ({connectedPhoneCount}/{modeSlots.length})
                      </span>
                    ) : (
                      <>
                        <span className="hidden lg:inline">
                          Controller Not Connected · Keyboard
                        </span>
                        <span className="lg:hidden">Not Connected · KB</span>
                      </>
                    )}
                  </button>
                );
              })()}

            {!fullscreen && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleToggleFullscreen();
                }}
                title="Fullscreen Arena (Landscape on Mobile)"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-current/20 px-2 py-1 font-mono text-xs transition-colors hover:bg-current/10 sm:hidden"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Action Controls — unified Erovoutika button family, single orange primary CTA, zero rainbow border clutter */}
          <div
            className={`flex min-w-0 items-center gap-1 whitespace-nowrap sm:gap-1.5 ${
              fullscreen || isShortLandscape ? 'flex-nowrap overflow-x-auto' : 'flex-wrap sm:flex-nowrap'
            }`}
          >
            {(() => {
              const isDarkHud = darkMode || fullscreen;
              const hudBtnBase = isDarkHud
                ? 'border-white/[0.12] bg-white/[0.04] text-slate-200 hover:border-white/25 hover:bg-white/[0.09] hover:text-white'
                : 'border-slate-900/15 bg-slate-900/[0.03] text-slate-800 hover:bg-slate-900/[0.08]';
              const hudBtnActive = isDarkHud
                ? 'border-[#F05A1A]/60 bg-[#F05A1A]/15 text-[#fdba74]'
                : 'border-[#F05A1A]/50 bg-[#F05A1A]/12 text-[#c2410c]';
              const connectedPhones = phoneHostStatus
                ? Object.values(phoneHostStatus.connectedSlots).filter(Boolean).length
                : 0;
              return (
                <>
                  <button
                    type="button"
                    title={isPlaying ? 'Pause match (P)' : 'Start or resume match (P)'}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTogglePlay();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#F05A1A] px-2.5 py-1 font-mono text-[10px] font-semibold text-white shadow-sm transition-colors hover:bg-[#d94e12] sm:px-3 sm:text-[11px]"
                  >
                    {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleReset();
                    }}
                    title="Reset and pick a new game mode"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] font-medium transition-colors sm:px-2 sm:text-[11px] ${hudBtnBase}`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Reset</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenModeSelect();
                    }}
                    title="Change game mode"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition-colors sm:text-[11px] ${hudBtnBase}`}
                  >
                    {hud.mode === '2p-1v1' ? (
                      <Users className="h-3.5 w-3.5 text-slate-300" />
                    ) : isTeamPracticeMode(hud.mode) ? (
                      <Swords className="h-3.5 w-3.5 text-slate-300" />
                    ) : (
                      <Bot className="h-3.5 w-3.5 text-slate-300" />
                    )}
                    <span>
                      {hud.mode === '2p-1v1'
                        ? practiceSolo
                          ? '1v1'
                          : '2P 1v1'
                        : hud.mode === '2v2-cpu'
                          ? practiceSolo
                            ? '2v2 Solo'
                            : '2v2'
                          : hud.mode === '3v3-cpu'
                            ? practiceSolo
                              ? '3v3 Solo'
                              : '3v3'
                            : hud.mode === '5v5-cpu'
                              ? practiceSolo
                                ? '5v5 Solo'
                                : '5v5'
                              : '1vCPU'}
                    </span>
                  </button>

                  {(hud.mode === '1v1-cpu' || isTeamPracticeMode(hud.mode)) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const order: CpuDifficulty[] = ['easy', 'medium', 'hard'];
                        const next = order[(order.indexOf(cpuDifficulty) + 1) % order.length];
                        handleChangeCpuDifficulty(next);
                      }}
                      title="Click to cycle CPU Difficulty (Easy / Medium / Hard)"
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold uppercase transition-colors sm:text-[11px] ${hudBtnBase}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          cpuDifficulty === 'easy'
                            ? 'bg-emerald-400'
                            : cpuDifficulty === 'hard'
                              ? 'bg-rose-400'
                              : 'bg-amber-400'
                        }`}
                      />
                      <span>{cpuDifficulty === 'medium' ? 'Med' : cpuDifficulty}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCameraMode((m) => nextCameraMode(m));
                    }}
                    title={`Camera: ${cameraModeLabel(cameraMode)} — Click to cycle Overhead / Top View / Chase`}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] font-medium transition-colors sm:px-2 sm:text-[11px] ${hudBtnBase}`}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {effectiveW >= 520 && <span>{cameraModeLabel(cameraMode)}</span>}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFlippedOverhead((f) => !f);
                    }}
                    title="Flip Overhead Camera Side (Mirror Left / Right)"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] font-medium transition-colors sm:px-2 sm:text-[11px] ${
                      flippedOverhead ? hudBtnActive : hudBtnBase
                    }`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                    {effectiveW >= 640 && <span>Flip</span>}
                  </button>

                  {/* Connect Phone Controller via QR (PC Desktop only — NEVER rendered on Phones) */}
                  {!isMobileDevice && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenPhoneHub();
                      }}
                      title="Scan QR Code to connect Phone Controller(s) to this PC"
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                        connectedPhones > 0
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/22'
                          : hudBtnBase
                      }`}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span>{connectedPhones > 0 ? `Phone QR (${connectedPhones})` : 'Phone QR'}</span>
                    </button>
                  )}

                  {/* PC-Only Controls Button (NEVER rendered on Phone!) */}
                  {!isMobileDevice && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setKbControlsOpen(true);
                      }}
                      title="PC / Laptop Keyboard Controls & Settings"
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                        kbControlsOpen ? hudBtnActive : hudBtnBase
                      }`}
                    >
                      <Keyboard className="h-3.5 w-3.5" />
                      <span className="hidden xl:inline">PC Controls</span>
                    </button>
                  )}

                  {/* Phone-Only Control Switcher & Settings (NEVER rendered on PC!) */}
                  {isMobileDevice && hud.mode !== '2p-1v1' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTouchControlStyle((prev) => (prev === 'erovoutika' ? 'joystick' : 'erovoutika'));
                      }}
                      title="Switch touch control style (Erovoutika Pad vs Joystick)"
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition-colors sm:text-[11px] ${hudBtnBase}`}
                    >
                      {touchControlStyle === 'erovoutika' ? (
                        <>
                          <SlidersHorizontal className="h-3.5 w-3.5 text-[#F05A1A]" />
                          <span>{effectiveW < 420 ? 'Pad' : 'Erovoutika'}</span>
                        </>
                      ) : (
                        <>
                          <Gamepad2 className="h-3.5 w-3.5 text-sky-400" />
                          <span>{effectiveW < 420 ? 'Stick' : 'Joystick'}</span>
                        </>
                      )}
                    </button>
                  )}

                  {isMobileDevice && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const s = matchRef.current;
                        if (s.phase === 'PLAYING' || s.phase === 'COUNTDOWN') {
                          s.phase = 'PAUSED';
                          pausedByPhoneSettingsRef.current = true;
                          syncHudFromState();
                        }
                        clearTouchDriveInputs();
                        setPhoneColorModalOpen(true);
                      }}
                      title="Customize Car Color"
                      aria-label="Customize Car Color"
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] font-semibold transition-colors sm:px-2 sm:text-[11px] ${
                        phoneColorModalOpen ? hudBtnActive : hudBtnBase
                      }`}
                    >
                      <span
                        className="h-3 w-3 shrink-0 rounded-full border border-white/70 shadow-sm"
                        style={{
                          backgroundColor: resolveRobotHex(
                            customColors.p1?.body ?? getSlotsForMode(hud.mode)[0]?.body ?? 'orange',
                          ),
                        }}
                      />
                      <Palette className="h-3.5 w-3.5" />
                      {effectiveW >= 480 && <span>Color</span>}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenGameMenu();
                    }}
                    title="Game Options & Settings"
                    aria-label="Game Options & Settings"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] font-semibold transition-colors sm:px-2 sm:text-[11px] ${
                      gameMenuOpen ? hudBtnActive : hudBtnBase
                    }`}
                  >
                    <Settings className="h-3.5 w-3.5" />
                    {effectiveW >= 520 && <span>Options</span>}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleMute();
                    }}
                    title={muted ? 'Unmute Arena Sound FX' : 'Mute Arena Sound FX'}
                    aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] transition-colors sm:px-2 sm:text-[11px] ${hudBtnBase}`}
                  >
                    {muted ? (
                      <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                  </button>

                  {/* Top-right Fullscreen button (always visible in fullscreen & on landscape/desktop) */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleFullscreen();
                    }}
                    title={fullscreen ? 'Exit Fullscreen' : 'Fullscreen Arena (Landscape on Mobile)'}
                    aria-label={fullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                    className={`${
                      fullscreen ? 'inline-flex' : 'hidden sm:inline-flex'
                    } cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-xs transition-colors sm:px-2 ${hudBtnBase}`}
                  >
                    {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  </button>
                </>
              );
            })()}
          </div>
        </div>

        {/* 3D WebGL Viewport — Flex-fills Practice screen cleanly with ZERO vertical scrollbar! */}
        <div
          className={`relative flex w-full overflow-hidden ${
            fullscreen || practiceSolo
              ? 'flex-1 min-h-0'
              : 'h-[380px] sm:h-[480px] lg:h-[540px]'
          }`}
        >
          {erovoutikaDockVisible && (
            <ErovoutikaThrottleWing
              speedLevel={speedLevel}
              rotatedLandscape={isCssRotatedLandscape}
              onThrottleChange={handleErovoutikaThrottle}
              onSpeedChange={setSpeedLevel}
              onStop={handleStopNow}
            />
          )}

          {/* Center Unobstructed 3D Arena Stage */}
          <div className="relative h-full min-w-0 flex-1">
            <div
              ref={canvasHostRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              onDoubleClick={() => {
                if (cameraMode === 'chase') sceneRef.current?.resetChasePov();
              }}
              style={{ touchAction: cameraMode === 'chase' ? 'none' : 'auto' }}
              className={`h-full w-full ${cameraMode === 'chase' ? 'cursor-grab active:cursor-grabbing' : ''}`}
            />

          {/* Split-Screen Divider & P1/P2 Labels (2-Player 1v1 Chase view only) */}
          {cameraMode === 'chase' &&
            hud.mode === '2p-1v1' &&
            hud.phase !== 'READY' &&
            hud.phase !== 'MODE_SELECT' && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-[2px] -translate-x-1/2 bg-white/30 shadow-[0_0_8px_rgba(255,255,255,0.4)]"
              />
              <div
                className="pointer-events-none absolute left-3 top-2.5 z-10 rounded-md border border-[#F05A1A]/50 bg-slate-950/92 px-2 py-0.5 font-mono text-[10px] font-bold text-[#F05A1A]"
              >
                P1 ORANGE
              </div>
              <div
                className="pointer-events-none absolute right-3 top-2.5 z-10 rounded-md border border-sky-400/50 bg-slate-950/92 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-400"
              >
                P2 BLUE
              </div>
            </>
          )}

          {/* Chase POV Rotation Hint */}
          {/* Floating Broadcast Scoreboard & Center Match Clock — mirrors Left/Right when Overhead POV is Flipped 180° */}
          <div
            className={`pointer-events-none absolute z-20 flex items-center justify-between gap-2 ${
              flippedOverhead && cameraMode !== 'chase' ? 'flex-row-reverse' : 'flex-row'
            } ${
              isCompactHud ? 'inset-x-2 top-1.5' : 'inset-x-4 top-3 sm:inset-x-6 sm:top-4'
            }`}
          >
            {/* Left: Home Score */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border font-mono font-extrabold tracking-wider shadow-lg ${
                isCompactHud ? 'px-2.5 py-0.5 text-xs' : 'gap-2 px-3.5 py-1.5 text-sm sm:text-lg'
              } ${
                hud.mode === '3v3-cpu' || hud.mode === '2v2-cpu'
                  ? 'border-sky-400/40 bg-sky-950/92 text-sky-300'
                  : 'border-[#F05A1A]/40 bg-[#26120b]/92 text-[#F05A1A]'
              }`}
            >
              <span
                className={`rounded-full ${isCompactHud ? 'h-2 w-2' : 'h-2.5 w-2.5 sm:h-3 sm:w-3'} ${
                  hud.mode === '3v3-cpu' || hud.mode === '2v2-cpu' ? 'bg-sky-400' : 'bg-[#F05A1A]'
                }`}
              />
              <span>
                {teamNames.home.trim() ||
                  (hud.mode === '3v3-cpu' || hud.mode === '2v2-cpu'
                    ? 'BLUE'
                    : hud.mode === '2p-1v1'
                      ? 'P1'
                      : 'YOU')}
              </span>
              <span className={isCompactHud ? 'text-sm' : 'ml-0.5 text-base sm:text-xl'}>
                {hud.scoreHome}
              </span>
            </div>

            {/* Center: 3:00 Match Clock / Overtime Golden Goal Indicator + Side Viewers Badge */}
            <div className="inline-flex items-center gap-1.5">
              <div
                className={`inline-flex items-center justify-center rounded-xl border font-mono font-extrabold tracking-[0.14em] shadow-xl ${
                  isCompactHud ? 'px-3 py-0.5 text-sm' : 'rounded-2xl px-5 py-1.5 text-lg sm:text-2xl'
                } ${
                  hud.overtime && hud.phase === 'PLAYING'
                    ? 'animate-pulse border-amber-400/80 bg-amber-950/92 text-amber-200'
                    : hud.matchTimeRemaining <= 10 && hud.phase === 'PLAYING'
                      ? 'animate-pulse border-red-500/70 bg-red-950/92 text-red-200'
                      : hud.matchTimeRemaining <= 30 && hud.phase === 'PLAYING'
                        ? 'border-amber-400/70 bg-amber-950/92 text-amber-200'
                        : 'border-slate-600/70 bg-slate-950/92 text-white'
                }`}
              >
                {hud.overtime && hud.phase === 'PLAYING' ? 'OT' : formatMatchClock(hud.matchTimeRemaining)}
              </div>
              {liveViewerCount > 0 && (
                <div
                  className="inline-flex items-center gap-1 rounded-xl border border-sky-400/35 bg-slate-950/90 px-2 py-1 font-mono text-[10px] font-bold text-sky-300 shadow-lg"
                  title="Live Spectators Watching"
                >
                  <Eye className="h-3 w-3 shrink-0" />
                  <span>{liveViewerCount}</span>
                </div>
              )}
            </div>

            {/* Right: Away Score */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border font-mono font-extrabold tracking-wider shadow-lg ${
                isCompactHud ? 'px-2.5 py-0.5 text-xs' : 'gap-2 px-3.5 py-1.5 text-sm sm:text-lg'
              } ${
                hud.mode === '3v3-cpu' || hud.mode === '2v2-cpu'
                  ? 'border-[#F05A1A]/40 bg-[#26120b]/92 text-[#F05A1A]'
                  : 'border-sky-400/40 bg-sky-950/92 text-sky-300'
              }`}
            >
              <span className={isCompactHud ? 'text-sm' : 'mr-0.5 text-base sm:text-xl'}>
                {hud.scoreAway}
              </span>
              <span>
                {teamNames.away.trim() ||
                  (hud.mode === '3v3-cpu' || hud.mode === '2v2-cpu'
                    ? 'ORANGE'
                    : hud.mode === '2p-1v1'
                      ? 'P2'
                      : 'CPU')}
              </span>
              <span
                className={`rounded-full ${isCompactHud ? 'h-2 w-2' : 'h-2.5 w-2.5 sm:h-3 sm:w-3'} ${
                  hud.mode === '3v3-cpu' || hud.mode === '2v2-cpu' ? 'bg-[#F05A1A]' : 'bg-sky-400'
                }`}
              />
            </div>
          </div>

          {/* 2v2 (4-Screen 2x2) & 3v3 (6-Screen 3x2) Chase Split-Screen Grid (multi-player only; Solo Practice follows P1 full-screen) */}
          {!practiceSolo &&
            cameraMode === 'chase' &&
            (hud.mode === '3v3-cpu' || hud.mode === '2v2-cpu') &&
            hud.phase !== 'READY' &&
            hud.phase !== 'MODE_SELECT' && (
              <div
                className={`pointer-events-none absolute inset-0 z-10 grid grid-rows-2 ${
                  hud.mode === '3v3-cpu' ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                {getSlotsForMode(hud.mode).map((rawDesc) => {
                  const desc = getEffectiveSlot(rawDesc);
                  return (
                    <div key={desc.slot} className="relative border border-white/25">
                      <span
                        className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-slate-950/92 px-2 py-0.5 font-mono text-[9px] font-bold text-white"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: resolveRobotHex(desc.body) }}
                        />
                        <span
                          className="h-2 w-2 rounded-full border border-white/60"
                          style={{ backgroundColor: resolveRobotHex(desc.arm) }}
                        />
                        {desc.slot.toUpperCase()}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

          {cameraMode === 'chase' &&
            ((hud.mode !== '3v3-cpu' && hud.mode !== '2v2-cpu') || practiceSolo) &&
            hud.phase !== 'READY' &&
            hud.phase !== 'MODE_SELECT' && (
            <div
              className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/15 bg-slate-950/90 px-3 py-1 font-mono text-[10px] text-slate-200"
            >
              {isMobileDevice
                ? 'Drag to rotate POV · Double-tap to center'
                : 'Drag or Q/E to rotate POV · Dbl-click/R to center'}
            </div>
          )}

          {/* Start / Pre-Match Ready Overlay (hidden when Player Board is minimized for car positioning!) */}
          {hud.phase === 'READY' && !phoneModalOpen && !boardMinimized && (
            <div
              className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 overflow-y-auto bg-[#040812]/72 p-2 text-center sm:p-4"
            >
              {modePicked ? (
                <div
                  className={`pointer-events-auto my-auto flex max-h-full flex-col items-center overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0b1324] shadow-2xl ${
                    isShortLandscape
                      ? 'w-[min(100%,580px)] gap-2 px-4 py-2.5'
                      : 'w-[min(100%,430px)] gap-2 px-4 py-3 sm:gap-2.5 sm:px-5 sm:py-3.5'
                  }`}
                >
                  <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400">
                    {practiceSolo
                      ? hud.mode === '2p-1v1'
                        ? '1v1 PRACTICE · READY'
                        : hud.mode === '2v2-cpu'
                          ? '2v2 SOLO PRACTICE · READY'
                          : hud.mode === '3v3-cpu'
                            ? '3v3 SOLO PRACTICE · READY'
                            : '1vCPU PRACTICE · READY'
                      : hud.mode === '2p-1v1'
                        ? '2 PLAYER (1v1) · READY'
                        : hud.mode === '2v2-cpu'
                          ? '2v2 ARENA · READY'
                          : hud.mode === '3v3-cpu'
                            ? '3v3 ARENA · READY'
                            : '1v1 VS CPU · READY'}
                  </p>

                  {/* On short landscape phones, place CPU Difficulty & Phone Controls side-by-side so everything fits with ZERO scroll! */}
                  <div
                    className={`w-full ${
                      isShortLandscape &&
                      isMobileDevice &&
                      (hud.mode === '1v1-cpu' || hud.mode === '2v2-cpu' || hud.mode === '3v3-cpu')
                        ? 'grid grid-cols-2 items-start gap-3'
                        : 'flex flex-col items-center gap-2.5'
                    }`}
                  >
                  {/* CPU Difficulty Selector (shown whenever playing against CPU opponents: 1vCPU, 2v2 & 3v3) */}
                  {(hud.mode === '1v1-cpu' || hud.mode === '2v2-cpu' || hud.mode === '3v3-cpu') && (
                    <div className="flex w-full flex-col items-center gap-1">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                        CPU Difficulty
                      </span>
                      <div className="grid w-full max-w-[280px] grid-cols-3 gap-1.5">
                        {(
                          [
                            {
                              id: 'easy',
                              label: 'Easy',
                              active: 'border-emerald-400 bg-emerald-500/25 text-emerald-300',
                            },
                            {
                              id: 'medium',
                              label: 'Medium',
                              active: 'border-amber-400 bg-amber-500/25 text-amber-300',
                            },
                            {
                              id: 'hard',
                              label: 'Hard',
                              active: 'border-rose-400 bg-rose-500/25 text-rose-300',
                            },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            title={`Set CPU opponent difficulty to ${opt.label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleChangeCpuDifficulty(opt.id);
                            }}
                            className={`cursor-pointer rounded-lg border px-2 py-1.5 text-center font-mono text-[11px] font-extrabold uppercase tracking-wider transition-colors ${
                              cpuDifficulty === opt.id
                                ? opt.active
                                : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <span className="flex min-h-[16px] w-full items-center justify-center whitespace-nowrap text-center font-mono text-[9.5px] leading-tight text-slate-400">
                        {cpuDifficulty === 'easy'
                          ? 'Beginner · ~70% win · light bursts'
                          : cpuDifficulty === 'hard'
                            ? 'Pro · ~30% win · turbo boost & aim'
                            : 'Balanced · ~50% win · tactical boost'}
                      </span>
                    </div>
                  )}

                  {/* Phone-Only Control Style Picker (NEVER rendered on PC!) */}
                  {isMobileDevice && hud.mode !== '2p-1v1' && (
                    <div className="flex w-full flex-col items-center gap-1">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                        Phone Controls
                      </span>
                      <div className="grid w-full max-w-[320px] grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          title="Use dual-side Erovoutika Throttle and Steer touch pads"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTouchControlStyle('erovoutika');
                            setShowJoystick(true);
                          }}
                          className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 font-mono transition-colors ${
                            touchControlStyle === 'erovoutika'
                              ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-white shadow-sm shadow-[#F05A1A]/25'
                              : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35 hover:text-white'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[10.5px] font-extrabold">
                            <SlidersHorizontal className="h-3.5 w-3.5 text-[#F05A1A]" />
                            Erovoutika Pad
                          </span>
                          <span className="whitespace-nowrap text-[9px] text-slate-400">
                            Throttle · Steer
                          </span>
                        </button>
                        <button
                          type="button"
                          title="Use 360-degree virtual touch joystick"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTouchControlStyle('joystick');
                          }}
                          className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 font-mono transition-colors ${
                            touchControlStyle === 'joystick'
                              ? 'border-sky-400 bg-sky-500/20 text-white shadow-sm shadow-sky-400/25'
                              : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35 hover:text-white'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[10.5px] font-extrabold">
                            <Gamepad2 className="h-3.5 w-3.5 text-sky-400" />
                            Joystick
                          </span>
                          <span className="whitespace-nowrap text-[9px] text-slate-400">
                            360° Stick · Boost
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                  </div>

                  {/* Win Condition Selector: Custom Target Score Input or 3:00 Deathmatch */}
                  <div className="flex w-full flex-col items-center gap-1.5">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      Win Condition
                    </span>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          const n = Math.max(1, Math.min(99, parseInt(customScoreInput, 10) || 5));
                          setCustomScoreInput(String(n));
                          handleChangeTargetScore(n);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            const n = Math.max(1, Math.min(99, parseInt(customScoreInput, 10) || 5));
                            setCustomScoreInput(String(n));
                            handleChangeTargetScore(n);
                          }
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-[11px] font-bold transition-colors ${
                          targetScoreState !== null
                            ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                            : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35 hover:text-white'
                        }`}
                      >
                        <span>First to</span>
                        <input
                          type="number"
                          min={1}
                          max={99}
                          value={customScoreInput}
                          onFocus={() => {
                            const n = Math.max(1, Math.min(99, parseInt(customScoreInput, 10) || 5));
                            if (targetScoreState === null) {
                              setCustomScoreInput(String(n));
                              handleChangeTargetScore(n);
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            const n = Math.max(1, Math.min(99, parseInt(customScoreInput, 10) || 5));
                            if (targetScoreState === null) {
                              setCustomScoreInput(String(n));
                              handleChangeTargetScore(n);
                            }
                          }}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
                            setCustomScoreInput(raw);
                            const n = parseInt(raw, 10);
                            if (!Number.isNaN(n) && n >= 1) {
                              handleChangeTargetScore(Math.min(99, n));
                            }
                          }}
                          className={`w-12 rounded border bg-slate-950 px-1 py-0.5 text-center font-mono text-xs font-extrabold text-white outline-none ${
                            targetScoreState !== null
                              ? 'border-amber-400/70'
                              : 'border-white/25'
                          }`}
                        />
                      </div>
                      <button
                        type="button"
                        title={`Play a ${deathmatchMinutesWord} timed deathmatch (most goals wins)`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleChangeTargetScore(null);
                        }}
                        className={`cursor-pointer rounded-lg border px-3 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                          targetScoreState === null
                            ? 'border-[#F05A1A] bg-[#F05A1A]/25 text-[#F05A1A]'
                            : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35 hover:text-white'
                        }`}
                      >
                        Deathmatch ({deathmatchTimeLabel})
                      </button>
                    </div>
                  </div>

                  {/* Compact Robot Color Picker + Inline ColorWheelPicker (Live 3D Arena Preview) */}
                  {(() => {
                    const availableSlots = getSlotsForMode(hud.mode);
                    const canSwitchP2 = hud.mode === '2p-1v1' && availableSlots.length >= 2;
                    const targetSlotKey: 'p1' | 'p2' = canSwitchP2 ? readyColorSlot : 'p1';
                    const rawSlot =
                      availableSlots.find((s) => s.slot === targetSlotKey) ?? availableSlots[0];
                    if (!rawSlot) return null;
                    const slotDesc = getEffectiveSlot(rawSlot);
                    const bodyHex = resolveRobotHex(slotDesc.body);
                    const armHex = resolveRobotHex(slotDesc.arm);
                    const activeHex = readyColorPart === 'arm' ? armHex : bodyHex;
                    return (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full rounded-xl border border-white/[0.10] bg-[#060c18] px-3 py-2 text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <Palette className="h-3.5 w-3.5 shrink-0 text-[#F05A1A]" aria-hidden="true" />
                            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
                              Robot Color
                            </span>
                            <span
                              title={`Body ${bodyHex} · Arm ${armHex}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-[#0b1324] px-1.5 py-0.5"
                            >
                              <span
                                className="h-2.5 w-2.5 rounded-full border border-white/70"
                                style={{ backgroundColor: bodyHex }}
                              />
                              <span
                                className="h-2.5 w-2.5 rounded-full border border-white/70"
                                style={{ backgroundColor: armHex }}
                              />
                            </span>
                            {canSwitchP2 && (
                              <div className="inline-flex rounded-md border border-white/10 bg-[#0b1324] p-0.5 font-mono text-[9.5px] font-bold">
                                {(['p1', 'p2'] as const).map((slotKey) => (
                                  <button
                                    key={slotKey}
                                    type="button"
                                    onClick={() => setReadyColorSlot(slotKey)}
                                    className={`cursor-pointer rounded px-1.5 py-0.5 uppercase transition-colors ${
                                      targetSlotKey === slotKey
                                        ? 'bg-white/15 text-white'
                                        : 'text-slate-400 hover:text-white'
                                    }`}
                                  >
                                    {slotKey}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="inline-flex shrink-0 rounded-lg border border-white/10 bg-[#0b1324] p-0.5 font-mono text-[10px] font-bold">
                            <button
                              type="button"
                              aria-pressed={readyColorPart === 'body'}
                              onClick={() => setReadyColorPart('body')}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 uppercase transition-colors ${
                                readyColorPart === 'body'
                                  ? 'bg-[#F05A1A] text-white'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              <span
                                className="h-2 w-2 rounded-full border border-white/70"
                                style={{ backgroundColor: bodyHex }}
                              />
                              Body
                            </button>
                            <button
                              type="button"
                              aria-pressed={readyColorPart === 'arm'}
                              onClick={() => setReadyColorPart('arm')}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 uppercase transition-colors ${
                                readyColorPart === 'arm'
                                  ? 'bg-[#F05A1A] text-white'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              <span
                                className="h-2 w-2 rounded-full border border-white/70"
                                style={{ backgroundColor: armHex }}
                              />
                              Arm
                            </button>
                          </div>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {PRACTICE_COLOR_PRESETS.map((hex) => {
                              const selected = activeHex.toUpperCase() === hex.toUpperCase();
                              return (
                                <button
                                  key={hex}
                                  type="button"
                                  aria-label={`Set ${targetSlotKey.toUpperCase()} ${readyColorPart} color to ${hex}`}
                                  onClick={() => handleCustomizeColor(slotDesc, readyColorPart, hex)}
                                  style={{ backgroundColor: hex }}
                                  className={`h-6 w-6 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 active:scale-95 sm:h-7 sm:w-7 ${
                                    selected
                                      ? 'scale-105 border-white ring-2 ring-white/40'
                                      : 'border-white/25'
                                  }`}
                                />
                              );
                            })}
                          </div>

                          <button
                            type="button"
                            aria-expanded={readyColorWheelOpen}
                            onClick={() => setReadyColorWheelOpen((v) => !v)}
                            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-bold transition-colors ${
                              readyColorWheelOpen
                                ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-[#fdba74]'
                                : 'border-white/15 bg-white/[0.05] text-slate-200 hover:border-[#F05A1A]/60 hover:text-white'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="h-3 w-3 shrink-0 rounded-full border border-white/60"
                              style={{
                                background:
                                  'conic-gradient(#EF4444, #F59E0B, #10B981, #0EA5E9, #F05A1A, #EF4444)',
                              }}
                            />
                            <span>{readyColorWheelOpen ? 'Hide Wheel' : 'Color Wheel'}</span>
                          </button>
                        </div>

                        {readyColorWheelOpen && (
                          <div className="mt-2 flex justify-center rounded-xl border border-white/10 bg-[#040914] px-3 py-2">
                            <ColorWheelPicker
                              value={activeHex}
                              onChange={(hex) => handleCustomizeColor(slotDesc, readyColorPart, hex)}
                              size={isShortLandscape ? 96 : 112}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    {phoneHostStatus &&
                      Object.values(phoneHostStatus.connectedSlots).some(Boolean) && (
                        <div className="flex w-full flex-col items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                            Position Your Cars · Auto-Starts When All Players Tap READY (
                            {
                              getSlotsForMode(hud.mode).filter(
                                (d) => phoneHostStatus.readySlots[d.slot],
                              ).length
                            }
                            /
                            {
                              getSlotsForMode(hud.mode).filter(
                                (d) => phoneHostStatus.connectedSlots[d.slot],
                              ).length
                            }{' '}
                            Ready)
                          </span>
                        </div>
                      )}
                    <button
                      type="button"
                      title="Start match kickoff countdown"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRequestStartGame();
                      }}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-full bg-emerald-500 font-display font-extrabold text-slate-950 shadow-xl transition-transform hover:scale-105 active:scale-95 ${
                        isShortLandscape ? 'px-5 py-2 text-xs' : 'px-6 py-2.5 text-sm sm:text-base'
                      }`}
                    >
                      <Play className="h-4 w-4 fill-current" />
                      {targetScoreState !== null
                        ? `Start Game (First to ${targetScoreState})`
                        : `Start Deathmatch (${deathmatchTimeLabel})`}
                    </button>
                    {!isMobileDevice && (
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          title="Open QR code hub to pair phones as wireless controllers"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenPhoneHub();
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 font-mono text-xs font-bold shadow-lg transition-colors ${
                            phoneHostStatus &&
                            Object.values(phoneHostStatus.connectedSlots).some(Boolean)
                              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                              : 'border-[#F05A1A]/60 bg-[#F05A1A]/15 text-[#F05A1A] hover:bg-[#F05A1A]/25'
                          }`}
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          {phoneHostStatus &&
                          Object.values(phoneHostStatus.connectedSlots).some(Boolean)
                            ? `Phone Connected (${Object.values(phoneHostStatus.connectedSlots).filter(Boolean).length})`
                            : 'Connect Phone (QR)'}
                        </button>
                        <button
                          type="button"
                          title="Configure PC keyboard steering style, motor speed, and sound"
                          onClick={(e) => {
                            e.stopPropagation();
                            setKbControlsOpen(true);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-sky-400/50 bg-sky-500/15 px-4 py-2 font-mono text-xs font-bold text-sky-300 shadow-lg hover:bg-sky-500/25"
                        >
                          <Keyboard className="h-3.5 w-3.5" />
                          PC Controls &amp; Settings
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {isMobileDevice && (
                      <button
                        type="button"
                        title="Configure touch control style, boost mode, motor speed, and sound"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenPhoneSettings();
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] font-bold text-sky-300 underline-offset-4 hover:text-white hover:underline"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        Phone Settings
                      </button>
                    )}
                    <button
                      type="button"
                      title="Switch between 1vCPU, 1v1, 2v2, and 3v3 game modes"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenModeSelect();
                      }}
                      className="cursor-pointer font-mono text-[11px] text-slate-400 underline-offset-4 hover:text-white hover:underline"
                    >
                      Change Mode
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    title="Choose a game mode and start playing"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenModeSelect();
                    }}
                    className="pointer-events-auto inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-[#F05A1A] px-6 py-3 font-display text-sm font-semibold text-white shadow-xl shadow-[#F05A1A]/30 transition-transform hover:scale-105 active:scale-95 sm:text-base"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Start Match
                  </button>
                  <p className="rounded-full bg-slate-950/75 px-3.5 py-1 font-mono text-[11px] text-slate-200">
                    {isMobileDevice
                      ? '1vCPU · 1v1 Touch · 3v3 Solo Practice'
                      : '1v1 vs CPU · 2 Player (1v1) · 3v3 Arena (PC)'}
                  </p>
                </>
              )}
            </div>
          )}

          {/* Minimized Player Board Bar — Unobstructed Pitch for Pre-Match Car Positioning! */}
          {hud.phase === 'READY' && !phoneModalOpen && boardMinimized && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center px-3">
              <div
                className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-emerald-400/45 bg-[#0b1324]/95 px-3.5 py-2 text-white shadow-2xl"
              >
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  Position Your Cars ·{' '}
                  {
                    getSlotsForMode(hud.mode).filter(
                      (d) => phoneHostStatus?.readySlots[d.slot],
                    ).length
                  }
                  /
                  {
                    getSlotsForMode(hud.mode).filter(
                      (d) => phoneHostStatus?.connectedSlots[d.slot],
                    ).length
                  }{' '}
                  Ready (Auto-Starts When All Ready)
                </span>
                <button
                  type="button"
                  title="Reopen Player Board and Phone QR pairing hub"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenPhoneHub();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 font-mono text-[11px] font-bold text-sky-200 hover:bg-sky-500/30"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Player Board / QR
                </button>
                <button
                  type="button"
                  title="Start match kickoff immediately"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleStartGameFromHub();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 font-mono text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Start Now
                </button>
              </div>
            </div>
          )}

          {/* Mode Selection Modal (unified dark card family, zero backdrop-blur over WebGL) */}
          {hud.phase === 'MODE_SELECT' && (
            <div className="pointer-events-auto absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-[#040812]/86 p-3 sm:items-center sm:p-5">
              <div
                className={`relative my-auto w-full overflow-hidden ${practiceSolo && !isMobileDevice ? 'max-w-3xl' : 'max-w-2xl'} rounded-2xl border border-white/[0.12] bg-[#0b1324] p-4 text-center text-white shadow-[0_28px_64px_-20px_rgba(0,0,0,0.92)] sm:p-6`}
              >
                <span
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F05A1A]"
                  aria-hidden="true"
                />
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#F05A1A]">
                  {practiceSolo ? 'Solo Practice Match' : 'Select Game Mode'}
                </p>
                <h3 className="mt-1 font-display text-xl font-bold tracking-[-0.02em] text-white sm:text-2xl">
                  {practiceSolo ? 'Choose Your Practice Mode' : 'Choose Your Arena Match'}
                </h3>

                <div
                  className={`mt-5 grid gap-2.5 sm:gap-3 ${
                    effectiveW >= 768
                      ? practiceSolo && !isMobileDevice
                        ? 'grid-cols-5'
                        : 'grid-cols-4'
                      : effectiveW >= 520
                        ? 'grid-cols-2'
                        : 'grid-cols-1'
                  }`}
                >
                  {/* 1vCPU (Solo vs 1 CPU) */}
                  <button
                    type="button"
                    title="Play solo against 1 CPU SoccerBot"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectMode('1v1-cpu');
                    }}
                    className="group flex cursor-pointer flex-col items-center rounded-xl border border-white/[0.10] bg-[#070e1c] px-3 py-4 text-center transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F05A1A]/75 hover:bg-[#111c33] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.10] bg-white/[0.04] text-[#F05A1A] transition-colors group-hover:border-[#F05A1A]/50 group-hover:bg-[#F05A1A]/14">
                      <Bot className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="mt-3 font-display text-sm font-bold text-white">
                      {practiceSolo ? '1vCPU' : '1v1 vs CPU'}
                    </span>
                    <span className="mt-1 text-[11px] leading-snug text-slate-400">
                      Solo vs 1 CPU
                    </span>
                  </button>

                  {/* 1v1 (Local 2 Player) */}
                  <button
                    type="button"
                    title="Play a local 2-player 1v1 match"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectMode('2p-1v1');
                    }}
                    className="group flex cursor-pointer flex-col items-center rounded-xl border border-white/[0.10] bg-[#070e1c] px-3 py-4 text-center transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F05A1A]/75 hover:bg-[#111c33] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.10] bg-white/[0.04] text-[#F05A1A] transition-colors group-hover:border-[#F05A1A]/50 group-hover:bg-[#F05A1A]/14">
                      <Users className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="mt-3 font-display text-sm font-bold text-white">
                      {practiceSolo ? '1v1 Local' : '2 Player (1v1)'}
                    </span>
                    <span className="mt-1 text-[11px] leading-snug text-slate-400">
                      {isMobileDevice ? 'Dual Touch' : 'WASD vs Arrows'}
                    </span>
                  </button>

                  {/* 2v2 */}
                  <button
                    type="button"
                    title="Play a 2v2 team arena match"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectMode('2v2-cpu');
                    }}
                    className="group flex cursor-pointer flex-col items-center rounded-xl border border-white/[0.10] bg-[#070e1c] px-3 py-4 text-center transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F05A1A]/75 hover:bg-[#111c33] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.10] bg-white/[0.04] text-[#F05A1A] transition-colors group-hover:border-[#F05A1A]/50 group-hover:bg-[#F05A1A]/14">
                      <Swords className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="mt-3 font-display text-sm font-bold text-white">
                      {practiceSolo ? '2v2 Solo' : '2v2 Arena'}
                    </span>
                    <span className="mt-1 text-[11px] leading-snug text-slate-400">
                      You + 1 AI vs 2 AI
                    </span>
                  </button>

                  {/* 3v3 */}
                  <button
                    type="button"
                    title="Play a 3v3 team arena match"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectMode('3v3-cpu');
                    }}
                    className="group flex cursor-pointer flex-col items-center rounded-xl border border-white/[0.10] bg-[#070e1c] px-3 py-4 text-center transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F05A1A]/75 hover:bg-[#111c33] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.10] bg-white/[0.04] text-[#F05A1A] transition-colors group-hover:border-[#F05A1A]/50 group-hover:bg-[#F05A1A]/14">
                      <Swords className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="mt-3 font-display text-sm font-bold text-white">
                      {practiceSolo ? '3v3 Solo' : '3v3 Arena'}
                    </span>
                    <span className="mt-1 text-[11px] leading-snug text-slate-400">
                      You + 2 AI vs 3 AI
                    </span>
                  </button>

                  {/* 5v5 (PC & Practice Exclusive) */}
                  {practiceSolo && !isMobileDevice && (
                    <button
                      type="button"
                      title="Play a PC-only 5v5 team practice match on an expanded arena"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectMode('5v5-cpu');
                      }}
                      className="group flex cursor-pointer flex-col items-center rounded-xl border border-white/[0.10] bg-[#070e1c] px-3 py-4 text-center transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F05A1A]/75 hover:bg-[#111c33] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.10] bg-white/[0.04] text-[#F05A1A] transition-colors group-hover:border-[#F05A1A]/50 group-hover:bg-[#F05A1A]/14">
                        <Swords className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="mt-3 font-display text-sm font-bold text-white">5v5 Solo</span>
                      <span className="mt-1 text-[11px] leading-snug text-slate-400">
                        You + 4 AI vs 5 AI
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Paused Overlay — Continue or Start Over */}
          {hud.phase === 'PAUSED' && !gameMenuOpen && (
            <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#040812]/80 p-4">
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/[0.12] bg-[#0b1324] px-7 py-6 text-center text-white shadow-2xl">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-amber-400">
                  Match Paused
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    title="Resume paused match"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTogglePlay();
                    }}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#F05A1A] px-6 py-2.5 font-display text-sm font-semibold text-white shadow-lg shadow-[#F05A1A]/30 transition-transform hover:scale-105 active:scale-95"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Continue
                  </button>
                  <button
                    type="button"
                    title="Reset score and restart current match"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartOver();
                    }}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 font-display text-sm font-semibold text-white transition-colors hover:bg-white/20 active:scale-95"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Start Over
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Tekken broadcast overlay handles kickoff directly into FIGHT (no 3-2-1 box) */}

          {/* Final 10 -> 1 Big Countdown Overlay (regulation time <= 10s) */}
          {autoPerfToast && (
            <div className="pointer-events-none absolute inset-x-0 bottom-14 z-30 flex justify-center px-3">
              <span className="rounded-full border border-sky-400/60 bg-slate-950/95 px-4 py-1 font-mono text-[11px] font-bold text-sky-200 shadow-xl">
                Auto-Performance Mode enabled for smoother FPS
              </span>
            </div>
          )}
          {!hud.countdownLabel &&
            hud.phase === 'PLAYING' &&
            !hud.overtime &&
            hud.matchTimeRemaining > 0 &&
            hud.matchTimeRemaining <= 10 && (
              <FinalTenCountdown seconds={hud.matchTimeRemaining} />
            )}

          {/* Overtime Golden Goal Banner */}
          {hud.overtime &&
            hud.phase === 'PLAYING' &&
            !hud.goalBannerActive &&
            hud.deadlockCount === null &&
            hud.idleCountdown === null && (
              <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4 sm:top-20">
                <div className="animate-pulse rounded-full border border-amber-400/80 bg-[#1a1204]/95 px-4 py-1.5 font-mono text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-200 shadow-xl sm:text-xs">
                  OVERTIME · GOLDEN GOAL — NEXT GOAL WINS!
                </div>
              </div>
            )}

          {/* Non-blocking Goal Flash Banner (game continues immediately, ball pops on center line) */}
          {hud.goalBannerActive && hud.lastScorer && hud.phase === 'PLAYING' && (
            <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4 sm:top-20">
              <div
                className={`rounded-2xl border px-6 py-3 text-center font-display text-lg font-bold tracking-wide text-white shadow-2xl sm:text-2xl ${
                  isTeamPracticeMode(hud.mode)
                    ? hud.lastScorer === 'home'
                      ? 'border-sky-400/70 bg-sky-600/95'
                      : 'border-[#F05A1A]/70 bg-[#F05A1A]/95'
                    : hud.lastScorer === 'home'
                      ? 'border-[#F05A1A]/70 bg-[#F05A1A]/95'
                      : 'border-sky-400/70 bg-sky-600/95'
                }`}
              >
                GOAL! ·{' '}
                {hud.lastScorer === 'home'
                  ? `${teamNames.home.trim() || (isTeamPracticeMode(hud.mode) ? 'BLUE TEAM' : hud.mode === '2p-1v1' ? 'P1 ORANGE' : 'YOU')} SCORES!`
                  : `${teamNames.away.trim() || (isTeamPracticeMode(hud.mode) ? 'ORANGE TEAM' : hud.mode === '2p-1v1' ? 'P2 BLUE' : 'CPU')} SCORES!`}
              </div>
            </div>
          )}

          {/* Full-Time 3:00 Winner Announcement Overlay (waits for 2.5s YOU WIN/LOSE + 5.0s Highlight Replay) */}
          {hud.phase === 'GAME_OVER' && showGameOverModal && (
            <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#040812]/86 p-4">
              <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-[#F05A1A]/50 bg-slate-950/95 px-6 py-6 text-center text-white shadow-2xl">
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-amber-400">
                  {hud.overtime
                    ? 'OVERTIME GOLDEN GOAL · MATCH COMPLETE'
                    : targetScoreState !== null &&
                        (hud.scoreHome >= targetScoreState || hud.scoreAway >= targetScoreState)
                      ? `FIRST TO ${targetScoreState} · MATCH COMPLETE`
                      : `FULL TIME · ${deathmatchTimeLabel} COMPLETE`}
                </p>
                <h3 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                  {hud.scoreHome === hud.scoreAway
                    ? "IT'S A DRAW!"
                    : hud.scoreHome > hud.scoreAway
                      ? `${teamNames.home.trim() || (isTeamPracticeMode(hud.mode) ? 'BLUE TEAM' : hud.mode === '2p-1v1' ? 'PLAYER 1 ORANGE' : 'YOU')} WINS!`
                      : `${teamNames.away.trim() || (isTeamPracticeMode(hud.mode) ? 'ORANGE TEAM' : hud.mode === '2p-1v1' ? 'PLAYER 2 BLUE' : 'CPU')} WINS!`}
                </h3>
                <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 font-mono text-lg font-extrabold">
                  <span className={isTeamPracticeMode(hud.mode) ? 'text-sky-400' : 'text-[#F05A1A]'}>
                    {teamNames.home.trim() ||
                      (isTeamPracticeMode(hud.mode)
                        ? 'BLUE'
                        : hud.mode === '2p-1v1'
                          ? 'P1'
                          : 'YOU')}{' '}
                    {hud.scoreHome}
                  </span>
                  <span className="opacity-40">:</span>
                  <span className={isTeamPracticeMode(hud.mode) ? 'text-[#F05A1A]' : 'text-sky-400'}>
                    {hud.scoreAway}{' '}
                    {teamNames.away.trim() ||
                      (isTeamPracticeMode(hud.mode)
                        ? 'ORANGE'
                        : hud.mode === '2p-1v1'
                          ? 'P2'
                          : 'CPU')}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {targetScoreState !== null
                    ? `Want to play another First-to-${targetScoreState} match or return to the main menu?`
                    : `Want to play another ${deathmatchTimeLabel} Deathmatch or return to the main menu?`}
                </p>
                {restartVoteUi && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-2 font-mono text-xs font-extrabold text-amber-200">
                    <span>
                      PHONE REMATCH VOTE · {restartVoteUi.agreed}/{restartVoteUi.total} AGREED
                    </span>
                    <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] text-slate-950">
                      {restartVoteUi.secondsLeft}s
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    title="Play a rematch in the same mode"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartOver();
                    }}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#F05A1A] px-5 py-2.5 font-display text-sm font-bold text-white shadow-lg transition-transform hover:scale-[1.03] active:scale-[0.98]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Rematch
                  </button>
                  <button
                    type="button"
                    title="Return to mode selection"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenModeSelect();
                    }}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-2.5 font-display text-sm font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    Main Menu
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 1 - 2 - 3 Stuck-Ball Countdown (Between Cars or Corner -> Pops to Center Line) */}
          {hud.deadlockCount !== null && hud.phase === 'PLAYING' && (
            <div
              className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center px-4 ${
                isCompactHud ? 'top-10' : 'top-16'
              }`}
            >
              <div className="flex items-center gap-2 rounded-full border border-[#F05A1A]/70 bg-[#0b1324]/95 px-3.5 py-1 font-mono text-[11px] font-bold tracking-wider text-white shadow-xl sm:text-xs">
                <span className="text-amber-300">BALL LOCKED</span>
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#F05A1A] font-display text-xs font-extrabold text-white sm:h-6 sm:w-6 sm:text-sm">
                  {hud.deadlockCount}
                </span>
              </div>
            </div>
          )}

          {/* ONE BIG QR + Editable Team Names + Live Connected Players Lobby Modal */}
          {phoneModalOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="fixed inset-0 z-[80] flex items-center justify-center bg-[#020612]/88 p-3"
            >
              <div className="relative max-h-[94%] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-4 text-slate-100 shadow-2xl sm:p-5">
                <div className="absolute right-3 top-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleMinimizePhoneHub}
                    title="Minimize Player Board so players can position their cars on the pitch"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-400/45 bg-sky-500/15 px-2.5 py-1.5 font-mono text-[11px] font-bold text-sky-300 hover:bg-sky-500/25"
                  >
                    <Minimize2 className="h-3.5 w-3.5" />
                    Minimize
                  </button>
                  <button
                    type="button"
                    title="Close Phone Controller Hub"
                    onClick={() => {
                      setActiveColorWheel(null);
                      setPhoneModalOpen(false);
                    }}
                    aria-label="Close Connect Controller Hub"
                    className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pr-32">
                  <Smartphone className="h-5 w-5 text-[#F05A1A]" />
                  <h3 className="font-display text-base font-bold sm:text-lg">
                    Scan QR to Connect Phone (
                    {practiceSolo
                      ? hud.mode === '5v5-cpu'
                        ? '5v5 Solo Practice'
                        : hud.mode === '3v3-cpu'
                          ? '3v3 Solo Practice'
                          : hud.mode === '2v2-cpu'
                            ? '2v2 Solo Practice'
                            : hud.mode === '2p-1v1'
                              ? '1v1 Practice'
                              : '1vCPU Practice'
                      : hud.mode === '5v5-cpu'
                        ? '5v5 Arena'
                        : hud.mode === '3v3-cpu'
                          ? '3v3 Arena'
                          : hud.mode === '2v2-cpu'
                            ? '2v2 Arena'
                            : hud.mode === '2p-1v1'
                              ? '2P 1v1'
                              : '1v1 CPU'}
                    )
                  </h3>
                  {phoneHostStatus && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                        phoneHostStatus.hostReady
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      ROOM {phoneHostStatus.roomCode} ·{' '}
                      {phoneHostStatus.hostReady ? 'READY' : 'CONNECTING…'}
                    </span>
                  )}
                </div>

                <p className="mt-1 text-xs text-slate-400">
                  Everyone scans this <strong className="text-white">one QR code</strong>, then picks their player slot, name, and robot colors on their phone (<span className="text-amber-300">1 device per slot</span>).
                </p>

                {phoneHostStatus?.error && (
                  <p className="mt-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 font-mono text-[11px] text-red-300">
                    {phoneHostStatus.error}
                  </p>
                )}

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
                  {/* LEFT COLUMN: ONE BIG QR CODE + EDITABLE TEAM NAMES */}
                  <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/80 p-4 md:col-span-5">
                    {roomQrDataUrl ? (
                      <img
                        src={roomQrDataUrl}
                        alt="Scan to join Erovoutika Soccer Arena"
                        className="h-48 w-48 rounded-2xl bg-white p-2.5 shadow-xl"
                      />
                    ) : (
                      <div className="h-48 w-48 animate-pulse rounded-2xl bg-slate-800" />
                    )}

                    <button
                      type="button"
                      title="Copy wireless Phone Controller join URL to clipboard"
                      onClick={handleCopyJoinUrl}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 py-2 font-mono text-xs font-semibold text-sky-300 hover:bg-sky-500/25"
                    >
                      {copiedJoinLink ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedJoinLink ? 'Copied Join Link!' : 'Copy Join Link'}
                    </button>

                    {/* Editable Team Names */}
                    <div className="grid w-full grid-cols-2 gap-2 border-t border-slate-800 pt-3">
                      <div className="flex flex-col gap-1">
                        <label className="font-mono text-[9px] font-bold uppercase text-sky-400">
                          Left Team Name
                        </label>
                        <input
                          type="text"
                          value={teamNames.home}
                          onChange={(e) => handleUpdateTeamName('home', e.target.value)}
                          placeholder="BLUE"
                          maxLength={14}
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs font-bold uppercase text-white outline-none focus:border-sky-400"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-mono text-[9px] font-bold uppercase text-[#F05A1A]">
                          Right Team Name
                        </label>
                        <input
                          type="text"
                          value={teamNames.away}
                          onChange={(e) => handleUpdateTeamName('away', e.target.value)}
                          placeholder="ORANGE"
                          maxLength={14}
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs font-bold uppercase text-white outline-none focus:border-[#F05A1A]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* RIGHT COLUMN: LIVE ROSTER OF PLAYERS (UPDATES IN REAL TIME AS PHONES JOIN & EDIT) */}
                  <div className="flex flex-col gap-2 md:col-span-7">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <span>Live Player Roster</span>
                      <span className="text-emerald-300">
                        {
                          getSlotsForMode(hud.mode).filter(
                            (d) => phoneHostStatus?.connectedSlots[d.slot],
                          ).length
                        }{' '}
                        / {getSlotsForMode(hud.mode).length} Connected
                      </span>
                    </div>

                    <div className="grid max-h-[46dvh] items-start gap-2 overflow-y-auto pr-1">
                      {(() => {
                        const modeSlots = getSlotsForMode(hud.mode);
                        const homeSlots = modeSlots.filter((d) => isHomeSlotForMode(d.slot, hud.mode));
                        const awaySlots = modeSlots.filter((d) => !isHomeSlotForMode(d.slot, hud.mode));

                        const renderRosterSlotCard = (rawDesc: SlotDescriptor) => {
                          const desc = getEffectiveSlot(rawDesc);
                          const isConnected = Boolean(phoneHostStatus?.connectedSlots[desc.slot]);
                          const isHome = isHomeSlotForMode(desc.slot, hud.mode);
                          const liveTeam = isHome
                            ? teamNames.home.trim() || desc.teamLabel
                            : teamNames.away.trim() || desc.teamLabel;

                          return (
                            <div
                              key={desc.slot}
                              className={`flex flex-col gap-2 rounded-xl border p-2.5 ${
                                isConnected
                                  ? 'border-emerald-500/50 bg-emerald-500/10'
                                  : 'border-slate-700/80 bg-slate-950/70'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                                    {desc.slot.toUpperCase()}
                                  </span>
                                  <span className="truncate font-display text-sm font-bold text-white">
                                    {desc.playerName ? desc.playerName : desc.label}
                                  </span>
                                  <span className="truncate font-mono text-[10px] uppercase text-slate-400">
                                    · {liveTeam}
                                  </span>
                                </div>

                                <div className="flex shrink-0 items-center gap-1.5">
                                  {/* Quick Body / Arm Color Dots (clickable on host too) */}
                                  <button
                                    type="button"
                                    title="Edit Body Color"
                                    onClick={() =>
                                      setActiveColorWheel((cur) =>
                                        cur && cur.slot === desc.slot && cur.part === 'body'
                                          ? null
                                          : { slot: desc.slot, part: 'body' },
                                      )
                                    }
                                    className="h-4 w-4 cursor-pointer rounded-full border border-white/70"
                                    style={{ backgroundColor: resolveRobotHex(desc.body) }}
                                  />
                                  <button
                                    type="button"
                                    title="Edit Arm Color"
                                    onClick={() =>
                                      setActiveColorWheel((cur) =>
                                        cur && cur.slot === desc.slot && cur.part === 'arm'
                                          ? null
                                          : { slot: desc.slot, part: 'arm' },
                                      )
                                    }
                                    className="h-4 w-4 cursor-pointer rounded-full border-2 border-dashed border-white/70"
                                    style={{ backgroundColor: resolveRobotHex(desc.arm) }}
                                  />

                                  {isConnected ? (
                                    <>
                                      {phoneHostStatus?.readySlots[desc.slot] ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 font-mono text-[10px] font-extrabold text-slate-950">
                                          <Check className="h-2.5 w-2.5" />
                                          READY
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                                          <Lock className="h-2.5 w-2.5" />
                                          POSITIONING
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        title={`Disconnect ${desc.playerName || desc.label} from this slot`}
                                        onClick={() => phoneHostRef.current?.disconnectSlot(desc.slot)}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-400/40 bg-red-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-red-300 hover:bg-red-500/25"
                                      >
                                        <Unplug className="h-3 w-3" />
                                        Kick
                                      </button>
                                    </>
                                  ) : (
                                    <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                                      CPU / Open
                                    </span>
                                  )}
                                </div>
                              </div>

                              {activeColorWheel?.slot === desc.slot && (
                                <div className="flex flex-col items-center rounded-xl border border-slate-700 bg-slate-900/95 p-3">
                                  <div className="mb-2 flex w-full items-center justify-between font-mono text-[10px] font-bold uppercase text-slate-200">
                                    <span>
                                      Pick {desc.playerName || desc.label}{' '}
                                      {activeColorWheel.part === 'body' ? 'Body' : 'Arm'} Color
                                    </span>
                                    <button
                                      type="button"
                                      title="Close color picker"
                                      onClick={() => setActiveColorWheel(null)}
                                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-slate-700"
                                    >
                                      Done
                                    </button>
                                  </div>
                                  <ColorWheelPicker
                                    value={resolveRobotHex(
                                      activeColorWheel.part === 'body' ? desc.body : desc.arm,
                                    )}
                                    onChange={(hex) =>
                                      handleCustomizeColor(desc, activeColorWheel.part, hex)
                                    }
                                  />
                                </div>
                              )}
                            </div>
                          );
                        };

                        return (
                          <>
                            {homeSlots.map(renderRosterSlotCard)}
                            {awaySlots.length > 0 && (
                              <div className="my-0.5 flex items-center gap-2.5 px-1">
                                <div className="h-px flex-1 bg-gradient-to-r from-sky-500/40 to-slate-700" />
                                <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-0.5 font-display text-[11px] font-black tracking-[0.2em] text-amber-300">
                                  VS
                                </span>
                                <div className="h-px flex-1 bg-gradient-to-l from-[#F05A1A]/40 to-slate-700" />
                              </div>
                            )}
                            {awaySlots.map(renderRosterSlotCard)}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[10px] font-bold ${
                        targetScoreState !== null
                          ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      }`}
                    >
                      <button
                        type="button"
                        title="Set win condition to first team to reach target score"
                        onClick={() => {
                          const n = Math.max(1, Math.min(99, parseInt(customScoreInput, 10) || 5));
                          setCustomScoreInput(String(n));
                          handleChangeTargetScore(n);
                        }}
                        className="cursor-pointer"
                      >
                        First to
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={customScoreInput}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
                          setCustomScoreInput(raw);
                          const n = parseInt(raw, 10);
                          if (!Number.isNaN(n) && n >= 1) {
                            handleChangeTargetScore(Math.min(99, n));
                          }
                        }}
                        className="w-11 rounded border border-amber-400/50 bg-slate-900 px-1 py-0.5 text-center font-mono text-xs font-extrabold text-white outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      title={`Play a ${deathmatchMinutesWord} timed deathmatch`}
                      onClick={() => handleChangeTargetScore(null)}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-bold transition-colors ${
                        targetScoreState === null
                          ? 'border-[#F05A1A] bg-[#F05A1A]/25 text-[#F05A1A]'
                          : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                      }`}
                    >
                      Deathmatch ({deathmatchTimeLabel})
                    </button>
                  </div>
                  <button
                    type="button"
                    title="Start match kickoff countdown"
                    onClick={handleStartGameFromHub}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 font-display text-sm font-extrabold text-slate-950 shadow-lg hover:bg-emerald-400"
                  >
                    <Play className="h-4 w-4" />
                    {targetScoreState !== null
                      ? `Start Game (First to ${targetScoreState})`
                      : `Start Deathmatch (${deathmatchTimeLabel})`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Pre-Start Prompt Modal (Desktop, when no phone controller is connected yet) */}
          {!isMobileDevice && startPromptOpen && (() => {
            const isSoloCpu = hud.mode === '1v1-cpu';
            const modeTag =
              hud.mode === '5v5-cpu'
                ? '5v5 Match'
                : hud.mode === '3v3-cpu'
                  ? '3v3 Match'
                  : hud.mode === '2v2-cpu'
                    ? '2v2 Match'
                    : hud.mode === '2p-1v1'
                      ? '1v1 · 2 Players'
                      : 'Player vs CPU';
            return (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="practice-start-prompt-title"
                onClick={(e) => {
                  e.stopPropagation();
                  setStartPromptOpen(false);
                }}
                className="pointer-events-auto fixed inset-0 z-[85] flex items-center justify-center bg-[#020612]/88 p-4"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="relative flex w-full max-w-[440px] flex-col gap-4 overflow-hidden rounded-2xl border border-[#F59E0B]/35 bg-[#0b1324] p-6 text-left shadow-[0_28px_64px_-20px_rgba(0,0,0,0.9)]"
                >
                  <span
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F59E0B]"
                    aria-hidden="true"
                  />

                  <button
                    type="button"
                    onClick={() => setStartPromptOpen(false)}
                    aria-label="Close start options"
                    className="absolute right-4 top-4 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/[0.24] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  <div>
                    <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">
                      {modeTag}
                    </div>
                    <h3
                      id="practice-start-prompt-title"
                      className="mt-1 font-display text-[21px] font-semibold tracking-[-0.02em] text-[#f1f5fb]"
                    >
                      {isSoloCpu ? 'Connect Phone Controller?' : 'Play Now or Invite Players?'}
                    </h3>
                    <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#9eb0c9]">
                      {isSoloCpu
                        ? 'Do you want to connect your phone as a wireless controller, or start the game now on PC keyboard?'
                        : 'Start immediately right here, or open the QR lobby so other players can join on their phones.'}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setStartPromptOpen(false);
                        handleStartGameFromHub();
                      }}
                      className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 font-display text-[14px] font-extrabold text-slate-950 transition-colors hover:bg-emerald-400 active:scale-[0.98]"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>{isSoloCpu ? 'Start Game' : 'Play Now'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setStartPromptOpen(false);
                        handleOpenPhoneHub();
                      }}
                      className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#F05A1A]/55 bg-[#F05A1A]/15 px-4 font-display text-[14px] font-bold text-[#fed7aa] transition-colors hover:border-[#F05A1A] hover:bg-[#F05A1A]/25 hover:text-white active:scale-[0.98]"
                    >
                      <QrCode className="h-4 w-4 text-[#F05A1A]" />
                      <span>
                        {isSoloCpu ? 'Connect Phone Controller' : 'Invite Players (Phone QR)'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Car Color Customizer Modal (Available BEFORE & AFTER starting Practice game on both Mobile & Desktop!) */}
          {phoneColorModalOpen && (() => {
            const p1Raw = getSlotsForMode(hud.mode)[0];
            if (!p1Raw) return null;
            const p1Desc = getEffectiveSlot(p1Raw);
            const activeHex = resolveRobotHex(
              phoneColorPart === 'body' ? p1Desc.body : p1Desc.arm,
            );
            const closeColorModal = () => {
              setPhoneColorModalOpen(false);
              if (pausedByPhoneSettingsRef.current) {
                pausedByPhoneSettingsRef.current = false;
                const s = matchRef.current;
                if (s.phase === 'PAUSED') {
                  s.phase = s.countdownTimer > 0 ? 'COUNTDOWN' : 'PLAYING';
                  syncHudFromState();
                }
              }
            };
            const PRESETS = [
              '#F05A1A',
              '#0EA5E9',
              '#10B981',
              '#F59E0B',
              '#EF4444',
              '#EC4899',
              '#FFFFFF',
              '#1E293B',
            ];
            return (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  closeColorModal();
                }}
                className={`pointer-events-auto ${
                  isCssRotatedLandscape ? 'absolute inset-0 z-40' : 'fixed inset-0 z-[85]'
                } flex items-center justify-center bg-slate-950/90 p-2.5`}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex max-h-[94%] w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-2xl border border-amber-400/50 bg-slate-900 p-4 text-slate-100 shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <div className="flex items-center gap-2">
                      <Palette className="h-4 w-4 text-amber-400" />
                      <h3 className="font-display text-sm font-extrabold text-white">
                        Customize Your Car Color
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={closeColorModal}
                      aria-label="Close Car Color Customizer"
                      className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Body vs Arm Toggle with live color dots */}
                  <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPhoneColorPart('body')}
                      className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border py-2 font-extrabold transition-colors ${
                        phoneColorPart === 'body'
                          ? 'border-amber-400 bg-amber-500/20 text-white'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-white/70"
                        style={{ backgroundColor: resolveRobotHex(p1Desc.body) }}
                      />
                      Body Color
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhoneColorPart('arm')}
                      className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border py-2 font-extrabold transition-colors ${
                        phoneColorPart === 'arm'
                          ? 'border-sky-400 bg-sky-500/20 text-white'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-white/70"
                        style={{ backgroundColor: resolveRobotHex(p1Desc.arm) }}
                      />
                      Arm Color
                    </button>
                  </div>

                  {/* Instant Swatches */}
                  <div className="grid grid-cols-8 gap-1.5">
                    {PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => handleCustomizeColor(p1Desc, phoneColorPart, hex)}
                        aria-label={`Select color ${hex}`}
                        style={{ backgroundColor: hex }}
                        className={`h-8 w-full cursor-pointer rounded-lg border-2 transition-transform active:scale-90 ${
                          activeHex.toLowerCase() === hex.toLowerCase()
                            ? 'scale-105 border-white shadow-[0_0_10px_rgba(255,255,255,0.6)]'
                            : 'border-slate-700'
                        }`}
                      />
                    ))}
                  </div>

                  {/* Full Color Wheel Picker */}
                  <div className="flex justify-center">
                    <ColorWheelPicker
                      value={activeHex}
                      onChange={(hex) => handleCustomizeColor(p1Desc, phoneColorPart, hex)}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={closeColorModal}
                    className="w-full cursor-pointer rounded-xl bg-emerald-500 py-2.5 font-display text-sm font-extrabold text-slate-950 hover:bg-emerald-400"
                  >
                    Done · Back to Match
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Dedicated Phone Settings Modal (Phone ONLY — ZERO PC/Keyboard mentions! Fits cleanly with zero scroll on portrait & landscape) */}
          {isMobileDevice && phoneSettingsOpen && (
            <div
              onClick={(e) => {
                e.stopPropagation();
                handleClosePhoneSettings();
              }}
              className={`pointer-events-auto ${
                isCssRotatedLandscape ? 'absolute inset-0 z-40' : 'fixed inset-0 z-[80]'
              } flex items-center justify-center bg-[#020612]/88 p-2 sm:p-3`}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`relative flex max-h-[94%] w-full flex-col overflow-y-auto rounded-2xl border border-sky-400/40 bg-slate-900/95 text-slate-100 shadow-2xl ${
                  isShortLandscape ? 'max-w-[620px] gap-2 p-3' : 'max-w-md gap-2.5 p-3.5'
                }`}
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex items-center gap-2">
                    <Settings className="h-4 w-4 text-[#F05A1A]" />
                    <h3 className="font-display text-sm font-extrabold text-white">
                      Phone Controls &amp; Settings
                    </h3>
                  </div>
                  <button
                    type="button"
                    title="Close Phone Settings"
                    onClick={handleClosePhoneSettings}
                    aria-label="Close Phone Settings"
                    className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div
                  className={
                    isShortLandscape
                      ? 'grid grid-cols-2 items-start gap-2.5'
                      : 'flex flex-col gap-2'
                  }
                >
                  {/* Column 1: Control Style + Boost Mode */}
                  <div className="flex flex-col gap-2">
                    {hud.mode !== '2p-1v1' && (
                      <div className="flex flex-col gap-1">
                        <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                          Control Style
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            title="Use dual-side Erovoutika Throttle and Steer pads"
                            onClick={() => {
                              setTouchControlStyle('erovoutika');
                              setShowJoystick(true);
                            }}
                            className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 text-center font-mono transition-colors ${
                              touchControlStyle === 'erovoutika'
                                ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-white'
                                : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-extrabold">
                              <SlidersHorizontal className="h-3 w-3 text-[#F05A1A]" />
                              Erovoutika Pad
                            </span>
                            <span className="text-[9px] opacity-75">Throttle · Steer</span>
                          </button>
                          <button
                            type="button"
                            title="Use 360-degree virtual joystick"
                            onClick={() => {
                              setTouchControlStyle('joystick');
                              setShowJoystick(true);
                            }}
                            className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 text-center font-mono transition-colors ${
                              touchControlStyle === 'joystick'
                                ? 'border-sky-400 bg-sky-500/20 text-white'
                                : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-extrabold">
                              <Gamepad2 className="h-3 w-3 text-sky-400" />
                              Joystick
                            </span>
                            <span className="text-[9px] opacity-75">360° Stick · Boost</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col gap-1">
                      <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                        Boost Mode
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          title="Hold Boost button for turbo speed"
                          onClick={() => {
                            setPhoneBoostMode('hold');
                            handleTouchBoostChange(false);
                          }}
                          className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 text-center font-mono transition-colors ${
                            phoneBoostMode === 'hold'
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold">
                            <Zap className="h-3 w-3" />
                            Hold Boost
                          </span>
                          <span className="text-[9px] opacity-80">3-finger / thumb hold</span>
                        </button>
                        <button
                          type="button"
                          title="Tap Boost once to toggle turbo ON or OFF"
                          onClick={() => {
                            setPhoneBoostMode('toggle');
                            handleTouchBoostChange(false);
                          }}
                          className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 text-center font-mono transition-colors ${
                            phoneBoostMode === 'toggle'
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold">
                            <Zap className="h-3 w-3" />
                            Tap Toggle
                          </span>
                          <span className="text-[9px] opacity-80">Tap once: Turbo ON/OFF</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Column 2: Motor Speed + Invert Steer + Sound FX */}
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                      <div className="flex items-center justify-between font-mono text-[9.5px] font-bold uppercase text-slate-400">
                        <span>Motor Speed</span>
                        <span className="text-[#F05A1A]">
                          Lv {speedLevel} · {hud.speedPwm} PWM
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 font-mono text-[10.5px] font-extrabold">
                        {(
                          [
                            { label: 'LO (3)', level: 3 },
                            { label: 'MD (6)', level: 6 },
                            { label: 'HI (9)', level: 9 },
                          ] as const
                        ).map((tier) => (
                          <button
                            key={tier.label}
                            type="button"
                            title={`Set motor speed to level ${tier.level}`}
                            onClick={() => setSpeedLevel(tier.level)}
                            className={`cursor-pointer rounded-lg border py-1 transition-colors ${
                              speedLevel === tier.level
                                ? 'border-[#F05A1A] bg-[#F05A1A]/25 text-white'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            {tier.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={9}
                        step={1}
                        value={speedLevel}
                        aria-label="Phone motor speed level"
                        onChange={(e) => setSpeedLevel(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer accent-[#F05A1A]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        title="Invert left/right steering on Erovoutika Pad"
                        onClick={() => setPhoneInvertSteer((v) => !v)}
                        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border p-2 font-mono text-xs font-bold ${
                          phoneInvertSteer
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-slate-800 bg-slate-950/75 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <span className="text-[10.5px]">Invert Steer</span>
                        <span className="mt-0.5 text-[9.5px] opacity-80">
                          Pad: {phoneInvertSteer ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      <button
                        type="button"
                        title={muted ? 'Unmute arena sound effects' : 'Mute arena sound effects'}
                        onClick={handleToggleMute}
                        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border p-2 font-mono text-xs font-bold ${
                          !muted
                            ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                            : 'border-slate-800 bg-slate-950/75 text-slate-400 hover:border-slate-600'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 text-[10.5px]">
                          {muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                          Sound FX
                        </span>
                        <span className="mt-0.5 text-[9.5px] opacity-80">{muted ? 'OFF' : 'ON'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Phone Touch Guide + Done action (side-by-side on short landscape so zero scroll; stacked on portrait) */}
                <div
                  className={
                    isShortLandscape
                      ? 'flex items-center gap-2.5'
                      : 'flex flex-col gap-2'
                  }
                >
                  <div className="flex-1 rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-left font-mono text-[9.5px] leading-snug text-slate-300">
                    <span className="font-bold uppercase tracking-wider text-sky-300">
                      Phone Touch Guide:{' '}
                    </span>
                    {touchControlStyle === 'erovoutika' && hud.mode !== '2p-1v1' ? (
                      <span>
                        <strong className="text-white">Left Throttle</strong> drives,{' '}
                        <strong className="text-white">Right Steer</strong> turns, and{' '}
                        {phoneBoostMode === 'toggle' ? 'tap' : '3rd-finger hold'}{' '}
                        <strong className="text-amber-300">BOOST ⚡</strong> for 340 PWM turbo.
                      </span>
                    ) : (
                      <span>
                        Drag <strong className="text-white">Left Zone</strong> for 360° drive,{' '}
                        {phoneBoostMode === 'toggle' ? 'tap' : 'hold'}{' '}
                        <strong className="text-amber-300">BOOST ⚡</strong>, tap{' '}
                        <strong className="text-white">SPD</strong> /{' '}
                        <strong className="text-white">STOP</strong> anytime.
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    title="Save and close Phone Settings"
                    onClick={handleClosePhoneSettings}
                    className={`cursor-pointer rounded-xl bg-emerald-500 font-display text-sm font-extrabold text-slate-950 hover:bg-emerald-400 ${
                      isShortLandscape ? 'shrink-0 self-stretch px-6 py-2' : 'w-full py-2'
                    }`}
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PC / Laptop Keyboard Controls & Settings Modal (PC ONLY — NEVER rendered on Phone!) */}
          {!isMobileDevice && kbControlsOpen && (
            <div
              onClick={(e) => {
                e.stopPropagation();
                handleCloseKbControls();
              }}
              className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-[#020612]/88 p-3"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative flex max-h-[96%] w-full max-w-lg flex-col gap-2.5 overflow-y-auto rounded-2xl border border-sky-400/40 bg-slate-900/95 p-4 text-slate-100 shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex items-center gap-2">
                    <Keyboard className="h-4 w-4 text-sky-400" />
                    <h3 className="font-display text-sm font-extrabold text-white sm:text-base">
                      PC Controls &amp; Settings
                    </h3>
                  </div>
                  <button
                    type="button"
                    title="Close PC Controls & Settings"
                    onClick={handleCloseKbControls}
                    className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Keyboard Drive Style */}
                <div className="flex flex-col gap-1">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Keyboard Steering Style
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'auto', label: 'Auto', desc: 'Overhead / Chase' },
                        { id: 'car', label: 'Car / Tank', desc: 'Erovoutika Style' },
                        { id: 'arcade', label: 'Arcade', desc: 'Screen Directions' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        title={`Use ${opt.label} steering (${opt.desc})`}
                        onClick={() => setKbDriveStyle(opt.id)}
                        className={`flex cursor-pointer flex-col items-center rounded-xl border p-2 text-center transition-colors ${
                          kbDriveStyle === opt.id
                            ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300'
                            : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <span className="font-mono text-xs font-bold">{opt.label}</span>
                        <span className="mt-0.5 text-[9.5px] opacity-75">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Speed, Invert Steering & Sound FX */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="flex flex-col gap-1 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 sm:col-span-3">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-slate-400">
                      <span>Motor Speed</span>
                      <span className="text-[#F05A1A]">
                        Lv {speedLevel} · {hud.speedPwm} PWM
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={9}
                      step={1}
                      value={speedLevel}
                      onChange={(e) => setSpeedLevel(Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer accent-[#F05A1A]"
                    />
                  </div>

                  <button
                    type="button"
                    title="Invert left/right car steering on keyboard"
                    onClick={() => setKbInvertSteer((v) => !v)}
                    className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border p-2 font-mono text-xs font-bold sm:col-span-2 ${
                      kbInvertSteer
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <span>Invert Car Steering</span>
                    <span className="mt-0.5 text-[9.5px] opacity-80">
                      {kbInvertSteer ? 'ENABLED' : 'OFF (Default)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    title={muted ? 'Unmute arena sound effects' : 'Mute arena sound effects'}
                    onClick={handleToggleMute}
                    className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border p-2 font-mono text-xs font-bold ${
                      !muted
                        ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      Sound FX
                    </span>
                    <span className="mt-0.5 text-[9.5px] opacity-80">{muted ? 'MUTED' : 'ON'}</span>
                  </button>
                </div>

                {/* Interactive PC Key Mount / Remap */}
                <PcKeyMountPanel
                  showAnchor={false}
                  showP2={hud.mode === '2p-1v1'}
                  showCameraPause={false}
                  onChange={setPcKeybinds}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-1.5 font-mono text-[10px] text-slate-300">
                  <span>
                    <strong className="text-white">0–9</strong> Speed
                  </span>
                  <span>
                    <strong className="text-white">P</strong> Pause
                  </span>
                  <span>
                    <strong className="text-white">Q / E</strong> Chase Orbit
                  </span>
                  <span>
                    <strong className="text-white">R</strong> Center POV
                  </span>
                  <span>
                    <strong className="text-white">Esc</strong> Release Keys
                  </span>
                </div>

                <button
                  type="button"
                  title="Save and close PC Controls & Settings"
                  onClick={handleCloseKbControls}
                  className="w-full cursor-pointer rounded-xl bg-emerald-500 py-2 font-display text-sm font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {(() => {
            const p1SlotRaw = getSlotsForMode(hud.mode)[0];
            const p1SlotDesc = p1SlotRaw ? getEffectiveSlot(p1SlotRaw) : null;
            return (
              <GameSettingsMenuModal
                open={gameMenuOpen}
                isPaused={hud.phase === 'PAUSED'}
                gameTitle="E-Robot Soccer"
                modeLabel={
                  hud.mode === '2p-1v1'
                    ? '1v1 Local'
                    : hud.mode === '2v2-cpu'
                      ? '2v2'
                      : hud.mode === '3v3-cpu'
                        ? '3v3'
                        : hud.mode === '5v5-cpu'
                          ? '5v5'
                          : '1vCPU'
                }
                onChangeMode={() => {
                  handleCloseGameMenu(false);
                  handleOpenModeSelect();
                }}
                cpuDifficulty={
                  hud.mode === '1v1-cpu' || isTeamPracticeMode(hud.mode)
                    ? cpuDifficulty
                    : undefined
                }
                onChangeCpuDifficulty={
                  hud.mode === '1v1-cpu' || isTeamPracticeMode(hud.mode)
                    ? handleChangeCpuDifficulty
                    : undefined
                }
                flippedOverhead={flippedOverhead}
                onToggleFlip={() => setFlippedOverhead((f) => !f)}
                speedLevel={speedLevel}
                onChangeSpeedLevel={setSpeedLevel}
                cameraLabel={cameraModeLabel(cameraMode)}
                soundOn={!muted}
                isFullscreen={fullscreen}
                showPhoneQr={!isMobileDevice}
                showCarColor={true}
                showRestart={hud.phase !== 'MODE_SELECT'}
                restartLabel="Restart Match"
                teamName={teamNames.home}
                teamNameLabel="Your Team Name"
                onTeamNameChange={(raw) => {
                  const cleaned = raw.slice(0, 14);
                  const nextHome = cleaned.trim().toUpperCase() || defaultTeamNamesForMode(hud.mode).home;
                  setTeamNames((prev) => {
                    const updated = { ...prev, home: cleaned };
                    teamNamesRef.current = { ...prev, home: nextHome };
                    phoneHostRef.current?.updateLobbyMeta(matchRef.current.mode, teamNamesRef.current, matchRef.current.phase);
                    return updated;
                  });
                  const r0 = matchRef.current.robots[0];
                  if (r0) {
                    r0.playerName = nextHome;
                    sceneRef.current?.syncState(matchRef.current, 0);
                  }
                  syncHudFromState();
                }}
                bodyColorHex={p1SlotDesc ? resolveRobotHex(p1SlotDesc.body) : '#F05A1A'}
                armColorHex={p1SlotDesc ? resolveRobotHex(p1SlotDesc.arm) : '#F8FAFC'}
                onBodyColorChange={
                  p1SlotDesc ? (hex) => handleCustomizeColor(p1SlotDesc, 'body', hex) : undefined
                }
                onArmColorChange={
                  p1SlotDesc ? (hex) => handleCustomizeColor(p1SlotDesc, 'arm', hex) : undefined
                }
                onResume={() => handleCloseGameMenu(true)}
                onControllers={() => {
                  const wasPausedByMenu = pausedByGameMenuRef.current;
                  handleCloseGameMenu(false);
                  if (isMobileDevice) {
                    if (wasPausedByMenu) pausedByPhoneSettingsRef.current = true;
                    setPhoneSettingsOpen(true);
                  } else {
                    if (wasPausedByMenu) pausedByKbControlsRef.current = true;
                    setKbControlsOpen(true);
                  }
                }}
                onCycleCamera={() => setCameraMode((m) => nextCameraMode(m))}
                onToggleSound={handleToggleMute}
                onToggleFullscreen={() => {
                  void handleToggleFullscreen();
                }}
                onPhoneQr={() => {
                  handleCloseGameMenu(false);
                  handleOpenPhoneHub();
                }}
                onCarColor={() => {
                  const wasPausedByMenu = pausedByGameMenuRef.current;
                  handleCloseGameMenu(false);
                  if (wasPausedByMenu) pausedByPhoneSettingsRef.current = true;
                  setPhoneColorModalOpen(true);
                }}
                onRestart={() => {
                  handleCloseGameMenu(false);
                  handleStartOver();
                }}
                onExit={() => {
                  handleCloseGameMenu(false);
                  handleReset();
                }}
              />
            );
          })()}

          {/* Idle-Ball Auto-Reset Countdown */}
          {hud.deadlockCount === null && hud.idleCountdown !== null && hud.phase === 'PLAYING' && (
            <div
              className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center px-4 ${
                isCompactHud ? 'top-10' : 'top-16'
              }`}
            >
              <div className="rounded-full border border-amber-400/50 bg-[#0b1324]/95 px-3.5 py-1 font-mono text-[11px] font-semibold text-amber-300 shadow-lg sm:text-xs">
                BALL IDLE — CENTER IN {hud.idleCountdown.toFixed(1)}s
              </div>
            </div>
          )}

          {/* Tekken Broadcast Intro + 2.5s YOU WIN/YOU LOSE + 8.0s Slow-Mo Winning-Goal Highlight Replay Overlay */}
          {broadcastPhase !== 'idle' && (
            <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden [transform:translateZ(0)]">
              <MatchBroadcastOverlay
                phase={broadcastPhase}
                gameType="soccer"
                stakes={broadcastStakes}
                homeName={broadcastHomeName}
                awayName={broadcastAwayName}
                outcome={broadcastOutcome}
                outcomeSubtitle={broadcastOutcomeSubtitle}
                scoreText={endScoreText}
                highlightProgress={broadcastHighlightProgress}
                highlightLinearProgress={broadcastHighlightLinearProgress}
                onSkipHighlight={skipBroadcastHighlight}
              />
            </div>
          )}

          {/* Mobile Legends-style Dynamic Floating Joystick Overlay (Phone ONLY; Dual P1+P2 in 2P 1v1!) */}
          {isMobileDevice &&
            showJoystick &&
            !erovoutikaDockVisible &&
            hud.phase !== 'READY' &&
            hud.phase !== 'MODE_SELECT' &&
            hud.phase !== 'PAUSED' &&
            hud.phase !== 'GAME_OVER' && (
            <MobileJoystick
              darkMode={darkMode || fullscreen}
              speedLevel={speedLevel}
              rotatedLandscape={isCssRotatedLandscape}
              dualMode={hud.mode === '2p-1v1'}
              boostMode={phoneBoostMode}
              boosting={joystickBoosting}
              boostEnergy={hud.boostEnergy}
              onChange={handleJoystickChange}
              onChangeP2={handleJoystickP2Change}
              onSpeedChange={setSpeedLevel}
              onBoostChange={handleTouchBoostChange}
              onStop={handleStopNow}
            />
          )}
          </div>

          {erovoutikaDockVisible && (
            <ErovoutikaSteerWing
              rotatedLandscape={isCssRotatedLandscape}
              boosting={joystickBoosting}
              boostMode={phoneBoostMode}
              invertSteer={phoneInvertSteer}
              boostEnergy={hud.boostEnergy}
              onTurnChange={handleErovoutikaTurn}
              onBoostChange={handleTouchBoostChange}
            />
          )}
        </div>

        {/* Bottom Controls Legend & Speed Selector (PC ONLY — NEVER rendered on Phone!) */}
        {!isMobileDevice && (
          <div
            className={`z-20 flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2 text-xs sm:px-4 ${
              darkMode || fullscreen
                ? 'border-white/[0.08] bg-[#070d19] text-slate-300'
                : 'border-slate-900/10 bg-white/95 text-slate-700'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              {hud.mode === '2p-1v1' ? (
                <span>
                  <strong className="text-[#F05A1A]">P1: WASD</strong> ·{' '}
                  <strong className="text-sky-400">P2: Arrows</strong>
                </span>
              ) : (
                <span>
                  <strong className="text-[#F05A1A]">WASD</strong> Drive
                </span>
              )}
              <span className="opacity-35">·</span>
              <span>
                <strong className="text-amber-300">Shift</strong> Boost
              </span>
              <span className="opacity-35">·</span>
              <span>
                <strong>P</strong> Pause
              </span>
            </div>

            <div className="flex items-center gap-3 font-mono text-[11px]">
              {/* Live Boost Energy Bar (PC HUD) */}
              <div className="flex items-center gap-1.5" title="Boost Energy (Shift / Space)">
                <Zap className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <div className="h-2 w-24 overflow-hidden rounded-full bg-white/10">
                  <div
                    ref={boostFillRef}
                    className={`h-full rounded-full transition-[width] duration-75 ${
                      hud.boostEnergy <= 15
                        ? 'bg-rose-500'
                        : 'bg-gradient-to-r from-amber-400 to-emerald-400'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, hud.boostEnergy))}%` }}
                  />
                </div>
                <span ref={boostTextRef} className="w-8 text-right text-[10px] font-bold tabular-nums text-amber-300">
                  {hud.boostEnergy}%
                </span>
              </div>

              <span className="opacity-25">|</span>
              <span className="opacity-70">Speed</span>
              <input
                type="range"
                min={1}
                max={9}
                step={1}
                value={speedLevel}
                aria-label="Desktop motor speed level"
                onChange={(e) => setSpeedLevel(Number(e.target.value))}
                className="h-1.5 w-24 cursor-pointer accent-[#F05A1A]"
              />
              <span className="w-9 text-right font-bold tabular-nums text-[#F05A1A]">
                Lv {speedLevel}
              </span>
            </div>
          </div>
        )}
        {/* Desktop Player Repair Puzzle Overlay (when local keyboard/touch player's car broke and no phone controls that slot) */}
        {(() => {
          if (hud.phase === 'GAME_OVER' || hud.phase === 'READY') return null;
          const localBrokenSlot: PlayerSlot | null =
            brokenSlotsState.p1 && !remoteSlotsRef.current.p1.connected
              ? 'p1'
              : hud.mode === '2p-1v1' && brokenSlotsState.p2 && !remoteSlotsRef.current.p2.connected
                ? 'p2'
                : null;
          if (!localBrokenSlot) return null;
          const bot = matchRef.current.robots.find((r) => r.slot === localBrokenSlot);
          if (!bot) return null;
          return (
            <RobotRepairPuzzle
              bodyColor={bot.color}
              armColor={bot.armColor}
              playerLabel={bot.playerName || localBrokenSlot.toUpperCase()}
              onProgressChange={(progress) => {
                updateRobotRepairProgress(matchRef.current, localBrokenSlot, progress);
                syncBrokenSlots();
              }}
              onRepaired={() => {
                if (repairRobot(matchRef.current, localBrokenSlot)) {
                  syncBrokenSlots();
                }
              }}
            />
          );
        })()}

        {/* Ally-Only Bottom-Right Repair PiP Camera (shows teammates fixing their broken car; never shows enemy repairs) */}
        {(() => {
          if (hud.phase === 'GAME_OVER' || hud.phase === 'READY') return null;
          const brokenAllies = matchRef.current.robots
            .filter(
              (r) =>
                r.team === 'home' &&
                Boolean(brokenSlotsState[r.slot]) &&
                !(r.slot === 'p1' && !remoteSlotsRef.current.p1.connected),
            )
            .map((r) => ({
              id: r.id,
              label: r.playerName || r.slot.toUpperCase(),
              bodyColor: r.color,
              armColor: r.armColor,
              progress: brokenSlotsState[r.slot],
            }));
          return <AllyRepairPipCamera allies={brokenAllies} />;
        })()}
      </div>
    </div>
  );
}
