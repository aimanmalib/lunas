# ADR-0044: A nine-slide deck for judges and the finalist pitch

Date: 2026-11-29 · Status: accepted

## Context

The event does not ask for a deck and the DoraHacks submission form has no deck field, so none was built at first. Judges still open
links from the description, and the top 20 pitch live in Discord on 1 Dec. A short deck lets a judge see the product, the
measurements and the limits in one place, and gives the pitch its slides.

## Decision

- `deck/kandungan.json` holds the slides; the house deck engine builds `deck/index.html` and `docs/deck.pdf` (9 slides,
  a landscape PDF, brand tokens from `brand/tokens.css`). The engine refuses a slide with a number that is not in `README.md` or
  `docs/measured.md`, so the deck cannot say more than what was measured.
- Slides: cover, the moment at the counter, two taps, the PAID rule, Telegram as the second channel, measured numbers, money and
  data safety, who it is for and what is not done, try it. Each slide names the judging criterion it answers.
- The README header and the description link the PDF.

## Reverting

Delete `deck/index.html`, `deck/meta.json`, `deck/JANA.json`, `docs/deck.pdf`, restore `deck/kandungan.json` to the theme-only
file and remove the links.
