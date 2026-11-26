# 0029: Payment states measured on testnet, H2 at n = 30

Date: 2026-11-27 (submission prep J5)

## Context

`docs/measured.md` held H2 at n = 10 and the matcher's edge cases were proven only in unit tests against a fake chain. The
submission text describes what happens when a customer pays too little, uses the wrong code, pays late or pays twice, so each
of those needs a real testnet transaction behind it. The matcher itself is not changed (PRD §4.7); this only records what it does.

## Decision

- `scripts/measure-states.ts` runs five cases with the customer demo wallet signing each transfer itself (amount and comment
  chosen by the script): exact amount, half then the rest, a wrong code, a payment after the charge's time to live plus settle
  grace, and the same charge paid twice. The outcome of every transfer is read back from the in-process server's `payments`
  table (the real watcher on TON Center v3), with the number of `paid` events the lens would get. It writes the `states` block.
  The late case's charge is opened first, so the whole run takes the charge lifetime once (about four minutes).
- `scripts/measure-kit.ts` holds what both measuring scripts share: config, TON Center and demo wallets, an in-process server on
  a throwaway database, percentiles, explorer links and the block writer. `measure-loop.ts` now uses it; its output is unchanged.
- H2 is rerun at n = 30, the size PRD H2 asks for.
- Money cycles between the two demo wallets: the merchant wallet sweeps back to the customer wallet above `demo.sweep_above`,
  so the cost per demo payment is the network fee only.

## Reverting

Revert this commit and restore the previous `docs/measured.md`: the landing rebuilds from the `H2` block it finds.
