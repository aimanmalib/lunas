// The server reads the chain through this interface only. P1b ships the fake below; P1c adds TON Center v3 testnet.
import type { IncomingTransfer, Network } from "@lunas/shared";

export interface IncomingPage {
  /** Oldest first. Addresses already canonical (raw form). */
  readonly transfers: readonly IncomingTransfer[];
  /** Pass back on the next call to receive only newer transfers. */
  readonly cursor: string | null;
}

export interface Chain {
  /** Shown in /api/health. */
  readonly name: string;
  /** True when no real chain is behind this: every PAID it produces carries the SIMULATED label (PRD red line). */
  readonly simulated: boolean;
  incoming(address: string, network: Network, cursor: string | null): Promise<IncomingPage>;
  /** Newest chain time (ms since epoch) the index has covered. Absent = the chain has no index that can fall behind. */
  indexHead?(network: Network): Promise<number>;
  /** Where transfers are read right now, when that can differ from `name` (a fallback source, ADR-0036). */
  readonly source?: string;
}
