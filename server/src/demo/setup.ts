// Builds the chain and the demo wallets from config + secrets (PRD §4.9). Secrets are read in-process and never logged.
import { mnemonicToPrivateKey } from "@ton/crypto";
import { gramToNano } from "@lunas/shared";
import { RateBudget } from "../chain/budget.js";
import type { Chain } from "../chain/chain.js";
import { FakeChain } from "../chain/fake.js";
import { TonCenter } from "../chain/toncenter.js";
import { TonCenterChain } from "../chain/v3.js";
import type { LunasConfig } from "../config.js";
import type { DemoPay } from "../http/demo.js";
import type { Secrets } from "../secrets.js";
import type { DemoBalances } from "./keeper.js";
import { DemoKeeper } from "./keeper.js";
import { DemoSender } from "./sender.js";
import { MNEMONIC_KEY, demoWallet } from "./wallet.js";

export function tonCenter(config: LunasConfig, secrets: Secrets): TonCenter {
  const apiKey = secrets["TONCENTER_KEY"] || undefined;
  const w = config.watcher;
  return new TonCenter({
    bases: { testnet: config.networks.testnet.toncenter, mainnet: config.networks.mainnet.toncenter },
    budget: new RateBudget(apiKey ? w.rps_with_key : w.rps_without_key),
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

export function chainFor(config: LunasConfig, api: TonCenter): Chain {
  if (config.watcher.chain === "fake") {
    const fake = new FakeChain();
    fake.setIndexLag(config.watcher.fake_index_lag_s * 1000);
    return fake;
  }
  return new TonCenterChain(api, { pageSize: config.watcher.page_size, lookbackMs: config.watcher.lookback_s * 1000 });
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
