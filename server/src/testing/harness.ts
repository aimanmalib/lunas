// Test harness: the real app in memory on the fake chain, a movable clock and the repo's config file (shape only — tests derive
// amounts from it instead of copying owner values).
import { fileURLToPath } from "node:url";
import { gramToNano } from "@lunas/shared";
import { FakeChain } from "../chain/fake.js";
import { loadConfig } from "../config.js";
import { openDb } from "../db/schema.js";
import { Store } from "../db/store.js";
import { buildApp } from "../http/app.js";
import type { DemoPay } from "../http/demo.js";
import type { PageRoots } from "../http/pages.js";

export const DEMO_ADDRESS = `0:${"7a".repeat(32)}`;
export const config = loadConfig(fileURLToPath(new URL("../../../config/lunas.toml", import.meta.url)));
export const minNano = gramToNano(config.demo.min_amount);
export const maxNano = gramToNano(config.demo.max_amount);

export async function harness(
  o: {
    randomIndex?: (n: number) => number;
    demoAddress?: string | null;
    demoPay?: (chain: FakeChain) => DemoPay;
    pages?: PageRoots;
  } = {},
) {
  let clock = Date.UTC(2026, 10, 27, 3, 0, 0);
  const now = (): number => clock;
  const store = new Store(openDb(":memory:"));
  const chain = new FakeChain(now);
  const built = await buildApp({
    config,
    store,
    chain,
    now,
    demoAddress: o.demoAddress === undefined ? DEMO_ADDRESS : o.demoAddress,
    demoPay: o.demoPay ? o.demoPay(chain) : null,
    ...(o.randomIndex ? { randomIndex: o.randomIndex } : {}),
    ...(o.pages ? { pages: o.pages } : {}),
  });
  const { app } = built;

  async function device(ip = "203.0.113.7") {
    const res = await app.inject({ method: "POST", url: "/api/devices", payload: {}, remoteAddress: ip });
    if (res.statusCode !== 201) throw new Error(`device: ${res.statusCode} ${res.body}`);
    const body = res.json<{ deviceToken: string; streamToken: string; shop: { id: string } }>();
    const auth = { authorization: `Bearer ${body.deviceToken}` };
    return {
      ...body,
      auth,
      charge: (amountNano: bigint) =>
        app.inject({ method: "POST", url: "/api/charges", headers: auth, payload: { amountNano: amountNano.toString() } }),
      state: () => app.inject({ method: "GET", url: "/api/state", headers: auth }),
    };
  }

  return { ...built, store, chain, now, advance: (ms: number) => (clock += ms), device };
}
