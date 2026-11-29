// Builds the Fastify app with injected clock, randomness and chain, so tests run it in memory against the fake chain.
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import type { FastifyServerOptions } from "fastify";
import { Bus } from "../bus.js";
import type { Chain } from "../chain/chain.js";
import { IndexClock } from "../chain/index-clock.js";
import { Charges } from "../charges.js";
import type { LunasConfig } from "../config.js";
import type { Store } from "../db/store.js";
import { Watcher } from "../watcher.js";
import { stateView } from "./context.js";
import type { Ctx } from "./context.js";
import { demoRoutes } from "./demo.js";
import type { DemoPay } from "./demo.js";
import { Window } from "./limits.js";
import { pages } from "./pages.js";
import type { PageRoots } from "./pages.js";
import { publicRoutes } from "./public.js";
import { routes } from "./routes.js";
import { sse } from "./sse.js";
import { tgRoutes } from "./tg.js";
import { voiceRoutes } from "./voice.js";
import type { Stt } from "./voice.js";
import type { TgRuntime } from "./tg.js";
import { createBot } from "../tg/bot.js";
import { attachReceipts } from "../tg/receipts.js";
import type { Messages } from "@lunas/shared";

export interface AppOptions {
  readonly config: LunasConfig;
  readonly store: Store;
  readonly chain: Chain;
  readonly demoAddress: string | null;
  readonly demoPay?: DemoPay | null;
  readonly now?: () => number;
  readonly randomIndex?: (n: number) => number;
  readonly logger?: FastifyServerOptions["logger"];
  readonly onWatcherError?: (e: unknown) => void;
  /** Built pages to serve next to the API; omitted in API tests. */
  readonly pages?: PageRoots;
  /** The bot. Omitted (no token in state/secrets.env) = bot routes answer 503 and pages show no Telegram link. */
  readonly telegram?: { readonly token: string; readonly webhookSecret: string; readonly messages: (locale: string) => Messages };
  readonly onTelegramError?: (e: unknown) => void;
  /** Speech-to-text for POST /api/voice. Omitted = voice answers 503 (config [voice] enabled = false, or no sidecar). */
  readonly stt?: Stt | null;
  /** English messages: the built-in preset names voice orders listen for (ADR-0048). */
  readonly menuMessages?: Messages;
}

const SHOP_ID_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const newShopId = (): string =>
  [...randomBytes(10)].map((b) => SHOP_ID_ALPHABET.charAt(b % SHOP_ID_ALPHABET.length)).join("");

export async function buildApp(o: AppOptions) {
  const now = o.now ?? Date.now;
  const { config, store, chain } = o;
  const bus = new Bus();
  const indexClock = new IndexClock(now, config.watcher.index_lag_warn_s * 1000);
  const charges = new Charges({
    store,
    bus,
    now,
    randomIndex: o.randomIndex ?? ((n) => randomInt(n)),
    newId: randomUUID,
    ttlMs: config.charge.ttl_s * 1000,
    graceMs: config.charge.settle_grace_s * 1000,
    maxHoldMs: config.charge.max_hold_s * 1000,
    lagging: () => indexClock.lag().lagging,
    clockSlackMs: config.charge.chain_clock_slack_s * 1000,
    simulated: chain.simulated,
  });
  // Chain link changes go to every open stream as a fresh state, so lenses switch to and from NO CONNECTION.
  let ctxRef: Ctx | null = null;
  const watcher = new Watcher(
    {
      store,
      bus,
      chain,
      charges,
      now,
      clock: indexClock,
      // Every open stream hears the lag (lens and phone notice); pay pages re-read their public view on any event.
      onLag: (lag) => {
        for (const id of bus.connectedShops()) bus.publish(id, { kind: "chain_lag", data: lag });
      },
      onOnline: () => {
        const c = ctxRef;
        if (!c) return;
        for (const id of bus.connectedShops()) {
          const shop = store.shop(id);
          if (shop) bus.publish(id, { kind: "state", data: stateView(c, shop) });
        }
      },
      ...(o.onWatcherError ? { onError: o.onWatcherError } : {}),
    },
    {
      pollMs: config.watcher.poll_ms,
      idlePollMs: config.watcher.idle_poll_ms,
      lateWatchMs: config.charge.late_watch_s * 1000,
      offlineAfterMs: config.watcher.offline_after_s * 1000,
      backoffMaxMs: config.watcher.backoff_max_s * 1000,
      indexPollMs: config.watcher.index_poll_s * 1000,
    },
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
    demoPay: o.demoPay ?? null,
    demoLimits: {
      global: new Window(config.demo.pays_per_minute_global, 60_000, now),
      perShop: new Window(config.demo.pays_per_day_per_device, 86_400_000, now),
      perIp: new Window(config.demo.pays_per_day_per_ip, 86_400_000, now),
    },
    chainOnline: () => watcher.online(),
    chainLag: () => indexClock.lag(),
    telegramBot: o.telegram ? config.telegram.bot_username : null,
  };
  ctxRef = ctx;

  let tg: TgRuntime | null = null;
  let stopReceipts = (): void => undefined;
  if (o.telegram) {
    const { token, webhookSecret, messages } = o.telegram;
    const onError = o.onTelegramError ?? ((): void => undefined);
    const claims = new Window(config.telegram.pair_claims_per_hour_chat, 3_600_000, now);
    const bot = createBot(token, {
      config,
      store,
      bus,
      charges,
      now,
      messages,
      claims,
      refresh: (shopId) => {
        const shop = store.shop(shopId);
        if (shop) bus.publish(shopId, { kind: "state", data: stateView(ctx, shop) });
      },
      onError,
    });
    tg = { bot, token, webhookSecret, claims };
    stopReceipts = attachReceipts({
      bus,
      store,
      messages,
      explorer: (network) => config.networks[network].explorer,
      send: async (chatId, text) => {
        const sent = await bot.api.sendMessage(chatId, text, { link_preview_options: { is_disabled: true } });
        // Message id only (never the chat id or the text): the operator's proof that a receipt reached Telegram.
        app.log.info({ message_id: sent.message_id }, "telegram receipt sent");
      },
      onError,
    });
  }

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
  demoRoutes(app, ctx);
  publicRoutes(app, ctx);
  sse(app, ctx);
  tgRoutes(app, ctx, tg);
  voiceRoutes(app, ctx, o.stt ?? null, o.menuMessages ?? {});
  if (o.pages) await pages(app, config, o.pages);
  app.addHook("onClose", (_app, done) => {
    watcher.stop();
    stopReceipts();
    done();
  });
  return { app, bus, charges, watcher, bot: tg?.bot ?? null };
}
