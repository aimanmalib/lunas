# ADR-0045: TON Connect payments from the Telegram Mini App page are measured

Date: 2026-11-29 · Status: accepted · Builds on: ADR-0039, ADR-0042

## Context

ADR-0042 measured pairing, receipts and the Mini App's signed launch data in a real Telegram chat, but no payment had been made
from the pay page in Telegram mode. The README listed that as a limit.

## Decision

- `scripts/telegram-mini-app-pay.py` pays from the pay page opened as a Mini App and writes the `telegram-mini-app` block of
  `docs/measured.md`. A real Telegram account pairs a fresh demo shop of the hosted browser preview with `/pair`; for each run the
  preview arms a charge, the account opens the shop card's Pay button (Telegram signs the launch data through
  `messages.requestWebView`), and the page runs in Chromium with that launch data and a stand-in for the Telegram app's event
  bridge. In Telegram mode the page offers only Pay with wallet; the TON Connect modal's Keeper entry is answered by Keeper Web,
  a Testnet Account holding the demo customer wallet, with the same testnet checks as ADR-0039.
- First run, 29 Nov 2026: 3 of 3 reached `PAID` (4.6, 4.8 and 4.2 s from Confirm), and each receipt arrived in the chat.
- README, README.ms.md, the description and the deck say this, and Limits now say what is still not measured: a payment from a
  phone wallet inside the Telegram app.

## Consequences

- No product code changed. The measurement drives the same pay page code and the same TON Connect library as a real Mini App;
  what differs is the host (a browser instead of the Telegram app) and the wallet (Keeper Web instead of a phone wallet).

## Reverting

Remove the block and the script, and restore the Limits line from the commit before this one.
