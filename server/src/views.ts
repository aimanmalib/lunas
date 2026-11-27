// JSON shapes sent to clients. Amounts are strings of nanograms (PRD §4.10); addresses in the form wallets show.
import type { Network } from "@lunas/shared";
import { displayAddress } from "./address.js";
import type { Payment, Preset, Shop, StoredCharge } from "./db/store.js";

/** `held` = the chain index runs late: an open charge past expiry may still be paid, so it is shown as open (ADR-0035). */
export function chargeView(c: StoredCharge, now: number, held = false) {
  return {
    id: c.id,
    code: c.code,
    amountNano: c.amountNano.toString(),
    receivedNano: c.receivedNano.toString(),
    restNano: (c.amountNano > c.receivedNano ? c.amountNano - c.receivedNano : 0n).toString(),
    // Past expiry but inside the settle grace the charge can still be paid by a transfer sent in time; clients show EXPIRED.
    status: c.status === "open" && now > c.expiresAt && !held ? "expired" : c.status,
    network: c.network,
    address: displayAddress(c.address, c.network),
    createdAt: c.createdAt,
    expiresAt: c.expiresAt,
    tonLink: tonLink(c.address, c.network, c.amountNano - (c.receivedNano < c.amountNano ? c.receivedNano : c.amountNano), c.code),
  };
}

/** `ton://transfer` deep link a wallet opens with address, amount and the code as comment. */
export function tonLink(address: string, network: Network, amountNano: bigint, code: string): string {
  return `ton://transfer/${displayAddress(address, network)}?amount=${amountNano.toString()}&text=${encodeURIComponent(code)}`;
}

export function presetView(p: Preset) {
  return { id: p.id, labelKey: p.labelKey, label: p.label, amountNano: p.amountNano.toString(), lastUsedAt: p.lastUsedAt };
}

export function paymentView(p: Payment, simulated: boolean) {
  return {
    hash: p.hash,
    from: displayAddress(p.from, p.network),
    amountNano: p.amountNano.toString(),
    comment: p.comment,
    kind: p.kind,
    chargeId: p.chargeId,
    at: p.at,
    simulated,
  };
}

export function shopPublicView(s: Shop) {
  return {
    id: s.id,
    name: s.name,
    mode: s.mode,
    network: s.network,
    address: displayAddress(s.address, s.network),
    addressVerified: s.addressVerified,
  };
}
