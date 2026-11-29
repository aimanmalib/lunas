# Changelog

Notable changes to Lunas. Dates are UTC. Each line points to the decision record that explains it.

## 0.2.1 · 2026-11-29

- **Order by voice with the shop's own item names**: "two teh tarik" on the lens asks "Charge 0.06 test GRAM?" with
  "2 x Teh tarik" under it, and one tap opens the charge. The server names the shop's menu in the speech-to-text prompt and a
  fixed order grammar prices the first item named from the menu; a leftover number word charges nothing. 18 of 18 recorded
  orders right with voices not used while building it, 3 of 3 paid end to end on testnet; spoken amounts still 12 of 12
  (ADR-0048).
- **Demo video v5**: the voice scene is now an order, "two teh tarik", from a run in the browser preview on testnet
  (ADR-0048), on YouTube (https://youtu.be/JsDefaTcSno) and Google Drive.

## 0.2.0 · 2026-11-29

- **Say the amount**: hold the touch pad or ring and say it ("five cents"); the lens asks "Charge 0.05 test GRAM?" and one tap
  opens the charge. Speech to text runs on the Lunas server in the `lunas-stt` container (faster-whisper `base.en`); a fixed
  grammar reads the amount. 12 of 12 recorded amounts right; the package declares `g2-microphone` (ADR-0046).
- **Telegram back office**: `/menu` lists the shop's items, `/price <item> <amount>` adds or changes one, and the glasses' list
  follows at once (ADR-0047).
- **Telegram Mini App payments measured**: 3 of 3 TON Connect payments from the pay page in Telegram mode, each with its
  receipt in the chat (ADR-0045).
- **Deck**: nine slides for judges and the finalist pitch, `docs/deck.pdf` (ADR-0044).
- **Demo video v4**: a voice scene and a Telegram scene from real runs (ADR-0043, ADR-0046).

The `.ehpk` of each version is attached to its [release](https://github.com/aimanmalib/lunas/releases).

## 0.1.0 · 2026-11-29

The first hackathon build for the Heads Up: Even Realities Hackathon.

- **Glasses app** (`apps/g2`): `READY`, the preset list with the last amount sold first, `WAITING` with the code and a
  countdown, `PAID` in large type (ADR-0027), short and late payments, cancel, the exit dialog, English and Malay.
- **Browser preview** of the lens at `/preview/`, with the glasses menu so Pair shop works without G2 (ADR-0037).
- **Server**: shops, charges with a four-character code, an exact-code matcher, a TON testnet watcher that closes a charge by
  chain time and reads a second TON Center source while the index lags (ADR-0035, ADR-0036), and server-sent events to the
  glasses.
- **Pay page** with TON Connect, a hand-typed transfer for any wallet, and a demo customer wallet that pays on testnet.
- **Telegram bot** [@lunas_pay_bot](https://t.me/lunas_pay_bot): pairing with a 6-digit code, a receipt for every `PAID`,
  "Glasses app closed" when the glasses app is not open, a Mini App Pay button, `/delete` (ADR-0025, ADR-0042).
- **Package**: `lunas.ehpk` built with the official Even Hub CLI; reviewer checklist 7 of 7 (ADR-0030).
- **Measurements** in `docs/measured.md`: core loop 30 of 30 on testnet, Gram Wallet web 3 of 3, TON Connect from Keeper Web
  3 of 3, payment states 5 of 5, Telegram in a real chat.
- **Local demo**: `demo/run.sh` runs the server image on localhost with an offline fake chain (ADR-0031).
