# ADR-0027: `WAITING` and `PAID` as a big-type bitmap band on the lens

Date: 2026-11-27 · Status: accepted

## Context

The lens drew `PAID` and the amount in the firmware text font, the same size as every other line apart from a frame. A
pre-submission review asked that the decision word and the amount read at a glance, much larger than the
hint, with the browser preview drawing the same frame.

Measured in `@evenrealities/even_hub_sdk` 0.0.16 (types and the Even Hub reference skill): an image container is 20 to 288 px
wide and 20 to 144 px tall, at most 4 per page, empty until `updateImageRawData` is called; image updates must not run
concurrently; the host takes encoded bytes (PNG) and converts them to 4-bit greyscale, and reports `imageToGray4Failed` or
`imageSizeInvalid` when it cannot. Image containers take no input, so a text container keeps event capture.

## Decision

- **One band, two images.** `WAITING` and `PAID` use a hero page: a 576 × 144 band at the top of the lens, sent as two 288 × 144
  PNG halves (`band-l`, `band-r`), over three text slots (second line with event capture, third, hint). Five containers.
- **One painter.** `apps/g2/src/hero-paint.ts` paints the band on any 2D canvas. The glasses paint it white on black in the
  WebView (`hero-bitmap.ts`) and send the halves; the preview paints the same calls in display green on its canvas. A unit
  test records both and requires the same calls apart from colour and origin.
- **The amount stays put.** Amount in bold monospace at 80 px on the right, asset name under it. `WAITING` has a small dim word
  on the left; `PAID` turns it into an 80 px bright word and frames the band. Long amounts shrink (not below 40 px) instead of
  overlapping. `SIMULATED` stays on the second line, under the band, so a simulated payment is still labelled.
- **Plain text stays as the fallback.** A failed image update rebuilds the page as the earlier text layout (framed main line
  for `PAID`) and the session keeps the text layout from then on. `config/lunas.toml` `[lens] big_type` turns the band off.
- **Text in locales.** The band words are `screen.waiting.word` and `screen.paid.word`.

## Consequences

- `WAITING` → `PAID` is an in-place update (two images and the text lines); the countdown updates text only.
- `scripts/sim.sh flow` with `LUNAS_SIM_CHAIN=toncenter` makes `docs/screens/` from real testnet transfers by the demo wallets;
  the default stays the fake chain.
- Fonts come from the WebView. The simulator and WebKit render the band; the frame on real G2 hardware is not measured here.
- Undo: `big_type = false` (text page everywhere), or revert this change.
