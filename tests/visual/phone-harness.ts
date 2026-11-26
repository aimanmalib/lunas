/// <reference lib="dom" />
// Visual harness: the real phone side and landing, driven by the test fakes (no Even app, no server), so WebKit and Chromium
// screenshots can check layout at 320 px and on iPhone 13. ?view=landing | ready | waiting | paid | problem
import en from "../../locales/en.json" with { type: "json" };
import ms from "../../locales/ms.json" with { type: "json" };
import { Controller } from "../../apps/g2/src/controller.js";
import { mountLanding } from "../../apps/g2/src/landing.js";
import { mountPhone } from "../../apps/g2/src/phone.js";
import { PrefsStore } from "../../apps/g2/src/prefs.js";
import type { Settings } from "../../apps/g2/src/settings.js";
import { FakeApi, FakeDisplay, ManualClock, MemoryKv } from "../../apps/g2/src/testing/fakes.js";

const settings: Settings = {
  apiOrigin: "http://api.test",
  publicOrigin: "https://lunas.sasateguh.com",
  markerS: 5,
  bridgeWaitMs: 1500,
  streamOfflineAfterS: 3,
  menu: ["new_charge", "cancel_charge", "today_total", "language"],
  autoPayDelayS: 3,
  voice: false,
  voiceMaxS: 5,
  bigType: false,
  simulatorPackage: "@evenrealities/evenhub-simulator@0.9.5",
};

const params = new URLSearchParams(location.search);
const view = params.get("view") ?? "ready";
const language = params.get("lang") === "ms" ? "ms" : "en";
const root = document.querySelector<HTMLElement>("#app");

async function run(): Promise<void> {
  if (!root) return;
  if (view === "landing") {
    mountLanding(root, language === "ms" ? ms : en, settings, "https://lunas.sasateguh.com/g2/");
    return;
  }
  const clock = new ManualClock();
  const display = new FakeDisplay();
  const api = new FakeApi(clock);
  const app = new Controller({ display, api, prefs: new PrefsStore([new MemoryKv()]), settings, messages: { en, ms }, clock, defaultLanguage: language, log: () => undefined });
  mountPhone(root, app, settings);
  await app.start();
  if (view === "ready") return;
  display.press({ textEvent: {} });
  display.press({ listEvent: {} });
  await app.settled();
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
  if (view === "problem") {
    api.demoError = "demo_low_balance";
    await app.simulateCustomer();
    return;
  }
  if (view === "paid") {
    clock.advance(1800);
    api.push({
      kind: "paid",
      data: {
        charge: api.charge("c1", 20_000_000n, "paid"),
        payment: { hash: "h", from: "0QAgCustomerWalletKZhK", amountNano: "20000000", chargeId: "c1", at: clock.now() - 1800, simulated: false },
      },
    });
  }
}

void run().then(() => document.body.setAttribute("data-ready", "1"));
