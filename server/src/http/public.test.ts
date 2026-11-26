// The pay page's public view and live stream: open charge with a wallet payload, then the receipt after PAID, never a token.
import { Cell } from "@ton/core";
import { afterEach, describe, expect, it } from "vitest";
import { DEMO_ADDRESS, config, harness, minNano } from "../testing/harness.js";
import { openStream } from "../testing/sse-client.js";
import { commentPayload } from "./public.js";

let close: (() => Promise<unknown>) | null = null;
afterEach(async () => {
  await close?.();
  close = null;
});

interface View {
  charge: { id: string; code: string; status: string; payload: string } | null;
  paid: { chargeId: string; hash: string; explorerUrl: string; amountNano: string } | null;
  simulated: boolean;
}

describe("commentPayload", () => {
  it("is a text comment cell (op 0) carrying the code", () => {
    const s = Cell.fromBase64(commentPayload("K7QM")).beginParse();
    expect(s.loadUint(32)).toBe(0);
    expect(s.loadStringTail()).toBe("K7QM");
  });
});

describe("public shop view", () => {
  it("shows the open charge with its payload, then the receipt once paid, then nothing after receipt_s", async () => {
    const h = await harness();
    close = () => h.app.close();
    const d = await h.device();
    const url = `/api/shops/${d.shop.id}/public`;
    expect((await h.app.inject({ url })).json<View>()).toMatchObject({ charge: null, paid: null, simulated: true });

    const c = (await d.charge(minNano)).json<{ id: string; code: string }>();
    const open = await h.app.inject({ url });
    expect(open.json<View>().charge).toMatchObject({ id: c.id, code: c.code, status: "open", payload: commentPayload(c.code) });
    expect(open.body).not.toContain(d.deviceToken);
    expect(open.body).not.toContain(d.streamToken);

    const hash = h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano, comment: c.code, final: true });
    await h.watcher.tick();
    const paid = (await h.app.inject({ url })).json<View>();
    expect(paid.charge).toBeNull();
    expect(paid.paid).toMatchObject({ chargeId: c.id, hash, amountNano: minNano.toString() });
    expect(paid.paid?.explorerUrl).toBe(`${config.networks.testnet.explorer}/transaction/${hash}`);

    h.advance(config.web.receipt_s * 1000 + 1);
    expect((await h.app.inject({ url })).json<View>().paid).toBeNull();
    expect((await h.app.inject({ url: "/api/shops/nope/public" })).statusCode).toBe(404);
  });

  it("streams the view on every change: open charge, then paid", async () => {
    const h = await harness();
    close = () => h.app.close();
    const base = await h.app.listen({ port: 0, host: "127.0.0.1" });
    const d = await h.device();
    const s = await openStream(`${base}/api/shops/${d.shop.id}/stream`);
    expect(s.headers.get("content-type")).toContain("text/event-stream");
    expect(await s.next("public")).toMatchObject({ charge: null });
    const c = (await d.charge(minNano)).json<{ id: string; code: string }>();
    expect(await s.next("public")).toMatchObject({ charge: { id: c.id, status: "open" } });
    h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano, comment: c.code, final: true });
    await h.watcher.tick();
    let v = (await s.next("public")) as View;
    while (v.paid === null) v = (await s.next("public")) as View;
    expect(v).toMatchObject({ charge: null, paid: { chargeId: c.id }, simulated: true });
    s.stop();
    expect((await fetch(`${base}/api/shops/nope/stream`)).status).toBe(404);
  });
});
