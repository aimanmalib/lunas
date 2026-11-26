// H1 (PRD §2): a clean simulator shows a useful screen within 8 s, double tap changes the frame (exit), no console errors.
import { describe, expect, it } from "vitest";
import { consoleEntries, frame, input, litPixels, simApi, waitFor } from "./automation.js";

const BOOT_BUDGET_MS = 8_000;
const MIN_LIT_PIXELS = 100;

describe("H1 boot without setup", () => {
  const api = simApi();

  it("lights more than 100 pixels and reaches READY within 8 s", async () => {
    const lit = await waitFor(async () => {
      const n = litPixels(await frame(api));
      return n > MIN_LIT_PIXELS ? n : undefined;
    }, BOOT_BUDGET_MS);
    expect(lit).toBeGreaterThan(MIN_LIT_PIXELS);
    const ready = await waitFor(async () => {
      const entries = await consoleEntries(api);
      return entries.find((e) => e.message === "[lunas] screen=READY");
    }, BOOT_BUDGET_MS);
    expect(ready.message).toBe("[lunas] screen=READY");
  });

  it("changes the frame on double tap at the root (system exit dialog)", async () => {
    const before = await frame(api);
    await input(api, "double_click");
    await waitFor(async () => {
      const after = await frame(api);
      return Buffer.compare(after.data, before.data) !== 0 ? true : undefined;
    }, 5_000);
    const entries = await consoleEntries(api);
    expect(entries.some((e) => e.message === "[lunas] exit=requested")).toBe(true);
  });

  it("logged no console errors", async () => {
    const errors = (await consoleEntries(api)).filter((e) => e.level === "error" || e.message.startsWith("[uncaught]") || e.message.startsWith("[unhandledrejection]"));
    expect(errors).toEqual([]);
  });
});
