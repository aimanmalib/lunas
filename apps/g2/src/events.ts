// Turns an Even Hub event envelope into one input name. Pure, so it is tested without the SDK bridge.
// Rules from the official template: resolve the type inside whichever envelope is present, check DOUBLE_CLICK first,
// and treat a missing eventType as CLICK (CLICK_EVENT = 0 is dropped by protobuf on the wire).

export type Input = "click" | "double_click" | "up" | "down" | "long_press" | "long_press_release" | "exit";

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
  readonly listEvent?: Envelope | undefined;
  readonly textEvent?: Envelope | undefined;
  readonly sysEvent?: Envelope | undefined;
}

export function resolveInput(event: HubEventLike): Input | null {
  const envelope = event.textEvent ?? event.listEvent ?? event.sysEvent;
  if (envelope === undefined) return null;
  const type = envelope.eventType ?? OS_EVENT.CLICK;
  if (type === OS_EVENT.DOUBLE_CLICK) return "double_click";
  switch (type) {
    case OS_EVENT.CLICK:
      return "click";
    case OS_EVENT.SCROLL_TOP:
      return "up";
    case OS_EVENT.SCROLL_BOTTOM:
      return "down";
    case OS_EVENT.LONG_PRESS:
      return "long_press";
    case OS_EVENT.LONG_PRESS_RELEASE:
      return "long_press_release";
    case OS_EVENT.FOREGROUND_EXIT:
    case OS_EVENT.ABNORMAL_EXIT:
    case OS_EVENT.SYSTEM_EXIT:
      return "exit";
    default:
      return null;
  }
}
