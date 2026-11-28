# ADR-0039: TON Connect is measured with Keeper Web on a testnet account

Date: 2026-11-28 · Status: accepted · Slice: JB2a (proof after the feature freeze)

The pay page asks the customer's wallet for the transfer through TON Connect, but until now no TON Connect payment had
been measured: the Gram Wallet payments in `docs/measured.md` went through Gram Wallet web's Send screen, because that web
build has no TON Connect entry (ADR-0026). PRAHANTAR JB2a asks for a TON Connect payment that can be measured without the
owner's phone, from a browser wallet on a testnet account.

## What was measured (28 Nov 2026)

- **Tonkeeper Web is now Keeper Web.** `wallet.tonkeeper.com` redirects to `web.keeperwallet.com` ("Keeper"). The TON
  Connect wallet list (`config.ton.org/wallets-v2.json`) still has app id `tonkeeper`, shown as "Keeper" in the modal.
- **Keeper has testnet accounts.** Import Existing Wallet → Testnet Account takes the 24 recovery words; Choose Wallets
  finds the demo customer wallet (W5, `0QCt…dpU_`) and the wallet header shows a TESTNET badge.
- **The TON Connect link reaches Keeper Web.** On the pay page, Pay with wallet → Keeper opens
  `https://app.tonkeeper.com/ton-connect?…`. That page offers "Sign in with Keeper Web", which is the same query on
  `https://web.keeperwallet.com/ton-connect?…`. Opened in the wallet tab, Keeper shows "Connect to lunas.sasateguh.com?",
  then the transfer the page asks for (shop address, amount, the code as comment) and asks for its password. The connect
  request carries network `-3` (testnet).
- **3 of 3 reached PAID** on the browser preview of the lens: 5.9, 7.6 and 5.7 s from Confirm in Keeper (or its password), each with a
  testnet transaction link (`docs/measured.md`, block `ton-connect`). Runs 2 and 3 reused the TON Connect session: the pay
  page sent the request and the wallet only confirmed.
- **Keeper prices test GRAM in US dollars by default.** That figure is not real money, but a dollar balance must not appear
  in proof or video. Keeper offers GRAM as display currency; with it, no dollar figure is shown.

## Decision

- `scripts/ton-connect-web.py` drives that flow and writes the `ton-connect` block. It refuses to confirm unless the
  wallet shows TESTNET, the charge is on testnet, the TON Connect request asks for network `-3`, and no dollar figure is on
  the wallet screen (display currency set to GRAM during setup). The mnemonic stays in the process, the profile and its
  random password are deleted after the run, error text is redacted. The import screens are not recorded.
- What both browser-wallet scripts share (opening the charge on the preview, checking the PAID record against the
  server and TON Center, writing the block, stacking the recordings, the throwaway profile) lives in
  `scripts/wallet_web.py`; `scripts/gram-wallet-web.py` uses it too, with the same behaviour.
- The recording (wallet | pay page | lens preview) is raw material for the video and stays out of the repository.
- Wording: "a TON Connect payment from Keeper Web on a testnet account". A payment from **Gram Wallet** through TON
  Connect is still not measured and is never claimed; that needs the Gram Wallet phone app (JB2b, owner session).

## Revert

Delete the script and the `ton-connect` block, and restore the limit text in README, README.ms.md and `web.limit_4`.
