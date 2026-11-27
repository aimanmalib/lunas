import { Cell, loadMessage } from "@ton/core";
import { describe, expect, it } from "vitest";
import { RateBudget } from "../chain/budget.js";
import { TonCenter } from "../chain/toncenter.js";
import { DemoKeeper } from "./keeper.js";
import { DemoSender } from "./sender.js";
import { demoWallet, newMnemonic } from "./wallet.js";
import { mnemonicToPrivateKey } from "@ton/crypto";

/** TON Center stand-in: wallet state per address, every broadcast BoC recorded. */
function fakeApi(states: Record<string, { balance: bigint; status: string; seqno?: number }>, o: { fail5xx?: number } = {}) {
  const sent: string[] = [];
  const reads: URLSearchParams[] = [];
  let failures = o.fail5xx ?? 0;
  const api = new TonCenter({
    bases: { testnet: "https://t.example/api/v3", mainnet: "https://m.example/api/v3" },
    budget: new RateBudget(10_000),
    timeoutMs: 1000,
    fetch: (url, init) => {
      const u = new URL(String(url));
      if (u.pathname.endsWith("/message")) {
        if (failures > 0) {
          failures -= 1;
          return Promise.resolve(new Response("{}", { status: 503 }));
        }
        sent.push((JSON.parse(String(init?.body)) as { boc: string }).boc);
        return Promise.resolve(new Response("{}"));
      }
      reads.push(u.searchParams);
      const s = states[u.searchParams.get("address") ?? ""];
      if (!s) return Promise.resolve(new Response("{}", { status: 404 }));
      return Promise.resolve(
        new Response(JSON.stringify({ balance: s.balance.toString(), status: s.status, ...(s.seqno === undefined ? {} : { seqno: s.seqno }) })),
      );
    },
  });
  return { api, sent, reads };
}

async function wallet() {
  const m = await newMnemonic();
  const w = await demoWallet(m);
  return { w, key: (await mnemonicToPrivateKey(m.split(" "))).secretKey };
}

const TO = `0:${"ab".repeat(32)}`;
const instant = { seqnoWaitMs: 50, seqnoPollMs: 1, sleep: () => Promise.resolve() };

describe("DemoSender", () => {
  it("first transfer from an uninit wallet carries the state init; the comment and amount reach the internal message", async () => {
    const { w, key } = await wallet();
    const { api, sent } = fakeApi({ [w.address.toRawString()]: { balance: 2_000_000_000n, status: "uninit" } });
    const s = new DemoSender(api, w, key, instant);
    const hash = await s.send(TO, 20_000_000n, "K7QX");
    expect(sent).toHaveLength(1);
    const cell = Cell.fromBase64(sent[0] ?? "");
    expect(cell.hash().toString("hex")).toBe(hash);
    const msg = loadMessage(cell.beginParse());
    expect(msg.info.type).toBe("external-in");
    expect(msg.init).toBeTruthy();
  });

  it("an active wallet sends without init, and the next send waits for the seqno to move", async () => {
    const { w, key } = await wallet();
    const state = { balance: 2_000_000_000n, status: "active", seqno: 3 };
    const { api, sent } = fakeApi({ [w.address.toRawString()]: state });
    const s = new DemoSender(api, w, key, instant);
    await s.send(TO, 1n, "AAAA");
    expect(loadMessage(Cell.fromBase64(sent[0] ?? "").beginParse()).init).toBeFalsy();
    await expect(s.send(TO, 1n, "BBBB")).rejects.toThrow("has not landed");
    state.seqno = 4;
    await s.send(TO, 1n, "CCCC");
    expect(sent).toHaveLength(2);
  });

  it("reads the seqno from a liteserver (use_v2), not the v3 index that can run minutes late (ADR-0035)", async () => {
    const { w, key } = await wallet();
    const { api, reads } = fakeApi({ [w.address.toRawString()]: { balance: 2_000_000_000n, status: "active", seqno: 1 } });
    await new DemoSender(api, w, key, instant).send(TO, 1n, "AAAA");
    expect(reads.map((r) => r.get("use_v2"))).toEqual(["true"]);
  });

  it("a 5xx on /message is retried with the same signed message; past send_retries the error reaches the caller", async () => {
    const { w, key } = await wallet();
    const waits: number[] = [];
    const timing = { ...instant, sendRetries: 3, sendRetryBaseMs: 100, sleep: (ms: number) => (waits.push(ms), Promise.resolve()) };
    const once = fakeApi({ [w.address.toRawString()]: { balance: 2_000_000_000n, status: "active", seqno: 1 } }, { fail5xx: 1 });
    const hash = await new DemoSender(once.api, w, key, timing).send(TO, 1n, "AAAA");
    expect(once.sent).toHaveLength(1);
    expect(Cell.fromBase64(once.sent[0] ?? "").hash().toString("hex")).toBe(hash);
    expect(waits).toEqual([100]);

    waits.length = 0;
    const down = fakeApi({ [w.address.toRawString()]: { balance: 2_000_000_000n, status: "active", seqno: 1 } }, { fail5xx: 9 });
    await expect(new DemoSender(down.api, w, key, timing).send(TO, 1n, "BBBB")).rejects.toThrow("HTTP 503");
    expect(waits).toEqual([100, 200, 400]);
    expect(down.sent).toHaveLength(0);
  });
});

describe("DemoKeeper", () => {
  it("sweeps the merchant wallet above sweep_above down to sweep_keep, and flags a low customer wallet once", async () => {
    const c = await wallet();
    const m = await wallet();
    const states = {
      [c.w.address.toRawString()]: { balance: 100_000_000n, status: "active", seqno: 1 },
      [m.w.address.toRawString()]: { balance: 900_000_000n, status: "active", seqno: 1 },
    };
    const { api, sent } = fakeApi(states);
    const flags: boolean[] = [];
    const keeper = new DemoKeeper(
      new DemoSender(api, c.w, c.key, instant),
      new DemoSender(api, m.w, m.key, instant),
      { lowNano: 300_000_000n, sweepAboveNano: 500_000_000n, sweepKeepNano: 200_000_000n },
      (low) => flags.push(low),
    );
    const b = await keeper.check();
    expect(b).toEqual({ customerNano: 800_000_000n, merchantNano: 200_000_000n, swept: 700_000_000n });
    expect(sent).toHaveLength(1);
    expect(keeper.low()).toBe(false);
    states[c.w.address.toRawString()] = { balance: 100_000_000n, status: "active", seqno: 1 };
    states[m.w.address.toRawString()] = { balance: 100_000_000n, status: "active", seqno: 2 };
    await keeper.check();
    await keeper.check();
    expect(keeper.low()).toBe(true);
    expect(flags).toEqual([true]);
  });
});
