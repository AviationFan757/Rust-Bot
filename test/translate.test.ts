import assert from "node:assert/strict";
import { test } from "node:test";
import { decode } from "../src/shared/protobuf.ts";
import { AppRequest } from "../src/shared/schema.ts";
import { Translator } from "../src/shared/translate.ts";
import { message, request } from "./frames.ts";

const read = (name: string) => new Translator().incoming(message(name), 5);

test("reads server info and time", () => {
  assert.deepEqual(read("info"), [{ type: "info", at: 5, data: {
    name: "Sample Rust Server", map: "Procedural Map", mapSize: 4250, wipeTime: 1798250400,
    players: 143, maxPlayers: 200, queuedPlayers: 6, seed: 12345,
  } }]);
  const [time] = read("time");
  assert.equal(time?.type === "time" && time.data.time, 14.25);
});

test("reads the team, keeping full Steam IDs and negative positions", () => {
  const [event] = read("teamChanged");
  assert.ok(event?.type === "team");
  assert.equal(event.data.leaderSteamId, "76561198000000001");
  assert.deepEqual(event.data.members?.[1], {
    steamId: "76561198000000002", name: "Sample Bö", x: 900, y: -12.5,
    isOnline: true, isAlive: false, spawnTime: 1798400000, deathTime: 1798530000,
  });
});

test("reads chat", () => {
  const [history] = read("chatHistory");
  assert.ok(history?.type === "chatHistory");
  assert.deepEqual(history.data.map((m) => m.message), ["anyone on?", "!pop"]);
  const [chat] = read("chat");
  assert.equal(chat?.type === "chat" && chat.data.message, "raid at base!");
});

test("matches a device reply to the device that was asked about", () => {
  const translator = new Translator();
  assert.deepEqual(translator.incoming(message("deviceInfo"), 5), [], "unknown device is ignored");
  const asked = translator.outgoing(request("deviceInfo"))!;
  translator.expectDevice(asked.seq, asked.entityId);
  assert.deepEqual(translator.incoming(message("deviceInfo"), 5), [{ type: "device", at: 5, data: {
    entityId: 4242, kind: "storage",
    state: { items: [{ itemId: -151838493, quantity: 5000, itemIsBlueprint: false }], capacity: 24, hasProtection: true, protectionExpiry: 1798700000 },
  } }]);
});

test("reads alarm changes, the map and the clan, without images", () => {
  assert.deepEqual(read("alarm"), [{ type: "device", at: 5, data: { entityId: 5151, state: { value: true } } }]);
  const [map] = read("map");
  assert.deepEqual(map?.data, { width: 3125, height: 3125, oceanMargin: 500, monuments: [{ token: "launchsite", x: 2000.5, y: 3000 }] });
  const [clan] = read("clan");
  assert.equal(clan?.type === "clan" && clan.data.color, -5);
  assert.ok(!("logo" in clan!.data));
});

test("never reads player tokens", () => {
  assert.deepEqual(read("nexusAuth"), []);
  assert.deepEqual(decode(request("serverInfo"), AppRequest), { seq: 1 });
  assert.equal(new Translator().outgoing(request("serverInfo")), undefined);
  assert.deepEqual(decode(request("deviceInfo"), AppRequest), { seq: 7, entityId: 4242 });
});

test("skips unknown fields and rejects cut-off frames", () => {
  const extra = new Uint8Array([...message("time"), 0x9a, 0x06, 0x02, 0x01, 0x02]);
  assert.equal(new Translator().incoming(extra, 5).length, 1);
  assert.throws(() => new Translator().incoming(message("info").slice(0, 20), 5));
});
