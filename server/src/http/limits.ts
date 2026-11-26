// Fixed-window counters in memory (one process). Used for per-token and per-IP limits that differ by route.
export class Window {
  private readonly hits = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number,
  ) {}

  /** Counts one hit; false when the key is over its limit for the current window. */
  hit(key: string): boolean {
    const at = this.now();
    const w = this.hits.get(key);
    if (!w || at - w.start >= this.windowMs) {
      if (this.hits.size > 10_000) this.sweep(at);
      this.hits.set(key, { start: at, count: 1 });
      return true;
    }
    w.count += 1;
    return w.count <= this.limit;
  }

  private sweep(at: number): void {
    for (const [k, w] of this.hits) if (at - w.start >= this.windowMs) this.hits.delete(k);
  }
}
