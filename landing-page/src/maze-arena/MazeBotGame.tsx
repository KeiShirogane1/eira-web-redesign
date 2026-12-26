import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Crown,
  Eye,
  Gamepad2,
  History,
  Keyboard,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  QrCode,
  Radar,
  Radio,
  RotateCcw,
  Settings,
  Smartphone,
  Swords,
  Trophy,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  buildRoomJoinUrl,
  connectMatchmakingQueue,
  createArenaWirelessHost,
  getActiveRelayWsBase,
  type ArenaWirelessHost,
  type MatchmakingQueueClient,
} from '../soccer-arena/wirelessLink';
import {
  TOURNAMENTS_LIST_STORAGE_KEY,
  type SavedTournamentSlot,
} from '../soccer-arena/tournament/tournamentTypes';
import {
  ErovoutikaSteerWing,
  ErovoutikaThrottleWing,
} from '../soccer-arena/ErovoutikaSideDock';
import { MobileJoystick, type JoystickOutput } from '../soccer-arena/MobileJoystick';
import { ColorWheelPicker } from '../soccer-arena/ColorWheelPicker';
import {
  BlindMinimap,
  FullMapModal,
  TrailHistoryMap,
  type MinimapData,
  type MinimapRival,
} from './BlindMinimap';
import { MazeLiveCameraCard } from './MazeLiveCameraCard';
import { computeShortestPathToFinish, generateMaze, getMazeGrid, randomSeed } from './mazeGenerator';
import { createMazeScene, type MazeSceneController } from './mazeScene';
import {
  connectMazeTournamentTransport,
  fetchMazeTournamentsFromRelay,
  getMazeDifficultyTimeLimitMs,
  getMazeSlotRoomCode,
  getMazeTournamentReadyCounts,
  getMazeTournamentSetupCounts,
  getMazeTournamentShortCode,
  getOrCreateMazePlayerId,
  isMazeTournamentMessage,
  listMazeTournamentSnapshots,
  loadMazeTournamentSnapshot,
  matchesMazeTournamentCode,
  MAZE_TOURNAMENT_CHANNEL,
  mazeRoomBroadcastChannel,
  pruneMazeTournamentSnapshots,
  sanitizeMazeTournamentId,
  saveMazeTournamentSnapshot,
  sortMazeTournamentPlayers,
  type MazeTournamentPlayerRow,
  type MazeTournamentNotice,
  type MazeTournamentSnapshot,
  type MazeTournamentTransport,
  type RelayMazeTournamentEntry,
} from './mazeTournamentLink';
import {
  findPlayerHistoryEntryForTournament,
  hasPlayerJoinedTournament,
  loadPlayerTournamentHistory,
  PLAYER_HISTORY_UPDATED_EVENT,
  savePlayerTournamentHistory,
  type PersonalTournamentHistoryEntry,
} from '../shared/playerTournamentHistory';
import { PlayerHistoryModal } from '../shared/PlayerHistoryModal';
import {
  loadPcKeybinds,
  type PcKeybinds,
} from '../shared/pcKeybinds';
import { PcKeyMountPanel } from '../shared/PcKeyMountPanel';
import { GameSettingsMenuModal } from '../shared/GameSettingsMenuModal';
import { setSoundMuted } from '../soccer-arena/soundFx';
import {
  MatchBroadcastOverlay,
  ReplayRingBuffer,
  deriveStakesBanner,
  unlockRobotAnnouncer,
  useMatchBroadcastSequence,
  type ReplayFrame,
} from '../shared/cinematics';
import {
  lerpAngle,
  sampleReplayFramePair,
} from '../shared/cinematics/matchBroadcastTypes';
import { DEFAULT_SENSOR_RANGE_CM, MazeSim, type MazeStepResult } from './sensorPhysics';

interface MazeReplaySnapshot {
  x: number;
  z: number;
  yaw: number;
  wheelDist: number;
  vx: number;
  vz: number;
  omega: number;
  boosting: boolean;
  boostEnergy: number;
}
import type {
  FinishPlacement,
  MazeAlgorithm,
  MazeBotState,
  MazeCameraMode,
  MazeData,
  MazeDifficulty,
  MazeDriveInput,
  MazeOptions,
  MazeRunStats,
  MazeVisionMode,
} from './types';

/* ───────────────────────── constants & small helpers ───────────────────────── */

const DIFFICULTIES: Array<{ id: MazeDifficulty; label: string; size: string; blindSize: string }> = [
  { id: 'easy', label: 'Easy', size: '10×10', blindSize: '9×9' },
  { id: 'medium', label: 'Medium', size: '15×15', blindSize: '12×12' },
  { id: 'hard', label: 'Hard', size: '21×21', blindSize: '16×16' },
];
function normalizeVisionMode(raw: unknown): MazeVisionMode {
  if (raw === 'open-eyes') return 'open-eyes';
  if (raw === 'total-blackout') return 'total-blackout';
  return 'blind';
}

function visionModeLabel(v: MazeVisionMode): string {
  if (v === 'total-blackout') return 'Total Blackout';
  if (v === 'open-eyes') return 'Open Spotlight';
  return 'Sonar Blackout';
}

function difficultySizeLabel(id: MazeDifficulty, visionMode: MazeVisionMode): string {
  if (visionMode === 'total-blackout') {
    return id === 'easy' ? '11×11' : id === 'medium' ? '15×15' : '19×19';
  }
  const g = getMazeGrid(id, visionMode);
  return `${g.cols}×${g.rows}`;
}
const MAZE_FIXED_HIGH_SPEED = 9;
const SENSOR_RANGE_MIN_CM = 80;
const SENSOR_RANGE_MAX_CM = 150;
const ALGORITHMS: Array<{ id: MazeAlgorithm; label: string }> = [
  { id: 'dfs-corridor', label: 'DFS Corridor' },
  { id: 'prim-branching', label: 'Prim Branching' },
  { id: 'braided-loops', label: 'Braided Loops' },
];
const FINISHES: Array<{ id: FinishPlacement; label: string }> = [
  { id: 'corner-end', label: 'Corner End' },
  { id: 'center-core', label: 'Center Core' },
];
const CAMERAS: Array<{ id: MazeCameraMode; label: string; short: string }> = [
  { id: 'chase', label: 'Chase (Low Rear)', short: 'Chase' },
  { id: 'overhead', label: 'Overhead', short: 'Overhead' },
  { id: 'top', label: 'Top View', short: 'Top' },
];
const MENU_VIEW_IDS = ['practice', 'pvp-queue', 'tournament', 'spectator'] as const;
type MenuView = 'roles' | (typeof MENU_VIEW_IDS)[number];

const BLIND_ALERT_ORDER = ['L', 'FL', 'F', 'FR', 'R'] as const;
const BLIND_ALERT_POS: Record<(typeof BLIND_ALERT_ORDER)[number], { left: string; top: string }> = {
  L: { left: '14%', top: '64%' },
  FL: { left: '29%', top: '37%' },
  F: { left: '50%', top: '27%' },
  FR: { left: '71%', top: '37%' },
  R: { left: '86%', top: '64%' },
};

const OPT_KEY = 'mazebot_options_v3';
const PREV_OPT_KEY = 'mazebot_options_v2';
const LEGACY_OPT_KEY = 'mazebot_options_v1';
const NAME_KEY = 'mazebot_player_name_v1';
const DIFF_KEY = 'mazebot_difficulty_v1';
const HEATS_KEY = 'mazebot_heats_v1';
const TOUCH_MODE_KEY = 'mazebot_touch_mode_v2';
const BOOST_MODE_KEY = 'mazebot_boost_mode_v1';
const SPEC_UNLOCKED_MAZE_KEY = 'erovoutika_spec_unlocked_maze_v1';
const ACTIVE_MAZE_TOURN_IDENTITY_KEY = 'eira_mazebot_active_tourn_v1';

interface PersistedMazeTournIdentity {
  playerId: string;
  name: string;
  activeTournId: string;
  updatedAt: number;
}

function loadPersistedMazeTournIdentity(): PersistedMazeTournIdentity | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_MAZE_TOURN_IDENTITY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedMazeTournIdentity>;
    if (
      typeof parsed.activeTournId === 'string' &&
      parsed.activeTournId.trim().length > 0 &&
      typeof parsed.playerId === 'string' &&
      parsed.playerId.trim().length > 0 &&
      typeof parsed.updatedAt === 'number' &&
      Date.now() - parsed.updatedAt < 4 * 60 * 60 * 1000
    ) {
      return {
        playerId: parsed.playerId.trim(),
        name: typeof parsed.name === 'string' ? parsed.name : '',
        activeTournId: sanitizeMazeTournamentId(parsed.activeTournId),
        updatedAt: parsed.updatedAt,
      };
    }
  } catch {
    /* ignore storage errors */
  }
  return null;
}

function savePersistedMazeTournIdentity(identity: PersistedMazeTournIdentity | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!identity || !identity.activeTournId) {
      window.localStorage.removeItem(ACTIVE_MAZE_TOURN_IDENTITY_KEY);
    } else {
      window.localStorage.setItem(ACTIVE_MAZE_TOURN_IDENTITY_KEY, JSON.stringify(identity));
    }
  } catch {
    /* ignore storage errors */
  }
}

function loadUnlockedMazeSpecCodes(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(SPEC_UNLOCKED_MAZE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim().toUpperCase()),
      ),
    );
  } catch {
    return [];
  }
}

function saveUnlockedMazeSpecCodes(codes: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const deduped = Array.from(
      new Set(
        codes
          .map((c) => c.trim().toUpperCase())
          .filter((c) => c.length > 0),
      ),
    );
    window.sessionStorage.setItem(SPEC_UNLOCKED_MAZE_KEY, JSON.stringify(deduped));
  } catch {
    /* ignore storage errors */
  }
}

const DEFAULT_CHASSIS_BLACK = '#181C24';

const DEFAULT_OPTS: MazeOptions = {
  robotModel: 'v2',
  cameraMode: 'chase',
  controlMode: 'car',
  speedLevel: MAZE_FIXED_HIGH_SPEED,
  sensorRangeCm: DEFAULT_SENSOR_RANGE_CM,
  soundFx: true,
  visionMode: 'blind',
  bodyColor: DEFAULT_CHASSIS_BLACK,
};

const btn =
  'inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400';
const btnPrimary = `${btn} bg-[#F05A1A] text-white hover:bg-[#d94e12]`;
const btnGhost = `${btn} border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10`;
const btnSm = 'px-2.5 py-1 text-[11px] sm:px-3 sm:py-1.5 sm:text-xs';
const card = 'rounded-xl border border-white/10 bg-[#070d19]/90 shadow-2xl';
const field =
  'w-full rounded-lg border border-white/15 bg-[#020408] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none';
const label = 'mb-1 block font-mono text-[11px] uppercase tracking-wider text-slate-400';

function saveJson(key: string, v: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}

function saveStr(key: string, v: string) {
  try {
    window.localStorage.setItem(key, v);
  } catch {
    /* storage unavailable */
  }
}

/**
 * Reads a plain string from localStorage and safely unwraps any repeated
 * JSON-quoted/escaped layers (e.g. `""""""Player 1""""""` or `\"Player 1\"`)
 * left behind by an earlier `saveJson` bug.
 */
function loadCleanStr(key: string, fallback: string): string {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    let cur = raw.trim();
    for (let i = 0; i < 12; i++) {
      if (cur.length >= 2 && cur.startsWith('"') && cur.endsWith('"')) {
        try {
          const parsed: unknown = JSON.parse(cur);
          if (typeof parsed === 'string') {
            cur = parsed.trim();
            continue;
          }
        } catch {
          cur = cur.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
          continue;
        }
      }
      break;
    }
    cur = cur.replace(/\\"/g, '').replace(/"/g, '').trim();
    return cur || fallback;
  } catch {
    return fallback;
  }
}

function loadDifficulty(key: string, fallback: MazeDifficulty): MazeDifficulty {
  const clean = loadCleanStr(key, fallback).toLowerCase();
  return DIFFICULTIES.some((d) => d.id === clean) ? (clean as MazeDifficulty) : fallback;
}

function sanitizeOptions(raw: Partial<MazeOptions> | null | undefined, forceDefaultCam = false): MazeOptions {
  const src = raw ?? {};
  const cam =
    !forceDefaultCam && CAMERAS.some((c) => c.id === src.cameraMode)
      ? (src.cameraMode as MazeCameraMode)
      : 'chase';
  const robotModel = src.robotModel === 'v1' ? 'v1' : 'v2';
  const controlMode = src.controlMode === 'arcade' ? 'arcade' : 'car';
  const speedLevel = MAZE_FIXED_HIGH_SPEED;
  const sensorRangeCm =
    typeof src.sensorRangeCm === 'number' && Number.isFinite(src.sensorRangeCm)
      ? Math.min(SENSOR_RANGE_MAX_CM, Math.max(SENSOR_RANGE_MIN_CM, Math.round(src.sensorRangeCm / 5) * 5))
      : DEFAULT_OPTS.sensorRangeCm;
  const soundFx = typeof src.soundFx === 'boolean' ? src.soundFx : DEFAULT_OPTS.soundFx;
  const visionMode: MazeVisionMode = normalizeVisionMode(src.visionMode);
  const bodyColor =
    typeof src.bodyColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.bodyColor)
      ? src.bodyColor
      : DEFAULT_OPTS.bodyColor;
  return { robotModel, cameraMode: cam, controlMode, speedLevel, sensorRangeCm, soundFx, visionMode, bodyColor };
}

function loadOptions(): MazeOptions {
  try {
    const v3 = window.localStorage.getItem(OPT_KEY);
    if (v3) {
      return sanitizeOptions(JSON.parse(v3) as Partial<MazeOptions>, false);
    }
    const v2 = window.localStorage.getItem(PREV_OPT_KEY);
    if (v2) {
      const migrated = sanitizeOptions(JSON.parse(v2) as Partial<MazeOptions>, true);
      saveJson(OPT_KEY, migrated);
      return migrated;
    }
    const v1 = window.localStorage.getItem(LEGACY_OPT_KEY);
    if (v1) {
      const migrated = sanitizeOptions(JSON.parse(v1) as Partial<MazeOptions>, true);
      saveJson(OPT_KEY, migrated);
      return migrated;
    }
  } catch {
    /* fallback below */
  }
  return { ...DEFAULT_OPTS };
}

function sanitizeRoomParam(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 48);
}

function mazeRelayChannel(roomCode: string): string {
  return `MZ_${sanitizeRoomParam(roomCode) || 'ROOM'}`;
}

function fmtTime(ms: number) {
  const s = Math.max(0, ms) / 1000;
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
}
const algoLabel = (a: MazeAlgorithm) => ALGORITHMS.find((x) => x.id === a)?.label ?? a;
const cameraMeta = (c: MazeCameraMode) => CAMERAS.find((x) => x.id === c) ?? CAMERAS[0];
const nextCamera = (c: MazeCameraMode): MazeCameraMode => {
  const idx = CAMERAS.findIndex((x) => x.id === c);
  return CAMERAS[(idx + 1) % CAMERAS.length].id;
};
const mappedPct = (s: MazeRunStats) =>
  s.totalWalls ? Math.min(100, Math.round((s.wallsDiscovered / s.totalWalls) * 100)) : 0;

function computeMinSensorCm(sensors: MazeStepResult['sensors']): number | null {
  let min: number | null = null;
  for (const s of sensors) {
    if (s.distanceCm !== null && Number.isFinite(s.distanceCm)) {
      if (min === null || s.distanceCm < min) min = s.distanceCm;
    }
  }
  return min;
}

function sensorColor(cm: number | null) {
  if (cm === null) return '#10B981';
  if (cm <= 28) return '#EF4444';
  if (cm <= 55) return '#F97316';
  return '#EAB308';
}

function interpolateAlertColor(t: number): string {
  const clamp = Math.max(0, Math.min(1, t));
  if (clamp <= 0.45) {
    const u = clamp / 0.45;
    const r = Math.round(148 + (245 - 148) * u);
    const g = Math.round(163 + (158 - 163) * u);
    const b = Math.round(184 + (11 - 184) * u);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const u = (clamp - 0.45) / 0.55;
  const r = Math.round(245 + (239 - 245) * u);
  const g = Math.round(158 + (68 - 158) * u);
  const b = Math.round(11 + (68 - 11) * u);
  return `rgb(${r}, ${g}, ${b})`;
}

function copyText(text: string) {
  void navigator.clipboard?.writeText(text).catch(() => undefined);
}

function sanitizePlayerName(raw: string, fallback = ''): string {
  const cleaned = raw.replace(/\\"/g, '').replace(/"/g, '').replace(/[\r\n\t]+/g, ' ').slice(0, 14);
  return cleaned.trim() ? cleaned : fallback;
}

function loadInitialPlayerName(): string {
  const saved = sanitizePlayerName(loadCleanStr(NAME_KEY, ''), '');
  const lowered = saved.trim().toLowerCase();
  if (!lowered || lowered === 'pilot 1' || lowered === 'player 1') return '';
  return saved;
}

interface DiscoveredMazeTournament {
  tournamentId: string;
  shortCode: string;
  eventName: string;
  seed: string;
  difficulty: MazeDifficulty;
  visionMode: MazeVisionMode;
  targetPlayers: number;
  phase: MazeTournamentSnapshot['phase'];
  readyCount: number;
  totalCount: number;
}

function extractTournamentCodeToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('://') || trimmed.includes('?')) {
      const parsed = new URL(trimmed, window.location.origin);
      const fromQuery = parsed.searchParams.get('tourn')?.trim();
      if (fromQuery) return fromQuery;
    }
  } catch {
    /* ignore malformed URLs */
  }
  return trimmed;
}

function resolveMazeTournamentInput(raw: string): { id: string; snapshot: MazeTournamentSnapshot | null } | null {
  const token = extractTournamentCodeToken(raw);
  if (!token) return null;
  const upperToken = token.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!upperToken) return null;

  for (const snap of listMazeTournamentSnapshots()) {
    if (matchesMazeTournamentCode(snap, upperToken)) {
      const id = sanitizeMazeTournamentId(snap.tournamentId);
      return { id, snapshot: snap };
    }
  }

  try {
    const rawList = window.localStorage.getItem(TOURNAMENTS_LIST_STORAGE_KEY);
    if (rawList) {
      const parsed = JSON.parse(rawList) as { slots?: SavedTournamentSlot[] };
      if (Array.isArray(parsed.slots)) {
        for (const slot of parsed.slots) {
          if (slot?.gameType !== 'mazebot') continue;
          const slotId = sanitizeMazeTournamentId(slot.id);
          const slotShort = getMazeTournamentShortCode(slotId);
          if (slotId === upperToken || slotShort === upperToken) {
            return { id: slotId, snapshot: loadMazeTournamentSnapshot(slotId) };
          }
        }
      }
    }
  } catch {
    /* ignore storage errors */
  }

  const cleaned = sanitizeMazeTournamentId(upperToken);
  if (!cleaned || cleaned === 'DEFAULT') return null;
  return { id: cleaned, snapshot: loadMazeTournamentSnapshot(cleaned) };
}

function discoverMazeTournaments(): DiscoveredMazeTournament[] {
  const byId = new Map<string, DiscoveredMazeTournament>();

  // If Management's tournament list exists on this browser, treat it as the source of truth
  // and auto-prune orphaned snapshots from previously deleted tournaments.
  let validLocalMazeIds: Set<string> | null = null;
  let localMazeSlots: SavedTournamentSlot[] = [];
  try {
    const raw = window.localStorage.getItem(TOURNAMENTS_LIST_STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as { slots?: SavedTournamentSlot[] };
      if (Array.isArray(parsed.slots)) {
        localMazeSlots = parsed.slots.filter((slot) => slot?.gameType === 'mazebot');
        validLocalMazeIds = new Set(localMazeSlots.map((slot) => sanitizeMazeTournamentId(slot.id)));
        pruneMazeTournamentSnapshots(validLocalMazeIds);
      }
    }
  } catch {
    /* ignore storage errors */
  }

  for (const snap of listMazeTournamentSnapshots()) {
    const id = sanitizeMazeTournamentId(snap.tournamentId);
    if (validLocalMazeIds && !validLocalMazeIds.has(id)) continue;
    const counts = getMazeTournamentReadyCounts(snap);
    byId.set(id, {
      tournamentId: id,
      shortCode: getMazeTournamentShortCode(snap),
      eventName: snap.eventName || `Tournament ${getMazeTournamentShortCode(snap)}`,
      seed: snap.seed,
      difficulty: snap.difficulty,
      visionMode: normalizeVisionMode(snap.visionMode),
      targetPlayers: counts.totalCount,
      phase: snap.phase,
      readyCount: counts.readyCount,
      totalCount: counts.totalCount,
    });
  }

  for (const slot of localMazeSlots) {
    const id = sanitizeMazeTournamentId(slot.id);
    if (byId.has(id)) continue;
    const target = Math.max(1, Math.round(slot.mazeConfig?.targetPlayers ?? 10));
    const shortCode = getMazeTournamentShortCode(id);
    byId.set(id, {
      tournamentId: id,
      shortCode,
      eventName: slot.eventMeta?.eventName || `MazeBot ${shortCode}`,
      seed: slot.mazeConfig?.seed || 'MAZE',
      difficulty: slot.mazeConfig?.difficulty || 'medium',
      visionMode: normalizeVisionMode(slot.mazeConfig?.visionMode),
      targetPlayers: target,
      phase:
        slot.tournamentStatus === 'STARTED'
          ? 'LIVE'
          : slot.tournamentStatus === 'FINISHED'
            ? 'FINISHED'
            : 'LOBBY',
      readyCount: 0,
      totalCount: target,
    });
  }

  return Array.from(byId.values());
}

/* ───────────────────────── sound (Web Audio, no assets) ───────────────────────── */

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 2): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Paul Kellet pink noise approximation (smooth, airy, zero harsh hiss)
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
    b6 = white * 0.115926;
  }
  return buffer;
}

function createSfx() {
  let ctx: AudioContext | null = null;
  let boostNoiseSrc: AudioBufferSourceNode | null = null;
  let boostNoiseFilter: BiquadFilterNode | null = null;
  let boostNoiseGain: GainNode | null = null;
  let boostSineOsc: OscillatorNode | null = null;
  let boostTriOsc: OscillatorNode | null = null;
  let boostTriGain: GainNode | null = null;
  let boostToneFilter: BiquadFilterNode | null = null;
  let boostToneGain: GainNode | null = null;
  let boostActive = false;

  const ensureBoostNodes = () => {
    try {
      ctx ??= new AudioContext();
      if (ctx.state === 'suspended') void ctx.resume();
      if (!boostNoiseSrc || !boostSineOsc || !boostTriOsc) {
        const now = ctx.currentTime;

        // 1) Pre-generated looping pink-noise rush -> sweeping bandpass filter (320 -> 1350 -> 820 Hz)
        const noiseBuf = createPinkNoiseBuffer(ctx, 2.0);
        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = noiseBuf;
        noiseSrc.loop = true;

        const noiseFilter = ctx.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.setValueAtTime(320, now);
        noiseFilter.Q.setValueAtTime(1.25, now);

        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(0.0001, now);
        noiseSrc.connect(noiseFilter).connect(noiseGain).connect(ctx.destination);
        noiseSrc.start(now);

        // 2) Layered warm sine + soft triangle turbine spool (165 -> 510 Hz) -> 900 Hz lowpass
        const sineOsc = ctx.createOscillator();
        sineOsc.type = 'sine';
        sineOsc.frequency.setValueAtTime(165, now);

        const triOsc = ctx.createOscillator();
        triOsc.type = 'triangle';
        triOsc.frequency.setValueAtTime(330, now);

        const triGain = ctx.createGain();
        triGain.gain.setValueAtTime(0.32, now);

        const toneFilter = ctx.createBiquadFilter();
        toneFilter.type = 'lowpass';
        toneFilter.frequency.setValueAtTime(900, now);
        toneFilter.Q.setValueAtTime(0.9, now);

        const toneGain = ctx.createGain();
        toneGain.gain.setValueAtTime(0.0001, now);

        sineOsc.connect(toneFilter);
        triOsc.connect(triGain).connect(toneFilter);
        toneFilter.connect(toneGain).connect(ctx.destination);

        sineOsc.start(now);
        triOsc.start(now);

        boostNoiseSrc = noiseSrc;
        boostNoiseFilter = noiseFilter;
        boostNoiseGain = noiseGain;
        boostSineOsc = sineOsc;
        boostTriOsc = triOsc;
        boostTriGain = triGain;
        boostToneFilter = toneFilter;
        boostToneGain = toneGain;
      }
      return true;
    } catch {
      return false;
    }
  };

  const stopBoostNodes = () => {
    try {
      boostNoiseSrc?.stop();
    } catch {
      /* ignore */
    }
    try {
      boostSineOsc?.stop();
    } catch {
      /* ignore */
    }
    try {
      boostTriOsc?.stop();
    } catch {
      /* ignore */
    }
    try {
      boostNoiseSrc?.disconnect();
      boostNoiseFilter?.disconnect();
      boostNoiseGain?.disconnect();
      boostSineOsc?.disconnect();
      boostTriOsc?.disconnect();
      boostTriGain?.disconnect();
      boostToneFilter?.disconnect();
      boostToneGain?.disconnect();
    } catch {
      /* ignore */
    }
    boostNoiseSrc = null;
    boostNoiseFilter = null;
    boostNoiseGain = null;
    boostSineOsc = null;
    boostTriOsc = null;
    boostTriGain = null;
    boostToneFilter = null;
    boostToneGain = null;
  };

  const tone = (
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    when = 0,
    slideTo?: number,
    pan = 0,
  ) => {
    try {
      ctx ??= new AudioContext();
      if (ctx.state === 'suspended') void ctx.resume();
      const t0 = ctx.currentTime + when;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-0.95, Math.min(0.95, pan)), t0);
        osc.connect(g).connect(panner).connect(ctx.destination);
      } else {
        osc.connect(g).connect(ctx.destination);
      }
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      /* audio unavailable */
    }
  };

  return {
    ping: (freqHz = 1250, pan = 0) =>
      tone(freqHz, 0.17, 'sine', 0.036, 0, Math.max(420, freqHz * 0.8), pan),
    bump: () => tone(110, 0.16, 'square', 0.07, 0, 60),
    countdown: (final: boolean) =>
      tone(final ? 880 : 520, final ? 0.24 : 0.11, 'triangle', final ? 0.08 : 0.055),
    setBoost: (on: boolean, energyPct = 100) => {
      if (!on && !boostActive) return;
      if (on && !ensureBoostNodes()) return;
      if (
        !ctx ||
        !boostNoiseFilter ||
        !boostNoiseGain ||
        !boostSineOsc ||
        !boostTriOsc ||
        !boostToneGain
      ) {
        return;
      }
      const now = ctx.currentTime;
      const lvl = Math.max(0.2, Math.min(1, energyPct / 100));

      if (on) {
        if (!boostActive) {
          // Smooth ignition whoosh: 0.07s attack + bandpass sweep 320 -> 1350 -> 820 Hz
          boostNoiseFilter.frequency.cancelScheduledValues(now);
          boostNoiseFilter.frequency.setValueAtTime(320, now);
          boostNoiseFilter.frequency.exponentialRampToValueAtTime(1350, now + 0.11);
          boostNoiseFilter.frequency.exponentialRampToValueAtTime(820, now + 0.34);

          boostNoiseGain.gain.cancelScheduledValues(now);
          boostNoiseGain.gain.setValueAtTime(Math.max(0.0001, boostNoiseGain.gain.value), now);
          boostNoiseGain.gain.exponentialRampToValueAtTime(0.085, now + 0.07);

          boostToneGain.gain.cancelScheduledValues(now);
          boostToneGain.gain.setValueAtTime(Math.max(0.0001, boostToneGain.gain.value), now);
          boostToneGain.gain.exponentialRampToValueAtTime(0.032, now + 0.07);

          boostSineOsc.frequency.cancelScheduledValues(now);
          boostSineOsc.frequency.setValueAtTime(165, now);
          boostSineOsc.frequency.exponentialRampToValueAtTime(280 + lvl * 230, now + 0.24);

          boostTriOsc.frequency.cancelScheduledValues(now);
          boostTriOsc.frequency.setValueAtTime(250, now);
          boostTriOsc.frequency.exponentialRampToValueAtTime(360 + lvl * 150, now + 0.24);

          boostActive = true;
        } else {
          // Steady silky rush following boost energy gently
          const targetSpool = 270 + lvl * 240;
          boostSineOsc.frequency.setTargetAtTime(targetSpool, now, 0.08);
          boostTriOsc.frequency.setTargetAtTime(Math.min(510, targetSpool * 1.18), now, 0.08);
          boostNoiseGain.gain.setTargetAtTime(0.068 + lvl * 0.022, now, 0.09);
          boostToneGain.gain.setTargetAtTime(0.024 + lvl * 0.01, now, 0.09);
        }
      } else {
        // Airy 0.16s blow-off release with zero clicks
        boostNoiseFilter.frequency.cancelScheduledValues(now);
        boostNoiseFilter.frequency.setValueAtTime(Math.max(220, boostNoiseFilter.frequency.value), now);
        boostNoiseFilter.frequency.exponentialRampToValueAtTime(360, now + 0.16);

        boostNoiseGain.gain.cancelScheduledValues(now);
        boostNoiseGain.gain.setValueAtTime(Math.max(0.0001, boostNoiseGain.gain.value), now);
        boostNoiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

        boostToneGain.gain.cancelScheduledValues(now);
        boostToneGain.gain.setValueAtTime(Math.max(0.0001, boostToneGain.gain.value), now);
        boostToneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

        boostSineOsc.frequency.cancelScheduledValues(now);
        boostSineOsc.frequency.setValueAtTime(Math.max(120, boostSineOsc.frequency.value), now);
        boostSineOsc.frequency.exponentialRampToValueAtTime(165, now + 0.16);

        boostTriOsc.frequency.cancelScheduledValues(now);
        boostTriOsc.frequency.setValueAtTime(Math.max(160, boostTriOsc.frequency.value), now);
        boostTriOsc.frequency.exponentialRampToValueAtTime(220, now + 0.16);

        boostActive = false;
      }
    },
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.07, i * 0.13)),
    close: () => {
      boostActive = false;
      stopBoostNodes();
      void ctx?.close().catch(() => undefined);
    },
  };
}

/* ───────────────────────── lightweight maze relay client/host ───────────────────────── */

interface MazeStatePacket {
  kind: 'maze_state';
  role: 'host' | 'guest';
  name: string;
  room: string;
  seed: string;
  difficulty: MazeDifficulty;
  algorithm: MazeAlgorithm;
  finishPlacement: FinishPlacement;
  x: number;
  z: number;
  yaw: number;
  minCm: number | null;
  mappedPct: number;
  wallsDiscovered: number;
  totalWalls: number;
  wallBumps: number;
  elapsedMs: number;
  finished: boolean;
  finishDiscovered: boolean;
  wallIds?: string[];
  trail?: Array<{ x: number; z: number }>;
  viewers?: number;
  visionMode?: MazeVisionMode;
}

interface MazeMatchConfigPacket {
  kind: 'maze_match_config';
  room: string;
  seed: string;
  difficulty: MazeDifficulty;
  visionMode: MazeVisionMode;
  sensorRangeCm: number;
  startAt: number;
}

interface MazeRelayHandle {
  sendState(pkt: MazeStatePacket): void;
  sendMatchConfig(pkt: MazeMatchConfigPacket): void;
  getViewerCount(): number;
  close(): void;
}

function isMazeMatchConfigPacket(v: unknown): v is MazeMatchConfigPacket {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    o.kind === 'maze_match_config' &&
    typeof o.room === 'string' &&
    typeof o.seed === 'string' &&
    typeof o.difficulty === 'string' &&
    typeof o.visionMode === 'string' &&
    typeof o.sensorRangeCm === 'number' &&
    typeof o.startAt === 'number'
  );
}

function isMazeStatePacket(v: unknown): v is MazeStatePacket {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    o.kind === 'maze_state' &&
    typeof o.seed === 'string' &&
    typeof o.x === 'number' &&
    typeof o.z === 'number' &&
    typeof o.yaw === 'number'
  );
}

function createMazeRelayHost(
  roomCode: string,
  callbacks: {
    onStatus?: (status: 'connecting' | 'online' | 'offline', viewers: number) => void;
    onRemoteState?: (pkt: MazeStatePacket) => void;
    onMatchConfig?: (pkt: MazeMatchConfigPacket) => void;
  },
): MazeRelayHandle {
  const channel = mazeRelayChannel(roomCode);
  let closed = false;
  let ws: WebSocket | null = null;
  let retryTimer: number | null = null;
  let retryAttempt = 0;
  let lastPkt: MazeStatePacket | null = null;
  let lastMatchConfig: MazeMatchConfigPacket | null = null;
  const viewers = new Set<string>();
  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(mazeRoomBroadcastChannel(roomCode));
      bc.onmessage = (ev: MessageEvent) => {
        if (closed) return;
        const data = ev.data as unknown;
        if (data && typeof data === 'object' && (data as { kind?: string }).kind === 'maze_spectate') {
          if (lastPkt) bc?.postMessage({ ...lastPkt, viewers: viewers.size });
        } else if (isMazeMatchConfigPacket(data)) {
          callbacks.onMatchConfig?.(data);
        } else if (isMazeStatePacket(data)) {
          callbacks.onRemoteState?.(data);
        }
      };
    }
  } catch {
    bc = null;
  }

  const notify = (status: 'connecting' | 'online' | 'offline') => {
    if (!closed) callbacks.onStatus?.(status, viewers.size);
  };

  const open = () => {
    if (closed) return;
    notify('connecting');
    try {
      const sock = new WebSocket(`${getActiveRelayWsBase()}/ws/room/${channel}?role=host`);
      ws = sock;

      sock.onopen = () => {
        if (closed || ws !== sock) {
          sock.close();
          return;
        }
        retryAttempt = 0;
        notify('online');
        if (lastMatchConfig) {
          try {
            sock.send(JSON.stringify({ _broadcast: 'all', pkt: lastMatchConfig }));
          } catch {
            /* ignore */
          }
        }
        if (lastPkt) {
          try {
            sock.send(JSON.stringify({ _broadcast: 'all', pkt: { ...lastPkt, viewers: viewers.size } }));
          } catch {
            /* ignore */
          }
        }
      };

      sock.onmessage = (ev) => {
        if (closed || typeof ev.data !== 'string') return;
        let msg: { _event?: string; _from?: string; clientId?: string; pkt?: unknown };
        try {
          msg = JSON.parse(ev.data) as typeof msg;
        } catch {
          return;
        }
        if (msg._event === 'client_open' && msg.clientId) {
          if (lastMatchConfig) {
            try {
              sock.send(JSON.stringify({ _to: msg.clientId, pkt: lastMatchConfig }));
            } catch {
              /* ignore */
            }
          }
          if (lastPkt) {
            try {
              sock.send(
                JSON.stringify({ _to: msg.clientId, pkt: { ...lastPkt, viewers: viewers.size } }),
              );
            } catch {
              /* ignore */
            }
          }
          return;
        }
        if (msg._event === 'client_closed' && msg.clientId) {
          if (viewers.delete(msg.clientId)) notify('online');
          return;
        }
        if (msg._from && msg.pkt && typeof msg.pkt === 'object') {
          const pkt = msg.pkt as Record<string, unknown>;
          if (pkt.kind === 'maze_spectate') {
            viewers.add(msg._from);
            notify('online');
            if (lastPkt) {
              try {
                sock.send(
                  JSON.stringify({ _to: msg._from, pkt: { ...lastPkt, viewers: viewers.size } }),
                );
              } catch {
                /* ignore */
              }
            }
          } else if (isMazeStatePacket(pkt)) {
            callbacks.onRemoteState?.(pkt);
          }
        }
      };

      sock.onerror = () => {
        /* handled by onclose */
      };

      sock.onclose = (ev) => {
        if (ws === sock) ws = null;
        if (closed) return;
        notify('offline');
        if (ev.reason === 'host_replaced') return;
        const delay = Math.min(12000, 1800 * Math.pow(2, Math.min(retryAttempt, 3)));
        retryAttempt += 1;
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          open();
        }, delay);
      };
    } catch {
      notify('offline');
    }
  };

  open();

  return {
    sendState(pkt) {
      lastPkt = pkt;
      if (closed) return;
      try {
        bc?.postMessage({ ...pkt, viewers: viewers.size });
      } catch {
        /* ignore */
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > 16384) return;
      try {
        ws.send(JSON.stringify({ _broadcast: 'all', pkt: { ...pkt, viewers: viewers.size } }));
      } catch {
        /* ignore */
      }
    },
    sendMatchConfig(pkt) {
      lastMatchConfig = pkt;
      if (closed) return;
      try {
        bc?.postMessage(pkt);
      } catch {
        /* ignore */
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      try {
        ws.send(JSON.stringify({ _broadcast: 'all', pkt }));
      } catch {
        /* ignore */
      }
    },
    getViewerCount: () => viewers.size,
    close() {
      closed = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      try {
        ws?.close(1000, 'maze_exit');
      } catch {
        /* ignore */
      }
      ws = null;
      try {
        bc?.close();
      } catch {
        /* ignore */
      }
      bc = null;
    },
  };
}

function createMazeRelayClient(
  roomCode: string,
  spectator: boolean,
  callbacks: {
    onStatus?: (status: 'connecting' | 'online' | 'offline') => void;
    onRemoteState?: (pkt: MazeStatePacket) => void;
    onMatchConfig?: (pkt: MazeMatchConfigPacket) => void;
  },
): MazeRelayHandle {
  const channel = mazeRelayChannel(roomCode);
  let closed = false;
  let ws: WebSocket | null = null;
  let retryTimer: number | null = null;
  let retryAttempt = 0;
  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(mazeRoomBroadcastChannel(roomCode));
      bc.onmessage = (ev: MessageEvent) => {
        if (closed) return;
        if (isMazeMatchConfigPacket(ev.data)) {
          callbacks.onStatus?.('online');
          callbacks.onMatchConfig?.(ev.data);
        } else if (isMazeStatePacket(ev.data)) {
          callbacks.onStatus?.('online');
          callbacks.onRemoteState?.(ev.data);
        }
      };
      if (spectator) bc.postMessage({ kind: 'maze_spectate' });
    }
  } catch {
    bc = null;
  }

  const notify = (status: 'connecting' | 'online' | 'offline') => {
    if (!closed) callbacks.onStatus?.(status);
  };

  const sendHello = (sock: WebSocket) => {
    if (!spectator || sock.readyState !== WebSocket.OPEN) return;
    try {
      sock.send(JSON.stringify({ kind: 'maze_spectate' }));
    } catch {
      /* ignore */
    }
  };

  const open = () => {
    if (closed) return;
    notify('connecting');
    try {
      const q = spectator ? 'role=client&spectator=1' : 'role=client';
      const sock = new WebSocket(`${getActiveRelayWsBase()}/ws/room/${channel}?${q}`);
      ws = sock;

      sock.onopen = () => {
        if (closed || ws !== sock) {
          sock.close();
          return;
        }
        retryAttempt = 0;
        sendHello(sock);
      };

      sock.onmessage = (ev) => {
        if (closed || typeof ev.data !== 'string') return;
        let raw: unknown;
        try {
          raw = JSON.parse(ev.data);
        } catch {
          return;
        }
        const evt = raw as { _event?: string };
        if (evt._event === 'host_online') {
          notify('online');
          sendHello(sock);
          return;
        }
        if (evt._event === 'host_offline') {
          notify('offline');
          return;
        }
        if (isMazeMatchConfigPacket(raw)) {
          notify('online');
          callbacks.onMatchConfig?.(raw);
          return;
        }
        if (isMazeStatePacket(raw)) {
          notify('online');
          callbacks.onRemoteState?.(raw);
        }
      };

      sock.onerror = () => {
        /* handled by onclose */
      };

      sock.onclose = () => {
        if (ws === sock) ws = null;
        if (closed) return;
        notify('offline');
        const delay = Math.min(12000, 1800 * Math.pow(2, Math.min(retryAttempt, 3)));
        retryAttempt += 1;
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          open();
        }, delay);
      };
    } catch {
      notify('offline');
    }
  };

  open();

  return {
    sendState(pkt) {
      if (closed) return;
      try {
        bc?.postMessage(pkt);
      } catch {
        /* ignore */
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > 16384) return;
      try {
        ws.send(JSON.stringify(pkt));
      } catch {
        /* ignore */
      }
    },
    sendMatchConfig(pkt) {
      if (closed) return;
      try {
        bc?.postMessage(pkt);
      } catch {
        /* ignore */
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      try {
        ws.send(JSON.stringify(pkt));
      } catch {
        /* ignore */
      }
    },
    getViewerCount: () => 0,
    close() {
      closed = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      try {
        ws?.close(1000, 'maze_exit');
      } catch {
        /* ignore */
      }
      ws = null;
      try {
        bc?.close();
      } catch {
        /* ignore */
      }
      bc = null;
    },
  };
}

/* ───────────────────────── autopilot (menu preview + local spectator fallback) ───────────────────────── */

function autopilot(sim: MazeSim, speedLevel: number): MazeDriveInput {
  const d = (id: string) => sim.sensors.find((s) => s.id === id)?.distanceCm ?? 999;
  const F = d('F');
  const FL = d('FL');
  const FR = d('FR');
  const R = d('R');
  let throttle = 0.8;
  let turn = 0;
  if (F < 26 || FL < 15 || FR < 15) {
    throttle = 0;
    turn = d('L') > R ? 1 : R > 40 ? -1 : 1;
  } else if (R > 45) {
    throttle = 0.5;
    turn = -0.8;
  } else {
    turn = Math.max(-0.5, Math.min(0.5, (R - 22) * -0.03));
  }
  return { throttle, turn, speedLevel, controlMode: 'car' };
}

/* ───────────────────────── types for local state ───────────────────────── */

type RunKind = 'practice' | 'pvp' | 'spectator' | 'tournament';
type RunOutcomeStatus = 'win' | 'lose' | 'ended';
interface RunOutcome {
  status: RunOutcomeStatus;
  title: string;
  subtitle?: string;
  stats: MazeRunStats;
  timedOut?: boolean;
  remainingDistanceM?: number | null;
}
type ReadyStage = 'standby' | 'countdown' | 'live';
type TouchControlMode = 'erovoutika' | 'joystick' | 'dpad';
type BoostMode = 'hold' | 'toggle';
interface RunConfig {
  kind: RunKind;
  seed?: string;
  difficulty: MazeDifficulty;
  algorithm?: MazeAlgorithm;
  finishPlacement?: FinishPlacement;
  roomCode?: string;
  tournamentId?: string;
  spectatorPlayerId?: string;
  sensorRangeCm?: number;
  visionMode?: MazeVisionMode;
  pvpRole?: 'host' | 'guest';
  opponent?: string;
  reveal?: boolean;
  initialReadyStage?: ReadyStage;
}
interface Heat {
  name: string;
  difficulty: MazeDifficulty;
  seed: string;
  timeMs: number;
  bumps: number;
  mapped: number;
  at: number;
}
interface OpponentLive {
  name: string;
  mappedPct: number;
  elapsedMs: number;
  wallBumps: number;
  finished: boolean;
  updatedAt: number;
  x?: number;
  z?: number;
  bodyColor?: string;
}
interface DriveRefState {
  throttle: number;
  turn: number;
  speedLevel: number;
  boost: boolean;
  active: boolean;
  at: number;
}
interface EroDriveRefState {
  throttle: number;
  turn: number;
  throttleActive: boolean;
  turnActive: boolean;
}

function initialParams() {
  const p = new URLSearchParams(window.location.search);
  const diff = p.get('difficulty')?.toLowerCase();
  const algo = (p.get('algorithm') ?? p.get('algo'))?.toLowerCase();
  const finish = p.get('finish')?.toLowerCase();
  const seed = p.get('seed')?.trim();
  const modeRaw = p.get('mode')?.toLowerCase();
  const tournRaw = p.get('tourn')?.trim();
  const resolvedTourn = tournRaw ? resolveMazeTournamentInput(tournRaw) : null;
  const tourn = resolvedTourn?.id ?? (tournRaw ? sanitizeMazeTournamentId(tournRaw) : null);
  const room = sanitizeRoomParam(p.get('room'));
  const viewRaw = p.get('view')?.toLowerCase();
  const view: 'blind' | 'god' | null = viewRaw === 'blind' || viewRaw === 'god' ? viewRaw : null;
  const visionRaw = p.get('vision')?.toLowerCase();
  const visionMode: MazeVisionMode | null =
    visionRaw === 'blind' || visionRaw === 'total-blackout' || visionRaw === 'open-eyes'
      ? visionRaw
      : null;
  const autoRaw = p.get('autostart')?.toLowerCase();
  const autostart = autoRaw === '1' || autoRaw === 'true' || autoRaw === 'yes';

  let menuView: MenuView = 'roles';
  if (modeRaw === 'management') {
    menuView = 'roles';
  } else if (modeRaw && (MENU_VIEW_IDS as readonly string[]).includes(modeRaw)) {
    menuView = modeRaw as MenuView;
  } else if (tourn) {
    menuView = 'tournament';
  }

  return {
    seed: seed ? seed.slice(0, 24) : null,
    difficulty: DIFFICULTIES.some((d) => d.id === diff) ? (diff as MazeDifficulty) : null,
    algorithm: ALGORITHMS.some((a) => a.id === algo) ? (algo as MazeAlgorithm) : null,
    finishPlacement: FINISHES.some((f) => f.id === finish) ? (finish as FinishPlacement) : null,
    menuView,
    tourn,
    room: room || null,
    view,
    visionMode,
    autostart,
  };
}

/* ───────────────────────── main component ───────────────────────── */

export function MazeBotGame() {
  const urlInit = useMemo(initialParams, []);
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MazeSceneController | null>(null);
  const simRef = useRef<MazeSim | null>(null);
  const mazeRef = useRef<MazeData | null>(null);
  const lastRes = useRef<MazeStepResult | null>(null);
  const keys = useRef(new Set<string>());
  const boostCodes = useRef(new Set<string>());
  const sfx = useRef<ReturnType<typeof createSfx> | null>(null);
  const hostRef = useRef<ArenaWirelessHost | null>(null);
  const queueRef = useRef<MatchmakingQueueClient | null>(null);
  const relayRef = useRef<MazeRelayHandle | null>(null);
  const tournTransportRef = useRef<MazeTournamentTransport | null>(null);
  const lastLaunchedTournRunRef = useRef<string | null>(null);
  const lastTournProgressAtRef = useRef(0);
  const readyTimerRef = useRef<number | null>(null);
  const prevPhoneReadyRef = useRef(false);
  const prevPhoneConnectedRef = useRef(false);
  const prevTournCountdownRef = useRef<number | null>(null);
  const lastHostQrSigRef = useRef('');
  const playerId = useMemo(() => getOrCreateMazePlayerId(), []);
  const phoneDrive = useRef<DriveRefState>({ throttle: 0, turn: 0, speedLevel: MAZE_FIXED_HIGH_SPEED, boost: false, active: false, at: 0 });
  const touchDriveRef = useRef<DriveRefState>({ throttle: 0, turn: 0, speedLevel: MAZE_FIXED_HIGH_SPEED, boost: false, active: false, at: 0 });
  const eroDriveRef = useRef<EroDriveRefState>({ throttle: 0, turn: 0, throttleActive: false, turnActive: false });
  const boostRef = useRef(false);
  const boostFillRef = useRef<HTMLDivElement | null>(null);
  const boostTextRef = useRef<HTMLSpanElement | null>(null);
  const bumpFlashRef = useRef<HTMLDivElement | null>(null);
  const bumpFlashUntilRef = useRef(0);
  const pvpSyncKeyRef = useRef('');
  const seenFinishedRacersRef = useRef<Set<string>>(new Set());
  const racerToastTimerRef = useRef<number | null>(null);
  const [racerFinishToast, setRacerFinishToast] = useState<string | null>(null);
  const hudForceRef = useRef(true);
  const lastUiBoostEnergyRef = useRef(100);
  const lastUiBoostingRef = useRef(false);
  const autoLaunchedRef = useRef(false);

  // Live remote spectator buffer (updated outside React for silky 60fps interpolation)
  const remoteSpecRef = useRef<{
    pkt: MazeStatePacket | null;
    receivedAt: number;
    renderX: number;
    renderZ: number;
    renderYaw: number;
    lastHits: Record<string, number>;
    wallSet: Set<string>;
    seedKey: string;
  }>({
    pkt: null,
    receivedAt: 0,
    renderX: 0,
    renderZ: 0,
    renderYaw: 0,
    lastHits: {},
    wallSet: new Set(),
    seedKey: '',
  });
  const activePlaySpecSnapRef = useRef<MazeTournamentSnapshot | null>(null);
  const specResultsKeyRef = useRef<string | null>(null);
  const specSnapRenderRef = useRef<{
    playerKey: string;
    x: number;
    z: number;
    yaw: number;
    wallIdsRef: string[] | undefined;
    wallSet: Set<string>;
    trailRef: Array<[number, number]> | undefined;
    trailPts: Array<{ x: number; z: number }>;
  }>({
    playerKey: '',
    x: 0,
    z: 0,
    yaw: 0,
    wallIdsRef: undefined,
    wallSet: new Set(),
    trailRef: undefined,
    trailPts: [],
  });

  const [name, setName] = useState<string>(loadInitialPlayerName);
  const [difficulty, setDifficulty] = useState<MazeDifficulty>(
    () => urlInit.difficulty ?? loadDifficulty(DIFF_KEY, 'easy'),
  );
  const [opts, setOpts] = useState<MazeOptions>(() => {
    const loaded = loadOptions();
    return urlInit.visionMode ? { ...loaded, visionMode: urlInit.visionMode } : loaded;
  });
  const [readyStage, setReadyStage] = useState<ReadyStage>('live');
  const [readyCountdown, setReadyCountdown] = useState<3 | 2 | 1 | 0 | null>(null);
  const [touchMode, setTouchMode] = useState<TouchControlMode>(() => {
    const saved = loadCleanStr(TOUCH_MODE_KEY, 'erovoutika');
    return saved === 'joystick' || saved === 'dpad' ? saved : 'erovoutika';
  });
  const [isMobileTouch, setIsMobileTouch] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches;
  });
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768 || window.innerHeight <= 520;
  });
  const [isPortrait, setIsPortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerHeight > window.innerWidth;
  });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [supportsNativeFs] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: unknown;
      msRequestFullscreen?: unknown;
    };
    return (
      typeof el.requestFullscreen === 'function' ||
      typeof el.webkitRequestFullscreen === 'function' ||
      typeof el.msRequestFullscreen === 'function'
    );
  });
  const [boostMode, setBoostMode] = useState<BoostMode>(() =>
    loadCleanStr(BOOST_MODE_KEY, 'hold') === 'toggle' ? 'toggle' : 'hold',
  );
  const [boostingUi, setBoostingUi] = useState(false);
  const [boostEnergyUi, setBoostEnergyUi] = useState(100);
  const [menuView, setMenuView] = useState<MenuView>(urlInit.menuView);
  const [visionPicked, setVisionPicked] = useState<boolean>(
    () => Boolean(urlInit.seed || urlInit.room || urlInit.autostart || urlInit.visionMode),
  );
  const [screen, setScreen] = useState<'menu' | 'play'>('menu');
  const [run, setRun] = useState<RunConfig | null>(null);
  const [mazeMeta, setMazeMeta] = useState<MazeData | null>(null);
  const [hud, setHud] = useState<MinimapData | null>(null);
  const [stats, setStats] = useState<MazeRunStats | null>(null);
  const [sensors, setSensors] = useState<MazeStepResult['sensors']>([]);
  const [, setRemoteMinCm] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [runOutcome, setRunOutcome] = useState<RunOutcome | null>(null);
  const [pendingFinishModal, setPendingFinishModal] = useState(false);

  // Broadcast Cinematics (drone fly-down intro, 2.5s FINISH!/YOU WIN, 5.0s Finish-Line Highlight Replay)
  const broadcast = useMatchBroadcastSequence();
  const broadcastRef = useRef(broadcast);
  broadcastRef.current = broadcast;
  const replayBufferRef = useRef<ReplayRingBuffer<MazeReplaySnapshot>>(
    new ReplayRingBuffer<MazeReplaySnapshot>(170, 33),
  );
  const frozenReplayRef = useRef<Array<ReplayFrame<MazeReplaySnapshot>>>([]);
  const replayBotScratchRef = useRef<MazeBotState>({
    x: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vz: 0,
    omega: 0,
    speedLevel: MAZE_FIXED_HIGH_SPEED,
    boostEnergy: 100,
    boosting: false,
  });
  const wheelDistRef = useRef<number>(0);
  const finishReplayTrailRef = useRef<Array<{ x: number; z: number }>>([]);
  const finishReplayWallsRef = useRef<ReadonlySet<string>>(new Set());
  const tournIntroStartedKeyRef = useRef<string>('');
  const [showOptions, setShowOptions] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [tournModalOpen, setTournModalOpen] = useState(false);
  const [tournModalTab, setTournModalTab] = useState<'active' | 'finished'>('active');
  const [playerMazeHistory, setPlayerMazeHistory] = useState<PersonalTournamentHistoryEntry[]>(() =>
    loadPlayerTournamentHistory('mazebot'),
  );
  const [selectedModalTournId, setSelectedModalTournId] = useState<string>('');
  const [showQr, setShowQr] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [godView, setGodView] = useState(() => urlInit.view === 'god');
  const [, setHeats] = useState<Heat[]>(() => {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(HEATS_KEY) || '[]');
      return Array.isArray(parsed) ? (parsed as Heat[]) : [];
    } catch {
      return [];
    }
  });

  // relay status
  const [relayStatus, setRelayStatus] = useState<'idle' | 'connecting' | 'online' | 'offline'>('idle');
  const [viewerCount, setViewerCount] = useState(0);
  const [specRemotePlayer, setSpecRemotePlayer] = useState<string | null>(null);
  const [opponentLive, setOpponentLive] = useState<OpponentLive | null>(null);

  // pvp
  const [queueState, setQueueState] = useState<'idle' | 'searching' | 'error'>('idle');
  const [queueMsg, setQueueMsg] = useState('');
  // spectator
  const [specCode, setSpecCode] = useState(urlInit.room ?? (urlInit.menuView === 'spectator' ? urlInit.seed ?? '' : ''));
  const [specTournId, setSpecTournId] = useState<string>('');
  const [specCodeError, setSpecCodeError] = useState<string>('');
  // tournament lobby
  const [discoveredTournaments, setDiscoveredTournaments] = useState<DiscoveredMazeTournament[]>(() =>
    discoverMazeTournaments(),
  );
  const [liveSnapshots, setLiveSnapshots] = useState<Record<string, MazeTournamentSnapshot>>(() => {
    const out: Record<string, MazeTournamentSnapshot> = {};
    for (const snap of listMazeTournamentSnapshots()) {
      out[sanitizeMazeTournamentId(snap.tournamentId)] = snap;
    }
    return out;
  });
  const persistedTournIdentityRef = useRef<PersistedMazeTournIdentity | null>(
    loadPersistedMazeTournIdentity(),
  );
  const initialRestoredTournId = useMemo(() => {
    if (urlInit.tourn) return urlInit.tourn;
    if (urlInit.menuView && urlInit.menuView !== 'tournament') return '';
    const saved = persistedTournIdentityRef.current;
    if (!saved?.activeTournId) return '';
    const cachedSnap = loadMazeTournamentSnapshot(saved.activeTournId);
    if (cachedSnap?.phase === 'FINISHED') return '';
    return saved.activeTournId;
  }, [urlInit.tourn, urlInit.menuView]);
  const [activeTournId, setActiveTournId] = useState<string>(() => initialRestoredTournId);
  const [tournCodeInput, setTournCodeInput] = useState<string>(() => {
    if (!initialRestoredTournId) return '';
    const snap = loadMazeTournamentSnapshot(initialRestoredTournId);
    return getMazeTournamentShortCode(snap ?? initialRestoredTournId);
  });
  const [tournCodeError, setTournCodeError] = useState<string>('');
  const [tournStatus, setTournStatus] = useState<'idle' | 'connecting' | 'online' | 'offline'>('idle');
  const [tournSnapshot, setTournSnapshot] = useState<MazeTournamentSnapshot | null>(() =>
    initialRestoredTournId ? loadMazeTournamentSnapshot(initialRestoredTournId) : null,
  );
  const pendingTournFinishRef = useRef<{
    tournamentId: string;
    playerId: string;
    name: string;
    mappedPct: number;
    wallBumps: number;
    elapsedMs: number;
    finished: boolean;
    timedOut: boolean;
    clearTimeMs: number | null;
    distanceToFinishM: number | null;
    posX: number;
    posZ: number;
    yaw: number;
    trail: Array<[number, number]>;
    wallIds: string[];
  } | null>(null);
  const [tournJoined, setTournJoined] = useState(false);
  const [showControlsModal, setShowControlsModal] = useState(false);
  const [showGameMenuModal, setShowGameMenuModal] = useState(false);
  const [hasTouchedJoystick, setHasTouchedJoystick] = useState(false);
  const hasTouchedJoystickRef = useRef(false);
  const [confirmAction, setConfirmAction] = useState<'restart' | 'leave' | 'end' | null>(null);
  const [mgmtNotice, setMgmtNotice] = useState<Pick<MazeTournamentNotice, 'title' | 'message' | 'tone'> | null>(null);
  const [removedFromTourn, setRemovedFromTourn] = useState<{ title: string; message: string } | null>(null);
  const modalsRef = useRef<{
    showControlsModal: boolean;
    showGameMenuModal: boolean;
    confirmAction: 'restart' | 'leave' | 'end' | null;
    showHistory: boolean;
    tournModalOpen: boolean;
  }>({
    showControlsModal: false,
    showGameMenuModal: false,
    confirmAction: null,
    showHistory: false,
    tournModalOpen: false,
  });
  modalsRef.current = { showControlsModal, showGameMenuModal, confirmAction, showHistory, tournModalOpen };
  const seenNoticeKeysRef = useRef<Map<string, number>>(new Map());
  const hostSeenMeRef = useRef<{ tid: string; at: number } | null>(null);
  const [usingThisPhone, setUsingThisPhone] = useState(false);
  const isTouchCapable =
    isMobileTouch ||
    (typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      (navigator.maxTouchPoints > 0 || window.innerWidth < 768));
  // phone link
  const [phone, setPhone] = useState<{ code: string; url: string; qr: string; connected: boolean; error: string | null }>({
    code: '',
    url: '',
    qr: '',
    connected: false,
    error: null,
  });
  const hadMazeTournPhoneRef = useRef<boolean>(false);
  const [mazeControllerReconnectQrOpen, setMazeControllerReconnectQrOpen] = useState<boolean>(false);
  useEffect(() => {
    hadMazeTournPhoneRef.current = false;
    setMazeControllerReconnectQrOpen(false);
  }, [activeTournId]);
  if (activeTournId && phone.connected) {
    hadMazeTournPhoneRef.current = true;
  }
  const meMazeTournRow =
    activeTournId && tournSnapshot
      ? tournSnapshot.players.find((pl) => pl.playerId === playerId) ?? null
      : null;
  const mazeTournRequiresPhone =
    hadMazeTournPhoneRef.current ||
    meMazeTournRow?.controllerKind === 'phone' ||
    tournSnapshot?.controlPolicy === 'erovoutika' ||
    tournSnapshot?.controlPolicy === 'joystick';
  const shouldRequireMazeControllerReconnectQr =
    screen === 'play' &&
    run?.kind === 'tournament' &&
    Boolean(activeTournId) &&
    !phone.connected &&
    !usingThisPhone &&
    mazeTournRequiresPhone &&
    !runOutcome &&
    !removedFromTourn &&
    !showQr &&
    !showGameMenuModal &&
    !showOptions &&
    !showControlsModal &&
    !confirmAction &&
    tournSnapshot?.phase !== 'FINISHED';
  useEffect(() => {
    if (!shouldRequireMazeControllerReconnectQr) {
      setMazeControllerReconnectQrOpen(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setMazeControllerReconnectQrOpen(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [shouldRequireMazeControllerReconnectQr]);

  // latest-value mirror for event handlers and the animation loop
  const live = useRef({
    screen,
    menuView,
    paused,
    run,
    opts,
    runOutcome,
    showOptions,
    showQr,
    showMap,
    godView,
    name,
    difficulty,
    readyStage,
    activeTournId,
    tournSnapshot,
  });
  live.current = {
    screen,
    menuView,
    paused,
    run,
    opts,
    runOutcome,
    showOptions,
    showQr,
    showMap,
    godView,
    name,
    difficulty,
    readyStage,
    activeTournId,
    tournSnapshot,
  };
  const speedLevelRef = useRef(opts.speedLevel);
  speedLevelRef.current = opts.speedLevel;
  const activeVisionMode: MazeVisionMode =
    (run?.kind === 'tournament' || run?.kind === 'spectator') && run.visionMode
      ? normalizeVisionMode(run.visionMode)
      : opts.visionMode;
  const isBlindFamily = activeVisionMode === 'blind' || activeVisionMode === 'total-blackout';
  const activeSensorRangeCm =
    run?.kind === 'tournament' && run.sensorRangeCm ? run.sensorRangeCm : opts.sensorRangeCm;
  const effectivePlayerName = sanitizePlayerName(name, 'Player 1');
  const mgmtPaused = run?.kind === 'tournament' && tournSnapshot?.paused === true;
  const isCompactMobileHud =
    screen === 'play' && run?.kind !== 'spectator' && (isMobileTouch || isCompactViewport);
  const isPracticeModalPaused =
    screen === 'play' &&
    run?.kind === 'practice' &&
    (showControlsModal ||
      showGameMenuModal ||
      showOptions ||
      showMap ||
      showQr ||
      Boolean(confirmAction));
  const practiceModalPauseRef = useRef(false);
  practiceModalPauseRef.current = isPracticeModalPaused;

  /* persistence */
  useEffect(() => saveStr(NAME_KEY, name), [name]);
  useEffect(() => saveStr(DIFF_KEY, difficulty), [difficulty]);
  useEffect(() => saveStr(TOUCH_MODE_KEY, touchMode), [touchMode]);
  useEffect(() => saveStr(BOOST_MODE_KEY, boostMode), [boostMode]);
  useEffect(() => {
    saveJson(OPT_KEY, opts);
  }, [opts]);
  useEffect(() => {
    sceneRef.current?.setOptions({ ...opts, visionMode: activeVisionMode });
  }, [opts, activeVisionMode]);

  const clearReadyTimer = useCallback(() => {
    if (readyTimerRef.current !== null) {
      window.clearTimeout(readyTimerRef.current);
      readyTimerRef.current = null;
    }
  }, []);

  const syncHostPhase = useCallback((phase: 'READY' | 'PLAYING') => {
    const host = hostRef.current;
    if (!host) return;
    const L = live.current;
    const hostLabel = sanitizePlayerName(L.name, 'Player 1').toUpperCase().slice(0, 14);
    const inTourn =
      L.run?.kind === 'tournament' || (L.screen === 'menu' && L.menuView === 'tournament' && Boolean(L.activeTournId));
    const controlPolicy = inTourn ? (L.tournSnapshot?.controlPolicy ?? 'any') : undefined;
    const mgmtPaused = L.run?.kind === 'tournament' && L.tournSnapshot?.paused === true;
    host.updateLobbyMeta(
      '1v1-cpu',
      { home: hostLabel, away: 'MAZE' },
      mgmtPaused ? 'PAUSED' : phase,
      controlPolicy ? { controlPolicy } : undefined,
    );
  }, []);

  const requestLandscapeFullscreen = useCallback(async () => {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
      msRequestFullscreen?: () => Promise<void> | void;
    };
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      msFullscreenElement?: Element | null;
    };
    try {
      const alreadyFs = Boolean(
        doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement,
      );
      if (!alreadyFs) {
        if (typeof docEl.requestFullscreen === 'function') {
          await docEl.requestFullscreen({ navigationUI: 'hide' });
        } else if (typeof docEl.webkitRequestFullscreen === 'function') {
          await docEl.webkitRequestFullscreen();
        } else if (typeof docEl.msRequestFullscreen === 'function') {
          await docEl.msRequestFullscreen();
        }
      }
    } catch {
      /* iOS Safari / blocked fullscreen */
    }
    try {
      const orientation = window.screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      /* orientation lock unsupported */
    }
    try {
      window.scrollTo(0, 1);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      msFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
      msExitFullscreen?: () => Promise<void> | void;
    };
    const isFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
    if (isFs) {
      try {
        if (typeof doc.exitFullscreen === 'function') await doc.exitFullscreen();
        else if (typeof doc.webkitExitFullscreen === 'function') await doc.webkitExitFullscreen();
        else if (typeof doc.msExitFullscreen === 'function') await doc.msExitFullscreen();
      } catch {
        /* ignore */
      }
    } else {
      await requestLandscapeFullscreen();
    }
  }, [requestLandscapeFullscreen]);

  const applyTournamentNotice = useCallback(
    (
      notice: {
        id?: string;
        targetPlayerId?: string | null;
        title: string;
        message: string;
        tone: 'info' | 'warn' | 'danger';
      },
      opts?: { dedupe?: boolean },
    ) => {
      if (notice.targetPlayerId && notice.targetPlayerId !== playerId) return;
      if (opts?.dedupe !== false) {
        const key = notice.id || `${notice.tone}|${notice.title}|${notice.message}`;
        const now = Date.now();
        const prev = seenNoticeKeysRef.current.get(key);
        if (prev && (notice.id || now - prev < 4000)) return;
        seenNoticeKeysRef.current.set(key, now);
      }
      const isRemoval =
        notice.tone === 'danger' &&
        /removed/i.test(`${notice.title} ${notice.message}`);
      if (isRemoval) {
        setRemovedFromTourn({ title: notice.title, message: notice.message });
        setMgmtNotice(null);
        try {
          hostRef.current?.notifyRoomDeleted?.(notice.message || notice.title);
        } catch {
          /* ignore */
        }
        return;
      }
      setMgmtNotice({ title: notice.title, message: notice.message, tone: notice.tone });
    },
    [playerId],
  );

  useEffect(() => {
    const updateViewport = () => {
      setIsMobileTouch(window.matchMedia('(pointer: coarse)').matches);
      setIsCompactViewport(window.innerWidth < 768 || window.innerHeight <= 520);
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    const onFsChange = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        msFullscreenElement?: Element | null;
      };
      setIsFullscreen(
        Boolean(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement),
      );
    };
    updateViewport();
    onFsChange();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange as EventListener);
    document.addEventListener('msfullscreenchange', onFsChange as EventListener);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange as EventListener);
      document.removeEventListener('msfullscreenchange', onFsChange as EventListener);
    };
  }, []);

  useEffect(() => {
    setSoundMuted(!opts.soundFx);
    const host = hostRef.current;
    if (host) {
      const L = live.current;
      const hostLabel = sanitizePlayerName(L.name, 'Player 1').toUpperCase().slice(0, 14);
      const phase: 'READY' | 'PLAYING' | 'PAUSED' = mgmtPaused
        ? 'PAUSED'
        : L.screen === 'play' && L.readyStage === 'live'
          ? 'PLAYING'
          : 'READY';
      host.updateLobbyMeta('1v1-cpu', { home: hostLabel, away: 'MAZE' }, phase, {
        screenMuted: !opts.soundFx,
      });
    }
  }, [opts.soundFx, phone.connected, mgmtPaused]);

  useEffect(() => {
    const onGesture = () => {
      unlockRobotAnnouncer();
    };
    window.addEventListener('pointerdown', onGesture, { once: true });
    window.addEventListener('keydown', onGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, []);

  const triggerPracticeReady = useCallback(() => {
    const L = live.current;
    if (L.screen !== 'play' || L.run?.kind !== 'practice' || L.readyStage !== 'standby') return;
    unlockRobotAnnouncer();
    if (window.matchMedia('(pointer: coarse)').matches) {
      void requestLandscapeFullscreen();
    }
    clearReadyTimer();
    setReadyStage('countdown');
    live.current.readyStage = 'countdown';
    setReadyCountdown(null);

    const activeVis = L.run.visionMode ?? L.opts.visionMode;
    const diffLabel =
      DIFFICULTIES.find((d) => d.id === (L.run?.difficulty ?? L.difficulty))?.label ?? 'Maze';
    broadcastRef.current.startIntro({
      gameType: 'mazebot',
      stakes: deriveStakesBanner({
        gameType: 'mazebot',
        isTournament: false,
        matchStakes: `${visionModeLabel(activeVis).toUpperCase()} · ${diffLabel.toUpperCase()}`,
      }),
      onUnlockControls: () => {
        if (live.current.screen !== 'play' || live.current.run?.kind !== 'practice') return;
        setReadyCountdown(null);
        setReadyStage('live');
        live.current.readyStage = 'live';
        syncHostPhase('PLAYING');
      },
      onComplete: () => {
        if (live.current.screen !== 'play' || live.current.run?.kind !== 'practice') return;
        if (live.current.readyStage !== 'live') {
          setReadyCountdown(null);
          setReadyStage('live');
          live.current.readyStage = 'live';
          syncHostPhase('PLAYING');
        }
      },
    });
  }, [clearReadyTimer, requestLandscapeFullscreen, syncHostPhase]);

  const schedulePvpCountdown = useCallback(
    (startAt: number) => {
      unlockRobotAnnouncer();
      clearReadyTimer();
      setReadyStage('countdown');
      live.current.readyStage = 'countdown';
      broadcastRef.current.startIntro({
        gameType: 'mazebot',
        stakes: deriveStakesBanner({
          gameType: 'mazebot',
          isTournament: false,
          matchStakes: 'PVP SPEEDRUN DUEL',
        }),
      });
      let lastShown: 3 | 2 | 1 | 0 | null = null;
      const tickGate = () => {
        if (live.current.screen !== 'play' || live.current.run?.kind !== 'pvp') {
          clearReadyTimer();
          return;
        }
        const remMs = startAt - Date.now();
        if (remMs <= 0) {
          if (lastShown !== 0) {
            lastShown = 0;
            setReadyCountdown(0);
            if (live.current.opts.soundFx && !broadcastRef.current.isIntroActive) {
              sfx.current?.countdown(true);
            }
          }
          readyTimerRef.current = window.setTimeout(() => {
            readyTimerRef.current = null;
            if (live.current.screen !== 'play' || live.current.run?.kind !== 'pvp') return;
            setReadyCountdown(null);
            setReadyStage('live');
            live.current.readyStage = 'live';
            syncHostPhase('PLAYING');
          }, 420);
          return;
        }
        const sec = Math.min(3, Math.max(1, Math.ceil(remMs / 1000))) as 3 | 2 | 1;
        if (sec !== lastShown) {
          lastShown = sec;
          setReadyCountdown(sec);
          if (live.current.opts.soundFx && !broadcastRef.current.isIntroActive) {
            sfx.current?.countdown(false);
          }
        }
        readyTimerRef.current = window.setTimeout(tickGate, Math.min(120, Math.max(25, remMs % 250 || 60)));
      };
      tickGate();
    },
    [clearReadyTimer, syncHostPhase],
  );

  useEffect(() => () => clearReadyTimer(), [clearReadyTimer]);

  const stopRelay = useCallback(() => {
    relayRef.current?.close();
    relayRef.current = null;
    remoteSpecRef.current = {
      pkt: null,
      receivedAt: 0,
      renderX: 0,
      renderZ: 0,
      renderYaw: 0,
      lastHits: {},
      wallSet: new Set(),
      seedKey: '',
    };
    setRelayStatus('idle');
    setViewerCount(0);
    setSpecRemotePlayer(null);
    setOpponentLive(null);
    setRemoteMinCm(null);
  }, []);

  /* ── run lifecycle ── */
  const startRun = useCallback((cfg: RunConfig) => {
    clearReadyTimer();
    stopRelay();
    touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, boost: false, active: false };
    eroDriveRef.current = { throttle: 0, turn: 0, throttleActive: false, turnActive: false };
    boostRef.current = false;
    boostCodes.current.clear();
    lastUiBoostingRef.current = false;
    lastUiBoostEnergyRef.current = 100;
    setBoostingUi(false);
    setBoostEnergyUi(100);
    hudForceRef.current = true;
    sfx.current?.setBoost(false);

    const effectiveVision: MazeVisionMode =
      cfg.visionMode ?? live.current.opts.visionMode;
    const maze = generateMaze({
      seed: cfg.seed,
      difficulty: cfg.difficulty,
      algorithm: cfg.algorithm,
      finishPlacement: cfg.finishPlacement,
      visionMode: effectiveVision,
    });
    const sim = new MazeSim(maze, live.current.opts.speedLevel);
    mazeRef.current = maze;
    simRef.current = sim;
    lastRes.current = null;
    // Always default player & spectator POV camera to Chase (low rear) at the start of every run
    if (live.current.opts.cameraMode !== 'chase') {
      setOpts((o) => ({ ...o, cameraMode: 'chase' }));
    }
    sceneRef.current?.setOptions({ ...live.current.opts, cameraMode: 'chase', visionMode: effectiveVision });
    sceneRef.current?.loadMaze(maze);
    const rev = cfg.kind === 'spectator' ? !!cfg.reveal : false;
    sceneRef.current?.setRevealAll(rev);
    setGodView(rev);
    setMazeMeta(maze);
    setRun({ ...cfg, visionMode: effectiveVision });
    setPaused(false);
    setRunOutcome(null);
    setPendingFinishModal(false);
    replayBufferRef.current.clear();
    frozenReplayRef.current = [];
    wheelDistRef.current = 0;
    tournIntroStartedKeyRef.current = '';
    broadcastRef.current.resetSequence();
    sceneRef.current?.setCinematicOverride(null);
    setShowMap(false);
    setSensors([]);
    setStats(null);
    setHud(null);
    const nextStage: ReadyStage =
      cfg.initialReadyStage ?? (cfg.kind === 'practice' ? 'standby' : cfg.kind === 'pvp' ? 'countdown' : 'live');
    setReadyStage(nextStage);
    live.current.readyStage = nextStage;
    setReadyCountdown(nextStage === 'countdown' ? 3 : null);
    pvpSyncKeyRef.current = '';
    seenFinishedRacersRef.current.clear();
    setRacerFinishToast(null);
    syncHostPhase(nextStage === 'live' ? 'PLAYING' : 'READY');
    setScreen('play');

    // Attach lightweight relay for remote spectator / live practice broadcast / PvP progress
    if (cfg.roomCode) {
      if (cfg.kind === 'spectator') {
        relayRef.current = createMazeRelayClient(cfg.roomCode, true, {
          onStatus: (st) => setRelayStatus(st),
          onRemoteState: (pkt) => {
            const rs = remoteSpecRef.current;
            const pktVision: MazeVisionMode = pkt.visionMode
              ? normalizeVisionMode(pkt.visionMode)
              : live.current.opts.visionMode;
            const seedKey = `${pkt.seed}|${pkt.difficulty}|${pkt.algorithm}|${pkt.finishPlacement}|${pktVision}`;
            const isFirst = !rs.pkt || rs.seedKey !== seedKey;
            rs.pkt = pkt;
            rs.receivedAt = performance.now();
            if (isFirst) {
              rs.renderX = pkt.x;
              rs.renderZ = pkt.z;
              rs.renderYaw = pkt.yaw;
              rs.lastHits = {};
              rs.wallSet.clear();
              rs.seedKey = seedKey;
              const remoteMaze = generateMaze({
                seed: pkt.seed,
                difficulty: pkt.difficulty,
                algorithm: pkt.algorithm,
                finishPlacement: pkt.finishPlacement,
                visionMode: pktVision,
              });
              mazeRef.current = remoteMaze;
              sceneRef.current?.setOptions({ ...live.current.opts, visionMode: pktVision });
              sceneRef.current?.loadMaze(remoteMaze);
              setMazeMeta(remoteMaze);
              setRun((r) => (r && r.visionMode !== pktVision ? { ...r, visionMode: pktVision } : r));
            }
            if (Array.isArray(pkt.wallIds)) {
              const nowT = performance.now();
              for (const id of pkt.wallIds) {
                if (!rs.wallSet.has(id)) {
                  rs.wallSet.add(id);
                  rs.lastHits[id] = nowT;
                }
              }
            }
            if (typeof pkt.viewers === 'number') setViewerCount(pkt.viewers);
            setSpecRemotePlayer(pkt.name || 'Remote Player');
            setRemoteMinCm(pkt.minCm ?? null);
          },
        });
      } else if (cfg.kind === 'pvp' && cfg.pvpRole === 'guest') {
        const applySyncedMatchConfig = (pkt: MazeMatchConfigPacket) => {
          const syncKey = `${pkt.room}|${pkt.seed}|${pkt.difficulty}|${pkt.visionMode}|${pkt.sensorRangeCm}|${pkt.startAt}`;
          if (pvpSyncKeyRef.current === syncKey) return;
          pvpSyncKeyRef.current = syncKey;
          const syncedVision = normalizeVisionMode(pkt.visionMode);
          const syncedDiff: MazeDifficulty = DIFFICULTIES.some((d) => d.id === pkt.difficulty)
            ? pkt.difficulty
            : cfg.difficulty;
          const syncedRange = Math.min(
            SENSOR_RANGE_MAX_CM,
            Math.max(SENSOR_RANGE_MIN_CM, Math.round(pkt.sensorRangeCm)),
          );
          const syncedMaze = generateMaze({
            seed: pkt.seed,
            difficulty: syncedDiff,
            algorithm: cfg.algorithm,
            finishPlacement: cfg.finishPlacement,
            visionMode: syncedVision,
          });
          const syncedSim = new MazeSim(syncedMaze, live.current.opts.speedLevel);
          mazeRef.current = syncedMaze;
          simRef.current = syncedSim;
          lastRes.current = null;
          sceneRef.current?.setOptions({
            ...live.current.opts,
            cameraMode: 'chase',
            visionMode: syncedVision,
            sensorRangeCm: syncedRange,
          });
          sceneRef.current?.loadMaze(syncedMaze);
          setMazeMeta(syncedMaze);
          setRun((r) =>
            r
              ? {
                  ...r,
                  seed: pkt.seed,
                  difficulty: syncedDiff,
                  visionMode: syncedVision,
                  sensorRangeCm: syncedRange,
                }
              : r,
          );
          hudForceRef.current = true;
          schedulePvpCountdown(pkt.startAt);
        };
        relayRef.current = createMazeRelayClient(cfg.roomCode, false, {
          onStatus: (st) => setRelayStatus(st),
          onMatchConfig: applySyncedMatchConfig,
          onRemoteState: (pkt) => {
            setOpponentLive({
              name: pkt.name || cfg.opponent || 'Opponent',
              mappedPct: pkt.mappedPct,
              elapsedMs: pkt.elapsedMs,
              wallBumps: pkt.wallBumps,
              finished: pkt.finished,
              updatedAt: performance.now(),
              x: pkt.x,
              z: pkt.z,
            });
          },
        });
        // Fallback countdown in case host config packet is delayed
        schedulePvpCountdown(Date.now() + 3400);
      } else {
        relayRef.current = createMazeRelayHost(cfg.roomCode, {
          onStatus: (st, viewers) => {
            setRelayStatus(st);
            setViewerCount(viewers);
          },
          onRemoteState: (pkt) => {
            if (cfg.kind === 'pvp') {
              setOpponentLive({
                name: pkt.name || cfg.opponent || 'Opponent',
                mappedPct: pkt.mappedPct,
                elapsedMs: pkt.elapsedMs,
                wallBumps: pkt.wallBumps,
                finished: pkt.finished,
                updatedAt: performance.now(),
                x: pkt.x,
                z: pkt.z,
              });
            }
          },
        });
        if (cfg.kind === 'pvp') {
          const startAt = Date.now() + 3300;
          relayRef.current.sendMatchConfig({
            kind: 'maze_match_config',
            room: cfg.roomCode,
            seed: maze.seed,
            difficulty: cfg.difficulty,
            visionMode: effectiveVision,
            sensorRangeCm: live.current.opts.sensorRangeCm,
            startAt,
          });
          schedulePvpCountdown(startAt);
        }
      }
    }
  }, [clearReadyTimer, schedulePvpCountdown, stopRelay, syncHostPhase]);

  const loadPreview = useCallback(() => {
    const maze = generateMaze({ difficulty: 'easy' });
    mazeRef.current = maze;
    simRef.current = new MazeSim(maze, 3);
    lastRes.current = null;
    sceneRef.current?.loadMaze(maze);
    sceneRef.current?.setRevealAll(true);
  }, []);

  const resetSame = useCallback(() => {
    clearReadyTimer();
    touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, boost: false, active: false };
    eroDriveRef.current = { throttle: 0, turn: 0, throttleActive: false, turnActive: false };
    boostRef.current = false;
    boostCodes.current.clear();
    lastUiBoostingRef.current = false;
    lastUiBoostEnergyRef.current = 100;
    setBoostingUi(false);
    setBoostEnergyUi(100);
    hudForceRef.current = true;
    sfx.current?.setBoost(false);
    simRef.current?.reset();
    lastRes.current = null;
    setRunOutcome(null);
    setPendingFinishModal(false);
    replayBufferRef.current.clear();
    frozenReplayRef.current = [];
    wheelDistRef.current = 0;
    tournIntroStartedKeyRef.current = '';
    broadcastRef.current.resetSequence();
    sceneRef.current?.setCinematicOverride(null);
    setPaused(false);
    const L = live.current;
    const nextStage: ReadyStage =
      L.run?.kind === 'practice'
        ? 'standby'
        : L.run?.kind === 'tournament' && L.tournSnapshot?.phase === 'READY_GATE'
          ? 'standby'
          : L.run?.kind === 'tournament' && L.tournSnapshot?.phase === 'COUNTDOWN'
            ? 'countdown'
            : 'live';
    setReadyStage(nextStage);
    live.current.readyStage = nextStage;
    setReadyCountdown(nextStage === 'countdown' ? (L.tournSnapshot?.countdown ?? null) : null);
    syncHostPhase(nextStage === 'live' ? 'PLAYING' : 'READY');
  }, [clearReadyTimer, syncHostPhase]);

  const newMaze = useCallback(() => {
    const r = live.current.run;
    if (r) startRun({ ...r, seed: randomSeed(), reveal: live.current.godView });
  }, [startRun]);

  const replaySeed = useCallback(() => {
    const r = live.current.run;
    if (r && mazeRef.current) startRun({ ...r, seed: mazeRef.current.seed });
  }, [startRun]);

  const toMenu = useCallback((targetView: MenuView = 'roles') => {
    clearReadyTimer();
    queueRef.current?.cancel();
    queueRef.current = null;
    stopRelay();
    touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, boost: false, active: false };
    eroDriveRef.current = { throttle: 0, turn: 0, throttleActive: false, turnActive: false };
    boostRef.current = false;
    boostCodes.current.clear();
    lastUiBoostingRef.current = false;
    setBoostingUi(false);
    setBoostEnergyUi(100);
    sfx.current?.setBoost(false);
    setShowControlsModal(false);
    setShowGameMenuModal(false);
    hasTouchedJoystickRef.current = false;
    setHasTouchedJoystick(false);
    setConfirmAction(null);
    setSpecRoomMenuOpen(false);
    setSpecResultsDismissedId(null);
    setQueueState('idle');
    setScreen('menu');
    setMenuView(targetView);
    setPaused(false);
    setRunOutcome(null);
    setPendingFinishModal(false);
    replayBufferRef.current.clear();
    frozenReplayRef.current = [];
    wheelDistRef.current = 0;
    tournIntroStartedKeyRef.current = '';
    broadcastRef.current.resetSequence();
    sceneRef.current?.setCinematicOverride(null);
    setRemovedFromTourn(null);
    setMgmtNotice(null);
    hostSeenMeRef.current = null;
    setUsingThisPhone(false);
    setReadyStage('live');
    live.current.readyStage = 'live';
    setReadyCountdown(null);
    setRun(null);
    loadPreview();
  }, [clearReadyTimer, loadPreview, stopRelay]);

  const exitGame = () => {
    stopRelay();
    window.location.href = `${import.meta.env.BASE_URL}?entered=1`;
  };

  /** Freeze the final run: snapshot the full trail + robot pose into the HUD, silence boost, open the outcome modal. */
  const finishRunWithOutcome = useCallback(
    (
      status: RunOutcomeStatus,
      title: string,
      subtitle: string | undefined,
      stats: MazeRunStats,
      extra?: { timedOut?: boolean; remainingDistanceM?: number | null },
    ) => {
      if (live.current.runOutcome) return;
      const sim = simRef.current;
      const maze = mazeRef.current;
      if (sim && maze) {
        const snap = sim.snapshot();
        setHud({
          maze,
          state: { ...snap.state },
          discoveredWallIds: snap.discoveredWallIds,
          trail: snap.trail.slice(),
          finishDiscovered: snap.finishDiscovered,
          wallBumps: snap.stats.wallBumps,
          mappedPct: mappedPct(snap.stats),
        });
        setStats(extra?.timedOut ? stats : snap.stats);
      }
      hudForceRef.current = true;
      sfx.current?.setBoost(false);
      touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, boost: false, active: false };
      eroDriveRef.current = { throttle: 0, turn: 0, throttleActive: false, turnActive: false };
      boostRef.current = false;
      boostCodes.current.clear();
      keys.current.clear();
      lastUiBoostingRef.current = false;
      setBoostingUi(false);
      const outcome: RunOutcome = {
        status,
        title,
        subtitle,
        stats,
        timedOut: extra?.timedOut,
        remainingDistanceM: extra?.remainingDistanceM,
      };
      live.current.runOutcome = outcome;
      setRunOutcome(outcome);
    },
    [],
  );

  /* ── scene + main loop ── */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const scene = createMazeScene(el, loadOptions());
    sceneRef.current = scene;
    sfx.current = createSfx();
    loadPreview();

    let raf = 0;
    let last = performance.now();
    let hudAt = 0;
    let pingAt = 0;
    let relayAt = 0;
    let lastWallCountSent = -1;
    let lastFullSyncAt = 0;
    const onResize = () => scene.resize();
    window.addEventListener('resize', onResize);

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((t - last) / 1000, 0.05);
      last = t;
      const L = live.current;
      const playing = L.screen === 'play';

      // Remote live spectator mode (smoothly interpolates live player packets when available)
      const rs = remoteSpecRef.current;
      const isRemoteLive =
        playing &&
        L.run?.kind === 'spectator' &&
        Boolean(L.run.roomCode) &&
        rs.pkt !== null &&
        t - rs.receivedAt < 8000;

      if (isRemoteLive && rs.pkt) {
        sfx.current?.setBoost(false);
        const pkt = rs.pkt;
        const alpha = Math.min(1, dt * 10);
        rs.renderX += (pkt.x - rs.renderX) * alpha;
        rs.renderZ += (pkt.z - rs.renderZ) * alpha;
        let dyaw = pkt.yaw - rs.renderYaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        rs.renderYaw += dyaw * alpha;

        const rState: MazeBotState = {
          x: rs.renderX,
          z: rs.renderZ,
          yaw: rs.renderYaw,
          vx: 0,
          vz: 0,
          omega: 0,
          speedLevel: L.opts.speedLevel,
          boostEnergy: 100,
          boosting: false,
        };
        scene.updateFrame(
          rState,
          [],
          rs.wallSet,
          rs.lastHits,
          pkt.finishDiscovered,
          pkt.trail ?? [],
          dt,
        );
        if (hudForceRef.current || t - hudAt >= 120) {
          hudAt = t;
          hudForceRef.current = false;
          const maze = mazeRef.current;
          if (maze) {
            const wallIds = Array.from(rs.wallSet);
            setStats({
              elapsedMs: pkt.elapsedMs,
              wallBumps: pkt.wallBumps,
              wallsDiscovered: pkt.wallsDiscovered,
              totalWalls: pkt.totalWalls,
              distanceTraveledM: 0,
              finished: pkt.finished,
              finishDiscovered: pkt.finishDiscovered,
            });
            setHud({
              maze,
              state: rState,
              discoveredWallIds: wallIds,
              trail: pkt.trail ?? [],
              finishDiscovered: pkt.finishDiscovered,
              wallBumps: pkt.wallBumps,
              mappedPct: pkt.mappedPct,
            });
          }
        }
        return;
      }

      // Pure read-only tournament / room spectator fallback (never drives fake autopilot car)
      if (
        playing &&
        L.run?.kind === 'spectator' &&
        (Boolean(L.run.tournamentId) || Boolean(L.run.roomCode))
      ) {
        sfx.current?.setBoost(false);
        const sim = simRef.current;
        const maze = mazeRef.current;
        if (!sim || !maze) return;
        const snap = activePlaySpecSnapRef.current;
        const snapPlayer =
          snap?.players.find((pl) => pl.playerId === L.run?.spectatorPlayerId) ??
          snap?.players.find(
            (pl) =>
              Boolean(L.run?.roomCode) &&
              (pl.roomCode || getMazeSlotRoomCode(snap.tournamentId, pl.playerId)) === L.run?.roomCode,
          ) ??
          null;
        if (snapPlayer) {
          const sr = specSnapRenderRef.current;
          const pKey = `${snap?.tournamentId ?? ''}:${snapPlayer.playerId}`;
          const targetX = typeof snapPlayer.posX === 'number' ? snapPlayer.posX : sim.state.x;
          const targetZ = typeof snapPlayer.posZ === 'number' ? snapPlayer.posZ : sim.state.z;
          const targetYaw = typeof snapPlayer.yaw === 'number' ? snapPlayer.yaw : sim.state.yaw;
          if (sr.playerKey !== pKey) {
            sr.playerKey = pKey;
            sr.x = targetX;
            sr.z = targetZ;
            sr.yaw = targetYaw;
            sr.wallIdsRef = undefined;
            sr.wallSet = new Set();
            sr.trailRef = undefined;
            sr.trailPts = [];
          } else {
            const alpha = Math.min(1, dt * 10);
            sr.x += (targetX - sr.x) * alpha;
            sr.z += (targetZ - sr.z) * alpha;
            let dyaw = targetYaw - sr.yaw;
            while (dyaw > Math.PI) dyaw -= Math.PI * 2;
            while (dyaw < -Math.PI) dyaw += Math.PI * 2;
            sr.yaw += dyaw * alpha;
          }
          if (sr.wallIdsRef !== snapPlayer.wallIds) {
            sr.wallIdsRef = snapPlayer.wallIds;
            sr.wallSet = new Set(snapPlayer.wallIds ?? []);
          }
          if (sr.trailRef !== snapPlayer.trail) {
            sr.trailRef = snapPlayer.trail;
            sr.trailPts = (snapPlayer.trail ?? []).map(([tx, tz]) => ({ x: tx, z: tz }));
          }
          const finishDiscovered = snapPlayer.runStatus === 'FINISHED' && !snapPlayer.timedOut;
          const rState: MazeBotState = {
            x: sr.x,
            z: sr.z,
            yaw: sr.yaw,
            vx: 0,
            vz: 0,
            omega: 0,
            speedLevel: L.opts.speedLevel,
            boostEnergy: 100,
            boosting: false,
          };
          scene.updateFrame(rState, [], sr.wallSet, {}, finishDiscovered, sr.trailPts, dt);
          if (hudForceRef.current || t - hudAt >= 120) {
            hudAt = t;
            hudForceRef.current = false;
            const wallIds = Array.from(sr.wallSet);
            setStats({
              elapsedMs: snapPlayer.clearTimeMs ?? snapPlayer.elapsedMs,
              wallBumps: snapPlayer.wallBumps,
              wallsDiscovered: wallIds.length,
              totalWalls: sim.stats().totalWalls,
              distanceTraveledM: 0,
              finished: snapPlayer.runStatus === 'FINISHED',
              finishDiscovered,
            });
            setHud({
              maze,
              state: rState,
              discoveredWallIds: wallIds,
              trail: sr.trailPts,
              finishDiscovered,
              wallBumps: snapPlayer.wallBumps,
              mappedPct: snapPlayer.mappedPct,
            });
          }
        } else {
          // Waiting for first stream packet or tournament snapshot — keep car stationary
          scene.updateFrame(sim.state, [], sim.discovered, {}, false, [], dt);
        }
        return;
      }

      const sim = simRef.current;
      if (!sim) return;
      const auto = !playing || (L.run?.kind === 'spectator' && !L.run.tournamentId && !L.run.roomCode);
      const mgmtFrozen = L.run?.kind === 'tournament' && L.tournSnapshot?.paused === true;
      const effectivePaused =
        L.run?.kind === 'practice' || L.run?.kind === 'tournament'
          ? L.paused || practiceModalPauseRef.current
          : false;
      const running =
        !effectivePaused &&
        !mgmtFrozen &&
        !L.runOutcome &&
        L.readyStage === 'live' &&
        (!playing || !sim.finished || auto);

      if (auto && sim.finished && running) {
        if (!playing) loadPreview();
        else sim.reset();
      }
      const spd = auto && !playing ? 3 : L.opts.speedLevel;
      const kbBoost = boostCodes.current.size > 0;
      const input: MazeDriveInput = auto
        ? autopilot(sim, spd)
        : readInput(
            keys.current,
            kbBoost,
            phoneDrive.current,
            touchDriveRef.current,
            eroDriveRef.current,
            boostRef.current,
            L.opts,
          );
      const effectiveSensorRange =
        playing && (L.run?.kind === 'tournament' || L.run?.kind === 'pvp') && L.run.sensorRangeCm
          ? L.run.sensorRangeCm
          : L.opts.sensorRangeCm;
      const activeStepVision: MazeVisionMode =
        playing && L.run?.visionMode ? normalizeVisionMode(L.run.visionMode) : L.opts.visionMode;
      const isStepBlindFamily =
        activeStepVision === 'blind' || activeStepVision === 'total-blackout';
      const res = sim.step(
        running ? input : { ...input, throttle: 0, turn: 0, boost: false },
        running ? dt : 0,
        t,
        effectiveSensorRange,
        playing && isStepBlindFamily,
      );
      lastRes.current = res;

      // Record 5.0s lightweight MazeBot pose snapshots while driving for Finish-Line Highlight Replay
      if (playing && !auto && running) {
        const fwdV = res.state.vx * Math.sin(res.state.yaw) + res.state.vz * Math.cos(res.state.yaw);
        wheelDistRef.current += fwdV * dt;
        replayBufferRef.current.record(t, () => ({
          x: res.state.x,
          z: res.state.z,
          yaw: res.state.yaw,
          wheelDist: wheelDistRef.current,
          vx: res.state.vx,
          vz: res.state.vz,
          omega: res.state.omega,
          boosting: Boolean(res.state.boosting),
          boostEnergy: res.state.boostEnergy,
        }));
      }

      scene.setCinematicOverride(playing && !auto ? broadcastRef.current.cameraOverrideRef.current : null);

      if (
        playing &&
        !auto &&
        broadcastRef.current.phase === 'end_highlight' &&
        frozenReplayRef.current.length > 0
      ) {
        const pair = sampleReplayFramePair(
          frozenReplayRef.current,
          broadcastRef.current.highlightProgressRef.current,
        );
        if (pair) {
          const t = Math.max(0, Math.min(1, pair.alpha));
          const a = pair.a;
          const b = pair.b;
          const rb = replayBotScratchRef.current;
          rb.x = a.x + (b.x - a.x) * t;
          rb.z = a.z + (b.z - a.z) * t;
          rb.yaw = lerpAngle(a.yaw, b.yaw, t);
          rb.vx = a.vx + (b.vx - a.vx) * t;
          rb.vz = a.vz + (b.vz - a.vz) * t;
          rb.omega = a.omega + (b.omega - a.omega) * t;
          rb.speedLevel = L.opts.speedLevel;
          rb.boostEnergy = a.boostEnergy + (b.boostEnergy - a.boostEnergy) * t;
          rb.boosting = t >= 0.5 ? b.boosting : a.boosting;
          scene.updateFrame(
            rb,
            [],
            finishReplayWallsRef.current,
            {},
            true,
            finishReplayTrailRef.current,
            dt,
            false,
          );
        } else {
          scene.updateFrame(
            res.state,
            res.sensors,
            res.discovered,
            res.lastHitTimes,
            res.finishDiscovered,
            res.trail,
            dt,
            playing && !auto && res.bumpedThisStep,
          );
        }
      } else {
        scene.updateFrame(
          res.state,
          res.sensors,
          res.discovered,
          res.lastHitTimes,
          res.finishDiscovered,
          res.trail,
          dt,
          playing && !auto && res.bumpedThisStep,
        );
      }

      // Subtle red edge-vignette bump flash (zero React re-renders)
      if (playing && !auto && res.bumpedThisStep) {
        bumpFlashUntilRef.current = t + 240;
      }
      if (bumpFlashRef.current) {
        const remFlash = bumpFlashUntilRef.current - t;
        bumpFlashRef.current.style.opacity =
          remFlash > 0 ? (0.72 * Math.min(1, remFlash / 240)).toFixed(3) : '0';
      }

      // Zero-lag 60–120Hz Boost Bar DOM updates (zero React re-renders while driving/boosting)
      const energy = Math.max(0, Math.min(100, res.state.boostEnergy));
      const isBoostingNow = Boolean(res.state.boosting && playing && running && !auto);
      if (boostFillRef.current) {
        const pct = Math.round(energy);
        boostFillRef.current.style.width = `${pct}%`;
        boostFillRef.current.style.background =
          energy <= 15
            ? 'linear-gradient(90deg, #ef4444, #f43f5e)'
            : isBoostingNow
              ? 'linear-gradient(90deg, #fb923c, #fde047)'
              : 'linear-gradient(90deg, #f59e0b, #10b981)';
        boostFillRef.current.style.boxShadow = isBoostingNow
          ? '0 0 12px rgba(251,146,60,0.85)'
          : 'none';
      }
      if (boostTextRef.current) {
        boostTextRef.current.textContent = energy <= 0.5 ? 'EMPTY' : `${Math.round(energy)}%`;
      }

      const near = computeMinSensorCm(res.sensors);
      if (playing && L.opts.soundFx) {
        sfx.current?.setBoost(isBoostingNow, energy);
        if (res.bumpedThisStep) sfx.current?.bump();
        if (running && !auto && near !== null && near <= 50) {
          const proxT = Math.max(0, Math.min(1, (50 - near) / (50 - 12)));
          const cadenceMs = 1100 + (180 - 1100) * proxT;
          if (t - pingAt >= cadenceMs) {
            pingAt = t;
            const freqHz = 850 + (1650 - 850) * proxT;
            const sensorWeight = (id: 'L' | 'FL' | 'FR' | 'R') => {
              const cm = res.sensors.find((s) => s.id === id)?.distanceCm ?? null;
              return cm !== null && cm <= 55 ? (55 - cm) / 55 : 0;
            };
            const leftW = sensorWeight('L') + sensorWeight('FL') * 0.65;
            const rightW = sensorWeight('R') + sensorWeight('FR') * 0.65;
            const sumW = leftW + rightW;
            const pan = sumW > 0.01 ? Math.max(-0.9, Math.min(0.9, (rightW - leftW) / sumW)) : 0;
            sfx.current?.ping(freqHz, pan);
          }
        }
      } else {
        sfx.current?.setBoost(false);
      }

      // Tournament Auto Time's Up enforcement (Easy 3:00 / Medium 4:30 / Hard 5:00)
      const mazeNowForTimer = mazeRef.current;
      const tournTimeLimitMs =
        playing && !auto && L.run?.kind === 'tournament'
          ? getMazeDifficultyTimeLimitMs(mazeNowForTimer?.difficulty ?? L.run.difficulty)
          : null;
      const timedOutNow =
        tournTimeLimitMs !== null &&
        !res.stats.finished &&
        !L.runOutcome &&
        res.stats.elapsedMs >= tournTimeLimitMs;

      if (timedOutNow && tournTimeLimitMs !== null) {
        const remDistM = mazeNowForTimer
          ? computeShortestPathToFinish(mazeNowForTimer, res.state.x, res.state.z).distanceM
          : null;
        lastTournProgressAtRef.current = t;
        if (L.run?.tournamentId) {
          const finishPayload = {
            tournamentId: L.run.tournamentId,
            playerId,
            name: sanitizePlayerName(L.name, 'Player 1'),
            mappedPct: mappedPct(res.stats),
            wallBumps: res.stats.wallBumps,
            elapsedMs: tournTimeLimitMs,
            finished: true,
            timedOut: true,
            clearTimeMs: null,
            distanceToFinishM: remDistM !== null ? Number(remDistM.toFixed(3)) : null,
            posX: Number(res.state.x.toFixed(3)),
            posZ: Number(res.state.z.toFixed(3)),
            yaw: Number(res.state.yaw.toFixed(3)),
            trail: res.trail.slice(-160).map((pt): [number, number] => [
              Number(pt.x.toFixed(2)),
              Number(pt.z.toFixed(2)),
            ]),
            wallIds: res.discoveredWallIds.slice(-160),
          };
          pendingTournFinishRef.current = finishPayload;
          tournTransportRef.current?.send({
            kind: 'mz_tourn_progress',
            ...finishPayload,
          });
          setTournSnapshot((prev) => {
            if (!prev) return prev;
            const nowTs = Date.now();
            const updated: MazeTournamentSnapshot = {
              ...prev,
              players: prev.players.map((pl) =>
                pl.playerId === playerId
                  ? {
                      ...pl,
                      name: pl.name || finishPayload.name,
                      runStatus: 'FINISHED',
                      timedOut: true,
                      clearTimeMs: null,
                      elapsedMs: finishPayload.elapsedMs,
                      distanceToFinishM: finishPayload.distanceToFinishM,
                      wallBumps: finishPayload.wallBumps,
                      mappedPct: finishPayload.mappedPct,
                      lastSeenAt: nowTs,
                    }
                  : pl,
              ),
              updatedAt: nowTs,
            };
            saveMazeTournamentSnapshot(updated);
            return updated;
          });
        }
        hudForceRef.current = true;
        sfx.current?.setBoost(false);
        finishRunWithOutcome(
          'ended',
          "TIME'S UP!",
          remDistM !== null
            ? `${remDistM.toFixed(2)} m left to finish · Ranked by shortest remaining path.`
            : 'Time limit reached. Inspect your explored path below.',
          { ...res.stats, elapsedMs: tournTimeLimitMs },
          { timedOut: true, remainingDistanceM: remDistM },
        );
      }

      // Throttle-stream live tournament progress every ~500 ms (and immediately on finish)
      if (
        playing &&
        !auto &&
        !timedOutNow &&
        !L.runOutcome &&
        L.run?.kind === 'tournament' &&
        L.run.tournamentId &&
        (res.stats.finished || (tournTransportRef.current && t - lastTournProgressAtRef.current >= 500))
      ) {
        lastTournProgressAtRef.current = t;
        const mazeNow = mazeRef.current;
        const remDistM = res.stats.finished
          ? 0
          : mazeNow
            ? computeShortestPathToFinish(mazeNow, res.state.x, res.state.z).distanceM
            : null;
        const progressPayload = {
          tournamentId: L.run.tournamentId,
          playerId,
          name: sanitizePlayerName(L.name, 'Player 1'),
          mappedPct: mappedPct(res.stats),
          wallBumps: res.stats.wallBumps,
          elapsedMs: Math.round(res.stats.elapsedMs),
          finished: res.stats.finished,
          timedOut: false,
          clearTimeMs: res.stats.finished ? Math.round(res.stats.elapsedMs) : null,
          distanceToFinishM: remDistM !== null ? Number(remDistM.toFixed(3)) : null,
          posX: Number(res.state.x.toFixed(3)),
          posZ: Number(res.state.z.toFixed(3)),
          yaw: Number(res.state.yaw.toFixed(3)),
          trail: res.trail.slice(-160).map((pt): [number, number] => [
            Number(pt.x.toFixed(2)),
            Number(pt.z.toFixed(2)),
          ]),
          wallIds: res.discoveredWallIds.slice(-160),
        };
        if (res.stats.finished) {
          pendingTournFinishRef.current = progressPayload;
          setTournSnapshot((prev) => {
            if (!prev) return prev;
            const nowTs = Date.now();
            const updated: MazeTournamentSnapshot = {
              ...prev,
              players: prev.players.map((pl) =>
                pl.playerId === playerId
                  ? {
                      ...pl,
                      name: pl.name || progressPayload.name,
                      runStatus: 'FINISHED',
                      timedOut: false,
                      clearTimeMs: progressPayload.clearTimeMs,
                      elapsedMs: progressPayload.elapsedMs,
                      distanceToFinishM: 0,
                      wallBumps: progressPayload.wallBumps,
                      mappedPct: progressPayload.mappedPct,
                      lastSeenAt: nowTs,
                    }
                  : pl,
              ),
              updatedAt: nowTs,
            };
            saveMazeTournamentSnapshot(updated);
            return updated;
          });
        }
        tournTransportRef.current?.send({
          kind: 'mz_tourn_progress',
          ...progressPayload,
        });
      }

      if (playing && !auto && res.stats.finished && !L.runOutcome) {
        hudForceRef.current = true;
        sfx.current?.setBoost(false);
        if (L.opts.soundFx) sfx.current?.win();

        const frozen = replayBufferRef.current.freezeForPlayback(5000);
        frozenReplayRef.current = frozen;
        finishReplayTrailRef.current = res.trail.slice();
        finishReplayWallsRef.current = new Set(res.discovered);

        finishRunWithOutcome(
          'win',
          L.run?.kind === 'pvp' ? 'You Won!' : 'Finish Reached!',
          undefined,
          res.stats,
        );

        const maze = mazeRef.current;
        setPendingFinishModal(true);
        broadcastRef.current.startEndSequence({
          outcome: L.run?.kind === 'pvp' ? 'win' : 'finish',
          outcomeSubtitle: `CLEAR TIME ${fmtTime(res.stats.elapsedMs)} · ${mappedPct(res.stats)}% MAPPED`,
          focusX: maze?.finish.x ?? res.state.x,
          focusZ: maze?.finish.z ?? res.state.z,
          voiceLine: L.run?.kind === 'pvp' ? 'Finish. You win.' : 'Finish. Maze cleared.',
          hasHighlight: frozen.length >= 2,
          bannerDurationMs: 2500,
          highlightDurationMs: 5000,
          onComplete: () => {
            setPendingFinishModal(false);
          },
        });

        if (maze) {
          const heat: Heat = {
            name: sanitizePlayerName(L.name, 'Player 1'),
            difficulty: maze.difficulty,
            seed: maze.seed,
            timeMs: res.stats.elapsedMs,
            bumps: res.stats.wallBumps,
            mapped: mappedPct(res.stats),
            at: Date.now(),
          };
          setHeats((h) => {
            const next = [heat, ...h].slice(0, 30);
            saveJson(HEATS_KEY, next);
            return next;
          });
        }
      }

      // Broadcast compact maze_state over relay when streaming a room
      if (playing && !auto && L.run?.roomCode && relayRef.current && t - relayAt > 110) {
        const maze = mazeRef.current;
        if (maze) {
          const wallCountChanged = res.discovered.size !== lastWallCountSent;
          const needFull = wallCountChanged || t - lastFullSyncAt > 2500 || res.stats.finished;
          if (needFull) {
            lastWallCountSent = res.discovered.size;
            lastFullSyncAt = t;
          }
          relayAt = t;
          relayRef.current.sendState({
            kind: 'maze_state',
            role: L.run.pvpRole === 'guest' ? 'guest' : 'host',
            name: sanitizePlayerName(L.name, 'Player 1'),
            room: L.run.roomCode,
            seed: maze.seed,
            difficulty: maze.difficulty,
            algorithm: maze.algorithm,
            finishPlacement: maze.finishPlacement,
            visionMode: activeStepVision,
            x: Number(res.state.x.toFixed(3)),
            z: Number(res.state.z.toFixed(3)),
            yaw: Number(res.state.yaw.toFixed(3)),
            minCm: near !== null ? Number(near.toFixed(1)) : null,
            mappedPct: mappedPct(res.stats),
            wallsDiscovered: res.stats.wallsDiscovered,
            totalWalls: res.stats.totalWalls,
            wallBumps: res.stats.wallBumps,
            elapsedMs: Math.round(res.stats.elapsedMs),
            finished: res.stats.finished,
            finishDiscovered: res.finishDiscovered,
            wallIds: needFull ? res.discoveredWallIds : undefined,
            trail: needFull ? res.trail.slice(-160) : undefined,
          });
        }
      }

      // Quantized boolean transition for Boost button active glow (immediate on edge)
      if (playing && isBoostingNow !== lastUiBoostingRef.current) {
        lastUiBoostingRef.current = isBoostingNow;
        setBoostingUi(isBoostingNow);
      }

      // Throttled ~10Hz React HUD updates (+ immediate on finish / reset / first frame)
      if (playing && (hudForceRef.current || res.stats.finished || t - hudAt >= 100)) {
        hudAt = t;
        hudForceRef.current = false;
        const maze = mazeRef.current;
        if (maze) {
          const roundedEnergy = Math.round(energy);
          if (Math.abs(roundedEnergy - lastUiBoostEnergyRef.current) >= 1) {
            lastUiBoostEnergyRef.current = roundedEnergy;
            setBoostEnergyUi(roundedEnergy);
          }
          setStats(res.stats);
          setSensors(res.sensors);
          setHud({
            maze,
            state: { ...res.state },
            discoveredWallIds: res.discoveredWallIds,
            trail: res.trail,
            finishDiscovered: res.finishDiscovered,
            wallBumps: res.stats.wallBumps,
            mappedPct: mappedPct(res.stats),
          });
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      sfx.current?.close();
      scene.dispose();
      sceneRef.current = null;
      hostRef.current?.destroy();
      hostRef.current = null;
      queueRef.current?.cancel();
      relayRef.current?.close();
      relayRef.current = null;
    };
  }, [loadPreview, finishRunWithOutcome]);

  /* ── auto-launch from Management Hub URL params ── */
  useEffect(() => {
    if (autoLaunchedRef.current) return;
    if (urlInit.menuView === 'spectator' && (urlInit.room || urlInit.autostart)) {
      autoLaunchedRef.current = true;
      startRun({
        kind: 'spectator',
        seed: urlInit.seed ?? undefined,
        difficulty: urlInit.difficulty ?? difficulty,
        algorithm: urlInit.algorithm ?? undefined,
        finishPlacement: urlInit.finishPlacement ?? undefined,
        roomCode: urlInit.room ?? undefined,
        visionMode: urlInit.visionMode ?? undefined,
        reveal: urlInit.view === 'god',
      });
    } else if (urlInit.autostart && urlInit.menuView === 'practice') {
      autoLaunchedRef.current = true;
      startRun({
        kind: 'practice',
        seed: urlInit.seed ?? undefined,
        difficulty: urlInit.difficulty ?? difficulty,
        algorithm: urlInit.algorithm ?? undefined,
        finishPlacement: urlInit.finishPlacement ?? undefined,
        roomCode: urlInit.room ?? undefined,
        visionMode: urlInit.visionMode ?? undefined,
      });
    }
  }, [urlInit, difficulty, startRun]);

  /* ── refresh discovered active MazeBot tournaments (local + live Cloudflare/LAN relay) ── */
  useEffect(() => {
    if (screen !== 'menu' || (menuView !== 'tournament' && menuView !== 'spectator' && !tournModalOpen)) return;
    let cancelled = false;
    let remoteEntries: RelayMazeTournamentEntry[] = [];

    const mergeAndPublish = () => {
      if (cancelled) return;
      const localList = discoverMazeTournaments();
      const byCode = new Map<string, DiscoveredMazeTournament>();
      for (const item of localList) {
        byCode.set(item.shortCode.toUpperCase(), item);
      }
      // Merge live remote tournaments from Cloudflare/LAN relay (works across any browser/device/phone)
      for (const r of remoteEntries) {
        const code = r.shortCode.toUpperCase();
        byCode.set(code, {
          tournamentId: r.tournamentId,
          shortCode: code,
          eventName: r.eventName,
          seed: r.seed,
          difficulty: r.difficulty,
          visionMode: normalizeVisionMode(r.visionMode),
          targetPlayers: r.targetPlayers,
          phase: r.phase,
          readyCount: r.readyCount,
          totalCount: r.totalCount,
        });
      }
      const merged = Array.from(byCode.values());
      setDiscoveredTournaments(merged);

      const validIds = new Set(merged.map((d) => sanitizeMazeTournamentId(d.tournamentId)));
      const validCodes = new Set(merged.map((d) => d.shortCode.toUpperCase()));
      const snaps = listMazeTournamentSnapshots();
      setLiveSnapshots((prev) => {
        const next: Record<string, MazeTournamentSnapshot> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (validIds.has(k) || validCodes.has(getMazeTournamentShortCode(v))) {
            next[k] = v;
          }
        }
        for (const snap of snaps) {
          const id = sanitizeMazeTournamentId(snap.tournamentId);
          if (!validIds.has(id) && !validCodes.has(getMazeTournamentShortCode(snap))) continue;
          if (!next[id] || (snap.updatedAt ?? 0) >= (next[id].updatedAt ?? 0)) {
            next[id] = snap;
          }
        }
        return next;
      });
    };

    const pollRelay = async () => {
      const list = await fetchMazeTournamentsFromRelay();
      if (cancelled) return;
      remoteEntries = list;
      mergeAndPublish();
    };

    mergeAndPublish();
    void pollRelay();

    const onStorage = (e: StorageEvent) => {
      if (e.key === TOURNAMENTS_LIST_STORAGE_KEY || e.key === 'erovoutika_maze_tournaments_v1') {
        mergeAndPublish();
      }
    };
    window.addEventListener('storage', onStorage);

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(MAZE_TOURNAMENT_CHANNEL);
        bc.onmessage = (ev) => {
          const data: unknown = ev.data;
          if (!isMazeTournamentMessage(data)) return;
          if (data.kind === 'mz_tourn_deleted') {
            const delId = sanitizeMazeTournamentId(data.tournamentId);
            const delCode = getMazeTournamentShortCode(delId);
            remoteEntries = remoteEntries.filter((r) => r.shortCode.toUpperCase() !== delCode);
            setLiveSnapshots((prev) => {
              if (!(delId in prev)) return prev;
              const next = { ...prev };
              delete next[delId];
              return next;
            });
            setActiveTournId((cur) =>
              sanitizeMazeTournamentId(cur) === delId || getMazeTournamentShortCode(cur) === delCode ? '' : cur,
            );
            mergeAndPublish();
            return;
          }
          if (data.kind !== 'mz_tourn_snapshot') return;
          const snap = data.snapshot;
          const id = sanitizeMazeTournamentId(snap.tournamentId);
          saveMazeTournamentSnapshot(snap);
          setLiveSnapshots((prev) => ({
            ...prev,
            [id]: { ...snap, visionMode: normalizeVisionMode(snap.visionMode) },
          }));
          mergeAndPublish();
        };
        bc.postMessage({ kind: 'mz_tourn_discover' });
      }
    } catch {
      bc = null;
    }

    const iv = window.setInterval(() => {
      void pollRelay();
      try {
        bc?.postMessage({ kind: 'mz_tourn_discover' });
      } catch {
        /* ignore closed channel */
      }
    }, 3000);
    return () => {
      cancelled = true;
      window.removeEventListener('storage', onStorage);
      window.clearInterval(iv);
      try {
        bc?.close();
      } catch {
        /* ignore */
      }
    };
  }, [screen, menuView, tournModalOpen]);

  /* ── keep selectedModalTournId aligned with discovered tournaments ── */
  useEffect(() => {
    if (!tournModalOpen) return;
    if (discoveredTournaments.length === 0) {
      if (selectedModalTournId) setSelectedModalTournId('');
      return;
    }
    if (!discoveredTournaments.some((d) => d.tournamentId === selectedModalTournId)) {
      const preferred =
        discoveredTournaments.find((d) => d.phase === 'LOBBY' || d.phase === 'READY_GATE') ??
        discoveredTournaments[0];
      setSelectedModalTournId(preferred.tournamentId);
    }
  }, [tournModalOpen, discoveredTournaments, selectedModalTournId]);

  /* ── save/update personal player tournament history on finish, timeout, or tournament end ── */
  const persistPersonalMazeHistory = useCallback(
    (
      snap: MazeTournamentSnapshot,
      overrideMe?: {
        cleared: boolean;
        timedOut: boolean;
        elapsedMs: number;
        distanceToFinishM?: number | null;
        wallBumps: number;
        mappedPct: number;
      },
    ) => {
      const tid = sanitizeMazeTournamentId(snap.tournamentId);
      const shortCode = getMazeTournamentShortCode(snap);
      const myName = sanitizePlayerName(live.current.name, 'Player 1');
      const now = Date.now();

      const mergedPlayers: MazeTournamentPlayerRow[] = snap.players.map((pl) => {
        if (pl.playerId !== playerId || !overrideMe) return pl;
        return {
          ...pl,
          name: pl.name || myName,
          runStatus: 'FINISHED',
          timedOut: overrideMe.timedOut,
          clearTimeMs: overrideMe.cleared ? Math.round(overrideMe.elapsedMs) : null,
          elapsedMs: Math.round(overrideMe.elapsedMs),
          distanceToFinishM: overrideMe.cleared ? 0 : (overrideMe.distanceToFinishM ?? pl.distanceToFinishM ?? null),
          wallBumps: overrideMe.wallBumps,
          mappedPct: overrideMe.mappedPct,
          lastSeenAt: now,
        };
      });

      if (overrideMe && !mergedPlayers.some((pl) => pl.playerId === playerId)) {
        mergedPlayers.push({
          playerId,
          name: myName,
          ready: true,
          connected: true,
          runStatus: 'FINISHED',
          timedOut: overrideMe.timedOut,
          clearTimeMs: overrideMe.cleared ? Math.round(overrideMe.elapsedMs) : null,
          elapsedMs: Math.round(overrideMe.elapsedMs),
          distanceToFinishM: overrideMe.cleared ? 0 : (overrideMe.distanceToFinishM ?? null),
          wallBumps: overrideMe.wallBumps,
          mappedPct: overrideMe.mappedPct,
          lastSeenAt: now,
        });
      }

      const sorted = sortMazeTournamentPlayers(mergedPlayers);
      const myIdx = sorted.findIndex((pl) => pl.playerId === playerId);
      if (myIdx < 0) return;
      const myRow = sorted[myIdx];

      const formatRowResult = (pl: MazeTournamentPlayerRow): string => {
        if (pl.runStatus === 'DQ') return 'Disqualified';
        if (pl.runStatus === 'FINISHED' && pl.clearTimeMs !== null && !pl.timedOut) {
          return `Cleared ${fmtTime(pl.clearTimeMs)}`;
        }
        if (pl.runStatus === 'FINISHED' && (pl.timedOut || pl.clearTimeMs === null)) {
          return typeof pl.distanceToFinishM === 'number' && Number.isFinite(pl.distanceToFinishM)
            ? `Time's Up · ${pl.distanceToFinishM.toFixed(2)} m left`
            : "Time's Up";
        }
        if (pl.runStatus === 'RACING') {
          return typeof pl.distanceToFinishM === 'number' && Number.isFinite(pl.distanceToFinishM)
            ? `Racing · ${pl.distanceToFinishM.toFixed(2)} m left`
            : `Racing · ${Math.round(pl.mappedPct)}%`;
        }
        return 'Standby';
      };

      const diffMeta = DIFFICULTIES.find((d) => d.id === snap.difficulty);
      const visionLabel = visionModeLabel(normalizeVisionMode(snap.visionMode));

      savePlayerTournamentHistory({
        id: `mazebot:${tid}`,
        game: 'mazebot',
        tournamentId: tid,
        shortCode,
        eventName: snap.eventName || `MazeBot ${shortCode}`,
        playedAt: snap.startedAt ?? now,
        playerName: myRow.name || myName,
        placement: myIdx + 1,
        totalParticipants: sorted.length,
        modeLabel: `${diffMeta?.label ?? snap.difficulty} · ${visionLabel}`,
        resultSummary: formatRowResult(myRow),
        details: {
          seed: snap.seed,
          difficulty: snap.difficulty,
          visionMode: normalizeVisionMode(snap.visionMode),
          wallBumps: myRow.wallBumps,
          mappedPct: Math.round(myRow.mappedPct),
          elapsedMs: Math.round(myRow.clearTimeMs ?? myRow.elapsedMs),
          timedOut: Boolean(myRow.timedOut),
          distanceToFinishM:
            typeof myRow.distanceToFinishM === 'number' && Number.isFinite(myRow.distanceToFinishM)
              ? Number(myRow.distanceToFinishM.toFixed(2))
              : null,
        },
        standings: sorted.map((pl, idx) => ({
          rank: idx + 1,
          name: pl.name,
          result: formatRowResult(pl),
          isMe: pl.playerId === playerId,
        })),
      });
    },
    [playerId],
  );

  useEffect(() => {
    if (!runOutcome || run?.kind !== 'tournament' || !tournSnapshot) return;
    const isCleared = runOutcome.status === 'win';
    const isTimedOut = Boolean(runOutcome.timedOut);
    if (!isCleared && !isTimedOut) return;
    persistPersonalMazeHistory(tournSnapshot, {
      cleared: isCleared,
      timedOut: isTimedOut,
      elapsedMs: runOutcome.stats.elapsedMs,
      distanceToFinishM: isCleared ? 0 : (runOutcome.remainingDistanceM ?? null),
      wallBumps: runOutcome.stats.wallBumps,
      mappedPct: mappedPct(runOutcome.stats),
    });
  }, [runOutcome, run?.kind, tournSnapshot, persistPersonalMazeHistory]);

  useEffect(() => {
    if (!tournSnapshot) return;
    const me = tournSnapshot.players.find((pl) => pl.playerId === playerId);
    if (!me) return;
    if (me.runStatus === 'FINISHED' || tournSnapshot.phase === 'FINISHED') {
      persistPersonalMazeHistory(tournSnapshot);
    }
  }, [tournSnapshot, playerId, persistPersonalMazeHistory]);

  /* ── live MazeBot spectator transport (streams Management cameras & room list across devices) ── */
  const activeSpecTournId =
    screen === 'menu' && menuView === 'spectator'
      ? specTournId
      : screen === 'play' && run?.kind === 'spectator' && run.tournamentId
        ? run.tournamentId
        : '';
  useEffect(() => {
    if (!activeSpecTournId) return;
    const tid = sanitizeMazeTournamentId(activeSpecTournId);
    const transport = connectMazeTournamentTransport(
      tid,
      'guest',
      (msg) => {
        if (msg.kind === 'mz_tourn_snapshot') {
          const snap: MazeTournamentSnapshot = {
            ...msg.snapshot,
            shortCode: getMazeTournamentShortCode(msg.snapshot),
            visionMode: normalizeVisionMode(msg.snapshot.visionMode),
          };
          saveMazeTournamentSnapshot(snap);
          const snapId = sanitizeMazeTournamentId(snap.tournamentId);
          setLiveSnapshots((prev) => ({
            ...prev,
            [tid]: snap,
            [snapId]: snap,
          }));
        }
      },
    );
    transport.send({ kind: 'mz_tourn_request_snapshot', tournamentId: tid });
    return () => {
      transport.close();
    };
  }, [activeSpecTournId]);

  /* ── persist active MazeBot tournament identity in localStorage so mid-tournament reloads rejoin cleanly ── */
  useEffect(() => {
    if (!activeTournId || tournSnapshot?.phase === 'FINISHED' || removedFromTourn) {
      savePersistedMazeTournIdentity(null);
      return;
    }
    savePersistedMazeTournIdentity({
      playerId,
      name: sanitizePlayerName(name, 'Player 1'),
      activeTournId: sanitizeMazeTournamentId(activeTournId),
      updatedAt: Date.now(),
    });
  }, [activeTournId, playerId, name, tournSnapshot?.phase, removedFromTourn]);

  /* ── auto-restore tournament lobby view ONCE on reload when persisted activeTournId exists ── */
  const didAutoRestoreTournRef = useRef(false);
  useEffect(() => {
    if (didAutoRestoreTournRef.current) return;
    didAutoRestoreTournRef.current = true;
    if (initialRestoredTournId && !urlInit.menuView && screen === 'menu' && menuView === 'roles') {
      setMenuView('tournament');
    }
  }, [initialRestoredTournId, urlInit.menuView, screen, menuView]);

  /* ── flush deferred finish result if Management reconnects after closing mid-run ── */
  useEffect(() => {
    if (tournStatus !== 'online' || !pendingTournFinishRef.current || !tournTransportRef.current) return;
    tournTransportRef.current.send({
      kind: 'mz_tourn_progress',
      ...pendingTournFinishRef.current,
    });
  }, [tournStatus]);

  /* ── live MazeBot tournament transport (persists across lobby -> countdown -> live play) ── */
  const keepTournConnected =
    Boolean(activeTournId) &&
    ((screen === 'menu' && menuView === 'tournament') || (screen === 'play' && run?.kind === 'tournament'));

  useEffect(() => {
    if (!keepTournConnected || !activeTournId) {
      tournTransportRef.current?.close();
      tournTransportRef.current = null;
      setTournStatus('idle');
      return;
    }

    const tid = sanitizeMazeTournamentId(activeTournId);
    const shortCode = getMazeTournamentShortCode(tid);
    const cached =
      loadMazeTournamentSnapshot(tid) ??
      listMazeTournamentSnapshots().find((s) => getMazeTournamentShortCode(s) === shortCode) ??
      null;
    setTournSnapshot(cached);

    const transport = connectMazeTournamentTransport(
      tid,
      'guest',
      (msg) => {
        if (msg.kind === 'mz_tourn_snapshot') {
          const snap: MazeTournamentSnapshot = {
            ...msg.snapshot,
            shortCode: getMazeTournamentShortCode(msg.snapshot),
            visionMode: normalizeVisionMode(msg.snapshot.visionMode),
          };
          saveMazeTournamentSnapshot(snap);
          setTournSnapshot(snap);
          const me = snap.players.find((pl) => pl.playerId === playerId);
          setTournJoined(Boolean(me));
          if (me) {
            hostSeenMeRef.current = { tid, at: Date.now() };
          } else if (hostSeenMeRef.current?.tid === tid) {
            hostSeenMeRef.current = null;
            setRemovedFromTourn({
              title: 'Removed from Tournament',
              message: 'You were removed from this tournament by Management.',
            });
            setMgmtNotice(null);
            try {
              hostRef.current?.notifyRoomDeleted?.('You were removed from this tournament by Management.');
            } catch {
              /* ignore */
            }
          }
          if (snap.notice) {
            applyTournamentNotice(snap.notice, { dedupe: true });
          }
        } else if (msg.kind === 'mz_tourn_notice') {
          applyTournamentNotice(
            {
              targetPlayerId: msg.targetPlayerId,
              title: msg.title,
              message: msg.message,
              tone: msg.tone,
            },
            { dedupe: true },
          );
        }
      },
      (st) => setTournStatus(st),
    );
    tournTransportRef.current = transport;
    transport.send({ kind: 'mz_tourn_request_snapshot', tournamentId: tid });

    return () => {
      transport.close();
      if (tournTransportRef.current === transport) {
        tournTransportRef.current = null;
      }
    };
  }, [keepTournConnected, activeTournId, playerId, applyTournamentNotice]);

  /* ── auto-launch when Management moves tournament into READY_GATE / COUNTDOWN / LIVE ── */
  useEffect(() => {
    if (!tournSnapshot) return;
    if (
      tournSnapshot.phase !== 'READY_GATE' &&
      tournSnapshot.phase !== 'COUNTDOWN' &&
      tournSnapshot.phase !== 'LIVE'
    ) {
      return;
    }
    if (screen !== 'menu' || menuView !== 'tournament') return;
    const me = tournSnapshot.players.find((pl) => pl.playerId === playerId);
    if (!me || me.runStatus === 'DQ' || me.runStatus === 'FINISHED') return;

    const launchKey = `${tournSnapshot.tournamentId}:${tournSnapshot.startedAt ?? tournSnapshot.seed}`;
    if (lastLaunchedTournRunRef.current === launchKey) return;
    lastLaunchedTournRunRef.current = launchKey;

    if (tournSnapshot.controlPolicy === 'joystick' || tournSnapshot.controlPolicy === 'erovoutika') {
      setTouchMode(tournSnapshot.controlPolicy);
    }
    setOpts((o) => ({
      ...o,
      bodyColor:
        me.bodyColor && /^#[0-9a-fA-F]{6}$/.test(me.bodyColor) ? me.bodyColor : o.bodyColor,
      sensorRangeCm: Math.min(
        SENSOR_RANGE_MAX_CM,
        Math.max(SENSOR_RANGE_MIN_CM, Math.round((tournSnapshot.sensorRangeCm || DEFAULT_SENSOR_RANGE_CM) / 5) * 5),
      ),
    }));
    lastTournProgressAtRef.current = 0;
    const initialReadyStage: ReadyStage =
      tournSnapshot.phase === 'READY_GATE'
        ? 'standby'
        : tournSnapshot.phase === 'COUNTDOWN'
          ? 'countdown'
          : 'live';
    startRun({
      kind: 'tournament',
      tournamentId: tournSnapshot.tournamentId,
      seed: tournSnapshot.seed,
      difficulty: tournSnapshot.difficulty,
      algorithm: tournSnapshot.algorithm,
      finishPlacement: tournSnapshot.finishPlacement,
      sensorRangeCm: tournSnapshot.sensorRangeCm,
      visionMode: normalizeVisionMode(tournSnapshot.visionMode),
      roomCode: getMazeSlotRoomCode(tournSnapshot.tournamentId, playerId),
      initialReadyStage,
    });
  }, [tournSnapshot, screen, menuView, playerId, startRun]);

  /* ── keep in-game tournament READY_GATE / COUNTDOWN / LIVE strictly synchronized ── */
  useEffect(() => {
    if (screen !== 'play' || run?.kind !== 'tournament' || !tournSnapshot) return;
    const tournKey = `${tournSnapshot.tournamentId}:${tournSnapshot.seed}`;
    if (tournSnapshot.phase === 'READY_GATE') {
      prevTournCountdownRef.current = null;
      tournIntroStartedKeyRef.current = '';
      broadcastRef.current.resetSequence();
      if (live.current.readyStage !== 'standby') {
        setReadyStage('standby');
        live.current.readyStage = 'standby';
      }
      setReadyCountdown(null);
      syncHostPhase('READY');
    } else if (tournSnapshot.phase === 'COUNTDOWN') {
      if (live.current.readyStage !== 'countdown') {
        setReadyStage('countdown');
        live.current.readyStage = 'countdown';
      }
      if (tournIntroStartedKeyRef.current !== tournKey) {
        tournIntroStartedKeyRef.current = tournKey;
        unlockRobotAnnouncer();
        const baseStakes = deriveStakesBanner({
          gameType: 'mazebot',
          isTournament: true,
          roundTitle: tournSnapshot.eventName || 'SPEEDRUN QUALIFIER',
          matchStakes: 'FASTEST TIME WINS',
        });
        broadcastRef.current.startIntro({
          gameType: 'mazebot',
          stakes: {
            ...baseStakes,
            headline: 'SPEEDRUN QUALIFIER',
            subline: tournSnapshot.eventName
              ? `${tournSnapshot.eventName.toUpperCase()} · FASTEST TIME WINS`
              : 'FASTEST TIME WINS',
          },
        });
      }
      const nextCd = tournSnapshot.countdown;
      setReadyCountdown(nextCd);
      if (nextCd !== null && nextCd !== prevTournCountdownRef.current) {
        prevTournCountdownRef.current = nextCd;
        if (live.current.opts.soundFx && !broadcastRef.current.isIntroActive) {
          sfx.current?.countdown(nextCd === 0);
        }
      }
      syncHostPhase('READY');
    } else if (tournSnapshot.phase === 'LIVE') {
      prevTournCountdownRef.current = null;
      if (live.current.readyStage !== 'live') {
        setReadyStage('live');
        live.current.readyStage = 'live';
      }
      setReadyCountdown(null);
      syncHostPhase('PLAYING');
    }
  }, [screen, run?.kind, tournSnapshot, syncHostPhase]);

  /* ── PVP: opponent crossed the finish first → local run becomes a defeat with full trail review ── */
  useEffect(() => {
    if (screen !== 'play' || run?.kind !== 'pvp' || runOutcome || readyStage !== 'live') return;
    if (!opponentLive?.finished) return;
    const sim = simRef.current;
    if (!sim || sim.finished) return;
    finishRunWithOutcome(
      'lose',
      'Opponent Finished First',
      `${opponentLive.name} cleared the maze in ${fmtTime(opponentLive.elapsedMs)}. Inspect your full path below.`,
      sim.stats(),
    );
  }, [screen, run?.kind, runOutcome, readyStage, opponentLive, finishRunWithOutcome]);

  /* ── Tournament: Management marked this player DQ mid-run ── */
  useEffect(() => {
    if (screen !== 'play' || run?.kind !== 'tournament' || runOutcome || !tournSnapshot) return;
    const me = tournSnapshot.players.find((pl) => pl.playerId === playerId);
    if (me?.runStatus !== 'DQ') return;
    const sim = simRef.current;
    if (!sim) return;
    finishRunWithOutcome(
      'lose',
      'Disqualified',
      'Marked DQ by Management. Inspect your explored path below.',
      sim.stats(),
    );
  }, [screen, run?.kind, runOutcome, tournSnapshot, playerId, finishRunWithOutcome]);

  /* ── keyboard ── */
  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e) && e.key !== 'Escape') return;
      const k = e.key.toLowerCase();
      const L = live.current;
      if (k === 'escape') {
        if (L.showMap) return;
        if (specResultsKeyRef.current) setSpecResultsDismissedId(specResultsKeyRef.current);
        else if (modalsRef.current.confirmAction) setConfirmAction(null);
        else if (modalsRef.current.showControlsModal) setShowControlsModal(false);
        else if (modalsRef.current.showGameMenuModal) setShowGameMenuModal(false);
        else if (modalsRef.current.showHistory) setShowHistory(false);
        else if (modalsRef.current.tournModalOpen) setTournModalOpen(false);
        else if (L.showOptions) setShowOptions(false);
        else if (L.showQr) setShowQr(false);
        else if (L.screen === 'play' && !L.runOutcome && L.run?.kind !== 'spectator') {
          if (L.run?.kind === 'practice' || L.run?.kind === 'tournament') setPaused((p) => !p);
          else setShowGameMenuModal((v) => !v);
        }
        return;
      }
      if (L.screen !== 'play') return;
      if (L.run?.kind === 'spectator') {
        // Read-only spectator: only allow map (M) and camera cycle (C); block pause/reset/drive/speed keys
        if (k === 'm') setShowMap((v) => !v);
        else if (k === 'c') setOpts((o) => ({ ...o, cameraMode: nextCamera(o.cameraMode) }));
        return;
      }
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k) || e.code === 'Space') {
        e.preventDefault();
      }
      if (
        L.readyStage === 'standby' &&
        !L.showQr &&
        !L.showOptions &&
        !L.showMap &&
        (e.code === 'Space' || k === ' ' || k === 'enter')
      ) {
        if (L.run?.kind === 'practice') {
          e.preventDefault();
          triggerPracticeReady();
          return;
        }
        if (L.run?.kind === 'tournament' && L.tournSnapshot?.phase === 'READY_GATE') {
          e.preventDefault();
          toggleTournamentReadyRef.current();
          return;
        }
      }
      const kb = loadPcKeybinds();
      if (e.code === kb.boost || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Space') {
        if (L.readyStage === 'live') boostCodes.current.add(e.code);
        return;
      }
      if (k === 'm') setShowMap((v) => !v);
      else if (e.code === kb.camera) setOpts((o) => ({ ...o, cameraMode: nextCamera(o.cameraMode) }));
      else if (e.code === kb.pause) {
        if (!L.runOutcome && (L.run?.kind === 'practice' || L.run?.kind === 'tournament')) setPaused((p) => !p);
      } else if (k === 'r') {
        if (L.run?.kind === 'practice') setConfirmAction('restart');
      } else {
        keys.current.add(k);
        keys.current.add(e.code);
      }
    };
    const up = (e: KeyboardEvent) => {
      keys.current.delete(e.key.toLowerCase());
      keys.current.delete(e.code);
      boostCodes.current.delete(e.code);
    };
    const blur = () => {
      keys.current.clear();
      boostCodes.current.clear();
      touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, boost: false, active: false };
      eroDriveRef.current = { throttle: 0, turn: 0, throttleActive: false, turnActive: false };
      boostRef.current = false;
      sfx.current?.setBoost(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [triggerPracticeReady]);

  /* ── clear stuck touch input on pause / runOutcome / ready gate / mode switch ── */
  useEffect(() => {
    if (paused || mgmtPaused || runOutcome || screen !== 'play' || readyStage !== 'live') {
      touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, boost: false, active: false };
      eroDriveRef.current = { throttle: 0, turn: 0, throttleActive: false, turnActive: false };
      boostRef.current = false;
      boostCodes.current.clear();
      lastUiBoostingRef.current = false;
      setBoostingUi(false);
      sfx.current?.setBoost(false);
    }
  }, [paused, mgmtPaused, runOutcome, screen, readyStage, touchMode]);

  /* ── tournament lobby actions ── */
  const connectToTournament = useCallback(
    (rawCode: string): boolean => {
      const resolved = resolveMazeTournamentInput(rawCode);
      if (!resolved) {
        setTournCodeError('Enter a valid 4-character tournament code (e.g. M4K9).');
        return false;
      }
      setTournCodeError('');
      const cleaned = resolved.id;
      if (tournJoined && activeTournId && activeTournId !== cleaned && tournSnapshot?.phase === 'LOBBY') {
        tournTransportRef.current?.send({
          kind: 'mz_tourn_leave',
          tournamentId: activeTournId,
          playerId,
        });
      }
      lastLaunchedTournRunRef.current = null;
      hostSeenMeRef.current = null;
      pendingTournFinishRef.current = null;
      setRemovedFromTourn(null);
      setMgmtNotice(null);
      setUsingThisPhone(false);
      setTournJoined(false);
      setTournSnapshot(resolved.snapshot);
      setTournCodeInput(getMazeTournamentShortCode(resolved.snapshot ?? cleaned));
      setActiveTournId(cleaned);
      setTournModalOpen(false);
      setMenuView('tournament');
      return true;
    },
    [tournJoined, activeTournId, tournSnapshot?.phase, playerId],
  );

  const changeTournament = useCallback(() => {
    hostSeenMeRef.current = null;
    if (tournJoined && activeTournId && tournSnapshot?.phase === 'LOBBY') {
      const tid = sanitizeMazeTournamentId(activeTournId);
      setTournSnapshot((prev) => {
        if (!prev) return prev;
        const nextSnap = {
          ...prev,
          players: prev.players.filter((pl) => pl.playerId !== playerId),
          updatedAt: Date.now(),
        };
        saveMazeTournamentSnapshot(nextSnap);
        return nextSnap;
      });
      tournTransportRef.current?.send({
        kind: 'mz_tourn_leave',
        tournamentId: tid,
        playerId,
      });
    }
    lastLaunchedTournRunRef.current = null;
    pendingTournFinishRef.current = null;
    savePersistedMazeTournIdentity(null);
    setTournJoined(false);
    setTournCodeError('');
    setTournSnapshot(null);
    setTournCodeInput('');
    setActiveTournId('');
    setMenuView('roles');
    setTournModalTab('active');
    setPlayerMazeHistory(loadPlayerTournamentHistory('mazebot'));
    setTournModalOpen(true);
  }, [tournJoined, activeTournId, tournSnapshot?.phase, playerId]);

  const updateTournamentSetup = useCallback(
    (patch: {
      name?: string;
      bodyColor?: string;
      controllerConnected?: boolean;
      controllerKind?: 'phone' | 'keyboard' | 'ai' | null;
    }) => {
      const tid = sanitizeMazeTournamentId(live.current.activeTournId);
      if (!tid || tid === 'DEFAULT') return;
      const transport = tournTransportRef.current;
      const cleanName = sanitizePlayerName(patch.name ?? live.current.name, 'Player 1');
      const existingSnap = live.current.tournSnapshot;
      const existingMe = existingSnap?.players.find((pl) => pl.playerId === playerId) ?? null;
      const nextColor =
        patch.bodyColor && /^#[0-9a-fA-F]{6}$/.test(patch.bodyColor)
          ? patch.bodyColor
          : existingMe?.bodyColor ?? live.current.opts.bodyColor ?? DEFAULT_CHASSIS_BLACK;
      const nextConnected =
        patch.controllerConnected !== undefined
          ? patch.controllerConnected
          : Boolean(existingMe?.controllerConnected);
      const nextKind: 'phone' | 'keyboard' | 'ai' | null =
        patch.controllerKind !== undefined
          ? patch.controllerKind
          : nextConnected
            ? (existingMe?.controllerKind ?? null)
            : null;
      const now = Date.now();

      setTournSnapshot((prev) => {
        const base: MazeTournamentSnapshot = prev ?? {
          tournamentId: tid,
          eventName:
            discoveredTournaments.find((d) => sanitizeMazeTournamentId(d.tournamentId) === tid)
              ?.eventName ?? `Tournament ${tid}`,
          seed:
            discoveredTournaments.find((d) => sanitizeMazeTournamentId(d.tournamentId) === tid)
              ?.seed ?? 'MZ-LOBBY',
          difficulty:
            discoveredTournaments.find((d) => sanitizeMazeTournamentId(d.tournamentId) === tid)
              ?.difficulty ?? live.current.difficulty,
          algorithm: 'dfs-corridor',
          finishPlacement: 'corner-end',
          sensorRangeCm: live.current.opts.sensorRangeCm,
          controlPolicy: 'any',
          targetPlayers:
            discoveredTournaments.find((d) => sanitizeMazeTournamentId(d.tournamentId) === tid)
              ?.targetPlayers ?? 10,
          phase: 'LOBBY',
          countdown: null,
          startedAt: null,
          players: [],
          updatedAt: now,
        };
        const idx = base.players.findIndex((pl) => pl.playerId === playerId);
        let nextPlayers: MazeTournamentPlayerRow[];
        if (idx >= 0) {
          nextPlayers = [...base.players];
          nextPlayers[idx] = {
            ...nextPlayers[idx],
            name: cleanName,
            bodyColor: nextColor,
            controllerConnected: nextConnected,
            controllerKind: nextKind,
            connected: true,
            lastSeenAt: now,
          };
        } else {
          nextPlayers = [
            ...base.players,
            {
              playerId,
              name: cleanName,
              ready: false,
              connected: true,
              bodyColor: nextColor,
              controllerConnected: nextConnected,
              controllerKind: nextKind,
              runStatus: 'STANDBY' as const,
              mappedPct: 0,
              wallBumps: 0,
              elapsedMs: 0,
              clearTimeMs: null,
              lastSeenAt: now,
            },
          ];
        }
        const nextSnap = { ...base, players: nextPlayers, updatedAt: now };
        saveMazeTournamentSnapshot(nextSnap);
        return nextSnap;
      });

      if (!existingMe && transport) {
        transport.send({
          kind: 'mz_tourn_join',
          tournamentId: tid,
          playerId,
          name: cleanName,
        });
        setTournJoined(true);
      }
      transport?.send({
        kind: 'mz_tourn_setup',
        tournamentId: tid,
        playerId,
        name: cleanName,
        bodyColor: nextColor,
        controllerConnected: nextConnected,
        controllerKind: nextKind,
      });
    },
    [playerId, discoveredTournaments],
  );

  const toggleTournamentReadyRef = useRef<() => void>(() => undefined);
  const toggleTournamentReady = useCallback(() => {
    const tid = sanitizeMazeTournamentId(activeTournId);
    const transport = tournTransportRef.current;
    if (!tid || tid === 'DEFAULT' || !transport) return;
    const cleanName = sanitizePlayerName(name, 'Player 1');
    const me = tournSnapshot?.players.find((pl) => pl.playerId === playerId);
    const nextReady = !me?.ready;
    const now = Date.now();

    // Optimistically update local snapshot & persist immediately so single-tab or offline/local mode responds instantaneously
    setTournSnapshot((prev) => {
      const base: MazeTournamentSnapshot = prev ?? {
        tournamentId: tid,
        eventName:
          discoveredTournaments.find((d) => sanitizeMazeTournamentId(d.tournamentId) === tid)
            ?.eventName ?? `Tournament ${tid}`,
        seed:
          discoveredTournaments.find((d) => sanitizeMazeTournamentId(d.tournamentId) === tid)
            ?.seed ?? 'MZ-LOBBY',
        difficulty:
          discoveredTournaments.find((d) => sanitizeMazeTournamentId(d.tournamentId) === tid)
            ?.difficulty ?? difficulty,
        algorithm: 'dfs-corridor',
        finishPlacement: 'corner-end',
        sensorRangeCm: opts.sensorRangeCm,
        controlPolicy: 'any',
        targetPlayers:
          discoveredTournaments.find((d) => sanitizeMazeTournamentId(d.tournamentId) === tid)
            ?.targetPlayers ?? 10,
        phase: 'LOBBY',
        countdown: null,
        startedAt: null,
        players: [],
        updatedAt: now,
      };
      const idx = base.players.findIndex((pl) => pl.playerId === playerId);
      let nextPlayers;
      if (idx >= 0) {
        nextPlayers = [...base.players];
        nextPlayers[idx] = {
          ...nextPlayers[idx],
          name: cleanName,
          ready: nextPlayers[idx].runStatus === 'DQ' ? false : nextReady,
          connected: true,
          lastSeenAt: now,
        };
      } else {
        nextPlayers = [
          ...base.players,
          {
            playerId,
            name: cleanName,
            ready: nextReady,
            connected: true,
            bodyColor: opts.bodyColor ?? DEFAULT_CHASSIS_BLACK,
            runStatus: 'STANDBY' as const,
            mappedPct: 0,
            wallBumps: 0,
            elapsedMs: 0,
            clearTimeMs: null,
            lastSeenAt: now,
          },
        ];
      }
      const nextSnap = { ...base, players: nextPlayers, updatedAt: now };
      saveMazeTournamentSnapshot(nextSnap);
      return nextSnap;
    });

    if (!me) {
      transport.send({
        kind: 'mz_tourn_join',
        tournamentId: tid,
        playerId,
        name: cleanName,
      });
      setTournJoined(true);
    }
    transport.send({
      kind: 'mz_tourn_ready',
      tournamentId: tid,
      playerId,
      name: cleanName,
      ready: nextReady,
    });
  }, [activeTournId, name, tournSnapshot, playerId, discoveredTournaments, difficulty, opts.sensorRangeCm, opts.bodyColor]);
  toggleTournamentReadyRef.current = toggleTournamentReady;

  /* ── global phone controller link (alive in QR modal, Tournament Lobby Step 2, READY_GATE & LIVE) ── */
  const needGlobalHost =
    showQr ||
    (screen === 'menu' && menuView === 'tournament' && Boolean(activeTournId)) ||
    (screen === 'play' && run?.kind === 'tournament' && Boolean(activeTournId));
  useEffect(() => {
    if (!needGlobalHost) return;
    let cancelled = false;
    const L = live.current;
    const inTourn =
      L.run?.kind === 'tournament' || (L.screen === 'menu' && L.menuView === 'tournament' && Boolean(L.activeTournId));
    const controlPolicy = inTourn ? (L.tournSnapshot?.controlPolicy ?? 'any') : undefined;
    const hostLabel = sanitizePlayerName(L.name, 'Player 1').toUpperCase().slice(0, 14);
    const desiredPhase: 'READY' | 'PLAYING' =
      L.screen === 'play' && L.readyStage === 'live' ? 'PLAYING' : 'READY';

    let host = hostRef.current;
    if (!host) {
      try {
        host = createArenaWirelessHost({
          initialMode: '1v1-cpu',
          initialTeamNames: {
            home: hostLabel,
            away: 'MAZE',
          },
          initialMatchPhase: desiredPhase,
          onStatus: (s) => {
            const isConnected = Boolean(s.connectedSlots.p1);
            const wasConnected = prevPhoneConnectedRef.current;
            prevPhoneConnectedRef.current = isConnected;

            const isReady = Boolean(s.readySlots.p1);
            if (isReady && !prevPhoneReadyRef.current) {
              const cur = live.current;
              if (cur.screen === 'play' && cur.run?.kind === 'practice' && cur.readyStage === 'standby') {
                triggerPracticeReady();
              } else if (
                cur.screen === 'play' &&
                cur.run?.kind === 'tournament' &&
                cur.tournSnapshot?.phase === 'READY_GATE'
              ) {
                const meRow = cur.tournSnapshot.players.find((pl) => pl.playerId === playerId);
                if (!meRow?.ready) toggleTournamentReadyRef.current();
              }
            }
            prevPhoneReadyRef.current = isReady;

            if (isConnected && !wasConnected) {
              const cur = live.current;
              if (cur.screen === 'menu' && cur.menuView === 'tournament' && cur.activeTournId) {
                updateTournamentSetup({
                  controllerConnected: true,
                  controllerKind: 'phone',
                  bodyColor: cur.opts.bodyColor ?? DEFAULT_CHASSIS_BLACK,
                });
              }
            }
            setPhone((p) => ({ ...p, connected: isConnected, error: s.error }));
          },
          onProfileChange: (profile) => {
            const nextCol = profile?.bodyColor;
            if (typeof nextCol === 'string' && /^#[0-9a-fA-F]{6}$/.test(nextCol)) {
              setOpts((o) => ({ ...o, bodyColor: nextCol }));
              const cur = live.current;
              if (cur.screen === 'menu' && cur.menuView === 'tournament' && cur.activeTournId) {
                updateTournamentSetup({ bodyColor: nextCol });
              }
            }
          },
          onDrive: (pkt) => {
            const rawBoost = Boolean((pkt as { boost?: unknown }).boost) || pkt.speedLevel >= 10;
            phoneDrive.current = {
              throttle: pkt.throttle,
              turn: pkt.turn,
              speedLevel: MAZE_FIXED_HIGH_SPEED,
              boost: rawBoost,
              active: pkt.active,
              at: performance.now(),
            };
          },
          onAction: (pkt) => {
            if (pkt.action === 'pause') setPaused((p) => !p);
            else if (pkt.action === 'restart') resetSame();
            else if ((pkt.action as string) === 'ready' || pkt.action === 'start') {
              const cur = live.current;
              if (cur.screen === 'play' && cur.run?.kind === 'tournament' && cur.tournSnapshot?.phase === 'READY_GATE') {
                toggleTournamentReadyRef.current();
              } else {
                triggerPracticeReady();
              }
            }
          },
        });
        hostRef.current = host;
      } catch {
        setPhone((p) => ({ ...p, error: 'Wireless link unavailable. Keyboard controls still work.' }));
        return;
      }
    }

    host.updateLobbyMeta(
      '1v1-cpu',
      { home: hostLabel, away: 'MAZE' },
      desiredPhase,
      controlPolicy ? { controlPolicy } : undefined,
    );

    const qrSig = `${host.roomCode}|${controlPolicy ?? ''}`;
    if (lastHostQrSigRef.current !== qrSig) {
      lastHostQrSigRef.current = qrSig;
      const url = new URL(buildRoomJoinUrl(host.roomCode, '1v1-cpu'));
      url.searchParams.set('slot', 'p1');
      if (controlPolicy) {
        url.searchParams.set('policy', controlPolicy);
      }
      const urlStr = url.toString();
      QRCode.toDataURL(urlStr, { margin: 1, width: 240, color: { dark: '#060D19', light: '#FFFFFF' } })
        .then((qr) => !cancelled && setPhone((p) => ({ ...p, code: host!.roomCode, url: urlStr, qr })))
        .catch(() => !cancelled && setPhone((p) => ({ ...p, code: host!.roomCode, url: urlStr, error: 'QR render failed' })));
    }
    return () => {
      cancelled = true;
    };
  }, [needGlobalHost, resetSame, triggerPracticeReady, updateTournamentSetup, playerId]);

  /* ── sync active global host policy & QR URL when Management updates controlPolicy mid-lobby ── */
  const activeHostPolicy =
    run?.kind === 'tournament' || (screen === 'menu' && menuView === 'tournament' && Boolean(activeTournId))
      ? (tournSnapshot?.controlPolicy ?? 'any')
      : undefined;
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const hostLabel = sanitizePlayerName(name, 'Player 1').toUpperCase().slice(0, 14);
    const phase: 'READY' | 'PLAYING' | 'PAUSED' = mgmtPaused
      ? 'PAUSED'
      : screen === 'play' && readyStage === 'live'
        ? 'PLAYING'
        : 'READY';
    host.updateLobbyMeta(
      '1v1-cpu',
      { home: hostLabel, away: 'MAZE' },
      phase,
      activeHostPolicy ? { controlPolicy: activeHostPolicy } : undefined,
    );
    const qrSig = `${host.roomCode}|${activeHostPolicy ?? ''}`;
    if (lastHostQrSigRef.current !== qrSig) {
      lastHostQrSigRef.current = qrSig;
      const url = new URL(buildRoomJoinUrl(host.roomCode, '1v1-cpu'));
      url.searchParams.set('slot', 'p1');
      if (activeHostPolicy) {
        url.searchParams.set('policy', activeHostPolicy);
      }
      const urlStr = url.toString();
      let cancelled = false;
      QRCode.toDataURL(urlStr, { margin: 1, width: 240, color: { dark: '#060D19', light: '#FFFFFF' } })
        .then((qr) => !cancelled && setPhone((p) => ({ ...p, code: host.roomCode, url: urlStr, qr })))
        .catch(() => !cancelled && setPhone((p) => ({ ...p, code: host.roomCode, url: urlStr, error: 'QR render failed' })));
      return () => {
        cancelled = true;
      };
    }
  }, [activeHostPolicy, name, screen, readyStage, mgmtPaused]);

  /* ── if Management locks policy to joystick/erovoutika while a player had locked Keyboard, unlock cleanly ── */
  useEffect(() => {
    if (screen !== 'menu' || menuView !== 'tournament' || !activeTournId || !tournSnapshot) return;
    const pol = tournSnapshot.controlPolicy;
    if (pol !== 'joystick' && pol !== 'erovoutika') return;
    const me = tournSnapshot.players.find((pl) => pl.playerId === playerId);
    if (me?.controllerConnected && me.controllerKind === 'keyboard') {
      updateTournamentSetup({ controllerConnected: false, controllerKind: null });
    }
  }, [screen, menuView, activeTournId, tournSnapshot, playerId, updateTournamentSetup]);

  /* ── auto-register slot row (NOT CONNECTED, no green) upon entering Tournament Lobby Step 2 ── */
  useEffect(() => {
    if (screen !== 'menu' || menuView !== 'tournament' || !activeTournId || !tournSnapshot) return;
    if (tournSnapshot.phase !== 'LOBBY') return;
    const me = tournSnapshot.players.find((pl) => pl.playerId === playerId);
    if (me) return;
    if (!tournTransportRef.current) return;
    updateTournamentSetup({
      bodyColor: opts.bodyColor ?? DEFAULT_CHASSIS_BLACK,
      controllerConnected: false,
      controllerKind: null,
    });
  }, [screen, menuView, activeTournId, tournSnapshot, playerId, opts.bodyColor, updateTournamentSetup]);

  const leaveTournamentLobby = useCallback(() => {
    hostSeenMeRef.current = null;
    setRemovedFromTourn(null);
    setMgmtNotice(null);
    setUsingThisPhone(false);
    if (tournJoined && activeTournId && tournSnapshot?.phase === 'LOBBY') {
      const tid = sanitizeMazeTournamentId(activeTournId);
      setTournSnapshot((prev) => {
        if (!prev) return prev;
        const nextSnap = {
          ...prev,
          players: prev.players.filter((pl) => pl.playerId !== playerId),
          updatedAt: Date.now(),
        };
        saveMazeTournamentSnapshot(nextSnap);
        return nextSnap;
      });
      tournTransportRef.current?.send({
        kind: 'mz_tourn_leave',
        tournamentId: tid,
        playerId,
      });
    }
    setTournJoined(false);
    setMenuView('roles');
  }, [tournJoined, activeTournId, tournSnapshot?.phase, playerId]);

  const backToTournamentLobby = useCallback(() => {
    clearReadyTimer();
    stopRelay();
    touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, boost: false, active: false };
    eroDriveRef.current = { throttle: 0, turn: 0, throttleActive: false, turnActive: false };
    boostRef.current = false;
    boostCodes.current.clear();
    lastUiBoostingRef.current = false;
    setBoostingUi(false);
    setBoostEnergyUi(100);
    sfx.current?.setBoost(false);
    setShowControlsModal(false);
    setShowGameMenuModal(false);
    hasTouchedJoystickRef.current = false;
    setHasTouchedJoystick(false);
    setConfirmAction(null);
    setScreen('menu');
    setMenuView('tournament');
    setPaused(false);
    setRunOutcome(null);
    setPendingFinishModal(false);
    replayBufferRef.current.clear();
    frozenReplayRef.current = [];
    wheelDistRef.current = 0;
    tournIntroStartedKeyRef.current = '';
    broadcastRef.current.resetSequence();
    sceneRef.current?.setCinematicOverride(null);
    setReadyStage('live');
    live.current.readyStage = 'live';
    setReadyCountdown(null);
    setRun(null);
    loadPreview();
  }, [clearReadyTimer, loadPreview, stopRelay]);

  /* ── pvp queue ── */
  const joinQueue = () => {
    queueRef.current?.cancel();
    setQueueState('searching');
    setQueueMsg('Connecting to matchmaking…');
    queueRef.current = connectMatchmakingQueue({
      playerName: effectivePlayerName,
      bodyColor: '#F05A1A',
      armColor: '#06B6D4',
      onConnected: () => setQueueMsg('Searching for an opponent…'),
      onStatus: (n) => setQueueMsg(`Searching… ${n} waiting in queue`),
      onMatchFound: (m) => {
        queueRef.current = null;
        setQueueState('idle');
        const opponent = m.role === 'host' ? m.awayName : m.homeName;
        startRun({
          kind: 'pvp',
          seed: `PVP${m.roomCode}`,
          difficulty,
          roomCode: m.roomCode,
          pvpRole: m.role,
          opponent,
          visionMode: live.current.opts.visionMode,
          initialReadyStage: 'countdown',
        });
      },
      onDisconnected: (reason) => {
        setQueueState('error');
        setQueueMsg(
          reason
            ? `Disconnected: ${reason}`
            : 'Matchmaking server is offline right now. Try Practice or Tournament mode.',
        );
      },
    });
  };
  const cancelQueue = () => {
    queueRef.current?.cancel();
    queueRef.current = null;
    setQueueState('idle');
    setQueueMsg('');
  };

  /* ── Mobile / Erovoutika Wing callbacks (zero extra re-renders while dragging) ── */
  const handleJoystickChange = useCallback((out: JoystickOutput) => {
    if (out.active && !hasTouchedJoystickRef.current) {
      hasTouchedJoystickRef.current = true;
      setHasTouchedJoystick(true);
    }
    touchDriveRef.current = {
      throttle: out.throttle,
      turn: out.turn,
      speedLevel: speedLevelRef.current,
      boost: boostRef.current,
      active: out.active,
      at: performance.now(),
    };
  }, []);
  const handleEroThrottle = useCallback((throttle: number, active: boolean) => {
    eroDriveRef.current.throttle = throttle;
    eroDriveRef.current.throttleActive = active;
  }, []);
  const handleEroTurn = useCallback((turn: number, active: boolean) => {
    eroDriveRef.current.turn = turn;
    eroDriveRef.current.turnActive = active;
  }, []);
  const handleMobileSpeed = useCallback((_lvl: number) => {
    // Ero-MazeBot is locked to fixed High Speed (9) across all modes.
  }, []);
  const handleMobileStop = useCallback(() => {
    boostRef.current = false;
    if (lastUiBoostingRef.current) {
      lastUiBoostingRef.current = false;
      setBoostingUi(false);
    }
    eroDriveRef.current = { throttle: 0, turn: 0, throttleActive: false, turnActive: false };
    touchDriveRef.current = {
      throttle: 0,
      turn: 0,
      speedLevel: speedLevelRef.current,
      boost: false,
      active: false,
      at: 0,
    };
  }, []);
  const handleMobileBoost = useCallback((boosting: boolean) => {
    boostRef.current = boosting;
    touchDriveRef.current.boost = boosting;
    if (boosting !== lastUiBoostingRef.current) {
      lastUiBoostingRef.current = boosting;
      setBoostingUi(boosting);
    }
  }, []);

  /* ── derived ── */
  const revealAllNow = run?.kind === 'spectator' && godView;
  const toggleGod = (v: boolean) => {
    setGodView(v);
    sceneRef.current?.setRevealAll(v);
  };
  const cycleCamera = () => setOpts((o) => ({ ...o, cameraMode: nextCamera(o.cameraMode) }));
  const closeMap = useCallback(() => setShowMap(false), []);
  const spectatorTournaments = useMemo(
    () =>
      screen === 'menu' && menuView === 'spectator'
        ? Object.values(liveSnapshots).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
        : [],
    [screen, menuView, liveSnapshots],
  );
  const [specRoomMenuOpen, setSpecRoomMenuOpen] = useState(false);
  const [specResultsDismissedId, setSpecResultsDismissedId] = useState<string | null>(null);
  const activePlaySpecSnap = useMemo(() => {
    if (screen !== 'play' || run?.kind !== 'spectator' || !run.tournamentId) return null;
    const tid = sanitizeMazeTournamentId(run.tournamentId);
    return (
      liveSnapshots[tid] ??
      Object.values(liveSnapshots).find(
        (s) =>
          sanitizeMazeTournamentId(s.tournamentId) === tid ||
          getMazeTournamentShortCode(s) === getMazeTournamentShortCode(tid),
      ) ??
      loadMazeTournamentSnapshot(tid)
    );
  }, [screen, run, liveSnapshots]);
  activePlaySpecSnapRef.current = activePlaySpecSnap;
  const activePlaySpecPlayers = useMemo(
    () => (activePlaySpecSnap ? sortMazeTournamentPlayers(activePlaySpecSnap.players) : []),
    [activePlaySpecSnap],
  );
  const watchedSpecPlayer = useMemo(() => {
    if (run?.kind !== 'spectator' || !activePlaySpecSnap) return null;
    return (
      activePlaySpecSnap.players.find((pl) => pl.playerId === run.spectatorPlayerId) ??
      activePlaySpecSnap.players.find(
        (pl) =>
          Boolean(run.roomCode) &&
          (pl.roomCode || getMazeSlotRoomCode(activePlaySpecSnap.tournamentId, pl.playerId)) ===
            run.roomCode,
      ) ??
      null
    );
  }, [run, activePlaySpecSnap]);
  const specFinishKey =
    screen === 'play' && run?.kind === 'spectator' && activePlaySpecSnap?.phase === 'FINISHED'
      ? `${sanitizeMazeTournamentId(activePlaySpecSnap.tournamentId)}:${activePlaySpecSnap.startedAt ?? 0}`
      : null;
  const showSpecResultsModal = specFinishKey !== null && specResultsDismissedId !== specFinishKey;
  specResultsKeyRef.current = showSpecResultsModal ? specFinishKey : null;
  const watchTournamentPlayer = (
    snap: MazeTournamentSnapshot,
    player: MazeTournamentPlayerRow,
    god: boolean,
  ) => {
    const room = player.roomCode || getMazeSlotRoomCode(snap.tournamentId, player.playerId);
    setSpecCode(room);
    setSpecTournId(sanitizeMazeTournamentId(snap.tournamentId));
    setSpecRoomMenuOpen(false);
    startRun({
      kind: 'spectator',
      tournamentId: snap.tournamentId,
      spectatorPlayerId: player.playerId,
      seed: snap.seed,
      difficulty: snap.difficulty,
      algorithm: snap.algorithm,
      finishPlacement: snap.finishPlacement,
      visionMode: normalizeVisionMode(snap.visionMode),
      roomCode: room,
      reveal: god,
    });
  };
  const stepPlaySpecRoom = (delta: -1 | 1) => {
    if (!activePlaySpecSnap || activePlaySpecPlayers.length === 0) return;
    const curIdx = activePlaySpecPlayers.findIndex((pl) => pl.playerId === run?.spectatorPlayerId);
    const nextIdx =
      curIdx < 0
        ? 0
        : (curIdx + delta + activePlaySpecPlayers.length) % activePlaySpecPlayers.length;
    watchTournamentPlayer(activePlaySpecSnap, activePlaySpecPlayers[nextIdx], godView);
  };
  const endRunAndViewPath = () => {
    const sim = simRef.current;
    if (!sim || live.current.run?.kind === 'spectator') return;
    const maze = mazeRef.current;
    const st = sim.stats();
    if (
      live.current.run?.kind === 'tournament' &&
      live.current.run.tournamentId &&
      tournTransportRef.current
    ) {
      const remDistM = st.finished
        ? 0
        : maze
          ? computeShortestPathToFinish(maze, sim.state.x, sim.state.z).distanceM
          : null;
      tournTransportRef.current.send({
        kind: 'mz_tourn_progress',
        tournamentId: live.current.run.tournamentId,
        playerId,
        name: sanitizePlayerName(live.current.name, 'Player 1'),
        mappedPct: mappedPct(st),
        wallBumps: st.wallBumps,
        elapsedMs: Math.round(st.elapsedMs),
        finished: st.finished,
        clearTimeMs: st.finished ? Math.round(st.elapsedMs) : null,
        distanceToFinishM: remDistM !== null ? Number(remDistM.toFixed(3)) : null,
        posX: Number(sim.state.x.toFixed(3)),
        posZ: Number(sim.state.z.toFixed(3)),
        yaw: Number(sim.state.yaw.toFixed(3)),
        trail: sim.trail.slice(-160).map((pt): [number, number] => [
          Number(pt.x.toFixed(2)),
          Number(pt.z.toFixed(2)),
        ]),
        wallIds: Array.from(sim.discovered).slice(-160),
      });
    }
    setPaused(false);
    finishRunWithOutcome(
      'ended',
      'Run Summary',
      'Your full maze layout and robot trail up to where you stopped.',
      st,
    );
  };
  const diffLabel = DIFFICULTIES.find((d) => d.id === (mazeMeta?.difficulty ?? difficulty));
  const activeCam = cameraMeta(opts.cameraMode);
  const opponentFresh = opponentLive && performance.now() - opponentLive.updatedAt < 12000;
  const vignetteStyle = useMemo<React.CSSProperties>(
    () => ({
      background: 'radial-gradient(ellipse at center, transparent 58%, rgba(2, 4, 8, 0.42) 100%)',
      boxShadow: 'inset 0 0 38px rgba(2, 4, 8, 0.45)',
    }),
    [],
  );
  const showTournamentCountdown =
    screen === 'menu' &&
    menuView === 'tournament' &&
    tournSnapshot?.phase === 'COUNTDOWN' &&
    tournSnapshot.countdown !== null;
  const tournInGameCounts = getMazeTournamentReadyCounts(tournSnapshot);
  const myInGameTournRow = tournSnapshot?.players.find((pl) => pl.playerId === playerId) ?? null;

  // Live Tournament rank pill + meter gap to #1
  const liveTournRankInfo = useMemo(() => {
    if (screen !== 'play' || run?.kind !== 'tournament' || !tournSnapshot) return null;
    const sorted = sortMazeTournamentPlayers(tournSnapshot.players);
    if (sorted.length === 0) return null;
    const myIdx = sorted.findIndex((pl) => pl.playerId === playerId);
    if (myIdx < 0) return null;
    const leader = sorted[0];
    const me = sorted[myIdx];
    let gapLabel: string | null = null;
    if (myIdx === 0) {
      gapLabel = 'LEADER';
    } else if (
      typeof me.distanceToFinishM === 'number' &&
      Number.isFinite(me.distanceToFinishM)
    ) {
      const leaderDist =
        leader.runStatus === 'FINISHED' && !leader.timedOut
          ? 0
          : typeof leader.distanceToFinishM === 'number' && Number.isFinite(leader.distanceToFinishM)
            ? leader.distanceToFinishM
            : null;
      if (leaderDist !== null) {
        const gapM = Math.max(0, me.distanceToFinishM - leaderDist);
        gapLabel = `+${gapM.toFixed(1)}m`;
      }
    }
    return {
      rank: myIdx + 1,
      total: sorted.length,
      gapLabel,
      leaderName: leader.name,
    };
  }, [screen, run?.kind, tournSnapshot, playerId]);

  // Subtle toast when another racer finishes during a live Tournament run
  useEffect(() => {
    if (screen !== 'play' || run?.kind !== 'tournament' || readyStage !== 'live' || !tournSnapshot) {
      return;
    }
    for (const pl of tournSnapshot.players) {
      if (pl.playerId === playerId) continue;
      if (pl.runStatus === 'FINISHED' && !pl.timedOut && !seenFinishedRacersRef.current.has(pl.playerId)) {
        seenFinishedRacersRef.current.add(pl.playerId);
        const timeStr = pl.clearTimeMs !== null ? ` (${fmtTime(pl.clearTimeMs)})` : '';
        setRacerFinishToast(`${pl.name} finished!${timeStr}`);
        if (racerToastTimerRef.current !== null) {
          window.clearTimeout(racerToastTimerRef.current);
        }
        racerToastTimerRef.current = window.setTimeout(() => {
          racerToastTimerRef.current = null;
          setRacerFinishToast(null);
        }, 3500);
      }
    }
  }, [screen, run?.kind, readyStage, tournSnapshot, playerId]);

  useEffect(
    () => () => {
      if (racerToastTimerRef.current !== null) {
        window.clearTimeout(racerToastTimerRef.current);
      }
    },
    [],
  );

  // Live rival positions for BlindMinimap & FullMapModal (Tournament + PvP)
  const hudWithRivals = useMemo<MinimapData | null>(() => {
    if (!hud) return null;
    const rivals: MinimapRival[] = [];
    if (run?.kind === 'tournament' && tournSnapshot) {
      for (const pl of tournSnapshot.players) {
        if (pl.playerId === playerId) continue;
        if (typeof pl.posX === 'number' && typeof pl.posZ === 'number') {
          rivals.push({
            id: pl.playerId,
            x: pl.posX,
            z: pl.posZ,
            bodyColor: pl.bodyColor || '#22d3ee',
            name: pl.name,
          });
        }
      }
    } else if (
      run?.kind === 'pvp' &&
      opponentFresh &&
      typeof opponentLive?.x === 'number' &&
      typeof opponentLive?.z === 'number'
    ) {
      rivals.push({
        id: 'opponent',
        x: opponentLive.x,
        z: opponentLive.z,
        bodyColor: opponentLive.bodyColor || '#22d3ee',
        name: opponentLive.name,
      });
    }
    return rivals.length > 0 ? { ...hud, rivals } : hud;
  }, [hud, run?.kind, tournSnapshot, playerId, opponentFresh, opponentLive]);

  /* ───────────────────────── render ───────────────────────── */
  return (
    <div className="fixed inset-0 h-[100dvh] overflow-hidden bg-[#020408] font-['Plus_Jakarta_Sans',sans-serif] text-slate-100">
      <div ref={containerRef} className="absolute inset-0" />

      {/* Subtle dark atmospheric edge vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10"
        style={vignetteStyle}
      />

      {/* Subtle red edge-vignette bump flash (driven directly by RAF ref, zero re-renders) */}
      <div
        ref={bumpFlashRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-20"
        style={{
          opacity: 0,
          background:
            'radial-gradient(ellipse at center, transparent 54%, rgba(239, 68, 68, 0.52) 100%)',
          boxShadow: 'inset 0 0 46px rgba(239, 68, 68, 0.65)',
        }}
      />

      {screen === 'menu' && (
        <MenuScreen
          menuView={menuView}
          setMenuView={(v) => {
            cancelQueue();
            if (v === 'practice' || v === 'pvp-queue') setVisionPicked(false);
            setMenuView(v);
          }}
          visionPicked={visionPicked}
          setVisionPicked={setVisionPicked}
          name={name}
          setName={(raw) => setName(sanitizePlayerName(raw, ''))}
          difficulty={difficulty}
          setDifficulty={setDifficulty}
          visionMode={opts.visionMode}
          setVisionMode={(v) => setOpts((o) => ({ ...o, visionMode: v }))}
          urlSeed={urlInit.seed}
          urlRoom={urlInit.room}
          onStart={() => {
            if (menuView === 'spectator') {
              const trimmed = specCode.trim();
              const maybeRoom = sanitizeRoomParam(trimmed);
              startRun({
                kind: 'spectator',
                seed: urlInit.seed ?? (trimmed.slice(0, 24) || undefined),
                difficulty: urlInit.difficulty ?? difficulty,
                algorithm: urlInit.algorithm ?? undefined,
                finishPlacement: urlInit.finishPlacement ?? undefined,
                roomCode: maybeRoom || undefined,
                reveal: godView,
              });
            } else {
              startRun({
                kind: 'practice',
                seed: urlInit.seed ?? undefined,
                difficulty,
                algorithm: urlInit.algorithm ?? undefined,
                finishPlacement: urlInit.finishPlacement ?? undefined,
                roomCode: urlInit.room ?? undefined,
              });
            }
          }}
          onHistory={() => setShowHistory(true)}
          onOpenTournamentModal={() => {
            cancelQueue();
            setTournCodeError('');
            setTournModalTab('active');
            setPlayerMazeHistory(loadPlayerTournamentHistory('mazebot'));
            setTournModalOpen(true);
          }}
          onExit={exitGame}
          pvp={{
            queueState,
            queueMsg,
            join: joinQueue,
            cancel: cancelQueue,
          }}
          spec={{
            code: specCode,
            setCode: (val) => {
              setSpecCode(val);
              if (specCodeError) setSpecCodeError('');
            },
            codeError: specCodeError,
            selectedTournId: specTournId,
            selectTourn: (id) => {
              setSpecCodeError('');
              setSpecTournId(id);
            },
            selectTournByCode: (raw) => {
              const resolved = resolveMazeTournamentInput(raw);
              if (!resolved) {
                setSpecCodeError('Enter a valid 4-character tournament code or room code.');
                return;
              }
              setSpecCodeError('');
              if (resolved.snapshot || discoveredTournaments.some((d) => d.tournamentId === resolved.id)) {
                setSpecTournId(resolved.id);
              } else {
                const maybeRoom = sanitizeRoomParam(raw.trim());
                if (!maybeRoom) {
                  setSpecCodeError('Enter a valid 4-character tournament code or room code.');
                  return;
                }
                startRun({
                  kind: 'spectator',
                  seed: urlInit.seed ?? maybeRoom.slice(0, 24),
                  difficulty: urlInit.difficulty ?? difficulty,
                  algorithm: urlInit.algorithm ?? undefined,
                  finishPlacement: urlInit.finishPlacement ?? undefined,
                  roomCode: maybeRoom,
                  reveal: godView,
                });
              }
            },
            god: godView,
            setGod: setGodView,
            live: spectatorTournaments,
            discovered: discoveredTournaments,
            watch: watchTournamentPlayer,
            autoPreview: () => {
              setSpecCode('');
              startRun({
                kind: 'spectator',
                seed: urlInit.seed ?? undefined,
                difficulty: urlInit.difficulty ?? difficulty,
                algorithm: urlInit.algorithm ?? undefined,
                finishPlacement: urlInit.finishPlacement ?? undefined,
                roomCode: undefined,
                reveal: godView,
              });
            },
          }}
          tourn={{
            playerId,
            activeId: activeTournId,
            codeInput: tournCodeInput,
            setCodeInput: (val) => {
              setTournCodeInput(val);
              if (tournCodeError) setTournCodeError('');
            },
            codeError: tournCodeError,
            connect: connectToTournament,
            onChangeTournament: changeTournament,
            status: tournStatus,
            snapshot: tournSnapshot,
            discovered: discoveredTournaments,
            bodyColor: opts.bodyColor ?? DEFAULT_CHASSIS_BLACK,
            setBodyColor: (hex) => {
              setOpts((o) => ({ ...o, bodyColor: hex }));
              if (hostRef.current) {
                hostRef.current.updateHostProfile({
                  slot: 'p1',
                  playerName: sanitizePlayerName(name, 'Player 1').slice(0, 14),
                  bodyColor: hex,
                  armColor: '#06B6D4',
                });
              }
              if (activeTournId) {
                updateTournamentSetup({ bodyColor: hex });
              }
            },
            phone,
            onUpdateSetup: updateTournamentSetup,
            onLeaveBack: leaveTournamentLobby,
            isMobileTouch: isTouchCapable,
            touchMode,
            setTouchMode,
            usingThisPhone,
            setUsingThisPhone,
          }}
        />
      )}

      {showTournamentCountdown && tournSnapshot && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#070d19]/92 px-4 text-center"
          role="status"
          aria-live="assertive"
        >
          <span className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-[#F59E0B]">
            {tournSnapshot.eventName || 'Tournament Starting'}
          </span>
          <div className="mt-3 font-display text-[88px] font-bold leading-none tracking-[-0.04em] text-[#f1f5fb] sm:text-[116px]">
            {tournSnapshot.countdown === 0 ? (
              <span className="text-[#10B981]">GO!</span>
            ) : (
              tournSnapshot.countdown
            )}
          </div>
          <p className="mt-3 text-sm font-medium text-[#9eb0c9]">
            Seed <span className="font-mono font-semibold text-white">{tournSnapshot.seed}</span> ·{' '}
            {DIFFICULTIES.find((d) => d.id === tournSnapshot.difficulty)?.label ?? tournSnapshot.difficulty}
          </p>
        </div>
      )}

      {screen === 'play' && run && mazeMeta && (
        <>
          {/* 5 Screen-Space Circular `!` Sensor Indicators — BLIND & TOTAL BLACKOUT */}
          {isBlindFamily && !revealAllNow && readyStage === 'live' && !paused && !runOutcome && (
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-20">
              {BLIND_ALERT_ORDER.map((id) => {
                const s = sensors.find((x) => x.id === id);
                const cm = s?.distanceCm ?? null;
                if (cm === null) return null;
                const isTotalBlackout = activeVisionMode === 'total-blackout';
                const t = Math.max(0, Math.min(1, 1 - (cm - 12) / Math.max(10, activeSensorRangeCm - 12)));
                const color = isTotalBlackout
                  ? cm < 22
                    ? '#F43F5E'
                    : cm < 42
                      ? '#F97316'
                      : cm < 70
                        ? '#F59E0B'
                        : '#94A3B8'
                  : interpolateAlertColor(t);
                const pos = BLIND_ALERT_POS[id];
                const pulse = cm < 22;
                return (
                  <div
                    key={id}
                    className="pointer-events-none fixed z-20 flex flex-col items-center gap-1 transition-[transform,opacity] duration-100"
                    style={{
                      left: pos.left,
                      top: pos.top,
                      opacity: Math.max(0.68, 0.74 + t * 0.26),
                      transform: `translate(-50%, -50%) scale(${(0.94 + t * 0.14).toFixed(3)})`,
                    }}
                  >
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-full border-[2.5px] bg-[#010205]/92 sm:h-12 sm:w-12 ${
                        pulse ? 'animate-pulse' : ''
                      }`}
                      style={{
                        borderColor: color,
                        color,
                        boxShadow:
                          pulse || t > 0.6
                            ? `0 0 20px rgba(244, 63, 94, ${(0.42 + Math.max(0, t - 0.5) * 0.9).toFixed(2)})`
                            : undefined,
                      }}
                    >
                      <span className="font-display text-xl font-black leading-none">!</span>
                    </div>
                    {(isTotalBlackout || cm < 40) && (
                      <span
                        className={`rounded-md border bg-[#020408]/95 px-1.5 py-0.5 font-mono text-[10px] font-extrabold leading-none tracking-wide tabular-nums shadow-md ${
                          pulse ? 'animate-pulse' : ''
                        }`}
                        style={{
                          borderColor: color,
                          color,
                        }}
                      >
                        {isTotalBlackout ? `${id} · ${Math.round(cm)}cm` : `${Math.round(cm)}cm`}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Finish Line Compass Guide Pill — TOTAL BLACKOUT ONLY */}
          {activeVisionMode === 'total-blackout' &&
            !revealAllNow &&
            readyStage === 'live' &&
            !paused &&
            !runOutcome &&
            hud &&
            (() => {
              const dx = mazeMeta.finish.x - hud.state.x;
              const dz = mazeMeta.finish.z - hud.state.z;
              const distM = Math.hypot(dx, dz);
              const yaw = hud.state.yaw;
              const localFwd = dx * Math.sin(yaw) + dz * Math.cos(yaw);
              const localRight = -dx * Math.cos(yaw) + dz * Math.sin(yaw);
              const relDeg = (Math.atan2(localRight, localFwd) * 180) / Math.PI;
              const isNear = distM <= 2.5;
              return (
                <div
                  aria-label={`Finish line ${distM.toFixed(1)} meters away`}
                  className="pointer-events-none fixed left-1/2 top-[94px] z-20 -translate-x-1/2 sm:top-[96px]"
                >
                  <div
                    className={`inline-flex items-center gap-2 rounded-full border bg-[#040914]/94 px-3 py-1 font-mono text-[11px] font-bold tracking-wider shadow-[0_10px_28px_rgba(0,0,0,0.8)] ${
                      isNear
                        ? 'border-emerald-400/70 text-emerald-200'
                        : 'border-[#F43F5E]/50 text-[#fde68a]'
                    }`}
                  >
                    <span className="text-[10px] uppercase tracking-widest text-rose-300">
                      FINISH
                    </span>
                    <span
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-emerald-400/45 bg-emerald-500/15 text-emerald-300"
                      style={{ transform: `rotate(${relDeg.toFixed(1)}deg)` }}
                      aria-hidden="true"
                    >
                      <svg
                        viewBox="0 0 16 16"
                        className="h-3.5 w-3.5"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M8 2.2L12.6 11.4L8 9.2L3.4 11.4L8 2.2Z"
                          fill="currentColor"
                        />
                      </svg>
                    </span>
                    <span className="tabular-nums text-white">{distM.toFixed(1)}m</span>
                  </div>
                </div>
              );
            })()}

          {/* Practice Pre-Start Ready Gate Overlay (3 Controls + Color Wheel + READY) */}
          {run.kind === 'practice' && readyStage === 'standby' && !paused && !runOutcome && (
            <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center px-3 py-2 [@media(max-height:500px)]:pb-[72px] [@media(max-height:500px)]:pt-[72px] sm:pb-12">
              <div className="pointer-events-auto flex max-h-[92dvh] w-full max-w-md flex-col items-center gap-2.5 overflow-y-auto rounded-2xl border border-white/15 bg-[#070d19]/94 px-4 py-3.5 text-center shadow-2xl [@media(max-height:500px)]:max-h-full [@media(max-height:500px)]:gap-2 [@media(max-height:500px)]:py-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    activeVisionMode === 'total-blackout'
                      ? 'border-rose-400/45 bg-rose-500/15 text-rose-200'
                      : activeVisionMode === 'blind'
                        ? 'border-cyan-400/35 bg-cyan-500/12 text-cyan-300'
                        : 'border-amber-400/35 bg-amber-500/12 text-amber-300'
                  }`}
                >
                  {visionModeLabel(activeVisionMode)} · {diffLabel?.label} {mazeMeta.cols}×{mazeMeta.rows}
                </span>

                {/* 3 Control Options */}
                <div className="w-full space-y-1">
                  <span className="block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Controls
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                    {(
                      [
                        { id: 'erovoutika', label: 'Erovoutika' },
                        { id: 'joystick', label: 'Joystick' },
                        { id: 'dpad', label: 'D-Pad / Keys' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTouchMode(opt.id)}
                        aria-pressed={touchMode === opt.id}
                        className={`cursor-pointer rounded-lg border px-2 py-2 font-bold transition-colors ${
                          touchMode === opt.id
                            ? 'border-[#F05A1A] bg-[#F05A1A] text-white'
                            : 'border-white/15 bg-[#020408] text-slate-300 hover:border-white/30 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* SoccerBot-style ColorWheelPicker (inline collapsible so 844×390 stays crisp) */}
                <CarColorControl
                  value={opts.bodyColor ?? DEFAULT_CHASSIS_BLACK}
                  onChange={(c) => setOpts((o) => ({ ...o, bodyColor: c }))}
                  wheelSize={112}
                />

                <div className="flex w-full items-center gap-2">
                  <button
                    type="button"
                    onClick={triggerPracticeReady}
                    className={`${btnPrimary} min-h-[44px] flex-1 text-base font-bold tracking-wide shadow-[0_0_24px_rgba(240,90,26,0.35)]`}
                  >
                    READY
                  </button>
                  {!phone.connected && (
                    <button
                      type="button"
                      onClick={() => setShowQr(true)}
                      className={`${btnGhost} min-h-[44px] shrink-0 gap-1.5 px-3 text-xs`}
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>QR</span>
                    </button>
                  )}
                </div>

                <span className="font-mono text-[10px] text-slate-400">
                  {phone.connected
                    ? 'Phone connected — tap READY on phone or screen'
                    : 'Tap READY or press Space / Enter'}
                </span>
              </div>
            </div>
          )}

          {(run.kind === 'practice' || run.kind === 'pvp') &&
            readyStage === 'countdown' &&
            readyCountdown !== null &&
            !broadcast.isIntroActive &&
            !paused &&
            !runOutcome && (
              <div
                className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center pb-10"
                role="status"
                aria-live="assertive"
              >
                {run.kind === 'pvp' && (
                  <span className="mb-2 rounded-full border border-cyan-400/40 bg-[#040914]/90 px-3 py-0.5 font-mono text-[11px] font-bold uppercase tracking-widest text-cyan-300">
                    PvP · vs {opponentFresh ? opponentLive.name : run.opponent || 'Opponent'}
                  </span>
                )}
                <div
                  className={`font-display text-[92px] font-bold leading-none tracking-[-0.04em] drop-shadow-[0_10px_28px_rgba(0,0,0,0.95)] sm:text-[120px] ${
                    readyCountdown === 0 ? 'text-[#10B981]' : 'text-[#f1f5fb]'
                  }`}
                >
                  {readyCountdown === 0 ? 'GO!' : readyCountdown}
                </div>
              </div>
            )}

          {/* Live Tournament In-Arena Rank Pill (#Rank / N + gap to #1) & Racer Finish Toast */}
          {run.kind === 'tournament' &&
            readyStage === 'live' &&
            !paused &&
            !runOutcome &&
            liveTournRankInfo && (
              <div
                className={`pointer-events-none fixed left-[max(0.5rem,env(safe-area-inset-left))] z-20 flex flex-col items-start gap-1.5 sm:left-4 ${
                  isCompactMobileHud ? 'top-[48px]' : 'top-[96px]'
                }`}
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/45 bg-[#040914]/92 px-3 py-1 font-mono text-[11px] font-bold shadow-[0_8px_24px_rgba(0,0,0,0.75)]">
                  <Trophy className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                  <span className="tabular-nums text-white">
                    #{liveTournRankInfo.rank}
                    <span className="text-slate-400"> / {liveTournRankInfo.total}</span>
                  </span>
                  {liveTournRankInfo.gapLabel && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                        liveTournRankInfo.rank === 1
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-cyan-500/15 text-cyan-200'
                      }`}
                    >
                      {liveTournRankInfo.gapLabel}
                    </span>
                  )}
                </div>
                {racerFinishToast && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-lg border border-emerald-400/45 bg-[#040914]/95 px-2.5 py-1 font-mono text-[10px] font-semibold text-emerald-200 shadow-lg"
                  >
                    {racerFinishToast}
                  </div>
                )}
              </div>
            )}

          {/* In-Game Tournament Ready Gate Overlay */}
          {run.kind === 'tournament' && readyStage === 'standby' && !paused && !runOutcome && (
            <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center px-3 py-2 [@media(max-height:500px)]:pb-[72px] [@media(max-height:500px)]:pt-[72px] sm:pb-12">
              <div className="pointer-events-auto flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-white/15 bg-[#060D19]/92 px-6 py-5 text-center shadow-2xl">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-3 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#fde68a]">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
                    style={{ backgroundColor: opts.bodyColor ?? DEFAULT_CHASSIS_BLACK }}
                    aria-hidden="true"
                  />
                  <span>{tournSnapshot?.eventName || 'Tournament Arena'}</span>
                </div>

                <div className="font-display text-4xl font-bold leading-none tracking-[-0.03em] tabular-nums text-white sm:text-5xl">
                  {tournInGameCounts.readyCount}/{tournInGameCounts.totalCount}{' '}
                  <span className="block pt-1 text-lg font-semibold text-slate-300 sm:text-xl">
                    Players Ready
                  </span>
                </div>

                <p className={`text-xs font-medium ${tournInGameCounts.allReady ? 'text-emerald-300' : 'text-slate-400'}`}>
                  {tournInGameCounts.allReady
                    ? 'All players ready — starting countdown…'
                    : 'Waiting for all players to ready up inside the arena'}
                </p>

                <div className="flex w-full items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={toggleTournamentReady}
                    className={`inline-flex min-h-[46px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-5 text-base font-bold tracking-wide transition-colors ${
                      myInGameTournRow?.ready
                        ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                        : 'bg-[#F05A1A] text-white shadow-[0_0_24px_rgba(240,90,26,0.35)] hover:bg-[#d94e12]'
                    }`}
                  >
                    {myInGameTournRow?.ready ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>READY ✓ (Cancel)</span>
                      </>
                    ) : (
                      <span>READY</span>
                    )}
                  </button>
                  {!phone.connected && (
                    <button
                      type="button"
                      onClick={() => setShowQr(true)}
                      className={`${btnGhost} min-h-[46px] shrink-0 gap-1.5 px-3 text-xs`}
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>QR</span>
                    </button>
                  )}
                </div>

                <span className="font-mono text-[10px] text-slate-400">
                  {phone.connected
                    ? 'Phone connected — tap READY on phone or screen'
                    : 'Tap READY or press Space / Enter'}
                </span>
              </div>
            </div>
          )}

          {/* Tekken broadcast overlay handles Maze intro directly into GO! (no 3-2-1 numbers) */}

          {/* Top Header Bar: single compact bar on mobile, full 2-row toolbar on desktop/spectator (zero backdrop-blur over WebGL) */}
          <div className="pointer-events-auto fixed inset-x-0 top-0 z-30 flex flex-col border-b border-white/10 bg-[#040914]/96">
            {isCompactMobileHud ? (
              /* Compact Mobile Single Top Bar (h-10 px-2): Back + Name | Erovoutika Logo | Timer + Controllers + Settings */
              <div className="flex h-10 items-center justify-between gap-1.5 px-2">
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (runOutcome) toMenu('roles');
                      else setConfirmAction('leave');
                    }}
                    aria-label="Leave run"
                    title="Leave run"
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0a1324] text-slate-200 transition-colors hover:border-white/30 hover:bg-[#111d36] hover:text-white active:scale-95"
                  >
                    <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                  <span className="max-w-[90px] truncate font-['Space_Grotesk'] text-xs font-semibold text-slate-200">
                    {effectivePlayerName}
                  </span>
                </div>

                <img
                  src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
                  alt="Erovoutika"
                  className="h-6 w-auto shrink-0 object-contain"
                />

                <div className="flex flex-1 items-center justify-end gap-1.5">
                  {(() => {
                    const isTournRun = run.kind === 'tournament';
                    const limitMs = isTournRun
                      ? getMazeDifficultyTimeLimitMs(mazeMeta.difficulty)
                      : null;
                    const remainingMs =
                      limitMs !== null ? Math.max(0, limitMs - (stats?.elapsedMs ?? 0)) : null;
                    const lowTime = remainingMs !== null && remainingMs < 30_000;
                    return (
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-xs font-bold leading-none tabular-nums ${
                          lowTime
                            ? 'animate-pulse text-rose-400'
                            : remainingMs !== null
                              ? 'text-[#F59E0B]'
                              : 'text-[#F05A1A]'
                        }`}
                        title={remainingMs !== null ? 'Tournament time remaining' : 'Elapsed time'}
                      >
                        {remainingMs !== null && (
                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        <span>{fmtTime(remainingMs !== null ? remainingMs : (stats?.elapsedMs ?? 0))}</span>
                      </span>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => {
                      setShowGameMenuModal(false);
                      setShowControlsModal(true);
                    }}
                    aria-label="Controllers"
                    title="Controllers"
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2 font-mono text-[10px] font-semibold text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white active:scale-95"
                  >
                    <Gamepad2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowControlsModal(false);
                      setShowGameMenuModal(true);
                    }}
                    aria-label="Game Options"
                    title="Game Options"
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white active:scale-95"
                  >
                    <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Desktop / Spectator Row 1: ← Back (with confirm) | Erovoutika Logo | Mode Badge + Timer */}
                <div className="flex h-11 items-center justify-between gap-2 px-2.5 sm:px-4">
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (run.kind === 'spectator') {
                          toMenu(run.tournamentId || specTournId ? 'spectator' : 'roles');
                        } else if (runOutcome) {
                          toMenu('roles');
                        } else {
                          setConfirmAction('leave');
                        }
                      }}
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#0a1324] px-2.5 font-mono text-[11px] font-bold text-slate-200 transition-colors hover:border-white/30 hover:bg-[#111d36] hover:text-white"
                      title={
                        run.kind === 'spectator'
                          ? 'Back to tournament cameras'
                          : 'Leave run (asks confirmation)'
                      }
                    >
                      <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Back</span>
                    </button>
                    <span className="hidden max-w-[8rem] truncate font-['Space_Grotesk'] text-xs font-semibold text-slate-300 md:inline">
                      {run.kind === 'spectator'
                        ? watchedSpecPlayer?.name ??
                          specRemotePlayer ??
                          (run.tournamentId || run.roomCode ? 'Waiting for stream…' : 'Auto Preview')
                        : effectivePlayerName}
                    </span>
                  </div>

                  <img
                    src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
                    alt="Erovoutika"
                    className="h-7 w-auto shrink-0 object-contain sm:h-8"
                  />

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`hidden rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide sm:inline ${
                        !revealAllNow && activeVisionMode === 'total-blackout'
                          ? 'border border-rose-400/40 bg-rose-500/15 text-amber-200'
                          : activeVisionMode === 'blind' && !revealAllNow
                            ? 'bg-cyan-500/15 text-cyan-300'
                            : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {revealAllNow
                        ? 'GOD'
                        : activeVisionMode === 'total-blackout'
                          ? 'TOTAL BLACKOUT'
                          : activeVisionMode === 'blind'
                            ? 'BLACKOUT'
                            : 'SPOTLIGHT'}{' '}
                      · {mazeMeta.cols}×{mazeMeta.rows}
                    </span>
                    {(() => {
                      const isTournRun = run.kind === 'tournament';
                      const limitMs = isTournRun
                        ? getMazeDifficultyTimeLimitMs(mazeMeta.difficulty)
                        : null;
                      const remainingMs =
                        limitMs !== null ? Math.max(0, limitMs - (stats?.elapsedMs ?? 0)) : null;
                      const lowTime = remainingMs !== null && remainingMs < 30_000;
                      return (
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-sm font-bold leading-none tabular-nums sm:text-base ${
                            lowTime
                              ? 'animate-pulse text-rose-400'
                              : remainingMs !== null
                                ? 'text-[#F59E0B]'
                                : 'text-[#F05A1A]'
                          }`}
                          title={remainingMs !== null ? 'Tournament time remaining' : 'Elapsed time'}
                        >
                          {remainingMs !== null && (
                            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{fmtTime(remainingMs !== null ? remainingMs : (stats?.elapsedMs ?? 0))}</span>
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {/* Desktop / Spectator Row 2: Compact SoccerBot-style Arena Action Toolbar */}
                <div className="flex items-center justify-between gap-2 overflow-x-auto border-t border-white/[0.07] bg-[#060D19] px-2.5 py-1.5 sm:px-4">
                  {/* Left: Controller Status Pill */}
                  <div className="flex shrink-0 items-center gap-1.5">
                    {run.kind !== 'spectator' ? (
                      <button
                        type="button"
                        onClick={() => setShowQr(true)}
                        title={
                          phone.connected
                            ? 'Phone Controller Connected — Click to manage Phone QR'
                            : usingThisPhone
                              ? 'Playing on this phone with touch controls — Click to pair external phone'
                              : 'Keyboard Active — Click to connect Phone Controller via QR'
                        }
                        className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 font-mono text-[10px] font-bold whitespace-nowrap transition-colors ${
                          phone.connected || usingThisPhone
                            ? 'border-emerald-400/55 bg-emerald-500/18 text-emerald-300 hover:bg-emerald-500/28'
                            : 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            phone.connected || usingThisPhone ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        <span className="hidden lg:inline">
                          {phone.connected
                            ? 'Controller Connected · Phone'
                            : usingThisPhone
                              ? 'Controller Connected · Touch'
                              : 'Controller Connected · Keyboard'}
                        </span>
                        <span className="lg:hidden">
                          {phone.connected ? 'Phone OK' : usingThisPhone ? 'Touch OK' : 'Keyboard'}
                        </span>
                      </button>
                    ) : (() => {
                      const isRealRoom = Boolean(run.tournamentId || run.roomCode);
                      const watchedName = watchedSpecPlayer?.name ?? specRemotePlayer;
                      const isFinished =
                        watchedSpecPlayer?.runStatus === 'FINISHED' ||
                        activePlaySpecSnap?.phase === 'FINISHED';
                      const isDq = watchedSpecPlayer?.runStatus === 'DQ';
                      const pillTone = isDq
                        ? 'border-rose-400/45 bg-rose-500/15 text-rose-200'
                        : isFinished && isRealRoom
                          ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                          : 'border-cyan-400/40 bg-cyan-500/12 text-cyan-200';
                      const badgeText = isRealRoom
                        ? isDq && watchedName
                          ? `DQ · ${watchedName}`
                          : isFinished && watchedName
                            ? `Finished · ${watchedName}`
                            : watchedName
                              ? `Live · ${watchedName}${viewerCount > 0 ? ` (${viewerCount})` : ''}`
                              : relayStatus === 'connecting'
                                ? `Connecting ${run.roomCode ?? ''}…`
                                : 'Waiting for stream…'
                        : 'Spectator Autopilot';
                      return (
                        <span
                          className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[10px] font-bold whitespace-nowrap ${pillTone}`}
                        >
                          <Eye className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{badgeText}</span>
                        </span>
                      );
                    })()}

                    {run.kind === 'pvp' && (
                      <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-cyan-500/30 bg-[#020408] px-2 font-mono text-[10px] whitespace-nowrap text-cyan-300">
                        <span>vs {opponentFresh ? opponentLive.name : run.opponent}</span>
                        {opponentFresh && (
                          <span className={opponentLive.finished ? 'font-bold text-emerald-400' : 'text-slate-300'}>
                            {opponentLive.finished ? 'FINISHED' : `${opponentLive.mappedPct}%`}
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  {/* Right: Read-only controls for spectator; full controls for players */}
                  <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
                    {(run.kind === 'practice' || (run.kind === 'tournament' && !mgmtPaused)) && (
                      <button
                        type="button"
                        onClick={() => setPaused((v) => !v)}
                        title={
                          run.kind === 'tournament'
                            ? paused
                              ? 'Resume your maze run (P)'
                              : 'Pause only your maze run (does not pause other players)'
                            : paused
                              ? 'Resume (P)'
                              : 'Pause (P)'
                        }
                        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[#F05A1A] px-2.5 font-mono text-[10px] font-bold text-white transition-colors hover:bg-[#d94e12]"
                      >
                        {paused ? (
                          <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{paused ? 'Play' : 'Pause'}</span>
                      </button>
                    )}

                    {run.kind === 'tournament' && mgmtPaused && (
                      <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 font-mono text-[10px] font-bold text-amber-200">
                        <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Mgmt Paused</span>
                      </span>
                    )}

                    {run.kind === 'spectator' && specFinishKey && !showSpecResultsModal && (
                      <button
                        type="button"
                        onClick={() => setSpecResultsDismissedId(null)}
                        title="Show Official Tournament Results"
                        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-amber-400/55 bg-amber-500/15 px-2.5 font-mono text-[10px] font-bold text-amber-200 transition-colors hover:bg-amber-500/25"
                      >
                        <Trophy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Results</span>
                      </button>
                    )}

                    {run.kind === 'practice' && (
                      <button
                        type="button"
                        onClick={() => setConfirmAction('restart')}
                        title="Reset maze (R)"
                        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2 font-mono text-[10px] font-medium text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="hidden sm:inline">Reset</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={cycleCamera}
                      title="Cycle camera (C)"
                      className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2 font-mono text-[10px] font-medium text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                    >
                      <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{activeCam.short}</span>
                    </button>

                    {run.kind === 'spectator' && activePlaySpecSnap && activePlaySpecPlayers.length > 0 && (
                      <div className="relative flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => stepPlaySpecRoom(-1)}
                          aria-label="Previous player room"
                          title="Previous player room"
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0a1324] text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSpecRoomMenuOpen((v) => !v)}
                          title="Switch player room"
                          className="inline-flex h-7 max-w-[13rem] cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/12 px-2.5 font-mono text-[10px] font-bold text-cyan-200 transition-colors hover:bg-cyan-500/20"
                        >
                          <span className="truncate">
                            {(() => {
                              const idx = activePlaySpecPlayers.findIndex(
                                (pl) => pl.playerId === run.spectatorPlayerId,
                              );
                              const pl = idx >= 0 ? activePlaySpecPlayers[idx] : activePlaySpecPlayers[0];
                              const rCode =
                                pl.roomCode || getMazeSlotRoomCode(activePlaySpecSnap.tournamentId, pl.playerId);
                              return `${idx >= 0 ? idx + 1 : 1}/${activePlaySpecPlayers.length} · ${pl.name} · ${rCode}`;
                            })()}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => stepPlaySpecRoom(1)}
                          aria-label="Next player room"
                          title="Next player room"
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0a1324] text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white"
                        >
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        {specRoomMenuOpen && (
                          <div className="fixed left-3 top-[92px] z-[70] w-72 max-h-[60dvh] overflow-y-auto rounded-xl border border-white/15 bg-[#060D19] p-2 shadow-2xl">
                            <div className="mb-1.5 flex items-center justify-between px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                              <span>Rooms ({activePlaySpecPlayers.length})</span>
                              <button
                                type="button"
                                onClick={() => setSpecRoomMenuOpen(false)}
                                className="cursor-pointer text-slate-400 hover:text-white"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="space-y-1">
                              {activePlaySpecPlayers.map((pl, idx) => {
                                const rCode =
                                  pl.roomCode || getMazeSlotRoomCode(activePlaySpecSnap.tournamentId, pl.playerId);
                                const isCur = pl.playerId === run.spectatorPlayerId;
                                return (
                                  <button
                                    key={pl.playerId}
                                    type="button"
                                    onClick={() => watchTournamentPlayer(activePlaySpecSnap, pl, godView)}
                                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left font-mono text-[11px] transition-colors ${
                                      isCur
                                        ? 'border-cyan-400/70 bg-cyan-500/15 text-white'
                                        : 'border-white/10 bg-[#040914] text-slate-300 hover:border-cyan-400/40 hover:text-white'
                                    }`}
                                  >
                                    <span className="flex min-w-0 items-center gap-1.5">
                                      <span className="text-slate-500">#{idx + 1}</span>
                                      <span
                                        className="h-2 w-2 shrink-0 rounded-full"
                                        style={{ backgroundColor: pl.bodyColor || '#F05A1A' }}
                                      />
                                      <span className="truncate font-bold">{pl.name}</span>
                                    </span>
                                    <span className="shrink-0 rounded border border-white/10 bg-[#071122] px-1.5 py-0.5 text-[9px] font-bold text-cyan-200">
                                      {rCode}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {run.kind === 'spectator' && (
                      <button
                        type="button"
                        onClick={() => toggleGod(!godView)}
                        className={`inline-flex h-7 shrink-0 cursor-pointer items-center rounded-lg border px-2 font-mono text-[10px] font-semibold transition-colors ${
                          godView
                            ? 'border-[#F05A1A] bg-[#F05A1A] text-white'
                            : 'border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        {godView ? 'God View' : 'Player POV'}
                      </button>
                    )}

                    {run.kind !== 'spectator' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowGameMenuModal(false);
                          setShowControlsModal(true);
                        }}
                        title="Configure Controllers & Boost Mode"
                        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2 font-mono text-[10px] font-medium text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                      >
                        <Gamepad2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Controls</span>
                      </button>
                    )}

                    {run.kind !== 'spectator' && (
                      <button
                        type="button"
                        onClick={() => setShowQr(true)}
                        title="Connect Phone Controller via QR"
                        className={`relative inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 font-mono text-[10px] font-medium transition-colors ${
                          phone.connected
                            ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/22'
                            : 'border-white/[0.12] bg-white/[0.04] text-slate-200 hover:border-white/25 hover:bg-white/[0.09] hover:text-white'
                        }`}
                      >
                        <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="hidden md:inline">Phone QR</span>
                      </button>
                    )}

                    {run.kind !== 'spectator' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowControlsModal(false);
                          setShowGameMenuModal(true);
                        }}
                        title="Game Options & Settings"
                        className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 font-mono text-[10px] font-semibold transition-colors ${
                          showGameMenuModal
                            ? 'border-[#F05A1A]/60 bg-[#F05A1A]/15 text-[#fdba74]'
                            : 'border-white/[0.12] bg-white/[0.04] text-slate-200 hover:border-white/25 hover:bg-white/[0.09] hover:text-white'
                        }`}
                      >
                        <Settings className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Options</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setOpts((o) => ({ ...o, soundFx: !o.soundFx }))}
                      aria-label={opts.soundFx ? 'Mute sound' : 'Unmute sound'}
                      title={opts.soundFx ? 'Mute Sound FX' : 'Unmute Sound FX'}
                      className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] transition-colors hover:border-white/25 hover:bg-white/[0.09]"
                    >
                      {opts.soundFx ? (
                        <Volume2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void toggleFullscreen()}
                      aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                      title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Arena'}
                      className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Floating Left / Right Spectator Camera Switcher Arrows on 3D viewport edges */}
          {run.kind === 'spectator' && activePlaySpecSnap && activePlaySpecPlayers.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => stepPlaySpecRoom(-1)}
                aria-label="Previous player camera"
                title="Previous player camera"
                className="fixed left-3 top-1/2 z-30 inline-flex h-12 w-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#050a14]/80 text-white shadow-xl transition-all hover:border-cyan-400/70 hover:bg-[#081326] hover:text-cyan-200 active:scale-95"
              >
                <ChevronLeft className="h-6 w-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => stepPlaySpecRoom(1)}
                aria-label="Next player camera"
                title="Next player camera"
                className="fixed right-3 top-1/2 z-30 inline-flex h-12 w-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#050a14]/80 text-white shadow-xl transition-all hover:border-cyan-400/70 hover:bg-[#081326] hover:text-cyan-200 active:scale-95"
              >
                <ChevronRight className="h-6 w-6" aria-hidden="true" />
              </button>
            </>
          )}

          {/* top-right minimap (floating control-style & boost-mode pills moved to Controllers Modal) */}
          <div
            className={`absolute z-20 flex flex-col items-end gap-1.5 ${
              isCompactMobileHud ? 'top-[48px]' : 'top-[94px] sm:top-[96px]'
            } ${
              touchMode === 'erovoutika' && run.kind !== 'spectator' && !paused && !mgmtPaused && !runOutcome
                ? 'right-[108px] sm:right-[142px] [@media(pointer:fine)]:right-4'
                : 'right-[max(0.5rem,env(safe-area-inset-right))] sm:right-4'
            }`}
          >
            {hudWithRivals && (
              <BlindMinimap
                data={hudWithRivals}
                revealAll={revealAllNow}
                visionMode={activeVisionMode}
                onOpen={() => setShowMap(true)}
              />
            )}
          </div>

          {/* unified bottom telemetry & boost cockpit deck */}
          <div
            className={`pointer-events-none fixed z-20 flex justify-center [@media(pointer:fine)]:inset-x-4 [@media(pointer:fine)]:bottom-3 ${
              touchMode === 'erovoutika' && run.kind !== 'spectator' && !paused && !runOutcome
                ? 'inset-x-[108px] bottom-[calc(env(safe-area-inset-bottom)+0.35rem)] sm:inset-x-[142px] sm:bottom-[calc(env(safe-area-inset-bottom)+0.5rem)]'
                : run.kind !== 'spectator' && !paused && !runOutcome
                  ? 'inset-x-[136px] bottom-1 sm:inset-x-[168px] sm:bottom-[calc(env(safe-area-inset-bottom)+0.5rem)]'
                  : 'inset-x-2 bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] sm:inset-x-[168px]'
            }`}
          >
            <div
              className={`${card} pointer-events-auto flex w-full flex-col ${
                isCompactMobileHud ? 'max-w-[26rem] gap-0.5 px-2.5 py-1' : 'max-w-[33rem] gap-1 px-2.5 py-1.5'
              }`}
            >
              {/* Row 1: Ultra-compact Boost Bar (+ Desktop Speed Tier Pills; hidden on mobile since mobile thumb controls & Controllers Modal handle speed) */}
              <div className="flex items-center gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <Zap
                    aria-hidden="true"
                    className={`h-3 w-3 shrink-0 ${boostingUi ? 'fill-amber-300 text-amber-200' : 'fill-amber-400/25 text-amber-400'}`}
                  />
                  <div className="relative h-2 min-w-[3.5rem] flex-1 overflow-hidden rounded-full border border-white/10 bg-[#020408]">
                    <div
                      ref={boostFillRef}
                      className="h-full rounded-full"
                      style={{
                        width: '100%',
                        background: 'linear-gradient(90deg, #f59e0b, #10b981)',
                      }}
                    />
                  </div>
                  <span
                    ref={boostTextRef}
                    className="w-9 shrink-0 text-right font-mono text-[10px] font-extrabold tabular-nums text-slate-200"
                  >
                    100%
                  </span>
                </div>
              </div>

              {/* Row 2: 5 Compact Sensor Bars (green full line when clear; yellow -> orange -> red when wall detected) */}
              <div className="grid grid-cols-5 gap-1.5">
                {BLIND_ALERT_ORDER.map((id) => {
                  const s = sensors.find((x) => x.id === id);
                  const cm = s?.distanceCm ?? null;
                  const fillPct =
                    cm === null
                      ? 100
                      : Math.max(20, Math.min(100, Math.round(100 - (cm / Math.max(20, activeSensorRangeCm)) * 80)));
                  const col = sensorColor(cm);
                  return (
                    <div key={id} className="min-w-0">
                      <div className="flex items-baseline justify-between gap-0.5 font-mono text-[9px] leading-tight">
                        <span className="font-semibold text-slate-400">{id}</span>
                        <span className="truncate font-bold tabular-nums" style={{ color: col }}>
                          {cm === null ? 'OK' : `${Math.round(cm)}cm`}
                        </span>
                      </div>
                      <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full transition-[width] duration-100"
                          style={{ width: `${fillPct}%`, backgroundColor: col }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* mobile controls (coarse pointer / touch viewports only) */}
          {run.kind !== 'spectator' &&
            !paused &&
            !mgmtPaused &&
            !runOutcome &&
            !showControlsModal &&
            !showGameMenuModal && (
              <div
                className={`pointer-events-none fixed inset-0 z-20 [@media(pointer:fine)]:hidden ${
                  isCompactMobileHud ? 'pt-[44px]' : 'pt-[88px]'
                }`}
                style={{
                  paddingBottom: 'env(safe-area-inset-bottom)',
                  paddingLeft: 'env(safe-area-inset-left)',
                  paddingRight: 'env(safe-area-inset-right)',
                }}
              >
                {touchMode === 'erovoutika' ? (
                  <div className="pointer-events-none flex h-full w-full items-stretch justify-between">
                    <div className="pointer-events-auto h-full">
                      <ErovoutikaThrottleWing
                        speedLevel={opts.speedLevel}
                        onThrottleChange={handleEroThrottle}
                        onSpeedChange={handleMobileSpeed}
                        onStop={handleMobileStop}
                      />
                    </div>
                    <div className="pointer-events-auto h-full">
                      <ErovoutikaSteerWing
                        boosting={boostingUi}
                        boostMode={boostMode}
                        boostEnergy={boostEnergyUi}
                        onTurnChange={handleEroTurn}
                        onBoostChange={handleMobileBoost}
                      />
                    </div>
                  </div>
                ) : touchMode === 'dpad' ? (
                  <MobileDpadControls
                    boosting={boostingUi}
                    boostMode={boostMode}
                    boostEnergy={boostEnergyUi}
                    speedLevel={opts.speedLevel}
                    onThrottleChange={handleEroThrottle}
                    onTurnChange={handleEroTurn}
                    onBoostChange={handleMobileBoost}
                    onSpeedChange={handleMobileSpeed}
                    onStop={handleMobileStop}
                  />
                ) : (
                  <div
                    className={`pointer-events-none h-full w-full ${
                      hasTouchedJoystick
                        ? '[&_[role="application"]>span]:hidden'
                        : '[&_[role="application"]>span]:opacity-40'
                    }`}
                  >
                    <MobileJoystick
                      darkMode
                      speedLevel={opts.speedLevel}
                      boostMode={boostMode}
                      boosting={boostingUi}
                      boostEnergy={boostEnergyUi}
                      onChange={handleJoystickChange}
                      onSpeedChange={handleMobileSpeed}
                      onStop={handleMobileStop}
                      onBoostChange={handleMobileBoost}
                    />
                  </div>
                )}
              </div>
            )}

          {/* Mobile Always-Landscape Prompt */}
          {isMobileTouch && isPortrait && !paused && !runOutcome && (
            <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#020408]/95 px-6 text-center">
              <div className="rounded-full border border-cyan-400/40 bg-cyan-500/12 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-cyan-300">
                Landscape Required
              </div>
              <h2 className="font-display text-xl font-bold text-white">Rotate your phone sideways</h2>
              <p className="max-w-xs text-xs leading-relaxed text-slate-400">
                Ero-MazeBot runs in fullscreen landscape mode for better control visibility.
              </p>
              <button
                type="button"
                onClick={() => void requestLandscapeFullscreen()}
                className={`${btnPrimary} min-h-[48px] gap-2 px-6`}
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
                <span>Continue Fullscreen</span>
              </button>
            </div>
          )}

          {/* Mobile Center Resume Fullscreen Button (if player exits native fullscreen) */}
          {isMobileTouch &&
            !isPortrait &&
            supportsNativeFs &&
            !isFullscreen &&
            !paused &&
            !runOutcome &&
            readyStage === 'live' && (
              <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => void requestLandscapeFullscreen()}
                  className="pointer-events-auto inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border border-[#F05A1A]/75 bg-[#040914]/95 px-5 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-white shadow-[0_10px_32px_rgba(0,0,0,0.85)] transition-colors hover:bg-[#F05A1A]"
                >
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  <span>Continue Fullscreen</span>
                </button>
              </div>
            )}
        </>
      )}

      {hudWithRivals && (
        <FullMapModal
          data={hudWithRivals}
          revealAll={revealAllNow}
          visionMode={activeVisionMode}
          open={showMap && screen === 'play'}
          onClose={closeMap}
        />
      )}

      {paused && !mgmtPaused && screen === 'play' && !runOutcome && (run?.kind === 'practice' || run?.kind === 'tournament') && (
        <Overlay title={run?.kind === 'tournament' ? 'Run Paused (Only Your Room)' : 'Paused'}>
          <button type="button" className={btnPrimary} onClick={() => setPaused(false)}>Resume</button>
          {run?.kind === 'practice' && (
            <>
              <button type="button" className={btnGhost} onClick={() => setConfirmAction('restart')}>Restart Maze</button>
              <button type="button" className={btnGhost} onClick={newMaze}>New Random Maze</button>
            </>
          )}
          <button type="button" className={btnGhost} onClick={() => setShowOptions(true)}>Options &amp; Car Color</button>
          {run?.kind === 'practice' && (
            <button type="button" className={btnGhost} onClick={() => setConfirmAction('end')}>End Run &amp; View Path</button>
          )}
          <button type="button" className={btnGhost} onClick={() => setConfirmAction('leave')}>Exit to Menu</button>
        </Overlay>
      )}

      {/* Spectator Official Tournament Results Modal (auto-shown when tournament finishes) */}
      {showSpecResultsModal && activePlaySpecSnap && (() => {
        const winner =
          activePlaySpecPlayers.find((pl) => pl.runStatus !== 'DQ') ??
          activePlaySpecPlayers[0] ??
          null;
        const winnerSummary = winner
          ? winner.clearTimeMs !== null && !winner.timedOut
            ? `Cleared in ${fmtTime(winner.clearTimeMs)}`
            : typeof winner.distanceToFinishM === 'number'
              ? `TIME'S UP · ${winner.distanceToFinishM.toFixed(2)} m left`
              : `${winner.mappedPct}% mapped`
          : 'No recorded finishers';
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#020408]/88 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Official Tournament Results"
          >
            <div className="flex max-h-[88dvh] w-full max-w-2xl flex-col gap-4 overflow-hidden rounded-2xl border border-amber-400/45 bg-[#060D19] p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/12 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    <Trophy className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Official Tournament Results</span>
                  </div>
                  <h2 className="mt-1.5 truncate font-display text-xl font-bold text-white">
                    {activePlaySpecSnap.eventName || activePlaySpecSnap.tournamentId}
                  </h2>
                  <p className="font-mono text-[11px] text-slate-400">
                    Code {getMazeTournamentShortCode(activePlaySpecSnap)} · {activePlaySpecPlayers.length} player{activePlaySpecPlayers.length === 1 ? '' : 's'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSpecResultsDismissedId(specFinishKey)}
                  aria-label="Close Official Tournament Results"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {winner && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/55 bg-amber-500/12 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="text-lg leading-none" aria-hidden="true">👑</span>
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        Champion
                      </div>
                      <div className="truncate font-display text-lg font-bold text-white">
                        Champion: {winner.name}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-lg border border-amber-400/40 bg-[#040914] px-3 py-1.5 font-mono text-xs font-bold tabular-nums text-amber-200">
                    {winnerSummary}
                  </div>
                </div>
              )}

              <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-white/10 bg-[#040914]">
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="sticky top-0 bg-[#081224] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Rank</th>
                      <th className="px-3 py-2.5">Player</th>
                      <th className="px-3 py-2.5 text-right">Mapped</th>
                      <th className="px-3 py-2.5 text-right">Result</th>
                      <th className="px-3 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {activePlaySpecPlayers.map((pl, idx) => {
                      const isChampion = winner !== null && pl.playerId === winner.playerId && pl.runStatus !== 'DQ';
                      const isDq = pl.runStatus === 'DQ';
                      const isCleared = !isDq && pl.clearTimeMs !== null && !pl.timedOut;
                      const resultText = isDq
                        ? 'Disqualified'
                        : isCleared && pl.clearTimeMs !== null
                          ? `Cleared ${fmtTime(pl.clearTimeMs)}`
                          : `TIME'S UP${
                              typeof pl.distanceToFinishM === 'number'
                                ? ` · ${pl.distanceToFinishM.toFixed(2)} m left`
                                : ''
                            }`;
                      const badgeLabel = isChampion
                        ? 'CHAMPION'
                        : isDq
                          ? 'DQ'
                          : isCleared
                            ? 'CLEARED'
                            : "TIME'S UP";
                      const badgeClass = isChampion
                        ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                        : isDq
                          ? 'border-rose-400/50 bg-rose-500/15 text-rose-300'
                          : isCleared
                            ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                            : 'border-slate-500/40 bg-slate-500/15 text-slate-300';
                      return (
                        <tr
                          key={pl.playerId}
                          className={isChampion ? 'bg-amber-500/[0.07]' : 'hover:bg-white/[0.02]'}
                        >
                          <td className="px-3 py-2.5 font-bold tabular-nums text-slate-300">
                            #{idx + 1}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: pl.bodyColor || '#F05A1A' }}
                              />
                              <span className="truncate font-semibold text-white">{pl.name}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-300">
                            {pl.mappedPct}%
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-200">
                            {resultText}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <span
                              className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${badgeClass}`}
                            >
                              {badgeLabel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setSpecResultsDismissedId(specFinishKey)}
                  className={`${btnGhost} px-4`}
                >
                  Close Overlay
                </button>
                <button
                  type="button"
                  onClick={() => toMenu('spectator')}
                  className={`${btnPrimary} px-4`}
                >
                  Back to Tournament Cameras
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Management Pause Freeze Overlay */}
      {/* Mandatory Tournament Controller Disconnect / Reconnect QR Modal (Ero-MazeBot — responsive landscape 2-col, zero clipping, zero backdrop-blur) */}
      {mazeControllerReconnectQrOpen && shouldRequireMazeControllerReconnectQr && (
        <div
          className="fixed inset-0 z-[55] flex items-center justify-center bg-[#020408]/88 p-3 sm:p-5"
          role="alertdialog"
          aria-modal="true"
          aria-label="Connect Phone Controller to Continue"
        >
          <div className="flex max-h-[calc(100dvh-24px)] w-full max-w-[340px] flex-col items-center gap-3 overflow-y-auto rounded-2xl border-2 border-[#F59E0B]/75 bg-[#060D19] p-4 text-center shadow-2xl sm:max-w-[540px] sm:flex-row sm:items-center sm:gap-5 sm:p-5 sm:text-left">
            <div className="flex shrink-0 flex-col items-center gap-2">
              {phone.qr ? (
                <div className="rounded-xl bg-white p-2 shadow-lg">
                  <img
                    src={phone.qr}
                    alt="Phone Controller Reconnect QR"
                    className="h-[clamp(124px,28dvh,168px)] w-[clamp(124px,28dvh,168px)] object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-[clamp(124px,28dvh,168px)] w-[clamp(124px,28dvh,168px)] items-center justify-center rounded-xl border border-dashed border-white/15 bg-slate-900 font-mono text-[11px] text-slate-400">
                  {phone.error ?? 'Generating QR…'}
                </div>
              )}
              {phone.code && (
                <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-slate-900/90 px-2.5 py-1.5 font-mono text-[11px]">
                  <span className="font-bold uppercase text-slate-400">Room</span>
                  <span className="text-sm font-extrabold tracking-widest text-[#F05A1A]">
                    {phone.code}
                  </span>
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col items-center gap-2.5 sm:items-start">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/60 bg-rose-500/20 px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-rose-200">
                <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
                {hadMazeTournPhoneRef.current ? 'Controller Disconnected' : 'Controller Required'}
              </span>
              <h2 className="font-display text-xl font-extrabold leading-tight tracking-tight text-white sm:text-2xl">
                Connect Controller to Continue
              </h2>
              <p className="font-mono text-[11px] leading-relaxed text-slate-300">
                {hadMazeTournPhoneRef.current
                  ? 'Your phone controller disconnected. Scan the QR or copy the link to reconnect before continuing.'
                  : 'Scan the QR or copy the link with your phone controller to connect before continuing this tournament.'}
              </p>
              {phone.url && (
                <button
                  type="button"
                  onClick={() => copyText(phone.url)}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 py-2 font-mono text-xs font-extrabold text-sky-200 transition-colors hover:bg-sky-500/25"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Phone Controller Link
                </button>
              )}
              <p className="font-mono text-[10px] text-slate-400">
                Closes automatically once your phone controller connects.
              </p>
            </div>
          </div>
        </div>
      )}

      {mgmtPaused && screen === 'play' && !runOutcome && !removedFromTourn && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020408]/88 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-label="Tournament Paused by Management"
        >
          <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border-2 border-[#F59E0B]/70 bg-[#060D19] px-6 py-6 text-center shadow-2xl">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#F59E0B]">
              <Pause className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Tournament Paused by Management
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Your robot and timer are frozen. Stand by for Management to resume the heat.
            </p>
            {(phone.connected || usingThisPhone) && (
              <span className="rounded-full border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#fde68a]">
                {phone.connected ? 'Phone Controller Synced · PAUSED' : 'Touch Controls Frozen'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Dismissible Management Notification Banner */}
      {mgmtNotice && !removedFromTourn && (
        <div className="pointer-events-none fixed inset-x-0 top-[96px] z-50 flex justify-center px-3">
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border px-4 py-3 shadow-2xl ${
              mgmtNotice.tone === 'danger'
                ? 'border-[#EF4444]/70 bg-[#1a090b] text-red-100'
                : mgmtNotice.tone === 'warn'
                  ? 'border-[#F59E0B]/70 bg-[#1a1306] text-amber-100'
                  : 'border-[#06B6D4]/70 bg-[#06151c] text-cyan-100'
            }`}
          >
            <AlertTriangle
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                mgmtNotice.tone === 'danger'
                  ? 'text-[#EF4444]'
                  : mgmtNotice.tone === 'warn'
                    ? 'text-[#F59E0B]'
                    : 'text-[#06B6D4]'
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-bold leading-tight text-white">
                {mgmtNotice.title}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-200">{mgmtNotice.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setMgmtNotice(null)}
              aria-label="Dismiss notification"
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Removed from Tournament Overlay */}
      {removedFromTourn && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#020408]/92 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-label="Removed from Tournament"
        >
          <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border-2 border-[#EF4444]/70 bg-[#060D19] px-6 py-6 text-center shadow-2xl">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#EF4444]/50 bg-[#EF4444]/15 text-[#EF4444]">
              <LogOut className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="font-display text-xl font-bold text-white">
              {removedFromTourn.title || 'Removed from Tournament'}
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              {removedFromTourn.message || 'You were removed from this tournament by Management.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setRemovedFromTourn(null);
                setMgmtNotice(null);
                setShowControlsModal(false);
                setShowGameMenuModal(false);
                setActiveTournId('');
                setTournSnapshot(null);
                setTournJoined(false);
                setUsingThisPhone(false);
                setScreen('menu');
                setMenuView('tournament');
                setRun(null);
                setPaused(false);
                setRunOutcome(null);
                loadPreview();
              }}
              className={`${btnPrimary} mt-1 min-h-[42px] w-full`}
            >
              Back to Tournaments
            </button>
          </div>
        </div>
      )}

      {/* Dedicated Controllers Modal (zero backdrop-blur, zero violet/lavender) */}
      {showControlsModal && screen === 'play' && run && run.kind !== 'spectator' && (() => {
        const isPractice = run.kind === 'practice';
        const policy = run.kind === 'tournament' ? (tournSnapshot?.controlPolicy ?? 'any') : 'any';
        const schemes: Array<{
          id: TouchControlMode;
          title: string;
          desc: string;
          locked: boolean;
        }> = [
          {
            id: 'joystick',
            title: 'Joystick',
            desc: '360° analog thumbstick',
            locked: policy === 'erovoutika',
          },
          {
            id: 'erovoutika',
            title: 'Erovoutika',
            desc: 'Split throttle + steering wings',
            locked: policy === 'joystick',
          },
          {
            id: 'dpad',
            title: 'D-Pad',
            desc: '4-way directional pad',
            locked: policy === 'joystick' || policy === 'erovoutika',
          },
        ];
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#020408]/85 p-3"
            onClick={() => setShowControlsModal(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Controllers"
          >
            <div
              className="flex max-h-[90dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-2xl border border-white/15 bg-[#060D19] p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Gamepad2 className="h-4 w-4 shrink-0 text-[#F05A1A]" aria-hidden="true" />
                  <h2 className="font-['Space_Grotesk'] text-base font-bold text-white">Controllers</h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                      isPractice
                        ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                        : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isPractice ? 'bg-amber-400' : 'animate-pulse bg-emerald-400'
                      }`}
                    />
                    <span>{isPractice ? 'Paused' : 'Live match · timer running'}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowControlsModal(false)}
                  aria-label="Close Controllers"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {schemes.map((s) => {
                  const active = touchMode === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={s.locked}
                      onClick={() => setTouchMode(s.id)}
                      aria-pressed={active}
                      className={`flex min-h-[78px] flex-col justify-between rounded-xl border p-2.5 text-left transition-colors ${
                        s.locked
                          ? 'cursor-not-allowed border-white/10 bg-[#040914]/70 opacity-55'
                          : active
                            ? 'cursor-pointer border-[#F05A1A] bg-[#F05A1A]/15 text-white'
                            : 'cursor-pointer border-white/15 bg-[#040914] text-slate-200 hover:border-white/30 hover:bg-[#0a1324]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-['Space_Grotesk'] text-xs font-bold text-white">{s.title}</span>
                        {s.locked ? (
                          <Lock className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
                        ) : active ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#F05A1A]" aria-hidden="true" />
                        ) : null}
                      </div>
                      <p className="mt-1 text-[10px] leading-snug text-slate-400">{s.desc}</p>
                      {s.locked && (
                        <span className="mt-1.5 inline-flex w-fit items-center rounded border border-amber-400/40 bg-amber-500/12 px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase tracking-wide text-amber-200">
                          Locked by Management
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#040914] p-2.5">
                <div>
                  <span className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Boost Mode
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {(['hold', 'toggle'] as const).map((mode) => {
                      const active = boostMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setBoostMode(mode)}
                          aria-pressed={active}
                          className={`min-h-[36px] cursor-pointer rounded-lg border font-mono text-[10px] font-extrabold uppercase transition-colors ${
                            active
                              ? 'border-amber-400 bg-amber-400 text-slate-950'
                              : 'border-white/10 bg-[#071122] text-slate-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          {mode}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {!isMobileTouch && (
                <div className="rounded-xl border border-white/10 bg-[#040914] p-2.5">
                  <span className="mb-2 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    PC Keyboard Controls
                  </span>
                  <PcKeyMountPanel showAnchor={false} showP2={false} showCameraPause />
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowControlsModal(false)}
                className={`${btnPrimary} min-h-[42px] w-full text-xs font-bold`}
              >
                {isPractice ? 'Resume Driving' : 'Done'}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Unified AAA Tabbed In-Game Options Modal (matches Soccer & Sumo; speed slider kept hidden on MazeBot!) */}
      {showGameMenuModal && screen === 'play' && run && run.kind !== 'spectator' && (
        <GameSettingsMenuModal
          open={showGameMenuModal}
          isPaused={run.kind === 'practice' || paused}
          gameTitle="Ero-MazeBot"
          modeLabel="Maze Options"
          onChangeMode={() => {
            setShowGameMenuModal(false);
            setShowOptions(true);
          }}
          cameraLabel={activeCam.short}
          soundOn={opts.soundFx}
          isFullscreen={isFullscreen}
          showPhoneQr
          showRestart={run.kind === 'practice'}
          restartLabel="Restart Run"
          teamName={name}
          teamNameLabel="Player / Team Name"
          onTeamNameChange={(nextName) => {
            const clean = nextName.slice(0, 14);
            setName(clean);
            try {
              localStorage.setItem(NAME_KEY, clean);
            } catch {
              // ignore storage errors
            }
          }}
          bodyColorHex={opts.bodyColor ?? DEFAULT_CHASSIS_BLACK}
          onBodyColorChange={(hex) => setOpts((o) => ({ ...o, bodyColor: hex }))}
          onResume={() => {
            setShowGameMenuModal(false);
            if (paused) setPaused(false);
          }}
          onControllers={() => {
            setShowGameMenuModal(false);
            setShowControlsModal(true);
          }}
          onCycleCamera={cycleCamera}
          onToggleSound={() => setOpts((o) => ({ ...o, soundFx: !o.soundFx }))}
          onToggleFullscreen={() => void toggleFullscreen()}
          onPhoneQr={() => {
            setShowGameMenuModal(false);
            setShowQr(true);
          }}
          onRestart={() => {
            setShowGameMenuModal(false);
            setConfirmAction('restart');
          }}
          onExit={() => {
            setShowGameMenuModal(false);
            setConfirmAction('leave');
          }}
        />
      )}

      {/* Confirmation Dialog (Restart / End Run / Leave) */}
      {confirmAction && screen === 'play' && (
        <Modal
          title={
            confirmAction === 'restart'
              ? 'Restart Maze?'
              : confirmAction === 'end'
                ? 'End Run & View Path?'
                : 'Leave This Run?'
          }
          onClose={() => setConfirmAction(null)}
        >
          <p className="text-sm leading-relaxed text-slate-300">
            {confirmAction === 'restart'
              ? 'Your current maze progress, trail, and timer will be reset.'
              : confirmAction === 'end'
                ? 'Stop driving now and reveal your full maze layout and explored path.'
                : 'Are you sure you want to leave this run?'}
          </p>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className={`${btnGhost} min-h-[40px] flex-1 text-xs`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const action = confirmAction;
                setConfirmAction(null);
                setShowControlsModal(false);
                setShowGameMenuModal(false);
                if (action === 'restart') {
                  resetSame();
                } else if (action === 'end') {
                  endRunAndViewPath();
                } else {
                  if (run?.kind === 'tournament') backToTournamentLobby();
                  else toMenu();
                }
              }}
              className={`inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center rounded-lg px-4 text-xs font-bold text-white transition-colors ${
                confirmAction === 'leave' || confirmAction === 'restart'
                  ? 'bg-[#EF4444] hover:bg-[#dc2626]'
                  : 'bg-[#F05A1A] hover:bg-[#d94e12]'
              }`}
            >
              {confirmAction === 'restart'
                ? 'Confirm Restart'
                : confirmAction === 'end'
                  ? 'Confirm End Run'
                  : 'Confirm Leave'}
            </button>
          </div>
        </Modal>
      )}

      {screen === 'play' && run && run.kind !== 'spectator' && (
        <MatchBroadcastOverlay
          phase={broadcast.phase}
          gameType="mazebot"
          stakes={broadcast.stakes}
          homeName={effectivePlayerName}
          outcome={broadcast.outcome}
          outcomeSubtitle={broadcast.outcomeSubtitle}
          scoreText={stats ? fmtTime(stats.elapsedMs) : undefined}
          highlightProgress={broadcast.highlightProgress}
          onSkipHighlight={broadcast.skipHighlight}
        />
      )}

      {runOutcome && screen === 'play' && !pendingFinishModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#020408]/85 p-3" role="dialog" aria-modal="true" aria-label={runOutcome.title}>
          <div className="flex max-h-[92dvh] w-full max-w-[740px] flex-col gap-3 overflow-y-auto rounded-xl border border-white/10 bg-[#060D19] p-4 shadow-2xl">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold tracking-widest ${
                    runOutcome.status === 'win'
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                      : runOutcome.status === 'lose'
                        ? 'border-rose-400/40 bg-rose-500/15 text-rose-300'
                        : runOutcome.timedOut
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                          : 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {runOutcome.status === 'win'
                    ? 'VICTORY'
                    : runOutcome.status === 'lose'
                      ? 'DEFEAT'
                      : runOutcome.timedOut
                        ? "TIME'S UP!"
                        : 'RUN ENDED'}
                </span>
                <h2 className="font-['Space_Grotesk'] text-xl font-semibold text-white">{runOutcome.title}</h2>
              </div>
              {runOutcome.timedOut && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/45 bg-amber-500/12 px-3 py-2">
                  <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-amber-200">
                    <Clock className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <span>TIME&apos;S UP!</span>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-emerald-300">
                    {(() => {
                      const dist =
                        typeof runOutcome.remainingDistanceM === 'number' &&
                        Number.isFinite(runOutcome.remainingDistanceM)
                          ? runOutcome.remainingDistanceM
                          : hud
                            ? computeShortestPathToFinish(hud.maze, hud.state.x, hud.state.z).distanceM
                            : null;
                      return dist !== null ? `${dist.toFixed(2)} m left to finish` : 'Time limit reached';
                    })()}
                  </span>
                </div>
              )}
              {runOutcome.subtitle && <p className="mt-1 text-xs leading-relaxed text-slate-400">{runOutcome.subtitle}</p>}
            </div>
            {hud && (
              <div className="shrink-0">
                <TrailHistoryMap
                  key={`${hud.maze.seed}-${Math.round(runOutcome.stats.elapsedMs)}-${runOutcome.status}`}
                  data={hud}
                  finished={runOutcome.status === 'win'}
                  elapsedMs={runOutcome.stats.elapsedMs}
                />
              </div>
            )}
            <dl className="grid shrink-0 grid-cols-2 gap-2 rounded-lg border border-white/[0.08] bg-[#040914]/70 px-3 py-2 font-mono sm:grid-cols-4">
              <div>
                <dt className="text-[10px] tracking-wider text-slate-400">Time</dt>
                <dd className="text-sm font-semibold tabular-nums text-white">{fmtTime(runOutcome.stats.elapsedMs)}</dd>
              </div>
              <div>
                <dt className="text-[10px] tracking-wider text-slate-400">Walls Mapped</dt>
                <dd className="text-sm font-semibold tabular-nums text-white">{`${mappedPct(runOutcome.stats)}%`}</dd>
              </div>
              <div>
                <dt className="text-[10px] tracking-wider text-slate-400">Wall Bumps</dt>
                <dd className="text-sm font-semibold tabular-nums text-white">{String(runOutcome.stats.wallBumps)}</dd>
              </div>
              {runOutcome.status === 'win' ? (
                <div>
                  <dt className="text-[10px] tracking-wider text-slate-400">Distance</dt>
                  <dd className="text-sm font-semibold tabular-nums text-white">{`${runOutcome.stats.distanceTraveledM.toFixed(1)} m`}</dd>
                </div>
              ) : (
                <div>
                  <dt className="text-[10px] tracking-wider text-emerald-400">To Finish</dt>
                  <dd className="text-sm font-semibold tabular-nums text-emerald-300">
                    {hud
                      ? `${computeShortestPathToFinish(hud.maze, hud.state.x, hud.state.z).distanceM.toFixed(2)} m`
                      : '—'}
                  </dd>
                </div>
              )}
            </dl>
            {(run?.kind === 'tournament' && run.tournamentId) || run?.kind === 'pvp' ? (
              <dl className="grid shrink-0 grid-cols-2 gap-x-6 gap-y-1 font-mono text-xs">
                {run?.kind === 'tournament' && run.tournamentId && <Stat k="Tournament" v={run.tournamentId} />}
                {run?.kind === 'pvp' && <Stat k="Opponent" v={opponentLive?.name ?? run.opponent ?? ''} />}
                {run?.kind === 'pvp' && opponentLive && (
                  <Stat
                    k="Result"
                    v={
                      opponentLive.finished
                        ? runOutcome.status !== 'win' || opponentLive.elapsedMs < runOutcome.stats.elapsedMs
                          ? `Opp ${fmtTime(opponentLive.elapsedMs)}`
                          : `YOU WIN (${fmtTime(opponentLive.elapsedMs)})`
                        : `Leading (${opponentLive.mappedPct}%)`
                    }
                  />
                )}
              </dl>
            ) : null}
            {run?.kind === 'pvp' && !opponentLive && runOutcome.status === 'win' && (
              <p className="text-xs text-slate-400">Share your clear time with your opponent.</p>
            )}
            {run?.kind === 'tournament' && runOutcome.status === 'win' && (
              <p className="text-xs text-emerald-300">Your clear time has been submitted to the live standings table.</p>
            )}
            {run?.kind === 'tournament' && runOutcome.timedOut && (
              <p className="text-xs text-amber-200">Your final position and remaining distance have been submitted to the live standings table.</p>
            )}
            <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-3">
              {run?.kind === 'tournament' ? (
                <>
                  <button
                    type="button"
                    className={`${btnPrimary} ${runOutcome.status === 'ended' && !runOutcome.timedOut ? '' : 'sm:col-span-2'}`}
                    onClick={backToTournamentLobby}
                  >
                    View Tournament Standings
                  </button>
                  {runOutcome.status === 'ended' && !runOutcome.timedOut && (
                    <button type="button" className={btnGhost} onClick={resetSame}>Replay Same Maze</button>
                  )}
                  <button type="button" className={btnGhost} onClick={() => toMenu('roles')}>Menu</button>
                </>
              ) : (
                <>
                  <button type="button" className={btnPrimary} onClick={newMaze}>New Random Maze</button>
                  <button type="button" className={btnGhost} onClick={replaySeed}>Replay Same Maze</button>
                  <button type="button" className={btnGhost} onClick={() => toMenu('roles')}>Menu</button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showOptions && (
        <OptionsModal
          opts={opts}
          setOpts={setOpts}
          playerName={name}
          onPlayerNameChange={(nextName) => {
            const clean = nextName.slice(0, 14);
            setName(clean);
            try {
              localStorage.setItem(NAME_KEY, clean);
            } catch {
              // ignore storage errors
            }
          }}
          hideVisionMode={menuView === 'tournament' || run?.kind === 'tournament'}
          onClose={() => setShowOptions(false)}
        />
      )}

      <PlayerHistoryModal
        open={showHistory}
        onClose={() => setShowHistory(false)}
        defaultGame="mazebot"
      />

      {/* SoccerBot-identical Tournament Selector Modal over the Role Screen (no backdrop-blur over WebGL) */}
      {tournModalOpen && screen === 'menu' && (() => {
        const activeMazeTournaments = discoveredTournaments.filter((d) => d.phase !== 'FINISHED');
        const myFinishedMazeTournaments = discoveredTournaments.filter((d) => {
          if (d.phase !== 'FINISHED') return false;
          if (
            hasPlayerJoinedTournament(
              'mazebot',
              {
                id: d.tournamentId,
                tournamentId: d.tournamentId,
                shortCode: d.shortCode,
                eventName: d.eventName,
              },
              playerMazeHistory,
            )
          ) {
            return true;
          }
          const snap = liveSnapshots[sanitizeMazeTournamentId(d.tournamentId)];
          return Boolean(
            snap &&
              playerId &&
              snap.players.some((p) => p.playerId === playerId),
          );
        });
        const visibleTournaments =
          tournModalTab === 'finished' ? myFinishedMazeTournaments : activeMazeTournaments;
        const isFinishedTab = tournModalTab === 'finished';
        const selected =
          visibleTournaments.find((d) => d.tournamentId === selectedModalTournId) ??
          visibleTournaments[0] ??
          null;
        const myMazeHistoryMatch =
          isFinishedTab && selected
            ? findPlayerHistoryEntryForTournament(
                'mazebot',
                {
                  id: selected.tournamentId,
                  tournamentId: selected.tournamentId,
                  shortCode: selected.shortCode,
                  eventName: selected.eventName,
                },
                playerMazeHistory,
              )
            : null;
        const selectedPhase = selected?.phase ?? null;
        const statusBadge =
          selectedPhase === 'LIVE'
            ? {
                label: 'LIVE',
                cls: 'border-amber-400/50 bg-amber-500/15 text-amber-300',
              }
            : selectedPhase === 'FINISHED' || isFinishedTab
              ? {
                  label: 'FINISHED · JOINED',
                  cls: 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300',
                }
              : selected
                ? {
                    label: 'OPEN FOR JOINING',
                    cls: 'border-[#10B981]/45 bg-[#10B981]/15 text-[#6ee7b7]',
                  }
                : {
                    label: 'JOIN BY CODE',
                    cls: 'border-white/15 bg-white/[0.05] text-[#9eb0c9]',
                  };
        const selectedDiffMeta = selected
          ? DIFFICULTIES.find((d) => d.id === selected.difficulty)
          : null;
        const selectedVisionLabel = visionModeLabel(selected?.visionMode ?? 'blind');
        const selectedTimeLimitStr = selected
          ? fmtTime(getMazeDifficultyTimeLimitMs(selected.difficulty)).slice(0, 5)
          : null;
        const statusText =
          selectedPhase === 'FINISHED'
            ? 'Finished · Final standings'
            : selectedPhase === 'LIVE'
              ? 'Live in progress'
              : selectedPhase === 'COUNTDOWN'
                ? 'Starting now'
                : selectedPhase === 'READY_GATE'
                  ? 'Ready gate · In arena'
                  : 'Open lobby · Ready to join';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="maze-tournament-entry-title"
            onClick={() => setTournModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/88 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`relative flex max-h-[92dvh] w-full flex-col gap-4 overflow-y-auto overflow-x-hidden rounded-2xl border border-white/[0.12] bg-[#0b1324] p-4 text-left shadow-[0_28px_64px_-20px_rgba(0,0,0,0.92)] sm:p-6 md:max-h-[86dvh] md:overflow-hidden ${
                visibleTournaments.length > 0 ? 'max-w-[540px] md:max-w-[900px]' : 'max-w-[540px]'
              }`}
            >
              <span
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F59E0B]"
                aria-hidden="true"
              />

              <button
                type="button"
                onClick={() => setTournModalOpen(false)}
                aria-label="Close tournament selector"
                className="absolute right-4 top-4 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/[0.24] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              {/* Top Switch + Pills: Active / Finished · Status · Difficulty/Vision */}
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-white/[0.08] pb-3.5 pr-10">
                <div
                  role="tablist"
                  aria-label="Tournament status filter"
                  className="inline-flex items-center rounded-lg border border-white/[0.12] bg-[#060c18] p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tournModalTab === 'active'}
                    onClick={() => setTournModalTab('active')}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                      tournModalTab === 'active'
                        ? 'bg-[#F05A1A] text-white'
                        : 'text-[#9eb0c9] hover:text-white'
                    }`}
                  >
                    <span>Active</span>
                    <span className="rounded bg-black/25 px-1.5 py-0.5 text-[10px] tabular-nums">
                      {activeMazeTournaments.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tournModalTab === 'finished'}
                    onClick={() => setTournModalTab('finished')}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                      tournModalTab === 'finished'
                        ? 'bg-[#F59E0B] text-slate-950'
                        : 'text-[#9eb0c9] hover:text-white'
                    }`}
                  >
                    <span>Finished</span>
                    <span className="rounded bg-black/20 px-1.5 py-0.5 text-[10px] tabular-nums">
                      {myFinishedMazeTournaments.length}
                    </span>
                  </button>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider ${statusBadge.cls}`}
                >
                  {selectedPhase === 'LIVE' ? (
                    <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : selectedPhase === 'FINISHED' ? (
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{statusBadge.label}</span>
                </span>
                {selected && (
                  <span
                    className={`inline-flex items-center rounded-lg border px-2.5 py-1 font-mono text-[11px] font-extrabold uppercase tracking-wider ${
                      selected.visionMode === 'open-eyes'
                        ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                        : selected.visionMode === 'total-blackout'
                          ? 'border-rose-400/45 bg-rose-500/15 text-amber-200'
                          : 'border-[#F05A1A]/45 bg-[#F05A1A]/15 text-[#fdba74]'
                    }`}
                  >
                    {selectedDiffMeta?.label ?? selected.difficulty} · {selectedVisionLabel}
                  </span>
                )}
              </div>

              {/* Desktop 2-Column Split (Left: scrollable Choose Tournament | Right: non-scrolling Details & Actions) */}
              <div
                className={`grid min-h-0 flex-1 grid-cols-1 gap-4 md:overflow-hidden ${
                  visibleTournaments.length > 0 ? 'md:grid-cols-12 md:gap-5' : ''
                }`}
              >
                {/* Left Column: CHOOSE TOURNAMENT Selectable List (only scrollable area on PC) */}
                {visibleTournaments.length > 0 && (
                  <div className="flex min-h-0 flex-col gap-2 md:col-span-5 md:border-r md:border-white/[0.08] md:pr-5">
                    <div className="shrink-0 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#8da2bf]">
                      {isFinishedTab ? 'My Finished Tournaments' : 'Choose Tournament'}
                    </div>
                    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 max-h-[200px] md:max-h-[420px]">
                      {visibleTournaments.map((choice) => {
                        const isSelected = selected?.tournamentId === choice.tournamentId;
                        const cDiff = DIFFICULTIES.find((d) => d.id === choice.difficulty);
                        const cStatus =
                          isFinishedTab || choice.phase === 'FINISHED'
                            ? {
                                label: 'Done',
                                cls: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300',
                              }
                            : choice.phase === 'LIVE'
                              ? {
                                  label: 'LIVE',
                                  cls: 'border-amber-400/45 bg-amber-500/15 text-amber-300',
                                }
                              : {
                                  label: 'OPEN',
                                  cls: 'border-[#10B981]/40 bg-[#10B981]/12 text-[#6ee7b7]',
                                };
                        return (
                          <button
                            key={choice.tournamentId}
                            type="button"
                            onClick={() => setSelectedModalTournId(choice.tournamentId)}
                            className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                              isSelected
                                ? 'border-[#F59E0B] bg-[#F59E0B]/12'
                                : 'border-white/[0.09] bg-[#070d19] hover:border-white/[0.22] hover:bg-[#0e182d]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-display text-[14px] font-semibold text-[#f1f5fb]">
                                  {choice.eventName}
                                </span>
                                <span className="rounded border border-[#F59E0B]/35 bg-[#F59E0B]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-widest text-[#fde68a]">
                                  {choice.shortCode}
                                </span>
                                <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold uppercase text-cyan-300">
                                  {cDiff?.label ?? choice.difficulty}
                                </span>
                                {isFinishedTab && (
                                  <span className="rounded bg-emerald-500/18 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-emerald-300">
                                    Finished
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[11px] text-[#8da2bf]">
                                <span>
                                  {visionModeLabel(choice.visionMode)}
                                </span>
                                <span>·</span>
                                <span>
                                  {isFinishedTab
                                    ? `${choice.totalCount} ${choice.totalCount === 1 ? 'racer' : 'racers'} · Completed`
                                    : `${choice.readyCount}/${choice.totalCount} ready`}
                                </span>
                              </div>
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${cStatus.cls}`}
                            >
                              {isFinishedTab && <Check className="h-3 w-3" aria-hidden="true" />}
                              {cStatus.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Right Column: Selected Tournament Details, Code Input & Actions */}
                <div
                  className={`flex min-h-0 flex-col justify-between gap-4 ${
                    visibleTournaments.length > 0 ? 'md:col-span-7' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#F59E0B]">
                      <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isFinishedTab
                          ? 'My Finished MazeBot Tournament'
                          : 'Erovoutika Official Tournament'}
                      </span>
                    </div>
                    <h2
                      id="maze-tournament-entry-title"
                      className="mt-1 font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]"
                    >
                      {selected
                        ? selected.eventName
                        : isFinishedTab
                          ? 'No Finished Tournaments Yet'
                          : 'No Active Tournament Yet'}
                    </h2>

                    {selected ? (
                      <div className="mt-3 flex flex-col gap-2 rounded-xl border border-white/[0.09] bg-[#070d19] px-4 py-3">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] font-medium text-[#dce7f7]">
                          <span className="inline-flex items-center gap-1.5">
                            <Compass className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                            <span>
                              {selectedDiffMeta?.label ?? selected.difficulty}{' '}
                              {difficultySizeLabel(selected.difficulty, selected.visionMode)} · {selectedVisionLabel}
                            </span>
                          </span>
                          {selectedTimeLimitStr && (
                            <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-cyan-200">
                              <Clock className="h-3.5 w-3.5 text-[#0EA5E9]" aria-hidden="true" />
                              <span>{selectedTimeLimitStr} limit</span>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2 font-mono text-[11.5px] text-[#8da2bf]">
                          <span>{statusText}</span>
                          <span>
                            Code <strong className="text-[#fde68a]">{selected.shortCode}</strong> ·{' '}
                            {isFinishedTab
                              ? 'Final standings archived'
                              : `${selected.readyCount}/${selected.totalCount} slots ready`}
                          </span>
                        </div>
                        {isFinishedTab && myMazeHistoryMatch && (
                          <div className="border-t border-white/[0.07] pt-2 text-[12.5px] text-emerald-200">
                            Your Result ({myMazeHistoryMatch.playerName}):{' '}
                            <strong className="text-white">{myMazeHistoryMatch.resultSummary}</strong>
                          </div>
                        )}
                      </div>
                    ) : isFinishedTab ? (
                      <div className="mt-3 rounded-xl border border-white/[0.08] bg-[#070e1c] px-4 py-3 text-[13px] leading-relaxed text-[#a4b6cf]">
                        Completed Ero-MazeBot <strong className="font-semibold text-white">Speedrun</strong>{' '}
                        tournaments that you participated in appear here with final standings and PDF reports.
                      </div>
                    ) : (
                      <div className="mt-3 rounded-xl border border-white/[0.08] bg-[#070e1c] px-4 py-3 text-[13px] leading-relaxed text-[#a4b6cf]">
                        Once Management opens an Ero-MazeBot{' '}
                        <strong className="font-semibold text-white">Speedrun</strong> tournament,
                        it will appear here automatically — or enter a 4-char tournament code below.
                      </div>
                    )}
                  </div>

                  {/* Compact 4-char Code Input Fallback (Active tab only) */}
                  {!isFinishedTab && (
                    <div className="rounded-xl border border-white/[0.09] bg-[#070d19] p-3">
                      <label
                        htmlFor="maze-modal-tourn-code"
                        className="mb-1.5 block font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#8da2bf]"
                      >
                        Have a 4-char code?
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="maze-modal-tourn-code"
                          className={`${field} font-mono uppercase tracking-widest`}
                          value={tournCodeInput}
                          maxLength={64}
                          placeholder="e.g. M4K9"
                          onChange={(e) => {
                            setTournCodeInput(e.target.value.toUpperCase());
                            if (tournCodeError) setTournCodeError('');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && tournCodeInput.trim()) {
                              connectToTournament(tournCodeInput);
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => connectToTournament(tournCodeInput)}
                          disabled={!tournCodeInput.trim()}
                          className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.15] bg-white/[0.05] px-4 text-xs font-semibold text-white transition-colors hover:border-white/[0.28] hover:bg-white/[0.1] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Enter
                        </button>
                      </div>
                      {tournCodeError && (
                        <p className="mt-1.5 font-mono text-[11px] text-amber-400">{tournCodeError}</p>
                      )}
                    </div>
                  )}

                  {/* Bottom Action Buttons */}
                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    {isFinishedTab ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setTournModalOpen(false);
                            setShowHistory(true);
                          }}
                          className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#D94A10] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#F05A1A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
                        >
                          <Trophy className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>View Results &amp; PDF</span>
                        </button>
                        {selected && (
                          <button
                            type="button"
                            onClick={() => {
                              setTournModalOpen(false);
                              setSpecCodeError('');
                              setSpecTournId(selected.tournamentId);
                              setMenuView('spectator');
                            }}
                            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#0EA5E9]/40 bg-[#0EA5E9]/12 px-4 text-[14px] font-semibold text-[#bae6fd] transition-colors hover:border-[#0EA5E9]/75 hover:bg-[#0EA5E9]/22 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                          >
                            <Eye className="h-4 w-4 shrink-0 text-[#38bdf8]" aria-hidden="true" />
                            <span>View Standings</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={!selected && !tournCodeInput.trim()}
                          onClick={() => {
                            if (selected) {
                              connectToTournament(selected.tournamentId);
                            } else if (tournCodeInput.trim()) {
                              connectToTournament(tournCodeInput);
                            }
                          }}
                          className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#D94A10] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#F05A1A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <span>Join Tournament</span>
                          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTournModalOpen(false);
                            setSpecCodeError('');
                            setSpecTournId(selected ? selected.tournamentId : '');
                            setMenuView('spectator');
                          }}
                          className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#0EA5E9]/40 bg-[#0EA5E9]/12 px-4 text-[14px] font-semibold text-[#bae6fd] transition-colors hover:border-[#0EA5E9]/75 hover:bg-[#0EA5E9]/22 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                        >
                          <Eye className="h-4 w-4 shrink-0 text-[#38bdf8]" aria-hidden="true" />
                          <span>View Cameras / Spectate</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {showQr && (
        <Modal title="Phone controller" onClose={() => setShowQr(false)}>
          {phone.qr ? (
            <img src={phone.qr} alt="QR code to open the phone controller" className="mx-auto h-48 w-48 rounded-lg bg-white p-1" />
          ) : (
            <p className="py-8 text-center text-sm text-slate-400">{phone.error ?? 'Creating room…'}</p>
          )}
          {phone.code && (
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Room code</span>
                <span className="font-mono text-lg font-bold tracking-widest text-[#F05A1A]">{phone.code}</span>
              </div>
              <div className="flex gap-2">
                <input readOnly value={phone.url} className={`${field} font-mono text-[11px]`} onFocus={(e) => e.currentTarget.select()} />
                <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => copyText(phone.url)}>Copy</button>
              </div>
              <p className={`font-mono text-xs ${phone.connected ? 'text-emerald-400' : 'text-slate-400'}`}>
                {phone.connected ? '● Phone connected. Drive from your phone.' : '○ Waiting for a phone to scan…'}
              </p>
              {phone.error && <p className="text-xs text-amber-400">{phone.error} Keyboard controls still work.</p>}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function readInput(
  keys: Set<string>,
  kbBoost: boolean,
  phone: DriveRefState,
  touch: DriveRefState,
  ero: EroDriveRefState,
  touchBoost: boolean,
  o: MazeOptions,
): MazeDriveInput {
  if (ero.throttleActive || ero.turnActive) {
    return {
      throttle: ero.throttle,
      turn: ero.turn,
      speedLevel: o.speedLevel,
      controlMode: o.controlMode,
      boost: touchBoost || kbBoost,
    };
  }
  if (touch.active) {
    return {
      throttle: touch.throttle,
      turn: touch.turn,
      speedLevel: o.speedLevel,
      controlMode: o.controlMode,
      boost: touchBoost || kbBoost,
    };
  }
  if (phone.active && performance.now() - phone.at < 600) {
    return {
      throttle: phone.throttle,
      turn: phone.turn,
      speedLevel: phone.speedLevel || o.speedLevel,
      controlMode: o.controlMode,
      boost: phone.boost || kbBoost,
    };
  }
  const kb: PcKeybinds = loadPcKeybinds();
  const has = (...k: string[]) => k.some((x) => keys.has(x));
  return {
    throttle: (has(kb.forward, 'arrowup') ? 1 : 0) - (has(kb.backward, 'arrowdown') ? 1 : 0),
    turn: (has(kb.left, 'arrowleft') ? 1 : 0) - (has(kb.right, 'arrowright') ? 1 : 0),
    speedLevel: o.speedLevel,
    controlMode: o.controlMode,
    boost: kbBoost || touchBoost,
  };
}

/* ───────────────────────── presentational pieces ───────────────────────── */

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="text-slate-400">{k}</dt>
      <dd className="text-right font-bold text-white">{v}</dd>
    </>
  );
}

function Overlay({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#020408]/82 p-4">
      <div className={`${card} flex w-full max-w-sm flex-col gap-2 p-5`}>
        <h2 className="mb-1 font-['Space_Grotesk'] text-xl font-semibold text-white">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/88 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="relative max-h-[90dvh] w-full max-w-[460px] space-y-4 overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0b1324] p-5 shadow-[0_28px_64px_-20px_rgba(0,0,0,0.92)]" onClick={(e) => e.stopPropagation()}>
        <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F05A1A]" aria-hidden="true" />
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-['Space_Grotesk'] text-base font-bold text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-300 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Seg<T extends string | number>({
  value,
  items,
  onChange,
}: {
  value: T;
  items: Array<{ id: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-1 rounded-lg bg-[#020408] p-1">
      {items.map((it) => (
        <button
          key={String(it.id)}
          type="button"
          onClick={() => onChange(it.id)}
          aria-pressed={value === it.id}
          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
            value === it.id ? 'bg-[#F05A1A] text-white' : 'text-slate-300 hover:bg-white/5'
          }`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

function VisionModeField({
  value,
  onChange,
}: {
  value: MazeVisionMode;
  onChange: (v: MazeVisionMode) => void;
}) {
  return (
    <div>
      <span className={label}>Arena Mode</span>
      <Seg
        value={value}
        onChange={onChange}
        items={[
          { id: 'blind', label: 'Sonar Blackout' },
          { id: 'total-blackout', label: 'Total Blackout' },
          { id: 'open-eyes', label: 'Open Spotlight' },
        ]}
      />
      <p className="mt-1 text-xs text-slate-400">
        {value === 'total-blackout'
          ? 'Ultra-dark 11×11–19×19 maze, trail-only radar (no walls), live Finish Guide compass & precision cm sonar.'
          : value === 'blind'
            ? 'Compact 9×9–16×16 maze, 0.3 m under-car glow, sonar ! alerts & smooth steering.'
            : 'Full 10×10–21×21 maze with 1.5 m radial corridor lighting at full speed.'}
      </p>
    </div>
  );
}

function CarColorControl({
  value,
  onChange,
  wheelSize = 120,
}: {
  value: string;
  onChange: (hex: string) => void;
  wheelSize?: number;
}) {
  const [open, setOpen] = useState(false);
  const [shortLandscape, setShortLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight <= 500 : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-height: 500px)');
    const sync = () => setShortLandscape(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const normalized = (value || DEFAULT_CHASSIS_BLACK).toUpperCase();
  const isDefault = normalized === DEFAULT_CHASSIS_BLACK;
  const effectiveWheelSize = shortLandscape ? Math.min(wheelSize, 88) : wheelSize;
  return (
    <div className="w-full">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className={`flex min-h-[36px] flex-1 cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1 text-left transition-colors ${
            open
              ? 'border-[#F05A1A]/70 bg-[#F05A1A]/10 text-white'
              : 'border-white/15 bg-[#020408] text-slate-200 hover:border-white/30 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2 font-mono text-[11px] font-bold">
            <span
              className="h-4 w-4 shrink-0 rounded-full border border-white/50 shadow-sm"
              style={{ backgroundColor: normalized }}
            />
            <span>Car Color</span>
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {open ? 'Hide' : normalized}
          </span>
        </button>
        {!isDefault && (
          <button
            type="button"
            onClick={() => onChange(DEFAULT_CHASSIS_BLACK)}
            className="min-h-[36px] shrink-0 cursor-pointer rounded-lg border border-white/15 bg-[#020408] px-2.5 py-1 font-mono text-[10px] font-bold text-slate-300 transition-colors hover:border-white/30 hover:text-white"
            title="Reset chassis back to matte black (#181C24)"
          >
            Reset Black
          </button>
        )}
      </div>
      {open && (
        <div
          className={`mt-1.5 flex rounded-xl border border-white/15 bg-[#040914] ${
            shortLandscape
              ? 'flex-row items-center justify-center gap-3 p-2'
              : 'flex-col items-center gap-2 p-3'
          }`}
        >
          <ColorWheelPicker value={normalized} onChange={onChange} size={effectiveWheelSize} />
          <div
            className={`flex gap-2 ${
              shortLandscape ? 'flex-col items-stretch justify-center' : 'w-full items-center justify-between'
            }`}
          >
            <button
              type="button"
              onClick={() => onChange(DEFAULT_CHASSIS_BLACK)}
              className="cursor-pointer whitespace-nowrap rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-slate-200 transition-colors hover:bg-white/10"
            >
              Reset Black (#181C24)
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="cursor-pointer rounded-md bg-[#F05A1A] px-2.5 py-1.5 font-mono text-[10px] font-bold text-white transition-colors hover:bg-[#d94e12]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MobileDpadControls({
  boosting,
  boostMode,
  boostEnergy,
  speedLevel,
  onThrottleChange,
  onTurnChange,
  onBoostChange,
  onSpeedChange,
  onStop,
}: {
  boosting: boolean;
  boostMode: BoostMode;
  boostEnergy: number;
  speedLevel: number;
  onThrottleChange: (throttle: number, active: boolean) => void;
  onTurnChange: (turn: number, active: boolean) => void;
  onBoostChange: (boosting: boolean) => void;
  onSpeedChange: (level: number) => void;
  onStop: () => void;
}) {
  const heldRef = useRef({ up: false, down: false, left: false, right: false });
  const push = () => {
    const h = heldRef.current;
    const t = (h.up ? 1 : 0) - (h.down ? 1 : 0);
    const turn = (h.left ? 1 : 0) - (h.right ? 1 : 0);
    onThrottleChange(t, h.up || h.down);
    onTurnChange(turn, h.left || h.right);
  };
  const bind = (dir: 'up' | 'down' | 'left' | 'right') => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      heldRef.current[dir] = true;
      push();
    },
    onPointerUp: () => {
      heldRef.current[dir] = false;
      push();
    },
    onPointerCancel: () => {
      heldRef.current[dir] = false;
      push();
    },
  });
  const speedTier =
    speedLevel <= 4
      ? { label: 'LO', nextLevel: 6, tone: 'border-sky-400/65 text-sky-300' }
      : speedLevel <= 7
        ? { label: 'MD', nextLevel: 9, tone: 'border-amber-400/65 text-amber-300' }
        : { label: 'HI', nextLevel: 3, tone: 'border-[#F05A1A]/80 text-[#F05A1A]' };
  const padBtn =
    'flex h-12 w-12 select-none touch-none items-center justify-center rounded-xl border border-white/20 bg-[#070d19]/85 text-lg font-extrabold text-white active:border-[#F05A1A] active:bg-[#F05A1A]';
  return (
    <div className="pointer-events-none flex h-full w-full items-end justify-between px-3 pb-3">
      <div className="pointer-events-auto grid grid-cols-3 gap-1.5">
        <div />
        <button type="button" aria-label="Drive forward" className={padBtn} {...bind('up')}>▲</button>
        <div />
        <button type="button" aria-label="Turn left" className={padBtn} {...bind('left')}>◀</button>
        <button type="button" aria-label="Drive backward" className={padBtn} {...bind('down')}>▼</button>
        <button type="button" aria-label="Turn right" className={padBtn} {...bind('right')}>▶</button>
      </div>
      <div className="pointer-events-auto flex items-end gap-2">
        <div className="flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => onSpeedChange(speedTier.nextLevel)}
            aria-label={`Cycle speed tier (${speedTier.label} ${speedLevel})`}
            className={`flex h-11 min-w-[54px] select-none touch-none items-center justify-center rounded-full border-2 bg-[#070d19]/90 px-2.5 font-mono text-[11px] font-black tracking-wider transition-transform active:scale-95 ${speedTier.tone}`}
          >
            {speedTier.label} {speedLevel}
          </button>
          <button
            type="button"
            onClick={() => {
              heldRef.current = { up: false, down: false, left: false, right: false };
              onStop();
            }}
            aria-label="Stop robot"
            className="flex h-11 min-w-[54px] select-none touch-none items-center justify-center rounded-full border-2 border-red-400/65 bg-[#070d19]/90 px-2.5 font-mono text-[10px] font-extrabold tracking-wider text-red-300 transition-transform active:scale-95 active:bg-red-500/25"
          >
            STOP
          </button>
        </div>
        <button
          type="button"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            if (boostMode === 'toggle') onBoostChange(!boosting);
            else onBoostChange(true);
          }}
          onPointerUp={() => {
            if (boostMode === 'hold') onBoostChange(false);
          }}
          onPointerCancel={() => {
            if (boostMode === 'hold') onBoostChange(false);
          }}
          className={`flex h-20 w-20 select-none touch-none flex-col items-center justify-center rounded-full border-2 font-mono text-xs font-extrabold transition-colors ${
            boosting
              ? 'border-amber-300 bg-amber-400 text-slate-950'
              : 'border-[#F05A1A]/75 bg-[#070d19]/92 text-amber-200'
          }`}
        >
          <Zap className="h-4 w-4" aria-hidden="true" />
          <span>BOOST</span>
          <span className="text-[9px] tabular-nums">{Math.round(boostEnergy)}%</span>
        </button>
      </div>
    </div>
  );
}

function OptionsModal({
  opts,
  setOpts,
  playerName,
  onPlayerNameChange,
  hideVisionMode = false,
  onClose,
}: {
  opts: MazeOptions;
  setOpts: React.Dispatch<React.SetStateAction<MazeOptions>>;
  playerName?: string;
  onPlayerNameChange?: (next: string) => void;
  hideVisionMode?: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'display' | 'robot' | 'controls'>('display');
  const set = <K extends keyof MazeOptions>(k: K, v: MazeOptions[K]) => setOpts((o) => ({ ...o, [k]: v }));
  return (
    <Modal title="Ero-MazeBot Options" onClose={onClose}>
      <div
        role="tablist"
        aria-label="Maze options categories"
        className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.10] bg-[#060c18] p-1"
      >
        {(
          [
            { id: 'display', label: 'Match & Display' },
            { id: 'robot', label: 'Robot & Team' },
            { id: 'controls', label: 'Controls' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`min-h-[34px] cursor-pointer rounded-lg px-2 py-1 font-mono text-[11px] font-bold transition-colors ${
              tab === item.id
                ? 'bg-[#F05A1A] text-white'
                : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'display' && (
        <div className="space-y-3.5">
          {!hideVisionMode && (
            <VisionModeField value={opts.visionMode} onChange={(v) => set('visionMode', v)} />
          )}
          <div>
            <span className={label}>Camera</span>
            <Seg
              value={opts.cameraMode}
              onChange={(v) => set('cameraMode', v)}
              items={CAMERAS.map((c) => ({ id: c.id, label: c.short }))}
            />
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#070e1c] p-3">
            <label className="mb-1.5 flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-slate-400" htmlFor="sensor-range">
              <span>Ultrasonic Range</span>
              <span className="font-bold text-cyan-300 tabular-nums">{opts.sensorRangeCm} cm</span>
            </label>
            <input
              id="sensor-range"
              type="range"
              min={SENSOR_RANGE_MIN_CM}
              max={SENSOR_RANGE_MAX_CM}
              step={5}
              value={opts.sensorRangeCm}
              onChange={(e) => set('sensorRangeCm', Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-[#F05A1A]"
            />
          </div>
          <button
            type="button"
            onClick={() => set('soundFx', !opts.soundFx)}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.10] bg-[#070e1c] px-3.5 py-2.5 text-left text-xs font-semibold text-slate-100 transition-colors hover:border-white/25 hover:bg-[#101b31]"
          >
            <span className="inline-flex items-center gap-2">
              {opts.soundFx ? (
                <Volume2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
              )}
              <span>Sound FX &amp; Announcer</span>
            </span>
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                opts.soundFx
                  ? 'bg-emerald-500/18 text-emerald-300'
                  : 'bg-white/[0.06] text-slate-400'
              }`}
            >
              {opts.soundFx ? 'On' : 'Muted'}
            </span>
          </button>
        </div>
      )}

      {tab === 'robot' && (
        <div className="space-y-3.5 rounded-xl border border-white/[0.10] bg-[#070e1c] p-3.5">
          {onPlayerNameChange && (
            <div>
              <span className={label}>Team / Player Name</span>
              <input
                type="text"
                maxLength={14}
                value={playerName ?? ''}
                onChange={(e) => onPlayerNameChange(e.target.value)}
                placeholder="Player 1"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-white/15 bg-[#0b1324] px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wide text-white outline-none transition-colors placeholder:normal-case placeholder:text-slate-500 focus:border-[#F05A1A]"
              />
            </div>
          )}
          <div>
            <span className={label}>Robot Chassis</span>
            <Seg
              value={opts.robotModel}
              onChange={(v) => set('robotModel', v)}
              items={[
                { id: 'v2', label: 'MazeBot V2' },
                { id: 'v1', label: 'MazeBot V1' },
              ]}
            />
          </div>
          <div>
            <span className={label}>Robot Paint</span>
            <CarColorControl
              value={opts.bodyColor ?? DEFAULT_CHASSIS_BLACK}
              onChange={(v) => set('bodyColor', v)}
              wheelSize={124}
            />
          </div>
        </div>
      )}

      {tab === 'controls' && (
        <div className="space-y-3.5">
          <div>
            <span className={label}>Drive Style</span>
            <Seg
              value={opts.controlMode}
              onChange={(v) => set('controlMode', v)}
              items={[
                { id: 'car', label: 'Car (Steer + Throttle)' },
                { id: 'arcade', label: 'Arcade (Screen-Relative)' },
              ]}
            />
          </div>
          <div className="hidden border-t border-white/[0.08] pt-3 sm:block">
            <PcKeyMountPanel showAnchor={false} showP2={false} showCameraPause />
          </div>
        </div>
      )}

      <button type="button" className={`${btnPrimary} min-h-[44px] w-full`} onClick={onClose}>
        Done
      </button>
    </Modal>
  );
}

/* ───────────────────────── menu (SoccerBot Role Chooser + Setup Panels) ───────────────────────── */

interface MenuProps {
  menuView: MenuView;
  setMenuView: (v: MenuView) => void;
  visionPicked: boolean;
  setVisionPicked: (b: boolean) => void;
  name: string;
  setName: (n: string) => void;
  difficulty: MazeDifficulty;
  setDifficulty: (d: MazeDifficulty) => void;
  visionMode: MazeVisionMode;
  setVisionMode: (v: MazeVisionMode) => void;
  urlSeed: string | null;
  urlRoom: string | null;
  onStart: () => void;
  onHistory: () => void;
  onOpenTournamentModal: () => void;
  onExit: () => void;
  pvp: {
    queueState: 'idle' | 'searching' | 'error';
    queueMsg: string;
    join: () => void;
    cancel: () => void;
  };
  spec: {
    code: string;
    setCode: (s: string) => void;
    codeError: string;
    selectedTournId: string;
    selectTourn: (id: string) => void;
    selectTournByCode: (raw: string) => void;
    god: boolean;
    setGod: (b: boolean) => void;
    live: MazeTournamentSnapshot[];
    discovered: DiscoveredMazeTournament[];
    watch: (snap: MazeTournamentSnapshot, player: MazeTournamentPlayerRow, god: boolean) => void;
    autoPreview: () => void;
  };
  tourn: {
    playerId: string;
    activeId: string;
    codeInput: string;
    setCodeInput: (s: string) => void;
    codeError: string;
    connect: (code: string) => void;
    onChangeTournament: () => void;
    status: 'idle' | 'connecting' | 'online' | 'offline';
    snapshot: MazeTournamentSnapshot | null;
    discovered: DiscoveredMazeTournament[];
    bodyColor: string;
    setBodyColor: (hex: string) => void;
    phone: { code: string; url: string; qr: string; connected: boolean; error: string | null };
    onUpdateSetup: (patch: {
      name?: string;
      bodyColor?: string;
      controllerConnected?: boolean;
      controllerKind?: 'phone' | 'keyboard' | 'ai' | null;
    }) => void;
    onLeaveBack: () => void;
    isMobileTouch: boolean;
    touchMode: TouchControlMode;
    setTouchMode: (m: TouchControlMode) => void;
    usingThisPhone: boolean;
    setUsingThisPhone: (v: boolean) => void;
  };
}

function MenuScreen(p: MenuProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [tournControlTab, setTournControlTab] = useState<'phone' | 'self' | 'keyboard'>(() =>
    p.tourn.isMobileTouch ? 'self' : 'phone',
  );
  const tournControlPolicy = p.tourn.snapshot?.controlPolicy ?? 'any';
  useEffect(() => {
    if (tournControlPolicy !== 'any' && tournControlTab === 'keyboard') {
      setTournControlTab(p.tourn.isMobileTouch ? 'self' : 'phone');
    }
  }, [tournControlPolicy, tournControlTab, p.tourn.isMobileTouch]);
  const needsVisionChoice = (p.menuView === 'practice' || p.menuView === 'pvp-queue') && !p.visionPicked;
  const activeDiffMode: MazeVisionMode =
    p.menuView === 'spectator' ? 'open-eyes' : p.visionMode;
  const diffItems = DIFFICULTIES.map((d) => ({
    id: d.id,
    label: `${d.label} ${difficultySizeLabel(d.id, activeDiffMode)}`,
  }));
  const nameField = (
    <div>
      <label className={label} htmlFor="player-name">Player Name</label>
      <input
        id="player-name"
        className={field}
        value={p.name}
        maxLength={14}
        placeholder="Player 1"
        onChange={(e) => p.setName(e.target.value)}
      />
    </div>
  );
  const diffField = (
    <div>
      <span className={label}>Difficulty</span>
      <Seg value={p.difficulty} items={diffItems} onChange={p.setDifficulty} />
    </div>
  );
  const selectedModeBanner = (
    <div
      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${
        p.visionMode === 'total-blackout'
          ? 'border-[#F43F5E]/45 bg-[#F43F5E]/10'
          : p.visionMode === 'blind'
            ? 'border-[#F05A1A]/40 bg-[#F05A1A]/10'
            : 'border-cyan-400/35 bg-cyan-500/10'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        {p.visionMode === 'total-blackout' ? (
          <Radar className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
        ) : p.visionMode === 'blind' ? (
          <Radar className="h-4 w-4 shrink-0 text-[#fb923c]" aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
        )}
        <div className="min-w-0">
          <div className="truncate font-display text-sm font-semibold text-white">
            {visionModeLabel(p.visionMode)}
          </div>
          <div className="truncate font-mono text-[10px] text-slate-300">
            {p.visionMode === 'total-blackout'
              ? 'Ultra-dark 11×11–19×19 · trail-only radar · Finish Guide'
              : p.visionMode === 'blind'
                ? 'Compact 9×9–16×16 · 0.3 m glow · smooth steering'
                : 'Full 10×10–21×21 · 1.5 m lit corridors'}
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={() => p.setVisionPicked(false)}
        className="shrink-0 cursor-pointer rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition-colors hover:border-white/30 hover:bg-white/[0.09] hover:text-white"
      >
        Switch
      </button>
    </div>
  );

  const isRoles = p.menuView === 'roles';
  const activeTournShortCode = p.tourn.activeId
    ? getMazeTournamentShortCode(p.tourn.snapshot ?? p.tourn.activeId)
    : '';
  const tournSetupCounts = getMazeTournamentSetupCounts(p.tourn.snapshot);
  const sortedTournPlayers: MazeTournamentPlayerRow[] = p.tourn.snapshot
    ? sortMazeTournamentPlayers(p.tourn.snapshot.players)
    : [];
  const myTournRow = p.tourn.snapshot?.players.find((pl) => pl.playerId === p.tourn.playerId) ?? null;
  const isMySlotConnected = Boolean(myTournRow?.controllerConnected);
  const openSlotCount = Math.max(0, tournSetupCounts.totalCount - sortedTournPlayers.length);

  const [specHubCategory, setSpecHubCategory] = useState<'tournament' | 'pvp' | 'practice'>('tournament');
  const [specVisionFilter, setSpecVisionFilter] = useState<'all' | MazeVisionMode>('all');
  const [specSubView, setSpecSubView] = useState<'live' | 'finished'>('live');
  const [unlockedSpecCodes, setUnlockedSpecCodes] = useState<string[]>(() => loadUnlockedMazeSpecCodes());
  const [specUnlockInput, setSpecUnlockInput] = useState('');
  const [specUnlockError, setSpecUnlockError] = useState('');
  const [specFinishedModalTournId, setSpecFinishedModalTournId] = useState<string | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);

  useEffect(() => {
    if (!specFinishedModalTournId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSpecFinishedModalTournId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [specFinishedModalTournId]);

  useEffect(() => {
    if (p.menuView !== 'spectator' && specFinishedModalTournId !== null) {
      setSpecFinishedModalTournId(null);
    }
  }, [p.menuView, specFinishedModalTournId]);

  useEffect(() => {
    const onHistoryUpdate = () => setHistoryVersion((v) => v + 1);
    window.addEventListener(PLAYER_HISTORY_UPDATED_EVENT, onHistoryUpdate);
    return () => window.removeEventListener(PLAYER_HISTORY_UPDATED_EVENT, onHistoryUpdate);
  }, []);

  const localMazePlayerId = useMemo(() => getOrCreateMazePlayerId(), []);
  const mazeHistoryEntries = useMemo(
    () => loadPlayerTournamentHistory('mazebot'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [historyVersion, p.menuView],
  );

  const allSpecSnapsById = useMemo(() => {
    const map = new Map<string, MazeTournamentSnapshot>();
    for (const snap of listMazeTournamentSnapshots()) {
      map.set(sanitizeMazeTournamentId(snap.tournamentId), snap);
    }
    for (const snap of p.spec.live) {
      map.set(sanitizeMazeTournamentId(snap.tournamentId), snap);
    }
    return map;
  }, [p.spec.live, p.spec.discovered, p.menuView]);

  const specTournOptions = useMemo(() => {
    const byId = new Map<string, DiscoveredMazeTournament>();
    for (const item of p.spec.discovered) {
      byId.set(sanitizeMazeTournamentId(item.tournamentId), {
        ...item,
        tournamentId: sanitizeMazeTournamentId(item.tournamentId),
      });
    }
    for (const snap of allSpecSnapsById.values()) {
      const id = sanitizeMazeTournamentId(snap.tournamentId);
      const counts = getMazeTournamentReadyCounts(snap);
      byId.set(id, {
        tournamentId: id,
        shortCode: getMazeTournamentShortCode(snap),
        eventName: snap.eventName || `Tournament ${getMazeTournamentShortCode(snap)}`,
        seed: snap.seed,
        difficulty: snap.difficulty,
        visionMode: normalizeVisionMode(snap.visionMode),
        targetPlayers: counts.totalCount,
        phase: snap.phase,
        readyCount: counts.readyCount,
        totalCount: counts.totalCount,
      });
    }
    return Array.from(byId.values());
  }, [p.spec.discovered, allSpecSnapsById]);

  const unlockedSpecSet = useMemo(
    () => new Set(unlockedSpecCodes.map((c) => c.toUpperCase())),
    [unlockedSpecCodes],
  );

  const liveSpecTourns = useMemo(
    () => specTournOptions.filter((t) => t.phase !== 'FINISHED'),
    [specTournOptions],
  );

  const isParticipantInMazeTourn = useCallback(
    (item: DiscoveredMazeTournament, snap: MazeTournamentSnapshot | null) => {
      const normEvent = item.eventName.trim().toLowerCase();
      const shortUpper = item.shortCode.toUpperCase();
      const participatedInHistory = mazeHistoryEntries.some((h) => {
        if (sanitizeMazeTournamentId(h.tournamentId) === item.tournamentId) return true;
        if (h.shortCode && h.shortCode.trim().toUpperCase() === shortUpper) return true;
        if (normEvent.length > 0 && h.eventName.trim().toLowerCase() === normEvent) return true;
        return false;
      });
      if (participatedInHistory) return true;
      if (snap && snap.players.some((pl) => pl.playerId === localMazePlayerId)) {
        return true;
      }
      return false;
    },
    [mazeHistoryEntries, localMazePlayerId],
  );

  const authorizedFinishedSpecTourns = useMemo(() => {
    return specTournOptions.filter((item) => {
      if (item.phase !== 'FINISHED') return false;
      const snap = allSpecSnapsById.get(item.tournamentId) ?? loadMazeTournamentSnapshot(item.tournamentId);
      const shortUpper = item.shortCode.toUpperCase();
      const idUpper = item.tournamentId.toUpperCase();

      if (isParticipantInMazeTourn(item, snap)) {
        return true;
      }

      if (unlockedSpecSet.has(idUpper) || unlockedSpecSet.has(shortUpper)) {
        return true;
      }

      if (
        snap &&
        snap.players.some((pl) => {
          const slotCode = (pl.roomCode || getMazeSlotRoomCode(snap.tournamentId, pl.playerId)).toUpperCase();
          return unlockedSpecSet.has(slotCode);
        })
      ) {
        return true;
      }

      return false;
    });
  }, [specTournOptions, allSpecSnapsById, isParticipantInMazeTourn, unlockedSpecSet]);

  const filteredLiveSpecTourns = useMemo(
    () =>
      specVisionFilter === 'all'
        ? liveSpecTourns
        : liveSpecTourns.filter((t) => t.visionMode === specVisionFilter),
    [liveSpecTourns, specVisionFilter],
  );

  const filteredFinishedSpecTourns = useMemo(
    () =>
      specVisionFilter === 'all'
        ? authorizedFinishedSpecTourns
        : authorizedFinishedSpecTourns.filter((t) => t.visionMode === specVisionFilter),
    [authorizedFinishedSpecTourns, specVisionFilter],
  );

  const visibleSpecTourns = specSubView === 'live' ? filteredLiveSpecTourns : filteredFinishedSpecTourns;

  // When returning from 3D Spectator of an authorized finished tournament, align sub-view to Finished
  const prevMenuViewRef = useRef<MenuView>(p.menuView);
  useEffect(() => {
    const enteringSpec = prevMenuViewRef.current !== 'spectator' && p.menuView === 'spectator';
    prevMenuViewRef.current = p.menuView;
    if (!enteringSpec || !p.spec.selectedTournId) return;
    const tid = sanitizeMazeTournamentId(p.spec.selectedTournId);
    if (authorizedFinishedSpecTourns.some((t) => t.tournamentId === tid)) {
      setSpecHubCategory('tournament');
      setSpecSubView('finished');
    }
  }, [p.menuView, p.spec.selectedTournId, authorizedFinishedSpecTourns]);

  // Keep selectedTournId synced to an authorized visible tournament in the active tab
  useEffect(() => {
    if (p.menuView !== 'spectator' || specHubCategory !== 'tournament') return;
    if (visibleSpecTourns.length === 0) return;
    const currentTid = p.spec.selectedTournId ? sanitizeMazeTournamentId(p.spec.selectedTournId) : '';
    if (!visibleSpecTourns.some((t) => t.tournamentId === currentTid)) {
      const preferred =
        visibleSpecTourns.find((t) => t.phase === 'LIVE' || t.phase === 'COUNTDOWN' || t.phase === 'READY_GATE') ??
        visibleSpecTourns[0];
      p.spec.selectTourn(preferred.tournamentId);
    }
  }, [p.menuView, specHubCategory, visibleSpecTourns, p.spec]);

  const activeHubTourn = useMemo(() => {
    if (visibleSpecTourns.length === 0) return null;
    const tid = p.spec.selectedTournId ? sanitizeMazeTournamentId(p.spec.selectedTournId) : '';
    return visibleSpecTourns.find((t) => t.tournamentId === tid) ?? visibleSpecTourns[0];
  }, [visibleSpecTourns, p.spec.selectedTournId]);

  const selectedSpecSnap = useMemo(() => {
    if (!activeHubTourn) return null;
    return (
      allSpecSnapsById.get(activeHubTourn.tournamentId) ??
      loadMazeTournamentSnapshot(activeHubTourn.tournamentId)
    );
  }, [activeHubTourn, allSpecSnapsById]);

  const specMaze = useMemo(() => {
    if (!selectedSpecSnap) return null;
    return generateMaze({
      seed: selectedSpecSnap.seed,
      difficulty: selectedSpecSnap.difficulty,
      algorithm: selectedSpecSnap.algorithm,
      finishPlacement: selectedSpecSnap.finishPlacement,
      visionMode: normalizeVisionMode(selectedSpecSnap.visionMode),
    });
  }, [selectedSpecSnap]);

  const sortedSpecPlayers: MazeTournamentPlayerRow[] = useMemo(
    () => (selectedSpecSnap ? sortMazeTournamentPlayers(selectedSpecSnap.players) : []),
    [selectedSpecSnap],
  );

  const specFinishedModalTourn = useMemo(() => {
    if (!specFinishedModalTournId) return null;
    const tid = sanitizeMazeTournamentId(specFinishedModalTournId);
    return (
      authorizedFinishedSpecTourns.find((t) => t.tournamentId === tid) ??
      specTournOptions.find((t) => t.tournamentId === tid && t.phase === 'FINISHED') ??
      null
    );
  }, [specFinishedModalTournId, authorizedFinishedSpecTourns, specTournOptions]);

  const specFinishedModalSnap = useMemo(() => {
    if (!specFinishedModalTourn) return null;
    return (
      allSpecSnapsById.get(specFinishedModalTourn.tournamentId) ??
      loadMazeTournamentSnapshot(specFinishedModalTourn.tournamentId)
    );
  }, [specFinishedModalTourn, allSpecSnapsById]);

  const specFinishedModalMaze = useMemo(() => {
    if (!specFinishedModalSnap) return null;
    return generateMaze({
      seed: specFinishedModalSnap.seed,
      difficulty: specFinishedModalSnap.difficulty,
      algorithm: specFinishedModalSnap.algorithm,
      finishPlacement: specFinishedModalSnap.finishPlacement,
      visionMode: normalizeVisionMode(specFinishedModalSnap.visionMode),
    });
  }, [specFinishedModalSnap]);

  const specFinishedModalPlayers: MazeTournamentPlayerRow[] = useMemo(
    () => (specFinishedModalSnap ? sortMazeTournamentPlayers(specFinishedModalSnap.players) : []),
    [specFinishedModalSnap],
  );

  const unlockMazeSpecCodes = useCallback((codesToAdd: string[]) => {
    setUnlockedSpecCodes((prev) => {
      const next = Array.from(
        new Set([
          ...prev,
          ...codesToAdd.map((c) => c.trim().toUpperCase()).filter((c) => c.length > 0),
        ]),
      );
      saveUnlockedMazeSpecCodes(next);
      return next;
    });
  }, []);

  const handleSpecHubCodeSubmit = (rawInput: string, opts?: { finishedOnly?: boolean }) => {
    const trimmed = rawInput.trim();
    const clean = trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const setErr = (msg: string) => {
      if (opts?.finishedOnly) setSpecUnlockError(msg);
      else p.spec.selectTournByCode(''); // clears or sets error below
    };
    if (clean.length < 4) {
      if (opts?.finishedOnly) {
        setSpecUnlockError('Enter a valid 4-character tournament or room code.');
      } else {
        p.spec.selectTournByCode('');
      }
      return;
    }

    // 1. Check player slot room codes across all known snapshots
    for (const snap of allSpecSnapsById.values()) {
      const matchedPlayer = snap.players.find((pl) => {
        const slotCode = (pl.roomCode || getMazeSlotRoomCode(snap.tournamentId, pl.playerId)).toUpperCase();
        return slotCode === clean;
      });
      if (matchedPlayer) {
        const tid = sanitizeMazeTournamentId(snap.tournamentId);
        const shortCode = getMazeTournamentShortCode(snap).toUpperCase();
        if (snap.phase === 'FINISHED') {
          unlockMazeSpecCodes([clean, shortCode, tid]);
          setSpecHubCategory('tournament');
          setSpecVisionFilter('all');
          setSpecSubView('finished');
          p.spec.selectTourn(tid);
          setSpecFinishedModalTournId(tid);
          p.spec.setCode('');
          setSpecUnlockInput('');
          setSpecUnlockError('');
          return;
        }
        if (opts?.finishedOnly) {
          setSpecHubCategory('tournament');
          setSpecVisionFilter('all');
          setSpecSubView('live');
          p.spec.selectTourn(tid);
          setSpecUnlockInput('');
          setSpecUnlockError('');
          return;
        }
        p.spec.setCode('');
        setSpecUnlockError('');
        p.spec.watch(snap, matchedPlayer, p.spec.god);
        return;
      }
    }

    // 2. Check tournament short codes or IDs across discovered + snapshots
    const matchedOpt = specTournOptions.find(
      (item) =>
        item.shortCode.toUpperCase() === clean ||
        item.tournamentId.toUpperCase() === clean ||
        sanitizeMazeTournamentId(clean) === item.tournamentId,
    );
    const matchedSnap =
      matchedOpt
        ? allSpecSnapsById.get(matchedOpt.tournamentId) ?? loadMazeTournamentSnapshot(matchedOpt.tournamentId)
        : Array.from(allSpecSnapsById.values()).find((s) => matchesMazeTournamentCode(s, clean)) ?? null;

    if (matchedOpt || matchedSnap) {
      const tid = sanitizeMazeTournamentId(matchedOpt?.tournamentId ?? matchedSnap!.tournamentId);
      const shortCode = (matchedOpt?.shortCode ?? getMazeTournamentShortCode(matchedSnap!)).toUpperCase();
      const phase = matchedSnap?.phase ?? matchedOpt?.phase ?? 'LOBBY';
      if (phase === 'FINISHED') {
        unlockMazeSpecCodes([clean, shortCode, tid]);
        setSpecHubCategory('tournament');
        setSpecVisionFilter('all');
        setSpecSubView('finished');
        p.spec.selectTourn(tid);
        setSpecFinishedModalTournId(tid);
        p.spec.setCode('');
        setSpecUnlockInput('');
        setSpecUnlockError('');
        return;
      }
      setSpecHubCategory('tournament');
      setSpecVisionFilter('all');
      setSpecSubView('live');
      p.spec.selectTourn(tid);
      p.spec.setCode('');
      setSpecUnlockInput('');
      setSpecUnlockError('');
      return;
    }

    // 3. Fallback
    if (opts?.finishedOnly) {
      setErr('No finished tournament matched that code. Check the 4-character tournament or room code.');
      return;
    }
    p.spec.selectTournByCode(trimmed);
  };

  const phaseBadgeClass = (phase: MazeTournamentSnapshot['phase']) =>
    phase === 'LIVE'
      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
      : phase === 'READY_GATE'
        ? 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200'
        : phase === 'COUNTDOWN'
          ? 'border-amber-400/45 bg-amber-500/15 text-amber-300'
          : phase === 'FINISHED'
            ? 'border-cyan-400/35 bg-cyan-500/12 text-cyan-300'
            : 'border-white/15 bg-white/5 text-slate-300';

  const handleCopyShortCode = (code: string) => {
    copyText(code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1400);
  };

  /* ── FULL-WIDTH SPECTATOR HUB (1:1 Layout Parity with E-Robot Soccer Spectator Hub) ── */
  if (p.menuView === 'spectator') {
    return (
      <div className="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-[#060d19] text-[#f1f5fb]">
        {/* Top Bar (zero backdrop-blur over WebGL) */}
        <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#060d19] px-4 py-3 sm:px-6">
          <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => p.setMenuView('roles')}
                title="Return to Choose Your Role"
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] font-medium text-[#c7d5e8] transition-colors hover:border-white/[0.24] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Roles</span>
              </button>

              <div className="flex items-center gap-2.5">
                <img
                  src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
                  alt="Erovoutika"
                  className="hidden h-7 w-auto shrink-0 object-contain sm:block sm:h-8"
                />
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#06B6D4]/35 bg-[#06B6D4]/12 text-[#22d3ee]">
                  <Eye className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h1 className="font-display text-[16px] font-semibold leading-tight tracking-[-0.015em] text-[#f1f5fb]">
                    Spectator Hub
                  </h1>
                  <p className="text-[12px] text-[#8da2bf]">
                    Ero-MazeBot · Select a live player camera to watch in 3D
                  </p>
                </div>
              </div>
            </div>

            {/* Right: ROOM / TOURNAMENT CODE direct entry */}
            <div className="flex flex-col items-end gap-1">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSpecHubCodeSubmit(p.spec.code);
                }}
                className="flex items-center gap-2"
                aria-label="Watch by room or tournament code"
              >
                <input
                  type="text"
                  value={p.spec.code}
                  onChange={(e) => p.spec.setCode(e.target.value.toUpperCase())}
                  placeholder="ROOM / TOURN CODE"
                  maxLength={32}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Room or tournament code"
                  className="h-10 w-40 rounded-lg border border-white/[0.14] bg-[#0b1324] px-3 text-center font-mono text-[12px] font-bold uppercase tracking-[0.14em] text-white placeholder:text-[#647a98] focus:border-[#06B6D4] focus:outline-none sm:w-48"
                />
                <button
                  type="submit"
                  disabled={p.spec.code.trim().length < 4}
                  title="Open tournament or watch player room in 3D"
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0891B2] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#06B6D4] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4]"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Watch</span>
                </button>
              </form>
              {p.spec.codeError && (
                <p className="font-mono text-[11px] text-amber-400">{p.spec.codeError}</p>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-5 px-4 py-5 sm:px-6">
          {/* Filter Bar (Category Tabs + Vision Mode Pills + Live | Finished Toggle) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Spectator categories">
              <button
                type="button"
                role="tab"
                aria-selected={specHubCategory === 'tournament'}
                onClick={() => setSpecHubCategory('tournament')}
                className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-semibold transition-colors ${
                  specHubCategory === 'tournament'
                    ? 'border-[#F59E0B]/70 bg-[#F59E0B]/15 text-[#fde68a]'
                    : 'border-white/[0.1] bg-[#0b1324] text-[#9eb0c9] hover:border-white/[0.2] hover:text-white'
                }`}
              >
                <Trophy className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                <span>Tournament</span>
                <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#e2e8f0]">
                  {liveSpecTourns.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={specHubCategory === 'pvp'}
                onClick={() => setSpecHubCategory('pvp')}
                className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-semibold transition-colors ${
                  specHubCategory === 'pvp'
                    ? 'border-[#F05A1A]/70 bg-[#F05A1A]/15 text-[#fed7aa]'
                    : 'border-white/[0.1] bg-[#0b1324] text-[#9eb0c9] hover:border-white/[0.2] hover:text-white'
                }`}
              >
                <Zap className="h-4 w-4 text-[#F05A1A]" aria-hidden="true" />
                <span>PVP Online</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={specHubCategory === 'practice'}
                onClick={() => setSpecHubCategory('practice')}
                className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-semibold transition-colors ${
                  specHubCategory === 'practice'
                    ? 'border-[#10B981]/70 bg-[#10B981]/15 text-[#a7f3d0]'
                    : 'border-white/[0.1] bg-[#0b1324] text-[#9eb0c9] hover:border-white/[0.2] hover:text-white'
                }`}
              >
                <Swords className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                <span>Practice</span>
              </button>
            </div>

            {/* Right Controls: Vision Mode Pills + Live | Finished Segmented Toggle */}
            {specHubCategory === 'tournament' && (
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="flex items-center rounded-lg border border-white/[0.1] bg-[#0b1324] p-1"
                  role="group"
                  aria-label="Filter by vision mode"
                >
                  {(
                    [
                      { id: 'all', label: 'ALL' },
                      { id: 'blind', label: 'SONAR' },
                      { id: 'total-blackout', label: 'BLACKOUT' },
                      { id: 'open-eyes', label: 'SPOTLIGHT' },
                    ] as const
                  ).map((vm) => (
                    <button
                      key={vm.id}
                      type="button"
                      onClick={() => setSpecVisionFilter(vm.id)}
                      className={`min-h-[32px] cursor-pointer rounded-md px-2.5 font-mono text-[11.5px] font-bold uppercase transition-colors ${
                        specVisionFilter === vm.id
                          ? 'bg-white/[0.14] text-white'
                          : 'text-[#8da2bf] hover:text-white'
                      }`}
                    >
                      {vm.label}
                    </button>
                  ))}
                </div>

                <div
                  className="flex items-center rounded-lg border border-white/[0.1] bg-[#0b1324] p-1"
                  role="group"
                  aria-label="Tournament status filter"
                >
                  <button
                    type="button"
                    onClick={() => setSpecSubView('live')}
                    className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[12px] font-semibold transition-colors ${
                      specSubView === 'live'
                        ? 'bg-[#F59E0B]/20 text-[#fde68a]'
                        : 'text-[#8da2bf] hover:text-white'
                    }`}
                  >
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Live ({liveSpecTourns.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpecSubView('finished')}
                    className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[12px] font-semibold transition-colors ${
                      specSubView === 'finished'
                        ? 'bg-[#06B6D4]/20 text-[#a5f3fc]'
                        : 'text-[#8da2bf] hover:text-white'
                    }`}
                  >
                    <History className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Finished ({authorizedFinishedSpecTourns.length})</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* ── TOURNAMENT TAB: Finished List -> Details Modal OR Live 2-Column Broadcast Layout ── */}
          {specHubCategory === 'tournament' && specSubView === 'finished' && (
            <section className="flex flex-1 flex-col gap-4 rounded-xl border border-white/[0.1] bg-[#0b1324] p-4 sm:p-5">
              {/* Header Bar: Title on left, Unlock by Code form on right */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#F59E0B]/35 bg-[#F59E0B]/12 text-[#F59E0B]">
                    <Trophy className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-[17px] font-semibold leading-tight text-[#f1f5fb]">
                      Finished MazeBot Tournaments
                    </h2>
                    <p className="text-[12px] text-[#8da2bf]">
                      Private to participants
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSpecHubCodeSubmit(specUnlockInput, { finishedOnly: true });
                    }}
                    className="flex items-center gap-2"
                    aria-label="Unlock finished tournament by code"
                  >
                    <input
                      type="text"
                      value={specUnlockInput}
                      onChange={(e) => {
                        setSpecUnlockInput(e.target.value.toUpperCase());
                        if (specUnlockError) setSpecUnlockError('');
                      }}
                      placeholder="e.g. M4K9"
                      maxLength={32}
                      autoComplete="off"
                      spellCheck={false}
                      aria-label="Finished tournament or room code"
                      className="h-9 w-36 rounded-lg border border-white/[0.14] bg-[#060d19] px-3 text-center font-mono text-[12px] font-bold uppercase tracking-[0.14em] text-white placeholder:text-[#647a98] focus:border-[#06B6D4] focus:outline-none sm:w-44"
                    />
                    <button
                      type="submit"
                      disabled={specUnlockInput.trim().length < 4}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0891B2] px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#06B6D4] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4]"
                    >
                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Unlock</span>
                    </button>
                  </form>
                  {specUnlockError && (
                    <p className="font-mono text-[11px] text-amber-400">{specUnlockError}</p>
                  )}
                </div>
              </div>

              {/* Finished Tournaments List or Private Empty State */}
              {visibleSpecTourns.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-white/[0.12] bg-[#060d19] px-6 py-14 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.1] bg-[#0b1324] text-[#8da2bf]">
                    <Lock className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="text-[15px] font-semibold text-[#e2e8f0]">
                    {authorizedFinishedSpecTourns.length === 0
                      ? 'No unlocked finished tournaments'
                      : `No finished tournaments match ${visionModeLabel(specVisionFilter as MazeVisionMode)}`}
                  </p>
                  <p className="max-w-md text-[13px] leading-relaxed text-[#8da2bf]">
                    {authorizedFinishedSpecTourns.length === 0
                      ? 'Finished tournaments are private to participants. Enter the 4-character tournament or room code shared by a player to watch.'
                      : 'Switch the vision mode filter back to ALL to view your available finished tournaments.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {visibleSpecTourns.map((item) => {
                    const snap =
                      allSpecSnapsById.get(item.tournamentId) ??
                      loadMazeTournamentSnapshot(item.tournamentId);
                    const sortedPlayers = snap ? sortMazeTournamentPlayers(snap.players) : [];
                    const champion = sortedPlayers[0] ?? null;
                    const clearedPlayers = sortedPlayers.filter(
                      (pl) => pl.runStatus === 'FINISHED' && !pl.timedOut && pl.clearTimeMs !== null,
                    );
                    const fastestClearMs =
                      clearedPlayers.length > 0
                        ? Math.min(...clearedPlayers.map((pl) => pl.clearTimeMs as number))
                        : null;
                    const playersCount = snap ? snap.players.length : item.totalCount;
                    const isParticipant = isParticipantInMazeTourn(item, snap);
                    const diffLabel =
                      DIFFICULTIES.find((d) => d.id === item.difficulty)?.label ?? item.difficulty;

                    return (
                      <button
                        key={item.tournamentId}
                        type="button"
                        onClick={() => {
                          p.spec.selectTourn(item.tournamentId);
                          setSpecFinishedModalTournId(item.tournamentId);
                        }}
                        className="group flex cursor-pointer flex-col gap-3 rounded-xl border border-white/[0.1] bg-[#060d19] p-4 text-left transition-all hover:-translate-y-0.5 hover:border-[#06B6D4]/55 hover:bg-[#091426] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate font-display text-[15.5px] font-semibold text-white">
                                {item.eventName}
                              </span>
                              <span className="rounded border border-cyan-400/35 bg-cyan-500/12 px-1.5 py-0.5 font-mono text-[10.5px] font-bold tracking-widest text-cyan-200">
                                {item.shortCode}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-[#8da2bf]">
                              <span>{visionModeLabel(item.visionMode)}</span>
                              <span>·</span>
                              <span>
                                {diffLabel} {difficultySizeLabel(item.difficulty, item.visionMode)}
                              </span>
                            </div>
                          </div>

                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider ${
                              isParticipant
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                : 'border-[#06B6D4]/40 bg-[#06B6D4]/15 text-cyan-200'
                            }`}
                          >
                            {isParticipant ? 'PARTICIPANT' : 'CODE UNLOCKED'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[#fde68a]">
                              <Crown className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                              <span>Champion: {champion ? champion.name : '—'}</span>
                            </span>
                            {fastestClearMs !== null && (
                              <span className="font-mono text-[11.5px] tabular-nums text-cyan-300">
                                {fmtTime(fastestClearMs)}
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-[#8da2bf]">
                              {playersCount} player{playersCount === 1 ? '' : 's'}
                            </span>
                          </div>

                          <span className="inline-flex items-center gap-1 rounded-md border border-[#06B6D4]/35 bg-[#06B6D4]/12 px-2.5 py-1 text-[12px] font-semibold text-[#67e8f9] transition-colors group-hover:border-[#06B6D4]/70 group-hover:bg-[#06B6D4]/20 group-hover:text-white">
                            <span>View Details</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {specHubCategory === 'tournament' && specSubView === 'live' && (
            <>
              <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Left Panel (lg:col-span-7): Tournament Selector + Live Player Cameras */}
                <section className="flex min-h-[420px] flex-col gap-4 rounded-xl border border-white/[0.1] bg-[#0b1324] p-4 sm:p-5 lg:col-span-7">
                  {/* Tournament selector strip when multiple tournaments exist in the active tab */}
                  {visibleSpecTourns.length > 1 && (
                    <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
                      {visibleSpecTourns.map((item) => {
                        const isSelected = activeHubTourn?.tournamentId === item.tournamentId;
                        const snapPlayersCount =
                          allSpecSnapsById.get(item.tournamentId)?.players.length ?? item.readyCount;
                        return (
                          <button
                            key={item.tournamentId}
                            type="button"
                            onClick={() => p.spec.selectTourn(item.tournamentId)}
                            className={`flex cursor-pointer flex-col gap-1 rounded-lg border px-3 py-2 text-left transition-colors ${
                              isSelected
                                ? 'border-[#06B6D4]/75 bg-[#06B6D4]/12 text-white'
                                : 'border-white/[0.1] bg-[#060d19] text-[#9eb0c9] hover:border-white/[0.24] hover:text-white'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="max-w-[150px] truncate text-[12.5px] font-semibold text-white">
                                {item.eventName}
                              </span>
                              <span className="rounded border border-cyan-400/35 bg-cyan-500/12 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-widest text-cyan-200">
                                {item.shortCode}
                              </span>
                              <span
                                className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${phaseBadgeClass(item.phase)}`}
                              >
                                {item.phase}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 font-mono text-[10px] text-[#8da2bf]">
                              <span>{visionModeLabel(item.visionMode)}</span>
                              <span>·</span>
                              <span>
                                {snapPlayersCount}/{item.totalCount} players
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Active Tournament Header */}
                  {activeHubTourn ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Trophy className="h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                            <h2 className="truncate font-display text-[17px] font-semibold text-[#f1f5fb]">
                              {activeHubTourn.eventName}
                            </h2>
                            <button
                              type="button"
                              onClick={() => handleCopyShortCode(activeHubTourn.shortCode)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded border border-cyan-400/40 bg-cyan-500/12 px-2 py-0.5 font-mono text-[11px] font-bold tracking-widest text-cyan-200 transition-colors hover:bg-cyan-500/20"
                              title="Copy 4-character tournament code"
                            >
                              <span>{activeHubTourn.shortCode}</span>
                              {copiedCode ? (
                                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                              ) : (
                                <Copy className="h-3 w-3" aria-hidden="true" />
                              )}
                            </button>
                            <span
                              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${phaseBadgeClass(activeHubTourn.phase)}`}
                            >
                              {activeHubTourn.phase}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-[#8da2bf]">
                            <span>{visionModeLabel(activeHubTourn.visionMode)}</span>
                            <span>·</span>
                            <span>
                              {DIFFICULTIES.find((d) => d.id === activeHubTourn.difficulty)?.label ??
                                activeHubTourn.difficulty}{' '}
                              {difficultySizeLabel(activeHubTourn.difficulty, activeHubTourn.visionMode)}
                            </span>
                            <span>·</span>
                            <span>
                              {sortedSpecPlayers.length} player{sortedSpecPlayers.length === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>

                        <div className="w-[172px] shrink-0">
                          <Seg
                            value={p.spec.god ? 'god' : 'pov'}
                            onChange={(v) => p.spec.setGod(v === 'god')}
                            items={[
                              { id: 'pov', label: 'POV' },
                              { id: 'god', label: 'God View' },
                            ]}
                          />
                        </div>
                      </div>

                      {/* Live Player Cameras Grid */}
                      {selectedSpecSnap && specMaze && sortedSpecPlayers.length > 0 ? (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {sortedSpecPlayers.map((pl, idx) => (
                            <MazeLiveCameraCard
                              key={pl.playerId}
                              tournamentId={selectedSpecSnap.tournamentId}
                              player={pl}
                              rank={idx + 1}
                              maze={specMaze}
                              viewMode={p.spec.god ? 'god' : 'pov'}
                              onSelect={() => p.spec.watch(selectedSpecSnap, pl, p.spec.god)}
                              onView={() => p.spec.watch(selectedSpecSnap, pl, p.spec.god)}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.12] bg-[#060d19] py-12 text-center">
                          <Users className="h-7 w-7 text-[#647a98]" aria-hidden="true" />
                          <p className="text-[14px] font-semibold text-[#cbd5e1]">
                            Waiting for players to join
                          </p>
                          <p className="max-w-sm text-[12.5px] text-[#7e93b0]">
                            Live player camera feeds appear automatically as soon as racers enter this tournament.
                          </p>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2.5 py-12 text-center">
                      <Trophy className="h-7 w-7 text-[#647a98]" aria-hidden="true" />
                      <p className="text-[14.5px] font-semibold text-[#e2e8f0]">
                        No live MazeBot tournaments
                        {specVisionFilter !== 'all'
                          ? ` in ${visionModeLabel(specVisionFilter)}`
                          : ''}
                      </p>
                      <p className="max-w-md text-[13px] leading-relaxed text-[#8da2bf]">
                        Active tournaments appear automatically once Management opens a lobby. You can also enter a direct room code above or switch to Practice for Auto Preview.
                      </p>
                    </div>
                  )}
                </section>

                {/* Right Panel (lg:col-span-5): Overall Leaderboard */}
                <aside className="flex flex-col rounded-xl border border-white/[0.1] bg-[#0b1324] p-4 sm:p-5 lg:col-span-5">
                  <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                    <div className="flex items-center gap-2">
                      <Crown className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                      <h2 className="font-display text-[16px] font-semibold text-[#f1f5fb]">
                        Overall Leaderboard
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] font-bold uppercase text-[#8da2bf]">
                      {activeHubTourn
                        ? `${sortedSpecPlayers.length} Racers`
                        : specVisionFilter === 'all'
                          ? 'All Modes'
                          : visionModeLabel(specVisionFilter)}
                    </span>
                  </div>

                  {selectedSpecSnap && sortedSpecPlayers.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left font-mono text-[12px]">
                        <thead>
                          <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-[#7e93b0]">
                            <th className="py-2 pr-1.5">#</th>
                            <th className="py-2 pr-2">Player</th>
                            <th className="py-2 px-1.5 text-center">Status</th>
                            <th className="py-2 px-1.5 text-right">Mapped</th>
                            <th className="py-2 px-1.5 text-right">To Finish</th>
                            <th className="py-2 pl-1.5 text-right">Time</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sortedSpecPlayers.map((pl, idx) => {
                            const isCleared = pl.runStatus === 'FINISHED' && !pl.timedOut;
                            const isTimedOut = pl.runStatus === 'FINISHED' && Boolean(pl.timedOut);
                            const isDq = pl.runStatus === 'DQ';
                            const isAiRunner = Boolean(pl.isAi || pl.controllerKind === 'ai');
                            const statusLabel = isCleared
                              ? 'CLEARED'
                              : isTimedOut
                                ? 'TIME UP'
                                : isDq
                                  ? 'DQ'
                                  : pl.runStatus === 'RACING'
                                    ? 'LIVE'
                                    : 'READY';
                            const statusTone = isCleared
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : isTimedOut
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                : isDq
                                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                                  : pl.runStatus === 'RACING'
                                    ? 'border-[#06B6D4]/40 bg-[#06B6D4]/15 text-cyan-200'
                                    : 'border-white/10 bg-white/[0.04] text-[#9eb0c9]';
                            const distText = isCleared
                              ? '0.0 m'
                              : typeof pl.distanceToFinishM === 'number'
                                ? `${pl.distanceToFinishM.toFixed(1)} m`
                                : '—';
                            const timeText =
                              pl.clearTimeMs !== null
                                ? fmtTime(pl.clearTimeMs)
                                : pl.runStatus === 'RACING' || pl.elapsedMs > 0
                                  ? fmtTime(pl.elapsedMs)
                                  : '—';

                            return (
                              <tr
                                key={pl.playerId}
                                onClick={() => p.spec.watch(selectedSpecSnap, pl, p.spec.god)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    p.spec.watch(selectedSpecSnap, pl, p.spec.god);
                                  }
                                }}
                                tabIndex={0}
                                role="button"
                                title={`Watch ${pl.name} in 3D`}
                                className="cursor-pointer border-b border-white/[0.05] transition-colors hover:bg-[#06B6D4]/10 focus-visible:bg-[#06B6D4]/15 focus-visible:outline-none"
                              >
                                <td className="py-2.5 pr-1.5 font-extrabold tabular-nums">
                                  <span
                                    className={
                                      idx === 0
                                        ? 'text-[#F59E0B]'
                                        : idx === 1
                                          ? 'text-slate-200'
                                          : idx === 2
                                            ? 'text-[#F05A1A]'
                                            : 'text-[#647a98]'
                                    }
                                  >
                                    #{idx + 1}
                                  </span>
                                </td>
                                <td className="max-w-[140px] py-2.5 pr-2">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/25"
                                      style={{ backgroundColor: pl.bodyColor || '#F05A1A' }}
                                      aria-hidden="true"
                                    />
                                    <span className="truncate font-sans text-[12.5px] font-semibold text-white">
                                      {pl.name}
                                    </span>
                                    {isAiRunner && (
                                      <span className="shrink-0 rounded border border-amber-400/40 bg-amber-500/15 px-1 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-300">
                                        AI
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-1.5 text-center">
                                  <span
                                    className={`inline-block rounded border px-1.5 py-0.5 text-[9.5px] font-bold uppercase ${statusTone}`}
                                  >
                                    {statusLabel}
                                  </span>
                                </td>
                                <td className="py-2.5 px-1.5 text-right tabular-nums text-cyan-300">
                                  {pl.mappedPct}%
                                </td>
                                <td className="py-2.5 px-1.5 text-right tabular-nums text-emerald-300">
                                  {distText}
                                </td>
                                <td className="py-2.5 pl-1.5 text-right font-semibold tabular-nums text-white">
                                  {timeText}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <p className="mt-3 text-[11.5px] text-[#7e93b0]">
                        Click any player row to jump directly to their 3D camera.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-1.5 py-12 text-center">
                      <p className="text-[13.5px] font-semibold text-[#cbd5e1]">No standings yet</p>
                      <p className="max-w-xs text-[12.5px] text-[#7e93b0]">
                        Live rank, mapped percentage, distance to finish, and clear time update automatically as racers run.
                      </p>
                    </div>
                  )}
                </aside>
              </div>
            </>
          )}

          {/* ── PVP ONLINE TAB ── */}
          {specHubCategory === 'pvp' && (
            <section className="mx-auto flex w-full max-w-2xl flex-col gap-4 rounded-xl border border-white/[0.1] bg-[#0b1324] p-5 sm:p-6">
              <div className="flex items-center gap-2.5 border-b border-white/[0.08] pb-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#F05A1A]/40 bg-[#F05A1A]/15 text-[#fb923c]">
                  <Zap className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-[17px] font-semibold text-white">
                    PVP Online Rooms
                  </h2>
                  <p className="text-[12.5px] text-[#8da2bf]">
                    Enter a live PVP room code to watch head-to-head MazeBot matches in 3D.
                  </p>
                </div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSpecHubCodeSubmit(p.spec.code);
                }}
                className="flex flex-col gap-2.5 sm:flex-row"
              >
                <input
                  type="text"
                  value={p.spec.code}
                  onChange={(e) => p.spec.setCode(e.target.value.toUpperCase())}
                  placeholder="Enter PVP Room Code (e.g. MZ4K)"
                  maxLength={32}
                  className={`${field} flex-1 font-mono uppercase tracking-wider`}
                />
                <button
                  type="submit"
                  disabled={p.spec.code.trim().length < 4}
                  className="inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#F05A1A] px-5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#d94e12] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  <span>Watch Match</span>
                </button>
              </form>
              {p.spec.codeError && (
                <p className="font-mono text-[11px] text-amber-400">{p.spec.codeError}</p>
              )}
            </section>
          )}

          {/* ── PRACTICE TAB (Auto Preview + Difficulty Selector cleanly separated from Tournament) ── */}
          {specHubCategory === 'practice' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <section className="flex flex-col gap-4 rounded-xl border border-white/[0.1] bg-[#0b1324] p-5 sm:p-6 lg:col-span-7">
                <div className="flex items-center gap-2.5 border-b border-white/[0.08] pb-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#10B981]/40 bg-[#10B981]/15 text-[#34d399]">
                    <Swords className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-[17px] font-semibold text-white">
                      Auto Preview Showcase
                    </h2>
                    <p className="text-[12.5px] text-[#8da2bf]">
                      Watch an autonomous MazeBot explore and solve a live 3D labyrinth.
                    </p>
                  </div>
                </div>

                {diffField}

                <div>
                  <span className={label}>Camera View</span>
                  <Seg
                    value={p.spec.god ? 'god' : 'pov'}
                    onChange={(v) => p.spec.setGod(v === 'god')}
                    items={[
                      { id: 'pov', label: 'Player POV' },
                      { id: 'god', label: 'God View (Full Maze)' },
                    ]}
                  />
                </div>

                <button
                  type="button"
                  onClick={p.spec.autoPreview}
                  className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#F05A1A] px-5 text-[14px] font-semibold text-white transition-colors hover:bg-[#d94e12]"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Launch Auto Preview</span>
                </button>
              </section>

              <section className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.1] bg-[#0b1324] p-5 sm:p-6 lg:col-span-5">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 border-b border-white/[0.08] pb-3">
                    <Eye className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
                    <h2 className="font-display text-[16px] font-semibold text-white">
                      Watch a Practice Room
                    </h2>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#8da2bf]">
                    Have a friend&apos;s Practice room code? Enter it below to spectate their live run in 3D.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSpecHubCodeSubmit(p.spec.code);
                    }}
                    className="flex flex-col gap-2.5"
                  >
                    <input
                      type="text"
                      value={p.spec.code}
                      onChange={(e) => p.spec.setCode(e.target.value.toUpperCase())}
                      placeholder="Practice Room Code"
                      maxLength={32}
                      className={`${field} font-mono uppercase tracking-wider`}
                    />
                    <button
                      type="submit"
                      disabled={p.spec.code.trim().length < 4}
                      className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#0891B2] px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#06B6D4] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      <span>Watch Room in 3D</span>
                    </button>
                  </form>
                  {p.spec.codeError && (
                    <p className="font-mono text-[11px] text-amber-400">{p.spec.codeError}</p>
                  )}
                </div>
              </section>
            </div>
          )}
          {/* ── FINISHED MAZEBOT TOURNAMENT DETAILS MODAL ── */}
          {specFinishedModalTourn && (() => {
            const modalPlayers = specFinishedModalPlayers;
            const modalChampion = modalPlayers[0] ?? null;
            const modalClearedPlayers = modalPlayers.filter(
              (pl) => pl.runStatus === 'FINISHED' && !pl.timedOut,
            );
            const modalFastestMs =
              modalClearedPlayers.length > 0
                ? modalClearedPlayers.reduce<number | null>((best, pl) => {
                    if (pl.clearTimeMs === null) return best;
                    return best === null ? pl.clearTimeMs : Math.min(best, pl.clearTimeMs);
                  }, null)
                : null;
            const modalIsParticipant = isParticipantInMazeTourn(
              specFinishedModalTourn,
              specFinishedModalSnap,
            );
            const modalDiffLabel =
              DIFFICULTIES.find((d) => d.id === specFinishedModalTourn.difficulty)?.label ??
              specFinishedModalTourn.difficulty;

            const watchModalPlayer = (pl: MazeTournamentPlayerRow) => {
              if (!specFinishedModalSnap) return;
              setSpecFinishedModalTournId(null);
              p.spec.watch(specFinishedModalSnap, pl, p.spec.god);
            };

            return (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-[#020408]/85 p-3 sm:p-6"
                role="dialog"
                aria-modal="true"
                aria-labelledby="mazebot-finished-modal-title"
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    setSpecFinishedModalTournId(null);
                  }
                }}
              >
                <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0b1324] shadow-2xl">
                  {/* Modal Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] bg-[#060d19] px-5 py-4">
                    <div className="min-w-0 space-y-1.5">
                      <div className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#22d3ee]">
                        FINISHED MAZEBOT TOURNAMENT
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2
                          id="mazebot-finished-modal-title"
                          className="truncate font-display text-[20px] font-semibold leading-tight text-white"
                        >
                          {specFinishedModalTourn.eventName}
                        </h2>
                        <button
                          type="button"
                          onClick={() => handleCopyShortCode(specFinishedModalTourn.shortCode)}
                          title="Copy 4-character tournament code"
                          className="inline-flex cursor-pointer items-center gap-1 rounded border border-cyan-400/40 bg-cyan-500/12 px-2 py-0.5 font-mono text-[11px] font-bold tracking-widest text-cyan-200 transition-colors hover:bg-cyan-500/20"
                        >
                          <span>{specFinishedModalTourn.shortCode}</span>
                          {copiedCode ? (
                            <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                        <span className="rounded-md border border-white/[0.12] bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#cbd5e1]">
                          {visionModeLabel(specFinishedModalTourn.visionMode)} · {modalDiffLabel}{' '}
                          {difficultySizeLabel(
                            specFinishedModalTourn.difficulty,
                            specFinishedModalTourn.visionMode,
                          )}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider ${
                            modalIsParticipant
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-[#06B6D4]/40 bg-[#06B6D4]/15 text-cyan-200'
                          }`}
                        >
                          {modalIsParticipant ? 'PARTICIPANT' : 'CODE UNLOCKED'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSpecFinishedModalTournId(null)}
                      aria-label="Close finished tournament details"
                      className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.04] px-3 text-[13px] font-semibold text-[#cbd5e1] transition-colors hover:border-white/[0.28] hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      <span>Close</span>
                    </button>
                  </div>

                  {/* Scrollable Modal Body */}
                  <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
                    {/* KPI Strip (3 compact boxes) */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div className="rounded-xl border border-white/[0.08] bg-[#060d19] px-4 py-3">
                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#7e93b0]">
                          Champion
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 truncate font-display text-[16px] font-semibold text-[#fde68a]">
                          <Crown className="h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                          <span className="truncate">{modalChampion ? modalChampion.name : '—'}</span>
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/[0.08] bg-[#060d19] px-4 py-3">
                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#7e93b0]">
                          Fastest Clear
                        </div>
                        <div className="mt-1 font-mono text-[16px] font-bold tabular-nums text-cyan-300">
                          {modalFastestMs !== null ? fmtTime(modalFastestMs) : '—'}
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/[0.08] bg-[#060d19] px-4 py-3">
                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#7e93b0]">
                          Players Cleared
                        </div>
                        <div className="mt-1 font-mono text-[16px] font-bold tabular-nums text-emerald-300">
                          {modalClearedPlayers.length} / {modalPlayers.length}
                        </div>
                      </div>
                    </div>

                    {/* Official Standings Table */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#060d19] p-4">
                      <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                        <div className="flex items-center gap-2">
                          <Trophy className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                          <h3 className="font-display text-[15px] font-semibold text-white">
                            Official Standings
                          </h3>
                        </div>
                        <span className="font-mono text-[11px] font-bold uppercase text-[#8da2bf]">
                          {modalPlayers.length} Racer{modalPlayers.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      {modalPlayers.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-left font-mono text-[12px]">
                            <thead>
                              <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-[#7e93b0]">
                                <th className="py-2 pr-1.5">#</th>
                                <th className="py-2 pr-2">Player</th>
                                <th className="py-2 px-1.5 text-center">Status</th>
                                <th className="py-2 px-1.5 text-right">Mapped %</th>
                                <th className="py-2 px-1.5 text-right">To Finish</th>
                                <th className="py-2 pl-1.5 text-right">Clear Time</th>
                              </tr>
                            </thead>
                            <tbody>
                              {modalPlayers.map((pl, idx) => {
                                const isCleared = pl.runStatus === 'FINISHED' && !pl.timedOut;
                                const isTimedOut = pl.runStatus === 'FINISHED' && Boolean(pl.timedOut);
                                const isDq = pl.runStatus === 'DQ';
                                const isAiRunner = Boolean(pl.isAi || pl.controllerKind === 'ai');
                                const statusLabel = isCleared
                                  ? 'CLEARED'
                                  : isTimedOut
                                    ? 'TIME UP'
                                    : isDq
                                      ? 'DQ'
                                      : pl.runStatus === 'RACING'
                                        ? 'LIVE'
                                        : 'READY';
                                const statusTone = isCleared
                                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                  : isTimedOut
                                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                    : isDq
                                      ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                                      : pl.runStatus === 'RACING'
                                        ? 'border-[#06B6D4]/40 bg-[#06B6D4]/15 text-cyan-200'
                                        : 'border-white/10 bg-white/[0.04] text-[#9eb0c9]';
                                const distText = isCleared
                                  ? '0.0 m'
                                  : typeof pl.distanceToFinishM === 'number'
                                    ? `${pl.distanceToFinishM.toFixed(1)} m`
                                    : '—';
                                const timeText =
                                  pl.clearTimeMs !== null
                                    ? fmtTime(pl.clearTimeMs)
                                    : pl.elapsedMs > 0
                                      ? fmtTime(pl.elapsedMs)
                                      : '—';

                                return (
                                  <tr
                                    key={pl.playerId}
                                    onClick={() => watchModalPlayer(pl)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        watchModalPlayer(pl);
                                      }
                                    }}
                                    tabIndex={0}
                                    role="button"
                                    title={`Inspect ${pl.name} in 3D Spectator camera`}
                                    className="cursor-pointer border-b border-white/[0.05] transition-colors hover:bg-[#06B6D4]/10 focus-visible:bg-[#06B6D4]/15 focus-visible:outline-none"
                                  >
                                    <td className="py-2.5 pr-1.5 font-extrabold tabular-nums">
                                      <span
                                        className={
                                          idx === 0
                                            ? 'text-[#F59E0B]'
                                            : idx === 1
                                              ? 'text-slate-200'
                                              : idx === 2
                                                ? 'text-[#F05A1A]'
                                                : 'text-[#647a98]'
                                        }
                                      >
                                        #{idx + 1}
                                      </span>
                                    </td>
                                    <td className="max-w-[180px] py-2.5 pr-2">
                                      <div className="flex items-center gap-1.5">
                                        <span
                                          className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/25"
                                          style={{ backgroundColor: pl.bodyColor || '#F05A1A' }}
                                          aria-hidden="true"
                                        />
                                        <span className="truncate font-sans text-[12.5px] font-semibold text-white">
                                          {pl.name}
                                        </span>
                                        {isAiRunner && (
                                          <span className="shrink-0 rounded border border-amber-400/40 bg-amber-500/15 px-1 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-300">
                                            AI
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-1.5 text-center">
                                      <span
                                        className={`inline-block rounded border px-1.5 py-0.5 text-[9.5px] font-bold uppercase ${statusTone}`}
                                      >
                                        {statusLabel}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-1.5 text-right tabular-nums text-cyan-300">
                                      {pl.mappedPct}%
                                    </td>
                                    <td className="py-2.5 px-1.5 text-right tabular-nums text-emerald-300">
                                      {distText}
                                    </td>
                                    <td className="py-2.5 pl-1.5 text-right font-semibold tabular-nums text-white">
                                      {timeText}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="py-6 text-center text-[13px] text-[#8da2bf]">
                          No player standings recorded for this tournament.
                        </p>
                      )}
                    </div>

                    {/* Finished Player Trail Maps */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-display text-[15px] font-semibold text-white">
                            Finished Player Trail Maps
                          </h3>
                          <p className="text-[12px] text-[#8da2bf]">
                            Select any player camera to inspect their finished maze in 3D Spectator mode.
                          </p>
                        </div>
                        <div className="w-[172px] shrink-0">
                          <Seg
                            value={p.spec.god ? 'god' : 'pov'}
                            onChange={(v) => p.spec.setGod(v === 'god')}
                            items={[
                              { id: 'pov', label: 'POV' },
                              { id: 'god', label: 'God View' },
                            ]}
                          />
                        </div>
                      </div>

                      {specFinishedModalSnap && specFinishedModalMaze && modalPlayers.length > 0 ? (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {modalPlayers.map((pl, idx) => (
                            <MazeLiveCameraCard
                              key={pl.playerId}
                              tournamentId={specFinishedModalSnap.tournamentId}
                              player={pl}
                              rank={idx + 1}
                              maze={specFinishedModalMaze}
                              viewMode={p.spec.god ? 'god' : 'pov'}
                              onSelect={() => watchModalPlayer(pl)}
                              onView={() => watchModalPlayer(pl)}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/[0.12] bg-[#060d19] py-10 text-center">
                          <Users className="h-6 w-6 text-[#647a98]" aria-hidden="true" />
                          <p className="text-[13.5px] font-semibold text-[#cbd5e1]">
                            No player trail maps available
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </main>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-[#070d19]">
      {/* Signature Ero-MazeBot background: cyan ultrasonic sonar radial + radar rings + maze blueprint */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 26% 52%, rgba(6, 182, 212, 0.13) 0%, rgba(6, 182, 212, 0.04) 36%, transparent 66%), radial-gradient(ellipse at 86% 88%, rgba(8, 145, 178, 0.07) 0%, transparent 55%)',
        }}
      />
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full opacity-[0.09]"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Concentric ultrasonic radar rings centered on the showcase side */}
        <circle cx="380" cy="468" r="140" stroke="#22d3ee" strokeWidth="1" />
        <circle cx="380" cy="468" r="240" stroke="#22d3ee" strokeWidth="1" strokeDasharray="6 8" />
        <circle cx="380" cy="468" r="350" stroke="#22d3ee" strokeWidth="1" />
        <circle cx="380" cy="468" r="470" stroke="#22d3ee" strokeWidth="0.75" strokeDasharray="10 12" />
        {/* Orthogonal maze-corridor blueprint lines */}
        <path
          d="M0 160H180V260H300V160H520V80 M120 0V160 M640 0V220H820V140H1020V260H1200V140H1440 M820 220V380H680V520H840V680H620V900 M980 260V460H1160V380H1340V540H1440 M1160 460V720H1000V820H1440 M0 420H140V600H260V740H120V900 M260 600H480V780H360V900 M480 600V420H620 M0 740H120 M1280 0V140 M1280 720V900"
          stroke="#22d3ee"
          strokeWidth="1.25"
          strokeLinecap="square"
        />
        <rect x="372" y="460" width="16" height="16" stroke="#22d3ee" strokeWidth="1" />
        <rect x="972" y="252" width="16" height="16" stroke="#22d3ee" strokeWidth="1" />
        <rect x="832" y="672" width="16" height="16" stroke="#22d3ee" strokeWidth="1" />
      </svg>

      {/* Readable Top Header Bar (zero backdrop-blur over WebGL) */}
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#020408]/95 px-3 sm:px-6">
        {isRoles ? (
          <a
            href={`${import.meta.env.BASE_URL}?entered=1`}
            onClick={(e) => {
              e.preventDefault();
              p.onExit();
            }}
            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-white/[0.03] px-2.5 text-[13px] font-medium text-[#c7d5e8] transition-colors duration-150 ease-out hover:border-white/[0.24] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020408] sm:gap-2 sm:px-3"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Back to EIRA</span>
            <span className="md:hidden">Back</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (p.menuView === 'tournament') p.tourn.onLeaveBack();
              else if ((p.menuView === 'practice' || p.menuView === 'pvp-queue') && p.visionPicked) p.setVisionPicked(false);
              else p.setMenuView('roles');
            }}
            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-white/[0.03] px-2.5 text-[13px] font-medium text-[#c7d5e8] transition-colors duration-150 ease-out hover:border-white/[0.24] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020408] sm:gap-2 sm:px-3"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">
              {(p.menuView === 'practice' || p.menuView === 'pvp-queue') && p.visionPicked
                ? 'Change mode'
                : 'Back to roles'}
            </span>
            <span className="sm:hidden">
              {(p.menuView === 'practice' || p.menuView === 'pvp-queue') && p.visionPicked
                ? 'Modes'
                : 'Roles'}
            </span>
          </button>
        )}

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <div className="hidden shrink-0 items-center sm:flex">
            <img
              src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
              alt="Erovoutika Robotics and Automation Solutions"
              className="h-9 w-auto shrink-0 object-contain sm:h-11"
            />
          </div>
          <nav
            aria-label="Arena game switcher"
            className="flex shrink-0 items-center gap-0.5 rounded-xl border border-white/[0.1] bg-[#060d19] p-0.5 sm:p-1"
          >
            <a
              href={`${import.meta.env.BASE_URL}soccer.html`}
              className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-[#9eb0c9] transition-colors duration-150 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] sm:px-3 sm:text-[13px]"
            >
              <span className="sm:hidden">Soccer</span>
              <span className="hidden sm:inline">E-Robot Soccer</span>
            </a>
            <a
              href={`${import.meta.env.BASE_URL}maze.html`}
              aria-current="page"
              className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg bg-[#06B6D4] px-2.5 py-1 text-[11.5px] font-bold text-slate-950 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:px-3 sm:text-[13px]"
            >
              <span className="sm:hidden">Maze</span>
              <span className="hidden sm:inline">Ero-MazeBot</span>
            </a>
            <a
              href={`${import.meta.env.BASE_URL}sumo.html`}
              className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-[#9eb0c9] transition-colors duration-150 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] sm:px-3 sm:text-[13px]"
            >
              <span className="sm:hidden">Sumo</span>
              <span className="hidden sm:inline">E-Sumo</span>
            </a>
          </nav>
        </div>

        <div className="hidden shrink-0 items-center gap-1.5 sm:flex sm:gap-2">
          <button
            type="button"
            onClick={p.onHistory}
            aria-label="My History"
            title="My History"
            className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] font-medium text-[#c7d5e8] transition-colors duration-150 ease-out hover:border-cyan-400/50 hover:bg-cyan-500/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020408]"
          >
            <History className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
            <span>My History</span>
          </button>
        </div>
      </header>

      <main
        id="main-content"
        className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 py-6 sm:px-6 lg:py-8"
      >
        {isRoles ? (
          <div className="mx-auto grid w-full max-w-[1160px] grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10">
            {/* Left Column: Ero-MazeBot identity + real 3D robot video showcase */}
            <div className="lg:col-span-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-cyan-300 sm:text-[12px]">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-cyan-400" aria-hidden="true" />
                  <span>ARENA 02 · BLIND LABYRINTH</span>
                </div>
                <button
                  type="button"
                  onClick={p.onHistory}
                  aria-label="My History"
                  className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#06B6D4]/45 bg-[#06B6D4]/12 px-2.5 text-[12px] font-semibold text-[#bae6fd] transition-colors hover:border-[#06B6D4]/75 hover:bg-[#06B6D4]/22 hover:text-white sm:hidden"
                >
                  <History className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
                  <span>My History</span>
                </button>
              </div>

              <h1 className="mt-3 font-display text-[34px] font-bold leading-[1.03] tracking-[-0.03em] text-white sm:text-[44px] lg:text-[50px]">
                Ero-MazeBot
              </h1>

              <p className="mt-3 max-w-[44ch] text-[15px] leading-relaxed text-[#a4b6cf]">
                Choose Sonar Blackout (0.3 m glow), Total Blackout (trail-only radar + Finish Guide), or Open Spotlight (1.5 m lit corridors).
              </p>

              {/* Real 3D Robot Showcase Frame (no caption below visual) */}
              <div className="mt-5 overflow-hidden rounded-2xl border border-cyan-400/35 bg-[#02050b] shadow-[0_24px_56px_-24px_rgba(0,0,0,0.95)]">
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#060d19]/95 px-3.5 py-2 font-mono text-[11px] text-[#9eb0c9]">
                  <span className="shrink-0 font-semibold text-white">Ero-MazeBot V2</span>
                  <span className="truncate text-right text-cyan-300">5× Ultrasonic · 9×9–21×21</span>
                </div>
                <video
                  src={`${import.meta.env.BASE_URL}videos/fleet-mazebot.mp4`}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  className="aspect-[16/10] max-h-[250px] w-full bg-[#02050b] object-cover"
                />
              </div>
            </div>

            {/* Right Column: Role Chooser Cards */}
            <div className="lg:col-span-7">
              <div className="mb-4 flex items-end justify-between gap-4 text-left">
                <h2 className="font-display text-[20px] font-semibold leading-tight tracking-[-0.015em] text-white">
                  Choose your role
                </h2>
                <span className="shrink-0 text-[13px] font-medium text-[#8ba0be]">
                  4 arena modes
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {/* Primary competitive modes */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => p.setMenuView('pvp-queue')}
                    className="group relative flex min-h-[212px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-cyan-400/35 bg-[#081322] p-5 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out hover:-translate-y-[2px] hover:border-cyan-400/80 hover:bg-[#0c1d33] hover:shadow-[0_20px_44px_-22px_rgba(0,0,0,0.85)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020408] sm:p-6"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-cyan-400"
                      aria-hidden="true"
                    />
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-400/35 bg-cyan-500/12 text-cyan-300 transition-colors duration-150 group-hover:border-cyan-400/60 group-hover:bg-cyan-500/20">
                          <Zap className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="text-[13px] font-medium text-cyan-300">Online 1v1</span>
                      </div>
                      <h3 className="mt-4 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                        PVP Online
                      </h3>
                      <p className="mt-1.5 text-[14px] leading-[1.55] text-[#a4b6cf]">
                        Match head-to-head against another online player with live progress.
                      </p>
                    </div>
                    <div className="mt-5">
                      <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0891B2] px-4 text-[14px] font-bold text-slate-950 transition-[background-color,transform] duration-150 ease-out group-hover:bg-[#06B6D4] group-active:scale-[0.985]">
                        <span>Find PVP match</span>
                        <ArrowRight
                          className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-[3px]"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (p.tourn.activeId) p.setMenuView('tournament');
                      else p.onOpenTournamentModal();
                    }}
                    className="group relative flex min-h-[212px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-[#F59E0B]/30 bg-[#0c1526] p-5 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F59E0B]/75 hover:bg-[#111e35] hover:shadow-[0_20px_44px_-22px_rgba(0,0,0,0.85)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020408] sm:p-6"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F59E0B]"
                      aria-hidden="true"
                    />
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/12 text-[#F59E0B] transition-colors duration-150 group-hover:border-[#F59E0B]/55 group-hover:bg-[#F59E0B]/18">
                          <Trophy className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="text-[13px] font-medium text-[#fcd34d]/90">Time-Trial Table</span>
                      </div>
                      <h3 className="mt-4 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#f1f5fb]">
                        Tournament
                      </h3>
                      <p className="mt-1.5 text-[14px] leading-[1.55] text-[#a4b6cf]">
                        Join the live ready-up lobby, wait for the countdown, and race for the fastest clear time.
                      </p>
                    </div>
                    <div className="mt-5">
                      <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-4 text-[14px] font-semibold text-[#fef3c7] transition-[background-color,border-color,transform] duration-150 ease-out group-hover:border-[#F59E0B]/75 group-hover:bg-[#F59E0B]/22 group-active:scale-[0.985]">
                        <span>Enter tournament</span>
                        <ArrowRight
                          className="h-4 w-4 text-[#F59E0B] transition-transform duration-150 ease-out group-hover:translate-x-[3px] group-hover:text-[#fde68a]"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </button>
                </div>

                {/* Secondary watch and practice modes */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => p.setMenuView('spectator')}
                    className="group relative flex min-h-[88px] cursor-pointer items-center gap-4 overflow-hidden rounded-xl border border-[#0EA5E9]/25 bg-[#0a1222] px-5 py-4 text-left transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#0EA5E9]/70 hover:bg-[#101c32] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020408]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#0EA5E9]/85"
                      aria-hidden="true"
                    />
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#0EA5E9]/30 bg-[#0EA5E9]/12 text-[#38bdf8] transition-colors duration-150 group-hover:border-[#0EA5E9]/55 group-hover:bg-[#0EA5E9]/18">
                      <Eye className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[#f1f5fb]">
                        Spectator
                      </h3>
                      <p className="mt-0.5 text-[13.5px] leading-[1.45] text-[#94a8c4]">
                        Browse live MazeBot heats and rankings in 3D.
                      </p>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#38bdf8]/75 transition-[transform,color] duration-150 ease-out group-hover:translate-x-[3px] group-hover:text-[#38bdf8]"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => p.setMenuView('practice')}
                    className="group relative flex min-h-[88px] cursor-pointer items-center gap-4 overflow-hidden rounded-xl border border-[#10B981]/25 bg-[#0a1222] px-5 py-4 text-left transition-[transform,background-color,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#10B981]/70 hover:bg-[#101c32] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020408]"
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#10B981]/85"
                      aria-hidden="true"
                    />
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#10B981]/30 bg-[#10B981]/12 text-[#34d399] transition-colors duration-150 group-hover:border-[#10B981]/55 group-hover:bg-[#10B981]/18">
                      <Swords className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[#f1f5fb]">
                        Practice
                      </h3>
                      <p className="mt-0.5 text-[13.5px] leading-[1.45] text-[#94a8c4]">
                        Choose Sonar Blackout, Total Blackout, or Open Spotlight, then drive with keyboard or QR phones.
                      </p>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#34d399]/75 transition-[transform,color] duration-150 ease-out group-hover:translate-x-[3px] group-hover:text-[#34d399]"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : needsVisionChoice ? (
          <div className="w-full max-w-[1060px] space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3 px-1">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#0c1526] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  {p.menuView === 'pvp-queue' ? (
                    <>
                      <Zap className="h-3 w-3 text-[#F05A1A]" aria-hidden="true" />
                      <span>PVP Online · Step 1 of 2</span>
                    </>
                  ) : (
                    <>
                      <Compass className="h-3 w-3 text-[#34d399]" aria-hidden="true" />
                      <span>Practice · Step 1 of 2</span>
                    </>
                  )}
                </div>
                <h1 className="mt-2 font-display text-[28px] font-bold leading-tight tracking-[-0.025em] text-white sm:text-[34px]">
                  Choose Arena Mode
                </h1>
                <p className="mt-1 text-sm text-[#9eb0c9]">
                  Pick your visibility style and maze size before starting.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* Card 1: Sonar Blackout */}
              <button
                type="button"
                onClick={() => {
                  p.setVisionMode('blind');
                  p.setVisionPicked(true);
                }}
                className="group relative flex min-h-[268px] cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-[#F05A1A]/40 bg-[#080f1d] p-5 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F05A1A] hover:bg-[#0e1729] hover:shadow-[0_24px_48px_-22px_rgba(0,0,0,0.9)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020408] sm:p-6"
              >
                <span className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[#F05A1A]" aria-hidden="true" />
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#F05A1A]/40 bg-[#F05A1A]/15 text-[#fb923c] transition-colors group-hover:bg-[#F05A1A]/25">
                      <Radar className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="rounded-full border border-[#F05A1A]/35 bg-[#F05A1A]/12 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#fdba74]">
                      Blind · Wall Radar
                    </span>
                  </div>
                  <h2 className="mt-4 font-display text-[22px] font-bold leading-tight tracking-[-0.02em] text-white">
                    Sonar Blackout
                  </h2>
                  <p className="mt-2 text-[13.5px] leading-[1.6] text-[#a4b6cf]">
                    Pitch-black corridors with 0.3 m under-car glow, wall-mapping sonar radar, conditional <strong className="text-white">!</strong> alerts, and smooth precision steering.
                  </p>
                </div>
                <div className="mt-5 flex flex-col gap-3">
                  <span className="font-mono text-[11px] font-medium text-slate-400">9×9 · 12×12 · 16×16</span>
                  <span className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#F05A1A] px-4 text-[13.5px] font-bold text-white transition-colors group-hover:bg-[#fb6a2a]">
                    <span>Play Blackout</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-[3px]" aria-hidden="true" />
                  </span>
                </div>
              </button>

              {/* Card 2: Total Blackout */}
              <button
                type="button"
                onClick={() => {
                  p.setVisionMode('total-blackout');
                  p.setVisionPicked(true);
                }}
                className="group relative flex min-h-[268px] cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-[#F43F5E]/45 bg-[#120b14] p-5 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out hover:-translate-y-[2px] hover:border-[#F43F5E] hover:bg-[#190f1c] hover:shadow-[0_24px_48px_-22px_rgba(0,0,0,0.9)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020408] sm:p-6"
              >
                <span
                  className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#F43F5E] to-[#F59E0B]"
                  aria-hidden="true"
                />
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#F43F5E]/45 bg-[#F43F5E]/15 text-[#fb7185] transition-colors group-hover:bg-[#F43F5E]/25">
                      <Compass className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="rounded-full border border-[#F59E0B]/40 bg-[#F43F5E]/15 px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#fde68a]">
                      ULTRA DARK · TRAIL ONLY
                    </span>
                  </div>
                  <h2 className="mt-4 font-display text-[22px] font-bold leading-tight tracking-[-0.02em] text-white">
                    Total Blackout
                  </h2>
                  <p className="mt-2 text-[13.5px] leading-[1.6] text-[#b4bfd1]">
                    Dimmer under-car glow, <strong className="text-white">no walls on minimap</strong> (only your trail + Finish Guide beacon), expanded maps with 5–7 dead ends, and live cm sonar.
                  </p>
                </div>
                <div className="mt-5 flex flex-col gap-3">
                  <span className="font-mono text-[11px] font-medium text-amber-200/80">11×11 · 15×15 · 19×19</span>
                  <span className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#E11D48] px-4 text-[13.5px] font-bold text-white transition-colors group-hover:bg-[#F43F5E]">
                    <span>Play Total Blackout</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-[3px]" aria-hidden="true" />
                  </span>
                </div>
              </button>

              {/* Card 3: Open Spotlight */}
              <button
                type="button"
                onClick={() => {
                  p.setVisionMode('open-eyes');
                  p.setVisionPicked(true);
                }}
                className="group relative flex min-h-[268px] cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-cyan-400/40 bg-[#081322] p-5 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out hover:-translate-y-[2px] hover:border-cyan-400 hover:bg-[#0c1d33] hover:shadow-[0_24px_48px_-22px_rgba(0,0,0,0.9)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020408] sm:p-6"
              >
                <span className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-cyan-400" aria-hidden="true" />
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-300 transition-colors group-hover:bg-cyan-500/25">
                      <Eye className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="rounded-full border border-cyan-400/35 bg-cyan-500/12 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                      Lit Arena · Full
                    </span>
                  </div>
                  <h2 className="mt-4 font-display text-[22px] font-bold leading-tight tracking-[-0.02em] text-white">
                    Open Spotlight
                  </h2>
                  <p className="mt-2 text-[13.5px] leading-[1.6] text-[#a4b6cf]">
                    1.5 m radial lighting reveals every matte corridor across full mazes at full turbo speed.
                  </p>
                </div>
                <div className="mt-5 flex flex-col gap-3">
                  <span className="font-mono text-[11px] font-medium text-slate-400">10×10 · 15×15 · 21×21</span>
                  <span className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#0891B2] px-4 text-[13.5px] font-bold text-slate-950 transition-colors group-hover:bg-[#06B6D4]">
                    <span>Play Spotlight</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-[3px]" aria-hidden="true" />
                  </span>
                </div>
              </button>
            </div>
          </div>
        ) : (
          <div
            className={`w-full ${
              p.menuView === 'tournament' && p.tourn.activeId
                ? 'max-w-[1040px]'
                : p.menuView === 'tournament'
                  ? 'max-w-[680px]'
                  : 'max-w-lg'
            } space-y-4 rounded-xl border border-white/[0.1] bg-[#0c1526] p-5 shadow-2xl sm:p-6`}
          >
            {/* Focused Panel Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  {p.menuView === 'pvp-queue' && <Zap className="h-4 w-4 text-[#F05A1A]" aria-hidden="true" />}
                  {p.menuView === 'tournament' && <Trophy className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />}
                  {p.menuView === 'practice' && <Compass className="h-4 w-4 text-[#34d399]" aria-hidden="true" />}
                  <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-[#f1f5fb]">
                    {p.menuView === 'pvp-queue' && 'PVP Online'}
                    {p.menuView === 'tournament' && (p.tourn.activeId ? 'Tournament Lobby' : 'Select a Tournament')}
                    {p.menuView === 'practice' && 'Practice'}
                  </h1>
                </div>
                <p className="mt-1 text-sm text-[#9eb0c9]">
                  {p.menuView === 'pvp-queue' && 'Match head-to-head against another online player with live progress.'}
                  {p.menuView === 'tournament' &&
                    (p.tourn.activeId
                      ? 'Connect your controller and pick your bot color to lock in your slot.'
                      : 'Choose an active MazeBot tournament or enter its 4-character code.')}
                  {p.menuView === 'practice' && 'Fine-tune your maze size and press Start to enter the ready gate.'}
                </p>
              </div>
              {p.menuView === 'tournament' && p.tourn.activeId && (
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                    p.tourn.status === 'online'
                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                      : p.tourn.status === 'connecting'
                        ? 'border-amber-500/35 bg-amber-500/12 text-amber-300'
                        : 'border-white/10 bg-white/5 text-slate-400'
                  }`}
                >
                  <Radio className="h-3 w-3" aria-hidden="true" />
                  {p.tourn.status === 'online' ? 'Live' : p.tourn.status === 'connecting' ? 'Syncing' : 'Local'}
                </span>
              )}
            </div>

            {/* PRACTICE */}
            {p.menuView === 'practice' && (
              <div className="space-y-3">
                {selectedModeBanner}
                {nameField}
                {diffField}
                {(p.urlSeed || p.urlRoom) && (
                  <p className="font-mono text-xs text-cyan-300">
                    Room link loaded{p.urlRoom ? ` · room ${p.urlRoom}` : ''}
                  </p>
                )}
                <button type="button" className={`${btnPrimary} w-full`} onClick={p.onStart}>
                  Start Practice Run
                </button>
              </div>
            )}

            {/* PVP ONLINE */}
            {p.menuView === 'pvp-queue' && (
              <div className="space-y-3">
                {selectedModeBanner}
                {nameField}
                {diffField}
                {p.tourn.isMobileTouch && (
                  <div>
                    <span className={label}>Touch Controls</span>
                    <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                      {(
                        [
                          { id: 'erovoutika', label: 'Erovoutika' },
                          { id: 'joystick', label: 'Joystick' },
                          { id: 'dpad', label: 'D-Pad' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => p.tourn.setTouchMode(opt.id)}
                          aria-pressed={p.tourn.touchMode === opt.id}
                          className={`min-h-[38px] cursor-pointer rounded-lg border px-2 py-1.5 font-bold transition-colors ${
                            p.tourn.touchMode === opt.id
                              ? 'border-[#F05A1A] bg-[#F05A1A] text-white'
                              : 'border-white/15 bg-[#020408] text-slate-300 hover:border-white/30 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex gap-2">
                  {p.pvp.queueState === 'searching' ? (
                    <button type="button" className={`${btnGhost} flex-1`} onClick={p.pvp.cancel}>Cancel search</button>
                  ) : (
                    <button type="button" className={`${btnPrimary} flex-1`} onClick={p.pvp.join}>Find opponent</button>
                  )}
                </div>
                {p.pvp.queueMsg && (
                  <p className={`font-mono text-xs ${p.pvp.queueState === 'error' ? 'text-amber-400' : 'text-cyan-300'}`}>{p.pvp.queueMsg}</p>
                )}
                <p className="text-xs text-slate-500">Matched players stream live progress (% mapped, time, finish) over the relay.</p>
              </div>
            )}

            {/* TOURNAMENT (2-Step: Select Tournament → 2-Column Lobby with Controller & Bot Color Setup) */}
            {p.menuView === 'tournament' && (
              <div className="space-y-4">
                {!p.tourn.activeId ? (
                  <>
                    {/* Step 1: Select a Tournament picker */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className={label}>Available tournaments</span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {p.tourn.discovered.length} found
                        </span>
                      </div>
                      {p.tourn.discovered.length > 0 ? (
                        <div className="grid grid-cols-1 gap-2">
                          {p.tourn.discovered.map((item) => {
                            const diffMeta = DIFFICULTIES.find((d) => d.id === item.difficulty);
                            return (
                              <button
                                key={item.tournamentId}
                                type="button"
                                onClick={() => p.tourn.connect(item.tournamentId)}
                                className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#060d19] px-3.5 py-3 text-left transition-colors hover:border-[#F59E0B]/60 hover:bg-[#0d1829]"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Trophy className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                                    <span className="truncate font-display text-sm font-semibold text-white">
                                      {item.eventName}
                                    </span>
                                    <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-widest text-[#fde68a]">
                                      {item.shortCode}
                                    </span>
                                    <span
                                      className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${phaseBadgeClass(item.phase)}`}
                                    >
                                      {item.phase}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
                                    <span>
                                      {diffMeta?.label ?? item.difficulty} {difficultySizeLabel(item.difficulty, item.visionMode)}
                                    </span>
                                    <span>·</span>
                                    <span>
                                      {visionModeLabel(item.visionMode)}
                                    </span>
                                    <span>·</span>
                                    <span className="text-slate-300">
                                      {item.readyCount}/{item.totalCount} ready
                                    </span>
                                  </div>
                                </div>
                                <span className="shrink-0 font-mono text-xs font-bold text-[#F59E0B] transition-transform group-hover:translate-x-0.5">
                                  Join →
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-white/15 bg-[#060d19] p-5 text-center text-sm text-slate-400">
                          No MazeBot tournaments found yet. Create one in Management or enter a 4-character code below.
                        </div>
                      )}
                    </div>

                    {/* Compact 4-char Code manual fallback */}
                    <div className="rounded-xl border border-white/10 bg-[#060d19] p-3">
                      <label className={label} htmlFor="tourn-code">
                        Have a 4-character tournament code?
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="tourn-code"
                          className={`${field} font-mono uppercase tracking-widest`}
                          value={p.tourn.codeInput}
                          maxLength={64}
                          placeholder="e.g. M4K9"
                          onChange={(e) => p.tourn.setCodeInput(e.target.value.toUpperCase())}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') p.tourn.connect(p.tourn.codeInput);
                          }}
                        />
                        <button
                          type="button"
                          className={`${btnPrimary} shrink-0 px-4`}
                          onClick={() => p.tourn.connect(p.tourn.codeInput)}
                        >
                          Join
                        </button>
                      </div>
                      {p.tourn.codeError && (
                        <p className="mt-1.5 font-mono text-[11px] text-amber-400">{p.tourn.codeError}</p>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    {/* Step 2: Entered Tournament Lobby */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={p.tourn.onChangeTournament}
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#060d19] px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Change Tournament</span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyShortCode(activeTournShortCode)}
                          className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg border border-[#F59E0B]/45 bg-[#F59E0B]/12 px-3 font-mono text-sm font-bold tracking-[0.18em] text-[#fde68a] transition-colors hover:bg-[#F59E0B]/20"
                          title="Copy 4-character tournament code"
                        >
                          <span>{activeTournShortCode}</span>
                          {copiedCode ? (
                            <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Top Status Banner (NO READY UP button in lobby — players ready up inside the arena) */}
                    <div
                      className={`flex flex-col justify-between gap-2 rounded-xl border px-4 py-3 sm:flex-row sm:items-center ${
                        isMySlotConnected
                          ? 'border-emerald-500/40 bg-emerald-500/[0.12]'
                          : 'border-[#F59E0B]/35 bg-[#F59E0B]/[0.08]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                            isMySlotConnected
                              ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                              : 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]'
                          }`}
                        >
                          {isMySlotConnected ? (
                            <Check className="h-5 w-5" aria-hidden="true" />
                          ) : (
                            <Users className="h-4 w-4" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="font-display text-base font-semibold leading-tight text-white sm:text-lg">
                            {isMySlotConnected ? 'Awaiting Tournament Start' : 'Awaiting Controller Setup'}
                          </div>
                          <div
                            className={`text-xs font-medium ${
                              isMySlotConnected ? 'text-emerald-200/90' : 'text-[#fde68a]/90'
                            }`}
                          >
                            {isMySlotConnected
                              ? `Your slot is locked in (${tournSetupCounts.connectedCount}/${tournSetupCounts.totalCount} slots connected). Please stand by for Management to start the tournament.`
                              : 'Connect your controller and choose your bot color on the right to lock in your slot.'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[11px] font-bold tabular-nums ${
                          isMySlotConnected
                            ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                            : 'border-white/15 bg-[#060d19] text-slate-300'
                        }`}
                      >
                        {tournSetupCounts.connectedCount}/{tournSetupCounts.totalCount} connected
                      </span>
                    </div>

                    {/* 2-Column Lobby: LEFT Slot List Table | RIGHT Global Controller & Bot Color Panel */}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
                      {/* LEFT — Player Name, Config Pills & Slot List Table */}
                      <div className="min-w-0 space-y-3">
                        {nameField}

                        {p.tourn.snapshot && (
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-300">
                            <span className="rounded-md border border-white/10 bg-[#070d19] px-2 py-1">
                              Seed: <strong className="text-white">{p.tourn.snapshot.seed}</strong>
                            </span>
                            <span className="rounded-md border border-white/10 bg-[#070d19] px-2 py-1">
                              {DIFFICULTIES.find((d) => d.id === p.tourn.snapshot?.difficulty)?.label}{' '}
                              {difficultySizeLabel(
                                p.tourn.snapshot.difficulty,
                                normalizeVisionMode(p.tourn.snapshot.visionMode),
                              )}
                            </span>
                            <span className="rounded-md border border-white/10 bg-[#070d19] px-2 py-1">
                              {algoLabel(p.tourn.snapshot.algorithm)}
                            </span>
                            <span className="rounded-md border border-white/10 bg-[#070d19] px-2 py-1">
                              {visionModeLabel(normalizeVisionMode(p.tourn.snapshot.visionMode))}
                            </span>
                            <span className="rounded-md border border-white/10 bg-[#070d19] px-2 py-1">
                              {p.tourn.snapshot.sensorRangeCm} cm
                            </span>
                            <span className="rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-1 font-semibold text-cyan-200">
                              Controls:{' '}
                              {tournControlPolicy === 'joystick'
                                ? 'Joystick Only'
                                : tournControlPolicy === 'erovoutika'
                                  ? 'Erovoutika Only'
                                  : 'Any'}
                            </span>
                          </div>
                        )}

                        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#070d19]">
                          <div className="max-h-[340px] overflow-y-auto overflow-x-auto lg:overflow-x-visible">
                            <table className="w-full table-fixed border-collapse text-left font-mono text-[11px]">
                              <thead className="sticky top-0 z-10 border-b border-white/10 bg-[#0a1222] text-[10px] uppercase tracking-wider text-slate-400">
                                <tr>
                                  <th className="w-8 px-2.5 py-2">#</th>
                                  <th className="px-2 py-2">Player</th>
                                  <th className="w-12 px-1 py-2 text-center">Color</th>
                                  <th className="w-[122px] px-2 py-2">Status</th>
                                  <th className="w-[64px] px-2 py-2 text-right">Mapped</th>
                                  <th className="w-[82px] whitespace-nowrap px-2 py-2 text-right">To Finish</th>
                                  <th className="w-[58px] px-2.5 py-2 text-right">Time</th>
                                </tr>
                              </thead>
                              <tbody>
                                {sortedTournPlayers.map((pl, idx) => {
                                  const isMe = pl.playerId === p.tourn.playerId;
                                  const rowConnected = Boolean(pl.controllerConnected || pl.isAi);
                                  const swatch =
                                    pl.bodyColor && /^#[0-9a-fA-F]{6}$/.test(pl.bodyColor)
                                      ? pl.bodyColor.toUpperCase()
                                      : DEFAULT_CHASSIS_BLACK;
                                  return (
                                    <tr
                                      key={pl.playerId}
                                      className={`border-b border-white/[0.05] ${
                                        rowConnected
                                          ? 'border-l-2 border-l-emerald-400 bg-emerald-500/[0.12]'
                                          : isMe
                                            ? 'border-l-2 border-l-[#F59E0B]/70 bg-[#F59E0B]/[0.05]'
                                            : 'border-l-2 border-l-transparent'
                                      }`}
                                    >
                                      <td className="px-2.5 py-2 text-slate-400">{idx + 1}</td>
                                      <td className="truncate px-2 py-2 font-sans text-xs font-semibold text-white">
                                        <span className="truncate">{pl.name}</span>
                                        {isMe && (
                                          <span className="ml-1.5 rounded bg-[#F59E0B]/20 px-1 py-0.5 align-middle font-mono text-[9px] text-[#fde68a]">
                                            YOU
                                          </span>
                                        )}
                                        {pl.isAi && (
                                          <span className="ml-1.5 rounded bg-cyan-500/20 px-1 py-0.5 align-middle font-mono text-[9px] text-cyan-200">
                                            AI
                                          </span>
                                        )}
                                      </td>
                                      <td className="px-1 py-2 text-center">
                                        <span
                                          className="inline-block h-4 w-4 rounded-full border border-white/40 align-middle"
                                          style={{ backgroundColor: swatch }}
                                          title={swatch}
                                          aria-label={`Color ${swatch}`}
                                        />
                                      </td>
                                      <td className="px-2 py-2">
                                        {pl.runStatus === 'FINISHED' && pl.timedOut ? (
                                          <span className="inline-flex items-center whitespace-nowrap rounded border border-amber-400/50 bg-amber-500/18 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                                            TIME&apos;S UP
                                          </span>
                                        ) : pl.runStatus === 'FINISHED' ? (
                                          <span className="inline-flex items-center whitespace-nowrap rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                            FINISHED
                                          </span>
                                        ) : pl.runStatus === 'RACING' ? (
                                          <span className="inline-flex items-center whitespace-nowrap rounded border border-cyan-400/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                                            RACING
                                          </span>
                                        ) : pl.runStatus === 'DQ' ? (
                                          <span className="inline-flex items-center whitespace-nowrap rounded border border-red-400/40 bg-red-500/15 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                                            DQ
                                          </span>
                                        ) : rowConnected ? (
                                          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                            <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                                            <span>CONNECTED</span>
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center whitespace-nowrap rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-amber-200/90">
                                            NOT CONNECTED
                                          </span>
                                        )}
                                      </td>
                                      <td className="px-2 py-2 text-right tabular-nums text-slate-300">
                                        {Math.round(pl.mappedPct)}%
                                      </td>
                                      <td className="px-2 py-2 text-right tabular-nums">
                                        {pl.runStatus === 'FINISHED' && !pl.timedOut && pl.clearTimeMs !== null ? (
                                          <span className="font-bold text-emerald-300">Cleared</span>
                                        ) : typeof pl.distanceToFinishM === 'number' && Number.isFinite(pl.distanceToFinishM) ? (
                                          <span
                                            className={`font-semibold ${
                                              pl.timedOut ? 'text-amber-300' : 'text-emerald-300'
                                            }`}
                                          >
                                            {pl.distanceToFinishM.toFixed(2)} m
                                          </span>
                                        ) : (
                                          <span className="text-slate-500">—</span>
                                        )}
                                      </td>
                                      <td className="px-2.5 py-2 text-right tabular-nums text-slate-200">
                                        {pl.clearTimeMs !== null
                                          ? fmtTime(pl.clearTimeMs)
                                          : pl.elapsedMs > 0
                                            ? fmtTime(pl.elapsedMs)
                                            : '—'}
                                      </td>
                                    </tr>
                                  );
                                })}
                                {Array.from({ length: openSlotCount }).map((_, i) => (
                                  <tr key={`open-${i}`} className="border-b border-l-2 border-white/[0.04] border-l-transparent text-slate-600">
                                    <td className="px-2.5 py-1.5">{sortedTournPlayers.length + i + 1}</td>
                                    <td className="truncate px-2 py-1.5 italic">OPEN SLOT</td>
                                    <td className="px-1 py-1.5 text-center">—</td>
                                    <td className="px-2 py-1.5">—</td>
                                    <td className="px-2 py-1.5 text-right">—</td>
                                    <td className="px-2 py-1.5 text-right">—</td>
                                    <td className="px-2.5 py-1.5 text-right">—</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            Tournament Code:{' '}
                            <strong className="font-mono tracking-wider text-slate-100">
                              {activeTournShortCode}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(window.location.href)}
                            className="inline-flex cursor-pointer items-center gap-1 font-medium text-slate-300 hover:text-white"
                          >
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            <span>Copy link</span>
                          </button>
                        </div>
                      </div>

                      {/* RIGHT — Global Controller & Bot Color Panel */}
                      <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-white/10 bg-[#070d19] p-4">
                        {isMySlotConnected ? (
                          <div className="flex h-full flex-col justify-between gap-4">
                            <div className="space-y-3">
                              <div className="flex items-center gap-2">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-400/40 bg-emerald-500/20 text-emerald-300">
                                  <Check className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <div>
                                  <h2 className="font-display text-base font-semibold leading-tight text-emerald-200">
                                    Slot Connected
                                  </h2>
                                  <p className="text-[11px] text-slate-400">
                                    Locked in for this tournament heat.
                                  </p>
                                </div>
                              </div>

                              <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.08] p-3 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                                    Bot Color
                                  </span>
                                  <span className="inline-flex items-center gap-2 font-mono font-bold text-white">
                                    <span
                                      className="h-4 w-4 rounded-full border border-white/50"
                                      style={{ backgroundColor: myTournRow?.bodyColor || p.tourn.bodyColor }}
                                    />
                                    <span>{(myTournRow?.bodyColor || p.tourn.bodyColor).toUpperCase()}</span>
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-2">
                                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                                    Controller
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-200">
                                    {myTournRow?.controllerKind === 'keyboard' ? (
                                      <>
                                        <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Keyboard</span>
                                      </>
                                    ) : p.tourn.usingThisPhone ? (
                                      <>
                                        <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>
                                          This Phone (
                                          {tournControlPolicy === 'joystick'
                                            ? 'Joystick'
                                            : tournControlPolicy === 'erovoutika'
                                              ? 'Erovoutika'
                                              : p.tourn.touchMode === 'joystick'
                                                ? 'Joystick'
                                                : p.tourn.touchMode === 'dpad'
                                                  ? 'D-Pad'
                                                  : 'Erovoutika'}
                                          )
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>
                                          Phone
                                          {tournControlPolicy === 'joystick'
                                            ? ' (Joystick)'
                                            : tournControlPolicy === 'erovoutika'
                                              ? ' (Erovoutika)'
                                              : ''}
                                        </span>
                                      </>
                                    )}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                p.tourn.setUsingThisPhone(false);
                                p.tourn.onUpdateSetup({
                                  controllerConnected: false,
                                  controllerKind: null,
                                });
                              }}
                              className={`${btnGhost} min-h-[42px] w-full text-xs`}
                            >
                              Cancel / Change Color &amp; Controls
                            </button>
                          </div>
                        ) : (
                          <>
                            {/* Compact Bot Color Wheel Picker */}
                            <div className="space-y-2 border-b border-white/[0.08] pb-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Bot Color
                                </span>
                                <button
                                  type="button"
                                  onClick={() => p.tourn.setBodyColor(DEFAULT_CHASSIS_BLACK)}
                                  className="inline-flex cursor-pointer items-center rounded-md border border-white/15 bg-white/[0.05] px-2 py-1 font-mono text-[10px] font-semibold text-slate-200 transition-colors hover:border-white/30 hover:bg-white/10 hover:text-white"
                                >
                                  Reset Black
                                </button>
                              </div>
                              <div className="flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-[#040914] p-3">
                                <div className="w-full">
                                  <ColorWheelPicker
                                    value={p.tourn.bodyColor}
                                    onChange={p.tourn.setBodyColor}
                                    size={112}
                                  />
                                </div>
                                <p className="text-center text-[11px] leading-snug text-slate-400">
                                  Syncs live to your 3D MazeBot &amp; leaderboard.
                                </p>
                              </div>
                            </div>

                            {/* Controller Connection Section (strictly obeys controlPolicy) */}
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Controller
                                </span>
                                {tournControlPolicy !== 'any' && (
                                  <span className="rounded-full border border-cyan-400/40 bg-cyan-500/12 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                                    {tournControlPolicy === 'joystick' ? 'Joystick Only' : 'Erovoutika Only'}
                                  </span>
                                )}
                              </div>

                              <div
                                className={`grid gap-1 rounded-lg border border-white/10 bg-[#020408] p-1 ${
                                  tournControlPolicy === 'any'
                                    ? p.tourn.isMobileTouch
                                      ? 'grid-cols-3'
                                      : 'grid-cols-2'
                                    : p.tourn.isMobileTouch
                                      ? 'grid-cols-2'
                                      : 'grid-cols-1'
                                }`}
                              >
                                {p.tourn.isMobileTouch && (
                                  <button
                                    type="button"
                                    onClick={() => setTournControlTab('self')}
                                    aria-pressed={tournControlTab === 'self'}
                                    className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                      tournControlTab === 'self'
                                        ? 'bg-[#10B981] text-slate-950'
                                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                    }`}
                                  >
                                    <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span>This Phone</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setTournControlTab('phone')}
                                  aria-pressed={tournControlTab === 'phone'}
                                  className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                    tournControlTab === 'phone'
                                      ? 'bg-[#06B6D4] text-slate-950'
                                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                  }`}
                                >
                                  <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>{p.tourn.isMobileTouch ? 'Phone QR' : 'Connect Phone'}</span>
                                </button>
                                {tournControlPolicy === 'any' && (
                                  <button
                                    type="button"
                                    onClick={() => setTournControlTab('keyboard')}
                                    aria-pressed={tournControlTab === 'keyboard'}
                                    className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                      tournControlTab === 'keyboard'
                                        ? 'bg-[#F05A1A] text-white'
                                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                    }`}
                                  >
                                    <Keyboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span>Keyboard</span>
                                  </button>
                                )}
                              </div>

                              {tournControlTab === 'self' && p.tourn.isMobileTouch ? (
                                <div className="space-y-2.5 rounded-lg border border-emerald-500/30 bg-[#040914] p-3">
                                  <p className="text-xs leading-relaxed text-slate-300">
                                    Drive directly on this phone with zero-lag on-screen touch controls.
                                  </p>
                                  {tournControlPolicy === 'any' ? (
                                    <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                                      {(
                                        [
                                          { id: 'erovoutika', label: 'Erovoutika' },
                                          { id: 'joystick', label: 'Joystick' },
                                          { id: 'dpad', label: 'D-Pad' },
                                        ] as const
                                      ).map((opt) => (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          onClick={() => p.tourn.setTouchMode(opt.id)}
                                          aria-pressed={p.tourn.touchMode === opt.id}
                                          className={`min-h-[36px] cursor-pointer rounded-md border px-1.5 py-1 font-bold transition-colors ${
                                            p.tourn.touchMode === opt.id
                                              ? 'border-[#10B981] bg-[#10B981] text-slate-950'
                                              : 'border-white/15 bg-[#020408] text-slate-300 hover:border-white/30 hover:text-white'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="rounded-md border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-2 text-center font-mono text-[11px] font-bold text-cyan-200">
                                      Locked by Management:{' '}
                                      {tournControlPolicy === 'joystick' ? 'Joystick Only' : 'Erovoutika Only'}
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (
                                        tournControlPolicy === 'joystick' ||
                                        tournControlPolicy === 'erovoutika'
                                      ) {
                                        p.tourn.setTouchMode(tournControlPolicy);
                                      }
                                      p.tourn.setUsingThisPhone(true);
                                      p.tourn.onUpdateSetup({
                                        controllerConnected: true,
                                        controllerKind: 'phone',
                                        bodyColor: p.tourn.bodyColor,
                                      });
                                    }}
                                    className={`${btn} min-h-[42px] w-full bg-[#10B981] text-xs font-bold text-slate-950 hover:bg-[#34d399]`}
                                  >
                                    Play on This Phone
                                  </button>
                                </div>
                              ) : tournControlPolicy === 'any' && tournControlTab === 'keyboard' ? (
                                <div className="space-y-3 rounded-lg border border-white/10 bg-[#040914] p-3">
                                  <p className="text-xs leading-relaxed text-slate-300">
                                    Drive directly from this computer with <strong className="text-white">WASD / Arrows</strong>, <strong className="text-white">Shift / Space</strong> to boost, and <strong className="text-white">1–9</strong> for speed.
                                  </p>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        p.tourn.setUsingThisPhone(false);
                                        p.tourn.onUpdateSetup({
                                          controllerConnected: true,
                                          controllerKind: 'keyboard',
                                          bodyColor: p.tourn.bodyColor,
                                        });
                                      }}
                                      className={`${btnPrimary} min-h-[42px] w-full text-xs font-bold`}
                                    >
                                      Confirm Keyboard
                                    </button>
                                </div>
                              ) : (
                                  <div className="space-y-2 rounded-lg border border-white/10 bg-[#040914] p-2.5 text-center">
                                    {p.tourn.phone.qr ? (
                                      <img
                                        src={p.tourn.phone.qr}
                                        alt="QR code to connect phone controller"
                                        className="mx-auto h-32 w-32 rounded-lg bg-white p-1"
                                      />
                                    ) : (
                                      <div className="mx-auto flex h-32 w-32 items-center justify-center rounded-lg border border-dashed border-white/15 bg-[#020408] px-2 text-[11px] text-slate-400">
                                        {p.tourn.phone.error ?? 'Creating room…'}
                                      </div>
                                    )}
                                  {p.tourn.phone.code && (
                                    <div className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-[#020408] px-2.5 py-1.5">
                                      <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                                        Room Code
                                      </span>
                                      <span className="font-mono text-sm font-bold tracking-[0.18em] text-[#F05A1A]">
                                        {p.tourn.phone.code}
                                      </span>
                                    </div>
                                  )}
                                  <p
                                    className={`font-mono text-[11px] ${
                                      p.tourn.phone.connected ? 'text-emerald-400' : 'text-slate-400'
                                    }`}
                                  >
                                    {p.tourn.phone.connected
                                      ? '● Phone paired — ready to lock in.'
                                      : '○ Scan QR to pair your phone controller.'}
                                  </p>
                                  {p.tourn.phone.connected && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        p.tourn.onUpdateSetup({
                                          controllerConnected: true,
                                          controllerKind: 'phone',
                                          bodyColor: p.tourn.bodyColor,
                                        })
                                      }
                                      className={`${btn} min-h-[40px] w-full bg-[#10B981] text-xs font-bold text-slate-950 hover:bg-[#34d399]`}
                                    >
                                      Confirm Connected Phone
                                    </button>
                                  )}
                                  {p.tourn.phone.error && (
                                    <p className="text-[11px] text-amber-400">{p.tourn.phone.error}</p>
                                  )}
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <p className="border-t border-white/[0.08] pt-3 text-center font-mono text-[10px] text-slate-500">
              WASD / arrows drive · SHIFT/SPACE boost · 1–9 speed · C camera · M map · P pause · R reset
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
