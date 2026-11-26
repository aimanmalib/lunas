# ADR-0018: TON Center testnet watcher, demo pay, and charges that ignore older transfers

Date: 2026-11-26 · Status: accepted

## Context

PRD §4.7 and §4.9 need a real chain behind the matcher: poll TON Center v3 within about 1 request per second without a key,
survive 429s and outages, show `NO CONNECTION` on the lenses, and let a judge pay a demo charge from a server-side testnet wallet.
H2 asks how fast a real testnet transfer reaches `PAID`.

## Decision

- `TonCenter` (fetch) sends every request through one `RateBudget` (`rps_without_key`, or `rps_with_key` with `TONCENTER_KEY`).
  The key travels in the `X-API-Key` header only. A 429 is retried `retries_429` times with doubling waits, because the host IP
  shares the free quota with other projects; the first real H2 run failed on exactly that before the retry existed.
- `TonCenterChain.incoming` reads `/transactions` oldest first: `start_lt` after the cursor, or `start_utime = now − lookback_s`
  on the first poll after a restart. A transfer counts only if money stayed on the account: external messages, returning bounces
  and bounceable messages on an aborted transaction are skipped, while a non-bounceable credit to an uninit wallet (compute aborted,
  value kept) counts. `final` = not emulated and `finality` = `finalized`; the cursor never passes a pending transaction.
  Comments come from the indexer's `text_comment`, else from the body (op 0 + string tail). Hashes are stored as hex.
- **Matcher change:** a transfer older than the charge (minus `chain_clock_slack_s`) never pays it. The lookback window replays old
  transfers, and a new charge can draw a code that an old, never-recorded transfer carried; before this change that was a false
  PAID. The property suite gained the mutation "sent before the charge existed".
- `Watcher` polls hot addresses (open charge or connected device) every `poll_ms`, others (recently closed, late-payment watch)
  every `idle_poll_ms`. Any request error pauses all polling, doubling from `poll_ms` up to `backoff_max_s`. No chain data for
  `offline_after_s` = offline; each change is pushed to open streams as a fresh `state` with `chain.online`.
- `POST /api/demo/pay {shopId}` is public (the pay page has no token) and bounded: demo shops only, the open charge's remaining
  amount, one transfer per charge, `pays_per_minute_global`, `pays_per_day_per_device` per shop and per IP. It answers 202 with the
  external message hash once TON Center accepted the BoC; PAID still comes only from the watcher.
- `DemoSender` signs v5r1 transfers (testnet global id), adds the state init while the wallet is uninit, and serialises sends per
  wallet: the next transfer waits up to `seqno_wait_s` for the seqno to move. `DemoKeeper` reads both balances every
  `balance_check_s`, sweeps the merchant wallet above `sweep_above` down to `sweep_keep`, and flags the customer wallet under
  `low_balance_warn`: demo pay then answers 503 `demo_low_balance` and `/api/health` shows `demo.low`, which the uptime check (P2a)
  turns into an operator warning. The server process has no notify channel of its own.
- `watcher.chain = "fake"` keeps the offline mode: every PAID labelled `SIMULATED`, demo pay unavailable. This is the labelled
  fallback when the demo wallets run dry.

## Consequences

- `scripts/measure-loop.ts` writes the H2 block of `docs/measured.md` (n = 10 now, n = 30 in P4a). It must not run while the
  hosted server uses the same demo wallets (seqno race).
- P1d reads `chain.online` from `state` events for the `OFFLINE` screen.

## Rollback

Set `watcher.chain = "fake"` in `config/lunas.toml` (no code change), or revert this ADR's commit to return to P1b.
