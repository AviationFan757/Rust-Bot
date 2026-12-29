import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { RelayBatch } from "../shared/events.ts";
import type { RelayState } from "./state.ts";

const MAX_BODY = 1_000_000;
const EVENT_TYPES = new Set(["info", "time", "map", "team", "chat", "chatHistory", "device", "clan"]);
const page = readFileSync(new URL("./status.html", import.meta.url));

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const hash = (text: string) => createHash("sha256").update(text).digest();

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    if ((size += chunk.length) > MAX_BODY) throw new HttpError(413, "Too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Not valid JSON");
  }
}

function parseBatch(value: unknown): RelayBatch {
  const batch = value as Partial<RelayBatch> | null;
  const valid = batch?.version === 1 && typeof batch.serverId === "string" && /^[\w-]{1,64}$/.test(batch.serverId)
    && typeof batch.connected === "boolean" && Array.isArray(batch.events) && batch.events.length <= 1000
    && batch.events.every((e) => e && EVENT_TYPES.has(e.type) && Number.isFinite(e.at)
      && (e.type === "chatHistory" ? Array.isArray(e.data) : typeof e.data === "object" && e.data !== null)
      && (e.type !== "device" || Number.isSafeInteger(e.data.entityId)));
  if (!valid) throw new HttpError(400, "Not a relay batch");
  return batch as RelayBatch;
}

export function createBotServer(state: RelayState, relayKey: string): Server {
  const expected = hash(`Bearer ${relayKey}`);
  const authorize = (request: IncomingMessage) => {
    if (!timingSafeEqual(hash(request.headers.authorization ?? ""), expected)) throw new HttpError(401, "Wrong key");
  };
  return createServer(async (request, response) => {
    const json = (status: number, body: unknown) =>
      response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
    try {
      const route = `${request.method} ${request.url?.split("?")[0]}`;
      if (route === "GET /") {
        response.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
        }).end(page);
      } else if (route === "POST /relay") {
        authorize(request);
        state.apply(parseBatch(await readJson(request)));
        json(200, { ok: true });
      } else if (route === "GET /api/state") {
        authorize(request);
        json(200, state.current() ?? null);
      } else {
        throw new HttpError(404, "Not found");
      }
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      // The rest of a refused body is never read, so this connection cannot be reused.
      if (!request.complete) response.setHeader("connection", "close");
      json(error instanceof HttpError ? error.status : 500, { error: error instanceof HttpError ? error.message : "Internal error" });
    }
  });
}
