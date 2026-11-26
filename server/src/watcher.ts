// Polls the chain for addresses that matter now (open or recently closed charge, open stream) and feeds each transfer to the matcher.
// P1c adds the TON Center rate budget, backoff and OFFLINE; this loop stays the same.
import type { Bus } from "./bus.js";
import type { Chain } from "./chain/chain.js";
import type { Charges } from "./charges.js";
import type { Store } from "./db/store.js";

export class Watcher {
  private readonly cursors = new Map<string, string | null>();
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly deps: { store: Store; bus: Bus; chain: Chain; charges: Charges; now: () => number },
    private readonly pollMs: number,
    private readonly lateWatchMs: number,
  ) {}

  /** One pass over every watched address. Returns the number of transfers handed to the matcher. */
  async tick(): Promise<number> {
    const { store, bus, chain, charges, now } = this.deps;
    charges.expireDue();
    let handled = 0;
    for (const { address, network } of store.watchTargets(bus.connectedShops(), now() - this.lateWatchMs)) {
      const key = `${network}:${address}`;
      const page = await chain.incoming(address, network, this.cursors.get(key) ?? null);
      for (const t of page.transfers) {
        charges.apply(t);
        handled += 1;
      }
      this.cursors.set(key, page.cursor);
    }
    charges.expireDue();
    return handled;
  }

  start(onError: (e: unknown) => void): void {
    const loop = async (): Promise<void> => {
      if (this.running) return;
      this.running = true;
      try {
        await this.tick();
      } catch (e) {
        onError(e);
      } finally {
        this.running = false;
      }
    };
    this.timer = setInterval(() => void loop(), this.pollMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
