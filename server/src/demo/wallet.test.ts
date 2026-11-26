import { describe, expect, it } from "vitest";
import { Address } from "@ton/core";
import { demoWallet, isValidMnemonic, newMnemonic, testnetAddress } from "./wallet.js";

describe("demo wallets (testnet v5r1)", () => {
  it("generates a valid 24-word mnemonic and derives the same testnet address every time", async () => {
    const m = await newMnemonic();
    expect(m.split(" ")).toHaveLength(24);
    expect(await isValidMnemonic(m)).toBe(true);
    const a = testnetAddress((await demoWallet(m)).address);
    const b = testnetAddress((await demoWallet(`  ${m}  `)).address);
    expect(a).toBe(b);
    // Non-bounceable test-only user-friendly addresses start with 0Q.
    expect(a.startsWith("0Q")).toBe(true);
    expect(Address.parseFriendly(a).isTestOnly).toBe(true);
  });

  it("rejects a mnemonic that is not 24 valid TON words", async () => {
    expect(await isValidMnemonic("one two three")).toBe(false);
    await expect(demoWallet("one two three")).rejects.toThrow(/24-word/);
  });
});
