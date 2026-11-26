// The simulator's ipc:// fallback lines are not app errors; anything else at error level still is (tests/sim/automation.ts).
import { describe, expect, it } from "vitest";
import { appErrors, type ConsoleEntry } from "../sim/automation.js";

const entry = (level: string, message: string): ConsoleEntry => ({ id: 0, level, message });

describe("appErrors", () => {
  it("ignores only the simulator shell's ipc:// fallback", () => {
    expect(appErrors([entry("error", "[fetch] Load failed ipc://localhost/console_log"), entry("error", "[fetch] Load failed ipc://localhost/subscribe_events")])).toEqual([]);
  });

  it("keeps app errors, other fetch failures, uncaught errors and rejections", () => {
    const kept = [
      entry("error", "[fetch] Load failed https://lunas.sasateguh.com/api/shops"),
      entry("error", "[fetch] Load failed ipc://localhost/console_log and more"),
      entry("error", "TypeError: x is undefined"),
      entry("info", "[uncaught] boom"),
      entry("log", "[unhandledrejection] nope"),
    ];
    expect(appErrors(kept)).toEqual(kept);
  });
});
