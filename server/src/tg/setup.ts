// The Bot API calls that put the bot live (P3b), built from config + locales so nothing is typed by hand.
import type { LunasConfig } from "../config.js";
import { t, type Messages } from "@lunas/shared";
import { botCommands } from "./bot.js";

export interface SetupCall {
  method: string;
  body: Record<string, unknown>;
  note?: string;
}

export const WEBHOOK_PATH = "/api/tg/webhook";

export function setupCalls(config: LunasConfig, m: { en: Messages; ms: Messages }, webhookSecret: string): SetupCall[] {
  const origin = config.links.public_origin;
  return [
    {
      method: "setWebhook",
      body: {
        url: `${origin}${WEBHOOK_PATH}`,
        secret_token: webhookSecret,
        allowed_updates: config.telegram.allowed_updates,
        drop_pending_updates: true,
      },
      note: `${origin}${WEBHOOK_PATH}`,
    },
    { method: "setMyCommands", body: { commands: botCommands(m.en) }, note: "default" },
    { method: "setMyCommands", body: { commands: botCommands(m.ms), language_code: "ms" }, note: "ms" },
    // What a person sees before pressing Start ("What can this bot do?") and on the bot's profile; English by default, Malay for ms.
    { method: "setMyDescription", body: { description: t(m.en, "bot.about.description") }, note: "default" },
    { method: "setMyDescription", body: { description: t(m.ms, "bot.about.description"), language_code: "ms" }, note: "ms" },
    { method: "setMyShortDescription", body: { short_description: t(m.en, "bot.about.short") }, note: "default" },
    { method: "setMyShortDescription", body: { short_description: t(m.ms, "bot.about.short"), language_code: "ms" }, note: "ms" },
    {
      method: "setChatMenuButton",
      body: { menu_button: { type: "web_app", text: t(m.en, "bot.button.demo"), web_app: { url: `${origin}/preview/` } } },
      note: "Try the demo",
    },
  ];
}
