import { decode } from "./protobuf.ts";
import { AppMessage, AppRequest } from "./schema.ts";
import type { ChatMessage, Clan, DeviceKind, DeviceState, GameTime, MapInfo, RelayEvent, ServerInfo, Team } from "./events.ts";

const DEVICE_KINDS: Record<number, DeviceKind> = { 1: "switch", 2: "alarm", 3: "storage" };

interface Message {
  response?: {
    seq?: number; info?: ServerInfo; time?: GameTime; map?: MapInfo; teamInfo?: Team;
    teamChat?: { messages?: ChatMessage[] }; entityInfo?: { type?: number; payload?: DeviceState };
    clanInfo?: { clanInfo?: Clan };
  };
  broadcast?: {
    teamChanged?: { teamInfo?: Team }; teamMessage?: { message?: ChatMessage };
    entityChanged?: { entityId?: number; payload?: DeviceState }; clanChanged?: { clanInfo?: Clan };
  };
}

/** Turns one connection's raw Rust+ frames into relay events. */
export class Translator {
  private readonly deviceBySeq = new Map<number, number>();

  outgoing(bytes: Uint8Array): { seq: number; entityId: number } | undefined {
    const { seq, entityId } = decode(bytes, AppRequest) as { seq?: number; entityId?: number };
    return seq !== undefined && entityId !== undefined ? { seq, entityId } : undefined;
  }

  expectDevice(seq: number, entityId: number): void {
    this.deviceBySeq.set(seq, entityId);
    if (this.deviceBySeq.size > 200) this.deviceBySeq.delete(this.deviceBySeq.keys().next().value!);
  }

  incoming(bytes: Uint8Array, at: number): RelayEvent[] {
    const { response: r, broadcast: b } = decode(bytes, AppMessage) as Message;
    const events: RelayEvent[] = [];
    if (r) {
      if (r.info) events.push({ type: "info", at, data: r.info });
      if (r.time) events.push({ type: "time", at, data: r.time });
      if (r.map) events.push({ type: "map", at, data: r.map });
      if (r.teamInfo) events.push({ type: "team", at, data: r.teamInfo });
      if (r.teamChat) events.push({ type: "chatHistory", at, data: r.teamChat.messages ?? [] });
      if (r.clanInfo?.clanInfo) events.push({ type: "clan", at, data: r.clanInfo.clanInfo });
      const entityId = r.seq === undefined ? undefined : this.deviceBySeq.get(r.seq);
      if (r.seq !== undefined) this.deviceBySeq.delete(r.seq);
      if (r.entityInfo && entityId !== undefined) {
        const kind = DEVICE_KINDS[r.entityInfo.type ?? 0];
        events.push({ type: "device", at, data: { entityId, ...(kind && { kind }), state: r.entityInfo.payload ?? {} } });
      }
    }
    if (b) {
      if (b.teamChanged?.teamInfo) events.push({ type: "team", at, data: b.teamChanged.teamInfo });
      if (b.teamMessage?.message) events.push({ type: "chat", at, data: b.teamMessage.message });
      if (b.clanChanged?.clanInfo) events.push({ type: "clan", at, data: b.clanChanged.clanInfo });
      if (b.entityChanged?.entityId !== undefined) {
        events.push({ type: "device", at, data: { entityId: b.entityChanged.entityId, state: b.entityChanged.payload ?? {} } });
      }
    }
    return events;
  }
}
