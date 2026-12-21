import { getActiveRelayHttpBase, getActiveRelayWsBase } from '../soccer-arena/wirelessLink';
import type { FinishPlacement, MazeAlgorithm, MazeDifficulty, MazeVisionMode } from './types';

export type MazeTournamentPhase = 'LOBBY' | 'READY_GATE' | 'COUNTDOWN' | 'LIVE' | 'FINISHED';
export type MazePlayerRunStatus = 'STANDBY' | 'RACING' | 'FINISHED' | 'DQ';

export interface MazeTournamentPlayerRow {
  playerId: string;
  name: string;
  ready: boolean;
  connected: boolean;
  runStatus: MazePlayerRunStatus;
  mappedPct: number;
  wallBumps: number;
  elapsedMs: number;
  clearTimeMs: number | null;
  timedOut?: boolean;
  distanceToFinishM?: number | null;
  posX?: number;
  posZ?: number;
  yaw?: number;
  lastSeenAt: number;
  isAi?: boolean;
  aiDifficulty?: 'easy' | 'normal' | 'hard';
  bodyColor?: string;
  controllerConnected?: boolean;
  controllerKind?: 'phone' | 'keyboard' | 'ai' | null;
  /** Deterministic 4-character room code for direct spectator watching */
  roomCode?: string;
  /** Compact wall-following trail [x, z] for accurate remote spectator cameras */
  trail?: Array<[number, number]>;
  /** Discovered wall IDs for accurate remote spectator POV rendering */
  wallIds?: string[];
}

export type MazeTournamentNoticeTone = 'info' | 'warn' | 'danger';

export interface MazeTournamentNotice {
  id: string;
  targetPlayerId?: string | null;
  title: string;
  message: string;
  tone: MazeTournamentNoticeTone;
  at: number;
}

export interface MazeTournamentRoundRecord {
  roundNumber: number;
  difficulty: MazeDifficulty;
  visionMode: MazeVisionMode;
  algorithm: MazeAlgorithm;
  finishPlacement: FinishPlacement;
  seed: string;
  finishedAt: number;
  championName: string;
  players: MazeTournamentPlayerRow[];
}

export interface MazeTournamentSnapshot {
  tournamentId: string;
  shortCode?: string;
  eventName: string;
  seed: string;
  difficulty: MazeDifficulty;
  algorithm: MazeAlgorithm;
  finishPlacement: FinishPlacement;
  sensorRangeCm: number;
  visionMode?: MazeVisionMode;
  controlPolicy: 'any' | 'joystick' | 'erovoutika';
  targetPlayers: number;
  phase: MazeTournamentPhase;
  countdown: 3 | 2 | 1 | 0 | null;
  startedAt: number | null;
  players: MazeTournamentPlayerRow[];
  updatedAt: number;
  paused?: boolean;
  archived?: boolean;
  notice?: MazeTournamentNotice | null;
  roundNumber?: number;
  roundHistory?: MazeTournamentRoundRecord[];
}

export const MAZE_TOURNAMENT_STORAGE_KEY = 'erovoutika_maze_tournaments_v1';
export const MAZE_TOURNAMENT_BACKUP_KEY = 'erovoutika_maze_tournaments_backup_v1';
export const MAZE_TOURNAMENT_CHANNEL = 'erovoutika-maze-tournaments-v1';

export type MazeTournamentMessage =
  | { kind: 'mz_tourn_snapshot'; snapshot: MazeTournamentSnapshot }
  | { kind: 'mz_tourn_discover' }
  | { kind: 'mz_tourn_request_snapshot'; tournamentId: string }
  | { kind: 'mz_tourn_join'; tournamentId: string; playerId: string; name: string }
  | { kind: 'mz_tourn_ready'; tournamentId: string; playerId: string; name?: string; ready: boolean }
  | {
      kind: 'mz_tourn_setup';
      tournamentId: string;
      playerId: string;
      name?: string;
      bodyColor?: string;
      controllerConnected: boolean;
      controllerKind?: 'phone' | 'keyboard' | 'ai' | null;
    }
  | {
      kind: 'mz_tourn_progress';
      tournamentId: string;
      playerId: string;
      name?: string;
      mappedPct: number;
      wallBumps: number;
      elapsedMs: number;
      finished: boolean;
      timedOut?: boolean;
      clearTimeMs: number | null;
      distanceToFinishM?: number | null;
      posX?: number;
      posZ?: number;
      yaw?: number;
      trail?: Array<[number, number]>;
      wallIds?: string[];
    }
  | { kind: 'mz_tourn_leave'; tournamentId: string; playerId: string }
  | {
      kind: 'mz_tourn_notice';
      tournamentId: string;
      targetPlayerId?: string | null;
      title: string;
      message: string;
      tone: 'info' | 'warn' | 'danger';
    }
  | { kind: 'mz_tourn_deleted'; tournamentId: string };

const MAZE_SHORT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAZE_SHORT_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

export function generateMazeShortCode(seed?: string): string {
  const len = MAZE_SHORT_CODE_ALPHABET.length;
  if (seed !== undefined && seed.trim().length > 0) {
    const clean = seed.trim().toUpperCase();
    let h = 2166136261 >>> 0;
    for (let i = 0; i < clean.length; i++) {
      h ^= clean.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    let out = '';
    for (let i = 0; i < 4; i++) {
      h = Math.imul(h ^ (h >>> 13), 1597334677) >>> 0;
      h ^= h >>> 15;
      out += MAZE_SHORT_CODE_ALPHABET[(h >>> 0) % len];
    }
    return out;
  }
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += MAZE_SHORT_CODE_ALPHABET[Math.floor(Math.random() * len)];
  }
  return out;
}

export function getMazeTournamentShortCode(
  snapOrId: Pick<MazeTournamentSnapshot, 'tournamentId' | 'shortCode'> | string,
): string {
  if (typeof snapOrId === 'string') {
    const trimmed = snapOrId.trim().toUpperCase();
    if (MAZE_SHORT_CODE_RE.test(trimmed)) return trimmed;
    return generateMazeShortCode(sanitizeMazeTournamentId(trimmed));
  }
  const existing = (snapOrId.shortCode ?? '').trim().toUpperCase();
  if (MAZE_SHORT_CODE_RE.test(existing)) return existing;
  return generateMazeShortCode(sanitizeMazeTournamentId(snapOrId.tournamentId));
}

/**
 * Deterministic 4-character room code for an individual player slot inside a MazeBot tournament.
 * Spectators can enter this 4-char code directly to watch that player's live 3D POV stream.
 */
export function getMazeSlotRoomCode(
  tournamentIdOrCode: string,
  playerId: string,
): string {
  const tCode = getMazeTournamentShortCode(tournamentIdOrCode);
  const pid = (playerId || 'P1').trim().toUpperCase();
  const code = generateMazeShortCode(`SLOT:${tCode}:${pid}`);
  return code === tCode ? generateMazeShortCode(`SLOT2:${tCode}:${pid}`) : code;
}

export function matchesMazeTournamentCode(
  snap: MazeTournamentSnapshot,
  input: string,
): boolean {
  const raw = input.trim().toUpperCase();
  if (!raw) return false;
  const code = getMazeTournamentShortCode(snap);
  if (raw.replace(/[^A-Z0-9]/g, '') === code) return true;
  return sanitizeMazeTournamentId(raw) === sanitizeMazeTournamentId(snap.tournamentId);
}

export function sanitizeMazeTournamentId(raw: string | null | undefined): string {
  const cleaned = (raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 28);
  return cleaned || 'DEFAULT';
}

export function mazeRoomBroadcastChannel(roomCode: string): string {
  return `erovoutika-maze-room-${roomCode.trim().toUpperCase()}`;
}

export function mazeTournamentChannelName(tournamentIdOrCode: string): string {
  // Always key the relay room by the canonical 4-char short code (`MZ_<CODE>`, 7 chars)
  // so Management (holding an internal slot ID like TOURN_...) and remote Players/Spectators
  // (joining via the 4-char code like 2UAN) always connect to the exact same room across
  // both Cloudflare Relay and local-lan-relay.
  return `MZ_${getMazeTournamentShortCode(tournamentIdOrCode)}`;
}

export interface RelayMazeTournamentEntry {
  roomCode: string;
  category: 'mazebot';
  tournamentId: string;
  shortCode: string;
  eventName: string;
  seed: string;
  difficulty: MazeDifficulty;
  visionMode: MazeVisionMode;
  targetPlayers: number;
  phase: MazeTournamentPhase;
  readyCount: number;
  connectedCount: number;
  totalCount: number;
  joinedCount: number;
  updatedAt: number;
}

export function normalizeMazeVisionMode(raw: unknown): MazeVisionMode {
  if (raw === 'open-eyes') return 'open-eyes';
  if (raw === 'total-blackout') return 'total-blackout';
  return 'blind';
}

export function publishMazeTournamentToRelay(snapshot: MazeTournamentSnapshot): void {
  if (typeof window === 'undefined') return;
  const shortCode = getMazeTournamentShortCode(snapshot);
  const ready = getMazeTournamentReadyCounts(snapshot);
  const setup = getMazeTournamentSetupCounts(snapshot);
  const entry: RelayMazeTournamentEntry = {
    roomCode: `MZ${shortCode}`,
    category: 'mazebot',
    tournamentId: sanitizeMazeTournamentId(snapshot.tournamentId),
    shortCode,
    eventName: snapshot.eventName || `MazeBot ${shortCode}`,
    seed: snapshot.seed,
    difficulty: snapshot.difficulty,
    visionMode: normalizeMazeVisionMode(snapshot.visionMode),
    targetPlayers: setup.totalCount,
    phase: snapshot.phase,
    readyCount: ready.readyCount,
    connectedCount: setup.connectedCount,
    totalCount: setup.totalCount,
    joinedCount: setup.joinedCount,
    updatedAt: Date.now(),
  };
  try {
    void fetch(`${getActiveRelayHttpBase()}/api/live-rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore network errors
  }
}

export function removeMazeTournamentFromRelay(tournamentIdOrCode: string): void {
  if (typeof window === 'undefined') return;
  const shortCode = getMazeTournamentShortCode(tournamentIdOrCode);
  try {
    void fetch(`${getActiveRelayHttpBase()}/api/live-rooms/${encodeURIComponent(`MZ${shortCode}`)}`, {
      method: 'DELETE',
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore network errors
  }
}

export async function fetchMazeTournamentsFromRelay(): Promise<RelayMazeTournamentEntry[]> {
  if (typeof window === 'undefined') return [];
  try {
    const res = await fetch(`${getActiveRelayHttpBase()}/api/live-rooms`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { rooms?: Array<Record<string, unknown>> };
    if (!Array.isArray(data?.rooms)) return [];
    const out: RelayMazeTournamentEntry[] = [];
    for (const raw of data.rooms) {
      if (!raw || raw.category !== 'mazebot') continue;
      const sc =
        typeof raw.shortCode === 'string' && MAZE_SHORT_CODE_RE.test(raw.shortCode.trim().toUpperCase())
          ? raw.shortCode.trim().toUpperCase()
          : typeof raw.roomCode === 'string' && raw.roomCode.startsWith('MZ')
            ? raw.roomCode.slice(2, 6).toUpperCase()
            : '';
      if (!sc || !MAZE_SHORT_CODE_RE.test(sc)) continue;
      const tid = sanitizeMazeTournamentId(typeof raw.tournamentId === 'string' ? raw.tournamentId : sc);
      const target = Math.max(1, Math.round(Number(raw.targetPlayers) || 10));
      const total = Math.max(target, Math.round(Number(raw.totalCount) || target));
      out.push({
        roomCode: `MZ${sc}`,
        category: 'mazebot',
        tournamentId: tid,
        shortCode: sc,
        eventName: typeof raw.eventName === 'string' && raw.eventName.trim() ? raw.eventName.trim() : `MazeBot ${sc}`,
        seed: typeof raw.seed === 'string' && raw.seed.trim() ? raw.seed.trim() : 'MAZE',
        difficulty:
          raw.difficulty === 'easy' || raw.difficulty === 'hard' ? raw.difficulty : 'medium',
        visionMode: normalizeMazeVisionMode(raw.visionMode),
        targetPlayers: target,
        phase:
          raw.phase === 'READY_GATE' ||
          raw.phase === 'COUNTDOWN' ||
          raw.phase === 'LIVE' ||
          raw.phase === 'FINISHED'
            ? raw.phase
            : 'LOBBY',
        readyCount: Math.max(0, Math.round(Number(raw.readyCount) || 0)),
        connectedCount: Math.max(0, Math.round(Number(raw.connectedCount) || 0)),
        totalCount: total,
        joinedCount: Math.max(0, Math.round(Number(raw.joinedCount) || 0)),
        updatedAt: Number(raw.updatedAt) || Date.now(),
      });
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function getOrCreateMazePlayerId(): string {
  const key = 'mazebot_player_uuid_v1';
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing && existing.length >= 6) return existing;
    const next = `MP-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    window.sessionStorage.setItem(key, next);
    return next;
  } catch {
    return `MP-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  }
}

export function getMazeTournamentSetupCounts(
  snapshot: MazeTournamentSnapshot | null | undefined,
  fallbackTarget = 10,
): { connectedCount: number; totalCount: number; joinedCount: number; allConnected: boolean } {
  const target = Math.max(1, Math.round(snapshot?.targetPlayers ?? fallbackTarget));
  if (!snapshot) {
    return { connectedCount: 0, totalCount: target, joinedCount: 0, allConnected: false };
  }
  const active = snapshot.players.filter((p) => p.runStatus !== 'DQ');
  const connectedCount = active.filter((p) => Boolean(p.isAi || p.controllerConnected)).length;
  const totalCount = Math.max(target, active.length);
  const allConnected = active.length > 0 && connectedCount >= totalCount;
  return { connectedCount, totalCount, joinedCount: active.length, allConnected };
}

export function getMazeTournamentReadyCounts(
  snapshot: MazeTournamentSnapshot | null | undefined,
  fallbackTarget = 10,
): { readyCount: number; totalCount: number; joinedCount: number; allReady: boolean } {
  const target = Math.max(1, Math.round(snapshot?.targetPlayers ?? fallbackTarget));
  if (!snapshot) {
    return { readyCount: 0, totalCount: target, joinedCount: 0, allReady: false };
  }
  const active = snapshot.players.filter((p) => p.runStatus !== 'DQ');
  const readyCount = active.filter((p) => p.ready).length;
  const totalCount = Math.max(target, active.length);
  const allReady = active.length > 0 && readyCount >= totalCount;
  return { readyCount, totalCount, joinedCount: active.length, allReady };
}

export function getMazeDifficultyTimeLimitMs(difficulty: MazeDifficulty): number {
  if (difficulty === 'easy') return 180_000;
  if (difficulty === 'hard') return 300_000;
  return 270_000;
}

export function sortMazeTournamentPlayers(
  players: MazeTournamentPlayerRow[],
): MazeTournamentPlayerRow[] {
  return [...players].sort((a, b) => {
    const rankGroup = (p: MazeTournamentPlayerRow) => {
      if (p.runStatus === 'FINISHED') {
        return p.clearTimeMs !== null && !p.timedOut ? 0 : 1;
      }
      if (p.runStatus === 'RACING') return 2;
      if (p.runStatus === 'STANDBY') return 3;
      return 4; // DQ
    };
    const ga = rankGroup(a);
    const gb = rankGroup(b);
    if (ga !== gb) return ga - gb;
    if (ga === 0) {
      const ta = a.clearTimeMs ?? a.elapsedMs;
      const tb = b.clearTimeMs ?? b.elapsedMs;
      if (ta !== tb) return ta - tb;
      if (a.wallBumps !== b.wallBumps) return a.wallBumps - b.wallBumps;
      return b.mappedPct - a.mappedPct;
    }
    if (ga === 1) {
      const da =
        typeof a.distanceToFinishM === 'number' && Number.isFinite(a.distanceToFinishM)
          ? a.distanceToFinishM
          : Number.POSITIVE_INFINITY;
      const db =
        typeof b.distanceToFinishM === 'number' && Number.isFinite(b.distanceToFinishM)
          ? b.distanceToFinishM
          : Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
      if (a.mappedPct !== b.mappedPct) return b.mappedPct - a.mappedPct;
      if (a.wallBumps !== b.wallBumps) return a.wallBumps - b.wallBumps;
      return a.name.localeCompare(b.name);
    }
    if (ga === 2) {
      const da =
        typeof a.distanceToFinishM === 'number' && Number.isFinite(a.distanceToFinishM)
          ? a.distanceToFinishM
          : Number.POSITIVE_INFINITY;
      const db =
        typeof b.distanceToFinishM === 'number' && Number.isFinite(b.distanceToFinishM)
          ? b.distanceToFinishM
          : Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
      if (a.mappedPct !== b.mappedPct) return b.mappedPct - a.mappedPct;
      if (a.wallBumps !== b.wallBumps) return a.wallBumps - b.wallBumps;
      return a.elapsedMs - b.elapsedMs;
    }
    if (ga === 3) {
      if (a.ready !== b.ready) return a.ready ? -1 : 1;
      return a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });
}

function parseSnapshotMapRaw(raw: string | null): Record<string, MazeTournamentSnapshot> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, MazeTournamentSnapshot>;
    }
  } catch {
    // corrupted JSON
  }
  return null;
}

function writeSnapshotMap(map: Record<string, MazeTournamentSnapshot>): void {
  const json = JSON.stringify(map);
  try {
    window.localStorage.setItem(MAZE_TOURNAMENT_STORAGE_KEY, json);
  } catch {
    // ignore storage quota errors on primary
  }
  try {
    window.localStorage.setItem(MAZE_TOURNAMENT_BACKUP_KEY, json);
  } catch {
    // ignore storage quota errors on backup
  }
}

function readSnapshotMap(): Record<string, MazeTournamentSnapshot> {
  try {
    const primary = parseSnapshotMapRaw(window.localStorage.getItem(MAZE_TOURNAMENT_STORAGE_KEY));
    if (primary) return primary;
    const backup = parseSnapshotMapRaw(window.localStorage.getItem(MAZE_TOURNAMENT_BACKUP_KEY));
    if (backup) {
      // Auto-heal primary key from backup after crash/corruption
      try {
        window.localStorage.setItem(MAZE_TOURNAMENT_STORAGE_KEY, JSON.stringify(backup));
      } catch {
        // ignore heal failure
      }
      return backup;
    }
    return {};
  } catch {
    return {};
  }
}

export function loadMazeTournamentSnapshot(tournamentId: string): MazeTournamentSnapshot | null {
  const key = sanitizeMazeTournamentId(tournamentId);
  const map = readSnapshotMap();
  const snap = map[key];
  return snap
    ? {
        ...snap,
        shortCode: getMazeTournamentShortCode(snap),
        visionMode: normalizeMazeVisionMode(snap.visionMode),
      }
    : null;
}

export function listMazeTournamentSnapshots(): MazeTournamentSnapshot[] {
  return Object.values(readSnapshotMap())
    .map((snap) => ({
      ...snap,
      shortCode: getMazeTournamentShortCode(snap),
      visionMode: normalizeMazeVisionMode(snap.visionMode),
    }))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

export function saveMazeTournamentSnapshot(snapshot: MazeTournamentSnapshot): void {
  try {
    const key = sanitizeMazeTournamentId(snapshot.tournamentId);
    const map = readSnapshotMap();
    map[key] = snapshot;
    writeSnapshotMap(map);
  } catch {
    // ignore storage quota errors
  }
}

export function deleteMazeTournamentSnapshot(tournamentId: string): void {
  const key = sanitizeMazeTournamentId(tournamentId);
  try {
    const map = readSnapshotMap();
    if (key in map) {
      delete map[key];
      writeSnapshotMap(map);
    }
  } catch {
    // ignore storage errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(MAZE_TOURNAMENT_CHANNEL);
      bc.postMessage({ kind: 'mz_tourn_deleted', tournamentId: key });
      bc.close();
    }
  } catch {
    // ignore channel errors
  }
}

export function pruneMazeTournamentSnapshots(validIds: Iterable<string>): void {
  try {
    const keep = new Set<string>();
    for (const id of validIds) keep.add(sanitizeMazeTournamentId(id));
    const map = readSnapshotMap();
    let changed = false;
    for (const key of Object.keys(map)) {
      if (!keep.has(sanitizeMazeTournamentId(key))) {
        delete map[key];
        changed = true;
      }
    }
    if (changed) {
      writeSnapshotMap(map);
    }
  } catch {
    // ignore storage errors
  }
}

export function isMazeTournamentMessage(v: unknown): v is MazeTournamentMessage {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    o.kind === 'mz_tourn_snapshot' ||
    o.kind === 'mz_tourn_discover' ||
    o.kind === 'mz_tourn_request_snapshot' ||
    o.kind === 'mz_tourn_join' ||
    o.kind === 'mz_tourn_ready' ||
    o.kind === 'mz_tourn_setup' ||
    o.kind === 'mz_tourn_progress' ||
    o.kind === 'mz_tourn_leave' ||
    o.kind === 'mz_tourn_notice' ||
    o.kind === 'mz_tourn_deleted'
  );
}

export interface MazeTournamentTransport {
  send(msg: MazeTournamentMessage): void;
  close(): void;
}

/**
 * Dual-transport sync for MazeBot tournaments:
 * 1) WebSocket relay (`/ws/room/MZ_TOURN_<ID>?role=host|guest`) for LAN / Cloudflare devices
 * 2) BroadcastChannel + localStorage event fallback for instant multi-tab sync
 */
export function connectMazeTournamentTransport(
  tournamentId: string,
  role: 'host' | 'guest',
  onMessage: (msg: MazeTournamentMessage) => void,
  onStatus?: (status: 'connecting' | 'online' | 'offline') => void,
): MazeTournamentTransport {
  const id = sanitizeMazeTournamentId(tournamentId);
  const shortCode = getMazeTournamentShortCode(id);
  const roomName = mazeTournamentChannelName(shortCode);
  let closed = false;
  let ws: WebSocket | null = null;
  let retryTimer: number | null = null;
  let retryAttempt = 0;

  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(MAZE_TOURNAMENT_CHANNEL);
      bc.onmessage = (ev) => {
        if (closed) return;
        const data: unknown = ev.data;
        if (isMazeTournamentMessage(data)) {
          if (data.kind === 'mz_tourn_discover') {
            if (role === 'host') onMessage(data);
            return;
          }
          const msgCode =
            data.kind === 'mz_tourn_snapshot'
              ? getMazeTournamentShortCode(data.snapshot)
              : getMazeTournamentShortCode(data.tournamentId);
          if (msgCode === shortCode) {
            onMessage(data);
          }
        }
      };
    }
  } catch {
    bc = null;
  }

  const onStorage = (e: StorageEvent) => {
    if (closed || e.key !== MAZE_TOURNAMENT_STORAGE_KEY) return;
    const snap =
      loadMazeTournamentSnapshot(id) ??
      listMazeTournamentSnapshots().find((s) => getMazeTournamentShortCode(s) === shortCode) ??
      null;
    if (snap) onMessage({ kind: 'mz_tourn_snapshot', snapshot: snap });
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  const sendOverWs = (msg: MazeTournamentMessage) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      // Cloudflare GameRoomDO & local-lan-relay require host broadcasts to wrap
      // payloads in `{ _broadcast: 'all', pkt }`; clients send raw JSON which
      // the relay wraps as `{ _from, pkt }` for the host.
      const wire = role === 'host' ? { _broadcast: 'all', pkt: msg } : msg;
      ws.send(JSON.stringify(wire));
    } catch {
      // ignore send errors
    }
  };

  const openWs = () => {
    if (closed || typeof WebSocket === 'undefined') return;
    onStatus?.('connecting');
    try {
      const wsRole = role === 'host' ? 'host' : 'client';
      const sock = new WebSocket(`${getActiveRelayWsBase()}/ws/room/${roomName}?role=${wsRole}`);
      ws = sock;
      sock.onopen = () => {
        if (closed || ws !== sock) {
          sock.close();
          return;
        }
        retryAttempt = 0;
        onStatus?.('online');
        if (role === 'guest') {
          sendOverWs({ kind: 'mz_tourn_request_snapshot', tournamentId: id });
        }
      };
      sock.onmessage = (ev) => {
        if (closed || typeof ev.data !== 'string') return;
        try {
          const parsed = JSON.parse(ev.data) as Record<string, unknown> | null;
          if (!parsed || typeof parsed !== 'object') return;
          // Handle relay lifecycle events for instant sync when host/guest arrives
          if (parsed._event === 'client_open' && role === 'host') {
            onMessage({ kind: 'mz_tourn_request_snapshot', tournamentId: id });
            return;
          }
          if (parsed._event === 'host_online' && role === 'guest') {
            sendOverWs({ kind: 'mz_tourn_request_snapshot', tournamentId: id });
            return;
          }
          const inner =
            'pkt' in parsed && parsed.pkt !== undefined
              ? parsed.pkt
              : 'payload' in parsed && parsed.payload !== undefined
                ? parsed.payload
                : parsed;
          if (isMazeTournamentMessage(inner)) {
            onMessage(inner);
          }
        } catch {
          // ignore malformed messages
        }
      };
      sock.onclose = () => {
        if (closed || ws !== sock) return;
        ws = null;
        onStatus?.('offline');
        const delay = Math.min(8000, 1000 * Math.pow(1.6, retryAttempt++));
        retryTimer = window.setTimeout(openWs, delay);
      };
      sock.onerror = () => {
        // onclose handles retry cleanly
      };
    } catch {
      onStatus?.('offline');
    }
  };
  openWs();

  return {
    send(msg) {
      if (closed) return;
      if (msg.kind === 'mz_tourn_snapshot') {
        saveMazeTournamentSnapshot(msg.snapshot);
      }
      try {
        bc?.postMessage(msg);
      } catch {
        // ignore channel closed errors
      }
      sendOverWs(msg);
    },
    close() {
      closed = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
      try {
        bc?.close();
      } catch {
        // ignore
      }
      bc = null;
      if (ws) {
        const sock = ws;
        ws = null;
        sock.onclose = null;
        sock.close();
      }
    },
  };
}
