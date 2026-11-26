# Security

Lunas runs on TON **testnet** only. It never holds customer funds or keys, and test GRAM has no value. Even so, reports are
welcome.

## Reporting

Use the repository's **Security → Report a vulnerability** form (private). Please do not open a public issue for a security
problem. Include what you did, what you saw and, if you can, a way to reproduce it. Expect a first answer within a week.

## In scope

- A transfer that shows `PAID` when it should not (wrong code, short amount, not final, other address, after expiry).
- Secrets in the repository, the `.ehpk` package or the pages.
- Script injection or data leaks on `https://lunas.sasateguh.com`.
- The demo wallet button appearing inside the Telegram Mini App.

## Out of scope

- Draining the testnet demo wallets (they hold test GRAM only, and limits are in `config/lunas.toml`).
- Load testing or denial of service against the hosted demo.

How the PAID rule and the other safeguards work: [`docs/safety.md`](docs/safety.md).
