import { rm } from "node:fs/promises";
import { collectSite } from "./collect-site.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
const generated = join(root, "generated");

await build({
  configFile: false,
  logLevel: "warn",
  build: {
    emptyOutDir: true,
    lib: {
      entry: join(root, "src/native/health-bridge.js"),
      name: "OpenPagesNativeHealthBridge",
      formats: ["iife"],
      fileName: () => "runtime-bridge-v2.js",
    },
    minify: true,
    outDir: generated,
  },
});

await rm(dist, { recursive: true, force: true });
await collectSite(dist);

console.log("Built Web/PWA files into dist/");
