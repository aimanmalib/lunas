# Demo notes

What is real and what is not in each way to try Lunas, and how the screenshots and numbers were made. Numbers live in
`docs/measured.md`; this file only points to them.

## Three ways to try it

| Way | What you need | Chain | What you see |
|---|---|---|---|
| Hosted browser preview, `https://lunas.sasateguh.com/preview/` | A browser | TON testnet | The lens frame drawn in the browser (not the glasses), a demo shop, a QR and link to its pay page |
| Even Hub simulator, `npx @evenrealities/evenhub-simulator https://lunas.sasateguh.com/g2/` | Node 22 | TON testnet | The glasses app itself in Even's official simulator |
| `demo/run.sh` on your machine | Docker | Offline fake chain | The same pages and app on `http://localhost:8787`; every PAID labelled `SIMULATED` |

The `.ehpk` package (`scripts/evenhub.sh pack`) and the QR in `docs/qr-g2.png` are for real G2 glasses. Lunas has not been
run on real G2 hardware; the QR has not been scanned on a device.

## What is real

- **Testnet transfers.** On the hosted demo every PAID comes from a real, final TON testnet transfer with a transaction you can
  open on a testnet explorer. "Simulate a customer" makes the server's own customer demo wallet send that transfer; the
  merchant demo wallet sweeps the GRAM back so the loop keeps running (ADR-0015).
- **Gram Wallet itself.** The `gram-wallet-web` block in `docs/measured.md` is payments sent from Gram Wallet web in testnet
  mode, through its Send screen with the code typed as the comment. Gram Wallet web has no TON Connect entry, so those are
  not TON Connect payments (ADR-0026, `docs/feature-requests.md`).
- **The PAID rule.** The same matcher decides on the hosted demo, in the tests and on the fake chain (`docs/safety.md`).
- **The lens frames.** `docs/screens/*.png` are frames from the Even Hub simulator, made by `scripts/sim.sh flow` with
  `LUNAS_SIM_CHAIN=toncenter`, so the PAID frames there come from real testnet transfers.

## What is not

- **No mainnet, no real money.** Test GRAM has no value. Amounts are tiny on purpose.
- **The browser preview is not the glasses.** It draws the same frame with the same painter on a canvas (ADR-0027).
- **The simulator is not a hardware emulator.** Fonts, Bluetooth timing and a locked phone are not reproduced.
- **The offline mode is a simulation.** `demo/run.sh` and the simulator tests use an in-memory chain; the lens, the pay page and
  receipts say `SIMULATED`.
- **The Telegram bot** answers pairing and sends receipts on the hosted demo. Its behaviour is tested against a local fake Bot
  API (`server/src/tg/bot.test.ts`) and was checked in a real Telegram chat by `scripts/telegram-real-chat.py` (the `telegram`
  block of `docs/measured.md`, ADR-0042). That check drives a real account from an MTProto client (Telethon), not the Telegram
  app, and loads the Mini App page with real launch data in WebKit. The demo wallet button is never shown inside the Mini App.

## Reproducing the numbers

| Block in `docs/measured.md` | Script | Needs |
|---|---|---|
| H1 | `scripts/measure-boot.ts` | Docker, the simulator image (`scripts/sim.sh build`) |
| H2, payment states | `scripts/measure-loop.ts`, `scripts/measure-states.ts` | The demo wallets in `state/secrets.env` (testnet) |
| Gram Wallet web | `scripts/gram-wallet-web.py` | Playwright, the customer demo wallet |
| H3 | `scripts/measure-matcher.ts` | Nothing (no network) |
| H4 | `scripts/measure-lens.ts` | Docker, the simulator image |
| H8 | `scripts/measure-clean-clone.ts` | Docker |
| H9 | `scripts/check-review.ts` | The packed `.ehpk` |

Each script replaces only its own block: H2, the payment states and Gram Wallet web on every run, the others with `--write`.
