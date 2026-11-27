// Applies the pure rules from @lunas/shared to the database. Every state change happens in one SQLite transaction and is
// published to the shop's live streams only after it commits.
import { matchTransfer, newChargeCode } from "@lunas/shared";
import type { IncomingTransfer, Match } from "@lunas/shared";
import type { Bus } from "./bus.js";
import type { Shop, StoredCharge, Store } from "./db/store.js";
import { chargeView, paymentView } from "./views.js";

export class ChargeError extends Error {
  constructor(
    readonly code: "charge_open" | "code_taken" | "not_found" | "not_open",
    readonly status: number,
  ) {
    super(code);
  }
}

export interface ChargeDeps {
  readonly store: Store;
  readonly bus: Bus;
  readonly now: () => number;
  readonly randomIndex: (n: number) => number;
  readonly newId: () => string;
  readonly ttlMs: number;
  readonly graceMs: number;
  /** A charge the index has not covered past expiry + grace is still closed this long after expiry (PRAHANTAR J12). */
  readonly maxHoldMs: number;
  /** The chain index runs late: an open charge past its expiry is shown as still waiting, not expired (ADR-0035). */
  readonly lagging?: () => boolean;
  /** Chain time may trail the server clock by this much (PRD §4.7 matcher, ADR-0018). */
  readonly clockSlackMs: number;
  readonly simulated: boolean;
}

const isUniqueViolation = (e: unknown): boolean =>
  typeof e === "object" && e !== null && "code" in e && String((e as { code: unknown }).code).startsWith("SQLITE_CONSTRAINT");

export class Charges {
  constructor(private readonly d: ChargeDeps) {}

  create(shop: Shop, amountNano: bigint): StoredCharge {
    const { store, now } = this.d;
    const at = now();
    const charge = store.tx(() => {
      if (store.openCharge(shop.id)) throw new ChargeError("charge_open", 409);
      let code: string;
      try {
        code = newChargeCode(this.d.randomIndex, store.openCodes(shop.address, shop.network));
      } catch {
        throw new ChargeError("code_taken", 409);
      }
      const c: StoredCharge = {
        id: this.d.newId(),
        shopId: shop.id,
        code,
        address: shop.address,
        network: shop.network,
        amountNano,
        receivedNano: 0n,
        status: "open",
        createdAt: at,
        expiresAt: at + this.d.ttlMs,
        closedAt: null,
        sentHash: null,
      };
      try {
        store.insertCharge(c);
      } catch (e) {
        // The unique index is the last word: a code already open on this address is refused, never shared.
        if (isUniqueViolation(e)) throw new ChargeError("code_taken", 409);
        throw e;
      }
      store.touchPreset(shop.id, amountNano, at);
      store.logEvent(shop.id, "charge_created", { id: c.id, code: c.code, amountNano: amountNano.toString() }, at);
      return c;
    });
    this.publishCharge(charge);
    return charge;
  }

  cancel(shopId: string, chargeId: string): StoredCharge {
    const { store, now } = this.d;
    const at = now();
    const c = store.tx(() => {
      const found = store.charge(chargeId);
      if (!found || found.shopId !== shopId) throw new ChargeError("not_found", 404);
      if (!store.closeCharge(chargeId, "cancelled", at)) throw new ChargeError("not_open", 409);
      store.logEvent(shopId, "charge_cancelled", { id: chargeId }, at);
      return store.charge(chargeId);
    });
    if (!c) throw new ChargeError("not_found", 404);
    this.publishCharge(c);
    return c;
  }

  /** The wallet returned a signed message: kept for message lookup (P1c); confirmation still comes from the watcher. */
  sent(shopId: string, chargeId: string, messageHash: string): void {
    const { store, now } = this.d;
    store.tx(() => {
      const found = store.charge(chargeId);
      if (!found || found.shopId !== shopId) throw new ChargeError("not_found", 404);
      store.setSentHash(chargeId, messageHash);
      store.logEvent(shopId, "charge_sent", { id: chargeId, messageHash }, now());
    });
  }

  /** Decides and records one transfer seen on the chain. Pending transfers are not recorded, so they match once final. */
  apply(tx: IncomingTransfer): Match {
    const { store, now } = this.d;
    const at = now();
    const result = store.tx(() => {
      const candidates = tx.comment === null ? [] : store.chargesWithCode(tx.to, tx.network, tx.comment);
      const seen = store.paymentSeen(tx.hash) ? new Set([tx.hash]) : new Set<string>();
      const m = matchTransfer(tx, candidates, seen, this.d.clockSlackMs);
      if (m.kind === "duplicate" || m.kind === "pending" || m.kind === "seen") return { m, charge: null };
      const chargeId = "chargeId" in m ? m.chargeId : null;
      store.insertPayment(
        {
          hash: tx.hash,
          network: tx.network,
          address: tx.to,
          from: tx.from,
          amountNano: tx.amountNano,
          comment: tx.comment,
          kind: m.kind,
          chargeId,
          at: tx.at,
        },
        at,
      );
      if (m.kind === "paid" && !store.closeCharge(m.chargeId, "paid", at, m.receivedNano)) {
        throw new Error("matched charge was not open");
      }
      if (m.kind === "short") store.setReceived(m.chargeId, m.receivedNano);
      const charge = chargeId ? store.charge(chargeId) : null;
      store.logEvent(charge?.shopId ?? null, `payment_${m.kind}`, { hash: tx.hash, chargeId }, at);
      return { m, charge };
    });
    this.publishMatch(tx, result.m, result.charge);
    return result.m;
  }

  /**
   * Closes open charges whose expiry plus grace has passed on the CHAIN clock: `coveredAt(charge)` is the chain time up to which
   * the charge's address has been read (null = never read). A late index therefore holds the charge open, so a transfer sent in
   * time still pays it when it is finally indexed; `maxHoldMs` after expiry the charge closes regardless. Without `coveredAt`
   * the server clock stands in (a chain that cannot fall behind).
   */
  expireDue(coveredAt?: (c: StoredCharge) => number | null): number {
    const { store, now, graceMs, maxHoldMs } = this.d;
    const at = now();
    const covered = coveredAt ?? ((): number => at);
    const closed = store.tx(() =>
      store.dueToExpire(at, graceMs).filter((c) => {
        const reach = covered(c);
        const due = (reach !== null && reach > c.expiresAt + graceMs) || at > c.expiresAt + Math.max(maxHoldMs, graceMs);
        if (!due) return false;
        const ok = store.closeCharge(c.id, "expired", at);
        if (ok) store.logEvent(c.shopId, "charge_expired", { id: c.id }, at);
        return ok;
      }),
    );
    for (const c of closed) {
      const fresh = store.charge(c.id);
      if (fresh) this.publishCharge(fresh);
    }
    return closed.length;
  }

  private held(): boolean {
    return this.d.lagging?.() ?? false;
  }

  private publishCharge(c: StoredCharge): void {
    this.d.bus.publish(c.shopId, { kind: "charge", data: chargeView(c, this.d.now(), this.held()) });
  }

  private publishMatch(tx: IncomingTransfer, m: Match, charge: StoredCharge | null): void {
    const { bus, store, simulated } = this.d;
    const payment = paymentView(
      { hash: tx.hash, network: tx.network, address: tx.to, from: tx.from, amountNano: tx.amountNano, comment: tx.comment,
        kind: m.kind, chargeId: charge?.id ?? null, at: tx.at },
      simulated,
    );
    if (m.kind === "paid" && charge) {
      bus.publish(charge.shopId, {
        kind: "paid",
        data: { charge: chargeView(charge, this.d.now(), this.held()), payment, overNano: m.overNano.toString() },
      });
    } else if (m.kind === "short" && charge) {
      this.publishCharge(charge);
    } else if (m.kind === "late" && charge) {
      bus.publish(charge.shopId, { kind: "received", data: { payment, late: true } });
    } else if (m.kind === "received") {
      // Demo shops share one address: a transfer without a code is nobody's business there.
      for (const s of store.shopsAt(tx.to, tx.network)) {
        if (s.mode !== "demo") bus.publish(s.id, { kind: "received", data: { payment, late: false } });
      }
    }
  }
}
