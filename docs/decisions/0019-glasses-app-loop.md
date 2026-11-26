# ADR-0019: the glasses app loop, the phone side and the browser fallback

Date: 2026-11-26 · Status: accepted

## Context

PRD §4.4 and §4.5 describe the lens screens, the phone side inside the Even app and the page an ordinary browser sees. The pure
lens reducer and lens text already exist in `packages/shared` (ADR-0016); the server streams `state`, `charge`, `paid` and
`received` (ADR-0017, ADR-0018). H4 asks for a charge armed in at most 2 inputs and 1 s.

## Decision

- `apps/g2/src/controller.ts` is the only stateful part: SDK events and stream events become lens events, the reducer decides,
  the controller performs effects (create or cancel a charge, timers, exit dialog) and renders once per event. Clock, API,
  display and storage are injected, so the loop is tested without the SDK or a network (`controller.test.ts`).
- The lens uses two page shapes: a 4-slot text page updated in place with `textContainerUpgrade`, and the firmware list for
  `PICK`. `PAID` adds a border to the main slot. Any shape or menu change is a `rebuildPageContainer` that always carries the
  menu. Menu item IDs are 1-based positions in `lens.menu` from `config/lunas.toml`; `pair_shop` joins the menu with the bot
  slice (P3a), so the menu never offers something that does not work.
- PAID on the lens only ever comes from the server's `paid` event for the charge the lens is waiting on. After a reconnect the
  full `state` restores a PAID that happened while the stream was down, from the server's paid record; a charge row alone never
  shows PAID. The seconds on PAID are measured from the moment this phone asked the demo wallet to send, otherwise from the
  transfer's chain time.
- The stream dropping for `lens.stream_offline_after_s`, or the server reporting the chain offline, shows `NO CONNECTION`.
- Voice is a later slice (P3d). Until then a long press opens `LISTEN`, which ends after `voice.max_seconds` with
  "Didn't catch that" and offers the list. No amount is ever charged without a tap.
- Demo shops pay themselves `demo.auto_pay_delay_s` after a charge opens (switch on the phone, on by default) through
  `POST /api/demo/pay`; the phone also has "Simulate a customer (testnet)". With `watcher.chain = "fake"` the server now
  answers demo pay by appending a transfer to the fake chain, so the offline mode and the simulator flow work end to end;
  every PAID there is labelled `SIMULATED` as before.
- The READY line "today N · total" is counted by the server from paid charges since local midnight at
  `lens.today_utc_offset_min`.
- Without the Even app bridge, a mini landing replaces the boot text after `lens.bridge_wait_ms`: what this is, the one-line
  simulator command (version read from the simulator image pin) and a QR of the page. A bridge that arrives later still
  replaces the landing with the app.
- Device and stream tokens, language and the auto-pay switch are stored in both the Even app storage and `localStorage`.
- Build-time settings come from `config/lunas.toml`; `LUNAS_API_ORIGIN` points a local build at a local server. The hosted
  build talks to `links.public_origin`, the only origin in the `app.json` network whitelist.

## Consequences

- `scripts/sim.sh flow` runs the real server on the fake chain on the Docker bridge gateway and each simulator test file in a
  fresh simulator: boot (H1) and the full flow (H4, six lens frames in `docs/screens/`).
- Undo: the previous static BOOT → READY app is commit `81ca0a6`; the server changes are additive (`today` in state, fake demo
  pay, three environment overrides).
