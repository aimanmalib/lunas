// TON Center API v3 over fetch, every request through the shared RateBudget. The API key (optional, state/secrets.env) travels in
// a header only, never in a URL, so it cannot reach an access log.
import type { Network } from "@lunas/shared";
import type { RateBudget } from "./budget.js";

export class ChainHttpError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(`TON Center answered HTTP ${status} on ${path}`);
  }
}

export interface TonCenterOptions {
  /** v3 base URL per network, from config/lunas.toml `[networks.*] toncenter`. */
  readonly bases: Readonly<Record<Network, string>>;
  readonly budget: RateBudget;
  readonly timeoutMs: number;
  readonly apiKey?: string | undefined;
  /** A 429 is retried this many times, waiting retryBaseMs, then twice that, and so on. Re-sending a signed BoC is safe. */
  readonly retries429?: number;
  readonly retryBaseMs?: number;
  readonly fetch?: typeof fetch;
  readonly sleep?: (ms: number) => Promise<void>;
}

export class TonCenter {
  private readonly doFetch: typeof fetch;

  constructor(private readonly o: TonCenterOptions) {
    this.doFetch = o.fetch ?? fetch;
  }

  /** The request budget, so a second client on the same host (v2 beside v3) can share it. */
  get budget(): RateBudget {
    return this.o.budget;
  }

  get(network: Network, path: string, params: Readonly<Record<string, string>>): Promise<unknown> {
    return this.request(network, `${path}?${new URLSearchParams(params).toString()}`, { method: "GET" });
  }

  post(network: Network, path: string, body: unknown): Promise<unknown> {
    return this.request(network, path, { method: "POST", body: JSON.stringify(body) });
  }

  private async request(network: Network, pathAndQuery: string, init: RequestInit): Promise<unknown> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (init.body !== undefined) headers["content-type"] = "application/json";
    if (this.o.apiKey) headers["X-API-Key"] = this.o.apiKey;
    const url = `${this.o.bases[network].replace(/\/$/, "")}${pathAndQuery}`;
    const sleep = this.o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    for (let attempt = 0; ; attempt += 1) {
      await this.o.budget.take();
      const res = await this.doFetch(url, { ...init, headers, signal: AbortSignal.timeout(this.o.timeoutMs) });
      if (res.ok) return res.json();
      if (res.status !== 429 || attempt >= (this.o.retries429 ?? 0)) {
        throw new ChainHttpError(res.status, pathAndQuery.split("?")[0] ?? "");
      }
      await sleep((this.o.retryBaseMs ?? 1000) * 2 ** attempt);
    }
  }
}
