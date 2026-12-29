import type { Settings, Status } from "./messages.ts";

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const botUrl = element<HTMLInputElement>("botUrl");
const relayKey = element<HTMLInputElement>("relayKey");
const note = element("note");

const saved = (await chrome.storage.local.get(["botUrl", "relayKey"])) as Partial<Settings>;
botUrl.value = saved.botUrl ?? "http://127.0.0.1:8790";
relayKey.value = saved.relayKey ?? "";

element("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  let url: URL;
  try {
    url = new URL(botUrl.value);
    if (!/^https?:$/.test(url.protocol)) throw new Error();
  } catch {
    note.textContent = "Enter the bot address, starting with http:// or https://.";
    return;
  }
  // Chrome asks for access to this one address only.
  const allowed = await chrome.permissions.request({ origins: [`${url.protocol}//${url.hostname}/*`] });
  if (!allowed) {
    note.textContent = "Not saved. Chrome needs your permission to reach the bot.";
    return;
  }
  await chrome.storage.local.set({ botUrl: url.origin, relayKey: relayKey.value.trim() });
  note.textContent = "Saved.";
});

const LABELS: Record<string, string> = {
  info: "server info", time: "game time", map: "map", team: "team", chat: "chat messages",
  chatHistory: "chat history", device: "devices", clan: "clan",
};

async function showStatus(): Promise<void> {
  const { status } = (await chrome.storage.session.get("status")) as { status?: Status };
  const link = element("link");
  const seen = element("seen");
  if (!status) {
    link.textContent = "Waiting for the Rust+ web app. Open app.playrust.com and pick your server.";
    return;
  }
  link.textContent = status.lastError
    ?? (status.connected ? "Connected and sending to the bot." : "The web app is not connected to a server.");
  const names = Object.keys(status.counts).map((type) => LABELS[type] ?? type);
  seen.textContent = names.length ? `Received so far: ${names.join(", ")}.` : "";
  if (status.unreadable) seen.textContent += ` ${status.unreadable} messages could not be read.`;
}
await showStatus();
setInterval(() => void showStatus(), 1000);
