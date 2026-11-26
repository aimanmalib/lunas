import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET,
  isChargeCode,
  matchTransfer,
  newChargeCode,
  type Charge,
  type IncomingTransfer,
  type Network,
} from "./matcher.js";

// Seeded PRNG (mulberry32): the same 1 000+ cases on every machine and in CI, so a failure is reproducible.
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOW = 1_795_800_000_000;
const pickInt = (r: () => number, n: number): number => Math.floor(r() * n);
const nano = (r: () => number, min: number, max: number): bigint => BigInt(min + pickInt(r, max - min + 1)) * 1_000_000n;
const address = (r: () => number): string => `0:${Array.from({ length: 64 }, () => "0123456789abcdef".charAt(pickInt(r, 16))).join("")}`;
const code = (r: () => number): string => newChargeCode((n) => pickInt(r, n), new Set());

/** One open charge and a transfer that satisfies every PAID condition. */
function validScenario(r: () => number): { charge: Charge; tx: IncomingTransfer } {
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

type Mutation = (s: { charge: Charge; tx: IncomingTransfer }, r: () => number) => { charge: Charge; tx: IncomingTransfer; seen?: string };
const otherCode = (c: string, r: () => number): string => {
  for (;;) {
    const x = code(r);
    if (x !== c) return x;
  }
};

// Every way a transfer can fail the PAID rule (H3). None of these may ever produce PAID.
const MUTATIONS: Record<string, Mutation> = {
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

describe("newChargeCode", () => {
  it("draws 4 characters from the unambiguous alphabet", () => {
    const r = rng(1);
    for (let i = 0; i < 500; i += 1) expect(isChargeCode(code(r))).toBe(true);
    expect(CODE_ALPHABET).not.toMatch(/[01IO]/);
  });

  it("never reuses a code still open on the same address", () => {
    const taken = new Set(["AAAA", "BBBB"]);
    const sequence = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2];
    let i = 0;
    expect(newChargeCode(() => sequence[i++] ?? 0, taken)).toBe("CCCC");
  });

  it("fails loudly instead of looping forever when the address is saturated", () => {
    expect(() => newChargeCode(() => 0, new Set(["AAAA"]))).toThrow(/no free charge code/);
  });
});

describe("matchTransfer — properties (H3: zero false PAID)", () => {
  const CASES_PER_MUTATION = 40;

  it("marks every fully valid transfer PAID (200 cases)", () => {
    const r = rng(42);
    for (let i = 0; i < 200; i += 1) {
      const { charge, tx } = validScenario(r);
      const m = matchTransfer(tx, [charge], new Set());
      expect(m.kind, JSON.stringify({ i })).toBe("paid");
      if (m.kind === "paid") expect(m.overNano).toBe(tx.amountNano - charge.amountNano);
    }
  });

  for (const [name, mutate] of Object.entries(MUTATIONS)) {
    it(`never PAID when: ${name} (${CASES_PER_MUTATION} cases)`, () => {
      const r = rng(name.length * 7919);
      for (let i = 0; i < CASES_PER_MUTATION; i += 1) {
        const s = mutate(validScenario(r), r);
        const m = matchTransfer(s.tx, [s.charge], new Set(s.seen ? [s.seen] : []));
        expect(m.kind, `${name} #${i}`).not.toBe("paid");
      }
    });
  }

  it("random soup: PAID only when every condition holds (1 000 cases)", () => {
    const r = rng(7);
    let paid = 0;
    for (let i = 0; i < 1000; i += 1) {
      const names = Object.keys(MUTATIONS).filter(() => r() < 0.15);
      let s: { charge: Charge; tx: IncomingTransfer; seen?: string } = validScenario(r);
      for (const n of names) s = { ...MUTATIONS[n]?.(s, r), ...(s.seen ? { seen: s.seen } : {}) } as typeof s;
      const seen = new Set(s.seen ? [s.seen] : []);
      const m = matchTransfer(s.tx, [s.charge], seen);
      const allHold =
        s.tx.final &&
        !seen.has(s.tx.hash) &&
        s.tx.network === s.charge.network &&
        s.tx.to === s.charge.address &&
        s.tx.comment === s.charge.code &&
        s.charge.status === "open" &&
        s.tx.at <= s.charge.expiresAt &&
        s.tx.at >= s.charge.createdAt &&
        s.tx.amountNano >= s.charge.amountNano &&
        s.tx.amountNano > 0n;
      expect(m.kind === "paid", `#${i} ${names.join("+")}`).toBe(allHold);
      if (m.kind === "paid") paid += 1;
    }
    expect(paid).toBeGreaterThan(80);
  });
});

describe("matchTransfer — chain clock slack", () => {
  it("accepts a transfer stamped within the slack before the charge, refuses one older than that", () => {
    const { charge, tx } = validScenario(rng(11));
    expect(matchTransfer({ ...tx, at: charge.createdAt - 999 }, [charge], new Set(), 1000).kind).toBe("paid");
    expect(matchTransfer({ ...tx, at: charge.createdAt - 1001 }, [charge], new Set(), 1000).kind).not.toBe("paid");
  });
});

describe("matchTransfer — outcomes", () => {
  const base = validScenario(rng(3));
  const charge: Charge = { ...base.charge, amountNano: 50_000_000n };
  const tx: IncomingTransfer = { ...base.tx, amountNano: 30_000_000n };

  it("SHORT, then a second transfer with the same code tops it up to PAID", () => {
    expect(matchTransfer(tx, [charge], new Set())).toEqual({
      kind: "short",
      chargeId: charge.id,
      receivedNano: 30_000_000n,
      restNano: 20_000_000n,
    });
    const topped: Charge = { ...charge, receivedNano: 30_000_000n };
    const second = { ...tx, hash: "h-second", amountNano: 20_000_000n };
    expect(matchTransfer(second, [topped], new Set([tx.hash]))).toEqual({
      kind: "paid",
      chargeId: charge.id,
      receivedNano: 50_000_000n,
      overNano: 0n,
    });
  });

  it("a payment after the charge closed is late and never revives another charge", () => {
    const closed: Charge = { ...charge, status: "expired" };
    const reused: Charge = { ...charge, id: "other", code: otherCode(charge.code, rng(9)) };
    expect(matchTransfer({ ...tx, amountNano: 50_000_000n }, [closed, reused], new Set())).toEqual({ kind: "late", chargeId: charge.id });
  });

  it("picks the open charge when an old closed one on the address had the same code", () => {
    const old: Charge = { ...charge, id: "old", status: "paid", createdAt: charge.createdAt - 1_080_000, expiresAt: charge.expiresAt - 900_000 };
    const m = matchTransfer({ ...tx, amountNano: 50_000_000n }, [old, charge], new Set());
    expect(m).toMatchObject({ kind: "paid", chargeId: charge.id });
  });

  it("pending transfers are SEEN for a live charge, otherwise ignored; unmatched money is RECEIVED", () => {
    expect(matchTransfer({ ...tx, final: false }, [charge], new Set())).toEqual({ kind: "seen", chargeId: charge.id });
    expect(matchTransfer({ ...tx, final: false, comment: null }, [charge], new Set())).toEqual({ kind: "pending" });
    expect(matchTransfer({ ...tx, comment: "ZZZZ" }, [charge], new Set())).toEqual({ kind: "received" });
    expect(matchTransfer(tx, [charge], new Set([tx.hash]))).toEqual({ kind: "duplicate" });
  });
});
