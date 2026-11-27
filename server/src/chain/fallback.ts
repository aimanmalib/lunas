// Reads transfers from a second source while the primary index runs late (PRAHANTAR J12 (c), ADR-0036). The watcher reads the
// index head every `index_poll_s`; when that head trails the clock by more than `index_lag_warn_s`, incoming() goes to the
// fallback (TON Center v2, a liteserver) until the head is current again. The index head itself, and with it charge expiry and
// the "running late" notice (ADR-0035), still come from the primary: the fallback only lets a payment reach PAID sooner.
// Both sources share one cursor format (the last logical time) and one hash format, so a transfer seen by both is matched once.
import type { Network } from "@lunas/shared";
import type { Chain, IncomingPage } from "./chain.js";

export class FallbackChain implements Chain {
  readonly simulated: boolean;
  private lagging = false;

  constructor(
    private readonly primary: Chain & { indexHead(network: Network): Promise<number> },
    private readonly fallback: Chain,
    private readonly o: { readonly warnMs: number; readonly now: () => number; readonly onSwitch?: (source: string) => void },
  ) {
    this.simulated = primary.simulated || fallback.simulated;
  }

  /** The primary's name: clients and /api/health keep one stable chain name. */
  get name(): string {
    return this.primary.name;
  }

  /** Where incoming() reads right now. */
  get source(): string {
    return this.lagging ? this.fallback.name : this.primary.name;
  }

  async indexHead(network: Network): Promise<number> {
    const head = await this.primary.indexHead(network);
    const lagging = this.o.now() - head > this.o.warnMs;
    if (lagging !== this.lagging) {
      this.lagging = lagging;
      this.o.onSwitch?.(this.source);
    }
    return head;
  }

  incoming(address: string, network: Network, cursor: string | null): Promise<IncomingPage> {
    return (this.lagging ? this.fallback : this.primary).incoming(address, network, cursor);
  }
}
