// Build-time values come from config/lunas.toml (house rule 3): change them there, not in code.
// LUNAS_API_ORIGIN points a local build at a local server (simulator flow); the hosted build uses links.public_origin.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";
import { defineConfig } from "vite";
import { settingsFromToml } from "./src/settings.js";

const root = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
// The simulator version is pinned once, in the simulator image (deploy/sim/Dockerfile); the landing quotes the same pin.
const simVersion = /^ARG SIMULATOR_VERSION=(\S+)$/m.exec(readFileSync(root("deploy/sim/Dockerfile"), "utf8"))?.[1];
if (!simVersion) throw new Error("deploy/sim/Dockerfile: ARG SIMULATOR_VERSION is missing");
const settings = settingsFromToml(
  parse(readFileSync(root("config/lunas.toml"), "utf8")) as Record<string, unknown>,
  process.env["LUNAS_API_ORIGIN"],
  `@evenrealities/evenhub-simulator@${simVersion}`,
);

export default defineConfig({
  base: "./",
  resolve: { alias: { "@lunas/shared": root("packages/shared/src/index.ts") } },
  define: { __LUNAS_SETTINGS__: JSON.stringify(settings) },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    // index.html = the glasses app (and the .ehpk entry); preview.html = the browser preview served at /preview/.
    rollupOptions: { input: { index: root("apps/g2/index.html"), preview: root("apps/g2/preview.html") } },
  },
});
