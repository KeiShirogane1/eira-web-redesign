import Peer, { type DataConnection } from 'peerjs';
import type { ControlMode, GameMode, MatchPhase, PlayerSlot, RobotColor, TeamSide } from './types';

export type { PlayerSlot };
export type ControllerAction = 'pause' | 'camera' | 'start';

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

export interface HostTransferPacket {
  kind: 'transfer';
  targetRoomCode: string;
  targetSlot: PlayerSlot;
  targetMode: GameMode;
  bannerText: string;
}

export interface HostEliminatedPacket {
  kind: 'eliminated';
  message: string;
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
    options?: { waitingForOpponent?: boolean; roomLabel?: string },
  ): void;
  updateHostProfile(profile: PlayerProfile): void;
  broadcastSpectatorFrame(frame: SpectatorStateSnapshot): void;
  getSpectatorCount(): number;
  transferSlot(
    slot: PlayerSlot,
    targetRoomCode: string,
    targetSlot: PlayerSlot,
    targetMode: GameMode,
    bannerText: string,
  ): void;
  transferSpectators(targetRoomCode: string, roomLabel: string): void;
  notifyEliminated(slot: PlayerSlot, message: string): void;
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

export function buildRoomJoinUrl(roomCode: string, mode: GameMode): string {
  if (typeof window === 'undefined') return '';
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const url = new URL(base);
  url.searchParams.set('view', 'controller');
  url.searchParams.set('room', sanitizeRoomCode(roomCode));
  url.searchParams.set('mode', mode);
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
    obj.kind === 'spectator_transfer' ||
    obj.kind === 'accepted' ||
    obj.kind === 'rejected' ||
    obj.kind === 'pong'
  );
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
  let teamNames = { ...callbacks.initialTeamNames };
  let profiles: Record<PlayerSlot, PlayerProfile> = defaultProfilesForMode(currentMode);

  const allConns = new Set<DataConnection>();
  const spectatorConns = new Set<DataConnection>();
  let latestSpectatorFrame: SpectatorStateSnapshot | null = null;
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
        if (latestSpectatorFrame && conn.open) {
          try {
            conn.send({
              kind: 'spectator_frame',
              frame: latestSpectatorFrame,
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
    broadcastSpectatorFrame(frame) {
      latestSpectatorFrame = frame;
      if (destroyed || allConns.size === 0) return;
      const pkt: HostSpectatorFramePacket = { kind: 'spectator_frame', frame };
      for (const c of allConns) {
        if (c.open) {
          try {
            c.send(pkt);
          } catch {
            // ignore
          }
        }
      }
    },
    getSpectatorCount() {
      return allConns.size;
    },
    transferSlot(slot, targetRoomCode, targetSlot, targetMode, bannerText) {
      const existing = slotConns[slot];
      if (!existing || !existing.open) return;
      try {
        existing.send({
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
    notifyEliminated(slot, message) {
      const existing = slotConns[slot];
      if (!existing || !existing.open) return;
      try {
        existing.send({
          kind: 'eliminated',
          message,
        } satisfies HostEliminatedPacket);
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
  onTransfer?: (packet: HostTransferPacket) => void;
  onEliminated?: (message: string) => void;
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
      if (raw.kind === 'transfer') {
        lastPongAt = Date.now();
        options.onTransfer?.(raw);
        return;
      }
      if (raw.kind === 'eliminated') {
        lastPongAt = Date.now();
        options.onEliminated?.(raw.message);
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
