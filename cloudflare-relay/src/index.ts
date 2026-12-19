import { DurableObject } from "cloudflare:workers";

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
  role: "host" | "client";
  clientId: string;
  isSpectator?: boolean;
}

interface HubAttachment {
  role: "host" | "client" | "queue";
  clientId: string;
  playerName?: string;
  bodyColor?: string;
  armColor?: string;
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
    const role = url.searchParams.get("role") === "host" ? "host" : "client";
    const isSpectator = url.searchParams.get("spectator") === "1";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // If a new host takes over this room code, close any stale previous host socket
    if (role === "host") {
      for (const ws of this.ctx.getWebSockets("host")) {
        try {
          ws.close(1000, "host_replaced");
        } catch {
          // ignore
        }
      }
      const attachment: RoomAttachment = { role: "host", clientId: "host" };
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment(attachment);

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
    if (att.role === "host") {
      const msg = JSON.stringify({ _event: "host_offline" });
      for (const c of this.ctx.getWebSockets("client")) {
        try {
          c.send(msg);
        } catch {
          // ignore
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
      for (const ws of this.ctx.getWebSockets("host")) {
        try {
          ws.close(1000, "hub_host_replaced");
        } catch {
          // ignore
        }
      }
      const att: HubAttachment = { role: "host", clientId: "host" };
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment(att);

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
        const updated: HubAttachment = {
          ...att,
          playerName: cleanName,
          bodyColor: typeof pkt.bodyColor === "string" ? pkt.bodyColor : "#F05A1A",
          armColor: typeof pkt.armColor === "string" ? pkt.armColor : "#F05A1A",
          joinedAt: att.joinedAt ?? Date.now(),
          matched: false,
        };
        ws.serializeAttachment(updated);
        this.tryMatchQueue();
      }
      return;
    }

    if (att.role === "host") {
      // Host broadcasts mgmt_state to all connected PC Tournament Portals & persists latest snapshot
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
    while (waiting.length >= 2) {
      const a = waiting.shift()!;
      const b = waiting.shift()!;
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
