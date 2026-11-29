import { describe, expect, it } from "vitest";
import en from "../../../locales/en.json" with { type: "json" };
import ms from "../../../locales/ms.json" with { type: "json" };
import { initialLens, orderPresets, reduceLens, type Effect, type LensEvent, type LensState, type Screen } from "./lens.js";
import { GLYPH, clock, lensLines, pickItems, shortAddress, wordCount, type LensTextContext } from "./lens-text.js";

// Fixture amounts, not the owner's configured presets: the tests check behaviour, not shop data.
const A = 20_000_000n;
const B = 30_000_000n;
const C = 50_000_000n;
const NOW = 1_795_800_000_000;
const charge = { code: "L7K2", amountNano: C, receivedNano: 0n, expiresAt: NOW + 161_000 };
const payment = { amountNano: C, from: "0QAgItgd3MmIoJA9kFFCiN-ApR0JIXW5ZHallCy3y2pTKZhK", simulated: false };

function run(events: readonly LensEvent[], start: LensState = initialLens([A, B, C])): { state: LensState; effects: Effect[] } {
  let state = start;
  const effects: Effect[] = [];
  for (const e of events) {
    const step = reduceLens(state, e);
    state = step.state;
    effects.push(...step.effects);
  }
  return { state, effects };
}
const at = (screen: Screen, extra: Partial<LensState> = {}): LensState => ({ ...initialLens([A, B, C]), screen, ...extra });

describe("reduceLens", () => {
  it("boots to READY on connect and to OFFLINE when the server is unreachable", () => {
    expect(run([{ type: "connected" }]).state.screen).toBe("READY");
    expect(run([{ type: "offline" }]).state.screen).toBe("OFFLINE");
  });

  it("H4: a preset charge is armed in two inputs from READY (tap, tap)", () => {
    const { state, effects } = run([{ type: "connected" }, { type: "tap" }, { type: "tap" }]);
    expect(state.screen).toBe("PICK");
    expect(effects).toEqual([{ type: "create_charge", amountNano: A }]);
    expect(run([{ type: "charge_open", charge }], state).state.screen).toBe("WAITING");
  });

  it("puts the last used preset first so a repeat sale is tap, tap", () => {
    expect(orderPresets([A, B, C], C)).toEqual([C, A, B]);
    expect(orderPresets([A, B, C], 1n)).toEqual([A, B, C]);
    expect(orderPresets([A, B, C], null)).toEqual([A, B, C]);
  });

  it("voice off (default): hold does nothing, PICK stops at the last preset, no row starts listening (ADR-0024)", () => {
    expect(run([{ type: "hold" }], at("READY"))).toEqual({ state: at("READY"), effects: [] });
    const down = Array.from({ length: 6 }, () => ({ type: "scroll", step: 1 }) as const);
    const end = run(down, at("PICK"));
    expect(end.state.pick).toBe(2);
    expect(run([{ type: "tap" }], end.state).effects).toEqual([{ type: "create_charge", amountNano: C }]);
    expect(run([{ type: "select", index: 3 }], at("PICK"))).toEqual({ state: at("PICK"), effects: [] });
  });

  it("voice on: PICK scrolls within the list; the last row is Say amount and starts listening", () => {
    const { state, effects } = run([{ type: "scroll", step: -1 }, { type: "scroll", step: 1 }, { type: "scroll", step: 1 }, { type: "scroll", step: 1 }, { type: "scroll", step: 1 }, { type: "tap" }], at("PICK", { voice: true }));
    expect(state.screen).toBe("LISTEN");
    expect(effects).toEqual([{ type: "start_listen" }]);
    expect(run([{ type: "select", index: 1 }], at("PICK")).effects).toEqual([{ type: "create_charge", amountNano: B }]);
    expect(run([{ type: "double_tap" }], at("PICK")).state.screen).toBe("READY");
  });

  it("voice on: always goes through CONFIRM; a failed parse never charges", () => {
    const heard = run([{ type: "hold" }, { type: "voice", amountNano: C }], at("READY", { voice: true }));
    expect(heard.state).toMatchObject({ screen: "CONFIRM", pending: C, pendingLabel: null });
    const order = run([{ type: "hold" }, { type: "voice", amountNano: C, label: "2 x Teh tarik" }], at("READY", { voice: true }));
    expect(order.state).toMatchObject({ screen: "CONFIRM", pending: C, pendingLabel: "2 x Teh tarik" });
    expect(run([{ type: "swipe" }], order.state).state).toMatchObject({ screen: "READY", pendingLabel: null });
    expect(heard.effects.some((e) => e.type === "create_charge")).toBe(false);
    expect(run([{ type: "tap" }], heard.state).effects).toEqual([{ type: "create_charge", amountNano: C }]);
    expect(run([{ type: "swipe" }], heard.state).state.screen).toBe("READY");

    const missed = run([{ type: "hold" }, { type: "voice", amountNano: null }, { type: "tap" }, { type: "tap" }], at("READY", { voice: true }));
    expect(missed.effects.filter((e) => e.type === "create_charge")).toEqual([{ type: "create_charge", amountNano: A }]);
    expect(run([{ type: "hold" }, { type: "voice", amountNano: null }], at("READY", { voice: true })).state).toMatchObject({ screen: "LISTEN", listenFailed: true });
  });

  it("WAITING → SEEN → PAID → READY after the hold, or on tap", () => {
    const waiting = at("WAITING", { charge });
    const { state, effects } = run([{ type: "seen" }, { type: "paid", payment }], waiting);
    expect(state).toMatchObject({ screen: "PAID", charge: null, payment });
    expect(effects).toEqual([{ type: "start_paid_hold" }]);
    expect(run([{ type: "hold_elapsed" }], state).state.screen).toBe("READY");
    expect(run([{ type: "tap" }], state).state.screen).toBe("READY");
  });

  it("cancel asks first: double-tap → CANCEL, swipe keeps waiting, tap cancels", () => {
    const asked = run([{ type: "double_tap" }], at("WAITING", { charge })).state;
    expect(asked.screen).toBe("CANCEL");
    expect(run([{ type: "swipe" }], asked).state.screen).toBe("WAITING");
    const done = run([{ type: "tap" }], asked);
    expect(done.state).toMatchObject({ screen: "READY", charge: null });
    expect(done.effects).toEqual([{ type: "cancel_charge" }]);
    expect(run([{ type: "menu", item: "cancel_charge" }], at("WAITING", { charge })).state.screen).toBe("CANCEL");
    expect(run([{ type: "menu", item: "cancel_charge" }], at("READY")).state.screen).toBe("READY");
  });

  it("SHORT keeps the charge and the received amount; tap goes back to waiting for the rest", () => {
    const { state } = run([{ type: "short", receivedNano: B }], at("WAITING", { charge }));
    expect(state).toMatchObject({ screen: "SHORT", charge: { ...charge, receivedNano: B } });
    expect(run([{ type: "tap" }], state).state.screen).toBe("WAITING");
  });

  it("OFFLINE never keeps PAID on the lens; reconnecting resumes a still-open charge", () => {
    const paid = run([{ type: "paid", payment }], at("WAITING", { charge })).state;
    const off = run([{ type: "offline" }, { type: "connected" }], paid).state;
    expect(off).toMatchObject({ screen: "READY", payment: null });
    expect(run([{ type: "offline" }, { type: "connected" }], at("WAITING", { charge })).state.screen).toBe("WAITING");
  });

  it("RECEIVED never hides a charge the merchant is waiting on", () => {
    expect(run([{ type: "received", payment }], at("READY")).state.screen).toBe("RECEIVED");
    for (const screen of ["WAITING", "SEEN", "SHORT", "CANCEL", "PICK", "CONFIRM"] as const) {
      expect(run([{ type: "received", payment }], at(screen, { charge })).state.screen).toBe(screen);
    }
  });

  it("EXPIRED, PAIR and the menu", () => {
    expect(run([{ type: "expired" }, { type: "tap" }], at("WAITING", { charge })).state.screen).toBe("READY");
    const pair = run([{ type: "menu", item: "pair_shop" }, { type: "pair_code", code: "483 201" }], at("READY"));
    expect(pair.effects).toEqual([{ type: "request_pair_code" }]);
    expect(pair.state).toMatchObject({ screen: "PAIR", pairCode: "483 201" });
    expect(run([{ type: "paired" }], pair.state).state.screen).toBe("READY");
    expect(run([{ type: "menu", item: "language" }], at("READY")).effects).toEqual([{ type: "toggle_language" }]);
    expect(run([{ type: "menu", item: "new_charge" }], at("READY")).state.screen).toBe("PICK");
    expect(run([{ type: "double_tap" }], at("READY")).effects).toEqual([{ type: "exit_dialog" }]);
  });
});

describe("lens text", () => {
  const ctx = (messages: Record<string, string>, extra: Partial<LensTextContext> = {}): LensTextContext => ({
    messages,
    shopName: "Fixture Shop",
    network: "testnet",
    now: NOW,
    tick: 0,
    today: { count: 14, totalNano: 1_260_000_000n },
    presetLabels: new Map([[A, "Item A"], [B, "Item B"], [C, "Item C"]]),
    ...extra,
  });
  const ALL: readonly LensState[] = [
    at("BOOT"), at("READY"), at("LISTEN"), at("LISTEN", { listenFailed: true }), at("CONFIRM", { pending: C }),
    at("WAITING", { charge }), at("SEEN", { charge }), at("CANCEL", { charge }), at("SHORT", { charge: { ...charge, receivedNano: B } }),
    at("PAID", { payment }), at("PAID", { payment: { ...payment, simulated: true } }), at("RECEIVED", { payment }),
    at("EXPIRED"), at("OFFLINE"), at("PAIR", { pairCode: "483 201" }),
  ];

  for (const [lang, messages] of [["en", en], ["ms", ms]] as const) {
    it(`${lang}: every screen ≤ 14 words, no missing keys or empty main line`, () => {
      for (const s of ALL) {
        const text = lensLines(s, ctx(messages));
        expect(wordCount(text), `${lang} ${s.screen}`).toBeLessThanOrEqual(14);
        expect(text.main, s.screen).not.toBe("");
        expect(Object.values(text).join(" "), `${lang} ${s.screen}`).not.toMatch(/screen\.|asset\.|\{[a-z_]+\}/);
      }
    });

    it(`${lang}: every testnet screen that shows an amount says test GRAM (R10)`, () => {
      const asset = messages["asset.test"];
      for (const s of ALL) {
        const all = Object.values(lensLines(s, ctx(messages))).join(" ");
        if (/\d\.\d/.test(all)) expect(all, `${lang} ${s.screen}`).toContain(asset);
      }
      for (const row of pickItems(at("PICK"), ctx(messages)).slice(0, -1)) expect(row).toContain(asset);
    });
  }

  it("matches the PRD §4.4 examples in English", () => {
    const c = ctx(en);
    expect(lensLines(at("READY"), c)).toEqual({
      main: "READY",
      second: "Fixture Shop · testnet",
      third: "today 14 · 1.26 test GRAM",
      hint: "tap: charge",
    });
    expect(lensLines(at("READY", { voice: true }), c).hint).toBe("tap: charge · hold: say amount");
    expect(lensLines(at("WAITING", { charge }), c)).toMatchObject({ main: "WAITING 0.05 test GRAM", second: "code L7K2 · 2:41", third: GLYPH.markerA });
    expect(lensLines(at("WAITING", { charge }), ctx(en, { tick: 1 })).third).toBe(GLYPH.markerB);
    expect(lensLines(at("PAID", { payment }), c)).toMatchObject({ main: "■ PAID 0.05 test GRAM", second: "from 0Q…KZhK" });
    expect(lensLines(at("SHORT", { charge: { ...charge, receivedNano: B } }), c)).toMatchObject({ main: "SHORT 0.03 of 0.05", second: "ask for 0.02 more" });
    expect(pickItems(at("PICK"), c)).toEqual(["Item A · 0.02 test GRAM", "Item B · 0.03 test GRAM", "Item C · 0.05 test GRAM"]);
    expect(pickItems(at("PICK", { voice: true }), c).at(-1)).toBe("Say amount");
  });

  it("a late chain index replaces the WAITING / SEEN hint, never touches PAID (ADR-0035)", () => {
    for (const messages of [en, ms]) {
      const late = ctx(messages, { lagS: 217 });
      for (const screen of ["WAITING", "SEEN"] as const) {
        const text = lensLines(at(screen, { charge }), late);
        expect(text.hint, screen).toContain("217");
        expect(wordCount(text), screen).toBeLessThanOrEqual(14);
      }
      expect(Object.values(lensLines(at("PAID", { payment }), late)).join(" ")).not.toContain("217");
    }
    expect(lensLines(at("WAITING", { charge }), ctx(en, { lagS: 217 })).hint).toBe("testnet late 217 s · wait");
    expect(lensLines(at("WAITING", { charge }), ctx(en, { lagS: null })).hint).toBe("double-tap: cancel");
  });

  it("labels simulated payments SIMULATED and mainnet amounts plain GRAM", () => {
    expect(lensLines(at("PAID", { payment: { ...payment, simulated: true } }), ctx(en)).second).toMatch(/^SIMULATED · /);
    expect(lensLines(at("PAID", { payment: { ...payment, simulated: true } }), ctx(ms)).second).toMatch(/^SIMULASI · /);
    expect(lensLines(at("RECEIVED", { payment }), ctx(en, { network: "mainnet" })).main).toBe("RECEIVED 0.05 GRAM");
  });

  for (const [lang, messages] of [["en", en], ["ms", ms]] as const) {
    it(`${lang}: voice off = no speaking hint on any screen or PICK row; PAID carries no seconds figure (ADR-0024)`, () => {
      const speak = [messages["screen.pick.say_amount"], messages["screen.ready.hint_voice"]];
      const shown = [...ALL.filter((s) => s.screen !== "LISTEN").flatMap((s) => Object.values(lensLines(s, ctx(messages)))), ...pickItems(at("PICK"), ctx(messages))];
      for (const line of shown) for (const w of speak) expect(line).not.toContain(w);
      for (const p of [payment, { ...payment, simulated: true }]) expect(lensLines(at("PAID", { payment: p }), ctx(messages)).second).not.toMatch(/\d(\.\d)? s\b|–/);
    });
  }

  it("formats the countdown and the sender", () => {
    expect(clock(161)).toBe("2:41");
    expect(clock(-3)).toBe("0:00");
    expect(clock(59.9)).toBe("0:59");
    expect(shortAddress("0QAgItgd3MmIoJA9kFFCiN-ApR0JIXW5ZHallCy3y2pTKZhK")).toBe("0Q…KZhK");
    expect(shortAddress("short")).toBe("short");
  });
});
