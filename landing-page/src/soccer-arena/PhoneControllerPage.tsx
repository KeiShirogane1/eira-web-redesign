import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crown,
  Eye,
  FlipHorizontal2,
  Gamepad2,
  Keyboard,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Palette,
  Pause,
  Play,
  RefreshCw,
  ScanLine,
  Settings,
  SlidersHorizontal,
  Trophy,
  User,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import jsQR from 'jsqr';
import { ColorWheelPicker } from './ColorWheelPicker';
import { preloadRepairRobotGlb, RobotRepairPuzzle } from './RobotRepairPuzzle';
import { ChampionConfetti, FinalTenCountdown } from './tournament/ChampionConfetti';
import { BOOST_SPEED_LEVEL, getArenaDimForMode, SPEED_PWM_TABLE } from './physics';
import {
  getDeviceHapticSupport,
  playChampionFanfare,
  playCountdownTick,
  playDeadlockTick,
  playGoalHorn,
  playOpponentArrived,
  playOvertimeSiren,
  playReadyClick,
  playWhistleStart,
  playYourTurnAlert,
  setRuntimeSoundMutedOverride,
  triggerHaptic,
  unlockAudio,
  type HapticPattern,
} from './soundFx';
import {
  PlayerBracketHub,
  type PlayerBracketHubContext,
  type YourTurnNotice,
} from './tournament/PlayerBracketHub';
import {
  TournamentOutcomeBracketModal,
  type OutcomeBracketNode,
} from './tournament/TournamentOutcomeBracketModal';
import { ManagementStyleBracket } from './tournament/ManagementStyleBracket';
import { PlayerHistoryModal } from '../shared/PlayerHistoryModal';
import {
  VersusFaceOffOverlay,
  type VersusFaceOffOverlayProps,
} from '../shared/cinematics/VersusFaceOffOverlay';
import {
  cameraModeLabel,
  resolveRobotHex,
  type ControlMode,
  type GameMode,
  type MatchPhase,
  type PlayerSlot,
  type RobotColor,
  type TeamSide,
} from './types';
import {
  connectPhoneController,
  connectToManagementHub,
  evaluateAuthoritativeRecovery,
  getOrCreateClientReconnectId,
  isPlaceholderTeamLabel,
  parseControllerQrUrl,
  sanitizeRoomCode,
  type ControllerAction,
  type HostChampionPacket,
  type HostTransferPacket,
  type LobbySnapshot,
  type ManagementHubClient,
  type PhoneControllerClient,
  type SpectatorBracketItem,
  type SpectatorRoomDirectoryItem,
  type SpectatorStateSnapshot,
} from './wirelessLink';
import {
  isPlaceholderTeamName,
  loadSavedTournamentState,
  type SavedTournamentState,
} from './tournament/tournamentTypes';
import { isGrandFinalMatch } from './tournament/tournamentEngine';

type ConnState = 'idle' | 'connecting' | 'lobby' | 'connected' | 'disconnected';
type ControlStyle = 'erovoutika' | 'joystick' | 'keyboard';
type SpeedPreset = 'low' | 'med' | 'high';

function getRoomNoticeMeta(notice: string): { badge: string; title: string } {
  const lower = notice.toLowerCase();
  if (lower.includes('tournament') && lower.includes('deleted')) {
    return { badge: 'Tournament Deleted', title: 'Tournament Has Been Deleted' };
  }
  if (lower.includes('disqualified')) {
    return { badge: 'Disqualified', title: 'You Were Disqualified' };
  }
  if (lower.includes('removed')) {
    return { badge: 'Removed by Management', title: 'You Were Removed from the Match' };
  }
  if (lower.includes('reset')) {
    return { badge: 'Tournament Reset', title: 'Tournament Bracket Reset' };
  }
  return { badge: 'Room Closed', title: 'Room Has Been Deleted' };
}

const CONTROLLER_PREFS_KEY = 'erovoutika-controller-prefs-v1';
const ACTIVE_CONTROLLER_SESSION_KEY = 'eira_phone_active_session_v1';
const LEGACY_CONTROLLER_SESSION_KEY = 'eira_last_controller_session_v1';

interface StoredActiveSession {
  roomCode: string;
  slot: PlayerSlot;
  mode: GameMode;
  playerName?: string;
  teamName?: string;
  bodyColor?: RobotColor;
  armColor?: RobotColor;
  gameType?: 'soccer' | 'sumo';
  ts: number;
}

function loadActiveSession(): StoredActiveSession | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw =
      window.localStorage?.getItem(ACTIVE_CONTROLLER_SESSION_KEY) ??
      window.sessionStorage?.getItem(LEGACY_CONTROLLER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredActiveSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      parsed.roomCode.length >= 4 &&
      typeof parsed.slot === 'string' &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < 2 * 60 * 60 * 1000
    ) {
      return parsed as StoredActiveSession;
    }
  } catch {
    // ignore
  }
  return null;
}

function saveActiveSession(session: StoredActiveSession | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (!session) {
      window.localStorage?.removeItem(ACTIVE_CONTROLLER_SESSION_KEY);
      window.sessionStorage?.removeItem(LEGACY_CONTROLLER_SESSION_KEY);
    } else {
      const payload = JSON.stringify(session);
      window.localStorage?.setItem(ACTIVE_CONTROLLER_SESSION_KEY, payload);
      window.sessionStorage?.setItem(LEGACY_CONTROLLER_SESSION_KEY, payload);
    }
  } catch {
    // ignore
  }
}

const SPEED_PRESET_LEVEL: Record<SpeedPreset, number> = {
  low: 3, // 120 PWM
  med: 6, // 186 PWM
  high: 9, // 255 PWM
};

const PAD_MAX_TRAVEL = 64;
const JOY_MAX_RADIUS = 56;
const PAD_DEADZONE = 0.08;
const MAX_AUTO_RECONNECT_ATTEMPTS = 8;

interface StoredControllerPrefs {
  playerName?: string;
  teamName?: string;
  bodyColor?: RobotColor;
  armColor?: RobotColor;
  hasCustomColor?: boolean;
  controlStyle?: ControlStyle;
  steerSensitivity?: number;
  invertSteer?: boolean;
  speedLevel?: number;
  hapticsEnabled?: boolean;
}

interface ControllerFrameHud {
  roomCode: string;
  gameType?: 'soccer' | 'sumo';
  sumoPhase?: SpectatorStateSnapshot['sumoPhase'];
  sumoP1Ready?: boolean;
  sumoP2Ready?: boolean;
  sumoRoundNumber?: number;
  mode: GameMode;
  phase: MatchPhase;
  scoreHome: number;
  scoreAway: number;
  clockSec: number;
  overtime: boolean;
  countdownInt: number;
  spectatorCount: number;
  startFlash: boolean;
  goalBanner: boolean;
  lastScorer: TeamSide | null;
  deadlockCount: 1 | 2 | 3 | null;
  idleCountdown: number | null;
  targetScore: number | null;
  isGrandFinal: boolean;
  championName: string | null;
  teamNames: { home: string; away: string };
}

function loadStoredPrefs(): StoredControllerPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(CONTROLLER_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as StoredControllerPrefs;
  } catch {
    return {};
  }
}

function saveStoredPrefs(prefs: StoredControllerPrefs): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CONTROLLER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore private-mode or quota storage errors
  }
}

function speedLevelToPreset(level?: number): SpeedPreset {
  if (typeof level !== 'number' || Number.isNaN(level)) return 'med';
  if (level <= 4) return 'low';
  if (level >= 8) return 'high';
  return 'med';
}

function getDefaultControlStyle(): ControlStyle {
  if (
    typeof window !== 'undefined' &&
    !window.matchMedia('(pointer: coarse)').matches &&
    window.innerWidth >= 900
  ) {
    return 'keyboard';
  }
  return 'erovoutika';
}

function getInitialQueryParams(): {
  room: string;
  mode: GameMode;
  lockedTeam: TeamSide | null;
  qrTeamName: string;
} {
  if (typeof window === 'undefined') {
    return { room: '', mode: '2p-1v1', lockedTeam: null, qrTeamName: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const room = sanitizeRoomCode(params.get('room') || '');
  const rawMode = params.get('mode');
  const mode: GameMode =
    rawMode === '5v5-cpu' ||
    rawMode === '3v3-cpu' ||
    rawMode === '2v2-cpu' ||
    rawMode === '2p-1v1' ||
    rawMode === '1v1-cpu'
      ? rawMode
      : '2p-1v1';
  const rawTeam = params.get('team');
  const lockedTeam: TeamSide | null =
    rawTeam === 'home' ? 'home' : rawTeam === 'away' ? 'away' : null;
  const qrTeamName = (params.get('teamName') || '').trim().toUpperCase().slice(0, 14);
  return { room, mode, lockedTeam, qrTeamName };
}

function getAvailableSlotsForMode(mode: GameMode): PlayerSlot[] {
  if (mode === '1v1-cpu') return ['p1'];
  if (mode === '2p-1v1') return ['p1', 'p2'];
  if (mode === '2v2-cpu') return ['p1', 'p2', 'p3', 'p4'];
  if (mode === '5v5-cpu') return ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'];
  return ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
}

function isHomeSlot(slot: PlayerSlot, mode: GameMode): boolean {
  if (mode === '5v5-cpu') {
    return slot === 'p1' || slot === 'p2' || slot === 'p3' || slot === 'p4' || slot === 'p5';
  }
  if (mode === '3v3-cpu') return slot === 'p1' || slot === 'p2' || slot === 'p3';
  if (mode === '2v2-cpu') return slot === 'p1' || slot === 'p2';
  return slot === 'p1';
}

function remapSlotToSide(slot: PlayerSlot, side: TeamSide, mode: GameMode): PlayerSlot {
  const all = getAvailableSlotsForMode(mode);
  const homeSlots = all.filter((s) => isHomeSlot(s, mode));
  const awaySlots = all.filter((s) => !isHomeSlot(s, mode));
  const prevHomeIdx = homeSlots.indexOf(slot);
  const prevAwayIdx = awaySlots.indexOf(slot);
  const memberIdx = prevHomeIdx >= 0 ? prevHomeIdx : prevAwayIdx >= 0 ? prevAwayIdx : 0;
  const targetPool = side === 'home' ? homeSlots : awaySlots;
  return targetPool[Math.min(memberIdx, Math.max(0, targetPool.length - 1))] ?? targetPool[0] ?? 'p1';
}

function isTeamTbd(teamName?: string): boolean {
  return Boolean(teamName && teamName.trim().toUpperCase() === 'TBD');
}

function isSlotTbd(slot: PlayerSlot, snap: LobbySnapshot | null): boolean {
  if (!snap) return false;
  const home = isHomeSlot(slot, snap.mode);
  return isTeamTbd(home ? snap.teamNames.home : snap.teamNames.away);
}

function getTeamAccent(side: TeamSide, mode: GameMode): 'blue' | 'orange' {
  if (mode === '5v5-cpu' || mode === '3v3-cpu' || mode === '2v2-cpu') {
    return side === 'home' ? 'blue' : 'orange';
  }
  return side === 'home' ? 'orange' : 'blue';
}

function getSlotDefaultColors(
  slot: PlayerSlot,
  mode: GameMode,
): { bodyColor: string; armColor: string } {
  if (mode === '2v2-cpu') {
    const map: Record<PlayerSlot, { bodyColor: string; armColor: string }> = {
      p1: { bodyColor: '#2563EB', armColor: '#F05A1A' },
      p2: { bodyColor: '#2563EB', armColor: '#EF4444' },
      p3: { bodyColor: '#F05A1A', armColor: '#F05A1A' },
      p4: { bodyColor: '#F05A1A', armColor: '#2563EB' },
      p5: { bodyColor: '#F05A1A', armColor: '#EF4444' },
      p6: { bodyColor: '#F05A1A', armColor: '#2563EB' },
      p7: { bodyColor: '#F05A1A', armColor: '#EF4444' },
      p8: { bodyColor: '#F05A1A', armColor: '#2563EB' },
      p9: { bodyColor: '#F05A1A', armColor: '#22C55E' },
      p10: { bodyColor: '#F05A1A', armColor: '#EAB308' },
    };
    return map[slot];
  }
  if (mode === '3v3-cpu') {
    const map: Record<PlayerSlot, { bodyColor: string; armColor: string }> = {
      p1: { bodyColor: '#2563EB', armColor: '#F05A1A' },
      p2: { bodyColor: '#2563EB', armColor: '#EF4444' },
      p3: { bodyColor: '#2563EB', armColor: '#2563EB' },
      p4: { bodyColor: '#F05A1A', armColor: '#F05A1A' },
      p5: { bodyColor: '#F05A1A', armColor: '#EF4444' },
      p6: { bodyColor: '#F05A1A', armColor: '#2563EB' },
      p7: { bodyColor: '#F05A1A', armColor: '#EF4444' },
      p8: { bodyColor: '#F05A1A', armColor: '#2563EB' },
      p9: { bodyColor: '#F05A1A', armColor: '#22C55E' },
      p10: { bodyColor: '#F05A1A', armColor: '#EAB308' },
    };
    return map[slot];
  }
  if (mode === '5v5-cpu') {
    const map: Record<PlayerSlot, { bodyColor: string; armColor: string }> = {
      p1: { bodyColor: '#2563EB', armColor: '#F05A1A' },
      p2: { bodyColor: '#2563EB', armColor: '#EF4444' },
      p3: { bodyColor: '#2563EB', armColor: '#2563EB' },
      p4: { bodyColor: '#2563EB', armColor: '#22C55E' },
      p5: { bodyColor: '#2563EB', armColor: '#EAB308' },
      p6: { bodyColor: '#F05A1A', armColor: '#F05A1A' },
      p7: { bodyColor: '#F05A1A', armColor: '#EF4444' },
      p8: { bodyColor: '#F05A1A', armColor: '#2563EB' },
      p9: { bodyColor: '#F05A1A', armColor: '#22C55E' },
      p10: { bodyColor: '#F05A1A', armColor: '#EAB308' },
    };
    return map[slot];
  }
  return slot === 'p1'
    ? { bodyColor: '#F05A1A', armColor: '#F05A1A' }
    : { bodyColor: '#2563EB', armColor: '#2563EB' };
}

/** Returns high-contrast dark or light ink color so white/bright custom robot colors stay readable. */
function getContrastTextColor(hex: string): '#0f172a' | '#ffffff' {
  const clean = resolveRobotHex(hex).replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (r * 299 + g * 587 + b * 114) / 1000;
  return lum >= 158 ? '#0f172a' : '#ffffff';
}

function formatMiniClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function normalizeAngleDelta(delta: number): number {
  let a = delta;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Smooth 3:2 Interpolated Live Mini Arena Canvas so players see & drive their robot right on their screen! */
function ControllerLivePitch({
  frameRef,
  mySlot,
  mode,
  scoreLabel,
  overtime,
  deadlockCount,
  idleCountdown,
  flippedOverhead = false,
  layout: _layout = 'erovoutika-land',
  ultraCompact = false,
}: {
  frameRef: MutableRefObject<SpectatorStateSnapshot | null>;
  mySlot: PlayerSlot;
  mode: GameMode;
  scoreLabel: string;
  overtime: boolean;
  deadlockCount: 1 | 2 | 3 | null;
  idleCountdown: number | null;
  flippedOverhead?: boolean;
  layout?: 'erovoutika-land' | 'side' | 'portrait-top';
  ultraCompact?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef<GameMode>(mode);
  modeRef.current = mode;
  const flippedRef = useRef<boolean>(flippedOverhead);
  flippedRef.current = flippedOverhead;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 480x320 HiDPI backing store scaled 2x over logical 240x160 => crisp 3:2 inner pitch!
    const dprScale = 2;
    const w = canvas.width / dprScale;
    const h = canvas.height / dprScale;
    const padX = 12;
    const padY = 8;
    const pitchW = w - padX * 2;
    const pitchH = h - padY * 2;
    let frameDim = getArenaDimForMode(frameRef.current?.mode);
    let frameFlipSign = flippedRef.current ? -1 : 1;
    const mapX = (x: number) =>
      padX + ((x * frameFlipSign + frameDim.pitchHalfX) / frameDim.pitchLength) * pitchW;
    const mapZ = (z: number) =>
      padY + ((z * frameFlipSign + frameDim.pitchHalfZ) / frameDim.pitchWidth) * pitchH;

    const smooth: {
      roomCode: string | null;
      ball: { x: number; z: number } | null;
      robots: Map<string, { x: number; z: number; heading: number }>;
      sumoLastPhase: SpectatorStateSnapshot['sumoPhase'] | null;
      sumoPrevScoreHome: number;
      sumoPrevScoreAway: number;
      sumoRoundWinner: 'p1' | 'p2' | null;
    } = {
      roomCode: null,
      ball: null,
      robots: new Map(),
      sumoLastPhase: null,
      sumoPrevScoreHome: 0,
      sumoPrevScoreAway: 0,
      sumoRoundWinner: null,
    };

    let rafId = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      if (typeof document !== 'undefined' && document.hidden) {
        lastTs = now;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const alpha = 1 - Math.exp(-20 * dt);

      const frame = frameRef.current;
      const isSumoArena = frame?.gameType === 'sumo';
      frameDim = getArenaDimForMode(frame?.mode ?? modeRef.current);
      frameFlipSign = flippedRef.current ? -1 : 1;
      const drawMode = frame?.mode ?? modeRef.current;
      const homeAccent = getTeamAccent('home', drawMode);
      const awayAccent = getTeamAccent('away', drawMode);

      // Sumo Dohyo coordinate mapping (circular ring centered on canvas — matches DOHYO_RADIUS = 1.694m)
      const dohyoRadiusM = 1.694;
      const tawaraInnerM = 1.551;
      const shikiriOffsetM = 0.462;
      const dohyoCx = w / 2;
      const dohyoCy = h / 2;
      const dohyoPxR = Math.min(w, h) * 0.44;
      const dohyoInnerPxR = dohyoPxR * (tawaraInnerM / dohyoRadiusM);
      const toCanvasX = (x: number) =>
        isSumoArena ? dohyoCx + (x * frameFlipSign / dohyoRadiusM) * dohyoPxR : mapX(x);
      const toCanvasZ = (z: number) =>
        isSumoArena ? dohyoCy + (z * frameFlipSign / dohyoRadiusM) * dohyoPxR : mapZ(z);
      const hideSumoOpponent = isSumoArena && frame?.sumoPhase === 'POSITIONING';
      const myOnRightCanvas = (mySlot === 'p2') !== Boolean(flippedRef.current);

      ctx.setTransform(dprScale, 0, 0, dprScale, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (isSumoArena) {
        // Official E-Sumo Circular Dohyo (dark studio ground + gold rim + crisp white Tawara + Shikiri lines)
        ctx.fillStyle = '#060d19';
        ctx.fillRect(0, 0, w, h);

        // Outer collar & amber perimeter glow ring
        ctx.beginPath();
        ctx.arc(dohyoCx, dohyoCy, dohyoPxR + 3, 0, Math.PI * 2);
        ctx.fillStyle = '#0b1324';
        ctx.fill();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Crisp white outer Tawara ring
        ctx.beginPath();
        ctx.arc(dohyoCx, dohyoCy, dohyoPxR, 0, Math.PI * 2);
        ctx.fillStyle = '#e8edf3';
        ctx.fill();

        // Matte-black competition Dohyo inner surface
        ctx.beginPath();
        ctx.arc(dohyoCx, dohyoCy, dohyoInnerPxR, 0, Math.PI * 2);
        ctx.fillStyle = '#12161e';
        ctx.fill();

        // Crisp inner Tawara edge ring (matches 3D Dohyo texture 1:1)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Subtle horizontal center seam line (matches 3D createDohyoTexture 1:1)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(dohyoCx - dohyoInnerPxR, dohyoCy);
        ctx.lineTo(dohyoCx + dohyoInnerPxR, dohyoCy);
        ctx.stroke();

        // Official parallel Shikiri starting lines (exact 3D proportions: 0.156 * outerR)
        const shikiriDx = (shikiriOffsetM / dohyoRadiusM) * dohyoPxR;
        const shikiriHalfH = dohyoPxR * 0.156;
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.88)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(dohyoCx - shikiriDx, dohyoCy - shikiriHalfH);
        ctx.lineTo(dohyoCx - shikiriDx, dohyoCy + shikiriHalfH);
        ctx.moveTo(dohyoCx + shikiriDx, dohyoCy - shikiriHalfH);
        ctx.lineTo(dohyoCx + shikiriDx, dohyoCy + shikiriHalfH);
        ctx.stroke();
      } else {
        // Stadium oval floor (3:2)
        ctx.fillStyle = '#0c1f3d';
        ctx.beginPath();
        ctx.roundRect(padX, padY, pitchW, pitchH, 24);
        ctx.fill();
        ctx.strokeStyle =
          frame?.overtime
            ? 'rgba(251, 191, 36, 0.72)'
            : 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = frame?.overtime ? 2 : 1.5;
        ctx.stroke();

        // Halfway line & center circle
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(w / 2, padY);
        ctx.lineTo(w / 2, h - padY);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 18, 0, Math.PI * 2);
        ctx.stroke();

        // Dynamic team-colored goals (swaps Left/Right when Overhead POV is Flipped 180°!)
        // Fixed real goal width relative to the expanded 2v2 (+10%) and 3v3 (+20%) field width
        const drawDim = getArenaDimForMode(drawMode);
        const goalPx = Math.max(24, (drawDim.goalWidth / drawDim.pitchWidth) * pitchH);
        const leftGoalAccent = flippedRef.current ? awayAccent : homeAccent;
        const rightGoalAccent = flippedRef.current ? homeAccent : awayAccent;
        ctx.fillStyle =
          leftGoalAccent === 'blue' ? 'rgba(56, 189, 248, 0.72)' : 'rgba(240, 90, 26, 0.78)';
        ctx.fillRect(padX - 7, h / 2 - goalPx / 2, 7, goalPx);
        ctx.fillStyle =
          rightGoalAccent === 'blue' ? 'rgba(56, 189, 248, 0.72)' : 'rgba(240, 90, 26, 0.78)';
        ctx.fillRect(w - padX, h / 2 - goalPx / 2, 7, goalPx);
      }

      if (!frame) return;

      // Glowing pre-match Center Barrier along x = 0 until READY + 3-2-1 finishes!
      const showCenterBarrier = isSumoArena
        ? frame.sumoPhase === 'READY' ||
          frame.sumoPhase === 'POSITIONING' ||
          frame.sumoPhase === 'COUNTDOWN'
        : frame.phase === 'READY' || frame.phase === 'COUNTDOWN';
      if (showCenterBarrier) {
        const bPulse = 0.55 + 0.45 * Math.sin(now * 0.008);
        ctx.save();
        ctx.strokeStyle =
          (isSumoArena ? frame.sumoPhase === 'COUNTDOWN' : frame.phase === 'COUNTDOWN')
            ? `rgba(56, 189, 248, ${bPulse.toFixed(2)})`
            : `rgba(251, 191, 36, ${bPulse.toFixed(2)})`;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([7, 4]);
        ctx.beginPath();
        if (isSumoArena) {
          ctx.moveTo(dohyoCx, dohyoCy - dohyoInnerPxR);
          ctx.lineTo(dohyoCx, dohyoCy + dohyoInnerPxR);
        } else {
          ctx.moveTo(w / 2, padY + 2);
          ctx.lineTo(w / 2, h - padY - 2);
        }
        ctx.stroke();
        ctx.restore();
      }

      const roomChanged = smooth.roomCode !== frame.roomCode;
      if (roomChanged) {
        smooth.roomCode = frame.roomCode;
        smooth.ball = { x: frame.ball.x, z: frame.ball.z };
        smooth.robots.clear();
        smooth.sumoLastPhase = frame.sumoPhase ?? null;
        smooth.sumoPrevScoreHome = frame.scoreHome;
        smooth.sumoPrevScoreAway = frame.scoreAway;
        smooth.sumoRoundWinner = null;
      }

      // E-Sumo round winner: authoritative from host (never a draw), fallback to score delta
      if (isSumoArena) {
        const sp = frame.sumoPhase ?? null;
        if (sp === 'ROUND_OVER' || sp === 'MATCH_OVER') {
          if (frame.sumoLastRoundWinner) {
            smooth.sumoRoundWinner = frame.sumoLastRoundWinner;
          } else if (frame.lastScorer === 'home') {
            smooth.sumoRoundWinner = 'p1';
          } else if (frame.lastScorer === 'away') {
            smooth.sumoRoundWinner = 'p2';
          } else {
            const dh = frame.scoreHome - smooth.sumoPrevScoreHome;
            const da = frame.scoreAway - smooth.sumoPrevScoreAway;
            if (dh > 0 && da <= 0) smooth.sumoRoundWinner = 'p1';
            else if (da > 0 && dh <= 0) smooth.sumoRoundWinner = 'p2';
          }
        } else {
          smooth.sumoPrevScoreHome = frame.scoreHome;
          smooth.sumoPrevScoreAway = frame.scoreAway;
          smooth.sumoRoundWinner = null;
        }
        smooth.sumoLastPhase = sp;
      }

      // Interpolate or snap ball (teleport snap threshold > 1.1m)
      if (!smooth.ball) {
        smooth.ball = { x: frame.ball.x, z: frame.ball.z };
      } else {
        const bDist = Math.hypot(frame.ball.x - smooth.ball.x, frame.ball.z - smooth.ball.z);
        if (bDist > 1.1) {
          smooth.ball.x = frame.ball.x;
          smooth.ball.z = frame.ball.z;
        } else {
          smooth.ball.x += (frame.ball.x - smooth.ball.x) * alpha;
          smooth.ball.z += (frame.ball.z - smooth.ball.z) * alpha;
        }
      }

      const seenIds = new Set<string>();
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.0085);

      for (const r of frame.robots) {
        if (hideSumoOpponent && r.slot !== mySlot) continue;
        seenIds.add(r.id);
        let sr = smooth.robots.get(r.id);
        if (!sr) {
          sr = { x: r.x, z: r.z, heading: r.heading };
          smooth.robots.set(r.id, sr);
        } else {
          const rDist = Math.hypot(r.x - sr.x, r.z - sr.z);
          if (rDist > 1.1) {
            sr.x = r.x;
            sr.z = r.z;
            sr.heading = r.heading;
          } else {
            sr.x += (r.x - sr.x) * alpha;
            sr.z += (r.z - sr.z) * alpha;
            sr.heading += normalizeAngleDelta(r.heading - sr.heading) * alpha;
          }
        }

        const rx = toCanvasX(sr.x);
        const rz = toCanvasZ(sr.z);
        const isMe = r.slot === mySlot;

        if (isMe) {
          // Bright pulsing outer halo around YOUR robot so you always find yourself instantly
          ctx.strokeStyle = `rgba(56, 189, 248, ${(0.35 + pulse * 0.55).toFixed(2)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(rx, rz, 10.5 + pulse * 3.2, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(rx, rz, 9.8, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = r.broken ? '#6B7280' : resolveRobotHex(r.color);
        ctx.beginPath();
        ctx.arc(rx, rz, isSumoArena ? 8.2 : 6.8, 0, Math.PI * 2);
        ctx.fill();

        // Front blade / arm heading indicator (Sumo yaw 0=+Z, PI/2=+X; Soccer heading 0=+X)
        const drawHeading = flippedRef.current ? sr.heading + Math.PI : sr.heading;
        ctx.strokeStyle = r.broken ? '#4B5563' : resolveRobotHex(r.armColor);
        ctx.lineWidth = isSumoArena ? 3.4 : 2.6;
        ctx.beginPath();
        if (isSumoArena) {
          const fx = Math.sin(drawHeading);
          const fz = Math.cos(drawHeading);
          const px = -fz;
          const pz = fx;
          ctx.moveTo(rx + fx * 8.4 - px * 6.2, rz + fz * 8.4 - pz * 6.2);
          ctx.lineTo(rx + fx * 8.4 + px * 6.2, rz + fz * 8.4 + pz * 6.2);
        } else {
          ctx.moveTo(rx, rz);
          ctx.lineTo(rx + Math.cos(drawHeading) * 9.5, rz - Math.sin(drawHeading) * 9.5);
        }
        ctx.stroke();

        if (frame.phase === 'READY' && r.isReady) {
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(rx, rz, 13.5, 0, Math.PI * 2);
          ctx.stroke();

          // Crisp "READY" pill right on top of the player
          const pillW = 36;
          const pillH = 12;
          const pillY = Math.max(2, rz - 22);
          ctx.fillStyle = 'rgba(6, 78, 59, 0.94)';
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(rx - pillW / 2, pillY, pillW, pillH, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ecfdf5';
          ctx.font = 'bold 7.5px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('READY', rx, pillY + pillH / 2 + 0.5);
          ctx.textBaseline = 'alphabetic';
        }

        // Crisp mini player name label below each robot so you see your & your friend's real name
        const label = (r.playerName || r.slot.toUpperCase()).slice(0, 8);
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = isMe ? '#e0f2fe' : '#fde68a';
        ctx.fillText(label, rx, Math.min(h - 3, rz + 15));
      }

      for (const id of smooth.robots.keys()) {
        if (!seenIds.has(id)) smooth.robots.delete(id);
      }

      // Black out opponent's half of the Dohyo on the phone screen during E-Sumo POSITIONING
      if (hideSumoOpponent) {
        const oppReady = mySlot === 'p1' ? Boolean(frame.sumoP2Ready) : Boolean(frame.sumoP1Ready);
        ctx.save();
        ctx.beginPath();
        ctx.arc(dohyoCx, dohyoCy, dohyoPxR + 1, 0, Math.PI * 2);
        ctx.clip();
        const veilX = myOnRightCanvas ? dohyoCx - (dohyoPxR + 2) : dohyoCx;
        ctx.fillStyle = '#000000';
        ctx.fillRect(veilX, dohyoCy - (dohyoPxR + 2), dohyoPxR + 2, (dohyoPxR + 2) * 2);
        // Crisp center edge separating your visible half from opponent's solid black veil
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(dohyoCx, dohyoCy - dohyoPxR);
        ctx.lineTo(dohyoCx, dohyoCy + dohyoPxR);
        ctx.stroke();

        const labelX = myOnRightCanvas
          ? dohyoCx - dohyoInnerPxR * 0.48
          : dohyoCx + dohyoInnerPxR * 0.48;
        ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
        ctx.font = '700 7.5px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('OPPONENT', labelX, dohyoCy - (oppReady ? 10 : 5));
        ctx.fillText('HIDDEN', labelX, dohyoCy + (oppReady ? 0 : 5));
        if (oppReady) {
          ctx.fillStyle = '#34d399';
          ctx.font = '700 7px ui-monospace, SFMono-Regular, monospace';
          ctx.fillText('READY', labelX, dohyoCy + 11);
        }
        ctx.restore();
      }

      // Crisp solid-background E-Sumo phase / ready / reveal / countdown / round-over HUD pill on canvas
      if (isSumoArena && frame.sumoPhase && frame.sumoPhase !== 'PLAYING') {
        const myReady = mySlot === 'p1' ? Boolean(frame.sumoP1Ready) : Boolean(frame.sumoP2Ready);
        const oppReady = mySlot === 'p1' ? Boolean(frame.sumoP2Ready) : Boolean(frame.sumoP1Ready);
        let pillText = '';
        let borderCol = '#f59e0b';
        let textCol = '#fef3c7';
        let bgCol = '#0b1324';
        let centerPill = false;

        if (frame.sumoPhase === 'POSITIONING') {
          if (myReady && oppReady) {
            pillText = 'BOTH READY · REVEALING';
            borderCol = '#10b981';
            textCol = '#d1fae5';
          } else if (myReady) {
            pillText = 'YOU READY · WAITING FOR OPPONENT';
            borderCol = '#10b981';
            textCol = '#a7f3d0';
          } else if (oppReady) {
            pillText = 'OPPONENT READY · TAP READY';
            borderCol = '#f59e0b';
            textCol = '#fde68a';
          } else {
            pillText = 'POSITION YOUR CAR · TAP READY';
            borderCol = '#f59e0b';
            textCol = '#fef3c7';
          }
        } else if (frame.sumoPhase === 'REVEAL') {
          pillText = 'REVEAL!';
          borderCol = '#f59e0b';
          textCol = '#fef3c7';
          bgCol = '#1c1917';
          centerPill = true;
        } else if (frame.sumoPhase === 'COUNTDOWN') {
          const cd = Math.max(1, Math.ceil(frame.countdownTimer));
          pillText = `FIGHT IN ${cd}`;
          borderCol = '#38bdf8';
          textCol = '#e0f2fe';
          bgCol = '#082f49';
          centerPill = true;
        } else if (frame.sumoPhase === 'ROUND_OVER') {
          const rw = smooth.sumoRoundWinner;
          const fellFirst = frame.sumoBothOut ? frame.sumoFirstOutSlot : null;
          if (rw === mySlot) {
            pillText = fellFirst ? 'YOU WIN · OPPONENT FELL FIRST' : 'ROUND OVER · YOU WIN';
            borderCol = '#10b981';
            textCol = '#d1fae5';
            bgCol = '#064e3b';
          } else if (rw) {
            pillText = fellFirst ? 'OPPONENT WINS · YOU FELL FIRST' : 'ROUND OVER · OPPONENT WINS';
            borderCol = '#f05a1a';
            textCol = '#ffedd5';
            bgCol = '#431407';
          } else {
            pillText = 'ROUND OVER';
            borderCol = '#f59e0b';
            textCol = '#fef3c7';
          }
          centerPill = true;
        } else if (frame.sumoPhase === 'MATCH_OVER') {
          const mw =
            frame.scoreHome > frame.scoreAway
              ? 'p1'
              : frame.scoreAway > frame.scoreHome
                ? 'p2'
                : smooth.sumoRoundWinner;
          if (mw === mySlot) {
            pillText = 'MATCH OVER · YOU WIN!';
            borderCol = '#10b981';
            textCol = '#d1fae5';
            bgCol = '#064e3b';
          } else if (mw) {
            pillText = 'MATCH OVER · OPPONENT WINS';
            borderCol = '#f05a1a';
            textCol = '#ffedd5';
            bgCol = '#431407';
          } else {
            pillText = 'MATCH OVER';
            borderCol = '#f59e0b';
            textCol = '#fef3c7';
          }
          centerPill = true;
        }

        if (pillText) {
          ctx.save();
          ctx.font = centerPill
            ? '800 9px ui-monospace, SFMono-Regular, monospace'
            : '700 7.5px ui-monospace, SFMono-Regular, monospace';
          const textW = ctx.measureText(pillText).width;
          const pillW = Math.min(w - 12, textW + 16);
          const pillH = centerPill ? 18 : 14;
          const pillX = (w - pillW) / 2;
          const pillY = centerPill ? dohyoCy - pillH / 2 : 4;
          ctx.fillStyle = bgCol;
          ctx.strokeStyle = borderCol;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = textCol;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pillText, w / 2, pillY + pillH / 2 + 0.5);
          ctx.restore();
        }
      }

      // Soccer ball (hidden in E-Sumo Dohyo!)
      if (!isSumoArena) {
        const bx = mapX(smooth.ball.x);
        const bz = mapZ(smooth.ball.z);
        if (frame.deadlockCount !== null || frame.idleCountdown !== null) {
          ctx.strokeStyle = `rgba(251, 191, 36, ${(0.45 + pulse * 0.5).toFixed(2)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(bx, bz, 7.5 + pulse * 3.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx, bz, 4.4, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [frameRef, mySlot]);

  const canvasSizeClass = 'mx-auto h-full w-auto max-h-full max-w-full aspect-[3/2] object-contain';

  return (
    <div
      className={`relative flex flex-1 flex-col overflow-hidden rounded-xl border border-sky-500/45 bg-slate-950/95 shadow-inner ${
        ultraCompact ? 'min-h-[54px] p-0.5' : 'min-h-[88px] p-1'
      }`}
    >
      {!ultraCompact && (
        <div className="mb-0.5 flex shrink-0 items-center justify-between gap-1.5 rounded-lg bg-slate-900/90 px-2 py-0.5 font-mono text-[8.5px] font-bold uppercase text-sky-300">
          <span className="inline-flex items-center gap-1 truncate">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Live Arena
          </span>
          <span className={`shrink-0 ${overtime ? 'animate-pulse text-amber-300' : 'text-white'}`}>
            {scoreLabel}
          </span>
        </div>
      )}

      <div
        className={`relative flex flex-1 items-center justify-center overflow-hidden rounded-lg bg-[#081327] ${
          ultraCompact ? 'min-h-[44px]' : 'min-h-[64px]'
        }`}
      >
        <canvas
          ref={canvasRef}
          width={480}
          height={320}
          className={canvasSizeClass}
        />

        {ultraCompact && (
          <div className="pointer-events-none absolute right-1.5 top-1 z-10 rounded-md border border-slate-700/80 bg-slate-950/85 px-1.5 py-0.5 font-mono text-[8px] font-extrabold uppercase text-white">
            <span className={overtime ? 'animate-pulse text-amber-300' : ''}>{scoreLabel}</span>
          </div>
        )}

        {/* Floating Ball Locked [1/2/3] & Idle Reset pill (floats over pitch, zero layout shift!) */}
        {(deadlockCount !== null || idleCountdown !== null) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-1.5 z-10 flex justify-center">
            {deadlockCount !== null ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#F05A1A]/85 bg-slate-950/92 px-2.5 py-0.5 font-mono text-[9px] font-extrabold tracking-wider text-amber-200 shadow-lg">
                BALL LOCKED · {deadlockCount} / 3
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/75 bg-slate-950/92 px-2.5 py-0.5 font-mono text-[9px] font-extrabold tracking-wider text-amber-200 shadow-lg">
                IDLE RESET · {idleCountdown?.toFixed(1)}s
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function PhoneControllerPage({
  onBack,
  onBackToChooser: _onBackToChooser,
  initialRoomCode,
}: {
  onBack?: () => void;
  onBackToChooser?: () => void;
  initialRoomCode?: string;
} = {}) {
  const initial = useRef(getInitialQueryParams());
  const savedSession = useRef<StoredActiveSession | null>(loadActiveSession());
  const explicitStartRoom = (initialRoomCode || initial.current.room || '').trim().toUpperCase();
  const restoredSessionMatches = Boolean(
    savedSession.current &&
      (!explicitStartRoom || savedSession.current.roomCode === explicitStartRoom),
  );
  const startRoom = explicitStartRoom || (restoredSessionMatches ? savedSession.current!.roomCode : '');
  const savedPrefs = useRef<StoredControllerPrefs>(loadStoredPrefs());
  const clientReconnectIdRef = useRef<string>(getOrCreateClientReconnectId());

  const [roomInput, setRoomInput] = useState<string>(startRoom);
  const [qrScanOpen, setQrScanOpen] = useState<boolean>(false);
  const [qrScanError, setQrScanError] = useState<string | null>(null);
  const qrVideoRef = useRef<HTMLVideoElement | null>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [connectedRoomCode, setConnectedRoomCode] = useState<string>('');
  const [connState, setConnState] = useState<ConnState>('idle');
  const [statusMsg, setStatusMsg] = useState<string>(
    startRoom ? `Connecting to room ${startRoom}…` : 'Enter 4-letter room code to join',
  );
  const [slotError, setSlotError] = useState<string | null>(null);
  const [roomDeletedNotice, setRoomDeletedNotice] = useState<string | null>(null);
  const [repairDismissedLocally, setRepairDismissedLocally] = useState<boolean>(false);
  const [modeSwitchedNotice, setModeSwitchedNotice] = useState<{
    newMode: GameMode;
    message: string;
  } | null>(null);
  const [pendingTransfer, setPendingTransfer] = useState<HostTransferPacket | null>(null);
  const [outcomeModal, setOutcomeModal] = useState<{
    outcome: 'win' | 'lose' | 'champion';
    hasNextRoom?: boolean;
    myTeamName?: string;
    homeTeam?: string;
    awayTeam?: string;
    scoreHome?: number;
    scoreAway?: number;
    matchLabel?: string;
    nextRoomLabel?: string;
    opponentAlreadyHere?: boolean;
    subtitle?: string;
    highlightMatchId?: string;
    destMatchId?: string;
    bracket: OutcomeBracketNode[];
  } | null>(null);
  const outcomeModalRef = useRef<typeof outcomeModal>(null);
  outcomeModalRef.current = outcomeModal;
  const metaRecoveryTimerRef = useRef<number | null>(null);
  const [transferCountdown, setTransferCountdown] = useState<number | null>(null);
  const [transferringInfo, setTransferringInfo] = useState<{
    targetRoomCode: string;
    bannerText: string;
  } | null>(null);
  const [transferBanner, setTransferBanner] = useState<string | null>(null);
  const [opponentArrivedToast, setOpponentArrivedToast] = useState<boolean>(false);
  const [eliminatedInfo, setEliminatedInfo] = useState<{
    message: string;
    spectatorRoomCode?: string;
  } | null>(null);
  const [championPacket, setChampionPacket] = useState<HostChampionPacket | null>(null);
  const [showStandaloneSummary, setShowStandaloneSummary] = useState<boolean>(false);
  const [gameOverDismissed, setGameOverDismissed] = useState<boolean>(false);

  const [isReconnecting, setIsReconnecting] = useState<boolean>(false);
  const [reconnectStatus, setReconnectStatus] = useState<string>('Reconnecting to arena…');
  const [reconnectExhausted, setReconnectExhausted] = useState<boolean>(false);

  const [showLivePitch, setShowLivePitch] = useState<boolean>(true);
  const [frameHud, setFrameHud] = useState<ControllerFrameHud | null>(null);
  const [lobby, setLobby] = useState<LobbySnapshot | null>(null);
  const lobbyRef = useRef<LobbySnapshot | null>(null);
  lobbyRef.current = lobby;
  const liveFrameRef = useRef<SpectatorStateSnapshot | null>(null);
  const lastGameTypeRef = useRef<'soccer' | 'sumo'>(
    restoredSessionMatches && savedSession.current?.gameType === 'sumo' ? 'sumo' : 'soccer',
  );

  // Live Tournament Bracket POV, Waiting-on-Bracket & "It's Your Turn" state
  const [bracketItems, setBracketItems] = useState<SpectatorBracketItem[]>([]);
  const [availableRooms, setAvailableRooms] = useState<SpectatorRoomDirectoryItem[]>([]);
  const [bracketHubContext, setBracketHubContext] = useState<PlayerBracketHubContext | null>(null);
  const [showBracketHub, setShowBracketHub] = useState<boolean>(false);
  const [yourTurnNotice, setYourTurnNotice] = useState<YourTurnNotice | null>(null);
  const [fixSetupOpen, setFixSetupOpen] = useState<boolean>(false);
  const [justEnteredTurnRoom, setJustEnteredTurnRoom] = useState<boolean>(false);

  const bracketItemsRef = useRef<SpectatorBracketItem[]>(bracketItems);
  bracketItemsRef.current = bracketItems;
  const bracketHubContextRef = useRef<PlayerBracketHubContext | null>(bracketHubContext);
  bracketHubContextRef.current = bracketHubContext;
  const showBracketHubRef = useRef<boolean>(showBracketHub);
  showBracketHubRef.current = showBracketHub;
  const yourTurnNoticeRef = useRef<YourTurnNotice | null>(yourTurnNotice);
  yourTurnNoticeRef.current = yourTurnNotice;
  const silentBracketBgRef = useRef<boolean>(false);
  const yourTurnTriggeredRef = useRef<boolean>(false);
  const bracketRevealUntilRef = useRef<number>(0);
  const silentBracketTransferTimerRef = useRef<number | null>(null);
  const opponentAlreadyHereTimerRef = useRef<number | null>(null);
  const pendingNextRoomConnectRef = useRef<{
    roomCode: string;
    targetSlot: PlayerSlot;
    targetMode: GameMode;
    targetSide: TeamSide;
  } | null>(null);
  const finishedMatchIdsRef = useRef<Set<string>>(new Set());
  const deadRoomCodesRef = useRef<Set<string>>(new Set());
  const lastAdvancedTargetRef = useRef<{
    matchId?: string;
    roomCode: string;
    at: number;
  } | null>(null);
  const [phoneHistoryOpen, setPhoneHistoryOpen] = useState<boolean>(false);

  // Player selection & customization persisted via localStorage
  const [selectedSlot, setSelectedSlot] = useState<PlayerSlot>(() => {
    if (restoredSessionMatches && savedSession.current) {
      return savedSession.current.slot;
    }
    if (initial.current.lockedTeam === 'away') {
      if (initial.current.mode === '5v5-cpu') return 'p6';
      if (initial.current.mode === '3v3-cpu') return 'p4';
      if (initial.current.mode === '2v2-cpu') return 'p3';
      return 'p2';
    }
    return 'p1';
  });
  const [playerName, setPlayerName] = useState<string>(() => {
    if (restoredSessionMatches && typeof savedSession.current?.playerName === 'string' && savedSession.current.playerName.trim()) {
      return savedSession.current.playerName.slice(0, 12);
    }
    return typeof savedPrefs.current.playerName === 'string'
      ? savedPrefs.current.playerName.slice(0, 12)
      : '';
  });
  const isSlotBrokenRemote = Boolean(lobby?.brokenSlots?.[selectedSlot]);
  useEffect(() => {
    void preloadRepairRobotGlb();
  }, []);
  useEffect(() => {
    if (!isSlotBrokenRemote && repairDismissedLocally) {
      setRepairDismissedLocally(false);
    }
  }, [isSlotBrokenRemote, repairDismissedLocally]);
  const [lockedTeam, setLockedTeam] = useState<TeamSide | null>(initial.current.lockedTeam);
  const lockedTeamRef = useRef<TeamSide | null>(lockedTeam);
  lockedTeamRef.current = lockedTeam;
  const [editingLockedTeamName, setEditingLockedTeamName] = useState<boolean>(false);
  const sanitizeGroupName = (raw?: string | null): string => {
    const clean = (raw || '').trim().toUpperCase().slice(0, 14);
    if (
      !clean ||
      clean === 'TBD' ||
      clean === 'WAITING' ||
      clean === 'HOME' ||
      clean === 'AWAY' ||
      clean === 'BYE'
    ) {
      return '';
    }
    return (raw || '').trim().slice(0, 14);
  };
  const [groupName, setGroupName] = useState<string>(() =>
    sanitizeGroupName(initial.current.qrTeamName) ||
    (restoredSessionMatches && typeof savedSession.current?.teamName === 'string'
      ? sanitizeGroupName(savedSession.current.teamName)
      : '') ||
    (typeof savedPrefs.current.teamName === 'string'
      ? sanitizeGroupName(savedPrefs.current.teamName)
      : ''),
  );

  const initialDefaults = getSlotDefaultColors('p1', initial.current.mode);
  const [bodyColor, setBodyColor] = useState<RobotColor>(() =>
    restoredSessionMatches && typeof savedSession.current?.bodyColor === 'string'
      ? resolveRobotHex(savedSession.current.bodyColor)
      : savedPrefs.current.hasCustomColor !== false && typeof savedPrefs.current.bodyColor === 'string'
        ? resolveRobotHex(savedPrefs.current.bodyColor)
        : initialDefaults.bodyColor,
  );
  const [armColor, setArmColor] = useState<RobotColor>(() =>
    restoredSessionMatches && typeof savedSession.current?.armColor === 'string'
      ? resolveRobotHex(savedSession.current.armColor)
      : savedPrefs.current.hasCustomColor !== false && typeof savedPrefs.current.armColor === 'string'
        ? resolveRobotHex(savedPrefs.current.armColor)
        : initialDefaults.armColor,
  );
  const [hasCustomColor, setHasCustomColor] = useState<boolean>(() =>
    Boolean(savedPrefs.current.hasCustomColor),
  );
  const hasCustomColorRef = useRef<boolean>(hasCustomColor);
  hasCustomColorRef.current = hasCustomColor;
  const [activeWheel, setActiveWheel] = useState<'body' | 'arm' | null>(null);

  // Controller choice & settings (loaded from localStorage or auto-detected)
  const [controlStyle, setControlStyle] = useState<ControlStyle>(() => {
    const saved = savedPrefs.current.controlStyle;
    if (saved === 'erovoutika' || saved === 'joystick' || saved === 'keyboard') return saved;
    return getDefaultControlStyle();
  });
  const [pressedKeys, setPressedKeys] = useState<Record<string, boolean>>({});
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [liveBracketModalOpen, setLiveBracketModalOpen] = useState(false);
  type PhoneVsOverlayData = Pick<
    VersusFaceOffOverlayProps,
    | 'bannerLabel'
    | 'stakesSubline'
    | 'homeTeam'
    | 'awayTeam'
    | 'homePlayerName'
    | 'awayPlayerName'
    | 'homeBodyColor'
    | 'homeArmColor'
    | 'awayBodyColor'
    | 'awayArmColor'
  > & { key: string };
  const [phoneVsOverlay, setPhoneVsOverlay] = useState<PhoneVsOverlayData | null>(null);
  const shownPhoneVsKeysRef = useRef<Set<string>>(new Set());
  const prevPhoneTourneyStartedRef = useRef<boolean | undefined>(undefined);
  const pendingPhoneVsStartRef = useRef<boolean>(false);
  const [slotSwitcherOpen, setSlotSwitcherOpen] = useState(false);
  const switchingSlotRef = useRef(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [steerSensitivity, setSteerSensitivity] = useState<number>(() => {
    const s = savedPrefs.current.steerSensitivity;
    return typeof s === 'number' && Number.isFinite(s) ? Math.max(0.6, Math.min(1.4, s)) : 1.0;
  });
  const [invertSteer, setInvertSteer] = useState<boolean>(() =>
    Boolean(savedPrefs.current.invertSteer),
  );
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(() =>
    savedPrefs.current.hapticsEnabled !== undefined ? Boolean(savedPrefs.current.hapticsEnabled) : true,
  );
  // Phone audio rule: stay SILENT when connected PC/Laptop screen has sound ON;
  // automatically play sounds on Phone ONLY when the connected PC/Laptop screen is MUTED!
  const [phoneAudioManualMute, setPhoneAudioManualMute] = useState<boolean>(false);
  const hapticSupport = useMemo(() => getDeviceHapticSupport(), []);
  const [isReady, setIsReady] = useState<boolean>(false);
  const isReadyRef = useRef<boolean>(false);
  isReadyRef.current = isReady;

  const [speedPreset, setSpeedPreset] = useState<SpeedPreset>(() =>
    speedLevelToPreset(savedPrefs.current.speedLevel),
  );
  const [boostHeld, setBoostHeld] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      msFullscreenElement?: Element | null;
    };
    return Boolean(
      doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement,
    );
  });
  const [iosFullscreenHint, setIosFullscreenHint] = useState<string | null>(null);
  const userExitedFsRef = useRef(false);
  const [liveViewport, setLiveViewport] = useState<{ w: number; h: number; top: number; left: number } | null>(() => {
    if (typeof window === 'undefined') return null;
    const vv = window.visualViewport;
    return {
      w: Math.round(vv ? vv.width : window.innerWidth),
      h: Math.round(vv ? vv.height : window.innerHeight),
      top: Math.round(vv ? vv.offsetTop : 0),
      left: Math.round(vv ? vv.offsetLeft : 0),
    };
  });
  const iosHintTimerRef = useRef<number | null>(null);
  const [isPortrait, setIsPortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    return vh > vw;
  });
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    return (vh <= 440 && vw > vh) || vh <= 690;
  });

  // Dual E-Robot split pad visuals (direct GPU DOM refs = ZERO 120Hz React re-renders while driving!)
  const [leftActive, setLeftActive] = useState(false);
  const [rightActive, setRightActive] = useState(false);
  const leftKnobElRef = useRef<HTMLDivElement | null>(null);
  const rightKnobElRef = useRef<HTMLDivElement | null>(null);
  const leftPadRectRef = useRef<DOMRect | null>(null);
  const rightPadRectRef = useRef<DOMRect | null>(null);

  // Single 360° Mobile Legends-style dynamic floating Joystick visuals (zero re-render DOM refs!)
  const [joyActive, setJoyActive] = useState(false);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyRingElRef = useRef<HTMLDivElement | null>(null);
  const joyKnobElRef = useRef<HTMLDivElement | null>(null);
  const joyPadRectRef = useRef<DOMRect | null>(null);

  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const audioUnlockedRef = useRef<boolean>(false);
  const connStateRef = useRef<ConnState>(connState);
  connStateRef.current = connState;
  const connectedRoomCodeRef = useRef<string>(connectedRoomCode);
  connectedRoomCodeRef.current = connectedRoomCode;
  const roomInputRef = useRef(roomInput);
  roomInputRef.current = roomInput;
  const joinedOnceRef = useRef(false);
  const manualDisconnectRef = useRef(false);
  const roomDeletedHandledRef = useRef(false);
  const steerSensitivityRef = useRef(steerSensitivity);
  steerSensitivityRef.current = steerSensitivity;
  const invertSteerRef = useRef(invertSteer);
  invertSteerRef.current = invertSteer;
  const hapticsRef = useRef(hapticsEnabled);
  hapticsRef.current = hapticsEnabled;
  const controlStyleRef = useRef<ControlStyle>(controlStyle);
  controlStyleRef.current = controlStyle;
  const speedPresetRef = useRef<SpeedPreset>(speedPreset);
  speedPresetRef.current = speedPreset;
  const activeModeRef = useRef<GameMode>(
    restoredSessionMatches && savedSession.current?.mode
      ? savedSession.current.mode
      : initial.current.mode,
  );
  const lastLobbyModeRef = useRef<GameMode | null>(null);
  const prevWaitingForOpponentRef = useRef<boolean>(false);

  // StrictMode-safe refs for transfer & auto-reconnect state machines
  const pendingTransferRef = useRef<HostTransferPacket | null>(null);
  const proceedNextMatchRef = useRef<() => void>(() => {});
  const transferInFlightRef = useRef<boolean>(false);
  const transferringRef = useRef<boolean>(false);
  transferringRef.current = Boolean(transferringInfo);
  const isReconnectingRef = useRef<boolean>(false);
  isReconnectingRef.current = isReconnecting;
  const isAutoRejoinRef = useRef<boolean>(false);
  const slotTakenRetryCountRef = useRef<number>(0);
  const slotTakenRetryTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const silentSwitchTimerRef = useRef<number | null>(null);
  const silentSwitchFallbackTimerRef = useRef<number | null>(null);
  const opponentToastTimerRef = useRef<number | null>(null);
  const transferBannerTimerRef = useRef<number | null>(null);
  const connectSessionIdRef = useRef<number>(0);

  const prevEventsRef = useRef<{
    initialized: boolean;
    roomCode: string;
    countdownInt: number;
    startFlash: boolean;
    scoreHome: number;
    scoreAway: number;
    overtime: boolean;
    deadlockCount: 1 | 2 | 3 | null;
    phase: MatchPhase;
  }>({
    initialized: false,
    roomCode: '',
    countdownInt: 0,
    startFlash: false,
    scoreHome: 0,
    scoreAway: 0,
    overtime: false,
    deadlockCount: null,
    phase: 'READY',
  });

  const profileRef = useRef<{
    slot: PlayerSlot;
    playerName: string;
    teamName?: string;
    bodyColor: RobotColor;
    armColor: RobotColor;
  }>({
    slot: selectedSlot,
    playerName,
    teamName: sanitizeGroupName(groupName) || undefined,
    bodyColor,
    armColor,
  });
  profileRef.current = {
    slot: selectedSlot,
    playerName,
    teamName: sanitizeGroupName(groupName).toUpperCase() || undefined,
    bodyColor,
    armColor,
  };

  const clientRef = useRef<PhoneControllerClient | null>(null);
  const leftPadRef = useRef<HTMLDivElement>(null);
  const rightPadRef = useRef<HTMLDivElement>(null);
  const joyPadRef = useRef<HTMLDivElement>(null);
  const boostBtnRef = useRef<HTMLButtonElement>(null);
  const leftPointerRef = useRef<number | null>(null);
  const rightPointerRef = useRef<number | null>(null);
  const leftTouchIdRef = useRef<number | null>(null);
  const rightTouchIdRef = useRef<number | null>(null);
  const joyTouchIdRef = useRef<number | null>(null);
  const boostTouchIdsRef = useRef<Set<number>>(new Set());
  const leftOriginYRef = useRef<number | null>(null);
  const rightOriginXRef = useRef<number | null>(null);
  const joyPointerRef = useRef<number | null>(null);
  const boostPointerRef = useRef<number | null>(null);
  const boostHeldRef = useRef<boolean>(false);
  boostHeldRef.current = boostHeld;
  const [boostEnergy, setBoostEnergy] = useState<number>(100);
  const boostEnergyRef = useRef<number>(100);
  const boostBarFillRef = useRef<HTMLDivElement | null>(null);
  const boostLabelRef = useRef<HTMLSpanElement | null>(null);

  const driveRef = useRef<{
    throttle: number;
    turn: number;
    leftHeld: boolean;
    rightHeld: boolean;
    joyHeld: boolean;
  }>({
    throttle: 0,
    turn: 0,
    leftHeld: false,
    rightHeld: false,
    joyHeld: false,
  });
  const lastSendAtRef = useRef<number>(0);

  const effectiveSpeedLevel = boostHeld ? BOOST_SPEED_LEVEL : SPEED_PRESET_LEVEL[speedPreset];
  const effectiveSpeedRef = useRef(effectiveSpeedLevel);
  effectiveSpeedRef.current = effectiveSpeedLevel;

  const activeMode: GameMode = lobby?.mode ?? activeModeRef.current;
  activeModeRef.current = activeMode;
  const effectiveMatchPhase: MatchPhase =
    lobby?.tournamentStarted === false
      ? 'READY'
      : frameHud?.phase ?? lobby?.matchPhase ?? 'READY';
  const effectiveMatchPhaseRef = useRef<MatchPhase>(effectiveMatchPhase);
  effectiveMatchPhaseRef.current = effectiveMatchPhase;

  useEffect(() => {
    const prevStarted = prevPhoneTourneyStartedRef.current;
    prevPhoneTourneyStartedRef.current = lobby?.tournamentStarted;
    if (lobby?.tournamentStarted === false) {
      setIsReady(false);
      isReadyRef.current = false;
      pendingPhoneVsStartRef.current = false;
      shownPhoneVsKeysRef.current.clear();
      setPhoneVsOverlay(null);
    } else if (lobby?.tournamentStarted === true && prevStarted === false) {
      pendingPhoneVsStartRef.current = true;
    }
  }, [lobby?.tournamentStarted]);

  useEffect(() => {
    if (connState !== 'connected') return;
    if (lobby?.tournamentStarted !== true) return;
    const cd = lobby?.tournamentCountdown;
    if (cd !== null && cd !== undefined && cd > 0) return;
    if (
      settingsOpen ||
      outcomeModal ||
      outcomeModalRef.current ||
      pendingNextRoomConnectRef.current ||
      isReconnecting ||
      showBracketHub ||
      liveBracketModalOpen
    ) {
      return;
    }
    const isReadyOrSumoPos =
      effectiveMatchPhase === 'READY' ||
      frameHud?.sumoPhase === 'READY' ||
      frameHud?.sumoPhase === 'POSITIONING';
    if (!isReadyOrSumoPos) return;
    if (lobby?.waitingForOpponent) return;

    const homeTeam = (lobby?.teamNames?.home || frameHud?.teamNames?.home || '').trim();
    const awayTeam = (lobby?.teamNames?.away || frameHud?.teamNames?.away || '').trim();
    const homePaired = !isTeamTbd(homeTeam) && homeTeam.toUpperCase() !== 'BYE';
    const awayPaired = !isTeamTbd(awayTeam) && awayTeam.toUpperCase() !== 'BYE';
    if (!homePaired || !awayPaired) return;

    const roomKey = (connectedRoomCode || roomInput || 'ROOM').trim().toUpperCase();
    const vsKey = `${roomKey}:${homeTeam.toUpperCase()}:${awayTeam.toUpperCase()}`;
    if (shownPhoneVsKeysRef.current.has(vsKey)) return;
    shownPhoneVsKeysRef.current.add(vsKey);

    const isStartTrigger = pendingPhoneVsStartRef.current || cd === 0;
    pendingPhoneVsStartRef.current = false;
    const bannerLabel = isStartTrigger
      ? 'TOURNAMENT STARTED'
      : (lobby?.matchTitle || lobby?.roomLabel || 'NEXT BATTLE').toUpperCase();
    const stakesSubline = isStartTrigger
      ? lobby?.matchTitle || lobby?.matchStakes || lobby?.roomLabel || 'TOURNAMENT MATCH'
      : lobby?.matchStakes || lobby?.roomLabel || undefined;

    const myIsHome = isHomeSlot(selectedSlot, activeMode);
    const homePrimarySlot: PlayerSlot = 'p1';
    const awayPrimarySlot: PlayerSlot =
      activeMode === '5v5-cpu'
        ? 'p6'
        : activeMode === '3v3-cpu'
          ? 'p4'
          : activeMode === '2v2-cpu'
            ? 'p3'
            : 'p2';
    const homeSlotInfo = lobby?.slots?.[homePrimarySlot];
    const awaySlotInfo = lobby?.slots?.[awayPrimarySlot];
    const frameRobots = liveFrameRef.current?.robots;
    const homeFrameBot = frameRobots?.find((r) => r.slot === homePrimarySlot);
    const awayFrameBot = frameRobots?.find((r) => r.slot === awayPrimarySlot);

    const resolvedHomeBody = myIsHome
      ? resolveRobotHex(bodyColor)
      : homeSlotInfo?.bodyColor
        ? resolveRobotHex(homeSlotInfo.bodyColor)
        : homeFrameBot?.color
          ? resolveRobotHex(homeFrameBot.color)
          : '#F05A1A';
    const resolvedHomeArm = myIsHome
      ? resolveRobotHex(armColor)
      : homeSlotInfo?.armColor
        ? resolveRobotHex(homeSlotInfo.armColor)
        : homeFrameBot?.armColor
          ? resolveRobotHex(homeFrameBot.armColor)
          : '#F8FAFC';
    const resolvedAwayBody = !myIsHome
      ? resolveRobotHex(bodyColor)
      : awaySlotInfo?.bodyColor
        ? resolveRobotHex(awaySlotInfo.bodyColor)
        : awayFrameBot?.color
          ? resolveRobotHex(awayFrameBot.color)
          : '#0EA5E9';
    const resolvedAwayArm = !myIsHome
      ? resolveRobotHex(armColor)
      : awaySlotInfo?.armColor
        ? resolveRobotHex(awaySlotInfo.armColor)
        : awayFrameBot?.armColor
          ? resolveRobotHex(awayFrameBot.armColor)
          : '#F8FAFC';

    const myCleanName = playerName.trim();
    const resolvedHomePlayer = myIsHome
      ? myCleanName || homeSlotInfo?.playerName || homeTeam
      : homeSlotInfo?.playerName || homeFrameBot?.playerName || homeTeam;
    const resolvedAwayPlayer = !myIsHome
      ? myCleanName || awaySlotInfo?.playerName || awayTeam
      : awaySlotInfo?.playerName || awayFrameBot?.playerName || awayTeam;

    setIsReady(false);
    isReadyRef.current = false;
    setPhoneVsOverlay({
      key: vsKey,
      bannerLabel,
      stakesSubline,
      homeTeam,
      awayTeam,
      homePlayerName: resolvedHomePlayer,
      awayPlayerName: resolvedAwayPlayer,
      homeBodyColor: resolvedHomeBody,
      homeArmColor: resolvedHomeArm,
      awayBodyColor: resolvedAwayBody,
      awayArmColor: resolvedAwayArm,
    });
  }, [
    connState,
    lobby?.tournamentStarted,
    lobby?.tournamentCountdown,
    lobby?.waitingForOpponent,
    lobby?.teamNames?.home,
    lobby?.teamNames?.away,
    lobby?.matchTitle,
    lobby?.matchStakes,
    lobby?.roomLabel,
    lobby?.slots,
    frameHud?.teamNames?.home,
    frameHud?.teamNames?.away,
    frameHud?.sumoPhase,
    effectiveMatchPhase,
    settingsOpen,
    outcomeModal,
    isReconnecting,
    showBracketHub,
    liveBracketModalOpen,
    connectedRoomCode,
    roomInput,
    selectedSlot,
    activeMode,
    bodyColor,
    armColor,
    playerName,
  ]);

  const canPlayerPause = lobby?.allowPlayerPause !== false;
  const canPlayerPauseRef = useRef<boolean>(canPlayerPause);
  canPlayerPauseRef.current = canPlayerPause;

  const homeTeamLabel =
    lobby?.teamNames.home ||
    frameHud?.teamNames.home ||
    (activeMode === '5v5-cpu' || activeMode === '3v3-cpu' || activeMode === '2v2-cpu'
      ? 'BLUE TEAM'
      : 'ORANGE');
  const awayTeamLabel =
    lobby?.teamNames.away ||
    frameHud?.teamNames.away ||
    (activeMode === '5v5-cpu' || activeMode === '3v3-cpu' || activeMode === '2v2-cpu'
      ? 'ORANGE TEAM'
      : 'BLUE');

  const bodyHex = resolveRobotHex(bodyColor);
  const armHex = resolveRobotHex(armColor);
  const bodyInk = getContrastTextColor(bodyHex);
  const armInk = getContrastTextColor(armHex);
  const displayPlayerName = playerName.trim() || `PLAYER ${selectedSlot.slice(1)}`;

  const cleanGroupForProfile = (raw: string): string | undefined => {
    const clean = raw.trim().toUpperCase().slice(0, 14);
    if (
      !clean ||
      clean === 'TBD' ||
      clean === 'WAITING' ||
      clean === 'HOME' ||
      clean === 'AWAY' ||
      clean === 'BYE'
    ) {
      return undefined;
    }
    return clean;
  };

  // Persist player preferences to localStorage whenever they change
  useEffect(() => {
    saveStoredPrefs({
      playerName,
      teamName: cleanGroupForProfile(groupName) ?? '',
      bodyColor: bodyHex,
      armColor: armHex,
      hasCustomColor,
      controlStyle,
      steerSensitivity,
      invertSteer,
      speedLevel: SPEED_PRESET_LEVEL[speedPreset],
      hapticsEnabled,
    });
  }, [
    playerName,
    groupName,
    bodyHex,
    armHex,
    hasCustomColor,
    controlStyle,
    steerSensitivity,
    invertSteer,
    speedPreset,
    hapticsEnabled,
  ]);

  const unlockAudioOnce = useCallback(() => {
    if (!audioUnlockedRef.current) {
      audioUnlockedRef.current = true;
      unlockAudio();
    }
  }, []);

  const fireHaptic = useCallback((pattern: HapticPattern) => {
    if (!hapticsRef.current) return;
    triggerHaptic(pattern);
  }, []);

  // Smart Phone Audio Routing:
  // Silent by default on Phone! Unmutes automatically ONLY when connected to a PC/Laptop screen
  // that is currently MUTED (Tournament, 1v1, 1vCPU — Soccer, Sumo & MazeBot), unless manually silenced.
  const hostScreenMuted = useMemo(() => {
    if (connState !== 'connected' || !lobby) return false;
    const mode = lobby.mode ?? '2p-1v1';
    const side: 'home' | 'away' | null = !selectedSlot
      ? null
      : selectedSlot === 'p1' ||
          (mode === '2v2-cpu' && selectedSlot === 'p2') ||
          (mode === '3v3-cpu' && (selectedSlot === 'p2' || selectedSlot === 'p3')) ||
          (mode === '5v5-cpu' &&
            (selectedSlot === 'p2' ||
              selectedSlot === 'p3' ||
              selectedSlot === 'p4' ||
              selectedSlot === 'p5'))
        ? 'home'
        : 'away';
    if (side && lobby.screenMutedBySide && typeof lobby.screenMutedBySide[side] === 'boolean') {
      return Boolean(lobby.screenMutedBySide[side]);
    }
    return lobby.screenMuted === true;
  }, [connState, lobby, selectedSlot]);

  const effectivePhoneMuted = phoneAudioManualMute || !hostScreenMuted;

  useEffect(() => {
    setRuntimeSoundMutedOverride(effectivePhoneMuted);
    return () => {
      setRuntimeSoundMutedOverride(null);
    };
  }, [effectivePhoneMuted]);

  const clearPendingTimers = useCallback(() => {
    if (slotTakenRetryTimerRef.current !== null) {
      window.clearTimeout(slotTakenRetryTimerRef.current);
      slotTakenRetryTimerRef.current = null;
    }
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (silentSwitchTimerRef.current !== null) {
      window.clearTimeout(silentSwitchTimerRef.current);
      silentSwitchTimerRef.current = null;
    }
    if (silentSwitchFallbackTimerRef.current !== null) {
      window.clearTimeout(silentSwitchFallbackTimerRef.current);
      silentSwitchFallbackTimerRef.current = null;
    }
    if (metaRecoveryTimerRef.current !== null) {
      window.clearTimeout(metaRecoveryTimerRef.current);
      metaRecoveryTimerRef.current = null;
    }
  }, []);

  const clearBracketTimers = useCallback(() => {
    if (silentBracketTransferTimerRef.current !== null) {
      window.clearTimeout(silentBracketTransferTimerRef.current);
      silentBracketTransferTimerRef.current = null;
    }
    if (opponentAlreadyHereTimerRef.current !== null) {
      window.clearTimeout(opponentAlreadyHereTimerRef.current);
      opponentAlreadyHereTimerRef.current = null;
    }
  }, []);

  const resetEventTrackers = useCallback(() => {
    prevEventsRef.current = {
      initialized: false,
      roomCode: '',
      countdownInt: 0,
      startFlash: false,
      scoreHome: 0,
      scoreAway: 0,
      overtime: false,
      deadlockCount: null,
      phase: 'READY',
    };
    prevWaitingForOpponentRef.current = false;
    setFrameHud(null);
    setOpponentArrivedToast(false);
    setShowStandaloneSummary(false);
    setGameOverDismissed(false);
  }, []);

  useEffect(() => {
    const onResize = () => {
      const vv = window.visualViewport;
      const vw = Math.round(vv ? vv.width : window.innerWidth);
      const vh = Math.round(vv ? vv.height : window.innerHeight);
      const portrait = vh > vw;
      setIsPortrait(portrait);
      setIsCompactViewport((!portrait && vh <= 440) || vh <= 690);
      setLiveViewport({
        w: vw,
        h: vh,
        top: Math.round(vv ? vv.offsetTop : 0),
        left: Math.round(vv ? vv.offsetLeft : 0),
      });
    };
    const onFsChange = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        msFullscreenElement?: Element | null;
      };
      // Never re-open a blocking fullscreen modal when fullscreen exits!
      const activeFs = Boolean(
        doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement,
      );
      setIsFullscreen(activeFs);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('scroll', onResize);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange as EventListener);
    document.addEventListener('msfullscreenchange', onFsChange as EventListener);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('scroll', onResize);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange as EventListener);
      document.removeEventListener('msfullscreenchange', onFsChange as EventListener);
    };
  }, []);

  const acquireWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // ignore if unsupported
    }
  }, []);

  const requestLandscapeFullscreen = useCallback(async () => {
    void acquireWakeLock();
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
      msRequestFullscreen?: () => Promise<void> | void;
    };
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      msFullscreenElement?: Element | null;
    };
    let enteredNativeFs = false;
    try {
      const alreadyFs = Boolean(
        doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement,
      );
      if (!alreadyFs) {
        if (typeof docEl.requestFullscreen === 'function') {
          await docEl.requestFullscreen({ navigationUI: 'hide' });
          enteredNativeFs = true;
        } else if (typeof docEl.webkitRequestFullscreen === 'function') {
          await docEl.webkitRequestFullscreen();
          enteredNativeFs = true;
        } else if (typeof docEl.msRequestFullscreen === 'function') {
          await docEl.msRequestFullscreen();
          enteredNativeFs = true;
        }
      } else {
        enteredNativeFs = true;
      }
    } catch {
      // iOS Safari blocks/omits Fullscreen API on iPhone — fall back to immersive viewport mode
    }
    if (enteredNativeFs) {
      setIsFullscreen(true);
    }
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // ignore
    }
    // Collapse mobile Safari toolbar if native fullscreen wasn't supported
    if (!enteredNativeFs) {
      try {
        window.scrollTo(0, 1);
      } catch {
        // ignore
      }
    }
    return enteredNativeFs;
  }, [acquireWakeLock]);

  const policy = lobby?.controlPolicy;
  const isTournamentPolicy = policy !== undefined;
  const policyLockedStyle: 'joystick' | 'erovoutika' | null =
    policy === 'joystick' ? 'joystick' : policy === 'erovoutika' ? 'erovoutika' : null;

  useEffect(() => {
    if (policyLockedStyle && controlStyle !== policyLockedStyle) {
      setControlStyle(policyLockedStyle);
    } else if (isTournamentPolicy && controlStyle === 'keyboard') {
      setControlStyle('erovoutika');
    }
  }, [policyLockedStyle, isTournamentPolicy, controlStyle]);

  // Keep the active controller shell mounted continuously across match end -> cinematic bracket -> next room
  // so fullscreen & fixed viewport lock NEVER tear down or bounce back to Setup!
  const keepControllerShell =
    connState === 'connected' ||
    Boolean(transferringInfo) ||
    isReconnecting ||
    Boolean(championPacket) ||
    Boolean(eliminatedInfo) ||
    Boolean(outcomeModal) ||
    phoneHistoryOpen ||
    showBracketHub;

  useEffect(() => {
    if (!keepControllerShell) return;
    const onVisChange = () => {
      if (!document.hidden) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [acquireWakeLock, keepControllerShell]);

  // Lock body scroll/bounce while controller shell is active (stops iOS Safari rubber-band & pull-to-refresh)
  // AND preserve fullscreen seamlessly across match end -> bracket transition -> next room!
  useEffect(() => {
    if (!keepControllerShell) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevBodyPosition = body.style.position;
    const prevBodyInset = body.style.inset;
    const prevBodyTouch = body.style.touchAction;

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    body.style.position = 'fixed';
    body.style.inset = '0';
    body.style.touchAction = 'none';

    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
      msRequestFullscreen?: () => Promise<void> | void;
    };
    const hasNativeFs =
      typeof docEl.requestFullscreen === 'function' ||
      typeof docEl.webkitRequestFullscreen === 'function' ||
      typeof docEl.msRequestFullscreen === 'function';

    // On iOS/iPadOS where native Fullscreen API is absent, immediately maximize immersive space
    if (!hasNativeFs && !userExitedFsRef.current) {
      setIsFullscreen(true);
      try {
        window.scrollTo(0, 1);
      } catch {
        // ignore
      }
    }

    const onFirstGesture = () => {
      if (!hasNativeFs || userExitedFsRef.current) return;
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        msFullscreenElement?: Element | null;
      };
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement && !doc.msFullscreenElement) {
        void requestLandscapeFullscreen();
      }
    };
    if (hasNativeFs) {
      window.addEventListener('click', onFirstGesture, { passive: true });
      window.addEventListener('touchend', onFirstGesture, { passive: true });
    }

    return () => {
      if (hasNativeFs) {
        window.removeEventListener('click', onFirstGesture);
        window.removeEventListener('touchend', onFirstGesture);
      }
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      body.style.position = prevBodyPosition;
      body.style.inset = prevBodyInset;
      body.style.touchAction = prevBodyTouch;
    };
  }, [keepControllerShell, requestLandscapeFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    unlockAudioOnce();
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const activeFsEl = doc.fullscreenElement || doc.webkitFullscreenElement;
    if (activeFsEl) {
      userExitedFsRef.current = true;
      try {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // ignore
      }
      setIsFullscreen(false);
      return;
    }

    userExitedFsRef.current = false;
    const enteredNative = await requestLandscapeFullscreen();
    if (!enteredNative) {
      // iPhone Safari fallback: toggle compact immersive mode + show quick Safari toolbar tip
      setIsFullscreen((prev) => {
        const next = !prev;
        userExitedFsRef.current = !next;
        if (next) {
          const isInAppWebView = /FBAN|FBAV|Instagram|Line|MicroMessenger|wv/i.test(
            navigator.userAgent,
          );
          setIosFullscreenHint(
            isInAppWebView
              ? 'In-App Browser blocks fullscreen · Open in Chrome/Safari or Add to Home Screen.'
              : 'Immersive Mode ON · For edge-to-edge in Safari, tap "aA" → Hide Toolbar or Add to Home Screen.',
          );
          if (iosHintTimerRef.current !== null) {
            window.clearTimeout(iosHintTimerRef.current);
          }
          iosHintTimerRef.current = window.setTimeout(() => {
            setIosFullscreenHint(null);
            iosHintTimerRef.current = null;
          }, 4500);
        } else {
          setIosFullscreenHint(null);
        }
        return next;
      });
    }
  }, [requestLandscapeFullscreen, unlockAudioOnce]);

  const resetAllPads = useCallback(() => {
    leftPointerRef.current = null;
    rightPointerRef.current = null;
    leftOriginYRef.current = null;
    rightOriginXRef.current = null;
    joyPointerRef.current = null;
    boostPointerRef.current = null;
    boostHeldRef.current = false;
    effectiveSpeedRef.current = SPEED_PRESET_LEVEL[speedPresetRef.current];
    setLeftActive(false);
    setRightActive(false);
    setJoyActive(false);
    if (leftKnobElRef.current) leftKnobElRef.current.style.transform = 'translate3d(0, 0px, 0)';
    if (rightKnobElRef.current) rightKnobElRef.current.style.transform = 'translate3d(0px, 0, 0)';
    if (joyKnobElRef.current) joyKnobElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    if (joyRingElRef.current) {
      joyRingElRef.current.style.left = '50%';
      joyRingElRef.current.style.top = '50%';
    }
    setBoostHeld(false);
    driveRef.current = { throttle: 0, turn: 0, leftHeld: false, rightHeld: false, joyHeld: false };
  }, []);

  const lastDriveSigRef = useRef<string>('');
  const emitDrive = useCallback((force = false) => {
    if (connStateRef.current !== 'connected') return;
    const now = performance.now();
    if (force || now - lastSendAtRef.current >= 16) {
      // Strictly freeze robot during PAUSED or 3 · 2 · 1 countdown (both Tournament Start & Match Kickoff)!
      const isFrozen =
        effectiveMatchPhaseRef.current === 'PAUSED' ||
        effectiveMatchPhaseRef.current === 'COUNTDOWN' ||
        (lobbyRef.current?.tournamentCountdown !== null &&
          lobbyRef.current?.tournamentCountdown !== undefined &&
          lobbyRef.current.tournamentCountdown > 0);
      if (isFrozen) {
        const frozenSig = `0|0|${effectiveSpeedRef.current}|0|car`;
        if (!force && frozenSig === lastDriveSigRef.current && now - lastSendAtRef.current < 250) {
          return;
        }
        lastSendAtRef.current = now;
        lastDriveSigRef.current = frozenSig;
        clientRef.current?.sendDrive(0, 0, effectiveSpeedRef.current, false, 'car');
        return;
      }
      const d = driveRef.current;
      const boosting = boostHeldRef.current && boostEnergyRef.current > 0.5;
      const isJoystick = controlStyleRef.current === 'joystick';
      let driveControlMode: ControlMode = isJoystick ? 'arcade' : 'car';

      let outThrottle = d.throttle;
      let outTurn = d.turn;
      const joyMag = Math.hypot(d.throttle, d.turn);

      // Neutral Boost handling:
      // In Joystick mode with neutral stick (joyMag < 0.05), switch to 'car' straight-forward boost
      // so the robot dashes cleanly forward without EVER spinning in circles under Chase POV!
      // In Erovoutika / Keyboard mode without throttle held, drive straight forward while preserving steering.
      if (boosting && isJoystick && joyMag < 0.05) {
        driveControlMode = 'car';
        outThrottle = 1;
        outTurn = 0;
      } else if (boosting && !isJoystick && Math.abs(d.throttle) < 0.05 && !d.leftHeld) {
        outThrottle = 1;
      }

      const active =
        boosting ||
        d.leftHeld ||
        d.rightHeld ||
        d.joyHeld ||
        Math.abs(outThrottle) > 0 ||
        Math.abs(outTurn) > 0;

      let finalThrottle = outThrottle;
      let finalTurn = outTurn;

      if (isJoystick && driveControlMode === 'arcade') {
        // Scale 360° joystick response cleanly with steerSensitivity (0.6..1.4) so it is never a dead setting
        const mag = Math.hypot(outThrottle, outTurn);
        if (mag > 0.001) {
          const sensScale = Math.min(1, mag * steerSensitivityRef.current) / mag;
          finalThrottle = Math.max(-1, Math.min(1, outThrottle * sensScale));
          finalTurn = Math.max(-1, Math.min(1, outTurn * sensScale));
        }
      } else {
        finalTurn = Math.max(
          -1,
          Math.min(1, outTurn * steerSensitivityRef.current * (invertSteerRef.current ? -1 : 1)),
        );
      }

      const qT = Number(finalThrottle.toFixed(3));
      const qR = Number(finalTurn.toFixed(3));
      const spd = effectiveSpeedRef.current;
      const sig = `${qT}|${qR}|${spd}|${active ? 1 : 0}|${driveControlMode}`;
      // Skip duplicate idle packets (keep 250ms heartbeat) so 6 phones never flood the edge relay!
      if (!force && !active && sig === lastDriveSigRef.current && now - lastSendAtRef.current < 250) {
        return;
      }
      lastSendAtRef.current = now;
      lastDriveSigRef.current = sig;
      clientRef.current?.sendDrive(qT, qR, spd, active, driveControlMode);
    }
  }, []);

  const handleConnectRoomRef = useRef<
    | ((
        codeOverride?: string,
        autoRejoin?: boolean,
        opts?: {
          isTransfer?: boolean;
          targetMode?: GameMode;
          preserveOverlay?: boolean;
          silentBracketBg?: boolean;
        },
      ) => void)
    | null
  >(null);

  // Keep the browser URL (?view=controller&room=XXXX) pinned to the active transferred room code
  // so reloads, wake-from-sleep, and reconnects ALWAYS target the live room (e.g. Grand Final FGEB)
  // and NEVER drift back to an old finished warmup/Round-1 room (e.g. 6S7B / R5JY)!
  const syncControllerUrlRoomCode = useCallback((rawCode?: string | null) => {
    const clean = sanitizeRoomCode(rawCode || '');
    if (clean.length < 4 || typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (sanitizeRoomCode(url.searchParams.get('room') || '') === clean) return;
      url.searchParams.set('view', 'controller');
      url.searchParams.set('room', clean);
      window.history.replaceState(null, '', url.toString());
    } catch {
      // ignore history errors
    }
  }, []);

  // Build normalized candidate team/player names for matching this Phone Controller against tournament brackets
  const collectMyKnownTeamNames = useCallback((): Set<string> => {
    const prevSlot = profileRef.current.slot;
    const prevMode = activeModeRef.current;
    const prevSideBySlot: TeamSide = isHomeSlot(prevSlot, prevMode) ? 'home' : 'away';
    const names = new Set<string>();
    const addName = (raw?: string | null) => {
      const clean = (raw || '').trim().toUpperCase();
      if (
        !clean ||
        isTeamTbd(clean) ||
        isPlaceholderTeamName(clean) ||
        clean === 'BYE' ||
        clean === 'HOME' ||
        clean === 'AWAY' ||
        clean === 'WAITING'
      ) {
        return;
      }
      names.add(clean);
    };
    addName(profileRef.current.teamName);
    addName(
      prevSideBySlot === 'home' ? lobbyRef.current?.teamNames?.home : lobbyRef.current?.teamNames?.away,
    );
    addName(
      prevSideBySlot === 'home'
        ? liveFrameRef.current?.teamNames?.home
        : liveFrameRef.current?.teamNames?.away,
    );
    addName(profileRef.current.playerName);
    addName(savedSession.current?.teamName);
    addName(savedSession.current?.playerName);
    return names;
  }, []);

  // Bracket-Meta Fallback Recovery (Walkover / dropped-socket immunity):
  // If the current room finished in the tournament bracket (e.g. Walkover) OR our team has already advanced to a newer room
  // while the old room socket closed/reconnected without delivering onTransfer, recover cleanly onto the new room!
  const tryRecoverFinishedRoomFromBracket = useCallback(
    (currentCode: string, items: SpectatorBracketItem[]): boolean => {
      if (
        manualDisconnectRef.current ||
        outcomeModalRef.current ||
        pendingNextRoomConnectRef.current ||
        !items ||
        items.length === 0
      ) {
        return false;
      }
      const cleanCode = sanitizeRoomCode(currentCode);
      if (cleanCode.length < 4) return false;

      const prevSlot = profileRef.current.slot;
      const prevMode = activeModeRef.current;
      const prevSideBySlot: TeamSide = isHomeSlot(prevSlot, prevMode) ? 'home' : 'away';

      const myKnownTeams = new Set<string>();
      const addCandidateTeam = (raw?: string | null) => {
        const clean = (raw || '').trim().toUpperCase();
        if (
          !clean ||
          isTeamTbd(clean) ||
          clean === 'BYE' ||
          clean === 'HOME' ||
          clean === 'AWAY' ||
          clean === 'WAITING'
        ) {
          return;
        }
        myKnownTeams.add(clean);
      };
      addCandidateTeam(profileRef.current.teamName);
      addCandidateTeam(
        prevSideBySlot === 'home' ? lobbyRef.current?.teamNames?.home : lobbyRef.current?.teamNames?.away,
      );
      addCandidateTeam(
        prevSideBySlot === 'home'
          ? liveFrameRef.current?.teamNames?.home
          : liveFrameRef.current?.teamNames?.away,
      );
      addCandidateTeam(profileRef.current.playerName);

      const resolveSideInBracketItem = (m: SpectatorBracketItem): TeamSide | null => {
        const h = m.homeTeam.trim().toUpperCase();
        const a = m.awayTeam.trim().toUpperCase();
        if (myKnownTeams.has(h)) return 'home';
        if (myKnownTeams.has(a)) return 'away';
        return null;
      };

      // Anti-regression guard: reject stale bracket meta predating our completed match or trying to revert off our active destination room
      const evalRecovery = evaluateAuthoritativeRecovery({
        bracket: items,
        getRoomCode: (m) => m.roomCode,
        currentRoomCode: cleanCode,
        myKnownTeams,
        finishedMatchIds: finishedMatchIdsRef.current,
        deadRoomCodes: deadRoomCodesRef.current,
        currentTarget: lastAdvancedTargetRef.current,
      });
      if (evalRecovery.isStale || evalRecovery.keepRetryingCurrent) {
        return false;
      }

      const matchAtCleanCode = items.find(
        (m) => !m.isBye && m.roomCode && sanitizeRoomCode(m.roomCode) === cleanCode,
      );
      let curMatch =
        matchAtCleanCode && matchAtCleanCode.status === 'FINISHED' && matchAtCleanCode.winner
          ? matchAtCleanCode
          : undefined;

      // Fallback when old room's roomCode was already cleared/reassigned in bracket meta:
      // detect if our known team already moved to a newer unfinished match with a different roomCode!
      const newerActiveDestForKnownTeam = evalRecovery.nextActiveMatch ?? undefined;

      const cleanCodeIsActiveForMe = Boolean(
        matchAtCleanCode && matchAtCleanCode.status !== 'FINISHED',
      );

      if (!curMatch && !cleanCodeIsActiveForMe && myKnownTeams.size > 0) {
        const finishedMine = items
          .filter(
            (m) =>
              !m.isBye &&
              m.status === 'FINISHED' &&
              m.winner !== null &&
              resolveSideInBracketItem(m) !== null,
          )
          .sort((a, b) => b.roundIndex - a.roundIndex);
        if (finishedMine.length > 0 && (newerActiveDestForKnownTeam || !matchAtCleanCode)) {
          curMatch = finishedMine[0];
        }
      }

      // If no finished match record is present yet, but bracket meta clearly shows our team already moved
      // onto a newer active roomCode while the old room is dead/reconnecting, switch cleanly onto the new room!
      if (!curMatch) {
        if (
          newerActiveDestForKnownTeam &&
          !cleanCodeIsActiveForMe &&
          newerActiveDestForKnownTeam.roomCode
        ) {
          const directDestCode = sanitizeRoomCode(newerActiveDestForKnownTeam.roomCode);
          const directSide = resolveSideInBracketItem(newerActiveDestForKnownTeam);
          if (directDestCode.length >= 4 && directSide) {
            const destSlot = remapSlotToSide(prevSlot, directSide, newerActiveDestForKnownTeam.mode);
            if (cleanCode && cleanCode !== directDestCode) {
              deadRoomCodesRef.current.add(cleanCode);
            }
            deadRoomCodesRef.current.delete(directDestCode);
            lastAdvancedTargetRef.current = {
              matchId: newerActiveDestForKnownTeam.id,
              roomCode: directDestCode,
              at: Date.now(),
            };
            connectSessionIdRef.current += 1;
            clientRef.current?.disconnect();
            clientRef.current = null;
            clearPendingTimers();
            clearBracketTimers();
            resetAllPads();
            setPhoneVsOverlay(null);
            setRoomInput(directDestCode);
            roomInputRef.current = directDestCode;
            syncControllerUrlRoomCode(directDestCode);
            setSelectedSlot(destSlot);
            setLockedTeam(directSide);
            lockedTeamRef.current = directSide;
            activeModeRef.current = newerActiveDestForKnownTeam.mode;
            profileRef.current = { ...profileRef.current, slot: destSlot };
            saveActiveSession({
              roomCode: directDestCode,
              slot: destSlot,
              mode: newerActiveDestForKnownTeam.mode,
              playerName: profileRef.current.playerName,
              teamName: profileRef.current.teamName,
              bodyColor: profileRef.current.bodyColor,
              armColor: profileRef.current.armColor,
              gameType: liveFrameRef.current?.gameType,
              ts: Date.now(),
            });
            joinedOnceRef.current = true;
            transferInFlightRef.current = true;
            reconnectAttemptRef.current = 0;
            setReconnectExhausted(false);
            setReconnectStatus(`Entering ${newerActiveDestForKnownTeam.label || 'Next Room'}…`);
            setIsReconnecting(true);
            handleConnectRoomRef.current?.(directDestCode, true, {
              isTransfer: true,
              targetMode: newerActiveDestForKnownTeam.mode,
              preserveOverlay: true,
              silentBracketBg: false,
            });
            return true;
          }
        }
        return false;
      }

      const curMode = curMatch.mode ?? prevMode;
      const resolvedCurSide = resolveSideInBracketItem(curMatch);
      const mySide: TeamSide =
        resolvedCurSide ?? (isHomeSlot(prevSlot, curMode) ? 'home' : 'away');
      const myTeamName = mySide === 'home' ? curMatch.homeTeam : curMatch.awayTeam;
      const myTeamUpper = myTeamName.trim().toUpperCase();
      const didWin = curMatch.winner === mySide;

      const destMatch =
        items
          .filter(
            (m) =>
              m.id !== curMatch.id &&
              !m.isBye &&
              m.status !== 'FINISHED' &&
              !finishedMatchIdsRef.current.has(m.id) &&
              (m.homeTeam.trim().toUpperCase() === myTeamUpper ||
                m.awayTeam.trim().toUpperCase() === myTeamUpper),
          )
          .sort((a, b) => b.roundIndex - a.roundIndex)[0] ?? newerActiveDestForKnownTeam;

      const destCode = destMatch?.roomCode ? sanitizeRoomCode(destMatch.roomCode) : '';
      if (destMatch && destCode.length >= 4 && !deadRoomCodesRef.current.has(destCode)) {
        const destSide: TeamSide =
          destMatch.homeTeam.trim().toUpperCase() === myTeamUpper ? 'home' : 'away';
        const destSlot = remapSlotToSide(prevSlot, destSide, destMatch.mode);
        const oppName = destSide === 'home' ? destMatch.awayTeam : destMatch.homeTeam;
        const transferOutcome: 'win' | 'lose' = didWin ? 'win' : 'lose';

        finishedMatchIdsRef.current.add(curMatch.id);
        if (cleanCode && cleanCode !== destCode) {
          deadRoomCodesRef.current.add(cleanCode);
        }
        deadRoomCodesRef.current.delete(destCode);
        lastAdvancedTargetRef.current = {
          matchId: destMatch.id,
          roomCode: destCode,
          at: Date.now(),
        };

        connectSessionIdRef.current += 1;
        clientRef.current?.disconnect();
        clientRef.current = null;
        clearPendingTimers();
        clearBracketTimers();
        resetAllPads();
        setPhoneVsOverlay(null);
        setIsReconnecting(false);
        setReconnectExhausted(false);
        setSettingsOpen(false);
        setLiveBracketModalOpen(false);
        setFixSetupOpen(false);
        setJustEnteredTurnRoom(false);
        setIsReady(false);
        isReadyRef.current = false;
        setConnectedRoomCode('');
        setLobby(null);
        connStateRef.current = 'idle';
        setConnState('idle');

        setRoomInput(destCode);
        roomInputRef.current = destCode;
        syncControllerUrlRoomCode(destCode);
        setSelectedSlot(destSlot);
        setLockedTeam(destSide);
        lockedTeamRef.current = destSide;
        activeModeRef.current = destMatch.mode;
        profileRef.current = { ...profileRef.current, slot: destSlot };
        saveActiveSession({
          roomCode: destCode,
          slot: destSlot,
          mode: destMatch.mode,
          playerName: profileRef.current.playerName,
          teamName: profileRef.current.teamName,
          bodyColor: profileRef.current.bodyColor,
          armColor: profileRef.current.armColor,
          gameType: liveFrameRef.current?.gameType,
          ts: Date.now(),
        });
        joinedOnceRef.current = true;
        reconnectAttemptRef.current = 0;

        pendingNextRoomConnectRef.current = {
          roomCode: destCode,
          targetSlot: destSlot,
          targetMode: destMatch.mode,
          targetSide: destSide,
        };

        const nextModal = {
          outcome: transferOutcome,
          hasNextRoom: true,
          myTeamName,
          homeTeam: curMatch.homeTeam,
          awayTeam: curMatch.awayTeam,
          scoreHome: curMatch.scoreHome,
          scoreAway: curMatch.scoreAway,
          matchLabel: curMatch.label,
          nextRoomLabel: destMatch.label,
          opponentAlreadyHere: !isTeamTbd(oppName) && oppName.trim().toUpperCase() !== 'BYE',
          subtitle: didWin
            ? `Advancing to ${destMatch.label} — tap Ready once inside to start!`
            : `Moving to ${destMatch.label} — tap Ready once inside to start!`,
          highlightMatchId: curMatch.id,
          destMatchId: destMatch.id,
          bracket: items,
        };
        outcomeModalRef.current = nextModal;
        setOutcomeModal(nextModal);
        fireHaptic('goal');
        return true;
      }

      // No next room — check if this finished match was the Grand Final (Champion) or final Elimination
      const titleBlob = `${curMatch.roundTitle} ${curMatch.label}`;
      const isConsolation =
        /^placement-/i.test(curMatch.id || '') ||
        /\b(?:2nd|3rd|4th|5th|6th|7th|8th|9th|\d+th)\s*(?:place|sf|decider|playoff)|placement|consolation/i.test(
          titleBlob,
        );
      const isGrandFinalMatch =
        !isConsolation &&
        !/\b(?:quarter|semi)[\s-]*final/i.test(titleBlob) &&
        /\b(?:grand\s*final|championship|final)\b/i.test(titleBlob);
      const finalOutcome: 'champion' | 'lose' = isGrandFinalMatch && didWin ? 'champion' : 'lose';

      connectSessionIdRef.current += 1;
      clientRef.current?.disconnect();
      clientRef.current = null;
      clearPendingTimers();
      clearBracketTimers();
      resetAllPads();
      setPhoneVsOverlay(null);
      setIsReconnecting(false);
      setReconnectExhausted(false);
      setSettingsOpen(false);
      setLiveBracketModalOpen(false);
      setFixSetupOpen(false);
      setIsReady(false);
      isReadyRef.current = false;
      manualDisconnectRef.current = true;
      joinedOnceRef.current = false;
      saveActiveSession(null);

      const finalModal = {
        outcome: finalOutcome,
        myTeamName,
        homeTeam: curMatch.homeTeam,
        awayTeam: curMatch.awayTeam,
        scoreHome: curMatch.scoreHome,
        scoreAway: curMatch.scoreAway,
        matchLabel: curMatch.label,
        subtitle:
          finalOutcome === 'champion'
            ? `${myTeamName} won the Tournament (${curMatch.scoreHome} - ${curMatch.scoreAway})!`
            : `${curMatch.winner === 'home' ? curMatch.homeTeam : curMatch.awayTeam} won ${curMatch.label} (${curMatch.scoreHome} - ${curMatch.scoreAway}).`,
        highlightMatchId: curMatch.id,
        bracket: items,
      };
      outcomeModalRef.current = finalModal;
      setOutcomeModal(finalModal);
      if (finalOutcome === 'champion') {
        playChampionFanfare();
        fireHaptic('champion');
      }
      return true;
    },
    [clearBracketTimers, clearPendingTimers, fireHaptic, resetAllPads, syncControllerUrlRoomCode],
  );
  const tryRecoverFinishedRoomRef = useRef(tryRecoverFinishedRoomFromBracket);
  tryRecoverFinishedRoomRef.current = tryRecoverFinishedRoomFromBracket;

  // Authoritative Tournament Recovery (both same-origin localStorage AND cross-device read-only Management Hub):
  // If Phone is stuck in RECONNECTING on an old room (e.g. 6S7B/LHRR or R5JY after Room 1 Walkover) and
  // bracketItemsRef was stale/empty, resolve the authoritative bracket + roomCodesByMatchId and jump cleanly
  // straight into the player's new live room (e.g. Grand Final FGEB) OR the finished/Champion ceremony!
  const recoverFromAuthoritativeTournamentState = useCallback(
    (state: SavedTournamentState | null | undefined, currentCode: string, directSwitch = true): boolean => {
      if (
        !state ||
        !Array.isArray(state.bracket) ||
        state.bracket.length === 0 ||
        manualDisconnectRef.current ||
        outcomeModalRef.current ||
        pendingNextRoomConnectRef.current
      ) {
        return false;
      }
      const cleanCode = sanitizeRoomCode(currentCode);
      const codes = state.roomCodesByMatchId ?? {};
      const items: SpectatorBracketItem[] = state.bracket.map((bm) => ({
        id: bm.id,
        roundIndex: bm.roundIndex,
        roundTitle: bm.roundTitle,
        label: bm.label,
        roomCode: codes[bm.id] ?? null,
        mode: bm.mode,
        targetScore: bm.targetScore,
        homeTeam: bm.homeTeam,
        awayTeam: bm.awayTeam,
        scoreHome: bm.scoreHome,
        scoreAway: bm.scoreAway,
        isBye: bm.isBye,
        status: bm.status,
        winner: bm.winner,
      }));
      const myKnownTeams = collectMyKnownTeamNames();
      const evalRes = evaluateAuthoritativeRecovery({
        bracket: state.bracket,
        getRoomCode: (m) => codes[m.id] ?? null,
        currentRoomCode: cleanCode,
        myKnownTeams,
        finishedMatchIds: finishedMatchIdsRef.current,
        deadRoomCodes: deadRoomCodesRef.current,
        currentTarget: lastAdvancedTargetRef.current,
      });
      // CRITICAL: Never accept a stale MgmtHubDO / localStorage snapshot from before Management closed
      // (which still shows Round 1 as LIVE and would yank the Phone off Grand Final back to dead Room 1)!
      if (evalRes.isStale) {
        return false;
      }

      bracketItemsRef.current = items;
      setBracketItems(items);

      if (evalRes.keepRetryingCurrent) {
        return false;
      }

      const resolveSide = (homeTeam: string, awayTeam: string): TeamSide | null => {
        const h = homeTeam.trim().toUpperCase();
        const a = awayTeam.trim().toUpperCase();
        if (myKnownTeams.has(h)) return 'home';
        if (myKnownTeams.has(a)) return 'away';
        return null;
      };

      const activeDest = evalRes.nextActiveMatch ?? undefined;

      if (activeDest) {
        const destCode = evalRes.nextActiveRoomCode;
        const destSide = evalRes.nextActiveSide;
        if (destCode.length >= 4 && destSide) {
          if (!directSwitch) {
            return tryRecoverFinishedRoomRef.current(cleanCode, items);
          }
          const destSlot = remapSlotToSide(profileRef.current.slot, destSide, activeDest.mode);
          if (cleanCode && cleanCode !== destCode) {
            deadRoomCodesRef.current.add(cleanCode);
          }
          deadRoomCodesRef.current.delete(destCode);
          lastAdvancedTargetRef.current = {
            matchId: activeDest.id,
            roomCode: destCode,
            at: Date.now(),
          };
          connectSessionIdRef.current += 1;
          clientRef.current?.disconnect();
          clientRef.current = null;
          clearPendingTimers();
          clearBracketTimers();
          resetAllPads();
          setPhoneVsOverlay(null);
          pendingNextRoomConnectRef.current = null;
          outcomeModalRef.current = null;
          setOutcomeModal(null);
          setIsReady(false);
          isReadyRef.current = false;
          setSettingsOpen(false);
          setLiveBracketModalOpen(false);
          setFixSetupOpen(false);
          setJustEnteredTurnRoom(true);
          setConnectedRoomCode('');
          setLobby(null);
          setRoomInput(destCode);
          roomInputRef.current = destCode;
          syncControllerUrlRoomCode(destCode);
          setSelectedSlot(destSlot);
          setLockedTeam(destSide);
          lockedTeamRef.current = destSide;
          activeModeRef.current = activeDest.mode;
          profileRef.current = { ...profileRef.current, slot: destSlot };
          saveActiveSession({
            roomCode: destCode,
            slot: destSlot,
            mode: activeDest.mode,
            playerName: profileRef.current.playerName,
            teamName: profileRef.current.teamName,
            bodyColor: profileRef.current.bodyColor,
            armColor: profileRef.current.armColor,
            gameType: liveFrameRef.current?.gameType,
            ts: Date.now(),
          });
          joinedOnceRef.current = true;
          transferInFlightRef.current = true;
          reconnectAttemptRef.current = 0;
          setReconnectExhausted(false);
          setReconnectStatus(`Entering ${activeDest.label || 'Next Room'}…`);
          setIsReconnecting(false);
          connStateRef.current = 'connecting';
          setConnState('connecting');
          handleConnectRoomRef.current?.(destCode, true, {
            isTransfer: true,
            targetMode: activeDest.mode,
            preserveOverlay: true,
            silentBracketBg: false,
          });
          fireHaptic('goal');
          return true;
        }
      }

      // Check if our team's final match or the Grand Final already finished (e.g. Grand Final Walkover while reconnecting!)
      const myFinishedMatches =
        myKnownTeams.size > 0
          ? state.bracket
              .filter(
                (m) =>
                  !m.isBye &&
                  m.status === 'FINISHED' &&
                  m.winner !== null &&
                  resolveSide(m.homeTeam, m.awayTeam) !== null,
              )
              .sort((a, b) => {
                const aGf = isGrandFinalMatch(a) ? 1 : 0;
                const bGf = isGrandFinalMatch(b) ? 1 : 0;
                if (aGf !== bGf) return bGf - aGf;
                return b.roundIndex - a.roundIndex;
              })
          : [];
      const hasAnyActiveMatchForMe =
        myKnownTeams.size > 0 &&
        state.bracket.some(
          (m) => !m.isBye && m.status !== 'FINISHED' && resolveSide(m.homeTeam, m.awayTeam) !== null,
        );
      if (
        !hasAnyActiveMatchForMe &&
        (state.tournamentStatus === 'FINISHED' || myFinishedMatches.length > 0)
      ) {
        const finalMatch =
          myFinishedMatches[0] ??
          state.bracket.find((m) => isGrandFinalMatch(m) && m.status === 'FINISHED' && m.winner !== null);
        if (finalMatch && finalMatch.winner) {
          const mySide = resolveSide(finalMatch.homeTeam, finalMatch.awayTeam);
          const didWin = mySide !== null && finalMatch.winner === mySide;
          const isChamp = isGrandFinalMatch(finalMatch) && didWin;
          const winnerName =
            finalMatch.winner === 'home' ? finalMatch.homeTeam : finalMatch.awayTeam;
          const myTeamName =
            mySide === 'home'
              ? finalMatch.homeTeam
              : mySide === 'away'
                ? finalMatch.awayTeam
                : winnerName;

          connectSessionIdRef.current += 1;
          clientRef.current?.disconnect();
          clientRef.current = null;
          clearPendingTimers();
          clearBracketTimers();
          resetAllPads();
          setPhoneVsOverlay(null);
          setIsReconnecting(false);
          setReconnectExhausted(false);
          setSettingsOpen(false);
          setLiveBracketModalOpen(false);
          setFixSetupOpen(false);
          setIsReady(false);
          isReadyRef.current = false;
          manualDisconnectRef.current = true;
          joinedOnceRef.current = false;
          saveActiveSession(null);

          const finishedModal = {
            outcome: (isChamp ? 'champion' : 'lose') as 'champion' | 'lose',
            myTeamName,
            homeTeam: finalMatch.homeTeam,
            awayTeam: finalMatch.awayTeam,
            scoreHome: finalMatch.scoreHome,
            scoreAway: finalMatch.scoreAway,
            matchLabel: finalMatch.label,
            subtitle: isChamp
              ? `${myTeamName} won the Tournament (${finalMatch.scoreHome} - ${finalMatch.scoreAway})!`
              : `${winnerName} won ${finalMatch.label} (${finalMatch.scoreHome} - ${finalMatch.scoreAway}).`,
            highlightMatchId: finalMatch.id,
            bracket: items,
          };
          outcomeModalRef.current = finishedModal;
          setOutcomeModal(finishedModal);
          if (isChamp) {
            playChampionFanfare();
            fireHaptic('champion');
          }
          return true;
        }
      }

      return tryRecoverFinishedRoomRef.current(cleanCode, items);
    },
    [
      clearBracketTimers,
      clearPendingTimers,
      collectMyKnownTeamNames,
      fireHaptic,
      resetAllPads,
      syncControllerUrlRoomCode,
    ],
  );
  const recoverFromAuthoritativeRef = useRef(recoverFromAuthoritativeTournamentState);
  recoverFromAuthoritativeRef.current = recoverFromAuthoritativeTournamentState;

  const handleConnectRoom = useCallback(
    (
      codeOverride?: string,
      autoRejoin = false,
      opts?: {
        isTransfer?: boolean;
        targetMode?: GameMode;
        preserveOverlay?: boolean;
        silentBracketBg?: boolean;
      },
    ) => {
      const code = sanitizeRoomCode(codeOverride ?? roomInputRef.current);
      if (code.length < 4) {
        setStatusMsg('Enter 4-letter room code');
        return;
      }

      clearPendingTimers();
      manualDisconnectRef.current = false;
      roomDeletedHandledRef.current = false;
      isAutoRejoinRef.current = autoRejoin;
      slotTakenRetryCountRef.current = 0;
      resetAllPads();
      setRoomDeletedNotice(null);
      setModeSwitchedNotice(null);
      setSlotError(null);
      setEliminatedInfo(null);
      setChampionPacket(null);
      pendingTransferRef.current = null;
      setPendingTransfer(null);
      setTransferCountdown(null);

      if (opts?.silentBracketBg) {
        silentBracketBgRef.current = true;
      } else {
        silentBracketBgRef.current = false;
        if (!opts?.preserveOverlay && !opts?.isTransfer) {
          clearBracketTimers();
          setTransferringInfo(null);
          transferInFlightRef.current = false;
          setIsReconnecting(false);
          setReconnectExhausted(false);
          bracketHubContextRef.current = null;
          setBracketHubContext(null);
          showBracketHubRef.current = false;
          setShowBracketHub(false);
          yourTurnNoticeRef.current = null;
          setYourTurnNotice(null);
          yourTurnTriggeredRef.current = false;
          setJustEnteredTurnRoom(false);
          setFixSetupOpen(false);
        }
      }

      if (opts?.targetMode) {
        activeModeRef.current = opts.targetMode;
      }

      // Clear stale room state before connecting to new room
      setLobby(null);
      lastLobbyModeRef.current = null;
      liveFrameRef.current = null;
      resetEventTrackers();

      const sessionId = ++connectSessionIdRef.current;
      clientRef.current?.disconnect();
      clientRef.current = connectPhoneController({
        roomCode: code,
        clientReconnectId: clientReconnectIdRef.current,
        onTournamentMeta: (meta) => {
          if (sessionId !== connectSessionIdRef.current) return;
          bracketItemsRef.current = meta.bracket;
          setBracketItems(meta.bracket);
          setAvailableRooms(meta.availableRooms);
          // If this room just finished via Walkover in bracket meta (or our team already moved to a newer room)
          // and onTransfer hasn't fired yet, recover seamlessly into the 5.0s bracket slide -> next room!
          const finishedHere = meta.bracket.some(
            (m) =>
              !m.isBye &&
              m.roomCode &&
              sanitizeRoomCode(m.roomCode) === code &&
              m.status === 'FINISHED' &&
              m.winner !== null,
          );
          const curSideGuess: TeamSide = isHomeSlot(profileRef.current.slot, activeModeRef.current)
            ? 'home'
            : 'away';
          const knownNames = [
            profileRef.current.teamName,
            curSideGuess === 'home'
              ? lobbyRef.current?.teamNames?.home
              : lobbyRef.current?.teamNames?.away,
            profileRef.current.playerName,
          ]
            .map((v) => (v || '').trim().toUpperCase())
            .filter((v) => Boolean(v) && !isTeamTbd(v) && v !== 'BYE' && v !== 'HOME' && v !== 'AWAY');
          const curStillActive = meta.bracket.some(
            (m) =>
              !m.isBye &&
              m.status !== 'FINISHED' &&
              m.roomCode &&
              sanitizeRoomCode(m.roomCode) === code,
          );
          const movedToNewerRoom =
            !curStillActive &&
            knownNames.length > 0 &&
            meta.bracket.some(
              (m) =>
                !m.isBye &&
                m.status !== 'FINISHED' &&
                Boolean(m.roomCode) &&
                sanitizeRoomCode(m.roomCode || '') !== code &&
                (knownNames.includes(m.homeTeam.trim().toUpperCase()) ||
                  knownNames.includes(m.awayTeam.trim().toUpperCase())),
            );
          if (
            (finishedHere || movedToNewerRoom) &&
            !outcomeModalRef.current &&
            !pendingNextRoomConnectRef.current
          ) {
            if (isReconnectingRef.current) {
              tryRecoverFinishedRoomRef.current(code, meta.bracket);
            } else if (metaRecoveryTimerRef.current === null) {
              metaRecoveryTimerRef.current = window.setTimeout(() => {
                metaRecoveryTimerRef.current = null;
                if (sessionId !== connectSessionIdRef.current) return;
                tryRecoverFinishedRoomRef.current(code, bracketItemsRef.current);
              }, 450);
            }
          }
        },
        onFrame: (frame) => {
          if (sessionId !== connectSessionIdRef.current) return;
          liveFrameRef.current = frame;
          if (frame.gameType) {
            lastGameTypeRef.current = frame.gameType;
          }
          if (frame.bracket && frame.bracket.length > 0) {
            bracketItemsRef.current = frame.bracket;
            setBracketItems(frame.bracket);
          }
          if (
            frame.phase === 'GAME_OVER' &&
            !outcomeModalRef.current &&
            !pendingNextRoomConnectRef.current &&
            metaRecoveryTimerRef.current === null
          ) {
            const snapFrame = frame;
            metaRecoveryTimerRef.current = window.setTimeout(() => {
              metaRecoveryTimerRef.current = null;
              if (
                sessionId !== connectSessionIdRef.current ||
                outcomeModalRef.current ||
                pendingNextRoomConnectRef.current
              ) {
                return;
              }
              if (tryRecoverFinishedRoomRef.current(code, bracketItemsRef.current)) {
                return;
              }
              if (snapFrame.isGrandFinal && snapFrame.championName) {
                const mySideNow: TeamSide = isHomeSlot(
                  profileRef.current.slot,
                  snapFrame.mode ?? activeModeRef.current,
                )
                  ? 'home'
                  : 'away';
                const myTeamNow =
                  mySideNow === 'home' ? snapFrame.teamNames.home : snapFrame.teamNames.away;
                const iWonGf =
                  myTeamNow.trim().toUpperCase() === snapFrame.championName.trim().toUpperCase();
                manualDisconnectRef.current = true;
                joinedOnceRef.current = false;
                saveActiveSession(null);
                setIsReconnecting(false);
                setReconnectExhausted(false);
                setPhoneVsOverlay(null);
                const fallbackGfModal = {
                  outcome: (iWonGf ? 'champion' : 'lose') as 'champion' | 'lose',
                  myTeamName: myTeamNow,
                  homeTeam: snapFrame.teamNames.home,
                  awayTeam: snapFrame.teamNames.away,
                  scoreHome: snapFrame.scoreHome,
                  scoreAway: snapFrame.scoreAway,
                  matchLabel: snapFrame.roomLabel || 'Grand Final',
                  subtitle: iWonGf
                    ? `${snapFrame.championName} won the Tournament (${snapFrame.scoreHome} - ${snapFrame.scoreAway})!`
                    : `${snapFrame.championName} won Grand Final (${snapFrame.scoreHome} - ${snapFrame.scoreAway}).`,
                  bracket: bracketItemsRef.current,
                };
                outcomeModalRef.current = fallbackGfModal;
                setOutcomeModal(fallbackGfModal);
                if (iWonGf) {
                  playChampionFanfare();
                  fireHaptic('champion');
                }
              }
            }, 650);
          }

          const countdownInt = frame.phase === 'COUNTDOWN' ? Math.max(0, Math.ceil(frame.countdownTimer)) : 0;
          const startFlash = frame.startFlashTimer > 0;
          const goalBanner = frame.goalBannerTimer > 0.4;
          const clockSec = Math.max(0, Math.ceil(frame.matchTimeRemaining));
          const idleRounded =
            frame.idleCountdown !== null ? Number(frame.idleCountdown.toFixed(1)) : null;

          // Edge-triggered sound & haptic cues (seeded on first frame of each room so reconnects don't replay stale cues)
          const prev = prevEventsRef.current;
          if (!prev.initialized || prev.roomCode !== frame.roomCode) {
            prevEventsRef.current = {
              initialized: true,
              roomCode: frame.roomCode,
              countdownInt,
              startFlash,
              scoreHome: frame.scoreHome,
              scoreAway: frame.scoreAway,
              overtime: Boolean(frame.overtime),
              deadlockCount: frame.deadlockCount,
              phase: frame.phase,
            };
          } else {
            if (
              frame.phase === 'COUNTDOWN' &&
              (countdownInt === 3 || countdownInt === 2 || countdownInt === 1) &&
              countdownInt !== prev.countdownInt
            ) {
              playCountdownTick(countdownInt);
              fireHaptic('countdown');
            }
            if (
              (startFlash && !prev.startFlash) ||
              (prev.phase === 'COUNTDOWN' && frame.phase === 'PLAYING')
            ) {
              playWhistleStart();
              fireHaptic('fight');
            }
            if (frame.scoreHome > prev.scoreHome || frame.scoreAway > prev.scoreAway) {
              const scorer: TeamSide = frame.scoreHome > prev.scoreHome ? 'home' : 'away';
              playGoalHorn(scorer);
              fireHaptic('goal');
            }
            if (Boolean(frame.overtime) && !prev.overtime) {
              playOvertimeSiren();
              fireHaptic('overtime');
            }
            if (frame.deadlockCount !== null && frame.deadlockCount !== prev.deadlockCount) {
              playDeadlockTick(frame.deadlockCount);
              fireHaptic('tap');
            }
            prevEventsRef.current = {
              initialized: true,
              roomCode: frame.roomCode,
              countdownInt,
              startFlash,
              scoreHome: frame.scoreHome,
              scoreAway: frame.scoreAway,
              overtime: Boolean(frame.overtime),
              deadlockCount: frame.deadlockCount,
              phase: frame.phase,
            };
          }

          // Diff-throttled React HUD update (avoids unnecessary 15Hz React re-renders)
          setFrameHud((cur) => {
            if (
              cur &&
              cur.roomCode === frame.roomCode &&
              cur.gameType === frame.gameType &&
              cur.sumoPhase === frame.sumoPhase &&
              cur.sumoP1Ready === frame.sumoP1Ready &&
              cur.sumoP2Ready === frame.sumoP2Ready &&
              cur.sumoRoundNumber === frame.sumoRoundNumber &&
              cur.mode === frame.mode &&
              cur.phase === frame.phase &&
              cur.scoreHome === frame.scoreHome &&
              cur.scoreAway === frame.scoreAway &&
              cur.clockSec === clockSec &&
              cur.overtime === Boolean(frame.overtime) &&
              cur.countdownInt === countdownInt &&
              cur.startFlash === startFlash &&
              cur.goalBanner === goalBanner &&
              cur.lastScorer === frame.lastScorer &&
              cur.deadlockCount === frame.deadlockCount &&
              cur.idleCountdown === idleRounded &&
              cur.targetScore === frame.targetScore &&
              cur.isGrandFinal === Boolean(frame.isGrandFinal) &&
              cur.championName === (frame.championName ?? null) &&
              cur.teamNames.home === frame.teamNames.home &&
              cur.teamNames.away === frame.teamNames.away &&
              cur.spectatorCount === (frame.spectatorCount ?? 0)
            ) {
              return cur;
            }
            return {
              roomCode: frame.roomCode,
              gameType: frame.gameType,
              sumoPhase: frame.sumoPhase,
              sumoP1Ready: frame.sumoP1Ready,
              sumoP2Ready: frame.sumoP2Ready,
              sumoRoundNumber: frame.sumoRoundNumber,
              mode: frame.mode,
              phase: frame.phase,
              scoreHome: frame.scoreHome,
              scoreAway: frame.scoreAway,
              clockSec,
              overtime: Boolean(frame.overtime),
              countdownInt,
              spectatorCount: frame.spectatorCount ?? 0,
              startFlash,
              goalBanner,
              lastScorer: frame.lastScorer,
              deadlockCount: frame.deadlockCount,
              idleCountdown: idleRounded,
              targetScore: frame.targetScore,
              isGrandFinal: Boolean(frame.isGrandFinal),
              championName: frame.championName ?? null,
              teamNames: { home: frame.teamNames.home, away: frame.teamNames.away },
            };
          });
        },
        onTransfer: (pkt) => {
          if (sessionId !== connectSessionIdRef.current) return;
          // Silent 1-hop handoff from local PC QR host directly onto Management's authoritative Cloudflare room!
          if (pkt.silentDirectSwitch) {
            const targetCode = sanitizeRoomCode(pkt.targetRoomCode);
            if (targetCode.length < 4) return;
            const fallbackCode = sanitizeRoomCode(roomInputRef.current);
            // Already cleanly connected to the exact target room & slot — avoid redundant disconnect/reconnect flicker!
            if (
              targetCode === fallbackCode &&
              connStateRef.current === 'connected' &&
              pkt.targetSlot === profileRef.current.slot &&
              !isReconnectingRef.current
            ) {
              return;
            }
            const fallbackSlot = profileRef.current.slot;
            const fallbackLockedTeam = lockedTeamRef.current;
            const nextLockedSide: TeamSide = isHomeSlot(pkt.targetSlot, pkt.targetMode) ? 'home' : 'away';
            clearPendingTimers();
            connectSessionIdRef.current += 1;
            clientRef.current?.disconnect();
            clientRef.current = null;
            connStateRef.current = 'connecting';
            setConnState('connecting');
            setConnectedRoomCode('');
            setLobby(null);
            setIsReconnecting(true);
            setReconnectExhausted(false);
            setReconnectStatus(`Linking to Room ${targetCode}…`);
            setRoomInput(targetCode);
            roomInputRef.current = targetCode;
            setSelectedSlot(pkt.targetSlot);
            setLockedTeam(nextLockedSide);
            lockedTeamRef.current = nextLockedSide;
            activeModeRef.current = pkt.targetMode;
            profileRef.current = {
              ...profileRef.current,
              slot: pkt.targetSlot,
            };
            joinedOnceRef.current = true;
            reconnectAttemptRef.current = 0;
            silentSwitchTimerRef.current = window.setTimeout(() => {
              silentSwitchTimerRef.current = null;
              if (manualDisconnectRef.current) return;
              handleConnectRoom(targetCode, true, {
                isTransfer: true,
                targetMode: pkt.targetMode,
                preserveOverlay: true,
                silentBracketBg: false,
              });
              // Safety fallback: if the direct room still hasn't connected within 6s, fall back cleanly to the PC room!
              if (fallbackCode.length >= 4 && fallbackCode !== targetCode) {
                silentSwitchFallbackTimerRef.current = window.setTimeout(() => {
                  silentSwitchFallbackTimerRef.current = null;
                  if (
                    !manualDisconnectRef.current &&
                    connStateRef.current !== 'connected' &&
                    roomInputRef.current === targetCode
                  ) {
                    setRoomInput(fallbackCode);
                    roomInputRef.current = fallbackCode;
                    setSelectedSlot(fallbackSlot);
                    setLockedTeam(fallbackLockedTeam);
                    lockedTeamRef.current = fallbackLockedTeam;
                    profileRef.current = {
                      ...profileRef.current,
                      slot: fallbackSlot,
                    };
                    handleConnectRoom(fallbackCode, true, {
                      isTransfer: true,
                      targetMode: pkt.targetMode,
                      preserveOverlay: true,
                      silentBracketBg: false,
                    });
                  }
                }, 6000);
              }
            }, 50);
            return;
          }

          // Snapshot previous room context BEFORE clearing state so placement/consolation drops show accurate outcome & scores
          const prevSlot = profileRef.current.slot;
          const prevMode = activeModeRef.current;
          const prevSide: TeamSide = isHomeSlot(prevSlot, prevMode) ? 'home' : 'away';
          const prevFrame = liveFrameRef.current;
          const prevLobby = lobbyRef.current;

          // Invalidate old finished-room session immediately so stale close/frame events cannot fire during the switch
          connectSessionIdRef.current += 1;
          clientRef.current?.disconnect();
          clientRef.current = null;
          connStateRef.current = 'connecting';
          setConnState('connecting');
          setConnectedRoomCode('');
          setLobby(null);
          clearPendingTimers();
          clearBracketTimers();
          resetAllPads();

          const cleanTargetCode = sanitizeRoomCode(pkt.targetRoomCode);
          const liveBracket =
            pkt.bracket && pkt.bracket.length > 0 ? pkt.bracket : bracketItemsRef.current;
          if (pkt.bracket && pkt.bracket.length > 0) {
            bracketItemsRef.current = pkt.bracket;
            setBracketItems(pkt.bracket);
          }
          if (pkt.availableRooms && pkt.availableRooms.length > 0) {
            setAvailableRooms(pkt.availableRooms);
          }

          const destMatchFromBracket = pkt.destMatchId
            ? liveBracket.find((b) => b.id === pkt.destMatchId)
            : undefined;
          const srcMatchFromBracket = pkt.sourceMatchId
            ? liveBracket.find((b) => b.id === pkt.sourceMatchId)
            : undefined;
          const destRoomLabel = destMatchFromBracket?.label || pkt.roomLabel || pkt.bannerText || 'Next Room';

          const resolvedScoreHome = pkt.scoreHome ?? prevFrame?.scoreHome;
          const resolvedScoreAway = pkt.scoreAway ?? prevFrame?.scoreAway;
          const isConsolationDrop =
            pkt.winnerSide !== undefined
              ? pkt.winnerSide !== prevSide
              : resolvedScoreHome !== undefined &&
                  resolvedScoreAway !== undefined &&
                  resolvedScoreHome !== resolvedScoreAway
                ? prevSide === 'home'
                  ? resolvedScoreHome < resolvedScoreAway
                  : resolvedScoreAway < resolvedScoreHome
                : /\b(5th|7th|3rd|consolation|placement)\b/i.test(destRoomLabel);
          const transferOutcome: 'win' | 'lose' = isConsolationDrop ? 'lose' : 'win';
          const fallbackHomeName =
            srcMatchFromBracket?.homeTeam ||
            prevFrame?.teamNames.home ||
            prevLobby?.teamNames.home ||
            pkt.winnerName;
          const fallbackAwayName =
            srcMatchFromBracket?.awayTeam ||
            prevFrame?.teamNames.away ||
            prevLobby?.teamNames.away ||
            pkt.loserName;
          const myTeamLabel = isConsolationDrop
            ? pkt.loserName || (prevSide === 'home' ? fallbackHomeName : fallbackAwayName)
            : pkt.winnerName || (prevSide === 'home' ? fallbackHomeName : fallbackAwayName);

          const nextCtx: PlayerBracketHubContext = {
            mode: 'winner_waiting',
            sourceMatchId: pkt.sourceMatchId,
            destMatchId: pkt.destMatchId,
            destRoomCode: cleanTargetCode || pkt.targetRoomCode,
            destRoomLabel,
            winnerSide: pkt.winnerSide,
            loserSide: pkt.winnerSide ? (pkt.winnerSide === 'home' ? 'away' : 'home') : undefined,
            winnerName: pkt.winnerName,
            loserName: pkt.loserName,
            scoreHome: resolvedScoreHome,
            scoreAway: resolvedScoreAway,
            passedByeIds: pkt.passedByeIds,
            myTeamName: myTeamLabel,
            bannerMessage: pkt.bannerText,
            opponentAlreadyHere: Boolean(pkt.opponentAlreadyHere),
          };

          // Show unified WIN/LOSE + Live Bracket + Go to Next Room modal cleanly on phone!
          yourTurnTriggeredRef.current = false;
          bracketRevealUntilRef.current = Date.now() + 2700;
          bracketHubContextRef.current = nextCtx;
          setBracketHubContext(nextCtx);
          showBracketHubRef.current = false;
          setShowBracketHub(false);
          const nextTransferModal = {
            outcome: transferOutcome,
            hasNextRoom: true,
            myTeamName: myTeamLabel,
            homeTeam: fallbackHomeName,
            awayTeam: fallbackAwayName,
            scoreHome: resolvedScoreHome,
            scoreAway: resolvedScoreAway,
            matchLabel: srcMatchFromBracket?.label || prevLobby?.roomLabel,
            nextRoomLabel: destRoomLabel,
            opponentAlreadyHere: Boolean(pkt.opponentAlreadyHere),
            subtitle:
              pkt.bannerText && pkt.bannerText !== destRoomLabel
                ? pkt.bannerText
                : isConsolationDrop
                  ? `Moving to ${destRoomLabel} — tap Ready once inside to start!`
                  : `Advancing to ${destRoomLabel} — tap Ready once inside to start!`,
            highlightMatchId: pkt.sourceMatchId,
            destMatchId: pkt.destMatchId,
            bracket: liveBracket,
          };
          outcomeModalRef.current = nextTransferModal;
          setPhoneVsOverlay(null);
          setOutcomeModal(nextTransferModal);
          yourTurnNoticeRef.current = null;
          setYourTurnNotice(null);
          pendingTransferRef.current = null;
          setPendingTransfer(null);
          setTransferCountdown(null);
          transferInFlightRef.current = false;
          setTransferringInfo(null);
          setIsReconnecting(false);
          setReconnectExhausted(false);
          setSettingsOpen(false);
          setLiveBracketModalOpen(false);
          setFixSetupOpen(false);
          setJustEnteredTurnRoom(false);
          setIsReady(false);
          isReadyRef.current = false;

          // Update target room/slot/mode while preserving custom name, team & robot colors
          const resolvedTransferCode = cleanTargetCode || sanitizeRoomCode(pkt.targetRoomCode);
          const nextTransferSide: TeamSide = isHomeSlot(pkt.targetSlot, pkt.targetMode) ? 'home' : 'away';
          if (pkt.sourceMatchId) {
            finishedMatchIdsRef.current.add(pkt.sourceMatchId);
          }
          const prevRoomCodeClean = sanitizeRoomCode(roomInputRef.current || connectedRoomCodeRef.current);
          if (prevRoomCodeClean.length >= 4 && prevRoomCodeClean !== resolvedTransferCode) {
            deadRoomCodesRef.current.add(prevRoomCodeClean);
          }
          deadRoomCodesRef.current.delete(resolvedTransferCode);
          lastAdvancedTargetRef.current = {
            matchId: pkt.destMatchId,
            roomCode: resolvedTransferCode,
            at: Date.now(),
          };
          setRoomInput(resolvedTransferCode);
          roomInputRef.current = resolvedTransferCode;
          syncControllerUrlRoomCode(resolvedTransferCode);
          setSelectedSlot(pkt.targetSlot);
          setLockedTeam(nextTransferSide);
          lockedTeamRef.current = nextTransferSide;
          activeModeRef.current = pkt.targetMode;
          profileRef.current = {
            ...profileRef.current,
            slot: pkt.targetSlot,
          };
          saveActiveSession({
            roomCode: resolvedTransferCode,
            slot: pkt.targetSlot,
            mode: pkt.targetMode,
            playerName: profileRef.current.playerName,
            teamName: profileRef.current.teamName,
            bodyColor: profileRef.current.bodyColor,
            armColor: profileRef.current.armColor,
            gameType: liveFrameRef.current?.gameType,
            ts: Date.now(),
          });
          joinedOnceRef.current = true;
          reconnectAttemptRef.current = 0;

          // Hold connection to the next room until the player explicitly taps "Go to Next Room" on the outcome modal!
          // Disconnect cleanly from the finished match socket so the next match NEVER starts prematurely without Ready!
          pendingNextRoomConnectRef.current = {
            roomCode: resolvedTransferCode,
            targetSlot: pkt.targetSlot,
            targetMode: pkt.targetMode,
            targetSide: nextTransferSide,
          };
          silentBracketBgRef.current = false;
          connStateRef.current = 'idle';
          setConnState('idle');
          setConnectedRoomCode('');
          setLobby(null);

          fireHaptic('goal');
        },
        onEliminated: (msg, spectatorRoomCode, pkt) => {
          if (sessionId !== connectSessionIdRef.current) return;
          clearPendingTimers();
          clearBracketTimers();
          saveActiveSession(null);
          joinedOnceRef.current = false;
          manualDisconnectRef.current = true;
          isAutoRejoinRef.current = false;
          silentBracketBgRef.current = false;
          setIsReconnecting(false);
          setReconnectExhausted(false);
          setSettingsOpen(false);
          setLiveBracketModalOpen(false);
          setFixSetupOpen(false);
          resetAllPads();

          const elimBracket =
            pkt?.bracket && pkt.bracket.length > 0 ? pkt.bracket : bracketItemsRef.current;
          if (pkt?.bracket && pkt.bracket.length > 0) {
            setBracketItems(pkt.bracket);
          }
          if (pkt?.availableRooms && pkt.availableRooms.length > 0) {
            setAvailableRooms(pkt.availableRooms);
          }

          const srcMatch = pkt?.sourceMatchId
            ? elimBracket.find((b) => b.id === pkt.sourceMatchId)
            : undefined;
          const elimCtx: PlayerBracketHubContext = {
            mode: 'eliminated',
            sourceMatchId: pkt?.sourceMatchId,
            loserSide: pkt?.loserSide,
            winnerSide: pkt?.loserSide ? (pkt.loserSide === 'home' ? 'away' : 'home') : undefined,
            winnerName: pkt?.winnerName,
            loserName: pkt?.loserName,
            scoreHome: pkt?.scoreHome,
            scoreAway: pkt?.scoreAway,
            myTeamName: pkt?.loserName,
            bannerMessage: msg,
          };
          bracketHubContextRef.current = elimCtx;
          setBracketHubContext(elimCtx);
          showBracketHubRef.current = false;
          setShowBracketHub(false);
          yourTurnNoticeRef.current = null;
          setYourTurnNotice(null);
          setEliminatedInfo(null);
          const elimModal = {
            outcome: 'lose' as const,
            myTeamName: pkt?.loserName,
            homeTeam: srcMatch?.homeTeam || pkt?.winnerName,
            awayTeam: srcMatch?.awayTeam || pkt?.loserName,
            scoreHome: pkt?.scoreHome,
            scoreAway: pkt?.scoreAway,
            matchLabel: srcMatch?.label,
            subtitle: msg,
            highlightMatchId: pkt?.sourceMatchId,
            bracket: elimBracket,
          };
          outcomeModalRef.current = elimModal;
          setPhoneVsOverlay(null);
          setOutcomeModal(elimModal);
          if (spectatorRoomCode) {
            setEliminatedInfo({ message: msg, spectatorRoomCode });
          }
          fireHaptic('tap');
        },
        onChampion: (pkt) => {
          if (sessionId !== connectSessionIdRef.current) return;
          clearPendingTimers();
          clearBracketTimers();
          saveActiveSession(null);
          joinedOnceRef.current = false;
          manualDisconnectRef.current = true;
          isAutoRejoinRef.current = false;
          silentBracketBgRef.current = false;
          showBracketHubRef.current = false;
          setShowBracketHub(false);
          bracketHubContextRef.current = null;
          setBracketHubContext(null);
          yourTurnNoticeRef.current = null;
          setYourTurnNotice(null);
          setIsReconnecting(false);
          setReconnectExhausted(false);
          setSettingsOpen(false);
          setLiveBracketModalOpen(false);
          setFixSetupOpen(false);
          resetAllPads();
          setChampionPacket(pkt);
          const champModal = {
            outcome: 'champion' as const,
            myTeamName: pkt.championName,
            scoreHome: pkt.scoreHome,
            scoreAway: pkt.scoreAway,
            subtitle: pkt.message,
            bracket: bracketItemsRef.current,
          };
          outcomeModalRef.current = champModal;
          setPhoneVsOverlay(null);
          setOutcomeModal(champModal);
          playChampionFanfare();
          fireHaptic('champion');
        },
        onLobbyUpdate: (snap) => {
          if (sessionId !== connectSessionIdRef.current) return;
          setLobby(snap);
          activeModeRef.current = snap.mode;

          const bothTeamsReadyInRoom =
            !snap.waitingForOpponent &&
            !isTeamTbd(snap.teamNames.home) &&
            !isTeamTbd(snap.teamNames.away);

          // Check if our opponent has arrived while in winner_waiting Bracket POV flow!
          const curHubCtx = bracketHubContextRef.current;
          let handledAsYourTurn = false;
          if (
            curHubCtx?.mode === 'winner_waiting' &&
            bothTeamsReadyInRoom &&
            !yourTurnTriggeredRef.current
          ) {
            handledAsYourTurn = true;
            const triggerYourTurn = () => {
              const latestCtx = bracketHubContextRef.current;
              if (
                !latestCtx ||
                latestCtx.mode !== 'winner_waiting' ||
                yourTurnTriggeredRef.current
              ) {
                return;
              }
              yourTurnTriggeredRef.current = true;
              if (showBracketHubRef.current) {
                const notice: YourTurnNotice = {
                  roomLabel: snap.roomLabel || latestCtx.destRoomLabel || 'Next Match',
                  homeTeam: snap.teamNames.home,
                  awayTeam: snap.teamNames.away,
                  myTeamName: latestCtx.myTeamName,
                };
                yourTurnNoticeRef.current = notice;
                setYourTurnNotice(notice);
              } else {
                // Player tapped "Warm Up Car" — keep them in their room & fire bright IT'S YOUR TURN toast!
                bracketHubContextRef.current = null;
                setBracketHubContext(null);
                setJustEnteredTurnRoom(true);
                setOpponentArrivedToast(true);
                playYourTurnAlert();
                fireHaptic('your_turn');
                if (opponentToastTimerRef.current !== null) {
                  window.clearTimeout(opponentToastTimerRef.current);
                }
                opponentToastTimerRef.current = window.setTimeout(() => {
                  setOpponentArrivedToast(false);
                }, 6000);
              }
            };

            const remainingRevealMs = showBracketHubRef.current
              ? Math.max(0, bracketRevealUntilRef.current - Date.now())
              : 0;
            if (remainingRevealMs > 50) {
              if (opponentAlreadyHereTimerRef.current !== null) {
                window.clearTimeout(opponentAlreadyHereTimerRef.current);
              }
              opponentAlreadyHereTimerRef.current = window.setTimeout(() => {
                opponentAlreadyHereTimerRef.current = null;
                triggerYourTurn();
              }, remainingRevealMs);
            } else {
              triggerYourTurn();
            }
          }

          // Standard Waiting Room opponent arrival detection (when NOT already handled by Bracket POV flow)
          if (
            !handledAsYourTurn &&
            prevWaitingForOpponentRef.current &&
            !snap.waitingForOpponent &&
            connStateRef.current === 'connected'
          ) {
            setOpponentArrivedToast(true);
            setJustEnteredTurnRoom(true);
            playOpponentArrived();
            fireHaptic('opponent');
            if (opponentToastTimerRef.current !== null) {
              window.clearTimeout(opponentToastTimerRef.current);
            }
            opponentToastTimerRef.current = window.setTimeout(() => {
              setOpponentArrivedToast(false);
            }, 5500);
          }
          prevWaitingForOpponentRef.current = Boolean(snap.waitingForOpponent);

          // Sync local ready indicator & desktop-pushed color/name changes with host truth while connected
          if (connStateRef.current === 'connected') {
            const mine = snap.slots[profileRef.current.slot];
            if (mine) {
              setIsReady(mine.ready);
              const nextBody = mine.bodyColor ? resolveRobotHex(mine.bodyColor) : null;
              const nextArm = mine.armColor ? resolveRobotHex(mine.armColor) : null;
              const curBody = resolveRobotHex(profileRef.current.bodyColor);
              const curArm = resolveRobotHex(profileRef.current.armColor);
              if (nextBody && nextBody !== curBody) {
                setBodyColor(nextBody);
                profileRef.current = { ...profileRef.current, bodyColor: nextBody };
              }
              if (nextArm && nextArm !== curArm) {
                setArmColor(nextArm);
                profileRef.current = { ...profileRef.current, armColor: nextArm };
              }
            }
            return;
          }

          // While transferring, viewing bracket hub, or auto-rejoining, preserve target slot & custom colors
          if (
            transferringRef.current ||
            isReconnectingRef.current ||
            isAutoRejoinRef.current ||
            silentBracketBgRef.current ||
            showBracketHubRef.current
          ) {
            return;
          }

          const modeChanged = lastLobbyModeRef.current !== snap.mode;
          lastLobbyModeRef.current = snap.mode;

          // Auto-select first open, non-TBD slot (strictly restricted to lockedTeam when scanned from Team QR!)
          const curLockedTeam = lockedTeamRef.current;
          const allAvail = getAvailableSlotsForMode(snap.mode);
          const avail = curLockedTeam
            ? allAvail.filter((s) =>
                curLockedTeam === 'home' ? isHomeSlot(s, snap.mode) : !isHomeSlot(s, snap.mode),
              )
            : allAvail;

          // Auto-populate Team Name from lobby when locked to a team if not already set (never accept placeholders like HOME/AWAY/TBD/BYE!)
          if (curLockedTeam) {
            const lobbyTeamName = (
              curLockedTeam === 'home' ? snap.teamNames.home : snap.teamNames.away
            )
              ?.trim()
              .toUpperCase()
              .slice(0, 14);
            if (lobbyTeamName && !isPlaceholderTeamLabel(lobbyTeamName)) {
              setGroupName((cur) => (cur.trim() ? cur : lobbyTeamName));
            }
          }

          setSelectedSlot((cur) => {
            const curValid =
              avail.includes(cur) && !snap.slots[cur]?.connected && !isSlotTbd(cur, snap);
            const next = curValid
              ? cur
              : (avail.find((s) => !snap.slots[s]?.connected && !isSlotTbd(s, snap)) ??
                avail.find((s) => !isSlotTbd(s, snap)) ??
                avail[0] ??
                'p1');

            // Sync team default colors on mode change (e.g. entering 3v3-cpu) or slot change
            // unless the player has explicitly customized colors in this session
            if ((modeChanged || next !== cur) && !hasCustomColorRef.current) {
              const def = getSlotDefaultColors(next, snap.mode);
              setBodyColor(def.bodyColor);
              setArmColor(def.armColor);
            }
            return next;
          });
        },
        onRoomDeleted: (reason) => {
          if (sessionId !== connectSessionIdRef.current) return;
          clearPendingTimers();
          saveActiveSession(null);
          roomDeletedHandledRef.current = true;
          manualDisconnectRef.current = true;
          joinedOnceRef.current = false;
          isAutoRejoinRef.current = false;
          transferInFlightRef.current = false;
          silentBracketBgRef.current = false;
          clientRef.current?.disconnect();
          clientRef.current = null;
          connStateRef.current = 'disconnected';
          setConnState('disconnected');
          setConnectedRoomCode('');
          setRoomInput('');
          setTransferringInfo(null);
          setIsReconnecting(false);
          setReconnectExhausted(false);
          setPendingTransfer(null);
          setOutcomeModal(null);
          setLeaveConfirmOpen(false);
          try {
            window.sessionStorage.removeItem('eira_soccer_public_choice_v1');
          } catch {
            // ignore
          }
          setRoomDeletedNotice(reason || 'This room has been deleted by Management.');
        },
        onModeSwitched: (newMode, message) => {
          if (sessionId !== connectSessionIdRef.current) return;
          clearPendingTimers();
          saveActiveSession(null);
          manualDisconnectRef.current = true;
          joinedOnceRef.current = false;
          isAutoRejoinRef.current = false;
          transferInFlightRef.current = false;
          silentBracketBgRef.current = false;
          clientRef.current?.disconnect();
          clientRef.current = null;
          connStateRef.current = 'disconnected';
          setConnState('disconnected');
          setConnectedRoomCode('');
          setRoomInput('');
          setTransferringInfo(null);
          setIsReconnecting(false);
          setReconnectExhausted(false);
          setPendingTransfer(null);
          setOutcomeModal(null);
          setLeaveConfirmOpen(false);
          const modeTxt =
            newMode === '2p-1v1' || newMode === '1v1-cpu'
              ? '1v1 Mode'
              : newMode === '2v2-cpu'
                ? '2v2 Mode'
                : '3v3 Mode';
          setModeSwitchedNotice({
            newMode,
            message: message || `The Mode has been switched into ${modeTxt}.`,
          });
        },
        onStateChange: (state, msg, acceptedSlot) => {
          if (sessionId !== connectSessionIdRef.current) return;
          if (state === 'slot_taken') {
            if (switchingSlotRef.current && connStateRef.current === 'connected') {
              switchingSlotRef.current = false;
              setSlotError(msg || 'That player was just taken — pick another open player.');
              return;
            }
            // During auto-rejoin/transfer, retry joinSlot up to 2 times in case host hasn't reaped ghost connection yet
            if (
              (isAutoRejoinRef.current || isReconnectingRef.current || transferringRef.current) &&
              slotTakenRetryCountRef.current < 2
            ) {
              slotTakenRetryCountRef.current += 1;
              const retryDelay = slotTakenRetryCountRef.current === 1 ? 900 : 1600;
              setReconnectStatus('Reclaiming your slot…');
              setStatusMsg('Reclaiming your slot…');
              slotTakenRetryTimerRef.current = window.setTimeout(() => {
                slotTakenRetryTimerRef.current = null;
                clientRef.current?.joinSlot({
                  ...profileRef.current,
                  clientReconnectId: clientReconnectIdRef.current,
                });
              }, retryDelay);
              return;
            }

            clearPendingTimers();
            isAutoRejoinRef.current = false;
            transferInFlightRef.current = false;
            setTransferringInfo(null);
            setIsReconnecting(false);
            setReconnectExhausted(false);
            setSlotError(msg || 'Slot already taken — pick another player.');
            connStateRef.current = 'lobby';
            setConnState('lobby');
            return;
          }

          if (state === 'connecting') {
            if (msg) setStatusMsg(msg);
            // If an outcome bracket slide or next-room handoff is already active, never show RECONNECTING over it!
            if (pendingNextRoomConnectRef.current || outcomeModalRef.current) {
              setIsReconnecting(false);
              return;
            }
            if (joinedOnceRef.current && !manualDisconnectRef.current) {
              // On Walkover / room finish, wirelessLink fires 'connecting' (host_offline) for 18s before 'disconnected':
              // recover immediately onto the next room if bracket meta (or same-origin saved state) already shows we advanced!
              if (tryRecoverFinishedRoomRef.current(code, bracketItemsRef.current)) {
                return;
              }
              try {
                if (recoverFromAuthoritativeRef.current(loadSavedTournamentState(7, null), code, false)) {
                  return;
                }
              } catch {
                // ignore storage read errors
              }
              // Keep connState === 'connected' while already joined so controller pads NEVER unmount or disconnect on Management close!
              setReconnectStatus(msg || `Reconnecting to Room ${code}…`);
              setReconnectExhausted(false);
              if (
                !silentBracketBgRef.current &&
                !showBracketHubRef.current &&
                !transferringRef.current
              ) {
                setIsReconnecting(true);
              }
              return;
            }
            connStateRef.current = state;
            setConnState(state);
            return;
          }

          const prevConnState = connStateRef.current;
          const prevConnectedCode = connectedRoomCodeRef.current;
          const prevSlot = profileRef.current.slot;
          connStateRef.current = state;
          setConnState(state);
          if (msg) setStatusMsg(msg);

          if (state === 'lobby') {
            setConnectedRoomCode(code);
            if (isAutoRejoinRef.current && joinedOnceRef.current) {
              clientRef.current?.joinSlot({
                ...profileRef.current,
                clientReconnectId: clientReconnectIdRef.current,
              });
            }
            return;
          }

          if (state === 'connected') {
            clearPendingTimers();
            const finalSlot = acceptedSlot || profileRef.current.slot;
            const isSilentSameRoomTakeover =
              prevConnState === 'connected' &&
              prevConnectedCode === code &&
              prevSlot === finalSlot &&
              !switchingSlotRef.current &&
              !transferInFlightRef.current;
            setConnectedRoomCode(code);
            syncControllerUrlRoomCode(code);
            if (acceptedSlot) {
              setSelectedSlot(acceptedSlot);
              profileRef.current = {
                ...profileRef.current,
                slot: acceptedSlot,
              };
            }
            joinedOnceRef.current = true;
            isAutoRejoinRef.current = false;
            transferInFlightRef.current = false;
            switchingSlotRef.current = false;
            reconnectAttemptRef.current = 0;
            slotTakenRetryCountRef.current = 0;
            saveActiveSession({
              roomCode: code,
              slot: finalSlot,
              mode: activeModeRef.current,
              playerName: profileRef.current.playerName,
              teamName: profileRef.current.teamName,
              bodyColor: profileRef.current.bodyColor,
              armColor: profileRef.current.armColor,
              gameType: liveFrameRef.current?.gameType,
              ts: Date.now(),
            });
            const wasSilentBg = silentBracketBgRef.current;
            silentBracketBgRef.current = false;
            setTransferringInfo(null);
            setIsReconnecting(false);
            setReconnectExhausted(false);
            setSlotError(null);
            setSlotSwitcherOpen(false);
            if (isSilentSameRoomTakeover) {
              // Seamless Management <-> Failover takeover on the exact same room & slot:
              // preserve player's READY toggle and re-sync it to the newly promoted host without buzzing!
              if (isReadyRef.current) {
                clientRef.current?.setReady(true);
              }
            } else {
              setIsReady(false);
              isReadyRef.current = false;
              clientRef.current?.setReady(false);
              if (!wasSilentBg && !showBracketHubRef.current) {
                fireHaptic('ready');
              }
            }
            return;
          }

          if (state === 'disconnected') {
            resetAllPads();
            setIsReady(false);

            // If a transfer or outcome bracket slide is already active, NEVER reconnect to the old finished room!
            if (pendingNextRoomConnectRef.current || outcomeModalRef.current) {
              setIsReconnecting(false);
              return;
            }

            // If this room finished in the tournament bracket (e.g. Walkover) before closing, recover cleanly
            // into the 5.0s Outcome Bracket Slide -> Next Room (e.g. Grand Final) instead of reconnecting forever!
            if (tryRecoverFinishedRoomRef.current(code, bracketItemsRef.current)) {
              return;
            }
            try {
              if (recoverFromAuthoritativeRef.current(loadSavedTournamentState(7, null), code, true)) {
                return;
              }
            } catch {
              // ignore storage read errors
            }

            // If a disconnect happens while the 3s Victory -> Next Match modal is open, advance immediately instead of reconnecting to the finished room
            if (pendingTransferRef.current && !manualDisconnectRef.current) {
              proceedNextMatchRef.current();
              return;
            }

            const msgLower = (msg || '').toLowerCase();
            const hasExplicitRemovalReason = Boolean(
              msgLower &&
                (msgLower.includes('removed') ||
                  msgLower.includes('deleted') ||
                  msgLower.includes('disqualified') ||
                  msgLower.includes('reset')),
            );
            const wasHostKicked =
              roomDeletedHandledRef.current ||
              hasExplicitRemovalReason ||
              Boolean(msgLower && msgLower.includes('disconnected by arena host'));
            if (wasHostKicked || manualDisconnectRef.current) {
              // Explicitly kicked by host (HOST_DISCONNECTED / room_deleted) or user left: do NOT silently auto-rejoin!
              clearPendingTimers();
              joinedOnceRef.current = false;
              isAutoRejoinRef.current = false;
              transferInFlightRef.current = false;
              silentBracketBgRef.current = false;
              setTransferringInfo(null);
              setIsReconnecting(false);
              setReconnectExhausted(false);
              if (
                wasHostKicked &&
                !roomDeletedHandledRef.current &&
                (!manualDisconnectRef.current || hasExplicitRemovalReason)
              ) {
                roomDeletedHandledRef.current = true;
                saveActiveSession(null);
                manualDisconnectRef.current = true;
                clientRef.current?.disconnect();
                clientRef.current = null;
                setConnectedRoomCode('');
                setRoomInput('');
                setPendingTransfer(null);
                setOutcomeModal(null);
                setLeaveConfirmOpen(false);
                try {
                  window.sessionStorage.removeItem('eira_soccer_public_choice_v1');
                } catch {
                  // ignore
                }
                setRoomDeletedNotice(
                  msg || 'You were removed from the room by Management.',
                );
              }
              return;
            }

            // If player had already joined (or is silently linking behind PlayerBracketHub), retry smoothly without dropping to Setup!
            if (
              joinedOnceRef.current ||
              transferringRef.current ||
              silentBracketBgRef.current ||
              showBracketHubRef.current
            ) {
              clientRef.current?.disconnect();
              clientRef.current = null;
              if (reconnectTimerRef.current !== null) return;

              const silentMode = silentBracketBgRef.current || showBracketHubRef.current;
              const maxAttempts = silentMode ? 5 : MAX_AUTO_RECONNECT_ATTEMPTS;
              if (!silentMode) {
                setIsReconnecting(true);
              }
              const attempt = reconnectAttemptRef.current + 1;
              if (attempt <= maxAttempts) {
                reconnectAttemptRef.current = attempt;
                const delayMs = attempt === 1 ? 1000 : attempt === 2 ? 2000 : 3200;
                setReconnectExhausted(false);
                setReconnectStatus(
                  `Connection interrupted — reconnecting (${attempt}/${maxAttempts})…`,
                );
                reconnectTimerRef.current = window.setTimeout(() => {
                  reconnectTimerRef.current = null;
                  if (manualDisconnectRef.current || !joinedOnceRef.current) return;
                  handleConnectRoom(code, true, {
                    isTransfer: transferringRef.current || silentMode,
                    preserveOverlay: true,
                    silentBracketBg: showBracketHubRef.current,
                  });
                }, delayMs);
              } else {
                setReconnectExhausted(true);
                setReconnectStatus(msg || 'Could not reach room — tap Retry Now.');
              }
            }
          }
        },
      });
      // On transfer / auto-rejoin, immediately arm pendingJoinProfile before `host_online` arrives so
      // even if the target room host finishes booting 0.5–4s later, the Phone auto-joins in 0ms without a lobby bounce!
      if (autoRejoin && joinedOnceRef.current && clientRef.current) {
        clientRef.current.joinSlot({
          ...profileRef.current,
          teamName: cleanGroupForProfile(profileRef.current.teamName ?? ''),
          clientReconnectId: clientReconnectIdRef.current,
        });
      }
    },
    [
      clearBracketTimers,
      clearPendingTimers,
      fireHaptic,
      resetAllPads,
      resetEventTrackers,
      syncControllerUrlRoomCode,
    ],
  );
  handleConnectRoomRef.current = handleConnectRoom;

  // 1.2s Authoritative Reconnect Watchdog (Soccer + E-Sumo, Same-Origin + Cross-Device):
  // If Phone ever sits in RECONNECTING / connecting for > 1.2s after Walkover or room transition,
  // probe BOTH localStorage (loadSavedTournamentState) AND a lightweight read-only Management Hub socket
  // so Phone jumps straight into the player's active next room (e.g. Grand Final FGEB) or Finished/Champion view!
  useEffect(() => {
    const stuckReconnecting =
      (isReconnecting || connState === 'connecting' || connState === 'disconnected') &&
      joinedOnceRef.current &&
      !manualDisconnectRef.current &&
      !outcomeModal &&
      !pendingNextRoomConnectRef.current &&
      !roomDeletedNotice;
    if (!stuckReconnecting) return;

    let cancelled = false;
    let hubClient: ManagementHubClient | null = null;
    let hubCloseTimer: number | null = null;
    let pollInterval: number | null = null;

    const cleanupHub = () => {
      if (hubCloseTimer !== null) {
        window.clearTimeout(hubCloseTimer);
        hubCloseTimer = null;
      }
      if (hubClient) {
        try {
          hubClient.disconnect();
        } catch {
          // ignore
        }
        hubClient = null;
      }
    };

    const runLocalProbe = (): boolean => {
      if (cancelled || outcomeModalRef.current || pendingNextRoomConnectRef.current) return true;
      const curCode = sanitizeRoomCode(roomInputRef.current || connectedRoomCodeRef.current);
      if (curCode.length < 4) return false;
      if (tryRecoverFinishedRoomRef.current(curCode, bracketItemsRef.current)) {
        return true;
      }
      try {
        const savedSt = loadSavedTournamentState(7, null);
        if (recoverFromAuthoritativeRef.current(savedSt, curCode, true)) {
          return true;
        }
      } catch {
        // ignore storage errors
      }
      return false;
    };

    const startTimer = window.setTimeout(() => {
      if (cancelled) return;
      if (runLocalProbe()) return;

      // Lightweight read-only cross-device Management Hub probe (auto-closes on match or after 6s)
      try {
        hubClient = connectToManagementHub({
          tournamentId: null,
          onState: (raw) => {
            if (cancelled) return;
            const incoming = raw as SavedTournamentState;
            const curCode = sanitizeRoomCode(roomInputRef.current || connectedRoomCodeRef.current);
            if (
              incoming &&
              Array.isArray(incoming.bracket) &&
              incoming.bracket.length > 0 &&
              recoverFromAuthoritativeRef.current(incoming, curCode, true)
            ) {
              cleanupHub();
            }
          },
        });
        hubCloseTimer = window.setTimeout(() => {
          cleanupHub();
        }, 6000);
      } catch {
        // ignore hub errors
      }

      pollInterval = window.setInterval(() => {
        if (runLocalProbe()) {
          if (pollInterval !== null) {
            window.clearInterval(pollInterval);
            pollInterval = null;
          }
          cleanupHub();
        }
      }, 2500);
    }, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      if (pollInterval !== null) window.clearInterval(pollInterval);
      cleanupHub();
    };
  }, [isReconnecting, connState, outcomeModal, roomDeletedNotice]);

  // Keep active controller session in localStorage up-to-date when profile or gameType updates while connected
  useEffect(() => {
    if (connState !== 'connected' || !connectedRoomCode || manualDisconnectRef.current) return;
    saveActiveSession({
      roomCode: connectedRoomCode,
      slot: selectedSlot,
      mode: activeModeRef.current,
      playerName: playerName.trim() || `PLAYER ${selectedSlot.slice(1)}`,
      teamName: groupName.trim().toUpperCase().slice(0, 14) || undefined,
      bodyColor,
      armColor,
      gameType: frameHud?.gameType,
      ts: Date.now(),
    });
  }, [connState, connectedRoomCode, selectedSlot, playerName, groupName, bodyColor, armColor, frameHud?.gameType]);

  // Auto-connect to room lobby on load + automatic wake-from-sleep / network-switch recovery
  useEffect(() => {
    if (startRoom.length >= 4) {
      const canAutoRejoinSameRoom = Boolean(
        savedSession.current && savedSession.current.roomCode === startRoom,
      );
      if (canAutoRejoinSameRoom) {
        joinedOnceRef.current = true;
        handleConnectRoom(startRoom, true);
      } else {
        handleConnectRoom(startRoom, false);
      }
    }

    const handleWakeOrOnline = () => {
      resetAllPads();
      if (document.visibilityState === 'hidden') return;
      void acquireWakeLock();
      const targetCode = sanitizeRoomCode(roomInputRef.current);
      if (targetCode.length < 4 || manualDisconnectRef.current) return;

      if (
        connStateRef.current === 'connected' ||
        connStateRef.current === 'lobby' ||
        connStateRef.current === 'connecting'
      ) {
        // Mobile Safari/Chrome often leaves WebSockets silently dead after screen sleep or Wi-Fi switch — probe & auto-reconnect!
        if (clientRef.current) {
          clientRef.current.checkHealthAndReconnect();
        } else {
          handleConnectRoom(targetCode, joinedOnceRef.current, {
            preserveOverlay: joinedOnceRef.current,
          });
        }
        return;
      }

      if (connStateRef.current === 'disconnected' || connStateRef.current === 'idle') {
        // Wait for cinematic outcome bracket auto-transition to invoke onEnterNextRoom before connecting!
        if (pendingNextRoomConnectRef.current || outcomeModalRef.current) return;
        if (joinedOnceRef.current) {
          reconnectAttemptRef.current = 0;
          setIsReconnecting(true);
          setReconnectExhausted(false);
          setReconnectStatus(`Waking up — reconnecting to Room ${targetCode}…`);
          handleConnectRoom(targetCode, true, { preserveOverlay: true });
        } else {
          handleConnectRoom(targetCode, false);
        }
      }
    };

    const handleBlurOrHide = () => {
      resetAllPads();
      if (connStateRef.current === 'connected') {
        clientRef.current?.sendDrive(0, 0, effectiveSpeedRef.current, false);
      }
    };

    document.addEventListener('visibilitychange', handleWakeOrOnline);
    window.addEventListener('pageshow', handleWakeOrOnline);
    window.addEventListener('online', handleWakeOrOnline);
    window.addEventListener('focus', handleWakeOrOnline);
    window.addEventListener('blur', handleBlurOrHide);

    return () => {
      document.removeEventListener('visibilitychange', handleWakeOrOnline);
      window.removeEventListener('pageshow', handleWakeOrOnline);
      window.removeEventListener('online', handleWakeOrOnline);
      window.removeEventListener('focus', handleWakeOrOnline);
      window.removeEventListener('blur', handleBlurOrHide);
      clearPendingTimers();
      clearBracketTimers();
      if (opponentToastTimerRef.current !== null) {
        window.clearTimeout(opponentToastTimerRef.current);
      }
      if (transferBannerTimerRef.current !== null) {
        window.clearTimeout(transferBannerTimerRef.current);
      }
      void wakeLockRef.current?.release();
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Send immediate drive state on changes + lightweight 5Hz (200ms) steady-hold keepalive
  // (Eliminates 30Hz redundant JSON flooding across 20+ phones on shared venue Wi-Fi — steering changes remain 0ms instant!)
  const isDrivingHeld =
    boostHeld || leftActive || rightActive || joyActive || Object.values(pressedKeys).some(Boolean);
  useEffect(() => {
    if (connState !== 'connected') return;
    emitDrive(true);
    if (!isDrivingHeld) return;
    const id = window.setInterval(() => {
      emitDrive(true);
    }, 200);
    return () => window.clearInterval(id);
  }, [connState, isDrivingHeld, effectiveSpeedLevel, emitDrive]);

  // Automatically clear pre-match "IT'S YOUR TURN" strip & Fix Setup drawer when countdown/match starts
  useEffect(() => {
    if (effectiveMatchPhase !== 'READY') {
      setJustEnteredTurnRoom(false);
      setFixSetupOpen(false);
    }
  }, [effectiveMatchPhase]);

  // Live Boost Energy gauge on Phone Controller: drains while boosting (even in READY warmup), resets to 100% on COUNTDOWN!
  useEffect(() => {
    if (effectiveMatchPhase === 'COUNTDOWN') {
      boostEnergyRef.current = 100;
      setBoostEnergy(100);
      return;
    }
    if (connState !== 'connected') return;
    let lastT = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      const prev = boostEnergyRef.current;
      let next = prev;
      if (boostHeldRef.current && prev > 0.5) {
        next = Math.max(0, prev - 38 * dt);
      } else if (!boostHeldRef.current && prev < 100) {
        next = Math.min(100, prev + 16 * dt);
      }
      boostEnergyRef.current = next;
      const prevInt = Math.round(prev);
      const nextInt = Math.round(next);
      if (nextInt !== prevInt) {
        // Direct DOM update = ZERO 20Hz React re-renders while boosting or recharging!
        if (boostBarFillRef.current) {
          boostBarFillRef.current.style.width = `${Math.max(0, Math.min(100, nextInt))}%`;
        }
        if (boostLabelRef.current && !boostHeldRef.current) {
          boostLabelRef.current.textContent =
            nextInt <= 0 ? 'EMPTY' : `BOOST ${nextInt}%`;
        }
        // Only trigger React state when crossing key visual thresholds (0 empty, 15 low, 100 full)
        const crossedThreshold =
          (prevInt > 0 && nextInt <= 0) ||
          (prevInt <= 0 && nextInt > 0) ||
          (prevInt > 15 && nextInt <= 15) ||
          (prevInt <= 15 && nextInt > 15) ||
          (prevInt < 100 && nextInt >= 100);
        if (crossedThreshold) {
          setBoostEnergy(nextInt);
        }
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [connState, effectiveMatchPhase]);

  // Show Standalone Quick Match Summary shortly after GAME_OVER if no tournament packet (transfer/eliminated/champion) arrived
  useEffect(() => {
    if (effectiveMatchPhase !== 'GAME_OVER') {
      setShowStandaloneSummary(false);
      setGameOverDismissed(false);
      return;
    }
    if (
      pendingTransfer ||
      transferringInfo ||
      eliminatedInfo ||
      championPacket ||
      showBracketHub ||
      gameOverDismissed
    ) {
      setShowStandaloneSummary(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowStandaloneSummary(true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    effectiveMatchPhase,
    pendingTransfer,
    transferringInfo,
    eliminatedInfo,
    championPacket,
    showBracketHub,
    gameOverDismissed,
  ]);

  const handleRoomFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    unlockAudioOnce();
    handleConnectRoom(roomInput, false);
  };

  const handleSelectSlot = (slot: PlayerSlot) => {
    unlockAudioOnce();
    if (lobby?.slots[slot]?.connected || isSlotTbd(slot, lobby)) return;
    setSelectedSlot(slot);
    setSlotError(null);
    if (!hasCustomColorRef.current) {
      const def = getSlotDefaultColors(slot, activeMode);
      setBodyColor(def.bodyColor);
      setArmColor(def.armColor);
    }
  };

  const handleJoinAndDrive = () => {
    unlockAudioOnce();
    if (isSlotTbd(selectedSlot, lobby)) {
      setSlotError('This side is still TBD — pick an active team slot.');
      return;
    }
    if (lobby?.slots[selectedSlot]?.connected) {
      setSlotError('That player slot was just taken! Pick another open player.');
      return;
    }
    // Gently request landscape fullscreen once on join — never block with a 2nd popup!
    void requestLandscapeFullscreen();
    setActiveWheel(null);
    setSlotError(null);
    fireHaptic('tap');
    clientRef.current?.joinSlot({
      slot: selectedSlot,
      playerName: playerName.trim().slice(0, 12),
      teamName: cleanGroupForProfile(groupName),
      bodyColor: bodyHex,
      armColor: armHex,
      clientReconnectId: clientReconnectIdRef.current,
    });
  };

  const handleSwitchSlotLive = (nextSlot: PlayerSlot) => {
    if (connStateRef.current !== 'connected') return;
    if (nextSlot === selectedSlot) {
      setSlotSwitcherOpen(false);
      return;
    }
    if (isSlotTbd(nextSlot, lobby)) {
      setSlotError('This side is still TBD — pick an active team slot.');
      return;
    }
    if (lobby?.slots[nextSlot]?.connected) {
      setSlotError('That player slot is already taken! Pick an open player.');
      return;
    }
    unlockAudioOnce();
    resetAllPads();
    fireHaptic('tap');
    setSlotError(null);
    switchingSlotRef.current = true;

    const sameSide =
      isHomeSlot(nextSlot, activeMode) === isHomeSlot(selectedSlot, activeMode);
    let nextBody = bodyHex;
    let nextArm = armHex;
    if (!hasCustomColorRef.current) {
      const def = getSlotDefaultColors(nextSlot, activeMode);
      nextBody = resolveRobotHex(def.bodyColor);
      nextArm = resolveRobotHex(def.armColor);
      setBodyColor(def.bodyColor);
      setArmColor(def.armColor);
    }

    const nextSideTeamName = !sameSide
      ? (isHomeSlot(nextSlot, activeMode)
          ? lobby?.teamNames?.home
          : lobby?.teamNames?.away
        )?.trim().toUpperCase().slice(0, 14) || ''
      : groupName.trim().toUpperCase().slice(0, 14);
    if (!sameSide) {
      setGroupName(nextSideTeamName);
    }

    profileRef.current = {
      slot: nextSlot,
      playerName: playerName.trim().slice(0, 12),
      teamName: sameSide ? (nextSideTeamName || undefined) : undefined,
      bodyColor: nextBody,
      armColor: nextArm,
    };

    clientRef.current?.joinSlot({
      slot: nextSlot,
      playerName: playerName.trim().slice(0, 12),
      teamName: sameSide ? (nextSideTeamName || undefined) : undefined,
      bodyColor: nextBody,
      armColor: nextArm,
      clientReconnectId: clientReconnectIdRef.current,
    });
  };

  const syncProfileLive = (
    nextName: string,
    nextBody: RobotColor,
    nextArm: RobotColor,
    nextGroup = groupName,
  ) => {
    const resolvedBody = resolveRobotHex(nextBody);
    const resolvedArm = resolveRobotHex(nextArm);
    const cleanName = nextName.trim().slice(0, 12);
    const cleanGroup = nextGroup.trim().toUpperCase().slice(0, 14) || undefined;
    const activeSlot = profileRef.current.slot || selectedSlot;
    profileRef.current = {
      slot: activeSlot,
      playerName: cleanName,
      teamName: cleanGroup,
      bodyColor: resolvedBody,
      armColor: resolvedArm,
    };
    if (connStateRef.current !== 'connected') return;
    clientRef.current?.updateProfile({
      slot: activeSlot,
      playerName: cleanName,
      teamName: cleanGroup,
      bodyColor: resolvedBody,
      armColor: resolvedArm,
    });
  };

  // StrictMode-safe auto-transfer handler: zero side-effects inside state updaters!
  const handleProceedNextMatch = useCallback(() => {
    const pkt = pendingTransferRef.current;
    if (!pkt || transferInFlightRef.current) return;

    transferInFlightRef.current = true;
    pendingTransferRef.current = null;
    setPendingTransfer(null);
    setTransferCountdown(null);
    setTransferringInfo({ targetRoomCode: pkt.targetRoomCode, bannerText: pkt.bannerText });
    setTransferBanner(pkt.bannerText);
    setRoomInput(pkt.targetRoomCode);
    roomInputRef.current = pkt.targetRoomCode;
    setSelectedSlot(pkt.targetSlot);
    activeModeRef.current = pkt.targetMode;
    // Preserve custom bodyColor / armColor / playerName / teamName across transfer!
    profileRef.current = {
      ...profileRef.current,
      slot: pkt.targetSlot,
    };
    joinedOnceRef.current = true;
    reconnectAttemptRef.current = 0;

    handleConnectRoom(pkt.targetRoomCode, true, {
      isTransfer: true,
      targetMode: pkt.targetMode,
      preserveOverlay: true,
    });

    if (transferBannerTimerRef.current !== null) {
      window.clearTimeout(transferBannerTimerRef.current);
    }
    transferBannerTimerRef.current = window.setTimeout(() => {
      setTransferBanner((cur) => (cur === pkt.bannerText ? null : cur));
    }, 6000);
  }, [handleConnectRoom]);
  proceedNextMatchRef.current = handleProceedNextMatch;

  // Live ticking 3 -> 2 -> 1 -> Next Match auto-advance countdown on Victory modal
  useEffect(() => {
    if (!pendingTransfer) {
      setTransferCountdown(null);
      return;
    }
    setTransferCountdown(3);
    let remaining = 3;
    const intervalId = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearInterval(intervalId);
        setTransferCountdown(0);
        handleProceedNextMatch();
      } else {
        setTransferCountdown(remaining);
      }
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [pendingTransfer, handleProceedNextMatch]);

  const handleToggleReady = useCallback(() => {
    if (connStateRef.current !== 'connected') return;
    const bracketProgressed = bracketItemsRef.current.some(
      (b) => !b.isBye && (b.status === 'LIVE' || b.status === 'FINISHED'),
    );
    if (
      lobby?.tournamentStarted === false &&
      (lobby?.roomLabel === '1v1 Queue Standby' || !bracketProgressed)
    ) {
      return;
    }
    unlockAudioOnce();
    setIsReady((prev) => {
      const next = !prev;
      playReadyClick(next);
      fireHaptic(next ? 'ready' : 'tap');
      clientRef.current?.setReady(next);
      return next;
    });
  }, [fireHaptic, lobby?.roomLabel, lobby?.tournamentStarted, unlockAudioOnce]);

  const sendAction = useCallback(
    (action: ControllerAction, payload?: string) => {
      if (connStateRef.current !== 'connected') return;
      if (action === 'pause' && !canPlayerPauseRef.current) return;
      unlockAudioOnce();
      fireHaptic('tap');
      clientRef.current?.sendAction(action, payload);
    },
    [fireHaptic, unlockAudioOnce],
  );

  const handleEnterOwnRoom = useCallback(() => {
    clearBracketTimers();
    silentBracketBgRef.current = false;
    showBracketHubRef.current = false;
    setShowBracketHub(false);
    yourTurnNoticeRef.current = null;
    setYourTurnNotice(null);
    bracketHubContextRef.current = null;
    setBracketHubContext(null);
    setJustEnteredTurnRoom(true);
    setIsReady(false);
    clientRef.current?.setReady(false);

    // Safety net: if background link is still connecting, show smooth transferring spinner until connected
    if (connStateRef.current !== 'connected') {
      const code = sanitizeRoomCode(roomInputRef.current);
      if (code.length >= 4) {
        setTransferringInfo({
          targetRoomCode: code,
          bannerText: 'Entering your match room…',
        });
        if (connStateRef.current === 'disconnected' || connStateRef.current === 'idle') {
          reconnectAttemptRef.current = 0;
          handleConnectRoom(code, true, { isTransfer: true, preserveOverlay: true });
        }
      }
    }
  }, [clearBracketTimers, handleConnectRoom]);

  const handleLeaveToSetup = useCallback(() => {
    clearPendingTimers();
    clearBracketTimers();
    saveActiveSession(null);
    manualDisconnectRef.current = true;
    joinedOnceRef.current = false;
    isAutoRejoinRef.current = false;
    transferInFlightRef.current = false;
    silentBracketBgRef.current = false;
    yourTurnTriggeredRef.current = false;
    pendingTransferRef.current = null;
    pendingNextRoomConnectRef.current = null;
    finishedMatchIdsRef.current.clear();
    deadRoomCodesRef.current.clear();
    lastAdvancedTargetRef.current = null;
    bracketHubContextRef.current = null;
    showBracketHubRef.current = false;
    yourTurnNoticeRef.current = null;
    resetAllPads();
    clientRef.current?.disconnect();
    clientRef.current = null;
    setPendingTransfer(null);
    outcomeModalRef.current = null;
    setOutcomeModal(null);
    setPhoneHistoryOpen(false);
    setTransferringInfo(null);
    setIsReconnecting(false);
    setReconnectExhausted(false);
    setEliminatedInfo(null);
    setChampionPacket(null);
    setBracketHubContext(null);
    setShowBracketHub(false);
    setYourTurnNotice(null);
    setFixSetupOpen(false);
    setJustEnteredTurnRoom(false);
    setShowStandaloneSummary(false);
    setSettingsOpen(false);
    setLiveBracketModalOpen(false);
    setPhoneVsOverlay(null);
    shownPhoneVsKeysRef.current.clear();
    pendingPhoneVsStartRef.current = false;
    setLeaveConfirmOpen(false);
    setIsReady(false);
    isReadyRef.current = false;
    setLobby(null);
    setConnectedRoomCode('');
    resetEventTrackers();
    connStateRef.current = 'idle';
    setConnState('idle');
    setStatusMsg('Disconnected — enter a room code to join.');
  }, [clearBracketTimers, clearPendingTimers, resetAllPads, resetEventTrackers]);

  // PC / Laptop Keyboard controls when connected (also works anytime while not typing in an input)
  useEffect(() => {
    if (connState !== 'connected') return;

    const DRIVE_KEYS = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ShiftLeft',
      'ShiftRight',
    ]);

    const syncKeyboardDrive = (force = false) => {
      const k = pressedKeysRef.current;
      let throttle = 0;
      let turn = 0;
      if (k.has('KeyW') || k.has('ArrowUp')) throttle += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) throttle -= 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) turn += 1;
      if (k.has('KeyD') || k.has('ArrowRight')) turn -= 1;

      // Synchronously update BOTH refs BEFORE emitDrive so the very first Boost packet has 340 PWM!
      const shiftBoost = k.has('ShiftLeft') || k.has('ShiftRight');
      boostHeldRef.current = shiftBoost;
      effectiveSpeedRef.current = shiftBoost
        ? BOOST_SPEED_LEVEL
        : SPEED_PRESET_LEVEL[speedPresetRef.current];
      setBoostHeld(shiftBoost);

      const kbActive = throttle !== 0 || turn !== 0;
      driveRef.current.throttle = throttle;
      driveRef.current.turn = turn;
      driveRef.current.joyHeld = kbActive;
      emitDrive(force);
    };

    const isInputTarget = (t: EventTarget | null) => {
      if (!(t instanceof HTMLElement)) return false;
      const tag = t.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        isInputTarget(e.target) ||
        settingsOpen ||
        fixSetupOpen ||
        showBracketHub ||
        liveBracketModalOpen
      ) {
        return;
      }
      unlockAudioOnce();
      if (e.code === 'Digit1') {
        setSpeedPreset('low');
        speedPresetRef.current = 'low';
        if (!boostHeldRef.current) effectiveSpeedRef.current = SPEED_PRESET_LEVEL.low;
        return;
      }
      if (e.code === 'Digit2') {
        setSpeedPreset('med');
        speedPresetRef.current = 'med';
        if (!boostHeldRef.current) effectiveSpeedRef.current = SPEED_PRESET_LEVEL.med;
        return;
      }
      if (e.code === 'Digit3') {
        setSpeedPreset('high');
        speedPresetRef.current = 'high';
        if (!boostHeldRef.current) effectiveSpeedRef.current = SPEED_PRESET_LEVEL.high;
        return;
      }
      if (e.code === 'KeyR' && effectiveMatchPhaseRef.current === 'READY') {
        e.preventDefault();
        handleToggleReady();
        return;
      }
      if (e.code === 'Space') {
        // Never send pause in tournament rooms (allowPlayerPause === false) or outside live match
        if (
          canPlayerPauseRef.current &&
          (effectiveMatchPhaseRef.current === 'PLAYING' ||
            effectiveMatchPhaseRef.current === 'PAUSED' ||
            effectiveMatchPhaseRef.current === 'COUNTDOWN')
        ) {
          e.preventDefault();
          sendAction('pause');
        }
        return;
      }
      if (DRIVE_KEYS.has(e.code)) {
        e.preventDefault();
        if (!pressedKeysRef.current.has(e.code)) {
          pressedKeysRef.current.add(e.code);
          setPressedKeys((prev) => ({ ...prev, [e.code]: true }));
          syncKeyboardDrive(true);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (DRIVE_KEYS.has(e.code)) {
        pressedKeysRef.current.delete(e.code);
        setPressedKeys((prev) => ({ ...prev, [e.code]: false }));
        syncKeyboardDrive(true);
      }
    };

    const onBlur = () => {
      if (pressedKeysRef.current.size > 0) {
        pressedKeysRef.current.clear();
        setPressedKeys({});
        syncKeyboardDrive(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    connState,
    emitDrive,
    fixSetupOpen,
    handleToggleReady,
    liveBracketModalOpen,
    sendAction,
    settingsOpen,
    showBracketHub,
    unlockAudioOnce,
  ]);

  // Live Camera QR Scanner (works on iOS Safari & Android Chrome via jsQR)
  useEffect(() => {
    if (!qrScanOpen) {
      setQrScanError(null);
      return;
    }
    let cancelled = false;
    let rafId = 0;
    let stream: MediaStream | null = null;
    let lastScanAt = 0;

    const parseAndJoinQr = (rawText: string) => {
      const parsed = parseControllerQrUrl(rawText);
      if (!parsed) return false;
      setQrScanOpen(false);
      setRoomInput(parsed.roomCode);
      roomInputRef.current = parsed.roomCode;
      syncControllerUrlRoomCode(parsed.roomCode);
      if (parsed.mode) {
        activeModeRef.current = parsed.mode;
      }
      // `?team=home|away` locks the controller side (NEVER sets Team Name to "HOME"/"AWAY"!)
      if (parsed.lockedTeam) {
        setLockedTeam(parsed.lockedTeam);
        lockedTeamRef.current = parsed.lockedTeam;
      }
      if (parsed.teamName) {
        setGroupName(parsed.teamName);
      }
      unlockAudioOnce();
      fireHaptic('ready');
      handleConnectRoom(parsed.roomCode, false, {
        targetMode: parsed.mode ?? undefined,
      });
      return true;
    };

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setQrScanError('Camera access is not supported on this browser. Type the 4-letter code manually.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = qrVideoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        await video.play().catch(() => {});

        const scanLoop = (now: number) => {
          if (cancelled) return;
          rafId = window.requestAnimationFrame(scanLoop);
          if (now - lastScanAt < 110) return;
          lastScanAt = now;
          const v = qrVideoRef.current;
          const c = qrCanvasRef.current;
          if (!v || !c || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) return;
          const targetW = Math.min(480, v.videoWidth);
          const scale = targetW / v.videoWidth;
          const targetH = Math.max(1, Math.round(v.videoHeight * scale));
          if (c.width !== targetW || c.height !== targetH) {
            c.width = targetW;
            c.height = targetH;
          }
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(v, 0, 0, targetW, targetH);
          const imgData = ctx.getImageData(0, 0, targetW, targetH);
          const decoded = jsQR(imgData.data, targetW, targetH, { inversionAttempts: 'dontInvert' });
          if (decoded?.data && parseAndJoinQr(decoded.data)) {
            cancelled = true;
          }
        };
        rafId = window.requestAnimationFrame(scanLoop);
      } catch {
        if (!cancelled) {
          setQrScanError('Camera permission denied or unavailable. Allow camera access or type the room code.');
        }
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      if (qrVideoRef.current) {
        qrVideoRef.current.srcObject = null;
      }
    };
  }, [qrScanOpen, fireHaptic, handleConnectRoom, unlockAudioOnce]);

  // --- EROVOUTIKA DUAL-PAD HANDLERS (Zero Re-Render GPU DOM Refs + Cached Rects) ---
  const updateLeftThrottle = (clientY: number, force = false) => {
    const pad = leftPadRef.current;
    if (!pad) return;
    const rect = leftPadRectRef.current ?? pad.getBoundingClientRect();
    const maxTravel = Math.min(PAD_MAX_TRAVEL, Math.max(36, rect.height * 0.32));
    const originY = leftOriginYRef.current ?? rect.top + rect.height / 2;
    const dy = Math.max(-maxTravel, Math.min(maxTravel, clientY - originY));
    const norm = -dy / (maxTravel || 1);
    const mag = Math.abs(norm);
    const throttle =
      mag > PAD_DEADZONE
        ? Number((Math.sign(norm) * ((mag - PAD_DEADZONE) / (1 - PAD_DEADZONE))).toFixed(3))
        : 0;

    if (leftKnobElRef.current) {
      leftKnobElRef.current.style.transform = `translate3d(0, ${dy}px, 0)`;
    }
    driveRef.current.throttle = throttle;
    driveRef.current.leftHeld = true;
    emitDrive(force);
  };

  const handleLeftDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (connState !== 'connected' || leftPointerRef.current !== null) return;
    e.preventDefault();
    unlockAudioOnce();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const rect = leftPadRef.current?.getBoundingClientRect() ?? null;
    leftPadRectRef.current = rect;
    if (rect) {
      const maxTravel = Math.min(PAD_MAX_TRAVEL, Math.max(36, rect.height * 0.32));
      const minOrigin = rect.top + maxTravel;
      const maxOrigin = rect.bottom - maxTravel;
      leftOriginYRef.current =
        minOrigin <= maxOrigin
          ? Math.max(minOrigin, Math.min(maxOrigin, e.clientY))
          : rect.top + rect.height / 2;
    }
    leftPointerRef.current = e.pointerId;
    setLeftActive(true);
    updateLeftThrottle(e.clientY, true);
  };

  const handleLeftMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (leftPointerRef.current !== e.pointerId) return;
    e.preventDefault();
    updateLeftThrottle(e.clientY, false);
  };

  const releaseLeftPad = (pointerId: number) => {
    if (leftPointerRef.current !== pointerId) return;
    leftPointerRef.current = null;
    leftOriginYRef.current = null;
    leftPadRectRef.current = null;
    setLeftActive(false);
    if (leftKnobElRef.current) leftKnobElRef.current.style.transform = 'translate3d(0, 0px, 0)';
    driveRef.current.throttle = 0;
    driveRef.current.leftHeld = false;
    emitDrive(true);
  };

  const handleLeftUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (leftPointerRef.current !== e.pointerId) return;
    e.preventDefault();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    releaseLeftPad(e.pointerId);
  };

  const updateRightSteer = (clientX: number, force = false) => {
    const pad = rightPadRef.current;
    if (!pad) return;
    const rect = rightPadRectRef.current ?? pad.getBoundingClientRect();
    const maxTravel = Math.min(PAD_MAX_TRAVEL, Math.max(36, rect.width * 0.32));
    const originX = rightOriginXRef.current ?? rect.left + rect.width / 2;
    const dx = Math.max(-maxTravel, Math.min(maxTravel, clientX - originX));
    const norm = -dx / (maxTravel || 1);
    const mag = Math.abs(norm);
    const turn =
      mag > PAD_DEADZONE
        ? Number((Math.sign(norm) * ((mag - PAD_DEADZONE) / (1 - PAD_DEADZONE))).toFixed(3))
        : 0;

    if (rightKnobElRef.current) {
      rightKnobElRef.current.style.transform = `translate3d(${dx}px, 0, 0)`;
    }
    driveRef.current.turn = turn;
    driveRef.current.rightHeld = true;
    emitDrive(force);
  };

  const handleRightDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (connState !== 'connected' || rightPointerRef.current !== null) return;
    e.preventDefault();
    unlockAudioOnce();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const rect = rightPadRef.current?.getBoundingClientRect() ?? null;
    rightPadRectRef.current = rect;
    if (rect) {
      const maxTravel = Math.min(PAD_MAX_TRAVEL, Math.max(36, rect.width * 0.32));
      const minOrigin = rect.left + maxTravel;
      const maxOrigin = rect.right - maxTravel;
      rightOriginXRef.current =
        minOrigin <= maxOrigin
          ? Math.max(minOrigin, Math.min(maxOrigin, e.clientX))
          : rect.left + rect.width / 2;
    }
    rightPointerRef.current = e.pointerId;
    setRightActive(true);
    updateRightSteer(e.clientX, true);
  };

  const handleRightMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (rightPointerRef.current !== e.pointerId) return;
    e.preventDefault();
    updateRightSteer(e.clientX, false);
  };

  const releaseRightPad = (pointerId: number) => {
    if (rightPointerRef.current !== pointerId) return;
    rightPointerRef.current = null;
    rightOriginXRef.current = null;
    rightPadRectRef.current = null;
    setRightActive(false);
    if (rightKnobElRef.current) rightKnobElRef.current.style.transform = 'translate3d(0px, 0, 0)';
    driveRef.current.turn = 0;
    driveRef.current.rightHeld = false;
    emitDrive(true);
  };

  const handleRightUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (rightPointerRef.current !== e.pointerId) return;
    e.preventDefault();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    releaseRightPad(e.pointerId);
  };

  // --- 360° FIXED-CIRCLE JOYSTICK HANDLERS (Outer circle stays locked in place; ONLY the knob moves!) ---
  const updateJoystick = (clientX: number, clientY: number, force = false) => {
    const pad = joyPadRef.current;
    if (!pad) return;
    const rect = joyPadRectRef.current ?? pad.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const maxR = Math.min(JOY_MAX_RADIUS, Math.min(rect.width, rect.height) * 0.34);

    let dx = localX - joyOriginRef.current.x;
    let dy = localY - joyOriginRef.current.y;

    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 0) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }

    const normX = -dx / (maxR || 1);
    const normY = -dy / (maxR || 1);
    const mag = Math.hypot(normX, normY);

    let throttle = 0;
    let turn = 0;
    if (mag > PAD_DEADZONE) {
      const scaledMag = (mag - PAD_DEADZONE) / (1 - PAD_DEADZONE);
      throttle = Number(((normY / mag) * Math.min(1, scaledMag)).toFixed(3));
      turn = Number(((normX / mag) * Math.min(1, scaledMag)).toFixed(3));
    }

    if (joyKnobElRef.current) {
      joyKnobElRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }
    driveRef.current.throttle = throttle;
    driveRef.current.turn = turn;
    driveRef.current.joyHeld = true;
    emitDrive(force);
  };

  const handleJoyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (connState !== 'connected' || joyPointerRef.current !== null) return;
    const pad = joyPadRef.current;
    if (!pad) return;
    e.preventDefault();
    unlockAudioOnce();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    joyPointerRef.current = e.pointerId;

    const rect = pad.getBoundingClientRect();
    joyPadRectRef.current = rect;
    // Wherever the user touches in the joystick box becomes the neutral center (origin);
    // the outer circle stays permanently fixed at 50%/50% and ONLY the inner knob moves as they drag.
    joyOriginRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    setJoyActive(true);
    updateJoystick(e.clientX, e.clientY, true);
  };

  const handleJoyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (joyPointerRef.current !== e.pointerId) return;
    e.preventDefault();
    updateJoystick(e.clientX, e.clientY, false);
  };

  const releaseJoyPad = (pointerId: number) => {
    if (joyPointerRef.current !== pointerId) return;
    joyPointerRef.current = null;
    joyPadRectRef.current = null;
    setJoyActive(false);
    if (joyKnobElRef.current) {
      joyKnobElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    driveRef.current.throttle = 0;
    driveRef.current.turn = 0;
    driveRef.current.joyHeld = false;
    emitDrive(true);
  };

  const handleJoyUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (joyPointerRef.current !== e.pointerId) return;
    e.preventDefault();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    releaseJoyPad(e.pointerId);
  };

  // Synchronous Boost pointer handlers (non-touch mouse/pen; touch uses native multi-touch below!)
  const handleBoostPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    if (connState !== 'connected') return;
    e.preventDefault();
    unlockAudioOnce();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    boostPointerRef.current = e.pointerId;
    boostHeldRef.current = true;
    effectiveSpeedRef.current = BOOST_SPEED_LEVEL;
    setBoostHeld(true);
    fireHaptic('boost');
    emitDrive(true);
  };

  const releaseBoost = (pointerId: number) => {
    if (boostPointerRef.current !== pointerId) return;
    boostPointerRef.current = null;
    boostHeldRef.current = false;
    effectiveSpeedRef.current = SPEED_PRESET_LEVEL[speedPresetRef.current];
    setBoostHeld(false);
    emitDrive(true);
  };

  const handleBoostPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    if (boostPointerRef.current !== e.pointerId) return;
    e.preventDefault();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    releaseBoost(e.pointerId);
  };

  // Native non-passive multi-touch listeners for Left Pad, Right Pad, Joystick, and Boost
  // Allows unlimited simultaneous fingers (e.g. Left Throttle + Right Steer + Boost = 3+ fingers!) on iOS & Android
  const touchHandlersRef = useRef({
    updateLeftThrottle,
    updateRightSteer,
    updateJoystick,
    emitDrive,
    unlockAudioOnce,
    fireHaptic,
  });
  touchHandlersRef.current = {
    updateLeftThrottle,
    updateRightSteer,
    updateJoystick,
    emitDrive,
    unlockAudioOnce,
    fireHaptic,
  };

  useEffect(() => {
    if (connState !== 'connected') return;
    const cleanups: Array<() => void> = [];
    const findTouch = (list: TouchList, id: number): Touch | null => {
      for (let i = 0; i < list.length; i += 1) {
        const t = list[i];
        if (t && t.identifier === id) return t;
      }
      return null;
    };

    const leftPad = leftPadRef.current;
    if (leftPad) {
      const onStart = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        touchHandlersRef.current.unlockAudioOnce();
        if (leftTouchIdRef.current !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        const rect = leftPad.getBoundingClientRect();
        leftPadRectRef.current = rect;
        const maxTravel = Math.min(PAD_MAX_TRAVEL, Math.max(36, rect.height * 0.32));
        const minOrigin = rect.top + maxTravel;
        const maxOrigin = rect.bottom - maxTravel;
        leftOriginYRef.current =
          minOrigin <= maxOrigin
            ? Math.max(minOrigin, Math.min(maxOrigin, t.clientY))
            : rect.top + rect.height / 2;
        leftTouchIdRef.current = t.identifier;
        setLeftActive(true);
        touchHandlersRef.current.updateLeftThrottle(t.clientY, true);
      };
      const onMove = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const id = leftTouchIdRef.current;
        if (id === null) return;
        const t = findTouch(e.touches, id) ?? findTouch(e.changedTouches, id);
        if (!t) return;
        touchHandlersRef.current.updateLeftThrottle(t.clientY, false);
      };
      const onEnd = (e: TouchEvent) => {
        const id = leftTouchIdRef.current;
        if (id === null) return;
        if (!findTouch(e.changedTouches, id) && findTouch(e.touches, id)) return;
        e.preventDefault();
        e.stopPropagation();
        leftTouchIdRef.current = null;
        leftOriginYRef.current = null;
        leftPadRectRef.current = null;
        setLeftActive(false);
        if (leftKnobElRef.current) leftKnobElRef.current.style.transform = 'translate3d(0, 0px, 0)';
        driveRef.current.throttle = 0;
        driveRef.current.leftHeld = false;
        touchHandlersRef.current.emitDrive(true);
      };
      leftPad.addEventListener('touchstart', onStart, { passive: false });
      leftPad.addEventListener('touchmove', onMove, { passive: false });
      leftPad.addEventListener('touchend', onEnd, { passive: false });
      leftPad.addEventListener('touchcancel', onEnd, { passive: false });
      cleanups.push(() => {
        leftPad.removeEventListener('touchstart', onStart);
        leftPad.removeEventListener('touchmove', onMove);
        leftPad.removeEventListener('touchend', onEnd);
        leftPad.removeEventListener('touchcancel', onEnd);
      });
    }

    const rightPad = rightPadRef.current;
    if (rightPad) {
      const onStart = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        touchHandlersRef.current.unlockAudioOnce();
        if (rightTouchIdRef.current !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        const rect = rightPad.getBoundingClientRect();
        rightPadRectRef.current = rect;
        const maxTravel = Math.min(PAD_MAX_TRAVEL, Math.max(36, rect.width * 0.32));
        const minOrigin = rect.left + maxTravel;
        const maxOrigin = rect.right - maxTravel;
        rightOriginXRef.current =
          minOrigin <= maxOrigin
            ? Math.max(minOrigin, Math.min(maxOrigin, t.clientX))
            : rect.left + rect.width / 2;
        rightTouchIdRef.current = t.identifier;
        setRightActive(true);
        touchHandlersRef.current.updateRightSteer(t.clientX, true);
      };
      const onMove = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const id = rightTouchIdRef.current;
        if (id === null) return;
        const t = findTouch(e.touches, id) ?? findTouch(e.changedTouches, id);
        if (!t) return;
        touchHandlersRef.current.updateRightSteer(t.clientX, false);
      };
      const onEnd = (e: TouchEvent) => {
        const id = rightTouchIdRef.current;
        if (id === null) return;
        if (!findTouch(e.changedTouches, id) && findTouch(e.touches, id)) return;
        e.preventDefault();
        e.stopPropagation();
        rightTouchIdRef.current = null;
        rightOriginXRef.current = null;
        rightPadRectRef.current = null;
        setRightActive(false);
        if (rightKnobElRef.current) rightKnobElRef.current.style.transform = 'translate3d(0px, 0, 0)';
        driveRef.current.turn = 0;
        driveRef.current.rightHeld = false;
        touchHandlersRef.current.emitDrive(true);
      };
      rightPad.addEventListener('touchstart', onStart, { passive: false });
      rightPad.addEventListener('touchmove', onMove, { passive: false });
      rightPad.addEventListener('touchend', onEnd, { passive: false });
      rightPad.addEventListener('touchcancel', onEnd, { passive: false });
      cleanups.push(() => {
        rightPad.removeEventListener('touchstart', onStart);
        rightPad.removeEventListener('touchmove', onMove);
        rightPad.removeEventListener('touchend', onEnd);
        rightPad.removeEventListener('touchcancel', onEnd);
      });
    }

    const joyPad = joyPadRef.current;
    if (joyPad) {
      const onStart = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        touchHandlersRef.current.unlockAudioOnce();
        if (joyTouchIdRef.current !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        const rect = joyPad.getBoundingClientRect();
        joyPadRectRef.current = rect;
        joyOriginRef.current = { x: t.clientX - rect.left, y: t.clientY - rect.top };
        joyTouchIdRef.current = t.identifier;
        setJoyActive(true);
        touchHandlersRef.current.updateJoystick(t.clientX, t.clientY, true);
      };
      const onMove = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const id = joyTouchIdRef.current;
        if (id === null) return;
        const t = findTouch(e.touches, id) ?? findTouch(e.changedTouches, id);
        if (!t) return;
        touchHandlersRef.current.updateJoystick(t.clientX, t.clientY, false);
      };
      const onEnd = (e: TouchEvent) => {
        const id = joyTouchIdRef.current;
        if (id === null) return;
        if (!findTouch(e.changedTouches, id) && findTouch(e.touches, id)) return;
        e.preventDefault();
        e.stopPropagation();
        joyTouchIdRef.current = null;
        joyPadRectRef.current = null;
        setJoyActive(false);
        if (joyKnobElRef.current) joyKnobElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
        driveRef.current.throttle = 0;
        driveRef.current.turn = 0;
        driveRef.current.joyHeld = false;
        touchHandlersRef.current.emitDrive(true);
      };
      joyPad.addEventListener('touchstart', onStart, { passive: false });
      joyPad.addEventListener('touchmove', onMove, { passive: false });
      joyPad.addEventListener('touchend', onEnd, { passive: false });
      joyPad.addEventListener('touchcancel', onEnd, { passive: false });
      cleanups.push(() => {
        joyPad.removeEventListener('touchstart', onStart);
        joyPad.removeEventListener('touchmove', onMove);
        joyPad.removeEventListener('touchend', onEnd);
        joyPad.removeEventListener('touchcancel', onEnd);
      });
    }

    const boostBtn = boostBtnRef.current;
    if (boostBtn) {
      const onStart = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        touchHandlersRef.current.unlockAudioOnce();
        for (let i = 0; i < e.changedTouches.length; i += 1) {
          const t = e.changedTouches[i];
          if (t) boostTouchIdsRef.current.add(t.identifier);
        }
        if (!boostHeldRef.current) {
          boostHeldRef.current = true;
          effectiveSpeedRef.current = BOOST_SPEED_LEVEL;
          setBoostHeld(true);
          touchHandlersRef.current.fireHaptic('boost');
          touchHandlersRef.current.emitDrive(true);
        }
      };
      const onMove = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
      };
      const onEnd = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        for (let i = 0; i < e.changedTouches.length; i += 1) {
          const t = e.changedTouches[i];
          if (t) boostTouchIdsRef.current.delete(t.identifier);
        }
        for (const id of Array.from(boostTouchIdsRef.current)) {
          if (!findTouch(e.touches, id)) boostTouchIdsRef.current.delete(id);
        }
        if (boostTouchIdsRef.current.size === 0 && boostPointerRef.current === null && boostHeldRef.current) {
          boostHeldRef.current = false;
          effectiveSpeedRef.current = SPEED_PRESET_LEVEL[speedPresetRef.current];
          setBoostHeld(false);
          touchHandlersRef.current.emitDrive(true);
        }
      };
      boostBtn.addEventListener('touchstart', onStart, { passive: false });
      boostBtn.addEventListener('touchmove', onMove, { passive: false });
      boostBtn.addEventListener('touchend', onEnd, { passive: false });
      boostBtn.addEventListener('touchcancel', onEnd, { passive: false });
      cleanups.push(() => {
        boostBtn.removeEventListener('touchstart', onStart);
        boostBtn.removeEventListener('touchmove', onMove);
        boostBtn.removeEventListener('touchend', onEnd);
        boostBtn.removeEventListener('touchcancel', onEnd);
      });
    }

    return () => {
      cleanups.forEach((fn) => fn());
      leftTouchIdRef.current = null;
      rightTouchIdRef.current = null;
      joyTouchIdRef.current = null;
      boostTouchIdsRef.current.clear();
    };
  }, [connState, controlStyle, isPortrait]);

  const pwmValue = SPEED_PWM_TABLE[effectiveSpeedLevel] ?? 186;
  const availableSlots = getAvailableSlotsForMode(activeMode);
  const connectedCount = availableSlots.filter((s) => lobby?.slots[s]?.connected).length;
  const readyCount = availableSlots.filter((s) => lobby?.slots[s]?.ready).length;

  const liveScoreHud = frameHud
    ? `${frameHud.scoreHome} - ${frameHud.scoreAway} · ${
        frameHud.overtime ? 'OT' : formatMiniClock(frameHud.clockSec)
      } · 👁 ${frameHud.spectatorCount}`
    : '0 - 0 · 3:00';

  if (roomDeletedNotice) {
    const noticeMeta = getRoomNoticeMeta(roomDeletedNotice);
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[99] flex h-[100dvh] w-[100dvw] items-center justify-center bg-[#060d19] p-4"
      >
        <div className="flex w-full max-w-sm flex-col items-center gap-3.5 rounded-3xl border border-rose-500/45 bg-slate-900 p-6 text-center text-slate-100 shadow-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1 font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-rose-300">
            {noticeMeta.badge}
          </span>
          <h3 className="font-display text-lg font-extrabold text-white">
            {noticeMeta.title}
          </h3>
          <p className="font-mono text-xs leading-relaxed text-slate-300">
            {roomDeletedNotice}
          </p>
          <button
            type="button"
            onClick={() => {
              setRoomDeletedNotice(null);
              setLockedTeam(null);
              lockedTeamRef.current = null;
              setRoomInput('');
              roomInputRef.current = '';
              try {
                window.sessionStorage.removeItem('eira_soccer_public_choice_v1');
              } catch {
                // ignore
              }
              handleLeaveToSetup();
            }}
            className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-3 font-display text-sm font-extrabold text-slate-950 transition-colors hover:bg-sky-400"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Controller
          </button>
        </div>
      </div>
    );
  }

  if (modeSwitchedNotice) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[99] flex h-[100dvh] w-[100dvw] items-center justify-center bg-[#060d19] p-4"
      >
        <div className="flex w-full max-w-sm flex-col items-center gap-3.5 rounded-3xl border-2 border-amber-400/60 bg-slate-900 p-6 text-center text-slate-100 shadow-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-1 font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
            Mode Switched
          </span>
          <h3 className="font-display text-xl font-black text-white">
            {modeSwitchedNotice.message}
          </h3>
          <p className="font-mono text-xs leading-relaxed text-slate-300">
            Management changed the match format. Player 1 remains in the arena while extra player
            slots were released.
          </p>
          <button
            type="button"
            onClick={() => {
              setModeSwitchedNotice(null);
              setLockedTeam(null);
              lockedTeamRef.current = null;
              setRoomInput('');
              roomInputRef.current = '';
              handleLeaveToSetup();
            }}
            className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 font-display text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-300"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Controller
          </button>
        </div>
      </div>
    );
  }

  // ============================================================================
  // STREAMLINED 1-SCREEN SETUP FLOW (Room -> Name/Slot/Colors/Controller -> Join & Drive)
  // ============================================================================
  if (!keepControllerShell) {
    const homeSlots = availableSlots.filter((s) => isHomeSlot(s, activeMode));
    const awaySlots = availableSlots.filter((s) => !isHomeSlot(s, activeMode));
    const homeAccent = getTeamAccent('home', activeMode);
    const awayAccent = getTeamAccent('away', activeMode);
    const homeTbd = isTeamTbd(lobby?.teamNames.home);
    const awayTbd = isTeamTbd(lobby?.teamNames.away);
    const roomEditedWhileConnected =
      connState === 'lobby' &&
      sanitizeRoomCode(roomInput).length >= 4 &&
      sanitizeRoomCode(roomInput) !== connectedRoomCode;
    const selectedSlotDisabled =
      connState !== 'lobby' ||
      Boolean(lobby?.slots[selectedSlot]?.connected) ||
      isSlotTbd(selectedSlot, lobby);

    const homeBoxClass =
      homeAccent === 'blue'
        ? 'border-sky-500/35 bg-sky-500/5'
        : 'border-[#F05A1A]/35 bg-[#F05A1A]/5';
    const homeTitleClass = homeAccent === 'blue' ? 'text-sky-400' : 'text-[#F05A1A]';
    const awayBoxClass =
      awayAccent === 'blue'
        ? 'border-sky-500/35 bg-sky-500/5'
        : 'border-[#F05A1A]/35 bg-[#F05A1A]/5';
    const awayTitleClass = awayAccent === 'blue' ? 'text-sky-400' : 'text-[#F05A1A]';

    const styleHints: Record<ControlStyle, string> = {
      erovoutika: 'Dual-Pad: Left ↑FWD/↓BWD · Center Controls · Right ←LEFT/→RIGHT',
      joystick: '360° Floating Thumb Joystick + Speed & Hold Boost',
      keyboard: 'WASD / Arrows · Shift Boost · 1/2/3 Speed · R Ready',
    };

    return (
      <div
        className="fixed inset-0 flex h-[100dvh] w-[100dvw] flex-col overflow-x-hidden overflow-y-auto bg-[#060d19] text-slate-100"
        style={{
          paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        <div className="mx-auto my-auto flex w-full max-w-md flex-col gap-3 rounded-3xl border border-slate-700/80 bg-slate-900/95 p-3.5 shadow-2xl sm:p-5">
          {/* Header with optional Back button + Unmistakable Connection Status Pill */}
          <div className="flex flex-col gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                {onBack && (
                  <button
                    type="button"
                    onClick={() => {
                      handleLeaveToSetup();
                      onBack();
                    }}
                    className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[10px] font-bold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back
                  </button>
                )}
                <div className="min-w-0">
                  <p className="truncate font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-[#F05A1A]">
                    EROVOUTIKA ARENA{lobby?.roomLabel ? ` · ${lobby.roomLabel}` : ''}
                  </p>
                  <h1 className="truncate font-display text-base font-extrabold text-white sm:text-lg">
                    Join &amp; Drive
                  </h1>
                </div>
              </div>
            </div>

            {/* Always-Visible Connection Status Pill (Setup Header) */}
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 font-mono text-[10px] font-extrabold tracking-wide ${
                connState === 'lobby'
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                  : connState === 'connecting'
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                    : 'border-rose-500/55 bg-rose-500/15 text-rose-200'
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                {connState === 'lobby' ? (
                  <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400" />
                ) : connState === 'connecting' ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-300" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                )}
                <span className="truncate">
                  {connState === 'lobby'
                    ? `CONTROLLER CONNECTED · ${connectedRoomCode || sanitizeRoomCode(roomInput)} · ${selectedSlot.toUpperCase()}`
                    : connState === 'connecting'
                      ? 'CONNECTING…'
                      : 'NOT CONNECTED'}
                </span>
              </span>
              {(connState === 'disconnected' || connState === 'idle') &&
                sanitizeRoomCode(roomInput).length >= 4 && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioOnce();
                      handleConnectRoom(roomInput, false);
                    }}
                    className="inline-flex min-h-[32px] shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-rose-500 px-2.5 py-1 font-mono text-[10px] font-extrabold text-white transition-colors hover:bg-rose-400 active:scale-95"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Reconnect
                  </button>
                )}
            </div>
          </div>

          {/* Room Code Form (Enter submits immediately; Switch stays usable when editing code in lobby) */}
          <form onSubmit={handleRoomFormSubmit} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(sanitizeRoomCode(e.target.value))}
                placeholder="ROOM CODE (ABCD)"
                maxLength={6}
                autoCapitalize="characters"
                autoComplete="off"
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-center font-mono text-sm font-bold uppercase tracking-widest text-white outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => setQrScanOpen(true)}
                title="Scan Room QR Code with Camera"
                aria-label="Scan Room QR Code with Camera"
                className="inline-flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-sky-400/50 bg-sky-500/15 text-sky-300 transition-colors hover:bg-sky-500/25 hover:text-white"
              >
                <ScanLine className="h-4 w-4" />
              </button>
              {(connState !== 'lobby' || roomEditedWhileConnected) && (
                <button
                  type="submit"
                  disabled={connState === 'connecting' || sanitizeRoomCode(roomInput).length < 4}
                  className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#F05A1A] px-3.5 py-2 font-mono text-xs font-bold text-white transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
                >
                  {connState === 'connecting' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {roomEditedWhileConnected ? 'Switch' : 'Connect'}
                </button>
              )}
            </div>

            {/* Camera QR Scanner Modal */}
            {qrScanOpen && (
              <div
                onClick={() => setQrScanOpen(false)}
                className="fixed inset-0 z-[95] flex items-center justify-center bg-[#020612]/90 p-4"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex w-full max-w-sm flex-col gap-3 rounded-3xl border border-sky-400/50 bg-slate-900 p-4 text-slate-100 shadow-2xl"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ScanLine className="h-4 w-4 text-sky-400" />
                      <h3 className="font-display text-sm font-extrabold text-white">
                        Scan Room QR Code
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setQrScanOpen(false)}
                      className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-slate-700 bg-black">
                    <video
                      ref={qrVideoRef}
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                    <canvas ref={qrCanvasRef} className="hidden" />
                    <div className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-sky-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
                  </div>
                  {qrScanError ? (
                    <p className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 font-mono text-[11px] text-rose-200">
                      {qrScanError}
                    </p>
                  ) : (
                    <p className="text-center font-mono text-[11px] text-slate-300">
                      Point your camera at the Arena or Team Screen QR code to join automatically.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Always render statusMsg clearly across disconnected / connecting / lobby */}
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 font-mono text-[10px] ${
                connState === 'disconnected'
                  ? 'border-amber-400/50 bg-amber-500/10 text-amber-200'
                  : connState === 'connecting'
                    ? 'border-sky-400/40 bg-sky-500/10 text-sky-200'
                    : connState === 'lobby'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400'
              }`}
            >
              <span className="truncate">{statusMsg}</span>
              {connState === 'disconnected' && sanitizeRoomCode(roomInput).length >= 4 && (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioOnce();
                    handleConnectRoom(roomInput, false);
                  }}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 font-mono text-[10px] font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              )}
            </div>
          </form>

          {slotError && (
            <div className="rounded-xl border border-red-500/50 bg-red-500/15 px-3 py-2 font-mono text-[11px] text-red-200">
              {slotError}
            </div>
          )}

          {/* 1. Player Name & Group / Team Name */}
          <div className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1">
              <label className="flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                <User className="h-3 w-3 text-sky-400" />
                Player Name
              </label>
              <input
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value.slice(0, 12))}
                placeholder={`PLAYER ${selectedSlot.slice(1)}`}
                maxLength={12}
                className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs font-bold text-white outline-none focus:border-[#F05A1A]"
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  <User className="h-3 w-3 text-emerald-400" />
                  {lockedTeam ? 'Your Team (Auto)' : 'Team Name'}
                </label>
                {lockedTeam && (
                  <button
                    type="button"
                    onClick={() => setEditingLockedTeamName((v) => !v)}
                    className="cursor-pointer font-mono text-[9px] font-bold uppercase text-sky-400 hover:text-sky-300"
                  >
                    {editingLockedTeamName ? 'Done' : 'Change'}
                  </button>
                )}
              </div>
              {lockedTeam && !editingLockedTeamName ? (
                <div className="flex min-h-[42px] items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-2 font-mono text-xs font-extrabold uppercase text-emerald-200">
                  <span className="truncate">
                    {groupName.trim() ||
                      (lockedTeam === 'home' ? homeTeamLabel : awayTeamLabel)}
                  </span>
                </div>
              ) : (
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value.slice(0, 14))}
                  placeholder={
                    isHomeSlot(selectedSlot, activeMode) ? homeTeamLabel : awayTeamLabel
                  }
                  maxLength={14}
                  autoFocus={Boolean(lockedTeam && editingLockedTeamName)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs font-bold uppercase text-white outline-none focus:border-emerald-400"
                />
              )}
            </div>
          </div>

          {/* 2. Choose Team & Player Slot (Team-Locked QR hides opponent completely and shows ONLY their team!) */}
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
              {lockedTeam
                ? 'Select Your Player Slot (1 Device Only)'
                : 'Choose Team & Player Slot (1 Device Only)'}
            </span>

            <div
              className={`grid gap-2 ${
                !lockedTeam && awaySlots.length > 0
                  ? 'grid-cols-1 min-[340px]:grid-cols-2'
                  : 'grid-cols-1'
              }`}
            >
              {/* Left / Home Team Column (hidden if QR locked to Away team) */}
              {lockedTeam !== 'away' && (
              <div className={`flex flex-col gap-1.5 rounded-2xl border p-2 ${homeBoxClass}`}>
                <div className="flex items-center justify-between px-1">
                  <span className={`truncate font-mono text-[10px] font-bold uppercase ${homeTitleClass}`}>
                    {lockedTeam === 'home' && groupName.trim() ? groupName.trim() : homeTeamLabel}
                  </span>
                  {homeTbd && (
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase text-slate-400">
                      TBD · Waiting
                    </span>
                  )}
                </div>
                {homeSlots.map((slotKey) => {
                  const info = lobby?.slots[slotKey];
                  const isTaken = Boolean(info?.connected);
                  const isDisabled = isTaken || homeTbd;
                  const isSelected = selectedSlot === slotKey && !isDisabled;
                  return (
                    <button
                      key={slotKey}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => handleSelectSlot(slotKey)}
                      className={`flex flex-col items-start gap-0.5 rounded-xl border p-2 text-left transition-all ${
                        isDisabled
                          ? 'cursor-not-allowed border-slate-800 bg-slate-950/50 opacity-50'
                          : isSelected
                            ? 'cursor-pointer border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400'
                            : 'cursor-pointer border-slate-700 bg-slate-950/80 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="font-display text-xs font-bold text-white sm:text-sm">
                          Player {slotKey.slice(1)}
                        </span>
                        {homeTbd ? (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[8px] font-bold text-slate-400">
                            TBD · Waiting
                          </span>
                        ) : isTaken ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[8px] font-bold text-red-300">
                            <Lock className="h-2.5 w-2.5" />
                            TAKEN
                          </span>
                        ) : isSelected ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : null}
                      </div>
                      {isTaken && info?.playerName && (
                        <span className="truncate font-mono text-[9px] uppercase text-slate-400">
                          {info.playerName}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              )}

              {/* Right / Away Team Column (hidden if QR locked to Home team) */}
              {lockedTeam !== 'home' && awaySlots.length > 0 && (
                <div className={`flex flex-col gap-1.5 rounded-2xl border p-2 ${awayBoxClass}`}>
                  <div className="flex items-center justify-between px-1">
                    <span className={`truncate font-mono text-[10px] font-bold uppercase ${awayTitleClass}`}>
                      {lockedTeam === 'away' && groupName.trim() ? groupName.trim() : awayTeamLabel}
                    </span>
                    {awayTbd && (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase text-slate-400">
                        TBD · Waiting
                      </span>
                    )}
                  </div>
                  {awaySlots.map((slotKey) => {
                    const info = lobby?.slots[slotKey];
                    const isTaken = Boolean(info?.connected);
                    const isDisabled = isTaken || awayTbd;
                    const isSelected = selectedSlot === slotKey && !isDisabled;
                    return (
                      <button
                        key={slotKey}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => handleSelectSlot(slotKey)}
                        className={`flex flex-col items-start gap-0.5 rounded-xl border p-2 text-left transition-all ${
                          isDisabled
                            ? 'cursor-not-allowed border-slate-800 bg-slate-950/50 opacity-50'
                            : isSelected
                              ? 'cursor-pointer border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400'
                              : 'cursor-pointer border-slate-700 bg-slate-950/80 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="font-display text-xs font-bold text-white sm:text-sm">
                            Player {slotKey.slice(1)}
                          </span>
                          {awayTbd ? (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[8px] font-bold text-slate-400">
                              TBD · Waiting
                            </span>
                          ) : isTaken ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[8px] font-bold text-red-300">
                              <Lock className="h-2.5 w-2.5" />
                              TAKEN
                            </span>
                          ) : isSelected ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : null}
                        </div>
                        {isTaken && info?.playerName && (
                          <span className="truncate font-mono text-[9px] uppercase text-slate-400">
                            {info.playerName}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 3. Robot Colors (Body & Arm) */}
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
              <Palette className="h-3 w-3 text-[#F05A1A]" />
              Robot Colors
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setActiveWheel((w) => (w === 'body' ? null : 'body'))}
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-1.5 font-mono text-xs font-bold ${
                  activeWheel === 'body'
                    ? 'border-white bg-slate-800 text-white'
                    : 'border-slate-700 bg-slate-950 text-slate-200'
                }`}
              >
                <span>Body</span>
                <span
                  className="h-4 w-4 rounded-full border-2 border-white/70"
                  style={{ backgroundColor: bodyHex }}
                />
              </button>
              <button
                type="button"
                onClick={() => setActiveWheel((w) => (w === 'arm' ? null : 'arm'))}
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-1.5 font-mono text-xs font-bold ${
                  activeWheel === 'arm'
                    ? 'border-white bg-slate-800 text-white'
                    : 'border-slate-700 bg-slate-950 text-slate-200'
                }`}
              >
                <span>Arm</span>
                <span
                  className="h-4 w-4 rounded-full border-2 border-white/70"
                  style={{ backgroundColor: armHex }}
                />
              </button>
            </div>

            {activeWheel && (
              <div className="flex flex-col items-center rounded-2xl border border-slate-700 bg-slate-950 p-3">
                <div className="mb-2 flex w-full items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase text-slate-300">
                  <span>Pick {activeWheel} Color</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        hasCustomColorRef.current = false;
                        setHasCustomColor(false);
                        const def = getSlotDefaultColors(selectedSlot, activeMode);
                        setBodyColor(def.bodyColor);
                        setArmColor(def.armColor);
                      }}
                      className="cursor-pointer rounded bg-slate-800/80 px-2 py-0.5 text-[9px] text-sky-300 hover:bg-slate-700"
                    >
                      Team Default
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveWheel(null)}
                      className="cursor-pointer rounded bg-slate-800 px-2 py-0.5 text-slate-200 hover:bg-slate-700"
                    >
                      Done
                    </button>
                  </div>
                </div>
                <ColorWheelPicker
                  value={activeWheel === 'body' ? bodyHex : armHex}
                  onChange={(hex) => {
                    hasCustomColorRef.current = true;
                    setHasCustomColor(true);
                    if (activeWheel === 'body') setBodyColor(hex);
                    else setArmColor(hex);
                  }}
                />
              </div>
            )}
          </div>

          {/* 4. Compact Controller Style Selector right on Setup Screen */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                Controller Style
              </span>
              {policyLockedStyle && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-amber-300">
                  <Lock className="h-2.5 w-2.5" />
                  LOCKED: {policyLockedStyle.toUpperCase()}
                </span>
              )}
            </div>
            {policyLockedStyle ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2.5 font-mono text-[10.5px] font-bold text-emerald-300">
                {policyLockedStyle === 'joystick' ? (
                  <Gamepad2 className="h-4 w-4" />
                ) : (
                  <SlidersHorizontal className="h-4 w-4" />
                )}
                <span>
                  Tournament Mode: {policyLockedStyle === 'joystick' ? 'Joystick Only' : 'Erovoutika Only'}
                </span>
              </div>
            ) : (
              <div className={`grid gap-1 rounded-2xl border border-slate-800 bg-slate-950 p-1 ${isTournamentPolicy ? 'grid-cols-2' : 'grid-cols-3'}`}>
                {(
                  [
                    { id: 'erovoutika', label: 'Erovoutika', icon: SlidersHorizontal },
                    { id: 'joystick', label: 'Joystick', icon: Gamepad2 },
                    ...(!isTournamentPolicy ? [{ id: 'keyboard' as const, label: 'Keyboard', icon: Keyboard }] : []),
                  ] as Array<{ id: ControlStyle; label: string; icon: typeof Gamepad2 }>
                ).map(({ id, label, icon: Icon }) => {
                  const active = controlStyle === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        unlockAudioOnce();
                        setControlStyle(id);
                      }}
                      className={`flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 font-mono text-[9.5px] font-bold transition-all sm:px-1.5 sm:text-[10px] ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/70'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="max-w-full truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-center font-mono text-[9px] text-slate-400">
              {styleHints[controlStyle]}
            </p>
          </div>

          {/* 5. Single-Tap Primary CTA: Join & Drive */}
          <button
            type="button"
            disabled={selectedSlotDisabled}
            onClick={handleJoinAndDrive}
            className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3 font-display text-sm font-extrabold text-slate-950 shadow-xl shadow-emerald-500/20 transition-transform hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Zap className="h-4 w-4" />
            Join &amp; Drive
          </button>
        </div>
      </div>
    );
  }

  // ============================================================================
  // SHARED CENTER CONTROLS PANEL (Used in Erovoutika, Joystick & Keyboard layouts)
  // ============================================================================
  const isShortLand = !isPortrait && isCompactViewport;
  const isShortPortrait = isPortrait && isCompactViewport;
  const isUltraShortLand = !isPortrait && (liveViewport?.h ?? 999) <= 325;
  const isUltraShortPortrait = isPortrait && (liveViewport?.h ?? 999) <= 560;
  const isTinyJoystick =
    isUltraShortLand || isUltraShortPortrait || (liveViewport?.w ?? 999) <= 350;
  const isCompactControls = isShortLand || isShortPortrait;
  const renderMiddleControls = (layout: 'erovoutika-land' | 'side' | 'portrait-top', hideBoost = false) => {
    const colClass =
      layout === 'portrait-top'
        ? isUltraShortPortrait
          ? 'w-full min-h-[44%] max-h-[54%] flex-1'
          : isShortPortrait
            ? 'w-full min-h-[48%] max-h-[60%] flex-1'
            : 'w-full min-h-[52%] max-h-[58%] flex-1'
        : layout === 'side'
          ? 'col-span-7 h-full'
          : 'min-w-0 h-full';

    return (
      <div
        className={`flex min-h-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-700/80 bg-[#040914] shadow-xl sm:gap-1.5 sm:p-2 ${
          isUltraShortLand ? 'gap-0.5 p-1' : 'gap-1 p-1'
        } ${colClass}`}
      >
        {/* Top Bar: Always-Visible Connection Status Pill + Player + Camera/Flip/Pitch/Settings/Fullscreen */}
        <div
          className={`flex shrink-0 border-b border-slate-800 ${
            isUltraShortLand ? 'flex-row items-center justify-between gap-1 pb-0.5' : 'flex-col gap-1 pb-1'
          }`}
        >
          {/* Row 1: Player Identity + Unmistakable Always-Visible Connection Status Pill */}
          <div className="flex min-w-0 items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: bodyHex }} />
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/60"
                style={{ backgroundColor: armHex }}
              />
              {!isUltraShortLand && (
                <span className="truncate font-mono text-[9.5px] font-bold uppercase tracking-wider text-white sm:text-[10px]">
                  {displayPlayerName}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {frameHud?.overtime && effectiveMatchPhase === 'PLAYING' && (
                <span className="inline-flex animate-pulse items-center rounded-full border border-amber-400/70 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[8px] font-extrabold text-amber-200">
                  OT
                </span>
              )}
              {connState === 'connected' && !isReconnecting ? (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioOnce();
                    setSlotError(null);
                    setSlotSwitcherOpen(true);
                  }}
                  title="Tap to switch player or team"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[8px] font-extrabold tracking-wide text-emerald-300 transition-colors hover:border-emerald-300 hover:bg-emerald-500/25 sm:px-2 sm:text-[9px]"
                >
                  <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-400" />
                  <span>
                    {isUltraShortLand
                      ? selectedSlot.toUpperCase()
                      : `${isShortLand ? 'CONNECTED' : 'CONTROLLER CONNECTED'}${
                          connectedRoomCode || roomInput ? ` · ${connectedRoomCode || roomInput}` : ''
                        } · ${selectedSlot.toUpperCase()}`}
                  </span>
                  <ArrowLeftRight className="h-2.5 w-2.5 shrink-0 opacity-85" />
                </button>
              ) : connState === 'connecting' || (isReconnecting && !reconnectExhausted) ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/55 bg-amber-500/15 px-2 py-0.5 font-mono text-[8px] font-extrabold text-amber-200 sm:text-[9px]">
                  <Loader2 className="h-2.5 w-2.5 shrink-0 animate-spin" />
                  <span>RECONNECTING…</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/60 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[8px] font-extrabold text-rose-200 sm:text-[9px]">
                  <WifiOff className="h-2.5 w-2.5 shrink-0" />
                  <span>NOT CONNECTED</span>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioOnce();
                      reconnectAttemptRef.current = 0;
                      setReconnectExhausted(false);
                      setIsReconnecting(true);
                      setReconnectStatus(`Reconnecting to Room ${roomInput}…`);
                      handleConnectRoom(roomInput, true, { preserveOverlay: true });
                    }}
                    className="ml-0.5 inline-flex cursor-pointer items-center gap-0.5 rounded-full bg-rose-500 px-1.5 py-0.5 text-[8px] font-extrabold text-white hover:bg-rose-400"
                  >
                    <RefreshCw className="h-2.5 w-2.5" />
                    Reconnect
                  </button>
                </span>
              )}
            </div>
          </div>

          {/* Row 2: Compact Action Controls (zero clipping on 320px portrait & 568px/667px short landscape) */}
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1">
            <div className="flex shrink-0 items-center gap-1">
              {bracketItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioOnce();
                    setLiveBracketModalOpen(true);
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded border px-1.5 py-1 font-mono text-[9.5px] font-extrabold transition-colors ${
                    liveBracketModalOpen
                      ? 'border-amber-300 bg-amber-500/25 text-amber-200'
                      : 'border-amber-400/50 bg-amber-500/12 text-amber-300 hover:bg-amber-500/22'
                  }`}
                  title="Show Tournament Bracket"
                  aria-label="Show Tournament Bracket"
                >
                  <Trophy className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden min-[440px]:inline">Bracket</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowLivePitch((v) => !v)}
                className={`inline-flex cursor-pointer items-center rounded border p-1 ${
                  showLivePitch
                    ? 'border-sky-400/60 bg-sky-500/20 text-sky-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
                title="Toggle Live Arena View"
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
              {canPlayerPause && effectiveMatchPhase !== 'GAME_OVER' && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioOnce();
                      sendAction('pause');
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded border px-1.5 py-1 font-mono text-[9.5px] font-extrabold shadow-sm transition-colors ${
                      effectiveMatchPhase === 'PAUSED'
                        ? 'border-emerald-300 bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                        : 'border-yellow-300 bg-yellow-400 text-slate-950 hover:bg-yellow-300'
                    }`}
                    title={
                      effectiveMatchPhase === 'PAUSED'
                        ? 'Resume room match'
                        : 'Pause your room match'
                    }
                  >
                    {effectiveMatchPhase === 'PAUSED' ? (
                      <Play className="h-3 w-3 fill-current" />
                    ) : (
                      <Pause className="h-3 w-3 fill-current" />
                    )}
                    <span className="hidden min-[380px]:inline">
                      {effectiveMatchPhase === 'PAUSED' ? 'Resume' : 'Pause'}
                    </span>
                  </button>
                )}
              <button
                type="button"
                onClick={() => {
                  unlockAudioOnce();
                  setSettingsOpen(true);
                }}
                className="inline-flex cursor-pointer items-center rounded border border-slate-700 bg-slate-900 p-1 text-slate-200 hover:bg-slate-800"
                title="Controller Settings"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-200 hover:bg-slate-800 sm:px-2 sm:py-1"
                title="Toggle Fullscreen"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3 w-3" />
                ) : (
                  <Maximize2 className="h-3 w-3" />
                )}
                <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Team & Slot Badge (hidden on compact phones & fullscreen so Live Arena + Boost never clip!) */}
        {!isFullscreen && !isCompactControls && (
          <div className="flex shrink-0 items-center justify-between gap-2 rounded-lg bg-slate-900/90 px-2 py-0.5 font-mono text-[8.5px] uppercase text-slate-300">
            <span className="truncate">
              {lobby?.matchTitle
                ? `${lobby.matchTitle} · `
                : lobby?.roomLabel
                  ? `${lobby.roomLabel} · `
                  : ''}
              {isHomeSlot(selectedSlot, activeMode) ? homeTeamLabel : awayTeamLabel}
            </span>
            <span className="shrink-0 font-bold text-sky-300">{selectedSlot.toUpperCase()}</span>
          </div>
        )}
        {!isFullscreen && !isCompactControls && lobby?.matchStakes && effectiveMatchPhase === 'READY' && (
          <div className="shrink-0 truncate rounded-md border border-white/10 bg-slate-950/80 px-2 py-0.5 text-center font-mono text-[8px] font-semibold text-amber-200">
            {lobby.matchStakes}
          </div>
        )}

        {/* iOS Safari Fullscreen Fallback Tip */}
        {iosFullscreenHint && (
          <div
            onClick={() => setIosFullscreenHint(null)}
            className="cursor-pointer rounded-lg border border-sky-400/50 bg-sky-500/20 px-2 py-1 text-center font-mono text-[9px] font-bold text-sky-100"
          >
            {iosFullscreenHint}
          </div>
        )}

        {/* Auto-Transfer Victory Banner */}
        {transferBanner && (
          <div className="rounded-xl border border-amber-400/60 bg-amber-500/20 px-2.5 py-1 text-center font-mono text-[10px] font-extrabold text-amber-200">
            {transferBanner}
          </div>
        )}

        {/* Opponent Arrived / It's Your Turn Toast */}
        {opponentArrivedToast && (
          <div className="animate-pulse rounded-xl border border-emerald-400/80 bg-emerald-500/25 px-2.5 py-1.5 text-center font-mono text-[10px] font-extrabold text-emerald-200 shadow-lg shadow-emerald-500/20">
            IT&apos;S YOUR TURN! Opponent arrived — Fix your setup &amp; tap READY!
          </div>
        )}

        {/* Just Entered Turn Room Banner (during READY warmup) */}
        {justEnteredTurnRoom &&
          effectiveMatchPhase === 'READY' &&
          !lobby?.waitingForOpponent &&
          !opponentArrivedToast && (
            <div className="rounded-xl border border-amber-400/70 bg-amber-500/15 px-2.5 py-1.5 text-center font-mono text-[9px] font-extrabold text-amber-200">
              ⚡ IT&apos;S YOUR TURN — Fix your setup/colors &amp; position first, then tap READY!
            </div>
          )}

        {/* Live 3:2 Interpolated On-Screen Arena View */}
        {showLivePitch && (
          <ControllerLivePitch
            frameRef={liveFrameRef}
            mySlot={selectedSlot}
            mode={activeMode}
            scoreLabel={liveScoreHud}
            overtime={Boolean(frameHud?.overtime)}
            deadlockCount={
              effectiveMatchPhase === 'PLAYING' ? (frameHud?.deadlockCount ?? null) : null
            }
            idleCountdown={
              effectiveMatchPhase === 'PLAYING' ? (frameHud?.idleCountdown ?? null) : null
            }
            flippedOverhead={Boolean(
              lobby?.flippedOverheadBySlot?.[selectedSlot] ?? lobby?.flippedOverhead,
            )}
            layout={layout}
            ultraCompact={isUltraShortLand}
          />
        )}

        {/* PRE-MATCH POSITIONING READY / FIX SETUP BUTTONS (Always pops up in READY or Standby!) */}
        {(effectiveMatchPhase === 'READY' || lobby?.tournamentStarted === false) && (() => {
          const bracketAlreadyProgressed = bracketItems.some(
            (b) => !b.isBye && (b.status === 'LIVE' || b.status === 'FINISHED'),
          );
          const isLockedInPreTournamentStandby =
            lobby?.tournamentStarted === false &&
            (lobby?.roomLabel === '1v1 Queue Standby' || !bracketAlreadyProgressed);
          const isSumoPositioning = frameHud?.gameType === 'sumo';
          const sumoMyReady =
            selectedSlot === 'p1' ? Boolean(frameHud?.sumoP1Ready) : Boolean(frameHud?.sumoP2Ready);
          const sumoOppReady =
            selectedSlot === 'p1' ? Boolean(frameHud?.sumoP2Ready) : Boolean(frameHud?.sumoP1Ready);
          const displayReadyCount = isSumoPositioning
            ? (frameHud?.sumoP1Ready ? 1 : 0) + (frameHud?.sumoP2Ready ? 1 : 0)
            : readyCount;
          const displayTotalCount = isSumoPositioning ? 2 : Math.max(connectedCount, 1);
          const effectiveReady = isSumoPositioning ? sumoMyReady : isReady;
          return (
          <div className="flex shrink-0 flex-col gap-0.5">
            {!isCompactControls && (
              <div className="flex items-center justify-between font-mono text-[8.5px] uppercase text-sky-300">
                <span className="truncate">
                  {isLockedInPreTournamentStandby
                    ? lobby?.roomLabel === '1v1 Queue Standby'
                      ? 'In Queue · Waiting for Next Opponent'
                      : 'Standby · Waiting for Management to Start'
                    : isSumoPositioning
                      ? sumoMyReady && sumoOppReady
                        ? 'Both Ready · Revealing!'
                        : sumoMyReady
                          ? 'You Ready · Waiting for Opponent'
                          : sumoOppReady
                            ? 'Opponent Ready · Position & Tap Ready'
                            : 'Position Your Car · Tap Ready'
                      : isReady
                        ? 'Ready! Waiting for others'
                        : 'Fix Setup & Position, Then Ready'}
                </span>
                <span className="shrink-0 font-bold text-emerald-300">
                  {displayReadyCount}/{displayTotalCount} Ready
                </span>
              </div>
            )}
            <div className="flex items-stretch gap-1">
              <button
                type="button"
                onClick={() => {
                  unlockAudioOnce();
                  setActiveWheel(null);
                  setFixSetupOpen(true);
                }}
                className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1 rounded-xl border border-sky-400/60 bg-sky-500/15 px-2 py-1 font-mono text-[9px] font-extrabold text-sky-200 transition-colors hover:bg-sky-500/25 active:scale-95 sm:py-1.5 sm:text-[9.5px]"
                title="Customize name, team, colors & controller before kickoff"
              >
                <Palette className="h-3 w-3" />
                <span>{isCompactControls ? 'Setup' : 'Fix Setup'}</span>
              </button>
              <button
                type="button"
                disabled={isLockedInPreTournamentStandby}
                onClick={handleToggleReady}
                className={`flex flex-1 items-center justify-center gap-1 rounded-xl border-2 py-1 font-display text-[10.5px] font-extrabold tracking-wider transition-all sm:py-1.5 sm:text-[11px] ${
                  isLockedInPreTournamentStandby
                    ? 'cursor-not-allowed border-amber-500/50 bg-amber-500/15 text-amber-200 opacity-90'
                    : effectiveReady
                      ? 'cursor-pointer border-red-400/80 bg-red-500/20 text-red-200 hover:bg-red-500/30 active:scale-95'
                      : 'animate-pulse cursor-pointer border-emerald-400 bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/35 hover:bg-emerald-400 active:scale-95'
                }`}
              >
                {isLockedInPreTournamentStandby ? (
                  <>
                    <Lock className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
                    <span className="truncate">
                      {lobby?.roomLabel === '1v1 Queue Standby'
                        ? 'IN QUEUE…'
                        : isCompactControls
                          ? 'STANDBY'
                          : 'STANDBY · WAIT FOR START'}
                    </span>
                  </>
                ) : (
                  <>
                    {effectiveReady ? <X className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> : <CheckCircle2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
                    {effectiveReady
                      ? `CANCEL (${displayReadyCount}/${displayTotalCount})`
                      : isCompactControls
                        ? `READY (${displayReadyCount}/${displayTotalCount})`
                        : justEnteredTurnRoom
                          ? 'TAP WHEN READY'
                          : 'READY'}
                  </>
                )}
              </button>
            </div>
          </div>
          );
        })()}

        {/* Speed Selector + HOLD BOOST (Combined into ONE compact row on short portrait & landscape phones so Live Arena + Boost never clip!) */}
        <div
          className={`flex shrink-0 ${
            isCompactControls && !hideBoost ? 'flex-row items-stretch gap-1' : 'flex-col gap-1'
          }`}
        >
          <div className={`flex flex-col gap-0.5 ${isCompactControls && !hideBoost ? 'flex-1' : 'w-full'}`}>
            {!isCompactControls && (
              <div className="flex items-center justify-between font-mono text-[8.5px] uppercase tracking-wider text-slate-400">
                <span>Speed</span>
                <span className={boostHeld ? 'font-bold text-amber-300' : 'text-slate-200'}>
                  {boostHeld ? `BOOST · ${pwmValue} PWM` : `${pwmValue} PWM`}
                </span>
              </div>
            )}
            <div className="grid h-full grid-cols-3 gap-0.5 rounded-xl bg-slate-950 p-0.5">
              {(['low', 'med', 'high'] as const).map((preset) => {
                const active = speedPreset === preset && !boostHeld;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      unlockAudioOnce();
                      setSpeedPreset(preset);
                      speedPresetRef.current = preset;
                      if (!boostHeldRef.current) {
                        effectiveSpeedRef.current = SPEED_PRESET_LEVEL[preset];
                      }
                    }}
                    style={active ? { backgroundColor: bodyHex, color: bodyInk } : undefined}
                    className={`cursor-pointer rounded-lg py-1 font-mono text-[9px] font-bold uppercase transition-colors sm:text-[9.5px] ${
                      active ? 'shadow' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {isCompactControls ? preset[0].toUpperCase() : preset}
                  </button>
                );
              })}
            </div>
          </div>

          {!hideBoost && (
            <button
              ref={boostBtnRef}
              type="button"
              onPointerDown={handleBoostPointerDown}
              onPointerUp={handleBoostPointerUp}
              onPointerCancel={handleBoostPointerUp}
              onLostPointerCapture={(e) => releaseBoost(e.pointerId)}
              style={{ touchAction: 'none' }}
              className={`flex shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-2 py-1 font-display text-[10px] font-extrabold tracking-wider transition-colors sm:gap-1 sm:py-1.5 sm:text-[11px] ${
                isCompactControls ? 'min-w-[46%]' : 'w-full'
              } ${
                boostHeld && boostEnergy > 0
                  ? 'border-amber-300 bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/40'
                  : 'border-amber-400/50 bg-amber-500/15 text-amber-300'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <Zap className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                <span ref={boostLabelRef}>
                  {boostEnergy <= 0
                    ? 'EMPTY'
                    : boostHeld
                      ? 'BOOST!'
                      : `BOOST ${boostEnergy}%`}
                </span>
              </span>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-950/80">
                <div
                  ref={boostBarFillRef}
                  className={`h-full rounded-full ${
                    boostEnergy <= 15
                      ? 'bg-rose-500'
                      : boostHeld
                        ? 'bg-white'
                        : 'bg-gradient-to-r from-amber-400 to-emerald-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, boostEnergy))}%` }}
                />
              </div>
            </button>
          )}
        </div>
      </div>
    );
  };

  // Compute scoring team visual accent for GOAL! flash
  const goalScorerAccent =
    frameHud?.lastScorer ? getTeamAccent(frameHud.lastScorer, frameHud.mode) : 'orange';
  const goalScorerName =
    frameHud?.lastScorer === 'home'
      ? homeTeamLabel
      : frameHud?.lastScorer === 'away'
        ? awayTeamLabel
        : '';

  // Compute standalone GAME_OVER outcome
  const myTeamSide: TeamSide = isHomeSlot(selectedSlot, activeMode) ? 'home' : 'away';
  const standaloneScoreHome = frameHud?.scoreHome ?? 0;
  const standaloneScoreAway = frameHud?.scoreAway ?? 0;
  const standaloneMyScore = myTeamSide === 'home' ? standaloneScoreHome : standaloneScoreAway;
  const standaloneOppScore = myTeamSide === 'home' ? standaloneScoreAway : standaloneScoreHome;
  const standaloneOutcome =
    standaloneMyScore > standaloneOppScore
      ? 'YOU WIN!'
      : standaloneMyScore < standaloneOppScore
        ? 'YOU LOSE'
        : 'FULL TIME · DRAW';

  // ============================================================================
  // POST-WIN / ELIMINATED BRACKET POV HUB (Live Bracket + Inline 3D Spectator + "IT'S YOUR TURN!")
  // Keeps PhoneControllerPage mounted so background Waiting Room link & live tournament_meta stay active!
  // ============================================================================
  if (showBracketHub && bracketHubContext && !championPacket) {
    const destClean = bracketHubContext.destRoomCode
      ? sanitizeRoomCode(bracketHubContext.destRoomCode)
      : '';
    const ownRoomConnected =
      connState === 'connected' && (!destClean || connectedRoomCode === destClean);

    return (
      <PlayerBracketHub
        context={bracketHubContext}
        bracket={bracketItems}
        availableRooms={availableRooms}
        ownRoomConnected={ownRoomConnected}
        ownRoomLabel={lobby?.roomLabel || bracketHubContext.destRoomLabel}
        yourTurn={yourTurnNotice}
        onEnterOwnRoom={handleEnterOwnRoom}
        onWarmUpCar={
          bracketHubContext.mode === 'winner_waiting' && !yourTurnNotice
            ? () => {
                silentBracketBgRef.current = false;
                showBracketHubRef.current = false;
                setShowBracketHub(false);
                if (connStateRef.current !== 'connected' && destClean.length >= 4) {
                  setTransferringInfo({
                    targetRoomCode: destClean,
                    bannerText: 'Opening your Waiting Room…',
                  });
                }
              }
            : undefined
        }
        onExitToSetup={() => {
          handleLeaveToSetup();
        }}
      />
    );
  }

  // ============================================================================
  // ACTIVE CONTROLLER SHELL (Responsive Landscape + Portrait + iOS Safe-Area Insets)
  // Allow native touch scroll & 2-finger pinch-zoom whenever any modal/bracket is open!
  // ============================================================================
  const anyModalOpen = Boolean(
    outcomeModal ||
      liveBracketModalOpen ||
      phoneHistoryOpen ||
      settingsOpen ||
      showBracketHub ||
      fixSetupOpen,
  );
  return (
    <div
      className={`fixed flex select-none flex-col overflow-hidden overscroll-none bg-[#060d19] text-slate-100 ${
        anyModalOpen ? 'touch-auto' : 'touch-none'
      }`}
      style={{
        top: liveViewport ? `${liveViewport.top}px` : '0px',
        left: liveViewport ? `${liveViewport.left}px` : '0px',
        width: liveViewport ? `${liveViewport.w}px` : '100dvw',
        height: liveViewport ? `${liveViewport.h}px` : '100dvh',
        overscrollBehavior: 'none',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
      }}
    >
      {/* Main Control Surface */}
      {controlStyle === 'erovoutika' ? (
        isPortrait ? (
          /* PORTRAIT EROVOUTIKA LAYOUT: Spacious Controls/MiniPitch Top + Wide Dual Pads Bottom */
          <div
            className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
              isUltraShortPortrait ? 'gap-1.5 p-1.5' : 'gap-2 p-2 sm:p-2.5'
            }`}
          >
            {renderMiddleControls('portrait-top')}
            <div
              className={`grid flex-1 grid-cols-2 gap-2 sm:gap-2.5 ${
                isUltraShortPortrait ? 'min-h-[136px]' : 'min-h-[168px] sm:min-h-[195px]'
              }`}
            >
              {/* LEFT PAD: Vertical Throttle */}
              <div
                ref={leftPadRef}
                onPointerDown={handleLeftDown}
                onPointerMove={handleLeftMove}
                onPointerUp={handleLeftUp}
                onPointerCancel={handleLeftUp}
                onLostPointerCapture={(e) => releaseLeftPad(e.pointerId)}
                className="relative flex min-w-0 flex-col items-center justify-between overflow-hidden rounded-[1.5rem] border-2 bg-slate-900/80 py-2.5 shadow-inner sm:rounded-[1.75rem] sm:py-3"
                style={{ touchAction: 'none', borderColor: leftActive ? bodyHex : `${bodyHex}66` }}
              >
                <div className="pointer-events-none flex flex-col items-center gap-0.5 font-mono text-[10px] font-bold tracking-widest text-slate-300">
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                  <span>FWD</span>
                </div>
                <div className="pointer-events-none relative flex flex-1 items-center justify-center">
                  <div className="h-20 w-1.5 rounded-full bg-slate-800/90 min-[375px]:h-24" />
                  <div
                    ref={leftKnobElRef}
                    className="absolute flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 shadow-2xl will-change-transform min-[375px]:h-16 min-[375px]:w-16"
                    style={{
                      backgroundColor: bodyHex,
                      color: bodyInk,
                      borderColor:
                        bodyInk === '#0f172a' ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.85)',
                      transform: 'translate3d(0, 0px, 0)',
                    }}
                  >
                    <ChevronUp className="h-4 w-4 -mb-0.5" />
                    <ChevronDown className="h-4 w-4 -mt-0.5" />
                  </div>
                </div>
                <div className="pointer-events-none flex flex-col items-center gap-0.5 font-mono text-[10px] font-bold tracking-widest text-slate-300">
                  <span>BWD</span>
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                </div>
              </div>

              {/* RIGHT PAD: Horizontal Steering */}
              <div
                ref={rightPadRef}
                onPointerDown={handleRightDown}
                onPointerMove={handleRightMove}
                onPointerUp={handleRightUp}
                onPointerCancel={handleRightUp}
                onLostPointerCapture={(e) => releaseRightPad(e.pointerId)}
                className="relative flex min-w-0 items-center justify-between overflow-hidden rounded-[1.5rem] border-2 bg-slate-900/80 px-2 shadow-inner sm:rounded-[1.75rem] sm:px-2.5"
                style={{ touchAction: 'none', borderColor: rightActive ? armHex : `${armHex}66` }}
              >
                <div className="pointer-events-none flex flex-col items-center gap-0.5 font-mono text-[10px] font-bold tracking-widest text-slate-300">
                  <ChevronLeft className="h-4 w-4 text-slate-400" />
                  <span>L</span>
                </div>
                <div className="pointer-events-none relative flex min-w-0 flex-1 items-center justify-center">
                  <div className="h-1.5 w-16 rounded-full bg-slate-800/90 min-[375px]:w-24" />
                  <div
                    ref={rightKnobElRef}
                    className="absolute flex h-12 w-12 items-center justify-center rounded-full border-2 shadow-2xl will-change-transform min-[375px]:h-16 min-[375px]:w-16"
                    style={{
                      backgroundColor: armHex,
                      color: armInk,
                      borderColor:
                        armInk === '#0f172a' ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.85)',
                      transform: 'translate3d(0px, 0, 0)',
                    }}
                  >
                    <ChevronLeft className="h-4 w-4 -mr-0.5" />
                    <ChevronRight className="h-4 w-4 -ml-0.5" />
                  </div>
                </div>
                <div className="pointer-events-none flex flex-col items-center gap-0.5 font-mono text-[10px] font-bold tracking-widest text-slate-300">
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                  <span>R</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* LANDSCAPE EROVOUTIKA DUAL-PAD CONTROLLER: Left FWD/BWD · Wider Center Live Arena · Right LEFT/RIGHT */
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,0.88fr)_minmax(0,1.62fr)_minmax(0,0.88fr)] gap-1.5 overflow-hidden p-1.5 sm:gap-3 sm:p-3">
            {/* LEFT PAD: Vertical Throttle */}
            <div
              ref={leftPadRef}
              onPointerDown={handleLeftDown}
              onPointerMove={handleLeftMove}
              onPointerUp={handleLeftUp}
              onPointerCancel={handleLeftUp}
              onLostPointerCapture={(e) => releaseLeftPad(e.pointerId)}
              className="relative flex min-w-0 flex-col items-center justify-between overflow-hidden rounded-[1.5rem] border-2 bg-slate-900/80 py-2.5 shadow-inner sm:rounded-[2rem] sm:py-4"
              style={{ touchAction: 'none', borderColor: leftActive ? bodyHex : `${bodyHex}66` }}
            >
              <div className="pointer-events-none flex flex-col items-center gap-0.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 sm:text-[11px]">
                <ChevronUp className="h-4 w-4 text-slate-400" />
                <span>FWD</span>
              </div>

              <div className="pointer-events-none relative flex flex-1 items-center justify-center">
                <div className="h-20 w-1.5 rounded-full bg-slate-800/90 sm:h-28" />
                <div
                  ref={leftKnobElRef}
                  className="absolute flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 shadow-2xl will-change-transform min-[700px]:h-16 min-[700px]:w-16 lg:h-20 lg:w-20"
                  style={{
                    backgroundColor: bodyHex,
                    color: bodyInk,
                    borderColor:
                      bodyInk === '#0f172a' ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.85)',
                    transform: 'translate3d(0, 0px, 0)',
                  }}
                >
                  <ChevronUp className="h-4 w-4 -mb-0.5" />
                  <ChevronDown className="h-4 w-4 -mt-0.5" />
                </div>
              </div>

              <div className="pointer-events-none flex flex-col items-center gap-0.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 sm:text-[11px]">
                <span>BWD</span>
                <ChevronDown className="h-4 w-4 text-slate-400" />
              </div>
            </div>

            {renderMiddleControls('erovoutika-land')}

            {/* RIGHT PAD: Horizontal Steering */}
            <div
              ref={rightPadRef}
              onPointerDown={handleRightDown}
              onPointerMove={handleRightMove}
              onPointerUp={handleRightUp}
              onPointerCancel={handleRightUp}
              onLostPointerCapture={(e) => releaseRightPad(e.pointerId)}
              className="relative flex min-w-0 items-center justify-between overflow-hidden rounded-[1.5rem] border-2 bg-slate-900/80 px-2 shadow-inner sm:rounded-[2rem] sm:px-4"
              style={{ touchAction: 'none', borderColor: rightActive ? armHex : `${armHex}66` }}
            >
              <div className="pointer-events-none flex shrink-0 flex-col items-center gap-0.5 font-mono text-[9.5px] font-bold tracking-widest text-slate-300 sm:text-[11px]">
                <ChevronLeft className="h-4 w-4 text-slate-400" />
                <span>{isShortLand ? 'L' : 'LEFT'}</span>
              </div>

              <div className="pointer-events-none relative flex min-w-0 flex-1 items-center justify-center">
                <div className="h-1.5 w-16 rounded-full bg-slate-800/90 min-[700px]:w-24 sm:w-28" />
                <div
                  ref={rightKnobElRef}
                  className="absolute flex h-12 w-12 items-center justify-center rounded-full border-2 shadow-2xl will-change-transform min-[700px]:h-16 min-[700px]:w-16 lg:h-20 lg:w-20"
                  style={{
                    backgroundColor: armHex,
                    color: armInk,
                    borderColor:
                      armInk === '#0f172a' ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.85)',
                    transform: 'translate3d(0px, 0, 0)',
                  }}
                >
                  <ChevronLeft className="h-4 w-4 -mr-0.5" />
                  <ChevronRight className="h-4 w-4 -ml-0.5" />
                </div>
              </div>

              <div className="pointer-events-none flex shrink-0 flex-col items-center gap-0.5 font-mono text-[9.5px] font-bold tracking-widest text-slate-300 sm:text-[11px]">
                <ChevronRight className="h-4 w-4 text-slate-400" />
                <span>{isShortLand ? 'R' : 'RIGHT'}</span>
              </div>
            </div>
          </div>
        )
      ) : controlStyle === 'joystick' ? (
        isPortrait ? (
          /* PORTRAIT 360° JOYSTICK LAYOUT: Top Controls + Bottom Dual-Thumb Stick & Big Boost */
          <div
            className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
              isUltraShortPortrait ? 'gap-1.5 p-1.5' : 'gap-2 p-2 sm:gap-2.5 sm:p-2.5'
            }`}
          >
            {renderMiddleControls('portrait-top', true)}
            <div
              className={`grid flex-1 grid-cols-12 gap-2 sm:gap-2.5 ${
                isUltraShortPortrait ? 'min-h-[136px]' : 'min-h-[176px] sm:min-h-[210px]'
              }`}
            >
              <div
                ref={joyPadRef}
                onPointerDown={handleJoyDown}
                onPointerMove={handleJoyMove}
                onPointerUp={handleJoyUp}
                onPointerCancel={handleJoyUp}
                onLostPointerCapture={(e) => releaseJoyPad(e.pointerId)}
                className="relative col-span-8 min-w-0 overflow-hidden rounded-[1.5rem] border-2 bg-slate-900/80 shadow-inner sm:rounded-[1.75rem]"
                style={{ touchAction: 'none', borderColor: joyActive ? bodyHex : `${bodyHex}66` }}
              >
                <div
                  ref={joyRingElRef}
                  className={`pointer-events-none absolute flex items-center justify-center rounded-full border-2 border-dashed border-slate-700/90 bg-slate-950/60 ${
                    isTinyJoystick
                      ? 'h-24 w-24'
                      : 'h-32 w-32 min-[375px]:h-36 min-[375px]:w-36'
                  }`}
                  style={{
                    left: '50%',
                    top: '50%',
                    transform: 'translate(-50%, -50%)',
                    opacity: joyActive ? 1 : 0.78,
                  }}
                >
                  <span className="absolute top-1.5 font-mono text-[9px] font-bold text-slate-400">▲</span>
                  <span className="absolute bottom-1.5 font-mono text-[9px] font-bold text-slate-400">▼</span>
                  <span className="absolute left-2 font-mono text-[9px] font-bold text-slate-400">◀</span>
                  <span className="absolute right-2 font-mono text-[9px] font-bold text-slate-400">▶</span>
                  <div
                    ref={joyKnobElRef}
                    className={`flex items-center justify-center rounded-full border-2 shadow-2xl will-change-transform ${
                      isTinyJoystick
                        ? 'h-11 w-11'
                        : 'h-14 w-14 min-[375px]:h-16 min-[375px]:w-16'
                    }`}
                    style={{
                      backgroundColor: bodyHex,
                      color: bodyInk,
                      borderColor:
                        bodyInk === '#0f172a' ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.85)',
                      transform: 'translate3d(0px, 0px, 0)',
                    }}
                  >
                    <Gamepad2 className={isTinyJoystick ? 'h-4 w-4 opacity-90' : 'h-5 w-5 opacity-90 min-[375px]:h-6 min-[375px]:w-6'} />
                  </div>
                </div>
              </div>
              <button
                ref={boostBtnRef}
                type="button"
                onPointerDown={handleBoostPointerDown}
                onPointerUp={handleBoostPointerUp}
                onPointerCancel={handleBoostPointerUp}
                onLostPointerCapture={(e) => releaseBoost(e.pointerId)}
                style={{ touchAction: 'none' }}
                className={`col-span-4 flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[1.5rem] border-2 px-1.5 font-display text-xs font-extrabold tracking-wider transition-colors min-[375px]:gap-2 min-[375px]:rounded-[1.75rem] min-[375px]:px-3 min-[375px]:text-sm ${
                  boostHeld && boostEnergy > 0
                    ? 'border-amber-300 bg-amber-500 text-slate-950 shadow-xl shadow-amber-500/40'
                    : 'border-amber-400/55 bg-amber-500/15 text-amber-300'
                }`}
              >
                <Zap className="h-6 w-6 min-[375px]:h-7 min-[375px]:w-7" />
                <span ref={boostLabelRef} className="max-w-full truncate">
                  {boostEnergy <= 0
                    ? 'EMPTY'
                    : boostHeld
                      ? 'BOOST!'
                      : `BOOST ${boostEnergy}%`}
                </span>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-950/80">
                  <div
                    ref={boostBarFillRef}
                    className={`h-full rounded-full ${
                      boostEnergy <= 15
                        ? 'bg-rose-500'
                        : boostHeld
                          ? 'bg-white'
                          : 'bg-gradient-to-r from-amber-400 to-emerald-400'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, boostEnergy))}%` }}
                  />
                </div>
              </button>
            </div>
          </div>
        ) : (
          /* LANDSCAPE 360° JOYSTICK CONTROLLER: Large Analog Stick Left + Controls Right */
          <div className="grid min-h-0 flex-1 grid-cols-12 gap-2 overflow-hidden p-1.5 sm:gap-3 sm:p-3">
            <div
              ref={joyPadRef}
              onPointerDown={handleJoyDown}
              onPointerMove={handleJoyMove}
              onPointerUp={handleJoyUp}
              onPointerCancel={handleJoyUp}
              onLostPointerCapture={(e) => releaseJoyPad(e.pointerId)}
              className="relative col-span-5 min-w-0 overflow-hidden rounded-[1.5rem] border-2 bg-slate-900/80 shadow-inner sm:rounded-[2rem]"
              style={{ touchAction: 'none', borderColor: joyActive ? bodyHex : `${bodyHex}66` }}
            >
              <div
                ref={joyRingElRef}
                className={`pointer-events-none absolute flex items-center justify-center rounded-full border-2 border-dashed border-slate-700/90 bg-slate-950/60 ${
                  isTinyJoystick
                    ? 'h-24 w-24'
                    : 'h-32 w-32 min-[700px]:h-40 min-[700px]:w-40 lg:h-48 lg:w-48'
                }`}
                style={{
                  left: '50%',
                  top: '50%',
                  transform: 'translate(-50%, -50%)',
                  opacity: joyActive ? 1 : 0.78,
                }}
              >
                <span className="absolute top-1.5 font-mono text-[9px] font-bold text-slate-400 sm:top-2 sm:text-[10px]">▲</span>
                <span className="absolute bottom-1.5 font-mono text-[9px] font-bold text-slate-400 sm:bottom-2 sm:text-[10px]">▼</span>
                <span className="absolute left-2 font-mono text-[9px] font-bold text-slate-400 sm:left-2.5 sm:text-[10px]">◀</span>
                <span className="absolute right-2 font-mono text-[9px] font-bold text-slate-400 sm:right-2.5 sm:text-[10px]">▶</span>

                <div
                  ref={joyKnobElRef}
                  className={`flex items-center justify-center rounded-full border-2 shadow-2xl will-change-transform ${
                    isTinyJoystick
                      ? 'h-11 w-11'
                      : 'h-14 w-14 min-[700px]:h-16 min-[700px]:w-16 lg:h-20 lg:w-20'
                  }`}
                  style={{
                    backgroundColor: bodyHex,
                    color: bodyInk,
                    borderColor:
                      bodyInk === '#0f172a' ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.85)',
                    transform: 'translate3d(0px, 0px, 0)',
                  }}
                >
                  <Gamepad2 className={isTinyJoystick ? 'h-4 w-4 opacity-90' : 'h-5 w-5 opacity-90 min-[700px]:h-6 min-[700px]:w-6'} />
                </div>
              </div>
            </div>

            {renderMiddleControls('side')}
          </div>
        )
      ) : (
        /* PC / LAPTOP KEYBOARD CONTROLLER: Live Keycap Telemetry + Controls */
        <div
          className={
            isPortrait
              ? 'flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2'
              : 'grid min-h-0 flex-1 grid-cols-12 gap-2.5 overflow-hidden p-2.5 sm:gap-3 sm:p-3'
          }
        >
          {isPortrait && renderMiddleControls('portrait-top')}

          <div
            className={`${
              isPortrait ? 'flex-1 py-4' : 'col-span-5'
            } flex flex-col items-center justify-center gap-4 rounded-[2rem] border-2 border-slate-700/80 bg-slate-900/80 p-4 shadow-inner`}
          >
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-emerald-300">
              <Keyboard className="h-4 w-4" />
              PC / Laptop Keyboard Active
            </div>

            {/* Live WASD / Arrows Keycap Grid (with high-contrast ink on bright custom robot colors!) */}
            <div className="flex flex-col items-center gap-2">
              <div
                className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 font-mono text-sm font-extrabold transition-all ${
                  pressedKeys.KeyW || pressedKeys.ArrowUp
                    ? 'scale-95 border-white shadow-lg'
                    : 'border-slate-700 bg-slate-950 text-slate-300'
                }`}
                style={
                  pressedKeys.KeyW || pressedKeys.ArrowUp
                    ? { backgroundColor: bodyHex, color: bodyInk }
                    : undefined
                }
              >
                <span>W</span>
                <span className="text-[9px] opacity-75">↑ FWD</span>
              </div>
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 font-mono text-sm font-extrabold transition-all ${
                    pressedKeys.KeyA || pressedKeys.ArrowLeft
                      ? 'scale-95 border-white shadow-lg'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                  style={
                    pressedKeys.KeyA || pressedKeys.ArrowLeft
                      ? { backgroundColor: armHex, color: armInk }
                      : undefined
                  }
                >
                  <span>A</span>
                  <span className="text-[9px] opacity-75">← LEFT</span>
                </div>
                <div
                  className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 font-mono text-sm font-extrabold transition-all ${
                    pressedKeys.KeyS || pressedKeys.ArrowDown
                      ? 'scale-95 border-white shadow-lg'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                  style={
                    pressedKeys.KeyS || pressedKeys.ArrowDown
                      ? { backgroundColor: bodyHex, color: bodyInk }
                      : undefined
                  }
                >
                  <span>S</span>
                  <span className="text-[9px] opacity-75">↓ BWD</span>
                </div>
                <div
                  className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 font-mono text-sm font-extrabold transition-all ${
                    pressedKeys.KeyD || pressedKeys.ArrowRight
                      ? 'scale-95 border-white shadow-lg'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                  style={
                    pressedKeys.KeyD || pressedKeys.ArrowRight
                      ? { backgroundColor: armHex, color: armInk }
                      : undefined
                  }
                >
                  <span>D</span>
                  <span className="text-[9px] opacity-75">→ RIGHT</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-[10px] text-slate-400">
              <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
                <strong className="text-amber-300">Shift</strong> Boost
              </span>
              <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
                <strong className="text-sky-300">1 / 2 / 3</strong> Speed
              </span>
              <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
                <strong className="text-emerald-300">R</strong> Ready
              </span>
              {canPlayerPause && (
                <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
                  <strong className="text-white">Space</strong> Pause
                </span>
              )}
            </div>
          </div>

          {!isPortrait && renderMiddleControls('side')}
        </div>
      )}

      {/* ===================================================================== */}
      {/* NON-BLOCKING LIVE MATCH OVERLAYS (3-2-1-GO!, GOAL!, OVERTIME, PAUSED) */}
      {/* ===================================================================== */}

      {/* TOURNAMENT STARTING 3 · 2 · 1 · TOURNAMENT STARTED! Overlay */}
      {connState === 'connected' &&
        !settingsOpen &&
        lobby?.tournamentCountdown !== null &&
        lobby?.tournamentCountdown !== undefined &&
        !(lobby.tournamentCountdown === 0 && phoneVsOverlay) && (
          <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#020612]/70 px-4">
            <div
              className={`flex flex-col items-center gap-1.5 rounded-3xl border-2 px-8 py-5 text-center shadow-2xl ${
                lobby.tournamentCountdown === 0
                  ? 'animate-bounce border-emerald-400 bg-emerald-950/95 text-emerald-300'
                  : 'animate-pulse border-amber-400 bg-slate-950/95 text-white'
              }`}
            >
              <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.25em] text-amber-300">
                {lobby.tournamentCountdown === 0 ? 'UNLOCKED' : 'TOURNAMENT STARTING'}
              </span>
              <span className="font-display text-5xl font-black leading-none tracking-tight sm:text-6xl">
                {lobby.tournamentCountdown === 0
                  ? 'TOURNAMENT STARTED!'
                  : lobby.tournamentCountdown}
              </span>
              {lobby.tournamentCountdown === 0 && (
                <span className="font-mono text-[11px] font-bold text-white">
                  Tap READY now to begin your match!
                </span>
              )}
            </div>
          </div>
        )}

      {/* 3 · 2 · 1 · GO! Countdown Pulse Overlay */}
      {connState === 'connected' &&
        !settingsOpen &&
        ((frameHud?.phase === 'COUNTDOWN' && frameHud.countdownInt > 0) ||
          (frameHud?.phase === 'PLAYING' && frameHud.startFlash)) && (
          <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center">
            <div
              className={`flex flex-col items-center rounded-3xl border-2 px-8 py-4 shadow-2xl ${
                frameHud.phase === 'PLAYING'
                  ? 'animate-bounce border-emerald-400 bg-emerald-950/95 text-emerald-300'
                  : 'animate-pulse border-sky-400 bg-slate-950/95 text-white'
              }`}
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.26em] text-sky-300">
                {frameHud.phase === 'PLAYING' ? 'KICKOFF' : 'GET READY'}
              </span>
              <span className="font-display text-6xl font-black leading-none tracking-tight sm:text-7xl">
                {frameHud.phase === 'PLAYING' ? 'GO!' : frameHud.countdownInt}
              </span>
            </div>
          </div>
        )}

      {/* GOAL! Brief Team-Colored Celebration Flash */}
      {connState === 'connected' &&
        !settingsOpen &&
        frameHud?.goalBanner &&
        frameHud.lastScorer && (
          <div className="pointer-events-none fixed inset-x-0 top-3 z-30 flex justify-center px-4">
            <div
              className={`flex items-center gap-2.5 rounded-2xl border-2 px-5 py-2 shadow-2xl ${
                goalScorerAccent === 'blue'
                  ? 'border-sky-400 bg-sky-950/95 text-sky-200 shadow-sky-500/30'
                  : 'border-[#F05A1A] bg-orange-950/95 text-orange-200 shadow-[#F05A1A]/30'
              }`}
            >
              <Trophy className="h-5 w-5 text-amber-300" />
              <div className="text-center">
                <p className="font-display text-lg font-black uppercase leading-none tracking-wider text-white">
                  GOAL!
                </p>
                {goalScorerName && (
                  <p className="mt-0.5 font-mono text-[10px] font-bold uppercase">
                    {goalScorerName} · {frameHud.scoreHome} - {frameHud.scoreAway}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

      {/* MATCH PAUSED Unmistakable Overlay */}
      {connState === 'connected' &&
        effectiveMatchPhase === 'PLAYING' &&
        frameHud &&
        !frameHud.overtime &&
        frameHud.clockSec > 0 &&
        frameHud.clockSec <= 10 &&
        !settingsOpen &&
        !pendingTransfer &&
        !transferringInfo && (
          <FinalTenCountdown seconds={frameHud.clockSec} compact />
        )}
      {connState === 'connected' &&
        (frameHud?.phase === 'PAUSED' ||
          lobby?.matchPhase === 'PAUSED' ||
          effectiveMatchPhase === 'PAUSED') &&
        !settingsOpen &&
        !pendingTransfer &&
        !transferringInfo &&
        !isReconnecting && (
          <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-[#020612]/75 p-4">
            <div className="pointer-events-auto flex flex-col items-center gap-2 rounded-3xl border-2 border-amber-400/80 bg-slate-900/95 px-7 py-5 text-center shadow-2xl shadow-amber-500/20">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.22em] text-amber-300">
                <Pause className="h-3.5 w-3.5" />
                {canPlayerPause ? 'MATCH PAUSED' : 'MATCH PAUSED BY MANAGEMENT'}
              </div>
              <p className="font-display text-4xl font-black tracking-widest text-white">
                PAUSED
              </p>
              <p className="font-mono text-[11px] text-slate-300">
                {canPlayerPause
                  ? 'Tap Resume below or open Settings.'
                  : 'Stand by — a 3 · 2 · 1 countdown will play when Management resumes.'}
              </p>
              {canPlayerPause && (
                <button
                  type="button"
                  onClick={() => sendAction('pause')}
                  className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Resume Match
                </button>
              )}
            </div>
          </div>
        )}

      {/* ===================================================================== */}
      {/* IN-PLACE TRANSFERRING OVERLAY (Never flashes Setup form on win!)      */}
      {/* ===================================================================== */}
      {transferringInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/90 p-4">
          <div className="flex w-full max-w-sm flex-col items-center gap-3.5 rounded-3xl border-2 border-emerald-400/60 bg-slate-900 p-6 text-center shadow-2xl">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300">
                Advancing Winner
              </p>
              <h2 className="mt-1 font-display text-xl font-extrabold text-white">
                Advancing to Room {transferringInfo.targetRoomCode}…
              </h2>
              <p className="mt-1 font-mono text-xs text-slate-300">
                {transferringInfo.bannerText}
              </p>
              <p className="mt-1 font-mono text-[10px] text-sky-300">
                {isReconnecting ? reconnectStatus : statusMsg}
              </p>
            </div>
            {reconnectExhausted && (
              <div className="flex w-full gap-2">
                <button
                  type="button"
                  onClick={() => {
                    reconnectAttemptRef.current = 0;
                    setReconnectExhausted(false);
                    handleConnectRoom(transferringInfo.targetRoomCode, true, {
                      isTransfer: true,
                      preserveOverlay: true,
                    });
                  }}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry Transfer
                </button>
                <button
                  type="button"
                  onClick={handleLeaveToSetup}
                  className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  Setup
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* NON-BLOCKING RECONNECT PILL (Brief host failover / transient drop)    */}
      {/* Keeps controller pads visible & ready; only blocks if retries exhaust */}
      {/* ===================================================================== */}
      {isReconnecting && !transferringInfo && !reconnectExhausted && (
        <div className="pointer-events-none fixed inset-x-0 top-12 z-50 flex justify-center px-3">
          <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-amber-400/60 bg-slate-950/92 px-3.5 py-1.5 font-mono text-[11px] font-bold text-amber-200 shadow-lg">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-300" />
            <span>Reconnecting to room…</span>
          </div>
        </div>
      )}

      {isReconnecting && !transferringInfo && reconnectExhausted && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/90 p-4">
          <div className="flex w-full max-w-sm flex-col items-center gap-3.5 rounded-3xl border-2 border-amber-400/55 bg-slate-900 p-6 text-center shadow-2xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
              <WifiOff className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">
                Connection Lost
              </h2>
              <p className="mt-1 font-mono text-xs text-amber-200">{reconnectStatus}</p>
            </div>
            <div className="flex w-full gap-2">
              <button
                type="button"
                onClick={() => {
                  reconnectAttemptRef.current = 0;
                  setReconnectExhausted(false);
                  setReconnectStatus(`Reconnecting to Room ${roomInput}…`);
                  handleConnectRoom(roomInput, true, { preserveOverlay: true });
                }}
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Now
              </button>
              <button
                type="button"
                onClick={handleLeaveToSetup}
                className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Back to Setup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* LIVE TOURNAMENT BRACKET DRAWER (Always available via Header Button)   */}
      {/* ===================================================================== */}
      {liveBracketModalOpen && bracketItems.length > 0 && !outcomeModal && (() => {
        const myCurrentTeam = isHomeSlot(selectedSlot, activeMode) ? homeTeamLabel : awayTeamLabel;
        const currentMatchId = bracketItems.find(
          (b) =>
            (connectedRoomCode &&
              b.roomCode &&
              sanitizeRoomCode(b.roomCode) === connectedRoomCode) ||
            (lobby?.roomLabel &&
              b.label.trim().toUpperCase() === lobby.roomLabel.trim().toUpperCase()),
        )?.id;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Tournament Bracket"
            onClick={() => setLiveBracketModalOpen(false)}
            className="fixed inset-0 z-[55] flex items-center justify-center bg-[#020612]/90 p-2 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex h-[90dvh] max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-400/45 bg-[#070d19] text-slate-100 shadow-2xl sm:rounded-3xl"
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#040914] px-3.5 py-2.5 sm:px-5 sm:py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Trophy className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <h2 className="truncate font-display text-sm font-extrabold uppercase tracking-wider text-white sm:text-base">
                    Tournament Bracket
                  </h2>
                  {lobby?.roomLabel && (
                    <span className="hidden rounded border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-sky-300 sm:inline-block">
                      {lobby.roomLabel}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setLiveBracketModalOpen(false)}
                  aria-label="Close Tournament Bracket"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-1.5 sm:p-3.5">
                <ManagementStyleBracket
                  nodes={bracketItems}
                  myTeamName={myCurrentTeam}
                  highlightMatchId={currentMatchId}
                  showPlacementSection
                  compact
                  autoFit
                  className="min-h-0 flex-1"
                  layoutKey={`phone-live-${bracketItems.length}-${currentMatchId ?? ''}`}
                />
              </div>
              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/[0.08] bg-[#040914] px-3.5 py-2 sm:px-5">
                <button
                  type="button"
                  onClick={() => setLiveBracketModalOpen(false)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-1.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* UNIFIED TOURNAMENT WIN / LOSE + LIVE BRACKET MODAL (Green Win / Red X) */}
      {/* ===================================================================== */}
      {outcomeModal && (
        <TournamentOutcomeBracketModal
          outcome={outcomeModal.outcome}
          myTeamName={outcomeModal.myTeamName}
          homeTeam={outcomeModal.homeTeam}
          awayTeam={outcomeModal.awayTeam}
          scoreHome={outcomeModal.scoreHome}
          scoreAway={outcomeModal.scoreAway}
          matchLabel={outcomeModal.matchLabel}
          nextRoomLabel={outcomeModal.nextRoomLabel}
          opponentAlreadyHere={outcomeModal.opponentAlreadyHere}
          subtitle={outcomeModal.subtitle}
          bracket={bracketItems.length > 0 ? bracketItems : outcomeModal.bracket}
          highlightMatchId={outcomeModal.highlightMatchId}
          destMatchId={outcomeModal.destMatchId}
          showPlacementSection
          autoTransition={outcomeModal.outcome === 'win' || Boolean(outcomeModal.hasNextRoom)}
          pauseAutoTransition={phoneHistoryOpen}
          isFullscreen={isFullscreen}
          onEnterNextRoom={
            outcomeModal.outcome === 'win' || outcomeModal.hasNextRoom
              ? () => {
                  const pending = pendingNextRoomConnectRef.current;
                  pendingNextRoomConnectRef.current = null;
                  const fallbackMatch = outcomeModal.destMatchId
                    ? bracketItemsRef.current.find((b) => b.id === outcomeModal.destMatchId)
                    : undefined;
                  const targetCode = sanitizeRoomCode(
                    pending?.roomCode || fallbackMatch?.roomCode || roomInputRef.current,
                  );
                  if (
                    !pending &&
                    !fallbackMatch?.roomCode &&
                    connStateRef.current === 'connected' &&
                    targetCode === connectedRoomCodeRef.current
                  ) {
                    setOutcomeModal(null);
                    return;
                  }
                  const targetSlot = pending?.targetSlot ?? profileRef.current.slot;
                  const targetMode = pending?.targetMode ?? fallbackMatch?.mode ?? activeModeRef.current;
                  const targetSide: TeamSide =
                    pending?.targetSide ??
                    (isHomeSlot(targetSlot, targetMode) ? 'home' : 'away');

                  // Keep fullscreen continuous into the next room — never exit fullscreen automatically
                  if (!userExitedFsRef.current && typeof document !== 'undefined') {
                    const doc = document as Document & {
                      webkitFullscreenElement?: Element | null;
                      msFullscreenElement?: Element | null;
                    };
                    if (
                      doc.fullscreenElement ||
                      doc.webkitFullscreenElement ||
                      doc.msFullscreenElement
                    ) {
                      setIsFullscreen(true);
                    } else {
                      void requestLandscapeFullscreen();
                    }
                  }

                  // Keep controller shell mounted BEFORE closing outcomeModal so phone NEVER bounces back to Setup!
                  transferInFlightRef.current = true;
                  joinedOnceRef.current = true;
                  setIsReady(false);
                  isReadyRef.current = false;
                  setJustEnteredTurnRoom(true);
                  setReconnectExhausted(false);
                  setReconnectStatus(`Entering ${outcomeModal.nextRoomLabel || 'Next Room'}…`);
                  setIsReconnecting(true);
                  connStateRef.current = 'connecting';
                  setConnState('connecting');
                  outcomeModalRef.current = null;
                  setOutcomeModal(null);

                  if (targetCode.length >= 4) {
                    setRoomInput(targetCode);
                    roomInputRef.current = targetCode;
                    syncControllerUrlRoomCode(targetCode);
                    setSelectedSlot(targetSlot);
                    setLockedTeam(targetSide);
                    lockedTeamRef.current = targetSide;
                    activeModeRef.current = targetMode;
                    profileRef.current = {
                      ...profileRef.current,
                      slot: targetSlot,
                    };
                    handleConnectRoom(targetCode, true, {
                      isTransfer: true,
                      targetMode,
                      preserveOverlay: true,
                      silentBracketBg: false,
                    });
                  }
                }
              : undefined
          }
          onViewRankingHistory={() => {
            setPhoneHistoryOpen(true);
          }}
          onWatchLive={
            outcomeModal.outcome === 'lose' && !outcomeModal.hasNextRoom && bracketHubContext
              ? () => {
                  setOutcomeModal(null);
                  showBracketHubRef.current = true;
                  setShowBracketHub(true);
                }
              : undefined
          }
          onDismiss={
            outcomeModal.outcome !== 'win' && !outcomeModal.hasNextRoom
              ? () => {
                  setOutcomeModal(null);
                }
              : undefined
          }
          onExit={
            outcomeModal.outcome !== 'win' && !outcomeModal.hasNextRoom
              ? () => {
                  setOutcomeModal(null);
                  setChampionPacket(null);
                  setEliminatedInfo(null);
                  handleLeaveToSetup();
                }
              : undefined
          }
        />
      )}

      {/* ===================================================================== */}
      {/* VICTORY / NEXT ROOM POPUP MODAL (Always on top of GAME_OVER!)         */}
      {/* ===================================================================== */}
      {pendingTransfer && !outcomeModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#020612]/90 p-4">
          <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border-2 border-emerald-400/70 bg-slate-900 p-6 text-center shadow-2xl">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400">
              <Trophy className="h-8 w-8" />
            </div>
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300">
                Next Tournament Match
              </p>
              <h2 className="mt-1 font-display text-3xl font-extrabold text-emerald-300">
                {standaloneMyScore < standaloneOppScore ? 'NEXT ROOM READY' : 'YOU WIN!'}
              </h2>
              <p className="mt-1.5 font-mono text-xs text-slate-300">
                {pendingTransfer.roomLabel || pendingTransfer.bannerText}
              </p>
              {transferCountdown !== null && transferCountdown > 0 && (
                <p className="mt-2 font-mono text-[11px] font-bold text-emerald-300">
                  Auto-entering in {transferCountdown}…
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleProceedNextMatch}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3.5 font-display text-sm font-extrabold text-slate-950 shadow-xl transition-transform hover:bg-emerald-400 active:scale-95"
            >
              <span>
                Go to Next Room ({pendingTransfer.roomLabel || pendingTransfer.bannerText || 'Next Match'})
                {transferCountdown !== null && transferCountdown > 0 ? ` · ${transferCountdown}s` : ''}
              </span>
              <ArrowRight className="h-5 w-5 shrink-0" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* GRAND FINAL CHAMPION CELEBRATION MODAL (onChampion)                   */}
      {/* ===================================================================== */}
      {championPacket && !outcomeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/90 p-4">
          <ChampionConfetti />
          <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border-2 border-amber-400/80 bg-gradient-to-b from-slate-900 via-slate-900 to-amber-950/40 p-6 text-center shadow-2xl shadow-amber-500/25">
            <div className="flex h-16 w-16 animate-bounce items-center justify-center rounded-2xl border border-amber-300/60 bg-amber-400/20 text-amber-300 shadow-lg shadow-amber-400/30">
              <Crown className="h-9 w-9" />
            </div>
            <div>
              <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.26em] text-amber-300">
                YOU WIN! · TOURNAMENT CHAMPION
              </p>
              <h2 className="mt-1 font-display text-3xl font-black uppercase text-emerald-300">
                {championPacket.championName}
              </h2>
              <p className="mt-1 font-mono text-lg font-extrabold text-amber-200">
                {championPacket.scoreHome} - {championPacket.scoreAway}
              </p>
              <p className="mt-1.5 font-mono text-xs text-slate-300">{championPacket.message}</p>
            </div>
            {bracketItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setOutcomeModal({
                    outcome: 'champion',
                    myTeamName: championPacket.championName,
                    scoreHome: championPacket.scoreHome,
                    scoreAway: championPacket.scoreAway,
                    subtitle: championPacket.message,
                    bracket: bracketItems,
                  });
                }}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-amber-400/55 bg-amber-500/18 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-amber-200 transition-colors hover:bg-amber-500/28 active:scale-[0.98]"
              >
                <Trophy className="h-4 w-4 text-amber-300" />
                Show Bracket
              </button>
            )}
            <div className="flex w-full gap-2">
              <a
                href={`${import.meta.env.BASE_URL}?view=spectator&room=${
                  championPacket.spectatorRoomCode || roomInput
                }`}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 font-mono text-xs font-extrabold text-slate-950 hover:bg-amber-300"
              >
                <Trophy className="h-3.5 w-3.5" />
                Watch Bracket
              </a>
              <button
                type="button"
                onClick={() => {
                  handleLeaveToSetup();
                }}
                className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Back to Controller
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ELIMINATED / WATCH NEXT MATCH MODAL (Routes to spectatorRoomCode!)    */}
      {/* ===================================================================== */}
      {eliminatedInfo && !championPacket && !outcomeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/90 p-4">
          <div className="flex w-full max-w-sm flex-col items-center gap-3.5 rounded-3xl border-2 border-rose-500/70 bg-slate-900 p-6 text-center shadow-2xl shadow-rose-500/20">
            <h2 className="font-display text-3xl font-extrabold text-rose-400">YOU LOSE</h2>
            <p className="font-mono text-xs text-slate-300">{eliminatedInfo.message}</p>
            {bracketItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const myTeam =
                    ['p2', 'p4', 'p6', 'p8', 'p10'].includes(selectedSlot)
                      ? lobby?.teamNames?.away
                      : lobby?.teamNames?.home;
                  const matchId =
                    bracketHubContext?.sourceMatchId ??
                    bracketItems.find(
                      (b) =>
                        (connectedRoomCode &&
                          b.roomCode &&
                          sanitizeRoomCode(b.roomCode) === connectedRoomCode) ||
                        (lobby?.roomLabel &&
                          b.label.trim().toUpperCase() === lobby.roomLabel.trim().toUpperCase()),
                    )?.id;
                  setOutcomeModal({
                    outcome: 'lose',
                    myTeamName: myTeam,
                    homeTeam: lobby?.teamNames?.home,
                    awayTeam: lobby?.teamNames?.away,
                    subtitle: eliminatedInfo.message,
                    highlightMatchId: matchId,
                    bracket: bracketItems,
                  });
                }}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-amber-400/55 bg-amber-500/18 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-amber-200 transition-colors hover:bg-amber-500/28 active:scale-[0.98]"
              >
                <Trophy className="h-4 w-4 text-amber-300" />
                Show Bracket
              </button>
            )}
            <div className="flex w-full gap-2">
              <a
                href={`${import.meta.env.BASE_URL}?view=spectator&room=${
                  eliminatedInfo.spectatorRoomCode || roomInput
                }`}
                className="inline-flex flex-1 items-center justify-center rounded-xl bg-sky-500 py-2.5 font-mono text-xs font-extrabold text-slate-950 hover:bg-sky-400"
              >
                {eliminatedInfo.spectatorRoomCode &&
                eliminatedInfo.spectatorRoomCode !== roomInput
                  ? 'Watch Next Match'
                  : 'Watch Finals'}
              </a>
              <button
                type="button"
                onClick={handleLeaveToSetup}
                className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Join New Room
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* STANDALONE QUICK MATCH GAME_OVER SUMMARY CARD                         */}
      {/* ===================================================================== */}
      {showStandaloneSummary &&
        !outcomeModal &&
        !pendingTransfer &&
        !transferringInfo &&
        !eliminatedInfo &&
        !championPacket && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/90 p-4">
            <div
              className={`flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border-2 bg-slate-900 p-6 text-center shadow-2xl ${
                standaloneMyScore > standaloneOppScore
                  ? 'border-emerald-400/70 shadow-emerald-500/20'
                  : standaloneMyScore < standaloneOppScore
                    ? 'border-rose-500/70 shadow-rose-500/20'
                    : 'border-sky-400/50'
              }`}
            >
              <div
                className={`flex h-14 w-14 items-center justify-center rounded-2xl ${
                  standaloneMyScore > standaloneOppScore
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : standaloneMyScore < standaloneOppScore
                      ? 'bg-rose-500/20 text-rose-400'
                      : 'bg-sky-500/20 text-amber-300'
                }`}
              >
                <Trophy className="h-8 w-8" />
              </div>
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">
                  Final Score
                </p>
                <h2
                  className={`mt-1 font-display text-3xl font-extrabold tracking-tight ${
                    standaloneMyScore > standaloneOppScore
                      ? 'text-emerald-300'
                      : standaloneMyScore < standaloneOppScore
                        ? 'text-rose-400'
                        : 'text-white'
                  }`}
                >
                  {standaloneOutcome}
                </h2>
                <p className="mt-1.5 font-mono text-sm font-bold text-slate-200">
                  {homeTeamLabel} {standaloneScoreHome} - {standaloneScoreAway} {awayTeamLabel}
                </p>
              </div>
              {bracketItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const myTeam =
                      ['p2', 'p4', 'p6', 'p8', 'p10'].includes(selectedSlot)
                        ? lobby?.teamNames?.away
                        : lobby?.teamNames?.home;
                    const matchId = bracketItems.find(
                      (b) =>
                        (connectedRoomCode &&
                          b.roomCode &&
                          sanitizeRoomCode(b.roomCode) === connectedRoomCode) ||
                        (lobby?.roomLabel &&
                          b.label.trim().toUpperCase() === lobby.roomLabel.trim().toUpperCase()),
                    )?.id;
                    setOutcomeModal({
                      outcome: standaloneMyScore > standaloneOppScore ? 'win' : 'lose',
                      myTeamName: myTeam,
                      homeTeam: homeTeamLabel,
                      awayTeam: awayTeamLabel,
                      scoreHome: standaloneScoreHome,
                      scoreAway: standaloneScoreAway,
                      highlightMatchId: matchId,
                      bracket: bracketItems,
                    });
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-amber-400/55 bg-amber-500/18 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-amber-200 transition-colors hover:bg-amber-500/28 active:scale-[0.98]"
                >
                  <Trophy className="h-4 w-4 text-amber-300" />
                  Show Bracket
                </button>
              )}
              {lobby?.isQueueMatch ? (
                <div className="flex w-full flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioOnce();
                      sendAction('queue_again');
                      setGameOverDismissed(true);
                    }}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#D94A10] py-3 font-display text-sm font-extrabold text-white shadow-lg transition-colors hover:bg-[#F05A1A] active:scale-95"
                  >
                    <Zap className="h-4 w-4" />
                    Queue Again
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioOnce();
                      sendAction('queue_menu');
                      window.setTimeout(() => {
                        handleLeaveToSetup();
                      }, 80);
                    }}
                    className="w-full cursor-pointer rounded-2xl border border-slate-700 bg-slate-800/90 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
                  >
                    Back to Controller
                  </button>
                </div>
              ) : Boolean(
                  lobby?.roomLabel ||
                    lobby?.tournamentStarted !== undefined ||
                    bracketItems.length > 0,
                ) ? (
                <div className="flex w-full flex-col gap-2.5">
                  <div className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/12 px-3 py-2.5 font-mono text-xs font-extrabold text-amber-200">
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
                    <span>Waiting for Next Room…</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleLeaveToSetup();
                    }}
                    className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-950 py-2 font-mono text-xs font-bold text-slate-300 transition-colors hover:border-slate-500 hover:bg-slate-800 hover:text-white"
                  >
                    Back to Controller
                  </button>
                </div>
              ) : (() => {
                const vote = lobby?.restartVote;
                const alreadyVoted = Boolean(vote && vote.votedSlots.includes(selectedSlot));
                return (
                  <div className="flex w-full flex-col gap-2.5">
                    {connectedRoomCode && (
                      <div className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        Same Room ({connectedRoomCode}) · Connected
                      </div>
                    )}
                    {vote && (
                      <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 font-mono text-[11px] font-extrabold text-amber-200">
                        REMATCH VOTE · {vote.agreed}/{vote.total} · {vote.secondsLeft}s
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={alreadyVoted}
                      onClick={() => {
                        unlockAudioOnce();
                        sendAction('restart');
                      }}
                      className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl py-2.5 font-display text-sm font-extrabold shadow-lg transition-all ${
                        alreadyVoted
                          ? 'cursor-default border border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                          : 'cursor-pointer bg-emerald-500 text-slate-950 hover:bg-emerald-400 active:scale-[0.98]'
                      }`}
                    >
                      <RefreshCw className="h-4 w-4" />
                      {alreadyVoted
                        ? `Agreed (${vote?.agreed}/${vote?.total}) · Waiting ${vote?.secondsLeft}s…`
                        : vote
                          ? `Confirm Rematch (${vote.agreed}/${vote.total} · ${vote.secondsLeft}s)`
                          : 'Rematch'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleLeaveToSetup();
                      }}
                      className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-950 py-2 font-mono text-xs font-bold text-slate-300 transition-colors hover:border-slate-500 hover:bg-slate-800 hover:text-white"
                    >
                      Leave Room
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

      {/* ===================================================================== */}
      {/* INLINE PRE-MATCH "FIX YOURSELF / CUSTOMIZE" DRAWER (Live Sync!)       */}
      {/* ===================================================================== */}
      {fixSetupOpen && !settingsOpen && (
        <div
          style={{ touchAction: 'pan-y' }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/90 p-3 sm:p-4"
        >
          <div
            style={{ touchAction: 'pan-y' }}
            className="relative flex max-h-[90dvh] w-full max-w-md flex-col gap-3 overflow-y-auto overscroll-contain rounded-3xl border-2 border-sky-400/50 bg-slate-900 p-4 text-slate-100 shadow-2xl sm:p-5"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-sky-400" />
                <div>
                  <h2 className="font-display text-base font-extrabold text-white">
                    Fix Your Setup
                  </h2>
                  <p className="font-mono text-[9px] text-slate-400">
                    Live-syncs to {selectedSlot.toUpperCase()} while staying locked in your room
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveWheel(null);
                  setFixSetupOpen(false);
                }}
                className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live Player Name & Team Name */}
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <label className="font-mono text-[9px] font-bold uppercase text-slate-400">
                  Player Name
                </label>
                <input
                  type="text"
                  value={playerName}
                  onChange={(e) => {
                    const next = e.target.value.slice(0, 12);
                    setPlayerName(next);
                    syncProfileLive(next, bodyColor, armColor, groupName);
                  }}
                  placeholder={`PLAYER ${selectedSlot.slice(1)}`}
                  maxLength={12}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs font-bold text-white outline-none focus:border-[#F05A1A]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-mono text-[9px] font-bold uppercase text-slate-400">
                  Team Name
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => {
                    const nextG = e.target.value.slice(0, 14);
                    setGroupName(nextG);
                    syncProfileLive(playerName, bodyColor, armColor, nextG);
                  }}
                  placeholder={isHomeSlot(selectedSlot, activeMode) ? homeTeamLabel : awayTeamLabel}
                  maxLength={14}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs font-bold uppercase text-white outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            {/* Live Robot Body & Arm Colors */}
            <div className="flex flex-col gap-1.5">
              <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                Robot Colors
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveWheel((w) => (w === 'body' ? null : 'body'))}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 font-mono text-xs font-bold ${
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
                  onClick={() => setActiveWheel((w) => (w === 'arm' ? null : 'arm'))}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 font-mono text-xs font-bold ${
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
                <div className="flex flex-col items-center rounded-xl border border-slate-700 bg-slate-950 p-2.5">
                  <div className="mb-1.5 flex w-full items-center justify-between font-mono text-[10px] font-bold uppercase text-slate-300">
                    <span>Pick {activeWheel} Color</span>
                    <button
                      type="button"
                      onClick={() => {
                        hasCustomColorRef.current = false;
                        setHasCustomColor(false);
                        const def = getSlotDefaultColors(selectedSlot, activeMode);
                        setBodyColor(def.bodyColor);
                        setArmColor(def.armColor);
                        syncProfileLive(playerName, def.bodyColor, def.armColor);
                      }}
                      className="cursor-pointer rounded bg-slate-800 px-2 py-0.5 text-[9px] text-sky-300 hover:bg-slate-700"
                    >
                      Team Default
                    </button>
                  </div>
                  <ColorWheelPicker
                    value={activeWheel === 'body' ? bodyHex : armHex}
                    onChange={(hex) => {
                      hasCustomColorRef.current = true;
                      setHasCustomColor(true);
                      if (activeWheel === 'body') {
                        setBodyColor(hex);
                        syncProfileLive(playerName, hex, armColor);
                      } else {
                        setArmColor(hex);
                        syncProfileLive(playerName, bodyColor, hex);
                      }
                    }}
                  />
                </div>
              )}
            </div>

            {/* Controller Style Switch */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  Controller Style
                </span>
                {policyLockedStyle && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-amber-300">
                    <Lock className="h-2.5 w-2.5" />
                    LOCKED
                  </span>
                )}
              </div>
              {policyLockedStyle ? (
                <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 py-2 font-mono text-[10px] font-bold text-emerald-300">
                  <Lock className="h-3.5 w-3.5" />
                  {policyLockedStyle === 'joystick' ? 'Joystick Only' : 'Erovoutika Only'}
                </div>
              ) : (
                <div className={`grid gap-1.5 ${isTournamentPolicy ? 'grid-cols-2' : 'grid-cols-3'}`}>
                  {(
                    [
                      { id: 'erovoutika', label: 'Erovoutika', icon: SlidersHorizontal },
                      { id: 'joystick', label: 'Joystick', icon: Gamepad2 },
                      ...(!isTournamentPolicy ? [{ id: 'keyboard' as const, label: 'Keyboard', icon: Keyboard }] : []),
                    ] as Array<{ id: ControlStyle; label: string; icon: typeof Gamepad2 }>
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        resetAllPads();
                        setControlStyle(id);
                      }}
                      className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2 font-mono text-[10px] font-bold ${
                        controlStyle === id
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-slate-700 bg-slate-950 text-slate-300'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-center font-mono text-[10px] text-sky-200">
              Drive your robot into starting position, then tap <strong className="text-emerald-300">READY</strong>!
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveWheel(null);
                  setFixSetupOpen(false);
                  setSlotError(null);
                  setSlotSwitcherOpen(true);
                }}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3 py-2.5 font-mono text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                title="Switch to another player or opposite team"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Switch
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveWheel(null);
                  setFixSetupOpen(false);
                }}
                className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Position Car
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveWheel(null);
                  setFixSetupOpen(false);
                  if (!isReady) {
                    handleToggleReady();
                  }
                }}
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 font-display text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                <CheckCircle2 className="h-4 w-4" />
                {isReady ? 'Keep Ready' : 'Done & Ready!'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* CONTROLLER SETTINGS MODAL (Controls, Sensitivity, Sound, Pause, Sync) */}
      {/* ===================================================================== */}
      {settingsOpen && (
        <div
          style={{ touchAction: 'pan-y' }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/90 p-3 sm:p-4"
        >
          <div
            style={{ touchAction: 'pan-y' }}
            className="relative flex max-h-[90dvh] w-full max-w-md flex-col gap-3 overflow-y-auto overscroll-contain rounded-3xl border border-slate-700 bg-slate-900 p-4 text-slate-100 shadow-2xl sm:p-5"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[#F05A1A]" />
                <h2 className="font-display text-base font-extrabold text-white">
                  Controller Settings
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveWheel(null);
                  setSettingsOpen(false);
                }}
                className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live Robot Colors & Player/Team Name (Right near top so players can change colors immediately in-game!) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Palette className="h-3 w-3 text-[#F05A1A]" />
                  Robot Colors &amp; Name (Live Sync)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    hasCustomColorRef.current = false;
                    setHasCustomColor(false);
                    const def = getSlotDefaultColors(selectedSlot, activeMode);
                    setBodyColor(def.bodyColor);
                    setArmColor(def.armColor);
                    syncProfileLive(playerName, def.bodyColor, def.armColor);
                  }}
                  className="cursor-pointer rounded bg-slate-800 px-2 py-0.5 font-mono text-[9px] font-bold text-sky-300 hover:bg-slate-700"
                >
                  Team Default
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveWheel((w) => (w === 'body' ? null : 'body'))}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 font-mono text-xs font-bold ${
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
                  onClick={() => setActiveWheel((w) => (w === 'arm' ? null : 'arm'))}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 font-mono text-xs font-bold ${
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
                <div className="flex flex-col items-center rounded-xl border border-slate-700 bg-slate-950 p-2.5">
                  <ColorWheelPicker
                    value={activeWheel === 'body' ? bodyHex : armHex}
                    onChange={(hex) => {
                      hasCustomColorRef.current = true;
                      setHasCustomColor(true);
                      if (activeWheel === 'body') {
                        setBodyColor(hex);
                        syncProfileLive(
                          profileRef.current.playerName || playerName,
                          hex,
                          profileRef.current.armColor || armColor,
                          profileRef.current.teamName ?? groupName,
                        );
                      } else {
                        setArmColor(hex);
                        syncProfileLive(
                          profileRef.current.playerName || playerName,
                          profileRef.current.bodyColor || bodyColor,
                          hex,
                          profileRef.current.teamName ?? groupName,
                        );
                      }
                    }}
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={playerName}
                  onChange={(e) => {
                    const next = e.target.value.slice(0, 12);
                    setPlayerName(next);
                    syncProfileLive(next, bodyColor, armColor, groupName);
                  }}
                  placeholder={`PLAYER ${selectedSlot.slice(1)}`}
                  maxLength={12}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs font-bold text-white outline-none focus:border-[#F05A1A]"
                />
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => {
                    const nextG = e.target.value.slice(0, 14);
                    setGroupName(nextG);
                    syncProfileLive(playerName, bodyColor, armColor, nextG);
                  }}
                  placeholder="TEAM NAME"
                  maxLength={14}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs font-bold uppercase text-white outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            {/* Switch Desktop Camera View (Overhead / Top View / Chase + Flip) */}
            <div className="flex flex-col gap-1.5 border-t border-slate-800 pt-2.5">
              <span className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <Camera className="h-3 w-3 text-sky-400" />
                Desktop Camera View
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['overhead', 'top', 'chase'] as const).map((cam) => {
                  const activeCam =
                    lobby?.cameraModeBySlot?.[selectedSlot] ?? lobby?.cameraMode ?? 'overhead';
                  const isActive = activeCam === cam;
                  return (
                    <button
                      key={cam}
                      type="button"
                      onClick={() => {
                        unlockAudioOnce();
                        if (!isActive) sendAction('camera', cam);
                      }}
                      className={`flex min-h-[40px] cursor-pointer items-center justify-center gap-1 rounded-xl border py-2 font-mono text-[11px] font-bold transition-colors ${
                        isActive
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {cameraModeLabel(cam)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioOnce();
                    sendAction('flip_camera');
                  }}
                  className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2 font-mono text-[11px] font-bold transition-colors ${
                    Boolean(lobby?.flippedOverheadBySlot?.[selectedSlot] ?? lobby?.flippedOverhead)
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  Flip Side
                </button>
              </div>
            </div>

            {/* Switch Control Layout */}
            <div className="flex flex-col gap-1.5 border-t border-slate-800 pt-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Control Type
                </span>
                {policyLockedStyle && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-amber-300">
                    <Lock className="h-2.5 w-2.5" />
                    LOCKED
                  </span>
                )}
              </div>
              {policyLockedStyle ? (
                <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 py-2 font-mono text-[10px] font-bold text-emerald-300">
                  <Lock className="h-3.5 w-3.5" />
                  {policyLockedStyle === 'joystick' ? 'Joystick Only' : 'Erovoutika Only'}
                </div>
              ) : (
                <div className={`grid gap-1.5 ${isTournamentPolicy ? 'grid-cols-2' : 'grid-cols-3'}`}>
                  <button
                    type="button"
                    onClick={() => {
                      resetAllPads();
                      setControlStyle('erovoutika');
                    }}
                    className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2 font-mono text-[10px] font-bold ${
                      controlStyle === 'erovoutika'
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Erovoutika
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetAllPads();
                      setControlStyle('joystick');
                    }}
                    className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2 font-mono text-[10px] font-bold ${
                      controlStyle === 'joystick'
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    <Gamepad2 className="h-3.5 w-3.5" />
                    Joystick
                  </button>
                  {!isTournamentPolicy && (
                    <button
                      type="button"
                      onClick={() => {
                        resetAllPads();
                        setControlStyle('keyboard');
                      }}
                      className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2 font-mono text-[10px] font-bold ${
                        controlStyle === 'keyboard'
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-slate-700 bg-slate-950 text-slate-300'
                      }`}
                    >
                      <Keyboard className="h-3.5 w-3.5" />
                      Keyboard
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Steering Sensitivity / Joystick Response */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-slate-400">
                <span>
                  {controlStyle === 'joystick' ? 'Joystick Response' : 'Steering Sensitivity'}
                </span>
                <span className="text-sky-300">{Math.round(steerSensitivity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.4}
                step={0.1}
                value={steerSensitivity}
                onChange={(e) => setSteerSensitivity(Number(e.target.value))}
                className="h-2 w-full cursor-pointer accent-[#F05A1A]"
              />
              {controlStyle === 'joystick' && (
                <p className="font-mono text-[9px] text-slate-400">
                  Scales 360° joystick response speed. Invert Steer applies to Erovoutika Pad &amp;
                  Keyboard modes.
                </p>
              )}
            </div>

            {/* Toggles: Smart Phone Sound (plays ONLY when PC screen is muted), Vibration, Invert Steering */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const nextManualMute = !phoneAudioManualMute;
                  setPhoneAudioManualMute(nextManualMute);
                  if (!nextManualMute && hostScreenMuted) {
                    setRuntimeSoundMutedOverride(false);
                    unlockAudio();
                    playReadyClick(true);
                  }
                }}
                title={
                  phoneAudioManualMute
                    ? 'Phone audio forced OFF'
                    : hostScreenMuted
                      ? 'PC/Laptop screen is muted — Phone audio is ON automatically'
                      : 'PC/Laptop screen is playing audio — Phone stays silent automatically'
                }
                className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border px-2 py-2 font-mono text-[10px] font-bold ${
                  !effectivePhoneMuted
                    ? 'border-sky-400 bg-sky-500/20 text-sky-300'
                    : !phoneAudioManualMute
                      ? 'border-slate-600 bg-slate-900 text-slate-300'
                      : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                {effectivePhoneMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                {phoneAudioManualMute
                  ? 'Audio: OFF'
                  : hostScreenMuted
                    ? 'Audio: ON'
                    : 'Audio: Auto'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setHapticsEnabled((prev) => {
                    const next = !prev;
                    if (next) triggerHaptic('ready');
                    return next;
                  });
                }}
                title={
                  hapticSupport === 'ios-taptic'
                    ? 'iOS Safari supports Taptic Engine taps (Apple blocks continuous web rumble)'
                    : 'Controller haptic vibration feedback'
                }
                className={`cursor-pointer rounded-xl border px-2 py-2 font-mono text-[10px] font-bold ${
                  hapticsEnabled
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                Vibrate: {hapticsEnabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => setInvertSteer((v) => !v)}
                className={`cursor-pointer rounded-xl border px-2 py-2 font-mono text-[10px] font-bold ${
                  controlStyle === 'joystick'
                    ? 'border-slate-800 bg-slate-950/60 text-slate-500'
                    : invertSteer
                      ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                }`}
                title={
                  controlStyle === 'joystick'
                    ? 'Applies to Erovoutika Pad and Keyboard modes'
                    : 'Invert left/right steering direction'
                }
              >
                Invert: {invertSteer ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Safe Match Controls (Switch Player, Pause when allowed, Leave Room) */}
            <div className="flex flex-col gap-2 border-t border-slate-800 pt-2.5">
              <button
                type="button"
                onClick={() => {
                  setActiveWheel(null);
                  setSettingsOpen(false);
                  setSlotError(null);
                  setSlotSwitcherOpen(true);
                }}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 py-2 font-mono text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Switch Player / Team ({selectedSlot.toUpperCase()})
              </button>
              <div className="flex gap-2">
                {canPlayerPause && (
                  <button
                    type="button"
                    disabled={
                      effectiveMatchPhase !== 'PLAYING' &&
                      effectiveMatchPhase !== 'PAUSED' &&
                      effectiveMatchPhase !== 'COUNTDOWN'
                    }
                    onClick={() => {
                      sendAction('pause');
                      setSettingsOpen(false);
                    }}
                    className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 py-2 font-mono text-[11px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {effectiveMatchPhase === 'PAUSED' ? (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Pause className="h-3.5 w-3.5" />
                    )}
                    {effectiveMatchPhase === 'PAUSED' ? 'Resume Match' : 'Pause Match'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLeaveConfirmOpen(true)}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 py-2 font-mono text-[11px] font-bold text-red-300 hover:bg-red-500/20"
                >
                  <WifiOff className="h-3.5 w-3.5" />
                  Leave Room
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveWheel(null);
                  setSettingsOpen(false);
                }}
                className="w-full cursor-pointer rounded-xl bg-emerald-500 py-2.5 font-display text-sm font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* LIVE PLAYER / TEAM SWITCHER MODAL (Switch sides or open slots in-game) */}
      {/* ===================================================================== */}
      {slotSwitcherOpen && connState === 'connected' && (
        <div
          style={{ touchAction: 'pan-y' }}
          onClick={() => setSlotSwitcherOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/90 p-3 sm:p-4"
        >
          <div
            style={{ touchAction: 'pan-y' }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[88dvh] w-full max-w-md flex-col gap-2.5 overflow-y-auto overscroll-contain rounded-3xl border border-slate-700 bg-slate-900 p-4 text-slate-100 shadow-2xl sm:p-5"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4 text-emerald-400" />
                <div>
                  <h2 className="font-display text-base font-extrabold text-white">
                    Switch Player / Team
                  </h2>
                  <p className="font-mono text-[9px] text-slate-400">
                    Tap any open slot on either team · Currently {selectedSlot.toUpperCase()}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSlotSwitcherOpen(false)}
                className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {slotError && (
              <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-3 py-1.5 font-mono text-[10px] font-bold text-rose-200">
                {slotError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {(() => {
                const switcherSlots = getAvailableSlotsForMode(activeMode);
                const isTeamRoom =
                  activeMode === '2v2-cpu' ||
                  activeMode === '3v3-cpu' ||
                  activeMode === '5v5-cpu';
                return (
                  [
                    {
                      side: 'home' as const,
                      label: homeTeamLabel,
                      slots: switcherSlots.filter((s) => isHomeSlot(s, activeMode)),
                      accent: isTeamRoom
                        ? 'border-sky-400/35 bg-sky-500/5'
                        : 'border-orange-400/35 bg-orange-500/5',
                      headerText: isTeamRoom ? 'text-sky-300' : 'text-orange-300',
                    },
                    {
                      side: 'away' as const,
                      label: awayTeamLabel,
                      slots: switcherSlots.filter((s) => !isHomeSlot(s, activeMode)),
                      accent: isTeamRoom
                        ? 'border-orange-400/35 bg-orange-500/5'
                        : 'border-sky-400/35 bg-sky-500/5',
                      headerText: isTeamRoom ? 'text-orange-300' : 'text-sky-300',
                    },
                  ] as const
                );
              })().map((group) => (
                <div
                  key={group.side}
                  className={`flex flex-col gap-1.5 rounded-2xl border p-2 ${group.accent}`}
                >
                  <div className={`truncate px-1 font-mono text-[10px] font-extrabold uppercase tracking-wider ${group.headerText}`}>
                    {group.label}
                  </div>
                  {group.slots.map((slot) => {
                    const info = lobby?.slots[slot];
                    const isSelf = slot === selectedSlot;
                    const isTbd = isSlotTbd(slot, lobby);
                    const isTaken = Boolean(info?.connected) && !isSelf;
                    const disabled = isTbd || isTaken;
                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSwitchSlotLive(slot)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                          isSelf
                            ? 'border-emerald-400 bg-emerald-500/20 text-white'
                            : disabled
                              ? 'cursor-not-allowed border-slate-800 bg-slate-950/60 text-slate-500 opacity-65'
                              : 'border-slate-700 bg-slate-950 text-slate-100 hover:border-sky-400 hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/50"
                            style={{
                              backgroundColor: resolveRobotHex(
                                info?.bodyColor ?? getSlotDefaultColors(slot, activeMode).bodyColor,
                              ),
                            }}
                          />
                          <div className="min-w-0">
                            <div className="font-mono text-[10px] font-extrabold uppercase">
                              {slot}
                            </div>
                            <div className="truncate font-mono text-[8.5px] text-slate-400">
                              {isSelf
                                ? displayPlayerName
                                : isTbd
                                  ? 'TBD'
                                  : isTaken
                                    ? info?.playerName || 'Connected'
                                    : 'Open'}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[8px] font-extrabold uppercase ${
                            isSelf
                              ? 'bg-emerald-400 text-slate-950'
                              : isTbd
                                ? 'bg-slate-800 text-slate-400'
                                : isTaken
                                  ? 'bg-slate-800 text-slate-400'
                                  : 'bg-sky-500/25 text-sky-300'
                          }`}
                        >
                          {isSelf ? 'YOU' : isTbd ? 'TBD' : isTaken ? 'TAKEN' : 'JOIN'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* LEAVE ROOM CONFIRMATION MODAL */}
      {leaveConfirmOpen && (
        <div
          onClick={() => setLeaveConfirmOpen(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#020612]/90 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-sm flex-col gap-3 rounded-3xl border border-slate-700 bg-slate-900 p-5 text-center text-slate-100 shadow-2xl"
          >
            <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
              Leave Game?
            </span>
            <h3 className="font-display text-lg font-extrabold text-white">
              Disconnect Controller?
            </h3>
            <p className="font-mono text-[11px] leading-relaxed text-slate-300">
              Leaving will disconnect your controller from Room{' '}
              <strong className="text-white">{connectedRoomCode || roomInput}</strong>.
            </p>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setLeaveConfirmOpen(false)}
                className="flex-1 cursor-pointer rounded-xl bg-emerald-500 py-2.5 font-display text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                Continue Playing
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeaveConfirmOpen(false);
                  handleLeaveToSetup();
                }}
                className="flex-1 cursor-pointer rounded-xl border border-rose-500/50 bg-rose-500/15 py-2.5 font-mono text-xs font-extrabold text-rose-300 hover:bg-rose-500/25"
              >
                Leave Room
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CENTERED "CONTINUE FULLSCREEN" RESUME BUTTON (when mobile exits native fullscreen mid-session) */}
      {connState === 'connected' &&
        !isFullscreen &&
        !isPortrait &&
        !(
          Boolean(lobby?.brokenSlots?.[selectedSlot]) &&
          !repairDismissedLocally &&
          lobby?.matchPhase !== 'GAME_OVER' &&
          lobby?.matchPhase !== 'READY'
        ) &&
        typeof document !== 'undefined' &&
        (typeof (document.documentElement as HTMLElement & { webkitRequestFullscreen?: unknown; msRequestFullscreen?: unknown }).requestFullscreen === 'function' ||
          typeof (document.documentElement as HTMLElement & { webkitRequestFullscreen?: unknown }).webkitRequestFullscreen === 'function' ||
          typeof (document.documentElement as HTMLElement & { msRequestFullscreen?: unknown }).msRequestFullscreen === 'function') && (
          <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center p-4 [@media(pointer:fine)]:hidden">
            <button
              type="button"
              onClick={() => {
                userExitedFsRef.current = false;
                void requestLandscapeFullscreen();
              }}
              className="pointer-events-auto inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border border-[#F05A1A]/75 bg-[#040914]/95 px-5 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-white shadow-[0_10px_32px_rgba(0,0,0,0.85)] transition-colors hover:bg-[#F05A1A]"
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
              <span>Continue Fullscreen</span>
            </button>
          </div>
        )}

      {/* PIT-STOP REPAIR PUZZLE OVERLAY (when this player's car broke from a boosted wall slam) */}
      {connState === 'connected' &&
        Boolean(lobby?.brokenSlots?.[selectedSlot]) &&
        !repairDismissedLocally &&
        lobby?.matchPhase !== 'GAME_OVER' &&
        lobby?.matchPhase !== 'READY' && (
          <RobotRepairPuzzle
            bodyColor={lobby?.slots?.[selectedSlot]?.bodyColor ?? bodyColor}
            armColor={lobby?.slots?.[selectedSlot]?.armColor ?? armColor}
            playerLabel={playerName || selectedSlot.toUpperCase()}
            onProgressChange={(progress) => {
              clientRef.current?.sendAction('repair_progress', JSON.stringify(progress));
              fireHaptic('tap');
            }}
            onRepaired={() => {
              setRepairDismissedLocally(true);
              clientRef.current?.sendAction('repair_complete');
              fireHaptic('goal');
            }}
          />
        )}

      {/* SYNCHRONIZED 5.0s VS. FACE-OFF OVERLAY (Tournament Start & Next Rooms — keeps fullscreen!) */}
      <VersusFaceOffOverlay
        open={Boolean(phoneVsOverlay)}
        gameType={
          (frameHud?.gameType ?? liveFrameRef.current?.gameType ?? lastGameTypeRef.current) ===
          'sumo'
            ? 'sumo'
            : 'soccer'
        }
        bannerLabel={phoneVsOverlay?.bannerLabel}
        stakesSubline={phoneVsOverlay?.stakesSubline}
        homeTeam={phoneVsOverlay?.homeTeam ?? 'HOME'}
        awayTeam={phoneVsOverlay?.awayTeam ?? 'AWAY'}
        homePlayerName={phoneVsOverlay?.homePlayerName}
        awayPlayerName={phoneVsOverlay?.awayPlayerName}
        homeBodyColor={phoneVsOverlay?.homeBodyColor}
        homeArmColor={phoneVsOverlay?.homeArmColor}
        awayBodyColor={phoneVsOverlay?.awayBodyColor}
        awayArmColor={phoneVsOverlay?.awayArmColor}
        durationMs={5000}
        isFullscreen={isFullscreen}
        onStageChange={(st) => {
          if (st === 'vs-impact') fireHaptic('vs_drop');
          else if (st === 'split-slam') fireHaptic('vs_slam');
        }}
        onComplete={() => {
          setPhoneVsOverlay(null);
          setIsReady(false);
          isReadyRef.current = false;
        }}
      />

      <PlayerHistoryModal
        open={phoneHistoryOpen}
        onClose={() => setPhoneHistoryOpen(false)}
        defaultGame={liveFrameRef.current?.gameType ?? lastGameTypeRef.current}
      />
    </div>
  );
}
