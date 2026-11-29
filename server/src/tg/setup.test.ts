import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../config.js";
import { setupCalls, WEBHOOK_PATH } from "./setup.js";

const config = loadConfig(new URL("../../../config/lunas.toml", import.meta.url).pathname);
const en = { "bot.command.start": "S", "bot.command.pair": "P", "bot.command.menu": "M", "bot.command.price": "R", "bot.command.delete": "D", "bot.button.demo": "Try", "bot.about.description": "About", "bot.about.short": "Short" };
const ms = { "bot.command.start": "Sm", "bot.command.pair": "Pm", "bot.command.menu": "Mm", "bot.command.price": "Rm", "bot.command.delete": "Dm", "bot.button.demo": "Cuba", "bot.about.description": "Tentang", "bot.about.short": "Ringkas" };
const locale = (lang: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../../../locales/${lang}.json`, import.meta.url), "utf8")) as Record<string, string>;

describe("setupCalls", () => {
  const calls = setupCalls(config, { en, ms }, "s3cret");
  it("points the webhook at the public origin with the secret and the configured updates", () => {
    const hook = calls.find((c) => c.method === "setWebhook");
    expect(hook?.body).toMatchObject({
      url: `${config.links.public_origin}${WEBHOOK_PATH}`,
      secret_token: "s3cret",
      allowed_updates: config.telegram.allowed_updates,
    });
  });
  it("sets the command menu in English by default and in Malay for ms clients", () => {
    const cmds = calls.filter((c) => c.method === "setMyCommands");
    expect(cmds.map((c) => c.body["language_code"])).toEqual([undefined, "ms"]);
    expect(cmds[1]?.body["commands"]).toEqual([
      { command: "start", description: "Sm" },
      { command: "pair", description: "Pm" },
      { command: "menu", description: "Mm" },
      { command: "price", description: "Rm" },
      { command: "delete", description: "Dm" },
    ]);
  });
  it("sets the bot description and short description from locales, English by default and Malay for ms", () => {
    const desc = calls.filter((c) => c.method === "setMyDescription");
    expect(desc.map((c) => [c.body["description"], c.body["language_code"]])).toEqual([["About", undefined], ["Tentang", "ms"]]);
    const short = calls.filter((c) => c.method === "setMyShortDescription");
    expect(short.map((c) => [c.body["short_description"], c.body["language_code"]])).toEqual([["Short", undefined], ["Ringkas", "ms"]]);
  });
  it("keeps the real description texts inside Telegram's limits (512 and 120 characters)", () => {
    for (const lang of ["en", "ms"]) {
      const m = locale(lang);
      expect((m["bot.about.description"] ?? "").length, lang).toBeGreaterThan(0);
      expect((m["bot.about.description"] ?? "").length, lang).toBeLessThanOrEqual(512);
      expect((m["bot.about.short"] ?? "").length, lang).toBeGreaterThan(0);
      expect((m["bot.about.short"] ?? "").length, lang).toBeLessThanOrEqual(120);
    }
  });
  it("opens the demo preview (no wallet button) from the chat menu button", () => {
    const btn = calls.find((c) => c.method === "setChatMenuButton");
    expect(btn?.body).toEqual({
      menu_button: { type: "web_app", text: "Try", web_app: { url: `${config.links.public_origin}/preview/` } },
    });
  });
});

