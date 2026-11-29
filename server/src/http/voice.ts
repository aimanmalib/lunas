// POST /api/voice (PRD §4.8, ADR-0046, ADR-0048): the glasses send what the merchant said as raw PCM (16 kHz, mono, signed 16-bit
// little-endian) and get the amount back: a spoken amount ("five cents") or an order of one menu item ("two teh tarik", priced
// from the shop's own menu by parseSpokenOrder; the sidecar's prompt then names the shop's items). Speech-to-text runs in the lunas-stt sidecar (faster-whisper base.en, local, no cloud);
// the amount comes from the fixed word grammar in packages/shared (parseSpokenAmount), so no language model decides an amount,
// and the lens still asks for one tap to confirm before a charge opens. The words are returned to the device and never stored.
import type { FastifyInstance } from "fastify";
import { gramToNano, orderPrompt, parseSpokenAmount, parseSpokenOrder, t } from "@lunas/shared";
import type { AmountRange, Messages, OrderItem } from "@lunas/shared";
import type { Ctx } from "./context.js";
import { Window } from "./limits.js";
import { authed } from "./routes.js";

/** Speech-to-text: PCM in, words out. */
export interface Stt {
  /** `prompt` replaces the sidecar's own prompt for this request (the shop's menu items, ADR-0048). */
  transcribe(pcm: Buffer, prompt?: string): Promise<string>;
}

/** The lunas-stt sidecar over HTTP (stt/serve.py). */
export function httpStt(url: string, timeoutMs: number): Stt {
  return {
    async transcribe(pcm, prompt) {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/octet-stream",
          ...(prompt ? { "x-stt-prompt": encodeURIComponent(prompt) } : {}),
        },
        body: new Uint8Array(pcm),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`stt answered ${res.status}`);
      const body = (await res.json()) as { text?: unknown };
      return typeof body.text === "string" ? body.text : "";
    },
  };
}

/** 16 kHz × 2 bytes per sample. */
const BYTES_PER_SECOND = 32_000;
/** 100 ms windows for the loudness check. */
const WINDOW_BYTES = 3_200;

/** Loudest 100 ms window (root mean square, 0..1) of signed 16-bit little-endian PCM. */
export function peakRms(pcm: Buffer): number {
  let peak = 0;
  for (let at = 0; at + 2 <= pcm.length; at += WINDOW_BYTES) {
    const end = Math.min(at + WINDOW_BYTES, pcm.length - (pcm.length % 2));
    let sum = 0;
    let n = 0;
    for (let i = at; i + 2 <= end; i += 2) {
      const x = pcm.readInt16LE(i) / 32768;
      sum += x * x;
      n += 1;
    }
    if (n > 0) peak = Math.max(peak, Math.sqrt(sum / n));
  }
  return peak;
}
/** Shorter than this is a slip of the finger, not speech (0.1 s). */
const MIN_BYTES = 3_200;

/** The shop's menu as voice orders see it: each preset's own name, or its built-in name in `messages` (English). */
export function voiceMenu(ctx: Ctx, shopId: string, messages: Messages): OrderItem[] {
  return ctx.store
    .presets(shopId)
    .map((p) => ({ label: (p.label ?? (p.labelKey ? t(messages, p.labelKey) : "")).trim(), amountNano: p.amountNano, key: p.labelKey }))
    .filter((m) => m.label !== "" && m.label !== m.key)
    .map(({ label, amountNano }) => ({ label, amountNano }));
}

export function voiceRoutes(app: FastifyInstance, ctx: Ctx, stt: Stt | null, messages: Messages = {}): void {
  const { config } = ctx;
  const maxBytes = config.voice.max_seconds * BYTES_PER_SECOND;
  const perDevice = new Window(config.voice.requests_per_minute_per_device, 60_000, ctx.now);
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: maxBytes + 1024 }, (_req, body, done) => {
    done(null, body);
  });

  app.post("/api/voice", { bodyLimit: maxBytes + 1024 }, async (req, reply) => {
    if (!config.voice.enabled || !stt) return reply.code(503).send({ error: "voice_unavailable" });
    const a = authed(ctx, req, reply);
    if (!a) return reply;
    if (!perDevice.hit(a.caller.tokenHash)) return reply.code(429).send({ error: "rate_limited" });
    const pcm = req.body;
    if (!Buffer.isBuffer(pcm) || pcm.length < MIN_BYTES || pcm.length % 2 !== 0) {
      return reply.code(400).send({ error: "invalid_audio" });
    }
    // Silence or a hum never reaches speech to text: Whisper can answer silence with words from its prompt ("five cents").
    if (peakRms(pcm) < config.voice.min_speech_rms) {
      req.log.info({ chars: 0, ok: false, seconds: pcm.length / BYTES_PER_SECOND }, "voice silent");
      return { text: "", amountNano: null, reason: "silence" };
    }
    const menu = config.voice.menu_orders ? voiceMenu(ctx, a.shop.id, messages) : [];
    let text: string;
    try {
      text = await stt.transcribe(pcm, menu.length > 0 ? orderPrompt(menu, config.voice.amount_prompt) : undefined);
    } catch (e) {
      req.log.warn({ err: e instanceof Error ? e.message : "stt error" }, "speech to text failed");
      return reply.code(502).send({ error: "stt_failed" });
    }
    const range: AmountRange | undefined =
      a.shop.mode === "demo" ? { min: gramToNano(config.demo.min_amount), max: gramToNano(config.demo.max_amount) } : undefined;
    const seconds = pcm.length / BYTES_PER_SECOND;
    // An item name decides first; a number word left over means part of the order was not understood (nothing is charged).
    const order = parseSpokenOrder(text, menu, range);
    if (order.ok || order.reason !== "no_item") {
      // Logged without the words: their length and the outcome are enough to see how voice is doing.
      req.log.info({ chars: text.length, ok: order.ok, order: true, seconds }, "voice");
      return order.ok
        ? { text, amountNano: order.nano.toString(), label: order.label }
        : { text, amountNano: null, reason: order.reason };
    }
    const parsed = parseSpokenAmount(text, range);
    req.log.info({ chars: text.length, ok: parsed.ok, order: false, seconds }, "voice");
    return parsed.ok ? { text, amountNano: parsed.nano.toString() } : { text, amountNano: null, reason: parsed.reason };
  });
}
