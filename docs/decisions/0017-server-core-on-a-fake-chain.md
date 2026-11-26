# ADR-0017: Server core — Fastify, one SQLite file, matcher in one transaction, fake chain labelled SIMULATED

Date: 2026-11-26 · Status: accepted

## Context

PRD §4.10–4.11 define the API and the tables; §4.7 the PAID rule, which ADR-0016 put in `packages/shared` as pure functions.
The server must apply that rule to stored charges without a race, push results to the glasses within a second, and be testable
without TON Center (P1c adds the real testnet watcher).

## Decision

- Fastify 5 + `better-sqlite3` 13 (WAL, foreign keys, additive schema only — no table is ever rebuilt). All SQL in `db/store.ts`.
- `Charges.apply` reads candidate charges and the seen-hash check, calls `matchTransfer`, records the payment hash and updates
  the charge in ONE SQLite transaction, and publishes to the shop's streams only after commit. Pending transfers are not recorded,
  so they match once final; a repeated hash is `duplicate`.
- Two partial unique indexes are the last word on PRD §4.7: one open charge per shop, and a code unique among open charges on one
  address and network. If no free code is found the charge is refused (409 `code_taken`), never shared.
- Expiry: clients show `expired` from `expires_at`; the row closes `settle_grace_s` later, so a transfer sent in time but indexed
  late still pays. After a charge closes its address stays watched for `late_watch_s`, so a late payment is recorded as `late`
  and reported, never PAID. Both values live in `config/lunas.toml`.
- Each `POST /api/devices` creates its own demo shop on the shared merchant demo address. A transfer without a matching code to
  that shared address is not shown to any demo shop (`received` goes only to shops with their own address).
- Device tokens are random 256-bit values stored as SHA-256 only. The SSE stream uses a separate read-only stream token, because
  `EventSource` cannot send headers and a query string can reach access logs; the logger records paths without query strings.
- Limits: `@fastify/rate-limit` per client IP on every route; an in-memory fixed window per device token on authenticated routes and
  per IP for new devices. The client IP trusts exactly `trust_proxy_hops` proxies (traefik). CORS `*`, no cookies.
- `Chain` is an interface (`incoming(address, network, cursor)`). `FakeChain` reports `simulated: true`; every PAID and payment
  view carries that flag, so a SIMULATED label can never be dropped by a client that reads the event. `main.ts` runs on the fake
  chain until P1c swaps in TON Center testnet.
- Demo shops, their charges and payments are deleted after `demo_retention_days` (PRD §4.11).

## Consequences

- P1c implements `Chain` for TON Center v3 and adds the rate budget, backoff and OFFLINE; the watcher loop and matcher path stay.
- P1d and P2b read `GET /api/state` and the SSE events (`state`, `charge`, `paid`, `received`, `ping`).

## Rollback

Revert this ADR's commit: the server returns to the config and wallet helpers only; nothing else imports it yet.
