// Pairing (PRD §4.6): the glasses ask for a 6-digit code (valid pair_code_ttl_s); the merchant sends it to the bot or the Mini
// App claims it, and that Telegram chat is linked to the glasses' shop for receipts. Codes are single use.
import type { Bus } from "../bus.js";
import type { Shop, Store } from "../db/store.js";

export const PAIR_DIGITS = 6;

/** "483 201", "483201" or "/pair 483-201" input → "483201"; anything else → null. */
export function normalizePairCode(text: string): string | null {
  const digits = text.replace(/[\s-]/g, "");
  return new RegExp(`^[0-9]{${PAIR_DIGITS}}$`).test(digits) ? digits : null;
}

/** A fresh code for the shop, unique among live codes. `randomInt(n)` returns 0..n-1. */
export function issuePairCode(
  store: Store,
  shopId: string,
  now: number,
  ttlMs: number,
  randomInt: (n: number) => number,
): { code: string; expiresAt: number } {
  const space = 10 ** PAIR_DIGITS;
  for (let i = 0; i < 20; i += 1) {
    const code = String(randomInt(space)).padStart(PAIR_DIGITS, "0");
    if (store.pairCodeTaken(code, now)) continue;
    const expiresAt = now + ttlMs;
    store.putPairCode(code, shopId, expiresAt, now);
    return { code, expiresAt };
  }
  throw new Error("no free pair code");
}

/** Links the chat to the code's shop and tells the glasses (SSE `paired`). Null = unknown or expired code. */
export function claimPairCode(store: Store, bus: Bus, code: string, chatId: string, now: number): Shop | null {
  const shopId = store.takePairCode(code, now);
  const shop = shopId ? store.shop(shopId) : null;
  if (!shop) return null;
  store.tx(() => {
    store.linkChat(shop.id, chatId, now);
    store.logEvent(shop.id, "tg_paired", {}, now);
  });
  bus.publish(shop.id, { kind: "paired", data: {} });
  return shop;
}
