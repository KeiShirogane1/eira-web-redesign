import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  FlipHorizontal2,
  History,
  LayoutGrid,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  RefreshCw,
  Swords,
  Trophy,
  Unlock,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { createInitialMatchState } from '../physics';
import { createSoccerArenaScene, type SoccerArenaSceneController } from '../scene';
import { createSumoArenaSceneCompat } from '../../sumo-arena/sumoScene';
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
  nextCameraMode,
  pickArenaBackdropFromSeed,
  resolveRobotHex,
  type CameraMode,
  type GameMode,
  type MatchPhase,
  type MatchState,
  type PlayerSlot,
} from '../types';
import {
  connectSpectatorClient,
  connectToManagementHub,
  fetchLiveRoomsFromRelay,
  sanitizeRoomCode,
  type SpectatorBracketItem,
  type SpectatorClient,
  type SpectatorRoomDirectoryItem,
  type SpectatorStateSnapshot,
} from '../wirelessLink';
import {
  getTournamentSyncChannel,
  loadSavedTournamentState,
  TOURNAMENTS_LIST_STORAGE_KEY,
  type ArchivedTournamentRecord,
  type BracketMatch,
  type SavedTournamentSlot,
  type SavedTournamentState,
  type TournamentLeaderboardEntry,
} from './tournamentTypes';
import { BracketConnectorOverlay } from './BracketConnectorOverlay';
import {
  computeTournamentLeaderboard,
  DEFAULT_TOURNAMENT_VISIBILITY,
  extractChampionName,
  formatEventDate,
  formatScheduleWindow,
  getDefaultTournamentEventMeta,
  loadAllTournaments,
  type TournamentVisibilitySettings,
} from './tournamentEngine';
import {
  loadPlayerTournamentHistory,
  PLAYER_HISTORY_STORAGE_KEY,
  PLAYER_HISTORY_UPDATED_EVENT,
  type PersonalTournamentHistoryEntry,
} from '../../shared/playerTournamentHistory';

export interface SpectatorPageProps {
  onBack?: () => void;
  gameFilter?: 'soccer' | 'sumo';
  embeddedModal?: boolean;
  autoWatchLive?: boolean;
  liveOnly?: boolean;
}

type HubCategory = 'tournament' | 'pvp' | 'practice';
type FormatFilter = 'all' | '1v1' | '2v2' | '3v3' | '5v5';

export interface LiveRoomDirectoryEntry {
  roomCode: string;
  gameType?: 'soccer' | 'sumo';
  category: 'pvp' | 'practice';
  mode: GameMode;
  homeName: string;
  awayName: string;
  scoreHome: number;
  scoreAway: number;
  phase: MatchPhase;
  updatedAt: number;
}

const LIVE_ROOMS_STORAGE_KEY = 'erovoutika_live_rooms_v1';
const LIVE_ROOMS_CHANNEL = 'erovoutika-live-rooms-v1';
const LIVE_ROOM_STALE_MS = 16000;
const UNLOCKED_FINISHED_SOCCER_KEY = 'erovoutika_spec_unlocked_soccer_v1';

function isMatchingGameTournament(
  meta?: { gameType?: string } | null,
  gameType?: string | null,
  expectedGame: 'soccer' | 'sumo' = 'soccer',
): boolean {
  return (gameType ?? meta?.gameType ?? 'soccer') === expectedGame;
}

function normalizeTournamentName(name?: string | null): string {
  return (name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeCodeToken(raw?: string | null): string {
  return (raw ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function sanitizeTournamentCodeInput(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
}

function readUnlockedFinishedCodes(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(UNLOCKED_FINISHED_SOCCER_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim().toUpperCase());
  } catch {
    return [];
  }
}

function persistUnlockedFinishedCodes(codes: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(UNLOCKED_FINISHED_SOCCER_KEY, JSON.stringify(codes));
  } catch {
    // ignore storage errors
  }
}

function filterGameArchives(
  archives?: ArchivedTournamentRecord[],
  expectedGame: 'soccer' | 'sumo' = 'soccer',
): ArchivedTournamentRecord[] {
  return (archives ?? []).filter((a) => {
    const ext = a as ArchivedTournamentRecord & {
      gameType?: string;
      eventMeta?: { gameType?: string };
    };
    return isMatchingGameTournament(ext.eventMeta, ext.gameType, expectedGame);
  });
}

function loadGameSlotsFromStorage(
  expectedGame: 'soccer' | 'sumo' = 'soccer',
): SavedTournamentSlot[] {
  return loadAllTournaments()
    .slots.filter((slot) => isMatchingGameTournament(slot.eventMeta, slot.gameType, expectedGame))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

function isSlotFinished(slot: SavedTournamentSlot): boolean {
  return (
    slot.tournamentStatus === 'FINISHED' ||
    Boolean(slot.championName) ||
    Boolean(extractChampionName(slot.bracket ?? []))
  );
}

function isStateFinished(state: SavedTournamentState): boolean {
  return (
    state.tournamentStatus === 'FINISHED' ||
    Boolean(extractChampionName(state.bracket ?? []))
  );
}

function hasActiveSoccerTournamentData(state: SavedTournamentState): boolean {
  return Boolean(
    state.tournamentCreated ||
      (state.seedRooms && state.seedRooms.length > 0) ||
      (state.bracket && state.bracket.length > 0),
  );
}

function slotToSavedTournamentState(
  slot: SavedTournamentSlot,
  archivedTournaments: ArchivedTournamentRecord[],
): SavedTournamentState {
  return {
    tournamentId: slot.id,
    activeSlotId: slot.id,
    tournamentStatus: slot.tournamentStatus,
    tournamentCountdown: null,
    seedRooms: slot.seedRooms,
    bracket: slot.bracket,
    targetScore: slot.targetScore,
    topPlacersCount: slot.topPlacersCount,
    placersAutoMode: slot.placersAutoMode,
    breakdownEnabled: slot.breakdownEnabled,
    breakdownChancePct: slot.breakdownChancePct,
    breakdownRequiredAttackers: slot.breakdownRequiredAttackers,
    controlPolicy: slot.controlPolicy,
    roomCodesByMatchId: {},
    archivedTournaments,
    visibility: slot.visibility ?? { ...DEFAULT_TOURNAMENT_VISIBILITY },
    eventMeta: slot.eventMeta ?? getDefaultTournamentEventMeta(),
    tournamentCreated: true,
    tournamentLocked: Boolean(slot.tournamentLocked),
    updatedAt: slot.updatedAt,
  };
}

interface FinishedSoccerTournament {
  id: string;
  tournamentId: string;
  shortCode?: string;
  eventName: string;
  label: string;
  eventDate?: string;
  startTime?: string;
  endTime?: string;
  completedAt: number;
  format: GameMode;
  championName: string;
  matches: BracketMatch[];
  leaderboard?: TournamentLeaderboardEntry[];
  roomCodes: string[];
  accessSource?: 'participant' | 'code';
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

function syncRoomUrlParam(code: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!code) {
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        window.history.replaceState(null, '', url.toString());
      }
      return;
    }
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
  const upper = name.trim().toUpperCase();
  return !upper || upper === 'TBD' || upper === 'BYE' || upper === 'WAITING';
}

function modeMatchesFilter(mode: GameMode, filter: FormatFilter): boolean {
  if (filter === 'all') return true;
  if (filter === '1v1') return mode === '1v1-cpu' || mode === '2p-1v1';
  if (filter === '2v2') return mode === '2v2-cpu';
  if (filter === '5v5') return mode === '5v5-cpu';
  return mode === '3v3-cpu';
}

function formatModeBadge(mode: GameMode): string {
  if (mode === '5v5-cpu') return '5v5';
  if (mode === '3v3-cpu') return '3v3';
  if (mode === '2v2-cpu') return '2v2';
  if (mode === '1v1-cpu') return '1vCPU';
  return '1v1';
}

function formatPhaseLabel(phase: MatchPhase): { label: string; tone: 'live' | 'paused' | 'ready' | 'done' } {
  if (phase === 'PLAYING' || phase === 'COUNTDOWN') return { label: 'LIVE', tone: 'live' };
  if (phase === 'PAUSED') return { label: 'PAUSED', tone: 'paused' };
  if (phase === 'GAME_OVER') return { label: 'FINAL', tone: 'done' };
  return { label: 'WARMUP', tone: 'ready' };
}

function isFinishedRoomPhase(phase?: string | null): boolean {
  const upper = (phase ?? '').toUpperCase();
  return upper === 'GAME_OVER' || upper === 'FINISHED';
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function readLiveRoomsFromStorage(): LiveRoomDirectoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LIVE_ROOMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, Partial<LiveRoomDirectoryEntry>>;
    if (!parsed || typeof parsed !== 'object') return [];
    const now = Date.now();
    const list: LiveRoomDirectoryEntry[] = [];
    for (const [key, item] of Object.entries(parsed)) {
      if (!item || typeof item !== 'object') continue;
      const roomCode = sanitizeRoomCode(item.roomCode || key);
      if (roomCode.length < 4) continue;
      const updatedAt = typeof item.updatedAt === 'number' ? item.updatedAt : 0;
      if (now - updatedAt > LIVE_ROOM_STALE_MS) continue;
      const category = item.category === 'pvp' || item.category === 'practice' ? item.category : 'practice';
      list.push({
        roomCode,
        gameType: item.gameType === 'sumo' ? 'sumo' : 'soccer',
        category,
        mode: (item.mode as GameMode) || '2p-1v1',
        homeName: (item.homeName || 'HOME').toString().slice(0, 18),
        awayName: (item.awayName || 'AWAY').toString().slice(0, 18),
        scoreHome: typeof item.scoreHome === 'number' ? item.scoreHome : 0,
        scoreAway: typeof item.scoreAway === 'number' ? item.scoreAway : 0,
        phase: (item.phase as MatchPhase) || 'READY',
        updatedAt,
      });
    }
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function formatFilterToGameMode(filter: FormatFilter): GameMode | 'all' {
  if (filter === '1v1') return '2p-1v1';
  if (filter === '2v2') return '2v2-cpu';
  if (filter === '3v3') return '3v3-cpu';
  if (filter === '5v5') return '5v5-cpu';
  return 'all';
}

function computeHudSignature(f: SpectatorStateSnapshot): string {
  const idleDeci = f.idleCountdown === null ? 'n' : String(Math.round(f.idleCountdown * 10));
  const roster = f.robots
    .map((r) => `${r.slot}:${r.playerName ?? ''}:${r.color}:${r.armColor}:${r.isReady ? 1 : 0}`)
    .join(',');
  return [
    f.roomCode,
    f.roomLabel ?? '',
    f.matchTitle ?? '',
    f.matchStakes ?? '',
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

/** Zero-lag static SVG soccer pitch preview card visual (zero WebGL, zero rAF loop) */
function StaticPitchPreviewSvg({
  mode,
  accentHex,
}: {
  mode: GameMode;
  accentHex: string;
}) {
  const isTeamMode = mode === '2v2-cpu' || mode === '3v3-cpu' || mode === '5v5-cpu';
  const leftHex = isTeamMode ? '#0EA5E9' : '#F05A1A';
  const rightHex = isTeamMode ? '#F05A1A' : '#0EA5E9';
  const leftBots =
    mode === '5v5-cpu'
      ? [
          [70, 56],
          [98, 30],
          [98, 82],
          [124, 42],
          [124, 70],
        ]
      : mode === '3v3-cpu'
        ? [
            [78, 56],
            [116, 36],
            [116, 76],
          ]
        : mode === '2v2-cpu'
          ? [
              [86, 40],
              [114, 72],
            ]
          : [[102, 56]];
  const rightBots =
    mode === '5v5-cpu'
      ? [
          [250, 56],
          [222, 30],
          [222, 82],
          [196, 42],
          [196, 70],
        ]
      : mode === '3v3-cpu'
        ? [
            [242, 56],
            [204, 36],
            [204, 76],
          ]
        : mode === '2v2-cpu'
          ? [
              [234, 72],
              [206, 40],
            ]
          : [[218, 56]];

  return (
    <svg
      viewBox="0 0 320 112"
      className="h-28 w-full rounded-lg border border-white/[0.08] bg-[#081526]"
      fill="none"
      aria-hidden="true"
    >
      {/* Subtle pitch turf stripes */}
      <rect x="0" y="0" width="320" height="112" fill="#091a24" />
      <rect x="32" y="8" width="32" height="96" fill="#0d2330" opacity="0.65" />
      <rect x="96" y="8" width="32" height="96" fill="#0d2330" opacity="0.65" />
      <rect x="160" y="8" width="32" height="96" fill="#0d2330" opacity="0.65" />
      <rect x="224" y="8" width="32" height="96" fill="#0d2330" opacity="0.65" />

      {/* Outer field boundary */}
      <rect x="16" y="8" width="288" height="96" rx="10" stroke="#33536b" strokeWidth="1.5" />
      {/* Center line & circle */}
      <line x1="160" y1="8" x2="160" y2="104" stroke="#33536b" strokeWidth="1.2" />
      <circle cx="160" cy="56" r="20" stroke="#33536b" strokeWidth="1.2" />
      {/* Left & right penalty boxes */}
      <rect x="16" y="28" width="34" height="56" stroke="#33536b" strokeWidth="1.2" />
      <rect x="270" y="28" width="34" height="56" stroke="#33536b" strokeWidth="1.2" />
      {/* Left & right goal pockets */}
      <rect x="8" y="38" width="8" height="36" rx="2" fill={leftHex} fillOpacity="0.28" stroke={leftHex} strokeWidth="1.5" />
      <rect x="304" y="38" width="8" height="36" rx="2" fill={rightHex} fillOpacity="0.28" stroke={rightHex} strokeWidth="1.5" />

      {/* Left robots */}
      {leftBots.map(([cx, cy], i) => (
        <g key={`l-${i}`}>
          <circle cx={cx} cy={cy} r="7" fill={leftHex} fillOpacity="0.25" />
          <circle cx={cx} cy={cy} r="4.2" fill={leftHex} stroke="#f8fafc" strokeWidth="1" />
        </g>
      ))}
      {/* Right robots */}
      {rightBots.map(([cx, cy], i) => (
        <g key={`r-${i}`}>
          <circle cx={cx} cy={cy} r="7" fill={rightHex} fillOpacity="0.25" />
          <circle cx={cx} cy={cy} r="4.2" fill={rightHex} stroke="#f8fafc" strokeWidth="1" />
        </g>
      ))}
      {/* Center ball */}
      <circle cx="160" cy="56" r="4.5" fill="#f8fafc" stroke={accentHex} strokeWidth="1.2" />
    </svg>
  );
}

export function SpectatorPage({
  onBack,
  gameFilter = 'soccer',
  embeddedModal = false,
  autoWatchLive = false,
  liveOnly = false,
}: SpectatorPageProps = {}) {
  const isSumoSpectator = gameFilter === 'sumo';
  const gameDisplayName = isSumoSpectator ? 'E-Sumo' : 'E-Robot Soccer';
  // When autoWatchLive is enabled, ignore any stale/finished ?room=XXXX URL param on initial mount
  const initialCode = autoWatchLive ? '' : getInitialRoomCode();
  const [viewMode, setViewMode] = useState<'hub' | 'live'>(() =>
    autoWatchLive || initialCode.length >= 4 ? 'live' : 'hub',
  );

  // Hub state
  const [hubCategory, setHubCategory] = useState<HubCategory>('tournament');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>(isSumoSpectator ? '1v1' : 'all');
  const [tournamentSubView, setTournamentSubView] = useState<'live' | 'finished'>('live');
  const [selectedLiveSlotId, setSelectedLiveSlotId] = useState<string | null>(null);
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('all');
  const [selectedArchiveId, setSelectedArchiveId] = useState<string | null>(null);
  const [finishedDetailArchiveId, setFinishedDetailArchiveId] = useState<string | null>(null);
  const specBracketStageRef = useRef<HTMLDivElement | null>(null);
  const finishedModalBracketStageRef = useRef<HTMLDivElement | null>(null);
  const [finishedModalZoom, setFinishedModalZoom] = useState<number>(0.88);
  const [liveRooms, setLiveRooms] = useState<LiveRoomDirectoryEntry[]>(() =>
    readLiveRoomsFromStorage(),
  );
  const [syncedSoccerState, setSyncedSoccerState] = useState<SavedTournamentState | null>(() => {
    const loaded = loadSavedTournamentState();
    return isMatchingGameTournament(loaded.eventMeta, undefined, gameFilter) ? loaded : null;
  });
  const [soccerArchives, setSoccerArchives] = useState<ArchivedTournamentRecord[]>(() =>
    filterGameArchives(loadSavedTournamentState().archivedTournaments, gameFilter),
  );
  const [soccerSlots, setSoccerSlots] = useState<SavedTournamentSlot[]>(() =>
    loadGameSlotsFromStorage(gameFilter),
  );
  const [playerSoccerHistory, setPlayerSoccerHistory] = useState<PersonalTournamentHistoryEntry[]>(
    () => loadPlayerTournamentHistory(gameFilter),
  );
  const [unlockedFinishedCodes, setUnlockedFinishedCodes] = useState<string[]>(() =>
    readUnlockedFinishedCodes(),
  );
  const [finishedUnlockInput, setFinishedUnlockInput] = useState<string>('');
  const [finishedUnlockFeedback, setFinishedUnlockFeedback] = useState<{
    tone: 'error' | 'success';
    text: string;
  } | null>(null);
  const [hubCodeInput, setHubCodeInput] = useState<string>('');
  const [hubCodeError, setHubCodeError] = useState<string | null>(null);

  // Live 3D spectator state
  const [roomInput, setRoomInput] = useState<string>(initialCode);
  const [activeRoomCode, setActiveRoomCode] = useState<string>(initialCode);
  const [connState, setConnState] = useState<'idle' | 'connecting' | 'connected' | 'disconnected'>(
    () => (initialCode.length >= 4 ? 'connecting' : 'idle'),
  );
  const [hasConnectedOnce, setHasConnectedOnce] = useState<boolean>(false);
  const [hardDisconnected, setHardDisconnected] = useState<boolean>(false);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState<number>(0);
  const [statusMsg, setStatusMsg] = useState<string>('Enter a 4-letter Room Code to spectate');
  const [transferToast, setTransferToast] = useState<string | null>(null);
  const [overtimeFlash, setOvertimeFlash] = useState<boolean>(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('overhead');
  const [flippedOverhead, setFlippedOverhead] = useState<boolean>(false);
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
  const activeRoomCodeRef = useRef<string>(initialCode);
  const connectSeqRef = useRef<number>(0);
  const reconnectAttemptRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const transferTimerRef = useRef<number | null>(null);
  const transferToastTimerRef = useRef<number | null>(null);
  const overtimeFlashTimerRef = useRef<number | null>(null);
  const championSoundTimerRef = useRef<number | null>(null);

  const availableRoomsRef = useRef<SpectatorRoomDirectoryItem[]>([]);
  availableRoomsRef.current = availableRooms;
  const liveSwitchableRoomsRef = useRef<SpectatorRoomDirectoryItem[]>([]);
  const followTargetRef = useRef<PlayerSlot | 'all'>('all');
  followTargetRef.current = followTarget;
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const flippedOverheadRef = useRef<boolean>(flippedOverhead);
  flippedOverheadRef.current = flippedOverhead;

  const povDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  // ============================================================================
  // SPECTATOR HUB DATA SYNC (Live Rooms + Tournament Bracket/Leaderboard)
  // ============================================================================
  useEffect(() => {
    let disposed = false;
    const mergeWithRelay = (relayList: LiveRoomDirectoryEntry[]) => {
      if (disposed) return;
      const localList = readLiveRoomsFromStorage();
      const merged = new Map<string, LiveRoomDirectoryEntry>();
      for (const item of localList) {
        merged.set(item.roomCode, item);
      }
      for (const item of relayList) {
        const cleanCode = sanitizeRoomCode(item.roomCode);
        if (cleanCode.length < 4) continue;
        const prev = merged.get(cleanCode);
        if (!prev || item.updatedAt >= prev.updatedAt) {
          merged.set(cleanCode, { ...item, roomCode: cleanCode });
        }
      }
      setLiveRooms(Array.from(merged.values()).sort((a, b) => b.updatedAt - a.updatedAt));
    };

    const refreshRooms = () => {
      mergeWithRelay([]);
      void fetchLiveRoomsFromRelay().then((relayList) => {
        if (relayList.length > 0) mergeWithRelay(relayList);
      });
    };
    refreshRooms();

    const applyIncomingTournamentState = (raw: SavedTournamentState | null | undefined) => {
      if (disposed || !raw || typeof raw !== 'object') return;
      const incomingArchives = filterGameArchives(raw.archivedTournaments, gameFilter);
      if (incomingArchives.length > 0 || isMatchingGameTournament(raw.eventMeta, undefined, gameFilter)) {
        setSoccerArchives(incomingArchives);
      }
      if (isMatchingGameTournament(raw.eventMeta, undefined, gameFilter)) {
        setSyncedSoccerState(raw);
      } else {
        // Other games' tournaments must NEVER bleed into this game's Spectator Hub
        setSyncedSoccerState(null);
      }
      setSoccerSlots(loadGameSlotsFromStorage(gameFilter));
    };

    const refreshTournamentStores = () => {
      if (disposed) return;
      applyIncomingTournamentState(loadSavedTournamentState());
    };

    const refreshPlayerHistory = () => {
      if (disposed) return;
      setPlayerSoccerHistory(loadPlayerTournamentHistory(gameFilter));
    };

    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === LIVE_ROOMS_STORAGE_KEY) {
        refreshRooms();
      }
      if (
        !e.key ||
        e.key.startsWith('erovoutika-tournament-state') ||
        e.key === TOURNAMENTS_LIST_STORAGE_KEY
      ) {
        refreshTournamentStores();
      }
      if (!e.key || e.key === PLAYER_HISTORY_STORAGE_KEY) {
        refreshPlayerHistory();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(PLAYER_HISTORY_UPDATED_EVENT, refreshPlayerHistory);

    let roomsChannel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        roomsChannel = new BroadcastChannel(LIVE_ROOMS_CHANNEL);
        roomsChannel.onmessage = () => refreshRooms();
      }
    } catch {
      // ignore BroadcastChannel errors
    }

    let tourneyChannel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        tourneyChannel = new BroadcastChannel(getTournamentSyncChannel());
        tourneyChannel.onmessage = (ev) => {
          const data = ev.data as { type?: string; payload?: SavedTournamentState } | null;
          if (data?.type === 'TOURNAMENT_STATE_SYNC' && data.payload) {
            applyIncomingTournamentState(data.payload);
          }
        };
      }
    } catch {
      // ignore BroadcastChannel errors
    }

    const mgmtHub = connectToManagementHub({
      onState: (raw) => {
        if (raw && typeof raw === 'object' && Array.isArray((raw as SavedTournamentState).seedRooms)) {
          applyIncomingTournamentState(raw as SavedTournamentState);
        }
      },
    });

    const pollTimer = window.setInterval(refreshRooms, 2000);

    return () => {
      disposed = true;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(PLAYER_HISTORY_UPDATED_EVENT, refreshPlayerHistory);
      window.clearInterval(pollTimer);
      try {
        roomsChannel?.close();
      } catch {
        // ignore
      }
      try {
        tourneyChannel?.close();
      } catch {
        // ignore
      }
      mgmtHub.disconnect();
    };
  }, []);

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
    sceneRef.current?.setFlippedOverhead(flippedOverhead);
  }, [flippedOverhead]);

  useEffect(() => {
    sceneRef.current?.setSpectateTarget(followTarget);
  }, [followTarget]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Activate Three.js Focus Mode when entering fullscreen in Live 3D Spectator view
  useEffect(() => {
    if (viewMode !== 'live') return;
    const ctrl = sceneRef.current as
      | (SoccerArenaSceneController & { setFocusMode?: (focused: boolean) => void })
      | null;
    ctrl?.setFocusMode?.(isFullscreen);
  }, [isFullscreen, viewMode]);

  // Immediately enforce Management visibility changes (hide Finished or live Bracket overlay)
  useEffect(() => {
    const vis = syncedSoccerState?.visibility ?? DEFAULT_TOURNAMENT_VISIBILITY;
    if (vis.showHistory === false && tournamentSubView === 'finished') {
      setTournamentSubView('live');
    }
    if (vis.showBracket === false && bracketView !== 'hidden') {
      setBracketView('hidden');
    }
  }, [bracketView, syncedSoccerState?.visibility, tournamentSubView]);

  // Mount Three.js 3D Spectator Scene ONLY when viewMode === 'live' (zero WebGL in Hub!)
  useEffect(() => {
    if (viewMode !== 'live') return;
    const container = canvasHostRef.current;
    if (!container) return;

    const scene = isSumoSpectator
      ? createSumoArenaSceneCompat(container, {
          cameraMode: cameraModeRef.current,
          flippedOverhead: flippedOverheadRef.current,
        })
      : createSoccerArenaScene(container, {
          darkMode: true,
          cameraMode: cameraModeRef.current,
          flippedOverhead: flippedOverheadRef.current,
        });
    sceneRef.current = scene;

    const ro = new ResizeObserver(() => scene.resize());
    ro.observe(container);
    const onWindowResize = () => scene.resize();
    const onFsResize = () => {
      window.requestAnimationFrame(() => scene.resize());
    };
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('orientationchange', onWindowResize);
    window.visualViewport?.addEventListener('resize', onWindowResize);
    document.addEventListener('fullscreenchange', onFsResize);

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
        s.arenaBackdrop = nextF.arenaBackdrop ?? pickArenaBackdropFromSeed(nextF.roomCode);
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

        const ballDist = Math.hypot(nextF.ball.x - prevF.ball.x, nextF.ball.z - prevF.ball.z);
        const snapBall = roomOrModeChanged || ballDist > TELEPORT_SNAP_DIST;
        const allowLead = nextF.phase !== 'PAUSED' && nextF.phase !== 'GAME_OVER' && !roomOrModeChanged;
        const leadSec = allowLead ? Math.min(0.035, dt) : 0;
        const smoothAlpha = 1 - Math.exp(-22 * dt);

        if (snapBall) {
          s.ball.x = nextF.ball.x;
          s.ball.z = nextF.ball.z;
        } else {
          const interpBallX = prevF.ball.x + (nextF.ball.x - prevF.ball.x) * t;
          const interpBallZ = prevF.ball.z + (nextF.ball.z - prevF.ball.z) * t;
          const targetBallX = interpBallX + nextF.ball.vx * leadSec;
          const targetBallZ = interpBallZ + nextF.ball.vz * leadSec;
          s.ball.x = s.ball.x + (targetBallX - s.ball.x) * smoothAlpha;
          s.ball.z = s.ball.z + (targetBallZ - s.ball.z) * smoothAlpha;
        }
        s.ball.vx = nextF.ball.vx;
        s.ball.vz = nextF.ball.vz;
        s.ball.radius = nextF.ball.radius;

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
            broken: r.broken,
            repairProgress: r.repairProgress,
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
            dst.broken = rNext.broken;
            dst.repairProgress = rNext.repairProgress;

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
              const rVx = (rNext.x - rPrev.x) / spanSec;
              const rVz = (rNext.z - rPrev.z) / spanSec;
              const interpX = rPrev.x + (rNext.x - rPrev.x) * t;
              const interpZ = rPrev.z + (rNext.z - rPrev.z) * t;
              const targetX = interpX + rVx * leadSec;
              const targetZ = interpZ + rVz * leadSec;
              dst.x = dst.x + (targetX - dst.x) * smoothAlpha;
              dst.z = dst.z + (targetZ - dst.z) * smoothAlpha;
              const dh = normalizeAngleDelta(rNext.heading - rPrev.heading);
              const targetHeading = rPrev.heading + dh * t;
              dst.heading = dst.heading + normalizeAngleDelta(targetHeading - dst.heading) * smoothAlpha;
              dst.vx = rVx;
              dst.vz = rVz;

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
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('orientationchange', onWindowResize);
      window.visualViewport?.removeEventListener('resize', onWindowResize);
      document.removeEventListener('fullscreenchange', onFsResize);
      scene.dispose();
      sceneRef.current = null;
    };
  }, [viewMode, isSumoSpectator]);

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

      setViewMode('live');
      setActiveRoomCode(code);
      activeRoomCodeRef.current = code;
      setHardDisconnected(false);
      if (!embeddedModal) {
        syncRoomUrlParam(code);
      }

      if (!isReconnect) {
        setRoomInput(code);
        setSwitchModalOpen(false);
        setDismissedChampion(false);
        reconnectAttemptRef.current = 0;
        setReconnectAttempt(0);
        setFrameHud(null);
        lastHudSigRef.current = '';
        setFollowTarget('all');
        sceneRef.current?.setSpectateTarget('all');
        interpRef.current = { snapshots: [], needsSnap: true };
        audioStateRef.current = null;
        setOvertimeFlash(false);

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

          if (
            !receivedSplitMetaRef.current &&
            (frame.availableRooms !== undefined || frame.bracket !== undefined)
          ) {
            applyMetaIfChanged(frame.availableRooms ?? [], frame.bracket ?? []);
          }

          const sig = computeHudSignature(frame);
          if (sig !== lastHudSigRef.current) {
            lastHudSigRef.current = sig;
            if (frame.phase !== 'GAME_OVER') {
              setDismissedChampion(false);
            } else if (transferTimerRef.current === null) {
              // Backup auto-advance: if the watched room just finished and Management already opened
              // the winning team's next room (or another active match), follow automatically after a 2.5s beat!
              const rooms = liveSwitchableRoomsRef.current;
              const curCode = activeRoomCodeRef.current;
              const winnerTeam =
                frame.scoreHome >= frame.scoreAway
                  ? frame.teamNames?.home
                  : frame.teamNames?.away;
              const winnerNorm = (winnerTeam || '').trim().toUpperCase();
              const nextRoomWithWinner =
                winnerNorm && winnerNorm !== 'TBD'
                  ? rooms.find(
                      (r) =>
                        r.roomCode !== curCode &&
                        !isFinishedRoomPhase(r.phase) &&
                        (r.teamHome.trim().toUpperCase() === winnerNorm ||
                          r.teamAway.trim().toUpperCase() === winnerNorm),
                    )
                  : undefined;
              const fallbackLiveRoom = !nextRoomWithWinner
                ? rooms.find(
                    (r) =>
                      r.roomCode !== curCode &&
                      !isFinishedRoomPhase(r.phase) &&
                      (r.teamHome !== 'TBD' || r.teamAway !== 'TBD'),
                  )
                : undefined;
              const autoTarget = nextRoomWithWinner ?? fallbackLiveRoom;
              if (autoTarget) {
                const note = nextRoomWithWinner
                  ? `${winnerTeam} won → Following to ${autoTarget.label}…`
                  : `Match complete → Switching to ${autoTarget.label}…`;
                setTransferToast(note);
                transferTimerRef.current = window.setTimeout(() => {
                  transferTimerRef.current = null;
                  connectToRoomRef.current(autoTarget.roomCode, { label: autoTarget.label });
                }, 2500);
              }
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
    [applyMetaIfChanged, clearPendingTimers, embeddedModal, handleAudioAndEvents, roomInput],
  );

  connectToRoomRef.current = connectToRoom;

  const returnToHub = useCallback(() => {
    clearPendingTimers();
    connectSeqRef.current += 1;
    clientRef.current?.disconnect();
    clientRef.current = null;
    if (!embeddedModal) {
      syncRoomUrlParam(null);
    }
    activeRoomCodeRef.current = '';
    hasConnectedOnceRef.current = false;
    setActiveRoomCode('');
    setHasConnectedOnce(false);
    setHardDisconnected(false);
    setSwitchingTo(null);
    setSwitchModalOpen(false);
    setBracketView('hidden');
    setConnState('idle');
    setFrameHud(null);
    lastHudSigRef.current = '';
    interpRef.current = { snapshots: [], needsSnap: true };
    audioStateRef.current = null;
    setViewMode('hub');
  }, [clearPendingTimers, embeddedModal]);

  useEffect(() => {
    if (!autoWatchLive) {
      const initial = getInitialRoomCode();
      if (initial.length >= 4) {
        connectToRoomRef.current(initial);
      }
    }
    return () => {
      clearPendingTimers();
      if (transferToastTimerRef.current !== null) {
        window.clearTimeout(transferToastTimerRef.current);
      }
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, [autoWatchLive, clearPendingTimers]);

  // Build strict set of finished room codes (GAME_OVER / FINISHED / bracket status === 'FINISHED')
  const finishedRoomCodes = useMemo(() => {
    const set = new Set<string>();
    for (const m of bracketItems) {
      if (m.status === 'FINISHED' && m.roomCode) {
        const c = sanitizeRoomCode(m.roomCode);
        if (c.length >= 4) set.add(c);
      }
    }
    if (
      syncedSoccerState &&
      isMatchingGameTournament(syncedSoccerState.eventMeta, undefined, gameFilter)
    ) {
      const codesMap = syncedSoccerState.roomCodesByMatchId ?? {};
      for (const m of syncedSoccerState.bracket ?? []) {
        if (m.status === 'FINISHED') {
          const c = sanitizeRoomCode(codesMap[m.id] || '');
          if (c.length >= 4) set.add(c);
        }
      }
    }
    for (const r of availableRooms) {
      if (isFinishedRoomPhase(r.phase)) {
        const c = sanitizeRoomCode(r.roomCode);
        if (c.length >= 4) set.add(c);
      }
    }
    for (const r of liveRooms) {
      if (isFinishedRoomPhase(r.phase)) {
        const c = sanitizeRoomCode(r.roomCode);
        if (c.length >= 4) set.add(c);
      }
    }
    if (frameHud?.roomCode && isFinishedRoomPhase(frameHud.phase)) {
      const c = sanitizeRoomCode(frameHud.roomCode);
      if (c.length >= 4) set.add(c);
    }
    return set;
  }, [
    availableRooms,
    bracketItems,
    frameHud?.phase,
    frameHud?.roomCode,
    gameFilter,
    liveRooms,
    syncedSoccerState,
  ]);

  // Strictly LIVE-ONLY switchable tournament rooms (never includes GAME_OVER, FINISHED, or bracket FINISHED matches)
  const liveSwitchableRooms = useMemo<SpectatorRoomDirectoryItem[]>(() => {
    const byCode = new Map<string, SpectatorRoomDirectoryItem>();

    const tryAdd = (item: SpectatorRoomDirectoryItem) => {
      const code = sanitizeRoomCode(item.roomCode);
      if (code.length < 4) return;
      if (isFinishedRoomPhase(item.phase) || finishedRoomCodes.has(code)) return;
      if (isTbdTeam(item.teamHome) && isTbdTeam(item.teamAway)) return;
      const existing = byCode.get(code);
      if (!existing) {
        byCode.set(code, { ...item, roomCode: code });
      } else {
        const existingRank =
          existing.phase === 'PLAYING' || existing.phase === 'COUNTDOWN' ? 0 : 1;
        const nextRank = item.phase === 'PLAYING' || item.phase === 'COUNTDOWN' ? 0 : 1;
        if (nextRank < existingRank) {
          byCode.set(code, { ...item, roomCode: code });
        }
      }
    };

    // 1. Live WebSocket tournament room directory
    for (const r of availableRooms) {
      tryAdd(r);
    }

    // 2. Live WebSocket bracket items
    bracketItems.forEach((m, idx) => {
      if (m.isBye || m.status === 'FINISHED' || !m.roomCode) return;
      tryAdd({
        roomId: idx + 1,
        roomCode: m.roomCode,
        label: m.label,
        teamHome: m.homeTeam,
        teamAway: m.awayTeam,
        scoreHome: m.scoreHome,
        scoreAway: m.scoreAway,
        phase: m.status === 'LIVE' ? 'PLAYING' : 'READY',
      });
    });

    // 3. Management Hub / localStorage synced tournament state (instant before WS connects)
    if (
      syncedSoccerState &&
      isMatchingGameTournament(syncedSoccerState.eventMeta, undefined, gameFilter) &&
      !isStateFinished(syncedSoccerState)
    ) {
      const codesMap = syncedSoccerState.roomCodesByMatchId ?? {};
      (syncedSoccerState.bracket ?? []).forEach((m, idx) => {
        if (m.isBye || m.status === 'FINISHED') return;
        const code = sanitizeRoomCode(codesMap[m.id] || '');
        if (code.length < 4) return;
        tryAdd({
          roomId: idx + 1,
          roomCode: code,
          label: m.label,
          teamHome: m.homeTeam,
          teamAway: m.awayTeam,
          scoreHome: m.scoreHome,
          scoreAway: m.scoreAway,
          phase: m.status === 'LIVE' ? 'PLAYING' : 'READY',
        });
      });
    }

    const rankRoom = (phase: string) =>
      phase === 'PLAYING' || phase === 'COUNTDOWN' ? 0 : phase === 'PAUSED' ? 1 : 2;
    return Array.from(byCode.values()).sort((a, b) => rankRoom(a.phase) - rankRoom(b.phase));
  }, [availableRooms, bracketItems, finishedRoomCodes, gameFilter, syncedSoccerState]);

  liveSwitchableRoomsRef.current = liveSwitchableRooms;

  // Auto-connect to the first LIVE tournament room when autoWatchLive is enabled
  useEffect(() => {
    if (!autoWatchLive || viewMode !== 'live') return;
    if (activeRoomCode) return;
    const firstLive = liveSwitchableRooms[0];
    if (firstLive) {
      connectToRoomRef.current(firstLive.roomCode, { label: firstLive.label });
    }
  }, [activeRoomCode, autoWatchLive, liveSwitchableRooms, viewMode]);

  // If the currently spectated room finishes (GAME_OVER), auto-switch to the next LIVE room after a 2.5s winner banner beat
  useEffect(() => {
    if (viewMode !== 'live' || !frameHud || frameHud.phase !== 'GAME_OVER') return;
    if (transferTimerRef.current !== null) return;
    const nextLive = liveSwitchableRooms.find((r) => r.roomCode !== activeRoomCode);
    if (!nextLive) return;
    const note = `Match complete → Switching to ${nextLive.label}…`;
    setTransferToast(note);
    transferTimerRef.current = window.setTimeout(() => {
      transferTimerRef.current = null;
      connectToRoomRef.current(nextLive.roomCode, { label: nextLive.label });
    }, 2500);
  }, [activeRoomCode, frameHud, liveSwitchableRooms, viewMode]);

  // Left/Right arrow carousel strictly cycles through LIVE non-finished rooms only
  const stepRooms = liveSwitchableRooms;
  const currentRoomIdx = stepRooms.findIndex((r) => r.roomCode === activeRoomCode);

  const handleStepRoom = useCallback(
    (delta: -1 | 1) => {
      if (stepRooms.length === 0) return;
      if (stepRooms.length === 1) {
        const only = stepRooms[0];
        if (only && only.roomCode !== activeRoomCode) {
          connectToRoom(only.roomCode, { label: only.label });
        }
        return;
      }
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

  const showNoLiveEmptyState =
    viewMode === 'live' &&
    (autoWatchLive || liveOnly) &&
    !activeRoomCode &&
    liveSwitchableRooms.length === 0 &&
    !switchModalOpen;
  const showJoinModal =
    viewMode === 'live' &&
    !showNoLiveEmptyState &&
    (!hasConnectedOnce || hardDisconnected || switchModalOpen);

  // Broadcast keyboard shortcuts (active only in Live 3D view)
  useEffect(() => {
    if (viewMode !== 'live') return;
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
        setCameraMode((m) => nextCameraMode(m));
      } else if (e.key === 'r' || e.key === 'R') {
        if (cameraModeRef.current !== 'chase') {
          e.preventDefault();
          setFlippedOverhead((f) => !f);
        }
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
    viewMode,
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

  // ============================================================================
  // HUB DERIVED DATA (PVP Online, Practice, Soccer-Only Live & Finished Tournaments)
  // ============================================================================
  const pvpRooms = useMemo(
    () =>
      liveRooms.filter(
        (r) => r.category === 'pvp' && (r.gameType ?? 'soccer') === gameFilter,
      ),
    [gameFilter, liveRooms],
  );
  const practiceRooms = useMemo(
    () =>
      liveRooms.filter(
        (r) =>
          r.category === 'practice' &&
          (r.gameType ?? 'soccer') === gameFilter &&
          modeMatchesFilter(r.mode, formatFilter),
      ),
    [formatFilter, gameFilter, liveRooms],
  );
  const allPracticeCount = useMemo(
    () =>
      liveRooms.filter(
        (r) => r.category === 'practice' && (r.gameType ?? 'soccer') === gameFilter,
      ).length,
    [gameFilter, liveRooms],
  );

  // Strict game-filtered LIVE tournaments (Soccer or E-Sumo only, never includes FINISHED tournaments)
  const liveSoccerTournaments = useMemo<Array<{ id: string; state: SavedTournamentState }>>(() => {
    const items: Array<{ id: string; state: SavedTournamentState }> = [];
    const seenIds = new Set<string>();

    if (
      syncedSoccerState &&
      isMatchingGameTournament(syncedSoccerState.eventMeta, undefined, gameFilter) &&
      hasActiveSoccerTournamentData(syncedSoccerState) &&
      !isStateFinished(syncedSoccerState)
    ) {
      const id =
        syncedSoccerState.activeSlotId || syncedSoccerState.tournamentId || `active-${gameFilter}`;
      seenIds.add(id);
      items.push({ id, state: syncedSoccerState });
    }

    for (const slot of soccerSlots) {
      if (!isMatchingGameTournament(slot.eventMeta, slot.gameType, gameFilter)) continue;
      if (isSlotFinished(slot)) continue;
      if (seenIds.has(slot.id)) continue;
      seenIds.add(slot.id);
      items.push({
        id: slot.id,
        state: slotToSavedTournamentState(slot, soccerArchives),
      });
    }

    return items;
  }, [gameFilter, soccerArchives, soccerSlots, syncedSoccerState]);

  const activeLiveEntry = useMemo(() => {
    if (liveSoccerTournaments.length === 0) return null;
    if (selectedLiveSlotId) {
      const matched = liveSoccerTournaments.find((item) => item.id === selectedLiveSlotId);
      if (matched) return matched;
    }
    return liveSoccerTournaments[0];
  }, [liveSoccerTournaments, selectedLiveSlotId]);

  const activeLiveSoccerState = activeLiveEntry?.state ?? null;

  const visibility: TournamentVisibilitySettings =
    activeLiveSoccerState?.visibility ?? DEFAULT_TOURNAMENT_VISIBILITY;
  const showBracketPublic = visibility.showBracket !== false;
  const showLeaderboardPublic = visibility.showLeaderboard !== false;
  const showHistoryPublic = visibility.showHistory !== false;

  const activeEventMeta = activeLiveSoccerState?.eventMeta ?? null;
  const isTournamentLocked = Boolean(activeLiveSoccerState?.tournamentLocked);

  // Strict game-filtered FINISHED tournaments (before participant-privacy filtering, used for code unlock lookup)
  const allFinishedSoccerTournaments = useMemo<FinishedSoccerTournament[]>(() => {
    const list: FinishedSoccerTournament[] = [];
    const seenIds = new Set<string>();
    const seenEventKeys = new Set<string>();

    const syncedRoomCodes =
      syncedSoccerState && isMatchingGameTournament(syncedSoccerState.eventMeta, undefined, gameFilter)
        ? Object.values(syncedSoccerState.roomCodesByMatchId ?? {})
            .map((c) => normalizeCodeToken(c))
            .filter((c) => c.length >= 4)
        : [];
    const syncedEventNameNorm = normalizeTournamentName(syncedSoccerState?.eventMeta?.eventName);

    const addItem = (item: FinishedSoccerTournament) => {
      const eventKey = `${normalizeTournamentName(item.eventName)}|${normalizeTournamentName(item.championName)}|${item.eventDate ?? ''}`;
      if (seenIds.has(item.id) || (item.eventName && seenEventKeys.has(eventKey))) return;
      seenIds.add(item.id);
      if (item.eventName) seenEventKeys.add(eventKey);
      list.push(item);
    };

    // 1. Public archived tournaments
    for (const a of soccerArchives) {
      if (a.visibleToPublic === false) continue;
      const ext = a as ArchivedTournamentRecord & {
        gameType?: string;
        eventMeta?: { gameType?: string };
        tournamentId?: string;
        shortCode?: string;
        roomCodes?: string[];
        roomCodesByMatchId?: Record<string, string>;
      };
      if (!isMatchingGameTournament(ext.eventMeta, ext.gameType, gameFilter)) continue;
      const eventName = a.eventName || a.label || 'Finished Tournament';
      const extraRoomCodes = [
        ...(Array.isArray(ext.roomCodes) ? ext.roomCodes : []),
        ...Object.values(ext.roomCodesByMatchId ?? {}),
        ...(syncedEventNameNorm && normalizeTournamentName(eventName) === syncedEventNameNorm
          ? syncedRoomCodes
          : []),
      ]
        .map((c) => normalizeCodeToken(c))
        .filter((c) => c.length >= 4);

      addItem({
        id: a.id,
        tournamentId: ext.tournamentId || a.id,
        shortCode: ext.shortCode,
        eventName,
        label: a.label || eventName,
        eventDate: a.eventDate,
        startTime: a.startTime,
        endTime: a.endTime,
        completedAt: a.completedAt,
        format: a.format,
        championName: a.championName || 'Champion',
        matches: a.matches ?? [],
        leaderboard: a.leaderboard,
        roomCodes: Array.from(new Set(extraRoomCodes)),
      });
    }

    // 2. Finished slots from loadAllTournaments()
    for (const slot of soccerSlots) {
      if (!isMatchingGameTournament(slot.eventMeta, slot.gameType, gameFilter)) continue;
      if (!isSlotFinished(slot)) continue;
      const champion = slot.championName || extractChampionName(slot.bracket ?? []) || 'Champion';
      const eventName = slot.eventMeta?.eventName || 'Finished Tournament';
      const matchesSyncedSlot =
        syncedSoccerState &&
        (syncedSoccerState.activeSlotId === slot.id || syncedSoccerState.tournamentId === slot.id);
      addItem({
        id: slot.id,
        tournamentId: slot.id,
        eventName,
        label: eventName,
        eventDate: slot.eventMeta?.eventDate,
        startTime: slot.eventMeta?.startTime,
        endTime: slot.eventMeta?.endTime,
        completedAt: slot.updatedAt || Date.now(),
        format: slot.eventMeta?.format ?? slot.seedRooms[0]?.mode ?? (isSumoSpectator ? '2p-1v1' : '2v2-cpu'),
        championName: champion,
        matches: slot.bracket ?? [],
        roomCodes: matchesSyncedSlot ? syncedRoomCodes : [],
      });
    }

    // 3. Active synced state if it is already FINISHED
    if (
      syncedSoccerState &&
      isMatchingGameTournament(syncedSoccerState.eventMeta, undefined, gameFilter) &&
      isStateFinished(syncedSoccerState)
    ) {
      const id =
        syncedSoccerState.activeSlotId || syncedSoccerState.tournamentId || `finished-active-${gameFilter}`;
      const champion = extractChampionName(syncedSoccerState.bracket ?? []) || 'Champion';
      const eventName = syncedSoccerState.eventMeta?.eventName || 'Finished Tournament';
      addItem({
        id,
        tournamentId: syncedSoccerState.tournamentId || id,
        eventName,
        label: eventName,
        eventDate: syncedSoccerState.eventMeta?.eventDate,
        startTime: syncedSoccerState.eventMeta?.startTime,
        endTime: syncedSoccerState.eventMeta?.endTime,
        completedAt: syncedSoccerState.updatedAt || Date.now(),
        format: syncedSoccerState.eventMeta?.format ?? syncedSoccerState.seedRooms[0]?.mode ?? (isSumoSpectator ? '2p-1v1' : '2v2-cpu'),
        championName: champion,
        matches: syncedSoccerState.bracket ?? [],
        roomCodes: syncedRoomCodes,
      });
    }

    return list.sort((a, b) => b.completedAt - a.completedAt);
  }, [gameFilter, isSumoSpectator, soccerArchives, soccerSlots, syncedSoccerState]);

  // Privacy gate: Finished Soccer tournaments are visible ONLY to participants or code-unlocked watchers
  const visibleFinishedTournaments = useMemo<FinishedSoccerTournament[]>(() => {
    const unlockedTokens = new Set(
      unlockedFinishedCodes.map((c) => normalizeCodeToken(c)).filter(Boolean),
    );

    const visible: FinishedSoccerTournament[] = [];
    for (const item of allFinishedSoccerTournaments) {
      const itemIdToken = normalizeCodeToken(item.id);
      const itemTidToken = normalizeCodeToken(item.tournamentId);
      const itemShortToken = normalizeCodeToken(item.shortCode);
      const itemNameNorm = normalizeTournamentName(item.eventName);

      const isParticipant = playerSoccerHistory.some((h) => {
        const hTid = normalizeCodeToken(h.tournamentId);
        const hShort = normalizeCodeToken(h.shortCode);
        const hName = normalizeTournamentName(h.eventName);
        if (hTid && (hTid === itemIdToken || hTid === itemTidToken)) return true;
        if (hShort && (hShort === itemShortToken || hShort === itemIdToken || hShort === itemTidToken)) {
          return true;
        }
        if (hName && itemNameNorm && hName === itemNameNorm) return true;
        return false;
      });

      const candidateCodes = [
        itemIdToken,
        itemTidToken,
        itemShortToken,
        ...item.roomCodes.map((rc) => normalizeCodeToken(rc)),
      ].filter(Boolean);

      const isUnlockedByCode = candidateCodes.some((c) => unlockedTokens.has(c));

      if (isParticipant || isUnlockedByCode) {
        visible.push({
          ...item,
          accessSource: isParticipant ? 'participant' : 'code',
        });
      }
    }
    return visible;
  }, [allFinishedSoccerTournaments, playerSoccerHistory, unlockedFinishedCodes]);

  const tryUnlockFinishedByCode = useCallback(
    (rawCode: string): FinishedSoccerTournament | null => {
      const token = normalizeCodeToken(rawCode);
      if (token.length < 4) return null;

      const matched = allFinishedSoccerTournaments.find((item) => {
        const candidates = [
          normalizeCodeToken(item.id),
          normalizeCodeToken(item.tournamentId),
          normalizeCodeToken(item.shortCode),
          ...item.roomCodes.map((rc) => normalizeCodeToken(rc)),
        ].filter(Boolean);
        return candidates.includes(token);
      });

      if (!matched) return null;

      setUnlockedFinishedCodes((prev) => {
        const nextSet = new Set(prev.map((c) => normalizeCodeToken(c)).filter(Boolean));
        nextSet.add(token);
        const idTok = normalizeCodeToken(matched.id);
        if (idTok) nextSet.add(idTok);
        const next = Array.from(nextSet);
        persistUnlockedFinishedCodes(next);
        return next;
      });

      setHubCategory('tournament');
      setTournamentSubView('finished');
      setHistoryDateFilter('all');
      setSelectedArchiveId(matched.id);
      setFinishedDetailArchiveId(matched.id);
      setFinishedModalZoom(0.88);
      return matched;
    },
    [allFinishedSoccerTournaments],
  );

  const handleHubCodeSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const rawTrimmed = hubCodeInput.trim();
    const token = normalizeCodeToken(rawTrimmed);
    if (token.length < 4) {
      setHubCodeError('Enter a valid 4+ character code');
      return;
    }
    // Check if this code unlocks a finished Soccer tournament first
    const unlockedFinished = tryUnlockFinishedByCode(rawTrimmed);
    if (unlockedFinished) {
      setHubCodeError(null);
      setHubCodeInput('');
      setFinishedUnlockFeedback({
        tone: 'success',
        text: `Unlocked ${unlockedFinished.eventName}`,
      });
      return;
    }
    const clean = sanitizeRoomCode(rawTrimmed);
    if (clean.length < 4) {
      setHubCodeError('Enter a 4-letter room code');
      return;
    }
    setHubCodeError(null);
    unlockAudio();
    connectToRoom(clean, { manualEntry: true });
  };

  const handleFinishedUnlockSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const rawTrimmed = finishedUnlockInput.trim();
    if (normalizeCodeToken(rawTrimmed).length < 4) {
      setFinishedUnlockFeedback({
        tone: 'error',
        text: 'Enter a room or tournament code (at least 4 characters).',
      });
      return;
    }
    const matched = tryUnlockFinishedByCode(rawTrimmed);
    if (matched) {
      setFinishedUnlockInput('');
      setFinishedUnlockFeedback({
        tone: 'success',
        text: `Unlocked ${matched.eventName}`,
      });
    } else {
      setFinishedUnlockFeedback({
        tone: 'error',
        text: `No finished ${gameDisplayName} tournament matched that code.`,
      });
    }
  };

  const archiveDates = useMemo(() => {
    const dates = new Set<string>();
    for (const a of visibleFinishedTournaments) {
      const d = a.eventDate || new Date(a.completedAt).toISOString().slice(0, 10);
      if (d) dates.add(d);
    }
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [visibleFinishedTournaments]);

  const filteredArchives = useMemo(() => {
    if (historyDateFilter === 'all') return visibleFinishedTournaments;
    return visibleFinishedTournaments.filter((a) => {
      const d = a.eventDate || new Date(a.completedAt).toISOString().slice(0, 10);
      return d === historyDateFilter;
    });
  }, [historyDateFilter, visibleFinishedTournaments]);

  const selectedArchive = useMemo(() => {
    if (filteredArchives.length === 0) return null;
    return filteredArchives.find((a) => a.id === selectedArchiveId) ?? filteredArchives[0];
  }, [filteredArchives, selectedArchiveId]);

  useEffect(() => {
    if (!finishedDetailArchiveId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFinishedDetailArchiveId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finishedDetailArchiveId]);

  const finishedDetailArchive = useMemo(() => {
    if (!finishedDetailArchiveId) return null;
    return (
      visibleFinishedTournaments.find((a) => a.id === finishedDetailArchiveId) ?? null
    );
  }, [finishedDetailArchiveId, visibleFinishedTournaments]);

  const finishedDetailLeaderboard = useMemo(() => {
    if (!finishedDetailArchive) return [];
    if (
      finishedDetailArchive.leaderboard &&
      finishedDetailArchive.leaderboard.length > 0
    ) {
      return finishedDetailArchive.leaderboard;
    }
    return computeTournamentLeaderboard(finishedDetailArchive.matches, undefined);
  }, [finishedDetailArchive]);

  const finishedDetailMainMatches = useMemo(
    () =>
      (finishedDetailArchive?.matches ?? []).filter(
        (m) => !m.placementTier || m.placementTier === 'grand-final',
      ),
    [finishedDetailArchive],
  );

  const finishedDetailPlacementMatches = useMemo(
    () =>
      (finishedDetailArchive?.matches ?? []).filter(
        (m) => Boolean(m.placementTier) && m.placementTier !== 'grand-final' && !m.isBye,
      ),
    [finishedDetailArchive],
  );

  const finishedDetailBracketRounds = useMemo(() => {
    if (finishedDetailMainMatches.length === 0) return [];
    const roundIndices = Array.from(
      new Set(finishedDetailMainMatches.map((m) => m.roundIndex)),
    ).sort((a, b) => a - b);
    return roundIndices.map((r) =>
      finishedDetailMainMatches.filter((m) => m.roundIndex === r),
    );
  }, [finishedDetailMainMatches]);

  const getFinishedSummaryCounts = useCallback((archive: FinishedSoccerTournament) => {
    const matchCount = archive.matches.filter((m) => !m.isBye).length;
    if (archive.leaderboard && archive.leaderboard.length > 0) {
      return { teamCount: archive.leaderboard.length, matchCount };
    }
    const teams = new Set<string>();
    for (const m of archive.matches) {
      if (!isTbdTeam(m.homeTeam)) teams.add(m.homeTeam.trim().toUpperCase());
      if (!m.isBye && !isTbdTeam(m.awayTeam)) teams.add(m.awayTeam.trim().toUpperCase());
    }
    return { teamCount: teams.size, matchCount };
  }, []);

  const activeHubMatches = useMemo(() => {
    if (tournamentSubView === 'finished' && showHistoryPublic && selectedArchive) {
      return selectedArchive.matches.filter((m) => modeMatchesFilter(m.mode, formatFilter));
    }
    return (activeLiveSoccerState?.bracket ?? []).filter((m) =>
      modeMatchesFilter(m.mode, formatFilter),
    );
  }, [
    activeLiveSoccerState?.bracket,
    formatFilter,
    selectedArchive,
    showHistoryPublic,
    tournamentSubView,
  ]);

  const hubMainMatches = useMemo(
    () =>
      activeHubMatches.filter(
        (m) => !m.placementTier || m.placementTier === 'grand-final',
      ),
    [activeHubMatches],
  );

  const hubPlacementMatches = useMemo(
    () =>
      activeHubMatches.filter(
        (m) => Boolean(m.placementTier) && m.placementTier !== 'grand-final' && !m.isBye,
      ),
    [activeHubMatches],
  );

  const hubBracketRounds = useMemo(() => {
    if (hubMainMatches.length === 0) return [];
    const roundIndices = Array.from(new Set(hubMainMatches.map((m) => m.roundIndex))).sort(
      (a, b) => a - b,
    );
    return roundIndices.map((r) => hubMainMatches.filter((m) => m.roundIndex === r));
  }, [hubMainMatches]);

  const [specBracketZoom, setSpecBracketZoom] = useState<number>(0.88);

  const hubLeaderboard = useMemo(() => {
    const modeArg = formatFilterToGameMode(formatFilter);
    if (tournamentSubView === 'finished' && showHistoryPublic && selectedArchive) {
      if (formatFilter === 'all' && selectedArchive.leaderboard && selectedArchive.leaderboard.length > 0) {
        return selectedArchive.leaderboard;
      }
      return computeTournamentLeaderboard(selectedArchive.matches, modeArg);
    }
    return computeTournamentLeaderboard(activeLiveSoccerState?.bracket ?? [], modeArg);
  }, [
    activeLiveSoccerState?.bracket,
    formatFilter,
    selectedArchive,
    showHistoryPublic,
    tournamentSubView,
  ]);

  const roomCodesByMatchId = activeLiveSoccerState?.roomCodesByMatchId ?? {};

  // ============================================================================
  // SPECTATOR HUB VIEW (ZERO WEBGL — INSTANT, ZERO-LAG DIRECTORY)
  // ============================================================================
  if (viewMode === 'hub') {
    const displayedCards = hubCategory === 'pvp' ? pvpRooms : practiceRooms;
    const categoryAccent =
      hubCategory === 'tournament'
        ? '#F59E0B'
        : hubCategory === 'pvp'
          ? '#F05A1A'
          : '#10B981';

    return (
      <div
        className={
          embeddedModal
            ? 'flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-[#070d19] text-[#f1f5fb]'
            : 'flex min-h-[100dvh] flex-col bg-[#070d19] text-[#f1f5fb]'
        }
      >
        {/* Top Navigation & Quick Room Code Bar */}
        <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#070d19]/95 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {onBack && !embeddedModal && (
                <button
                  type="button"
                  onClick={onBack}
                  title="Return to Choose Your Role"
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] font-medium text-[#c7d5e8] transition-colors hover:border-white/[0.24] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Roles</span>
                </button>
              )}

              {embeddedModal && liveSwitchableRooms.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const first = liveSwitchableRooms[0];
                    if (first) connectToRoom(first.roomCode, { label: first.label });
                  }}
                  title="Return to Live 3D Match"
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3 text-[13px] font-semibold text-emerald-200 transition-colors hover:border-emerald-400 hover:bg-emerald-500/25 hover:text-white"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Watch Live ({liveSwitchableRooms.length})</span>
                </button>
              )}

              <div className="flex items-center gap-2.5">
                <img
                  src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
                  alt="Erovoutika"
                  className="hidden h-7 w-auto shrink-0 object-contain sm:block sm:h-8"
                />
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#0EA5E9]/35 bg-[#0EA5E9]/12 text-[#38bdf8]">
                  <Eye className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h1 className="font-display text-[16px] font-semibold leading-tight tracking-[-0.015em] text-[#f1f5fb]">
                    Spectator Hub
                  </h1>
                  <p className="text-[12px] text-[#8da2bf]">
                    Select a match to open the live 3D broadcast
                  </p>
                </div>
              </div>
            </div>

            {/* Compact Room / Tournament Code Direct Entry */}
            <form
              onSubmit={handleHubCodeSubmit}
              className="flex flex-col items-end gap-1"
              aria-label="Join room or unlock finished tournament by code"
            >
              <div className="flex items-center gap-2">
                <div className="relative">
                  <input
                    type="text"
                    value={hubCodeInput}
                    onChange={(e) => {
                      setHubCodeInput(sanitizeTournamentCodeInput(e.target.value));
                      if (hubCodeError) setHubCodeError(null);
                    }}
                    placeholder="ROOM CODE"
                    maxLength={24}
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Room or Tournament Code"
                    className="h-10 w-36 rounded-lg border border-white/[0.14] bg-[#0c1629] px-3 text-center font-mono text-[13px] font-bold uppercase tracking-[0.14em] text-white placeholder:text-[#647a98] focus:border-[#0EA5E9] focus:outline-none sm:w-40"
                  />
                </div>
                <button
                  type="submit"
                  disabled={normalizeCodeToken(hubCodeInput).length < 4}
                  title="Watch live 3D room or unlock a finished Soccer tournament"
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0284C7] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0EA5E9] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Watch</span>
                </button>
              </div>
              {hubCodeError && (
                <span className="text-[11px] font-medium text-rose-400">{hubCodeError}</span>
              )}
            </form>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-5 px-4 py-5 sm:px-6">
          {/* Category Tabs + Mode Filter Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Match categories">
              <button
                type="button"
                role="tab"
                aria-selected={hubCategory === 'tournament'}
                onClick={() => {
                  setHubCategory('tournament');
                  if (formatFilter === '5v5') setFormatFilter('all');
                }}
                title="View Interactive Tournament Bracket, Leaderboard & Previous Tournaments"
                className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-semibold transition-colors ${
                  hubCategory === 'tournament'
                    ? 'border-[#F59E0B]/70 bg-[#F59E0B]/15 text-[#fde68a]'
                    : 'border-white/[0.1] bg-[#0c1526] text-[#9eb0c9] hover:border-white/[0.2] hover:text-white'
                }`}
              >
                <Trophy className="h-4 w-4 text-[#F59E0B]" />
                <span>Tournament</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={hubCategory === 'pvp'}
                onClick={() => setHubCategory('pvp')}
                title="Browse live PVP Online 1v1 matches"
                className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-semibold transition-colors ${
                  hubCategory === 'pvp'
                    ? 'border-[#F05A1A]/70 bg-[#F05A1A]/15 text-[#fed7aa]'
                    : 'border-white/[0.1] bg-[#0c1526] text-[#9eb0c9] hover:border-white/[0.2] hover:text-white'
                }`}
              >
                <Zap className="h-4 w-4 text-[#F05A1A]" />
                <span>PVP Online</span>
                <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#e2e8f0]">
                  {pvpRooms.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={hubCategory === 'practice'}
                onClick={() => setHubCategory('practice')}
                title="Browse live Practice rooms (1vCPU, 1v1, 2v2, 3v3, 5v5)"
                className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-semibold transition-colors ${
                  hubCategory === 'practice'
                    ? 'border-[#10B981]/70 bg-[#10B981]/15 text-[#a7f3d0]'
                    : 'border-white/[0.1] bg-[#0c1526] text-[#9eb0c9] hover:border-white/[0.2] hover:text-white'
                }`}
              >
                <Swords className="h-4 w-4 text-[#10B981]" />
                <span>Practice</span>
                <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#e2e8f0]">
                  {allPracticeCount}
                </span>
              </button>
            </div>

            {/* Right Controls: Format filter (Soccer only; Sumo is strictly 1v1) + Live/Finished toggle */}
            <div className="flex flex-wrap items-center gap-2">
              {!isSumoSpectator && (hubCategory === 'tournament' || hubCategory === 'practice') && (
                <div className="flex items-center rounded-lg border border-white/[0.1] bg-[#0c1526] p-1">
                  {(
                    hubCategory === 'practice'
                      ? (['all', '1v1', '2v2', '3v3', '5v5'] as const)
                      : (['all', '1v1', '2v2', '3v3'] as const)
                  ).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setFormatFilter(fmt)}
                      title={fmt === 'all' ? 'Show all match formats' : `Filter matches to ${fmt} format`}
                      className={`min-h-[32px] cursor-pointer rounded-md px-2.5 font-mono text-[12px] font-bold uppercase transition-colors ${
                        formatFilter === fmt
                          ? 'bg-white/[0.14] text-white'
                          : 'text-[#8da2bf] hover:text-white'
                      }`}
                    >
                      {fmt === 'all' ? 'All' : fmt}
                    </button>
                  ))}
                </div>
              )}

              {hubCategory === 'tournament' && showHistoryPublic && (
                <div className="flex items-center rounded-lg border border-white/[0.1] bg-[#0c1526] p-1">
                  <button
                    type="button"
                    onClick={() => setTournamentSubView('live')}
                    title={`Browse public live ${gameDisplayName} tournaments`}
                    className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[12px] font-semibold transition-colors ${
                      tournamentSubView === 'live'
                        ? 'bg-[#F59E0B]/20 text-[#fde68a]'
                        : 'text-[#8da2bf] hover:text-white'
                    }`}
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    <span>
                      Live{liveSoccerTournaments.length > 0 ? ` (${liveSoccerTournaments.length})` : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTournamentSubView('finished')}
                    title={`View finished ${gameDisplayName} tournaments you participated in or unlocked by code`}
                    className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[12px] font-semibold transition-colors ${
                      tournamentSubView === 'finished'
                        ? 'bg-[#F59E0B]/20 text-[#fde68a]'
                        : 'text-[#8da2bf] hover:text-white'
                    }`}
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>
                      Finished ({visibleFinishedTournaments.length})
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* ================================================================ */}
          {/* TOURNAMENT TAB: Finished List -> Details Modal OR Live 2-Column  */}
          {/* ================================================================ */}
          {hubCategory === 'tournament' && tournamentSubView === 'finished' ? (
            <section className="flex min-h-[420px] flex-1 flex-col rounded-xl border border-white/[0.1] bg-[#0b1324] p-4 sm:p-5">
              {/* Header Bar */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                    <h2 className="font-display text-[17px] font-semibold text-[#f1f5fb]">
                      Finished Soccer Tournaments
                    </h2>
                  </div>
                  <p className="text-[12px] text-[#8da2bf]">Private to participants</p>
                </div>

                {visibleFinishedTournaments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {archiveDates.length > 1 && (
                      <select
                        value={historyDateFilter}
                        onChange={(e) => {
                          setHistoryDateFilter(e.target.value);
                          setSelectedArchiveId(null);
                        }}
                        aria-label="Filter finished tournaments by date"
                        className="h-9 rounded-lg border border-white/[0.14] bg-[#0c1629] px-2.5 text-[12.5px] font-medium text-[#e2e8f0] focus:border-[#F59E0B] focus:outline-none"
                      >
                        <option value="all">
                          All Dates ({visibleFinishedTournaments.length})
                        </option>
                        {archiveDates.map((d) => (
                          <option key={d} value={d}>
                            {formatEventDate(d)}
                          </option>
                        ))}
                      </select>
                    )}

                    <form
                      onSubmit={handleFinishedUnlockSubmit}
                      className="flex flex-wrap items-center gap-1.5"
                      aria-label="Unlock another finished tournament by code"
                    >
                      <input
                        type="text"
                        value={finishedUnlockInput}
                        onChange={(e) => {
                          setFinishedUnlockInput(sanitizeTournamentCodeInput(e.target.value));
                          if (finishedUnlockFeedback) setFinishedUnlockFeedback(null);
                        }}
                        placeholder="ROOM / TOURNAMENT CODE"
                        maxLength={24}
                        autoComplete="off"
                        spellCheck={false}
                        aria-label="Finished tournament unlock code"
                        className="h-9 w-44 rounded-lg border border-white/[0.14] bg-[#0c1629] px-2.5 font-mono text-[11.5px] font-bold uppercase tracking-[0.12em] text-white placeholder:text-[#647a98] focus:border-[#0EA5E9] focus:outline-none sm:w-48"
                      />
                      <button
                        type="submit"
                        disabled={normalizeCodeToken(finishedUnlockInput).length < 4}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0284C7] px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0EA5E9] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                      >
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Unlock</span>
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {visibleFinishedTournaments.length > 0 && finishedUnlockFeedback && (
                <p
                  className={`mb-3.5 rounded-lg border px-3 py-2 text-[12px] font-medium ${
                    finishedUnlockFeedback.tone === 'success'
                      ? 'border-[#10B981]/35 bg-[#10B981]/10 text-[#6ee7b7]'
                      : 'border-rose-500/35 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {finishedUnlockFeedback.text}
                </p>
              )}

              {visibleFinishedTournaments.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-12 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#0EA5E9]/35 bg-[#0EA5E9]/10 text-[#38bdf8]">
                    <Lock className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="space-y-1.5">
                    <p className="font-display text-[16px] font-semibold text-[#f1f5fb]">
                      Unlock Finished Tournament by Code
                    </p>
                    <p className="max-w-md text-[13px] leading-relaxed text-[#8da2bf]">
                      Finished tournaments are private to participants. Enter a room or tournament
                      code shared by a player to watch.
                    </p>
                  </div>
                  <form
                    onSubmit={handleFinishedUnlockSubmit}
                    className="flex w-full max-w-md flex-col items-center gap-2 sm:flex-row"
                    aria-label="Unlock finished tournament by code"
                  >
                    <input
                      type="text"
                      value={finishedUnlockInput}
                      onChange={(e) => {
                        setFinishedUnlockInput(sanitizeTournamentCodeInput(e.target.value));
                        if (finishedUnlockFeedback) setFinishedUnlockFeedback(null);
                      }}
                      placeholder="ROOM OR TOURNAMENT CODE"
                      maxLength={24}
                      autoComplete="off"
                      spellCheck={false}
                      aria-label="Room or tournament code"
                      className="h-10 w-full flex-1 rounded-lg border border-white/[0.14] bg-[#0c1629] px-3.5 text-center font-mono text-[13px] font-bold uppercase tracking-[0.14em] text-white placeholder:text-[#647a98] focus:border-[#0EA5E9] focus:outline-none sm:text-left"
                    />
                    <button
                      type="submit"
                      disabled={normalizeCodeToken(finishedUnlockInput).length < 4}
                      className="inline-flex h-10 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#0EA5E9] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] sm:w-auto"
                    >
                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Unlock</span>
                    </button>
                  </form>
                  {finishedUnlockFeedback && (
                    <p
                      className={`text-[12px] font-medium ${
                        finishedUnlockFeedback.tone === 'success'
                          ? 'text-[#34d399]'
                          : 'text-rose-400'
                      }`}
                    >
                      {finishedUnlockFeedback.text}
                    </p>
                  )}
                </div>
              ) : filteredArchives.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12 text-center">
                  <p className="text-[14px] font-semibold text-[#cbd5e1]">
                    No finished tournaments on this date
                  </p>
                  <button
                    type="button"
                    onClick={() => setHistoryDateFilter('all')}
                    className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-white/[0.14] bg-white/[0.04] px-3.5 text-[12.5px] font-semibold text-[#e2e8f0] transition-colors hover:border-white/[0.25] hover:bg-white/[0.08]"
                  >
                    Show All Dates
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {filteredArchives.map((a) => {
                    const { teamCount, matchCount } = getFinishedSummaryCounts(a);
                    const dateStr = a.eventDate
                      ? formatEventDate(a.eventDate)
                      : formatEventDate(new Date(a.completedAt).toISOString().slice(0, 10));
                    const timeStr =
                      a.startTime || a.endTime
                        ? formatScheduleWindow(a.startTime, a.endTime)
                        : '';
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setSelectedArchiveId(a.id);
                          setFinishedDetailArchiveId(a.id);
                          setFinishedModalZoom(0.88);
                        }}
                        className="group flex cursor-pointer flex-col justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#0f1a30]/90 p-4 text-left transition-[transform,border-color,background-color] duration-150 hover:-translate-y-[2px] hover:border-[#0EA5E9]/65 hover:bg-[#13223d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                      >
                        <div className="flex flex-col gap-2">
                          <div className="flex items-start justify-between gap-2.5">
                            <h3 className="font-display text-[15.5px] font-semibold leading-snug text-[#f1f5fb] group-hover:text-white">
                              {a.eventName || a.label}
                            </h3>
                            {a.accessSource && (
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                                  a.accessSource === 'participant'
                                    ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#6ee7b7]'
                                    : 'border-[#0EA5E9]/45 bg-[#0EA5E9]/15 text-[#7dd3fc]'
                                }`}
                              >
                                {a.accessSource === 'participant' ? (
                                  'PARTICIPANT'
                                ) : (
                                  <>
                                    <Unlock className="h-2.5 w-2.5" aria-hidden="true" />
                                    CODE UNLOCKED
                                  </>
                                )}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#9eb0c9]">
                            {dateStr && (
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                                <span>{dateStr}</span>
                              </span>
                            )}
                            {timeStr && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5 text-[#0EA5E9]" aria-hidden="true" />
                                <span>{timeStr}</span>
                              </span>
                            )}
                          </div>

                          <div className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-[#F59E0B]/25 bg-[#F59E0B]/[0.08] px-2.5 py-1 font-mono text-[11.5px] font-bold text-[#fde68a]">
                            <Crown className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                            <span>Champion: {a.championName}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                          <span className="font-mono text-[11.5px] font-semibold tabular-nums text-[#8da2bf]">
                            {teamCount} {teamCount === 1 ? 'Team' : 'Teams'} · {matchCount}{' '}
                            {matchCount === 1 ? 'Match' : 'Matches'}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#0EA5E9]/35 bg-[#0EA5E9]/10 px-2.5 py-1 font-mono text-[11px] font-bold text-[#7dd3fc] transition-colors group-hover:border-[#0EA5E9]/70 group-hover:bg-[#0EA5E9]/20 group-hover:text-white">
                            <span>View Details</span>
                            <ChevronRight
                              className="h-3.5 w-3.5 transition-transform group-hover:translate-x-[2px]"
                              aria-hidden="true"
                            />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ) : hubCategory === 'tournament' ? (
            <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_350px]">
              {/* Left / Main Area: Interactive Tournament Bracket */}
              <section className="flex min-h-[420px] flex-col rounded-xl border border-white/[0.1] bg-[#0b1324] p-4 sm:p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Trophy className="h-4 w-4 text-[#F59E0B]" />
                      <h2 className="font-display text-[17px] font-semibold text-[#f1f5fb]">
                        {tournamentSubView === 'finished'
                          ? selectedArchive?.eventName ||
                            selectedArchive?.label ||
                            `Finished ${gameDisplayName} Tournaments`
                          : activeEventMeta?.eventName || `${gameDisplayName} Tournaments`}
                      </h2>
                      {tournamentSubView === 'live' && activeLiveSoccerState && isTournamentLocked && (
                        <span className="inline-flex items-center gap-1 rounded border border-rose-500/50 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-rose-300">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          LOCKED
                        </span>
                      )}
                      {tournamentSubView === 'finished' && selectedArchive?.accessSource && (
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                            selectedArchive.accessSource === 'participant'
                              ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#6ee7b7]'
                              : 'border-[#0EA5E9]/45 bg-[#0EA5E9]/15 text-[#7dd3fc]'
                          }`}
                        >
                          {selectedArchive.accessSource === 'participant' ? (
                            'PARTICIPANT'
                          ) : (
                            <>
                              <Unlock className="h-2.5 w-2.5" aria-hidden="true" />
                              CODE UNLOCKED
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    {tournamentSubView === 'live' && activeEventMeta ? (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#9eb0c9]">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                          <span>{formatEventDate(activeEventMeta.eventDate)}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#0EA5E9]" aria-hidden="true" />
                          <span>
                            {formatScheduleWindow(activeEventMeta.startTime, activeEventMeta.endTime)}
                          </span>
                        </span>
                      </div>
                    ) : tournamentSubView === 'finished' && selectedArchive ? (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#9eb0c9]">
                        {selectedArchive.eventDate && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                            <span>{formatEventDate(selectedArchive.eventDate)}</span>
                          </span>
                        )}
                        {(selectedArchive.startTime || selectedArchive.endTime) && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-[#0EA5E9]" aria-hidden="true" />
                            <span>
                              {formatScheduleWindow(selectedArchive.startTime, selectedArchive.endTime)}
                            </span>
                          </span>
                        )}
                        <span className="font-mono text-[11px] font-bold text-[#fde68a]">
                          Champion: {selectedArchive.championName}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {tournamentSubView === 'live' && liveSoccerTournaments.length > 1 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={activeLiveEntry?.id ?? ''}
                        onChange={(e) => setSelectedLiveSlotId(e.target.value)}
                        aria-label="Select live Soccer tournament"
                        className="h-9 max-w-[260px] rounded-lg border border-white/[0.14] bg-[#0c1629] px-2.5 text-[12.5px] font-medium text-[#e2e8f0] focus:border-[#F59E0B] focus:outline-none"
                      >
                        {liveSoccerTournaments.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.state.eventMeta?.eventName || item.id}
                          </option>
                        ))}
                      </select>
                      <span className="text-[12px] text-[#8da2bf]">
                        Click any active match to watch in 3D
                      </span>
                    </div>
                  ) : tournamentSubView === 'finished' && visibleFinishedTournaments.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={historyDateFilter}
                        onChange={(e) => {
                          setHistoryDateFilter(e.target.value);
                          setSelectedArchiveId(null);
                        }}
                        aria-label="Filter finished tournaments by date"
                        className="h-9 rounded-lg border border-white/[0.14] bg-[#0c1629] px-2.5 text-[12.5px] font-medium text-[#e2e8f0] focus:border-[#F59E0B] focus:outline-none"
                      >
                        <option value="all">All Dates ({visibleFinishedTournaments.length})</option>
                        {archiveDates.map((d) => (
                          <option key={d} value={d}>
                            {formatEventDate(d)}
                          </option>
                        ))}
                      </select>

                      <select
                        value={selectedArchive?.id ?? ''}
                        onChange={(e) => setSelectedArchiveId(e.target.value)}
                        aria-label="Select finished tournament"
                        className="h-9 max-w-[300px] rounded-lg border border-white/[0.14] bg-[#0c1629] px-2.5 text-[12.5px] font-medium text-[#e2e8f0] focus:border-[#F59E0B] focus:outline-none"
                      >
                        {filteredArchives.map((a) => {
                          const name = a.eventName || a.label;
                          const dateStr = a.eventDate ? formatEventDate(a.eventDate) : '';
                          const timeStr =
                            a.startTime || a.endTime
                              ? formatScheduleWindow(a.startTime, a.endTime)
                              : '';
                          const parts = [name, dateStr, timeStr, `Winner: ${a.championName}`].filter(
                            Boolean,
                          );
                          return (
                            <option key={a.id} value={a.id}>
                              {parts.join(' · ')}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  ) : (
                    <span className="text-[12.5px] text-[#8da2bf]">
                      {tournamentSubView === 'live'
                        ? activeLiveSoccerState
                          ? 'Click any active match to watch in 3D'
                          : 'Public live directory'
                        : 'Private to participants'}
                    </span>
                  )}
                </div>

                {/* Compact Finished Tournament Unlock Bar (shown whenever user already has 1+ finished tournaments) */}
                {tournamentSubView === 'finished' && visibleFinishedTournaments.length > 0 && (
                  <form
                    onSubmit={handleFinishedUnlockSubmit}
                    className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-white/[0.08] bg-[#070d19]/80 px-3 py-2.5"
                    aria-label="Unlock another finished tournament by code"
                  >
                    <div className="flex items-center gap-2 text-[12px] text-[#9eb0c9]">
                      <Lock className="h-3.5 w-3.5 shrink-0 text-[#0EA5E9]" aria-hidden="true" />
                      <span>Unlock another finished tournament with a player-shared code</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={finishedUnlockInput}
                        onChange={(e) => {
                          setFinishedUnlockInput(sanitizeTournamentCodeInput(e.target.value));
                          if (finishedUnlockFeedback) setFinishedUnlockFeedback(null);
                        }}
                        placeholder="ROOM / TOURNAMENT CODE"
                        maxLength={24}
                        autoComplete="off"
                        spellCheck={false}
                        aria-label="Finished tournament unlock code"
                        className="h-8 w-44 rounded-md border border-white/[0.14] bg-[#0c1629] px-2.5 font-mono text-[11.5px] font-bold uppercase tracking-[0.12em] text-white placeholder:text-[#647a98] focus:border-[#0EA5E9] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={normalizeCodeToken(finishedUnlockInput).length < 4}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#0284C7] px-3 text-[12px] font-semibold text-white transition-colors hover:bg-[#0EA5E9] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                      >
                        <Unlock className="h-3 w-3" aria-hidden="true" />
                        <span>Unlock</span>
                      </button>
                    </div>
                    {finishedUnlockFeedback && (
                      <p
                        className={`w-full text-[11.5px] font-medium ${
                          finishedUnlockFeedback.tone === 'success'
                            ? 'text-[#34d399]'
                            : 'text-rose-400'
                        }`}
                      >
                        {finishedUnlockFeedback.text}
                      </p>
                    )}
                  </form>
                )}

                {!showBracketPublic && tournamentSubView === 'live' && activeLiveSoccerState ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center">
                    <Lock className="h-7 w-7 text-[#647a98]" />
                    <p className="text-[14px] font-semibold text-[#cbd5e1]">
                      Bracket hidden by Management
                    </p>
                    <p className="max-w-xs text-[13px] text-[#7e93b0]">
                      Use a direct 4-letter Room Code above if you have a match code.
                    </p>
                  </div>
                ) : tournamentSubView === 'finished' && visibleFinishedTournaments.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-12 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#0EA5E9]/35 bg-[#0EA5E9]/10 text-[#38bdf8]">
                      <Lock className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="space-y-1.5">
                      <p className="font-display text-[16px] font-semibold text-[#f1f5fb]">
                        Unlock Finished Tournament by Code
                      </p>
                      <p className="max-w-md text-[13px] leading-relaxed text-[#8da2bf]">
                        Finished tournaments are private to participants. Enter a room or tournament
                        code shared by a player to watch.
                      </p>
                    </div>
                    <form
                      onSubmit={handleFinishedUnlockSubmit}
                      className="flex w-full max-w-md flex-col items-center gap-2 sm:flex-row"
                      aria-label="Unlock finished tournament by code"
                    >
                      <input
                        type="text"
                        value={finishedUnlockInput}
                        onChange={(e) => {
                          setFinishedUnlockInput(sanitizeTournamentCodeInput(e.target.value));
                          if (finishedUnlockFeedback) setFinishedUnlockFeedback(null);
                        }}
                        placeholder="ROOM OR TOURNAMENT CODE"
                        maxLength={24}
                        autoComplete="off"
                        spellCheck={false}
                        aria-label="Room or tournament code"
                        className="h-10 w-full flex-1 rounded-lg border border-white/[0.14] bg-[#0c1629] px-3.5 text-center font-mono text-[13px] font-bold uppercase tracking-[0.14em] text-white placeholder:text-[#647a98] focus:border-[#0EA5E9] focus:outline-none sm:text-left"
                      />
                      <button
                        type="submit"
                        disabled={normalizeCodeToken(finishedUnlockInput).length < 4}
                        className="inline-flex h-10 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#0EA5E9] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] sm:w-auto"
                      >
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Unlock</span>
                      </button>
                    </form>
                    {finishedUnlockFeedback && (
                      <p
                        className={`text-[12px] font-medium ${
                          finishedUnlockFeedback.tone === 'success'
                            ? 'text-[#34d399]'
                            : 'text-rose-400'
                        }`}
                      >
                        {finishedUnlockFeedback.text}
                      </p>
                    )}
                  </div>
                ) : tournamentSubView === 'live' && !activeLiveSoccerState ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2.5 py-12 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#F59E0B]">
                      <Trophy className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="font-display text-[16px] font-semibold text-[#f1f5fb]">
                      No active {gameDisplayName} tournaments
                    </p>
                    <p className="max-w-sm text-[13px] leading-relaxed text-[#8da2bf]">
                      Live {gameDisplayName} brackets appear here as soon as Management creates one.
                      You can also enter a Room Code above or switch to Finished.
                    </p>
                  </div>
                ) : hubBracketRounds.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center">
                    <Trophy className="h-7 w-7 text-[#647a98]" />
                    <p className="text-[14px] font-semibold text-[#cbd5e1]">
                      No active tournament matches{formatFilter !== 'all' ? ` for ${formatFilter}` : ''}
                    </p>
                    <p className="max-w-sm text-[13px] text-[#7e93b0]">
                      Matches appear live as soon as teams register in Tournament or Management opens rooms.
                    </p>
                  </div>
                ) : (
                  <div className="relative flex flex-1 flex-col overflow-hidden">
                    <div className="flex-1 overflow-auto rounded-lg border border-white/[0.06] bg-[#070d19]/75 p-4">
                      <div
                        className="inline-flex min-w-max flex-col items-start gap-6 origin-top-left transition-transform duration-100"
                        style={{
                          transform: `scale(${specBracketZoom})`,
                        }}
                      >
                        <div
                          ref={specBracketStageRef}
                          className="relative grid items-center gap-x-10 gap-y-4"
                          style={{
                            gridTemplateColumns: `repeat(${hubBracketRounds.length}, 215px)`,
                          }}
                        >
                          <BracketConnectorOverlay
                            containerRef={specBracketStageRef}
                            matches={hubMainMatches}
                            layoutKey={`${tournamentSubView}-${formatFilter}-${hubBracketRounds.length}-${hubMainMatches.length}-${specBracketZoom}`}
                          />
                          {hubBracketRounds.map((roundList, rIdx) => (
                            <div key={rIdx} className="relative z-10 flex flex-col justify-around gap-3">
                              <span
                                className={`text-center font-mono text-[11px] font-bold uppercase tracking-wider ${
                                  rIdx === hubBracketRounds.length - 1
                                    ? 'text-[#F59E0B]'
                                    : 'text-[#8da2bf]'
                                }`}
                              >
                                {roundList[0]?.roundTitle ?? `Round ${rIdx + 1}`}
                              </span>

                              {roundList.map((m) => {
                                const matchCode =
                                  tournamentSubView === 'live' ? roomCodesByMatchId[m.id] ?? null : null;
                                const hasHomeTeam = !isTbdTeam(m.homeTeam);
                                const hasAwayTeam = !isTbdTeam(m.awayTeam);
                                const isSingleTeamBye =
                                  !m.isBye &&
                                  m.status !== 'FINISHED' &&
                                  ((hasHomeTeam && !hasAwayTeam) || (!hasHomeTeam && hasAwayTeam));
                                const isBothTbd = !hasHomeTeam && !hasAwayTeam;
                                const canWatch = Boolean(
                                  tournamentSubView === 'live' && matchCode && !m.isBye && !isBothTbd,
                                );

                                return (
                                  <button
                                    key={m.id}
                                    data-bracket-match-id={m.id}
                                    type="button"
                                    disabled={!canWatch}
                                    onClick={() => {
                                      if (!canWatch || !matchCode) return;
                                      unlockAudio();
                                      connectToRoom(matchCode, { label: m.label });
                                    }}
                                    className={`group flex flex-col gap-1.5 rounded-xl border p-3 text-left transition-[transform,border-color,background-color] duration-150 ${
                                      m.isBye
                                        ? 'cursor-default border-[#F59E0B]/30 bg-[#F59E0B]/[0.04]'
                                        : canWatch
                                          ? 'cursor-pointer border-white/[0.12] bg-[#0f1a30] hover:-translate-y-[2px] hover:border-[#0EA5E9]/80 hover:bg-[#13223d]'
                                          : 'cursor-default border-white/[0.08] bg-[#0c1425]/80 opacity-85'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className="truncate font-mono text-[11px] font-bold uppercase text-[#7dd3fc]">
                                        {m.label}
                                      </span>
                                      <span
                                        className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                          m.isBye || isSingleTeamBye
                                            ? 'bg-[#F59E0B]/15 text-[#fcd34d]'
                                            : m.status === 'LIVE'
                                              ? 'bg-[#F05A1A]/20 text-[#fb923c]'
                                              : m.status === 'FINISHED'
                                                ? 'bg-[#10B981]/15 text-[#34d399]'
                                                : 'bg-white/[0.06] text-[#94a8c4]'
                                        }`}
                                      >
                                        {m.isBye || isSingleTeamBye ? 'BYE' : m.status}
                                      </span>
                                    </div>

                                    {!m.isBye && (
                                      <div className="flex items-center justify-between gap-1.5">
                                        <div className="flex items-center gap-1">
                                          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#fb923c]">
                                            {formatModeBadge(m.mode)}
                                          </span>
                                          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#fcd34d]">
                                            {m.targetScore === null ? 'DM 3:00' : `FT ${m.targetScore}`}
                                          </span>
                                        </div>
                                        {canWatch && (
                                          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#38bdf8] group-hover:text-white">
                                            <Eye className="h-3 w-3" />
                                            Watch 3D
                                          </span>
                                        )}
                                      </div>
                                    )}

                                    {/* Home Team */}
                                    <div
                                      className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 font-mono text-[12px] font-bold ${
                                        m.status === 'FINISHED' && m.winner === 'home'
                                          ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#a7f3d0]'
                                          : m.status === 'FINISHED' && m.winner === 'away'
                                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-200/80 line-through'
                                            : isTbdTeam(m.homeTeam)
                                              ? 'border-white/[0.06] bg-[#080f1d] text-[#647a98]'
                                              : 'border-white/[0.08] bg-[#080f1d] text-white'
                                      }`}
                                    >
                                      <span className="truncate uppercase">
                                        {isSingleTeamBye && !hasHomeTeam ? 'BYE' : m.homeTeam}
                                      </span>
                                      {!m.isBye && <span>{m.scoreHome}</span>}
                                    </div>

                                    {/* Away Team */}
                                    <div
                                      className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 font-mono text-[12px] font-bold ${
                                        m.isBye || (isSingleTeamBye && !hasAwayTeam)
                                          ? 'border-dashed border-[#F59E0B]/35 bg-[#F59E0B]/[0.06] text-[#fcd34d]'
                                          : m.status === 'FINISHED' && m.winner === 'away'
                                            ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#a7f3d0]'
                                            : m.status === 'FINISHED' && m.winner === 'home'
                                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200/80 line-through'
                                              : isTbdTeam(m.awayTeam)
                                                ? 'border-white/[0.06] bg-[#080f1d] text-[#647a98]'
                                                : 'border-white/[0.08] bg-[#080f1d] text-white'
                                      }`}
                                    >
                                      <span className="truncate uppercase">
                                        {m.isBye || (isSingleTeamBye && !hasAwayTeam) ? 'BYE' : m.awayTeam}
                                      </span>
                                      {!m.isBye && <span>{m.scoreAway}</span>}
                                    </div>
                                    {isSingleTeamBye && (
                                      <div className="rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/[0.08] px-2 py-0.5 font-mono text-[9px] font-bold text-[#fcd34d]">
                                        BYE · Distributed after next room · Please standby
                                      </div>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          ))}
                        </div>

                        {/* Dedicated Lower Placement Matches Strip (Cleanly separated from main elimination rounds!) */}
                        {hubPlacementMatches.length > 0 && (
                          <div className="flex w-full flex-col items-start gap-2.5 border-t border-white/[0.08] pt-4">
                            <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-amber-300/90">
                              Placement Matches
                            </span>
                            <div className="flex flex-wrap items-start gap-4">
                              {hubPlacementMatches.map((pm) => {
                                const matchCode =
                                  tournamentSubView === 'live' ? roomCodesByMatchId[pm.id] ?? null : null;
                                const isBothTbd = isTbdTeam(pm.homeTeam) && isTbdTeam(pm.awayTeam);
                                const canWatch = Boolean(
                                  tournamentSubView === 'live' && matchCode && !pm.isBye && !isBothTbd,
                                );
                                return (
                                  <div key={pm.id} className="flex w-[215px] flex-col gap-1.5">
                                    <span
                                      className={`text-center font-display text-xs font-black uppercase tracking-wider ${
                                        pm.placementTier === '2nd-place'
                                          ? 'text-amber-300'
                                          : pm.placementTier === '3rd-place'
                                            ? 'text-orange-400'
                                            : pm.placementTier === '5th-place' || pm.placementTier === '5th-sf'
                                              ? 'text-emerald-400'
                                              : 'text-sky-400'
                                      }`}
                                    >
                                      {pm.placementBadge || pm.label}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={!canWatch}
                                      onClick={() => {
                                        if (!canWatch || !matchCode) return;
                                        unlockAudio();
                                        connectToRoom(matchCode, { label: pm.label });
                                      }}
                                      className={`flex flex-col gap-1.5 rounded-xl border p-3 text-left transition-colors ${
                                        canWatch
                                          ? 'cursor-pointer border-white/[0.12] bg-[#0f1a30] hover:border-[#0EA5E9]/80'
                                          : 'cursor-default border-white/[0.08] bg-[#0c1425]/80 opacity-85'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1.5">
                                        <span className="truncate font-mono text-[11px] font-bold uppercase text-[#7dd3fc]">
                                          {pm.label}
                                        </span>
                                        <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#94a8c4]">
                                          {pm.status}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#080f1d] px-2.5 py-1.5 font-mono text-[12px] font-bold text-white">
                                        <span className="truncate uppercase">{pm.homeTeam}</span>
                                        <span>{pm.scoreHome}</span>
                                      </div>
                                      <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#080f1d] px-2.5 py-1.5 font-mono text-[12px] font-bold text-white">
                                        <span className="truncate uppercase">{pm.awayTeam}</span>
                                        <span>{pm.scoreAway}</span>
                                      </div>
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Clean Zoom Controls Pill */}
                    <div className="absolute bottom-2.5 right-3 z-20 flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#0b1324]/95 p-1 font-mono text-[10px] text-[#cbd5e1] shadow-lg">
                      <button
                        type="button"
                        onClick={() => setSpecBracketZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))}
                        title="Zoom out bracket"
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#070d19] font-bold text-white hover:bg-white/[0.1]"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpecBracketZoom(0.88)}
                        title="Reset bracket zoom"
                        className="inline-flex h-6 min-w-[44px] cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#070d19] px-1.5 font-bold tabular-nums text-[#fcd34d] hover:bg-white/[0.1]"
                      >
                        {Math.round(specBracketZoom * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpecBracketZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
                        title="Zoom in bracket"
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#070d19] font-bold text-white hover:bg-white/[0.1]"
                      >
                        +
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Right Side: Transparent Overall Tournament Leaderboard */}
              <aside className="flex flex-col rounded-xl border border-white/[0.1] bg-[#0b1324] p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                  <div className="flex items-center gap-2">
                    <Crown className="h-4 w-4 text-[#F59E0B]" />
                    <h2 className="font-display text-[16px] font-semibold text-[#f1f5fb]">
                      Overall Leaderboard
                    </h2>
                  </div>
                  <span className="font-mono text-[11px] font-bold uppercase text-[#8da2bf]">
                    {formatFilter === 'all' ? 'All Modes' : formatFilter}
                  </span>
                </div>

                {!showLeaderboardPublic && tournamentSubView === 'live' ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center">
                    <Lock className="h-6 w-6 text-[#647a98]" />
                    <p className="text-[13.5px] font-semibold text-[#cbd5e1]">
                      Leaderboard hidden by Management
                    </p>
                  </div>
                ) : hubLeaderboard.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-1.5 py-10 text-center">
                    <p className="text-[13.5px] font-semibold text-[#cbd5e1]">No standings yet</p>
                    <p className="text-[12.5px] text-[#7e93b0]">
                      {isSumoSpectator
                        ? 'Rankings, W-L, and Ring-Out rounds update live as matches play.'
                        : 'Rankings, W-L, and exact Goals Scored update live as matches play.'}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto pb-8">
                    <table className="w-full border-collapse text-left font-mono text-[12px]">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-[10.5px] uppercase tracking-wider text-[#7e93b0]">
                          <th className="py-2 pr-1.5" title="Overall rank">
                            #
                          </th>
                          <th className="py-2 pr-2" title="Team or player name">
                            Team / Player
                          </th>
                          <th
                            className="group relative cursor-help py-2 px-1 text-center underline decoration-white/20 decoration-dotted underline-offset-4"
                            title="Wins – Losses (Matches won and lost)"
                          >
                            <span>W-L</span>
                            <span className="pointer-events-none invisible absolute left-1/2 top-full z-30 mt-1.5 w-44 -translate-x-1/2 rounded-lg border border-white/[0.15] bg-[#070d19] px-2.5 py-1.5 text-center font-sans text-[11px] font-medium normal-case tracking-normal text-[#e2e8f0] shadow-xl group-hover:visible">
                              Wins – Losses (Matches won and lost)
                            </span>
                          </th>
                          <th
                            className="group relative cursor-help py-2 px-1 text-right underline decoration-white/20 decoration-dotted underline-offset-4"
                            title="Goals For (Total goals scored)"
                          >
                            <span>GF</span>
                            <span className="pointer-events-none invisible absolute right-0 top-full z-30 mt-1.5 w-40 rounded-lg border border-white/[0.15] bg-[#070d19] px-2.5 py-1.5 text-left font-sans text-[11px] font-medium normal-case tracking-normal text-[#e2e8f0] shadow-xl group-hover:visible">
                              Goals For (Total goals scored)
                            </span>
                          </th>
                          <th
                            className="group relative cursor-help py-2 px-1 text-right underline decoration-white/20 decoration-dotted underline-offset-4"
                            title="Goals Against (Total goals conceded)"
                          >
                            <span>GA</span>
                            <span className="pointer-events-none invisible absolute right-0 top-full z-30 mt-1.5 w-44 rounded-lg border border-white/[0.15] bg-[#070d19] px-2.5 py-1.5 text-left font-sans text-[11px] font-medium normal-case tracking-normal text-[#e2e8f0] shadow-xl group-hover:visible">
                              Goals Against (Total goals conceded)
                            </span>
                          </th>
                          <th
                            className="group relative cursor-help py-2 pl-1 text-right underline decoration-white/20 decoration-dotted underline-offset-4"
                            title="Goal Difference (Goals For minus Goals Against)"
                          >
                            <span>GD</span>
                            <span className="pointer-events-none invisible absolute right-0 top-full z-30 mt-1.5 w-48 rounded-lg border border-white/[0.15] bg-[#070d19] px-2.5 py-1.5 text-left font-sans text-[11px] font-medium normal-case tracking-normal text-[#e2e8f0] shadow-xl group-hover:visible">
                              Goal Difference (Goals For minus Goals Against)
                            </span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {hubLeaderboard.map((row) => (
                          <tr
                            key={row.teamName}
                            className={
                              row.status === 'CHAMPION'
                                ? 'bg-[#F59E0B]/10 text-[#fef3c7]'
                                : row.rank === 1
                                  ? 'bg-white/[0.03] text-white'
                                  : 'text-[#cbd5e1]'
                            }
                          >
                            <td className="py-2.5 pr-1.5 font-bold">
                              {row.status === 'CHAMPION' ? (
                                <Crown className="h-3.5 w-3.5 text-[#F59E0B]" />
                              ) : (
                                row.rank
                              )}
                            </td>
                            <td className="max-w-[120px] truncate py-2.5 pr-2 font-semibold uppercase">
                              {row.teamName}
                            </td>
                            <td className="py-2.5 px-1 text-center font-bold">
                              {row.wins}-{row.losses}
                            </td>
                            <td className="py-2.5 px-1 text-right font-bold text-[#38bdf8]">
                              {row.goalsFor}
                            </td>
                            <td className="py-2.5 px-1 text-right font-semibold text-[#94a8c4]">
                              {row.goalsAgainst}
                            </td>
                            <td
                              className={`py-2.5 pl-1 text-right font-bold ${
                                row.goalDiff > 0
                                  ? 'text-[#34d399]'
                                  : row.goalDiff < 0
                                    ? 'text-rose-400'
                                    : 'text-[#94a8c4]'
                              }`}
                            >
                              {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </aside>
            </div>
          ) : (
            /* ============================================================== */
            /* PVP ONLINE & PRACTICE TAB: Zero-Lag Static Pitch Preview Grid  */
            /* ============================================================== */
            <section className="flex flex-1 flex-col gap-4">
              {displayedCards.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-2.5 rounded-xl border border-white/[0.1] bg-[#0b1324] px-6 py-16 text-center">
                  <span
                    className="flex h-12 w-12 items-center justify-center rounded-xl border bg-white/[0.03]"
                    style={{ borderColor: `${categoryAccent}45`, color: categoryAccent }}
                  >
                    {hubCategory === 'pvp' ? (
                      <Zap className="h-5 w-5" />
                    ) : (
                      <Swords className="h-5 w-5" />
                    )}
                  </span>
                  <h2 className="font-display text-[18px] font-semibold text-[#f1f5fb]">
                    No active {hubCategory === 'pvp' ? 'PVP Online' : 'Practice'} rooms right now
                  </h2>
                  <p className="max-w-md text-[13.5px] leading-relaxed text-[#8da2bf]">
                    Active matches appear automatically as static preview cards so your browser stays fast.
                    You can also enter any 4-letter Room Code in the top bar to spectate directly.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {displayedCards.map((room) => {
                    const phaseBadge = formatPhaseLabel(room.phase);
                    const borderHover =
                      hubCategory === 'pvp'
                        ? 'hover:border-[#F05A1A]/75 focus-visible:ring-[#F05A1A]'
                        : 'hover:border-[#10B981]/75 focus-visible:ring-[#10B981]';
                    return (
                      <button
                        key={room.roomCode}
                        type="button"
                        onClick={() => {
                          unlockAudio();
                          connectToRoom(room.roomCode, {
                            label: `${room.homeName} vs ${room.awayName}`,
                          });
                        }}
                        className={`group relative flex cursor-pointer flex-col gap-3 overflow-hidden rounded-xl border border-white/[0.11] bg-[#0c1526] p-4 text-left transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-[2px] hover:bg-[#111e35] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070d19] ${borderHover}`}
                      >
                        <span
                          className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                          style={{ backgroundColor: categoryAccent }}
                          aria-hidden="true"
                        />

                        {/* Header: Mode badge + Room Code + Status */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="rounded px-2 py-0.5 font-mono text-[11px] font-bold uppercase"
                              style={{
                                backgroundColor: `${categoryAccent}20`,
                                color: categoryAccent,
                              }}
                            >
                              {formatModeBadge(room.mode)}
                            </span>
                            <span className="font-mono text-[11px] font-bold tracking-wider text-[#8da2bf]">
                              {room.roomCode}
                            </span>
                          </div>

                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[10.5px] font-bold uppercase ${
                              phaseBadge.tone === 'live'
                                ? 'bg-[#F05A1A]/20 text-[#fb923c]'
                                : phaseBadge.tone === 'paused'
                                  ? 'bg-[#F59E0B]/20 text-[#fcd34d]'
                                  : phaseBadge.tone === 'done'
                                    ? 'bg-[#10B981]/20 text-[#34d399]'
                                    : 'bg-[#0EA5E9]/20 text-[#7dd3fc]'
                            }`}
                          >
                            {phaseBadge.label}
                          </span>
                        </div>

                        {/* Zero-lag Static SVG Pitch Preview */}
                        <StaticPitchPreviewSvg mode={room.mode} accentHex={categoryAccent} />

                        {/* Matchup & Live Score */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="min-w-0 flex-1 truncate font-display text-[14px] font-semibold uppercase text-white">
                            {room.homeName}
                          </span>
                          <span className="shrink-0 rounded-lg border border-white/[0.12] bg-[#070d19] px-2.5 py-1 font-mono text-[14px] font-extrabold text-white">
                            {room.scoreHome} - {room.scoreAway}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-right font-display text-[14px] font-semibold uppercase text-white">
                            {room.awayName}
                          </span>
                        </div>

                        {/* Click cue */}
                        <div className="flex items-center justify-between border-t border-white/[0.07] pt-2.5 text-[12.5px] font-medium text-[#8da2bf] group-hover:text-white">
                          <span className="inline-flex items-center gap-1.5">
                            <Eye className="h-3.5 w-3.5 text-[#38bdf8]" />
                            <span>Open live 3D view</span>
                          </span>
                          <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-[2px]" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </main>

        {/* ================================================================ */}
        {/* FINISHED TOURNAMENT DETAILS MODAL                                */}
        {/* ================================================================ */}
        {finishedDetailArchive && (() => {
          const { teamCount, matchCount } = getFinishedSummaryCounts(finishedDetailArchive);
          const modalDateStr = finishedDetailArchive.eventDate
            ? formatEventDate(finishedDetailArchive.eventDate)
            : formatEventDate(new Date(finishedDetailArchive.completedAt).toISOString().slice(0, 10));
          const modalTimeStr =
            finishedDetailArchive.startTime || finishedDetailArchive.endTime
              ? formatScheduleWindow(
                  finishedDetailArchive.startTime,
                  finishedDetailArchive.endTime,
                )
              : '';

          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="finished-detail-modal-title"
              onClick={() => setFinishedDetailArchiveId(null)}
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#020408]/85 p-3 backdrop-blur-sm sm:p-6"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[90dvh] w-full max-w-[1180px] flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0b1324] shadow-2xl"
              >
                {/* Modal Header */}
                <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-4 py-4 sm:px-6">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#F59E0B]">
                      FINISHED SOCCER TOURNAMENT
                    </span>
                    <h2
                      id="finished-detail-modal-title"
                      className="truncate font-display text-[19px] font-semibold leading-tight text-[#f1f5fb] sm:text-[21px]"
                    >
                      {finishedDetailArchive.eventName || finishedDetailArchive.label}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-[#9eb0c9]">
                      {modalDateStr && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                          <span>{modalDateStr}</span>
                        </span>
                      )}
                      {modalTimeStr && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#0EA5E9]" aria-hidden="true" />
                          <span>{modalTimeStr}</span>
                        </span>
                      )}
                      {finishedDetailArchive.accessSource && (
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                            finishedDetailArchive.accessSource === 'participant'
                              ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#6ee7b7]'
                              : 'border-[#0EA5E9]/45 bg-[#0EA5E9]/15 text-[#7dd3fc]'
                          }`}
                        >
                          {finishedDetailArchive.accessSource === 'participant' ? (
                            'PARTICIPANT'
                          ) : (
                            <>
                              <Unlock className="h-2.5 w-2.5" aria-hidden="true" />
                              CODE UNLOCKED
                            </>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setFinishedDetailArchiveId(null)}
                    aria-label="Close tournament details"
                    className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.04] px-3 text-[13px] font-semibold text-[#cbd5e1] transition-colors hover:border-white/[0.28] hover:bg-white/[0.1] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>

                {/* Modal Scrollable Body */}
                <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
                  {/* KPI Strip (3 compact boxes) */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="flex flex-col gap-1 rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/[0.07] px-4 py-3">
                      <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#fcd34d]">
                        Champion
                      </span>
                      <div className="flex items-center gap-2 font-display text-[16px] font-semibold text-[#fef3c7]">
                        <Crown className="h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                        <span className="truncate">{finishedDetailArchive.championName}</span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1 rounded-xl border border-white/[0.08] bg-[#070d19]/80 px-4 py-3">
                      <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#8da2bf]">
                        Total Teams
                      </span>
                      <span className="font-mono text-[18px] font-bold tabular-nums text-[#f1f5fb]">
                        {teamCount}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1 rounded-xl border border-white/[0.08] bg-[#070d19]/80 px-4 py-3">
                      <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#8da2bf]">
                        Matches Played
                      </span>
                      <span className="font-mono text-[18px] font-bold tabular-nums text-[#f1f5fb]">
                        {matchCount}
                      </span>
                    </div>
                  </div>

                  {/* Standings + Full Tournament Bracket */}
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
                    {/* Official Standings */}
                    <section className="flex flex-col rounded-xl border border-white/[0.08] bg-[#070d19]/75 p-4">
                      <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                        <div className="flex items-center gap-2">
                          <Crown className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                          <h3 className="font-display text-[15px] font-semibold text-[#f1f5fb]">
                            Official Standings
                          </h3>
                        </div>
                        <span className="font-mono text-[10.5px] font-bold uppercase text-[#8da2bf]">
                          {finishedDetailLeaderboard.length} Ranked
                        </span>
                      </div>

                      {finishedDetailLeaderboard.length === 0 ? (
                        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
                          <p className="text-[13px] text-[#8da2bf]">No standings recorded</p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-left font-mono text-[12px]">
                            <thead>
                              <tr className="border-b border-white/[0.08] text-[10.5px] uppercase tracking-wider text-[#7e93b0]">
                                <th className="py-2 pr-1.5" title="Overall rank">
                                  #
                                </th>
                                <th className="py-2 pr-2" title="Team or player name">
                                  Team / Player
                                </th>
                                <th
                                  className="py-2 px-1 text-center"
                                  title="Wins – Losses (Matches won and lost)"
                                >
                                  W-L
                                </th>
                                <th
                                  className="py-2 px-1 text-right"
                                  title="Goals For (Total goals scored)"
                                >
                                  GF
                                </th>
                                <th
                                  className="py-2 px-1 text-right"
                                  title="Goals Against (Total goals conceded)"
                                >
                                  GA
                                </th>
                                <th
                                  className="py-2 pl-1 text-right"
                                  title="Goal Difference (Goals For minus Goals Against)"
                                >
                                  GD
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/[0.06]">
                              {finishedDetailLeaderboard.map((row) => (
                                <tr
                                  key={row.teamName}
                                  className={
                                    row.status === 'CHAMPION'
                                      ? 'bg-[#F59E0B]/10 text-[#fef3c7]'
                                      : row.rank === 1
                                        ? 'bg-white/[0.03] text-white'
                                        : 'text-[#cbd5e1]'
                                  }
                                >
                                  <td className="py-2.5 pr-1.5 font-bold">
                                    {row.status === 'CHAMPION' ? (
                                      <Crown className="h-3.5 w-3.5 text-[#F59E0B]" />
                                    ) : (
                                      row.rank
                                    )}
                                  </td>
                                  <td className="max-w-[120px] truncate py-2.5 pr-2 font-semibold uppercase">
                                    {row.teamName}
                                  </td>
                                  <td className="py-2.5 px-1 text-center font-bold">
                                    {row.wins}-{row.losses}
                                  </td>
                                  <td className="py-2.5 px-1 text-right font-bold text-[#38bdf8]">
                                    {row.goalsFor}
                                  </td>
                                  <td className="py-2.5 px-1 text-right font-semibold text-[#94a8c4]">
                                    {row.goalsAgainst}
                                  </td>
                                  <td
                                    className={`py-2.5 pl-1 text-right font-bold ${
                                      row.goalDiff > 0
                                        ? 'text-[#34d399]'
                                        : row.goalDiff < 0
                                          ? 'text-rose-400'
                                          : 'text-[#94a8c4]'
                                    }`}
                                  >
                                    {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </section>

                    {/* Full Tournament Bracket */}
                    <section className="flex min-h-[380px] flex-col rounded-xl border border-white/[0.08] bg-[#070d19]/75 p-4">
                      <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                        <div className="flex items-center gap-2">
                          <Trophy className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                          <h3 className="font-display text-[15px] font-semibold text-[#f1f5fb]">
                            Full Tournament Bracket
                          </h3>
                        </div>
                        <span className="font-mono text-[10.5px] font-bold uppercase text-[#8da2bf]">
                          {finishedDetailBracketRounds.length}{' '}
                          {finishedDetailBracketRounds.length === 1 ? 'Round' : 'Rounds'}
                        </span>
                      </div>

                      {finishedDetailBracketRounds.length === 0 ? (
                        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                          <Trophy className="mb-2 h-6 w-6 text-[#647a98]" />
                          <p className="text-[13px] text-[#8da2bf]">
                            No bracket matches recorded for this tournament.
                          </p>
                        </div>
                      ) : (
                        <div className="relative flex flex-1 flex-col overflow-hidden">
                          <div className="flex-1 overflow-auto rounded-lg border border-white/[0.06] bg-[#050a14]/80 p-4">
                            <div
                              className="inline-flex min-w-max flex-col items-start gap-6 origin-top-left transition-transform duration-100"
                              style={{
                                transform: `scale(${finishedModalZoom})`,
                              }}
                            >
                              <div
                                ref={finishedModalBracketStageRef}
                                className="relative grid items-center gap-x-10 gap-y-4"
                                style={{
                                  gridTemplateColumns: `repeat(${finishedDetailBracketRounds.length}, 215px)`,
                                }}
                              >
                                <BracketConnectorOverlay
                                  containerRef={finishedModalBracketStageRef}
                                  matches={finishedDetailMainMatches}
                                  layoutKey={`finished-modal-${finishedDetailArchive.id}-${finishedDetailBracketRounds.length}-${finishedDetailMainMatches.length}-${finishedModalZoom}`}
                                />
                                {finishedDetailBracketRounds.map((roundList, rIdx) => (
                                  <div
                                    key={rIdx}
                                    className="relative z-10 flex flex-col justify-around gap-3"
                                  >
                                    <span
                                      className={`text-center font-mono text-[11px] font-bold uppercase tracking-wider ${
                                        rIdx === finishedDetailBracketRounds.length - 1
                                          ? 'text-[#F59E0B]'
                                          : 'text-[#8da2bf]'
                                      }`}
                                    >
                                      {roundList[0]?.roundTitle ?? `Round ${rIdx + 1}`}
                                    </span>

                                    {roundList.map((m) => {
                                      const hasHomeTeam = !isTbdTeam(m.homeTeam);
                                      const hasAwayTeam = !isTbdTeam(m.awayTeam);
                                      const isSingleTeamBye =
                                        !m.isBye &&
                                        m.status !== 'FINISHED' &&
                                        ((hasHomeTeam && !hasAwayTeam) ||
                                          (!hasHomeTeam && hasAwayTeam));

                                      return (
                                        <div
                                          key={m.id}
                                          data-bracket-match-id={m.id}
                                          className={`flex flex-col gap-1.5 rounded-xl border p-3 text-left ${
                                            m.isBye
                                              ? 'border-[#F59E0B]/30 bg-[#F59E0B]/[0.04]'
                                              : 'border-white/[0.08] bg-[#0c1425]/90'
                                          }`}
                                        >
                                          <div className="flex items-center justify-between gap-1.5">
                                            <span className="truncate font-mono text-[11px] font-bold uppercase text-[#7dd3fc]">
                                              {m.label}
                                            </span>
                                            <span
                                              className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                                m.isBye || isSingleTeamBye
                                                  ? 'bg-[#F59E0B]/15 text-[#fcd34d]'
                                                  : m.status === 'FINISHED'
                                                    ? 'bg-[#10B981]/15 text-[#34d399]'
                                                    : 'bg-white/[0.06] text-[#94a8c4]'
                                              }`}
                                            >
                                              {m.isBye || isSingleTeamBye ? 'BYE' : m.status}
                                            </span>
                                          </div>

                                          {!m.isBye && (
                                            <div className="flex items-center gap-1">
                                              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#fb923c]">
                                                {formatModeBadge(m.mode)}
                                              </span>
                                              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#fcd34d]">
                                                {m.targetScore === null
                                                  ? 'DM 3:00'
                                                  : `FT ${m.targetScore}`}
                                              </span>
                                            </div>
                                          )}

                                          {/* Home Team */}
                                          <div
                                            className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 font-mono text-[12px] font-bold ${
                                              m.status === 'FINISHED' && m.winner === 'home'
                                                ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#a7f3d0]'
                                                : m.status === 'FINISHED' && m.winner === 'away'
                                                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200/80 line-through'
                                                  : isTbdTeam(m.homeTeam)
                                                    ? 'border-white/[0.06] bg-[#080f1d] text-[#647a98]'
                                                    : 'border-white/[0.08] bg-[#080f1d] text-white'
                                            }`}
                                          >
                                            <span className="truncate uppercase">
                                              {isSingleTeamBye && !hasHomeTeam ? 'BYE' : m.homeTeam}
                                            </span>
                                            {!m.isBye && <span>{m.scoreHome}</span>}
                                          </div>

                                          {/* Away Team */}
                                          <div
                                            className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 font-mono text-[12px] font-bold ${
                                              m.isBye || (isSingleTeamBye && !hasAwayTeam)
                                                ? 'border-dashed border-[#F59E0B]/35 bg-[#F59E0B]/[0.06] text-[#fcd34d]'
                                                : m.status === 'FINISHED' && m.winner === 'away'
                                                  ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#a7f3d0]'
                                                  : m.status === 'FINISHED' && m.winner === 'home'
                                                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-200/80 line-through'
                                                    : isTbdTeam(m.awayTeam)
                                                      ? 'border-white/[0.06] bg-[#080f1d] text-[#647a98]'
                                                      : 'border-white/[0.08] bg-[#080f1d] text-white'
                                            }`}
                                          >
                                            <span className="truncate uppercase">
                                              {m.isBye || (isSingleTeamBye && !hasAwayTeam)
                                                ? 'BYE'
                                                : m.awayTeam}
                                            </span>
                                            {!m.isBye && <span>{m.scoreAway}</span>}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                ))}
                              </div>

                              {/* Placement Matches */}
                              {finishedDetailPlacementMatches.length > 0 && (
                                <div className="flex w-full flex-col items-start gap-2.5 border-t border-white/[0.08] pt-4">
                                  <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-amber-300/90">
                                    Placement Matches
                                  </span>
                                  <div className="flex flex-wrap items-start gap-4">
                                    {finishedDetailPlacementMatches.map((pm) => (
                                      <div
                                        key={pm.id}
                                        className="flex w-[215px] flex-col gap-1.5"
                                      >
                                        <span
                                          className={`text-center font-display text-xs font-black uppercase tracking-wider ${
                                            pm.placementTier === '2nd-place'
                                              ? 'text-amber-300'
                                              : pm.placementTier === '3rd-place'
                                                ? 'text-orange-400'
                                                : pm.placementTier === '5th-place' ||
                                                    pm.placementTier === '5th-sf'
                                                  ? 'text-emerald-400'
                                                  : 'text-sky-400'
                                          }`}
                                        >
                                          {pm.placementBadge || pm.label}
                                        </span>
                                        <div className="flex flex-col gap-1.5 rounded-xl border border-white/[0.08] bg-[#0c1425]/90 p-3 text-left">
                                          <div className="flex items-center justify-between gap-1.5">
                                            <span className="truncate font-mono text-[11px] font-bold uppercase text-[#7dd3fc]">
                                              {pm.label}
                                            </span>
                                            <span
                                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                                pm.status === 'FINISHED'
                                                  ? 'bg-[#10B981]/15 text-[#34d399]'
                                                  : 'bg-white/[0.06] text-[#94a8c4]'
                                              }`}
                                            >
                                              {pm.status}
                                            </span>
                                          </div>
                                          <div
                                            className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 font-mono text-[12px] font-bold ${
                                              pm.status === 'FINISHED' && pm.winner === 'home'
                                                ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#a7f3d0]'
                                                : pm.status === 'FINISHED' && pm.winner === 'away'
                                                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200/80 line-through'
                                                  : 'border-white/[0.08] bg-[#080f1d] text-white'
                                            }`}
                                          >
                                            <span className="truncate uppercase">
                                              {pm.homeTeam}
                                            </span>
                                            <span>{pm.scoreHome}</span>
                                          </div>
                                          <div
                                            className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 font-mono text-[12px] font-bold ${
                                              pm.status === 'FINISHED' && pm.winner === 'away'
                                                ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#a7f3d0]'
                                                : pm.status === 'FINISHED' && pm.winner === 'home'
                                                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200/80 line-through'
                                                  : 'border-white/[0.08] bg-[#080f1d] text-white'
                                            }`}
                                          >
                                            <span className="truncate uppercase">
                                              {pm.awayTeam}
                                            </span>
                                            <span>{pm.scoreAway}</span>
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Zoom Controls Pill */}
                          <div className="absolute bottom-2.5 right-3 z-20 flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#0b1324]/95 p-1 font-mono text-[10px] text-[#cbd5e1] shadow-lg">
                            <button
                              type="button"
                              onClick={() =>
                                setFinishedModalZoom((z) =>
                                  Math.max(0.55, Number((z - 0.1).toFixed(2))),
                                )
                              }
                              title="Zoom out bracket"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#070d19] font-bold text-white hover:bg-white/[0.1]"
                            >
                              −
                            </button>
                            <button
                              type="button"
                              onClick={() => setFinishedModalZoom(0.88)}
                              title="Reset bracket zoom"
                              className="inline-flex h-6 min-w-[44px] cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#070d19] px-1.5 font-bold tabular-nums text-[#fcd34d] hover:bg-white/[0.1]"
                            >
                              {Math.round(finishedModalZoom * 100)}%
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFinishedModalZoom((z) =>
                                  Math.min(1.4, Number((z + 0.1).toFixed(2))),
                                )
                              }
                              title="Zoom in bracket"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#070d19] font-bold text-white hover:bg-white/[0.1]"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      )}
                    </section>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  // ============================================================================
  // LIVE 3D SPECTATOR VIEW (WebGL mounts ONLY here and disposes on returnToHub)
  // ============================================================================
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

  const is3v3Mode =
    frameHud?.mode === '5v5-cpu' || frameHud?.mode === '3v3-cpu' || frameHud?.mode === '2v2-cpu';
  const homeIsBlue = is3v3Mode;
  const flipScoreSides = cameraMode !== 'chase' && flippedOverhead;

  const leftTeamName = frameHud
    ? flipScoreSides
      ? frameHud.teamNames.away || 'RIGHT'
      : frameHud.teamNames.home || 'LEFT'
    : 'LEFT';
  const rightTeamName = frameHud
    ? flipScoreSides
      ? frameHud.teamNames.home || 'LEFT'
      : frameHud.teamNames.away || 'RIGHT'
    : 'RIGHT';
  const leftScore = frameHud ? (flipScoreSides ? frameHud.scoreAway : frameHud.scoreHome) : 0;
  const rightScore = frameHud ? (flipScoreSides ? frameHud.scoreHome : frameHud.scoreAway) : 0;
  const leftIsBlue = flipScoreSides ? !homeIsBlue : homeIsBlue;

  const warmupReadyCount =
    frameHud?.readyCount !== undefined
      ? frameHud.readyCount
      : (frameHud?.robots.filter((r) => r.isReady).length ?? 0);
  const warmupTotalCount =
    frameHud?.connectedCount !== undefined && frameHud.connectedCount > 0
      ? frameHud.connectedCount
      : (frameHud?.maxSlots ?? frameHud?.robots.length ?? 0);

  const maxRound = bracketItems.reduce((acc, m) => Math.max(acc, m.roundIndex), 0);
  const bracketRounds: SpectatorBracketItem[][] = [];
  if (bracketItems.length > 0) {
    for (let r = 0; r <= maxRound; r++) {
      bracketRounds.push(bracketItems.filter((m) => m.roundIndex === r));
    }
  }

  const activeRoomDirectoryMatch =
    liveSwitchableRooms.find((r) => r.roomCode === activeRoomCode) ??
    availableRooms.find((r) => r.roomCode === activeRoomCode);
  const displayRoomLabel =
    frameHud?.roomLabel ||
    activeRoomDirectoryMatch?.label ||
    (activeRoomCode || roomInput ? `Room ${activeRoomCode || roomInput}` : 'No Live Match');

  const isConnectingModal = showJoinModal && connState === 'connecting';

  return (
    <div
      className={
        embeddedModal
          ? 'relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#060d19] text-slate-100'
          : 'fixed inset-0 flex h-[100dvh] w-[100dvw] flex-col bg-[#060d19] text-slate-100'
      }
    >
      {/* Watch-Only Spectator Top Bar */}
      <div
        className={`flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-white/10 px-2.5 py-1.5 sm:gap-2 sm:px-3 sm:py-2 ${
          isFullscreen || embeddedModal ? 'bg-slate-950' : 'bg-slate-950/95'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={returnToHub}
            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/12 px-2.5 py-1 font-mono text-[11px] font-bold text-sky-200 transition-colors hover:border-sky-400 hover:bg-sky-500/20 hover:text-white"
            title="Return to Spectator Hub (Bracket & Standings)"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {embeddedModal ? 'Bracket & Hub' : 'Browse Games'}
            </span>
            <span className="sm:hidden">Hub</span>
          </button>

          {!embeddedModal && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300">
              <Eye className="h-3.5 w-3.5" />
              SPECTATOR
            </span>
          )}

          {/* Left / Right Arrows + Current Live Room Switcher */}
          <div className="flex items-center gap-0.5 rounded-xl border border-slate-700/90 bg-slate-900 p-0.5 font-mono text-[11px]">
            <button
              type="button"
              disabled={stepRooms.length <= 1}
              onClick={() => handleStepRoom(-1)}
              aria-label="Previous Live Match"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
              title="Previous Live Match (←)"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="max-w-[140px] truncate px-1.5 font-bold whitespace-nowrap text-white sm:max-w-none sm:px-2">
              {displayRoomLabel}
              {stepRooms.length > 1 && currentRoomIdx >= 0
                ? ` (${currentRoomIdx + 1}/${stepRooms.length})`
                : ''}
            </span>
            <button
              type="button"
              disabled={stepRooms.length <= 1}
              onClick={() => handleStepRoom(1)}
              aria-label="Next Live Match"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
              title="Next Live Match (→)"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Show Bracket Button */}
          {bracketItems.length > 0 && showBracketPublic && (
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

        {/* Camera Mode, Flip, Sound Mute & Fullscreen Controls */}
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
              title="Overhead 3D Camera (C)"
            >
              <Camera className="h-3.5 w-3.5" />
              Overhead
            </button>
            <button
              type="button"
              onClick={() => setCameraMode('top')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-bold transition-colors ${
                cameraMode === 'top'
                  ? 'bg-[#F05A1A] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="Top View Camera (C)"
            >
              <Camera className="h-3.5 w-3.5" />
              Top View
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

          {cameraMode !== 'chase' && (
            <button
              type="button"
              onClick={() => setFlippedOverhead((f) => !f)}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                flippedOverhead
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400/60 hover:bg-slate-800'
              }`}
              title="Flip Overhead Camera 180° (R)"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              <span>Flip</span>
            </button>
          )}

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

          {!embeddedModal && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-200 hover:bg-slate-800"
              title="Toggle Fullscreen (F)"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Exit FS' : 'Fullscreen'}</span>
            </button>
          )}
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

        {/* Non-Blocking Room Switch Glass Pill */}
        {switchingTo && !showJoinModal && (
          <div className="pointer-events-none absolute inset-x-0 top-20 z-30 flex justify-center px-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/50 bg-slate-950/85 px-4 py-2 font-mono text-xs font-extrabold text-sky-200 shadow-2xl backdrop-blur-md">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
              <span>Switching to {switchingTo}…</span>
            </div>
          </div>
        )}

        {/* Non-Blocking Auto-Reconnect Badge */}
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

        {/* Side Floating Left / Right Live Room Switcher Arrows (touch-friendly >= 44x44, no backdrop-blur over WebGL) */}
        {stepRooms.length > 1 && hasConnectedOnce && !showJoinModal && !showNoLiveEmptyState && bracketView === 'hidden' && (
          <>
            <button
              type="button"
              onClick={() => handleStepRoom(-1)}
              aria-label="Previous Live Match"
              title="Previous Live Match (←)"
              className="absolute left-2 top-1/2 z-20 flex h-12 w-11 min-h-[44px] min-w-[44px] -translate-y-1/2 cursor-pointer items-center justify-center rounded-2xl border border-white/20 bg-slate-950/85 text-white shadow-xl transition-transform hover:scale-105 hover:border-sky-400 hover:bg-slate-900 active:scale-95 sm:left-3 sm:h-14 sm:w-12"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => handleStepRoom(1)}
              aria-label="Next Live Match"
              title="Next Live Match (→)"
              className="absolute right-2 top-1/2 z-20 flex h-12 w-11 min-h-[44px] min-w-[44px] -translate-y-1/2 cursor-pointer items-center justify-center rounded-2xl border border-white/20 bg-slate-950/85 text-white shadow-xl transition-transform hover:scale-105 hover:border-sky-400 hover:bg-slate-900 active:scale-95 sm:right-3 sm:h-14 sm:w-12"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}

        {/* Auto-Transfer Toast */}
        {transferToast && (
          <div className="pointer-events-none absolute inset-x-0 bottom-16 z-30 flex justify-center px-4">
            <div className="rounded-full border border-emerald-400/60 bg-slate-950/90 px-4 py-1.5 font-mono text-xs font-extrabold text-emerald-200 shadow-xl">
              {transferToast}
            </div>
          </div>
        )}

        {/* Broadcast Scoreboard */}
        {frameHud && (
          <div className="pointer-events-none absolute inset-x-0 top-2 z-20 flex items-start justify-between gap-1.5 px-2 sm:top-3 sm:px-6">
            <div
              className={`inline-flex max-w-[34vw] items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono text-xs font-extrabold shadow-lg sm:max-w-[30vw] sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-base lg:text-lg ${
                leftIsBlue
                  ? 'border-sky-400/40 bg-sky-950/92 text-sky-300'
                  : 'border-[#F05A1A]/45 bg-[#26120b]/92 text-[#F05A1A]'
              }`}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full sm:h-2.5 sm:w-2.5 ${leftIsBlue ? 'bg-sky-400' : 'bg-[#F05A1A]'}`}
              />
              <span className="truncate">{leftTeamName}</span>
              <span className="shrink-0 text-white">{leftScore}</span>
            </div>

            <div className="flex shrink-0 flex-col items-center gap-1">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <div
                  className={`rounded-xl border px-2.5 py-1 font-mono text-sm font-extrabold tracking-widest shadow-lg transition-colors sm:px-4 sm:py-1.5 sm:text-xl ${
                    isOvertimePlaying
                      ? 'animate-pulse border-amber-400 bg-amber-950/92 text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.45)]'
                      : isFinalTen
                        ? 'animate-pulse border-red-500/85 bg-red-950/92 text-red-200 shadow-[0_0_24px_rgba(239,68,68,0.55)]'
                        : 'border-white/15 bg-slate-950/92 text-white'
                  }`}
                >
                  {isOvertimePlaying ? 'OT' : formatClock(frameHud.matchTimeRemaining)}
                </div>

                {/* Live Viewers count beside the match timer */}
                <div
                  className="inline-flex items-center gap-1 rounded-xl border border-sky-400/40 bg-slate-950/92 px-2 py-1 font-mono text-[10px] font-extrabold text-sky-300 shadow-lg sm:px-2.5 sm:py-1.5 sm:text-[11px]"
                  title="Live Spectators Watching"
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {frameHud.spectatorCount ?? 1}{' '}
                    <span className="hidden sm:inline">
                      {(frameHud.spectatorCount ?? 1) === 1 ? 'Viewer' : 'Viewers'}
                    </span>
                  </span>
                </div>

                {isOvertimePlaying && (
                  <span className="hidden animate-pulse items-center gap-1 rounded-full border border-amber-400/80 bg-amber-950/90 px-3 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-200 shadow-lg sm:inline-flex sm:text-xs">
                    <Zap className="h-3.5 w-3.5 text-amber-300" />
                    OVERTIME · GOLDEN GOAL
                  </span>
                )}
              </div>

              {frameHud.matchTitle && (
                <div
                  className={`flex max-w-[200px] flex-col items-center rounded-lg border px-2 py-0.5 text-center shadow-lg sm:max-w-[440px] sm:px-2.5 ${
                    frameHud.matchTone === 'gold'
                      ? 'border-amber-400/55 bg-slate-950/92 text-amber-200'
                      : frameHud.matchTone === 'bronze'
                        ? 'border-orange-400/55 bg-slate-950/92 text-orange-200'
                        : frameHud.matchTone === 'emerald'
                          ? 'border-emerald-400/55 bg-slate-950/92 text-emerald-200'
                          : 'border-sky-400/45 bg-slate-950/92 text-sky-200'
                  }`}
                >
                  <span className="truncate font-mono text-[9px] font-extrabold uppercase tracking-[0.14em] sm:text-[9.5px]">
                    {frameHud.matchTitle}
                  </span>
                  {frameHud.matchStakes && (
                    <span className="hidden font-mono text-[8.5px] font-semibold text-slate-300 sm:inline">
                      {frameHud.matchStakes}
                    </span>
                  )}
                </div>
              )}

              <span className="rounded-full border border-white/10 bg-slate-950/85 px-2 py-0.5 font-mono text-[8.5px] font-bold uppercase tracking-wider text-amber-300 sm:px-2.5 sm:text-[9px]">
                {isOvertimePlaying
                  ? 'Sudden Death · Next Goal Wins'
                  : frameHud.targetScore !== null
                    ? `First to ${frameHud.targetScore}`
                    : frameHud.mode === '5v5-cpu'
                      ? 'Deathmatch · 5:00'
                      : 'Deathmatch · 3:00'}
              </span>
            </div>

            <div
              className={`inline-flex max-w-[34vw] items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono text-xs font-extrabold shadow-lg sm:max-w-[30vw] sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-base lg:text-lg ${
                leftIsBlue
                  ? 'border-[#F05A1A]/45 bg-[#26120b]/92 text-[#F05A1A]'
                  : 'border-sky-400/40 bg-sky-950/92 text-sky-300'
              }`}
            >
              <span className="shrink-0 text-white">{rightScore}</span>
              <span className="truncate">{rightTeamName}</span>
              <span
                className={`h-2 w-2 shrink-0 rounded-full sm:h-2.5 sm:w-2.5 ${leftIsBlue ? 'bg-[#F05A1A]' : 'bg-sky-400'}`}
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
            <div className="pointer-events-none absolute inset-x-0 top-28 z-20 flex justify-center px-4">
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
                  BYE · Standby for Next Room
                </h2>
                <p className="mt-1 font-mono text-xs text-slate-200 sm:text-sm">
                  You are distributed to this stage after the game in the next room. Please standby.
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

        {/* Clear Bold PAUSED Overlay */}
        {frameHud && frameHud.phase === 'PAUSED' && bracketView === 'hidden' && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[3px]">
            <div className="flex flex-col items-center gap-2.5 rounded-3xl border-2 border-[#F59E0B]/80 bg-slate-950/95 px-10 py-6 text-center shadow-2xl">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]">
                <Pause className="h-7 w-7" />
              </div>
              <h2 className="font-display text-3xl font-black uppercase tracking-[0.14em] text-[#F59E0B] sm:text-5xl">
                PAUSED
              </h2>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
                Match paused · Standing by for resume countdown
              </p>
            </div>
          </div>
        )}

        {/* Countdown Banner (3 · 2 · 1 · START!) */}
        {countdownLabel && bracketView === 'hidden' && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div
              className={`rounded-2xl border px-10 py-5 font-display font-extrabold text-white shadow-2xl ${
                countdownLabel === 'START!'
                  ? 'border-emerald-400/70 bg-emerald-500/90 text-4xl sm:text-5xl'
                  : 'border-[#F05A1A]/75 bg-slate-950/92 text-6xl sm:text-7xl'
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

        {/* INTERACTIVE SPECTATOR BRACKET OVERLAY */}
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
                                {formatModeBadge(m.mode)}
                              </span>
                              <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                                {m.targetScore === null ? 'DM 3:00' : `FT ${m.targetScore}`}
                              </span>
                            </div>
                          )}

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

        {/* Clean Responsive Empty State when 0 Live Matches are running */}
        {showNoLiveEmptyState && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#060d19]/95 p-4">
            <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-white/[0.12] bg-[#0b1324] p-6 text-center shadow-2xl sm:p-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-500/12 text-sky-300">
                <Eye className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-extrabold text-white sm:text-xl">
                  No live matches running right now
                </h2>
                <p className="text-xs leading-relaxed text-slate-400 sm:text-sm">
                  Active tournament rooms will connect automatically as soon as a live match starts.
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 pt-1 sm:flex-row">
                <button
                  type="button"
                  onClick={returnToHub}
                  className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 font-mono text-xs font-bold text-amber-200 transition-colors hover:border-amber-400 hover:bg-amber-500/25 hover:text-white"
                >
                  <Trophy className="h-4 w-4" aria-hidden="true" />
                  <span>View Bracket / Standings</span>
                </button>
                {onBack && (
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.04] px-5 font-mono text-xs font-bold text-slate-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.08] hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Close</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Room Code Join / Change Room / Hard-Disconnect Overlay */}
        {showJoinModal && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4">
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
                    : 'Connecting to Live Room'}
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
                <button
                  type="button"
                  onClick={returnToHub}
                  className="inline-flex cursor-pointer items-center gap-1 font-mono text-xs text-sky-300 hover:text-white"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Browse Games Hub
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
