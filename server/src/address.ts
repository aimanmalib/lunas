// One canonical address form for the matcher (ADR-0016): raw `0:<64 hex>`. Wallets show the user-friendly form; we accept either.
import { Address } from "@ton/core";
import type { Network } from "@lunas/shared";

/** Raw form, lower-case hex. Throws on anything that is not a TON address. */
export function canonicalAddress(input: string): string {
  return Address.parse(input.trim()).toRawString();
}

export function isAddress(input: string): boolean {
  try {
    canonicalAddress(input);
    return true;
  } catch {
    return false;
  }
}

/** Receiving form a wallet shows: non-bounceable, URL-safe, test-only flag on testnet. */
export function displayAddress(raw: string, network: Network): string {
  return Address.parse(raw).toString({ testOnly: network === "testnet", bounceable: false, urlSafe: true });
}
