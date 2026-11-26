// Minimal read-only TON Center v3 calls used by the operator scripts. The full watcher (rate budget, backoff) is P1c.
import { z } from "zod";

const walletState = z.object({ balance: z.string().regex(/^\d+$/), status: z.string() });

export interface Balance {
  readonly nano: bigint;
  readonly status: string;
}

/** Balance in nanograms for one address. Without an API key TON Center allows about 1 request per second (ADR-0009). */
export async function fetchBalance(base: string, address: string, apiKey?: string): Promise<Balance> {
  const url = `${base.replace(/\/$/, "")}/walletInformation?address=${encodeURIComponent(address)}&use_v2=false`;
  const headers: Record<string, string> = { accept: "application/json" };
  if (apiKey) headers["X-API-Key"] = apiKey;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (res.status === 404) return { nano: 0n, status: "uninit" };
  if (!res.ok) throw new Error(`TON Center answered HTTP ${res.status}`);
  const body = walletState.parse(await res.json());
  return { nano: BigInt(body.balance), status: body.status };
}
