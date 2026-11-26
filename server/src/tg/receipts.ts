// Bot receipts (PRD §4.6): every PAID, and every transfer the glasses would show as received, goes to the chats linked to the
// shop. When no glasses app holds the shop's stream the receipt starts with "Glasses app closed" — the second channel when a
// phone suspends the Even app. Only events already decided by the matcher arrive here, so a receipt never invents a PAID.
import { assetLabel, nanoToGram, t } from "@lunas/shared";
import type { Messages, Network } from "@lunas/shared";
import type { Bus, LiveEvent } from "../bus.js";
import type { Shop, Store } from "../db/store.js";

interface PaymentJson {
  readonly hash: string;
  readonly from: string;
  readonly amountNano: string;
  readonly comment: string | null;
  readonly simulated: boolean;
}

export interface ReceiptDeps {
  readonly bus: Bus;
  readonly store: Store;
  readonly messages: (locale: string) => Messages;
  readonly explorer: (network: Network) => string;
  readonly send: (chatId: string, text: string) => Promise<void>;
  readonly onError: (e: unknown) => void;
}

/** The receipt text for one live event, or null when the event is not a payment. */
export function receiptText(m: Messages, shop: Shop, e: LiveEvent, glassesOpen: boolean, explorer: string): string | null {
  let key: string;
  let payment: PaymentJson;
  if (e.kind === "paid") {
    key = "bot.receipt.paid";
    payment = (e.data as { payment: PaymentJson }).payment;
  } else if (e.kind === "received") {
    const d = e.data as { payment: PaymentJson; late: boolean };
    key = d.late ? "bot.receipt.late" : "bot.receipt.received";
    payment = d.payment;
  } else {
    return null;
  }
  const vars = {
    amount: nanoToGram(BigInt(payment.amountNano)),
    asset: assetLabel(m, shop.network),
    shop: shop.name,
    code: payment.comment ?? "",
    from: payment.from,
  };
  const lines: string[] = [];
  if (!glassesOpen) lines.push(t(m, "bot.receipt.glasses_closed", vars));
  lines.push(t(m, key, vars));
  if (payment.simulated) lines.push(t(m, "bot.receipt.simulated"));
  else lines.push(t(m, "bot.receipt.explorer", { url: `${explorer}/transaction/${payment.hash}` }));
  return lines.join("\n");
}

/** Starts sending receipts; returns the stop function. Sending is fire-and-forget: the payment path never waits for Telegram. */
export function attachReceipts(d: ReceiptDeps): () => void {
  return d.bus.tap((shopId, e) => {
    if (e.kind !== "paid" && e.kind !== "received") return;
    const chats = d.store.chatsOf(shopId);
    const shop = chats.length > 0 ? d.store.shop(shopId) : null;
    if (!shop) return;
    const text = receiptText(d.messages(shop.locale), shop, e, d.bus.hasDevice(shopId), d.explorer(shop.network));
    if (text === null) return;
    for (const chat of chats) d.send(chat, text).catch(d.onError);
  });
}
