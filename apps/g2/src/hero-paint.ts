// The big-type band (PRAHANTAR J2): one painter for both surfaces. The glasses adapter paints it white-on-black into a
// 576 x 144 bitmap and sends it as two image containers (the SDK caps one at 288 x 144); the browser preview paints the
// same calls in display green at the band's place on its canvas. Same calls, different ink and origin (tested).
//
// The amount keeps one place on WAITING and PAID, so the moment a payment lands only the word on the left changes:
// a small dim WAITING becomes a large bright PAID inside a frame. Amounts are monospace (docs/DESIGN.md: they read like
// a printed shop receipt).
import type { LensHero } from "@lunas/shared";

/** The band on the lens and its two image halves (SDK image container: width 20-288, height 20-144). */
export const BAND = { x: 0, y: 8, width: 576, height: 144 } as const;
export const BAND_HALVES = [
  { name: "band-l", x: 0 },
  { name: "band-r", x: 288 },
] as const;
export const HALF_WIDTH = 288;

/** Type scale and spacing of the band, in lens pixels. Alphas are firmware greyscale steps over 15 (level 9 and 11). */
export const HERO_TYPE = {
  pad: 20,
  gap: 24,
  baseline: 92,
  assetBaseline: 128,
  amountPx: 80,
  amountMinPx: 40,
  decidedWordPx: 80,
  openWordPx: 30,
  assetPx: 24,
  dim: 9 / 15,
  soft: 11 / 15,
  frame: 3,
  sans: '"Helvetica Neue", Arial, "DejaVu Sans", sans-serif',
  mono: '"DejaVu Sans Mono", Menlo, Consolas, monospace',
} as const;

/** The part of CanvasRenderingContext2D the painter uses (tests pass a recorder). */
export interface HeroPen {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  font: string;
  textBaseline: CanvasTextBaseline;
  globalAlpha: number;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  measureText(text: string): { width: number };
}

export interface HeroInk {
  /** Background (black = off on the glasses). */
  readonly ink: string;
  /** Lit pixels (white on the glasses, display green in the preview). */
  readonly glow: string;
}

/** Paints the band with its top-left corner at (ox, oy). */
export function paintHero(pen: HeroPen, hero: LensHero, ox: number, oy: number, ink: HeroInk): void {
  const T = HERO_TYPE;
  const right = ox + BAND.width - T.pad;
  pen.globalAlpha = 1;
  pen.fillStyle = ink.ink;
  pen.fillRect(ox, oy, BAND.width, BAND.height);
  pen.fillStyle = ink.glow;
  pen.strokeStyle = ink.glow;
  pen.textBaseline = "alphabetic";

  const wordPx = hero.decided ? T.decidedWordPx : T.openWordPx;
  pen.font = `${hero.decided ? 700 : 500} ${wordPx}px ${T.sans}`;
  const wordWidth = pen.measureText(hero.word).width;

  // The amount takes what the word leaves, shrinking (never below amountMinPx) rather than wrapping or overlapping.
  pen.font = `700 ${T.amountPx}px ${T.mono}`;
  const room = BAND.width - 2 * T.pad - T.gap - wordWidth;
  const natural = pen.measureText(hero.amount).width;
  const amountPx = natural > room ? Math.max(T.amountMinPx, Math.floor((T.amountPx * room) / natural)) : T.amountPx;
  pen.font = `700 ${amountPx}px ${T.mono}`;
  const amountWidth = Math.min(pen.measureText(hero.amount).width, room);
  pen.fillText(hero.amount, right - amountWidth, oy + T.baseline, room);

  pen.globalAlpha = hero.decided ? 1 : T.dim;
  pen.font = `${hero.decided ? 700 : 500} ${wordPx}px ${T.sans}`;
  pen.fillText(hero.word, ox + T.pad, oy + T.baseline, BAND.width - 2 * T.pad - T.gap - amountWidth);

  pen.globalAlpha = T.soft;
  pen.font = `500 ${T.assetPx}px ${T.sans}`;
  const assetWidth = Math.min(pen.measureText(hero.asset).width, BAND.width - 2 * T.pad);
  pen.fillText(hero.asset, right - assetWidth, oy + T.assetBaseline, BAND.width - 2 * T.pad);

  if (hero.decided) {
    pen.globalAlpha = 1;
    pen.lineWidth = T.frame;
    const h = T.frame / 2;
    pen.strokeRect(ox + h, oy + h, BAND.width - T.frame, BAND.height - T.frame);
  }
  pen.globalAlpha = 1;
}
