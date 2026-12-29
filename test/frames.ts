/** Raw Rust+ frames with made-up data, encoded by protobufjs from the community rustplus.proto. */
import { readFileSync } from "node:fs";

const raw = JSON.parse(readFileSync(new URL("./frames.json", import.meta.url), "utf8")) as Record<"request" | "message", Record<string, string>>;
export const request = (name: string) => new Uint8Array(Buffer.from(raw.request[name]!, "hex"));
export const message = (name: string) => new Uint8Array(Buffer.from(raw.message[name]!, "hex"));
