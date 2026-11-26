/// <reference lib="dom" />
// Pay page client: one public stream per shop (the same view as GET /api/shops/:id/public, pushed on every change) and the
// demo wallet button. No token: everything here is public.
import type { PublicView } from "./model.js";

export class PayError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export interface Watch {
  readonly onView: (v: PublicView) => void;
  readonly onMissing: () => void;
  readonly onLink: (up: boolean) => void;
}

/** Live view of one shop. EventSource reconnects by itself; a missing shop is checked once with a plain GET. */
export function watchShop(shopId: string, w: Watch): () => void {
  const base = `/api/shops/${encodeURIComponent(shopId)}`;
  const es = new EventSource(`${base}/stream`);
  es.addEventListener("public", (e) => {
    w.onLink(true);
    w.onView(JSON.parse((e as MessageEvent<string>).data) as PublicView);
  });
  es.addEventListener("error", () => {
    w.onLink(false);
    void fetch(`${base}/public`).then((r) => {
      if (r.status === 404) {
        es.close();
        w.onMissing();
      }
    }, () => undefined);
  });
  return () => es.close();
}

/** Asks the server's demo customer wallet to pay the shop's open charge (real testnet transfer, demo shops only). */
export async function demoPay(shopId: string): Promise<void> {
  const r = await fetch("/api/demo/pay", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ shopId }),
  });
  if (r.status === 202) return;
  const body = (await r.json().catch(() => ({}))) as { error?: string };
  // The demo wallet already sent for this charge: the page simply waits for the chain like any sent payment.
  if (body.error === "already_sent") return;
  throw new PayError(body.error ?? "internal");
}
