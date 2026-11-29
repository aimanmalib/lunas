<p align="center"><img src="brand/logo.svg" alt="Lunas" width="96"></p>

# Lunas

[![CI](https://github.com/aimanmalib/lunas/actions/workflows/ci.yml/badge.svg)](https://github.com/aimanmalib/lunas/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**See `PAID` in your glasses. Keep your eyes on the customer.**
By Aiman Malib · [Bahasa Melayu](README.ms.md) · Demo: https://lunas.sasateguh.com

Lunas is a glasses app for Even Realities G2 with a small server, a pay page and a Telegram bot. The seller charges an
amount with two taps on the glasses. The customer pays from a TON wallet. When the transfer is final on TON testnet, the lens
says `PAID`, and the seller never looks down at a phone. A paired Telegram chat gets a receipt for every sale.

Built for the Heads Up: Even Realities Hackathon: Track 02 (Crypto and DeFi, Gram Wallet) and Track 01 (Messaging and News,
Telegram).

> Unofficial. Lunas is not affiliated with Even Realities, Telegram, Gram Wallet or TON.
>
> Testnet amounts are tiny on purpose. Nothing here moves mainnet funds.

<p align="center">
  <img src="docs/screens/waiting.png" alt="Lens in the Even Hub simulator: WAITING, the amount, a four-character code and a countdown" width="420">
  <img src="docs/screens/paid.png" alt="Lens in the Even Hub simulator: PAID in large type with the amount" width="420">
</p>
<p align="center"><sub>Even Hub simulator frames, 576 × 288. The PAID frame comes from a real TON testnet transfer.</sub></p>

## The problem

A seller hands over a coffee and then looks down: pick up the phone, open the wallet, find the payment, look up again. The
customer waits and the queue grows. A screenshot that says "sent" proves nothing.

Shops already pay to solve this moment without a screen. In Malaysia, Touch 'n Go launched the TNG Soundbox in December
2022: it "will play an audio clip announcing the amount and the source of the payment", and the device alone was RM59.50
([SoyaCincau, 20 Dec 2022](https://soyacincau.com/2022/12/20/tng-soundbox-alert-audio-merchant-payment-qr-ewallet/)).
In India, Paytm describes "hearing instant payment confirmations through Soundbox devices" in everyday shops
([Paytm blog](https://paytm.com/blog/payments/how-paytm-pioneered-mobile-payments-qr-and-soundbox-in-india/)). A speaker
works, but everyone in the queue hears your sales. Glasses can tell only the seller.

## Who it is for

People who sell face to face and get paid in a TON wallet: a coffee counter, a market stall, an event booth, a tutor. The
demo shop is in Malaysia, so it sells Kopi O and Teh Tarik. No users or pilots yet; this is a hackathon build.

## Try it

| Way | What you need | Chain | What you see |
|---|---|---|---|
| Browser preview: https://lunas.sasateguh.com/preview/ | A browser | TON testnet | The lens frame drawn in the browser, a demo shop and its pay page. Tap twice to charge, press "Simulate a customer (testnet)", and a real testnet transfer turns the lens to `PAID`. |
| Even Hub simulator: `npx @evenrealities/evenhub-simulator https://lunas.sasateguh.com/g2/` | Node 22 | TON testnet | The glasses app itself in Even's simulator |
| Telegram: [@lunas_pay_bot](https://t.me/lunas_pay_bot) | A Telegram account | TON testnet | In the browser preview, press Pair shop under "Glasses menu" and send `/pair <code>` to the bot. Every `PAID` after that arrives in the chat as a receipt. `/delete` removes the shop. |
| Your machine: `demo/run.sh` | Docker | Offline fake chain | The same pages and app on `http://localhost:8787`; every PAID is labelled `SIMULATED` |

One command from a fresh clone:

```sh
git clone https://github.com/aimanmalib/lunas && cd lunas && demo/run.sh
# then open http://localhost:8787/preview/ ; stop with: demo/run.sh stop
```

For real G2 glasses, `scripts/evenhub.sh pack` builds `dist/ehpk/lunas.ehpk`, and `docs/qr-g2.png` encodes
`https://lunas.sasateguh.com/g2/`. Neither has been tried on hardware yet (see Limits).

## How it works

```
Even G2 ⇄ Even app (WebView)  apps/g2  ──HTTPS + SSE──┐        ┌── apps/web  /p/<shop>  customer's phone (browser or Telegram)
                                                      ▼        ▼
                                  server (Node 22, Fastify, SQLite) ──► Telegram Bot API (@lunas_pay_bot)
                                                      │
                                                      └──► TON Center API v3, testnet
```

1. **Arm.** The seller taps on `READY` and taps a preset. The last amount sold is listed first, so a repeat sale is tap, tap.
   The server opens a charge with a four-character code.
2. **Pay.** The lens shows the amount, the code and a countdown. The customer opens the pay page (QR, link or the bot) and
   the page asks their wallet, through TON Connect, for a transfer to the shop address with the code as the comment. Any
   wallet can also pay by typing the address, amount and code by hand.
3. **Match.** The server reads TON testnet. Only a final transfer to the shop address, with exactly that code and at least
   the full amount, turns the charge `PAID`. Less shows what is still due and stays unpaid. A transfer after expiry is
   recorded as late and never shows `PAID`.
4. **Tell.** The lens shows `PAID` in large type, then goes back to `READY`. A paired Telegram chat gets a receipt.

More in [`docs/architecture.md`](docs/architecture.md).

## Telegram

G2 shows one app at a time, and an app that is not open cannot show anything. So the lens is the first channel and Telegram is
the second, in one flow with the payment:

- **Pair.** Pair shop on the glasses shows a 6-digit code. `/pair <code>` in [@lunas_pay_bot](https://t.me/lunas_pay_bot) links
  that chat to the shop. The code works once, expires, and guesses are limited per chat (tests in
  [`server/src/tg/bot.test.ts`](server/src/tg/bot.test.ts)).
- **Receipts.** Every `PAID` arrives in the chat with the amount, the code, the payer and a link to the testnet transfer. When
  no glasses app is open for the shop, the receipt starts with "Glasses app closed", so a sale is not missed while the phone
  has paused the glasses app.
- **Pay inside Telegram.** A shop's link `t.me/lunas_pay_bot?start=shop_<id>` gets a shop card with a Pay button that opens the
  pay page as a Mini App. Inside Telegram the page offers only Pay with wallet (TON Connect); the demo wallet button is never
  shown there. The server checks the Mini App's signed launch data before it pairs a chat from the Mini App.
- **Leave.** `/delete` removes the shop, its charges and payments.

Measured in a real chat, with message ids: the `telegram` block of [`docs/measured.md`](docs/measured.md). Code:
`server/src/tg`, ADR-0025 and ADR-0042.

## Read and write on the lens

Input is the G2 touchpad or the R1 ring; both send the same events.

| Screen | Tap | Double tap | Scroll |
|---|---|---|---|
| `READY` | open the preset list | exit dialog | – |
| Preset list | charge the selected amount | back to `READY` | move the selection |
| `WAITING` | – | ask to cancel | – |
| Cancel? | cancel the charge | keep waiting | – |
| Short payment | back to `WAITING` | ask to cancel | – |
| `PAID`, expired, received | back to `READY` | – | – |

There is no voice input in this build: the lens never asks you to speak.

## Judging criteria: where to look

| Criterion (weight) | Where to look |
|---|---|
| Usefulness on G2 (30%) | The problem above; the browser preview; `docs/screens/` |
| Read and write (25%) | The input table above; H4 in `docs/measured.md` (two taps from `READY` to an armed charge) |
| Technical execution (20%) | `docs/measured.md` (H1, H2, H3, H8, H9, payment states), `docs/architecture.md`, `docs/decisions/`, CI |
| UX for display and voice (15%) | `docs/screens/`, `docs/DESIGN.md`, ADR-0027 (large type on the lens) |
| Business potential and safety (10%) | `docs/safety.md`, `/privacy`, "Who it is for", "Limits" |

## What we measured

Every number here comes from [`docs/measured.md`](docs/measured.md); each block there is written by the script it names.

- **Core loop on TON testnet (H2):** 30 of 30 demo payments reached `PAID`. Median 2.7 s, 90th percentile 3.3 s, from TON
  Center accepting the signed transfer to the `paid` event. Each run links to its transaction. These times, and the Gram
  Wallet ones below, hold when the TON Center testnet index is current.
- **Gram Wallet itself:** 3 of 3 payments sent from Gram Wallet web in testnet mode reached `PAID` (7.2, 3.1 and 4.4 s from
  sending). They went through its Send screen with the code as the comment, not through TON Connect: the web build has no
  TON Connect entry (ADR-0026).
- **TON Connect from a browser wallet:** 3 of 3 payments from Keeper Web (a testnet account holding the same demo customer
  wallet) reached `PAID` through TON Connect from the pay page (5.9, 7.6 and 5.7 s from Confirm in the wallet). Gram Wallet
  through TON Connect is not measured (ADR-0039).
- **Payment states on testnet:** 5 of 5 cases behaved as specified: exact amount, short then the rest, wrong code, paid twice,
  and paid after expiry. Each links to its transactions.
- **When the index falls behind:** on 26 Nov the TON Center testnet index fell minutes behind. Six payments were seen 84 to
  253 s after they landed, and two that were paid in time never showed `PAID` because the charge had already closed. Since
  then a charge closes by chain time, the lens and pay page say the network is running late, and the server reads a second
  TON Center source while the index lags.
- **Telegram in a real chat:** `/pair` with the glasses' code linked the chat; a receipt arrived 0.25 s after `PAID` reached
  the glasses stream; with the glasses app closed the receipt started with "Glasses app closed"; the Mini App's Telegram-signed
  launch data was accepted and refused once altered.
- **No false PAID (H3):** 1,760 matcher cases, 0 false `PAID`, 0 missed.
- **Lens (H1, H4):** the hosted app boots in a clean simulator 3 of 3 times; two taps arm a charge 5 of 5 times.
- **Fresh clone (H8):** `demo/run.sh` came up and paid a simulated charge 2 of 2 times.
- **Reviewer checklist (H9):** 7 of 7 checks pass on the packed `.ehpk`.

## Tests

```sh
nvm use                         # Node 22
npm ci
bash scripts/gerbang-ujian.sh   # lint, type check, unit and property tests, build
scripts/sim.sh build && scripts/sim.sh flow   # the glasses app in the Even Hub simulator (Docker)
```

How each number is reproduced is in [`docs/demo-notes.md`](docs/demo-notes.md).

## Safety

Testnet only, and amounts are labelled "test GRAM". Lunas never holds a customer's funds or keys: the customer signs in their
own wallet and the transfer goes straight to the shop address. No language model touches the money path. "Simulate a
customer" pays from a test wallet that belongs to Lunas, and that button is not shown inside Telegram. The bot sends a receipt
only for a payment the matcher already decided, so it cannot announce a `PAID` the chain did not make. Threats and what stops
them: [`docs/safety.md`](docs/safety.md).

## Limits

- **Not tested on real G2 glasses.** Everything on the lens was measured in the Even Hub simulator and the browser preview.
  The `.ehpk` and the QR have not been tried on a device.
- **A locked phone may pause the glasses app**, and G2 shows one app at a time, so the seller keeps Lunas open during a shift.
  A paired Telegram chat is the second channel.
- **No TON Connect payment from Gram Wallet is measured yet.** TON Connect was measured with Keeper Web on a testnet account;
  the measured Gram Wallet payments used its Send screen. A TON Connect payment from Gram Wallet needs its phone app.
- **The Telegram check used an MTProto client, not the Telegram app.** A real account (the author's) was driven by Telethon
  on the server, and the Mini App page was loaded with real Telegram launch data in WebKit, not inside the Telegram app. No
  payment was made from inside the Mini App: the measured payments are the demo wallet, Gram Wallet's Send screen and
  TON Connect from Keeper Web in a browser.
- **The demo depends on a third-party index.** Lunas sees a payment when TON Center's testnet index has it. When that index
  lags, `PAID` is late by the same amount and the lens shows "running late" instead of `PAID`.
- **A pasted shop address is not verified** as belonging to the seller.
- The browser preview is not the glasses, and offline mode is a simulation. Details in [`docs/demo-notes.md`](docs/demo-notes.md).

## Feature requests

Three things we ran into while building, each with what we tried and what it cost: [`docs/feature-requests.md`](docs/feature-requests.md).

1. Gram Wallet web: a way to answer TON Connect.
2. Even Hub: large text for one-word status screens.
3. Even Hub simulator: shell errors reported as app errors.

## Repository layout

| Path | What |
|---|---|
| `apps/g2` | glasses app and browser preview (Vite, TypeScript, Even Hub SDK) |
| `apps/web` | landing, pay page, privacy and terms |
| `server` | Fastify server: shops, charges, matcher, testnet watcher, SSE, Telegram bot webhook and pairing |
| `packages/shared` | pure functions: amounts in nanograms, i18n, matcher, screen state |
| `config/lunas.toml` | every value that may change (timeouts, demo limits, presets, endpoints) |
| `locales/` | every word shown to a person, English and Malay |
| `demo/run.sh` | the server image on localhost with an offline fake chain |
| `docs/decisions/` | architecture decision records |

## What existed before Nov 23

A written plan and research notes (event rules, SDK and TON Connect documentation reading). No code. The repository was
created during the hackathon; the first commit is `889cbf8` at 2026-11-26 14:54 UTC, and all code was written after that.

## AI disclosure

Lunas was planned and built with Claude Code, including the official everything-evenhub skills from Even Realities as SDK reference.
The demo video is narrated with an AI clone of my own voice (ElevenLabs). No language model runs inside the product: amounts are
parsed by fixed rules and payments are matched by exact code. Every number in this README comes from docs/measured.md.
More in [`AI_USAGE.md`](AI_USAGE.md).

## License

MIT. See [`LICENSE`](LICENSE). Contributions: [`CONTRIBUTING.md`](CONTRIBUTING.md) · security reports: [`SECURITY.md`](SECURITY.md).
