// A local stand-in for the Telegram Bot API (tests only): records every call and answers like the real server. Nothing leaves
// the machine, so tests never need a real token.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { initDataHash } from "../tg/initdata.js";

export interface BotCall {
  readonly method: string;
  readonly body: Record<string, unknown>;
}

export const FAKE_TOKEN = "123456:TEST-token-not-real_abcdefghijklmnop";
export const BOT_USERNAME = "lunas_pay_bot";

export async function fakeTelegram() {
  const calls: BotCall[] = [];
  let messageId = 0;
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const m = /^\/bot([^/]+)\/([A-Za-z]+)$/.exec(req.url ?? "");
      const raw = Buffer.concat(chunks).toString("utf8");
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      res.setHeader("content-type", "application/json");
      if (!m || m[1] !== FAKE_TOKEN) {
        res.statusCode = 401;
        res.end(JSON.stringify({ ok: false, error_code: 401, description: "Unauthorized" }));
        return;
      }
      const method = m[2] ?? "";
      calls.push({ method, body });
      let result: unknown = true;
      if (method === "getMe") {
        result = { id: 123456, is_bot: true, first_name: "Lunas", username: BOT_USERNAME, can_join_groups: false,
          can_read_all_group_messages: false, supports_inline_queries: false };
      } else if (method === "sendMessage") {
        messageId += 1;
        result = { message_id: messageId, date: 0, chat: { id: Number(body["chat_id"]), type: "private" }, text: body["text"] };
      }
      res.end(JSON.stringify({ ok: true, result }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  return {
    apiRoot: `http://127.0.0.1:${port}`,
    calls,
    sent: () => calls.filter((c) => c.method === "sendMessage"),
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

let updateId = 0;

/** A private-chat text message update, with the bot_command entity Telegram adds when the text starts with a command. */
export function textUpdate(chatId: number, text: string, languageCode = "en") {
  updateId += 1;
  const command = /^\/[a-z_]+/.exec(text)?.[0];
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: 1_795_000_000,
      chat: { id: chatId, type: "private", first_name: "Seller" },
      from: { id: chatId, is_bot: false, first_name: "Seller", language_code: languageCode },
      text,
      ...(command ? { entities: [{ type: "bot_command", offset: 0, length: command.length }] } : {}),
    },
  };
}

/** initData as Telegram builds it: URL-encoded fields plus the HMAC of the sorted, unencoded field list. */
export function signedInitData(fields: Record<string, string>, token = FAKE_TOKEN): string {
  const params = new URLSearchParams(fields);
  params.set("hash", initDataHash(new Map(Object.entries(fields)), token));
  return params.toString();
}
