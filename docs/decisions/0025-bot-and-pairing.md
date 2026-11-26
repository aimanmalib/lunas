# ADR-0025: Telegram bot, pairing and receipts

Date: 2026-11-27 · Status: accepted

The bot (PRD §4.6, PRAHANTAR J3) is built in code and tested against a local fake Bot API; it goes live only when the owner's
token is in `state/secrets.env` (P3b).

- **grammY, webhook only.** `POST /api/tg/webhook` checks `X-Telegram-Bot-Api-Secret-Token` with a constant-time compare, then
  hands the update to grammY. Private chats only. `allowed_updates` = `message` (config `telegram.allowed_updates`).
- **No bot, no links.** Without `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` the bot routes answer 503 and the pay page
  shows no "Open in Telegram" link (public view `telegramUrl: null`). The glasses menu keeps `pair_shop` out of
  `lens.menu` until the bot is live, so no screen points at something that does not answer.
- **Commands.** `/start` (intro + Mini App button to `/preview/`), `/start shop_<id>` (shop card + one Mini App button "Pay"
  to `/p/<id>`; never a demo wallet button, R3), `/pair <code>`, `/delete`. `/s/` stays cut (ADR-0006), so the merchant's
  own shop is made in the chat: a pasted TON address becomes the paired shop's receiving address, mode `testnet`, labelled
  unverified. Any address form is accepted because Lunas only reads the testnet chain at it.
- **Pairing.** `POST /api/pair/code` (device token) issues a 6-digit code, one per shop, valid `pair_code_ttl_s`, single use.
  The bot (`/pair`) or the Mini App (`POST /api/pair/claim` with initData checked by HMAC, max age `init_data_max_age_s`)
  links that Telegram chat to the shop and sends `paired` on the glasses stream. Guessing is limited per chat
  (`pair_claims_per_hour_chat`).
- **Receipts.** A bus tap sends a receipt to each linked chat for every PAID and every received transfer the matcher decided;
  it never decides anything itself, so a receipt cannot invent a PAID. When no glasses stream is open for the shop (a pay page
  alone does not count) the receipt starts with "Glasses app closed". SIMULATED payments say so instead of linking the explorer.
  Sending is fire-and-forget: Telegram being slow never delays the payment path.
- **`/delete`** removes every shop linked to the chat with its charges and payments; the glasses find their token gone on the
  next state read and start a new demo shop.

Undo: remove the two secrets and restart; every bot surface disappears.

## Going live (P3b, 2026-11-27)

- `scripts/tg-setup.ts` (`secret` · `apply` · `info`) reads the token from `state/secrets.env` inside the process and strips it from
  any error text. `apply` sends the calls built by `server/src/tg/setup.ts` from config and locales: `setWebhook` (public origin +
  `/api/tg/webhook`, `secret_token`, `allowed_updates` from config, pending updates dropped), `setMyCommands` (default English,
  `ms` for Malay clients) and a chat menu button that opens `/preview/` (no wallet button, R3).
- `pair_shop` joins `lens.menu` now that the bot answers.
- Each receipt sent logs its Telegram `message_id` only (no chat id, no text), so a live receipt can be proven from the server log.

Undo: `deleteWebhook`, remove `pair_shop` from `lens.menu`, remove the two secrets, redeploy.
