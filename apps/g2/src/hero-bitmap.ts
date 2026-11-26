/// <reference lib="dom" />
// Glasses side of the big-type band: paint it white on black (hero-paint.ts) into one 576 x 144 canvas, cut it into the two
// 288 x 144 halves the SDK image containers take, and encode each as PNG (the host converts to 4-bit greyscale).
import type { LensHero } from "@lunas/shared";
import { BAND, BAND_HALVES, HALF_WIDTH, paintHero } from "./hero-paint.js";

const GLASSES_INK = { ink: "#000", glow: "#fff" } as const;

function canvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

function png(c: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    c.toBlob((blob) => {
      if (!blob) return reject(new Error("toBlob failed"));
      blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject);
    }, "image/png");
  });
}

export async function heroBitmaps(hero: LensHero): Promise<Uint8Array[]> {
  const band = canvas(BAND.width, BAND.height);
  const pen = band.getContext("2d");
  if (!pen) throw new Error("2d canvas unavailable");
  paintHero(pen, hero, 0, 0, GLASSES_INK);
  const out: Uint8Array[] = [];
  for (const half of BAND_HALVES) {
    const part = canvas(HALF_WIDTH, BAND.height);
    const ctx = part.getContext("2d");
    if (!ctx) throw new Error("2d canvas unavailable");
    ctx.drawImage(band, -half.x, 0);
    out.push(await png(part));
  }
  return out;
}
