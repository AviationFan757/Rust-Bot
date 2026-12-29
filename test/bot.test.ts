import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createBotServer } from "../src/bot/server.ts";
import { RelayState, STALE_AFTER_MS } from "../src/bot/state.ts";
import type { RelayBatch, RelayEvent } from "../src/shared/events.ts";

const KEY = "test-key-that-is-long-enough";
const batch = (events: RelayEvent[] = [], serverId = "one"): RelayBatch => ({ version: 1, serverId, connected: true, events });

const state = new RelayState();
const server = createBotServer(state, KEY);
let url: string;
before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const post = (body: string, key = KEY) =>
  fetch(`${url}/relay`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body });

test("needs the relay key", async () => {
  assert.equal((await post(JSON.stringify(batch()), "wrong")).status, 401);
  assert.equal((await fetch(`${url}/api/state`)).status, 401);
  assert.equal(state.current(), undefined);
});

test("refuses malformed and oversized batches", async () => {
  for (const bad of ["{", "null", "{}", JSON.stringify({ ...batch(), serverId: "<b>" }),
    JSON.stringify({ ...batch(), events: [{ type: "device", at: 1, data: { entityId: "__proto__" } }] })]) {
    assert.equal((await post(bad)).status, 400, bad);
  }
  assert.equal((await post(`"${"x".repeat(1_100_000)}"`)).status, 413);
});

test("stores a batch and serves it back", async () => {
  assert.equal((await post(JSON.stringify(batch([{ type: "info", at: 1, data: { name: "Sample" } }])))).status, 200);
  const current = await (await fetch(`${url}/api/state`, { headers: { authorization: `Bearer ${KEY}` } })).json() as any;
  assert.equal(current.info.name, "Sample");
  assert.equal(current.live, true);
});

test("data stops being live when the relay goes quiet or disconnects", () => {
  const s = new RelayState();
  s.apply(batch(), 0);
  assert.equal(s.current(STALE_AFTER_MS - 1)?.live, true);
  assert.equal(s.current(STALE_AFTER_MS)?.live, false);
  s.apply({ ...batch(), connected: false }, 10);
  assert.equal(s.current(11)?.live, false);
});

test("chat history does not repeat messages, and devices keep their kind", () => {
  const s = new RelayState();
  const hello = { steamId: "1", message: "hello", time: 1 };
  s.apply(batch([
    { type: "chat", at: 1, data: hello },
    { type: "chatHistory", at: 2, data: [{ steamId: "1", message: "first", time: 0 }, hello] },
    { type: "device", at: 1, data: { entityId: 5, kind: "alarm", state: { value: false } } },
    { type: "device", at: 2, data: { entityId: 5, state: { value: true } } },
  ]));
  assert.deepEqual(s.current()?.chat.map((m) => m.message), ["first", "hello"]);
  assert.deepEqual(s.current()?.devices[5], { entityId: 5, kind: "alarm", state: { value: true }, updatedAt: 2 });
});
