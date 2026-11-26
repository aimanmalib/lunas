// Spoken amount → integer nanograms. Deterministic word grammar, no floats, no LLM (PRD §4.8).
// Accepted shapes: "0.05" · "twelve" · "twelve point five" · "point zero five" · "twelve fifty" (= 12.50) ·
// "twelve oh five" (= 12.05) · "five cents" (= 0.05) · "one gram and five cents". Anything else is a failure, never a guess.
import { NANO_PER_GRAM, gramToNano } from "./nano.js";

export type AmountFailure = "empty" | "unclear" | "out_of_range";
export type AmountParse = { readonly ok: true; readonly nano: bigint } | { readonly ok: false; readonly reason: AmountFailure };
export interface AmountRange {
  readonly min: bigint;
  readonly max: bigint;
}

const CENT = NANO_PER_GRAM / 100n;
const UNITS: Readonly<Record<string, number>> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
};
const TEENS: Readonly<Record<string, number>> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Readonly<Record<string, number>> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
/** Words a speaker or the STT engine adds around an amount; they carry no number. */
const FILLER = new Set(["um", "uh", "er", "please", "charge", "make", "it", "for", "the", "gram", "grams", "test", "testnet", "ton", "tons", "okay", "ok"]);
const INTEGER = /^\d{1,3}$/;
const DECIMAL = /^\d{0,12}\.\d{1,9}$/;

interface Group {
  readonly value: number;
  readonly next: number;
  /** "oh five": a zero-led pair, only valid as cents. */
  readonly ohLed: boolean;
}

const fail = (reason: AmountFailure): AmountParse => ({ ok: false, reason });

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[-–]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}.]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((w) => w !== "" && !FILLER.has(w));
}

function below100(ws: readonly string[], i: number): Group | null {
  const w = ws[i];
  if (w === undefined) return null;
  if (INTEGER.test(w)) return { value: Number(w), next: i + 1, ohLed: false };
  const tens = TENS[w];
  if (tens !== undefined) {
    const unit = UNITS[ws[i + 1] ?? ""];
    return unit !== undefined && unit > 0 ? { value: tens + unit, next: i + 2, ohLed: false } : { value: tens, next: i + 1, ohLed: false };
  }
  const small = TEENS[w] ?? UNITS[w];
  if (small !== undefined) return { value: small, next: i + 1, ohLed: false };
  if (w === "oh") {
    const unit = UNITS[ws[i + 1] ?? ""];
    if (unit !== undefined && unit > 0) return { value: unit, next: i + 2, ohLed: true };
  }
  return null;
}

/** A whole number below 1000 ("one hundred and five"), consuming as many words as legitimately extend it. */
function group(ws: readonly string[], i: number): Group | null {
  const head = below100(ws, i);
  if (!head || head.ohLed) return head;
  if (ws[head.next] !== "hundred" || head.value < 1 || head.value > 9 || INTEGER.test(ws[i] ?? "")) return head;
  let j = head.next + 1;
  if (ws[j] === "and") j += 1;
  const rest = below100(ws, j);
  if (rest && !rest.ohLed && rest.value > 0) return { value: head.value * 100 + rest.value, next: rest.next, ohLed: false };
  return j === head.next + 1 ? { value: head.value * 100, next: j, ohLed: false } : null;
}

/** Every word must belong to a number group; returns null when any word is left over. */
function groups(ws: readonly string[]): Group[] | null {
  const out: Group[] = [];
  let i = 0;
  while (i < ws.length) {
    const g = group(ws, i);
    if (!g) return null;
    out.push(g);
    i = g.next;
  }
  return out;
}

function digitAfterPoint(w: string): string | null {
  if (/^\d+$/.test(w)) return w;
  if (w === "oh") return "0";
  const unit = UNITS[w];
  return unit === undefined ? null : String(unit);
}

function pointForm(ws: readonly string[], at: number): bigint | null {
  const left = ws.slice(0, at);
  const whole = left.length === 0 ? [] : groups(left);
  if (whole === null || whole.length > 1 || whole.some((g) => g.ohLed)) return null;
  const digits = ws.slice(at + 1).map(digitAfterPoint);
  if (digits.length === 0 || digits.some((d) => d === null)) return null;
  const frac = digits.join("");
  if (frac.length > 9) return null;
  return gramToNano(`${whole[0]?.value ?? 0}.${frac}`);
}

function centsForm(ws: readonly string[]): bigint | null {
  const body = ws.slice(0, -1);
  const and = body.indexOf("and");
  const parts = and === -1 ? [[], body] : [body.slice(0, and), body.slice(and + 1)];
  const [wholeWords = [], centWords = []] = parts;
  const whole = wholeWords.length === 0 ? [] : groups(wholeWords);
  const cents = groups(centWords);
  if (!whole || !cents || whole.length > 1 || cents.length !== 1 || (and !== -1 && whole.length === 0)) return null;
  const c = cents[0];
  if (!c || c.ohLed || c.value < 1 || c.value > 99 || whole.some((g) => g.ohLed)) return null;
  return BigInt(whole[0]?.value ?? 0) * NANO_PER_GRAM + BigInt(c.value) * CENT;
}

function wordForm(ws: readonly string[]): bigint | null {
  const last = ws[ws.length - 1];
  if (last === "cents" || last === "cent") return centsForm(ws);
  const at = ws.indexOf("point");
  if (at !== -1) return pointForm(ws, at);
  const gs = groups(ws);
  if (!gs || gs.length === 0 || gs.length > 2) return null;
  const [whole, cents] = gs;
  if (!whole || whole.ohLed) return null;
  if (!cents) return BigInt(whole.value) * NANO_PER_GRAM;
  // "twelve fifty" / "twelve oh five": the second group is the cents, and must be two spoken digits.
  if (!cents.ohLed && (cents.value < 10 || cents.value > 99)) return null;
  return BigInt(whole.value) * NANO_PER_GRAM + BigInt(cents.value) * CENT;
}

/** Parse what the merchant said. A range (from config) turns anything outside the shop's limits into a failure. */
export function parseSpokenAmount(text: string, range?: AmountRange): AmountParse {
  const ws = tokens(text);
  if (ws.length === 0) return fail("empty");
  let nano: bigint | null;
  if (ws.length === 1 && DECIMAL.test(ws[0] ?? "")) nano = gramToNano((ws[0] ?? "").replace(/^\./, "0."));
  else if (ws.some((w) => w.includes("."))) nano = null;
  else nano = wordForm(ws);
  if (nano === null || nano === 0n) return fail("unclear");
  if (range && (nano < range.min || nano > range.max)) return fail("out_of_range");
  return { ok: true, nano };
}
