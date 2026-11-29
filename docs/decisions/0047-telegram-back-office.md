# ADR-0047: The shop's menu is edited in Telegram, and the glasses follow

Date: 2026-11-29 · Status: accepted · Builds on: ADR-0025

## Context

The glasses list the shop's presets, but a seller could only use the demo shop's three. Editing a menu on a 576 × 288 display
with a touch pad is slow, and the seller already has the bot open on the phone for receipts.

## Decision

- `/menu` lists the paired shop's items with their amounts. `/price <item> <amount>` adds an item or changes one with the same
  name (the default names count, so `/price Kopi O 0.04` changes Kopi O); `/price <item> 0` removes one.
- The amount is read by the same fixed grammar as voice (`parseSpokenAmount`), inside the demo range for demo shops. An amount
  already used by another item is refused, because the lens tells items apart by amount; the list holds `charge.max_presets`.
- After a change the server sends the new state on the glasses' stream, so the preset list on the lens changes at once.
- Names are cut at `telegram.preset_name_max` characters. Words come from `locales/` (English and Malay), limits from config.

## Consequences

- A seller can sell their own items with two taps, or say any other amount, without touching code or the lens settings.

## Reverting

Remove the two commands from `server/src/tg/bot.ts`, `botCommands` and the locales, and run `scripts/tg-setup.ts apply`.
