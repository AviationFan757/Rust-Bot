/**
 * Loads the built extension in Chrome against a stand-in for the Rust+ web app
 * and its server, and checks that the bot ends up with the right data.
 * Nothing here contacts Facepunch. Set CHROME_PATH if Chrome is somewhere unusual.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "puppeteer-core";
import { WebSocketServer } from "ws";
import { createBotServer } from "../src/bot/server.ts";
import { RelayState } from "../src/bot/state.ts";
import { message, request } from "./frames.ts";

const KEY = "browser-test-key-long-enough";
const temp = mkdtempSync(join(tmpdir(), "rust-bot-"));
const extension = join(temp, "extension");
cpSync("dist/extension", extension, { recursive: true });
// The popup normally asks for this permission, which a test cannot click.
const manifest = JSON.parse(readFileSync(join(extension, "manifest.json"), "utf8"));
writeFileSync(join(extension, "manifest.json"), JSON.stringify({ ...manifest, host_permissions: ["http://127.0.0.1/*"] }));

const [key, cert] = [join(temp, "key.pem"), join(temp, "cert.pem")];
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost", "-keyout", key, "-out", cert], { stdio: "ignore" });

const state = new RelayState();
const bot = createBotServer(state, KEY).listen(0, "127.0.0.1");
await once(bot, "listening");
const botUrl = `http://127.0.0.1:${(bot.address() as AddressInfo).port}`;

const hex = (name: string) => Buffer.from(request(name)).toString("hex");
const fakeApp = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (_, response) => {
  response.writeHead(200, { "content-type": "text/html" }).end(`<script>
    const bytes = (hex) => Uint8Array.from(hex.match(/../g), (b) => parseInt(b, 16));
    window.received = 0;
    const binary = new URLSearchParams(location.search).get("binary");
    window.socket = new WebSocket("wss://companion-rust.facepunch.com/socket/" + binary + "?v=1", ["rustplus.auth.v1", "dG9rZW4"]);
    socket.binaryType = binary;
    socket.onmessage = () => window.received++;
    socket.onopen = () => { socket.send(bytes("${hex("serverInfo")}")); socket.send(bytes("${hex("deviceInfo")}")); };
  </script>`);
}).listen(0, "127.0.0.1");
await once(fakeApp, "listening");
const port = (fakeApp.address() as AddressInfo).port;

const sentByPage: string[] = [];
let sockets = 0;
const fakeRust = new WebSocketServer({ server: fakeApp, handleProtocols: () => "rustplus.auth.v1" });
fakeRust.on("connection", (socket) => {
  sockets++;
  socket.on("message", (data: Buffer) => {
    sentByPage.push(data.toString("hex"));
    if (data.toString("hex") === hex("deviceInfo")) {
      for (const name of ["info", "time", "deviceInfo", "teamChanged", "chatHistory", "chat", "alarm", "nexusAuth"]) socket.send(message(name));
    }
  });
});

const browser = await launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  enableExtensions: [extension],
  args: ["--no-sandbox", "--no-proxy-server", "--ignore-certificate-errors",
    `--host-resolver-rules=MAP app.playrust.com:443 127.0.0.1:${port}, MAP companion-rust.facepunch.com:443 127.0.0.1:${port}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`],
});

async function until(what: string, check: () => boolean): Promise<void> {
  for (const end = Date.now() + 10_000; Date.now() < end;) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

try {
  const target = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().endsWith("background.js"));
  const worker = (await target.worker())!;
  await worker.evaluate((settings) => chrome.storage.local.set(settings), { botUrl, relayKey: KEY });

  for (const binary of ["blob", "arraybuffer"]) {
    const from = sentByPage.length;
    const page = await browser.newPage();
    await page.goto(`https://app.playrust.com/?binary=${binary}`);
    await until(`the alarm (${binary})`, () => state.current()?.serverId === binary && state.current()?.devices[5151] !== undefined);
    const current = state.current()!;
    assert.equal(current.serverId, binary);
    assert.equal(current.live, true);
    assert.equal(current.info?.players, 143);
    assert.equal(current.team?.members?.length, 2);
    assert.equal(current.devices[4242]?.kind, "storage");
    assert.deepEqual(current.chat.map((m) => m.message), ["anyone on?", "!pop", "raid at base!"]);
    // The page still got every message, and the extension added nothing of its own.
    assert.equal(await page.evaluate(() => (window as unknown as { received: number }).received), 8);
    assert.deepEqual(sentByPage.slice(from), [hex("serverInfo"), hex("deviceInfo")]);
    assert.ok(!JSON.stringify(current).includes("123456789"), "no player token reaches the bot");
    await page.evaluate(() => (window as unknown as { socket: WebSocket }).socket.close());
    await until("the disconnect", () => state.current()?.live === false);
    await page.close();
  }
  assert.equal(sockets, 2, "only the page opens connections");

  const popup = await browser.newPage();
  await popup.goto(`${new URL(".", target.url())}popup.html`);
  await popup.waitForFunction(() => document.getElementById("seen")!.textContent!.includes("devices"));
  if (process.env.SCREENSHOTS) await popup.screenshot({ path: join(process.env.SCREENSHOTS, "popup.png") });
  console.log("Browser test passed.");
} finally {
  await browser.close();
  fakeRust.close();
  fakeApp.close();
  bot.close();
  bot.closeAllConnections();
  rmSync(temp, { recursive: true, force: true });
}
