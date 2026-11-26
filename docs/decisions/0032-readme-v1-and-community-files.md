# ADR-0032: README v1, sourced demand and community files

Date: 2026-11-27 · Status: accepted

## Context

PRD §4.16 and PRAHANTAR J7 ask for a full README: a one-command run from a clean clone, a "Judging criteria → where to
look" table, who it is for with a sourced demand argument, safety, honest limits, feature requests, the `.ehpk`, and the
fixed sections ("What existed before Nov 23", "AI disclosure", "Unofficial"), plus `README.ms.md`, `AI_USAGE.md` and
community files.

## Decision

- **Demand sources are only the ones read on 27 Nov 2026:** SoyaCincau on the TNG Soundbox (20 Dec 2022; quoted: the device
  "will play an audio clip announcing the amount and the source of the payment", RM59.50 for the device) and Paytm's blog
  on Soundbox devices. The RHB "Sound Box Plus" release and the RM10 monthly figure in the PRD were not read, so they are
  left out (PRD §1: unread sources are dropped). No users, pilots or quotes are claimed; the README says there are none yet.
- **Wording follows ADR-0026:** the pay page uses TON Connect; the measured Gram Wallet payments used its Send screen; no
  TON Connect payment is measured. The root `package.json` description and the GitHub About text were reworded to match.
- **Voice is not mentioned as a feature** (P3d not built; J4). The input table lists taps, double taps and scrolls only.
- **Bot:** live on the hosted demo; receipts are tested against a stand-in Bot API, which the Limits section says.
- **Numbers:** every figure is copied from a block in `docs/measured.md`. Runs per test are not counted in the README.
- **Community files:** `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1 by reference), `SECURITY.md`,
  issue and pull request templates. Reports go through GitHub private vulnerability reporting, so no personal address is
  published. `CHANGELOG.md` is left for the release step.
- The CI badge points at `.github/workflows/ci.yml`; it renders once the repository is public.

## Revert

`git revert` the commit; the previous README skeleton comes back. The About text is restored with
`gh api -X PATCH repos/aimanmalib/lunas -f description=…`.
