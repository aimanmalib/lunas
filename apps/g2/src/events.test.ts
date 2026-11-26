import { describe, expect, it } from "vitest";
import { OS_EVENT, isExit, menuItemFor, toLensEvent } from "./events.js";

const menu = ["new_charge", "cancel_charge", "today_total", "language"] as const;

describe("toLensEvent", () => {
  it("treats a missing eventType as a tap (CLICK = 0 is dropped by protobuf)", () => {
    expect(toLensEvent({ textEvent: {} }, "READY", menu)).toEqual({ type: "tap" });
    expect(toLensEvent({ sysEvent: { eventType: OS_EVENT.CLICK } }, "READY", menu)).toEqual({ type: "tap" });
  });

  it("checks double click first in every envelope", () => {
    for (const env of ["textEvent", "listEvent", "sysEvent"] as const) {
      expect(toLensEvent({ [env]: { eventType: OS_EVENT.DOUBLE_CLICK } }, "PICK", menu)).toEqual({ type: "double_tap" });
    }
  });

  it("turns a list click into select with index 0 when the index is missing", () => {
    expect(toLensEvent({ listEvent: {} }, "PICK", menu)).toEqual({ type: "select", index: 0 });
    expect(toLensEvent({ listEvent: { currentSelectItemIndex: 2 } }, "PICK", menu)).toEqual({ type: "select", index: 2 });
  });

  it("scrolls in PICK and swipes elsewhere", () => {
    expect(toLensEvent({ listEvent: { eventType: OS_EVENT.SCROLL_BOTTOM } }, "PICK", menu)).toEqual({ type: "scroll", step: 1 });
    expect(toLensEvent({ listEvent: { eventType: OS_EVENT.SCROLL_TOP } }, "PICK", menu)).toEqual({ type: "scroll", step: -1 });
    expect(toLensEvent({ textEvent: { eventType: OS_EVENT.SCROLL_TOP } }, "CONFIRM", menu)).toEqual({ type: "swipe" });
  });

  it("maps long press to hold and ignores lifecycle and IMU events", () => {
    expect(toLensEvent({ textEvent: { eventType: OS_EVENT.LONG_PRESS } }, "READY", menu)).toEqual({ type: "hold" });
    for (const t of [OS_EVENT.FOREGROUND_ENTER, OS_EVENT.SYSTEM_EXIT, OS_EVENT.IMU_DATA_REPORT, OS_EVENT.LONG_PRESS_RELEASE]) {
      expect(toLensEvent({ sysEvent: { eventType: t } }, "READY", menu)).toBeNull();
    }
    expect(toLensEvent({}, "READY", menu)).toBeNull();
  });

  it("maps menu clicks by 1-based position in the configured menu", () => {
    expect(toLensEvent({ menuItemClickEvent: { itemID: 2 } }, "WAITING", menu)).toEqual({ type: "menu", item: "cancel_charge" });
    expect(menuItemFor(menu, 0)).toBeNull();
    expect(menuItemFor(menu, 9)).toBeNull();
    expect(toLensEvent({ menuItemClickEvent: {} }, "READY", menu)).toBeNull();
  });

  it("recognises the system closing the app", () => {
    expect(isExit({ sysEvent: { eventType: OS_EVENT.SYSTEM_EXIT } })).toBe(true);
    expect(isExit({ sysEvent: { eventType: OS_EVENT.FOREGROUND_ENTER } })).toBe(false);
  });
});
