import { describe, expect, it } from "vitest";
import { config, harness, maxNano } from "../testing/harness.js";
import type { Stt } from "./voice.js";

/** Speech to text stand-in: answers with the words it is given (or fails), and counts calls. */
function fakeStt(words: string | Error) {
  const calls: number[] = [];
  const prompts: (string | undefined)[] = [];
  const stt: Stt = {
    transcribe: (pcm, prompt) => {
      calls.push(pcm.length);
      prompts.push(prompt);
      return words instanceof Error ? Promise.reject(words) : Promise.resolve(words);
    },
  };
  return { stt, calls, prompts };
}

/** A 300 Hz tone at about a third of full scale: loud enough to count as speech for the silence check. */
const pcm = (seconds: number, amp = 0.3): Buffer => {
  const n = Math.round(seconds * 16_000);
  const b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i += 1) b.writeInt16LE(Math.round(Math.sin((i * 2 * Math.PI * 300) / 16_000) * amp * 32767), i * 2);
  return b;
};

async function setup(words: string | Error) {
  const f = fakeStt(words);
  const h = await harness({ stt: f.stt });
  const d = await h.device();
  const say = (body: Buffer, auth = d.auth) =>
    h.app.inject({ method: "POST", url: "/api/voice", headers: { ...auth, "content-type": "application/octet-stream" }, payload: body });
  return { h, d, say, calls: f.calls, prompts: f.prompts };
}

describe("POST /api/voice", () => {
  it("prices an order by item name from the shop's menu, naming the items in the speech-to-text prompt (ADR-0048)", async () => {
    const { say, prompts } = await setup("Two teh tarik.");
    expect((await say(pcm(1.5))).json()).toEqual({ text: "Two teh tarik.", amountNano: "60000000", label: "2 x Teh tarik" });
    expect(prompts[0]).toBe(`Menu: Kopi O, Teh tarik, Roti bakar. Orders like two kopi o, one teh tarik. ${config.voice.amount_prompt}`);
    expect((await (await setup("Roti bakar.")).say(pcm(1))).json()).toMatchObject({ amountNano: "50000000", label: "Roti bakar" });
  });

  it("charges nothing when a number word is left over or the order is over the demo range", async () => {
    expect((await (await setup("Two data, Roti Bakar.")).say(pcm(1))).json()).toEqual({ text: "Two data, Roti Bakar.", amountNano: null, reason: "unclear" });
    expect((await (await setup("Three roti bakar.")).say(pcm(1))).json()).toMatchObject({ amountNano: null, reason: "out_of_range" });
  });

  it("goes back to amounts only, with the sidecar's own prompt, when menu_orders is off", async () => {
    const f = fakeStt("Two teh tarik.");
    const h = await harness({ stt: f.stt, voice: { menu_orders: false } });
    const d = await h.device();
    const res = await h.app.inject({ method: "POST", url: "/api/voice", headers: { ...d.auth, "content-type": "application/octet-stream" }, payload: pcm(1) });
    expect(res.json()).toMatchObject({ amountNano: null, reason: "unclear" });
    expect(f.prompts).toEqual([undefined]);
  });

  it("turns the merchant's words into an amount with the fixed grammar", async () => {
    const { say, calls } = await setup("Five cents.");
    const res = await say(pcm(1.5));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ text: "Five cents.", amountNano: "50000000" });
    expect(calls).toEqual([48_000]);
  });

  it("says when it did not catch an amount, and when the amount is outside the demo range", async () => {
    expect((await (await setup("hello there")).say(pcm(1))).json()).toEqual({ text: "hello there", amountNano: null, reason: "unclear" });
    const big = await setup("twelve fifty");
    expect(BigInt(1250) * 10_000_000n > maxNano).toBe(true);
    expect((await big.say(pcm(1))).json()).toEqual({ text: "twelve fifty", amountNano: null, reason: "out_of_range" });
  });

  it("needs the glasses' token, real audio and a body no longer than max_seconds", async () => {
    const { say } = await setup("five cents");
    expect((await say(pcm(1), { authorization: "Bearer " + "x".repeat(43) })).statusCode).toBe(401);
    expect((await say(Buffer.alloc(100))).json()).toEqual({ error: "invalid_audio" });
    expect((await say(pcm(config.voice.max_seconds + 1))).statusCode).toBe(413);
  });

  it("limits requests per device and answers 502 when speech to text fails", async () => {
    const limited = await setup("five cents");
    for (let i = 0; i < config.voice.requests_per_minute_per_device; i += 1) expect((await limited.say(pcm(0.5))).statusCode).toBe(200);
    expect((await limited.say(pcm(0.5))).json()).toEqual({ error: "rate_limited" });
    expect((await (await setup(new Error("down"))).say(pcm(1))).json()).toEqual({ error: "stt_failed" });
  });

  it("answers silence without calling speech to text (Whisper can turn silence into its prompt's words)", async () => {
    const { say, calls } = await setup("five cents");
    expect((await say(pcm(1.5, 0))).json()).toEqual({ text: "", amountNano: null, reason: "silence" });
    expect((await say(pcm(1.5, 0.002))).json()).toEqual({ text: "", amountNano: null, reason: "silence" });
    expect(calls).toEqual([]);
  });

  it("answers 503 when voice is off in config (no speech to text configured)", async () => {
    const h = await harness();
    const d = await h.device();
    const res = await h.app.inject({ method: "POST", url: "/api/voice", headers: { ...d.auth, "content-type": "application/octet-stream" }, payload: pcm(1) });
    expect(res.json()).toEqual({ error: "voice_unavailable" });
  });
});
