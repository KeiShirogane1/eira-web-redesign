import Peer, { type DataConnection } from 'peerjs';
import type { ControlMode, GameMode, MatchPhase, PlayerSlot, RobotColor, TeamSide } from './types';
import { getManagementHubPeerId } from './tournament/tournamentTypes';

export type { PlayerSlot };
export type ControllerAction = 'pause' | 'camera' | 'start' | 'restart';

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
  sendAction(action: ControllerAction): void;
  disconnect(): void;
}

const ALL_SLOTS: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'erovoutika-arena-';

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
const PLAYER_FRAME_MIN_INTERVAL_MS = 65; // ~15Hz lean mini-pitch updates for controller phones

function isBackpressured(conn: DataConnection): boolean {
  const dc = (conn as DataConnection & { dataChannel?: RTCDataChannel }).dataChannel;
  return Boolean(dc && dc.bufferedAmount > BACKPRESSURE_LIMIT_BYTES);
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
  const peerId = `${PEER_PREFIX}${roomCode}`;

  let currentMode: GameMode = callbacks.initialMode;
  let currentMatchPhase: MatchPhase = callbacks.initialMatchPhase ?? 'READY';
  let waitingForOpponent = false;
  let roomLabel: string | undefined;
  let allowPlayerPause: boolean | undefined;
  let restartVote: RestartVoteInfo | null = null;
  let tournamentStarted: boolean | undefined;
  let tournamentCountdown: 3 | 2 | 1 | 0 | null = null;
  let teamNames = { ...callbacks.initialTeamNames };
  let profiles: Record<PlayerSlot, PlayerProfile> = defaultProfilesForMode(currentMode);

  const allConns = new Set<DataConnection>();
  const spectatorConns = new Set<DataConnection>();
  let latestSpectatorFrame: SpectatorStateSnapshot | null = null;
  let latestTournamentMeta: {
    availableRooms: SpectatorRoomDirectoryItem[];
    bracket: SpectatorBracketItem[];
  } | null = null;
  let lastPlayerFrameAt = 0;
  let lastPlayerEventSig = '';
  const slotConns: Record<PlayerSlot, DataConnection | null> = {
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

  const buildLobbySnapshot = (): LobbySnapshot => {
    const slots = {} as Record<PlayerSlot, LobbySlotInfo>;
    for (const s of ALL_SLOTS) {
      const connected = Boolean(slotConns[s] && slotConns[s]?.open);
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
      slots,
    };
  };

  const broadcastLobby = () => {
    if (destroyed) return;
    const pkt: HostLobbyStatePacket = { kind: 'lobby_state', lobby: buildLobbySnapshot() };
    for (const c of allConns) {
      if (c.open) {
        try {
          c.send(pkt);
        } catch {
          // ignore
        }
      }
    }
  };

  const emitStatus = () => {
    if (destroyed) return;
    const connectedSlots: Record<PlayerSlot, boolean> = {
      p1: Boolean(slotConns.p1 && slotConns.p1.open),
      p2: Boolean(slotConns.p2 && slotConns.p2.open),
      p3: Boolean(slotConns.p3 && slotConns.p3.open),
      p4: Boolean(slotConns.p4 && slotConns.p4.open),
      p5: Boolean(slotConns.p5 && slotConns.p5.open),
      p6: Boolean(slotConns.p6 && slotConns.p6.open),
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
    slotConns[slot] = null;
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

  // Reap ghost/dead connections if a phone died or locked screen without sending WebRTC close (>6s silent)
  const staleCheckTimer = window.setInterval(() => {
    const now = Date.now();
    for (const s of ALL_SLOTS) {
      const c = slotConns[s];
      if (c && slotLastSeen[s] > 0 && now - slotLastSeen[s] > 6000) {
        allConns.delete(c);
        spectatorConns.delete(c);
        try {
          c.close();
        } catch {
          // ignore
        }
        clearSlot(s);
      }
    }
  }, 2000);

  const peer = new Peer(peerId, { debug: 0 });

  peer.on('open', () => {
    hostReady = true;
    errorMsg = null;
    emitStatus();
  });

  peer.on('disconnected', () => {
    if (!destroyed) {
      try {
        peer.reconnect();
      } catch {
        // ignore
      }
    }
  });

  peer.on('error', (err) => {
    errorMsg = err?.message || 'Signaling error — try reopening Connect Controller.';
    emitStatus();
  });

  peer.on('connection', (conn) => {
    allConns.add(conn);
    let lockedSlot: PlayerSlot | null = null;

    conn.on('open', () => {
      try {
        conn.send({
          kind: 'lobby_state',
          lobby: buildLobbySnapshot(),
        } satisfies HostLobbyStatePacket);
        if (latestTournamentMeta) {
          conn.send({
            kind: 'tournament_meta',
            availableRooms: latestTournamentMeta.availableRooms,
            bracket: latestTournamentMeta.bracket,
          } satisfies HostTournamentMetaPacket);
        }
      } catch {
        // ignore
      }
    });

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

    const claimSlot = (pkt: ControllerJoinPacket): boolean => {
      const requested = pkt.slot;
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
      const existing = slotConns[requested];
      const existingIsStale =
        existing && slotLastSeen[requested] > 0 && Date.now() - slotLastSeen[requested] > 5500;
      if (existing && existingIsStale) {
        try {
          existing.close();
        } catch {
          // ignore
        }
        clearSlot(requested);
      }

      const liveExisting = slotConns[requested];
      if (liveExisting && liveExisting.open && liveExisting !== conn) {
        try {
          conn.send({
            kind: 'rejected',
            slot: requested,
            reason: 'SLOT_TAKEN',
          } satisfies HostReplyPacket);
          conn.send({
            kind: 'lobby_state',
            lobby: buildLobbySnapshot(),
          } satisfies HostLobbyStatePacket);
        } catch {
          // ignore
        }
        return false;
      }

      if (lockedSlot && slotConns[lockedSlot] === conn) {
        clearSlot(lockedSlot);
      }
      lockedSlot = requested;
      slotConns[requested] = conn;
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
      try {
        conn.send({ kind: 'accepted', slot: requested } satisfies HostReplyPacket);
      } catch {
        // ignore
      }
      emitStatus();
      return true;
    };

    conn.on('data', (raw) => {
      if (!isPhonePacket(raw)) return;

      if (raw.kind === 'spectate') {
        spectatorConns.add(conn);
        if (latestTournamentMeta && conn.open) {
          try {
            conn.send({
              kind: 'tournament_meta',
              availableRooms: latestTournamentMeta.availableRooms,
              bracket: latestTournamentMeta.bracket,
            } satisfies HostTournamentMetaPacket);
          } catch {
            // ignore
          }
        }
        if (latestSpectatorFrame && conn.open) {
          try {
            conn.send({
              kind: 'spectator_frame',
              frame: latestTournamentMeta
                ? stripMetaFromFrame(latestSpectatorFrame)
                : latestSpectatorFrame,
            } satisfies HostSpectatorFramePacket);
          } catch {
            // ignore
          }
        }
        return;
      }

      if (raw.kind === 'ping') {
        if (lockedSlot) {
          slotLastSeen[lockedSlot] = Date.now();
        }
        try {
          conn.send({ kind: 'pong', slot: lockedSlot ?? undefined } satisfies HostReplyPacket);
        } catch {
          // ignore
        }
        return;
      }

      if (raw.kind === 'join') {
        claimSlot(raw);
        return;
      }

      if (!lockedSlot || raw.slot !== lockedSlot) {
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
    });

    const onDrop = () => {
      allConns.delete(conn);
      spectatorConns.delete(conn);
      if (lockedSlot && slotConns[lockedSlot] === conn) {
        clearSlot(lockedSlot);
      }
    };

    conn.on('close', onDrop);
    conn.on('error', onDrop);
  });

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
      if (destroyed || allConns.size === 0) return;
      const pkt: HostTournamentMetaPacket = {
        kind: 'tournament_meta',
        availableRooms,
        bracket,
      };
      for (const c of allConns) {
        if (c.open && !isBackpressured(c)) {
          try {
            c.send(pkt);
          } catch {
            // ignore
          }
        }
      }
    },
    broadcastSpectatorFrame(frame) {
      latestSpectatorFrame = frame;
      if (destroyed || allConns.size === 0) return;

      // 1. Send full live frame (without duplicating tournament_meta if sent separately) to spectators (~28Hz)
      if (spectatorConns.size > 0) {
        const spectatorFrame = latestTournamentMeta ? stripMetaFromFrame(frame) : frame;
        const specPkt: HostSpectatorFramePacket = {
          kind: 'spectator_frame',
          frame: spectatorFrame,
        };
        for (const sc of spectatorConns) {
          if (sc.open && !isBackpressured(sc)) {
            try {
              sc.send(specPkt);
            } catch {
              // ignore
            }
          }
        }
      }

      // 2. Send lean mini-pitch frame (stripped of bracket/availableRooms) to player phones throttled to ~15Hz
      const now = Date.now();
      const eventSig = `${frame.phase}|${frame.scoreHome}:${frame.scoreAway}|${frame.overtime ? 1 : 0}|${frame.deadlockCount ?? ''}|${frame.lastScorer ?? ''}|${Math.ceil(frame.countdownTimer)}`;
      const urgentEvent = eventSig !== lastPlayerEventSig;
      if (urgentEvent || now - lastPlayerFrameAt >= PLAYER_FRAME_MIN_INTERVAL_MS) {
        lastPlayerFrameAt = now;
        lastPlayerEventSig = eventSig;
        const playerPkt: HostSpectatorFramePacket = {
          kind: 'spectator_frame',
          frame: stripMetaFromFrame(frame),
        };
        for (const c of allConns) {
          if (spectatorConns.has(c)) continue;
          if (c.open && !isBackpressured(c)) {
            try {
              c.send(playerPkt);
            } catch {
              // ignore
            }
          }
        }
      }
    },
    getSpectatorCount() {
      return spectatorConns.size;
    },
    getTotalConnectionCount() {
      return allConns.size;
    },
    transferSlot(slot, targetRoomCode, targetSlot, targetMode, bannerText, meta) {
      const existing = slotConns[slot];
      if (!existing || !existing.open) return;
      try {
        existing.send({
          ...(meta ?? {}),
          kind: 'transfer',
          targetRoomCode: sanitizeRoomCode(targetRoomCode),
          targetSlot,
          targetMode,
          bannerText,
        } satisfies HostTransferPacket);
      } catch {
        // ignore
      }
      // Keep connection alive until player taps "Next Match" on their victory popup!
    },
    transferSpectators(targetRoomCode, nextRoomLabel) {
      if (destroyed || spectatorConns.size === 0) return;
      const pkt: HostSpectatorTransferPacket = {
        kind: 'spectator_transfer',
        targetRoomCode: sanitizeRoomCode(targetRoomCode),
        roomLabel: nextRoomLabel,
      };
      for (const sc of spectatorConns) {
        if (sc.open) {
          try {
            sc.send(pkt);
          } catch {
            // ignore
          }
        }
      }
    },
    notifyEliminated(slot, message, spectatorRoomCode, meta) {
      const existing = slotConns[slot];
      if (!existing || !existing.open) return;
      try {
        existing.send({
          ...(meta ?? {}),
          kind: 'eliminated',
          message,
          spectatorRoomCode: spectatorRoomCode ? sanitizeRoomCode(spectatorRoomCode) : undefined,
        } satisfies HostEliminatedPacket);
      } catch {
        // ignore
      }
    },
    notifyChampion(slot, championName, scoreHome, scoreAway, message, spectatorRoomCode) {
      const existing = slotConns[slot];
      if (!existing || !existing.open) return;
      try {
        existing.send({
          kind: 'champion',
          championName,
          scoreHome,
          scoreAway,
          message,
          spectatorRoomCode: spectatorRoomCode ? sanitizeRoomCode(spectatorRoomCode) : undefined,
        } satisfies HostChampionPacket);
      } catch {
        // ignore
      }
    },
    resetReadyStates() {
      for (const s of ALL_SLOTS) slotReady[s] = false;
      emitStatus();
    },
    disconnectSlot(slot: PlayerSlot) {
      const existing = slotConns[slot];
      if (existing) {
        allConns.delete(existing);
        spectatorConns.delete(existing);
        try {
          existing.send({
            kind: 'rejected',
            slot,
            reason: 'HOST_DISCONNECTED',
          } satisfies HostReplyPacket);
        } catch {
          // ignore
        }
        try {
          existing.close();
        } catch {
          // ignore
        }
        clearSlot(slot);
      }
    },
    destroy() {
      destroyed = true;
      window.clearInterval(staleCheckTimer);
      for (const c of allConns) {
        try {
          c.close();
        } catch {
          // ignore
        }
      }
      allConns.clear();
      spectatorConns.clear();
      try {
        peer.destroy();
      } catch {
        // ignore
      }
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
  let conn: DataConnection | null = null;
  let closed = false;
  let joinedSlot: PlayerSlot | null = null;
  let lastPongAt = 0;

  options.onStateChange('connecting', `Connecting to room ${cleanCode}…`);

  const peer = new Peer({ debug: 0 });

  const heartbeatTimer = window.setInterval(() => {
    if (closed) return;
    if (conn && conn.open) {
      if (lastPongAt > 0 && Date.now() - lastPongAt > 4500) {
        joinedSlot = null;
        options.onStateChange('disconnected', 'Connection timed out — tap Connect Again.');
        try {
          conn.close();
        } catch {
          // ignore
        }
        return;
      }
      try {
        conn.send({ kind: 'ping', slot: joinedSlot } satisfies ControllerPingPacket);
      } catch {
        joinedSlot = null;
        options.onStateChange('disconnected', 'Connection lost — tap Connect Again.');
      }
    }
  }, 1500);

  const connectTimeout = window.setTimeout(() => {
    if (!closed && (!conn || !conn.open)) {
      options.onStateChange('disconnected', 'Could not reach game — tap Connect Again.');
    }
  }, 8500);

  peer.on('open', () => {
    if (closed) return;
    conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, {
      reliable: true,
    });

    conn.on('open', () => {
      if (closed) return;
      lastPongAt = Date.now();
      window.clearTimeout(connectTimeout);
      options.onStateChange('lobby', `Connected to Room ${cleanCode} — choose your player!`);
    });

    conn.on('data', (raw) => {
      if (closed || !isHostPacket(raw)) return;
      if (raw.kind === 'pong') {
        lastPongAt = Date.now();
        return;
      }
      if (raw.kind === 'lobby_state') {
        lastPongAt = Date.now();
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
    });

    conn.on('close', () => {
      joinedSlot = null;
      if (!closed) {
        options.onStateChange('disconnected', 'You are no longer connected to the game.');
      }
    });

    conn.on('error', (err) => {
      joinedSlot = null;
      if (!closed) {
        options.onStateChange('disconnected', err?.message || 'Connection error');
      }
    });
  });

  peer.on('disconnected', () => {
    if (!closed) {
      try {
        peer.reconnect();
      } catch {
        // ignore
      }
    }
  });

  peer.on('error', (err) => {
    joinedSlot = null;
    if (!closed) {
      options.onStateChange('disconnected', err?.message || 'Could not reach room');
    }
  });

  return {
    joinSlot(profile) {
      if (conn && conn.open) {
        conn.send({
          kind: 'join',
          slot: profile.slot,
          playerName: profile.playerName,
          teamName: profile.teamName,
          bodyColor: profile.bodyColor,
          armColor: profile.armColor,
        } satisfies ControllerJoinPacket);
      }
    },
    updateProfile(profile) {
      if (conn && conn.open && joinedSlot === profile.slot) {
        conn.send({
          kind: 'profile',
          slot: profile.slot,
          playerName: profile.playerName,
          teamName: profile.teamName,
          bodyColor: profile.bodyColor,
          armColor: profile.armColor,
        } satisfies ControllerProfilePacket);
      }
    },
    setReady(ready) {
      if (conn && conn.open && joinedSlot) {
        conn.send({
          kind: 'ready',
          slot: joinedSlot,
          ready,
        } satisfies ControllerReadyPacket);
      }
    },
    sendDrive(throttle, turn, speedLevel, active, controlMode) {
      if (conn && conn.open && joinedSlot) {
        conn.send({
          kind: 'drive',
          slot: joinedSlot,
          throttle,
          turn,
          speedLevel,
          active,
          controlMode,
        } satisfies ControllerDrivePacket);
      }
    },
    sendAction(action) {
      if (conn && conn.open && joinedSlot) {
        conn.send({
          kind: 'action',
          slot: joinedSlot,
          action,
        } satisfies ControllerActionPacket);
      }
    },
    disconnect() {
      closed = true;
      window.clearInterval(heartbeatTimer);
      window.clearTimeout(connectTimeout);
      try {
        if (conn && conn.open && joinedSlot) {
          conn.send({
            kind: 'drive',
            slot: joinedSlot,
            throttle: 0,
            turn: 0,
            speedLevel: 6,
            active: false,
          } satisfies ControllerDrivePacket);
        }
        conn?.close();
        peer.destroy();
      } catch {
        // ignore
      }
    },
  };
}

export interface SpectatorClient {
  disconnect(): void;
}

/** Read-only Spectator WebRTC client: subscribes to a Room Host's live 3D state stream without any game control. */
export function connectSpectatorClient(options: {
  roomCode: string;
  onFrame: (frame: SpectatorStateSnapshot) => void;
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
  let conn: DataConnection | null = null;
  let closed = false;
  let lastDataAt = 0;

  options.onStateChange('connecting', `Connecting to Room ${cleanCode}…`);
  const peer = new Peer({ debug: 0 });

  const heartbeatTimer = window.setInterval(() => {
    if (closed) return;
    if (conn && conn.open) {
      if (lastDataAt > 0 && Date.now() - lastDataAt > 6500) {
        options.onStateChange('disconnected', 'Spectator stream timed out — tap Reconnect.');
        try {
          conn.close();
        } catch {
          // ignore
        }
        return;
      }
      try {
        conn.send({ kind: 'ping', slot: null } satisfies ControllerPingPacket);
      } catch {
        options.onStateChange('disconnected', 'Spectator connection lost.');
      }
    }
  }, 2000);

  const connectTimeout = window.setTimeout(() => {
    if (!closed && (!conn || !conn.open)) {
      options.onStateChange('disconnected', `Could not reach Room ${cleanCode}.`);
    }
  }, 9000);

  peer.on('open', () => {
    if (closed) return;
    conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, { reliable: true });

    conn.on('open', () => {
      if (closed) return;
      lastDataAt = Date.now();
      window.clearTimeout(connectTimeout);
      try {
        conn?.send({ kind: 'spectate' } satisfies SpectatorSubscribePacket);
      } catch {
        // ignore
      }
      options.onStateChange('connected', `Spectating Room ${cleanCode}`);
    });

    conn.on('data', (raw) => {
      if (closed || !isHostPacket(raw)) return;
      lastDataAt = Date.now();
      if (raw.kind === 'spectator_frame') {
        options.onFrame(raw.frame);
      } else if (raw.kind === 'tournament_meta') {
        options.onTournamentMeta?.({
          availableRooms: raw.availableRooms,
          bracket: raw.bracket,
        });
      } else if (raw.kind === 'spectator_transfer') {
        options.onTransfer?.(raw);
      }
    });

    conn.on('close', () => {
      if (!closed) {
        options.onStateChange('disconnected', 'Room host closed the spectator stream.');
      }
    });

    conn.on('error', (err) => {
      if (!closed) {
        options.onStateChange('disconnected', err?.message || 'Spectator stream error');
      }
    });
  });

  peer.on('disconnected', () => {
    if (!closed) {
      try {
        peer.reconnect();
      } catch {
        // ignore
      }
    }
  });

  peer.on('error', (err) => {
    if (!closed) {
      options.onStateChange('disconnected', err?.message || 'Could not reach room');
    }
  });

  return {
    disconnect() {
      closed = true;
      window.clearInterval(heartbeatTimer);
      window.clearTimeout(connectTimeout);
      try {
        conn?.close();
        peer.destroy();
      } catch {
        // ignore
      }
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
    }
  | {
      kind: 'register_1v1';
      homeName: string;
      awayName?: string;
      targetScore: number | null;
      pickRandomOpponent?: boolean;
    }
  | {
      kind: 'sync_players';
      teamName: string;
      mode: GameMode;
      targetScore: number | null;
      playerNames: string[];
    }
  | {
      kind: 'unregister_team';
      teamName: string;
    }
  | {
      kind: 'update_robot_profile';
      teamName: string;
      slot: PlayerSlot;
      bodyColor: string;
      armColor: string;
      playerName: string;
    }
  | {
      kind: 'relay_player_connect';
      teamName: string;
      slot: PlayerSlot;
      connected: boolean;
      playerName?: string;
      bodyColor?: string;
      armColor?: string;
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
    }
  | {
      kind: 'relay_player_ready';
      teamName: string;
      slot: PlayerSlot;
      ready: boolean;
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
  const conns = new Set<DataConnection>();
  let destroyed = false;
  const hubPeerId = getManagementHubPeerId(callbacks.tournamentId);
  const peer = new Peer(hubPeerId, { debug: 0 });

  peer.on('open', (id) => {
    if (!destroyed) callbacks.onHubReady?.(id);
  });

  peer.on('error', (err) => {
    if (!destroyed) {
      callbacks.onHubError?.(String((err as { type?: string; message?: string })?.type || err));
    }
  });

  peer.on('connection', (conn) => {
    if (destroyed) {
      conn.close();
      return;
    }
    conns.add(conn);

    conn.on('open', () => {
      if (destroyed) return;
      try {
        conn.send({ kind: 'mgmt_state', state: callbacks.getState() });
      } catch {
        // ignore
      }
    });

    conn.on('data', (raw) => {
      if (destroyed || !raw || typeof raw !== 'object') return;
      const pkt = raw as ManagementHubCommand;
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
    });

    const cleanup = () => {
      conns.delete(conn);
    };
    conn.on('close', cleanup);
    conn.on('error', cleanup);
  });

  peer.on('disconnected', () => {
    if (!destroyed) {
      try {
        peer.reconnect();
      } catch {
        // ignore
      }
    }
  });

  return {
    peerId: hubPeerId,
    broadcastState(state: unknown) {
      if (destroyed) return;
      const pkt = { kind: 'mgmt_state', state };
      for (const c of conns) {
        if (c.open) {
          try {
            c.send(pkt);
          } catch {
            // ignore
          }
        }
      }
    },
    destroy() {
      destroyed = true;
      for (const c of conns) {
        try {
          c.close();
        } catch {
          // ignore
        }
      }
      conns.clear();
      try {
        peer.destroy();
      } catch {
        // ignore
      }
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
}): ManagementHubClient {
  let closed = false;
  let conn: DataConnection | null = null;
  const pendingQueue: ManagementHubCommand[] = [];
  const hubPeerId = getManagementHubPeerId(callbacks.tournamentId);
  const peer = new Peer({ debug: 0 });

  const openConnection = () => {
    if (closed || peer.destroyed || !peer.open) return;
    if (conn && conn.open) return;
    try {
      conn?.close();
    } catch {
      // ignore
    }
    const nextConn = peer.connect(hubPeerId, { reliable: true });
    conn = nextConn;

    nextConn.on('open', () => {
      if (closed) return;
      callbacks.onConnectedChange?.(true);
      while (pendingQueue.length > 0) {
        const cmd = pendingQueue.shift();
        if (cmd) {
          try {
            nextConn.send(cmd);
          } catch {
            // ignore
          }
        }
      }
    });

    nextConn.on('data', (raw) => {
      if (closed || !raw || typeof raw !== 'object') return;
      const msg = raw as { kind?: string; state?: unknown };
      if (msg.kind === 'mgmt_state' && msg.state) {
        callbacks.onState(msg.state);
      }
    });

    const onDown = () => {
      if (conn === nextConn) {
        conn = null;
      }
      callbacks.onConnectedChange?.(false);
    };
    nextConn.on('close', onDown);
    nextConn.on('error', onDown);
  };

  peer.on('open', () => {
    openConnection();
  });

  peer.on('error', () => {
    callbacks.onConnectedChange?.(false);
  });

  // Periodic retry so if Management opens AFTER the PC Team Screen, it links automatically!
  const retryTimer = window.setInterval(() => {
    if (closed) return;
    if (!conn || !conn.open) {
      openConnection();
    }
  }, 3500);

  return {
    sendCommand(cmd: ManagementHubCommand) {
      if (closed) return;
      if (conn && conn.open) {
        try {
          conn.send(cmd);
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
      window.clearInterval(retryTimer);
      try {
        conn?.close();
        peer.destroy();
      } catch {
        // ignore
      }
    },
  };
}
