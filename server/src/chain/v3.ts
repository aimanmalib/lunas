// TON Center v3 `transactions` → IncomingTransfer, and the Chain that polls it (PRD §4.7). Only money that stayed on the
// account counts: bounces coming back, messages that bounced away and wallet-signed external messages are skipped.
import { Cell } from "@ton/core";
import type { IncomingTransfer, Network } from "@lunas/shared";
import { z } from "zod";
import { canonicalAddress } from "../address.js";
import type { Chain, IncomingPage } from "./chain.js";
import type { TonCenter } from "./toncenter.js";

const decoded = z.object({ type: z.string().optional(), comment: z.string().optional() }).passthrough().nullable().optional();
const inMsg = z
  .object({
    source: z.string().nullable().optional(),
    destination: z.string().nullable().optional(),
    value: z.string().regex(/^\d+$/).nullable().optional(),
    bounce: z.boolean().nullable().optional(),
    bounced: z.boolean().nullable().optional(),
    message_content: z.object({ body: z.string().nullable().optional(), decoded }).nullable().optional(),
  })
  .nullable()
  .optional();
const tx = z.object({
  account: z.string(),
  hash: z.string().min(1),
  lt: z.string().regex(/^\d+$/),
  now: z.number().int(),
  emulated: z.boolean().optional(),
  finality: z.string().optional(),
  description: z.object({ aborted: z.boolean().optional() }).passthrough().optional(),
  in_msg: inMsg,
});
export const transactionsPage = z.object({ transactions: z.array(tx) });
export type V3Transaction = z.infer<typeof tx>;
/** `/masterchainInfo`: `last.gen_utime` is the newest block the index has processed (seconds; a string in v3). */
export const masterchainInfo = z.object({ last: z.object({ gen_utime: z.union([z.string().regex(/^\d+$/), z.number().int()]) }) });

/** A text comment: decoded by the indexer when it can, otherwise read from the body (op 0 + UTF-8 tail). */
export function commentOf(t: V3Transaction): string | null {
  const content = t.in_msg?.message_content;
  if (content?.decoded?.type === "text_comment" && typeof content.decoded.comment === "string") return content.decoded.comment;
  if (!content?.body) return null;
  try {
    const s = Cell.fromBase64(content.body).beginParse();
    if (s.remainingBits < 32 || s.loadUint(32) !== 0) return null;
    return s.loadStringTail();
  } catch {
    return null;
  }
}

/** Indexed and not an emulation. Older API versions without `finality` only return committed transactions. */
export const isFinal = (t: V3Transaction): boolean => t.emulated !== true && (t.finality === undefined || t.finality === "finalized");

/** The incoming value that stayed on the account, or null when this transaction is not an incoming transfer. */
export function toTransfer(t: V3Transaction, network: Network): IncomingTransfer | null {
  const m = t.in_msg;
  if (!m?.source || !m.value) return null; // external message (a wallet sending), not money in
  if (m.bounced === true) return null; // our own transfer coming back
  if (t.description?.aborted === true && m.bounce === true) return null; // the value bounced back to the sender
  return {
    hash: Buffer.from(t.hash, "base64").toString("hex"),
    to: canonicalAddress(m.destination ?? t.account),
    from: canonicalAddress(m.source),
    network,
    amountNano: BigInt(m.value),
    comment: commentOf(t),
    final: isFinal(t),
    at: t.now * 1000,
  };
}

export interface TonCenterChainOptions {
  readonly pageSize: number;
  /** First poll of an address (after a restart) reads this far back, so a charge still open is not missed. */
  readonly lookbackMs: number;
  readonly now?: () => number;
}

export class TonCenterChain implements Chain {
  readonly name = "toncenter";
  readonly simulated = false;

  constructor(
    private readonly api: TonCenter,
    private readonly o: TonCenterChainOptions,
  ) {}

  async indexHead(network: Network): Promise<number> {
    const info = masterchainInfo.parse(await this.api.get(network, "/masterchainInfo", {}));
    return Number(info.last.gen_utime) * 1000;
  }

  async incoming(address: string, network: Network, cursor: string | null): Promise<IncomingPage> {
    const params: Record<string, string> = { account: address, sort: "asc", limit: String(this.o.pageSize) };
    if (cursor === null) params["start_utime"] = String(Math.floor(((this.o.now ?? Date.now)() - this.o.lookbackMs) / 1000));
    else params["start_lt"] = (BigInt(cursor) + 1n).toString();
    const page = transactionsPage.parse(await this.api.get(network, "/transactions", params));
    const transfers: IncomingTransfer[] = [];
    let next = cursor;
    let advancing = true;
    for (const t of page.transactions) {
      const final = isFinal(t);
      // The cursor passes only an unbroken run of final transactions, so a pending one is fetched again until it settles.
      if (!final) advancing = false;
      if (advancing) next = t.lt;
      const transfer = toTransfer(t, network);
      if (transfer && canonicalAddress(t.account) === address) transfers.push(transfer);
    }
    return { transfers, cursor: next };
  }
}
