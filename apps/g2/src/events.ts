// Turns an Even Hub event envelope into one lens event. Pure, so it is tested without the SDK bridge.
// Rules from the official template: resolve the type inside whichever envelope is present, check DOUBLE_CLICK first,
// and treat a missing eventType as CLICK (CLICK_EVENT = 0 is dropped by protobuf on the wire; so is list index 0).
import type { LensEvent, MenuItem, Screen } from "@lunas/shared";

/** Numeric values of the SDK's OsEventTypeList (kept here so this module has no runtime SDK import). */
export const OS_EVENT = {
  CLICK: 0,
  SCROLL_TOP: 1,
  SCROLL_BOTTOM: 2,
  DOUBLE_CLICK: 3,
  FOREGROUND_ENTER: 4,
  FOREGROUND_EXIT: 5,
  ABNORMAL_EXIT: 6,
  SYSTEM_EXIT: 7,
  IMU_DATA_REPORT: 8,
  LONG_PRESS: 9,
  LONG_PRESS_RELEASE: 10,
} as const;

interface Envelope {
  readonly eventType?: number | undefined;
}

export interface HubEventLike {
  readonly listEvent?: (Envelope & { readonly currentSelectItemIndex?: number | undefined }) | undefined;
  readonly textEvent?: Envelope | undefined;
  readonly sysEvent?: Envelope | undefined;
  readonly menuItemClickEvent?: { readonly itemID?: number | undefined } | undefined;
}

/** Menu item IDs are 1-based positions in the configured menu (0 is reserved by the protocol). */
export function menuItemFor(menu: readonly MenuItem[], itemID: number | undefined): MenuItem | null {
  return itemID === undefined ? null : (menu[itemID - 1] ?? null);
}

/** One SDK event → one lens event, or null when the reducer has nothing to do with it (lifecycle, IMU, release). */
export function toLensEvent(event: HubEventLike, screen: Screen, menu: readonly MenuItem[]): LensEvent | null {
  if (event.menuItemClickEvent) {
    const item = menuItemFor(menu, event.menuItemClickEvent.itemID);
    return item ? { type: "menu", item } : null;
  }
  const envelope = event.listEvent ?? event.textEvent ?? event.sysEvent;
  if (envelope === undefined) return null;
  const type = envelope.eventType ?? OS_EVENT.CLICK;
  if (type === OS_EVENT.DOUBLE_CLICK) return { type: "double_tap" };
  switch (type) {
    case OS_EVENT.CLICK:
      return event.listEvent ? { type: "select", index: event.listEvent.currentSelectItemIndex ?? 0 } : { type: "tap" };
    case OS_EVENT.SCROLL_TOP:
    case OS_EVENT.SCROLL_BOTTOM:
      // In PICK the firmware list scrolls itself; elsewhere a swipe means "no" (CONFIRM, CANCEL).
      if (screen === "PICK") return { type: "scroll", step: type === OS_EVENT.SCROLL_TOP ? -1 : 1 };
      return { type: "swipe" };
    case OS_EVENT.LONG_PRESS:
      return { type: "hold" };
    default:
      return null;
  }
}

/** The touch pad or ring released after a long press: ends a hold-to-speak recording (ADR-0046). */
export function isRelease(event: HubEventLike): boolean {
  return (event.listEvent ?? event.textEvent ?? event.sysEvent)?.eventType === OS_EVENT.LONG_PRESS_RELEASE;
}

/** Lifecycle events the app reacts to outside the reducer: the system closed the app. */
export function isExit(event: HubEventLike): boolean {
  const t = (event.sysEvent ?? event.textEvent ?? event.listEvent)?.eventType;
  return t === OS_EVENT.FOREGROUND_EXIT || t === OS_EVENT.ABNORMAL_EXIT || t === OS_EVENT.SYSTEM_EXIT;
}
