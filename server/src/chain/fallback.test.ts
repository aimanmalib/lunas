// Second source while the index runs late (PRAHANTAR J12 (c), ADR-0036): the real app on the fake chain, whose index is made to
// lag; the fallback is the same chain read without the lag (as TON Center v2 reads a liteserver).
import { describe, expect, it } from "vitest";
import type { LiveEvent } from "../bus.js";
import { config, harness, minNano } from "../testing/harness.js";
import type { Network } from "@lunas/shared";
import type { FakeChain } from "./fake.js";
import { FallbackChain } from "./fallback.js";

const warnMs = config.watcher.index_lag_warn_s * 1000;

async function setup(networks: readonly Network[] = ["testnet"]) {
  let wrapped: FallbackChain | null = null;
  const switches: string[] = [];
  const h = await harness({
    wrapChain: (fake: FakeChain, now) => {
      wrapped = new FallbackChain(fake, fake.live(), { warnMs, now, networks, onSwitch: (s) => switches.push(s) });
      return wrapped;
    },
  });
  const chain = wrapped as unknown as FallbackChain;
  const d = await h.device();
  const charge = h.store.charge((await d.charge(minNano)).json<{ id: string }>().id);
  if (!charge) throw new Error("no charge");
  const events: LiveEvent[] = [];
  h.bus.subscribe(d.shop.id, (e) => events.push(e), "device");
  return { h, d, chain, charge, events, switches };
}

const health = async (h: Awaited<ReturnType<typeof setup>>["h"]) =>
  (await h.app.inject({ method: "GET", url: "/api/health" })).json<{ chain: string; source: string; lagging: boolean }>();

describe("fallback source while the index lags", () => {
  it("a payment the late index cannot see yet reaches PAID through the fallback within one poll", async () => {
    const { h, chain, charge, events, switches } = await setup();
    h.chain.setIndexLag(217_000); // 27 Nov incident shape
    await h.watcher.tick();
    expect(chain.source).toBe("fake-live");
    expect(switches).toEqual(["fake-live"]);
    expect(await health(h)).toMatchObject({ chain: "fake", source: "fake-live", lagging: true });
    h.chain.send({ to: charge.address, amountNano: minNano, comment: charge.code, at: h.now() });
    h.advance(config.watcher.poll_ms);
    await h.watcher.tick();
    expect(h.store.charge(charge.id)?.status).toBe("paid");
    expect(events.filter((e) => e.kind === "paid")).toHaveLength(1);
  });

  it("back on the primary once the index is current; the same transfer seen again by the primary is not counted twice", async () => {
    const { h, chain, charge, events, switches } = await setup();
    h.chain.setIndexLag(60_000);
    await h.watcher.tick();
    h.chain.send({ to: charge.address, amountNano: minNano, comment: charge.code, at: h.now() });
    h.advance(config.watcher.poll_ms);
    await h.watcher.tick();
    expect(h.store.charge(charge.id)?.status).toBe("paid");
    h.chain.setIndexLag(0);
    h.advance(config.watcher.index_poll_s * 1000);
    await h.watcher.tick();
    expect(switches).toEqual(["fake-live", "fake"]);
    expect(chain.source).toBe("fake");
    // The primary reads from the start (as after a restart): the transfer arrives a second time, by hash.
    const again = await h.chain.incoming(charge.address, charge.network, null);
    expect(again.transfers).toHaveLength(1);
    for (const tr of again.transfers) h.charges.apply(tr);
    expect(events.filter((e) => e.kind === "paid")).toHaveLength(1);
    expect(h.store.charge(charge.id)?.receivedNano).toBe(minNano);
  });

  it("an index within index_lag_warn_s stays on the primary", async () => {
    const { h, chain, switches } = await setup();
    h.chain.setIndexLag(warnMs - 1000);
    await h.watcher.tick();
    expect(chain.source).toBe("fake");
    expect(switches).toEqual([]);
  });

  it("a network without a fallback URL keeps reading the primary, however late its index", async () => {
    const { h, chain, switches } = await setup([]);
    h.chain.setIndexLag(217_000);
    await h.watcher.tick();
    expect(chain.source).toBe("fake");
    expect(switches).toEqual([]);
  });
});
