// JSON API (PRD §4.10). Every input passes zod; amounts are strings of nanograms.
import { Cell } from "@ton/core";
import { gramToNano } from "@lunas/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { ChargeError } from "../charges.js";
import type { Shop } from "../db/store.js";
import { chargeView, shopPublicView } from "../views.js";
import { bearer, hashToken, newToken } from "./auth.js";
import type { Caller } from "./auth.js";
import { stateView } from "./context.js";
import type { Ctx } from "./context.js";

const nano = z.string().regex(/^[1-9][0-9]{0,29}$/, "amount must be a positive integer string of nanograms");
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const newDevice = z.object({ locale: z.enum(["en", "ms"]).default("en") }).strict();
const newCharge = z.object({ amountNano: nano }).strict();
const sentBody = z.object({ boc: z.string().min(8).max(8192) }).strict();
const byId = z.object({ id });

/** Authenticated caller and their shop, or a 401/429 reply already sent. */
function authed(ctx: Ctx, req: FastifyRequest, reply: FastifyReply): { caller: Caller; shop: Shop } | null {
  const caller = bearer(req, ctx.store);
  const shop = caller ? ctx.store.shop(caller.shopId) : null;
  if (!caller || !shop) {
    void reply.code(401).send({ error: "unauthorized" });
    return null;
  }
  if (!ctx.perToken.hit(caller.tokenHash)) {
    void reply.code(429).send({ error: "rate_limited" });
    return null;
  }
  ctx.store.touchDevice(caller.deviceId, ctx.now());
  return { caller, shop };
}

function amountLimits(ctx: Ctx, shop: Shop): { min: bigint; max: bigint | null } {
  if (shop.mode === "demo") return { min: gramToNano(ctx.config.demo.min_amount), max: gramToNano(ctx.config.demo.max_amount) };
  return { min: 1n, max: null };
}

export function routes(app: FastifyInstance, ctx: Ctx): void {
  const { store, config, now } = ctx;

  app.get("/api/health", () => ({
    ok: true,
    chain: ctx.chain.name,
    simulated: ctx.chain.simulated,
    online: ctx.chainOnline(),
    demo: { available: ctx.demoPay !== null, low: ctx.demoPay?.low() ?? false },
    time: now(),
  }));

  app.post("/api/devices", (req, reply) => {
    const body = newDevice.parse(req.body ?? {});
    if (ctx.demoAddress === null) return reply.code(503).send({ error: "demo_unavailable" });
    if (!ctx.devicesPerIp.hit(req.ip)) return reply.code(429).send({ error: "rate_limited" });
    const at = now();
    const deviceToken = newToken();
    const streamToken = newToken();
    const shop: Shop = {
      id: ctx.newShopId(),
      name: config.demo.shop.name,
      mode: "demo",
      network: config.demo.network,
      address: ctx.demoAddress,
      addressVerified: true,
      locale: body.locale,
      createdAt: at,
    };
    store.tx(() => {
      store.insertShop(shop);
      config.demo.shop.presets.forEach((p, i) =>
        store.insertPreset(shop.id, { labelKey: p.label_key, label: null, amountNano: gramToNano(p.amount), position: i }),
      );
      store.insertDevice({ id: ctx.newId(), shopId: shop.id, tokenHash: hashToken(deviceToken), streamHash: hashToken(streamToken), at });
      store.logEvent(shop.id, "device_created", { mode: shop.mode }, at);
    });
    return reply.code(201).send({ deviceToken, streamToken, shop: shopPublicView(shop) });
  });

  app.get("/api/state", (req, reply) => {
    const a = authed(ctx, req, reply);
    return a ? stateView(ctx, a.shop) : reply;
  });

  app.post("/api/charges", (req, reply) => {
    const a = authed(ctx, req, reply);
    if (!a) return reply;
    const amount = BigInt(newCharge.parse(req.body).amountNano);
    const { min, max } = amountLimits(ctx, a.shop);
    if (amount < min || (max !== null && amount > max)) {
      return reply.code(422).send({ error: "amount_out_of_range", minNano: min.toString(), maxNano: max?.toString() ?? null });
    }
    return reply.code(201).send(chargeView(ctx.charges.create(a.shop, amount), now()));
  });

  app.post("/api/charges/:id/cancel", (req, reply) => {
    const a = authed(ctx, req, reply);
    if (!a) return reply;
    return chargeView(ctx.charges.cancel(a.shop.id, byId.parse(req.params).id), now());
  });

  app.post("/api/charges/:id/sent", (req, reply) => {
    const a = authed(ctx, req, reply);
    if (!a) return reply;
    const { boc } = sentBody.parse(req.body);
    let messageHash: string;
    try {
      messageHash = Cell.fromBase64(boc).hash().toString("hex");
    } catch {
      return reply.code(400).send({ error: "invalid_boc" });
    }
    ctx.charges.sent(a.shop.id, byId.parse(req.params).id, messageHash);
    return reply.code(202).send({ messageHash });
  });

  app.get("/api/shops/:id/public", (req, reply) => {
    const shop = store.shop(byId.parse(req.params).id);
    if (!shop) return reply.code(404).send({ error: "not_found" });
    const open = store.openCharge(shop.id);
    return { shop: shopPublicView(shop), charge: open ? chargeView(open, now()) : null, simulated: ctx.chain.simulated };
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof z.ZodError) return reply.code(400).send({ error: "invalid", issues: err.issues.map((i) => i.message) });
    if (err instanceof ChargeError) return reply.code(err.status).send({ error: err.code });
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 429) return reply.code(429).send({ error: "rate_limited" });
    if (status && status >= 400 && status < 500) return reply.code(status).send({ error: "bad_request" });
    reply.log.error(err);
    return reply.code(500).send({ error: "internal" });
  });
}
