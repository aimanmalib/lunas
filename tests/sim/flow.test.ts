// The full lens loop in the Even Hub simulator against a local server on the fake chain (PRD §4.13, H4):
// READY → PICK → WAITING → auto-pay (demo, SIMULATED) → PAID → READY, cancel, then NO CONNECTION when the server goes away.
// Saves six lens frames to docs/screens/.
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { appErrors, consoleEntries, frame, input, litPixels, simApi, waitFor } from "./automation.js";

const api = simApi();
const H4_MS = 1000;
const screenLog = (name: string): string => `[lunas] screen=${name}`;

async function seen(line: string, timeoutMs: number, stepMs = 100): Promise<void> {
  await waitFor(async () => ((await consoleEntries(api)).some((e) => e.message === line) ? true : undefined), timeoutMs, stepMs);
}

/** Waits for the next occurrence of a screen after the entries already seen. */
async function next(name: string, timeoutMs: number, stepMs = 100): Promise<void> {
  const before = (await consoleEntries(api)).filter((e) => e.message === screenLog(name)).length;
  await waitFor(async () => ((await consoleEntries(api)).filter((e) => e.message === screenLog(name)).length > before ? true : undefined), timeoutMs, stepMs);
}

async function shot(name: string): Promise<PNG> {
  await new Promise((r) => setTimeout(r, 400)); // let the simulator paint the last update
  const png = await frame(api);
  const dir = process.env["LUNAS_SIM_SHOTS"]; // measuring runs keep docs/screens/ untouched
  writeFileSync(dir ? join(dir, `${name}.png`) : new URL(`../../docs/screens/${name}.png`, import.meta.url), PNG.sync.write(png));
  expect(litPixels(png), name).toBeGreaterThan(100);
  return png;
}

describe("lens flow against a local server (fake chain)", () => {
  it("reaches READY from the server", async () => {
    await seen(screenLog("READY"), 20_000);
    await shot("ready");
  });

  it("arms a charge in two inputs and under a second (H4), then PAID from the demo customer", async () => {
    const pickNext = next("PICK", 5_000, 50);
    await input(api, "click");
    await pickNext;
    await shot("pick");
    const t0 = Date.now();
    const waiting = next("WAITING", 5_000, 25);
    await input(api, "click");
    await waiting;
    const armedMs = Date.now() - t0;
    // Upper bound: includes the 25 ms console polling step. scripts/measure-lens.ts folds this into docs/measured.md.
    writeFileSync(process.env["LUNAS_SIM_H4_OUT"] ?? join(tmpdir(), "lunas-h4.json"), JSON.stringify({ inputs: 2, armedMsAtMost: armedMs }) + "\n");
    expect(armedMs).toBeLessThanOrEqual(H4_MS);
    await shot("waiting");
    await seen(screenLog("PAID"), 20_000);
    await shot("paid");
    await next("READY", 15_000);
  });

  it("cancels a charge with double tap then tap", async () => {
    await input(api, "click");
    await next("PICK", 5_000, 50);
    const waiting = next("WAITING", 5_000, 50);
    await input(api, "click");
    await waiting;
    const cancel = next("CANCEL", 2_000, 50);
    await input(api, "double_click");
    await cancel;
    await shot("cancel");
    const ready = next("READY", 2_000, 50);
    await input(api, "click");
    await ready;
  });

  it("logged no console errors while the server was up", async () => {
    const errors = appErrors(await consoleEntries(api));
    expect(errors).toEqual([]);
  });

  it("shows NO CONNECTION when the server goes away, never a stale PAID", async () => {
    const offline = next("OFFLINE", 15_000);
    const pid = Number(process.env["LUNAS_SIM_SERVER_PID"]);
    expect(pid).toBeGreaterThan(0);
    process.kill(pid, "SIGTERM");
    await offline;
    await shot("offline");
  });
});
