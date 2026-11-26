// Builds the Fastify app with injected clock, randomness and chain, so tests run it in memory against the fake chain.
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import type { FastifyServerOptions } from "fastify";
import { Bus } from "../bus.js";
import type { Chain } from "../chain/chain.js";
import { Charges } from "../charges.js";
import type { LunasConfig } from "../config.js";
import type { Store } from "../db/store.js";
import { Watcher } from "../watcher.js";
import type { Ctx } from "./context.js";
import { Window } from "./limits.js";
import { routes } from "./routes.js";
import { sse } from "./sse.js";

export interface AppOptions {
  readonly config: LunasConfig;
  readonly store: Store;
  readonly chain: Chain;
  readonly demoAddress: string | null;
  readonly now?: () => number;
  readonly randomIndex?: (n: number) => number;
  readonly logger?: FastifyServerOptions["logger"];
}

const SHOP_ID_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const newShopId = (): string =>
  [...randomBytes(10)].map((b) => SHOP_ID_ALPHABET.charAt(b % SHOP_ID_ALPHABET.length)).join("");

export async function buildApp(o: AppOptions) {
  const now = o.now ?? Date.now;
  const { config, store, chain } = o;
  const bus = new Bus();
  const charges = new Charges({
    store,
    bus,
    now,
    randomIndex: o.randomIndex ?? ((n) => randomInt(n)),
    newId: randomUUID,
    ttlMs: config.charge.ttl_s * 1000,
    graceMs: config.charge.settle_grace_s * 1000,
    simulated: chain.simulated,
  });
  const watcher = new Watcher(
    { store, bus, chain, charges, now },
    config.watcher.poll_ms,
    config.charge.late_watch_s * 1000,
  );
  const ctx: Ctx = {
    config,
    store,
    bus,
    chain,
    charges,
    now,
    newId: randomUUID,
    newShopId,
    demoAddress: o.demoAddress,
    perToken: new Window(config.server.rate_per_minute_token, 60_000, now),
    devicesPerIp: new Window(config.server.devices_per_hour_ip, 3_600_000, now),
  };

  const app = Fastify({
    logger: o.logger ?? false,
    // Trust exactly the configured number of proxy hops (traefik) for the client IP used by rate limits.
    trustProxy: (_address: string, hop: number) => hop < config.server.trust_proxy_hops,
    bodyLimit: config.server.body_limit_bytes,
    forceCloseConnections: true,
  });
  // No cookies anywhere: the .ehpk app runs from another origin and authenticates with a bearer token (PRD §4.10).
  await app.register(cors, { origin: "*", methods: ["GET", "POST", "PUT", "DELETE"], allowedHeaders: ["authorization", "content-type"] });
  await app.register(rateLimit, { max: config.server.rate_per_minute_ip, timeWindow: 60_000, keyGenerator: (req) => req.ip });
  routes(app, ctx);
  sse(app, ctx);
  app.addHook("onClose", (_app, done) => {
    watcher.stop();
    done();
  });
  return { app, bus, charges, watcher };
}
