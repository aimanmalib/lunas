import { describe, expect, it } from "vitest";
import { OS_EVENT, resolveInput } from "./events.js";

describe("resolveInput", () => {
  it("treats a missing eventType as a click (CLICK_EVENT = 0 is dropped by protobuf)", () => {
    expect(resolveInput({ textEvent: {} })).toBe("click");
    expect(resolveInput({ sysEvent: { eventType: undefined } })).toBe("click");
  });

  it("finds double click in every envelope", () => {
    for (const key of ["textEvent", "listEvent", "sysEvent"] as const) {
      expect(resolveInput({ [key]: { eventType: OS_EVENT.DOUBLE_CLICK } })).toBe("double_click");
    }
  });

  it("maps scroll, long press and exit events", () => {
    expect(resolveInput({ listEvent: { eventType: OS_EVENT.SCROLL_TOP } })).toBe("up");
    expect(resolveInput({ listEvent: { eventType: OS_EVENT.SCROLL_BOTTOM } })).toBe("down");
    expect(resolveInput({ sysEvent: { eventType: OS_EVENT.LONG_PRESS } })).toBe("long_press");
    expect(resolveInput({ sysEvent: { eventType: OS_EVENT.LONG_PRESS_RELEASE } })).toBe("long_press_release");
    expect(resolveInput({ sysEvent: { eventType: OS_EVENT.SYSTEM_EXIT } })).toBe("exit");
  });

  it("ignores events with no envelope and IMU reports", () => {
    expect(resolveInput({})).toBeNull();
    expect(resolveInput({ sysEvent: { eventType: OS_EVENT.IMU_DATA_REPORT } })).toBeNull();
  });
});
