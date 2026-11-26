// The matcher through the database: paid, short then paid, wrong code, pending, duplicate, late, expiry, code collisions.
import { afterEach, describe, expect, it } from "vitest";
import { CODE_ALPHABET } from "@lunas/shared";
import { DEMO_ADDRESS, config, harness, minNano } from "./testing/harness.js";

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
type ChargeJson = { id: string; code: string; status: string; receivedNano: string; restNano: string };
const graceMs = (config.charge.ttl_s + config.charge.settle_grace_s) * 1000;

describe("matching transfers to charges", () => {
  it("marks PAID only for the exact code, and adds a short payment to the next one", async () => {
    const h = await start();
    const d = await h.device();
    const amount = minNano * 2n;
    const c = (await d.charge(amount)).json<ChargeJson>();
    const other = CODE_ALPHABET.split("").find((ch) => !c.code.includes(ch)) ?? "Z";
    h.chain.send({ to: DEMO_ADDRESS, amountNano: amount, comment: other.repeat(4) });
    h.chain.send({ to: DEMO_ADDRESS, amountNano: amount, comment: null });
    h.chain.send({ to: DEMO_ADDRESS, amountNano: amount, comment: ` ${c.code}` });
    h.chain.send({ to: DEMO_ADDRESS, amountNano: amount, comment: c.code, network: "mainnet" });
    await h.watcher.tick();
    expect(h.store.charge(c.id)?.status).toBe("open");

    h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano, comment: c.code });
    await h.watcher.tick();
    const short = (await d.state()).json<{ charge: ChargeJson }>().charge;
    expect(short).toMatchObject({ status: "open", receivedNano: minNano.toString(), restNano: minNano.toString() });

    h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano, comment: c.code });
    await h.watcher.tick();
    const state = (await d.state()).json<{ charge: ChargeJson; lastPaid: { simulated: boolean; amountNano: string } }>();
    expect(state.charge.status).toBe("paid");
    expect(state.lastPaid).toMatchObject({ simulated: true, amountNano: minNano.toString() });
  });

  it("waits for finality and never counts the same hash twice", async () => {
    const h = await start();
    const d = await h.device();
    const c = (await d.charge(minNano)).json<ChargeJson>();
    const hash = h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano - 1n, comment: c.code, final: false });
    await h.watcher.tick();
    expect(h.store.paymentSeen(hash)).toBe(false);
    h.chain.finalise(hash);
    await h.watcher.tick();
    await h.watcher.tick();
    const tx = { hash, to: DEMO_ADDRESS, from: DEMO_ADDRESS, network: "testnet" as const, amountNano: minNano - 1n,
      comment: c.code, final: true, at: h.now() };
    expect(h.charges.apply(tx).kind).toBe("duplicate");
    expect(h.store.charge(c.id)).toMatchObject({ status: "open", receivedNano: minNano - 1n });
  });

  it("treats a payment after expiry or cancel as late and never revives the charge", async () => {
    const h = await start();
    const d = await h.device();
    const c = (await d.charge(minNano)).json<ChargeJson>();
    h.advance(config.charge.ttl_s * 1000 + 1);
    expect((await d.state()).json<{ charge: ChargeJson }>().charge.status).toBe("expired");
    h.advance(config.charge.settle_grace_s * 1000);
    await h.watcher.tick();
    expect(h.store.charge(c.id)?.status).toBe("expired");
    h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano, comment: c.code });
    await h.watcher.tick();
    expect(h.store.charge(c.id)?.status).toBe("expired");
    const kinds = h.store.db.prepare("SELECT kind FROM payments").all() as { kind: string }[];
    expect(kinds).toEqual([{ kind: "late" }]);

    const c2 = (await d.charge(minNano)).json<ChargeJson>();
    await h.app.inject({ method: "POST", url: `/api/charges/${c2.id}/cancel`, headers: d.auth });
    h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano, comment: c2.code });
    await h.watcher.tick();
    expect(h.store.charge(c2.id)?.status).toBe("cancelled");
  });

  it("stops watching an idle address once the late window has passed", async () => {
    const h = await start();
    const d = await h.device();
    const c = (await d.charge(minNano)).json<ChargeJson>();
    await h.app.inject({ method: "POST", url: `/api/charges/${c.id}/cancel`, headers: d.auth });
    expect(h.store.watchTargets([], h.now() - config.charge.late_watch_s * 1000)).toHaveLength(1);
    h.advance(config.charge.late_watch_s * 1000 + 1);
    expect(h.store.watchTargets([], h.now() - config.charge.late_watch_s * 1000)).toHaveLength(0);
    expect(h.store.watchTargets([d.shop.id], h.now())).toEqual([{ address: DEMO_ADDRESS, network: "testnet", hot: true }]);
  });

  it("still pays a transfer sent before expiry that is indexed during the settle grace", async () => {
    const h = await start();
    const d = await h.device();
    const c = (await d.charge(minNano)).json<ChargeJson>();
    const sentAt = h.now() + config.charge.ttl_s * 1000 - 1;
    h.advance(graceMs - 1);
    h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano, comment: c.code, at: sentAt });
    await h.watcher.tick();
    expect(h.store.charge(c.id)?.status).toBe("paid");
  });

  it("sends the transfer to the right shop when demo shops share one address", async () => {
    const h = await start();
    const a = await h.device();
    const b = await h.device();
    const ca = (await a.charge(minNano)).json<ChargeJson>();
    const cb = (await b.charge(minNano)).json<ChargeJson>();
    expect(ca.code).not.toBe(cb.code);
    h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano, comment: cb.code });
    await h.watcher.tick();
    expect(h.store.charge(ca.id)?.status).toBe("open");
    expect(h.store.charge(cb.id)?.status).toBe("paid");
  });
});

describe("code collisions on one address", () => {
  it("skips a code already open on the address", async () => {
    // First code AAAA; the second shop's generator offers AAAA again, then BBBB.
    const seq = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1];
    let i = 0;
    const h = await start({ randomIndex: () => seq[i++] ?? 1 });
    const a = (await (await h.device()).charge(minNano)).json<ChargeJson>();
    const b = (await (await h.device()).charge(minNano)).json<ChargeJson>();
    expect([a.code, b.code]).toEqual(["AAAA", "BBBB"]);
  });

  it("refuses the charge (409) instead of sharing a code when no free code is found", async () => {
    const h = await start({ randomIndex: () => 0 });
    expect((await (await h.device()).charge(minNano)).statusCode).toBe(201);
    const second = await (await h.device()).charge(minNano);
    expect(second.statusCode).toBe(409);
    expect(second.json()).toEqual({ error: "code_taken" });
  });

  it("is enforced by the database itself", async () => {
    const h = await start();
    const a = await h.device();
    const b = await h.device();
    const open = h.store.charge((await a.charge(minNano)).json<ChargeJson>().id);
    if (!open) throw new Error("no charge");
    expect(() => h.store.insertCharge({ ...open, id: "dup", shopId: b.shop.id })).toThrow(/UNIQUE/);
    h.store.closeCharge(open.id, "cancelled", h.now());
    expect(() => h.store.insertCharge({ ...open, id: "reuse", shopId: b.shop.id })).not.toThrow();
  });
});

describe("retention", () => {
  it("deletes demo shops, charges and payments after the retention period", async () => {
    const h = await start();
    const d = await h.device();
    const c = (await d.charge(minNano)).json<ChargeJson>();
    h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano, comment: c.code });
    await h.watcher.tick();
    expect(h.store.purgeDemo(h.now())).toBe(0);
    expect(h.store.purgeDemo(h.now() + 1)).toBe(1);
    const left = h.store.db.prepare("SELECT (SELECT count(*) FROM charges) + (SELECT count(*) FROM payments) n").get();
    expect(left).toEqual({ n: 0 });
    expect((await d.state()).statusCode).toBe(401);
  });
});
