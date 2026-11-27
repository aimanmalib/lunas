// Per-shop fan-out of live events to SSE streams (PRD §4.10: state, charge, paid, received, paired, ping; chain_lag, ADR-0035).
export type LiveKind = "state" | "charge" | "paid" | "received" | "paired" | "chain_lag";

export interface LiveEvent {
  readonly kind: LiveKind;
  readonly data: unknown;
}

type Listener = (e: LiveEvent) => void;
type Tap = (shopId: string, e: LiveEvent) => void;

/** `device` = the glasses app (or its phone side) holding the device stream; `viewer` = a public pay page. */
export type ListenerRole = "device" | "viewer";

export class Bus {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly devices = new Map<string, number>();
  private readonly taps = new Set<Tap>();

  subscribe(shopId: string, fn: Listener, role: ListenerRole = "viewer"): () => void {
    let set = this.listeners.get(shopId);
    if (!set) {
      set = new Set();
      this.listeners.set(shopId, set);
    }
    set.add(fn);
    if (role === "device") this.devices.set(shopId, (this.devices.get(shopId) ?? 0) + 1);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      set.delete(fn);
      if (set.size === 0) this.listeners.delete(shopId);
      if (role === "device") {
        const left = (this.devices.get(shopId) ?? 1) - 1;
        if (left > 0) this.devices.set(shopId, left);
        else this.devices.delete(shopId);
      }
    };
  }

  /** Every event of every shop, after the shop's own listeners (bot receipts). A failing tap never stops the others. */
  tap(fn: Tap): () => void {
    this.taps.add(fn);
    return () => void this.taps.delete(fn);
  }

  publish(shopId: string, e: LiveEvent): void {
    for (const fn of this.listeners.get(shopId) ?? []) fn(e);
    for (const fn of this.taps) {
      try {
        fn(shopId, e);
      } catch {
        // a receipt must never break the payment path
      }
    }
  }

  /** Shops with at least one open stream: the watcher keeps polling their address. */
  connectedShops(): string[] {
    return [...this.listeners.keys()];
  }

  /** True while the shop's glasses app holds its device stream (a pay page alone does not count). */
  hasDevice(shopId: string): boolean {
    return (this.devices.get(shopId) ?? 0) > 0;
  }
}
