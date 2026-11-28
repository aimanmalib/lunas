# ADR-0037: The glasses menu is reachable in the browser preview

Date: 2026-11-28 · Status: accepted · Slice: JB1 (bug fix after the feature freeze)

## Context

On G2 the glasses menu (`lens.menu` in `config/lunas.toml`: New charge, Cancel charge, Today total, Pair shop, Language) opens
from the Even app and reaches the lens as a menu event. The browser preview at `/preview/` drew the same lens and had the four
touch pad inputs, but no way to send a menu event. So Pair shop, and with it the Telegram pairing and receipts (ADR-0025), could
only be tried with real glasses, while the preview is described as the way to try Lunas without them.

## Decision

- The preview shows the configured menu items under the touch pad as plain buttons, labelled "Glasses menu (on G2 it opens from
  the Even app)". Each button sends the same `{ type: "menu", item }` event the glasses adapter sends; nothing else changes in
  the controller, the server or the glasses app.
- Items, order and words come from config and `locales/` (`menu.*`, `preview.menu`), so the preview cannot drift from the glasses.
- This is parity with an existing glasses feature, not a new feature: no new screen, endpoint or behaviour.

## Checked

- `apps/g2/src/preview-menu.test.ts`: red on the previous code (no menu container, no `preview.menu` words), green now.
- WebKit iPhone 13 and Chromium 320 px against the hosted API: 5 items, no horizontal overflow, every button ≥ 44 px, no console
  errors; Pair shop shows a real 6-digit code on the lens (`Pair code NNN NNN`), double-tap returns to the ready screen, Language switches
  the button words.

Undo: remove the `.pv__menu` block from `apps/g2/preview.html` and the loop in `apps/g2/src/preview.ts`.
