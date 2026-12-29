/**
 * Runs inside the Rust+ web app page. It listens to the connection the page
 * already opened. It never opens a connection, sends a message, or changes one.
 */
import { Translator } from "../shared/translate.ts";
import { PAGE_SOURCE, RELAY_HOST, type PageMessage } from "./messages.ts";

const translator = new Translator();
let nextConnection = 1;

function serverIdOf(url: string): string | undefined {
  try {
    const parsed = new URL(url, location.href);
    if (parsed.hostname !== RELAY_HOST) return undefined;
    return /^\/socket\/([^/]+)/.exec(parsed.pathname)?.[1];
  } catch {
    return undefined;
  }
}

function watch(socket: WebSocket, serverId: string): void {
  const connection = nextConnection++;
  const post = (message: Record<string, unknown> & Pick<PageMessage, "kind">, transfer: Transferable[] = []) =>
    window.postMessage({ source: PAGE_SOURCE, connection, serverId, ...message }, location.origin, transfer);

  socket.addEventListener("open", () => post({ kind: "open" }));
  socket.addEventListener("close", () => post({ kind: "close" }));
  socket.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
    // Copy the bytes, so the page keeps its own.
    if (data instanceof ArrayBuffer) {
      const bytes = data.slice(0);
      post({ kind: "incoming", bytes }, [bytes]);
    } else if (data instanceof Blob) {
      void data.arrayBuffer().then((bytes) => post({ kind: "incoming", bytes }, [bytes]));
    }
  });

  const send = socket.send;
  socket.send = function (this: WebSocket, data) {
    try {
      const bytes = data instanceof ArrayBuffer ? new Uint8Array(data)
        : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : undefined;
      const request = bytes && translator.outgoing(bytes);
      if (request) post({ kind: "deviceRequest", ...request });
    } catch {
      // Reading failed. The page's own message must still go out untouched.
    }
    return send.call(this, data);
  };
}

window.WebSocket = new Proxy(window.WebSocket, {
  construct(target, args: [string | URL, (string | string[])?], newTarget) {
    const socket = Reflect.construct(target, args, newTarget) as WebSocket;
    const serverId = serverIdOf(String(args[0]));
    if (serverId) watch(socket, serverId);
    return socket;
  },
});
