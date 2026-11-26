import { describe, expect, it } from "vitest";
import { qrSvg } from "./qr.js";

describe("qrSvg", () => {
  it("returns one scalable, decorative SVG (the wrapper carries the label)", () => {
    const svg = qrSvg("https://example.test/p/shop_1");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("viewBox=");
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).not.toContain("<description");
    expect(qrSvg("https://example.test/p/shop_2")).not.toBe(svg);
  });
});
