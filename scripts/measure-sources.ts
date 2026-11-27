// Second chain source, measured before choosing one (PRAHANTAR J12 (c), ADR-0036). Reads, on TON testnet and without API keys:
//   - TON Center v3 index head (`/api/v3/masterchainInfo` last.gen_utime): what the watcher reads today;
//   - TON Center v2 (liteserver, no indexer): `/api/v2/getMasterchainInfo` seqno, then `getBlockHeader` gen_utime;
//   - tonapi testnet (`/v2/blockchain/masterchain-head` gen_utime): a second provider with its own indexer.
// Each reading = seconds the source trails this machine's clock, plus the request time. Then one burst per host shows the rate
// limit without a key, and the newest transfer into the demo merchant wallet is read from all three sources so their shapes
// (hash, comment, aborted, time) can be compared. Only public data is printed. Fixtures for the adapter test are written when
// LUNAS_SOURCES_FIXTURES is set to a folder.
//   npx tsx scripts/measure-sources.ts [rounds=12] [merchant raw address]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const rounds = Number(process.argv[2] ?? 12);
const merchant = process.argv[3] ?? "0:2022D81DDCC988A0903D90514288DF80A51D092175B96476A5942CB7CB6A5329";
const TC = "https://testnet.toncenter.com/api";
const TA = "https://testnet.tonapi.io/v2";
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<{ status: number; body: unknown; ms: number }> {
  const t0 = performance.now();
  const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  const body: unknown = await res.json().catch(() => null);
  return { status: res.status, body, ms: Math.round(performance.now() - t0) };
}

type Reading = { lagS: number | null; ms: number; status: number };
const lagOf = (genUtime: unknown): number | null => (genUtime === undefined ? null : Math.round(Date.now() / 1000 - Number(genUtime)));
const pick = (o: unknown, ...path: string[]): unknown => path.reduce<unknown>((v, k) => (v as Record<string, unknown> | null)?.[k], o);

async function v3(): Promise<Reading> {
  const r = await get(`${TC}/v3/masterchainInfo`);
  return { lagS: lagOf(pick(r.body, "last", "gen_utime")), ms: r.ms, status: r.status };
}
async function v2(): Promise<Reading> {
  const info = await get(`${TC}/v2/getMasterchainInfo`);
  const last = pick(info.body, "result", "last") as Record<string, unknown> | undefined;
  if (!last) return { lagS: null, ms: info.ms, status: info.status };
  await sleep(1100); // one request per second without a key
  const q = new URLSearchParams({ workchain: String(last["workchain"]), shard: String(last["shard"]), seqno: String(last["seqno"]) });
  const head = await get(`${TC}/v2/getBlockHeader?${q.toString()}`);
  return { lagS: lagOf(pick(head.body, "result", "gen_utime")), ms: info.ms + head.ms, status: head.status };
}
async function tonapi(): Promise<Reading> {
  const r = await get(`${TA}/blockchain/masterchain-head`);
  return { lagS: lagOf(pick(r.body, "gen_utime")), ms: r.ms, status: r.status };
}

const stats = (xs: number[]): string => {
  if (xs.length === 0) return "no reading";
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number): number => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  return `min ${s[0]} · p50 ${q(0.5)} · p90 ${q(0.9)} · max ${s[s.length - 1]}`;
};

const rows: Record<string, Reading[]> = { v3: [], v2: [], tonapi: [] };
for (let i = 0; i < rounds; i += 1) {
  rows["v3"]?.push(await v3());
  await sleep(1100);
  rows["v2"]?.push(await v2());
  rows["tonapi"]?.push(await tonapi());
  await sleep(1100);
}

async function burst(url: string, n: number): Promise<string> {
  const codes = await Promise.all(Array.from({ length: n }, () => get(url).then((r) => r.status).catch(() => 0)));
  await sleep(3000);
  return codes.join(" ");
}
const bursts = {
  toncenter: await burst(`${TC}/v3/masterchainInfo`, 4),
  tonapi: await burst(`${TA}/blockchain/masterchain-head`, 4),
};

// Newest transfer into the merchant wallet, from each source.
const v3tx = await get(`${TC}/v3/transactions?account=${merchant}&limit=1&sort=desc`);
await sleep(1100);
const v2tx = await get(`${TC}/v2/getTransactions?address=${merchant}&limit=1&archival=true`);
const tatx = await get(`${TA}/blockchain/accounts/${merchant}/transactions?limit=1`);
const v3t = (pick(v3tx.body, "transactions") as unknown[] | undefined)?.[0];
const v2t = (pick(v2tx.body, "result") as unknown[] | undefined)?.[0];
const tat = (pick(tatx.body, "transactions") as unknown[] | undefined)?.[0];
const hex = (b64: unknown): string => (typeof b64 === "string" ? Buffer.from(b64, "base64").toString("hex") : "?");

console.info(`TON testnet sources, ${rounds} readings each, ${new Date().toISOString()}`);
console.info("| Source | Readings | Lag behind clock (s) | Request time (ms) | Non-200 |");
console.info("| --- | ---: | --- | --- | ---: |");
for (const [name, rs] of Object.entries(rows)) {
  const lags = rs.flatMap((r) => (r.lagS === null ? [] : [r.lagS]));
  console.info(`| ${name} | ${rs.length} | ${stats(lags)} | ${stats(rs.map((r) => r.ms))} | ${rs.filter((r) => r.status !== 200).length} |`);
}
console.info(`\n4 requests at once, HTTP codes: toncenter ${bursts.toncenter} · tonapi ${bursts.tonapi}`);
console.info("\nNewest transaction of the demo merchant wallet:");
console.info(`- v3     hash ${hex(pick(v3t, "hash"))} now ${String(pick(v3t, "now"))} aborted ${String(pick(v3t, "description", "aborted"))} comment ${JSON.stringify(pick(v3t, "in_msg", "message_content", "decoded", "comment"))}`);
console.info(`- v2     hash ${hex(pick(v2t, "transaction_id", "hash"))} utime ${String(pick(v2t, "utime"))} aborted (in the transaction BoC, field "data") comment ${JSON.stringify(pick(v2t, "in_msg", "message"))}`);
console.info(`- tonapi hash ${String(pick(tat, "hash"))} utime ${String(pick(tat, "utime"))} aborted ${String(pick(tat, "aborted"))} comment ${JSON.stringify(pick(tat, "in_msg", "decoded_body", "text"))}`);

const dir = process.env["LUNAS_SOURCES_FIXTURES"];
if (dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "v2-transactions.json"), `${JSON.stringify(v2tx.body, null, 2)}\n`);
  writeFileSync(join(dir, "v3-transactions.json"), `${JSON.stringify(v3tx.body, null, 2)}\n`);
  console.info(`\nfixtures written to ${dir}`);
}
