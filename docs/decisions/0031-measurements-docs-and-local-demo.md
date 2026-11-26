# ADR-0031: H3, H4 and H8 written by scripts; `demo/run.sh`; the four reference docs

Date: 2026-11-27 · Status: accepted

PRD §2 asks for every outcome to be written into `docs/measured.md` by a script, and §4.15–§4.17 for `safety.md`,
`architecture.md`, `feature-requests.md` and `demo-notes.md` (submission prep J7b).

## Decision

- **H3 from the test's own cases.** The seeded matcher cases move from `matcher.test.ts` to
  `packages/shared/src/matcher-cases.ts`. The test (the gate) and `scripts/measure-matcher.ts` (the H3 block) run the same
  cases, so the published count cannot drift from what the gate checks. "Should be PAID" (`allHold`) is written separately from
  the matcher, so the two can disagree. A test also requires the published rows to add up to the cases the gate runs.
- **H4 from the simulator flow.** `scripts/measure-lens.ts` runs `scripts/sim.sh flow` N times on the fake chain and reads the
  inputs and elapsed time that `tests/sim/flow.test.ts` already writes. Measuring runs send lens frames to `LUNAS_SIM_SHOTS`, so
  `docs/screens/` (made from real testnet transfers) is not overwritten.
- **`demo/run.sh` (H8).** The server image from `deploy/Dockerfile`, built with `LUNAS_API_ORIGIN` set to the local origin,
  started on `127.0.0.1` with the offline fake chain, a fresh database in memory, no secrets and no state folder, so the demo
  wallets and the bot stay off and every PAID is labelled `SIMULATED`. `LUNAS_DOCKER_BUILD` swaps the builder (the maintainers'
  host builds remotely). `scripts/measure-clean-clone.ts` clones HEAD into a temporary folder, removes the local image, runs it,
  checks the pages and one paid charge through the API, and stops it; one port per run, because fetch keeps sockets alive.
- **A local build links to itself.** With `LUNAS_API_ORIGIN` set, the glasses app's pay page link and landing link follow it
  instead of the hosted origin (previously the local demo's QR pointed at a shop the hosted server does not know). The
  hosted build is unchanged: the build argument is empty there.
- **Feature requests only from what we hit** (ADR-0008): Gram Wallet web and TON Connect (ADR-0026), large type on the lens
  (ADR-0027), simulator shell errors at error level (ADR-0030). Planning guesses that were not reproduced are left out.
- **Forward check (PRD §7.3).** The Even Hub catalogue still has no payment, POS or TON payment app; several hackathon entries
  build the same idea. No pivot and no originality claim; other entries are not named in public text.

## Reverting

Delete `demo/`, the three measuring scripts and their blocks, move the cases back into `matcher.test.ts`, drop the Dockerfile
build argument and the `publicOrigin` line in `apps/g2/src/settings.ts`.
