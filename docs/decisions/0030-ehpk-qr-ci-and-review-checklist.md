# 0030: Packaging, QR, public CI and the reviewer checklist

Date: 2026-11-27 (submission prep J7a, PRD §4.12–4.13, H1, H9)

## Context

A judge should be able to run the lens app without setting anything up: in the Even Hub simulator from the hosted URL, or on
G2 from a QR code. The package format (`.ehpk`) and the QR code come from Even Realities' own CLI. Both commands were tried
before deciding: `evenhub pack` and `evenhub qr` (CLI 0.2.0) work without signing in.

## Decision

- `scripts/evenhub.sh pack` builds `apps/g2` for the public origin and stages only the lens app (the browser preview stays
  on the web), packs `dist/ehpk/lunas.ehpk` with `--sdk-ver` taken from the SDK the app is built with, then runs the
  reviewer checklist on the staged folder and the package. A failed check deletes the package. Two builds from the same
  commit give the same sha256. The package is ignored by git; CI uploads it as an artifact.
- `scripts/evenhub.sh qr` writes `docs/qr-g2.png` for `<public origin>/g2/`. It decodes back to that URL. It has not been
  scanned on G2 by us (no hardware).
- The CLI is installed per run at a pinned version with `npx` and never committed: its licence is proprietary and allows
  installing it to build and submit Even Hub apps.
- `scripts/check-review.ts` (H9) checks the app name (≤ 20 characters, no "Even"), that declared permissions match the code
  (network whitelisted to exactly the public origin; the SDK bundles `audioControl`, so "microphone used" means our own lens
  code calls it), the first-run screen and the exit dialog with the real controller on an empty store in every language,
  secrets in the packed files (12 or more BIP39 words in a row, Telegram bot tokens, private key blocks, secret-looking
  assignments, and the values in the local `state/secrets.env` compared in memory), and the live privacy pages in EN and BM.
  `--offline` skips the last one (CI).
- `scripts/measure-boot.ts` (H1) runs `tests/sim/boot.test.ts` against the hosted `/g2/` in a new simulator container per run.
- The first H1 run on the hosted URL failed on console errors that come from the simulator shell, not the app: loaded from a
  remote https URL, its webview logs `[fetch] Load failed ipc://localhost/<command>` and falls back to postMessage (it warns
  so). `appErrors` in `tests/sim/automation.ts` ignores exactly that shape; every other error still fails the run.
- `.github/workflows/ci.yml`: the local gate, the simulator image built from `deploy/sim`, `scripts/sim.sh flow` on the fake
  chain, and the package with the checklist. It is confirmed green only once the repository is public.

## Reverting

Delete the three scripts, the workflow and `docs/qr-g2.png`, restore the console filter in the two simulator tests, and drop
the `H1` and `H9` blocks from `docs/measured.md`. `measure-loop.ts` and `measure-states.ts` read `writeBlock` through
`scripts/measure-kit.ts` either way.
