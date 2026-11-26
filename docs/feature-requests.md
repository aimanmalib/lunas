# Feature requests

Only what we ran into while building Lunas (ADR-0008). Each entry: what we tried, what we saw, what it cost the product, and a
one-line proposal. Planning guesses we could not reproduce are not listed.

## 1. Gram Wallet web: a way to answer TON Connect

- **Tried.** Pay a Lunas charge from Gram Wallet web (`wallet.ton.org`, testnet mode) through TON Connect from the pay page
  (26 Nov 2026, Gram Wallet web 26.11.12; ADR-0026).
- **Saw.** The TON Connect modal sends Gram Wallet users to `connect.gramwallet.io`, which redirects to the `gramwallet-tc://`
  scheme of the native app. The web build has no QR scanner, its Explore search opens links as new tabs, and a pasted
  `ton://transfer` link puts the word `transfer` in the Send address field.
- **Cost.** From a desktop browser, Gram Wallet can only pay by typing the address, amount and code into the Send screen. A
  TON Connect payment from Gram Wallet needs the phone app, so it cannot be scripted or recorded on a development machine.
- **Proposal.** Accept TON Connect links (or a pasted `ton://transfer` link) in Gram Wallet web, at least in testnet mode.

## 2. Even Hub: large text for one-word status screens

- **Tried.** Show `PAID` and the amount on the lens so they read at a glance (ADR-0027, `@evenrealities/even_hub_sdk` 0.0.16).
- **Saw.** Text containers draw in the firmware font at one size, so `PAID` was the same height as the hint line under it.
- **Cost.** Lunas paints the word and the amount on a canvas in the WebView and sends them as two 288 × 144 image containers
  (the image size limit), with a plain-text fallback when the image update fails. More code, more Bluetooth traffic per
  update, and the result on real G2 hardware is not measured here.
- **Proposal.** A text size or weight option on text containers, or one large-type style for short status words.

## 3. Even Hub simulator: shell errors reported as app errors

- **Tried.** Fail the boot test on any console entry at level `error` (H1, ADR-0030), against the hosted `/g2/` URL.
- **Saw.** Loaded from a remote https URL, the simulator's webview logs `[fetch] Load failed ipc://localhost/<command>` at
  error level, then falls back to postMessage and works.
- **Cost.** A clean app fails a "no console errors" check. `tests/sim/automation.ts` now ignores exactly that line, which
  weakens the check a little.
- **Proposal.** Log the fallback at warning level, or tag entries that come from the simulator shell rather than the app.
