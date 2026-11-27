// Reads transfers from a second source while the primary index runs late (PRAHANTAR J12 (c), ADR-0036). The watcher reads the
// index head every `index_poll_s`; when that head trails the clock by more than `index_lag_warn_s`, incoming() goes to the
// fallback (TON Center v2, a liteserver) until the head is current again. The index head itself, and with it charge expiry and
// the "running late" notice (ADR-0035), still come from the primary: the fallback only lets a payment reach PAID sooner.
// Both sources share one cursor format (the last logical time) and one hash format, so a transfer seen by both is matched once.
import type { Network } from "@lunas/shared";
import type { Chain, IncomingPage } from "./chain.js";

export class FallbackChain implements Chain {
  readonly simulated: boolean;
  /** Networks whose index trailed the clock past warnMs at the last reading. */
  private readonly lagging = new Set<Network>();

  constructor(
    private readonly primary: Chain & { indexHead(network: Network): Promise<number> },
    private readonly fallback: Chain,
    private readonly o: {
      readonly warnMs: number;
      readonly now: () => number;
      /** Networks the fallback can read (a configured v2 URL); others always read the primary. */
      readonly networks: readonly Network[];
      readonly onSwitch?: (source: string, network: Network) => void;
    },
  ) {
    this.simulated = primary.simulated || fallback.simulated;
  }

  /** The primary's name: clients and /api/health keep one stable chain name. */
  get name(): string {
    return this.primary.name;
  }

  /** Where incoming() reads right now: the fallback's name while any network reads from it. */
  get source(): string {
    return this.lagging.size > 0 ? this.fallback.name : this.primary.name;
  }

  async indexHead(network: Network): Promise<number> {
    const head = await this.primary.indexHead(network);
    const lagging = this.o.networks.includes(network) && this.o.now() - head > this.o.warnMs;
    if (lagging !== this.lagging.has(network)) {
      if (lagging) this.lagging.add(network);
      else this.lagging.delete(network);
      this.o.onSwitch?.(lagging ? this.fallback.name : this.primary.name, network);
    }
    return head;
  }

  incoming(address: string, network: Network, cursor: string | null): Promise<IncomingPage> {
    return (this.lagging.has(network) ? this.fallback : this.primary).incoming(address, network, cursor);
  }
}
