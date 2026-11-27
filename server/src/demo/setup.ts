// Builds the chain and the demo wallets from config + secrets (PRD §4.9). Secrets are read in-process and never logged.
import { mnemonicToPrivateKey } from "@ton/crypto";
import { gramToNano } from "@lunas/shared";
import type { Network } from "@lunas/shared";
import { RateBudget } from "../chain/budget.js";
import type { Chain } from "../chain/chain.js";
import { FakeChain } from "../chain/fake.js";
import { TonCenter } from "../chain/toncenter.js";
import { FallbackChain } from "../chain/fallback.js";
import { TonCenterV2Chain } from "../chain/v2.js";
import { TonCenterChain } from "../chain/v3.js";
import type { LunasConfig } from "../config.js";
import type { DemoPay } from "../http/demo.js";
import type { Secrets } from "../secrets.js";
import type { DemoBalances } from "./keeper.js";
import { DemoKeeper } from "./keeper.js";
import { DemoSender } from "./sender.js";
import { MNEMONIC_KEY, demoWallet } from "./wallet.js";

/**
 * TON Center v3 (`api="v3"`, the default) or v2. Both are the same host and quota: pass the v3 client's budget to the v2 one so
 * the two never send more than `rps_*` together.
 */
export function tonCenter(config: LunasConfig, secrets: Secrets, api: "v3" | "v2" = "v3", budget?: RateBudget): TonCenter {
  const apiKey = secrets["TONCENTER_KEY"] || undefined;
  const w = config.watcher;
  const { testnet, mainnet } = config.networks;
  // v2: a network without `toncenter_v2` is never read through it (FallbackChain `networks`); its base is unused.
  const bases =
    api === "v3" ? { testnet: testnet.toncenter, mainnet: mainnet.toncenter } : { testnet: testnet.toncenter_v2 ?? "", mainnet: mainnet.toncenter_v2 ?? "" };
  return new TonCenter({
    bases,
    budget: budget ?? new RateBudget(apiKey ? w.rps_with_key : w.rps_without_key),
    timeoutMs: w.request_timeout_s * 1000,
    apiKey,
    retries429: w.retries_429,
    retryBaseMs: w.retry_base_ms,
  });
}

/** Merchant address used by demo shops on the fake chain (nobody's wallet; nothing is ever sent on a real network). */
export const FAKE_DEMO_ADDRESS = `0:${"7a".repeat(32)}`;

/** Offline mode: "demo pay" appends a transfer to the fake chain. Every PAID it causes is labelled SIMULATED by the chain. */
export function fakeDemoPay(chain: FakeChain): DemoPay {
  return { pay: (to, amountNano, code) => Promise.resolve(chain.send({ to, amountNano, comment: code, final: true })), low: () => false };
}

/** `v2` = the fallback client (same budget as `api`); without it, or with `[watcher] fallback = "none"`, v3 is the only source. */
export function chainFor(config: LunasConfig, api: TonCenter, v2?: TonCenter, onSwitch?: (source: string, network: Network) => void): Chain {
  const w = config.watcher;
  if (w.chain === "fake") {
    const fake = new FakeChain();
    fake.setIndexLag(w.fake_index_lag_s * 1000);
    return fake;
  }
  const paging = { pageSize: w.page_size, lookbackMs: w.lookback_s * 1000 };
  const v3 = new TonCenterChain(api, paging);
  if (w.fallback === "none" || !v2) return v3;
  const fallback = new TonCenterV2Chain(v2, { ...paging, maxPages: w.fallback_max_pages });
  const networks = (["testnet", "mainnet"] as const).filter((n) => config.networks[n].toncenter_v2 !== undefined);
  return new FallbackChain(v3, fallback, { warnMs: w.index_lag_warn_s * 1000, now: Date.now, networks, ...(onSwitch ? { onSwitch } : {}) });
}

async function sender(api: TonCenter, mnemonic: string, config: LunasConfig): Promise<DemoSender> {
  const wallet = await demoWallet(mnemonic);
  const key = await mnemonicToPrivateKey(mnemonic.trim().split(/\s+/));
  return new DemoSender(api, wallet, key.secretKey, {
    seqnoWaitMs: config.demo.seqno_wait_s * 1000,
    seqnoPollMs: 2000,
    sendRetries: config.demo.send_retries,
    sendRetryBaseMs: config.demo.send_retry_base_ms,
  });
}

export interface Demo {
  readonly merchantAddress: string;
  readonly pay: DemoPay;
  readonly keeper: DemoKeeper;
  readonly customer: DemoSender;
}

/** Both demo wallets, or null when a mnemonic is missing (demo pay then answers 503). */
export async function demoFor(
  config: LunasConfig,
  secrets: Secrets,
  api: TonCenter,
  onLow: (low: boolean, b: DemoBalances) => void,
): Promise<Demo | null> {
  const cm = secrets[MNEMONIC_KEY.customer];
  const mm = secrets[MNEMONIC_KEY.merchant];
  if (!cm || !mm) return null;
  const customer = await sender(api, cm, config);
  const merchant = await sender(api, mm, config);
  const keeper = new DemoKeeper(
    customer,
    merchant,
    {
      lowNano: gramToNano(config.demo.low_balance_warn),
      sweepAboveNano: gramToNano(config.demo.sweep_above),
      sweepKeepNano: gramToNano(config.demo.sweep_keep),
    },
    onLow,
  );
  return {
    merchantAddress: merchant.address,
    keeper,
    customer,
    pay: { pay: (to, amount, code) => customer.send(to, amount, code), low: () => keeper.low() },
  };
}
