// The lens loop end to end without SDK or network: fake display, fake API (server JSON shapes), manual clock.
import { describe, expect, it } from "vitest";
import en from "../../../locales/en.json" with { type: "json" };
import ms from "../../../locales/ms.json" with { type: "json" };
import { Controller } from "./controller.js";
import { OS_EVENT } from "./events.js";
import { PrefsStore } from "./prefs.js";
import type { Settings } from "./settings.js";
import { FakeApi, FakeDisplay, FakeMic, ManualClock, MemoryKv, SHOP } from "./testing/fakes.js";

const settings: Settings = {
  apiOrigin: "http://api.test",
  publicOrigin: "https://lunas.test",
  markerS: 5,
  bridgeWaitMs: 1500,
  streamOfflineAfterS: 3,
  menu: ["new_charge", "cancel_charge", "today_total", "language"],
  autoPayDelayS: 3,
  voice: false,
  voiceMaxS: 5,
  bigType: false,
  simulatorPackage: "sim@1",
};

async function boot(o: { kv?: MemoryKv; autoPay?: boolean; voice?: boolean; menu?: Settings["menu"]; mic?: FakeMic } = {}) {
  const clock = new ManualClock();
  const display = new FakeDisplay();
  const api = new FakeApi(clock);
  const kv = o.kv ?? new MemoryKv();
  const lines: string[] = [];
  const app = new Controller({
    display,
    api,
    prefs: new PrefsStore([kv]),
    settings: { ...settings, voice: o.voice ?? settings.voice, menu: o.menu ?? settings.menu },
    messages: { en, ms },
    clock,
    defaultLanguage: "en",
    log: (l) => lines.push(l),
    ...(o.mic ? { mic: o.mic } : {}),
  });
  await app.start();
  if (o.autoPay === false) await app.setAutoPay(false);
  await app.settled();
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    await app.settled();
  };
  return { app, api, clock, display, kv, lines, flush };
}

const tap = { textEvent: {} };
const listTap = (i?: number) => ({ listEvent: i === undefined ? {} : { currentSelectItemIndex: i } });
const doubleTap = { textEvent: { eventType: OS_EVENT.DOUBLE_CLICK } };
const main = (d: FakeDisplay): string => {
  const v = d.last();
  return v?.layout === "text" ? v.lines.main : `list:${v?.items.join("|") ?? ""}`;
};

describe("Controller", () => {
  it("boots BOOT → READY, registers once and remembers the device", async () => {
    const t = await boot();
    expect(t.lines.slice(0, 2)).toEqual(["[lunas] screen=BOOT", "[lunas] screen=READY"]);
    expect(main(t.display)).toBe(en["screen.ready.title"]);
    expect(t.api.registered).toBe(1);
    const again = await boot({ kv: t.kv });
    expect(again.api.registered).toBe(0);
    expect(again.app.snapshot().shop?.id).toBe(SHOP.id);
  });

  it("arms a charge in two inputs with the last used preset on top (H4)", async () => {
    const t = await boot({ autoPay: false });
    t.api.presets = t.api.presets.map((p, i) => (i === 1 ? { ...p, lastUsedAt: 1 } : p));
    t.api.push({ kind: "state", data: t.api.stateJson(null) });
    t.display.press(tap);
    await t.flush();
    const pick = t.display.last();
    expect(pick?.layout).toBe("list");
    expect(pick?.layout === "list" && pick.items[0]).toContain("0.03");
    t.display.press(listTap());
    await t.flush();
    expect(t.api.charges).toEqual([{ amountNano: 30_000_000n }]);
    expect(t.app.snapshot().screen).toBe("WAITING");
    expect(main(t.display)).toContain("0.03");
    expect(t.lines).toContain("[lunas] screen=WAITING");
  });

  it("a chain_lag event puts the running-late line on the lens and phone; lagging false clears it (ADR-0035)", async () => {
    const t = await boot({ autoPay: false });
    t.display.press(tap);
    t.display.press(listTap(0));
    await t.flush();
    t.api.push({ kind: "chain_lag", data: { lagS: 83, lagging: true } });
    await t.flush();
    expect(t.app.snapshot().lagS).toBe(83);
    expect(t.app.snapshot().screen).toBe("WAITING");
    const view = t.app.snapshot().view;
    expect(view.layout === "text" && view.lines.hint).toContain("83");
    t.api.push({ kind: "chain_lag", data: { lagS: 2, lagging: false } });
    await t.flush();
    expect(t.app.snapshot().lagS).toBeNull();
  });

  it("auto-pays a demo charge after the configured delay, once, and shows PAID without a latency figure (ADR-0024)", async () => {
    const t = await boot();
    t.display.press(tap);
    t.display.press(listTap(0));
    await t.flush();
    t.clock.advance(settings.autoPayDelayS * 1000 - 1);
    expect(t.api.demoPays).toBe(0);
    t.clock.advance(1);
    await t.flush();
    expect(t.api.demoPays).toBe(1);
    expect(t.app.snapshot().canSimulate).toBe(false);
    t.clock.advance(2500);
    const c = t.api.charge("c1", 20_000_000n, "paid");
    t.api.today = { count: 1, totalNano: "20000000" };
    t.api.push({
      kind: "paid",
      data: { charge: c, payment: { hash: "h", from: "0QAgCustomerKZhK", amountNano: "20000000", chargeId: "c1", at: t.clock.now(), simulated: true } },
    });
    await t.flush();
    const v = t.display.last();
    expect(v?.layout === "text" && v.framed).toBe(true);
    expect(main(t.display)).toContain("PAID 0.02");
    expect(v?.layout === "text" && v.lines.second).not.toMatch(/\d s\b/);
    expect(v?.layout === "text" && v.lines.second).toContain("SIMULATED");
    t.clock.advance(8000);
    await t.flush();
    expect(t.app.snapshot().screen).toBe("READY");
    const ready = t.display.last();
    expect(ready?.layout === "text" && ready.lines.third).toContain("1");
  });

  it("never shows PAID for a charge the lens is not waiting on", async () => {
    const t = await boot({ autoPay: false });
    const other = t.api.charge("someone-else", 20_000_000n, "paid");
    t.api.push({ kind: "paid", data: { charge: other, payment: { hash: "h", from: "x", amountNano: "1", chargeId: "someone-else", at: 0, simulated: true } } });
    await t.flush();
    expect(t.app.snapshot().screen).toBe("READY");
  });

  it("shows NO CONNECTION when the stream drops or the chain is offline, and drops a PAID on screen", async () => {
    const t = await boot({ autoPay: false });
    t.api.handlers?.onError();
    t.clock.advance(settings.streamOfflineAfterS * 1000 - 1);
    expect(t.app.snapshot().screen).toBe("READY");
    t.clock.advance(1);
    await t.flush();
    expect(t.app.snapshot().screen).toBe("OFFLINE");
    t.api.online = true;
    t.api.push({ kind: "state", data: t.api.stateJson(null) });
    expect(t.app.snapshot().screen).toBe("READY");
    t.api.online = false;
    t.api.push({ kind: "state", data: t.api.stateJson(null) });
    expect(t.app.snapshot().screen).toBe("OFFLINE");
  });

  it("asks for the exit dialog on double tap at READY, and cancels a charge with double tap then tap", async () => {
    const t = await boot({ autoPay: false });
    t.display.press(doubleTap);
    await t.flush();
    expect(t.display.exits).toBe(1);
    expect(t.lines).toContain("[lunas] exit=requested");
    t.display.press(tap);
    t.display.press(listTap(0));
    await t.flush();
    t.display.press(doubleTap);
    expect(t.app.snapshot().screen).toBe("CANCEL");
    t.display.press(tap);
    await t.flush();
    expect(t.api.cancelled).toEqual(["c1"]);
    expect(t.app.snapshot().screen).toBe("READY");
  });

  it("switches language from the glasses menu and keeps it", async () => {
    const t = await boot();
    expect(t.display.menus.at(-1)).toEqual(settings.menu.map((m) => en[`menu.${m}`]));
    t.display.press({ menuItemClickEvent: { itemID: settings.menu.indexOf("language") + 1 } });
    await t.flush();
    expect(t.app.snapshot().language).toBe("ms");
    expect(main(t.display)).toBe(ms["screen.ready.title"]);
    expect(t.display.menus.at(-1)).toEqual(settings.menu.map((m) => ms[`menu.${m}`]));
    const again = await boot({ kv: t.kv });
    expect(again.app.snapshot().language).toBe("ms");
  });

  it("Pair shop: asks the server for a code, shows it on PAIR, and returns to READY when the bot pairs", async () => {
    const menu: Settings["menu"] = ["new_charge", "pair_shop", "language"];
    const t = await boot({ menu });
    t.display.press({ menuItemClickEvent: { itemID: menu.indexOf("pair_shop") + 1 } });
    await t.flush();
    expect(t.api.pairCodes).toBe(1);
    expect(t.app.snapshot().screen).toBe("PAIR");
    expect(main(t.display)).toBe(en["screen.pair.title"].replace("{code}", "483 201"));
    t.api.push({ kind: "paired", data: {} });
    await t.flush();
    expect(t.app.snapshot().screen).toBe("READY");
  });

  it("reports a refused demo payment on the phone and lets the merchant try again", async () => {
    const t = await boot({ autoPay: false });
    t.display.press(tap);
    t.display.press(listTap(0));
    await t.flush();
    t.api.demoError = "demo_low_balance";
    await t.app.simulateCustomer();
    expect(t.app.snapshot().problem).toBe("phone.problem.demo_low_balance");
    expect(t.app.snapshot().canSimulate).toBe(true);
    t.api.demoError = null;
    await t.app.simulateCustomer();
    expect(t.app.snapshot().problem).toBeNull();
    expect(t.api.demoPays).toBe(1);
  });

  it("with voice off (config default) a long press does nothing and no lens line mentions speaking", async () => {
    const t = await boot();
    const ready = t.display.last();
    expect(ready?.layout === "text" && ready.lines.hint).toBe(en["screen.ready.hint"]);
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS } });
    expect(t.app.snapshot().screen).toBe("READY");
    t.display.press(tap);
    const pick = t.display.last();
    expect(pick?.layout === "list" && pick.items).not.toContain(en["screen.pick.say_amount"]);
  });

  it("with voice on but no microphone, LISTEN ends honestly: Didn't catch that, then tap goes to PICK", async () => {
    const t = await boot({ voice: true });
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS } });
    expect(t.app.snapshot().screen).toBe("LISTEN");
    t.clock.advance(settings.voiceMaxS * 1000);
    await t.flush();
    expect(main(t.display)).toBe(en["screen.listen.fail"]);
    t.display.press(tap);
    expect(t.app.snapshot().screen).toBe("PICK");
  });

  it("hold to speak: release sends the recording, the amount waits on CONFIRM, one tap opens the charge (ADR-0046)", async () => {
    const mic = new FakeMic();
    const t = await boot({ voice: true, autoPay: false, mic });
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS } });
    await t.flush();
    expect(t.app.snapshot().screen).toBe("LISTEN");
    expect(mic.recording).toBe(true);
    mic.feed(1.2);
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS_RELEASE } });
    await t.flush();
    expect(t.api.voiced).toEqual([38_400]);
    expect(t.app.snapshot().screen).toBe("CONFIRM");
    expect(t.api.charges).toEqual([]);
    t.display.press(tap);
    await t.flush();
    expect(t.api.charges).toEqual([{ amountNano: 50_000_000n }]);
    expect(t.app.snapshot().screen).toBe("WAITING");
    expect(t.lines).toContain("[lunas] voice=amount");
  });

  it("an order by item name shows what was named under the amount on CONFIRM, then one tap charges it (ADR-0048)", async () => {
    const mic = new FakeMic();
    const t = await boot({ voice: true, autoPay: false, mic });
    t.api.voiceAnswer = "60000000";
    t.api.voiceLabel = "2 x Teh tarik";
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS } });
    await t.flush();
    mic.feed(1.2);
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS_RELEASE } });
    await t.flush();
    const v = t.display.last();
    expect(t.app.snapshot().screen).toBe("CONFIRM");
    expect(main(t.display)).toContain("0.06");
    expect(v?.layout === "text" && v.lines.second).toBe("2 x Teh tarik");
    expect(t.lines).toContain("[lunas] voice=order");
    t.display.press(tap);
    await t.flush();
    expect(t.api.charges).toEqual([{ amountNano: 60_000_000n }]);
    expect(t.app.snapshot().screen).toBe("WAITING");
  });

  it("Say amount (no hold): a pause after speech ends the recording by itself; the time limit ends it too", async () => {
    const mic = new FakeMic();
    const t = await boot({ voice: true, autoPay: false, mic });
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS } });
    await t.flush();
    mic.feed(0.9);
    mic.pause();
    await t.flush();
    expect(t.app.snapshot().screen).toBe("CONFIRM");
    t.display.press(doubleTap);
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS } });
    await t.flush();
    mic.feed(2);
    t.clock.advance(settings.voiceMaxS * 1000);
    await t.flush();
    expect(t.api.voiced).toEqual([28_800, 64_000]);
    expect(t.app.snapshot().screen).toBe("CONFIRM");
  });

  it("no amount heard, a server error or a slip shorter than 0.3 s all read Didn't catch that; nothing is charged", async () => {
    const mic = new FakeMic();
    const t = await boot({ voice: true, autoPay: false, mic });
    for (const answer of [null, 502] as const) {
      t.api.voiceAnswer = answer;
      t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS } });
      await t.flush();
      mic.feed(1);
      t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS_RELEASE } });
      await t.flush();
      expect(main(t.display)).toBe(en["screen.listen.fail"]);
      t.display.press(doubleTap);
    }
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS } });
    await t.flush();
    mic.feed(0.1);
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS_RELEASE } });
    await t.flush();
    expect(t.api.voiced).toHaveLength(2);
    expect(main(t.display)).toBe(en["screen.listen.fail"]);
    expect(t.api.charges).toEqual([]);
  });

  it("double tap while listening drops the recording without sending it", async () => {
    const mic = new FakeMic();
    const t = await boot({ voice: true, autoPay: false, mic });
    t.display.press({ textEvent: { eventType: OS_EVENT.LONG_PRESS } });
    await t.flush();
    mic.feed(1);
    t.display.press(doubleTap);
    await t.flush();
    expect(t.app.snapshot().screen).toBe("READY");
    expect(mic.recording).toBe(false);
    expect(t.api.voiced).toEqual([]);
  });

  it("follows a short payment, then expiry", async () => {
    const t = await boot({ autoPay: false });
    t.display.press(tap);
    t.display.press(listTap(0));
    await t.flush();
    t.api.push({ kind: "charge", data: t.api.charge("c1", 20_000_000n, "open", 5_000_000n) });
    expect(t.app.snapshot().screen).toBe("SHORT");
    t.api.push({ kind: "charge", data: t.api.charge("c1", 20_000_000n, "expired", 5_000_000n) });
    await t.flush();
    expect(t.app.snapshot().screen).toBe("EXPIRED");
    expect(main(t.display)).toBe(en["screen.expired.title"]);
  });
});
