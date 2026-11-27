// Server JSON (PRD §4.10, amounts are strings of nanograms) → lens events. Pure, tested against the server's own shapes.
import { orderPresets, type LensEvent, type Network, type OpenChargeView, type PaymentView } from "@lunas/shared";

export interface ChargeJson {
  readonly id: string;
  readonly code: string;
  readonly amountNano: string;
  readonly receivedNano: string;
  readonly status: "open" | "paid" | "expired" | "cancelled";
  readonly network: Network;
  readonly createdAt: number;
  readonly expiresAt: number;
}

export interface PaymentJson {
  readonly hash: string;
  readonly from: string;
  readonly amountNano: string;
  readonly chargeId: string | null;
  /** Chain time of the transfer, ms. */
  readonly at: number;
  readonly simulated: boolean;
}

export interface PresetJson {
  readonly labelKey: string | null;
  readonly label: string | null;
  readonly amountNano: string;
  readonly lastUsedAt: number | null;
}

export interface ShopJson {
  readonly id: string;
  readonly name: string;
  readonly mode: "demo" | "merchant";
  readonly network: Network;
  readonly address: string;
}

export interface StateJson {
  readonly shop: ShopJson;
  readonly presets: readonly PresetJson[];
  readonly charge: ChargeJson | null;
  readonly lastPaid: PaymentJson | null;
  readonly today: { readonly count: number; readonly totalNano: string };
  /** `lagS`/`lagging`: how far the TON Center index trails the clock (ADR-0035); absent on older servers. */
  readonly chain: {
    readonly name: string;
    readonly simulated: boolean;
    readonly online: boolean;
    readonly lagS?: number;
    readonly lagging?: boolean;
  };
  readonly settings: { readonly ttlS: number; readonly paidHoldS: number };
  readonly serverTime: number;
}

export interface PaidJson {
  readonly charge: ChargeJson;
  readonly payment: PaymentJson;
}

export interface ChainLagJson {
  readonly lagS: number;
  readonly lagging: boolean;
}

export interface ReceivedJson {
  readonly payment: PaymentJson;
  readonly late: boolean;
}

export function openChargeView(c: ChargeJson): OpenChargeView {
  return { code: c.code, amountNano: BigInt(c.amountNano), receivedNano: BigInt(c.receivedNano), expiresAt: c.expiresAt };
}

/** Lens events for a charge update. PAID is never derived from a charge row: only the `paid` event carries it (PRD §4.7). */
export function chargeEvents(c: ChargeJson): LensEvent[] {
  switch (c.status) {
    case "open": {
      const open: LensEvent = { type: "charge_open", charge: openChargeView(c) };
      return BigInt(c.receivedNano) > 0n ? [open, { type: "short", receivedNano: BigInt(c.receivedNano) }] : [open];
    }
    case "expired":
      return [{ type: "expired" }];
    case "cancelled":
      return [{ type: "cancelled" }];
    case "paid":
      return [];
  }
}

/** Presets in list order: the most recently used first (PRD §4.4 smart default), the rest in configured order. */
export function presetOrder(presets: readonly PresetJson[]): bigint[] {
  let last: PresetJson | null = null;
  for (const p of presets) if (p.lastUsedAt !== null && (last?.lastUsedAt ?? -1) < p.lastUsedAt) last = p;
  return orderPresets(presets.map((p) => BigInt(p.amountNano)), last ? BigInt(last.amountNano) : null);
}

export function paymentView(p: PaymentJson): PaymentView {
  return { amountNano: BigInt(p.amountNano), from: p.from, simulated: p.simulated };
}

/**
 * Events for a full state (first SSE event, and after every reconnect). `openId` is the charge the lens was waiting on:
 * if it was paid while the stream was down, the lens shows that PAID from the server's record instead of losing it.
 */
export function stateEvents(s: StateJson, openId: string | null): LensEvent[] {
  const events: LensEvent[] = [{ type: "presets", amounts: presetOrder(s.presets) }];
  if (!s.chain.online) return [...events, { type: "offline" }];
  events.push({ type: "connected" });
  const c = s.charge;
  if (c === null) return openId === null ? events : [...events, { type: "cancelled" }];
  if (c.status === "paid" && c.id === openId && s.lastPaid?.chargeId === c.id) {
    return [...events, { type: "paid", payment: paymentView(s.lastPaid) }];
  }
  if (c.status !== "open" && c.id !== openId) return events;
  return [...events, ...chargeEvents(c)];
}
