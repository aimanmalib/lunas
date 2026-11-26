// Charge codes and the PAID rule (PRD §4.7). This is the safety core: a transfer marks a charge PAID only when every
// condition holds — final, unseen hash, same network, same address, comment exactly the code, charge still open, enough GRAM.
// Addresses must reach this module in one canonical form (the server normalises them); comparison here is exact.

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 4;
const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
const MAX_CODE_TRIES = 1000;

export type Network = "testnet" | "mainnet";
export type ChargeStatus = "open" | "paid" | "expired" | "cancelled";

export interface Charge {
  readonly id: string;
  readonly code: string;
  readonly address: string;
  readonly network: Network;
  readonly amountNano: bigint;
  /** GRAM already matched to this charge by earlier (short) transfers. */
  readonly receivedNano: bigint;
  readonly status: ChargeStatus;
  /** Server clock, ms since epoch. A transfer older than this cannot have known the code. */
  readonly createdAt: number;
  /** Server clock, ms since epoch. */
  readonly expiresAt: number;
}

export interface IncomingTransfer {
  readonly hash: string;
  readonly to: string;
  readonly from: string;
  readonly network: Network;
  readonly amountNano: bigint;
  readonly comment: string | null;
  /** Indexed by TON Center v3 (finalised). Pending transfers never mark anything PAID. */
  readonly final: boolean;
  /** Chain time of the transfer, ms since epoch. */
  readonly at: number;
}

export type Match =
  | { readonly kind: "paid"; readonly chargeId: string; readonly receivedNano: bigint; readonly overNano: bigint }
  | { readonly kind: "short"; readonly chargeId: string; readonly receivedNano: bigint; readonly restNano: bigint }
  | { readonly kind: "seen"; readonly chargeId: string }
  | { readonly kind: "late"; readonly chargeId: string }
  | { readonly kind: "duplicate" }
  | { readonly kind: "received" }
  | { readonly kind: "pending" };

export function isChargeCode(text: string): boolean {
  return CODE_PATTERN.test(text);
}

/**
 * A fresh code not used by any OPEN charge on the same address (demo shops share one address).
 * `randomIndex(n)` must return an integer in [0, n); the server passes crypto.randomInt.
 */
export function newChargeCode(randomIndex: (n: number) => number, takenOnAddress: ReadonlySet<string>): string {
  for (let attempt = 0; attempt < MAX_CODE_TRIES; attempt += 1) {
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i += 1) code += CODE_ALPHABET.charAt(randomIndex(CODE_ALPHABET.length));
    if (isChargeCode(code) && !takenOnAddress.has(code)) return code;
  }
  throw new Error("no free charge code on this address");
}

const isLive = (c: Charge, at: number, slackMs: number): boolean =>
  c.status === "open" && at <= c.expiresAt && at >= c.createdAt - slackMs;

/**
 * Decide what one transfer means. Pure: the caller records the hash and applies the result.
 * `clockSlackMs` tolerates chain time (whole seconds) running slightly behind the server clock; a transfer older than the charge
 * minus this slack is an old transfer that happens to carry the same code (a watcher replaying history), never PAID.
 */
export function matchTransfer(
  tx: IncomingTransfer,
  charges: readonly Charge[],
  seenHashes: ReadonlySet<string>,
  clockSlackMs = 0,
): Match {
  if (seenHashes.has(tx.hash)) return { kind: "duplicate" };
  const candidates = charges.filter(
    (c) => tx.comment !== null && c.code === tx.comment && c.address === tx.to && c.network === tx.network,
  );
  const live = candidates.find((c) => isLive(c, tx.at, clockSlackMs));
  if (!tx.final) return live ? { kind: "seen", chargeId: live.id } : { kind: "pending" };
  if (!live) {
    const latest = [...candidates].sort((a, b) => b.expiresAt - a.expiresAt)[0];
    return latest ? { kind: "late", chargeId: latest.id } : { kind: "received" };
  }
  if (tx.amountNano <= 0n) return { kind: "received" };
  const receivedNano = live.receivedNano + tx.amountNano;
  if (receivedNano >= live.amountNano) {
    return { kind: "paid", chargeId: live.id, receivedNano, overNano: receivedNano - live.amountNano };
  }
  return { kind: "short", chargeId: live.id, receivedNano, restNano: live.amountNano - receivedNano };
}
