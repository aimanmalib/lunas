import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareLocales, placeholders, t, type Messages } from "./i18n.js";

const load = (lang: string): Messages =>
  JSON.parse(readFileSync(new URL(`../../../locales/${lang}.json`, import.meta.url), "utf8")) as Messages;

describe("t", () => {
  const messages: Messages = { "a.b": "WAITING {amount} {asset}", plain: "READY" };

  it("fills placeholders, including bigint values", () => {
    expect(t(messages, "a.b", { amount: "0.05", asset: "test GRAM" })).toBe("WAITING 0.05 test GRAM");
    expect(t(messages, "a.b", { amount: 50_000_000n, asset: "x" })).toBe("WAITING 50000000 x");
  });

  it("leaves unknown placeholders visible and returns the key when missing", () => {
    expect(t(messages, "a.b", { amount: "1" })).toBe("WAITING 1 {asset}");
    expect(t(messages, "nope")).toBe("nope");
    expect(t(messages, "plain")).toBe("READY");
  });
});

describe("compareLocales", () => {
  it("reports missing, extra and placeholder drift", () => {
    expect(compareLocales({ a: "{x}", b: "y" }, { a: "{z}", c: "q" })).toEqual([
      "placeholders differ: a (x vs z)",
      "missing: b",
      "extra: c",
    ]);
    expect(placeholders("{b} and {a}")).toEqual(["a", "b"]);
  });
});

describe("locale files", () => {
  it("en and ms have the same keys and the same placeholders", () => {
    expect(compareLocales(load("en"), load("ms"))).toEqual([]);
  });

  it("every value is a non-empty string", () => {
    for (const lang of ["en", "ms"]) {
      for (const [key, value] of Object.entries(load(lang))) {
        expect(typeof value, `${lang}:${key}`).toBe("string");
        expect(value.trim().length, `${lang}:${key}`).toBeGreaterThan(0);
      }
    }
  });
});
