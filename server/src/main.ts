// Process entry: config + secrets + database + chain, then listen. Default chain = TON Center testnet; `watcher.chain = "fake"`
// runs offline and labels every PAID SIMULATED. Secrets stay in this process (never logged, never in argv).
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { nanoToGram } from "@lunas/shared";
import { canonicalAddress } from "./address.js";
import { loadConfig, withEnv } from "./config.js";
import { openDb } from "./db/schema.js";
import { Store } from "./db/store.js";
import { FakeChain } from "./chain/fake.js";
import { FAKE_DEMO_ADDRESS, chainFor, demoFor, fakeDemoPay, tonCenter } from "./demo/setup.js";
import { buildApp } from "./http/app.js";
import { httpStt } from "./http/voice.js";
import { readSecrets, secretsPath } from "./secrets.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const config = withEnv(loadConfig(process.env["LUNAS_CONFIG"] ?? resolve(root, "config/lunas.toml")), process.env);
const secrets = readSecrets(secretsPath(root));
const dbPath = process.env["LUNAS_DB"] ?? resolve(root, "data/lunas.db");
mkdirSync(dirname(dbPath), { recursive: true });
const store = new Store(openDb(dbPath));
const api = tonCenter(config, secrets);
let warn: (msg: string, data?: object) => void = () => undefined;
// ADR-0036: TON Center v2 (same host, same request budget) is read only while the v3 index runs late.
const v2 = config.networks.testnet.toncenter_v2 ? tonCenter(config, secrets, "v2", api.budget) : undefined;
const chain = chainFor(config, api, v2, (source, network) => warn("chain source switched", { source, network }));
const demo =
  chain.simulated
    ? null
    : await demoFor(config, secrets, api, (low, b) =>
        warn(low ? "customer demo wallet is low: demo pay refused until refilled" : "customer demo wallet refilled", {
          customer: nanoToGram(b.customerNano),
          merchant: nanoToGram(b.merchantNano),
        }),
      );
const override = process.env["LUNAS_DEMO_ADDRESS"];
const locales = {
  en: JSON.parse(readFileSync(resolve(root, "locales/en.json"), "utf8")) as Record<string, string>,
  ms: JSON.parse(readFileSync(resolve(root, "locales/ms.json"), "utf8")) as Record<string, string>,
};
const botToken = secrets["TELEGRAM_BOT_TOKEN"];
const webhookSecret = secrets["TELEGRAM_WEBHOOK_SECRET"];

const { app, watcher } = await buildApp({
  config,
  store,
  chain,
  demoAddress: override ? canonicalAddress(override) : (demo?.merchantAddress ?? (chain instanceof FakeChain ? FAKE_DEMO_ADDRESS : null)),
  demoPay: demo?.pay ?? (chain instanceof FakeChain ? fakeDemoPay(chain) : null),
  pages: {
    web: resolve(root, "apps/web/dist"),
    g2: resolve(root, "apps/g2/dist"),
    appName: locales.en["app.name"] ?? "",
  },
  // The bot runs only with both secrets; the token never leaves this process (no log, no argv, no client bundle).
  ...(botToken && webhookSecret
    ? { telegram: { token: botToken, webhookSecret, messages: (l: string) => (l === "ms" ? locales.ms : locales.en) } }
    : {}),
  // Voice: the lunas-stt sidecar on the same Docker network (deploy/compose.yaml); off in config = no client, /api/voice answers 503.
  stt: config.voice.enabled ? httpStt(config.voice.stt_url, config.voice.stt_timeout_ms) : null,
  menuMessages: locales.en,
  onTelegramError: (e) => app.log.warn({ err: e instanceof Error ? e.message : "telegram error" }, "telegram call failed"),
  onWatcherError: (e) => app.log.warn({ err: e }, "watcher poll failed"),
  logger: {
    level: "info",
    // Stream tokens travel in the query string: log paths only.
    serializers: { req: (req: { method: string; url: string }) => ({ method: req.method, path: req.url.split("?")[0] }) },
  },
});
warn = (msg, data) => app.log.warn(data ?? {}, msg);

const day = 86_400_000;
const purge = (): void => {
  const removed = store.purgeDemo(Date.now() - config.data.demo_retention_days * day);
  if (removed > 0) app.log.info({ removed }, "purged old demo shops");
};
purge();
setInterval(purge, day).unref();
if (demo) {
  const check = (): void => void demo.keeper.check().catch((e: unknown) => app.log.warn({ err: e }, "demo balance check failed"));
  check();
  setInterval(check, config.demo.balance_check_s * 1000).unref();
}
watcher.start();
app.log.info({ chain: chain.name, simulated: chain.simulated, demo: demo !== null, bot: botToken !== undefined }, "lunas server starting");
await app.listen({ port: config.server.port, host: config.server.host });
