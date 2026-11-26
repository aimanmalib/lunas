import { describe, expect, it } from "vitest";
import en from "../../../locales/en.json" with { type: "json" };
import ms from "../../../locales/ms.json" with { type: "json" };
import { LENS, SLOTS, screenText, wordCount, type ScreenName } from "./screens.js";

const screens: ScreenName[] = ["BOOT", "READY"];
const ctx = { shopName: "Fixture Shop" };

describe("lens layout", () => {
  it("has exactly one event-capture slot and fits the 576 x 288 lens", () => {
    expect(SLOTS.filter((s) => s.capture)).toHaveLength(1);
    for (const s of SLOTS) {
      expect(s.x + s.width).toBeLessThanOrEqual(LENS.width);
      expect(s.y + s.height).toBeLessThanOrEqual(LENS.height);
      expect(s.brightness).toBeGreaterThanOrEqual(0);
      expect(s.brightness).toBeLessThanOrEqual(4);
    }
  });

  it("uses brightness 4 for the main line, 2 for secondary and 1 for the hint", () => {
    expect(SLOTS.map((s) => s.brightness)).toEqual([4, 2, 2, 1]);
  });
});

describe.each([
  ["en", en],
  ["ms", ms],
])("screen text (%s)", (_lang, messages) => {
  it.each(screens)("%s has no unresolved key or placeholder and at most 14 words", (screen) => {
    const text = screenText(screen, messages, ctx);
    for (const line of Object.values(text)) {
      expect(line).not.toMatch(/\{[a-z_]+\}/);
      expect(line).not.toMatch(/^screen\./);
    }
    expect(text.main).not.toBe("");
    expect(wordCount(text)).toBeLessThanOrEqual(14);
  });

  it("READY names the shop and labels testnet money", () => {
    const text = screenText("READY", messages, ctx);
    expect(text.second).toContain("Fixture Shop");
    expect(text.third).toBe(messages["asset.test"]);
  });
});
