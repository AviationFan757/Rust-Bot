import type { Field, Scalar, Schema } from "./protobuf.ts";

/**
 * The parts of the Rust+ message format this project reads. Field numbers come
 * from the community-documented rustplus.proto (liamcottle/rustplus.js).
 *
 * Left out on purpose: nexusAuth (holds a player token), cameras and images.
 */
const f = (name: string, type: Scalar | Schema): Field => ({ name, type });
const many = (name: string, type: Scalar | Schema): Field => ({ name, type, repeated: true });

const TeamMember: Schema = {
  1: f("steamId", "uint64"), 2: f("name", "string"), 3: f("x", "float"), 4: f("y", "float"),
  5: f("isOnline", "bool"), 6: f("spawnTime", "uint32"), 7: f("isAlive", "bool"), 8: f("deathTime", "uint32"),
};
const TeamInfo: Schema = { 1: f("leaderSteamId", "uint64"), 2: many("members", TeamMember) };
const TeamMessage: Schema = {
  1: f("steamId", "uint64"), 2: f("name", "string"), 3: f("message", "string"),
  4: f("color", "string"), 5: f("time", "uint32"),
};
const EntityPayload: Schema = {
  1: f("value", "bool"),
  2: many("items", { 1: f("itemId", "int32"), 2: f("quantity", "int32"), 3: f("itemIsBlueprint", "bool") }),
  3: f("capacity", "int32"), 4: f("hasProtection", "bool"), 5: f("protectionExpiry", "uint32"),
};
const ClanInfo: Schema = {
  1: f("clanId", "int64"), 2: f("name", "string"), 5: f("motd", "string"), 9: f("color", "sint32"),
  11: many("members", { 1: f("steamId", "uint64"), 6: f("online", "bool") }),
};
const MapInfo: Schema = {
  1: f("width", "uint32"), 2: f("height", "uint32"), 4: f("oceanMargin", "int32"),
  5: many("monuments", { 1: f("token", "string"), 2: f("x", "float"), 3: f("y", "float") }),
};

export const AppMessage: Schema = {
  1: f("response", {
    1: f("seq", "uint32"),
    5: f("error", { 1: f("error", "string") }),
    6: f("info", {
      1: f("name", "string"), 4: f("map", "string"), 5: f("mapSize", "uint32"), 6: f("wipeTime", "uint32"),
      7: f("players", "uint32"), 8: f("maxPlayers", "uint32"), 9: f("queuedPlayers", "uint32"), 10: f("seed", "uint32"),
    }),
    7: f("time", {
      1: f("dayLengthMinutes", "float"), 2: f("timeScale", "float"), 3: f("sunrise", "float"),
      4: f("sunset", "float"), 5: f("time", "float"),
    }),
    8: f("map", MapInfo),
    9: f("teamInfo", TeamInfo),
    10: f("teamChat", { 1: many("messages", TeamMessage) }),
    11: f("entityInfo", { 1: f("type", "int32"), 3: f("payload", EntityPayload) }),
    15: f("clanInfo", { 1: f("clanInfo", ClanInfo) }),
  }),
  2: f("broadcast", {
    4: f("teamChanged", { 2: f("teamInfo", TeamInfo) }),
    5: f("teamMessage", { 1: f("message", TeamMessage) }),
    6: f("entityChanged", { 1: f("entityId", "uint32"), 2: f("payload", EntityPayload) }),
    7: f("clanChanged", { 1: f("clanInfo", ClanInfo) }),
  }),
};

/**
 * Outgoing requests: only the sequence number and device id are read, to know
 * which device a reply is about. The player id (2) and token (3) are skipped.
 */
export const AppRequest: Schema = { 1: f("seq", "uint32"), 4: f("entityId", "uint32") };
