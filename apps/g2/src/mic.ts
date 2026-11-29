// Microphone for voice amounts (ADR-0046). The lens sends what the merchant said to POST /api/voice as raw PCM: 16 kHz,
// mono, signed 16-bit little-endian, the format the G2 microphone delivers. A small energy check ends the recording after
// speech followed by a pause, so "Say amount" works without holding; releasing a hold ends it too.

export interface Mic {
  /** Starts recording; `onPause` fires once speech was heard and then stopped. False = no microphone or no permission. */
  start(onPause: () => void): Promise<boolean>;
  /** Stops recording and returns everything captured since start (empty when nothing was). */
  stop(): Promise<Uint8Array>;
}

/** 16 kHz × 2 bytes. */
export const PCM_BYTES_PER_SECOND = 32_000;

export interface PauseRule {
  /** Root mean square (0..1) at or above which a chunk counts as speech. */
  readonly speechRms: number;
  /** Quiet after speech that ends the recording. */
  readonly pauseMs: number;
  /** Recording cap in bytes (config voice.max_seconds). */
  readonly maxBytes: number;
}

export const DEFAULT_PAUSE: PauseRule = { speechRms: 0.02, pauseMs: 800, maxBytes: 5 * PCM_BYTES_PER_SECOND };

/** Root mean square of signed 16-bit little-endian samples, 0..1. */
export function rms(pcm: Uint8Array): number {
  const n = Math.floor(pcm.byteLength / 2);
  if (n === 0) return 0;
  const v = new DataView(pcm.buffer, pcm.byteOffset, n * 2);
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    const x = v.getInt16(i * 2, true) / 32768;
    sum += x * x;
  }
  return Math.sqrt(sum / n);
}

/** Collects PCM chunks up to the cap and calls `onPause` once, after speech followed by `pauseMs` of quiet. */
export class PcmCollector {
  private chunks: Uint8Array[] = [];
  private bytes = 0;
  private spoke = false;
  private quietMs = 0;
  private paused = false;

  constructor(
    private readonly onPause: () => void,
    private readonly rule: PauseRule = DEFAULT_PAUSE,
  ) {}

  push(chunk: Uint8Array): void {
    const room = this.rule.maxBytes - this.bytes;
    if (room <= 0) return;
    const even = chunk.byteLength - (chunk.byteLength % 2);
    const take = chunk.subarray(0, Math.min(even, room));
    if (take.byteLength === 0) return;
    this.chunks.push(take.slice());
    this.bytes += take.byteLength;
    if (rms(take) >= this.rule.speechRms) {
      this.spoke = true;
      this.quietMs = 0;
    } else if (this.spoke) {
      this.quietMs += (take.byteLength / PCM_BYTES_PER_SECOND) * 1000;
    }
    if (!this.paused && ((this.spoke && this.quietMs >= this.rule.pauseMs) || this.bytes >= this.rule.maxBytes)) {
      this.paused = true;
      this.onPause();
    }
  }

  take(): Uint8Array {
    const out = new Uint8Array(this.bytes);
    let at = 0;
    for (const c of this.chunks) {
      out.set(c, at);
      at += c.byteLength;
    }
    this.chunks = [];
    this.bytes = 0;
    return out;
  }
}

/** Float samples (-1..1) at `rate` Hz → 16 kHz signed 16-bit little-endian, averaging each output sample's input span. */
export function toPcm16k(input: Float32Array, rate: number): Uint8Array {
  const ratio = rate / 16_000;
  const n = Math.floor(input.length / ratio);
  const out = new Uint8Array(n * 2);
  const v = new DataView(out.buffer);
  for (let i = 0; i < n; i += 1) {
    const from = Math.floor(i * ratio);
    const to = Math.max(from + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = from; j < to && j < input.length; j += 1) sum += input[j] ?? 0;
    const x = Math.max(-1, Math.min(1, sum / (to - from)));
    v.setInt16(i * 2, Math.round(x * 32767), true);
  }
  return out;
}

/** audioEvent.audioPcm as the SDK hands it over: bytes, a number array (after JSON) or base64 text. */
export function pcmBytes(raw: unknown): Uint8Array | null {
  if (raw instanceof Uint8Array) return raw;
  if (Array.isArray(raw)) return Uint8Array.from(raw as number[]);
  if (typeof raw === "string" && raw.length > 0) {
    try {
      const bin = atob(raw);
      return Uint8Array.from(bin, (c) => c.charCodeAt(0));
    } catch {
      return null;
    }
  }
  return null;
}

/** The G2 microphone through the Even Hub SDK: open/close come from the bridge, PCM arrives as audioEvent chunks. */
export class EvenMic implements Mic {
  private collector: PcmCollector | null = null;

  constructor(
    private readonly io: {
      readonly open: () => Promise<boolean>;
      readonly close: () => Promise<unknown>;
      readonly onAudio: (feed: (raw: unknown) => void) => void;
    },
    private readonly rule: PauseRule = DEFAULT_PAUSE,
  ) {
    io.onAudio((raw) => {
      const bytes = pcmBytes(raw);
      if (bytes && this.collector) this.collector.push(bytes);
    });
  }

  async start(onPause: () => void): Promise<boolean> {
    this.collector = new PcmCollector(onPause, this.rule);
    try {
      if (await this.io.open()) return true;
    } catch {
      // Falls through: no microphone.
    }
    this.collector = null;
    return false;
  }

  async stop(): Promise<Uint8Array> {
    await this.io.close().catch(() => undefined);
    const c = this.collector;
    this.collector = null;
    return c ? c.take() : new Uint8Array();
  }
}

/** The browser preview's microphone (getUserMedia), converted to the same PCM the glasses send. */
export class BrowserMic implements Mic {
  private collector: PcmCollector | null = null;
  private stopAll: (() => void) | null = null;
  private ctx: AudioContext | null = null;

  constructor(private readonly rule: PauseRule = DEFAULT_PAUSE) {}

  /** Call synchronously inside the tap or click that starts listening: Safari on iPhone only lets an AudioContext run when
   * it is created or resumed in a user gesture, and the microphone prompt in start() ends that gesture. */
  prime(): void {
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === "suspended") void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  async start(onPause: () => void): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      const ctx = this.ctx ?? new AudioContext();
      this.ctx = ctx;
      if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);
      const source = ctx.createMediaStreamSource(stream);
      // ScriptProcessorNode is deprecated but runs everywhere without a worklet file; 4096 frames ≈ 85 ms at 48 kHz.
      const node = ctx.createScriptProcessor(4096, 1, 1);
      const collector = new PcmCollector(onPause, this.rule);
      node.onaudioprocess = (ev) => collector.push(toPcm16k(ev.inputBuffer.getChannelData(0), ctx.sampleRate));
      source.connect(node);
      node.connect(ctx.destination);
      this.collector = collector;
      this.stopAll = () => {
        node.disconnect();
        source.disconnect();
        for (const track of stream.getTracks()) track.stop();
        // The context stays open for the next press (closing it would need a new user gesture on iPhone).
      };
      return true;
    } catch {
      return false;
    }
  }

  stop(): Promise<Uint8Array> {
    this.stopAll?.();
    this.stopAll = null;
    const c = this.collector;
    this.collector = null;
    return Promise.resolve(c ? c.take() : new Uint8Array());
  }
}
