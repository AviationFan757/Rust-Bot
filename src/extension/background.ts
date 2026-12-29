/** Sends events to the bot in small batches, and keeps a status for the popup. */
import type { RelayBatch } from "../shared/events.ts";
import type { BridgeMessage, Settings, Status } from "./messages.ts";

const BATCH_MS = 500;
const MAX_WAITING = 500;
const waiting = new Map<string, RelayBatch>();
const status: Status = { unreadable: 0, counts: {} };
let timer: ReturnType<typeof setTimeout> | undefined;
let sending = false;

async function post(batch: RelayBatch): Promise<void> {
  const { botUrl, relayKey } = (await chrome.storage.local.get(["botUrl", "relayKey"])) as Partial<Settings>;
  if (!botUrl || !relayKey) throw new Error("Add the bot address and relay key first.");
  const response = await fetch(new URL("/relay", botUrl), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${relayKey}` },
    body: JSON.stringify(batch),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 401) throw new Error("The bot refused the relay key.");
  if (!response.ok) throw new Error(`The bot answered with error ${response.status}.`);
}

async function flush(): Promise<void> {
  timer = undefined;
  if (sending) return schedule();
  sending = true;
  for (const [serverId, batch] of [...waiting]) {
    waiting.delete(serverId);
    try {
      await post(batch);
      status.lastSentAt = Date.now();
      delete status.lastError;
    } catch (error) {
      status.lastError = error instanceof TypeError ? "Could not reach the bot." : (error as Error).message;
      // Keep the events, and send them with the next batch or heartbeat.
      const newer = waiting.get(serverId);
      waiting.set(serverId, {
        ...(newer ?? batch),
        events: [...batch.events, ...(newer?.events ?? [])].slice(-MAX_WAITING),
      });
    }
  }
  sending = false;
  await chrome.storage.session.set({ status });
}

function schedule(): void {
  timer ??= setTimeout(() => void flush(), BATCH_MS);
}

chrome.runtime.onMessage.addListener((message: BridgeMessage, sender) => {
  if (sender.id !== chrome.runtime.id || !sender.tab) return;
  const { serverId, connected, events } = message;
  const batch = waiting.get(serverId) ?? { version: 1, serverId, connected, events: [] };
  batch.connected = connected;
  batch.events = [...batch.events, ...events].slice(-MAX_WAITING);
  waiting.set(serverId, batch);

  status.serverId = serverId;
  status.connected = connected;
  status.unreadable += message.unreadable;
  for (const { type } of events) status.counts[type] = (status.counts[type] ?? 0) + 1;
  schedule();
});
