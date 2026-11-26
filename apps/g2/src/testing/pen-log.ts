// A recording 2D pen for painter tests: every call with the pen state it ran under. Text width is a fixed
// per-character estimate from the font size, so layout maths is deterministic without a real canvas.
import type { HeroPen } from "../hero-paint.js";

export interface PenCall {
  readonly op: "fillRect" | "strokeRect" | "fillText";
  readonly args: readonly (string | number | undefined)[];
  readonly font: string;
  readonly alpha: number;
  readonly lineWidth: number;
  readonly fill: string;
}

export const fontPx = (font: string): number => Number(/(\d+)px/.exec(font)?.[1] ?? 0);

export function penLog(): { pen: HeroPen; calls: PenCall[] } {
  const calls: PenCall[] = [];
  const pen: HeroPen = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "10px x",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    fillRect(...args) {
      calls.push(rec(this, "fillRect", args));
    },
    strokeRect(...args) {
      calls.push(rec(this, "strokeRect", args));
    },
    fillText(...args) {
      calls.push(rec(this, "fillText", args));
    },
    measureText(text) {
      return { width: text.length * fontPx(this.font) * 0.6 };
    },
  };
  return { pen, calls };
}

function rec(pen: HeroPen, op: PenCall["op"], args: (string | number | undefined)[]): PenCall {
  return { op, args, font: pen.font, alpha: pen.globalAlpha, lineWidth: pen.lineWidth, fill: String(pen.fillStyle) };
}
