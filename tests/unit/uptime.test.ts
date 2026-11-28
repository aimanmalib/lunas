// deploy/uptime.sh against a local stub server: warns once after two failures, stays quiet while up, reports recovery.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import type { ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../../deploy/uptime.sh", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "lunas-uptime-"));
const log = join(dir, "notify.log");
const notify = join(dir, "notify.sh");
writeFileSync(notify, `#!/bin/sh\nprintf '%s|%s\\n' "$2" "$1" >> "${log}"\n`);
chmodSync(notify, 0o755);
let mode: "ok" | "offline" | "down" = "ok";
let lagS = 1;
let pay: "fast" | "never" = "fast";
// Demo-pay cap the stub answers with: "shop" = the loop's own shop is at its daily cap for the next shopCapLeft pays
// (a new device = a new shop), "ip" = every pay from this address is capped.
let capped: "none" | "shop" | "ip" = "none";
let shopCapLeft = 0;
let devices = 0;
const hits: string[] = [];
let paid = false;
const json = (res: ServerResponse, code: number, body: unknown) => void res.writeHead(code).end(JSON.stringify(body));
// Stub of the server: the routes the script reads, with the response shapes of server/src/http (compact JSON, as Fastify sends).
const server = createServer((req, res) => {
  hits.push(`${req.method ?? ""} ${req.url ?? ""}`);
  if (mode === "down") return void res.writeHead(502).end();
  if (req.url === "/api/health") return json(res, 200, { ok: true, chain: "toncenter", online: mode === "ok", index_lag_s: lagS, lagging: lagS > 15 });
  if (req.url === "/api/devices") {
    devices += 1;
    const n = capped === "none" ? 1 : devices;
    return json(res, 201, { deviceToken: `tok-${n}`, streamToken: "st-1", shop: { id: `shop-${n}`, name: "x" } });
  }
  if (req.url === "/api/charges") {
    if (!/^Bearer tok-\d+$/.test(req.headers.authorization ?? "")) return json(res, 401, { error: "unauthorized" });
    paid = false;
    return json(res, 201, { id: "ch-1", code: "AB12", status: "open" });
  }
  if (req.url === "/api/demo/pay") {
    if (capped === "ip") return json(res, 429, { error: "rate_limited", limit: "ip" });
    if (capped === "shop" && shopCapLeft > 0) {
      shopCapLeft -= 1;
      return json(res, 429, { error: "rate_limited", limit: "shop" });
    }
    paid = pay === "fast";
    return json(res, 202, { messageHash: "h", code: "AB12" });
  }
  if (req.url === "/api/state") return json(res, 200, { shop: { id: "shop-1" }, charge: { id: "ch-1", code: "AB12", status: paid ? "paid" : "open" } });
  res.writeHead(200).end("<!doctype html>");
});
// Config with the repo's [uptime] keys (shape check) but values small enough for a test: a pay loop on every run.
const conf = join(dir, "lunas.toml");
const real = readFileSync(fileURLToPath(new URL("../../config/lunas.toml", import.meta.url)), "utf8");
for (const k of ["lag_warn_s", "pay_every_s", "pay_warn_s", "pay_wait_s", "device_max_age_s"]) {
  if (!new RegExp(`^${k} = \\d+`, "m").test(real)) throw new Error(`config/lunas.toml [uptime] has no ${k}`);
}
writeFileSync(
  conf,
  real
    .replace(/^pay_every_s = \d+/m, "pay_every_s = 0")
    .replace(/^pay_wait_s = \d+/m, "pay_wait_s = 3")
    .replace(/^lag_warn_s = \d+/m, "lag_warn_s = 30")
    .replace(/^pay_warn_s = \d+/m, "pay_warn_s = 30"),
);
let url = "";
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});
// Plain env: the script must run under cron's PATH. GIT_* never matter here, but strip them anyway (house rule).
const exec = promisify(execFile);
// Async: a sync exec would block this process, and with it the stub server the script is calling.
const run = async (config = conf): Promise<string> => {
  const env: Record<string, string> = { PATH: "/usr/bin:/bin", HOME: dir, UPTIME_URL: url, UPTIME_STATE: join(dir, "state"), UPTIME_NOTIFY: notify, UPTIME_CTR: "lunas-uptime-test-none", UPTIME_TAMAT_S: "5", UPTIME_CONFIG: config, UPTIME_POLL_S: "0.2" };
  await exec("bash", [script], { env });
  return readFileSync(join(dir, "state"), "utf8").trim();
};
const sent = (): string[] => {
  try {
    return readFileSync(log, "utf8").trim().split("\n").filter(Boolean);
  } catch {
    return [];
  }
};

describe("deploy/uptime.sh", () => {
  it("is quiet while up, warns once after two failures, then reports recovery as info", async () => {
    expect(await run()).toBe("up 0");
    mode = "down";
    expect(await run()).toBe("up 1");
    expect(sent()).toHaveLength(0);
    expect(await run()).toBe("down 2");
    expect(await run()).toBe("down 3");
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatch(/^warn\|.*\/api\/health=502/);
    mode = "ok";
    expect(await run()).toBe("up 0");
    expect(sent()[1]).toMatch(/^info\|.*PULIH/);
  });

  it("names a watcher outage separately from a site outage", async () => {
    mode = "offline";
    await run();
    await run();
    expect(sent().at(-1)).toMatch(/^warn\|.*pemerhati-testnet=luar-talian.*TON Center/);
    mode = "ok";
    await run();
  });

  it("warns on a late chain index above lag_warn_s after two runs, and reports recovery", async () => {
    const before = sent().length;
    lagS = 45;
    await run();
    expect(sent()).toHaveLength(before);
    await run();
    expect(sent().at(-1)).toMatch(/^warn\|.*lewat 45 s/);
    expect(readFileSync(join(dir, "state.lag"), "utf8").trim()).toBe("down 2");
    lagS = 2;
    await run();
    expect(sent().at(-1)).toMatch(/^info\|.*kembali semasa/);
    expect(sent()).toHaveLength(before + 2);
  });

  it("runs a real pay loop on its own demo device: quiet when PAID, warns after two loops without PAID", async () => {
    const before = sent().length;
    hits.length = 0;
    await run();
    expect(hits).toEqual(expect.arrayContaining(["POST /api/charges", "POST /api/demo/pay", "GET /api/state"]));
    expect(readFileSync(join(dir, "state.pay-log"), "utf8").trim().split("\n").at(-1)).toMatch(/ \d+\.\d PAID$/);
    expect(readFileSync(join(dir, "state.device"), "utf8")).toMatch(/^tok-1 shop-1 \d+/);
    pay = "never";
    await run();
    expect(sent()).toHaveLength(before);
    await run();
    expect(sent().at(-1)).toMatch(/^warn\|.*gelung bayar sebenar testnet gagal 2 kali \(tiada-PAID-dalam-3s/);
    pay = "fast";
    await run();
    expect(sent().at(-1)).toMatch(/^info\|.*gelung bayar sebenar testnet pulih/);
  }, 20_000);

  // A whole-second deadline could expire before the first poll (flaky with a short wait): the state is read at least once.
  it("reads the charge state at least once, even with no time left to wait", async () => {
    const zero = join(dir, "lunas-wait0.toml");
    writeFileSync(zero, readFileSync(conf, "utf8").replace(/^pay_wait_s = \d+/m, "pay_wait_s = 0"));
    await run(zero);
    expect(readFileSync(join(dir, "state.pay-log"), "utf8").trim().split("\n").at(-1)).toMatch(/ \d+\.\d PAID$/);
  });

  // JB5 / ADR-0038: 27 Nov 2026 the loop's own shop hit pays_per_day_per_device and every loop logged 429 as a failure.
  it("rotates its device on its own shop's daily cap and retries once: logged skip:rate_limited, no warning", async () => {
    const before = sent().length;
    capped = "shop";
    for (let i = 0; i < 2; i += 1) {
      shopCapLeft = 1;
      const old = readFileSync(join(dir, "state.device"), "utf8").split(" ")[0];
      hits.length = 0;
      await run();
      const lines = readFileSync(join(dir, "state.pay-log"), "utf8").trim().split("\n");
      expect(lines.at(-2)).toMatch(/ skip:rate_limited$/);
      expect(lines.at(-1)).toMatch(/ \d+\.\d PAID$/);
      expect(hits.filter((h) => h === "POST /api/demo/pay")).toHaveLength(2);
      expect(hits).toContain("POST /api/devices");
      expect(readFileSync(join(dir, "state.device"), "utf8").split(" ")[0]).not.toBe(old);
    }
    expect(readFileSync(join(dir, "state.pay"), "utf8").trim()).toBe("up 0");
    expect(sent()).toHaveLength(before);
  }, 20_000);

  it("still counts any other 429 (address or global cap) as a bad loop", async () => {
    const before = sent().length;
    capped = "ip";
    await run();
    await run();
    expect(readFileSync(join(dir, "state.pay-log"), "utf8").trim().split("\n").at(-1)).toMatch(/ demo-pay=429:rate_limited:ip$/);
    expect(sent()).toHaveLength(before + 1);
    expect(sent().at(-1)).toMatch(/^warn\|.*demo-pay=429:rate_limited:ip/);
    capped = "none";
    await run();
    expect(sent().at(-1)).toMatch(/^info\|.*pulih/);
  }, 20_000);
});
