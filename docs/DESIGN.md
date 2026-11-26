# Lunas design brief

Level: polished. Lunas has its own deliberate identity and must not look like a template. Read this before touching any UI file.

## Three surfaces, three rule sets

| Surface | Follows | Why |
|---|---|---|
| Glasses lens (576 × 288, G2) | Even display rules below | green monochrome display: text, plus one bitmap band on `WAITING` and `PAID` |
| Phone side of the glasses app (`/g2/` inside the Even app) | official Even design tokens | it lives inside the Even app and should feel native there |
| Pay page inside Telegram (`/p/<shop>` as Mini App) | Telegram `themeParams` | it lives inside Telegram |
| Landing, pay page in a browser, preview, privacy, deck | Lunas identity | our own surface |

## Lunas identity

- Mark: dark tile, one amber accent, a check mark inside a lens frame (`brand/logo.svg`). Even Hub icon 24 × 24 monochrome, built
  from 2 × 2 blocks.
- One accent colour. Amber is for the single primary action and for the `PAID` moment, nothing else.
- Type: a plain grotesque for UI text, a monospace for amounts, codes and lens mockups (amounts read like a printed shop receipt).
- Layout: mobile first; one primary action per screen; the amount is the largest thing on the pay page.

| Token | Value | Use |
|---|---|---|
| `--ink` | `#0E0F0C` | page background (dark), text on light |
| `--tile` | `#17181B` | cards, the logo tile |
| `--line` | `#2A2C30` | hairlines on dark |
| `--paper` | `#F4F1EA` | text on dark, light background |
| `--muted` | `#9A9890` | secondary text on dark |
| `--amber` | `#F2B33D` | the one accent |
| `--lens` | `#3CFA44` | lens mockups and the browser preview only |
| `--danger` | `#E5484D` | `SHORT`, `NO CONNECTION`, errors |
| spacing | 4 / 8 px grid | everything |
| radius | 6 px controls, 12 px cards | |

## Pay page and preview

- Pay page: a printed shop receipt. Shop name, then the amount in monospace as the largest thing, the payment code between dashed
  rules, time left, one amber "Pay with wallet", the demo wallet as an outlined secondary button. `Paid` is an amber framed
  stamp, the page's one animation (respects reduced motion). Inside Telegram the same tokens take `--tg-theme-*`.
- Browser preview: the lens canvas in display green on black inside the dark Lunas band, labelled "Browser preview, not the
  Even simulator"; touch pad buttons below (tap in amber); the phone side keeps the Even tokens, framed as a phone.

## Phone side inside the Even app (official Even tokens)

Background `#FFFFFF` / dark `#111111`; surface `#EEEEEE` / dark `#1A1A1A`; accent `#FEF991` for buttons only; the display green
`#3CFA44` is never used on the phone; 4/8 px grid.

## Lens rules (from the plan, binding)

- At most 3 content lines plus 1 hint line, at most 14 words per screen. Main line brightness 4, secondary 2, hint 1.
- Exactly one container with event capture. Update text in place; rebuild only when the layout changes, always with the menu.
- Glyphs only from the documented set: `■ ● ○ ▶ ━ ─`. Text width measured so no line wraps.
- `PAID` is framed and at brightness 4. Simulated payments add `SIMULATED` on the second line. Testnet shops show "test GRAM".
- Big type (ADR-0027): on `WAITING` and `PAID` the decision word and the amount are a 576 × 144 bitmap band (amount 80 px bold
  monospace on the right; `PAID` 80 px bright and framed, `WAITING` small and dim), painted by `apps/g2/src/hero-paint.ts`
  for the glasses and the preview alike. The other lines stay firmware text under it.

## Words

- Tagline: "See `PAID` in your glasses. Keep your eyes on the customer."
- All text lives in `locales/en.json` and `locales/ms.json`. No user-facing string in code.
- Public English: no long dashes in sentences, no exclamation marks, no marketing phrases. Screen words such as `WAITING` go in backticks.

## Do not

- No `backdrop-filter` or animated `filter: blur` anywhere (WebKit crashes; header glass traps fixed menus).
- No gradient text, no glassmorphism cards, no stock illustrations, no emoji in UI.
- No second accent colour. No green on the phone side.
- No horizontal scroll at 320 px. Test every page in WebKit (iPhone 13) as well as Chromium.
- No demo wallet button inside the Telegram Mini App (not rendered, not just hidden).
