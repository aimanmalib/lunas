// Voice orders by item name (ADR-0048): "two teh tarik" → 2 x the shop's Teh tarik at its menu price. The server primes speech
// to text with the shop's own item names (orderPrompt), so the words usually arrive spelled as on the menu; a near spelling
// (spaces or hyphens moved, a letter or two off on a long name) still matches. One item per order: the first item named counts,
// because speech to text sometimes repeats the menu from its prompt after the words it heard. A number word that is not followed
// by an item name means part of the order was not understood, so nothing is returned and the lens says "Didn't catch that".
import type { AmountRange } from "./amount.js";

export interface OrderItem {
  readonly label: string;
  readonly amountNano: bigint;
}

export type OrderParse =
  | { readonly ok: true; readonly nano: bigint; readonly label: string; readonly qty: number; readonly item: string }
  | { readonly ok: false; readonly reason: "no_item" | "unclear" | "out_of_range" };

/** Most of one item in a single spoken order; "ten" is the largest number word read. */
export const MAX_ORDER_QTY = 10;

const QTY: ReadonlyMap<string, number> = new Map([
  ["a", 1], ["an", 1], ["one", 1], ["two", 2], ["to", 2], ["too", 2], ["three", 3], ["four", 4], ["five", 5],
  ["six", 6], ["seven", 7], ["eight", 8], ["nine", 9], ["ten", 10],
]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[-–_]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]+/gu, ""))
    .filter((w) => w !== "");
}

function squash(text: string): string {
  return words(text).join("");
}

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let diag = prev[0] ?? 0;
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const up = prev[j] ?? 0;
      prev[j] = Math.min(up + 1, (prev[j - 1] ?? 0) + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length] ?? 0;
}

/** Letters a heard name may be off by: none for short names, where one letter turns one word into another. */
function slack(name: string): number {
  if (name.length >= 8) return 2;
  return name.length >= 5 ? 1 : 0;
}

interface Hit {
  readonly at: number;
  readonly end: number;
  readonly item: OrderItem;
}

/** Every place an item name is heard: runs of one to (words in the name + 1) heard words, joined without spaces. */
function hits(ws: readonly string[], menu: readonly OrderItem[]): Hit[] {
  const out: Hit[] = [];
  for (const item of menu) {
    const name = squash(item.label);
    if (name === "") continue;
    const span = words(item.label).length + 1;
    for (let at = 0; at < ws.length; at += 1) {
      let best: { end: number; d: number } | null = null;
      for (let len = 1; len <= span && at + len <= ws.length; len += 1) {
        const d = distance(ws.slice(at, at + len).join(""), name);
        if (d <= slack(name) && (best === null || d < best.d)) best = { end: at + len, d };
      }
      if (best) out.push({ at, end: best.end, item });
    }
  }
  return out.sort((a, b) => a.at - b.at || b.end - a.end);
}

/** Reads an order of one menu item, with an optional number word before it, from what speech to text heard. */
export function parseSpokenOrder(text: string, menu: readonly OrderItem[], range?: AmountRange): OrderParse {
  const ws = words(text);
  const found = hits(ws, menu);
  const first = found[0];
  if (!first) return { ok: false, reason: "no_item" };
  // The prompt read back instead of speech (noise, or a word the model could not place): it says "menu", or names three or
  // more different items. Real orders measured named one item, sometimes followed by one more from the prompt.
  if (ws.includes("menu") || new Set(found.map((h) => h.item.label)).size >= 3) return { ok: false, reason: "unclear" };
  const starts = new Set(found.map((h) => h.at));
  const inName = new Set(found.flatMap((h) => Array.from({ length: h.end - h.at }, (_, k) => h.at + k)));
  for (const [i, w] of ws.entries()) {
    if (QTY.has(w) && w !== "a" && w !== "an" && !inName.has(i) && !starts.has(i + 1)) return { ok: false, reason: "unclear" };
  }
  const qty = QTY.get(ws[first.at - 1] ?? "") ?? 1;
  const nano = first.item.amountNano * BigInt(qty);
  if (range && (nano < range.min || nano > range.max)) return { ok: false, reason: "out_of_range" };
  return { ok: true, nano, qty, item: first.item.label, label: qty === 1 ? first.item.label : `${qty} x ${first.item.label}` };
}

/** Speech-to-text prompt naming the shop's items, followed by the amount examples, so menu words come back spelled as listed. */
export function orderPrompt(menu: readonly OrderItem[], amounts: string): string {
  const names = menu.map((m) => m.label.trim()).filter((l) => l !== "");
  if (names.length === 0) return amounts;
  const lower = names.map((n) => n.toLowerCase());
  const example = lower.length > 1 ? `two ${lower[0]}, one ${lower[1]}` : `two ${lower[0]}`;
  return `Menu: ${names.join(", ")}. Orders like ${example}. ${amounts}`;
}
