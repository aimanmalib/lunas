# 0028: Landing sections built from measured files and real simulator frames

Date: 2026-11-27 (PRAHANTAR J6)

## Context

The landing had two sections and a CSS drawing of the lens. Judges look for how it works, proof, a video, honest limits and
a short FAQ. The house rule is that no number appears that `docs/measured.md` does not hold.

## Decision

- Hero and "How it works" use the real Even Hub simulator frames in `docs/screens/` (`paid`, `pick`, `waiting`, written by
  `scripts/sim.sh flow`). The build emits them as hashed assets; the caption says "Even Hub simulator".
- The proof block is built at build time by `apps/web/src/measured.ts` from the `H2` and `gram-wallet-web` blocks of
  `docs/measured.md`: date line, summary row (when the block has one), PAID count from the rows, and every transaction with
  its explorer link. A missing block, a block without transactions or a missing locale key fails the build. When the measuring
  scripts rewrite the file (J5, n = 30), a rebuild updates the page with no code change.
- The video section is built only when `[web] video_src` is set in `config/lunas.toml` (P4e), so there is never a dead player.
- The Gram Wallet card and the limits list say plainly that those payments used Gram Wallet's Send screen, not TON Connect
  (ADR-0026). The meta description no longer says "over TON Connect".
- `/preview/` is dark end to end: the phone side takes the official Even dark tokens there, whatever the system theme.
- `tests/visual/web_shots.py` now covers `/preview/` and 1440 px, opens every `<details>`, and applies the 44 px target rule
  from `pay_flow.py`.

## Reverting

Revert this commit: the landing goes back to the two-section page and the CSS lens; nothing else reads the new keys.
