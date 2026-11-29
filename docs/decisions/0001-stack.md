# ADR-0001: Stack and repository layout

Date: 2026-11-26 · Status: accepted

## Context

Lunas needs a glasses app (Even Hub WebView), web pages, a server that watches TON testnet, a Telegram bot and an optional
speech-to-text service, built in a few days by a small team. Amounts are money and must never pass through floats.

## Decision

- npm workspaces monorepo, TypeScript `strict` (plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), Node 22.
- Workspaces: `packages/shared` (pure functions), `server`, `apps/g2`, `apps/web`. `stt` is Python and outside npm.
- `apps/g2`: Vite + TypeScript + `@evenrealities/even_hub_sdk` (0.0.16 or newer). No UI framework. App logic talks to one small
  display interface with two adapters: the Even SDK and a browser canvas (the browser preview is the same app).
- `apps/web`: Vite + Preact + `@tonconnect/ui`.
- `server`: Fastify, `better-sqlite3`, `grammy`, `@ton/ton`, `@ton/core`, `@ton/crypto`, `zod`. No ORM.
- `stt`: Python 3.12, a standard-library HTTP server, `faster-whisper` `base.en`, int8 (FastAPI was the first plan; ADR-0046).
- Amounts are integer nanograms (`bigint` in code, decimal strings in config and JSON).
- Tunable values live in `config/lunas.toml`, text in `locales/<lang>.json`, secrets in an untracked `state/secrets.env`.
- One gate for host and CI: `scripts/gerbang-ujian.sh` (eslint, `tsc --noEmit`, `vitest run` that fails on zero tests, build).

## Pinned versions (latest stable on 2026-11-26)

| Package | Version | Note |
|---|---|---|
| typescript | 6.0.3 | 7.0 exists, but `typescript-eslint` 8.74 supports `<6.1` only |
| typescript-eslint | 8.74.0 | |
| eslint / @eslint/js | 10.15.0 / 10.0.1 | flat config |
| vitest | 5.1.2 | |
| @types/node | 22.20.7 | matches the Node 22 runtime |
| zod | 4.6.7 | |
| smol-toml | 1.9.1 | TOML parser for `config/lunas.toml` |
| @evenrealities/even_hub_sdk | 0.0.16 | glasses bridge (`apps/g2`) |
| vite | 8.4.0 | `apps/g2` build |
| @evenrealities/evenhub-simulator | 0.9.5 | pinned inside the `lunas-sim` image only |
| pngjs / @types/pngjs | 7.0.0 / 6.0.5 | reads lens frames in simulator tests |

Runtime packages for later slices (Vite, Preact, SDK, TON, grammY, Fastify) are pinned exactly in the slice that adds them and
added to this table.

## Consequences

- One `npm ci` installs everything; one script is the gate everywhere.
- `@lunas/shared` exposes TypeScript sources for typecheck and tests, and `dist/` for runtime.

## Rollback

Each workspace is independent; a library that does not behave as documented is replaced inside its workspace and recorded in a new ADR.
