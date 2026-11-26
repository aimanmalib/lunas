// End to end over a real socket: charge → fake payment → `paid` on the shop's event stream (labelled simulated).
import { afterEach, describe, expect, it } from "vitest";
import { DEMO_ADDRESS, harness, minNano } from "../testing/harness.js";

let close: (() => Promise<unknown>) | null = null;
afterEach(async () => {
  await close?.();
  close = null;
});

interface Sse {
  readonly next: (kind: string) => Promise<unknown>;
  readonly headers: Headers;
  readonly stop: () => void;
}

async function openStream(url: string): Promise<Sse> {
  const ac = new AbortController();
  const res = await fetch(url, { signal: ac.signal });
  if (!res.body) throw new Error(`no stream: ${res.status}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  const next = async (kind: string): Promise<unknown> => {
    for (;;) {
      const end = buf.indexOf("\n\n");
      if (end >= 0) {
        const block = buf.slice(0, end);
        buf = buf.slice(end + 2);
        const ev = /^event: (.+)$/m.exec(block)?.[1];
        const data = /^data: (.+)$/m.exec(block)?.[1];
        if (ev === kind && data) return JSON.parse(data);
        continue;
      }
      const { value, done } = await reader.read();
      if (done) throw new Error(`stream ended before ${kind}`);
      buf += dec.decode(value, { stream: true });
    }
  };
  return { next, headers: res.headers, stop: () => ac.abort() };
}

describe("GET /api/stream", () => {
  it("sends state, then charge, then paid for that shop only", async () => {
    const h = await harness();
    close = () => h.app.close();
    const base = await h.app.listen({ port: 0, host: "127.0.0.1" });
    const a = await h.device();
    const b = await h.device();
    const sa = await openStream(`${base}/api/stream?t=${a.streamToken}`);
    const sb = await openStream(`${base}/api/stream?t=${b.streamToken}`);
    expect(sa.headers.get("content-type")).toContain("text/event-stream");
    expect(sa.headers.get("access-control-allow-origin")).toBe("*");
    expect(await sa.next("state")).toMatchObject({ shop: { id: a.shop.id }, chain: { simulated: true } });
    await sb.next("state");

    const c = (await a.charge(minNano)).json<{ id: string; code: string }>();
    expect(await sa.next("charge")).toMatchObject({ id: c.id, status: "open" });

    h.chain.send({ to: DEMO_ADDRESS, amountNano: minNano + 5n, comment: c.code });
    await h.watcher.tick();
    const paid = await sa.next("paid");
    expect(paid).toMatchObject({
      charge: { id: c.id, status: "paid" },
      payment: { simulated: true, amountNano: (minNano + 5n).toString() },
      overNano: "5",
    });

    // The other demo shop on the same address hears nothing about it.
    const quiet = await Promise.race([sb.next("paid").then(() => "paid"), new Promise((r) => setTimeout(() => r("quiet"), 150))]);
    expect(quiet).toBe("quiet");
    sa.stop();
    sb.stop();
  });

  it("refuses a missing or unknown stream token", async () => {
    const h = await harness();
    close = () => h.app.close();
    await h.device();
    for (const url of ["/api/stream", `/api/stream?t=${"q".repeat(43)}`]) {
      expect((await h.app.inject({ method: "GET", url })).statusCode).toBe(401);
    }
  });

  it("closes open streams when the server stops", async () => {
    const h = await harness();
    const base = await h.app.listen({ port: 0, host: "127.0.0.1" });
    const d = await h.device();
    const s = await openStream(`${base}/api/stream?t=${d.streamToken}`);
    await s.next("state");
    await h.app.close();
    await expect(s.next("never")).rejects.toThrow();
    expect(h.bus.connectedShops()).toEqual([]);
  });
});
