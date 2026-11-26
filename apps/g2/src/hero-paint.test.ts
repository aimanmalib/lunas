import type { LensHero } from "@lunas/shared";
import { describe, expect, it } from "vitest";
import { drawLens } from "./canvas-display.js";
import { BAND, BAND_HALVES, HALF_WIDTH, HERO_TYPE, paintHero } from "./hero-paint.js";
import { HERO_SLOTS, LENS } from "./lens-view.js";
import { fontPx, penLog, type PenCall } from "./testing/pen-log.js";

const paid: LensHero = { word: "PAID", amount: "0.02", asset: "test GRAM", decided: true };
const waiting: LensHero = { word: "WAITING", amount: "0.02", asset: "test GRAM", decided: false };
const look = { ink: "#000", glow: "#3cfa44", font: "sans-serif" };
const lines = { main: "PAID 0.02 test GRAM", second: "from 0Q…ab12", third: "", hint: "tap: next" };

/** A call without its colour, moved by (dx, dy): what must match between the glasses bitmap and the preview. */
function shape(c: PenCall, dx: number, dy: number) {
  const a = [...c.args];
  if (c.op === "fillText") {
    a[1] = Number(a[1]) - dx;
    a[2] = Number(a[2]) - dy;
  } else {
    a[0] = Number(a[0]) - dx;
    a[1] = Number(a[1]) - dy;
  }
  return { op: c.op, args: a, font: c.font, alpha: c.alpha, lineWidth: c.lineWidth };
}

describe("big-type band", () => {
  it("fits the SDK image limits: two halves of at most 288 x 144 covering the band, above the text under it", () => {
    expect(HALF_WIDTH).toBeLessThanOrEqual(288);
    expect(BAND.height).toBeLessThanOrEqual(144);
    expect(BAND_HALVES.map((h) => h.x)).toEqual([0, HALF_WIDTH]);
    expect(BAND_HALVES.length * HALF_WIDTH).toBe(BAND.width);
    expect(BAND.x + BAND.width).toBeLessThanOrEqual(LENS.width);
    expect(BAND.y + BAND.height).toBeLessThanOrEqual(HERO_SLOTS[0].y);
    expect(HERO_SLOTS.filter((s) => s.capture)).toHaveLength(1);
    for (const s of HERO_SLOTS) expect(s.y + s.height).toBeLessThanOrEqual(LENS.height);
  });

  it("the preview draws exactly the glasses' band, at the band's place on the lens (same painter)", () => {
    for (const hero of [paid, waiting]) {
      const glasses = penLog();
      paintHero(glasses.pen, hero, 0, 0, { ink: "#000", glow: "#fff" });
      const preview = penLog();
      drawLens(preview.pen, { layout: "text", framed: hero.decided, lines, hero }, 0, look);
      // Preview call 0 clears the whole lens; the band follows.
      const band = preview.calls.slice(1, 1 + glasses.calls.length).map((c) => shape(c, BAND.x, BAND.y));
      expect(band).toEqual(glasses.calls.map((c) => shape(c, 0, 0)));
      expect(glasses.calls.filter((c) => c.op === "fillText").every((c) => c.fill === "#fff")).toBe(true);
    }
  });

  it("PAID and the amount are drawn far larger than the hint; WAITING keeps the amount big and the word small", () => {
    const hintPx = 18;
    for (const hero of [paid, waiting]) {
      const r = penLog();
      paintHero(r.pen, hero, 0, 0, { ink: "#000", glow: "#fff" });
      const text = (s: string) => r.calls.find((c) => c.op === "fillText" && c.args[0] === s);
      expect(fontPx(text(hero.amount)?.font ?? "")).toBeGreaterThanOrEqual(3 * hintPx);
      const word = text(hero.word);
      if (hero.decided) {
        expect(fontPx(word?.font ?? "")).toBeGreaterThanOrEqual(3 * hintPx);
        expect(word?.alpha).toBe(1);
      } else {
        expect(fontPx(word?.font ?? "")).toBeLessThan(fontPx(text(hero.amount)?.font ?? ""));
        expect(word?.alpha).toBeLessThan(1);
      }
    }
  });

  it("frames PAID only", () => {
    for (const hero of [paid, waiting]) {
      const r = penLog();
      paintHero(r.pen, hero, 0, 0, { ink: "#000", glow: "#fff" });
      expect(r.calls.filter((c) => c.op === "strokeRect")).toHaveLength(hero.decided ? 1 : 0);
    }
  });

  it("shrinks a long amount instead of overlapping the word or leaving the band", () => {
    const r = penLog();
    const hero = { ...paid, amount: "12345.678901" };
    paintHero(r.pen, hero, 0, 0, { ink: "#000", glow: "#fff" });
    const amount = r.calls.find((c) => c.args[0] === hero.amount);
    const word = r.calls.find((c) => c.args[0] === hero.word);
    const px = fontPx(amount?.font ?? "");
    expect(px).toBeLessThan(HERO_TYPE.amountPx);
    expect(px).toBeGreaterThanOrEqual(HERO_TYPE.amountMinPx);
    const wordEnd = Number(word?.args[1]) + hero.word.length * fontPx(word?.font ?? "") * 0.6;
    expect(Number(amount?.args[1])).toBeGreaterThanOrEqual(wordEnd);
    expect(Number(amount?.args[1]) + Number(amount?.args[3])).toBeLessThanOrEqual(BAND.width);
  });
});
