// Everything a route needs, built once in app.ts.
import type { LunasConfig } from "../config.js";
import type { Bus } from "../bus.js";
import type { Chain } from "../chain/chain.js";
import type { ChainLag } from "../chain/index-clock.js";
import type { Charges } from "../charges.js";
import type { Shop, Store } from "../db/store.js";
import { chargeView, paymentView, presetView, shopPublicView } from "../views.js";
import type { DemoPay } from "./demo.js";
import type { Window } from "./limits.js";

export interface Ctx {
  readonly config: LunasConfig;
  readonly store: Store;
  readonly bus: Bus;
  readonly chain: Chain;
  readonly charges: Charges;
  readonly now: () => number;
  readonly newId: () => string;
  readonly newShopId: () => string;
  /** Merchant demo wallet, canonical raw form; null = demo shops cannot be created (503). */
  readonly demoAddress: string | null;
  readonly perToken: Window;
  readonly devicesPerIp: Window;
  /** Customer demo wallet; null = demo pay answers 503 (no mnemonic, or the fake chain). */
  readonly demoPay: DemoPay | null;
  readonly demoLimits: { readonly global: Window; readonly perShop: Window; readonly perIp: Window };
  /** Chain link state from the watcher: false = lenses show NO CONNECTION. */
  readonly chainOnline: () => boolean;
  /** Bot username when the bot token is configured, else null (no page links to a bot that is not running). */
  readonly telegramBot: string | null;
  /** How far the chain index trails the clock (ADR-0035). */
  readonly chainLag: () => ChainLag;
}

/** Full state for one shop's glasses or phone: sent by GET /api/state and as the first SSE event. */
export function stateView(ctx: Ctx, shop: Shop) {
  const { store, now, chain, config } = ctx;
  const charge = store.openCharge(shop.id) ?? store.latestCharge(shop.id);
  const last = store.lastPaid(shop.id);
  const today = store.paidSince(shop.id, dayStart(now(), config.lens.today_utc_offset_min));
  return {
    shop: shopPublicView(shop),
    presets: store.presets(shop.id).map(presetView),
    charge: charge ? chargeView(charge, now(), ctx.chainLag().lagging) : null,
    lastPaid: last ? paymentView(last, chain.simulated) : null,
    today: { count: today.count, totalNano: today.totalNano.toString() },
    chain: { name: chain.name, simulated: chain.simulated, online: ctx.chainOnline(), ...ctx.chainLag() },
    settings: { ttlS: config.charge.ttl_s, paidHoldS: config.charge.paid_hold_s },
    serverTime: now(),
  };
}

/** Start of the merchant's day (ms) for a fixed UTC offset in minutes (config lens.today_utc_offset_min). */
export function dayStart(now: number, offsetMin: number): number {
  const shift = offsetMin * 60_000;
  const day = 86_400_000;
  return Math.floor((now + shift) / day) * day - shift;
}
