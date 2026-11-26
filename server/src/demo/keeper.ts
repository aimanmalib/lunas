// Keeps the demo loop funded (PRD §4.9): watches both demo wallet balances, sweeps the merchant wallet back to the customer wallet
// above `sweep_above`, and raises `low` when the customer wallet falls under `low_balance_warn` (demo pay then answers 503 and
// /api/health shows it, so the uptime check can warn the operator).
import type { DemoSender } from "./sender.js";

export interface KeeperLimits {
  readonly lowNano: bigint;
  readonly sweepAboveNano: bigint;
  readonly sweepKeepNano: bigint;
}

export interface DemoBalances {
  readonly customerNano: bigint;
  readonly merchantNano: bigint;
  readonly swept: bigint;
}

export class DemoKeeper {
  private isLow = false;
  private last: DemoBalances | null = null;

  constructor(
    private readonly customer: DemoSender,
    private readonly merchant: DemoSender,
    private readonly limits: KeeperLimits,
    private readonly onLow: (low: boolean, b: DemoBalances) => void = () => undefined,
  ) {}

  low(): boolean {
    return this.isLow;
  }

  balances(): DemoBalances | null {
    return this.last;
  }

  async check(): Promise<DemoBalances> {
    const c = await this.customer.state();
    const m = await this.merchant.state();
    let swept = 0n;
    if (m.nano > this.limits.sweepAboveNano) {
      swept = m.nano - this.limits.sweepKeepNano;
      await this.merchant.send(this.customer.address, swept, null);
    }
    const b = { customerNano: c.nano + swept, merchantNano: m.nano - swept, swept };
    const low = b.customerNano < this.limits.lowNano;
    this.last = b;
    if (low !== this.isLow) {
      this.isLow = low;
      this.onLow(low, b);
    }
    return b;
  }
}
