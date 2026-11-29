/// <reference lib="dom" />
// Glasses app entry (runs in the Even Hub WebView). With the bridge: lens loop + phone side. Without it (an ordinary
// browser), the mini landing after settings.bridgeWaitMs.
import { AudioInputSource, waitForEvenAppBridge, type EvenAppBridge } from "@evenrealities/even_hub_sdk";
import en from "../../../locales/en.json" with { type: "json" };
import ms from "../../../locales/ms.json" with { type: "json" };
import { HttpApi } from "./api.js";
import { Controller, type Clock, type Language } from "./controller.js";
import { EvenDisplay } from "./even-display.js";
import { heroBitmaps } from "./hero-bitmap.js";
import { mountLanding } from "./landing.js";
import { EvenMic, PCM_BYTES_PER_SECOND, DEFAULT_PAUSE } from "./mic.js";
import { mountPhone } from "./phone.js";
import { PrefsStore, browserStorage, type KeyValue } from "./prefs.js";
import { parseSettings } from "./settings.js";

export const APP_ID = "com.sasateguh.lunas";

declare const __LUNAS_SETTINGS__: unknown;
const settings = parseSettings(__LUNAS_SETTINGS__);
const messages = { en, ms } as const;
const language: Language = navigator.language.toLowerCase().startsWith("ms") ? "ms" : "en";
document.documentElement.lang = language;

const clock: Clock = {
  now: () => Date.now(),
  after: (ms, fn) => {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
  every: (ms, fn) => {
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  },
};

function bridgeStorage(bridge: EvenAppBridge): KeyValue {
  return {
    get: async (k) => (await bridge.getLocalStorage(k)) || null,
    set: async (k, v) => {
      await bridge.setLocalStorage(k, v);
    },
  };
}

async function main(): Promise<void> {
  const root = document.querySelector<HTMLElement>("#app");
  if (!root) throw new Error("#app missing");
  // A slow bridge still wins: the landing only fills the wait, and the app replaces it the moment the bridge arrives.
  const landing = setTimeout(
    () => mountLanding(root, messages[language], settings, location.href.split("#")[0] ?? location.href),
    settings.bridgeWaitMs,
  );
  const bridge = await waitForEvenAppBridge();
  clearTimeout(landing);
  const app = new Controller({
    display: new EvenDisplay(bridge, settings.bigType ? heroBitmaps : null),
    api: new HttpApi(settings.apiOrigin),
    prefs: new PrefsStore([bridgeStorage(bridge), browserStorage]),
    settings,
    messages,
    clock,
    defaultLanguage: language,
    // The G2 microphone (app.json declares g2-microphone) only when voice is on in config; PCM arrives as audioEvent chunks.
    mic: settings.voice
      ? new EvenMic(
          {
            open: () => bridge.audioControl(true, AudioInputSource.Glasses),
            close: () => bridge.audioControl(false),
            onAudio: (feed) => {
              bridge.onEvenHubEvent((e) => {
                if (e.audioEvent) feed(e.audioEvent.audioPcm);
              });
            },
          },
          { ...DEFAULT_PAUSE, maxBytes: settings.voiceMaxS * PCM_BYTES_PER_SECOND },
        )
      : null,
  });
  mountPhone(root, app, settings);
  await app.start();
}

main().catch((error: unknown) => {
  console.error("[lunas] boot failed", error);
});
