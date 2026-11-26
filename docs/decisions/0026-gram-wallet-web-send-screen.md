# ADR-0026: Gram Wallet web pays through its Send screen, not TON Connect

Date: 2026-11-26 · Status: accepted

PRAHANTAR J1 asks for a real payment from Gram Wallet itself, driven by Playwright in Gram Wallet web (`wallet.ton.org`)
in testnet mode, through TON Connect from the pay page, recorded in one continuous shot.

## What was measured (26 Nov 2026, Gram Wallet web 26.11.12)

- **Testnet mode exists on the web.** Settings → tap the version label five times → Developer Options → Network: Testnet.
  The switch only sticks once a testnet account exists, so the import, the switch and the second (testnet) import run in
  one browser session.
- **No TON Connect entry in the web build.** The pay page's TON Connect modal sends Gram Wallet users to
  `https://connect.gramwallet.io/?v=2&id=…`, which redirects to `gramwallet-tc://` (the native app). In the web build the
  QR scanner is compiled out (the "is Telegram Mini App" check returns `false`, so the scan button is never rendered), the
  Explore search opens any link as a new browser tab, and pasting a `ton://transfer` link into the Send address field puts
  the word `transfer` in it. Deep links reach the wallet only from the native app, the Telegram Mini App build or the
  desktop app. No Chrome extension link was found on gramwallet.io.
- **The Send screen works.** Typing the shop address, the amount and the 4-character code as the comment, then Confirm and
  the profile password, sends a normal testnet transfer that the matcher pays like any other: 3 of 3 PAID, each with a
  transaction link (`docs/measured.md`, block `gram-wallet-web`).

## Decision

- `scripts/gram-wallet-web.py` drives Gram Wallet web exactly that way and writes the `gram-wallet-web` block in
  `docs/measured.md`. It refuses to send when the wallet does not show "Testnet Version" or the charge is not on testnet.
  The mnemonic stays in the process (never printed, never in argv); the browser profile and its random password are deleted
  after the run; error text is redacted before it is printed. The import screens are not recorded.
- The recording (left Gram Wallet, right the Lunas browser preview of the lens) is raw material for the video and stays in
  `dalaman/`, not in the repository.
- Wording: this is "a payment from Gram Wallet itself, in testnet mode", sent from its Send screen. It is never described as
  a TON Connect payment from Gram Wallet. A TON Connect payment from Gram Wallet needs the phone app (owner step K1).

## Revert

Delete the script and the `gram-wallet-web` block; nothing else reads them.
