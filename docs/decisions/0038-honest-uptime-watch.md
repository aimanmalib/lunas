# ADR-0038: The uptime watch tells its own limits apart from outages

Date: 2026-11-28 · Status: accepted · Slice: JB5 (bug fix after the feature freeze)

## Context

The uptime watch (ADR-0036) runs a real testnet pay loop every `[uptime] pay_every_s` (1800 s, 48 a day) on its own demo
device, and replaced that device only after `device_max_age_s` (72000 s, 40 pays). The server caps demo pays at
`[demo] pays_per_day_per_device` (20) per shop. So after 20 loops the loop's own shop was capped and every further loop logged
`demo-pay=429:rate_limited` and counted as a failure: on 27 Nov 2026 the last five loops (16:27–18:37 UTC) all did. The watch
was reporting its own budget as an outage.

Separately, `[watcher] offline_after_s` was 10 s while idle shops are polled every `idle_poll_ms` (10 s). A healthy watcher
could cross the offline threshold between two idle polls and report `online: false` for a moment.

## Decision

- `device_max_age_s` = 32400: one device makes at most 18 loop pays (32400 / 1800), under the per-shop cap of 20. We keep
  `pay_every_s` at 1800 so a broken pay path is still noticed within an hour.
- `POST /api/demo/pay` names the cap it hit in a 429 reply: `{"error":"rate_limited","limit":"shop"|"ip"|"global"}`.
  The pay page only reads `error`, so nothing changes for customers.
- `deploy/uptime.sh`: a 429 with `limit` `shop` logs `skip:rate_limited` to the pay log, creates a new device and tries once
  more. That is not a bad run. Any other 429 (address or global cap), or the shop cap again on a fresh device, stays bad.
- `offline_after_s` = 25 (at least 2 × `idle_poll_ms` + 5 s). Both rules are tests on the real `config/lunas.toml`
  (`server/src/config.test.ts`), so a later edit to one value cannot silently break the other.

## Consequences

A real outage now shows `NO CONNECTION` after 25 s instead of 10 s. The loop creates a new device about every 9 hours
(well under the per-address device limit). Undo: revert this commit and redeploy (`deploy/deploy.sh --rollback` for the
server).
