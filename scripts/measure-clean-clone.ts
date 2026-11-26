// H8 (PRD §2): `demo/run.sh` from a fresh clone, Docker only, up in at most five minutes, twice.
//   npx tsx scripts/measure-clean-clone.ts [runs=2] [--write]      clones the committed HEAD, never the working tree
// Each run: new clone in a temporary folder, the local demo image removed first, `demo/run.sh`, then the checks a visitor would
// make (pages answer, one charge armed and paid by the demo customer on the fake chain, labelled SIMULATED), then
// `demo/run.sh stop`. LUNAS_DOCKER_BUILD is passed through, so the block names the builder that was used.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeBlock } from "./measured-block.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const runs = Number(args.find((a) => /^\d+$/.test(a)) ?? 2);
const LIMIT_S = 300;
// One port per run: fetch keeps sockets alive, and a socket to the previous run's (stopped) container would fail the next run.
const basePort = Number(process.env["LUNAS_DEMO_PORT"] ?? "18797");
let origin = "";
const builder = process.env["LUNAS_DOCKER_BUILD"] ?? "docker build";
const head = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.trim();
const PAGES = ["/", "/ms/", "/g2/", "/preview/", "/privacy", "/terms"];

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function json(path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const r = await fetch(`${origin}${path}`, { ...init, headers: { "content-type": "application/json", ...init.headers } });
  if (!r.ok) throw new Error(`${init.method ?? "GET"} ${path}: HTTP ${r.status}`);
  return (await r.json()) as Record<string, unknown>;
}

/** What a visitor of the local demo does; throws on the first thing that does not work. */
async function visit(): Promise<void> {
  const health = await json("/api/health");
  if (health["simulated"] !== true) throw new Error("health: the local demo must run on the fake chain");
  for (const p of PAGES) {
    const r = await fetch(`${origin}${p}`);
    if (r.status !== 200) throw new Error(`GET ${p}: HTTP ${r.status}`);
  }
  const device = await json("/api/devices", { method: "POST", body: JSON.stringify({ locale: "en" }) });
  const shop = device["shop"] as { id: string };
  if ((await fetch(`${origin}/p/${shop.id}`)).status !== 200) throw new Error("pay page did not answer");
  const auth = { authorization: `Bearer ${String(device["deviceToken"])}` };
  const state = await json("/api/state", { headers: auth });
  const preset = (state["presets"] as { amountNano: string }[])[0];
  if (!preset) throw new Error("demo shop has no preset");
  await json("/api/charges", { method: "POST", headers: auth, body: JSON.stringify({ amountNano: preset.amountNano }) });
  await json("/api/demo/pay", { method: "POST", body: JSON.stringify({ shopId: shop.id }) });
  for (let i = 0; i < 60; i += 1) {
    const s = await json("/api/state", { headers: auth });
    const paid = s["lastPaid"] as { simulated?: boolean } | null;
    if (paid) {
      if (paid.simulated !== true) throw new Error("a fake-chain payment was not labelled simulated");
      return;
    }
    await sleep(500);
  }
  throw new Error("the demo payment never reached PAID");
}

const results: { ok: boolean; seconds: number; error?: string }[] = [];
for (let i = 1; i <= runs; i += 1) {
  const work = mkdtempSync(join(tmpdir(), "lunas-h8-"));
  const clone = join(work, "lunas");
  const port = String(basePort + i - 1);
  origin = `http://localhost:${port}`;
  const env = { ...process.env, LUNAS_DEMO_PORT: port, LUNAS_DEMO_NAME: "lunas-demo-h8" };
  try {
    spawnSync("docker", ["image", "rm", "-f", "lunas-demo:local"], { stdio: "ignore" });
    const t0 = Date.now();
    const cl = spawnSync("git", ["clone", "--quiet", "--no-hardlinks", root, clone], { encoding: "utf8" });
    if (cl.status !== 0) throw new Error(`git clone: ${cl.stderr.trim()}`);
    const run = spawnSync("bash", ["demo/run.sh"], { cwd: clone, env, encoding: "utf8" });
    const seconds = (Date.now() - t0) / 1000;
    if (run.status !== 0) throw new Error(`demo/run.sh exit ${run.status}: ${`${run.stdout}${run.stderr}`.trim().split("\n").slice(-8).join(" | ")}`);
    await visit();
    results.push({ ok: seconds <= LIMIT_S, seconds });
  } catch (e) {
    const err = e as Error & { cause?: { code?: string; message?: string } };
    results.push({ ok: false, seconds: NaN, error: `${err.message}${err.cause ? ` (${err.cause.code ?? err.cause.message ?? ""})` : ""}` });
  } finally {
    spawnSync("bash", ["demo/run.sh", "stop"], { cwd: clone, env, stdio: "ignore" });
    rmSync(work, { recursive: true, force: true });
  }
  const r = results[results.length - 1];
  console.info(`run ${i}: ${r?.ok ? "PASS" : "FAIL"} (${r?.seconds.toFixed(0)} s)${r?.error ? ` ${r.error}` : ""}`);
}
spawnSync("docker", ["image", "rm", "-f", "lunas-demo:local"], { stdio: "ignore" });
const passed = results.filter((r) => r.ok).length;
console.info(`H8: ${passed}/${runs}`);

if (args.includes("--write")) {
  writeBlock("H8", [
    "<!-- H8:start (generated by scripts/measure-clean-clone.ts; do not edit by hand) -->",
    "## H8: `demo/run.sh` from a fresh clone",
    "",
    `Measured ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · commit \`${head}\` · each run = a new \`git clone\`, the local image removed, \`demo/run.sh\` (image built with ${builder === "docker build" ? "`docker build`" : "a remote Docker builder and its layer cache, so a first build on a laptop takes longer"}).`,
    `Pass = up within ${LIMIT_S / 60} minutes, ${PAGES.map((p) => `\`${p}\``).join(", ")} and the pay page answer 200, and one charge armed through the API is paid by the demo customer on the offline fake chain and comes back labelled simulated.`,
    "",
    "| Runs | Passed | Seconds from clone to running |",
    "|---|---|---|",
    `| ${runs} | ${passed} | ${results.map((r) => (Number.isNaN(r.seconds) ? "failed" : r.seconds.toFixed(0))).join(" · ")} |`,
    "<!-- H8:end -->",
  ]);
}
process.exit(passed === runs ? 0 : 1);
