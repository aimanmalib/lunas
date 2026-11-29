# ADR-0042: Telegram is back in the entry, measured in a real chat

Date: 2026-11-29 · Status: accepted · Supersedes: ADR-0041

## Context

ADR-0041 took the Telegram bot out of the README because a receipt had never been seen in a real Telegram chat. Its revert
condition was a receipt recorded in a real chat, with message id and time in `docs/measured.md`.

`scripts/telegram-real-chat.py` now runs the whole Telegram path from a real Telegram account against the hosted demo and
writes the `telegram` block of `docs/measured.md`: `/start`, `/pair` with the code the glasses' Pair shop screen issues, a
receipt for a testnet `PAID` while the glasses app is open (0.20–0.25 s after `paid` reached the glasses stream), a receipt that
starts with "Glasses app closed" when no glasses app holds the stream, the shop card's Pay button opened as a Mini App with
launch data Telegram signed, `POST /api/pair/claim` accepting that data and refusing it once altered, and `/delete`.

## Decision

- README.md, README.ms.md and `docs/demo-notes.md` describe the bot again: pairing, receipts, the "Glasses app closed" warning
  and the Mini App pay button. Every Telegram claim points at the `telegram` block.
- The entry also names Track 01 (Messaging & News). The event allows a second track when an app connects apps from several
  tracks in one flow; in Lunas one sale goes through Telegram (pairing, the Mini App pay page, the receipt) and a TON wallet
  payment on testnet (Gram Wallet measured through its Send screen, TON Connect measured with Keeper Web).
- Limits say how the check was made: the account was driven by an MTProto client (Telethon) on the server, not the official
  Telegram app, and the Mini App page was loaded with real launch data in WebKit, not inside the Telegram app. No payment was
  made from inside the Mini App.
- No code changed. The bot, its webhook and the Mini App handling are the ones described in ADR-0025.

## Consequences

- A judge can repeat the check with any Telegram account: `/start` on @lunas_pay_bot, Pair shop in the browser preview menu,
  `/pair <code>`, then "Simulate a customer" in the preview.
- The demo video (ADR-0040) still has no Telegram footage; the description and README carry the Telegram proof.

## Reverting

Restore README.md, README.ms.md and `docs/demo-notes.md` from the commit before this one and drop Track 01 from the entry.
