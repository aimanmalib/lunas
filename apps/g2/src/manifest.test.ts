// app.json against the Even Hub CLI rules (evenhub-cli 0.2.0 schema) and PRD §4.12 / H9: the reviewer checklist without hardware.
import { readFileSync } from "node:fs";
import { parse } from "smol-toml";
import { describe, expect, it } from "vitest";

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), "utf8");
const app = JSON.parse(read("../app.json")) as {
  package_id: string;
  edition: string;
  name: string;
  version: string;
  min_sdk_version: string;
  entrypoint: string;
  permissions: { name: string; desc: string; whitelist?: string[] }[];
  supported_languages: string[];
};
const pkg = JSON.parse(read("../package.json")) as { version: string; dependencies: Record<string, string> };
const config = parse(read("../../../config/lunas.toml")) as { links: { public_origin: string } };

describe("apps/g2/app.json", () => {
  it("matches the CLI schema: package id, edition, x.y.z version, name ≤ 20, known languages", () => {
    expect(app.package_id).toMatch(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/);
    expect(app.edition).toBe("202601");
    expect(app.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(app.version).toBe(pkg.version);
    expect(app.name.length).toBeLessThanOrEqual(20);
    expect(app.name.toLowerCase()).not.toContain("even"); // reviewer rule (H9)
    for (const l of app.supported_languages) expect(["en", "de", "fr", "es", "it", "zh", "ja", "ko"]).toContain(l);
  });

  it("targets the SDK the app is built with and the entry Vite emits", () => {
    expect(app.min_sdk_version).toBe(pkg.dependencies["@evenrealities/even_hub_sdk"]);
    expect(app.entrypoint).toBe("index.html");
    expect(read("../index.html")).toContain("<script");
  });

  it("declares only permissions it uses; network is whitelisted to exactly the public origin", () => {
    // g2-microphone since voice ships (ADR-0046): hold-to-speak and "Say amount" use the glasses' microphone.
    expect(app.permissions.map((p) => p.name)).toEqual(["network", "g2-microphone"]);
    const net = app.permissions.find((p) => p.name === "network");
    expect(net?.whitelist).toEqual([config.links.public_origin]);
    for (const p of app.permissions) expect(p.desc.length).toBeGreaterThan(0);
    for (const p of app.permissions) expect(p.desc.length).toBeLessThanOrEqual(300);
  });
});
