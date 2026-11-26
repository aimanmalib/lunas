# Safety

Lunas shows a merchant that a customer paid. A wrong `PAID` is the failure that matters, so the rule that decides it is small,
pure and tested on its own (`packages/shared/src/matcher.ts`). Everything here is TON **testnet**; the hosted demo never sends on
mainnet.

## What Lunas never does

- **No custody, no user keys.** The customer's wallet sends GRAM straight to the shop's address. The server reads the chain; it
  never asks a customer or merchant for a key or a seed phrase. The only keys it holds are the two demo wallets it owns
  (testnet, `state/secrets.env`, mode 0600, read in process, never logged or put in argv).
- **No PAID without a final match.** A transfer marks a charge PAID only when all of these hold: indexed as final by TON
  Center v3, a hash not matched before, same network, same address, comment exactly the 4-character code, charge still open,
  sent after the charge was made and before it expired, and enough GRAM. Anything else is recorded as short, late, received or
  pending, never as paid. The pay page's "sent" message only speeds up the next chain read; it never decides.
- **No unlabelled simulation.** On the offline fake chain (`demo/run.sh`, tests) every PAID carries `SIMULATED` on the lens,
  the pay page and any receipt.
- **No LLM in the product.**

## Threats and what stops them

| Threat | Mitigation | Where |
|---|---|---|
| Fake `PAID` from a wrong, short, late or foreign transfer | The match rule above; 1 760 seeded cases with zero false PAID (H3) | `matcher.ts`, `docs/measured.md` H3 |
| Replaying one transfer for two charges | A matched hash is never matched again; codes are unique among open charges on an address | `matcher.ts`, `charges.ts` |
| A payment that arrives after expiry | Recorded as late and never revives a charge (measured on testnet) | `matcher.ts`, H3 and the payment states block |
| Flooding the demo wallets | Per-IP, per-token, per-device and global rate limits; demo payments pause when the demo wallet runs low | `config/lunas.toml` `[server]`, `[demo]` |
| Leaked device token | Tokens are random, stored only as SHA-256 hashes, scoped to one demo shop; `/delete` in the bot removes linked shops | `server/src/http/auth.ts`, `tg/bot.ts` |
| Forged Telegram calls | Webhook secret checked in constant time; Mini App `initData` checked by HMAC with a maximum age | `server/src/http/tg.ts`, `tg/initdata.ts` |
| Script injection on the pages | Content-Security-Policy (own origin plus the TON Connect sources in config), `nosniff`, strict referrer policy | `server/src/http/pages.ts` |
| Secrets in the repository or the package | gitleaks before every push; `scripts/check-review.ts` scans the `.ehpk` for seed phrases, tokens and key blocks | `scripts/check-review.ts`, H9 |

## Honest limits

- **Not tested on real G2 glasses.** Everything on the lens was measured in the Even Hub simulator and a browser preview. The
  simulator is not a hardware emulator.
- **A locked phone may pause the glasses app.** The Even app's WebView can be suspended when the phone locks, so `WAITING` can
  freeze. The bot receipt is the second channel, and it says "Glasses app closed" when no glasses stream is open.
- **A pasted merchant address is unverified.** Lunas only reads the testnet chain at that address; it does not prove the
  merchant owns it (no `ton_proof` yet).
- **Demo data is kept for a limited time** and deleted after the period in `config/lunas.toml` `[data]`; `/privacy` says what is
  stored.
- Lunas is not a payment service and gives no financial advice.
