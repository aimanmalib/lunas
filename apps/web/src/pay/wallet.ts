/// <reference lib="dom" />
// Pay with the customer's own wallet through TON Connect (Gram Wallet and Telegram Wallet sit at the top of the official list).
// The UI library is loaded only when needed. The wallet signs one message: the rest due, to the shop address, with the
// charge code as text comment (payload built by the server). Lunas never sees a key; the chain confirms the payment.
import type { TonConnectUI } from "@tonconnect/ui";
import { chainId, type ChargeView } from "./model.js";

let ui: Promise<TonConnectUI> | null = null;

function connector(network: ChargeView["network"]): Promise<TonConnectUI> {
  ui ??= import("@tonconnect/ui").then(({ TonConnectUI, THEME }) => {
    const c = new TonConnectUI({
      manifestUrl: `${location.origin}/tonconnect-manifest.json`,
      uiPreferences: { theme: THEME.DARK },
    });
    c.setConnectionNetwork(chainId(network));
    return c;
  });
  return ui;
}

/** Resolves once a wallet is connected; rejects when the picker closes without one. */
function connected(c: TonConnectUI): Promise<void> {
  return new Promise((resolve, reject) => {
    const offStatus = c.onStatusChange((w) => {
      if (!w) return;
      offStatus();
      offModal();
      resolve();
    });
    const offModal = c.onModalStateChange((s) => {
      if (s.status === "closed" && s.closeReason === "action-cancelled" && !c.connected) {
        offStatus();
        offModal();
        reject(new Error("cancelled"));
      }
    });
  });
}

export async function payWithWallet(charge: ChargeView): Promise<void> {
  const c = await connector(charge.network);
  await c.connectionRestored;
  if (!c.connected) {
    const ready = connected(c);
    await c.openModal();
    await ready;
  }
  await c.sendTransaction({
    validUntil: Math.floor(charge.expiresAt / 1000),
    network: chainId(charge.network),
    messages: [{ address: charge.address, amount: charge.restNano, payload: charge.payload }],
  });
}
