// Public, read-only view of one shop for the pay page (PRD §4.6): the open charge with the comment payload a wallet sends,
// or the last payment for a short while (receipt with explorer link). No token: everything here is already on the chain or
// printed on the charge. GET /api/shops/:id/public answers once; GET /api/shops/:id/stream pushes the same view on every
// change (SSE), so the page needs no polling.
import { beginCell } from "@ton/core";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Shop } from "../db/store.js";
import { chargeView, shopPublicView } from "../views.js";
import type { Ctx } from "./context.js";

const params = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) });

/** Text comment (op 0 + UTF-8 tail) as a base64 BoC: the `payload` of a TON Connect message, built here so pages need no TON library. */
export function commentPayload(text: string): string {
  return beginCell().storeUint(0, 32).storeStringTail(text).endCell().toBoc().toString("base64");
}

export function publicView(ctx: Ctx, shop: Shop) {
  const { store, config, chain, now } = ctx;
  const open = store.openCharge(shop.id);
  const last = open ? null : store.lastPaid(shop.id);
  const recent = last && last.chargeId !== null && now() - last.at <= config.web.receipt_s * 1000 ? last : null;
  return {
    shop: shopPublicView(shop),
    charge: open ? { ...chargeView(open, now(), ctx.chainLag().lagging), payload: commentPayload(open.code) } : null,
    paid: recent
      ? {
          chargeId: recent.chargeId,
          amountNano: recent.amountNano.toString(),
          code: recent.comment,
          hash: recent.hash,
          explorerUrl: `${config.networks[recent.network].explorer}/transaction/${recent.hash}`,
          at: recent.at,
        }
      : null,
    simulated: chain.simulated,
    online: ctx.chainOnline(),
    /** The chain index runs late (ADR-0035): the page says so and the charge stays payable. */
    lag: ctx.chainLag(),
    /** "Open in Telegram" target: the bot's shop card for this shop; null while the bot is not configured. */
    telegramUrl: ctx.telegramBot ? `https://t.me/${ctx.telegramBot}?start=shop_${shop.id}` : null,
    serverTime: now(),
  };
}

export function publicRoutes(app: FastifyInstance, ctx: Ctx): void {
  const open = new Set<() => void>();
  app.addHook("onClose", (_a, done) => {
    for (const end of [...open]) end();
    done();
  });

  app.get("/api/shops/:id/public", (req, reply) => {
    const shop = ctx.store.shop(params.parse(req.params).id);
    if (!shop) return reply.code(404).send({ error: "not_found" });
    return publicView(ctx, shop);
  });

  app.get("/api/shops/:id/stream", (req, reply) => {
    const parsed = params.safeParse(req.params);
    const shop = parsed.success ? ctx.store.shop(parsed.data.id) : null;
    if (!shop) return reply.code(404).send({ error: "not_found" });
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      "access-control-allow-origin": "*",
    });
    const send = (): void => {
      const current = ctx.store.shop(shop.id);
      if (current) raw.write(`event: public\ndata: ${JSON.stringify(publicView(ctx, current))}\n\n`);
    };
    send();
    // Any change for the shop (charge, paid, received, state) re-sends the whole public view; it is small.
    const unsubscribe = ctx.bus.subscribe(shop.id, send);
    const ping = setInterval(() => raw.write(`event: ping\ndata: {}\n\n`), ctx.config.server.sse_ping_s * 1000);
    const close = (): void => {
      clearInterval(ping);
      unsubscribe();
      open.delete(end);
    };
    const end = (): void => {
      close();
      raw.end();
    };
    open.add(end);
    req.raw.on("close", close);
    return reply;
  });
}
