import type { EvenAppBridge } from "@evenrealities/even_hub_sdk";
import type { LensHero } from "@lunas/shared";
import { describe, expect, it } from "vitest";
import { EvenDisplay, type BandPainter } from "./even-display.js";
import type { LensView } from "./lens-view.js";

type Call = { method: string; data: Record<string, unknown> };

function fakeBridge(imageResult = "success") {
  const calls: Call[] = [];
  const bridge = {
    createStartUpPageContainer: (data: Record<string, unknown>) => (calls.push({ method: "create", data }), Promise.resolve(0)),
    rebuildPageContainer: (data: Record<string, unknown>) => (calls.push({ method: "rebuild", data }), Promise.resolve(true)),
    textContainerUpgrade: (data: Record<string, unknown>) => (calls.push({ method: "text", data }), Promise.resolve(true)),
    updateImageRawData: (data: Record<string, unknown>) => (calls.push({ method: "image", data }), Promise.resolve(imageResult)),
    onEvenHubEvent: () => () => undefined,
    shutDownPageContainer: () => Promise.resolve(true),
  };
  return { bridge: bridge as unknown as EvenAppBridge, calls };
}

const painted: LensHero[] = [];
const painter: BandPainter = (hero) => {
  painted.push(hero);
  return Promise.resolve([new Uint8Array([1, 2]), new Uint8Array([3])]);
};
const lines = (second: string) => ({ main: "WAITING 0.02 test GRAM", second, third: "●○", hint: "double-tap: cancel" });
const waiting = (second: string): LensView => ({
  layout: "text",
  framed: false,
  lines: lines(second),
  hero: { word: "WAITING", amount: "0.02", asset: "test GRAM", decided: false },
});
const paid: LensView = {
  layout: "text",
  framed: true,
  lines: { main: "■ PAID 0.02 test GRAM", second: "from 0Q…KZhK", third: "", hint: "tap: next" },
  hero: { word: "PAID", amount: "0.02", asset: "test GRAM", decided: true },
};
const count = (calls: Call[], method: string) => calls.filter((c) => c.method === method).length;

describe("EvenDisplay hero page", () => {
  it("builds two image halves over three text slots and sends the band once per change", async () => {
    painted.length = 0;
    const { bridge, calls } = fakeBridge();
    const d = new EvenDisplay(bridge, painter);
    await d.show(waiting("code AB12 · 2:59"), ["New charge"]);
    const page = calls[0]?.data as { imageObject: { width: number; height: number }[]; textObject: { isEventCapture: number }[]; containerTotalNum: number };
    expect(calls[0]?.method).toBe("create");
    expect(page.imageObject.map((i) => [i.width, i.height])).toEqual([[288, 144], [288, 144]]);
    expect(page.textObject).toHaveLength(3);
    expect(page.textObject.filter((t) => t.isEventCapture === 1)).toHaveLength(1);
    expect(page.containerTotalNum).toBe(5);
    expect(count(calls, "image")).toBe(2);

    await d.show(waiting("code AB12 · 2:58"), ["New charge"]); // countdown: text only
    expect(count(calls, "image")).toBe(2);
    expect(count(calls, "text")).toBe(1);

    await d.show(paid, ["New charge"]); // WAITING → PAID: same page, new band
    expect(count(calls, "rebuild")).toBe(0);
    expect(count(calls, "image")).toBe(4);
    expect(painted.map((h) => h.word)).toEqual(["WAITING", "PAID"]);
  });

  it("falls back to the plain framed text page when the glasses refuse the image, and stays there", async () => {
    const { bridge, calls } = fakeBridge("imageToGray4Failed");
    const d = new EvenDisplay(bridge, painter);
    await d.show(paid, ["New charge"]);
    const rebuilt = calls.find((c) => c.method === "rebuild")?.data as { imageObject: unknown[]; textObject: { content: string }[] };
    expect(rebuilt.imageObject).toEqual([]);
    expect(rebuilt.textObject.map((t) => t.content)).toEqual(Object.values(paid.lines));
    const images = count(calls, "image");
    await d.show(waiting("code AB12 · 2:59"), ["New charge"]);
    expect(count(calls, "image")).toBe(images);
  });

  it("never sends images without a painter (big_type off)", async () => {
    const { bridge, calls } = fakeBridge();
    await new EvenDisplay(bridge).show(paid, ["New charge"]);
    expect(count(calls, "image")).toBe(0);
    expect((calls[0]?.data as { textObject: unknown[] }).textObject).toHaveLength(4);
  });
});
