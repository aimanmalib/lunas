// Per-shop fan-out of live events to SSE streams (PRD §4.10: state, charge, paid, received, ping).
export type LiveKind = "state" | "charge" | "paid" | "received";

export interface LiveEvent {
  readonly kind: LiveKind;
  readonly data: unknown;
}

type Listener = (e: LiveEvent) => void;

export class Bus {
  private readonly listeners = new Map<string, Set<Listener>>();

  subscribe(shopId: string, fn: Listener): () => void {
    let set = this.listeners.get(shopId);
    if (!set) {
      set = new Set();
      this.listeners.set(shopId, set);
    }
    set.add(fn);
    return () => {
      set.delete(fn);
      if (set.size === 0) this.listeners.delete(shopId);
    };
  }

  publish(shopId: string, e: LiveEvent): void {
    for (const fn of this.listeners.get(shopId) ?? []) fn(e);
  }

  /** Shops with at least one open stream: the watcher keeps polling their address. */
  connectedShops(): string[] {
    return [...this.listeners.keys()];
  }
}
