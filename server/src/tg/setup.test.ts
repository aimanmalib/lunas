import { describe, expect, it } from "vitest";
import { loadConfig } from "../config.js";
import { setupCalls, WEBHOOK_PATH } from "./setup.js";

const config = loadConfig(new URL("../../../config/lunas.toml", import.meta.url).pathname);
const en = { "bot.command.start": "S", "bot.command.pair": "P", "bot.command.delete": "D", "bot.button.demo": "Try" };
const ms = { "bot.command.start": "Sm", "bot.command.pair": "Pm", "bot.command.delete": "Dm", "bot.button.demo": "Cuba" };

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
      { command: "delete", description: "Dm" },
    ]);
  });
  it("opens the demo preview (no wallet button) from the chat menu button", () => {
    const btn = calls.find((c) => c.method === "setChatMenuButton");
    expect(btn?.body).toEqual({
      menu_button: { type: "web_app", text: "Try", web_app: { url: `${config.links.public_origin}/preview/` } },
    });
  });
});

