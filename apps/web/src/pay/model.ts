// Pay page logic as pure functions (tested without a browser): what to show, which pay buttons exist, which language.
// R3 / Telegram bot terms §7: inside a Telegram Mini App the only way to pay is TON Connect, so the demo wallet button is
// not rendered there at all.

export interface ShopView {
  readonly id: string;
  readonly name: string;
  readonly mode: string;
  readonly network: "testnet" | "mainnet";
}

export interface ChargeView {
  readonly id: string;
  readonly code: string;
  readonly amountNano: string;
  readonly receivedNano: string;
  readonly restNano: string;
  readonly status: string;
  readonly network: "testnet" | "mainnet";
  readonly address: string;
  readonly expiresAt: number;
  /** Base64 BoC of the text comment carrying the code (TON Connect message payload). */
  readonly payload: string;
}

export interface PaidView {
  readonly chargeId: string;
  readonly amountNano: string;
  readonly code: string | null;
  readonly hash: string;
  readonly explorerUrl: string;
  readonly at: number;
}

export interface PublicView {
  readonly shop: ShopView;
  readonly charge: ChargeView | null;
  readonly paid: PaidView | null;
  readonly simulated: boolean;
  readonly online: boolean;
  /** How far the TON Center index trails the clock (ADR-0035); absent on older servers. */
  readonly lag?: { readonly lagS: number; readonly lagging: boolean };
  readonly serverTime: number;
  /** The bot's card for this shop (t.me link); null while no bot runs, so the page never links to a dead bot. */
  readonly telegramUrl: string | null;
}

export type Screen = "loading" | "not_found" | "nothing" | "open" | "sent" | "expired" | "paid";

/** What the page shows for the latest view; `sentFor` = the charge this browser already paid (waiting for the chain). */
export function screenOf(view: PublicView | null | "not_found", sentFor: string | null): Screen {
  if (view === null) return "loading";
  if (view === "not_found") return "not_found";
  const c = view.charge;
  if (c) {
    if (c.status === "expired") return "expired";
    return c.id === sentFor ? "sent" : "open";
  }
  return view.paid ? "paid" : "nothing";
}

/** Seconds to show in the "running late" notice: only while the index lags and a charge is still waiting; null = no notice. */
export function lateNotice(view: PublicView | null | "not_found", screen: Screen): number | null {
  if (view === null || view === "not_found" || !view.lag?.lagging) return null;
  return screen === "open" || screen === "sent" ? view.lag.lagS : null;
}

/** The "reconnecting" line only matters while there is a shop to reconnect to; a missing shop is final. */
export function showOffline(view: PublicView | null | "not_found", link: boolean): boolean {
  return !link && view !== "not_found";
}

export interface PayOptions {
  readonly wallet: boolean;
  readonly demo: boolean;
  /** "Open in Telegram" target, outside Telegram only. */
  readonly telegram: string | null;
}

/** Buttons for an open charge. TON Connect always; the demo wallet only for demo shops and never inside Telegram. */
export function payOptions(shop: ShopView, inTelegram: boolean, telegramUrl: string | null = null): PayOptions {
  return { wallet: true, demo: shop.mode === "demo" && !inTelegram, telegram: inTelegram ? null : telegramUrl };
}

interface TelegramLike {
  readonly Telegram?: { readonly WebApp?: { readonly initData?: string } };
}

/** Inside a Telegram Mini App the Telegram script fills `initData`; in an ordinary browser it stays empty. */
export function inTelegram(w: TelegramLike): boolean {
  return Boolean(w.Telegram?.WebApp?.initData);
}

export type Lang = "en" | "ms";

/** `?lang=` wins, then the Telegram user's language, then the browser's; English when none is Malay or English. */
export function pickLang(query: string | null, telegram: string | undefined, browser: string): Lang {
  const norm = (c: string | null | undefined): Lang | null => {
    const v = c?.toLowerCase() ?? "";
    return v.startsWith("ms") ? "ms" : v.startsWith("en") ? "en" : null;
  };
  return norm(query) ?? norm(telegram) ?? norm(browser) ?? "en";
}

/** `m:ss` until expiry, never negative. */
export function timeLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** TON Connect network id for a shop network (CHAIN.TESTNET / CHAIN.MAINNET). */
export function chainId(network: "testnet" | "mainnet"): "-3" | "-239" {
  return network === "testnet" ? "-3" : "-239";
}

/** Shop id from `/p/<id>`; null for anything else. */
export function shopIdFrom(path: string): string | null {
  const m = /^\/p\/([A-Za-z0-9_-]{1,64})\/?$/.exec(path);
  return m?.[1] ?? null;
}

/** Error code from the server → locale key on the page. */
export function errorKey(code: string): string {
  return ["demo_low_balance", "demo_unavailable", "rate_limited", "demo_busy", "demo_pay_failed"].includes(code) ? `pay.error.${code}` : "pay.error.other";
}
