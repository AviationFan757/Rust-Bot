import type { ChatMessage, Clan, DeviceKind, DeviceState, GameTime, MapInfo, RelayBatch, ServerInfo, Team } from "../shared/events.ts";

/** Chrome can slow a background tab's timers to once a minute, so allow for a missed beat. */
export const STALE_AFTER_MS = 150_000;
const CHAT_LIMIT = 200;

export interface Device { entityId: number; kind?: DeviceKind; state: DeviceState; updatedAt: number }
export interface ServerState {
  serverId: string; connected: boolean; lastHeardAt: number;
  info?: ServerInfo; time?: GameTime & { at: number }; map?: MapInfo; team?: Team; clan?: Clan;
  chat: ChatMessage[]; devices: Record<number, Device>;
}

const sameMessage = (a: ChatMessage, b: ChatMessage) =>
  a.steamId === b.steamId && a.time === b.time && a.message === b.message;

/** The latest known picture of each Rust server, built from relay batches. */
export class RelayState {
  private readonly servers = new Map<string, ServerState>();

  apply(batch: RelayBatch, now = Date.now()): ServerState {
    let server = this.servers.get(batch.serverId);
    if (!server) {
      server = { serverId: batch.serverId, connected: false, lastHeardAt: 0, chat: [], devices: {} };
      this.servers.set(batch.serverId, server);
    }
    server.connected = batch.connected;
    server.lastHeardAt = now;
    for (const event of batch.events) {
      switch (event.type) {
        case "info": server.info = event.data; break;
        case "time": server.time = { ...event.data, at: event.at }; break;
        case "map": server.map = event.data; break;
        case "team": server.team = event.data; break;
        case "clan": server.clan = event.data; break;
        case "chat": this.addChat(server, [event.data]); break;
        case "chatHistory": this.addChat(server, event.data); break;
        case "device": {
          const { entityId, kind, state } = event.data;
          const known = kind ?? server.devices[entityId]?.kind;
          server.devices[entityId] = { entityId, ...(known && { kind: known }), state, updatedAt: event.at };
        }
      }
    }
    return server;
  }

  /** The server heard from most recently, with whether its data is still live. */
  current(now = Date.now()): (ServerState & { live: boolean }) | undefined {
    const latest = [...this.servers.values()].sort((a, b) => b.lastHeardAt - a.lastHeardAt)[0];
    return latest && { ...latest, live: latest.connected && now - latest.lastHeardAt < STALE_AFTER_MS };
  }

  private addChat(server: ServerState, messages: ChatMessage[]): void {
    const fresh = messages.filter((m) => !server.chat.some((known) => sameMessage(known, m)));
    server.chat = [...server.chat, ...fresh].sort((a, b) => (a.time ?? 0) - (b.time ?? 0)).slice(-CHAT_LIMIT);
  }
}
