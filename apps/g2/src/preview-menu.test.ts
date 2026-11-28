import { readFileSync } from "node:fs";
import { parse } from "smol-toml";
import { describe, expect, it } from "vitest";
import en from "../../../locales/en.json" with { type: "json" };
import ms from "../../../locales/ms.json" with { type: "json" };
import { settingsFromToml } from "./settings.js";

// The browser preview must reach every glasses menu item (ADR-0037): without it Pair shop, and so the Telegram receipt,
// needed real G2 hardware.
const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");
const toml = parse(read("../../../config/lunas.toml")) as Record<string, unknown>;

describe("browser preview glasses menu", () => {
  it("has a labelled menu container that preview.ts fills from the configured menu", () => {
    const html = read("../preview.html");
    expect(html).toMatch(/<div class="pv__menu" role="group" aria-labelledby="pv-menu-title">/);
    expect(html).toContain('id="menu"');
    const ts = read("./preview.ts");
    expect(ts).toMatch(/for \(const item of settings\.menu\)/);
    expect(ts).toContain('app.dispatch({ type: "menu", item })');
  });

  it("names every configured item in both languages, Pair shop included", () => {
    const menu = settingsFromToml(toml, undefined, "sim@1").menu;
    expect(menu).toContain("pair_shop");
    for (const m of [en, ms] as Record<string, string>[]) {
      expect(m["preview.menu"]).toBeTruthy();
      for (const item of menu) expect(m[`menu.${item}`]).toBeTruthy();
    }
  });
});
