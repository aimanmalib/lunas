// Lens footage for the demo video (P4c), recorded from the Even Hub simulator. Run through scripts/video-shots.sh, which builds
// apps/g2 against this server and starts the simulator. The server runs in this process on the fake chain so the script can send
// the exact transfers each scene needs (a short payment, a late one); nothing touches a real network.
// Frames are polled from the simulator's /screenshot/glasses and written with their capture time to <out>/<scene>/NNNN.png +
// <out>/<scene>/frames.json, which scripts/video-shots.sh turns into clips. The script never shows a PAID frame from the fake chain:
// those carry the SIMULATED label and are not used in the video (the PAID frame in the video comes from docs/screens, TON testnet).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import { FAKE_DEMO_ADDRESS } from "../server/src/demo/setup.js";
import { withEnv } from "../server/src/config.js";
import { FakeChain, Store, buildApp, loadConfig, openDb } from "../server/src/index.js";
import { consoleEntries, frame, input, simApi, waitFor } from "../tests/sim/automation.js";

const root = resolve(import.meta.dirname, "..");
const out = resolve(process.env["LUNAS_VIDEO_SHOTS"] ?? join(root, "video/work/lens"));
const api = simApi();
const base = withEnv(loadConfig(join(root, "config/lunas.toml")), process.env);
// Every value comes from config/lunas.toml (the real charge life, so the countdown reads as it does in use); only the chain is fake.
const config = { ...base, watcher: { ...base.watcher, chain: "fake" as const } };
const work = mkdtempSync(join(tmpdir(), "lunas-video-"));
const store = new Store(openDb(join(work, "lunas.db")));
const chain = new FakeChain();
const locales = { en: JSON.parse(readFileSync(join(root, "locales/en.json"), "utf8")) as Record<string, string> };
const { app, watcher } = await buildApp({
  config,
  store,
  chain,
  demoAddress: FAKE_DEMO_ADDRESS,
  // The lens asks the demo customer to pay by itself after a pause; here it sends nothing, so only this script pays.
  demoPay: { pay: () => Promise.resolve("video-none"), low: () => false },
  pages: { web: join(root, "apps/web/dist"), g2: join(root, "apps/g2/dist"), appName: locales.en["app.name"] ?? "" },
  logger: false,
});
watcher.start();
await app.listen({ port: config.server.port, host: config.server.host });

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const screen = async (name: string, timeoutMs: number): Promise<void> => {
  const before = (await consoleEntries(api)).filter((e) => e.message === `[lunas] screen=${name}`).length;
  await waitFor(async () => ((await consoleEntries(api)).filter((e) => e.message === `[lunas] screen=${name}`).length > before ? true : undefined), timeoutMs, 50);
};

/** Records frames until `act` resolves, then `tailMs` more. */
async function record(scene: string, act: () => Promise<void>, tailMs: number): Promise<void> {
  const dir = join(out, scene);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const frames: { file: string; t: number }[] = [];
  const t0 = Date.now();
  let stop = false;
  const loop = (async () => {
    while (!stop) {
      const png = await frame(api);
      const file = `${String(frames.length).padStart(4, "0")}.png`;
      writeFileSync(join(dir, file), PNG.sync.write(png));
      frames.push({ file, t: (Date.now() - t0) / 1000 });
      await sleep(60);
    }
  })();
  await act();
  await sleep(tailMs);
  stop = true;
  await loop;
  writeFileSync(join(dir, "frames.json"), JSON.stringify({ scene, frames }, null, 1) + "\n");
  console.info(`video-shots: ${scene} ${frames.length} frames, ${frames.at(-1)?.t.toFixed(1)} s`);
}

function openCharge(): { code: string; amountNano: bigint; address: string; expiresAt: number } {
  const shop = store.shopsAt(FAKE_DEMO_ADDRESS, "testnet").at(-1);
  const c = shop ? store.openCharge(shop.id) : null;
  if (!shop || !c) throw new Error("no open charge");
  return { code: c.code, amountNano: c.amountNano, address: shop.address, expiresAt: c.expiresAt };
}
const customer = `0:${"c5".repeat(32)}`;
const pay = (to: string, amountNano: bigint, code: string): string => chain.send({ to, amountNano, comment: code, from: customer });

try {
  // The simulator starts after this server answers (scripts/video-shots.sh); wait for it, then for the first READY.
  const ok = (): Promise<true | undefined> => fetch(`${api}/ping`).then((r) => (r.ok ? true : undefined), () => undefined);
  await waitFor(ok, 120_000, 500);
  await waitFor(
    async () => ((await consoleEntries(api)).some((e) => e.message === "[lunas] screen=READY") ? true : undefined),
    30_000,
    100,
  );
  await sleep(800);

  // Two taps: READY → PICK (last item preselected) → WAITING with code and countdown.
  await record("taps", async () => {
    await sleep(1800);
    const pick = screen("PICK", 5_000);
    await input(api, "click");
    await pick;
    await sleep(2200);
    const waiting = screen("WAITING", 5_000);
    await input(api, "click");
    await waiting;
  }, 4500);

  // Too little: half the amount arrives, the lens says SHORT and asks for the rest; the charge stays open.
  await record("short", async () => {
    await sleep(1000);
    const c = openCharge();
    const short = screen("SHORT", 10_000);
    pay(c.address, c.amountNano / 2n, c.code);
    await short;
  }, 4000);
  const cancel = screen("CANCEL", 3_000);
  await input(api, "double_click");
  await cancel;
  const ready = screen("READY", 3_000);
  await input(api, "click");
  await ready;
  await sleep(600);

  // Late: a new charge runs out (NO PAYMENT), then the money arrives with its code. Reported as RECEIVED, never PAID.
  await input(api, "click");
  await screen("PICK", 5_000);
  const armed = screen("WAITING", 5_000);
  await input(api, "click");
  await armed;
  const late = openCharge();
  // Recording starts a few seconds before the charge closes (expiry + settle grace), not for its whole life.
  const closesAt = late.expiresAt + config.charge.settle_grace_s * 1000;
  await sleep(Math.max(0, closesAt - Date.now() - 4000));
  await record("late", async () => {
    await screen("EXPIRED", 30_000);
    await sleep(2500);
    const received = screen("RECEIVED", 15_000);
    pay(late.address, late.amountNano, late.code);
    await received;
  }, 4000);

  // NO CONNECTION: the server goes away; the lens says so instead of keeping a stale screen.
  await input(api, "click").catch(() => undefined);
  await sleep(1500);
  await record("offline", async () => {
    await sleep(1000);
    const offline = screen("OFFLINE", 30_000);
    watcher.stop();
    app.server.closeAllConnections();
    await app.close();
    await offline;
  }, 3000);
} finally {
  watcher.stop();
  app.server.closeAllConnections();
  await app.close().catch(() => undefined);
  rmSync(work, { recursive: true, force: true });
}
