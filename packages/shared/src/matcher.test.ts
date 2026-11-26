import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, isChargeCode, matchTransfer, newChargeCode, type Charge, type IncomingTransfer } from "./matcher.js";
import {
  CASES_PER_MUTATION,
  MUTATIONS,
  SOUP_CASES,
  VALID_CASES,
  allHold,
  code,
  matcherCaseRows,
  mutatedScenarios,
  otherCode,
  rng,
  soupScenarios,
  validScenario,
  validScenarios,
} from "./matcher-cases.js";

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
  it(`marks every fully valid transfer PAID (${VALID_CASES} cases)`, () => {
    validScenarios().forEach(({ charge, tx }, i) => {
      const m = matchTransfer(tx, [charge], new Set());
      expect(m.kind, JSON.stringify({ i })).toBe("paid");
      if (m.kind === "paid") expect(m.overNano).toBe(tx.amountNano - charge.amountNano);
    });
  });

  for (const name of Object.keys(MUTATIONS)) {
    it(`never PAID when: ${name} (${CASES_PER_MUTATION} cases)`, () => {
      mutatedScenarios(name).forEach((s, i) => {
        const m = matchTransfer(s.tx, [s.charge], new Set(s.seen ? [s.seen] : []));
        expect(m.kind, `${name} #${i}`).not.toBe("paid");
      });
    });
  }

  it(`random soup: PAID only when every condition holds (${SOUP_CASES} cases)`, () => {
    let paid = 0;
    soupScenarios().forEach((s, i) => {
      const m = matchTransfer(s.tx, [s.charge], new Set(s.seen ? [s.seen] : []));
      expect(m.kind === "paid", `#${i}`).toBe(allHold(s));
      if (m.kind === "paid") paid += 1;
    });
    expect(paid).toBeGreaterThan(80);
  });

  it("the published H3 rows add up to the same cases with zero false PAID", () => {
    const rows = matcherCaseRows();
    expect(rows.reduce((n, r) => n + r.cases, 0)).toBe(VALID_CASES + Object.keys(MUTATIONS).length * CASES_PER_MUTATION + SOUP_CASES);
    expect(rows.every((r) => r.falsePaid === 0 && r.missedPaid === 0)).toBe(true);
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
