import { describe, expect, it } from "vitest";
import { gramToNano, nanoToGram } from "./nano.js";

describe("gramToNano / nanoToGram", () => {
  it("converts exact decimals", () => {
    expect(gramToNano("0.05")).toBe(50_000_000n);
    expect(gramToNano("1")).toBe(1_000_000_000n);
    expect(gramToNano("0.000000001")).toBe(1n);
    expect(nanoToGram(50_000_000n)).toBe("0.05");
    expect(nanoToGram(1_000_000_000n)).toBe("1");
    expect(nanoToGram(0n)).toBe("0");
  });

  it("rejects floats in disguise and junk", () => {
    for (const bad of ["", "1e-2", "-1", "0.0000000001", ".5", "1.", "0,05", " 1"]) {
      expect(() => gramToNano(bad), bad).toThrow();
    }
    expect(() => nanoToGram(-1n)).toThrow();
  });

  it("round-trips across the nano range", () => {
    for (let i = 0n; i < 3_000_000_000n; i += 7_919_131n) {
      expect(gramToNano(nanoToGram(i))).toBe(i);
    }
  });
});
