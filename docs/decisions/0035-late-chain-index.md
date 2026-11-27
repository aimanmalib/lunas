# ADR-0035: A late chain index holds a charge open instead of expiring it

Date: 2026-11-27 · Status: accepted · Slice: J12a (PRAHANTAR J12 a, b, d)

## Context

On 27 Nov 2026 (01:50–02:12 MYT) the TON Center testnet v3 index ran 83–233 s behind the chain. Five payments were indexed
83–221 s after they were made; one, made 4 s after its charge was created, was recorded `late` and never showed `PAID`.

The matcher already compares chain time (`tx.at <= expiresAt`, ADR-0016). The charge was lost earlier: `Charges.expireDue`
closed charges on the server clock (`expires_at + settle_grace_s < now`, ttl 180 s, grace 20 s), so by the time the transfer was
indexed its charge was no longer open. The demo wallet had the same weakness: it read its seqno from the v3 index
(`/walletInformation` with `use_v2: "false"`), so the next demo payment waited for the index and failed with a bare 502.

## Decision

1. **Measure the index.** Every `[watcher] index_poll_s` (10 s) the watcher reads `/api/v3/masterchainInfo` and records
   `last.gen_utime` (a string in v3) for each network in use (`IndexClock`). That is one request per 10 s inside the existing
   rate budget. Lag = server time of the reading − `gen_utime`.
2. **Expire on the chain clock.** After each successful poll of an address the watcher records the index head read *before* that
   poll (the chain time the poll is known to cover). A charge closes as `expired` only when that covered time is past
   `expires_at + settle_grace_s`, or when `[charge] max_hold_s` (900 s) has passed since expiry, whichever comes first. A chain
   without an index (the fake chain with no lag) covers the server clock, so offline behaviour is unchanged. Address polls that
   fail no longer count as coverage, so a TON Center outage also holds the charge until `max_hold_s`.
3. **The matcher is unchanged.** A transfer whose chain time is at or before `expires_at` pays an open charge, however late it is
   indexed. `late` still means "sent after expiry" (or after the hold ran out).
4. **Say it.** Lag above `[watcher] index_lag_warn_s` (15 s) is "lagging". The server sends a `chain_lag {lagS, lagging}` SSE
   event to every open stream when lagging starts or stops and on each new reading while it lags; the full state and the public
   pay-page view carry the same fields, and `/api/health` adds `index_lag_s` and `lagging` (`online` keeps its meaning). The lens
   replaces the WAITING/SEEN hint with "testnet late N s · wait" (never on PAID); the phone side and the pay page show "TON
   testnet is running late (N s)…" (English and Malay in `locales/`). While lagging an open charge past its expiry is shown as
   still waiting, not expired.
5. **Demo wallet.** Seqno and balance are read with `use_v2: "true"` (a liteserver, not the index). Measured 27 Nov, 5 reads
   each: same seqno, balance and `last_transaction_lt` as the index read, 0.23–0.80 s per request. A 5xx on `/message` is retried
   up to `[demo] send_retries` (3) times with the same signed message (`send_retry_base_ms`, doubling): one seqno can only be
   accepted once, so a retry never pays twice. A seqno that does not move within `seqno_wait_s` now answers
   `503 demo_busy` ("the last payment is still on its way…") instead of `502 demo_pay_failed`; both have their own text.
6. `[watcher] fake_index_lag_s` (env `LUNAS_FAKE_INDEX_LAG_S`) makes the fake chain hide transfers newer than now − lag, for
   tests and local screenshots (`tests/visual/late_shots.py`).

## Consequences

- A paid-in-time charge is `PAID` after the index catches up, up to `max_hold_s` after expiry. Test:
  `server/src/index-lag.test.ts` (transfer at +4 s, indexed at +221 s, ttl 180 s → PAID; it fails on the previous code with
  `expected 'expired' to be 'open'`).
- With the index current, an unpaid charge closes up to one index reading (≤ 10 s) later than before, because the head reading
  used is the one before the poll. Nobody can pay it in that window: the matcher still needs chain time ≤ expiry.
- A long TON Center outage keeps a charge open (shown as waiting with NO CONNECTION on the lens) for up to 15 minutes instead
  of 200 s. The merchant can cancel it by double-tap at any time.
- A second data source while v3 lags (TON Center v2 `getTransactions`, tonapi) is measured separately (J12b).

## Rollback

Revert this ADR's commit. Setting `max_hold_s` to `settle_grace_s` (20) restores wall-clock expiry without a code change.
