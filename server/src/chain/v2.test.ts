// TON Center v2 adapter (ADR-0036) against real testnet pages of the demo merchant wallet, read from v2 and v3 for the same
// transactions (public chain data, scripts/measure-sources.ts): both adapters must hand the matcher identical transfers.
import { describe, expect, it } from "vitest";
import v2fixture from "./fixtures/v2-merchant-page.json" with { type: "json" };
import v3fixture from "./fixtures/v3-merchant-page.json" with { type: "json" };
import { RateBudget } from "./budget.js";
import { TonCenter } from "./toncenter.js";
import { TonCenterV2Chain, v2Page, v2Transfer } from "./v2.js";
import type { V2Transaction } from "./v2.js";
import { toTransfer, transactionsPage } from "./v3.js";

const v2rows = v2Page.parse(v2fixture).result;
const v3rows = transactionsPage.parse(v3fixture).transactions;
const ACCOUNT = "0:2022d81ddcc988a0903d90514288df80a51d092175b96476a5942cb7cb6a5329";

describe("v2 transaction → incoming transfer", () => {
  it("matches the v3 adapter on every real transaction (payments, the faucet credit, a wallet's own external message)", () => {
    expect(v2rows.map((t) => t.transaction_id.lt)).toEqual(v3rows.map((t) => t.lt));
    const kinds = { transfer: 0, none: 0 };
    v2rows.forEach((t, i) => {
      const fromV3 = toTransfer(v3rows[i] as (typeof v3rows)[number], "testnet");
      expect(v2Transfer(t, "testnet")).toEqual(fromV3);
      kinds[fromV3 ? "transfer" : "none"] += 1;
    });
    expect(kinds.transfer).toBeGreaterThan(0);
    expect(kinds.none).toBeGreaterThan(0); // the external message is not money in, in both
  });

  it("refuses a BoC that does not match its transaction hash", () => {
    const [a, b] = v2rows as [V2Transaction, V2Transaction];
    expect(() => v2Transfer({ ...a, data: b.data }, "testnet")).toThrow(/does not match/);
  });
});

/** A TON Center v2 stub serving `rows` (newest first) with v2 paging: `lt` + `hash` start at that transaction, inclusive. */
function stub(rows: readonly V2Transaction[]) {
  const calls: URLSearchParams[] = [];
  const fetch = (url: string | URL | Request): Promise<Response> => {
    const q = new URL(String(url)).searchParams;
    calls.push(q);
    const start = q.get("lt") ? rows.findIndex((t) => t.transaction_id.lt === q.get("lt")) : 0;
    const result = rows.slice(start, start + Number(q.get("limit")));
    return Promise.resolve(new Response(JSON.stringify({ ok: true, result })));
  };
  const api = new TonCenter({
    bases: { testnet: "https://v2.test/api/v2", mainnet: "https://v2.test/api/v2" },
    budget: new RateBudget(1000),
    timeoutMs: 1000,
    fetch: fetch as typeof globalThis.fetch,
  });
  return { api, calls };
}

const newestAt = (v2rows[0] as V2Transaction).utime * 1000;

describe("TonCenterV2Chain", () => {
  it("first poll reads back lookback_s, oldest first, and returns the newest logical time as the cursor", async () => {
    const { api } = stub(v2rows);
    const chain = new TonCenterV2Chain(api, { pageSize: 50, lookbackMs: 600_000, maxPages: 4, now: () => newestAt + 1000 });
    const page = await chain.incoming(ACCOUNT, "testnet", null);
    const recent = v2rows.filter((t) => t.utime * 1000 >= newestAt + 1000 - 600_000);
    expect(page.cursor).toBe(v2rows[0]?.transaction_id.lt);
    expect(page.transfers.map((t) => t.at)).toEqual([...page.transfers.map((t) => t.at)].sort((x, y) => x - y));
    expect(page.transfers.length).toBe(recent.filter((t) => v2Transfer(t, "testnet")).length);
  });

  it("with a cursor, hands out only newer transactions, following pages when one page is not enough", async () => {
    const { api, calls } = stub(v2rows);
    const chain = new TonCenterV2Chain(api, { pageSize: 3, lookbackMs: 600_000, maxPages: 4 });
    const cursor = v2rows[6]?.transaction_id.lt ?? null; // six newer transactions: two pages of three (one overlapping)
    const page = await chain.incoming(ACCOUNT, "testnet", cursor);
    const newer = v2rows.slice(0, 6).filter((t) => v2Transfer(t, "testnet")).map((t) => v2Transfer(t, "testnet")?.hash);
    expect(page.transfers.map((t) => t.hash).sort()).toEqual(newer.sort());
    expect(page.cursor).toBe(v2rows[0]?.transaction_id.lt);
    expect(calls.length).toBeGreaterThan(1);
    expect(calls.every((q) => q.get("archival") === "true")).toBe(true);
  });

  it("nothing new keeps the cursor", async () => {
    const { api } = stub(v2rows);
    const chain = new TonCenterV2Chain(api, { pageSize: 50, lookbackMs: 600_000, maxPages: 4 });
    const cursor = v2rows[0]?.transaction_id.lt ?? null;
    expect(await chain.incoming(ACCOUNT, "testnet", cursor)).toEqual({ transfers: [], cursor });
  });
});
