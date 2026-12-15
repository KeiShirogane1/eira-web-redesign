import Peer, { type DataConnection } from 'peerjs';

export type PlayerSlot = 'p1' | 'p2';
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

export type PhonePacket = ControllerDrivePacket | ControllerActionPacket;

export interface WirelessHostStatus {
  roomCode: string;
  hostReady: boolean;
  p1Connected: boolean;
  p2Connected: boolean;
  error: string | null;
}

export interface ArenaWirelessHost {
  roomCode: string;
  destroy(): void;
}

export interface PhoneControllerClient {
  sendDrive(throttle: number, turn: number, speedLevel: number, active: boolean): void;
  sendAction(action: ControllerAction): void;
  setSlot(slot: PlayerSlot): void;
  disconnect(): void;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'erovoutika-arena-';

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

export function buildControllerUrl(roomCode: string, slot: PlayerSlot): string {
  if (typeof window === 'undefined') return '';
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const url = new URL(base);
  url.searchParams.set('view', 'controller');
  url.searchParams.set('room', sanitizeRoomCode(roomCode));
  url.searchParams.set('slot', slot);
  return url.toString();
}

function isPhonePacket(data: unknown): data is PhonePacket {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (obj.slot !== 'p1' && obj.slot !== 'p2') return false;
  return obj.kind === 'drive' || obj.kind === 'action';
}

export function createArenaWirelessHost(callbacks: {
  roomCode?: string;
  onStatus: (status: WirelessHostStatus) => void;
  onDrive: (packet: ControllerDrivePacket) => void;
  onAction: (packet: ControllerActionPacket) => void;
}): ArenaWirelessHost {
  const roomCode = sanitizeRoomCode(callbacks.roomCode || generateRoomCode());
  const peerId = `${PEER_PREFIX}${roomCode}`;
  const slotConns: Record<PlayerSlot, DataConnection | null> = { p1: null, p2: null };

  let hostReady = false;
  let errorMsg: string | null = null;
  let destroyed = false;

  const emitStatus = () => {
    if (destroyed) return;
    callbacks.onStatus({
      roomCode,
      hostReady,
      p1Connected: Boolean(slotConns.p1 && slotConns.p1.open),
      p2Connected: Boolean(slotConns.p2 && slotConns.p2.open),
      error: errorMsg,
    });
  };

  const peer = new Peer(peerId, {
    debug: 0,
  });

  peer.on('open', () => {
    hostReady = true;
    errorMsg = null;
    emitStatus();
  });

  peer.on('error', (err) => {
    errorMsg = err?.message || 'Signaling error — try refreshing the room code.';
    emitStatus();
  });

  peer.on('connection', (conn) => {
    let assignedSlot: PlayerSlot | null = null;

    const detachSlot = () => {
      if (assignedSlot && slotConns[assignedSlot] === conn) {
        slotConns[assignedSlot] = null;
        callbacks.onDrive({
          kind: 'drive',
          slot: assignedSlot,
          throttle: 0,
          turn: 0,
          speedLevel: 6,
          active: false,
        });
        emitStatus();
      }
    };

    conn.on('data', (raw) => {
      if (!isPhonePacket(raw)) return;
      if (assignedSlot !== raw.slot) {
        if (assignedSlot && slotConns[assignedSlot] === conn) {
          slotConns[assignedSlot] = null;
        }
        assignedSlot = raw.slot;
        slotConns[assignedSlot] = conn;
        emitStatus();
      }
      if (raw.kind === 'drive') {
        callbacks.onDrive(raw);
      } else {
        callbacks.onAction(raw);
      }
    });

    conn.on('close', detachSlot);
    conn.on('error', detachSlot);
  });

  emitStatus();

  return {
    roomCode,
    destroy() {
      destroyed = true;
      try {
        slotConns.p1?.close();
        slotConns.p2?.close();
        peer.destroy();
      } catch {
        // ignore teardown errors
      }
    },
  };
}

export function connectPhoneController(options: {
  roomCode: string;
  slot: PlayerSlot;
  speedLevel: number;
  onStateChange: (state: 'connecting' | 'connected' | 'disconnected', message?: string) => void;
}): PhoneControllerClient {
  const cleanCode = sanitizeRoomCode(options.roomCode);
  let currentSlot: PlayerSlot = options.slot;
  let conn: DataConnection | null = null;
  let closed = false;

  options.onStateChange('connecting', `Connecting to room ${cleanCode}…`);

  const peer = new Peer({ debug: 0 });

  peer.on('open', () => {
    if (closed) return;
    conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, {
      reliable: true,
    });

    conn.on('open', () => {
      if (closed) return;
      options.onStateChange('connected', `Connected to ${cleanCode}`);
      conn?.send({
        kind: 'drive',
        slot: currentSlot,
        throttle: 0,
        turn: 0,
        speedLevel: options.speedLevel,
        active: false,
      } satisfies ControllerDrivePacket);
    });

    conn.on('close', () => {
      if (!closed) {
        options.onStateChange('disconnected', 'Disconnected from arena');
      }
    });

    conn.on('error', (err) => {
      if (!closed) {
        options.onStateChange('disconnected', err?.message || 'Connection error');
      }
    });
  });

  peer.on('error', (err) => {
    if (!closed) {
      options.onStateChange('disconnected', err?.message || 'Could not reach room');
    }
  });

  return {
    sendDrive(throttle, turn, speedLevel, active) {
      if (conn && conn.open) {
        conn.send({
          kind: 'drive',
          slot: currentSlot,
          throttle,
          turn,
          speedLevel,
          active,
        } satisfies ControllerDrivePacket);
      }
    },
    sendAction(action) {
      if (conn && conn.open) {
        conn.send({
          kind: 'action',
          slot: currentSlot,
          action,
        } satisfies ControllerActionPacket);
      }
    },
    setSlot(nextSlot) {
      if (conn && conn.open && nextSlot !== currentSlot) {
        conn.send({
          kind: 'drive',
          slot: currentSlot,
          throttle: 0,
          turn: 0,
          speedLevel: options.speedLevel,
          active: false,
        } satisfies ControllerDrivePacket);
      }
      currentSlot = nextSlot;
      if (conn && conn.open) {
        conn.send({
          kind: 'drive',
          slot: currentSlot,
          throttle: 0,
          turn: 0,
          speedLevel: options.speedLevel,
          active: false,
        } satisfies ControllerDrivePacket);
      }
    },
    disconnect() {
      closed = true;
      try {
        if (conn && conn.open) {
          conn.send({
            kind: 'drive',
            slot: currentSlot,
            throttle: 0,
            turn: 0,
            speedLevel: options.speedLevel,
            active: false,
          } satisfies ControllerDrivePacket);
        }
        conn?.close();
        peer.destroy();
      } catch {
        // ignore teardown errors
      }
    },
  };
}
