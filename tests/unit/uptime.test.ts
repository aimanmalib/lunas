// deploy/uptime.sh against a local stub server: warns once after two failures, stays quiet while up, reports recovery.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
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
const server = createServer((req, res) => {
  if (mode === "down") return void res.writeHead(502).end();
  if (req.url === "/api/health") return void res.writeHead(200).end(JSON.stringify({ ok: true, online: mode === "ok" }));
  res.writeHead(200).end("<!doctype html>");
});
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
const run = async (): Promise<string> => {
  const env: Record<string, string> = { PATH: "/usr/bin:/bin", HOME: dir, UPTIME_URL: url, UPTIME_STATE: join(dir, "state"), UPTIME_NOTIFY: notify, UPTIME_CTR: "lunas-uptime-test-none", UPTIME_TAMAT_S: "5" };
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
});
