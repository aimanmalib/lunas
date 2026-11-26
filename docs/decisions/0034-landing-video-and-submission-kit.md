# ADR-0034: The demo video on the landing page, and the submission kit v1

Date: 2026-11-27 · Status: accepted · Slice: P4e (PRAHANTAR J9b, §6)

## Context

The landing had an empty video slot since ADR-0028 (`[web] video_src`), meant to point at an MP4 copied under
`apps/web/public/`. The video now exists (`video/demo.mp4`, ADR-0033). Copying it would keep two 4 MB binaries in git that can
drift apart, and a fixed public path would let browsers and proxies keep an old cut after a rebuild. The submission text
(PRAHANTAR §6) has conditional sentences that may only stay when what they describe is measured.

## Decision

- `[web] video_file` and `video_poster` are repo paths (`video/demo.mp4`, `video/poster.jpg`). The web build emits both as hashed
  assets under `/assets/`, like the lens screens, so a rebuilt video gets a new URL and the long asset cache stays correct.
  The note under the player declares the AI voice clone and that lens scenes come from the simulator.
- The poster is the first frame of the film (PAID on the simulator lens, with its on-screen label), not a new picture.
- `tests/unit/landing-video.test.ts` fails when the configured MP4 is not the one `video/JANA.json` records (path and sha256),
  or when the poster is missing.
- The submission text is filled only from `docs/measured.md`. Sentences whose condition is not met are removed, not softened:
  the bot, its receipt and the second track (the live receipt is not yet seen in a real chat), and "through TON Connect" (no
  TON Connect payment is measured; the Gram Wallet payments were sent from its Send screen, ADR-0026). The draft stays outside
  git; only the page and this record are committed.

## Consequences

- Each landing visit downloads nothing until play (`preload="none"`); the poster is 41 kB.
- The submission needs the repo public; `hantar.json` now says so, and the submission gate stays red on that one line until the
  hackathon's public-repo step opens it.

## Revert

Set `video_file = ""` in `config/lunas.toml`; the section is not built and nothing else changes.
