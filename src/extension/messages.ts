import type { RelayEvent } from "../shared/events.ts";

export const RELAY_HOST = "companion-rust.facepunch.com";
export const PAGE_SOURCE = "rust-bot-relay";

/** Page hook -> bridge. Never carries outgoing bytes, which hold the player token. */
export type PageMessage = { source: typeof PAGE_SOURCE; connection: number; serverId: string } & (
  | { kind: "open" } | { kind: "close" }
  | { kind: "incoming"; bytes: ArrayBuffer }
  | { kind: "deviceRequest"; seq: number; entityId: number }
);

/** Bridge -> background worker. */
export interface BridgeMessage { serverId: string; connected: boolean; events: RelayEvent[]; unreadable: number }

export interface Settings { botUrl: string; relayKey: string }

export interface Status {
  lastSentAt?: number; lastError?: string; serverId?: string; connected?: boolean;
  unreadable: number; counts: Record<string, number>;
}
