// Web pages build (house rules 1 and 3): words from locales/, values from config/lunas.toml, nothing typed into code.
// Static pages (landing, privacy, terms) are templates filled once per language: EN at the root, BM under /ms/.
// The pay page (`pay.html`, served for /p/<shop>) is a Preact app that picks its language at run time.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";
import { defineConfig } from "vite";
import type { Plugin } from "vite";
import { qrSvg } from "../g2/src/qr.js";
import { escape, fillHtml, includePartials } from "./src/locale-html.js";
import { proofCard } from "./src/measured.js";

const root = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));
const toml = parse(readFileSync(root("config/lunas.toml"), "utf8")) as {
  links: { public_origin: string; contact_email: string };
  data: { demo_retention_days: number };
  web: { video_file: string; video_poster: string };
};
const origin = toml.links.public_origin.replace(/\/+$/, "");
// The simulator version is pinned once, in the simulator image; the landing quotes the same pin (as the glasses app does).
const simVersion = /^ARG SIMULATOR_VERSION=(\S+)$/m.exec(readFileSync(root("deploy/sim/Dockerfile"), "utf8"))?.[1];
if (!simVersion) throw new Error("deploy/sim/Dockerfile: ARG SIMULATOR_VERSION is missing");

type Lang = "en" | "ms";
const LANGS: readonly Lang[] = ["en", "ms"];

/** Locale with its `{days}`, `{email}`, `{date}` slots filled from config, so legal text never repeats a config value. */
export function locale(lang: Lang): Record<string, string> {
  const m = JSON.parse(readFileSync(root(`locales/${lang}.json`), "utf8")) as Record<string, string>;
  const vars: Record<string, string> = {
    days: String(toml.data.demo_retention_days),
    email: toml.links.contact_email,
    date: m["terms.date"] ?? "",
  };
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.replace(/\{(days|email|date)\}/g, (_s, n: string) => vars[n] ?? "")]));
}

/** Static pages: template → output file per language, and the other language's path for the switch link. */
const PAGES: Record<string, Record<Lang, string>> = {
  "index.html": { en: "index.html", ms: "ms/index.html" },
  "privacy.html": { en: "privacy.html", ms: "ms/privacy.html" },
  "terms.html": { en: "terms.html", ms: "ms/terms.html" },
};
const PUBLIC_PATH: Record<string, Record<Lang, string>> = {
  "index.html": { en: "/", ms: "/ms/" },
  "privacy.html": { en: "/privacy", ms: "/ms/privacy" },
  "terms.html": { en: "/terms", ms: "/ms/terms" },
};

// Real lens frames from the Even Hub simulator (scripts/sim.sh flow writes docs/screens/), emitted as hashed assets.
const SCREENS = ["paid", "pick", "waiting"] as const;

/** Build-time markup per language: the proof cards from docs/measured.md and the video section (empty when unset). */
function rawFor(lang: Lang, shot: Record<string, string>): Record<string, string> {
  const t = locale(lang);
  const md = readFileSync(root("docs/measured.md"), "utf8");
  const { video: src, poster } = shot;
  const video = src
    ? `<section class="video" aria-labelledby="video-title"><h2 id="video-title">${escape(t["web.video_title"] ?? "")}</h2>` +
      `<video controls preload="none" playsinline src="${escape(src)}"${poster ? ` poster="${escape(poster)}"` : ""}></video>` +
      `<p class="video__note">${escape(t["web.video_note"] ?? "")}</p></section>`
    : "";
  return {
    "build.qr_g2": qrSvg(`${origin}/g2/`),
    "build.proof_demo": proofCard(md, "H2", "web.proof_demo", t),
    "build.proof_gram": proofCard(md, "gram-wallet-web", "web.proof_gram", t),
    "build.video": video,
    ...Object.fromEntries(SCREENS.map((n) => [`build.shot_${n}`, shot[n] ?? ""])),
  };
}

function pages(): Plugin {
  const partial = (name: string): string => readFileSync(here(`partials/${name}.html`), "utf8");
  const build = { "build.sim_command": `npx @evenrealities/evenhub-simulator@${simVersion} ${origin}/g2/` };
  return {
    name: "lunas-pages",
    // Partials first, so Vite sees their links; text last, on the built HTML.
    transformIndexHtml: { order: "pre", handler: (html) => includePartials(html, partial) },
    enforce: "post",
    generateBundle(_opts, bundle) {
      const shot: Record<string, string> = {};
      for (const n of SCREENS) {
        const ref = this.emitFile({ type: "asset", name: `lens-${n}.png`, source: readFileSync(root(`docs/screens/${n}.png`)) });
        shot[n] = `/${this.getFileName(ref)}`;
      }
      // The demo video and its poster (config [web]), hashed like the screens; unset = no video section.
      for (const [key, file] of [["video", toml.web.video_file], ["poster", toml.web.video_poster]] as const) {
        if (!file) continue;
        const ref = this.emitFile({ type: "asset", name: file.split("/").pop(), source: readFileSync(root(file)) });
        shot[key] = `/${this.getFileName(ref)}`;
      }
      for (const [template, out] of Object.entries(PAGES)) {
        const page = bundle[template];
        if (!page || page.type !== "asset") throw new Error(`lunas-pages: ${template} missing from the bundle`);
        const html = String(page.source);
        for (const lang of LANGS) {
          const other: Lang = lang === "en" ? "ms" : "en";
          const vars = { ...build, "page.alt_href": PUBLIC_PATH[template]?.[other] ?? "/" };
          const filled = fillHtml(html, locale(lang), { lang, origin, vars, raw: rawFor(lang, shot) });
          if (out[lang] === template) page.source = filled;
          else this.emitFile({ type: "asset", fileName: out[lang], source: filled });
        }
      }
      // The pay shell: title and boot line in English; the app switches language at run time.
      const pay = bundle["pay.html"];
      if (!pay || pay.type !== "asset") throw new Error("lunas-pages: pay.html missing from the bundle");
      pay.source = fillHtml(String(pay.source), locale("en"), { lang: "en", origin });
    },
  };
}

export default defineConfig({
  base: "/",
  resolve: { alias: { "@lunas/shared": root("packages/shared/src/index.ts") } },
  plugins: [pages()],
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    // The TON Connect UI chunk (~510 kB) loads only when a customer taps "Pay with wallet".
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      input: Object.fromEntries(["index", "privacy", "terms", "pay"].map((n) => [n, here(`${n}.html`)])),
    },
  },
});
