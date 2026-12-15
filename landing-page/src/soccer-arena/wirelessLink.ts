import Peer, { type DataConnection } from 'peerjs';
import type { PlayerSlot, RobotColor } from './types';

export type { PlayerSlot };
export type ControllerAction = 'pause' | 'kickoff' | 'camera' | 'start';

export interface ControllerDrivePacket {
  kind: 'drive';
  slot: PlayerSlot;
  throttle: number;
  turn: number;
  speedLevel: number;
  active: boolean;
}

export interface ControllerActionPacket {
  kind: 'action';
  slot: PlayerSlot;
  action: ControllerAction;
}

export interface ControllerPingPacket {
  kind: 'ping';
  slot: PlayerSlot;
}

export interface HostReplyPacket {
  kind: 'accepted' | 'rejected' | 'pong';
  slot: PlayerSlot;
  reason?: 'SLOT_TAKEN' | 'HOST_DISCONNECTED';
}

export type PhonePacket = ControllerDrivePacket | ControllerActionPacket | ControllerPingPacket;

export interface WirelessHostStatus {
  roomCode: string;
  hostReady: boolean;
  connectedSlots: Record<PlayerSlot, boolean>;
  error: string | null;
}

export interface ArenaWirelessHost {
  roomCode: string;
  disconnectSlot(slot: PlayerSlot): void;
  destroy(): void;
}

export interface PhoneControllerClient {
  sendDrive(throttle: number, turn: number, speedLevel: number, active: boolean): void;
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

export function buildControllerUrl(
  roomCode: string,
  slot: PlayerSlot,
  bodyColor: RobotColor,
  armColor: RobotColor,
): string {
  if (typeof window === 'undefined') return '';
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const url = new URL(base);
  url.searchParams.set('view', 'controller');
  url.searchParams.set('room', sanitizeRoomCode(roomCode));
  url.searchParams.set('slot', slot);
  url.searchParams.set('body', bodyColor);
  url.searchParams.set('arm', armColor);
  return url.toString();
}

function isPhonePacket(data: unknown): data is PhonePacket {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (!isPlayerSlot(obj.slot)) return false;
  return obj.kind === 'drive' || obj.kind === 'action' || obj.kind === 'ping';
}

function isHostReplyPacket(data: unknown): data is HostReplyPacket {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return obj.kind === 'accepted' || obj.kind === 'rejected' || obj.kind === 'pong';
}

export function createArenaWirelessHost(callbacks: {
  roomCode?: string;
  onStatus: (status: WirelessHostStatus) => void;
  onDrive: (packet: ControllerDrivePacket) => void;
  onAction: (packet: ControllerActionPacket) => void;
}): ArenaWirelessHost {
  const roomCode = sanitizeRoomCode(callbacks.roomCode || generateRoomCode());
  const peerId = `${PEER_PREFIX}${roomCode}`;
  const slotConns: Record<PlayerSlot, DataConnection | null> = {
    p1: null,
    p2: null,
    p3: null,
    p4: null,
    p5: null,
    p6: null,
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

  const emitStatus = () => {
    if (destroyed) return;
    callbacks.onStatus({
      roomCode,
      hostReady,
      connectedSlots: {
        p1: Boolean(slotConns.p1 && slotConns.p1.open),
        p2: Boolean(slotConns.p2 && slotConns.p2.open),
        p3: Boolean(slotConns.p3 && slotConns.p3.open),
        p4: Boolean(slotConns.p4 && slotConns.p4.open),
        p5: Boolean(slotConns.p5 && slotConns.p5.open),
        p6: Boolean(slotConns.p6 && slotConns.p6.open),
      },
      error: errorMsg,
    });
  };

  const clearSlot = (slot: PlayerSlot) => {
    slotConns[slot] = null;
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
    let lockedSlot: PlayerSlot | null = null;
    let rejected = false;

    const claimSlot = (requested: PlayerSlot): boolean => {
      if (rejected) return false;
      if (lockedSlot === requested) return true;
      // STRICT 1-DEVICE-PER-SLOT RULE: Never allow a 2nd live device if slot is already occupied!
      // (If the existing connection went silent >5.5s because a phone died, reap it first.)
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
        rejected = true;
        try {
          conn.send({
            kind: 'rejected',
            slot: requested,
            reason: 'SLOT_TAKEN',
          } satisfies HostReplyPacket);
        } catch {
          // ignore
        }
        window.setTimeout(() => {
          try {
            conn.close();
          } catch {
            // ignore
          }
        }, 180);
        return false;
      }

      if (lockedSlot && slotConns[lockedSlot] === conn) {
        clearSlot(lockedSlot);
      }
      lockedSlot = requested;
      slotConns[requested] = conn;
      slotLastSeen[requested] = Date.now();
      try {
        conn.send({ kind: 'accepted', slot: requested } satisfies HostReplyPacket);
      } catch {
        // ignore
      }
      emitStatus();
      return true;
    };

    const meta = conn.metadata as { slot?: unknown } | undefined;
    conn.on('open', () => {
      if (meta && isPlayerSlot(meta.slot)) {
        claimSlot(meta.slot);
      }
    });

    conn.on('data', (raw) => {
      if (rejected || !isPhonePacket(raw)) return;
      if (!lockedSlot) {
        if (!claimSlot(raw.slot)) return;
      } else if (raw.slot !== lockedSlot) {
        // Ignore packets trying to spoof a different player's slot
        return;
      }

      const activeSlot: PlayerSlot = raw.slot;
      slotLastSeen[activeSlot] = Date.now();

      if (raw.kind === 'ping') {
        try {
          conn.send({ kind: 'pong', slot: activeSlot } satisfies HostReplyPacket);
        } catch {
          // ignore
        }
        return;
      }

      if (raw.kind === 'drive') {
        callbacks.onDrive(raw);
      } else {
        callbacks.onAction(raw);
      }
    });

    const onDrop = () => {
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
      for (const s of ALL_SLOTS) {
        try {
          slotConns[s]?.close();
        } catch {
          // ignore
        }
      }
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
  slot: PlayerSlot;
  speedLevel: number;
  onStateChange: (
    state: 'connecting' | 'connected' | 'rejected' | 'disconnected',
    message?: string,
  ) => void;
}): PhoneControllerClient {
  const cleanCode = sanitizeRoomCode(options.roomCode);
  const lockedSlot: PlayerSlot = options.slot;
  let conn: DataConnection | null = null;
  let closed = false;
  let wasRejected = false;
  let isAccepted = false;
  let lastPongAt = 0;

  options.onStateChange('connecting', `Connecting to room ${cleanCode}…`);

  const peer = new Peer({ debug: 0 });

  // Heartbeat ping every 1.5s + detect silent drops (phone sleep / Wi-Fi blip) within 4.5s
  const heartbeatTimer = window.setInterval(() => {
    if (closed || wasRejected) return;
    if (isAccepted && conn && conn.open) {
      if (lastPongAt > 0 && Date.now() - lastPongAt > 4500) {
        isAccepted = false;
        options.onStateChange('disconnected', 'Connection timed out — tap Connect Again.');
        try {
          conn.close();
        } catch {
          // ignore
        }
        return;
      }
      try {
        conn.send({ kind: 'ping', slot: lockedSlot } satisfies ControllerPingPacket);
      } catch {
        isAccepted = false;
        options.onStateChange('disconnected', 'Connection lost — tap Connect Again.');
      }
    }
  }, 1500);

  // Connection timeout if host isn't reachable within 8s
  const connectTimeout = window.setTimeout(() => {
    if (!closed && !wasRejected && !isAccepted) {
      options.onStateChange('disconnected', 'Could not reach game — tap Connect Again.');
    }
  }, 8000);

  peer.on('open', () => {
    if (closed) return;
    conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, {
      reliable: true,
      metadata: { slot: lockedSlot },
    });

    conn.on('open', () => {
      if (closed) return;
      conn?.send({
        kind: 'drive',
        slot: lockedSlot,
        throttle: 0,
        turn: 0,
        speedLevel: options.speedLevel,
        active: false,
      } satisfies ControllerDrivePacket);
    });

    conn.on('data', (raw) => {
      if (closed || !isHostReplyPacket(raw)) return;
      if (raw.kind === 'pong') {
        lastPongAt = Date.now();
        return;
      }
      if (raw.kind === 'accepted') {
        isAccepted = true;
        lastPongAt = Date.now();
        window.clearTimeout(connectTimeout);
        options.onStateChange('connected', `Connected · ${lockedSlot.toUpperCase()}`);
      } else if (raw.kind === 'rejected') {
        wasRejected = true;
        isAccepted = false;
        window.clearTimeout(connectTimeout);
        const msg =
          raw.reason === 'SLOT_TAKEN'
            ? 'Slot already connected! Only 1 device allowed per player.'
            : 'Disconnected by arena host.';
        options.onStateChange('rejected', msg);
        try {
          conn?.close();
        } catch {
          // ignore
        }
      }
    });

    conn.on('close', () => {
      isAccepted = false;
      if (!closed && !wasRejected) {
        options.onStateChange('disconnected', 'You are no longer connected to the game.');
      }
    });

    conn.on('error', (err) => {
      isAccepted = false;
      if (!closed && !wasRejected) {
        options.onStateChange('disconnected', err?.message || 'Connection error');
      }
    });
  });

  peer.on('disconnected', () => {
    if (!closed && !wasRejected && !isAccepted) {
      options.onStateChange('disconnected', 'Disconnected from signaling server.');
    }
  });

  peer.on('error', (err) => {
    isAccepted = false;
    if (!closed && !wasRejected) {
      options.onStateChange('disconnected', err?.message || 'Could not reach room');
    }
  });

  return {
    sendDrive(throttle, turn, speedLevel, active) {
      if (conn && conn.open && isAccepted && !wasRejected) {
        conn.send({
          kind: 'drive',
          slot: lockedSlot,
          throttle,
          turn,
          speedLevel,
          active,
        } satisfies ControllerDrivePacket);
      }
    },
    sendAction(action) {
      if (conn && conn.open && isAccepted && !wasRejected) {
        conn.send({
          kind: 'action',
          slot: lockedSlot,
          action,
        } satisfies ControllerActionPacket);
      }
    },
    disconnect() {
      closed = true;
      isAccepted = false;
      window.clearInterval(heartbeatTimer);
      window.clearTimeout(connectTimeout);
      try {
        if (conn && conn.open && !wasRejected) {
          conn.send({
            kind: 'drive',
            slot: lockedSlot,
            throttle: 0,
            turn: 0,
            speedLevel: options.speedLevel,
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
