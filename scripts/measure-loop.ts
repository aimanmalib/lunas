// H2 (PRD §2): the core loop on real TON testnet. For each run: a fresh demo device and charge, the customer demo wallet pays it
// with a signed testnet transfer, and we time from the moment TON Center accepted the broadcast to the `paid` event the lens app
// renders. Results replace the H2 block in docs/measured.md. Mnemonics stay in this process; only public hashes are written.
//   npx tsx scripts/measure-loop.ts [runs=10]
// Do not run while the hosted server uses the same demo wallets: both would race for the wallet seqno.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gramToNano, nanoToGram } from "../packages/shared/src/index.js";
import { loadConfig } from "../server/src/config.js";
import { openDb } from "../server/src/db/schema.js";
import { Store } from "../server/src/db/store.js";
import { chainFor, demoFor, tonCenter } from "../server/src/demo/setup.js";
import { buildApp } from "../server/src/http/app.js";
import { readSecrets, secretsPath } from "../server/src/secrets.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const runs = Number(process.argv[2] ?? "10");
const TIMEOUT_MS = 60_000;
const config = loadConfig(join(root, "config", "lunas.toml"));
const secrets = readSecrets(secretsPath(root));
const api = tonCenter(config, secrets);
const chain = chainFor(config, api);
if (chain.simulated) throw new Error("watcher.chain is fake: H2 needs TON Center testnet");
const demo = await demoFor(config, secrets, api, () => undefined);
if (!demo) throw new Error("demo wallet mnemonics missing in state/secrets.env (run scripts/demo-wallets.ts init)");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let sentAt = 0;
const dir = mkdtempSync(join(tmpdir(), "lunas-h2-"));
interface Run { ok: boolean; ms: number | null; tx: string | null; note: string }
const results: Run[] = [];

try {
  const before = await demo.keeper.check();
  console.info(`customer ${nanoToGram(before.customerNano)} · merchant ${nanoToGram(before.merchantNano)} test GRAM (swept ${nanoToGram(before.swept)})`);
  const { app, bus, watcher } = await buildApp({
    config,
    store: new Store(openDb(join(dir, "h2.db"))),
    chain,
    demoAddress: demo.merchantAddress,
    demoPay: {
      pay: async (to, amount, code) => {
        const hash = await demo.pay.pay(to, amount, code);
        sentAt = performance.now();
        return hash;
      },
      low: () => false,
    },
  });
  watcher.start();
  const amount = gramToNano(config.demo.shop.presets[0]?.amount ?? config.demo.min_amount);

  for (let i = 0; i < runs; i += 1) {
    const ip = `203.0.113.${(i % 250) + 1}`;
    const dev = (await app.inject({ method: "POST", url: "/api/devices", payload: {}, remoteAddress: ip })).json<{ deviceToken: string; shop: { id: string } }>();
    const auth = { authorization: `Bearer ${dev.deviceToken}` };
    const paid = new Promise<{ at: number; tx: string }>((resolve) => {
      const off = bus.subscribe(dev.shop.id, (e) => {
        if (e.kind !== "paid") return;
        off();
        resolve({ at: performance.now(), tx: (e.data as { payment: { hash: string } }).payment.hash });
      });
    });
    await app.inject({ method: "POST", url: "/api/charges", headers: auth, payload: { amountNano: amount.toString() } });
    let res = await app.inject({ method: "POST", url: "/api/demo/pay", payload: { shopId: dev.shop.id }, remoteAddress: ip });
    for (let tries = 0; res.statusCode === 429 && tries < 20; tries += 1) {
      await sleep(5000); // demo.pays_per_minute_global
      res = await app.inject({ method: "POST", url: "/api/demo/pay", payload: { shopId: dev.shop.id }, remoteAddress: ip });
    }
    if (res.statusCode !== 202) {
      results.push({ ok: false, ms: null, tx: null, note: `demo pay HTTP ${res.statusCode}` });
      console.info(`#${i + 1} FAIL demo pay HTTP ${res.statusCode}`);
      continue;
    }
    const start = sentAt;
    const r = await Promise.race([paid, sleep(TIMEOUT_MS).then(() => null)]);
    if (!r) {
      results.push({ ok: false, ms: null, tx: null, note: `no PAID within ${TIMEOUT_MS / 1000} s` });
      console.info(`#${i + 1} FAIL timeout`);
      continue;
    }
    const ms = Math.round(r.at - start);
    results.push({ ok: true, ms, tx: r.tx, note: "" });
    console.info(`#${i + 1} PAID ${(ms / 1000).toFixed(1)} s ${r.tx.slice(0, 12)}…`);
  }
  watcher.stop();
  await app.close();
} finally {
  rmSync(dir, { recursive: true, force: true });
}

/** Nearest-rank percentile. */
const pct = (xs: number[], p: number): number => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil((p / 100) * xs.length) - 1)] ?? NaN;
const ok = results.filter((r) => r.ok);
const times = ok.map((r) => r.ms ?? 0);
const s = (ms: number) => (ms / 1000).toFixed(1);
const explorer = config.networks.testnet.explorer.replace(/\/$/, "");
const block = [
  "<!-- H2:start (generated by scripts/measure-loop.ts; do not edit by hand) -->",
  "## H2: core loop on TON testnet",
  "",
  `Measured ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · signer \`demo\` (server-side customer demo wallet, v5r1) · ` +
    `TON Center v3 without an API key (${config.watcher.rps_without_key} request/s budget, poll ${config.watcher.poll_ms} ms).`,
  "Time = from TON Center accepting the signed transfer to the `paid` event the lens app renders. The on-lens frame is timed in the simulator separately.",
  "",
  `| Runs | PAID | p50 | p90 | min | max | Threshold |`,
  `|---|---|---|---|---|---|---|`,
  `| ${results.length} | ${ok.length}/${results.length} | ${s(pct(times, 50))} s | ${s(pct(times, 90))} s | ${s(Math.min(...times))} s | ${s(Math.max(...times))} s | ≥ 29/30, p50 ≤ 8 s, p90 ≤ 15 s (PRD H2, n = 30 in the final run) |`,
  "",
  "| # | Result | Seconds | Transaction |",
  "|---|---|---|---|",
  ...results.map((r, i) =>
    `| ${i + 1} | ${r.ok ? "PAID" : "FAIL"} | ${r.ms === null ? "–" : s(r.ms)} | ${r.tx ? `[${r.tx.slice(0, 10)}…](${explorer}/transaction/${r.tx})` : r.note} |`,
  ),
  "<!-- H2:end -->",
].join("\n");

const file = join(root, "docs", "measured.md");
let doc: string;
try {
  doc = readFileSync(file, "utf8");
} catch {
  doc = "# Measured\n\nEvery number in the README, video and description comes from this file. Each block is written by the script named in it.\n\n";
}
const re = /<!-- H2:start[\s\S]*?<!-- H2:end -->/;
writeFileSync(file, re.test(doc) ? doc.replace(re, block) : `${doc.trimEnd()}\n\n${block}\n`);
console.info(`H2: ${ok.length}/${results.length} PAID · p50 ${s(pct(times, 50))} s · p90 ${s(pct(times, 90))} s → docs/measured.md`);
