/** Runs beside the page in the extension's own world. Decodes frames and hands plain events to the worker. */
import { Translator } from "../shared/translate.ts";
import type { RelayEvent } from "../shared/events.ts";
import { PAGE_SOURCE, type BridgeMessage, type PageMessage } from "./messages.ts";

const HEARTBEAT_MS = 20_000;
const connections = new Map<number, { serverId: string; translator: Translator }>();

function tell(serverId: string, connected: boolean, events: RelayEvent[], unreadable = 0): void {
  const message: BridgeMessage = { serverId, connected, events, unreadable };
  try {
    chrome.runtime.sendMessage(message).catch(() => {});
  } catch {
    // The extension was reloaded. This page has to be refreshed to reconnect.
  }
}

const isLive = (serverId: string) => [...connections.values()].some((c) => c.serverId === serverId);

window.addEventListener("message", ({ source, data }: MessageEvent<PageMessage>) => {
  if (source !== window || data?.source !== PAGE_SOURCE) return;
  const { connection: id, serverId } = data;
  if (data.kind === "close") {
    connections.delete(id);
    tell(serverId, isLive(serverId), []);
    return;
  }
  let connection = connections.get(id);
  if (!connection) connections.set(id, (connection = { serverId, translator: new Translator() }));
  if (data.kind === "open") tell(serverId, true, []);
  else if (data.kind === "deviceRequest") connection.translator.expectDevice(data.seq, data.entityId);
  else {
    try {
      const events = connection.translator.incoming(new Uint8Array(data.bytes), Date.now());
      if (events.length) tell(serverId, true, events);
    } catch {
      tell(serverId, true, [], 1);
    }
  }
});

setInterval(() => {
  for (const serverId of new Set([...connections.values()].map((c) => c.serverId))) tell(serverId, true, []);
}, HEARTBEAT_MS);
