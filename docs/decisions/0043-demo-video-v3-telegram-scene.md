# ADR-0043: Demo video v3 adds a Telegram scene from a real chat

Date: 2026-11-29 · Status: accepted · Builds on: ADR-0040, ADR-0042

## Context

Video v2 (ADR-0040) had no Telegram footage, because no receipt had been seen in a real chat. ADR-0042 recorded one, and the
entry now names Track 01 next to Track 02, so the video should show the Telegram half of the flow.

## Decision

- **One new scene, 80–102 s, between the failure cases and the proof card** (the film grows from 98 s to 120 s, under the
  event's 3 minutes). Left: the hosted browser preview's lens (`video/assets/lens-pair.mp4`, 1120 px). Right: the Telegram chat
  with @lunas_pay_bot (600 px panel). The split screen is the point of the scene, so these two panels are exempt from the 70 %
  width rule that ADR-0040 set for single product panels.
- **Footage from one capture run on 2026-11-29 (08:25 UTC)**: the preview's lens canvas was read about 7 times a second while a
  real Telegram account (the author's, through Telethon) paired the shop with the code on the lens and the demo customer wallet
  paid on TON testnet. The clip keeps three stretches of that run in order (7.0–13.6 s, 14.3–17.6 s, 24.3–28.2 s); the cut
  inside `WAITING` is marked "7 s later" on screen.
- **The chat panel shows the messages that account received in that run**, at the moment it received them: "Paired with Kopi
  Demo…" (1.09 s after `/pair` was sent), the `PAID` receipt (message 113952, 0.06 s after the lens showed `PAID`) and, after
  the preview tab was closed, the receipt that starts "Glasses app closed" (message 113953). Long addresses and links are
  shortened, and the panel says so. The panel uses Lunas brand tokens; it does not imitate the Telegram app.
- **Narration** gains two lines: "Pair the glasses with Telegram once. Send the code on the lens to the Lunas bot." and "Every
  sale then lands in the chat as a receipt. If the glasses app is closed, the receipt says so first." The proof card gains
  "Telegram receipt 0.25 s after PAID, in a real chat" from the `telegram` block.
- `tests/unit/video-film.test.ts`: the proof-card line must match the measured block; the chat texts must match the bot's own
  wording; the narration may now name Telegram, and still never TON Connect or Keeper.

## Consequences

- The YouTube link in the README and the submission changes once the owner uploads v3. Until then the README links v2.

## Reverting

Restore `video/index.tmpl`, `video/filem.json`, `video/skrip.json` and `video/demo.mp4` from the commit before this one.
