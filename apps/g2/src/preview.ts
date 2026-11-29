/// <reference lib="dom" />
// Browser preview (/preview/, PRD §4.2 and §4.12): the same Controller as the glasses app, drawing on a canvas instead of
// the SDK, with on-screen buttons for the temple touch pad, and the phone side next to it. Always labelled as a browser
// preview. The API is this page's own origin (the Lunas server serves the preview).
import { t } from "@lunas/shared";
import en from "../../../locales/en.json" with { type: "json" };
import ms from "../../../locales/ms.json" with { type: "json" };
import { HttpApi } from "./api.js";
import { BrowserMic, DEFAULT_PAUSE, PCM_BYTES_PER_SECOND } from "./mic.js";
import { CanvasDisplay } from "./canvas-display.js";
import { Controller, type Clock, type Language, type Snapshot } from "./controller.js";
import { mountPhone } from "./phone.js";
import { PrefsStore, browserStorage } from "./prefs.js";
import { parseSettings } from "./settings.js";

declare const __LUNAS_SETTINGS__: unknown;
const settings = { ...parseSettings(__LUNAS_SETTINGS__), apiOrigin: location.origin, publicOrigin: location.origin };
const messages = { en, ms } as const;
const query = new URLSearchParams(location.search).get("lang");
const language: Language = (query ?? navigator.language).toLowerCase().startsWith("ms") ? "ms" : "en";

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

type Input = "tap" | "up" | "down" | "double";

/** Touch pad input → lens event, as the hub adapter would report it (PICK scrolls its list; elsewhere a swipe is "no"). */
function press(app: Controller, input: Input): void {
  const s = app.snapshot();
  if (input === "double") return app.dispatch({ type: "double_tap" });
  if (input === "tap") return app.dispatch(s.screen === "PICK" ? { type: "select", index: s.pick } : { type: "tap" });
  if (s.screen === "PICK") return app.dispatch({ type: "scroll", step: input === "up" ? -1 : 1 });
  app.dispatch({ type: "swipe" });
}

const KEYS: Readonly<Record<string, Input>> = { Enter: "tap", ArrowUp: "up", ArrowDown: "down", Backspace: "double" };

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>("#lens");
  const phone = document.querySelector<HTMLElement>("#app");
  const pen = canvas?.getContext("2d");
  if (!canvas || !phone || !pen) throw new Error("preview markup missing");
  const css = getComputedStyle(document.documentElement);
  const display = new CanvasDisplay(
    pen,
    { ink: "#000", glow: css.getPropertyValue("--lens").trim() || "#3cfa44", font: css.getPropertyValue("--lens-font").trim() || "sans-serif" },
    () => console.info("[lunas] exit=requested (the glasses would show the exit dialog)"),
  );
  const mic = settings.voice ? new BrowserMic({ ...DEFAULT_PAUSE, maxBytes: settings.voiceMaxS * PCM_BYTES_PER_SECOND }) : null;
  const app = new Controller({
    display,
    api: new HttpApi(settings.apiOrigin),
    prefs: new PrefsStore([browserStorage]),
    settings,
    messages,
    clock,
    defaultLanguage: language,
    // The browser's microphone stands in for the G2 one: same PCM, same /api/voice, same LISTEN → CONFIRM screens.
    mic,
  });

  const words = (s: Snapshot): void => {
    const m = messages[s.language];
    for (const el of document.querySelectorAll<HTMLElement>("[data-t]")) el.textContent = t(m, el.dataset["t"] ?? "");
    document.title = t(m, "preview.title");
    canvas.setAttribute("aria-label", `${t(m, "preview.label")}: ${s.view.layout === "text" ? Object.values(s.view.lines).filter(Boolean).join(". ") : s.view.items.join(", ")}`);
  };
  app.subscribe((s) => {
    display.select(s.pick);
    canvas.dataset["screen"] = s.screen;
    words(s);
    if (s.shop && !location.pathname.endsWith(`/${s.shop.id}`)) history.replaceState(null, "", `/preview/${s.shop.id}${location.search}`);
  });
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-input]")) {
    b.addEventListener("click", () => {
      mic?.prime(); // the "Say amount" row is reached with these buttons too
      press(app, b.dataset["input"] as Input);
    });
  }
  // "Say amount": on G2 the merchant holds the touch pad and speaks; here one press starts listening, and the recording ends
  // by itself after a short pause (same pause rule as the glasses), so a browser permission prompt cannot cut it short.
  const say = document.querySelector<HTMLButtonElement>("[data-say]");
  if (say && settings.voice) {
    say.hidden = false;
    say.addEventListener("click", () => {
      mic?.prime(); // inside the click: lets the audio context run on iPhone Safari
      if (app.snapshot().screen === "READY") app.dispatch({ type: "hold" });
    });
  }
  // The glasses menu (Pair shop and the rest): on G2 it opens from the Even app; here the same items are buttons, so every
  // menu action the glasses have is reachable without hardware. Items and order come from config (lens.menu).
  const menu = document.querySelector<HTMLElement>("#menu");
  for (const item of settings.menu) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pv__btn";
    b.dataset["t"] = `menu.${item}`;
    b.dataset["menu"] = item;
    b.addEventListener("click", () => app.dispatch({ type: "menu", item }));
    menu?.append(b);
  }
  document.addEventListener("keydown", (e) => {
    const input = KEYS[e.key];
    const target = e.target as HTMLElement | null;
    if (!input || (target && /^(INPUT|BUTTON|A|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    e.preventDefault();
    press(app, input);
  });
  mountPhone(phone, app, settings);
  words(app.snapshot());
  await app.start();
}

main().catch((error: unknown) => console.error("[lunas] preview failed", error));
