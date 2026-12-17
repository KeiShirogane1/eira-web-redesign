import type { CameraMode, ControlMode, GameMode, MatchPhase, PlayerSlot, RobotColor, TeamSide } from './types';
import { getManagementHubPeerId } from './tournament/tournamentTypes';

/** Live Cloudflare Workers + Durable Objects WebSocket Relay (global edge, <20ms, 100+ players) */
export const CLOUDFLARE_RELAY_WS_BASE: string =
  (import.meta.env?.VITE_RELAY_WS_URL as string | undefined)?.replace(/\/+$/, '') ||
  'wss://erovoutika-relay.erovoutika-soccer.workers.dev';

export type { PlayerSlot };
export type ControllerAction =
  | 'pause'
  | 'camera'
  | 'flip_camera'
  | 'start'
  | 'restart'
  | 'queue_again'
  | 'queue_menu'
  | 'queue_transfer_p2';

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
  /** Signal from Host to Guest PC when Guest's phone controller taps Queue Again or Main Menu */
  guestQueueSignal?: 'queue_again' | 'queue_menu' | null;
  slots: Record<PlayerSlot, LobbySlotInfo>;
}

export interface ControllerJoinPacket {
  kind: 'join';
  slot: PlayerSlot;
  playerName: string;
  teamName?: string;
  bodyColor: RobotColor;
  armColor: RobotColor;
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

export type PhonePacket =
  | ControllerJoinPacket
  | ControllerProfilePacket
  | ControllerDrivePacket
  | ControllerActionPacket
  | ControllerReadyPacket
  | ControllerPingPacket
  | SpectatorSubscribePacket;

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
  roomLabel?: string;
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

export interface HostReplyPacket {
  kind: 'accepted' | 'rejected' | 'pong';
  slot?: PlayerSlot;
  reason?: 'SLOT_TAKEN' | 'HOST_DISCONNECTED';
}

export type HostPacket =
  | HostLobbyStatePacket
  | HostSpectatorFramePacket
  | HostTransferPacket
  | HostEliminatedPacket
  | HostChampionPacket
  | HostTournamentMetaPacket
  | HostSpectatorTransferPacket
  | HostReplyPacket;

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
  resetReadyStates(): void;
  disconnectSlot(slot: PlayerSlot): void;
  destroy(): void;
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
  disconnect(): void;
}

const ALL_SLOTS: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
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
    if (cleanTeam && cleanTeam !== 'TBD') {
      url.searchParams.set('teamName', cleanTeam);
    }
  }
  return url.toString();
}

export function buildSpectatorUrl(roomCode: string): string {
  if (typeof window === 'undefined') return '';
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const url = new URL(base);
  url.searchParams.set('view', 'spectator');
  url.searchParams.set('room', sanitizeRoomCode(roomCode));
  return url.toString();
}

export function buildSoccerManagementUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${import.meta.env.BASE_URL}?view=management`;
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
    };
  }
  return {
    p1: { slot: 'p1', playerName: '', bodyColor: '#F05A1A', armColor: '#F05A1A' },
    p2: { slot: 'p2', playerName: '', bodyColor: '#2563EB', armColor: '#2563EB' },
    p3: { slot: 'p3', playerName: '', bodyColor: '#2563EB', armColor: '#2563EB' },
    p4: { slot: 'p4', playerName: '', bodyColor: '#F05A1A', armColor: '#F05A1A' },
    p5: { slot: 'p5', playerName: '', bodyColor: '#F05A1A', armColor: '#EF4444' },
    p6: { slot: 'p6', playerName: '', bodyColor: '#F05A1A', armColor: '#2563EB' },
  };
}

function isPhonePacket(data: unknown): data is PhonePacket {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (obj.kind === 'spectate') return true;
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
    obj.kind === 'accepted' ||
    obj.kind === 'rejected' ||
    obj.kind === 'pong'
  );
}

const BACKPRESSURE_LIMIT_BYTES = 65536;
const PLAYER_FRAME_MIN_INTERVAL_MS = 50; // 20Hz lean mini-pitch updates on phones
const SPECTATOR_FRAME_MIN_INTERVAL_MS = 22; // ~45Hz crisp live 3D updates for Team PCs & Spectators

function isWsBackpressured(ws: WebSocket | null): boolean {
  return !ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > BACKPRESSURE_LIMIT_BYTES;
}

function stripMetaFromFrame(frame: SpectatorStateSnapshot): SpectatorStateSnapshot {
  if (frame.availableRooms === undefined && frame.bracket === undefined) {
    return frame;
  }
  const { availableRooms: _rooms, bracket: _bracket, ...lean } = frame;
  return lean;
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
}): ArenaWirelessHost {
  const roomCode = sanitizeRoomCode(callbacks.roomCode || generateRoomCode());

  let currentMode: GameMode = callbacks.initialMode;
  let currentMatchPhase: MatchPhase = callbacks.initialMatchPhase ?? 'READY';
  let waitingForOpponent = false;
  let roomLabel: string | undefined;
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
  let teamNames = { ...callbacks.initialTeamNames };
  let profiles: Record<PlayerSlot, PlayerProfile> = defaultProfilesForMode(currentMode);

  const allClients = new Set<string>();
  const spectatorClients = new Set<string>();
  const clientLockedSlot = new Map<string, PlayerSlot>();
  let latestSpectatorFrame: SpectatorStateSnapshot | null = null;
  let latestTournamentMeta: {
    availableRooms: SpectatorRoomDirectoryItem[];
    bracket: SpectatorBracketItem[];
  } | null = null;
  let lastSpectatorFrameAt = 0;
  let lastPlayerFrameAt = 0;
  let lastFrameMotionSig = '';
  let lastPlayerEventSig = '';
  let reconnectAttempt = 0;
  const slotClients: Record<PlayerSlot, string | null> = {
    p1: null,
    p2: null,
    p3: null,
    p4: null,
    p5: null,
    p6: null,
  };
  const slotReady: Record<PlayerSlot, boolean> = {
    p1: false,
    p2: false,
    p3: false,
    p4: false,
    p5: false,
    p6: false,
  };
  const slotLastSeen: Record<PlayerSlot, number> = {
    p1: 0,
    p2: 0,
    p3: 0,
    p4: 0,
    p5: 0,
    p6: 0,
  };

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

  const broadcastToTag = (tag: 'all' | 'spectators' | 'players', pkt: HostPacket): void => {
    if (destroyed || isWsBackpressured(ws)) return;
    sendRaw({ _broadcast: tag, pkt });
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
      slots,
    };
  };

  const broadcastLobby = () => {
    if (destroyed || allClients.size === 0) return;
    const pkt: HostLobbyStatePacket = { kind: 'lobby_state', lobby: buildLobbySnapshot() };
    sendRaw({ _broadcast: 'all', pkt });
  };

  const emitStatus = () => {
    if (destroyed) return;
    const connectedSlots: Record<PlayerSlot, boolean> = {
      p1: Boolean(slotClients.p1 && allClients.has(slotClients.p1)),
      p2: Boolean(slotClients.p2 && allClients.has(slotClients.p2)),
      p3: Boolean(slotClients.p3 && allClients.has(slotClients.p3)),
      p4: Boolean(slotClients.p4 && allClients.has(slotClients.p4)),
      p5: Boolean(slotClients.p5 && allClients.has(slotClients.p5)),
      p6: Boolean(slotClients.p6 && allClients.has(slotClients.p6)),
    };
    callbacks.onStatus({
      roomCode,
      hostReady,
      connectedSlots,
      readySlots: {
        p1: connectedSlots.p1 && slotReady.p1,
        p2: connectedSlots.p2 && slotReady.p2,
        p3: connectedSlots.p3 && slotReady.p3,
        p4: connectedSlots.p4 && slotReady.p4,
        p5: connectedSlots.p5 && slotReady.p5,
        p6: connectedSlots.p6 && slotReady.p6,
      },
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
    if (!cleaned) return;
    const isHome =
      currentMode === '3v3-cpu'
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

  const claimSlot = (clientId: string, pkt: ControllerJoinPacket): boolean => {
    const requested = pkt.slot;
    const lockedSlot = clientLockedSlot.get(clientId) ?? null;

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
      callbacks.onProfileChange(profiles[requested]);
      emitStatus();
      return true;
    }

    // STRICT 1-DEVICE-PER-SLOT RULE: Never allow a 2nd live device if slot is already occupied!
    const existing = slotClients[requested];
    const existingIsStale =
      existing && slotLastSeen[requested] > 0 && Date.now() - slotLastSeen[requested] > 6000;
    if (existing && existingIsStale) {
      closeClient(existing);
      allClients.delete(existing);
      spectatorClients.delete(existing);
      clearSlot(requested);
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
    if (!isPhonePacket(raw)) return;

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
    allClients.delete(clientId);
    spectatorClients.delete(clientId);
    const locked = clientLockedSlot.get(clientId);
    clientLockedSlot.delete(clientId);
    if (locked && slotClients[locked] === clientId) {
      clearSlot(locked);
    }
  };

  // Reap ghost/dead connections if a phone died without closing (>14s silent)
  const staleCheckTimer = window.setInterval(() => {
    const now = Date.now();
    for (const s of ALL_SLOTS) {
      const cid = slotClients[s];
      if (cid && slotLastSeen[s] > 0 && now - slotLastSeen[s] > 14000) {
        closeClient(cid);
        handleClientDrop(cid);
      }
    }
  }, 3000);

  const openSocket = () => {
    if (destroyed) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    const sock = new WebSocket(`${CLOUDFLARE_RELAY_WS_BASE}/ws/room/${roomCode}?role=host`);
    ws = sock;

    sock.onopen = () => {
      if (destroyed || ws !== sock) return;
      hostReady = true;
      errorMsg = null;
      reconnectAttempt = 0;
      emitStatus();
    };

    sock.onmessage = (ev) => {
      if (destroyed || typeof ev.data !== 'string') return;
      let msg: { _event?: string; _from?: string; clientId?: string; pkt?: unknown };
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg._event === 'client_open' && msg.clientId) {
        allClients.add(msg.clientId);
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
      if (ev.reason === 'host_replaced') return;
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
  emitStatus();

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
      broadcastToTag('all', {
        kind: 'tournament_meta',
        availableRooms,
        bracket,
      });
    },
    broadcastSpectatorFrame(frame) {
      latestSpectatorFrame = frame;
      if (destroyed || allClients.size === 0) return;

      const now = Date.now();
      const eventSig = `${frame.phase}|${frame.scoreHome}:${frame.scoreAway}|${frame.overtime ? 1 : 0}|${frame.deadlockCount ?? ''}|${frame.lastScorer ?? ''}|${Math.ceil(frame.countdownTimer)}|${Math.ceil(frame.matchTimeRemaining)}`;
      const motionSig =
        `${eventSig}|${Math.round(frame.ball.x * 200)},${Math.round(frame.ball.z * 200)}|` +
        frame.robots
          .map(
            (r) =>
              `${r.slot}:${Math.round(r.x * 200)},${Math.round(r.z * 200)},${Math.round(r.heading * 100)},${r.color},${r.armColor},${r.isReady ? 1 : 0}`,
          )
          .join(';');
      const urgentEvent = eventSig !== lastPlayerEventSig;
      const stateChanged = motionSig !== lastFrameMotionSig;

      // Skip redundant frames when stationary (idle READY, PAUSED, GAME_OVER) — keep 1Hz keepalive only!
      const spectatorInterval = stateChanged ? SPECTATOR_FRAME_MIN_INTERVAL_MS : 1200;
      const playerInterval = stateChanged ? PLAYER_FRAME_MIN_INTERVAL_MS : 1500;

      // 1. Single edge-fanned message to all spectators (~24Hz active, ~0.8Hz idle)
      if (
        spectatorClients.size > 0 &&
        (urgentEvent || now - lastSpectatorFrameAt >= spectatorInterval)
      ) {
        lastSpectatorFrameAt = now;
        const spectatorFrame = latestTournamentMeta ? stripMetaFromFrame(frame) : frame;
        broadcastToTag('spectators', {
          kind: 'spectator_frame',
          frame: spectatorFrame,
        });
      }

      // 2. Single edge-fanned lean mini-pitch message to controller phones ONLY when phones are connected (~15Hz active, ~0.7Hz idle)
      const hasPlayerClients = allClients.size > spectatorClients.size;
      if (
        hasPlayerClients &&
        (urgentEvent || now - lastPlayerFrameAt >= playerInterval)
      ) {
        lastPlayerFrameAt = now;
        broadcastToTag('players', {
          kind: 'spectator_frame',
          frame: stripMetaFromFrame(frame),
        });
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
      broadcastToTag('spectators', {
        kind: 'spectator_transfer',
        targetRoomCode: sanitizeRoomCode(targetRoomCode),
        roomLabel: nextRoomLabel,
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
    resetReadyStates() {
      for (const s of ALL_SLOTS) slotReady[s] = false;
      emitStatus();
    },
    disconnectSlot(slot: PlayerSlot) {
      const cid = slotClients[slot];
      if (cid) {
        sendToClient(cid, {
          kind: 'rejected',
          slot,
          reason: 'HOST_DISCONNECTED',
        });
        closeClient(cid);
        handleClientDrop(cid);
      }
    },
    destroy() {
      destroyed = true;
      window.clearInterval(staleCheckTimer);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      allClients.clear();
      spectatorClients.clear();
      clientLockedSlot.clear();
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
  onStateChange: (
    state: 'connecting' | 'lobby' | 'connected' | 'slot_taken' | 'disconnected',
    message?: string,
    slot?: PlayerSlot,
  ) => void;
}): PhoneControllerClient {
  const cleanCode = sanitizeRoomCode(options.roomCode);
  let ws: WebSocket | null = null;
  let closed = false;
  let hostOnline = false;
  let joinedSlot: PlayerSlot | null = null;
  let lastPongAt = 0;

  options.onStateChange('connecting', `Connecting to room ${cleanCode}…`);

  const sendPkt = (pkt: PhonePacket) => {
    if (closed || !ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(pkt));
    } catch {
      // ignore
    }
  };

  const heartbeatTimer = window.setInterval(() => {
    if (closed) return;
    if (ws && ws.readyState === WebSocket.OPEN && hostOnline) {
      if (lastPongAt > 0 && Date.now() - lastPongAt > 12000) {
        joinedSlot = null;
        options.onStateChange('disconnected', 'Connection timed out — tap Connect Again.');
        try {
          ws.close();
        } catch {
          // ignore
        }
        return;
      }
      sendPkt({ kind: 'ping', slot: joinedSlot });
    }
  }, 4500);

  const connectTimeout = window.setTimeout(() => {
    if (!closed && !hostOnline) {
      options.onStateChange('disconnected', 'Could not reach game — tap Connect Again.');
    }
  }, 9000);

  const sock = new WebSocket(`${CLOUDFLARE_RELAY_WS_BASE}/ws/room/${cleanCode}?role=client`);
  ws = sock;

  sock.onopen = () => {
    if (closed || ws !== sock) return;
    lastPongAt = Date.now();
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
      hostOnline = true;
      lastPongAt = Date.now();
      window.clearTimeout(connectTimeout);
      if (!joinedSlot) {
        options.onStateChange('lobby', `Connected to Room ${cleanCode} — choose your player!`);
      }
      return;
    }
    if (evt._event === 'host_offline') {
      if (hostOnline) {
        hostOnline = false;
        joinedSlot = null;
        options.onStateChange('disconnected', 'Host disconnected — tap Connect Again.');
      }
      return;
    }

    if (!isHostPacket(raw)) return;
    if (raw.kind === 'pong') {
      lastPongAt = Date.now();
      return;
    }
    if (raw.kind === 'lobby_state') {
      lastPongAt = Date.now();
      if (!hostOnline) {
        hostOnline = true;
        window.clearTimeout(connectTimeout);
        if (!joinedSlot) {
          options.onStateChange('lobby', `Connected to Room ${cleanCode} — choose your player!`);
        }
      }
      options.onLobbyUpdate(raw.lobby);
      return;
    }
    if (raw.kind === 'spectator_frame') {
      lastPongAt = Date.now();
      options.onFrame?.(raw.frame);
      return;
    }
    if (raw.kind === 'tournament_meta') {
      lastPongAt = Date.now();
      options.onTournamentMeta?.({
        availableRooms: raw.availableRooms,
        bracket: raw.bracket,
      });
      return;
    }
    if (raw.kind === 'transfer') {
      lastPongAt = Date.now();
      options.onTransfer?.(raw);
      return;
    }
    if (raw.kind === 'eliminated') {
      lastPongAt = Date.now();
      options.onEliminated?.(raw.message, raw.spectatorRoomCode, raw);
      return;
    }
    if (raw.kind === 'champion') {
      lastPongAt = Date.now();
      options.onChampion?.(raw);
      return;
    }
    if (raw.kind === 'accepted' && raw.slot) {
      joinedSlot = raw.slot;
      lastPongAt = Date.now();
      options.onStateChange('connected', `Playing as ${raw.slot.toUpperCase()}`, raw.slot);
      return;
    }
    if (raw.kind === 'rejected') {
      if (raw.reason === 'SLOT_TAKEN') {
        options.onStateChange(
          'slot_taken',
          `${raw.slot?.toUpperCase() ?? 'Slot'} is already taken! Only 1 device allowed — pick another player.`,
          raw.slot,
        );
      } else {
        joinedSlot = null;
        options.onStateChange('disconnected', 'Disconnected by arena host.');
      }
    }
  };

  sock.onclose = () => {
    joinedSlot = null;
    hostOnline = false;
    if (!closed) {
      options.onStateChange('disconnected', 'You are no longer connected to the game.');
    }
  };

  sock.onerror = () => {
    joinedSlot = null;
    hostOnline = false;
    if (!closed) {
      options.onStateChange('disconnected', 'Connection error — tap Connect Again.');
    }
  };

  return {
    joinSlot(profile) {
      sendPkt({
        kind: 'join',
        slot: profile.slot,
        playerName: profile.playerName,
        teamName: profile.teamName,
        bodyColor: profile.bodyColor,
        armColor: profile.armColor,
      });
    },
    updateProfile(profile) {
      const targetSlot = joinedSlot;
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
        sendPkt({
          kind: 'drive',
          slot: joinedSlot,
          throttle,
          turn,
          speedLevel,
          active,
          controlMode,
        });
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
    disconnect() {
      closed = true;
      window.clearInterval(heartbeatTimer);
      window.clearTimeout(connectTimeout);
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
  onStateChange: (
    state: 'connecting' | 'connected' | 'disconnected',
    message?: string,
  ) => void;
}): SpectatorClient {
  const cleanCode = sanitizeRoomCode(options.roomCode);
  let ws: WebSocket | null = null;
  let closed = false;
  let hostOnline = false;
  let lastDataAt = 0;

  options.onStateChange('connecting', `Connecting to Room ${cleanCode}…`);

  const sendPkt = (pkt: PhonePacket) => {
    if (closed || !ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(pkt));
    } catch {
      // ignore
    }
  };

  const heartbeatTimer = window.setInterval(() => {
    if (closed) return;
    if (ws && ws.readyState === WebSocket.OPEN && hostOnline) {
      if (lastDataAt > 0 && Date.now() - lastDataAt > 12000) {
        options.onStateChange('disconnected', 'Spectator stream timed out — tap Reconnect.');
        try {
          ws.close();
        } catch {
          // ignore
        }
        return;
      }
      sendPkt({ kind: 'ping', slot: null });
    }
  }, 4500);

  const connectTimeout = window.setTimeout(() => {
    if (!closed && !hostOnline) {
      options.onStateChange('disconnected', `Could not reach Room ${cleanCode}.`);
    }
  }, 9000);

  const sock = new WebSocket(
    `${CLOUDFLARE_RELAY_WS_BASE}/ws/room/${cleanCode}?role=client&spectator=1`,
  );
  ws = sock;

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
      hostOnline = true;
      lastDataAt = Date.now();
      window.clearTimeout(connectTimeout);
      sendPkt({ kind: 'spectate' });
      options.onStateChange('connected', `Spectating Room ${cleanCode}`);
      return;
    }
    if (evt._event === 'host_offline') {
      if (hostOnline) {
        hostOnline = false;
        options.onStateChange('disconnected', 'Room host closed the spectator stream.');
      }
      return;
    }

    if (!isHostPacket(raw)) return;
    lastDataAt = Date.now();
    if (!hostOnline) {
      hostOnline = true;
      window.clearTimeout(connectTimeout);
      options.onStateChange('connected', `Spectating Room ${cleanCode}`);
    }
    if (raw.kind === 'spectator_frame') {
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
    }
  };

  sock.onclose = () => {
    if (!closed) {
      options.onStateChange('disconnected', 'Room host closed the spectator stream.');
    }
  };

  sock.onerror = () => {
    if (!closed) {
      options.onStateChange('disconnected', 'Spectator stream error');
    }
  };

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
      window.clearTimeout(connectTimeout);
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
      kind: 'toggle_bye_ai';
      teamName: string;
      enabled: boolean;
      clientId?: string;
    };

export interface ManagementHubServer {
  peerId: string;
  broadcastState(state: unknown): void;
  destroy(): void;
}

export function createManagementHubServer(callbacks: {
  tournamentId?: string | null;
  getState: () => unknown;
  onCommand: (cmd: ManagementHubCommand) => void;
  onHubReady?: (peerId: string) => void;
  onHubError?: (err: string) => void;
}): ManagementHubServer {
  let destroyed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  const hubPeerId = getManagementHubPeerId(callbacks.tournamentId);

  const openSocket = () => {
    if (destroyed) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    const sock = new WebSocket(`${CLOUDFLARE_RELAY_WS_BASE}/ws/hub/${hubPeerId}?role=host`);
    ws = sock;

    sock.onopen = () => {
      if (destroyed || ws !== sock) return;
      callbacks.onHubReady?.(hubPeerId);
      const initial = callbacks.getState() as { seedRooms?: unknown[] } | null;
      const hasRooms = Boolean(initial && Array.isArray(initial.seedRooms) && initial.seedRooms.length > 0);
      if (hasRooms) {
        try {
          sock.send(JSON.stringify({ kind: 'mgmt_state', state: initial }));
        } catch {
          // ignore
        }
      } else {
        // Give already-open PC Tournament Portals ~900ms to respond to `hub_host_online` and re-register their live rooms
        // before broadcasting an empty 0-room state over MgmtHubDO!
        window.setTimeout(() => {
          if (destroyed || ws !== sock || sock.readyState !== WebSocket.OPEN) return;
          try {
            sock.send(JSON.stringify({ kind: 'mgmt_state', state: callbacks.getState() }));
          } catch {
            // ignore
          }
        }, 900);
      }
    };

    sock.onmessage = (ev) => {
      if (destroyed || typeof ev.data !== 'string') return;
      let pkt: ManagementHubCommand;
      try {
        pkt = JSON.parse(ev.data) as ManagementHubCommand;
      } catch {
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
        pkt.kind === 'relay_player_ready'
      ) {
        callbacks.onCommand(pkt);
      }
    };

    sock.onerror = () => {
      if (!destroyed) callbacks.onHubError?.('hub_ws_error');
    };

    sock.onclose = (ev) => {
      if (ws === sock) ws = null;
      if (destroyed) return;
      callbacks.onHubError?.(ev.reason === 'hub_host_replaced' ? 'hub_host_replaced' : 'hub_ws_closed');
      // Never ping-pong fight a newer Management tab that took ownership of the hub!
      if (ev.reason === 'hub_host_replaced') return;
      if (reconnectTimer === null) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          openSocket();
        }, 1200);
      }
    };
  };

  openSocket();

  return {
    peerId: hubPeerId,
    broadcastState(state: unknown) {
      if (destroyed || !ws || ws.readyState !== WebSocket.OPEN) return;
      try {
        ws.send(JSON.stringify({ kind: 'mgmt_state', state }));
      } catch {
        // ignore
      }
    },
    destroy() {
      destroyed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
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

    const sock = new WebSocket(`${CLOUDFLARE_RELAY_WS_BASE}/ws/hub/${hubPeerId}?role=client`);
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

    const sock = new WebSocket(`${CLOUDFLARE_RELAY_WS_BASE}/ws/queue`);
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
        sock.send(
          JSON.stringify({
            kind: 'queue_join',
            playerName: cleanName,
            bodyColor: options.bodyColor,
            armColor: options.armColor,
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
