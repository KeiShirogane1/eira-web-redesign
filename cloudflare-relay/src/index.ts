import { DurableObject } from "cloudflare:workers";
import {
  createInitialMatchState,
  DEFAULT_SPEED_LEVEL,
  resetFullMatch,
  setRobotColors,
  startCountdownInPlace,
  stepMatchPhysics,
} from "../../landing-page/src/soccer-arena/physics";
import type {
  DriveInput,
  MatchState,
} from "../../landing-page/src/soccer-arena/types";

export interface Env {
  GAME_ROOM: DurableObjectNamespace<GameRoomDO>;
  MGMT_HUB: DurableObjectNamespace<MgmtHubDO>;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Upgrade",
};

interface RoomAttachment {
  role: "host" | "client" | "auth1v1";
  clientId: string;
  isSpectator?: boolean;
  side?: "home" | "away";
}

interface HubAttachment {
  role: "host" | "client" | "queue";
  clientId: string;
  playerName?: string;
  bodyColor?: string;
  armColor?: string;
  region?: "SEA" | "US" | "EU";
  joinedAt?: number;
  matched?: boolean;
}

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateQueueRoomCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < 4; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return out;
}

/**
 * Isolated per-room Durable Object using WebSocket Hibernation.
 * Each Match Room (roomCode) runs on its own DO instance so 20-100+ players/rooms
 * scale horizontally with zero cross-room contention.
 */
export class GameRoomDO extends DurableObject<Env> {
  private nextClientSeq = 1;

  // Authoritative 1v1 simulation state (activated only when ?auth=1v1)
  private authMatch: MatchState | null = null;
  private authRoomCode = "";
  private authTeamNames: { home: string; away: string } = { home: "HOME", away: "AWAY" };
  private authInputs: { p1: DriveInput; p2: DriveInput } = {
    p1: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, controlMode: "car" },
    p2: { throttle: 0, turn: 0, speedLevel: DEFAULT_SPEED_LEVEL, controlMode: "car" },
  };
  private authReady: { p1: boolean; p2: boolean } = { p1: false, p2: false };
  private authConnected: { home: boolean; away: boolean } = { home: false, away: false };
  private authFlipped: { p1: boolean; p2: boolean } = { p1: false, p2: false };
  private authChase: { p1: boolean; p2: boolean } = { p1: false, p2: false };
  private authReadyDeadline: number | null = null;
  private authLastReadyBroadcastSec = -1;
  private authDisconnectedAt: { home: number | null; away: number | null } = {
    home: null,
    away: null,
  };
  private authLastReconnectBroadcastSec: { home: number; away: number } = { home: -1, away: -1 };
  private authGameOverAt: number | null = null;
  private authLastTickAt = 0;
  private authLoop: ReturnType<typeof setInterval> | null = null;

  private ensureAuthLoop(): void {
    if (this.authLoop !== null) return;
    this.authLastTickAt = Date.now();
    this.authLoop = setInterval(() => this.stepAuthTick(), 16);
  }

  private stopAuthLoop(): void {
    if (this.authLoop !== null) {
      clearInterval(this.authLoop);
      this.authLoop = null;
    }
  }

  private broadcastAuth(pkt: unknown): void {
    const raw = JSON.stringify(pkt);
    for (const ws of this.ctx.getWebSockets("auth1v1")) {
      try {
        if ((ws.bufferedAmount ?? 0) > 16_384) continue;
        ws.send(raw);
      } catch {
        // ignore
      }
    }
  }

  private buildAuthFrame(): unknown {
    const m = this.authMatch;
    if (!m) return null;
    const p1Conn = this.authConnected.home;
    const p2Conn = this.authConnected.away;
    return {
      roomCode: this.authRoomCode,
      mode: m.mode,
      phase: m.phase,
      scoreHome: m.scoreHome,
      scoreAway: m.scoreAway,
      matchTimeRemaining: m.matchTimeRemaining,
      overtime: m.overtime,
      connectedCount: (p1Conn ? 1 : 0) + (p2Conn ? 1 : 0),
      readyCount: (this.authReady.p1 ? 1 : 0) + (this.authReady.p2 ? 1 : 0),
      maxSlots: 2,
      targetScore: m.targetScore,
      teamNames: { ...this.authTeamNames },
      arenaBackdrop: m.arenaBackdrop,
      lastScorer: m.lastScorer,
      goalBannerTimer: m.goalBannerTimer,
      countdownTimer: m.countdownTimer,
      startFlashTimer: m.startFlashTimer,
      deadlockCount: m.deadlockCount,
      idleCountdown: m.idleCountdown,
      ball: {
        x: m.ball.x,
        z: m.ball.z,
        vx: m.ball.vx,
        vz: m.ball.vz,
      },
      robots: m.robots
        .filter((r) => !r.hidden)
        .map((r) => ({
          slot: r.slot,
          team: r.team,
          color: r.color,
          armColor: r.armColor,
          playerName: r.playerName,
          x: r.x,
          z: r.z,
          heading: r.heading,
          wheelAngleLeft: r.wheelAngleLeft,
          wheelAngleRight: r.wheelAngleRight,
          boostEnergy: r.boostEnergy,
          isBoosting: r.isBoosting,
          isReady: r.slot === "p1" ? this.authReady.p1 : this.authReady.p2,
          broken: r.broken,
          repairProgress: r.repairProgress,
        })),
    };
  }

  private stepAuthTick(): void {
    const sockets = this.ctx.getWebSockets("auth1v1");
    if (sockets.length === 0 || !this.authMatch) {
      this.stopAuthLoop();
      return;
    }

    const now = Date.now();
    const dt = Math.min(Math.max((now - this.authLastTickAt) / 1000, 0.004), 0.05);
    this.authLastTickAt = now;

    const m = this.authMatch;
    stepMatchPhysics(
      m,
      this.authInputs.p1,
      this.authInputs.p2,
      dt,
      { p1: this.authInputs.p1, p2: this.authInputs.p2 },
      {
        allowUnconnectedCpuFallback: false,
        chaseSlots: this.authChase,
        flippedOverheadSlots: this.authFlipped,
      },
    );

    if (m.robots[0]) m.robots[0].isReady = this.authReady.p1;
    if (m.robots[1]) m.robots[1].isReady = this.authReady.p2;

    // 20-second Ready timeout check when both players connected in READY
    if (m.phase === "READY" && this.authConnected.home && this.authConnected.away) {
      if (this.authReadyDeadline === null) {
        this.authReadyDeadline = now + 20_000;
        this.authLastReadyBroadcastSec = -1;
      }
      const secsLeft = Math.max(0, Math.ceil((this.authReadyDeadline - now) / 1000));
      if (secsLeft !== this.authLastReadyBroadcastSec) {
        this.authLastReadyBroadcastSec = secsLeft;
        this.broadcastAuth({ kind: "ready_countdown", secondsLeft: secsLeft });
      }
      if (now >= this.authReadyDeadline) {
        this.authReadyDeadline = null;
        this.broadcastAuth({ kind: "ready_timeout" });
      }
    } else {
      this.authReadyDeadline = null;
      this.authLastReadyBroadcastSec = -1;
    }

    // 120-second Reconnect grace period if a player disconnects mid-match (other player never freezes, and returning players are never falsely forfeited!)
    if (m.phase !== "GAME_OVER" && m.phase !== "READY") {
      for (const side of ["home", "away"] as const) {
        const discAt = this.authDisconnectedAt[side];
        if (discAt !== null) {
          const secsLeft = Math.max(0, Math.ceil((discAt + 120_000 - now) / 1000));
          if (secsLeft !== this.authLastReconnectBroadcastSec[side]) {
            this.authLastReconnectBroadcastSec[side] = secsLeft;
            this.broadcastAuth({ kind: "opponent_reconnecting", side, secondsLeft: secsLeft });
          }
          if (now >= discAt + 120_000) {
            this.authDisconnectedAt[side] = null;
            this.broadcastAuth({ kind: "opponent_forfeit", side });
          }
        }
      }
    }

    if (m.phase === "GAME_OVER") {
      if (this.authGameOverAt === null) this.authGameOverAt = now;
      if (now - this.authGameOverAt > 30_000) {
        this.stopAuthLoop();
      }
    } else {
      this.authGameOverAt = null;
    }

    const frame = this.buildAuthFrame();
    if (frame) {
      this.broadcastAuth({ kind: "auth_frame", frame });
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      const sockets = this.ctx.getWebSockets();
      return Response.json(
        {
          ok: true,
          connections: sockets.length,
        },
        { headers: CORS_HEADERS },
      );
    }

    const url = new URL(request.url);
    const authMode = url.searchParams.get("auth");
    if (authMode === "1v1") {
      const side = url.searchParams.get("side") === "away" ? "away" : "home";
      const pathMatch = url.pathname.match(/\/ws\/room\/([A-Za-z0-9_-]{2,32})$/);
      if (pathMatch) {
        this.authRoomCode = pathMatch[1].toUpperCase();
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      const clientId = `auth_${side}_${Date.now().toString(36)}_${this.nextClientSeq++}`;
      const attachment: RoomAttachment = { role: "auth1v1", clientId, side };
      this.ctx.acceptWebSocket(server, ["auth1v1", `auth_${side}`, clientId]);
      server.serializeAttachment(attachment);

      this.authConnected[side] = true;
      this.authDisconnectedAt[side] = null;
      this.authLastReconnectBroadcastSec[side] = -1;
      if (!this.authMatch) {
        this.authMatch = createInitialMatchState("2p-1v1");
      }
      this.ensureAuthLoop();
      this.broadcastAuth({ kind: "opponent_reconnected", side });
      const frame = this.buildAuthFrame();
      if (frame) {
        try {
          server.send(JSON.stringify({ kind: "auth_frame", frame }));
        } catch {
          // ignore
        }
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    const role = url.searchParams.get("role") === "host" ? "host" : "client";
    const isSpectator = url.searchParams.get("spectator") === "1";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // If a new host takes over this room code, accept the new host BEFORE closing stale previous host sockets
    // so handleDisconnect(oldWs) sees remainingHosts.length > 0 and never emits a spurious host_offline!
    if (role === "host") {
      const previousHosts = this.ctx.getWebSockets("host");
      const attachment: RoomAttachment = { role: "host", clientId: "host" };
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment(attachment);
      for (const oldWs of previousHosts) {
        try {
          oldWs.close(1000, "host_replaced");
        } catch {
          // ignore
        }
      }

      // Advertise zero-parse binary frame relay support to the host
      try {
        server.send(JSON.stringify({ _event: "relay_caps", binary: true }));
      } catch {
        // ignore
      }

      // Notify all already-connected clients that the host is online
      const notice = JSON.stringify({ _event: "host_online" });
      for (const c of this.ctx.getWebSockets("client")) {
        try {
          c.send(notice);
        } catch {
          // ignore
        }
      }
      // Also notify host about any waiting clients
      for (const c of this.ctx.getWebSockets("client")) {
        const att = c.deserializeAttachment() as RoomAttachment | null;
        if (att?.clientId) {
          try {
            server.send(JSON.stringify({ _event: "client_open", clientId: att.clientId }));
          } catch {
            // ignore
          }
        }
      }
    } else {
      const clientId = `c_${Date.now().toString(36)}_${this.nextClientSeq++}`;
      const tags = isSpectator ? ["client", "spectator", clientId] : ["client", "player", clientId];
      const attachment: RoomAttachment = { role: "client", clientId, isSpectator };
      this.ctx.acceptWebSocket(server, tags);
      server.serializeAttachment(attachment);

      const hosts = this.ctx.getWebSockets("host");
      if (hosts.length > 0) {
        try {
          server.send(JSON.stringify({ _event: "host_online", clientId }));
        } catch {
          // ignore
        }
        const openMsg = JSON.stringify({ _event: "client_open", clientId });
        for (const h of hosts) {
          try {
            h.send(openMsg);
          } catch {
            // ignore
          }
        }
      } else {
        try {
          server.send(JSON.stringify({ _event: "host_offline", clientId }));
        } catch {
          // ignore
        }
      }
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as RoomAttachment | null;
    if (!att) return;

    // Zero-parse binary ArrayBuffer fan-out (Host -> Relay -> Spectators/Players with zero JSON overhead!)
    if (message instanceof ArrayBuffer) {
      if (att.role !== "host" || message.byteLength < 3) return;
      const header = new Uint8Array(message, 0, 2);
      if (header[0] !== 0xe5) return;
      const targetCode = header[1];
      const tag =
        targetCode === 1 ? "spectator" : targetCode === 2 ? "player" : "client";
      const payload = message.slice(2);
      for (const target of this.ctx.getWebSockets(tag)) {
        try {
          target.send(payload);
        } catch {
          // ignore
        }
      }
      return;
    }

    if (typeof message !== "string") return;

    if (att.role === "auth1v1") {
      let pkt: {
        kind?: string;
        t?: number;
        homeName?: string;
        awayName?: string;
        homeBodyColor?: string;
        homeArmColor?: string;
        awayBodyColor?: string;
        awayArmColor?: string;
        throttle?: number;
        turn?: number;
        speedLevel?: number;
        controlMode?: "arcade" | "car";
        ready?: boolean;
        flippedOverhead?: boolean;
        cameraMode?: "overhead" | "top" | "chase";
        playerName?: string;
        bodyColor?: string;
        armColor?: string;
      };
      try {
        pkt = JSON.parse(message);
      } catch {
        return;
      }

      if (pkt.kind === "ping") {
        try {
          ws.send(JSON.stringify({ kind: "pong", t: pkt.t ?? Date.now() }));
        } catch {
          // ignore
        }
        return;
      }

      const side = att.side === "away" ? "away" : "home";
      const slotKey = side === "away" ? "p2" : "p1";

      if (!this.authMatch) {
        this.authMatch = createInitialMatchState("2p-1v1");
      }
      const m = this.authMatch;

      if (pkt.kind === "init") {
        if (typeof pkt.homeName === "string" && pkt.homeName.trim()) {
          this.authTeamNames.home = pkt.homeName.trim().toUpperCase().slice(0, 12);
        }
        if (typeof pkt.awayName === "string" && pkt.awayName.trim()) {
          this.authTeamNames.away = pkt.awayName.trim().toUpperCase().slice(0, 12);
        }
        setRobotColors(
          m,
          "p1",
          pkt.homeBodyColor || "#F05A1A",
          pkt.homeArmColor || "#F05A1A",
          this.authTeamNames.home,
        );
        setRobotColors(
          m,
          "p2",
          pkt.awayBodyColor || "#38BDF8",
          pkt.awayArmColor || "#38BDF8",
          this.authTeamNames.away,
        );
        this.ensureAuthLoop();
        return;
      }

      if (pkt.kind === "drive") {
        this.authInputs[slotKey] = {
          throttle: typeof pkt.throttle === "number" ? pkt.throttle : 0,
          turn: typeof pkt.turn === "number" ? pkt.turn : 0,
          speedLevel: typeof pkt.speedLevel === "number" ? pkt.speedLevel : DEFAULT_SPEED_LEVEL,
          controlMode: pkt.controlMode === "arcade" ? "arcade" : "car",
        };
        return;
      }

      if (pkt.kind === "view") {
        this.authFlipped[slotKey] = Boolean(pkt.flippedOverhead);
        this.authChase[slotKey] = pkt.cameraMode === "chase";
        return;
      }

      if (pkt.kind === "profile") {
        const cleanName =
          typeof pkt.playerName === "string" && pkt.playerName.trim()
            ? pkt.playerName.trim().toUpperCase().slice(0, 12)
            : this.authTeamNames[side];
        this.authTeamNames[side] = cleanName;
        setRobotColors(
          m,
          slotKey,
          pkt.bodyColor || (side === "home" ? "#F05A1A" : "#38BDF8"),
          pkt.armColor || (side === "home" ? "#F05A1A" : "#38BDF8"),
          cleanName,
        );
        return;
      }

      if (pkt.kind === "ready") {
        this.authReady[slotKey] = Boolean(pkt.ready);
        if (m.robots[slotKey === "p1" ? 0 : 1]) {
          m.robots[slotKey === "p1" ? 0 : 1].isReady = this.authReady[slotKey];
        }
        if (m.phase === "READY" && this.authReady.p1 && this.authReady.p2) {
          this.authReadyDeadline = null;
          startCountdownInPlace(m);
        }
        return;
      }

      if (pkt.kind === "rematch") {
        resetFullMatch(m);
        this.authReady = { p1: false, p2: false };
        startCountdownInPlace(m);
        this.ensureAuthLoop();
        return;
      }
      return;
    }

    if (att.role === "client") {
      // Forward client packet directly to the room's host in 1 hop
      const hosts = this.ctx.getWebSockets("host");
      if (hosts.length === 0) return;
      const wrapped = `{"_from":"${att.clientId}","pkt":${message}}`;
      for (const h of hosts) {
        try {
          h.send(wrapped);
        } catch {
          // ignore
        }
      }
      return;
    }

    // Host message: either targeted (`_to`), fan-out broadcast (`_broadcast`), or kick (`_close`)
    let parsed: {
      _to?: string;
      _broadcast?: "all" | "spectators" | "players";
      _close?: string;
      pkt?: unknown;
    };
    try {
      parsed = JSON.parse(message);
    } catch {
      return;
    }

    if (parsed._close) {
      for (const target of this.ctx.getWebSockets(parsed._close)) {
        try {
          target.close(1000, "closed_by_host");
        } catch {
          // ignore
        }
      }
      return;
    }

    if (parsed.pkt === undefined) return;
    const out = JSON.stringify(parsed.pkt);

    if (parsed._to) {
      for (const target of this.ctx.getWebSockets(parsed._to)) {
        try {
          target.send(out);
        } catch {
          // ignore
        }
      }
      return;
    }

    if (parsed._broadcast) {
      const tag =
        parsed._broadcast === "spectators"
          ? "spectator"
          : parsed._broadcast === "players"
            ? "player"
            : "client";
      for (const target of this.ctx.getWebSockets(tag)) {
        try {
          target.send(out);
        } catch {
          // ignore
        }
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  private handleDisconnect(ws: WebSocket): void {
    const att = ws.deserializeAttachment() as RoomAttachment | null;
    if (!att) return;
    if (att.role === "auth1v1") {
      const side = att.side === "away" ? "away" : "home";
      const remainingSameSide = this.ctx.getWebSockets(`auth_${side}`).filter((s) => s !== ws);
      if (remainingSameSide.length === 0) {
        this.authConnected[side] = false;
        this.authInputs[side === "away" ? "p2" : "p1"] = {
          throttle: 0,
          turn: 0,
          speedLevel: DEFAULT_SPEED_LEVEL,
          controlMode: "car",
        };
        if (this.authMatch && this.authMatch.phase !== "GAME_OVER" && this.authMatch.phase !== "READY") {
          this.authDisconnectedAt[side] = Date.now();
          this.authLastReconnectBroadcastSec[side] = -1;
        }
      }
      if (this.ctx.getWebSockets("auth1v1").filter((s) => s !== ws).length === 0) {
        this.stopAuthLoop();
      }
      return;
    }
    if (att.role === "host") {
      const remainingHosts = this.ctx.getWebSockets("host").filter((s) => s !== ws);
      if (remainingHosts.length === 0) {
        const msg = JSON.stringify({ _event: "host_offline" });
        for (const c of this.ctx.getWebSockets("client")) {
          try {
            c.send(msg);
          } catch {
            // ignore
          }
        }
      }
    } else {
      const msg = JSON.stringify({ _event: "client_closed", clientId: att.clientId });
      for (const h of this.ctx.getWebSockets("host")) {
        try {
          h.send(msg);
        } catch {
          // ignore
        }
      }
    }
  }
}

/**
 * Single Tournament Management Hub Durable Object.
 * Connects Management (?view=management) and all PC Tournament Portals (soccer.html)
 * over low-latency edge WebSockets with zero PeerJS NAT issues.
 */
export class MgmtHubDO extends DurableObject<Env> {
  private nextClientSeq = 1;
  private latestStateJson: string | null = null;
  private liveRooms = new Map<string, { entry: Record<string, unknown>; expiresAt: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS hub_kv (
          k TEXT PRIMARY KEY,
          v TEXT NOT NULL
        )
      `);
      const row = this.ctx.storage.sql
        .exec<{ v: string }>("SELECT v FROM hub_kv WHERE k = 'latest_state'")
        .toArray()[0];
      if (row?.v) {
        this.latestStateJson = row.v;
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/api/live-rooms" || path.startsWith("/api/live-rooms/")) {
      const now = Date.now();
      for (const [code, item] of this.liveRooms.entries()) {
        if (now > item.expiresAt) {
          this.liveRooms.delete(code);
        }
      }

      if (request.method === "GET" && path === "/api/live-rooms") {
        return Response.json(
          { rooms: Array.from(this.liveRooms.values()).map((v) => v.entry) },
          { headers: CORS_HEADERS },
        );
      }

      if (request.method === "POST" && path === "/api/live-rooms") {
        try {
          const body = (await request.json()) as Record<string, unknown>;
          const rawCode = typeof body?.roomCode === "string" ? body.roomCode : "";
          const roomCode = rawCode.trim().toUpperCase();
          if (/^[A-Z0-9_-]{4,16}$/.test(roomCode)) {
            if (!this.liveRooms.has(roomCode) && this.liveRooms.size >= 200) {
              const oldestKey = this.liveRooms.keys().next().value;
              if (oldestKey) this.liveRooms.delete(oldestKey);
            }
            this.liveRooms.set(roomCode, {
              entry: { ...body, roomCode, updatedAt: now },
              expiresAt: now + 25_000,
            });
          }
          return Response.json({ ok: true }, { headers: CORS_HEADERS });
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400, headers: CORS_HEADERS });
        }
      }

      if (request.method === "DELETE" && path.startsWith("/api/live-rooms/")) {
        const rawCode = decodeURIComponent(path.slice("/api/live-rooms/".length));
        const roomCode = rawCode.trim().toUpperCase();
        if (roomCode) {
          this.liveRooms.delete(roomCode);
        }
        return Response.json({ ok: true }, { headers: CORS_HEADERS });
      }

      return Response.json({ ok: false, error: "Method not allowed" }, { status: 405, headers: CORS_HEADERS });
    }

    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return Response.json(
        {
          ok: true,
          hosts: this.ctx.getWebSockets("host").length,
          clients: this.ctx.getWebSockets("client").length,
        },
        { headers: CORS_HEADERS },
      );
    }

    const isQueue = url.searchParams.get("queue") === "1";
    const role = url.searchParams.get("role") === "host" ? "host" : "client";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    if (isQueue) {
      const clientId = `q_${Date.now().toString(36)}_${this.nextClientSeq++}`;
      const att: HubAttachment = {
        role: "queue",
        clientId,
        joinedAt: Date.now(),
        matched: false,
      };
      this.ctx.acceptWebSocket(server, ["queue", clientId]);
      server.serializeAttachment(att);
      this.broadcastQueueStatus();
      return new Response(null, { status: 101, webSocket: client });
    }

    if (role === "host") {
      // Allow multiple Management devices (PC + phone/tablet) to stay open as co-hosts simultaneously!
      const hostId = `hh_${Date.now().toString(36)}_${this.nextClientSeq++}`;
      const att: HubAttachment = { role: "host", clientId: hostId };
      this.ctx.acceptWebSocket(server, ["host", hostId]);
      server.serializeAttachment(att);

      // Immediately hydrate the newly connected Management device with the persisted tournament snapshot
      if (this.latestStateJson) {
        try {
          server.send(this.latestStateJson);
        } catch {
          // ignore
        }
      }

      const notice = JSON.stringify({ kind: "hub_host_online" });
      for (const c of this.ctx.getWebSockets("client")) {
        try {
          c.send(notice);
        } catch {
          // ignore
        }
      }
    } else {
      const clientId = `hc_${Date.now().toString(36)}_${this.nextClientSeq++}`;
      const att: HubAttachment = { role: "client", clientId };
      this.ctx.acceptWebSocket(server, ["client", clientId]);
      server.serializeAttachment(att);

      if (this.latestStateJson) {
        try {
          server.send(this.latestStateJson);
        } catch {
          // ignore
        }
      }
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    const att = ws.deserializeAttachment() as HubAttachment | null;
    if (!att) return;

    if (att.role === "queue") {
      let pkt: {
        kind?: string;
        playerName?: string;
        bodyColor?: string;
        armColor?: string;
        region?: string;
      };
      try {
        pkt = JSON.parse(message);
      } catch {
        return;
      }
      if (pkt.kind === "ping") {
        try {
          ws.send(JSON.stringify({ kind: "pong" }));
        } catch {
          // ignore
        }
        return;
      }
      if (pkt.kind === "queue_join" && !att.matched) {
        const cleanName =
          (typeof pkt.playerName === "string" ? pkt.playerName : "")
            .trim()
            .toUpperCase()
            .slice(0, 12) || "PLAYER";
        const cleanRegion: "SEA" | "US" | "EU" =
          pkt.region === "US" || pkt.region === "EU" ? pkt.region : "SEA";
        const updated: HubAttachment = {
          ...att,
          playerName: cleanName,
          bodyColor: typeof pkt.bodyColor === "string" ? pkt.bodyColor : "#F05A1A",
          armColor: typeof pkt.armColor === "string" ? pkt.armColor : "#F05A1A",
          region: cleanRegion,
          joinedAt: att.joinedAt ?? Date.now(),
          matched: false,
        };
        ws.serializeAttachment(updated);
        this.tryMatchQueue();
      }
      return;
    }

    if (att.role === "host") {
      // Host broadcasts mgmt_state to all connected PC Tournament Portals & co-host Management devices, and persists latest snapshot
      this.latestStateJson = message;
      try {
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO hub_kv (k, v) VALUES ('latest_state', ?)",
          message,
        );
      } catch {
        // ignore storage errors on oversized payloads
      }
      for (const c of this.ctx.getWebSockets("client")) {
        try {
          c.send(message);
        } catch {
          // ignore
        }
      }
      for (const h of this.ctx.getWebSockets("host")) {
        if (h === ws) continue;
        try {
          h.send(message);
        } catch {
          // ignore
        }
      }
      return;
    }

    // Client sends ManagementHubCommand directly to Management host
    for (const h of this.ctx.getWebSockets("host")) {
      try {
        h.send(message);
      } catch {
        // ignore
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as HubAttachment | null;
    if (att?.role === "queue") {
      this.broadcastQueueStatus(ws);
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as HubAttachment | null;
    if (att?.role === "queue") {
      this.broadcastQueueStatus(ws);
    }
  }

  private getWaitingQueueSockets(exclude?: WebSocket): Array<{ ws: WebSocket; att: HubAttachment }> {
    const waiting: Array<{ ws: WebSocket; att: HubAttachment }> = [];
    for (const sock of this.ctx.getWebSockets("queue")) {
      if (sock === exclude) continue;
      const att = sock.deserializeAttachment() as HubAttachment | null;
      if (att && att.role === "queue" && !att.matched && att.playerName) {
        waiting.push({ ws: sock, att });
      }
    }
    waiting.sort((a, b) => (a.att.joinedAt ?? 0) - (b.att.joinedAt ?? 0));
    return waiting;
  }

  private broadcastQueueStatus(exclude?: WebSocket): void {
    const waiting = this.getWaitingQueueSockets(exclude);
    const payload = JSON.stringify({ kind: "queue_status", waitingCount: waiting.length });
    for (const item of waiting) {
      try {
        item.ws.send(payload);
      } catch {
        // ignore
      }
    }
  }

  private tryMatchQueue(): void {
    const waiting = this.getWaitingQueueSockets();
    const now = Date.now();
    const pairMatches = (
      a: { ws: WebSocket; att: HubAttachment },
      b: { ws: WebSocket; att: HubAttachment },
    ) => {
      const roomCode = generateQueueRoomCode();
      const homeName = a.att.playerName || "PLAYER 1";
      const awayName =
        b.att.playerName && b.att.playerName !== homeName
          ? b.att.playerName
          : b.att.playerName
            ? `${b.att.playerName.slice(0, 10)} 2`
            : "PLAYER 2";

      a.ws.serializeAttachment({ ...a.att, matched: true });
      b.ws.serializeAttachment({ ...b.att, matched: true });

      const base = {
        kind: "match_found",
        roomCode,
        homeName,
        awayName,
        homeBodyColor: a.att.bodyColor || "#F05A1A",
        homeArmColor: a.att.armColor || "#F05A1A",
        awayBodyColor: b.att.bodyColor || "#38BDF8",
        awayArmColor: b.att.armColor || "#38BDF8",
      };

      try {
        a.ws.send(JSON.stringify({ ...base, role: "host", side: "home" }));
      } catch {
        // ignore
      }
      try {
        b.ws.send(JSON.stringify({ ...base, role: "guest", side: "away" }));
      } catch {
        // ignore
      }
    };

    while (waiting.length >= 2) {
      const a = waiting.shift()!;
      const regA = a.att.region ?? "SEA";
      let partnerIdx = waiting.findIndex((item) => (item.att.region ?? "SEA") === regA);
      if (partnerIdx === -1 && now - (a.att.joinedAt ?? now) >= 12_000) {
        partnerIdx = 0;
      }
      if (partnerIdx === -1) {
        // Wait briefly for a same-region match before cross-region fallback
        continue;
      }
      const [b] = waiting.splice(partnerIdx, 1);
      pairMatches(a, b);
    }
    this.broadcastQueueStatus();
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/" || path === "/health") {
      return Response.json(
        {
          ok: true,
          service: "erovoutika-soccer-relay",
          edge: "cloudflare-durable-objects",
        },
        { headers: CORS_HEADERS },
      );
    }

    if (path === "/api/live-rooms" || path.startsWith("/api/live-rooms/")) {
      const stub = env.MGMT_HUB.getByName("__live_rooms__");
      return stub.fetch(request);
    }

    // /ws/room/<ROOM_CODE>
    const roomMatch = path.match(/^\/ws\/room\/([A-Za-z0-9_-]{2,32})$/);
    if (roomMatch) {
      const roomCode = roomMatch[1].toUpperCase();
      const stub = env.GAME_ROOM.getByName(roomCode);
      return stub.fetch(request);
    }

    // /ws/queue -> Global Online 1v1 Matchmaking Queue
    if (path === "/ws/queue") {
      const qUrl = new URL(request.url);
      qUrl.searchParams.set("queue", "1");
      const stub = env.MGMT_HUB.getByName("__global_queue__");
      return stub.fetch(new Request(qUrl.toString(), request));
    }

    // /ws/hub/<HUB_ID>
    const hubMatch = path.match(/^\/ws\/hub\/([A-Za-z0-9_-]{2,64})$/);
    if (hubMatch) {
      const hubId = hubMatch[1].toLowerCase();
      const stub = env.MGMT_HUB.getByName(hubId);
      return stub.fetch(request);
    }

    return Response.json({ ok: false, error: "Not found" }, { status: 404, headers: CORS_HEADERS });
  },
};
