// Landing build: one HTML template, filled from locales/en.json at / and locales/ms.json at /ms/ (house rule 1).
// The public origin (absolute og:image, canonical) comes from config/lunas.toml `links.public_origin`.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";
import { defineConfig } from "vite";
import type { Plugin } from "vite";
import { fillHtml } from "./src/locale-html.js";

const root = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const locale = (lang: string): Record<string, string> =>
  JSON.parse(readFileSync(root(`locales/${lang}.json`), "utf8")) as Record<string, string>;
const origin = (parse(readFileSync(root("config/lunas.toml"), "utf8")) as { links: { public_origin: string } }).links
  .public_origin;
const LANGS = { en: "index.html", ms: "ms/index.html" } as const;

function locales(): Plugin {
  return {
    name: "lunas-locales",
    enforce: "post",
    generateBundle(_opts, bundle) {
      const page = bundle["index.html"];
      if (!page || page.type !== "asset") throw new Error("lunas-locales: index.html missing from the bundle");
      const template = String(page.source);
      for (const [lang, file] of Object.entries(LANGS)) {
        const html = fillHtml(template, locale(lang), lang, origin);
        if (file === "index.html") page.source = html;
        else this.emitFile({ type: "asset", fileName: file, source: html });
      }
    },
  };
}

export default defineConfig({
  base: "/",
  plugins: [locales()],
  build: { outDir: "dist", emptyOutDir: true, target: "es2022" },
});
