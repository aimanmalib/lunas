// Telegram routes (PRD §4.10): POST /api/tg/webhook (Bot API updates, secret token header), POST /api/pair/code (glasses ask for
// a 6-digit code) and POST /api/pair/claim (the Mini App claims a code with verified initData). No token configured = 503.
import { randomInt, timingSafeEqual } from "node:crypto";
import type { Bot } from "grammy";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { shopPublicView } from "../views.js";
import { verifyInitData } from "../tg/initdata.js";
import { claimPairCode, issuePairCode, normalizePairCode } from "../tg/pairing.js";
import type { Ctx } from "./context.js";
import type { Window } from "./limits.js";
import { authed } from "./routes.js";

export interface TgRuntime {
  readonly bot: Bot;
  readonly token: string;
  readonly webhookSecret: string;
  readonly claims: Window;
}

const claimBody = z.object({ initData: z.string().min(1).max(4096), code: z.string().min(1).max(16) }).strict();
const update = z.object({ update_id: z.number().int() }).passthrough();

function sameSecret(given: unknown, want: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function tgRoutes(app: FastifyInstance, ctx: Ctx, tg: TgRuntime | null, random: (n: number) => number = randomInt): void {
  const { store, config, now } = ctx;
  let init: Promise<void> | null = null;
  const ready = (bot: Bot): Promise<void> => {
    init ??= bot.init().catch((e: unknown) => {
      init = null;
      throw e;
    });
    return init;
  };

  app.post("/api/tg/webhook", async (req, reply) => {
    if (!tg) return reply.code(503).send({ error: "bot_unavailable" });
    if (!sameSecret(req.headers["x-telegram-bot-api-secret-token"], tg.webhookSecret)) {
      return reply.code(401).send({ error: "unauthorized" });
    }
    const u = update.parse(req.body) as unknown as Parameters<Bot["handleUpdate"]>[0];
    await ready(tg.bot);
    await tg.bot.handleUpdate(u);
    return reply.code(200).send({ ok: true });
  });

  app.post("/api/pair/code", (req, reply) => {
    if (!tg) return reply.code(503).send({ error: "bot_unavailable" });
    const a = authed(ctx, req, reply);
    if (!a) return reply;
    const issued = issuePairCode(store, a.shop.id, now(), config.telegram.pair_code_ttl_s * 1000, random);
    return reply.code(201).send({ code: issued.code, expiresAt: issued.expiresAt, bot: config.telegram.bot_username });
  });

  app.post("/api/pair/claim", (req, reply) => {
    if (!tg) return reply.code(503).send({ error: "bot_unavailable" });
    const body = claimBody.parse(req.body);
    const check = verifyInitData(body.initData, tg.token, config.telegram.init_data_max_age_s, now());
    if (!check.ok) return reply.code(401).send({ error: "invalid_init_data" });
    const chatId = String(check.user.id);
    if (!tg.claims.hit(chatId)) return reply.code(429).send({ error: "rate_limited" });
    const code = normalizePairCode(body.code);
    const shop = code ? claimPairCode(store, ctx.bus, code, chatId, now()) : null;
    if (!shop) return reply.code(404).send({ error: "pair_code_invalid" });
    return reply.code(200).send({ shop: shopPublicView(shop) });
  });
}
