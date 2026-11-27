# ADR-0036: TON Center v2 as a second source while the v3 index lags, and a real pay loop in the uptime watch

Date: 2026-11-27 · Status: accepted · Slice: J12b (PRAHANTAR J12 c, e)

## Context

ADR-0035 stops a late TON Center v3 index from expiring a charge that was paid in time, but the payment still reaches `PAID`
only when the index catches up (83–233 s late on 27 Nov 2026). Two candidate sources do not depend on that index:

- **TON Center v2** `getTransactions`: reads a liteserver directly. Same host, same API key and same free quota as v3.
- **tonapi testnet** (`testnet.tonapi.io/v2`): another provider, with its own indexer.

The uptime watch (`deploy/uptime.sh`) only checked that the site and the watcher answered. It could not see a lagging index, or
a demo payment that takes minutes.

## Measurement

`scripts/measure-sources.ts`, 27 Nov 2026 01:56 UTC, 12 readings per source, no API keys, from the demo host. Lag = seconds the
newest block a source reports trails this machine's clock. For v2 the reading takes two requests 1.1 s apart
(`getMasterchainInfo`, then `getBlockHeader`), which adds about one second to its figure.

| Source | Readings | Lag behind clock (s) | Request time (ms) | Non-200 |
| --- | ---: | --- | --- | ---: |
| v3 index (`/masterchainInfo`) | 12 | min 1 · p50 2 · p90 2 · max 2 | min 183 · p50 195 · p90 534 · max 574 | 0 |
| v2 liteserver (`getBlockHeader`) | 12 | min 2 · p50 3 · p90 4 · max 4 | min 366 · p50 371 · p90 729 · max 748 | 0 |
| tonapi (`/blockchain/masterchain-head`) | 12 | min 1 · p50 1 · p90 1 · max 1 | min 257 · p50 262 · p90 1019 · max 1028 | 0 |

Four requests at once, HTTP codes: TON Center `200 200 200 429` (about 1 rps without a key, as ADR-0009); tonapi `200 200 200 200`.

The newest transaction into the demo merchant wallet read from all three: the same hash
(`59e0bdaf…205b`), the same chain time (1795743917), the same comment (`Z5MF`). v3 and tonapi report `aborted` as a field; v2
does not, but every v2 transaction carries its full BoC (`data`), which holds it.

The index was current during this measurement, so these numbers show the sources agree, not how each behaves during an incident.
The case for v2 rests on what it reads (a liteserver, not the indexer that fell behind), not on a measured incident.

## Decision

1. **v2 is the fallback; tonapi is not used.** v2 needs no new provider, no new key and no change to the privacy page; it shares
   the existing request budget, so the host never exceeds its TON Center quota. tonapi would add a third party, a second rate
   budget and its own indexer, which can lag the same way, and it sends amounts as JSON numbers.
2. **`FallbackChain`** (`server/src/chain/fallback.ts`) wraps the v3 chain. The watcher still reads the v3 index head every
   `index_poll_s`. When that head trails the clock by more than `[watcher] index_lag_warn_s` (15 s), address polls go to
   `TonCenterV2Chain` until the head is current again. Expiry and the "running late" notice still follow the v3 head
   (ADR-0035): the fallback only lets a payment reach `PAID` sooner. Only a network with `toncenter_v2` in
   `config/lunas.toml` falls back; that is testnet alone (this project names no mainnet endpoint it does not already read). `/api/health` gains `source` (where transfers are read now);
   `chain` keeps its stable name. A switch is logged (`chain source switched`).
3. **The v2 adapter parses the BoC**, not the summary fields: `loadTransaction` from `@ton/core`, BoC hash checked against
   `transaction_id.hash`, then the v3 rules (external message, bounced back, aborted with bounce = not money in). Both sources use
   the logical time as the cursor and the hex transaction hash as the payment key, so a source switch neither skips nor repeats
   a transfer, and a transfer seen by both is matched once (`paymentSeen`). v2 pages newest first; one poll follows at most
   `[watcher] fallback_max_pages` pages.
4. **Uptime watch** (`deploy/uptime.sh`, thresholds in `config/lunas.toml` `[uptime]`), each check with its own state and the
   existing rule (warn on a change after two bad runs, recovery as info):
   - `index_lag_s` from `/api/health` above `lag_warn_s` (30 s);
   - a real testnet pay loop at most every `pay_every_s` (30 min) on the loop's own demo device: `POST /api/charges` (the demo
     minimum) → `POST /api/demo/pay` → `GET /api/state` until `PAID`; bad = not `PAID` within `pay_wait_s`, or slower than
     `pay_warn_s` (30 s) after the transfer is accepted. Each result is appended to the gitignored `.uptime-state.pay-log`. The money
     returns to the customer demo wallet through the existing sweep; only fees are spent (about 0.0006 test GRAM per transfer).
   - The device token is kept in `.uptime-state.device` (mode 0600) and replaced after `device_max_age_s`, because
     `pays_per_day_per_device` (20) counts per shop.
5. **`[demo] pays_per_day_per_ip`** (60) replaces the per-IP use of `pays_per_day_per_device`. The loop's 48 runs a day come from
   one address, and so may a judging room behind one router. The global cap (`pays_per_minute_global`, 6) still bounds spend.

## Consequences

- During an index incident payments reach `PAID` at liteserver speed, while charges without a payment are held as in ADR-0035.
- No fallback for a TON Center outage: v2 is the same host. That remains `NO CONNECTION` and the site check's warning.
- The pay loop spends about 0.03 test GRAM a day in fees (48 loops plus sweeps) until the cron ends on 5 Dec 2026.

## Rollback

`[watcher] fallback = "none"` (v3 only, as before) and restart; `[uptime] pay_every_s` very large stops the pay loop; or
`deploy/deploy.sh --rollback`.
