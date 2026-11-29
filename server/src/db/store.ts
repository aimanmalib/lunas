// All SQL lives here. Callers get plain objects; bigint amounts are converted at this edge.
import type { Charge, ChargeStatus, Network } from "@lunas/shared";
import type { Db } from "./schema.js";

export type ShopMode = "demo" | "testnet" | "watch";

export interface Shop {
  readonly id: string;
  readonly name: string;
  readonly mode: ShopMode;
  readonly network: Network;
  /** Canonical raw form. */
  readonly address: string;
  readonly addressVerified: boolean;
  readonly locale: string;
  readonly createdAt: number;
}

export interface Preset {
  readonly id: number;
  readonly labelKey: string | null;
  readonly label: string | null;
  readonly amountNano: bigint;
  readonly position: number;
  readonly lastUsedAt: number | null;
}

export interface StoredCharge extends Charge {
  readonly shopId: string;
  readonly createdAt: number;
  readonly closedAt: number | null;
  readonly sentHash: string | null;
}

export interface Payment {
  readonly hash: string;
  readonly network: Network;
  readonly address: string;
  readonly from: string;
  readonly amountNano: bigint;
  readonly comment: string | null;
  readonly kind: string;
  readonly chargeId: string | null;
  readonly at: number;
}

interface ShopRow {
  id: string;
  name: string;
  mode: ShopMode;
  network: Network;
  address: string;
  address_verified: number;
  locale: string;
  created_at: number;
}
interface ChargeRow {
  id: string;
  shop_id: string;
  code: string;
  address: string;
  network: Network;
  amount_nano: string;
  received_nano: string;
  status: ChargeStatus;
  created_at: number;
  expires_at: number;
  closed_at: number | null;
  sent_hash: string | null;
}
interface PresetRow {
  id: number;
  label_key: string | null;
  label: string | null;
  amount_nano: string;
  position: number;
  last_used_at: number | null;
}
interface PaymentRow {
  hash: string;
  network: Network;
  address: string;
  from_addr: string;
  amount_nano: string;
  comment: string | null;
  kind: string;
  charge_id: string | null;
  at: number;
}

const toShop = (r: ShopRow): Shop => ({
  id: r.id,
  name: r.name,
  mode: r.mode,
  network: r.network,
  address: r.address,
  addressVerified: r.address_verified === 1,
  locale: r.locale,
  createdAt: r.created_at,
});
const toCharge = (r: ChargeRow): StoredCharge => ({
  id: r.id,
  shopId: r.shop_id,
  code: r.code,
  address: r.address,
  network: r.network,
  amountNano: BigInt(r.amount_nano),
  receivedNano: BigInt(r.received_nano),
  status: r.status,
  createdAt: r.created_at,
  expiresAt: r.expires_at,
  closedAt: r.closed_at,
  sentHash: r.sent_hash,
});
const toPreset = (r: PresetRow): Preset => ({
  id: r.id,
  labelKey: r.label_key,
  label: r.label,
  amountNano: BigInt(r.amount_nano),
  position: r.position,
  lastUsedAt: r.last_used_at,
});
const toPayment = (r: PaymentRow): Payment => ({
  hash: r.hash,
  network: r.network,
  address: r.address,
  from: r.from_addr,
  amountNano: BigInt(r.amount_nano),
  comment: r.comment,
  kind: r.kind,
  chargeId: r.charge_id,
  at: r.at,
});

export class Store {
  constructor(readonly db: Db) {}

  /** Runs `fn` in one SQLite transaction (all or nothing). */
  tx<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  insertShop(s: Shop): void {
    this.db
      .prepare(
        `INSERT INTO shops (id, name, mode, network, address, address_verified, locale, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(s.id, s.name, s.mode, s.network, s.address, s.addressVerified ? 1 : 0, s.locale, s.createdAt);
  }

  shop(id: string): Shop | null {
    const r = this.db.prepare(`SELECT * FROM shops WHERE id = ?`).get(id) as ShopRow | undefined;
    return r ? toShop(r) : null;
  }

  shopsAt(address: string, network: Network): Shop[] {
    const rows = this.db.prepare(`SELECT * FROM shops WHERE address = ? AND network = ?`).all(address, network) as ShopRow[];
    return rows.map(toShop);
  }

  insertPreset(shopId: string, p: { labelKey: string | null; label: string | null; amountNano: bigint; position: number }): void {
    this.db
      .prepare(`INSERT INTO presets (shop_id, label_key, label, amount_nano, position) VALUES (?, ?, ?, ?, ?)`)
      .run(shopId, p.labelKey, p.label, p.amountNano.toString(), p.position);
  }

  presets(shopId: string): Preset[] {
    const rows = this.db.prepare(`SELECT * FROM presets WHERE shop_id = ? ORDER BY position`).all(shopId) as PresetRow[];
    return rows.map(toPreset);
  }

  /** Telegram back office (/price, ADR-0047): change one preset's amount and give it a typed name. */
  updatePreset(shopId: string, id: number, label: string, amountNano: bigint): void {
    this.db
      .prepare(`UPDATE presets SET label = ?, label_key = NULL, amount_nano = ? WHERE shop_id = ? AND id = ?`)
      .run(label, amountNano.toString(), shopId, id);
  }

  deletePreset(shopId: string, id: number): void {
    this.db.prepare(`DELETE FROM presets WHERE shop_id = ? AND id = ?`).run(shopId, id);
  }

  touchPreset(shopId: string, amountNano: bigint, at: number): void {
    this.db
      .prepare(`UPDATE presets SET last_used_at = ? WHERE shop_id = ? AND amount_nano = ?`)
      .run(at, shopId, amountNano.toString());
  }

  insertDevice(d: { id: string; shopId: string; tokenHash: string; streamHash: string; at: number }): void {
    this.db
      .prepare(
        `INSERT INTO devices (id, shop_id, token_hash, stream_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(d.id, d.shopId, d.tokenHash, d.streamHash, d.at, d.at);
  }

  deviceBy(column: "token_hash" | "stream_hash", hash: string): { id: string; shopId: string } | null {
    const r = this.db.prepare(`SELECT id, shop_id FROM devices WHERE ${column} = ?`).get(hash) as
      | { id: string; shop_id: string }
      | undefined;
    return r ? { id: r.id, shopId: r.shop_id } : null;
  }

  touchDevice(id: string, at: number): void {
    this.db.prepare(`UPDATE devices SET last_seen_at = ? WHERE id = ?`).run(at, id);
  }

  charge(id: string): StoredCharge | null {
    const r = this.db.prepare(`SELECT * FROM charges WHERE id = ?`).get(id) as ChargeRow | undefined;
    return r ? toCharge(r) : null;
  }

  openCharge(shopId: string): StoredCharge | null {
    const r = this.db.prepare(`SELECT * FROM charges WHERE shop_id = ? AND status = 'open'`).get(shopId) as
      | ChargeRow
      | undefined;
    return r ? toCharge(r) : null;
  }

  latestCharge(shopId: string): StoredCharge | null {
    const r = this.db
      .prepare(`SELECT * FROM charges WHERE shop_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`)
      .get(shopId) as ChargeRow | undefined;
    return r ? toCharge(r) : null;
  }

  openCodes(address: string, network: Network): Set<string> {
    const rows = this.db
      .prepare(`SELECT code FROM charges WHERE address = ? AND network = ? AND status = 'open'`)
      .all(address, network) as { code: string }[];
    return new Set(rows.map((r) => r.code));
  }

  /** Every charge (any status) that a transfer with this comment could concern. */
  chargesWithCode(address: string, network: Network, code: string): StoredCharge[] {
    const rows = this.db
      .prepare(`SELECT * FROM charges WHERE address = ? AND network = ? AND code = ?`)
      .all(address, network, code) as ChargeRow[];
    return rows.map(toCharge);
  }

  insertCharge(c: StoredCharge): void {
    this.db
      .prepare(
        `INSERT INTO charges (id, shop_id, code, address, network, amount_nano, received_nano, status, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        c.id,
        c.shopId,
        c.code,
        c.address,
        c.network,
        c.amountNano.toString(),
        c.receivedNano.toString(),
        c.status,
        c.createdAt,
        c.expiresAt,
      );
  }

  /** Closes an open charge. Returns false when it was not open any more (no double close). */
  closeCharge(id: string, status: Exclude<ChargeStatus, "open">, at: number, receivedNano?: bigint): boolean {
    const r =
      receivedNano === undefined
        ? this.db
            .prepare(`UPDATE charges SET status = ?, closed_at = ? WHERE id = ? AND status = 'open'`)
            .run(status, at, id)
        : this.db
            .prepare(`UPDATE charges SET status = ?, closed_at = ?, received_nano = ? WHERE id = ? AND status = 'open'`)
            .run(status, at, receivedNano.toString(), id);
    return r.changes === 1;
  }

  setReceived(id: string, receivedNano: bigint): void {
    this.db
      .prepare(`UPDATE charges SET received_nano = ? WHERE id = ? AND status = 'open'`)
      .run(receivedNano.toString(), id);
  }

  setSentHash(id: string, hash: string): void {
    this.db.prepare(`UPDATE charges SET sent_hash = ? WHERE id = ?`).run(hash, id);
  }

  /** Open charges whose expiry plus grace has passed. */
  dueToExpire(now: number, graceMs: number): StoredCharge[] {
    const rows = this.db
      .prepare(`SELECT * FROM charges WHERE status = 'open' AND expires_at + ? < ?`)
      .all(graceMs, now) as ChargeRow[];
    return rows.map(toCharge);
  }

  /** Addresses the watcher must poll: open charges, charges closed after `closedSince` (late payments), open streams. */
  /** Addresses to poll. `hot` = an open charge or a connected device there (poll fast); otherwise only a recently closed charge. */
  watchTargets(shopIds: readonly string[], closedSince: number): { address: string; network: Network; hot: boolean }[] {
    const rows = this.db
      .prepare(
        `SELECT address, network, MAX(hot) AS hot FROM (
           SELECT address, network, CASE WHEN status = 'open' THEN 1 ELSE 0 END AS hot FROM charges
             WHERE status = 'open' OR closed_at >= ?
           UNION ALL
           SELECT address, network, 1 AS hot FROM shops WHERE id IN (SELECT value FROM json_each(?))
         ) GROUP BY address, network`,
      )
      .all(closedSince, JSON.stringify(shopIds)) as { address: string; network: Network; hot: number }[];
    return rows.map((r) => ({ address: r.address, network: r.network, hot: r.hot === 1 }));
  }

  paymentSeen(hash: string): boolean {
    return this.db.prepare(`SELECT 1 FROM payments WHERE hash = ?`).get(hash) !== undefined;
  }

  insertPayment(p: Payment, recordedAt: number): void {
    this.db
      .prepare(
        `INSERT INTO payments (hash, network, address, from_addr, amount_nano, comment, kind, charge_id, at, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(p.hash, p.network, p.address, p.from, p.amountNano.toString(), p.comment, p.kind, p.chargeId, p.at, recordedAt);
  }

  lastPaid(shopId: string): Payment | null {
    const r = this.db
      .prepare(
        `SELECT p.* FROM payments p JOIN charges c ON c.id = p.charge_id
         WHERE c.shop_id = ? AND p.kind = 'paid' ORDER BY p.recorded_at DESC LIMIT 1`,
      )
      .get(shopId) as PaymentRow | undefined;
    return r ? toPayment(r) : null;
  }

  /** Paid charges closed since `since` (ms): the READY line "today N · total". */
  paidSince(shopId: string, since: number): { count: number; totalNano: bigint } {
    const rows = this.db
      .prepare(`SELECT amount_nano FROM charges WHERE shop_id = ? AND status = 'paid' AND closed_at >= ?`)
      .all(shopId, since) as { amount_nano: string }[];
    return { count: rows.length, totalNano: rows.reduce((sum, r) => sum + BigInt(r.amount_nano), 0n) };
  }

  logEvent(shopId: string | null, kind: string, data: unknown, at: number): void {
    this.db.prepare(`INSERT INTO events (shop_id, kind, data, at) VALUES (?, ?, ?, ?)`).run(shopId, kind, JSON.stringify(data), at);
  }

  /** One live pair code per shop (PRD §4.6): a new request replaces the old one; expired codes are swept on the way. */
  putPairCode(code: string, shopId: string, expiresAt: number, now: number): void {
    this.tx(() => {
      this.db.prepare(`DELETE FROM pair_codes WHERE shop_id = ? OR expires_at <= ?`).run(shopId, now);
      this.db.prepare(`INSERT INTO pair_codes (code, shop_id, expires_at) VALUES (?, ?, ?)`).run(code, shopId, expiresAt);
    });
  }

  pairCodeTaken(code: string, now: number): boolean {
    return this.db.prepare(`SELECT 1 FROM pair_codes WHERE code = ? AND expires_at > ?`).get(code, now) !== undefined;
  }

  /** Single use: a valid code is deleted as it is read. Returns the shop id, or null for an unknown or expired code. */
  takePairCode(code: string, now: number): string | null {
    return this.tx(() => {
      const r = this.db.prepare(`SELECT shop_id FROM pair_codes WHERE code = ? AND expires_at > ?`).get(code, now) as
        | { shop_id: string }
        | undefined;
      this.db.prepare(`DELETE FROM pair_codes WHERE code = ?`).run(code);
      return r?.shop_id ?? null;
    });
  }

  linkChat(shopId: string, chatId: string, at: number): void {
    this.db.prepare(`INSERT OR IGNORE INTO tg_links (shop_id, chat_id, created_at) VALUES (?, ?, ?)`).run(shopId, chatId, at);
  }

  chatsOf(shopId: string): string[] {
    const rows = this.db.prepare(`SELECT chat_id FROM tg_links WHERE shop_id = ? ORDER BY created_at`).all(shopId) as { chat_id: string }[];
    return rows.map((r) => r.chat_id);
  }

  shopsOfChat(chatId: string): Shop[] {
    const rows = this.db
      .prepare(`SELECT s.* FROM shops s JOIN tg_links l ON l.shop_id = s.id WHERE l.chat_id = ? ORDER BY l.created_at`)
      .all(chatId) as ShopRow[];
    return rows.map(toShop);
  }

  /** A merchant's own receiving address, pasted in the bot: unverified until ton_proof exists (ADR-0006). */
  setShopAddress(shopId: string, mode: ShopMode, network: Network, address: string, verified: boolean): void {
    this.db
      .prepare(`UPDATE shops SET mode = ?, network = ?, address = ?, address_verified = ? WHERE id = ?`)
      .run(mode, network, address, verified ? 1 : 0, shopId);
  }

  /** `/delete`: every shop linked to the chat and everything under it, then the chat's links. Returns shops removed. */
  deleteChatShops(chatId: string): number {
    return this.tx(() => {
      const ids = this.shopsOfChat(chatId).map((s) => s.id);
      for (const id of ids) {
        this.db.prepare(`DELETE FROM payments WHERE charge_id IN (SELECT id FROM charges WHERE shop_id = ?)`).run(id);
        this.db.prepare(`DELETE FROM shops WHERE id = ?`).run(id);
      }
      this.db.prepare(`DELETE FROM tg_links WHERE chat_id = ?`).run(chatId);
      return ids.length;
    });
  }

  /** PRD §4.11: demo shops and everything under them go after the retention period. Returns shops removed. */
  purgeDemo(before: number): number {
    return this.tx(() => {
      this.db
        .prepare(
          `DELETE FROM payments WHERE charge_id IN
             (SELECT c.id FROM charges c JOIN shops s ON s.id = c.shop_id WHERE s.mode = 'demo' AND s.created_at < ?)`,
        )
        .run(before);
      return this.db.prepare(`DELETE FROM shops WHERE mode = 'demo' AND created_at < ?`).run(before).changes;
    });
  }
}
