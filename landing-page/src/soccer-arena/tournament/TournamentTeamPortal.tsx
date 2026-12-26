import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Eye,
  FlipHorizontal2,
  Gamepad2,
  History,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  Palette,
  Pause,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Settings,
  Smartphone,
  Swords,
  Tag,
  Trash2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  createInitialMatchState,
  DEFAULT_SPEED_LEVEL,
  getMatchDurationSeconds,
  setCpuDifficulty,
  setRobotColors,
  resumeCountdownFromPause,
  startCountdownInPlace,
  stepMatchPhysics,
} from '../physics';
import { SnapshotInterpolator } from '../netInterp';
import { ColorWheelPicker } from '../ColorWheelPicker';
import { AllyRepairPipCamera, preloadRepairRobotGlb } from '../RobotRepairPuzzle';
import {
  createSoccerArenaScene,
  getStoredGraphicsQuality,
  setStoredGraphicsQuality,
  type GraphicsQuality,
  type SoccerArenaSceneController,
} from '../scene';
import { createSumoArenaSceneCompat } from '../../sumo-arena/sumoScene';
import {
  computeSumoCpuInput,
  createInitialSumoMatch,
  resetSumoRound,
  stepSumoPhysics,
} from '../../sumo-arena/sumoPhysics';
import { ROUND_DURATION_S, type SumoInput, type SumoMatchState } from '../../sumo-arena/types';
import { isSoundMuted, setSoundMuted } from '../soundFx';
import {
  cameraModeLabel,
  nextCameraMode,
  pickArenaBackdropFromSeed,
  resolveRobotHex,
  type CameraMode,
  type CpuDifficulty,
  type DriveInput,
  type GameMode,
  type MatchPhase,
  type MatchState,
  type PlayerSlot,
  type RobotColor,
} from '../types';
import {
  buildRoomJoinUrl,
  checkManagementHubHostOnline,
  connectSpectatorClient,
  connectToManagementHub,
  createArenaWirelessHost,
  isPlaceholderTeamLabel,
  resolveFailoverTeamAndVisibility,
  type ArenaWirelessHost,
  type LobbySnapshot,
  type ManagementHubClient,
  type SpectatorBracketItem,
  type SpectatorClient,
  type SpectatorStateSnapshot,
  type TransferSlotMeta,
  type WirelessHostStatus,
} from '../wirelessLink';
import {
  SF_AI_HARD_NAME,
  applyMatchResultToBracket,
  deriveFailoverRoomCode,
  describeMatchStakes,
  formatOrdinalPlacement,
  getTournamentStorageKey,
  getTournamentSyncChannel,
  hasTournamentStartedOrProgressed,
  isAiOpponentName,
  isPlaceholderTeamName,
  listActiveRejoinableTeams,
  loadSavedTournamentState,
  parseNamedCpuTeam,
  reclaimTournamentTeamInManagement,
  register1v1InstantMatch,
  registerTournamentTeamToManagement,
  saveAndBroadcastTournamentState,
  syncTeamPlayersAndRandomEnemy,
  unregisterTournamentTeamFromManagement,
  type BracketMatch,
  type RejoinableTeamEntry,
  type SavedTournamentState,
} from './tournamentTypes';
import {
  computeTournamentLeaderboard,
  DEFAULT_TOURNAMENT_VISIBILITY,
  defaultRaceTargetForMode,
  formatEventDate,
  formatScheduleWindow,
  getDefaultTournamentEventMeta,
  isGrandFinalMatch,
  loadAllTournaments,
  upsertTournamentSlot,
} from './tournamentEngine';
import { ChampionConfetti, FinalTenCountdown } from './ChampionConfetti';
import { TournamentOutcomeBracketModal } from './TournamentOutcomeBracketModal';
import { ManagementStyleBracket, type ManagementBracketNode } from './ManagementStyleBracket';
import { PlayerHistoryModal } from '../../shared/PlayerHistoryModal';
import { savePlayerTournamentHistory } from '../../shared/playerTournamentHistory';
import {
  MatchBroadcastOverlay,
  useMatchBroadcastSequence,
  deriveStakesBanner,
  ReplayRingBuffer,
  sampleReplayFramePair,
  lerpAngle,
  announceNextBattle,
  unlockRobotAnnouncer,
  type BroadcastCameraOverride,
  type ReplayFrame,
  type ReplayFramePair,
} from '../../shared/cinematics';
import {
  VersusFaceOffOverlay,
  type VersusFaceOffOverlayProps,
} from '../../shared/cinematics/VersusFaceOffOverlay';
import {
  ChampionPodiumOverlay,
  type PodiumPlacer,
} from '../../shared/cinematics/ChampionPodiumOverlay';

interface PortalReplaySnapshot {
  ballX: number;
  ballZ: number;
  robots: Array<{
    slot: PlayerSlot;
    x: number;
    z: number;
    heading: number;
    wheelAngleLeft: number;
    wheelAngleRight: number;
    hidden: boolean;
  }>;
}

function blendReplaySnapshot(
  out: PortalReplaySnapshot,
  a: PortalReplaySnapshot,
  b: PortalReplaySnapshot,
  alpha: number,
): PortalReplaySnapshot {
  out.ballX = a.ballX + (b.ballX - a.ballX) * alpha;
  out.ballZ = a.ballZ + (b.ballZ - a.ballZ) * alpha;
  const n = a.robots.length;
  while (out.robots.length < n) out.robots.push({ ...a.robots[out.robots.length] });
  out.robots.length = n;
  for (let i = 0; i < n; i += 1) {
    const ra = a.robots[i];
    let rb = b.robots[i];
    if (!rb || rb.slot !== ra.slot) {
      rb = ra;
      for (let j = 0; j < b.robots.length; j += 1) {
        if (b.robots[j].slot === ra.slot) {
          rb = b.robots[j];
          break;
        }
      }
    }
    const o = out.robots[i];
    o.slot = ra.slot;
    o.x = ra.x + (rb.x - ra.x) * alpha;
    o.z = ra.z + (rb.z - ra.z) * alpha;
    o.heading = lerpAngle(ra.heading, rb.heading, alpha);
    o.wheelAngleLeft = ra.wheelAngleLeft + (rb.wheelAngleLeft - ra.wheelAngleLeft) * alpha;
    o.wheelAngleRight = ra.wheelAngleRight + (rb.wheelAngleRight - ra.wheelAngleRight) * alpha;
    o.hidden = alpha < 0.5 ? ra.hidden : rb.hidden;
  }
  return out;
}

export interface TournamentTeamPortalProps {
  onBack: () => void;
  onJoinRoomCode: (roomCode: string) => void;
  initialRejoinOpen?: boolean;
  onConsumeInitialRejoin?: () => void;
  gameType?: 'soccer' | 'sumo';
}

type PortalStep = 'format' | 'rule' | 'team' | 'screen' | 'duel1v1';
type TeamTab = 'create' | 'join';
type TournamentRule = 'race7' | 'deathmatch';

function ruleLabel(rule: TournamentRule, mode: GameMode = '2p-1v1'): string {
  return rule === 'race7' ? `Race to ${defaultRaceTargetForMode(mode)}` : 'Team Deathmatch';
}

function ruleToTargetScore(rule: TournamentRule, mode: GameMode = '2p-1v1'): number | null {
  return rule === 'race7' ? defaultRaceTargetForMode(mode) : null;
}

function formatLabel(mode: GameMode): string {
  if (mode === '3v3-cpu') return '3v3';
  if (mode === '2v2-cpu') return '2v2';
  return '1v1';
}

function phonesPerTeam(mode: GameMode): number {
  if (mode === '3v3-cpu') return 3;
  if (mode === '2v2-cpu') return 2;
  return 1;
}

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

function localFallbackSlotFor(
  slot: PlayerSlot,
  mode: GameMode,
  side: 'home' | 'away',
): PlayerSlot {
  if (side !== 'away') return slot;
  if (mode === '2p-1v1' && slot === 'p2') return 'p1';
  if (mode === '2v2-cpu') {
    if (slot === 'p3') return 'p1';
    if (slot === 'p4') return 'p2';
  }
  if (mode === '3v3-cpu') {
    if (slot === 'p4') return 'p1';
    if (slot === 'p5') return 'p2';
    if (slot === 'p6') return 'p3';
  }
  return slot;
}

/**
 * Finds the LATEST bracket match containing `teamName` (highest roundIndex, preferring non-BYE
 * active/waiting rooms) so the team's dedicated screen automatically follows them into the
 * next room (Semifinals -> Grand Final) as soon as they win!
 */
function resolveTeamBracketProgress(
  bracket: BracketMatch[],
  teamName: string,
  clientId?: string,
): {
  currentMatch: BracketMatch | null;
  mySide: 'home' | 'away' | null;
  myTeamName: string;
  opponentName: string;
  waitingForOpponent: boolean;
  waitingOnMatch: BracketMatch | null;
  isChampion: boolean;
  isEliminated: boolean;
  hasMoreFights: boolean;
  finalPlacement: number | null;
} {
  const target = teamName.trim().toUpperCase();
  const mineByCid = clientId
    ? bracket
        .filter((m) => m.homeClientId === clientId || m.awayClientId === clientId)
        .sort((a, b) => b.roundIndex - a.roundIndex)
    : [];
  const mineByName = target
    ? bracket
        .filter((m) => {
          const homeNameMatch =
            m.homeTeam.trim().toUpperCase() === target &&
            (!clientId || !m.homeClientId || m.homeClientId === clientId);
          const awayNameMatch =
            m.awayTeam.trim().toUpperCase() === target &&
            (!clientId || !m.awayClientId || m.awayClientId === clientId);
          return homeNameMatch || awayNameMatch;
        })
        .sort((a, b) => b.roundIndex - a.roundIndex)
    : [];
  // If re-opening an existing named 2v2/3v3 team from a new tab (Join Team -> Open Screen), allow exact non-placeholder name match!
  const mineByAnyName =
    mineByCid.length === 0 && mineByName.length === 0 && target && !isPlaceholderTeamName(target)
      ? bracket
          .filter(
            (m) =>
              m.homeTeam.trim().toUpperCase() === target ||
              m.awayTeam.trim().toUpperCase() === target,
          )
          .sort((a, b) => b.roundIndex - a.roundIndex)
      : [];
  // Prefer clientId match for Round 1 (unambiguous even when two PCs have similar names);
  // pick higher-round teamName match once advancing to Semifinals / Grand Final!
  const mine =
    mineByName.length > 0 &&
    (mineByCid.length === 0 || mineByName[0].roundIndex > mineByCid[0].roundIndex)
      ? mineByName
      : mineByCid.length > 0
        ? mineByCid
        : mineByName.length > 0
          ? mineByName
          : mineByAnyName;

  if (mine.length === 0) {
    return {
      currentMatch: null,
      mySide: null,
      myTeamName: target,
      opponentName: 'TBD',
      waitingForOpponent: true,
      waitingOnMatch: null,
      isChampion: false,
      isEliminated: false,
      hasMoreFights: true,
      finalPlacement: null,
    };
  }

  // Prefer an active/unfinished non-BYE match (including placement matches like 3rd/5th Place!) before finished ones
  const currentMatch =
    mine.find((m) => !m.isBye && m.status !== 'FINISHED') ??
    mine.find((m) => !m.isBye) ??
    mine[0];
  const mySide: 'home' | 'away' =
    clientId && currentMatch.homeClientId === clientId
      ? 'home'
      : clientId && currentMatch.awayClientId === clientId
        ? 'away'
        : currentMatch.homeTeam.trim().toUpperCase() === target
          ? 'home'
          : 'away';
  const myTeamName = mySide === 'home' ? currentMatch.homeTeam : currentMatch.awayTeam;
  const opponentName = mySide === 'home' ? currentMatch.awayTeam : currentMatch.homeTeam;

  const isGrandFinal = isGrandFinalMatch(currentMatch);
  const wonCurrent = currentMatch.status === 'FINISHED' && currentMatch.winner === mySide;
  const lostCurrent =
    currentMatch.status === 'FINISHED' &&
    currentMatch.winner !== null &&
    currentMatch.winner !== mySide;

  const hasNextFightOnWin = Boolean(currentMatch.nextMatchId);
  const hasNextFightOnLoss = Boolean(currentMatch.loserNextMatchId);
  const hasMoreFights =
    currentMatch.status !== 'FINISHED' ||
    (wonCurrent && hasNextFightOnWin) ||
    (lostCurrent && hasNextFightOnLoss);

  const isChampion = isGrandFinal && wonCurrent;
  const isEliminated = lostCurrent && !hasNextFightOnLoss;

  let finalPlacement: number | null = null;
  if (!hasMoreFights && currentMatch.status === 'FINISHED') {
    const exactPlacement = wonCurrent
      ? currentMatch.winnerPlacement
      : lostCurrent
        ? currentMatch.loserPlacement
        : undefined;
    if (exactPlacement !== undefined) finalPlacement = exactPlacement;
    else if (isGrandFinal) finalPlacement = wonCurrent ? 1 : 2;
    else if (currentMatch.placementTier === '2nd-place') finalPlacement = wonCurrent ? 2 : 3;
    else if (currentMatch.placementTier === '3rd-place') finalPlacement = wonCurrent ? 3 : 4;
    else if (currentMatch.placementTier === '5th-place') finalPlacement = wonCurrent ? 5 : 6;
    else if (currentMatch.placementTier === '7th-place') finalPlacement = wonCurrent ? 7 : 8;
  }

  const opponentIsPending = isPlaceholderTeamName(opponentName);
  const waitingForOpponent = !isChampion && !isEliminated && opponentIsPending;

  // Find which feeder match is still playing for the opposing side (winner OR loser feeder!)
  let waitingOnMatch: BracketMatch | null = null;
  if (waitingForOpponent) {
    const oppSide: 'home' | 'away' = mySide === 'home' ? 'away' : 'home';
    waitingOnMatch =
      bracket.find(
        (m) =>
          ((m.nextMatchId === currentMatch.id && m.nextSide === oppSide) ||
            (m.loserNextMatchId === currentMatch.id && m.loserNextSide === oppSide)) &&
          m.status !== 'FINISHED',
      ) ?? null;
  }

  return {
    currentMatch,
    mySide,
    myTeamName,
    opponentName,
    waitingForOpponent,
    waitingOnMatch,
    isChampion,
    isEliminated,
    hasMoreFights,
    finalPlacement,
  };
}

const PORTAL_CLIENT_ID_KEY = 'eira_portal_client_id_v1';
const PORTAL_ACTIVE_TEAM_KEY = 'eira_portal_active_team_v1';
const PORTAL_NAV_KEY = 'eira_portal_nav_v1';
const PORTAL_REJOIN_BACKUP_KEY = 'eira_portal_rejoin_backup_v1';

interface PortalRejoinBackup {
  teamName: string;
  mode: GameMode;
  targetScore: number | null;
  roomCode: string;
  matchId: string;
  roomLabel: string;
  roundTitle: string;
  side: 'home' | 'away';
  opponentName: string;
  slotId: string;
  tournamentId: string;
  bracket: BracketMatch[];
  roomCodesByMatchId?: Record<string, string>;
  gameType: 'soccer' | 'sumo';
  isFinishedOrEliminated: boolean;
  updatedAt: number;
}

function savePortalRejoinBackup(backup: PortalRejoinBackup): void {
  try {
    window.localStorage.setItem(PORTAL_REJOIN_BACKUP_KEY, JSON.stringify(backup));
  } catch {
    // ignore storage errors
  }
}

function loadPortalRejoinBackup(): PortalRejoinBackup | null {
  try {
    const raw = window.localStorage.getItem(PORTAL_REJOIN_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PortalRejoinBackup>;
    if (!parsed || typeof parsed.teamName !== 'string' || !parsed.teamName.trim()) return null;
    if (
      parsed.mode !== '2p-1v1' &&
      parsed.mode !== '2v2-cpu' &&
      parsed.mode !== '3v3-cpu' &&
      parsed.mode !== '1v1-cpu' &&
      parsed.mode !== '5v5-cpu'
    ) {
      return null;
    }
    return {
      teamName: parsed.teamName.trim().toUpperCase(),
      mode: parsed.mode,
      targetScore: parsed.targetScore !== undefined ? parsed.targetScore : null,
      roomCode: typeof parsed.roomCode === 'string' ? parsed.roomCode : '',
      matchId: typeof parsed.matchId === 'string' ? parsed.matchId : '',
      roomLabel: typeof parsed.roomLabel === 'string' ? parsed.roomLabel : 'Room 1',
      roundTitle: typeof parsed.roundTitle === 'string' ? parsed.roundTitle : 'Round 1',
      side: parsed.side === 'away' ? 'away' : 'home',
      opponentName: typeof parsed.opponentName === 'string' ? parsed.opponentName : 'TBD',
      slotId: typeof parsed.slotId === 'string' ? parsed.slotId : '',
      tournamentId: typeof parsed.tournamentId === 'string' ? parsed.tournamentId : '',
      bracket: Array.isArray(parsed.bracket) ? parsed.bracket : [],
      roomCodesByMatchId:
        parsed.roomCodesByMatchId && typeof parsed.roomCodesByMatchId === 'object'
          ? parsed.roomCodesByMatchId
          : undefined,
      gameType: parsed.gameType === 'sumo' ? 'sumo' : 'soccer',
      isFinishedOrEliminated: Boolean(parsed.isFinishedOrEliminated),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

function clearPortalRejoinBackup(): void {
  try {
    window.localStorage.removeItem(PORTAL_REJOIN_BACKUP_KEY);
  } catch {
    // ignore
  }
}

interface SavedPortalNav {
  step: PortalStep;
  mode: GameMode;
  rule: TournamentRule;
}

function loadSavedPortalNav(): SavedPortalNav | null {
  try {
    const raw = window.sessionStorage.getItem(PORTAL_NAV_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPortalNav>;
    const validStep =
      parsed.step === 'format' ||
      parsed.step === 'rule' ||
      parsed.step === 'team' ||
      parsed.step === 'duel1v1' ||
      parsed.step === 'screen';
    const validMode =
      parsed.mode === '2p-1v1' || parsed.mode === '2v2-cpu' || parsed.mode === '3v3-cpu';
    if (!validStep || !validMode) return null;
    return {
      step: parsed.step as PortalStep,
      mode: parsed.mode as GameMode,
      rule: parsed.rule === 'deathmatch' ? 'deathmatch' : 'race7',
    };
  } catch {
    return null;
  }
}

function savePortalNav(nav: SavedPortalNav): void {
  try {
    window.sessionStorage.setItem(PORTAL_NAV_KEY, JSON.stringify(nav));
  } catch {
    // ignore
  }
}

function clearPortalNav(): void {
  try {
    window.sessionStorage.removeItem(PORTAL_NAV_KEY);
  } catch {
    // ignore
  }
}

interface SavedPortalTeamSession {
  teamName: string;
  mode: GameMode;
  rule: TournamentRule;
  slotId: string;
  disconnectAllEpoch: number;
  clientId: string;
}

function getOrCreatePortalClientId(): string {
  try {
    const existing = window.localStorage.getItem(PORTAL_CLIENT_ID_KEY);
    if (existing && existing.trim()) return existing.trim();
    const fresh = `pc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    window.localStorage.setItem(PORTAL_CLIENT_ID_KEY, fresh);
    return fresh;
  } catch {
    return `pc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }
}

function savePortalTeamSession(session: SavedPortalTeamSession): void {
  try {
    window.localStorage.setItem(PORTAL_ACTIVE_TEAM_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

function loadPortalTeamSession(): SavedPortalTeamSession | null {
  try {
    const raw = window.localStorage.getItem(PORTAL_ACTIVE_TEAM_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPortalTeamSession>;
    if (!parsed || typeof parsed.teamName !== 'string' || !parsed.teamName.trim()) return null;
    return {
      teamName: parsed.teamName.trim().toUpperCase(),
      mode: parsed.mode === '2v2-cpu' || parsed.mode === '3v3-cpu' || parsed.mode === '2p-1v1' ? parsed.mode : '2v2-cpu',
      rule: parsed.rule === 'deathmatch' ? 'deathmatch' : 'race7',
      slotId: typeof parsed.slotId === 'string' ? parsed.slotId : '',
      disconnectAllEpoch: typeof parsed.disconnectAllEpoch === 'number' ? parsed.disconnectAllEpoch : 0,
      clientId: typeof parsed.clientId === 'string' ? parsed.clientId : '',
    };
  } catch {
    return null;
  }
}

function clearPortalTeamSession(): void {
  try {
    window.localStorage.removeItem(PORTAL_ACTIVE_TEAM_KEY);
  } catch {
    // ignore
  }
}

export function TournamentTeamPortal({
  onBack,
  onJoinRoomCode,
  initialRejoinOpen = false,
  onConsumeInitialRejoin,
  gameType = 'soccer',
}: TournamentTeamPortalProps) {
  const isSumoPortal = gameType === 'sumo';
  const initialNav = useRef<SavedPortalNav | null>(loadSavedPortalNav());
  const initialTeamSession = useRef<SavedPortalTeamSession | null>(loadPortalTeamSession());
  const [step, setStep] = useState<PortalStep>(() => {
    if (isSumoPortal) return 'duel1v1';
    if (initialTeamSession.current) {
      return initialTeamSession.current.mode === '2p-1v1' ? 'duel1v1' : 'screen';
    }
    const nav = initialNav.current;
    if (nav && (nav.step === 'rule' || nav.step === 'team' || nav.step === 'duel1v1')) {
      return nav.step;
    }
    return 'format';
  });
  const [selectedMode, setSelectedMode] = useState<GameMode>(
    () => (isSumoPortal ? '2p-1v1' : initialTeamSession.current?.mode ?? initialNav.current?.mode ?? '3v3-cpu'),
  );
  const [selectedRule, setSelectedRule] = useState<TournamentRule>(
    () => initialTeamSession.current?.rule ?? initialNav.current?.rule ?? 'race7',
  );
  const [teamTab, setTeamTab] = useState<TeamTab>('create');

  // Always connect to the single canonical Management Hub (?view=management)
  const tournamentId: string | null = null;
  const [tournamentState, setTournamentState] = useState<SavedTournamentState>(() =>
    loadSavedTournamentState(7, null),
  );
  const mgmtLockedMode: GameMode = isSumoPortal
    ? '2p-1v1'
    : tournamentState.eventMeta?.format ?? tournamentState.seedRooms[0]?.mode ?? '2v2-cpu';
  const mgmtLockedRule: TournamentRule =
    tournamentState.targetScore === null ? 'deathmatch' : 'race7';
  const isTournamentCreatedByMgmt = Boolean(
    tournamentState.tournamentCreated ||
      tournamentState.seedRooms.length > 0 ||
      (tournamentState.availableTournaments && tournamentState.availableTournaments.length > 0),
  );
  const openRoomSlotCount = tournamentState.seedRooms.reduce(
    (sum, r) =>
      sum +
      (isPlaceholderTeamName(r.homeTeam) ? 1 : 0) +
      (isPlaceholderTeamName(r.awayTeam) ? 1 : 0),
    0,
  );
  const [liveDuelPhase, setLiveDuelPhase] = useState<MatchPhase>('READY');
  const [, setLiveDuelCountdown] = useState<number>(0);
  const [liveSumoState, setLiveSumoState] = useState<{
    phase: 'READY' | 'POSITIONING' | 'REVEAL' | 'COUNTDOWN' | 'PLAYING' | 'ROUND_OVER' | 'MATCH_OVER';
    p1Ready: boolean;
    p2Ready: boolean;
    roundNumber: number;
  } | null>(null);
  const [liveDuelHud, setLiveDuelHud] = useState<{
    scoreHome: number;
    scoreAway: number;
    timeRemaining: number;
    overtime: boolean;
    teamHome: string;
    teamAway: string;
    spectatorCount: number;
    matchTitle?: string;
    matchStakes?: string;
    matchTone?: 'gold' | 'bronze' | 'emerald' | 'sky';
  } | null>(null);
  const [liveBrokenAllies, setLiveBrokenAllies] = useState<
    Array<{
      id: string;
      label: string;
      bodyColor: string;
      armColor: string;
      progress?: { stage: 'wheels' | 'battery'; wheelL: boolean; wheelR: boolean; bat1: boolean; bat2: boolean };
    }>
  >([]);
  const brokenAlliesSigRef = useRef<string>('');
  useEffect(() => {
    void preloadRepairRobotGlb();
  }, []);
  const [verifiedMgmtRoomCode, setVerifiedMgmtRoomCode] = useState<string>('');
  const [pcOutcomeModal, setPcOutcomeModal] = useState<{
    matchId: string;
    outcome: 'win' | 'lose' | 'champion';
    homeTeam: string;
    awayTeam: string;
    scoreHome: number;
    scoreAway: number;
    matchLabel: string;
    nextRoomLabel?: string;
    destMatchId?: string;
    opponentAlreadyHere?: boolean;
    hasMoreFights?: boolean;
    isGrandFinal?: boolean;
    subtitle?: string;
  } | null>(null);
  const [podiumOpen, setPodiumOpen] = useState<boolean>(false);
  const podiumOpenRef = useRef<boolean>(false);
  podiumOpenRef.current = podiumOpen;
  const pcOutcomeModalRef = useRef<typeof pcOutcomeModal>(null);
  pcOutcomeModalRef.current = pcOutcomeModal;
  const endSequenceFallbackTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (endSequenceFallbackTimerRef.current !== null) {
        window.clearTimeout(endSequenceFallbackTimerRef.current);
        endSequenceFallbackTimerRef.current = null;
      }
    };
  }, []);
  const lastGrandFinalOutcomeRef = useRef<typeof pcOutcomeModal>(null);
  type PortalVsOverlayData = Pick<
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
  const [vsOverlayData, setVsOverlayData] = useState<PortalVsOverlayData | null>(null);
  const shownVsKeysRef = useRef<Set<string>>(new Set());
  const pendingVsReasonRef = useRef<'tournament-start' | 'next-room' | null>(null);
  const teamRobotVisualsRef = useRef<
    Map<string, { bodyColor: string; armColor: string; playerName?: string }>
  >(new Map());
  const shownOutcomeMatchIdsRef = useRef<Set<string>>(new Set());
  const completedOutcomeMatchIdsRef = useRef<Set<string>>(new Set());
  const handedOffRoomKeysRef = useRef<Set<string>>(new Set());
  const lastDriveRelayBySlotRef = useRef<Partial<Record<PlayerSlot, number>>>({});
  const localDrivesBySlotRef = useRef<Partial<Record<PlayerSlot, DriveInput>>>({});
  const [teamArenaOpen, setTeamArenaOpen] = useState<boolean>(false);
  /** Optional BYE warmup mode (only for BYE teams when tournament has STARTED): 'prompt' | 'ai' | 'wait' */
  const [byeAiChoice, setByeAiChoice] = useState<'prompt' | 'ai' | 'wait'>('prompt');
  const activeTeamNameRef = useRef<string>('');
  const portalClientIdRef = useRef<string>(getOrCreatePortalClientId());
  const mgmtLinkedRef = useRef<boolean>(false);
  const mgmtStateSyncedRef = useRef<boolean>(false);
  const joinedDisconnectEpochRef = useRef<number>(
    Math.max(
      tournamentState.disconnectAllEpoch ?? 0,
      (() => {
        try {
          return Number(window.sessionStorage.getItem('eira_handled_disc_epoch_v1') || '0') || 0;
        } catch {
          return 0;
        }
      })(),
    ),
  );
  const joinedSlotIdRef = useRef<string>(tournamentState.activeSlotId ?? '');
  const latestTournamentStateRef = useRef<SavedTournamentState>(tournamentState);
  latestTournamentStateRef.current = tournamentState;
  const [kickedNotice, setKickedNotice] = useState<string | null>(null);
  const [roomDeletedNotice, setRoomDeletedNotice] = useState<string | null>(null);
  const handledDeletedRoomEpochRef = useRef<number>(
    Math.max(
      tournamentState.deletedRoomNotice?.epoch ?? 0,
      (() => {
        try {
          return Number(window.sessionStorage.getItem('eira_handled_del_epoch_v1') || '0') || 0;
        } catch {
          return 0;
        }
      })(),
    ),
  );
  const stepRef = useRef<PortalStep>(step);
  stepRef.current = step;
  const selectedModeRef = useRef<GameMode>(selectedMode);
  selectedModeRef.current = selectedMode;
  const selectedRuleRef = useRef<TournamentRule>(selectedRule);
  selectedRuleRef.current = selectedRule;
  const lastLocalP1ProfileRef = useRef<{
    playerName: string;
    bodyColor: string;
    armColor: string;
  } | null>(null);

  // Create Team form state (rule is fixed from Step 2: Race to 7 or Team Deathmatch — no custom score input!)
  const [teamNameInput, setTeamNameInput] = useState('');
  const [formError, setFormError] = useState('');

  // Join by Room Code state
  const [joinCodeInput, setJoinCodeInput] = useState('');

  // Active Dedicated Team Screen state
  const [activeTeamName, setActiveTeamName] = useState<string>('');
  const [transferBanner, setTransferBanner] = useState<string | null>(null);
  const [bracketModalOpen, setBracketModalOpen] = useState<boolean>(false);
  const [playerHistoryOpen, setPlayerHistoryOpen] = useState<boolean>(false);
  const lastSavedHistorySigRef = useRef<string>('');
  const [bracketCategoryTab, setBracketCategoryTab] = useState<GameMode | 'all'>('all');
  const [bracketViewTab, setBracketViewTab] = useState<'bracket' | 'leaderboard' | 'history'>(
    'bracket',
  );
  const [portalHistoryDateFilter, setPortalHistoryDateFilter] = useState<string>('all');
  const [selectedArchivedId, setSelectedArchivedId] = useState<string | null>(null);
  const [inlineSpectateTarget, setInlineSpectateTarget] = useState<{
    roomCode: string;
    label: string;
    mode: GameMode;
    homeTeam: string;
    awayTeam: string;
  } | null>(null);
  const [inlineSpecCamera, setInlineSpecCamera] = useState<CameraMode>('overhead');
  const [inlineSpecFlipped, setInlineSpecFlipped] = useState<boolean>(false);
  const [inlineSpecConn, setInlineSpecConn] = useState<'connecting' | 'connected' | 'disconnected'>(
    'connecting',
  );
  const [inlineSpecHud, setInlineSpecHud] = useState<{
    phase: MatchPhase;
    scoreHome: number;
    scoreAway: number;
    timeRemaining: number;
    countdownInt: number;
    overtime: boolean;
    teamHome: string;
    teamAway: string;
  } | null>(null);
  const inlineSpecCanvasRef = useRef<HTMLDivElement>(null);
  const inlineSpecSceneRef = useRef<SoccerArenaSceneController | null>(null);
  const inlineSpecFrameRef = useRef<SpectatorStateSnapshot | null>(null);
  const inlineSpecInterpRef = useRef<SnapshotInterpolator>(new SnapshotInterpolator());
  const inlineSpecMatchRef = useRef<MatchState | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState<boolean>(false);
  const [rejoinModalOpen, setRejoinModalOpen] = useState<boolean>(Boolean(initialRejoinOpen));
  const [rejoinFormatFilter, setRejoinFormatFilter] = useState<
    'all' | '2p-1v1' | '2v2-cpu' | '3v3-cpu'
  >('all');
  const prevMatchIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!initialRejoinOpen) return;
    setRejoinModalOpen(true);
    onConsumeInitialRejoin?.();
  }, [initialRejoinOpen, onConsumeInitialRejoin]);

  // 1v1 Instant-QR state (1 phone scans -> removes P2 on phone -> shows Team/Name -> opens live 3D Waiting Arena!)
  const [duelP1Name, setDuelP1Name] = useState<string>('');
  const [duelP1Team, setDuelP1Team] = useState<string>('');
  const [duelArenaOpen, setDuelArenaOpen] = useState<boolean>(false);
  const [duelCameraMode, setDuelCameraMode] = useState<CameraMode>('overhead');
  const [duelFlippedOverhead, setDuelFlippedOverhead] = useState<boolean>(false);
  const duelCameraModeRef = useRef<CameraMode>(duelCameraMode);
  duelCameraModeRef.current = duelCameraMode;
  const duelFlippedOverheadRef = useRef<boolean>(duelFlippedOverhead);
  duelFlippedOverheadRef.current = duelFlippedOverhead;
  const duelFlipAutoAppliedSideRef = useRef<'home' | 'away' | null>(null);
  const [duelMuted, setDuelMuted] = useState<boolean>(() => isSoundMuted());
  const [duelGfxQuality, setDuelGfxQuality] = useState<GraphicsQuality>(() =>
    getStoredGraphicsQuality(),
  );
  const [duelFullscreen, setDuelFullscreen] = useState<boolean>(false);
  const [duelSettingsOpen, setDuelSettingsOpen] = useState<boolean>(false);
  const [duelSettingsTab, setDuelSettingsTab] = useState<'team' | 'camera' | 'phone'>('team');
  const [duelTeamNameDraft, setDuelTeamNameDraft] = useState<string>('');
  const [duelBodyColor, setDuelBodyColor] = useState<string>('#F05A1A');
  const [duelArmColor, setDuelArmColor] = useState<string>('#F8FAFC');
  const [duelColorPart, setDuelColorPart] = useState<'body' | 'arm'>('body');
  const [duelColorWheelOpen, setDuelColorWheelOpen] = useState<boolean>(false);
  const duelRegisteredRef = useRef<{ p1: string }>({ p1: '' });
  const duelDriveRef = useRef<DriveInput>({
    throttle: 0,
    turn: 0,
    speedLevel: DEFAULT_SPEED_LEVEL,
    controlMode: 'car',
  });
  const duelMatchRef = useRef<MatchState | null>(null);
  const portalRootRef = useRef<HTMLDivElement>(null);
  const duelArenaWrapRef = useRef<HTMLDivElement>(null);
  const duelCanvasRef = useRef<HTMLDivElement>(null);
  const duelSceneRef = useRef<SoccerArenaSceneController | null>(null);
  const mgmtSpecFrameRef = useRef<SpectatorStateSnapshot | null>(null);
  const mgmtSpecFrameAtRef = useRef<number>(0);
  const mgmtInterpRef = useRef<SnapshotInterpolator>(new SnapshotInterpolator());
  const mgmtSpecClientRef = useRef<SpectatorClient | null>(null);
  const failoverHostRef = useRef<ArenaWirelessHost | null>(null);
  const failoverActiveRef = useRef<boolean>(false);
  const failoverDrivesRef = useRef<Partial<Record<PlayerSlot, DriveInput>>>({});
  const failoverReadySlotsRef = useRef<Partial<Record<PlayerSlot, boolean>>>({});
  const failoverPrePausePhaseRef = useRef<MatchPhase | null>(null);
  const failoverTeamNamesRef = useRef<{ home: string; away: string }>({ home: 'HOME', away: 'AWAY' });
  const failoverSumoRef = useRef<SumoMatchState | null>(null);
  const failoverMetaRef = useRef<{
    matchId: string;
    matchLabel: string;
    mode: GameMode;
    targetScore: number | null;
    homeTeam: string;
    awayTeam: string;
    homeIsCpu: boolean;
    awayIsCpu: boolean;
    homeCpuDiff: CpuDifficulty;
    awayCpuDiff: CpuDifficulty;
    finishedHandled: boolean;
  } | null>(null);
  const failoverAdvanceTimerRef = useRef<number | null>(null);
  const failoverForceAutoRef = useRef<boolean>(false);
  const FAILOVER_RETIRING_HOST_KEEPALIVE_MS = 30000;
  type RetiringTransferDirective = {
    targetRoomCode: string;
    targetSlot: PlayerSlot;
    targetMode: GameMode;
    bannerText: string;
    meta: TransferSlotMeta;
  };
  type RetiringHostPayload = {
    bracketItems: SpectatorBracketItem[];
    bySlot: Partial<Record<PlayerSlot, RetiringTransferDirective>>;
    byTeam: Record<string, RetiringTransferDirective>;
    championBySlot?: Partial<
      Record<
        PlayerSlot,
        {
          championName: string;
          scoreHome: number;
          scoreAway: number;
          message: string;
          spectatorRoomCode?: string;
        }
      >
    >;
  };
  const retiringFailoverHostsRef = useRef<
    Array<{ host: ArenaWirelessHost; timer: number }>
  >([]);
  const retiringHostTransfersMapRef = useRef<Map<ArenaWirelessHost, RetiringHostPayload>>(
    new Map(),
  );
  const pendingFailoverDestReadyRef = useRef<{
    roomCode: string;
    bracketItems: SpectatorBracketItem[];
    dispatch: () => void;
    fallbackTimer: number;
  } | null>(null);
  const promoteFailoverNowRef = useRef<(() => void) | null>(null);
  const yieldFailoverToMgmtRef = useRef<(() => void) | null>(null);
  const failoverMgmtYieldedKeyRef = useRef<string>('');
  const duelArenaOpenRef = useRef<boolean>(duelArenaOpen);
  duelArenaOpenRef.current = duelArenaOpen;
  const teamArenaOpenRef = useRef<boolean>(teamArenaOpen);
  teamArenaOpenRef.current = teamArenaOpen;
  const [failoverHosting, setFailoverHosting] = useState<boolean>(false);
  const [failoverHostStatus, setFailoverHostStatus] = useState<WirelessHostStatus | null>(null);
  const failoverHostStatusRef = useRef<WirelessHostStatus | null>(null);
  const [failoverHandoffGrace, setFailoverHandoffGrace] = useState<boolean>(false);
  const failoverHandoffTimerRef = useRef<number | null>(null);
  const failoverPreLobbyRef = useRef<LobbySnapshot | null>(null);
  const mgmtLobbyRef = useRef<LobbySnapshot | null>(null);

  // Tekken-style Broadcast Cinematics + 8.0s Slow-Mo Highlight Replay + Ultron Voice Announcer (Soccer & Sumo)
  const broadcast = useMatchBroadcastSequence();
  const broadcastRef = useRef(broadcast);
  broadcastRef.current = broadcast;
  const replayBufferRef = useRef<ReplayRingBuffer<PortalReplaySnapshot>>(
    new ReplayRingBuffer<PortalReplaySnapshot>(200, 33),
  );
  const frozenHighlightRef = useRef<Array<ReplayFrame<PortalReplaySnapshot>>>([]);
  const replayRenderMatchRef = useRef<MatchState | null>(null);
  const introHoldControlsRef = useRef<boolean>(false);
  const lastIntroTriggerKeyRef = useRef<string>('');
  const prevLiveDuelPhaseRef = useRef<MatchPhase>('READY');
  const prevLiveSumoPhaseRef = useRef<SpectatorStateSnapshot['sumoPhase'] | undefined>(undefined);
  const pendingOutcomeModalRef = useRef<typeof pcOutcomeModal>(null);
  const endSequenceMatchIdsRef = useRef<Set<string>>(new Set());

  // Unlock Ultron speechSynthesis + Web Audio on first user interaction inside the portal
  useEffect(() => {
    const unlock = () => unlockRobotAnnouncer();
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    window.addEventListener('keydown', unlock, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);
  const lastHubStateAtRef = useRef<number>(Date.now());
  const lastRemoteMgmtStateAtRef = useRef<number>(0);

  // WebRTC Host + QR state for the Team's Screen
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [hostStatus, setHostStatus] = useState<WirelessHostStatus | null>(null);
  const hostStatusRef = useRef<WirelessHostStatus | null>(null);
  const [mgmtLobby, setMgmtLobby] = useState<LobbySnapshot | null>(null);
  const [mgmtLinked, setMgmtLinked] = useState<boolean>(false);
  const [mgmtHostOnline, setMgmtHostOnline] = useState<boolean>(false);
  const mgmtHostOnlineRef = useRef<boolean>(false);
  const hostRef = useRef<ArenaWirelessHost | null>(null);
  const mgmtClientRef = useRef<ManagementHubClient | null>(null);

  const destroyRetiringFailoverHosts = useCallback((notifyDeletedMsg?: string) => {
    if (pendingFailoverDestReadyRef.current) {
      window.clearTimeout(pendingFailoverDestReadyRef.current.fallbackTimer);
      pendingFailoverDestReadyRef.current = null;
    }
    const entries = retiringFailoverHostsRef.current.splice(
      0,
      retiringFailoverHostsRef.current.length,
    );
    for (const entry of entries) {
      window.clearTimeout(entry.timer);
      retiringHostTransfersMapRef.current.delete(entry.host);
      if (notifyDeletedMsg) {
        try {
          entry.host.notifyRoomDeleted(notifyDeletedMsg);
        } catch {
          // ignore
        }
        window.setTimeout(() => {
          try {
            entry.host.destroy();
          } catch {
            // ignore
          }
        }, 120);
      } else {
        try {
          entry.host.destroy({ silent: true });
        } catch {
          // ignore
        }
      }
    }
  }, []);

  const destroyHost = useCallback(() => {
    if (hostRef.current) {
      hostRef.current.destroy();
      hostRef.current = null;
    }
    hostStatusRef.current = null;
    setHostStatus(null);
    setQrDataUrl('');
  }, []);

  useEffect(() => {
    return () => {
      destroyRetiringFailoverHosts();
      destroyHost();
    };
  }, [destroyHost, destroyRetiringFailoverHosts]);

  const handleIncomingHubState = useCallback((incoming: SavedTournamentState) => {
    if (!incoming || !Array.isArray(incoming.seedRooms)) return;
    lastHubStateAtRef.current = Date.now();

    const isCurrentlyJoined =
      stepRef.current === 'duel1v1' ||
      stepRef.current === 'screen' ||
      Boolean(activeTeamNameRef.current);

    if (!isCurrentlyJoined) {
      setTournamentState(incoming);
      joinedDisconnectEpochRef.current =
        incoming.disconnectAllEpoch ?? joinedDisconnectEpochRef.current;
      joinedSlotIdRef.current = incoming.activeSlotId ?? joinedSlotIdRef.current;
      if (incoming.deletedRoomNotice?.epoch) {
        handledDeletedRoomEpochRef.current = Math.max(
          handledDeletedRoomEpochRef.current,
          incoming.deletedRoomNotice.epoch,
        );
      }
      return;
    }

    // Keep joinedSlotIdRef populated even when landing directly on 'duel1v1' / 'screen'
    // (before scanning QR or registering a team) so tournament deletion always matches this slot!
    if (!joinedSlotIdRef.current && incoming.activeSlotId && !incoming.deletedSlotId) {
      joinedSlotIdRef.current = incoming.activeSlotId;
    }

    const incomingEpoch = incoming.disconnectAllEpoch ?? 0;
    const epochAdvanced = incomingEpoch > 0 && incomingEpoch > joinedDisconnectEpochRef.current;
    const slotChanged =
      Boolean(joinedSlotIdRef.current) &&
      Boolean(incoming.activeSlotId) &&
      incoming.activeSlotId !== joinedSlotIdRef.current;
    const inActiveArena =
      duelArenaOpenRef.current || teamArenaOpenRef.current || failoverActiveRef.current;

    const deletedNotice = incoming.deletedRoomNotice;
    const myNormTeam = activeTeamNameRef.current.trim().toUpperCase();
    const myCid = portalClientIdRef.current;
    // If the player renamed their group/team on their Phone Controller and Management broadcast the updated bracket,
    // immediately mirror that renamed team name into this player's screen header & activeTeamName!
    if (myCid) {
      const myMatchByCid = incoming.bracket.find(
        (bm) => !bm.isBye && (bm.homeClientId === myCid || bm.awayClientId === myCid),
      );
      if (myMatchByCid) {
        const syncedName = (
          myMatchByCid.homeClientId === myCid ? myMatchByCid.homeTeam : myMatchByCid.awayTeam
        )
          .trim()
          .toUpperCase();
        if (syncedName && syncedName !== 'TBD' && syncedName !== myNormTeam) {
          activeTeamNameRef.current = syncedName;
          setActiveTeamName(syncedName);
          setDuelP1Team(syncedName);
        }
      }
    }
    // Never fire a false "Room Deleted" or "Tournament Deleted" kick if this PC's team/clientId is STILL present in a non-finished bracket match!
    const stillActiveInBracket = incoming.bracket.some(
      (bm) =>
        !bm.isBye &&
        bm.status !== 'FINISHED' &&
        ((myCid && (bm.homeClientId === myCid || bm.awayClientId === myCid)) ||
          (myNormTeam &&
            (bm.homeTeam.trim().toUpperCase() === myNormTeam ||
              bm.awayTeam.trim().toUpperCase() === myNormTeam))),
    );
    // Also detect if our team/clientId is present anywhere in this bracket (including FINISHED Grand Final / Walkover)!
    const presentInBracket =
      stillActiveInBracket ||
      incoming.bracket.some(
        (bm) =>
          !bm.isBye &&
          ((myCid && (bm.homeClientId === myCid || bm.awayClientId === myCid)) ||
            (myNormTeam &&
              (bm.homeTeam.trim().toUpperCase() === myNormTeam ||
                bm.awayTeam.trim().toUpperCase() === myNormTeam))),
      );

    const disconnectReasonLower = (incoming.disconnectAllReason ?? '').toLowerCase();
    const deletedOtherSlotOnly =
      Boolean(incoming.deletedSlotId) &&
      Boolean(joinedSlotIdRef.current) &&
      incoming.deletedSlotId !== joinedSlotIdRef.current;
    const explicitlyDeletedMySlot =
      (Boolean(incoming.deletedSlotId) &&
        Boolean(joinedSlotIdRef.current) &&
        incoming.deletedSlotId === joinedSlotIdRef.current) ||
      (!deletedOtherSlotOnly &&
        !stillActiveInBracket &&
        epochAdvanced &&
        (disconnectReasonLower.includes('deleted') ||
          disconnectReasonLower.includes('reset') ||
          disconnectReasonLower.includes('canceled')));

    // Compute deletedRoomMatchesMe BEFORE slotChanged / failover guards so single-team removal,
    // disqualification, or room deletion is NEVER swallowed by a brief failover state!
    const deletedNoticeMatchesCid =
      Boolean(deletedNotice) &&
      Boolean(myCid) &&
      deletedNotice!.clientIds.includes(myCid);
    const deletedNoticeMatchesTeam =
      Boolean(deletedNotice) &&
      Boolean(myNormTeam) &&
      deletedNotice!.teamNames.some((n) => n.trim().toUpperCase() === myNormTeam);
    const deletedRoomMatchesMe =
      Boolean(deletedNotice) &&
      !stillActiveInBracket &&
      deletedNotice!.epoch > handledDeletedRoomEpochRef.current &&
      (deletedNoticeMatchesCid || (!slotChanged && deletedNoticeMatchesTeam));

    // When Management switches to view another tournament slot, NEVER kick players or overwrite their active tournament!
    // However, if our team/clientId IS present in incoming.bracket (e.g. Grand Final Walkover or newly assigned slot ID),
    // adopt the incoming slot ID and apply the update cleanly; otherwise hydrate our joined slot from syncedSlots!
    if (slotChanged && !explicitlyDeletedMySlot && !deletedRoomMatchesMe) {
      if (presentInBracket) {
        if (incoming.activeSlotId) {
          joinedSlotIdRef.current = incoming.activeSlotId;
        }
      } else if (inActiveArena || Boolean(myNormTeam)) {
        const mySyncedSlot = incoming.syncedSlots?.find((s) => s.id === joinedSlotIdRef.current);
        if (mySyncedSlot && Array.isArray(mySyncedSlot.bracket) && mySyncedSlot.bracket.length > 0) {
          setTournamentState((prev) => ({
            ...prev,
            bracket: mySyncedSlot.bracket,
            seedRooms: mySyncedSlot.seedRooms ?? prev.seedRooms,
            tournamentStatus: mySyncedSlot.tournamentStatus ?? prev.tournamentStatus,
            topPlacersCount: mySyncedSlot.topPlacersCount ?? prev.topPlacersCount,
          }));
        }
        return;
      } else if (incoming.activeSlotId) {
        // Still sitting unregistered on Scan QR (duel1v1): follow the active tournament slot so a later delete matches!
        joinedSlotIdRef.current = incoming.activeSlotId;
      }
    }

    // While autonomous failover is running, never let stale/empty incoming hub snapshots clobber our local bracket progression,
    // EXCEPT when Management explicitly deleted our tournament, removed/disqualified our team/room,
    // OR delivered our team's live/FINISHED bracket progression (including Grand Final Walkover)!
    const incomingHasFinishedGrandFinal = incoming.bracket.some(
      (bm) => isGrandFinalMatch(bm) && bm.status === 'FINISHED' && bm.winner !== null,
    );
    if (
      failoverActiveRef.current &&
      !explicitlyDeletedMySlot &&
      !deletedRoomMatchesMe &&
      !presentInBracket &&
      incoming.tournamentStatus !== 'FINISHED' &&
      !incomingHasFinishedGrandFinal
    ) {
      return;
    }

    // If Management finished our current failover match (e.g. Walkover while failover briefly activated),
    // yield failover immediately so failover physics never overwrites the final result with 0-0 READY!
    if (failoverActiveRef.current && !explicitlyDeletedMySlot && !deletedRoomMatchesMe) {
      const activeFailoverMatchId = failoverMetaRef.current?.matchId;
      const failoverMatchFinishedInIncoming =
        incoming.tournamentStatus === 'FINISHED' ||
        (Boolean(activeFailoverMatchId) &&
          incoming.bracket.some(
            (bm) => bm.id === activeFailoverMatchId && bm.status === 'FINISHED' && bm.winner !== null,
          ));
      if (failoverMatchFinishedInIncoming) {
        yieldFailoverToMgmtRef.current?.();
      }
    }

    setTournamentState(incoming);

    if ((!myNormTeam || stillActiveInBracket) && !deletedRoomMatchesMe && deletedNotice?.epoch) {
      handledDeletedRoomEpochRef.current = Math.max(
        handledDeletedRoomEpochRef.current,
        deletedNotice.epoch,
      );
    }

    const teardownActiveHostsForNotice = (noticeMsg: string) => {
      destroyRetiringFailoverHosts(noticeMsg);
      if (failoverAdvanceTimerRef.current !== null) {
        window.clearTimeout(failoverAdvanceTimerRef.current);
        failoverAdvanceTimerRef.current = null;
      }
      if (failoverHandoffTimerRef.current !== null) {
        window.clearTimeout(failoverHandoffTimerRef.current);
        failoverHandoffTimerRef.current = null;
      }
      if (failoverHostRef.current) {
        const fHostToClose = failoverHostRef.current;
        failoverHostRef.current = null;
        try {
          fHostToClose.notifyRoomDeleted(noticeMsg);
        } catch {
          // ignore
        }
        window.setTimeout(() => {
          try {
            fHostToClose.destroy();
          } catch {
            // ignore
          }
        }, 120);
      }
      failoverActiveRef.current = false;
      failoverDrivesRef.current = {};
      failoverReadySlotsRef.current = {};
      failoverPrePausePhaseRef.current = null;
      failoverSumoRef.current = null;
      failoverMetaRef.current = null;
      failoverHostStatusRef.current = null;
      failoverPreLobbyRef.current = null;
      setFailoverHandoffGrace(false);
      setFailoverHostStatus(null);
      setFailoverHosting(false);

      if (hostRef.current) {
        const localHostToClose = hostRef.current;
        hostRef.current = null;
        hostStatusRef.current = null;
        setHostStatus(null);
        setQrDataUrl('');
        try {
          localHostToClose.notifyRoomDeleted(noticeMsg);
        } catch {
          // ignore
        }
        window.setTimeout(() => {
          try {
            localHostToClose.destroy();
          } catch {
            // ignore
          }
        }, 120);
      } else {
        destroyHost();
      }
      try {
        mgmtSpecClientRef.current?.disconnect();
      } catch {
        // ignore
      }
      mgmtSpecClientRef.current = null;
      mgmtSpecFrameRef.current = null;
      mgmtInterpRef.current.reset();
    };

    if (deletedRoomMatchesMe && deletedNotice) {
      handledDeletedRoomEpochRef.current = deletedNotice.epoch;
      try {
        window.sessionStorage.setItem('eira_handled_del_epoch_v1', String(deletedNotice.epoch));
      } catch {
        // ignore
      }
      const noticeMsg =
        deletedNotice.reason || `${deletedNotice.label} has been deleted by Management.`;
      clearPortalTeamSession();
      clearPortalRejoinBackup();
      clearPortalNav();
      teardownActiveHostsForNotice(noticeMsg);

      activeTeamNameRef.current = '';
      setActiveTeamName('');
      duelRegisteredRef.current = { p1: '' };
      handedOffRoomKeysRef.current.clear();
      localDrivesBySlotRef.current = {};
      shownOutcomeMatchIdsRef.current.clear();
      completedOutcomeMatchIdsRef.current.clear();
      prevMatchIdRef.current = null;
      setDuelP1Team('');
      setDuelArenaOpen(false);
      setTeamArenaOpen(false);
      setLeaveConfirmOpen(false);
      setRoomDeletedNotice(noticeMsg);
      return;
    }

    if (explicitlyDeletedMySlot || epochAdvanced || slotChanged) {
      // Never kick the player if they are still active in the bracket OR currently in a live/started arena
      // unless Management EXPLICITLY deleted THEIR specific tournament slot!
      if (stillActiveInBracket || (inActiveArena && !explicitlyDeletedMySlot)) {
        if (epochAdvanced) {
          joinedDisconnectEpochRef.current = Math.max(
            joinedDisconnectEpochRef.current,
            incomingEpoch,
          );
        }
        return;
      }

      if (!explicitlyDeletedMySlot) {
        return;
      }

      joinedDisconnectEpochRef.current = Math.max(joinedDisconnectEpochRef.current, incomingEpoch);
      try {
        window.sessionStorage.setItem(
          'eira_handled_disc_epoch_v1',
          String(joinedDisconnectEpochRef.current),
        );
      } catch {
        // ignore
      }
      joinedSlotIdRef.current = incoming.activeSlotId ?? '';
      const noticeMsg =
        incoming.disconnectAllReason ||
        'This tournament has been deleted by Management.';

      // Force-disconnect all local/failover phone controllers & clear portal session — no auto-rejoin!
      clearPortalTeamSession();
      clearPortalRejoinBackup();
      clearPortalNav();
      teardownActiveHostsForNotice(noticeMsg);

      activeTeamNameRef.current = '';
      setActiveTeamName('');
      duelRegisteredRef.current = { p1: '' };
      handedOffRoomKeysRef.current.clear();
      localDrivesBySlotRef.current = {};
      shownOutcomeMatchIdsRef.current.clear();
      completedOutcomeMatchIdsRef.current.clear();
      prevMatchIdRef.current = null;
      setDuelP1Team('');
      setDuelArenaOpen(false);
      setTeamArenaOpen(false);
      setLeaveConfirmOpen(false);
      setStep(isSumoPortal ? 'duel1v1' : 'format');
      setKickedNotice(noticeMsg);
      setRoomDeletedNotice(noticeMsg);
    }
  }, [destroyHost, destroyRetiringFailoverHosts, isSumoPortal]);

  // Live cross-tab sync with Management (?view=management&tid=XXXXXX) via BroadcastChannel + storage events
  useEffect(() => {
    const storageKey = getTournamentStorageKey(tournamentId);
    const syncChannel = getTournamentSyncChannel(tournamentId);
    const refreshFromStorage = () => {
      handleIncomingHubState(loadSavedTournamentState(7, tournamentId));
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey) {
        refreshFromStorage();
      }
    };
    window.addEventListener('storage', onStorage);

    let ch: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        ch = new BroadcastChannel(syncChannel);
        ch.onmessage = (ev) => {
          if (ev.data?.type === 'TOURNAMENT_STATE_SYNC' && ev.data.payload) {
            handleIncomingHubState(ev.data.payload as SavedTournamentState);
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
  }, [tournamentId, handleIncomingHubState]);

  // Cross-device live sync with Management (?view=management) via Cloudflare Edge WebSocket!
  useEffect(() => {
    setMgmtLinked(false);
    mgmtLinkedRef.current = false;
    mgmtHostOnlineRef.current = false;
    setMgmtHostOnline(false);
    mgmtStateSyncedRef.current = false;
    let disposed = false;
    const probeMgmtHostLive = () => {
      void checkManagementHubHostOnline(tournamentId).then((online) => {
        if (disposed || online === null) return;
        mgmtHostOnlineRef.current = online;
        setMgmtHostOnline(online);
      });
    };
    const client = connectToManagementHub({
      tournamentId,
      onState: (raw) => {
        const incoming = raw as SavedTournamentState;
        if (incoming && Array.isArray(incoming.seedRooms)) {
          mgmtStateSyncedRef.current = true;
          lastRemoteMgmtStateAtRef.current = Date.now();
          handleIncomingHubState(incoming);
        }
      },
      onConnectedChange: (ok) => {
        mgmtLinkedRef.current = ok;
        setMgmtLinked(ok);
        if (ok) {
          probeMgmtHostLive();
        } else {
          mgmtHostOnlineRef.current = false;
          setMgmtHostOnline(false);
        }
      },
      onHostOnline: () => {
        mgmtHostOnlineRef.current = true;
        setMgmtHostOnline(true);
        // Re-link / reclaim if THIS PC is actively joined in the SAME tournament slot and was NOT disconnected by Management!
        const team = activeTeamNameRef.current;
        const curState = latestTournamentStateRef.current;
        if (!team) return;
        if (
          joinedSlotIdRef.current &&
          curState.activeSlotId &&
          curState.activeSlotId !== joinedSlotIdRef.current
        ) {
          return;
        }
        if ((curState.disconnectAllEpoch ?? 0) > joinedDisconnectEpochRef.current) {
          return;
        }
        handedOffRoomKeysRef.current.clear();
        const isLockedOrActive =
          Boolean(curState.tournamentLocked) || hasTournamentStartedOrProgressed(curState);
        if (isLockedOrActive) {
          client.sendCommand({
            kind: 'reclaim_team',
            teamName: team,
            mode: selectedModeRef.current,
            clientId: portalClientIdRef.current,
          });
          if (stepRef.current === 'duel1v1') {
            const localSt = hostStatusRef.current;
            const localDuelConnected = Boolean(
              localSt?.connectedSlots.p1 || localSt?.connectedSlots.p2,
            );
            if (localDuelConnected) {
              const prof = lastLocalP1ProfileRef.current;
              window.setTimeout(() => {
                const stNow = hostStatusRef.current;
                if (!stNow?.connectedSlots.p1 && !stNow?.connectedSlots.p2) return;
                client.sendCommand({
                  kind: 'relay_player_connect',
                  teamName: activeTeamNameRef.current || team,
                  slot: 'p1',
                  connected: true,
                  playerName: prof?.playerName || team,
                  bodyColor: prof?.bodyColor,
                  armColor: prof?.armColor,
                  clientId: portalClientIdRef.current,
                });
              }, 300);
            }
          }
          return;
        }
        const targetScore = ruleToTargetScore(selectedRuleRef.current, selectedModeRef.current);
        if (stepRef.current === 'duel1v1') {
          client.sendCommand({
            kind: 'register_1v1',
            homeName: team,
            targetScore,
            clientId: portalClientIdRef.current,
          });
          const localSt = hostStatusRef.current;
          const localDuelConnected = Boolean(
            localSt?.connectedSlots.p1 || localSt?.connectedSlots.p2,
          );
          if (localDuelConnected) {
            const prof = lastLocalP1ProfileRef.current;
            window.setTimeout(() => {
              const stNow = hostStatusRef.current;
              if (!stNow?.connectedSlots.p1 && !stNow?.connectedSlots.p2) return;
              client.sendCommand({
                kind: 'relay_player_connect',
                teamName: activeTeamNameRef.current || team,
                slot: 'p1',
                connected: true,
                playerName: prof?.playerName || team,
                bodyColor: prof?.bodyColor,
                armColor: prof?.armColor,
                clientId: portalClientIdRef.current,
              });
              if (prof) {
                client.sendCommand({
                  kind: 'update_robot_profile',
                  teamName: activeTeamNameRef.current || team,
                  slot: 'p1',
                  bodyColor: prof.bodyColor,
                  armColor: prof.armColor,
                  playerName: prof.playerName,
                  clientId: portalClientIdRef.current,
                });
              }
            }, 300);
          }
        } else if (stepRef.current === 'screen') {
          client.sendCommand({
            kind: 'register_team',
            teamName: team,
            mode: selectedModeRef.current,
            targetScore,
            clientId: portalClientIdRef.current,
          });
        }
      },
    });
    mgmtClientRef.current = client;
    return () => {
      disposed = true;
      mgmtLinkedRef.current = false;
      mgmtHostOnlineRef.current = false;
      setMgmtHostOnline(false);
      mgmtStateSyncedRef.current = false;
      client.disconnect();
      mgmtClientRef.current = null;
    };
  }, [tournamentId]);

  const selectedTargetScore =
    tournamentState.targetScore !== undefined
      ? tournamentState.targetScore
      : ruleToTargetScore(selectedRule, selectedMode);

  // Active non-eliminated teams across ALL formats (1v1, 2v2, 3v3) for instant crash/back/reboot rejoin.
  // Merges: (a) live tournamentState.bracket, (b) active slots from loadAllTournaments(), and
  // (c) persistent localStorage backup (eira_portal_rejoin_backup_v1), deduplicated by normalized teamName!
  const rejoinableTeams = useMemo(() => {
    const dedup = new Map<string, RejoinableTeamEntry>();
    const addEntry = (entry: RejoinableTeamEntry) => {
      const key = `${entry.mode}::${entry.teamName.trim().toUpperCase()}`;
      if (!dedup.has(key)) dedup.set(key, entry);
    };

    // (a) Current live tournament bracket
    for (const entry of listActiveRejoinableTeams(tournamentState.bracket)) {
      addEntry(entry);
    }

    // (b) Active slots persisted in erovoutika_tournaments_list_v1 matching this arena's gameType
    try {
      const bundle = loadAllTournaments(tournamentState);
      for (const slot of bundle.slots) {
        const slotGame = slot.gameType ?? slot.eventMeta?.gameType ?? 'soccer';
        if (isSumoPortal ? slotGame !== 'sumo' : slotGame !== 'soccer') continue;
        if (slot.tournamentStatus === 'FINISHED') continue;
        for (const entry of listActiveRejoinableTeams(slot.bracket)) {
          addEntry(entry);
        }
      }
    } catch {
      // ignore storage errors
    }

    // (c) Persistent localStorage portal rejoin backup (survives Management close or browser reload!)
    const backup = loadPortalRejoinBackup();
    const backupFresh =
      backup &&
      !backup.isFinishedOrEliminated &&
      backup.gameType === (isSumoPortal ? 'sumo' : 'soccer') &&
      Date.now() - backup.updatedAt < 12 * 60 * 60 * 1000;
    if (backupFresh && backup) {
      const fromBackupBracket =
        backup.bracket.length > 0 ? listActiveRejoinableTeams(backup.bracket) : [];
      if (fromBackupBracket.length > 0) {
        for (const entry of fromBackupBracket) {
          addEntry(entry);
        }
      } else if (!isPlaceholderTeamName(backup.teamName)) {
        addEntry({
          teamName: backup.teamName,
          mode: backup.mode,
          targetScore: backup.targetScore,
          matchId: backup.matchId || 'r0-m0',
          roomId: 1,
          roomLabel: backup.roomLabel || 'Room 1',
          roundTitle: backup.roundTitle || 'Round 1',
          side: backup.side,
          opponentName: backup.opponentName || 'TBD',
          waitingForOpponent: isPlaceholderTeamName(backup.opponentName || 'TBD'),
          status: 'LIVE',
          players: [],
          scoreHome: 0,
          scoreAway: 0,
        });
      }
    }

    return Array.from(dedup.values());
  }, [tournamentState, isSumoPortal, rejoinModalOpen]);
  const tournamentProtected = useMemo(
    () => hasTournamentStartedOrProgressed(tournamentState),
    [tournamentState],
  );

  // Filter bracket strictly to the selected match format & rule (1v1 shows ONLY 1v1, 2v2 ONLY 2v2, 3v3 ONLY 3v3)
  const formatBracket = useMemo(
    () =>
      tournamentState.bracket.filter(
        (m) => m.mode === selectedMode && m.targetScore === selectedTargetScore,
      ),
    [tournamentState.bracket, selectedMode, selectedTargetScore],
  );

  // Resolve this team's current bracket match & auto-transfer state on the SAME screen
  const progress = useMemo(
    () =>
      activeTeamName || step === 'duel1v1'
        ? resolveTeamBracketProgress(formatBracket, activeTeamName, portalClientIdRef.current)
        : null,
    [formatBracket, activeTeamName, step],
  );

  // Strictly identify BYE teams (Round-1 solo room with TBD opponent OR team that passed a BYE node and is waiting)
  const isByeTeam = useMemo(() => {
    if (!progress?.waitingForOpponent || progress.isEliminated || progress.isChampion || !progress.currentMatch) {
      return false;
    }
    if (progress.currentMatch.roundIndex === 0) return true;
    const clean = (progress.myTeamName || activeTeamName).trim().toUpperCase();
    if (!clean) return false;
    return formatBracket.some(
      (m) =>
        m.isBye &&
        (m.homeTeam.trim().toUpperCase() === clean || m.awayTeam.trim().toUpperCase() === clean),
    );
  }, [progress, formatBracket, activeTeamName]);

  // Once the tournament has started, paused, finished, progressed past Round 1, or Management lobby reports
  // tournamentStarted=true, NEVER regress back to pre-tournament "STANDBY · WAITING FOR MANAGEMENT TO START TOURNAMENT".
  const isTournamentEffectivelyStarted = Boolean(
    tournamentState.tournamentStatus === 'STARTED' ||
      tournamentState.tournamentStatus === 'PAUSED' ||
      tournamentState.tournamentStatus === 'FINISHED' ||
      mgmtLobby?.tournamentStarted === true ||
      hasTournamentStartedOrProgressed(tournamentState) ||
      (progress?.currentMatch &&
        (progress.currentMatch.roundIndex > 0 || Boolean(progress.currentMatch.placementTier))),
  );

  // Reset BYE AI choice whenever a real opponent arrives or tournament returns to STANDBY
  useEffect(() => {
    if (!isByeTeam || tournamentState.tournamentStatus !== 'STARTED') {
      setByeAiChoice('prompt');
    }
  }, [isByeTeam, tournamentState.tournamentStatus, progress?.currentMatch?.id]);

  const handleSetByeAi = useCallback(
    (enabled: boolean) => {
      setByeAiChoice(enabled ? 'ai' : 'wait');
      if (enabled && step === 'screen' && !teamArenaOpen) {
        setTeamArenaOpen(true);
      }
      mgmtClientRef.current?.sendCommand({
        kind: 'toggle_bye_ai',
        teamName: progress?.myTeamName || activeTeamName,
        enabled,
        clientId: portalClientIdRef.current,
      });
    },
    [step, teamArenaOpen, progress?.myTeamName, activeTeamName],
  );

  // If Management auto-disambiguated duplicate team names (e.g. two "PLAYER 1" -> "PLAYER 2"), adopt it cleanly!
  useEffect(() => {
    const resolved = progress?.myTeamName?.trim().toUpperCase();
    if (
      resolved &&
      !isPlaceholderTeamName(resolved) &&
      activeTeamName &&
      resolved !== activeTeamName.trim().toUpperCase()
    ) {
      setActiveTeamName(resolved);
      activeTeamNameRef.current = resolved;
      if (step === 'duel1v1') {
        setDuelP1Team(resolved);
      }
    }
  }, [progress?.myTeamName, activeTeamName, step]);

  // Track current match ID across BOTH 1v1 and 2v2/3v3 screens without prematurely clearing
  // awaitingNextRoomConfirm when a finished match's 5.0s Outcome Bracket Slide is still pending!
  useEffect(() => {
    if ((step !== 'screen' && step !== 'duel1v1') || !progress?.currentMatch) return;
    const curId = progress.currentMatch.id;
    const prevId = prevMatchIdRef.current;
    if (!prevId) {
      prevMatchIdRef.current = curId;
      return;
    }
    if (prevId !== curId) {
      const prevWasPendingFinished = formatBracket.some(
        (m) =>
          m.id === prevId &&
          m.status === 'FINISHED' &&
          !m.isBye &&
          !completedOutcomeMatchIdsRef.current.has(m.id),
      );
      if (prevWasPendingFinished) {
        return;
      }
      if (step === 'screen') {
        setTransferBanner(
          progress.waitingForOpponent
            ? `YOU WIN! Auto-transferred to ${progress.currentMatch.label} (${progress.currentMatch.roundTitle}) — Waiting for next opponent…`
            : `YOU WIN! Auto-transferred to ${progress.currentMatch.label} — Mystery opponent locked in!`,
        );
      }
      prevMatchIdRef.current = curId;
    }
  }, [step, progress, formatBracket]);

  // Clear transfer toast after 8s
  useEffect(() => {
    if (!transferBanner) return;
    const t = window.setTimeout(() => setTransferBanner(null), 8000);
    return () => window.clearTimeout(t);
  }, [transferBanner]);

  // Resolve active room code (prefer Management's live hosted room code for this match if available!)
  const managementRoomCode =
    progress?.currentMatch && tournamentState.roomCodesByMatchId
      ? tournamentState.roomCodesByMatchId[progress.currentMatch.id]
      : undefined;

  // Hold subscribing to Management's NEXT match room ONLY while Management is actively hosting (NOT when
  // Management is closed or Live Host Failover is driving progression!). When Live Host Failover finishes a
  // match, keep subscriptionRoomCode pointing to managementRoomCode (destRoomCode) so the new Failover Host
  // boots IMMEDIATELY strictly in READY phase while the retiring old Room 1 host stays alive for 30s!
  const awaitingNextRoomConfirm = Boolean(
    (pcOutcomeModal && (pcOutcomeModal.outcome === 'win' || pcOutcomeModal.hasMoreFights)) ||
      (broadcast.isEndActive &&
        pendingOutcomeModalRef.current &&
        (pendingOutcomeModalRef.current.outcome === 'win' ||
          pendingOutcomeModalRef.current.hasMoreFights)) ||
      (progress?.currentMatch &&
        prevMatchIdRef.current &&
        prevMatchIdRef.current !== progress.currentMatch.id &&
        formatBracket.some(
          (m) => m.id === prevMatchIdRef.current && m.status === 'FINISHED' && !m.isBye,
        )),
  );
  const mgmtActivelyHosting =
    mgmtLinked && mgmtHostOnline && !failoverHosting && !failoverForceAutoRef.current;
  const subscriptionRoomCode =
    awaitingNextRoomConfirm && mgmtActivelyHosting ? undefined : managementRoomCode;

  // Transfer any phone still connected to this PC's local 1-hop QR host (hostRef) straight onto Management's
  // authoritative match roomCode (e.g. Room 1 -> Grand Final FGEB) so phones never stay stranded on the warmup room!
  const transferConnectedLocalPhonesTo = useCallback(
    (
      targetRoomCode: string | undefined,
      mode: GameMode,
      side: 'home' | 'away',
      opts?: { force?: boolean },
    ) => {
      const host = hostRef.current;
      const st = hostStatusRef.current;
      const cleanCode = (targetRoomCode || '').trim().toUpperCase();
      if (!host || !st || cleanCode.length < 4) return;
      if (cleanCode === host.roomCode.trim().toUpperCase()) return;
      const isAway = side === 'away';
      const allLocalSlots: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
      for (const s of allLocalSlots) {
        if (!st.connectedSlots[s]) continue;
        const handoffKey = `${cleanCode}:${s}:${isAway ? 'away' : 'home'}`;
        if (!opts?.force && handedOffRoomKeysRef.current.has(handoffKey)) continue;
        handedOffRoomKeysRef.current.add(handoffKey);
        let dstSlot: PlayerSlot = s;
        if (isAway) {
          if (mode === '2p-1v1' && s === 'p1') dstSlot = 'p2';
          else if (mode === '2v2-cpu' && s === 'p1') dstSlot = 'p3';
          else if (mode === '2v2-cpu' && s === 'p2') dstSlot = 'p4';
          else if (mode === '3v3-cpu' && s === 'p1') dstSlot = 'p4';
          else if (mode === '3v3-cpu' && s === 'p2') dstSlot = 'p5';
          else if (mode === '3v3-cpu' && s === 'p3') dstSlot = 'p6';
        }
        host.transferSlot(s, cleanCode, dstSlot, mode, '', {
          silentDirectSwitch: true,
        });
      }
    },
    [],
  );

  const enterNextRoomFromOutcome = useCallback(() => {
    const modal = pcOutcomeModal;
    if (!modal || (modal.outcome !== 'win' && !modal.hasMoreFights)) return;
    completedOutcomeMatchIdsRef.current.add(modal.matchId);
    const destId = modal.destMatchId || progress?.currentMatch?.id;
    const nextLabel = modal.nextRoomLabel || progress?.currentMatch?.label;
    const curSt = latestTournamentStateRef.current;
    const destMatch =
      (destId ? curSt.bracket.find((bm) => bm.id === destId) : undefined) ??
      progress?.currentMatch;

    // If the destination match (e.g. Grand Final) ALREADY finished via Walkover while this earlier
    // match's 5.0s bracket slide was still running, NEVER clobber Podium or reset HUD to 0-0 READY!
    if (destMatch && destMatch.status === 'FINISHED' && destMatch.winner !== null) {
      pcOutcomeModalRef.current = null;
      setPcOutcomeModal(null);
      if (destId) {
        prevMatchIdRef.current = destId;
      }
      if (
        isGrandFinalMatch(destMatch) &&
        !broadcastRef.current.isEndActive &&
        !pendingOutcomeModalRef.current
      ) {
        podiumOpenRef.current = true;
        setPodiumOpen(true);
      }
      return;
    }

    // If any Phone Controller is still lingering on this PC's local 1-hop QR host (e.g. 6S7B/LHRR),
    // immediately transfer it onto the destination room (e.g. Grand Final FGEB) before entering!
    const destCodeNow = destId ? curSt.roomCodesByMatchId?.[destId] : undefined;
    if (destCodeNow && hostRef.current) {
      const destTeamClean = (progress?.myTeamName || activeTeamNameRef.current || '').trim().toUpperCase();
      const destSideNow: 'home' | 'away' =
        destMatch &&
        ((portalClientIdRef.current && destMatch.awayClientId === portalClientIdRef.current) ||
          (destTeamClean && destMatch.awayTeam.trim().toUpperCase() === destTeamClean))
          ? 'away'
          : progress?.mySide ?? 'home';
      transferConnectedLocalPhonesTo(
        destCodeNow,
        destMatch?.mode ?? selectedModeRef.current,
        destSideNow,
        { force: true },
      );
    }

    unlockRobotAnnouncer();
    announceNextBattle();
    broadcastRef.current.resetSequence();
    replayBufferRef.current.clear();
    frozenHighlightRef.current = [];
    replayRenderMatchRef.current = null;
    lastIntroTriggerKeyRef.current = '';
    introHoldControlsRef.current = false;
    const destMode = destMatch?.mode ?? selectedModeRef.current;
    const destDuration = isSumoPortal ? ROUND_DURATION_S : getMatchDurationSeconds(destMode);
    const destHome = destMatch?.homeTeam || 'HOME';
    const destAway = destMatch?.awayTeam || 'AWAY';
    const destHomeIsCpu = isAiOpponentName(destHome);
    const destAwayIsCpu = isAiOpponentName(destAway);
    const failoverAlreadyOnDest = Boolean(
      failoverActiveRef.current && destId && failoverMetaRef.current?.matchId === destId,
    );

    // Keep portalRootRef fullscreen continuous (never exitFullscreen!) and reset arena strictly into READY (0-0, full clock)!
    if (endSequenceFallbackTimerRef.current !== null) {
      window.clearTimeout(endSequenceFallbackTimerRef.current);
      endSequenceFallbackTimerRef.current = null;
    }
    pendingVsReasonRef.current = 'next-room';
    podiumOpenRef.current = false;
    pcOutcomeModalRef.current = null;
    setPodiumOpen(false);
    setPcOutcomeModal(null);
    if (step === 'duel1v1') setDuelArenaOpen(true);
    else if (step === 'screen') setTeamArenaOpen(true);

    if (!failoverAlreadyOnDest) {
      prevLiveDuelPhaseRef.current = 'READY';
      prevLiveSumoPhaseRef.current = undefined;
      setLiveDuelPhase('READY');
      setLiveDuelCountdown(0);
      if (isSumoPortal) {
        setLiveSumoState({
          phase: 'READY',
          p1Ready: destHomeIsCpu,
          p2Ready: destAwayIsCpu,
          roundNumber: 1,
        });
      }
      setLiveDuelHud({
        scoreHome: 0,
        scoreAway: 0,
        timeRemaining: destDuration,
        overtime: false,
        teamHome: destHome,
        teamAway: destAway,
        spectatorCount: 0,
      });
      const curMatchState = duelMatchRef.current;
      if (curMatchState) {
        curMatchState.phase = 'READY';
        curMatchState.scoreHome = 0;
        curMatchState.scoreAway = 0;
        curMatchState.countdownTimer = 0;
        curMatchState.overtime = false;
        curMatchState.matchTimeRemaining = destDuration;
        if (isSumoPortal) {
          const sumoExt = curMatchState as MatchState & {
            sumoPhase?: SpectatorStateSnapshot['sumoPhase'];
            hideOpponentSide?: 'left' | 'right' | null;
            sumoP1Ready?: boolean;
            sumoP2Ready?: boolean;
            sumoRoundNumber?: number;
          };
          sumoExt.sumoPhase = 'READY';
          sumoExt.sumoP1Ready = destHomeIsCpu;
          sumoExt.sumoP2Ready = destAwayIsCpu;
          sumoExt.sumoRoundNumber = 1;
          sumoExt.hideOpponentSide = null;
        } else {
          const destHomeDiff: CpuDifficulty =
            destMatch?.homeCpuDifficulty ?? parseNamedCpuTeam(destHome)?.difficulty ?? 'hard';
          const destAwayDiff: CpuDifficulty =
            destMatch?.awayCpuDifficulty ?? parseNamedCpuTeam(destAway)?.difficulty ?? 'hard';
          setCpuDifficulty(curMatchState, destAwayIsCpu ? destAwayDiff : destHomeDiff);
        }
        const destResolvedVis = resolveFailoverTeamAndVisibility({
          bracketHome: destHome,
          bracketAway: destAway,
          activeTeamName: activeTeamNameRef.current,
          mySide: progress?.mySide ?? null,
          homeIsCpu: destHomeIsCpu,
          awayIsCpu: destAwayIsCpu,
          connectedSlots:
            failoverHostStatusRef.current?.connectedSlots ?? hostStatusRef.current?.connectedSlots,
        });
        for (const r of curMatchState.robots) {
          const isHomeBot = r.team === 'home';
          const sideReal = isHomeBot ? destResolvedVis.homeReal : destResolvedVis.awayReal;
          const sideCpu = isHomeBot ? destHomeIsCpu : destAwayIsCpu;
          const sideName = isHomeBot ? destResolvedVis.homeTeam : destResolvedVis.awayTeam;
          r.hidden = destResolvedVis.isRobotHidden(r.slot, r.team);
          r.isReady = sideCpu;
          if (sideReal && (sideCpu || !r.playerName || isPlaceholderTeamName(r.playerName))) {
            r.playerName = sideName;
          }
        }
      }
    }

    if (destId) {
      prevMatchIdRef.current = destId;
      const existingCode = curSt.roomCodesByMatchId?.[destId];
      const mgmtOfflineOrFailover =
        !mgmtLinkedRef.current ||
        !mgmtHostOnlineRef.current ||
        failoverActiveRef.current ||
        failoverForceAutoRef.current;
      if (!existingCode && mgmtOfflineOrFailover) {
        const derived = deriveFailoverRoomCode(
          destId,
          curSt.activeSlotId || curSt.tournamentId || 'EIRA',
        );
        failoverForceAutoRef.current = true;
        setTournamentState((prev) => ({
          ...prev,
          roomCodesByMatchId: {
            ...(prev.roomCodesByMatchId ?? {}),
            [destId]: derived,
          },
        }));
      } else if (mgmtOfflineOrFailover) {
        failoverForceAutoRef.current = true;
        if (
          !failoverActiveRef.current ||
          (existingCode && failoverHostRef.current?.roomCode !== existingCode)
        ) {
          promoteFailoverNowRef.current?.();
        }
      }
    }
    if (nextLabel) {
      setTransferBanner(`Entered ${nextLabel} — tap READY on your controller!`);
    }
    window.setTimeout(() => duelSceneRef.current?.resize(), 60);
  }, [
    pcOutcomeModal,
    progress?.currentMatch,
    progress?.myTeamName,
    progress?.mySide,
    step,
    isSumoPortal,
    transferConnectedLocalPhonesTo,
  ]);

  // Phone-to-PC Instant Next-Room Sync (both Management-online AND Live-Host Failover, Soccer + Sumo):
  // The moment the player taps "Go to Next Room & Ready Up" on their Phone controller and connects to destMatchId,
  // automatically close YOU WIN / YOU LOSE on PC and enter destMatchId cleanly in READY phase (still waiting for READY!).
  useEffect(() => {
    if (!pcOutcomeModal || (pcOutcomeModal.outcome !== 'win' && !pcOutcomeModal.hasMoreFights)) {
      return;
    }
    const destId = pcOutcomeModal.destMatchId || progress?.currentMatch?.id;
    if (!destId) return;
    const destMatch = formatBracket.find((m) => m.id === destId);
    if (!destMatch || destMatch.status === 'FINISHED') return;

    const cid = portalClientIdRef.current;
    const cleanTeam = (progress?.myTeamName || activeTeamName).trim().toUpperCase();
    const mySideInDest: 'home' | 'away' | null =
      cid && destMatch.homeClientId === cid
        ? 'home'
        : cid && destMatch.awayClientId === cid
          ? 'away'
          : cleanTeam && destMatch.homeTeam.trim().toUpperCase() === cleanTeam
            ? 'home'
            : cleanTeam && destMatch.awayTeam.trim().toUpperCase() === cleanTeam
              ? 'away'
              : null;
    if (!mySideInDest) return;

    const myDestSlots: PlayerSlot[] =
      destMatch.mode === '5v5-cpu'
        ? mySideInDest === 'home'
          ? ['p1', 'p2', 'p3', 'p4', 'p5']
          : ['p6', 'p7', 'p8', 'p9', 'p10']
        : destMatch.mode === '3v3-cpu'
          ? mySideInDest === 'home'
            ? ['p1', 'p2', 'p3']
            : ['p4', 'p5', 'p6']
          : destMatch.mode === '2v2-cpu'
            ? mySideInDest === 'home'
              ? ['p1', 'p2']
              : ['p3', 'p4']
            : mySideInDest === 'home'
              ? ['p1']
              : ['p2'];

    const mgmtConn = tournamentState.connectedSlotsByMatchId?.[destId] ?? [];
    const connectedOnMgmt = myDestSlots.some((s) => mgmtConn.includes(s));

    const destCode = tournamentState.roomCodesByMatchId?.[destId];
    const connectedOnFailover = Boolean(
      failoverHosting &&
        failoverHostStatus &&
        destCode &&
        failoverHostRef.current?.roomCode === destCode &&
        myDestSlots.some((s) => Boolean(failoverHostStatus.connectedSlots[s])),
    );

    if (connectedOnMgmt || connectedOnFailover) {
      enterNextRoomFromOutcome();
    }
  }, [
    pcOutcomeModal,
    progress?.currentMatch?.id,
    progress?.myTeamName,
    activeTeamName,
    formatBracket,
    tournamentState.connectedSlotsByMatchId,
    tournamentState.roomCodesByMatchId,
    failoverHosting,
    failoverHostStatus,
    enterNextRoomFromOutcome,
  ]);

  const activeRoomCode =
    managementRoomCode ||
    (failoverHosting ? failoverHostRef.current?.roomCode : undefined) ||
    hostRef.current?.roomCode ||
    '';

  // Persist a rock-solid localStorage rejoin backup (eira_portal_rejoin_backup_v1) whenever a team is active
  // so "Rejoin Existing Team / Match" NEVER shows "0 Active Teams" even if Management closes or browser reloads!
  useEffect(() => {
    if ((step !== 'screen' && step !== 'duel1v1') || !activeTeamName) return;
    if (isPlaceholderTeamName(activeTeamName)) return;
    const isDone = Boolean(
      progress && (progress.isChampion || progress.isEliminated || !progress.hasMoreFights),
    );
    const curMatch = progress?.currentMatch;
    savePortalRejoinBackup({
      teamName: activeTeamName.trim().toUpperCase(),
      mode: curMatch?.mode ?? selectedMode,
      targetScore: curMatch?.targetScore ?? selectedTargetScore,
      roomCode: activeRoomCode,
      matchId: curMatch?.id ?? prevMatchIdRef.current ?? '',
      roomLabel: curMatch?.label ?? 'Room 1',
      roundTitle: curMatch?.roundTitle ?? 'Round 1',
      side: progress?.mySide ?? 'home',
      opponentName: progress?.opponentName ?? 'TBD',
      slotId: tournamentState.activeSlotId ?? joinedSlotIdRef.current ?? '',
      tournamentId: tournamentState.tournamentId ?? '',
      bracket: tournamentState.bracket,
      roomCodesByMatchId: tournamentState.roomCodesByMatchId,
      gameType: isSumoPortal ? 'sumo' : 'soccer',
      isFinishedOrEliminated: isDone,
      updatedAt: Date.now(),
    });
  }, [
    step,
    activeTeamName,
    activeRoomCode,
    selectedMode,
    selectedTargetScore,
    progress,
    tournamentState.activeSlotId,
    tournamentState.tournamentId,
    tournamentState.bracket,
    tournamentState.roomCodesByMatchId,
    isSumoPortal,
  ]);

  // Keep QR code updated whenever the team transfers to a new room or Management publishes a room code (1v1, 2v2, AND 3v3!)
  // Strictly locks scanned phones to THIS team side & auto-fills their Team Name (no opponent shown on phone!)
  useEffect(() => {
    if ((step !== 'screen' && step !== 'duel1v1') || !activeRoomCode) return;
    const activeMode = progress?.currentMatch?.mode ?? selectedMode;
    const side = progress?.mySide ?? 'home';
    const teamLabel = activeTeamName || duelP1Team || undefined;
    const url = buildRoomJoinUrl(activeRoomCode, activeMode, {
      side,
      ...(teamLabel ? { teamName: teamLabel } : {}),
    });
    void QRCode.toDataURL(url, {
      width: 260,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then(setQrDataUrl);
  }, [
    step,
    activeRoomCode,
    progress?.currentMatch?.mode,
    progress?.mySide,
    selectedMode,
    activeTeamName,
    duelP1Team,
  ]);

  // Broadcast live robot color / player name changes to Management (both PeerJS WebRTC + same-browser BroadcastChannel!)
  const broadcastRobotProfileToManagement = useCallback(
    (payload: {
      teamName: string;
      slot: PlayerSlot;
      bodyColor: string;
      armColor: string;
      playerName: string;
    }) => {
      mgmtClientRef.current?.sendCommand({
        kind: 'update_robot_profile',
        ...payload,
        clientId: portalClientIdRef.current,
      });
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel(getTournamentSyncChannel(tournamentId));
          ch.postMessage({ type: 'ROBOT_PROFILE_SYNC', payload });
          ch.close();
        }
      } catch {
        // ignore
      }
    },
    [tournamentId],
  );

  const startLocalTeamHost = useCallback(
    (teamName: string, mode: GameMode, opponentName: string, side: 'home' | 'away') => {
      destroyHost();
      handedOffRoomKeysRef.current.clear();
      if (!joinedSlotIdRef.current && latestTournamentStateRef.current.activeSlotId) {
        joinedSlotIdRef.current = latestTournamentStateRef.current.activeSlotId;
      }
      localDrivesBySlotRef.current = {};
      activeTeamNameRef.current = teamName;
      const m = createInitialMatchState(mode, DEFAULT_SPEED_LEVEL);
      m.phase = 'READY';
      duelMatchRef.current = m;
      const teamNames =
        side === 'home'
          ? { home: teamName, away: opponentName }
          : { home: opponentName, away: teamName };

      const host = createArenaWirelessHost({
        initialMode: mode,
        initialTeamNames: teamNames,
        initialMatchPhase: 'READY',
        onStatus: (status) => {
          hostStatusRef.current = status;
          setHostStatus(status);
          const slots: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
          for (const s of slots) {
            const prof = status.profiles[s];
            const isConn = Boolean(status.connectedSlots[s]);
            if (isConn && duelMatchRef.current && prof) {
              const targetRobot = duelMatchRef.current.robots.find((r) => r.slot === s);
              if (targetRobot) {
                setRobotColors(
                  duelMatchRef.current,
                  s,
                  prof.bodyColor as RobotColor,
                  prof.armColor as RobotColor,
                  prof.playerName || s.toUpperCase(),
                );
              }
            }
            mgmtClientRef.current?.sendCommand({
              kind: 'relay_player_connect',
              teamName: activeTeamNameRef.current || teamName,
              slot: s,
              connected: isConn,
              playerName: prof?.playerName,
              bodyColor: prof?.bodyColor,
              armColor: prof?.armColor,
              clientId: portalClientIdRef.current,
            });
            if (isConn) {
              mgmtClientRef.current?.sendCommand({
                kind: 'relay_player_ready',
                teamName: activeTeamNameRef.current || teamName,
                slot: s,
                ready: Boolean(status.readySlots[s]),
                clientId: portalClientIdRef.current,
              });
            }
          }
        },
        onProfileChange: (prof) => {
          if (duelMatchRef.current) {
            setRobotColors(
              duelMatchRef.current,
              prof.slot,
              prof.bodyColor as RobotColor,
              prof.armColor as RobotColor,
              prof.playerName || prof.slot.toUpperCase(),
            );
          }
          broadcastRobotProfileToManagement({
            teamName: activeTeamNameRef.current || teamName,
            slot: prof.slot,
            bodyColor: prof.bodyColor,
            armColor: prof.armColor,
            playerName: prof.playerName || '',
          });
        },
        onDrive: (pkt) => {
          const adjThrottle = pkt.throttle;
          const adjTurn = pkt.turn;

          localDrivesBySlotRef.current[pkt.slot] = {
            throttle: adjThrottle,
            turn: adjTurn,
            speedLevel: pkt.speedLevel,
            controlMode: pkt.controlMode === 'arcade' ? 'arcade' : 'car',
          };

          // Per-slot 60Hz (16ms) relay throttle so P1, P2, P3 NEVER block each other!
          const now = performance.now();
          const isStop = adjThrottle === 0 && adjTurn === 0;
          const prevAt = lastDriveRelayBySlotRef.current[pkt.slot] ?? 0;
          if (!isStop && now - prevAt < 16) return;
          lastDriveRelayBySlotRef.current[pkt.slot] = now;
          mgmtClientRef.current?.sendCommand({
            kind: 'relay_player_input',
            teamName: activeTeamNameRef.current || teamName,
            slot: pkt.slot,
            throttle: adjThrottle,
            turn: adjTurn,
            speedLevel: pkt.speedLevel,
            active: pkt.active,
            controlMode: pkt.controlMode,
            clientId: portalClientIdRef.current,
          });
        },
        onAction: (pkt) => {
          if (pkt.action === 'camera') {
            setDuelCameraMode((prev) =>
              pkt.payload === 'overhead' || pkt.payload === 'top' || pkt.payload === 'chase'
                ? pkt.payload
                : nextCameraMode(prev),
            );
          } else if (pkt.action === 'flip_camera') {
            setDuelFlippedOverhead((prev) => !prev);
          }
        },
      });
      hostRef.current = host;
      host.updateLobbyMeta(mode, teamNames, 'READY', {
        roomLabel: 'Tournament Room',
        tournamentStarted:
          latestTournamentStateRef.current.tournamentStatus === 'STARTED' ||
          hasTournamentStartedOrProgressed(latestTournamentStateRef.current),
        tournamentCountdown: latestTournamentStateRef.current.tournamentCountdown ?? null,
      });

      const joinUrl = buildRoomJoinUrl(host.roomCode, mode, {
        side,
        teamName,
      });
      void QRCode.toDataURL(joinUrl, {
        width: 260,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' },
      }).then(setQrDataUrl);
    },
    [broadcastRobotProfileToManagement, destroyHost],
  );

  const start1v1InstantQrHost = useCallback(
    (
      targetScore: number | null,
      opts?: { preserveTeamName?: string; openArenaImmediately?: boolean; side?: 'home' | 'away' },
    ) => {
      destroyHost();
      handedOffRoomKeysRef.current.clear();
      if (!joinedSlotIdRef.current && latestTournamentStateRef.current.activeSlotId) {
        joinedSlotIdRef.current = latestTournamentStateRef.current.activeSlotId;
      }
      const preserved = opts?.preserveTeamName?.trim().toUpperCase().slice(0, 14) || '';
      const hostSide: 'home' | 'away' = opts?.side ?? 'home';
      const primaryLocalSlot: 'p1' | 'p2' = hostSide === 'away' ? 'p2' : 'p1';
      const initTeamNames =
        hostSide === 'away'
          ? { home: 'TBD', away: preserved }
          : { home: preserved, away: 'TBD' };
      setDuelP1Name(preserved);
      setDuelP1Team(preserved);
      setDuelArenaOpen(Boolean(opts?.openArenaImmediately));
      duelRegisteredRef.current = { p1: preserved };
      duelDriveRef.current = {
        throttle: 0,
        turn: 0,
        speedLevel: DEFAULT_SPEED_LEVEL,
        controlMode: 'car',
      };

      const m = createInitialMatchState('2p-1v1', DEFAULT_SPEED_LEVEL);
      m.phase = 'READY';
      // Hide opponent robot while waiting for opponent!
      if (hostSide === 'away') {
        if (m.robots[0]) m.robots[0].hidden = true;
      } else {
        if (m.robots[1]) m.robots[1].hidden = true;
      }
      duelMatchRef.current = m;

      const host = createArenaWirelessHost({
        initialMode: '2p-1v1',
        initialTeamNames: initTeamNames,
        initialMatchPhase: 'READY',
        onStatus: (status) => {
          hostStatusRef.current = status;
          setHostStatus(status);
          const activeSlot: 'p1' | 'p2' = status.connectedSlots[primaryLocalSlot]
            ? primaryLocalSlot
            : status.connectedSlots.p1
              ? 'p1'
              : status.connectedSlots.p2
                ? 'p2'
                : primaryLocalSlot;
          const pConn = Boolean(status.connectedSlots[activeSlot]);
          const pProf = status.profiles[activeSlot];
          const defaultPlayerLabel = activeSlot === 'p2' ? 'PLAYER 2' : 'PLAYER 1';
          const rawPlayer =
            pProf?.playerName?.trim().toUpperCase().slice(0, 12) ||
            (pConn ? defaultPlayerLabel : '');
          const rawCandidate = pProf?.teamName?.trim().toUpperCase().slice(0, 14) || '';
          const candidateTeam =
            rawCandidate &&
            !isPlaceholderTeamName(rawCandidate) &&
            rawCandidate !== 'BYE' &&
            !/^PLAYER\s*[12]$/.test(rawCandidate)
              ? rawCandidate
              : '';
          const lockedOrActive =
            Boolean(latestTournamentStateRef.current.tournamentLocked) ||
            hasTournamentStartedOrProgressed(latestTournamentStateRef.current);
          const reclaimedCandidate = duelRegisteredRef.current.p1.trim().toUpperCase();
          const existingReclaimedTeam =
            (lockedOrActive || hostSide === 'away') &&
            reclaimedCandidate &&
            !isPlaceholderTeamName(reclaimedCandidate) &&
            reclaimedCandidate !== 'BYE'
              ? reclaimedCandidate
              : '';
          const safeRawPlayer =
            rawPlayer && !isPlaceholderTeamName(rawPlayer) && rawPlayer !== 'BYE'
              ? rawPlayer
              : '';
          const rawTeam =
            existingReclaimedTeam ||
            candidateTeam ||
            safeRawPlayer ||
            (pConn ? defaultPlayerLabel : '');

          if (pConn) {
            setDuelP1Name(rawPlayer);
            setDuelP1Team(rawTeam);
            setActiveTeamName(rawTeam);
            activeTeamNameRef.current = rawTeam;
            if (duelMatchRef.current && pProf) {
              lastLocalP1ProfileRef.current = {
                playerName: rawPlayer,
                bodyColor: pProf.bodyColor,
                armColor: pProf.armColor,
              };
              setRobotColors(
                duelMatchRef.current,
                activeSlot,
                pProf.bodyColor,
                pProf.armColor,
                rawPlayer,
              );
              broadcastRobotProfileToManagement({
                teamName: rawTeam,
                slot: 'p1',
                bodyColor: pProf.bodyColor,
                armColor: pProf.armColor,
                playerName: rawPlayer,
              });
            }
            // Register into Management Bracket (waiting for opponent) & open the live 3D Arena!
            // When connected to Cloudflare Management Hub, NEVER mutate local localStorage (Management is authoritative!).
            if (duelRegisteredRef.current.p1 !== rawTeam && !lockedOrActive) {
              duelRegisteredRef.current = { p1: rawTeam };
              if (latestTournamentStateRef.current.activeSlotId) {
                joinedSlotIdRef.current = latestTournamentStateRef.current.activeSlotId;
              }
              savePortalTeamSession({
                teamName: rawTeam,
                mode: '2p-1v1',
                rule: selectedRuleRef.current,
                slotId: latestTournamentStateRef.current.activeSlotId ?? '',
                disconnectAllEpoch: latestTournamentStateRef.current.disconnectAllEpoch ?? 0,
                clientId: portalClientIdRef.current,
              });
              if (!mgmtLinkedRef.current) {
                const res = register1v1InstantMatch({
                  homeName: rawTeam,
                  targetScore,
                  clientId: portalClientIdRef.current,
                  allowAutoCreateRoom:
                    !latestTournamentStateRef.current.tournamentLocked &&
                    !hasTournamentStartedOrProgressed(latestTournamentStateRef.current),
                });
                setTournamentState(res.state);
              }
              mgmtClientRef.current?.sendCommand({
                kind: 'register_1v1',
                homeName: rawTeam,
                targetScore,
                clientId: portalClientIdRef.current,
              });
              // Re-sync robot name, colors & connected flag after Management creates/updates the room
              window.setTimeout(() => {
                if (pProf) {
                  broadcastRobotProfileToManagement({
                    teamName: activeTeamNameRef.current || rawTeam,
                    slot: 'p1',
                    bodyColor: pProf.bodyColor,
                    armColor: pProf.armColor,
                    playerName: rawPlayer,
                  });
                }
                mgmtClientRef.current?.sendCommand({
                  kind: 'relay_player_connect',
                  teamName: activeTeamNameRef.current || rawTeam,
                  slot: 'p1',
                  connected: true,
                  playerName: rawPlayer,
                  bodyColor: pProf?.bodyColor,
                  armColor: pProf?.armColor,
                  clientId: portalClientIdRef.current,
                });
              }, 650);
            }
            // Relay live connected + READY status straight to Management's authoritative room!
            mgmtClientRef.current?.sendCommand({
              kind: 'relay_player_connect',
              teamName: activeTeamNameRef.current || rawTeam,
              slot: 'p1',
              connected: true,
              playerName: rawPlayer,
              bodyColor: pProf?.bodyColor,
              armColor: pProf?.armColor,
              clientId: portalClientIdRef.current,
            });
            mgmtClientRef.current?.sendCommand({
              kind: 'relay_player_ready',
              teamName: activeTeamNameRef.current || rawTeam,
              slot: 'p1',
              ready: Boolean(status.readySlots[activeSlot]),
              clientId: portalClientIdRef.current,
            });
            setDuelArenaOpen(true);
          } else if (activeTeamNameRef.current && handedOffRoomKeysRef.current.size === 0) {
            mgmtClientRef.current?.sendCommand({
              kind: 'relay_player_connect',
              teamName: activeTeamNameRef.current,
              slot: 'p1',
              connected: false,
              clientId: portalClientIdRef.current,
            });
          }
        },
        onProfileChange: (prof) => {
          if (prof.slot !== 'p1' && prof.slot !== 'p2') return;
          const fallbackLabel = prof.slot === 'p2' ? 'PLAYER 2' : 'PLAYER 1';
          const cleanName = prof.playerName?.trim().toUpperCase().slice(0, 12) || fallbackLabel;
          const candTeam = prof.teamName?.trim().toUpperCase().slice(0, 14) || '';
          const lockedOrActive =
            Boolean(latestTournamentStateRef.current.tournamentLocked) ||
            hasTournamentStartedOrProgressed(latestTournamentStateRef.current);
          const cleanTeam =
            candTeam && !isPlaceholderTeamLabel(candTeam) && !/^PLAYER\s*[12]$/.test(candTeam)
              ? candTeam
              : (lockedOrActive || hostSide === 'away') && activeTeamNameRef.current
                ? activeTeamNameRef.current
                : cleanName;
          setDuelP1Name(cleanName);
          setDuelP1Team(cleanTeam);
          setActiveTeamName(cleanTeam);
          activeTeamNameRef.current = cleanTeam;
          lastLocalP1ProfileRef.current = {
            playerName: cleanName,
            bodyColor: prof.bodyColor,
            armColor: prof.armColor,
          };
          if (duelMatchRef.current) {
            setRobotColors(duelMatchRef.current, prof.slot, prof.bodyColor, prof.armColor, cleanName);
          }
          // If the player updated their name from default "PLAYER 1" to a real name in STANDBY, sync it straight to Management bracket too!
          if (
            !lockedOrActive &&
            hostSide !== 'away' &&
            duelRegisteredRef.current.p1 !== cleanTeam &&
            cleanTeam !== 'PLAYER 1'
          ) {
            duelRegisteredRef.current = { p1: cleanTeam };
            mgmtClientRef.current?.sendCommand({
              kind: 'register_1v1',
              homeName: cleanTeam,
              targetScore,
              clientId: portalClientIdRef.current,
            });
          }
          broadcastRobotProfileToManagement({
            teamName: cleanTeam,
            slot: 'p1',
            bodyColor: prof.bodyColor,
            armColor: prof.armColor,
            playerName: cleanName,
          });
        },
        onDrive: (pkt) => {
          if (pkt.slot === 'p1' || pkt.slot === 'p2') {
            const adjThrottle = pkt.throttle;
            const adjTurn = pkt.turn;

            const driveObj: DriveInput = {
              throttle: adjThrottle,
              turn: adjTurn,
              speedLevel: pkt.speedLevel,
              controlMode: pkt.controlMode === 'arcade' ? 'arcade' : 'car',
            };
            duelDriveRef.current = driveObj;
            localDrivesBySlotRef.current[pkt.slot] = driveObj;
            const teamForRelay = activeTeamNameRef.current;
            if (teamForRelay) {
              const now = performance.now();
              const isStop = adjThrottle === 0 && adjTurn === 0;
              const prevAt = lastDriveRelayBySlotRef.current[pkt.slot] ?? 0;
              if (isStop || now - prevAt >= 16) {
                lastDriveRelayBySlotRef.current[pkt.slot] = now;
                mgmtClientRef.current?.sendCommand({
                  kind: 'relay_player_input',
                  teamName: teamForRelay,
                  slot: 'p1',
                  throttle: adjThrottle,
                  turn: adjTurn,
                  speedLevel: pkt.speedLevel,
                  active: pkt.active,
                  controlMode: pkt.controlMode,
                  clientId: portalClientIdRef.current,
                });
              }
            }
          }
        },
        onAction: (pkt) => {
          if (pkt.action === 'camera') {
            setDuelCameraMode((prev) =>
              pkt.payload === 'overhead' || pkt.payload === 'top' || pkt.payload === 'chase'
                ? pkt.payload
                : nextCameraMode(prev),
            );
          } else if (pkt.action === 'flip_camera') {
            setDuelFlippedOverhead((prev) => !prev);
          }
        },
      });
      hostRef.current = host;
      host.updateLobbyMeta('2p-1v1', initTeamNames, 'READY', {
        roomLabel: 'Tournament Room',
        tournamentStarted:
          latestTournamentStateRef.current.tournamentStatus === 'STARTED' ||
          hasTournamentStartedOrProgressed(latestTournamentStateRef.current),
        tournamentCountdown: latestTournamentStateRef.current.tournamentCountdown ?? null,
      });

      // Lock 1v1 QR strictly to this player's side so only their controller slot is offered on the phone!
      const joinUrl = buildRoomJoinUrl(host.roomCode, '2p-1v1', {
        side: hostSide,
        ...(preserved ? { teamName: preserved } : {}),
      });
      void QRCode.toDataURL(joinUrl, {
        width: 260,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' },
      }).then(setQrDataUrl);
    },
    [broadcastRobotProfileToManagement, destroyHost],
  );

  // Reset local PC phase & phone ready states ONLY on an actual transition back into STANDBY!
  const prevTournamentStatusRef = useRef(tournamentState.tournamentStatus);
  useEffect(() => {
    const prev = prevTournamentStatusRef.current;
    prevTournamentStatusRef.current = tournamentState.tournamentStatus;
    if (
      tournamentState.tournamentStatus === 'STANDBY' &&
      prev &&
      prev !== 'STANDBY'
    ) {
      if (endSequenceFallbackTimerRef.current !== null) {
        window.clearTimeout(endSequenceFallbackTimerRef.current);
        endSequenceFallbackTimerRef.current = null;
      }
      shownOutcomeMatchIdsRef.current.clear();
      completedOutcomeMatchIdsRef.current.clear();
      endSequenceMatchIdsRef.current.clear();
      shownVsKeysRef.current.clear();
      pendingVsReasonRef.current = null;
      pendingOutcomeModalRef.current = null;
      lastGrandFinalOutcomeRef.current = null;
      podiumOpenRef.current = false;
      pcOutcomeModalRef.current = null;
      frozenHighlightRef.current = [];
      replayRenderMatchRef.current = null;
      replayBufferRef.current.clear();
      lastIntroTriggerKeyRef.current = '';
      introHoldControlsRef.current = false;
      broadcastRef.current.resetSequence();
      setVsOverlayData(null);
      setPodiumOpen(false);
      setPcOutcomeModal(null);
      setLiveDuelPhase('READY');
      setLiveDuelCountdown(0);
      if (duelMatchRef.current) {
        duelMatchRef.current.phase = 'READY';
        for (const r of duelMatchRef.current.robots) r.isReady = false;
      }
      hostRef.current?.resetReadyStates();
    }
  }, [tournamentState.tournamentStatus]);

  // Keep connected Phone Controller(s) synced with Management's STANDBY / 3..2..1 / TOURNAMENT STARTED gate & live match phase!
  useEffect(() => {
    const host = hostRef.current;
    if (!host || failoverActiveRef.current || failoverHosting) return;
    const mode = progress?.currentMatch?.mode ?? selectedMode;
    const teamNames =
      mode === '2p-1v1'
        ? {
            home: activeTeamName || duelP1Team || '',
            away: progress?.opponentName || 'TBD',
          }
        : progress?.currentMatch
          ? { home: progress.currentMatch.homeTeam, away: progress.currentMatch.awayTeam }
          : { home: activeTeamName || duelP1Team || '', away: 'TBD' };
    const effectivePhase = !isTournamentEffectivelyStarted ? 'READY' : liveDuelPhase;
    host.updateLobbyMeta(mode, teamNames, effectivePhase, {
      waitingForOpponent: Boolean(progress?.waitingForOpponent),
      roomLabel: progress?.currentMatch?.label || 'Tournament Room',
      allowPlayerPause: true,
      tournamentStarted: isTournamentEffectivelyStarted,
      tournamentCountdown: tournamentState.tournamentCountdown ?? null,
    });
    // Also push live tournament bracket + room codes to any phone still lingering on this PC's 1-hop QR host
    // so the phone always knows the authoritative next room code (e.g. Grand Final FGEB)!
    if (tournamentState.bracket.length > 0) {
      const codes = tournamentState.roomCodesByMatchId ?? {};
      const metaBracket: SpectatorBracketItem[] = tournamentState.bracket.map((bm) => ({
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
      host.broadcastTournamentMeta([], metaBracket);
    }
  }, [
    failoverHosting,
    isTournamentEffectivelyStarted,
    tournamentState.tournamentCountdown,
    tournamentState.bracket,
    tournamentState.roomCodesByMatchId,
    liveDuelPhase,
    progress?.currentMatch?.mode,
    progress?.currentMatch?.homeTeam,
    progress?.currentMatch?.awayTeam,
    progress?.currentMatch?.label,
    progress?.waitingForOpponent,
    selectedMode,
    activeTeamName,
    duelP1Team,
  ]);

  // Direct 1-Hop Phone -> Management Cloudflare Room handoff ONLY AFTER Management is PROVEN LIVE on that exact roomCode!
  // Prevents ever transferring a phone onto a stale/closed Management room (which caused infinite "Reconnecting...")!
  useEffect(() => {
    const host = hostRef.current;
    if (
      !host ||
      failoverActiveRef.current ||
      failoverHosting ||
      !mgmtLinked ||
      !mgmtStateSyncedRef.current ||
      !managementRoomCode ||
      verifiedMgmtRoomCode !== managementRoomCode ||
      !progress?.mySide ||
      !hostStatus
    ) {
      return;
    }
    if (managementRoomCode === host.roomCode) return;
    // Clear handoff keys from previous rooms so advancing to Grand Final / next stage always transfers cleanly!
    for (const key of Array.from(handedOffRoomKeysRef.current)) {
      if (!key.startsWith(`${managementRoomCode}:`)) {
        handedOffRoomKeysRef.current.delete(key);
      }
    }
    const mode = progress.currentMatch?.mode ?? selectedMode;
    transferConnectedLocalPhonesTo(managementRoomCode, mode, progress.mySide);

    // Safety retry: if a phone fell back to the 1-hop host or reconnected briefly, re-emit transfer after 1.6s!
    const retryTimer = window.setTimeout(() => {
      const latestSt = hostStatusRef.current;
      const stillOnLocal =
        latestSt &&
        (['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] as PlayerSlot[]).some((s) =>
          Boolean(latestSt.connectedSlots[s]),
        );
      if (stillOnLocal && !failoverActiveRef.current) {
        transferConnectedLocalPhonesTo(managementRoomCode, mode, progress.mySide!, {
          force: true,
        });
      }
    }, 1600);
    return () => {
      window.clearTimeout(retryTimer);
    };
  }, [
    failoverHosting,
    mgmtLinked,
    managementRoomCode,
    verifiedMgmtRoomCode,
    progress?.mySide,
    progress?.currentMatch?.mode,
    selectedMode,
    hostStatus,
    transferConnectedLocalPhonesTo,
  ]);

  // Open the next active tournament match in inline 3D Spectator (or open Bracket modal if none hosted yet)
  const openLiveMatchSpectator = useCallback(() => {
    const codes = tournamentState.roomCodesByMatchId ?? {};
    const candidates = [
      ...formatBracket.filter(
        (m) =>
          !m.isBye &&
          m.status !== 'FINISHED' &&
          m.id !== progress?.currentMatch?.id &&
          Boolean(codes[m.id]),
      ),
      ...tournamentState.bracket.filter(
        (m) => !m.isBye && m.status !== 'FINISHED' && Boolean(codes[m.id]),
      ),
    ];
    const target =
      candidates.find((m) => m.status === 'LIVE') ??
      candidates.find((m) => !isPlaceholderTeamName(m.homeTeam) && !isPlaceholderTeamName(m.awayTeam)) ??
      candidates[0];
    if (target && codes[target.id]) {
      setPcOutcomeModal(null);
      setBracketModalOpen(false);
      setInlineSpectateTarget({
        roomCode: codes[target.id],
        label: target.label,
        mode: target.mode,
        homeTeam: target.homeTeam,
        awayTeam: target.awayTeam,
      });
      return;
    }
    setPcOutcomeModal(null);
    setBracketViewTab('bracket');
    setBracketModalOpen(true);
  }, [formatBracket, progress?.currentMatch?.id, tournamentState.bracket, tournamentState.roomCodesByMatchId]);

  // Automatically pop up the unified WIN / LOSE + Live Bracket (Green Win / Red X Lose) modal right on the PC screen!
  useEffect(() => {
    if (step !== 'duel1v1' && step !== 'screen') return;
    const cid = portalClientIdRef.current;
    const cleanTeam = (
      progress?.myTeamName ||
      activeTeamName ||
      duelP1Team ||
      activeTeamNameRef.current
    )
      .trim()
      .toUpperCase();
    if (!cid && !cleanTeam) return;

    const resolveSideInMatch = (m: BracketMatch): 'home' | 'away' | null => {
      if (cid && m.homeClientId === cid) return 'home';
      if (cid && m.awayClientId === cid) return 'away';
      if (cleanTeam && !isPlaceholderTeamName(cleanTeam)) {
        if (m.homeTeam.trim().toUpperCase() === cleanTeam) return 'home';
        if (m.awayTeam.trim().toUpperCase() === cleanTeam) return 'away';
      }
      return null;
    };

    const myUnshownFinished = formatBracket
      .filter(
        (m) =>
          m.status === 'FINISHED' &&
          !m.isBye &&
          Boolean(m.winner) &&
          resolveSideInMatch(m) !== null &&
          !shownOutcomeMatchIdsRef.current.has(m.id),
      )
      .sort((a, b) => {
        const aGf = isGrandFinalMatch(a) ? 1 : 0;
        const bGf = isGrandFinalMatch(b) ? 1 : 0;
        if (aGf !== bGf) return aGf - bGf;
        return a.roundIndex - b.roundIndex;
      });
    if (myUnshownFinished.length === 0) return;

    const latest = myUnshownFinished[myUnshownFinished.length - 1];
    const mySide = resolveSideInMatch(latest);
    if (!mySide || !latest.winner) return;
    shownOutcomeMatchIdsRef.current.add(latest.id);
    // Clear any in-flight VS. overlay so Walkover/finish transitions straight into end banner / Podium / Bracket Slide
    setVsOverlayData(null);

    const myResolvedName = mySide === 'home' ? latest.homeTeam : latest.awayTeam;
    const didWin = latest.winner === mySide;
    const isGrandFinal = isGrandFinalMatch(latest);
    const isChamp = didWin && isGrandFinal;
    // If Grand Final just finished while an earlier match's 5.0s outcome modal was still open,
    // close the stale modal immediately so its auto-transition timer can never clobber ChampionPodiumOverlay!
    if (isGrandFinal && pcOutcomeModalRef.current && pcOutcomeModalRef.current.matchId !== latest.id) {
      completedOutcomeMatchIdsRef.current.add(pcOutcomeModalRef.current.matchId);
      pcOutcomeModalRef.current = null;
      setPcOutcomeModal(null);
    }
    const destMatch =
      progress?.currentMatch &&
      progress.currentMatch.id !== latest.id &&
      progress.currentMatch.status !== 'FINISHED'
        ? progress.currentMatch
        : undefined;
    const hasMoreFights = Boolean(destMatch) || Boolean(progress?.hasMoreFights);

    const placementTargetText =
      destMatch?.placementBadge
        ? destMatch.placementBadge
        : destMatch?.winnerPlacement !== undefined && destMatch?.loserPlacement !== undefined
          ? `${formatOrdinalPlacement(destMatch.winnerPlacement)} / ${formatOrdinalPlacement(destMatch.loserPlacement)} Place`
          : destMatch?.placementTier === '2nd-place'
            ? '2nd Place (2nd vs 3rd)'
            : destMatch?.placementTier === '3rd-place'
              ? '3rd Place (3rd vs 4th)'
              : destMatch?.placementTier === '5th-sf' || destMatch?.placementTier === '5th-place'
                ? '5th / 6th Place'
                : destMatch?.placementTier === '7th-place'
                  ? '7th / 8th Place'
                  : destMatch?.roundTitle ?? 'Placement';

    const destStakes = destMatch ? describeMatchStakes(destMatch, formatBracket) : undefined;
    const subtitle = isChamp
      ? `${myResolvedName} won the Tournament!`
      : didWin
        ? destMatch
          ? `${destStakes?.title ?? destMatch.label} — ${destStakes?.stakesLine ?? 'Proceeding to the next round!'}. Stay in your arena!`
          : 'Advancing to the next round!'
        : destMatch
          ? `Do not exit! ${destStakes?.title ?? `Fight for ${placementTargetText}`} — ${destStakes?.stakesLine ?? 'proceeding to your placement arena now!'}`
          : 'Eliminated from the bracket. You can spectate live matches or view the bracket.';

    // Cache both teams' actual live robot colors & player names before leaving this room (for Podium & next rooms)
    const liveRobotsForCache = duelMatchRef.current?.robots;
    if (liveRobotsForCache) {
      const homeBot = liveRobotsForCache.find((r) => r.team === 'home' && !r.hidden);
      const awayBot = liveRobotsForCache.find((r) => r.team === 'away' && !r.hidden);
      if (homeBot && !isPlaceholderTeamName(latest.homeTeam)) {
        teamRobotVisualsRef.current.set(latest.homeTeam.trim().toUpperCase(), {
          bodyColor: resolveRobotHex(homeBot.color),
          armColor: resolveRobotHex(homeBot.armColor),
          playerName: homeBot.playerName || undefined,
        });
      }
      if (awayBot && !isPlaceholderTeamName(latest.awayTeam)) {
        teamRobotVisualsRef.current.set(latest.awayTeam.trim().toUpperCase(), {
          bodyColor: resolveRobotHex(awayBot.color),
          armColor: resolveRobotHex(awayBot.armColor),
          playerName: awayBot.playerName || undefined,
        });
      }
    }

    const outcomePayload = {
      matchId: latest.id,
      outcome: (isChamp ? 'champion' : didWin ? 'win' : 'lose') as 'win' | 'lose' | 'champion',
      homeTeam: latest.homeTeam,
      awayTeam: latest.awayTeam,
      scoreHome: latest.scoreHome,
      scoreAway: latest.scoreAway,
      matchLabel: latest.label,
      nextRoomLabel: destMatch?.label,
      destMatchId: destMatch?.id,
      opponentAlreadyHere: destMatch ? !progress?.waitingForOpponent : false,
      hasMoreFights,
      isGrandFinal,
      subtitle,
    };
    if (isGrandFinal) {
      lastGrandFinalOutcomeRef.current = outcomePayload;
    }

    const arenaCurrentlyOpen =
      (step === 'duel1v1' && duelArenaOpenRef.current) ||
      (step === 'screen' && teamArenaOpenRef.current);

    if (arenaCurrentlyOpen && !endSequenceMatchIdsRef.current.has(latest.id)) {
      endSequenceMatchIdsRef.current.add(latest.id);
      const frozen = replayBufferRef.current.freezeForPlayback(5000);
      frozenHighlightRef.current = frozen;
      const srcMatch = duelMatchRef.current;
      if (srcMatch) {
        replayRenderMatchRef.current = {
          ...srcMatch,
          ball: { ...srcMatch.ball },
          robots: srcMatch.robots.map((r) => ({ ...r })),
        };
      } else {
        replayRenderMatchRef.current = null;
      }

      const lastFrame = frozen.length > 0 ? frozen[frozen.length - 1].data : null;
      let focusX = 0;
      let focusZ = 0;
      if (isSumoPortal) {
        const winRobot =
          lastFrame?.robots.find((r) =>
            latest.winner === 'away' ? r.slot === 'p2' : r.slot === 'p1',
          ) ??
          srcMatch?.robots.find((r) =>
            latest.winner === 'away' ? r.slot === 'p2' : r.slot === 'p1',
          );
        if (winRobot) {
          focusX = winRobot.x;
          focusZ = winRobot.z;
        }
      } else if (lastFrame) {
        focusX = lastFrame.ballX;
        focusZ = lastFrame.ballZ;
      } else if (srcMatch) {
        focusX = srcMatch.ball.x;
        focusZ = srcMatch.ball.z;
      }

      pendingOutcomeModalRef.current = outcomePayload;
      introHoldControlsRef.current = false;
      const hasHighlightFrames = frozen.length >= 2 && Boolean(replayRenderMatchRef.current);
      const finalizeEndSequence = () => {
        if (endSequenceFallbackTimerRef.current !== null) {
          window.clearTimeout(endSequenceFallbackTimerRef.current);
          endSequenceFallbackTimerRef.current = null;
        }
        const pending = pendingOutcomeModalRef.current;
        if (!pending || pending.matchId !== latest.id) return;
        pendingOutcomeModalRef.current = null;
        frozenHighlightRef.current = [];
        replayRenderMatchRef.current = null;
        if (pending.isGrandFinal) {
          podiumOpenRef.current = true;
          setPodiumOpen(true);
        } else {
          pcOutcomeModalRef.current = pending;
          setPcOutcomeModal(pending);
        }
      };

      broadcastRef.current.startEndSequence({
        outcome: didWin ? 'win' : 'lose',
        outcomeSubtitle: isChamp
          ? `${myResolvedName} · TOURNAMENT CHAMPION`
          : `${latest.homeTeam} ${latest.scoreHome} – ${latest.scoreAway} ${latest.awayTeam}`,
        winnerSide: latest.winner,
        focusX,
        focusZ,
        hasHighlight: hasHighlightFrames,
        bannerDurationMs: 2500,
        highlightDurationMs: 8000,
        onComplete: finalizeEndSequence,
      });

      // Wall-clock fallback timer guarantees Walkover & background-tab Grand Final finishes ALWAYS open
      // ChampionPodiumOverlay / Outcome Modal even when Chrome pauses requestAnimationFrame in an unfocused tab!
      if (endSequenceFallbackTimerRef.current !== null) {
        window.clearTimeout(endSequenceFallbackTimerRef.current);
      }
      endSequenceFallbackTimerRef.current = window.setTimeout(() => {
        endSequenceFallbackTimerRef.current = null;
        if (pendingOutcomeModalRef.current?.matchId === latest.id) {
          broadcastRef.current.resetSequence();
          finalizeEndSequence();
        }
      }, hasHighlightFrames ? 11500 : 2850);
    } else if (isGrandFinal) {
      podiumOpenRef.current = true;
      setPodiumOpen(true);
    } else {
      pcOutcomeModalRef.current = outcomePayload;
      setPcOutcomeModal(outcomePayload);
    }

    // Fallback: if any phone controller is still connected to this PC's local hostRef (before 1-hop handoff),
    // notify those phones of elimination / championship / next room so 2v2 & 3v3 phones NEVER miss YOU WIN / YOU LOSE!
    const localHost = hostRef.current;
    if (localHost && hostStatus) {
      const winnerName = latest.winner === 'home' ? latest.homeTeam : latest.awayTeam;
      const allSlots: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
      const connectedLocalSlots = allSlots.filter((s) => Boolean(hostStatus.connectedSlots[s]));
      if (connectedLocalSlots.length > 0) {
        if (isChamp) {
          for (const s of connectedLocalSlots) {
            localHost.notifyChampion(
              s,
              myResolvedName,
              latest.scoreHome,
              latest.scoreAway,
              `${myResolvedName} won the Tournament (${latest.scoreHome} - ${latest.scoreAway})!`,
              managementRoomCode || localHost.roomCode,
            );
          }
        } else if (!didWin && !hasMoreFights) {
          const codes = tournamentState.roomCodesByMatchId ?? {};
          const otherLive = formatBracket.find(
            (m) => !m.isBye && m.status !== 'FINISHED' && Boolean(codes[m.id]),
          );
          const specCode = otherLive ? codes[otherLive.id] : managementRoomCode;
          for (const s of connectedLocalSlots) {
            localHost.notifyEliminated(
              s,
              `${winnerName} won ${latest.label} (${latest.scoreHome} - ${latest.scoreAway}). Thanks for playing!`,
              specCode,
            );
          }
        }
      }
    }
  }, [
    step,
    activeTeamName,
    duelP1Team,
    progress?.myTeamName,
    formatBracket,
    progress?.currentMatch,
    progress?.waitingForOpponent,
    progress?.hasMoreFights,
    hostStatus,
    managementRoomCode,
    tournamentState.roomCodesByMatchId,
  ]);

  // Automatically record & update this player's personal Soccer tournament history on match completion / tournament finish
  useEffect(() => {
    if (step !== 'screen' && step !== 'duel1v1') return;
    const rawTeam = (progress?.myTeamName || activeTeamName).trim();
    if (!rawTeam || isPlaceholderTeamName(rawTeam)) return;
    const cleanTeam = rawTeam.toUpperCase();
    const cid = portalClientIdRef.current;

    const resolveSideInMatch = (m: BracketMatch): 'home' | 'away' | null => {
      if (cid && m.homeClientId === cid) return 'home';
      if (cid && m.awayClientId === cid) return 'away';
      if (m.homeTeam.trim().toUpperCase() === cleanTeam) return 'home';
      if (m.awayTeam.trim().toUpperCase() === cleanTeam) return 'away';
      return null;
    };

    const myFinished = formatBracket.filter(
      (m) => m.status === 'FINISHED' && !m.isBye && resolveSideInMatch(m) !== null,
    );
    const tournamentFinishedForMe = Boolean(
      progress && (progress.isChampion || progress.isEliminated || !progress.hasMoreFights),
    );
    if (myFinished.length === 0 && !tournamentFinishedForMe) return;

    const leaderboard = computeTournamentLeaderboard(formatBracket, selectedMode);
    const myRow = leaderboard.find((row) => row.teamName.trim().toUpperCase() === cleanTeam);

    let wins = myRow?.wins ?? 0;
    let losses = myRow?.losses ?? 0;
    let goalsFor = myRow?.goalsFor ?? 0;
    let goalsAgainst = myRow?.goalsAgainst ?? 0;
    if (!myRow && myFinished.length > 0) {
      for (const m of myFinished) {
        const side = resolveSideInMatch(m);
        if (!side) continue;
        if (m.winner === side) wins += 1;
        else if (m.winner) losses += 1;
        goalsFor += side === 'home' ? m.scoreHome : m.scoreAway;
        goalsAgainst += side === 'home' ? m.scoreAway : m.scoreHome;
      }
    }

    const placement =
      progress?.finalPlacement ??
      myRow?.finalPlacement ??
      (progress?.isChampion ? 1 : myRow?.rank ?? null);
    const totalParticipants = leaderboard.length > 0 ? leaderboard.length : null;
    const eventName =
      tournamentState.eventMeta?.eventName?.trim() ||
      (isSumoPortal ? 'E-Sumo 1v1 Tournament' : 'E-Robot Soccer Tournament');
    const resolvedTournamentId =
      tournamentState.activeSlotId?.trim() ||
      eventName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') ||
      'active';
    const modeLabel = `${formatLabel(selectedMode)} · ${ruleLabel(selectedRule, selectedMode)}`;
    const placementPrefix = placement
      ? `${formatOrdinalPlacement(placement)} Place`
      : progress?.isChampion
        ? '1st Place'
        : progress?.isEliminated
          ? 'Eliminated'
          : 'In Progress';
    const resultSummary = `${placementPrefix} · ${wins}W-${losses}L (${goalsFor}-${goalsAgainst})`;

    const standings = leaderboard.map((row) => ({
      rank: row.rank,
      name: row.teamName,
      result: `${row.wins}W-${row.losses}L · ${row.goalsFor}-${row.goalsAgainst} GF/GA${
        row.placementLabel ? ` · ${row.placementLabel}` : ''
      }`,
      isMe: row.teamName.trim().toUpperCase() === cleanTeam,
    }));

    const sig = JSON.stringify({
      tid: resolvedTournamentId,
      team: cleanTeam,
      finished: myFinished.length,
      placement,
      wins,
      losses,
      goalsFor,
      goalsAgainst,
      status: progress?.isChampion
        ? 'CHAMPION'
        : progress?.isEliminated
          ? 'ELIMINATED'
          : !progress?.hasMoreFights
            ? 'FINISHED'
            : 'ACTIVE',
      standingsLen: standings.length,
      top: standings[0]?.name ?? '',
    });
    if (lastSavedHistorySigRef.current === sig) return;
    lastSavedHistorySigRef.current = sig;

    const historyGame = isSumoPortal ? 'sumo' : 'soccer';
    savePlayerTournamentHistory({
      id: `${historyGame}:${resolvedTournamentId}`,
      game: historyGame,
      tournamentId: resolvedTournamentId,
      eventName,
      playedAt: Date.now(),
      playerName: rawTeam,
      placement,
      totalParticipants,
      modeLabel,
      resultSummary,
      details: {
        Format: formatLabel(selectedMode),
        Rule: ruleLabel(selectedRule, selectedMode),
        Record: `${wins}W-${losses}L`,
        'Goals For': goalsFor,
        'Goals Against': goalsAgainst,
        Status: progress?.isChampion
          ? 'Champion'
          : progress?.isEliminated
            ? 'Eliminated'
            : !progress?.hasMoreFights
              ? 'Finished'
              : 'In Progress',
      },
      standings: standings.length > 0 ? standings : undefined,
      bracket:
        formatBracket.length > 0
          ? formatBracket.map((m) => ({
              id: m.id,
              roundIndex: m.roundIndex,
              roundTitle: m.roundTitle,
              label: m.label,
              homeTeam: m.homeTeam,
              awayTeam: m.awayTeam,
              scoreHome: m.scoreHome,
              scoreAway: m.scoreAway,
              isBye: m.isBye,
              status: m.status,
              winner: m.winner,
              isPlacementMatch: Boolean(m.placementTier),
              placementTitle: m.placementTier ? m.roundTitle || m.label : undefined,
            }))
          : undefined,
    });
  }, [
    step,
    activeTeamName,
    progress,
    formatBracket,
    selectedMode,
    selectedRule,
    tournamentState.activeSlotId,
    tournamentState.eventMeta?.eventName,
  ]);

  // Ready gate for autonomous Failover Host: starts Soccer/Sumo kickoff countdown ONLY after required human slots tap READY
  // and the tournament 3..2..1 countdown has finished!
  const checkFailoverReadyGate = useCallback(
    (st: WirelessHostStatus | null) => {
      if (!st || !failoverActiveRef.current || !failoverHostRef.current) return;
      const cur = duelMatchRef.current;
      const fMeta = failoverMetaRef.current;
      if (!cur || !fMeta) return;
      const curState = latestTournamentStateRef.current;
      if (
        curState.tournamentStatus === 'STANDBY' ||
        (curState.tournamentCountdown !== null && curState.tournamentCountdown !== undefined)
      ) {
        return;
      }

      const sumoMatch = isSumoPortal ? failoverSumoRef.current : null;
      const isReadyPhase = isSumoPortal
        ? Boolean(sumoMatch && sumoMatch.phase === 'READY')
        : cur.phase === 'READY';
      if (!isReadyPhase) return;

      const homeSlots: PlayerSlot[] =
        fMeta.mode === '3v3-cpu'
          ? ['p1', 'p2', 'p3']
          : fMeta.mode === '2v2-cpu'
            ? ['p1', 'p2']
            : ['p1'];
      const awaySlots: PlayerSlot[] =
        fMeta.mode === '3v3-cpu'
          ? ['p4', 'p5', 'p6']
          : fMeta.mode === '2v2-cpu'
            ? ['p3', 'p4']
            : fMeta.mode === '2p-1v1'
              ? ['p2']
              : [];

      let allReady = false;
      if (fMeta.homeIsCpu && !fMeta.awayIsCpu) {
        allReady =
          awaySlots.length > 0 &&
          awaySlots.every((s) => Boolean(st.connectedSlots[s] && st.readySlots[s]));
      } else if (!fMeta.homeIsCpu && fMeta.awayIsCpu) {
        allReady =
          homeSlots.length > 0 &&
          homeSlots.every((s) => Boolean(st.connectedSlots[s] && st.readySlots[s]));
      } else if (!fMeta.homeIsCpu && !fMeta.awayIsCpu) {
        const homeConn = homeSlots.filter((s) => Boolean(st.connectedSlots[s]));
        const awayConn = awaySlots.filter((s) => Boolean(st.connectedSlots[s]));
        allReady =
          homeConn.length > 0 &&
          awayConn.length > 0 &&
          homeConn.every((s) => Boolean(st.readySlots[s])) &&
          awayConn.every((s) => Boolean(st.readySlots[s]));
      }

      if (!allReady) return;

      if (isSumoPortal && sumoMatch) {
        const introDur = sumoMatch.roundNumber > 1 ? 3.90 : 5.25;
        sumoMatch.phase = 'REVEAL';
        sumoMatch.revealTimer = introDur;
        sumoMatch.countdownTimer = 0;
        cur.phase = 'COUNTDOWN';
        cur.countdownTimer = introDur;
        setLiveSumoState({
          phase: 'REVEAL',
          p1Ready: sumoMatch.p1Ready,
          p2Ready: sumoMatch.p2Ready,
          roundNumber: sumoMatch.roundNumber,
        });
      } else {
        startCountdownInPlace(cur);
      }
      setLiveDuelPhase(cur.phase);
      setLiveDuelCountdown(Math.ceil(cur.countdownTimer || 0));
      failoverHostRef.current.updateLobbyMeta(cur.mode, failoverTeamNamesRef.current, cur.phase, {
        roomLabel: fMeta.matchLabel || 'Tournament Room',
        allowPlayerPause: true,
        tournamentStarted: true,
        tournamentCountdown: null,
      });
    },
    [isSumoPortal],
  );
  const checkFailoverReadyGateRef = useRef(checkFailoverReadyGate);
  checkFailoverReadyGateRef.current = checkFailoverReadyGate;

  // Auto-finish stuck TOURNAMENT STARTING 3..2..1 countdown if Management stops sending updates (>1.1s) or failover activates
  useEffect(() => {
    const cd = tournamentState.tournamentCountdown;
    if (cd === null || cd === undefined) return;

    const silentMs = Date.now() - lastHubStateAtRef.current;
    const isStaleOrFailover = failoverActiveRef.current || failoverHosting || silentMs >= 1100;
    const delayMs =
      cd > 0
        ? isStaleOrFailover
          ? 1000
          : Math.max(100, 1100 - silentMs)
        : isStaleOrFailover
          ? 700
          : Math.max(700, 1100 - silentMs);

    const timer = window.setTimeout(() => {
      const nowSilentMs = Date.now() - lastHubStateAtRef.current;
      if (!failoverActiveRef.current && nowSilentMs < 1050) return;

      const nextCd: 0 | 1 | 2 | 3 | null =
        cd === 3 ? 2 : cd === 2 ? 1 : cd === 1 ? 0 : null;
      setTournamentState((prev) => {
        if (prev.tournamentCountdown !== cd) return prev;
        return {
          ...prev,
          tournamentStatus: 'STARTED',
          tournamentCountdown: nextCd,
        };
      });

      const cur = duelMatchRef.current;
      const mode = cur?.mode ?? selectedModeRef.current;
      const phase = cur?.phase ?? 'READY';
      failoverHostRef.current?.updateLobbyMeta(mode, failoverTeamNamesRef.current, phase, {
        roomLabel: failoverMetaRef.current?.matchLabel || 'Tournament Room',
        allowPlayerPause: true,
        tournamentStarted: true,
        tournamentCountdown: nextCd,
      });

      if (nextCd === null) {
        latestTournamentStateRef.current = {
          ...latestTournamentStateRef.current,
          tournamentStatus: 'STARTED',
          tournamentCountdown: null,
        };
        checkFailoverReadyGateRef.current(failoverHostStatusRef.current);
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [tournamentState.tournamentCountdown, failoverHosting]);

  // Keep Failover Host lobby meta synced with tournamentStarted & tournamentCountdown so Phone Controllers unlock READY cleanly
  useEffect(() => {
    const fHost = failoverHostRef.current;
    if (!failoverHosting || !fHost) return;
    const cur = duelMatchRef.current;
    const mode = cur?.mode ?? progress?.currentMatch?.mode ?? selectedMode;
    const phase = cur?.phase ?? liveDuelPhase;
    const isStartedNow =
      tournamentState.tournamentStatus === 'STARTED' ||
      (tournamentState.tournamentCountdown !== null &&
        tournamentState.tournamentCountdown !== undefined);
    const waitingForOppNow =
      isPlaceholderTeamName(failoverTeamNamesRef.current.home) ||
      isPlaceholderTeamName(failoverTeamNamesRef.current.away);
    fHost.updateLobbyMeta(mode, failoverTeamNamesRef.current, phase, {
      waitingForOpponent: waitingForOppNow,
      roomLabel: failoverMetaRef.current?.matchLabel || progress?.currentMatch?.label || 'Tournament Room',
      allowPlayerPause: true,
      tournamentStarted: isStartedNow,
      tournamentCountdown: tournamentState.tournamentCountdown ?? null,
    });
  }, [
    failoverHosting,
    tournamentState.tournamentCountdown,
    tournamentState.tournamentStatus,
    liveDuelPhase,
    progress?.currentMatch?.mode,
    progress?.currentMatch?.label,
    selectedMode,
  ]);

  // Live Sync of Dynamic Opponent / AI into Active Failover Host (Soccer + E-Sumo 1:1 parity):
  // If Management adds an AI opponent (e.g. "EROVOUTIKA AI HARD 1") or a real team replaces "TBD" while Failover Host
  // is active, immediately sync team names, CPU flags/difficulty, 3D robot visibility/names/ready state, Sumo bots,
  // Phone lobby metadata, and scoreboard HUD so the screen NEVER stays stuck on "0 TBD" with an invisible AI robot!
  useEffect(() => {
    const cm = progress?.currentMatch;
    if (!failoverHosting || !failoverActiveRef.current || !cm) return;
    const fMeta = failoverMetaRef.current;
    if (fMeta && fMeta.matchId && cm.id !== fMeta.matchId) return;

    const homeIsCpu = isAiOpponentName(cm.homeTeam) || isAiOpponentName(failoverTeamNamesRef.current.home);
    const awayIsCpu = isAiOpponentName(cm.awayTeam) || isAiOpponentName(failoverTeamNamesRef.current.away);
    const resolvedVis = resolveFailoverTeamAndVisibility({
      bracketHome: cm.homeTeam,
      bracketAway: cm.awayTeam,
      prevHome: failoverTeamNamesRef.current.home,
      prevAway: failoverTeamNamesRef.current.away,
      activeTeamName: activeTeamNameRef.current,
      mySide: progress?.mySide ?? null,
      homeIsCpu,
      awayIsCpu,
      connectedSlots:
        failoverHostStatusRef.current?.connectedSlots ?? hostStatusRef.current?.connectedSlots,
    });
    const resolvedHome = resolvedVis.homeTeam;
    const resolvedAway = resolvedVis.awayTeam;
    const homeReal = resolvedVis.homeReal;
    const awayReal = resolvedVis.awayReal;
    const resolvedHomeIsCpu = isAiOpponentName(resolvedHome);
    const resolvedAwayIsCpu = isAiOpponentName(resolvedAway);
    const homeCpuDiff: CpuDifficulty =
      cm.homeCpuDifficulty ?? parseNamedCpuTeam(resolvedHome)?.difficulty ?? fMeta?.homeCpuDiff ?? 'hard';
    const awayCpuDiff: CpuDifficulty =
      cm.awayCpuDifficulty ?? parseNamedCpuTeam(resolvedAway)?.difficulty ?? fMeta?.awayCpuDiff ?? 'hard';
    const waitingForOppNow = !homeReal || !awayReal;

    failoverTeamNamesRef.current = { home: resolvedHome, away: resolvedAway };
    if (failoverMetaRef.current) {
      if (!failoverMetaRef.current.matchId) failoverMetaRef.current.matchId = cm.id;
      failoverMetaRef.current.matchLabel = cm.label || failoverMetaRef.current.matchLabel;
      failoverMetaRef.current.homeTeam = resolvedHome;
      failoverMetaRef.current.awayTeam = resolvedAway;
      failoverMetaRef.current.homeIsCpu = resolvedHomeIsCpu;
      failoverMetaRef.current.awayIsCpu = resolvedAwayIsCpu;
      failoverMetaRef.current.homeCpuDiff = homeCpuDiff;
      failoverMetaRef.current.awayCpuDiff = awayCpuDiff;
    }

    const cur = duelMatchRef.current;
    if (cur) {
      if (!isSumoPortal) {
        setCpuDifficulty(cur, resolvedAwayIsCpu ? awayCpuDiff : homeCpuDiff);
      }
      for (const r of cur.robots) {
        const isHomeBot = r.team === 'home';
        const sideReal = isHomeBot ? homeReal : awayReal;
        const sideCpu = isHomeBot ? resolvedHomeIsCpu : resolvedAwayIsCpu;
        const sideName = isHomeBot ? resolvedHome : resolvedAway;
        const nextHidden = resolvedVis.isRobotHidden(r.slot, r.team);
        if (!nextHidden) {
          r.hidden = false;
          if (sideCpu) {
            r.playerName = sideName;
            r.isReady = true;
          } else if (sideReal && (!r.playerName || isPlaceholderTeamName(r.playerName))) {
            r.playerName = sideName;
          }
        } else {
          r.hidden = true;
        }
      }
    }

    const sm = isSumoPortal ? failoverSumoRef.current : null;
    if (sm) {
      sm.playMode = resolvedHomeIsCpu || resolvedAwayIsCpu ? '1vcpu' : '1v1-local';
      sm.difficulty = resolvedAwayIsCpu ? awayCpuDiff : homeCpuDiff;
      sm.bots[0].name = resolvedHome;
      sm.bots[0].isCpu = resolvedHomeIsCpu;
      sm.bots[0].hidden = resolvedVis.isRobotHidden('p1', 'home');
      if (resolvedHomeIsCpu) sm.p1Ready = true;
      sm.bots[1].name = resolvedAway;
      sm.bots[1].isCpu = resolvedAwayIsCpu;
      sm.bots[1].hidden = resolvedVis.isRobotHidden('p2', 'away');
      if (resolvedAwayIsCpu) sm.p2Ready = true;
      setLiveSumoState((prev) =>
        prev &&
        prev.phase === sm.phase &&
        prev.p1Ready === sm.p1Ready &&
        prev.p2Ready === sm.p2Ready &&
        prev.roundNumber === sm.roundNumber
          ? prev
          : {
              phase: sm.phase,
              p1Ready: sm.p1Ready,
              p2Ready: sm.p2Ready,
              roundNumber: sm.roundNumber,
            },
      );
    }

    const isStartedNow =
      tournamentState.tournamentStatus === 'STARTED' ||
      (tournamentState.tournamentCountdown !== null &&
        tournamentState.tournamentCountdown !== undefined);
    failoverHostRef.current?.updateLobbyMeta(
      cur?.mode ?? cm.mode ?? selectedMode,
      failoverTeamNamesRef.current,
      cur?.phase ?? liveDuelPhase,
      {
        waitingForOpponent: waitingForOppNow,
        roomLabel: failoverMetaRef.current?.matchLabel || cm.label || 'Tournament Room',
        allowPlayerPause: true,
        tournamentStarted: isStartedNow,
        tournamentCountdown: tournamentState.tournamentCountdown ?? null,
      },
    );

    setLiveDuelHud((prev) => {
      const scoreHome = cur?.scoreHome ?? prev?.scoreHome ?? 0;
      const scoreAway = cur?.scoreAway ?? prev?.scoreAway ?? 0;
      const timeRemaining = Math.floor(cur?.matchTimeRemaining ?? prev?.timeRemaining ?? 180);
      const overtime = Boolean(cur?.overtime ?? prev?.overtime);
      if (
        prev &&
        prev.teamHome === resolvedHome &&
        prev.teamAway === resolvedAway &&
        prev.scoreHome === scoreHome &&
        prev.scoreAway === scoreAway
      ) {
        return prev;
      }
      return {
        scoreHome,
        scoreAway,
        timeRemaining,
        overtime,
        teamHome: resolvedHome,
        teamAway: resolvedAway,
        spectatorCount: prev?.spectatorCount ?? 0,
        matchTitle: prev?.matchTitle,
        matchStakes: prev?.matchStakes,
        matchTone: prev?.matchTone,
      };
    });

    checkFailoverReadyGateRef.current(failoverHostStatusRef.current);
  }, [
    failoverHosting,
    isSumoPortal,
    progress?.currentMatch,
    tournamentState.tournamentStatus,
    tournamentState.tournamentCountdown,
    liveDuelPhase,
    selectedMode,
  ]);

  // Handback guard: if Failover Host activated while Management is actually ONLINE and the room is still idle
  // in READY (0 - 0) while Management's connectedSlotsByMatchId or fresh room code proves Management is alive for
  // this match, silently release Failover Host and reconnect to Management's authoritative stream!
  // (Never triggers while Management is offline or mid-match, preserving seamless zero-disconnect failover!)
  useEffect(() => {
    if (!mgmtLinked || !mgmtHostOnline) {
      failoverMgmtYieldedKeyRef.current = '';
      return;
    }
    if (!failoverHosting || !failoverActiveRef.current || !mgmtLinkedRef.current || !mgmtHostOnlineRef.current) return;
    const m = duelMatchRef.current;
    if (!m || m.phase !== 'READY' || m.scoreHome !== 0 || m.scoreAway !== 0) return;
    if (isSumoPortal && failoverSumoRef.current) {
      const sm = failoverSumoRef.current;
      if (sm.phase !== 'READY' || sm.scoreP1 !== 0 || sm.scoreP2 !== 0) return;
    }
    const matchId = failoverMetaRef.current?.matchId || progress?.currentMatch?.id;
    if (!matchId) return;

    const mgmtSlots = tournamentState.connectedSlotsByMatchId?.[matchId] ?? [];
    const mgmtRoomCodeForMatch = tournamentState.roomCodesByMatchId?.[matchId];
    const hasFreshCode = Boolean(
      mgmtRoomCodeForMatch &&
        failoverHostRef.current &&
        mgmtRoomCodeForMatch !== failoverHostRef.current.roomCode,
    );
    const hubFresh =
      lastRemoteMgmtStateAtRef.current > 0 && Date.now() - lastRemoteMgmtStateAtRef.current < 8000;
    const mgmtAliveForRoom = hubFresh && (hasFreshCode || mgmtSlots.length > 0);
    if (!mgmtAliveForRoom) return;

    const yieldKey = `${matchId}|${mgmtRoomCodeForMatch || ''}|${mgmtSlots.join(',')}`;
    if (failoverMgmtYieldedKeyRef.current === yieldKey) return;
    failoverMgmtYieldedKeyRef.current = yieldKey;
    yieldFailoverToMgmtRef.current?.();
  }, [
    mgmtLinked,
    mgmtHostOnline,
    failoverHosting,
    isSumoPortal,
    liveDuelPhase,
    liveDuelHud?.scoreHome,
    liveDuelHud?.scoreAway,
    progress?.currentMatch?.id,
    tournamentState.connectedSlotsByMatchId,
    tournamentState.roomCodesByMatchId,
  ]);

  // Reconcile bracket status / winners / roomCodes directly from room spectator tournament_meta & GAME_OVER frames
  // so Player PC NEVER misses Grand Final Walkover or match finishes even if Management Hub WS lags!
  const reconcileTournamentBracketFromSpectator = useCallback(
    (metaBracket?: SpectatorBracketItem[], frame?: SpectatorStateSnapshot) => {
      const hasMeta = Boolean(metaBracket && metaBracket.length > 0);
      const hasGrandFinalFrame = Boolean(
        frame && frame.phase === 'GAME_OVER' && (frame.isGrandFinal || Boolean(frame.championName)),
      );
      if (!hasMeta && !hasGrandFinalFrame) return;

      setTournamentState((prev) => {
        if (!prev.bracket || prev.bracket.length === 0) return prev;
        let bracketChanged = false;
        let codesChanged = false;
        const nextRoomCodes: Record<string, string> = { ...(prev.roomCodesByMatchId ?? {}) };
        const metaById = new Map<string, SpectatorBracketItem>();
        if (metaBracket) {
          for (const item of metaBracket) {
            metaById.set(item.id, item);
            if (item.roomCode && nextRoomCodes[item.id] !== item.roomCode) {
              nextRoomCodes[item.id] = item.roomCode;
              codesChanged = true;
            }
          }
        }

        const nextBracket = prev.bracket.map((bm) => {
          const item = metaById.get(bm.id);
          if (!item) return bm;
          const nextStatus =
            item.status === 'FINISHED' && item.winner !== null
              ? 'FINISHED'
              : bm.status === 'FINISHED'
                ? 'FINISHED'
                : item.status;
          const nextWinner =
            item.status === 'FINISHED' && item.winner !== null ? item.winner : bm.winner;
          const nextScoreHome =
            item.status === 'FINISHED' && item.winner !== null
              ? item.scoreHome
              : bm.status === 'FINISHED'
                ? bm.scoreHome
                : item.scoreHome;
          const nextScoreAway =
            item.status === 'FINISHED' && item.winner !== null
              ? item.scoreAway
              : bm.status === 'FINISHED'
                ? bm.scoreAway
                : item.scoreAway;
          const nextHomeTeam =
            item.homeTeam && !isPlaceholderTeamName(item.homeTeam) ? item.homeTeam : bm.homeTeam;
          const nextAwayTeam =
            item.awayTeam && !isPlaceholderTeamName(item.awayTeam) ? item.awayTeam : bm.awayTeam;
          if (
            nextStatus !== bm.status ||
            nextWinner !== bm.winner ||
            nextScoreHome !== bm.scoreHome ||
            nextScoreAway !== bm.scoreAway ||
            nextHomeTeam !== bm.homeTeam ||
            nextAwayTeam !== bm.awayTeam
          ) {
            bracketChanged = true;
            return {
              ...bm,
              status: nextStatus,
              winner: nextWinner,
              scoreHome: nextScoreHome,
              scoreAway: nextScoreAway,
              homeTeam: nextHomeTeam,
              awayTeam: nextAwayTeam,
            };
          }
          return bm;
        });

        if (hasGrandFinalFrame && frame) {
          const cleanFrameCode = frame.roomCode ? frame.roomCode.trim().toUpperCase() : '';
          const gfIndex = nextBracket.findIndex(
            (bm) =>
              isGrandFinalMatch(bm) &&
              (bm.mode === selectedModeRef.current || nextBracket.length <= 4) &&
              (!cleanFrameCode ||
                !nextRoomCodes[bm.id] ||
                nextRoomCodes[bm.id].trim().toUpperCase() === cleanFrameCode),
          );
          const fallbackGfIndex =
            gfIndex >= 0
              ? gfIndex
              : nextBracket.findIndex(
                  (bm) => isGrandFinalMatch(bm) && bm.mode === selectedModeRef.current,
                );
          if (fallbackGfIndex >= 0) {
            const gf = nextBracket[fallbackGfIndex];
            if (gf.status !== 'FINISHED' || gf.winner === null) {
              const champUpper = (frame.championName || '').trim().toUpperCase();
              const homeName =
                frame.teamNames?.home && !isPlaceholderTeamName(frame.teamNames.home)
                  ? frame.teamNames.home
                  : gf.homeTeam;
              const awayName =
                frame.teamNames?.away && !isPlaceholderTeamName(frame.teamNames.away)
                  ? frame.teamNames.away
                  : gf.awayTeam;
              let resolvedWinner: 'home' | 'away' | null = null;
              if (champUpper) {
                if (homeName.trim().toUpperCase() === champUpper) resolvedWinner = 'home';
                else if (awayName.trim().toUpperCase() === champUpper) resolvedWinner = 'away';
              }
              if (!resolvedWinner && frame.scoreHome !== frame.scoreAway) {
                resolvedWinner = frame.scoreHome > frame.scoreAway ? 'home' : 'away';
              }
              if (resolvedWinner) {
                bracketChanged = true;
                nextBracket[fallbackGfIndex] = {
                  ...gf,
                  status: 'FINISHED',
                  winner: resolvedWinner,
                  scoreHome: frame.scoreHome,
                  scoreAway: frame.scoreAway,
                  homeTeam: homeName,
                  awayTeam: awayName,
                };
              }
            }
          }
        }

        const allDone =
          nextBracket.length > 0 &&
          nextBracket.every((bm) => bm.isBye || bm.status === 'FINISHED');
        const anyProgressed = nextBracket.some(
          (bm) => !bm.isBye && (bm.status === 'LIVE' || bm.status === 'FINISHED'),
        );
        const nextTournamentStatus =
          allDone && prev.tournamentStatus !== 'FINISHED'
            ? 'FINISHED'
            : anyProgressed && prev.tournamentStatus === 'STANDBY'
              ? 'STARTED'
              : prev.tournamentStatus;

        if (!bracketChanged && !codesChanged && nextTournamentStatus === prev.tournamentStatus) {
          return prev;
        }
        return {
          ...prev,
          bracket: bracketChanged ? nextBracket : prev.bracket,
          roomCodesByMatchId: codesChanged ? nextRoomCodes : prev.roomCodesByMatchId,
          tournamentStatus: nextTournamentStatus,
        };
      });
    },
    [],
  );

  // Subscribe to Management's live match stream immediately once Management creates this room so PC renders authoritative 30Hz->60fps 3D!
  useEffect(() => {
    mgmtSpecClientRef.current?.disconnect();
    mgmtSpecClientRef.current = null;
    mgmtSpecFrameRef.current = null;
    mgmtSpecFrameAtRef.current = 0;
    mgmtInterpRef.current.reset();
    setVerifiedMgmtRoomCode('');
    mgmtLobbyRef.current = null;
    setMgmtLobby(null);
    if ((step !== 'duel1v1' && step !== 'screen') || !subscriptionRoomCode) {
      return;
    }
    const targetRoomCode = subscriptionRoomCode;
    if (step === 'duel1v1' && !duelArenaOpen) {
      return;
    }
    let cancelled = false;
    let retryTimer: number | null = null;
    let failoverTimer: number | null = null;
    let watchdogInterval: number | null = null;
    let mgmtConnected = false;
    let mountedAt = performance.now();
    failoverMgmtYieldedKeyRef.current = '';

    const stopFailoverHost = () => {
      if (failoverTimer !== null) {
        window.clearTimeout(failoverTimer);
        failoverTimer = null;
      }
      if (failoverAdvanceTimerRef.current !== null) {
        window.clearTimeout(failoverAdvanceTimerRef.current);
        failoverAdvanceTimerRef.current = null;
      }
      if (failoverHandoffTimerRef.current !== null) {
        window.clearTimeout(failoverHandoffTimerRef.current);
        failoverHandoffTimerRef.current = null;
      }
      if (failoverHostRef.current) {
        try {
          // ALWAYS silent: a Failover Host must NEVER send HOST_DISCONNECTED to kick phones when handing back to Management!
          failoverHostRef.current.destroy({ silent: true });
        } catch {
          // ignore
        }
        failoverHostRef.current = null;
      }
      failoverActiveRef.current = false;
      failoverDrivesRef.current = {};
      failoverReadySlotsRef.current = {};
      failoverPrePausePhaseRef.current = null;
      failoverSumoRef.current = null;
      failoverMetaRef.current = null;
      failoverHostStatusRef.current = null;
      failoverPreLobbyRef.current = null;
      setFailoverHandoffGrace(false);
      setFailoverHostStatus(null);
      setFailoverHosting(false);
    };

    const promoteToFailoverHost = () => {
      if (cancelled || failoverActiveRef.current || !managementRoomCode) return;
      const snap = mgmtSpecFrameRef.current;
      if (snap && snap.phase === 'GAME_OVER') return;

      const curState = latestTournamentStateRef.current;
      if (curState.tournamentStatus === 'FINISHED') return;
      const curMatch =
        curState.bracket.find(
          (bm) => curState.roomCodesByMatchId?.[bm.id] === managementRoomCode,
        ) ??
        curState.bracket.find(
          (bm) =>
            !bm.isBye &&
            bm.status !== 'FINISHED' &&
            ((portalClientIdRef.current &&
              (bm.homeClientId === portalClientIdRef.current ||
                bm.awayClientId === portalClientIdRef.current)) ||
              (activeTeamNameRef.current &&
                (bm.homeTeam.trim().toUpperCase() === activeTeamNameRef.current.trim().toUpperCase() ||
                  bm.awayTeam.trim().toUpperCase() === activeTeamNameRef.current.trim().toUpperCase()))),
        ) ??
        null;
      if (curMatch?.status === 'FINISHED') return;

      // Require either a live snapshot OR an active started/rejoined match
      if (!snap && !curMatch) return;

      // Stop spectating before claiming role=host on the exact same roomCode!
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (watchdogInterval !== null) {
        window.clearInterval(watchdogInterval);
        watchdogInterval = null;
      }
      mgmtSpecClientRef.current?.disconnect();
      mgmtSpecClientRef.current = null;
      failoverForceAutoRef.current = false;

      const resolvedMode: GameMode = snap?.mode ?? curMatch?.mode ?? selectedModeRef.current;
      const resolvedTarget: number | null =
        snap?.targetScore !== undefined
          ? snap.targetScore
          : curMatch?.targetScore !== undefined
            ? curMatch.targetScore
            : curState.targetScore ?? null;
      const snapHome = snap?.teamNames?.home;
      const snapAway = snap?.teamNames?.away;
      // Immediately clear mgmtHostOnline while promoting to Failover Live Host (re-verified via HTTP probe)
      mgmtHostOnlineRef.current = false;
      setMgmtHostOnline(false);
      void checkManagementHubHostOnline(tournamentId).then((online) => {
        if (cancelled || online === null) return;
        mgmtHostOnlineRef.current = online;
        setMgmtHostOnline(online);
      });

      const mySideForPromo: 'home' | 'away' | null =
        curMatch &&
        ((portalClientIdRef.current && curMatch.awayClientId === portalClientIdRef.current) ||
          (activeTeamNameRef.current &&
            curMatch.awayTeam.trim().toUpperCase() === activeTeamNameRef.current.trim().toUpperCase()))
          ? 'away'
          : curMatch
            ? 'home'
            : null;
      const promoHomeIsCpu = isAiOpponentName(curMatch?.homeTeam) || isAiOpponentName(snapHome);
      const promoAwayIsCpu = isAiOpponentName(curMatch?.awayTeam) || isAiOpponentName(snapAway);
      const promoVis = resolveFailoverTeamAndVisibility({
        bracketHome: curMatch?.homeTeam,
        bracketAway: curMatch?.awayTeam,
        prevHome: snapHome,
        prevAway: snapAway,
        activeTeamName: activeTeamNameRef.current,
        mySide: mySideForPromo,
        homeIsCpu: promoHomeIsCpu,
        awayIsCpu: promoAwayIsCpu,
        connectedSlots: hostStatusRef.current?.connectedSlots,
      });
      const teamNames = {
        home: promoVis.homeTeam,
        away: promoVis.awayTeam,
      };
      const homeReal = promoVis.homeReal;
      const awayReal = promoVis.awayReal;
      const homeIsCpu = isAiOpponentName(teamNames.home);
      const awayIsCpu = isAiOpponentName(teamNames.away);
      const homeCpuDiff: CpuDifficulty =
        curMatch?.homeCpuDifficulty ?? parseNamedCpuTeam(teamNames.home)?.difficulty ?? 'hard';
      const awayCpuDiff: CpuDifficulty =
        curMatch?.awayCpuDifficulty ?? parseNamedCpuTeam(teamNames.away)?.difficulty ?? 'hard';
      const matchLabel = curMatch?.label || 'Tournament Room';
      const waitingForOppNow = !homeReal || !awayReal;

      failoverTeamNamesRef.current = teamNames;
      failoverDrivesRef.current = {};
      failoverReadySlotsRef.current = {};
      failoverMetaRef.current = {
        matchId: curMatch?.id ?? prevMatchIdRef.current ?? '',
        matchLabel,
        mode: resolvedMode,
        targetScore: resolvedTarget,
        homeTeam: teamNames.home,
        awayTeam: teamNames.away,
        homeIsCpu,
        awayIsCpu,
        homeCpuDiff,
        awayCpuDiff,
        finishedHandled: false,
      };

      // Hydrate live MatchState (Soccer) OR SumoMatchState (Sumo) from last Management frame (or fresh start if rejoined offline / entering next match)
      let m = duelMatchRef.current;
      if (!snap || !m || m.mode !== resolvedMode) {
        m = createInitialMatchState(resolvedMode, DEFAULT_SPEED_LEVEL);
        duelMatchRef.current = m;
      }
      m.targetScore = resolvedTarget;

      const snapWasActiveMatch = Boolean(
        snap &&
          (snap.scoreHome > 0 ||
            snap.scoreAway > 0 ||
            curMatch?.status === 'LIVE' ||
            snap.phase === 'PAUSED'),
      );

      if (isSumoPortal) {
        const sm = createInitialSumoMatch({
          playMode: homeIsCpu || awayIsCpu ? '1vcpu' : '1v1-local',
          difficulty: awayIsCpu ? awayCpuDiff : homeCpuDiff,
          targetWins: resolvedTarget ?? 2,
        });
        sm.bots[0].name = teamNames.home;
        sm.bots[1].name = teamNames.away;
        sm.bots[0].isCpu = homeIsCpu;
        sm.bots[1].isCpu = awayIsCpu;
        sm.bots[0].hidden = !homeReal;
        sm.bots[1].hidden = !awayReal;
        if (snap && snapWasActiveMatch) {
          sm.scoreP1 = snap.scoreHome;
          sm.scoreP2 = snap.scoreAway;
          sm.roundTimeLeft = snap.matchTimeRemaining || sm.roundTimeLeft;
          sm.roundNumber = snap.sumoRoundNumber ?? 1;
          sm.countdownTimer = snap.countdownTimer ?? 0;
          sm.phase = snap.sumoPhase
            ? snap.sumoPhase
            : snap.phase === 'READY'
              ? 'READY'
              : snap.phase === 'COUNTDOWN'
                ? 'COUNTDOWN'
                : 'PLAYING';
          sm.p1Ready = Boolean(snap.sumoP1Ready ?? homeIsCpu);
          sm.p2Ready = Boolean(snap.sumoP2Ready ?? awayIsCpu);
          const sr1 = snap.robots.find((x) => x.slot === 'p1');
          const sr2 = snap.robots.find((x) => x.slot === 'p2');
          if (sr1) {
            sm.bots[0].x = sr1.x;
            sm.bots[0].z = sr1.z;
            sm.bots[0].yaw = sr1.heading;
            sm.bots[0].colorHex = sr1.color;
            sm.bots[0].name =
              sr1.playerName && !isPlaceholderTeamName(sr1.playerName)
                ? sr1.playerName
                : teamNames.home;
          }
          if (sr2) {
            sm.bots[1].x = sr2.x;
            sm.bots[1].z = sr2.z;
            sm.bots[1].yaw = sr2.heading;
            sm.bots[1].colorHex = sr2.color;
            sm.bots[1].name =
              sr2.playerName && !isPlaceholderTeamName(sr2.playerName)
                ? sr2.playerName
                : teamNames.away;
          }
        } else {
          resetSumoRound(sm, 'READY');
          sm.p1Ready = homeIsCpu;
          sm.p2Ready = awayIsCpu;
        }
        failoverSumoRef.current = sm;
        m.scoreHome = sm.scoreP1;
        m.scoreAway = sm.scoreP2;
        m.matchTimeRemaining = sm.roundTimeLeft;
        m.countdownTimer = sm.countdownTimer;
        m.phase =
          sm.phase === 'MATCH_OVER'
            ? 'GAME_OVER'
            : sm.phase === 'COUNTDOWN'
              ? 'COUNTDOWN'
              : sm.phase === 'READY' || sm.phase === 'POSITIONING'
                ? 'READY'
                : 'PLAYING';
        if (m.robots[0]) {
          m.robots[0].hidden = promoVis.isRobotHidden('p1', 'home');
          m.robots[0].playerName = sm.bots[0].name;
          m.robots[0].isReady = sm.p1Ready;
        }
        if (m.robots[1]) {
          m.robots[1].hidden = promoVis.isRobotHidden('p2', 'away');
          m.robots[1].playerName = sm.bots[1].name;
          m.robots[1].isReady = sm.p2Ready;
        }
        setLiveDuelHud({
          scoreHome: m.scoreHome,
          scoreAway: m.scoreAway,
          timeRemaining: Math.floor(m.matchTimeRemaining || 0),
          overtime: false,
          teamHome: teamNames.home,
          teamAway: teamNames.away,
          spectatorCount: snap?.spectatorCount ?? 0,
        });
      } else {
        failoverSumoRef.current = null;
        setCpuDifficulty(m, awayIsCpu ? awayCpuDiff : homeCpuDiff);
        if (snap) {
          mgmtInterpRef.current.applyToMatch(m, performance.now(), { hideMissingSlots: false });
          m.mode = snap.mode;
          m.phase =
            snap.phase === 'PLAYING' && !snapWasActiveMatch ? 'READY' : snap.phase;
          m.scoreHome = snap.scoreHome;
          m.scoreAway = snap.scoreAway;
          m.matchTimeRemaining = snap.matchTimeRemaining;
          m.overtime = Boolean(snap.overtime);
          m.countdownTimer = snap.countdownTimer ?? 0;
          m.ball.x = snap.ball.x;
          m.ball.z = snap.ball.z;
          m.ball.vx = snap.ball.vx;
          m.ball.vz = snap.ball.vz;
          for (const r of m.robots) {
            const sr = snap.robots.find((x) => x.slot === r.slot);
            if (sr) {
              r.x = sr.x;
              r.z = sr.z;
              r.heading = sr.heading;
              r.wheelAngleLeft = sr.wheelAngleLeft;
              r.wheelAngleRight = sr.wheelAngleRight;
              r.color = sr.color;
              r.armColor = sr.armColor;
              r.playerName = sr.playerName;
            }
            const isHomeBot = r.team === 'home';
            const sideReal = isHomeBot ? homeReal : awayReal;
            const sideCpu = isHomeBot ? homeIsCpu : awayIsCpu;
            const sideName = isHomeBot ? teamNames.home : teamNames.away;
            r.hidden = promoVis.isRobotHidden(r.slot, r.team);
            if (sideCpu) {
              r.playerName = sideName;
              r.isReady = true;
            } else if (sideReal && (!r.playerName || isPlaceholderTeamName(r.playerName))) {
              r.playerName = sideName;
            }
          }
          setLiveDuelHud({
            scoreHome: m.scoreHome,
            scoreAway: m.scoreAway,
            timeRemaining: Math.floor(m.matchTimeRemaining || 0),
            overtime: Boolean(m.overtime),
            teamHome: teamNames.home,
            teamAway: teamNames.away,
            spectatorCount: snap.spectatorCount ?? 0,
            matchTitle: snap.matchTitle,
            matchStakes: snap.matchStakes,
            matchTone: snap.matchTone,
          });
        } else {
          for (const r of m.robots) {
            const isHomeBot = r.team === 'home';
            const sideReal = isHomeBot ? homeReal : awayReal;
            const sideCpu = isHomeBot ? homeIsCpu : awayIsCpu;
            const sideName = isHomeBot ? teamNames.home : teamNames.away;
            r.hidden = promoVis.isRobotHidden(r.slot, r.team);
            r.isReady = sideCpu;
            if (sideReal && (sideCpu || !r.playerName || isPlaceholderTeamName(r.playerName))) {
              r.playerName = sideName;
            }
          }
          m.scoreHome = curMatch?.scoreHome ?? 0;
          m.scoreAway = curMatch?.scoreAway ?? 0;
          m.phase = 'READY';
          setLiveDuelCountdown(0);
          setLiveDuelHud({
            scoreHome: m.scoreHome,
            scoreAway: m.scoreAway,
            timeRemaining: Math.floor(m.matchTimeRemaining || 0),
            overtime: false,
            teamHome: teamNames.home,
            teamAway: teamNames.away,
            spectatorCount: 0,
          });
        }
      }

      const toggleFailoverPause = () => {
        const cur = duelMatchRef.current;
        if (!cur || cur.phase === 'GAME_OVER') return;
        if (cur.phase === 'PLAYING' || cur.phase === 'COUNTDOWN' || cur.phase === 'READY') {
          failoverPrePausePhaseRef.current = cur.phase;
          cur.phase = 'PAUSED';
          for (const r of cur.robots) {
            r.vx = 0;
            r.vz = 0;
            r.omega = 0;
            r.pwmLeft = 0;
            r.pwmRight = 0;
          }
          cur.ball.vx = 0;
          cur.ball.vz = 0;
        } else if (cur.phase === 'PAUSED') {
          if (failoverPrePausePhaseRef.current === 'READY') {
            cur.phase = 'READY';
          } else {
            resumeCountdownFromPause(cur);
          }
          failoverPrePausePhaseRef.current = null;
        }
        setLiveDuelPhase(cur.phase);
        const latestSt = latestTournamentStateRef.current;
        failoverHostRef.current?.updateLobbyMeta(cur.mode, failoverTeamNamesRef.current, cur.phase, {
          roomLabel: failoverMetaRef.current?.matchLabel || 'Tournament Room',
          allowPlayerPause: true,
          tournamentStarted:
            latestSt.tournamentStatus === 'STARTED' ||
            (latestSt.tournamentCountdown !== null && latestSt.tournamentCountdown !== undefined),
          tournamentCountdown: latestSt.tournamentCountdown ?? null,
        });
      };

      const isTournamentStartedNow =
        curState.tournamentStatus === 'STARTED' ||
        (curState.tournamentCountdown !== null && curState.tournamentCountdown !== undefined);

      // Snapshot pre-failover connected lobby briefly (up to 2.2s) so PC Screen NEVER flashes 0/1 Connected
      // during the <0.3s window while phones silently re-join the promoted Failover Host!
      failoverPreLobbyRef.current = mgmtLobbyRef.current;
      setFailoverHandoffGrace(true);
      if (failoverHandoffTimerRef.current !== null) {
        window.clearTimeout(failoverHandoffTimerRef.current);
      }
      failoverHandoffTimerRef.current = window.setTimeout(() => {
        failoverHandoffTimerRef.current = null;
        failoverPreLobbyRef.current = null;
        setFailoverHandoffGrace(false);
      }, 2200);

      let transferredLocalToFailover = false;
      const myTeamUpperForFailover = (activeTeamNameRef.current || '').trim().toUpperCase();
      const mySideForFailover: 'home' | 'away' =
        Boolean(myTeamUpperForFailover) &&
        teamNames.away.trim().toUpperCase() === myTeamUpperForFailover
          ? 'away'
          : 'home';

      let fHost: ArenaWirelessHost | null = null;
      fHost = createArenaWirelessHost({
        roomCode: managementRoomCode,
        initialMode: resolvedMode,
        initialTeamNames: teamNames,
        initialMatchPhase: m.phase,
        onStatus: (st) => {
          const hostSelf = fHost;
          // If this host was retired after a finished failover match, keep it strictly in handoff re-delivery mode
          // for 30s so any Phone reconnecting to the old room immediately receives the next room code & bracket!
          const retiringPayload = hostSelf
            ? retiringHostTransfersMapRef.current.get(hostSelf)
            : undefined;
          if (retiringPayload && hostSelf) {
            const slotsAll: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
            let reDelivered = false;
            for (const s of slotsAll) {
              if (!st.connectedSlots[s]) continue;
              const prof = st.profiles[s];
              const pTeamKey = prof?.teamName?.trim().toUpperCase() || '';
              const pPlayerKey = prof?.playerName?.trim().toUpperCase() || '';
              const champNotice = retiringPayload.championBySlot?.[s];
              if (champNotice) {
                hostSelf.notifyChampion(
                  s,
                  champNotice.championName,
                  champNotice.scoreHome,
                  champNotice.scoreAway,
                  champNotice.message,
                  champNotice.spectatorRoomCode,
                );
                reDelivered = true;
                continue;
              }
              const dir =
                retiringPayload.bySlot[s] ??
                (pTeamKey ? retiringPayload.byTeam[pTeamKey] : undefined) ??
                (pPlayerKey ? retiringPayload.byTeam[pPlayerKey] : undefined);
              if (dir) {
                hostSelf.transferSlot(
                  s,
                  dir.targetRoomCode,
                  dir.targetSlot,
                  dir.targetMode,
                  dir.bannerText,
                  dir.meta,
                );
                reDelivered = true;
              }
            }
            if (reDelivered) {
              hostSelf.broadcastTournamentMeta([], retiringPayload.bracketItems);
            }
            return;
          }

          failoverHostStatusRef.current = st;
          setFailoverHostStatus(st);
          failoverReadySlotsRef.current = { ...st.readySlots };

          // Ordered failover handoff: the millisecond this newly booted destination room host reaches
          // hostReady === true on Cloudflare Relay, dispatch transferSlot on the retiring Room 1 host!
          if (
            st.hostReady &&
            hostSelf &&
            pendingFailoverDestReadyRef.current &&
            pendingFailoverDestReadyRef.current.roomCode === hostSelf.roomCode
          ) {
            const pendingDispatch = pendingFailoverDestReadyRef.current;
            pendingFailoverDestReadyRef.current = null;
            window.clearTimeout(pendingDispatch.fallbackTimer);
            hostSelf.broadcastTournamentMeta([], pendingDispatch.bracketItems);
            pendingDispatch.dispatch();
          }

          // If any phone is still on this PC's old local warmup hostRef, immediately pull it onto the Failover Host roomCode!
          if (st.hostReady && !transferredLocalToFailover && hostRef.current && hostRef.current.roomCode !== managementRoomCode) {
            const localSt = hostStatusRef.current;
            if (localSt) {
              const allSlots: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
              const isAwayLocal = mySideForFailover === 'away';
              for (const s of allSlots) {
                if (!localSt.connectedSlots[s]) continue;
                let dstSlot: PlayerSlot = s;
                if (isAwayLocal) {
                  if (resolvedMode === '2p-1v1' && s === 'p1') dstSlot = 'p2';
                  else if (resolvedMode === '2v2-cpu' && s === 'p1') dstSlot = 'p3';
                  else if (resolvedMode === '2v2-cpu' && s === 'p2') dstSlot = 'p4';
                  else if (resolvedMode === '3v3-cpu' && s === 'p1') dstSlot = 'p4';
                  else if (resolvedMode === '3v3-cpu' && s === 'p2') dstSlot = 'p5';
                  else if (resolvedMode === '3v3-cpu' && s === 'p3') dstSlot = 'p6';
                }
                hostRef.current.transferSlot(s, managementRoomCode, dstSlot, resolvedMode, '', {
                  silentDirectSwitch: true,
                });
              }
            }
            transferredLocalToFailover = true;
          }
          // Once Failover Host sees any connected slot, end the pre-failover fallback grace immediately
          if (Object.values(st.connectedSlots).some(Boolean)) {
            if (failoverHandoffTimerRef.current !== null) {
              window.clearTimeout(failoverHandoffTimerRef.current);
              failoverHandoffTimerRef.current = null;
            }
            failoverPreLobbyRef.current = null;
            setFailoverHandoffGrace(false);
          }
          const cur = duelMatchRef.current;
          if (cur) {
            const slots: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
            for (const s of slots) {
              const prof = st.profiles[s];
              if (st.connectedSlots[s]) {
                const bot = cur.robots.find((r) => r.slot === s);
                if (bot) bot.hidden = false;
                if (prof) {
                  setRobotColors(
                    cur,
                    s,
                    prof.bodyColor as RobotColor,
                    prof.armColor as RobotColor,
                    prof.playerName || s.toUpperCase(),
                  );
                }
              }
            }
          }
          if (isSumoPortal && failoverSumoRef.current) {
            if (st.connectedSlots.p1) failoverSumoRef.current.bots[0].hidden = false;
            if (st.connectedSlots.p2) failoverSumoRef.current.bots[1].hidden = false;
          }
          checkFailoverReadyGateRef.current(st);
        },
        onDrive: (pkt) => {
          if (fHost && retiringHostTransfersMapRef.current.has(fHost)) return;
          failoverDrivesRef.current[pkt.slot] = {
            throttle: pkt.throttle,
            turn: pkt.turn,
            speedLevel: pkt.speedLevel,
            controlMode: pkt.controlMode === 'arcade' ? 'arcade' : 'car',
          };
        },
        onProfileChange: (prof) => {
          if (fHost && retiringHostTransfersMapRef.current.has(fHost)) return;
          const cur = duelMatchRef.current;
          if (cur) {
            const bot = cur.robots.find((r) => r.slot === prof.slot);
            if (bot) bot.hidden = false;
            setRobotColors(cur, prof.slot, prof.bodyColor, prof.armColor, prof.playerName);
          }
          const sm = failoverSumoRef.current;
          if (sm) {
            if (prof.slot === 'p1') {
              sm.bots[0].hidden = false;
              sm.bots[0].colorHex = prof.bodyColor;
              if (prof.playerName) sm.bots[0].name = prof.playerName;
            } else if (prof.slot === 'p2') {
              sm.bots[1].hidden = false;
              sm.bots[1].colorHex = prof.bodyColor;
              if (prof.playerName) sm.bots[1].name = prof.playerName;
            }
          }
          const nextGroup = prof.teamName?.trim().toUpperCase().slice(0, 14) || '';
          if (
            nextGroup &&
            !isPlaceholderTeamLabel(nextGroup) &&
            !/^PLAYER\s+\d+$/.test(nextGroup)
          ) {
            const fMode = failoverMetaRef.current?.mode ?? resolvedMode;
            const isHomeSlot =
              fMode === '5v5-cpu'
                ? ['p1', 'p2', 'p3', 'p4', 'p5'].includes(prof.slot)
                : fMode === '3v3-cpu'
                  ? ['p1', 'p2', 'p3'].includes(prof.slot)
                  : fMode === '2v2-cpu'
                    ? ['p1', 'p2'].includes(prof.slot)
                    : prof.slot === 'p1';
            const prevName = isHomeSlot
              ? failoverTeamNamesRef.current.home
              : failoverTeamNamesRef.current.away;
            if (nextGroup !== prevName.trim().toUpperCase()) {
              failoverTeamNamesRef.current = isHomeSlot
                ? { ...failoverTeamNamesRef.current, home: nextGroup }
                : { ...failoverTeamNamesRef.current, away: nextGroup };
              if (failoverMetaRef.current) {
                if (isHomeSlot) failoverMetaRef.current.homeTeam = nextGroup;
                else failoverMetaRef.current.awayTeam = nextGroup;
              }
              if (
                activeTeamNameRef.current.trim().toUpperCase() === prevName.trim().toUpperCase() ||
                !activeTeamNameRef.current
              ) {
                activeTeamNameRef.current = nextGroup;
                setActiveTeamName(nextGroup);
                setDuelP1Team(nextGroup);
              }
              setLiveDuelHud((prev) =>
                prev
                  ? {
                      ...prev,
                      teamHome: failoverTeamNamesRef.current.home,
                      teamAway: failoverTeamNamesRef.current.away,
                    }
                  : prev,
              );
              const fMatchId = failoverMetaRef.current?.matchId;
              if (fMatchId) {
                const curSt = latestTournamentStateRef.current;
                const updatedSt: SavedTournamentState = {
                  ...curSt,
                  bracket: curSt.bracket.map((bm) =>
                    bm.id === fMatchId
                      ? isHomeSlot
                        ? { ...bm, homeTeam: nextGroup }
                        : { ...bm, awayTeam: nextGroup }
                      : bm,
                  ),
                  updatedAt: Date.now(),
                };
                setTournamentState(updatedSt);
                saveAndBroadcastTournamentState(updatedSt, tournamentId);
              }
            }
          }
        },
        onAction: (pkt) => {
          if (fHost && retiringHostTransfersMapRef.current.has(fHost)) return;
          if (pkt.action === 'pause') {
            toggleFailoverPause();
          }
        },
        onHostReplaced: () => {
          // Management reopened on the exact same roomCode! Never tear down a newer active failover host
          // if this callback came from a retired previous-round host!
          if (fHost && retiringHostTransfersMapRef.current.has(fHost)) {
            retiringHostTransfersMapRef.current.delete(fHost);
            return;
          }
          if (cancelled || !fHost || failoverHostRef.current !== fHost) return;
          mgmtHostOnlineRef.current = true;
          setMgmtHostOnline(true);
          stopFailoverHost();
          mgmtSpecFrameRef.current = null;
          mgmtSpecFrameAtRef.current = 0;
          mgmtInterpRef.current.reset();
          mountedAt = performance.now();
          startWatchdog();
          connectStream();
        },
      });
      fHost.updateLobbyMeta(resolvedMode, teamNames, m.phase, {
        waitingForOpponent: waitingForOppNow,
        roomLabel: matchLabel,
        allowPlayerPause: true,
        tournamentStarted: isTournamentStartedNow,
        tournamentCountdown: curState.tournamentCountdown ?? null,
      });
      failoverHostRef.current = fHost;
      failoverActiveRef.current = true;
      setLiveDuelPhase(m.phase);
      setFailoverHosting(true);
      setVerifiedMgmtRoomCode(managementRoomCode);
    };

    promoteFailoverNowRef.current = () => {
      if (cancelled) return;
      if (failoverTimer !== null) {
        window.clearTimeout(failoverTimer);
        failoverTimer = null;
      }
      promoteToFailoverHost();
    };

    yieldFailoverToMgmtRef.current = () => {
      if (cancelled || !failoverActiveRef.current) return;
      stopFailoverHost();
      mgmtSpecFrameRef.current = null;
      mgmtSpecFrameAtRef.current = 0;
      mgmtInterpRef.current.reset();
      mountedAt = performance.now();
      startWatchdog();
      connectStream();
    };

    const scheduleFailoverPromotion = () => {
      if (cancelled || failoverActiveRef.current || failoverTimer !== null) return;
      const lastSnap = mgmtSpecFrameRef.current;
      if (lastSnap && lastSnap.phase === 'GAME_OVER') return;
      const curState = latestTournamentStateRef.current;
      if (curState.tournamentStatus === 'FINISHED') return;
      const curMatch = curState.bracket.find(
        (bm) => curState.roomCodesByMatchId?.[bm.id] === managementRoomCode,
      );
      if (curMatch?.status === 'FINISHED') return;
      const homeTeamName = lastSnap?.teamNames?.home || curMatch?.homeTeam || '';
      const awayTeamName = lastSnap?.teamNames?.away || curMatch?.awayTeam || '';
      const myTeamUpper = (activeTeamNameRef.current || '').trim().toUpperCase();
      const isAwaySide =
        Boolean(myTeamUpper) && awayTeamName.trim().toUpperCase() === myTeamUpper;
      const oppIsHuman = isAwaySide
        ? Boolean(homeTeamName && !isPlaceholderTeamName(homeTeamName) && !isAiOpponentName(homeTeamName))
        : Boolean(awayTeamName && !isPlaceholderTeamName(awayTeamName) && !isAiOpponentName(awayTeamName));
      // When already promoting from failover/offline rejoin, boot in 50ms (unless AWAY vs live Human -> 600ms)
      // so the next room's Failover Host is online BEFORE transferred Phone Controllers connect at 220ms!
      const delayMs = failoverForceAutoRef.current
        ? isAwaySide && oppIsHuman
          ? 600
          : 50
        : isAwaySide && oppIsHuman
          ? 1200
          : 150;
      failoverTimer = window.setTimeout(() => {
        failoverTimer = null;
        promoteToFailoverHost();
      }, delayMs);
    };

    // 500ms watchdog: if Management stops sending frames for > 1.8s (or never answers after 3.8s when Management
    // Hub is ONLINE / 1.8s when offline), automatically promote to Failover Host so players are NEVER stranded!
    const startWatchdog = () => {
      if (watchdogInterval !== null) {
        window.clearInterval(watchdogInterval);
        watchdogInterval = null;
      }
      watchdogInterval = window.setInterval(() => {
        if (cancelled || failoverActiveRef.current) return;
        const now = performance.now();
        const lastAt = mgmtSpecFrameAtRef.current;
        const lastSnap = mgmtSpecFrameRef.current;
        if (lastAt > 0 && lastSnap && lastSnap.phase !== 'GAME_OVER' && now - lastAt > 1800) {
          scheduleFailoverPromotion();
          return;
        }
        const isInActiveRoom =
          (step === 'duel1v1' && duelArenaOpenRef.current) ||
          (step === 'screen' && (teamArenaOpenRef.current || Boolean(managementRoomCode)));
        const curState = latestTournamentStateRef.current;
        const matchIsStarted =
          failoverForceAutoRef.current ||
          curState.tournamentStatus === 'STARTED' ||
          (curState.tournamentCountdown !== null && curState.tournamentCountdown !== undefined) ||
          curState.bracket.some(
            (bm) =>
              curState.roomCodesByMatchId?.[bm.id] === managementRoomCode &&
              bm.status === 'LIVE',
          );
        const firstFrameGraceMs =
          mgmtLinkedRef.current && mgmtHostOnlineRef.current ? 3800 : 1200;
        if (
          lastAt === 0 &&
          (matchIsStarted || (!mgmtConnected && isInActiveRoom)) &&
          now - mountedAt > firstFrameGraceMs
        ) {
          scheduleFailoverPromotion();
        }
      }, 500);
    };
    startWatchdog();

    const connectStream = () => {
      if (cancelled || failoverActiveRef.current) return;
      mgmtSpecClientRef.current?.disconnect();
      const client = connectSpectatorClient({
        roomCode: targetRoomCode,
        onLobbyUpdate: (snap) => {
          if (cancelled) return;
          mgmtConnected = true;
          mgmtLobbyRef.current = snap;
          setMgmtLobby(snap);
          if (snap.matchPhase) {
            setLiveDuelPhase((prev) => (prev === snap.matchPhase ? prev : snap.matchPhase));
          }
          if (snap.tournamentStarted === true) {
            setTournamentState((prev) =>
              prev.tournamentStatus === 'STANDBY'
                ? { ...prev, tournamentStatus: 'STARTED', tournamentCountdown: null }
                : prev,
            );
          }
        },
        onTournamentMeta: (meta) => {
          if (cancelled) return;
          mgmtConnected = true;
          reconcileTournamentBracketFromSpectator(meta.bracket);
        },
        onFrame: (frame) => {
          if (cancelled) return;
          mgmtConnected = true;
          const recvAt = performance.now();
          mgmtInterpRef.current.push(frame, recvAt);
          mgmtSpecFrameRef.current = frame;
          mgmtSpecFrameAtRef.current = recvAt;
          if (
            (frame.bracket && frame.bracket.length > 0) ||
            (frame.phase === 'GAME_OVER' && (frame.isGrandFinal || Boolean(frame.championName)))
          ) {
            reconcileTournamentBracketFromSpectator(frame.bracket, frame);
          }
          if (frame.roomCode === targetRoomCode) {
            setVerifiedMgmtRoomCode((prev) =>
              prev === targetRoomCode ? prev : targetRoomCode,
            );
          }
          setLiveDuelPhase((prev) => (prev === frame.phase ? prev : frame.phase));
          setLiveDuelCountdown(Math.ceil(frame.countdownTimer || 0));
          if (frame.sumoPhase) {
            const nextSumo = {
              phase: frame.sumoPhase,
              p1Ready: Boolean(frame.sumoP1Ready),
              p2Ready: Boolean(frame.sumoP2Ready),
              roundNumber: frame.sumoRoundNumber ?? 1,
            };
            setLiveSumoState((prev) =>
              prev &&
              prev.phase === nextSumo.phase &&
              prev.p1Ready === nextSumo.p1Ready &&
              prev.p2Ready === nextSumo.p2Ready &&
              prev.roundNumber === nextSumo.roundNumber
                ? prev
                : nextSumo,
            );
          }
          const sec = Math.floor(frame.matchTimeRemaining || 0);
          const fHome = frame.teamNames?.home || 'HOME';
          const fAway = frame.teamNames?.away || 'AWAY';
          const specCount = frame.spectatorCount ?? 0;
          // Ally-Only Repair PiP Camera: filter strictly to teammates on THIS laptop's own team side!
          const myTeamUpper = (activeTeamNameRef.current || '').trim().toUpperCase();
          const myTeamSideNow: 'home' | 'away' =
            myTeamUpper && fAway.trim().toUpperCase() === myTeamUpper ? 'away' : 'home';
          const nextBrokenAllies =
            frame.phase === 'GAME_OVER' || frame.phase === 'READY'
              ? []
              : frame.robots
                  .filter((r) => r.broken && r.team === myTeamSideNow)
                  .map((r) => ({
                    id: r.id,
                    label: r.playerName || r.slot.toUpperCase(),
                    bodyColor: r.color,
                    armColor: r.armColor,
                    progress: r.repairProgress,
                  }));
          const bSig = JSON.stringify(nextBrokenAllies);
          if (bSig !== brokenAlliesSigRef.current) {
            brokenAlliesSigRef.current = bSig;
            setLiveBrokenAllies(nextBrokenAllies);
          }
          setLiveDuelHud((prev) =>
            prev &&
            prev.scoreHome === frame.scoreHome &&
            prev.scoreAway === frame.scoreAway &&
            prev.timeRemaining === sec &&
            prev.overtime === Boolean(frame.overtime) &&
            prev.teamHome === fHome &&
            prev.teamAway === fAway &&
            prev.spectatorCount === specCount &&
            prev.matchTitle === frame.matchTitle &&
            prev.matchStakes === frame.matchStakes &&
            prev.matchTone === frame.matchTone
              ? prev
              : {
                  scoreHome: frame.scoreHome,
                  scoreAway: frame.scoreAway,
                  timeRemaining: sec,
                  overtime: Boolean(frame.overtime),
                  teamHome: fHome,
                  teamAway: fAway,
                  spectatorCount: specCount,
                  matchTitle: frame.matchTitle,
                  matchStakes: frame.matchStakes,
                  matchTone: frame.matchTone,
                },
          );
        },
        onTransfer: (pkt) => {
          if (cancelled || !pkt.targetRoomCode) return;
          // Follow Management's immediate room transfer so this PC never stays stuck on a finished arena!
          mgmtSpecFrameRef.current = null;
          mgmtInterpRef.current.reset();
          setLiveDuelPhase('READY');
          setLiveDuelCountdown(0);
          setTransferBanner(`Advancing to ${pkt.roomLabel}…`);
        },
        onRoomDeleted: (reason) => {
          if (cancelled || failoverActiveRef.current) return;
          clearPortalTeamSession();
          clearPortalRejoinBackup();
          clearPortalNav();
          destroyHost();
          mgmtSpecClientRef.current = null;
          mgmtSpecFrameRef.current = null;
          mgmtInterpRef.current.reset();
          activeTeamNameRef.current = '';
          setActiveTeamName('');
          setDuelP1Team('');
          setDuelArenaOpen(false);
          setTeamArenaOpen(false);
          setLeaveConfirmOpen(false);
          setRoomDeletedNotice(reason || 'This room has been deleted by Management.');
        },
        onStateChange: (st, msg) => {
          if (cancelled || failoverActiveRef.current) return;
          if (st === 'connected') {
            mgmtConnected = true;
            if (failoverTimer !== null) {
              window.clearTimeout(failoverTimer);
              failoverTimer = null;
            }
            setVerifiedMgmtRoomCode((prev) =>
              prev === targetRoomCode ? prev : targetRoomCode,
            );
          } else if (st === 'disconnected') {
            mgmtConnected = false;
            setVerifiedMgmtRoomCode('');
            void checkManagementHubHostOnline(tournamentId).then((online) => {
              if (cancelled || online === null) return;
              mgmtHostOnlineRef.current = online;
              setMgmtHostOnline(online);
            });
            // Promote to Failover Host whenever the player is inside an active room (1v1 OR 2v2/3v3)
            // EVEN IF tournamentStatus === 'STANDBY' (warming up before Start Tournament!) OR 'STARTED'!
            // Never leave the player stranded on a dead Management socket!
            const lastSnap = mgmtSpecFrameRef.current;
            const curState = latestTournamentStateRef.current;
            const currentRoomFinished =
              curState.tournamentStatus === 'FINISHED' ||
              curState.bracket.some(
                (bm) =>
                  curState.roomCodesByMatchId?.[bm.id] === managementRoomCode &&
                  bm.status === 'FINISHED',
              );
            const isInActiveRoom =
              (step === 'duel1v1' && duelArenaOpenRef.current) ||
              (step === 'screen' && (teamArenaOpenRef.current || Boolean(managementRoomCode)));
            const matchNotFinished =
              !currentRoomFinished && !(lastSnap && lastSnap.phase === 'GAME_OVER');
            const shouldPromote =
              matchNotFinished &&
              (isInActiveRoom ||
                Boolean(lastSnap) ||
                failoverForceAutoRef.current ||
                curState.tournamentStatus === 'STARTED' ||
                (curState.tournamentCountdown !== null && curState.tournamentCountdown !== undefined));
            const waitingForMgmtFirstFrame =
              msg !== 'host_offline' &&
              mgmtLinkedRef.current &&
              mgmtHostOnlineRef.current &&
              mgmtSpecFrameAtRef.current === 0 &&
              !failoverForceAutoRef.current &&
              performance.now() - mountedAt < 3800;
            if (shouldPromote && !waitingForMgmtFirstFrame && !cancelled) {
              scheduleFailoverPromotion();
            } else if (!waitingForMgmtFirstFrame) {
              mgmtLobbyRef.current = null;
              setMgmtLobby(null);
            }
            if (retryTimer === null && !cancelled && !failoverActiveRef.current) {
              retryTimer = window.setTimeout(
                () => {
                  retryTimer = null;
                  if (cancelled || failoverActiveRef.current) return;
                  connectStream();
                },
                waitingForMgmtFirstFrame ? 750 : 1400,
              );
            }
          }
        },
      });
      mgmtSpecClientRef.current = client;
    };

    if (failoverForceAutoRef.current) {
      scheduleFailoverPromotion();
    } else {
      connectStream();
    }

    return () => {
      cancelled = true;
      promoteFailoverNowRef.current = null;
      yieldFailoverToMgmtRef.current = null;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (watchdogInterval !== null) window.clearInterval(watchdogInterval);
      stopFailoverHost();
      mgmtSpecClientRef.current?.disconnect();
      mgmtSpecClientRef.current = null;
      mgmtSpecFrameRef.current = null;
      mgmtSpecFrameAtRef.current = 0;
      mgmtInterpRef.current.reset();
      setVerifiedMgmtRoomCode('');
      mgmtLobbyRef.current = null;
      setMgmtLobby(null);
    };
  }, [
    step,
    duelArenaOpen,
    subscriptionRoomCode,
    managementRoomCode,
    isSumoPortal,
    reconcileTournamentBracketFromSpectator,
  ]);

  // Background-safe 60Hz Failover Physics Loop:
  // Runs on a lightweight Blob Web Worker interval (falling back to setInterval(16)) whenever failoverHosting is active,
  // so live matches continue smoothly even when the browser tab is in the background while rAF only renders the 3D scene.
  // During 'READY', 'PAUSED', or while tournamentCountdown !== null, NEVER runs CPU AI or advances match clock!
  useEffect(() => {
    if (!failoverHosting) return;

    let lastStepAt = performance.now();
    let lastPhoneFrameAt = 0;

    const runFailoverStep = () => {
      if (!failoverActiveRef.current || !failoverHostRef.current) return;
      const m = duelMatchRef.current;
      if (!m) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastStepAt) / 1000));
      lastStepAt = now;

      const fDrives = failoverDrivesRef.current;
      const fMeta = failoverMetaRef.current;
      const curCd = latestTournamentStateRef.current.tournamentCountdown;
      const countdownActive =
        (curCd !== null && curCd !== undefined) || introHoldControlsRef.current;
      const neutralDrive: DriveInput = {
        throttle: 0,
        turn: 0,
        speedLevel: DEFAULT_SPEED_LEVEL,
        controlMode: 'car',
      };

      if (isSumoPortal && failoverSumoRef.current) {
        const sm = failoverSumoRef.current;
        const p1IsCpu = Boolean(fMeta?.homeIsCpu);
        const p2IsCpu = Boolean(fMeta?.awayIsCpu);
        if (
          !countdownActive &&
          m.phase === 'READY' &&
          sm.phase === 'READY' &&
          latestTournamentStateRef.current.tournamentStatus === 'STANDBY'
        ) {
          // Allow safe warm-up driving inside the Dohyo during STANDBY failover before Management starts the tournament!
          stepMatchPhysics(
            m,
            fDrives.p1 ?? neutralDrive,
            fDrives.p2 ?? null,
            dt,
            fDrives,
            {
              allowUnconnectedCpuFallback: false,
              manualCpuOnly: true,
              flippedOverheadSlots: duelFlippedOverheadRef.current
                ? { p1: true, p2: true, p3: true, p4: true, p5: true, p6: true }
                : {},
            },
          );
          const maxWarmupR = 1.24;
          for (let bi = 0; bi < 2; bi++) {
            const r = m.robots[bi];
            if (!r) continue;
            const dist = Math.hypot(r.x, r.z);
            if (dist > maxWarmupR && dist > 1e-4) {
              const s = maxWarmupR / dist;
              r.x *= s;
              r.z *= s;
              r.vx *= 0.2;
              r.vz *= 0.2;
            }
            sm.bots[bi].x = r.x;
            sm.bots[bi].z = r.z;
            sm.bots[bi].yaw = r.heading;
          }
        } else if (
          !countdownActive &&
          m.phase !== 'PAUSED' &&
          m.phase !== 'GAME_OVER' &&
          m.phase !== 'READY' &&
          sm.phase !== 'READY'
        ) {
          const nowSec = now / 1000;
          if (sm.phase === 'POSITIONING') {
            if (p1IsCpu) sm.p1Ready = true;
            else if (failoverReadySlotsRef.current.p1) sm.p1Ready = true;
            if (p2IsCpu) sm.p2Ready = true;
            else if (failoverReadySlotsRef.current.p2) sm.p2Ready = true;
          }
          const p1Dr = fDrives.p1 ?? neutralDrive;
          const p2Dr = fDrives.p2 ?? neutralDrive;
          const p1In: SumoInput = p1IsCpu
            ? computeSumoCpuInput(sm.bots[0], sm.bots[1], fMeta?.homeCpuDiff ?? 'hard', nowSec)
            : {
                throttle: p1Dr.throttle,
                steer: -p1Dr.turn,
                boost: p1Dr.speedLevel >= 10,
                speedLevel: 9,
                controlMode: p1Dr.controlMode === 'car' ? 'car' : 'arcade',
              };
          const p2In: SumoInput = p2IsCpu
            ? computeSumoCpuInput(sm.bots[1], sm.bots[0], fMeta?.awayCpuDiff ?? 'hard', nowSec)
            : {
                throttle: p2Dr.throttle,
                steer: -p2Dr.turn,
                boost: p2Dr.speedLevel >= 10,
                speedLevel: 9,
                controlMode: p2Dr.controlMode === 'car' ? 'car' : 'arcade',
              };
          const prevSumoPhase = sm.phase;
          stepSumoPhysics(sm, p1In, p2In, dt, nowSec);
          if (prevSumoPhase === 'ROUND_OVER' && sm.phase === 'POSITIONING') {
            sm.p1Ready = p1IsCpu;
            sm.p2Ready = p2IsCpu;
            failoverReadySlotsRef.current = {};
            failoverHostRef.current.resetReadyStates();
          }
          m.scoreHome = sm.scoreP1;
          m.scoreAway = sm.scoreP2;
          m.matchTimeRemaining = sm.roundTimeLeft;
          m.countdownTimer = sm.phase === 'REVEAL' ? sm.revealTimer : sm.countdownTimer;
          m.phase =
            sm.phase === 'MATCH_OVER'
              ? 'GAME_OVER'
              : sm.phase === 'COUNTDOWN' || sm.phase === 'REVEAL'
                ? 'COUNTDOWN'
                : 'PLAYING';
          if (m.robots[0]) {
            m.robots[0].x = sm.bots[0].x;
            m.robots[0].z = sm.bots[0].z;
            m.robots[0].heading = sm.bots[0].yaw;
            m.robots[0].vx = sm.bots[0].vx;
            m.robots[0].vz = sm.bots[0].vz;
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
            m.robots[1].isReady = sm.p2Ready;
            m.robots[1].wheelAngleLeft = sm.bots[1].wheelDist * 8;
            m.robots[1].wheelAngleRight = sm.bots[1].wheelDist * 8;
          }
        }
        const sumoExt = m as MatchState & {
          sumoPhase?: SpectatorStateSnapshot['sumoPhase'];
          hideOpponentSide?: 'left' | 'right' | null;
          sumoP1Ready?: boolean;
          sumoP2Ready?: boolean;
          sumoRoundNumber?: number;
        };
        const myTeamUpperNow = (activeTeamNameRef.current || '').trim().toUpperCase();
        const isAwayNow =
          Boolean(myTeamUpperNow) &&
          (failoverTeamNamesRef.current.away || '').trim().toUpperCase() === myTeamUpperNow;
        sumoExt.sumoPhase = sm.phase;
        sumoExt.sumoP1Ready = sm.p1Ready;
        sumoExt.sumoP2Ready = sm.p2Ready;
        sumoExt.sumoRoundNumber = sm.roundNumber;
        sumoExt.hideOpponentSide =
          sm.phase === 'POSITIONING' ? (isAwayNow ? 'left' : 'right') : null;
        setLiveSumoState((prev) =>
          prev &&
          prev.phase === sm.phase &&
          prev.p1Ready === sm.p1Ready &&
          prev.p2Ready === sm.p2Ready &&
          prev.roundNumber === sm.roundNumber
            ? prev
            : {
                phase: sm.phase,
                p1Ready: sm.p1Ready,
                p2Ready: sm.p2Ready,
                roundNumber: sm.roundNumber,
              },
        );
      } else if (
        !countdownActive &&
        (m.phase === 'READY' || m.phase === 'PLAYING' || m.phase === 'COUNTDOWN')
      ) {
        const cpuControlledSlots: Partial<Record<PlayerSlot, boolean>> = {};
        if (m.phase === 'PLAYING') {
          if (fMeta?.homeIsCpu) {
            for (const r of m.robots) {
              if (r.team === 'home') cpuControlledSlots[r.slot] = true;
            }
          }
          if (fMeta?.awayIsCpu) {
            for (const r of m.robots) {
              if (r.team === 'away') cpuControlledSlots[r.slot] = true;
            }
          }
        }
        stepMatchPhysics(
          m,
          fDrives.p1 ?? neutralDrive,
          fDrives.p2 ?? null,
          dt,
          fDrives,
          {
            allowUnconnectedCpuFallback: false,
            manualCpuOnly: true,
            cpuControlledSlots,
            cpuDifficultyBySide: {
              home: fMeta?.homeCpuDiff ?? 'hard',
              away: fMeta?.awayCpuDiff ?? 'hard',
            },
            flippedOverheadSlots: duelFlippedOverheadRef.current
              ? { p1: true, p2: true, p3: true, p4: true, p5: true, p6: true }
              : {},
          },
        );
      }

      const fPhase = m.phase;
      const fCd = Math.ceil(m.countdownTimer || 0);
      const fSec = Math.floor(m.matchTimeRemaining || 0);
      setLiveDuelPhase((prev) => (prev === fPhase ? prev : fPhase));
      setLiveDuelCountdown((prev) => (prev === fCd ? prev : fCd));
      setLiveDuelHud((prev) =>
        prev &&
        prev.scoreHome === m.scoreHome &&
        prev.scoreAway === m.scoreAway &&
        prev.timeRemaining === fSec &&
        prev.overtime === Boolean(m.overtime) &&
        prev.teamHome === failoverTeamNamesRef.current.home &&
        prev.teamAway === failoverTeamNamesRef.current.away
          ? prev
          : {
              scoreHome: m.scoreHome,
              scoreAway: m.scoreAway,
              timeRemaining: fSec,
              overtime: Boolean(m.overtime),
              teamHome: failoverTeamNamesRef.current.home,
              teamAway: failoverTeamNamesRef.current.away,
              spectatorCount: prev?.spectatorCount ?? 0,
              matchTitle: prev?.matchTitle,
              matchStakes: prev?.matchStakes,
              matchTone: prev?.matchTone,
            },
      );

      const smForSnap = isSumoPortal ? failoverSumoRef.current : null;
      if (now - lastPhoneFrameAt >= 33 || fPhase === 'GAME_OVER') {
        lastPhoneFrameAt = now;
        const snap: SpectatorStateSnapshot = {
          roomCode: failoverHostRef.current.roomCode,
          gameType: isSumoPortal ? 'sumo' : 'soccer',
          mode: m.mode,
          phase: m.phase,
          scoreHome: m.scoreHome,
          scoreAway: m.scoreAway,
          matchTimeRemaining: m.matchTimeRemaining,
          overtime: Boolean(m.overtime),
          targetScore: m.targetScore,
          arenaBackdrop: m.arenaBackdrop ?? pickArenaBackdropFromSeed(failoverHostRef.current.roomCode),
          lastScorer: m.lastScorer,
          goalBannerTimer: m.goalBannerTimer,
          countdownTimer: m.countdownTimer,
          startFlashTimer: m.startFlashTimer,
          deadlockCount: m.deadlockCount,
          idleCountdown: m.idleCountdown,
          teamNames: failoverTeamNamesRef.current,
          ...(smForSnap
            ? {
                sumoPhase: smForSnap.phase,
                sumoP1Ready: smForSnap.p1Ready,
                sumoP2Ready: smForSnap.p2Ready,
                sumoRoundNumber: smForSnap.roundNumber,
              }
            : {}),
          ball: { x: m.ball.x, z: m.ball.z, vx: m.ball.vx, vz: m.ball.vz, radius: m.ball.radius },
          robots: m.robots
            .filter((r) => !r.hidden)
            .map((r) => ({
              id: r.id,
              slot: r.slot,
              team: r.team,
              x: r.x,
              z: r.z,
              heading: r.heading,
              wheelAngleLeft: r.wheelAngleLeft,
              wheelAngleRight: r.wheelAngleRight,
              color: r.color,
              armColor: r.armColor,
              playerName: r.playerName,
              broken: r.broken,
              repairProgress: r.repairProgress,
            })),
        };
        failoverHostRef.current.broadcastSpectatorFrame(snap);
      }

      // Full Bracket Progression to Finals & Placement Matches when autonomous Failover Match hits GAME_OVER!
      if (fPhase === 'GAME_OVER' && fMeta && !fMeta.finishedHandled) {
        fMeta.finishedHandled = true;
        const activeFHost = failoverHostRef.current;
        activeFHost.updateLobbyMeta(m.mode, failoverTeamNamesRef.current, 'GAME_OVER', {
          roomLabel: fMeta.matchLabel || 'Tournament Room',
          allowPlayerPause: true,
          tournamentStarted: true,
          tournamentCountdown: null,
        });
        const curState = latestTournamentStateRef.current;
        const res = applyMatchResultToBracket(
          curState,
          fMeta.matchId,
          m.scoreHome,
          m.scoreAway,
        );
        if (res.changed) {
          // While Management is closed, also auto-resolve any ready AI-vs-AI sibling rooms so SF/Finals never stall at TBD!
          let finalState = res.nextState;
          for (let pass = 0; pass < 4; pass++) {
            const aiMatch = finalState.bracket.find(
              (bm) =>
                !bm.isBye &&
                bm.status !== 'FINISHED' &&
                bm.homeTeam !== 'TBD' &&
                bm.awayTeam !== 'TBD' &&
                isAiOpponentName(bm.homeTeam) &&
                isAiOpponentName(bm.awayTeam),
            );
            if (!aiMatch) break;
            const winTarget = aiMatch.targetScore ?? finalState.targetScore ?? 7;
            const homeWins = Math.random() >= 0.5;
            const loserPts = Math.floor(Math.random() * Math.max(1, winTarget));
            const aiRes = applyMatchResultToBracket(
              finalState,
              aiMatch.id,
              homeWins ? winTarget : loserPts,
              homeWins ? loserPts : winTarget,
              homeWins ? 'home' : 'away',
            );
            if (!aiRes.changed) break;
            finalState = aiRes.nextState;
          }

          const seedKey = finalState.activeSlotId || finalState.tournamentId || 'EIRA';
          const updatedRoomCodes: Record<string, string> = {
            ...(finalState.roomCodesByMatchId ?? {}),
          };
          const finishedNode = finalState.bracket.find((bm) => bm.id === fMeta.matchId);
          const winnerSide: 'home' | 'away' =
            finishedNode?.winner ?? (m.scoreHome >= m.scoreAway ? 'home' : 'away');
          const winnerName = winnerSide === 'home' ? fMeta.homeTeam : fMeta.awayTeam;
          const loserName = winnerSide === 'home' ? fMeta.awayTeam : fMeta.homeTeam;

          const sideSlotsForMode = (mode: GameMode, side: 'home' | 'away'): PlayerSlot[] => {
            if (mode === '3v3-cpu') return side === 'home' ? ['p1', 'p2', 'p3'] : ['p4', 'p5', 'p6'];
            if (mode === '2v2-cpu') return side === 'home' ? ['p1', 'p2'] : ['p3', 'p4'];
            if (mode === '2p-1v1') return side === 'home' ? ['p1'] : ['p2'];
            return ['p1'];
          };

          const myNextProgress = resolveTeamBracketProgress(
            finalState.bracket,
            activeTeamNameRef.current,
            portalClientIdRef.current,
          );
          const myNextMatch = myNextProgress.currentMatch;
          const myHasNextMatch = Boolean(
            myNextMatch &&
              myNextMatch.id !== fMeta.matchId &&
              myNextMatch.status !== 'FINISHED' &&
              !myNextProgress.isChampion &&
              !myNextProgress.isEliminated,
          );

          // Step (a): Deterministically assign & write roomCodesByMatchId for EVERY advancing human side (Win -> SF/GF AND Loss -> Placement like 5TH SF 1 / 3RD PLACE MATCH) BEFORE saving/broadcasting!
          const sides: Array<'home' | 'away'> = ['home', 'away'];
          const sidePlans: Array<{
            side: 'home' | 'away';
            srcSlots: PlayerSlot[];
            progress: ReturnType<typeof resolveTeamBracketProgress>;
            nextRoomCode?: string;
          }> = [];

          for (const side of sides) {
            const isCpuSide = side === 'home' ? fMeta.homeIsCpu : fMeta.awayIsCpu;
            if (isCpuSide) continue;
            const sideTeam = side === 'home' ? fMeta.homeTeam : fMeta.awayTeam;
            const sideCid =
              side === 'home' ? finishedNode?.homeClientId : finishedNode?.awayClientId;
            const sideProgress = resolveTeamBracketProgress(
              finalState.bracket,
              sideTeam,
              sideCid,
            );
            const sideNext = sideProgress.currentMatch;
            let sideNextRoomCode: string | undefined;
            if (
              sideNext &&
              sideNext.id !== fMeta.matchId &&
              sideNext.status !== 'FINISHED' &&
              !sideProgress.isChampion &&
              !sideProgress.isEliminated
            ) {
              sideNextRoomCode =
                updatedRoomCodes[sideNext.id] || deriveFailoverRoomCode(sideNext.id, seedKey);
              updatedRoomCodes[sideNext.id] = sideNextRoomCode;
            }
            sidePlans.push({
              side,
              srcSlots: sideSlotsForMode(fMeta.mode, side),
              progress: sideProgress,
              nextRoomCode: sideNextRoomCode,
            });
          }

          if (myHasNextMatch && myNextMatch && !updatedRoomCodes[myNextMatch.id]) {
            updatedRoomCodes[myNextMatch.id] = deriveFailoverRoomCode(myNextMatch.id, seedKey);
          }

          finalState = {
            ...finalState,
            roomCodesByMatchId: updatedRoomCodes,
          };

          const bracketItems: SpectatorBracketItem[] = finalState.bracket.map((bm) => ({
            id: bm.id,
            roundIndex: bm.roundIndex,
            roundTitle: bm.roundTitle,
            label: bm.label,
            roomCode: updatedRoomCodes[bm.id] ?? null,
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

          // Step (b): Immediately broadcast updated tournament_meta + final GAME_OVER frame WITH bracket
          // on the old Room 1 host so cross-device physical Phones immediately receive destMatch.roomCode!
          activeFHost.broadcastTournamentMeta([], bracketItems);
          activeFHost.broadcastSpectatorFrame({
            roomCode: activeFHost.roomCode,
            gameType: isSumoPortal ? 'sumo' : 'soccer',
            mode: m.mode,
            phase: 'GAME_OVER',
            scoreHome: m.scoreHome,
            scoreAway: m.scoreAway,
            matchTimeRemaining: m.matchTimeRemaining,
            overtime: Boolean(m.overtime),
            targetScore: m.targetScore,
            arenaBackdrop: m.arenaBackdrop ?? pickArenaBackdropFromSeed(activeFHost.roomCode),
            lastScorer: m.lastScorer,
            goalBannerTimer: m.goalBannerTimer,
            countdownTimer: 0,
            startFlashTimer: 0,
            deadlockCount: null,
            idleCountdown: null,
            teamNames: failoverTeamNamesRef.current,
            bracket: bracketItems,
            isGrandFinal: Boolean(finishedNode && isGrandFinalMatch(finishedNode)),
            championName:
              finishedNode && isGrandFinalMatch(finishedNode) ? winnerName : null,
            ball: {
              x: m.ball.x,
              z: m.ball.z,
              vx: 0,
              vz: 0,
              radius: m.ball.radius,
            },
            robots: m.robots
              .filter((r) => !r.hidden)
              .map((r) => ({
                id: r.id,
                slot: r.slot,
                team: r.team,
                x: r.x,
                z: r.z,
                heading: r.heading,
                wheelAngleLeft: r.wheelAngleLeft,
                wheelAngleRight: r.wheelAngleRight,
                color: r.color,
                armColor: r.armColor,
                playerName: r.playerName,
                broken: r.broken,
                repairProgress: r.repairProgress,
              })),
          });

          // Cache per-slot & per-team transfer / champion directives on the retiring Room 1 host so ANY Phone
          // reconnecting to Room 1 during the 30s keepalive window still advances cleanly!
          const retiringPayload: RetiringHostPayload = {
            bracketItems,
            bySlot: {},
            byTeam: {},
            championBySlot: {},
          };
          for (const plan of sidePlans) {
            const nextMatch = plan.progress.currentMatch;
            if (plan.progress.isChampion) {
              const champMsg = `${plan.progress.myTeamName || winnerName} won the Tournament (${m.scoreHome} - ${m.scoreAway})!`;
              for (const srcSlot of plan.srcSlots) {
                retiringPayload.championBySlot![srcSlot] = {
                  championName: plan.progress.myTeamName || winnerName,
                  scoreHome: m.scoreHome,
                  scoreAway: m.scoreAway,
                  message: champMsg,
                  spectatorRoomCode: activeFHost.roomCode,
                };
              }
            } else if (nextMatch && plan.nextRoomCode && plan.progress.mySide) {
              const dstSlots = sideSlotsForMode(nextMatch.mode, plan.progress.mySide);
              const oppRaw = plan.progress.opponentName;
              const oppHere = !plan.progress.waitingForOpponent && !isPlaceholderTeamName(oppRaw);
              const teamKey = (plan.progress.myTeamName || '').trim().toUpperCase();
              const tMeta: TransferSlotMeta = {
                silentDirectSwitch: false,
                sourceMatchId: fMeta.matchId,
                destMatchId: nextMatch.id,
                winnerSide,
                winnerName,
                loserName,
                scoreHome: m.scoreHome,
                scoreAway: m.scoreAway,
                opponentAlreadyHere: oppHere,
                opponentName: oppHere ? oppRaw : undefined,
                bracket: bracketItems,
              };
              plan.srcSlots.forEach((srcSlot, idx) => {
                const dstSlot = dstSlots[idx] ?? dstSlots[0] ?? srcSlot;
                const dir: RetiringTransferDirective = {
                  targetRoomCode: plan.nextRoomCode!,
                  targetSlot: dstSlot,
                  targetMode: nextMatch.mode,
                  bannerText: nextMatch.label,
                  meta: tMeta,
                };
                retiringPayload.bySlot[srcSlot] = dir;
                if (idx === 0 && teamKey && !isPlaceholderTeamLabel(teamKey)) {
                  retiringPayload.byTeam[teamKey] = dir;
                }
              });
            }
          }
          retiringHostTransfersMapRef.current.set(activeFHost, retiringPayload);

          // Step (c): Ordered transfer emission — fires AFTER the new destRoomCode Failover Host reaches
          // hostReady === true on Cloudflare Relay (with 1500ms fallback) PLUS a 350ms safety echo!
          let transfersDispatched = false;
          const emitSideTransfers = (isEcho: boolean) => {
            activeFHost.broadcastTournamentMeta([], bracketItems);
            for (const plan of sidePlans) {
              const nextMatch = plan.progress.currentMatch;
              if (plan.progress.isChampion) {
                for (const srcSlot of plan.srcSlots) {
                  activeFHost.notifyChampion(
                    srcSlot,
                    plan.progress.myTeamName || winnerName,
                    m.scoreHome,
                    m.scoreAway,
                    `${plan.progress.myTeamName || winnerName} won the Tournament (${m.scoreHome} - ${m.scoreAway})!`,
                    activeFHost.roomCode,
                  );
                }
              } else if (nextMatch && plan.nextRoomCode && plan.progress.mySide) {
                const dstSlots = sideSlotsForMode(nextMatch.mode, plan.progress.mySide);
                const oppRaw = plan.progress.opponentName;
                const oppHere = !plan.progress.waitingForOpponent && !isPlaceholderTeamName(oppRaw);
                plan.srcSlots.forEach((srcSlot, idx) => {
                  const dstSlot = dstSlots[idx] ?? dstSlots[0] ?? srcSlot;
                  activeFHost.transferSlot(
                    srcSlot,
                    plan.nextRoomCode!,
                    dstSlot,
                    nextMatch.mode,
                    nextMatch.label,
                    {
                      silentDirectSwitch: false,
                      sourceMatchId: fMeta.matchId,
                      destMatchId: nextMatch.id,
                      winnerSide,
                      winnerName,
                      loserName,
                      scoreHome: m.scoreHome,
                      scoreAway: m.scoreAway,
                      opponentAlreadyHere: oppHere,
                      opponentName: oppHere ? oppRaw : undefined,
                      bracket: bracketItems,
                    },
                  );
                });
              } else if (!isEcho && (plan.progress.isEliminated || !plan.progress.hasMoreFights)) {
                for (const srcSlot of plan.srcSlots) {
                  activeFHost.notifyEliminated(
                    srcSlot,
                    `${winnerName} won ${fMeta.matchLabel} (${m.scoreHome} - ${m.scoreAway}). Thanks for playing!`,
                    undefined,
                    {
                      sourceMatchId: fMeta.matchId,
                      loserSide: plan.side,
                      winnerName,
                      loserName,
                      scoreHome: m.scoreHome,
                      scoreAway: m.scoreAway,
                      bracket: bracketItems,
                    },
                  );
                }
              }
            }
          };

          const dispatchTransfersOnce = () => {
            if (transfersDispatched) return;
            transfersDispatched = true;
            emitSideTransfers(false);
            window.setTimeout(() => {
              if (retiringHostTransfersMapRef.current.has(activeFHost)) {
                emitSideTransfers(true);
              }
            }, 350);
          };

          const myNextRoomCode =
            myHasNextMatch && myNextMatch ? updatedRoomCodes[myNextMatch.id] : undefined;

          if (myHasNextMatch && myNextMatch && myNextRoomCode) {
            // Detach the finished Room 1 host from failoverHostRef so booting the new destRoomCode host
            // NEVER kills Room 1 prematurely — keep Room 1 alive for 30s as a retiring handoff host!
            failoverHostRef.current = null;
            failoverActiveRef.current = false;
            const retireTimer = window.setTimeout(() => {
              retiringHostTransfersMapRef.current.delete(activeFHost);
              retiringFailoverHostsRef.current = retiringFailoverHostsRef.current.filter(
                (entry) => entry.host !== activeFHost,
              );
              try {
                activeFHost.destroy({ silent: true });
              } catch {
                // ignore
              }
            }, FAILOVER_RETIRING_HOST_KEEPALIVE_MS);
            retiringFailoverHostsRef.current.push({ host: activeFHost, timer: retireTimer });

            if (pendingFailoverDestReadyRef.current) {
              window.clearTimeout(pendingFailoverDestReadyRef.current.fallbackTimer);
            }
            const fallbackTimer = window.setTimeout(() => {
              if (pendingFailoverDestReadyRef.current?.roomCode === myNextRoomCode) {
                pendingFailoverDestReadyRef.current = null;
              }
              dispatchTransfersOnce();
            }, 1500);
            pendingFailoverDestReadyRef.current = {
              roomCode: myNextRoomCode,
              bracketItems,
              dispatch: dispatchTransfersOnce,
              fallbackTimer,
            };

            const targetSlotId = finalState.activeSlotId || joinedSlotIdRef.current;
            if (targetSlotId) {
              try {
                upsertTournamentSlot(targetSlotId, finalState);
              } catch {
                // ignore storage errors
              }
            }
            failoverForceAutoRef.current = true;
            saveAndBroadcastTournamentState(finalState, tournamentId);
            setTournamentState(finalState);
          } else {
            // Terminal match (Grand Final Champion or Eliminated): keep activeFHost alive and emit immediately
            dispatchTransfersOnce();
            const commitFinalState = finalState;
            if (failoverAdvanceTimerRef.current !== null) {
              window.clearTimeout(failoverAdvanceTimerRef.current);
            }
            failoverAdvanceTimerRef.current = window.setTimeout(() => {
              failoverAdvanceTimerRef.current = null;
              const targetSlotId = commitFinalState.activeSlotId || joinedSlotIdRef.current;
              if (targetSlotId) {
                try {
                  upsertTournamentSlot(targetSlotId, commitFinalState);
                } catch {
                  // ignore storage errors
                }
              }
              saveAndBroadcastTournamentState(commitFinalState, tournamentId);
              setTournamentState(commitFinalState);
            }, 150);
          }
        }
      }
    };

    let worker: Worker | null = null;
    let blobUrl: string | null = null;
    let fallbackInterval: number | null = null;

    try {
      if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
        const workerSrc = `
          let t = null;
          self.onmessage = (e) => {
            if (e.data === 'start') {
              if (t !== null) clearInterval(t);
              t = setInterval(() => self.postMessage(1), 16);
            } else if (e.data === 'stop') {
              if (t !== null) { clearInterval(t); t = null; }
            }
          };
        `;
        const blob = new Blob([workerSrc], { type: 'application/javascript' });
        blobUrl = URL.createObjectURL(blob);
        worker = new Worker(blobUrl);
        worker.onmessage = runFailoverStep;
        worker.postMessage('start');
      } else {
        fallbackInterval = window.setInterval(runFailoverStep, 16);
      }
    } catch {
      fallbackInterval = window.setInterval(runFailoverStep, 16);
    }

    return () => {
      if (worker) {
        try {
          worker.postMessage('stop');
          worker.terminate();
        } catch {
          // ignore
        }
      }
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore
        }
      }
      if (fallbackInterval !== null) {
        window.clearInterval(fallbackInterval);
      }
    };
  }, [failoverHosting, isSumoPortal, tournamentId]);

  // Keep volatile duel metadata in a ref so the Three.js 3D scene mounts ONCE (never disposes/reloads the GLB robot!)
  const duelMetaRef = useRef({
    waitingForOpponent: true,
    opponentName: 'TBD',
    selectedRule: selectedRule,
    duelP1Team: '',
    duelP1Name: '',
  });
  duelMetaRef.current = {
    waitingForOpponent: Boolean(progress?.waitingForOpponent ?? true),
    opponentName: progress?.opponentName || 'TBD',
    selectedRule,
    duelP1Team,
    duelP1Name,
  };

  // Mount & run the live 3D Arena on PC for 1v1, 2v2, AND 3v3 as soon as controllers are linked!
  const isLiveArenaVisible =
    (step === 'duel1v1' && duelArenaOpen) || (step === 'screen' && teamArenaOpen);
  const activeArenaMode: GameMode = progress?.currentMatch?.mode ?? selectedMode;

  // Tekken-style Pre-Match Cinematic Intro Trigger (Soccer READY->COUNTDOWN & Sumo POSITIONING->REVEAL/COUNTDOWN)
  useEffect(() => {
    const prevDuel = prevLiveDuelPhaseRef.current;
    const prevSumo = prevLiveSumoPhaseRef.current;
    prevLiveDuelPhaseRef.current = liveDuelPhase;
    prevLiveSumoPhaseRef.current = liveSumoState?.phase;

    if (!isLiveArenaVisible) return;
    if (broadcastRef.current.isEndActive) return;

    const curMatch = progress?.currentMatch;
    const matchKeyBase = curMatch?.id || managementRoomCode || activeRoomCode || 'arena';
    const isSingleElim = (tournamentState.topPlacersCount ?? 4) <= 2;
    const homeDisplay =
      liveDuelHud?.teamHome || curMatch?.homeTeam || activeTeamNameRef.current || 'HOME';
    const awayDisplay =
      liveDuelHud?.teamAway || curMatch?.awayTeam || progress?.opponentName || 'AWAY';

    if (isSumoPortal) {
      const sumoPhase = liveSumoState?.phase;
      const enteredSumoKickoff =
        ((sumoPhase === 'REVEAL' || sumoPhase === 'COUNTDOWN') &&
          prevSumo !== 'REVEAL' &&
          prevSumo !== 'COUNTDOWN') ||
        (liveDuelPhase === 'COUNTDOWN' && prevDuel === 'READY');
      if (!enteredSumoKickoff) return;

      const roundNum = liveSumoState?.roundNumber ?? 1;
      const triggerKey = `${matchKeyBase}:sumo-r${roundNum}`;
      if (lastIntroTriggerKeyRef.current === triggerKey) return;
      lastIntroTriggerKeyRef.current = triggerKey;
      if (roundNum <= 1) {
        replayBufferRef.current.clear();
      }
      const stakes = deriveStakesBanner({
        gameType: 'sumo',
        placementTier: curMatch?.placementTier,
        roundTitle: curMatch?.roundTitle,
        matchLabel: curMatch?.label,
        matchStakes: liveDuelHud?.matchStakes,
        winnerPlacement: curMatch?.winnerPlacement,
        roundNumber: roundNum,
        isTournament: true,
        isSingleElim,
      });
      introHoldControlsRef.current = failoverActiveRef.current;
      broadcastRef.current.startIntro({
        gameType: 'sumo',
        stakes,
        homeName: homeDisplay,
        awayName: awayDisplay,
        fastRound: roundNum > 1,
        onUnlockControls: () => {
          introHoldControlsRef.current = false;
          if (failoverActiveRef.current) {
            const sm = failoverSumoRef.current;
            if (sm && (sm.phase === 'REVEAL' || sm.phase === 'COUNTDOWN')) {
              sm.phase = 'PLAYING';
              sm.revealTimer = 0;
              sm.countdownTimer = 0;
              setLiveSumoState({
                phase: 'PLAYING',
                p1Ready: sm.p1Ready,
                p2Ready: sm.p2Ready,
                roundNumber: sm.roundNumber,
              });
            }
            const cur = duelMatchRef.current;
            if (cur && cur.phase === 'COUNTDOWN') {
              cur.phase = 'PLAYING';
              cur.countdownTimer = 0;
              cur.startFlashTimer = 0;
              setLiveDuelPhase('PLAYING');
              setLiveDuelCountdown(0);
            }
          }
        },
        onComplete: () => {
          introHoldControlsRef.current = false;
        },
      });
      return;
    }

    const enteredSoccerKickoff =
      (liveDuelPhase === 'COUNTDOWN' && prevDuel === 'READY') ||
      (liveDuelPhase === 'PLAYING' && prevDuel === 'READY');
    if (!enteredSoccerKickoff) return;

    const triggerKey = `${matchKeyBase}:soccer`;
    if (lastIntroTriggerKeyRef.current === triggerKey) return;
    lastIntroTriggerKeyRef.current = triggerKey;
    replayBufferRef.current.clear();

    const stakes = deriveStakesBanner({
      gameType: 'soccer',
      placementTier: curMatch?.placementTier,
      roundTitle: curMatch?.roundTitle,
      matchLabel: curMatch?.label,
      matchStakes: liveDuelHud?.matchStakes,
      winnerPlacement: curMatch?.winnerPlacement,
      isTournament: true,
      isSingleElim,
    });
    introHoldControlsRef.current = failoverActiveRef.current;
    broadcastRef.current.startIntro({
      gameType: 'soccer',
      stakes,
      homeName: homeDisplay,
      awayName: awayDisplay,
      onUnlockControls: () => {
        introHoldControlsRef.current = false;
        if (failoverActiveRef.current) {
          const cur = duelMatchRef.current;
          if (cur && cur.phase === 'COUNTDOWN') {
            cur.phase = 'PLAYING';
            cur.countdownTimer = 0;
            cur.startFlashTimer = 0;
            setLiveDuelPhase('PLAYING');
            setLiveDuelCountdown(0);
          }
        }
      },
      onComplete: () => {
        introHoldControlsRef.current = false;
      },
    });
  }, [
    isLiveArenaVisible,
    isSumoPortal,
    liveDuelPhase,
    liveSumoState?.phase,
    liveSumoState?.roundNumber,
    progress?.currentMatch,
    progress?.opponentName,
    managementRoomCode,
    activeRoomCode,
    tournamentState.topPlacersCount,
    liveDuelHud?.matchStakes,
    liveDuelHud?.teamHome,
    liveDuelHud?.teamAway,
  ]);

  // Sync live Phone Controller custom colors into PC Screen Settings (`duelBodyColor` / `duelArmColor`)
  // so VS. Face-Off, Champion Podium, and Settings ALWAYS reflect the phone's actual robot color!
  useEffect(() => {
    const mode = progress?.currentMatch?.mode ?? selectedMode;
    const mySide = progress?.mySide ?? 'home';
    const myPrimarySlot: PlayerSlot =
      mySide === 'home'
        ? 'p1'
        : mode === '5v5-cpu'
          ? 'p6'
          : mode === '3v3-cpu'
            ? 'p4'
            : mode === '2v2-cpu'
              ? 'p3'
              : 'p2';
    const localSlot = localFallbackSlotFor(myPrimarySlot, mode, mySide);
    const liveProfile =
      (failoverHosting
        ? failoverHostStatus?.profiles?.[myPrimarySlot] ??
          (localSlot !== myPrimarySlot ? failoverHostStatus?.profiles?.[localSlot] : undefined)
        : undefined) ??
      mgmtLobby?.slots?.[myPrimarySlot] ??
      hostStatus?.profiles?.[myPrimarySlot] ??
      (localSlot !== myPrimarySlot ? hostStatus?.profiles?.[localSlot] : undefined);

    if (liveProfile?.bodyColor) {
      const nextBody = resolveRobotHex(liveProfile.bodyColor);
      setDuelBodyColor((prev) => (resolveRobotHex(prev) === nextBody ? prev : nextBody));
    }
    if (liveProfile?.armColor) {
      const nextArm = resolveRobotHex(liveProfile.armColor);
      setDuelArmColor((prev) => (resolveRobotHex(prev) === nextArm ? prev : nextArm));
    }
  }, [
    progress?.currentMatch?.mode,
    progress?.mySide,
    selectedMode,
    failoverHosting,
    failoverHostStatus,
    mgmtLobby,
    hostStatus,
  ]);

  // Keep own team's live robot colors & player name cached for VS Face-Off and 3-Step Champion Podium
  useEffect(() => {
    const myTeam = (progress?.myTeamName || activeTeamName || duelP1Team).trim();
    if (!myTeam || isPlaceholderTeamName(myTeam)) return;
    teamRobotVisualsRef.current.set(myTeam.toUpperCase(), {
      bodyColor: resolveRobotHex(duelBodyColor),
      armColor: resolveRobotHex(duelArmColor),
      playerName: duelP1Name || lastLocalP1ProfileRef.current?.playerName || myTeam,
    });
  }, [progress?.myTeamName, activeTeamName, duelP1Team, duelBodyColor, duelArmColor, duelP1Name]);

  // Track transition into STARTED so the opening paired room displays the "TOURNAMENT STARTED" 5.0s VS Face-Off
  const prevVsTournamentStatusRef = useRef(tournamentState.tournamentStatus);
  useEffect(() => {
    const prev = prevVsTournamentStatusRef.current;
    prevVsTournamentStatusRef.current = tournamentState.tournamentStatus;
    if (tournamentState.tournamentStatus === 'STARTED' && prev !== 'STARTED') {
      pendingVsReasonRef.current = 'tournament-start';
    }
  }, [tournamentState.tournamentStatus]);

  // Resolve real custom 3D robot colors & player name for either side of the active match
  const resolveMatchSideVisuals = useCallback(
    (side: 'home' | 'away', teamName: string, mode: GameMode) => {
      const defaultBody = side === 'home' ? '#F05A1A' : '#0EA5E9';
      const defaultArm = '#F8FAFC';
      const key = teamName.trim().toUpperCase();
      const cached = key ? teamRobotVisualsRef.current.get(key) : undefined;
      const isMySide = progress?.mySide === side;

      const primarySlot: PlayerSlot =
        side === 'home'
          ? 'p1'
          : mode === '5v5-cpu'
            ? 'p6'
            : mode === '3v3-cpu'
              ? 'p4'
              : mode === '2v2-cpu'
                ? 'p3'
                : 'p2';

      const liveBot =
        duelMatchRef.current?.robots.find((r) => r.slot === primarySlot && !r.hidden) ??
        duelMatchRef.current?.robots.find((r) => r.team === side && !r.hidden);
      const specBot =
        mgmtSpecFrameRef.current?.robots?.find((r) => r.slot === primarySlot) ??
        mgmtSpecFrameRef.current?.robots?.find((r) => r.team === side);
      const lobbySlot = mgmtLobby?.slots?.[primarySlot];
      const hostProf = (failoverHosting ? failoverHostStatus : hostStatus)?.profiles?.[primarySlot];
      const fallbackLocalProf =
        isMySide && localFallbackSlotFor(primarySlot, mode, side) !== primarySlot
          ? (failoverHosting ? failoverHostStatus : hostStatus)?.profiles?.[
              localFallbackSlotFor(primarySlot, mode, side)
            ]
          : undefined;

      let bodyColor = defaultBody;
      let armColor = defaultArm;
      let playerName = teamName;

      // Baseline: cached or local PC Settings color FIRST (never allowed to overwrite real live Phone/arena colors!)
      if (cached) {
        bodyColor = cached.bodyColor;
        armColor = cached.armColor;
        if (cached.playerName) playerName = cached.playerName;
      }
      if (isMySide) {
        bodyColor = resolveRobotHex(duelBodyColor);
        armColor = resolveRobotHex(duelArmColor);
        const myName = (duelP1Name || lastLocalP1ProfileRef.current?.playerName || '').trim();
        if (myName) playerName = myName;
      }
      if (specBot) {
        bodyColor = resolveRobotHex(specBot.color);
        armColor = resolveRobotHex(specBot.armColor);
        if (specBot.playerName && !isPlaceholderTeamName(specBot.playerName)) {
          playerName = specBot.playerName;
        }
      }
      if (liveBot) {
        bodyColor = resolveRobotHex(liveBot.color);
        armColor = resolveRobotHex(liveBot.armColor);
        if (liveBot.playerName && !isPlaceholderTeamName(liveBot.playerName)) {
          playerName = liveBot.playerName;
        }
      }
      if (lobbySlot?.bodyColor) bodyColor = resolveRobotHex(lobbySlot.bodyColor);
      if (lobbySlot?.armColor) armColor = resolveRobotHex(lobbySlot.armColor);
      if (lobbySlot?.playerName && !isPlaceholderTeamName(lobbySlot.playerName)) {
        playerName = lobbySlot.playerName;
      }
      const activeProf = hostProf ?? fallbackLocalProf;
      if (activeProf?.bodyColor) bodyColor = resolveRobotHex(activeProf.bodyColor);
      if (activeProf?.armColor) armColor = resolveRobotHex(activeProf.armColor);
      if (activeProf?.playerName && !isPlaceholderTeamName(activeProf.playerName)) {
        playerName = activeProf.playerName;
      }

      if (key && !isPlaceholderTeamName(teamName)) {
        teamRobotVisualsRef.current.set(key, { bodyColor, armColor, playerName });
      }
      return { bodyColor, armColor, playerName };
    },
    [
      progress?.mySide,
      mgmtLobby,
      failoverHosting,
      failoverHostStatus,
      hostStatus,
      duelBodyColor,
      duelArmColor,
      duelP1Name,
    ],
  );

  // Automatic 5.0s Dramatic VS. Face-Off on Tournament Start AND Every Next Room Entry (Soccer & E-Sumo 1:1)
  useEffect(() => {
    if (!isLiveArenaVisible) return;
    if (tournamentState.tournamentStatus !== 'STARTED') return;
    const cd = tournamentState.tournamentCountdown;
    if (cd !== null && cd !== undefined && cd > 0) return;
    if (
      pcOutcomeModal ||
      pcOutcomeModalRef.current ||
      podiumOpen ||
      podiumOpenRef.current ||
      broadcast.isEndActive ||
      broadcast.isIntroActive ||
      awaitingNextRoomConfirm ||
      pendingOutcomeModalRef.current ||
      vsOverlayData
    ) {
      return;
    }

    // Never flash the next room's VS. overlay on the same commit a previous match just finished
    // OR before enterNextRoomFromOutcome() has finished closing the 5.0s Outcome Bracket Slide!
    const curMatch = progress?.currentMatch;
    if (!curMatch || curMatch.isBye || curMatch.status === 'FINISHED') return;

    const myCidForVs = portalClientIdRef.current;
    const myTeamForVs = (
      progress?.myTeamName ||
      activeTeamName ||
      duelP1Team ||
      activeTeamNameRef.current
    )
      .trim()
      .toUpperCase();
    const hasPendingPredecessorOutcome = formatBracket.some((m) => {
      if (m.id === curMatch.id || m.status !== 'FINISHED' || m.isBye || !m.winner) return false;
      const belongsToMe =
        (Boolean(myCidForVs) && (m.homeClientId === myCidForVs || m.awayClientId === myCidForVs)) ||
        (Boolean(myTeamForVs) &&
          !isPlaceholderTeamName(myTeamForVs) &&
          (m.homeTeam.trim().toUpperCase() === myTeamForVs ||
            m.awayTeam.trim().toUpperCase() === myTeamForVs));
      if (!belongsToMe) return false;
      return (
        !shownOutcomeMatchIdsRef.current.has(m.id) ||
        !completedOutcomeMatchIdsRef.current.has(m.id)
      );
    });
    if (hasPendingPredecessorOutcome) return;
    const isSumoPreMatch =
      isSumoPortal &&
      (liveSumoState?.phase === 'READY' || liveSumoState?.phase === 'POSITIONING');
    if (
      !isSumoPreMatch &&
      (liveDuelPhase === 'PLAYING' ||
        liveDuelPhase === 'COUNTDOWN' ||
        liveDuelPhase === 'GAME_OVER')
    ) {
      return;
    }
    if (
      isSumoPortal &&
      (liveSumoState?.phase === 'PLAYING' ||
        liveSumoState?.phase === 'REVEAL' ||
        liveSumoState?.phase === 'COUNTDOWN' ||
        liveSumoState?.phase === 'ROUND_OVER' ||
        liveSumoState?.phase === 'MATCH_OVER')
    ) {
      return;
    }

    const homeTeam = (curMatch.homeTeam || '').trim();
    const awayTeam = (curMatch.awayTeam || '').trim();
    const homePaired = !isPlaceholderTeamName(homeTeam) && homeTeam.toUpperCase() !== 'BYE';
    const awayPaired = !isPlaceholderTeamName(awayTeam) && awayTeam.toUpperCase() !== 'BYE';
    if (!homePaired || !awayPaired) return;

    const vsKey = `${curMatch.id}:${homeTeam.toUpperCase()}:${awayTeam.toUpperCase()}`;
    if (shownVsKeysRef.current.has(vsKey)) return;
    shownVsKeysRef.current.add(vsKey);

    const isSingleElim = (tournamentState.topPlacersCount ?? 4) <= 2;
    const stakes = deriveStakesBanner({
      gameType: isSumoPortal ? 'sumo' : 'soccer',
      placementTier: curMatch.placementTier,
      roundTitle: curMatch.roundTitle,
      matchLabel: curMatch.label,
      matchStakes: liveDuelHud?.matchStakes,
      winnerPlacement: curMatch.winnerPlacement,
      isTournament: true,
      isSingleElim,
    });

    const isTournamentStartTrigger =
      pendingVsReasonRef.current === 'tournament-start' ||
      (pendingVsReasonRef.current === null &&
        shownVsKeysRef.current.size === 1 &&
        curMatch.roundIndex === 0 &&
        !curMatch.placementTier);
    pendingVsReasonRef.current = null;

    const bannerLabel = isTournamentStartTrigger
      ? 'TOURNAMENT STARTED'
      : stakes.headline || curMatch.label.toUpperCase();
    const stakesSubline = isTournamentStartTrigger
      ? stakes.headline || curMatch.label
      : stakes.subline || curMatch.label;

    const homeVis = resolveMatchSideVisuals('home', homeTeam, curMatch.mode);
    const awayVis = resolveMatchSideVisuals('away', awayTeam, curMatch.mode);

    setVsOverlayData({
      key: vsKey,
      bannerLabel,
      stakesSubline,
      homeTeam,
      awayTeam,
      homePlayerName: homeVis.playerName,
      awayPlayerName: awayVis.playerName,
      homeBodyColor: homeVis.bodyColor,
      homeArmColor: homeVis.armColor,
      awayBodyColor: awayVis.bodyColor,
      awayArmColor: awayVis.armColor,
    });
  }, [
    isLiveArenaVisible,
    tournamentState.tournamentStatus,
    tournamentState.tournamentCountdown,
    tournamentState.topPlacersCount,
    pcOutcomeModal,
    podiumOpen,
    broadcast.isEndActive,
    broadcast.isIntroActive,
    awaitingNextRoomConfirm,
    vsOverlayData,
    formatBracket,
    activeTeamName,
    duelP1Team,
    progress?.myTeamName,
    liveDuelPhase,
    isSumoPortal,
    liveSumoState?.phase,
    progress?.currentMatch,
    liveDuelHud?.matchStakes,
    resolveMatchSideVisuals,
  ]);

  // Live-refine VS Face-Off opponent robot colors/names if lobby/frame arrives during the initial drop/impact beats
  useEffect(() => {
    if (!vsOverlayData) return;
    const curMatch = progress?.currentMatch;
    if (!curMatch) return;
    const homeVis = resolveMatchSideVisuals('home', vsOverlayData.homeTeam, curMatch.mode);
    const awayVis = resolveMatchSideVisuals('away', vsOverlayData.awayTeam, curMatch.mode);
    setVsOverlayData((prev) => {
      if (!prev) return prev;
      if (
        prev.homeBodyColor === homeVis.bodyColor &&
        prev.homeArmColor === homeVis.armColor &&
        prev.homePlayerName === homeVis.playerName &&
        prev.awayBodyColor === awayVis.bodyColor &&
        prev.awayArmColor === awayVis.armColor &&
        prev.awayPlayerName === awayVis.playerName
      ) {
        return prev;
      }
      return {
        ...prev,
        homeBodyColor: homeVis.bodyColor,
        homeArmColor: homeVis.armColor,
        homePlayerName: homeVis.playerName,
        awayBodyColor: awayVis.bodyColor,
        awayArmColor: awayVis.armColor,
        awayPlayerName: awayVis.playerName,
      };
    });
  }, [vsOverlayData?.key, progress?.currentMatch, resolveMatchSideVisuals]);

  // Compute 1st (Champion), 2nd (Grand Final Runner-Up), and 3rd (3rd-Place Winner / #3) for ChampionPodiumOverlay
  const podiumPlacers = useMemo<{
    first: PodiumPlacer;
    second: PodiumPlacer | null;
    third: PodiumPlacer | null;
  } | null>(() => {
    const gf = formatBracket.find(
      (m) =>
        isGrandFinalMatch(m) &&
        m.status === 'FINISHED' &&
        (m.winner === 'home' || m.winner === 'away'),
    );
    if (!gf || !gf.winner) return null;

    const firstTeam = (gf.winner === 'home' ? gf.homeTeam : gf.awayTeam).trim();
    const secondTeamRaw = (gf.winner === 'home' ? gf.awayTeam : gf.homeTeam).trim();
    const secondTeam =
      secondTeamRaw && !isPlaceholderTeamName(secondTeamRaw) && secondTeamRaw.toUpperCase() !== 'BYE'
        ? secondTeamRaw
        : null;

    const leaderboard = computeTournamentLeaderboard(
      formatBracket,
      selectedMode,
      tournamentState.topPlacersCount ?? 4,
    );

    const thirdMatch = formatBracket.find(
      (m) =>
        (m.placementTier === '3rd-place' ||
          /\b3rd\s*place\b/i.test(`${m.label || ''} ${m.roundTitle || ''}`)) &&
        m.status === 'FINISHED' &&
        (m.winner === 'home' || m.winner === 'away'),
    );
    let thirdTeam: string | null =
      thirdMatch && thirdMatch.winner
        ? (thirdMatch.winner === 'home' ? thirdMatch.homeTeam : thirdMatch.awayTeam).trim()
        : null;
    if (!thirdTeam || isPlaceholderTeamName(thirdTeam) || thirdTeam.toUpperCase() === 'BYE') {
      const taken = new Set([firstTeam.toUpperCase(), secondTeam?.toUpperCase() ?? '']);
      const thirdRow = leaderboard.find((row) => {
        const u = row.teamName.trim().toUpperCase();
        return u && !taken.has(u) && !isPlaceholderTeamName(row.teamName) && u !== 'BYE';
      });
      thirdTeam = thirdRow?.teamName.trim() ?? null;
    }

    const myTeamUpper = (progress?.myTeamName || activeTeamName || duelP1Team).trim().toUpperCase();

    const buildPlacer = (
      teamName: string,
      fallbackBody: string,
      fallbackArm: string,
    ): PodiumPlacer => {
      const upper = teamName.toUpperCase();
      const row = leaderboard.find((r) => r.teamName.trim().toUpperCase() === upper);
      const cached = teamRobotVisualsRef.current.get(upper);
      const isMe = Boolean(myTeamUpper && upper === myTeamUpper);
      const bodyColor = isMe
        ? resolveRobotHex(duelBodyColor)
        : cached?.bodyColor ?? fallbackBody;
      const armColor = isMe ? resolveRobotHex(duelArmColor) : cached?.armColor ?? fallbackArm;
      const playerName = isMe
        ? duelP1Name || lastLocalP1ProfileRef.current?.playerName || cached?.playerName
        : cached?.playerName;
      return {
        teamName,
        playerName,
        bodyColor,
        armColor,
        record: row ? `${row.wins}W - ${row.losses}L` : undefined,
        scoreLine: row
          ? isSumoPortal
            ? `${row.goalsFor} KO / ${row.goalsAgainst} OUT`
            : `${row.goalsFor} GF / ${row.goalsAgainst} GA`
          : undefined,
      };
    };

    return {
      first: buildPlacer(firstTeam, '#F05A1A', '#F8FAFC'),
      second: secondTeam ? buildPlacer(secondTeam, '#0EA5E9', '#F8FAFC') : null,
      third: thirdTeam ? buildPlacer(thirdTeam, '#10B981', '#F8FAFC') : null,
    };
  }, [
    formatBracket,
    selectedMode,
    tournamentState.topPlacersCount,
    progress?.myTeamName,
    activeTeamName,
    duelP1Team,
    duelBodyColor,
    duelArmColor,
    duelP1Name,
    isSumoPortal,
  ]);

  useEffect(() => {
    const container = duelCanvasRef.current;
    if (!isLiveArenaVisible || !container) return;
    if (!duelMatchRef.current || duelMatchRef.current.mode !== activeArenaMode) {
      const m = createInitialMatchState(activeArenaMode, DEFAULT_SPEED_LEVEL);
      m.phase = 'READY';
      if (isSumoPortal) {
        if (m.robots[0]) {
          m.robots[0].x = -0.42;
          m.robots[0].z = 0;
          m.robots[0].homeX = -0.42;
          m.robots[0].homeZ = 0;
        }
        if (m.robots[1]) {
          m.robots[1].x = 0.42;
          m.robots[1].z = 0;
          m.robots[1].homeX = 0.42;
          m.robots[1].homeZ = 0;
        }
      }
      if (activeArenaMode === '2p-1v1' && m.robots[1]) {
        m.robots[1].hidden = true;
      }
      duelMatchRef.current = m;
    }

    const controller = isSumoPortal
      ? createSumoArenaSceneCompat(container, { cameraMode: 'overhead' })
      : createSoccerArenaScene(container, {
          darkMode: true,
        });
    controller.setCameraMode('overhead');
    controller.resize();
    controller.syncState(duelMatchRef.current, 0.016);
    duelSceneRef.current = controller;

    // Keep 3D arena centered & unclipped on layout settle, window resize, and fullscreen toggle!
    const ro = new ResizeObserver(() => controller.resize());
    ro.observe(container);
    const resizeTimer = window.setTimeout(() => controller.resize(), 120);

    let rafId = 0;
    let lastT = performance.now();
    let lastPhoneFrameAt = 0;
    const sceneWithCinematics = controller as SoccerArenaSceneController & {
      setCinematicOverride?: (override: BroadcastCameraOverride | null) => void;
    };

    const replayPairOut: ReplayFramePair<PortalReplaySnapshot> = {
      a: { ballX: 0, ballZ: 0, robots: [] },
      b: { ballX: 0, ballZ: 0, robots: [] },
      alpha: 0,
    };
    const replayBlend: PortalReplaySnapshot = { ballX: 0, ballZ: 0, robots: [] };

    const applySnapshotToReplayMatch = (
      target: MatchState,
      snap: PortalReplaySnapshot,
    ) => {
      target.ball.x = snap.ballX;
      target.ball.z = snap.ballZ;
      (target as MatchState & { shakeIntensity?: number }).shakeIntensity = 0;
      for (let i = 0; i < target.robots.length; i += 1) {
        const r = target.robots[i];
        let sr: PortalReplaySnapshot['robots'][number] | undefined;
        for (let j = 0; j < snap.robots.length; j += 1) {
          if (snap.robots[j].slot === r.slot) {
            sr = snap.robots[j];
            break;
          }
        }
        if (sr) {
          r.x = sr.x;
          r.z = sr.z;
          r.heading = sr.heading;
          r.wheelAngleLeft = sr.wheelAngleLeft;
          r.wheelAngleRight = sr.wheelAngleRight;
          r.hidden = sr.hidden;
        }
      }
    };

    const recordLiveReplayFrame = (nowMs: number, match: MatchState) => {
      if (match.phase !== 'PLAYING') return;
      replayBufferRef.current.record(nowMs, () => ({
        ballX: match.ball.x,
        ballZ: match.ball.z,
        robots: match.robots.map((r) => ({
          slot: r.slot,
          x: r.x,
          z: r.z,
          heading: r.heading,
          wheelAngleLeft: r.wheelAngleLeft,
          wheelAngleRight: r.wheelAngleRight,
          hidden: Boolean(r.hidden),
        })),
      }));
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
      lastT = now;
      const m = duelMatchRef.current;
      const liveMgmt = mgmtSpecFrameRef.current;
      const bc = broadcastRef.current;
      const camOverride = bc.cameraOverrideRef.current;

      // During the 2.5s YOU WIN/YOU LOSE close-up and 5.0s Winning Highlight Replay, render directly
      // from our frozen 5.0s replay buffer on a dedicated render state so next-room transitions never clobber the replay!
      if (
        (bc.phase === 'end_banner' || bc.phase === 'end_highlight') &&
        replayRenderMatchRef.current &&
        frozenHighlightRef.current.length > 0
      ) {
        const rMatch = replayRenderMatchRef.current;
        let sampled: PortalReplaySnapshot | null = null;
        if (bc.phase === 'end_highlight') {
          const pair = sampleReplayFramePair(
            frozenHighlightRef.current,
            bc.highlightProgressRef.current,
            replayPairOut,
          );
          if (pair) sampled = blendReplaySnapshot(replayBlend, pair.a, pair.b, pair.alpha);
        } else {
          sampled = frozenHighlightRef.current[frozenHighlightRef.current.length - 1]?.data ?? null;
        }
        if (sampled) {
          applySnapshotToReplayMatch(rMatch, sampled);
          if (camOverride && bc.phase === 'end_highlight') {
            if (isSumoPortal) {
              const r0 = sampled.robots[0];
              const r1 = sampled.robots[1];
              if (r0 && r1) {
                camOverride.focusX = (r0.x + r1.x) * 0.5;
                camOverride.focusZ = (r0.z + r1.z) * 0.5;
              }
            } else {
              camOverride.focusX = sampled.ballX;
              camOverride.focusZ = sampled.ballZ;
            }
          }
        }
        sceneWithCinematics.setCinematicOverride?.(camOverride);
        controller.syncState(rMatch, dt);
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      sceneWithCinematics.setCinematicOverride?.(camOverride);

      if (m) {
        if (failoverActiveRef.current && failoverHostRef.current) {
          // Failover physics runs on the background-safe 60Hz Blob Web Worker; rAF only renders the 3D scene!
          recordLiveReplayFrame(now, m);
          controller.syncState(m, dt);
        } else if (liveMgmt) {
          // Adaptive jitter-buffered interpolation + damped velocity coasting (silky smooth across 1v1, 2v2, and 3v3!)
          mgmtInterpRef.current.applyToMatch(m, now, { hideMissingSlots: true });
          if (isSumoPortal) {
            const sumoExt = m as MatchState & {
              sumoPhase?: SpectatorStateSnapshot['sumoPhase'];
              hideOpponentSide?: 'left' | 'right' | null;
              sumoP1Ready?: boolean;
              sumoP2Ready?: boolean;
              sumoRoundNumber?: number;
            };
            const myTeamUpperNow = (activeTeamNameRef.current || '').trim().toUpperCase();
            const isAwayNow =
              Boolean(myTeamUpperNow) &&
              (liveMgmt.teamNames?.away || '').trim().toUpperCase() === myTeamUpperNow;
            sumoExt.sumoPhase = liveMgmt.sumoPhase;
            sumoExt.sumoP1Ready = liveMgmt.sumoP1Ready;
            sumoExt.sumoP2Ready = liveMgmt.sumoP2Ready;
            sumoExt.sumoRoundNumber = liveMgmt.sumoRoundNumber;
            sumoExt.hideOpponentSide =
              liveMgmt.sumoPhase === 'POSITIONING' ? (isAwayNow ? 'left' : 'right') : null;
          }
          recordLiveReplayFrame(now, m);
          controller.syncState(m, dt);
          if (
            now - lastPhoneFrameAt >= 45 &&
            hostRef.current &&
            hostRef.current.getTotalConnectionCount() > 0
          ) {
            lastPhoneFrameAt = now;
            hostRef.current.broadcastSpectatorFrame(liveMgmt);
          }
        } else {
          // Local warmup arena (works for 1v1, 2v2, AND 3v3 with all connected team phones!)
          const meta = duelMetaRef.current;
          if (m.mode === '2p-1v1' && m.robots[1]) {
            const isWaiting = meta.waitingForOpponent;
            m.robots[1].hidden = isWaiting;
            if (!isWaiting && meta.opponentName && !isPlaceholderTeamName(meta.opponentName)) {
              m.robots[1].playerName = meta.opponentName;
            }
          }
          const slotDrives: Partial<Record<PlayerSlot, DriveInput>> =
            m.mode === '2p-1v1'
              ? {
                  p1: localDrivesBySlotRef.current.p1 ?? duelDriveRef.current,
                  ...(localDrivesBySlotRef.current.p2
                    ? { p2: localDrivesBySlotRef.current.p2 }
                    : {}),
                }
              : { ...localDrivesBySlotRef.current };
          stepMatchPhysics(
            m,
            m.mode === '2p-1v1'
              ? (localDrivesBySlotRef.current.p1 ?? duelDriveRef.current)
              : (localDrivesBySlotRef.current.p1 ?? {
                  throttle: 0,
                  turn: 0,
                  speedLevel: DEFAULT_SPEED_LEVEL,
                  controlMode: 'car',
                }),
            m.mode === '2p-1v1' ? (localDrivesBySlotRef.current.p2 ?? null) : null,
            dt,
            slotDrives,
          );
          if (isSumoPortal) {
            const maxWarmupR = 1.24;
            for (const bot of m.robots) {
              if (bot.hidden) continue;
              const dist = Math.hypot(bot.x, bot.z);
              if (dist > maxWarmupR && dist > 1e-4) {
                const s = maxWarmupR / dist;
                bot.x *= s;
                bot.z *= s;
                bot.vx *= 0.2;
                bot.vz *= 0.2;
              }
            }
          }
          controller.syncState(m, dt);

          // Stream live arena frames to all connected phones so Phone Controller Live Arena shows all robots & ball!
          if (now - lastPhoneFrameAt >= 33 && hostRef.current) {
            lastPhoneFrameAt = now;
            hostRef.current.broadcastSpectatorFrame({
              roomCode: hostRef.current.roomCode,
              gameType: isSumoPortal ? 'sumo' : 'soccer',
              mode: m.mode,
              phase: m.phase,
              scoreHome: m.scoreHome,
              scoreAway: m.scoreAway,
              matchTimeRemaining: m.matchTimeRemaining,
              overtime: m.overtime,
              targetScore: ruleToTargetScore(meta.selectedRule, m.mode),
              teamNames: {
                home: activeTeamNameRef.current || meta.duelP1Team || meta.duelP1Name || 'TBD',
                away:
                  meta.opponentName && !isPlaceholderTeamName(meta.opponentName)
                    ? meta.opponentName
                    : 'TBD',
              },
              arenaBackdrop: m.arenaBackdrop ?? pickArenaBackdropFromSeed(hostRef.current.roomCode),
              lastScorer: m.lastScorer,
              goalBannerTimer: m.goalBannerTimer,
              countdownTimer: m.countdownTimer,
              startFlashTimer: m.startFlashTimer,
              deadlockCount: m.deadlockCount,
              idleCountdown: m.idleCountdown,
              ball: { x: m.ball.x, z: m.ball.z, vx: m.ball.vx, vz: m.ball.vz, radius: m.ball.radius },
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
            });
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.clearTimeout(resizeTimer);
      ro.disconnect();
      window.cancelAnimationFrame(rafId);
      controller.dispose();
      duelSceneRef.current = null;
    };
  }, [isLiveArenaVisible, activeArenaMode, isSumoPortal]);

  // Focus Mode: lock WebGL DPR & GPU priority while actively playing or in fullscreen (huge 2v2 & 3v3 FPS boost!)
  useEffect(() => {
    const activePlayFocus =
      liveDuelPhase === 'PLAYING' || liveDuelPhase === 'COUNTDOWN' || duelFullscreen;
    (
      duelSceneRef.current as
        | (SoccerArenaSceneController & { setFocusMode?: (focused: boolean) => void })
        | null
    )?.setFocusMode?.(activePlayFocus);
  }, [liveDuelPhase, duelFullscreen]);

  // Keep screen awake & prevent OS power-throttling while the Live 3D Arena is active
  useEffect(() => {
    if (!isLiveArenaVisible) return;
    let wakeLock: { release?: () => Promise<void> } | null = null;
    const navAny = navigator as unknown as {
      wakeLock?: { request?: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
    };
    navAny.wakeLock?.request?.('screen').then((wl) => {
      wakeLock = wl;
    }).catch(() => {
      // ignore if unsupported or blocked
    });
    return () => {
      void wakeLock?.release?.();
    };
  }, [isLiveArenaVisible]);

  // Auto-flip Away/Blue POV in Tournament 1v1 so Away team sees themselves on the Left too!
  useEffect(() => {
    const side = progress?.mySide ?? null;
    if (side && duelFlipAutoAppliedSideRef.current !== side) {
      duelFlipAutoAppliedSideRef.current = side;
      setDuelFlippedOverhead(side === 'away');
    }
  }, [progress?.mySide]);

  // Sync camera mode, 180° Flipped Overhead POV, player chase target & fullscreen state for PC Live 3D Arena
  useEffect(() => {
    const primarySlot: PlayerSlot =
      progress?.mySide === 'away'
        ? activeArenaMode === '3v3-cpu'
          ? 'p4'
          : activeArenaMode === '2v2-cpu'
            ? 'p3'
            : 'p2'
        : 'p1';
    duelSceneRef.current?.setSpectateTarget(primarySlot);
    duelSceneRef.current?.setCameraMode(duelCameraMode);
    duelSceneRef.current?.setFlippedOverhead(duelFlippedOverhead);
    if (mgmtSpecClientRef.current) {
      mgmtSpecClientRef.current.sendAction(
        primarySlot,
        'flip_camera',
        JSON.stringify({ flipped: duelFlippedOverhead }),
      );
    }
    if (mgmtClientRef.current && activeTeamNameRef.current) {
      mgmtClientRef.current.sendCommand({
        kind: 'relay_player_view',
        teamName: activeTeamNameRef.current,
        flippedOverhead: duelFlippedOverhead,
        cameraMode: duelCameraMode,
        clientId: portalClientIdRef.current,
      });
    }
    if (hostRef.current && !failoverActiveRef.current && stepRef.current === 'duel1v1') {
      hostRef.current.updateLobbyMeta(
        '2p-1v1',
        {
          home: duelP1Team || duelP1Name || 'PLAYER 1',
          away:
            progress?.opponentName && !isPlaceholderTeamName(progress.opponentName)
              ? progress.opponentName
              : 'TBD',
        },
        undefined,
        {
          roomLabel: progress?.currentMatch?.label || 'Tournament Room',
          cameraMode: duelCameraMode,
          flippedOverhead: duelFlippedOverhead,
        },
      );
    }
  }, [duelCameraMode, duelFlippedOverhead, progress?.mySide, progress?.opponentName, duelP1Team, duelP1Name]);

  // Inline 3D Spectator Modal: connect live WebRTC stream & render Three.js arena on PC/Laptop!
  useEffect(() => {
    if (!inlineSpectateTarget) {
      inlineSpecFrameRef.current = null;
      inlineSpecMatchRef.current = null;
      setInlineSpecHud(null);
      setInlineSpecConn('connecting');
      return;
    }
    const container = inlineSpecCanvasRef.current;
    if (!container) return;

    let cancelled = false;
    setInlineSpecConn('connecting');
    setInlineSpecHud({
      phase: 'READY',
      scoreHome: 0,
      scoreAway: 0,
      timeRemaining: 180,
      countdownInt: 0,
      overtime: false,
      teamHome: inlineSpectateTarget.homeTeam,
      teamAway: inlineSpectateTarget.awayTeam,
    });

    const matchState = createInitialMatchState(inlineSpectateTarget.mode, DEFAULT_SPEED_LEVEL);
    matchState.phase = 'READY';
    inlineSpecMatchRef.current = matchState;

    const controller = isSumoPortal
      ? createSumoArenaSceneCompat(container, {
          cameraMode: inlineSpecCamera,
          flippedOverhead: inlineSpecFlipped,
        })
      : createSoccerArenaScene(container, { darkMode: true });
    controller.setCameraMode(inlineSpecCamera);
    controller.setFlippedOverhead(inlineSpecFlipped);
    controller.resize();
    controller.syncState(matchState, 0.016);
    inlineSpecSceneRef.current = controller;

    const ro = new ResizeObserver(() => controller.resize());
    ro.observe(container);

    inlineSpecInterpRef.current.reset();
    const specClient = connectSpectatorClient({
      roomCode: inlineSpectateTarget.roomCode,
      onFrame: (frame) => {
        if (cancelled) return;
        inlineSpecInterpRef.current.push(frame, performance.now());
        inlineSpecFrameRef.current = frame;
        setInlineSpecConn((prev) => (prev === 'connected' ? prev : 'connected'));
        const nextSec = Math.floor(frame.matchTimeRemaining || 0);
        const nextCountdown =
          frame.phase === 'COUNTDOWN' ? Math.max(0, Math.ceil(frame.countdownTimer)) : 0;
        const nextHome = frame.teamNames?.home || inlineSpectateTarget.homeTeam;
        const nextAway = frame.teamNames?.away || inlineSpectateTarget.awayTeam;
        setInlineSpecHud((prev) =>
          prev &&
          prev.phase === frame.phase &&
          prev.scoreHome === frame.scoreHome &&
          prev.scoreAway === frame.scoreAway &&
          prev.timeRemaining === nextSec &&
          prev.countdownInt === nextCountdown &&
          prev.overtime === Boolean(frame.overtime) &&
          prev.teamHome === nextHome &&
          prev.teamAway === nextAway
            ? prev
            : {
                phase: frame.phase,
                scoreHome: frame.scoreHome,
                scoreAway: frame.scoreAway,
                timeRemaining: nextSec,
                countdownInt: nextCountdown,
                overtime: Boolean(frame.overtime),
                teamHome: nextHome,
                teamAway: nextAway,
              },
        );
      },
      onLobbyUpdate: (snap) => {
        if (cancelled) return;
        if (snap.matchPhase) {
          setInlineSpecHud((prev) => (prev ? { ...prev, phase: snap.matchPhase } : prev));
        }
      },
      onStateChange: (st) => {
        if (cancelled) return;
        if (st === 'connected') setInlineSpecConn('connected');
        else if (st === 'disconnected') setInlineSpecConn('disconnected');
      },
    });

    let rafId = 0;
    let lastT = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
      lastT = now;
      const m = inlineSpecMatchRef.current;
      if (m && inlineSpecInterpRef.current.hasSnapshots()) {
        inlineSpecInterpRef.current.applyToMatch(m, now, {
          hideMissingSlots: true,
          applyColors: (match, slot, body, arm) => setRobotColors(match, slot, body, arm),
        });
        controller.syncState(m, dt);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      specClient.disconnect();
      controller.dispose();
      inlineSpecSceneRef.current = null;
      inlineSpecFrameRef.current = null;
    };
  }, [inlineSpectateTarget, isSumoPortal]);

  useEffect(() => {
    inlineSpecSceneRef.current?.setCameraMode(inlineSpecCamera);
  }, [inlineSpecCamera]);

  useEffect(() => {
    inlineSpecSceneRef.current?.setFlippedOverhead(inlineSpecFlipped);
  }, [inlineSpecFlipped]);

  useEffect(() => {
    const getFullscreenEl = (): Element | null => {
      const docAny = document as Document & { webkitFullscreenElement?: Element | null };
      return document.fullscreenElement ?? docAny.webkitFullscreenElement ?? null;
    };
    const onFsChange = () => {
      const fs = Boolean(getFullscreenEl());
      setDuelFullscreen(fs);
      (
        duelSceneRef.current as
          | (SoccerArenaSceneController & { setFocusMode?: (focused: boolean) => void })
          | null
      )?.setFocusMode?.(fs);
      window.setTimeout(() => duelSceneRef.current?.resize(), 60);
    };
    onFsChange();
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const handleToggleDuelGfx = () => {
    setDuelGfxQuality((prev) => {
      const next: GraphicsQuality = prev === 'high' ? 'fast' : 'high';
      setStoredGraphicsQuality(next);
      duelSceneRef.current?.setGraphicsQuality(next);
      inlineSpecSceneRef.current?.setGraphicsQuality(next);
      return next;
    });
  };

  const handleToggleDuelFullscreen = () => {
    // Fullscreen the outer portalRootRef (containing BOTH the 3D arena AND all modals:
    // YOU WIN / YOU LOSE, Cinematic Bracket Transition, Rankings & History, Settings, Spectate)
    // so fullscreen NEVER exits across match end -> bracket camera transition -> next room!
    const el = (portalRootRef.current ?? duelArenaWrapRef.current) as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!el) return;
    const docAny = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (document.fullscreenElement || docAny.webkitFullscreenElement) {
      if (document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      } else {
        void docAny.webkitExitFullscreen?.();
      }
    } else {
      if (el.requestFullscreen) {
        void el.requestFullscreen().catch(() => {});
      } else {
        void el.webkitRequestFullscreen?.();
      }
    }
  };

  const handleToggleDuelMute = () => {
    setDuelMuted((prev) => {
      const next = !prev;
      setSoundMuted(next);
      return next;
    });
  };

  // Automatically enforce Management's chosen Tournament Format & Rule — players NEVER pick 1v1/2v2/3v3 anymore!
  const autoEntered1v1Ref = useRef<boolean>(false);
  useEffect(() => {
    if (!isTournamentCreatedByMgmt) return;
    if (step === 'screen' || step === 'duel1v1') {
      if (selectedMode !== mgmtLockedMode && step !== 'screen') {
        setSelectedMode(mgmtLockedMode);
      }
      if (selectedRule !== mgmtLockedRule) {
        setSelectedRule(mgmtLockedRule);
      }
      return;
    }
    setSelectedMode(mgmtLockedMode);
    setSelectedRule(mgmtLockedRule);
    if (step === 'format' || step === 'rule') {
      if (tournamentState.activeSlotId) {
        joinedSlotIdRef.current = tournamentState.activeSlotId;
      }
      if (mgmtLockedMode === '2p-1v1') {
        if (!autoEntered1v1Ref.current) {
          autoEntered1v1Ref.current = true;
          prevMatchIdRef.current = null;
          start1v1InstantQrHost(tournamentState.targetScore);
        }
        setStep('duel1v1');
      } else {
        autoEntered1v1Ref.current = false;
        setStep('team');
      }
    }
  }, [
    isTournamentCreatedByMgmt,
    mgmtLockedMode,
    mgmtLockedRule,
    selectedMode,
    selectedRule,
    start1v1InstantQrHost,
    step,
    tournamentState.activeSlotId,
    tournamentState.targetScore,
  ]);

  const handleSelectFormat = (mode: GameMode) => {
    if (tournamentState.tournamentLocked) {
      setFormError('Tournament is locked by Management — players can no longer join.');
      return;
    }
    setSelectedMode(mode);
    setFormError('');
    setStep('rule');
  };

  const handleSelectRule = (rule: TournamentRule) => {
    if (tournamentState.tournamentLocked) {
      setFormError('Tournament is locked by Management — players can no longer join.');
      return;
    }
    setSelectedRule(rule);
    setFormError('');
    setKickedNotice(null);
    joinedDisconnectEpochRef.current = tournamentState.disconnectAllEpoch ?? 0;
    joinedSlotIdRef.current = tournamentState.activeSlotId ?? '';
    if (selectedMode === '2p-1v1') {
      // 1v1: NO Create/Join Team — immediately show the 1v1 QR code!
      prevMatchIdRef.current = null;
      start1v1InstantQrHost(ruleToTargetScore(rule, '2p-1v1'));
      setStep('duel1v1');
      return;
    }
    setStep('team');
  };

  const handleCreateTeam = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = teamNameInput.trim().toUpperCase().slice(0, 14);
    if (!cleaned) {
      setFormError('Please enter a Team Name first.');
      return;
    }
    // Check if team is ALREADY seated in the tournament (allows rejoining / connecting controllers even when tournament is started, locked, paused, or mid-game!)
    const alreadySeated =
      tournamentState.seedRooms.some(
        (r) =>
          r.homeClientId === portalClientIdRef.current ||
          r.awayClientId === portalClientIdRef.current ||
          (!isPlaceholderTeamName(r.homeTeam) && r.homeTeam.trim().toUpperCase() === cleaned) ||
          (!isPlaceholderTeamName(r.awayTeam) && r.awayTeam.trim().toUpperCase() === cleaned),
      ) ||
      tournamentState.bracket.some(
        (m) =>
          (!isPlaceholderTeamName(m.homeTeam) && m.homeTeam.trim().toUpperCase() === cleaned) ||
          (!isPlaceholderTeamName(m.awayTeam) && m.awayTeam.trim().toUpperCase() === cleaned),
      );

    if (tournamentState.tournamentLocked && !alreadySeated) {
      setFormError('Tournament is locked by Management — enter your existing team name to reconnect controllers.');
      return;
    }
    setFormError('');
    setKickedNotice(null);
    joinedDisconnectEpochRef.current = tournamentState.disconnectAllEpoch ?? 0;
    joinedSlotIdRef.current = tournamentState.activeSlotId ?? '';

    const lockedMode: GameMode = mgmtLockedMode;
    const targetScore: number | null =
      tournamentState.targetScore !== undefined
        ? tournamentState.targetScore
        : ruleToTargetScore(selectedRule, lockedMode);

    const canAutoCreateRoom =
      !tournamentState.tournamentLocked && !hasTournamentStartedOrProgressed(tournamentState);
    if (
      !alreadySeated &&
      openRoomSlotCount === 0 &&
      !(tournamentState.seedRooms.length > 0 && canAutoCreateRoom)
    ) {
      setFormError(
        tournamentState.seedRooms.length === 0
          ? 'No match rooms have been opened by Management yet. Please wait for Management to add rooms.'
          : 'All Management rooms are currently full. Ask Management to add a new room, or click Rejoin Existing Team if your team is already registered.',
      );
      return;
    }

    setSelectedMode(lockedMode);
    // Register into Management's existing room slots (allowAutoCreateRoom: false) & broadcast live
    if (!mgmtLinkedRef.current) {
      const reg = registerTournamentTeamToManagement({
        teamName: cleaned,
        mode: lockedMode,
        targetScore,
        clientId: portalClientIdRef.current,
        currentState: tournamentState,
        allowAutoCreateRoom: canAutoCreateRoom,
      });
      if (reg.fullOrNoRooms) {
        setFormError(
          'All Management rooms are currently full. Ask Management to add a new room.',
        );
        return;
      }
      setTournamentState(reg.state);
      startLocalTeamHost(cleaned, lockedMode, reg.opponentName, reg.assignedSide);
    } else {
      startLocalTeamHost(cleaned, lockedMode, 'TBD', 'home');
    }
    mgmtClientRef.current?.sendCommand({
      kind: 'register_team',
      teamName: cleaned,
      mode: lockedMode,
      targetScore,
      clientId: portalClientIdRef.current,
    });
    setActiveTeamName(cleaned);
    activeTeamNameRef.current = cleaned;
    savePortalTeamSession({
      teamName: cleaned,
      mode: selectedMode,
      rule: selectedRule,
      slotId: tournamentState.activeSlotId ?? '',
      disconnectAllEpoch: tournamentState.disconnectAllEpoch ?? 0,
      clientId: portalClientIdRef.current,
    });
    prevMatchIdRef.current = null;
    setStep('screen');
  };

  const handleRejoinTeam = useCallback(
    (entry: RejoinableTeamEntry) => {
      const resumedRule: TournamentRule = entry.targetScore === null ? 'deathmatch' : 'race7';
      let curState = latestTournamentStateRef.current;

      // If Management is closed or the current bracket doesn't contain this match (e.g. after browser reload),
      // hydrate the bracket & roomCodes from active tournament slots or eira_portal_rejoin_backup_v1!
      const hasMatchInCurrent = curState.bracket.some((bm) => bm.id === entry.matchId);
      if (!hasMatchInCurrent) {
        const backup = loadPortalRejoinBackup();
        const backupMatchesEntry =
          backup &&
          backup.bracket.some(
            (bm) =>
              bm.id === entry.matchId ||
              bm.homeTeam.trim().toUpperCase() === entry.teamName.trim().toUpperCase() ||
              bm.awayTeam.trim().toUpperCase() === entry.teamName.trim().toUpperCase(),
          );
        if (backupMatchesEntry && backup) {
          const restoredCodes: Record<string, string> = {
            ...(curState.roomCodesByMatchId ?? {}),
            ...(backup.roomCodesByMatchId ?? {}),
          };
          if (backup.roomCode && entry.matchId && !restoredCodes[entry.matchId]) {
            restoredCodes[entry.matchId] = backup.roomCode;
          }
          curState = {
            ...curState,
            bracket: backup.bracket,
            targetScore: entry.targetScore,
            activeSlotId: backup.slotId || curState.activeSlotId,
            roomCodesByMatchId: restoredCodes,
            tournamentStatus:
              curState.tournamentStatus === 'STANDBY' ? 'STARTED' : curState.tournamentStatus,
            tournamentCreated: true,
          };
          setTournamentState(curState);
        } else {
          try {
            const bundle = loadAllTournaments(curState);
            const matchingSlot = bundle.slots.find((slot) =>
              slot.bracket.some((bm) => bm.id === entry.matchId),
            );
            if (matchingSlot) {
              const restoredCodes: Record<string, string> = {
                ...(curState.roomCodesByMatchId ?? {}),
              };
              if (!restoredCodes[entry.matchId]) {
                restoredCodes[entry.matchId] = deriveFailoverRoomCode(entry.matchId, matchingSlot.id);
              }
              curState = {
                ...curState,
                seedRooms: matchingSlot.seedRooms,
                bracket: matchingSlot.bracket,
                targetScore: matchingSlot.targetScore,
                activeSlotId: matchingSlot.id,
                roomCodesByMatchId: restoredCodes,
                tournamentStatus: matchingSlot.tournamentStatus,
                tournamentCreated: true,
              };
              setTournamentState(curState);
            }
          } catch {
            // ignore storage errors
          }
        }
      }

      // Ensure a deterministic roomCode exists for this match if Management is offline so Failover Host can boot immediately!
      if (!mgmtLinkedRef.current && entry.matchId && !curState.roomCodesByMatchId?.[entry.matchId]) {
        const backup = loadPortalRejoinBackup();
        const fallbackCode =
          (backup?.matchId === entry.matchId && backup.roomCode) ||
          deriveFailoverRoomCode(entry.matchId, curState.activeSlotId || 'EIRA');
        curState = {
          ...curState,
          roomCodesByMatchId: {
            ...(curState.roomCodesByMatchId ?? {}),
            [entry.matchId]: fallbackCode,
          },
        };
        setTournamentState(curState);
      }

      const curEpoch = curState.disconnectAllEpoch ?? 0;
      const curSlotId = curState.activeSlotId ?? '';

      setKickedNotice(null);
      setFormError('');
      setRejoinModalOpen(false);
      setLeaveConfirmOpen(false);
      handedOffRoomKeysRef.current.clear();
      localDrivesBySlotRef.current = {};

      setSelectedMode(entry.mode);
      setSelectedRule(resumedRule);
      setActiveTeamName(entry.teamName);
      activeTeamNameRef.current = entry.teamName;
      joinedDisconnectEpochRef.current = curEpoch;
      joinedSlotIdRef.current = curSlotId;
      prevMatchIdRef.current = entry.matchId;
      for (const bm of curState.bracket) {
        if (bm.status === 'FINISHED' && !bm.isBye && bm.id !== entry.matchId) {
          shownOutcomeMatchIdsRef.current.add(bm.id);
          completedOutcomeMatchIdsRef.current.add(bm.id);
        }
      }
      autoResumedOnceRef.current = true;
      if (!mgmtLinkedRef.current) {
        failoverForceAutoRef.current = true;
      }

      savePortalTeamSession({
        teamName: entry.teamName,
        mode: entry.mode,
        rule: resumedRule,
        slotId: curSlotId,
        disconnectAllEpoch: curEpoch,
        clientId: portalClientIdRef.current,
      });

      // Reclaim seat IN-PLACE on Management without ever rebuilding the bracket (works even when LOCKED or STARTED!)
      if (!mgmtLinkedRef.current) {
        const res = reclaimTournamentTeamInManagement({
          teamName: entry.teamName,
          mode: entry.mode,
          clientId: portalClientIdRef.current,
          matchId: entry.matchId,
          currentState: curState,
        });
        if (res.matched) setTournamentState(res.state);
      }
      mgmtClientRef.current?.sendCommand({
        kind: 'reclaim_team',
        teamName: entry.teamName,
        mode: entry.mode,
        clientId: portalClientIdRef.current,
        matchId: entry.matchId,
      });

      if (entry.mode === '2p-1v1') {
        start1v1InstantQrHost(entry.targetScore, {
          preserveTeamName: entry.teamName,
          openArenaImmediately: true,
          side: entry.side,
        });
        setStep('duel1v1');
      } else {
        startLocalTeamHost(entry.teamName, entry.mode, entry.opponentName, entry.side);
        setStep('screen');
        const jumpStraightToArena =
          entry.status === 'LIVE' ||
          !mgmtLinkedRef.current ||
          curState.tournamentStatus === 'STARTED' ||
          curState.tournamentStatus === 'PAUSED';
        setTeamArenaOpen(jumpStraightToArena);
      }
    },
    [start1v1InstantQrHost, startLocalTeamHost],
  );

  const handleOpenExistingTeamScreen = (
    teamName: string,
    mode: GameMode,
    opponentName: string,
    side: 'home' | 'away',
  ) => {
    const matchFromList = rejoinableTeams.find(
      (t) => t.mode === mode && t.teamName.trim().toUpperCase() === teamName.trim().toUpperCase(),
    );
    if (matchFromList) {
      handleRejoinTeam(matchFromList);
      return;
    }
    setSelectedMode(mode);
    setActiveTeamName(teamName);
    activeTeamNameRef.current = teamName;
    joinedDisconnectEpochRef.current = tournamentState.disconnectAllEpoch ?? 0;
    joinedSlotIdRef.current = tournamentState.activeSlotId ?? '';
    savePortalTeamSession({
      teamName,
      mode,
      rule: selectedRule,
      slotId: tournamentState.activeSlotId ?? '',
      disconnectAllEpoch: tournamentState.disconnectAllEpoch ?? 0,
      clientId: portalClientIdRef.current,
    });
    mgmtClientRef.current?.sendCommand({
      kind: 'reclaim_team',
      teamName,
      mode,
      clientId: portalClientIdRef.current,
    });
    prevMatchIdRef.current = null;
    startLocalTeamHost(teamName, mode, opponentName, side);
    setStep('screen');
  };

  // Persist current portal step/format/rule across page reloads
  useEffect(() => {
    savePortalNav({ step, mode: selectedMode, rule: selectedRule });
  }, [step, selectedMode, selectedRule]);

  // Immediately boot QR host on reload when landing directly on 'screen' or 'duel1v1' from saved session/nav
  const initialBootedRef = useRef<boolean>(false);
  useEffect(() => {
    if (initialBootedRef.current) return;
    initialBootedRef.current = true;
    const saved = initialTeamSession.current;
    if (saved) {
      setActiveTeamName(saved.teamName);
      activeTeamNameRef.current = saved.teamName;
      joinedSlotIdRef.current = saved.slotId;
      joinedDisconnectEpochRef.current = saved.disconnectAllEpoch;
      if (saved.mode === '2p-1v1') {
        start1v1InstantQrHost(ruleToTargetScore(saved.rule, '2p-1v1'), {
          preserveTeamName: saved.teamName,
          openArenaImmediately: true,
        });
      } else {
        startLocalTeamHost(saved.teamName, saved.mode, 'TBD', 'home');
      }
      autoResumedOnceRef.current = true;
      return;
    }
    if (isSumoPortal || initialNav.current?.step === 'duel1v1') {
      const target =
        tournamentState.targetScore !== undefined
          ? tournamentState.targetScore
          : isSumoPortal
            ? 2
            : ruleToTargetScore(initialNav.current?.rule ?? 'race7', '2p-1v1');
      start1v1InstantQrHost(target);
    }
  }, [isSumoPortal, start1v1InstantQrHost, startLocalTeamHost, tournamentState.targetScore]);

  // Safety net: if step === 'duel1v1' ever has no active QR host (e.g. after a deleted tournament), immediately boot one!
  useEffect(() => {
    if (step !== 'duel1v1' || hostRef.current || failoverActiveRef.current || roomDeletedNotice) return;
    const target =
      tournamentState.targetScore !== undefined
        ? tournamentState.targetScore
        : isSumoPortal
          ? 2
          : ruleToTargetScore(selectedRule, '2p-1v1');
    start1v1InstantQrHost(target);
  }, [isSumoPortal, roomDeletedNotice, selectedRule, start1v1InstantQrHost, step, tournamentState.targetScore]);

  // Automatically return this PC to its live Team Screen if the team has NOT been deleted!
  const autoResumedOnceRef = useRef<boolean>(false);
  useEffect(() => {
    if (autoResumedOnceRef.current) return;
    if (step === 'screen' || step === 'duel1v1' || activeTeamName || kickedNotice) return;
    if (tournamentState.bracket.length === 0) return;

    const saved = loadPortalTeamSession();
    const myCid = portalClientIdRef.current;
    const curEpoch = tournamentState.disconnectAllEpoch ?? 0;
    const curSlotId = tournamentState.activeSlotId ?? '';

    // If saved session belongs to a deleted/reset tournament or different slot, clear it!
    if (saved) {
      const epochStale = curEpoch > 0 && curEpoch > saved.disconnectAllEpoch;
      const slotStale = Boolean(saved.slotId) && Boolean(curSlotId) && saved.slotId !== curSlotId;
      if (epochStale || slotStale) {
        clearPortalTeamSession();
        return;
      }
    }

    // Find this PC's live (non-deleted) match in the current bracket by clientId or saved team name
    const findMatchByTeam = () => {
      // 1. Exact clientId match across any active bracket match
      for (let i = tournamentState.bracket.length - 1; i >= 0; i--) {
        const m = tournamentState.bracket[i];
        if (m.isBye) continue;
        if (m.homeClientId && m.homeClientId === myCid && !isPlaceholderTeamName(m.homeTeam)) {
          return { match: m, side: 'home' as const, teamName: m.homeTeam };
        }
        if (m.awayClientId && m.awayClientId === myCid && !isPlaceholderTeamName(m.awayTeam)) {
          return { match: m, side: 'away' as const, teamName: m.awayTeam };
        }
      }
      // 2. Fallback to saved teamName + mode in localStorage (if not deleted from bracket)
      if (saved) {
        const target = saved.teamName.trim().toUpperCase();
        for (let i = tournamentState.bracket.length - 1; i >= 0; i--) {
          const m = tournamentState.bracket[i];
          if (m.isBye || m.mode !== saved.mode) continue;
          if (m.homeTeam.trim().toUpperCase() === target) {
            return { match: m, side: 'home' as const, teamName: m.homeTeam };
          }
          if (m.awayTeam.trim().toUpperCase() === target) {
            return { match: m, side: 'away' as const, teamName: m.awayTeam };
          }
        }
      }
      return null;
    };

    const found = findMatchByTeam();
    if (!found) {
      if (saved && mgmtStateSyncedRef.current) {
        clearPortalTeamSession();
      }
      return;
    }

    const { match, side, teamName } = found;
    // Skip auto-resume if this team was already eliminated in a finished match with no placement match left
    if (
      match.status === 'FINISHED' &&
      match.winner &&
      match.winner !== side &&
      !match.loserNextMatchId
    ) {
      clearPortalTeamSession();
      return;
    }

    autoResumedOnceRef.current = true;
    const resumedRule: TournamentRule = match.targetScore === null ? 'deathmatch' : 'race7';
    const opponentName = side === 'home' ? match.awayTeam : match.homeTeam;

    setSelectedMode(match.mode);
    setSelectedRule(resumedRule);
    setActiveTeamName(teamName);
    activeTeamNameRef.current = teamName;
    joinedDisconnectEpochRef.current = curEpoch;
    joinedSlotIdRef.current = curSlotId;
    prevMatchIdRef.current = match.id;
    for (const bm of tournamentState.bracket) {
      if (bm.status === 'FINISHED' && !bm.isBye && bm.id !== match.id) {
        shownOutcomeMatchIdsRef.current.add(bm.id);
        completedOutcomeMatchIdsRef.current.add(bm.id);
      }
    }
    savePortalTeamSession({
      teamName,
      mode: match.mode,
      rule: resumedRule,
      slotId: curSlotId,
      disconnectAllEpoch: curEpoch,
      clientId: myCid,
    });
    mgmtClientRef.current?.sendCommand({
      kind: 'reclaim_team',
      teamName,
      mode: match.mode,
      clientId: myCid,
      matchId: match.id,
    });

    if (match.mode === '2p-1v1') {
      start1v1InstantQrHost(match.targetScore, {
        preserveTeamName: teamName,
        openArenaImmediately: true,
        side,
      });
      setStep('duel1v1');
    } else {
      startLocalTeamHost(teamName, match.mode, opponentName, side);
      setStep('screen');
      if (
        match.status === 'LIVE' ||
        tournamentState.tournamentStatus === 'STARTED' ||
        tournamentState.tournamentStatus === 'PAUSED'
      ) {
        setTeamArenaOpen(true);
      }
    }
  }, [
    step,
    activeTeamName,
    kickedNotice,
    tournamentState,
    startLocalTeamHost,
    start1v1InstantQrHost,
  ]);

  const handleCopyJoinUrl = () => {
    if (!activeRoomCode) return;
    const activeMode = progress?.currentMatch?.mode ?? selectedMode;
    const side = progress?.mySide ?? 'home';
    const url = buildRoomJoinUrl(activeRoomCode, activeMode, {
      side,
      teamName: activeTeamName,
    });
    void navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleLeaveScreenOnly = () => {
    clearPortalTeamSession();
    clearPortalNav();
    handedOffRoomKeysRef.current.clear();
    localDrivesBySlotRef.current = {};
    destroyHost();
    setLeaveConfirmOpen(false);
    activeTeamNameRef.current = '';
    setActiveTeamName('');
    setDuelP1Name('');
    setDuelP1Team('');
    setDuelArenaOpen(false);
    setTeamArenaOpen(false);
    duelRegisteredRef.current = { p1: '' };
    setTeamNameInput('');
    setTeamTab('create');
    setStep(isSumoPortal ? 'duel1v1' : 'format');
  };

  const handleDeleteActiveTeam = () => {
    // NEVER unregister/delete an active team once the tournament has started, paused, finished, or progressed!
    if (tournamentProtected || !progress?.hasMoreFights) {
      handleLeaveScreenOnly();
      return;
    }
    if (activeTeamName) {
      if (!mgmtLinkedRef.current) {
        const updated = unregisterTournamentTeamFromManagement(activeTeamName, {
          clientId: portalClientIdRef.current,
        });
        setTournamentState(updated);
      }
      mgmtClientRef.current?.sendCommand({
        kind: 'unregister_team',
        teamName: activeTeamName,
        clientId: portalClientIdRef.current,
      });
    }
    clearPortalTeamSession();
    clearPortalNav();
    handedOffRoomKeysRef.current.clear();
    localDrivesBySlotRef.current = {};
    destroyHost();
    setLeaveConfirmOpen(false);
    activeTeamNameRef.current = '';
    setActiveTeamName('');
    setDuelP1Name('');
    setDuelP1Team('');
    setDuelArenaOpen(false);
    setTeamArenaOpen(false);
    duelRegisteredRef.current = { p1: '' };
    setTeamNameInput('');
    setTeamTab('create');
    setStep(selectedMode === '2p-1v1' ? 'rule' : 'team');
  };

  const handleJoinRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    onJoinRoomCode(cleaned);
  };

  // Filter rooms matching selected format & win rule for Step 3 Join/Create list
  const matchingRooms = tournamentState.seedRooms.filter(
    (r) =>
      r.mode === selectedMode &&
      (r.targetScore ?? defaultRaceTargetForMode(r.mode)) === selectedTargetScore,
  );

  // Slots owned by this team on Step 3
  const mySlots: PlayerSlot[] = useMemo(() => {
    const mode = progress?.currentMatch?.mode ?? selectedMode;
    const side = progress?.mySide ?? 'home';
    if (mode === '3v3-cpu') return side === 'home' ? ['p1', 'p2', 'p3'] : ['p4', 'p5', 'p6'];
    if (mode === '2v2-cpu') return side === 'home' ? ['p1', 'p2'] : ['p3', 'p4'];
    return side === 'home' ? ['p1'] : ['p2'];
  }, [progress?.currentMatch?.mode, progress?.mySide, selectedMode]);

  // Merge live Management room lobby state with local host status (works identically for 1v1, 2v2, and 3v3 — Home AND Away!)
  const activeModeForSlots: GameMode = progress?.currentMatch?.mode ?? selectedMode;
  const activeSideForSlots: 'home' | 'away' = progress?.mySide ?? 'home';

  // When failoverHosting is active, read authoritatively from failoverHostStatus (never empty local hostStatus or stale mgmtLobby!),
  // with a brief <2.2s handoff grace from failoverPreLobbyRef so Controllers: 1/1 Connected NEVER flickers red during cutover!
  const effectiveHostStatus = failoverHosting ? failoverHostStatus : hostStatus;

  const isSlotLinked = useCallback(
    (slot: PlayerSlot): boolean => {
      if (failoverHosting) {
        if (failoverHostStatus?.connectedSlots[slot]) return true;
        // Brief grace while phones silently re-join Failover Host or transfer off local hostRef
        const anyFailoverConnected = Boolean(
          failoverHostStatus && Object.values(failoverHostStatus.connectedSlots).some(Boolean),
        );
        if (!anyFailoverConnected && failoverHandoffGrace) {
          if (failoverPreLobbyRef.current?.slots[slot]?.connected) return true;
        }
        const localSlot = localFallbackSlotFor(slot, activeModeForSlots, activeSideForSlots);
        return Boolean(
          hostStatus?.connectedSlots[slot] ||
            (localSlot !== slot && hostStatus?.connectedSlots[localSlot]),
        );
      }
      const localSlot = localFallbackSlotFor(slot, activeModeForSlots, activeSideForSlots);
      return Boolean(
        mgmtLobby?.slots[slot]?.connected ||
          effectiveHostStatus?.connectedSlots[slot] ||
          (localSlot !== slot && effectiveHostStatus?.connectedSlots[localSlot]),
      );
    },
    [
      failoverHosting,
      failoverHostStatus,
      failoverHandoffGrace,
      mgmtLobby,
      hostStatus,
      effectiveHostStatus,
      activeModeForSlots,
      activeSideForSlots,
    ],
  );
  const isSlotReady = useCallback(
    (slot: PlayerSlot): boolean => {
      if (failoverHosting) {
        if (failoverHostStatus?.readySlots[slot]) return true;
        const anyFailoverConnected = Boolean(
          failoverHostStatus && Object.values(failoverHostStatus.connectedSlots).some(Boolean),
        );
        if (!anyFailoverConnected && failoverHandoffGrace && failoverPreLobbyRef.current?.slots[slot]?.ready) {
          return true;
        }
        return false;
      }
      const localSlot = localFallbackSlotFor(slot, activeModeForSlots, activeSideForSlots);
      return Boolean(
        mgmtLobby?.slots[slot]?.ready ||
          effectiveHostStatus?.readySlots[slot] ||
          (localSlot !== slot && effectiveHostStatus?.readySlots[localSlot]),
      );
    },
    [
      failoverHosting,
      failoverHostStatus,
      failoverHandoffGrace,
      mgmtLobby,
      effectiveHostStatus,
      activeModeForSlots,
      activeSideForSlots,
    ],
  );
  const getSlotPlayerName = useCallback(
    (slot: PlayerSlot): string => {
      if (failoverHosting) {
        const direct = failoverHostStatus?.profiles[slot]?.playerName?.trim();
        if (direct) return direct;
        if (failoverHandoffGrace) {
          const prevName = failoverPreLobbyRef.current?.slots[slot]?.playerName?.trim();
          if (prevName) return prevName;
        }
        const localSlot = localFallbackSlotFor(slot, activeModeForSlots, activeSideForSlots);
        return (
          hostStatus?.profiles[slot]?.playerName?.trim() ||
          (localSlot !== slot ? hostStatus?.profiles[localSlot]?.playerName?.trim() : '') ||
          ''
        );
      }
      const localSlot = localFallbackSlotFor(slot, activeModeForSlots, activeSideForSlots);
      return (
        mgmtLobby?.slots[slot]?.playerName?.trim() ||
        effectiveHostStatus?.profiles[slot]?.playerName?.trim() ||
        (localSlot !== slot ? effectiveHostStatus?.profiles[localSlot]?.playerName?.trim() : '') ||
        ''
      );
    },
    [
      failoverHosting,
      failoverHostStatus,
      failoverHandoffGrace,
      mgmtLobby,
      hostStatus,
      effectiveHostStatus,
      activeModeForSlots,
      activeSideForSlots,
    ],
  );

  const controllerSlotStatuses = useMemo(
    () =>
      mySlots.map((slot, idx) => ({
        slot,
        label: `P${idx + 1}`,
        connected: isSlotLinked(slot),
        ready: isSlotReady(slot),
        playerName: getSlotPlayerName(slot),
      })),
    [mySlots, isSlotLinked, isSlotReady, getSlotPlayerName],
  );

  const connectedCount = controllerSlotStatuses.filter((s) => s.connected).length;

  // Sync PC/Laptop screen mute state to connected Phone Controllers:
  // Phone stays SILENT when this PC screen is unmuted, and automatically plays audio when this PC screen is MUTED!
  useEffect(() => {
    const payload = duelMuted ? 'muted' : 'unmuted';
    const primarySlot = mySlots[0] ?? 'p1';
    if (mgmtSpecClientRef.current) {
      mgmtSpecClientRef.current.sendAction(primarySlot, 'screen_audio', payload);
    }
    if (failoverHostRef.current && duelMatchRef.current) {
      failoverHostRef.current.updateLobbyMeta(
        duelMatchRef.current.mode,
        failoverTeamNamesRef.current,
        duelMatchRef.current.phase,
        { screenMuted: duelMuted },
      );
    }
    if (hostRef.current) {
      hostRef.current.updateLobbyMeta(
        progress?.currentMatch?.mode ?? selectedMode,
        {
          home: activeTeamName || duelP1Team || 'HOME',
          away: progress?.opponentName || 'AWAY',
        },
        liveDuelPhase,
        { screenMuted: duelMuted },
      );
    }
  }, [
    duelMuted,
    activeRoomCode,
    failoverHosting,
    failoverHostStatus?.hostReady,
    connectedCount,
    mySlots,
    progress?.currentMatch?.mode,
    progress?.opponentName,
    selectedMode,
    activeTeamName,
    duelP1Team,
    liveDuelPhase,
  ]);

  // Track whether this team ever paired a controller in the current room/tournament and automatically
  // require reconnecting via Phone QR modal whenever a tournament controller disconnects or is missing.
  const hadControllerLinkedRef = useRef<boolean>(false);
  if (!isLiveArenaVisible) {
    hadControllerLinkedRef.current = false;
  } else if (connectedCount > 0) {
    hadControllerLinkedRef.current = true;
  }
  const [controllerReconnectQrOpen, setControllerReconnectQrOpen] = useState<boolean>(false);

  const shouldRequireControllerReconnectQr =
    isLiveArenaVisible &&
    mySlots.length > 0 &&
    connectedCount < mySlots.length &&
    Boolean(activeRoomCode) &&
    !vsOverlayData &&
    !pcOutcomeModal &&
    !podiumOpen &&
    !broadcast.isEndActive &&
    !broadcast.isIntroActive &&
    !duelSettingsOpen &&
    !bracketModalOpen &&
    !playerHistoryOpen &&
    !leaveConfirmOpen &&
    !kickedNotice &&
    !roomDeletedNotice &&
    tournamentState.tournamentStatus !== 'FINISHED' &&
    !progress?.isChampion &&
    !progress?.isEliminated &&
    progress?.currentMatch?.status !== 'FINISHED';

  useEffect(() => {
    if (!shouldRequireControllerReconnectQr) {
      setControllerReconnectQrOpen(false);
      return;
    }
    // 1.5s anti-flicker grace so normal next-room auto-transfers & Failover handoffs never flash QR
    const timer = window.setTimeout(() => {
      setControllerReconnectQrOpen(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [shouldRequireControllerReconnectQr]);

  // Automatically enter the Live 3D Arena on 2v2 & 3v3 once all team controllers link (or match starts)!
  useEffect(() => {
    if (step !== 'screen') {
      if (teamArenaOpen) setTeamArenaOpen(false);
      return;
    }
    const allLinked = mySlots.length > 0 && connectedCount >= mySlots.length;
    const matchRunning =
      liveDuelPhase === 'COUNTDOWN' ||
      liveDuelPhase === 'PLAYING' ||
      liveDuelPhase === 'PAUSED' ||
      progress?.currentMatch?.status === 'LIVE';
    if (!teamArenaOpen && (allLinked || matchRunning)) {
      setTeamArenaOpen(true);
    }
  }, [step, teamArenaOpen, connectedCount, mySlots.length, liveDuelPhase, progress?.currentMatch?.status]);
  const myConnectedNames = useMemo(
    () =>
      mySlots
        .filter((s) => isSlotLinked(s))
        .map((s) => getSlotPlayerName(s).toUpperCase().slice(0, 12) || `PLAYER ${s.slice(1)}`),
    [mySlots, isSlotLinked, getSlotPlayerName],
  );
  const lastSyncedPlayersSigRef = useRef<string>('');

  // When phones connect on 2v2 / 3v3 (either directly on Management or local host), sync their Player Names into the bracket!
  // Only sync while tournament is in STANDBY — once STARTED/PAUSED/FINISHED, Management owns live player rosters directly!
  useEffect(() => {
    if (step !== 'screen' || !activeTeamName) return;
    if (selectedMode !== '2v2-cpu' && selectedMode !== '3v3-cpu') return;
    if (
      tournamentState.tournamentStatus === 'STARTED' ||
      tournamentState.tournamentStatus === 'PAUSED' ||
      tournamentState.tournamentStatus === 'FINISHED'
    ) {
      return;
    }
    const sig = `${activeTeamName}|${myConnectedNames.join(',')}`;
    if (sig === lastSyncedPlayersSigRef.current || myConnectedNames.length === 0) return;
    lastSyncedPlayersSigRef.current = sig;
    if (!mgmtLinkedRef.current) {
      const updated = syncTeamPlayersAndRandomEnemy({
        teamName: activeTeamName,
        mode: selectedMode,
        targetScore: ruleToTargetScore(selectedRule, selectedMode),
        playerNames: myConnectedNames,
      });
      setTournamentState(updated);
    }
    mgmtClientRef.current?.sendCommand({
      kind: 'sync_players',
      teamName: activeTeamName,
      mode: selectedMode,
      targetScore: ruleToTargetScore(selectedRule, selectedMode),
      playerNames: myConnectedNames,
      clientId: portalClientIdRef.current,
    });
  }, [
    step,
    activeTeamName,
    myConnectedNames,
    selectedMode,
    selectedRule,
    tournamentState.tournamentStatus,
  ]);

  // Build deduplicated list of registered teams + their player names (shown on Live Bracket — no enemy reveal!)
  const formatTeamRoster = useMemo(() => {
    const entries: { teamName: string; players: string[]; isMine: boolean }[] = [];
    const seen = new Set<string>();
    const myKey = activeTeamName.trim().toUpperCase();
    const add = (name: string, players?: string[]) => {
      const key = name.trim().toUpperCase();
      if (!key || isPlaceholderTeamName(key) || seen.has(key)) return;
      seen.add(key);
      const isMine = key === myKey;
      const mergedPlayers =
        isMine && myConnectedNames.length > 0
          ? myConnectedNames
          : players && players.length > 0
            ? players
            : [];
      entries.push({
        teamName: name,
        players: mergedPlayers,
        isMine,
      });
    };
    for (const r of matchingRooms) {
      add(r.homeTeam, r.homePlayers);
      add(r.awayTeam, r.awayPlayers);
    }
    return entries;
  }, [matchingRooms, activeTeamName, myConnectedNames]);

  return (
    <div
      ref={portalRootRef}
      className={`flex flex-col bg-[#060d19] text-slate-100 ${
        duelFullscreen || step === 'screen' || (step === 'duel1v1' && duelArenaOpen)
          ? 'h-[100dvh] overflow-hidden'
          : 'min-h-[100dvh]'
      }`}
    >
      {/* Top Navigation Bar (Hidden while fullscreen so the arena fills 100dvh while modals still render ON TOP!) */}
      {!duelFullscreen && (
      <header className="sticky top-0 z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/90 px-4 py-2">
        {(() => {
          const isOnActiveTeamScreen =
            step === 'screen' || (step === 'duel1v1' && Boolean(activeTeamName));
          const leaveLocked =
            tournamentProtected && isOnActiveTeamScreen && Boolean(progress?.hasMoreFights);
          if (leaveLocked) {
            return (
              <button
                type="button"
                onClick={() => setLeaveConfirmOpen(true)}
                title="Tournament is active — click to view safe exit options (your team will NOT be deleted)"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 font-mono text-xs font-extrabold text-amber-200 transition-colors hover:bg-amber-500/25"
              >
                <Lock className="h-3.5 w-3.5 text-amber-400" />
                In Tournament · Leave Screen
              </button>
            );
          }
          return (
            <button
              type="button"
              onClick={() => {
                if (isOnActiveTeamScreen) {
                  setLeaveConfirmOpen(true);
                } else {
                  autoEntered1v1Ref.current = false;
                  clearPortalNav();
                  destroyHost();
                  onBack();
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {isOnActiveTeamScreen
                ? !progress?.hasMoreFights
                  ? 'Leave Tournament'
                  : 'Back / Leave Team'
                : 'Back to Roles'}
            </button>
          );
        })()}

        <div className="flex flex-wrap items-center gap-2">
          <img
            src={`${import.meta.env.BASE_URL}erovoutika-header-logo.png`}
            alt="Erovoutika"
            className="hidden h-7 w-auto shrink-0 object-contain sm:block sm:h-8"
          />
          <Trophy className="h-4 w-4 text-[#F05A1A]" />
          <span className="font-display text-sm font-extrabold tracking-tight text-white">
            {tournamentState.eventMeta?.eventName || 'Tournament 1'}
          </span>
          <span className="hidden items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 md:inline-flex">
            <Calendar className="h-3 w-3 text-amber-400" />
            {formatEventDate(
              tournamentState.eventMeta?.eventDate ?? getDefaultTournamentEventMeta().eventDate,
            )}{' '}
            ·{' '}
            {formatScheduleWindow(
              tournamentState.eventMeta?.startTime ?? '09:00',
              tournamentState.eventMeta?.endTime ?? '11:00',
            )}
          </span>
          {tournamentState.tournamentLocked && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/60 bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-rose-200">
              <Lock className="h-3 w-3 text-rose-400" />
              Locked
            </span>
          )}
          {step !== 'format' && (
            <span className="rounded-full border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-sky-300">
              {formatLabel(selectedMode)}
            </span>
          )}
          {(step === 'team' || step === 'screen' || step === 'duel1v1') && (
            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-300">
              {selectedTargetScore === null
                ? 'Deathmatch 3:00'
                : isSumoPortal
                  ? `First to ${selectedTargetScore}`
                  : `Race to ${selectedTargetScore}`}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full border border-[#F05A1A]/40 bg-[#F05A1A]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#F05A1A]">
            <Monitor className="h-3 w-3" />
            PC Exclusive
          </span>
          {failoverHosting ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
              <Wifi className="h-3 w-3" />
              Failover Live Host
            </span>
          ) : mgmtLinked && mgmtHostOnline ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
              <Wifi className="h-3 w-3" />
              Management Online
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-300">
              <Wifi className="h-3 w-3 animate-pulse" />
              {mgmtLinked ? 'Management Offline' : 'Connecting to Management…'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(step === 'format' ||
            step === 'rule' ||
            step === 'team' ||
            (step === 'duel1v1' && !duelArenaOpen)) &&
            (rejoinableTeams.length > 0 || tournamentState.tournamentLocked || tournamentProtected) && (
              <button
                type="button"
                onClick={() => {
                  setRejoinFormatFilter('all');
                  setRejoinModalOpen(true);
                }}
                title="Rejoin an existing registered team or live match across 1v1, 2v2, or 3v3"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3 py-1.5 font-mono text-xs font-extrabold text-emerald-200 transition-colors hover:bg-emerald-500/25"
              >
                <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />
                <span>
                  Rejoin Team{rejoinableTeams.length > 0 ? ` (${rejoinableTeams.length})` : ''}
                </span>
              </button>
            )}
          <button
            type="button"
            onClick={() => setPlayerHistoryOpen(true)}
            title="View your personally played tournaments and export results"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#06B6D4]/45 bg-[#06B6D4]/12 px-3 py-1.5 font-mono text-xs font-bold text-[#67e8f9] transition-colors hover:border-[#06B6D4]/75 hover:bg-[#06B6D4]/22"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span>My History</span>
          </button>
          <button
            type="button"
            onClick={() => setBracketModalOpen(true)}
            title="View live tournament bracket, standings, previous tournaments, and 3D spectate"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-500/15 px-3 py-1.5 font-mono text-xs font-bold text-sky-300 transition-colors hover:bg-sky-500/25"
          >
            <Trophy className="h-3.5 w-3.5" />
            Open Bracket
          </button>
        </div>
      </header>
      )}

      {/* Disconnected by Management (Tournament Deleted / Canceled / Reset) Banner */}
      {kickedNotice && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-400/45 bg-amber-950/65 px-4 py-2.5 font-mono text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
            <span>{kickedNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setKickedNotice(null)}
            className="cursor-pointer rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-extrabold text-amber-200 hover:bg-amber-500/25"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tournament Locked Banner (keeps Rejoin Existing Team + Open Bracket & Spectate accessible) */}
      {tournamentState.tournamentLocked &&
        (step === 'format' ||
          step === 'rule' ||
          step === 'team' ||
          (step === 'duel1v1' && !duelArenaOpen)) && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rose-500/40 bg-rose-950/55 px-4 py-2 font-mono text-xs text-rose-100">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-rose-400" />
              <span>
                <strong className="font-extrabold uppercase tracking-wider text-rose-200">
                  Tournament Locked — New Registration Closed.
                </strong>{' '}
                Already-registered teams can still rejoin their live match or switch PCs.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRejoinFormatFilter('all');
                  setRejoinModalOpen(true);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Rejoin Existing Team / Match
                {rejoinableTeams.length > 0 ? ` (${rejoinableTeams.length})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setBracketModalOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-[11px] font-extrabold text-sky-200 hover:bg-sky-500/30"
              >
                <Eye className="h-3.5 w-3.5" />
                Open Bracket &amp; Spectate
              </button>
            </div>
          </div>
        )}

      {/* ==================================================================== */}
      {/* WAITING FOR MANAGEMENT (No tournament created yet!)                  */}
      {/* ==================================================================== */}
      {!isTournamentCreatedByMgmt && step !== 'screen' && (
        <main className="mx-auto my-auto flex w-full max-w-lg flex-col items-center gap-5 px-4 py-12 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
            <Trophy className="h-8 w-8" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
              Waiting for Management
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              No active tournament has been created yet. Once Management creates a tournament and selects its format (1v1, 2v2, or 3v3), this screen will open automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              clearPortalNav();
              destroyHost();
              onBack();
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Choose Role
          </button>
        </main>
      )}

      {/* ==================================================================== */}
      {/* STEP 1 & 2 BYPASSED — FORMAT & RULE ARE SET BY MANAGEMENT            */}
      {/* ==================================================================== */}
      {false && step === 'format' && (
        <main className="mx-auto my-auto flex w-full max-w-4xl flex-col items-center gap-6 px-4 py-8 text-center">
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#F05A1A]">
              Step 1 of 4 · Match Format
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Select Tournament Format
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Choose <strong className="text-white">1v1</strong>,{' '}
              <strong className="text-white">2v2</strong>, or{' '}
              <strong className="text-white">3v3</strong> first — each team gets their own dedicated
              PC screen that automatically transfers to the next round on every win.
            </p>
          </div>

          {/* Prominent Rejoin Existing Team / Match Bar (Always accessible — even when LOCKED or STARTED!) */}
          <section className="flex w-full flex-col gap-3 rounded-2xl border border-emerald-400/45 bg-slate-900/95 p-4 text-left shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
                  <RotateCcw className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-display text-sm font-extrabold text-white sm:text-base">
                    Rejoin Existing Team / Match
                  </h2>
                  <p className="font-mono text-[11px] text-slate-400">
                    Closed the tab, clicked Back, rebooted, or switched PCs? Reclaim your live team
                    screen &amp; QR instantly.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRejoinFormatFilter('all');
                  setRejoinModalOpen(true);
                }}
                className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 font-mono text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>
                  {rejoinableTeams.length > 0
                    ? `Rejoin Existing Team (${rejoinableTeams.length})`
                    : 'Rejoin Existing Team / Match'}
                </span>
              </button>
            </div>

            {rejoinableTeams.length > 0 && (
              <div className="grid grid-cols-1 gap-2 border-t border-slate-800 pt-3 sm:grid-cols-2 lg:grid-cols-3">
                {rejoinableTeams.slice(0, 6).map((entry) => {
                  const fmtBadge =
                    entry.mode === '3v3-cpu'
                      ? 'border-[#F05A1A]/50 bg-[#F05A1A]/15 text-[#F05A1A]'
                      : entry.mode === '2v2-cpu'
                        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-sky-400/50 bg-sky-500/15 text-sky-300';
                  return (
                    <button
                      key={`step1-rejoin-${entry.mode}-${entry.teamName}`}
                      type="button"
                      onClick={() => handleRejoinTeam(entry)}
                      className="flex cursor-pointer flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-950/90 p-3 text-left transition-colors hover:border-emerald-400/65 hover:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-display text-sm font-extrabold text-white">
                          {entry.teamName}
                        </span>
                        <span
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-extrabold uppercase ${fmtBadge}`}
                        >
                          {formatLabel(entry.mode)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                        <span className="truncate text-slate-400">
                          {entry.roomLabel} · {entry.roundTitle}
                        </span>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-extrabold uppercase ${
                            entry.status === 'LIVE'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : entry.waitingForOpponent
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {entry.status === 'LIVE' && (
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                          )}
                          {entry.status === 'LIVE'
                            ? `LIVE ${entry.scoreHome}-${entry.scoreAway}`
                            : entry.waitingForOpponent
                              ? 'WAITING'
                              : 'READY'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-3">
            {/* 1v1 */}
            <button
              type="button"
              onClick={() => handleSelectFormat('2p-1v1')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-sky-400/50 bg-slate-900/90 p-6 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-sky-400 hover:bg-sky-500/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-500/20 text-sky-400 transition-transform group-hover:scale-110">
                <Users className="h-8 w-8" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white">1v1</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                1 Robot per Team · 1 Mobile Phone Controller per Team Screen. Fast head-to-head
                elimination bracket.
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-sky-500 px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-slate-950">
                Select 1v1 <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>

            {/* 2v2 */}
            <button
              type="button"
              onClick={() => handleSelectFormat('2v2-cpu')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-emerald-400/50 bg-slate-900/90 p-6 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-emerald-400 hover:bg-emerald-500/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 transition-transform group-hover:scale-110">
                <Swords className="h-8 w-8" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white">2v2</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                2 Robots per Team · Up to 2 Mobile Phone Controllers per Team Screen (Striker +
                Defender).
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-slate-950">
                Select 2v2 <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>

            {/* 3v3 */}
            <button
              type="button"
              onClick={() => handleSelectFormat('3v3-cpu')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-[#F05A1A]/50 bg-slate-900/90 p-6 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-[#F05A1A] hover:bg-[#F05A1A]/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F05A1A]/20 text-[#F05A1A] transition-transform group-hover:scale-110">
                <Trophy className="h-8 w-8" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white">3v3</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                3 Robots per Team · Up to 3 Mobile Phone Controllers per Team Screen (Striker, Wing
                &amp; Defender).
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#F05A1A] px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-white">
                Select 3v3 <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>
        </main>
      )}

      {/* ==================================================================== */}
      {/* STEP 2 BYPASSED — RULE IS SET BY MANAGEMENT                          */}
      {/* ==================================================================== */}
      {false && step === 'rule' && (
        <main className="mx-auto my-auto flex w-full max-w-3xl flex-col items-center gap-6 px-4 py-10 text-center">
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#F05A1A]">
              Step 2 of 4 · {formatLabel(selectedMode)} Match Rule
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Select Tournament Mode
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Choose official{' '}
              <strong className="text-white">
                Race to {defaultRaceTargetForMode(selectedMode)}
              </strong>{' '}
              or <strong className="text-white">Team Deathmatch</strong> for your{' '}
              <strong className="text-sky-300">{formatLabel(selectedMode)}</strong> tournament.
            </p>
          </div>

          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
            {/* FORMAT-SPECIFIC RACE TARGET (1v1: 7, 2v2: 11, 3v3: 15) */}
            <button
              type="button"
              onClick={() => handleSelectRule('race7')}
              title={`First team to score ${defaultRaceTargetForMode(selectedMode)} goals wins`}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-amber-400/55 bg-slate-900/90 p-7 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-amber-400 hover:bg-amber-500/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-400 transition-transform group-hover:scale-110">
                <Trophy className="h-8 w-8" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white">
                Race to {defaultRaceTargetForMode(selectedMode)}
              </h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                First team to score{' '}
                <strong className="text-amber-300">
                  {defaultRaceTargetForMode(selectedMode)} goals
                </strong>{' '}
                wins the match and automatically advances to the next round.
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-slate-950">
                Select Race to {defaultRaceTargetForMode(selectedMode)}{' '}
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>

            {/* TEAM DEATHMATCH */}
            <button
              type="button"
              onClick={() => handleSelectRule('deathmatch')}
              className="group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-[#F05A1A]/55 bg-slate-900/90 p-7 text-center shadow-2xl transition-all hover:scale-[1.02] hover:border-[#F05A1A] hover:bg-[#F05A1A]/10 active:scale-[0.98]"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F05A1A]/20 text-[#F05A1A] transition-transform group-hover:scale-110">
                <Swords className="h-8 w-8" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white">Team Deathmatch</h2>
              <p className="flex-1 text-xs leading-relaxed text-slate-300">
                Full <strong className="text-[#F05A1A]">3:00 timed battle</strong> — highest score
                when the clock hits zero wins (Golden Goal overtime if tied).
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#F05A1A] px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-white">
                Select Deathmatch <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>
        </main>
      )}

      {/* ==================================================================== */}
      {/* CREATE OR JOIN YOUR TEAM SCREEN (LOCKED TO MANAGEMENT FORMAT & RULE) */}
      {/* ==================================================================== */}
      {isTournamentCreatedByMgmt && step === 'team' && (
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#F05A1A]">
                {formatLabel(selectedMode)} · {ruleLabel(selectedRule, selectedMode)} · Set by Management
              </p>
              <h1 className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-white">
                Create or Join Your {formatLabel(selectedMode)} Team Screen
              </h1>
              <p className="mt-0.5 text-xs text-slate-400">
                Each team gets their own dedicated PC screen ({phonesPerTeam(selectedMode)} phone
                {phonesPerTeam(selectedMode) === 1 ? '' : 's'} per team).{' '}
                <strong className={openRoomSlotCount > 0 ? 'text-emerald-300' : 'text-amber-300'}>
                  {openRoomSlotCount > 0
                    ? `${openRoomSlotCount} open team ${openRoomSlotCount === 1 ? 'seat' : 'seats'} available in Management rooms.`
                    : !tournamentState.tournamentLocked &&
                        !hasTournamentStartedOrProgressed(tournamentState)
                      ? 'All current rooms are full — joining will automatically open a new match room.'
                      : 'All current rooms are full — ask Management to add a room or rejoin an existing team.'}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRejoinFormatFilter('all');
                  setRejoinModalOpen(true);
                }}
                title="Rejoin any existing active team across 1v1, 2v2, or 3v3"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-400/55 bg-emerald-500/15 px-3.5 py-2.5 font-mono text-xs font-extrabold text-emerald-200 transition-colors hover:bg-emerald-500/25"
              >
                <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />
                Rejoin Existing Team{rejoinableTeams.length > 0 ? ` (${rejoinableTeams.length})` : ''}
              </button>

              <div className="flex rounded-xl border border-slate-700 bg-slate-900 p-1 font-mono text-xs">
                <button
                  type="button"
                  onClick={() => setTeamTab('create')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 font-bold transition-colors ${
                    teamTab === 'create'
                      ? 'bg-[#F05A1A] text-white shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Team
                </button>
                <button
                  type="button"
                  onClick={() => setTeamTab('join')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 font-bold transition-colors ${
                    teamTab === 'join'
                      ? 'bg-sky-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Join Team
                </button>
              </div>
            </div>
          </div>

          {teamTab === 'create' ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form
                onSubmit={handleCreateTeam}
                className="flex flex-col gap-4 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 shadow-2xl lg:col-span-7"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-[#F05A1A]" />
                    <h2 className="font-display text-lg font-extrabold text-white">
                      Create {formatLabel(selectedMode)} Team
                    </h2>
                  </div>
                  <span className="rounded-full bg-[#F05A1A]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#F05A1A]">
                    {phonesPerTeam(selectedMode)} Phone
                    {phonesPerTeam(selectedMode) === 1 ? '' : 's'} / Team
                  </span>
                </div>

                {/* Team Name */}
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="tournament-team-name"
                    className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-300"
                  >
                    Team / Group Name
                  </label>
                  <input
                    id="tournament-team-name"
                    type="text"
                    value={teamNameInput}
                    onChange={(e) => {
                      setTeamNameInput(e.target.value.slice(0, 14));
                      if (formError) setFormError('');
                    }}
                    placeholder="e.g. EIRA STRIKERS"
                    maxLength={14}
                    autoFocus
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm font-bold uppercase text-white placeholder:text-slate-500 focus:border-[#F05A1A] focus:outline-none"
                  />
                  {formError && (
                    <p className="font-mono text-[11px] text-rose-400">{formError}</p>
                  )}
                </div>

                {/* Locked Tournament Rule Summary (no custom race-to input on Tournament!) */}
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 font-mono text-xs">
                  <span className="text-slate-400">Tournament Rule</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase ${
                      selectedRule === 'race7'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-[#F05A1A]/20 text-[#F05A1A]'
                    }`}
                  >
                    {formatLabel(selectedMode)} · {ruleLabel(selectedRule, selectedMode)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={Boolean(tournamentState.tournamentLocked)}
                  className={`mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 font-display text-sm font-extrabold shadow-lg transition-transform ${
                    tournamentState.tournamentLocked
                      ? 'cursor-not-allowed bg-slate-800 text-slate-500'
                      : 'cursor-pointer bg-emerald-500 text-slate-950 hover:bg-emerald-400 active:scale-[0.99]'
                  }`}
                >
                  {tournamentState.tournamentLocked ? (
                    <>
                      <Lock className="h-4 w-4" />
                      Tournament Locked — Joining Closed
                    </>
                  ) : (
                    <>
                      <QrCode className="h-4 w-4" />
                      Create Team &amp; Open Team Screen
                    </>
                  )}
                </button>
              </form>

              {/* Right Preview: Live Bracket Teams & Players (No enemy reveal before match!) */}
              <aside className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Live {formatLabel(selectedMode)} Teams
                  </span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                    {formatTeamRoster.length} Team{formatTeamRoster.length === 1 ? '' : 's'}
                  </span>
                </div>

                {formatTeamRoster.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-center font-mono text-[11px] text-slate-400">
                    No {formatLabel(selectedMode)} teams yet — create the first team to join the{' '}
                    {formatLabel(selectedMode)} bracket!
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {formatTeamRoster.map((entry) => {
                      const entryRoom = matchingRooms.find(
                        (r) =>
                          r.homeTeam.trim().toUpperCase() === entry.teamName.trim().toUpperCase() ||
                          r.awayTeam.trim().toUpperCase() === entry.teamName.trim().toUpperCase(),
                      );
                      const entrySide: 'home' | 'away' =
                        entryRoom &&
                        entryRoom.awayTeam.trim().toUpperCase() ===
                          entry.teamName.trim().toUpperCase()
                          ? 'away'
                          : 'home';
                      const entryOpp = entryRoom
                        ? entrySide === 'home'
                          ? entryRoom.awayTeam
                          : entryRoom.homeTeam
                        : 'TBD';
                      return (
                        <div
                          key={entry.teamName}
                          className="flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-bold text-white">{entry.teamName}</span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="rounded bg-[#F05A1A]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#F05A1A]">
                                {formatLabel(selectedMode)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenExistingTeamScreen(
                                    entry.teamName,
                                    selectedMode,
                                    entryOpp,
                                    entrySide,
                                  )
                                }
                                title={`Reopen ${entry.teamName}'s Team Screen & Phone QR`}
                                className="cursor-pointer rounded-md border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300 transition-colors hover:bg-emerald-500/25"
                              >
                                Open Screen
                              </button>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1 text-[10px]">
                            {entry.players.length > 0 ? (
                              entry.players.map((pName, idx) => (
                                <span
                                  key={`${entry.teamName}-p-${idx}`}
                                  className="rounded bg-sky-500/15 px-1.5 py-0.5 font-bold text-sky-200"
                                >
                                  {pName}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-500">Phone players pending…</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="mt-auto rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 font-mono text-[10.5px] leading-relaxed text-emerald-200">
                  Enemies are chosen <strong>randomly</strong> when phones connect — matchups stay
                  hidden until match start!
                </p>
              </aside>
            </div>
          ) : (
            /* JOIN TEAM TAB */
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form
                onSubmit={handleJoinRoomSubmit}
                className="flex flex-col gap-3.5 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 shadow-2xl lg:col-span-5"
              >
                <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5">
                  <Gamepad2 className="h-5 w-5 text-sky-400" />
                  <h2 className="font-display text-lg font-extrabold text-white">
                    Join by Room Code
                  </h2>
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  Have a 4-character Room Code from Management? Enter it to jump directly into the
                  room.
                </p>
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) =>
                    setJoinCodeInput(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6),
                    )
                  }
                  placeholder="ROOM CODE (e.g. WJ3U)"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center font-mono text-base font-extrabold tracking-[0.2em] text-white placeholder:tracking-normal placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-sky-500 py-3 font-display text-sm font-extrabold text-slate-950 hover:bg-sky-400"
                >
                  <Gamepad2 className="h-4 w-4" />
                  {joinCodeInput.trim()
                    ? `Join Room ${joinCodeInput.trim()}`
                    : 'Open Player Join Screen'}
                </button>
              </form>

              <div className="flex flex-col gap-3 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 lg:col-span-7">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <span className="font-display text-base font-extrabold text-white">
                    {formatLabel(selectedMode)} Registered Teams
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    {matchingRooms.length} Room{matchingRooms.length === 1 ? '' : 's'}
                  </span>
                </div>

                {matchingRooms.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-700 p-6 text-center">
                    <p className="font-mono text-xs text-slate-400">
                      No {formatLabel(selectedMode)} teams registered yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTeamTab('create')}
                      className="cursor-pointer rounded-lg bg-[#F05A1A] px-3.5 py-1.5 font-mono text-xs font-bold text-white hover:bg-[#F05A1A]/90"
                    >
                      + Create First {formatLabel(selectedMode)} Team
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {matchingRooms.map((r) => {
                      const homeReal = !isPlaceholderTeamName(r.homeTeam);
                      const awayReal = !isPlaceholderTeamName(r.awayTeam);
                      return (
                        <div
                          key={r.roomId}
                          className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/85 p-3"
                        >
                          <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                            <span className="font-bold text-sky-300">
                              Room {r.roomId} · {formatLabel(r.mode)}
                            </span>
                            <span>
                              {r.targetScore === null ? 'Deathmatch 3:00' : `First to ${r.targetScore ?? 5}`}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenExistingTeamScreen(r.homeTeam, r.mode, r.awayTeam, 'home')
                              }
                              className="flex cursor-pointer items-center justify-between rounded-lg border border-sky-400/35 bg-sky-500/10 px-3 py-2 text-left font-mono text-xs hover:bg-sky-500/20"
                            >
                              <span className="truncate font-bold text-white">{r.homeTeam}</span>
                              <span className="shrink-0 text-[10px] font-bold text-sky-300">
                                {homeReal ? 'Open Screen →' : 'Join Slot →'}
                              </span>
                            </button>

                            {awayReal ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenExistingTeamScreen(r.awayTeam, r.mode, r.homeTeam, 'away')
                                }
                                className="flex cursor-pointer items-center justify-between rounded-lg border border-[#F05A1A]/35 bg-[#F05A1A]/10 px-3 py-2 text-left font-mono text-xs hover:bg-[#F05A1A]/20"
                              >
                                <span className="truncate font-bold text-white">{r.awayTeam}</span>
                                <span className="shrink-0 text-[10px] font-bold text-[#F05A1A]">
                                  Open Screen →
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setTeamTab('create')}
                                className="flex cursor-pointer items-center justify-between rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-left font-mono text-xs hover:bg-emerald-500/20"
                              >
                                <span className="font-bold text-amber-300">TBD (Open Slot)</span>
                                <span className="shrink-0 text-[10px] font-bold text-emerald-300">
                                  + Create Opponent
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      )}

      {/* ==================================================================== */}
      {/* 1v1 INSTANT-QR -> CLEAN QR ONLY -> OPENS LIVE 3D WAITING ARENA!      */}
      {/* ==================================================================== */}
      {step === 'duel1v1' && !duelArenaOpen && (
        <main className="mx-auto my-auto flex w-full max-w-md flex-col items-center justify-center px-4 py-4 md:max-w-[780px] md:py-5">
          {kickedNotice && !roomDeletedNotice && (
            <div className="mb-3 flex w-full items-center justify-between gap-3 rounded-2xl border border-rose-500/45 bg-rose-950/75 px-4 py-3 font-mono text-xs text-rose-100">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-300" />
                <span>{kickedNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setKickedNotice(null)}
                className="shrink-0 cursor-pointer rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[10px] font-extrabold text-rose-200 hover:bg-rose-500/25"
              >
                Dismiss
              </button>
            </div>
          )}
          <div className="grid w-full grid-cols-1 items-center gap-5 rounded-3xl border border-[#F05A1A]/50 bg-slate-900/95 p-5 shadow-2xl md:grid-cols-[auto_minmax(0,1fr)] md:gap-7 md:p-7">
            {/* Left Column (PC / Landscape Tablet): Large QR Code + Room Code & Live Badge */}
            <div className="flex flex-col items-center gap-3">
              <div className="rounded-2xl bg-white p-3.5 shadow-xl">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Scan QR on phone to connect 1v1 controller"
                    className="h-52 w-52 md:h-56 md:w-56"
                  />
                ) : (
                  <div className="h-52 w-52 animate-pulse rounded-xl bg-slate-200 md:h-56 md:w-56" />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-xs">
                <span className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-bold text-white">
                  CODE: <span className="text-[#F05A1A]">{activeRoomCode || '----'}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                    managementRoomCode || hostStatus?.hostReady
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  <Wifi className="h-3.5 w-3.5" />
                  {managementRoomCode
                    ? 'LINKED TO MANAGEMENT'
                    : hostStatus?.hostReady
                      ? 'QR LIVE'
                      : 'CONNECTING…'}
                </span>
              </div>
            </div>

            {/* Right Column (PC / Landscape Tablet): Heading, Status & Action Buttons */}
            <div className="flex min-w-0 flex-col items-center gap-3.5 text-center md:items-start md:text-left">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-500/15 px-3 py-1 font-mono text-[10.5px] font-bold uppercase text-sky-300">
                <QrCode className="h-3.5 w-3.5" />
                1v1 ·{' '}
                {selectedTargetScore === null
                  ? 'Deathmatch 3:00'
                  : isSumoPortal
                    ? `First to ${selectedTargetScore}`
                    : `Race to ${selectedTargetScore}`}
              </div>

              <h1 className="font-display text-2xl font-extrabold leading-tight text-white md:text-[28px]">
                Scan QR on Phone
              </h1>

              {/* Your Team & Name + Live Controller Connection Status */}
              <div className="flex w-full flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/90 p-3 font-mono text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Your Team / Name</span>
                  <span className="truncate font-extrabold text-emerald-300">
                    {duelP1Team || duelP1Name || 'Waiting for Phone…'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                      connectedCount > 0
                        ? 'border-emerald-400/55 bg-emerald-500/15 text-emerald-200'
                        : 'border-rose-500/55 bg-rose-500/15 text-rose-200'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        connectedCount > 0 ? 'bg-emerald-400' : 'bg-rose-400'
                      }`}
                    />
                    Controllers: {connectedCount}/{mySlots.length} Connected
                  </span>
                  {controllerSlotStatuses.map((s) => (
                    <span
                      key={`duel-pre-slot-${s.slot}`}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                        s.connected
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                          : 'border-amber-400/45 bg-amber-500/12 text-amber-200'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          s.connected ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      {s.label}: {s.connected ? s.playerName || 'CONNECTED' : 'NOT CONNECTED'}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex w-full flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!activeRoomCode) return;
                    void navigator.clipboard?.writeText(
                      buildRoomJoinUrl(activeRoomCode, '2p-1v1', {
                        side: progress?.mySide ?? 'home',
                        ...(activeTeamName || duelP1Team
                          ? { teamName: activeTeamName || duelP1Team }
                          : {}),
                      }),
                    );
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 1800);
                  }}
                  className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 py-2 font-mono text-xs font-bold text-sky-300 transition-colors hover:bg-sky-500/25"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Copied Phone Link!' : 'Copy Phone Controller Link'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRejoinFormatFilter('2p-1v1');
                    setRejoinModalOpen(true);
                  }}
                  className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 py-2 font-mono text-xs font-extrabold text-emerald-200 transition-colors hover:bg-emerald-500/25"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />
                  Rejoin Existing Team / Match
                  {rejoinableTeams.length > 0 ? ` (${rejoinableTeams.length})` : ''}
                </button>
              </div>

              <p className="font-mono text-[10.5px] text-slate-400">
                Tap <strong className="text-emerald-300">Join &amp; Drive</strong> on your phone to
                enter the live 3D Arena!
              </p>
            </div>
          </div>
        </main>
      )}

      {/* LIVE 3D ARENA FOR 1v1, 2v2, AND 3v3 (Opens automatically once team phones connect!) */}
      {isLiveArenaVisible && (
        <main
          ref={duelArenaWrapRef}
          className={`mx-auto flex min-h-0 w-full flex-1 flex-col gap-2 overflow-hidden bg-[#060d19] ${
            duelFullscreen ? 'h-[100dvh] max-w-none p-2.5' : 'max-w-6xl px-3 py-2'
          }`}
        >
          {/* Team Identity + Live Controller Status + Camera / Sound / Settings / Fullscreen Toolbar (Zero backdrop-blur for locked 60fps!) */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-700/90 bg-slate-900 px-3.5 py-1.5 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  connectedCount >= mySlots.length && mySlots.length > 0
                    ? 'bg-emerald-400'
                    : connectedCount > 0
                      ? 'bg-amber-400'
                      : 'animate-pulse bg-rose-500'
                }`}
              />
              <span className="font-display text-sm font-extrabold text-white">
                {activeTeamName || duelP1Team || 'PLAYER 1'}
              </span>

              {/* Summary Controller Connection Pill */}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                  connectedCount >= mySlots.length && mySlots.length > 0
                    ? 'border-emerald-400/55 bg-emerald-500/15 text-emerald-200'
                    : connectedCount > 0
                      ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                      : 'border-rose-500/60 bg-rose-500/20 text-rose-200'
                }`}
              >
                <Smartphone className="h-3 w-3 shrink-0" />
                Controllers: {connectedCount}/{mySlots.length} Connected
              </span>

              {/* Per-Slot Live Controller Badges (P1 / P2 / P3) */}
              <div className="flex flex-wrap items-center gap-1">
                {controllerSlotStatuses.map((s) => (
                  <span
                    key={`arena-ctrl-${s.slot}`}
                    title={
                      s.connected
                        ? `${s.label} Connected${s.playerName ? ` (${s.playerName})` : ''}${s.ready ? ' · READY' : ''}`
                        : `${s.label} Not Connected — click Phone QR to reconnect`
                    }
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                      s.connected
                        ? 'border-emerald-400/50 bg-emerald-950 text-emerald-200'
                        : 'border-rose-500/50 bg-rose-950 text-rose-200'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        s.connected ? 'bg-emerald-400' : 'bg-rose-400'
                      }`}
                    />
                    <span>{s.label}</span>
                    <span className="max-w-[78px] truncate text-[9.5px] opacity-90">
                      {s.connected ? (s.ready ? 'READY' : s.playerName || 'CONNECTED') : 'NOT CONNECTED'}
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[10.5px] font-extrabold uppercase text-amber-300">
                {progress?.waitingForOpponent === false && progress.opponentName !== 'TBD'
                  ? `VS ${progress.opponentName}`
                  : 'WAITING FOR OPPONENT'}
              </span>

              <button
                type="button"
                onClick={() => {
                  setDuelTeamNameDraft(activeTeamName || progress?.myTeamName || '');
                  setDuelSettingsOpen(true);
                }}
                title="Show Phone Controller QR & Room Code to connect or reconnect phones"
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                  connectedCount < mySlots.length
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                    : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                Phone QR
              </button>

              <button
                type="button"
                onClick={() => setDuelCameraMode((m) => nextCameraMode(m))}
                title="Switch Camera POV (Overhead / Top View / Chase)"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-800"
              >
                <Camera className="h-3.5 w-3.5 text-sky-400" />
                {cameraModeLabel(duelCameraMode)}
              </button>

              <button
                type="button"
                onClick={() => setDuelFlippedOverhead((f) => !f)}
                title="Flip Overhead Camera Side (Put Your Team on the Left)"
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  duelFlippedOverhead
                    ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5 text-sky-400" />
                Flip
              </button>

              <button
                type="button"
                onClick={handleToggleDuelGfx}
                title={
                  duelGfxQuality === 'fast'
                    ? 'Fast Esports 3D Mode (Lowest GPU lag — click for High PBR)'
                    : 'High 3D Graphics (Click for Fast Esports Mode on older laptops)'
                }
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  duelGfxQuality === 'fast'
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <Zap className="h-3.5 w-3.5 text-emerald-400" />
                {duelGfxQuality === 'fast' ? 'Fast 3D' : 'High 3D'}
              </button>

              <button
                type="button"
                onClick={handleToggleDuelMute}
                title={duelMuted ? 'Unmute Sound FX' : 'Mute Sound FX'}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-800"
              >
                {duelMuted ? (
                  <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const cur = duelMatchRef.current;
                  if (failoverActiveRef.current && cur && cur.phase !== 'GAME_OVER') {
                    if (cur.phase === 'PLAYING' || cur.phase === 'COUNTDOWN' || cur.phase === 'READY') {
                      failoverPrePausePhaseRef.current = cur.phase;
                      cur.phase = 'PAUSED';
                      for (const r of cur.robots) {
                        r.vx = 0;
                        r.vz = 0;
                        r.omega = 0;
                        r.pwmLeft = 0;
                        r.pwmRight = 0;
                      }
                      cur.ball.vx = 0;
                      cur.ball.vz = 0;
                    } else if (cur.phase === 'PAUSED') {
                      if (failoverPrePausePhaseRef.current === 'READY') {
                        cur.phase = 'READY';
                      } else {
                        resumeCountdownFromPause(cur);
                      }
                      failoverPrePausePhaseRef.current = null;
                    }
                    setLiveDuelPhase(cur.phase);
                    failoverHostRef.current?.updateLobbyMeta(cur.mode, failoverTeamNamesRef.current, cur.phase, {
                      roomLabel: failoverMetaRef.current?.matchLabel || progress?.currentMatch?.label || 'Tournament Room',
                      allowPlayerPause: true,
                      tournamentStarted:
                        tournamentState.tournamentStatus === 'STARTED' ||
                        (tournamentState.tournamentCountdown !== null &&
                          tournamentState.tournamentCountdown !== undefined),
                    });
                  } else if (mgmtSpecClientRef.current && liveDuelPhase !== 'GAME_OVER') {
                    mgmtSpecClientRef.current.sendAction(mySlots[0] ?? 'p1', 'pause');
                  }
                }}
                disabled={liveDuelPhase === 'GAME_OVER' || tournamentState.tournamentStatus === 'PAUSED'}
                title={
                  tournamentState.tournamentStatus === 'PAUSED'
                    ? 'Tournament is paused by Management'
                    : liveDuelPhase === 'PAUSED'
                      ? 'Resume your room match'
                      : 'Pause only your room match (does not pause other rooms)'
                }
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  liveDuelPhase === 'PAUSED'
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                    : 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                }`}
              >
                {liveDuelPhase === 'PAUSED' ? (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Resume
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </>
                )}
              </button>

              {failoverHosting && (
                <span
                  title={
                    tournamentState.tournamentStatus === 'STANDBY'
                      ? 'Failover Host active in STANDBY — warm-up driving works seamlessly while Management is offline'
                      : 'Running autonomously on this screen so controls stay connected even when Management closes'
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-300"
                >
                  <Wifi className="h-3 w-3" />
                  {tournamentState.tournamentStatus === 'STANDBY' ? 'Warm-Up Host' : 'Live Host'}
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  setDuelTeamNameDraft(activeTeamName || progress?.myTeamName || '');
                  setDuelSettingsOpen(true);
                }}
                title="Arena Settings & Phone QR"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-800"
              >
                <Settings className="h-3.5 w-3.5 text-[#F05A1A]" />
                Settings
              </button>

              {duelFullscreen && (
                <button
                  type="button"
                  onClick={() => setBracketModalOpen(true)}
                  title="Open Live Tournament Bracket & Rankings"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/12 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/22 hover:text-white"
                >
                  <Trophy className="h-3.5 w-3.5 text-amber-300" />
                  Bracket
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleDuelFullscreen}
                title={duelFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25"
              >
                {duelFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
                {duelFullscreen ? 'Exit' : 'Fullscreen'}
              </button>
            </div>
          </div>

          {/* Full Live 3D Arena (Fits 100dvh with ZERO scroll, GPU-isolated via CSS containment!) */}
          <div
            style={{ contain: 'layout paint size' }}
            className="relative flex min-h-0 flex-1 overflow-hidden rounded-3xl border border-sky-400/40 bg-slate-950 shadow-2xl"
          >
            <div ref={duelCanvasRef} className="h-full w-full will-change-transform" />

            {/* Live Top Scoreboard HUD (1v1, 2v2, 3v3 — matches flipped 3D goals when Flipped POV is active!) */}
            {liveDuelHud && (!(progress?.waitingForOpponent ?? true) || byeAiChoice === 'ai') && (() => {
              const myOwnActiveLabel = (activeTeamName || duelP1Team || '').trim();
              const myOwnValid =
                myOwnActiveLabel && !isPlaceholderTeamLabel(myOwnActiveLabel)
                  ? myOwnActiveLabel
                  : '';
              const homeLabel = !isPlaceholderTeamLabel(liveDuelHud.teamHome)
                ? liveDuelHud.teamHome
                : progress?.currentMatch?.homeTeam &&
                    !isPlaceholderTeamLabel(progress.currentMatch.homeTeam)
                  ? progress.currentMatch.homeTeam
                  : progress?.mySide === 'home' && myOwnValid
                    ? myOwnValid
                    : liveDuelHud.teamHome;
              const rawAwayLabel = !isPlaceholderTeamLabel(liveDuelHud.teamAway)
                ? liveDuelHud.teamAway
                : progress?.currentMatch?.awayTeam &&
                    !isPlaceholderTeamLabel(progress.currentMatch.awayTeam)
                  ? progress.currentMatch.awayTeam
                  : progress?.mySide === 'away' && myOwnValid
                    ? myOwnValid
                    : liveDuelHud.teamAway;
              const awayLabel =
                byeAiChoice === 'ai' &&
                (rawAwayLabel === 'TBD' || isAiOpponentName(rawAwayLabel))
                  ? SF_AI_HARD_NAME
                  : rawAwayLabel;
              const leftName = duelFlippedOverhead ? awayLabel : homeLabel;
              const leftScore = duelFlippedOverhead ? liveDuelHud.scoreAway : liveDuelHud.scoreHome;
              const rightName = duelFlippedOverhead ? homeLabel : awayLabel;
              const rightScore = duelFlippedOverhead ? liveDuelHud.scoreHome : liveDuelHud.scoreAway;
              const leftIsOrange = duelFlippedOverhead;
              return (
                <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex items-center justify-between px-4">
                  <div
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 font-mono text-xs font-extrabold shadow-lg ${
                      leftIsOrange
                        ? 'border-[#F05A1A]/45 bg-[#26120b]/92 text-[#F05A1A]'
                        : 'border-sky-400/40 bg-sky-950/92 text-sky-300'
                    }`}
                  >
                    <span className="max-w-[130px] truncate uppercase">{leftName}</span>
                    <span className="rounded bg-slate-950/85 px-2 py-0.5 text-sm text-white">
                      {leftScore}
                    </span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <div className="flex items-center gap-2">
                      <div className="rounded-xl border border-white/15 bg-slate-950/92 px-3.5 py-1.5 font-mono text-xs font-extrabold text-white shadow-lg">
                        {liveDuelHud.overtime
                          ? 'OT · GOLDEN GOAL'
                          : `${Math.floor(liveDuelHud.timeRemaining / 60)}:${String(
                              Math.floor(liveDuelHud.timeRemaining % 60),
                            ).padStart(2, '0')}`}
                      </div>
                      <div
                        title="Live spectators watching this match"
                        className="inline-flex items-center gap-1 rounded-xl border border-sky-400/35 bg-slate-950/92 px-2.5 py-1.5 font-mono text-[11px] font-extrabold text-sky-300 shadow-lg"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>
                          {liveDuelHud.spectatorCount}{' '}
                          {liveDuelHud.spectatorCount === 1 ? 'Viewer' : 'Viewers'}
                        </span>
                      </div>
                      {isByeTeam && byeAiChoice === 'ai' && (
                        <button
                          type="button"
                          onClick={() => handleSetByeAi(false)}
                          className="pointer-events-auto cursor-pointer rounded-xl border border-amber-400/60 bg-amber-950/92 px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-amber-200 shadow-lg hover:bg-amber-900/95"
                        >
                          Stop AI · Keep Waiting
                        </button>
                      )}
                    </div>
                    {(() => {
                      const fallbackStakes = progress?.currentMatch
                        ? describeMatchStakes(progress.currentMatch, formatBracket)
                        : undefined;
                      const mTitle = fallbackStakes?.title || liveDuelHud.matchTitle;
                      const mStakes = fallbackStakes?.stakesLine || liveDuelHud.matchStakes;
                      const mTone = fallbackStakes?.tone || liveDuelHud.matchTone || 'sky';
                      if (!mTitle) return null;
                      return (
                        <div
                          className={`flex max-w-[440px] flex-col items-center rounded-lg border px-2.5 py-0.5 text-center shadow-lg ${
                            mTone === 'gold'
                              ? 'border-amber-400/50 bg-slate-950/90 text-amber-200'
                              : mTone === 'bronze'
                                ? 'border-orange-400/50 bg-slate-950/90 text-orange-200'
                                : mTone === 'emerald'
                                  ? 'border-emerald-400/50 bg-slate-950/90 text-emerald-200'
                                  : 'border-sky-400/40 bg-slate-950/90 text-sky-200'
                          }`}
                        >
                          <span className="font-mono text-[9.5px] font-extrabold uppercase tracking-[0.14em]">
                            {mTitle}
                          </span>
                          {mStakes && (
                            <span className="font-mono text-[8.5px] font-semibold text-slate-300">
                              {mStakes}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  <div
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 font-mono text-xs font-extrabold shadow-lg ${
                      leftIsOrange
                        ? 'border-sky-400/40 bg-sky-950/92 text-sky-300'
                        : 'border-[#F05A1A]/45 bg-[#26120b]/92 text-[#F05A1A]'
                    }`}
                  >
                    <span className="rounded bg-slate-950/80 px-2 py-0.5 text-sm text-white">
                      {rightScore}
                    </span>
                    <span className="max-w-[130px] truncate uppercase">{rightName}</span>
                  </div>
                </div>
              );
            })()}

            {/* E-Sumo Pre-Round Blind-Opponent Positioning & Ready / Reveal HUD (Practice Parity!) */}
            {isSumoPortal && liveSumoState?.phase === 'POSITIONING' && (() => {
              const mySideNow = progress?.mySide ?? 'home';
              const myLocked = mySideNow === 'away' ? liveSumoState.p2Ready : liveSumoState.p1Ready;
              const oppLocked = mySideNow === 'away' ? liveSumoState.p1Ready : liveSumoState.p2Ready;
              return (
                <>
                  <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-3">
                    <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-[#060D19]/92 px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-200 shadow-lg">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
                      <span>
                        ROUND {liveSumoState.roundNumber} · POSITION YOUR BOT ON YOUR SIDE · OPPONENT HIDDEN
                      </span>
                    </div>
                  </div>
                  <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex flex-col items-center gap-2 px-3">
                    {!myLocked ? (
                      <button
                        type="button"
                        onClick={() => {
                          const team = activeTeamNameRef.current || duelP1Team || duelP1Name;
                          mgmtClientRef.current?.sendCommand({
                            kind: 'relay_player_ready',
                            teamName: team,
                            slot: 'p1',
                            ready: true,
                            clientId: portalClientIdRef.current,
                          });
                        }}
                        className="pointer-events-auto inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#F05A1A]/80 bg-[#F05A1A] px-7 py-2.5 font-display text-sm font-extrabold uppercase tracking-wider text-white shadow-[0_12px_32px_rgba(240,90,26,0.45)] transition-transform hover:scale-[1.02] hover:bg-[#ff6a2b] active:scale-[0.98]"
                      >
                        <Check className="h-4 w-4" />
                        <span>READY · LOCK POSITION</span>
                      </button>
                    ) : (
                      <div className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-emerald-400/55 bg-emerald-950/92 px-6 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-emerald-200 shadow-xl">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span>
                          {oppLocked ? 'BOTH READY · REVEALING…' : 'POSITION LOCKED · WAITING FOR OPPONENT…'}
                        </span>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            {isSumoPortal && liveSumoState?.phase === 'REVEAL' && !broadcast.isIntroActive && (
              <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-3">
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/55 bg-emerald-950/92 px-4 py-1.5 font-mono text-xs font-extrabold uppercase tracking-wider text-emerald-200 shadow-lg">
                  <span>ROUND {liveSumoState.roundNumber} · POSITIONS REVEALED · GET READY!</span>
                </div>
              </div>
            )}

            {/* Tekken-Style Broadcast Cinematics Overlay (Stakes Ribbon, Face-Off, READY->FIGHT!, 2.5s YOU WIN/LOSE -> 8.0s Slow-Mo Highlight Replay) */}
            <MatchBroadcastOverlay
              phase={broadcast.phase}
              gameType={isSumoPortal ? 'sumo' : 'soccer'}
              stakes={broadcast.stakes}
              homeName={broadcast.homeName}
              awayName={broadcast.awayName}
              outcome={broadcast.outcome}
              outcomeSubtitle={broadcast.outcomeSubtitle}
              scoreText={
                broadcast.isEndActive && pendingOutcomeModalRef.current
                  ? `${pendingOutcomeModalRef.current.homeTeam} ${pendingOutcomeModalRef.current.scoreHome} – ${pendingOutcomeModalRef.current.scoreAway} ${pendingOutcomeModalRef.current.awayTeam}`
                  : liveDuelHud
                    ? `${liveDuelHud.teamHome} ${liveDuelHud.scoreHome} – ${liveDuelHud.scoreAway} ${liveDuelHud.teamAway}`
                    : undefined
              }
              highlightProgress={broadcast.highlightProgress}
              highlightLinearProgress={broadcast.highlightLinearProgress}
              onSkipHighlight={broadcast.skipHighlight}
            />

            {/* Ally-Only Bottom-Right Repair PiP Camera (strictly own team only; disabled in E-Sumo) */}
            {!isSumoPortal && liveBrokenAllies.length > 0 && <AllyRepairPipCamera allies={liveBrokenAllies} />}

            {/* Arena Settings, Team Name, Car Color & Re-Scan QR Modal (zero backdrop-blur over WebGL) */}
            {duelSettingsOpen && (() => {
              const DUEL_COLOR_PRESETS = [
                '#F05A1A',
                '#0EA5E9',
                '#10B981',
                '#F59E0B',
                '#EF4444',
                '#EC4899',
                '#F8FAFC',
                '#1E293B',
              ] as const;
              const currentMyTeam = duelTeamNameDraft.trim();
              const applyPortalAppearance = (
                nextTeamRaw: string,
                nextBody: string,
                nextArm: string,
              ) => {
                const cleanTeam = nextTeamRaw.trim().toUpperCase().slice(0, 14);
                const resolvedTeam =
                  cleanTeam || (activeTeamNameRef.current || progress?.myTeamName || 'TEAM').toUpperCase();
                if (cleanTeam && cleanTeam !== activeTeamNameRef.current) {
                  activeTeamNameRef.current = cleanTeam;
                  setActiveTeamName(cleanTeam);
                  setDuelP1Team(cleanTeam);
                  if (progress?.mySide === 'home') {
                    failoverTeamNamesRef.current = { ...failoverTeamNamesRef.current, home: cleanTeam };
                  } else if (progress?.mySide === 'away') {
                    failoverTeamNamesRef.current = { ...failoverTeamNamesRef.current, away: cleanTeam };
                  }
                }
                const targetSlots: PlayerSlot[] = mySlots.length > 0 ? mySlots : ['p1'];
                const curMatchObj = duelMatchRef.current;
                if (curMatchObj) {
                  for (const sl of targetSlots) {
                    setRobotColors(curMatchObj, sl, nextBody as RobotColor, nextArm as RobotColor, resolvedTeam);
                  }
                  duelSceneRef.current?.syncState(curMatchObj, 0);
                }
                const sm = failoverSumoRef.current;
                if (sm && progress?.mySide) {
                  const idx = progress.mySide === 'away' ? 1 : 0;
                  if (sm.bots[idx]) {
                    sm.bots[idx].name = resolvedTeam;
                  }
                }
                for (const sl of targetSlots) {
                  mgmtSpecClientRef.current?.updateSlotProfile({
                    slot: sl,
                    playerName: resolvedTeam,
                    teamName: resolvedTeam,
                    bodyColor: nextBody as RobotColor,
                    armColor: nextArm as RobotColor,
                  });
                  failoverHostRef.current?.updateHostProfile({
                    slot: sl,
                    playerName: resolvedTeam,
                    teamName: resolvedTeam,
                    bodyColor: nextBody as RobotColor,
                    armColor: nextArm as RobotColor,
                  });
                }
                if (failoverHostRef.current && curMatchObj) {
                  failoverHostRef.current.updateLobbyMeta(
                    curMatchObj.mode,
                    failoverTeamNamesRef.current,
                    curMatchObj.phase,
                    {
                      roomLabel: failoverMetaRef.current?.matchLabel || progress?.currentMatch?.label || 'Tournament Room',
                      allowPlayerPause: true,
                      tournamentStarted: tournamentState.tournamentStatus === 'STARTED',
                    },
                  );
                }
              };
              const activeHex = duelColorPart === 'arm' ? duelArmColor : duelBodyColor;
              const onPickColor = (hex: string) => {
                const nb = duelColorPart === 'body' ? hex : duelBodyColor;
                const na = duelColorPart === 'arm' ? hex : duelArmColor;
                if (duelColorPart === 'body') setDuelBodyColor(hex);
                else setDuelArmColor(hex);
                applyPortalAppearance(currentMyTeam, nb, na);
              };

              return (
              <div
                onClick={() => setDuelSettingsOpen(false)}
                className="fixed inset-0 z-[85] flex items-center justify-center bg-[#060b16]/92 p-3 sm:p-4"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex max-h-[92dvh] w-full max-w-md flex-col gap-3.5 overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0b1324] p-4 text-slate-100 shadow-2xl sm:p-5"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                    <div className="flex items-center gap-2">
                      <Settings className="h-4 w-4 text-[#F05A1A]" />
                      <h3 className="font-display text-base font-extrabold text-white">
                        Screen Settings
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDuelSettingsOpen(false)}
                      aria-label="Close Screen Settings"
                      className="cursor-pointer rounded-lg border border-white/[0.12] p-1 text-slate-300 hover:bg-white/[0.08]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Screen Settings sections"
                    className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-[#070d19] p-1 font-mono text-[11px] font-bold"
                  >
                    {(
                      [
                        { id: 'team', label: 'Team & Car' },
                        { id: 'camera', label: 'Camera & Audio' },
                        { id: 'phone', label: 'Phone QR' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={`duel-settings-tab-${tab.id}`}
                        type="button"
                        role="tab"
                        aria-selected={duelSettingsTab === tab.id}
                        onClick={() => setDuelSettingsTab(tab.id)}
                        className={`min-h-[34px] cursor-pointer rounded-lg px-2 transition-colors ${
                          duelSettingsTab === tab.id
                            ? 'bg-[#F05A1A] text-white'
                            : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Team Name & Car Color (Live-Synced to 3D Robot, Management Bracket & Phones) */}
                  {duelSettingsTab === 'team' && (
                  <div className="flex flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-[#070d19] p-3">
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="portal-settings-team-name"
                        className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400"
                      >
                        <Tag className="h-3 w-3 text-[#F05A1A]" />
                        Team Name
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="portal-settings-team-name"
                          type="text"
                          maxLength={14}
                          value={duelTeamNameDraft}
                          onChange={(e) => {
                            const val = e.target.value.slice(0, 14);
                            setDuelTeamNameDraft(val);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              applyPortalAppearance(currentMyTeam, duelBodyColor, duelArmColor);
                            }
                          }}
                          placeholder="TEAM NAME"
                          className="min-h-[38px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wide text-white outline-none focus:border-[#F05A1A]"
                        />
                        <button
                          type="button"
                          onClick={() => applyPortalAppearance(currentMyTeam, duelBodyColor, duelArmColor)}
                          className="min-h-[38px] shrink-0 cursor-pointer rounded-xl bg-[#F05A1A] px-3.5 font-mono text-xs font-extrabold text-white transition-colors hover:bg-[#d94e12]"
                        >
                          Apply
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          <Palette className="h-3 w-3 text-sky-300" />
                          Car Color (Body &amp; Arm)
                        </span>
                        <button
                          type="button"
                          onClick={() => setDuelColorWheelOpen((v) => !v)}
                          className="cursor-pointer rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300 hover:border-sky-400"
                        >
                          {duelColorWheelOpen ? 'Hide Wheel' : 'Color Wheel'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                        <button
                          type="button"
                          onClick={() => setDuelColorPart('body')}
                          className={`inline-flex min-h-[32px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border font-bold uppercase ${
                            duelColorPart === 'body'
                              ? 'border-[#F05A1A] bg-[#F05A1A]/15 text-white'
                              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full border border-white/60"
                            style={{ backgroundColor: duelBodyColor }}
                          />
                          Body
                        </button>
                        <button
                          type="button"
                          onClick={() => setDuelColorPart('arm')}
                          className={`inline-flex min-h-[32px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border font-bold uppercase ${
                            duelColorPart === 'arm'
                              ? 'border-sky-400 bg-sky-500/15 text-white'
                              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full border border-white/60"
                            style={{ backgroundColor: duelArmColor }}
                          />
                          Front Arm
                        </button>
                      </div>

                      <div className="grid grid-cols-8 gap-1.5">
                        {DUEL_COLOR_PRESETS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => onPickColor(hex)}
                            aria-label={`Select car ${duelColorPart} color ${hex}`}
                            style={{ backgroundColor: hex }}
                            className={`h-7 w-full cursor-pointer rounded-md border-2 transition-transform active:scale-90 ${
                              activeHex.toUpperCase() === hex.toUpperCase()
                                ? 'scale-105 border-white shadow-[0_0_8px_rgba(255,255,255,0.6)]'
                                : 'border-slate-700'
                            }`}
                          />
                        ))}
                      </div>

                      {duelColorWheelOpen && (
                        <div className="mt-1 flex justify-center rounded-xl border border-slate-800 bg-[#040914] p-2.5">
                          <ColorWheelPicker value={activeHex} onChange={onPickColor} size={136} />
                        </div>
                      )}
                    </div>
                  </div>
                  )}

                  {duelSettingsTab === 'camera' && (
                  <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                    <button
                      type="button"
                      onClick={() => setDuelCameraMode((m) => nextCameraMode(m))}
                      className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-slate-700 bg-slate-950 p-3 hover:border-sky-400"
                    >
                      <Camera className="h-4 w-4 text-sky-400" />
                      <span className="font-bold text-white">Camera POV</span>
                      <span className="text-[10px] text-sky-300 uppercase">
                        {cameraModeLabel(duelCameraMode)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleDuelMute}
                      className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-slate-700 bg-slate-950 p-3 hover:border-emerald-400"
                    >
                      {duelMuted ? (
                        <VolumeX className="h-4 w-4 text-slate-400" />
                      ) : (
                        <Volume2 className="h-4 w-4 text-emerald-400" />
                      )}
                      <span className="font-bold text-white">Sound FX</span>
                      <span className="text-[10px] text-emerald-300">
                        {duelMuted ? 'MUTED' : 'ON'}
                      </span>
                    </button>
                  </div>
                  )}

                  {duelSettingsTab === 'phone' && !qrDataUrl && (
                    <div className="rounded-xl border border-dashed border-white/[0.12] bg-[#070d19] p-5 text-center font-mono text-[11px] text-slate-400">
                      Phone QR appears here once your arena room is open.
                    </div>
                  )}

                  {duelSettingsTab === 'phone' && qrDataUrl && (
                    <div className="flex flex-col items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#070d19] p-3.5">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
                        <span className="font-bold uppercase text-slate-300">
                          Room Code: <strong className="text-[#F05A1A]">{activeRoomCode || '----'}</strong>
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                            connectedCount >= mySlots.length && mySlots.length > 0
                              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                              : 'border-amber-400/55 bg-amber-500/15 text-amber-200'
                          }`}
                        >
                          Controllers: {connectedCount}/{mySlots.length} Connected
                        </span>
                      </div>
                      <div className="rounded-xl bg-white p-2">
                        <img src={qrDataUrl} alt="Phone Controller QR" className="h-40 w-40" />
                      </div>
                      <div className="flex w-full flex-wrap justify-center gap-1.5 font-mono text-[10px]">
                        {controllerSlotStatuses.map((s) => (
                          <span
                            key={`modal-slot-${s.slot}`}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-bold ${
                              s.connected
                                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                                : 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                s.connected ? 'bg-emerald-400' : 'bg-rose-400'
                              }`}
                            />
                            {s.label}: {s.connected ? s.playerName || 'CONNECTED' : 'NOT CONNECTED'}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyJoinUrl}
                        className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 py-2 font-mono text-xs font-bold text-sky-300 hover:bg-sky-500/25"
                      >
                        {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedLink ? 'Copied Phone Controller Link!' : 'Copy Phone Controller Link'}
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setDuelSettingsOpen(false)}
                    className="w-full cursor-pointer rounded-xl bg-[#F05A1A] py-2 font-display text-sm font-extrabold text-white hover:bg-[#d94e12]"
                  >
                    Done
                  </button>
                </div>
              </div>
              );
            })()}

            {/* Mandatory Tournament Controller Disconnect / Reconnect QR Modal (Soccer + E-Sumo — responsive landscape 2-col, zero clipping, zero backdrop-blur) */}
            {controllerReconnectQrOpen && shouldRequireControllerReconnectQr && (
              <div
                role="alertdialog"
                aria-modal="true"
                aria-label="Connect Phone Controller to Continue"
                className="pointer-events-auto absolute inset-0 z-[45] flex items-center justify-center bg-slate-950/85 p-3 sm:p-5"
              >
                <div className="flex max-h-full w-full max-w-[340px] flex-col items-center gap-3 overflow-y-auto rounded-2xl border-2 border-amber-400/75 bg-[#070d19] p-4 text-center shadow-2xl sm:max-w-[540px] sm:flex-row sm:items-center sm:gap-5 sm:p-5 sm:text-left">
                  <div className="flex shrink-0 flex-col items-center gap-2">
                    {qrDataUrl ? (
                      <div className="rounded-xl bg-white p-2 shadow-lg">
                        <img
                          src={qrDataUrl}
                          alt="Phone Controller Reconnect QR"
                          className="h-[clamp(124px,28vh,168px)] w-[clamp(124px,28vh,168px)] object-contain"
                        />
                      </div>
                    ) : (
                      <div className="flex h-[clamp(124px,28vh,168px)] w-[clamp(124px,28vh,168px)] items-center justify-center rounded-xl border border-dashed border-white/15 bg-slate-900 font-mono text-[11px] text-slate-400">
                        Generating QR…
                      </div>
                    )}
                    <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-slate-900/90 px-2.5 py-1.5 font-mono text-[11px]">
                      <span className="font-bold uppercase text-slate-400">Room</span>
                      <span className="text-sm font-extrabold tracking-widest text-[#F05A1A]">
                        {activeRoomCode || '----'}
                      </span>
                    </div>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col items-center gap-2.5 sm:items-start">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/60 bg-rose-500/20 px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-rose-200">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
                      {hadControllerLinkedRef.current ? 'Controller Disconnected' : 'Controller Required'} · {connectedCount}/{mySlots.length}
                    </span>
                    <h2 className="font-display text-xl font-extrabold leading-tight tracking-tight text-white sm:text-2xl">
                      Connect Controller to Continue
                    </h2>
                    <p className="font-mono text-[11px] leading-relaxed text-slate-300">
                      {hadControllerLinkedRef.current
                        ? 'Your phone controller disconnected. Scan the QR or copy the link to reconnect before continuing.'
                        : 'Scan the QR or copy the link to connect all required team phone controllers before continuing.'}
                    </p>
                    <div className="flex w-full flex-wrap justify-center gap-1.5 font-mono text-[10px] sm:justify-start">
                      {controllerSlotStatuses.map((s) => (
                        <span
                          key={`reconnect-qr-slot-${s.slot}`}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-bold ${
                            s.connected
                              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                              : 'border-rose-500/55 bg-rose-500/20 text-rose-200'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              s.connected ? 'bg-emerald-400' : 'animate-pulse bg-rose-400'
                            }`}
                          />
                          {s.label}: {s.connected ? s.playerName || 'CONNECTED' : 'NOT CONNECTED'}
                        </span>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyJoinUrl}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 py-2 font-mono text-xs font-extrabold text-sky-200 transition-colors hover:bg-sky-500/25"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedLink ? 'Copied Phone Controller Link!' : 'Copy Phone Controller Link'}
                    </button>
                    <p className="font-mono text-[10px] text-slate-400">
                      Closes automatically once all team controllers connect.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Floating TOURNAMENT STARTED / PAUSED / STANDBY / YOU WIN / YOU LOSE overlays (no 3-2-1 boxes; Tekken overlay handles kickoff!) */}
            {tournamentState.tournamentCountdown === 0 && !vsOverlayData ? (
              <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4">
                <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-emerald-400/80 bg-slate-900/95 px-10 py-7 text-center shadow-2xl shadow-emerald-500/25">
                  <span className="font-mono text-xs font-extrabold uppercase tracking-[0.25em] text-emerald-300">
                    Get Ready!
                  </span>
                  <span className="font-display text-4xl font-black tracking-tight text-emerald-300 sm:text-5xl">
                    TOURNAMENT STARTED!
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-200">
                    Players can tap READY on their phones now!
                  </span>
                </div>
              </div>
            ) : liveDuelPhase === 'PAUSED' || tournamentState.tournamentStatus === 'PAUSED' ? (
              <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4">
                <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-amber-400/80 bg-slate-900/95 px-10 py-7 text-center shadow-2xl shadow-amber-500/20">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-0.5 font-mono text-xs font-extrabold uppercase tracking-[0.22em] text-amber-300">
                    <Pause className="h-3.5 w-3.5" />
                    {tournamentState.tournamentStatus === 'PAUSED'
                      ? 'Tournament Paused by Management'
                      : 'Room Paused (Only Your Match)'}
                  </span>
                  <span className="font-display text-5xl font-black tracking-widest text-white sm:text-6xl">
                    PAUSED
                  </span>
                  <span className="font-mono text-xs text-slate-300">
                    {tournamentState.tournamentStatus === 'PAUSED'
                      ? 'Stand by — the match resumes immediately when Management unpauses.'
                      : 'Only this room is paused. Click Resume Room to continue immediately.'}
                  </span>
                  {tournamentState.tournamentStatus !== 'PAUSED' && (
                    <button
                      type="button"
                      onClick={() => {
                        const cur = duelMatchRef.current;
                        if (failoverActiveRef.current && cur && cur.phase === 'PAUSED') {
                          if (failoverPrePausePhaseRef.current === 'READY') {
                            cur.phase = 'READY';
                          } else {
                            resumeCountdownFromPause(cur);
                          }
                          failoverPrePausePhaseRef.current = null;
                          setLiveDuelPhase(cur.phase);
                          failoverHostRef.current?.updateLobbyMeta(
                            cur.mode,
                            failoverTeamNamesRef.current,
                            cur.phase,
                            {
                              roomLabel: failoverMetaRef.current?.matchLabel || progress?.currentMatch?.label || 'Tournament Room',
                              allowPlayerPause: true,
                              tournamentStarted:
                                tournamentState.tournamentStatus === 'STARTED' ||
                                (tournamentState.tournamentCountdown !== null &&
                                  tournamentState.tournamentCountdown !== undefined),
                            },
                          );
                        } else if (mgmtSpecClientRef.current) {
                          mgmtSpecClientRef.current.sendAction(mySlots[0] ?? 'p1', 'pause');
                        }
                      }}
                      className="mt-1 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-500 px-6 py-2.5 font-display text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/30 transition-colors hover:bg-emerald-400"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Resume Room
                    </button>
                  )}
                </div>
              </div>
            ) : liveDuelPhase === 'PLAYING' &&
              liveDuelHud &&
              !liveDuelHud.overtime &&
              liveDuelHud.timeRemaining > 0 &&
              liveDuelHud.timeRemaining <= 10 ? (
              <FinalTenCountdown seconds={liveDuelHud.timeRemaining} />
            ) : !broadcast.isEndActive &&
              !pcOutcomeModal &&
              !podiumOpen &&
              (progress?.isChampion ||
                (progress?.currentMatch?.status === 'FINISHED' &&
                  progress.currentMatch.winner === progress.mySide)) ? (
              <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4">
                {progress?.isChampion && <ChampionConfetti />}
                <div className="flex w-full max-w-md flex-col items-center gap-3 overflow-hidden rounded-2xl border border-white/[0.12] bg-[#070d19]/95 px-7 py-6 text-center shadow-2xl">
                  <Crown className="h-12 w-12 text-amber-400" />
                  <h2 className="font-display text-4xl font-extrabold tracking-tight text-emerald-300 sm:text-5xl">
                    {progress?.isChampion ? 'TOURNAMENT CHAMPION!' : 'YOU WIN!'}
                  </h2>
                  <p className="font-mono text-sm font-bold text-white">
                    {progress?.currentMatch?.homeTeam} {progress?.currentMatch?.scoreHome} –{' '}
                    {progress?.currentMatch?.scoreAway} {progress?.currentMatch?.awayTeam}
                  </p>
                  {progress?.hasMoreFights ? (
                    <p className="font-mono text-xs text-emerald-200/90">
                      Proceeding to your next stage room — ready up once inside!
                    </p>
                  ) : (
                    <div className="mt-1 flex w-full flex-wrap items-center justify-center gap-2">
                      {podiumPlacers && (
                        <button
                          type="button"
                          onClick={() => setPodiumOpen(true)}
                          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-300/70 bg-amber-400 px-4 py-2.5 font-mono text-xs font-extrabold text-slate-950 hover:bg-amber-300"
                        >
                          <Crown className="h-4 w-4" />
                          View Champion Podium
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setBracketViewTab('leaderboard');
                          setBracketModalOpen(true);
                        }}
                        className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 py-2.5 font-mono text-xs font-extrabold text-amber-200 hover:bg-amber-500/25 hover:text-white"
                      >
                        <Trophy className="h-4 w-4" />
                        View Ranking &amp; History
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          clearPortalTeamSession();
                          clearPortalNav();
                          destroyHost();
                          onBack();
                        }}
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800"
                      >
                        Leave
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : !broadcast.isEndActive && !pcOutcomeModal && !podiumOpen && progress?.isEliminated ? (
              <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4">
                <div className="flex w-full max-w-md flex-col items-center gap-3 overflow-hidden rounded-2xl border border-white/[0.12] bg-[#070d19]/95 px-7 py-6 text-center shadow-2xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-rose-300">
                    Eliminated from Bracket
                  </span>
                  <h2 className="font-display text-4xl font-extrabold tracking-tight text-rose-400 sm:text-5xl">
                    YOU LOSE
                  </h2>
                  <p className="font-mono text-sm font-bold text-slate-200">
                    {progress.currentMatch?.homeTeam} {progress.currentMatch?.scoreHome} –{' '}
                    {progress.currentMatch?.scoreAway} {progress.currentMatch?.awayTeam}
                  </p>
                  <p className="font-mono text-xs text-slate-400">
                    View your final ranking &amp; history, inspect the bracket, or watch live matches.
                  </p>
                  <div className="mt-1 flex w-full flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => {
                        setBracketViewTab('leaderboard');
                        setBracketModalOpen(true);
                      }}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 py-2.5 font-mono text-xs font-extrabold text-amber-200 hover:bg-amber-500/25 hover:text-white"
                    >
                      <History className="h-4 w-4" />
                      View Ranking &amp; History
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBracketViewTab('bracket');
                        setBracketModalOpen(true);
                      }}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 px-4 py-2.5 font-mono text-xs font-extrabold text-sky-200 hover:bg-sky-500/25"
                    >
                      <Trophy className="h-4 w-4" />
                      Open Bracket
                    </button>
                  </div>
                  <div className="flex w-full gap-2">
                    <button
                      type="button"
                      onClick={openLiveMatchSpectator}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-mono text-xs font-extrabold text-slate-950 hover:bg-sky-400"
                    >
                      <Eye className="h-4 w-4" />
                      Spectate Live
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearPortalTeamSession();
                        clearPortalNav();
                        destroyHost();
                        onBack();
                      }}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 font-mono text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
                    >
                      Leave Tournament
                    </button>
                  </div>
                </div>
              </div>
            ) : (progress?.waitingForOpponent ?? true) ? (
              isByeTeam && tournamentState.tournamentStatus === 'STARTED' ? (
                byeAiChoice === 'prompt' ? (
                  <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4">
                    <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border-2 border-amber-400/75 bg-slate-900/95 px-7 py-6 text-center shadow-2xl shadow-amber-500/15">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                        BYE ROUND · AUTO-ADVANCE
                      </span>
                      <h2 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                        Play vs AI While Waiting?
                      </h2>
                      <p className="font-mono text-xs leading-relaxed text-slate-300">
                        Your team has a <strong className="text-amber-300">BYE</strong> this round.
                        Play a warmup match against AI bots while waiting —{' '}
                        <strong className="text-emerald-300">
                          even if you lose to the AI, you still keep your BYE!
                        </strong>
                      </p>
                      <div className="mt-1 flex w-full flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => handleSetByeAi(true)}
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                        >
                          Play vs AI
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetByeAi(false)}
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800"
                        >
                          Keep Waiting
                        </button>
                      </div>
                    </div>
                  </div>
                ) : byeAiChoice === 'ai' && liveDuelPhase === 'GAME_OVER' ? (
                  <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4">
                    <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border-2 border-emerald-400/75 bg-slate-900/95 px-7 py-6 text-center shadow-2xl">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                        STILL BYE · BRACKET SAFE
                      </span>
                      <h2 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                        AI Warmup Finished
                      </h2>
                      {liveDuelHud && (
                        <p className="font-mono text-sm font-bold text-slate-200">
                          {liveDuelHud.teamHome} {liveDuelHud.scoreHome} – {liveDuelHud.scoreAway}{' '}
                          {SF_AI_HARD_NAME}
                        </p>
                      )}
                      <p className="font-mono text-xs text-emerald-300">
                        Win or lose vs AI, you still keep your BYE and will advance as soon as your
                        real opponent arrives.
                      </p>
                      <div className="mt-1 flex w-full flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => handleSetByeAi(true)}
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 font-mono text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                        >
                          Play AI Again
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetByeAi(false)}
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800"
                        >
                          Keep Waiting
                        </button>
                      </div>
                    </div>
                  </div>
                ) : byeAiChoice === 'ai' ? null : (
                  <div className="pointer-events-none absolute inset-x-0 top-5 z-20 flex justify-center px-4">
                    <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-amber-400/70 bg-slate-950/95 px-6 py-3 text-center shadow-2xl">
                      <span className="animate-pulse font-display text-xl font-extrabold tracking-wider text-amber-300 sm:text-2xl">
                        BYE · STANDBY FOR NEXT ROOM
                      </span>
                      <span className="font-mono text-[11px] text-slate-300">
                        You are distributed to this stage after the game in the next room. Please standby.
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSetByeAi(true)}
                        className="pointer-events-auto cursor-pointer rounded-xl bg-emerald-500 px-4 py-1.5 font-mono text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
                      >
                        Play vs AI While Waiting
                      </button>
                    </div>
                  </div>
                )
              ) : (
                <div className="pointer-events-none absolute inset-x-0 top-5 z-20 flex justify-center px-4">
                  <div className="flex flex-col items-center gap-1 rounded-2xl border-2 border-amber-400/70 bg-slate-950/95 px-6 py-3 text-center shadow-2xl">
                    <span className="animate-pulse font-display text-xl font-extrabold tracking-wider text-amber-300 sm:text-2xl">
                      BYE · STANDBY FOR NEXT ROOM
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">
                      You are distributed to this stage after the game in the next room. Please standby.
                    </span>
                  </div>
                </div>
              )
            ) : !isTournamentEffectivelyStarted ? (
              <div className="pointer-events-none absolute inset-x-0 top-5 z-20 flex justify-center px-4">
                <div className="flex flex-col items-center gap-1 rounded-2xl border-2 border-amber-400/70 bg-slate-950/95 px-6 py-3 text-center shadow-2xl">
                  <span className="animate-pulse font-display text-lg font-extrabold tracking-wider text-amber-300 sm:text-xl">
                    STANDBY · WAITING FOR MANAGEMENT TO START TOURNAMENT
                  </span>
                  <span className="font-mono text-[11px] text-slate-300">
                    Opponent matched! Warm up your robot — READY unlocks once Management starts the
                    tournament.
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </main>
      )}

      {/* ==================================================================== */}
      {/* STEP 4: DEDICATED TEAM SCREEN (AUTO-TRANSFER + WAITING FOR OPPONENT) */}
      {/* ==================================================================== */}
      {step === 'screen' && !teamArenaOpen && progress && (
        <main className="relative mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-2.5 overflow-hidden px-4 py-2.5">
          {tournamentState.tournamentStatus === 'PAUSED' && (
            <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4">
              <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-amber-400/80 bg-slate-900/95 px-10 py-7 text-center shadow-2xl shadow-amber-500/20">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-0.5 font-mono text-xs font-extrabold uppercase tracking-[0.22em] text-amber-300">
                  <Pause className="h-3.5 w-3.5" />
                  Tournament Paused by Management
                </span>
                <span className="font-display text-5xl font-black tracking-widest text-white sm:text-6xl">
                  PAUSED
                </span>
                <span className="font-mono text-xs text-slate-300">
                  Stand by — Management will resume the tournament shortly.
                </span>
              </div>
            </div>
          )}
          {/* Auto-Transfer Celebratory Toast Banner */}
          {transferBanner && (
            <div className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-emerald-400/60 bg-emerald-500/15 px-3.5 py-2 font-mono text-xs font-bold text-emerald-200 shadow-lg">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{transferBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setTransferBanner(null)}
                className="cursor-pointer rounded-md border border-emerald-400/40 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-500/20"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* COMPACT STATUS HERO: CHAMPION / ELIMINATED / WAITING FOR NEXT OPPONENT / LIVE MATCHUP */}
          {progress.isChampion ? (
            <div className="flex shrink-0 flex-col items-center gap-1 rounded-2xl border-2 border-emerald-400/80 bg-gradient-to-br from-emerald-500/20 via-slate-900 to-amber-500/15 px-5 py-3 text-center shadow-2xl">
              <div className="flex items-center gap-2">
                <Crown className="h-6 w-6 text-amber-400" />
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-amber-300">
                  Tournament Champion
                </p>
              </div>
              <h1 className="font-display text-2xl font-extrabold text-emerald-300 sm:text-3xl">
                YOU WIN!
              </h1>
              <p className="font-mono text-xs font-bold text-white">
                {activeTeamName} · {progress.currentMatch?.homeTeam}{' '}
                {progress.currentMatch?.scoreHome} – {progress.currentMatch?.scoreAway}{' '}
                {progress.currentMatch?.awayTeam}
              </p>
            </div>
          ) : progress.isEliminated ? (
            <div className="flex shrink-0 flex-col items-center gap-1 rounded-2xl border-2 border-rose-500/70 bg-rose-950/35 px-5 py-3 text-center shadow-2xl">
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-rose-300">
                Match Complete
              </p>
              <h1 className="font-display text-2xl font-extrabold text-rose-400 sm:text-3xl">
                YOU LOSE
              </h1>
              <p className="font-mono text-xs font-bold text-slate-200">
                {activeTeamName} · {progress.currentMatch?.homeTeam}{' '}
                {progress.currentMatch?.scoreHome} – {progress.currentMatch?.scoreAway}{' '}
                {progress.currentMatch?.awayTeam}
              </p>
            </div>
          ) : progress.waitingForOpponent ? (
            /* CONNECTING CONTROLLERS (until team phones link) -> WAITING FOR NEXT OPPONENT (once linked) */
            (() => {
              const needsControllers = connectedCount < mySlots.length;
              return (
                <div
                  className={`flex shrink-0 flex-col items-center gap-1.5 rounded-2xl border-2 px-5 py-3 text-center shadow-2xl ${
                    needsControllers
                      ? 'border-sky-400/60 bg-gradient-to-br from-sky-500/15 via-slate-900/95 to-[#F05A1A]/10'
                      : 'border-amber-400/60 bg-gradient-to-br from-amber-500/15 via-slate-900/95 to-sky-500/10'
                  }`}
                >
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                      needsControllers
                        ? 'border-sky-400/50 bg-sky-500/20 text-sky-300'
                        : 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {needsControllers ? (
                      <Smartphone className="h-3 w-3 animate-pulse" />
                    ) : (
                      <Clock className="h-3 w-3 animate-pulse" />
                    )}
                    {needsControllers
                      ? `${formatLabel(progress.currentMatch?.mode ?? selectedMode)} · ${connectedCount} / ${mySlots.length} CONTROLLERS LINKED`
                      : progress.currentMatch
                        ? `${progress.currentMatch.roundTitle} · ${progress.currentMatch.label}`
                        : 'Waiting Area'}
                  </div>
                  <h1 className="animate-pulse font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                    {needsControllers ? 'CONNECTING CONTROLLERS' : 'BYE · STANDBY FOR NEXT ROOM'}
                  </h1>
                  <p className="max-w-2xl font-mono text-[11px] leading-snug text-slate-300">
                    {needsControllers ? (
                      <>
                        <strong className="text-white">{activeTeamName}</strong> is ready to pair.
                        Scan the QR code below on your team&apos;s phones ({connectedCount} of{' '}
                        {mySlots.length} linked) to connect controls!
                      </>
                    ) : (
                      <>
                        <strong className="text-white">{activeTeamName}</strong> is locked in on
                        this screen.{' '}
                        {progress.waitingOnMatch ? (
                          <>
                            Waiting for{' '}
                            <strong className="text-amber-300">
                              {progress.waitingOnMatch.label}
                            </strong>{' '}
                            ({progress.waitingOnMatch.homeTeam} vs{' '}
                            {progress.waitingOnMatch.awayTeam}) to finish — the winner will
                            automatically join your room here!
                          </>
                        ) : (
                          <>
                            All mobile phone controllers are paired — this screen updates
                            automatically as soon as your opponent joins!
                          </>
                        )}
                      </>
                    )}
                  </p>
                  {isByeTeam && tournamentState.tournamentStatus === 'STARTED' && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSetByeAi(true)}
                        className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-1.5 font-mono text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
                      >
                        Play vs AI (BYE Warmup)
                      </button>
                      <span className="font-mono text-[10px] text-emerald-300/90">
                        Even if you lose to AI, you still keep your BYE!
                      </span>
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            /* ACTIVE ROOM MATCHUP HEADER (Blind/Random Enemy: opponent name stays hidden as ??? until match starts!) */
            (() => {
              const revealEnemy =
                progress.currentMatch?.status === 'LIVE' ||
                progress.currentMatch?.status === 'FINISHED';
              const displayHome =
                progress.mySide === 'home' || revealEnemy
                  ? progress.currentMatch?.homeTeam
                  : '??? (RANDOM ENEMY)';
              const displayAway =
                progress.mySide === 'away' || revealEnemy
                  ? progress.currentMatch?.awayTeam
                  : '??? (RANDOM ENEMY)';
              return (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/45 bg-gradient-to-r from-sky-950/70 via-slate-900/95 to-[#2b130a]/80 px-5 py-3 shadow-2xl">
                  <div className="flex flex-col">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                      {progress.currentMatch?.roundTitle} · {progress.currentMatch?.label} ·{' '}
                      {formatLabel(progress.currentMatch?.mode ?? selectedMode)}
                    </span>
                    <div className="mt-0.5 flex items-center gap-3 font-display text-xl font-extrabold text-white sm:text-2xl">
                      <span className="text-sky-300">{displayHome}</span>
                      <span className="rounded-lg bg-slate-950/80 px-2.5 py-0.5 font-mono text-base text-white">
                        {progress.currentMatch?.scoreHome ?? 0} : {progress.currentMatch?.scoreAway ?? 0}
                      </span>
                      <span className="text-[#F05A1A]">{displayAway}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 font-bold text-emerald-300">
                      {revealEnemy ? `VS ${progress.opponentName}` : 'RANDOM ENEMY LOCKED · ???'}
                    </span>
                  </div>
                </div>
              );
            })()
          )}

          {/* MAIN GRID: LEFT = MOBILE QR CONTROLS, RIGHT = CONNECTED PHONES + AUTO-SYNCED BRACKET */}
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
            {/* LEFT: SCANNABLE MOBILE CONTROLS QR CODE */}
            <div className="flex min-h-0 flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#F05A1A]/45 bg-slate-900/95 p-4 text-center shadow-xl lg:col-span-5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#F05A1A]/40 bg-[#F05A1A]/15 px-3 py-0.5 font-mono text-[10px] font-bold uppercase text-[#F05A1A]">
                <Smartphone className="h-3.5 w-3.5" />
                Team Screen · {activeTeamName}
              </div>

              <div className="rounded-2xl bg-white p-2 shadow-xl">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Scan QR for ${activeTeamName} mobile controls`}
                    className="h-36 w-36"
                  />
                ) : (
                  <div className="h-36 w-36 animate-pulse rounded-xl bg-slate-200" />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-xs">
                <span className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-bold text-white">
                  ROOM CODE: <span className="text-[#F05A1A]">{activeRoomCode || '----'}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10.5px] font-bold ${
                    failoverHosting || managementRoomCode || hostStatus?.hostReady
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  <Wifi className="h-3 w-3" />
                  {failoverHosting
                    ? 'FAILOVER HOST LIVE'
                    : managementRoomCode
                      ? 'LINKED TO MANAGEMENT'
                      : hostStatus?.hostReady
                        ? 'QR LIVE'
                        : 'CONNECTING…'}
                </span>
              </div>

              <button
                type="button"
                onClick={handleCopyJoinUrl}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 py-1.5 font-mono text-xs font-bold text-sky-300 hover:bg-sky-500/25"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedLink ? 'Copied Mobile Controller Link!' : 'Copy Mobile Controller Link'}
              </button>

              <p className="font-mono text-[10px] leading-snug text-slate-400">
                Scan on your mobile phone for Erovoutika Pad / Joystick controls. When you win, this
                same screen automatically updates to your next room!
              </p>
            </div>

            {/* RIGHT: CONNECTED PHONES + LIVE BRACKET TRACKER */}
            <div className="flex min-h-0 flex-col gap-2.5 lg:col-span-7">
              {/* Team Phone Slots */}
              <div className="flex shrink-0 flex-col gap-2 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                  <div className="flex items-center gap-2">
                    <Smartphone className="h-4 w-4 text-[#F05A1A]" />
                    <h3 className="font-display text-sm font-extrabold text-white">
                      {activeTeamName} Controllers ({formatLabel(progress.currentMatch?.mode ?? selectedMode)})
                    </h3>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-extrabold ${
                      connectedCount >= mySlots.length && mySlots.length > 0
                        ? 'border-emerald-400/55 bg-emerald-500/15 text-emerald-200'
                        : connectedCount > 0
                          ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                          : 'border-rose-500/60 bg-rose-500/20 text-rose-200'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        connectedCount >= mySlots.length && mySlots.length > 0
                          ? 'bg-emerald-400'
                          : connectedCount > 0
                            ? 'bg-amber-400'
                            : 'animate-pulse bg-rose-400'
                      }`}
                    />
                    Controllers: {connectedCount}/{mySlots.length} Connected
                  </span>
                </div>

                <div
                  className={`grid gap-2 ${
                    controllerSlotStatuses.length === 1
                      ? 'grid-cols-1'
                      : controllerSlotStatuses.length === 2
                        ? 'grid-cols-2'
                        : 'grid-cols-3'
                  }`}
                >
                  {controllerSlotStatuses.map((s) => (
                    <div
                      key={s.slot}
                      className={`flex flex-col gap-1 rounded-xl border p-2.5 font-mono ${
                        s.connected
                          ? 'border-emerald-400/55 bg-emerald-500/12'
                          : 'border-rose-500/35 bg-slate-950/90'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase text-white">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              s.connected ? 'bg-emerald-400' : 'bg-rose-400'
                            }`}
                          />
                          {s.label}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9.5px] font-extrabold uppercase ${
                            s.ready
                              ? 'bg-emerald-500 text-slate-950'
                              : s.connected
                                ? 'bg-emerald-500/25 text-emerald-200'
                                : 'bg-amber-500/20 text-amber-200'
                          }`}
                        >
                          {s.ready ? 'READY' : s.connected ? 'CONNECTED' : 'NOT CONNECTED'}
                        </span>
                      </div>
                      <span className="truncate text-[10.5px] text-slate-300">
                        {s.playerName || (s.connected ? 'Phone Connected' : 'Scan QR to connect')}
                      </span>
                    </div>
                  ))}
                </div>

                {(connectedCount > 0 || tournamentProtected) && (
                  <button
                    type="button"
                    onClick={() => setTeamArenaOpen(true)}
                    className="mt-0.5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2 font-display text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400"
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    Enter Live 3D Arena
                  </button>
                )}
              </div>

              {/* Live Tournament Bracket Roster (Shows ONLY Team Name & Player Names — Enemies Stay Random/Hidden!) */}
              <div className="flex min-h-0 flex-1 flex-col gap-2 rounded-2xl border border-sky-400/35 bg-slate-900/90 p-3.5">
                <div className="flex shrink-0 items-center justify-between border-b border-slate-800 pb-1.5">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-sky-400" />
                    <h3 className="font-display text-sm font-extrabold text-white">
                      Live {formatLabel(selectedMode)} Bracket · Teams &amp; Players
                    </h3>
                  </div>
                  <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                    {formatTeamRoster.length} Team{formatTeamRoster.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
                  {formatTeamRoster.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-center font-mono text-[11px] text-slate-400">
                      No {formatLabel(selectedMode)} teams registered yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {formatTeamRoster.map((entry) => (
                        <div
                          key={entry.teamName}
                          className={`flex flex-col gap-1.5 rounded-xl border p-2.5 font-mono text-xs ${
                            entry.isMine
                              ? 'border-[#F05A1A] bg-[#F05A1A]/15 shadow-md shadow-[#F05A1A]/10'
                              : 'border-slate-800 bg-slate-950/75'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-display text-sm font-extrabold text-white">
                              {entry.teamName}
                            </span>
                            {entry.isMine && (
                              <span className="shrink-0 rounded bg-[#F05A1A] px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                                YOUR TEAM
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 text-[10px]">
                            {entry.players.length > 0 ? (
                              entry.players.map((pName, idx) => (
                                <span
                                  key={`${entry.teamName}-${idx}`}
                                  className="rounded-md border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.5 font-bold text-sky-200"
                                >
                                  {pName}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-500">Waiting for phone players…</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <p className="shrink-0 font-mono text-[10px] text-slate-400">
                  Matchups are drawn <strong className="text-amber-300">randomly</strong> once phones
                  connect — enemies stay hidden until match start!
                </p>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBracketModalOpen(true)}
                    className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-display text-xs font-extrabold text-slate-950 hover:bg-sky-400"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    Open Bracket
                  </button>
                  {!(tournamentProtected && progress.hasMoreFights) && (
                    <button
                      type="button"
                      onClick={() => setLeaveConfirmOpen(true)}
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3.5 py-2 font-mono text-xs font-bold text-rose-300 hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {!progress.hasMoreFights ? 'Leave Tournament' : 'Leave / Delete Team'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </main>
      )}

      {/* AUDITED LEAVE / BACK CONFIRMATION MODAL (Never silently deletes an active team during a started tournament!) */}
      {leaveConfirmOpen && activeTeamName && (() => {
        const isActiveInStarted = tournamentProtected && Boolean(progress?.hasMoreFights);
        const isFinishedOrElim = !progress?.hasMoreFights;
        const canDeleteInStandby =
          !tournamentProtected &&
          !tournamentState.tournamentLocked &&
          Boolean(progress?.hasMoreFights);

        return (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setLeaveConfirmOpen(false)}
            className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/85 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`flex w-full max-w-md flex-col gap-4 rounded-3xl border bg-slate-900 p-5 text-slate-100 shadow-2xl ${
                isActiveInStarted ? 'border-amber-400/50' : 'border-rose-500/45'
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  {isActiveInStarted ? (
                    <AlertTriangle className="h-5 w-5 text-amber-400" />
                  ) : (
                    <ArrowLeft className="h-5 w-5 text-rose-400" />
                  )}
                  <h2 className="font-display text-base font-extrabold text-white">
                    {isActiveInStarted
                      ? 'Leave Active Match Screen?'
                      : isFinishedOrElim
                        ? 'Leave Tournament Screen?'
                        : 'Leave Team Screen?'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setLeaveConfirmOpen(false)}
                  aria-label="Cancel"
                  className="cursor-pointer rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {isActiveInStarted ? (
                <div className="flex flex-col gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
                  <p>
                    The tournament is currently active. Leaving this screen will{' '}
                    <strong className="text-white">NOT delete {activeTeamName}</strong> from the
                    bracket or reset your score.
                  </p>
                  <p className="text-amber-200/90">
                    You (or a replacement PC) can return immediately anytime via{' '}
                    <strong className="text-emerald-300">Rejoin Existing Team / Match</strong>.
                  </p>
                </div>
              ) : isFinishedOrElim ? (
                <p className="text-xs leading-relaxed text-slate-300">
                  Your tournament matches for <strong className="text-white">{activeTeamName}</strong>{' '}
                  are complete. Your standings remain saved in Management.
                </p>
              ) : (
                <p className="text-xs leading-relaxed text-slate-300">
                  Accidental click? Stay in your room, leave the screen while keeping{' '}
                  <strong className="text-white">{activeTeamName}</strong> registered so you can
                  rejoin or swap PCs, or permanently remove the team from the standby bracket.
                </p>
              )}

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setLeaveConfirmOpen(false)}
                  className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center rounded-xl bg-emerald-500 py-2.5 font-display text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  {isActiveInStarted ? 'Stay in Match' : 'Continue Playing'}
                </button>

                <button
                  type="button"
                  onClick={handleLeaveScreenOnly}
                  className={
                    isFinishedOrElim
                      ? 'inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 py-2.5 font-mono text-xs font-extrabold text-sky-200 hover:bg-sky-500/25'
                      : 'inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-sky-400 bg-sky-500/20 px-3 py-2.5 font-mono text-xs font-extrabold text-sky-100 shadow-lg shadow-sky-500/10 hover:bg-sky-500/30'
                  }
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {isFinishedOrElim
                      ? 'Leave Tournament'
                      : 'Leave Screen Only (Keep Team in Bracket)'}
                  </span>
                  {!isFinishedOrElim && (
                    <span className="rounded-full border border-sky-300/50 bg-sky-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-200">
                      Safe
                    </span>
                  )}
                </button>

                {canDeleteInStandby && (
                  <div className="mt-1 border-t border-slate-800 pt-2">
                    <button
                      type="button"
                      onClick={handleDeleteActiveTeam}
                      className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 py-2 font-mono text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete {activeTeamName} from Standby Bracket
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* REJOIN EXISTING TEAM / MATCH MODAL (1v1, 2v2, AND 3v3 — Works even when LOCKED or STARTED!) */}
      {rejoinModalOpen && (() => {
        const effectiveRejoinFilter = isSumoPortal ? '2p-1v1' : rejoinFormatFilter;
        const filteredRejoin =
          effectiveRejoinFilter === 'all'
            ? rejoinableTeams
            : rejoinableTeams.filter((t) => t.mode === effectiveRejoinFilter);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rejoin-modal-title"
            onClick={() => setRejoinModalOpen(false)}
            className="fixed inset-0 z-[92] flex items-center justify-center bg-slate-950/85 p-3 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[88dvh] w-full max-w-2xl flex-col gap-3.5 overflow-hidden rounded-3xl border border-emerald-400/50 bg-slate-900 p-4 text-slate-100 shadow-2xl sm:p-5"
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
                    <RotateCcw className="h-5 w-5" />
                  </span>
                  <div>
                    <h2
                      id="rejoin-modal-title"
                      className="font-display text-lg font-extrabold text-white"
                    >
                      Rejoin Existing Team / Match
                    </h2>
                    <p className="font-mono text-[11px] text-slate-400">
                      Select your team below to restore your Team Screen, Live 3D Arena, and Phone
                      QR — even when the tournament is locked or live.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRejoinModalOpen(false)}
                  aria-label="Close Rejoin Modal"
                  className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Format Filter Pills (hidden in E-Sumo — strictly 1v1 Dohyo!) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {isSumoPortal ? (
                  <span className="inline-flex items-center rounded-lg border border-sky-400/45 bg-sky-500/15 px-3 py-1 font-mono text-[11px] font-extrabold uppercase text-sky-300">
                    1v1 Dohyo
                  </span>
                ) : (
                  <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-0.5 font-mono text-[11px]">
                    {(
                      [
                        { id: 'all', label: 'All', active: 'bg-slate-200 text-slate-950' },
                        { id: '2p-1v1', label: '1v1', active: 'bg-sky-500 text-slate-950' },
                        { id: '2v2-cpu', label: '2v2', active: 'bg-emerald-500 text-slate-950' },
                        { id: '3v3-cpu', label: '3v3', active: 'bg-[#F05A1A] text-white' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={`rejoin-filter-${cat.id}`}
                        type="button"
                        onClick={() => setRejoinFormatFilter(cat.id)}
                        className={`cursor-pointer rounded-lg px-3 py-1 font-extrabold uppercase transition-colors ${
                          rejoinFormatFilter === cat.id
                            ? cat.active
                            : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                )}
                <span className="font-mono text-[11px] font-bold text-slate-400">
                  {filteredRejoin.length} Active Team{filteredRejoin.length === 1 ? '' : 's'}
                </span>
              </div>

              {/* Active Team Cards */}
              <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
                {filteredRejoin.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-700 bg-slate-950/70 p-8 text-center font-mono text-xs text-slate-400">
                    <p className="font-bold text-slate-200">
                      {rejoinableTeams.length === 0
                        ? mgmtLinked
                          ? 'No active registered teams found in the current tournament yet.'
                          : 'Connecting to Management Hub to fetch active teams…'
                        : `No active ${formatLabel(rejoinFormatFilter as GameMode)} teams found.`}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Only non-eliminated teams with upcoming or live matches appear here.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {filteredRejoin.map((entry) => {
                      const fmtBadge =
                        entry.mode === '3v3-cpu'
                          ? 'border-[#F05A1A]/50 bg-[#F05A1A]/15 text-[#F05A1A]'
                          : entry.mode === '2v2-cpu'
                            ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                            : 'border-sky-400/50 bg-sky-500/15 text-sky-300';
                      return (
                        <div
                          key={`rejoin-item-${entry.mode}-${entry.teamName}-${entry.matchId}`}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/90 p-3.5 transition-colors hover:border-emerald-400/55"
                        >
                          <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${fmtBadge}`}
                              >
                                {formatLabel(entry.mode)}
                              </span>
                              <span className="truncate font-display text-base font-extrabold text-white">
                                {entry.teamName}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                                  entry.status === 'LIVE'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : entry.waitingForOpponent
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'bg-sky-500/20 text-sky-300'
                                }`}
                              >
                                {entry.status === 'LIVE' && (
                                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                                )}
                                {entry.status === 'LIVE'
                                  ? `LIVE · ${entry.scoreHome}–${entry.scoreAway}`
                                  : entry.waitingForOpponent
                                    ? 'WAITING FOR OPPONENT'
                                    : 'READY / STANDBY'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-400">
                              <span className="font-bold text-slate-300">{entry.roomLabel}</span>
                              <span>·</span>
                              <span>{entry.roundTitle}</span>
                              <span>·</span>
                              <span>
                                {entry.targetScore === null
                                  ? 'Deathmatch 3:00'
                                  : `Race to ${entry.targetScore}`}
                              </span>
                            </div>
                            {entry.players.length > 0 && (
                              <div className="mt-0.5 flex flex-wrap gap-1 font-mono text-[10px]">
                                {entry.players.map((p, idx) => (
                                  <span
                                    key={`rj-p-${entry.teamName}-${idx}`}
                                    className="rounded border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.5 font-bold text-sky-200"
                                  >
                                    {p}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRejoinTeam(entry)}
                            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 font-display text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400"
                          >
                            <span>Rejoin Team</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* READ-ONLY OPEN BRACKET, LEADERBOARD & PREVIOUS TOURNAMENTS MODAL */}
      {bracketModalOpen && (() => {
        const vis = tournamentState.visibility ?? DEFAULT_TOURNAMENT_VISIBILITY;
        const publicHistory = (tournamentState.archivedTournaments ?? []).filter(
          (rec) => rec.visibleToPublic !== false,
        );
        const allTabs: Array<{
          id: 'bracket' | 'leaderboard' | 'history';
          label: string;
          visible: boolean;
          tip: string;
        }> = [
          {
            id: 'bracket',
            label: 'Live Bracket',
            visible: vis.showBracket,
            tip: 'View live tournament matches and open 3D Spectate',
          },
          {
            id: 'leaderboard',
            label: 'Rankings',
            visible: vis.showLeaderboard,
            tip: 'View overall tournament rankings, W-L, and Goals For/Against',
          },
          {
            id: 'history',
            label: `History (${publicHistory.length})`,
            visible: vis.showHistory,
            tip: 'Browse completed tournaments by date and time window',
          },
        ];
        const effectiveTab = bracketViewTab;

        const filteredMatches =
          bracketCategoryTab === 'all'
            ? tournamentState.bracket
            : tournamentState.bracket.filter((m) => m.mode === bracketCategoryTab);
        const leaderboardEntries = computeTournamentLeaderboard(
          tournamentState.bracket,
          bracketCategoryTab,
        );
        const crownedGrandFinal = filteredMatches.find(
          (m) =>
            isGrandFinalMatch(m) &&
            m.status === 'FINISHED' &&
            m.winner !== null,
        );
        const crownedChampion =
          crownedGrandFinal && crownedGrandFinal.winner
            ? crownedGrandFinal.winner === 'home'
              ? crownedGrandFinal.homeTeam
              : crownedGrandFinal.awayTeam
            : null;

        return (
          <div
            onClick={() => setBracketModalOpen(false)}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-[#060b16]/92 p-3 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex h-[88dvh] max-h-[88dvh] w-full max-w-5xl flex-col gap-3.5 overflow-hidden rounded-3xl border border-sky-400/40 bg-slate-900 p-4 text-slate-100 shadow-2xl sm:p-5"
            >
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Trophy className="h-5 w-5 text-amber-400" />
                  <h2 className="font-display text-lg font-extrabold text-white">
                    Tournament Hub
                  </h2>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-300">
                    View Only
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* View Switcher Tabs */}
                  <div className="flex items-center gap-0.5 rounded-xl border border-slate-700 bg-slate-950 p-0.5 font-mono text-[11px]">
                    {allTabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setBracketViewTab(tab.id)}
                        title={tab.visible ? tab.tip : `${tab.label} is currently hidden by Management`}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-extrabold transition-colors ${
                          effectiveTab === tab.id
                            ? tab.id === 'leaderboard'
                              ? 'bg-amber-400 text-slate-950'
                              : tab.id === 'history'
                                ? 'bg-emerald-400 text-slate-950'
                                : 'bg-sky-400 text-slate-950'
                            : tab.visible
                              ? 'text-slate-400 hover:text-white'
                              : 'text-slate-600 hover:text-slate-400'
                        }`}
                      >
                        {!tab.visible && <Lock className="h-3 w-3" />}
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setBracketModalOpen(false);
                      setPlayerHistoryOpen(true);
                    }}
                    title="Open My Personal History & Export PDF"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-200 transition-colors hover:bg-amber-500/25 hover:text-white"
                  >
                    <History className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">My History &amp; PDF</span>
                    <span className="sm:hidden">PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBracketModalOpen(false)}
                    aria-label="Close Bracket"
                    title="Close Tournament Hub"
                    className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Category Filter Tabs (Only shown if multiple formats exist in this bracket!) */}
              {effectiveTab !== 'history' &&
                ((effectiveTab === 'bracket' && vis.showBracket) ||
                  (effectiveTab === 'leaderboard' && vis.showLeaderboard)) &&
                (() => {
                  const uniqueModes = new Set(tournamentState.bracket.map((m) => m.mode));
                  const showCategoryBar = uniqueModes.size > 1;
                  if (!showCategoryBar && !crownedChampion) return null;
                  return (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                  {showCategoryBar ? (
                  <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-0.5 font-mono text-[11px]">
                    {(
                      [
                        { id: 'all', label: 'All', active: 'bg-slate-200 text-slate-950' },
                        { id: '2p-1v1', label: '1v1', active: 'bg-sky-500 text-slate-950' },
                        { id: '2v2-cpu', label: '2v2', active: 'bg-emerald-500 text-slate-950' },
                        { id: '3v3-cpu', label: '3v3', active: 'bg-[#F05A1A] text-white' },
                      ] as const
                    )
                      .filter((cat) => !isSumoPortal || cat.id === 'all' || cat.id === '2p-1v1')
                      .map((cat) => (
                      <button
                        key={`portal-cat-${cat.id}`}
                        type="button"
                        onClick={() => setBracketCategoryTab(cat.id)}
                        className={`cursor-pointer rounded-lg px-3 py-1 font-extrabold uppercase transition-colors ${
                          bracketCategoryTab === cat.id
                            ? cat.active
                            : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  ) : (
                    <div />
                  )}
                  {crownedChampion && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 font-mono text-[11px] font-extrabold text-amber-300">
                      <Crown className="h-3.5 w-3.5" />
                      CHAMPION: {crownedChampion}
                    </span>
                  )}
                </div>
                  );
                })()}

              {/* Modal Body */}
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pr-0.5">
                {effectiveTab === 'bracket' && !vis.showBracket ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-rose-500/40 bg-slate-950/70 p-10 text-center font-mono text-xs text-slate-300">
                    <Lock className="h-6 w-6 text-rose-400" />
                    <strong className="text-sm text-white">
                      Bracket is currently hidden by Management
                    </strong>
                    <span className="text-slate-400">
                      Live bracket visibility has been paused by the tournament organizer.
                    </span>
                  </div>
                ) : effectiveTab === 'leaderboard' && !vis.showLeaderboard ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-rose-500/40 bg-slate-950/70 p-10 text-center font-mono text-xs text-slate-300">
                    <Lock className="h-6 w-6 text-rose-400" />
                    <strong className="text-sm text-white">
                      Leaderboard is currently hidden by Management
                    </strong>
                    <span className="text-slate-400">
                      Standings visibility has been paused by the tournament organizer.
                    </span>
                  </div>
                ) : effectiveTab === 'history' && !vis.showHistory ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-rose-500/40 bg-slate-950/70 p-10 text-center font-mono text-xs text-slate-300">
                    <Lock className="h-6 w-6 text-rose-400" />
                    <strong className="text-sm text-white">
                      Previous Tournaments are currently hidden by Management
                    </strong>
                    <span className="text-slate-400">
                      Tournament history visibility has been paused by the organizer.
                    </span>
                  </div>
                ) : effectiveTab === 'leaderboard' ? (
                  leaderboardEntries.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center font-mono text-xs text-slate-400">
                      No teams recorded yet for this category. Standings appear live once matches begin.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/85">
                      <table className="w-full text-left font-mono text-xs">
                        <thead className="border-b border-slate-800 bg-slate-900/90 text-[10px] uppercase tracking-wider text-slate-400">
                          <tr>
                            <th className="px-3.5 py-2.5">Rank</th>
                            <th className="px-3.5 py-2.5">Team / Player</th>
                            <th
                              className="group relative cursor-help px-3.5 py-2.5 text-center underline decoration-dotted underline-offset-4"
                              title="Wins – Losses (Total matches won and lost)"
                            >
                              W - L
                              <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold normal-case tracking-normal text-slate-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                                Wins – Losses (Total matches won and lost)
                              </span>
                            </th>
                            <th
                              className="group relative cursor-help px-3.5 py-2.5 text-center underline decoration-dotted underline-offset-4"
                              title="Goals For (Total goals scored)"
                            >
                              GF
                              <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold normal-case tracking-normal text-slate-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                                Goals For (Total goals scored)
                              </span>
                            </th>
                            <th
                              className="group relative cursor-help px-3.5 py-2.5 text-center underline decoration-dotted underline-offset-4"
                              title="Goals Against (Total goals conceded)"
                            >
                              GA
                              <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold normal-case tracking-normal text-slate-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                                Goals Against (Total goals conceded)
                              </span>
                            </th>
                            <th
                              className="group relative cursor-help px-3.5 py-2.5 text-center underline decoration-dotted underline-offset-4"
                              title="Goal Difference (Goals For minus Goals Against)"
                            >
                              GD
                              <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold normal-case tracking-normal text-slate-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                                Goal Difference (Goals For minus Goals Against)
                              </span>
                            </th>
                            <th className="px-3.5 py-2.5 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {leaderboardEntries.map((row) => (
                            <tr key={`portal-lb-${row.teamName}`} className="hover:bg-slate-900/60">
                              <td className="px-3.5 py-2.5 font-extrabold text-amber-300">
                                #{row.rank}
                              </td>
                              <td className="px-3.5 py-2.5 font-bold text-white">
                                {row.teamName}
                              </td>
                              <td className="px-3.5 py-2.5 text-center font-bold text-slate-200">
                                {row.wins} - {row.losses}
                              </td>
                              <td className="px-3.5 py-2.5 text-center text-emerald-300">
                                {row.goalsFor}
                              </td>
                              <td className="px-3.5 py-2.5 text-center text-slate-400">
                                {row.goalsAgainst}
                              </td>
                              <td
                                className={`px-3.5 py-2.5 text-center font-bold ${
                                  row.goalDiff > 0
                                    ? 'text-emerald-300'
                                    : row.goalDiff < 0
                                      ? 'text-rose-400'
                                      : 'text-slate-400'
                                }`}
                              >
                                {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                              </td>
                              <td className="px-3.5 py-2.5 text-right">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                    row.status === 'CHAMPION'
                                      ? 'bg-amber-400/20 text-amber-300'
                                      : row.status === 'FINALIST'
                                        ? 'bg-sky-500/20 text-sky-300'
                                        : row.status === 'ACTIVE'
                                          ? 'bg-emerald-500/20 text-emerald-300'
                                          : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  {row.status === 'CHAMPION' && <Crown className="h-3 w-3" />}
                                  {row.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : effectiveTab === 'history' ? (
                  publicHistory.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center font-mono text-xs text-slate-400">
                      No previous tournaments published yet.
                    </div>
                  ) : (() => {
                    const uniqueDates = Array.from(
                      new Set(
                        publicHistory.map(
                          (r) =>
                            r.eventDate ||
                            new Date(r.completedAt).toISOString().slice(0, 10),
                        ),
                      ),
                    ).sort((a, b) => b.localeCompare(a));
                    const filteredHistory =
                      portalHistoryDateFilter === 'all'
                        ? publicHistory
                        : publicHistory.filter(
                            (r) =>
                              (r.eventDate ||
                                new Date(r.completedAt).toISOString().slice(0, 10)) ===
                              portalHistoryDateFilter,
                          );

                    return (
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 text-slate-400">
                            <Calendar className="h-3.5 w-3.5 text-amber-400" />
                            <span>Date:</span>
                            <select
                              value={portalHistoryDateFilter}
                              onChange={(e) => {
                                setPortalHistoryDateFilter(e.target.value);
                                setSelectedArchivedId(null);
                              }}
                              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-white outline-none focus:border-amber-400"
                            >
                              <option value="all">All Dates ({publicHistory.length})</option>
                              {uniqueDates.map((d) => (
                                <option key={`portal-date-${d}`} value={d}>
                                  {formatEventDate(d)}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="inline-flex items-center gap-1.5 text-slate-400">
                            <Clock className="h-3.5 w-3.5 text-sky-400" />
                            <span>Tournament:</span>
                            <select
                              value={selectedArchivedId ?? ''}
                              onChange={(e) => setSelectedArchivedId(e.target.value || null)}
                              className="max-w-[260px] rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-white outline-none focus:border-sky-400"
                            >
                              <option value="">All ({filteredHistory.length})</option>
                              {filteredHistory.map((r) => (
                                <option key={`portal-sel-${r.id}`} value={r.id}>
                                  {(r.eventName || r.label)} ·{' '}
                                  {formatScheduleWindow(r.startTime, r.endTime)}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <span className="text-[10px] text-slate-500">
                          {filteredHistory.length} tournament{filteredHistory.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      {filteredHistory.map((rec) => {
                        const expanded = selectedArchivedId === rec.id;
                        const recDate =
                          rec.eventDate || new Date(rec.completedAt).toISOString().slice(0, 10);
                        return (
                          <div
                            key={`portal-hist-${rec.id}`}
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
                                  {formatLabel(rec.format)}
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
                              <button
                                type="button"
                                onClick={() => setSelectedArchivedId(expanded ? null : rec.id)}
                                className="cursor-pointer rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 font-mono text-[10px] font-extrabold text-sky-300 hover:bg-sky-500/25"
                              >
                                {expanded ? 'Hide Details' : 'View Bracket & Leaderboard'}
                              </button>
                            </div>

                            {expanded && (
                              <div className="grid grid-cols-1 gap-3 border-t border-slate-800 pt-3 lg:grid-cols-2">
                                <div className="flex flex-col gap-1.5">
                                  <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                                    Bracket Results
                                  </span>
                                  {rec.matches.map((m) => (
                                    <div
                                      key={`hist-m-${rec.id}-${m.id}`}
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
                                <div className="flex flex-col gap-1.5">
                                  <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                                    Overall Leaderboard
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
                                          <tr key={`hist-lb-${rec.id}-${row.teamName}`}>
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
                  })()
                ) : (() => {
                  if (filteredMatches.length === 0) {
                    return (
                      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center font-mono text-xs text-slate-400">
                        No {bracketCategoryTab === 'all' ? '' : `${formatLabel(bracketCategoryTab)} `}
                        matches in the bracket yet.
                      </div>
                    );
                  }
                  const bracketNodes: ManagementBracketNode[] = filteredMatches.map((m) => ({
                    ...m,
                    roomCode: tournamentState.roomCodesByMatchId?.[m.id] ?? null,
                  }));
                  return (
                    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
                      <ManagementStyleBracket
                        nodes={bracketNodes}
                        myTeamName={activeTeamName || progress?.myTeamName}
                        highlightMatchId={progress?.currentMatch?.id}
                        layoutKey={`portal-${bracketCategoryTab}-${bracketNodes.length}`}
                        autoFit
                        className="min-h-0 flex-1"
                        getStatusBadge={(node) =>
                          progress?.currentMatch?.id === node.id && node.status !== 'FINISHED'
                            ? { label: 'YOUR ROOM', tone: 'orange' }
                            : null
                        }
                        renderCardFooter={(node) => {
                          const roomCode = node.roomCode;
                          if (!roomCode || node.isBye) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                setInlineSpecCamera('overhead');
                                setInlineSpecFlipped(false);
                                setInlineSpectateTarget({
                                  roomCode,
                                  label: node.label,
                                  mode: node.mode ?? '2p-1v1',
                                  homeTeam: node.homeTeam,
                                  awayTeam: node.awayTeam,
                                });
                              }}
                              className="inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-md border border-sky-400/50 bg-sky-500/20 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-sky-200 hover:bg-sky-500/35"
                              title={`Watch ${node.label} live in 3D`}
                            >
                              <Eye className="h-2.5 w-2.5" />
                              Spectate
                            </button>
                          );
                        }}
                      />

                      {crownedChampion && vis.showLeaderboard && leaderboardEntries.length > 0 && (
                        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-slate-950/90 px-3.5 py-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                            <Crown className="h-3.5 w-3.5" />
                            Champion: {crownedChampion}
                          </span>
                          <button
                            type="button"
                            onClick={() => setBracketViewTab('leaderboard')}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 font-mono text-[10.5px] font-extrabold text-amber-200 hover:bg-amber-500/25 hover:text-white"
                          >
                            View Full Rankings →
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        );
      })()}

      {/* INLINE PC/LAPTOP 3D SPECTATOR MODAL (Opened from any Bracket Match Card) */}
      {inlineSpectateTarget && (
        <div
          onClick={() => setInlineSpectateTarget(null)}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/90 p-3 sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[84dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-sky-400/50 bg-slate-950 shadow-2xl"
          >
            {/* Top Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                  <Eye className="h-3 w-3" />
                  LIVE 3D SPECTATE · {inlineSpectateTarget.label}
                </span>
                <span className="font-mono text-[11px] font-bold text-slate-300">
                  CODE: <strong className="text-amber-300">{inlineSpectateTarget.roomCode}</strong>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-extrabold uppercase ${
                    inlineSpecConn === 'connected'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {inlineSpecConn === 'connected' ? 'LIVE' : 'CONNECTING…'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => setInlineSpecCamera((c) => nextCameraMode(c))}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-bold text-slate-200 hover:bg-slate-800"
                >
                  <Camera className="h-3 w-3 text-sky-400" />
                  {cameraModeLabel(inlineSpecCamera)}
                </button>
                <button
                  type="button"
                  onClick={() => setInlineSpecFlipped((f) => !f)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 font-bold ${
                    inlineSpecFlipped
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <FlipHorizontal2 className="h-3 w-3 text-sky-400" />
                  Flip
                </button>
                <button
                  type="button"
                  onClick={() => setInlineSpectateTarget(null)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-bold text-slate-200 hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                  Close
                </button>
              </div>
            </div>

            {/* Live 3D Canvas + Overlays */}
            <div className="relative min-h-0 flex-1 overflow-hidden">
              <div ref={inlineSpecCanvasRef} className="h-full w-full" />

              {inlineSpecHud && (
                <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex items-center justify-between px-4">
                  <div className="inline-flex items-center gap-2 rounded-xl border border-sky-400/40 bg-sky-950/92 px-3 py-1.5 font-mono text-xs font-extrabold text-sky-300">
                    <span>{inlineSpecHud.teamHome}</span>
                    <span className="text-white">{inlineSpecHud.scoreHome}</span>
                  </div>
                  <div className="rounded-xl border border-white/15 bg-slate-950/92 px-3.5 py-1.5 font-mono text-xs font-extrabold text-white">
                    {inlineSpecHud.overtime
                      ? 'OT · GOLDEN GOAL'
                      : `${Math.floor(inlineSpecHud.timeRemaining / 60)}:${String(
                          Math.floor(inlineSpecHud.timeRemaining % 60),
                        ).padStart(2, '0')}`}
                  </div>
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[#F05A1A]/45 bg-[#26120b]/92 px-3 py-1.5 font-mono text-xs font-extrabold text-[#F05A1A]">
                    <span className="text-white">{inlineSpecHud.scoreAway}</span>
                    <span>{inlineSpecHud.teamAway}</span>
                  </div>
                </div>
              )}

              {inlineSpecHud?.phase === 'PAUSED' && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/65">
                  <div className="flex flex-col items-center gap-1.5 rounded-3xl border-2 border-amber-400/80 bg-slate-900/95 px-8 py-5 text-center shadow-2xl">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.22em] text-amber-300">
                      <Pause className="h-3.5 w-3.5" />
                      MATCH PAUSED BY MANAGEMENT
                    </span>
                    <span className="font-display text-4xl font-black tracking-widest text-white">
                      PAUSED
                    </span>
                  </div>
                </div>
              )}

              {inlineSpecHud?.phase === 'COUNTDOWN' && inlineSpecHud.countdownInt > 0 && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                  <div className="rounded-2xl border-2 border-sky-400/80 bg-slate-950/90 px-8 py-4 font-display text-6xl font-black text-white shadow-2xl">
                    {inlineSpecHud.countdownInt}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* UNIFIED WIN / LOSE + LIVE BRACKET POPUP ON PC (Green Win / Red X)    */}
      {/* ==================================================================== */}
      {pcOutcomeModal && (
        <TournamentOutcomeBracketModal
          outcome={pcOutcomeModal.outcome}
          myTeamName={progress?.myTeamName || activeTeamName}
          homeTeam={pcOutcomeModal.homeTeam}
          awayTeam={pcOutcomeModal.awayTeam}
          scoreHome={pcOutcomeModal.scoreHome}
          scoreAway={pcOutcomeModal.scoreAway}
          matchLabel={pcOutcomeModal.matchLabel}
          nextRoomLabel={pcOutcomeModal.nextRoomLabel}
          opponentAlreadyHere={pcOutcomeModal.opponentAlreadyHere}
          subtitle={pcOutcomeModal.subtitle}
          bracket={formatBracket}
          highlightMatchId={pcOutcomeModal.matchId}
          destMatchId={pcOutcomeModal.destMatchId}
          autoTransition={pcOutcomeModal.outcome === 'win' || pcOutcomeModal.hasMoreFights}
          pauseAutoTransition={bracketModalOpen || playerHistoryOpen}
          isFullscreen={duelFullscreen}
          onEnterNextRoom={
            pcOutcomeModal.outcome === 'win' || pcOutcomeModal.hasMoreFights
              ? enterNextRoomFromOutcome
              : undefined
          }
          onViewPodium={
            podiumPlacers
              ? () => {
                  setPcOutcomeModal(null);
                  setPodiumOpen(true);
                }
              : undefined
          }
          onViewRankingHistory={() => {
            setBracketViewTab('leaderboard');
            setBracketModalOpen(true);
          }}
          onWatchLive={
            !pcOutcomeModal.hasMoreFights && pcOutcomeModal.outcome === 'lose'
              ? openLiveMatchSpectator
              : undefined
          }
          onDismiss={
            !pcOutcomeModal.hasMoreFights
              ? () => setPcOutcomeModal(null)
              : undefined
          }
          onExit={
            !pcOutcomeModal.hasMoreFights
              ? () => {
                  setPcOutcomeModal(null);
                  clearPortalTeamSession();
                  clearPortalNav();
                  destroyHost();
                  onBack();
                }
              : undefined
          }
        />
      )}

      {/* ==================================================================== */}
      {/* 5.0s DRAMATIC VS. FACE-OFF OVERLAY (Tournament Start & Next Rooms)   */}
      {/* Mounted inside portalRootRef so duelFullscreen never exits!          */}
      {/* ==================================================================== */}
      <VersusFaceOffOverlay
        open={Boolean(vsOverlayData)}
        gameType={isSumoPortal ? 'sumo' : 'soccer'}
        bannerLabel={vsOverlayData?.bannerLabel}
        stakesSubline={vsOverlayData?.stakesSubline}
        homeTeam={vsOverlayData?.homeTeam ?? 'HOME'}
        awayTeam={vsOverlayData?.awayTeam ?? 'AWAY'}
        homePlayerName={vsOverlayData?.homePlayerName}
        awayPlayerName={vsOverlayData?.awayPlayerName}
        homeBodyColor={vsOverlayData?.homeBodyColor}
        homeArmColor={vsOverlayData?.homeArmColor}
        awayBodyColor={vsOverlayData?.awayBodyColor}
        awayArmColor={vsOverlayData?.awayArmColor}
        durationMs={5000}
        isFullscreen={duelFullscreen}
        onComplete={() => setVsOverlayData(null)}
      />

      {/* ==================================================================== */}
      {/* SPORTS 3-STEP CHAMPION PODIUM CEREMONY (1st Gold, 2nd Silver, 3rd)   */}
      {/* Mounted inside portalRootRef so duelFullscreen never exits!          */}
      {/* ==================================================================== */}
      {podiumPlacers && (
        <ChampionPodiumOverlay
          open={podiumOpen}
          gameType={isSumoPortal ? 'sumo' : 'soccer'}
          tournamentName={
            tournamentState.eventMeta?.eventName?.trim() ||
            (isSumoPortal ? 'E-SUMO CHAMPIONSHIP' : 'E-ROBOT SOCCER CHAMPIONSHIP')
          }
          first={podiumPlacers.first}
          second={podiumPlacers.second}
          third={podiumPlacers.third}
          isFullscreen={duelFullscreen}
          onViewBracket={() => {
            setPodiumOpen(false);
            if (lastGrandFinalOutcomeRef.current) {
              setPcOutcomeModal(lastGrandFinalOutcomeRef.current);
            } else {
              setBracketViewTab('bracket');
              setBracketModalOpen(true);
            }
          }}
          onViewRankingHistory={() => {
            setBracketViewTab('leaderboard');
            setBracketModalOpen(true);
          }}
          onClose={() => setPodiumOpen(false)}
          onLeave={() => {
            setPodiumOpen(false);
            setPcOutcomeModal(null);
            clearPortalTeamSession();
            clearPortalNav();
            destroyHost();
            onBack();
          }}
        />
      )}

      {/* ROOM / TOURNAMENT DELETED OR PLAYER REMOVED BY MANAGEMENT MODAL -> BACK TO CHOOSE YOUR ROLE */}
      {roomDeletedNotice && (() => {
        const noticeMeta = getRoomNoticeMeta(roomDeletedNotice);
        return (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[99] flex items-center justify-center bg-slate-950/90 p-4"
          >
            <div className="flex w-full max-w-md flex-col items-center gap-3.5 rounded-3xl border border-rose-500/45 bg-slate-900 p-6 text-center text-slate-100 shadow-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1 font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] text-rose-300">
                {noticeMeta.badge}
              </span>
              <h3 className="font-display text-xl font-extrabold text-white">
                {noticeMeta.title}
              </h3>
              <p className="font-mono text-xs leading-relaxed text-slate-300">
                {roomDeletedNotice}
              </p>
              <button
                type="button"
                onClick={() => {
                  setRoomDeletedNotice(null);
                  setKickedNotice(null);
                  clearPortalTeamSession();
                  clearPortalNav();
                  try {
                    window.sessionStorage.removeItem('eira_soccer_public_choice_v1');
                  } catch {
                    // ignore
                  }
                  onBack();
                }}
                className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-3 font-display text-sm font-extrabold text-slate-950 transition-colors hover:bg-sky-400"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Choose Your Role
              </button>
            </div>
          </div>
        );
      })()}
      <PlayerHistoryModal
        open={playerHistoryOpen}
        onClose={() => setPlayerHistoryOpen(false)}
        defaultGame={isSumoPortal ? 'sumo' : 'soccer'}
      />
    </div>
  );
}
