// State matrix on real TON testnet (PRAHANTAR J5, PRD §4.7): what the real matcher does with an exact payment, a short payment
// topped up, a wrong code, a payment after the charge expired, and the same charge paid twice. The customer demo wallet signs each
// transfer itself (amount and comment chosen here), the in-process server watches TON Center, and every outcome is read back from
// the server's own payments table. Results replace the `states` block in docs/measured.md; only public hashes are written.
//   npx tsx scripts/measure-states.ts
import { CODE_ALPHABET, gramToNano, nanoToGram } from "../packages/shared/src/index.js";
import { config, server, sleep, stamp, testnet, txLink, writeBlock } from "./measure-kit.js";

const WAIT_MS = 90_000;
const net = await testnet();
const { demo } = net;
const amount = gramToNano(config.demo.shop.presets[0]?.amount ?? config.demo.min_amount);
const before = await demo.keeper.check();

interface Seen { hash: string; kind: string }
interface Row { name: string; expected: string; observed: string; paidEvents: number; pass: boolean; txs: string[] }

const srv = await server(net);
const rows: Row[] = [];

/** Payments the server recorded for this comment, oldest first. */
const recorded = (comment: string): Seen[] =>
  srv.store.db.prepare(`SELECT hash, kind FROM payments WHERE comment = ? ORDER BY at, recorded_at`).all(comment) as Seen[];

async function until<T>(what: string, probe: () => T | null): Promise<T> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const v = probe();
    if (v !== null) return v;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(500);
  }
}

const payments = (comment: string, n: number) => until(`${n} payment(s) with ${comment}`, () => {
  const r = recorded(comment);
  return r.length >= n ? r : null;
});

/** A fresh demo device with one open charge; counts the `paid` events the lens would receive. */
async function opened(amountNano = amount) {
  const dev = await srv.device();
  let paidEvents = 0;
  srv.bus.subscribe(dev.shopId, (e) => {
    if (e.kind === "paid") paidEvents += 1;
  });
  const res = await srv.app.inject({ method: "POST", url: "/api/charges", headers: dev.auth, payload: { amountNano: amountNano.toString() } });
  const c = res.json<{ id: string; code: string }>();
  return { ...dev, ...c, paid: () => paidEvents, status: () => srv.store.charge(c.id)?.status ?? "missing" };
}

const send = (code: string, nano: bigint) => demo.customer.send(demo.merchantAddress, nano, code);

function row(name: string, expected: string, seen: Seen[], paidEvents: number, wantPaid: number, status: string): void {
  const observed = `${seen.map((p) => p.kind).join(" → ")} · charge ${status}`;
  rows.push({ name, expected, observed, paidEvents, pass: observed === expected && paidEvents === wantPaid, txs: seen.map((p) => p.hash) });
  console.info(`${name}: ${observed} · PAID events ${paidEvents}`);
}

try {
  // Opened first: it has to sit through the whole time to live plus the settle grace before it can be paid late.
  const late = await opened();

  const exact = await opened();
  await send(exact.code, amount);
  row("Exact amount", "paid · charge paid", await payments(exact.code, 1), exact.paid(), 1, exact.status());

  const short = await opened();
  const half = amount / 2n;
  await send(short.code, half);
  const first = await payments(short.code, 1);
  const midStatus = short.status();
  await send(short.code, amount - half);
  const both = await payments(short.code, 2);
  row(`Short (${nanoToGram(half)}), then the rest`, "short → paid · charge paid", both, short.paid(), 1, short.status());
  const last = rows.at(-1);
  if (last && (first[0]?.kind !== "short" || midStatus !== "open")) last.pass = false;

  const wrong = await opened();
  const other = [...CODE_ALPHABET].find((ch) => ch !== wrong.code[0]) + wrong.code.slice(1);
  await send(other, amount);
  row(`Wrong code (\`${other}\` for \`${wrong.code}\`)`, "received · charge open", await payments(other, 1), wrong.paid(), 0, wrong.status());
  await srv.app.inject({ method: "POST", url: `/api/charges/${wrong.id}/cancel`, headers: wrong.auth });

  const twice = await opened();
  await send(twice.code, amount);
  await payments(twice.code, 1);
  await send(twice.code, amount);
  row("Paid twice", "paid → late · charge paid", await payments(twice.code, 2), twice.paid(), 1, twice.status());

  const closeBy = (config.charge.ttl_s + config.charge.settle_grace_s) * 1000 + 30_000;
  const deadline = Date.now() + closeBy;
  while (late.status() === "open" && Date.now() < deadline) await sleep(1000);
  await send(late.code, amount);
  row(`After the charge expired (${config.charge.ttl_s} s + ${config.charge.settle_grace_s} s grace)`, "late · charge expired",
    await payments(late.code, 1), late.paid(), 0, late.status());
} finally {
  await srv.close();
}

const after = await demo.keeper.check();
const passed = rows.filter((r) => r.pass).length;
writeBlock("states", [
  "<!-- states:start (generated by scripts/measure-states.ts; do not edit by hand) -->",
  "## Payment states on TON testnet",
  "",
  `Measured ${stamp()} UTC · signer \`demo\` (customer demo wallet, v5r1) paying ${nanoToGram(amount)} test GRAM charges to the demo shop. ` +
    "Each transfer is real and final on testnet; the result is what the server's matcher recorded for it (PRD §4.7). " +
    "`short` keeps the charge open and shows the rest due; `received` and `late` are reported, never PAID.",
  "",
  `${passed}/${rows.length} cases behaved as specified.`,
  "",
  "| Case | Expected | Recorded | PAID shown | Transactions |",
  "|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.name} | ${r.expected} | ${r.pass ? "" : "✗ "}${r.observed} | ${r.paidEvents} | ${r.txs.map(txLink).join(" · ")} |`),
  "<!-- states:end -->",
]);
console.info(`states: ${passed}/${rows.length} as specified → docs/measured.md`);
console.info(`customer ${nanoToGram(before.customerNano)} → ${nanoToGram(after.customerNano)} · merchant ${nanoToGram(after.merchantNano)} test GRAM`);
