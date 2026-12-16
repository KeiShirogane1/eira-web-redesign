import { DurableObject } from "cloudflare:workers";

export interface Env {
  GAME_ROOM: DurableObjectNamespace<GameRoomDO>;
  MGMT_HUB: DurableObjectNamespace<MgmtHubDO>;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Upgrade",
};

interface RoomAttachment {
  role: "host" | "client";
  clientId: string;
  isSpectator?: boolean;
}

interface HubAttachment {
  role: "host" | "client";
  clientId: string;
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
    if (typeof message !== "string") return;
    const att = ws.deserializeAttachment() as RoomAttachment | null;
    if (!att) return;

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

    const url = new URL(request.url);
    const role = url.searchParams.get("role") === "host" ? "host" : "client";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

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

    // /ws/room/<ROOM_CODE>
    const roomMatch = path.match(/^\/ws\/room\/([A-Za-z0-9_-]{2,32})$/);
    if (roomMatch) {
      const roomCode = roomMatch[1].toUpperCase();
      const stub = env.GAME_ROOM.getByName(roomCode);
      return stub.fetch(request);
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
