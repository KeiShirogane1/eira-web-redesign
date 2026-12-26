import type {
  ArenaBackdropId,
  CameraMode,
  ControlMode,
  GameMode,
  MatchPhase,
  PlayerSlot,
  RepairProgress,
  RobotColor,
  TeamSide,
  TournamentControlPolicy,
} from './types';
import { getManagementHubPeerId } from './tournament/tournamentTypes';

/** Live Cloudflare Workers + Durable Objects WebSocket Relay (global edge, <20ms, 100+ players) */
export const CLOUDFLARE_RELAY_WS_BASE: string =
  (import.meta.env?.VITE_RELAY_WS_URL as string | undefined)?.replace(/\/+$/, '') ||
  'wss://erovoutika-relay.jrmanaay999.workers.dev';

const LAN_RELAY_STORAGE_KEY = 'eira_lan_relay_ws_v1';

function isLocalLanHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local')
  ) {
    return true;
  }
  if (host.startsWith('192.168.') || host.startsWith('10.')) {
    return true;
  }
  return /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
}

/**
 * Resolve active WebSocket relay base URL.
 * Supports onsite venue LAN mode via `?relay=ws://<venue-ip>:8787` (saved in sessionStorage
 * and automatically propagated into all QR join & spectator URLs for <2ms local LAN ping!),
 * and automatically defaults to `ws://<lan-host>:8787` when served over plain HTTP on a LAN IP.
 */
export function getActiveRelayWsBase(): string {
  if (typeof window !== 'undefined') {
    try {
      const qs = new URLSearchParams(window.location.search);
      const qRelay = qs.get('relay')?.trim();
      if (qRelay) {
        if (qRelay.toLowerCase() === 'cloud' || qRelay.toLowerCase() === 'default') {
          window.sessionStorage.removeItem(LAN_RELAY_STORAGE_KEY);
          return CLOUDFLARE_RELAY_WS_BASE;
        }
        if (/^wss?:\/\//i.test(qRelay)) {
          const clean = qRelay.replace(/\/+$/, '');
          window.sessionStorage.setItem(LAN_RELAY_STORAGE_KEY, clean);
          return clean;
        }
      }
      const saved = window.sessionStorage.getItem(LAN_RELAY_STORAGE_KEY)?.trim();
      if (saved && /^wss?:\/\//i.test(saved)) {
        return saved.replace(/\/+$/, '');
      }
      if (window.location.protocol === 'http:' && isLocalLanHostname(window.location.hostname)) {
        return `ws://${window.location.hostname}:8787`;
      }
    } catch {
      // ignore storage errors
    }
  }
  return CLOUDFLARE_RELAY_WS_BASE;
}

export function isLanRelayActive(): boolean {
  return getActiveRelayWsBase() !== CLOUDFLARE_RELAY_WS_BASE;
}

export function getActiveRelayHttpBase(): string {
  const wsBase = getActiveRelayWsBase();
  if (wsBase.startsWith('wss://')) return `https://${wsBase.slice(6)}`;
  if (wsBase.startsWith('ws://')) return `http://${wsBase.slice(5)}`;
  return wsBase;
}

export interface RelayLiveRoomEntry {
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

export function publishLiveRoomToRelay(entry: RelayLiveRoomEntry): void {
  if (typeof window === 'undefined') return;
  try {
    void fetch(`${getActiveRelayHttpBase()}/api/live-rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore
  }
}

export function removeLiveRoomFromRelay(roomCode: string): void {
  if (typeof window === 'undefined') return;
  const clean = sanitizeRoomCode(roomCode);
  if (clean.length < 4) return;
  try {
    void fetch(`${getActiveRelayHttpBase()}/api/live-rooms/${encodeURIComponent(clean)}`, {
      method: 'DELETE',
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore
  }
}

export async function fetchLiveRoomsFromRelay(): Promise<RelayLiveRoomEntry[]> {
  if (typeof window === 'undefined') return [];
  try {
    const res = await fetch(`${getActiveRelayHttpBase()}/api/live-rooms`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { rooms?: RelayLiveRoomEntry[] };
    return Array.isArray(data?.rooms)
      ? data.rooms.filter((r) => (r as { category?: string })?.category !== 'mazebot')
      : [];
  } catch {
    return [];
  }
}

export type { PlayerSlot };
export type ControllerAction =
  | 'pause'
  | 'camera'
  | 'flip_camera'
  | 'start'
  | 'restart'
  | 'queue_again'
  | 'queue_menu'
  | 'queue_transfer_p2'
  | 'repair_progress'
  | 'repair_complete'
  | 'screen_audio';

export interface RestartVoteInfo {
  agreed: number;
  total: number;
  secondsLeft: number;
  votedSlots: PlayerSlot[];
}

export interface PlayerProfile {
  slot: PlayerSlot;
  playerName: string;
  teamName?: string;
  bodyColor: RobotColor;
  armColor: RobotColor;
  /** Persistent device/session reconnect ID so reloads & sleep/wake reclaim their own slot without SLOT_TAKEN */
  clientReconnectId?: string;
}

export interface LobbySlotInfo {
  slot: PlayerSlot;
  connected: boolean;
  ready: boolean;
  playerName: string;
  bodyColor: RobotColor;
  armColor: RobotColor;
}

export interface LobbySnapshot {
  mode: GameMode;
  matchPhase: MatchPhase;
  teamNames: { home: string; away: string };
  waitingForOpponent?: boolean;
  roomLabel?: string;
  matchTitle?: string;
  matchStakes?: string;
  matchTone?: 'gold' | 'bronze' | 'emerald' | 'sky';
  allowPlayerPause?: boolean;
  /** Live post-match multi-player restart vote (e.g. 5/6 agreed · 8s left) */
  restartVote?: RestartVoteInfo | null;
  /** Online tournament gate: false = standby (READY locked) until Management starts tournament */
  tournamentStarted?: boolean;
  /** 3 | 2 | 1 = tournament starting countdown, 0 = "TOURNAMENT STARTED!" flash, null = idle */
  tournamentCountdown?: 3 | 2 | 1 | 0 | null;
  /** True when this room is an Online 1v1 Queue match (changes phone GAME_OVER buttons to Queue Again / Main Menu) */
  isQueueMatch?: boolean;
  /** Active desktop camera mode (or per-slot for independent Host/Guest Queue screens) */
  cameraMode?: CameraMode;
  cameraModeBySlot?: Partial<Record<PlayerSlot, CameraMode>>;
  /** 180° Flipped Overhead POV (puts Blue/Away on the Left so both players play Left -> Right!) */
  flippedOverhead?: boolean;
  flippedOverheadBySlot?: Partial<Record<PlayerSlot, boolean>>;
  /** True when the host PC/laptop screen is muted (signals connected Phone Controllers to auto-play audio) */
  screenMuted?: boolean;
  /** Per-side PC/laptop screen mute state in 2-screen Tournament rooms (home vs away) */
  screenMutedBySide?: { home?: boolean; away?: boolean };
  /** Signal from Host to Guest PC when Guest's phone controller taps Queue Again or Main Menu */
  guestQueueSignal?: 'queue_again' | 'queue_menu' | null;
  /** Currently broken robot slots & their live pit-stop repair progress */
  brokenSlots?: Partial<Record<PlayerSlot, RepairProgress>>;
  /** Tournament control mode policy ('any' = player can choose, 'joystick' / 'erovoutika' = locked, no PC keyboard) */
  controlPolicy?: TournamentControlPolicy;
  slots: Record<PlayerSlot, LobbySlotInfo>;
}

export interface ControllerJoinPacket {
  kind: 'join';
  slot: PlayerSlot;
  playerName: string;
  teamName?: string;
  bodyColor: RobotColor;
  armColor: RobotColor;
  clientReconnectId?: string;
}

export interface ControllerProfilePacket {
  kind: 'profile';
  slot: PlayerSlot;
  playerName: string;
  teamName?: string;
  bodyColor: RobotColor;
  armColor: RobotColor;
}

export interface ControllerDrivePacket {
  kind: 'drive';
  slot: PlayerSlot;
  throttle: number;
  turn: number;
  speedLevel: number;
  active: boolean;
  controlMode?: ControlMode;
}

export interface ControllerActionPacket {
  kind: 'action';
  slot: PlayerSlot;
  action: ControllerAction;
  /** Optional string payload (e.g. Guest's new pre-queue room code for seamless Queue Again phone transfer) */
  payload?: string;
}

export interface ControllerReadyPacket {
  kind: 'ready';
  slot: PlayerSlot;
  ready: boolean;
}

export interface ControllerPingPacket {
  kind: 'ping';
  slot: PlayerSlot | null;
}

export interface SpectatorSubscribePacket {
  kind: 'spectate';
}

export interface RtcSignalPacket {
  kind: 'rtc_signal';
  signal: {
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
  };
}

export type PhonePacket =
  | ControllerJoinPacket
  | ControllerProfilePacket
  | ControllerDrivePacket
  | ControllerActionPacket
  | ControllerReadyPacket
  | ControllerPingPacket
  | SpectatorSubscribePacket
  | RtcSignalPacket;

export interface SpectatorRoomDirectoryItem {
  roomId: number;
  label: string;
  roomCode: string;
  teamHome: string;
  teamAway: string;
  scoreHome: number;
  scoreAway: number;
  phase: MatchPhase;
}

export interface SpectatorBracketItem {
  id: string;
  roundIndex: number;
  roundTitle: string;
  label: string;
  roomCode: string | null;
  mode: GameMode;
  targetScore: number | null;
  homeTeam: string;
  awayTeam: string;
  scoreHome: number;
  scoreAway: number;
  isBye: boolean;
  status: 'WAITING' | 'POSITIONING' | 'LIVE' | 'FINISHED';
  winner: 'home' | 'away' | null;
}

export interface SpectatorStateSnapshot {
  roomCode: string;
  gameType?: 'soccer' | 'sumo';
  sumoPhase?: 'READY' | 'POSITIONING' | 'REVEAL' | 'COUNTDOWN' | 'PLAYING' | 'ROUND_OVER' | 'MATCH_OVER';
  sumoP1Ready?: boolean;
  sumoP2Ready?: boolean;
  sumoRoundNumber?: number;
  /** Winner of the last finished round (never a draw — on a double ring-out the 2nd car out wins). */
  sumoLastRoundWinner?: 'p1' | 'p2' | null;
  sumoFirstOutSlot?: 'p1' | 'p2' | null;
  sumoBothOut?: boolean;
  sumoLastRoundReason?: string;
  roomLabel?: string;
  matchTitle?: string;
  matchStakes?: string;
  matchTone?: 'gold' | 'bronze' | 'emerald' | 'sky';
  waitingForOpponent?: boolean;
  availableRooms?: SpectatorRoomDirectoryItem[];
  bracket?: SpectatorBracketItem[];
  mode: GameMode;
  phase: MatchPhase;
  scoreHome: number;
  scoreAway: number;
  matchTimeRemaining: number;
  overtime?: boolean;
  isGrandFinal?: boolean;
  championName?: string | null;
  connectedCount?: number;
  readyCount?: number;
  maxSlots?: number;
  /** Live count of spectators currently watching this room */
  spectatorCount?: number;
  targetScore: number | null;
  teamNames: { home: string; away: string };
  arenaBackdrop?: ArenaBackdropId;
  lastScorer: TeamSide | null;
  goalBannerTimer: number;
  countdownTimer: number;
  startFlashTimer: number;
  deadlockCount: 1 | 2 | 3 | null;
  idleCountdown: number | null;
  ball: { x: number; z: number; vx: number; vz: number; radius: number };
  robots: Array<{
    id: string;
    slot: PlayerSlot;
    team: TeamSide;
    color: RobotColor;
    armColor: RobotColor;
    playerName?: string;
    isReady?: boolean;
    x: number;
    z: number;
    heading: number;
    wheelAngleLeft: number;
    wheelAngleRight: number;
    broken?: boolean;
    repairProgress?: RepairProgress;
  }>;
}

export interface HostLobbyStatePacket {
  kind: 'lobby_state';
  lobby: LobbySnapshot;
}

export interface HostSpectatorFramePacket {
  kind: 'spectator_frame';
  frame: SpectatorStateSnapshot;
}

export interface TransferSlotMeta {
  /** Silent 1-hop handoff from local PC QR room directly to Management's authoritative Cloudflare room (no Win popup!) */
  silentDirectSwitch?: boolean;
  roomLabel?: string;
  sourceMatchId?: string;
  destMatchId?: string;
  winnerSide?: 'home' | 'away';
  winnerName?: string;
  loserName?: string;
  scoreHome?: number;
  scoreAway?: number;
  opponentAlreadyHere?: boolean;
  opponentName?: string;
  passedByeIds?: string[];
  bracket?: SpectatorBracketItem[];
  availableRooms?: SpectatorRoomDirectoryItem[];
}

export interface HostTransferPacket extends TransferSlotMeta {
  kind: 'transfer';
  targetRoomCode: string;
  targetSlot: PlayerSlot;
  targetMode: GameMode;
  bannerText: string;
}

export interface EliminatedSlotMeta {
  sourceMatchId?: string;
  loserSide?: 'home' | 'away';
  winnerName?: string;
  loserName?: string;
  scoreHome?: number;
  scoreAway?: number;
  bracket?: SpectatorBracketItem[];
  availableRooms?: SpectatorRoomDirectoryItem[];
}

export interface HostEliminatedPacket extends EliminatedSlotMeta {
  kind: 'eliminated';
  message: string;
  spectatorRoomCode?: string;
}

export interface HostChampionPacket {
  kind: 'champion';
  championName: string;
  scoreHome: number;
  scoreAway: number;
  message: string;
  spectatorRoomCode?: string;
}

export interface HostTournamentMetaPacket {
  kind: 'tournament_meta';
  availableRooms: SpectatorRoomDirectoryItem[];
  bracket: SpectatorBracketItem[];
}

export interface HostSpectatorTransferPacket {
  kind: 'spectator_transfer';
  targetRoomCode: string;
  roomLabel: string;
}

export interface HostRoomDeletedPacket {
  kind: 'room_deleted';
  reason: string;
}

export interface HostModeSwitchedPacket {
  kind: 'mode_switched';
  newMode: GameMode;
  message: string;
}

export interface HostReplyPacket {
  kind: 'accepted' | 'rejected' | 'pong';
  slot?: PlayerSlot;
  reason?: 'SLOT_TAKEN' | 'HOST_DISCONNECTED';
  message?: string;
}

export type HostPacket =
  | HostLobbyStatePacket
  | HostSpectatorFramePacket
  | HostTransferPacket
  | HostEliminatedPacket
  | HostChampionPacket
  | HostTournamentMetaPacket
  | HostSpectatorTransferPacket
  | HostRoomDeletedPacket
  | HostModeSwitchedPacket
  | HostReplyPacket
  | RtcSignalPacket;

export interface WirelessHostStatus {
  roomCode: string;
  hostReady: boolean;
  connectedSlots: Record<PlayerSlot, boolean>;
  readySlots: Record<PlayerSlot, boolean>;
  profiles: Record<PlayerSlot, PlayerProfile>;
  error: string | null;
}

export interface ArenaWirelessHost {
  roomCode: string;
  updateLobbyMeta(
    mode: GameMode,
    teamNames: { home: string; away: string },
    matchPhase?: MatchPhase,
    options?: {
      waitingForOpponent?: boolean;
      roomLabel?: string;
      matchTitle?: string;
      matchStakes?: string;
      matchTone?: 'gold' | 'bronze' | 'emerald' | 'sky';
      allowPlayerPause?: boolean;
      restartVote?: RestartVoteInfo | null;
      tournamentStarted?: boolean;
      tournamentCountdown?: 3 | 2 | 1 | 0 | null;
      isQueueMatch?: boolean;
      cameraMode?: CameraMode;
      cameraModeBySlot?: Partial<Record<PlayerSlot, CameraMode>>;
      flippedOverhead?: boolean;
      flippedOverheadBySlot?: Partial<Record<PlayerSlot, boolean>>;
      guestQueueSignal?: 'queue_again' | 'queue_menu' | null;
      brokenSlots?: Partial<Record<PlayerSlot, RepairProgress>>;
      controlPolicy?: TournamentControlPolicy;
      screenMuted?: boolean;
      screenMutedBySide?: { home?: boolean; away?: boolean };
    },
  ): void;
  updateHostProfile(profile: PlayerProfile): void;
  broadcastSpectatorFrame(frame: SpectatorStateSnapshot): void;
  broadcastTournamentMeta(
    availableRooms: SpectatorRoomDirectoryItem[],
    bracket: SpectatorBracketItem[],
  ): void;
  getSpectatorCount(): number;
  getTotalConnectionCount(): number;
  transferSlot(
    slot: PlayerSlot,
    targetRoomCode: string,
    targetSlot: PlayerSlot,
    targetMode: GameMode,
    bannerText: string,
    meta?: TransferSlotMeta,
  ): void;
  transferSpectators(targetRoomCode: string, roomLabel: string): void;
  notifyEliminated(
    slot: PlayerSlot,
    message: string,
    spectatorRoomCode?: string,
    meta?: EliminatedSlotMeta,
  ): void;
  notifyChampion(
    slot: PlayerSlot,
    championName: string,
    scoreHome: number,
    scoreAway: number,
    message: string,
    spectatorRoomCode?: string,
  ): void;
  notifyRoomDeleted(reason: string): void;
  /** Keep valid slots for `newMode` and disconnect excess player slots with a clear mode-switched banner! */
  kickExtraSlotsForMode(newMode: GameMode, message: string): void;
  resetReadyStates(): void;
  disconnectSlot(slot: PlayerSlot, message?: string): void;
  destroy(opts?: { silent?: boolean }): void;
}

export interface PhoneControllerClient {
  joinSlot(profile: PlayerProfile): void;
  updateProfile(profile: PlayerProfile): void;
  setReady(ready: boolean): void;
  sendDrive(
    throttle: number,
    turn: number,
    speedLevel: number,
    active: boolean,
    controlMode?: ControlMode,
  ): void;
  sendAction(action: ControllerAction, payload?: string): void;
  /** Immediately verify WebSocket liveness (e.g. after phone sleep/wake or network switch) and reconnect if dead */
  checkHealthAndReconnect(): void;
  disconnect(): void;
}

const CLIENT_RECONNECT_ID_KEY = 'eira_phone_reconnect_id_v1';
let memoryClientReconnectId: string | null = null;

/**
 * Returns a stable per-device/session reconnect ID persisted in sessionStorage + localStorage
 * so a reloading or waking phone can immediately reclaim its own slot instead of hitting ghost SLOT_TAKEN.
 */
export function getOrCreateClientReconnectId(): string {
  if (memoryClientReconnectId) return memoryClientReconnectId;
  if (typeof window !== 'undefined') {
    try {
      const fromLocal = window.localStorage.getItem(CLIENT_RECONNECT_ID_KEY)?.trim();
      if (fromLocal && fromLocal.length >= 6) {
        memoryClientReconnectId = fromLocal;
        try {
          window.sessionStorage.setItem(CLIENT_RECONNECT_ID_KEY, fromLocal);
        } catch {
          // ignore
        }
        return fromLocal;
      }
    } catch {
      // ignore
    }
    try {
      const fromSession = window.sessionStorage.getItem(CLIENT_RECONNECT_ID_KEY)?.trim();
      if (fromSession && fromSession.length >= 6) {
        memoryClientReconnectId = fromSession;
        try {
          window.localStorage.setItem(CLIENT_RECONNECT_ID_KEY, fromSession);
        } catch {
          // ignore
        }
        return fromSession;
      }
    } catch {
      // ignore
    }
  }
  const fresh = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  memoryClientReconnectId = fresh;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(CLIENT_RECONNECT_ID_KEY, fresh);
    } catch {
      // ignore
    }
    try {
      window.localStorage.setItem(CLIENT_RECONNECT_ID_KEY, fresh);
    } catch {
      // ignore
    }
  }
  return fresh;
}

const ALL_SLOTS: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function isPlayerSlot(v: unknown): v is PlayerSlot {
  return typeof v === 'string' && (ALL_SLOTS as string[]).includes(v);
}

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function sanitizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function isPlaceholderTeamLabel(raw?: string | null): boolean {
  const n = (raw || '').trim().toUpperCase();
  return (
    !n ||
    n === 'TBD' ||
    n === 'WAITING' ||
    n === 'HOME' ||
    n === 'AWAY' ||
    n === 'BYE' ||
    /^TEAM\s+\d+$/.test(n)
  );
}

/**
 * Pure anti-regression filter for Phone Controller recovery (MgmtHubDO / localStorage / bracket meta).
 * Prevents a stale Management Hub snapshot (captured before Management closed and before Live Host finished
 * Room 1) from yanking a Phone backwards from its newly transferred destination room (e.g. Grand Final)
 * onto the dead Round 1 room.
 */
export function evaluateAuthoritativeRecovery<
  TMatch extends {
    id: string;
    roundIndex: number;
    homeTeam: string;
    awayTeam: string;
    isBye: boolean;
    status: string;
    winner: 'home' | 'away' | null;
  },
>(params: {
  bracket: TMatch[];
  getRoomCode: (match: TMatch) => string | null | undefined;
  currentRoomCode: string;
  myKnownTeams: ReadonlySet<string>;
  finishedMatchIds: ReadonlySet<string>;
  deadRoomCodes: ReadonlySet<string>;
  currentTarget?: { matchId?: string; roomCode: string } | null;
}): {
  isStale: boolean;
  keepRetryingCurrent: boolean;
  nextActiveMatch: TMatch | null;
  nextActiveSide: TeamSide | null;
  nextActiveRoomCode: string;
} {
  const {
    bracket,
    getRoomCode,
    currentRoomCode,
    myKnownTeams,
    finishedMatchIds,
    deadRoomCodes,
    currentTarget,
  } = params;
  const cleanCurrent = sanitizeRoomCode(currentRoomCode);

  // 1. Stale-snapshot check: if ANY match we already saw finish is still NOT FINISHED here,
  // this snapshot predates our match completion (e.g. stale MgmtHubDO cache while Management was closed).
  if (finishedMatchIds.size > 0) {
    for (const m of bracket) {
      if (finishedMatchIds.has(m.id) && m.status !== 'FINISHED') {
        return {
          isStale: true,
          keepRetryingCurrent: true,
          nextActiveMatch: null,
          nextActiveSide: null,
          nextActiveRoomCode: '',
        };
      }
    }
  }

  // 2. If we explicitly transferred onto `currentRoomCode` (e.g. Grand Final booting on Live Host) and
  // that target match is NOT finished in this bracket, stay on `currentRoomCode` and never revert!
  if (
    currentTarget &&
    sanitizeRoomCode(currentTarget.roomCode) === cleanCurrent &&
    cleanCurrent.length >= 4
  ) {
    const targetNode = currentTarget.matchId
      ? bracket.find((m) => m.id === currentTarget.matchId)
      : undefined;
    if (!targetNode || targetNode.status !== 'FINISHED') {
      return {
        isStale: false,
        keepRetryingCurrent: true,
        nextActiveMatch: null,
        nextActiveSide: null,
        nextActiveRoomCode: '',
      };
    }
  }

  if (myKnownTeams.size === 0) {
    return {
      isStale: false,
      keepRetryingCurrent: false,
      nextActiveMatch: null,
      nextActiveSide: null,
      nextActiveRoomCode: '',
    };
  }

  const resolveSide = (m: TMatch): TeamSide | null => {
    const h = m.homeTeam.trim().toUpperCase();
    const a = m.awayTeam.trim().toUpperCase();
    if (myKnownTeams.has(h)) return 'home';
    if (myKnownTeams.has(a)) return 'away';
    return null;
  };

  const candidates = bracket
    .filter((m) => {
      if (m.isBye || m.status === 'FINISHED') return false;
      if (finishedMatchIds.has(m.id)) return false;
      if (resolveSide(m) === null) return false;
      const code = sanitizeRoomCode(getRoomCode(m) || '');
      if (code.length < 4 || code === cleanCurrent) return false;
      if (deadRoomCodes.has(code)) return false;
      return true;
    })
    .sort((a, b) => b.roundIndex - a.roundIndex);

  const best = candidates[0] ?? null;
  if (!best) {
    return {
      isStale: false,
      keepRetryingCurrent: false,
      nextActiveMatch: null,
      nextActiveSide: null,
      nextActiveRoomCode: '',
    };
  }
  return {
    isStale: false,
    keepRetryingCurrent: false,
    nextActiveMatch: best,
    nextActiveSide: resolveSide(best),
    nextActiveRoomCode: sanitizeRoomCode(getRoomCode(best) || ''),
  };
}

/**
 * Pure failover team-name & robot-visibility resolver used by `TournamentTeamPortal`.
 * Guarantees:
 * 1. Placeholder labels ('HOME', 'AWAY', 'TBD', 'WAITING', 'BYE') NEVER overwrite a real team name.
 * 2. A robot is NEVER hidden when its side has a real team name, is CPU-controlled, has a connected
 *    human controller on that slot, or belongs to this portal's active human side.
 */
export function resolveFailoverTeamAndVisibility(params: {
  bracketHome?: string | null;
  bracketAway?: string | null;
  prevHome?: string | null;
  prevAway?: string | null;
  activeTeamName?: string | null;
  mySide?: TeamSide | null;
  homeIsCpu: boolean;
  awayIsCpu: boolean;
  connectedSlots?: Partial<Record<PlayerSlot, boolean>>;
}): {
  homeTeam: string;
  awayTeam: string;
  homeReal: boolean;
  awayReal: boolean;
  isRobotHidden: (slot: PlayerSlot, team: TeamSide) => boolean;
} {
  const pickValid = (...candidates: Array<string | null | undefined>): string => {
    for (const c of candidates) {
      if (c && !isPlaceholderTeamLabel(c)) return c.trim();
    }
    for (const c of candidates) {
      if (c && c.trim()) return c.trim();
    }
    return 'TBD';
  };
  const activeValid =
    params.activeTeamName && !isPlaceholderTeamLabel(params.activeTeamName)
      ? params.activeTeamName.trim()
      : undefined;
  const homeTeam = pickValid(
    params.bracketHome,
    params.prevHome,
    params.mySide === 'home' ? activeValid : undefined,
    'HOME',
  );
  const awayTeam = pickValid(
    params.bracketAway,
    params.prevAway,
    params.mySide === 'away' ? activeValid : undefined,
    'AWAY',
  );
  const homeReal = !isPlaceholderTeamLabel(homeTeam);
  const awayReal = !isPlaceholderTeamLabel(awayTeam);

  return {
    homeTeam,
    awayTeam,
    homeReal,
    awayReal,
    isRobotHidden: (slot: PlayerSlot, team: TeamSide): boolean => {
      if (params.connectedSlots?.[slot]) return false;
      if (params.mySide === team && Boolean(activeValid)) return false;
      if (team === 'home') return !(homeReal || params.homeIsCpu);
      return !(awayReal || params.awayIsCpu);
    },
  };
}

export interface ParsedControllerQr {
  roomCode: string;
  lockedTeam: TeamSide | null;
  teamName: string;
  mode: GameMode | null;
}

/**
 * Parses a scanned Phone Controller QR URL (or raw room code) cleanly:
 * - `?team=home|away` -> `lockedTeam` (NEVER treated as a team name!)
 * - `?teamName=...` -> sanitized `teamName` (rejects placeholders like HOME/AWAY/TBD/BYE)
 * - `?mode=...` -> optional `GameMode`
 */
export function parseControllerQrUrl(rawText: string): ParsedControllerQr | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  let roomCode = '';
  let lockedTeam: TeamSide | null = null;
  let teamName = '';
  let mode: GameMode | null = null;
  try {
    const parsedUrl = new URL(trimmed);
    roomCode = sanitizeRoomCode(parsedUrl.searchParams.get('room') || '');
    const rawSide = (parsedUrl.searchParams.get('team') || '').trim().toLowerCase();
    if (rawSide === 'home' || rawSide === 'away') {
      lockedTeam = rawSide;
    }
    const rawTeamName = (parsedUrl.searchParams.get('teamName') || '').trim().slice(0, 14);
    if (rawTeamName && !isPlaceholderTeamLabel(rawTeamName)) {
      teamName = rawTeamName.toUpperCase();
    } else if (rawSide && rawSide !== 'home' && rawSide !== 'away') {
      const legacyTeam = rawSide.toUpperCase().slice(0, 14);
      if (!isPlaceholderTeamLabel(legacyTeam)) {
        teamName = legacyTeam;
      }
    }
    const rawMode = parsedUrl.searchParams.get('mode');
    if (
      rawMode === '1v1-cpu' ||
      rawMode === '2p-1v1' ||
      rawMode === '2v2-cpu' ||
      rawMode === '3v3-cpu' ||
      rawMode === '5v5-cpu'
    ) {
      mode = rawMode;
    }
  } catch {
    roomCode = sanitizeRoomCode(trimmed);
  }
  if (roomCode.length < 4) return null;
  return { roomCode, lockedTeam, teamName, mode };
}

export function buildRoomJoinUrl(
  roomCode: string,
  mode: GameMode,
  lockedTeam?: { side: 'home' | 'away'; teamName?: string },
): string {
  if (typeof window === 'undefined') return '';
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const url = new URL(base);
  url.searchParams.set('view', 'controller');
  url.searchParams.set('room', sanitizeRoomCode(roomCode));
  url.searchParams.set('mode', mode);
  if (lockedTeam) {
    url.searchParams.set('team', lockedTeam.side);
    const cleanTeam = lockedTeam.teamName?.trim().toUpperCase().slice(0, 14);
    if (cleanTeam && !isPlaceholderTeamLabel(cleanTeam)) {
      url.searchParams.set('teamName', cleanTeam);
    }
  }
  if (isLanRelayActive()) {
    url.searchParams.set('relay', getActiveRelayWsBase());
  }
  return url.toString();
}

export function buildSpectatorUrl(roomCode: string): string {
  if (typeof window === 'undefined') return '';
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const url = new URL(base);
  url.searchParams.set('view', 'spectator');
  url.searchParams.set('room', sanitizeRoomCode(roomCode));
  if (isLanRelayActive()) {
    url.searchParams.set('relay', getActiveRelayWsBase());
  }
  return url.toString();
}

export function buildSoccerManagementUrl(): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(`${window.location.origin}${import.meta.env.BASE_URL}`);
  url.searchParams.set('view', 'management');
  if (isLanRelayActive()) {
    url.searchParams.set('relay', getActiveRelayWsBase());
  }
  return url.toString();
}

function makeSlotMap<T>(init: (slot: PlayerSlot) => T): Record<PlayerSlot, T> {
  const out = {} as Record<PlayerSlot, T>;
  for (const s of ALL_SLOTS) out[s] = init(s);
  return out;
}

function defaultProfilesForMode(mode: GameMode): Record<PlayerSlot, PlayerProfile> {
  if (mode === '2v2-cpu') {
    return {
      p1: { slot: 'p1', playerName: '', bodyColor: '#2563EB', armColor: '#F05A1A' },
      p2: { slot: 'p2', playerName: '', bodyColor: '#2563EB', armColor: '#EF4444' },
      p3: { slot: 'p3', playerName: '', bodyColor: '#F05A1A', armColor: '#F05A1A' },
      p4: { slot: 'p4', playerName: '', bodyColor: '#F05A1A', armColor: '#2563EB' },
      p5: { slot: 'p5', playerName: '', bodyColor: '#F05A1A', armColor: '#EF4444' },
      p6: { slot: 'p6', playerName: '', bodyColor: '#F05A1A', armColor: '#2563EB' },
      p7: { slot: 'p7', playerName: '', bodyColor: '#F05A1A', armColor: '#EF4444' },
      p8: { slot: 'p8', playerName: '', bodyColor: '#F05A1A', armColor: '#2563EB' },
      p9: { slot: 'p9', playerName: '', bodyColor: '#F05A1A', armColor: '#22C55E' },
      p10: { slot: 'p10', playerName: '', bodyColor: '#F05A1A', armColor: '#EAB308' },
    };
  }
  if (mode === '3v3-cpu') {
    return {
      p1: { slot: 'p1', playerName: '', bodyColor: '#2563EB', armColor: '#F05A1A' },
      p2: { slot: 'p2', playerName: '', bodyColor: '#2563EB', armColor: '#EF4444' },
      p3: { slot: 'p3', playerName: '', bodyColor: '#2563EB', armColor: '#2563EB' },
      p4: { slot: 'p4', playerName: '', bodyColor: '#F05A1A', armColor: '#F05A1A' },
      p5: { slot: 'p5', playerName: '', bodyColor: '#F05A1A', armColor: '#EF4444' },
      p6: { slot: 'p6', playerName: '', bodyColor: '#F05A1A', armColor: '#2563EB' },
      p7: { slot: 'p7', playerName: '', bodyColor: '#F05A1A', armColor: '#EF4444' },
      p8: { slot: 'p8', playerName: '', bodyColor: '#F05A1A', armColor: '#2563EB' },
      p9: { slot: 'p9', playerName: '', bodyColor: '#F05A1A', armColor: '#22C55E' },
      p10: { slot: 'p10', playerName: '', bodyColor: '#F05A1A', armColor: '#EAB308' },
    };
  }
  if (mode === '5v5-cpu') {
    return {
      p1: { slot: 'p1', playerName: '', bodyColor: '#2563EB', armColor: '#F05A1A' },
      p2: { slot: 'p2', playerName: '', bodyColor: '#2563EB', armColor: '#EF4444' },
      p3: { slot: 'p3', playerName: '', bodyColor: '#2563EB', armColor: '#2563EB' },
      p4: { slot: 'p4', playerName: '', bodyColor: '#2563EB', armColor: '#22C55E' },
      p5: { slot: 'p5', playerName: '', bodyColor: '#2563EB', armColor: '#EAB308' },
      p6: { slot: 'p6', playerName: '', bodyColor: '#F05A1A', armColor: '#F05A1A' },
      p7: { slot: 'p7', playerName: '', bodyColor: '#F05A1A', armColor: '#EF4444' },
      p8: { slot: 'p8', playerName: '', bodyColor: '#F05A1A', armColor: '#2563EB' },
      p9: { slot: 'p9', playerName: '', bodyColor: '#F05A1A', armColor: '#22C55E' },
      p10: { slot: 'p10', playerName: '', bodyColor: '#F05A1A', armColor: '#EAB308' },
    };
  }
  return {
    p1: { slot: 'p1', playerName: '', bodyColor: '#F05A1A', armColor: '#F05A1A' },
    p2: { slot: 'p2', playerName: '', bodyColor: '#2563EB', armColor: '#2563EB' },
    p3: { slot: 'p3', playerName: '', bodyColor: '#2563EB', armColor: '#2563EB' },
    p4: { slot: 'p4', playerName: '', bodyColor: '#F05A1A', armColor: '#F05A1A' },
    p5: { slot: 'p5', playerName: '', bodyColor: '#F05A1A', armColor: '#EF4444' },
    p6: { slot: 'p6', playerName: '', bodyColor: '#F05A1A', armColor: '#2563EB' },
    p7: { slot: 'p7', playerName: '', bodyColor: '#F05A1A', armColor: '#EF4444' },
    p8: { slot: 'p8', playerName: '', bodyColor: '#F05A1A', armColor: '#2563EB' },
    p9: { slot: 'p9', playerName: '', bodyColor: '#F05A1A', armColor: '#22C55E' },
    p10: { slot: 'p10', playerName: '', bodyColor: '#F05A1A', armColor: '#EAB308' },
  };
}

function isPhonePacket(data: unknown): data is PhonePacket {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (obj.kind === 'spectate') return true;
  if (obj.kind === 'rtc_signal') return Boolean(obj.signal && typeof obj.signal === 'object');
  if (obj.kind === 'ping') return obj.slot === null || isPlayerSlot(obj.slot);
  if (!isPlayerSlot(obj.slot)) return false;
  return (
    obj.kind === 'join' ||
    obj.kind === 'profile' ||
    obj.kind === 'drive' ||
    obj.kind === 'action' ||
    obj.kind === 'ready'
  );
}

function isHostPacket(data: unknown): data is HostPacket {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    obj.kind === 'lobby_state' ||
    obj.kind === 'spectator_frame' ||
    obj.kind === 'transfer' ||
    obj.kind === 'eliminated' ||
    obj.kind === 'champion' ||
    obj.kind === 'tournament_meta' ||
    obj.kind === 'spectator_transfer' ||
    obj.kind === 'room_deleted' ||
    obj.kind === 'mode_switched' ||
    obj.kind === 'accepted' ||
    obj.kind === 'rejected' ||
    obj.kind === 'pong' ||
    obj.kind === 'rtc_signal'
  );
}

const BACKPRESSURE_LIMIT_BYTES = 8192; // Tight 8KB drop guard prevents TCP bufferbloat ("stop then burst") across 20+ players
const MAX_WS_BACKPRESSURE_BYTES = 65536; // 64KB hard cap for high-frequency inputs, urgent frames, and hub state broadcasts
const PLAYER_FRAME_MIN_INTERVAL_MS = 65; // ~15Hz lean mini-pitch updates on phones (smooth radar, ~30% less Wi-Fi downlink!)
const SPECTATOR_FRAME_MIN_INTERVAL_MS = 15; // Full 60Hz cap for live 3D Team PCs & Spectators

function isWsBackpressured(ws: WebSocket | null, limit = BACKPRESSURE_LIMIT_BYTES): boolean {
  return !ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount >= limit;
}

function stripMetaFromFrame(frame: SpectatorStateSnapshot): SpectatorStateSnapshot {
  if (frame.availableRooms === undefined && frame.bracket === undefined) {
    return frame;
  }
  const { availableRooms: _rooms, bracket: _bracket, ...lean } = frame;
  return lean;
}

const BIN_PHASES: readonly MatchPhase[] = [
  'MODE_SELECT',
  'READY',
  'COUNTDOWN',
  'PLAYING',
  'PAUSED',
  'GAME_OVER',
];

function computeFrameTemplateSig(frame: SpectatorStateSnapshot): string {
  return (
    `${frame.roomCode}|${frame.gameType ?? 'soccer'}|${frame.sumoPhase ?? ''}|${frame.sumoP1Ready ? 1 : 0}|${frame.sumoP2Ready ? 1 : 0}|${frame.sumoRoundNumber ?? 1}|${frame.sumoLastRoundWinner ?? ''}|${frame.sumoFirstOutSlot ?? ''}|${frame.sumoBothOut ? 1 : 0}|${frame.sumoLastRoundReason ?? ''}|${frame.mode}|${frame.arenaBackdrop ?? ''}|${frame.teamNames.home}|${frame.teamNames.away}|` +
    `${frame.targetScore ?? ''}|${frame.isGrandFinal ? 1 : 0}|${frame.championName ?? ''}|` +
    frame.robots
      .map((r) => `${r.slot}:${r.id}:${r.team}:${r.color}:${r.armColor}:${r.playerName ?? ''}`)
      .join(';')
  );
}

/**
 * Pack a hot-loop SpectatorStateSnapshot into an ~88–176 byte binary ArrayBuffer
 * (prefixed with 2-byte zero-parse relay routing envelope `[0xE5, targetCode]`).
 */
function encodeBinaryFrameEnvelope(
  targetCode: 1 | 2 | 3,
  frame: SpectatorStateSnapshot,
): ArrayBuffer {
  const n = Math.min(10, frame.robots.length);
  const buf = new ArrayBuffer(2 + 44 + n * 22);
  const u8 = new Uint8Array(buf);
  const view = new DataView(buf);

  // 2-byte relay routing envelope
  u8[0] = 0xe5;
  u8[1] = targetCode;

  // 44-byte payload header + ball
  const o = 2;
  u8[o + 0] = 0xf1;
  const pIdx = BIN_PHASES.indexOf(frame.phase);
  u8[o + 1] = pIdx >= 0 ? pIdx : 1;
  let flags = frame.overtime ? 1 : 0;
  if (frame.lastScorer === 'home') flags |= 2;
  else if (frame.lastScorer === 'away') flags |= 4;
  if (frame.deadlockCount) flags |= (frame.deadlockCount & 3) << 3;
  u8[o + 2] = flags;
  u8[o + 3] = n;
  u8[o + 4] = Math.max(0, Math.min(255, frame.scoreHome | 0));
  u8[o + 5] = Math.max(0, Math.min(255, frame.scoreAway | 0));
  view.setUint16(o + 6, Math.max(0, Math.min(65535, (frame.spectatorCount ?? 0) | 0)), true);
  view.setFloat32(o + 8, frame.matchTimeRemaining, true);
  view.setFloat32(o + 12, frame.countdownTimer, true);
  view.setFloat32(o + 16, frame.goalBannerTimer, true);
  view.setFloat32(o + 20, frame.startFlashTimer, true);
  view.setFloat32(o + 24, frame.idleCountdown ?? -1, true);

  view.setFloat32(o + 28, frame.ball.x, true);
  view.setFloat32(o + 32, frame.ball.z, true);
  view.setFloat32(o + 36, frame.ball.vx, true);
  view.setFloat32(o + 40, frame.ball.vz, true);

  for (let i = 0; i < n; i++) {
    const r = frame.robots[i];
    const ro = o + 44 + i * 22;
    const sIdx = ALL_SLOTS.indexOf(r.slot);
    u8[ro + 0] = sIdx >= 0 ? sIdx : i;
    u8[ro + 1] = r.isReady ? 1 : 0;
    view.setFloat32(ro + 2, r.x, true);
    view.setFloat32(ro + 6, r.z, true);
    view.setFloat32(ro + 10, r.heading, true);
    view.setFloat32(ro + 14, r.wheelAngleLeft, true);
    view.setFloat32(ro + 18, r.wheelAngleRight, true);
  }
  return buf;
}

/**
 * Decode a binary 0xF1 motion packet into a full SpectatorStateSnapshot using the client's cached template.
 */
function decodeBinarySpectatorFrame(
  buf: ArrayBuffer,
  template: SpectatorStateSnapshot | null,
): SpectatorStateSnapshot | null {
  if (!template || buf.byteLength < 44) return null;
  const u8 = new Uint8Array(buf);
  if (u8[0] !== 0xf1) return null;
  const view = new DataView(buf);
  const n = u8[3];
  if (buf.byteLength < 44 + n * 22) return null;

  const phase = BIN_PHASES[u8[1]] ?? template.phase;
  const flags = u8[2];
  const overtime = (flags & 1) !== 0;
  const lastScorer: TeamSide | null =
    (flags & 2) !== 0 ? 'home' : (flags & 4) !== 0 ? 'away' : null;
  const dlRaw = (flags >> 3) & 3;
  const deadlockCount: 1 | 2 | 3 | null =
    dlRaw === 1 || dlRaw === 2 || dlRaw === 3 ? dlRaw : null;
  const idleRaw = view.getFloat32(24, true);

  const robots: SpectatorStateSnapshot['robots'] = [];
  for (let i = 0; i < n; i++) {
    const ro = 44 + i * 22;
    const slot = ALL_SLOTS[u8[ro + 0]] ?? template.robots[i]?.slot ?? 'p1';
    const base = template.robots.find((b) => b.slot === slot) ?? template.robots[i];
    if (!base) continue;
    robots.push({
      id: base.id,
      slot,
      team: base.team,
      color: base.color,
      armColor: base.armColor,
      playerName: base.playerName,
      isReady: (u8[ro + 1] & 1) !== 0,
      x: view.getFloat32(ro + 2, true),
      z: view.getFloat32(ro + 6, true),
      heading: view.getFloat32(ro + 10, true),
      wheelAngleLeft: view.getFloat32(ro + 14, true),
      wheelAngleRight: view.getFloat32(ro + 18, true),
    });
  }

  return {
    ...template,
    phase,
    overtime,
    lastScorer,
    deadlockCount,
    scoreHome: u8[4],
    scoreAway: u8[5],
    spectatorCount: view.getUint16(6, true),
    matchTimeRemaining: view.getFloat32(8, true),
    countdownTimer: view.getFloat32(12, true),
    goalBannerTimer: view.getFloat32(16, true),
    startFlashTimer: view.getFloat32(20, true),
    idleCountdown: idleRaw < -0.5 ? null : idleRaw,
    ball: {
      x: view.getFloat32(28, true),
      z: view.getFloat32(32, true),
      vx: view.getFloat32(36, true),
      vz: view.getFloat32(40, true),
      radius: template.ball.radius,
    },
    robots,
  };
}

export function createArenaWirelessHost(callbacks: {
  roomCode?: string;
  initialMode: GameMode;
  initialTeamNames: { home: string; away: string };
  initialMatchPhase?: MatchPhase;
  onStatus: (status: WirelessHostStatus) => void;
  onProfileChange: (profile: PlayerProfile) => void;
  onDrive: (packet: ControllerDrivePacket) => void;
  onAction: (packet: ControllerActionPacket) => void;
  /** Called when a newer host (e.g. reopened Management) replaces this host on the same roomCode */
  onHostReplaced?: () => void;
}): ArenaWirelessHost {
  const roomCode = sanitizeRoomCode(callbacks.roomCode || generateRoomCode());
  let replacedByNewerHost = false;

  let currentMode: GameMode = callbacks.initialMode;
  let currentMatchPhase: MatchPhase = callbacks.initialMatchPhase ?? 'READY';
  let waitingForOpponent = false;
  let roomLabel: string | undefined;
  let matchTitle: string | undefined;
  let matchStakes: string | undefined;
  let matchTone: 'gold' | 'bronze' | 'emerald' | 'sky' | undefined;
  let allowPlayerPause: boolean | undefined;
  let restartVote: RestartVoteInfo | null = null;
  let tournamentStarted: boolean | undefined;
  let tournamentCountdown: 3 | 2 | 1 | 0 | null = null;
  let isQueueMatch: boolean | undefined;
  let cameraMode: CameraMode | undefined;
  let cameraModeBySlot: Partial<Record<PlayerSlot, CameraMode>> | undefined;
  let flippedOverhead: boolean | undefined;
  let flippedOverheadBySlot: Partial<Record<PlayerSlot, boolean>> | undefined;
  let guestQueueSignal: 'queue_again' | 'queue_menu' | null = null;
  let brokenSlots: Partial<Record<PlayerSlot, RepairProgress>> = {};
  let controlPolicy: TournamentControlPolicy | undefined;
  let screenMuted: boolean | undefined;
  let screenMutedBySide: { home?: boolean; away?: boolean } | undefined;
  let teamNames = { ...callbacks.initialTeamNames };
  let profiles: Record<PlayerSlot, PlayerProfile> = defaultProfilesForMode(currentMode);

  const allClients = new Set<string>();
  const spectatorClients = new Set<string>();
  const clientLockedSlot = new Map<string, PlayerSlot>();
  const rtcPeers = new Map<string, { pc: RTCPeerConnection; dc: RTCDataChannel | null }>();
  const closeRtcPeer = (cid: string) => {
    const entry = rtcPeers.get(cid);
    if (!entry) return;
    rtcPeers.delete(cid);
    try {
      entry.dc?.close();
    } catch {
      // ignore
    }
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
  };
  let latestSpectatorFrame: SpectatorStateSnapshot | null = null;
  let latestTournamentMeta: {
    availableRooms: SpectatorRoomDirectoryItem[];
    bracket: SpectatorBracketItem[];
  } | null = null;
  let lastSpectatorFrameAt = 0;
  let lastPlayerFrameAt = 0;
  let lastFrameMotionSig = '';
  let lastPlayerEventSig = '';
  let relaySupportsBinary = false;
  let lastSpectatorTemplateSig = '';
  let lastPlayerTemplateSig = '';
  let lastBroadcastLobbyJson = '';
  let reconnectAttempt = 0;
  const slotClients = makeSlotMap<string | null>(() => null);
  const slotReady = makeSlotMap<boolean>(() => false);
  const slotLastSeen = makeSlotMap<number>(() => 0);
  const slotReconnectIds = makeSlotMap<string | null>(() => null);

  let hostReady = false;
  let errorMsg: string | null = null;
  let destroyed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;

  const sendRaw = (payload: unknown): void => {
    if (destroyed || !ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore
    }
  };

  const sendToClient = (clientId: string, pkt: HostPacket): void => {
    sendRaw({ _to: clientId, pkt });
  };

  const closeClient = (clientId: string): void => {
    sendRaw({ _close: clientId });
  };

  const buildLobbySnapshot = (): LobbySnapshot => {
    const slots = {} as Record<PlayerSlot, LobbySlotInfo>;
    for (const s of ALL_SLOTS) {
      const connected = Boolean(slotClients[s] && allClients.has(slotClients[s]!));
      slots[s] = {
        slot: s,
        connected,
        ready: connected && slotReady[s],
        playerName: profiles[s].playerName,
        bodyColor: profiles[s].bodyColor,
        armColor: profiles[s].armColor,
      };
    }
    return {
      mode: currentMode,
      matchPhase: currentMatchPhase,
      teamNames: { ...teamNames },
      waitingForOpponent,
      roomLabel,
      matchTitle,
      matchStakes,
      matchTone,
      allowPlayerPause,
      restartVote,
      tournamentStarted,
      tournamentCountdown,
      isQueueMatch,
      cameraMode,
      cameraModeBySlot,
      flippedOverhead,
      flippedOverheadBySlot,
      guestQueueSignal,
      brokenSlots,
      controlPolicy,
      screenMuted,
      screenMutedBySide,
      slots,
    };
  };

  const broadcastLobby = () => {
    if (destroyed || allClients.size === 0 || !ws || ws.readyState !== WebSocket.OPEN) return;
    const pkt: HostLobbyStatePacket = { kind: 'lobby_state', lobby: buildLobbySnapshot() };
    const serialized = JSON.stringify({ _broadcast: 'all', pkt });
    if (serialized === lastBroadcastLobbyJson) return;
    lastBroadcastLobbyJson = serialized;
    try {
      ws.send(serialized);
    } catch {
      // ignore
    }
  };

  const emitStatus = () => {
    if (destroyed) return;
    const connectedSlots = makeSlotMap((s) => Boolean(slotClients[s] && allClients.has(slotClients[s]!)));
    const readySlots = makeSlotMap((s) => connectedSlots[s] && slotReady[s]);
    callbacks.onStatus({
      roomCode,
      hostReady,
      connectedSlots,
      readySlots,
      profiles: { ...profiles },
      error: errorMsg,
    });
    broadcastLobby();
  };

  const clearSlot = (slot: PlayerSlot) => {
    const cid = slotClients[slot];
    if (cid) clientLockedSlot.delete(cid);
    slotClients[slot] = null;
    slotReady[slot] = false;
    slotLastSeen[slot] = 0;
    slotReconnectIds[slot] = null;
    callbacks.onDrive({
      kind: 'drive',
      slot,
      throttle: 0,
      turn: 0,
      speedLevel: 6,
      active: false,
    });
    emitStatus();
  };

  const applyTeamNameIfPresent = (slot: PlayerSlot, rawTeam?: string) => {
    const cleaned = rawTeam?.trim().toUpperCase().slice(0, 14);
    if (!cleaned || isPlaceholderTeamLabel(cleaned)) return;
    const isHome =
      currentMode === '5v5-cpu'
        ? slot === 'p1' || slot === 'p2' || slot === 'p3' || slot === 'p4' || slot === 'p5'
        : currentMode === '3v3-cpu'
          ? slot === 'p1' || slot === 'p2' || slot === 'p3'
          : currentMode === '2v2-cpu'
            ? slot === 'p1' || slot === 'p2'
            : slot === 'p1';
    if (isHome) {
      teamNames = { ...teamNames, home: cleaned };
    } else {
      teamNames = { ...teamNames, away: cleaned };
    }
  };

  const STALE_SLOT_TIMEOUT_MS = 25000;
  const STALE_SAME_NAME_TIMEOUT_MS = 1500;

  const claimSlot = (clientId: string, pkt: ControllerJoinPacket): boolean => {
    const requested = pkt.slot;
    const lockedSlot = clientLockedSlot.get(clientId) ?? null;
    const incomingReconnectId =
      typeof pkt.clientReconnectId === 'string' && pkt.clientReconnectId.trim().length >= 6
        ? pkt.clientReconnectId.trim().slice(0, 64)
        : null;

    if (lockedSlot === requested) {
      applyTeamNameIfPresent(requested, pkt.teamName);
      profiles[requested] = {
        slot: requested,
        playerName: pkt.playerName.trim().slice(0, 12),
        teamName: pkt.teamName?.trim().toUpperCase().slice(0, 14),
        bodyColor: pkt.bodyColor,
        armColor: pkt.armColor,
      };
      slotLastSeen[requested] = Date.now();
      if (incomingReconnectId) {
        slotReconnectIds[requested] = incomingReconnectId;
      }
      callbacks.onProfileChange(profiles[requested]);
      sendToClient(clientId, { kind: 'accepted', slot: requested });
      emitStatus();
      return true;
    }

    // STRICT 1-DEVICE-PER-SLOT RULE with smart ghost-slot reclamation:
    // Always allow immediate reclaim if:
    //  1) previous client socket is already gone from allClients
    //  2) same device/session clientReconnectId is reconnecting after failover/reload/sleep
    //  3) same normalized playerName is reconnecting to a disconnected/stale slot (never SLOT_TAKEN!)
    //  4) any slot is silent for >8s (dead phone / dropped Wi-Fi without TCP FIN)
    const existing = slotClients[requested];
    if (existing && existing !== clientId) {
      const idleMs =
        slotLastSeen[requested] > 0 ? Date.now() - slotLastSeen[requested] : Number.POSITIVE_INFINITY;
      const existingDisconnected = !allClients.has(existing);
      const sameReconnectId = Boolean(
        incomingReconnectId &&
          slotReconnectIds[requested] &&
          incomingReconnectId === slotReconnectIds[requested],
      );
      const incomingName = pkt.playerName.trim().replace(/\s+/g, ' ').toUpperCase();
      const existingName = profiles[requested].playerName.trim().replace(/\s+/g, ' ').toUpperCase();
      const sameNameReclaim = Boolean(
        incomingName &&
          existingName &&
          incomingName === existingName &&
          (existingDisconnected ||
            idleMs > STALE_SAME_NAME_TIMEOUT_MS ||
            !slotReconnectIds[requested]),
      );
      const existingIsStale = idleMs > STALE_SLOT_TIMEOUT_MS;

      if (existingDisconnected || sameReconnectId || sameNameReclaim || existingIsStale) {
        if (!existingDisconnected) {
          closeClient(existing);
        }
        allClients.delete(existing);
        spectatorClients.delete(existing);
        clearSlot(requested);
      }
    }

    const liveExisting = slotClients[requested];
    if (liveExisting && allClients.has(liveExisting) && liveExisting !== clientId) {
      sendToClient(clientId, {
        kind: 'rejected',
        slot: requested,
        reason: 'SLOT_TAKEN',
      });
      sendToClient(clientId, {
        kind: 'lobby_state',
        lobby: buildLobbySnapshot(),
      });
      return false;
    }

    if (lockedSlot && slotClients[lockedSlot] === clientId) {
      clearSlot(lockedSlot);
    }
    clientLockedSlot.set(clientId, requested);
    slotClients[requested] = clientId;
    slotReady[requested] = false;
    slotLastSeen[requested] = Date.now();
    slotReconnectIds[requested] = incomingReconnectId;
    applyTeamNameIfPresent(requested, pkt.teamName);
    profiles[requested] = {
      slot: requested,
      playerName: pkt.playerName.trim().slice(0, 12),
      teamName: pkt.teamName?.trim().toUpperCase().slice(0, 14),
      bodyColor: pkt.bodyColor,
      armColor: pkt.armColor,
    };
    callbacks.onProfileChange(profiles[requested]);
    sendToClient(clientId, { kind: 'accepted', slot: requested });
    emitStatus();
    if (latestSpectatorFrame) {
      sendToClient(clientId, {
        kind: 'spectator_frame',
        frame: stripMetaFromFrame(latestSpectatorFrame),
      });
    }
    return true;
  };

  const handleClientPacket = (clientId: string, raw: unknown) => {
    allClients.add(clientId);
    const existingLockedSlot = clientLockedSlot.get(clientId) ?? null;
    if (existingLockedSlot) {
      slotLastSeen[existingLockedSlot] = Date.now();
    }
    if (!isPhonePacket(raw)) return;

    if (raw.kind === 'rtc_signal') {
      if (typeof RTCPeerConnection === 'undefined') return;
      try {
        let entry = rtcPeers.get(clientId);
        if (!entry) {
          const pc = new RTCPeerConnection({
            iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }],
          });
          entry = { pc, dc: null };
          rtcPeers.set(clientId, entry);
          pc.onicecandidate = (ev) => {
            if (ev.candidate && !destroyed) {
              sendToClient(clientId, {
                kind: 'rtc_signal',
                signal: { candidate: ev.candidate.toJSON() },
              });
            }
          };
          pc.ondatachannel = (ev) => {
            const dc = ev.channel;
            if (entry) entry.dc = dc;
            dc.onmessage = (msgEv) => {
              if (destroyed || typeof msgEv.data !== 'string') return;
              const rtcLocked = clientLockedSlot.get(clientId);
              if (rtcLocked) {
                slotLastSeen[rtcLocked] = Date.now();
              }
              try {
                const pkt = JSON.parse(msgEv.data);
                if (pkt && typeof pkt === 'object' && (pkt.kind === 'drive' || pkt.kind === 'ping')) {
                  handleClientPacket(clientId, pkt);
                }
              } catch {
                // ignore
              }
            };
          };
          pc.onconnectionstatechange = () => {
            if (
              pc.connectionState === 'failed' ||
              pc.connectionState === 'closed' ||
              pc.connectionState === 'disconnected'
            ) {
              closeRtcPeer(clientId);
            }
          };
        }
        const pc = entry.pc;
        if (raw.signal.sdp) {
          void pc
            .setRemoteDescription(new RTCSessionDescription(raw.signal.sdp))
            .then(async () => {
              if (raw.signal.sdp?.type === 'offer') {
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                if (!destroyed) {
                  sendToClient(clientId, {
                    kind: 'rtc_signal',
                    signal: { sdp: pc.localDescription ?? answer },
                  });
                }
              }
            })
            .catch(() => {});
        } else if (raw.signal.candidate) {
          void pc.addIceCandidate(new RTCIceCandidate(raw.signal.candidate)).catch(() => {});
        }
      } catch {
        // ignore WebRTC setup failures; WebSocket continues working
      }
      return;
    }

    if (raw.kind === 'spectate') {
      spectatorClients.add(clientId);
      sendToClient(clientId, {
        kind: 'lobby_state',
        lobby: buildLobbySnapshot(),
      });
      if (latestTournamentMeta) {
        sendToClient(clientId, {
          kind: 'tournament_meta',
          availableRooms: latestTournamentMeta.availableRooms,
          bracket: latestTournamentMeta.bracket,
        });
      }
      if (latestSpectatorFrame) {
        sendToClient(clientId, {
          kind: 'spectator_frame',
          frame: latestTournamentMeta
            ? stripMetaFromFrame(latestSpectatorFrame)
            : latestSpectatorFrame,
        });
      }
      return;
    }

    const lockedSlot = clientLockedSlot.get(clientId) ?? null;

    if (raw.kind === 'ping') {
      if (lockedSlot) {
        slotLastSeen[lockedSlot] = Date.now();
      }
      sendToClient(clientId, { kind: 'pong', slot: lockedSlot ?? undefined });
      return;
    }

    if (raw.kind === 'join') {
      claimSlot(clientId, raw);
      return;
    }

    if (!lockedSlot || raw.slot !== lockedSlot) {
      // Allow a paired Spectator screen (e.g., Guest PC in Online Queue Phone Mode) to push
      // desktop profile/color updates and camera toggles for its own slot without hijacking the phone slot.
      if (spectatorClients.has(clientId)) {
        if (raw.kind === 'profile') {
          applyTeamNameIfPresent(raw.slot, raw.teamName);
          profiles[raw.slot] = {
            slot: raw.slot,
            playerName: raw.playerName.trim().slice(0, 12),
            teamName: raw.teamName?.trim().toUpperCase().slice(0, 14),
            bodyColor: raw.bodyColor,
            armColor: raw.armColor,
          };
          callbacks.onProfileChange(profiles[raw.slot]);
          emitStatus();
          return;
        }
        if (raw.kind === 'action') {
          callbacks.onAction(raw);
          return;
        }
      }
      return;
    }

    slotLastSeen[lockedSlot] = Date.now();

    if (raw.kind === 'profile') {
      applyTeamNameIfPresent(lockedSlot, raw.teamName);
      profiles[lockedSlot] = {
        slot: lockedSlot,
        playerName: raw.playerName.trim().slice(0, 12),
        teamName: raw.teamName?.trim().toUpperCase().slice(0, 14),
        bodyColor: raw.bodyColor,
        armColor: raw.armColor,
      };
      callbacks.onProfileChange(profiles[lockedSlot]);
      emitStatus();
      return;
    }

    if (raw.kind === 'ready') {
      slotReady[lockedSlot] = Boolean(raw.ready);
      emitStatus();
      return;
    }

    if (raw.kind === 'drive') {
      callbacks.onDrive(raw);
    } else if (raw.kind === 'action') {
      callbacks.onAction(raw);
    }
  };

  const handleClientDrop = (clientId: string) => {
    closeRtcPeer(clientId);
    allClients.delete(clientId);
    spectatorClients.delete(clientId);
    const locked = clientLockedSlot.get(clientId);
    clientLockedSlot.delete(clientId);
    if (locked && slotClients[locked] === clientId) {
      clearSlot(locked);
    }
  };

  // Reap ghost/dead connections if a phone died silently without TCP FIN (>25s silent; relay client_closed reaps real drops immediately)
  const staleCheckTimer = window.setInterval(() => {
    const now = Date.now();
    for (const s of ALL_SLOTS) {
      const cid = slotClients[s];
      if (cid && (!allClients.has(cid) || (slotLastSeen[s] > 0 && now - slotLastSeen[s] > STALE_SLOT_TIMEOUT_MS))) {
        closeClient(cid);
        handleClientDrop(cid);
      }
    }
  }, 3000);

  const openSocket = () => {
    if (destroyed) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    const sock = new WebSocket(`${getActiveRelayWsBase()}/ws/room/${roomCode}?role=host`);
    ws = sock;
    relaySupportsBinary = false;
    lastSpectatorTemplateSig = '';
    lastPlayerTemplateSig = '';
    lastBroadcastLobbyJson = '';

    sock.onopen = () => {
      if (destroyed || ws !== sock) return;
      hostReady = true;
      errorMsg = null;
      reconnectAttempt = 0;
      emitStatus();
    };

    sock.onmessage = (ev) => {
      if (destroyed || typeof ev.data !== 'string') return;
      let msg: { _event?: string; _from?: string; clientId?: string; binary?: boolean; pkt?: unknown };
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg._event === 'relay_caps') {
        relaySupportsBinary = Boolean(msg.binary);
        return;
      }
      if (msg._event === 'client_open' && msg.clientId) {
        allClients.add(msg.clientId);
        // Force a full JSON template frame on the next broadcast so the new client seeds its binary decoder
        lastSpectatorTemplateSig = '';
        lastPlayerTemplateSig = '';
        sendToClient(msg.clientId, { kind: 'lobby_state', lobby: buildLobbySnapshot() });
        if (latestTournamentMeta) {
          sendToClient(msg.clientId, {
            kind: 'tournament_meta',
            availableRooms: latestTournamentMeta.availableRooms,
            bracket: latestTournamentMeta.bracket,
          });
        }
        return;
      }
      if (msg._event === 'client_closed' && msg.clientId) {
        handleClientDrop(msg.clientId);
        return;
      }
      if (msg._from && msg.pkt !== undefined) {
        handleClientPacket(msg._from, msg.pkt);
      }
    };

    sock.onerror = () => {
      if (!destroyed) {
        errorMsg = 'Reconnecting to Cloudflare Edge Relay…';
        emitStatus();
      }
    };

    sock.onclose = (ev) => {
      if (ws === sock) ws = null;
      if (destroyed) return;
      hostReady = false;
      emitStatus();
      // Do NOT infinite-loop reconnect if a newer host explicitly took over this room
      if (ev.reason === 'host_replaced') {
        replacedByNewerHost = true;
        callbacks.onHostReplaced?.();
        return;
      }
      if (reconnectTimer === null) {
        const delayMs = Math.min(10000, 1500 * Math.pow(2, Math.min(reconnectAttempt, 3)));
        reconnectAttempt += 1;
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          openSocket();
        }, delayMs);
      }
    };
  };

  openSocket();
  // Defer initial onStatus emit by 1 microtask so `const host = createArenaWirelessHost({ onStatus: () => ... host ... })`
  // can NEVER hit a synchronous Temporal Dead Zone (ReferenceError) before the handle is assigned!
  queueMicrotask(() => {
    if (!destroyed) emitStatus();
  });

  return {
    roomCode,
    updateLobbyMeta(mode, nextTeamNames, matchPhase, opts) {
      const modeChanged = mode !== currentMode;
      currentMode = mode;
      teamNames = { ...nextTeamNames };
      if (matchPhase !== undefined) {
        currentMatchPhase = matchPhase;
      }
      if (opts?.waitingForOpponent !== undefined) {
        waitingForOpponent = opts.waitingForOpponent;
      }
      if (opts?.roomLabel !== undefined) {
        roomLabel = opts.roomLabel;
      }
      if (opts?.matchTitle !== undefined) {
        matchTitle = opts.matchTitle;
      }
      if (opts?.matchStakes !== undefined) {
        matchStakes = opts.matchStakes;
      }
      if (opts?.matchTone !== undefined) {
        matchTone = opts.matchTone;
      }
      if (opts?.allowPlayerPause !== undefined) {
        allowPlayerPause = opts.allowPlayerPause;
      }
      if (opts?.restartVote !== undefined) {
        restartVote = opts.restartVote;
      }
      if (opts?.tournamentStarted !== undefined) {
        tournamentStarted = opts.tournamentStarted;
      }
      if (opts?.tournamentCountdown !== undefined) {
        tournamentCountdown = opts.tournamentCountdown;
      }
      if (opts?.isQueueMatch !== undefined) {
        isQueueMatch = opts.isQueueMatch;
      }
      if (opts?.cameraMode !== undefined) {
        cameraMode = opts.cameraMode;
      }
      if (opts?.cameraModeBySlot !== undefined) {
        cameraModeBySlot = { ...opts.cameraModeBySlot };
      }
      if (opts?.flippedOverhead !== undefined) {
        flippedOverhead = opts.flippedOverhead;
      }
      if (opts?.flippedOverheadBySlot !== undefined) {
        flippedOverheadBySlot = { ...opts.flippedOverheadBySlot };
      }
      if (opts?.guestQueueSignal !== undefined) {
        guestQueueSignal = opts.guestQueueSignal;
      }
      if (opts?.brokenSlots !== undefined) {
        brokenSlots = { ...opts.brokenSlots };
      }
      if (opts?.controlPolicy !== undefined) {
        controlPolicy = opts.controlPolicy;
      }
      if (opts?.screenMuted !== undefined) {
        screenMuted = opts.screenMuted;
      }
      if (opts?.screenMutedBySide !== undefined) {
        screenMutedBySide = { ...opts.screenMutedBySide };
      }
      if (modeChanged) {
        profiles = defaultProfilesForMode(mode);
        for (const s of ALL_SLOTS) slotReady[s] = false;
      }
      emitStatus();
    },
    updateHostProfile(profile) {
      profiles[profile.slot] = { ...profile };
      emitStatus();
    },
    broadcastTournamentMeta(availableRooms, bracket) {
      latestTournamentMeta = { availableRooms, bracket };
      if (destroyed || allClients.size === 0) return;
      // Critical control packet (carries next-room codes on GAME_OVER): NEVER drop on the 8KB motion-frame guard!
      sendRaw({
        _broadcast: 'all',
        pkt: {
          kind: 'tournament_meta',
          availableRooms,
          bracket,
        },
      });
    },
    broadcastSpectatorFrame(frame) {
      latestSpectatorFrame = frame;
      if (destroyed || allClients.size === 0) return;
      const isGameOverFrame = frame.phase === 'GAME_OVER';
      if (!isGameOverFrame && isWsBackpressured(ws, MAX_WS_BACKPRESSURE_BYTES)) return;

      const now = performance.now();
      const eventSig = `${frame.phase}|${frame.sumoPhase ?? ''}|${frame.sumoP1Ready ? 1 : 0}|${frame.sumoP2Ready ? 1 : 0}|${frame.sumoRoundNumber ?? ''}|${frame.sumoLastRoundWinner ?? ''}|${frame.sumoBothOut ? 1 : 0}|${frame.scoreHome}:${frame.scoreAway}|${frame.overtime ? 1 : 0}|${frame.deadlockCount ?? ''}|${frame.lastScorer ?? ''}|${Math.ceil(frame.countdownTimer)}|${Math.ceil(frame.matchTimeRemaining)}`;
      const urgentEvent = isGameOverFrame || eventSig !== lastPlayerEventSig;

      // Drop non-urgent motion frames early when socket queue exceeds tight 8KB guard (avoids string/buffer allocations)
      if (!urgentEvent && isWsBackpressured(ws, BACKPRESSURE_LIMIT_BYTES)) return;

      const motionSig =
        `${eventSig}|${Math.round(frame.ball.x * 200)},${Math.round(frame.ball.z * 200)}|` +
        frame.robots
          .map(
            (r) =>
              `${r.slot}:${Math.round(r.x * 200)},${Math.round(r.z * 200)},${Math.round(r.heading * 100)},${r.color},${r.armColor},${r.isReady ? 1 : 0}`,
          )
          .join(';');
      const stateChanged = motionSig !== lastFrameMotionSig;

      // Skip redundant frames when stationary (idle READY, PAUSED, GAME_OVER) — keep 1Hz keepalive only!
      const spectatorInterval = stateChanged ? SPECTATOR_FRAME_MIN_INTERVAL_MS : 1200;
      const playerInterval = stateChanged ? PLAYER_FRAME_MIN_INTERVAL_MS : 1500;

      const templateSig = relaySupportsBinary ? computeFrameTemplateSig(frame) : '';
      const bpLimit = urgentEvent ? MAX_WS_BACKPRESSURE_BYTES : BACKPRESSURE_LIMIT_BYTES;

      // 1. Single edge-fanned message to all spectators (60Hz binary ArrayBuffer when template seeded!)
      if (
        spectatorClients.size > 0 &&
        (urgentEvent || now - lastSpectatorFrameAt >= spectatorInterval) &&
        ws &&
        (isGameOverFrame || !isWsBackpressured(ws, bpLimit))
      ) {
        lastSpectatorFrameAt = now;
        if (!isGameOverFrame && relaySupportsBinary && templateSig === lastSpectatorTemplateSig) {
          try {
            ws.send(encodeBinaryFrameEnvelope(1, frame));
          } catch {
            // ignore
          }
        } else {
          lastSpectatorTemplateSig = templateSig;
          const spectatorFrame =
            isGameOverFrame && frame.bracket
              ? frame
              : latestTournamentMeta
                ? stripMetaFromFrame(frame)
                : frame;
          sendRaw({
            _broadcast: 'spectators',
            pkt: {
              kind: 'spectator_frame',
              frame: spectatorFrame,
            },
          });
        }
      }

      // 2. Single edge-fanned lean mini-pitch message to controller phones ONLY when phones are connected (~15Hz binary!)
      const hasPlayerClients = allClients.size > spectatorClients.size;
      if (
        hasPlayerClients &&
        (urgentEvent || now - lastPlayerFrameAt >= playerInterval) &&
        ws &&
        (isGameOverFrame || !isWsBackpressured(ws, bpLimit))
      ) {
        lastPlayerFrameAt = now;
        if (!isGameOverFrame && relaySupportsBinary && templateSig === lastPlayerTemplateSig) {
          try {
            ws.send(encodeBinaryFrameEnvelope(2, frame));
          } catch {
            // ignore
          }
        } else {
          lastPlayerTemplateSig = templateSig;
          sendRaw({
            _broadcast: 'players',
            pkt: {
              kind: 'spectator_frame',
              frame: isGameOverFrame && frame.bracket ? frame : stripMetaFromFrame(frame),
            },
          });
        }
      }

      if (urgentEvent) lastPlayerEventSig = eventSig;
      if (stateChanged) lastFrameMotionSig = motionSig;
    },
    getSpectatorCount() {
      return spectatorClients.size;
    },
    getTotalConnectionCount() {
      return allClients.size;
    },
    transferSlot(slot, targetRoomCode, targetSlot, targetMode, bannerText, meta) {
      const cid = slotClients[slot];
      if (!cid || !allClients.has(cid)) return;
      sendToClient(cid, {
        ...(meta ?? {}),
        kind: 'transfer',
        targetRoomCode: sanitizeRoomCode(targetRoomCode),
        targetSlot,
        targetMode,
        bannerText,
      });
    },
    transferSpectators(targetRoomCode, nextRoomLabel) {
      if (destroyed || spectatorClients.size === 0) return;
      sendRaw({
        _broadcast: 'spectators',
        pkt: {
          kind: 'spectator_transfer',
          targetRoomCode: sanitizeRoomCode(targetRoomCode),
          roomLabel: nextRoomLabel,
        },
      });
    },
    notifyEliminated(slot, message, spectatorRoomCode, meta) {
      const cid = slotClients[slot];
      if (!cid || !allClients.has(cid)) return;
      sendToClient(cid, {
        ...(meta ?? {}),
        kind: 'eliminated',
        message,
        spectatorRoomCode: spectatorRoomCode ? sanitizeRoomCode(spectatorRoomCode) : undefined,
      });
    },
    notifyChampion(slot, championName, scoreHome, scoreAway, message, spectatorRoomCode) {
      const cid = slotClients[slot];
      if (!cid || !allClients.has(cid)) return;
      sendToClient(cid, {
        kind: 'champion',
        championName,
        scoreHome,
        scoreAway,
        message,
        spectatorRoomCode: spectatorRoomCode ? sanitizeRoomCode(spectatorRoomCode) : undefined,
      });
    },
    notifyRoomDeleted(reason: string) {
      if (destroyed) return;
      const pkt: HostRoomDeletedPacket = {
        kind: 'room_deleted',
        reason,
      };
      // Send directly over relay WS (never drop on 8KB frame backpressure guard)
      sendRaw({ _broadcast: 'all', pkt });
      // Also push immediately over every open WebRTC DataChannel
      const serialized = JSON.stringify(pkt);
      for (const entry of rtcPeers.values()) {
        if (entry.dc && entry.dc.readyState === 'open') {
          try {
            entry.dc.send(serialized);
          } catch {
            // ignore
          }
        }
      }
    },
    kickExtraSlotsForMode(newMode: GameMode, message: string) {
      if (destroyed) return;
      const keepSlots: PlayerSlot[] =
        newMode === '2p-1v1' || newMode === '1v1-cpu'
          ? ['p1', 'p2']
          : newMode === '2v2-cpu'
            ? ['p1', 'p2', 'p3', 'p4']
            : newMode === '3v3-cpu'
              ? ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']
              : ALL_SLOTS;
      // Note: When downgrading from 2v2/3v3 -> 1v1, Home P1 stays as p1 and Away P3 (first away player)
      // becomes Away's lone player while Home P2/P3 and Away P4/P5/P6 are disconnected cleanly!
      const isDownTo1v1 = newMode === '2p-1v1' || newMode === '1v1-cpu';
      const wasTeamMode =
        currentMode === '2v2-cpu' || currentMode === '3v3-cpu' || currentMode === '5v5-cpu';
      for (const s of ALL_SLOTS) {
        const cid = slotClients[s];
        if (!cid) continue;
        // In 2v2/3v3 -> 1v1: keep p1 (Home #1) and p3 (Away #1, remapped to p2 below) and disconnect extra players!
        const shouldKick = isDownTo1v1 && wasTeamMode
          ? s !== 'p1' && s !== 'p3'
          : !keepSlots.includes(s);
        if (shouldKick) {
          sendToClient(cid, {
            kind: 'mode_switched',
            newMode,
            message,
          });
          closeClient(cid);
          handleClientDrop(cid);
        }
      }
      // If Away #1 was in slot p3 during 2v2/3v3 -> 1v1, remap their server-side slot cleanly to p2!
      if (isDownTo1v1 && wasTeamMode && slotClients.p3 && !slotClients.p2) {
        const awayCid = slotClients.p3;
        slotClients.p2 = awayCid;
        slotReady.p2 = slotReady.p3;
        slotLastSeen.p2 = slotLastSeen.p3;
        slotReconnectIds.p2 = slotReconnectIds.p3;
        profiles.p2 = { ...profiles.p3, slot: 'p2' };
        slotClients.p3 = null;
        slotReady.p3 = false;
        slotLastSeen.p3 = 0;
        slotReconnectIds.p3 = null;
        clientLockedSlot.set(awayCid, 'p2');
        sendToClient(awayCid, { kind: 'accepted', slot: 'p2' });
        callbacks.onProfileChange(profiles.p2);
      }
      currentMode = newMode;
      emitStatus();
    },
    resetReadyStates() {
      for (const s of ALL_SLOTS) slotReady[s] = false;
      emitStatus();
    },
    disconnectSlot(slot: PlayerSlot, message?: string) {
      const targets = new Set<string>();
      const primaryCid = slotClients[slot];
      if (primaryCid) targets.add(primaryCid);
      for (const [cid, locked] of clientLockedSlot.entries()) {
        if (locked === slot) targets.add(cid);
      }
      for (const cid of targets) {
        const pkt: HostReplyPacket = {
          kind: 'rejected',
          slot,
          reason: 'HOST_DISCONNECTED',
          ...(message ? { message } : {}),
        };
        sendToClient(cid, pkt);
        const rtcEntry = rtcPeers.get(cid);
        if (rtcEntry?.dc && rtcEntry.dc.readyState === 'open') {
          try {
            rtcEntry.dc.send(JSON.stringify(pkt));
          } catch {
            // ignore
          }
        }
        closeClient(cid);
        handleClientDrop(cid);
      }
    },
    destroy(opts?: { silent?: boolean }) {
      // Only send HOST_DISCONNECTED when explicitly ending a standalone room — NEVER during
      // silent Management close/failover or host_replaced handback (which would kick phones over WebRTC!).
      if (!opts?.silent && !replacedByNewerHost) {
        for (const cid of Array.from(allClients)) {
          const assignedSlot: PlayerSlot =
            clientLockedSlot.get(cid) ??
            (ALL_SLOTS.find((s) => slotClients[s] === cid) ?? 'p1');
          sendToClient(cid, {
            kind: 'rejected',
            slot: assignedSlot,
            reason: 'HOST_DISCONNECTED',
          });
        }
      }
      destroyed = true;
      window.clearInterval(staleCheckTimer);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      allClients.clear();
      spectatorClients.clear();
      clientLockedSlot.clear();
      for (const cid of Array.from(rtcPeers.keys())) {
        closeRtcPeer(cid);
      }
      try {
        ws?.close(1000, 'host_destroyed');
      } catch {
        // ignore
      }
      ws = null;
    },
  };
}

export function connectPhoneController(options: {
  roomCode: string;
  clientReconnectId?: string;
  onLobbyUpdate: (lobby: LobbySnapshot) => void;
  onFrame?: (frame: SpectatorStateSnapshot) => void;
  onTournamentMeta?: (meta: {
    availableRooms: SpectatorRoomDirectoryItem[];
    bracket: SpectatorBracketItem[];
  }) => void;
  onTransfer?: (packet: HostTransferPacket) => void;
  onEliminated?: (
    message: string,
    spectatorRoomCode?: string,
    packet?: HostEliminatedPacket,
  ) => void;
  onChampion?: (packet: HostChampionPacket) => void;
  onRoomDeleted?: (reason: string) => void;
  onModeSwitched?: (newMode: GameMode, message: string) => void;
  onStateChange: (
    state: 'connecting' | 'lobby' | 'connected' | 'slot_taken' | 'disconnected',
    message?: string,
    slot?: PlayerSlot,
  ) => void;
}): PhoneControllerClient {
  const cleanCode = sanitizeRoomCode(options.roomCode);
  const reconnectId = options.clientReconnectId || getOrCreateClientReconnectId();
  let ws: WebSocket | null = null;
  let closed = false;
  let hostOnline = false;
  let joinedSlot: PlayerSlot | null = null;
  let lastPongAt = 0;
  let lastHostOnlineAt = 0;
  let lastHostPacketAt = 0;
  let lastFrameTemplate: SpectatorStateSnapshot | null = null;
  let pendingJoinProfile: PlayerProfile | null = null;
  let lastJoinedProfile: PlayerProfile | null = null;
  let previousJoinedProfile: PlayerProfile | null = null;
  let retryAttempt = 0;
  let reconnectTimer: number | null = null;
  let connectTimeout: number | null = null;
  let hostOfflineConfirmTimer: number | null = null;
  let hostOfflineGraceTimer: number | null = null;
  let hostOfflineUiDebounceTimer: number | null = null;
  let wakeProbeTimer: number | null = null;

  const RETRY_DELAYS_MS = [500, 900, 1500, 2200, 3000, 4000];

  const clearAuxTimers = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (connectTimeout !== null) {
      window.clearTimeout(connectTimeout);
      connectTimeout = null;
    }
    if (hostOfflineConfirmTimer !== null) {
      window.clearTimeout(hostOfflineConfirmTimer);
      hostOfflineConfirmTimer = null;
    }
    if (hostOfflineGraceTimer !== null) {
      window.clearTimeout(hostOfflineGraceTimer);
      hostOfflineGraceTimer = null;
    }
    if (hostOfflineUiDebounceTimer !== null) {
      window.clearTimeout(hostOfflineUiDebounceTimer);
      hostOfflineUiDebounceTimer = null;
    }
    if (wakeProbeTimer !== null) {
      window.clearTimeout(wakeProbeTimer);
      wakeProbeTimer = null;
    }
  };

  const sendPkt = (pkt: PhonePacket) => {
    if (closed || !ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(pkt));
    } catch {
      // ignore
    }
  };

  let rtcPc: RTCPeerConnection | null = null;
  let rtcDc: RTCDataChannel | null = null;

  const closeRtcFastPath = () => {
    try {
      rtcDc?.close();
    } catch {
      // ignore
    }
    try {
      rtcPc?.close();
    } catch {
      // ignore
    }
    rtcDc = null;
    rtcPc = null;
  };

  const startRtcFastPath = () => {
    if (closed || typeof RTCPeerConnection === 'undefined') return;
    closeRtcFastPath();
    try {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }],
      });
      rtcPc = pc;
      const dc = pc.createDataChannel('drive', {
        ordered: false,
        maxRetransmits: 0,
      });
      rtcDc = dc;
      dc.onmessage = (msgEv) => {
        if (closed || typeof msgEv.data !== 'string') return;
        try {
          const raw = JSON.parse(msgEv.data);
          if (!isHostPacket(raw)) return;
          if (raw.kind === 'room_deleted') {
            joinedSlot = null;
            pendingJoinProfile = null;
            lastJoinedProfile = null;
            closed = true;
            clearAuxTimers();
            window.clearInterval(heartbeatTimer);
            options.onRoomDeleted?.(raw.reason);
            closeRtcFastPath();
            try {
              ws?.close(1000, 'room_deleted');
            } catch {
              // ignore
            }
          } else if (raw.kind === 'rejected' && raw.reason !== 'SLOT_TAKEN') {
            closed = true;
            joinedSlot = null;
            pendingJoinProfile = null;
            lastJoinedProfile = null;
            clearAuxTimers();
            window.clearInterval(heartbeatTimer);
            const kickMsg = raw.message || 'Disconnected by arena host.';
            options.onStateChange('disconnected', kickMsg);
            if (raw.message) {
              options.onRoomDeleted?.(kickMsg);
            }
            closeRtcFastPath();
            try {
              ws?.close(1000, 'host_disconnected');
            } catch {
              // ignore
            }
          }
        } catch {
          // ignore
        }
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate && !closed) {
          sendPkt({
            kind: 'rtc_signal',
            signal: { candidate: ev.candidate.toJSON() },
          });
        }
      };
      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed' ||
          pc.connectionState === 'disconnected'
        ) {
          if (rtcPc === pc) closeRtcFastPath();
        }
      };
      void pc
        .createOffer()
        .then(async (offer) => {
          if (closed || rtcPc !== pc) return;
          await pc.setLocalDescription(offer);
          sendPkt({
            kind: 'rtc_signal',
            signal: { sdp: pc.localDescription ?? offer },
          });
        })
        .catch(() => {});
    } catch {
      closeRtcFastPath();
    }
  };

  const sendJoinPacket = (profile: PlayerProfile) => {
    sendPkt({
      kind: 'join',
      slot: profile.slot,
      playerName: profile.playerName,
      teamName: profile.teamName,
      bodyColor: profile.bodyColor,
      armColor: profile.armColor,
      clientReconnectId: profile.clientReconnectId || reconnectId,
    });
  };

  const scheduleSocketRetry = (reasonMsg: string) => {
    if (closed) return;
    if (reconnectTimer !== null) return;
    // Never permanently give up while the player is still inside the room — keep retrying smoothly!
    const delayMs =
      retryAttempt < RETRY_DELAYS_MS.length
        ? RETRY_DELAYS_MS[retryAttempt]
        : 3000;
    retryAttempt += 1;
    options.onStateChange(
      'connecting',
      `${reasonMsg} (reconnecting #${retryAttempt}…)`,
    );
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      openSocket();
    }, delayMs);
  };

  const openSocket = () => {
    if (closed) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    if (connectTimeout !== null) {
      window.clearTimeout(connectTimeout);
      connectTimeout = null;
    }
    if (hostOfflineConfirmTimer !== null) {
      window.clearTimeout(hostOfflineConfirmTimer);
      hostOfflineConfirmTimer = null;
    }
    if (hostOfflineGraceTimer !== null) {
      window.clearTimeout(hostOfflineGraceTimer);
      hostOfflineGraceTimer = null;
    }
    if (hostOfflineUiDebounceTimer !== null) {
      window.clearTimeout(hostOfflineUiDebounceTimer);
      hostOfflineUiDebounceTimer = null;
    }
    if (wakeProbeTimer !== null) {
      window.clearTimeout(wakeProbeTimer);
      wakeProbeTimer = null;
    }

    hostOnline = false;
    joinedSlot = null;
    lastFrameTemplate = null;

    if (retryAttempt === 0 && !lastJoinedProfile) {
      options.onStateChange('connecting', `Connecting to Room ${cleanCode}…`);
    }

    let sock: WebSocket;
    try {
      sock = new WebSocket(`${getActiveRelayWsBase()}/ws/room/${cleanCode}?role=client`);
    } catch {
      scheduleSocketRetry(`Connecting to Room ${cleanCode}…`);
      return;
    }
    sock.binaryType = 'arraybuffer';
    ws = sock;
    let handledDrop = false;

    connectTimeout = window.setTimeout(() => {
      connectTimeout = null;
      if (closed || ws !== sock || hostOnline) return;
      handledDrop = true;
      ws = null;
      try {
        sock.close(1000, 'connect_timeout');
      } catch {
        // ignore
      }
      scheduleSocketRetry(`Waiting for Room ${cleanCode} host…`);
    }, 10000);

    const markHostPacketAlive = () => {
      const now = Date.now();
      lastPongAt = now;
      lastHostPacketAt = now;
      if (hostOfflineConfirmTimer !== null) {
        window.clearTimeout(hostOfflineConfirmTimer);
        hostOfflineConfirmTimer = null;
      }
    };

    const handleHostReady = (isNewHostEvent = false) => {
      if (connectTimeout !== null) {
        window.clearTimeout(connectTimeout);
        connectTimeout = null;
      }
      if (hostOfflineConfirmTimer !== null) {
        window.clearTimeout(hostOfflineConfirmTimer);
        hostOfflineConfirmTimer = null;
      }
      if (hostOfflineGraceTimer !== null) {
        window.clearTimeout(hostOfflineGraceTimer);
        hostOfflineGraceTimer = null;
      }
      if (hostOfflineUiDebounceTimer !== null) {
        window.clearTimeout(hostOfflineUiDebounceTimer);
        hostOfflineUiDebounceTimer = null;
      }
      const now = Date.now();
      hostOnline = true;
      retryAttempt = 0;
      lastPongAt = now;
      lastHostPacketAt = now;
      if (isNewHostEvent) {
        lastHostOnlineAt = now;
        // Close stale peer from previous host cleanly so WebSocket carries inputs immediately
        // and the new host's `accepted` packet spins up a fresh WebRTC fast-path!
        if (rtcPc) {
          closeRtcFastPath();
        }
      }

      const autoJoinProfile = pendingJoinProfile ?? lastJoinedProfile;
      if (autoJoinProfile) {
        // Silent re-join without flashing 'lobby' or 'connecting'!
        sendJoinPacket(autoJoinProfile);
      } else if (!joinedSlot) {
        options.onStateChange('lobby', `Connected to Room ${cleanCode} — choose your player!`);
      }
    };

    sock.onopen = () => {
      if (closed || ws !== sock) return;
      lastPongAt = Date.now();
    };

    sock.onmessage = (ev) => {
      if (closed || ws !== sock) return;
      if (ev.data instanceof ArrayBuffer) {
        markHostPacketAlive();
        if (!hostOnline) {
          handleHostReady(false);
        }
        const decoded = decodeBinarySpectatorFrame(ev.data, lastFrameTemplate);
        if (decoded) {
          options.onFrame?.(decoded);
        }
        return;
      }
      if (typeof ev.data !== 'string') return;
      let raw: unknown;
      try {
        raw = JSON.parse(ev.data);
      } catch {
        return;
      }

      const evt = raw as { _event?: string };
      if (evt._event === 'host_online') {
        handleHostReady(true);
        return;
      }
      if (evt._event === 'host_offline') {
        if (!hostOnline) {
          // Host is still spinning up during initial setup or a next-room failover handoff:
          // keep this WebSocket open on the target room so `host_online` immediately auto-joins!
          options.onStateChange('connecting', `Waiting for Room ${cleanCode} host…`);
          return;
        }
        // Client immunity against spurious host_offline from replaced hosts (e.g. Failover -> Management handback):
        // DO NOT immediately kill WebRTC or drop hostOnline! Probe immediately and wait 550ms to confirm.
        // If ANY host_online, pong, lobby_state, spectator_frame, or accepted arrives in those 550ms, cancel with ZERO drop!
        const offlineReceivedAt = Date.now();
        sendPkt({ kind: 'ping', slot: joinedSlot });
        if (hostOfflineConfirmTimer === null) {
          hostOfflineConfirmTimer = window.setTimeout(() => {
            hostOfflineConfirmTimer = null;
            if (closed || ws !== sock) return;
            if (lastHostOnlineAt > offlineReceivedAt || lastHostPacketAt > offlineReceivedAt) {
              return;
            }
            closeRtcFastPath();
            hostOnline = false;
            // Generous 18s host failover/reconnect grace window while keeping connState === 'connected'
            // and delaying the 'connecting' UI banner by 3.5s so <0.4s Management->Failover takeover is 100% invisible!
            if (hostOfflineUiDebounceTimer === null) {
              hostOfflineUiDebounceTimer = window.setTimeout(() => {
                hostOfflineUiDebounceTimer = null;
                if (closed || ws !== sock || hostOnline) return;
                options.onStateChange('connecting', 'Reconnecting to room…');
              }, 3500);
            }
            if (hostOfflineGraceTimer === null) {
              hostOfflineGraceTimer = window.setTimeout(() => {
                hostOfflineGraceTimer = null;
                if (closed || ws !== sock || hostOnline) return;
                handledDrop = true;
                ws = null;
                try {
                  sock.close(1000, 'host_offline_grace_expired');
                } catch {
                  // ignore
                }
                scheduleSocketRetry(`Reconnecting to Room ${cleanCode}…`);
              }, 18000);
            }
          }, 550);
        }
        return;
      }

      if (!isHostPacket(raw)) return;
      markHostPacketAlive();

      if (raw.kind === 'pong') {
        if (!hostOnline) {
          handleHostReady(false);
        }
        return;
      }
      if (raw.kind === 'lobby_state') {
        if (!hostOnline) {
          handleHostReady(false);
        }
        options.onLobbyUpdate(raw.lobby);
        return;
      }
      if (raw.kind === 'spectator_frame') {
        if (!hostOnline) {
          handleHostReady(false);
        }
        lastFrameTemplate = raw.frame;
        options.onFrame?.(raw.frame);
        return;
      }
      if (raw.kind === 'tournament_meta') {
        options.onTournamentMeta?.({
          availableRooms: raw.availableRooms,
          bracket: raw.bracket,
        });
        return;
      }
      if (raw.kind === 'transfer') {
        options.onTransfer?.(raw);
        return;
      }
      if (raw.kind === 'eliminated') {
        options.onEliminated?.(raw.message, raw.spectatorRoomCode, raw);
        return;
      }
      if (raw.kind === 'champion') {
        options.onChampion?.(raw);
        return;
      }
      if (raw.kind === 'room_deleted') {
        joinedSlot = null;
        pendingJoinProfile = null;
        lastJoinedProfile = null;
        closed = true;
        clearAuxTimers();
        window.clearInterval(heartbeatTimer);
        options.onRoomDeleted?.(raw.reason);
        try {
          sock.close(1000, 'room_deleted');
        } catch {
          // ignore
        }
        return;
      }
      if (raw.kind === 'mode_switched') {
        joinedSlot = null;
        pendingJoinProfile = null;
        lastJoinedProfile = null;
        closed = true;
        clearAuxTimers();
        window.clearInterval(heartbeatTimer);
        options.onModeSwitched?.(raw.newMode, raw.message);
        try {
          sock.close(1000, 'mode_switched');
        } catch {
          // ignore
        }
        return;
      }
      if (raw.kind === 'accepted' && raw.slot) {
        if (connectTimeout !== null) {
          window.clearTimeout(connectTimeout);
          connectTimeout = null;
        }
        if (hostOfflineConfirmTimer !== null) {
          window.clearTimeout(hostOfflineConfirmTimer);
          hostOfflineConfirmTimer = null;
        }
        if (hostOfflineGraceTimer !== null) {
          window.clearTimeout(hostOfflineGraceTimer);
          hostOfflineGraceTimer = null;
        }
        if (hostOfflineUiDebounceTimer !== null) {
          window.clearTimeout(hostOfflineUiDebounceTimer);
          hostOfflineUiDebounceTimer = null;
        }
        if (wakeProbeTimer !== null) {
          window.clearTimeout(wakeProbeTimer);
          wakeProbeTimer = null;
        }
        hostOnline = true;
        markHostPacketAlive();
        joinedSlot = raw.slot;
        retryAttempt = 0;
        pendingJoinProfile = null;
        if (lastJoinedProfile) {
          lastJoinedProfile = { ...lastJoinedProfile, slot: raw.slot };
        }
        options.onStateChange('connected', `Playing as ${raw.slot.toUpperCase()}`, raw.slot);
        if (
          !rtcPc ||
          rtcPc.connectionState === 'failed' ||
          rtcPc.connectionState === 'closed' ||
          rtcPc.connectionState === 'disconnected'
        ) {
          startRtcFastPath();
        }
        return;
      }
      if (raw.kind === 'rtc_signal' && rtcPc && typeof RTCPeerConnection !== 'undefined') {
        try {
          if (raw.signal.sdp) {
            void rtcPc
              .setRemoteDescription(new RTCSessionDescription(raw.signal.sdp))
              .catch(() => {});
          } else if (raw.signal.candidate) {
            void rtcPc.addIceCandidate(new RTCIceCandidate(raw.signal.candidate)).catch(() => {});
          }
        } catch {
          // ignore
        }
        return;
      }
      if (raw.kind === 'rejected') {
        if (raw.reason === 'SLOT_TAKEN') {
          pendingJoinProfile = null;
          // Preserve existing connected slot profile if a live switch attempt was rejected
          lastJoinedProfile = joinedSlot ? previousJoinedProfile : null;
          previousJoinedProfile = null;
          options.onStateChange(
            'slot_taken',
            `${raw.slot?.toUpperCase() ?? 'Slot'} is already taken! Only 1 device allowed — pick another player.`,
            raw.slot,
          );
        } else {
          // Explicitly kicked by arena host: stop auto-retrying
          closed = true;
          joinedSlot = null;
          pendingJoinProfile = null;
          lastJoinedProfile = null;
          clearAuxTimers();
          window.clearInterval(heartbeatTimer);
          const kickMsg = raw.message || 'Disconnected by arena host.';
          options.onStateChange('disconnected', kickMsg);
          if (raw.message) {
            options.onRoomDeleted?.(kickMsg);
          }
          try {
            sock.close(1000, 'host_disconnected');
          } catch {
            // ignore
          }
        }
      }
    };

    const handleSocketDrop = () => {
      if (handledDrop || closed || ws !== sock) return;
      handledDrop = true;
      closeRtcFastPath();
      ws = null;
      joinedSlot = null;
      hostOnline = false;
      if (connectTimeout !== null) {
        window.clearTimeout(connectTimeout);
        connectTimeout = null;
      }
      if (hostOfflineConfirmTimer !== null) {
        window.clearTimeout(hostOfflineConfirmTimer);
        hostOfflineConfirmTimer = null;
      }
      if (hostOfflineGraceTimer !== null) {
        window.clearTimeout(hostOfflineGraceTimer);
        hostOfflineGraceTimer = null;
      }
      if (hostOfflineUiDebounceTimer !== null) {
        window.clearTimeout(hostOfflineUiDebounceTimer);
        hostOfflineUiDebounceTimer = null;
      }
      if (wakeProbeTimer !== null) {
        window.clearTimeout(wakeProbeTimer);
        wakeProbeTimer = null;
      }
      scheduleSocketRetry(`Reconnecting to Room ${cleanCode}…`);
    };

    sock.onclose = handleSocketDrop;
    sock.onerror = () => {
      handleSocketDrop();
      try {
        sock.close();
      } catch {
        // ignore
      }
    };
  };

  // Brisk 3s heartbeat keeps host slotLastSeen < 3.5s (well under 25s stale reap) & tolerates tab throttling (18s dead threshold)
  const heartbeatTimer = window.setInterval(() => {
    if (closed) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (hostOnline) {
        if (lastPongAt > 0 && Date.now() - lastPongAt > 18000) {
          const staleSock = ws;
          closeRtcFastPath();
          ws = null;
          joinedSlot = null;
          hostOnline = false;
          try {
            staleSock.close();
          } catch {
            // ignore
          }
          scheduleSocketRetry(`Reconnecting to Room ${cleanCode}…`);
          return;
        }
        sendPkt({ kind: 'ping', slot: joinedSlot });
      } else if (joinedSlot || lastJoinedProfile) {
        // Quiet probe while waiting for host_online so any already-live host replies immediately
        sendPkt({ kind: 'ping', slot: joinedSlot });
      }
    }
  }, 3000);

  openSocket();

  return {
    joinSlot(profile) {
      const enriched: PlayerProfile = {
        ...profile,
        clientReconnectId: profile.clientReconnectId || reconnectId,
      };
      previousJoinedProfile = joinedSlot ? lastJoinedProfile : null;
      lastJoinedProfile = enriched;
      pendingJoinProfile = enriched;
      if (ws && ws.readyState === WebSocket.OPEN && hostOnline) {
        sendJoinPacket(enriched);
      }
    },
    updateProfile(profile) {
      const targetSlot = joinedSlot;
      if (lastJoinedProfile) {
        lastJoinedProfile = {
          ...lastJoinedProfile,
          ...profile,
          slot: targetSlot ?? profile.slot,
          clientReconnectId: profile.clientReconnectId || reconnectId,
        };
      }
      if (targetSlot) {
        sendPkt({
          kind: 'profile',
          slot: targetSlot,
          playerName: profile.playerName,
          teamName: profile.teamName,
          bodyColor: profile.bodyColor,
          armColor: profile.armColor,
        });
      }
    },
    setReady(ready) {
      if (joinedSlot) {
        sendPkt({
          kind: 'ready',
          slot: joinedSlot,
          ready,
        });
      }
    },
    sendDrive(throttle, turn, speedLevel, active, controlMode) {
      if (joinedSlot) {
        const pkt: ControllerDrivePacket = {
          kind: 'drive',
          slot: joinedSlot,
          throttle,
          turn,
          speedLevel,
          active,
          controlMode,
        };
        if (rtcDc && rtcDc.readyState === 'open') {
          // Drop stale active drive frames when DataChannel buffer is congested; never drop stop (active=false)
          if (active && rtcDc.bufferedAmount >= MAX_WS_BACKPRESSURE_BYTES) {
            return;
          }
          try {
            rtcDc.send(JSON.stringify(pkt));
            return;
          } catch {
            // fall back to WebSocket
          }
        }
        // Backpressure guard prevents slow mobile connections from queuing multi-second drive lag
        if (active && (!ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount >= MAX_WS_BACKPRESSURE_BYTES)) {
          return;
        }
        sendPkt(pkt);
      }
    },
    sendAction(action, payload) {
      if (joinedSlot) {
        sendPkt({
          kind: 'action',
          slot: joinedSlot,
          action,
          ...(payload !== undefined ? { payload } : {}),
        });
      }
    },
    checkHealthAndReconnect() {
      if (closed) return;
      if (wakeProbeTimer !== null) {
        window.clearTimeout(wakeProbeTimer);
        wakeProbeTimer = null;
      }
      // Never kill an in-flight connecting socket on tab focus/wake!
      if (ws && ws.readyState === WebSocket.CONNECTING) {
        return;
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        clearAuxTimers();
        retryAttempt = 0;
        const oldWs = ws;
        ws = null;
        joinedSlot = null;
        hostOnline = false;
        try {
          oldWs?.close(1000, 'wake_reconnect');
        } catch {
          // ignore
        }
        if (!lastJoinedProfile) {
          options.onStateChange('connecting', `Reconnecting to Room ${cleanCode}…`);
        }
        openSocket();
        return;
      }

      // Socket is OPEN — probe silently first; only reconnect if no host reply arrives within 3.5s!
      const probeAt = Date.now();
      sendPkt({ kind: 'ping', slot: joinedSlot });
      wakeProbeTimer = window.setTimeout(() => {
        wakeProbeTimer = null;
        if (closed) return;
        if (lastPongAt < probeAt && (!ws || ws.readyState !== WebSocket.OPEN || !hostOnline || Date.now() - lastPongAt > 6000)) {
          clearAuxTimers();
          retryAttempt = 0;
          const deadWs = ws;
          closeRtcFastPath();
          ws = null;
          joinedSlot = null;
          hostOnline = false;
          try {
            deadWs?.close(1000, 'wake_probe_timeout');
          } catch {
            // ignore
          }
          options.onStateChange('connecting', `Reconnecting to Room ${cleanCode}…`);
          openSocket();
        }
      }, 3500);
    },
    disconnect() {
      closed = true;
      closeRtcFastPath();
      clearAuxTimers();
      window.clearInterval(heartbeatTimer);
      pendingJoinProfile = null;
      lastJoinedProfile = null;
      try {
        if (joinedSlot) {
          sendPkt({
            kind: 'drive',
            slot: joinedSlot,
            throttle: 0,
            turn: 0,
            speedLevel: 6,
            active: false,
          });
        }
        ws?.close(1000, 'client_disconnect');
      } catch {
        // ignore
      }
      ws = null;
    },
  };
}

export interface SpectatorClient {
  updateSlotProfile(profile: PlayerProfile): void;
  sendAction(slot: PlayerSlot, action: ControllerAction, payload?: string): void;
  disconnect(): void;
}

/** Read-only Spectator WebSocket client: subscribes to a Room Host's live 3D state stream via Cloudflare Edge. */
export function connectSpectatorClient(options: {
  roomCode: string;
  onFrame: (frame: SpectatorStateSnapshot) => void;
  onLobbyUpdate?: (lobby: LobbySnapshot) => void;
  onTournamentMeta?: (meta: {
    availableRooms: SpectatorRoomDirectoryItem[];
    bracket: SpectatorBracketItem[];
  }) => void;
  onTransfer?: (packet: HostSpectatorTransferPacket) => void;
  onRoomDeleted?: (reason: string) => void;
  onModeSwitched?: (newMode: GameMode, message: string) => void;
  onStateChange: (
    state: 'connecting' | 'connected' | 'disconnected',
    message?: string,
  ) => void;
}): SpectatorClient {
  const cleanCode = sanitizeRoomCode(options.roomCode);
  let ws: WebSocket | null = null;
  let closed = false;
  let hostOnline = false;
  let hadDataOrHost = false;
  let lastDataAt = 0;
  let lastHostOnlineAt = 0;
  let lastFrameTemplate: SpectatorStateSnapshot | null = null;
  let connectTimeout: number | null = null;
  let reconnectTimer: number | null = null;
  let hostOfflineConfirmTimer: number | null = null;
  let retryAttempt = 0;
  const RETRY_DELAYS_MS = [500, 1000, 1800, 3000];

  const clearTimers = () => {
    if (connectTimeout !== null) {
      window.clearTimeout(connectTimeout);
      connectTimeout = null;
    }
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (hostOfflineConfirmTimer !== null) {
      window.clearTimeout(hostOfflineConfirmTimer);
      hostOfflineConfirmTimer = null;
    }
  };

  const sendPkt = (pkt: PhonePacket) => {
    if (closed || !ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(pkt));
    } catch {
      // ignore
    }
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer !== null) return;
    const delayMs =
      retryAttempt < RETRY_DELAYS_MS.length ? RETRY_DELAYS_MS[retryAttempt] : 3000;
    retryAttempt += 1;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      openSocket();
    }, delayMs);
  };

  const markHostConnected = () => {
    hostOnline = true;
    hadDataOrHost = true;
    retryAttempt = 0;
    lastDataAt = Date.now();
    if (connectTimeout !== null) {
      window.clearTimeout(connectTimeout);
      connectTimeout = null;
    }
    if (hostOfflineConfirmTimer !== null) {
      window.clearTimeout(hostOfflineConfirmTimer);
      hostOfflineConfirmTimer = null;
    }
    options.onStateChange('connected', `Spectating Room ${cleanCode}`);
  };

  const openSocket = () => {
    if (closed) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    if (connectTimeout !== null) {
      window.clearTimeout(connectTimeout);
      connectTimeout = null;
    }
    if (hostOfflineConfirmTimer !== null) {
      window.clearTimeout(hostOfflineConfirmTimer);
      hostOfflineConfirmTimer = null;
    }
    hostOnline = false;
    lastFrameTemplate = null;

    if (retryAttempt === 0) {
      options.onStateChange('connecting', `Connecting to Room ${cleanCode}…`);
    }

    let sock: WebSocket;
    try {
      sock = new WebSocket(
        `${getActiveRelayWsBase()}/ws/room/${cleanCode}?role=client&spectator=1`,
      );
    } catch {
      scheduleReconnect();
      return;
    }
    sock.binaryType = 'arraybuffer';
    ws = sock;
    let handledDrop = false;

    connectTimeout = window.setTimeout(() => {
      connectTimeout = null;
      if (!closed && ws === sock && !hostOnline) {
        options.onStateChange('disconnected', `Could not reach Room ${cleanCode}.`);
      }
    }, 9000);

    sock.onmessage = (ev) => {
      if (closed || ws !== sock) return;
      if (ev.data instanceof ArrayBuffer) {
        lastDataAt = Date.now();
        hadDataOrHost = true;
        if (hostOfflineConfirmTimer !== null) {
          window.clearTimeout(hostOfflineConfirmTimer);
          hostOfflineConfirmTimer = null;
        }
        if (!hostOnline) {
          markHostConnected();
        }
        const decoded = decodeBinarySpectatorFrame(ev.data, lastFrameTemplate);
        if (decoded) {
          options.onFrame(decoded);
        }
        return;
      }
      if (typeof ev.data !== 'string') return;
      let raw: unknown;
      try {
        raw = JSON.parse(ev.data);
      } catch {
        return;
      }

      const evt = raw as { _event?: string };
      if (evt._event === 'host_online') {
        lastHostOnlineAt = Date.now();
        lastDataAt = lastHostOnlineAt;
        if (hostOfflineConfirmTimer !== null) {
          window.clearTimeout(hostOfflineConfirmTimer);
          hostOfflineConfirmTimer = null;
        }
        sendPkt({ kind: 'spectate' });
        markHostConnected();
        return;
      }
      if (evt._event === 'host_offline') {
        // Guard against spurious host_offline right after host_online (e.g. Management-reopen handback):
        // probe immediately and confirm after 350ms so genuine Management close still triggers failover in < 400ms!
        const wasActive = hostOnline || hadDataOrHost;
        if (!wasActive) return;
        const offlineReceivedAt = Date.now();
        sendPkt({ kind: 'ping', slot: null });
        if (hostOfflineConfirmTimer === null) {
          hostOfflineConfirmTimer = window.setTimeout(() => {
            hostOfflineConfirmTimer = null;
            if (closed || ws !== sock) return;
            if (lastHostOnlineAt > offlineReceivedAt || lastDataAt > offlineReceivedAt) {
              return;
            }
            hostOnline = false;
            options.onStateChange('disconnected', 'host_offline');
          }, 350);
        }
        return;
      }

      if (!isHostPacket(raw)) return;
      lastDataAt = Date.now();
      if (hostOfflineConfirmTimer !== null) {
        window.clearTimeout(hostOfflineConfirmTimer);
        hostOfflineConfirmTimer = null;
      }
      if (!hostOnline) {
        markHostConnected();
      }
      if (raw.kind === 'spectator_frame') {
        lastFrameTemplate = raw.frame;
        options.onFrame(raw.frame);
      } else if (raw.kind === 'lobby_state') {
        options.onLobbyUpdate?.(raw.lobby);
      } else if (raw.kind === 'tournament_meta') {
        options.onTournamentMeta?.({
          availableRooms: raw.availableRooms,
          bracket: raw.bracket,
        });
      } else if (raw.kind === 'spectator_transfer') {
        options.onTransfer?.(raw);
      } else if (raw.kind === 'room_deleted') {
        closed = true;
        clearTimers();
        window.clearInterval(heartbeatTimer);
        options.onRoomDeleted?.(raw.reason);
        try {
          sock.close(1000, 'room_deleted');
        } catch {
          // ignore
        }
      }
    };

    const handleDrop = (reason: string) => {
      if (handledDrop || closed || ws !== sock) return;
      handledDrop = true;
      ws = null;
      hostOnline = false;
      if (connectTimeout !== null) {
        window.clearTimeout(connectTimeout);
        connectTimeout = null;
      }
      if (hostOfflineConfirmTimer !== null) {
        window.clearTimeout(hostOfflineConfirmTimer);
        hostOfflineConfirmTimer = null;
      }
      options.onStateChange('disconnected', reason);
      scheduleReconnect();
    };

    sock.onclose = () => {
      handleDrop('host_offline');
    };

    sock.onerror = () => {
      handleDrop('Spectator stream error');
      try {
        sock.close();
      } catch {
        // ignore
      }
    };
  };

  const heartbeatTimer = window.setInterval(() => {
    if (closed) return;
    if (ws && ws.readyState === WebSocket.OPEN && hostOnline) {
      if (lastDataAt > 0 && Date.now() - lastDataAt > 12000) {
        const staleSock = ws;
        ws = null;
        hostOnline = false;
        options.onStateChange('disconnected', 'host_offline');
        try {
          staleSock.close();
        } catch {
          // ignore
        }
        scheduleReconnect();
        return;
      }
      sendPkt({ kind: 'ping', slot: null });
    }
  }, 4500);

  openSocket();

  return {
    updateSlotProfile(profile) {
      sendPkt({
        kind: 'profile',
        slot: profile.slot,
        playerName: profile.playerName,
        teamName: profile.teamName,
        bodyColor: profile.bodyColor,
        armColor: profile.armColor,
      });
    },
    sendAction(slot, action, payload) {
      sendPkt({
        kind: 'action',
        slot,
        action,
        ...(payload !== undefined ? { payload } : {}),
      });
    },
    disconnect() {
      closed = true;
      window.clearInterval(heartbeatTimer);
      clearTimers();
      try {
        ws?.close(1000, 'spectator_disconnect');
      } catch {
        // ignore
      }
      ws = null;
    },
  };
}

// ============================================================================
// CROSS-DEVICE LIVE MANAGEMENT HUB SYNC (PeerJS WebRTC — zero backend needed!)
// Connects PC Tournament Team Portals directly to ?view=management across ANY
// browser, window, or laptop so created teams & 1v1 scans live-update Management
// and push the live Tournament Bracket back to every PC Team Screen!
// ============================================================================

export const MGMT_HUB_PEER_ID = 'erovoutika-mgmt-hub-v1';

export type ManagementHubCommand =
  | {
      kind: 'register_team';
      teamName: string;
      mode: GameMode;
      targetScore: number | null;
      clientId?: string;
    }
  | {
      kind: 'register_1v1';
      homeName: string;
      awayName?: string;
      targetScore: number | null;
      pickRandomOpponent?: boolean;
      clientId?: string;
    }
  | {
      kind: 'sync_players';
      teamName: string;
      mode: GameMode;
      targetScore: number | null;
      playerNames: string[];
      clientId?: string;
    }
  | {
      kind: 'unregister_team';
      teamName: string;
      clientId?: string;
    }
  | {
      kind: 'update_robot_profile';
      teamName: string;
      slot: PlayerSlot;
      bodyColor: string;
      armColor: string;
      playerName: string;
      clientId?: string;
    }
  | {
      kind: 'relay_player_connect';
      teamName: string;
      slot: PlayerSlot;
      connected: boolean;
      playerName?: string;
      bodyColor?: string;
      armColor?: string;
      clientId?: string;
    }
  | {
      kind: 'relay_player_input';
      teamName: string;
      slot: PlayerSlot;
      throttle: number;
      turn: number;
      speedLevel: number;
      active: boolean;
      controlMode?: ControlMode;
      clientId?: string;
    }
  | {
      kind: 'relay_player_ready';
      teamName: string;
      slot: PlayerSlot;
      ready: boolean;
      clientId?: string;
    }
  | {
      kind: 'reclaim_team';
      teamName: string;
      mode: GameMode;
      clientId: string;
      matchId?: string;
    }
  | {
      kind: 'toggle_bye_ai';
      teamName: string;
      enabled: boolean;
      clientId?: string;
    }
  | {
      kind: 'relay_player_view';
      teamName: string;
      flippedOverhead: boolean;
      cameraMode: CameraMode;
      clientId?: string;
    }
  | {
      kind: 'register_standby_team';
      targetSlotId: string;
      teamName: string;
      playerNames?: string[];
      clientId?: string;
    };

export interface ManagementHubServer {
  peerId: string;
  broadcastState(state: unknown): void;
  destroy(opts?: { silent?: boolean }): void;
}

export function createManagementHubServer(callbacks: {
  tournamentId?: string | null;
  getState: () => unknown;
  onCommand: (cmd: ManagementHubCommand) => void;
  onRemoteState?: (state: unknown) => void;
  onHubReady?: (peerId: string) => void;
  onHubError?: (err: string) => void;
}): ManagementHubServer {
  let destroyed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let backpressureFlushTimer: number | null = null;
  let pendingBackpressureState: unknown = null;
  let hasPendingBackpressureState = false;
  let lastSentStateJson: string | null = null;
  let hydratedOnce = false;
  const hubPeerId = getManagementHubPeerId(callbacks.tournamentId);

  const flushStateNow = (state: unknown) => {
    if (destroyed || !ws || ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount >= MAX_WS_BACKPRESSURE_BYTES) {
      pendingBackpressureState = state;
      hasPendingBackpressureState = true;
      if (backpressureFlushTimer === null) {
        backpressureFlushTimer = window.setTimeout(() => {
          backpressureFlushTimer = null;
          if (!hasPendingBackpressureState) return;
          const next = pendingBackpressureState;
          pendingBackpressureState = null;
          hasPendingBackpressureState = false;
          flushStateNow(next);
        }, 100);
      }
      return;
    }
    let serialized: string;
    try {
      serialized = JSON.stringify({ kind: 'mgmt_state', state });
    } catch {
      return;
    }
    if (serialized === lastSentStateJson) return;
    lastSentStateJson = serialized;
    try {
      ws.send(serialized);
    } catch {
      // ignore
    }
  };

  const openHostSocket = () => {
    if (destroyed) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    const sock = new WebSocket(`${getActiveRelayWsBase()}/ws/hub/${hubPeerId}?role=host`);
    ws = sock;

    sock.onopen = () => {
      if (destroyed || ws !== sock) return;
      lastSentStateJson = null;
      callbacks.onHubReady?.(hubPeerId);
      const initial = callbacks.getState() as {
        seedRooms?: unknown[];
        syncedSlots?: unknown[];
        tournamentCreated?: boolean;
      } | null;
      const hasData = Boolean(
        initial &&
          ((Array.isArray(initial.seedRooms) && initial.seedRooms.length > 0) ||
            (Array.isArray(initial.syncedSlots) && initial.syncedSlots.length > 0) ||
            initial.tournamentCreated),
      );
      if (hasData) {
        flushStateNow(initial);
      }
      // Never blindly overwrite persisted MgmtHubDO state with an empty 0-tournament state on fresh boot
    };

    sock.onmessage = (ev) => {
      if (destroyed || typeof ev.data !== 'string') return;
      let pkt: ManagementHubCommand | { kind?: string; state?: unknown };
      try {
        pkt = JSON.parse(ev.data) as ManagementHubCommand | { kind?: string; state?: unknown };
      } catch {
        return;
      }
      if (pkt.kind === 'mgmt_state' && 'state' in pkt && pkt.state) {
        callbacks.onRemoteState?.(pkt.state);
        return;
      }
      if (
        pkt.kind === 'register_team' ||
        pkt.kind === 'register_1v1' ||
        pkt.kind === 'sync_players' ||
        pkt.kind === 'unregister_team' ||
        pkt.kind === 'update_robot_profile' ||
        pkt.kind === 'relay_player_connect' ||
        pkt.kind === 'relay_player_input' ||
        pkt.kind === 'relay_player_ready' ||
        pkt.kind === 'reclaim_team' ||
        pkt.kind === 'toggle_bye_ai' ||
        pkt.kind === 'relay_player_view' ||
        pkt.kind === 'register_standby_team'
      ) {
        callbacks.onCommand(pkt as ManagementHubCommand);
      }
    };

    sock.onerror = () => {
      if (!destroyed) callbacks.onHubError?.('hub_ws_error');
    };

    sock.onclose = (ev) => {
      if (ws === sock) ws = null;
      if (destroyed) return;
      if (ev.reason === 'hub_host_replaced') {
        // Another Management device is actively hosting on a single-host relay.
        // Never ping-pong kick each other — stay synced passively as a read/update client!
        callbacks.onHubError?.('hub_host_replaced');
        if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          if (destroyed) return;
          try {
            const clientSock = new WebSocket(
              `${getActiveRelayWsBase()}/ws/hub/${hubPeerId}?role=client`,
            );
            ws = clientSock;
            clientSock.onmessage = (msgEv) => {
              if (destroyed || typeof msgEv.data !== 'string') return;
              try {
                const pkt = JSON.parse(msgEv.data) as { kind?: string; state?: unknown };
                if (pkt.kind === 'mgmt_state' && pkt.state) {
                  callbacks.onRemoteState?.(pkt.state);
                }
              } catch {
                // ignore
              }
            };
          } catch {
            // ignore
          }
        }, 600);
        return;
      }
      callbacks.onHubError?.('hub_ws_closed');
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        openHostSocket();
      }, 2500);
    };
  };

  // On every fresh Management mount, peek as role=client for up to 1.2s first
  // so this device hydrates & merges any remote tournaments persisted in MgmtHubDO
  // before claiming host (prevents a stale or 1-slot tab from overwriting the cloud!).
  const openSocket = () => {
    if (destroyed) return;
    if (hydratedOnce) {
      openHostSocket();
      return;
    }
    hydratedOnce = true;
    let settled = false;
    let peekSock: WebSocket | null = null;
    const finishPeek = () => {
      if (settled) return;
      settled = true;
      try {
        peekSock?.close();
      } catch {
        // ignore
      }
      peekSock = null;
      openHostSocket();
    };
    const timer = window.setTimeout(finishPeek, 1200);
    try {
      peekSock = new WebSocket(`${getActiveRelayWsBase()}/ws/hub/${hubPeerId}?role=client`);
      peekSock.onmessage = (ev) => {
        if (destroyed || typeof ev.data !== 'string') return;
        try {
          const pkt = JSON.parse(ev.data) as { kind?: string; state?: unknown };
          if (pkt.kind === 'mgmt_state' && pkt.state) {
            callbacks.onRemoteState?.(pkt.state);
            window.clearTimeout(timer);
            finishPeek();
          }
        } catch {
          // ignore
        }
      };
      peekSock.onerror = () => {
        window.clearTimeout(timer);
        finishPeek();
      };
      peekSock.onclose = () => {
        window.clearTimeout(timer);
        finishPeek();
      };
    } catch {
      window.clearTimeout(timer);
      finishPeek();
    }
  };

  openSocket();

  return {
    peerId: hubPeerId,
    broadcastState(state: unknown) {
      flushStateNow(state);
    },
    destroy() {
      destroyed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (backpressureFlushTimer !== null) {
        window.clearTimeout(backpressureFlushTimer);
        backpressureFlushTimer = null;
      }
      pendingBackpressureState = null;
      hasPendingBackpressureState = false;
      lastSentStateJson = null;
      try {
        ws?.close(1000, 'hub_destroyed');
      } catch {
        // ignore
      }
      ws = null;
    },
  };
}

export interface ManagementHubClient {
  sendCommand(cmd: ManagementHubCommand): void;
  disconnect(): void;
}

/**
 * Probes Cloudflare MgmtHubDO's HTTP status endpoint (`/ws/hub/<id>`) to check whether at least one
 * live Management `role=host` tab is actually connected (as opposed to only an open client WS with 0 hosts).
 * Returns `true` if hosts > 0, `false` if hosts === 0, or `null` if the probe fails.
 */
export async function checkManagementHubHostOnline(
  tournamentId?: string | null,
): Promise<boolean | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  const hubPeerId = getManagementHubPeerId(tournamentId);
  try {
    const res = await fetch(`${getActiveRelayHttpBase()}/ws/hub/${encodeURIComponent(hubPeerId)}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { hosts?: unknown };
    if (typeof data?.hosts === 'number') {
      return data.hosts > 0;
    }
    return null;
  } catch {
    return null;
  }
}

export function connectToManagementHub(callbacks: {
  tournamentId?: string | null;
  onState: (state: unknown) => void;
  onConnectedChange?: (connected: boolean) => void;
  onHostOnline?: () => void;
}): ManagementHubClient {
  let closed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  const pendingQueue: ManagementHubCommand[] = [];
  const hubPeerId = getManagementHubPeerId(callbacks.tournamentId);

  const openConnection = () => {
    if (closed) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    const sock = new WebSocket(`${getActiveRelayWsBase()}/ws/hub/${hubPeerId}?role=client`);
    ws = sock;

    sock.onopen = () => {
      if (closed || ws !== sock) return;
      callbacks.onConnectedChange?.(true);
      while (pendingQueue.length > 0) {
        const cmd = pendingQueue.shift();
        if (cmd) {
          try {
            sock.send(JSON.stringify(cmd));
          } catch {
            // ignore
          }
        }
      }
    };

    sock.onmessage = (ev) => {
      if (closed || typeof ev.data !== 'string') return;
      let msg: { kind?: string; state?: unknown };
      try {
        msg = JSON.parse(ev.data) as { kind?: string; state?: unknown };
      } catch {
        return;
      }
      if (msg.kind === 'mgmt_state' && msg.state) {
        callbacks.onState(msg.state);
      } else if (msg.kind === 'hub_host_online') {
        callbacks.onHostOnline?.();
      }
    };

    const scheduleReconnect = () => {
      if (ws === sock) ws = null;
      if (closed) return;
      callbacks.onConnectedChange?.(false);
      if (reconnectTimer === null) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          openConnection();
        }, 1500);
      }
    };

    sock.onclose = scheduleReconnect;
    sock.onerror = scheduleReconnect;
  };

  openConnection();

  return {
    sendCommand(cmd: ManagementHubCommand) {
      if (closed) return;
      if (cmd.kind === 'relay_player_input') {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          openConnection();
          return;
        }
        // Drop stale active drive frames when send buffer is backed up; always let stop (active=false) through
        if (cmd.active && ws.bufferedAmount >= MAX_WS_BACKPRESSURE_BYTES) {
          return;
        }
        try {
          ws.send(JSON.stringify(cmd));
        } catch {
          // ignore transient send error on high-frequency input
        }
        return;
      }
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(cmd));
          return;
        } catch {
          // fall through to queue
        }
      }
      pendingQueue.push(cmd);
      if (pendingQueue.length > 20) pendingQueue.shift();
      openConnection();
    },
    disconnect() {
      closed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      try {
        ws?.close(1000, 'hub_client_disconnect');
      } catch {
        // ignore
      }
      ws = null;
    },
  };
}

// ============================================================================
// ONLINE 1V1 MATCHMAKING QUEUE CLIENT (/ws/queue on Cloudflare Edge Relay)
// ============================================================================

export interface QueueMatchFoundPacket {
  kind: 'match_found';
  roomCode: string;
  role: 'host' | 'guest';
  side: 'home' | 'away';
  homeName: string;
  awayName: string;
  homeBodyColor: string;
  homeArmColor: string;
  awayBodyColor: string;
  awayArmColor: string;
}

export interface MatchmakingQueueClient {
  cancel(): void;
}

export function connectMatchmakingQueue(options: {
  playerName: string;
  bodyColor: string;
  armColor: string;
  /** Optional isolated queue hub id (e.g. '__sumo_queue__'); omitted uses Soccer's global /ws/queue */
  queueId?: string;
  onConnected?: () => void;
  onStatus?: (waitingCount: number) => void;
  onMatchFound: (match: QueueMatchFoundPacket) => void;
  onDisconnected?: (reason?: string) => void;
}): MatchmakingQueueClient {
  let closed = false;
  let matched = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let pingTimer: number | null = null;

  const cleanName = options.playerName.trim().toUpperCase().slice(0, 12) || 'PLAYER';

  const stopTimers = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const openSocket = () => {
    if (closed || matched) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    const wsPath = options.queueId
      ? `/ws/hub/${encodeURIComponent(options.queueId)}?queue=1`
      : '/ws/queue';
    const sock = new WebSocket(`${getActiveRelayWsBase()}${wsPath}`);
    ws = sock;

    sock.onopen = () => {
      if (closed || matched || ws !== sock) {
        try {
          sock.close(1000, 'stale');
        } catch {
          // ignore
        }
        return;
      }
      options.onConnected?.();
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
        const region = tz.startsWith('America/')
          ? 'US'
          : tz.startsWith('Europe/') || tz.startsWith('Africa/')
            ? 'EU'
            : 'SEA';
        sock.send(
          JSON.stringify({
            kind: 'queue_join',
            playerName: cleanName,
            bodyColor: options.bodyColor,
            armColor: options.armColor,
            region,
          }),
        );
      } catch {
        // ignore
      }
      if (pingTimer === null) {
        pingTimer = window.setInterval(() => {
          if (closed || matched || !ws || ws.readyState !== WebSocket.OPEN) return;
          try {
            ws.send(JSON.stringify({ kind: 'ping' }));
          } catch {
            // ignore
          }
        }, 12000);
      }
    };

    sock.onmessage = (ev) => {
      if (closed || matched || typeof ev.data !== 'string') return;
      let msg: Omit<Partial<QueueMatchFoundPacket>, 'kind'> & {
        kind?: string;
        waitingCount?: number;
      };
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.kind === 'queue_status' && typeof msg.waitingCount === 'number') {
        options.onStatus?.(msg.waitingCount);
        return;
      }
      if (msg.kind === 'match_found' && msg.roomCode && msg.role && msg.side) {
        matched = true;
        stopTimers();
        try {
          sock.close(1000, 'matched');
        } catch {
          // ignore
        }
        ws = null;
        options.onMatchFound(msg as QueueMatchFoundPacket);
      }
    };

    const handleDrop = () => {
      if (ws === sock) ws = null;
      if (closed || matched) return;
      options.onDisconnected?.('Reconnecting to matchmaking queue…');
      if (reconnectTimer === null) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          openSocket();
        }, 1500);
      }
    };

    sock.onclose = handleDrop;
    sock.onerror = handleDrop;
  };

  openSocket();

  return {
    cancel() {
      closed = true;
      stopTimers();
      try {
        ws?.close(1000, 'queue_cancelled');
      } catch {
        // ignore
      }
      ws = null;
    },
  };
}
