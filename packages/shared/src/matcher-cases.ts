// H3 (PRD §2): the generated cases behind "zero false PAID". Shared by matcher.test.ts (the gate) and
// scripts/measure-matcher.ts (the docs/measured.md block), so the tests and the published count are the same cases.
import { matchTransfer, newChargeCode, type Charge, type IncomingTransfer, type Network } from "./matcher.js";

// Seeded PRNG (mulberry32): the same 1 000+ cases on every machine and in CI, so a failure is reproducible.
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const NOW = 1_795_800_000_000;
const pickInt = (r: () => number, n: number): number => Math.floor(r() * n);
const nano = (r: () => number, min: number, max: number): bigint => BigInt(min + pickInt(r, max - min + 1)) * 1_000_000n;
const address = (r: () => number): string => `0:${Array.from({ length: 64 }, () => "0123456789abcdef".charAt(pickInt(r, 16))).join("")}`;
export const code = (r: () => number): string => newChargeCode((n) => pickInt(r, n), new Set());

/** One open charge and a transfer that satisfies every PAID condition. */
export function validScenario(r: () => number): { charge: Charge; tx: IncomingTransfer } {
  const amountNano = nano(r, 10, 100);
  const charge: Charge = {
    id: `c${pickInt(r, 1e9)}`,
    code: code(r),
    address: address(r),
    network: "testnet",
    amountNano,
    receivedNano: 0n,
    status: "open",
    createdAt: NOW,
    expiresAt: NOW + 180_000,
  };
  const tx: IncomingTransfer = {
    hash: `h${pickInt(r, 1e12)}`,
    to: charge.address,
    from: address(r),
    network: "testnet",
    amountNano: amountNano + nano(r, 0, 5),
    comment: charge.code,
    final: true,
    at: NOW + pickInt(r, 180_000),
  };
  return { charge, tx };
}

export type Scenario = { charge: Charge; tx: IncomingTransfer; seen?: string };
export type Mutation = (s: { charge: Charge; tx: IncomingTransfer }, r: () => number) => { charge: Charge; tx: IncomingTransfer; seen?: string };
export const otherCode = (c: string, r: () => number): string => {
  for (;;) {
    const x = code(r);
    if (x !== c) return x;
  }
};

// Every way a transfer can fail the PAID rule (H3). None of these may ever produce PAID.
export const MUTATIONS: Record<string, Mutation> = {
  "wrong code": ({ charge, tx }, r) => ({ charge, tx: { ...tx, comment: otherCode(charge.code, r) } }),
  "no comment": ({ charge, tx }) => ({ charge, tx: { ...tx, comment: null } }),
  "code with spaces or case": ({ charge, tx }, r) => ({
    charge,
    tx: { ...tx, comment: r() < 0.5 ? ` ${charge.code}` : charge.code.toLowerCase().replace(/^[^a-z]*$/, `${charge.code}x`) },
  }),
  "amount short": ({ charge, tx }, r) => ({ charge, tx: { ...tx, amountNano: charge.amountNano - 1n - nano(r, 0, 9) } }),
  "hash already matched": ({ charge, tx }) => ({ charge, tx, seen: tx.hash }),
  "sent before the charge existed": ({ charge, tx }, r) => ({ charge, tx: { ...tx, at: charge.createdAt - 1 - pickInt(r, 600_000) } }),
  "paid after expiry": ({ charge, tx }, r) => ({ charge, tx: { ...tx, at: charge.expiresAt + 1 + pickInt(r, 600_000) } }),
  "charge expired": ({ charge, tx }) => ({ charge: { ...charge, status: "expired" }, tx }),
  "charge cancelled": ({ charge, tx }) => ({ charge: { ...charge, status: "cancelled" }, tx }),
  "charge already paid": ({ charge, tx }) => ({ charge: { ...charge, status: "paid" }, tx }),
  "other address": ({ charge, tx }, r) => ({ charge, tx: { ...tx, to: address(r) } }),
  "wrong network": ({ charge, tx }) => ({ charge, tx: { ...tx, network: "mainnet" satisfies Network } }),
  "not final": ({ charge, tx }) => ({ charge, tx: { ...tx, final: false } }),
  "zero amount": ({ charge, tx }) => ({ charge, tx: { ...tx, amountNano: 0n } }),
};

export const VALID_CASES = 200;
export const CASES_PER_MUTATION = 40;
export const SOUP_CASES = 1000;

export interface CaseRow {
  readonly name: string;
  readonly cases: number;
  readonly paid: number;
  /** Cases where the matcher said PAID and the rule said no (false PAID) or the other way round (missed PAID). */
  readonly falsePaid: number;
  readonly missedPaid: number;
}

/** True when every PAID condition holds; written out independently of matcher.ts so the two can disagree. */
export function allHold(s: Scenario): boolean {
  const seen = new Set(s.seen ? [s.seen] : []);
  return (
    s.tx.final &&
    !seen.has(s.tx.hash) &&
    s.tx.network === s.charge.network &&
    s.tx.to === s.charge.address &&
    s.tx.comment === s.charge.code &&
    s.charge.status === "open" &&
    s.tx.at <= s.charge.expiresAt &&
    s.tx.at >= s.charge.createdAt &&
    s.tx.amountNano >= s.charge.amountNano &&
    s.tx.amountNano > 0n
  );
}

function row(name: string, scenarios: readonly Scenario[]): CaseRow {
  let paid = 0;
  let falsePaid = 0;
  let missedPaid = 0;
  for (const s of scenarios) {
    const m = matchTransfer(s.tx, [s.charge], new Set(s.seen ? [s.seen] : []));
    const isPaid = m.kind === "paid";
    const should = allHold(s);
    if (isPaid) paid += 1;
    if (isPaid && !should) falsePaid += 1;
    if (!isPaid && should) missedPaid += 1;
  }
  return { name, cases: scenarios.length, paid, falsePaid, missedPaid };
}

export function validScenarios(): Scenario[] {
  const r = rng(42);
  return Array.from({ length: VALID_CASES }, () => validScenario(r));
}

export function mutatedScenarios(name: string): Scenario[] {
  const mutate = MUTATIONS[name];
  if (!mutate) throw new Error(`unknown mutation: ${name}`);
  const r = rng(name.length * 7919);
  return Array.from({ length: CASES_PER_MUTATION }, () => mutate(validScenario(r), r));
}

/** Random mixes of 0..n mutations: PAID must happen exactly when every condition still holds. */
export function soupScenarios(): Scenario[] {
  const r = rng(7);
  return Array.from({ length: SOUP_CASES }, () => {
    const names = Object.keys(MUTATIONS).filter(() => r() < 0.15);
    let s: Scenario = validScenario(r);
    for (const n of names) s = { ...MUTATIONS[n]?.(s, r), ...(s.seen ? { seen: s.seen } : {}) } as Scenario;
    return s;
  });
}

/** Every H3 case, one row per kind. */
export function matcherCaseRows(): CaseRow[] {
  return [
    row("fully valid transfer", validScenarios()),
    ...Object.keys(MUTATIONS).map((n) => row(n, mutatedScenarios(n))),
    row("random mix of the above", soupScenarios()),
  ];
}
