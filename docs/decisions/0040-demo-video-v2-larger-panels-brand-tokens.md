# ADR-0040: Demo video v2, product footage at 75 % of the frame and brand tokens

Date: 2026-11-28 · Status: accepted · Slice: JB3 (proof and packaging after the feature freeze)

## Context

Review of video v1 (ADR-0033) found three weak points for a judge watching on a phone:

- 0:30–0:55, the Gram Wallet → PAID shot showed the whole J1 recording (wallet and browser preview side by side) at 880 px,
  so each panel was about a quarter of the frame and its text was not readable on a phone.
- 0:05–0:13 was eight seconds of white text on black ("Seller looks down. Customer waits.").
- The engine's theme tokens were all fallbacks (`video/JANA.json` `tema`: `sandaran`): the colours were typed into the template and
  the fonts were whatever the renderer had.

No new footage of the owner's phone (Telegram, TON Connect from a phone wallet) exists yet, so that segment stays out (JB3b).

## Decision

- **Two shots instead of one split screen, same recording, same transfer (code `9EDZ`).** `scripts/video-assets.sh` cuts
  `wallet-zoom.mp4` (the wallet half only, 1440 × 940, a pan keyed in `video/assets.json` that follows the form: address, amount,
  code, then Confirm) and `lens-zoom.mp4` (the preview's lens canvas, 1440 × 720, from 0.7 s after Confirm: WAITING, then PAID).
  Both panels are 1440 px wide, 75 % of the 1920 px frame. The stopwatch sits in the right rail and runs across the cut, from
  Confirm (43.9 s) to PAID (47.0 s), 3.1 s as in `docs/measured.md`. `preview-total.mp4` is cut at the same 1440 × 720 so the
  READY scene continues in the same box. The split-screen cut `wallet-pay.mp4` is removed.
- **The problem card holds 3.8 s**, then 4.2 s of real footage: the Gram Wallet activity list from the same recording, labelled
  "Gram Wallet · testnet · today the seller checks the activity list by hand" while the voice says "open the wallet, check".
- **The wallet's fiat estimates stay covered.** Every crop that shows a dollar estimate of the testnet balance or of a transfer
  has a mask (recording pixels in `video/assets.json`).
- **Brand tokens come from `brand/tokens.css`**, which the engine reads through `deck/kandungan.json` `tema` (theme only, no deck
  is built). Same values as `docs/DESIGN.md`: ink background, paper text, one amber accent, muted, line. Fonts are embedded:
  Inter (text and display) and JetBrains Mono (numbers), latin subsets from Fontsource, SIL OFL 1.1, licences in `brand/fonts/`.
  `--tile` and `--danger` stay in the template because the engine has no slot for them.
- **The proof card gains one line:** "TON Connect from Keeper Web, testnet account: 3 of 3 reached PAID" (block `ton-connect`,
  ADR-0039). The narration is unchanged: it still names Gram Wallet's Send screen and says nothing about TON Connect or Telegram.
- `tests/unit/video-film.test.ts`: the TON Connect line must match the measured block and signer; TON Connect may appear only on
  that line; the narration names neither TON Connect, Telegram nor Keeper; every product footage panel is at least 70 % of the
  frame width.

## Consequences

- The length, narration and voice files are the same as v1, so the transcript does not change.
- When the owner's phone recording arrives (JB2b/JB3b), the Telegram segment goes after 0:55 and the total stays ≤ 105 s.
- Revert: `git revert` this commit and rebuild with `pakej video bina|akhir`; the landing picks up whichever `video/demo.mp4` is
  committed (hashed asset, ADR-0034).
