# ADR-0016: The PAID rule, the spoken-amount parser and the lens screens are pure functions in `packages/shared`

Date: 2026-11-26 · Status: accepted

## Context

PRD §4.7 makes the matcher the safety core: a false `PAID` is the one failure the product cannot have (H3). The glasses app, the
server and the tests all need the same rule, the same spoken-amount grammar (§4.8) and the same screen flow (§4.4).

## Decision

- `matcher.ts` decides what one transfer means and returns a result (`paid`, `short`, `seen`, `late`, `duplicate`, `received`,
  `pending`); it never writes. The server records the hash and applies the result in one database transaction. Addresses reach the
  matcher already normalised to one canonical form, so comparison is exact; so is the comment (no trimming, no case folding).
- A transfer counts toward a charge when its chain time is at or before the charge expiry and the charge is still open. A transfer to
  a closed charge is `late` and never revives another charge with the same code.
- Property tests use a seeded generator (mulberry32) instead of a property-testing library: the same 1 720 cases run on every machine,
  a failure names its case number, and no dependency is added. Each PAID condition was removed in turn to check that the suite goes red.
- `amount.ts` accepts a fixed set of spoken shapes and refuses everything else (`unclear`), including "twelve point fifty" and two
  single digits in a row. Out-of-range amounts are refused, not clamped.
- `lens.ts` is a reducer `(state, event) → state + effects`; the app performs the effects (create or cancel a charge, listen, exit
  dialog). `lens-text.ts` fills every line from `locales/`; testnet amounts always say "test GRAM" (R10). The Malay `READY` hint was
  shortened to "ketik: caj · tahan: suara" to keep that screen within 14 words.

## Consequences

- P1b (server) and P1d (glasses app) import these functions instead of re-deriving the rule.
- `RECEIVED` never replaces a screen that is waiting on a charge; `OFFLINE` drops a shown PAID.

## Rollback

Each module is independent; reverting this ADR's commit leaves the earlier `READY`-only app working.
