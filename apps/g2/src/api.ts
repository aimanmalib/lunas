/// <reference lib="dom" />
// HTTP + SSE client for the Lunas server (PRD §4.10). The device token goes in a header; the read-only stream token in the
// EventSource URL (EventSource cannot send headers). Nothing here is logged.
import type { ChainLagJson, ChargeJson, PaidJson, ReceivedJson, ShopJson, StateJson } from "./wire.js";

/** POST /api/voice: the words heard, the amount (null = nothing understood) and, for an order by item name, what it named. */
export interface VoiceResult {
  readonly text: string;
  readonly amountNano: string | null;
  readonly label?: string | null;
}

export interface Registered {
  readonly deviceToken: string;
  readonly streamToken: string;
  readonly shop: ShopJson;
}

export type StreamEvent =
  | { readonly kind: "state"; readonly data: StateJson }
  | { readonly kind: "charge"; readonly data: ChargeJson }
  | { readonly kind: "paid"; readonly data: PaidJson }
  | { readonly kind: "received"; readonly data: ReceivedJson }
  | { readonly kind: "paired"; readonly data: Record<string, never> }
  | { readonly kind: "chain_lag"; readonly data: ChainLagJson };

export interface StreamHandlers {
  readonly onOpen: () => void;
  readonly onEvent: (e: StreamEvent) => void;
  readonly onError: () => void;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
  }
}

export interface Api {
  register(locale: "en" | "ms"): Promise<Registered>;
  /** null = the token is unknown to the server (shop purged): register again. */
  state(deviceToken: string): Promise<StateJson | null>;
  createCharge(deviceToken: string, amountNano: bigint): Promise<ChargeJson>;
  cancelCharge(deviceToken: string, id: string): Promise<ChargeJson>;
  demoPay(shopId: string): Promise<void>;
  /** 6-digit code for the PAIR screen; the merchant sends it to the bot (503 = no bot on this server). */
  pairCode(deviceToken: string): Promise<{ readonly code: string; readonly expiresAt: number }>;
  stream(streamToken: string, h: StreamHandlers): () => void;
  /** What the merchant said (PCM, 16 kHz mono s16le) → the amount, or null when no amount was heard (ADR-0046). */
  voice(deviceToken: string, pcm: Uint8Array): Promise<VoiceResult>;
}

const KINDS = ["state", "charge", "paid", "received", "paired", "chain_lag"] as const;

export class HttpApi implements Api {
  constructor(private readonly origin: string) {}

  private async call<T>(method: string, path: string, token: string | null, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (token) headers["authorization"] = `Bearer ${token}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(`${this.origin}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new ApiError(res.status, json.error ?? "http_error");
    return json as T;
  }

  register(locale: "en" | "ms"): Promise<Registered> {
    return this.call("POST", "/api/devices", null, { locale });
  }

  async state(deviceToken: string): Promise<StateJson | null> {
    try {
      return await this.call<StateJson>("GET", "/api/state", deviceToken);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  }

  createCharge(deviceToken: string, amountNano: bigint): Promise<ChargeJson> {
    return this.call("POST", "/api/charges", deviceToken, { amountNano: amountNano.toString() });
  }

  cancelCharge(deviceToken: string, id: string): Promise<ChargeJson> {
    return this.call("POST", `/api/charges/${encodeURIComponent(id)}/cancel`, deviceToken, {});
  }

  async demoPay(shopId: string): Promise<void> {
    await this.call("POST", "/api/demo/pay", null, { shopId });
  }

  async voice(deviceToken: string, pcm: Uint8Array): Promise<VoiceResult> {
    const res = await fetch(`${this.origin}/api/voice`, {
      method: "POST",
      headers: { authorization: `Bearer ${deviceToken}`, "content-type": "application/octet-stream" },
      body: new Uint8Array(pcm),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string; text?: string; amountNano?: string | null; label?: string };
    if (!res.ok) throw new ApiError(res.status, json.error ?? "http_error");
    return { text: json.text ?? "", amountNano: json.amountNano ?? null, label: typeof json.label === "string" ? json.label : null };
  }

  pairCode(deviceToken: string): Promise<{ readonly code: string; readonly expiresAt: number }> {
    return this.call("POST", "/api/pair/code", deviceToken, {});
  }

  stream(streamToken: string, h: StreamHandlers): () => void {
    const es = new EventSource(`${this.origin}/api/stream?t=${encodeURIComponent(streamToken)}`);
    es.onopen = h.onOpen;
    es.onerror = h.onError;
    for (const kind of KINDS) {
      es.addEventListener(kind, (ev) => {
        try {
          h.onEvent({ kind, data: JSON.parse((ev as MessageEvent<string>).data) } as StreamEvent);
        } catch {
          console.warn("[lunas] bad stream event", kind);
        }
      });
    }
    return () => es.close();
  }
}
