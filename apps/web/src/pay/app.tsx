/// <reference lib="dom" />
// The pay page (/p/<shop>), PRD §4.6: amount, code, Pay with wallet (TON Connect), and outside Telegram for demo shops the
// demo wallet. Live through the shop's public stream; "Paid" only when the server's matcher said so (final on chain).
import { nanoToGram, t, type Messages } from "@lunas/shared";
import { useEffect, useState } from "preact/hooks";
import { demoPay, PayError, watchShop } from "./api.js";
import { errorKey, lateNotice, payOptions, screenOf, showOffline, timeLeft, type ChargeView, type Lang, type PayOptions, type PublicView } from "./model.js";
import { payWithWallet } from "./wallet.js";

export interface PayProps {
  readonly shopId: string;
  readonly lang: Lang;
  readonly messages: Messages;
  readonly inTelegram: boolean;
}

type Busy = "wallet" | "demo" | null;

export function PayPage({ shopId, lang, messages: m, inTelegram }: PayProps) {
  const [view, setView] = useState<PublicView | null | "not_found">(null);
  const [link, setLink] = useState(true);
  const [sentFor, setSentFor] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [skew, setSkew] = useState(0);

  useEffect(
    () =>
      watchShop(shopId, {
        onView: (v) => {
          setSkew(v.serverTime - Date.now());
          setView(v);
        },
        onMissing: () => {
          setView("not_found");
          setLink(true);
        },
        onLink: setLink,
      }),
    [shopId],
  );
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const screen = screenOf(view, sentFor);
  const late = lateNotice(view, screen);
  const v = typeof view === "object" && view !== null ? view : null;
  const asset = t(m, v?.shop.network === "mainnet" ? "asset.main" : "asset.test");

  async function pay(kind: Exclude<Busy, null>, charge: ChargeView): Promise<void> {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "demo") await demoPay(shopId);
      else await payWithWallet(charge);
      setSentFor(charge.id);
    } catch (e) {
      setError(e instanceof PayError ? errorKey(e.code) : "pay.error.wallet");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div class="pay">
      <header class="pay__top">
        <a class="brand" href={lang === "ms" ? "/ms/" : "/"}>
          <img src="/favicon.svg" width="28" height="28" alt="" />
          <span>{t(m, "app.name")}</span>
        </a>
        <a class="lang" href={`?lang=${t(m, "pay.lang_code")}`} hreflang={t(m, "pay.lang_code")}>
          {t(m, "pay.lang_switch")}
        </a>
      </header>
      <main id="main" class="ticket" aria-live="polite">
        {showOffline(view, link) && <p class="ticket__link">{t(m, "pay.offline")}</p>}
        {screen === "loading" && <p class="ticket__quiet">{t(m, "pay.loading")}</p>}
        {screen === "not_found" && <p class="ticket__quiet">{t(m, "pay.not_found")}</p>}
        {v && screen !== "loading" && <p class="ticket__to">{t(m, "pay.to", { shop: v.shop.name })}</p>}
        {v && screen === "nothing" && <p class="ticket__quiet">{t(m, "pay.nothing")}</p>}
        {v && screen === "expired" && <p class="ticket__quiet">{t(m, "pay.expired")}</p>}
        {v?.charge && (screen === "open" || screen === "sent") && (
          <Charge
            m={m}
            charge={v.charge}
            asset={asset}
            left={v.charge.expiresAt - (now + skew)}
          />
        )}
        {late !== null && (
          <p class="ticket__late" role="status">
            {t(m, "pay.late", { lag: late })}
          </p>
        )}
        {v?.charge && screen === "open" && (
          <Actions
            m={m}
            busy={busy}
            options={payOptions(v.shop, inTelegram, v.telegramUrl)}
            onPay={(kind) => void pay(kind, v.charge as ChargeView)}
          />
        )}
        {screen === "sent" && <p class="ticket__sent">{t(m, "pay.sent")}</p>}
        {error && (
          <p class="ticket__error" role="alert">
            {t(m, error)}
          </p>
        )}
        {v?.paid && screen === "paid" && (
          <div class="paid">
            <p class="paid__stamp">{t(m, "pay.paid")}</p>
            <p class="paid__detail">
              {t(m, "pay.paid_detail", { amount: nanoToGram(BigInt(v.paid.amountNano)), asset, shop: v.shop.name })}
            </p>
            {v.simulated ? (
              <p class="paid__sim">{t(m, "pay.simulated")}</p>
            ) : (
              <a class="paid__link" href={v.paid.explorerUrl} target="_blank" rel="noopener">
                {t(m, "pay.explorer")}
              </a>
            )}
          </div>
        )}
        {v && v.shop.network === "testnet" && screen !== "paid" && (
          <p class="ticket__testnet">{t(m, inTelegram ? "pay.testnet_note_tg" : "pay.testnet_note")}</p>
        )}
      </main>
      <footer class="pay__foot">
        <nav>
          <a href={lang === "ms" ? "/ms/" : "/"}>{t(m, "pay.what")}</a>
          <a href={t(m, "web.privacy_href")}>{t(m, "web.privacy")}</a>
          <a href={t(m, "web.terms_href")}>{t(m, "web.terms")}</a>
        </nav>
        <p>{t(m, "app.unofficial")}</p>
      </footer>
    </div>
  );
}

function Charge({ m, charge, asset, left }: { m: Messages; charge: ChargeView; asset: string; left: number }) {
  const received = BigInt(charge.receivedNano);
  return (
    <div class="charge">
      <p class="charge__amount">
        <span class="visually-hidden">{t(m, "pay.amount")} </span>
        <span class="charge__num">{nanoToGram(BigInt(charge.amountNano))}</span>
        <span class="charge__unit">{asset}</span>
      </p>
      {received > 0n && (
        <p class="charge__part">
          {t(m, "pay.part", { received: nanoToGram(received), rest: nanoToGram(BigInt(charge.restNano)), asset })}
        </p>
      )}
      <dl class="charge__code">
        <dt>{t(m, "pay.code")}</dt>
        <dd>{charge.code}</dd>
      </dl>
      <p class="charge__note">{t(m, "pay.code_note")}</p>
      <p class="charge__left">
        <time>{t(m, "pay.expires", { time: timeLeft(left) })}</time>
      </p>
    </div>
  );
}

function Actions(p: {
  m: Messages;
  busy: Busy;
  options: PayOptions;
  onPay: (kind: "wallet" | "demo") => void;
}) {
  const { m, busy, options } = p;
  return (
    <div class="actions">
      {options.wallet && (
        <button class="btn btn--primary" type="button" disabled={busy !== null} onClick={() => p.onPay("wallet")}>
          {busy === "wallet" ? t(m, "pay.sending") : t(m, "pay.with_wallet")}
        </button>
      )}
      {options.demo && (
        <>
          <button class="btn btn--demo" type="button" disabled={busy !== null} onClick={() => p.onPay("demo")}>
            {busy === "demo" ? t(m, "pay.sending") : t(m, "pay.with_demo_wallet")}
          </button>
          <p class="actions__note">{t(m, "pay.demo_note")}</p>
        </>
      )}
      {options.telegram && (
        <a class="actions__tg" href={options.telegram} target="_blank" rel="noopener">
          {t(m, "pay.open_telegram")}
        </a>
      )}
    </div>
  );
}
