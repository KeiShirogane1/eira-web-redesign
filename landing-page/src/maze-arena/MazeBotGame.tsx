import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  buildRoomJoinUrl,
  connectMatchmakingQueue,
  createArenaWirelessHost,
  generateRoomCode,
  getActiveRelayWsBase,
  type ArenaWirelessHost,
  type MatchmakingQueueClient,
} from '../soccer-arena/wirelessLink';
import { MobileJoystick, type JoystickOutput } from '../soccer-arena/MobileJoystick';
import { BlindMinimap, FullMapModal, type MinimapData } from './BlindMinimap';
import { generateMaze, randomSeed } from './mazeGenerator';
import { createMazeScene, type MazeSceneController } from './mazeScene';
import { MazeSim, type MazeStepResult } from './sensorPhysics';
import type {
  FinishPlacement,
  MazeAlgorithm,
  MazeBotState,
  MazeCameraMode,
  MazeData,
  MazeDifficulty,
  MazeDriveInput,
  MazeMode,
  MazeOptions,
  MazeRunStats,
} from './types';

/* ───────────────────────── constants & small helpers ───────────────────────── */

const DIFFICULTIES: Array<{ id: MazeDifficulty; label: string; size: string }> = [
  { id: 'easy', label: 'Easy', size: '7×7' },
  { id: 'medium', label: 'Medium', size: '11×11' },
  { id: 'hard', label: 'Hard', size: '15×15' },
];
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
const MODES: Array<{ id: MazeMode; label: string }> = [
  { id: 'practice', label: 'Practice' },
  { id: 'pvp-queue', label: 'PVP Queue' },
  { id: 'spectator', label: 'Spectator' },
  { id: 'management', label: 'Management' },
];
const SENSOR_LABELS: Record<string, string> = {
  L: 'L -90°',
  FL: 'FL -48°',
  F: 'FRONT 0°',
  FR: 'FR +48°',
  R: 'R +90°',
};

const OPT_KEY = 'mazebot_options_v2';
const LEGACY_OPT_KEY = 'mazebot_options_v1';
const NAME_KEY = 'mazebot_player_name_v1';
const DIFF_KEY = 'mazebot_difficulty_v1';
const HEATS_KEY = 'mazebot_heats_v1';
const TOUCH_MODE_KEY = 'mazebot_touch_mode_v1';

const DEFAULT_OPTS: MazeOptions = {
  robotModel: 'v2',
  cameraMode: 'chase',
  controlMode: 'car',
  speedLevel: 5,
  sensorRangeCm: 80,
  soundFx: true,
};

const btn =
  'inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400';
const btnPrimary = `${btn} bg-[#F05A1A] text-white hover:bg-[#d94e12]`;
const btnGhost = `${btn} border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10`;
const btnSm = 'px-2.5 py-1 text-[11px] sm:px-3 sm:py-1.5 sm:text-xs';
const card = 'rounded-xl border border-white/10 bg-[#060D19]/92 shadow-2xl backdrop-blur-md';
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
 * JSON-quoted/escaped layers (e.g. `""""""Pilot 1""""""` or `\"Pilot 1\"`)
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
  const speedLevel =
    typeof src.speedLevel === 'number' && Number.isFinite(src.speedLevel)
      ? Math.min(9, Math.max(1, Math.round(src.speedLevel)))
      : DEFAULT_OPTS.speedLevel;
  const sensorRangeCm =
    typeof src.sensorRangeCm === 'number' && Number.isFinite(src.sensorRangeCm)
      ? Math.min(100, Math.max(60, Math.round(src.sensorRangeCm / 5) * 5))
      : DEFAULT_OPTS.sensorRangeCm;
  const soundFx = typeof src.soundFx === 'boolean' ? src.soundFx : DEFAULT_OPTS.soundFx;
  return { robotModel, cameraMode: cam, controlMode, speedLevel, sensorRangeCm, soundFx };
}

function loadOptions(): MazeOptions {
  try {
    const v2 = window.localStorage.getItem(OPT_KEY);
    if (v2) {
      return sanitizeOptions(JSON.parse(v2) as Partial<MazeOptions>, false);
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
  return raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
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
const finishLabel = (f: FinishPlacement) => FINISHES.find((x) => x.id === f)?.label ?? f;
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
  if (cm === null) return '#334155';
  if (cm < 16) return '#EF4444';
  if (cm < 30) return '#F59E0B';
  return '#06B6D4';
}

function copyText(text: string) {
  void navigator.clipboard?.writeText(text).catch(() => undefined);
}

/* ───────────────────────── sound (Web Audio, no assets) ───────────────────────── */

function createSfx() {
  let ctx: AudioContext | null = null;
  const tone = (freq: number, dur: number, type: OscillatorType, gain: number, when = 0, slideTo?: number) => {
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
      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      /* audio unavailable */
    }
  };
  return {
    ping: () => tone(1250, 0.22, 'sine', 0.032, 0, 900),
    bump: () => tone(110, 0.16, 'square', 0.07, 0, 60),
    heartbeat: (intensity: number) => {
      const lvl = Math.min(1, Math.max(0, intensity));
      const g1 = 0.03 + lvl * 0.065;
      const g2 = 0.02 + lvl * 0.045;
      tone(62, 0.14, 'sine', g1, 0, 38);
      tone(52, 0.16, 'triangle', g2, 0.16, 34);
    },
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.07, i * 0.13)),
    close: () => void ctx?.close().catch(() => undefined),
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
}

interface MazeRelayHandle {
  sendState(pkt: MazeStatePacket): void;
  getViewerCount(): number;
  close(): void;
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
  },
): MazeRelayHandle {
  const channel = mazeRelayChannel(roomCode);
  let closed = false;
  let ws: WebSocket | null = null;
  let retryTimer: number | null = null;
  let retryAttempt = 0;
  let lastPkt: MazeStatePacket | null = null;
  const viewers = new Set<string>();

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
      if (closed || !ws || ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > 16384) return;
      try {
        ws.send(JSON.stringify({ _broadcast: 'all', pkt: { ...pkt, viewers: viewers.size } }));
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
    },
  };
}

function createMazeRelayClient(
  roomCode: string,
  spectator: boolean,
  callbacks: {
    onStatus?: (status: 'connecting' | 'online' | 'offline') => void;
    onRemoteState?: (pkt: MazeStatePacket) => void;
  },
): MazeRelayHandle {
  const channel = mazeRelayChannel(roomCode);
  let closed = false;
  let ws: WebSocket | null = null;
  let retryTimer: number | null = null;
  let retryAttempt = 0;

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
      if (closed || !ws || ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > 16384) return;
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

type RunKind = 'practice' | 'pvp' | 'spectator';
type TouchControlMode = 'joystick' | 'pad';
interface RunConfig {
  kind: RunKind;
  seed?: string;
  difficulty: MazeDifficulty;
  algorithm?: MazeAlgorithm;
  finishPlacement?: FinishPlacement;
  roomCode?: string;
  pvpRole?: 'host' | 'guest';
  opponent?: string;
  reveal?: boolean;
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
interface RoomConfig {
  seed: string;
  difficulty: MazeDifficulty;
  algorithm: MazeAlgorithm;
  finishPlacement: FinishPlacement;
}
interface OpponentLive {
  name: string;
  mappedPct: number;
  elapsedMs: number;
  wallBumps: number;
  finished: boolean;
  updatedAt: number;
}
interface DriveRefState {
  throttle: number;
  turn: number;
  speedLevel: number;
  active: boolean;
  at: number;
}

function initialParams() {
  const p = new URLSearchParams(window.location.search);
  const diff = p.get('difficulty')?.toLowerCase();
  const algo = (p.get('algorithm') ?? p.get('algo'))?.toLowerCase();
  const finish = p.get('finish')?.toLowerCase();
  const seed = p.get('seed')?.trim();
  const mode = p.get('mode')?.toLowerCase();
  const room = sanitizeRoomParam(p.get('room'));
  const viewRaw = p.get('view')?.toLowerCase();
  const view: 'blind' | 'god' | null = viewRaw === 'blind' || viewRaw === 'god' ? viewRaw : null;
  const autoRaw = p.get('autostart')?.toLowerCase();
  const autostart = autoRaw === '1' || autoRaw === 'true' || autoRaw === 'yes';
  return {
    seed: seed ? seed.slice(0, 24) : null,
    difficulty: DIFFICULTIES.some((d) => d.id === diff) ? (diff as MazeDifficulty) : null,
    algorithm: ALGORITHMS.some((a) => a.id === algo) ? (algo as MazeAlgorithm) : null,
    finishPlacement: FINISHES.some((f) => f.id === finish) ? (finish as FinishPlacement) : null,
    mode: MODES.some((m) => m.id === mode) ? (mode as MazeMode) : null,
    room: room || null,
    view,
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
  const sfx = useRef<ReturnType<typeof createSfx> | null>(null);
  const hostRef = useRef<ArenaWirelessHost | null>(null);
  const queueRef = useRef<MatchmakingQueueClient | null>(null);
  const relayRef = useRef<MazeRelayHandle | null>(null);
  const phoneDrive = useRef<DriveRefState>({ throttle: 0, turn: 0, speedLevel: 5, active: false, at: 0 });
  const touchDriveRef = useRef<DriveRefState>({ throttle: 0, turn: 0, speedLevel: 5, active: false, at: 0 });
  const touchBoostRef = useRef(false);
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

  const [name, setName] = useState(() => loadCleanStr(NAME_KEY, 'Pilot 1').slice(0, 14));
  const [difficulty, setDifficulty] = useState<MazeDifficulty>(
    () => urlInit.difficulty ?? loadDifficulty(DIFF_KEY, 'easy'),
  );
  const [opts, setOpts] = useState<MazeOptions>(loadOptions);
  const [touchMode, setTouchMode] = useState<TouchControlMode>(() =>
    loadCleanStr(TOUCH_MODE_KEY, 'joystick') === 'pad' ? 'pad' : 'joystick',
  );
  const [mode, setMode] = useState<MazeMode>(urlInit.mode ?? 'practice');
  const [screen, setScreen] = useState<'menu' | 'play'>('menu');
  const [run, setRun] = useState<RunConfig | null>(null);
  const [mazeMeta, setMazeMeta] = useState<MazeData | null>(null);
  const [hud, setHud] = useState<MinimapData | null>(null);
  const [stats, setStats] = useState<MazeRunStats | null>(null);
  const [sensors, setSensors] = useState<MazeStepResult['sensors']>([]);
  const [remoteMinCm, setRemoteMinCm] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [victory, setVictory] = useState<MazeRunStats | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [godView, setGodView] = useState(() => urlInit.view === 'god');
  const [heats, setHeats] = useState<Heat[]>(() => {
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
  const [specRemotePilot, setSpecRemotePilot] = useState<string | null>(null);
  const [opponentLive, setOpponentLive] = useState<OpponentLive | null>(null);

  // pvp
  const [pvpSeed, setPvpSeed] = useState(urlInit.mode === 'pvp-queue' && urlInit.seed ? urlInit.seed : '');
  const [queueState, setQueueState] = useState<'idle' | 'searching' | 'error'>('idle');
  const [queueMsg, setQueueMsg] = useState('');
  // spectator
  const [specCode, setSpecCode] = useState(urlInit.room ?? (urlInit.mode === 'spectator' ? urlInit.seed ?? '' : ''));
  // management
  const [room, setRoom] = useState<RoomConfig>(() => ({
    seed: urlInit.seed ?? randomSeed(),
    difficulty: urlInit.difficulty ?? 'medium',
    algorithm: urlInit.algorithm ?? 'dfs-corridor',
    finishPlacement: urlInit.finishPlacement ?? 'corner-end',
  }));
  const [roomCode, setRoomCode] = useState(() => urlInit.room ?? generateRoomCode());
  const [mgmtQr, setMgmtQr] = useState('');
  // phone link
  const [phone, setPhone] = useState<{ code: string; url: string; qr: string; connected: boolean; error: string | null }>({
    code: '',
    url: '',
    qr: '',
    connected: false,
    error: null,
  });

  // latest-value mirror for event handlers and the animation loop
  const live = useRef({ screen, paused, run, opts, victory, showOptions, showQr, showMap, godView, name, difficulty });
  live.current = { screen, paused, run, opts, victory, showOptions, showQr, showMap, godView, name, difficulty };
  const speedLevelRef = useRef(opts.speedLevel);
  speedLevelRef.current = opts.speedLevel;

  /* persistence */
  useEffect(() => saveStr(NAME_KEY, name), [name]);
  useEffect(() => saveStr(DIFF_KEY, difficulty), [difficulty]);
  useEffect(() => saveStr(TOUCH_MODE_KEY, touchMode), [touchMode]);
  useEffect(() => {
    saveJson(OPT_KEY, opts);
    sceneRef.current?.setOptions(opts);
  }, [opts]);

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
    setSpecRemotePilot(null);
    setOpponentLive(null);
    setRemoteMinCm(null);
  }, []);

  /* ── run lifecycle ── */
  const startRun = useCallback((cfg: RunConfig) => {
    stopRelay();
    touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, active: false };
    touchBoostRef.current = false;

    const maze = generateMaze({
      seed: cfg.seed,
      difficulty: cfg.difficulty,
      algorithm: cfg.algorithm,
      finishPlacement: cfg.finishPlacement,
    });
    const sim = new MazeSim(maze, live.current.opts.speedLevel);
    mazeRef.current = maze;
    simRef.current = sim;
    lastRes.current = null;
    sceneRef.current?.loadMaze(maze);
    const rev = cfg.kind === 'spectator' ? !!cfg.reveal : false;
    sceneRef.current?.setRevealAll(rev);
    setGodView(rev);
    setMazeMeta(maze);
    setRun(cfg);
    setPaused(false);
    setVictory(null);
    setShowMap(false);
    setSensors([]);
    setStats(null);
    setHud(null);
    setScreen('play');

    // Attach lightweight relay for remote spectator / live practice broadcast / PvP progress
    if (cfg.roomCode) {
      if (cfg.kind === 'spectator') {
        relayRef.current = createMazeRelayClient(cfg.roomCode, true, {
          onStatus: (st) => setRelayStatus(st),
          onRemoteState: (pkt) => {
            const rs = remoteSpecRef.current;
            const seedKey = `${pkt.seed}|${pkt.difficulty}|${pkt.algorithm}|${pkt.finishPlacement}`;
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
              });
              mazeRef.current = remoteMaze;
              sceneRef.current?.loadMaze(remoteMaze);
              setMazeMeta(remoteMaze);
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
            setSpecRemotePilot(pkt.name || 'Remote Pilot');
            setRemoteMinCm(pkt.minCm ?? null);
          },
        });
      } else if (cfg.kind === 'pvp' && cfg.pvpRole === 'guest') {
        relayRef.current = createMazeRelayClient(cfg.roomCode, false, {
          onStatus: (st) => setRelayStatus(st),
          onRemoteState: (pkt) => {
            setOpponentLive({
              name: pkt.name || cfg.opponent || 'Opponent',
              mappedPct: pkt.mappedPct,
              elapsedMs: pkt.elapsedMs,
              wallBumps: pkt.wallBumps,
              finished: pkt.finished,
              updatedAt: performance.now(),
            });
          },
        });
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
              });
            }
          },
        });
      }
    }
  }, [stopRelay]);

  const loadPreview = useCallback(() => {
    const maze = generateMaze({ difficulty: 'easy' });
    mazeRef.current = maze;
    simRef.current = new MazeSim(maze, 3);
    lastRes.current = null;
    sceneRef.current?.loadMaze(maze);
    sceneRef.current?.setRevealAll(true);
  }, []);

  const resetSame = useCallback(() => {
    touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, active: false };
    touchBoostRef.current = false;
    simRef.current?.reset();
    lastRes.current = null;
    setVictory(null);
    setPaused(false);
  }, []);

  const newMaze = useCallback(() => {
    const r = live.current.run;
    if (r) startRun({ ...r, seed: randomSeed(), reveal: live.current.godView });
  }, [startRun]);

  const replaySeed = useCallback(() => {
    const r = live.current.run;
    if (r && mazeRef.current) startRun({ ...r, seed: mazeRef.current.seed });
  }, [startRun]);

  const toMenu = useCallback(() => {
    queueRef.current?.cancel();
    queueRef.current = null;
    stopRelay();
    touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, active: false };
    touchBoostRef.current = false;
    setQueueState('idle');
    setScreen('menu');
    setPaused(false);
    setVictory(null);
    setRun(null);
    loadPreview();
  }, [loadPreview, stopRelay]);

  const exitGame = () => {
    stopRelay();
    window.location.href = `${import.meta.env.BASE_URL}?entered=1`;
  };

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
    let beatAt = 0;
    let relayAt = 0;
    let lastWallCountSent = -1;
    let lastFullSyncAt = 0;
    const onResize = () => scene.resize();
    window.addEventListener('resize', onResize);

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((t - last) / 1000, 0.1);
      last = t;
      const L = live.current;
      const playing = L.screen === 'play';

      // Remote live spectator mode (smoothly interpolates live pilot packets when available)
      const rs = remoteSpecRef.current;
      const isRemoteLive =
        playing &&
        L.run?.kind === 'spectator' &&
        Boolean(L.run.roomCode) &&
        rs.pkt !== null &&
        t - rs.receivedAt < 8000;

      if (isRemoteLive && rs.pkt) {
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
        };
        const wallIds = Array.from(rs.wallSet);
        scene.updateFrame(
          rState,
          [],
          wallIds,
          rs.lastHits,
          pkt.finishDiscovered,
          pkt.trail ?? [],
          dt,
        );
        if (t - hudAt > 120) {
          hudAt = t;
          const maze = mazeRef.current;
          if (maze) {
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

      const sim = simRef.current;
      if (!sim) return;
      const auto = !playing || L.run?.kind === 'spectator';
      const running = !L.paused && !L.victory && (!playing || !sim.finished || auto);

      if (auto && sim.finished && running) {
        if (!playing) loadPreview();
        else sim.reset();
      }
      const spd = auto && !playing ? 3 : L.opts.speedLevel;
      const input: MazeDriveInput = auto
        ? autopilot(sim, spd)
        : readInput(keys.current, phoneDrive.current, touchDriveRef.current, touchBoostRef.current, L.opts);
      const res = sim.step(running ? input : { ...input, throttle: 0, turn: 0 }, running ? dt : 0, t, L.opts.sensorRangeCm);
      lastRes.current = res;
      scene.updateFrame(res.state, res.sensors, res.discoveredWallIds, res.lastHitTimes, res.finishDiscovered, res.trail, dt);

      const near = computeMinSensorCm(res.sensors);
      if (playing && L.opts.soundFx) {
        if (res.bumpedThisStep) sfx.current?.bump();
        if (running && !auto && near !== null && near < 40 && t - pingAt > 1450) {
          pingAt = t;
          sfx.current?.ping();
        }
        if (running && !auto && near !== null && near < 24) {
          const intensity = Math.min(1, (24 - near) / 16);
          const beatInterval = Math.max(360, 1080 - intensity * 720);
          if (t - beatAt > beatInterval) {
            beatAt = t;
            sfx.current?.heartbeat(intensity);
          }
        }
      }

      if (playing && !auto && res.stats.finished && !L.victory) {
        setVictory(res.stats);
        if (L.opts.soundFx) sfx.current?.win();
        const maze = mazeRef.current;
        if (maze) {
          const heat: Heat = {
            name: L.name,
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
          const wallCountChanged = res.discoveredWallIds.length !== lastWallCountSent;
          const needFull = wallCountChanged || t - lastFullSyncAt > 2500 || res.stats.finished;
          if (needFull) {
            lastWallCountSent = res.discoveredWallIds.length;
            lastFullSyncAt = t;
          }
          relayAt = t;
          relayRef.current.sendState({
            kind: 'maze_state',
            role: L.run.pvpRole === 'guest' ? 'guest' : 'host',
            name: L.name,
            room: L.run.roomCode,
            seed: maze.seed,
            difficulty: maze.difficulty,
            algorithm: maze.algorithm,
            finishPlacement: maze.finishPlacement,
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

      if (playing && t - hudAt > 100) {
        hudAt = t;
        const maze = mazeRef.current;
        if (maze) {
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
  }, [loadPreview]);

  /* ── auto-launch from Management Hub URL params ── */
  useEffect(() => {
    if (autoLaunchedRef.current) return;
    if (urlInit.mode === 'spectator' && (urlInit.room || urlInit.autostart)) {
      autoLaunchedRef.current = true;
      startRun({
        kind: 'spectator',
        seed: urlInit.seed ?? undefined,
        difficulty: urlInit.difficulty ?? difficulty,
        algorithm: urlInit.algorithm ?? undefined,
        finishPlacement: urlInit.finishPlacement ?? undefined,
        roomCode: urlInit.room ?? undefined,
        reveal: urlInit.view === 'god',
      });
    } else if (urlInit.autostart && (urlInit.mode === 'practice' || !urlInit.mode)) {
      autoLaunchedRef.current = true;
      startRun({
        kind: 'practice',
        seed: urlInit.seed ?? undefined,
        difficulty: urlInit.difficulty ?? difficulty,
        algorithm: urlInit.algorithm ?? undefined,
        finishPlacement: urlInit.finishPlacement ?? undefined,
        roomCode: urlInit.room ?? undefined,
      });
    }
  }, [urlInit, difficulty, startRun]);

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
        if (L.showOptions) setShowOptions(false);
        else if (L.showQr) setShowQr(false);
        else if (L.screen === 'play' && !L.victory) setPaused((p) => !p);
        return;
      }
      if (L.screen !== 'play') return;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (/^[1-9]$/.test(k)) {
        setOpts((o) => ({ ...o, speedLevel: Number(k) }));
        return;
      }
      if (k === 'm') setShowMap((v) => !v);
      else if (k === 'c') setOpts((o) => ({ ...o, cameraMode: nextCamera(o.cameraMode) }));
      else if (k === 'p' || k === ' ') {
        if (!L.victory) setPaused((p) => !p);
      } else if (k === 'r' && L.run?.kind !== 'spectator') resetSame();
      else keys.current.add(k);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => {
      keys.current.clear();
      touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, active: false };
      touchBoostRef.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [resetSame]);

  /* ── clear stuck touch input on pause / victory / mode switch ── */
  useEffect(() => {
    if (paused || victory || screen !== 'play') {
      touchDriveRef.current = { ...touchDriveRef.current, throttle: 0, turn: 0, active: false };
      touchBoostRef.current = false;
    }
  }, [paused, victory, screen, touchMode]);

  /* ── phone controller link ── */
  useEffect(() => {
    if (!showQr || hostRef.current) return;
    let cancelled = false;
    try {
      const host = createArenaWirelessHost({
        initialMode: '1v1-cpu',
        initialTeamNames: { home: live.current.name.toUpperCase().slice(0, 14), away: 'MAZE' },
        initialMatchPhase: 'PLAYING',
        onStatus: (s) =>
          setPhone((p) => ({ ...p, connected: !!s.connectedSlots.p1, error: s.error })),
        onProfileChange: () => undefined,
        onDrive: (pkt) => {
          phoneDrive.current = {
            throttle: pkt.throttle,
            turn: pkt.turn,
            speedLevel: pkt.speedLevel,
            active: pkt.active,
            at: performance.now(),
          };
        },
        onAction: (pkt) => {
          if (pkt.action === 'pause') setPaused((p) => !p);
          else if (pkt.action === 'restart') resetSame();
        },
      });
      hostRef.current = host;
      const url = new URL(buildRoomJoinUrl(host.roomCode, '1v1-cpu'));
      url.searchParams.set('slot', 'p1');
      QRCode.toDataURL(url.toString(), { margin: 1, width: 240, color: { dark: '#060D19', light: '#FFFFFF' } })
        .then((qr) => !cancelled && setPhone((p) => ({ ...p, code: host.roomCode, url: url.toString(), qr })))
        .catch(() => !cancelled && setPhone((p) => ({ ...p, code: host.roomCode, url: url.toString(), error: 'QR render failed' })));
    } catch {
      setPhone((p) => ({ ...p, error: 'Wireless link unavailable. Keyboard controls still work.' }));
    }
    return () => {
      cancelled = true;
    };
  }, [showQr, resetSame]);

  /* ── management QR ── */
  const joinUrl = useMemo(() => {
    const u = new URL(`${window.location.origin}${import.meta.env.BASE_URL}maze`);
    u.searchParams.set('mode', 'practice');
    u.searchParams.set('seed', room.seed);
    u.searchParams.set('difficulty', room.difficulty);
    u.searchParams.set('algorithm', room.algorithm);
    u.searchParams.set('finish', room.finishPlacement);
    u.searchParams.set('room', roomCode);
    return u.toString();
  }, [room, roomCode]);
  const spectateUrl = useMemo(() => {
    const u = new URL(`${window.location.origin}${import.meta.env.BASE_URL}maze`);
    u.searchParams.set('mode', 'spectator');
    u.searchParams.set('room', roomCode);
    u.searchParams.set('seed', room.seed);
    u.searchParams.set('difficulty', room.difficulty);
    u.searchParams.set('algorithm', room.algorithm);
    u.searchParams.set('finish', room.finishPlacement);
    u.searchParams.set('view', 'god');
    return u.toString();
  }, [room, roomCode]);
  useEffect(() => {
    if (mode !== 'management' || screen !== 'menu') return;
    let cancelled = false;
    QRCode.toDataURL(joinUrl, { margin: 1, width: 180, color: { dark: '#060D19', light: '#FFFFFF' } })
      .then((q) => !cancelled && setMgmtQr(q))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [joinUrl, mode, screen]);

  /* ── pvp queue ── */
  const joinQueue = () => {
    queueRef.current?.cancel();
    setQueueState('searching');
    setQueueMsg('Connecting to matchmaking…');
    queueRef.current = connectMatchmakingQueue({
      playerName: name,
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
        });
      },
      onDisconnected: (reason) => {
        setQueueState('error');
        setQueueMsg(reason ? `Disconnected: ${reason}` : 'Matchmaking is offline. Use a shared seed below instead.');
      },
    });
  };
  const cancelQueue = () => {
    queueRef.current?.cancel();
    queueRef.current = null;
    setQueueState('idle');
    setQueueMsg('');
  };

  /* ── MobileJoystick callbacks (zero extra re-renders while dragging) ── */
  const handleJoystickChange = useCallback((out: JoystickOutput) => {
    touchDriveRef.current = {
      throttle: out.throttle,
      turn: out.turn,
      speedLevel: speedLevelRef.current,
      active: out.active,
      at: performance.now(),
    };
  }, []);
  const handleMobileSpeed = useCallback((lvl: number) => {
    setOpts((o) => ({ ...o, speedLevel: Math.min(9, Math.max(1, Math.round(lvl))) }));
  }, []);
  const handleMobileStop = useCallback(() => {
    touchBoostRef.current = false;
    touchDriveRef.current = {
      throttle: 0,
      turn: 0,
      speedLevel: speedLevelRef.current,
      active: false,
      at: 0,
    };
  }, []);
  const handleMobileBoost = useCallback((boosting: boolean) => {
    touchBoostRef.current = boosting;
  }, []);

  /* ── derived ── */
  const revealAllNow = run?.kind === 'spectator' && godView;
  const toggleGod = (v: boolean) => {
    setGodView(v);
    sceneRef.current?.setRevealAll(v);
  };
  const cycleCamera = () => setOpts((o) => ({ ...o, cameraMode: nextCamera(o.cameraMode) }));
  const closeMap = useCallback(() => setShowMap(false), []);
  const diffLabel = DIFFICULTIES.find((d) => d.id === (mazeMeta?.difficulty ?? difficulty));
  const activeCam = cameraMeta(opts.cameraMode);
  const minSensorCm = run?.kind === 'spectator' ? remoteMinCm : computeMinSensorCm(sensors);
  const danger =
    screen === 'play' && minSensorCm !== null && minSensorCm < 28
      ? Math.min(1, Math.max(0, (28 - minSensorCm) / 20))
      : 0;
  const opponentFresh = opponentLive && performance.now() - opponentLive.updatedAt < 12000;
  const vignetteStyle = useMemo<React.CSSProperties>(() => {
    if (danger > 0.01) {
      const r = Math.round(2 + danger * 125);
      const g = Math.round(4 + danger * 25);
      const b = Math.round(8 + danger * 21);
      const edgeA = (0.46 + danger * 0.44).toFixed(3);
      const stop = Math.round(52 - danger * 18);
      return {
        background: `radial-gradient(ellipse at center, transparent ${stop}%, rgba(${r}, ${g}, ${b}, ${edgeA}) 100%)`,
        boxShadow: `inset 0 0 ${Math.round(50 + danger * 78)}px rgba(127, 29, 29, ${(danger * 0.54).toFixed(3)})`,
      };
    }
    return {
      background: 'radial-gradient(ellipse at center, transparent 54%, rgba(2, 4, 8, 0.44) 100%)',
      boxShadow: 'inset 0 0 42px rgba(2, 4, 8, 0.52)',
    };
  }, [danger]);

  /* ───────────────────────── render ───────────────────────── */
  return (
    <div className="fixed inset-0 h-[100dvh] overflow-hidden bg-[#020408] font-['Plus_Jakarta_Sans',sans-serif] text-slate-100">
      <div ref={containerRef} className="absolute inset-0" />

      {/* Thriller/horror radial edge vignette (shifts toward ominous crimson-black < 28cm) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 transition-[background,box-shadow] duration-150"
        style={vignetteStyle}
      />

      {screen === 'menu' && <div className="pointer-events-none absolute inset-0 z-10 bg-[#020408]/68" />}

      {screen === 'menu' && (
        <MenuScreen
          mode={mode}
          setMode={(m) => {
            cancelQueue();
            setMode(m);
          }}
          name={name}
          setName={setName}
          difficulty={difficulty}
          setDifficulty={setDifficulty}
          urlSeed={urlInit.seed}
          urlRoom={urlInit.room}
          onStart={() => {
            if (mode === 'spectator') {
              const trimmed = specCode.trim();
              const maybeRoom = sanitizeRoomParam(trimmed);
              startRun({
                kind: 'spectator',
                seed: urlInit.seed ?? (trimmed || undefined),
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
          onOptions={() => setShowOptions(true)}
          onExit={exitGame}
          pvp={{
            seed: pvpSeed,
            setSeed: setPvpSeed,
            queueState,
            queueMsg,
            join: joinQueue,
            cancel: cancelQueue,
            race: () =>
              startRun({
                kind: 'pvp',
                seed: pvpSeed.trim() || randomSeed(),
                difficulty,
                opponent: 'Shared seed',
              }),
          }}
          spec={{ code: specCode, setCode: setSpecCode, god: godView, setGod: setGodView }}
          mgmt={{
            room,
            setRoom,
            roomCode,
            newCode: () => setRoomCode(generateRoomCode()),
            joinUrl,
            spectateUrl,
            qr: mgmtQr,
            heats,
            clearHeats: () => {
              setHeats([]);
              saveJson(HEATS_KEY, []);
            },
            startHeat: () =>
              startRun({
                kind: 'practice',
                seed: room.seed,
                difficulty: room.difficulty,
                algorithm: room.algorithm,
                finishPlacement: room.finishPlacement,
                roomCode,
              }),
          }}
        />
      )}

      {screen === 'play' && run && mazeMeta && (
        <>
          {/* top-left telemetry & quick controls */}
          <div className={`${card} absolute left-[max(0.5rem,env(safe-area-inset-left))] top-[max(0.5rem,env(safe-area-inset-top))] z-30 w-[min(16.75rem,calc(100vw-8.5rem))] p-2.5 sm:left-4 sm:top-4 sm:w-[17.5rem] sm:p-3`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-['Space_Grotesk'] text-sm font-semibold text-white">
                {run.kind === 'spectator'
                  ? specRemotePilot ?? (relayStatus === 'connecting' ? 'Connecting…' : 'Autopilot heat')
                  : name}
              </span>
              <span className="font-mono text-lg font-bold tabular-nums text-[#F05A1A]">
                {fmtTime(stats?.elapsedMs ?? 0)}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap gap-1 font-mono text-[10px] text-slate-300">
              <Chip>{diffLabel?.label} {diffLabel?.size}</Chip>
              <Chip>{algoLabel(mazeMeta.algorithm)}</Chip>
              <Chip>{finishLabel(mazeMeta.finishPlacement)}</Chip>
              <Chip>SPD {opts.speedLevel}</Chip>
              {run.roomCode && (
                <Chip>
                  <span className="inline-flex items-center gap-1 text-cyan-300">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        relayStatus === 'online'
                          ? 'bg-emerald-400'
                          : relayStatus === 'connecting'
                            ? 'bg-amber-400'
                            : 'bg-slate-500'
                      }`}
                    />
                    {run.roomCode}
                    {viewerCount > 0 ? ` · ${viewerCount} watching` : ''}
                  </span>
                </Chip>
              )}
            </div>

            {run.kind === 'spectator' && run.roomCode && (
              <p className="mt-1 font-mono text-[10px] text-slate-400">
                {specRemotePilot
                  ? `Live feed · ${specRemotePilot}${viewerCount > 0 ? ` · ${viewerCount} viewer${viewerCount === 1 ? '' : 's'}` : ''}`
                  : relayStatus === 'connecting'
                    ? `Connecting to room ${run.roomCode}…`
                    : `No live host on ${run.roomCode} — showing autopilot preview`}
              </p>
            )}

            {run.kind === 'pvp' && (
              <div className="mt-2 rounded-lg border border-cyan-500/20 bg-[#020408]/80 px-2 py-1.5">
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="truncate text-cyan-300">
                    vs {opponentFresh ? opponentLive.name : run.opponent}
                  </span>
                  {opponentFresh ? (
                    <span className={opponentLive.finished ? 'font-bold text-emerald-400' : 'text-slate-300'}>
                      {opponentLive.finished ? 'FINISHED!' : `${opponentLive.mappedPct}% · ${fmtTime(opponentLive.elapsedMs)}`}
                    </span>
                  ) : (
                    <span className="text-slate-500">seed {mazeMeta.seed}</span>
                  )}
                </div>
                {opponentFresh && (
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-[width] duration-150 ${opponentLive.finished ? 'bg-emerald-400' : 'bg-[#06B6D4]'}`}
                      style={{ width: `${Math.min(100, Math.max(2, opponentLive.mappedPct))}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {run.kind === 'spectator' && (
              <div className="mt-2 flex gap-1">
                <button type="button" className={`${godView ? btnGhost : btnPrimary} ${btnSm}`} onClick={() => toggleGod(false)}>
                  Blind
                </button>
                <button type="button" className={`${godView ? btnPrimary : btnGhost} ${btnSm}`} onClick={() => toggleGod(true)}>
                  God view
                </button>
              </div>
            )}

            <div className="mt-2 flex flex-wrap gap-1">
              <button
                type="button"
                className={`${btn} ${btnSm} border border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25`}
                onClick={cycleCamera}
                title="Cycle camera (C)"
              >
                Cam: {activeCam.short}
              </button>
              <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => setPaused(true)}>Pause</button>
              {run.kind !== 'spectator' && (
                <button type="button" className={`${btnGhost} ${btnSm}`} onClick={resetSame}>Reset</button>
              )}
              <button type="button" className={`${btnGhost} ${btnSm} gap-1.5`} onClick={() => setShowQr(true)}>
                <span>QR Phone</span>
                {phone.connected && (
                  <span aria-label="Phone connected" className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                )}
              </button>
              <button type="button" className={`${btnGhost} ${btnSm}`} onClick={toMenu}>Menu</button>
            </div>
          </div>

          {/* top-right minimap + mobile control-style pill */}
          <div className="absolute right-[max(0.5rem,env(safe-area-inset-right))] top-[max(0.5rem,env(safe-area-inset-top))] z-30 flex flex-col items-end gap-1.5 sm:right-4 sm:top-4">
            {hud && <BlindMinimap data={hud} revealAll={revealAllNow} onOpen={() => setShowMap(true)} />}
            {run.kind !== 'spectator' && (
              <div className="inline-flex rounded-lg border border-white/15 bg-[#060D19]/90 p-0.5 font-mono text-[10px] backdrop-blur [@media(pointer:fine)]:hidden">
                <button
                  type="button"
                  onClick={() => setTouchMode('joystick')}
                  aria-pressed={touchMode === 'joystick'}
                  className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                    touchMode === 'joystick' ? 'bg-[#F05A1A] text-white' : 'text-slate-300'
                  }`}
                >
                  Joystick
                </button>
                <button
                  type="button"
                  onClick={() => setTouchMode('pad')}
                  aria-pressed={touchMode === 'pad'}
                  className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                    touchMode === 'pad' ? 'bg-[#F05A1A] text-white' : 'text-slate-300'
                  }`}
                >
                  Erovoutika Pad
                </button>
              </div>
            )}
          </div>

          {/* sensor bar (positioned cleanly clear of mobile joystick/skill arc) */}
          <div className="pointer-events-none fixed inset-x-2 bottom-[calc(env(safe-area-inset-bottom)+10.5rem)] z-20 flex justify-center sm:bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] [@media(pointer:fine)]:bottom-4">
            <div className={`${card} grid w-full max-w-[23rem] grid-cols-5 gap-1 p-1.5 sm:max-w-[calc(100vw-22.5rem)] sm:gap-2 sm:p-2 [@media(pointer:fine)]:max-w-[34rem] [@media(pointer:fine)]:p-3`}>
              {['L', 'FL', 'F', 'FR', 'R'].map((id) => {
                const s = sensors.find((x) => x.id === id);
                const cm = s?.distanceCm ?? null;
                const pct = cm === null ? 0 : Math.max(6, 100 - (cm / opts.sensorRangeCm) * 100);
                return (
                  <div key={id} className="min-w-0 text-center">
                    <div className="truncate font-mono text-[8px] text-slate-400 sm:text-[9px] [@media(pointer:fine)]:text-[10px]">{SENSOR_LABELS[id]}</div>
                    <div className="font-mono text-[11px] font-bold tabular-nums sm:text-xs [@media(pointer:fine)]:text-sm" style={{ color: sensorColor(cm) }}>
                      {cm === null ? '—' : `${cm.toFixed(1)} cm`}
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full transition-[width] duration-100" style={{ width: `${pct}%`, background: sensorColor(cm) }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* mobile controls (coarse pointer / touch viewports only) */}
          {run.kind !== 'spectator' && !paused && !victory && (
            <div
              className="pointer-events-none fixed inset-0 z-20 [@media(pointer:fine)]:hidden"
              style={{
                paddingBottom: 'env(safe-area-inset-bottom)',
                paddingLeft: 'env(safe-area-inset-left)',
                paddingRight: 'env(safe-area-inset-right)',
              }}
            >
              {touchMode === 'joystick' ? (
                <MobileJoystick
                  darkMode
                  speedLevel={opts.speedLevel}
                  onChange={handleJoystickChange}
                  onSpeedChange={handleMobileSpeed}
                  onStop={handleMobileStop}
                  onBoostChange={handleMobileBoost}
                />
              ) : (
                <ErovoutikaPad driveRef={touchDriveRef} speedLevelRef={speedLevelRef} />
              )}
            </div>
          )}
        </>
      )}

      {hud && (
        <FullMapModal data={hud} revealAll={revealAllNow} open={showMap && screen === 'play'} onClose={closeMap} />
      )}

      {paused && screen === 'play' && !victory && (
        <Overlay title="Paused">
          <button type="button" className={btnPrimary} onClick={() => setPaused(false)}>Resume</button>
          <button type="button" className={btnGhost} onClick={resetSame}>Restart Maze</button>
          <button type="button" className={btnGhost} onClick={newMaze}>New Random Maze</button>
          <button type="button" className={btnGhost} onClick={() => setShowOptions(true)}>Options</button>
          <button type="button" className={btnGhost} onClick={toMenu}>Exit to Menu</button>
        </Overlay>
      )}

      {victory && screen === 'play' && (
        <Overlay title="Finish reached">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 font-mono text-sm">
            <Stat k="Time" v={fmtTime(victory.elapsedMs)} />
            <Stat k="Walls mapped" v={`${mappedPct(victory)}%`} />
            <Stat k="Wall bumps" v={String(victory.wallBumps)} />
            <Stat k="Distance" v={`${victory.distanceTraveledM.toFixed(1)} m`} />
            <Stat k="Map seed" v={mazeMeta?.seed ?? ''} />
            {run?.kind === 'pvp' && <Stat k="Opponent" v={opponentLive?.name ?? run.opponent ?? ''} />}
            {run?.kind === 'pvp' && opponentLive && (
              <Stat
                k="Result"
                v={
                  opponentLive.finished
                    ? opponentLive.elapsedMs < victory.elapsedMs
                      ? `Opp ${fmtTime(opponentLive.elapsedMs)}`
                      : `YOU WIN (${fmtTime(opponentLive.elapsedMs)})`
                    : `Leading (${opponentLive.mappedPct}%)`
                }
              />
            )}
          </dl>
          {run?.kind === 'pvp' && !opponentLive && (
            <p className="text-xs text-slate-400">Share your time with your opponent. Both of you raced seed {mazeMeta?.seed}.</p>
          )}
          <button type="button" className={btnPrimary} onClick={newMaze}>New Random Maze</button>
          <button type="button" className={btnGhost} onClick={replaySeed}>Replay Same Seed</button>
          <button type="button" className={btnGhost} onClick={toMenu}>Menu</button>
        </Overlay>
      )}

      {showOptions && (
        <OptionsModal opts={opts} setOpts={setOpts} onClose={() => setShowOptions(false)} />
      )}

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
  phone: DriveRefState,
  touch: DriveRefState,
  touchBoost: boolean,
  o: MazeOptions,
): MazeDriveInput {
  const effectiveSpeed = touchBoost ? 9 : o.speedLevel;
  if (touch.active) {
    return {
      throttle: touch.throttle,
      turn: touch.turn,
      speedLevel: effectiveSpeed,
      controlMode: o.controlMode,
    };
  }
  if (phone.active && performance.now() - phone.at < 600) {
    return {
      throttle: phone.throttle,
      turn: phone.turn,
      speedLevel: phone.speedLevel || o.speedLevel,
      controlMode: o.controlMode,
    };
  }
  const has = (...k: string[]) => k.some((x) => keys.has(x));
  return {
    throttle: (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0),
    turn: (has('a', 'arrowleft') ? 1 : 0) - (has('d', 'arrowright') ? 1 : 0),
    speedLevel: effectiveSpeed,
    controlMode: o.controlMode,
  };
}

/* ───────────────────────── presentational pieces ───────────────────────── */

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded bg-white/5 px-1.5 py-0.5">{children}</span>;
}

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`${card} max-h-full w-full max-w-md space-y-4 overflow-y-auto p-5`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-['Space_Grotesk'] text-lg font-semibold text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="h-8 w-8 rounded-lg border border-white/10 text-slate-300 hover:bg-white/5">×</button>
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

function OptionsModal({
  opts,
  setOpts,
  onClose,
}: {
  opts: MazeOptions;
  setOpts: React.Dispatch<React.SetStateAction<MazeOptions>>;
  onClose: () => void;
}) {
  const set = <K extends keyof MazeOptions>(k: K, v: MazeOptions[K]) => setOpts((o) => ({ ...o, [k]: v }));
  return (
    <Modal title="Options" onClose={onClose}>
      <div>
        <span className={label}>Robot model</span>
        <Seg
          value={opts.robotModel}
          onChange={(v) => set('robotModel', v)}
          items={[
            { id: 'v2', label: 'MazeBot V2 (Treaded)' },
            { id: 'v1', label: 'MazeBot V1 (Orange Smooth)' },
          ]}
        />
      </div>
      <div>
        <span className={label}>Camera</span>
        <Seg
          value={opts.cameraMode}
          onChange={(v) => set('cameraMode', v)}
          items={CAMERAS.map((c) => ({ id: c.id, label: c.label }))}
        />
      </div>
      <div>
        <span className={label}>Control mode</span>
        <Seg
          value={opts.controlMode}
          onChange={(v) => set('controlMode', v)}
          items={[
            { id: 'car', label: 'Car (Steer + Throttle)' },
            { id: 'arcade', label: 'Arcade (Screen-Relative)' },
          ]}
        />
      </div>
      <div>
        <span className={label}>Speed level · {opts.speedLevel}</span>
        <div className="grid grid-cols-9 gap-1">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => set('speedLevel', n)}
              aria-pressed={opts.speedLevel === n}
              className={`rounded-md py-1.5 font-mono text-xs font-bold ${
                opts.speedLevel === n ? 'bg-[#F05A1A] text-white' : 'bg-[#020408] text-slate-300 hover:bg-white/5'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className={label} htmlFor="sensor-range">Sensor range · {opts.sensorRangeCm} cm</label>
        <input
          id="sensor-range"
          type="range"
          min={60}
          max={100}
          step={5}
          value={opts.sensorRangeCm}
          onChange={(e) => set('sensorRangeCm', Number(e.target.value))}
          className="w-full accent-[#06B6D4]"
        />
      </div>
      <label className="flex cursor-pointer items-center justify-between text-sm">
        <span>Sound FX (sonar ping, heartbeat, bump, win)</span>
        <input
          type="checkbox"
          checked={opts.soundFx}
          onChange={(e) => set('soundFx', e.target.checked)}
          className="h-4 w-4 accent-[#F05A1A]"
        />
      </label>
      <button type="button" className={`${btnPrimary} w-full`} onClick={onClose}>Done</button>
    </Modal>
  );
}

/* ───────────────────────── Erovoutika 4-button directional pad (ref-driven, zero re-renders) ───────────────────────── */

type PadDir = 'up' | 'down' | 'left' | 'right';

function ErovoutikaPad({
  driveRef,
  speedLevelRef,
}: {
  driveRef: React.MutableRefObject<DriveRefState>;
  speedLevelRef: React.MutableRefObject<number>;
}) {
  const activeDirs = useRef(new Map<number, PadDir>());

  const sync = useCallback(() => {
    let throttle = 0;
    let turn = 0;
    for (const d of activeDirs.current.values()) {
      if (d === 'up') throttle += 1;
      else if (d === 'down') throttle -= 1;
      else if (d === 'left') turn += 1;
      else if (d === 'right') turn -= 1;
    }
    throttle = Math.max(-1, Math.min(1, throttle));
    turn = Math.max(-1, Math.min(1, turn));
    driveRef.current = {
      throttle,
      turn,
      speedLevel: speedLevelRef.current,
      active: activeDirs.current.size > 0,
      at: performance.now(),
    };
  }, [driveRef, speedLevelRef]);

  useEffect(() => {
    const clearAll = () => {
      activeDirs.current.clear();
      sync();
    };
    window.addEventListener('blur', clearAll);
    return () => {
      window.removeEventListener('blur', clearAll);
      clearAll();
    };
  }, [sync]);

  const bind = (dir: PadDir) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      activeDirs.current.set(e.pointerId, dir);
      sync();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      activeDirs.current.delete(e.pointerId);
      sync();
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      activeDirs.current.delete(e.pointerId);
      sync();
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      activeDirs.current.delete(e.pointerId);
      sync();
    },
  });

  const padBtn =
    'pointer-events-auto flex h-14 w-14 select-none touch-none items-center justify-center rounded-xl border border-white/20 bg-[#060D19]/90 text-xl font-bold text-slate-100 shadow-lg backdrop-blur active:border-[#F05A1A] active:bg-[#F05A1A] active:text-white';

  return (
    <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-end justify-between">
      {/* Left: Forward / Reverse */}
      <div className="flex flex-col gap-2">
        <button type="button" aria-label="Forward" className={padBtn} {...bind('up')}>▲</button>
        <button type="button" aria-label="Reverse" className={padBtn} {...bind('down')}>▼</button>
      </div>
      {/* Right: Turn Left / Right */}
      <div className="flex gap-2">
        <button type="button" aria-label="Turn left" className={padBtn} {...bind('left')}>◄</button>
        <button type="button" aria-label="Turn right" className={padBtn} {...bind('right')}>►</button>
      </div>
    </div>
  );
}

/* ───────────────────────── menu ───────────────────────── */

interface MenuProps {
  mode: MazeMode;
  setMode: (m: MazeMode) => void;
  name: string;
  setName: (n: string) => void;
  difficulty: MazeDifficulty;
  setDifficulty: (d: MazeDifficulty) => void;
  urlSeed: string | null;
  urlRoom: string | null;
  onStart: () => void;
  onOptions: () => void;
  onExit: () => void;
  pvp: {
    seed: string;
    setSeed: (s: string) => void;
    queueState: 'idle' | 'searching' | 'error';
    queueMsg: string;
    join: () => void;
    cancel: () => void;
    race: () => void;
  };
  spec: { code: string; setCode: (s: string) => void; god: boolean; setGod: (b: boolean) => void };
  mgmt: {
    room: RoomConfig;
    setRoom: React.Dispatch<React.SetStateAction<RoomConfig>>;
    roomCode: string;
    newCode: () => void;
    joinUrl: string;
    spectateUrl: string;
    qr: string;
    heats: Heat[];
    clearHeats: () => void;
    startHeat: () => void;
  };
}

function MenuScreen(p: MenuProps) {
  const diffItems = DIFFICULTIES.map((d) => ({ id: d.id, label: `${d.label} ${d.size}` }));
  const nameField = (
    <div>
      <label className={label} htmlFor="player-name">Player name</label>
      <input
        id="player-name"
        className={field}
        value={p.name}
        maxLength={14}
        onChange={(e) => p.setName(e.target.value)}
        onBlur={() => !p.name.trim() && p.setName('Pilot 1')}
      />
    </div>
  );
  const diffField = (
    <div>
      <span className={label}>Difficulty</span>
      <Seg value={p.difficulty} items={diffItems} onChange={p.setDifficulty} />
    </div>
  );
  const { room, setRoom } = p.mgmt;
  const hubUrl = `${import.meta.env.BASE_URL}soccer?view=management`;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto p-3">
      <div className={`${card} my-auto w-full max-w-lg space-y-4 p-5`}>
        <div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-[#F05A1A]">Erovoutika</p>
          <h1 className="font-['Space_Grotesk'] text-2xl font-bold text-white">E-MazeBot</h1>
          <p className="text-sm text-slate-400">Drive blind in the dark. Your five ultrasonic sensors reveal the maze.</p>
        </div>

        <div role="tablist" className="grid grid-cols-4 gap-1 rounded-lg bg-[#020408] p-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={p.mode === m.id}
              type="button"
              onClick={() => p.setMode(m.id)}
              className={`rounded-md px-1 py-1.5 text-[11px] font-semibold sm:text-xs ${
                p.mode === m.id ? 'bg-[#06B6D4] text-[#020408]' : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {p.mode === 'practice' && (
          <div className="space-y-3">
            {nameField}
            {diffField}
            {(p.urlSeed || p.urlRoom) && (
              <p className="font-mono text-xs text-cyan-300">
                Room link loaded{p.urlRoom ? ` · room ${p.urlRoom}` : ''}{p.urlSeed ? ` · seed ${p.urlSeed}` : ''}
              </p>
            )}
          </div>
        )}

        {p.mode === 'pvp-queue' && (
          <div className="space-y-3">
            {nameField}
            {diffField}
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
            <div>
              <label className={label} htmlFor="pvp-seed">Shared seed (both players enter the same code)</label>
              <div className="flex gap-2">
                <input
                  id="pvp-seed"
                  className={`${field} font-mono`}
                  value={p.pvp.seed}
                  maxLength={24}
                  placeholder="e.g. RACE42"
                  onChange={(e) => p.pvp.setSeed(e.target.value)}
                />
                <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => p.pvp.setSeed(randomSeed())}>Random</button>
              </div>
              <button type="button" className={`${btnGhost} mt-2 w-full`} onClick={p.pvp.race}>Race this seed</button>
            </div>
            <p className="text-xs text-slate-500">Matched players stream live progress (% mapped, time, finish) over the relay. Shared seed works offline too.</p>
          </div>
        )}

        {p.mode === 'spectator' && (
          <div className="space-y-3">
            {diffField}
            <div>
              <label className={label} htmlFor="spec-code">Live room code (or leave empty for autopilot preview)</label>
              <input
                id="spec-code"
                className={`${field} font-mono`}
                value={p.spec.code}
                maxLength={16}
                placeholder="e.g. MZ4K"
                onChange={(e) => p.spec.setCode(e.target.value)}
              />
            </div>
            <div>
              <span className={label}>View</span>
              <Seg
                value={p.spec.god ? 'god' : 'blind'}
                onChange={(v) => p.spec.setGod(v === 'god')}
                items={[
                  { id: 'blind', label: 'Blind Horror View' },
                  { id: 'god', label: 'God View (Full Maze)' },
                ]}
              />
            </div>
            <p className="text-xs text-slate-500">Connects to the room relay to watch a live pilot. Falls back smoothly to local autopilot if no host is live.</p>
          </div>
        )}

        {p.mode === 'management' && (
          <div className="space-y-3">
            <a
              href={hubUrl}
              className={`${btnPrimary} w-full justify-between px-4 py-2.5 text-sm`}
            >
              <span>Open Unified Management Hub</span>
              <span aria-hidden="true" className="font-mono text-xs">↗</span>
            </a>

            <div>
              <span className={label}>Difficulty</span>
              <Seg value={room.difficulty} items={diffItems} onChange={(d) => setRoom((r) => ({ ...r, difficulty: d }))} />
            </div>
            <div>
              <span className={label}>Algorithm</span>
              <Seg value={room.algorithm} items={ALGORITHMS} onChange={(a) => setRoom((r) => ({ ...r, algorithm: a }))} />
            </div>
            <div>
              <span className={label}>Finish placement</span>
              <Seg value={room.finishPlacement} items={FINISHES} onChange={(f) => setRoom((r) => ({ ...r, finishPlacement: f }))} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={label} htmlFor="room-seed">Seed</label>
                <div className="flex gap-1">
                  <input
                    id="room-seed"
                    className={`${field} font-mono`}
                    value={room.seed}
                    maxLength={24}
                    onChange={(e) => setRoom((r) => ({ ...r, seed: e.target.value }))}
                  />
                  <button type="button" aria-label="Randomize seed" className={`${btnGhost} ${btnSm}`} onClick={() => setRoom((r) => ({ ...r, seed: randomSeed() }))}>⟳</button>
                </div>
              </div>
              <div>
                <span className={label}>Room code</span>
                <div className="flex items-center gap-1">
                  <span className="flex-1 rounded-lg border border-white/15 bg-[#020408] px-3 py-2 text-center font-mono text-sm font-bold tracking-widest text-[#F05A1A]">{p.mgmt.roomCode}</span>
                  <button type="button" aria-label="New room code" className={`${btnGhost} ${btnSm}`} onClick={p.mgmt.newCode}>⟳</button>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {p.mgmt.qr && <img src={p.mgmt.qr} alt="QR code for the room join link" className="h-24 w-24 rounded-lg bg-white p-1" />}
              <div className="flex flex-1 flex-col gap-1">
                <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => copyText(p.mgmt.joinUrl)}>Copy join URL</button>
                <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => copyText(p.mgmt.spectateUrl)}>Copy spectator URL</button>
                <button type="button" className={`${btnPrimary} ${btnSm}`} onClick={p.mgmt.startHeat}>Start heat</button>
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className={label}>Heat roster (this browser)</span>
                <button type="button" className="text-xs text-slate-400 underline hover:text-white" onClick={p.mgmt.clearHeats}>Reset</button>
              </div>
              <div className="max-h-32 overflow-y-auto rounded-lg border border-white/10">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="sticky top-0 bg-[#020408] text-slate-400">
                    <tr><th className="px-2 py-1">Pilot</th><th>Map</th><th>Time</th><th>Bumps</th><th>Mapped</th></tr>
                  </thead>
                  <tbody>
                    {p.mgmt.heats.length === 0 && (
                      <tr><td colSpan={5} className="px-2 py-3 text-center text-slate-500">No finished heats yet</td></tr>
                    )}
                    {p.mgmt.heats.map((h) => (
                      <tr key={h.at} className="border-t border-white/5">
                        <td className="px-2 py-1">{h.name}</td>
                        <td>{h.difficulty}</td>
                        <td>{fmtTime(h.timeMs)}</td>
                        <td>{h.bumps}</td>
                        <td>{h.mapped}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {p.mode !== 'management' && p.mode !== 'pvp-queue' && (
          <button type="button" className={`${btnPrimary} w-full`} onClick={p.onStart}>
            {p.mode === 'spectator' ? 'Watch heat' : 'Start'}
          </button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={btnGhost} onClick={p.onOptions}>Options</button>
          <button type="button" className={btnGhost} onClick={p.onExit}>Exit</button>
        </div>
        <p className="text-center font-mono text-[10px] text-slate-500">WASD / arrows drive · 1–9 speed · C camera · M map · P pause · R reset</p>
      </div>
    </div>
  );
}
