/// <reference lib="dom" />
// Pay page entry. Inside Telegram: Mini App ready + expand, Telegram theme colours (class `tg`), user language.
import en from "../../../../locales/en.json" with { type: "json" };
import ms from "../../../../locales/ms.json" with { type: "json" };
import { render } from "preact";
import { PayPage } from "./app.js";
import { inTelegram, pickLang, shopIdFrom } from "./model.js";

interface TelegramWebApp {
  readonly initData?: string;
  readonly initDataUnsafe?: { readonly user?: { readonly language_code?: string } };
  ready?: () => void;
  expand?: () => void;
}
const w = window as unknown as { Telegram?: { WebApp?: TelegramWebApp } };
const tg = inTelegram(w) ? (w.Telegram?.WebApp ?? null) : null;
if (tg) {
  document.documentElement.classList.add("tg");
  tg.ready?.();
  tg.expand?.();
}

const lang = pickLang(new URLSearchParams(location.search).get("lang"), tg?.initDataUnsafe?.user?.language_code, navigator.language);
const messages = lang === "ms" ? ms : en;
document.documentElement.lang = lang;
document.title = messages["pay.page_title"];

const root = document.getElementById("app");
const shopId = shopIdFrom(location.pathname);
if (root) {
  root.replaceChildren();
  if (shopId) render(<PayPage shopId={shopId} lang={lang} messages={messages} inTelegram={tg !== null} />, root);
  else root.textContent = messages["pay.not_found"];
}
