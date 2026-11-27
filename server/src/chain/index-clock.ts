// How far the chain index trails the server clock (PRAHANTAR J12, ADR-0035). The watcher records the newest chain time the index
// has covered; expiry and the "running late" notice read it here. A chain that cannot report its index head counts as current.

import type { Network } from "@lunas/shared";

export interface ChainLag {
  /** Whole seconds the index trailed the server clock at the last reading; 0 before the first reading. */
  readonly lagS: number;
  /** Lag above `index_lag_warn_s`: clients show "TON testnet is running late", charges are not shown as expired. */
  readonly lagging: boolean;
}

export class IndexClock {
  private readonly heads = new Map<Network, { headAt: number; measuredAt: number }>();

  constructor(
    private readonly now: () => number,
    private readonly warnMs: number,
  ) {}

  /** One reading: the index of `network` covers chain time up to `headAt` (ms since epoch). */
  record(network: Network, headAt: number): void {
    this.heads.set(network, { headAt, measuredAt: this.now() });
  }

  /** Chain time the index is known to cover. Never read = the server clock (a chain without an index, such as the fake). */
  head(network: Network): number {
    return this.heads.get(network)?.headAt ?? this.now();
  }

  /** The worst network: the demo and every shop share the one notice. */
  lag(): ChainLag {
    let lagMs = 0;
    for (const { headAt, measuredAt } of this.heads.values()) lagMs = Math.max(lagMs, measuredAt - headAt);
    return { lagS: Math.round(lagMs / 1000), lagging: lagMs > this.warnMs };
  }
}
