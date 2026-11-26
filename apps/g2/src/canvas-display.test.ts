import { describe, expect, it } from "vitest";
import { drawLens, type Pen } from "./canvas-display.js";
import { LENS, PAID_FRAME, SLOTS, type LensView } from "./lens-view.js";

function recorder() {
  const texts: { text: string; alpha: number }[] = [];
  const rects: { kind: string; x: number; y: number; w: number; h: number }[] = [];
  const pen: Pen = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    fillRect: (x, y, w, h) => rects.push({ kind: "fill", x, y, w, h }),
    strokeRect: (x, y, w, h) => rects.push({ kind: "stroke", x, y, w, h }),
    fillText(text) {
      texts.push({ text, alpha: this.globalAlpha });
    },
    measureText: (text) => ({ width: text.length * 10 }),
  };
  return { pen, texts, rects };
}
const look = { ink: "#000", glow: "#3cfa44", font: "sans-serif" };
const lines = { main: "PAID 0.02 test GRAM", second: "from kQ…ab · 2 s", third: "", hint: "tap: next" };

describe("drawLens", () => {
  it("clears the whole lens, writes each non-empty slot, main brightest, hint dimmest", () => {
    const r = recorder();
    drawLens(r.pen, { layout: "text", framed: false, lines }, 0, look);
    expect(r.rects[0]).toEqual({ kind: "fill", x: 0, y: 0, w: LENS.width, h: LENS.height });
    expect(r.texts.map((t) => t.text)).toEqual([lines.main, lines.second, lines.hint]);
    const [main, second, hint] = r.texts.map((t) => t.alpha);
    expect(main).toBe(1);
    expect(second).toBeLessThan(main ?? 0);
    expect(hint).toBeLessThan(second ?? 0);
    expect(r.rects.filter((x) => x.kind === "stroke")).toEqual([]);
  });

  it("frames PAID around the main slot", () => {
    const r = recorder();
    drawLens(r.pen, { layout: "text", framed: true, lines }, 0, look);
    const main = SLOTS[0];
    expect(r.rects.filter((x) => x.kind === "stroke")).toEqual([{ kind: "stroke", x: main.x, y: main.y, w: main.width, h: main.height }]);
    expect(PAID_FRAME.borderWidth).toBeGreaterThan(0);
  });

  it("draws the list window around the selected row and boxes only that row", () => {
    const items = Array.from({ length: 8 }, (_, i) => `item ${i}`);
    const view: LensView = { layout: "list", items, hint: "tap: charge" };
    const r = recorder();
    drawLens(r.pen, view, 6, look);
    const drawn = r.texts.map((t) => t.text);
    expect(drawn).toContain("item 6");
    expect(drawn).not.toContain("item 0");
    expect(drawn.at(-1)).toBe("tap: charge");
    expect(r.rects.filter((x) => x.kind === "stroke")).toHaveLength(1);
  });
});
