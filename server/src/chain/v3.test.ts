import { beginCell } from "@ton/core";
import { describe, expect, it } from "vitest";
import { RateBudget } from "./budget.js";
import fixture from "./fixtures/v3-faucet-transaction.json" with { type: "json" };
import { TonCenter } from "./toncenter.js";
import { TonCenterChain, commentOf, toTransfer, transactionsPage } from "./v3.js";
import type { V3Transaction } from "./v3.js";

// A real testnet transaction (Acton faucet → merchant demo wallet, public chain data), trimmed to the fields we read.
const real = transactionsPage.parse(fixture).transactions[0] as V3Transaction;
const ACCOUNT = "0:2022d81ddcc988a0903d90514288df80a51d092175b96476a5942cb7cb6a5329";
const withMsg = (patch: Partial<NonNullable<V3Transaction["in_msg"]>>, t: Partial<V3Transaction> = {}): V3Transaction => ({
  ...real,
  ...t,
  in_msg: { ...real.in_msg, ...patch },
});
const bodyOnly = (text: string) => ({
  message_content: { body: beginCell().storeUint(0, 32).storeStringTail(text).endCell().toBoc().toString("base64"), decoded: null },
});

describe("v3 transaction → incoming transfer", () => {
  it("reads the real faucet transfer: canonical addresses, nano amount, comment, final, chain time", () => {
    const t = toTransfer(real, "testnet");
    expect(t).toEqual({
      hash: Buffer.from(real.hash, "base64").toString("hex"),
      to: ACCOUNT,
      from: "0:ff3b559e33e89c318f092281b383248443c8afbe84a9812a20954b1ab9ae980c",
      network: "testnet",
      amountNano: 2_000_000_000n,
      comment: "Testnet faucet by Acton",
      final: true,
      at: 1_795_707_570_000,
    });
  });

  it("counts a non-bounceable credit even when the uninit account aborted compute (money stayed)", () => {
    expect(real.description?.aborted).toBe(true);
    expect(toTransfer(real, "testnet")).not.toBeNull();
  });

  it("skips money that did not stay: bounced back to sender, a returning bounce, an external message", () => {
    expect(toTransfer(withMsg({ bounce: true }), "testnet")).toBeNull();
    expect(toTransfer(withMsg({ bounced: true }), "testnet")).toBeNull();
    expect(toTransfer(withMsg({ source: null }), "testnet")).toBeNull();
    expect(toTransfer({ ...real, in_msg: null }, "testnet")).toBeNull();
  });

  it("reads a comment from the body when the indexer did not decode it; binary payloads are no comment", () => {
    expect(commentOf(withMsg(bodyOnly("K7QX")))).toBe("K7QX");
    const binary = beginCell().storeUint(0x0f8a7ea5, 32).storeUint(1, 64).endCell().toBoc().toString("base64");
    expect(commentOf(withMsg({ message_content: { body: binary, decoded: null } }))).toBeNull();
    expect(commentOf(withMsg({ message_content: { body: "not a boc", decoded: null } }))).toBeNull();
  });

  it("pending or emulated transactions are not final", () => {
    expect(toTransfer({ ...real, finality: "pending" }, "testnet")?.final).toBe(false);
    expect(toTransfer({ ...real, emulated: true }, "testnet")?.final).toBe(false);
  });
});

describe("TonCenterChain.incoming", () => {
  function chainWith(pages: unknown[]) {
    const urls: string[] = [];
    const api = new TonCenter({
      bases: { testnet: "https://t.example/api/v3", mainnet: "https://m.example/api/v3" },
      budget: new RateBudget(1000),
      timeoutMs: 1000,
      fetch: (url) => {
        urls.push(String(url));
        return Promise.resolve(new Response(JSON.stringify(pages.shift() ?? { transactions: [] })));
      },
    });
    return { urls, chain: new TonCenterChain(api, { pageSize: 50, lookbackMs: 600_000, now: () => 1_795_707_600_000 }) };
  }

  it("first poll reads the lookback window, later polls start after the cursor", async () => {
    const { urls, chain } = chainWith([fixture]);
    const page = await chain.incoming(ACCOUNT, "testnet", null);
    expect(page.transfers).toHaveLength(1);
    expect(page.cursor).toBe("112313505000003");
    await chain.incoming(ACCOUNT, "testnet", page.cursor);
    expect(urls[0]).toContain(`start_utime=${1_795_707_000}`);
    expect(urls[1]).toContain("start_lt=112313505000004");
    expect(urls[0]?.startsWith("https://t.example/api/v3/transactions?")).toBe(true);
  });

  it("the cursor stops before a pending transaction so it is read again once final", async () => {
    const pending = { ...real, hash: "AAAA", lt: "112313505000009", finality: "pending" };
    const later = { ...real, hash: "BBBB", lt: "112313505000012" };
    const { chain } = chainWith([{ transactions: [real, pending, later] }]);
    const page = await chain.incoming(ACCOUNT, "testnet", "1");
    expect(page.cursor).toBe("112313505000003");
    expect(page.transfers.map((t) => t.final)).toEqual([true, false, true]);
  });

  it("an HTTP error surfaces as an error (the watcher backs off), and the key goes in a header, never the URL", async () => {
    const seen: { url: string; key: string | null }[] = [];
    const api = new TonCenter({
      bases: { testnet: "https://t.example/api/v3", mainnet: "https://m.example/api/v3" },
      budget: new RateBudget(1000),
      timeoutMs: 1000,
      apiKey: "k-123",
      fetch: (url, init) => {
        seen.push({ url: String(url), key: new Headers(init?.headers).get("x-api-key") });
        return Promise.resolve(new Response("slow down", { status: 429 }));
      },
    });
    await expect(new TonCenterChain(api, { pageSize: 5, lookbackMs: 1 }).incoming(ACCOUNT, "testnet", null)).rejects.toThrow(
      "HTTP 429",
    );
    expect(seen[0]?.key).toBe("k-123");
    expect(seen[0]?.url).not.toContain("k-123");
  });
});

describe("TonCenter 429 retry", () => {
  it("retries a 429 with doubling waits, then gives up", async () => {
    const waits: number[] = [];
    let calls = 0;
    const api = new TonCenter({
      bases: { testnet: "https://t.example/api/v3", mainnet: "https://m.example/api/v3" },
      budget: new RateBudget(1000),
      timeoutMs: 1000,
      retries429: 2,
      retryBaseMs: 100,
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
      fetch: () => {
        calls += 1;
        return Promise.resolve(calls === 3 ? new Response("{\"ok\":1}") : new Response("", { status: 429 }));
      },
    });
    expect(await api.get("testnet", "/x", {})).toEqual({ ok: 1 });
    expect(waits).toEqual([100, 200]);
    calls = 0;
    const strict = new TonCenter({
      bases: { testnet: "https://t.example/api/v3", mainnet: "https://m.example/api/v3" },
      budget: new RateBudget(1000),
      timeoutMs: 1000,
      fetch: () => Promise.resolve(new Response("", { status: 429 })),
    });
    await expect(strict.get("testnet", "/x", {})).rejects.toThrow("HTTP 429");
  });
});

describe("RateBudget", () => {
  it("hands out slots 1/rps apart in call order", async () => {
    let clock = 0;
    const waits: number[] = [];
    const b = new RateBudget(
      1,
      () => clock,
      (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    );
    await Promise.all([b.take(), b.take(), b.take()]);
    expect(waits).toEqual([1000, 2000]);
    clock = 5000;
    await b.take();
    expect(waits).toEqual([1000, 2000]);
  });
});

describe("TonCenterChain.indexHead", () => {
  it("reads last.gen_utime from /masterchainInfo (a string in v3, as measured 27 Nov 2026) as ms", async () => {
    const urls: string[] = [];
    const api = new TonCenter({
      bases: { testnet: "https://t.example/api/v3", mainnet: "https://m.example/api/v3" },
      budget: new RateBudget(1000),
      timeoutMs: 1000,
      fetch: (url) => {
        urls.push(String(url));
        return Promise.resolve(new Response(JSON.stringify({ last: { seqno: 1, gen_utime: "1795800000" }, first: {} })));
      },
    });
    const chain = new TonCenterChain(api, { pageSize: 50, lookbackMs: 600_000 });
    expect(await chain.indexHead("testnet")).toBe(1_795_800_000_000);
    expect(new URL(urls[0] ?? "").pathname).toBe("/api/v3/masterchainInfo");
  });
});
