import { afterEach, describe, expect, it } from "vitest";
import { DEMO_ADDRESS, config, harness, maxNano, minNano } from "../testing/harness.js";

let close: (() => Promise<unknown>) | null = null;
afterEach(async () => {
  await close?.();
  close = null;
});
async function start(o?: Parameters<typeof harness>[0]) {
  const h = await harness(o);
  close = () => h.app.close();
  return h;
}

describe("health and devices", () => {
  it("reports the chain and labels the fake one as simulated", async () => {
    const h = await start();
    const res = await h.app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, chain: "fake", simulated: true });
    expect(res.headers["access-control-allow-origin"]).toBe("*");
  });

  it("gives each device its own demo shop on the shared demo address, with the configured presets", async () => {
    const h = await start();
    const a = await h.device();
    const b = await h.device();
    expect(a.shop.id).not.toBe(b.shop.id);
    const state = (await a.state()).json<{ shop: { mode: string; network: string }; presets: unknown[]; charge: null }>();
    expect(state.shop).toMatchObject({ mode: "demo", network: "testnet" });
    expect(state.presets).toHaveLength(config.demo.shop.presets.length);
    expect(state.charge).toBeNull();
    expect(h.store.shop(a.shop.id)?.address).toBe(DEMO_ADDRESS);
  });

  it("stores only hashes of device tokens", async () => {
    const h = await start();
    const d = await h.device();
    const rows = h.store.db.prepare("SELECT token_hash, stream_hash FROM devices").all() as Record<string, string>[];
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(d.deviceToken);
    expect(dump).not.toContain(d.streamToken);
  });

  it("refuses demo devices when no demo wallet is configured", async () => {
    const h = await start({ demoAddress: null });
    expect((await h.app.inject({ method: "POST", url: "/api/devices", payload: {} })).statusCode).toBe(503);
  });

  it("limits new devices per IP", async () => {
    const h = await start();
    for (let i = 0; i < config.server.devices_per_hour_ip; i += 1) await h.device("198.51.100.9");
    const res = await h.app.inject({ method: "POST", url: "/api/devices", payload: {}, remoteAddress: "198.51.100.9" });
    expect(res.statusCode).toBe(429);
    await expect(h.device("198.51.100.10")).resolves.toBeTruthy();
  });
});

describe("auth and input", () => {
  it("rejects missing, malformed and unknown bearer tokens", async () => {
    const h = await start();
    for (const authorization of [undefined, "Bearer short", `Bearer ${"x".repeat(43)}`]) {
      const headers = authorization ? { authorization } : {};
      expect((await h.app.inject({ method: "GET", url: "/api/state", headers })).statusCode).toBe(401);
    }
  });

  it("rejects bad amounts with 400 and out-of-range demo amounts with 422", async () => {
    const h = await start();
    const d = await h.device();
    for (const amountNano of ["0", "-5", "1.5", "1e9", ""]) {
      const res = await h.app.inject({ method: "POST", url: "/api/charges", headers: d.auth, payload: { amountNano } });
      expect(res.statusCode, amountNano).toBe(400);
    }
    expect((await d.charge(minNano - 1n)).statusCode).toBe(422);
    expect((await d.charge(maxNano + 1n)).statusCode).toBe(422);
    expect((await d.charge(maxNano)).statusCode).toBe(201);
  });

  it("limits requests per device token", async () => {
    const h = await start();
    const d = await h.device();
    let last = 0;
    for (let i = 0; i <= config.server.rate_per_minute_token; i += 1) last = (await d.state()).statusCode;
    expect(last).toBe(429);
    h.advance(60_000);
    expect((await d.state()).statusCode).toBe(200);
  });
});

describe("charges", () => {
  it("allows one open charge per shop and frees the slot on cancel", async () => {
    const h = await start();
    const d = await h.device();
    const first = (await d.charge(minNano)).json<{ id: string; code: string; status: string; tonLink: string }>();
    expect(first.status).toBe("open");
    expect(first.tonLink).toContain(`text=${first.code}`);
    expect((await d.charge(minNano)).json()).toEqual({ error: "charge_open" });
    const cancel = await h.app.inject({ method: "POST", url: `/api/charges/${first.id}/cancel`, headers: d.auth });
    expect(cancel.json<{ status: string }>().status).toBe("cancelled");
    expect((await d.charge(minNano)).statusCode).toBe(201);
  });

  it("does not let one shop cancel another shop's charge", async () => {
    const h = await start();
    const a = await h.device();
    const b = await h.device();
    const c = (await a.charge(minNano)).json<{ id: string }>();
    const res = await h.app.inject({ method: "POST", url: `/api/charges/${c.id}/cancel`, headers: b.auth });
    expect(res.statusCode).toBe(404);
  });

  it("keeps the signed message hash from the wallet and refuses a bad BoC", async () => {
    const h = await start();
    const d = await h.device();
    const c = (await d.charge(minNano)).json<{ id: string }>();
    const { beginCell } = await import("@ton/core");
    const boc = beginCell().storeUint(0, 32).storeStringTail(c.id).endCell().toBoc().toString("base64");
    const ok = await h.app.inject({ method: "POST", url: `/api/charges/${c.id}/sent`, headers: d.auth, payload: { boc } });
    expect(ok.statusCode).toBe(202);
    expect(h.store.charge(c.id)?.sentHash).toBe(ok.json<{ messageHash: string }>().messageHash);
    const bad = await h.app.inject({
      method: "POST",
      url: `/api/charges/${c.id}/sent`,
      headers: d.auth,
      payload: { boc: "bm90IGEgYm9jIGF0IGFsbA==" },
    });
    expect(bad.statusCode).toBe(400);
  });

  it("shows the open charge on the public shop page without device data", async () => {
    const h = await start();
    const d = await h.device();
    const c = (await d.charge(minNano)).json<{ code: string }>();
    const res = await h.app.inject({ method: "GET", url: `/api/shops/${d.shop.id}/public` });
    const body = res.json<{ charge: { code: string }; simulated: boolean }>();
    expect(body.charge.code).toBe(c.code);
    expect(body.simulated).toBe(true);
    expect(res.body).not.toContain(d.deviceToken);
    expect((await h.app.inject({ method: "GET", url: "/api/shops/nope/public" })).statusCode).toBe(404);
  });
});
