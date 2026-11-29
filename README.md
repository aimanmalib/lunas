<p align="center"><img src="brand/logo.svg" width="96" height="96" alt="Lunas"></p>

<h1 align="center">Lunas (Unofficial)</h1>

<p align="center"><a href="https://github.com/aimanmalib/lunas/actions/workflows/ci.yml"><img src="https://github.com/aimanmalib/lunas/actions/workflows/ci.yml/badge.svg" alt="CI"></a> <a href="https://github.com/aimanmalib/lunas/releases/latest"><img src="https://img.shields.io/github/v/release/aimanmalib/lunas" alt="Latest release"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a></p>

<p align="center"><b>See <code>PAID</code> in your glasses. Keep your eyes on the customer.</b> · <i>Nampak <code>PAID</code> di cermin mata. Mata kekal pada pelanggan.</i><br>
<a href="https://youtu.be/JsDefaTcSno"><b>&#9654;&#xFE0E; demo video, 2 min 12 s</b></a> · <a href="https://lunas.sasateguh.com/preview/">try it in a browser</a> · <a href="https://t.me/lunas_pay_bot">Telegram bot</a> · <a href="#for-judges-two-minutes">for judges: two minutes</a> · <a href="docs/deck.pdf">slides, 9</a> · <a href="docs/measured.md">measured</a> · <a href="CHANGELOG.md">changelog</a> · <a href="README.ms.md">Bahasa Melayu</a> · Built in Malaysia by <a href="https://aimanmalib.com">Aiman Malib</a> · <a href="https://sasateguh.com">Sasa Teguh</a></p>

<p align="center">30 of 30 payments on TON testnet turned the lens to <code>PAID</code>, median 2.7 s after TON Center accepted the transfer. 12 of 12 spoken amounts and 18 of 18 spoken orders (“two teh tarik”) gave the right amount. A paired Telegram chat got the receipt 0.22 s after <code>PAID</code> (<a href="docs/measured.md">measured</a>).</p>

<p align="center"><img src="docs/images/lens-flow.gif" width="410" alt="Tap, tap: the Lunas lens in the Even Hub simulator goes from the ready screen to the preset list, arms a charge for 0.02 test GRAM with a code and a countdown, then shows PAID in large type"> <img src="docs/images/lens-order.gif" width="410" alt="Or say the order: the lens shows Listening, then Charge 0.06 test GRAM? with 2 x Teh tarik under it and tap yes, then waiting for 0.06 test GRAM, then PAID"></p>
<p align="center"><sub>Left: tap, tap (Even Hub simulator). Right: hold and say “two teh tarik”; the lens names the order, then one tap to confirm (browser preview; its microphone played a recorded voice; the wait is shortened). Both end in <code>PAID</code> from a real TON testnet transfer.</sub></p>

Lunas is a glasses app for Even Realities G2 with a small server, a pay page and a Telegram bot. The seller charges an
amount with two taps on the glasses. The customer pays from a TON wallet. When the transfer is final on TON testnet, the lens
says `PAID`, and the seller never looks down at a phone. A paired Telegram chat gets a receipt for every sale.

**What Lunas does that Even AI can't:** Even AI answers what you ask it; it does not watch a shop's wallet. Lunas watches the
TON chain for the payment that carries this charge's code and shows `PAID` only when that transfer is final.

Built for the Heads Up: Even Realities Hackathon: Track 02 (Crypto and DeFi, Gram Wallet) and Track 01 (Messaging and News,
Telegram).

> **Unofficial.** Lunas is not affiliated with Even Realities, Telegram, Gram Wallet or TON.
>
> Testnet amounts are tiny on purpose. Nothing here moves mainnet funds.

## For judges: two minutes

1. Open the browser preview: https://lunas.sasateguh.com/preview/. It draws the lens and runs a demo shop on TON testnet.
2. Tap twice on the touch pad buttons under the lens. `READY` shows the preset list, and the second tap arms a charge: the
   lens shows the amount, a four-character code and a countdown.
3. Keep watching the lens: about 3 s later the demo customer pays by itself (Auto-pay, on by default; untick it to press
   "Simulate a customer (testnet)" yourself). A real testnet transfer carrying the code reaches the shop and the lens turns `PAID`.
4. Voice: press "Say amount" and say "two teh tarik" (or "five cents"); the browser asks for the microphone. The lens asks
   "Charge 0.06 test GRAM?" with "2 x Teh tarik" under it, and a tap opens the charge.
5. Telegram: press Pair shop under "Glasses menu", send `/pair <code>` to [@lunas_pay_bot](https://t.me/lunas_pay_bot), and
   charge again. The receipt for that `PAID` arrives in the chat. `/delete` removes the shop.
6. The [2 min 12 s video](https://youtu.be/JsDefaTcSno) (also on the [demo site](https://lunas.sasateguh.com/#video-title) and [Google Drive](https://drive.google.com/file/d/1s5cjoMZsbZt5G_K_9nXqj1l37--9pMUQ/view?usp=sharing)) shows the same loop with Gram Wallet as the customer's wallet, a voice order and the Telegram receipt.

## Read and write on the lens

Every action is a tap on the G2 touch pad or the R1 ring (both send the same events), and the default is the sale you made
last: the last amount sold is listed first, so a repeat sale is tap, tap. For an amount that is not a preset, **hold and say it**:
"five cents", "zero point zero five". Or **say the order**: "two teh tarik" asks "Charge 0.06 test GRAM?" with "2 x Teh tarik"
under it, priced from the shop's own menu ([ADR-0048](docs/decisions/0048-voice-orders-by-item-name.md)). One tap opens the
charge; nothing is charged without that tap. Speech to text runs on the Lunas server (faster-whisper, no cloud service, its
prompt naming the shop's menu), and fixed grammars read the amount or the order, so no chat model decides money.

<p align="center"><img src="docs/images/lens-states.png" width="760" alt="Four lens frames from the Even Hub simulator: the ready screen with the shop and today's total, the preset list with Kopi O selected, waiting for 0.02 test GRAM with code and countdown, and PAID in large type with the payer"></p>

| Screen | Tap | Double tap | Scroll | Hold |
|---|---|---|---|---|
| `READY` | show the preset list | exit dialog | – | say the amount or the order |
| Preset list | charge the selected amount ("Say amount" listens) | back to `READY` | move the selection | – |
| Listening | – | stop, back to `READY` | – | release ends the recording |
| Charge 0.05? | start the charge | back to `READY` | no: back to `READY` | – |
| `WAITING` | – | ask to cancel | – | – |
| Cancel? | cancel the charge | keep waiting | – | – |
| Short payment | back to `WAITING` | ask to cancel | – | – |
| `PAID`, expired, received | back to `READY` | – | – | – |

Two taps from `READY` arm a charge: 5 of 5 in the simulator, 154 to 344 ms from the second tap to the charge screen. No
talking, because the seller is usually mid-conversation with the customer. A partial payment shows what is still due, a late
one is never `PAID`, and when the testnet index falls behind the lens says so instead of guessing.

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
  shown there. The server checks the Mini App's signed launch data before it pairs a chat from the Mini App. Measured: 3 of 3
  TON Connect payments from that page reached `PAID`, each followed by its receipt in the chat.
- **Leave.** `/delete` removes the shop, its charges and payments.

Measured in a real chat, with message ids: the `telegram` block of [`docs/measured.md`](docs/measured.md). Code:
`server/src/tg`, [ADR-0025](docs/decisions/0025-bot-and-pairing.md) and
[ADR-0042](docs/decisions/0042-telegram-back-in-the-entry.md).

<p align="center"><img src="docs/screens/telegram-mini-app.png" width="280" alt="The Lunas pay page opened as a Telegram Mini App at iPhone 13 size: Pay Kopi Demo, 0.02 test GRAM, payment code, countdown and one Pay with wallet button"></p>
<p align="center"><sub>The pay page loaded with launch data Telegram signed for the shop card's Pay button (WebKit, iPhone 13 size).</sub></p>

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
demo shop is in Malaysia, so it sells Kopi O and Teh Tarik.

Sellers already pay to be told a payment arrived: the TNG Soundbox device alone was RM59.50 (see The problem). Lunas tells
the seller the same thing in their glasses, privately, with the receipt kept in their own Telegram and nothing held for them:
the money goes from the customer's wallet straight to the shop's address. How it would charge sellers is not decided; no
seller pays or uses it today.

## Try it

| Way | What you need | Chain | What you see |
|---|---|---|---|
| Browser preview: https://lunas.sasateguh.com/preview/ | A browser | TON testnet | The lens frame drawn in the browser, a demo shop and its pay page. Tap twice to charge; about 3 s later the demo customer pays by itself (Auto-pay, or press "Simulate a customer (testnet)" with it off), and a real testnet transfer turns the lens to `PAID`. |
| Even Hub simulator: `npx @evenrealities/evenhub-simulator https://lunas.sasateguh.com/g2/` | Node 22 | TON testnet | The glasses app itself in Even's simulator |
| Telegram: [@lunas_pay_bot](https://t.me/lunas_pay_bot) | A Telegram account | TON testnet | In the browser preview, press Pair shop under "Glasses menu" and send `/pair <code>` to the bot. Every `PAID` after that arrives in the chat as a receipt. `/delete` removes the shop. |
| Your machine: `demo/run.sh` | Docker | Offline fake chain | The same pages and app on `http://localhost:8787`; every PAID is labelled `SIMULATED` |

One command from a fresh clone:

```sh
git clone https://github.com/aimanmalib/lunas && cd lunas && demo/run.sh
# then open http://localhost:8787/preview/ ; stop with: demo/run.sh stop
```

For real G2 glasses: `lunas.ehpk` is attached to the [latest release](https://github.com/aimanmalib/lunas/releases/latest)
(`scripts/evenhub.sh pack` builds it), and `docs/qr-g2.png` encodes `https://lunas.sasateguh.com/g2/` for the Even app's
developer QR scan. Neither has been tried on hardware yet (see Limits).

## How it works

```
Even G2 ⇄ Even app (WebView)  apps/g2  ──HTTPS + SSE──┐        ┌── apps/web  /p/<shop>  customer's phone (browser or Telegram)
                                                      ▼        ▼
                                  server (Node 22, Fastify, SQLite) ──► Telegram Bot API (@lunas_pay_bot)
                                                      │
                                                      └──► TON Center API v3, testnet
```

1. **Arm.** The seller taps on `READY` and taps a preset. The server opens a charge with a four-character code.
2. **Pay.** The lens shows the amount, the code and a countdown. The customer opens the pay page (QR, link or the bot) and
   the page asks their wallet, through TON Connect, for a transfer to the shop address with the code as the comment. Any
   wallet can also pay by typing the address, amount and code by hand.
3. **Match.** The server reads TON testnet. Only a final transfer to the shop address, with exactly that code and at least
   the full amount, turns the charge `PAID`. Less shows what is still due and stays unpaid. A transfer after expiry is
   recorded as late and never shows `PAID`.
4. **Tell.** The lens shows `PAID` in large type, then goes back to `READY`. A paired Telegram chat gets a receipt.

More in [`docs/architecture.md`](docs/architecture.md).

## What we measured

Every number here comes from [`docs/measured.md`](docs/measured.md); each block there is written by the script it names.

- **Core loop on TON testnet:** 30 of 30 demo payments reached `PAID`. Median 2.7 s, 90th percentile 3.3 s, from TON
  Center accepting the signed transfer to the `paid` event. Each run links to its transaction. These times, and the Gram
  Wallet ones below, hold when the TON Center testnet index is current.
- **Gram Wallet itself:** 3 of 3 payments sent from Gram Wallet web in testnet mode reached `PAID` (7.2, 3.1 and 4.4 s from
  sending). They went through its Send screen with the code as the comment, not through TON Connect: the web build has no
  TON Connect entry ([ADR-0026](docs/decisions/0026-gram-wallet-web-send-screen.md)).
- **TON Connect from a browser wallet:** 3 of 3 payments from Keeper Web (a testnet account holding the same demo customer
  wallet) reached `PAID` through TON Connect from the pay page (5.9, 7.6 and 5.7 s from Confirm in the wallet). Gram Wallet
  through TON Connect is not measured ([ADR-0039](docs/decisions/0039-ton-connect-measured-with-keeper-web.md)).
- **Voice:** 12 of 12 spoken amounts gave the right amount through the hosted voice path (text-to-speech clips in three
  voices, median 1364 ms per request), and in the browser preview a spoken "five cents" went from Say amount to `CONFIRM` to
  `PAID` 3 of 3 times on testnet (H5 and the voice-preview block).
- **Orders by voice:** 18 of 18 spoken orders ("two teh tarik", "a kopi o please", "three teh tarik") gave the right item,
  count and amount, 0 wrong, median 1437 ms, with three voices not used while building it, one a clone of my own voice (H5b).
  In the browser preview a spoken "two teh tarik" showed "2 x Teh tarik" under 0.06 on `CONFIRM` and was paid 3 of 3 times on
  testnet (voice-order block).
- **Telegram in a real chat:** `/pair` with the glasses' code linked the chat; a receipt arrived 0.22 s after `PAID` reached
  the glasses stream; with the glasses app closed the receipt started with "Glasses app closed"; the Mini App's Telegram-signed
  launch data was accepted and refused once altered.
- **Telegram Mini App payments:** 3 of 3 TON Connect payments from the pay page opened with Telegram-signed launch data reached
  `PAID` (4.6, 4.8 and 4.2 s from Confirm in Keeper Web, testnet), and each receipt arrived in the chat.
- **Payment states on testnet:** 5 of 5 cases behaved as specified: exact amount, short then the rest, wrong code, paid twice,
  and paid after expiry. Each links to its transactions.
- **When the index falls behind:** on 26 Nov the TON Center testnet index fell minutes behind. Six payments were seen 84 to
  253 s after they landed, and two that were paid in time never showed `PAID` because the charge had already closed. Since
  then a charge closes by chain time, the lens and pay page say the network is running late, and the server reads a second
  TON Center source while the index lags.
- **No false `PAID`:** 1,760 matcher property cases, 0 false `PAID`, 0 missed.
- **Lens:** the hosted app boots in a clean Even Hub simulator 3 of 3 times; two taps arm a charge 5 of 5 times.
- **Fresh clone:** `demo/run.sh` came up and paid a simulated charge 2 of 2 times.
- **Even Hub reviewer checklist:** 7 of 7 checks pass on the packed `.ehpk` 0.2.1 (68,317 bytes, sha256 `48adf6ff…`), microphone declared and used.

## Hackathon requirements

| What the event asks for | Where |
|---|---|
| A public repository with a README that explains setup | [Try it](#try-it), [Tests](#tests); one command: `demo/run.sh` |
| A demo video of up to 3 minutes, in the simulator or on G2 | [2 min 12 s on YouTube](https://youtu.be/JsDefaTcSno) (also on the demo site and [Google Drive](https://drive.google.com/file/d/1s5cjoMZsbZt5G_K_9nXqj1l37--9pMUQ/view?usp=sharing)): Even Hub simulator, the browser preview with a voice order, Gram Wallet web and the Telegram receipt, on testnet |
| A short description: problem, who it is for, how it works, track | [The problem](#the-problem), [Who it is for](#who-it-is-for), [How it works](#how-it-works), tracks 02 and 01 above |
| A second track only when the app connects apps from several tracks in one flow | One sale goes through Telegram (pairing, Mini App pay page, receipt) and a TON wallet payment: [Telegram](#telegram), [ADR-0042](docs/decisions/0042-telegram-back-in-the-entry.md) |
| Optional: up to 5 feature requests | [`docs/feature-requests.md`](docs/feature-requests.md) (3) |
| Optional: a packaged `.ehpk` | [Latest release](https://github.com/aimanmalib/lunas/releases/latest); reviewer checklist 7 of 7 |
| Say what existed before Nov 23 | [What existed before Nov 23](#what-existed-before-nov-23) |
| Testnet only, no user funds, no keys in the repository | [Safety](#safety), [`docs/safety.md`](docs/safety.md) |

## Judging criteria: where to look

| Criterion (weight) | Where to look |
|---|---|
| Usefulness on G2 (30%) | [The problem](#the-problem); the [browser preview](https://lunas.sasateguh.com/preview/); the [video](https://youtu.be/JsDefaTcSno) |
| Read and write (25%) | [Read and write on the lens](#read-and-write-on-the-lens): two taps from `READY` to an armed charge, the last amount sold first, or hold and say the amount, then one tap to confirm |
| Technical execution (20%) | [`docs/measured.md`](docs/measured.md), [`docs/architecture.md`](docs/architecture.md), [`docs/decisions/`](docs/decisions/), CI |
| UX for display and voice (15%) | [`docs/DESIGN.md`](docs/DESIGN.md), [ADR-0027](docs/decisions/0027-big-type-band-on-the-lens.md) (large type on the lens), [Telegram](#telegram) as the second channel |
| Business potential and safety (10%) | [The problem](#the-problem), [`docs/safety.md`](docs/safety.md), [privacy](https://lunas.sasateguh.com/privacy), [Limits](#limits) |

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
own wallet and the transfer goes straight to the shop address. In this build every shop is a demo shop, and its address is a
testnet wallet that Lunas holds (swept back to the demo customer wallet); setting your own shop address is not built yet. No chat model touches the money path: a spoken amount is read by a fixed grammar and confirmed with a tap. "Simulate a
customer" pays from a test wallet that belongs to Lunas, and that button is not shown inside Telegram. The bot sends a receipt
only for a payment the matcher already decided, so it cannot announce a `PAID` the chain did not make. Threats and what stops
them: [`docs/safety.md`](docs/safety.md).

## Limits

- **Not tested on real G2 glasses.** Everything on the lens was measured in the Even Hub simulator and the browser preview.
  The `.ehpk` and the QR have not been tried on a device.
- **No users or pilots yet.** This is a hackathon build.
- **Voice is English amounts and one menu item per order, measured with recorded voices.** The H5 and H5b clips are
  text-to-speech, not live speakers in a noisy shop, and the G2 microphone path is tested with simulated audio events, not on
  hardware. "Two teh tarik and one kopi o" charges only the first item; the lens shows which before the tap.
- **A locked phone may pause the glasses app**, and G2 shows one app at a time, so the seller keeps Lunas open during a shift.
  A paired Telegram chat is the second channel.
- **No TON Connect payment from Gram Wallet is measured yet.** TON Connect was measured with Keeper Web on a testnet account;
  the measured Gram Wallet payments used its Send screen. A TON Connect payment from Gram Wallet needs its phone app.
- **The Telegram check used an MTProto client, not the Telegram app.** A real account (the author's) was driven by Telethon
  on the server, and the Mini App page ran in a browser with real Telegram launch data, not inside the Telegram app on a
  phone. The Mini App payments used Keeper Web; none came from a phone wallet inside Telegram.
- **The demo depends on a third-party index.** Lunas sees a payment when TON Center's testnet index has it. When that index
  lags, `PAID` is late by the same amount and the lens shows "running late" instead of `PAID`.
- **Every shop is a demo shop.** Its address is a testnet wallet that Lunas holds; a seller cannot set their own shop address
  in this build. Demo amounts are 0.01 to 0.10 test GRAM: a spoken order above that is refused ("Didn't catch that").
- The browser preview is not the glasses, and offline mode is a simulation. Details in [`docs/demo-notes.md`](docs/demo-notes.md).

## Feature requests

Three things we ran into while building, each with what we tried and what it cost: [`docs/feature-requests.md`](docs/feature-requests.md).

1. Gram Wallet web: a way to answer TON Connect.
2. Even Hub: large text for one-word status screens.
3. Even Hub simulator: shell errors reported as app errors.

## Documentation

| File | What it holds |
|---|---|
| [`docs/deck.pdf`](docs/deck.pdf) | 9 slides for judges and the finalist pitch, built from `deck/kandungan.json` |
| [`docs/measured.md`](docs/measured.md) | every number, each block written by the script it names |
| [`docs/architecture.md`](docs/architecture.md) | components, data flow, the matcher and the watcher |
| [`docs/safety.md`](docs/safety.md) | threats and what stops each one |
| [`docs/demo-notes.md`](docs/demo-notes.md) | what is real and what is not in each way to try Lunas |
| [`docs/DESIGN.md`](docs/DESIGN.md) | the lens and the pages: type, colour, layout |
| [`docs/feature-requests.md`](docs/feature-requests.md) | three requests for Even Hub and Gram Wallet |
| [`docs/decisions/`](docs/decisions/) | architecture decision records, one per choice |
| [`docs/BUILD-LOG.md`](docs/BUILD-LOG.md) | what was built, in order |
| [`CHANGELOG.md`](CHANGELOG.md) | releases |
| [`AI_USAGE.md`](AI_USAGE.md) | how AI was used to plan and build |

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
| `scripts/` | packaging, the simulator, and the scripts that write `docs/measured.md` |
| `docs/decisions/` | architecture decision records |

## What existed before Nov 23

A written plan and research notes (event rules, SDK and TON Connect documentation reading). No code. The repository was
created during the hackathon; the first commit is `889cbf8` at 2026-11-26 14:54 UTC, and all code was written after that.

## AI disclosure

Lunas was planned and built with Claude Code, including the official everything-evenhub skills from Even Realities as SDK reference.
The demo video is narrated with an AI clone of my own voice (ElevenLabs). No chat or large language model runs inside the product:
speech to text (faster-whisper) only turns a spoken amount into words, a fixed grammar reads the amount, the seller confirms it
with a tap, and payments are matched by exact code. Every measurement in this README comes from docs/measured.md.
More in [`AI_USAGE.md`](AI_USAGE.md).

## License

MIT. See [`LICENSE`](LICENSE). Contributions: [`CONTRIBUTING.md`](CONTRIBUTING.md) · security reports: [`SECURITY.md`](SECURITY.md).

## Work with Sasa Teguh

[![Work with Sasa Teguh: book a call](https://raw.githubusercontent.com/sasateguh/.github/main/assets/work-with-sasa-teguh.png)](https://sasateguh.com/book)

I built this project. I run [Sasa Teguh](https://sasateguh.com), a studio in Malaysia that builds websites found on Google and in AI answers, and sets up systems like this one for businesses.

[Book a call](https://sasateguh.com/book) · hello@sasateguh.com · [More from Sasa Teguh](https://github.com/sasateguh)
