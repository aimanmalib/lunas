# ADR-0002: Gram Wallet in the core loop, demo wallet as labelled fallback (R1)

Date: 2026-11-26 · Status: accepted

The organizers confirmed for Track 02 that a TON testnet demo through TON Connect is the right approach, built on Gram Wallet,
with a Telegram bot or Mini App on top. So the core payment path is a real Gram Wallet (app, or web in testnet mode) connected
through TON Connect. The server-side demo customer wallet stays as a fallback so a judge can complete the loop without a wallet;
it is always labelled "demo customer wallet · testnet" and is offered outside Telegram only (see ADR-0004).
