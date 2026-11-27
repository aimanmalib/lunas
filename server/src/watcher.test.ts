import { describe, expect, it } from "vitest";
import type { IncomingTransfer } from "@lunas/shared";
import type { Chain, IncomingPage } from "./chain/chain.js";
import { DEMO_ADDRESS, config, harness, minNano } from "./testing/harness.js";
import { IndexClock } from "./chain/index-clock.js";
import { Watcher } from "./watcher.js";

const timing = {
  pollMs: config.watcher.poll_ms,
  idlePollMs: config.watcher.idle_poll_ms,
  lateWatchMs: config.charge.late_watch_s * 1000,
  offlineAfterMs: config.watcher.offline_after_s * 1000,
  backoffMaxMs: config.watcher.backoff_max_s * 1000,
  indexPollMs: config.watcher.index_poll_s * 1000,
};

/** A chain that fails while `down` is true and otherwise returns `transfers` once. */
class StubChain implements Chain {
  readonly name = "stub";
  readonly simulated = false;
  down = false;
  calls = 0;
  transfers: IncomingTransfer[] = [];
  incoming(): Promise<IncomingPage> {
    this.calls += 1;
    if (this.down) return Promise.reject(new Error("HTTP 429"));
    const transfers = this.transfers;
    this.transfers = [];
    return Promise.resolve({ transfers, cursor: "1" });
  }
}

async function setup() {
  const h = await harness();
  const chain = new StubChain();
  const online: boolean[] = [];
  const w = new Watcher(
    { store: h.store, bus: h.bus, chain, charges: h.charges, now: h.now, clock: new IndexClock(h.now, 15_000), onOnline: (o) => online.push(o) },
    timing,
  );
  return { h, chain, w, online };
}

describe("Watcher against an unreliable chain", () => {
  it("backs off exponentially after errors, capped, and resumes on success", async () => {
    const { h, chain, w } = await setup();
    const d = await h.device();
    await d.charge(minNano);
    chain.down = true;
    await w.tick(true);
    expect(chain.calls).toBe(1);
    await w.tick(true); // still inside the first backoff
    expect(chain.calls).toBe(1);
    h.advance(timing.pollMs * 2);
    await w.tick(true);
    expect(chain.calls).toBe(2);
    h.advance(timing.pollMs * 2); // second backoff is twice as long
    await w.tick(true);
    expect(chain.calls).toBe(2);
    for (let i = 0; i < 10; i += 1) {
      h.advance(timing.backoffMaxMs);
      await w.tick(true);
    }
    expect(chain.calls).toBe(12); // never paused longer than backoff_max_s
    chain.down = false;
    h.advance(timing.backoffMaxMs);
    await w.tick(true);
    expect(w.online()).toBe(true);
  });

  it("goes offline after offline_after_s without chain data, tells listeners once, and comes back", async () => {
    const { h, chain, w, online } = await setup();
    const d = await h.device();
    await d.charge(minNano);
    chain.down = true;
    for (let t = 0; t <= timing.offlineAfterMs + timing.backoffMaxMs; t += 1000) {
      await w.tick(true);
      h.advance(1000);
    }
    expect(w.online()).toBe(false);
    expect(online).toEqual([false]);
    chain.down = false;
    h.advance(timing.backoffMaxMs);
    await w.tick(true);
    expect(online).toEqual([false, true]);
  });

  it("polls idle addresses (recently closed charge only) at idle_poll_ms, hot ones every tick", async () => {
    const { h, chain, w } = await setup();
    const d = await h.device();
    const c = (await d.charge(minNano)).json<{ id: string }>();
    await w.tick(true);
    h.advance(timing.pollMs);
    await w.tick(true);
    expect(chain.calls).toBe(2);
    await h.app.inject({ method: "POST", url: `/api/charges/${c.id}/cancel`, headers: d.auth });
    h.advance(timing.pollMs);
    await w.tick(true);
    expect(chain.calls).toBe(2); // idle now: not due yet
    h.advance(timing.idlePollMs);
    await w.tick(true);
    expect(chain.calls).toBe(3);
  });

  it("an old transfer replayed after a restart never pays a new charge with the same code", async () => {
    const { h, chain, w } = await setup();
    const d = await h.device();
    const c = (await d.charge(minNano)).json<{ id: string; code: string }>();
    chain.transfers = [
      {
        hash: "old1",
        to: DEMO_ADDRESS,
        from: `0:${"1".repeat(64)}`,
        network: "testnet",
        amountNano: minNano,
        comment: c.code,
        final: true,
        at: h.now() - config.charge.chain_clock_slack_s * 1000 - 60_000,
      },
    ];
    await w.tick();
    expect(h.store.charge(c.id)?.status).toBe("open");
  });
});

describe("GET /api/health", () => {
  it("reports chain, link and demo state", async () => {
    const { h } = await setup();
    const r = (await h.app.inject({ method: "GET", url: "/api/health" })).json<Record<string, unknown>>();
    expect(r).toMatchObject({ ok: true, chain: "fake", simulated: true, online: true, demo: { available: false, low: false } });
  });
});
