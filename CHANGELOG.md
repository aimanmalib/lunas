# Changelog

Notable changes to Lunas. Dates are UTC. Each line points to the decision record that explains it.

## Unreleased

- **Demo video v3**: a Telegram scene from a real chat, the hosted preview's lens next to the messages a real account
  received (ADR-0043). 120 s.
- **Deck**: nine slides for judges and the finalist pitch, `docs/deck.pdf` (ADR-0044).
- **Telegram Mini App payments measured**: 3 of 3 TON Connect payments from the pay page in Telegram mode, each with its
  receipt in the chat (ADR-0045).

## 0.1.0 · 2026-11-29

The hackathon build for the Heads Up: Even Realities Hackathon. The `.ehpk` is attached to the
[v0.1.0 release](https://github.com/aimanmalib/lunas/releases/tag/v0.1.0).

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
