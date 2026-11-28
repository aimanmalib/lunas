// POST /api/demo/pay (PRD §4.9): the server's customer demo wallet pays the open charge of a DEMO shop with a real testnet
// transfer carrying the charge code. Public (the pay page has no token), so it is bounded: demo shops only, demo amounts only,
// one transfer per charge, a global per-minute cap and a daily cap per shop and per IP. Confirmation still comes from the watcher.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { DemoBusyError } from "../demo/sender.js";
import type { Ctx } from "./context.js";

const body = z.object({ shopId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) }).strict();

/** Signs a testnet transfer from the customer demo wallet; resolves with the external message hash (hex). */
export interface DemoPay {
  pay(to: string, amountNano: bigint, comment: string): Promise<string>;
  /** Customer demo wallet under the warning balance: demo pay is refused until it is refilled. */
  low(): boolean;
}

export function demoRoutes(app: FastifyInstance, ctx: Ctx): void {
  const inFlight = new Set<string>();

  app.post("/api/demo/pay", async (req, reply) => {
    const { shopId } = body.parse(req.body);
    const demo = ctx.demoPay;
    if (!demo) return reply.code(503).send({ error: "demo_unavailable" });
    if (demo.low()) return reply.code(503).send({ error: "demo_low_balance" });
    const shop = ctx.store.shop(shopId);
    if (!shop) return reply.code(404).send({ error: "not_found" });
    if (shop.mode !== "demo") return reply.code(422).send({ error: "not_demo_shop" });
    const charge = ctx.store.openCharge(shop.id);
    if (!charge || charge.expiresAt <= ctx.now()) return reply.code(409).send({ error: "no_open_charge" });
    if (charge.sentHash !== null || inFlight.has(charge.id)) return reply.code(409).send({ error: "already_sent" });
    // `limit` names the cap that was hit, so the uptime pay loop can tell its own shop's daily cap from a real squeeze (ADR-0038).
    if (!ctx.demoLimits.perShop.hit(shop.id)) return reply.code(429).send({ error: "rate_limited", limit: "shop" });
    if (!ctx.demoLimits.perIp.hit(req.ip)) return reply.code(429).send({ error: "rate_limited", limit: "ip" });
    if (!ctx.demoLimits.global.hit("all")) return reply.code(429).send({ error: "rate_limited", limit: "global" });
    const due = charge.amountNano - charge.receivedNano;
    inFlight.add(charge.id);
    try {
      const messageHash = await demo.pay(charge.address, due, charge.code);
      ctx.charges.sent(shop.id, charge.id, messageHash);
      ctx.store.logEvent(shop.id, "demo_pay", { id: charge.id, amountNano: due.toString() }, ctx.now());
      return await reply.code(202).send({ messageHash, amountNano: due.toString(), code: charge.code });
    } catch (e) {
      req.log.warn({ err: e }, "demo pay failed");
      // The previous demo transfer is still on its way: nothing was sent, the customer can press again shortly.
      if (e instanceof DemoBusyError) return await reply.code(503).send({ error: "demo_busy" });
      return await reply.code(502).send({ error: "demo_pay_failed" });
    } finally {
      inFlight.delete(charge.id);
    }
  });
}
