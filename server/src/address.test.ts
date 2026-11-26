import { Address } from "@ton/core";
import { describe, expect, it } from "vitest";
import { canonicalAddress, displayAddress, isAddress } from "./address.js";

const raw = `0:${"ab".repeat(32)}`;

describe("address forms", () => {
  it("maps every user-friendly variant of one address to the same raw form", () => {
    const a = Address.parse(raw);
    const forms = [true, false].flatMap((bounceable) =>
      [true, false].flatMap((testOnly) => [true, false].map((urlSafe) => a.toString({ bounceable, testOnly, urlSafe }))),
    );
    for (const f of forms) expect(canonicalAddress(f)).toBe(raw);
    expect(canonicalAddress(raw.toUpperCase())).toBe(raw);
  });

  it("refuses text that is not an address", () => {
    expect(isAddress("not an address")).toBe(false);
    expect(isAddress("")).toBe(false);
    expect(isAddress(raw)).toBe(true);
  });

  it("shows a non-bounceable test-only form on testnet and round-trips", () => {
    const shown = displayAddress(raw, "testnet");
    expect(Address.parseFriendly(shown).isTestOnly).toBe(true);
    expect(Address.parseFriendly(shown).isBounceable).toBe(false);
    expect(canonicalAddress(shown)).toBe(raw);
    expect(Address.parseFriendly(displayAddress(raw, "mainnet")).isTestOnly).toBe(false);
  });
});
