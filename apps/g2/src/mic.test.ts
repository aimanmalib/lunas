import { describe, expect, it } from "vitest";
import { PcmCollector, pcmBytes, rms, toPcm16k } from "./mic.js";

const tone = (seconds: number, amp: number): Uint8Array => {
  const n = Math.round(seconds * 16_000);
  const out = new Uint8Array(n * 2);
  const v = new DataView(out.buffer);
  for (let i = 0; i < n; i += 1) v.setInt16(i * 2, Math.round(Math.sin(i / 5) * amp * 32767), true);
  return out;
};

describe("microphone helpers", () => {
  it("measures loudness of signed 16-bit PCM", () => {
    expect(rms(tone(0.1, 0))).toBe(0);
    expect(rms(tone(0.1, 0.5))).toBeGreaterThan(0.3);
  });

  it("ends a recording once speech is followed by a pause, once, and caps its length", () => {
    let pauses = 0;
    const c = new PcmCollector(() => (pauses += 1), { speechRms: 0.02, pauseMs: 800, maxBytes: 5 * 32_000 });
    c.push(tone(0.5, 0)); // silence before speech never ends it
    expect(pauses).toBe(0);
    c.push(tone(0.6, 0.4));
    c.push(tone(0.5, 0));
    expect(pauses).toBe(0);
    c.push(tone(0.4, 0));
    expect(pauses).toBe(1);
    c.push(tone(0.5, 0));
    expect(pauses).toBe(1);
    expect(c.take().byteLength).toBe(Math.round(2.5 * 16_000) * 2);
    const capped = new PcmCollector(() => (pauses += 1), { speechRms: 0.02, pauseMs: 800, maxBytes: 32_000 });
    capped.push(tone(3, 0));
    expect(capped.take().byteLength).toBe(32_000);
  });

  it("resamples 48 kHz floats to 16 kHz PCM and accepts the SDK's three PCM shapes", () => {
    const f = new Float32Array(48_000).fill(0.5);
    const pcm = toPcm16k(f, 48_000);
    expect(pcm.byteLength).toBe(32_000);
    expect(new DataView(pcm.buffer).getInt16(0, true)).toBe(Math.round(0.5 * 32767));
    expect(pcmBytes(new Uint8Array([1, 2]))).toEqual(new Uint8Array([1, 2]));
    expect(pcmBytes([3, 4])).toEqual(new Uint8Array([3, 4]));
    expect(pcmBytes(btoa(String.fromCharCode(5, 6)))).toEqual(new Uint8Array([5, 6]));
    expect(pcmBytes(42)).toBeNull();
  });
});
