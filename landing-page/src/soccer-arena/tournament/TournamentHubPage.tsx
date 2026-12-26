import { memo, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Award,
  Bot,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Flag,
  Gamepad2,
  GripVertical,
  History,
  Lock,
  Maximize2,
  Minimize2,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Shield,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Trophy,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  createInitialMatchState,
  DEFAULT_SPEED_LEVEL,
  DEFAULT_TARGET_SCORE,
  repairRobot,
  resetFullMatch,
  resetPositionsForKickoff,
  setCpuDifficulty,
  setMatchMode,
  setRobotColors,
  setTargetScore,
  resumeCountdownFromPause,
  startCountdownInPlace,
  stepMatchPhysics,
  updateRobotRepairProgress,
} from '../physics';
import { createSoccerArenaScene, type SoccerArenaSceneController } from '../scene';
import {
  computeSumoCpuInput,
  createInitialSumoMatch,
  resetSumoRound,
  stepSumoPhysics,
} from '../../sumo-arena/sumoPhysics';
import { createSumoArenaScene, type SumoSceneController } from '../../sumo-arena/sumoScene';
import type { SumoInput, SumoMatchState } from '../../sumo-arena/types';
import {
  isSoundMuted,
  playChampionFanfare,
  playDeadlockTick,
  playGoalHorn,
  playOpponentArrived,
  playOvertimeSiren,
  playWhistleStart,
  setSoundMuted,
  unlockAudio,
} from '../soundFx';
import {
  ARENA_BACKDROPS,
  resolveRobotHex,
  type ArenaBackdropId,
  type CameraMode,
  type CpuDifficulty,
  type DriveInput,
  type GameMode,
  type MatchPhase,
  type MatchState,
  type PlayerSlot,
  type TournamentControlPolicy,
} from '../types';
import {
  buildRoomJoinUrl,
  buildSpectatorUrl,
  createArenaWirelessHost,
  createManagementHubServer,
  type ArenaWirelessHost,
  type EliminatedSlotMeta,
  type ManagementHubCommand,
  type ManagementHubServer,
  type SpectatorBracketItem,
  type SpectatorRoomDirectoryItem,
  getActiveRelayWsBase,
  type SpectatorStateSnapshot,
  type TransferSlotMeta,
  type WirelessHostStatus,
} from '../wirelessLink';
import { BracketConnectorOverlay } from './BracketConnectorOverlay';
import { ChampionConfetti, FinalTenCountdown } from './ChampionConfetti';
import { MiniPitchPreview } from './MiniPitchPreview';
import {
  buildDynamicBracket,
  computeAutoTopPlacers,
  countJoinedTournamentTeams,
  DEFAULT_TOP_PLACERS,
  describeMatchStakes,
  formatNamedCpuTeam,
  getNextNamedCpuIndex,
  getPlacementVisualStyle,
  getTournamentIdFromUrl,
  getTournamentStorageKey,
  getTournamentSyncChannel,
  hasTournamentStartedOrProgressed,
  isAiOpponentName,
  isNamedAddedCpu,
  isPlaceholderTeamName,
  isSfAutoByeAiName,
  loadSavedTournamentState,
  parseNamedCpuTeam,
  reclaimTournamentTeamInManagement,
  register1v1InstantMatch,
  registerTournamentTeamToManagement,
  resolveDestinationAfterLoss,
  resolveDestinationAfterWin,
  saveAndBroadcastTournamentState,
  SF_AI_HARD_NAME,
  swapOrTransferBracketTeams,
  syncPlacementMatchesLive,
  syncTeamPlayersAndRandomEnemy,
  TOURNAMENTS_LIST_STORAGE_KEY,
  unregisterTournamentTeamFromManagement,
  type BracketMatch,
  type MazeTournamentConfig,
  type RoomRuntimeSummary,
  type SavedTournamentState,
  type SeedRoomConfig,
  type TournamentGameType,
  type TournamentStartStatus,
} from './tournamentTypes';
import {
  archiveCurrentTournament,
  buildPublicTournamentSummaries,
  computeTournamentLeaderboard,
  createNewTournamentSlot,
  DEFAULT_TOURNAMENT_VISIBILITY,
  defaultRaceTargetForMode,
  deleteTournamentSlot,
  formatEventDate,
  formatScheduleWindow,
  getDefaultTournamentEventMeta,
  isGrandFinalMatch,
  loadAllTournaments,
  setTournamentSlotLocked,
  setTournamentSlotPlayerActive,
  switchActiveTournament,
  upsertTournamentSlot,
  type ArchivedTournamentRecord,
  type SavedTournamentSlot,
  type TournamentEventSchedule,
  type TournamentVisibilitySettings,
} from './tournamentEngine';
import {
  buildReportFromArchive,
  buildTournamentReportData,
  exportTournamentDoc,
  exportTournamentExcel,
  exportTournamentPdf,
  type TournamentReportData,
} from './tournamentExport';
import {
  connectMazeTournamentTransport,
  deleteMazeTournamentSnapshot,
  generateMazeShortCode,
  getMazeDifficultyTimeLimitMs,
  getMazeSlotRoomCode,
  getMazeTournamentReadyCounts,
  getMazeTournamentSetupCounts,
  getMazeTournamentShortCode,
  loadMazeTournamentSnapshot,
  mazeRoomBroadcastChannel,
  pruneMazeTournamentSnapshots,
  publishMazeTournamentToRelay,
  removeMazeTournamentFromRelay,
  sanitizeMazeTournamentId,
  saveMazeTournamentSnapshot,
  sortMazeTournamentPlayers,
  type MazeTournamentPlayerRow,
  type MazeTournamentRoundRecord,
  type MazeTournamentSnapshot,
  type MazeTournamentTransport,
} from '../../maze-arena/mazeTournamentLink';
import { MazeAlgoPreview } from '../../maze-arena/BlindMinimap';
import { MazeLiveCameraCard } from '../../maze-arena/MazeLiveCameraCard';
import { computeShortestPathToFinish, generateMaze } from '../../maze-arena/mazeGenerator';
import { MazeSim } from '../../maze-arena/sensorPhysics';
import { DisciplineEmblem } from '../../shared/DisciplineEmblem';
import { IS_SOCCER_ONLY } from '../../shared/buildConfig';

const ALL_SLOTS: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'];

interface RoomRuntime {
  roomId: number;
  matchId: string;
  label: string;
  isWaitingStage: boolean;
  waitingForOpponent: boolean;
  match: MatchState;
  host: ArenaWirelessHost;
  status: WirelessHostStatus | null;
  /** Online PC-relayed player connection & ready flags (merged with direct QR status) */
  relayedConnectedSlots: Record<PlayerSlot, boolean>;
  relayedReadySlots: Record<PlayerSlot, boolean>;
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
  lastLobbyPhase: MatchPhase;
  autoStartTimer: number | null;
  autoStartAt: number | null;
  countdownHomeHadPlayers: boolean;
  countdownAwayHadPlayers: boolean;
  awaitingNewSideFirstConnect: 'home' | 'away' | null;
  lastBroadcastAt: number;
  lastMetaBroadcastAt: number;
  lastMetaVersion: number;
  finishedReported: boolean;
  /** Timestamp (ms) when this room entered GAME_OVER; keeps host alive >= 25s for replays/transfers */
  finishedAt: number | null;
  /** Cached per-slot transfer directives so Phones reconnecting after GAME_OVER still advance cleanly */
  pendingSlotTransfers?: Partial<
    Record<
      PlayerSlot,
      {
        targetRoomCode: string;
        targetSlot: PlayerSlot;
        targetMode: GameMode;
        bannerText: string;
        meta: TransferSlotMeta;
        teamName?: string;
        clientId?: string;
      }
    >
  >;
  /** Cached per-team / clientId transfer directives so Phones reconnecting on any slot after Walkover/GAME_OVER still advance cleanly */
  pendingTeamTransfers?: Record<
    string,
    {
      targetRoomCode: string;
      targetSlot: PlayerSlot;
      targetMode: GameMode;
      bannerText: string;
      meta: TransferSlotMeta;
      teamName?: string;
      clientId?: string;
    }
  >;
  /** One-shot callbacks fired as soon as this room host opens on Cloudflare Relay (`status.hostReady === true`) */
  onHostReadyCallbacks?: Array<() => void>;
  /** Cached per-slot champion notices so winning Phones reconnecting after Grand Final GAME_OVER still celebrate cleanly */
  pendingChampionNotices?: Partial<
    Record<
      PlayerSlot,
      {
        championName: string;
        scoreHome: number;
        scoreAway: number;
        message: string;
        spectatorRoomCode: string;
      }
    >
  >;
  /** True when a BYE team opted into an optional warmup match vs AI while waiting for their real opponent */
  byeAiActive: boolean;
  /** Per-side PC/laptop screen mute state reported by TournamentTeamPortal (for smart Phone Controller audio routing) */
  screenMutedBySide: { home?: boolean; away?: boolean };
  /** Phase remembered before Management paused the tournament so Resume restores PLAYING vs READY accurately */
  prePausePhase: MatchPhase | null;
  /** Manually added CPU bot slots by Management (replaces missing players on chosen team) */
  cpuFilledSlots: Partial<Record<PlayerSlot, boolean>>;
  /** Per-side AI difficulty when a side is CPU-controlled */
  cpuDifficultyBySide: { home?: CpuDifficulty; away?: CpuDifficulty };
  /** Per-slot 180° Flipped Overhead POV flags (from player portal view) */
  flippedSlots: Partial<Record<PlayerSlot, boolean>>;
  /** Per-slot 3rd-person Chase camera flags (from player portal view) */
  chaseSlots: Partial<Record<PlayerSlot, boolean>>;
  /** Serialized signature of broken slots to broadcast lobby_state only when breakdown/repair state changes */
  lastBrokenSig?: string;
  /** Authoritative 1v1 E-Sumo Dohyo simulation state when activeGameType === 'sumo' */
  sumoMatch?: SumoMatchState;
  /** Timestamp (ms) when POSITIONING phase began in a Sumo tournament room */
  sumoPosStartAt?: number;
}

const AUTO_START_DELAY_MS = 1500;
const SPECTATOR_AUTO_TRANSFER_FALLBACK_MS = 18500;
const FINISHED_ROOM_HOST_KEEPALIVE_MS = 35000;

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

/**
 * Isolated live clock badge for the Spotlight 3D modal so ticking seconds never force
 * the 19,000-line TournamentHubPage component to re-render at 1Hz.
 */
const SpotlightClockBadge = memo(function SpotlightClockBadge({
  roomId,
  waitingForOpponent,
  phase,
  overtime,
  fallbackTimeRemaining,
  roomsRef,
}: {
  roomId: number;
  waitingForOpponent: boolean;
  phase: MatchPhase;
  overtime?: boolean;
  fallbackTimeRemaining: number;
  roomsRef: MutableRefObject<Map<number, RoomRuntime>>;
}) {
  const [liveSec, setLiveSec] = useState<number>(() =>
    Math.ceil(roomsRef.current.get(roomId)?.match.matchTimeRemaining ?? fallbackTimeRemaining),
  );
  const [liveOvertime, setLiveOvertime] = useState<boolean>(Boolean(overtime));

  useEffect(() => {
    const sync = () => {
      const rt = roomsRef.current.get(roomId);
      if (!rt) return;
      const nextSec = Math.max(0, Math.ceil(rt.match.matchTimeRemaining));
      const nextOt = Boolean(rt.match.overtime);
      setLiveSec((prev) => (prev === nextSec ? prev : nextSec));
      setLiveOvertime((prev) => (prev === nextOt ? prev : nextOt));
    };
    sync();
    if (phase !== 'PLAYING' && phase !== 'COUNTDOWN') return;
    const id = window.setInterval(sync, 250);
    return () => window.clearInterval(id);
  }, [roomId, phase, fallbackTimeRemaining, roomsRef]);

  return (
    <div
      className={`rounded-lg border px-3 py-1 font-mono text-xs font-extrabold backdrop-blur-sm ${
        liveOvertime && phase === 'PLAYING'
          ? 'animate-pulse border-amber-400/80 bg-amber-500/25 text-amber-200'
          : !liveOvertime && phase === 'PLAYING' && liveSec <= 10
            ? 'animate-pulse border-red-500/80 bg-red-950/90 text-red-200'
            : 'border-white/15 bg-slate-950/85 text-white'
      }`}
    >
      {waitingForOpponent
        ? 'WAITING AREA'
        : liveOvertime && phase === 'PLAYING'
          ? 'OT · GOLDEN GOAL'
          : formatClock(liveSec)}
    </div>
  );
});

function activeSlotsForMode(mode: GameMode): PlayerSlot[] {
  if (mode === '1v1-cpu') return ['p1'];
  if (mode === '2p-1v1') return ['p1', 'p2'];
  if (mode === '2v2-cpu') return ['p1', 'p2', 'p3', 'p4'];
  return ALL_SLOTS;
}

function teamSlotsForSide(mode: GameMode, side: 'home' | 'away'): PlayerSlot[] {
  if (mode === '2p-1v1' || mode === '1v1-cpu') {
    return side === 'home' ? ['p1'] : ['p2'];
  }
  if (mode === '2v2-cpu') {
    return side === 'home' ? ['p1', 'p2'] : ['p3', 'p4'];
  }
  return side === 'home' ? ['p1', 'p2', 'p3'] : ['p4', 'p5', 'p6'];
}

function getEffectiveSlotFlags(rt: RoomRuntime): {
  connectedSlots: Record<PlayerSlot, boolean>;
  readySlots: Record<PlayerSlot, boolean>;
} {
  const connectedSlots = {} as Record<PlayerSlot, boolean>;
  const readySlots = {} as Record<PlayerSlot, boolean>;
  for (const s of ALL_SLOTS) {
    const isHumanConn = Boolean(rt.status?.connectedSlots[s] || rt.relayedConnectedSlots[s]);
    const isCpu = !isHumanConn && Boolean(rt.cpuFilledSlots[s]);
    const conn = isHumanConn || isCpu;
    connectedSlots[s] = conn;
    readySlots[s] =
      isCpu || (isHumanConn && Boolean(rt.status?.readySlots[s] || rt.relayedReadySlots[s]));
  }
  return { connectedSlots, readySlots };
}

function resolveRemoteSlotForSide(
  mode: GameMode,
  slot: PlayerSlot,
  isAway: boolean,
): PlayerSlot {
  if (!isAway) return slot;
  if (mode === '2p-1v1' && slot === 'p1') return 'p2';
  if (mode === '2v2-cpu' && slot === 'p1') return 'p3';
  if (mode === '2v2-cpu' && slot === 'p2') return 'p4';
  if (mode === '3v3-cpu' && slot === 'p1') return 'p4';
  if (mode === '3v3-cpu' && slot === 'p2') return 'p5';
  if (mode === '3v3-cpu' && slot === 'p3') return 'p6';
  return slot;
}

function areBothSidesReady(
  mode: GameMode,
  connectedSlots: Record<PlayerSlot, boolean>,
  readySlots: Record<PlayerSlot, boolean>,
): boolean {
  const avail = activeSlotsForMode(mode);
  const conn = avail.filter((s) => connectedSlots[s]);
  const rdy = avail.filter((s) => connectedSlots[s] && readySlots[s]);
  if (conn.length === 0 || rdy.length !== conn.length) return false;
  if (mode === '1v1-cpu') {
    return Boolean(connectedSlots.p1 && readySlots.p1);
  }
  const homeSlots = teamSlotsForSide(mode, 'home');
  const awaySlots = teamSlotsForSide(mode, 'away');
  const homeReady = homeSlots.every((s) => connectedSlots[s] && readySlots[s]);
  const awayReady = awaySlots.every((s) => connectedSlots[s] && readySlots[s]);
  return homeReady && awayReady;
}

function shouldHostRoom(
  m: BracketMatch,
  spotlightRoomId: number,
  qrModalRoomId: number | null,
): boolean {
  if (m.roomId === null) return false;
  if (m.roundIndex === 0) return true;
  if (m.homeTeam !== 'TBD' || m.awayTeam !== 'TBD') return true;
  if (m.roomId === spotlightRoomId || m.roomId === qrModalRoomId) return true;
  return false;
}

function isSingleFeederMatch(m: BracketMatch, bracket: BracketMatch[]): boolean {
  return Boolean(
    m.hasSingleFeeder ||
      (m.roundIndex > 0 && bracket.filter((x) => x.nextMatchId === m.id).length === 1),
  );
}

function modeShortLabel(mode: GameMode): string {
  if (mode === '3v3-cpu') return '3v3';
  if (mode === '2v2-cpu') return '2v2';
  return '1v1';
}

function buildRoomDirectory(
  bracket: BracketMatch[],
  rooms: Map<number, RoomRuntime>,
): SpectatorRoomDirectoryItem[] {
  const list: SpectatorRoomDirectoryItem[] = [];
  for (const m of bracket) {
    if (m.roomId === null) continue;
    const rt = rooms.get(m.roomId);
    if (!rt) continue;
    // Include Round-1 rooms + any active Waiting Stage room that has at least 1 advancing team
    if (rt.isWaitingStage && rt.teamNames.home === 'TBD' && rt.teamNames.away === 'TBD') {
      continue;
    }
    list.push({
      roomId: rt.roomId,
      label: rt.label,
      roomCode: rt.host.roomCode,
      teamHome: rt.teamNames.home,
      teamAway: rt.teamNames.away,
      scoreHome: rt.match.scoreHome,
      scoreAway: rt.match.scoreAway,
      phase: rt.match.phase,
    });
  }
  return list;
}

function isGrandFinalBracketMatch(m: BracketMatch): boolean {
  return isGrandFinalMatch(m);
}

/**
 * Reconciles bracket finished/winner state against live room runtimes and targetScore rules.
 * Ensures a match that reached GAME_OVER or targetScore (with a non-tied score) NEVER
 * regresses to WAITING / 1/2 RDY or loses its winner.
 */
function reconcileBracketFinishedMatches(
  list: BracketMatch[],
  rooms?: Map<number, RoomRuntime>,
  prevBracket?: BracketMatch[],
): { bracket: BracketMatch[]; changed: boolean; newlyFinishedRoomIds: number[] } {
  const prevById = prevBracket ? new Map(prevBracket.map((bm) => [bm.id, bm])) : null;
  let changed = false;
  const newlyFinishedRoomIds: number[] = [];

  const next = list.map((m) => {
    if (m.isBye) return m;
    const rt = m.roomId !== null ? rooms?.get(m.roomId) : undefined;
    const prev = prevById?.get(m.id);

    // Preserve an already-FINISHED local match if an incoming sync carries stale unfinished state
    // for the same pairing.
    if (
      m.status !== 'FINISHED' &&
      prev &&
      prev.status === 'FINISHED' &&
      prev.winner !== null &&
      prev.homeTeam === m.homeTeam &&
      prev.awayTeam === m.awayTeam
    ) {
      changed = true;
      return {
        ...m,
        status: 'FINISHED' as const,
        winner: prev.winner,
        scoreHome: Math.max(m.scoreHome, prev.scoreHome),
        scoreAway: Math.max(m.scoreAway, prev.scoreAway),
      };
    }

    const rtGameOver = Boolean(rt && !rt.byeAiActive && rt.match.phase === 'GAME_OVER');
    const scoreH =
      rt && !rt.byeAiActive && (rtGameOver || m.status === 'FINISHED')
        ? Math.max(m.scoreHome, rt.match.scoreHome)
        : m.scoreHome;
    const scoreA =
      rt && !rt.byeAiActive && (rtGameOver || m.status === 'FINISHED')
        ? Math.max(m.scoreAway, rt.match.scoreAway)
        : m.scoreAway;
    const targetReached =
      m.targetScore !== null &&
      Math.max(scoreH, scoreA) >= m.targetScore &&
      scoreH !== scoreA &&
      !isPlaceholderTeamName(m.homeTeam) &&
      !isPlaceholderTeamName(m.awayTeam);

    const shouldBeFinished = m.status === 'FINISHED' || rtGameOver || targetReached;
    if (!shouldBeFinished) return m;

    const resolvedWinner: 'home' | 'away' | null =
      m.winner ??
      (scoreH > scoreA
        ? 'home'
        : scoreA > scoreH
          ? 'away'
          : prev?.winner ?? null);

    if (
      m.status !== 'FINISHED' ||
      m.winner !== resolvedWinner ||
      m.scoreHome !== scoreH ||
      m.scoreAway !== scoreA
    ) {
      changed = true;
      if ((m.status !== 'FINISHED' || m.winner === null) && m.roomId !== null) {
        newlyFinishedRoomIds.push(m.roomId);
      }
      return {
        ...m,
        status: 'FINISHED' as const,
        winner: resolvedWinner,
        scoreHome: scoreH,
        scoreAway: scoreA,
      };
    }
    return m;
  });

  return { bracket: changed ? next : list, changed, newlyFinishedRoomIds };
}

function buildBracketDirectory(
  bracket: BracketMatch[],
  rooms: Map<number, RoomRuntime>,
): SpectatorBracketItem[] {
  const reconciled = reconcileBracketFinishedMatches(bracket, rooms).bracket;
  return reconciled.map((m) => {
    const rt = m.roomId !== null ? rooms.get(m.roomId) : undefined;
    return {
      id: m.id,
      roundIndex: m.roundIndex,
      roundTitle: m.roundTitle,
      label: m.label,
      roomCode: rt ? rt.host.roomCode : null,
      mode: m.mode,
      targetScore: m.targetScore,
      homeTeam: m.homeTeam,
      awayTeam: m.awayTeam,
      scoreHome: m.status === 'FINISHED' ? m.scoreHome : (rt?.match.scoreHome ?? m.scoreHome),
      scoreAway: m.status === 'FINISHED' ? m.scoreAway : (rt?.match.scoreAway ?? m.scoreAway),
      isBye: m.isBye,
      status:
        m.status === 'FINISHED'
          ? 'FINISHED'
          : rt?.match.phase === 'PLAYING' || rt?.match.phase === 'COUNTDOWN'
            ? 'LIVE'
            : 'WAITING',
      winner: m.winner,
    };
  });
}

function buildSnapshot(
  rt: RoomRuntime,
  matchNode?: BracketMatch,
  bracketList?: BracketMatch[],
): SpectatorStateSnapshot {
  const s = rt.match;
  const avail = activeSlotsForMode(s.mode);
  const { connectedSlots, readySlots } = getEffectiveSlotFlags(rt);
  const connectedCount = avail.filter((slot) => connectedSlots[slot]).length;
  const readyCount = avail.filter((slot) => connectedSlots[slot] && readySlots[slot]).length;
  const isGrandFinalMatch = Boolean(matchNode && isGrandFinalBracketMatch(matchNode));
  const isGrandFinalFinished =
    isGrandFinalMatch &&
    (matchNode?.status === 'FINISHED' || (!rt.byeAiActive && s.phase === 'GAME_OVER'));
  const grandFinalWinnerSide: 'home' | 'away' | null = isGrandFinalFinished
    ? (matchNode?.winner ??
      (s.scoreHome > s.scoreAway ? 'home' : s.scoreAway > s.scoreHome ? 'away' : null))
    : null;
  const grandFinalChamp =
    isGrandFinalFinished && grandFinalWinnerSide && matchNode
      ? grandFinalWinnerSide === 'home'
        ? matchNode.homeTeam
        : matchNode.awayTeam
      : null;

  const stakes = matchNode ? describeMatchStakes(matchNode, bracketList ?? [matchNode]) : undefined;

  return {
    roomCode: rt.host.roomCode,
    gameType: rt.sumoMatch ? 'sumo' : 'soccer',
    sumoPhase: rt.sumoMatch
      ? rt.match.phase === 'GAME_OVER' || matchNode?.status === 'FINISHED'
        ? 'MATCH_OVER'
        : rt.sumoMatch.phase
      : undefined,
    sumoP1Ready: rt.sumoMatch?.p1Ready,
    sumoP2Ready: rt.sumoMatch?.p2Ready,
    sumoRoundNumber: rt.sumoMatch?.roundNumber,
    roomLabel: rt.label,
    matchTitle: stakes?.title,
    matchStakes: stakes?.stakesLine,
    matchTone: stakes?.tone,
    waitingForOpponent: rt.waitingForOpponent,
    mode: s.mode,
    phase: s.phase,
    scoreHome: s.scoreHome,
    scoreAway: s.scoreAway,
    matchTimeRemaining: s.matchTimeRemaining,
    overtime: s.overtime,
    isGrandFinal: isGrandFinalFinished,
    championName: grandFinalChamp,
    connectedCount,
    readyCount,
    maxSlots: avail.length,
    spectatorCount: rt.host.getSpectatorCount(),
    targetScore: s.targetScore,
    teamNames: { ...rt.teamNames },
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
    robots: s.robots
      .filter((r) => !r.hidden)
      .map((r) => ({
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
  };
}

const MAZE_SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAZE_PLAYER_SLOT_PRESETS = [2, 4, 6, 8, 10, 12, 16, 20] as const;
const DEFAULT_MAZE_TARGET_PLAYERS = 10;

const MAZE_DIFFICULTY_OPTIONS: Array<{
  id: MazeTournamentConfig['difficulty'];
  label: string;
  size: string;
  blindSize: string;
  totalBlackoutSize: string;
}> = [
  { id: 'easy', label: 'Easy', size: '10×10', blindSize: '9×9', totalBlackoutSize: '11×11' },
  { id: 'medium', label: 'Medium', size: '15×15', blindSize: '12×12', totalBlackoutSize: '15×15' },
  { id: 'hard', label: 'Hard', size: '21×21', blindSize: '16×16', totalBlackoutSize: '19×19' },
];

function getMazeDifficultySize(
  diff: MazeTournamentConfig['difficulty'],
  visionMode?: MazeTournamentConfig['visionMode'],
): string {
  const opt = MAZE_DIFFICULTY_OPTIONS.find((d) => d.id === diff);
  if (!opt) return '';
  const resolved = resolveMazeVisionMode({ visionMode });
  if (resolved === 'blind') return opt.blindSize;
  if (resolved === 'total-blackout') return opt.totalBlackoutSize;
  return opt.size;
}

const MAZE_ALGORITHM_OPTIONS: Array<{
  id: MazeTournamentConfig['algorithm'];
  label: string;
}> = [
  { id: 'dfs-corridor', label: 'DFS Corridor' },
  { id: 'prim-branching', label: 'Prim Branching' },
  { id: 'braided-loops', label: 'Braided Loops' },
];

const MAZE_FINISH_OPTIONS: Array<{
  id: MazeTournamentConfig['finishPlacement'];
  label: string;
}> = [
  { id: 'corner-end', label: 'Corner End' },
  { id: 'center-core', label: 'Center Core' },
];

const MAZE_VISION_OPTIONS: Array<{
  id: NonNullable<MazeTournamentConfig['visionMode']>;
  label: string;
}> = [
  { id: 'blind', label: 'Sonar Blackout' },
  { id: 'total-blackout', label: 'Total Blackout' },
  { id: 'open-eyes', label: 'Open Spotlight' },
];

function resolveMazeVisionMode(
  cfg?: Pick<MazeTournamentConfig, 'visionMode'> | null,
): NonNullable<MazeTournamentConfig['visionMode']> {
  if (cfg?.visionMode === 'open-eyes') return 'open-eyes';
  if (cfg?.visionMode === 'total-blackout') return 'total-blackout';
  return 'blind';
}

function getMazeVisionLabel(mode?: MazeTournamentConfig['visionMode']): string {
  if (mode === 'open-eyes') return 'Open Spotlight';
  if (mode === 'total-blackout') return 'Total Blackout';
  return 'Sonar Blackout';
}

function resolveMazeTargetPlayers(cfg?: MazeTournamentConfig | null): number {
  const raw = cfg?.targetPlayers;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 2) {
    return Math.min(64, Math.max(2, Math.round(raw)));
  }
  return DEFAULT_MAZE_TARGET_PLAYERS;
}

function generateMazeSeed(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += MAZE_SEED_ALPHABET[Math.floor(Math.random() * MAZE_SEED_ALPHABET.length)];
  }
  return `MZ-${out}`;
}

function createDefaultMazeConfig(): MazeTournamentConfig {
  return {
    difficulty: 'medium',
    algorithm: 'dfs-corridor',
    finishPlacement: 'corner-end',
    seed: generateMazeSeed(),
    sensorRangeCm: 110,
    visionMode: 'blind',
    targetPlayers: DEFAULT_MAZE_TARGET_PLAYERS,
  };
}

function getGameTypeBadgeMeta(gt: TournamentGameType | undefined): {
  label: string;
  className: string;
} {
  if (gt === 'mazebot') {
    return {
      label: 'MAZEBOT',
      className: 'border border-cyan-400/45 bg-cyan-500/15 text-cyan-300',
    };
  }
  if (gt === 'sumo') {
    return {
      label: 'SUMO',
      className: 'border border-amber-400/45 bg-amber-500/15 text-amber-300',
    };
  }
  return {
    label: 'SOCCER',
    className: 'border border-[#F05A1A]/45 bg-[#F05A1A]/15 text-[#fb923c]',
  };
}

function getMazeDifficultyLabel(
  diff: MazeTournamentConfig['difficulty'],
  visionMode?: MazeTournamentConfig['visionMode'],
): string {
  const opt = MAZE_DIFFICULTY_OPTIONS.find((d) => d.id === diff);
  if (!opt) return diff;
  return `${opt.label} ${getMazeDifficultySize(diff, visionMode)}`;
}

function getMazeAlgorithmLabel(algo: MazeTournamentConfig['algorithm']): string {
  return MAZE_ALGORITHM_OPTIONS.find((a) => a.id === algo)?.label ?? algo;
}

function buildMazePilotJoinUrl(
  slotIdOrCode: string,
  cfg: MazeTournamentConfig,
  controlPolicy: TournamentControlPolicy,
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://erovoutika-soccer.pages.dev';
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  const u = new URL(`${base}maze.html`, origin);
  u.searchParams.set('mode', 'tournament');
  u.searchParams.set('tourn', getMazeTournamentShortCode(slotIdOrCode));
  u.searchParams.set('seed', cfg.seed);
  u.searchParams.set('difficulty', cfg.difficulty);
  u.searchParams.set('algorithm', cfg.algorithm);
  u.searchParams.set('algo', cfg.algorithm);
  u.searchParams.set('finish', cfg.finishPlacement);
  u.searchParams.set('range', String(cfg.sensorRangeCm));
  u.searchParams.set('vision', resolveMazeVisionMode(cfg));
  u.searchParams.set('policy', controlPolicy);
  return u.toString();
}

function buildMazeSpectatorUrl(
  slotIdOrCode: string,
  cfg: MazeTournamentConfig,
  roomCode: string,
  view: 'blind' | 'god',
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://erovoutika-soccer.pages.dev';
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  const u = new URL(`${base}maze.html`, origin);
  u.searchParams.set('mode', 'spectator');
  u.searchParams.set('room', roomCode);
  u.searchParams.set('tourn', getMazeTournamentShortCode(slotIdOrCode));
  u.searchParams.set('seed', cfg.seed);
  u.searchParams.set('difficulty', cfg.difficulty);
  u.searchParams.set('algorithm', cfg.algorithm);
  u.searchParams.set('algo', cfg.algorithm);
  u.searchParams.set('finish', cfg.finishPlacement);
  u.searchParams.set('vision', resolveMazeVisionMode(cfg));
  u.searchParams.set('view', view);
  return u.toString();
}

function fmtMazeTime(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
}

interface MazeTournamentExportData {
  eventName: string;
  shortCode: string;
  eventDateLabel: string;
  scheduleLabel: string;
  generatedAtLabel: string;
  roundNumber: number;
  difficultyLabel: string;
  visionLabel: string;
  algorithmLabel: string;
  seed: string;
  championName: string;
  totalPlayers: number;
  clearedCount: number;
  activeCount: number;
  fastestClearLabel: string;
  players: MazeTournamentPlayerRow[];
  roundHistory: MazeTournamentRoundRecord[];
}

function escapeMazeHtml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeMazeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function slugifyMazeFileName(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'erovoutika-mazebot-tournament';
}

function triggerMazeBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function formatMazePlayerExportRow(p: MazeTournamentPlayerRow, idx: number): {
  rank: string;
  status: string;
  toFinish: string;
  time: string;
  type: string;
} {
  const timedOut = p.runStatus === 'FINISHED' && Boolean(p.timedOut || p.clearTimeMs === null);
  const rank = p.runStatus === 'DQ' ? 'DQ' : `#${idx + 1}`;
  const status = timedOut ? "TIME'S UP" : p.runStatus === 'FINISHED' ? 'CLEARED' : p.runStatus;
  const toFinish = timedOut
    ? typeof p.distanceToFinishM === 'number' && Number.isFinite(p.distanceToFinishM)
      ? `${p.distanceToFinishM.toFixed(2)} m left`
      : '—'
    : p.runStatus === 'FINISHED'
      ? 'Cleared'
      : typeof p.distanceToFinishM === 'number' && Number.isFinite(p.distanceToFinishM)
        ? `${p.distanceToFinishM.toFixed(2)} m`
        : '—';
  const time =
    p.clearTimeMs !== null && !timedOut
      ? fmtMazeTime(p.clearTimeMs)
      : timedOut || p.runStatus === 'RACING'
        ? fmtMazeTime(p.elapsedMs)
        : '—';
  const type = p.isAi ? `AI (${p.aiDifficulty ?? 'hard'})` : 'Human';
  return { rank, status, toFinish, time, type };
}

function buildMazeHtmlReport(data: MazeTournamentExportData, forWord = false): string {
  const renderTableRows = (rows: MazeTournamentPlayerRow[]) =>
    rows
      .map((p, idx) => {
        const f = formatMazePlayerExportRow(p, idx);
        return `<tr>
          <td style="text-align:center;font-weight:700;">${escapeMazeHtml(f.rank)}</td>
          <td style="font-weight:700;">${escapeMazeHtml(p.name)}</td>
          <td>${escapeMazeHtml(f.type)}</td>
          <td style="text-align:center;">${escapeMazeHtml(f.status)}</td>
          <td style="text-align:right;">${p.mappedPct}%</td>
          <td style="text-align:right;">${escapeMazeHtml(f.toFinish)}</td>
          <td style="text-align:right;">${p.wallBumps}</td>
          <td style="text-align:right;font-weight:700;">${escapeMazeHtml(f.time)}</td>
        </tr>`;
      })
      .join('');

  const historySections =
    data.roundHistory.length > 0
      ? `<h2 style="margin-top:26px;font-size:15px;border-bottom:2px solid #e2e8f0;padding-bottom:6px;color:#0f172a;">Previous Rounds History (${data.roundHistory.length})</h2>
        ${data.roundHistory
          .map(
            (r) => `<div style="margin-top:14px;">
              <div style="font-size:12.5px;font-weight:700;color:#1e293b;margin-bottom:6px;">
                Round ${r.roundNumber} · ${escapeMazeHtml(getMazeDifficultyLabel(r.difficulty, r.visionMode))} · ${escapeMazeHtml(getMazeVisionLabel(r.visionMode))} · Seed ${escapeMazeHtml(r.seed)} · Champion: ${escapeMazeHtml(r.championName)}
              </div>
              <table>
                <thead>
                  <tr>
                    <th style="text-align:center;">#</th>
                    <th>Player</th>
                    <th>Type</th>
                    <th style="text-align:center;">Status</th>
                    <th style="text-align:right;">Mapped %</th>
                    <th style="text-align:right;">To Finish</th>
                    <th style="text-align:right;">Wall Bumps</th>
                    <th style="text-align:right;">Clear Time</th>
                  </tr>
                </thead>
                <tbody>${renderTableRows(sortMazeTournamentPlayers(r.players))}</tbody>
              </table>
            </div>`,
          )
          .join('')}`
      : '';

  return `<!DOCTYPE html>
<html${forWord ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"' : ''}>
<head>
  <meta charset="utf-8" />
  <title>${escapeMazeHtml(data.eventName)} — Official MazeBot Results</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 28px; }
    .eyebrow { font-size: 11px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #d97706; }
    h1 { margin: 4px 0 6px; font-size: 24px; color: #0f172a; }
    .meta { font-size: 12px; color: #475569; margin-bottom: 18px; }
    .kpis { width: 100%; border-collapse: separate; border-spacing: 10px 0; margin: 0 -10px 20px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; width: 25%; }
    .kpi-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; }
    .kpi-val { font-size: 16px; font-weight: 800; color: #0f172a; margin-top: 3px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; }
    th { background: #0f172a; color: #f8fafc; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.06em; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <div class="eyebrow">Erovoutika Virtual Arena · Official MazeBot Tournament Results</div>
  <h1>${escapeMazeHtml(data.eventName)} (Round ${data.roundNumber})</h1>
  <div class="meta">
    Code: <strong>${escapeMazeHtml(data.shortCode)}</strong> · ${escapeMazeHtml(data.eventDateLabel)} · ${escapeMazeHtml(data.scheduleLabel)} · ${escapeMazeHtml(data.difficultyLabel)} · ${escapeMazeHtml(data.visionLabel)} · ${escapeMazeHtml(data.algorithmLabel)} · Seed ${escapeMazeHtml(data.seed)} · Generated ${escapeMazeHtml(data.generatedAtLabel)}
  </div>
  <table class="kpis">
    <tr>
      <td class="kpi"><div class="kpi-label">Champion</div><div class="kpi-val">${escapeMazeHtml(data.championName)}</div></td>
      <td class="kpi"><div class="kpi-label">Players</div><div class="kpi-val">${data.totalPlayers}</div></td>
      <td class="kpi"><div class="kpi-label">Cleared / Total</div><div class="kpi-val">${data.clearedCount} / ${data.activeCount}</div></td>
      <td class="kpi"><div class="kpi-label">Fastest Time</div><div class="kpi-val">${escapeMazeHtml(data.fastestClearLabel)}</div></td>
    </tr>
  </table>
  <h2 style="font-size:15px;border-bottom:2px solid #e2e8f0;padding-bottom:6px;color:#0f172a;">Official Standings — Round ${data.roundNumber}</h2>
  <table>
    <thead>
      <tr>
        <th style="text-align:center;">#</th>
        <th>Player</th>
        <th>Type</th>
        <th style="text-align:center;">Status</th>
        <th style="text-align:right;">Mapped %</th>
        <th style="text-align:right;">To Finish</th>
        <th style="text-align:right;">Wall Bumps</th>
        <th style="text-align:right;">Clear Time</th>
      </tr>
    </thead>
    <tbody>${renderTableRows(data.players)}</tbody>
  </table>
  ${historySections}
</body>
</html>`;
}

function exportMazeTournamentPdf(data: MazeTournamentExportData): void {
  const html = buildMazeHtmlReport(data, false);
  const win = window.open('', '_blank', 'width=1024,height=780');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => {
      try {
        win.print();
      } catch {
        // user closed window
      }
    }, 280);
  } else {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    triggerMazeBlobDownload(blob, `${slugifyMazeFileName(data.eventName)}-results.html`);
  }
}

function exportMazeTournamentExcel(data: MazeTournamentExportData): void {
  const cell = (v: string | number, type: 'String' | 'Number' = 'String', styleId?: string) =>
    `<Cell${styleId ? ` ss:StyleID="${styleId}"` : ''}><Data ss:Type="${type}">${escapeMazeXml(String(v))}</Data></Cell>`;

  const standingsRows = data.players
    .map((p, idx) => {
      const f = formatMazePlayerExportRow(p, idx);
      return `<Row>${cell(f.rank)}${cell(p.name)}${cell(f.type)}${cell(f.status)}${cell(p.mappedPct, 'Number')}${cell(f.toFinish)}${cell(p.wallBumps, 'Number')}${cell(f.time)}</Row>`;
    })
    .join('');

  const historySheet =
    data.roundHistory.length > 0
      ? `<Worksheet ss:Name="Round History"><Table>
          <Row>${cell('Round', 'String', 'hdr')}${cell('Difficulty', 'String', 'hdr')}${cell('Vision', 'String', 'hdr')}${cell('Seed', 'String', 'hdr')}${cell('Rank', 'String', 'hdr')}${cell('Player', 'String', 'hdr')}${cell('Type', 'String', 'hdr')}${cell('Status', 'String', 'hdr')}${cell('Mapped %', 'String', 'hdr')}${cell('To Finish', 'String', 'hdr')}${cell('Wall Bumps', 'String', 'hdr')}${cell('Clear Time', 'String', 'hdr')}</Row>
          ${data.roundHistory
            .flatMap((r) =>
              sortMazeTournamentPlayers(r.players).map((p, idx) => {
                const f = formatMazePlayerExportRow(p, idx);
                return `<Row>${cell(`Round ${r.roundNumber}`)}${cell(getMazeDifficultyLabel(r.difficulty, r.visionMode))}${cell(getMazeVisionLabel(r.visionMode))}${cell(r.seed)}${cell(f.rank)}${cell(p.name)}${cell(f.type)}${cell(f.status)}${cell(p.mappedPct, 'Number')}${cell(f.toFinish)}${cell(p.wallBumps, 'Number')}${cell(f.time)}</Row>`;
              }),
            )
            .join('')}
        </Table></Worksheet>`
      : '';

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="title"><Font ss:Bold="1" ss:Size="13"/></Style>
    <Style ss:ID="hdr"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0F172A" ss:Pattern="Solid"/></Style>
  </Styles>
  <Worksheet ss:Name="Official Standings">
    <Table>
      <Row>${cell(`${data.eventName} — Round ${data.roundNumber} Official MazeBot Results`, 'String', 'title')}</Row>
      <Row>${cell(`Code: ${data.shortCode} · ${data.eventDateLabel} · ${data.scheduleLabel} · ${data.difficultyLabel} · ${data.visionLabel} · Champion: ${data.championName} · Fastest: ${data.fastestClearLabel}`)}</Row>
      <Row/>
      <Row>${cell('Rank', 'String', 'hdr')}${cell('Player', 'String', 'hdr')}${cell('Type', 'String', 'hdr')}${cell('Status', 'String', 'hdr')}${cell('Mapped %', 'String', 'hdr')}${cell('To Finish', 'String', 'hdr')}${cell('Wall Bumps', 'String', 'hdr')}${cell('Clear Time', 'String', 'hdr')}</Row>
      ${standingsRows}
    </Table>
  </Worksheet>
  ${historySheet}
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
  triggerMazeBlobDownload(blob, `${slugifyMazeFileName(data.eventName)}-round-${data.roundNumber}.xls`);
}

function exportMazeTournamentDoc(data: MazeTournamentExportData): void {
  const html = buildMazeHtmlReport(data, true);
  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  triggerMazeBlobDownload(blob, `${slugifyMazeFileName(data.eventName)}-round-${data.roundNumber}.doc`);
}

function createInitialMazeSnapshot(
  slotId: string,
  eventMeta: TournamentEventSchedule,
  cfg: MazeTournamentConfig,
  controlPolicy: TournamentControlPolicy,
): MazeTournamentSnapshot {
  const tid = sanitizeMazeTournamentId(slotId);
  const existing = loadMazeTournamentSnapshot(tid);
  const targetPlayers = resolveMazeTargetPlayers(cfg);
  const shortCode = existing
    ? getMazeTournamentShortCode(existing)
    : generateMazeShortCode(tid);
  if (existing) {
    // If Management reloaded during COUNTDOWN or LIVE, keep the heat running live (never stuck in COUNTDOWN or forced paused)
    const restoredPhase =
      existing.phase === 'COUNTDOWN' ? 'LIVE' : existing.phase;
    const restoredPaused =
      restoredPhase === 'LIVE' ? false : Boolean(existing.paused);
    return {
      ...existing,
      tournamentId: tid,
      shortCode,
      eventName: eventMeta.eventName || existing.eventName,
      seed: cfg.seed,
      difficulty: cfg.difficulty,
      algorithm: cfg.algorithm,
      finishPlacement: cfg.finishPlacement,
      sensorRangeCm: cfg.sensorRangeCm,
      visionMode: resolveMazeVisionMode({ visionMode: cfg.visionMode ?? existing.visionMode }),
      controlPolicy,
      targetPlayers,
      phase: restoredPhase,
      countdown: restoredPhase === 'LIVE' ? null : existing.countdown,
      startedAt: restoredPhase === 'LIVE' ? (existing.startedAt ?? Date.now()) : existing.startedAt,
      paused: restoredPaused,
    };
  }
  return {
    tournamentId: tid,
    shortCode,
    eventName: eventMeta.eventName || 'Ero-MazeBot Tournament',
    seed: cfg.seed,
    difficulty: cfg.difficulty,
    algorithm: cfg.algorithm,
    finishPlacement: cfg.finishPlacement,
    sensorRangeCm: cfg.sensorRangeCm,
    visionMode: resolveMazeVisionMode(cfg),
    controlPolicy,
    targetPlayers,
    phase: 'LOBBY',
    countdown: null,
    startedAt: null,
    players: [],
    updatedAt: Date.now(),
  };
}

function MazeBotJoinQrModal({
  open,
  slotId,
  shortCode,
  eventName,
  config,
  controlPolicy,
  onClose,
}: {
  open: boolean;
  slotId: string;
  shortCode?: string;
  eventName: string;
  config: MazeTournamentConfig;
  controlPolicy: TournamentControlPolicy;
  onClose: () => void;
}) {
  const tid = sanitizeMazeTournamentId(slotId);
  const displayCode = getMazeTournamentShortCode({ tournamentId: tid, shortCode });
  const joinUrl = buildMazePilotJoinUrl(displayCode, config, controlPolicy);
  const blindUrl = buildMazeSpectatorUrl(displayCode, config, tid, 'blind');
  const godUrl = buildMazeSpectatorUrl(displayCode, config, tid, 'god');
  const [joinQr, setJoinQr] = useState<string>('');
  const [specQr, setSpecQr] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'join' | 'spec' | 'god' | 'code' | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    QRCode.toDataURL(joinUrl, { margin: 1, width: 200, color: { dark: '#060d19', light: '#ffffff' } })
      .then((url) => {
        if (!cancelled) setJoinQr(url);
      })
      .catch(() => {
        if (!cancelled) setJoinQr('');
      });
    QRCode.toDataURL(blindUrl, { margin: 1, width: 200, color: { dark: '#060d19', light: '#ffffff' } })
      .then((url) => {
        if (!cancelled) setSpecQr(url);
      })
      .catch(() => {
        if (!cancelled) setSpecQr('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, joinUrl, blindUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopy = (key: 'join' | 'spec' | 'god' | 'code', value: string) => {
    navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="MazeBot Join and Spectator QR Codes"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-2xl flex-col gap-4 rounded-2xl border border-cyan-400/35 bg-[#060D19] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md border border-cyan-400/45 bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
                <QrCode className="h-3 w-3" />
                Join QR
              </span>
              <span className="rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-extrabold text-amber-300">
                Seed {config.seed}
              </span>
            </div>
            <h3 className="mt-1.5 truncate font-display text-lg font-extrabold text-white">
              {eventName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Join QR modal"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Prominent 4-char Tournament Code */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-[#040914] px-4 py-3">
          <div className="min-w-0">
            <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Tournament Join Code
            </span>
            <span className="font-mono text-2xl font-black tracking-[0.28em] text-white sm:text-3xl">
              {displayCode}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleCopy('code', displayCode)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 font-mono text-xs font-extrabold text-amber-200 transition-colors hover:bg-amber-500/25"
          >
            {copiedKey === 'code' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedKey === 'code' ? 'Code Copied' : 'Copy Code'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col items-center gap-2.5 rounded-xl border border-emerald-400/30 bg-[#040914] p-4">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
              <Users className="h-3.5 w-3.5" />
              Player Join QR
            </span>
            {joinQr ? (
              <img
                src={joinQr}
                alt={`Player Join QR for ${displayCode}`}
                className="h-44 w-44 rounded-xl bg-white p-1.5"
              />
            ) : (
              <div className="flex h-44 w-44 items-center justify-center rounded-xl bg-slate-900 font-mono text-xs text-slate-500">
                Generating QR…
              </div>
            )}
            <div className="grid w-full grid-cols-2 gap-1.5 font-mono text-[10.5px] font-bold">
              <button
                type="button"
                onClick={() => handleCopy('join', joinUrl)}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-2 text-emerald-200 transition-colors hover:bg-emerald-500/25"
              >
                {copiedKey === 'join' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'join' ? 'Copied' : 'Copy Link'}
              </button>
              <a
                href={joinUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#F05A1A] px-2.5 py-2 text-white transition-colors hover:bg-[#d94e12]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Launch Player
              </a>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2.5 rounded-xl border border-cyan-400/30 bg-[#040914] p-4">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
              <Eye className="h-3.5 w-3.5" />
              Spectator QR
            </span>
            {specQr ? (
              <img
                src={specQr}
                alt={`Spectator QR for ${displayCode}`}
                className="h-44 w-44 rounded-xl bg-white p-1.5"
              />
            ) : (
              <div className="flex h-44 w-44 items-center justify-center rounded-xl bg-slate-900 font-mono text-xs text-slate-500">
                Generating QR…
              </div>
            )}
            <div className="grid w-full grid-cols-3 gap-1.5 font-mono text-[10px] font-bold">
              <button
                type="button"
                onClick={() => handleCopy('spec', blindUrl)}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2 py-2 text-cyan-200 transition-colors hover:bg-cyan-500/25"
              >
                {copiedKey === 'spec' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey === 'spec' ? 'Copied' : 'Copy'}
              </button>
              <a
                href={blindUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2 py-2 text-cyan-100 transition-colors hover:bg-cyan-500/25"
              >
                <Eye className="h-3 w-3" />
                Watch
              </a>
              <a
                href={godUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-2 text-amber-200 transition-colors hover:bg-amber-500/25"
              >
                <ExternalLink className="h-3 w-3" />
                God
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ActionTooltip({
  label,
  align = 'center',
}: {
  label: string;
  align?: 'center' | 'right';
}) {
  return (
    <span
      role="tooltip"
      className={`pointer-events-none absolute top-full z-40 mt-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-[#040914] px-2.5 py-1 font-mono text-[10px] font-semibold text-slate-100 opacity-0 shadow-xl transition-opacity duration-150 group-focus-visible:opacity-100 group-hover:opacity-100 ${
        align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2'
      }`}
    >
      {label}
    </span>
  );
}

function MazeAlgorithmPicker({
  value,
  onChange,
}: {
  value: MazeTournamentConfig['algorithm'];
  onChange: (algo: MazeTournamentConfig['algorithm']) => void;
}) {
  const [hovered, setHovered] = useState<{
    algo: MazeTournamentConfig['algorithm'];
    left: number;
    top: number;
    placeBelow: boolean;
  } | null>(null);

  const showPreview = (
    el: HTMLElement,
    algo: MazeTournamentConfig['algorithm'],
  ) => {
    const rect = el.getBoundingClientRect();
    const popW = 200;
    const clampedLeft = Math.max(
      12,
      Math.min(window.innerWidth - popW - 12, rect.left + rect.width / 2 - popW / 2),
    );
    const placeBelow = rect.top < 250;
    setHovered({
      algo,
      left: clampedLeft,
      top: placeBelow ? rect.bottom + 8 : rect.top - 8,
      placeBelow,
    });
  };

  const [justRolled, setJustRolled] = useState(false);

  const handleRandomAlgorithm = () => {
    const picked =
      MAZE_ALGORITHM_OPTIONS[Math.floor(Math.random() * MAZE_ALGORITHM_OPTIONS.length)];
    if (picked) onChange(picked.id);
    setJustRolled(true);
    window.setTimeout(() => setJustRolled(false), 450);
  };

  return (
    <div className="relative">
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
        {MAZE_ALGORITHM_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            onMouseEnter={(e) => showPreview(e.currentTarget, opt.id)}
            onMouseLeave={() => setHovered(null)}
            onFocus={(e) => showPreview(e.currentTarget, opt.id)}
            onBlur={() => setHovered(null)}
            className={`cursor-pointer rounded-lg border px-1.5 py-2 text-[9.5px] font-extrabold leading-tight transition-colors ${
              value === opt.id
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-cyan-400/50 hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        ))}
        <button
          type="button"
          onClick={handleRandomAlgorithm}
          title="Pick a random maze algorithm"
          className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-[9.5px] font-extrabold leading-tight transition-colors ${
            justRolled
              ? 'border-amber-300 bg-amber-500/25 text-amber-100'
              : 'border-amber-400/45 bg-amber-500/10 text-amber-200 hover:border-amber-400 hover:bg-amber-500/20 hover:text-white'
          }`}
        >
          <Shuffle className="h-3 w-3 shrink-0" />
          Random
        </button>
      </div>
      {hovered && (
        <div
          className="pointer-events-none fixed z-[90] w-[200px]"
          style={{
            left: hovered.left,
            top: hovered.placeBelow ? hovered.top : undefined,
            bottom: hovered.placeBelow ? undefined : window.innerHeight - hovered.top,
          }}
        >
          <MazeAlgoPreview algorithm={hovered.algo} />
        </div>
      )}
    </div>
  );
}

function MazeFinishPicker({
  value,
  onChange,
}: {
  value: MazeTournamentConfig['finishPlacement'];
  onChange: (next: MazeTournamentConfig['finishPlacement']) => void;
}) {
  const [justRolled, setJustRolled] = useState(false);

  const handleRandomFinish = () => {
    const picked =
      MAZE_FINISH_OPTIONS[Math.floor(Math.random() * MAZE_FINISH_OPTIONS.length)];
    if (picked) onChange(picked.id);
    setJustRolled(true);
    window.setTimeout(() => setJustRolled(false), 450);
  };

  return (
    <div className="grid grid-cols-3 gap-1">
      {MAZE_FINISH_OPTIONS.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`cursor-pointer rounded-lg border px-2 py-2 text-[10px] font-extrabold transition-colors ${
            value === opt.id
              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
              : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-white'
          }`}
        >
          {opt.label}
        </button>
      ))}
      <button
        type="button"
        onClick={handleRandomFinish}
        title="Pick a random finish placement"
        className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[10px] font-extrabold transition-colors ${
          justRolled
            ? 'border-amber-300 bg-amber-500/25 text-amber-100'
            : 'border-amber-400/45 bg-amber-500/10 text-amber-200 hover:border-amber-400 hover:bg-amber-500/20 hover:text-white'
        }`}
      >
        <Shuffle className="h-3 w-3 shrink-0" />
        Random
      </button>
    </div>
  );
}

function MazeSlotPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (nextSlots: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText(String(value));
  }, [value]);

  const commit = (raw: string) => {
    const parsed = parseInt(raw, 10);
    const clamped = Number.isFinite(parsed)
      ? Math.max(2, Math.min(64, Math.round(parsed)))
      : value;
    setText(String(clamped));
    onChange(clamped);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="grid flex-1 grid-cols-4 gap-1 sm:grid-cols-8">
        {MAZE_PLAYER_SLOT_PRESETS.map((cnt) => (
          <button
            key={cnt}
            type="button"
            onClick={() => onChange(cnt)}
            className={`cursor-pointer rounded-xl border py-2 text-[10.5px] font-extrabold tabular-nums transition-colors ${
              value === cnt
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-white'
            }`}
          >
            {cnt}
          </button>
        ))}
      </div>
      <input
        type="text"
        inputMode="numeric"
        value={text}
        onChange={(e) => {
          const clean = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
          setText(clean);
          const n = parseInt(clean, 10);
          if (Number.isFinite(n) && n >= 2 && n <= 64) onChange(n);
        }}
        onBlur={() => commit(text)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(text);
        }}
        aria-label="Custom player slots (2 to 64)"
        title="Custom player slots (2–64)"
        className="w-14 shrink-0 rounded-xl border border-cyan-400/50 bg-[#060d19] px-2 py-2 text-center text-xs font-extrabold tabular-nums text-white outline-none focus:border-cyan-300"
      />
    </div>
  );
}

type MazeAiDifficulty = 'easy' | 'normal' | 'hard';
const MAZE_AI_DIFF_ORDER: MazeAiDifficulty[] = ['easy', 'normal', 'hard'];
const MAZE_AI_DEFAULT_COLORS = [
  '#F05A1A',
  '#06B6D4',
  '#10B981',
  '#2563EB',
  '#F59E0B',
  '#EF4444',
  '#E2E8F0',
  '#181C24',
] as const;

function sanitizeHexColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed) ? trimmed : undefined;
}

function formatMazeAiName(diff: MazeAiDifficulty, num: number): string {
  const lbl = diff === 'easy' ? 'Easy' : diff === 'normal' ? 'Normal' : 'Hard';
  return `Erovoutika AI ${lbl} ${num}`;
}

function mazeHash32(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

interface SlotMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  title?: string;
  onSelect: () => void;
}

function SlotRowMenu({ label, items }: { label: string; items: SlotMenuItem[] }) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ right: number; top?: number; bottom?: number } | null>(null);
  const open = pos !== null;

  useEffect(() => {
    if (!open) return;
    const close = () => setPos(null);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        btnRef.current?.focus();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  const toggle = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    if (open) {
      setPos(null);
      return;
    }
    const btn = btnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const estimatedHeight = items.length * 34 + 10;
    const openUp = r.bottom + estimatedHeight > window.innerHeight - 8 && r.top > estimatedHeight;
    const right = Math.max(8, window.innerWidth - r.right);
    setPos(
      openUp
        ? { right, bottom: window.innerHeight - r.top + 4 }
        : { right, top: r.bottom + 4 },
    );
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => e.stopPropagation()}
        className={`inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors ${
          open
            ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
            : 'border-white/10 bg-[#060D19] text-slate-400 hover:border-cyan-400/45 hover:text-white'
        }`}
      >
        <MoreVertical className="h-3.5 w-3.5" />
      </button>
      {pos && (
        <div
          ref={menuRef}
          role="menu"
          style={{ position: 'fixed', right: pos.right, top: pos.top, bottom: pos.bottom }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          className="z-[70] w-56 overflow-hidden rounded-xl border border-white/[0.14] bg-[#040914] py-1 font-mono text-[11px] shadow-2xl"
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              title={item.title}
              onClick={() => {
                setPos(null);
                item.onSelect();
              }}
              className={`flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                item.tone === 'danger'
                  ? 'text-rose-300 hover:bg-rose-500/15'
                  : 'text-slate-200 hover:bg-cyan-500/10 hover:text-white'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function MazeBotTournamentOpsPanel({
  slotId,
  eventMeta,
  controlPolicy,
  isTournamentArchived = false,
  onUpdateConfig,
  onFinishArchiveTournament,
  onReopenTournamentForNextRound,
}: {
  slotId: string;
  eventMeta: TournamentEventSchedule;
  controlPolicy: TournamentControlPolicy;
  isTournamentArchived?: boolean;
  onUpdateConfig: (nextConfig: MazeTournamentConfig, nextPolicy?: TournamentControlPolicy) => void;
  onFinishArchiveTournament?: (championName: string, snapshot: MazeTournamentSnapshot) => void;
  onReopenTournamentForNextRound?: () => void;
}) {
  const tid = sanitizeMazeTournamentId(slotId);
  const rawCfg = eventMeta.mazeConfig;
  const activeConfig: MazeTournamentConfig = {
    difficulty: rawCfg?.difficulty ?? 'medium',
    algorithm: rawCfg?.algorithm ?? 'dfs-corridor',
    finishPlacement: rawCfg?.finishPlacement ?? 'corner-end',
    seed: rawCfg?.seed || 'MZ-DEMO01',
    sensorRangeCm: Math.max(80, Math.min(150, Math.round(rawCfg?.sensorRangeCm ?? 110))),
    visionMode: resolveMazeVisionMode(rawCfg),
    targetPlayers: resolveMazeTargetPlayers(rawCfg),
  };
  const targetPlayers = resolveMazeTargetPlayers(activeConfig);

  const [snapshot, setSnapshot] = useState<MazeTournamentSnapshot>(() =>
    createInitialMazeSnapshot(tid, eventMeta, activeConfig, controlPolicy),
  );
  const snapshotRef = useRef<MazeTournamentSnapshot>(snapshot);
  const transportRef = useRef<MazeTournamentTransport | null>(null);
  const countdownTimersRef = useRef<number[]>([]);
  const countdownLaunchedRef = useRef(false);
  const [linkStatus, setLinkStatus] = useState<'connecting' | 'online' | 'offline'>('connecting');
  const [editing, setEditing] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [draft, setDraft] = useState<MazeTournamentConfig>(activeConfig);
  const [draftPolicy, setDraftPolicy] = useState<TournamentControlPolicy>(controlPolicy);
  const [confirmReset, setConfirmReset] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [camViewMode, setCamViewMode] = useState<'pov' | 'god'>('pov');
  const [focusedPlayerId, setFocusedPlayerId] = useState<string | null>(null);
  const [hideWalls, setHideWalls] = useState(false);
  const [hideFinish, setHideFinish] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [resultsModalOpen, setResultsModalOpen] = useState(false);
  const [resultsModalTab, setResultsModalTab] = useState<'standings' | 'history'>('standings');
  const [nextRoundDifficulty, setNextRoundDifficulty] = useState<MazeTournamentConfig['difficulty']>(
    activeConfig.difficulty,
  );
  const [cameraFilterTab, setCameraFilterTab] = useState<'active' | 'finished'>('active');
  const [archivedBadge, setArchivedBadge] = useState<boolean>(() =>
    Boolean(snapshot.archived || isTournamentArchived),
  );
  interface SavedMazeArchiveRecord {
    tournamentId: string;
    shortCode: string;
    eventName: string;
    seed: string;
    difficulty: string;
    visionMode: 'blind' | 'total-blackout' | 'open-eyes';
    algorithm: string;
    finishPlacement: string;
    roundNumber: number;
    championName: string;
    archivedAt: number;
    standings: Array<{
      rank: number;
      name: string;
      status: string;
      mappedPct: number;
      wallBumps: number;
      clearTimeMs: number | null;
      distanceToFinishM?: number | null;
      timedOut?: boolean;
    }>;
    roundHistory?: MazeTournamentRoundRecord[];
  }
  const loadMazeArchives = (): SavedMazeArchiveRecord[] => {
    try {
      const raw = window.localStorage.getItem('erovoutika_maze_tournament_archive_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as SavedMazeArchiveRecord[]) : [];
    } catch {
      return [];
    }
  };
  const [mazeArchiveRecords, setMazeArchiveRecords] = useState<SavedMazeArchiveRecord[]>(loadMazeArchives);
  const [mazeHistoryOpen, setMazeHistoryOpen] = useState(false);
  const [viewingArchiveRecord, setViewingArchiveRecord] = useState<SavedMazeArchiveRecord | null>(null);
  const deleteMazeArchiveRecord = (archivedAt: number) => {
    setMazeArchiveRecords((prev) => {
      const next = prev.filter((r) => r.archivedAt !== archivedAt);
      try {
        window.localStorage.setItem('erovoutika_maze_tournament_archive_v1', JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  useEffect(() => {
    setArchivedBadge(Boolean(snapshot.archived && isTournamentArchived));
  }, [snapshot.archived, isTournamentArchived, tid]);

  // Self-heal: if a MazeBot snapshot was already archived locally while its parent Management slot
  // still shows STANDBY (no FINISHED status / championName), sync it immediately so Switcher matches!
  useEffect(() => {
    if (!snapshot.archived || isTournamentArchived) return;
    const sorted = sortMazeTournamentPlayers(snapshot.players);
    const champ = sorted.find((p) => p.runStatus !== 'DQ')?.name ?? sorted[0]?.name ?? '—';
    onFinishArchiveTournament?.(champ, snapshot);
  }, [snapshot, isTournamentArchived, onFinishArchiveTournament]);

  // Automatic pre-save every 1.5s + synchronous beforeunload/pagehide flush so sudden shutdowns
  // or refreshes never lose AI runners, player slots, or round progress.
  useEffect(() => {
    const flushNow = () => {
      try {
        saveMazeTournamentSnapshot(snapshotRef.current);
      } catch {
        /* ignore */
      }
    };
    const iv = window.setInterval(flushNow, 1500);
    window.addEventListener('beforeunload', flushNow);
    window.addEventListener('pagehide', flushNow);
    return () => {
      window.clearInterval(iv);
      window.removeEventListener('beforeunload', flushNow);
      window.removeEventListener('pagehide', flushNow);
      flushNow();
    };
  }, [tid]);
  const prevPhaseRef = useRef<MazeTournamentSnapshot['phase']>(snapshot.phase);
  const [viewPlayerId, setViewPlayerId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    eyebrow: string;
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const removedIdsRef = useRef<Set<string>>(new Set());

  const shortCode = getMazeTournamentShortCode(snapshot);
  const activeMaze = useMemo(
    () =>
      generateMaze({
        seed: activeConfig.seed,
        difficulty: activeConfig.difficulty,
        algorithm: activeConfig.algorithm,
        finishPlacement: activeConfig.finishPlacement,
        visionMode: resolveMazeVisionMode(activeConfig),
      }),
    [
      activeConfig.algorithm,
      activeConfig.difficulty,
      activeConfig.finishPlacement,
      activeConfig.seed,
      activeConfig.visionMode,
    ],
  );

  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditing(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing]);

  const clearCountdownTimers = useCallback(() => {
    for (const id of countdownTimersRef.current) {
      window.clearTimeout(id);
    }
    countdownTimersRef.current = [];
  }, []);

  const commitSnapshot = useCallback(
    (updater: (prev: MazeTournamentSnapshot) => MazeTournamentSnapshot) => {
      const updated = updater(snapshotRef.current);
      const next: MazeTournamentSnapshot = {
        ...updated,
        tournamentId: tid,
        shortCode: getMazeTournamentShortCode({ tournamentId: tid, shortCode: updated.shortCode }),
        players: updated.players.map((p) =>
          p.roomCode ? p : { ...p, roomCode: getMazeSlotRoomCode(tid, p.playerId) },
        ),
        updatedAt: Date.now(),
      };
      snapshotRef.current = next;
      setSnapshot(next);
      saveMazeTournamentSnapshot(next);
      transportRef.current?.send({ kind: 'mz_tourn_snapshot', snapshot: next });
      publishMazeTournamentToRelay(next);
    },
    [tid],
  );

  // Sync draft when external config updates
  useEffect(() => {
    if (!editing) {
      setDraft(activeConfig);
      setDraftPolicy(controlPolicy);
    }
  }, [
    activeConfig.algorithm,
    activeConfig.difficulty,
    activeConfig.finishPlacement,
    activeConfig.seed,
    activeConfig.sensorRangeCm,
    activeConfig.visionMode,
    activeConfig.targetPlayers,
    controlPolicy,
    editing,
  ]);

  // Reset local snapshot when switching tournament slots and connect host transport
  useEffect(() => {
    clearCountdownTimers();
    countdownLaunchedRef.current = false;
    removedIdsRef.current = new Set();
    const initial = createInitialMazeSnapshot(tid, eventMeta, activeConfig, controlPolicy);
    snapshotRef.current = initial;
    setSnapshot(initial);
    saveMazeTournamentSnapshot(initial);

    const transport = connectMazeTournamentTransport(
      tid,
      'host',
      (msg) => {
        if (msg.kind === 'mz_tourn_snapshot') {
          if (msg.snapshot.updatedAt > (snapshotRef.current.updatedAt ?? 0)) {
            const normalized: MazeTournamentSnapshot = {
              ...msg.snapshot,
              shortCode: getMazeTournamentShortCode(msg.snapshot),
              visionMode: resolveMazeVisionMode(msg.snapshot),
            };
            snapshotRef.current = normalized;
            setSnapshot(normalized);
          }
          return;
        }
        if (msg.kind === 'mz_tourn_request_snapshot' || msg.kind === 'mz_tourn_discover') {
          saveMazeTournamentSnapshot(snapshotRef.current);
          transport.send({ kind: 'mz_tourn_snapshot', snapshot: snapshotRef.current });
          return;
        }
        if (msg.kind === 'mz_tourn_join') {
          removedIdsRef.current.delete(msg.playerId);
        } else if (
          (msg.kind === 'mz_tourn_ready' ||
            msg.kind === 'mz_tourn_setup' ||
            msg.kind === 'mz_tourn_progress') &&
          removedIdsRef.current.has(msg.playerId)
        ) {
          return;
        }
        if (msg.kind === 'mz_tourn_join') {
          const now = Date.now();
          commitSnapshot((prev) => {
            const idx = prev.players.findIndex((p) => p.playerId === msg.playerId);
            const cleanName = (msg.name || 'Player').trim().slice(0, 28) || 'Player';
            if (idx >= 0) {
              const updated = [...prev.players];
              updated[idx] = {
                ...updated[idx],
                name: cleanName,
                connected: true,
                lastSeenAt: now,
              };
              return { ...prev, players: updated };
            }
            const nextRow: MazeTournamentPlayerRow = {
              playerId: msg.playerId,
              name: cleanName,
              ready: false,
              connected: true,
              runStatus: 'STANDBY',
              mappedPct: 0,
              wallBumps: 0,
              elapsedMs: 0,
              clearTimeMs: null,
              lastSeenAt: now,
            };
            return { ...prev, players: [...prev.players, nextRow] };
          });
          return;
        }
        if (msg.kind === 'mz_tourn_ready') {
          const now = Date.now();
          commitSnapshot((prev) => {
            const idx = prev.players.findIndex((p) => p.playerId === msg.playerId);
            if (idx >= 0) {
              const existing = prev.players[idx];
              const updated = [...prev.players];
              updated[idx] = {
                ...existing,
                name: msg.name ? msg.name.trim().slice(0, 28) || existing.name : existing.name,
                ready: existing.runStatus === 'DQ' ? false : msg.ready,
                connected: true,
                lastSeenAt: now,
              };
              return { ...prev, players: updated };
            }
            const nextRow: MazeTournamentPlayerRow = {
              playerId: msg.playerId,
              name: (msg.name || 'Player').trim().slice(0, 28) || 'Player',
              ready: msg.ready,
              connected: true,
              runStatus: 'STANDBY',
              mappedPct: 0,
              wallBumps: 0,
              elapsedMs: 0,
              clearTimeMs: null,
              lastSeenAt: now,
            };
            return { ...prev, players: [...prev.players, nextRow] };
          });
          return;
        }
        if (msg.kind === 'mz_tourn_setup') {
          const now = Date.now();
          commitSnapshot((prev) => {
            const idx = prev.players.findIndex((p) => p.playerId === msg.playerId);
            const cleanColor = sanitizeHexColor(msg.bodyColor);
            const cleanKind =
              msg.controllerKind === 'phone' ||
              msg.controllerKind === 'keyboard' ||
              msg.controllerKind === 'ai'
                ? msg.controllerKind
                : msg.controllerKind === null
                  ? null
                  : undefined;
            const cleanName = msg.name ? msg.name.trim().slice(0, 28) : '';
            if (idx >= 0) {
              const existing = prev.players[idx];
              const updated = [...prev.players];
              updated[idx] = {
                ...existing,
                name: cleanName || existing.name,
                bodyColor: cleanColor ?? existing.bodyColor,
                controllerConnected: existing.isAi ? true : Boolean(msg.controllerConnected),
                controllerKind: existing.isAi
                  ? 'ai'
                  : cleanKind !== undefined
                    ? cleanKind
                    : existing.controllerKind,
                connected: true,
                lastSeenAt: now,
              };
              return { ...prev, players: updated };
            }
            const nextRow: MazeTournamentPlayerRow = {
              playerId: msg.playerId,
              name: cleanName || 'Player',
              ready: false,
              connected: true,
              runStatus: 'STANDBY',
              mappedPct: 0,
              wallBumps: 0,
              elapsedMs: 0,
              clearTimeMs: null,
              lastSeenAt: now,
              bodyColor: cleanColor,
              controllerConnected: Boolean(msg.controllerConnected),
              controllerKind: cleanKind ?? null,
            };
            return { ...prev, players: [...prev.players, nextRow] };
          });
          return;
        }
        if (msg.kind === 'mz_tourn_progress') {
          const now = Date.now();
          commitSnapshot((prev) => {
            const mappedPct = Math.max(0, Math.min(100, Math.round(msg.mappedPct || 0)));
            const wallBumps = Math.max(0, Math.round(msg.wallBumps || 0));
            const elapsedMs = Math.max(0, Math.round(msg.elapsedMs || 0));
            const isTimedOut = Boolean(msg.timedOut);
            const isCleared = Boolean(msg.finished && !isTimedOut);
            const idx = prev.players.findIndex((p) => p.playerId === msg.playerId);
            const updated = [...prev.players];
            if (idx >= 0) {
              const cur = updated[idx];
              if (cur.runStatus === 'DQ') {
                updated[idx] = { ...cur, connected: true, lastSeenAt: now };
              } else {
                const nextStatus =
                  isCleared || isTimedOut
                    ? 'FINISHED'
                    : prev.phase === 'LIVE' || cur.runStatus === 'RACING'
                      ? 'RACING'
                      : cur.runStatus;
                const nextClear = isTimedOut
                  ? null
                  : isCleared
                    ? msg.clearTimeMs !== null
                      ? Math.max(0, Math.round(msg.clearTimeMs))
                      : elapsedMs
                    : cur.clearTimeMs;
                const nextDist = isCleared
                  ? 0
                  : typeof msg.distanceToFinishM === 'number' && Number.isFinite(msg.distanceToFinishM)
                    ? Math.max(0, Number(msg.distanceToFinishM.toFixed(3)))
                    : cur.distanceToFinishM ?? null;
                updated[idx] = {
                  ...cur,
                  name: msg.name ? msg.name.trim().slice(0, 28) || cur.name : cur.name,
                  connected: true,
                  mappedPct,
                  wallBumps,
                  elapsedMs,
                  clearTimeMs: nextClear,
                  timedOut: isTimedOut,
                  distanceToFinishM: nextDist,
                  posX:
                    typeof msg.posX === 'number' && Number.isFinite(msg.posX)
                      ? Number(msg.posX.toFixed(3))
                      : cur.posX,
                  posZ:
                    typeof msg.posZ === 'number' && Number.isFinite(msg.posZ)
                      ? Number(msg.posZ.toFixed(3))
                      : cur.posZ,
                  yaw:
                    typeof msg.yaw === 'number' && Number.isFinite(msg.yaw)
                      ? Number(msg.yaw.toFixed(3))
                      : cur.yaw,
                  trail:
                    Array.isArray(msg.trail) && msg.trail.length > 0
                      ? msg.trail.slice(-160)
                      : cur.trail,
                  wallIds:
                    Array.isArray(msg.wallIds) && msg.wallIds.length > 0
                      ? msg.wallIds.slice(-160)
                      : cur.wallIds,
                  runStatus: nextStatus,
                  lastSeenAt: now,
                };
              }
            } else {
              const nextDist = isCleared
                ? 0
                : typeof msg.distanceToFinishM === 'number' && Number.isFinite(msg.distanceToFinishM)
                  ? Math.max(0, Number(msg.distanceToFinishM.toFixed(3)))
                  : null;
              updated.push({
                playerId: msg.playerId,
                name: (msg.name || 'Player').trim().slice(0, 28) || 'Player',
                ready: true,
                connected: true,
                runStatus:
                  isCleared || isTimedOut ? 'FINISHED' : prev.phase === 'LIVE' ? 'RACING' : 'STANDBY',
                mappedPct,
                wallBumps,
                elapsedMs,
                clearTimeMs: isTimedOut
                  ? null
                  : isCleared
                    ? Math.max(0, Math.round(msg.clearTimeMs ?? elapsedMs))
                    : null,
                timedOut: isTimedOut,
                distanceToFinishM: nextDist,
                posX:
                  typeof msg.posX === 'number' && Number.isFinite(msg.posX)
                    ? Number(msg.posX.toFixed(3))
                    : undefined,
                posZ:
                  typeof msg.posZ === 'number' && Number.isFinite(msg.posZ)
                    ? Number(msg.posZ.toFixed(3))
                    : undefined,
                yaw:
                  typeof msg.yaw === 'number' && Number.isFinite(msg.yaw)
                    ? Number(msg.yaw.toFixed(3))
                    : undefined,
                trail:
                  Array.isArray(msg.trail) && msg.trail.length > 0
                    ? msg.trail.slice(-160)
                    : undefined,
                wallIds:
                  Array.isArray(msg.wallIds) && msg.wallIds.length > 0
                    ? msg.wallIds.slice(-160)
                    : undefined,
                lastSeenAt: now,
              });
            }
            const activeRows = updated.filter((p) => p.runStatus !== 'DQ');
            const allFinished =
              prev.phase === 'LIVE' &&
              activeRows.length > 0 &&
              activeRows.every((p) => p.runStatus === 'FINISHED');
            return {
              ...prev,
              phase: allFinished ? 'FINISHED' : prev.phase,
              players: updated,
            };
          });
          return;
        }
        if (msg.kind === 'mz_tourn_leave') {
          const now = Date.now();
          commitSnapshot((prev) => ({
            ...prev,
            players: prev.players.map((p) =>
              p.playerId === msg.playerId
                ? {
                    ...p,
                    connected: false,
                    ready: false,
                    controllerConnected: p.isAi ? true : false,
                    lastSeenAt: now,
                  }
                : p,
            ),
          }));
        }
      },
      setLinkStatus,
    );
    transportRef.current = transport;
    transport.send({ kind: 'mz_tourn_snapshot', snapshot: initial });
    publishMazeTournamentToRelay(initial);

    // Heartbeat live MazeBot tournament listing to Cloudflare/LAN relay every 8s (TTL is 25s)
    const relayHeartbeat = window.setInterval(() => {
      publishMazeTournamentToRelay(snapshotRef.current);
    }, 8000);

    return () => {
      window.clearInterval(relayHeartbeat);
      clearCountdownTimers();
      transport.close();
      transportRef.current = null;
    };
    // Intentionally keyed on tid so live player rows survive config edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tid]);

  // Keep snapshot metadata synchronized when organizer edits maze config or slot count
  useEffect(() => {
    const cur = snapshotRef.current;
    if (
      cur.eventName === eventMeta.eventName &&
      cur.seed === activeConfig.seed &&
      cur.difficulty === activeConfig.difficulty &&
      cur.algorithm === activeConfig.algorithm &&
      cur.finishPlacement === activeConfig.finishPlacement &&
      cur.sensorRangeCm === activeConfig.sensorRangeCm &&
      (cur.visionMode ?? 'blind') === resolveMazeVisionMode(activeConfig) &&
      cur.controlPolicy === controlPolicy &&
      cur.targetPlayers === targetPlayers
    ) {
      return;
    }
    commitSnapshot((prev) => ({
      ...prev,
      eventName: eventMeta.eventName || prev.eventName,
      seed: activeConfig.seed,
      difficulty: activeConfig.difficulty,
      algorithm: activeConfig.algorithm,
      finishPlacement: activeConfig.finishPlacement,
      sensorRangeCm: activeConfig.sensorRangeCm,
      visionMode: resolveMazeVisionMode(activeConfig),
      controlPolicy,
      targetPlayers,
    }));
  }, [
    activeConfig.algorithm,
    activeConfig.difficulty,
    activeConfig.finishPlacement,
    activeConfig.seed,
    activeConfig.sensorRangeCm,
    activeConfig.visionMode,
    commitSnapshot,
    controlPolicy,
    eventMeta.eventName,
    targetPlayers,
  ]);

  const { connectedCount, totalCount, allConnected } = getMazeTournamentSetupCounts(
    snapshot,
    targetPlayers,
  );
  const { readyCount, allReady } = getMazeTournamentReadyCounts(snapshot, targetPlayers);
  const sortedPlayers = sortMazeTournamentPlayers(snapshot.players);
  const openSlotCount = Math.max(0, totalCount - sortedPlayers.length);

  const canStart =
    allConnected && (snapshot.phase === 'LOBBY' || snapshot.phase === 'FINISHED');

  const launchCountdown = useCallback(() => {
    if (countdownLaunchedRef.current) return;
    const cur = snapshotRef.current;
    if (cur.phase === 'COUNTDOWN' || cur.phase === 'LIVE') return;
    countdownLaunchedRef.current = true;
    clearCountdownTimers();
    commitSnapshot((prev) => ({
      ...prev,
      phase: 'COUNTDOWN',
      countdown: 0,
      startedAt: null,
    }));
    // Synced directly to MazeBot snappy Tekken broadcast intro (MAZE_UNLOCK_AT = 1610ms -> READY-GO!)
    const tGo = window.setTimeout(() => {
      const startedAt = Date.now();
      commitSnapshot((prev) => ({
        ...prev,
        phase: 'LIVE',
        countdown: null,
        startedAt,
        players: prev.players.map((p) =>
          p.runStatus !== 'DQ'
            ? {
                ...p,
                ready: true,
                runStatus: 'RACING',
                mappedPct: 0,
                wallBumps: 0,
                elapsedMs: 0,
                clearTimeMs: null,
                timedOut: false,
                distanceToFinishM: null,
              }
            : p,
        ),
      }));
    }, 1610);
    countdownTimersRef.current = [tGo];
  }, [clearCountdownTimers, commitSnapshot]);

  // Auto-launch COUNTDOWN once every active player presses READY inside the arena during READY_GATE
  useEffect(() => {
    if (snapshot.phase !== 'READY_GATE') {
      if (snapshot.phase === 'LOBBY' || snapshot.phase === 'FINISHED') {
        countdownLaunchedRef.current = false;
      }
      return;
    }
    if (allReady && !countdownLaunchedRef.current) {
      launchCountdown();
    }
  }, [allReady, launchCountdown, snapshot.phase]);

  const handleStartTournament = () => {
    if (!canStart) return;
    const activePlayers = snapshotRef.current.players.filter((p) => p.runStatus !== 'DQ');
    const allActiveReady = activePlayers.length > 0 && activePlayers.every((p) => p.ready);
    const hasHuman = activePlayers.some((p) => !p.isAi);
    if (allActiveReady && !hasHuman) {
      countdownLaunchedRef.current = false;
      launchCountdown();
      return;
    }
    countdownLaunchedRef.current = false;
    clearCountdownTimers();
    commitSnapshot((prev) => ({
      ...prev,
      phase: 'READY_GATE',
      paused: false,
      countdown: null,
      startedAt: null,
      players: prev.players.map((p) =>
        p.runStatus === 'DQ'
          ? p
          : {
              ...p,
              ready: Boolean(p.isAi),
              runStatus: 'STANDBY',
              mappedPct: 0,
              wallBumps: 0,
              elapsedMs: 0,
              clearTimeMs: null,
              timedOut: false,
              distanceToFinishM: null,
            },
      ),
    }));
  };

  const handleResetHeat = () => {
    clearCountdownTimers();
    countdownLaunchedRef.current = false;
    commitSnapshot((prev) => ({
      ...prev,
      phase: 'LOBBY',
      archived: false,
      paused: false,
      countdown: null,
      startedAt: null,
      players: prev.players.map((p) => ({
        ...p,
        ready: Boolean(p.isAi),
        controllerConnected: p.isAi ? true : p.controllerConnected,
        controllerKind: p.isAi ? 'ai' : p.controllerKind,
        runStatus: 'STANDBY',
        mappedPct: 0,
        wallBumps: 0,
        elapsedMs: 0,
        clearTimeMs: null,
        timedOut: false,
        distanceToFinishM: null,
      })),
    }));
    setConfirmReset(false);
  };

  const sendNotice = useCallback(
    (n: {
      targetPlayerId?: string | null;
      title: string;
      message: string;
      tone: 'info' | 'warn' | 'danger';
    }) => {
      transportRef.current?.send({
        kind: 'mz_tourn_notice',
        tournamentId: tid,
        targetPlayerId: n.targetPlayerId ?? null,
        title: n.title,
        message: n.message,
        tone: n.tone,
      });
      commitSnapshot((prev) => ({
        ...prev,
        notice: {
          id: `N-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          targetPlayerId: n.targetPlayerId ?? null,
          title: n.title,
          message: n.message,
          tone: n.tone,
          at: Date.now(),
        },
      }));
    },
    [commitSnapshot, tid],
  );

  const handleToggleDq = (playerId: string) => {
    const target = snapshotRef.current.players.find((p) => p.playerId === playerId);
    if (!target) return;
    const wasDq = target.runStatus === 'DQ';
    commitSnapshot((prev) => ({
      ...prev,
      players: prev.players.map((p) => {
        if (p.playerId !== playerId) return p;
        if (p.runStatus === 'DQ') {
          return { ...p, runStatus: 'STANDBY', ready: Boolean(p.isAi) };
        }
        return { ...p, runStatus: 'DQ', ready: false };
      }),
    }));
    if (!target.isAi) {
      sendNotice({
        targetPlayerId: playerId,
        title: wasDq ? 'Reinstated' : 'Disqualified',
        message: wasDq
          ? 'Management reinstated you in the tournament.'
          : 'You were disqualified by Management.',
        tone: wasDq ? 'info' : 'danger',
      });
    }
  };

  const handleRemovePlayer = (playerId: string) => {
    const target = snapshotRef.current.players.find((p) => p.playerId === playerId);
    if (!target) return;
    if (!target.isAi) {
      removedIdsRef.current.add(playerId);
      sendNotice({
        targetPlayerId: playerId,
        title: 'Removed from Tournament',
        message: 'You were removed from the tournament by Management',
        tone: 'danger',
      });
    }
    commitSnapshot((prev) => ({
      ...prev,
      players: prev.players.filter((p) => p.playerId !== playerId),
    }));
    setViewPlayerId((cur) => (cur === playerId ? null : cur));
  };

  const decrementSlots = () => {
    if (targetPlayers <= 2) return;
    onUpdateConfig({ ...activeConfig, targetPlayers: targetPlayers - 1 }, controlPolicy);
  };

  const handleTogglePause = () => {
    const next = !snapshotRef.current.paused;
    if (next && snapshotRef.current.phase !== 'LIVE') return;
    commitSnapshot((prev) => ({ ...prev, paused: next }));
    sendNotice({
      title: next ? 'Tournament Paused' : 'Tournament Resumed',
      message: next
        ? 'Management paused the heat. Hold position until it resumes.'
        : 'Management resumed the heat. Go!',
      tone: next ? 'warn' : 'info',
    });
  };

  const handleRandomMap = () => {
    const phase = snapshotRef.current.phase;
    if (phase !== 'LOBBY' && phase !== 'FINISHED') return;
    if (phase === 'FINISHED') handleResetHeat();
    const algos = MAZE_ALGORITHM_OPTIONS.map((o) => o.id);
    const finishes = MAZE_FINISH_OPTIONS.map((o) => o.id);
    const algoPool = algos.filter((a) => a !== activeConfig.algorithm);
    const finishPool = finishes.filter((f) => f !== activeConfig.finishPlacement);
    const algorithm = (algoPool.length > 0 ? algoPool : algos)[
      Math.floor(Math.random() * (algoPool.length > 0 ? algoPool.length : algos.length))
    ];
    const finishPlacement = (finishPool.length > 0 ? finishPool : finishes)[
      Math.floor(Math.random() * (finishPool.length > 0 ? finishPool.length : finishes.length))
    ];
    let seed = generateMazeSeed();
    while (seed === activeConfig.seed) seed = generateMazeSeed();
    onUpdateConfig({ ...activeConfig, seed, algorithm, finishPlacement, targetPlayers }, controlPolicy);
    sendNotice({
      title: 'Map randomized',
      message: 'Map randomized by Management',
      tone: 'info',
    });
  };

  const executeFinishArchive = () => {
    const snap = snapshotRef.current;
    const sorted = sortMazeTournamentPlayers(snap.players);
    const champ = sorted.find((p) => p.runStatus !== 'DQ')?.name ?? sorted[0]?.name ?? '—';
    const standings = sorted.map((p, i) => ({
      rank: i + 1,
      name: p.name,
      status: p.runStatus,
      mappedPct: p.mappedPct,
      wallBumps: p.wallBumps,
      clearTimeMs: p.clearTimeMs,
    }));
    try {
      const key = 'erovoutika_maze_tournament_archive_v1';
      const prevRaw = window.localStorage.getItem(key);
      const prevList: unknown = prevRaw ? JSON.parse(prevRaw) : [];
      const list = Array.isArray(prevList) ? prevList : [];
      list.unshift({
        tournamentId: tid,
        shortCode: getMazeTournamentShortCode(snap),
        eventName: snap.eventName,
        seed: snap.seed,
        difficulty: activeConfig.difficulty,
        visionMode: resolveMazeVisionMode(activeConfig),
        algorithm: activeConfig.algorithm,
        finishPlacement: activeConfig.finishPlacement,
        roundNumber: snap.roundNumber ?? 1,
        championName: champ,
        archivedAt: Date.now(),
        standings,
        roundHistory: snap.roundHistory ?? [],
      });
      window.localStorage.setItem(key, JSON.stringify(list.slice(0, 20)));
      setMazeArchiveRecords(loadMazeArchives());
    } catch {
      // ignore storage errors
    }
    clearCountdownTimers();
    countdownLaunchedRef.current = false;
    commitSnapshot((prev) => ({
      ...prev,
      phase: 'FINISHED',
      archived: true,
      paused: false,
      countdown: null,
    }));
    sendNotice({
      title: 'Tournament Finished',
      message: 'Management finished and archived this tournament. Thanks for playing!',
      tone: 'info',
    });
    setArchivedBadge(true);
    setResultsModalOpen(false);
    onFinishArchiveTournament?.(champ, snapshotRef.current);
  };

  const handleStartNextRound = () => {
    const snap = snapshotRef.current;
    const sorted = sortMazeTournamentPlayers(snap.players);
    const champ = sorted.find((p) => p.runStatus !== 'DQ')?.name ?? sorted[0]?.name ?? '—';
    const finishedRoundRecord: MazeTournamentRoundRecord = {
      roundNumber: snap.roundNumber ?? 1,
      difficulty: activeConfig.difficulty,
      visionMode: resolveMazeVisionMode(activeConfig),
      algorithm: activeConfig.algorithm,
      finishPlacement: activeConfig.finishPlacement,
      seed: activeConfig.seed,
      finishedAt: Date.now(),
      championName: champ,
      players: sorted.map((p) => ({
        ...p,
        trail: undefined,
        wallIds: undefined,
      })),
    };
    let nextSeed = generateMazeSeed();
    while (nextSeed === activeConfig.seed) nextSeed = generateMazeSeed();
    const nextRoundNum = (snap.roundNumber ?? 1) + 1;
    const nextHistory = [...(snap.roundHistory ?? []), finishedRoundRecord];

    clearCountdownTimers();
    countdownLaunchedRef.current = false;

    onUpdateConfig(
      {
        ...activeConfig,
        difficulty: nextRoundDifficulty,
        seed: nextSeed,
        targetPlayers,
      },
      controlPolicy,
    );

    commitSnapshot((prev) => ({
      ...prev,
      roundNumber: nextRoundNum,
      roundHistory: nextHistory,
      difficulty: nextRoundDifficulty,
      seed: nextSeed,
      phase: 'LOBBY',
      archived: false,
      paused: false,
      countdown: null,
      startedAt: null,
      players: prev.players.map((p) => ({
        ...p,
        runStatus: 'STANDBY',
        mappedPct: 0,
        wallBumps: 0,
        elapsedMs: 0,
        clearTimeMs: null,
        timedOut: false,
        distanceToFinishM: null,
        posX: undefined,
        posZ: undefined,
        yaw: undefined,
        trail: undefined,
        wallIds: undefined,
        ready: Boolean(p.isAi),
      })),
    }));

    setArchivedBadge(false);
    onReopenTournamentForNextRound?.();
    sendNotice({
      title: `Round ${nextRoundNum} Ready`,
      message: `Round ${nextRoundNum} (${getMazeDifficultyLabel(nextRoundDifficulty, activeConfig.visionMode)}) created with a new maze. Same room code ${shortCode}!`,
      tone: 'info',
    });
    setArchivedBadge(false);
    setCameraFilterTab('active');
    setResultsModalOpen(false);
  };

  const requestRemovePlayer = (p: MazeTournamentPlayerRow) => {
    setConfirmAction({
      eyebrow: 'Remove Player',
      title: `Remove ${p.name}?`,
      message: p.isAi
        ? 'This AI runner will be removed from the tournament.'
        : 'They will be told they were removed by Management. They can only come back by joining again with the tournament code.',
      confirmLabel: 'Remove Player',
      onConfirm: () => handleRemovePlayer(p.playerId),
    });
  };

  const requestDeleteSlot = (p: MazeTournamentPlayerRow) => {
    setConfirmAction({
      eyebrow: 'Delete Slot',
      title: `Delete this slot and remove ${p.name}?`,
      message: `The slot count drops from ${targetPlayers} to ${targetPlayers - 1}. ${
        p.isAi ? 'The AI runner is removed.' : 'The player is removed and notified.'
      }`,
      confirmLabel: 'Delete Slot',
      onConfirm: () => {
        handleRemovePlayer(p.playerId);
        decrementSlots();
      },
    });
  };

  const handleAddAi = (preferredDiff: MazeAiDifficulty = 'hard') => {
    const existingAi = snapshotRef.current.players.filter((p) => p.isAi);
    let nextNum = 1;
    const usedNums = new Set(
      existingAi.map((p) => {
        const m = /(\d+)$/.exec(p.name);
        return m ? parseInt(m[1], 10) : 0;
      }),
    );
    while (usedNums.has(nextNum)) nextNum++;
    const aiId = `AI-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const aiColor = MAZE_AI_DEFAULT_COLORS[(nextNum - 1) % MAZE_AI_DEFAULT_COLORS.length];
    const newRow: MazeTournamentPlayerRow = {
      playerId: aiId,
      name: formatMazeAiName(preferredDiff, nextNum),
      ready: true,
      connected: true,
      controllerConnected: true,
      controllerKind: 'ai',
      bodyColor: aiColor,
      runStatus: snapshotRef.current.phase === 'LIVE' ? 'RACING' : 'STANDBY',
      mappedPct: 0,
      wallBumps: 0,
      elapsedMs: 0,
      clearTimeMs: null,
      lastSeenAt: Date.now(),
      isAi: true,
      aiDifficulty: preferredDiff,
    };
    commitSnapshot((prev) => ({
      ...prev,
      players: [...prev.players, newRow],
    }));
  };

  const handleCycleAiDiff = (playerId: string) => {
    commitSnapshot((prev) => ({
      ...prev,
      players: prev.players.map((p) => {
        if (p.playerId !== playerId || !p.isAi) return p;
        const curDiff: MazeAiDifficulty = p.aiDifficulty ?? 'hard';
        const nextDiff =
          MAZE_AI_DIFF_ORDER[(MAZE_AI_DIFF_ORDER.indexOf(curDiff) + 1) % MAZE_AI_DIFF_ORDER.length];
        const m = /(\d+)$/.exec(p.name);
        const num = m ? parseInt(m[1], 10) : 1;
        return {
          ...p,
          aiDifficulty: nextDiff,
          name: formatMazeAiName(nextDiff, num),
        };
      }),
    }));
  };

  // Live automated AI runner simulation when heat phase === 'LIVE'
  useEffect(() => {
    if (snapshot.phase !== 'LIVE') return;
    const aiPlayers = snapshotRef.current.players.filter(
      (p) => p.isAi && p.runStatus !== 'DQ' && p.runStatus !== 'FINISHED',
    );
    if (aiPlayers.length === 0) return;

    const vision = resolveMazeVisionMode(activeConfig);
    const maze = generateMaze({
      seed: activeConfig.seed,
      difficulty: activeConfig.difficulty,
      algorithm: activeConfig.algorithm,
      finishPlacement: activeConfig.finishPlacement,
      visionMode: vision,
    });

    // Build cell-center BFS distance field from finish for smart steering
    const { cols, rows, cellSize } = maze;
    const halfW = maze.width / 2;
    const halfH = maze.height / 2;
    const toCell = (x: number, z: number): [number, number] => [
      Math.max(0, Math.min(cols - 1, Math.floor((x + halfW) / cellSize))),
      Math.max(0, Math.min(rows - 1, Math.floor((z + halfH) / cellSize))),
    ];
    const [fc, fr] = toCell(maze.finish.x, maze.finish.z);
    // Detect blocked edges from maze.walls midpoints
    const wallKeys = new Set<string>();
    const edgeKey = (c1: number, r1: number, c2: number, r2: number) =>
      c1 < c2 || (c1 === c2 && r1 < r2)
        ? `${c1},${r1}|${c2},${r2}`
        : `${c2},${r2}|${c1},${r1}`;
    for (const w of maze.walls) {
      if (w.isOuter) continue;
      const mx = (w.x1 + w.x2) / 2;
      const mz = (w.z1 + w.z2) / 2;
      if (Math.abs(w.x1 - w.x2) < 1e-4) {
        const cLeft = Math.round((mx + halfW) / cellSize) - 1;
        const r = Math.floor((mz + halfH) / cellSize);
        if (cLeft >= 0 && cLeft + 1 < cols && r >= 0 && r < rows) {
          wallKeys.add(edgeKey(cLeft, r, cLeft + 1, r));
        }
      } else {
        const c = Math.floor((mx + halfW) / cellSize);
        const rTop = Math.round((mz + halfH) / cellSize) - 1;
        if (c >= 0 && c < cols && rTop >= 0 && rTop + 1 < rows) {
          wallKeys.add(edgeKey(c, rTop, c, rTop + 1));
        }
      }
    }
    const dirs: Array<[number, number]> = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
    const buildDistField = (tc: number, tr: number): Int32Array => {
      const field = new Int32Array(cols * rows).fill(999999);
      const q: Array<[number, number]> = [[tc, tr]];
      field[tr * cols + tc] = 0;
      for (let head = 0; head < q.length; head++) {
        const [c, r] = q[head];
        const baseD = field[r * cols + c];
        for (const [dc, dr] of dirs) {
          const nc = c + dc;
          const nr = r + dr;
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
          if (wallKeys.has(edgeKey(c, r, nc, nr))) continue;
          const ni = nr * cols + nc;
          if (field[ni] > baseD + 1) {
            field[ni] = baseD + 1;
            q.push([nc, nr]);
          }
        }
      }
      return field;
    };
    const distField = buildDistField(fc, fr);

    type AiRunner = {
      row: MazeTournamentPlayerRow;
      slotRoomCode: string;
      sim: MazeSim;
      bc: BroadcastChannel | null;
      ws: WebSocket | null;
      lastPkt: Record<string, unknown> | null;
      lastWsSendAt: number;
      diff: MazeAiDifficulty;
      speedLevel: number;
      wanderBias: number;
      wanderTimer: number;
      rngSeed: number;
      waypoints: Array<{ c: number; r: number; field: Int32Array }>;
      wpIdx: number;
      tieSalt: number;
      speedMul: number;
      boostOn: boolean;
      boostMin: number;
      boostDelaySec: number;
      runSec: number;
      timedOut: boolean;
    };
    const nextRand = (r: AiRunner) => {
      r.rngSeed = (r.rngSeed * 1664525 + 1013904223) >>> 0;
      return r.rngSeed / 4294967296;
    };

    const [startC, startR] = toCell(maze.start.x, maze.start.z);
    const heatSeed = (snapshotRef.current.startedAt ?? 0) | 0;
    const runners: AiRunner[] = aiPlayers.map((row, idx) => {
      const diff: MazeAiDifficulty = row.aiDifficulty ?? 'hard';
      const speedLevel = diff === 'easy' ? 4 : diff === 'normal' ? 6 : 8;
      const slotRoomCode = row.roomCode || getMazeSlotRoomCode(tid, row.playerId);
      let bc: BroadcastChannel | null = null;
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          bc = new BroadcastChannel(mazeRoomBroadcastChannel(slotRoomCode));
        }
      } catch {
        bc = null;
      }
      const seedMix = (Math.imul(mazeHash32(row.playerId) ^ heatSeed, 2654435761) + (idx + 1) * 7919) >>> 0;
      const sim = new MazeSim(maze, speedLevel);
      // Restore saved progress on page reload so live AIs never reset back to 00:00.0
      if (
        row.elapsedMs > 0 &&
        typeof row.posX === 'number' &&
        Number.isFinite(row.posX) &&
        typeof row.posZ === 'number' &&
        Number.isFinite(row.posZ)
      ) {
        sim.state.x = row.posX;
        sim.state.z = row.posZ;
        if (typeof row.yaw === 'number' && Number.isFinite(row.yaw)) {
          sim.state.yaw = row.yaw;
        }
        sim.elapsedMs = row.elapsedMs;
        sim.wallBumps = row.wallBumps ?? 0;
        if (Array.isArray(row.trail) && row.trail.length > 0) {
          sim.trail = row.trail
            .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2)
            .map(([tx, tz]) => ({ x: tx, z: tz }));
        } else {
          sim.trail = [{ x: row.posX, z: row.posZ }];
        }
        if (Array.isArray(row.wallIds)) {
          for (const wid of row.wallIds) sim.discovered.add(wid);
        }
      }
      const runner: AiRunner = {
        row,
        slotRoomCode,
        sim,
        bc,
        ws: null,
        lastPkt: null,
        lastWsSendAt: 0,
        diff,
        speedLevel,
        wanderBias: 0,
        wanderTimer: 0,
        rngSeed: seedMix === 0 ? 1 : seedMix,
        waypoints: [],
        wpIdx: 0,
        tieSalt: 0,
        speedMul: 1,
        boostOn: false,
        boostMin: 40,
        boostDelaySec: 0,
        runSec: 0,
        timedOut: Boolean(row.timedOut),
      };
      try {
        if (typeof WebSocket !== 'undefined') {
          const sock = new WebSocket(`${getActiveRelayWsBase()}/ws/room/MZ_${slotRoomCode}?role=host`);
          sock.onmessage = (ev) => {
            if (typeof ev.data !== 'string') return;
            try {
              const msg = JSON.parse(ev.data) as {
                _event?: string;
                _from?: string;
                clientId?: string;
                pkt?: { kind?: string };
              };
              const target =
                msg._event === 'client_open'
                  ? msg.clientId
                  : msg.pkt?.kind === 'maze_spectate'
                    ? msg._from
                    : null;
              if (target && runner.lastPkt && sock.readyState === WebSocket.OPEN) {
                sock.send(JSON.stringify({ _to: target, pkt: runner.lastPkt }));
              }
            } catch {
              /* ignore */
            }
          };
          runner.ws = sock;
        }
      } catch {
        runner.ws = null;
      }
      // Unique personality: warm up the generator, then roll every trait once per heat.
      nextRand(runner);
      nextRand(runner);
      nextRand(runner);
      runner.tieSalt = Math.floor(nextRand(runner) * 1e9);
      runner.speedMul = 0.92 + nextRand(runner) * 0.16;
      runner.boostOn = diff === 'hard' || (diff === 'normal' && nextRand(runner) < 0.5);
      runner.boostMin = 28 + nextRand(runner) * 40;
      runner.boostDelaySec = nextRand(runner) * 5;
      const candidates: Array<[number, number]> = [];
      for (let rr = 0; rr < rows; rr++) {
        for (let cc = 0; cc < cols; cc++) {
          if (distField[rr * cols + cc] >= 999999) continue;
          if (Math.abs(cc - startC) + Math.abs(rr - startR) <= 1) continue;
          if (Math.abs(cc - fc) + Math.abs(rr - fr) <= 2) continue;
          candidates.push([cc, rr]);
        }
      }
      const wpCount = 1 + Math.floor(nextRand(runner) * 3);
      for (let k = 0; k < wpCount && candidates.length > 0; k++) {
        const pickIdx = Math.floor(nextRand(runner) * candidates.length);
        const [wc, wr] = candidates.splice(pickIdx, 1)[0];
        runner.waypoints.push({ c: wc, r: wr, field: buildDistField(wc, wr) });
      }
      return runner;
    });

    const timeLimitMs = getMazeDifficultyTimeLimitMs(maze.difficulty);
    let lastStepAt = performance.now();
    let lastUiAt = 0;
    const FIXED_DT = 0.05;
    let disposed = false;

    const runTick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawElapsedSec = Math.max(0, (now - lastStepAt) / 1000);
      lastStepAt = now;
      const curSnap = snapshotRef.current;
      if (curSnap.phase !== 'LIVE') return;
      if (curSnap.paused) return;

      // Wall-clock catch-up loop so AI runners advance at true 1x real-time speed
      // even when the Management tab is in the background.
      let remaining = Math.min(15.0, rawElapsedSec);
      if (remaining < 0.01) remaining = 0.01;

      const updates = new Map<string, Partial<MazeTournamentPlayerRow>>();
      let anyActive = false;
      let anyJustEnded = false;

      while (remaining >= 0.008) {
        const dt = Math.min(FIXED_DT, remaining);
        remaining -= dt;
        anyActive = false;

        for (const r of runners) {
          const liveRow = curSnap.players.find((p) => p.playerId === r.row.playerId);
          if (!liveRow || liveRow.runStatus === 'DQ' || r.sim.finished || r.timedOut) continue;
          anyActive = true;

          const [cc, cr] = toCell(r.sim.state.x, r.sim.state.z);
          r.runSec += dt;
          while (
            r.wpIdx < r.waypoints.length &&
            r.waypoints[r.wpIdx].c === cc &&
            r.waypoints[r.wpIdx].r === cr
          ) {
            r.wpIdx++;
          }
          const activeWp = r.wpIdx < r.waypoints.length ? r.waypoints[r.wpIdx] : null;
          const field = activeWp ? activeWp.field : distField;
          let bestTarget: [number, number] = activeWp ? [activeWp.c, activeWp.r] : [fc, fr];
          const curD = field[cr * cols + cc];
          const openNeighbors: Array<[number, number, number]> = [];
          for (const [dc, dr] of dirs) {
            const nc = cc + dc;
            const nr = cr + dr;
            if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
            if (wallKeys.has(edgeKey(cc, cr, nc, nr))) continue;
            openNeighbors.push([nc, nr, field[nr * cols + nc]]);
          }
          r.wanderTimer -= dt;
          const mistakeChance = r.diff === 'easy' ? 0.34 : r.diff === 'normal' ? 0.14 : 0.0;
          if (r.wanderTimer <= 0 && openNeighbors.length > 0) {
            r.wanderTimer = 0.7 + nextRand(r) * 1.1;
            if (nextRand(r) < mistakeChance) {
              const pick = openNeighbors[Math.floor(nextRand(r) * openNeighbors.length)];
              r.wanderBias = pick[0] * 100 + pick[1];
            } else {
              r.wanderBias = -1;
            }
          }
          if (r.wanderBias >= 0) {
            const wc = Math.floor(r.wanderBias / 100);
            const wr = r.wanderBias % 100;
            const found = openNeighbors.find(([nc, nr]) => nc === wc && nr === wr);
            if (found) bestTarget = [found[0], found[1]];
            else r.wanderBias = -1;
          }
          if (r.wanderBias < 0) {
            let bestKey = Number.POSITIVE_INFINITY;
            for (const [nc, nr, nd] of openNeighbors) {
              if (nd >= curD) continue;
              const tie = (Math.imul((nc * 73856093) ^ (nr * 19349663) ^ r.tieSalt, 2654435761) >>> 0) % 9973;
              const key = nd * 10000 + tie;
              if (key < bestKey) {
                bestKey = key;
                bestTarget = [nc, nr];
              }
            }
          }
          const tx = -halfW + (bestTarget[0] + 0.5) * cellSize;
          const tz = -halfH + (bestTarget[1] + 0.5) * cellSize;
          const desiredYaw = Math.atan2(tx - r.sim.state.x, tz - r.sim.state.z);
          let diffAng = desiredYaw - r.sim.state.yaw;
          while (diffAng > Math.PI) diffAng -= Math.PI * 2;
          while (diffAng < -Math.PI) diffAng += Math.PI * 2;
          const turn = Math.max(-1, Math.min(1, diffAng * 2.4));
          const align = Math.cos(diffAng);
          const baseThrottle = align > 0.25 ? Math.min(1, 0.45 + align * 0.55) : 0.1;
          const throttle = baseThrottle * (r.speedMul / 1.08);
          const boost =
            r.boostOn &&
            align > 0.9 &&
            r.runSec >= r.boostDelaySec &&
            r.sim.state.boostEnergy > r.boostMin;

          const res = r.sim.step(
            { throttle, turn, speedLevel: r.speedLevel, controlMode: 'car', boost },
            dt,
            now,
            activeConfig.sensorRangeCm,
            vision === 'blind' || vision === 'total-blackout',
          );

          const hitTimeLimit = !res.stats.finished && res.stats.elapsedMs >= timeLimitMs;
          if (hitTimeLimit) {
            r.timedOut = true;
          }
          if (res.stats.finished || hitTimeLimit) {
            anyJustEnded = true;
          }

          if (remaining < 0.008 || res.stats.finished || hitTimeLimit) {
            const pct = res.stats.totalWalls > 0
              ? Math.round((res.stats.wallsDiscovered / res.stats.totalWalls) * 100)
              : 0;
            const minCm = res.sensors.reduce<number | null>(
              (acc, s) => (s.distanceCm === null ? acc : acc === null ? s.distanceCm : Math.min(acc, s.distanceCm)),
              null,
            );
            const effectiveElapsedMs = hitTimeLimit ? timeLimitMs : Math.round(res.stats.elapsedMs);
            const pkt = {
              kind: 'maze_state',
              name: liveRow.name,
              seed: maze.seed,
              difficulty: maze.difficulty,
              algorithm: maze.algorithm,
              finishPlacement: maze.finishPlacement,
              visionMode: vision,
              x: res.state.x,
              z: res.state.z,
              yaw: res.state.yaw,
              elapsedMs: effectiveElapsedMs,
              wallBumps: res.stats.wallBumps,
              wallsDiscovered: res.stats.wallsDiscovered,
              totalWalls: res.stats.totalWalls,
              mappedPct: pct,
              finished: res.stats.finished || hitTimeLimit,
              timedOut: hitTimeLimit,
              finishDiscovered: res.finishDiscovered,
              minCm,
              wallIds: res.discoveredWallIds.slice(-160),
              trail: res.trail.slice(-160),
            };
            r.lastPkt = pkt;
            r.bc?.postMessage(pkt);
            if (
              r.ws &&
              r.ws.readyState === WebSocket.OPEN &&
              (now - r.lastWsSendAt >= 110 || res.stats.finished || hitTimeLimit)
            ) {
              r.lastWsSendAt = now;
              try {
                r.ws.send(JSON.stringify({ _broadcast: 'all', pkt }));
              } catch {
                /* ignore */
              }
            }

            const remDistM = res.stats.finished
              ? 0
              : computeShortestPathToFinish(maze, res.state.x, res.state.z).distanceM;
            updates.set(r.row.playerId, {
              mappedPct: pct,
              wallBumps: res.stats.wallBumps,
              elapsedMs: effectiveElapsedMs,
              clearTimeMs: res.stats.finished ? Math.round(res.stats.elapsedMs) : null,
              timedOut: hitTimeLimit,
              distanceToFinishM: Number(remDistM.toFixed(3)),
              posX: Number(res.state.x.toFixed(3)),
              posZ: Number(res.state.z.toFixed(3)),
              yaw: Number(res.state.yaw.toFixed(3)),
              trail: res.trail.slice(-160).map((pt): [number, number] => [
                Number(pt.x.toFixed(2)),
                Number(pt.z.toFixed(2)),
              ]),
              wallIds: res.discoveredWallIds.slice(-160),
              runStatus: res.stats.finished || hitTimeLimit ? 'FINISHED' : 'RACING',
              lastSeenAt: Date.now(),
            });
          }
        }
        if (!anyActive) break;
      }

      if (updates.size > 0 && (now - lastUiAt >= 260 || !anyActive || anyJustEnded)) {
        lastUiAt = now;
        commitSnapshot((prev) => {
          const nextPlayers = prev.players.map((p) => {
            const u = updates.get(p.playerId);
            return u && p.runStatus !== 'DQ' ? { ...p, ...u } : p;
          });
          const activeRows = nextPlayers.filter((p) => p.runStatus !== 'DQ');
          const allDone =
            prev.phase === 'LIVE' &&
            activeRows.length > 0 &&
            activeRows.every((p) => p.runStatus === 'FINISHED');
          return {
            ...prev,
            phase: allDone ? 'FINISHED' : prev.phase,
            players: nextPlayers,
          };
        });
      }
      if (!anyActive) {
        stopTicker();
      }
    };

    // Dedicated Web Worker timer prevents Chrome/Brave from freezing AI when Management is in a background tab
    let worker: Worker | null = null;
    let workerBlobUrl: string | null = null;
    let fallbackTimer: number | null = null;
    const stopTicker = () => {
      disposed = true;
      if (worker) {
        worker.terminate();
        worker = null;
      }
      if (workerBlobUrl) {
        URL.revokeObjectURL(workerBlobUrl);
        workerBlobUrl = null;
      }
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    };
    try {
      const blob = new Blob(['setInterval(() => postMessage(0), 50);'], {
        type: 'application/javascript',
      });
      workerBlobUrl = URL.createObjectURL(blob);
      worker = new Worker(workerBlobUrl);
      worker.onmessage = () => runTick();
    } catch {
      fallbackTimer = window.setInterval(runTick, 60);
    }

    const onVis = () => {
      if (!disposed) runTick();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVis);
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVis);
      }
      stopTicker();
      for (const r of runners) {
        try {
          r.bc?.close();
        } catch {
          /* ignore */
        }
        try {
          r.ws?.close();
        } catch {
          /* ignore */
        }
      }
    };
    // Run only when phase transitions to LIVE for this tournament seed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.phase, tid, activeConfig.seed, activeConfig.difficulty, activeConfig.algorithm, activeConfig.finishPlacement, activeConfig.visionMode]);

  const handleSaveEdit = () => {
    const cleanedSeed = draft.seed.trim().toUpperCase().slice(0, 24) || generateMazeSeed();
    const cleanedRange = Math.max(80, Math.min(150, Math.round(draft.sensorRangeCm || 110)));
    const cleanedPlayers = resolveMazeTargetPlayers(draft);
    onUpdateConfig(
      {
        ...draft,
        seed: cleanedSeed,
        sensorRangeCm: cleanedRange,
        visionMode: resolveMazeVisionMode(draft),
        targetPlayers: cleanedPlayers,
      },
      draftPolicy,
    );
    setEditing(false);
  };

  const phaseBadgeClass =
    snapshot.phase === 'LIVE'
      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
      : snapshot.phase === 'COUNTDOWN'
        ? 'border-amber-400/55 bg-amber-500/20 text-amber-200'
        : snapshot.phase === 'READY_GATE'
          ? 'border-cyan-400/55 bg-cyan-500/20 text-cyan-200'
          : snapshot.phase === 'FINISHED'
            ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
            : 'border-slate-600 bg-slate-800/80 text-slate-200';

  const racingCount = sortedPlayers.filter((p) => p.runStatus === 'RACING').length;
  const cameraPlayers = useMemo(() => {
    const racing = sortedPlayers.filter((p) => p.runStatus === 'RACING');
    const rest = sortedPlayers.filter((p) => p.runStatus !== 'RACING');
    return [...racing, ...rest];
  }, [sortedPlayers]);

  const activeCameraPlayers = useMemo(
    () => cameraPlayers.filter((p) => p.runStatus !== 'FINISHED'),
    [cameraPlayers],
  );
  const finishedCameraPlayers = useMemo(
    () => cameraPlayers.filter((p) => p.runStatus === 'FINISHED'),
    [cameraPlayers],
  );
  const displayedCameraPlayers =
    cameraFilterTab === 'finished' ? finishedCameraPlayers : activeCameraPlayers;

  const effectiveFocusedId =
    focusedPlayerId && displayedCameraPlayers.some((p) => p.playerId === focusedPlayerId)
      ? focusedPlayerId
      : displayedCameraPlayers[0]?.playerId ?? cameraPlayers[0]?.playerId ?? null;
  const focusedIdx = effectiveFocusedId
    ? displayedCameraPlayers.findIndex((p) => p.playerId === effectiveFocusedId)
    : -1;
  const focusedPlayer = focusedIdx >= 0 ? displayedCameraPlayers[focusedIdx] : null;

  const cycleFocusedPlayer = (dir: -1 | 1) => {
    if (displayedCameraPlayers.length === 0) return;
    const baseIdx = focusedIdx >= 0 ? focusedIdx : 0;
    const nextIdx = (baseIdx + dir + displayedCameraPlayers.length) % displayedCameraPlayers.length;
    setFocusedPlayerId(displayedCameraPlayers[nextIdx].playerId);
  };

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = snapshot.phase;
    if (prev === 'LIVE' && snapshot.phase === 'FINISHED') {
      setNextRoundDifficulty(activeConfig.difficulty);
      setResultsModalTab('standings');
      setResultsModalOpen(true);
    }
    if (prev !== 'LIVE' && snapshot.phase === 'LIVE') {
      setCameraFilterTab('active');
    }
  }, [snapshot.phase, activeConfig.difficulty]);

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(shortCode).catch(() => undefined);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1500);
  };

  const canPause = snapshot.phase === 'LIVE' || Boolean(snapshot.paused);
  const canRandomize = snapshot.phase === 'LOBBY' || snapshot.phase === 'FINISHED';
  const canDeleteSlot = targetPlayers > 2;
  const activePlayers = snapshot.players.filter((p) => p.runStatus !== 'DQ');
  const allPlayersFinished =
    activePlayers.length > 0 && activePlayers.every((p) => p.runStatus === 'FINISHED');
  const winnerRow = sortedPlayers.find((p) => p.runStatus !== 'DQ') ?? sortedPlayers[0] ?? null;
  const winnerName = winnerRow?.name ?? '—';
  const clearedPlayers = sortedPlayers.filter(
    (p) => p.runStatus === 'FINISHED' && p.clearTimeMs !== null && !p.timedOut,
  );
  const fastestClearMs =
    clearedPlayers.length > 0 ? Math.min(...clearedPlayers.map((p) => p.clearTimeMs as number)) : null;
  const roundNumber = snapshot.roundNumber ?? 1;
  const roundHistory = snapshot.roundHistory ?? [];
  const buildCurrentMazeExportData = (): MazeTournamentExportData => ({
    eventName: eventMeta.eventName || snapshot.eventName || 'MazeBot Tournament',
    shortCode,
    eventDateLabel: formatEventDate(eventMeta.eventDate),
    scheduleLabel: formatScheduleWindow(eventMeta.startTime, eventMeta.endTime),
    generatedAtLabel: new Date().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }),
    roundNumber,
    difficultyLabel: getMazeDifficultyLabel(activeConfig.difficulty, activeConfig.visionMode),
    visionLabel: getMazeVisionLabel(activeConfig.visionMode),
    algorithmLabel: getMazeAlgorithmLabel(activeConfig.algorithm),
    seed: activeConfig.seed,
    championName: winnerName,
    totalPlayers: sortedPlayers.length,
    clearedCount: clearedPlayers.length,
    activeCount: activePlayers.length,
    fastestClearLabel: fastestClearMs !== null ? fmtMazeTime(fastestClearMs) : '—',
    players: sortedPlayers,
    roundHistory,
  });
  const viewIdx = viewPlayerId ? cameraPlayers.findIndex((p) => p.playerId === viewPlayerId) : -1;
  const viewPlayer = viewIdx >= 0 ? cameraPlayers[viewIdx] : null;
  const viewOpen = viewPlayer !== null;

  const cycleViewPlayer = (dir: -1 | 1) => {
    if (cameraPlayers.length === 0) return;
    const base = viewIdx >= 0 ? viewIdx : 0;
    setViewPlayerId(cameraPlayers[(base + dir + cameraPlayers.length) % cameraPlayers.length].playerId);
  };

  const handleGodView = () => {
    setCamViewMode('god');
    setHideWalls(false);
    setHideFinish(false);
  };

  useEffect(() => {
    if (!viewOpen && !leaderboardOpen && !confirmAction && !resultsModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmAction) setConfirmAction(null);
        else if (resultsModalOpen) setResultsModalOpen(false);
        else if (viewOpen) setViewPlayerId(null);
        else setLeaderboardOpen(false);
        return;
      }
      if (viewOpen && !confirmAction && !resultsModalOpen && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
        cycleViewPlayer(e.key === 'ArrowLeft' ? -1 : 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewOpen, leaderboardOpen, confirmAction, resultsModalOpen, viewPlayerId, cameraPlayers]);

  const isPlayerTimedOut = (p: MazeTournamentPlayerRow): boolean =>
    p.runStatus === 'FINISHED' && Boolean(p.timedOut || p.clearTimeMs === null);

  const playerStatusLabel = (p: MazeTournamentPlayerRow): string =>
    isPlayerTimedOut(p)
      ? "TIME'S UP"
      : p.runStatus === 'STANDBY'
        ? snapshot.phase === 'READY_GATE'
          ? p.ready
            ? 'READY'
            : 'WAIT'
          : p.isAi
            ? 'AI READY'
            : p.controllerConnected
              ? 'CTRL OK'
              : 'NO CTRL'
        : p.runStatus;

  const playerStatusClass = (p: MazeTournamentPlayerRow): string =>
    isPlayerTimedOut(p)
      ? 'border-amber-400/55 bg-amber-500/15 text-amber-300'
      : p.runStatus === 'FINISHED'
        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
        : p.runStatus === 'RACING'
          ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
          : p.runStatus === 'DQ'
            ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
            : snapshot.phase === 'READY_GATE'
              ? p.ready
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                : 'border-amber-400/45 bg-amber-500/15 text-amber-200'
              : p.isAi || p.controllerConnected
                ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-700 bg-slate-800/80 text-slate-400';

  const playerMenuItems = (p: MazeTournamentPlayerRow): SlotMenuItem[] => {
    const isDq = p.runStatus === 'DQ';
    const items: SlotMenuItem[] = [
      {
        key: 'view',
        label: 'View Live',
        icon: <Eye className="h-3.5 w-3.5 shrink-0 text-cyan-300" />,
        onSelect: () => setViewPlayerId(p.playerId),
      },
      {
        key: 'dq',
        label: isDq ? 'Reinstate Player' : 'Disqualify (DQ)',
        icon: <Flag className="h-3.5 w-3.5 shrink-0 text-amber-300" />,
        onSelect: () => handleToggleDq(p.playerId),
      },
    ];
    if (p.isAi) {
      items.push({
        key: 'cycle-ai',
        label: `Cycle AI Difficulty (${p.aiDifficulty ?? 'hard'})`,
        icon: <Bot className="h-3.5 w-3.5 shrink-0 text-amber-300" />,
        disabled: snapshot.phase === 'LIVE',
        title: snapshot.phase === 'LIVE' ? 'Locked while the heat is live' : undefined,
        onSelect: () => handleCycleAiDiff(p.playerId),
      });
    }
    items.push(
      {
        key: 'remove',
        label: 'Remove Player',
        icon: <Trash2 className="h-3.5 w-3.5 shrink-0" />,
        tone: 'danger',
        onSelect: () => requestRemovePlayer(p),
      },
      {
        key: 'delete-slot',
        label: 'Delete Slot',
        icon: <X className="h-3.5 w-3.5 shrink-0" />,
        tone: 'danger',
        disabled: !canDeleteSlot,
        title: canDeleteSlot ? undefined : 'A tournament needs at least 2 slots',
        onSelect: () => requestDeleteSlot(p),
      },
    );
    return items;
  };

  const openSlotMenuItems = (): SlotMenuItem[] => {
    const lobbyOnly = snapshot.phase !== 'LOBBY';
    const addItem = (diff: MazeAiDifficulty, lbl: string): SlotMenuItem => ({
      key: `add-ai-${diff}`,
      label: `+ Add AI (${lbl})`,
      icon: <Bot className="h-3.5 w-3.5 shrink-0 text-cyan-300" />,
      disabled: lobbyOnly,
      title: lobbyOnly ? 'AI runners can be added in the lobby' : undefined,
      onSelect: () => handleAddAi(diff),
    });
    return [
      addItem('easy', 'Easy'),
      addItem('normal', 'Normal'),
      addItem('hard', 'Hard'),
      {
        key: 'delete-slot',
        label: 'Delete Slot',
        icon: <X className="h-3.5 w-3.5 shrink-0" />,
        tone: 'danger',
        disabled: !canDeleteSlot,
        title: canDeleteSlot ? undefined : 'A tournament needs at least 2 slots',
        onSelect: decrementSlots,
      },
    ];
  };

  const renderCamToggles = () => {
    const chip = (active: boolean) =>
      `inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-extrabold transition-colors ${
        active
          ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
          : 'border-white/10 bg-[#060D19] text-slate-400 hover:border-cyan-400/40 hover:text-white'
      }`;
    return (
      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
        <div className="inline-flex rounded-lg border border-white/10 bg-[#060D19] p-0.5">
          <button
            type="button"
            aria-pressed={camViewMode === 'pov'}
            onClick={() => setCamViewMode('pov')}
            className={`cursor-pointer rounded-md px-2.5 py-1 font-extrabold transition-colors ${
              camViewMode === 'pov' ? 'bg-[#F05A1A] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            POV
          </button>
          <button
            type="button"
            aria-pressed={camViewMode === 'god'}
            onClick={handleGodView}
            className={`cursor-pointer rounded-md px-2.5 py-1 font-extrabold transition-colors ${
              camViewMode === 'god' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            God View
          </button>
        </div>
        <button
          type="button"
          aria-pressed={hideWalls}
          onClick={() => setHideWalls((v) => !v)}
          className={chip(hideWalls)}
        >
          {hideWalls ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          Hide Walls
        </button>
        <button
          type="button"
          aria-pressed={hideFinish}
          onClick={() => setHideFinish((v) => !v)}
          className={chip(hideFinish)}
        >
          {hideFinish ? <EyeOff className="h-3 w-3" /> : <Flag className="h-3 w-3" />}
          Hide Finish
        </button>
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
      {/* CLEAN TOP COMMAND HEADER (matches SoccerBot Management Hub) */}
      <div className="relative z-30 overflow-visible rounded-2xl border border-cyan-400/30 bg-[#060D19] px-4 py-3">
        <div className="flex flex-col gap-2.5 overflow-visible lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/45 bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
                <Compass className="h-3 w-3" />
                MazeBot Hub
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider ${phaseBadgeClass}`}
              >
                {snapshot.phase}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#040914] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-300">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    linkStatus === 'online'
                      ? 'bg-emerald-400'
                      : linkStatus === 'connecting'
                        ? 'bg-amber-400'
                        : 'bg-slate-500'
                  }`}
                />
                {linkStatus}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                title="Click to copy 4-character tournament code"
                className="group relative inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-amber-400/55 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] font-black tracking-[0.18em] text-amber-200 transition-colors hover:bg-amber-500/25"
              >
                <ActionTooltip label={copiedCode ? 'Copied code!' : 'Click to copy 4-char join code'} />
                {copiedCode ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                {shortCode}
              </button>
              <span className="truncate font-display text-base font-extrabold text-white">
                {eventMeta.eventName}
              </span>
              {roundNumber > 1 && (
                <span className="inline-flex items-center rounded-md border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-cyan-200">
                  Round {roundNumber}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
              {snapshot.phase === 'LOBBY' ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-extrabold tabular-nums ${
                    allConnected
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-amber-400/55 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  <Users className="h-3 w-3" />
                  {connectedCount}/{totalCount} slots connected
                </span>
              ) : snapshot.phase === 'READY_GATE' ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-extrabold tabular-nums ${
                    allReady
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-cyan-400/55 bg-cyan-500/15 text-cyan-200'
                  }`}
                >
                  <Users className="h-3 w-3" />
                  {readyCount}/{totalCount} players ready in-game
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-extrabold tabular-nums ${
                    allReady
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-amber-400/55 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  <Users className="h-3 w-3" />
                  {readyCount}/{totalCount} Ready
                </span>
              )}
              <span className="rounded-lg border border-white/10 bg-[#040914] px-2 py-1 text-slate-300">
                <strong className="text-cyan-300">{getMazeDifficultyLabel(activeConfig.difficulty, activeConfig.visionMode)}</strong>
              </span>
              <span
                className={`rounded-lg border px-2 py-1 ${
                  resolveMazeVisionMode(activeConfig) === 'total-blackout'
                    ? 'border-rose-400/45 bg-rose-500/15 text-rose-200'
                    : 'border-white/10 bg-[#040914] text-slate-300'
                }`}
              >
                <strong
                  className={
                    resolveMazeVisionMode(activeConfig) === 'open-eyes'
                      ? 'text-cyan-300'
                      : resolveMazeVisionMode(activeConfig) === 'total-blackout'
                        ? 'text-rose-300'
                        : 'text-[#fb923c]'
                  }
                >
                  {getMazeVisionLabel(activeConfig.visionMode)}
                </strong>
              </span>
              <span className="rounded-lg border border-white/10 bg-[#040914] px-2 py-1 text-slate-400">
                {getMazeAlgorithmLabel(activeConfig.algorithm)}
              </span>
              {snapshot.phase === 'COUNTDOWN' && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/60 bg-amber-500/20 px-2.5 py-1 font-extrabold text-amber-200">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
                  Starting…
                </span>
              )}
              {snapshot.paused && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/60 bg-amber-500/20 px-2.5 py-1 font-extrabold text-amber-200">
                  <Pause className="h-3 w-3 fill-current" />
                  Paused
                </span>
              )}
              {snapshot.phase === 'LIVE' && (
                <span className="font-bold text-emerald-300">
                  · Heat live
                </span>
              )}
            </div>
          </div>

          {/* TOP BAR ACTIONS (SoccerBot-parity flow + MazeBot extras) */}
          <div className="flex shrink-0 flex-wrap items-center gap-2 overflow-visible font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setLeaderboardOpen(true)}
              className="group relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-3 font-bold text-cyan-200 transition-colors hover:bg-cyan-500/25"
            >
              <ActionTooltip label="Full standings table" />
              <Trophy className="h-3.5 w-3.5" />
              Leaderboard
            </button>

            <button
              type="button"
              onClick={() => {
                setMazeArchiveRecords(loadMazeArchives());
                setMazeHistoryOpen(true);
              }}
              className="group relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/12 px-3 font-bold text-amber-200 transition-colors hover:bg-amber-500/22"
            >
              <ActionTooltip label="View all finished & saved MazeBot tournaments" />
              <History className="h-3.5 w-3.5" />
              History ({mazeArchiveRecords.length})
            </button>

            <button
              type="button"
              disabled={!canPause}
              onClick={handleTogglePause}
              className={`group relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3 font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                snapshot.paused
                  ? 'border-amber-300 bg-amber-400 text-slate-950 hover:bg-amber-300'
                  : 'border-white/15 bg-[#040914] text-slate-200 hover:border-amber-400/50 hover:text-white'
              }`}
            >
              <ActionTooltip
                label={
                  snapshot.paused
                    ? 'Resume the heat for every player'
                    : canPause
                      ? 'Freeze every runner and timer'
                      : 'Available while a heat is live'
                }
              />
              {snapshot.paused ? <Play className="h-3.5 w-3.5 fill-current" /> : <Pause className="h-3.5 w-3.5 fill-current" />}
              {snapshot.paused ? 'Resume All' : 'Pause All'}
            </button>

            <button
              type="button"
              disabled={!canRandomize}
              onClick={handleRandomMap}
              className="group relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F05A1A]/50 bg-[#F05A1A]/10 px-3 font-bold text-orange-200 transition-colors hover:bg-[#F05A1A]/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ActionTooltip label={canRandomize ? 'New seed, algorithm and finish spot' : 'Available between heats'} />
              <Shuffle className="h-3.5 w-3.5" />
              Random Map
            </button>

            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="group relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3 font-bold text-emerald-200 transition-colors hover:bg-emerald-500/25"
            >
              <ActionTooltip label="Open QR code & 4-char code for players to join" />
              <QrCode className="h-3.5 w-3.5" />
              Join QR
            </button>

            {openSlotCount > 0 && snapshot.phase === 'LOBBY' && (
              <button
                type="button"
                onClick={() => handleAddAi('hard')}
                className="group relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-3 font-bold text-cyan-200 transition-colors hover:bg-cyan-500/25"
              >
                <ActionTooltip label="Add an automated Erovoutika AI runner to an open slot" />
                <Bot className="h-3.5 w-3.5" />
                + Add AI
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setDraft(activeConfig);
                setDraftPolicy(controlPolicy);
                setConfirmReset(false);
                setEditing(true);
              }}
              className="group relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/55 bg-amber-500/15 px-3 font-extrabold text-amber-200 transition-colors hover:bg-amber-500/25 hover:text-white"
            >
              <ActionTooltip label="Edit difficulty, algorithm, vision, seed, slots & reset heat" align="right" />
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Game Settings
            </button>

            {snapshot.phase === 'READY_GATE' ? (
              <button
                type="button"
                onClick={launchCountdown}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-amber-400 px-4 font-display text-xs font-extrabold uppercase tracking-wider text-slate-950 transition-colors hover:bg-amber-300"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Start Countdown Now
              </button>
            ) : snapshot.phase === 'LIVE' ? (
              <button
                type="button"
                disabled={!allPlayersFinished}
                onClick={() =>
                  setConfirmAction({
                    eyebrow: 'Finish Tournament',
                    title: `Finish "${eventMeta.eventName}"?`,
                    message:
                      'This ends the tournament, saves the final standings to the archive and tells every player it is over.',
                    confirmLabel: 'Finish & Archive',
                    onConfirm: executeFinishArchive,
                  })
                }
                className={`group relative inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 font-bold transition-colors ${
                  allPlayersFinished
                    ? 'cursor-pointer border-rose-500/45 bg-rose-500/12 text-rose-200 hover:bg-rose-500/22'
                    : 'cursor-not-allowed border-slate-700 bg-slate-900 text-slate-500'
                }`}
              >
                <ActionTooltip
                  label={
                    allPlayersFinished
                      ? 'Finalize standings and archive this tournament'
                      : 'All players must finish or reach the time limit before archiving'
                  }
                  align="right"
                />
                <Flag className="h-3.5 w-3.5" />
                Finish & Archive
              </button>
            ) : snapshot.phase === 'FINISHED' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setNextRoundDifficulty(activeConfig.difficulty);
                    setResultsModalTab('standings');
                    setResultsModalOpen(true);
                  }}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#F59E0B] px-3.5 font-display text-xs font-extrabold uppercase tracking-wider text-slate-950 transition-colors hover:bg-[#fbbf24]"
                >
                  <Trophy className="h-3.5 w-3.5" />
                  Results &amp; Export
                </button>
                {archivedBadge ? (
                  <span className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#10B981]/45 bg-[#10B981]/12 px-3.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#6ee7b7]">
                    <Crown className="h-3.5 w-3.5 text-[#fcd34d]" />
                    Finished
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!allPlayersFinished}
                    onClick={() =>
                      setConfirmAction({
                        eyebrow: 'Finish Tournament',
                        title: `Finish "${eventMeta.eventName}"?`,
                        message:
                          'This ends the tournament, saves the final standings and round history to the archive, and tells every player it is over.',
                        confirmLabel: 'Finish & Archive',
                        onConfirm: executeFinishArchive,
                      })
                    }
                    className={`group relative inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 font-bold transition-colors ${
                      allPlayersFinished
                        ? 'cursor-pointer border-rose-500/45 bg-rose-500/12 text-rose-200 hover:bg-rose-500/22'
                        : 'cursor-not-allowed border-slate-700 bg-slate-900 text-slate-500'
                    }`}
                  >
                    <ActionTooltip
                      label={
                        allPlayersFinished
                          ? 'Finalize standings and archive this tournament'
                          : 'All players must finish or reach the time limit before archiving'
                      }
                      align="right"
                    />
                    <Flag className="h-3.5 w-3.5" />
                    Finish &amp; Archive
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                disabled={!canStart}
                onClick={handleStartTournament}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 font-display text-xs font-extrabold uppercase tracking-wider transition-colors ${
                  canStart
                    ? 'cursor-pointer bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'cursor-not-allowed border border-slate-700 bg-slate-900 text-slate-500'
                }`}
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {snapshot.phase === 'COUNTDOWN' ? 'Starting…' : 'Start Tournament'}
              </button>
            )}
          </div>
        </div>

        {/* IN-GAME READY GATE STRIP */}
        {snapshot.phase === 'READY_GATE' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-4 py-2.5 font-mono text-xs">
            <span className="font-extrabold text-cyan-100">
              <span className="tabular-nums text-white">{readyCount}/{totalCount}</span> players ready in-game
            </span>
            <span className="text-[11px] text-cyan-200/85">
              Auto-launches 3 → 2 → 1 → GO! when every player presses READY
            </span>
          </div>
        )}

      </div>

      {/* LEFT: NARROW LEADERBOARD | RIGHT: WIDE LIVE PLAYER CAMERAS */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-[300px_minmax(0,1fr)]">
        {/* LEFT: Ranked Time-Trial Leaderboard */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#060D19]">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#040914] px-3 py-2.5">
            <div className="min-w-0">
              <h2 className="font-mono text-[11px] font-extrabold uppercase tracking-[0.18em] text-cyan-300">
                Leaderboard ({sortedPlayers.length}/{totalCount})
              </h2>
              <p className="truncate font-mono text-[10px] text-slate-500">
                Clear time, then shortest path
              </p>
            </div>
            {snapshot.phase === 'FINISHED' && winnerRow && (
              <span
                title={`Champion: ${winnerName}`}
                className="inline-flex max-w-[140px] shrink-0 items-center gap-1 rounded-md border border-[#F59E0B]/45 bg-[#F59E0B]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#fcd34d]"
              >
                <Crown className="h-3 w-3 shrink-0" />
                <span className="truncate">{winnerName}</span>
              </span>
            )}
          </div>

          <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto p-2">
            {sortedPlayers.map((p, idx) => {
              const rank = idx + 1;
              const isDq = p.runStatus === 'DQ';
              const isFocused = p.playerId === effectiveFocusedId;
              return (
                <div
                  key={p.playerId}
                  role="button"
                  tabIndex={0}
                  onClick={() => setFocusedPlayerId(p.playerId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setFocusedPlayerId(p.playerId);
                    }
                  }}
                  className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border p-2 font-mono text-xs transition-colors ${
                    isFocused
                      ? 'border-cyan-400/75 bg-cyan-500/10'
                      : 'border-white/[0.07] bg-[#040914] hover:border-cyan-400/35'
                  } ${isDq ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`w-6 shrink-0 text-[11px] font-extrabold tabular-nums ${
                          isDq
                            ? 'text-rose-400'
                            : rank === 1
                              ? 'text-amber-300'
                              : rank === 2
                                ? 'text-slate-200'
                                : rank === 3
                                  ? 'text-orange-300'
                                  : 'text-slate-400'
                        }`}
                      >
                        {isDq ? 'DQ' : `#${rank}`}
                      </span>
                      <span
                        title={
                          p.isAi
                            ? 'AI Runner'
                            : p.controllerConnected
                              ? `Controller connected${p.controllerKind ? ` (${p.controllerKind})` : ''}`
                              : p.connected
                                ? 'In lobby — awaiting controller'
                                : 'Disconnected'
                        }
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          p.isAi || p.controllerConnected
                            ? 'bg-emerald-400'
                            : p.connected
                              ? 'bg-amber-400'
                              : 'bg-slate-600'
                        }`}
                      />
                      <span
                        aria-hidden="true"
                        title={`Bot color ${sanitizeHexColor(p.bodyColor) || '#181C24'}`}
                        className="h-3 w-3 shrink-0 rounded-full border border-white/45"
                        style={{ backgroundColor: sanitizeHexColor(p.bodyColor) || '#181C24' }}
                      />
                      <span className="truncate font-bold text-white" title={p.name}>
                        {p.name}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-extrabold ${playerStatusClass(p)}`}
                      >
                        {playerStatusLabel(p)}
                      </span>
                      <SlotRowMenu label={`Actions for ${p.name}`} items={playerMenuItems(p)} />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 items-center gap-2 pl-7 text-[10px] tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-cyan-300">{p.mappedPct}%</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            isPlayerTimedOut(p)
                              ? 'bg-amber-400'
                              : p.runStatus === 'FINISHED'
                                ? 'bg-emerald-400'
                                : 'bg-cyan-400'
                          }`}
                          style={{ width: `${Math.max(0, Math.min(100, p.mappedPct))}%` }}
                        />
                      </div>
                    </div>
                    <div
                      className={`text-center ${
                        isPlayerTimedOut(p) ? 'font-bold text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {isPlayerTimedOut(p)
                        ? typeof p.distanceToFinishM === 'number' && Number.isFinite(p.distanceToFinishM)
                          ? `${p.distanceToFinishM.toFixed(2)} m left`
                          : '—'
                        : p.runStatus === 'FINISHED'
                          ? 'Cleared'
                          : typeof p.distanceToFinishM === 'number' && Number.isFinite(p.distanceToFinishM)
                            ? `${p.distanceToFinishM.toFixed(2)} m`
                            : '—'}
                    </div>
                    <div className="text-right font-extrabold">
                      {p.clearTimeMs !== null && !isPlayerTimedOut(p) ? (
                        <span className="text-emerald-300">{fmtMazeTime(p.clearTimeMs)}</span>
                      ) : isPlayerTimedOut(p) ? (
                        <span className="text-amber-300">{fmtMazeTime(p.elapsedMs)}</span>
                      ) : p.runStatus === 'RACING' ? (
                        <span className="text-cyan-300">{fmtMazeTime(p.elapsedMs)}</span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {Array.from({ length: openSlotCount }, (_, i) => {
              const slotNum = sortedPlayers.length + i + 1;
              return (
                <div
                  key={`open-slot-${slotNum}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-white/[0.08] bg-[#040914]/50 px-2 py-2 font-mono text-[11px] text-slate-500"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="w-6 tabular-nums">#{slotNum}</span>
                    <span className="h-1.5 w-1.5 rounded-full border border-slate-600" />
                    <span className="font-bold tracking-wider">OPEN SLOT</span>
                  </div>
                  <SlotRowMenu label={`Actions for open slot ${slotNum}`} items={openSlotMenuItems()} />
                </div>
              );
            })}
          </div>
        </section>

        {/* RIGHT: LIVE PLAYER CAMERAS */}
        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#060D19]">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#040914] px-3 py-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Camera className="h-4 w-4 shrink-0 text-cyan-300" />
              <div className="inline-flex items-center rounded-xl border border-slate-800 bg-slate-900/90 p-0.5 font-mono text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setCameraFilterTab('active')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 font-extrabold uppercase tracking-wider transition-colors ${
                    cameraFilterTab === 'active'
                      ? 'bg-[#D94A10] text-white shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      racingCount > 0
                        ? 'animate-pulse bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]'
                        : 'bg-slate-500'
                    }`}
                  />
                  <span>Live / Active ({activeCameraPlayers.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCameraFilterTab('finished')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 font-extrabold uppercase tracking-wider transition-colors ${
                    cameraFilterTab === 'finished'
                      ? 'bg-slate-700 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span>Finished ({finishedCameraPlayers.length})</span>
                </button>
              </div>
              {focusedPlayer && (
                <span className="hidden truncate font-mono text-[10.5px] text-slate-400 2xl:inline">
                  · Focus: <strong className="text-cyan-200">{focusedPlayer.name}</strong>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              {renderCamToggles()}
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={displayedCameraPlayers.length <= 1}
                  onClick={() => cycleFocusedPlayer(-1)}
                  aria-label="Previous live player camera"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-[#060D19] text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={displayedCameraPlayers.length <= 1}
                  onClick={() => cycleFocusedPlayer(1)}
                  aria-label="Next live player camera"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-[#060D19] text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5">
            {displayedCameraPlayers.length === 0 ? (
              cameraFilterTab === 'active' && finishedCameraPlayers.length > 0 ? (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/[0.1] bg-[#040914]/60 p-6 text-center">
                  <Trophy className="h-8 w-8 text-[#F59E0B]" />
                  <p className="font-mono text-xs text-slate-300">
                    All current runners have finished.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCameraFilterTab('finished')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 font-mono text-[11px] font-bold text-white transition-colors hover:border-sky-400 hover:bg-slate-700"
                    >
                      View Finished Cameras ({finishedCameraPlayers.length})
                    </button>
                    {snapshot.phase === 'FINISHED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setNextRoundDifficulty(activeConfig.difficulty);
                          setResultsModalTab('standings');
                          setResultsModalOpen(true);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#F59E0B] px-3.5 py-2 font-mono text-[11px] font-extrabold text-slate-950 transition-colors hover:bg-[#fbbf24]"
                      >
                        <Trophy className="h-3.5 w-3.5" />
                        Open Results &amp; Export
                      </button>
                    )}
                  </div>
                </div>
              ) : cameraFilterTab === 'finished' ? (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.1] bg-[#040914]/60 p-6 text-center">
                  <p className="font-mono text-xs text-slate-400">
                    No finished runners yet — active &amp; live runners appear under{' '}
                    <strong className="text-white">Live / Active</strong>.
                  </p>
                </div>
              ) : (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/[0.1] bg-[#040914]/60 p-6 text-center">
                  <Camera className="h-8 w-8 text-slate-600" />
                  <div className="space-y-1">
                    <p className="font-display text-base font-bold text-white">No players in arena yet</p>
                    <p className="max-w-sm font-mono text-xs text-slate-400">
                      Share code <strong className="tracking-widest text-amber-300">{shortCode}</strong> via Join QR or add AI runners to preview live maze feeds.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-xs">
                    <button
                      type="button"
                      onClick={() => setQrModalOpen(true)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-2 font-bold text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Show Join QR
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddAi('hard')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-3.5 py-2 font-bold text-cyan-200 hover:bg-cyan-500/25"
                    >
                      <Bot className="h-3.5 w-3.5" />
                      + Add AI Runner
                    </button>
                  </div>
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                {displayedCameraPlayers.map((p) => {
                  const rank = sortedPlayers.findIndex((s) => s.playerId === p.playerId) + 1;
                  return (
                    <MazeLiveCameraCard
                      key={p.playerId}
                      tournamentId={tid}
                      player={p}
                      rank={rank > 0 ? rank : undefined}
                      maze={activeMaze}
                      viewMode={camViewMode}
                      hideWalls={hideWalls}
                      hideFinish={hideFinish}
                      compact
                      focused={p.playerId === effectiveFocusedId}
                      onSelect={() => setFocusedPlayerId(p.playerId)}
                      onView={() => setViewPlayerId(p.playerId)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* GAME SETTINGS MODAL (matches SoccerBot sticky-header modal UX) */}
      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="maze-game-settings-title"
          onClick={() => setEditing(false)}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#060D19] text-slate-100 shadow-2xl"
          >
            {/* Sticky Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#040914] px-5 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
                  <SlidersHorizontal className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h2 id="maze-game-settings-title" className="truncate font-display text-lg font-bold text-white">
                    Game Settings
                  </h2>
                  <p className="truncate font-mono text-[11px] text-slate-400">
                    {eventMeta.eventName} · Code {shortCode} · {sortedPlayers.length}/{totalCount} players
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Close Game Settings"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-[#060D19] text-slate-300 transition-colors hover:border-white/[0.25] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 font-mono text-xs">
              <section className="space-y-3 rounded-xl border border-white/[0.08] bg-[#040914] p-3.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Maze &amp; Rules
                </span>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Difficulty</span>
                    <select
                      value={draft.difficulty}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, difficulty: e.target.value as MazeTournamentConfig['difficulty'] }))
                      }
                      className="rounded-xl border border-slate-700 bg-[#060D19] px-3 py-2 font-bold text-white outline-none focus:border-cyan-400"
                    >
                      {MAZE_DIFFICULTY_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label} ({getMazeDifficultySize(o.id, draft.visionMode)})
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Finish Placement</span>
                    <MazeFinishPicker
                      value={draft.finishPlacement}
                      onChange={(finishPlacement) => setDraft((p) => ({ ...p, finishPlacement }))}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Algorithm (hover to preview map)
                  </span>
                  <MazeAlgorithmPicker
                    value={draft.algorithm}
                    onChange={(algorithm) => setDraft((p) => ({ ...p, algorithm }))}
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Vision Mode</span>
                  <div className="grid grid-cols-3 gap-2">
                    {MAZE_VISION_OPTIONS.map((opt) => {
                      const selected = resolveMazeVisionMode(draft) === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDraft((p) => ({ ...p, visionMode: opt.id }))}
                          className={`w-full cursor-pointer whitespace-nowrap rounded-xl border px-2 py-2 text-[10.5px] font-extrabold transition-colors ${
                            selected
                              ? opt.id === 'blind'
                                ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-[#fb923c]'
                                : opt.id === 'total-blackout'
                                  ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                                  : 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Player Slots (custom 2–64)
                  </span>
                  <MazeSlotPicker
                    value={resolveMazeTargetPlayers(draft)}
                    onChange={(targetPlayers) => setDraft((p) => ({ ...p, targetPlayers }))}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Shared Seed</span>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        maxLength={24}
                        value={draft.seed}
                        onChange={(e) => setDraft((p) => ({ ...p, seed: e.target.value.toUpperCase() }))}
                        className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#060D19] px-3 py-2 font-bold text-white outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, seed: generateMazeSeed() }))}
                        title="Generate random seed"
                        className="cursor-pointer rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 font-bold text-amber-200 hover:bg-amber-500/25"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Control Policy</span>
                    <select
                      value={draftPolicy}
                      onChange={(e) => setDraftPolicy(e.target.value as TournamentControlPolicy)}
                      className="rounded-xl border border-slate-700 bg-[#060D19] px-3 py-2 font-bold text-white outline-none focus:border-emerald-400"
                    >
                      <option value="any">Any (Player Chooses)</option>
                      <option value="joystick">Joystick Only</option>
                      <option value="erovoutika">Erovoutika Only</option>
                    </select>
                  </label>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Sensor Range ({draft.sensorRangeCm} cm)
                  </span>
                  <input
                    type="range"
                    min={80}
                    max={150}
                    step={5}
                    value={draft.sensorRangeCm}
                    onChange={(e) => setDraft((p) => ({ ...p, sensorRangeCm: Number(e.target.value) }))}
                    className="mt-1 h-2 w-full cursor-pointer accent-cyan-400"
                  />
                </label>
              </section>

              <section className="space-y-2 rounded-xl border border-white/[0.08] bg-[#040914] p-3.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Heat Actions
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextSeed = generateMazeSeed();
                      onUpdateConfig({ ...activeConfig, seed: nextSeed, targetPlayers });
                      setDraft((p) => ({ ...p, seed: nextSeed }));
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 py-2 font-bold text-amber-200 transition-colors hover:bg-amber-500/25"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    Randomize Seed Now
                  </button>

                  {confirmReset ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-rose-200">
                        Reset the heat? All run progress is cleared.
                      </span>
                      <button
                        type="button"
                        onClick={handleResetHeat}
                        className="cursor-pointer rounded-xl bg-rose-500 px-3 py-2 font-extrabold text-white transition-colors hover:bg-rose-400"
                      >
                        Confirm Reset Heat
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-bold text-slate-300 hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-bold text-rose-200 transition-colors hover:bg-rose-500/20"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset Heat
                    </button>
                  )}
                </div>
              </section>
            </div>

            {/* Sticky Footer */}
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/[0.08] bg-[#040914] px-5 py-3 font-mono text-xs">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 font-bold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                <Check className="h-3.5 w-3.5" />
                Save Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LEADERBOARD MODAL */}
      {leaderboardOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="maze-leaderboard-title"
          onClick={() => setLeaderboardOpen(false)}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#060D19] text-slate-100 shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#040914] px-5 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/15 text-cyan-300">
                  <Trophy className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h2 id="maze-leaderboard-title" className="truncate font-display text-lg font-bold text-white">
                    Leaderboard
                  </h2>
                  <p className="truncate font-mono text-[11px] text-slate-400">
                    {eventMeta.eventName} · Code {shortCode} · {snapshot.phase}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLeaderboardOpen(false)}
                aria-label="Close leaderboard"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-[#060D19] text-slate-300 transition-colors hover:border-white/[0.25] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {sortedPlayers.length === 0 ? (
                <p className="py-10 text-center font-mono text-xs text-slate-400">No players have joined yet.</p>
              ) : (
                <table className="w-full min-w-[640px] border-collapse font-mono text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.1] text-left text-[10px] uppercase tracking-wider text-slate-400">
                      <th className="px-2 py-2">#Rank</th>
                      <th className="px-2 py-2">Player</th>
                      <th className="px-2 py-2">Color</th>
                      <th className="px-2 py-2">Status</th>
                      <th className="px-2 py-2 text-right">Mapped %</th>
                      <th className="px-2 py-2 text-right">To Finish</th>
                      <th className="px-2 py-2 text-right">Wall Bumps</th>
                      <th className="px-2 py-2 text-right">Clear Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedPlayers.map((p, idx) => (
                      <tr
                        key={p.playerId}
                        className={`border-b border-white/[0.05] tabular-nums ${
                          p.runStatus === 'DQ' ? 'opacity-60' : ''
                        }`}
                      >
                        <td
                          className={`px-2 py-2 font-extrabold ${
                            p.runStatus === 'DQ'
                              ? 'text-rose-400'
                              : idx === 0
                                ? 'text-amber-300'
                                : idx === 1
                                  ? 'text-slate-200'
                                  : idx === 2
                                    ? 'text-orange-300'
                                    : 'text-slate-400'
                          }`}
                        >
                          {p.runStatus === 'DQ' ? 'DQ' : `#${idx + 1}`}
                        </td>
                        <td className="px-2 py-2 font-bold text-white">
                          {p.name}
                          {p.isAi && <Bot className="ml-1.5 inline h-3 w-3 text-amber-300" aria-label="AI runner" />}
                        </td>
                        <td className="px-2 py-2">
                          <span
                            title={sanitizeHexColor(p.bodyColor) || '#181C24'}
                            className="inline-block h-3.5 w-3.5 rounded-full border border-white/45 align-middle"
                            style={{ backgroundColor: sanitizeHexColor(p.bodyColor) || '#181C24' }}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <span className={`rounded border px-1.5 py-0.5 text-[9px] font-extrabold ${playerStatusClass(p)}`}>
                            {playerStatusLabel(p)}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right text-cyan-300">{p.mappedPct}%</td>
                        <td
                          className={`px-2 py-2 text-right ${
                            isPlayerTimedOut(p) ? 'font-bold text-amber-300' : 'text-emerald-300'
                          }`}
                        >
                          {isPlayerTimedOut(p)
                            ? typeof p.distanceToFinishM === 'number' && Number.isFinite(p.distanceToFinishM)
                              ? `${p.distanceToFinishM.toFixed(2)} m left`
                              : '—'
                            : p.runStatus === 'FINISHED'
                              ? 'Cleared'
                              : typeof p.distanceToFinishM === 'number' && Number.isFinite(p.distanceToFinishM)
                                ? `${p.distanceToFinishM.toFixed(2)} m`
                                : '—'}
                        </td>
                        <td className="px-2 py-2 text-right text-slate-200">{p.wallBumps}</td>
                        <td className="px-2 py-2 text-right font-extrabold">
                          {p.clearTimeMs !== null && !isPlayerTimedOut(p) ? (
                            <span className="text-emerald-300">{fmtMazeTime(p.clearTimeMs)}</span>
                          ) : isPlayerTimedOut(p) ? (
                            <span className="text-amber-300">{fmtMazeTime(p.elapsedMs)}</span>
                          ) : p.runStatus === 'RACING' ? (
                            <span className="text-cyan-300">{fmtMazeTime(p.elapsedMs)}</span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* LIVE PLAYER VIEW MODAL (in-page, never a new tab) */}
      {viewPlayer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="maze-view-title"
          onClick={() => setViewPlayerId(null)}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#060D19] text-slate-100 shadow-2xl"
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#040914] px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <Camera className="h-4 w-4 shrink-0 text-cyan-300" />
                <h2 id="maze-view-title" className="truncate font-display text-base font-bold text-white">
                  {viewPlayer.name}
                </h2>
                <span className="font-mono text-[10px] text-slate-500">
                  {viewIdx + 1}/{cameraPlayers.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={cameraPlayers.length <= 1}
                  onClick={() => cycleViewPlayer(-1)}
                  aria-label="Previous player"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-[#060D19] text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={cameraPlayers.length <= 1}
                  onClick={() => cycleViewPlayer(1)}
                  aria-label="Next player"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-[#060D19] text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewPlayerId(null)}
                  aria-label="Close live view"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-[#060D19] text-slate-300 transition-colors hover:border-white/[0.25] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-[#060D19] px-4 py-2">
              {renderCamToggles()}
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                <button
                  type="button"
                  disabled={!canPause}
                  onClick={handleTogglePause}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2.5 font-extrabold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    snapshot.paused
                      ? 'border-amber-300 bg-amber-400 text-slate-950 hover:bg-amber-300'
                      : 'border-white/15 bg-[#040914] text-slate-200 hover:border-amber-400/50 hover:text-white'
                  }`}
                >
                  {snapshot.paused ? <Play className="h-3 w-3 fill-current" /> : <Pause className="h-3 w-3 fill-current" />}
                  {snapshot.paused ? 'Resume All' : 'Pause All'}
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleDq(viewPlayer.playerId)}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2.5 font-extrabold transition-colors ${
                    viewPlayer.runStatus === 'DQ'
                      ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                      : 'border-rose-500/45 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20'
                  }`}
                >
                  <Flag className="h-3 w-3" />
                  {viewPlayer.runStatus === 'DQ' ? 'Reinstate' : 'DQ'}
                </button>
              </div>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 md:grid-cols-[minmax(0,1fr)_220px]">
              <MazeLiveCameraCard
                key={viewPlayer.playerId}
                tournamentId={tid}
                player={viewPlayer}
                rank={sortedPlayers.findIndex((s) => s.playerId === viewPlayer.playerId) + 1 || undefined}
                maze={activeMaze}
                viewMode={camViewMode}
                hideWalls={hideWalls}
                hideFinish={hideFinish}
                large
              />
              <div className="flex flex-col gap-1.5 font-mono text-[11px]">
                {[
                  ['Status', playerStatusLabel(viewPlayer)],
                  ['Wall bumps', String(viewPlayer.wallBumps)],
                  ['Controller', viewPlayer.isAi ? `AI (${viewPlayer.aiDifficulty ?? 'hard'})` : viewPlayer.controllerKind ?? 'none'],
                  ['Link', viewPlayer.isAi || viewPlayer.connected ? 'Connected' : 'Disconnected'],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#040914] px-2.5 py-2">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500">{k}</span>
                    <strong className="truncate text-white">{v}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* OFFICIAL MAZEBOT TOURNAMENT RESULTS & EXPORT MODAL (SoccerBot-parity design) */}
      {resultsModalOpen && (() => {
        const exportData = buildCurrentMazeExportData();
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="maze-export-report-title"
            onClick={() => setResultsModalOpen(false)}
            className="fixed inset-0 z-[88] flex items-center justify-center bg-[#040812]/85 p-3 backdrop-blur-md sm:p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex max-h-[92dvh] w-full max-w-4xl flex-col gap-4 overflow-hidden rounded-2xl border border-[#F59E0B]/40 bg-[#0b1324] p-5 text-[#f1f5fb] shadow-[0_28px_64px_-20px_rgba(0,0,0,0.9)]"
            >
              <span
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F59E0B]"
                aria-hidden="true"
              />

              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Official Tournament Results &amp; Export</span>
                    <span className="rounded border border-[#F59E0B]/35 bg-[#F59E0B]/12 px-1.5 py-0.5 text-[10px] text-[#fcd34d]">
                      Round {roundNumber}
                    </span>
                    {archivedBadge && (
                      <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        Archived
                      </span>
                    )}
                  </div>
                  <h2
                    id="maze-export-report-title"
                    className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em] text-white"
                  >
                    {exportData.eventName}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11.5px] text-[#9eb0c9]">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[#F59E0B]" />
                      {exportData.eventDateLabel}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#0EA5E9]" />
                      {exportData.scheduleLabel}
                    </span>
                    <span>· Code {shortCode} · Generated {exportData.generatedAtLabel}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setResultsModalOpen(false)}
                  aria-label="Close Official Results Modal"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/[0.24] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Export Action Bar (PDF · Excel · Docs) */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#070d19] p-3">
                <div className="font-mono text-[11px] font-semibold text-[#9eb0c9]">
                  Export complete MazeBot standings, clear times &amp;
                  {roundHistory.length > 0 ? ` all ${roundHistory.length + 1} rounds:` : ' run metrics:'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => exportMazeTournamentPdf(exportData)}
                    title="Open print-ready Official MazeBot Tournament Report and save as PDF"
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#F05A1A] px-3.5 font-mono text-[11.5px] font-extrabold uppercase tracking-wider text-white transition-colors hover:bg-[#ff6d2e] active:scale-95"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Export PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => exportMazeTournamentExcel(exportData)}
                    title="Download Microsoft Excel workbook (.xls) with MazeBot Standings & Round History"
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 font-mono text-[11.5px] font-extrabold uppercase tracking-wider text-white transition-colors hover:bg-[#10B981] active:scale-95"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Export Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => exportMazeTournamentDoc(exportData)}
                    title="Download formatted Word / Google Docs report (.doc)"
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#0284C7] px-3.5 font-mono text-[11.5px] font-extrabold uppercase tracking-wider text-white transition-colors hover:bg-[#0EA5E9] active:scale-95"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Export Docs
                  </button>
                </div>
              </div>

              {/* 4-Card Summary KPI Strip */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-[#F59E0B]/30 bg-[#070d19] px-3.5 py-2.5">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9eb0c9]">
                    Champion
                  </div>
                  <div className="mt-0.5 truncate font-display text-[17px] font-bold text-[#fcd34d]">
                    {exportData.championName}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#070d19] px-3.5 py-2.5">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9eb0c9]">
                    Players
                  </div>
                  <div className="mt-0.5 font-display text-[17px] font-bold tabular-nums text-white">
                    {exportData.totalPlayers}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#070d19] px-3.5 py-2.5">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9eb0c9]">
                    Cleared / Total
                  </div>
                  <div className="mt-0.5 font-display text-[17px] font-bold tabular-nums text-[#38bdf8]">
                    {exportData.clearedCount} / {exportData.activeCount}
                  </div>
                </div>
                <div className="rounded-xl border border-[#10B981]/30 bg-[#070d19] px-3.5 py-2.5">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9eb0c9]">
                    Fastest Time
                  </div>
                  <div className="mt-0.5 font-display text-[17px] font-bold tabular-nums text-[#6ee7b7]">
                    {exportData.fastestClearLabel}
                  </div>
                </div>
              </div>

              {/* View Switcher: Standings vs Round History */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#070d19] p-0.5 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => setResultsModalTab('standings')}
                    className={`cursor-pointer rounded-md px-3 py-1 font-bold transition-colors ${
                      resultsModalTab === 'standings'
                        ? 'bg-[#F59E0B] text-slate-950'
                        : 'text-[#9eb0c9] hover:text-white'
                    }`}
                  >
                    Official Standings ({sortedPlayers.length})
                  </button>
                  {roundHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setResultsModalTab('history')}
                      className={`cursor-pointer rounded-md px-3 py-1 font-bold transition-colors ${
                        resultsModalTab === 'history'
                          ? 'bg-[#F59E0B] text-slate-950'
                          : 'text-[#9eb0c9] hover:text-white'
                      }`}
                    >
                      Round History ({roundHistory.length})
                    </button>
                  )}
                </div>
                <span className="font-mono text-[10.5px] text-[#7e93b0]">
                  {exportData.difficultyLabel} · {exportData.visionLabel} · Seed {exportData.seed}
                </span>
              </div>

              {/* Table Area */}
              <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-white/[0.08] bg-[#070d19]">
                {resultsModalTab === 'standings' || roundHistory.length === 0 ? (
                  <table className="w-full border-collapse text-left font-mono text-[12px] tabular-nums">
                    <thead className="sticky top-0 bg-[#0d172b] text-[10px] uppercase tracking-wider text-[#8da2bf]">
                      <tr className="border-b border-white/[0.08]">
                        <th className="px-3 py-2.5 text-center">#</th>
                        <th className="px-3 py-2.5">Player</th>
                        <th className="px-2.5 py-2.5 text-center">Status</th>
                        <th className="px-2.5 py-2.5 text-right">Mapped %</th>
                        <th className="px-2.5 py-2.5 text-right">To Finish</th>
                        <th className="px-2.5 py-2.5 text-right">Wall Bumps</th>
                        <th className="px-3 py-2.5 text-right">Clear Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedPlayers.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-[#7e93b0]">
                            No standings recorded yet.
                          </td>
                        </tr>
                      ) : (
                        sortedPlayers.map((p, idx) => (
                          <tr
                            key={p.playerId}
                            className={`border-b border-white/[0.05] ${
                              idx === 0 && p.runStatus !== 'DQ' ? 'bg-[#F59E0B]/[0.07]' : ''
                            } ${p.runStatus === 'DQ' ? 'opacity-60' : ''}`}
                          >
                            <td
                              className={`px-3 py-2.5 text-center font-extrabold ${
                                p.runStatus === 'DQ'
                                  ? 'text-rose-400'
                                  : idx === 0
                                    ? 'text-[#fcd34d]'
                                    : idx === 1
                                      ? 'text-slate-200'
                                      : idx === 2
                                        ? 'text-orange-300'
                                        : 'text-slate-400'
                              }`}
                            >
                              {p.runStatus === 'DQ' ? 'DQ' : `#${idx + 1}`}
                            </td>
                            <td className="px-3 py-2.5 font-bold text-white">
                              <span className="inline-flex items-center gap-1.5">
                                {idx === 0 && p.runStatus !== 'DQ' && (
                                  <Crown className="h-3.5 w-3.5 text-[#fcd34d]" />
                                )}
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
                                  style={{ backgroundColor: sanitizeHexColor(p.bodyColor) || '#181C24' }}
                                />
                                <span>{p.name}</span>
                                {p.isAi && <Bot className="h-3 w-3 text-amber-300" aria-label="AI runner" />}
                              </span>
                            </td>
                            <td className="px-2.5 py-2.5 text-center">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[9.5px] font-extrabold ${playerStatusClass(p)}`}
                              >
                                {playerStatusLabel(p)}
                              </span>
                            </td>
                            <td className="px-2.5 py-2.5 text-right text-cyan-300">{p.mappedPct}%</td>
                            <td
                              className={`px-2.5 py-2.5 text-right ${
                                isPlayerTimedOut(p) ? 'font-bold text-amber-300' : 'text-emerald-300'
                              }`}
                            >
                              {isPlayerTimedOut(p)
                                ? typeof p.distanceToFinishM === 'number' && Number.isFinite(p.distanceToFinishM)
                                  ? `${p.distanceToFinishM.toFixed(2)} m left`
                                  : '—'
                                : p.runStatus === 'FINISHED'
                                  ? 'Cleared'
                                  : typeof p.distanceToFinishM === 'number' && Number.isFinite(p.distanceToFinishM)
                                    ? `${p.distanceToFinishM.toFixed(2)} m`
                                    : '—'}
                            </td>
                            <td className="px-2.5 py-2.5 text-right text-slate-200">{p.wallBumps}</td>
                            <td className="px-3 py-2.5 text-right font-extrabold">
                              {p.clearTimeMs !== null && !isPlayerTimedOut(p) ? (
                                <span className="text-[#6ee7b7]">{fmtMazeTime(p.clearTimeMs)}</span>
                              ) : isPlayerTimedOut(p) ? (
                                <span className="text-amber-300">{fmtMazeTime(p.elapsedMs)}</span>
                              ) : (
                                <span className="text-slate-500">—</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                ) : (
                  <div className="space-y-3 p-3">
                    {roundHistory.map((rec) => {
                      const recPlayers = sortMazeTournamentPlayers(rec.players);
                      return (
                        <div
                          key={`round-rec-${rec.roundNumber}-${rec.finishedAt}`}
                          className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0b1324]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#0d172b] px-3 py-2 font-mono text-[11px]">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-[#F59E0B]">Round {rec.roundNumber}</span>
                              <span className="text-cyan-300">
                                {getMazeDifficultyLabel(rec.difficulty, rec.visionMode)}
                              </span>
                              <span className="text-slate-400">· {getMazeVisionLabel(rec.visionMode)}</span>
                              <span className="text-slate-500">· Seed {rec.seed}</span>
                            </div>
                            <span className="inline-flex items-center gap-1 font-bold text-[#fcd34d]">
                              <Crown className="h-3 w-3" />
                              {rec.championName}
                            </span>
                          </div>
                          <table className="w-full border-collapse text-left font-mono text-[11.5px] tabular-nums">
                            <tbody>
                              {recPlayers.map((rp, rIdx) => {
                                const rpTimedOut =
                                  rp.runStatus === 'FINISHED' && Boolean(rp.timedOut || rp.clearTimeMs === null);
                                return (
                                  <tr key={`${rec.roundNumber}-${rp.playerId}`} className="border-b border-white/[0.04] last:border-b-0">
                                    <td className="w-10 px-3 py-1.5 text-center font-bold text-slate-400">
                                      {rp.runStatus === 'DQ' ? 'DQ' : `#${rIdx + 1}`}
                                    </td>
                                    <td className="px-2 py-1.5 font-bold text-white">{rp.name}</td>
                                    <td className="px-2 py-1.5 text-right text-cyan-300">{rp.mappedPct}%</td>
                                    <td className="px-2 py-1.5 text-right text-slate-300">{rp.wallBumps} bumps</td>
                                    <td className="px-3 py-1.5 text-right font-bold">
                                      {rp.clearTimeMs !== null && !rpTimedOut ? (
                                        <span className="text-[#6ee7b7]">{fmtMazeTime(rp.clearTimeMs)}</span>
                                      ) : rpTimedOut ? (
                                        <span className="text-amber-300">TIME&apos;S UP</span>
                                      ) : (
                                        <span className="text-slate-500">{rp.runStatus}</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Post-Game Action Footer: Start Next Round (Same Players & Same Room) | Finish & Archive */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-3.5">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <span className="font-bold uppercase tracking-wider text-[#9eb0c9]">
                    Next Round ({shortCode}):
                  </span>
                  <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#070d19] p-0.5">
                    {(
                      [
                        { id: 'easy', label: 'Easy 3:00' },
                        { id: 'medium', label: 'Medium 4:30' },
                        { id: 'hard', label: 'Hard 5:00' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setNextRoundDifficulty(opt.id)}
                        className={`cursor-pointer rounded-md px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                          nextRoundDifficulty === opt.id
                            ? 'bg-cyan-500 text-slate-950'
                            : 'text-[#9eb0c9] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleStartNextRound}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 font-display text-xs font-extrabold uppercase tracking-wider text-slate-950 transition-colors hover:bg-emerald-400 active:scale-95"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Start Next Round
                  </button>
                </div>

                {archivedBadge ? (
                  <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#10B981]/45 bg-[#10B981]/12 px-3.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#6ee7b7]">
                    <Crown className="h-3.5 w-3.5 text-[#fcd34d]" />
                    Finished &amp; Archived
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        eyebrow: 'Finish & Archive Tournament',
                        title: `Finish & archive "${eventMeta.eventName}"?`,
                        message: `This locks the tournament and archives Round ${roundNumber}${
                          roundHistory.length > 0 ? ` along with ${roundHistory.length} previous round(s)` : ''
                        } permanently.`,
                        confirmLabel: 'Finish & Archive',
                        onConfirm: executeFinishArchive,
                      })
                    }
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/12 px-3.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-rose-200 transition-colors hover:bg-rose-500/22"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Finish &amp; Archive
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* SAVED MAZEBOT TOURNAMENT HISTORY MODAL */}
      {mazeHistoryOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="maze-history-title"
          onClick={() => setMazeHistoryOpen(false)}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-400/40 bg-[#060D19] text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
              <div>
                <div className="flex items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                  <History className="h-3.5 w-3.5" />
                  <span>Management Archive · Finished &amp; Saved Tournaments</span>
                </div>
                <h3 id="maze-history-title" className="mt-1 font-display text-lg font-bold text-white">
                  MazeBot Tournament History ({mazeArchiveRecords.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMazeHistoryOpen(false)}
                aria-label="Close Tournament History"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
              {mazeArchiveRecords.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-[#040914] p-8 text-center">
                  <Trophy className="mx-auto h-7 w-7 text-slate-500" />
                  <p className="mt-2 font-display text-sm font-semibold text-white">
                    No finished MazeBot tournaments archived yet
                  </p>
                  <p className="mt-1 font-mono text-xs text-slate-400">
                    Click Finish &amp; Archive after a completed tournament to save its standings and rounds here.
                  </p>
                </div>
              ) : (
                mazeArchiveRecords.map((rec) => (
                    <div
                      key={`${rec.tournamentId}-${rec.archivedAt}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#040914] px-4 py-3 transition-colors hover:border-cyan-400/35"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-bold text-white">{rec.eventName}</span>
                          <span className="rounded border border-cyan-400/35 bg-cyan-500/12 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-widest text-cyan-200">
                            {rec.shortCode}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded border border-amber-400/40 bg-amber-500/12 px-2 py-0.5 font-mono text-[10px] font-extrabold text-amber-200">
                            <Crown className="h-3 w-3 text-[#fcd34d]" />
                            {rec.championName}
                          </span>
                        </div>
                        <div className="font-mono text-[10.5px] text-slate-400">
                          Round {rec.roundNumber ?? 1} · {rec.difficulty} · {getMazeVisionLabel(rec.visionMode)} · {rec.standings.length} players ·{' '}
                          {new Date(rec.archivedAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px]">
                        <button
                          type="button"
                          onClick={() => setViewingArchiveRecord(rec)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-400/45 bg-cyan-500/15 px-3 font-bold text-cyan-200 transition-colors hover:bg-cyan-500/25 hover:text-white"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({
                              eyebrow: 'Delete Archived Tournament',
                              title: `Delete "${rec.eventName}" from History?`,
                              message: 'This permanently removes this saved MazeBot tournament record from Management history.',
                              confirmLabel: 'Delete',
                              onConfirm: () => {
                                if (viewingArchiveRecord?.archivedAt === rec.archivedAt) {
                                  setViewingArchiveRecord(null);
                                }
                                deleteMazeArchiveRecord(rec.archivedAt);
                              },
                            })
                          }
                          aria-label={`Delete ${rec.eventName}`}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-500/40 bg-rose-500/12 text-rose-300 transition-colors hover:bg-rose-500/22"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MANAGEMENT ARCHIVED MAZEBOT TOURNAMENT VIEW MODAL (SoccerBot Official Results Parity) */}
      {viewingArchiveRecord && (() => {
        const rec = viewingArchiveRecord;
        const clearedCount = rec.standings.filter((r) => r.clearTimeMs !== null).length;
        const fastestMs = rec.standings.reduce<number | null>(
          (best, r) => (r.clearTimeMs !== null && (best === null || r.clearTimeMs < best) ? r.clearTimeMs : best),
          null,
        );
        const fmtArchivedMs = (ms: number) =>
          `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;
        const exportArchivedPdf = () => {
          const rowsHtml = rec.standings
            .map((r) => {
              const resText =
                r.clearTimeMs !== null
                  ? `Cleared ${fmtArchivedMs(r.clearTimeMs)}`
                  : typeof r.distanceToFinishM === 'number'
                    ? `Time's Up (${r.distanceToFinishM.toFixed(2)} m left)`
                    : r.status;
              return `<tr>
                <td style="text-align:center;font-weight:800;color:${r.rank === 1 ? '#b45309' : '#0f172a'};">#${r.rank}</td>
                <td style="font-weight:700;">${r.name.replace(/</g, '&lt;')}</td>
                <td style="text-align:center;">${r.mappedPct}%</td>
                <td style="text-align:center;">${r.wallBumps}</td>
                <td style="font-weight:700;color:#047857;">${resText}</td>
                <td style="text-align:center;font-weight:800;">${r.rank === 1 ? 'CHAMPION' : r.timedOut ? "TIME'S UP" : r.status}</td>
              </tr>`;
            })
            .join('');
          const w = window.open('', '_blank', 'width=960,height=780');
          if (!w) return;
          w.document.open();
          w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${rec.eventName} — Official Report</title>
            <style>
              @page { size: A4; margin: 16mm; }
              body { font-family: -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif; color:#0f172a; margin:0; padding:24px; font-size:12px; }
              .header { border-bottom:3px solid #d94a10; padding-bottom:14px; margin-bottom:18px; display:flex; justify-content:space-between; align-items:flex-end; }
              .brand { font-size:11px; font-weight:800; letter-spacing:0.12em; text-transform:uppercase; color:#d94a10; }
              h1 { margin:4px 0 2px; font-size:24px; font-weight:800; }
              .kpi-table { width:100%; border-collapse:separate; border-spacing:8px 0; margin:0 -8px 20px; }
              .kpi-cell { background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:10px 12px; width:25%; }
              .kpi-label { font-size:10px; font-weight:700; text-transform:uppercase; color:#64748b; }
              .kpi-value { font-size:16px; font-weight:800; margin-top:3px; }
              h2 { font-size:14px; font-weight:800; text-transform:uppercase; border-left:4px solid #f59e0b; padding-left:8px; margin:20px 0 8px; }
              table.data { width:100%; border-collapse:collapse; font-size:11.5px; }
              table.data th { background:#0f172a; color:#fff; padding:7px 8px; border:1px solid #0f172a; text-align:left; font-size:10.5px; text-transform:uppercase; }
              table.data td { padding:6px 8px; border:1px solid #cbd5e1; }
            </style></head><body>
            <div class="header">
              <div><div class="brand">EROVOUTIKA · ERO-MAZEBOT · OFFICIAL TOURNAMENT REPORT</div><h1>${rec.eventName.replace(/</g, '&lt;')}</h1>
              <div style="color:#475569;">Code ${rec.shortCode} · Round ${rec.roundNumber ?? 1} · ${rec.difficulty} · ${getMazeVisionLabel(rec.visionMode)} · Archived ${new Date(rec.archivedAt).toLocaleString()}</div></div>
            </div>
            <table class="kpi-table"><tr>
              <td class="kpi-cell"><div class="kpi-label">Champion</div><div class="kpi-value" style="color:#b45309;">${rec.championName.replace(/</g, '&lt;')}</div></td>
              <td class="kpi-cell"><div class="kpi-label">Players</div><div class="kpi-value">${rec.standings.length}</div></td>
              <td class="kpi-cell"><div class="kpi-label">Cleared / Total</div><div class="kpi-value">${clearedCount} / ${rec.standings.length}</div></td>
              <td class="kpi-cell"><div class="kpi-label">Fastest Time</div><div class="kpi-value" style="color:#047857;">${fastestMs !== null ? fmtArchivedMs(fastestMs) : '—'}</div></td>
            </tr></table>
            <h2>Official Standings (${rec.standings.length})</h2>
            <table class="data"><thead><tr><th>#</th><th>Player</th><th>Mapped</th><th>Bumps</th><th>Result</th><th>Status</th></tr></thead><tbody>${rowsHtml}</tbody></table>
            <script>window.onload=function(){setTimeout(function(){window.print();},250);};</script></body></html>`);
          w.document.close();
        };

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="maze-archive-detail-title"
            onClick={() => setViewingArchiveRecord(null)}
            className="fixed inset-0 z-[88] flex items-center justify-center bg-black/85 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[90dvh] w-full max-w-[880px] flex-col overflow-hidden rounded-2xl border border-[#F59E0B]/55 bg-[#070d19] text-slate-100 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] bg-[#040914] px-5 py-4">
                <div>
                  <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">
                    <Trophy className="h-3.5 w-3.5" />
                    <span>Official Archived Tournament Results</span>
                    <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-extrabold text-emerald-300">
                      ARCHIVED
                    </span>
                  </div>
                  <h3 id="maze-archive-detail-title" className="mt-1 font-display text-[22px] font-semibold text-white">
                    {rec.eventName}
                  </h3>
                  <div className="mt-1 font-mono text-[11px] text-slate-400">
                    Code {rec.shortCode} · Round {rec.roundNumber ?? 1} · {rec.difficulty} · {getMazeVisionLabel(rec.visionMode)} · Archived {new Date(rec.archivedAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingArchiveRecord(null)}
                  aria-label="Close Archived Results"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#040914] px-4 py-3">
                  <span className="font-mono text-xs text-slate-300">
                    Export this archived MazeBot tournament report:
                  </span>
                  <button
                    type="button"
                    onClick={exportArchivedPdf}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#F05A1A] px-4 font-mono text-[11.5px] font-extrabold uppercase tracking-wider text-white transition-colors hover:bg-[#ff6d2d] active:scale-95"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Export PDF
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-[#F59E0B]/40 bg-[#040914] px-3.5 py-3">
                    <div className="font-mono text-[10px] font-bold uppercase text-slate-400">Champion</div>
                    <div className="mt-1 truncate font-display text-base font-extrabold text-[#fcd34d]">{rec.championName}</div>
                  </div>
                  <div className="rounded-xl border border-white/[0.1] bg-[#040914] px-3.5 py-3">
                    <div className="font-mono text-[10px] font-bold uppercase text-slate-400">Players</div>
                    <div className="mt-1 font-display text-lg font-extrabold text-white">{rec.standings.length}</div>
                  </div>
                  <div className="rounded-xl border border-cyan-400/35 bg-[#040914] px-3.5 py-3">
                    <div className="font-mono text-[10px] font-bold uppercase text-slate-400">Cleared / Total</div>
                    <div className="mt-1 font-display text-lg font-extrabold text-cyan-300">
                      {clearedCount} / {rec.standings.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-400/35 bg-[#040914] px-3.5 py-3">
                    <div className="font-mono text-[10px] font-bold uppercase text-slate-400">Fastest Time</div>
                    <div className="mt-1 font-display text-lg font-extrabold text-emerald-300">
                      {fastestMs !== null ? fmtArchivedMs(fastestMs) : '—'}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-white/[0.1] bg-[#040914]">
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="border-b border-white/[0.08] bg-[#060d19] text-[10px] uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="px-3.5 py-2.5">#</th>
                        <th className="px-3.5 py-2.5">Player</th>
                        <th className="px-3.5 py-2.5">Status</th>
                        <th className="px-3.5 py-2.5 text-right">Mapped</th>
                        <th className="px-3.5 py-2.5 text-right">Bumps</th>
                        <th className="px-3.5 py-2.5 text-right">Clear Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {rec.standings.map((row) => (
                        <tr key={`${rec.archivedAt}-${row.rank}-${row.name}`} className={row.rank === 1 ? 'bg-[#F59E0B]/8' : ''}>
                          <td className="px-3.5 py-2.5 font-extrabold text-[#fcd34d]">#{row.rank}</td>
                          <td className="px-3.5 py-2.5 font-bold text-white">
                            <span className="inline-flex items-center gap-1.5">
                              {row.rank === 1 && <Crown className="h-3.5 w-3.5 text-[#fcd34d]" />}
                              {row.name}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-300">{row.timedOut ? "TIME'S UP" : row.status}</td>
                          <td className="px-3.5 py-2.5 text-right text-cyan-300">{row.mappedPct}%</td>
                          <td className="px-3.5 py-2.5 text-right text-slate-400">{row.wallBumps}</td>
                          <td className="px-3.5 py-2.5 text-right font-bold text-emerald-300">
                            {row.clearTimeMs !== null
                              ? fmtArchivedMs(row.clearTimeMs)
                              : typeof row.distanceToFinishM === 'number'
                                ? `${row.distanceToFinishM.toFixed(2)} m left`
                                : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/[0.08] bg-[#040914] px-5 py-3">
                <button
                  type="button"
                  onClick={() => setViewingArchiveRecord(null)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 font-mono text-xs font-bold text-slate-200 hover:bg-white/10"
                >
                  Back to History
                </button>
                <button
                  type="button"
                  onClick={exportArchivedPdf}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#F05A1A] px-4 font-mono text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#ff6d2d]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Export PDF
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* CONFIRMATION DIALOG */}
      {confirmAction && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="maze-confirm-title"
          onClick={() => setConfirmAction(null)}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/[0.14] bg-[#060D19] p-5 text-slate-100 shadow-2xl"
          >
            <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
              {confirmAction.eyebrow}
            </p>
            <h2 id="maze-confirm-title" className="mt-1 font-display text-lg font-bold text-white">
              {confirmAction.title}
            </h2>
            <p className="mt-2 font-mono text-xs leading-relaxed text-slate-300">{confirmAction.message}</p>
            <div className="mt-4 flex items-center justify-end gap-2 font-mono text-xs">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmAction(null)}
                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 font-bold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const run = confirmAction.onConfirm;
                  setConfirmAction(null);
                  run();
                }}
                className="cursor-pointer rounded-xl bg-rose-500 px-4 py-2 font-extrabold text-white transition-colors hover:bg-rose-400"
              >
                {confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      <MazeBotJoinQrModal
        open={qrModalOpen}
        slotId={tid}
        shortCode={shortCode}
        eventName={eventMeta.eventName}
        config={activeConfig}
        controlPolicy={controlPolicy}
        onClose={() => setQrModalOpen(false)}
      />
    </div>
  );
}

export function TournamentHubPage({
  onActiveTournamentChange,
}: {
  onActiveTournamentChange?: (
    info: { name: string; gameType: TournamentGameType } | null,
  ) => void;
} = {}) {
  // Single canonical Management Hub (?view=management) that connects directly to all Tournament PCs!
  // If an explicit ?tid= is provided in the URL, use it; otherwise default to null (single global hub).
  const [tournamentId] = useState<string | null>(() => {
    const existing = getTournamentIdFromUrl();
    if (typeof window !== 'undefined' && existing) {
      // Strip stale auto-generated ?tid= if user wants the single unified Management URL
      try {
        const u = new URL(window.location.href);
        u.searchParams.delete('tid');
        u.searchParams.delete('tournament');
        u.searchParams.set('view', 'management');
        window.history.replaceState(null, '', u.toString());
      } catch {
        // ignore URL update errors
      }
    }
    return null;
  });
  const [, setHubOnline] = useState(false);
  const [hubReplaced, setHubReplaced] = useState(false);
  const [hubReconnectEpoch, setHubReconnectEpoch] = useState(0);

  const initialSaved = useRef(loadSavedTournamentState(DEFAULT_TARGET_SCORE, tournamentId));
  const [seedRooms, setSeedRooms] = useState<SeedRoomConfig[]>(initialSaved.current.seedRooms);
  const [bracket, setBracket] = useState<BracketMatch[]>(
    () => reconcileBracketFinishedMatches(initialSaved.current.bracket).bracket,
  );
  const [targetScoreState, setTargetScoreState] = useState<number | null>(
    initialSaved.current.targetScore,
  );
  const [topPlacersCount, setTopPlacersCount] = useState<number>(
    initialSaved.current.topPlacersCount ?? DEFAULT_TOP_PLACERS,
  );
  const [topPlacersInput, setTopPlacersInput] = useState<string>(
    String(initialSaved.current.topPlacersCount ?? DEFAULT_TOP_PLACERS),
  );
  const topPlacersCountRef = useRef<number>(topPlacersCount);
  topPlacersCountRef.current = topPlacersCount;
  const [placersAutoMode, setPlacersAutoMode] = useState<boolean>(
    initialSaved.current.placersAutoMode !== false,
  );
  const placersAutoModeRef = useRef<boolean>(placersAutoMode);
  placersAutoModeRef.current = placersAutoMode;
  const [breakdownEnabled, setBreakdownEnabled] = useState<boolean>(
    initialSaved.current.breakdownEnabled !== false,
  );
  const breakdownEnabledRef = useRef<boolean>(breakdownEnabled);
  breakdownEnabledRef.current = breakdownEnabled;
  const defaultBreakdownPctForMode = (m: GameMode): number =>
    m === '3v3-cpu' ? 50 : m === '2v2-cpu' ? 40 : 30;
  const maxBreakdownAttackersForMode = (m: GameMode): number =>
    m === '3v3-cpu' ? 3 : m === '2v2-cpu' ? 2 : 1;
  const defaultBreakdownAttackersForMode = (m: GameMode): number =>
    m === '3v3-cpu' ? 3 : m === '2v2-cpu' ? 2 : 1;
  const initialPrimaryMode: GameMode =
    initialSaved.current.eventMeta?.format ?? initialSaved.current.seedRooms[0]?.mode ?? '2v2-cpu';
  const [breakdownChancePct, setBreakdownChancePct] = useState<number>(() =>
    initialSaved.current.breakdownChancePct ??
    defaultBreakdownPctForMode(initialPrimaryMode),
  );
  const [breakdownChanceInput, setBreakdownChanceInput] = useState<string>(() =>
    String(
      initialSaved.current.breakdownChancePct ??
        defaultBreakdownPctForMode(initialPrimaryMode),
    ),
  );
  const breakdownChancePctRef = useRef<number>(breakdownChancePct);
  breakdownChancePctRef.current = breakdownChancePct;
  const [breakdownRequiredAttackers, setBreakdownRequiredAttackers] = useState<number>(() => {
    const raw =
      initialSaved.current.breakdownRequiredAttackers ??
      defaultBreakdownAttackersForMode(initialPrimaryMode);
    return Math.max(1, Math.min(maxBreakdownAttackersForMode(initialPrimaryMode), raw));
  });
  const breakdownRequiredAttackersRef = useRef<number>(breakdownRequiredAttackers);
  breakdownRequiredAttackersRef.current = breakdownRequiredAttackers;
  const [controlPolicy, setControlPolicy] = useState<TournamentControlPolicy>(
    () => initialSaved.current.controlPolicy ?? 'any',
  );
  const controlPolicyRef = useRef<TournamentControlPolicy>(controlPolicy);
  controlPolicyRef.current = controlPolicy;
  const lastModeForBreakdownRef = useRef<GameMode>(initialPrimaryMode);
  const initialRestoredStatus: TournamentStartStatus =
    initialSaved.current.tournamentStatus === 'COUNTDOWN'
      ? 'STARTED'
      : (initialSaved.current.tournamentStatus ?? 'STANDBY');
  const [tournamentStatus, setTournamentStatus] = useState<TournamentStartStatus>(
    initialRestoredStatus,
  );
  const [tournamentCountdown, setTournamentCountdown] = useState<3 | 2 | 1 | 0 | null>(
    initialRestoredStatus === 'STARTED' ? null : (initialSaved.current.tournamentCountdown ?? null),
  );
  const [archivedTournaments, setArchivedTournaments] = useState<ArchivedTournamentRecord[]>(
    initialSaved.current.archivedTournaments ?? [],
  );
  const [visibility, setVisibility] = useState<TournamentVisibilitySettings>(
    initialSaved.current.visibility ?? { ...DEFAULT_TOURNAMENT_VISIBILITY },
  );
  const [eventMeta, setEventMeta] = useState<TournamentEventSchedule>(
    initialSaved.current.eventMeta ?? getDefaultTournamentEventMeta(),
  );
  const primarySeedMode: GameMode = eventMeta.format ?? seedRooms[0]?.mode ?? '2v2-cpu';
  useEffect(() => {
    if (lastModeForBreakdownRef.current !== primarySeedMode) {
      lastModeForBreakdownRef.current = primarySeedMode;
      const defPct = defaultBreakdownPctForMode(primarySeedMode);
      breakdownChancePctRef.current = defPct;
      setBreakdownChancePct(defPct);
      setBreakdownChanceInput(String(defPct));
      const maxAtk = maxBreakdownAttackersForMode(primarySeedMode);
      if (breakdownRequiredAttackersRef.current > maxAtk) {
        breakdownRequiredAttackersRef.current = maxAtk;
        setBreakdownRequiredAttackers(maxAtk);
      }
    }
  }, [primarySeedMode]);
  const [tournamentLocked, setTournamentLocked] = useState<boolean>(
    Boolean(initialSaved.current.tournamentLocked),
  );
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingTournamentGameType, setEditingTournamentGameType] =
    useState<TournamentGameType>('soccer');
  const [draftMazeConfig, setDraftMazeConfig] = useState<MazeTournamentConfig>(
    createDefaultMazeConfig,
  );
  const [draftEventMeta, setDraftEventMeta] = useState<TournamentEventSchedule>(eventMeta);
  const [draftRule, setDraftRule] = useState<'score' | 'deathmatch'>(
    () => (initialSaved.current.targetScore === null ? 'deathmatch' : 'score'),
  );
  const [draftScore, setDraftScore] = useState<string>(
    () =>
      String(
        initialSaved.current.targetScore ??
          defaultRaceTargetForMode(initialSaved.current.eventMeta?.format ?? '2v2-cpu'),
      ),
  );
  const [draftRoomCount, setDraftRoomCount] = useState<string>(
    () => String(initialSaved.current.seedRooms.length),
  );
  const [draftPlacersInput, setDraftPlacersInput] = useState<string>(
    () => String(initialSaved.current.topPlacersCount ?? DEFAULT_TOP_PLACERS),
  );
  const [draftBracketType, setDraftBracketType] = useState<'single-elimination' | 'placement'>(
    () =>
      (initialSaved.current.topPlacersCount ?? DEFAULT_TOP_PLACERS) <= 2
        ? 'single-elimination'
        : 'placement',
  );
  const [draftBreakdownAttackers, setDraftBreakdownAttackers] = useState<number>(
    () =>
      initialSaved.current.breakdownRequiredAttackers ??
      defaultBreakdownAttackersForMode(primarySeedMode),
  );
  const [draftControlPolicy, setDraftControlPolicy] = useState<TournamentControlPolicy>(
    () => initialSaved.current.controlPolicy ?? 'any',
  );
  const [gameSettingsOpen, setGameSettingsOpen] = useState(false);
  const [mgmtPin, setMgmtPin] = useState<string>(() => {
    try {
      return localStorage.getItem('eira_mgmt_pin_v1') || '';
    } catch {
      return '';
    }
  });
  const [mgmtPinUnlocked, setMgmtPinUnlocked] = useState<boolean>(() => {
    try {
      const pin = localStorage.getItem('eira_mgmt_pin_v1') || '';
      if (!pin) return true;
      return sessionStorage.getItem('eira_mgmt_unlocked_v1') === pin;
    } catch {
      return true;
    }
  });
  const [mgmtPinInput, setMgmtPinInput] = useState<string>('');
  const [mgmtPinError, setMgmtPinError] = useState<string | null>(null);
  const [mgmtPinDraft, setMgmtPinDraft] = useState<string>(() => {
    try {
      return localStorage.getItem('eira_mgmt_pin_v1') || '';
    } catch {
      return '';
    }
  });
  const [swapErrorBanner, setSwapErrorBanner] = useState<string | null>(null);

  // Multi-Tournament Switcher & + New Tournament Creator state
  const initialSlotsBundle = useRef(loadAllTournaments(initialSaved.current));
  const [tournamentCreated, setTournamentCreated] = useState<boolean>(
    () => Boolean(initialSaved.current.tournamentCreated || initialSlotsBundle.current.slots.length > 0),
  );
  const tournamentCreatedRef = useRef<boolean>(tournamentCreated);
  tournamentCreatedRef.current = tournamentCreated;
  const [activeSlotId, setActiveSlotId] = useState<string>(
    initialSlotsBundle.current.activeTournamentId,
  );
  const [tournamentSlots, setTournamentSlots] = useState<SavedTournamentSlot[]>(
    initialSlotsBundle.current.slots,
  );
  const activeSlotIdRef = useRef<string>(activeSlotId);
  activeSlotIdRef.current = activeSlotId;
  const tournamentSlotsRef = useRef<SavedTournamentSlot[]>(tournamentSlots);
  tournamentSlotsRef.current = tournamentSlots;
  const disconnectAllEpochRef = useRef<number>(initialSaved.current.disconnectAllEpoch ?? 0);
  const disconnectAllReasonRef = useRef<string | undefined>(
    initialSaved.current.disconnectAllReason,
  );
  const deletedRoomNoticeRef = useRef<SavedTournamentState['deletedRoomNotice']>(
    initialSaved.current.deletedRoomNotice,
  );
  const [switcherModalOpen, setSwitcherModalOpen] = useState(
    () => !initialSaved.current.tournamentCreated && initialSlotsBundle.current.slots.length === 0,
  );
  const [openSlotMenuId, setOpenSlotMenuId] = useState<string | null>(null);
  const [liveCameraOpen, setLiveCameraOpen] = useState(false);
  const liveCameraOpenRef = useRef<boolean>(false);
  liveCameraOpenRef.current = liveCameraOpen;
  const [switcherTab, setSwitcherTab] = useState<'switch' | 'create'>(
    () => (!initialSaved.current.tournamentCreated && initialSlotsBundle.current.slots.length === 0 ? 'create' : 'switch'),
  );
  const [switcherDateFilter, setSwitcherDateFilter] = useState<string>('all');
  const [switcherGameFilter, setSwitcherGameFilter] = useState<'all' | TournamentGameType>('all');
  const [switcherStatusFilter, setSwitcherStatusFilter] = useState<'all' | 'active' | 'finished'>('all');
  const [selectedSwitcherSlotId, setSelectedSwitcherSlotId] = useState<string | null>(null);
  const [newTournamentDraft, setNewTournamentDraft] = useState<TournamentEventSchedule>(() => ({
    ...getDefaultTournamentEventMeta(),
    eventName: `Tournament ${initialSlotsBundle.current.slots.length + 1}`,
    format: '2v2-cpu',
  }));
  const [newTournamentRule, setNewTournamentRule] = useState<'score' | 'deathmatch'>('score');
  const [newTournamentScore, setNewTournamentScore] = useState<string>(
    String(defaultRaceTargetForMode('2v2-cpu')),
  );
  const [newTournamentRooms, setNewTournamentRooms] = useState<number>(4);
  const [newTournamentRoomsInput, setNewTournamentRoomsInput] = useState<string>('4');
  const [newTournamentBreakdownAttackers, setNewTournamentBreakdownAttackers] = useState<number>(
    () => defaultBreakdownAttackersForMode('2v2-cpu'),
  );
  const [newTournamentControlPolicy, setNewTournamentControlPolicy] =
    useState<TournamentControlPolicy>('any');
  const [newTournamentBracketType, setNewTournamentBracketType] =
    useState<'single-elimination' | 'placement'>('placement');
  const [newTournamentGameType, setNewTournamentGameType] =
    useState<TournamentGameType>('soccer');
  const [createModalStep, setCreateModalStep] = useState<'choose' | 'setup'>('choose');
  const [newMazeConfig, setNewMazeConfig] = useState<MazeTournamentConfig>(() =>
    createDefaultMazeConfig(),
  );
  const [roomsFullNotice, setRoomsFullNotice] = useState<string | null>(null);

  // Management Bracket Team vs Team Modal + Drag-and-Drop Team Switcher
  const [bracketMatchModalId, setBracketMatchModalId] = useState<string | null>(null);
  const [slotActionModal, setSlotActionModal] = useState<{
    matchId: string;
    side: 'home' | 'away';
  } | null>(null);
  const [teamRenameDraft, setTeamRenameDraft] = useState<string>('');
  const bracketMatchModalRef = useRef<HTMLDivElement | null>(null);
  const [dragTeamState, setDragTeamState] = useState<{
    fromMatchId: string;
    fromSide: 'home' | 'away';
    teamName: string;
    startX: number;
    startY: number;
    x: number;
    y: number;
    modalExited: boolean;
    hoverMatchId: string | null;
  } | null>(null);
  const [clickMoveSource, setClickMoveSource] = useState<{
    fromMatchId: string;
    fromSide: 'home' | 'away';
    teamName: string;
  } | null>(null);
  const [pickSwitchTarget, setPickSwitchTarget] = useState<{
    fromMatchId: string;
    fromSide: 'home' | 'away';
    teamName: string;
    toMatchId: string;
  } | null>(null);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyModalTab, setHistoryModalTab] = useState<'leaderboard' | 'history'>('leaderboard');
  const [activatePromptOpen, setActivatePromptOpen] = useState(false);
  const [activatePromptMinimized, setActivatePromptMinimized] = useState(false);
  const lastPromptedInactiveSlotRef = useRef<string | null>(null);
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('all');
  const [selectedArchiveId, setSelectedArchiveId] = useState<string | null>(null);
  const [exportReportModalData, setExportReportModalData] = useState<TournamentReportData | null>(
    null,
  );
  const [exportModalTab, setExportModalTab] = useState<'standings' | 'matches'>('standings');
  const [mobilePanel, setMobilePanel] = useState<'bracket' | 'live' | 'rooms'>('bracket');
  const [roomsPanelTab, setRoomsPanelTab] = useState<'active' | 'finished'>('active');
  const [confirmDialog, setConfirmDialog] = useState<{
    eyebrow: string;
    title: string;
    message: string;
    bullets?: string[];
    confirmLabel: string;
    tone: 'danger' | 'amber' | 'emerald';
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    if (!confirmDialog && !slotActionModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDialog) setConfirmDialog(null);
        else if (slotActionModal) setSlotActionModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog, slotActionModal]);

  // Interactive Zoom (Ctrl + Scroll) & Drag-Pan state for the Tournament Bracket canvas
  const [bracketViewportEl, setBracketViewportEl] = useState<HTMLDivElement | null>(null);
  const bracketStageRef = useRef<HTMLDivElement | null>(null);
  const [bracketZoom, setBracketZoom] = useState<number>(1);
  const [bracketPan, setBracketPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [bracketDragging, setBracketDragging] = useState<boolean>(false);
  const bracketZoomRef = useRef<number>(1);
  bracketZoomRef.current = bracketZoom;
  const bracketPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  bracketPanRef.current = bracketPan;
  const bracketDragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, pointerId: -1, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    const el = bracketViewportEl;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;
      const prevZoom = bracketZoomRef.current;
      const factor = Math.exp(-e.deltaY * 0.0022);
      const nextZoom = Math.min(2.25, Math.max(0.45, Number((prevZoom * factor).toFixed(3))));
      if (nextZoom === prevZoom) return;
      const ratio = nextZoom / prevZoom;
      const prevPan = bracketPanRef.current;
      const nextPan = {
        x: cx - (cx - prevPan.x) * ratio,
        y: cy - (cy - prevPan.y) * ratio,
      };
      bracketZoomRef.current = nextZoom;
      bracketPanRef.current = nextPan;
      setBracketZoom(nextZoom);
      setBracketPan(nextPan);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [bracketViewportEl]);

  const handleBracketPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, button, select, textarea, a, [data-bracket-match-id]')) return;
    bracketDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: bracketPanRef.current.x,
      origY: bracketPanRef.current.y,
    };
    setBracketDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture errors
    }
  }, []);

  const handleBracketPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!bracketDragRef.current.active) return;
    const dx = e.clientX - bracketDragRef.current.startX;
    const dy = e.clientY - bracketDragRef.current.startY;
    const nextPan = {
      x: bracketDragRef.current.origX + dx,
      y: bracketDragRef.current.origY + dy,
    };
    bracketPanRef.current = nextPan;
    setBracketPan(nextPan);
  }, []);

  const handleBracketPointerEnd = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!bracketDragRef.current.active) return;
    bracketDragRef.current.active = false;
    setBracketDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  }, []);

  const resetBracketView = useCallback(() => {
    bracketZoomRef.current = 1;
    bracketPanRef.current = { x: 0, y: 0 };
    setBracketZoom(1);
    setBracketPan({ x: 0, y: 0 });
  }, []);

  const stepBracketZoom = useCallback((delta: number) => {
    const next = Math.min(2.25, Math.max(0.45, Number((bracketZoomRef.current + delta).toFixed(2))));
    bracketZoomRef.current = next;
    setBracketZoom(next);
  }, []);

  const archivedTournamentsRef = useRef<ArchivedTournamentRecord[]>(archivedTournaments);
  archivedTournamentsRef.current = archivedTournaments;
  const visibilityRef = useRef<TournamentVisibilitySettings>(visibility);
  visibilityRef.current = visibility;
  const eventMetaRef = useRef<TournamentEventSchedule>(eventMeta);
  eventMetaRef.current = eventMeta;
  const tournamentLockedRef = useRef<boolean>(tournamentLocked);
  tournamentLockedRef.current = tournamentLocked;
  const tournamentStatusRef = useRef<TournamentStartStatus>(tournamentStatus);
  tournamentStatusRef.current = tournamentStatus;
  const tournamentCountdownRef = useRef<3 | 2 | 1 | 0 | null>(tournamentCountdown);
  tournamentCountdownRef.current = tournamentCountdown;
  const tournamentCountdownTimersRef = useRef<number[]>([]);
  const tournamentCountdownEndAtRef = useRef<number | null>(null);
  const tournamentCountdownFinishFnRef = useRef<(() => void) | null>(null);

  const skipNextBroadcastRef = useRef(false);
  const lastSelfBroadcastAtRef = useRef(0);
  const mgmtHubServerRef = useRef<ManagementHubServer | null>(null);
  const syncSourceIdRef = useRef<string>(
    `mgmt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
  );
  const seedRoomsRef = useRef<SeedRoomConfig[]>(seedRooms);
  seedRoomsRef.current = seedRooms;
  const savedLiveSnapshotsRef = useRef<
    NonNullable<SavedTournamentState['liveRoomSnapshotsByMatchId']>
  >(initialSaved.current.liveRoomSnapshotsByMatchId ? { ...initialSaved.current.liveRoomSnapshotsByMatchId } : {});
  const scorePersistTimerRef = useRef<number | null>(null);
  const handleMatchCompleteRef = useRef<
    | ((
        roomId: number,
        scoreHome: number,
        scoreAway: number,
        forcedWinner?: 'home' | 'away',
        options?: {
          skipLoserPlacement?: boolean;
          disqualifiedReason?: string;
          forceReconcile?: boolean;
        },
      ) => void)
    | null
  >(null);

  const buildCurrentSavedState = useCallback(
    (opts?: { includeSyncedSlots?: boolean }): SavedTournamentState => {
      const reconciledSave = reconcileBracketFinishedMatches(
        bracketRef.current,
        roomsRef.current,
      );
      if (reconciledSave.changed) {
        bracketRef.current = reconciledSave.bracket;
      }
      const roomCodesByMatchId: Record<string, string> = {};
      const connectedSlotsByMatchId: Record<string, string[]> = {};
      const liveRoomSnapshotsByMatchId: NonNullable<
        SavedTournamentState['liveRoomSnapshotsByMatchId']
      > = {};
      const finishedMatchIds = new Set<string>();
      for (const bm of bracketRef.current) {
        if (bm.status === 'FINISHED') finishedMatchIds.add(bm.id);
      }
      // Preserve previously restored snapshots for non-finished rooms not yet instantiated
      for (const [mId, snap] of Object.entries(savedLiveSnapshotsRef.current)) {
        if (!finishedMatchIds.has(mId)) {
          liveRoomSnapshotsByMatchId[mId] = snap;
        }
      }
      for (const rt of roomsRef.current.values()) {
        if (rt.matchId && rt.host.roomCode) {
          roomCodesByMatchId[rt.matchId] = rt.host.roomCode;
        }
        if (rt.matchId) {
          const humanConnSlots = activeSlotsForMode(rt.match.mode).filter(
            (s) => Boolean(rt.status?.connectedSlots[s] || rt.relayedConnectedSlots[s]),
          );
          if (humanConnSlots.length > 0) {
            connectedSlotsByMatchId[rt.matchId] = humanConnSlots;
          }
        }
        if (rt.matchId) {
          if (rt.match.phase === 'GAME_OVER' || finishedMatchIds.has(rt.matchId)) {
            delete liveRoomSnapshotsByMatchId[rt.matchId];
          } else {
            liveRoomSnapshotsByMatchId[rt.matchId] = {
              scoreHome: rt.match.scoreHome,
              scoreAway: rt.match.scoreAway,
              matchTimeRemaining: rt.match.matchTimeRemaining,
              phase: rt.match.phase,
              prePausePhase: rt.prePausePhase,
              overtime: rt.match.overtime || undefined,
            };
          }
        }
      }
      savedLiveSnapshotsRef.current = liveRoomSnapshotsByMatchId;
      const hasProgressedMatch = bracketRef.current.some(
        (m) => !m.isBye && (m.status === 'LIVE' || m.status === 'FINISHED'),
      );
      const effectiveTournamentStatus: TournamentStartStatus =
        (tournamentStatusRef.current === 'STANDBY' || tournamentStatusRef.current === 'COUNTDOWN') &&
        hasProgressedMatch
          ? bracketRef.current.every((m) => m.isBye || m.status === 'FINISHED')
            ? 'FINISHED'
            : 'STARTED'
          : tournamentStatusRef.current;
      const includeSyncedSlots = opts?.includeSyncedSlots !== false;
      return {
        tournamentId: tournamentId ?? undefined,
        tournamentStatus: effectiveTournamentStatus,
        tournamentCountdown:
          effectiveTournamentStatus === 'STARTED' || effectiveTournamentStatus === 'FINISHED'
            ? tournamentCountdownRef.current === 0 && effectiveTournamentStatus === 'STARTED'
              ? 0
              : null
            : tournamentCountdownRef.current,
        seedRooms: seedRoomsRef.current,
        bracket: bracketRef.current,
        targetScore: targetScoreRef.current,
        topPlacersCount: topPlacersCountRef.current,
        placersAutoMode: placersAutoModeRef.current,
        breakdownEnabled: breakdownEnabledRef.current,
        breakdownChancePct: breakdownChancePctRef.current,
        breakdownRequiredAttackers: breakdownRequiredAttackersRef.current,
        controlPolicy: controlPolicyRef.current,
        roomCodesByMatchId,
        connectedSlotsByMatchId,
        liveRoomSnapshotsByMatchId,
        archivedTournaments: archivedTournamentsRef.current,
        visibility: visibilityRef.current,
        eventMeta: eventMetaRef.current,
        tournamentCreated: tournamentCreatedRef.current,
        tournamentLocked: tournamentLockedRef.current,
        activeSlotId: activeSlotIdRef.current,
        availableTournaments: buildPublicTournamentSummaries(
          tournamentSlotsRef.current,
          activeSlotIdRef.current,
        ),
        ...(includeSyncedSlots ? { syncedSlots: tournamentSlotsRef.current } : {}),
        syncSourceId: syncSourceIdRef.current,
        disconnectAllEpoch: disconnectAllEpochRef.current || undefined,
        disconnectAllReason: disconnectAllReasonRef.current,
        deletedRoomNotice: deletedRoomNoticeRef.current,
        updatedAt: Date.now(),
      };
    },
    [tournamentId],
  );

  const activeSlotRecord = tournamentSlots.find((s) => s.id === activeSlotId);
  const isCurrentPlayerActive =
    activeSlotRecord?.playerActive !== undefined ? Boolean(activeSlotRecord.playerActive) : true;

  // Prompt Management whenever entering an Inactive (non-finished) tournament
  useEffect(() => {
    if (!tournamentCreated || tournamentStatus === 'FINISHED' || isCurrentPlayerActive) {
      setActivatePromptOpen(false);
      setActivatePromptMinimized(false);
      return;
    }
    if (activeSlotId && lastPromptedInactiveSlotRef.current !== activeSlotId) {
      lastPromptedInactiveSlotRef.current = activeSlotId;
      setActivatePromptOpen(true);
      setActivatePromptMinimized(false);
    }
  }, [activeSlotId, isCurrentPlayerActive, tournamentCreated, tournamentStatus]);

  const toggleCurrentPlayerActive = useCallback(() => {
    const slotId = activeSlotIdRef.current;
    if (!slotId) return;
    const cur = tournamentSlotsRef.current.find((s) => s.id === slotId);
    const curActive = cur?.playerActive !== undefined ? Boolean(cur.playerActive) : true;
    const nextActive = !curActive;
    const updatedBundle = setTournamentSlotPlayerActive(slotId, nextActive);
    tournamentSlotsRef.current = updatedBundle.slots;
    setTournamentSlots(updatedBundle.slots);
    const st = buildCurrentSavedState();
    st.availableTournaments = buildPublicTournamentSummaries(
      updatedBundle.slots,
      activeSlotIdRef.current,
    );
    st.syncedSlots = updatedBundle.slots;
    lastSelfBroadcastAtRef.current = Date.now();
    mgmtHubServerRef.current?.broadcastState(st);
    saveAndBroadcastTournamentState(st, tournamentId);
  }, [buildCurrentSavedState, tournamentId]);

  const toggleTournamentLock = useCallback(() => {
    const next = !tournamentLockedRef.current;
    tournamentLockedRef.current = next;
    setTournamentLocked(next);
    const st = buildCurrentSavedState();
    st.tournamentLocked = next;
    lastSelfBroadcastAtRef.current = Date.now();
    const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
    tournamentSlotsRef.current = updatedBundle.slots;
    setTournamentSlots(updatedBundle.slots);
    st.availableTournaments = buildPublicTournamentSummaries(
      updatedBundle.slots,
      activeSlotIdRef.current,
    );
    mgmtHubServerRef.current?.broadcastState(st);
    saveAndBroadcastTournamentState(st, tournamentId);
  }, [buildCurrentSavedState, tournamentId]);

  const handleToggleSlotLock = useCallback(
    (slot: SavedTournamentSlot) => {
      if (slot.id === activeSlotIdRef.current) {
        toggleTournamentLock();
        return;
      }
      const nextLocked = !slot.tournamentLocked;
      const updatedBundle = setTournamentSlotLocked(slot.id, nextLocked);
      tournamentSlotsRef.current = updatedBundle.slots;
      setTournamentSlots(updatedBundle.slots);
      const st = buildCurrentSavedState();
      st.availableTournaments = buildPublicTournamentSummaries(
        updatedBundle.slots,
        activeSlotIdRef.current,
      );
      lastSelfBroadcastAtRef.current = Date.now();
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
    },
    [buildCurrentSavedState, toggleTournamentLock, tournamentId],
  );

  const handleOpenEditTournament = useCallback(
    (slot?: SavedTournamentSlot) => {
      const targetMeta = slot?.eventMeta ?? eventMetaRef.current;
      const targetGameType: TournamentGameType =
        slot?.gameType ?? targetMeta.gameType ?? 'soccer';
      setEditingTournamentGameType(targetGameType);
      if (targetGameType === 'mazebot') {
        const srcMaze = slot?.mazeConfig ?? targetMeta.mazeConfig ?? createDefaultMazeConfig();
        setDraftMazeConfig({
          difficulty: srcMaze.difficulty ?? 'medium',
          algorithm: srcMaze.algorithm ?? 'dfs-corridor',
          finishPlacement: srcMaze.finishPlacement ?? 'corner-end',
          seed: srcMaze.seed || generateMazeSeed(),
          sensorRangeCm: Math.max(80, Math.min(150, Math.round(srcMaze.sensorRangeCm ?? 110))),
          visionMode: resolveMazeVisionMode(srcMaze),
          targetPlayers: resolveMazeTargetPlayers(srcMaze),
        });
      }
      const targetFormat: GameMode =
        targetMeta.format ??
        (slot ? slot.seedRooms[0]?.mode : seedRoomsRef.current[0]?.mode) ??
        '2v2-cpu';
      const targetSc = slot ? slot.targetScore : targetScoreRef.current;
      const targetRooms = slot ? slot.seedRooms.length : seedRoomsRef.current.length;
      setDraftEventMeta({ ...targetMeta, format: targetFormat });
      setDraftRule(targetSc === null ? 'deathmatch' : 'score');
      setDraftScore(String(targetSc ?? defaultRaceTargetForMode(targetFormat)));
      setDraftRoomCount(String(targetRooms));
      const slotPlacers = slot?.topPlacersCount ?? topPlacersCountRef.current;
      setDraftPlacersInput(String(slotPlacers));
      setDraftBracketType(slotPlacers <= 2 ? 'single-elimination' : 'placement');
      setDraftBreakdownAttackers(
        Math.max(
          1,
          Math.min(
            maxBreakdownAttackersForMode(targetFormat),
            slot?.breakdownRequiredAttackers ?? breakdownRequiredAttackersRef.current,
          ),
        ),
      );
      setDraftControlPolicy(slot?.controlPolicy ?? controlPolicyRef.current);
      setEventModalOpen(true);
    },
    [],
  );

  const executeSaveEventMeta = useCallback(
    (nextMeta: TournamentEventSchedule) => {
      const targetGameType: TournamentGameType =
        nextMeta.gameType ?? eventMetaRef.current.gameType ?? editingTournamentGameType ?? 'soccer';
      const isSumo = targetGameType === 'sumo';
      const prevFormat: GameMode = isSumo
        ? '2p-1v1'
        : (eventMetaRef.current.format ?? seedRoomsRef.current[0]?.mode ?? '2v2-cpu');
      const nextFormat: GameMode = isSumo ? '2p-1v1' : (nextMeta.format ?? prevFormat);
      const formatChanged = nextFormat !== prevFormat;
      const cleaned: TournamentEventSchedule = {
        eventName: nextMeta.eventName.trim().slice(0, 40) || 'Tournament 1',
        eventDate: nextMeta.eventDate || getDefaultTournamentEventMeta().eventDate,
        startTime: nextMeta.startTime || '09:00',
        endTime: nextMeta.endTime || '11:00',
        format: nextFormat,
        gameType: targetGameType,
      };
      const parsedScore = Math.max(
        1,
        Math.min(99, parseInt(draftScore, 10) || (isSumo ? 2 : defaultRaceTargetForMode(nextFormat))),
      );
      const nextTarget: number | null =
        !isSumo && draftRule === 'deathmatch' ? null : parsedScore;
      const desiredRooms = Math.max(
        0,
        Math.min(32, parseInt(draftRoomCount, 10) || 0),
      );
      const rawDraftPlacers =
        draftBracketType === 'single-elimination'
          ? 2
          : Math.max(
              3,
              Math.min(32, parseInt(draftPlacersInput, 10) || Math.max(3, topPlacersCountRef.current)),
            );
      const manualPlacersChanged =
        draftBracketType === 'single-elimination' ||
        rawDraftPlacers !== topPlacersCountRef.current;

      eventMetaRef.current = cleaned;
      setEventMeta(cleaned);
      targetScoreRef.current = nextTarget;
      setTargetScoreState(nextTarget);
      setGlobalScoreInput(String(nextTarget ?? defaultRaceTargetForMode(nextFormat)));
      if (manualPlacersChanged) {
        placersAutoModeRef.current = false;
        setPlacersAutoMode(false);
      }
      const prevPlacers = topPlacersCountRef.current;
      let nextPlacers = rawDraftPlacers;
      topPlacersCountRef.current = nextPlacers;
      setTopPlacersCount(nextPlacers);
      setTopPlacersInput(String(nextPlacers));
      const nextAtk = Math.max(
        1,
        Math.min(maxBreakdownAttackersForMode(nextFormat), draftBreakdownAttackers),
      );
      breakdownRequiredAttackersRef.current = nextAtk;
      setBreakdownRequiredAttackers(nextAtk);
      controlPolicyRef.current = draftControlPolicy;
      setControlPolicy(draftControlPolicy);
      for (const rt of roomsRef.current.values()) {
        rt.match.breakdownRequiredAttackers = nextAtk;
        rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
          controlPolicy: draftControlPolicy,
        });
      }

      const prevSeeds = seedRoomsRef.current;
      const hasProgress = hasTournamentStartedOrProgressed({
        tournamentStatus: tournamentStatusRef.current,
        bracket: bracketRef.current,
      });

      let nextSeeds: SeedRoomConfig[] = prevSeeds.map((r) => ({
        ...r,
        mode: nextFormat,
        targetScore: nextTarget,
      }));

      // Adjust room count cleanly: add empty TBD rooms if increased, or trim trailing empty TBD rooms if decreased
      if (desiredRooms > nextSeeds.length) {
        let nextId =
          nextSeeds.length > 0 ? Math.max(...nextSeeds.map((r) => r.roomId)) + 1 : 1;
        while (nextSeeds.length < desiredRooms) {
          nextSeeds.push({
            roomId: nextId++,
            mode: nextFormat,
            targetScore: nextTarget,
            homeTeam: 'TBD',
            awayTeam: 'TBD',
          });
        }
      } else if (desiredRooms < nextSeeds.length && !hasProgress) {
        for (let i = nextSeeds.length - 1; i >= 0 && nextSeeds.length > desiredRooms; i--) {
          const r = nextSeeds[i];
          if (isPlaceholderTeamName(r.homeTeam) && isPlaceholderTeamName(r.awayTeam)) {
            nextSeeds.splice(i, 1);
          }
        }
      }

      const modeSwitchMsg = `The Mode has been switched into ${modeShortLabel(nextFormat)} Mode.`;
      if (formatChanged) {
        // Kick excess player slots (e.g. P2 in 2v2 -> 1v1) with clear notice while P1 remains in the arena!
        for (const rt of roomsRef.current.values()) {
          rt.host.kickExtraSlotsForMode(nextFormat, modeSwitchMsg);
          setMatchMode(rt.match, nextFormat);
          setTargetScore(rt.match, nextTarget);
          rt.host.updateLobbyMeta(nextFormat, rt.teamNames, rt.match.phase, {
            waitingForOpponent: rt.waitingForOpponent,
            roomLabel: rt.label,
            allowPlayerPause: true,
            tournamentStarted: tournamentStatusRef.current === 'STARTED',
            tournamentCountdown: tournamentCountdownRef.current,
          });
        }
      }

      const structureChanged =
        formatChanged ||
        nextSeeds.length !== prevSeeds.length ||
        nextSeeds.some(
          (r, i) =>
            !prevSeeds[i] ||
            r.mode !== prevSeeds[i].mode ||
            r.targetScore !== prevSeeds[i].targetScore,
        );

      if (placersAutoModeRef.current && nextSeeds.length !== prevSeeds.length) {
        nextPlacers = computeAutoTopPlacers(nextSeeds);
        topPlacersCountRef.current = nextPlacers;
        setTopPlacersCount(nextPlacers);
        setTopPlacersInput(String(nextPlacers));
      }

      if (structureChanged || nextPlacers !== prevPlacers) {
        seedRoomsRef.current = nextSeeds;
        setSeedRooms(nextSeeds);
        if (!hasProgress) {
          const rebuilt = buildDynamicBracket(nextSeeds, nextPlacers);
          bracketRef.current = rebuilt;
          setBracket(rebuilt);
          for (const rt of roomsRef.current.values()) {
            setMatchMode(rt.match, nextFormat);
            setTargetScore(rt.match, nextTarget);
          }
        } else {
          const updatedBracket = syncPlacementMatchesLive(
            bracketRef.current.map((bm) => ({
              ...bm,
              mode: nextFormat,
              targetScore: nextTarget,
            })),
            nextSeeds,
            nextPlacers,
          );
          bracketRef.current = updatedBracket;
          setBracket(updatedBracket);
          for (const rt of roomsRef.current.values()) {
            setTargetScore(rt.match, nextTarget);
          }
        }
        metaVersionRef.current += 1;
      }

      const st = buildCurrentSavedState();
      st.eventMeta = cleaned;
      st.targetScore = nextTarget;
      st.topPlacersCount = nextPlacers;
      st.placersAutoMode = placersAutoModeRef.current;
      st.breakdownRequiredAttackers = nextAtk;
      st.seedRooms = seedRoomsRef.current;
      st.bracket = bracketRef.current;
      lastSelfBroadcastAtRef.current = Date.now();
      const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
      tournamentSlotsRef.current = updatedBundle.slots;
      setTournamentSlots(updatedBundle.slots);
      st.availableTournaments = buildPublicTournamentSummaries(
        updatedBundle.slots,
        activeSlotIdRef.current,
      );
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
      setRoomsFullNotice(null);
      setEventModalOpen(false);
    },
    [buildCurrentSavedState, draftBracketType, draftBreakdownAttackers, draftPlacersInput, draftRoomCount, draftRule, draftScore, tournamentId],
  );

  const handleSaveEventMeta = useCallback(
    (nextMeta: TournamentEventSchedule) => {
      if (editingTournamentGameType === 'mazebot') {
        const cleanedMaze: MazeTournamentConfig = {
          ...draftMazeConfig,
          seed: draftMazeConfig.seed.trim().toUpperCase().slice(0, 24) || generateMazeSeed(),
          sensorRangeCm: Math.max(80, Math.min(150, Math.round(draftMazeConfig.sensorRangeCm || 110))),
          visionMode: resolveMazeVisionMode(draftMazeConfig),
          targetPlayers: resolveMazeTargetPlayers(draftMazeConfig),
        };
        const cleanedMeta: TournamentEventSchedule = {
          ...nextMeta,
          eventName: nextMeta.eventName.trim().slice(0, 40) || 'Tournament 1',
          eventDate: nextMeta.eventDate || getDefaultTournamentEventMeta().eventDate,
          startTime: nextMeta.startTime || '09:00',
          endTime: nextMeta.endTime || '11:00',
          gameType: 'mazebot',
          mazeConfig: cleanedMaze,
        };
        eventMetaRef.current = cleanedMeta;
        setEventMeta(cleanedMeta);
        controlPolicyRef.current = draftControlPolicy;
        setControlPolicy(draftControlPolicy);
        const st = buildCurrentSavedState();
        st.eventMeta = cleanedMeta;
        st.controlPolicy = draftControlPolicy;
        lastSelfBroadcastAtRef.current = Date.now();
        const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
        const patched = persistSlotGameMetadata(
          activeSlotIdRef.current,
          updatedBundle.slots,
          st,
          'mazebot',
          cleanedMaze,
        );
        tournamentSlotsRef.current = patched.slots;
        setTournamentSlots(patched.slots);
        mgmtHubServerRef.current?.broadcastState(patched.nextState);
        setEventModalOpen(false);
        return;
      }
      const prevFormat: GameMode = eventMetaRef.current.format ?? seedRoomsRef.current[0]?.mode ?? '2v2-cpu';
      const nextFormat: GameMode = nextMeta.format ?? prevFormat;
      const nextTarget: number | null =
        draftRule === 'deathmatch'
          ? null
          : Math.max(1, Math.min(99, parseInt(draftScore, 10) || defaultRaceTargetForMode(nextFormat)));
      const formatChanged = nextFormat !== prevFormat;
      const ruleChanged = nextTarget !== targetScoreRef.current;
      if (formatChanged || ruleChanged) {
        const nextModeLabel = modeShortLabel(nextFormat);
        const ruleText = nextTarget === null ? 'Deathmatch (3:00)' : `First to ${nextTarget}`;
        setConfirmDialog({
          eyebrow: formatChanged ? 'Switch Tournament Mode' : 'Change Match Rule',
          title: formatChanged
            ? `Switch Tournament to ${nextModeLabel} Mode?`
            : `Switch Match Rule to ${ruleText}?`,
          message: formatChanged
            ? `Changing from ${modeShortLabel(prevFormat)} to ${nextModeLabel} will immediately update all active rooms. If downgrading (e.g. 2v2 → 1v1), Player 1 stays in the match and extra player controllers are disconnected with "The Mode has been switched into ${nextModeLabel} Mode." Proceed?`
            : `All tournament rooms will immediately switch to ${ruleText}. Do you want to proceed?`,
          confirmLabel: 'Proceed',
          tone: 'amber',
          onConfirm: () => executeSaveEventMeta(nextMeta),
        });
        return;
      }
      executeSaveEventMeta(nextMeta);
    },
    [draftRule, draftScore, executeSaveEventMeta],
  );

  const applySwitchedTournamentState = useCallback(
    (nextSlotId: string, nextSlots: SavedTournamentSlot[], nextState: SavedTournamentState) => {
      // Tear down old live room hosts cleanly so zero stale rooms carry over
      for (const rt of roomsRef.current.values()) {
        if (rt.autoStartTimer !== null) {
          window.clearTimeout(rt.autoStartTimer);
          rt.autoStartTimer = null;
        }
        rt.host.destroy({ silent: true });
      }
      roomsRef.current.clear();
      savedLiveSnapshotsRef.current = nextState.liveRoomSnapshotsByMatchId
        ? { ...nextState.liveRoomSnapshotsByMatchId }
        : {};

      activeSlotIdRef.current = nextSlotId;
      tournamentSlotsRef.current = nextSlots;
      const nextCreated = Boolean(nextState.tournamentCreated && nextSlots.length > 0);
      tournamentCreatedRef.current = nextCreated;
      setTournamentCreated(nextCreated);
      setActiveSlotId(nextSlotId);
      setRoomsPanelTab('active');
      setTournamentSlots(nextSlots);
      setRoomsFullNotice(null);
      setBracketMatchModalId(null);
      setSlotActionModal(null);
      setDragTeamState(null);
      setClickMoveSource(null);
      setPickSwitchTarget(null);

      const nextStatus: TournamentStartStatus =
        nextState.tournamentStatus === 'COUNTDOWN'
          ? 'STARTED'
          : (nextState.tournamentStatus ?? 'STANDBY');
      const nextMeta = nextState.eventMeta ?? getDefaultTournamentEventMeta();
      const nextVis = nextState.visibility ?? { ...DEFAULT_TOURNAMENT_VISIBILITY };
      const nextLocked = Boolean(nextState.tournamentLocked);

      const reconciledSwitchedBracket = reconcileBracketFinishedMatches(nextState.bracket).bracket;
      tournamentStatusRef.current = nextStatus;
      tournamentCountdownRef.current = null;
      seedRoomsRef.current = nextState.seedRooms;
      bracketRef.current = reconciledSwitchedBracket;
      targetScoreRef.current = nextState.targetScore;
      const nextPlacers = nextState.topPlacersCount ?? DEFAULT_TOP_PLACERS;
      topPlacersCountRef.current = nextPlacers;
      setTopPlacersCount(nextPlacers);
      setTopPlacersInput(String(nextPlacers));
      const nextAutoMode = nextState.placersAutoMode !== false;
      placersAutoModeRef.current = nextAutoMode;
      setPlacersAutoMode(nextAutoMode);
      const nextFormat = nextMeta.format ?? nextState.seedRooms[0]?.mode ?? '2v2-cpu';
      const nextBrkEnabled = nextState.breakdownEnabled !== false;
      const nextBrkPct = nextState.breakdownChancePct ?? defaultBreakdownPctForMode(nextFormat);
      const nextBrkAtk = Math.max(
        1,
        Math.min(
          maxBreakdownAttackersForMode(nextFormat),
          nextState.breakdownRequiredAttackers ?? defaultBreakdownAttackersForMode(nextFormat),
        ),
      );
      breakdownEnabledRef.current = nextBrkEnabled;
      setBreakdownEnabled(nextBrkEnabled);
      breakdownChancePctRef.current = nextBrkPct;
      setBreakdownChancePct(nextBrkPct);
      setBreakdownChanceInput(String(nextBrkPct));
      breakdownRequiredAttackersRef.current = nextBrkAtk;
      setBreakdownRequiredAttackers(nextBrkAtk);
      const nextPolicy: TournamentControlPolicy = nextState.controlPolicy ?? 'any';
      controlPolicyRef.current = nextPolicy;
      setControlPolicy(nextPolicy);
      lastModeForBreakdownRef.current = nextFormat;
      eventMetaRef.current = nextMeta;
      tournamentLockedRef.current = nextLocked;
      visibilityRef.current = nextVis;
      if (typeof nextState.disconnectAllEpoch === 'number') {
        disconnectAllEpochRef.current = Math.max(
          disconnectAllEpochRef.current,
          nextState.disconnectAllEpoch,
        );
        disconnectAllReasonRef.current = nextState.disconnectAllReason;
      deletedRoomNoticeRef.current = nextState.deletedRoomNotice;
      }
      if (Array.isArray(nextState.archivedTournaments)) {
        archivedTournamentsRef.current = nextState.archivedTournaments;
        setArchivedTournaments(nextState.archivedTournaments);
      }

      setTournamentStatus(nextStatus);
      setTournamentCountdown(null);
      setSeedRooms(nextState.seedRooms);
      setBracket(reconciledSwitchedBracket);
      setTargetScoreState(nextState.targetScore);
      setEventMeta(nextMeta);
      setTournamentLocked(nextLocked);
      setVisibility(nextVis);
      setWalkoverRoomId(null);
      metaVersionRef.current += 1;

      lastSelfBroadcastAtRef.current = Date.now();
      const broadcastPayload: SavedTournamentState = {
        ...nextState,
        syncedSlots: nextSlots,
        syncSourceId: syncSourceIdRef.current,
        availableTournaments: buildPublicTournamentSummaries(nextSlots, nextSlotId),
        updatedAt: Date.now(),
      };
      mgmtHubServerRef.current?.broadcastState(broadcastPayload);
    },
    [],
  );

  const persistSlotGameMetadata = useCallback(
    (
      targetSlotId: string,
      slots: SavedTournamentSlot[],
      state: SavedTournamentState,
      gameType: TournamentGameType,
      mazeConfig?: MazeTournamentConfig,
    ): { slots: SavedTournamentSlot[]; nextState: SavedTournamentState } => {
      const patchedMeta: TournamentEventSchedule = {
        ...(state.eventMeta ?? getDefaultTournamentEventMeta()),
        gameType,
        ...(gameType === 'mazebot' && mazeConfig ? { mazeConfig } : { mazeConfig: undefined }),
      };
      const patchedSlots = slots.map((s) =>
        s.id === targetSlotId
          ? {
              ...s,
              gameType,
              mazeConfig: gameType === 'mazebot' ? mazeConfig : undefined,
              eventMeta: patchedMeta,
              updatedAt: Date.now(),
            }
          : s,
      );
      const patchedSummaries = buildPublicTournamentSummaries(patchedSlots, targetSlotId).map((sum) => {
        const matchSlot = patchedSlots.find((s) => s.id === sum.id);
        const sg: TournamentGameType = matchSlot?.gameType ?? matchSlot?.eventMeta.gameType ?? 'soccer';
        const sm: MazeTournamentConfig | undefined =
          sg === 'mazebot' ? (matchSlot?.mazeConfig ?? matchSlot?.eventMeta.mazeConfig) : undefined;
        return {
          ...sum,
          gameType: sg,
          ...(sm ? { mazeConfig: sm } : {}),
          eventMeta: matchSlot?.eventMeta ?? sum.eventMeta,
        };
      });
      const nextState: SavedTournamentState = {
        ...state,
        eventMeta: patchedMeta,
        activeSlotId: targetSlotId,
        availableTournaments: patchedSummaries,
        syncedSlots: patchedSlots,
        syncSourceId: syncSourceIdRef.current,
        updatedAt: Date.now(),
      };
      try {
        localStorage.setItem(
          TOURNAMENTS_LIST_STORAGE_KEY,
          JSON.stringify({ activeTournamentId: targetSlotId, slots: patchedSlots }),
        );
      } catch {
        // ignore storage errors
      }
      saveAndBroadcastTournamentState(nextState, tournamentId);
      return { slots: patchedSlots, nextState };
    },
    [tournamentId],
  );

  const handleUpdateActiveMazeConfig = useCallback(
    (nextMazeConfig: MazeTournamentConfig, nextControlPolicy?: TournamentControlPolicy) => {
      const cleanedMeta: TournamentEventSchedule = {
        ...eventMetaRef.current,
        gameType: 'mazebot',
        mazeConfig: nextMazeConfig,
      };
      eventMetaRef.current = cleanedMeta;
      setEventMeta(cleanedMeta);
      if (nextControlPolicy) {
        controlPolicyRef.current = nextControlPolicy;
        setControlPolicy(nextControlPolicy);
      }
      const st = buildCurrentSavedState();
      st.eventMeta = cleanedMeta;
      if (nextControlPolicy) st.controlPolicy = nextControlPolicy;
      lastSelfBroadcastAtRef.current = Date.now();
      const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
      const patched = persistSlotGameMetadata(
        activeSlotIdRef.current,
        updatedBundle.slots,
        st,
        'mazebot',
        nextMazeConfig,
      );
      tournamentSlotsRef.current = patched.slots;
      setTournamentSlots(patched.slots);
      mgmtHubServerRef.current?.broadcastState(patched.nextState);
    },
    [buildCurrentSavedState, persistSlotGameMetadata],
  );

  const handleOpenCreateTournament = useCallback(() => {
    const base = getDefaultTournamentEventMeta();
    const defaultFmt: GameMode = eventMetaRef.current.format ?? '2v2-cpu';
    setNewTournamentDraft({
      eventName: `Tournament ${tournamentSlots.length + 1}`,
      eventDate: eventMetaRef.current.eventDate || base.eventDate,
      startTime: tournamentSlots.length === 0 ? '09:00' : '13:00',
      endTime: tournamentSlots.length === 0 ? '11:00' : '15:00',
      format: defaultFmt,
    });
    setNewTournamentGameType('soccer');
    setNewMazeConfig(createDefaultMazeConfig());
    setNewTournamentRule('score');
    setNewTournamentScore(String(defaultRaceTargetForMode(defaultFmt)));
    setNewTournamentRooms(4);
    setNewTournamentRoomsInput('4');
    setNewTournamentBreakdownAttackers(defaultBreakdownAttackersForMode(defaultFmt));
    setNewTournamentControlPolicy('any');
    setNewTournamentBracketType('placement');
    setCreateModalStep(IS_SOCCER_ONLY ? 'setup' : 'choose');
    setSwitcherTab('create');
    setSwitcherModalOpen(true);
  }, [tournamentSlots.length]);

  const handleCreateNewTournament = useCallback(() => {
    const curState = buildCurrentSavedState();
    const gameType = IS_SOCCER_ONLY ? 'soccer' : newTournamentGameType;
    const fmt: GameMode = gameType === 'sumo' ? '2p-1v1' : (newTournamentDraft.format ?? '2v2-cpu');
    const parsedScore = Math.max(
      1,
      Math.min(99, parseInt(newTournamentScore, 10) || (gameType === 'sumo' ? 2 : defaultRaceTargetForMode(fmt))),
    );
    const chosenTarget: number | null =
      gameType === 'sumo' ? parsedScore : newTournamentRule === 'deathmatch' ? null : parsedScore;
    const cleanedMaze: MazeTournamentConfig | undefined =
      gameType === 'mazebot'
        ? {
            ...newMazeConfig,
            seed: newMazeConfig.seed.trim().toUpperCase().slice(0, 24) || generateMazeSeed(),
            sensorRangeCm: Math.max(80, Math.min(150, Math.round(newMazeConfig.sensorRangeCm || 110))),
            visionMode: resolveMazeVisionMode(newMazeConfig),
            targetPlayers: resolveMazeTargetPlayers(newMazeConfig),
          }
        : undefined;
    const res = createNewTournamentSlot(
      {
        ...newTournamentDraft,
        format: fmt,
        gameType,
        ...(cleanedMaze ? { mazeConfig: cleanedMaze } : {}),
      },
      activeSlotIdRef.current,
      curState,
      tournamentId,
      {
        targetScore: chosenTarget,
        topPlacersCount:
          (gameType === 'soccer' || gameType === 'sumo') &&
          newTournamentBracketType === 'single-elimination'
            ? 2
            : undefined,
        placersAutoMode:
          gameType === 'mazebot' || newTournamentBracketType !== 'single-elimination',
        initialRoomCount: gameType === 'soccer' || gameType === 'sumo' ? newTournamentRooms : 0,
        breakdownEnabled: gameType !== 'sumo',
        breakdownChancePct: gameType === 'sumo' ? 0 : defaultBreakdownPctForMode(fmt),
        breakdownRequiredAttackers: Math.max(
          1,
          Math.min(maxBreakdownAttackersForMode(fmt), newTournamentBreakdownAttackers),
        ),
        controlPolicy: newTournamentControlPolicy,
      },
    );
    if (gameType === 'mazebot' && cleanedMaze) {
      const initialSnap = createInitialMazeSnapshot(
        res.activeTournamentId,
        {
          ...newTournamentDraft,
          gameType: 'mazebot',
          mazeConfig: cleanedMaze,
        },
        cleanedMaze,
        newTournamentControlPolicy,
      );
      saveMazeTournamentSnapshot(initialSnap);
    }
    const patched = persistSlotGameMetadata(
      res.activeTournamentId,
      res.slots,
      res.nextState,
      gameType,
      cleanedMaze,
    );
    applySwitchedTournamentState(res.activeTournamentId, patched.slots, patched.nextState);
    setGlobalScoreInput(String(chosenTarget ?? defaultRaceTargetForMode(fmt)));
    setBracketCategoryFilter('all');
    setSwitcherModalOpen(false);
  }, [
    applySwitchedTournamentState,
    buildCurrentSavedState,
    newMazeConfig,
    newTournamentBracketType,
    newTournamentBreakdownAttackers,
    newTournamentControlPolicy,
    newTournamentDraft,
    newTournamentGameType,
    newTournamentRooms,
    newTournamentRule,
    newTournamentScore,
    persistSlotGameMetadata,
    tournamentId,
  ]);

  const handleSwitchTournament = useCallback(
    (targetSlotId: string) => {
      if (targetSlotId === activeSlotIdRef.current) {
        setSwitcherModalOpen(false);
        return;
      }
      const curState = buildCurrentSavedState();
      const res = switchActiveTournament(
        targetSlotId,
        activeSlotIdRef.current,
        curState,
        tournamentId,
      );
      if (!res) return;
      applySwitchedTournamentState(res.activeTournamentId, res.slots, res.nextState);
      const switchedSlot = res.slots.find((s) => s.id === res.activeTournamentId);
      if (
        switchedSlot &&
        switchedSlot.playerActive === false &&
        switchedSlot.tournamentStatus !== 'FINISHED'
      ) {
        lastPromptedInactiveSlotRef.current = res.activeTournamentId;
        setActivatePromptOpen(true);
        setActivatePromptMinimized(false);
      } else {
        setActivatePromptOpen(false);
        setActivatePromptMinimized(false);
      }
      setSwitcherModalOpen(false);
    },
    [applySwitchedTournamentState, buildCurrentSavedState, tournamentId],
  );

  const handleDeleteTournamentSlot = useCallback(
    (slot: SavedTournamentSlot) => {
      const isOnlySlot = tournamentSlots.length <= 1;
      setConfirmDialog({
        eyebrow: 'Delete Tournament',
        title: `Delete "${slot.eventMeta.eventName}"?`,
        message: isOnlySlot
          ? `This will permanently remove "${slot.eventMeta.eventName}" and its ${slot.seedRooms.length} room${slot.seedRooms.length === 1 ? '' : 's'}, then reset to a fresh empty Tournament 1.`
          : `This will permanently remove "${slot.eventMeta.eventName}" and its ${slot.seedRooms.length} room${slot.seedRooms.length === 1 ? '' : 's'}. This action cannot be undone.`,
        confirmLabel: 'Delete Tournament',
        tone: 'danger',
        onConfirm: () => {
          setOpenSlotMenuId(null);
          const curState = buildCurrentSavedState();
          const res = deleteTournamentSlot(
            slot.id,
            activeSlotIdRef.current,
            curState,
            tournamentId,
          );
          if (!res) return;
          deleteMazeTournamentSnapshot(slot.id);
          removeMazeTournamentFromRelay(slot.id);
          if (slot.id === activeSlotIdRef.current) {
            const deleteMsg = `Tournament "${slot.eventMeta.eventName}" has been deleted by Management.`;
            const hostsToDestroy: ArenaWirelessHost[] = [];
            for (const rt of roomsRef.current.values()) {
              if (rt.autoStartTimer !== null) {
                window.clearTimeout(rt.autoStartTimer);
                rt.autoStartTimer = null;
              }
              rt.host.notifyRoomDeleted(deleteMsg);
              hostsToDestroy.push(rt.host);
            }
            roomsRef.current.clear();
            if (hostsToDestroy.length > 0) {
              window.setTimeout(() => {
                for (const h of hostsToDestroy) {
                  h.destroy();
                }
              }, 180);
            }
            applySwitchedTournamentState(res.activeTournamentId, res.slots, res.nextState);
          } else {
            tournamentSlotsRef.current = res.slots;
            setTournamentSlots(res.slots);
            if (Array.isArray(res.nextState.archivedTournaments)) {
              archivedTournamentsRef.current = res.nextState.archivedTournaments;
              setArchivedTournaments(res.nextState.archivedTournaments);
            }
            lastSelfBroadcastAtRef.current = Date.now();
            mgmtHubServerRef.current?.broadcastState(res.nextState);
          }
        },
      });
    },
    [applySwitchedTournamentState, buildCurrentSavedState, tournamentId, tournamentSlots.length],
  );

  // Keep MazeBot snapshot storage in sync with Management's saved list (auto-prune deleted orphans).
  useEffect(() => {
    if (tournamentSlots.length === 0) return;
    const validMazeIds = tournamentSlots
      .filter((s) => (s.gameType ?? s.eventMeta.gameType) === 'mazebot')
      .map((s) => s.id);
    pruneMazeTournamentSnapshots(validMazeIds);
  }, [tournamentSlots]);

  const toggleGlobalVisibility = useCallback(
    (key: keyof TournamentVisibilitySettings) => {
      const next: TournamentVisibilitySettings = {
        ...visibilityRef.current,
        [key]: !visibilityRef.current[key],
      };
      visibilityRef.current = next;
      setVisibility(next);
      const st = buildCurrentSavedState();
      st.visibility = next;
      lastSelfBroadcastAtRef.current = Date.now();
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
    },
    [buildCurrentSavedState, tournamentId],
  );

  const clearTournamentCountdownTimers = useCallback(() => {
    for (const id of tournamentCountdownTimersRef.current) {
      window.clearTimeout(id);
    }
    tournamentCountdownTimersRef.current = [];
    tournamentCountdownEndAtRef.current = null;
    tournamentCountdownFinishFnRef.current = null;
  }, []);

  const handlePauseTournament = useCallback(() => {
    clearTournamentCountdownTimers();
    tournamentStatusRef.current = 'PAUSED';
    tournamentCountdownRef.current = null;
    setTournamentStatus('PAUSED');
    setTournamentCountdown(null);

    for (const rt of roomsRef.current.values()) {
      if (rt.autoStartTimer !== null) {
        window.clearTimeout(rt.autoStartTimer);
        rt.autoStartTimer = null;
      }
      rt.autoStartAt = null;
      if (rt.match.phase !== 'GAME_OVER') {
        if (rt.match.phase !== 'PAUSED') {
          rt.prePausePhase = rt.match.phase;
        }
        rt.match.phase = 'PAUSED';
        rt.lastLobbyPhase = 'PAUSED';
        for (const r of rt.match.robots) {
          r.vx = 0;
          r.vz = 0;
          r.omega = 0;
          r.pwmLeft = 0;
          r.pwmRight = 0;
        }
      }
      rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
        waitingForOpponent: rt.waitingForOpponent,
        roomLabel: rt.label,
        allowPlayerPause: true,
        tournamentStarted: false,
        tournamentCountdown: null,
      });
      const matchNode = bracketRef.current.find((bm) => bm.id === rt.matchId);
      rt.lastBroadcastAt = performance.now();
      if (rt.host.getTotalConnectionCount() > 0) {
        rt.host.broadcastSpectatorFrame(buildSnapshot(rt, matchNode));
      }
    }

    // Sync any live scores into bracketRef before persisting pause snapshot
    const pausedBracket = bracketRef.current.map((bm) => {
      if (bm.roomId === null || bm.status === 'FINISHED') return bm;
      const rt = roomsRef.current.get(bm.roomId);
      if (!rt || rt.byeAiActive) return bm;
      if (bm.scoreHome !== rt.match.scoreHome || bm.scoreAway !== rt.match.scoreAway) {
        return { ...bm, scoreHome: rt.match.scoreHome, scoreAway: rt.match.scoreAway };
      }
      return bm;
    });
    bracketRef.current = pausedBracket;
    setBracket(pausedBracket);

    metaVersionRef.current += 1;
    const st = buildCurrentSavedState();
    st.tournamentStatus = 'PAUSED';
    st.tournamentCountdown = null;
    st.bracket = pausedBracket;
    const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
    tournamentSlotsRef.current = updatedBundle.slots;
    setTournamentSlots(updatedBundle.slots);
    st.syncedSlots = updatedBundle.slots;
    st.availableTournaments = buildPublicTournamentSummaries(
      updatedBundle.slots,
      activeSlotIdRef.current,
    );
    lastSelfBroadcastAtRef.current = Date.now();
    mgmtHubServerRef.current?.broadcastState(st);
    saveAndBroadcastTournamentState(st, tournamentId);
  }, [buildCurrentSavedState, clearTournamentCountdownTimers, tournamentId]);

  const handleResumeTournament = useCallback(() => {
    unlockAudio();
    clearTournamentCountdownTimers();
    tournamentStatusRef.current = 'STARTED';
    tournamentCountdownRef.current = null;
    setTournamentStatus('STARTED');
    setTournamentCountdown(null);

    for (const rt of roomsRef.current.values()) {
      if (rt.match.phase === 'PAUSED') {
        // NEVER reset scoreHome, scoreAway, or matchTimeRemaining on resume!
        const nextPhase: MatchPhase =
          rt.prePausePhase === 'PLAYING'
            ? 'PLAYING'
            : rt.prePausePhase === 'COUNTDOWN'
              ? 'COUNTDOWN'
              : rt.prePausePhase === 'READY'
                ? 'READY'
                : 'PLAYING';
        rt.match.phase = nextPhase;
        if (nextPhase === 'COUNTDOWN') {
          rt.match.countdownTimer = Math.max(1, rt.match.countdownTimer || 3);
        }
        for (const r of rt.match.robots) {
          r.vx = 0;
          r.vz = 0;
          r.omega = 0;
          r.pwmLeft = 0;
          r.pwmRight = 0;
        }
        rt.prePausePhase = null;
        rt.lastLobbyPhase = rt.match.phase;
      }
      rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
        waitingForOpponent: rt.waitingForOpponent,
        roomLabel: rt.label,
        allowPlayerPause: true,
        tournamentStarted: true,
        tournamentCountdown: null,
      });
      const matchNode = bracketRef.current.find((bm) => bm.id === rt.matchId);
      rt.lastBroadcastAt = performance.now();
      if (rt.host.getTotalConnectionCount() > 0) {
        rt.host.broadcastSpectatorFrame(buildSnapshot(rt, matchNode));
      }
    }

    metaVersionRef.current += 1;
    const st = buildCurrentSavedState();
    st.tournamentStatus = 'STARTED';
    st.tournamentCountdown = null;
    const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
    tournamentSlotsRef.current = updatedBundle.slots;
    setTournamentSlots(updatedBundle.slots);
    st.syncedSlots = updatedBundle.slots;
    st.availableTournaments = buildPublicTournamentSummaries(
      updatedBundle.slots,
      activeSlotIdRef.current,
    );
    lastSelfBroadcastAtRef.current = Date.now();
    mgmtHubServerRef.current?.broadcastState(st);
    saveAndBroadcastTournamentState(st, tournamentId);
  }, [buildCurrentSavedState, clearTournamentCountdownTimers, tournamentId]);

  const executeRestartTournament = useCallback(() => {
    clearTournamentCountdownTimers();
    for (const timerId of spectatorTransferTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    spectatorTransferTimersRef.current.clear();
    tournamentStatusRef.current = 'STANDBY';
    tournamentCountdownRef.current = null;
    tournamentLockedRef.current = false;
    setTournamentStatus('STANDBY');
    setTournamentCountdown(null);
    setTournamentLocked(false);

    const freshBracket = buildDynamicBracket(seedRoomsRef.current, topPlacersCountRef.current);
    savedLiveSnapshotsRef.current = {};
    bracketRef.current = freshBracket;
    setBracket(freshBracket);
    setWalkoverRoomId(null);

    for (const rt of roomsRef.current.values()) {
      if (rt.autoStartTimer !== null) {
        window.clearTimeout(rt.autoStartTimer);
        rt.autoStartTimer = null;
      }
      rt.autoStartAt = null;
      rt.finishedReported = false;
      rt.byeAiActive = false;
      rt.prePausePhase = null;
      rt.countdownHomeHadPlayers = false;
      rt.countdownAwayHadPlayers = false;
      rt.awaitingNewSideFirstConnect = null;
      resetFullMatch(rt.match);
      rt.match.phase = 'READY';
      rt.lastLobbyPhase = 'READY';
      for (const s of ALL_SLOTS) rt.relayedReadySlots[s] = false;
      for (const r of rt.match.robots) r.isReady = false;
      rt.host.resetReadyStates();
      rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, 'READY', {
        waitingForOpponent: rt.waitingForOpponent,
        roomLabel: rt.label,
        allowPlayerPause: true,
        tournamentStarted: false,
        tournamentCountdown: null,
      });
      const matchNode = freshBracket.find((bm) => bm.id === rt.matchId);
      rt.lastBroadcastAt = performance.now();
      if (rt.host.getTotalConnectionCount() > 0) {
        rt.host.broadcastSpectatorFrame(buildSnapshot(rt, matchNode));
      }
    }

    metaVersionRef.current += 1;
    const st = buildCurrentSavedState();
    st.tournamentStatus = 'STANDBY';
    st.tournamentCountdown = null;
    st.tournamentLocked = false;
    st.bracket = freshBracket;
    lastSelfBroadcastAtRef.current = Date.now();
    mgmtHubServerRef.current?.broadcastState(st);
    saveAndBroadcastTournamentState(st, tournamentId);
  }, [buildCurrentSavedState, clearTournamentCountdownTimers, tournamentId]);

  const handleRestartTournament = useCallback(() => {
    setConfirmDialog({
      eyebrow: 'Restart Tournament',
      title: 'Restart Tournament from 0 – 0?',
      message:
        'This will reset ALL live and finished match scores, timers, and bracket advancements back to 0 – 0 and return the tournament to STANDBY. Registered teams stay in Round 1.',
      confirmLabel: 'Yes, Restart to 0',
      tone: 'danger',
      onConfirm: executeRestartTournament,
    });
  }, [executeRestartTournament]);

  const toggleArchivePublicVisibility = useCallback(
    (archiveId: string) => {
      const next = archivedTournamentsRef.current.map((rec) =>
        rec.id === archiveId ? { ...rec, visibleToPublic: !rec.visibleToPublic } : rec,
      );
      archivedTournamentsRef.current = next;
      setArchivedTournaments(next);
      const st = buildCurrentSavedState();
      st.archivedTournaments = next;
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
    },
    [buildCurrentSavedState, tournamentId],
  );

  const handleDeleteArchivedTournament = useCallback(
    (rec: ArchivedTournamentRecord) => {
      const name = rec.eventName || rec.label || 'Tournament';
      setConfirmDialog({
        eyebrow: 'Management Only · Delete History',
        title: `Delete "${name}" from Previous Tournaments?`,
        message: `This will permanently delete "${name}" (Champion: ${rec.championName || '—'}) from Previous Tournaments for Management, Players, and Spectators. This cannot be undone.`,
        confirmLabel: 'Delete Permanently',
        tone: 'danger',
        onConfirm: () => {
          const next = archivedTournamentsRef.current.filter((item) => item.id !== rec.id);
          archivedTournamentsRef.current = next;
          setArchivedTournaments(next);
          setSelectedArchiveId((prev) => (prev === rec.id ? null : prev));
          const st = buildCurrentSavedState();
          st.archivedTournaments = next;
          lastSelfBroadcastAtRef.current = Date.now();
          mgmtHubServerRef.current?.broadcastState(st);
          saveAndBroadcastTournamentState(st, tournamentId);
        },
      });
    },
    [buildCurrentSavedState, tournamentId],
  );

  const syncTournamentGateToAllRooms = useCallback(
    (started: boolean, countdown: 3 | 2 | 1 | 0 | null) => {
      for (const rt of roomsRef.current.values()) {
        rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
          waitingForOpponent: rt.waitingForOpponent,
          roomLabel: rt.label,
          allowPlayerPause: true,
          tournamentStarted: started,
          tournamentCountdown: countdown,
        });
      }
    },
    [],
  );

  const handleStartTournament = useCallback(() => {
    if (tournamentStatusRef.current === 'COUNTDOWN') return;
    unlockAudio();
    clearTournamentCountdownTimers();

    // Auto-lock joining once the tournament starts (Management can still manually unlock)
    if (!tournamentLockedRef.current) {
      tournamentLockedRef.current = true;
      setTournamentLocked(true);
    }

    // Clear stale ready flags on human slots; keep CPU-filled slots auto-ready!
    for (const rt of roomsRef.current.values()) {
      rt.host.resetReadyStates();
      for (const s of ALL_SLOTS) rt.relayedReadySlots[s] = false;
      for (const r of rt.match.robots) {
        const isHuman = Boolean(rt.status?.connectedSlots[r.slot] || rt.relayedConnectedSlots[r.slot]);
        r.isReady = !isHuman && Boolean(rt.cpuFilledSlots[r.slot]);
      }
    }

    const pushTick = (
      status: TournamentStartStatus,
      cd: 3 | 2 | 1 | 0 | null,
    ) => {
      tournamentStatusRef.current = status;
      tournamentCountdownRef.current = cd;
      setTournamentStatus(status);
      setTournamentCountdown(cd);
      syncTournamentGateToAllRooms(status === 'STARTED', cd);
      const st = buildCurrentSavedState();
      st.tournamentStatus = status;
      st.tournamentCountdown = cd;
      st.tournamentLocked = tournamentLockedRef.current;
      if ((status === 'COUNTDOWN' && cd === 3) || (status === 'STARTED' && cd === 0)) {
        const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
        tournamentSlotsRef.current = updatedBundle.slots;
        setTournamentSlots(updatedBundle.slots);
        st.availableTournaments = buildPublicTournamentSummaries(
          updatedBundle.slots,
          activeSlotIdRef.current,
        );
        st.syncedSlots = updatedBundle.slots;
      }
      lastSelfBroadcastAtRef.current = Date.now();
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
    };

    const completeCountdown = () => {
      if (tournamentCountdownEndAtRef.current === null) return;
      tournamentCountdownEndAtRef.current = null;
      tournamentCountdownFinishFnRef.current = null;
      pushTick('STARTED', 0);
      playWhistleStart();
      for (const rt of roomsRef.current.values()) {
        scheduleAutoStartIfReadyRef.current(rt);
      }
      tournamentCountdownTimersRef.current.push(
        window.setTimeout(() => {
          if (tournamentStatusRef.current === 'STARTED' && tournamentCountdownRef.current === 0) {
            pushTick('STARTED', null);
          }
        }, 1800),
      );
    };

    // Launch immediately into STARTED (no redundant 3-2-1 pre-countdown; each room runs the Tekken intro -> FIGHT!)
    tournamentCountdownEndAtRef.current = performance.now();
    tournamentCountdownFinishFnRef.current = completeCountdown;
    completeCountdown();
  }, [
    buildCurrentSavedState,
    clearTournamentCountdownTimers,
    syncTournamentGateToAllRooms,
    tournamentId,
  ]);

  const handleOpenCurrentExport = useCallback(() => {
    const report = buildTournamentReportData({
      eventMeta: eventMetaRef.current,
      bracket: bracketRef.current,
      topPlacersCount: topPlacersCountRef.current,
    });
    setExportModalTab('standings');
    setExportReportModalData(report);
  }, []);

  const handleOpenSlotExport = useCallback((slot: SavedTournamentSlot) => {
    const report = buildTournamentReportData({
      eventMeta: slot.eventMeta,
      bracket: slot.bracket,
      championName: slot.championName,
      topPlacersCount: slot.topPlacersCount ?? topPlacersCountRef.current,
    });
    setExportModalTab('standings');
    setExportReportModalData(report);
  }, []);

  const executeFinishTournament = useCallback(() => {
    clearTournamentCountdownTimers();
    for (const rt of roomsRef.current.values()) {
      if (rt.autoStartTimer !== null) {
        window.clearTimeout(rt.autoStartTimer);
        rt.autoStartTimer = null;
      }
      rt.autoStartAt = null;
      if (rt.match.phase === 'PLAYING' || rt.match.phase === 'COUNTDOWN') {
        rt.match.phase = 'PAUSED';
        rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
          waitingForOpponent: rt.waitingForOpponent,
          roomLabel: rt.label,
          allowPlayerPause: true,
        });
      }
    }

    tournamentStatusRef.current = 'FINISHED';
    tournamentCountdownRef.current = null;
    tournamentLockedRef.current = true;
    setTournamentStatus('FINISHED');
    setTournamentCountdown(null);
    setTournamentLocked(true);

    const baseState = buildCurrentSavedState();
    baseState.tournamentStatus = 'FINISHED';
    baseState.tournamentCountdown = null;
    baseState.tournamentLocked = true;

    const archivedState = archiveCurrentTournament(baseState, undefined, true);
    if (
      archivedState.archivedTournaments &&
      archivedState.archivedTournaments.length !== archivedTournamentsRef.current.length
    ) {
      archivedTournamentsRef.current = archivedState.archivedTournaments;
      setArchivedTournaments(archivedState.archivedTournaments);
    }

    const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, archivedState);
    tournamentSlotsRef.current = updatedBundle.slots;
    setTournamentSlots(updatedBundle.slots);
    archivedState.availableTournaments = buildPublicTournamentSummaries(
      updatedBundle.slots,
      activeSlotIdRef.current,
    );

    lastSelfBroadcastAtRef.current = Date.now();
    mgmtHubServerRef.current?.broadcastState(archivedState);
    saveAndBroadcastTournamentState(archivedState, tournamentId);

    const report = buildTournamentReportData({
      eventMeta: eventMetaRef.current,
      bracket: bracketRef.current,
      topPlacersCount: topPlacersCountRef.current,
    });
    setExportModalTab('standings');
    setExportReportModalData(report);
  }, [buildCurrentSavedState, clearTournamentCountdownTimers, tournamentId]);

  const handleFinishTournament = useCallback(() => {
    setConfirmDialog({
      eyebrow: 'Finish Tournament',
      title: `Finish "${eventMetaRef.current.eventName}"?`,
      message:
        'This will conclude the tournament, lock joining, archive the official standings into Previous Tournaments, and open the PDF / Excel / Docs export summary.',
      confirmLabel: 'Finish & Export',
      tone: 'amber',
      onConfirm: executeFinishTournament,
    });
  }, [executeFinishTournament]);

  const handleResetStandby = useCallback(() => {
    clearTournamentCountdownTimers();
    for (const rt of roomsRef.current.values()) {
      if (rt.autoStartTimer !== null) {
        window.clearTimeout(rt.autoStartTimer);
        rt.autoStartTimer = null;
      }
      resetFullMatch(rt.match);
      rt.match.phase = 'READY';
      rt.finishedReported = false;
      rt.finishedAt = null;
      rt.pendingSlotTransfers = undefined;
      rt.pendingTeamTransfers = undefined;
      rt.pendingChampionNotices = undefined;
      rt.lastLobbyPhase = 'READY';
      for (const r of rt.match.robots) {
        r.isReady = false;
        r.hidden =
          (r.team === 'home' && rt.teamNames.home === 'TBD') ||
          (r.team === 'away' && rt.teamNames.away === 'TBD');
      }
      rt.host.resetReadyStates();
      for (const s of ALL_SLOTS) rt.relayedReadySlots[s] = false;
      // Push immediate READY spectator frame so all connected PCs & Phone Controllers pop back to READY/Standby!
      const matchNode = bracketRef.current.find((bm) => bm.id === rt.matchId);
      rt.host.broadcastSpectatorFrame(buildSnapshot(rt, matchNode));
    }
    if (seedRoomsRef.current.length > 0) {
      const freshBracket = buildDynamicBracket(seedRoomsRef.current, topPlacersCountRef.current);
      bracketRef.current = freshBracket;
      setBracket(freshBracket);
    }
    tournamentStatusRef.current = 'STANDBY';
    tournamentCountdownRef.current = null;
    setTournamentStatus('STANDBY');
    setTournamentCountdown(null);
    syncTournamentGateToAllRooms(false, null);
    const st = buildCurrentSavedState();
    st.tournamentStatus = 'STANDBY';
    st.tournamentCountdown = null;
    mgmtHubServerRef.current?.broadcastState(st);
    saveAndBroadcastTournamentState(st, tournamentId);
  }, [
    buildCurrentSavedState,
    clearTournamentCountdownTimers,
    syncTournamentGateToAllRooms,
    tournamentId,
  ]);

  // Auto-reset tournament back to STANDBY whenever there are 0 rooms in the bracket!
  useEffect(() => {
    if (seedRooms.length === 0 && tournamentStatusRef.current !== 'STANDBY') {
      handleResetStandby();
    }
  }, [seedRooms.length, handleResetStandby]);

  useEffect(() => () => clearTournamentCountdownTimers(), [clearTournamentCountdownTimers]);

  // Auto-save rooms, bracket, live room codes, and win condition + broadcast to ALL connected PC Tournament Portals!
  useEffect(() => {
    const state = buildCurrentSavedState();
    state.seedRooms = seedRooms;
    state.bracket = reconcileBracketFinishedMatches(
      bracket,
      roomsRef.current,
      tournamentStatus === 'STANDBY' ? undefined : bracketRef.current,
    ).bracket;
    const hasActiveOrDoneMatch = state.bracket.some(
      (m) => !m.isBye && (m.status === 'LIVE' || m.status === 'FINISHED'),
    );
    state.tournamentStatus =
      tournamentStatus === 'STANDBY' &&
      (tournamentStatusRef.current !== 'STANDBY' || hasActiveOrDoneMatch)
        ? tournamentStatusRef.current !== 'STANDBY'
          ? tournamentStatusRef.current
          : state.bracket.every((m) => m.isBye || m.status === 'FINISHED')
            ? 'FINISHED'
            : 'STARTED'
        : tournamentStatus;
    state.targetScore = targetScoreState;
    state.archivedTournaments = archivedTournaments;
    state.visibility = visibility;
    state.eventMeta = eventMeta;
    state.tournamentLocked = tournamentLocked;
    const syncedBundle = upsertTournamentSlot(activeSlotIdRef.current, state);
    tournamentSlotsRef.current = syncedBundle.slots;
    setTournamentSlots(syncedBundle.slots);
    state.availableTournaments = buildPublicTournamentSummaries(
      syncedBundle.slots,
      activeSlotIdRef.current,
    );
    state.syncedSlots = syncedBundle.slots;
    mgmtHubServerRef.current?.broadcastState(state);
    if (skipNextBroadcastRef.current) {
      skipNextBroadcastRef.current = false;
      return;
    }
    lastSelfBroadcastAtRef.current = Date.now();
    saveAndBroadcastTournamentState(state, tournamentId);
  }, [
    seedRooms,
    bracket,
    tournamentStatus,
    targetScoreState,
    archivedTournaments,
    visibility,
    eventMeta,
    tournamentLocked,
    tournamentId,
    buildCurrentSavedState,
  ]);

  const applyRobotProfileToManagement = useCallback(
    (payload: {
      teamName: string;
      slot: PlayerSlot;
      bodyColor: string;
      armColor: string;
      playerName: string;
      clientId?: string;
    }) => {
      const targetTeam = payload.teamName.trim().toUpperCase();
      const targetCid = payload.clientId;
      if (!targetTeam && !targetCid) return;
      for (const rt of roomsRef.current.values()) {
        const bm = bracketRef.current.find((m) => m.id === rt.matchId);
        let isHome = false;
        let isAway = false;
        if (targetCid && bm && (bm.homeClientId === targetCid || bm.awayClientId === targetCid)) {
          isHome = bm.homeClientId === targetCid;
          isAway = bm.awayClientId === targetCid;
        } else if (targetTeam) {
          isHome = rt.teamNames.home.trim().toUpperCase() === targetTeam;
          isAway = rt.teamNames.away.trim().toUpperCase() === targetTeam;
        }
        if (!isHome && !isAway) continue;

        const resolvedSlot = resolveRemoteSlotForSide(rt.match.mode, payload.slot, isAway);
        setRobotColors(
          rt.match,
          resolvedSlot,
          payload.bodyColor,
          payload.armColor,
          payload.playerName,
        );
        rt.host.updateHostProfile({
          slot: resolvedSlot,
          playerName: payload.playerName,
          teamName: isHome ? rt.teamNames.home : rt.teamNames.away,
          bodyColor: payload.bodyColor,
          armColor: payload.armColor,
        });

        // If bracket/room team name is still a generic placeholder ("PLAYER 1"/"PLAYER 2"/"TBD"),
        // automatically upgrade it to the player's real name/team name so Management NEVER stays stuck on "PLAYER 1"!
        const candidateName = (
          payload.teamName?.trim() &&
          !/^(PLAYER\s*[12]|TBD)$/i.test(payload.teamName.trim())
            ? payload.teamName
            : payload.playerName
        )
          ?.trim()
          .toUpperCase()
          .slice(0, 14);
        const currentSideName = (isHome ? rt.teamNames.home : rt.teamNames.away).trim().toUpperCase();
        const otherSideName = (isHome ? rt.teamNames.away : rt.teamNames.home).trim().toUpperCase();
        if (
          candidateName &&
          !/^(PLAYER\s*[12]|TBD)$/i.test(candidateName) &&
          /^(PLAYER\s*[12]|TBD)$/i.test(currentSideName) &&
          candidateName !== otherSideName
        ) {
          if (isHome) {
            rt.teamNames = { ...rt.teamNames, home: candidateName };
          } else {
            rt.teamNames = { ...rt.teamNames, away: candidateName };
          }
          const nextBracket = bracketRef.current.map((m) =>
            m.id === rt.matchId
              ? isHome
                ? { ...m, homeTeam: candidateName }
                : { ...m, awayTeam: candidateName }
              : m,
          );
          bracketRef.current = nextBracket;
          seedRoomsRef.current = seedRoomsRef.current.map((sr) =>
            sr.roomId === rt.roomId
              ? isHome
                ? { ...sr, homeTeam: candidateName }
                : { ...sr, awayTeam: candidateName }
              : sr,
          );
          metaVersionRef.current += 1;
          setBracket(nextBracket);
          setSeedRooms(seedRoomsRef.current);
          const updated = buildCurrentSavedState();
          mgmtHubServerRef.current?.broadcastState(updated);
        }
      }
    },
    [buildCurrentSavedState],
  );

  // Cloudflare Edge Management Hub Server: single canonical hub connecting all PC Tournament Portals!
  useEffect(() => {
    setHubReplaced(false);
    const server = createManagementHubServer({
      tournamentId,
      getState: () => buildCurrentSavedState(),
      onRemoteState: (raw) => {
        if (!raw || typeof raw !== 'object') return;
        const incoming = raw as SavedTournamentState;
        if (incoming.syncSourceId && incoming.syncSourceId === syncSourceIdRef.current) return;

        // Build incoming slots from full syncedSlots, or fall back to availableTournaments summaries
        // (so even if the primary tab hasn't refreshed yet, all tournaments still appear!).
        const remoteSlots: SavedTournamentSlot[] =
          Array.isArray(incoming.syncedSlots) && incoming.syncedSlots.length > 0
            ? incoming.syncedSlots
            : Array.isArray(incoming.availableTournaments) && incoming.availableTournaments.length > 0
              ? incoming.availableTournaments.map((summary) => {
                  const isActiveSummary =
                    summary.id === incoming.activeSlotId || Boolean(summary.isActive);
                  return {
                    id: summary.id,
                    eventMeta: summary.eventMeta,
                    tournamentStatus: summary.tournamentStatus,
                    tournamentLocked: Boolean(summary.tournamentLocked),
                    seedRooms: isActiveSummary && Array.isArray(incoming.seedRooms) ? incoming.seedRooms : [],
                    bracket: isActiveSummary && Array.isArray(incoming.bracket) ? incoming.bracket : [],
                    targetScore:
                      summary.targetScore !== undefined
                        ? summary.targetScore
                        : isActiveSummary
                          ? incoming.targetScore
                          : 7,
                    topPlacersCount: isActiveSummary ? (incoming.topPlacersCount ?? 3) : 3,
                    placersAutoMode: isActiveSummary ? incoming.placersAutoMode : true,
                    visibility: incoming.visibility ?? visibilityRef.current,
                    championName: summary.championName ?? null,
                    mazeConfig: summary.mazeConfig,
                    createdAt: incoming.updatedAt ?? Date.now(),
                    updatedAt: incoming.updatedAt ?? Date.now(),
                  };
                })
              : [];

        // Merge remote slots with any local slots (by id, keeping newer updatedAt so neither device loses tournaments)
        if (remoteSlots.length > 0) {
          const mergedMap = new Map<string, SavedTournamentSlot>();
          for (const localSlot of tournamentSlotsRef.current) {
            mergedMap.set(localSlot.id, localSlot);
          }
          for (const rSlot of remoteSlots) {
            const existing = mergedMap.get(rSlot.id);
            const rHasFullData = rSlot.seedRooms.length > 0 || rSlot.bracket.length > 0;
            const eHasFullData = Boolean(
              existing && (existing.seedRooms.length > 0 || existing.bracket.length > 0),
            );
            if (
              !existing ||
              (rHasFullData && !eHasFullData) ||
              (rSlot.updatedAt ?? 0) >= (existing.updatedAt ?? 0)
            ) {
              mergedMap.set(rSlot.id, rSlot);
            }
          }
          const mergedSlots = Array.from(mergedMap.values()).sort(
            (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
          );
          const nextActiveId =
            incoming.activeSlotId && mergedMap.has(incoming.activeSlotId)
              ? incoming.activeSlotId
              : activeSlotIdRef.current && mergedMap.has(activeSlotIdRef.current)
                ? activeSlotIdRef.current
                : mergedSlots[0].id;
          try {
            localStorage.setItem(
              TOURNAMENTS_LIST_STORAGE_KEY,
              JSON.stringify({
                activeTournamentId: nextActiveId,
                slots: mergedSlots,
              }),
            );
          } catch {
            // ignore storage errors
          }
          activeSlotIdRef.current = nextActiveId;
          setActiveSlotId(nextActiveId);
          tournamentSlotsRef.current = mergedSlots;
          setTournamentSlots(mergedSlots);
        }

        // Only overwrite active workspace if we had no local tournament yet OR incoming is strictly newer
        const localEmpty = !tournamentCreatedRef.current && seedRoomsRef.current.length === 0;
        const incomingNewer = (incoming.updatedAt ?? 0) > lastSelfBroadcastAtRef.current;
        if (Array.isArray(incoming.seedRooms) && (localEmpty || incomingNewer)) {
          const rawNextBracket = Array.isArray(incoming.bracket)
            ? incoming.bracket
            : buildDynamicBracket(
                incoming.seedRooms,
                incoming.topPlacersCount ?? topPlacersCountRef.current,
              );
          const reconciledIncoming = reconcileBracketFinishedMatches(
            rawNextBracket,
            roomsRef.current,
            incoming.tournamentStatus === 'STANDBY' ? undefined : bracketRef.current,
          );
          const nextBracket = reconciledIncoming.bracket;
          skipNextBroadcastRef.current = true;
          seedRoomsRef.current = incoming.seedRooms;
          bracketRef.current = nextBracket;
          setSeedRooms(incoming.seedRooms);
          setBracket(nextBracket);
          if (reconciledIncoming.newlyFinishedRoomIds.length > 0) {
            const toFinish = reconciledIncoming.newlyFinishedRoomIds
              .map((rid) => nextBracket.find((bm) => bm.roomId === rid))
              .filter((bm): bm is BracketMatch => Boolean(bm && bm.roomId !== null));
            queueMicrotask(() => {
              for (const bm of toFinish) {
                if (bm.roomId !== null) {
                  handleMatchCompleteRef.current?.(
                    bm.roomId,
                    bm.scoreHome,
                    bm.scoreAway,
                    bm.winner ?? undefined,
                    { forceReconcile: true },
                  );
                }
              }
            });
          }
          if (incoming.eventMeta) {
            eventMetaRef.current = incoming.eventMeta;
            setEventMeta(incoming.eventMeta);
          }
          if (incoming.tournamentCreated !== undefined) {
            tournamentCreatedRef.current = Boolean(incoming.tournamentCreated);
            setTournamentCreated(Boolean(incoming.tournamentCreated));
          }
          if (incoming.tournamentLocked !== undefined) {
            tournamentLockedRef.current = Boolean(incoming.tournamentLocked);
            setTournamentLocked(Boolean(incoming.tournamentLocked));
          }
          if (incoming.tournamentStatus) {
            const restoredIncomingStatus: TournamentStartStatus =
              incoming.tournamentStatus === 'COUNTDOWN' ? 'STARTED' : incoming.tournamentStatus;
            tournamentStatusRef.current = restoredIncomingStatus;
            setTournamentStatus(restoredIncomingStatus);
            if (restoredIncomingStatus === 'STARTED') {
              tournamentCountdownRef.current = null;
              setTournamentCountdown(null);
            }
          }
          if (incoming.targetScore !== undefined) {
            targetScoreRef.current = incoming.targetScore;
            setTargetScoreState(incoming.targetScore);
          }
          if (Array.isArray(incoming.archivedTournaments)) {
            archivedTournamentsRef.current = incoming.archivedTournaments;
            setArchivedTournaments(incoming.archivedTournaments);
          }
          if (incoming.visibility) {
            visibilityRef.current = incoming.visibility;
            setVisibility(incoming.visibility);
          }
          saveAndBroadcastTournamentState(incoming, tournamentId);
        }
      },
      onHubReady: () => {
        setHubOnline(true);
        setHubReplaced(false);
      },
      onHubError: (err) => {
        setHubOnline(false);
        if (err === 'hub_host_replaced') {
          setHubReplaced(true);
        }
      },
      onCommand: (cmd: ManagementHubCommand) => {
        if (cmd.kind === 'update_robot_profile') {
          applyRobotProfileToManagement(cmd);
          return;
        }
        if (cmd.kind === 'relay_player_connect') {
          const targetTeam = cmd.teamName.trim().toUpperCase();
          const targetCid = cmd.clientId;
          for (const rt of roomsRef.current.values()) {
            const bm = bracketRef.current.find((m) => m.id === rt.matchId);
            let isHome = false;
            let isAway = false;
            if (targetCid && bm && (bm.homeClientId === targetCid || bm.awayClientId === targetCid)) {
              isHome = bm.homeClientId === targetCid;
              isAway = bm.awayClientId === targetCid;
            } else {
              isHome = rt.teamNames.home.trim().toUpperCase() === targetTeam;
              isAway = rt.teamNames.away.trim().toUpperCase() === targetTeam;
            }
            if (!isHome && !isAway) continue;
            const resolvedSlot = resolveRemoteSlotForSide(rt.match.mode, cmd.slot, isAway);
            rt.relayedConnectedSlots[resolvedSlot] = cmd.connected;
            rt.remoteSlots[resolvedSlot].connected =
              cmd.connected || Boolean(rt.status?.connectedSlots[resolvedSlot]);
            if (!cmd.connected) {
              rt.relayedReadySlots[resolvedSlot] = false;
              rt.remoteSlots[resolvedSlot].throttle = 0;
              rt.remoteSlots[resolvedSlot].turn = 0;
              rt.remoteSlots[resolvedSlot].active = false;
              const robot = rt.match.robots.find((r) => r.slot === resolvedSlot);
              if (robot) robot.isReady = false;
            } else if (cmd.playerName || cmd.bodyColor || cmd.armColor) {
              const robot = rt.match.robots.find((r) => r.slot === resolvedSlot);
              setRobotColors(
                rt.match,
                resolvedSlot,
                cmd.bodyColor || robot?.color || 'orange',
                cmd.armColor || robot?.armColor || 'orange',
                cmd.playerName || robot?.playerName,
              );
            }
          }
          return;
        }
        if (cmd.kind === 'relay_player_input') {
          const targetTeam = cmd.teamName.trim().toUpperCase();
          const targetCid = cmd.clientId;
          for (const rt of roomsRef.current.values()) {
            if (rt.match.phase === 'GAME_OVER' && rt.finishedReported) continue;
            let isHome = false;
            let isAway = false;
            if (targetCid) {
              const bm = bracketRef.current.find((m) => m.id === rt.matchId);
              if (bm && (bm.homeClientId === targetCid || bm.awayClientId === targetCid)) {
                isHome = bm.homeClientId === targetCid;
                isAway = bm.awayClientId === targetCid;
              } else {
                isHome = rt.teamNames.home.trim().toUpperCase() === targetTeam;
                isAway = rt.teamNames.away.trim().toUpperCase() === targetTeam;
              }
            } else {
              isHome = rt.teamNames.home.trim().toUpperCase() === targetTeam;
              isAway = rt.teamNames.away.trim().toUpperCase() === targetTeam;
            }
            if (!isHome && !isAway) continue;
            const resolvedSlot = resolveRemoteSlotForSide(rt.match.mode, cmd.slot, isAway);
            rt.relayedConnectedSlots[resolvedSlot] = true;
            rt.remoteSlots[resolvedSlot].connected = true;
            rt.remoteSlots[resolvedSlot].throttle = cmd.throttle;
            rt.remoteSlots[resolvedSlot].turn = cmd.turn;
            rt.remoteSlots[resolvedSlot].speedLevel = cmd.speedLevel;
            rt.remoteSlots[resolvedSlot].active = cmd.active;
            if (cmd.controlMode) {
              rt.remoteSlots[resolvedSlot].controlMode = cmd.controlMode;
            }
            break;
          }
          if (document.hidden) {
            const now = performance.now();
            if (now - lastBgDriveStepAtRef.current >= 22) {
              lastBgDriveStepAtRef.current = now;
              stepAllRoomsRef.current?.(now, false);
            }
          }
          return;
        }
        if (cmd.kind === 'relay_player_view') {
          const targetTeam = cmd.teamName.trim().toUpperCase();
          const targetCid = cmd.clientId;
          for (const rt of roomsRef.current.values()) {
            const bm = bracketRef.current.find((m) => m.id === rt.matchId);
            let isHome = false;
            let isAway = false;
            if (targetCid && bm && (bm.homeClientId === targetCid || bm.awayClientId === targetCid)) {
              isHome = bm.homeClientId === targetCid;
              isAway = bm.awayClientId === targetCid;
            } else {
              isHome = rt.teamNames.home.trim().toUpperCase() === targetTeam;
              isAway = rt.teamNames.away.trim().toUpperCase() === targetTeam;
            }
            if (!isHome && !isAway) continue;
            const side: 'home' | 'away' = isAway ? 'away' : 'home';
            for (const bot of rt.match.robots) {
              if (!bot.hidden && bot.team === side) {
                rt.flippedSlots[bot.slot] = cmd.flippedOverhead;
                rt.chaseSlots[bot.slot] = cmd.cameraMode === 'chase';
              }
            }
          }
          return;
        }
        if (cmd.kind === 'relay_player_ready') {
          // Strict gate: players cannot ready up until Management starts the tournament!
          if (tournamentStatusRef.current !== 'STARTED') return;
          const targetTeam = cmd.teamName.trim().toUpperCase();
          const targetCid = cmd.clientId;
          for (const rt of roomsRef.current.values()) {
            const bm = bracketRef.current.find((m) => m.id === rt.matchId);
            let isHome = false;
            let isAway = false;
            if (targetCid && bm && (bm.homeClientId === targetCid || bm.awayClientId === targetCid)) {
              isHome = bm.homeClientId === targetCid;
              isAway = bm.awayClientId === targetCid;
            } else {
              isHome = rt.teamNames.home.trim().toUpperCase() === targetTeam;
              isAway = rt.teamNames.away.trim().toUpperCase() === targetTeam;
            }
            if (!isHome && !isAway) continue;
            const resolvedSlot = resolveRemoteSlotForSide(rt.match.mode, cmd.slot, isAway);
            rt.relayedConnectedSlots[resolvedSlot] = true;
            rt.relayedReadySlots[resolvedSlot] = cmd.ready;
            const robot = rt.match.robots.find((r) => r.slot === resolvedSlot);
            if (robot) robot.isReady = cmd.ready;

            // E-Sumo: lock this player's pre-round POSITIONING readiness directly so both Ready -> REVEAL -> 3-2-1 -> FIGHT!
            if (activeGameTypeRef.current === 'sumo' && rt.sumoMatch) {
              if (rt.sumoMatch.phase === 'POSITIONING') {
                if (isHome) rt.sumoMatch.p1Ready = cmd.ready;
                if (isAway) rt.sumoMatch.p2Ready = cmd.ready;
              }
              continue;
            }

            if (rt.match.phase === 'READY' && !rt.waitingForOpponent) {
              const eff = getEffectiveSlotFlags(rt);
              if (areBothSidesReady(rt.match.mode, eff.connectedSlots, eff.readySlots)) {
                if (rt.autoStartTimer === null) {
                  const rid = rt.roomId;
                  rt.autoStartTimer = window.setTimeout(() => {
                    rt.autoStartTimer = null;
                    const effNow = getEffectiveSlotFlags(rt);
                    if (
                      tournamentStatusRef.current === 'STARTED' &&
                      rt.match.phase === 'READY' &&
                      !rt.waitingForOpponent &&
                      areBothSidesReady(rt.match.mode, effNow.connectedSlots, effNow.readySlots)
                    ) {
                      startRoomMatch(rid);
                    }
                  }, AUTO_START_DELAY_MS);
                }
              } else if (rt.autoStartTimer !== null) {
                window.clearTimeout(rt.autoStartTimer);
                rt.autoStartTimer = null;
              }
            }
          }
          return;
        }
        if (cmd.kind === 'toggle_bye_ai') {
          if (tournamentStatusRef.current !== 'STARTED') return;
          const targetTeam = cmd.teamName.trim().toUpperCase();
          const targetCid = cmd.clientId;
          for (const rt of roomsRef.current.values()) {
            if (!rt.waitingForOpponent) continue;
            const bm = bracketRef.current.find((m) => m.id === rt.matchId);
            const isHome =
              (targetCid && bm?.homeClientId === targetCid) ||
              rt.teamNames.home.trim().toUpperCase() === targetTeam;
            const isAway =
              (targetCid && bm?.awayClientId === targetCid) ||
              rt.teamNames.away.trim().toUpperCase() === targetTeam;
            if (!isHome && !isAway) continue;

            const aiSide: 'home' | 'away' = rt.teamNames.away === 'TBD' ? 'away' : 'home';
            const humanSide: 'home' | 'away' = aiSide === 'away' ? 'home' : 'away';
            const aiSlots = teamSlotsForSide(rt.match.mode, aiSide);
            const humanSlots = teamSlotsForSide(rt.match.mode, humanSide);
            const eff = getEffectiveSlotFlags(rt);
            if (cmd.enabled) {
              rt.byeAiActive = true;
              rt.finishedReported = false;
              rt.match.cpuDifficulty = 'hard';
              resetFullMatch(rt.match);
              for (const r of rt.match.robots) {
                r.hidden = false;
                if (r.team === aiSide) {
                  const idx = Math.max(1, aiSlots.indexOf(r.slot) + 1);
                  r.playerName = rt.match.mode === '2p-1v1' ? 'EIRA AI' : `AI BOT ${idx}`;
                } else if (!eff.connectedSlots[r.slot]) {
                  // Fill missing teammate slot(s) on the BYE team with mid-hard CPU bots!
                  const tIdx = Math.max(1, humanSlots.indexOf(r.slot) + 1);
                  r.playerName = `CPU BOT ${tIdx}`;
                }
              }
              rt.match.phase = 'PLAYING';
              rt.lastLobbyPhase = 'PLAYING';
              const displayTeams = {
                home: aiSide === 'home' ? 'EIRA AI (BYE)' : rt.teamNames.home,
                away: aiSide === 'away' ? 'EIRA AI (BYE)' : rt.teamNames.away,
              };
              rt.host.updateLobbyMeta(rt.match.mode, displayTeams, 'PLAYING', {
                waitingForOpponent: false,
                roomLabel: `${rt.label} · BYE vs AI`,
                allowPlayerPause: true,
                tournamentStarted: true,
                tournamentCountdown: null,
              });
            } else {
              rt.byeAiActive = false;
              rt.finishedReported = false;
              rt.match.cpuDifficulty = 'medium';
              resetFullMatch(rt.match);
              for (const r of rt.match.robots) {
                r.hidden = r.team === aiSide;
                if (
                  r.team === aiSide ||
                  r.playerName?.startsWith('CPU BOT') ||
                  r.playerName?.startsWith('EIRA AI')
                ) {
                  r.playerName = '';
                }
              }
              rt.match.phase = 'READY';
              rt.lastLobbyPhase = 'READY';
              rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, 'READY', {
                waitingForOpponent: true,
                roomLabel: rt.label,
                allowPlayerPause: true,
                tournamentStarted: true,
                tournamentCountdown: null,
              });
            }
            if (rt.host.getTotalConnectionCount() > 0) {
              rt.lastBroadcastAt = performance.now();
              rt.host.broadcastSpectatorFrame(buildSnapshot(rt, bm, bracketRef.current));
            }
          }
          return;
        }

        const currentAuthState = buildCurrentSavedState();
        const startedOrProgressed = hasTournamentStartedOrProgressed(currentAuthState);
        let nextState: SavedTournamentState | null = null;
        if (cmd.kind === 'reclaim_team') {
          const reclaimed = reclaimTournamentTeamInManagement({
            teamName: cmd.teamName,
            mode: cmd.mode,
            clientId: cmd.clientId,
            matchId: cmd.matchId,
            currentState: currentAuthState,
          });
          if (reclaimed.matched) {
            nextState = reclaimed.state;
            // Immediately push a fresh lobby + spectator snapshot on the team's active room so the rejoining PC links instantly!
            const reclaimedRoomId = reclaimed.match?.roomId ?? null;
            if (reclaimedRoomId !== null) {
              const activeRt = roomsRef.current.get(reclaimedRoomId);
              if (activeRt) {
                activeRt.host.updateLobbyMeta(activeRt.match.mode, activeRt.teamNames, activeRt.match.phase, {
                  waitingForOpponent: activeRt.waitingForOpponent,
                  roomLabel: activeRt.label,
                  allowPlayerPause: true,
                  tournamentStarted: tournamentStatusRef.current === 'STARTED',
                  tournamentCountdown: tournamentCountdownRef.current,
                });
                if (activeRt.host.getTotalConnectionCount() > 0) {
                  activeRt.lastBroadcastAt = performance.now();
                  activeRt.host.broadcastSpectatorFrame(
                    buildSnapshot(activeRt, reclaimed.match ?? undefined),
                  );
                }
              }
            }
          } else {
            server.broadcastState(currentAuthState);
            return;
          }
        } else if (cmd.kind === 'register_team') {
          if (!tournamentCreatedRef.current) {
            server.broadcastState(currentAuthState);
            return;
          }
          const lockedFormat: GameMode = eventMetaRef.current.format ?? cmd.mode;
          if (tournamentLockedRef.current || startedOrProgressed) {
            // Never rebuild the bracket once started or locked — reclaim existing team IN-PLACE if already registered!
            const reclaimed = cmd.clientId
              ? reclaimTournamentTeamInManagement({
                  teamName: cmd.teamName,
                  mode: lockedFormat,
                  clientId: cmd.clientId,
                  currentState: currentAuthState,
                })
              : null;
            if (reclaimed?.matched) {
              nextState = reclaimed.state;
            } else {
              server.broadcastState(currentAuthState);
              return;
            }
          }
          if (!nextState) {
            deletedRoomNoticeRef.current = undefined;
            const regRes = registerTournamentTeamToManagement({
              teamName: cmd.teamName,
              mode: lockedFormat,
              targetScore: targetScoreRef.current,
              clientId: cmd.clientId,
              currentState: { ...currentAuthState, deletedRoomNotice: undefined },
              allowAutoCreateRoom: !tournamentLockedRef.current && !startedOrProgressed,
            });
            if (regRes.fullOrNoRooms) {
              setRoomsFullNotice(
                `Team "${cmd.teamName.trim().toUpperCase()}" tried to join, but all ${seedRoomsRef.current.length} room(s) are full. Click "+ Add New Room" to open another match.`,
              );
              server.broadcastState(currentAuthState);
              return;
            }
            setRoomsFullNotice(null);
            nextState = regRes.state;
          }
        } else if (cmd.kind === 'register_1v1') {
          if (!tournamentCreatedRef.current) {
            server.broadcastState(currentAuthState);
            return;
          }
          if (eventMetaRef.current.format && eventMetaRef.current.format !== '2p-1v1') {
            server.broadcastState(currentAuthState);
            return;
          }
          if (tournamentLockedRef.current || startedOrProgressed) {
            const reclaimed = cmd.clientId
              ? reclaimTournamentTeamInManagement({
                  teamName: cmd.homeName,
                  mode: '2p-1v1',
                  clientId: cmd.clientId,
                  currentState: currentAuthState,
                })
              : null;
            if (reclaimed?.matched) {
              nextState = reclaimed.state;
            } else {
              server.broadcastState(currentAuthState);
              return;
            }
          }
          if (!nextState) {
            deletedRoomNoticeRef.current = undefined;
            const reg1v1 = register1v1InstantMatch({
              homeName: cmd.homeName,
              awayName: cmd.awayName,
              targetScore: targetScoreRef.current,
              pickRandomOpponent: cmd.pickRandomOpponent,
              clientId: cmd.clientId,
              currentState: { ...currentAuthState, deletedRoomNotice: undefined },
              allowAutoCreateRoom: !tournamentLockedRef.current && !startedOrProgressed,
            });
            if (reg1v1.fullOrNoRooms) {
              setRoomsFullNotice(
                `Player "${cmd.homeName.trim().toUpperCase()}" tried to join 1v1, but all ${seedRoomsRef.current.length} room(s) are full. Click "+ Add New Room" to open another match.`,
              );
              server.broadcastState(currentAuthState);
              return;
            }
            setRoomsFullNotice(null);
            nextState = reg1v1.state;
          }
        } else if (cmd.kind === 'sync_players') {
          nextState = syncTeamPlayersAndRandomEnemy({
            teamName: cmd.teamName,
            mode: cmd.mode,
            targetScore: cmd.targetScore,
            playerNames: cmd.playerNames,
            currentState: currentAuthState,
          });
        } else if (cmd.kind === 'register_standby_team') {
          const cleanTeam = (cmd.teamName || '').trim().toUpperCase().slice(0, 22);
          if (!cleanTeam) return;
          const targetIdx = tournamentSlotsRef.current.findIndex(
            (s) => s.id === cmd.targetSlotId,
          );
          if (targetIdx < 0) return;
          const targetSlot = tournamentSlotsRef.current[targetIdx];
          if (targetSlot.tournamentLocked || targetSlot.tournamentStatus === 'FINISHED') {
            server.broadcastState(currentAuthState);
            return;
          }
          const slotFormat: GameMode =
            targetSlot.eventMeta?.format ?? targetSlot.seedRooms[0]?.mode ?? '2v2-cpu';
          const tempState: SavedTournamentState = {
            ...currentAuthState,
            tournamentStatus: targetSlot.tournamentStatus,
            seedRooms: targetSlot.seedRooms.map((r) => ({ ...r })),
            bracket: targetSlot.bracket.map((m) => ({ ...m })),
            targetScore: targetSlot.targetScore,
            topPlacersCount: targetSlot.topPlacersCount,
            eventMeta: targetSlot.eventMeta,
            tournamentCreated: true,
            tournamentLocked: false,
          };
          const regRes =
            slotFormat === '2p-1v1'
              ? register1v1InstantMatch({
                  homeName: cleanTeam,
                  targetScore: targetSlot.targetScore,
                  clientId: cmd.clientId,
                  currentState: tempState,
                  allowAutoCreateRoom: true,
                })
              : registerTournamentTeamToManagement({
                  teamName: cleanTeam,
                  mode: slotFormat,
                  targetScore: targetSlot.targetScore,
                  clientId: cmd.clientId,
                  currentState: tempState,
                  allowAutoCreateRoom: true,
                });
          if (!regRes.fullOrNoRooms) {
            const updatedSlot: SavedTournamentSlot = {
              ...targetSlot,
              seedRooms: regRes.state.seedRooms,
              bracket: regRes.state.bracket,
              updatedAt: Date.now(),
            };
            const nextSlots = tournamentSlotsRef.current.map((s, idx) =>
              idx === targetIdx ? updatedSlot : s,
            );
            tournamentSlotsRef.current = nextSlots;
            setTournamentSlots(nextSlots);
            try {
              localStorage.setItem(
                TOURNAMENTS_LIST_STORAGE_KEY,
                JSON.stringify({
                  activeTournamentId: activeSlotIdRef.current,
                  slots: nextSlots,
                }),
              );
            } catch {
              // ignore storage errors
            }
            if (targetSlot.id === activeSlotIdRef.current) {
              seedRoomsRef.current = updatedSlot.seedRooms;
              bracketRef.current = updatedSlot.bracket;
              setSeedRooms(updatedSlot.seedRooms);
              setBracket(updatedSlot.bracket);
            }
            const full = buildCurrentSavedState();
            server.broadcastState(full);
            saveAndBroadcastTournamentState(full, tournamentId);
          }
          return;
        } else if (cmd.kind === 'unregister_team') {
          if (startedOrProgressed) {
            server.broadcastState(currentAuthState);
            return;
          }
          nextState = unregisterTournamentTeamFromManagement(cmd.teamName, {
            clientId: cmd.clientId,
            currentState: currentAuthState,
          });
        }

        if (nextState) {
          nextState.tournamentId = tournamentId ?? undefined;
          nextState.tournamentStatus = tournamentStatusRef.current;
          nextState.tournamentCountdown = tournamentCountdownRef.current;
          if (
            placersAutoModeRef.current &&
            (cmd.kind === 'register_team' ||
              cmd.kind === 'register_1v1' ||
              cmd.kind === 'unregister_team')
          ) {
            const nextAuto = computeAutoTopPlacers(nextState.seedRooms, nextState.bracket);
            if (nextAuto !== topPlacersCountRef.current) {
              topPlacersCountRef.current = nextAuto;
              setTopPlacersCount(nextAuto);
              setTopPlacersInput(String(nextAuto));
              nextState.topPlacersCount = nextAuto;
              nextState.placersAutoMode = true;
              const hasProg = nextState.bracket.some(
                (m) => m.status === 'LIVE' || m.status === 'FINISHED' || m.scoreHome > 0 || m.scoreAway > 0,
              );
              nextState.bracket = hasProg
                ? syncPlacementMatchesLive(nextState.bracket, nextState.seedRooms, nextAuto)
                : buildDynamicBracket(nextState.seedRooms, nextAuto);
            } else {
              nextState.topPlacersCount = topPlacersCountRef.current;
              nextState.placersAutoMode = true;
            }
          }
          const roomCountChanged = nextState.seedRooms.length !== seedRoomsRef.current.length;
          bracketRef.current = nextState.bracket;
          seedRoomsRef.current = nextState.seedRooms;
          metaVersionRef.current += 1;
          setSeedRooms(nextState.seedRooms);
          setBracket(nextState.bracket);
          if (nextState.targetScore !== undefined) {
            setTargetScoreState(nextState.targetScore);
          }
          if (roomCountChanged) {
            // An overflow team auto-created a room: keep Settings modal drafts + persisted slot in sync live.
            setDraftRoomCount(String(nextState.seedRooms.length));
            if (placersAutoModeRef.current) {
              setDraftPlacersInput(String(nextState.topPlacersCount ?? topPlacersCountRef.current));
            }
            const syncedBundle = upsertTournamentSlot(activeSlotIdRef.current, nextState);
            tournamentSlotsRef.current = syncedBundle.slots;
            setTournamentSlots(syncedBundle.slots);
            nextState.availableTournaments = buildPublicTournamentSummaries(
              syncedBundle.slots,
              activeSlotIdRef.current,
            );
          }
          server.broadcastState(nextState);
          window.setTimeout(() => {
            const full = buildCurrentSavedState();
            server.broadcastState(full);
            saveAndBroadcastTournamentState(full, tournamentId);
          }, 250);
        }
      },
    });
    mgmtHubServerRef.current = server;
    return () => {
      setHubOnline(false);
      server.destroy();
      mgmtHubServerRef.current = null;
    };
  }, [applyRobotProfileToManagement, buildCurrentSavedState, tournamentId, hubReconnectEpoch]);

  // Listen for live team creations from the PC Tournament Portal (cross-tab BroadcastChannel + storage event)
  useEffect(() => {
    const storageKey = getTournamentStorageKey(tournamentId);
    const syncChannel = getTournamentSyncChannel(tournamentId);
    const applyExternalState = (incoming: SavedTournamentState) => {
      if (!Array.isArray(incoming.seedRooms)) return;
      // Ignore our own BroadcastChannel / storage self-echo so finished/visibility/lock state never bounces!
      if (incoming.syncSourceId && incoming.syncSourceId === syncSourceIdRef.current) return;
      if (Date.now() - lastSelfBroadcastAtRef.current < 350) return;
      const rawNextBracket =
        Array.isArray(incoming.bracket)
          ? incoming.bracket
          : buildDynamicBracket(incoming.seedRooms, incoming.topPlacersCount ?? topPlacersCountRef.current);
      const reconciledExternal = reconcileBracketFinishedMatches(
        rawNextBracket,
        roomsRef.current,
        incoming.tournamentStatus === 'STANDBY' ? undefined : bracketRef.current,
      );
      const nextBracket = reconciledExternal.bracket;
      skipNextBroadcastRef.current = true;
      bracketRef.current = nextBracket;
      metaVersionRef.current += 1;
      setSeedRooms(incoming.seedRooms);
      setBracket(nextBracket);
      if (reconciledExternal.newlyFinishedRoomIds.length > 0) {
        const toFinish = reconciledExternal.newlyFinishedRoomIds
          .map((rid) => nextBracket.find((bm) => bm.roomId === rid))
          .filter((bm): bm is BracketMatch => Boolean(bm && bm.roomId !== null));
        queueMicrotask(() => {
          for (const bm of toFinish) {
            if (bm.roomId !== null) {
              handleMatchCompleteRef.current?.(
                bm.roomId,
                bm.scoreHome,
                bm.scoreAway,
                bm.winner ?? undefined,
                { forceReconcile: true },
              );
            }
          }
        });
      }
      if (incoming.targetScore !== undefined) {
        setTargetScoreState(incoming.targetScore);
      }
      if (typeof incoming.topPlacersCount === 'number') {
        topPlacersCountRef.current = incoming.topPlacersCount;
        setTopPlacersCount(incoming.topPlacersCount);
        setTopPlacersInput(String(incoming.topPlacersCount));
      }
      if (incoming.placersAutoMode !== undefined) {
        const nextAuto = Boolean(incoming.placersAutoMode);
        placersAutoModeRef.current = nextAuto;
        setPlacersAutoMode(nextAuto);
      }
      if (Array.isArray(incoming.archivedTournaments)) {
        archivedTournamentsRef.current = incoming.archivedTournaments;
        setArchivedTournaments(incoming.archivedTournaments);
      }
      if (incoming.visibility) {
        visibilityRef.current = incoming.visibility;
        setVisibility(incoming.visibility);
      }
      if (incoming.eventMeta) {
        eventMetaRef.current = incoming.eventMeta;
        setEventMeta(incoming.eventMeta);
      }
      if (incoming.tournamentLocked !== undefined) {
        tournamentLockedRef.current = Boolean(incoming.tournamentLocked);
        setTournamentLocked(Boolean(incoming.tournamentLocked));
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey && e.newValue) {
        try {
          applyExternalState(JSON.parse(e.newValue) as SavedTournamentState);
        } catch {
          // ignore malformed payload
        }
      }
    };
    window.addEventListener('storage', onStorage);

    let ch: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        ch = new BroadcastChannel(syncChannel);
        ch.onmessage = (ev) => {
          if (ev.data?.type === 'REGISTER_STANDBY_TEAM' && ev.data.targetSlotId && ev.data.teamName) {
          const cleanTeam = String(ev.data.teamName).trim().toUpperCase().slice(0, 22);
          if (!cleanTeam) return;
          const targetIdx = tournamentSlotsRef.current.findIndex(
            (s) => s.id === ev.data.targetSlotId,
          );
          if (targetIdx < 0) return;
          const targetSlot = tournamentSlotsRef.current[targetIdx];
          if (targetSlot.tournamentLocked || targetSlot.tournamentStatus === 'FINISHED') return;
          const slotFormat: GameMode =
            targetSlot.eventMeta?.format ?? targetSlot.seedRooms[0]?.mode ?? '2v2-cpu';
          const tempState: SavedTournamentState = {
            ...buildCurrentSavedState(),
            tournamentStatus: targetSlot.tournamentStatus,
            seedRooms: targetSlot.seedRooms.map((r) => ({ ...r })),
            bracket: targetSlot.bracket.map((m) => ({ ...m })),
            targetScore: targetSlot.targetScore,
            topPlacersCount: targetSlot.topPlacersCount,
            eventMeta: targetSlot.eventMeta,
            tournamentCreated: true,
            tournamentLocked: false,
          };
          const regRes =
            slotFormat === '2p-1v1'
              ? register1v1InstantMatch({
                  homeName: cleanTeam,
                  targetScore: targetSlot.targetScore,
                  clientId: ev.data.clientId,
                  currentState: tempState,
                  allowAutoCreateRoom: true,
                })
              : registerTournamentTeamToManagement({
                  teamName: cleanTeam,
                  mode: slotFormat,
                  targetScore: targetSlot.targetScore,
                  clientId: ev.data.clientId,
                  currentState: tempState,
                  allowAutoCreateRoom: true,
                });
          if (!regRes.fullOrNoRooms) {
            const updatedSlot: SavedTournamentSlot = {
              ...targetSlot,
              seedRooms: regRes.state.seedRooms,
              bracket: regRes.state.bracket,
              updatedAt: Date.now(),
            };
            const nextSlots = tournamentSlotsRef.current.map((s, idx) =>
              idx === targetIdx ? updatedSlot : s,
            );
            tournamentSlotsRef.current = nextSlots;
            setTournamentSlots(nextSlots);
            try {
              localStorage.setItem(
                TOURNAMENTS_LIST_STORAGE_KEY,
                JSON.stringify({
                  activeTournamentId: activeSlotIdRef.current,
                  slots: nextSlots,
                }),
              );
            } catch {
              // ignore storage errors
            }
            if (targetSlot.id === activeSlotIdRef.current) {
              seedRoomsRef.current = updatedSlot.seedRooms;
              bracketRef.current = updatedSlot.bracket;
              setSeedRooms(updatedSlot.seedRooms);
              setBracket(updatedSlot.bracket);
            }
            const full = buildCurrentSavedState();
            mgmtHubServerRef.current?.broadcastState(full);
            saveAndBroadcastTournamentState(full, tournamentId);
          }
          return;
        }
        if (ev.data?.type === 'TOURNAMENT_STATE_SYNC' && ev.data.payload) {
            applyExternalState(ev.data.payload as SavedTournamentState);
          } else if (ev.data?.type === 'ROBOT_PROFILE_SYNC' && ev.data.payload) {
            applyRobotProfileToManagement(ev.data.payload);
          }
        };
      }
    } catch {
      // ignore BroadcastChannel errors
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      ch?.close();
    };
  }, [applyRobotProfileToManagement, tournamentId]);

  // Add New Room Modal state
  const [addRoomModalOpen, setAddRoomModalOpen] = useState(false);
  const [newRoomMode, setNewRoomMode] = useState<GameMode>('3v3-cpu');
  const [newRoomRule, setNewRoomRule] = useState<'score' | 'deathmatch'>('score');
  const [newRoomScoreInput, setNewRoomScoreInput] = useState<string>('5');
  const [newRoomHome, setNewRoomHome] = useState('');
  const [newRoomAway, setNewRoomAway] = useState('');
  const [globalScoreInput, setGlobalScoreInput] = useState<string>(() =>
    initialSaved.current.targetScore !== null ? String(initialSaved.current.targetScore) : '5',
  );

  const [spotlightRoomId, setSpotlightRoomId] = useState<number>(1);
  const [bracketCategoryFilter, setBracketCategoryFilter] = useState<
    'all' | '2p-1v1' | '2v2-cpu' | '3v3-cpu'
  >('all');
  const [cameraMode, setCameraMode] = useState<CameraMode>('overhead');
  const [followTarget, setFollowTarget] = useState<PlayerSlot | 'all'>('all');
  const [specFullscreen, setSpecFullscreen] = useState(false);

  const [roomSummaries, setRoomSummaries] = useState<RoomRuntimeSummary[]>([]);
  const [qrModalRoomId, setQrModalRoomId] = useState<number | null>(null);
  const [cpuModalRoomId, setCpuModalRoomId] = useState<number | null>(null);
  const [cpuModalNonce, setCpuModalNonce] = useState(0);
  const [qrBlurred, setQrBlurred] = useState<{ player: boolean; spectator: boolean }>({
    player: false,
    spectator: false,
  });
  const [qrImages, setQrImages] = useState<{ player: string; spectator: string }>({
    player: '',
    spectator: '',
  });
  const [copiedType, setCopiedType] = useState<'player' | 'spectator' | null>(null);
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  const [walkoverRoomId, setWalkoverRoomId] = useState<number | null>(null);
  const [deleteRoomConfirm, setDeleteRoomConfirm] = useState<{
    roomId: number;
    label: string;
  } | null>(null);

  const roomsRef = useRef<Map<number, RoomRuntime>>(new Map());
  const backdropBagRef = useRef<ArenaBackdropId[]>([]);
  const lastRoomCodesSigRef = useRef<string>('');
  const stepAllRoomsRef = useRef<((now: number, render3D: boolean) => void) | null>(null);
  const lastBgDriveStepAtRef = useRef<number>(0);
  const bracketRef = useRef<BracketMatch[]>(bracket);
  bracketRef.current = bracket;
  const scheduleAutoStartIfReadyRef = useRef<(rt: RoomRuntime) => void>(() => {});
  const spotlightRoomRef = useRef<number>(spotlightRoomId);
  spotlightRoomRef.current = spotlightRoomId;
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const followTargetRef = useRef<PlayerSlot | 'all'>(followTarget);
  followTargetRef.current = followTarget;
  const targetScoreRef = useRef<number | null>(targetScoreState);
  targetScoreRef.current = targetScoreState;
  const metaVersionRef = useRef<number>(1);
  const spectatorTransferTimersRef = useRef<Map<number, number>>(new Map());
  const finishedCleanupTimersRef = useRef<Map<number, number>>(new Map());
  const audioUnlockedRef = useRef<boolean>(false);
  const spotAudioPrevRef = useRef<{
    roomId: number;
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
  }, []);

  const handleToggleMute = useCallback(() => {
    ensureAudioUnlocked();
    setMuted((prev) => {
      const next = !prev;
      setSoundMuted(next);
      return next;
    });
  }, [ensureAudioUnlocked]);

  const clearTransferTimer = useCallback((roomId: number) => {
    const t = spectatorTransferTimersRef.current.get(roomId);
    if (t !== undefined) {
      window.clearTimeout(t);
      spectatorTransferTimersRef.current.delete(roomId);
    }
    const c = finishedCleanupTimersRef.current.get(roomId);
    if (c !== undefined) {
      window.clearTimeout(c);
      finishedCleanupTimersRef.current.delete(roomId);
    }
  }, []);

  const clearAllTransferTimers = useCallback(() => {
    for (const t of spectatorTransferTimersRef.current.values()) {
      window.clearTimeout(t);
    }
    spectatorTransferTimersRef.current.clear();
    for (const c of finishedCleanupTimersRef.current.values()) {
      window.clearTimeout(c);
    }
    finishedCleanupTimersRef.current.clear();
  }, []);

  const spectatorWrapRef = useRef<HTMLDivElement>(null);
  const [spectatorCanvasEl, setSpectatorCanvasEl] = useState<HTMLDivElement | null>(null);
  const sceneRef = useRef<SoccerArenaSceneController | null>(null);
  const sumoSceneRef = useRef<SumoSceneController | null>(null);
  const activeGameTypeRef = useRef<TournamentGameType>(
    initialSaved.current.eventMeta?.gameType ?? 'soccer',
  );
  const povDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  const startRoomMatch = useCallback((roomId: number) => {
    const rt = roomsRef.current.get(roomId);
    if (!rt) return;
    if (rt.waitingForOpponent) return;
    if (rt.autoStartTimer !== null) {
      window.clearTimeout(rt.autoStartTimer);
      rt.autoStartTimer = null;
    }
    rt.autoStartAt = null;
    const homeSlots = teamSlotsForSide(rt.match.mode, 'home');
    const awaySlots = teamSlotsForSide(rt.match.mode, 'away');
    rt.countdownHomeHadPlayers = homeSlots.some(
      (s) => Boolean(rt.status?.connectedSlots[s] || rt.relayedConnectedSlots[s] || rt.cpuFilledSlots[s]),
    );
    rt.countdownAwayHadPlayers = awaySlots.some(
      (s) => Boolean(rt.status?.connectedSlots[s] || rt.relayedConnectedSlots[s] || rt.cpuFilledSlots[s]),
    );
    rt.finishedReported = false;
    rt.finishedAt = null;
    rt.pendingSlotTransfers = undefined;
    rt.pendingTeamTransfers = undefined;
    rt.pendingChampionNotices = undefined;
    for (const r of rt.match.robots) {
      r.isReady = false;
    }
    startCountdownInPlace(rt.match);
    rt.lastLobbyPhase = rt.match.phase;
    metaVersionRef.current += 1;
    rt.host.resetReadyStates();
    rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
      waitingForOpponent: false,
      roomLabel: rt.label,
      allowPlayerPause: true,
    });
    // Auto-lock tournament joining as soon as any match starts
    if (!tournamentLockedRef.current) {
      tournamentLockedRef.current = true;
      setTournamentLocked(true);
      const st = buildCurrentSavedState();
      st.tournamentLocked = true;
      const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
      tournamentSlotsRef.current = updatedBundle.slots;
      setTournamentSlots(updatedBundle.slots);
      st.availableTournaments = buildPublicTournamentSummaries(
        updatedBundle.slots,
        activeSlotIdRef.current,
      );
      lastSelfBroadcastAtRef.current = Date.now();
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
    }
  }, [buildCurrentSavedState, tournamentId]);

  const togglePauseRoom = useCallback((roomId: number) => {
    const rt = roomsRef.current.get(roomId);
    if (!rt) return;
    if (rt.match.phase === 'PLAYING' || rt.match.phase === 'COUNTDOWN' || rt.match.phase === 'READY') {
      rt.prePausePhase = rt.match.phase;
      rt.match.phase = 'PAUSED';
      for (const r of rt.match.robots) {
        r.vx = 0;
        r.vz = 0;
        r.omega = 0;
        r.pwmLeft = 0;
        r.pwmRight = 0;
      }
      rt.match.ball.vx = 0;
      rt.match.ball.vz = 0;
    } else if (rt.match.phase === 'PAUSED') {
      if (rt.prePausePhase === 'READY') {
        rt.match.phase = 'READY';
      } else {
        // Resume with an in-place 3 · 2 · 1 countdown WITHOUT resetting score or clock!
        resumeCountdownFromPause(rt.match);
      }
      rt.prePausePhase = null;
    }
    rt.lastLobbyPhase = rt.match.phase;
    metaVersionRef.current += 1;
    rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
      waitingForOpponent: rt.waitingForOpponent,
      roomLabel: rt.label,
      allowPlayerPause: true,
      tournamentStarted: tournamentStatusRef.current === 'STARTED',
      tournamentCountdown: tournamentCountdownRef.current,
    });
    const matchNode = bracketRef.current.find((bm) => bm.id === rt.matchId);
    rt.lastBroadcastAt = performance.now();
    rt.host.broadcastSpectatorFrame(buildSnapshot(rt, matchNode));
  }, []);

  const resetRoomMatch = useCallback(
    (roomId: number) => {
      const rt = roomsRef.current.get(roomId);
      if (!rt) return;
      clearTransferTimer(roomId);
      if (rt.autoStartTimer !== null) {
        window.clearTimeout(rt.autoStartTimer);
        rt.autoStartTimer = null;
      }
      rt.autoStartAt = null;
      rt.finishedReported = false;
      rt.finishedAt = null;
      rt.pendingSlotTransfers = undefined;
      rt.pendingTeamTransfers = undefined;
      rt.pendingChampionNotices = undefined;
      rt.countdownHomeHadPlayers = false;
      rt.countdownAwayHadPlayers = false;
      rt.awaitingNewSideFirstConnect = null;
      resetFullMatch(rt.match);
      rt.match.phase = 'READY';
      rt.lastLobbyPhase = 'READY';
      for (const r of rt.match.robots) {
        r.isReady = false;
      }
      // Reset corresponding BracketMatch node so replaying a reset room properly advances on finish!
      const nextBracket = bracketRef.current.map((bm) =>
        bm.id === rt.matchId
          ? { ...bm, status: 'WAITING' as const, winner: null, scoreHome: 0, scoreAway: 0 }
          : bm,
      );
      bracketRef.current = nextBracket;
      metaVersionRef.current += 1;
      setBracket(nextBracket);
      setWalkoverRoomId((cur) => (cur === roomId ? null : cur));
      rt.host.resetReadyStates();
      rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, 'READY', {
        waitingForOpponent: rt.waitingForOpponent,
        roomLabel: rt.label,
        allowPlayerPause: true,
      });
    },
    [clearTransferTimer],
  );

  const scheduleAutoStartIfReady = useCallback(
    (rt: RoomRuntime) => {
      for (const r of rt.match.robots) {
        const isHumanConn = Boolean(
          rt.status?.connectedSlots[r.slot] || rt.relayedConnectedSlots[r.slot],
        );
        if (!isHumanConn && Boolean(rt.cpuFilledSlots[r.slot])) {
          r.isReady = true;
        }
      }
      if (
        tournamentStatusRef.current === 'STARTED' &&
        rt.match.phase === 'READY' &&
        !rt.waitingForOpponent
      ) {
        const eff = getEffectiveSlotFlags(rt);
        if (areBothSidesReady(rt.match.mode, eff.connectedSlots, eff.readySlots)) {
          if (rt.autoStartTimer === null && rt.autoStartAt === null) {
            const avail = activeSlotsForMode(rt.match.mode);
            const allCpu = avail.every((s) => {
              const isHuman = Boolean(rt.status?.connectedSlots[s] || rt.relayedConnectedSlots[s]);
              return !isHuman && Boolean(rt.cpuFilledSlots[s]);
            });
            const delayMs = allCpu ? 450 : AUTO_START_DELAY_MS;
            const rid = rt.roomId;
            rt.autoStartAt = performance.now() + delayMs;
            rt.autoStartTimer = window.setTimeout(() => {
              rt.autoStartTimer = null;
              rt.autoStartAt = null;
              const effNow = getEffectiveSlotFlags(rt);
              if (
                tournamentStatusRef.current === 'STARTED' &&
                rt.match.phase === 'READY' &&
                !rt.waitingForOpponent &&
                areBothSidesReady(rt.match.mode, effNow.connectedSlots, effNow.readySlots)
              ) {
                startRoomMatch(rid);
              }
            }, delayMs);
          }
        }
      }
    },
    [startRoomMatch],
  );
  scheduleAutoStartIfReadyRef.current = scheduleAutoStartIfReady;

  const ensureRoomRuntime = useCallback(
    (m: BracketMatch): RoomRuntime | null => {
      if (m.roomId === null) return null;
      const existing = roomsRef.current.get(m.roomId);
      const isWaitingStage = m.roundIndex > 0;
      const homeIsAi = isAiOpponentName(m.homeTeam);
      const awayIsAi = isAiOpponentName(m.awayTeam);
      const homeOccupied = homeIsAi || !isPlaceholderTeamName(m.homeTeam);
      const awayOccupied = awayIsAi || !isPlaceholderTeamName(m.awayTeam);
      const waitingForOpponent = m.isSfAiBye
        ? !homeOccupied
        : !homeOccupied || !awayOccupied;

      if (existing) {
        const homeWasTbd = existing.teamNames.home === 'TBD';
        const awayWasTbd = existing.teamNames.away === 'TBD';
        const enemyJustArrived = existing.waitingForOpponent && !waitingForOpponent;
        existing.matchId = m.id;
        existing.label = m.label;
        existing.isWaitingStage = isWaitingStage;
        existing.waitingForOpponent = waitingForOpponent;
        existing.teamNames = { home: m.homeTeam, away: m.awayTeam };
        if (existing.match.mode !== m.mode) {
          setMatchMode(existing.match, m.mode);
          existing.match.phase = 'READY';
          existing.lastLobbyPhase = 'READY';
        }
        // Empty any TBD side while waiting (unless BYE vs AI warmup is active); show both sides once enemy arrives!
        let hiddenChanged = false;
        if (enemyJustArrived && existing.byeAiActive) {
          existing.byeAiActive = false;
          existing.finishedReported = false;
          existing.match.cpuDifficulty = 'medium';
          resetFullMatch(existing.match);
          for (const r of existing.match.robots) {
            if (
              r.playerName?.startsWith('EIRA AI') ||
              r.playerName?.startsWith('AI BOT') ||
              r.playerName?.startsWith('CPU BOT')
            ) {
              r.playerName = '';
            }
          }
        }
        if (homeIsAi || awayIsAi || m.isSfAiBye) {
          const homeDiff: CpuDifficulty | undefined = homeIsAi
            ? m.homeCpuDifficulty ?? parseNamedCpuTeam(m.homeTeam)?.difficulty ?? 'hard'
            : undefined;
          const awayDiff: CpuDifficulty | undefined =
            awayIsAi || m.isSfAiBye
              ? m.awayCpuDifficulty ?? parseNamedCpuTeam(m.awayTeam)?.difficulty ?? 'hard'
              : undefined;
          if (homeDiff) existing.cpuDifficultyBySide.home = homeDiff;
          if (awayDiff) existing.cpuDifficultyBySide.away = awayDiff;
          setCpuDifficulty(existing.match, awayDiff ?? homeDiff ?? 'hard');
        }
        if (homeIsAi) {
          for (const s of teamSlotsForSide(existing.match.mode, 'home')) {
            existing.cpuFilledSlots[s] = true;
          }
        } else {
          for (const s of teamSlotsForSide(existing.match.mode, 'home')) {
            existing.cpuFilledSlots[s] = false;
          }
        }
        if (awayIsAi || m.isSfAiBye) {
          for (const s of teamSlotsForSide(existing.match.mode, 'away')) {
            existing.cpuFilledSlots[s] = true;
          }
        } else {
          for (const s of teamSlotsForSide(existing.match.mode, 'away')) {
            existing.cpuFilledSlots[s] = false;
          }
        }
        for (const r of existing.match.robots) {
          const sideIsAi =
            (r.team === 'home' && homeIsAi) || (r.team === 'away' && (awayIsAi || m.isSfAiBye));
          const nextHidden = sideIsAi
            ? false
            : existing.byeAiActive && waitingForOpponent
              ? false
              : (r.team === 'home' && (m.homeTeam === 'TBD' || m.homeTeam === 'BYE')) ||
                (r.team === 'away' && (m.awayTeam === 'TBD' || m.awayTeam === 'BYE'));
          if (r.hidden !== nextHidden) hiddenChanged = true;
          r.hidden = nextHidden;
          if (sideIsAi) {
            r.playerName = r.team === 'home' ? m.homeTeam : m.awayTeam || SF_AI_HARD_NAME;
            r.isReady = true;
          }
        }
        // Keep 1v1 robot nameplates in sync with team names until a phone provides a custom playerName
        if (existing.match.mode === '2p-1v1') {
          if (existing.match.robots[0] && m.homeTeam !== 'TBD' && !existing.match.robots[0].playerName) {
            existing.match.robots[0].playerName = m.homeTeam;
          }
          if (existing.match.robots[1] && m.awayTeam !== 'TBD' && !existing.match.robots[1].playerName) {
            existing.match.robots[1].playerName = m.awayTeam;
          }
        }
        // When the opposing winning team arrives, reset every robot cleanly back to its starting kickoff place!
        if (enemyJustArrived) {
          if (existing.autoStartTimer !== null) {
            window.clearTimeout(existing.autoStartTimer);
            existing.autoStartTimer = null;
          }
          existing.autoStartAt = null;
          resetPositionsForKickoff(existing.match);
          existing.match.phase = 'READY';
          existing.lastLobbyPhase = 'READY';
          if (
            existing.sumoMatch &&
            existing.match.scoreHome === 0 &&
            existing.match.scoreAway === 0
          ) {
            existing.sumoMatch.scoreP1 = 0;
            existing.sumoMatch.scoreP2 = 0;
            existing.sumoMatch.roundNumber = 1;
            existing.sumoMatch.matchWinner = null;
            resetSumoRound(existing.sumoMatch, 'READY');
            existing.sumoMatch.p1Ready = Boolean(existing.cpuFilledSlots.p1);
            existing.sumoMatch.p2Ready = Boolean(existing.cpuFilledSlots.p2);
          }
          for (const r of existing.match.robots) {
            r.isReady = Boolean(existing.cpuFilledSlots[r.slot]);
          }
          const newlyArrivedSide: 'home' | 'away' | null =
            homeWasTbd && m.homeTeam !== 'TBD'
              ? 'home'
              : awayWasTbd && m.awayTeam !== 'TBD'
                ? 'away'
                : null;
          if (newlyArrivedSide) {
            const sideSlots = teamSlotsForSide(existing.match.mode, newlyArrivedSide);
            const effNow = getEffectiveSlotFlags(existing);
            const alreadyConnected = sideSlots.some((s) => Boolean(effNow.connectedSlots[s]));
            existing.awaitingNewSideFirstConnect = alreadyConnected ? null : newlyArrivedSide;
          }
          existing.host.resetReadyStates();
          metaVersionRef.current += 1;
          if (existing.roomId === spotlightRoomRef.current) {
            playOpponentArrived();
          }
        }
        const existingStakes = describeMatchStakes(m, bracketRef.current);
        setTargetScore(existing.match, m.targetScore !== undefined ? m.targetScore : targetScoreRef.current);
        existing.host.updateLobbyMeta(existing.match.mode, existing.teamNames, existing.match.phase, {
          waitingForOpponent,
          roomLabel: m.label,
          matchTitle: existingStakes.title,
          matchStakes: existingStakes.stakesLine,
          matchTone: existingStakes.tone,
          allowPlayerPause: true,
          tournamentStarted: tournamentStatusRef.current === 'STARTED',
          tournamentCountdown: tournamentCountdownRef.current,
        });
        if (enemyJustArrived || hiddenChanged) {
          existing.lastBroadcastAt = performance.now();
          existing.host.broadcastSpectatorFrame(buildSnapshot(existing, m, bracketRef.current));
        }
        scheduleAutoStartIfReady(existing);
        return existing;
      }

      if (backdropBagRef.current.length === 0) {
        const bag = [...ARENA_BACKDROPS];
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        backdropBagRef.current = bag;
      }
      const nextBackdrop = backdropBagRef.current.pop();
      const match = createInitialMatchState(m.mode, DEFAULT_SPEED_LEVEL, nextBackdrop);
      setTargetScore(match, m.targetScore !== undefined ? m.targetScore : targetScoreRef.current);
      // Fill CPU bots on any AI side (home or away, including Semifinals AI BYE)
      const sfAiCpuSlots: Partial<Record<PlayerSlot, boolean>> = {};
      const initCpuDifficultyBySide: { home?: CpuDifficulty; away?: CpuDifficulty } = {};
      if (homeIsAi || awayIsAi || m.isSfAiBye) {
        const homeDiff: CpuDifficulty | undefined = homeIsAi
          ? m.homeCpuDifficulty ?? parseNamedCpuTeam(m.homeTeam)?.difficulty ?? 'hard'
          : undefined;
        const awayDiff: CpuDifficulty | undefined =
          awayIsAi || m.isSfAiBye
            ? m.awayCpuDifficulty ?? parseNamedCpuTeam(m.awayTeam)?.difficulty ?? 'hard'
            : undefined;
        if (homeDiff) initCpuDifficultyBySide.home = homeDiff;
        if (awayDiff) initCpuDifficultyBySide.away = awayDiff;
        setCpuDifficulty(match, awayDiff ?? homeDiff ?? 'hard');
      }
      if (homeIsAi) {
        for (const s of teamSlotsForSide(m.mode, 'home')) {
          sfAiCpuSlots[s] = true;
        }
        for (const r of match.robots) {
          if (r.team === 'home') {
            r.playerName = m.homeTeam;
            r.isReady = true;
          }
        }
      }
      if (awayIsAi || m.isSfAiBye) {
        for (const s of teamSlotsForSide(m.mode, 'away')) {
          sfAiCpuSlots[s] = true;
        }
        for (const r of match.robots) {
          if (r.team === 'away') {
            r.playerName = m.awayTeam || SF_AI_HARD_NAME;
            r.isReady = true;
          }
        }
      }
      const savedSnap =
        savedLiveSnapshotsRef.current[m.id] ??
        initialSaved.current.liveRoomSnapshotsByMatchId?.[m.id];
      match.scoreHome = Math.max(m.scoreHome ?? 0, savedSnap?.scoreHome ?? 0);
      match.scoreAway = Math.max(m.scoreAway ?? 0, savedSnap?.scoreAway ?? 0);
      if (
        savedSnap &&
        typeof savedSnap.matchTimeRemaining === 'number' &&
        Number.isFinite(savedSnap.matchTimeRemaining)
      ) {
        match.matchTimeRemaining = Math.max(0, savedSnap.matchTimeRemaining);
      }
      if (savedSnap?.overtime) {
        match.overtime = true;
      }
      const shouldRestoreFinished = m.status === 'FINISHED';
      const shouldRestorePaused =
        !shouldRestoreFinished &&
        tournamentStatusRef.current === 'PAUSED' &&
        (savedSnap?.phase === 'PAUSED' ||
          savedSnap?.phase === 'PLAYING' ||
          savedSnap?.phase === 'COUNTDOWN' ||
          m.status === 'LIVE' ||
          match.scoreHome > 0 ||
          match.scoreAway > 0 ||
          !waitingForOpponent);
      const wasAlreadyLive =
        savedSnap?.phase === 'PLAYING' ||
        savedSnap?.phase === 'COUNTDOWN' ||
        m.status === 'LIVE' ||
        match.scoreHome > 0 ||
        match.scoreAway > 0;
      const shouldAutoResumeLive =
        !shouldRestoreFinished &&
        !shouldRestorePaused &&
        tournamentStatusRef.current === 'STARTED' &&
        !waitingForOpponent &&
        wasAlreadyLive;
      match.phase = shouldRestoreFinished
        ? 'GAME_OVER'
        : shouldRestorePaused
          ? 'PAUSED'
          : shouldAutoResumeLive
            ? 'PLAYING'
            : 'READY';
      const restoredPrePausePhase: MatchPhase | null = shouldRestorePaused
        ? (savedSnap?.prePausePhase ??
          (savedSnap?.phase && savedSnap.phase !== 'PAUSED' ? savedSnap.phase : 'PLAYING'))
        : null;
      // Empty any TBD side on initial Waiting Room creation
      for (const r of match.robots) {
        r.hidden =
          (!homeIsAi && r.team === 'home' && (m.homeTeam === 'TBD' || m.homeTeam === 'BYE')) ||
          (!awayIsAi && !m.isSfAiBye && r.team === 'away' && (m.awayTeam === 'TBD' || m.awayTeam === 'BYE'));
      }

      const initTeams = { home: m.homeTeam, away: m.awayTeam };
      const restoredSumoMatch =
        activeGameTypeRef.current === 'sumo'
          ? (() => {
              const sm = createInitialSumoMatch({
                playMode: '1v1-local',
                difficulty: initCpuDifficultyBySide.away ?? 'medium',
                targetWins: Math.max(1, match.targetScore ?? 2),
              });
              sm.scoreP1 = match.scoreHome;
              sm.scoreP2 = match.scoreAway;
              sm.roundNumber = Math.max(1, match.scoreHome + match.scoreAway + 1);
              if (shouldRestoreFinished) {
                sm.phase = 'MATCH_OVER';
                sm.matchWinner =
                  m.winner === 'home'
                    ? 'p1'
                    : m.winner === 'away'
                      ? 'p2'
                      : match.scoreHome >= match.scoreAway
                        ? 'p1'
                        : 'p2';
              }
              if (
                savedSnap &&
                typeof savedSnap.matchTimeRemaining === 'number' &&
                Number.isFinite(savedSnap.matchTimeRemaining)
              ) {
                sm.roundTimeLeft = Math.max(0, savedSnap.matchTimeRemaining);
              }
              return sm;
            })()
          : undefined;
      const rt: RoomRuntime = {
        roomId: m.roomId,
        matchId: m.id,
        label: m.label,
        isWaitingStage,
        waitingForOpponent,
        match,
        sumoMatch: restoredSumoMatch,
        host: null as unknown as ArenaWirelessHost,
        status: null,
        relayedConnectedSlots: {
          p1: false,
          p2: false,
          p3: false,
          p4: false,
          p5: false,
          p6: false,
          p7: false,
          p8: false,
          p9: false,
          p10: false,
        },
        relayedReadySlots: {
          p1: false,
          p2: false,
          p3: false,
          p4: false,
          p5: false,
          p6: false,
          p7: false,
          p8: false,
          p9: false,
          p10: false,
        },
        teamNames: initTeams,
        remoteSlots: {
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
        },
        lastLobbyPhase: match.phase,
        autoStartTimer: null,
        autoStartAt: null,
        countdownHomeHadPlayers: false,
        countdownAwayHadPlayers: false,
        awaitingNewSideFirstConnect: null,
        lastBroadcastAt: 0,
        lastMetaBroadcastAt: 0,
        lastMetaVersion: 0,
        finishedReported: shouldRestoreFinished,
        finishedAt: shouldRestoreFinished ? Date.now() : null,
        byeAiActive: false,
        screenMutedBySide: {},
        prePausePhase: restoredPrePausePhase,
        cpuFilledSlots: sfAiCpuSlots,
        cpuDifficultyBySide: initCpuDifficultyBySide,
        flippedSlots: {},
        chaseSlots: {},
      };

      const roomId = m.roomId;
      const persistedRoomCode =
        initialSaved.current.roomCodesByMatchId?.[m.id] ||
        loadSavedTournamentState(7, tournamentId)?.roomCodesByMatchId?.[m.id];
      rt.host = createArenaWirelessHost({
        ...(persistedRoomCode ? { roomCode: persistedRoomCode } : {}),
        initialMode: m.mode,
        initialTeamNames: initTeams,
        initialMatchPhase: match.phase,
        onStatus: (status) => {
          const prevHumanSig = activeSlotsForMode(rt.match.mode)
            .filter((s) => Boolean(rt.status?.connectedSlots[s] || rt.relayedConnectedSlots[s]))
            .join(',');
          rt.status = status;
          if (status.hostReady && rt.onHostReadyCallbacks && rt.onHostReadyCallbacks.length > 0) {
            const cbs = rt.onHostReadyCallbacks.splice(0, rt.onHostReadyCallbacks.length);
            for (const cb of cbs) {
              try {
                cb();
              } catch {
                // ignore callback errors
              }
            }
          }
          const eff = getEffectiveSlotFlags(rt);
          const nextHumanSig = activeSlotsForMode(rt.match.mode)
            .filter((s) => Boolean(status.connectedSlots[s] || rt.relayedConnectedSlots[s]))
            .join(',');
          // If a Phone reconnects to an already-finished room, immediately re-deliver its cached transfer / champion packet!
          if (rt.match.phase === 'GAME_OVER' && (rt.pendingSlotTransfers || rt.pendingTeamTransfers)) {
            let reDeliveredAny = false;
            for (const s of activeSlotsForMode(rt.match.mode)) {
              if (!status.connectedSlots[s]) continue;
              const prof = status.profiles[s];
              const profTeamKey = prof?.teamName?.trim().toUpperCase() || '';
              const profPlayerKey = prof?.playerName?.trim().toUpperCase() || '';
              const pending =
                rt.pendingSlotTransfers?.[s] ??
                (profTeamKey ? rt.pendingTeamTransfers?.[profTeamKey] : undefined) ??
                (profPlayerKey ? rt.pendingTeamTransfers?.[profPlayerKey] : undefined);
              if (pending) {
                rt.host.transferSlot(
                  s,
                  pending.targetRoomCode,
                  pending.targetSlot,
                  pending.targetMode,
                  pending.bannerText,
                  pending.meta,
                );
                reDeliveredAny = true;
              }
            }
            if (reDeliveredAny) {
              rt.host.broadcastTournamentMeta(
                buildRoomDirectory(bracketRef.current, roomsRef.current),
                buildBracketDirectory(bracketRef.current, roomsRef.current),
              );
            }
          }
          if (rt.match.phase === 'GAME_OVER' && rt.pendingChampionNotices) {
            for (const s of activeSlotsForMode(rt.match.mode)) {
              const notice = rt.pendingChampionNotices[s];
              if (notice && status.connectedSlots[s]) {
                rt.host.notifyChampion(
                  s,
                  notice.championName,
                  notice.scoreHome,
                  notice.scoreAway,
                  notice.message,
                  notice.spectatorRoomCode,
                );
              }
            }
          }
          if (nextHumanSig !== prevHumanSig && nextHumanSig.length > 0 && rt.match.phase === 'READY') {
            const liveState = buildCurrentSavedState({ includeSyncedSlots: false });
            lastSelfBroadcastAtRef.current = Date.now();
            mgmtHubServerRef.current?.broadcastState(liveState);
            saveAndBroadcastTournamentState(liveState, tournamentId);
          }
          for (const s of ALL_SLOTS) {
            rt.remoteSlots[s].connected = eff.connectedSlots[s];
            if (!eff.connectedSlots[s]) {
              rt.remoteSlots[s].throttle = 0;
              rt.remoteSlots[s].turn = 0;
              rt.remoteSlots[s].active = false;
            }
            const robot = rt.match.robots.find((r) => r.slot === s);
            if (robot) {
              robot.isReady =
                tournamentStatusRef.current === 'STARTED' && Boolean(eff.readySlots[s]);
            }
          }

          // Live-sync direct-connected 2v2 / 3v3 player rosters into seedRooms & bracket (only when changed!)
          if (rt.match.mode === '2v2-cpu' || rt.match.mode === '3v3-cpu') {
            const hSlots = teamSlotsForSide(rt.match.mode, 'home');
            const aSlots = teamSlotsForSide(rt.match.mode, 'away');
            const hNames = hSlots
              .filter((s) => Boolean(eff.connectedSlots[s]))
              .map(
                (s) =>
                  status.profiles[s]?.playerName?.trim().toUpperCase().slice(0, 12) ||
                  `PLAYER ${s.slice(1)}`,
              );
            const aNames = aSlots
              .filter((s) => Boolean(eff.connectedSlots[s]))
              .map(
                (s) =>
                  status.profiles[s]?.playerName?.trim().toUpperCase().slice(0, 12) ||
                  `PLAYER ${s.slice(1)}`,
              );
            const curSeed = seedRoomsRef.current.find((sr) => sr.roomId === roomId);
            const prevHomeSig = (curSeed?.homePlayers ?? []).join('|');
            const prevAwaySig = (curSeed?.awayPlayers ?? []).join('|');
            const nextHomeSig = hNames.join('|');
            const nextAwaySig = aNames.join('|');
            if (curSeed && (prevHomeSig !== nextHomeSig || prevAwaySig !== nextAwaySig)) {
              const nextSeeds = seedRoomsRef.current.map((sr) =>
                sr.roomId === roomId
                  ? {
                      ...sr,
                      homePlayers: hNames.length > 0 ? hNames : undefined,
                      awayPlayers: aNames.length > 0 ? aNames : undefined,
                    }
                  : sr,
              );
              seedRoomsRef.current = nextSeeds;
              const nextB = bracketRef.current.map((bm) =>
                bm.id === rt.matchId
                  ? {
                      ...bm,
                      homePlayers: hNames.length > 0 ? hNames : undefined,
                      awayPlayers: aNames.length > 0 ? aNames : undefined,
                    }
                  : bm,
              );
              bracketRef.current = nextB;
              setSeedRooms(nextSeeds);
              setBracket(nextB);
            }
          }

          // When the first player of a newly arrived opposing team connects, enter a clean READY warmup with no stale ready flags
          if (rt.awaitingNewSideFirstConnect !== null) {
            const arrivalSlots = teamSlotsForSide(rt.match.mode, rt.awaitingNewSideFirstConnect);
            if (arrivalSlots.some((s) => status.connectedSlots[s])) {
              rt.awaitingNewSideFirstConnect = null;
              if (rt.match.phase === 'READY') {
                if (rt.autoStartTimer !== null) {
                  window.clearTimeout(rt.autoStartTimer);
                  rt.autoStartTimer = null;
                }
                const anyStaleReady = ALL_SLOTS.some((s) => status.readySlots[s]);
                for (const r of rt.match.robots) {
                  r.isReady = false;
                }
                if (anyStaleReady) {
                  rt.host.resetReadyStates();
                  return;
                }
              }
            }
          }

          // Countdown disconnect guard: if a team that had players drops to 0 connected during COUNTDOWN, abort cleanly to READY
          if (rt.match.phase === 'COUNTDOWN') {
            const homeSlots = teamSlotsForSide(rt.match.mode, 'home');
            const awaySlots = teamSlotsForSide(rt.match.mode, 'away');
            const homeNow = homeSlots.some((s) => Boolean(eff.connectedSlots[s]));
            const awayNow = awaySlots.some((s) => Boolean(eff.connectedSlots[s]));
            if (
              (rt.countdownHomeHadPlayers && !homeNow) ||
              (rt.countdownAwayHadPlayers && !awayNow)
            ) {
              rt.match.phase = 'READY';
              rt.match.countdownTimer = 0;
              rt.match.startFlashTimer = 0;
              rt.lastLobbyPhase = 'READY';
              rt.countdownHomeHadPlayers = false;
              rt.countdownAwayHadPlayers = false;
              for (const r of rt.match.robots) {
                r.vx = 0;
                r.vz = 0;
                r.omega = 0;
                r.pwmLeft = 0;
                r.pwmRight = 0;
                r.isReady = false;
              }
              metaVersionRef.current += 1;
              rt.host.resetReadyStates();
              rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, 'READY', {
                waitingForOpponent: rt.waitingForOpponent,
                roomLabel: rt.label,
                allowPlayerPause: true,
              });
              return;
            }
          }

          // Auto-start when Tournament has STARTED AND BOTH teams have >=1 connected+ready player AND all connected players are ready
          if (
            tournamentStatusRef.current === 'STARTED' &&
            rt.match.phase === 'READY' &&
            !rt.waitingForOpponent
          ) {
            if (areBothSidesReady(rt.match.mode, eff.connectedSlots, eff.readySlots)) {
              if (rt.autoStartTimer === null) {
                rt.autoStartTimer = window.setTimeout(() => {
                  rt.autoStartTimer = null;
                  const effNow = getEffectiveSlotFlags(rt);
                  if (
                    tournamentStatusRef.current === 'STARTED' &&
                    rt.match.phase === 'READY' &&
                    !rt.waitingForOpponent &&
                    areBothSidesReady(rt.match.mode, effNow.connectedSlots, effNow.readySlots)
                  ) {
                    startRoomMatch(roomId);
                  }
                }, AUTO_START_DELAY_MS);
              }
            } else if (rt.autoStartTimer !== null || rt.autoStartAt !== null) {
              if (rt.autoStartTimer !== null) {
                window.clearTimeout(rt.autoStartTimer);
                rt.autoStartTimer = null;
              }
              rt.autoStartAt = null;
            }
          } else if (rt.autoStartTimer !== null || rt.autoStartAt !== null) {
            if (rt.autoStartTimer !== null) {
              window.clearTimeout(rt.autoStartTimer);
              rt.autoStartTimer = null;
            }
            rt.autoStartAt = null;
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
          let stateMutated = false;

          // Keep 1v1 / 2v2 / 3v3 player name rosters synced when a player joins or renames in-game
          if (
            rt.match.mode === '2v2-cpu' ||
            rt.match.mode === '3v3-cpu' ||
            rt.match.mode === '2p-1v1'
          ) {
            const eff = getEffectiveSlotFlags(rt);
            const hSlots = teamSlotsForSide(rt.match.mode, 'home');
            const aSlots = teamSlotsForSide(rt.match.mode, 'away');
            const resolveName = (s: PlayerSlot) =>
              (s === profile.slot ? profile.playerName : rt.status?.profiles[s]?.playerName)
                ?.trim()
                .toUpperCase()
                .slice(0, 12) || `PLAYER ${s.slice(1)}`;
            const hNames = hSlots
              .filter((s) => s === profile.slot || Boolean(eff.connectedSlots[s]))
              .map(resolveName);
            const aNames = aSlots
              .filter((s) => s === profile.slot || Boolean(eff.connectedSlots[s]))
              .map(resolveName);
            const curSeed = seedRoomsRef.current.find((sr) => sr.roomId === roomId);
            const curBm = bracketRef.current.find((m) => m.id === rt.matchId);
            const prevHomeP = (curBm?.homePlayers ?? curSeed?.homePlayers ?? []).join('|');
            const prevAwayP = (curBm?.awayPlayers ?? curSeed?.awayPlayers ?? []).join('|');
            if (prevHomeP !== hNames.join('|') || prevAwayP !== aNames.join('|')) {
              const nextSeeds = seedRoomsRef.current.map((sr) =>
                sr.roomId === roomId
                  ? {
                      ...sr,
                      homePlayers: hNames.length > 0 ? hNames : undefined,
                      awayPlayers: aNames.length > 0 ? aNames : undefined,
                    }
                  : sr,
              );
              seedRoomsRef.current = nextSeeds;
              const nextB = bracketRef.current.map((m) =>
                m.id === rt.matchId
                  ? {
                      ...m,
                      homePlayers: hNames.length > 0 ? hNames : undefined,
                      awayPlayers: aNames.length > 0 ? aNames : undefined,
                    }
                  : m,
              );
              bracketRef.current = nextB;
              setSeedRooms(nextSeeds);
              setBracket(nextB);
              stateMutated = true;
            }
          }

          const rawGroup = profile.teamName?.trim().toUpperCase().slice(0, 14) || '';
          const rawPlayer = profile.playerName?.trim().toUpperCase().slice(0, 14) || '';
          const isInvalidTeam = (val: string) =>
            !val || isPlaceholderTeamName(val) || val === 'BYE';
          const isGenericPlayer = (val: string) =>
            isInvalidTeam(val) || /^PLAYER\s+\d+$/.test(val);

          const isHome =
            rt.match.mode === '5v5-cpu'
              ? profile.slot === 'p1' ||
                profile.slot === 'p2' ||
                profile.slot === 'p3' ||
                profile.slot === 'p4' ||
                profile.slot === 'p5'
              : rt.match.mode === '3v3-cpu'
                ? profile.slot === 'p1' || profile.slot === 'p2' || profile.slot === 'p3'
                : rt.match.mode === '2v2-cpu'
                  ? profile.slot === 'p1' || profile.slot === 'p2'
                  : profile.slot === 'p1';

          const currentSideTeam = (isHome ? rt.teamNames.home : rt.teamNames.away).trim().toUpperCase();
          const otherSideTeam = (isHome ? rt.teamNames.away : rt.teamNames.home).trim().toUpperCase();
          const currentSideIsOpenOrBye = isInvalidTeam(currentSideTeam);

          const resolvedTeam = !isGenericPlayer(rawGroup)
            ? rawGroup
            : rt.match.mode === '2p-1v1' && !isGenericPlayer(rawPlayer)
              ? rawPlayer
              : currentSideIsOpenOrBye && !isInvalidTeam(rawPlayer)
                ? rawPlayer
                : currentSideIsOpenOrBye
                  ? isHome
                    ? 'PLAYER 1'
                    : 'PLAYER 2'
                  : '';

          if (resolvedTeam) {
            if (resolvedTeam !== currentSideTeam && resolvedTeam !== otherSideTeam) {
              if (isHome) {
                rt.teamNames = { ...rt.teamNames, home: resolvedTeam };
              } else {
                rt.teamNames = { ...rt.teamNames, away: resolvedTeam };
              }
              const nextHomeName = isHome ? resolvedTeam : rt.teamNames.home;
              const nextAwayName = isHome ? rt.teamNames.away : resolvedTeam;
              const bothSidesNowFilled =
                !isInvalidTeam(nextHomeName) && !isInvalidTeam(nextAwayName);
              if (bothSidesNowFilled && rt.waitingForOpponent) {
                rt.waitingForOpponent = false;
              }
              const nextBracket = bracketRef.current.map((bmNode) =>
                bmNode.id === rt.matchId
                  ? {
                      ...bmNode,
                      ...(isHome ? { homeTeam: resolvedTeam } : { awayTeam: resolvedTeam }),
                      ...(bothSidesNowFilled ? { isBye: false } : {}),
                    }
                  : bmNode,
              );
              const nextSeeds = seedRoomsRef.current.map((sr) =>
                sr.roomId === roomId
                  ? isHome
                    ? { ...sr, homeTeam: resolvedTeam }
                    : { ...sr, awayTeam: resolvedTeam }
                  : sr,
              );
              bracketRef.current = nextBracket;
              seedRoomsRef.current = nextSeeds;
              setBracket(nextBracket);
              setSeedRooms(nextSeeds);
              rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
                waitingForOpponent: rt.waitingForOpponent,
                roomLabel: rt.label,
                allowPlayerPause: true,
                tournamentStarted: tournamentStatusRef.current === 'STARTED',
                tournamentCountdown: tournamentCountdownRef.current,
              });
              if (bothSidesNowFilled && tournamentStatusRef.current === 'STARTED') {
                scheduleAutoStartIfReadyRef.current(rt);
              }
              stateMutated = true;
            }
          }

          if (stateMutated) {
            metaVersionRef.current += 1;
            const st = buildCurrentSavedState();
            lastSelfBroadcastAtRef.current = Date.now();
            upsertTournamentSlot(activeSlotIdRef.current, st);
            mgmtHubServerRef.current?.broadcastState(st);
            saveAndBroadcastTournamentState(st, tournamentId);
          }

          const updatedBm = bracketRef.current.find((m) => m.id === rt.matchId);
          // Push updated robot colors, team name & nameplate immediately
          if (rt.host.getTotalConnectionCount() > 0) {
            rt.lastBroadcastAt = performance.now();
            rt.host.broadcastSpectatorFrame(buildSnapshot(rt, updatedBm));
          }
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
          // WebSocket onmessage is NOT timer-throttled by Brave/Chrome in background tabs!
          // Immediately tick physics & broadcast 30Hz frames on incoming drive packets whenever Management is hidden!
          if (document.hidden) {
            const now = performance.now();
            if (now - lastBgDriveStepAtRef.current >= 22) {
              lastBgDriveStepAtRef.current = now;
              stepAllRoomsRef.current?.(now, false);
            }
          }
        },
        onAction: (pkt) => {
          if (pkt.action === 'repair_progress' && pkt.payload) {
            try {
              const parsed = JSON.parse(pkt.payload) as {
                stage: 'wheels' | 'battery';
                wheelL: boolean;
                wheelR: boolean;
                bat1: boolean;
                bat2: boolean;
              };
              updateRobotRepairProgress(rt.match, pkt.slot, parsed);
            } catch {
              // ignore malformed payload
            }
            return;
          }
          if (pkt.action === 'repair_complete') {
            if (repairRobot(rt.match, pkt.slot)) {
              const nextBroken: Partial<
                Record<PlayerSlot, { stage: 'wheels' | 'battery'; wheelL: boolean; wheelR: boolean; bat1: boolean; bat2: boolean }>
              > = {};
              for (const r of rt.match.robots) {
                if (r.broken && !r.hidden) {
                  nextBroken[r.slot] = r.repairProgress ?? {
                    stage: 'wheels',
                    wheelL: false,
                    wheelR: false,
                    bat1: false,
                    bat2: false,
                  };
                }
              }
              rt.lastBrokenSig = JSON.stringify(nextBroken);
              rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
                waitingForOpponent: rt.waitingForOpponent,
                roomLabel: rt.label,
                allowPlayerPause: true,
                tournamentStarted: tournamentStatusRef.current === 'STARTED',
                tournamentCountdown: tournamentCountdownRef.current,
                brokenSlots: nextBroken,
              });
            }
            return;
          }
          if (pkt.action === 'screen_audio') {
            const side: 'home' | 'away' =
              pkt.slot === 'p1' ||
              (rt.match.mode === '2v2-cpu' && pkt.slot === 'p2') ||
              (rt.match.mode === '3v3-cpu' && (pkt.slot === 'p2' || pkt.slot === 'p3')) ||
              (rt.match.mode === '5v5-cpu' &&
                (pkt.slot === 'p2' || pkt.slot === 'p3' || pkt.slot === 'p4' || pkt.slot === 'p5'))
                ? 'home'
                : 'away';
            const isMutedFlag = pkt.payload === 'muted' || pkt.payload === 'true';
            if (rt.screenMutedBySide[side] !== isMutedFlag) {
              rt.screenMutedBySide = { ...rt.screenMutedBySide, [side]: isMutedFlag };
              rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
                waitingForOpponent: rt.waitingForOpponent,
                roomLabel: rt.label,
                allowPlayerPause: true,
                tournamentStarted: tournamentStatusRef.current === 'STARTED',
                tournamentCountdown: tournamentCountdownRef.current,
                screenMutedBySide: { ...rt.screenMutedBySide },
              });
            }
            return;
          }
          if (pkt.action === 'flip_camera') {
            let nextFlip = !Boolean(rt.flippedSlots[pkt.slot]);
            if (pkt.payload) {
              try {
                const parsed = JSON.parse(pkt.payload) as { flipped?: boolean };
                if (typeof parsed.flipped === 'boolean') nextFlip = parsed.flipped;
              } catch {
                // toggle fallback
              }
            }
            const side: 'home' | 'away' = teamSlotsForSide(rt.match.mode, 'away').includes(pkt.slot)
              ? 'away'
              : 'home';
            for (const s of teamSlotsForSide(rt.match.mode, side)) {
              rt.flippedSlots[s] = nextFlip;
            }
            return;
          }
          // Allow any connected player in this room to Pause (in PLAYING, COUNTDOWN, or READY) or Resume (if not globally paused by Management)
          if (pkt.action !== 'pause') return;
          if (
            rt.match.phase === 'PLAYING' ||
            rt.match.phase === 'COUNTDOWN' ||
            rt.match.phase === 'READY'
          ) {
            rt.prePausePhase = rt.match.phase;
            rt.match.phase = 'PAUSED';
            rt.lastLobbyPhase = 'PAUSED';
            for (const r of rt.match.robots) {
              r.vx = 0;
              r.vz = 0;
              r.omega = 0;
              r.pwmLeft = 0;
              r.pwmRight = 0;
            }
            rt.match.ball.vx = 0;
            rt.match.ball.vz = 0;
            rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, 'PAUSED', {
              waitingForOpponent: rt.waitingForOpponent,
              roomLabel: rt.label,
              allowPlayerPause: true,
              tournamentStarted: tournamentStatusRef.current === 'STARTED',
              tournamentCountdown: tournamentCountdownRef.current,
            });
            const mNode = bracketRef.current.find((bm) => bm.id === rt.matchId);
            rt.lastBroadcastAt = performance.now();
            rt.host.broadcastSpectatorFrame(buildSnapshot(rt, mNode));
            metaVersionRef.current += 1;
          } else if (
            rt.match.phase === 'PAUSED' &&
            tournamentStatusRef.current !== 'PAUSED'
          ) {
            if (rt.prePausePhase === 'READY') {
              rt.match.phase = 'READY';
              rt.lastLobbyPhase = 'READY';
            } else {
              resumeCountdownFromPause(rt.match);
              rt.lastLobbyPhase = 'COUNTDOWN';
            }
            rt.prePausePhase = null;
            rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
              waitingForOpponent: rt.waitingForOpponent,
              roomLabel: rt.label,
              allowPlayerPause: true,
              tournamentStarted: tournamentStatusRef.current === 'STARTED',
              tournamentCountdown: tournamentCountdownRef.current,
            });
            const mNode = bracketRef.current.find((bm) => bm.id === rt.matchId);
            rt.lastBroadcastAt = performance.now();
            rt.host.broadcastSpectatorFrame(buildSnapshot(rt, mNode));
            metaVersionRef.current += 1;
          }
        },
      });

      const initStakes = describeMatchStakes(m, bracketRef.current);
      rt.host.updateLobbyMeta(m.mode, initTeams, match.phase, {
        waitingForOpponent,
        roomLabel: m.label,
        matchTitle: initStakes.title,
        matchStakes: initStakes.stakesLine,
        matchTone: initStakes.tone,
        allowPlayerPause: true,
        controlPolicy: controlPolicyRef.current,
        tournamentStarted: tournamentStatusRef.current === 'STARTED',
        tournamentCountdown: tournamentCountdownRef.current,
      });

      roomsRef.current.set(roomId, rt);
      metaVersionRef.current += 1;
      if (match.phase === 'READY') {
        scheduleAutoStartIfReady(rt);
      }
      return rt;
    },
    [scheduleAutoStartIfReady, startRoomMatch],
  );

  // Advance winner, handle BYE pass-through, Grand Final Champion celebration, and AUTO-TRANSFER winning players!
  const handleMatchComplete = useCallback(
    (
      roomId: number,
      scoreHome: number,
      scoreAway: number,
      forcedWinner?: 'home' | 'away',
      options?: {
        skipLoserPlacement?: boolean;
        disqualifiedReason?: string;
        forceReconcile?: boolean;
      },
    ) => {
      const sourceRt = roomsRef.current.get(roomId);
      const currentBracket = bracketRef.current;
      const finishedMatch = currentBracket.find(
        (m) =>
          m.roomId === roomId &&
          (options?.forceReconcile || m.status !== 'FINISHED' || m.winner === null),
      );
      if (!finishedMatch) return;

      const winner: 'home' | 'away' = forcedWinner ?? (scoreHome >= scoreAway ? 'home' : 'away');
      const loser: 'home' | 'away' = winner === 'home' ? 'away' : 'home';
      const winnerName = winner === 'home' ? finishedMatch.homeTeam : finishedMatch.awayTeam;
      const winnerClientId =
        winner === 'home' ? finishedMatch.homeClientId : finishedMatch.awayClientId;
      const winnerPlayers =
        winner === 'home' ? finishedMatch.homePlayers : finishedMatch.awayPlayers;

      const { passedByeIds, destMatch, destSide } = resolveDestinationAfterWin(
        currentBracket,
        finishedMatch.id,
      );
      const {
        passedByeIds: loserPassedByeIds,
        destMatch: loserDestMatch,
        destSide: loserDestSide,
      } = resolveDestinationAfterLoss(currentBracket, finishedMatch.id);
      const loserNameForBracket = winner === 'home' ? finishedMatch.awayTeam : finishedMatch.homeTeam;
      const loserClientId =
        winner === 'home' ? finishedMatch.awayClientId : finishedMatch.homeClientId;
      const loserPlayers =
        winner === 'home' ? finishedMatch.awayPlayers : finishedMatch.homePlayers;

      // Semifinals Exclusive Hard-Mode AI BYE Mechanics (STRICTLY scoped to actual isSfAiBye matches!):
      // - If bare auto-BYE "CPU" wins SF, AI does NOT move to Grand Final!
      //   Instead: Grand Final's AI side becomes BYE (the other SF winner automatically wins 1st Place!),
      //   and the conditional 3rd Place Match adjusts into a 2nd Place Match (2nd / 3rd) between both SF losers!
      // - If real team/test-CPU beats auto-BYE "CPU" in SF, winner advances to Grand Final normally and
      //   the other SF loser secures 3rd Place immediately (zero hanging TBD!).
      // - Manually added numbered test CPUs (Erovoutika AI Easy/Medium/Hard <N>) advance normally like real teams!
      const isSfAiMatch = Boolean(finishedMatch.isSfAiBye);
      const aiSide: 'home' | 'away' | null = isSfAiMatch
        ? isSfAutoByeAiName(finishedMatch.awayTeam)
          ? 'away'
          : isSfAutoByeAiName(finishedMatch.homeTeam)
            ? 'home'
            : null
        : null;
      const aiWonSemifinal = Boolean(isSfAiMatch && aiSide && winner === aiSide);
      const humanBeatSfAi = Boolean(isSfAiMatch && aiSide && winner !== aiSide);
      const winnerCpuDiff: CpuDifficulty | undefined = isNamedAddedCpu(winnerName)
        ? (winner === 'home' ? finishedMatch.homeCpuDifficulty : finishedMatch.awayCpuDifficulty) ??
          parseNamedCpuTeam(winnerName)?.difficulty
        : undefined;
      const loserCpuDiff: CpuDifficulty | undefined = isNamedAddedCpu(loserNameForBracket)
        ? (loser === 'home' ? finishedMatch.homeCpuDifficulty : finishedMatch.awayCpuDifficulty) ??
          parseNamedCpuTeam(loserNameForBracket)?.difficulty
        : undefined;

      // Synchronously compute and commit nextBracket to bracketRef BEFORE calling setBracket / ensureRoomRuntime
      // so two rooms finishing in the same rAF tick never overwrite each other back to 'TBD'!
      let autoChampionGrandFinal: { matchId: string; champSide: 'home' | 'away'; champName: string } | null = null;
      const rawNextBracket: BracketMatch[] = currentBracket.map((m) => {
        if (m.id === finishedMatch.id) {
          return { ...m, scoreHome, scoreAway, status: 'FINISHED', winner };
        }
        if (!aiWonSemifinal && passedByeIds.includes(m.id)) {
          return {
            ...m,
            homeTeam: winnerName,
            homeClientId: winnerClientId,
            homePlayers: winnerPlayers,
            status: 'FINISHED',
            winner: 'home',
          };
        }
        if (!humanBeatSfAi && loserPassedByeIds.includes(m.id)) {
          return {
            ...m,
            homeTeam: loserNameForBracket,
            homeClientId: loserClientId,
            homePlayers: loserPlayers,
            status: 'FINISHED',
            winner: 'home',
          };
        }
        if (destMatch && destSide && m.id === destMatch.id) {
          if (aiWonSemifinal) {
            // AI does NOT enter Grand Final! Mark AI side as BYE; if other human finalist is already here, crown them 1st!
            const updatedGf =
              destSide === 'home'
                ? { ...m, homeTeam: 'BYE', homeClientId: undefined, homePlayers: undefined }
                : { ...m, awayTeam: 'BYE', awayClientId: undefined, awayPlayers: undefined };
            const otherSide: 'home' | 'away' = destSide === 'home' ? 'away' : 'home';
            const otherTeam = otherSide === 'home' ? updatedGf.homeTeam : updatedGf.awayTeam;
            if (!isPlaceholderTeamName(otherTeam) && otherTeam !== 'BYE' && !isSfAutoByeAiName(otherTeam)) {
              autoChampionGrandFinal = { matchId: m.id, champSide: otherSide, champName: otherTeam };
              return { ...updatedGf, status: 'FINISHED', winner: otherSide };
            }
            return updatedGf;
          }
          const updatedDestNode =
            destSide === 'home'
              ? {
                  ...m,
                  homeTeam: winnerName,
                  homeClientId: winnerClientId,
                  homePlayers: winnerPlayers,
                  homeCpuDifficulty: winnerCpuDiff,
                }
              : {
                  ...m,
                  awayTeam: winnerName,
                  awayClientId: winnerClientId,
                  awayPlayers: winnerPlayers,
                  awayCpuDifficulty: winnerCpuDiff,
                };
          // If the other SF was already won by EIRA AI (HARD) so the opposite Grand Final side is 'BYE',
          // this human SF winner automatically wins 1st Place (Champion)!
          const oppTeam = destSide === 'home' ? updatedDestNode.awayTeam : updatedDestNode.homeTeam;
          if (
            isGrandFinalBracketMatch(m) &&
            oppTeam === 'BYE'
          ) {
            autoChampionGrandFinal = { matchId: m.id, champSide: destSide, champName: winnerName };
            return { ...updatedDestNode, status: 'FINISHED', winner: destSide };
          }
          return updatedDestNode;
        }
        if (loserDestMatch && loserDestSide && m.id === loserDestMatch.id) {
          if (options?.skipLoserPlacement) {
            // Disqualified team never enters placement bracket
            return m;
          }
          if (humanBeatSfAi) {
            // Auto-BYE SF AI lost -> no real loser enters conditional 3rd/2nd decider.
            // Mark AI side as BYE; if the other SF loser is already here, immediately award them 3rd Place!
            const updatedThird =
              loserDestSide === 'home'
                ? { ...m, homeTeam: 'BYE', homeClientId: undefined, homePlayers: undefined }
                : { ...m, awayTeam: 'BYE', awayClientId: undefined, awayPlayers: undefined };
            const otherSide: 'home' | 'away' = loserDestSide === 'home' ? 'away' : 'home';
            const otherTeam = otherSide === 'home' ? updatedThird.homeTeam : updatedThird.awayTeam;
            if (!isPlaceholderTeamName(otherTeam) && otherTeam !== 'BYE' && !isSfAutoByeAiName(otherTeam)) {
              return {
                ...updatedThird,
                label: '3rd Place (Secured)',
                placementBadge: '3RD PLACE SECURED',
                winnerPlacement: 3,
                loserPlacement: undefined,
                status: 'FINISHED',
                winner: otherSide,
              };
            }
            return {
              ...updatedThird,
              label: '3rd Place (Secured)',
              placementBadge: '3RD PLACE SECURED',
              winnerPlacement: 3,
              loserPlacement: undefined,
            };
          }
          const upgradedTier = aiWonSemifinal && m.placementTier === '3rd-place' ? '2nd-place' : m.placementTier;
          const upgradedLabel = aiWonSemifinal && m.placementTier === '3rd-place' ? '2nd Place Match' : m.label;
          const upgradedBadge = aiWonSemifinal && m.placementTier === '3rd-place' ? '2ND / 3RD' : m.placementBadge;
          const upgradedWinnerPlace = aiWonSemifinal && m.placementTier === '3rd-place' ? 2 : m.winnerPlacement;
          const upgradedLoserPlace = aiWonSemifinal && m.placementTier === '3rd-place' ? 3 : m.loserPlacement;
          const updatedLoserNode: BracketMatch =
            loserDestSide === 'home'
              ? {
                  ...m,
                  placementTier: upgradedTier,
                  label: upgradedLabel,
                  placementBadge: upgradedBadge,
                  winnerPlacement: upgradedWinnerPlace,
                  loserPlacement: upgradedLoserPlace,
                  homeTeam: loserNameForBracket,
                  homeClientId: loserClientId,
                  homePlayers: loserPlayers,
                  homeCpuDifficulty: loserCpuDiff,
                }
              : {
                  ...m,
                  placementTier: upgradedTier,
                  label: upgradedLabel,
                  placementBadge: upgradedBadge,
                  winnerPlacement: upgradedWinnerPlace,
                  loserPlacement: upgradedLoserPlace,
                  awayTeam: loserNameForBracket,
                  awayClientId: loserClientId,
                  awayPlayers: loserPlayers,
                  awayCpuDifficulty: loserCpuDiff,
                };
          // If the opposing slot on conditional 3rd Place Match is already BYE (because the other SF winner beat SF AI),
          // immediately award this SF loser 3rd Place with no hanging TBD!
          const oppOnLoserDest =
            loserDestSide === 'home' ? updatedLoserNode.awayTeam : updatedLoserNode.homeTeam;
          if (m.placementTier === '3rd-place' && oppOnLoserDest === 'BYE') {
            return {
              ...updatedLoserNode,
              label: '3rd Place (Secured)',
              placementBadge: '3RD PLACE SECURED',
              winnerPlacement: 3,
              loserPlacement: undefined,
              status: 'FINISHED',
              winner: loserDestSide,
            };
          }
          return updatedLoserNode;
        }
        return m;
      });
      const nextBracket = reconcileBracketFinishedMatches(
        rawNextBracket,
        roomsRef.current,
      ).bracket;
      bracketRef.current = nextBracket;
      metaVersionRef.current += 1;
      setBracket(nextBracket);
      const allMatchesDone =
        nextBracket.length > 0 &&
        nextBracket.every((bm) => bm.isBye || bm.status === 'FINISHED');
      const transitionedToFinished =
        allMatchesDone && tournamentStatusRef.current !== 'FINISHED';
      if (transitionedToFinished) {
        tournamentStatusRef.current = 'FINISHED';
        tournamentCountdownRef.current = null;
        tournamentLockedRef.current = true;
        setTournamentStatus('FINISHED');
        setTournamentCountdown(null);
        setTournamentLocked(true);
      } else if (
        !allMatchesDone &&
        (tournamentStatusRef.current === 'STANDBY' || tournamentStatusRef.current === 'COUNTDOWN')
      ) {
        // Once any non-BYE match finishes (e.g. Walkover), promote tournament to STARTED so next-round rooms
        // (Semifinals / Grand Final / 3rd Place) ALWAYS open in READY (never STANDBY)!
        tournamentStatusRef.current = 'STARTED';
        tournamentCountdownRef.current = null;
        tournamentLockedRef.current = true;
        setTournamentStatus('STARTED');
        setTournamentCountdown(null);
        setTournamentLocked(true);
        syncTournamentGateToAllRooms(true, null);
      }
      // If Grand Final was auto-decided because EIRA AI (HARD) won the other SF, celebrate & archive the Champion!
      if (autoChampionGrandFinal) {
        const champInfo = autoChampionGrandFinal as {
          matchId: string;
          champSide: 'home' | 'away';
          champName: string;
        };
        const autoChampMsg = `🏆 ${champInfo.champName} IS THE TOURNAMENT CHAMPION! (AI Hard won the other Semifinal — automatic 1st Place!)`;
        const gfMatch = nextBracket.find((bm) => bm.id === champInfo.matchId);
        const gfRt = gfMatch && gfMatch.roomId !== null ? roomsRef.current.get(gfMatch.roomId) : undefined;
        if (gfRt) {
          gfRt.pendingChampionNotices = gfRt.pendingChampionNotices ?? {};
          const champSlots = teamSlotsForSide(gfRt.match.mode, champInfo.champSide);
          for (const cs of champSlots) {
            gfRt.pendingChampionNotices[cs] = {
              championName: champInfo.champName,
              scoreHome,
              scoreAway,
              message: autoChampMsg,
              spectatorRoomCode: gfRt.host.roomCode,
            };
            gfRt.host.notifyChampion(
              cs,
              champInfo.champName,
              scoreHome,
              scoreAway,
              autoChampMsg,
              gfRt.host.roomCode,
            );
          }
        }
        // Also notify the winner directly in sourceRt if they just finished SF 1!
        if (!aiWonSemifinal && sourceRt) {
          sourceRt.pendingChampionNotices = sourceRt.pendingChampionNotices ?? {};
          const winSlotsNow = teamSlotsForSide(sourceRt.match.mode, winner);
          for (const ws of winSlotsNow) {
            sourceRt.pendingChampionNotices[ws] = {
              championName: champInfo.champName,
              scoreHome,
              scoreAway,
              message: autoChampMsg,
              spectatorRoomCode: sourceRt.host.roomCode,
            };
            sourceRt.host.notifyChampion(
              ws,
              champInfo.champName,
              scoreHome,
              scoreAway,
              autoChampMsg,
              sourceRt.host.roomCode,
            );
          }
        }
      }

      if (!sourceRt) {
        const isGfWithoutRt = isGrandFinalBracketMatch(finishedMatch) || Boolean(autoChampionGrandFinal);
        if (transitionedToFinished || isGfWithoutRt) {
          const doneState = buildCurrentSavedState();
          doneState.bracket = nextBracket;
          if (allMatchesDone) {
            doneState.tournamentStatus = 'FINISHED';
            doneState.tournamentCountdown = null;
            doneState.tournamentLocked = true;
          }
          const archivedDone = archiveCurrentTournament(doneState);
          archivedDone.bracket = nextBracket;
          if (
            archivedDone.archivedTournaments &&
            archivedDone.archivedTournaments.length !== archivedTournamentsRef.current.length
          ) {
            archivedTournamentsRef.current = archivedDone.archivedTournaments;
            setArchivedTournaments(archivedDone.archivedTournaments);
          }
          const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, archivedDone);
          tournamentSlotsRef.current = updatedBundle.slots;
          setTournamentSlots(updatedBundle.slots);
          archivedDone.availableTournaments = buildPublicTournamentSummaries(
            updatedBundle.slots,
            activeSlotIdRef.current,
          );
          archivedDone.syncedSlots = updatedBundle.slots;
          lastSelfBroadcastAtRef.current = Date.now();
          mgmtHubServerRef.current?.broadcastState(archivedDone);
          saveAndBroadcastTournamentState(archivedDone, tournamentId);
          if (isGfWithoutRt) {
            window.setTimeout(() => {
              const confirmState = buildCurrentSavedState();
              confirmState.bracket = reconcileBracketFinishedMatches(
                bracketRef.current,
                roomsRef.current,
              ).bracket;
              confirmState.syncedSlots = tournamentSlotsRef.current;
              confirmState.availableTournaments = buildPublicTournamentSummaries(
                tournamentSlotsRef.current,
                activeSlotIdRef.current,
              );
              lastSelfBroadcastAtRef.current = Date.now();
              mgmtHubServerRef.current?.broadcastState(confirmState);
              saveAndBroadcastTournamentState(confirmState, tournamentId);
            }, 250);
          }
        } else {
          const fallbackState = buildCurrentSavedState();
          fallbackState.bracket = nextBracket;
          lastSelfBroadcastAtRef.current = Date.now();
          mgmtHubServerRef.current?.broadcastState(fallbackState);
          saveAndBroadcastTournamentState(fallbackState, tournamentId);
        }
        return;
      }

      if (sourceRt.autoStartTimer !== null) {
        window.clearTimeout(sourceRt.autoStartTimer);
        sourceRt.autoStartTimer = null;
      }
      sourceRt.finishedReported = true;
      sourceRt.finishedAt = sourceRt.finishedAt ?? Date.now();
      sourceRt.match.scoreHome = scoreHome;
      sourceRt.match.scoreAway = scoreAway;
      sourceRt.match.phase = 'GAME_OVER';
      if (sourceRt.sumoMatch) {
        sourceRt.sumoMatch.scoreP1 = scoreHome;
        sourceRt.sumoMatch.scoreP2 = scoreAway;
        sourceRt.sumoMatch.phase = 'MATCH_OVER';
        sourceRt.sumoMatch.matchWinner = winner === 'home' ? 'p1' : 'p2';
        sourceRt.sumoMatch.bots[0].vx = 0;
        sourceRt.sumoMatch.bots[0].vz = 0;
        sourceRt.sumoMatch.bots[0].omega = 0;
        sourceRt.sumoMatch.bots[1].vx = 0;
        sourceRt.sumoMatch.bots[1].vz = 0;
        sourceRt.sumoMatch.bots[1].omega = 0;
      }
      sourceRt.lastLobbyPhase = 'GAME_OVER';
      for (const r of sourceRt.match.robots) {
        r.vx = 0;
        r.vz = 0;
        r.omega = 0;
        r.pwmLeft = 0;
        r.pwmRight = 0;
        r.isReady = false;
      }
      const finishedStakes = describeMatchStakes(finishedMatch, nextBracket);
      sourceRt.host.updateLobbyMeta(sourceRt.match.mode, sourceRt.teamNames, 'GAME_OVER', {
        waitingForOpponent: false,
        roomLabel: sourceRt.label,
        matchTitle: finishedStakes.title,
        matchStakes: finishedStakes.stakesLine,
        matchTone: finishedStakes.tone,
        allowPlayerPause: true,
        tournamentStarted: tournamentStatusRef.current === 'STARTED',
        tournamentCountdown: tournamentCountdownRef.current,
      });

      const updatedFinished = nextBracket.find((m) => m.id === finishedMatch.id);
      let destRt: RoomRuntime | null = null;
      // Only advance/transfer winning human players if AI didn't win SF (and skip auto-finished walkover GF)
      const updatedDest =
        !aiWonSemifinal && destMatch ? nextBracket.find((m) => m.id === destMatch.id) ?? null : null;
      if (updatedDest && destSide && updatedDest.roomId !== null && updatedDest.status !== 'FINISHED') {
        destRt = ensureRoomRuntime(updatedDest);
        if (destRt && destRt.match.phase !== 'PLAYING' && destRt.match.scoreHome === 0 && destRt.match.scoreAway === 0) {
          if (destRt.autoStartTimer !== null) {
            window.clearTimeout(destRt.autoStartTimer);
            destRt.autoStartTimer = null;
          }
          destRt.autoStartAt = null;
          destRt.match.phase = 'READY';
          destRt.lastLobbyPhase = 'READY';
          if (destRt.sumoMatch) {
            destRt.sumoMatch.scoreP1 = 0;
            destRt.sumoMatch.scoreP2 = 0;
            destRt.sumoMatch.roundNumber = 1;
            destRt.sumoMatch.matchWinner = null;
            resetSumoRound(destRt.sumoMatch, 'READY');
            destRt.sumoMatch.p1Ready = Boolean(destRt.cpuFilledSlots.p1);
            destRt.sumoMatch.p2Ready = Boolean(destRt.cpuFilledSlots.p2);
          }
          for (const s of ALL_SLOTS) destRt.relayedReadySlots[s] = false;
          for (const r of destRt.match.robots) {
            r.isReady = Boolean(destRt.cpuFilledSlots[r.slot]);
          }
          destRt.host.resetReadyStates();
        }
      }

      let loserDestRt: RoomRuntime | null = null;
      const updatedLoserDest =
        !humanBeatSfAi && !options?.skipLoserPlacement && loserDestMatch
          ? nextBracket.find((m) => m.id === loserDestMatch.id) ?? null
          : null;
      if (updatedLoserDest && loserDestSide && updatedLoserDest.roomId !== null && updatedLoserDest.status !== 'FINISHED') {
        loserDestRt = ensureRoomRuntime(updatedLoserDest);
        if (
          loserDestRt &&
          loserDestRt.match.scoreHome === 0 &&
          loserDestRt.match.scoreAway === 0
        ) {
          if (loserDestRt.autoStartTimer !== null) {
            window.clearTimeout(loserDestRt.autoStartTimer);
            loserDestRt.autoStartTimer = null;
          }
          loserDestRt.autoStartAt = null;
          loserDestRt.match.phase = 'READY';
          loserDestRt.lastLobbyPhase = 'READY';
          if (loserDestRt.sumoMatch) {
            loserDestRt.sumoMatch.scoreP1 = 0;
            loserDestRt.sumoMatch.scoreP2 = 0;
            loserDestRt.sumoMatch.roundNumber = 1;
            loserDestRt.sumoMatch.matchWinner = null;
            resetSumoRound(loserDestRt.sumoMatch, 'READY');
            loserDestRt.sumoMatch.p1Ready = Boolean(loserDestRt.cpuFilledSlots.p1);
            loserDestRt.sumoMatch.p2Ready = Boolean(loserDestRt.cpuFilledSlots.p2);
          }
          for (const s of ALL_SLOTS) loserDestRt.relayedReadySlots[s] = false;
          for (const r of loserDestRt.match.robots) {
            r.isReady = Boolean(loserDestRt.cpuFilledSlots[r.slot]);
          }
          loserDestRt.host.resetReadyStates();
        }
      }

      if (options?.disqualifiedReason) {
        const dqEpoch = Date.now();
        deletedRoomNoticeRef.current = {
          epoch: dqEpoch,
          roomId: finishedMatch.roomId ?? roomId,
          label: finishedMatch.label,
          teamNames:
            loserNameForBracket && !isPlaceholderTeamName(loserNameForBracket)
              ? [loserNameForBracket]
              : [],
          clientIds: loserClientId ? [loserClientId] : [],
          reason: options.disqualifiedReason,
        };
        window.setTimeout(() => {
          if (deletedRoomNoticeRef.current?.epoch === dqEpoch) {
            deletedRoomNoticeRef.current = undefined;
          }
        }, 10000);
      }

      // Immediately broadcast the updated bracket + new roomCodesByMatchId over the Management Hub WebSocket
      // so every team PC immediately sees the win, advances to its next stage room, and links to destRt!
      {
        const latestState = buildCurrentSavedState();
        latestState.bracket = bracketRef.current;
        latestState.tournamentStatus = tournamentStatusRef.current;
        latestState.tournamentCountdown = tournamentCountdownRef.current;
        latestState.tournamentLocked = tournamentLockedRef.current;
        const slotBundle = upsertTournamentSlot(activeSlotIdRef.current, latestState);
        tournamentSlotsRef.current = slotBundle.slots;
        setTournamentSlots(slotBundle.slots);
        latestState.availableTournaments = buildPublicTournamentSummaries(
          slotBundle.slots,
          activeSlotIdRef.current,
        );
        latestState.syncedSlots = slotBundle.slots;
        lastRoomCodesSigRef.current = JSON.stringify(latestState.roomCodesByMatchId ?? {});
        lastSelfBroadcastAtRef.current = Date.now();
        mgmtHubServerRef.current?.broadcastState(latestState);
        saveAndBroadcastTournamentState(latestState, tournamentId);
      }

      const loserName = winner === 'home' ? finishedMatch.awayTeam : finishedMatch.homeTeam;
      const freshDirectory = buildRoomDirectory(nextBracket, roomsRef.current);
      const freshBracket = buildBracketDirectory(nextBracket, roomsRef.current);
      const nowMetaAt = performance.now();

      // Immediately push updated bracket + live room directory to sourceRt, destRt AND loserDestRt (cached even if 0 peers yet!)
      // AND ALWAYS broadcast the final GAME_OVER snapshot frame WITH freshBracket attached on sourceRt so cross-device
      // physical phones always learn destMatch.roomCode even without shared localStorage (covers Walkover & live finishes!)
      sourceRt.lastMetaBroadcastAt = nowMetaAt;
      sourceRt.lastMetaVersion = metaVersionRef.current;
      sourceRt.host.broadcastTournamentMeta(freshDirectory, freshBracket);
      sourceRt.lastBroadcastAt = nowMetaAt;
      sourceRt.host.broadcastSpectatorFrame({
        ...buildSnapshot(sourceRt, updatedFinished, nextBracket),
        bracket: freshBracket,
        availableRooms: freshDirectory,
      });
      if (destRt) {
        destRt.lastMetaBroadcastAt = nowMetaAt;
        destRt.lastMetaVersion = metaVersionRef.current;
        destRt.host.broadcastTournamentMeta(freshDirectory, freshBracket);
        destRt.lastBroadcastAt = nowMetaAt;
        destRt.host.broadcastSpectatorFrame(buildSnapshot(destRt, updatedDest ?? undefined, nextBracket));
      }
      if (loserDestRt) {
        loserDestRt.lastMetaBroadcastAt = nowMetaAt;
        loserDestRt.lastMetaVersion = metaVersionRef.current;
        loserDestRt.host.broadcastTournamentMeta(freshDirectory, freshBracket);
        loserDestRt.lastBroadcastAt = nowMetaAt;
        loserDestRt.host.broadcastSpectatorFrame(buildSnapshot(loserDestRt, updatedLoserDest ?? undefined, nextBracket));
      }
      for (const rt of roomsRef.current.values()) {
        if (rt === sourceRt || rt === destRt || rt === loserDestRt) continue;
        if (rt.host.getTotalConnectionCount() > 0) {
          rt.lastMetaBroadcastAt = nowMetaAt;
          rt.lastMetaVersion = metaVersionRef.current;
          rt.host.broadcastTournamentMeta(freshDirectory, freshBracket);
        }
      }

      // Helper: order transferSlot emission AFTER targetRt is live on Cloudflare Relay (hostReady === true, with 450ms fallback)
      // AND fire a 350ms safety echo on sourceRt so Phones on Walkover never connect to an unready room or stall on RECONNECTING!
      const scheduleOrderedSideTransfers = (params: {
        targetRt: RoomRuntime;
        targetNode: BracketMatch;
        srcSlots: PlayerSlot[];
        dstSlots: PlayerSlot[];
        teamName: string;
        clientId?: string;
        bannerText: string;
        meta: TransferSlotMeta;
      }) => {
        const {
          targetRt,
          targetNode,
          srcSlots,
          dstSlots,
          teamName,
          clientId,
          bannerText,
          meta,
        } = params;
        const normTeam = teamName.trim().toUpperCase();
        sourceRt.pendingSlotTransfers = sourceRt.pendingSlotTransfers ?? {};
        sourceRt.pendingTeamTransfers = sourceRt.pendingTeamTransfers ?? {};

        const slotPairs: Array<{ srcSlot: PlayerSlot; dstSlot: PlayerSlot }> = [];
        srcSlots.forEach((srcSlot, i) => {
          const dstSlot = dstSlots[i];
          if (!dstSlot) return;
          const srcRobot = sourceRt.match.robots.find((r) => r.slot === srcSlot);
          if (srcRobot) {
            setRobotColors(
              targetRt.match,
              dstSlot,
              srcRobot.color,
              srcRobot.armColor,
              srcRobot.playerName,
            );
          }
          const directive = {
            targetRoomCode: targetRt.host.roomCode,
            targetSlot: dstSlot,
            targetMode: targetRt.match.mode,
            bannerText,
            meta,
            teamName: normTeam || undefined,
            clientId,
          };
          sourceRt.pendingSlotTransfers![srcSlot] = directive;
          if (i === 0 && normTeam && !isPlaceholderTeamName(normTeam) && normTeam !== 'BYE') {
            sourceRt.pendingTeamTransfers![normTeam] = directive;
          }
          if (i === 0 && clientId) {
            sourceRt.pendingTeamTransfers![clientId] = directive;
          }
          slotPairs.push({ srcSlot, dstSlot });
        });

        const emitToSourceNow = (isEcho: boolean) => {
          const curSource = roomsRef.current.get(roomId);
          if (!curSource || curSource.match.phase !== 'GAME_OVER') return;
          const curTarget = roomsRef.current.get(targetRt.roomId);
          if (!curTarget) return;
          const liveTargetCode = curTarget.host.roomCode;
          const liveDir = buildRoomDirectory(bracketRef.current, roomsRef.current);
          const liveBr = buildBracketDirectory(bracketRef.current, roomsRef.current);
          const liveMeta: TransferSlotMeta = {
            ...meta,
            bracket: liveBr,
            availableRooms: liveDir,
          };
          // Ensure target room lobby & spectator snapshot are seeded with READY + tournamentStarted BEFORE phones join it!
          if (!isEcho && curTarget.match.phase === 'READY') {
            const liveTargetNode =
              bracketRef.current.find((bm) => bm.id === targetNode.id) ?? targetNode;
            const liveStakes = describeMatchStakes(liveTargetNode, bracketRef.current);
            curTarget.host.updateLobbyMeta(curTarget.match.mode, curTarget.teamNames, 'READY', {
              waitingForOpponent: curTarget.waitingForOpponent,
              roomLabel: curTarget.label,
              matchTitle: liveStakes.title,
              matchStakes: liveStakes.stakesLine,
              matchTone: liveStakes.tone,
              allowPlayerPause: true,
              tournamentStarted: tournamentStatusRef.current === 'STARTED',
              tournamentCountdown: tournamentCountdownRef.current,
            });
            curTarget.host.broadcastTournamentMeta(liveDir, liveBr);
            curTarget.host.broadcastSpectatorFrame(
              buildSnapshot(curTarget, liveTargetNode, bracketRef.current),
            );
          }
          const emittedSlots = new Set<PlayerSlot>();
          for (const { srcSlot, dstSlot } of slotPairs) {
            if (isEcho && !curSource.status?.connectedSlots[srcSlot]) continue;
            curSource.host.transferSlot(
              srcSlot,
              liveTargetCode,
              dstSlot,
              curTarget.match.mode,
              bannerText,
              liveMeta,
            );
            emittedSlots.add(srcSlot);
          }
          // Also transfer any connected human slot whose profile matches this advancing team (covers remapped slots on Walkover)
          if (normTeam && !isPlaceholderTeamName(normTeam) && normTeam !== 'BYE' && slotPairs.length > 0) {
            const fallbackDstSlot = slotPairs[0].dstSlot;
            for (const s of activeSlotsForMode(curSource.match.mode)) {
              if (emittedSlots.has(s) || !curSource.status?.connectedSlots[s]) continue;
              const prof = curSource.status.profiles[s];
              const pTeam = prof?.teamName?.trim().toUpperCase() || '';
              const pName = prof?.playerName?.trim().toUpperCase() || '';
              if (pTeam === normTeam || pName === normTeam) {
                curSource.host.transferSlot(
                  s,
                  liveTargetCode,
                  fallbackDstSlot,
                  curTarget.match.mode,
                  bannerText,
                  liveMeta,
                );
              }
            }
          }
          curSource.host.broadcastTournamentMeta(liveDir, liveBr);
        };

        let dispatched = false;
        let fallbackTimer: number | null = null;
        const dispatchOnce = () => {
          if (dispatched) return;
          dispatched = true;
          if (fallbackTimer !== null) {
            window.clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          emitToSourceNow(false);
          // 350ms safety echo for any Phone still connected to sourceRt (e.g., mid-reconnect during live finish / Walkover)
          window.setTimeout(() => {
            emitToSourceNow(true);
          }, 350);
        };

        if (targetRt.status?.hostReady) {
          dispatchOnce();
        } else {
          targetRt.onHostReadyCallbacks = targetRt.onHostReadyCallbacks ?? [];
          targetRt.onHostReadyCallbacks.push(() => {
            if (!dispatched) {
              dispatchOnce();
            } else {
              // If the 1500ms fallback fired before hostReady completed, echo once more now that destRt is live!
              emitToSourceNow(true);
            }
          });
          fallbackTimer = window.setTimeout(dispatchOnce, 1500);
        }
      };

      // Route eliminated players' "Watch Next Match" button to the live next room (or another active room if Grand Final)
      let nextSpectatorCode: string | undefined = destRt?.host.roomCode;
      if (!nextSpectatorCode) {
        const otherLiveMatch =
          nextBracket.find(
            (m) =>
              m.roomId !== null &&
              m.roomId !== roomId &&
              m.status !== 'FINISHED' &&
              (m.homeTeam !== 'TBD' || m.awayTeam !== 'TBD') &&
              roomsRef.current.has(m.roomId),
          ) ?? null;
        nextSpectatorCode =
          (otherLiveMatch && otherLiveMatch.roomId !== null
            ? roomsRef.current.get(otherLiveMatch.roomId)?.host.roomCode
            : undefined) ?? sourceRt.host.roomCode;
      }

      // If the losing team still has a Placement Match (e.g. 3rd Place Match or 5th Place Playoff),
      // auto-transfer them directly into that placement arena (do NOT eliminate or let them leave yet)!
      const loserSlots = teamSlotsForSide(sourceRt.match.mode, loser);
      if (updatedLoserDest && loserDestSide && loserDestRt) {
        loserDestRt.match.phase = 'READY';
        loserDestRt.lastLobbyPhase = 'READY';
        for (const s of ALL_SLOTS) loserDestRt.relayedReadySlots[s] = false;
        for (const r of loserDestRt.match.robots) {
          r.isReady = Boolean(loserDestRt.cpuFilledSlots[r.slot]);
        }
        loserDestRt.label = updatedLoserDest.label;
        loserDestRt.host.resetReadyStates();
        const loserStakes = describeMatchStakes(updatedLoserDest, nextBracket);
        loserDestRt.host.updateLobbyMeta(loserDestRt.match.mode, loserDestRt.teamNames, 'READY', {
          waitingForOpponent: loserDestRt.waitingForOpponent,
          roomLabel: updatedLoserDest.label,
          matchTitle: loserStakes.title,
          matchStakes: loserStakes.stakesLine,
          matchTone: loserStakes.tone,
          allowPlayerPause: true,
          tournamentStarted: tournamentStatusRef.current === 'STARTED',
          tournamentCountdown: tournamentCountdownRef.current,
        });
        loserDestRt.lastBroadcastAt = performance.now();
        loserDestRt.host.broadcastSpectatorFrame(
          buildSnapshot(loserDestRt, updatedLoserDest, nextBracket),
        );
        const loserDestAllCpu = activeSlotsForMode(loserDestRt.match.mode).every(
          (s) => Boolean(loserDestRt.cpuFilledSlots[s]),
        );
        if (loserDestAllCpu) {
          scheduleAutoStartIfReady(loserDestRt);
        }

        const loserOppRaw =
          loserDestSide === 'home' ? updatedLoserDest.awayTeam : updatedLoserDest.homeTeam;
        const loserOppHere = loserOppRaw !== 'TBD';
        const loserBanner = loserOppHere
          ? `⚔️ ${loserStakes.title} — ${loserStakes.stakesLine}. Moving to ${updatedLoserDest.label}!`
          : `⚔️ ${loserStakes.title} — ${loserStakes.stakesLine}. Standby in ${updatedLoserDest.label}!`;

        const loserTransferMeta: TransferSlotMeta = {
          silentDirectSwitch: false,
          sourceMatchId: finishedMatch.id,
          destMatchId: updatedLoserDest.id,
          winnerSide: winner,
          winnerName,
          loserName,
          scoreHome,
          scoreAway,
          opponentAlreadyHere: loserOppHere,
          opponentName: loserOppHere ? loserOppRaw : undefined,
          passedByeIds: loserPassedByeIds,
          bracket: freshBracket,
          availableRooms: freshDirectory,
        };

        const loserDstSlots = teamSlotsForSide(loserDestRt.match.mode, loserDestSide);
        scheduleOrderedSideTransfers({
          targetRt: loserDestRt,
          targetNode: updatedLoserDest,
          srcSlots: loserSlots,
          dstSlots: loserDstSlots,
          teamName: loserNameForBracket,
          clientId: loserClientId,
          bannerText: loserBanner,
          meta: loserTransferMeta,
        });
      } else if (options?.disqualifiedReason) {
        for (const ls of loserSlots) {
          sourceRt.host.disconnectSlot(ls, options.disqualifiedReason);
          sourceRt.relayedConnectedSlots[ls] = false;
          sourceRt.relayedReadySlots[ls] = false;
        }
      } else {
        // Truly no more fights for the losing team -> notify eliminated so they can spectate or leave!
        const elimMeta: EliminatedSlotMeta = {
          sourceMatchId: finishedMatch.id,
          loserSide: loser,
          winnerName,
          loserName,
          scoreHome,
          scoreAway,
          bracket: freshBracket,
          availableRooms: freshDirectory,
        };
        for (const ls of loserSlots) {
          sourceRt.host.notifyEliminated(
            ls,
            `${winnerName} won ${finishedMatch.label} (${scoreHome} - ${scoreAway}). Thanks for playing!`,
            nextSpectatorCode,
            elimMeta,
          );
        }
      }

      const winSrcSlots = teamSlotsForSide(sourceRt.match.mode, winner);

      // If there is a next Waiting Room (including after passing a BYE!), auto-transfer ALL winning players!
      if (updatedDest && destSide && destRt) {
        // Ensure destination room is cleanly in READY warmup with unlocked READY buttons for the next match!
        destRt.match.phase = 'READY';
        destRt.lastLobbyPhase = 'READY';
        for (const s of ALL_SLOTS) destRt.relayedReadySlots[s] = false;
        for (const r of destRt.match.robots) {
          r.isReady = Boolean(destRt.cpuFilledSlots[r.slot]);
        }
        destRt.host.resetReadyStates();
        const destStakes = describeMatchStakes(updatedDest, nextBracket);
        destRt.host.updateLobbyMeta(destRt.match.mode, destRt.teamNames, 'READY', {
          waitingForOpponent: destRt.waitingForOpponent,
          roomLabel: destRt.label,
          matchTitle: destStakes.title,
          matchStakes: destStakes.stakesLine,
          matchTone: destStakes.tone,
          allowPlayerPause: true,
          tournamentStarted: tournamentStatusRef.current === 'STARTED',
          tournamentCountdown: tournamentCountdownRef.current,
        });
        destRt.lastBroadcastAt = performance.now();
        destRt.host.broadcastSpectatorFrame(buildSnapshot(destRt, updatedDest, nextBracket));
        const destAllCpu = activeSlotsForMode(destRt.match.mode).every(
          (s) => Boolean(destRt.cpuFilledSlots[s]),
        );
        if (destAllCpu) {
          scheduleAutoStartIfReady(destRt);
        }

        const opponentNameRaw = destSide === 'home' ? updatedDest.awayTeam : updatedDest.homeTeam;
        const opponentAlreadyHere = opponentNameRaw !== 'TBD';
        const banner =
          passedByeIds.length > 0
            ? `🏆 BYE ADVANCE · ${destStakes.title} — ${destStakes.stakesLine}`
            : opponentAlreadyHere
              ? `🏆 ${destStakes.title} — ${destStakes.stakesLine}. Moving to ${updatedDest.label}!`
              : `🏆 YOU WON! Advancing to ${updatedDest.label} — ${destStakes.stakesLine}`;

        const transferMeta: TransferSlotMeta = {
          sourceMatchId: finishedMatch.id,
          destMatchId: updatedDest.id,
          winnerSide: winner,
          winnerName,
          loserName,
          scoreHome,
          scoreAway,
          opponentAlreadyHere,
          opponentName: opponentAlreadyHere ? opponentNameRaw : undefined,
          passedByeIds,
          bracket: freshBracket,
          availableRooms: freshDirectory,
        };

        const winDstSlots = teamSlotsForSide(destRt.match.mode, destSide);
        scheduleOrderedSideTransfers({
          targetRt: destRt,
          targetNode: updatedDest,
          srcSlots: winSrcSlots,
          dstSlots: winDstSlots,
          teamName: winnerName,
          clientId: winnerClientId,
          bannerText: banner,
          meta: transferMeta,
        });

        // Automatically switch remote Spectators watching this finished room to the new Waiting Room after the full replay + bracket slide (2.5s banner + 8.0s slow-mo replay + 5.0s bracket slide)!
        clearTransferTimer(roomId);
        const nextCode = destRt.host.roomCode;
        const nextLabel = destRt.label;
        const targetRoomId = destRt.roomId;
        const timerId = window.setTimeout(() => {
          spectatorTransferTimersRef.current.delete(roomId);
          const curSource = roomsRef.current.get(roomId);
          if (curSource && curSource.match.phase === 'GAME_OVER') {
            curSource.host.transferSpectators(nextCode, nextLabel);
            if (spotlightRoomRef.current === roomId) {
              const liveOther = Array.from(roomsRef.current.values()).find(
                (r) =>
                  r.roomId !== roomId &&
                  !r.waitingForOpponent &&
                  (r.match.phase === 'PLAYING' || r.match.phase === 'COUNTDOWN'),
              );
              setSpotlightRoomId(liveOther ? liveOther.roomId : targetRoomId);
            }
          }
        }, SPECTATOR_AUTO_TRANSFER_FALLBACK_MS);
        spectatorTransferTimersRef.current.set(roomId, timerId);

        // If the opposing side of updatedDest is fed by a solo Round-1 BYE room (even if still playing BYE vs AI!),
        // automatically end their AI warmup and transfer that BYE team directly into updatedDest right now!
        if (updatedDest.homeTeam === 'TBD' || updatedDest.awayTeam === 'TBD') {
          const soloByeFeeder = bracketRef.current.find(
            (bm) =>
              bm.id !== finishedMatch.id &&
              bm.roundIndex === 0 &&
              !bm.isBye &&
              bm.status !== 'FINISHED' &&
              bm.roomId !== null &&
              ((bm.homeTeam !== 'TBD' && bm.awayTeam === 'TBD') ||
                (bm.homeTeam === 'TBD' && bm.awayTeam !== 'TBD')) &&
              resolveDestinationAfterWin(bracketRef.current, bm.id).destMatch?.id === updatedDest.id,
          );
          if (soloByeFeeder && soloByeFeeder.roomId !== null) {
            const byeRoomId = soloByeFeeder.roomId;
            const byeWinnerSide: 'home' | 'away' =
              soloByeFeeder.homeTeam !== 'TBD' ? 'home' : 'away';
            const byeRt = roomsRef.current.get(byeRoomId);
            if (byeRt) {
              byeRt.byeAiActive = false;
              byeRt.match.cpuDifficulty = 'medium';
            }
            queueMicrotask(() => {
              handleMatchComplete(byeRoomId, 0, 0, byeWinnerSide);
            });
          }
        }
      } else {
        // Check if this was the true Grand Final vs a Placement Match (3rd/5th/7th Place)
        const isGrandFinalMatch = isGrandFinalBracketMatch(finishedMatch);

        if (isGrandFinalMatch) {
          // GRAND FINAL! Celebrate the Tournament Champions across winning phones, spectators, and Management projector!
          const gameLabel = activeGameTypeRef.current === 'sumo' ? 'E-Sumo' : 'E-Robot Soccer';
          const champMsg = `🏆 ${winnerName} are the ${gameLabel} Tournament Champions (${scoreHome} - ${scoreAway})!`;
          sourceRt.pendingChampionNotices = sourceRt.pendingChampionNotices ?? {};
          for (const ws of winSrcSlots) {
            sourceRt.pendingChampionNotices[ws] = {
              championName: winnerName,
              scoreHome,
              scoreAway,
              message: champMsg,
              spectatorRoomCode: sourceRt.host.roomCode,
            };
            sourceRt.host.notifyChampion(
              ws,
              winnerName,
              scoreHome,
              scoreAway,
              champMsg,
              sourceRt.host.roomCode,
            );
          }
          sourceRt.lastMetaBroadcastAt = performance.now();
          sourceRt.lastMetaVersion = metaVersionRef.current;
          sourceRt.host.broadcastTournamentMeta(freshDirectory, freshBracket);
          sourceRt.lastBroadcastAt = performance.now();
          sourceRt.host.broadcastSpectatorFrame(buildSnapshot(sourceRt, updatedFinished, nextBracket));
          if (spotlightRoomRef.current === roomId) {
            playChampionFanfare();
          }
        }

        // If another active/waiting tournament match still exists (e.g. Grand Final or Placement Match),
        // auto-advance spectators after celebration so they are never left hanging on a finished room!
        const nextRemaining = nextBracket.find(
          (m) =>
            !m.isBye &&
            m.roomId !== null &&
            m.roomId !== roomId &&
            m.status !== 'FINISHED' &&
            (m.homeTeam !== 'TBD' || m.awayTeam !== 'TBD'),
        );
        if (nextRemaining && nextRemaining.roomId !== null) {
          const nextRemainingRt = ensureRoomRuntime(nextRemaining);
          if (nextRemainingRt) {
            clearTransferTimer(roomId);
            const nextCode = nextRemainingRt.host.roomCode;
            const nextLabel = nextRemainingRt.label;
            const targetRoomId = nextRemainingRt.roomId;
            const timerId = window.setTimeout(() => {
              spectatorTransferTimersRef.current.delete(roomId);
              const curSource = roomsRef.current.get(roomId);
              if (curSource && curSource.match.phase === 'GAME_OVER') {
                curSource.host.transferSpectators(nextCode, nextLabel);
                if (spotlightRoomRef.current === roomId) {
                  const liveOther = Array.from(roomsRef.current.values()).find(
                    (r) =>
                      r.roomId !== roomId &&
                      !r.waitingForOpponent &&
                      (r.match.phase === 'PLAYING' || r.match.phase === 'COUNTDOWN'),
                  );
                  setSpotlightRoomId(liveOther ? liveOther.roomId : targetRoomId);
                }
              }
            }, SPECTATOR_AUTO_TRANSFER_FALLBACK_MS);
            spectatorTransferTimersRef.current.set(roomId, timerId);
          }
        }
      }

      // Whenever Grand Final finished (live, Walkover, or SF-AI auto-champion) OR all tournament matches finished:
      // snapshot into Previous Tournaments, persist updated slot + championName, broadcast immediately with syncedSlots,
      // AND fire a 250ms safety echo so every connected Team Portal & Spectator receives Grand Final FINISHED reliably!
      const grandFinalJustFinished =
        isGrandFinalBracketMatch(finishedMatch) || Boolean(autoChampionGrandFinal);
      if (grandFinalJustFinished || transitionedToFinished) {
        const doneState = buildCurrentSavedState();
        doneState.bracket = nextBracket;
        if (allMatchesDone) {
          doneState.tournamentStatus = 'FINISHED';
          doneState.tournamentCountdown = null;
          doneState.tournamentLocked = true;
        }
        const archivedDone = archiveCurrentTournament(doneState);
        archivedDone.bracket = nextBracket;
        if (
          archivedDone.archivedTournaments &&
          archivedDone.archivedTournaments.length !== archivedTournamentsRef.current.length
        ) {
          archivedTournamentsRef.current = archivedDone.archivedTournaments;
          setArchivedTournaments(archivedDone.archivedTournaments);
        }
        const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, archivedDone);
        tournamentSlotsRef.current = updatedBundle.slots;
        setTournamentSlots(updatedBundle.slots);
        archivedDone.availableTournaments = buildPublicTournamentSummaries(
          updatedBundle.slots,
          activeSlotIdRef.current,
        );
        archivedDone.syncedSlots = updatedBundle.slots;
        lastSelfBroadcastAtRef.current = Date.now();
        mgmtHubServerRef.current?.broadcastState(archivedDone);
        saveAndBroadcastTournamentState(archivedDone, tournamentId);

        if (grandFinalJustFinished) {
          const gfRoomId = roomId;
          window.setTimeout(() => {
            const confirmState = buildCurrentSavedState();
            confirmState.bracket = reconcileBracketFinishedMatches(
              bracketRef.current,
              roomsRef.current,
            ).bracket;
            if (tournamentStatusRef.current === 'FINISHED') {
              confirmState.tournamentStatus = 'FINISHED';
              confirmState.tournamentCountdown = null;
              confirmState.tournamentLocked = true;
            }
            confirmState.availableTournaments = buildPublicTournamentSummaries(
              tournamentSlotsRef.current,
              activeSlotIdRef.current,
            );
            confirmState.syncedSlots = tournamentSlotsRef.current;
            lastSelfBroadcastAtRef.current = Date.now();
            mgmtHubServerRef.current?.broadcastState(confirmState);
            saveAndBroadcastTournamentState(confirmState, tournamentId);
            const confirmDir = buildRoomDirectory(confirmState.bracket, roomsRef.current);
            const confirmBr = buildBracketDirectory(confirmState.bracket, roomsRef.current);
            const curGfRt = roomsRef.current.get(gfRoomId);
            if (curGfRt && curGfRt.match.phase === 'GAME_OVER') {
              const curGfNode = confirmState.bracket.find((bm) => bm.id === curGfRt.matchId);
              curGfRt.host.broadcastTournamentMeta(confirmDir, confirmBr);
              curGfRt.host.broadcastSpectatorFrame(
                buildSnapshot(curGfRt, curGfNode, confirmState.bracket),
              );
            }
            for (const rt of roomsRef.current.values()) {
              if (rt === curGfRt) continue;
              if (rt.host.getTotalConnectionCount() > 0) {
                rt.host.broadcastTournamentMeta(confirmDir, confirmBr);
              }
            }
          }, 250);
        }
      }
    },
    [buildCurrentSavedState, clearTransferTimer, ensureRoomRuntime, syncTournamentGateToAllRooms, tournamentId],
  );
  handleMatchCompleteRef.current = handleMatchComplete;

  // Lazily sync non-BYE bracket matches with live RoomRuntimes (empty TBD waiting rounds stay unhosted until a team arrives or selected)
  useEffect(() => {
    const validRoomIds = new Set<number>();
    const hostedRoomIds = new Set<number>();
    for (const m of bracket) {
      if (m.roomId !== null) {
        validRoomIds.add(m.roomId);
        if (shouldHostRoom(m, spotlightRoomId, qrModalRoomId)) {
          hostedRoomIds.add(m.roomId);
          ensureRoomRuntime(m);
        }
      }
    }
    for (const [id, rt] of roomsRef.current.entries()) {
      if (!hostedRoomIds.has(id)) {
        // Keep recently finished room hosts alive >= 25s (>= 20s guarantee) so Spectators & Phones finish receiving
        // GAME_OVER snapshots, tournament metadata, and slot/spectator transfer packets reliably!
        if (rt.match.phase === 'GAME_OVER' && rt.finishedAt === null) {
          rt.finishedAt = Date.now();
        }
        const keepAliveRemaining =
          rt.match.phase === 'GAME_OVER' && rt.finishedAt !== null
            ? FINISHED_ROOM_HOST_KEEPALIVE_MS - (Date.now() - rt.finishedAt)
            : 0;
        if (keepAliveRemaining > 0) {
          if (!finishedCleanupTimersRef.current.has(id)) {
            const deferredId = window.setTimeout(() => {
              finishedCleanupTimersRef.current.delete(id);
              const curRt = roomsRef.current.get(id);
              if (!curRt) return;
              const stillHosted = bracketRef.current.some(
                (bm) =>
                  bm.roomId === id &&
                  shouldHostRoom(bm, spotlightRoomRef.current, qrModalRoomId),
              );
              if (stillHosted) return;
              clearTransferTimer(id);
              if (curRt.autoStartTimer !== null) window.clearTimeout(curRt.autoStartTimer);
              curRt.host.destroy({ silent: true });
              roomsRef.current.delete(id);
            }, keepAliveRemaining + 250);
            finishedCleanupTimersRef.current.set(id, deferredId);
          }
          continue;
        }
        clearTransferTimer(id);
        if (rt.autoStartTimer !== null) window.clearTimeout(rt.autoStartTimer);
        rt.host.destroy({ silent: true });
        roomsRef.current.delete(id);
      }
    }
    if (!validRoomIds.has(spotlightRoomRef.current)) {
      const first = bracket.find((m) => m.roomId !== null)?.roomId;
      setSpotlightRoomId(typeof first === 'number' ? first : 0);
    }
    if (hostedRoomIds.size === 0) {
      setRoomSummaries([]);
    }
    // Broadcast updated roomCodesByMatchId ONLY when the roomCode map actually changes (zero render loops!)
    const synced = buildCurrentSavedState();
    const codesSig = JSON.stringify(synced.roomCodesByMatchId ?? {});
    if (codesSig !== lastRoomCodesSigRef.current) {
      lastRoomCodesSigRef.current = codesSig;
      mgmtHubServerRef.current?.broadcastState(synced);
      try {
        localStorage.setItem(getTournamentStorageKey(tournamentId), JSON.stringify(synced));
      } catch {
        // ignore storage errors
      }
    }
  }, [bracket, buildCurrentSavedState, clearTransferTimer, ensureRoomRuntime, qrModalRoomId, spotlightRoomId, targetScoreState, tournamentId]);

  // Synchronous beforeunload/pagehide flush so mid-match scores & live status survive sudden page reloads
  useEffect(() => {
    const flushLiveScores = () => {
      let scoreChanged = false;
      const nextBracket = bracketRef.current.map((bm) => {
        if (bm.roomId === null || bm.status === 'FINISHED') return bm;
        const rt = roomsRef.current.get(bm.roomId);
        if (!rt || rt.byeAiActive) return bm;
        if (bm.scoreHome !== rt.match.scoreHome || bm.scoreAway !== rt.match.scoreAway) {
          scoreChanged = true;
          return { ...bm, scoreHome: rt.match.scoreHome, scoreAway: rt.match.scoreAway };
        }
        return bm;
      });
      if (scoreChanged) {
        bracketRef.current = nextBracket;
      }
      if (scorePersistTimerRef.current !== null) {
        window.clearTimeout(scorePersistTimerRef.current);
        scorePersistTimerRef.current = null;
      }
      const st = buildCurrentSavedState({ includeSyncedSlots: false });
      st.bracket = bracketRef.current;
      if (st.tournamentStatus === 'COUNTDOWN') {
        st.tournamentStatus = 'STARTED';
        st.tournamentCountdown = null;
      }
      try {
        upsertTournamentSlot(activeSlotIdRef.current, st);
        localStorage.setItem(getTournamentStorageKey(tournamentId), JSON.stringify(st));
      } catch {
        // ignore storage errors on unload
      }
    };
    window.addEventListener('beforeunload', flushLiveScores);
    window.addEventListener('pagehide', flushLiveScores);
    return () => {
      window.removeEventListener('beforeunload', flushLiveScores);
      window.removeEventListener('pagehide', flushLiveScores);
    };
  }, [buildCurrentSavedState, tournamentId]);

  // Cleanup all rooms & pending transfer timers on unmount
  useEffect(() => {
    return () => {
      clearAllTransferTimers();
      for (const rt of roomsRef.current.values()) {
        if (rt.autoStartTimer !== null) window.clearTimeout(rt.autoStartTimer);
        rt.host.destroy({ silent: true });
      }
      roomsRef.current.clear();
    };
  }, [clearAllTransferTimers]);

  // Mount SINGLE Three.js 3D Spectator Scene whenever the canvas container mounts (Soccer Pitch or Sumo Dohyo)
  useEffect(() => {
    if (!spectatorCanvasEl) return;
    const isSumoHub =
      (eventMeta.gameType ??
        tournamentSlots.find((s) => s.id === activeSlotId)?.gameType ??
        'soccer') === 'sumo';

    if (isSumoHub) {
      const sumoScene = createSumoArenaScene(spectatorCanvasEl, 'overhead');
      sumoSceneRef.current = sumoScene;
      const ro = new ResizeObserver(() => sumoScene.resize());
      ro.observe(spectatorCanvasEl);

      if (liveCameraOpenRef.current) {
        const spot = roomsRef.current.get(spotlightRoomRef.current);
        if (spot?.sumoMatch) {
          sumoScene.resize();
          sumoScene.updateFrame(spot.sumoMatch, 0.016);
        }
      }

      return () => {
        ro.disconnect();
        sumoScene.dispose();
        if (sumoSceneRef.current === sumoScene) {
          sumoSceneRef.current = null;
        }
      };
    }

    const scene = createSoccerArenaScene(spectatorCanvasEl, {
      darkMode: true,
      cameraMode: cameraModeRef.current,
    });
    scene.setSpectateTarget(followTargetRef.current);
    sceneRef.current = scene;

    const ro = new ResizeObserver(() => scene.resize());
    ro.observe(spectatorCanvasEl);

    if (liveCameraOpenRef.current) {
      const spot = roomsRef.current.get(spotlightRoomRef.current);
      if (spot) {
        scene.resize();
        scene.syncState(spot.match, 0.016);
      }
    }

    return () => {
      ro.disconnect();
      scene.dispose();
      if (sceneRef.current === scene) {
        sceneRef.current = null;
      }
    };
  }, [spectatorCanvasEl, eventMeta.gameType, activeSlotId, tournamentSlots]);

  // Unified multi-room physics & live broadcast loop (always active regardless of 3D modal state)
  useEffect(() => {

    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;
    let lastSummariesSig = '';
    let lastUrgentSummariesSig = '';
    let lastSummariesCommitAt = 0;
    let cachedBracketRef = bracketRef.current;
    let cachedBracketById = new Map(cachedBracketRef.map((bm) => [bm.id, bm]));
    let cachedStakesById = new Map<string, ReturnType<typeof describeMatchStakes>>();

    const flushCoalescedScorePersist = () => {
      scorePersistTimerRef.current = null;
      const liveState = buildCurrentSavedState({ includeSyncedSlots: false });
      liveState.bracket = bracketRef.current;
      upsertTournamentSlot(activeSlotIdRef.current, liveState);
      lastSelfBroadcastAtRef.current = Date.now();
      mgmtHubServerRef.current?.broadcastState(liveState);
      saveAndBroadcastTournamentState(liveState, tournamentId);
    };

    const scheduleCoalescedScorePersist = () => {
      if (scorePersistTimerRef.current !== null) return;
      scorePersistTimerRef.current = window.setTimeout(flushCoalescedScorePersist, 300);
    };

    const stepAllRooms = (now: number, render3D: boolean) => {
      // Unthrottled wall-clock completion for Tournament Start countdown when Management tab is hidden!
      if (
        tournamentStatusRef.current === 'COUNTDOWN' &&
        tournamentCountdownEndAtRef.current !== null &&
        now >= tournamentCountdownEndAtRef.current
      ) {
        tournamentCountdownFinishFnRef.current?.();
      }

      // Catch-up sub-stepping up to 0.45s so even if a browser tab throttles briefly, robots NEVER move in slow motion!
      const rawDt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.45);
      lastTime = now;
      const dt = rawDt;
      const subStepCount = rawDt > 0.04 ? Math.min(12, Math.ceil(rawDt / 0.025)) : 1;
      const stepDt = rawDt / subStepCount;

      let directoryCache: SpectatorRoomDirectoryItem[] | null = null;
      let bracketCache: SpectatorBracketItem[] | null = null;
      if (bracketRef.current !== cachedBracketRef) {
        cachedBracketRef = bracketRef.current;
        cachedBracketById = new Map(cachedBracketRef.map((bm) => [bm.id, bm]));
        cachedStakesById.clear();
      }
      let bracketById = cachedBracketById;

      let activePlayingRooms = 0;
      for (const r of roomsRef.current.values()) {
        if (r.match.phase === 'PLAYING' || r.match.phase === 'COUNTDOWN') {
          activePlayingRooms += 1;
        }
      }
      // Cleanly cap spectator broadcast rate at 20-30Hz (never 60Hz JSON serialization across rooms!)
      const liveBroadcastIntervalMs =
        activePlayingRooms >= 6 ? 50 : activePlayingRooms >= 3 ? 40 : 33;
      let pendingScoreUpdates: Map<string, { scoreHome: number; scoreAway: number }> | null = null;

      for (const rt of roomsRef.current.values()) {
        if (rt.match.phase === 'GAME_OVER' && !rt.byeAiActive) {
          rt.finishedAt = rt.finishedAt ?? Date.now();
          const currentMatchNode = bracketById.get(rt.matchId);
          const needsCompletionSync =
            !rt.finishedReported ||
            (currentMatchNode !== undefined &&
              (currentMatchNode.status !== 'FINISHED' || currentMatchNode.winner === null));
          if (needsCompletionSync) {
            rt.finishedReported = true;
            handleMatchComplete(rt.roomId, rt.match.scoreHome, rt.match.scoreAway);
            directoryCache = null;
            bracketCache = null;
            cachedBracketRef = bracketRef.current;
            cachedBracketById = new Map(cachedBracketRef.map((bm) => [bm.id, bm]));
            bracketById = cachedBracketById;
          }
          // Keep streaming 500ms GAME_OVER keep-alive snapshots + tournament meta during the 25s post-finish window
          // so connected Spectators & Phones never time out during replay / bracket slide / transfer!
          if (
            Date.now() - rt.finishedAt < FINISHED_ROOM_HOST_KEEPALIVE_MS &&
            rt.host.getTotalConnectionCount() > 0
          ) {
            if (now - rt.lastBroadcastAt >= 500) {
              rt.lastBroadcastAt = now;
              const matchNode =
                bracketById.get(rt.matchId) ?? bracketRef.current.find((bm) => bm.id === rt.matchId);
              rt.host.broadcastSpectatorFrame(buildSnapshot(rt, matchNode, bracketRef.current));
            }
            if (rt.lastMetaVersion !== metaVersionRef.current || now - rt.lastMetaBroadcastAt >= 5000) {
              rt.lastMetaBroadcastAt = now;
              rt.lastMetaVersion = metaVersionRef.current;
              if (!directoryCache) directoryCache = buildRoomDirectory(bracketRef.current, roomsRef.current);
              if (!bracketCache) bracketCache = buildBracketDirectory(bracketRef.current, roomsRef.current);
              rt.host.broadcastTournamentMeta(directoryCache, bracketCache);
            }
          }
          continue;
        }
        // Unthrottled background-tab auto-start check for READY rooms once paired & ready (never stalled by throttled setTimeout!)
        if (
          tournamentStatusRef.current === 'STARTED' &&
          rt.match.phase === 'READY' &&
          !rt.waitingForOpponent
        ) {
          const curBmForAuto = bracketById.get(rt.matchId);
          if (!curBmForAuto || curBmForAuto.status !== 'FINISHED') {
            const effAuto = getEffectiveSlotFlags(rt);
            if (areBothSidesReady(rt.match.mode, effAuto.connectedSlots, effAuto.readySlots)) {
              if (rt.autoStartAt === null) {
                const avail = activeSlotsForMode(rt.match.mode);
                const allCpu = avail.every((s) => {
                  const isHuman = Boolean(rt.status?.connectedSlots[s] || rt.relayedConnectedSlots[s]);
                  return !isHuman && Boolean(rt.cpuFilledSlots[s]);
                });
                rt.autoStartAt = now + (allCpu ? 450 : AUTO_START_DELAY_MS);
              }
              if (now >= rt.autoStartAt) {
                rt.autoStartAt = null;
                if (rt.autoStartTimer !== null) {
                  window.clearTimeout(rt.autoStartTimer);
                  rt.autoStartTimer = null;
                }
                startRoomMatch(rt.roomId);
              }
            }
          }
        }
        const totalConns = rt.host.getTotalConnectionCount();
        const hasAnyConnectedPlayer =
          totalConns > 0 ||
          ALL_SLOTS.some(
            (s) =>
              Boolean(rt.status?.connectedSlots[s] || rt.relayedConnectedSlots[s]),
          );
        const hasAnyCpuSlot = ALL_SLOTS.some((s) => Boolean(rt.cpuFilledSlots[s]));
        // Skip stepping & broadcasting completely empty idle READY rooms (saves massive CPU with 6+ rooms!)
        if (rt.match.phase === 'READY' && !rt.byeAiActive && !hasAnyConnectedPlayer && !hasAnyCpuSlot) {
          continue;
        }
        const freezeForCountdown =
          tournamentStatusRef.current === 'COUNTDOWN' || rt.match.phase === 'COUNTDOWN';
        const remoteInputs: Partial<Record<PlayerSlot, DriveInput>> = {};
        for (const s of ALL_SLOTS) {
          const isHumanConn = Boolean(rt.status?.connectedSlots[s] || rt.relayedConnectedSlots[s]);
          if (!isHumanConn) continue;
          const rs = rt.remoteSlots[s];
          if (rs.connected) {
            remoteInputs[s] = freezeForCountdown
              ? {
                  throttle: 0,
                  turn: 0,
                  speedLevel: DEFAULT_SPEED_LEVEL,
                  controlMode: rs.controlMode,
                }
              : {
                  throttle: rs.throttle,
                  turn: rs.turn,
                  speedLevel: rs.speedLevel,
                  // Always preserve remote controller's chosen controlMode (never overridden by organizer Chase POV!)
                  controlMode: rs.controlMode,
                };
          }
        }

        if (freezeForCountdown) {
          for (const r of rt.match.robots) {
            r.vx = 0;
            r.vz = 0;
            r.omega = 0;
            r.pwmLeft = 0;
            r.pwmRight = 0;
          }
          rt.match.ball.vx = 0;
          rt.match.ball.vz = 0;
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

        rt.match.breakdownEnabled = activeGameTypeRef.current === 'sumo' ? false : breakdownEnabledRef.current;
        rt.match.breakdownChancePct = activeGameTypeRef.current === 'sumo' ? 0 : breakdownChancePctRef.current;
        rt.match.breakdownRequiredAttackers = breakdownRequiredAttackersRef.current;

        if (activeGameTypeRef.current === 'sumo') {
          // Authoritative 1v1 E-Sumo Dohyo Ring-Out Simulation (mirrors into rt.match for unified Bracket & Broadcast!)
          const targetWins = Math.max(1, rt.match.targetScore ?? 2);
          if (!rt.sumoMatch) {
            rt.sumoMatch = createInitialSumoMatch({
              playMode: '1v1-local',
              difficulty: rt.cpuDifficultyBySide.away ?? 'medium',
              targetWins,
            });
            rt.sumoMatch.scoreP1 = rt.match.scoreHome;
            rt.sumoMatch.scoreP2 = rt.match.scoreAway;
            rt.sumoMatch.roundNumber = Math.max(1, rt.match.scoreHome + rt.match.scoreAway + 1);
            if (rt.match.matchTimeRemaining > 0) {
              rt.sumoMatch.roundTimeLeft = rt.match.matchTimeRemaining;
            }
          }
          const sm = rt.sumoMatch;
          sm.targetWins = targetWins;
          sm.bots[0].name = rt.teamNames.home || 'P1';
          sm.bots[1].name = rt.teamNames.away || 'P2';
          sm.bots[0].hidden = Boolean(!rt.match.robots[0] || rt.match.robots[0].hidden);
          sm.bots[1].hidden = Boolean(!rt.match.robots[1] || rt.match.robots[1].hidden);

          const p1IsCpu =
            Boolean(rt.cpuFilledSlots.p1) ||
            isAiOpponentName(rt.teamNames.home) ||
            (rt.byeAiActive && !remoteInputs.p1);
          const p2IsCpu =
            Boolean(rt.cpuFilledSlots.p2) ||
            isAiOpponentName(rt.teamNames.away) ||
            (rt.byeAiActive && !remoteInputs.p2);

          sm.bots[0].isCpu = p1IsCpu;
          sm.bots[1].isCpu = p2IsCpu;

          // Sync Management Tournament Start / Room Start into Sumo POSITIONING (opponent side blind until both Ready -> Reveal -> FIGHT!)
          // For human rooms, NEVER enter POSITIONING before a human controller actually connects to this room (matches Soccer next-room READY gate!)
          const hasSumoHumanConnected =
            (!p1IsCpu && Boolean(rt.status?.connectedSlots.p1 || rt.relayedConnectedSlots.p1)) ||
            (!p2IsCpu && Boolean(rt.status?.connectedSlots.p2 || rt.relayedConnectedSlots.p2));
          const allSumoCpu = p1IsCpu && p2IsCpu;
          const tournamentLiveAndPaired =
            tournamentStatusRef.current === 'STARTED' &&
            !rt.waitingForOpponent &&
            (allSumoCpu || hasSumoHumanConnected);
          if (
            (rt.match.phase === 'COUNTDOWN' ||
              rt.match.phase === 'PLAYING' ||
              tournamentLiveAndPaired) &&
            (sm.phase === 'READY' || sm.phase === 'MATCH_OVER')
          ) {
            const isFreshAfterMatchOver = sm.phase === 'MATCH_OVER';
            sm.scoreP1 = isFreshAfterMatchOver ? 0 : rt.match.scoreHome;
            sm.scoreP2 = isFreshAfterMatchOver ? 0 : rt.match.scoreAway;
            sm.roundNumber = isFreshAfterMatchOver
              ? 1
              : Math.max(1, sm.scoreP1 + sm.scoreP2 + 1);
            sm.matchWinner = null;
            resetSumoRound(sm, 'POSITIONING');
            sm.p1Ready = p1IsCpu;
            sm.p2Ready = p2IsCpu;
            for (const s of ALL_SLOTS) rt.relayedReadySlots[s] = false;
            rt.host.resetReadyStates();
            for (const r of rt.match.robots) {
              r.isReady = r.slot === 'p1' ? p1IsCpu : p2IsCpu;
            }
          } else if (
            rt.match.phase === 'READY' &&
            !tournamentLiveAndPaired &&
            sm.phase !== 'READY'
          ) {
            sm.scoreP1 = 0;
            sm.scoreP2 = 0;
            sm.roundNumber = 1;
            sm.matchWinner = null;
            resetSumoRound(sm, 'READY');
          }

          if (rt.match.phase !== 'PAUSED' && rt.match.phase !== 'GAME_OVER') {
            const nowSec = now / 1000;

            if (sm.phase === 'POSITIONING') {
              // Sync direct-connected or relayed ready flags; CPUs auto-ready, humans MUST press Ready!
              if (p1IsCpu) sm.p1Ready = true;
              else if (rt.relayedReadySlots.p1 || rt.status?.readySlots.p1) sm.p1Ready = true;
              if (p2IsCpu) sm.p2Ready = true;
              else if (rt.relayedReadySlots.p2 || rt.status?.readySlots.p2) sm.p2Ready = true;
            }

            const p1Flip = rt.flippedSlots.p1 && p1Fallback.controlMode === 'arcade' ? -1 : 1;
            const p2Flip = rt.flippedSlots.p2 && p2Fallback?.controlMode === 'arcade' ? -1 : 1;

            const p1In: SumoInput = p1IsCpu
              ? sm.phase === 'READY'
                ? { throttle: 0, steer: 0, boost: false, speedLevel: 9, controlMode: 'arcade' }
                : computeSumoCpuInput(sm.bots[0], sm.bots[1], rt.cpuDifficultyBySide.home ?? 'medium', nowSec)
              : {
                  throttle: p1Fallback.throttle * p1Flip,
                  steer: -p1Fallback.turn * p1Flip,
                  boost: p1Fallback.speedLevel >= 10,
                  speedLevel: 9,
                  controlMode: p1Fallback.controlMode === 'car' ? 'car' : 'arcade',
                };
            const p2In: SumoInput = p2IsCpu
              ? sm.phase === 'READY'
                ? { throttle: 0, steer: 0, boost: false, speedLevel: 9, controlMode: 'arcade' }
                : computeSumoCpuInput(sm.bots[1], sm.bots[0], rt.cpuDifficultyBySide.away ?? 'medium', nowSec)
              : {
                  throttle: (p2Fallback?.throttle ?? 0) * p2Flip,
                  steer: -(p2Fallback?.turn ?? 0) * p2Flip,
                  boost: (p2Fallback?.speedLevel ?? 0) >= 10,
                  speedLevel: 9,
                  controlMode: p2Fallback?.controlMode === 'car' ? 'car' : 'arcade',
                };

            const prevSumoPhase = sm.phase;
            for (let k = 0; k < subStepCount; k++) {
              stepSumoPhysics(sm, p1In, p2In, stepDt, nowSec);
            }

            // When a new round begins (ROUND_OVER -> POSITIONING), reset human Ready flags so players press Ready again!
            if (prevSumoPhase === 'ROUND_OVER' && sm.phase === 'POSITIONING') {
              sm.p1Ready = p1IsCpu;
              sm.p2Ready = p2IsCpu;
              for (const s of ALL_SLOTS) rt.relayedReadySlots[s] = false;
              rt.host.resetReadyStates();
              for (const r of rt.match.robots) {
                r.isReady = r.slot === 'p1' ? p1IsCpu : p2IsCpu;
              }
            }

            // Mirror live Sumo state into rt.match so Bracket, Leaderboard, Spectator & Snapshots work 1:1
            // Keep rt.match.phase === 'READY' during POSITIONING before both robots ready up so rooms never show as PLAYING early
            rt.match.scoreHome = sm.scoreP1;
            rt.match.scoreAway = sm.scoreP2;
            rt.match.matchTimeRemaining = sm.roundTimeLeft;
            rt.match.countdownTimer = sm.phase === 'REVEAL' ? sm.revealTimer : sm.countdownTimer;
            rt.match.phase =
              sm.phase === 'MATCH_OVER'
                ? 'GAME_OVER'
                : sm.phase === 'COUNTDOWN' || sm.phase === 'REVEAL'
                  ? 'COUNTDOWN'
                  : sm.phase === 'READY' || sm.phase === 'POSITIONING'
                    ? 'READY'
                    : 'PLAYING';
            if (rt.match.robots[0]) {
              rt.match.robots[0].x = sm.bots[0].x;
              rt.match.robots[0].z = sm.bots[0].z;
              rt.match.robots[0].heading = sm.bots[0].yaw;
              rt.match.robots[0].vx = sm.bots[0].vx;
              rt.match.robots[0].vz = sm.bots[0].vz;
              rt.match.robots[0].isReady = sm.p1Ready;
              rt.match.robots[0].wheelAngleLeft = sm.bots[0].wheelDist * 8;
              rt.match.robots[0].wheelAngleRight = sm.bots[0].wheelDist * 8;
            }
            if (rt.match.robots[1]) {
              rt.match.robots[1].x = sm.bots[1].x;
              rt.match.robots[1].z = sm.bots[1].z;
              rt.match.robots[1].heading = sm.bots[1].yaw;
              rt.match.robots[1].vx = sm.bots[1].vx;
              rt.match.robots[1].vz = sm.bots[1].vz;
              rt.match.robots[1].isReady = sm.p2Ready;
              rt.match.robots[1].wheelAngleLeft = sm.bots[1].wheelDist * 8;
              rt.match.robots[1].wheelAngleRight = sm.bots[1].wheelDist * 8;
            }
          }
        } else if (rt.match.phase !== 'PAUSED' && rt.match.phase !== 'GAME_OVER') {
          for (let k = 0; k < subStepCount; k++) {
            stepMatchPhysics(rt.match, p1Fallback, p2Fallback, stepDt, remoteInputs, {
              allowUnconnectedCpuFallback: rt.byeAiActive,
              manualCpuOnly: !rt.byeAiActive,
              cpuControlledSlots: rt.cpuFilledSlots,
              cpuDifficultyBySide: rt.cpuDifficultyBySide,
              flippedOverheadSlots: rt.flippedSlots,
              chaseSlots: rt.chaseSlots,
            });
          }
        }

        // Sync broken robot slots to connected phones ONLY when a robot is broken or clearing a prior breakdown (zero per-frame alloc/JSON!)
        {
          let anyBroken = false;
          for (const r of rt.match.robots) {
            if (r.broken && !r.hidden) {
              anyBroken = true;
              break;
            }
          }
          if (anyBroken || (rt.lastBrokenSig && rt.lastBrokenSig !== '{}')) {
            const nextBroken: Partial<
              Record<PlayerSlot, { stage: 'wheels' | 'battery'; wheelL: boolean; wheelR: boolean; bat1: boolean; bat2: boolean }>
            > = {};
            if (anyBroken) {
              for (const r of rt.match.robots) {
                if (r.broken && !r.hidden) {
                  nextBroken[r.slot] = r.repairProgress ?? {
                    stage: 'wheels',
                    wheelL: false,
                    wheelR: false,
                    bat1: false,
                    bat2: false,
                  };
                }
              }
            }
            const bSig = anyBroken ? JSON.stringify(nextBroken) : '{}';
            if (bSig !== (rt.lastBrokenSig ?? '{}')) {
              rt.lastBrokenSig = bSig;
              rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
                waitingForOpponent: rt.waitingForOpponent,
                roomLabel: rt.label,
                allowPlayerPause: true,
                tournamentStarted: tournamentStatusRef.current === 'STARTED',
                tournamentCountdown: tournamentCountdownRef.current,
                brokenSlots: nextBroken,
              });
            }
          }
        }

        // Push lobby metadata immediately on any phase transition (e.g. COUNTDOWN -> PLAYING, PLAYING -> GAME_OVER)
        if (rt.match.phase !== rt.lastLobbyPhase) {
          rt.lastLobbyPhase = rt.match.phase;
          metaVersionRef.current += 1;
          directoryCache = null;
          bracketCache = null;
          rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
            waitingForOpponent: rt.waitingForOpponent,
            roomLabel: rt.label,
            allowPlayerPause: true,
            tournamentStarted: tournamentStatusRef.current === 'STARTED',
            tournamentCountdown: tournamentCountdownRef.current,
          });
        }

        // Live mid-match score persistence (batched per frame + coalesced 300ms storage/broadcast without syncedSlots bloat!)
        if (!rt.byeAiActive && rt.match.phase !== 'GAME_OVER') {
          const liveBm = bracketById.get(rt.matchId);
          if (
            liveBm &&
            liveBm.status !== 'FINISHED' &&
            (liveBm.scoreHome !== rt.match.scoreHome || liveBm.scoreAway !== rt.match.scoreAway)
          ) {
            if (!pendingScoreUpdates) pendingScoreUpdates = new Map();
            pendingScoreUpdates.set(rt.matchId, {
              scoreHome: rt.match.scoreHome,
              scoreAway: rt.match.scoreAway,
            });
          }
        }

        if (rt.match.phase === 'GAME_OVER' && !rt.byeAiActive) {
          const currentMatchNode = bracketById.get(rt.matchId);
          const needsCompletionSync =
            !rt.finishedReported ||
            (currentMatchNode !== undefined &&
              (currentMatchNode.status !== 'FINISHED' || currentMatchNode.winner === null));
          if (needsCompletionSync) {
            rt.finishedReported = true;
            handleMatchComplete(rt.roomId, rt.match.scoreHome, rt.match.scoreAway);
            directoryCache = null;
            bracketCache = null;
            cachedBracketRef = bracketRef.current;
            cachedBracketById = new Map(cachedBracketRef.map((bm) => [bm.id, bm]));
            bracketById = cachedBracketById;
          }
        }

        // Adaptive + staggered live broadcast cadence (prevents 6-16+ simultaneous rooms from bursting on the same frame)
        const hasActiveDrive = ALL_SLOTS.some(
          (s) =>
            rt.remoteSlots[s].connected &&
            (rt.remoteSlots[s].active ||
              Math.abs(rt.remoteSlots[s].throttle) > 0.02 ||
              Math.abs(rt.remoteSlots[s].turn) > 0.02),
        );
        const roomBroadcastInterval =
          rt.match.phase === 'PAUSED' || rt.match.phase === 'GAME_OVER'
            ? 500
            : rt.match.phase === 'PLAYING' || rt.match.phase === 'COUNTDOWN'
              ? liveBroadcastIntervalMs
              : hasActiveDrive
                ? 50
                : 250;
        const staggerMs = (rt.roomId * 5) % roomBroadcastInterval;
        if (
          rt.host.getTotalConnectionCount() > 0 &&
          now - rt.lastBroadcastAt >= roomBroadcastInterval + staggerMs
        ) {
          rt.lastBroadcastAt = now;
          const matchNode =
            bracketById.get(rt.matchId) ?? bracketRef.current.find((bm) => bm.id === rt.matchId);
          rt.host.broadcastSpectatorFrame(buildSnapshot(rt, matchNode, bracketRef.current));
        }

        // Send tournament directory + bracket metadata ONLY on real state change (plus 15s keepalive — stops 900ms JSON flood!)
        if (
          rt.host.getTotalConnectionCount() > 0 &&
          (rt.lastMetaVersion !== metaVersionRef.current || now - rt.lastMetaBroadcastAt >= 15000)
        ) {
          rt.lastMetaBroadcastAt = now;
          rt.lastMetaVersion = metaVersionRef.current;
          if (!directoryCache) directoryCache = buildRoomDirectory(bracketRef.current, roomsRef.current);
          if (!bracketCache) bracketCache = buildBracketDirectory(bracketRef.current, roomsRef.current);
          rt.host.broadcastTournamentMeta(directoryCache, bracketCache);
        }
      }

      // Apply any batched mid-match score updates once per frame and coalesce heavy localStorage/network writes
      if (pendingScoreUpdates && pendingScoreUpdates.size > 0) {
        const updates = pendingScoreUpdates;
        const nextBracket = bracketRef.current.map((bm) => {
          const upd = updates.get(bm.id);
          return upd ? { ...bm, scoreHome: upd.scoreHome, scoreAway: upd.scoreAway } : bm;
        });
        bracketRef.current = nextBracket;
        cachedBracketRef = nextBracket;
        cachedBracketById = new Map(nextBracket.map((bm) => [bm.id, bm]));
        cachedStakesById.clear();
        setBracket(nextBracket);
        scheduleCoalescedScorePersist();
      }

      // Spotlight room 3D sync + Web Audio cues (ONLY render WebGL when floating Live Camera modal is open!)
      const spot = roomsRef.current.get(spotlightRoomRef.current);
      if (spot) {
        if (render3D && liveCameraOpenRef.current) {
          if (activeGameTypeRef.current === 'sumo' && spot.sumoMatch) {
            const r0 = spot.match.robots[0];
            const r1 = spot.match.robots[1];
            spot.sumoMatch.bots[0].hidden = Boolean(!r0 || r0.hidden);
            spot.sumoMatch.bots[1].hidden = Boolean(!r1 || r1.hidden);
            sumoSceneRef.current?.setBotColors(
              r0 ? resolveRobotHex(r0.color) : '#F05A1A',
              r1 ? resolveRobotHex(r1.color) : '#0EA5E9',
              r0?.armColor ? resolveRobotHex(r0.armColor) : '#1E293B',
              r1?.armColor ? resolveRobotHex(r1.armColor) : '#1E293B',
            );
            sumoSceneRef.current?.updateFrame(spot.sumoMatch, dt);
          } else {
            sceneRef.current?.syncState(spot.match, dt);
          }
        }
        const m = spot.match;
        const cInt =
          m.phase === 'COUNTDOWN' ? Math.max(1, Math.min(3, Math.ceil(m.countdownTimer))) : 0;
        const prev = spotAudioPrevRef.current;
        if (!prev || prev.roomId !== spot.roomId) {
          spotAudioPrevRef.current = {
            roomId: spot.roomId,
            phase: m.phase,
            countdownInt: cInt,
            scoreHome: m.scoreHome,
            scoreAway: m.scoreAway,
            overtime: m.overtime,
            deadlock: m.deadlockCount,
          };
        } else {
          if (prev.phase === 'COUNTDOWN' && m.phase === 'PLAYING') {
            playWhistleStart();
          }
          const spotMatchNode = bracketRef.current.find((bm) => bm.id === spot.matchId);
          const isGrandFinalFinish =
            m.phase === 'GAME_OVER' && Boolean(spotMatchNode && isGrandFinalBracketMatch(spotMatchNode));
          if (!isGrandFinalFinish) {
            if (m.scoreHome > prev.scoreHome) {
              playGoalHorn('home');
            } else if (m.scoreAway > prev.scoreAway) {
              playGoalHorn('away');
            }
          }
          if (!prev.overtime && m.overtime) {
            playOvertimeSiren();
          }
          if (m.deadlockCount !== null && m.deadlockCount !== prev.deadlock) {
            playDeadlockTick(m.deadlockCount);
          }
          prev.phase = m.phase;
          prev.countdownInt = cInt;
          prev.scoreHome = m.scoreHome;
          prev.scoreAway = m.scoreAway;
          prev.overtime = m.overtime;
          prev.deadlock = m.deadlockCount;
        }
      }

      hudTimer += dt;
      if (hudTimer >= 0.25) {
        hudTimer = 0;
        const summaries: RoomRuntimeSummary[] = [];
        let sig = '';
        let urgentSig = '';
        for (const m of bracketRef.current) {
          if (m.roomId === null) continue;
          const rt = roomsRef.current.get(m.roomId);
          if (!rt) continue;
          const avail = activeSlotsForMode(rt.match.mode);
          const eff = getEffectiveSlotFlags(rt);
          const hSlots = teamSlotsForSide(rt.match.mode, 'home');
          const aSlots = teamSlotsForSide(rt.match.mode, 'away');
          const homeConnectedCount = isAiOpponentName(m.homeTeam)
            ? hSlots.length
            : hSlots.filter((s) => eff.connectedSlots[s]).length;
          const awayConnectedCount = isAiOpponentName(m.awayTeam)
            ? aSlots.length
            : aSlots.filter((s) => eff.connectedSlots[s]).length;
          const homeAllConnected =
            isAiOpponentName(m.homeTeam) || hSlots.every((s) => eff.connectedSlots[s]);
          const awayAllConnected =
            isAiOpponentName(m.awayTeam) || aSlots.every((s) => eff.connectedSlots[s]);
          const connectedCount = avail.filter((s) => eff.connectedSlots[s]).length;
          const readyCount = avail.filter((s) => eff.connectedSlots[s] && eff.readySlots[s]).length;
          let mStakes = cachedStakesById.get(m.id);
          if (!mStakes) {
            mStakes = describeMatchStakes(m, bracketRef.current);
            cachedStakesById.set(m.id, mStakes);
          }
          // Intentionally omit ticking clock seconds from sig to prevent 1Hz full-page React re-renders!
          urgentSig += `${rt.roomId}:${rt.match.phase}:${rt.match.scoreHome}-${rt.match.scoreAway}:${rt.match.overtime ? 1 : 0}|`;
          sig += `${rt.roomId}:${rt.match.phase}:${rt.match.scoreHome}-${rt.match.scoreAway}:${rt.match.overtime ? 1 : 0}:${connectedCount}/${readyCount}:${homeConnectedCount}/${hSlots.length}-${awayConnectedCount}/${aSlots.length}:${rt.teamNames.home}:${rt.teamNames.away}:${mStakes.title}:${rt.host.getSpectatorCount()}|`;
          summaries.push({
            roomId: rt.roomId,
            roomCode: rt.host.roomCode,
            matchId: m.id,
            label: m.label,
            isWaitingStage: rt.isWaitingStage,
            waitingForOpponent: rt.waitingForOpponent,
            mode: rt.match.mode,
            phase: rt.match.phase,
            teamHome: rt.teamNames.home,
            teamAway: rt.teamNames.away,
            scoreHome: rt.match.scoreHome,
            scoreAway: rt.match.scoreAway,
            timeRemaining: rt.match.matchTimeRemaining,
            overtime: rt.match.overtime,
            autoStartPending: rt.autoStartTimer !== null || rt.autoStartAt !== null,
            connectedCount,
            readyCount,
            maxSlots: avail.length,
            spectatorCount: rt.host.getSpectatorCount(),
            homeAllConnected,
            awayAllConnected,
            homeConnectedCount,
            awayConnectedCount,
            homeRequiredCount: hSlots.length,
            awayRequiredCount: aSlots.length,
            matchTitle: mStakes.title,
            matchStakes: mStakes.stakesLine,
            matchTone: mStakes.tone,
          });
        }
        const urgentChanged = urgentSig !== lastUrgentSummariesSig;
        if (sig !== lastSummariesSig && (urgentChanged || now - lastSummariesCommitAt >= 250)) {
          lastSummariesSig = sig;
          lastUrgentSummariesSig = urgentSig;
          lastSummariesCommitAt = now;
          setRoomSummaries(summaries);
        }
      }
    };

    stepAllRoomsRef.current = stepAllRooms;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) return;
      stepAllRooms(now, true);
    };

    // Unthrottled 60Hz inline Web Worker ticker + fallback interval so all rooms keep running & streaming
    // at full speed EVEN when the Management tab is in the background!
    let bgWorker: Worker | null = null;
    let bgWorkerUrl: string | null = null;
    try {
      const blob = new Blob(['setInterval(() => postMessage(0), 16);'], {
        type: 'application/javascript',
      });
      bgWorkerUrl = URL.createObjectURL(blob);
      bgWorker = new Worker(bgWorkerUrl);
      bgWorker.onmessage = () => {
        if (document.hidden) {
          stepAllRooms(performance.now(), false);
        }
      };
    } catch {
      // Fallback if Worker blocked
    }
    const bgFallbackTimer = window.setInterval(() => {
      if (document.hidden) {
        stepAllRooms(performance.now(), false);
      }
    }, 100);

    rafId = window.requestAnimationFrame(tick);
    return () => {
      stepAllRoomsRef.current = null;
      if (scorePersistTimerRef.current !== null) {
        window.clearTimeout(scorePersistTimerRef.current);
        scorePersistTimerRef.current = null;
      }
      window.cancelAnimationFrame(rafId);
      window.clearInterval(bgFallbackTimer);
      bgWorker?.terminate();
      if (bgWorkerUrl) URL.revokeObjectURL(bgWorkerUrl);
    };
  }, [buildCurrentSavedState, handleMatchComplete, startRoomMatch, tournamentId]);

  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    sceneRef.current?.setSpectateTarget(followTarget);
  }, [followTarget]);

  // Resize & render 3D spectator canvas immediately whenever the floating Live Camera modal opens or switches rooms
  useEffect(() => {
    if (!liveCameraOpen) return;
    const syncAndResize = () => {
      if (activeGameTypeRef.current === 'sumo') {
        sumoSceneRef.current?.resize();
        const spot = roomsRef.current.get(spotlightRoomRef.current);
        if (spot?.sumoMatch) {
          sumoSceneRef.current?.updateFrame(spot.sumoMatch, 0.016);
        }
      } else {
        sceneRef.current?.resize();
        const spot = roomsRef.current.get(spotlightRoomRef.current);
        if (spot) {
          sceneRef.current?.syncState(spot.match, 0.016);
        }
      }
    };
    const raf = window.requestAnimationFrame(syncAndResize);
    const t = window.setTimeout(syncAndResize, 120);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [liveCameraOpen, spotlightRoomId, spectatorCanvasEl]);

  useEffect(() => {
    const onFs = () => {
      const fs = Boolean(document.fullscreenElement);
      setSpecFullscreen(fs);
      (
        sceneRef.current as
          | (SoccerArenaSceneController & { setFocusMode?: (focused: boolean) => void })
          | null
      )?.setFocusMode?.(fs);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (qrModalRoomId === null) return;
    let rt = roomsRef.current.get(qrModalRoomId);
    if (!rt) {
      const matchNode = bracketRef.current.find((m) => m.roomId === qrModalRoomId);
      if (matchNode) rt = ensureRoomRuntime(matchNode) ?? undefined;
    }
    if (!rt) return;
    const playerUrl = buildRoomJoinUrl(rt.host.roomCode, rt.match.mode);
    const specUrl = buildSpectatorUrl(rt.host.roomCode);
    void Promise.all([
      QRCode.toDataURL(playerUrl, { width: 220, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } }),
      QRCode.toDataURL(specUrl, { width: 220, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } }),
    ]).then(([player, spectator]) => setQrImages({ player, spectator }));
  }, [qrModalRoomId, ensureRoomRuntime]);

  const hasLiveOrFinishedMatches = useCallback((): boolean => {
    if (bracketRef.current.some((m) => m.status === 'FINISHED' || m.status === 'LIVE')) {
      return true;
    }
    for (const rt of roomsRef.current.values()) {
      if (
        rt.match.phase === 'PLAYING' ||
        rt.match.phase === 'COUNTDOWN' ||
        rt.match.phase === 'PAUSED' ||
        rt.match.phase === 'GAME_OVER'
      ) {
        return true;
      }
    }
    return false;
  }, []);

  const resetAllRetainedRuntimes = useCallback(() => {
    for (const rt of roomsRef.current.values()) {
      if (rt.autoStartTimer !== null) {
        window.clearTimeout(rt.autoStartTimer);
        rt.autoStartTimer = null;
      }
      rt.autoStartAt = null;
      rt.finishedReported = false;
      rt.finishedAt = null;
      rt.pendingSlotTransfers = undefined;
      rt.pendingTeamTransfers = undefined;
      rt.pendingChampionNotices = undefined;
      rt.countdownHomeHadPlayers = false;
      rt.countdownAwayHadPlayers = false;
      rt.awaitingNewSideFirstConnect = null;
      resetFullMatch(rt.match);
      rt.match.phase = 'READY';
      rt.lastLobbyPhase = 'READY';
      for (const r of rt.match.robots) {
        r.isReady = false;
      }
      rt.host.resetReadyStates();
      rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, 'READY', {
        waitingForOpponent: rt.waitingForOpponent,
        roomLabel: rt.label,
        allowPlayerPause: true,
      });
    }
  }, []);

  const handleAwardWalkover = useCallback(
    (roomId: number, winnerSide: 'home' | 'away') => {
      const rt = roomsRef.current.get(roomId);
      const matchNode = bracketRef.current.find((m) => m.roomId === roomId && m.status !== 'FINISHED');
      if (!rt || !matchNode || rt.waitingForOpponent) return;
      const winnerTeam = winnerSide === 'home' ? matchNode.homeTeam : matchNode.awayTeam;
      setConfirmDialog({
        eyebrow: 'Walkover Decision',
        title: `Award win to ${winnerTeam}?`,
        message: `Award a walkover victory in ${matchNode.label} to ${winnerTeam}? This ends the match immediately and advances ${winnerTeam} to the next stage.`,
        confirmLabel: `Advance ${winnerTeam}`,
        tone: 'emerald',
        onConfirm: () => {
          const finalHome =
            winnerSide === 'home'
              ? Math.max(rt.match.scoreHome, rt.match.scoreAway + 1)
              : rt.match.scoreHome;
          const finalAway =
            winnerSide === 'away'
              ? Math.max(rt.match.scoreAway, rt.match.scoreHome + 1)
              : rt.match.scoreAway;
          setWalkoverRoomId(null);
          handleMatchComplete(roomId, finalHome, finalAway, winnerSide);
        },
      });
    },
    [handleMatchComplete],
  );

  const handleOpenAddRoomModal = () => {
    const lockedFmt: GameMode = eventMetaRef.current.format ?? seedRooms[0]?.mode ?? '2v2-cpu';
    setNewRoomMode(lockedFmt);
    setNewRoomRule(targetScoreState === null ? 'deathmatch' : 'score');
    setNewRoomScoreInput(
      targetScoreState !== null
        ? String(targetScoreState)
        : String(defaultRaceTargetForMode(lockedFmt)),
    );
    setNewRoomHome('TBD');
    setNewRoomAway('TBD');
    setAddRoomModalOpen(true);
  };

  const executeAddRoom = () => {
    const lockedFmt: GameMode = eventMetaRef.current.format ?? newRoomMode;
    const nextRoomId = seedRooms.length > 0 ? Math.max(...seedRooms.map((r) => r.roomId)) + 1 : 1;
    const parsedScore = Math.max(
      1,
      Math.min(99, parseInt(newRoomScoreInput, 10) || defaultRaceTargetForMode(lockedFmt)),
    );
    const roomTarget: number | null = newRoomRule === 'deathmatch' ? null : parsedScore;
    const nextSeeds: SeedRoomConfig[] = [
      ...seedRooms,
      {
        roomId: nextRoomId,
        mode: lockedFmt,
        targetScore: roomTarget,
        homeTeam: newRoomHome.trim().toUpperCase().slice(0, 14) || 'TBD',
        awayTeam: newRoomAway.trim().toUpperCase().slice(0, 14) || 'TBD',
      },
    ];
    clearAllTransferTimers();
    let placersForRebuild = topPlacersCountRef.current;
    if (placersAutoModeRef.current) {
      placersForRebuild = computeAutoTopPlacers(nextSeeds);
      topPlacersCountRef.current = placersForRebuild;
      setTopPlacersCount(placersForRebuild);
      setTopPlacersInput(String(placersForRebuild));
    }
    const freshBracket = buildDynamicBracket(nextSeeds, placersForRebuild);
    bracketRef.current = freshBracket;
    seedRoomsRef.current = nextSeeds;
    metaVersionRef.current += 1;
    setRoomsFullNotice(null);
    setSeedRooms(nextSeeds);
    setBracket(freshBracket);
    resetAllRetainedRuntimes();
    setSpotlightRoomId(nextRoomId);
    setAddRoomModalOpen(false);
  };

  const handleConfirmAddRoom = () => {
    if (hasLiveOrFinishedMatches()) {
      setConfirmDialog({
        eyebrow: 'Rebuild Bracket',
        title: 'Add room and reset progress?',
        message:
          'Adding a new room will rebuild the tournament bracket and reset live or finished match scores. Do you want to continue?',
        confirmLabel: 'Rebuild & Add Room',
        tone: 'amber',
        onConfirm: executeAddRoom,
      });
      return;
    }
    executeAddRoom();
  };

  const applyTopPlacersCount = useCallback(
    (nextCount: number, opts?: { autoMode?: boolean }) => {
      const clamped = Math.max(2, Math.min(32, Math.round(nextCount)));
      if (opts?.autoMode !== undefined) {
        placersAutoModeRef.current = opts.autoMode;
        setPlacersAutoMode(opts.autoMode);
      }
      topPlacersCountRef.current = clamped;
      setTopPlacersCount(clamped);
      setTopPlacersInput(String(clamped));

      const synced = syncPlacementMatchesLive(
        bracketRef.current,
        seedRoomsRef.current,
        clamped,
      );
      bracketRef.current = synced;
      metaVersionRef.current += 1;
      setBracket(synced);

      // Ensure any newly created non-BYE placement matches have a live runtime
      for (const pm of synced) {
        if (pm.placementTier && !pm.isBye && pm.roomId !== null && !roomsRef.current.has(pm.roomId)) {
          ensureRoomRuntime(pm);
        }
      }

      const st = buildCurrentSavedState();
      st.topPlacersCount = clamped;
      st.placersAutoMode = placersAutoModeRef.current;
      st.bracket = synced;
      lastSelfBroadcastAtRef.current = Date.now();
      const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
      tournamentSlotsRef.current = updatedBundle.slots;
      setTournamentSlots(updatedBundle.slots);
      st.availableTournaments = buildPublicTournamentSummaries(
        updatedBundle.slots,
        activeSlotIdRef.current,
      );
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
    },
    [buildCurrentSavedState, ensureRoomRuntime, tournamentId],
  );

  const requestToggleTournamentLock = useCallback(() => {
    const next = !tournamentLockedRef.current;
    setConfirmDialog({
      eyebrow: next ? 'Lock Tournament' : 'Unlock Tournament',
      title: next ? 'Lock Tournament Joining?' : 'Re-Open Tournament Joining?',
      message: next
        ? 'New teams will no longer be able to join open slots until you unlock. Currently joined teams stay connected.'
        : 'Open slots will immediately reopen so new teams can join live.',
      confirmLabel: next ? 'Proceed · Lock' : 'Proceed · Unlock',
      tone: next ? 'danger' : 'emerald',
      onConfirm: () => toggleTournamentLock(),
    });
  }, [toggleTournamentLock]);

  const getStartControllerReadiness = useCallback(() => {
    const missing: Array<{ roomLabel: string; teamName: string; filled: number; required: number }> = [];
    let joinedTeams = 0;
    const round1Matches = bracketRef.current.filter((m) => m.roundIndex === 0 && !m.placementTier);
    for (const m of round1Matches) {
      if (m.roomId === null) continue;
      const rt = roomsRef.current.get(m.roomId);
      if (!rt) continue;
      const { connectedSlots } = getEffectiveSlotFlags(rt);
      const homeSlots: PlayerSlot[] =
        rt.match.mode === '3v3-cpu'
          ? ['p1', 'p2', 'p3']
          : rt.match.mode === '2v2-cpu'
            ? ['p1', 'p2']
            : ['p1'];
      const awaySlots: PlayerSlot[] =
        rt.match.mode === '3v3-cpu'
          ? ['p4', 'p5', 'p6']
          : rt.match.mode === '2v2-cpu'
            ? ['p3', 'p4']
            : ['p2'];

      const homeName = (m.homeTeam || rt.teamNames.home || '').trim();
      const awayName = (m.awayTeam || rt.teamNames.away || '').trim();

      if (homeName && !isPlaceholderTeamName(homeName)) {
        joinedTeams += 1;
        if (!isAiOpponentName(homeName)) {
          const filled = homeSlots.filter((s) => connectedSlots[s] || Boolean(rt.cpuFilledSlots[s])).length;
          if (filled < homeSlots.length) {
            missing.push({ roomLabel: m.label, teamName: homeName, filled, required: homeSlots.length });
          }
        }
      }
      if (awayName && !isPlaceholderTeamName(awayName) && !m.isBye) {
        joinedTeams += 1;
        if (!isAiOpponentName(awayName)) {
          const filled = awaySlots.filter((s) => connectedSlots[s] || Boolean(rt.cpuFilledSlots[s])).length;
          if (filled < awaySlots.length) {
            missing.push({ roomLabel: m.label, teamName: awayName, filled, required: awaySlots.length });
          }
        }
      }
    }
    return { joinedTeams, missing };
  }, []);

  const requestStartTournament = useCallback(() => {
    const { joinedTeams, missing } = getStartControllerReadiness();
    if (joinedTeams === 0) {
      setConfirmDialog({
        eyebrow: 'Controllers Required',
        title: 'Cannot Start · No Teams Connected',
        message:
          'At least one team must join a room and connect all of their phone controllers before starting the tournament.',
        confirmLabel: 'OK',
        tone: 'amber',
        onConfirm: () => {},
      });
      return;
    }
    if (missing.length > 0) {
      setConfirmDialog({
        eyebrow: 'Controllers Required Before Start',
        title: `Waiting for ${missing.length} Team${missing.length > 1 ? 's' : ''} to Connect Controllers`,
        message: 'Every joined team must have all controllers connected (or filled with CPU) before starting:',
        bullets: missing.map(
          (x) => `${x.roomLabel} · ${x.teamName} (${x.filled}/${x.required} connected)`,
        ),
        confirmLabel: 'OK · Wait for Controllers',
        tone: 'amber',
        onConfirm: () => {},
      });
      return;
    }
    setConfirmDialog({
      eyebrow: 'Start Tournament',
      title: 'Start Tournament Now?',
      message:
        'All joined team controllers are connected! Begins a live 3 · 2 · 1 countdown across all rooms. Rooms can still be paused and controllers can still connect or reconnect anytime mid-game.',
      confirmLabel: 'Proceed · Start',
      tone: 'emerald',
      onConfirm: () => handleStartTournament(),
    });
  }, [getStartControllerReadiness, handleStartTournament]);

  const requestPauseTournament = useCallback(() => {
    setConfirmDialog({
      eyebrow: 'Pause Tournament',
      title: 'Pause All Live Matches?',
      message:
        'Immediately pauses every active room and freezes all connected robot controllers until you resume.',
      confirmLabel: 'Proceed · Pause',
      tone: 'amber',
      onConfirm: () => handlePauseTournament(),
    });
  }, [handlePauseTournament]);

  const requestResumeTournament = useCallback(() => {
    setConfirmDialog({
      eyebrow: 'Resume Tournament',
      title: 'Resume All Paused Matches?',
      message:
        'Resumes all paused rooms immediately while preserving exact scores and remaining match clocks.',
      confirmLabel: 'Proceed · Resume',
      tone: 'emerald',
      onConfirm: () => handleResumeTournament(),
    });
  }, [handleResumeTournament]);

  const requestToggleBreakdown = useCallback(() => {
    const next = !breakdownEnabledRef.current;
    setConfirmDialog({
      eyebrow: 'Breakdown Challenge',
      title: next ? 'Enable Sidewall Breakdown Challenge?' : 'Disable Sidewall Breakdown Challenge?',
      message: next
        ? `Sidewall boost pins (>=15% boost) will immediately trigger car repairs at ${breakdownChancePctRef.current}% across all live rooms.`
        : 'Sidewall breakdowns will immediately turn OFF across all live rooms, and any currently broken cars will be repaired right away.',
      confirmLabel: next ? 'Proceed · Turn ON' : 'Proceed · Turn OFF',
      tone: next ? 'amber' : 'emerald',
      onConfirm: () => {
        breakdownEnabledRef.current = next;
        setBreakdownEnabled(next);
        for (const rt of roomsRef.current.values()) {
          rt.match.breakdownEnabled = next;
          if (!next) {
            let repairedAny = false;
            for (const r of rt.match.robots) {
              if (r.broken && repairRobot(rt.match, r.slot)) {
                repairedAny = true;
              }
            }
            if (repairedAny) {
              rt.lastBrokenSig = '{}';
              rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
                waitingForOpponent: rt.waitingForOpponent,
                roomLabel: rt.label,
                allowPlayerPause: true,
                tournamentStarted: tournamentStatusRef.current === 'STARTED',
                tournamentCountdown: tournamentCountdownRef.current,
                brokenSlots: {},
              });
              const matchNode = bracketRef.current.find((bm) => bm.id === rt.matchId);
              if (rt.host.getTotalConnectionCount() > 0) {
                rt.host.broadcastSpectatorFrame(buildSnapshot(rt, matchNode, bracketRef.current));
              }
            }
          }
        }
      },
    });
  }, []);

  const requestBreakdownChanceChange = useCallback((nextPct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextPct)));
    if (clamped === breakdownChancePctRef.current) {
      setBreakdownChanceInput(String(clamped));
      return;
    }
    setConfirmDialog({
      eyebrow: 'Breakdown Probability',
      title: `Set Breakdown Chance to ${clamped}%?`,
      message: `All active and upcoming tournament rooms will immediately use a ${clamped}% sidewall breakdown probability.`,
      confirmLabel: `Proceed · Set ${clamped}%`,
      tone: 'amber',
      onConfirm: () => {
        breakdownChancePctRef.current = clamped;
        setBreakdownChancePct(clamped);
        setBreakdownChanceInput(String(clamped));
        for (const rt of roomsRef.current.values()) {
          rt.match.breakdownChancePct = clamped;
        }
      },
    });
  }, []);

  const requestBreakdownAttackersChange = useCallback(
    (nextCount: number) => {
      const maxAtk = maxBreakdownAttackersForMode(primarySeedMode);
      const clamped = Math.max(1, Math.min(maxAtk, Math.round(nextCount)));
      if (clamped === breakdownRequiredAttackersRef.current) return;
      const unit = clamped === 1 ? 'Player' : 'Players';
      setConfirmDialog({
        eyebrow: 'Repair Push Rule',
        title: `Set Wall Push Requirement to ${clamped} ${unit}?`,
        message: `All active and upcoming tournament rooms will immediately require ${clamped} boosting ${unit.toLowerCase()} pushing an opponent against the sidewall to trigger car repair.`,
        confirmLabel: `Proceed · Set ${clamped}P Push`,
        tone: 'amber',
        onConfirm: () => {
          breakdownRequiredAttackersRef.current = clamped;
          setBreakdownRequiredAttackers(clamped);
          for (const rt of roomsRef.current.values()) {
            rt.match.breakdownRequiredAttackers = clamped;
          }
          const st = buildCurrentSavedState();
          st.breakdownRequiredAttackers = clamped;
          lastSelfBroadcastAtRef.current = Date.now();
          const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
          tournamentSlotsRef.current = updatedBundle.slots;
          setTournamentSlots(updatedBundle.slots);
          st.availableTournaments = buildPublicTournamentSummaries(
            updatedBundle.slots,
            activeSlotIdRef.current,
          );
          mgmtHubServerRef.current?.broadcastState(st);
          saveAndBroadcastTournamentState(st, tournamentId);
        },
      });
    },
    [buildCurrentSavedState, primarySeedMode, tournamentId],
  );

  const requestControlPolicyChange = useCallback(
    (nextPolicy: TournamentControlPolicy) => {
      if (nextPolicy === controlPolicyRef.current) return;
      const label =
        nextPolicy === 'joystick'
          ? 'Joystick Only'
          : nextPolicy === 'erovoutika'
            ? 'Erovoutika Only'
            : 'Can Change (Joystick or Erovoutika)';
      setConfirmDialog({
        eyebrow: 'Player Controls Policy',
        title: `Switch Phone Controls to "${label}"?`,
        message: `All connected phones in this tournament will immediately follow "${label}" (no PC keyboard allowed).`,
        confirmLabel: 'Proceed · Apply Controls',
        tone: 'amber',
        onConfirm: () => {
          controlPolicyRef.current = nextPolicy;
          setControlPolicy(nextPolicy);
          for (const rt of roomsRef.current.values()) {
            rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
              controlPolicy: nextPolicy,
            });
          }
          const st = buildCurrentSavedState();
          st.controlPolicy = nextPolicy;
          lastSelfBroadcastAtRef.current = Date.now();
          const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
          tournamentSlotsRef.current = updatedBundle.slots;
          setTournamentSlots(updatedBundle.slots);
          st.availableTournaments = buildPublicTournamentSummaries(
            updatedBundle.slots,
            activeSlotIdRef.current,
          );
          mgmtHubServerRef.current?.broadcastState(st);
          saveAndBroadcastTournamentState(st, tournamentId);
        },
      });
    },
    [buildCurrentSavedState, tournamentId],
  );

  const requestTopPlacersChange = useCallback(
    (nextCount: number) => {
      const clamped = Math.max(2, Math.min(32, Math.round(nextCount)));
      if (clamped === topPlacersCountRef.current && !placersAutoModeRef.current) {
        setTopPlacersInput(String(clamped));
        return;
      }
      setConfirmDialog({
        eyebrow: 'Placement Matches',
        title: `Update Placers to Top ${clamped}?`,
        message: `Placement playoffs and official standings update live anytime (even mid-tournament) to Top ${clamped}.`,
        confirmLabel: `Apply · Top ${clamped}`,
        tone: 'amber',
        onConfirm: () => applyTopPlacersCount(clamped, { autoMode: false }),
      });
    },
    [applyTopPlacersCount],
  );

  const applyGlobalWinRule = (nextTarget: number | null) => {
    targetScoreRef.current = nextTarget;
    setTargetScoreState(nextTarget);
    const nextSeeds = seedRoomsRef.current.map((r) => ({ ...r, targetScore: nextTarget }));
    seedRoomsRef.current = nextSeeds;
    setSeedRooms(nextSeeds);
    const nextBracket = bracketRef.current.map((m) => ({ ...m, targetScore: nextTarget }));
    bracketRef.current = nextBracket;
    metaVersionRef.current += 1;
    setBracket(nextBracket);
    for (const rt of roomsRef.current.values()) {
      setTargetScore(rt.match, nextTarget);
      const matchNode = nextBracket.find((bm) => bm.id === rt.matchId);
      rt.lastBroadcastAt = performance.now();
      rt.host.broadcastSpectatorFrame(buildSnapshot(rt, matchNode));
    }
    const st = buildCurrentSavedState();
    st.targetScore = nextTarget;
    st.seedRooms = nextSeeds;
    st.bracket = nextBracket;
    lastSelfBroadcastAtRef.current = Date.now();
    const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
    tournamentSlotsRef.current = updatedBundle.slots;
    setTournamentSlots(updatedBundle.slots);
    mgmtHubServerRef.current?.broadcastState(st);
    saveAndBroadcastTournamentState(st, tournamentId);
  };

  const requestGlobalWinRuleChange = (nextTarget: number | null) => {
    if (nextTarget === targetScoreRef.current) return;
    const label = nextTarget === null ? 'Deathmatch (3:00)' : `First to ${nextTarget}`;
    setConfirmDialog({
      eyebrow: 'Confirm Mode Switch',
      title: `Switch Match Mode to ${label}?`,
      message: `All tournament rooms will immediately switch to ${label}. Do you want to proceed or cancel?`,
      confirmLabel: 'Proceed',
      tone: 'amber',
      onConfirm: () => {
        if (nextTarget !== null) {
          setGlobalScoreInput(String(nextTarget));
        }
        applyGlobalWinRule(nextTarget);
      },
    });
  };

  const handleConfirmDeleteRoom = (roomId: number) => {
    clearAllTransferTimers();
    const deletedSeed = seedRooms.find((r) => r.roomId === roomId);
    const deletedMatch = bracketRef.current.find((m) => m.roomId === roomId);
    const deletedRt = roomsRef.current.get(roomId);
    const deletedLabel =
      deleteRoomConfirm?.label || deletedMatch?.label || deletedRt?.label || `Room ${roomId}`;

    const rawTeamNames = [
      deletedSeed?.homeTeam,
      deletedSeed?.awayTeam,
      deletedMatch?.homeTeam,
      deletedMatch?.awayTeam,
      deletedRt?.teamNames.home,
      deletedRt?.teamNames.away,
    ];
    const teamNames = Array.from(
      new Set(
        rawTeamNames
          .map((n) => (n || '').trim())
          .filter((n) => n && !isPlaceholderTeamName(n)),
      ),
    );
    const clientIds = Array.from(
      new Set(
        [
          deletedSeed?.homeClientId,
          deletedSeed?.awayClientId,
          deletedMatch?.homeClientId,
          deletedMatch?.awayClientId,
        ].filter((id): id is string => Boolean(id && id.trim())),
      ),
    );

    // Notify all connected Phone Controllers & Spectators in this room before destroying its host!
    if (deletedRt) {
      if (deletedRt.autoStartTimer !== null) {
        window.clearTimeout(deletedRt.autoStartTimer);
        deletedRt.autoStartTimer = null;
      }
      deletedRt.host.notifyRoomDeleted(
        `${deletedLabel} has been deleted by Management.`,
      );
      roomsRef.current.delete(roomId);
      const hostToDestroy = deletedRt.host;
      window.setTimeout(() => {
        hostToDestroy.destroy();
      }, 150);
    }

    const deleteEpoch = Date.now();
    deletedRoomNoticeRef.current = {
      epoch: deleteEpoch,
      roomId,
      label: deletedLabel,
      teamNames,
      clientIds,
    };
    window.setTimeout(() => {
      if (deletedRoomNoticeRef.current?.epoch === deleteEpoch) {
        deletedRoomNoticeRef.current = undefined;
      }
    }, 10000);

    const nextSeeds = seedRooms.filter((r) => r.roomId !== roomId);
    let placersForRebuild = topPlacersCountRef.current;
    if (placersAutoModeRef.current) {
      placersForRebuild = computeAutoTopPlacers(nextSeeds);
      topPlacersCountRef.current = placersForRebuild;
      setTopPlacersCount(placersForRebuild);
      setTopPlacersInput(String(placersForRebuild));
    }
    const freshBracket = buildDynamicBracket(nextSeeds, placersForRebuild);
    seedRoomsRef.current = nextSeeds;
    bracketRef.current = freshBracket;
    metaVersionRef.current += 1;
    setSeedRooms(nextSeeds);
    setBracket(freshBracket);
    resetAllRetainedRuntimes();
    if (spotlightRoomId === roomId) {
      setSpotlightRoomId(nextSeeds[0]?.roomId ?? 0);
    }
    setDeleteRoomConfirm(null);

    const st = buildCurrentSavedState();
    lastSelfBroadcastAtRef.current = Date.now();
    mgmtHubServerRef.current?.broadcastState(st);
    saveAndBroadcastTournamentState(st, tournamentId);
  };

  const executeResetBracket = () => {
    // Archive current tournament first if a Champion has been crowned so history is never lost!
    const currentSnapshot = buildCurrentSavedState();
    const withArchive = archiveCurrentTournament(currentSnapshot);
    if (
      withArchive.archivedTournaments &&
      withArchive.archivedTournaments.length !== archivedTournamentsRef.current.length
    ) {
      archivedTournamentsRef.current = withArchive.archivedTournaments;
      setArchivedTournaments(withArchive.archivedTournaments);
    }
    clearAllTransferTimers();
    // Notify and disconnect every live phone controller & force-disconnect all connected PC portals!
    const resetMsg = 'Tournament bracket was reset by Management.';
    const hostsToDestroy: ArenaWirelessHost[] = [];
    for (const rt of roomsRef.current.values()) {
      if (rt.autoStartTimer !== null) {
        window.clearTimeout(rt.autoStartTimer);
        rt.autoStartTimer = null;
      }
      rt.host.notifyRoomDeleted(resetMsg);
      hostsToDestroy.push(rt.host);
    }
    roomsRef.current.clear();
    if (hostsToDestroy.length > 0) {
      window.setTimeout(() => {
        for (const h of hostsToDestroy) {
          h.destroy();
        }
      }, 180);
    }
    disconnectAllEpochRef.current = Date.now();
    disconnectAllReasonRef.current =
      'Tournament bracket was reset by Management. All players have been disconnected — rejoin when ready.';
    const freshBracket = buildDynamicBracket([]);
    seedRoomsRef.current = [];
    bracketRef.current = freshBracket;
    metaVersionRef.current += 1;
    setWalkoverRoomId(null);
    setSeedRooms([]);
    setBracket(freshBracket);
    setSpotlightRoomId(0);
    setRoomSummaries([]);
    const st = buildCurrentSavedState();
    lastSelfBroadcastAtRef.current = Date.now();
    mgmtHubServerRef.current?.broadcastState(st);
    saveAndBroadcastTournamentState(st, tournamentId);
  };

  const handleResetBracket = () => {
    setConfirmDialog({
      eyebrow: 'Reset Bracket',
      title: 'Reset tournament bracket?',
      message:
        'Reset the entire tournament bracket and clear all live and finished match scores back to 0 - 0? Any completed champion will be archived first.',
      confirmLabel: 'Reset Bracket',
      tone: 'danger',
      onConfirm: executeResetBracket,
    });
  };

  const handleEditTeamName = (matchId: string, side: 'home' | 'away', val: string) => {
    const targetMatch = bracketRef.current.find((m) => m.id === matchId);
    if (!targetMatch || targetMatch.status === 'FINISHED') return;
    if ((side === 'home' && targetMatch.homeTeam === 'TBD') || (side === 'away' && targetMatch.awayTeam === 'TBD')) {
      return;
    }
    if (
      (side === 'home' && isAiOpponentName(targetMatch.homeTeam)) ||
      (side === 'away' && isAiOpponentName(targetMatch.awayTeam))
    ) {
      return;
    }
    const cleaned = val.slice(0, 14).toUpperCase();
    const nextBracket = bracketRef.current.map((m) =>
      m.id === matchId
        ? side === 'home'
          ? { ...m, homeTeam: cleaned }
          : { ...m, awayTeam: cleaned }
        : m,
    );
    bracketRef.current = nextBracket;
    metaVersionRef.current += 1;
    setBracket(nextBracket);
    if (targetMatch.roundIndex === 0 && targetMatch.roomId !== null) {
      setSeedRooms((prev) =>
        prev.map((s) =>
          s.roomId === targetMatch.roomId
            ? side === 'home'
              ? { ...s, homeTeam: cleaned }
              : { ...s, awayTeam: cleaned }
            : s,
        ),
      );
    }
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

  const spotSummary = roomSummaries.find((r) => r.roomId === spotlightRoomId);
  const spotMatchState = roomsRef.current.get(spotlightRoomId)?.match;
  const spotBracketMatch = bracket.find((m) => m.roomId === spotlightRoomId);
  const spotStakes = spotBracketMatch
    ? describeMatchStakes(spotBracketMatch, bracket)
    : undefined;
  const spotIsGrandFinal = Boolean(spotBracketMatch && isGrandFinalBracketMatch(spotBracketMatch));
  const spotIsFinished = Boolean(
    spotBracketMatch &&
      (spotBracketMatch.status === 'FINISHED' || spotSummary?.phase === 'GAME_OVER'),
  );
  const spotWinnerSide: 'home' | 'away' | null =
    spotIsFinished && spotBracketMatch
      ? (spotBracketMatch.winner ??
        ((spotSummary?.scoreHome ?? spotBracketMatch.scoreHome) >
        (spotSummary?.scoreAway ?? spotBracketMatch.scoreAway)
          ? 'home'
          : (spotSummary?.scoreAway ?? spotBracketMatch.scoreAway) >
              (spotSummary?.scoreHome ?? spotBracketMatch.scoreHome)
            ? 'away'
            : null))
      : null;
  const spotChampionName =
    spotIsGrandFinal && spotIsFinished && spotWinnerSide && spotBracketMatch
      ? spotWinnerSide === 'home'
        ? spotBracketMatch.homeTeam
        : spotBracketMatch.awayTeam
      : null;

  // Live-priority Spectator arrow stepping: prioritize active IN-GAME rooms over standby/waiting/finished rooms
  const roomPriorityRank = (r: RoomRuntimeSummary): number => {
    if ((r.phase === 'PLAYING' || r.phase === 'COUNTDOWN') && !r.waitingForOpponent) return 0;
    if (r.phase === 'PAUSED') return 1;
    if (r.phase === 'READY' && !r.waitingForOpponent) return 2;
    if (r.phase === 'READY' && r.waitingForOpponent) return 3;
    return 4;
  };
  const prioritizedWatchRooms = [...roomSummaries].sort(
    (a, b) => roomPriorityRank(a) - roomPriorityRank(b) || a.roomId - b.roomId,
  );
  const liveInGameRooms = prioritizedWatchRooms.filter(
    (r) => (r.phase === 'PLAYING' || r.phase === 'COUNTDOWN') && !r.waitingForOpponent,
  );
  const nonFinishedWatchRooms = prioritizedWatchRooms.filter((r) => r.phase !== 'GAME_OVER');
  const stepTargetRooms =
    liveInGameRooms.length > 0
      ? liveInGameRooms
      : nonFinishedWatchRooms.length > 0
        ? nonFinishedWatchRooms
        : prioritizedWatchRooms;
  const stepCurrentIdx = stepTargetRooms.findIndex((r) => r.roomId === spotlightRoomId);
  const canStepSpotlight =
    stepTargetRooms.length > 1 ||
    (liveInGameRooms.length >= 1 && !liveInGameRooms.some((r) => r.roomId === spotlightRoomId));

  const handleStepSpotlightRoom = useCallback(
    (delta: -1 | 1) => {
      if (stepTargetRooms.length === 0) return;
      if (
        liveInGameRooms.length >= 1 &&
        !liveInGameRooms.some((r) => r.roomId === spotlightRoomId)
      ) {
        setSpotlightRoomId(
          delta === 1
            ? liveInGameRooms[0].roomId
            : liveInGameRooms[liveInGameRooms.length - 1].roomId,
        );
        return;
      }
      if (stepTargetRooms.length <= 1) return;
      const base = stepCurrentIdx >= 0 ? stepCurrentIdx : 0;
      const nextIdx = (base + delta + stepTargetRooms.length) % stepTargetRooms.length;
      const nextRoom = stepTargetRooms[nextIdx];
      if (nextRoom) setSpotlightRoomId(nextRoom.roomId);
    },
    [liveInGameRooms, spotlightRoomId, stepCurrentIdx, stepTargetRooms],
  );

  useEffect(() => {
    if (!liveCameraOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepSpotlightRoom(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepSpotlightRoom(1);
      } else if (e.key === 'Escape' && !confirmDialog && !slotActionModal) {
        setLiveCameraOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog, handleStepSpotlightRoom, liveCameraOpen, slotActionModal]);

  const screenedBracket =
    bracketCategoryFilter === 'all'
      ? bracket
      : bracket.filter((m) =>
          bracketCategoryFilter === '2p-1v1'
            ? m.mode === '2p-1v1' || m.mode === '1v1-cpu'
            : m.mode === bracketCategoryFilter,
        );

  // Group screened main elimination bracket dynamically by roundIndex (placement matches render in their own lower strip!)
  const mainBracketMatches = screenedBracket.filter(
    (m) => !m.placementTier || m.placementTier === 'grand-final',
  );
  const placementMatches = screenedBracket.filter(
    (m) => Boolean(m.placementTier) && m.placementTier !== 'grand-final',
  );
  const maxRound = mainBracketMatches.reduce((acc, m) => Math.max(acc, m.roundIndex), 0);
  const rounds: BracketMatch[][] = [];
  if (mainBracketMatches.length > 0) {
    for (let r = 0; r <= maxRound; r++) {
      const list = mainBracketMatches.filter((m) => m.roundIndex === r);
      if (list.length > 0) rounds.push(list);
    }
  }

  const finalMatch = bracket.find((m) => isGrandFinalBracketMatch(m));
  const finalMatchLiveRoom =
    finalMatch && finalMatch.roomId !== null
      ? roomSummaries.find((r) => r.roomId === finalMatch.roomId)
      : undefined;
  const finalMatchScoreH = finalMatch
    ? finalMatch.status === 'FINISHED'
      ? finalMatch.scoreHome
      : Math.max(finalMatch.scoreHome, finalMatchLiveRoom?.scoreHome ?? 0)
    : 0;
  const finalMatchScoreA = finalMatch
    ? finalMatch.status === 'FINISHED'
      ? finalMatch.scoreAway
      : Math.max(finalMatch.scoreAway, finalMatchLiveRoom?.scoreAway ?? 0)
    : 0;
  const finalMatchIsFinished = Boolean(
    finalMatch &&
      (finalMatch.status === 'FINISHED' ||
        finalMatchLiveRoom?.phase === 'GAME_OVER' ||
        (finalMatch.targetScore !== null &&
          Math.max(finalMatchScoreH, finalMatchScoreA) >= finalMatch.targetScore &&
          finalMatchScoreH !== finalMatchScoreA)),
  );
  const finalMatchWinnerSide: 'home' | 'away' | null =
    finalMatch && finalMatchIsFinished
      ? (finalMatch.winner ??
        (finalMatchScoreH > finalMatchScoreA
          ? 'home'
          : finalMatchScoreA > finalMatchScoreH
            ? 'away'
            : null))
      : null;
  const championName =
    finalMatch && finalMatchWinnerSide === 'home'
      ? finalMatch.homeTeam
      : finalMatch && finalMatchWinnerSide === 'away'
        ? finalMatch.awayTeam
        : null;

  // Global pointer drag handlers for dragging a team out of the Team vs Team Match Modal onto another bracket box
  useEffect(() => {
    if (!dragTeamState) return;
    const onPointerMove = (e: PointerEvent) => {
      const movedDist = Math.hypot(e.clientX - dragTeamState.startX, e.clientY - dragTeamState.startY);
      let exited = dragTeamState.modalExited;
      if (!exited && movedDist > 12) {
        const modalEl = bracketMatchModalRef.current;
        if (!modalEl) {
          exited = true;
        } else {
          const rect = modalEl.getBoundingClientRect();
          if (
            e.clientX < rect.left + 8 ||
            e.clientX > rect.right - 8 ||
            e.clientY < rect.top + 8 ||
            e.clientY > rect.bottom - 8
          ) {
            exited = true;
            setBracketMatchModalId(null);
          }
        }
      }

      let hoverMatchId: string | null = null;
      if (exited) {
        const els = document.elementsFromPoint(e.clientX, e.clientY);
        for (const el of els) {
          const card = (el as HTMLElement).closest?.('[data-bracket-match-id]') as HTMLElement | null;
          if (card) {
            const mid = card.getAttribute('data-bracket-match-id');
            if (mid && mid !== dragTeamState.fromMatchId) {
              const targetMatch = bracketRef.current.find((bm) => bm.id === mid && !bm.isBye);
              if (targetMatch) {
                hoverMatchId = mid;
                break;
              }
            }
          }
        }
      }

      setDragTeamState((prev) =>
        prev
          ? {
              ...prev,
              x: e.clientX,
              y: e.clientY,
              modalExited: exited,
              hoverMatchId,
            }
          : null,
      );
    };

    const onPointerUp = () => {
      setDragTeamState((cur) => {
        if (cur && cur.modalExited && cur.hoverMatchId) {
          setPickSwitchTarget({
            fromMatchId: cur.fromMatchId,
            fromSide: cur.fromSide,
            teamName: cur.teamName,
            toMatchId: cur.hoverMatchId,
          });
        }
        return null;
      });
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [dragTeamState?.fromMatchId, dragTeamState?.fromSide, dragTeamState?.modalExited, dragTeamState?.startX, dragTeamState?.startY]);

  const executeSwapOrTransferTeam = useCallback(
    (toSide: 'home' | 'away') => {
      if (!pickSwitchTarget) return;
      const curState = buildCurrentSavedState();
      const prevSrcMatch = curState.bracket.find((bm) => bm.id === pickSwitchTarget.fromMatchId);
      const prevDstMatch = curState.bracket.find((bm) => bm.id === pickSwitchTarget.toMatchId);
      const res = swapOrTransferBracketTeams({
        fromMatchId: pickSwitchTarget.fromMatchId,
        fromSide: pickSwitchTarget.fromSide,
        toMatchId: pickSwitchTarget.toMatchId,
        toSide,
        currentState: curState,
      });
      if (!res.changed) {
        if (res.error) {
          setSwapErrorBanner(res.error);
          window.setTimeout(() => setSwapErrorBanner(null), 4500);
        }
        setPickSwitchTarget(null);
        return;
      }

      seedRoomsRef.current = res.state.seedRooms;
      bracketRef.current = res.state.bracket;
      setSeedRooms(res.state.seedRooms);
      setBracket(res.state.bracket);

      const slotsForSide = (mode: GameMode, side: 'home' | 'away'): PlayerSlot[] =>
        mode === '3v3-cpu'
          ? side === 'home'
            ? ['p1', 'p2', 'p3']
            : ['p4', 'p5', 'p6']
          : mode === '2v2-cpu'
            ? side === 'home'
              ? ['p1', 'p2']
              : ['p3', 'p4']
            : side === 'home'
              ? ['p1']
              : ['p2'];

      const redirectMovedSide = (
        oldMatch: BracketMatch | undefined,
        oldSide: 'home' | 'away',
        newMatch: BracketMatch | undefined,
        newSide: 'home' | 'away',
      ) => {
        if (!oldMatch?.roomId || !newMatch?.roomId || oldMatch.roomId === newMatch.roomId) return;
        const oldRt = roomsRef.current.get(oldMatch.roomId);
        const newRt = roomsRef.current.get(newMatch.roomId);
        if (!oldRt || !newRt) return;
        const oldList = slotsForSide(oldRt.match.mode, oldSide);
        const newList = slotsForSide(newRt.match.mode, newSide);
        oldList.forEach((oldSlot, idx) => {
          if (oldRt.status?.connectedSlots[oldSlot]) {
            const targetSlot = newList[Math.min(idx, newList.length - 1)] ?? newList[0];
            oldRt.host.transferSlot(
              oldSlot,
              newRt.host.roomCode,
              targetSlot,
              newRt.match.mode,
              `Moved to ${newRt.label}`,
              { silentDirectSwitch: true },
            );
          }
        });
      };

      if (prevSrcMatch && prevDstMatch) {
        redirectMovedSide(prevSrcMatch, pickSwitchTarget.fromSide, prevDstMatch, toSide);
        redirectMovedSide(prevDstMatch, toSide, prevSrcMatch, pickSwitchTarget.fromSide);
      }

      for (const bm of res.state.bracket) {
        if (bm.roomId === null || !res.affectedRoomIds.includes(bm.roomId)) continue;
        const rt = roomsRef.current.get(bm.roomId);
        if (!rt) continue;
        rt.teamNames = { home: bm.homeTeam, away: bm.awayTeam };
        rt.waitingForOpponent =
          isPlaceholderTeamName(bm.homeTeam) || isPlaceholderTeamName(bm.awayTeam);
        rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
          waitingForOpponent: rt.waitingForOpponent,
          roomLabel: rt.label,
          allowPlayerPause: true,
          tournamentStarted: tournamentStatusRef.current === 'STARTED',
          tournamentCountdown: tournamentCountdownRef.current,
          controlPolicy: controlPolicyRef.current,
        });
      }

      metaVersionRef.current += 1;
      lastSelfBroadcastAtRef.current = Date.now();
      const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, res.state);
      tournamentSlotsRef.current = updatedBundle.slots;
      setTournamentSlots(updatedBundle.slots);
      res.state.availableTournaments = buildPublicTournamentSummaries(
        updatedBundle.slots,
        activeSlotIdRef.current,
      );
      mgmtHubServerRef.current?.broadcastState(res.state);
      saveAndBroadcastTournamentState(res.state, tournamentId);

      setPickSwitchTarget(null);
      setClickMoveSource(null);
      setBracketMatchModalId(null);
    },
    [buildCurrentSavedState, pickSwitchTarget, tournamentId],
  );

  const handleRenameBracketTeam = useCallback(
    (m: BracketMatch, side: 'home' | 'away', nextNameRaw: string) => {
      const nextName = nextNameRaw.trim().toUpperCase().slice(0, 16);
      if (!nextName || isPlaceholderTeamName(nextName)) return;
      const otherName = side === 'home' ? m.awayTeam : m.homeTeam;
      if (!isPlaceholderTeamName(otherName) && otherName.trim().toUpperCase() === nextName) {
        setSwapErrorBanner('Home and Away teams in the same room cannot have the same name.');
        window.setTimeout(() => setSwapErrorBanner(null), 4000);
        return;
      }
      const nextBracket = bracketRef.current.map((bm) =>
        bm.id === m.id
          ? side === 'home'
            ? { ...bm, homeTeam: nextName }
            : { ...bm, awayTeam: nextName }
          : bm,
      );
      const nextSeeds = seedRoomsRef.current.map((sr) =>
        m.roundIndex === 0 && m.roomId === sr.roomId
          ? side === 'home'
            ? { ...sr, homeTeam: nextName }
            : { ...sr, awayTeam: nextName }
          : sr,
      );
      bracketRef.current = nextBracket;
      seedRoomsRef.current = nextSeeds;
      setBracket(nextBracket);
      setSeedRooms(nextSeeds);
      if (m.roomId !== null) {
        const rt = roomsRef.current.get(m.roomId);
        if (rt) {
          rt.teamNames =
            side === 'home'
              ? { ...rt.teamNames, home: nextName }
              : { ...rt.teamNames, away: nextName };
          rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
            roomLabel: rt.label,
            controlPolicy: controlPolicyRef.current,
          });
        }
      }
      const st = buildCurrentSavedState();
      st.bracket = nextBracket;
      st.seedRooms = nextSeeds;
      metaVersionRef.current += 1;
      lastSelfBroadcastAtRef.current = Date.now();
      const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
      tournamentSlotsRef.current = updatedBundle.slots;
      setTournamentSlots(updatedBundle.slots);
      st.availableTournaments = buildPublicTournamentSummaries(
        updatedBundle.slots,
        activeSlotIdRef.current,
      );
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
      setSlotActionModal(null);
    },
    [buildCurrentSavedState, tournamentId],
  );

  const handleSwapRoomSides = useCallback(
    (m: BracketMatch) => {
      if (m.status === 'FINISHED') return;
      const nextBracket = bracketRef.current.map((bm) =>
        bm.id === m.id
          ? {
              ...bm,
              homeTeam: bm.awayTeam,
              awayTeam: bm.homeTeam,
              homeClientId: bm.awayClientId,
              awayClientId: bm.homeClientId,
              homePlayers: bm.awayPlayers,
              awayPlayers: bm.homePlayers,
              homeCpuDifficulty: bm.awayCpuDifficulty,
              awayCpuDifficulty: bm.homeCpuDifficulty,
            }
          : bm,
      );
      const nextSeeds = seedRoomsRef.current.map((sr) =>
        m.roundIndex === 0 && m.roomId === sr.roomId
          ? {
              ...sr,
              homeTeam: sr.awayTeam,
              awayTeam: sr.homeTeam,
              homeClientId: sr.awayClientId,
              awayClientId: sr.homeClientId,
              homePlayers: sr.awayPlayers,
              awayPlayers: sr.homePlayers,
            }
          : sr,
      );
      bracketRef.current = nextBracket;
      seedRoomsRef.current = nextSeeds;
      setBracket(nextBracket);
      setSeedRooms(nextSeeds);
      if (m.roomId !== null) {
        const rt = roomsRef.current.get(m.roomId);
        if (rt) {
          rt.teamNames = { home: rt.teamNames.away, away: rt.teamNames.home };
          const hSlots = teamSlotsForSide(rt.match.mode, 'home');
          const aSlots = teamSlotsForSide(rt.match.mode, 'away');
          const nextCpu: Partial<Record<PlayerSlot, boolean>> = { ...rt.cpuFilledSlots };
          for (let i = 0; i < Math.min(hSlots.length, aSlots.length); i++) {
            const hWasCpu = Boolean(rt.cpuFilledSlots[hSlots[i]]);
            const aWasCpu = Boolean(rt.cpuFilledSlots[aSlots[i]]);
            nextCpu[hSlots[i]] = aWasCpu;
            nextCpu[aSlots[i]] = hWasCpu;
          }
          rt.cpuFilledSlots = nextCpu;
          rt.cpuDifficultyBySide = {
            home: rt.cpuDifficultyBySide.away,
            away: rt.cpuDifficultyBySide.home,
          };
          for (const r of rt.match.robots) {
            if (nextCpu[r.slot]) {
              r.hidden = false;
              r.playerName =
                r.team === 'home' ? rt.teamNames.home || SF_AI_HARD_NAME : rt.teamNames.away || SF_AI_HARD_NAME;
              r.isReady = true;
            }
          }
          rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
            roomLabel: rt.label,
            controlPolicy: controlPolicyRef.current,
          });
        }
      }
      const st = buildCurrentSavedState();
      st.bracket = nextBracket;
      st.seedRooms = nextSeeds;
      metaVersionRef.current += 1;
      lastSelfBroadcastAtRef.current = Date.now();
      const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
      tournamentSlotsRef.current = updatedBundle.slots;
      setTournamentSlots(updatedBundle.slots);
      st.availableTournaments = buildPublicTournamentSummaries(
        updatedBundle.slots,
        activeSlotIdRef.current,
      );
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
      setSlotActionModal(null);
    },
    [buildCurrentSavedState, tournamentId],
  );

  // Randomly shuffle all occupied Round-1 teams (real players + AI) across rooms using Fisher-Yates
  // Strictly disabled once the tournament OR any match/room has started (STANDBY pre-match only).
  const handleRandomizeBracketRooms = useCallback(() => {
    if (tournamentStatusRef.current !== 'STANDBY' || tournamentCountdownRef.current !== null) {
      return;
    }
    if (bracketRef.current.some((bm) => bm.status === 'LIVE' || bm.status === 'FINISHED')) {
      return;
    }
    for (const rt of roomsRef.current.values()) {
      if (rt.match.phase !== 'READY') return;
    }
    const r0Matches = bracketRef.current.filter(
      (bm) => bm.roundIndex === 0 && !bm.isBye && bm.status !== 'FINISHED',
    );
    if (r0Matches.length === 0) return;

    type SlotRef = { matchId: string; roomId: number | null; side: 'home' | 'away' };
    type TeamEntry = {
      teamName: string;
      clientId?: string;
      players?: string[];
      cpuDifficulty?: CpuDifficulty;
      isCpu: boolean;
      sourceRoomId: number | null;
      sourceSide: 'home' | 'away';
    };

    const targets: SlotRef[] = [];
    const entries: TeamEntry[] = [];

    for (const bm of r0Matches) {
      const rt = bm.roomId !== null ? roomsRef.current.get(bm.roomId) : undefined;
      const sides: Array<'home' | 'away'> = ['home', 'away'];
      for (const side of sides) {
        const rawName = (side === 'home' ? bm.homeTeam : bm.awayTeam) || '';
        const norm = rawName.trim().toUpperCase();
        if (!norm || norm === 'TBD' || isPlaceholderTeamName(rawName)) continue;
        const slots = rt ? teamSlotsForSide(rt.match.mode, side) : [];
        const isCpu =
          isAiOpponentName(rawName) ||
          Boolean(rt && slots.length > 0 && slots.every((s) => Boolean(rt.cpuFilledSlots[s])));
        targets.push({ matchId: bm.id, roomId: bm.roomId, side });
        entries.push({
          teamName: rawName,
          clientId: side === 'home' ? bm.homeClientId : bm.awayClientId,
          players: side === 'home' ? bm.homePlayers : bm.awayPlayers,
          cpuDifficulty: side === 'home' ? bm.homeCpuDifficulty : bm.awayCpuDifficulty,
          isCpu,
          sourceRoomId: bm.roomId,
          sourceSide: side,
        });
      }
    }

    if (entries.length < 2) return;

    // Fisher-Yates shuffle (ensure at least one team moves if >= 2 distinct teams)
    const shuffled = [...entries];
    for (let attempt = 0; attempt < 4; attempt++) {
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
      }
      if (shuffled.some((e, idx) => e.teamName !== entries[idx].teamName)) break;
    }

    const assignedByKey = new Map<string, TeamEntry>();
    targets.forEach((t, idx) => {
      assignedByKey.set(`${t.matchId}:${t.side}`, shuffled[idx]);
    });

    // Silently transfer any connected Phone Controllers whose team moved to a different room or side!
    targets.forEach((dest, idx) => {
      const entry = shuffled[idx];
      if (!entry || entry.isCpu || entry.sourceRoomId === null || dest.roomId === null) return;
      if (entry.sourceRoomId === dest.roomId && entry.sourceSide === dest.side) return;
      const oldRt = roomsRef.current.get(entry.sourceRoomId);
      const newRt = roomsRef.current.get(dest.roomId);
      if (!oldRt || !newRt) return;
      const oldSlots = teamSlotsForSide(oldRt.match.mode, entry.sourceSide);
      const newSlots = teamSlotsForSide(newRt.match.mode, dest.side);
      oldSlots.forEach((oldSlot, sIdx) => {
        if (oldRt.status?.connectedSlots[oldSlot]) {
          const targetSlot = newSlots[Math.min(sIdx, newSlots.length - 1)] ?? newSlots[0];
          oldRt.host.transferSlot(
            oldSlot,
            newRt.host.roomCode,
            targetSlot,
            newRt.match.mode,
            `Shuffled to ${newRt.label}`,
            { silentDirectSwitch: true },
          );
        }
      });
    });

    const nextBracket = bracketRef.current.map((bm) => {
      if (bm.roundIndex !== 0) return bm;
      const h = assignedByKey.get(`${bm.id}:home`);
      const a = assignedByKey.get(`${bm.id}:away`);
      if (!h && !a) return bm;
      return {
        ...bm,
        ...(h
          ? {
              homeTeam: h.teamName,
              homeClientId: h.clientId,
              homePlayers: h.players,
              homeCpuDifficulty: h.cpuDifficulty,
            }
          : {}),
        ...(a
          ? {
              awayTeam: a.teamName,
              awayClientId: a.clientId,
              awayPlayers: a.players,
              awayCpuDifficulty: a.cpuDifficulty,
            }
          : {}),
      };
    });

    const r0ByRoomId = new Map<number, BracketMatch>();
    for (const bm of nextBracket) {
      if (bm.roundIndex === 0 && bm.roomId !== null) {
        r0ByRoomId.set(bm.roomId, bm);
      }
    }

    const nextSeeds = seedRoomsRef.current.map((sr) => {
      const bm = r0ByRoomId.get(sr.roomId);
      if (!bm) return sr;
      return {
        ...sr,
        homeTeam: bm.homeTeam,
        awayTeam: bm.awayTeam,
        homeClientId: bm.homeClientId,
        awayClientId: bm.awayClientId,
        homePlayers: bm.homePlayers,
        awayPlayers: bm.awayPlayers,
      };
    });

    bracketRef.current = nextBracket;
    seedRoomsRef.current = nextSeeds;
    setBracket(nextBracket);
    setSeedRooms(nextSeeds);

    // Sync live room runtimes (team names, CPU flags, robot names, and lobby metadata)
    for (const [roomId, bm] of r0ByRoomId.entries()) {
      const rt = roomsRef.current.get(roomId);
      if (!rt) continue;
      rt.teamNames = { home: bm.homeTeam, away: bm.awayTeam };
      const hEntry = assignedByKey.get(`${bm.id}:home`);
      const aEntry = assignedByKey.get(`${bm.id}:away`);
      const nextCpu: Partial<Record<PlayerSlot, boolean>> = { ...rt.cpuFilledSlots };
      if (hEntry) {
        for (const s of teamSlotsForSide(rt.match.mode, 'home')) {
          nextCpu[s] = hEntry.isCpu;
        }
        rt.cpuDifficultyBySide.home = hEntry.cpuDifficulty ?? 'hard';
      }
      if (aEntry) {
        for (const s of teamSlotsForSide(rt.match.mode, 'away')) {
          nextCpu[s] = aEntry.isCpu;
        }
        rt.cpuDifficultyBySide.away = aEntry.cpuDifficulty ?? 'hard';
      }
      rt.cpuFilledSlots = nextCpu;
      for (const r of rt.match.robots) {
        if (nextCpu[r.slot]) {
          r.hidden = false;
          r.playerName =
            r.team === 'home'
              ? rt.teamNames.home || SF_AI_HARD_NAME
              : rt.teamNames.away || SF_AI_HARD_NAME;
          r.isReady = true;
        }
      }
      rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
        roomLabel: rt.label,
        allowPlayerPause: true,
        controlPolicy: controlPolicyRef.current,
      });
    }

    const st = buildCurrentSavedState();
    st.bracket = nextBracket;
    st.seedRooms = nextSeeds;
    metaVersionRef.current += 1;
    lastSelfBroadcastAtRef.current = Date.now();
    const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
    tournamentSlotsRef.current = updatedBundle.slots;
    setTournamentSlots(updatedBundle.slots);
    st.availableTournaments = buildPublicTournamentSummaries(
      updatedBundle.slots,
      activeSlotIdRef.current,
    );
    mgmtHubServerRef.current?.broadcastState(st);
    saveAndBroadcastTournamentState(st, tournamentId);
  }, [buildCurrentSavedState, tournamentId]);

  const handleAddCpuToSlot = useCallback(
    (m: BracketMatch, side: 'home' | 'away', difficulty: CpuDifficulty = 'hard') => {
      const restoringSingleFeederBye = m.isBye && isSingleFeederMatch(m, bracketRef.current);
      if (m.status === 'FINISHED' || (m.isBye && !restoringSingleFeederBye)) return;

      let restoredRoomId = m.roomId;
      let restoredLabel = m.label;
      if (restoringSingleFeederBye && restoredRoomId === null) {
        const maxRoomId = Math.max(
          0,
          ...bracketRef.current.map((bm) => bm.roomId ?? 0),
          ...seedRoomsRef.current.map((sr) => sr.roomId),
        );
        const nextFreeRoomId = maxRoomId + 1;
        restoredRoomId = nextFreeRoomId;
      }
      const isSemifinal =
        m.roundTitle.toLowerCase().includes('semi') ||
        m.roundIndex === Math.max(...bracketRef.current.map((bm) => bm.roundIndex)) - 1;
      const isSfByeChallenge = Boolean(restoringSingleFeederBye && isSemifinal && side === 'away');
      if (isSfByeChallenge && !/VS\s+CPU/i.test(restoredLabel)) {
        restoredLabel = `${restoredLabel.replace(/\s*·\s*BYE\b/i, '')} · VS CPU`;
      }
      const cpuName = isSfByeChallenge
        ? SF_AI_HARD_NAME
        : formatNamedCpuTeam(
            difficulty,
            getNextNamedCpuIndex(bracketRef.current, seedRoomsRef.current),
          );
      const otherSideKey = side === 'home' ? 'awayTeam' : 'homeTeam';
      const restoredBase: BracketMatch = restoringSingleFeederBye
        ? {
            ...m,
            isBye: false,
            isSfAiBye: isSfByeChallenge ? true : undefined,
            hasSingleFeeder: true,
            roomId: restoredRoomId,
            label: restoredLabel,
            [otherSideKey]: m[otherSideKey] === 'BYE' ? 'TBD' : m[otherSideKey],
          }
        : m;
      const updatedMatch: BracketMatch =
        side === 'home'
          ? {
              ...restoredBase,
              homeTeam: cpuName,
              homeCpuDifficulty: difficulty,
              homeClientId: undefined,
              homePlayers: undefined,
            }
          : {
              ...restoredBase,
              awayTeam: cpuName,
              awayCpuDifficulty: difficulty,
              awayClientId: undefined,
              awayPlayers: undefined,
            };

      const nextBracket = bracketRef.current.map((bm) => (bm.id === m.id ? updatedMatch : bm));
      const nextSeeds = seedRoomsRef.current.map((sr) =>
        m.roundIndex === 0 && m.roomId === sr.roomId
          ? side === 'home'
            ? { ...sr, homeTeam: cpuName, homeClientId: undefined, homePlayers: undefined }
            : { ...sr, awayTeam: cpuName, awayClientId: undefined, awayPlayers: undefined }
          : sr,
      );
      bracketRef.current = nextBracket;
      seedRoomsRef.current = nextSeeds;
      setBracket(nextBracket);
      setSeedRooms(nextSeeds);

      const rt = restoringSingleFeederBye
        ? ensureRoomRuntime(updatedMatch)
        : ((m.roomId !== null ? roomsRef.current.get(m.roomId) : undefined) ??
          ensureRoomRuntime(updatedMatch));
      if (rt) {
        const sideSlots = teamSlotsForSide(rt.match.mode, side);
        for (const s of sideSlots) {
          rt.cpuFilledSlots[s] = true;
        }
        rt.cpuDifficultyBySide[side] = difficulty;
        setCpuDifficulty(rt.match, difficulty);
        for (const r of rt.match.robots) {
          if (r.team === side) {
            r.hidden = false;
            r.playerName = cpuName;
            r.isReady = true;
          }
        }
        rt.teamNames = { home: updatedMatch.homeTeam, away: updatedMatch.awayTeam };
        const homeOcc = isAiOpponentName(updatedMatch.homeTeam) || !isPlaceholderTeamName(updatedMatch.homeTeam);
        const awayOcc = isAiOpponentName(updatedMatch.awayTeam) || !isPlaceholderTeamName(updatedMatch.awayTeam);
        rt.waitingForOpponent = !homeOcc || !awayOcc;
        rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
          waitingForOpponent: rt.waitingForOpponent,
          roomLabel: rt.label,
          allowPlayerPause: true,
          tournamentStarted: tournamentStatusRef.current === 'STARTED',
          tournamentCountdown: tournamentCountdownRef.current,
          controlPolicy: controlPolicyRef.current,
        });
        rt.host.broadcastSpectatorFrame(buildSnapshot(rt, updatedMatch, nextBracket));
        scheduleAutoStartIfReady(rt);
      }

      const st = buildCurrentSavedState();
      st.bracket = nextBracket;
      st.seedRooms = nextSeeds;
      metaVersionRef.current += 1;
      lastSelfBroadcastAtRef.current = Date.now();
      const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
      tournamentSlotsRef.current = updatedBundle.slots;
      setTournamentSlots(updatedBundle.slots);
      st.availableTournaments = buildPublicTournamentSummaries(
        updatedBundle.slots,
        activeSlotIdRef.current,
      );
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
      setSlotActionModal(null);
    },
    [buildCurrentSavedState, ensureRoomRuntime, scheduleAutoStartIfReady, tournamentId],
  );

  const handleSetCpuDifficulty = useCallback(
    (m: BracketMatch, side: 'home' | 'away', difficulty: CpuDifficulty) => {
      const curName = side === 'home' ? m.homeTeam : m.awayTeam;
      const parsed = parseNamedCpuTeam(curName);
      const nextName = parsed ? formatNamedCpuTeam(difficulty, parsed.index) : curName;
      const updatedMatch: BracketMatch =
        side === 'home'
          ? { ...m, homeTeam: nextName, homeCpuDifficulty: difficulty }
          : { ...m, awayTeam: nextName, awayCpuDifficulty: difficulty };

      const nextBracket = bracketRef.current.map((bm) => (bm.id === m.id ? updatedMatch : bm));
      const nextSeeds = seedRoomsRef.current.map((sr) =>
        m.roundIndex === 0 && m.roomId === sr.roomId
          ? side === 'home'
            ? { ...sr, homeTeam: nextName }
            : { ...sr, awayTeam: nextName }
          : sr,
      );
      bracketRef.current = nextBracket;
      seedRoomsRef.current = nextSeeds;
      setBracket(nextBracket);
      setSeedRooms(nextSeeds);

      if (m.roomId !== null) {
        const rt = roomsRef.current.get(m.roomId);
        if (rt) {
          rt.cpuDifficultyBySide[side] = difficulty;
          if (!parsed) {
            setCpuDifficulty(rt.match, difficulty);
          }
          rt.teamNames = { home: updatedMatch.homeTeam, away: updatedMatch.awayTeam };
          for (const r of rt.match.robots) {
            if (r.team === side) {
              r.playerName = nextName;
            }
          }
          rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
            waitingForOpponent: rt.waitingForOpponent,
            roomLabel: rt.label,
            allowPlayerPause: true,
            tournamentStarted: tournamentStatusRef.current === 'STARTED',
            tournamentCountdown: tournamentCountdownRef.current,
            controlPolicy: controlPolicyRef.current,
          });
          rt.host.broadcastSpectatorFrame(buildSnapshot(rt, updatedMatch, nextBracket));
        }
      }

      const st = buildCurrentSavedState();
      st.bracket = nextBracket;
      st.seedRooms = nextSeeds;
      metaVersionRef.current += 1;
      lastSelfBroadcastAtRef.current = Date.now();
      const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
      tournamentSlotsRef.current = updatedBundle.slots;
      setTournamentSlots(updatedBundle.slots);
      st.availableTournaments = buildPublicTournamentSummaries(
        updatedBundle.slots,
        activeSlotIdRef.current,
      );
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
    },
    [buildCurrentSavedState, tournamentId],
  );

  const handleCancelCpuFromSlot = useCallback(
    (m: BracketMatch, side: 'home' | 'away') => {
      const cleanedLabel = m.label
        .replace(/\s*·\s*VS\s+CPU\b/gi, '')
        .replace(/\s*·\s*VS\s+AI\s+HARD\b/gi, '');
      const isSingleFeeder = isSingleFeederMatch(m, bracketRef.current);
      const emptyName = isSingleFeeder ? 'BYE' : 'TBD';
      const updatedMatch: BracketMatch =
        side === 'home'
          ? {
              ...m,
              homeTeam: emptyName,
              homeClientId: undefined,
              homePlayers: undefined,
              isSfAiBye: undefined,
              ...(isSingleFeeder ? { isBye: true, hasSingleFeeder: true } : {}),
              label: cleanedLabel,
            }
          : {
              ...m,
              awayTeam: emptyName,
              awayClientId: undefined,
              awayPlayers: undefined,
              isSfAiBye: undefined,
              ...(isSingleFeeder ? { isBye: true, hasSingleFeeder: true } : {}),
              label: cleanedLabel,
            };

      const nextBracket = bracketRef.current.map((bm) => (bm.id === m.id ? updatedMatch : bm));
      const nextSeeds = seedRoomsRef.current.map((sr) =>
        m.roundIndex === 0 && m.roomId === sr.roomId
          ? side === 'home'
            ? { ...sr, homeTeam: 'TBD', homeClientId: undefined, homePlayers: undefined }
            : { ...sr, awayTeam: 'TBD', awayClientId: undefined, awayPlayers: undefined }
          : sr,
      );
      bracketRef.current = nextBracket;
      seedRoomsRef.current = nextSeeds;
      setBracket(nextBracket);
      setSeedRooms(nextSeeds);

      if (m.roomId !== null) {
        const rt = roomsRef.current.get(m.roomId);
        if (rt) {
          const sideSlots = teamSlotsForSide(rt.match.mode, side);
          for (const s of sideSlots) {
            rt.cpuFilledSlots[s] = false;
          }
          for (const r of rt.match.robots) {
            if (r.team === side) {
              r.hidden = true;
              r.playerName = '';
            }
          }
          rt.label = cleanedLabel;
          rt.teamNames = { home: updatedMatch.homeTeam, away: updatedMatch.awayTeam };
          const homeOcc = isAiOpponentName(updatedMatch.homeTeam) || !isPlaceholderTeamName(updatedMatch.homeTeam);
          const awayOcc = isAiOpponentName(updatedMatch.awayTeam) || !isPlaceholderTeamName(updatedMatch.awayTeam);
          rt.waitingForOpponent = isSingleFeeder
            ? side === 'away'
              ? !homeOcc
              : !awayOcc
            : !homeOcc || !awayOcc;
          rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
            waitingForOpponent: rt.waitingForOpponent,
            roomLabel: rt.label,
            allowPlayerPause: true,
            tournamentStarted: tournamentStatusRef.current === 'STARTED',
            tournamentCountdown: tournamentCountdownRef.current,
            controlPolicy: controlPolicyRef.current,
          });
          rt.host.broadcastSpectatorFrame(buildSnapshot(rt, updatedMatch, nextBracket));
        }
      }

      const otherSide: 'home' | 'away' = side === 'home' ? 'away' : 'home';
      const otherTeam = otherSide === 'home' ? m.homeTeam : m.awayTeam;
      const hasRealOpponent =
        !isPlaceholderTeamName(otherTeam) && !isAiOpponentName(otherTeam);
      const isLiveOrStarted =
        tournamentStatusRef.current === 'STARTED' ||
        tournamentStatusRef.current === 'PAUSED' ||
        m.status === 'LIVE';

      if (hasRealOpponent && isLiveOrStarted && m.roomId !== null) {
        const rt = roomsRef.current.get(m.roomId) ?? ensureRoomRuntime(updatedMatch);
        const curH = rt?.match.scoreHome ?? updatedMatch.scoreHome;
        const curA = rt?.match.scoreAway ?? updatedMatch.scoreAway;
        const finalH = otherSide === 'home' ? Math.max(curH, curA + 1) : curH;
        const finalA = otherSide === 'away' ? Math.max(curA, curH + 1) : curA;
        setSlotActionModal(null);
        setBracketMatchModalId(null);
        handleMatchComplete(m.roomId, finalH, finalA, otherSide, {
          skipLoserPlacement: true,
        });
        return;
      }

      const st = buildCurrentSavedState();
      st.bracket = nextBracket;
      st.seedRooms = nextSeeds;
      metaVersionRef.current += 1;
      lastSelfBroadcastAtRef.current = Date.now();
      const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
      tournamentSlotsRef.current = updatedBundle.slots;
      setTournamentSlots(updatedBundle.slots);
      st.availableTournaments = buildPublicTournamentSummaries(
        updatedBundle.slots,
        activeSlotIdRef.current,
      );
      mgmtHubServerRef.current?.broadcastState(st);
      saveAndBroadcastTournamentState(st, tournamentId);
      setSlotActionModal(null);
    },
    [buildCurrentSavedState, tournamentId],
  );

  // Official Management 3-dots actions inside the Team vs Team Modal (Win / Lose / Disqualify / Remove)
  const handleModalTeamAction = useCallback(
    (m: BracketMatch, side: 'home' | 'away', action: 'win' | 'lose' | 'disqualify' | 'remove') => {
      const teamName = side === 'home' ? m.homeTeam : m.awayTeam;
      const otherSide: 'home' | 'away' = side === 'home' ? 'away' : 'home';
      const oppName = otherSide === 'home' ? m.homeTeam : m.awayTeam;
      const hasRealOpp = !isPlaceholderTeamName(oppName) && oppName !== 'BYE';
      const isStarted =
        tournamentStatusRef.current === 'STARTED' ||
        tournamentStatusRef.current === 'PAUSED' ||
        m.status === 'LIVE';

      const clearTeamSlotToTbd = (disconnectMsg: string) => {
        const removedClientId = side === 'home' ? m.homeClientId : m.awayClientId;
        const removeEpoch = Date.now();
        deletedRoomNoticeRef.current = {
          epoch: removeEpoch,
          roomId: m.roomId ?? 0,
          label: m.label,
          teamNames: [teamName],
          clientIds: removedClientId ? [removedClientId] : [],
          reason: disconnectMsg,
        };
        window.setTimeout(() => {
          if (deletedRoomNoticeRef.current?.epoch === removeEpoch) {
            deletedRoomNoticeRef.current = undefined;
          }
        }, 10000);

        const nextBracket = bracketRef.current.map((bm) =>
          bm.id === m.id
            ? side === 'home'
              ? { ...bm, homeTeam: 'TBD', homeClientId: undefined, homePlayers: undefined }
              : { ...bm, awayTeam: 'TBD', awayClientId: undefined, awayPlayers: undefined }
            : bm,
        );
        const nextSeeds = seedRoomsRef.current.map((sr) =>
          m.roundIndex === 0 && m.roomId === sr.roomId
            ? side === 'home'
              ? { ...sr, homeTeam: 'TBD', homeClientId: undefined, homePlayers: undefined }
              : { ...sr, awayTeam: 'TBD', awayClientId: undefined, awayPlayers: undefined }
            : sr,
        );
        const finalBracket = placersAutoModeRef.current
          ? (() => {
              const nextAuto = computeAutoTopPlacers(nextSeeds, nextBracket);
              if (nextAuto !== topPlacersCountRef.current) {
                topPlacersCountRef.current = nextAuto;
                setTopPlacersCount(nextAuto);
                setTopPlacersInput(String(nextAuto));
                return syncPlacementMatchesLive(nextBracket, nextSeeds, nextAuto);
              }
              return nextBracket;
            })()
          : nextBracket;
        bracketRef.current = finalBracket;
        seedRoomsRef.current = nextSeeds;
        setBracket(finalBracket);
        setSeedRooms(nextSeeds);

        if (m.roomId !== null) {
          const rt = roomsRef.current.get(m.roomId);
          if (rt) {
            const slots = teamSlotsForSide(rt.match.mode, side);
            for (const s of slots) {
              rt.host.disconnectSlot(s, disconnectMsg);
              rt.relayedConnectedSlots[s] = false;
              rt.relayedReadySlots[s] = false;
            }
            const updatedNode = nextBracket.find((bm) => bm.id === m.id);
            if (updatedNode) {
              rt.teamNames = { home: updatedNode.homeTeam, away: updatedNode.awayTeam };
              rt.waitingForOpponent =
                isPlaceholderTeamName(updatedNode.homeTeam) ||
                isPlaceholderTeamName(updatedNode.awayTeam);
              rt.host.updateLobbyMeta(rt.match.mode, rt.teamNames, rt.match.phase, {
                waitingForOpponent: rt.waitingForOpponent,
                roomLabel: rt.label,
                allowPlayerPause: true,
                tournamentStarted: tournamentStatusRef.current === 'STARTED',
                tournamentCountdown: tournamentCountdownRef.current,
              });
            }
          }
        }

        metaVersionRef.current += 1;
        const st = buildCurrentSavedState();
        st.seedRooms = nextSeeds;
        st.bracket = finalBracket;
        st.topPlacersCount = topPlacersCountRef.current;
        st.placersAutoMode = placersAutoModeRef.current;
        lastSelfBroadcastAtRef.current = Date.now();
        const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, st);
        tournamentSlotsRef.current = updatedBundle.slots;
        setTournamentSlots(updatedBundle.slots);
        st.availableTournaments = buildPublicTournamentSummaries(
          updatedBundle.slots,
          activeSlotIdRef.current,
        );
        mgmtHubServerRef.current?.broadcastState(st);
        saveAndBroadcastTournamentState(st, tournamentId);
      };

      const finishForWinner = (
        winnerSide: 'home' | 'away',
        opts?: { skipLoserPlacement?: boolean; disqualifiedReason?: string },
      ) => {
        if (m.roomId === null) return;
        const rt = roomsRef.current.get(m.roomId) ?? ensureRoomRuntime(m);
        const curH = rt?.match.scoreHome ?? m.scoreHome;
        const curA = rt?.match.scoreAway ?? m.scoreAway;
        const finalH = winnerSide === 'home' ? Math.max(curH, curA + 1) : curH;
        const finalA = winnerSide === 'away' ? Math.max(curA, curH + 1) : curA;
        handleMatchComplete(m.roomId, finalH, finalA, winnerSide, opts);
      };

      setSlotActionModal(null);

      if (action === 'win') {
        setConfirmDialog({
          eyebrow: 'Official Decision · Win',
          title: `Award Win to ${teamName}?`,
          message: `Mark ${teamName} as the winner of ${m.label} and advance them to the next stage?`,
          confirmLabel: 'Award Win',
          tone: 'emerald',
          onConfirm: () => {
            setBracketMatchModalId(null);
            finishForWinner(side);
          },
        });
      } else if (action === 'lose') {
        setConfirmDialog({
          eyebrow: 'Official Decision · Lose',
          title: `Mark ${teamName} as Lose?`,
          message: hasRealOpp
            ? `Mark ${teamName} as the loser of ${m.label}? ${oppName} will advance, and ${teamName} will move to their placement match (if applicable) or be eliminated.`
            : `No opponent is seated yet. Marking ${teamName} as Lose will eliminate them from ${m.label}.`,
          confirmLabel: 'Mark as Lose',
          tone: 'amber',
          onConfirm: () => {
            setBracketMatchModalId(null);
            if (hasRealOpp) {
              finishForWinner(otherSide);
            } else {
              clearTeamSlotToTbd(`${teamName} was marked as Lose by Management.`);
            }
          },
        });
      } else if (action === 'disqualify') {
        setConfirmDialog({
          eyebrow: 'Official Decision · Disqualify',
          title: `Disqualify ${teamName}?`,
          message: hasRealOpp
            ? `${teamName} will be permanently DISQUALIFIED from the tournament (no placement matches) and ${oppName} will automatically advance.`
            : `${teamName} will be permanently DISQUALIFIED and removed from ${m.label}.`,
          confirmLabel: 'Disqualify Team',
          tone: 'danger',
          onConfirm: () => {
            setBracketMatchModalId(null);
            if (hasRealOpp) {
              finishForWinner(otherSide, {
                skipLoserPlacement: true,
                disqualifiedReason: `${teamName} has been Disqualified by Management.`,
              });
            } else {
              clearTeamSlotToTbd(`${teamName} has been Disqualified by Management.`);
            }
          },
        });
      } else {
        setConfirmDialog({
          eyebrow: isStarted ? 'Remove Team (Live Match)' : 'Remove Team (Open Slot)',
          title: `Remove ${teamName} from ${m.label}?`,
          message: isStarted
            ? hasRealOpp
              ? `The tournament has already started. Removing ${teamName} will forfeit this match and advance ${oppName}.`
              : `Remove ${teamName} and clear their seat in ${m.label}?`
            : `${teamName} will be removed and this slot will become empty (TBD). The next newly joined team will automatically fill this open slot.`,
          confirmLabel: 'Remove Team',
          tone: 'danger',
          onConfirm: () => {
            setBracketMatchModalId(null);
            if (isStarted && hasRealOpp) {
              finishForWinner(otherSide, {
                skipLoserPlacement: true,
                disqualifiedReason: `${teamName} was removed from ${m.label} by Management.`,
              });
            } else {
              clearTeamSlotToTbd(`${teamName} was removed from ${m.label} by Management.`);
            }
          },
        });
      }
    },
    [buildCurrentSavedState, ensureRoomRuntime, handleMatchComplete, tournamentId],
  );

  // Show Round-1 rooms + any Waiting Stage rooms that already have at least 1 advancing team
  const visibleRooms = roomSummaries.filter(
    (r) =>
      !r.isWaitingStage ||
      (r.teamHome !== 'TBD' && r.teamHome !== 'BYE') ||
      (r.teamAway !== 'TBD' && r.teamAway !== 'BYE'),
  );
  const bracketStatusById = new Map(bracket.map((bm) => [bm.id, bm.status]));
  const isRoomFinished = (r: RoomRuntimeSummary): boolean =>
    bracketStatusById.get(r.matchId) === 'FINISHED' || r.phase === 'GAME_OVER';
  const activeTabRank = (r: RoomRuntimeSummary): number => {
    if ((r.phase === 'PLAYING' || r.phase === 'COUNTDOWN') && !r.waitingForOpponent) return 0;
    if (r.phase === 'PAUSED') return 1;
    if (r.phase === 'READY' && !r.waitingForOpponent) return 2;
    return 3;
  };
  const activeVisibleRooms = visibleRooms
    .filter((r) => !isRoomFinished(r))
    .sort((a, b) => activeTabRank(a) - activeTabRank(b) || a.roomId - b.roomId);
  const finishedVisibleRooms = visibleRooms
    .filter((r) => isRoomFinished(r))
    .sort((a, b) => a.roomId - b.roomId);
  const hasLivePlayingRoom = activeVisibleRooms.some(
    (r) => (r.phase === 'PLAYING' || r.phase === 'COUNTDOWN') && !r.waitingForOpponent,
  );
  const displayedRooms = roomsPanelTab === 'active' ? activeVisibleRooms : finishedVisibleRooms;
  const lockedTournamentFormat: GameMode =
    eventMeta.format ?? seedRooms[0]?.mode ?? '2v2-cpu';

  const renderBracketCard = (m: BracketMatch) => {
    const liveRoom = m.roomId !== null ? roomSummaries.find((r) => r.roomId === m.roomId) : undefined;
    const isSpot = m.roomId !== null && spotlightRoomId === m.roomId;
    const scoreH =
      m.status === 'FINISHED'
        ? m.scoreHome
        : liveRoom?.phase === 'GAME_OVER'
          ? Math.max(m.scoreHome, liveRoom.scoreHome)
          : (liveRoom?.scoreHome ?? m.scoreHome);
    const scoreA =
      m.status === 'FINISHED'
        ? m.scoreAway
        : liveRoom?.phase === 'GAME_OVER'
          ? Math.max(m.scoreAway, liveRoom.scoreAway)
          : (liveRoom?.scoreAway ?? m.scoreAway);
    const isDragTargetEligible =
      !m.isBye &&
      ((dragTeamState?.modalExited && dragTeamState.fromMatchId !== m.id) ||
        (clickMoveSource !== null && clickMoveSource.fromMatchId !== m.id));
    const isDragHover = Boolean(dragTeamState?.modalExited && dragTeamState.hoverMatchId === m.id);
    const hasHome = !isPlaceholderTeamName(m.homeTeam);
    const hasAway = !isPlaceholderTeamName(m.awayTeam);
    const homeIsAi = isAiOpponentName(m.homeTeam);
    const awayIsAi = isAiOpponentName(m.awayTeam);
    const reachedTargetFinish =
      !m.isBye &&
      m.targetScore !== null &&
      hasHome &&
      hasAway &&
      Math.max(scoreH, scoreA) >= m.targetScore &&
      scoreH !== scoreA;
    const isFinishedCard =
      m.status === 'FINISHED' || liveRoom?.phase === 'GAME_OVER' || reachedTargetFinish;
    const cardWinner: 'home' | 'away' | null = isFinishedCard
      ? (m.winner ?? (scoreH > scoreA ? 'home' : scoreA > scoreH ? 'away' : null))
      : null;
    const isGrandFinalNodeCard = isGrandFinalBracketMatch(m);
    const isGrandFinalFinishedCard = Boolean(isGrandFinalNodeCard && isFinishedCard && cardWinner);
    const hasOneTeamOnly =
      !m.isBye && !isFinishedCard && ((hasHome && !hasAway) || (!hasHome && hasAway));
    const tournamentHasStarted =
      tournamentStatus !== 'STANDBY' || m.status === 'LIVE' || isFinishedCard;
    const emptySide: 'home' | 'away' = hasHome ? 'away' : 'home';
    const emptySideHasFeeder =
      m.roundIndex > 0 &&
      bracket.some(
        (bm) =>
          (bm.nextMatchId === m.id && bm.nextSide === emptySide) ||
          (bm.loserNextMatchId === m.id && bm.loserNextSide === emptySide),
      );
    const showSingleTeamBye = tournamentHasStarted && hasOneTeamOnly && !emptySideHasFeeder;
    const showStructuralBye = tournamentHasStarted && m.isBye;
    const showAnyBye = showStructuralBye || showSingleTeamBye;
    const isSingleTeamBye = showSingleTeamBye;
    const homeDisplay =
      isSingleTeamBye && !hasHome ? 'BYE' : !tournamentHasStarted && m.homeTeam === 'BYE' ? 'TBD' : m.homeTeam;
    const awayDisplay =
      isSingleTeamBye && !hasAway ? 'BYE' : !tournamentHasStarted && m.awayTeam === 'BYE' ? 'TBD' : m.awayTeam;
    const isPreMatchStandby =
      tournamentStatus === 'STANDBY' &&
      !isFinishedCard &&
      m.status !== 'LIVE' &&
      liveRoom?.phase !== 'PLAYING' &&
      liveRoom?.phase !== 'COUNTDOWN';
    const homeReqCount = liveRoom?.homeRequiredCount ?? teamSlotsForSide(m.mode, 'home').length;
    const awayReqCount = liveRoom?.awayRequiredCount ?? teamSlotsForSide(m.mode, 'away').length;
    const homeConnCount = homeIsAi ? homeReqCount : (liveRoom?.homeConnectedCount ?? 0);
    const awayConnCount = awayIsAi ? awayReqCount : (liveRoom?.awayConnectedCount ?? 0);
    const homeReadyForBorder =
      homeIsAi || (liveRoom?.homeAllConnected ?? false);
    const awayReadyForBorder =
      awayIsAi || (liveRoom?.awayAllConnected ?? false);
    const homeStatusDot: 'ready' | 'registered' | 'not-ready' | null =
      isFinishedCard || !hasHome || m.homeTeam === 'BYE'
        ? null
        : homeReadyForBorder
          ? 'ready'
          : !isCurrentPlayerActive && homeConnCount === 0
            ? 'registered'
            : 'not-ready';
    const awayStatusDot: 'ready' | 'registered' | 'not-ready' | null =
      isFinishedCard || !hasAway || m.awayTeam === 'BYE'
        ? null
        : awayReadyForBorder
          ? 'ready'
          : !isCurrentPlayerActive && awayConnCount === 0
            ? 'registered'
            : 'not-ready';

    return (
      <div
        key={m.id}
        data-bracket-match-id={m.id}
        onClick={(e) => {
          e.stopPropagation();
          if (m.isBye && tournamentHasStarted) return;
          if (clickMoveSource && clickMoveSource.fromMatchId !== m.id) {
            setPickSwitchTarget({
              fromMatchId: clickMoveSource.fromMatchId,
              fromSide: clickMoveSource.fromSide,
              teamName: clickMoveSource.teamName,
              toMatchId: m.id,
            });
            setClickMoveSource(null);
            return;
          }
          if (m.roomId !== null) setSpotlightRoomId(m.roomId);
          setBracketMatchModalId(m.id);
        }}
        title={
          showStructuralBye
            ? 'BYE auto-advance slot'
            : isDragTargetEligible
              ? `Drop or click to switch team into ${m.label}`
              : `Click to view ${m.label} Team vs Team & switch bracket teams`
        }
        className={`flex flex-col gap-1.5 rounded-xl border p-2.5 transition-all ${
          showStructuralBye
            ? 'border-amber-500/40 bg-amber-500/5'
            : isDragHover
              ? 'scale-[1.03] cursor-pointer border-2 border-amber-400 bg-amber-500/20 shadow-[0_0_24px_rgba(245,158,11,0.45)]'
              : isDragTargetEligible
                ? 'cursor-pointer border-2 border-dashed border-emerald-400 bg-emerald-500/12 shadow-[0_0_16px_rgba(16,185,129,0.28)] hover:border-amber-400'
                : isGrandFinalFinishedCard
                  ? `cursor-pointer border-amber-400/90 bg-[#0b1322] shadow-[0_0_24px_rgba(251,191,36,0.22)] ${isSpot ? 'ring-1 ring-amber-300/60' : ''}`
                  : hasOneTeamOnly
                    ? `cursor-pointer border-amber-400 bg-amber-500/[0.06] ${isSpot ? 'ring-1 ring-sky-400/70 shadow-lg shadow-sky-500/10' : ''}`
                    : isSpot
                      ? 'cursor-pointer border-sky-400 bg-sky-500/10 shadow-lg shadow-sky-500/10'
                      : isFinishedCard
                        ? 'cursor-pointer border-emerald-500/40 bg-slate-900/70'
                        : 'cursor-pointer border-slate-700/80 bg-slate-900/90 hover:border-slate-500'
        }`}
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={`truncate whitespace-nowrap font-mono text-[10px] font-extrabold uppercase tracking-wider ${
                isGrandFinalFinishedCard ? 'text-amber-300' : 'text-sky-300'
              }`}
            >
              {m.label}
            </span>
            <span
              className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                showAnyBye
                  ? 'bg-amber-500/20 text-amber-300'
                  : isGrandFinalFinishedCard
                    ? 'bg-amber-400/20 text-amber-300'
                    : isFinishedCard
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : liveRoom?.phase === 'PLAYING'
                        ? 'bg-[#F05A1A]/25 text-[#F05A1A]'
                        : liveRoom?.waitingForOpponent
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-slate-800 text-slate-300'
              }`}
            >
              {showAnyBye
                ? 'BYE'
                : !tournamentHasStarted && m.isBye
                  ? 'WAITING'
                  : isFinishedCard
                    ? 'DONE'
                    : liveRoom?.phase === 'PLAYING'
                      ? 'LIVE'
                      : liveRoom?.waitingForOpponent
                        ? 'WAITING'
                        : liveRoom
                          ? `${liveRoom.readyCount}/${liveRoom.connectedCount} RDY`
                          : 'WAIT'}
            </span>
          </div>

          {!showStructuralBye && (
            <div className="flex items-center gap-1">
              <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F05A1A]">
                {modeShortLabel(m.mode)}
              </span>
              <span className="whitespace-nowrap rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                {m.targetScore === null ? 'DM 3:00' : `FT ${m.targetScore}`}
              </span>
            </div>
          )}
        </div>

        {/* Home Team Row (Gold Champion / Red 2nd on finished Grand Final; Emerald Win / Red Lose on other matches) */}
        <div
          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 ${
            (isSingleTeamBye && !hasHome) || (showStructuralBye && m.homeTeam === 'BYE')
              ? 'border-dashed border-amber-500/40 bg-amber-500/10'
              : isGrandFinalFinishedCard && cardWinner === 'home'
                ? 'border-amber-400 bg-amber-500/25'
                : isGrandFinalFinishedCard && cardWinner === 'away'
                  ? 'border-rose-500/85 bg-rose-500/20'
                  : isFinishedCard && cardWinner === 'home'
                    ? 'border-emerald-400 bg-emerald-500/25'
                    : isFinishedCard && cardWinner === 'away'
                      ? 'border-red-500/80 bg-red-500/20'
                      : isPreMatchStandby && homeStatusDot === 'ready'
                        ? 'border-emerald-400/90 bg-emerald-500/[0.12]'
                        : isPreMatchStandby && homeStatusDot === 'registered'
                          ? 'border-amber-400/85 bg-amber-500/[0.10]'
                          : isPreMatchStandby && homeStatusDot === 'not-ready'
                            ? 'border-rose-500/90 bg-rose-500/[0.12]'
                            : 'border-slate-800 bg-slate-950/80'
          }`}
        >
          {homeStatusDot && (
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                homeStatusDot === 'ready'
                  ? 'bg-emerald-400'
                  : homeStatusDot === 'registered'
                    ? 'bg-amber-400'
                    : 'bg-rose-500'
              }`}
              title={
                homeStatusDot === 'ready'
                  ? `Ready (${homeConnCount}/${homeReqCount} controllers connected)`
                  : homeStatusDot === 'registered'
                    ? `Registered (${homeConnCount}/${homeReqCount} controllers connected)`
                    : `Not Ready (${homeConnCount}/${homeReqCount} controllers connected)`
              }
              aria-hidden="true"
            />
          )}
          <input
            type="text"
            value={homeDisplay}
            disabled={isFinishedCard || m.homeTeam === 'TBD' || m.homeTeam === 'BYE' || homeIsAi}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => handleEditTeamName(m.id, 'home', e.target.value)}
            maxLength={28}
            className={`min-w-0 flex-1 bg-transparent font-mono text-[11px] font-bold uppercase outline-none disabled:cursor-default ${
              homeDisplay === 'BYE'
                ? 'text-amber-300'
                : isGrandFinalFinishedCard && cardWinner === 'home'
                  ? 'text-amber-100'
                  : isGrandFinalFinishedCard && cardWinner === 'away'
                    ? 'text-rose-200 line-through decoration-rose-400/75'
                    : isFinishedCard && cardWinner === 'home'
                      ? 'text-emerald-200'
                      : isFinishedCard && cardWinner === 'away'
                        ? 'text-red-200 line-through decoration-red-400/70'
                        : homeDisplay === 'TBD'
                          ? 'text-slate-500'
                          : 'text-white'
            }`}
          />
          <div className="flex shrink-0 items-center gap-1">
            {isGrandFinalFinishedCard && cardWinner === 'home' ? (
              <span className="inline-flex items-center gap-0.5 rounded bg-amber-400 px-1 py-0.5 font-mono text-[8px] font-extrabold text-slate-950">
                <Crown className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                1ST · WIN
              </span>
            ) : isGrandFinalFinishedCard && cardWinner === 'away' ? (
              <span className="rounded bg-rose-500 px-1 py-0.5 font-mono text-[8px] font-extrabold text-white">
                2ND · LOSE
              </span>
            ) : (
              <>
                {isFinishedCard && cardWinner === 'home' && (
                  <span className="rounded bg-emerald-500 px-1 py-0.5 font-mono text-[8px] font-extrabold text-slate-950">
                    WIN
                  </span>
                )}
                {isFinishedCard && cardWinner === 'away' && (
                  <span className="rounded bg-red-500/85 px-1 py-0.5 font-mono text-[8px] font-extrabold text-white">
                    LOSE
                  </span>
                )}
              </>
            )}
            {!showStructuralBye && (
              <span
                className={`font-mono text-xs font-extrabold ${
                  isGrandFinalFinishedCard && cardWinner === 'home'
                    ? 'text-amber-300'
                    : isGrandFinalFinishedCard && cardWinner === 'away'
                      ? 'text-rose-300'
                      : isFinishedCard && cardWinner === 'home'
                        ? 'text-emerald-300'
                        : isFinishedCard && cardWinner === 'away'
                          ? 'text-red-300'
                          : 'text-sky-300'
                }`}
              >
                {scoreH}
              </span>
            )}
          </div>
        </div>

        {/* Away Team Row (Gold Champion / Red 2nd on finished Grand Final; Emerald Win / Red Lose on other matches; or BYE badge) */}
        <div
          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 ${
            (showStructuralBye && m.homeTeam !== 'BYE') || (isSingleTeamBye && !hasAway) || (showStructuralBye && m.awayTeam === 'BYE')
              ? 'border-dashed border-amber-500/40 bg-amber-500/10'
              : isGrandFinalFinishedCard && cardWinner === 'away'
                ? 'border-amber-400 bg-amber-500/25'
                : isGrandFinalFinishedCard && cardWinner === 'home'
                  ? 'border-rose-500/85 bg-rose-500/20'
                  : isFinishedCard && cardWinner === 'away'
                    ? 'border-emerald-400 bg-emerald-500/25'
                    : isFinishedCard && cardWinner === 'home'
                      ? 'border-red-500/80 bg-red-500/20'
                      : isPreMatchStandby && awayStatusDot === 'ready'
                        ? 'border-emerald-400/90 bg-emerald-500/[0.12]'
                        : isPreMatchStandby && awayStatusDot === 'registered'
                          ? 'border-amber-400/85 bg-amber-500/[0.10]'
                          : isPreMatchStandby && awayStatusDot === 'not-ready'
                            ? 'border-rose-500/90 bg-rose-500/[0.12]'
                            : 'border-slate-800 bg-slate-950/80'
          }`}
        >
          {showStructuralBye && m.homeTeam !== 'BYE' ? (
            <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              BYE · Auto-Advances to Waiting Area
            </span>
          ) : (
            <>
              {awayStatusDot && (
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    awayStatusDot === 'ready'
                      ? 'bg-emerald-400'
                      : awayStatusDot === 'registered'
                        ? 'bg-amber-400'
                        : 'bg-rose-500'
                  }`}
                  title={
                    awayStatusDot === 'ready'
                      ? `Ready (${awayConnCount}/${awayReqCount} controllers connected)`
                      : awayStatusDot === 'registered'
                        ? `Registered (${awayConnCount}/${awayReqCount} controllers connected)`
                        : `Not Ready (${awayConnCount}/${awayReqCount} controllers connected)`
                  }
                  aria-hidden="true"
                />
              )}
              <input
                type="text"
                value={awayDisplay}
                disabled={isFinishedCard || m.awayTeam === 'TBD' || m.awayTeam === 'BYE' || awayIsAi}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => handleEditTeamName(m.id, 'away', e.target.value)}
                maxLength={28}
                className={`min-w-0 flex-1 bg-transparent font-mono text-[11px] font-bold uppercase outline-none disabled:cursor-default ${
                  awayDisplay === 'BYE'
                    ? 'text-amber-300'
                    : isGrandFinalFinishedCard && cardWinner === 'away'
                      ? 'text-amber-100'
                      : isGrandFinalFinishedCard && cardWinner === 'home'
                        ? 'text-rose-200 line-through decoration-rose-400/75'
                        : isFinishedCard && cardWinner === 'away'
                          ? 'text-emerald-200'
                          : isFinishedCard && cardWinner === 'home'
                            ? 'text-red-200 line-through decoration-red-400/70'
                            : awayDisplay === 'TBD'
                              ? 'text-slate-500'
                              : 'text-white'
                }`}
              />
              <div className="flex shrink-0 items-center gap-1">
                {isGrandFinalFinishedCard && cardWinner === 'away' ? (
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-400 px-1 py-0.5 font-mono text-[8px] font-extrabold text-slate-950">
                    <Crown className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    1ST · WIN
                  </span>
                ) : isGrandFinalFinishedCard && cardWinner === 'home' ? (
                  <span className="rounded bg-rose-500 px-1 py-0.5 font-mono text-[8px] font-extrabold text-white">
                    2ND · LOSE
                  </span>
                ) : (
                  <>
                    {isFinishedCard && cardWinner === 'away' && (
                      <span className="rounded bg-emerald-500 px-1 py-0.5 font-mono text-[8px] font-extrabold text-slate-950">
                        WIN
                      </span>
                    )}
                    {isFinishedCard && cardWinner === 'home' && (
                      <span className="rounded bg-red-500/85 px-1 py-0.5 font-mono text-[8px] font-extrabold text-white">
                        LOSE
                      </span>
                    )}
                  </>
                )}
                <span
                  className={`font-mono text-xs font-extrabold ${
                    isGrandFinalFinishedCard && cardWinner === 'away'
                      ? 'text-amber-300'
                      : isGrandFinalFinishedCard && cardWinner === 'home'
                        ? 'text-rose-300'
                        : isFinishedCard && cardWinner === 'away'
                          ? 'text-emerald-300'
                          : isFinishedCard && cardWinner === 'home'
                            ? 'text-red-300'
                            : 'text-[#F05A1A]'
                  }`}
                >
                  {scoreA}
                </span>
              </div>
            </>
          )}
        </div>
        {showAnyBye && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[8.5px] font-bold leading-tight text-amber-200">
            BYE · Distributed to this stage after the next room game · Please standby
          </div>
        )}
      </div>
    );
  };

  const activeGameType: TournamentGameType =
    eventMeta.gameType ??
    tournamentSlots.find((s) => s.id === activeSlotId)?.gameType ??
    'soccer';
  activeGameTypeRef.current = activeGameType;
  const activeGameBadge = getGameTypeBadgeMeta(activeGameType);

  useEffect(() => {
    if (!onActiveTournamentChange) return;
    if (!tournamentCreated) {
      onActiveTournamentChange(null);
      return;
    }
    const cleanName = (eventMeta.eventName || '').trim() || 'Tournament';
    onActiveTournamentChange({ name: cleanName, gameType: activeGameType });
  }, [onActiveTournamentChange, tournamentCreated, eventMeta.eventName, activeGameType]);

  return (
    <div
      onPointerDown={ensureAudioUnlocked}
      className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-x-clip p-2.5 sm:p-3 xl:overflow-hidden"
    >
      {/* Tournament Command Bar (2 balanced rows on desktop, compact touch-first stack on mobile) */}
      <div className="flex w-full shrink-0 flex-col gap-2 rounded-2xl border border-white/[0.09] bg-[#0b1324] px-3 py-2.5 shadow-[0_10px_30px_-18px_rgba(0,0,0,0.85)] sm:px-3.5">
        {/* Row 1: Identity & Access (Left) | Live Link & Lifecycle Actions (Right) */}
        <div className="flex w-full flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setSwitcherTab('switch');
                setSwitcherModalOpen(true);
              }}
              title="Switch tournament or edit schedule"
              className="inline-flex h-8 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-2.5 text-left transition-colors hover:border-[#F59E0B]/75 hover:bg-[#F59E0B]/18 sm:flex-initial"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                <span className="max-w-[140px] truncate font-display text-xs font-bold uppercase tracking-wide text-white sm:max-w-[155px]">
                  {tournamentCreated && tournamentSlots.length > 0
                    ? eventMeta.eventName
                    : 'No Tournament Created'}
                </span>
                {tournamentCreated && tournamentSlots.length > 0 && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold uppercase ${activeGameBadge.className}`}
                  >
                    {activeGameBadge.label}
                  </span>
                )}
                {tournamentCreated && tournamentSlots.length > 0 && (activeGameType === 'soccer' || activeGameType === 'sumo') && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                      activeGameType === 'sumo'
                        ? 'bg-amber-500/20 text-amber-300'
                        : lockedTournamentFormat === '2p-1v1'
                          ? 'bg-sky-500/20 text-sky-300'
                          : lockedTournamentFormat === '2v2-cpu'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-[#F05A1A]/20 text-[#fb923c]'
                    }`}
                  >
                    {activeGameType === 'sumo' ? '1v1 Dohyo' : modeShortLabel(lockedTournamentFormat)}
                  </span>
                )}
                {tournamentCreated && tournamentSlots.length > 0 && (
                  <span className="hidden items-center gap-1 border-l border-white/10 pl-2 font-mono text-[10.5px] font-medium text-[#fcd34d] md:inline-flex">
                    <Calendar className="h-3 w-3" />
                    {formatEventDate(eventMeta.eventDate)} ·{' '}
                    {formatScheduleWindow(eventMeta.startTime, eventMeta.endTime)}
                  </span>
                )}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#fcd34d]" />
            </button>

            <button
              type="button"
              onClick={handleOpenCreateTournament}
              title="Create a new tournament (saves current tournament first)"
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#10B981]/45 bg-[#10B981]/12 px-2.5 font-mono text-[10.5px] font-bold uppercase text-[#6ee7b7] transition-colors hover:bg-[#10B981]/22"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>

            {hubReplaced ? (
              <button
                type="button"
                onClick={() => setHubReconnectEpoch((n) => n + 1)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/60 bg-amber-500/15 px-2.5 font-mono text-[10.5px] font-bold text-amber-200 hover:bg-amber-500/25"
                title="Another Management tab took over — click to take control here"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                Take Over Hub
              </button>
            ) : null}

            <button
              type="button"
              onClick={toggleCurrentPlayerActive}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 font-mono text-[10.5px] font-bold transition-colors ${
                isCurrentPlayerActive
                  ? 'border-[#10B981]/50 bg-[#10B981]/14 text-[#6ee7b7] hover:bg-[#10B981]/24'
                  : 'border-amber-500/50 bg-amber-500/14 text-amber-200 hover:bg-amber-500/24'
              }`}
              title={
                isCurrentPlayerActive
                  ? 'Active on players side — click to set Inactive (Standby / Pre-Register only)'
                  : 'Inactive on players side — click to set Active so players can join'
              }
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isCurrentPlayerActive ? 'bg-[#10B981]' : 'bg-amber-400'
                }`}
              />
              <span>{isCurrentPlayerActive ? 'Active' : 'Inactive'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {activeGameType === 'soccer' || activeGameType === 'sumo' ? (
              <>
            <button
              type="button"
              onClick={toggleTournamentLock}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 font-mono text-[10.5px] font-bold transition-colors ${
                tournamentLocked
                  ? 'border-rose-500/55 bg-rose-500/18 text-rose-200 hover:bg-rose-500/28'
                  : 'border-[#10B981]/45 bg-[#10B981]/12 text-[#6ee7b7] hover:bg-[#10B981]/22'
              }`}
              title={
                tournamentLocked
                  ? 'Registration is LOCKED — click to unlock new team registration'
                  : 'Registration is OPEN — click to lock new team registration'
              }
            >
              {tournamentLocked ? (
                <Unlock className="h-3.5 w-3.5" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              <span>{tournamentLocked ? 'Unlock Registration' : 'Lock Registration'}</span>
            </button>

            <button
              type="button"
              onClick={() => setHistoryModalOpen(true)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/12 px-3 font-mono text-[10.5px] font-bold text-amber-200 transition-colors hover:bg-amber-500/22"
              title="Open Tournament Rankings, Leaderboard, History & Public Visibility"
            >
              <History className="h-3.5 w-3.5 shrink-0" />
              <span>Rankings &amp; History ({archivedTournaments.length})</span>
            </button>

            {tournamentStatus === 'FINISHED' ? (
              <span className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[#10B981]/45 bg-[#10B981]/12 px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[#6ee7b7]">
                <Crown className="h-3.5 w-3.5 text-[#fcd34d]" />
                Finished
              </span>
            ) : tournamentStatus === 'STANDBY' ? (
              <button
                type="button"
                onClick={requestStartTournament}
                title="Start the tournament with a 3 · 2 · 1 countdown and unlock READY on all phones"
                className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#10B981] px-3 font-mono text-[11px] font-extrabold uppercase tracking-wider text-slate-950 transition-colors hover:bg-emerald-400 active:scale-[0.98] sm:px-3.5"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Start</span>
                <span className="hidden sm:inline">Tournament</span>
              </button>
            ) : tournamentStatus === 'COUNTDOWN' ? (
              <span className="inline-flex h-8 animate-pulse items-center justify-center gap-1.5 rounded-lg border border-amber-400/70 bg-amber-500/20 px-3 font-mono text-[11px] font-extrabold uppercase text-amber-200">
                Starting {tournamentCountdown ?? 3}…
              </span>
            ) : tournamentStatus === 'PAUSED' ? (
              <button
                type="button"
                onClick={requestResumeTournament}
                title="Resume all paused tournament rooms with a 3 · 2 · 1 countdown"
                className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#10B981] px-3 font-mono text-[11px] font-extrabold uppercase tracking-wider text-slate-950 transition-colors hover:bg-emerald-400 active:scale-[0.98] sm:px-3.5"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Resume</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={requestPauseTournament}
                title="Pause all active tournament rooms and freeze connected robots"
                className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#F59E0B] px-3 font-mono text-[11px] font-extrabold uppercase tracking-wider text-slate-950 transition-colors hover:bg-amber-400 active:scale-[0.98] sm:px-3.5"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMgmtPinDraft(mgmtPin);
                setGameSettingsOpen(true);
              }}
              title="Open Game Settings (Edit Tournament, Rules, Controls Policy, Visibility, PIN Lock, Reset)"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/55 bg-amber-500/15 px-3 font-mono text-[11px] font-extrabold text-amber-200 transition-colors hover:bg-amber-500/25 hover:text-white"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Game Settings</span>
            </button>
              </>
            ) : activeGameType === 'mazebot' ? (
              <a
                href={`${import.meta.env.BASE_URL}maze.html`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-400/45 bg-cyan-500/15 px-3 font-mono text-[10.5px] font-bold text-cyan-200 transition-colors hover:bg-cyan-500/25"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open MazeBot Arena
              </a>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSwitcherTab('switch');
                  setSwitcherModalOpen(true);
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 font-mono text-[10.5px] font-bold text-amber-200 transition-colors hover:bg-amber-500/25"
              >
                Switch Event
              </button>
            )}
          </div>
        </div>

      </div>

      {/* Inactive on Players' Side Notice Banner */}
      {tournamentCreated && tournamentStatus !== 'FINISHED' && !isCurrentPlayerActive && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/50 bg-amber-500/12 px-3.5 py-2 font-mono text-xs text-amber-100">
          <span>
            <strong className="text-amber-300">Not yet active on players&apos; side</strong> —
            Players can still see this tournament and pre-register their team, but cannot join until
            you set it Active.
          </span>
          <button
            type="button"
            onClick={toggleCurrentPlayerActive}
            className="cursor-pointer rounded-lg border border-[#10B981]/50 bg-[#10B981]/18 px-3 py-1 text-[11px] font-bold text-[#6ee7b7] transition-colors hover:bg-[#10B981]/30"
          >
            Set Active
          </button>
        </div>
      )}

      {/* Duplicate Team / Swap Error Banner */}
      {swapErrorBanner && (
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-rose-500/60 bg-rose-500/15 px-3.5 py-2 font-mono text-xs text-rose-100">
          <span>{swapErrorBanner}</span>
          <button
            type="button"
            onClick={() => setSwapErrorBanner(null)}
            className="cursor-pointer rounded-lg border border-rose-400/40 px-2 py-0.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Rooms Full Notice Banner (when players try to join beyond Management's room capacity) */}
      {roomsFullNotice && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-500/12 px-3.5 py-2 font-mono text-xs text-amber-100">
          <span>{roomsFullNotice}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenAddRoomModal}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Add New Room
            </button>
            <button
              type="button"
              onClick={() => setRoomsFullNotice(null)}
              className="cursor-pointer rounded-lg border border-amber-400/40 px-2 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Click-Move Mode Banner (touchpad/mobile alternative to dragging outside the modal) */}
      {clickMoveSource && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/60 bg-emerald-500/15 px-3.5 py-2 font-mono text-xs text-emerald-100">
          <span>
            <strong className="text-white">Switching {clickMoveSource.teamName}:</strong> Click any
            highlighted bracket match card below to choose which team to switch with.
          </span>
          <button
            type="button"
            onClick={() => setClickMoveSource(null)}
            className="cursor-pointer rounded-lg border border-emerald-400/40 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
          >
            Cancel
          </button>
        </div>
      )}

      {/* EMPTY ONBOARDING GATE WHEN NO TOURNAMENT HAS BEEN CREATED YET */}
      {(!tournamentCreated || tournamentSlots.length === 0) ? (
        <div className="flex min-h-[60dvh] flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-amber-400/40 bg-[#0b1324]/90 p-6 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
            <Trophy className="h-8 w-8" />
          </div>
          <h2 className="mt-4 font-display text-2xl font-extrabold text-white sm:text-3xl">
            Create Your Tournament First
          </h2>
          <p className="mt-2 max-w-md text-sm text-slate-300">
            Set the tournament name, schedule, <strong className="text-white">match format (1v1, 2v2, or 3v3)</strong>, and number of rooms here. Players will automatically join your chosen format — no format misclicks or surprise rooms.
          </p>
          <button
            type="button"
            onClick={handleOpenCreateTournament}
            className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 font-display text-sm font-extrabold text-slate-950 shadow-lg transition-colors hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Create Tournament
          </button>
        </div>
      ) : activeGameType === 'mazebot' ? (
        <MazeBotTournamentOpsPanel
          slotId={activeSlotId}
          eventMeta={eventMeta}
          controlPolicy={controlPolicy}
          isTournamentArchived={tournamentStatus === 'FINISHED'}
          onUpdateConfig={handleUpdateActiveMazeConfig}
          onFinishArchiveTournament={(champName) => {
            tournamentStatusRef.current = 'FINISHED';
            tournamentCountdownRef.current = null;
            tournamentLockedRef.current = true;
            setTournamentStatus('FINISHED');
            setTournamentCountdown(null);
            setTournamentLocked(true);

            const baseState = buildCurrentSavedState();
            baseState.tournamentStatus = 'FINISHED';
            baseState.tournamentCountdown = null;
            baseState.tournamentLocked = true;

            const archivedState = archiveCurrentTournament(baseState, champName, true);
            if (
              archivedState.archivedTournaments &&
              archivedState.archivedTournaments.length !== archivedTournamentsRef.current.length
            ) {
              archivedTournamentsRef.current = archivedState.archivedTournaments;
              setArchivedTournaments(archivedState.archivedTournaments);
            }
            const updatedBundle = upsertTournamentSlot(
              activeSlotIdRef.current,
              archivedState,
              champName,
            );
            tournamentSlotsRef.current = updatedBundle.slots;
            setTournamentSlots(updatedBundle.slots);
            archivedState.availableTournaments = buildPublicTournamentSummaries(
              updatedBundle.slots,
              activeSlotIdRef.current,
            );
            lastSelfBroadcastAtRef.current = Date.now();
            mgmtHubServerRef.current?.broadcastState(archivedState);
            saveAndBroadcastTournamentState(archivedState, tournamentId);
          }}
          onReopenTournamentForNextRound={() => {
            tournamentStatusRef.current = 'STANDBY';
            tournamentLockedRef.current = false;
            setTournamentStatus('STANDBY');
            setTournamentLocked(false);
            const baseState = buildCurrentSavedState();
            baseState.tournamentStatus = 'STANDBY';
            baseState.tournamentLocked = false;
            const updatedBundle = upsertTournamentSlot(activeSlotIdRef.current, baseState);
            tournamentSlotsRef.current = updatedBundle.slots;
            setTournamentSlots(updatedBundle.slots);
            saveAndBroadcastTournamentState(baseState, tournamentId);
          }}
        />
      ) : (
      <>
      {/* MOBILE / TABLET 3-TAB WORKSPACE SWITCHER (Bracket | Live View | Rooms) */}
      <div className="grid shrink-0 grid-cols-3 gap-1 rounded-xl border border-white/[0.09] bg-[#0b1324] p-1 font-mono text-[10.5px] sm:text-[11px] xl:hidden">
        <button
          type="button"
          onClick={() => setMobilePanel('bracket')}
          className={`inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 font-bold transition-colors sm:gap-1.5 ${
            mobilePanel === 'bracket'
              ? 'bg-[#F59E0B] text-slate-950'
              : 'text-[#9eb0c9] hover:text-white'
          }`}
        >
          <Trophy className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Bracket</span>
        </button>
        <button
          type="button"
          onClick={() => setLiveCameraOpen(true)}
          className={`inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 font-bold transition-colors sm:gap-1.5 ${
            liveCameraOpen
              ? 'bg-[#0EA5E9] text-slate-950'
              : 'text-[#9eb0c9] hover:text-white'
          }`}
        >
          <Camera className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Live Cam</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePanel('rooms')}
          className={`inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 font-bold transition-colors sm:gap-1.5 ${
            mobilePanel === 'rooms'
              ? 'bg-[#D94A10] text-white'
              : 'text-[#9eb0c9] hover:text-white'
          }`}
        >
          <Users className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Rooms ({activeVisibleRooms.length})</span>
        </button>
      </div>

      {/* MAIN 3-PANEL LAYOUT (Desktop xl: 12-col zero-scroll; Mobile: clean full-height active tab!) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 xl:grid-cols-12 xl:overflow-hidden">
        {/* LEFT PANEL (5 cols): DYNAMIC TOURNAMENT BRACKET (Ctrl+Scroll Zoom & Drag Pan) */}
        <section
          className={`${
            mobilePanel === 'bracket' ? 'flex h-[68dvh] max-h-[68dvh]' : 'hidden xl:flex'
          } min-h-0 flex-col gap-2.5 overflow-hidden rounded-2xl border border-white/[0.09] bg-[#070d19]/90 p-3 xl:col-span-5 xl:h-full xl:max-h-full xl:min-h-0`}
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <h2 className="font-mono text-xs font-extrabold uppercase tracking-[0.2em] text-sky-300">
                Tournament Bracket
              </h2>
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                  lockedTournamentFormat === '2p-1v1'
                    ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                    : lockedTournamentFormat === '2v2-cpu'
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-[#F05A1A]/50 bg-[#F05A1A]/15 text-[#fb923c]'
                }`}
              >
                {modeShortLabel(lockedTournamentFormat)} Locked
              </span>
              {(activeGameType === 'soccer' || activeGameType === 'sumo') && topPlacersCount <= 2 && (
                <span
                  title="Pure Single Elimination — 1 loss eliminates a team (no consolation/placement matches)"
                  className="rounded-md border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-amber-300"
                >
                  Single Elim
                </span>
              )}
              {championName && (
                <span
                  title={`Champion: ${championName}`}
                  className="inline-flex max-w-[180px] items-center gap-1 rounded-md border border-[#F59E0B]/45 bg-[#F59E0B]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#fcd34d]"
                >
                  <Crown className="h-3 w-3 shrink-0" />
                  <span className="truncate">{championName}</span>
                </span>
              )}
            </div>

            <span className="font-mono text-[10px] text-slate-400">
              Click any match to manage or drag-switch teams
            </span>
          </div>

          {rounds.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-6 text-center">
              <p className="font-mono text-xs text-slate-400">
                {bracketCategoryFilter === 'all' ? (
                  <>
                    No teams created yet. Share the <strong className="text-sky-300">Online Link</strong>{' '}
                    for players to join, or add a room manually.
                  </>
                ) : (
                  <>
                    No{' '}
                    <strong className="text-white">
                      {bracketCategoryFilter === '2p-1v1'
                        ? '1v1'
                        : bracketCategoryFilter === '2v2-cpu'
                          ? '2v2'
                          : '3v3'}
                    </strong>{' '}
                    bracket rooms yet.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  handleOpenAddRoomModal();
                  if (bracketCategoryFilter !== 'all') {
                    setNewRoomMode(bracketCategoryFilter);
                  }
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                {bracketCategoryFilter === 'all'
                  ? 'Add Room'
                  : `Add ${
                      bracketCategoryFilter === '2p-1v1'
                        ? '1v1'
                        : bracketCategoryFilter === '2v2-cpu'
                          ? '2v2'
                          : '3v3'
                    } Room`}
              </button>
            </div>
          ) : (
            <div
              ref={setBracketViewportEl}
              onPointerDown={handleBracketPointerDown}
              onPointerMove={handleBracketPointerMove}
              onPointerUp={handleBracketPointerEnd}
              onPointerCancel={handleBracketPointerEnd}
              onDoubleClick={resetBracketView}
              title="Ctrl + Scroll to zoom · Drag to pan · Double-click to reset view"
              style={{ contain: 'layout' }}
              className={`relative h-full min-h-0 w-full flex-1 touch-none select-none overflow-hidden rounded-xl border border-white/[0.06] bg-[#060b16]/70 ${
                bracketDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
                <div
                  className="flex flex-col items-center gap-5 p-4 will-change-transform"
                  style={{
                    transform: `translate3d(${bracketPan.x}px, ${bracketPan.y}px, 0) scale(${bracketZoom})`,
                    transformOrigin: 'center center',
                    transition: bracketDragging ? 'none' : 'transform 60ms ease-out',
                  }}
                >
                <div
                  ref={bracketStageRef}
                  className="relative grid items-center justify-center gap-x-10 gap-y-3"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(rounds.length, 1)}, minmax(175px, ${rounds.length === 1 ? '270px' : '220px'}))`,
                  }}
                >
                  <BracketConnectorOverlay
                    containerRef={bracketStageRef}
                    matches={rounds.flat()}
                    layoutKey={`${bracketCategoryFilter}-${rounds.length}-${bracket.length}-${topPlacersCount}`}
                  />
                  {rounds.map((roundMatches, rIdx) => (
                    <div key={rIdx} className="relative z-10 flex flex-col justify-around gap-3">
                      <span
                        className={`text-center font-mono text-[10px] font-bold uppercase ${
                          rIdx === rounds.length - 1 ? 'text-amber-400' : 'text-slate-500'
                        }`}
                      >
                        {roundMatches[0]?.roundTitle ?? `Round ${rIdx + 1}`}
                      </span>
                      {roundMatches.map(renderBracketCard)}
                    </div>
                  ))}
                </div>

                {/* LOWER PLACEMENT MATCHES (Grouped cleanly by placement band) */}
                {placementMatches.some((pm) => !pm.isBye) && (() => {
                  const nonByePlacements = placementMatches.filter((pm) => !pm.isBye);
                  const groups = new Map<string, BracketMatch[]>();
                  for (const pm of nonByePlacements) {
                    const key = pm.placementGroup || pm.placementBadge || 'PLACEMENT';
                    const arr = groups.get(key) ?? [];
                    arr.push(pm);
                    groups.set(key, arr);
                  }
                  return (
                    <div className="flex flex-col items-center gap-4 border-t border-white/[0.08] pt-5">
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300/90">
                          Placement Matches · Top {topPlacersCount} Placers
                        </span>
                        {placersAutoMode && (
                          <span className="rounded-full border border-emerald-400/40 bg-emerald-500/12 px-2 py-0.5 font-mono text-[9.5px] font-bold text-emerald-300">
                            Auto ({topPlacersCount})
                          </span>
                        )}
                      </div>
                      <div className="flex w-full flex-col items-center gap-4">
                        {Array.from(groups.entries()).map(([groupLabel, items]) => (
                          <div
                            key={groupLabel}
                            className="flex w-full flex-col items-center gap-2 rounded-2xl border border-white/[0.06] bg-[#070d19]/60 px-4 py-3"
                          >
                            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                              {groupLabel}
                            </span>
                            <div className="flex flex-wrap items-start justify-center gap-3">
                              {items.map((pm) => (
                                <div key={pm.id} className="flex w-[210px] flex-col gap-1.5">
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
                                  {renderBracketCard(pm)}
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
                </div>
              </div>

              {/* Top-Left Randomize / Shuffle Players Button inside Bracket Border */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute left-2.5 top-2.5 z-20"
              >
                <button
                  type="button"
                  onClick={handleRandomizeBracketRooms}
                  disabled={
                    tournamentStatus !== 'STANDBY' ||
                    tournamentCountdown !== null ||
                    bracket.some((bm) => bm.status === 'LIVE' || bm.status === 'FINISHED')
                  }
                  title={
                    tournamentStatus !== 'STANDBY' ||
                    tournamentCountdown !== null ||
                    bracket.some((bm) => bm.status === 'LIVE' || bm.status === 'FINISHED')
                      ? 'Randomize is locked once any match or the tournament has started'
                      : 'Randomize players & AI across rooms'
                  }
                  aria-label="Randomize players across rooms"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/35 bg-[#0b1324]/95 px-2.5 py-1.5 font-mono text-[10px] font-bold text-sky-300 shadow-lg transition-colors hover:border-sky-400/75 hover:bg-sky-500/15 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Shuffle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Randomize</span>
                </button>
              </div>

              {/* Top-Right Status Color Legend Pill inside Bracket Border */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute right-2.5 top-2.5 z-20 flex flex-wrap items-center gap-2.5 rounded-lg border border-white/[0.12] bg-[#0b1324]/95 px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#cbd5e1] shadow-lg"
              >
                <span
                  className="inline-flex items-center gap-1.5"
                  title="All controllers connected for that team (e.g. 2/2 in 2v2)"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span>Ready</span>
                </span>
                <span
                  className="inline-flex items-center gap-1.5"
                  title="Team pre-registered while tournament is Inactive"
                >
                  <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
                  <span>Registered</span>
                </span>
                <span
                  className="inline-flex items-center gap-1.5"
                  title="Not all controllers connected yet for that team"
                >
                  <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
                  <span>Not Ready</span>
                </span>
              </div>

              {/* Floating Zoom & Pan Controls Pill */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute bottom-2.5 right-2.5 flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#0b1324]/95 p-1 font-mono text-[10px] text-[#cbd5e1] shadow-lg"
              >
                <span className="hidden px-1.5 text-[9.5px] text-[#7e93b0] sm:inline">
                  Ctrl+Scroll · Drag
                </span>
                <button
                  type="button"
                  onClick={() => stepBracketZoom(-0.15)}
                  title="Zoom out bracket"
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#070d19] font-bold text-white hover:bg-white/[0.1]"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={resetBracketView}
                  title="Reset bracket zoom & position to 100%"
                  className="inline-flex h-6 min-w-[44px] cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#070d19] px-1.5 font-bold tabular-nums text-[#fcd34d] hover:bg-white/[0.1]"
                >
                  {Math.round(bracketZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => stepBracketZoom(0.15)}
                  title="Zoom in bracket"
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/[0.1] bg-[#070d19] font-bold text-white hover:bg-white/[0.1]"
                >
                  +
                </button>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (7 cols): FULL-HEIGHT MANAGEMENT ACTIVE ROOMS + WAITING AREAS */}
        <div
          className={`${
            mobilePanel === 'bracket' ? 'hidden xl:flex' : 'flex'
          } min-h-0 flex-col gap-2.5 xl:col-span-7 xl:overflow-hidden`}
        >
          {/* FLOATING LIVE 3D CAMERA MODAL (Zero layout footprint when closed; instant toggle without WebGL teardown!) */}
          <div
            onClick={() => setLiveCameraOpen(false)}
            className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md transition-opacity duration-150 sm:p-6 ${
              liveCameraOpen
                ? 'pointer-events-auto visible opacity-100'
                : 'pointer-events-none invisible opacity-0'
            }`}
          >
            <section
              ref={spectatorWrapRef}
              onClick={(e) => e.stopPropagation()}
              className="flex h-[78dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-sky-500/50 bg-slate-950 shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
            >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-xl border border-slate-700/90 bg-slate-950 p-0.5 font-mono text-[10px]">
                  <button
                    type="button"
                    disabled={!canStepSpotlight}
                    onClick={() => handleStepSpotlightRoom(-1)}
                    aria-label="Previous live match"
                    title="Previous Live Match (←)"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="inline-flex items-center gap-1.5 px-1.5 font-extrabold uppercase tracking-wider text-sky-300">
                    <Eye className="h-3 w-3" />
                    <span>{spotSummary?.label ?? `Room ${spotlightRoomId}`}</span>
                    {liveInGameRooms.length > 0 && stepCurrentIdx >= 0 && (
                      <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] text-emerald-300">
                        LIVE {stepCurrentIdx + 1}/{liveInGameRooms.length}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={!canStepSpotlight}
                    onClick={() => handleStepSpotlightRoom(1)}
                    aria-label="Next live match"
                    title="Next Live Match (→)"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                {spotSummary && (
                  <>
                    <span className="font-mono text-[11px] font-bold text-slate-300">
                      CODE: <strong className="text-amber-300">{spotSummary.roomCode}</strong>
                    </span>
                    <span
                      className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/12 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-200"
                      title="Live spectators watching this room"
                    >
                      <Eye className="h-3 w-3" />
                      {spotSummary.spectatorCount}{' '}
                      {spotSummary.spectatorCount === 1 ? 'Viewer' : 'Viewers'}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {spotSummary &&
                  (spotSummary.phase === 'PLAYING' ||
                    spotSummary.phase === 'COUNTDOWN' ||
                    spotSummary.phase === 'PAUSED') && (
                    <button
                      type="button"
                      onClick={() => togglePauseRoom(spotSummary.roomId)}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-[10px] font-extrabold transition-colors ${
                        spotSummary.phase === 'PAUSED'
                          ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                          : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      }`}
                    >
                      {spotSummary.phase === 'PAUSED' ? (
                        <>
                          <Play className="h-3 w-3 fill-current" />
                          Resume (3·2·1)
                        </>
                      ) : (
                        <>
                          <Pause className="h-3 w-3" />
                          Pause
                        </>
                      )}
                    </button>
                  )}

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
                    onClick={() => setCameraMode('top')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-bold ${
                      cameraMode === 'top' ? 'bg-[#F05A1A] text-white' : 'text-slate-300'
                    }`}
                  >
                    <Camera className="h-3 w-3" />
                    Top View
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
                  onClick={() => setQrModalRoomId(spotlightRoomId)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-sky-300 hover:bg-sky-500/25"
                >
                  <QrCode className="h-3 w-3" />
                  Room QR
                </button>

                <button
                  type="button"
                  onClick={handleToggleMute}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-bold transition-colors ${
                    muted
                      ? 'border-slate-700 bg-slate-950 text-slate-400 hover:bg-slate-800 hover:text-white'
                      : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  }`}
                  title={muted ? 'Unmute Arena Sound FX' : 'Mute Arena Sound FX'}
                >
                  {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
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

                <button
                  type="button"
                  onClick={() => setLiveCameraOpen(false)}
                  aria-label="Close Live Camera"
                  title="Close floating Live Camera"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-500/45 bg-rose-500/15 px-2 py-1 font-mono text-[10px] font-bold text-rose-200 hover:bg-rose-500/25"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onDoubleClick={() => sceneRef.current?.resetChasePov()}
              className="relative min-h-0 w-full flex-1 overflow-hidden"
            >
              <div ref={setSpectatorCanvasEl} className="h-full w-full" />

              {canStepSpotlight && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStepSpotlightRoom(-1);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    aria-label="Previous live match"
                    title="Previous Live Match (←)"
                    className="absolute left-3 top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-slate-950/75 text-white shadow-xl backdrop-blur-md transition-colors hover:border-sky-400 hover:bg-sky-500/25"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStepSpotlightRoom(1);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    aria-label="Next live match"
                    title="Next Live Match (→)"
                    className="absolute right-3 top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-slate-950/75 text-white shadow-xl backdrop-blur-md transition-colors hover:border-sky-400 hover:bg-sky-500/25"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}

              {spotSummary && (
                <div className="pointer-events-none absolute inset-x-0 top-2.5 z-20 flex flex-col gap-1.5 px-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-950/85 px-2.5 py-1 font-mono text-xs font-extrabold text-sky-300 backdrop-blur-sm">
                      <span className="max-w-[160px] truncate">{spotSummary.teamHome}</span>
                      <span className="text-white">{spotSummary.scoreHome}</span>
                    </div>

                    <div className="flex flex-col items-center gap-1">
                      <div className="flex items-center gap-1.5">
                        <SpotlightClockBadge
                          roomId={spotSummary.roomId}
                          waitingForOpponent={spotSummary.waitingForOpponent}
                          phase={spotSummary.phase}
                          overtime={spotSummary.overtime}
                          fallbackTimeRemaining={spotSummary.timeRemaining}
                          roomsRef={roomsRef}
                        />
                        <div
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-slate-950/85 px-2 py-1 font-mono text-[10px] font-bold text-sky-300 backdrop-blur-sm"
                          title="Live spectators watching this room"
                        >
                          <Eye className="h-3 w-3" />
                          <span>{spotSummary.spectatorCount}</span>
                        </div>
                      </div>
                      {spotStakes && (
                        <div
                          className={`flex max-w-[460px] flex-col items-center rounded-lg border px-2.5 py-0.5 text-center shadow-lg backdrop-blur-sm ${
                            spotStakes.tone === 'gold'
                              ? 'border-amber-400/50 bg-slate-950/88 text-amber-200'
                              : spotStakes.tone === 'bronze'
                                ? 'border-orange-400/50 bg-slate-950/88 text-orange-200'
                                : spotStakes.tone === 'emerald'
                                  ? 'border-emerald-400/50 bg-slate-950/88 text-emerald-200'
                                  : 'border-sky-400/40 bg-slate-950/88 text-sky-200'
                          }`}
                        >
                          <span className="font-mono text-[9.5px] font-extrabold uppercase tracking-[0.14em]">
                            {spotStakes.title}
                          </span>
                          <span className="font-mono text-[8.5px] font-semibold text-slate-300">
                            {spotStakes.stakesLine}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#F05A1A]/45 bg-[#26120b]/85 px-2.5 py-1 font-mono text-xs font-extrabold text-[#F05A1A] backdrop-blur-sm">
                      <span className="text-white">{spotSummary.scoreAway}</span>
                      <span className="max-w-[160px] truncate">{spotSummary.teamAway}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* PRE-MATCH WARMUP (X/Y READY) Pill */}
              {spotSummary &&
                !spotSummary.waitingForOpponent &&
                spotMatchState?.phase === 'READY' && (
                  <div className="pointer-events-none absolute inset-x-0 top-24 z-20 flex justify-center px-3">
                    <div
                      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider shadow-lg backdrop-blur-md ${
                        spotSummary.autoStartPending
                          ? 'animate-pulse border-emerald-400/80 bg-emerald-500/25 text-emerald-200'
                          : 'border-sky-400/50 bg-slate-950/85 text-sky-200'
                      }`}
                    >
                      <span>
                        {spotSummary.autoStartPending
                          ? 'ALL READY · STARTING MATCH…'
                          : `PRE-MATCH WARMUP (${spotSummary.readyCount}/${spotSummary.connectedCount || spotSummary.maxSlots} READY)`}
                      </span>
                    </div>
                  </div>
                )}

              {/* OVERTIME · GOLDEN GOAL Banner */}
              {spotMatchState &&
                spotMatchState.overtime &&
                spotMatchState.phase === 'PLAYING' &&
                spotMatchState.goalBannerTimer <= 0 &&
                spotMatchState.deadlockCount === null &&
                spotMatchState.idleCountdown === null && (
                  <div className="pointer-events-none absolute inset-x-0 top-24 z-20 flex justify-center px-3">
                    <div className="animate-pulse rounded-full border border-amber-400/80 bg-amber-500/25 px-4 py-1 font-mono text-[11px] font-extrabold uppercase tracking-[0.18em] text-amber-200 shadow-xl backdrop-blur-md">
                      OVERTIME · GOLDEN GOAL — NEXT GOAL WINS!
                    </div>
                  </div>
                )}

              {/* MATCH PAUSED Overlay */}
              {spotMatchState && spotMatchState.phase === 'PAUSED' && spotSummary && (
                <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px]">
                  <div className="flex flex-col items-center gap-2.5 rounded-2xl border-2 border-amber-400/75 bg-slate-950/95 px-7 py-5 text-center shadow-2xl">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.22em] text-amber-300">
                      <Pause className="h-3 w-3" />
                      MATCH PAUSED
                    </span>
                    <p className="font-display text-3xl font-black tracking-widest text-white">
                      PAUSED
                    </p>
                    <p className="font-mono text-xs font-bold text-slate-300">
                      {spotSummary.teamHome} {spotSummary.scoreHome} – {spotSummary.scoreAway}{' '}
                      {spotSummary.teamAway}
                    </p>
                    <button
                      type="button"
                      onClick={() => togglePauseRoom(spotSummary.roomId)}
                      className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-emerald-500 px-5 py-1.5 font-mono text-xs font-extrabold text-slate-950 shadow-lg hover:bg-emerald-400"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Resume Match (3 · 2 · 1)
                    </button>
                  </div>
                </div>
              )}

              {/* BIG BYE / Standby Banner (Built-in Spectator) */}
              {spotSummary && spotSummary.waitingForOpponent && spotMatchState?.phase === 'READY' && (
                <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3">
                  <div className="rounded-2xl border-2 border-amber-400/70 bg-slate-950/90 px-5 py-2.5 text-center shadow-2xl backdrop-blur-md">
                    <p className="font-display text-base font-extrabold uppercase tracking-wider text-amber-300 sm:text-xl">
                      BYE · Standby for Next Room
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-300">
                      You are distributed to this stage after the game in the next room. Please standby.
                    </p>
                  </div>
                </div>
              )}

              {/* Built-in Spectator Intro Badge, Goal Flash & Winner Banner (no 3-2-1 countdown box) */}
              {spotMatchState && spotMatchState.phase === 'COUNTDOWN' && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                  <div className="rounded-xl border border-rose-500/70 bg-slate-950/92 px-7 py-2.5 font-['Barlow_Condensed',sans-serif] text-3xl font-black italic uppercase tracking-wider text-white shadow-2xl">
                    {spotMatchState.countdownTimer <= 0.12
                      ? 'FIGHT!'
                      : spotMatchState.countdownTimer <= 0.56
                        ? 'READY'
                        : 'GET READY'}
                  </div>
                </div>
              )}
              {spotMatchState && spotMatchState.phase === 'PLAYING' && spotMatchState.startFlashTimer > 0 && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                  <div className="rounded-2xl border border-emerald-400/70 bg-emerald-500/90 px-7 py-3 font-display text-3xl font-extrabold text-white shadow-2xl">
                    START!
                  </div>
                </div>
              )}
              {spotMatchState &&
                spotMatchState.phase === 'PLAYING' &&
                spotMatchState.goalBannerTimer > 0 &&
                spotMatchState.lastScorer &&
                spotSummary && (
                  <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3">
                    <div className="rounded-xl border border-white/25 bg-[#F05A1A]/90 px-4 py-1.5 font-display text-sm font-extrabold text-white shadow-xl">
                      GOAL! ·{' '}
                      {spotMatchState.lastScorer === 'home'
                        ? spotSummary.teamHome
                        : spotSummary.teamAway}{' '}
                      SCORES!
                    </div>
                  </div>
                )}
              {spotMatchState &&
                spotMatchState.phase === 'PLAYING' &&
                spotMatchState.deadlockCount !== null && (
                  <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3">
                    <div className="flex items-center gap-2 rounded-full border border-[#F05A1A]/70 bg-slate-950/90 px-3.5 py-1 font-mono text-[11px] font-bold text-white shadow-lg">
                      <span className="text-amber-300">BALL LOCKED · RESET</span>
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#F05A1A] text-xs font-extrabold">
                        {spotMatchState.deadlockCount}
                      </span>
                    </div>
                  </div>
                )}
              {spotMatchState &&
                spotMatchState.phase === 'PLAYING' &&
                spotMatchState.deadlockCount === null &&
                spotMatchState.idleCountdown !== null && (
                  <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3">
                    <div className="rounded-full border border-amber-400/60 bg-slate-950/90 px-3.5 py-1 font-mono text-[11px] font-bold text-amber-300 shadow-lg">
                      BALL IDLE — CENTER IN {spotMatchState.idleCountdown.toFixed(1)}s
                    </div>
                  </div>
                )}
              {spotMatchState &&
                spotMatchState.phase === 'PLAYING' &&
                !spotMatchState.overtime &&
                spotMatchState.matchTimeRemaining > 0 &&
                spotMatchState.matchTimeRemaining <= 10 && (
                  <FinalTenCountdown seconds={spotMatchState.matchTimeRemaining} compact />
                )}
              {spotMatchState && spotMatchState.phase === 'GAME_OVER' && spotSummary && (
                spotIsGrandFinal && spotChampionName ? (
                  <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-gradient-to-b from-amber-950/65 via-slate-950/75 to-slate-950/85 p-3 backdrop-blur-[2px]">
                    <ChampionConfetti />
                    <div className="flex w-full max-w-[300px] flex-col items-center gap-1.5 rounded-2xl border-2 border-amber-400/80 bg-slate-950/95 px-5 py-3 text-center shadow-[0_0_36px_rgba(251,191,36,0.3)]">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300 ring-2 ring-amber-400/60">
                        <Crown className="h-5 w-5" />
                      </div>
                      <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.22em] text-amber-300">
                        TOURNAMENT CHAMPION
                      </p>
                      <h3 className="max-w-full truncate font-display text-xl font-black uppercase tracking-tight text-white sm:text-2xl">
                        {spotChampionName}
                      </h3>
                      <div className="inline-flex items-center gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-1 font-mono text-xs font-extrabold">
                        <span className="max-w-[90px] truncate text-sky-300">
                          {spotSummary.teamHome}
                        </span>
                        <span className="rounded bg-slate-900 px-1.5 py-0.5 text-amber-300">
                          {spotSummary.scoreHome} – {spotSummary.scoreAway}
                        </span>
                        <span className="max-w-[90px] truncate text-[#F05A1A]">
                          {spotSummary.teamAway}
                        </span>
                      </div>
                      <p className="font-mono text-[9.5px] font-bold uppercase tracking-widest text-emerald-300">
                        GRAND FINAL VICTORY
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/55">
                    <div className="rounded-2xl border border-emerald-400/60 bg-slate-950/95 px-6 py-4 text-center shadow-2xl">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-300">
                        MATCH COMPLETE
                      </p>
                      <p className="mt-1 font-display text-xl font-extrabold text-emerald-300">
                        {spotSummary.scoreHome > spotSummary.scoreAway
                          ? `${spotSummary.teamHome} WINS!`
                          : spotSummary.scoreAway > spotSummary.scoreHome
                            ? `${spotSummary.teamAway} WINS!`
                            : 'MATCH DECIDED!'}
                      </p>
                      <p className="mt-1 font-mono text-xs font-bold text-slate-300">
                        {spotSummary.teamHome} {spotSummary.scoreHome} – {spotSummary.scoreAway}{' '}
                        {spotSummary.teamAway}
                      </p>
                    </div>
                  </div>
                )
              )}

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
                    {spotMatchState.robots
                      .filter((r) => !r.hidden)
                      .map((r) => (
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
          </div>

          {/* EXPANDED RIGHT PANEL: MANAGEMENT ROOMS + WAITING AREAS (Full height!) */}
          <section
            className={`${
              mobilePanel === 'rooms' ? 'flex min-h-[68dvh]' : 'hidden xl:flex'
            } min-h-0 flex-1 flex-col gap-2 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/75 p-3 xl:min-h-0`}
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-xl border border-slate-800 bg-slate-900/90 p-0.5 font-mono text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setRoomsPanelTab('active')}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 font-extrabold uppercase tracking-wider transition-colors ${
                      roomsPanelTab === 'active'
                        ? 'bg-[#D94A10] text-white shadow'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        hasLivePlayingRoom
                          ? 'animate-pulse bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]'
                          : 'bg-slate-500'
                      }`}
                    />
                    <span>Live / Active ({activeVisibleRooms.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomsPanelTab('finished')}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 font-extrabold uppercase tracking-wider transition-colors ${
                      roomsPanelTab === 'finished'
                        ? 'bg-slate-700 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <span>Finished ({finishedVisibleRooms.length})</span>
                  </button>
                </div>
                <span className="hidden font-mono text-[10px] text-slate-400 2xl:inline">
                  Auto-Starts on all READY · Winners auto-move to Waiting Area
                </span>
              </div>
              <button
                type="button"
                onClick={handleOpenAddRoomModal}
                title="Create a new tournament match room"
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1 font-mono text-[11px] font-extrabold text-slate-950 shadow hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add New Room
              </button>
            </div>

            {displayedRooms.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-4 text-center">
                {roomsPanelTab === 'active' && finishedVisibleRooms.length > 0 ? (
                  <>
                    <p className="font-mono text-xs text-slate-300">
                      All current matches have finished.
                    </p>
                    <button
                      type="button"
                      onClick={() => setRoomsPanelTab('finished')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-1.5 font-mono text-[11px] font-bold text-white hover:border-sky-400 hover:bg-slate-700"
                    >
                      View Finished Rooms ({finishedVisibleRooms.length})
                    </button>
                  </>
                ) : roomsPanelTab === 'finished' ? (
                  <p className="font-mono text-xs text-slate-400">
                    No finished matches yet — active &amp; live games appear under{' '}
                    <strong className="text-white">Live / Active</strong>.
                  </p>
                ) : (
                  <p className="font-mono text-xs text-slate-400">
                    No active rooms. Click <strong className="text-emerald-300">+ Add New Room</strong>{' '}
                    to create a room.
                  </p>
                )}
              </div>
            ) : (
            <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2 lg:grid-cols-3">
              {displayedRooms.map((summary) => {
                const isSpot = spotlightRoomId === summary.roomId;
                const isPlaying = summary.phase === 'PLAYING' || summary.phase === 'COUNTDOWN';
                const isPaused = summary.phase === 'PAUSED';
                const cardBracketNode = bracket.find((bm) => bm.id === summary.matchId);
                const isMatchFinished =
                  cardBracketNode?.status === 'FINISHED' || summary.phase === 'GAME_OVER';
                const finalScoreHome =
                  cardBracketNode?.status === 'FINISHED'
                    ? cardBracketNode.scoreHome
                    : summary.scoreHome;
                const finalScoreAway =
                  cardBracketNode?.status === 'FINISHED'
                    ? cardBracketNode.scoreAway
                    : summary.scoreAway;
                const winnerSide: 'home' | 'away' | null = isMatchFinished
                  ? cardBracketNode?.winner ??
                    (finalScoreHome > finalScoreAway
                      ? 'home'
                      : finalScoreAway > finalScoreHome
                        ? 'away'
                        : null)
                  : null;
                const winnerName =
                  winnerSide === 'home'
                    ? cardBracketNode?.homeTeam && !isPlaceholderTeamName(cardBracketNode.homeTeam)
                      ? cardBracketNode.homeTeam
                      : summary.teamHome
                    : winnerSide === 'away'
                      ? cardBracketNode?.awayTeam && !isPlaceholderTeamName(cardBracketNode.awayTeam)
                        ? cardBracketNode.awayTeam
                        : summary.teamAway
                      : null;
                const isGrandFinalCard = Boolean(
                  cardBracketNode && isGrandFinalBracketMatch(cardBracketNode),
                );
                const canWalkover =
                  !summary.waitingForOpponent &&
                  !isMatchFinished &&
                  (summary.phase === 'READY' || summary.phase === 'PAUSED');

                return (
                  <div
                    key={summary.roomId}
                    className={`flex flex-col gap-2 rounded-xl border p-2.5 transition-all ${
                      summary.isWaitingStage
                        ? isSpot
                          ? 'border-amber-400 bg-amber-500/10'
                          : 'border-amber-500/40 bg-amber-500/5'
                        : isSpot
                          ? 'border-sky-400 bg-sky-500/10'
                          : 'border-slate-800 bg-slate-900/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="whitespace-nowrap font-display text-xs font-extrabold text-white">
                          {summary.label}
                        </span>
                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F05A1A]">
                          {modeShortLabel(summary.mode)}
                        </span>
                        {summary.overtime && summary.phase === 'PLAYING' && (
                          <span className="shrink-0 animate-pulse rounded bg-amber-500/25 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-amber-300">
                            OT
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {(() => {
                          const rtObj = roomsRef.current.get(summary.roomId);
                          const cpuCount = rtObj
                            ? Object.values(rtObj.cpuFilledSlots).filter(Boolean).length
                            : 0;
                          return (
                            <button
                              type="button"
                              onClick={() => setCpuModalRoomId(summary.roomId)}
                              title="Add or remove CPU Robot AI to fill missing player(s) on a team"
                              className={`inline-flex cursor-pointer items-center gap-0.5 rounded-md border px-1 py-0.5 font-mono text-[9px] font-extrabold transition-colors ${
                                cpuCount > 0
                                  ? 'border-sky-400/70 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-400/60 hover:text-sky-300'
                              }`}
                            >
                              <Bot className="h-3 w-3" />
                              {cpuCount > 0 && <span>+{cpuCount}</span>}
                            </button>
                          );
                        })()}
                        <span
                          title={`${summary.connectedCount}/${summary.maxSlots} connected (${summary.readyCount} ready)`}
                          className="inline-flex items-center gap-0.5 font-mono text-[10px] text-slate-300"
                        >
                          <Users className="h-3 w-3 text-emerald-400" />
                          {summary.connectedCount}/{summary.maxSlots}
                        </span>
                        <span
                          title="Live spectators watching this room"
                          className="inline-flex items-center gap-0.5 font-mono text-[10px] text-sky-300"
                        >
                          <Eye className="h-3 w-3" />
                          {summary.spectatorCount}
                        </span>
                        {!summary.isWaitingStage && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteRoomConfirm({ roomId: summary.roomId, label: summary.label })
                            }
                            title={`Delete ${summary.label}`}
                            className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-red-500/20 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {summary.waitingForOpponent && (
                      <div className="rounded-md bg-amber-500/15 px-2 py-0.5 text-center font-mono text-[9px] font-bold uppercase text-amber-300">
                        {summary.teamHome !== 'TBD' || summary.teamAway !== 'TBD'
                          ? tournamentStatus !== 'STANDBY'
                            ? 'BYE · Distributed after next room · Please standby'
                            : 'Waiting for Opponent · Robots can warm up!'
                          : 'Waiting Area · Robots can warm up!'}
                      </div>
                    )}

                    <div
                      onClick={() => {
                        setSpotlightRoomId(summary.roomId);
                        setLiveCameraOpen(true);
                      }}
                      className="cursor-pointer"
                      title={`Open Live Camera for ${summary.label}`}
                    >
                      {!specFullscreen && !liveCameraOpen ? (
                        <MiniPitchPreview
                          getState={() => roomsRef.current.get(summary.roomId)?.match}
                          active={isSpot}
                          gameType={activeGameType === 'sumo' ? 'sumo' : 'soccer'}
                        />
                      ) : (
                        <div className="flex h-16 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 font-mono text-[10px] text-slate-500">
                          Fullscreen Focus Active
                        </div>
                      )}
                    </div>

                    {isMatchFinished && (
                      <div
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] ${
                          isGrandFinalCard
                            ? 'border-amber-400/50 bg-amber-500/15 text-amber-100'
                            : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-100'
                        }`}
                        title={
                          winnerName
                            ? `Winner: ${winnerName} (${finalScoreHome} - ${finalScoreAway})`
                            : `Final Score: ${finalScoreHome} - ${finalScoreAway}`
                        }
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          {isGrandFinalCard ? (
                            <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                          ) : (
                            <Trophy className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                          )}
                          <span
                            className={`shrink-0 text-[9px] font-extrabold uppercase tracking-wider ${
                              isGrandFinalCard ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            {winnerName ? 'WINNER:' : 'FINAL:'}
                          </span>
                          <span className="truncate font-sans text-[11px] font-extrabold text-white">
                            {winnerName ?? 'Draw'}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                            isGrandFinalCard
                              ? 'bg-amber-400/20 text-amber-200'
                              : 'bg-emerald-400/20 text-emerald-200'
                          }`}
                        >
                          {finalScoreHome} - {finalScoreAway}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between rounded-lg bg-slate-950 px-2 py-1 font-mono text-[10px]">
                      <span className="text-slate-400">
                        CODE:{' '}
                        <strong className="tracking-widest text-amber-300">
                          {summary.roomCode}
                        </strong>
                      </span>
                      <span className="flex items-center gap-1.5 font-bold text-white">
                        {isPaused && (
                          <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[8px] font-extrabold text-amber-300">
                            PAUSED
                          </span>
                        )}
                        <span>
                          {finalScoreHome} - {finalScoreAway}
                        </span>
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
                      <button
                        type="button"
                        onClick={() => setQrModalRoomId(summary.roomId)}
                        title={`Show Player & Spectator QR codes for ${summary.label}`}
                        className="inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg border border-sky-400/40 bg-sky-500/15 py-1.5 font-bold text-sky-300 hover:bg-sky-500/25"
                      >
                        <QrCode className="h-3 w-3" />
                        QR
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSpotlightRoomId(summary.roomId);
                          setLiveCameraOpen(true);
                        }}
                        title={`Open floating Live Camera for ${summary.label}`}
                        className={`inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg border py-1.5 font-bold ${
                          isSpot && liveCameraOpen
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                            : 'border-slate-700 bg-slate-950 text-slate-300 hover:text-white'
                        }`}
                      >
                        <Eye className="h-3 w-3" />
                        View
                      </button>
                      {isPlaying ? (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDialog({
                              eyebrow: `Pause · ${summary.label}`,
                              title: `Pause ${summary.label}?`,
                              message: `Freezes all robots in ${summary.label} immediately until resumed.`,
                              confirmLabel: 'Proceed · Pause',
                              tone: 'amber',
                              onConfirm: () => togglePauseRoom(summary.roomId),
                            })
                          }
                          title={`Pause ${summary.label} and freeze robots`}
                          className="inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg bg-amber-500 py-1.5 font-extrabold text-slate-950 hover:bg-amber-400"
                        >
                          <Pause className="h-3 w-3" />
                          Pause
                        </button>
                      ) : isPaused ? (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDialog({
                              eyebrow: `Resume · ${summary.label}`,
                              title: `Resume ${summary.label}?`,
                              message: `Starts a 3 · 2 · 1 countdown and resumes live play in ${summary.label}.`,
                              confirmLabel: 'Proceed · Resume',
                              tone: 'emerald',
                              onConfirm: () => togglePauseRoom(summary.roomId),
                            })
                          }
                          title={`Resume ${summary.label} with a 3 · 2 · 1 countdown`}
                          className="inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg bg-emerald-500 py-1.5 font-extrabold text-slate-950 hover:bg-emerald-400"
                        >
                          <Play className="h-3 w-3" />
                          Resume
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={summary.waitingForOpponent || isMatchFinished}
                          onClick={() =>
                            setConfirmDialog({
                              eyebrow: `Start · ${summary.label}`,
                              title: `Start Match in ${summary.label}?`,
                              message: `Starts the 3 · 2 · 1 kickoff countdown immediately in ${summary.label}.`,
                              confirmLabel: 'Proceed · Start',
                              tone: 'emerald',
                              onConfirm: () => startRoomMatch(summary.roomId),
                            })
                          }
                          title={
                            isMatchFinished
                              ? 'Reset room to replay'
                              : summary.waitingForOpponent
                                ? 'Waiting for opposing team'
                                : 'Start Match'
                          }
                          className="inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-lg bg-emerald-500 py-1.5 font-extrabold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Play className="h-3 w-3" />
                          Start
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDialog({
                            eyebrow: `Reset · ${summary.label}`,
                            title: `Reset ${summary.label} to 0 – 0?`,
                            message: `Resets score, timer, and robot positions in ${summary.label} back to 0 – 0.`,
                            confirmLabel: 'Proceed · Reset',
                            tone: 'danger',
                            onConfirm: () => resetRoomMatch(summary.roomId),
                          })
                        }
                        className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-950 py-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                        title="Reset Room"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    </div>

                    {/* Compact Walkover / Award Win organizer control for no-shows */}
                    {canWalkover && (
                      <div className="flex flex-col gap-1">
                        {walkoverRoomId === summary.roomId ? (
                          <div className="flex items-center gap-1 font-mono text-[9px]">
                            <button
                              type="button"
                              onClick={() => handleAwardWalkover(summary.roomId, 'home')}
                              className="min-w-0 flex-1 cursor-pointer truncate rounded-md border border-sky-400/50 bg-sky-500/15 px-1.5 py-1 font-bold text-sky-200 hover:bg-sky-500/30"
                              title={`Award win to ${summary.teamHome}`}
                            >
                              W/O: {summary.teamHome}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAwardWalkover(summary.roomId, 'away')}
                              className="min-w-0 flex-1 cursor-pointer truncate rounded-md border border-[#F05A1A]/50 bg-[#F05A1A]/15 px-1.5 py-1 font-bold text-orange-200 hover:bg-[#F05A1A]/30"
                              title={`Award win to ${summary.teamAway}`}
                            >
                              W/O: {summary.teamAway}
                            </button>
                            <button
                              type="button"
                              onClick={() => setWalkoverRoomId(null)}
                              className="cursor-pointer rounded-md border border-slate-700 px-1.5 py-1 text-slate-400 hover:text-white"
                              title="Cancel Walkover"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setWalkoverRoomId(summary.roomId)}
                            className="inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-md border border-slate-800 bg-slate-950/70 py-1 font-mono text-[9px] font-bold text-slate-400 hover:border-amber-500/40 hover:text-amber-300"
                          >
                            <Award className="h-3 w-3" />
                            Walkover / Award Win
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            )}
          </section>
        </div>
      </div>
      </>
      )}

      {/* ADD NEW ROOM MODAL (Locked to Tournament Format -> Added to Bracket!) */}
      {addRoomModalOpen && (
        <div
          onClick={() => setAddRoomModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex w-full max-w-md flex-col gap-4 rounded-3xl border border-emerald-400/40 bg-slate-900 p-5 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Plus className="h-5 w-5 text-emerald-400" />
                <h3 className="font-display text-lg font-extrabold text-white">Add New Room</h3>
              </div>
              <button
                type="button"
                onClick={() => setAddRoomModalOpen(false)}
                className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Locked Game Mode from Tournament Format */}
            <div className="flex flex-col gap-1.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Tournament Format (Locked)
              </span>
              <div className="flex items-center justify-between rounded-2xl border border-emerald-400/45 bg-emerald-500/10 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Lock className="h-4 w-4 text-emerald-300" />
                  <span className="font-display text-base font-extrabold text-white">
                    {modeShortLabel(lockedTournamentFormat)} Match Room
                  </span>
                </div>
                <span className="font-mono text-[11px] font-bold text-emerald-200">
                  {lockedTournamentFormat === '2p-1v1'
                    ? '2 Players'
                    : lockedTournamentFormat === '2v2-cpu'
                      ? '4 Players'
                      : '6 Players'}
                </span>
              </div>
            </div>

            {/* Scoring Mode: Custom Target Score Input OR Deathmatch (3:00) */}
            <div className="flex flex-col gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Win Rule &amp; Scoring
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setNewRoomRule('score')}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 p-3 transition-all ${
                    newRoomRule === 'score'
                      ? 'border-amber-400 bg-amber-500/15 text-white'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <span className="font-display text-sm font-extrabold">Target Score</span>
                  <span className="font-mono text-[10px] opacity-80">Type exact points to win</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewRoomRule('deathmatch')}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 p-3 transition-all ${
                    newRoomRule === 'deathmatch'
                      ? 'border-[#F05A1A] bg-[#F05A1A]/15 text-white'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <span className="font-display text-sm font-extrabold">Deathmatch</span>
                  <span className="font-mono text-[10px] opacity-80">3:00 timer · highest wins</span>
                </button>
              </div>

              {newRoomRule === 'score' && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-slate-950 px-3.5 py-2.5">
                  <label className="font-mono text-xs font-bold text-amber-300">
                    Points to Win (First to):
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={newRoomScoreInput}
                    onChange={(e) =>
                      setNewRoomScoreInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))
                    }
                    placeholder="5"
                    className="w-20 rounded-lg border border-amber-400/60 bg-slate-900 px-2.5 py-1.5 text-center font-mono text-sm font-extrabold text-white outline-none focus:border-amber-300"
                  />
                </div>
              )}
            </div>

            {/* Team Names */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label className="font-mono text-[10px] font-bold uppercase text-sky-400">
                  Left Team
                </label>
                <input
                  type="text"
                  value={newRoomHome}
                  onChange={(e) => setNewRoomHome(e.target.value.slice(0, 14))}
                  placeholder="TEAM A"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs font-bold uppercase text-white outline-none focus:border-sky-400"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-mono text-[10px] font-bold uppercase text-[#F05A1A]">
                  Right Team
                </label>
                <input
                  type="text"
                  value={newRoomAway}
                  onChange={(e) => setNewRoomAway(e.target.value.slice(0, 14))}
                  placeholder="TEAM B"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs font-bold uppercase text-white outline-none focus:border-[#F05A1A]"
                />
              </div>
            </div>

            <p className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 font-mono text-[10px] text-slate-400">
              Room will be <strong className="text-emerald-300">automatically added to the Bracket</strong>. Odd rooms automatically receive a <strong className="text-amber-300">BYE</strong> into the next Waiting Room!
            </p>

            <button
              type="button"
              onClick={handleConfirmAddRoom}
              className="w-full cursor-pointer rounded-2xl bg-emerald-500 py-3 font-display text-sm font-extrabold text-slate-950 shadow-lg hover:bg-emerald-400"
            >
              Create Room &amp; Add to Bracket
            </button>
          </div>
        </div>
      )}

      {/* PER-ROOM QR MODAL */}
      {qrModalRoomId !== null && (
        <div
          onClick={() => setQrModalRoomId(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-xl rounded-3xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setQrModalRoomId(null)}
              className="absolute right-4 top-4 cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>

            <h3 className="font-display text-lg font-extrabold text-white">
              {roomsRef.current.get(qrModalRoomId)?.label} QR Codes ·{' '}
              <span className="font-mono text-amber-300">
                CODE {roomsRef.current.get(qrModalRoomId)?.host.roomCode}
              </span>
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Players scan the <strong className="text-emerald-300">Player Join QR</strong> to join
              &amp; tap READY. Projectors scan the{' '}
              <strong className="text-sky-300">Spectator QR</strong> to watch only.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-slate-950/80 p-4">
                <span className="font-mono text-[11px] font-extrabold uppercase text-emerald-300">
                  1. Player Controller QR
                </span>
                {qrImages.player ? (
                  <button
                    type="button"
                    onClick={() =>
                      setQrBlurred((prev) => ({ ...prev, player: !prev.player }))
                    }
                    title={
                      qrBlurred.player
                        ? 'Click to reveal Player Controller QR'
                        : 'Click to blur & hide Player Controller QR'
                    }
                    aria-label={
                      qrBlurred.player
                        ? 'Reveal Player Controller QR'
                        : 'Blur and hide Player Controller QR'
                    }
                    className="group relative h-44 w-44 cursor-pointer overflow-hidden rounded-xl bg-white p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                  >
                    <img
                      src={qrImages.player}
                      alt="Player Join QR"
                      className={`h-full w-full object-contain transition-all duration-200 ${
                        qrBlurred.player ? 'scale-95 opacity-55 blur-md' : ''
                      }`}
                    />
                    <span
                      className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 transition-opacity duration-150 ${
                        qrBlurred.player
                          ? 'bg-slate-950/65 opacity-100 backdrop-blur-[2px]'
                          : 'bg-slate-950/55 opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-slate-900/90 text-white shadow-lg">
                        {qrBlurred.player ? (
                          <EyeOff className="h-5 w-5 text-amber-300" />
                        ) : (
                          <Eye className="h-5 w-5 text-emerald-300" />
                        )}
                      </span>
                      <span className="rounded-md bg-slate-950/90 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                        {qrBlurred.player ? 'Click to Reveal' : 'Click to Blur'}
                      </span>
                    </span>
                  </button>
                ) : (
                  <div className="h-44 w-44 animate-pulse rounded-xl bg-slate-800" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    const rt = roomsRef.current.get(qrModalRoomId);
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

              <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-sky-500/40 bg-slate-950/80 p-4">
                <span className="font-mono text-[11px] font-extrabold uppercase text-sky-300">
                  2. Watch-Only Spectator QR
                </span>
                {qrImages.spectator ? (
                  <button
                    type="button"
                    onClick={() =>
                      setQrBlurred((prev) => ({ ...prev, spectator: !prev.spectator }))
                    }
                    title={
                      qrBlurred.spectator
                        ? 'Click to reveal Watch-Only Spectator QR'
                        : 'Click to blur & hide Watch-Only Spectator QR'
                    }
                    aria-label={
                      qrBlurred.spectator
                        ? 'Reveal Watch-Only Spectator QR'
                        : 'Blur and hide Watch-Only Spectator QR'
                    }
                    className="group relative h-44 w-44 cursor-pointer overflow-hidden rounded-xl bg-white p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  >
                    <img
                      src={qrImages.spectator}
                      alt="Spectator Watch QR"
                      className={`h-full w-full object-contain transition-all duration-200 ${
                        qrBlurred.spectator ? 'scale-95 opacity-55 blur-md' : ''
                      }`}
                    />
                    <span
                      className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 transition-opacity duration-150 ${
                        qrBlurred.spectator
                          ? 'bg-slate-950/65 opacity-100 backdrop-blur-[2px]'
                          : 'bg-slate-950/55 opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-slate-900/90 text-white shadow-lg">
                        {qrBlurred.spectator ? (
                          <EyeOff className="h-5 w-5 text-amber-300" />
                        ) : (
                          <Eye className="h-5 w-5 text-sky-300" />
                        )}
                      </span>
                      <span className="rounded-md bg-slate-950/90 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                        {qrBlurred.spectator ? 'Click to Reveal' : 'Click to Blur'}
                      </span>
                    </span>
                  </button>
                ) : (
                  <div className="h-44 w-44 animate-pulse rounded-xl bg-slate-800" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    const rt = roomsRef.current.get(qrModalRoomId);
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

      {/* DELETE ROOM CONFIRMATION MODAL (Delete Room or Cancel — allows deleting ANY room!) */}
      {deleteRoomConfirm && (
        <div
          onClick={() => setDeleteRoomConfirm(null)}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-md flex-col gap-4 rounded-3xl border border-rose-500/45 bg-slate-900 p-5 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Trash2 className="h-5 w-5 text-rose-400" />
                <h2 className="font-display text-base font-extrabold text-white">
                  Delete {deleteRoomConfirm.label}?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDeleteRoomConfirm(null)}
                aria-label="Cancel"
                className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">
              Are you sure you want to delete{' '}
              <strong className="text-rose-300">{deleteRoomConfirm.label}</strong>? This will
              remove it from Management and update the live tournament bracket.
            </p>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => handleConfirmDeleteRoom(deleteRoomConfirm.roomId)}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-rose-500 py-2.5 font-display text-sm font-extrabold text-white shadow-lg hover:bg-rose-400"
              >
                <Trash2 className="h-4 w-4" />
                Delete Room
              </button>
              <button
                type="button"
                onClick={() => setDeleteRoomConfirm(null)}
                className="inline-flex w-full cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-950 py-2.5 font-mono text-xs font-bold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HISTORY & OVERALL LEADERBOARD MODAL (Admin Visibility + Previous Tournaments) */}
      {historyModalOpen && (
        <div
          onClick={() => setHistoryModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-md sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-4xl flex-col gap-3 overflow-hidden rounded-3xl border border-amber-400/40 bg-slate-900 p-4 text-slate-100 shadow-2xl sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-400" />
                <h2 className="font-display text-lg font-extrabold text-white">
                  Tournament Rankings &amp; History
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <div className="flex rounded-xl border border-slate-700 bg-slate-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setHistoryModalTab('leaderboard')}
                    className={`cursor-pointer rounded-lg px-3 py-1 font-extrabold transition-colors ${
                      historyModalTab === 'leaderboard'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Live Leaderboard
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryModalTab('history')}
                    className={`cursor-pointer rounded-lg px-3 py-1 font-extrabold transition-colors ${
                      historyModalTab === 'history'
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Previous Tournaments ({archivedTournaments.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setHistoryModalOpen(false)}
                  aria-label="Close Rankings and History"
                  className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Global Public Visibility Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/75 px-3.5 py-2 font-mono text-[11px]">
              <span className="font-bold uppercase tracking-wider text-slate-400">
                Public Visibility (Players &amp; Spectators)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: 'showBracket', label: 'Bracket' },
                    { key: 'showLeaderboard', label: 'Leaderboard' },
                    { key: 'showHistory', label: 'History' },
                  ] as const
                ).map((item) => {
                  const on = visibility[item.key];
                  return (
                    <button
                      key={`modal-${item.key}`}
                      type="button"
                      onClick={() => toggleGlobalVisibility(item.key)}
                      title={`${item.label} is currently ${on ? 'visible' : 'hidden'} to Players & Spectators — click to toggle`}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-extrabold transition-colors ${
                        on
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                          : 'border-rose-500/60 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                      }`}
                    >
                      {on ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      {item.label}: {on ? 'Visible' : 'Hidden'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {historyModalTab === 'leaderboard' ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-300">
                      Current Tournament Standings
                    </span>
                  </div>

                  {(() => {
                    const board = computeTournamentLeaderboard(
                      bracket,
                      'all',
                      topPlacersCount,
                    );
                    if (board.length === 0) {
                      return (
                        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/60 p-8 text-center font-mono text-xs text-slate-400">
                          No teams in this bracket yet. Standings update live as matches are played.
                        </div>
                      );
                    }
                    return (
                      <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/80">
                        <table className="w-full text-left font-mono text-xs">
                          <thead className="border-b border-slate-800 bg-slate-900/90 text-[10px] uppercase tracking-wider text-slate-400">
                            <tr>
                              <th className="px-3 py-2">#</th>
                              <th className="px-3 py-2">Team / Player</th>
                              <th
                                className="group relative cursor-help px-3 py-2 text-center underline decoration-dotted underline-offset-4"
                                title="Wins – Losses (Total matches won and lost)"
                              >
                                W - L
                                <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold normal-case tracking-normal text-slate-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                                  Wins – Losses (Total matches won and lost)
                                </span>
                              </th>
                              <th
                                className="group relative cursor-help px-3 py-2 text-center underline decoration-dotted underline-offset-4"
                                title="Goals For (Total goals scored)"
                              >
                                GF
                                <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold normal-case tracking-normal text-slate-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                                  Goals For (Total goals scored)
                                </span>
                              </th>
                              <th
                                className="group relative cursor-help px-3 py-2 text-center underline decoration-dotted underline-offset-4"
                                title="Goals Against (Total goals conceded)"
                              >
                                GA
                                <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold normal-case tracking-normal text-slate-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                                  Goals Against (Total goals conceded)
                                </span>
                              </th>
                              <th
                                className="group relative cursor-help px-3 py-2 text-center underline decoration-dotted underline-offset-4"
                                title="Goal Difference (Goals For minus Goals Against)"
                              >
                                GD
                                <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold normal-case tracking-normal text-slate-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                                  Goal Difference (Goals For minus Goals Against)
                                </span>
                              </th>
                              <th className="px-3 py-2 text-right">Placement / Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            {board.map((row) => {
                              const pStyle = getPlacementVisualStyle(row.rank, topPlacersCount);
                              const isPlacer = row.rank <= topPlacersCount;
                              return (
                                <tr
                                  key={row.teamName}
                                  className={`border-l-4 transition-colors hover:bg-slate-900/60 ${pStyle.rowBorder} ${pStyle.rowBg}`}
                                >
                                  <td className={`px-3 py-2 font-extrabold ${pStyle.rankText}`}>
                                    #{row.rank}
                                  </td>
                                  <td className="px-3 py-2 font-bold text-white">{row.teamName}</td>
                                  <td className="px-3 py-2 text-center font-bold text-slate-200">
                                    {row.wins} - {row.losses}
                                  </td>
                                  <td className="px-3 py-2 text-center text-emerald-300">
                                    {row.goalsFor}
                                  </td>
                                  <td className="px-3 py-2 text-center text-slate-400">
                                    {row.goalsAgainst}
                                  </td>
                                  <td
                                    className={`px-3 py-2 text-center font-bold ${
                                      row.goalDiff > 0
                                        ? 'text-emerald-300'
                                        : row.goalDiff < 0
                                          ? 'text-rose-400'
                                          : 'text-slate-400'
                                    }`}
                                  >
                                    {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                                        isPlacer
                                          ? pStyle.badgeClass
                                          : row.status === 'ACTIVE'
                                            ? 'bg-emerald-500/20 text-emerald-300'
                                            : 'bg-slate-800 text-slate-400'
                                      }`}
                                    >
                                      {row.rank === 1 && <Crown className="h-3 w-3" />}
                                      {row.placementLabel && isPlacer ? row.placementLabel : row.status}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </div>
              ) : archivedTournaments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/60 p-8 text-center font-mono text-xs text-slate-400">
                  No completed tournaments archived yet. Finished Grand Finals are saved here
                  automatically (and preserved across bracket resets).
                </div>
              ) : (() => {
                const uniqueDates = Array.from(
                  new Set(
                    archivedTournaments.map(
                      (r) =>
                        r.eventDate ||
                        new Date(r.completedAt).toISOString().slice(0, 10),
                    ),
                  ),
                ).sort((a, b) => b.localeCompare(a));

                const filteredHistory =
                  historyDateFilter === 'all'
                    ? archivedTournaments
                    : archivedTournaments.filter(
                        (r) =>
                          (r.eventDate ||
                            new Date(r.completedAt).toISOString().slice(0, 10)) ===
                          historyDateFilter,
                      );

                return (
                <div className="flex flex-col gap-3">
                  {/* Date Filter + Quick Tournament Selector (handles multiple tournaments per day!) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 text-slate-400">
                        <Calendar className="h-3.5 w-3.5 text-amber-400" />
                        <span>Date:</span>
                        <select
                          value={historyDateFilter}
                          onChange={(e) => {
                            setHistoryDateFilter(e.target.value);
                            setSelectedArchiveId(null);
                          }}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-white outline-none focus:border-amber-400"
                        >
                          <option value="all">All Dates ({archivedTournaments.length})</option>
                          {uniqueDates.map((d) => (
                            <option key={`mgmt-date-${d}`} value={d}>
                              {formatEventDate(d)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-slate-400">
                        <Clock className="h-3.5 w-3.5 text-sky-400" />
                        <span>Jump to:</span>
                        <select
                          value={selectedArchiveId ?? ''}
                          onChange={(e) => setSelectedArchiveId(e.target.value || null)}
                          className="max-w-[260px] rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-white outline-none focus:border-sky-400"
                        >
                          <option value="">All ({filteredHistory.length})</option>
                          {filteredHistory.map((r) => (
                            <option key={`mgmt-sel-${r.id}`} value={r.id}>
                              {(r.eventName || r.label)} ·{' '}
                              {formatScheduleWindow(r.startTime, r.endTime)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <span className="text-[10px] text-slate-500">
                      Showing {filteredHistory.length} of {archivedTournaments.length}
                    </span>
                  </div>

                  {filteredHistory.map((rec) => {
                    const isOpen = selectedArchiveId === rec.id;
                    const recDate =
                      rec.eventDate || new Date(rec.completedAt).toISOString().slice(0, 10);
                    return (
                      <div
                        key={rec.id}
                        className="flex flex-col gap-2.5 rounded-2xl border border-slate-800 bg-slate-950/85 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-300">
                              <Crown className="h-3 w-3" />
                              {rec.championName}
                            </span>
                            <span className="font-display text-sm font-extrabold text-white">
                              {rec.eventName || rec.label}
                            </span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#F05A1A]">
                              {modeShortLabel(rec.format)}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                              <Calendar className="h-3 w-3" />
                              {formatEventDate(recDate)}
                              {(rec.startTime || rec.endTime) &&
                                ` · ${formatScheduleWindow(rec.startTime, rec.endTime)}`}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              Runner-up: <strong className="text-slate-200">{rec.runnerUpName}</strong>
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 font-mono text-[10px]">
                            <button
                              type="button"
                              onClick={() => toggleArchivePublicVisibility(rec.id)}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-extrabold ${
                                rec.visibleToPublic
                                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                                  : 'border-slate-700 bg-slate-900 text-slate-400'
                              }`}
                            >
                              {rec.visibleToPublic ? (
                                <Eye className="h-3 w-3" />
                              ) : (
                                <EyeOff className="h-3 w-3" />
                              )}
                              {rec.visibleToPublic ? 'Public' : 'Hidden'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setExportModalTab('standings');
                                setExportReportModalData(buildReportFromArchive(rec));
                              }}
                              title="Export this tournament report as PDF, Excel, or Docs"
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 font-extrabold text-amber-200 hover:bg-amber-500/25"
                            >
                              <Download className="h-3 w-3" />
                              Export
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedArchiveId(isOpen ? null : rec.id)}
                              className="cursor-pointer rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 font-extrabold text-sky-300 hover:bg-sky-500/25"
                            >
                              {isOpen ? 'Hide Details' : 'View Bracket & Board'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteArchivedTournament(rec)}
                              title={`Delete "${rec.eventName || rec.label}" from Previous Tournaments (Management only)`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-500/45 bg-rose-500/12 px-2 py-1 font-extrabold text-rose-300 transition-colors hover:bg-rose-500/25 hover:text-rose-200"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          </div>
                        </div>

                        {isOpen && (
                          <div className="grid grid-cols-1 gap-3 border-t border-slate-800 pt-3 lg:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                              <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                                Bracket Results
                              </span>
                              <div className="flex flex-col gap-1.5">
                                {rec.matches.map((m) => (
                                  <div
                                    key={`${rec.id}-${m.id}`}
                                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 font-mono text-[11px]"
                                  >
                                    <span className="text-slate-400">{m.label}</span>
                                    <span className="font-bold text-white">
                                      <span className={m.winner === 'home' ? 'text-emerald-300' : ''}>
                                        {m.homeTeam}
                                      </span>{' '}
                                      {m.scoreHome} – {m.scoreAway}{' '}
                                      <span className={m.winner === 'away' ? 'text-emerald-300' : ''}>
                                        {m.awayTeam}
                                      </span>
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                              <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                                Final Leaderboard
                              </span>
                              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
                                <table className="w-full text-left font-mono text-[11px]">
                                  <thead className="border-b border-slate-800 text-[9px] uppercase text-slate-400">
                                    <tr>
                                      <th className="px-2 py-1.5">#</th>
                                      <th className="px-2 py-1.5">Team</th>
                                      <th className="px-2 py-1.5 text-center">W-L</th>
                                      <th className="px-2 py-1.5 text-center">GF/GA</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-800/60">
                                    {rec.leaderboard.map((row) => (
                                      <tr key={`${rec.id}-${row.teamName}`}>
                                        <td className="px-2 py-1.5 font-bold text-amber-300">
                                          {row.rank}
                                        </td>
                                        <td className="px-2 py-1.5 font-bold text-white">
                                          {row.teamName}
                                        </td>
                                        <td className="px-2 py-1.5 text-center text-slate-200">
                                          {row.wins}-{row.losses}
                                        </td>
                                        <td className="px-2 py-1.5 text-center text-slate-300">
                                          {row.goalsFor}/{row.goalsAgainst}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* EDIT TOURNAMENT SETTINGS, FORMAT, RULE, ROOMS & SCHEDULE MODAL */}
      {eventModalOpen && (() => {
        const isMazeEdit = editingTournamentGameType === 'mazebot';
        const isSumoEdit = editingTournamentGameType === 'sumo';
        const editFmt: GameMode = isSumoEdit ? '2p-1v1' : (draftEventMeta.format ?? '2v2-cpu');
        const editRoomNum = Math.max(0, Math.min(32, parseInt(draftRoomCount, 10) || 0));
        return (
          <div
            onClick={() => setEventModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`flex max-h-[92dvh] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-3xl border bg-slate-900 p-5 text-slate-100 shadow-2xl ${
                isMazeEdit ? 'border-cyan-400/45' : 'border-amber-400/45'
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEventModalOpen(false);
                      setGameSettingsOpen(true);
                    }}
                    aria-label="Back to Game Settings"
                    title="Back to Game Settings"
                    className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <Pencil className={`h-5 w-5 ${isMazeEdit ? 'text-cyan-400' : 'text-amber-400'}`} />
                  <h2 className="font-display text-base font-extrabold text-white">
                    {isMazeEdit
                      ? 'Edit Ero-MazeBot Tournament Settings'
                      : 'Edit Tournament Settings & Schedule'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  aria-label="Close Edit Tournament Modal"
                  className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col gap-3.5 font-mono text-xs">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Tournament Name
                  </span>
                  <input
                    type="text"
                    maxLength={40}
                    value={draftEventMeta.eventName}
                    onChange={(e) =>
                      setDraftEventMeta((prev) => ({ ...prev, eventName: e.target.value }))
                    }
                    placeholder="Tournament 1"
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none focus:border-amber-400"
                  />
                </label>

                {isMazeEdit ? (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Vision Mode
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {MAZE_VISION_OPTIONS.map((opt) => {
                          const selected = resolveMazeVisionMode(draftMazeConfig) === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setDraftMazeConfig((p) => ({ ...p, visionMode: opt.id }))
                              }
                              className={`w-full cursor-pointer whitespace-nowrap rounded-xl border px-2 py-2 text-[10.5px] font-extrabold transition-colors ${
                                selected
                                  ? opt.id === 'blind'
                                    ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-[#fb923c]'
                                    : opt.id === 'total-blackout'
                                      ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                                      : 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                                  : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Maze Difficulty
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {MAZE_DIFFICULTY_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setDraftMazeConfig((p) => ({ ...p, difficulty: opt.id }))
                            }
                            className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border-2 px-2 py-2 text-center transition-colors ${
                              draftMazeConfig.difficulty === opt.id
                                ? 'border-cyan-400 bg-cyan-500/20 text-white'
                                : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-white'
                            }`}
                          >
                            <span className="font-display text-sm font-extrabold">{opt.label}</span>
                            <span className="text-[9px] opacity-85">
                              {getMazeDifficultySize(opt.id, draftMazeConfig.visionMode)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Maze Algorithm (hover to preview map)
                        </span>
                        <MazeAlgorithmPicker
                          value={draftMazeConfig.algorithm}
                          onChange={(algorithm) =>
                            setDraftMazeConfig((p) => ({ ...p, algorithm }))
                          }
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Finish Placement
                        </span>
                        <MazeFinishPicker
                          value={draftMazeConfig.finishPlacement}
                          onChange={(finishPlacement) =>
                            setDraftMazeConfig((p) => ({ ...p, finishPlacement }))
                          }
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Shared Seed
                        </span>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            maxLength={24}
                            value={draftMazeConfig.seed}
                            onChange={(e) =>
                              setDraftMazeConfig((p) => ({
                                ...p,
                                seed: e.target.value.toUpperCase(),
                              }))
                            }
                            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white outline-none focus:border-amber-400"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDraftMazeConfig((p) => ({ ...p, seed: generateMazeSeed() }))
                            }
                            className="cursor-pointer rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                          >
                            <Shuffle className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Sensor Range ({draftMazeConfig.sensorRangeCm} cm)
                        </span>
                        <input
                          type="range"
                          min={80}
                          max={150}
                          step={5}
                          value={draftMazeConfig.sensorRangeCm}
                          onChange={(e) =>
                            setDraftMazeConfig((p) => ({
                              ...p,
                              sensorRangeCm: Number(e.target.value),
                            }))
                          }
                          className="mt-2 h-2 w-full cursor-pointer accent-cyan-400"
                        />
                      </label>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Player Slots ({resolveMazeTargetPlayers(draftMazeConfig)} players · custom 2–64)
                      </span>
                      <MazeSlotPicker
                        value={resolveMazeTargetPlayers(draftMazeConfig)}
                        onChange={(targetPlayers) =>
                          setDraftMazeConfig((p) => ({ ...p, targetPlayers }))
                        }
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Phone Controls Policy (No PC Keyboard)
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'any', label: 'Can Change' },
                            { id: 'joystick', label: 'Joystick Only' },
                            { id: 'erovoutika', label: 'Erovoutika Only' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDraftControlPolicy(opt.id)}
                            className={`cursor-pointer rounded-xl border py-2 text-[10.5px] font-extrabold transition-colors ${
                              draftControlPolicy === opt.id
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <label className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Event Date
                        </span>
                        <input
                          type="date"
                          value={draftEventMeta.eventDate}
                          onChange={(e) =>
                            setDraftEventMeta((prev) => ({ ...prev, eventDate: e.target.value }))
                          }
                          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white outline-none [color-scheme:dark] focus:border-cyan-400"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Start Time
                        </span>
                        <input
                          type="time"
                          value={draftEventMeta.startTime}
                          onChange={(e) =>
                            setDraftEventMeta((prev) => ({ ...prev, startTime: e.target.value }))
                          }
                          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white outline-none [color-scheme:dark] focus:border-cyan-400"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          End Time
                        </span>
                        <input
                          type="time"
                          value={draftEventMeta.endTime}
                          onChange={(e) =>
                            setDraftEventMeta((prev) => ({ ...prev, endTime: e.target.value }))
                          }
                          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white outline-none [color-scheme:dark] focus:border-cyan-400"
                        />
                      </label>
                    </div>

                    <div className="rounded-xl border border-cyan-500/25 bg-slate-950/80 px-3 py-2 text-[11px] text-cyan-200">
                      Preview:{' '}
                      <strong className="text-white">{draftEventMeta.eventName || 'Tournament 1'}</strong>{' '}
                      · <strong>{getMazeDifficultyLabel(draftMazeConfig.difficulty, draftMazeConfig.visionMode)}</strong>{' '}
                      · {getMazeAlgorithmLabel(draftMazeConfig.algorithm)}{' '}
                      · {getMazeVisionLabel(draftMazeConfig.visionMode)}{' '}
                      · Seed {draftMazeConfig.seed || 'AUTO'}{' '}
                      · {resolveMazeTargetPlayers(draftMazeConfig)} Player Slots
                    </div>
                  </>
                ) : (
                  <>
                {isSumoEdit ? (
                  <div className="flex items-center justify-between rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2.5">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        E-Sumo Format (Locked)
                      </span>
                      <p className="mt-0.5 text-[11px] font-bold text-white">
                        1v1 Autonomous Dohyo · Pure Ring-Out Knockout
                      </p>
                    </div>
                    <span className="rounded-lg border border-amber-400/50 bg-slate-950 px-2.5 py-1 font-mono text-xs font-extrabold text-amber-300">
                      1V1 ONLY
                    </span>
                  </div>
                ) : (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Tournament Format (Switching mode asks confirmation &amp; notifies extra phones)
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: '2p-1v1', label: '1v1', sub: '1 Robot / Team · Race 7', active: 'border-sky-400 bg-sky-500/20 text-white' },
                        { id: '2v2-cpu', label: '2v2', sub: '2 Robots / Team · Race 11', active: 'border-emerald-400 bg-emerald-500/20 text-white' },
                        { id: '3v3-cpu', label: '3v3', sub: '3 Robots / Team · Race 15', active: 'border-[#F05A1A] bg-[#F05A1A]/20 text-white' },
                      ] as const
                    ).map((opt) => {
                      const selected = editFmt === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setDraftEventMeta((prev) => ({ ...prev, format: opt.id }));
                            setDraftScore(String(defaultRaceTargetForMode(opt.id)));
                            setDraftBreakdownAttackers((prev) =>
                              Math.min(prev, maxBreakdownAttackersForMode(opt.id)),
                            );
                          }}
                          className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border-2 px-2 py-2.5 text-center transition-colors ${
                            selected
                              ? opt.active
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-white'
                          }`}
                        >
                          <span className="font-display text-base font-extrabold">{opt.label}</span>
                          <span className="text-[9px] leading-tight opacity-85">{opt.sub}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Match Rule
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDraftRule('score')}
                        className={`flex-1 cursor-pointer rounded-xl border px-2.5 py-2 text-[11px] font-extrabold ${
                          draftRule === 'score'
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                        }`}
                      >
                        First to
                      </button>
                      {draftRule === 'score' && (
                        <input
                          type="text"
                          inputMode="numeric"
                          value={draftScore}
                          onChange={(e) =>
                            setDraftScore(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))
                          }
                          aria-label="Edit target score"
                          className="w-14 rounded-xl border border-amber-400/60 bg-slate-950 px-2 py-2 text-center text-xs font-extrabold text-white outline-none focus:border-amber-300"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setDraftRule('deathmatch')}
                        className={`flex-1 cursor-pointer rounded-xl border px-2.5 py-2 text-[11px] font-extrabold ${
                          draftRule === 'deathmatch'
                            ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-[#fb923c]'
                            : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                        }`}
                      >
                        3:00 DM
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Match Rooms ({editRoomNum * 2} Teams Max)
                    </span>
                    <div className="flex items-center gap-1">
                      {[2, 4, 6, 8, 10].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setDraftRoomCount(String(cnt))}
                          className={`flex-1 cursor-pointer rounded-lg border py-2 text-[11px] font-extrabold ${
                            editRoomNum === cnt
                              ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                      <input
                        type="text"
                        inputMode="numeric"
                        value={draftRoomCount}
                        onChange={(e) =>
                          setDraftRoomCount(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))
                        }
                        aria-label="Custom match room count"
                        title="Type any room count (0–32)"
                        className="w-12 rounded-lg border border-emerald-400/60 bg-slate-950 px-1.5 py-2 text-center text-xs font-extrabold text-white outline-none focus:border-emerald-300"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Bracket Type
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftBracketType('single-elimination');
                        setDraftPlacersInput('2');
                      }}
                      className={`cursor-pointer rounded-lg px-2.5 py-2 text-xs font-extrabold transition-colors ${
                        draftBracketType === 'single-elimination'
                          ? 'border border-amber-400/60 bg-amber-500/20 text-amber-200'
                          : 'border border-transparent text-slate-400 hover:text-white'
                      }`}
                    >
                      Single Elimination
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftBracketType('placement');
                        if ((parseInt(draftPlacersInput, 10) || 2) <= 2) {
                          const rooms = parseInt(draftRoomCount, 10) || 2;
                          setDraftPlacersInput(String(Math.max(4, Math.min(32, rooms * 2))));
                        }
                      }}
                      className={`cursor-pointer rounded-lg px-2.5 py-2 text-xs font-extrabold transition-colors ${
                        draftBracketType === 'placement'
                          ? 'border border-sky-400/60 bg-sky-500/20 text-sky-200'
                          : 'border border-transparent text-slate-400 hover:text-white'
                      }`}
                    >
                      Placement Bracket
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {draftBracketType === 'single-elimination' ? (
                    <div className="flex flex-col justify-center gap-0.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                        Pure Knockout · 1st &amp; 2nd Only
                      </span>
                      <span className="text-[11px] text-slate-300">
                        1 loss = eliminated. No 3rd–8th consolation matches.
                      </span>
                    </div>
                  ) : (
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Official Placers (Top 3 – Top 32)
                      </span>
                      <div className="flex items-stretch overflow-hidden rounded-xl border border-amber-400/50 bg-slate-950 focus-within:border-amber-300">
                        <span className="flex items-center border-r border-amber-400/25 bg-amber-500/10 px-3 text-xs font-extrabold text-amber-300">
                          Top:
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={draftPlacersInput}
                          onChange={(e) =>
                            setDraftPlacersInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))
                          }
                          placeholder="4"
                          aria-label="Official placers count"
                          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm font-bold text-amber-200 outline-none"
                        />
                      </div>
                    </label>
                  )}

                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Event Date
                    </span>
                    <input
                      type="date"
                      value={draftEventMeta.eventDate}
                      onChange={(e) =>
                        setDraftEventMeta((prev) => ({ ...prev, eventDate: e.target.value }))
                      }
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none [color-scheme:dark] focus:border-amber-400"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Start Time
                    </span>
                    <input
                      type="time"
                      value={draftEventMeta.startTime}
                      onChange={(e) =>
                        setDraftEventMeta((prev) => ({ ...prev, startTime: e.target.value }))
                      }
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none [color-scheme:dark] focus:border-amber-400"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      End Time
                    </span>
                    <input
                      type="time"
                      value={draftEventMeta.endTime}
                      onChange={(e) =>
                        setDraftEventMeta((prev) => ({ ...prev, endTime: e.target.value }))
                      }
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none [color-scheme:dark] focus:border-amber-400"
                    />
                  </label>
                </div>
                {/* PHONE CONTROLS POLICY (Edit Modal) */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Phone Controls Policy (No PC Keyboard)
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'any', label: 'Can Change' },
                        { id: 'joystick', label: 'Joystick Only' },
                        { id: 'erovoutika', label: 'Erovoutika Only' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDraftControlPolicy(opt.id)}
                        className={`cursor-pointer rounded-xl border py-2 text-[10.5px] font-extrabold transition-colors ${
                          draftControlPolicy === opt.id
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Repair Push Rule (Soccer only — hidden for E-Sumo) */}
                {!isSumoEdit && (
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Repair Push Rule (Players Pushing to Wall)
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {[1, 2, 3].map((cnt) => {
                      const maxAllowed = maxBreakdownAttackersForMode(editFmt);
                      const disabled = cnt > maxAllowed;
                      const active = !disabled && Math.min(draftBreakdownAttackers, maxAllowed) === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          disabled={disabled}
                          onClick={() => setDraftBreakdownAttackers(cnt)}
                          title={
                            disabled
                              ? `Not available in ${modeShortLabel(editFmt)} (max ${maxAllowed}P)`
                              : `Require ${cnt} boosting ${cnt === 1 ? 'player' : 'players'} pushing to wall`
                          }
                          className={`cursor-pointer rounded-xl border py-2 text-[11px] font-extrabold transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                            active
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                          }`}
                        >
                          {cnt} {cnt === 1 ? 'Player' : 'Players'}
                        </button>
                      );
                    })}
                  </div>
                </div>
                )}

                <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-amber-300">
                  Preview: <strong className="text-white">{draftEventMeta.eventName || 'Tournament 1'}</strong> ·{' '}
                  <strong>{isSumoEdit ? '1v1 Dohyo' : modeShortLabel(editFmt)}</strong> ·{' '}
                  {!isSumoEdit && draftRule === 'deathmatch'
                    ? 'Deathmatch 3:00'
                    : `First to ${draftScore || (isSumoEdit ? 2 : defaultRaceTargetForMode(editFmt))}`}{' '}
                  {!isSumoEdit && (
                    <>· Repair: {Math.min(draftBreakdownAttackers, maxBreakdownAttackersForMode(editFmt))}P Push </>
                  )}
                  · {editRoomNum} Rooms ({editRoomNum * 2} {isSumoEdit ? 'Players' : 'Teams'}) ·{' '}
                  {formatEventDate(draftEventMeta.eventDate)} ·{' '}
                  {formatScheduleWindow(draftEventMeta.startTime, draftEventMeta.endTime)}
                </div>
                  </>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 font-mono text-xs font-bold text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveEventMeta(draftEventMeta)}
                  className="cursor-pointer rounded-xl bg-amber-400 px-5 py-2 font-display text-xs font-extrabold text-slate-950 hover:bg-amber-300"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MULTI-TOURNAMENT SWITCHER & + NEW TOURNAMENT CREATOR MODAL */}
      {switcherModalOpen && (
        <div
          onClick={() => {
            setOpenSlotMenuId(null);
            setSwitcherModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-md sm:p-5"
        >
          <div
            onClick={(e) => {
              e.stopPropagation();
              if (openSlotMenuId) setOpenSlotMenuId(null);
            }}
            className="flex max-h-[92dvh] w-full max-w-4xl flex-col gap-2.5 overflow-hidden rounded-3xl border border-white/[0.14] bg-[#0a1222] p-3.5 text-slate-100 shadow-2xl sm:p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2.5">
                {switcherTab === 'create' && (createModalStep === 'setup' || IS_SOCCER_ONLY) ? (
                  <>
                    {!IS_SOCCER_ONLY && (
                      <button
                        type="button"
                        onClick={() => setCreateModalStep('choose')}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Back
                      </button>
                    )}
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider ${
                        newTournamentGameType === 'mazebot'
                          ? 'border-cyan-400/45 bg-cyan-500/15 text-cyan-300'
                          : newTournamentGameType === 'sumo'
                            ? 'border-red-500/45 bg-red-500/15 text-red-300'
                            : 'border-[#F05A1A]/45 bg-[#F05A1A]/15 text-[#fb923c]'
                      }`}
                    >
                      <DisciplineEmblem discipline={newTournamentGameType} className="h-3.5 w-3.5" />
                      {newTournamentGameType === 'mazebot'
                        ? 'Ero-MazeBot'
                        : newTournamentGameType === 'sumo'
                          ? 'E-Sumo 1v1'
                          : 'E-Robot Soccer'}
                    </span>
                    <h2 className="font-display text-lg font-extrabold text-white">
                      Setup Tournament
                    </h2>
                  </>
                ) : (
                  <>
                    <Trophy className="h-5 w-5 text-amber-400" />
                    <h2 className="font-display text-lg font-extrabold text-white">
                      Tournaments Switcher &amp; Creator
                    </h2>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 font-mono text-[11px]">
                <div className="flex rounded-xl border border-slate-700 bg-slate-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setSwitcherTab('switch')}
                    title="Browse and switch between all saved tournaments"
                    className={`cursor-pointer rounded-lg px-3 py-1 font-extrabold transition-colors ${
                      switcherTab === 'switch'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    All Tournaments (
                    {IS_SOCCER_ONLY
                      ? tournamentSlots.filter(
                          (s) => (s.gameType ?? s.eventMeta.gameType ?? 'soccer') === 'soccer',
                        ).length
                      : tournamentSlots.length}
                    )
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenCreateTournament}
                    title="Create a fresh new tournament"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-3 py-1 font-extrabold transition-colors ${
                      switcherTab === 'create'
                        ? 'bg-emerald-400 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Tournament
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setSwitcherModalOpen(false)}
                  aria-label="Close Tournament Switcher"
                  title="Close"
                  className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div
              className={`min-h-0 flex-1 ${
                switcherTab === 'switch'
                  ? 'flex flex-col overflow-hidden'
                  : 'overflow-y-auto pr-0.5'
              }`}
            >
              {switcherTab === 'create' && createModalStep === 'choose' && !IS_SOCCER_ONLY ? (
                <div className="flex flex-col gap-4 py-1">
                  <div className="flex flex-col gap-1">
                    <h3 className="font-display text-base font-extrabold text-white sm:text-lg">
                      Choose a game discipline
                    </h3>
                    <p className="font-mono text-xs text-slate-400">
                      Your current tournament (<strong className="text-amber-300">{eventMeta.eventName}</strong>) is automatically saved. Pick a game to open its setup.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                    {/* E-Robot Soccer */}
                    <button
                      type="button"
                      onClick={() => {
                        setNewTournamentGameType('soccer');
                        setCreateModalStep('setup');
                      }}
                      className="group relative flex min-h-[220px] cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-[#F05A1A]/40 bg-[#0d172a] p-4 text-left transition-[transform,background-color,border-color] duration-150 hover:-translate-y-[2px] hover:border-[#F05A1A] hover:bg-[#111f38]"
                    >
                      <span
                        className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[#F05A1A]"
                        aria-hidden="true"
                      />
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#F05A1A]/40 bg-[#F05A1A]/15 text-[#F05A1A] transition-transform duration-150 group-hover:scale-105">
                            <DisciplineEmblem discipline="soccer" className="h-6 w-6" />
                          </span>
                          <span className="rounded-full border border-[#F05A1A]/35 bg-[#F05A1A]/10 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-orange-300">
                            Arena 01
                          </span>
                        </div>
                        <h4 className="mt-3.5 font-display text-lg font-extrabold leading-tight text-white">
                          E-Robot Soccer
                        </h4>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                          1v1, 2v2, or 3v3 knockout &amp; placement brackets with live pitch rooms.
                        </p>
                      </div>
                      <div className="mt-4 flex flex-col gap-2">
                        <span className="font-mono text-[10px] text-slate-400">
                          1v1 · 2v2 · 3v3 · Knockout Bracket
                        </span>
                        <span className="inline-flex items-center justify-center rounded-xl bg-[#D94A10] px-3 py-2 font-mono text-[11px] font-extrabold text-white transition-colors group-hover:bg-[#F05A1A]">
                          Configure Soccer →
                        </span>
                      </div>
                    </button>

                    {/* Ero-MazeBot */}
                    <button
                      type="button"
                      onClick={() => {
                        setNewTournamentGameType('mazebot');
                        setCreateModalStep('setup');
                      }}
                      className="group relative flex min-h-[220px] cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-cyan-400/40 bg-[#0c1628] p-4 text-left transition-[transform,background-color,border-color] duration-150 hover:-translate-y-[2px] hover:border-cyan-400 hover:bg-[#102038]"
                    >
                      <span
                        className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-cyan-400"
                        aria-hidden="true"
                      />
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-300 transition-transform duration-150 group-hover:scale-105">
                            <DisciplineEmblem discipline="mazebot" className="h-6 w-6" />
                          </span>
                          <span className="rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-cyan-300">
                            Arena 02
                          </span>
                        </div>
                        <h4 className="mt-3.5 font-display text-lg font-extrabold leading-tight text-white">
                          Ero-MazeBot
                        </h4>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                          Blind ultrasonic labyrinth with ready-all time-trial table &amp; live cams.
                        </p>
                      </div>
                      <div className="mt-4 flex flex-col gap-2">
                        <span className="font-mono text-[10px] text-slate-400">
                          Sonar · Total Blackout · Spotlight
                        </span>
                        <span className="inline-flex items-center justify-center rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-2 font-mono text-[11px] font-extrabold text-cyan-200 transition-colors group-hover:bg-cyan-500/30 group-hover:text-white">
                          Configure MazeBot →
                        </span>
                      </div>
                    </button>

                    {/* E-Sumo (LIVE 1v1 Dohyo Knockout Bracket) */}
                    <button
                      type="button"
                      onClick={() => {
                        setNewTournamentGameType('sumo');
                        setNewTournamentDraft((prev) => ({ ...prev, format: '2p-1v1' }));
                        setNewTournamentRule('score');
                        setNewTournamentScore('2');
                        setNewTournamentRooms(4);
                        setNewTournamentRoomsInput('4');
                        setCreateModalStep('setup');
                      }}
                      className="group relative flex min-h-[220px] cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-red-500/40 bg-[#0d1628] p-4 text-left transition-[transform,background-color,border-color] duration-150 hover:-translate-y-[2px] hover:border-red-500 hover:bg-[#151c30]"
                    >
                      <span
                        className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-red-500"
                        aria-hidden="true"
                      />
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-red-500/40 bg-red-500/15 text-red-400 transition-transform duration-150 group-hover:scale-105">
                            <DisciplineEmblem discipline="sumo" className="h-6 w-6" />
                          </span>
                          <span className="rounded-full border border-red-500/35 bg-red-500/10 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-red-300">
                            Arena 03
                          </span>
                        </div>
                        <h4 className="mt-3.5 font-display text-lg font-extrabold leading-tight text-white">
                          E-Sumo
                        </h4>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                          120 cm circular Dohyo · 1v1 ring-out knockout &amp; placement bracket.
                        </p>
                      </div>
                      <div className="mt-4 flex flex-col gap-2">
                        <span className="font-mono text-[10px] text-slate-400">
                          1v1 Dohyo · Ring-Out Physics
                        </span>
                        <span className="inline-flex items-center justify-center rounded-xl border border-red-500/50 bg-red-500/15 px-3 py-2 font-mono text-[11px] font-extrabold text-red-200 transition-colors group-hover:bg-red-500/30 group-hover:text-white">
                          Configure E-Sumo →
                        </span>
                      </div>
                    </button>
                  </div>
                </div>
              ) : switcherTab === 'create' ? (
                <div className="flex flex-col gap-3.5 font-mono text-xs">
                  <p className="text-slate-300">
                    Your current tournament (<strong className="text-amber-300">{eventMeta.eventName}</strong>) is automatically saved before opening the new tournament.
                  </p>

                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Tournament Name
                    </span>
                    <input
                      type="text"
                      maxLength={40}
                      value={newTournamentDraft.eventName}
                      onChange={(e) =>
                        setNewTournamentDraft((prev) => ({ ...prev, eventName: e.target.value }))
                      }
                      placeholder={`Tournament ${tournamentSlots.length + 1}`}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none focus:border-emerald-400"
                    />
                  </label>

                  {newTournamentGameType === 'soccer' && (
                    <>
                  {/* SELECT TOURNAMENT FORMAT (LOCKED FOR ALL PLAYERS!) */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Select Tournament Format (Players Auto-Join This Format)
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: '2p-1v1', label: '1v1', sub: '1 Robot / Team · Race 7', active: 'border-sky-400 bg-sky-500/20 text-white' },
                          { id: '2v2-cpu', label: '2v2', sub: '2 Robots / Team · Race 11', active: 'border-emerald-400 bg-emerald-500/20 text-white' },
                          { id: '3v3-cpu', label: '3v3', sub: '3 Robots / Team · Race 15', active: 'border-[#F05A1A] bg-[#F05A1A]/20 text-white' },
                        ] as const
                      ).map((opt) => {
                        const selected = (newTournamentDraft.format ?? '2v2-cpu') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setNewTournamentDraft((prev) => ({ ...prev, format: opt.id }));
                              setNewTournamentScore(String(defaultRaceTargetForMode(opt.id)));
                              setNewTournamentBreakdownAttackers(defaultBreakdownAttackersForMode(opt.id));
                            }}
                            className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border-2 px-2 py-2.5 text-center transition-colors ${
                              selected
                                ? opt.active
                                : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-white'
                            }`}
                          >
                            <span className="font-display text-base font-extrabold">{opt.label}</span>
                            <span className="text-[9px] leading-tight opacity-85">{opt.sub}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* WIN RULE & INITIAL ROOMS */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Match Rule
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setNewTournamentRule('score')}
                          className={`flex-1 cursor-pointer rounded-xl border px-2.5 py-2 text-[11px] font-extrabold ${
                            newTournamentRule === 'score'
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                          }`}
                        >
                          First to
                        </button>
                        {newTournamentRule === 'score' && (
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newTournamentScore}
                            onChange={(e) =>
                              setNewTournamentScore(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))
                            }
                            aria-label="Target score"
                            title="Type exact target goals to win (1–99)"
                            className="w-14 rounded-xl border border-amber-400/60 bg-slate-950 px-2 py-2 text-center text-xs font-extrabold text-white outline-none focus:border-amber-300"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setNewTournamentRule('deathmatch')}
                          className={`flex-1 cursor-pointer rounded-xl border px-2.5 py-2 text-[11px] font-extrabold ${
                            newTournamentRule === 'deathmatch'
                              ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-[#fb923c]'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                          }`}
                        >
                          3:00 DM
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Match Rooms ({newTournamentRooms * 2} Teams Max)
                      </span>
                      <div className="flex items-center gap-1">
                        {[2, 4, 6, 8, 10].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => {
                              setNewTournamentRooms(cnt);
                              setNewTournamentRoomsInput(String(cnt));
                            }}
                            className={`flex-1 cursor-pointer rounded-lg border py-2 text-[11px] font-extrabold ${
                              newTournamentRooms === cnt
                                ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                                : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                        <input
                          type="text"
                          inputMode="numeric"
                          value={newTournamentRoomsInput}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
                            setNewTournamentRoomsInput(raw);
                            const n = parseInt(raw, 10);
                            setNewTournamentRooms(Number.isNaN(n) ? 0 : Math.min(32, n));
                          }}
                          aria-label="Custom number of match rooms"
                          title="Type any number of match rooms (0–32)"
                          className="w-12 rounded-lg border border-emerald-400/60 bg-slate-950 px-1.5 py-2 text-center text-xs font-extrabold text-white outline-none focus:border-emerald-300"
                        />
                      </div>
                    </div>
                  </div>

                  {/* BRACKET TYPE (Soccer Only — Placement Bracket vs Pure Single Elimination) */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Bracket Type
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950 p-1">
                      <button
                        type="button"
                        onClick={() => setNewTournamentBracketType('single-elimination')}
                        className={`cursor-pointer rounded-lg px-2.5 py-2 text-xs font-extrabold transition-colors ${
                          newTournamentBracketType === 'single-elimination'
                            ? 'border border-amber-400/60 bg-amber-500/20 text-amber-200'
                            : 'border border-transparent text-slate-400 hover:text-white'
                        }`}
                      >
                        Single Elimination
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewTournamentBracketType('placement')}
                        className={`cursor-pointer rounded-lg px-2.5 py-2 text-xs font-extrabold transition-colors ${
                          newTournamentBracketType === 'placement'
                            ? 'border border-sky-400/60 bg-sky-500/20 text-sky-200'
                            : 'border border-transparent text-slate-400 hover:text-white'
                        }`}
                      >
                        Placement Bracket
                      </button>
                    </div>
                  </div>

                  {/* REPAIR PUSH RULE (PLAYERS PUSHING TO WALL) */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Repair Push Rule (Players Pushing to Wall)
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {[1, 2, 3].map((cnt) => {
                        const chosenFmt = newTournamentDraft.format ?? '2v2-cpu';
                        const maxAllowed = maxBreakdownAttackersForMode(chosenFmt);
                        const disabled = cnt > maxAllowed;
                        const active = !disabled && Math.min(newTournamentBreakdownAttackers, maxAllowed) === cnt;
                        return (
                          <button
                            key={cnt}
                            type="button"
                            disabled={disabled}
                            onClick={() => setNewTournamentBreakdownAttackers(cnt)}
                            title={
                              disabled
                                ? `Not available in ${modeShortLabel(chosenFmt)} (max ${maxAllowed}P)`
                                : `Require ${cnt} boosting ${cnt === 1 ? 'player' : 'players'} pushing to wall for repair`
                            }
                            className={`cursor-pointer rounded-xl border py-2 text-[11px] font-extrabold transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                              active
                                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                            }`}
                          >
                            {cnt} {cnt === 1 ? 'Player' : 'Players'}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* PHONE CONTROLS POLICY (Create Modal) */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Phone Controls Policy (No PC Keyboard)
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'any', label: 'Can Change' },
                          { id: 'joystick', label: 'Joystick Only' },
                          { id: 'erovoutika', label: 'Erovoutika Only' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setNewTournamentControlPolicy(opt.id)}
                          className={`cursor-pointer rounded-xl border py-2 text-[10.5px] font-extrabold transition-colors ${
                            newTournamentControlPolicy === opt.id
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                    </>
                  )}

                  {newTournamentGameType === 'mazebot' && (
                    <div className="flex flex-col gap-3 rounded-2xl border border-cyan-400/30 bg-[#070d19]/90 p-3">
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Maze Difficulty
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {MAZE_DIFFICULTY_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setNewMazeConfig((p) => ({ ...p, difficulty: opt.id }))
                              }
                              className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border-2 px-2 py-2 text-center transition-colors ${
                                newMazeConfig.difficulty === opt.id
                                  ? 'border-cyan-400 bg-cyan-500/20 text-white'
                                  : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-white'
                              }`}
                            >
                              <span className="font-display text-sm font-extrabold">{opt.label}</span>
                              <span className="text-[9px] opacity-85">{getMazeDifficultySize(opt.id, newMazeConfig.visionMode)}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Maze Algorithm
                          </span>
                          <MazeAlgorithmPicker
                            value={newMazeConfig.algorithm}
                            onChange={(algorithm) => setNewMazeConfig((p) => ({ ...p, algorithm }))}
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Finish Placement
                          </span>
                          <MazeFinishPicker
                            value={newMazeConfig.finishPlacement}
                            onChange={(finishPlacement) =>
                              setNewMazeConfig((p) => ({ ...p, finishPlacement }))
                            }
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Shared Seed
                          </span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              maxLength={24}
                              value={newMazeConfig.seed}
                              onChange={(e) =>
                                setNewMazeConfig((p) => ({
                                  ...p,
                                  seed: e.target.value.toUpperCase(),
                                }))
                              }
                              className="min-w-0 flex-1 rounded-xl border border-amber-400/50 bg-slate-950 px-3 py-2 text-xs font-extrabold tracking-wider text-white outline-none focus:border-amber-300"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setNewMazeConfig((p) => ({ ...p, seed: generateMazeSeed() }))
                              }
                              title="Randomize seed"
                              className="inline-flex h-[34px] cursor-pointer items-center gap-1 rounded-xl border border-amber-400/45 bg-amber-500/15 px-2.5 text-[10px] font-extrabold text-amber-200 hover:bg-amber-500/25"
                            >
                              <Shuffle className="h-3.5 w-3.5" />
                              Random
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Sensor Range ({newMazeConfig.sensorRangeCm} cm)
                          </span>
                          <div className="flex items-center gap-2 pt-2">
                            <input
                              type="range"
                              min={80}
                              max={150}
                              step={5}
                              value={newMazeConfig.sensorRangeCm}
                              onChange={(e) =>
                                setNewMazeConfig((p) => ({
                                  ...p,
                                  sensorRangeCm: Number(e.target.value),
                                }))
                              }
                              aria-label="MazeBot ultrasonic sensor range in cm"
                              className="h-2 min-w-0 flex-1 cursor-pointer accent-cyan-400"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Player Slots ({resolveMazeTargetPlayers(newMazeConfig)} players must ready up)
                        </span>
                        <MazeSlotPicker
                          value={resolveMazeTargetPlayers(newMazeConfig)}
                          onChange={(targetPlayers) =>
                            setNewMazeConfig((p) => ({ ...p, targetPlayers }))
                          }
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Vision Mode
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {MAZE_VISION_OPTIONS.map((opt) => {
                            const selected = resolveMazeVisionMode(newMazeConfig) === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setNewMazeConfig((p) => ({ ...p, visionMode: opt.id }))
                                }
                                className={`w-full cursor-pointer whitespace-nowrap rounded-xl border px-2 py-2 text-[10px] font-extrabold transition-colors ${
                                  selected
                                    ? opt.id === 'blind'
                                      ? 'border-[#F05A1A] bg-[#F05A1A]/20 text-[#fb923c]'
                                      : opt.id === 'total-blackout'
                                        ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                                        : 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                                    : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Control Policy
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'any', label: 'Any' },
                              { id: 'joystick', label: 'Joystick' },
                              { id: 'erovoutika', label: 'Erovoutika' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setNewTournamentControlPolicy(opt.id)}
                              className={`cursor-pointer rounded-xl border py-2 text-[10.5px] font-extrabold transition-colors ${
                                newTournamentControlPolicy === opt.id
                                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                  : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {newTournamentGameType === 'sumo' && (
                    <div className="flex flex-col gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-amber-100">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-display text-sm font-extrabold text-white">
                          <Shield className="h-4 w-4 text-amber-300" />
                          E-Sumo 1v1 Bracket Setup
                        </span>
                        <span className="rounded-md border border-amber-400/50 bg-slate-950/70 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-300">
                          1v1 Only · 120 cm Dohyo
                        </span>
                      </div>

                      {/* Series Format (First to 2 = Bo3, First to 3 = Bo5, or Custom) */}
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                            Series Format (Ring-Outs to Win)
                          </span>
                          <div className="flex items-center gap-1.5">
                            {[
                              { label: 'Bo3 (2)', val: '2' },
                              { label: 'Bo5 (3)', val: '3' },
                            ].map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={() => {
                                  setNewTournamentRule('score');
                                  setNewTournamentScore(opt.val);
                                }}
                                className={`flex-1 cursor-pointer rounded-xl border px-2 py-2 text-[11px] font-extrabold ${
                                  newTournamentScore === opt.val
                                    ? 'border-amber-400 bg-amber-500/25 text-white'
                                    : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                            <input
                              type="text"
                              inputMode="numeric"
                              value={newTournamentScore}
                              onChange={(e) => {
                                setNewTournamentRule('score');
                                setNewTournamentScore(e.target.value.replace(/[^0-9]/g, '').slice(0, 2));
                              }}
                              aria-label="Ring-out wins target"
                              title="Ring-out wins needed to advance (1–15)"
                              className="w-12 rounded-xl border border-amber-400/60 bg-slate-950 px-2 py-2 text-center text-xs font-extrabold text-white outline-none focus:border-amber-300"
                            />
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                            Match Rooms ({newTournamentRooms * 2} Players Max)
                          </span>
                          <div className="flex items-center gap-1">
                            {[2, 4, 6, 8].map((cnt) => (
                              <button
                                key={cnt}
                                type="button"
                                onClick={() => {
                                  setNewTournamentRooms(cnt);
                                  setNewTournamentRoomsInput(String(cnt));
                                }}
                                className={`flex-1 cursor-pointer rounded-lg border py-2 text-[11px] font-extrabold ${
                                  newTournamentRooms === cnt
                                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                                    : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                                }`}
                              >
                                {cnt}
                              </button>
                            ))}
                            <input
                              type="text"
                              inputMode="numeric"
                              value={newTournamentRoomsInput}
                              onChange={(e) => {
                                const raw = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
                                setNewTournamentRoomsInput(raw);
                                const n = parseInt(raw, 10);
                                setNewTournamentRooms(Number.isNaN(n) ? 0 : Math.min(32, n));
                              }}
                              aria-label="Custom Sumo match rooms"
                              className="w-12 rounded-lg border border-emerald-400/60 bg-slate-950 px-1.5 py-2 text-center text-xs font-extrabold text-white outline-none focus:border-emerald-300"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Bracket Type (Sumo Only — Single Elimination vs Placement Bracket) */}
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                          Bracket Type
                        </span>
                        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950 p-1">
                          <button
                            type="button"
                            onClick={() => setNewTournamentBracketType('single-elimination')}
                            className={`cursor-pointer rounded-lg px-2.5 py-2 text-xs font-extrabold transition-colors ${
                              newTournamentBracketType === 'single-elimination'
                                ? 'border border-amber-400/60 bg-amber-500/20 text-amber-200'
                                : 'border border-transparent text-slate-400 hover:text-white'
                            }`}
                          >
                            Single Elimination
                          </button>
                          <button
                            type="button"
                            onClick={() => setNewTournamentBracketType('placement')}
                            className={`cursor-pointer rounded-lg px-2.5 py-2 text-xs font-extrabold transition-colors ${
                              newTournamentBracketType === 'placement'
                                ? 'border border-sky-400/60 bg-sky-500/20 text-sky-200'
                                : 'border border-transparent text-slate-400 hover:text-white'
                            }`}
                          >
                            Placement Bracket
                          </button>
                        </div>
                      </div>

                      {/* Control Policy */}
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                          Control Policy
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'any', label: 'Any' },
                              { id: 'joystick', label: 'Joystick' },
                              { id: 'erovoutika', label: 'Erovoutika' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setNewTournamentControlPolicy(opt.id)}
                              className={`cursor-pointer rounded-xl border py-2 text-[10.5px] font-extrabold transition-colors ${
                                newTournamentControlPolicy === opt.id
                                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                  : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Event Date
                    </span>
                    <input
                      type="date"
                      value={newTournamentDraft.eventDate}
                      onChange={(e) =>
                        setNewTournamentDraft((prev) => ({ ...prev, eventDate: e.target.value }))
                      }
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none [color-scheme:dark] focus:border-emerald-400"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Start Time
                      </span>
                      <input
                        type="time"
                        value={newTournamentDraft.startTime}
                        onChange={(e) =>
                          setNewTournamentDraft((prev) => ({ ...prev, startTime: e.target.value }))
                        }
                        className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none [color-scheme:dark] focus:border-emerald-400"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        End Time
                      </span>
                      <input
                        type="time"
                        value={newTournamentDraft.endTime}
                        onChange={(e) =>
                          setNewTournamentDraft((prev) => ({ ...prev, endTime: e.target.value }))
                        }
                        className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none [color-scheme:dark] focus:border-emerald-400"
                      />
                    </label>
                  </div>

                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-[11px] text-emerald-200">
                    New Tournament Preview:{' '}
                    <strong className="text-white">
                      {newTournamentDraft.eventName || `Tournament ${tournamentSlots.length + 1}`}
                    </strong>{' '}
                    · <strong className={newTournamentGameType === 'mazebot' ? 'text-cyan-300' : newTournamentGameType === 'sumo' ? 'text-amber-300' : 'text-[#fb923c]'}>
                      {getGameTypeBadgeMeta(newTournamentGameType).label}
                    </strong>{' '}
                    {newTournamentGameType === 'soccer' ? (
                      <>
                        · <strong className="text-amber-300">{modeShortLabel(newTournamentDraft.format ?? '2v2-cpu')}</strong>{' '}
                        · {newTournamentRule === 'deathmatch' ? 'Deathmatch 3:00' : `Race to ${newTournamentScore || defaultRaceTargetForMode(newTournamentDraft.format ?? '2v2-cpu')}`}{' '}
                        · Repair: {Math.min(newTournamentBreakdownAttackers, maxBreakdownAttackersForMode(newTournamentDraft.format ?? '2v2-cpu'))}P Push{' '}
                        · {newTournamentRooms} Rooms ({newTournamentRooms * 2} Teams) ·{' '}
                      </>
                    ) : newTournamentGameType === 'mazebot' ? (
                      <>
                        · <strong className="text-cyan-300">{getMazeDifficultyLabel(newMazeConfig.difficulty, newMazeConfig.visionMode)}</strong>{' '}
                        · {getMazeAlgorithmLabel(newMazeConfig.algorithm)}{' '}
                        · {getMazeVisionLabel(newMazeConfig.visionMode)}{' '}
                        · Seed {newMazeConfig.seed || 'AUTO'}{' '}
                        · {resolveMazeTargetPlayers(newMazeConfig)} Player Slots ·{' '}
                      </>
                    ) : (
                      <>
                        · <strong className="text-amber-300">1v1 Dohyo</strong>{' '}
                        · First to {newTournamentScore || '2'}{' '}
                        · {newTournamentRooms} Rooms ({newTournamentRooms * 2} Players) ·{' '}
                      </>
                    )}
                    {formatEventDate(newTournamentDraft.eventDate)} ·{' '}
                    {formatScheduleWindow(newTournamentDraft.startTime, newTournamentDraft.endTime)}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSwitcherTab('switch')}
                      className="cursor-pointer rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 font-bold text-slate-300 hover:bg-slate-800"
                    >
                      Back to List
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateNewTournament}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2 font-display text-xs font-extrabold text-slate-950 shadow-lg hover:bg-emerald-400"
                    >
                      <Plus className="h-4 w-4" />
                      Create &amp; Open Tournament
                    </button>
                  </div>
                </div>
              ) : (() => {
                const getSlotGame = (s: SavedTournamentSlot): TournamentGameType =>
                  s.gameType ?? s.eventMeta.gameType ?? 'soccer';
                const isSlotFinished = (s: SavedTournamentSlot): boolean =>
                  s.tournamentStatus === 'FINISHED' || Boolean(s.championName);

                const scopedAllSlots = IS_SOCCER_ONLY
                  ? tournamentSlots.filter((s) => getSlotGame(s) === 'soccer')
                  : tournamentSlots;
                const soccerCount = scopedAllSlots.filter((s) => getSlotGame(s) === 'soccer').length;
                const mazeCount = scopedAllSlots.filter((s) => getSlotGame(s) === 'mazebot').length;
                const sumoCount = scopedAllSlots.filter((s) => getSlotGame(s) === 'sumo').length;

                const gameScopedSlots =
                  IS_SOCCER_ONLY || switcherGameFilter === 'all'
                    ? scopedAllSlots
                    : scopedAllSlots.filter((s) => getSlotGame(s) === switcherGameFilter);

                const uniqueDates = Array.from(
                  new Set(gameScopedSlots.map((s) => s.eventMeta.eventDate)),
                ).sort((a, b) => b.localeCompare(a));

                const dateScopedSlots =
                  switcherDateFilter === 'all'
                    ? gameScopedSlots
                    : gameScopedSlots.filter((s) => s.eventMeta.eventDate === switcherDateFilter);

                const activeCountInScope = dateScopedSlots.filter((s) => !isSlotFinished(s)).length;
                const finishedCountInScope = dateScopedSlots.filter((s) => isSlotFinished(s)).length;

                const filteredSlots =
                  switcherStatusFilter === 'active'
                    ? dateScopedSlots.filter((s) => !isSlotFinished(s))
                    : switcherStatusFilter === 'finished'
                      ? dateScopedSlots.filter((s) => isSlotFinished(s))
                      : dateScopedSlots;

                const ongoingSlots = filteredSlots.filter((s) => !isSlotFinished(s));
                const finishedSlots = filteredSlots.filter((s) => isSlotFinished(s));

                const selectedSlot =
                  filteredSlots.find((s) => s.id === selectedSwitcherSlotId) ??
                  filteredSlots.find((s) => s.id === activeSlotId) ??
                  filteredSlots[0] ??
                  null;

                const openCreateForDiscipline = (gt: TournamentGameType) => {
                  setNewTournamentGameType(gt);
                  if (gt === 'sumo') {
                    setNewTournamentDraft((prev) => ({ ...prev, format: '2p-1v1' }));
                    setNewTournamentRule('score');
                    setNewTournamentScore('2');
                    setNewTournamentRooms(4);
                    setNewTournamentRoomsInput('4');
                  }
                  setCreateModalStep('setup');
                  setSwitcherTab('create');
                };

                const disciplineTabs: Array<{
                  id: 'all' | TournamentGameType;
                  label: string;
                  count: number;
                  activeClasses: string;
                  badgeClasses: string;
                }> = [
                  {
                    id: 'all',
                    label: 'All Games',
                    count: tournamentSlots.length,
                    activeClasses: 'border-amber-400/75 bg-amber-500/15 text-amber-200',
                    badgeClasses: 'bg-amber-400/20 text-amber-200',
                  },
                  {
                    id: 'soccer',
                    label: 'Soccer',
                    count: soccerCount,
                    activeClasses: 'border-[#F05A1A] bg-[#F05A1A]/15 text-orange-200',
                    badgeClasses: 'bg-[#F05A1A]/25 text-orange-200',
                  },
                  {
                    id: 'mazebot',
                    label: 'MazeBot',
                    count: mazeCount,
                    activeClasses: 'border-cyan-400 bg-cyan-500/15 text-cyan-200',
                    badgeClasses: 'bg-cyan-500/25 text-cyan-200',
                  },
                  {
                    id: 'sumo',
                    label: 'Sumo',
                    count: sumoCount,
                    activeClasses: 'border-red-500 bg-red-500/15 text-red-200',
                    badgeClasses: 'bg-red-500/25 text-red-200',
                  },
                ];

                const renderSlotRow = (slot: SavedTournamentSlot) => {
                  const isActive = slot.id === activeSlotId;
                  const isSelected = selectedSlot?.id === slot.id;
                  const isFinished = isSlotFinished(slot);
                  const slotGameType = getSlotGame(slot);
                  const accentBorder =
                    slotGameType === 'mazebot'
                      ? 'border-cyan-400/80 bg-cyan-500/10'
                      : slotGameType === 'sumo'
                        ? 'border-red-500/80 bg-red-500/10'
                        : 'border-[#F05A1A]/80 bg-[#F05A1A]/10';
                  const iconBox =
                    slotGameType === 'mazebot'
                      ? 'border-cyan-400/35 bg-cyan-500/15 text-cyan-300'
                      : slotGameType === 'sumo'
                        ? 'border-red-500/35 bg-red-500/15 text-red-400'
                        : 'border-[#F05A1A]/35 bg-[#F05A1A]/15 text-[#F05A1A]';

                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setSelectedSwitcherSlotId(slot.id)}
                      onDoubleClick={() => {
                        if (!isActive) handleSwitchTournament(slot.id);
                      }}
                      className={`group flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left transition-[transform,background-color,border-color] duration-150 hover:-translate-y-[1px] ${
                        isSelected
                          ? accentBorder
                          : 'border-slate-800/90 bg-slate-950/75 hover:border-slate-700 hover:bg-slate-900/80'
                      }`}
                    >
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${iconBox}`}
                      >
                        <DisciplineEmblem discipline={slotGameType} className="h-5 w-5" />
                      </span>

                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-display text-sm font-extrabold text-white">
                            {slot.eventMeta.eventName}
                          </span>
                          {isActive && (
                            <span className="rounded-full bg-amber-400 px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-slate-950">
                              Active
                            </span>
                          )}
                          {isFinished ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[9px] font-extrabold text-emerald-200">
                              <Crown className="h-2.5 w-2.5 text-amber-300" />
                              FINISHED
                            </span>
                          ) : slot.tournamentStatus === 'STARTED' ? (
                            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[9px] font-extrabold text-emerald-300">
                              LIVE
                            </span>
                          ) : slot.tournamentStatus === 'PAUSED' ? (
                            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[9px] font-extrabold text-amber-300">
                              PAUSED
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[9px] font-bold text-slate-300">
                              STANDBY
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-slate-400">
                          <span className="text-slate-300">
                            {formatEventDate(slot.eventMeta.eventDate)}
                          </span>
                          <span>·</span>
                          <span>
                            {slotGameType === 'mazebot'
                              ? `${resolveMazeTargetPlayers(slot.mazeConfig ?? slot.eventMeta.mazeConfig)} Slots`
                              : slotGameType === 'sumo'
                                ? `1v1 Dohyo · ${slot.seedRooms.length}R`
                                : `${slot.seedRooms.length} Room${slot.seedRooms.length === 1 ? '' : 's'}`}
                          </span>
                          {isFinished && slot.championName && (
                            <>
                              <span>·</span>
                              <span className="truncate font-bold text-amber-300">
                                {slot.championName}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <ChevronRight
                        className={`h-4 w-4 shrink-0 transition-transform ${
                          isSelected
                            ? 'translate-x-0.5 text-white'
                            : 'text-slate-600 group-hover:text-slate-300'
                        }`}
                      />
                    </button>
                  );
                };

                const selGameType = selectedSlot ? getSlotGame(selectedSlot) : 'soccer';
                const selFinished = selectedSlot ? isSlotFinished(selectedSlot) : false;
                const selActive = selectedSlot?.id === activeSlotId;
                const selAccentBar =
                  selGameType === 'mazebot'
                    ? 'bg-cyan-400'
                    : selGameType === 'sumo'
                      ? 'bg-red-500'
                      : 'bg-[#F05A1A]';
                const selBadgeClass =
                  selGameType === 'mazebot'
                    ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                    : selGameType === 'sumo'
                      ? 'border-red-500/40 bg-red-500/15 text-red-200'
                      : 'border-[#F05A1A]/40 bg-[#F05A1A]/15 text-orange-200';
                const selGameLabel =
                  selGameType === 'mazebot'
                    ? 'Ero-MazeBot'
                    : selGameType === 'sumo'
                      ? 'E-Sumo 1v1'
                      : 'E-Robot Soccer';

                return (
                  <div className="flex min-h-0 flex-1 flex-col gap-2.5">
                    {/* Top Discipline Selection Bar (hidden in Soccer-only Cloudflare release) */}
                    {!IS_SOCCER_ONLY && (
                    <div className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4">
                      {disciplineTabs.map((tab) => {
                        const active = switcherGameFilter === tab.id;
                        return (
                          <button
                            key={`sw-game-${tab.id}`}
                            type="button"
                            onClick={() => {
                              setSwitcherGameFilter(tab.id);
                              setSwitcherDateFilter('all');
                            }}
                            className={`flex cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 font-mono text-xs font-extrabold transition-[transform,background-color,border-color] duration-150 hover:-translate-y-[1px] ${
                              active
                                ? tab.activeClasses
                                : 'border-slate-800 bg-slate-950/80 text-slate-300 hover:border-slate-700 hover:text-white'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              {tab.id === 'all' ? (
                                <Trophy className="h-4 w-4 shrink-0 text-amber-400" />
                              ) : (
                                <DisciplineEmblem discipline={tab.id} className="h-4 w-4 shrink-0" />
                              )}
                              <span className="truncate">{tab.label}</span>
                            </span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                                active ? tab.badgeClasses : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {tab.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    )}

                    {/* Sub-Filter Bar: Status (All / Active / Finished) + Date Filter */}
                    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800/90 bg-slate-950/75 px-3 py-2 font-mono text-[11px]">
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            { id: 'all', label: `All (${dateScopedSlots.length})` },
                            { id: 'active', label: `Active (${activeCountInScope})` },
                            { id: 'finished', label: `Finished (${finishedCountInScope})` },
                          ] as const
                        ).map((st) => (
                          <button
                            key={`sw-st-${st.id}`}
                            type="button"
                            onClick={() => setSwitcherStatusFilter(st.id)}
                            className={`cursor-pointer rounded-lg px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                              switcherStatusFilter === st.id
                                ? st.id === 'finished'
                                  ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50'
                                  : 'bg-white/10 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-slate-400">
                          <Calendar className="h-3.5 w-3.5 text-amber-400" />
                          <select
                            aria-label="Filter tournaments by date"
                            value={switcherDateFilter}
                            onChange={(e) => setSwitcherDateFilter(e.target.value)}
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10.5px] font-bold text-white outline-none focus:border-amber-400"
                          >
                            <option value="all">All Dates</option>
                            {uniqueDates.map((d) => (
                              <option key={`sw-date-${d}`} value={d}>
                                {formatEventDate(d)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>

                    {/* 2-Column Master-Detail: Scrollable Tournament List (Left) + Tournament Info & Actions (Right) */}
                    {filteredSlots.length === 0 ? (
                      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-800 bg-slate-950/60 px-6 py-10 text-center">
                        <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-700 bg-slate-900 text-slate-300">
                          {switcherGameFilter === 'all' ? (
                            <Trophy className="h-6 w-6 text-amber-400" />
                          ) : (
                            <DisciplineEmblem discipline={switcherGameFilter} className="h-6 w-6" />
                          )}
                        </span>
                        <div className="flex flex-col gap-1">
                          <h4 className="font-display text-base font-extrabold text-white">
                            No {switcherStatusFilter === 'finished' ? 'finished ' : ''}
                            {switcherGameFilter === 'all'
                              ? 'tournaments'
                              : switcherGameFilter === 'mazebot'
                                ? 'MazeBot tournaments'
                                : switcherGameFilter === 'sumo'
                                  ? 'E-Sumo tournaments'
                                  : 'Soccer tournaments'}{' '}
                            found
                          </h4>
                          <p className="font-mono text-xs text-slate-400">
                            Create a new tournament or switch filters above.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            switcherGameFilter === 'all'
                              ? handleOpenCreateTournament()
                              : openCreateForDiscipline(switcherGameFilter)
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 font-mono text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400"
                        >
                          <Plus className="h-4 w-4" />
                          New{' '}
                          {switcherGameFilter === 'all'
                            ? 'Tournament'
                            : switcherGameFilter === 'mazebot'
                              ? 'MazeBot Tournament'
                              : switcherGameFilter === 'sumo'
                                ? 'E-Sumo Tournament'
                                : 'Soccer Tournament'}
                        </button>
                      </div>
                    ) : (
                      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3.5 lg:grid-cols-12">
                        {/* Left Column: Active & Finished Tournament Lists */}
                        <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto pr-1 lg:col-span-7">
                          {ongoingSlots.length > 0 && (
                            <div className="flex flex-col gap-2">
                              {finishedSlots.length > 0 && (
                                <span className="px-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                                  Active &amp; Standby ({ongoingSlots.length})
                                </span>
                              )}
                              {ongoingSlots.map(renderSlotRow)}
                            </div>
                          )}

                          {finishedSlots.length > 0 && (
                            <div className="flex flex-col gap-2">
                              <span className="inline-flex items-center gap-1.5 px-1 pt-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                                <Crown className="h-3 w-3 text-amber-300" />
                                Finished Tournaments ({finishedSlots.length})
                              </span>
                              {finishedSlots.map(renderSlotRow)}
                            </div>
                          )}
                        </div>

                        {/* Right Column: Selected Tournament Info & Quick Actions */}
                        {selectedSlot && (
                          <div className="relative flex min-h-0 flex-col justify-between gap-2.5 overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0e182c] p-3.5 lg:col-span-5">
                            <span
                              className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] ${selAccentBar}`}
                              aria-hidden="true"
                            />
                            <div className="flex flex-col gap-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider ${selBadgeClass}`}
                                >
                                  <DisciplineEmblem discipline={selGameType} className="h-3.5 w-3.5" />
                                  {selGameLabel}
                                </span>
                                {selActive && (
                                  <span className="rounded-full bg-amber-400 px-2.5 py-0.5 font-mono text-[9.5px] font-extrabold uppercase text-slate-950">
                                    Currently Open
                                  </span>
                                )}
                              </div>

                              <h3 className="font-display text-lg font-extrabold leading-tight text-white">
                                {selectedSlot.eventMeta.eventName}
                              </h3>

                              {selFinished && (
                                <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-2">
                                  <Crown className="h-4 w-4 shrink-0 text-amber-300" />
                                  <div className="min-w-0">
                                    <div className="font-mono text-[9px] font-extrabold uppercase tracking-wider text-emerald-300">
                                      Finished Tournament · Champion
                                    </div>
                                    <div className="truncate font-display text-sm font-extrabold text-white">
                                      {selectedSlot.championName || 'Completed'}
                                    </div>
                                  </div>
                                </div>
                              )}

                              <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl border border-slate-800/90 bg-slate-950/70 p-2.5 font-mono text-[10.5px]">
                                <div className="flex flex-col gap-0.5">
                                  <span className="text-[9px] uppercase text-slate-500">Date</span>
                                  <span className="font-bold text-slate-100">
                                    {formatEventDate(selectedSlot.eventMeta.eventDate)}
                                  </span>
                                </div>
                                <div className="flex flex-col gap-0.5">
                                  <span className="text-[9px] uppercase text-slate-500">Schedule</span>
                                  <span className="font-bold text-sky-300">
                                    {formatScheduleWindow(
                                      selectedSlot.eventMeta.startTime,
                                      selectedSlot.eventMeta.endTime,
                                    )}
                                  </span>
                                </div>
                                <div className="flex flex-col gap-0.5">
                                  <span className="text-[9px] uppercase text-slate-500">Format</span>
                                  <span className="font-bold text-slate-100">
                                    {selGameType === 'mazebot'
                                      ? `${getMazeDifficultyLabel((selectedSlot.mazeConfig ?? selectedSlot.eventMeta.mazeConfig)?.difficulty ?? 'medium', (selectedSlot.mazeConfig ?? selectedSlot.eventMeta.mazeConfig)?.visionMode)} · ${resolveMazeTargetPlayers(selectedSlot.mazeConfig ?? selectedSlot.eventMeta.mazeConfig)} Slots`
                                      : selGameType === 'sumo'
                                        ? `1v1 Dohyo · ${selectedSlot.seedRooms.length}R`
                                        : `${selectedSlot.seedRooms.length} Room${selectedSlot.seedRooms.length === 1 ? '' : 's'}`}
                                  </span>
                                </div>
                                <div className="flex flex-col gap-0.5">
                                  <span className="text-[9px] uppercase text-slate-500">Joining</span>
                                  <span
                                    className={`inline-flex items-center gap-1 font-bold ${
                                      selectedSlot.tournamentLocked
                                        ? 'text-rose-300'
                                        : 'text-emerald-300'
                                    }`}
                                  >
                                    {selectedSlot.tournamentLocked ? (
                                      <>
                                        <Lock className="h-3 w-3" />
                                        Locked
                                      </>
                                    ) : (
                                      <>
                                        <Unlock className="h-3 w-3" />
                                        Open Lobby
                                      </>
                                    )}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-col gap-1.5 font-mono text-[11px]">
                              {!selActive ? (
                                <button
                                  type="button"
                                  onClick={() => handleSwitchTournament(selectedSlot.id)}
                                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 font-display text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400"
                                >
                                  Open Tournament →
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setSwitcherModalOpen(false)}
                                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 font-display text-xs font-extrabold text-amber-200 transition-colors hover:bg-amber-500/25"
                                >
                                  Return to Active Workspace
                                </button>
                              )}

                              {selFinished && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSwitcherModalOpen(false);
                                    handleOpenSlotExport(selectedSlot);
                                  }}
                                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 py-2 font-bold text-amber-200 transition-colors hover:bg-amber-500/25"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  Export Results (PDF / Excel)
                                </button>
                              )}

                              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleToggleSlotLock(selectedSlot)}
                                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900/90 px-2 py-2 font-bold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800"
                                >
                                  {selectedSlot.tournamentLocked ? (
                                    <>
                                      <Unlock className="h-3 w-3 text-emerald-400" />
                                      Unlock
                                    </>
                                  ) : (
                                    <>
                                      <Lock className="h-3 w-3 text-rose-400" />
                                      Lock
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!selActive) handleSwitchTournament(selectedSlot.id);
                                    setSwitcherModalOpen(false);
                                    handleOpenEditTournament(selectedSlot);
                                  }}
                                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900/90 px-2 py-2 font-bold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800"
                                >
                                  <Pencil className="h-3 w-3 text-sky-400" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTournamentSlot(selectedSlot)}
                                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-2 py-2 font-bold text-rose-300 transition-colors hover:border-rose-500/60 hover:bg-rose-500/20"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Delete
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
      {/* OFFICIAL TOURNAMENT RESULTS & EXPORT MODAL (PDF · EXCEL · DOCS) */}
      {exportReportModalData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-report-title"
          onClick={() => setExportReportModalData(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040812]/85 p-3 backdrop-blur-md sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90dvh] w-full max-w-4xl flex-col gap-4 overflow-hidden rounded-2xl border border-[#F59E0B]/40 bg-[#0b1324] p-5 text-[#f1f5fb] shadow-[0_28px_64px_-20px_rgba(0,0,0,0.9)]"
          >
            <span
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F59E0B]"
              aria-hidden="true"
            />

            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Official Tournament Results &amp; Export</span>
                </div>
                <h2
                  id="export-report-title"
                  className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em] text-white"
                >
                  {exportReportModalData.eventName}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11.5px] text-[#9eb0c9]">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-[#F59E0B]" />
                    {exportReportModalData.eventDateLabel}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#0EA5E9]" />
                    {exportReportModalData.scheduleLabel}
                  </span>
                  <span>· Generated {exportReportModalData.generatedAtLabel}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setExportReportModalData(null)}
                aria-label="Close Official Results Modal"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/[0.24] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Export Action Bar (PDF · Excel · Docs) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#070d19] p-3">
              <div className="font-mono text-[11px] font-semibold text-[#9eb0c9]">
                Export complete standings, points, total goals &amp; match log:
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportTournamentPdf(exportReportModalData)}
                  title="Open print-ready Official Tournament Report and save as PDF"
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#D94A10] px-3.5 font-mono text-[11.5px] font-extrabold uppercase tracking-wider text-white transition-colors hover:bg-[#F05A1A] active:scale-95"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Export PDF
                </button>
                <button
                  type="button"
                  onClick={() => exportTournamentExcel(exportReportModalData)}
                  title="Download 2-sheet Microsoft Excel workbook (.xls) with Standings & Match Results"
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 font-mono text-[11.5px] font-extrabold uppercase tracking-wider text-white transition-colors hover:bg-[#10B981] active:scale-95"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Export Excel
                </button>
                <button
                  type="button"
                  onClick={() => exportTournamentDoc(exportReportModalData)}
                  title="Download formatted Word / Google Docs report (.doc)"
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#0284C7] px-3.5 font-mono text-[11.5px] font-extrabold uppercase tracking-wider text-white transition-colors hover:bg-[#0EA5E9] active:scale-95"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Export Docs
                </button>
              </div>
            </div>

            {/* 4-Card Summary KPI Strip */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-[#F59E0B]/30 bg-[#070d19] px-3.5 py-2.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9eb0c9]">
                  Champion
                </div>
                <div className="mt-0.5 truncate font-display text-[17px] font-bold text-[#fcd34d]">
                  {exportReportModalData.championName}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#070d19] px-3.5 py-2.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9eb0c9]">
                  Teams / Players
                </div>
                <div className="mt-0.5 font-display text-[17px] font-bold tabular-nums text-white">
                  {exportReportModalData.totalTeams}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#070d19] px-3.5 py-2.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9eb0c9]">
                  Matches Played
                </div>
                <div className="mt-0.5 font-display text-[17px] font-bold tabular-nums text-[#38bdf8]">
                  {exportReportModalData.matchesPlayed} / {exportReportModalData.totalMatches}
                </div>
              </div>
              <div className="rounded-xl border border-[#10B981]/30 bg-[#070d19] px-3.5 py-2.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9eb0c9]">
                  Total Goals
                </div>
                <div className="mt-0.5 font-display text-[17px] font-bold tabular-nums text-[#6ee7b7]">
                  {exportReportModalData.totalGoals}
                </div>
              </div>
            </div>

            {/* View Switcher: Standings vs Match Log */}
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#070d19] p-0.5 font-mono text-[11px]">
                <button
                  type="button"
                  onClick={() => setExportModalTab('standings')}
                  className={`cursor-pointer rounded-md px-3 py-1 font-bold transition-colors ${
                    exportModalTab === 'standings'
                      ? 'bg-[#F59E0B] text-slate-950'
                      : 'text-[#9eb0c9] hover:text-white'
                  }`}
                >
                  Official Standings ({exportReportModalData.standings.length})
                </button>
                <button
                  type="button"
                  onClick={() => setExportModalTab('matches')}
                  className={`cursor-pointer rounded-md px-3 py-1 font-bold transition-colors ${
                    exportModalTab === 'matches'
                      ? 'bg-[#F59E0B] text-slate-950'
                      : 'text-[#9eb0c9] hover:text-white'
                  }`}
                >
                  Match Results ({exportReportModalData.matches.length})
                </button>
              </div>
              <span className="font-mono text-[10.5px] text-[#7e93b0]">
                Points = 3 pts / win · GF = Goals For · GA = Goals Against · GD = Goal Diff
              </span>
            </div>

            {/* Table Area */}
            <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-white/[0.08] bg-[#070d19]">
              {exportModalTab === 'standings' ? (
                <table className="w-full border-collapse text-left font-mono text-[12px] tabular-nums">
                  <thead className="sticky top-0 bg-[#0d172b] text-[10px] uppercase tracking-wider text-[#8da2bf]">
                    <tr className="border-b border-white/[0.08]">
                      <th className="px-3 py-2.5 text-center">#</th>
                      <th className="px-3 py-2.5">Team / Player</th>
                      <th className="px-2.5 py-2.5 text-center" title="Matches Played">P</th>
                      <th className="px-2.5 py-2.5 text-center" title="Wins">W</th>
                      <th className="px-2.5 py-2.5 text-center" title="Losses">L</th>
                      <th className="px-2.5 py-2.5 text-center text-[#fcd34d]" title="Tournament Points (3 per Win)">PTS</th>
                      <th className="px-2.5 py-2.5 text-center" title="Goals For (Total Goals Scored)">GF</th>
                      <th className="px-2.5 py-2.5 text-center" title="Goals Against">GA</th>
                      <th className="px-2.5 py-2.5 text-center" title="Goal Difference">GD</th>
                      <th className="px-2.5 py-2.5 text-center" title="Win Rate Percentage">WIN %</th>
                      <th className="px-3 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exportReportModalData.standings.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="px-4 py-8 text-center text-[#7e93b0]">
                          No standings recorded yet.
                        </td>
                      </tr>
                    ) : (
                      exportReportModalData.standings.map((s) => (
                        <tr
                          key={`exp-row-${s.teamName}`}
                          className="border-b border-white/[0.05] last:border-b-0 hover:bg-white/[0.02]"
                        >
                          <td className="px-3 py-2.5 text-center font-bold text-[#9eb0c9]">
                            {s.rank}
                          </td>
                          <td className="px-3 py-2.5 font-bold text-white">{s.teamName}</td>
                          <td className="px-2.5 py-2.5 text-center text-[#cbd5e1]">{s.played}</td>
                          <td className="px-2.5 py-2.5 text-center font-bold text-[#6ee7b7]">
                            {s.wins}
                          </td>
                          <td className="px-2.5 py-2.5 text-center text-rose-300">{s.losses}</td>
                          <td className="px-2.5 py-2.5 text-center font-extrabold text-[#fcd34d]">
                            {s.points}
                          </td>
                          <td className="px-2.5 py-2.5 text-center text-white">{s.goalsFor}</td>
                          <td className="px-2.5 py-2.5 text-center text-[#9eb0c9]">
                            {s.goalsAgainst}
                          </td>
                          <td
                            className={`px-2.5 py-2.5 text-center font-bold ${
                              s.goalDiff > 0
                                ? 'text-[#6ee7b7]'
                                : s.goalDiff < 0
                                  ? 'text-rose-300'
                                  : 'text-[#9eb0c9]'
                            }`}
                          >
                            {s.goalDiff > 0 ? `+${s.goalDiff}` : s.goalDiff}
                          </td>
                          <td className="px-2.5 py-2.5 text-center text-[#cbd5e1]">
                            {s.winRatePct}%
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <span
                              className={`inline-flex rounded px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                s.status === 'CHAMPION'
                                  ? 'bg-[#F59E0B]/20 text-[#fcd34d]'
                                  : s.status === 'FINALIST'
                                    ? 'bg-[#0EA5E9]/20 text-[#7dd3fc]'
                                    : s.status === 'ACTIVE'
                                      ? 'bg-[#10B981]/20 text-[#6ee7b7]'
                                      : 'bg-white/[0.06] text-[#9eb0c9]'
                              }`}
                            >
                              {s.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full border-collapse text-left font-mono text-[12px] tabular-nums">
                  <thead className="sticky top-0 bg-[#0d172b] text-[10px] uppercase tracking-wider text-[#8da2bf]">
                    <tr className="border-b border-white/[0.08]">
                      <th className="px-3 py-2.5">Round</th>
                      <th className="px-3 py-2.5">Match</th>
                      <th className="px-2.5 py-2.5 text-center">Format</th>
                      <th className="px-3 py-2.5">Matchup</th>
                      <th className="px-3 py-2.5 text-center">Score</th>
                      <th className="px-3 py-2.5 text-right">Winner</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exportReportModalData.matches.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[#7e93b0]">
                          No matches recorded yet.
                        </td>
                      </tr>
                    ) : (
                      exportReportModalData.matches.map((m, i) => (
                        <tr
                          key={`exp-m-${i}`}
                          className="border-b border-white/[0.05] last:border-b-0 hover:bg-white/[0.02]"
                        >
                          <td className="px-3 py-2.5 text-[#9eb0c9]">{m.roundTitle}</td>
                          <td className="px-3 py-2.5 font-bold text-white">{m.label}</td>
                          <td className="px-2.5 py-2.5 text-center text-[#38bdf8]">
                            {m.formatLabel}
                          </td>
                          <td className="px-3 py-2.5 text-[#dce7f7]">
                            {m.homeTeam} <span className="text-[#64748b]">vs</span> {m.awayTeam}
                          </td>
                          <td className="px-3 py-2.5 text-center font-extrabold text-white">
                            {m.scoreHome} - {m.scoreAway}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-[#6ee7b7]">
                            {m.winnerName}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
      {/* MANAGEMENT GAME SETTINGS MODAL (Clean sticky-header control center) */}
      {gameSettingsOpen && (() => {
        const autoPlacersTarget = computeAutoTopPlacers(seedRooms, bracket);
        const joinedCount = countJoinedTournamentTeams(seedRooms, bracket);
        const presetPlacers = [2, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32];
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="game-settings-title"
            onClick={() => setGameSettingsOpen(false)}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0b1324] text-slate-100 shadow-2xl"
            >
              {/* Sticky Header */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.12] bg-[#070d19] text-amber-300">
                    <SlidersHorizontal className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 id="game-settings-title" className="truncate font-display text-lg font-bold text-white">
                      Game Settings
                    </h2>
                    <p className="truncate font-mono text-[11px] text-slate-400">
                      {eventMeta.eventName} · {modeShortLabel(lockedTournamentFormat)} · {joinedCount} team{joinedCount === 1 ? '' : 's'} joined
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGameSettingsOpen(false)}
                  aria-label="Close Game Settings"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-[#070d19] text-slate-300 transition-colors hover:border-white/[0.25] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 space-y-3 overflow-y-auto px-5 py-3.5">
                {/* Section 1 — Tournament Controls */}
                <section className="space-y-2 rounded-xl border border-white/[0.08] bg-[#070d19] p-3.5">
                  <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Tournament Controls
                  </span>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      disabled={!(tournamentCreated && tournamentSlots.length > 0)}
                      onClick={() => {
                        setGameSettingsOpen(false);
                        handleOpenEditTournament();
                      }}
                      className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-400/40 bg-sky-500/12 px-3 font-mono text-xs font-bold text-sky-200 transition-colors hover:bg-sky-500/22 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Pencil className="h-3.5 w-3.5 shrink-0" />
                      <span>Edit Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={requestToggleTournamentLock}
                      className={`inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 font-mono text-xs font-bold transition-colors ${
                        tournamentLocked
                          ? 'border-rose-500/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                          : 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/22'
                      }`}
                    >
                      {tournamentLocked ? (
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{tournamentLocked ? 'Registration: Locked' : 'Registration: Open'}</span>
                    </button>
                    {tournamentStatus === 'FINISHED' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setGameSettingsOpen(false);
                          handleOpenCurrentExport();
                        }}
                        className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#D94A10] px-3 font-mono text-xs font-bold text-white transition-colors hover:bg-[#F05A1A]"
                      >
                        <Download className="h-3.5 w-3.5 shrink-0" />
                        <span>Export Results</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setGameSettingsOpen(false);
                          handleFinishTournament();
                        }}
                        className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-500/45 bg-rose-500/12 px-3 font-mono text-xs font-bold text-rose-200 transition-colors hover:bg-rose-500/22"
                      >
                        <Flag className="h-3.5 w-3.5 shrink-0" />
                        <span>Finish &amp; Archive</span>
                      </button>
                    )}
                  </div>
                  {tournamentStatus === 'PAUSED' && (
                    <button
                      type="button"
                      onClick={() => {
                        setGameSettingsOpen(false);
                        handleRestartTournament();
                      }}
                      className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-400/50 bg-amber-500/12 px-3 font-mono text-xs font-bold text-amber-200 transition-colors hover:bg-amber-500/22"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                      <span>Restart Matches (0–0)</span>
                    </button>
                  )}
                </section>

                {/* Section 2 — Match & Placement Rules */}
                <section className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#070d19] p-3.5 font-mono text-xs">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Match &amp; Placement Rules
                  </span>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {/* Win Condition */}
                    <div className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-[#0b1324] p-3">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Win Condition
                      </span>
                      <div className="flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#070d19] p-1">
                        <button
                          type="button"
                          onClick={() => {
                            const n = Math.max(
                              1,
                              Math.min(
                                99,
                                parseInt(globalScoreInput, 10) ||
                                  defaultRaceTargetForMode(lockedTournamentFormat),
                              ),
                            );
                            requestGlobalWinRuleChange(n);
                          }}
                          className={`h-full flex-1 cursor-pointer whitespace-nowrap rounded-md px-2 text-[11px] font-bold transition-colors ${
                            targetScoreState !== null
                              ? 'bg-[#F59E0B] text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          First to
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={globalScoreInput}
                          onChange={(e) =>
                            setGlobalScoreInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))
                          }
                          onBlur={() => {
                            const parsed = parseInt(globalScoreInput, 10);
                            if (!Number.isNaN(parsed) && parsed >= 1 && parsed !== targetScoreState) {
                              requestGlobalWinRuleChange(Math.min(99, parsed));
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const parsed = parseInt(globalScoreInput, 10);
                              if (!Number.isNaN(parsed) && parsed >= 1) {
                                requestGlobalWinRuleChange(Math.min(99, parsed));
                              }
                            }
                          }}
                          className="h-7 w-11 shrink-0 rounded-md border border-white/[0.12] bg-[#0b1324] text-center font-mono text-xs font-extrabold text-[#fcd34d] outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          onClick={() => requestGlobalWinRuleChange(null)}
                          className={`h-full flex-1 cursor-pointer whitespace-nowrap rounded-md px-2 text-[11px] font-bold transition-colors ${
                            targetScoreState === null
                              ? 'bg-[#D94A10] text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          DM 3:00
                        </button>
                      </div>
                      <span className="text-[10px] text-slate-500">
                        {targetScoreState === null
                          ? 'Deathmatch 3:00 timer'
                          : activeGameType === 'sumo'
                            ? `First to ${targetScoreState} ring-out rounds`
                            : `First team to ${targetScoreState} goals`}
                      </span>
                    </div>

                    {/* Bracket Type & Placement Matches (Strictly Soccer & Sumo — never MazeBot) */}
                    {(activeGameType === 'soccer' || activeGameType === 'sumo') && (
                    <div className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-[#0b1324] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          <Award className="h-3 w-3 text-amber-400" />
                          Bracket Type
                        </span>
                        {topPlacersCount > 2 && (
                          <button
                            type="button"
                            onClick={() => applyTopPlacersCount(Math.max(3, autoPlacersTarget), { autoMode: true })}
                            className={`inline-flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border px-2 text-[10px] font-bold transition-colors ${
                              placersAutoMode
                                ? 'border-emerald-400/55 bg-emerald-500/18 text-emerald-200'
                                : 'border-white/[0.12] bg-[#070d19] text-slate-400 hover:text-white'
                            }`}
                          >
                            Auto ({Math.max(3, autoPlacersTarget)})
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/[0.08] bg-[#070d19] p-0.5">
                        <button
                          type="button"
                          onClick={() => requestTopPlacersChange(2)}
                          className={`h-7 cursor-pointer rounded-md px-2 text-[10px] font-extrabold transition-colors ${
                            topPlacersCount <= 2
                              ? 'border border-amber-400/60 bg-amber-500/20 text-amber-200'
                              : 'border border-transparent text-slate-400 hover:text-white'
                          }`}
                        >
                          Single Elim
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            applyTopPlacersCount(Math.max(3, autoPlacersTarget), { autoMode: true })
                          }
                          className={`h-7 cursor-pointer rounded-md px-2 text-[10px] font-extrabold transition-colors ${
                            topPlacersCount > 2
                              ? 'border border-sky-400/60 bg-sky-500/20 text-sky-200'
                              : 'border border-transparent text-slate-400 hover:text-white'
                          }`}
                        >
                          Placement
                        </button>
                      </div>
                      {topPlacersCount <= 2 ? (
                        <span className="text-[10px] text-amber-300/90">
                          Pure knockout — 1 loss = eliminated (no consolation matches)
                        </span>
                      ) : (
                        <>
                          <div className="flex h-9 items-center gap-1.5">
                            <select
                              value={
                                presetPlacers.includes(topPlacersCount) ? topPlacersCount : 'custom'
                              }
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (!Number.isNaN(v)) requestTopPlacersChange(v);
                              }}
                              className="h-9 min-w-0 flex-1 cursor-pointer rounded-lg border border-white/[0.1] bg-[#070d19] px-2.5 text-[11px] font-bold text-amber-300 outline-none focus:border-amber-400"
                            >
                              {presetPlacers.filter((n) => n >= 3).map((n) => (
                                <option key={n} value={n}>
                                  Top {n}
                                </option>
                              ))}
                              {!presetPlacers.filter((n) => n >= 3).includes(topPlacersCount) && (
                                <option value="custom">Top {topPlacersCount}</option>
                              )}
                            </select>
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label="Custom top placers (3 to 32)"
                              value={topPlacersInput}
                              onChange={(e) =>
                                setTopPlacersInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))
                              }
                              onBlur={() => {
                                const parsed = parseInt(topPlacersInput, 10);
                                if (
                                  !Number.isNaN(parsed) &&
                                  parsed >= 2 &&
                                  parsed <= 32 &&
                                  (parsed !== topPlacersCount || placersAutoMode)
                                ) {
                                  requestTopPlacersChange(parsed);
                                } else {
                                  setTopPlacersInput(String(topPlacersCount));
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  const parsed = parseInt(topPlacersInput, 10);
                                  if (!Number.isNaN(parsed) && parsed >= 2) {
                                    requestTopPlacersChange(Math.min(32, parsed));
                                  }
                                }
                              }}
                              className="h-9 w-12 shrink-0 rounded-lg border border-white/[0.1] bg-[#070d19] text-center font-mono text-xs font-extrabold text-amber-300 outline-none focus:border-amber-400"
                            />
                          </div>
                          <span className="text-[10px] text-slate-500">Updates live anytime (3–32)</span>
                        </>
                      )}
                    </div>
                    )}
                  </div>

                  {/* Phone Controls Policy */}
                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Phone Controls Policy
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'any', label: 'Can Change', icon: Smartphone },
                          { id: 'joystick', label: 'Joystick Only', icon: Gamepad2 },
                          { id: 'erovoutika', label: 'Erovoutika Only', icon: SlidersHorizontal },
                        ] as const
                      ).map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => requestControlPolicyChange(id)}
                          className={`inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2 text-[11px] font-bold transition-colors ${
                            controlPolicy === id
                              ? 'border-emerald-400/70 bg-emerald-500/18 text-emerald-200'
                              : 'border-white/[0.1] bg-[#0b1324] text-slate-400 hover:border-white/[0.2] hover:text-white'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Sidewall Breakdown (Soccer only; disabled in E-Sumo Dohyo) */}
                  {activeGameType !== 'sumo' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0b1324] px-3 py-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={requestToggleBreakdown}
                        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                          breakdownEnabled
                            ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                            : 'border-white/[0.1] bg-[#070d19] text-slate-400 hover:text-white'
                        }`}
                      >
                        <Wrench className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        <span>Sidewall Breakdown: {breakdownEnabled ? 'ON' : 'OFF'}</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={breakdownChanceInput}
                          onChange={(e) =>
                            setBreakdownChanceInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))
                          }
                          onBlur={() => {
                            const parsed = parseInt(breakdownChanceInput, 10);
                            if (!Number.isNaN(parsed) && parsed !== breakdownChancePct) {
                              requestBreakdownChanceChange(parsed);
                            } else {
                              setBreakdownChanceInput(String(breakdownChancePct));
                            }
                          }}
                          className="h-8 w-12 rounded-lg border border-white/[0.1] bg-[#070d19] text-center font-mono text-xs font-extrabold text-amber-300 outline-none focus:border-amber-400"
                        />
                        <span className="text-[11px] text-slate-400">%</span>
                      </div>
                      <div className="flex items-center gap-1 border-l border-white/[0.1] pl-2">
                        {[1, 2, 3]
                          .filter((n) => n <= maxBreakdownAttackersForMode(primarySeedMode))
                          .map((n) => (
                            <button
                              key={n}
                              type="button"
                              disabled={!breakdownEnabled}
                              onClick={() => requestBreakdownAttackersChange(n)}
                              className={`h-8 min-w-[34px] cursor-pointer rounded-lg px-2 text-[10.5px] font-extrabold transition-colors disabled:opacity-40 ${
                                breakdownRequiredAttackers === n
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-[#070d19] text-slate-300 hover:text-white'
                              }`}
                            >
                              {n}P
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                  )}
                </section>

                {/* Section 3 — Security · Management PIN Lock */}
                <section className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#070d19] p-3.5 font-mono text-xs">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Security · Management PIN Lock
                  </span>
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 shrink-0 text-sky-400" />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={mgmtPinDraft}
                      onChange={(e) =>
                        setMgmtPinDraft(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))
                      }
                      placeholder="PIN (4-6 digits)"
                      className="h-9 min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-[#0b1324] px-3 font-mono text-xs text-white placeholder:text-slate-500 outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = mgmtPinDraft.trim();
                        try {
                          if (clean) {
                            localStorage.setItem('eira_mgmt_pin_v1', clean);
                            sessionStorage.setItem('eira_mgmt_unlocked_v1', clean);
                          } else {
                            localStorage.removeItem('eira_mgmt_pin_v1');
                            sessionStorage.removeItem('eira_mgmt_unlocked_v1');
                          }
                        } catch {
                          // ignore
                        }
                        setMgmtPin(clean);
                        setMgmtPinUnlocked(true);
                      }}
                      className="h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-xl bg-sky-500 px-3.5 text-[11px] font-extrabold text-slate-950 transition-colors hover:bg-sky-400"
                    >
                      {mgmtPinDraft.trim() ? 'Save' : 'Clear'}
                    </button>
                  </div>
                </section>

                {/* Section 4 — Danger Zone */}
                <section className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/[0.08] px-4 py-3 font-mono text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-rose-200">Danger Zone</div>
                    <div className="text-[10.5px] text-rose-200/75">
                      Archive any finished champion and reset all match scores to 0–0.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setGameSettingsOpen(false);
                      handleResetBracket();
                    }}
                    className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-400/50 bg-rose-500/20 px-3.5 font-bold text-rose-100 transition-colors hover:bg-rose-500/30"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                    <span>Reset Bracket</span>
                  </button>
                </section>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MANAGEMENT PIN LOCK OVERLAY (Protects ?view=management on public web when PIN is set) */}
      {mgmtPin && !mgmtPinUnlocked && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-4 backdrop-blur-lg"
        >
          <div className="flex w-full max-w-sm flex-col gap-4 rounded-3xl border border-sky-400/45 bg-[#0b1324] p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-400/40 bg-sky-500/15 text-sky-300">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                Management PIN Required
              </h2>
              <p className="mt-1 font-mono text-xs text-slate-400">
                Enter your organizer PIN to access Tournament Management controls.
              </p>
            </div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={mgmtPinInput}
              onChange={(e) => {
                setMgmtPinError(null);
                setMgmtPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (mgmtPinInput === mgmtPin) {
                    try {
                      sessionStorage.setItem('eira_mgmt_unlocked_v1', mgmtPin);
                    } catch {
                      // ignore
                    }
                    setMgmtPinUnlocked(true);
                    setMgmtPinInput('');
                  } else {
                    setMgmtPinError('Incorrect PIN. Try again.');
                  }
                }
              }}
              placeholder="Enter PIN"
              className="w-full rounded-xl border border-slate-700 bg-[#070d19] px-4 py-3 text-center font-mono text-lg font-extrabold tracking-[0.35em] text-white outline-none focus:border-sky-400"
            />
            {mgmtPinError && (
              <p className="font-mono text-xs font-bold text-rose-400">{mgmtPinError}</p>
            )}
            <button
              type="button"
              onClick={() => {
                if (mgmtPinInput === mgmtPin) {
                  try {
                    sessionStorage.setItem('eira_mgmt_unlocked_v1', mgmtPin);
                  } catch {
                    // ignore
                  }
                  setMgmtPinUnlocked(true);
                  setMgmtPinInput('');
                } else {
                  setMgmtPinError('Incorrect PIN. Try again.');
                }
              }}
              className="w-full cursor-pointer rounded-xl bg-sky-500 py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-sky-400"
            >
              Unlock Management
            </button>
          </div>
        </div>
      )}

      {/* STYLED IN-APP CONFIRMATION MODAL (replaces all native browser confirm dialogs) */}
      {confirmDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mgmt-confirm-title"
          onClick={() => setConfirmDialog(null)}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-[#040812]/80 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative flex w-full max-w-[430px] flex-col gap-4 overflow-hidden rounded-2xl border bg-[#0b1324] p-6 text-left shadow-[0_28px_64px_-20px_rgba(0,0,0,0.92)] ${
              confirmDialog.tone === 'danger'
                ? 'border-rose-500/45'
                : confirmDialog.tone === 'emerald'
                  ? 'border-[#10B981]/45'
                  : 'border-[#F59E0B]/45'
            }`}
          >
            <span
              className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] ${
                confirmDialog.tone === 'danger'
                  ? 'bg-rose-500'
                  : confirmDialog.tone === 'emerald'
                    ? 'bg-[#10B981]'
                    : 'bg-[#F59E0B]'
              }`}
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={() => setConfirmDialog(null)}
              aria-label="Cancel"
              className="absolute right-4 top-4 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/[0.24] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="pr-8">
              <div
                className={`font-mono text-[10.5px] font-bold uppercase tracking-wider ${
                  confirmDialog.tone === 'danger'
                    ? 'text-rose-400'
                    : confirmDialog.tone === 'emerald'
                      ? 'text-[#6ee7b7]'
                      : 'text-[#F59E0B]'
                }`}
              >
                {confirmDialog.eyebrow}
              </div>
              <h3
                id="mgmt-confirm-title"
                className="mt-1 font-display text-[20px] font-semibold leading-snug tracking-[-0.02em] text-[#f1f5fb]"
              >
                {confirmDialog.title}
              </h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-[#9eb0c9]">
                {confirmDialog.message}
              </p>
              {confirmDialog.bullets && confirmDialog.bullets.length > 0 && (
                <ul className="mt-3 max-h-52 list-disc space-y-1.5 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#070d19] py-3 pl-8 pr-4 font-mono text-xs text-slate-200">
                  {confirmDialog.bullets.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl border border-white/[0.14] bg-white/[0.04] px-5 font-mono text-xs font-bold text-[#cbd5e1] transition-colors hover:border-white/[0.26] hover:bg-white/[0.08] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  fn();
                }}
                className={`inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl px-5 font-display text-[13.5px] font-extrabold transition-colors active:scale-[0.98] ${
                  confirmDialog.tone === 'danger'
                    ? 'bg-rose-500 text-white hover:bg-rose-400'
                    : confirmDialog.tone === 'emerald'
                      ? 'bg-[#10B981] text-slate-950 hover:bg-emerald-400'
                      : 'bg-[#F59E0B] text-slate-950 hover:bg-amber-400'
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANUAL CPU ROBOT AI MODAL (Choose which team gets CPU bot(s) to replace missing players!) */}
      {cpuModalRoomId !== null && (() => {
        const rt = roomsRef.current.get(cpuModalRoomId);
        if (!rt) return null;
        void cpuModalNonce;
        const homeSlots = teamSlotsForSide(rt.match.mode, 'home');
        const awaySlots = teamSlotsForSide(rt.match.mode, 'away');
        const toggleSlotCpu = (slot: PlayerSlot, enabled: boolean) => {
          const isHuman = Boolean(rt.status?.connectedSlots[slot] || rt.relayedConnectedSlots[slot]);
          if (isHuman && enabled) return;
          rt.cpuFilledSlots[slot] = enabled;
          const robot = rt.match.robots.find((r) => r.slot === slot);
          if (robot) {
            if (enabled) {
              robot.hidden = false;
              robot.isReady = true;
              robot.playerName = `CPU ${slot.toUpperCase()}`;
              rt.match.cpuDifficulty = 'hard';
            } else {
              robot.isReady = false;
              if (robot.playerName?.startsWith('CPU ')) robot.playerName = '';
            }
          }
          const bm = bracketRef.current.find((m) => m.id === rt.matchId);
          if (rt.host.getTotalConnectionCount() > 0) {
            rt.lastBroadcastAt = performance.now();
            rt.host.broadcastSpectatorFrame(buildSnapshot(rt, bm, bracketRef.current));
          }
          setCpuModalNonce((n) => n + 1);
        };
        const fillMissingSide = (side: 'home' | 'away', enabled: boolean) => {
          const slots = side === 'home' ? homeSlots : awaySlots;
          for (const s of slots) {
            const isHuman = Boolean(rt.status?.connectedSlots[s] || rt.relayedConnectedSlots[s]);
            if (!isHuman) toggleSlotCpu(s, enabled);
          }
        };
        return (
          <div
            onClick={() => setCpuModalRoomId(null)}
            className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex w-full max-w-md flex-col gap-3 rounded-3xl border border-sky-400/50 bg-slate-900 p-5 text-slate-100 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <Bot className="h-5 w-5 text-sky-400" />
                  <div>
                    <h3 className="font-display text-base font-extrabold text-white">
                      Add CPU Robot · {rt.label}
                    </h3>
                    <p className="font-mono text-[10px] text-slate-400">
                      Choose which team gets a mid-hard CPU bot to replace missing players
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCpuModalRoomId(null)}
                  className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {(
                [
                  { side: 'home' as const, label: rt.teamNames.home, slots: homeSlots, accent: 'sky' },
                  { side: 'away' as const, label: rt.teamNames.away, slots: awaySlots, accent: 'orange' },
                ] as const
              ).map(({ side, label, slots, accent }) => {
                const cpuOnSide = slots.filter((s) => Boolean(rt.cpuFilledSlots[s])).length;
                return (
                  <div
                    key={side}
                    className={`flex flex-col gap-2 rounded-2xl border p-3 ${
                      accent === 'sky'
                        ? 'border-sky-400/35 bg-sky-950/20'
                        : 'border-[#F05A1A]/35 bg-[#26120b]/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate font-mono text-xs font-extrabold uppercase ${
                          accent === 'sky' ? 'text-sky-300' : 'text-[#F05A1A]'
                        }`}
                      >
                        {side === 'home' ? 'Blue / Home' : 'Orange / Away'} · {label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => fillMissingSide(side, true)}
                          className="cursor-pointer rounded-lg bg-emerald-500 px-2.5 py-1 font-mono text-[10px] font-extrabold text-slate-950 hover:bg-emerald-400"
                        >
                          + Fill Missing
                        </button>
                        {cpuOnSide > 0 && (
                          <button
                            type="button"
                            onClick={() => fillMissingSide(side, false)}
                            className="cursor-pointer rounded-lg border border-rose-500/50 bg-rose-500/15 px-2 py-1 font-mono text-[10px] font-bold text-rose-200 hover:bg-rose-500/25"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {slots.map((slot) => {
                        const isHuman = Boolean(
                          rt.status?.connectedSlots[slot] || rt.relayedConnectedSlots[slot],
                        );
                        const isCpu = !isHuman && Boolean(rt.cpuFilledSlots[slot]);
                        return (
                          <button
                            key={slot}
                            type="button"
                            disabled={isHuman}
                            onClick={() => toggleSlotCpu(slot, !isCpu)}
                            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2 font-mono text-[10px] font-bold transition-colors ${
                              isHuman
                                ? 'cursor-not-allowed border-emerald-500/40 bg-emerald-500/10 text-emerald-300 opacity-80'
                                : isCpu
                                  ? 'cursor-pointer border-sky-400 bg-sky-500/25 text-sky-100'
                                  : 'cursor-pointer border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-400/60'
                            }`}
                          >
                            <span className="uppercase">{slot}</span>
                            <span className="text-[9px] font-extrabold">
                              {isHuman ? 'PLAYER' : isCpu ? 'CPU ON' : '+ ADD CPU'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setCpuModalRoomId(null)}
                className="w-full cursor-pointer rounded-xl bg-sky-500 py-2 font-display text-sm font-extrabold text-slate-950 hover:bg-sky-400"
              >
                Done
              </button>
            </div>
          </div>
        );
      })()}

      {/* TEAM VS TEAM BRACKET MATCH MODAL (Drag a team outside this modal to close & drop onto another bracket!) */}
      {bracketMatchModalId && (() => {
        const m = bracket.find((bm) => bm.id === bracketMatchModalId);
        if (!m) return null;
        const liveRoom =
          m.roomId !== null ? roomSummaries.find((r) => r.roomId === m.roomId) : undefined;
        const scoreH = m.status === 'FINISHED' ? m.scoreHome : (liveRoom?.scoreHome ?? m.scoreHome);
        const scoreA = m.status === 'FINISHED' ? m.scoreAway : (liveRoom?.scoreAway ?? m.scoreAway);
        const homeIsAi = isAiOpponentName(m.homeTeam);
        const awayIsAi = isAiOpponentName(m.awayTeam);
        const homeIsEmpty = isPlaceholderTeamName(m.homeTeam) || m.homeTeam.trim().toUpperCase() === 'BYE';
        const awayIsEmpty = isPlaceholderTeamName(m.awayTeam) || m.awayTeam.trim().toUpperCase() === 'BYE';
        const homeReal = !homeIsEmpty && !homeIsAi;
        const awayReal = !awayIsEmpty && !awayIsAi;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bracket-match-modal-title"
            onClick={() => {
              setSlotActionModal(null);
              setBracketMatchModalId(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          >
            <div
              ref={bracketMatchModalRef}
              onClick={(e) => e.stopPropagation()}
              className="relative flex w-full max-w-lg flex-col gap-4 rounded-2xl border border-white/[0.12] bg-[#0b1324] p-5 text-slate-100 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-sky-300">
                    <span>{m.roundTitle}</span>
                    <span className="text-slate-600">·</span>
                    <span>{modeShortLabel(m.mode)}</span>
                    <span className="text-slate-600">·</span>
                    <span>{m.targetScore === null ? 'Deathmatch 3:00' : `First to ${m.targetScore}`}</span>
                  </div>
                  <h3
                    id="bracket-match-modal-title"
                    className="mt-0.5 truncate font-display text-xl font-extrabold text-white"
                  >
                    {m.label} — Team vs Team
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSlotActionModal(null);
                    setBracketMatchModalId(null);
                  }}
                  aria-label="Close match modal"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-[#070d19] text-slate-300 transition-colors hover:border-white/[0.25] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="rounded-xl border border-white/[0.08] bg-[#070d19] px-3.5 py-2 font-mono text-[11px] text-slate-400">
                Drag any team outside this modal to move or switch brackets.
              </p>

              {/* Team vs Team Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(
                  [
                    {
                      side: 'home' as const,
                      label: 'Blue Side',
                      team: m.homeTeam,
                      score: scoreH,
                      players: m.homePlayers ?? [],
                      isReal: homeReal,
                      isAi: homeIsAi,
                      sideAccent: 'border-sky-400/35 bg-[#070d19]',
                      scoreColor: 'text-sky-300',
                    },
                    {
                      side: 'away' as const,
                      label: 'Orange Side',
                      team: m.awayTeam,
                      score: scoreA,
                      players: m.awayPlayers ?? [],
                      isReal: awayReal,
                      isAi: awayIsAi,
                      sideAccent: 'border-[#F05A1A]/35 bg-[#070d19]',
                      scoreColor: 'text-[#fb923c]',
                    },
                  ]
                ).map((slot) => (
                  <div
                    key={slot.side}
                    onPointerDown={(e) => {
                      if (!slot.isReal && !slot.isAi) return;
                      if ((e.target as HTMLElement).closest('button')) return;
                      e.preventDefault();
                      setDragTeamState({
                        fromMatchId: m.id,
                        fromSide: slot.side,
                        teamName: slot.team,
                        startX: e.clientX,
                        startY: e.clientY,
                        x: e.clientX,
                        y: e.clientY,
                        modalExited: false,
                        hoverMatchId: null,
                      });
                    }}
                    className={`flex select-none flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                      slot.isReal
                        ? `${slot.sideAccent} cursor-grab active:cursor-grabbing hover:border-white/[0.28]`
                        : slot.isAi
                          ? 'cursor-grab border-amber-400/40 bg-[#070d19] active:cursor-grabbing hover:border-amber-300/70'
                          : 'border-dashed border-white/[0.12] bg-[#070d19]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {slot.label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(slot.isReal || slot.isAi) && (
                          <span
                            title="Drag team outside this modal to move or swap brackets"
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-white/[0.08] bg-slate-900/70 px-1.5 font-mono text-[9.5px] font-bold uppercase text-slate-400"
                          >
                            <GripVertical className="h-3 w-3" />
                            Drag
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTeamRenameDraft(slot.isReal ? slot.team : '');
                            setSlotActionModal({ matchId: m.id, side: slot.side });
                          }}
                          aria-label={`Options for ${slot.isReal ? slot.team : slot.isAi ? 'CPU Opponent' : 'Empty Slot'}`}
                          title="Slot options"
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-slate-900/90 text-slate-300 transition-colors hover:border-white/[0.28] hover:text-white"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`truncate font-display text-lg font-bold ${
                            slot.isReal
                              ? 'text-white'
                              : slot.isAi
                                ? 'text-amber-300'
                                : 'text-slate-500'
                          }`}
                        >
                          {slot.isReal ? slot.team : slot.isAi ? slot.team : 'Open Slot'}
                        </span>
                        {slot.isAi && !isNamedAddedCpu(slot.team) && (
                          <span className="shrink-0 rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-amber-300">
                            CPU
                          </span>
                        )}
                      </div>
                      <span className={`shrink-0 font-mono text-2xl font-black ${slot.scoreColor}`}>
                        {slot.score}
                      </span>
                    </div>

                    {slot.isReal && slot.players.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {slot.players.map((p, idx) => (
                          <span
                            key={`${slot.side}-p-${idx}`}
                            className="rounded border border-white/[0.08] bg-[#0b1324] px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-300"
                          >
                            {p}
                          </span>
                        ))}
                      </div>
                    )}

                    {slot.isAi && (() => {
                      const d =
                        (slot.side === 'home' ? m.homeCpuDifficulty : m.awayCpuDifficulty) ??
                        parseNamedCpuTeam(slot.team)?.difficulty ??
                        'hard';
                      const dLabel = d === 'easy' ? 'Easy' : d === 'medium' ? 'Medium' : 'Hard';
                      return (
                        <div className="font-mono text-[10px] text-amber-200/75">
                          AI Controlled · {dLabel} Mode
                        </div>
                      );
                    })()}

                    {!slot.isReal && !slot.isAi && (
                      <div className="font-mono text-[10px] text-slate-500">
                        Empty · Click ⋮ to add CPU
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Footer Quick Match Actions */}
              {m.roomId !== null && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                  <div>
                    {m.roundIndex === 0 && seedRooms.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteRoomConfirm({ roomId: m.roomId!, label: m.label });
                          setSlotActionModal(null);
                          setBracketMatchModalId(null);
                        }}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/12 px-3.5 font-mono text-xs font-bold text-rose-200 transition-colors hover:bg-rose-500/22"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove Room
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSpotlightRoomId(m.roomId!);
                        setLiveCameraOpen(true);
                        setSlotActionModal(null);
                        setBracketMatchModalId(null);
                      }}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/12 px-3.5 font-mono text-xs font-bold text-sky-200 transition-colors hover:bg-sky-500/22"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Watch Live Cam
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQrModalRoomId(m.roomId!);
                        setSlotActionModal(null);
                        setBracketMatchModalId(null);
                      }}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#070d19] px-3.5 font-mono text-xs font-bold text-slate-200 transition-colors hover:border-white/[0.25] hover:text-white"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Room QR
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* DEDICATED FOREGROUND 3-DOTS SLOT ACTIONS MODAL (z-[75]) */}
      {slotActionModal && (() => {
        const m = bracket.find((bm) => bm.id === slotActionModal.matchId);
        if (!m) return null;
        const activeSide = slotActionModal.side;
        const activeTeamName = activeSide === 'home' ? m.homeTeam : m.awayTeam;
        const isAiSlot = isAiOpponentName(activeTeamName);
        const isEmptySlot =
          isPlaceholderTeamName(activeTeamName) || activeTeamName.trim().toUpperCase() === 'BYE';
        const isRealTeam = !isAiSlot && !isEmptySlot;
        const sideLabel = activeSide === 'home' ? 'Blue' : 'Orange';
        const rt = m.roomId !== null ? roomsRef.current.get(m.roomId) : undefined;
        const sideSlots: PlayerSlot[] = rt
          ? teamSlotsForSide(rt.match.mode, activeSide)
          : [];

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="slot-action-modal-title"
            onClick={() => setSlotActionModal(null)}
            className="fixed inset-0 z-[75] flex items-center justify-center bg-[#040812]/75 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex w-full max-w-md flex-col gap-4 rounded-2xl border border-white/[0.12] bg-[#0b1324] p-5 text-slate-100 shadow-[0_28px_64px_-20px_rgba(0,0,0,0.92)]"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider ${
                        isAiSlot
                          ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                          : isEmptySlot
                            ? 'border-white/[0.12] bg-[#070d19] text-slate-400'
                            : activeSide === 'home'
                              ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                              : 'border-[#F05A1A]/40 bg-[#F05A1A]/15 text-[#fb923c]'
                      }`}
                    >
                      {isAiSlot ? 'AI Controlled' : isEmptySlot ? `${sideLabel} · Open` : sideLabel}
                    </span>
                    <span className="truncate font-mono text-[10px] text-slate-500">
                      {m.label}
                    </span>
                  </div>
                  <h3
                    id="slot-action-modal-title"
                    className="mt-1 truncate font-display text-lg font-bold text-white"
                  >
                    {isAiSlot
                      ? activeTeamName
                      : isEmptySlot
                        ? 'Empty Slot'
                        : `Team Options · ${activeTeamName}`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSlotActionModal(null)}
                  aria-label="Close slot options"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-[#070d19] text-slate-300 transition-colors hover:border-white/[0.25] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* REAL TEAM VIEW */}
              {isRealTeam && (
                <div className="flex flex-col gap-3.5 font-mono text-xs">
                  {/* Rename */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={16}
                      value={teamRenameDraft}
                      onChange={(e) => setTeamRenameDraft(e.target.value)}
                      placeholder="Team name"
                      className="h-9 min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-[#070d19] px-3 text-xs font-bold uppercase text-white outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => handleRenameBracketTeam(m, activeSide, teamRenameDraft)}
                      className="h-9 shrink-0 cursor-pointer rounded-xl bg-amber-400 px-3.5 text-[11px] font-extrabold text-slate-950 transition-colors hover:bg-amber-300"
                    >
                      Save
                    </button>
                  </div>

                  {/* Connected Controllers */}
                  {rt && sideSlots.length > 0 && (
                    <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#070d19] p-3">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Connected Controllers
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {sideSlots.map((sl) => {
                          const conn = Boolean(rt.status?.connectedSlots[sl]);
                          const pName = rt.status?.profiles[sl]?.playerName || sl.toUpperCase();
                          return (
                            <div
                              key={sl}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] ${
                                conn
                                  ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200'
                                  : 'border-white/[0.08] bg-[#0b1324] text-slate-500'
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  conn ? 'bg-emerald-400' : 'bg-slate-600'
                                }`}
                              />
                              <span className="font-bold">
                                {sl.toUpperCase()} · {pName}
                              </span>
                              {conn && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    rt.host.disconnectSlot(
                                      sl,
                                      `You were removed from ${m.label} by Management.`,
                                    )
                                  }
                                  className="cursor-pointer rounded bg-rose-500/25 px-1.5 py-0.5 text-[9.5px] font-extrabold text-rose-200 hover:bg-rose-500/40"
                                >
                                  Kick
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Position */}
                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Position
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={m.status === 'FINISHED'}
                        onClick={() => handleSwapRoomSides(m)}
                        className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-400/40 bg-sky-500/12 px-2.5 text-[11px] font-bold text-sky-200 transition-colors hover:bg-sky-500/22 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                        <span>Swap Blue ↔ Orange</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSlotActionModal(null);
                          setBracketMatchModalId(null);
                          setClickMoveSource({
                            fromMatchId: m.id,
                            fromSide: activeSide,
                            teamName: activeTeamName,
                          });
                        }}
                        className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-400/40 bg-amber-500/12 px-2.5 text-[11px] font-bold text-amber-200 transition-colors hover:bg-amber-500/22"
                      >
                        <GripVertical className="h-3.5 w-3.5 shrink-0" />
                        <span>Switch Bracket</span>
                      </button>
                    </div>
                  </div>

                  {/* Official Rulings */}
                  <div className="space-y-1.5 border-t border-white/[0.08] pt-3">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Official Rulings
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {m.status !== 'FINISHED' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleModalTeamAction(m, activeSide, 'win')}
                            className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/12 px-3 text-[11px] font-bold text-emerald-200 transition-colors hover:bg-emerald-500/22"
                          >
                            <Check className="h-3.5 w-3.5 shrink-0" />
                            <span>Mark Win</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleModalTeamAction(m, activeSide, 'lose')}
                            className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/12 px-3 text-[11px] font-bold text-amber-200 transition-colors hover:bg-amber-500/22"
                          >
                            <Flag className="h-3.5 w-3.5 shrink-0" />
                            <span>Mark Lose</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleModalTeamAction(m, activeSide, 'disqualify')}
                            className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-400/45 bg-rose-500/12 px-3 text-[11px] font-bold text-rose-200 transition-colors hover:bg-rose-500/22"
                          >
                            <X className="h-3.5 w-3.5 shrink-0" />
                            <span>Disqualify</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handleModalTeamAction(m, activeSide, 'remove')}
                        className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#070d19] px-3 text-[11px] font-bold text-slate-300 transition-colors hover:border-rose-400/45 hover:bg-rose-500/18 hover:text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Remove Team</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* CPU SLOT VIEW */}
              {isAiSlot && (() => {
                const activeCpuDiff: CpuDifficulty =
                  (activeSide === 'home' ? m.homeCpuDifficulty : m.awayCpuDifficulty) ??
                  parseNamedCpuTeam(activeTeamName)?.difficulty ??
                  'hard';
                const diffLabel =
                  activeCpuDiff === 'easy' ? 'Easy' : activeCpuDiff === 'medium' ? 'Medium' : 'Hard';
                return (
                  <div className="flex flex-col gap-3 font-mono text-xs">
                    <div className="rounded-xl border border-white/[0.08] bg-[#070d19] p-3 text-[12px] leading-relaxed text-slate-300">
                      Controlled automatically by <strong className="text-amber-300">{activeTeamName}</strong> ({diffLabel} Mode). Auto-readies and starts fighting when the tournament starts.
                    </div>
                    <div className="space-y-1.5">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        CPU Difficulty
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'easy', label: 'Easy', active: 'border-emerald-400 bg-emerald-500/20 text-emerald-200' },
                            { id: 'medium', label: 'Medium', active: 'border-amber-400 bg-amber-500/20 text-amber-200' },
                            { id: 'hard', label: 'Hard', active: 'border-rose-400 bg-rose-500/20 text-rose-200' },
                          ] as const
                        ).map((opt) => {
                          const selected = activeCpuDiff === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleSetCpuDifficulty(m, activeSide, opt.id)}
                              className={`inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-xl border text-xs font-extrabold transition-colors ${
                                selected
                                  ? opt.active
                                  : 'border-white/[0.12] bg-[#070d19] text-slate-400 hover:border-white/[0.25] hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const oppSide: 'home' | 'away' = activeSide === 'home' ? 'away' : 'home';
                          const oppName = oppSide === 'home' ? m.homeTeam : m.awayTeam;
                          const hasRealOpp =
                            !isPlaceholderTeamName(oppName) && !isAiOpponentName(oppName);
                          const willAutoWin =
                            hasRealOpp &&
                            (tournamentStatusRef.current === 'STARTED' ||
                              tournamentStatusRef.current === 'PAUSED' ||
                              m.status === 'LIVE');
                          setConfirmDialog({
                            eyebrow: 'Cancel CPU Opponent',
                            title: `Remove ${activeTeamName} from ${m.label}?`,
                            message: willAutoWin
                              ? `Removing ${activeTeamName} midgame will automatically award the BYE win to ${oppName} and advance them to the next stage.`
                              : `This will clear the CPU opponent on the ${sideLabel} side and convert the slot back to an open / BYE slot.`,
                            confirmLabel: willAutoWin ? 'Remove CPU & Advance Player' : 'Cancel CPU',
                            tone: 'amber',
                            onConfirm: () => handleCancelCpuFromSlot(m, activeSide),
                          });
                        }}
                        className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/12 px-3 text-xs font-bold text-rose-200 transition-colors hover:bg-rose-500/22"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Cancel CPU (Convert to BYE / Open)</span>
                      </button>
                      {m.status !== 'FINISHED' && (
                        <button
                          type="button"
                          onClick={() => handleSwapRoomSides(m)}
                          className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/12 px-3 text-xs font-bold text-sky-200 transition-colors hover:bg-sky-500/22"
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                          <span>Swap Blue ↔ Orange</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* EMPTY SLOT VIEW */}
              {isEmptySlot && (
                <div className="flex flex-col gap-3 font-mono text-xs">
                  <div className="rounded-xl border border-white/[0.08] bg-[#070d19] p-3 text-[12px] leading-relaxed text-slate-300">
                    No team is assigned here yet. Add a CPU opponent to play immediately, or wait for a team to join.
                  </div>
                  <button
                    type="button"
                    disabled={
                      m.status === 'FINISHED' ||
                      (m.isBye && !isSingleFeederMatch(m, bracket)) ||
                      (m.isBye && tournamentStatus !== 'STANDBY')
                    }
                    onClick={() => handleAddCpuToSlot(m, activeSide)}
                    className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Bot className="h-4 w-4 shrink-0" />
                    <span>Add CPU Opponent</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* FLOATING DRAG PILL (Follows cursor after team is dragged out of the Team vs Team Modal) */}
      {dragTeamState?.modalExited && (
        <div
          style={{
            left: dragTeamState.x,
            top: dragTeamState.y,
            transform: 'translate(-50%, -50%)',
          }}
          className="pointer-events-none fixed z-[80] flex items-center gap-2 rounded-2xl border-2 border-amber-400 bg-slate-950/95 px-4 py-2.5 shadow-[0_14px_38px_rgba(245,158,11,0.45)]"
        >
          <GripVertical className="h-4 w-4 text-amber-400" />
          <div className="flex flex-col">
            <span className="font-display text-sm font-extrabold text-white">
              {dragTeamState.teamName}
            </span>
            <span className="font-mono text-[10px] font-bold text-amber-300">
              {dragTeamState.hoverMatchId
                ? 'Release to switch into this bracket!'
                : 'Drop onto another bracket match'}
            </span>
          </div>
        </div>
      )}

      {/* BIG "SELECT A TEAM TO SWITCH" MODAL (Opens when team is dropped onto a target bracket box) */}
      {pickSwitchTarget && (() => {
        const dstMatch = bracket.find((bm) => bm.id === pickSwitchTarget.toMatchId);
        const srcMatch = bracket.find((bm) => bm.id === pickSwitchTarget.fromMatchId);
        if (!dstMatch || !srcMatch) return null;
        const dstHomeReal = !isPlaceholderTeamName(dstMatch.homeTeam);
        const dstAwayReal = !isPlaceholderTeamName(dstMatch.awayTeam);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="select-team-to-switch-title"
            onClick={() => setPickSwitchTarget(null)}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex w-full max-w-lg flex-col gap-5 rounded-3xl border-2 border-amber-400/70 bg-[#0b1324] p-6 text-center text-slate-100 shadow-[0_24px_70px_rgba(0,0,0,0.9)]"
            >
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 font-mono text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  {srcMatch.label} → {dstMatch.label}
                </span>
                <h2
                  id="select-team-to-switch-title"
                  className="mt-3 font-display text-3xl font-black tracking-tight text-white sm:text-4xl"
                >
                  Select a Team to Switch
                </h2>
                <p className="mt-2 text-sm text-slate-300">
                  Moving <strong className="text-amber-300">{pickSwitchTarget.teamName}</strong> into{' '}
                  <strong className="text-sky-300">{dstMatch.label}</strong>. Click which team or open slot to switch with:
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    const targetLabel = dstHomeReal ? dstMatch.homeTeam : 'Empty Slot (TBD)';
                    setConfirmDialog({
                      eyebrow: 'Confirm Team Switch',
                      title: `Switch ${pickSwitchTarget.teamName} into ${dstMatch.label}?`,
                      message: dstHomeReal
                        ? `${pickSwitchTarget.teamName} will swap places with ${targetLabel} live across brackets, room screens, and connected phone controllers.`
                        : `${pickSwitchTarget.teamName} will transfer into ${dstMatch.label} (Home slot) live.`,
                      confirmLabel: 'Confirm Switch',
                      tone: 'amber',
                      onConfirm: () => executeSwapOrTransferTeam('home'),
                    });
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-sky-400/60 bg-sky-500/15 px-4 py-5 text-center transition-all hover:scale-[1.02] hover:border-sky-300 hover:bg-sky-500/25 active:scale-[0.98]"
                >
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    Home Slot (Blue)
                  </span>
                  <span className="font-display text-xl font-black text-white">
                    {dstHomeReal ? dstMatch.homeTeam : 'Empty Slot (TBD)'}
                  </span>
                  <span className="mt-1 rounded-full bg-sky-500 px-3 py-1 font-mono text-[10.5px] font-extrabold text-slate-950">
                    {dstHomeReal ? `Swap with ${dstMatch.homeTeam}` : 'Transfer Here'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const targetLabel = dstAwayReal ? dstMatch.awayTeam : 'Empty Slot (TBD)';
                    setConfirmDialog({
                      eyebrow: 'Confirm Team Switch',
                      title: `Switch ${pickSwitchTarget.teamName} into ${dstMatch.label}?`,
                      message: dstAwayReal
                        ? `${pickSwitchTarget.teamName} will swap places with ${targetLabel} live across brackets, room screens, and connected phone controllers.`
                        : `${pickSwitchTarget.teamName} will transfer into ${dstMatch.label} (Away slot) live.`,
                      confirmLabel: 'Confirm Switch',
                      tone: 'amber',
                      onConfirm: () => executeSwapOrTransferTeam('away'),
                    });
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-[#F05A1A]/60 bg-[#F05A1A]/15 px-4 py-5 text-center transition-all hover:scale-[1.02] hover:border-[#fb923c] hover:bg-[#F05A1A]/25 active:scale-[0.98]"
                >
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#fb923c]">
                    Away Slot (Orange)
                  </span>
                  <span className="font-display text-xl font-black text-white">
                    {dstAwayReal ? dstMatch.awayTeam : 'Empty Slot (TBD)'}
                  </span>
                  <span className="mt-1 rounded-full bg-[#F05A1A] px-3 py-1 font-mono text-[10.5px] font-extrabold text-white">
                    {dstAwayReal ? `Swap with ${dstMatch.awayTeam}` : 'Transfer Here'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPickSwitchTarget(null)}
                className="w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950 py-2.5 font-mono text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Cancel Switch
              </button>
            </div>
          </div>
        );
      })()}

      {/* Inactive Tournament Activation Prompt Modal (with Minimize to floating pill) */}
      {activatePromptOpen &&
        tournamentCreated &&
        tournamentStatus !== 'FINISHED' &&
        !isCurrentPlayerActive &&
        (activatePromptMinimized ? (
          <div className="fixed bottom-4 right-4 z-[65] flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-xl border border-amber-500/55 bg-[#0b1324] px-3 py-2 font-mono text-xs text-amber-100 shadow-[0_16px_44px_rgba(0,0,0,0.85)]">
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
            <span className="truncate font-bold text-white">
              Activate &ldquo;{eventMeta.eventName || 'Tournament'}&rdquo;?
            </span>
            <button
              type="button"
              onClick={() => {
                toggleCurrentPlayerActive();
                setActivatePromptOpen(false);
                setActivatePromptMinimized(false);
              }}
              className="shrink-0 cursor-pointer rounded-lg bg-[#10B981] px-2.5 py-1 text-[11px] font-extrabold text-slate-950 transition-colors hover:bg-[#34D399]"
            >
              Activate
            </button>
            <button
              type="button"
              onClick={() => setActivatePromptMinimized(false)}
              title="Restore activation dialog"
              aria-label="Restore activation dialog"
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.14] bg-white/[0.05] text-slate-200 transition-colors hover:bg-white/[0.12] hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setActivatePromptOpen(false);
                setActivatePromptMinimized(false);
              }}
              title="Dismiss"
              aria-label="Dismiss activation prompt"
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.14] bg-white/[0.05] text-slate-300 transition-colors hover:bg-white/[0.12] hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="activate-tournament-prompt-title"
            onClick={() => setActivatePromptMinimized(true)}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-[#040812]/80 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex w-full max-w-[460px] flex-col gap-4 overflow-hidden rounded-2xl border border-amber-500/45 bg-[#0b1324] p-5 text-left shadow-[0_28px_64px_-20px_rgba(0,0,0,0.9)] sm:p-6"
            >
              <span
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-amber-400"
                aria-hidden="true"
              />

              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Trophy className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Inactive Tournament</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActivatePromptMinimized(true)}
                    title="Minimize question so you can inspect the bracket first"
                    aria-label="Minimize activation dialog"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/[0.26] hover:text-white"
                  >
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActivatePromptOpen(false);
                      setActivatePromptMinimized(false);
                    }}
                    title="Close (Not Now)"
                    aria-label="Close activation dialog"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-[#9eb0c9] transition-colors hover:border-white/[0.26] hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div>
                <h2
                  id="activate-tournament-prompt-title"
                  className="font-display text-xl font-bold leading-snug text-[#f1f5fb]"
                >
                  Want to activate &ldquo;{eventMeta.eventName || 'this tournament'}&rdquo;?
                </h2>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[#9eb0c9]">
                  This tournament is currently <strong className="text-amber-300">Inactive</strong>{' '}
                  on the players&apos; side. Players can see it and pre-register their team, but
                  cannot join matches until you activate it.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                <button
                  type="button"
                  onClick={() => {
                    toggleCurrentPlayerActive();
                    setActivatePromptOpen(false);
                    setActivatePromptMinimized(false);
                  }}
                  className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 text-[14px] font-bold text-slate-950 transition-colors hover:bg-[#34D399]"
                >
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Activate Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivatePromptOpen(false);
                    setActivatePromptMinimized(false);
                  }}
                  className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center rounded-xl border border-white/[0.14] bg-white/[0.04] px-4 text-[14px] font-semibold text-[#cbd5e1] transition-colors hover:border-white/[0.26] hover:bg-white/[0.09] hover:text-white"
                >
                  Not Now
                </button>
              </div>
            </div>
          </div>
        ))}
    </div>
  );
}
