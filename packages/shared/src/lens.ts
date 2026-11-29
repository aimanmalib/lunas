// Lens screen state machine (PRD §4.4). Pure reducer: (state, event) → state + effects. The glasses app turns events from the
// SDK and the server into LensEvents and performs the effects; nothing here touches the SDK, the network or a timer.

export type Screen =
  | "BOOT" | "READY" | "PICK" | "LISTEN" | "CONFIRM" | "WAITING" | "CANCEL" | "SEEN"
  | "PAID" | "SHORT" | "EXPIRED" | "RECEIVED" | "OFFLINE" | "PAIR";

export const MENU_ITEMS = ["new_charge", "cancel_charge", "today_total", "pair_shop", "language"] as const;
export type MenuItem = (typeof MENU_ITEMS)[number];

export interface OpenChargeView {
  readonly code: string;
  readonly amountNano: bigint;
  readonly receivedNano: bigint;
  readonly expiresAt: number;
}

export interface PaymentView {
  readonly amountNano: bigint;
  readonly from: string;
  readonly simulated: boolean;
}

export interface LensState {
  readonly screen: Screen;
  /** Preset amounts in list order (last used first, PRD §4.4 smart default). */
  readonly presets: readonly bigint[];
  /** Selected row in PICK; presets.length = "Say amount" when voice is on. */
  readonly pick: number;
  readonly pending: bigint | null;
  /** What a voice order named, shown under the amount on CONFIRM ("2 x Teh tarik", ADR-0048); null for a spoken amount. */
  readonly pendingLabel: string | null;
  readonly charge: OpenChargeView | null;
  readonly payment: PaymentView | null;
  readonly pairCode: string | null;
  readonly listenFailed: boolean;
  /** Voice input built and switched on (config [voice] enabled). Off = no hold-to-speak, no "Say amount" row (ADR-0024). */
  readonly voice: boolean;
}

export type LensEvent =
  | { readonly type: "tap" } | { readonly type: "double_tap" } | { readonly type: "swipe" } | { readonly type: "hold" }
  | { readonly type: "scroll"; readonly step: 1 | -1 }
  | { readonly type: "select"; readonly index: number }
  | { readonly type: "menu"; readonly item: MenuItem }
  | { readonly type: "connected" } | { readonly type: "offline" }
  | { readonly type: "presets"; readonly amounts: readonly bigint[] }
  | { readonly type: "charge_open"; readonly charge: OpenChargeView }
  | { readonly type: "seen" }
  | { readonly type: "short"; readonly receivedNano: bigint }
  | { readonly type: "paid"; readonly payment: PaymentView }
  | { readonly type: "received"; readonly payment: PaymentView }
  | { readonly type: "expired" } | { readonly type: "cancelled" }
  | { readonly type: "voice"; readonly amountNano: bigint | null; readonly label?: string | null }
  | { readonly type: "hold_elapsed" }
  | { readonly type: "pair_code"; readonly code: string } | { readonly type: "paired" };

export type Effect =
  | { readonly type: "create_charge"; readonly amountNano: bigint }
  | { readonly type: "cancel_charge" }
  | { readonly type: "exit_dialog" }
  | { readonly type: "start_listen" } | { readonly type: "stop_listen" }
  | { readonly type: "request_pair_code" }
  | { readonly type: "toggle_language" }
  | { readonly type: "start_paid_hold" };

export interface Step {
  readonly state: LensState;
  readonly effects: readonly Effect[];
}

export function initialLens(presets: readonly bigint[] = [], voice = false): LensState {
  return { screen: "BOOT", presets, pick: 0, pending: null, pendingLabel: null, charge: null, payment: null, pairCode: null, listenFailed: false, voice };
}

/** Put the last used amount first, keep the rest in configured order (PRD §4.4: repeat sale = tap, tap). */
export function orderPresets(presets: readonly bigint[], lastUsed: bigint | null): bigint[] {
  if (lastUsed === null || !presets.includes(lastUsed)) return [...presets];
  return [lastUsed, ...presets.filter((p) => p !== lastUsed)];
}

const go = (state: LensState, patch: Partial<LensState>, ...effects: Effect[]): Step => ({ state: { ...state, ...patch }, effects });
const stay = (state: LensState): Step => ({ state, effects: [] });
const ready = (state: LensState, ...effects: Effect[]): Step =>
  go(state, { screen: "READY", charge: null, pending: null, pendingLabel: null, payment: null, pairCode: null, listenFailed: false }, ...effects);
const waitingOrReady = (state: LensState): Step => (state.charge ? go(state, { screen: "WAITING" }) : ready(state));
const ARMED: ReadonlySet<Screen> = new Set(["WAITING", "SEEN", "SHORT", "CANCEL"]);
/** Screens a RECEIVED notice may replace without hiding something the merchant is waiting on. */
const IDLE: ReadonlySet<Screen> = new Set(["READY", "PAID", "EXPIRED", "RECEIVED"]);

/** Server and connection events: valid on every screen. Returns null when the event is an input. */
function serverEvent(s: LensState, e: LensEvent): Step | null {
  switch (e.type) {
    case "connected":
      return s.screen === "BOOT" || s.screen === "OFFLINE" ? waitingOrReady(s) : stay(s);
    // OFFLINE never keeps a PAID on the lens (PRD §4.4); after reconnecting the server re-sends the state.
    case "offline":
      return go(s, { screen: "OFFLINE", payment: null });
    case "presets":
      return go(s, { presets: e.amounts, pick: 0 });
    case "charge_open":
      return go(s, { screen: "WAITING", charge: e.charge, pending: null, pendingLabel: null, payment: null });
    case "seen":
      return s.charge && (s.screen === "WAITING" || s.screen === "SHORT") ? go(s, { screen: "SEEN" }) : stay(s);
    case "short":
      return s.charge ? go(s, { screen: "SHORT", charge: { ...s.charge, receivedNano: e.receivedNano } }) : stay(s);
    case "paid":
      return go(s, { screen: "PAID", charge: null, payment: e.payment }, { type: "start_paid_hold" });
    case "received":
      return IDLE.has(s.screen) ? go(s, { screen: "RECEIVED", payment: e.payment }) : stay(s);
    case "expired":
      return s.charge ? go(s, { screen: "EXPIRED", charge: null }) : stay(s);
    case "cancelled":
      return s.charge && ARMED.has(s.screen) ? ready(s) : go(s, { charge: null });
    case "hold_elapsed":
      return s.screen === "PAID" ? ready(s) : stay(s);
    case "pair_code":
      return go(s, { screen: "PAIR", pairCode: e.code });
    case "paired":
      return s.screen === "PAIR" ? ready(s) : stay(s);
    default:
      return null;
  }
}

function menu(s: LensState, item: MenuItem): Step {
  switch (item) {
    case "new_charge":
      return s.charge ? stay(s) : go(s, { screen: "PICK", pick: 0 });
    case "cancel_charge":
      return s.charge ? go(s, { screen: "CANCEL" }) : stay(s);
    case "today_total":
      return s.charge ? stay(s) : ready(s);
    case "pair_shop":
      return { state: s, effects: [{ type: "request_pair_code" }] };
    case "language":
      return { state: s, effects: [{ type: "toggle_language" }] };
  }
}

/** Last selectable PICK row: the presets, plus "Say amount" only when voice is on. */
const lastPickRow = (s: LensState): number => Math.max(0, s.presets.length - (s.voice ? 0 : 1));

function confirmPick(s: LensState, index: number): Step {
  const amount = s.presets[index];
  if (amount !== undefined) return go(s, { pick: index }, { type: "create_charge", amountNano: amount });
  if (!s.voice) return stay(s);
  return go(s, { screen: "LISTEN", pick: index, listenFailed: false }, { type: "start_listen" });
}

function input(s: LensState, e: LensEvent): Step {
  const { type } = e;
  if (type === "menu") return menu(s, e.item);
  switch (s.screen) {
    case "READY":
      if (type === "tap") return go(s, { screen: "PICK", pick: 0 });
      if (type === "hold" && s.voice) return go(s, { screen: "LISTEN", listenFailed: false }, { type: "start_listen" });
      return type === "double_tap" ? { state: s, effects: [{ type: "exit_dialog" }] } : stay(s);
    case "PICK":
      if (type === "scroll") return go(s, { pick: Math.min(Math.max(s.pick + e.step, 0), lastPickRow(s)) });
      if (type === "select") return confirmPick(s, e.index);
      if (type === "tap") return confirmPick(s, s.pick);
      return type === "double_tap" ? ready(s) : stay(s);
    case "LISTEN":
      if (type === "voice") {
        return e.amountNano === null
          ? go(s, { listenFailed: true }, { type: "stop_listen" })
          : go(s, { screen: "CONFIRM", pending: e.amountNano, pendingLabel: e.label ?? null, listenFailed: false }, { type: "stop_listen" });
      }
      if (type === "tap" && s.listenFailed) return go(s, { screen: "PICK", pick: 0, listenFailed: false });
      return type === "double_tap" ? ready(s, { type: "stop_listen" }) : stay(s);
    case "CONFIRM":
      if (type === "tap" && s.pending !== null) return { state: s, effects: [{ type: "create_charge", amountNano: s.pending }] };
      return type === "swipe" || type === "double_tap" ? ready(s) : stay(s);
    case "WAITING":
    case "SEEN":
      return type === "double_tap" ? go(s, { screen: "CANCEL" }) : stay(s);
    case "CANCEL":
      if (type === "tap") return ready(s, { type: "cancel_charge" });
      return type === "swipe" || type === "double_tap" ? go(s, { screen: "WAITING" }) : stay(s);
    case "SHORT":
      if (type === "tap") return go(s, { screen: "WAITING" });
      return type === "double_tap" ? go(s, { screen: "CANCEL" }) : stay(s);
    case "PAID":
    case "EXPIRED":
    case "RECEIVED":
      return type === "tap" ? ready(s) : stay(s);
    case "PAIR":
      return type === "double_tap" ? ready(s) : stay(s);
    case "BOOT":
    case "OFFLINE":
      return stay(s);
  }
}

export function reduceLens(state: LensState, event: LensEvent): Step {
  return serverEvent(state, event) ?? input(state, event);
}
