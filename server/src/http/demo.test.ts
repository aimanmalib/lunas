import { describe, expect, it } from "vitest";
import type { FakeChain } from "../chain/fake.js";
import { config, harness, minNano } from "../testing/harness.js";
import { DemoBusyError } from "../demo/sender.js";
import type { DemoPay } from "./demo.js";

/** Demo wallet stand-in: signs nothing, puts the transfer on the fake chain like a broadcast would. */
function fakeDemo(state: { low: boolean; fail?: boolean; busy?: boolean; sent: { to: string; amount: bigint; code: string }[] }) {
  return (chain: FakeChain): DemoPay => ({
    pay: (to, amount, code) => {
      if (state.fail) return Promise.reject(new Error("toncenter down"));
      if (state.busy) return Promise.reject(new DemoBusyError());
      state.sent.push({ to, amount, code });
      return Promise.resolve(chain.send({ to, amountNano: amount, comment: code }));
    },
    low: () => state.low,
  });
}

async function setup(state = { low: false, sent: [] as { to: string; amount: bigint; code: string }[] } as Parameters<typeof fakeDemo>[0]) {
  const h = await harness({ demoPay: fakeDemo(state) });
  const d = await h.device();
  const pay = (shopId = d.shop.id, ip = "198.51.100.4") =>
    h.app.inject({ method: "POST", url: "/api/demo/pay", payload: { shopId }, remoteAddress: ip });
  return { h, d, pay, state };
}

describe("POST /api/demo/pay", () => {
  it("pays the open charge's remaining amount with its code; the watcher then marks it PAID", async () => {
    const { h, d, pay, state } = await setup();
    const charge = (await d.charge(minNano)).json<{ id: string; code: string }>();
    const res = await pay();
    expect(res.statusCode).toBe(202);
    expect(state.sent).toEqual([{ to: expect.stringMatching(/^0:/) as unknown, amount: minNano, code: charge.code }]);
    expect(h.store.charge(charge.id)?.sentHash).toBe(res.json<{ messageHash: string }>().messageHash);
    await h.watcher.tick();
    expect(h.store.charge(charge.id)?.status).toBe("paid");
  });

  it("one transfer per charge: a second press is refused", async () => {
    const { d, pay } = await setup();
    await d.charge(minNano);
    expect((await pay()).statusCode).toBe(202);
    expect((await pay()).json()).toEqual({ error: "already_sent" });
  });

  it("refuses without an open charge, for unknown shops, and once the charge has expired", async () => {
    const { h, d, pay } = await setup();
    expect((await pay()).json()).toEqual({ error: "no_open_charge" });
    expect((await pay("nope")).statusCode).toBe(404);
    await d.charge(minNano);
    h.advance(config.charge.ttl_s * 1000 + 1);
    expect((await pay()).json()).toEqual({ error: "no_open_charge" });
  });

  it("503 when the customer demo wallet is low or demo pay is not configured; 502 when the broadcast fails", async () => {
    const low = await setup({ low: true, sent: [] });
    await low.d.charge(minNano);
    expect((await low.pay()).json()).toEqual({ error: "demo_low_balance" });

    const none = await harness();
    const nd = await none.device();
    await nd.charge(minNano);
    const r = await none.app.inject({ method: "POST", url: "/api/demo/pay", payload: { shopId: nd.shop.id } });
    expect(r.json()).toEqual({ error: "demo_unavailable" });

    const broken = await setup({ low: false, fail: true, sent: [] });
    await broken.d.charge(minNano);
    expect((await broken.pay()).json()).toEqual({ error: "demo_pay_failed" });
  });

  it("503 demo_busy, not a bare 502, while the previous demo transfer has not landed (nothing was sent)", async () => {
    const busy = await setup({ low: false, busy: true, sent: [] });
    await busy.d.charge(minNano);
    const r = await busy.pay();
    expect(r.statusCode).toBe(503);
    expect(r.json()).toEqual({ error: "demo_busy" });
  });

  it("caps demo pays per minute across all shops (config demo.pays_per_minute_global)", async () => {
    const { h, pay } = await setup();
    const codes: number[] = [];
    let last;
    for (let i = 0; i <= config.demo.pays_per_minute_global; i += 1) {
      const dev = await h.device(`203.0.113.${50 + i}`);
      await dev.charge(minNano);
      last = await pay(dev.shop.id, `198.51.100.${50 + i}`);
      codes.push(last.statusCode);
    }
    expect(codes.filter((c) => c === 202)).toHaveLength(config.demo.pays_per_minute_global);
    expect(codes.at(-1)).toBe(429);
    expect(last?.json()).toEqual({ error: "rate_limited", limit: "global" });
  });

  // ADR-0038: the uptime pay loop rotates its device on its own shop's cap only, so the reply names the cap that was hit.
  it("caps demo pays per shop per day (config demo.pays_per_day_per_device) and names that cap", async () => {
    const { h, d, pay } = await setup();
    const codes: number[] = [];
    let last;
    for (let i = 0; i <= config.demo.pays_per_day_per_device; i += 1) {
      await d.charge(minNano);
      last = await pay(d.shop.id, `198.51.100.${10 + (i % 3)}`);
      codes.push(last.statusCode);
      await h.watcher.tick();
      h.advance(60_000);
    }
    expect(codes.filter((c) => c === 202)).toHaveLength(config.demo.pays_per_day_per_device);
    expect(last?.json()).toEqual({ error: "rate_limited", limit: "shop" });
  });

  it("rejects malformed bodies", async () => {
    const { h } = await setup();
    const r = await h.app.inject({ method: "POST", url: "/api/demo/pay", payload: { shopId: "x", amountNano: "1" } });
    expect(r.statusCode).toBe(400);
  });
});
