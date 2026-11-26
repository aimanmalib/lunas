// Polls the chain for addresses that matter now and feeds each transfer to the matcher (PRD §4.7). Hot addresses (an open charge
// or a connected device) every `pollMs`, others (only a recently closed charge, watched for late payments) every `idlePollMs`.
// A failed request (429, network) pauses all polling with exponential backoff; no chain data for `offlineAfterMs` = offline.
import type { Bus } from "./bus.js";
import type { Chain } from "./chain/chain.js";
import type { Charges } from "./charges.js";
import type { Store } from "./db/store.js";

export interface WatcherTiming {
  readonly pollMs: number;
  readonly idlePollMs: number;
  readonly lateWatchMs: number;
  readonly offlineAfterMs: number;
  readonly backoffMaxMs: number;
}

export class Watcher {
  private readonly cursors = new Map<string, string | null>();
  private readonly polledAt = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private failures = 0;
  private pausedUntil = 0;
  private lastDataAt: number;
  private wasOnline = true;

  constructor(
    private readonly deps: {
      store: Store;
      bus: Bus;
      chain: Chain;
      charges: Charges;
      now: () => number;
      /** Called when the chain link goes down or comes back. */
      onOnline?: (online: boolean) => void;
      onError?: (e: unknown) => void;
    },
    private readonly t: WatcherTiming,
  ) {
    this.lastDataAt = deps.now();
  }

  /** True while chain data arrived within `offlineAfterMs`, or nothing needed watching. */
  online(): boolean {
    return this.deps.now() - this.lastDataAt <= this.t.offlineAfterMs;
  }

  /**
   * One pass. `onlyDue` (the timer) skips addresses polled more recently than their interval; an explicit call polls them all.
   * Returns the number of transfers handed to the matcher.
   */
  async tick(onlyDue = false): Promise<number> {
    const { store, bus, chain, charges, now } = this.deps;
    charges.expireDue();
    let handled = 0;
    if (now() >= this.pausedUntil) {
      const targets = store.watchTargets(bus.connectedShops(), now() - this.t.lateWatchMs);
      if (targets.length === 0) this.lastDataAt = now(); // nothing to watch is not an outage
      try {
        for (const { address, network, hot } of targets) {
          const key = `${network}:${address}`;
          const last = this.polledAt.get(key);
          if (onlyDue && last !== undefined && now() - last < (hot ? this.t.pollMs : this.t.idlePollMs) - 50) continue;
          const page = await chain.incoming(address, network, this.cursors.get(key) ?? null);
          this.polledAt.set(key, now());
          this.lastDataAt = now();
          this.failures = 0;
          for (const tr of page.transfers) {
            charges.apply(tr);
            handled += 1;
          }
          this.cursors.set(key, page.cursor);
        }
      } catch (e) {
        this.failures += 1;
        this.pausedUntil = now() + Math.min(this.t.pollMs * 2 ** this.failures, this.t.backoffMaxMs);
        this.deps.onError?.(e);
      }
    }
    charges.expireDue();
    this.reportOnline();
    return handled;
  }

  private reportOnline(): void {
    const online = this.online();
    if (online !== this.wasOnline) {
      this.wasOnline = online;
      this.deps.onOnline?.(online);
    }
  }

  start(): void {
    const loop = async (): Promise<void> => {
      if (this.running) return;
      this.running = true;
      try {
        await this.tick(true);
      } catch (e) {
        this.deps.onError?.(e);
      } finally {
        this.running = false;
      }
    };
    this.timer = setInterval(() => void loop(), Math.min(this.t.pollMs, 1000));
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
