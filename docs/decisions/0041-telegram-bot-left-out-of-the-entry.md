# ADR-0041: The Telegram bot is left out of the entry

Date: 2026-11-28 · Status: accepted · Slice: P4b (text after the feature freeze)

## Context

The server has a Telegram bot (`server/src/tg`): pairing a shop with a six-digit code, a receipt after `PAID`, a warning when
the glasses app is closed, and a Mini App button that opens the pay page (ADR-0025). Its webhook is live on the hosted demo,
and its behaviour is tested against a local fake Bot API. A receipt arriving in a real Telegram chat was never checked: that
needs a person with a Telegram account to start the bot, pair a shop and pay. The window for that check closed on
28 Nov 2026 with no recording.

The README said "a pay page and a Telegram bot" and "a paired Telegram chat gets a receipt". Neither claim is measured, and the
entry rules for this project only allow features that were shown working.

## Decision

- README.md, README.ms.md and `docs/demo-notes.md` no longer describe the bot, its receipts or Telegram as part of the flow.
  The Limits section says the bot code exists, what it was tested against, and that it is not part of this entry.
- The entry picks Track 02 only. The demo video and the submission text do not show or mention Telegram.
- The code stays. The pay page keeps its Mini App handling, including the rule that the demo wallet button is never rendered
  inside Telegram (R3), because removing working, tested code after the freeze adds risk and buys nothing.

## Consequences

- Nothing a judge reads promises a receipt that was never seen in a real chat.
- `docs/architecture.md` and `docs/safety.md` still describe the bot, because they describe the code in the repo.

## Reverting

Restore the README lines from the commit before this one once a receipt is recorded in a real Telegram chat (message id and
time in `docs/measured.md`).
