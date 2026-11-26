import { readFileSync } from "node:fs";
import { parse } from "smol-toml";
import { describe, expect, it } from "vitest";
import { parseSettings, settingsFromToml } from "./settings.js";

const toml = parse(readFileSync(new URL("../../../config/lunas.toml", import.meta.url), "utf8")) as Record<string, unknown>;

describe("settings", () => {
  it("builds from config/lunas.toml, with the API on the public origin unless overridden", () => {
    const s = settingsFromToml(toml, undefined, "sim@1");
    const links = toml["links"] as { public_origin: string };
    expect(s.apiOrigin).toBe(links.public_origin);
    expect(s.menu.length).toBeGreaterThan(0);
    expect(settingsFromToml(toml, "http://host.docker.internal:18787", "sim@1").apiOrigin).toBe("http://host.docker.internal:18787");
  });

  it("a local build links the pay page and landing to the local server, not the hosted one (demo/run.sh)", () => {
    const s = settingsFromToml(toml, "http://localhost:8787", "sim@1");
    expect(s.publicOrigin).toBe("http://localhost:8787");
    expect(settingsFromToml(toml, undefined, "sim@1").publicOrigin).toBe((toml["links"] as { public_origin: string }).public_origin);
  });

  it("refuses a broken config instead of shipping a broken lens", () => {
    const good = settingsFromToml(toml, undefined, "sim@1");
    expect(() => parseSettings({ ...good, apiOrigin: "not a url" })).toThrow(/apiOrigin/);
    expect(() => parseSettings({ ...good, menu: ["dance"] })).toThrow(/menu/);
    expect(() => parseSettings({ ...good, markerS: 0 })).toThrow(/markerS/);
  });
});
