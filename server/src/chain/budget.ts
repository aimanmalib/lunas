// One global request budget for TON Center (PRD §4.7): at most `rps` requests per second across the watcher, the demo wallets
// and the sweep. Callers queue; each gets the next free slot. Without an API key TON Center allows about 1 rps (ADR-0009).
export class RateBudget {
  private nextAt = 0;

  constructor(
    private readonly rps: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {
    if (!(rps > 0)) throw new Error("rate budget must be positive");
  }

  get intervalMs(): number {
    return Math.ceil(1000 / this.rps);
  }

  /** Resolves when the caller may send one request. Slots are reserved in call order, so callers never burst together. */
  async take(): Promise<void> {
    const at = this.now();
    const slot = Math.max(at, this.nextAt);
    this.nextAt = slot + this.intervalMs;
    if (slot > at) await this.sleep(slot - at);
  }
}
