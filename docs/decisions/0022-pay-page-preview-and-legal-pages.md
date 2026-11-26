# ADR-0022: pay page, browser preview, privacy and terms

Date: 2026-11-27 · Status: accepted

## Context

PRD §4.5–4.6 and §4.15, with review amendments R1 and R3: a customer pays a charge at `/p/<shop>` from their own wallet through TON
Connect; outside Telegram a demo shop also offers the server's demo wallet; inside a Telegram Mini App the only way to pay is
TON Connect (Telegram bot terms §7). PRD §4.2 asks for a browser preview that is the same glasses app with a canvas adapter.
Privacy and terms pages in English and Malay, and a strict page CSP.

## Decision

- **Public view and stream.** `GET /api/shops/:id/public` (moved to `server/src/http/public.ts`) returns the shop, the open
  charge with a `payload` (base64 BoC of the text comment carrying the code, built on the server so the page needs no TON
  library) and, for `web.receipt_s` after the last payment, a receipt with the explorer link. `GET /api/shops/:id/stream`
  pushes the same view on every bus event for the shop. No token: everything in it is on the chain or printed on the charge.
  An open public stream makes the watcher poll that shop at the fast rate, which is what a waiting customer needs.
- **Pay page** (`apps/web/pay.html` + `src/pay/`): Preact (PRD §4.2), language from `?lang=`, then the Telegram user, then the
  browser. "Pay with wallet" loads `@tonconnect/ui` only when tapped, sets the connection network to the shop's network and
  asks the wallet for one message (rest due, shop address, code payload). "Paid" appears only when the server's matcher
  published it (final on chain, PRD §4.7); the fake chain labels it `SIMULATED`. The demo button is decided by `payOptions()`:
  demo shops only, and **not rendered** when `Telegram.WebApp.initData` is present (unit test + Playwright with a fake Telegram
  object). The wallet's signed message is not posted back: matching never depended on it.
- **Telegram theme**: `html.tg` maps the page tokens to `--tg-theme-*` set by Telegram's own script.
- **Preview** (`apps/g2/preview.html`, served at `/preview/` and `/preview/<shop>`): the glasses app `Controller` with a
  `CanvasDisplay` (second adapter of the `Display` interface) and buttons/keys for the touch pad, plus the phone side. It
  registers its own demo device and moves the URL to `/preview/<its shop>`; a shop id that belongs to another browser is not
  mirrored (the preview always shows its own shop). It is labelled "Browser preview, not the Even simulator".
- **Static pages**: landing, privacy and terms are templates filled at build time per language, with shared partials. Legal
  text lives in `locales/`; the retention days and the contact address come from `config/lunas.toml`
  (`data.demo_retention_days`, `links.contact_email` = the public company address on sasateguh.com).
- **CSP** on every page: `'self'` plus the lists in `config [web.csp]`. TON Connect talks to wallet bridges and the wallet
  registry on HTTPS hosts that change with the wallet list, so `connect-src` and `img-src` allow `https:`; scripts stay
  `'self'` plus `https://telegram.org`; `frame-ancestors` allows Telegram Web. Inline styles are allowed because TON Connect UI
  and the Telegram script set them at run time. JSON API responses carry no page CSP.

## Consequences

- One more public endpoint per shop; it is covered by the per-IP rate limit like every route.
- The pay page bundle is small; the TON Connect chunk (~510 kB) loads on demand.
- The bot (P3a) will distinguish "glasses connected" from "a pay page is open" if the "glasses app closed" alert needs it.

## Undo

Remove the `/p/`, `/preview/`, `/privacy`, `/terms` routes from `pages.ts`; the landing and the API keep working.
