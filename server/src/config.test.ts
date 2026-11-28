import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadConfig, parseConfig } from "./config.js";

const file = new URL("../../config/lunas.toml", import.meta.url);
const text = readFileSync(file, "utf8");

describe("config/lunas.toml", () => {
  it("parses against the schema and stays on testnet for the demo", () => {
    const c = loadConfig(file.pathname);
    expect(c.demo.network).toBe("testnet");
    expect(c.networks.mainnet.read_only).toBe(true);
    expect(c.demo.shop.presets.length).toBeGreaterThan(0);
  });

  it("rejects float-like amounts and inverted limits", () => {
    expect(() => parseConfig(text.replace(/min_amount = "[^"]*"/, 'min_amount = "1e-2"'))).toThrow();
    expect(() => parseConfig(text.replace(/min_amount = "[^"]*"/, 'min_amount = "99"'))).toThrow(/min_amount|preset/);
  });

  it("refuses a demo that is not on testnet", () => {
    expect(() => parseConfig(text.replace('network = "testnet"', 'network = "mainnet"'))).toThrow();
  });

  // JB5 / ADR-0038: an idle shop is polled every idle_poll_ms, so a shorter offline threshold reports a healthy watcher as offline.
  it("keeps the offline threshold above the idle poll interval, with margin for one late or retried poll", () => {
    const c = loadConfig(file.pathname);
    expect(c.watcher.offline_after_s * 1000).toBeGreaterThan(c.watcher.idle_poll_ms);
    expect(c.watcher.offline_after_s * 1000).toBeGreaterThanOrEqual(2 * c.watcher.idle_poll_ms + 5000);
  });

  // JB5 / ADR-0038: the uptime pay loop's own device must retire before it can hit the per-shop daily demo cap.
  it("keeps the uptime pay loop under the per-shop daily demo cap for one device's lifetime", () => {
    const c = loadConfig(file.pathname);
    const paysPerDevice = Math.ceil(c.uptime.device_max_age_s / c.uptime.pay_every_s);
    expect(paysPerDevice).toBeLessThan(c.demo.pays_per_day_per_device);
  });
});

describe("withEnv", () => {
  it("overrides chain, port and host only, and still validates", async () => {
    const { withEnv } = await import("./config.js");
    const c = loadConfig(file.pathname);
    const o = withEnv(c, { LUNAS_CHAIN: "fake", LUNAS_PORT: "18787", LUNAS_HOST: "127.0.0.1" });
    expect(o.watcher.chain).toBe("fake");
    expect(o.server).toMatchObject({ port: 18787, host: "127.0.0.1" });
    expect(withEnv(c, {})).toEqual(c);
    expect(() => withEnv(c, { LUNAS_CHAIN: "mainnet" })).toThrow();
  });

  it("LUNAS_FAKE_INDEX_LAG_S sets the fake chain's index lag (local screenshots of the late notice)", async () => {
    const { withEnv } = await import("./config.js");
    const c = loadConfig(file.pathname);
    expect(withEnv(c, { LUNAS_FAKE_INDEX_LAG_S: "40" }).watcher.fake_index_lag_s).toBe(40);
    expect(() => withEnv(c, { LUNAS_FAKE_INDEX_LAG_S: "-1" })).toThrow();
  });
});
