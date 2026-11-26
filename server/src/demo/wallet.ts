// The two demo wallets (PRD §4.9): wallet v5r1 on TON testnet, owned by this project, never holding real money.
import type { Address } from "@ton/core";
import { mnemonicNew, mnemonicToPrivateKey, mnemonicValidate } from "@ton/crypto";
import { WalletContractV5R1 } from "@ton/ton";

export type DemoRole = "merchant" | "customer";
export const DEMO_ROLES: readonly DemoRole[] = ["merchant", "customer"];

/** Secret key names in state/secrets.env. */
export const MNEMONIC_KEY: Readonly<Record<DemoRole, string>> = {
  merchant: "DEMO_MERCHANT_MNEMONIC",
  customer: "DEMO_CUSTOMER_MNEMONIC",
};

/** TON testnet global id; v5r1 wallet ids (and so addresses) differ per network. */
export const TESTNET_GLOBAL_ID = -3;

export async function newMnemonic(): Promise<string> {
  return (await mnemonicNew(24)).join(" ");
}

export async function isValidMnemonic(mnemonic: string): Promise<boolean> {
  const words = mnemonic.trim().split(/\s+/);
  return words.length === 24 && (await mnemonicValidate(words));
}

export async function demoWallet(mnemonic: string): Promise<WalletContractV5R1> {
  if (!(await isValidMnemonic(mnemonic))) throw new Error("demo wallet mnemonic is not a valid 24-word TON mnemonic");
  const key = await mnemonicToPrivateKey(mnemonic.trim().split(/\s+/));
  return WalletContractV5R1.create({
    workchain: 0,
    publicKey: key.publicKey,
    walletId: { networkGlobalId: TESTNET_GLOBAL_ID },
  });
}

/** User-friendly testnet address, non-bounceable (the form wallets show for receiving). */
export function testnetAddress(address: Address): string {
  return address.toString({ testOnly: true, bounceable: false, urlSafe: true });
}
