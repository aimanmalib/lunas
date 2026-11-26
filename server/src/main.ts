// Process entry: config + database + chain, then listen. P1b runs on the fake chain (every PAID labelled SIMULATED);
// P1c switches the default to TON Center testnet.
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { canonicalAddress } from "./address.js";
import { FakeChain } from "./chain/fake.js";
import { loadConfig } from "./config.js";
import { openDb } from "./db/schema.js";
import { Store } from "./db/store.js";
import { buildApp } from "./http/app.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const config = loadConfig(process.env["LUNAS_CONFIG"] ?? resolve(root, "config/lunas.toml"));
const dbPath = process.env["LUNAS_DB"] ?? resolve(root, "data/lunas.db");
mkdirSync(dirname(dbPath), { recursive: true });
const store = new Store(openDb(dbPath));
const demo = process.env["LUNAS_DEMO_ADDRESS"];

const { app, watcher } = await buildApp({
  config,
  store,
  chain: new FakeChain(),
  demoAddress: demo ? canonicalAddress(demo) : null,
  logger: {
    level: "info",
    // Stream tokens travel in the query string: log paths only.
    serializers: { req: (req: { method: string; url: string }) => ({ method: req.method, path: req.url.split("?")[0] }) },
  },
});

const day = 86_400_000;
const purge = (): void => {
  const removed = store.purgeDemo(Date.now() - config.data.demo_retention_days * day);
  if (removed > 0) app.log.info({ removed }, "purged old demo shops");
};
purge();
setInterval(purge, day).unref();
watcher.start((e) => app.log.warn({ err: e }, "watcher tick failed"));
await app.listen({ port: config.server.port, host: config.server.host });
