import { build } from "esbuild";
import { cp, rm } from "node:fs/promises";

const out = "dist/extension";
await rm(out, { recursive: true, force: true });
await cp("src/extension/static", out, { recursive: true });
const shared = { bundle: true, target: "chrome120", outdir: out, logLevel: "warning" } as const;
await build({ ...shared, format: "iife", entryPoints: ["src/extension/hook.ts", "src/extension/bridge.ts"] });
await build({ ...shared, format: "esm", entryPoints: ["src/extension/background.ts", "src/extension/popup.ts"] });
console.log(`Built the extension in ${out}`);
