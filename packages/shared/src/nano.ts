// GRAM amounts as integer nanograms (1 GRAM = 10^9 nano). No floats in any layer (PRD §0.5).

export const NANO_PER_GRAM = 1_000_000_000n;
const DECIMAL = /^(\d{1,12})(?:\.(\d{1,9}))?$/;

/** "0.05" → 50_000_000n. Throws on anything that is not a plain non-negative decimal with ≤ 9 fraction digits. */
export function gramToNano(text: string): bigint {
  const m = DECIMAL.exec(text);
  if (!m) throw new Error(`not a GRAM amount: ${JSON.stringify(text)}`);
  const whole = BigInt(m[1] ?? "0");
  const frac = BigInt((m[2] ?? "").padEnd(9, "0"));
  return whole * NANO_PER_GRAM + frac;
}

/** 50_000_000n → "0.05" (trailing zeros dropped; whole amounts have no dot). */
export function nanoToGram(nano: bigint): string {
  if (nano < 0n) throw new Error("negative amount");
  const whole = nano / NANO_PER_GRAM;
  const frac = (nano % NANO_PER_GRAM).toString().padStart(9, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}
