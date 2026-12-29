/** Sends made-up data to a running bot, so the status page can be tried without a Rust server. */
import { Translator } from "../src/shared/translate.ts";
import type { RelayBatch } from "../src/shared/events.ts";
import { message, request } from "../test/frames.ts";

const { RELAY_KEY = "", PORT = "8790" } = process.env;
const translator = new Translator();
const asked = translator.outgoing(request("deviceInfo"))!;
translator.expectDevice(asked.seq, asked.entityId);
const events = ["info", "time", "map", "team", "chatHistory", "deviceInfo", "chat", "alarm", "clan"]
  .flatMap((name) => translator.incoming(message(name), Date.now()));
const batch: RelayBatch = { version: 1, serverId: "sample", connected: true, events };
const response = await fetch(`http://127.0.0.1:${PORT}/relay`, {
  method: "POST", headers: { authorization: `Bearer ${RELAY_KEY}` }, body: JSON.stringify(batch),
});
console.log(response.ok ? "Sample data sent. Open the status page to see it." : `The bot answered ${response.status}.`);
