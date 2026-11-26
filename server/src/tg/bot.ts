// The Lunas bot (PRD §4.6, grammY, webhook only). Private chats only. Commands: /start (intro + demo button), /start shop_<id>
// (shop card + "Pay" Mini App button → /p/<id>), /pair <code>, /delete; a pasted testnet address becomes the paired shop's
// receiving address ("unverified", ADR-0006). Inside Telegram payment happens ONLY through TON Connect in the Mini App: no demo
// wallet button is ever sent here (Telegram bot terms §7, R3). Every user-facing string comes from locales/.
import { Bot, InlineKeyboard } from "grammy";
import type { Context } from "grammy";
import { t } from "@lunas/shared";
import type { Messages } from "@lunas/shared";
import type { Bus } from "../bus.js";
import type { Charges } from "../charges.js";
import type { LunasConfig } from "../config.js";
import type { Shop, Store } from "../db/store.js";
import type { Window } from "../http/limits.js";
import { canonicalAddress, displayAddress } from "../address.js";
import { claimPairCode, normalizePairCode } from "./pairing.js";

export interface BotDeps {
  readonly config: LunasConfig;
  readonly store: Store;
  readonly bus: Bus;
  readonly charges: Charges;
  readonly now: () => number;
  readonly messages: (locale: string) => Messages;
  /** Pair attempts per chat (config telegram.pair_claims_per_hour_chat). */
  readonly claims: Window;
  /** Re-sends the full state to the shop's glasses after the shop changed. */
  readonly refresh: (shopId: string) => void;
  readonly onError: (e: unknown) => void;
}

const SHOP_START = /^shop_([A-Za-z0-9_-]{1,64})$/;

export const localeOf = (languageCode: string | undefined | null): "en" | "ms" => (languageCode?.startsWith("ms") ? "ms" : "en");

/** Address the merchant pasted, raw or friendly. Lunas only reads the testnet chain at it, so the friendly form's network flag
 * does not matter (a testnet wallet may show either form). Null = not a TON address. */
export function pastedAddress(text: string): string | null {
  try {
    return canonicalAddress(text);
  } catch {
    return null;
  }
}

export function createBot(token: string, d: BotDeps): Bot {
  const { config, store, now } = d;
  const origin = config.links.public_origin;
  const bot = new Bot(token, {
    client: { apiRoot: config.telegram.api_root, timeoutSeconds: config.telegram.send_timeout_s },
  });
  bot.catch((err) => d.onError(err.error));
  const chat = bot.chatType("private");
  const m = (ctx: Context): Messages => d.messages(localeOf(ctx.from?.language_code));
  const chatId = (ctx: Context): string => String(ctx.chat?.id ?? "");

  const intro = async (ctx: Context): Promise<void> => {
    const msg = m(ctx);
    await ctx.reply(`${t(msg, "bot.intro")}\n\n${t(msg, "bot.intro_steps")}`, {
      reply_markup: new InlineKeyboard().webApp(t(msg, "bot.button.demo"), `${origin}/preview/`),
    });
  };

  const shopCard = async (ctx: Context, shop: Shop | null): Promise<void> => {
    const msg = m(ctx);
    if (!shop) {
      await ctx.reply(t(msg, "bot.shop_missing"));
      return;
    }
    const lines = [t(msg, "bot.shop_card", { shop: shop.name })];
    if (shop.network === "testnet") lines.push(t(msg, "bot.shop_testnet"));
    await ctx.reply(lines.join("\n\n"), {
      reply_markup: new InlineKeyboard().webApp(t(msg, "bot.button.pay"), `${origin}/p/${encodeURIComponent(shop.id)}`),
    });
  };

  chat.command("start", async (ctx) => {
    const shopId = SHOP_START.exec(ctx.match.trim())?.[1];
    if (shopId) await shopCard(ctx, store.shop(shopId));
    else await intro(ctx);
  });

  chat.command("pair", async (ctx) => {
    const msg = m(ctx);
    const code = normalizePairCode(ctx.match);
    if (!code) {
      await ctx.reply(t(msg, "bot.pair.usage"));
      return;
    }
    if (!d.claims.hit(chatId(ctx))) {
      await ctx.reply(t(msg, "bot.pair.limited"));
      return;
    }
    const shop = claimPairCode(store, d.bus, code, chatId(ctx), now());
    await ctx.reply(shop ? t(msg, "bot.pair.ok", { shop: shop.name }) : t(msg, "bot.pair.bad"));
  });

  chat.command("delete", async (ctx) => {
    const msg = m(ctx);
    // The glasses find their token gone on the next state read and start a new demo shop.
    const count = store.deleteChatShops(chatId(ctx));
    await ctx.reply(count > 0 ? t(msg, "bot.delete.done", { count }) : t(msg, "bot.delete.none"));
  });

  chat.on("message:text", async (ctx) => {
    const msg = m(ctx);
    const text = ctx.message.text;
    if (text.startsWith("/")) {
      await ctx.reply(t(msg, "bot.help"));
      return;
    }
    const raw = pastedAddress(text);
    if (raw === null) {
      await ctx.reply(t(msg, "bot.help"));
      return;
    }
    const shops = store.shopsOfChat(chatId(ctx));
    if (shops.length === 0) {
      await ctx.reply(t(msg, "bot.address.no_shop"));
      return;
    }
    const replies: string[] = [];
    for (const shop of shops) {
      const open = store.openCharge(shop.id);
      if (open) d.charges.cancel(shop.id, open.id);
      store.tx(() => {
        store.setShopAddress(shop.id, "testnet", "testnet", raw, false);
        store.logEvent(shop.id, "tg_address_set", { verified: false }, now());
      });
      d.refresh(shop.id);
      replies.push(t(msg, "bot.address.ok", { shop: shop.name, address: displayAddress(raw, "testnet") }));
    }
    await ctx.reply(replies.join("\n\n"));
  });

  return bot;
}

/** Command menu shown by Telegram clients (P3b calls this once with the live token). */
export function botCommands(m: Messages): { command: string; description: string }[] {
  return ["start", "pair", "delete"].map((c) => ({ command: c, description: t(m, `bot.command.${c}`) }));
}
