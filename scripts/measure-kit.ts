// Shared setup for the testnet measuring scripts (measure-loop.ts, measure-states.ts): config, secrets, TON Center, the demo
// wallets, an in-process server on a throwaway database, and the block writer for docs/measured.md. Mnemonics stay in this
// process; scripts write only public hashes. Do not run while the hosted server sends from the same demo wallets (seqno race).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../server/src/config.js";
import { openDb } from "../server/src/db/schema.js";
import { Store } from "../server/src/db/store.js";
import { chainFor, demoFor, tonCenter } from "../server/src/demo/setup.js";
import type { DemoPay } from "../server/src/http/demo.js";
import { buildApp } from "../server/src/http/app.js";
import { readSecrets, secretsPath } from "../server/src/secrets.js";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const config = loadConfig(join(root, "config", "lunas.toml"));
export const explorer = config.networks.testnet.explorer.replace(/\/$/, "");
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const secs = (ms: number): string => (ms / 1000).toFixed(1);
export const stamp = (): string => new Date().toISOString().slice(0, 16).replace("T", " ");
export const txLink = (hash: string): string => `[${hash.slice(0, 10)}…](${explorer}/transaction/${hash})`;

/** Nearest-rank percentile. */
export const pct = (xs: number[], p: number): number =>
  [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil((p / 100) * xs.length) - 1)] ?? NaN;

/** TON Center testnet, the chain watcher and both demo wallets; throws when any of them is missing. */
export async function testnet() {
  const secrets = readSecrets(secretsPath(root));
  const api = tonCenter(config, secrets);
  const chain = chainFor(config, api);
  if (chain.simulated) throw new Error("watcher.chain is fake: measuring needs TON Center testnet");
  const demo = await demoFor(config, secrets, api, () => undefined);
  if (!demo) throw new Error("demo wallet mnemonics missing in state/secrets.env (run scripts/demo-wallets.ts init)");
  return { chain, demo };
}

type Testnet = Awaited<ReturnType<typeof testnet>>;

/** The real server routes and watcher on a temporary database; `close` stops everything and deletes the database. */
export async function server(net: Testnet, demoPay: DemoPay | null = null) {
  const dir = mkdtempSync(join(tmpdir(), "lunas-measure-"));
  const store = new Store(openDb(join(dir, "measure.db")));
  const built = await buildApp({ config, store, chain: net.chain, demoAddress: net.demo.merchantAddress, demoPay });
  built.watcher.start();
  let ip = 0;
  return {
    ...built,
    store,
    /** A fresh demo device; each one gets its own documentation-range IP so the per-IP limits never bite. */
    async device() {
      ip += 1;
      const remoteAddress = `203.0.113.${(ip % 250) + 1}`;
      const res = await built.app.inject({ method: "POST", url: "/api/devices", payload: {}, remoteAddress });
      const dev = res.json<{ deviceToken: string; shop: { id: string } }>();
      return { shopId: dev.shop.id, auth: { authorization: `Bearer ${dev.deviceToken}` }, remoteAddress };
    },
    async close() {
      built.watcher.stop();
      await built.app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Replaces (or appends) the block `<!-- id:start … -->…<!-- id:end -->` in docs/measured.md. */
export function writeBlock(id: string, lines: readonly string[]): void {
  const file = join(root, "docs", "measured.md");
  let doc: string;
  try {
    doc = readFileSync(file, "utf8");
  } catch {
    doc = "# Measured\n\nEvery number in the README, video and description comes from this file. Each block is written by the script named in it.\n\n";
  }
  const block = lines.join("\n");
  const re = new RegExp(`<!-- ${id}:start[\\s\\S]*?<!-- ${id}:end -->`);
  writeFileSync(file, re.test(doc) ? doc.replace(re, block) : `${doc.trimEnd()}\n\n${block}\n`);
}
