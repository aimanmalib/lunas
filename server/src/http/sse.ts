// GET /api/stream?t=<stream token>: server-sent events for one shop (state first, then charge/paid/received, ping every
// sse_ping_s). The reply is hijacked, so CORS and caching headers are written here by hand.
import type { FastifyInstance } from "fastify";
import type { ServerResponse } from "node:http";
import { z } from "zod";
import { hashToken } from "./auth.js";
import { stateView } from "./context.js";
import type { Ctx } from "./context.js";

const query = z.object({ t: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/) });

export function sse(app: FastifyInstance, ctx: Ctx): void {
  const open = new Set<{ raw: ServerResponse; close: () => void }>();

  app.get("/api/stream", (req, reply) => {
    const parsed = query.safeParse(req.query);
    const device = parsed.success ? ctx.store.deviceBy("stream_hash", hashToken(parsed.data.t)) : null;
    const shop = device ? ctx.store.shop(device.shopId) : null;
    if (!device || !shop) return reply.code(401).send({ error: "unauthorized" });

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      "access-control-allow-origin": "*",
    });
    const send = (kind: string, data: unknown): void => {
      raw.write(`event: ${kind}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    send("state", stateView(ctx, shop));
    const unsubscribe = ctx.bus.subscribe(shop.id, (e) => send(e.kind, e.data), "device");
    const ping = setInterval(() => send("ping", { at: ctx.now() }), ctx.config.server.sse_ping_s * 1000);
    const entry = {
      raw,
      close: (): void => {
        clearInterval(ping);
        unsubscribe();
        open.delete(entry);
      },
    };
    open.add(entry);
    req.raw.on("close", entry.close);
    return reply;
  });

  app.addHook("onClose", (_app, done) => {
    for (const e of [...open]) {
      e.close();
      e.raw.end();
    }
    done();
  });
}
