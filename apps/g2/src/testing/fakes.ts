// Fakes for the controller tests: a manual clock, a recording display and an in-memory API shaped like the server's JSON.
import type { Api, Registered, StreamEvent, StreamHandlers } from "../api.js";
import type { Mic } from "../mic.js";
import { ApiError } from "../api.js";
import type { Clock } from "../controller.js";
import type { Display } from "../display.js";
import type { HubEventLike } from "../events.js";
import type { LensView } from "../lens-view.js";
import type { KeyValue } from "../prefs.js";
import type { ChargeJson, StateJson } from "../wire.js";

export class ManualClock implements Clock {
  private t = Date.UTC(2026, 10, 27, 3, 0, 0);
  private readonly tasks: { at: number; every: number | null; fn: () => void; live: boolean }[] = [];
  now(): number {
    return this.t;
  }
  after(ms: number, fn: () => void): () => void {
    const task = { at: this.t + ms, every: null, fn, live: true };
    this.tasks.push(task);
    return () => (task.live = false);
  }
  every(ms: number, fn: () => void): () => void {
    const task = { at: this.t + ms, every: ms, fn, live: true };
    this.tasks.push(task);
    return () => (task.live = false);
  }
  advance(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      const due = this.tasks.filter((k) => k.live && k.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.t = due.at;
      if (due.every === null) due.live = false;
      else due.at += due.every;
      due.fn();
    }
    this.t = end;
  }
}

export class FakeDisplay implements Display {
  readonly views: LensView[] = [];
  readonly menus: (readonly string[])[] = [];
  exits = 0;
  private handler: ((e: HubEventLike) => void) | undefined;
  show(view: LensView, menu: readonly string[]): Promise<void> {
    this.views.push(view);
    this.menus.push(menu);
    return Promise.resolve();
  }
  onEvent(handler: (e: HubEventLike) => void): void {
    this.handler = handler;
  }
  requestExit(): Promise<void> {
    this.exits += 1;
    return Promise.resolve();
  }
  press(e: HubEventLike): void {
    this.handler?.(e);
  }
  last(): LensView | undefined {
    return this.views.at(-1);
  }
}

export class MemoryKv implements KeyValue {
  readonly data = new Map<string, string>();
  get(k: string): Promise<string | null> {
    return Promise.resolve(this.data.get(k) ?? null);
  }
  set(k: string, v: string): Promise<void> {
    this.data.set(k, v);
    return Promise.resolve();
  }
}

export const SHOP = { id: "shop_1", name: "Fixture Shop", mode: "demo", network: "testnet", address: "0QFixtureAddressXYZ1" } as const;

export class FakeApi implements Api {
  registered = 0;
  validToken = "dev-token-1";
  readonly charges: { amountNano: bigint }[] = [];
  readonly cancelled: string[] = [];
  demoPays = 0;
  demoError: string | null = null;
  handlers: StreamHandlers | null = null;
  presets = [
    { labelKey: "preset.kopi_o", label: null, amountNano: "20000000", lastUsedAt: null as number | null },
    { labelKey: "preset.teh_tarik", label: null, amountNano: "30000000", lastUsedAt: null as number | null },
  ];
  online = true;
  today = { count: 0, totalNano: "0" };

  constructor(private readonly clock: Clock) {}

  register(): Promise<Registered> {
    this.registered += 1;
    return Promise.resolve({ deviceToken: this.validToken, streamToken: "stream-token-1", shop: SHOP });
  }
  state(token: string): Promise<StateJson | null> {
    if (token !== this.validToken) return Promise.resolve(null);
    return Promise.resolve(this.stateJson(null));
  }
  stateJson(charge: ChargeJson | null): StateJson {
    return {
      shop: SHOP,
      presets: this.presets,
      charge,
      lastPaid: null,
      today: this.today,
      chain: { name: "fake", simulated: true, online: this.online },
      settings: { ttlS: 180, paidHoldS: 8 },
      serverTime: this.clock.now(),
    };
  }
  createCharge(_token: string, amountNano: bigint): Promise<ChargeJson> {
    this.charges.push({ amountNano });
    return Promise.resolve(this.charge(`c${this.charges.length}`, amountNano, "open"));
  }
  charge(id: string, amountNano: bigint, status: ChargeJson["status"], receivedNano = 0n): ChargeJson {
    const at = this.clock.now();
    return { id, code: "L7K2", amountNano: amountNano.toString(), receivedNano: receivedNano.toString(), status, network: "testnet", createdAt: at, expiresAt: at + 180_000 };
  }
  cancelCharge(_token: string, id: string): Promise<ChargeJson> {
    this.cancelled.push(id);
    return Promise.resolve(this.charge(id, 1n, "cancelled"));
  }
  demoPay(): Promise<void> {
    if (this.demoError) return Promise.reject(new ApiError(503, this.demoError));
    this.demoPays += 1;
    return Promise.resolve();
  }
  pairCodes = 0;
  pairCode(): Promise<{ code: string; expiresAt: number }> {
    this.pairCodes += 1;
    return Promise.resolve({ code: "483201", expiresAt: this.clock.now() + 600_000 });
  }
  stream(_token: string, h: StreamHandlers): () => void {
    this.handlers = h;
    h.onOpen();
    h.onEvent({ kind: "state", data: this.stateJson(null) });
    return () => (this.handlers = null);
  }
  push(e: StreamEvent): void {
    this.handlers?.onEvent(e);
  }
  /** What /api/voice answers next: an amount in nanograms, null (not heard) or an error status. */
  voiceAnswer: string | null | number = "50000000";
  /** What an order by item name named ("2 x Teh tarik"); null = a spoken amount. */
  voiceLabel: string | null = null;
  readonly voiced: number[] = [];
  voice(_token: string, pcm: Uint8Array): Promise<{ text: string; amountNano: string | null; label: string | null }> {
    this.voiced.push(pcm.byteLength);
    const a = this.voiceAnswer;
    if (typeof a === "number") return Promise.reject(new ApiError(a, "stt_failed"));
    return Promise.resolve({ text: a === null ? "hello" : "five cents", amountNano: a, label: a === null ? null : this.voiceLabel });
  }
}

/** Microphone stand-in: records whatever `feed` pushes between start and stop; `pause()` plays the speaker going quiet. */
export class FakeMic implements Mic {
  available = true;
  starts = 0;
  stops = 0;
  private bytes = new Uint8Array();
  private onPause: (() => void) | null = null;
  recording = false;

  start(onPause: () => void): Promise<boolean> {
    this.starts += 1;
    if (!this.available) return Promise.resolve(false);
    this.recording = true;
    this.onPause = onPause;
    this.bytes = new Uint8Array();
    return Promise.resolve(true);
  }
  feed(seconds: number): void {
    if (this.recording) this.bytes = new Uint8Array(this.bytes.byteLength + Math.round(seconds * 32_000));
  }
  pause(): void {
    this.onPause?.();
  }
  stop(): Promise<Uint8Array> {
    this.stops += 1;
    this.recording = false;
    return Promise.resolve(this.bytes);
  }
}
