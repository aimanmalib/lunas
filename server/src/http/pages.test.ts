import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { config, harness } from "../testing/harness.js";
import { tonConnectManifest } from "./pages.js";

// Fixture builds in a temp dir: the real dist folders are build output and do not exist in a clean clone.
const dir = mkdtempSync(join(tmpdir(), "lunas-pages-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const web = join(dir, "web");
const g2 = join(dir, "g2");
for (const d of [join(web, "assets"), join(web, "ms"), join(g2, "assets")]) mkdirSync(d, { recursive: true });
writeFileSync(join(web, "index.html"), "<!doctype html><title>web fixture</title>");
writeFileSync(join(web, "assets", "a-123.js"), "export {}");
writeFileSync(join(web, "ms", "index.html"), "<!doctype html><title>ms fixture</title>");
writeFileSync(join(g2, "index.html"), "<!doctype html><title>g2 fixture</title>");

async function withPages(roots = { web, g2, appName: "Fixture" }) {
  const h = await harness({ pages: roots });
  return h;
}

describe("pages on the public origin", () => {
  it("serves the landing at / and the glasses app at /g2/, next to the API", async () => {
    const h = await withPages();
    try {
      const root = await h.app.inject({ url: "/" });
      expect(root.statusCode).toBe(200);
      expect(root.body).toContain("web fixture");
      expect(root.headers["cache-control"]).toMatch(/no-cache/);
      expect(root.headers["x-content-type-options"]).toBe("nosniff");
      expect(root.headers["referrer-policy"]).toBeTruthy();
      const lens = await h.app.inject({ url: "/g2/" });
      expect(lens.body).toContain("g2 fixture");
      expect((await h.app.inject({ url: "/g2" })).headers.location).toBe("/g2/");
      const asset = await h.app.inject({ url: "/assets/a-123.js" });
      expect(asset.headers["cache-control"]).toMatch(/immutable/);
      expect((await h.app.inject({ url: "/api/health" })).json()).toMatchObject({ ok: true });
      expect((await h.app.inject({ url: "/ms/" })).body).toContain("ms fixture");
      expect((await h.app.inject({ url: "/ms" })).headers.location).toBe("/ms/");
      expect((await h.app.inject({ url: "/nope.html" })).statusCode).toBe(404);
    } finally {
      await h.app.close();
    }
  });

  it("starts without builds (API only) and still answers the manifest", async () => {
    const h = await withPages({ web: join(dir, "missing-web"), g2: join(dir, "missing-g2"), appName: "Fixture" });
    try {
      expect((await h.app.inject({ url: "/" })).statusCode).toBe(404);
      const m = await h.app.inject({ url: "/tonconnect-manifest.json" });
      expect(m.statusCode).toBe(200);
      expect(m.json()).toEqual(tonConnectManifest(config, "Fixture"));
    } finally {
      await h.app.close();
    }
  });
});

describe("tonConnectManifest", () => {
  it("builds absolute https URLs on the configured origin", () => {
    const m = tonConnectManifest(config, "Fixture");
    expect(m.name).toBe("Fixture");
    for (const u of [m.url, m.iconUrl, m.termsOfUseUrl, m.privacyPolicyUrl]) expect(u).toMatch(/^https:\/\/[^/]+/);
    expect(m.iconUrl.startsWith(m.url + "/")).toBe(true);
    expect(tonConnectManifest({ ...config, links: { ...config.links, public_origin: "https://x.test/" } }, "F").url).toBe(
      "https://x.test",
    );
  });
});
