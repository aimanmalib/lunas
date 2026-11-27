# Architecture

One server, one origin (`https://lunas.sasateguh.com` for the hosted demo, `http://localhost:8787` for `demo/run.sh`), three
clients. Decisions behind each part are in `docs/decisions/` (ADR numbers below).

```
Even G2 ⇄ Bluetooth ⇄ Even app (WebView)              Customer's phone
     apps/g2  /g2/  (Vite + TS + Even Hub SDK)         apps/web  /p/<shop>  (browser or Telegram Mini App, TON Connect UI)
          │  HTTPS + SSE                                     │  HTTPS + SSE
          ▼                                                  ▼
     server  (Node 22, Fastify, SQLite)  ── grammY webhook ──►  Telegram Bot API  (@lunas_pay_bot: pairing, receipts)
          │
          └──► TON Center API v3, testnet  (reads transactions; the two demo wallets sign their own testnet transfers)
```

## Parts

| Folder | What it is |
|---|---|
| `packages/shared` | Pure functions used everywhere: amounts in integer nanograms, the PAID rule (`matcher.ts`), the lens screen machine (`lens.ts`), i18n. No network, no clock of its own. |
| `apps/g2` | The glasses app (`index.html`, packed into the `.ehpk`) and the browser preview (`preview.html`, served at `/preview/`). One controller, two displays: the Even Hub SDK and a 576 × 288 canvas (ADR-0019). |
| `apps/web` | Landing pages (EN at `/`, BM at `/ms/`), the pay page `/p/<shop>`, `/privacy`, `/terms`. Words from `locales/`, values from `config/lunas.toml`. |
| `server` | Fastify API, SSE streams, the chain watcher, charges, the demo wallets, the Telegram bot. SQLite through `better-sqlite3`, no ORM. |
| `config/lunas.toml` | Every value that may change (timeouts, limits, presets, poll rates, CSP sources). Edit and restart; no code change. |
| `locales/` | Every word shown to a person, in English and Bahasa Melayu. |
| `deploy/` | The server image, compose file, proxy route, `deploy.sh` with the current and previous tag, the simulator image, uptime check. |
| `demo/run.sh` | The same image on localhost with the offline fake chain (H8). |
| `scripts/` | Measuring scripts that write `docs/measured.md`, packaging (`evenhub.sh`), the reviewer checklist, bot setup. |
| `tests/` | The simulator tests (`tests/sim`, Docker), visual checks, unit tests for scripts. Unit tests sit next to the code. |

## A charge, end to end

1. **Arm.** On `READY` the merchant taps once for the preset list and taps a preset (H4). The glasses call `POST /api/charges`;
   the server makes a charge with a 4-character code that no other open charge on that address uses, and the lens shows
   `WAITING` with the amount and the code.
2. **Pay.** The customer opens `/p/<shop>` (link or QR from the preview, or the bot's Mini App button). The pay page shows the
   open charge and asks the wallet, through TON Connect, for a transfer to the shop address with the code as the comment. Any
   wallet works the same way when the customer types the address, amount and code by hand (ADR-0026).
3. **Watch.** The watcher polls TON Center v3 for each address with an open charge or a connected device, faster while a
   charge is open, inside one global request budget. A "sent" message from the pay page only triggers an early read. While the
   v3 index runs late it reads the same addresses from TON Center v2 (a liteserver, same host and budget) instead (ADR-0036).
4. **Match.** Each new transaction goes through `matchTransfer` (ADR-0016). Only a final transfer that meets every condition
   turns the charge PAID; others are recorded as short, late, received or pending (`docs/safety.md`).
5. **Tell.** An in-process bus sends the result to the glasses stream (`/api/stream`), the pay page stream
   (`/api/shops/<id>/stream`) and, when a Telegram chat is paired, a bot receipt. The lens shows `PAID` in large type
   (ADR-0027), then returns to `READY`.
6. **Expire.** A charge closes as expired only once a poll of its address has covered chain time past expiry plus the settle
   grace, or `max_hold_s` after expiry. When the TON Center index runs late (> `index_lag_warn_s`), the lens, phone side and pay
   page say so and the charge stays payable (ADR-0035).

## Modes

- **Hosted demo** (`watcher.chain = "toncenter"`): real TON testnet transfers. "Simulate a customer" on the phone side makes the
  server's customer demo wallet pay the open charge; the merchant demo wallet sweeps the GRAM back (ADR-0015, ADR-0018).
- **Offline** (`watcher.chain = "fake"`, used by `demo/run.sh` and the simulator tests): an in-memory chain; every PAID is
  labelled `SIMULATED`.

## Tests and measurements

`scripts/gerbang-ujian.sh` runs lint, type check, unit and property tests, and the build, on the host and in CI. The simulator
runs in Docker (`deploy/sim`, `scripts/sim.sh`). Each number in `docs/measured.md` is written by the script named in its block.
