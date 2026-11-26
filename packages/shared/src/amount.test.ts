import { describe, expect, it } from "vitest";
import { parseSpokenAmount } from "./amount.js";
import { gramToNano } from "./nano.js";

// Thirty phrases a merchant (or the STT engine transcribing them) could produce, with the exact GRAM amount expected.
const PHRASES: ReadonlyArray<readonly [string, string]> = [
  ["0.05", "0.05"],
  ["0.05 GRAM", "0.05"],
  [".05", "0.05"],
  ["Charge 0.10 grams, please.", "0.1"],
  ["five cents", "0.05"],
  ["one cent", "0.01"],
  ["ten cents", "0.1"],
  ["twenty-five cents", "0.25"],
  ["zero point zero five", "0.05"],
  ["point zero five", "0.05"],
  ["point oh three", "0.03"],
  ["twelve point five", "12.5"],
  ["one point two six", "1.26"],
  ["twelve fifty", "12.5"],
  ["twelve oh five", "12.05"],
  ["one fifty", "1.5"],
  ["twenty fifty", "20.5"],
  ["two ninety-nine", "2.99"],
  ["five", "5"],
  ["twelve", "12"],
  ["forty two", "42"],
  ["one hundred", "100"],
  ["one hundred and five", "105"],
  ["two hundred fifty", "250"],
  ["one gram and five cents", "1.05"],
  ["Um, three test gram", "3"],
  ["12 50", "12.5"],
  ["12", "12"],
  ["0.000000001", "0.000000001"],
  ["Point 05.", "0.05"],
];

describe("parseSpokenAmount", () => {
  it("has thirty reference phrases", () => {
    expect(PHRASES).toHaveLength(30);
  });

  it.each(PHRASES)("%s → %s GRAM", (phrase, gram) => {
    expect(parseSpokenAmount(phrase)).toEqual({ ok: true, nano: gramToNano(gram) });
  });

  it("refuses to guess at ambiguous or foreign input", () => {
    for (const bad of [
      "five six",
      "twelve five",
      "one two three",
      "twelve point fifty",
      "a dollar",
      "half",
      "zero",
      "0.05 0.03",
      "five and",
      "oh five",
      "one hundred and",
      "twelve thousand",
      "1e-2",
      "five banana",
    ]) {
      expect(parseSpokenAmount(bad), bad).toEqual({ ok: false, reason: "unclear" });
    }
    expect(parseSpokenAmount("  ")).toEqual({ ok: false, reason: "empty" });
    expect(parseSpokenAmount("um please")).toEqual({ ok: false, reason: "empty" });
  });

  it("rejects amounts outside the shop range instead of clamping them", () => {
    const range = { min: gramToNano("0.01"), max: gramToNano("0.10") };
    expect(parseSpokenAmount("five cents", range)).toEqual({ ok: true, nano: gramToNano("0.05") });
    expect(parseSpokenAmount("twelve fifty", range)).toEqual({ ok: false, reason: "out_of_range" });
    expect(parseSpokenAmount("0.001", range)).toEqual({ ok: false, reason: "out_of_range" });
    expect(parseSpokenAmount("0.10", range)).toEqual({ ok: true, nano: range.max });
  });
});
