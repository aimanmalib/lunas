import { initialLens, reduceLens, wordCount, type LensState } from "@lunas/shared";
import { describe, expect, it } from "vitest";
import en from "../../../locales/en.json" with { type: "json" };
import ms from "../../../locales/ms.json" with { type: "json" };
import { LENS, LIST, LIST_HINT, SLOTS, layoutKey, lensView, menuLabels } from "./lens-view.js";

const ctx = (messages: Record<string, string>) => ({
  messages,
  shopName: "Fixture Shop",
  network: "testnet" as const,
  now: 0,
  tick: 0,
  today: { count: 2, totalNano: 50_000_000n },
  presetLabels: new Map([[20_000_000n, "Fixture"]]),
});
const at = (screen: LensState["screen"]): LensState => ({ ...initialLens([20_000_000n]), screen });

describe("lens layout", () => {
  it("has exactly one event-capture container per page and fits the 576 x 288 lens", () => {
    expect(SLOTS.filter((s) => s.capture)).toHaveLength(1);
    for (const s of [...SLOTS, LIST, LIST_HINT]) {
      expect(s.x + s.width).toBeLessThanOrEqual(LENS.width);
      expect(s.y + s.height).toBeLessThanOrEqual(LENS.height);
    }
    expect(LIST.y + LIST.height).toBeLessThanOrEqual(LIST_HINT.y);
  });

  it("uses a list for PICK, a framed page for PAID and the plain text page otherwise", () => {
    const pick = lensView(at("PICK"), ctx(en));
    expect(pick.layout).toBe("list");
    expect(pick.layout === "list" && pick.items).not.toContain(en["screen.pick.say_amount"]);
    const pickVoice = lensView({ ...at("PICK"), voice: true }, ctx(en));
    expect(pickVoice.layout === "list" && pickVoice.items.at(-1)).toBe(en["screen.pick.say_amount"]);
    const paid = reduceLens(at("WAITING"), { type: "paid", payment: { amountNano: 20_000_000n, from: "0QAgCustomerKZhK", simulated: false } }).state;
    expect(lensView(paid, ctx(en))).toMatchObject({ layout: "text", framed: true });
    expect(lensView(at("READY"), ctx(en))).toMatchObject({ layout: "text", framed: false });
  });

  it("keeps every text screen within 14 words in both languages", () => {
    for (const m of [en, ms]) {
      for (const screen of ["BOOT", "READY", "LISTEN", "EXPIRED", "OFFLINE"] as const) {
        const v = lensView(at(screen), ctx(m));
        if (v.layout === "text") expect(wordCount(v.lines)).toBeLessThanOrEqual(14);
      }
    }
  });

  it("rebuilds only when the layout or the menu changes", () => {
    const menu = menuLabels(en, ["new_charge", "language"]);
    const ready = lensView(at("READY"), ctx(en));
    const boot = lensView(at("BOOT"), ctx(en));
    expect(layoutKey(ready, menu)).toBe(layoutKey(boot, menu));
    expect(layoutKey(ready, menu)).not.toBe(layoutKey(ready, menuLabels(ms, ["new_charge", "language"])));
    expect(layoutKey(ready, menu)).not.toBe(layoutKey(lensView(at("PICK"), ctx(en)), menu));
    for (const label of [...menu, ...menuLabels(ms, ["new_charge", "cancel_charge", "today_total", "language"])]) {
      expect(new TextEncoder().encode(label).length).toBeLessThanOrEqual(32); // firmware menu label limit
    }
  });
});
