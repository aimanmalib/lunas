// PRAHANTAR J12 (ADR-0035): a late TON Center index must not expire a charge that was paid in time.
// Incident shape (27 Nov 2026): transfer on the chain 4 s after the charge, indexed 221 s later, charge ttl 180 s.
import { describe, expect, it } from "vitest";
import type { ChargeJson } from "../../apps/g2/src/wire.js";
import type { LiveEvent } from "./bus.js";
import { config, harness, minNano } from "./testing/harness.js";

const ttlMs = config.charge.ttl_s * 1000;
const graceMs = config.charge.settle_grace_s * 1000;
const holdMs = config.charge.max_hold_s * 1000;

async function openCharge() {
  const h = await harness();
  const d = await h.device();
  const res = await d.charge(minNano);
  const charge = h.store.charge(res.json<{ id: string }>().id);
  if (!charge) throw new Error("no charge");
  const events: LiveEvent[] = [];
  h.bus.subscribe(d.shop.id, (e) => events.push(e), "device"); // an open lens stream
  /** Ticks the watcher every `stepMs` until `untilMs` after the charge was created. */
  const runTo = async (untilMs: number, stepMs = 5000): Promise<void> => {
    while (h.now() < charge.createdAt + untilMs) {
      h.advance(Math.min(stepMs, charge.createdAt + untilMs - h.now()));
      await h.watcher.tick();
    }
  };
  return { h, d, charge, events, runTo };
}

describe("late chain index (PRAHANTAR J12)", () => {
  it("a transfer on the chain at +4 s, indexed at +221 s with ttl 180 s, is PAID (was: late, charge expired)", async () => {
    const { h, d, charge, events, runTo } = await openCharge();
    h.chain.setIndexLag(217_000);
    await h.watcher.tick();
    h.chain.send({ to: charge.address, amountNano: minNano, comment: charge.code, at: charge.createdAt + 4000 });
    await runTo(ttlMs + graceMs + 10_000);
    // Past expiry + grace on the server clock, but the index has not reached it: still open, shown as waiting, lag reported.
    expect(h.store.charge(charge.id)?.status).toBe("open");
    expect((await d.state()).json<{ charge: ChargeJson }>().charge.status).toBe("open");
    const health = (await h.app.inject({ method: "GET", url: "/api/health" })).json<{ index_lag_s: number; lagging: boolean }>();
    expect(health).toMatchObject({ index_lag_s: 217, lagging: true });
    expect(events.some((e) => e.kind === "chain_lag" && (e.data as { lagging: boolean }).lagging)).toBe(true);
    await runTo(221_000, 1000);
    expect(h.store.charge(charge.id)?.status).toBe("paid");
    expect(events.some((e) => e.kind === "paid")).toBe(true);
  });

  it("with the index current, an unpaid charge still expires at expiry + settle grace as before", async () => {
    const { h, charge, events, runTo } = await openCharge();
    await runTo(ttlMs + graceMs - 1000, 1000);
    expect(h.store.charge(charge.id)?.status).toBe("open");
    await runTo(ttlMs + graceMs + 1000, 1000);
    expect(h.store.charge(charge.id)?.status).toBe("expired");
    expect(events.some((e) => e.kind === "chain_lag")).toBe(false);
    const health = (await h.app.inject({ method: "GET", url: "/api/health" })).json<{ index_lag_s: number; lagging: boolean }>();
    expect(health).toMatchObject({ index_lag_s: 0, lagging: false });
  });

  it("an index later than max_hold_s: the charge closes as expired once the hold runs out", async () => {
    const { h, charge, runTo } = await openCharge();
    h.chain.setIndexLag(holdMs + 600_000);
    await runTo(ttlMs + holdMs - 5000, 30_000);
    expect(h.store.charge(charge.id)?.status).toBe("open");
    await runTo(ttlMs + holdMs + 5000, 5000);
    expect(h.store.charge(charge.id)?.status).toBe("expired");
  });

  it("the lag clears: lagging false is announced and the held charge expires on the chain clock", async () => {
    const { h, charge, events, runTo } = await openCharge();
    h.chain.setIndexLag(60_000);
    await runTo(ttlMs + graceMs + 5000);
    expect(h.store.charge(charge.id)?.status).toBe("open");
    h.chain.setIndexLag(0);
    await runTo(ttlMs + graceMs + 30_000);
    expect(h.store.charge(charge.id)?.status).toBe("expired");
    const lags = events.filter((e) => e.kind === "chain_lag").map((e) => (e.data as { lagging: boolean }).lagging);
    expect(lags.at(0)).toBe(true);
    expect(lags.at(-1)).toBe(false);
  });
});
