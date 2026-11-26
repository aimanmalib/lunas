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
});
