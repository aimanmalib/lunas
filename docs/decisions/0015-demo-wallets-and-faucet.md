# ADR-0015: Demo wallets are generated locally and funded through Acton's testnet faucet

Date: 2026-11-26 · Status: accepted

## Context

The hosted demo needs two testnet wallets that belong to this project (PRD §4.9): a merchant wallet that receives and a customer wallet
that the server signs from. They must be funded without a captcha, a login or a new account.

## Decision

- Both wallets are wallet v5r1 with the testnet wallet id (global id -3). Mnemonics come from `@ton/crypto` and are stored only in
  `state/secrets.env` (mode 0600, ignored by git, refused at read time if group or others can read it). `scripts/demo-wallets.ts`
  prints addresses and balances, never a mnemonic, and never passes one in argv.
- Funding uses `acton wallet airdrop --net testnet` (Acton 1.2.1 release binary, checked against its published sha256, installed in the
  operator's home without sudo). The faucet asks for a small proof of work, not a captcha or a login. Acton reads wallets from a
  `wallets.toml`; the script writes it with mode 0600 under `state/acton/`, runs the airdrop, and deletes it in a `finally` block.
- Acton's address for each wallet matched ours (same raw address), which cross-checks the v5r1 derivation.

## Consequences

- The owner fallback (asking a Telegram faucet bot by hand) is not needed while the airdrop works.
- `@ton/ton` 16.3.0 bundles zod 3.25.76, which has a memory-exhaustion advisory (GHSA-mrhx-c7xc-m3w5) with no fixed 3.x release. That
  zod copy is only used by the `TonClient` and `TonClient4` HTTP clients. Lunas does not use them: it calls TON Center v3 with its own
  zod 4.6.7 schemas and only takes wallet contracts and message builders from `@ton/ton`. Revisit when `@ton/ton` moves to zod 4.

## Rollback

If the faucet stops answering, the demo runs in the labelled `SIMULATED` mode (PRD §4.9) and the owner may request funds by hand.
