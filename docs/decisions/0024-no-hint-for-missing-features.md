# ADR-0024: no lens hint for a feature that is not built; no latency figure on PAID

Date: 2026-11-27 · Status: accepted

## Context

The lens showed "tap: charge · hold: say amount" on READY and a "Say amount" row in PICK, while voice input (PRD §4.8) is not
built: `stt/` is a stub and a long press ended in "Didn't catch that". The PAID line also showed "from 0Q…KZhK · 7.0 s". That
figure was timed on the glasses from the demo button press (or, for other payers, from the chain timestamp in whole seconds),
which is not the measurement in `docs/measured.md` (from TON Center accepting the transfer to the `paid` event), and a payment
known only from the state snapshot showed "– s". A pre-submission review asked that neither appear unless it is real.

## Decision

- **Voice behind a config switch.** `config/lunas.toml` `[voice] enabled = false`. The lens state carries `voice`; with it off,
  a long press does nothing, PICK lists the presets only (scroll stops at the last preset) and READY's hint is "tap: charge".
  With it on, the earlier behaviour returns: hold or the "Say amount" row → LISTEN → CONFIRM, never a charge without CONFIRM.
  The voice strings stay in `locales/` under their own keys (`screen.ready.hint_voice`, `screen.pick.say_amount`,
  `screen.listen.*`) and are only rendered when the switch is on. Turning voice on is a config change once speech input exists.
- **No seconds on PAID.** The lens says "■ PAID <amount> test GRAM / from <sender>" (plus `SIMULATED` when the chain was not
  used). Latency is reported in one place only, `docs/measured.md`, by the script that measures it.

## Consequences

- Unit tests lock both: voice off = no speaking hint on any screen or PICK row and a long press stays on READY; PAID text has
  no seconds figure in English or Malay; voice on keeps the LISTEN → CONFIRM path.
- `docs/screens/` frames are regenerated from the simulator flow.
- Undo: set `enabled = true` (voice) or restore the `{seconds}` slot in `screen.paid.sub` with a figure taken from the same
  measurement as `docs/measured.md`.
