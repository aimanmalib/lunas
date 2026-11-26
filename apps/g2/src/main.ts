/// <reference lib="dom" />
// Glasses app entry (runs in the Even Hub WebView).
import { waitForEvenAppBridge } from "@evenrealities/even_hub_sdk";
import { t } from "@lunas/shared";
import en from "../../../locales/en.json" with { type: "json" };
import ms from "../../../locales/ms.json" with { type: "json" };
import { startApp } from "./app.js";
import { EvenDisplay } from "./even-display.js";

export const APP_ID = "com.sasateguh.lunas";

declare const __LUNAS_SHOP_NAME__: string;

const messages = navigator.language.toLowerCase().startsWith("ms") ? ms : en;
document.documentElement.lang = messages === ms ? "ms" : "en";
for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) {
  el.textContent = t(messages, el.dataset["i18n"] ?? "");
}

async function main(): Promise<void> {
  const bridge = await waitForEvenAppBridge();
  await startApp(new EvenDisplay(bridge), messages, { shopName: __LUNAS_SHOP_NAME__ });
}

main().catch((error: unknown) => {
  console.error("[lunas] boot failed", error);
});
