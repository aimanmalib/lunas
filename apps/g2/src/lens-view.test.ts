import { initialLens, reduceLens, wordCount, type LensState } from "@lunas/shared";
import { describe, expect, it } from "vitest";
import en from "../../../locales/en.json" with { type: "json" };
import ms from "../../../locales/ms.json" with { type: "json" };
import { LENS, LIST, LIST_HINT, SLOTS, layoutKey, lensView, menuLabels, plainView } from "./lens-view.js";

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

  it("adds the big-type band to WAITING and PAID only when big_type is on, never with a SIMULATED word in it", () => {
    const charge = { code: "AB12", amountNano: 20_000_000n, receivedNano: 0n, expiresAt: 180_000 };
    const waiting = reduceLens(at("READY"), { type: "charge_open", charge }).state;
    const paid = reduceLens(waiting, { type: "paid", payment: { amountNano: 20_000_000n, from: "0QAgCustomerKZhK", simulated: true } }).state;
    for (const m of [en, ms]) {
      const w = lensView(waiting, ctx(m), true);
      const p = lensView(paid, ctx(m), true);
      expect(w.layout === "text" && w.hero).toEqual({ word: m["screen.waiting.word"], amount: "0.02", asset: m["asset.test"], decided: false });
      expect(p.layout === "text" && p.hero).toEqual({ word: m["screen.paid.word"], amount: "0.02", asset: m["asset.test"], decided: true });
      expect(JSON.stringify(p.layout === "text" && p.hero)).not.toContain(m["mode.simulated"]);
      // The SIMULATED label stays on the second line, under the band.
      expect(p.layout === "text" && p.lines.second).toContain(m["mode.simulated"]);
      expect(lensView(paid, ctx(m), false)).not.toHaveProperty("hero");
      expect(lensView(at("READY"), ctx(m), true)).not.toHaveProperty("hero");
      expect(plainView(p)).toEqual(lensView(paid, ctx(m), false));
    }
    const menu = menuLabels(en, ["new_charge"]);
    // WAITING → PAID on the band is an in-place update (images + text), not a page rebuild.
    expect(layoutKey(lensView(waiting, ctx(en), true), menu)).toBe(layoutKey(lensView(paid, ctx(en), true), menu));
    expect(layoutKey(lensView(paid, ctx(en), true), menu)).not.toBe(layoutKey(lensView(paid, ctx(en), false), menu));
  });
});
