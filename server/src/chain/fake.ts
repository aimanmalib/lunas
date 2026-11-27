// In-memory chain for tests and offline runs. Everything it reports is SIMULATED.
import type { IncomingTransfer, Network } from "@lunas/shared";
import type { Chain, IncomingPage } from "./chain.js";

export interface FakeTransfer {
  readonly to: string;
  readonly amountNano: bigint;
  readonly comment: string | null;
  readonly network?: Network;
  readonly from?: string;
  readonly final?: boolean;
  readonly at?: number;
}

export class FakeChain implements Chain {
  readonly name = "fake";
  readonly simulated = true;
  private readonly log: IncomingTransfer[] = [];
  private seq = 0;
  private lagMs = 0;

  constructor(private readonly now: () => number = Date.now) {}

  /** Appends a transfer and returns its hash. */
  send(t: FakeTransfer): string {
    this.seq += 1;
    const hash = `fake${String(this.seq).padStart(8, "0")}`;
    this.log.push({
      hash,
      to: t.to,
      from: t.from ?? `0:${"0".repeat(64)}`,
      network: t.network ?? "testnet",
      amountNano: t.amountNano,
      comment: t.comment,
      final: t.final ?? true,
      at: t.at ?? this.now(),
    });
    return hash;
  }

  /** Marks a pending transfer final, as the indexer would a few seconds later. */
  finalise(hash: string): void {
    const i = this.log.findIndex((t) => t.hash === hash);
    const t = this.log[i];
    if (t) this.log[i] = { ...t, final: true };
  }

  /** Index lag for tests (PRAHANTAR J12): transfers with chain time newer than now − lag stay invisible, as on a late indexer. */
  setIndexLag(ms: number): void {
    this.lagMs = ms;
  }

  indexHead(): Promise<number> {
    return Promise.resolve(this.now() - this.lagMs);
  }

  incoming(address: string, network: Network, cursor: string | null): Promise<IncomingPage> {
    return this.read(address, network, cursor, this.lagMs);
  }

  /** The same chain read without the index lag, as a liteserver would (the v2 fallback in tests, ADR-0036). Same cursor format. */
  live(): Chain {
    return { name: "fake-live", simulated: true, incoming: (a, n, c) => this.read(a, n, c, 0) };
  }

  private read(address: string, network: Network, cursor: string | null, lagMs: number): Promise<IncomingPage> {
    // Pending transfers stay visible until final, like an indexer that has not caught up; the cursor only passes final ones.
    const from = cursor === null ? 0 : Number(cursor);
    const head = this.now() - lagMs;
    let end = from;
    while (end < this.log.length && (this.log[end]?.at ?? 0) <= head) end += 1;
    const mine = this.log.slice(from, end).filter((t) => t.to === address && t.network === network);
    let next = from;
    while (next < end && this.log[next]?.final) next += 1;
    return Promise.resolve({ transfers: mine, cursor: String(next) });
  }
}
