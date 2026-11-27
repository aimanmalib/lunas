// Polls the chain for addresses that matter now and feeds each transfer to the matcher (PRD §4.7). Hot addresses (an open charge
// or a connected device) every `pollMs`, others (only a recently closed charge, watched for late payments) every `idlePollMs`.
// A failed request (429, network) pauses all polling with exponential backoff; no chain data for `offlineAfterMs` = offline.
// Every `indexPollMs` it also reads how far the chain index trails the clock (PRAHANTAR J12, ADR-0035): a charge closes only once
// a poll of its address has covered chain time past its expiry plus the settle grace, so a late index cannot expire a paid charge.
import type { Bus } from "./bus.js";
import type { Chain } from "./chain/chain.js";
import type { ChainLag, IndexClock } from "./chain/index-clock.js";
import type { Charges } from "./charges.js";
import type { Store } from "./db/store.js";

export interface WatcherTiming {
  readonly pollMs: number;
  readonly idlePollMs: number;
  readonly lateWatchMs: number;
  readonly offlineAfterMs: number;
  readonly backoffMaxMs: number;
  /** How often the index head is read (one request per network in use). */
  readonly indexPollMs: number;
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
  /** Chain time the last successful poll of each address covered: the index head read before that poll started. */
  private readonly covered = new Map<string, number>();
  private headReadAt = Number.NEGATIVE_INFINITY;
  private lastLag: ChainLag = { lagS: 0, lagging: false };

  constructor(
    private readonly deps: {
      store: Store;
      bus: Bus;
      chain: Chain;
      charges: Charges;
      now: () => number;
      clock: IndexClock;
      /** Called when the chain link goes down or comes back. */
      onOnline?: (online: boolean) => void;
      /** Called when the index lag starts or stops lagging, and on every new reading while it lags. */
      onLag?: (lag: ChainLag) => void;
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
    const { store, bus, chain, charges, now, clock } = this.deps;
    const coveredFor = (c: { address: string; network: string }): number | null => this.covered.get(`${c.network}:${c.address}`) ?? null;
    charges.expireDue(coveredFor);
    let handled = 0;
    if (now() >= this.pausedUntil) {
      const targets = store.watchTargets(bus.connectedShops(), now() - this.t.lateWatchMs);
      if (targets.length === 0) this.lastDataAt = now(); // nothing to watch is not an outage
      try {
        if (chain.indexHead && targets.length > 0 && now() - this.headReadAt >= this.t.indexPollMs) {
          for (const network of new Set(targets.map((t) => t.network))) clock.record(network, await chain.indexHead(network));
          this.headReadAt = now();
          this.reportLag();
        }
        for (const { address, network, hot } of targets) {
          const head = clock.head(network);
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
          this.covered.set(key, head);
        }
      } catch (e) {
        this.failures += 1;
        this.pausedUntil = now() + Math.min(this.t.pollMs * 2 ** this.failures, this.t.backoffMaxMs);
        this.deps.onError?.(e);
      }
    }
    charges.expireDue(coveredFor);
    this.reportOnline();
    return handled;
  }

  private reportLag(): void {
    const lag = this.deps.clock.lag();
    const changed = lag.lagging !== this.lastLag.lagging || (lag.lagging && lag.lagS !== this.lastLag.lagS);
    this.lastLag = lag;
    if (changed) this.deps.onLag?.(lag);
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
