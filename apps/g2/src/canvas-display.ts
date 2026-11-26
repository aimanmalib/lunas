/// <reference lib="dom" />
// Second adapter of the one Display interface (PRD §4.2): the browser preview draws the same LensView the SDK adapter sends to
// the G2, on a 576 × 288 canvas in display green. Same slots, same PAID frame, same list. It is a preview, not the simulator:
// fonts and anti-aliasing differ from the firmware, and the page says so.
import type { Display } from "./display.js";
import type { HubEventLike } from "./events.js";
import { BAND, paintHero, type HeroPen } from "./hero-paint.js";
import { HERO_SLOTS, LENS, LIST, LIST_HINT, PAID_FRAME, SLOTS, type LensView } from "./lens-view.js";

/** The part of CanvasRenderingContext2D the drawing uses (tests pass a recorder). Same surface as the band painter. */
export type Pen = HeroPen;

export interface LensLook {
  readonly ink: string;
  readonly glow: string;
  readonly font: string;
}

/** Firmware brightness (hint 1 … main 4) as opacity on the canvas. */
const alpha = (brightness: number): number => Math.min(1, 0.3 + (0.7 * brightness) / 4);
const ROW = 40;

/** Draws one lens frame. `pick` = the selected row of a list (the firmware tracks it on the glasses). */
export function drawLens(pen: Pen, view: LensView, pick: number, look: LensLook): void {
  pen.globalAlpha = 1;
  pen.fillStyle = look.ink;
  pen.fillRect(0, 0, LENS.width, LENS.height);
  pen.fillStyle = look.glow;
  pen.strokeStyle = look.glow;
  pen.textBaseline = "middle";
  if (view.layout === "list") {
    const visible = Math.floor(LIST.height / ROW);
    const first = Math.max(0, Math.min(pick - visible + 1, view.items.length - visible));
    view.items.slice(first, first + visible).forEach((item, i) => {
      const y = LIST.y + i * ROW;
      const selected = first + i === pick;
      pen.globalAlpha = alpha(selected ? 4 : 2);
      pen.font = `${selected ? 600 : 400} 24px ${look.font}`;
      pen.fillText(item, LIST.x + 12, y + ROW / 2, LIST.width - 24);
      if (selected) {
        pen.lineWidth = 2;
        pen.strokeRect(LIST.x + 1, y + 2, LIST.width - 2, ROW - 4);
      }
    });
    pen.globalAlpha = alpha(LIST_HINT.brightness);
    pen.font = `400 18px ${look.font}`;
    pen.fillText(view.hint, LIST_HINT.x, LIST_HINT.y + LIST_HINT.height / 2, LIST_HINT.width);
    return;
  }
  if (view.hero) {
    // The band through the glasses' own painter (hero-paint.ts), then the lines under it, as on the hero page.
    paintHero(pen, view.hero, BAND.x, BAND.y, { ink: look.ink, glow: look.glow });
    pen.textBaseline = "middle";
    for (const slot of HERO_SLOTS) {
      const text = view.lines[slot.name];
      if (!text) continue;
      pen.globalAlpha = alpha(slot.brightness);
      pen.font = `400 ${slot.name === "hint" ? 18 : 22}px ${look.font}`;
      pen.fillText(text, slot.x, slot.y + slot.height / 2, slot.width);
    }
    pen.globalAlpha = 1;
    return;
  }
  for (const slot of SLOTS) {
    const text = view.lines[slot.name];
    if (!text) continue;
    const main = slot.name === "main";
    pen.globalAlpha = alpha(slot.brightness);
    pen.font = `${main ? 600 : 400} ${main ? 34 : slot.name === "hint" ? 18 : 22}px ${look.font}`;
    const inset = view.framed && main ? PAID_FRAME.paddingLength + PAID_FRAME.borderWidth : 0;
    pen.fillText(text, slot.x + inset, slot.y + slot.height / 2, slot.width - 2 * inset);
    if (view.framed && main) {
      pen.lineWidth = PAID_FRAME.borderWidth;
      pen.strokeRect(slot.x, slot.y, slot.width, slot.height);
    }
  }
}

export class CanvasDisplay implements Display {
  private last: LensView | null = null;
  private pick = 0;

  constructor(
    private readonly pen: Pen,
    private readonly look: LensLook,
    private readonly onExit: () => void,
  ) {}

  show(view: LensView): Promise<void> {
    this.last = view;
    drawLens(this.pen, view, this.pick, this.look);
    return Promise.resolve();
  }

  /** The preview's selected row changed (the controller keeps it in its state). */
  select(pick: number): void {
    this.pick = pick;
    if (this.last) drawLens(this.pen, this.last, pick, this.look);
  }

  /** The preview sends lens events straight to the controller, so no hub event ever arrives here. */
  onEvent(handler: (event: HubEventLike) => void): void {
    void handler;
  }

  requestExit(): Promise<void> {
    this.onExit();
    return Promise.resolve();
  }
}
