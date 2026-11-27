// TON Center v2 `getTransactions` → IncomingTransfer (PRAHANTAR J12 (c), ADR-0036). v2 reads a liteserver directly, so it does not
// wait for the v3 indexer that fell 83–233 s behind on 27 Nov. Each v2 transaction carries its full BoC (`data`): this adapter
// parses that with @ton/core instead of trusting the summary fields, checks the BoC hash against `transaction_id.hash`, and applies
// the same three rules as v3.ts (external message, bounced back, aborted with bounce = not money in).
import { Cell, loadTransaction } from "@ton/core";
import type { IncomingTransfer, Network } from "@lunas/shared";
import { z } from "zod";
import { canonicalAddress } from "../address.js";
import type { Chain, IncomingPage } from "./chain.js";
import type { TonCenter } from "./toncenter.js";

const v2tx = z.object({
  utime: z.number().int(),
  data: z.string().min(1),
  transaction_id: z.object({ lt: z.string().regex(/^\d+$/), hash: z.string().min(1) }),
});
export const v2Page = z.object({ ok: z.literal(true), result: z.array(v2tx) });
export type V2Transaction = z.infer<typeof v2tx>;

/** Op 0 + UTF-8 tail = a text comment; anything else (or no body) = no comment. */
function textComment(body: Cell): string | null {
  try {
    const s = body.beginParse();
    if (s.remainingBits < 32 || s.loadUint(32) !== 0) return null;
    return s.loadStringTail();
  } catch {
    return null;
  }
}

/** The incoming value that stayed on `account`, or null when the transaction is not an incoming transfer. */
export function v2Transfer(t: V2Transaction, network: Network): IncomingTransfer | null {
  const cell = Cell.fromBase64(t.data);
  const hash = Buffer.from(t.transaction_id.hash, "base64").toString("hex");
  if (cell.hash().toString("hex") !== hash) throw new Error(`v2 transaction ${t.transaction_id.lt}: BoC does not match its hash`);
  const tx = loadTransaction(cell.beginParse());
  const msg = tx.inMessage;
  if (msg?.info.type !== "internal") return null; // external message (a wallet sending) or none: not money in
  const { info } = msg;
  if (info.bounced) return null;
  const aborted = tx.description.type === "generic" && tx.description.aborted;
  if (aborted && info.bounce) return null;
  return {
    hash,
    to: canonicalAddress(info.dest.toRawString()),
    from: canonicalAddress(info.src.toRawString()),
    network,
    amountNano: info.value.coins,
    comment: textComment(msg.body),
    final: true, // a liteserver answers from committed blocks only
    at: tx.now * 1000,
  };
}

export interface TonCenterV2Options {
  readonly pageSize: number;
  readonly lookbackMs: number;
  /** v2 pages newest first; a poll that finds more than one page of new transactions follows at most this many pages. */
  readonly maxPages: number;
  readonly now?: () => number;
}

/** Same cursor as TonCenterChain (the last logical time handed out), so the watcher can switch sources between two polls. */
export class TonCenterV2Chain implements Chain {
  readonly name = "toncenter-v2";
  readonly simulated = false;

  constructor(
    private readonly api: TonCenter,
    private readonly o: TonCenterV2Options,
  ) {}

  async incoming(address: string, network: Network, cursor: string | null): Promise<IncomingPage> {
    const after = cursor === null ? null : BigInt(cursor);
    const since = Math.floor(((this.o.now ?? Date.now)() - this.o.lookbackMs) / 1000);
    const isNew = (t: V2Transaction): boolean => (after === null ? t.utime >= since : BigInt(t.transaction_id.lt) > after);
    const found: V2Transaction[] = [];
    let from: V2Transaction["transaction_id"] | null = null;
    for (let page = 0; page < this.o.maxPages; page += 1) {
      const params: Record<string, string> = { address, limit: String(this.o.pageSize), archival: "true" };
      if (from) Object.assign(params, { lt: from.lt, hash: from.hash });
      const rows = v2Page.parse(await this.api.get(network, "/getTransactions", params)).result.filter((t) => !found.some((f) => f.transaction_id.lt === t.transaction_id.lt));
      const fresh = rows.filter(isNew);
      found.push(...fresh);
      const oldest = rows.at(-1);
      if (!oldest || fresh.length < rows.length || rows.length < this.o.pageSize - (from ? 1 : 0)) break;
      from = oldest.transaction_id;
    }
    found.sort((a, b) => (BigInt(a.transaction_id.lt) < BigInt(b.transaction_id.lt) ? -1 : 1));
    const transfers: IncomingTransfer[] = [];
    for (const t of found) {
      const tr = v2Transfer(t, network);
      if (tr && tr.to === address) transfers.push(tr);
    }
    return { transfers, cursor: found.at(-1)?.transaction_id.lt ?? cursor };
  }
}
