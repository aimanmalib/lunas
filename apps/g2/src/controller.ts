// The glasses app loop: SDK input and server events → the pure lens reducer (@lunas/shared) → effects (API calls, timers)
// → one render. Clock, API, display and storage are injected, so the whole loop is tested without the SDK or a network.
// Every screen change prints `[lunas] screen=<NAME>`: the simulator tests assert on it.
import {
  initialLens,
  reduceLens,
  type Effect,
  type LensEvent,
  type LensState,
  type LensTextContext,
  type Messages,
  type Network,
} from "@lunas/shared";
import { t } from "@lunas/shared";
import type { Api, StreamEvent } from "./api.js";
import type { Display } from "./display.js";
import { isExit, isRelease, toLensEvent, type HubEventLike } from "./events.js";
import type { Mic } from "./mic.js";
import { lensView, menuLabels, type LensView } from "./lens-view.js";
import type { Prefs, PrefsStore } from "./prefs.js";
import type { Settings } from "./settings.js";
import { chargeEvents, paymentView, stateEvents, type ChargeJson, type ShopJson, type StateJson } from "./wire.js";

export interface Clock {
  now(): number;
  after(ms: number, fn: () => void): () => void;
  every(ms: number, fn: () => void): () => void;
}

export type Language = "en" | "ms";

export interface Snapshot {
  readonly screen: LensState["screen"];
  readonly view: LensView;
  /** Selected PICK row (the firmware list tracks it on the glasses; the browser preview draws it). */
  readonly pick: number;
  readonly language: Language;
  readonly shop: ShopJson | null;
  readonly chargeId: string | null;
  readonly canSimulate: boolean;
  readonly autoPay: boolean;
  readonly simulated: boolean;
  /** Message key of the last problem worth showing on the phone (null = none). */
  readonly problem: string | null;
  /** Seconds the TON Center index runs late, while it lags beyond the warning (ADR-0035); null = current. */
  readonly lagS: number | null;
}

export interface ControllerDeps {
  readonly display: Display;
  readonly api: Api;
  readonly prefs: PrefsStore;
  readonly settings: Settings;
  readonly messages: Readonly<Record<Language, Messages>>;
  readonly clock: Clock;
  readonly defaultLanguage: Language;
  readonly log?: (line: string) => void;
  /** Microphone for hold-to-speak and "Say amount" (ADR-0046); omitted = LISTEN ends with "Didn't catch that". */
  readonly mic?: Mic | null;
}

const ARMED = new Set(["WAITING", "SEEN", "SHORT", "CANCEL"]);

/** Less than 0.3 s of audio is a slip, not an amount (16 kHz × 2 bytes × 0.3). */
const MIN_VOICE_BYTES = 9_600;

export class Controller {
  private state: LensState;
  private prefs: Prefs | null = null;
  private language: Language;
  private shop: ShopJson | null = null;
  private network: Network = "testnet";
  private simulated = false;
  private today = { count: 0, totalNano: 0n };
  private presetLabels = new Map<bigint, string>();
  private presetKeys: { amountNano: bigint; labelKey: string | null; label: string | null }[] = [];
  private paidHoldMs = 8000;
  private clockSkew = 0;
  private chargeId: string | null = null;
  private sentAt = new Map<string, number>();
  private problem: string | null = null;
  private lastScreen: string | null = null;
  private rendering: Promise<void> = Promise.resolve();
  private lagS: number | null = null;
  private readonly timers = new Map<string, () => void>();
  private readonly listeners = new Set<(s: Snapshot) => void>();
  private stopStream: (() => void) | null = null;
  /** A recording is running (LISTEN): the next release, pause or time limit sends it. */
  private recording = false;
  private readonly log: (line: string) => void;

  constructor(private readonly d: ControllerDeps) {
    this.language = d.defaultLanguage;
    this.state = initialLens([], d.settings.voice);
    this.log = d.log ?? ((l) => console.info(l));
  }

  /** BOOT → device → state → live stream. Never leaves the lens black: BOOT shows until the server answers. */
  async start(): Promise<void> {
    this.d.display.onEvent((e) => this.onHubEvent(e));
    this.render();
    this.prefs = await this.d.prefs.load();
    if (this.prefs.language) this.language = this.prefs.language;
    this.render();
    this.d.clock.every(1000, () => {
      if (ARMED.has(this.state.screen)) this.render();
    });
    await this.connect();
  }

  subscribe(fn: (s: Snapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => this.listeners.delete(fn);
  }

  snapshot(): Snapshot {
    const autoPay = this.prefs?.autoPay ?? true;
    return {
      screen: this.state.screen,
      view: lensView(this.state, this.textContext(), this.d.settings.bigType),
      pick: this.state.pick,
      language: this.language,
      shop: this.shop,
      chargeId: this.chargeId,
      canSimulate: this.shop?.mode === "demo" && this.chargeId !== null && !this.sentAt.has(this.chargeId) && ARMED.has(this.state.screen),
      autoPay,
      simulated: this.simulated,
      problem: this.problem,
      lagS: this.lagS,
    };
  }

  messages(): Messages {
    return this.d.messages[this.language];
  }

  /** Phone button "Simulate a customer (testnet)": the server's demo customer wallet pays the open charge. */
  async simulateCustomer(): Promise<void> {
    const id = this.chargeId;
    if (!this.shop || id === null || this.sentAt.has(id)) return;
    this.sentAt.set(id, this.d.clock.now());
    this.clearTimer("autopay");
    this.publish();
    try {
      await this.d.api.demoPay(this.shop.id);
      this.setProblem(null);
    } catch (e) {
      this.sentAt.delete(id);
      this.setProblem(problemKey(e));
    }
  }

  async setAutoPay(on: boolean): Promise<void> {
    await this.savePrefs({ autoPay: on });
    if (!on) this.clearTimer("autopay");
    else if (this.chargeId) this.armAutoPay(this.chargeId);
    this.publish();
  }

  async setLanguage(language: Language): Promise<void> {
    this.language = language;
    this.refreshLabels();
    await this.savePrefs({ language });
    this.render();
  }

  // ---- connection ------------------------------------------------------------------------------------------------------

  private async connect(): Promise<void> {
    let state: StateJson | null = null;
    try {
      if (this.prefs?.deviceToken) state = await this.d.api.state(this.prefs.deviceToken);
      if (state === null) {
        const reg = await this.d.api.register(this.language);
        await this.savePrefs({ deviceToken: reg.deviceToken, streamToken: reg.streamToken, shopId: reg.shop.id });
        state = await this.d.api.state(reg.deviceToken);
      }
    } catch (e) {
      this.setProblem(problemKey(e));
    }
    if (state === null) {
      this.dispatch({ type: "offline" });
      this.after("reconnect", this.d.settings.streamOfflineAfterS * 1000, () => void this.connect());
      return;
    }
    this.applyState(state);
    this.openStream();
  }

  private openStream(): void {
    const token = this.prefs?.streamToken;
    if (!token) return;
    this.stopStream?.();
    this.stopStream = this.d.api.stream(token, {
      onOpen: () => this.clearTimer("offline"),
      onError: () => {
        if (this.timers.has("offline")) return;
        this.after("offline", this.d.settings.streamOfflineAfterS * 1000, () => this.dispatch({ type: "offline" }));
      },
      onEvent: (e) => this.onStream(e),
    });
  }

  private onStream(e: StreamEvent): void {
    this.clearTimer("offline");
    switch (e.kind) {
      case "state":
        this.applyState(e.data);
        return;
      case "charge":
        this.onCharge(e.data);
        return;
      case "paid": {
        if (e.data.charge.id !== this.chargeId) return;
        this.chargeId = null;
        this.dispatch({ type: "paid", payment: paymentView(e.data.payment) });
        void this.refreshToday();
        return;
      }
      case "received":
        this.dispatch({ type: "received", payment: paymentView(e.data.payment) });
        return;
      case "paired":
        this.dispatch({ type: "paired" });
        return;
      case "chain_lag":
        this.lagS = e.data.lagging ? e.data.lagS : null;
        this.render();
        return;
    }
  }

  private async requestPairCode(): Promise<void> {
    const token = this.prefs?.deviceToken;
    if (!token) return;
    try {
      const { code } = await this.d.api.pairCode(token);
      this.setProblem(null);
      // "483201" → "483 201": two groups read faster on the lens.
      this.dispatch({ type: "pair_code", code: `${code.slice(0, 3)} ${code.slice(3)}` });
    } catch (e) {
      this.setProblem(problemKey(e));
    }
  }

  private applyState(s: StateJson): void {
    this.shop = s.shop;
    this.network = s.shop.network;
    this.simulated = s.chain.simulated;
    this.lagS = s.chain.lagging ? (s.chain.lagS ?? null) : null;
    this.today = { count: s.today.count, totalNano: BigInt(s.today.totalNano) };
    this.paidHoldMs = s.settings.paidHoldS * 1000;
    this.clockSkew = s.serverTime - this.d.clock.now();
    this.presetKeys = s.presets.map((p) => ({ amountNano: BigInt(p.amountNano), labelKey: p.labelKey, label: p.label }));
    this.refreshLabels();
    const openId = this.chargeId;
    const events = stateEvents(s, openId);
    if (s.charge?.status === "open") this.trackCharge(s.charge);
    else if (s.charge === null || s.charge.id === openId) this.chargeId = null;
    for (const e of events) this.dispatch(e);
  }

  private onCharge(c: ChargeJson): void {
    if (c.status === "open") this.trackCharge(c);
    else if (c.id !== this.chargeId) return;
    else if (c.status !== "paid") this.chargeId = null;
    for (const e of chargeEvents(c)) this.dispatch(e);
  }

  private trackCharge(c: ChargeJson): void {
    if (this.chargeId === c.id) return;
    this.chargeId = c.id;
    this.armAutoPay(c.id);
  }

  /** Demo shops pay themselves after a short pause (PRD §4.5), unless the merchant switched it off on the phone. */
  private armAutoPay(id: string): void {
    if (this.shop?.mode !== "demo" || !(this.prefs?.autoPay ?? true) || this.sentAt.has(id)) return;
    this.after("autopay", this.d.settings.autoPayDelayS * 1000, () => {
      if (this.chargeId === id) void this.simulateCustomer();
    });
  }

  private async refreshToday(): Promise<void> {
    const token = this.prefs?.deviceToken;
    if (!token) return;
    try {
      const s = await this.d.api.state(token);
      if (s) this.today = { count: s.today.count, totalNano: BigInt(s.today.totalNano) };
      this.render();
    } catch {
      // The READY line keeps the last total; the next state event corrects it.
    }
  }

  // ---- lens loop -------------------------------------------------------------------------------------------------------

  private onHubEvent(e: HubEventLike): void {
    if (isExit(e)) {
      this.stopStream?.();
      return;
    }
    if (isRelease(e)) {
      this.release();
      return;
    }
    const event = toLensEvent(e, this.state.screen, this.d.settings.menu);
    if (event) this.dispatch(event);
  }

  dispatch(event: LensEvent): void {
    const step = reduceLens(this.state, event);
    this.state = step.state;
    for (const effect of step.effects) this.perform(effect);
    this.render();
  }

  private perform(effect: Effect): void {
    switch (effect.type) {
      case "create_charge":
        void this.createCharge(effect.amountNano);
        return;
      case "cancel_charge": {
        const id = this.chargeId;
        const token = this.prefs?.deviceToken;
        this.chargeId = null;
        this.clearTimer("autopay");
        if (id && token) void this.d.api.cancelCharge(token, id).catch((e: unknown) => this.setProblem(problemKey(e)));
        return;
      }
      case "exit_dialog":
        this.log("[lunas] exit=requested");
        void this.d.display.requestExit();
        return;
      case "start_listen":
        void this.startListen();
        return;
      case "stop_listen":
        // LISTEN left (an amount heard, or double tap): a recording still running is dropped, never sent.
        this.clearTimer("listen");
        if (this.recording) {
          this.recording = false;
          void this.d.mic?.stop();
        }
        return;
      case "request_pair_code":
        void this.requestPairCode();
        return;
      case "toggle_language":
        void this.setLanguage(this.language === "en" ? "ms" : "en");
        return;
      case "start_paid_hold":
        this.after("paid", this.paidHoldMs, () => this.dispatch({ type: "hold_elapsed" }));
        return;
    }
  }

  private async createCharge(amountNano: bigint): Promise<void> {
    const token = this.prefs?.deviceToken;
    if (!token) return;
    try {
      const c = await this.d.api.createCharge(token, amountNano);
      this.setProblem(null);
      this.onCharge(c);
    } catch (e) {
      this.setProblem(problemKey(e));
    }
  }

  private textContext(): LensTextContext {
    return {
      messages: this.messages(),
      shopName: this.shop?.name ?? "",
      network: this.network,
      now: this.d.clock.now() + this.clockSkew,
      tick: Math.floor(this.d.clock.now() / (this.d.settings.markerS * 1000)),
      today: this.today,
      presetLabels: this.presetLabels,
      lagS: this.lagS,
    };
  }

  private refreshLabels(): void {
    const m = this.messages();
    this.presetLabels = new Map(this.presetKeys.map((p) => [p.amountNano, p.label ?? (p.labelKey ? t(m, p.labelKey) : "")]));
  }

  private render(): void {
    const view = lensView(this.state, this.textContext(), this.d.settings.bigType);
    const menu = menuLabels(this.messages(), this.d.settings.menu);
    const screen = this.state.screen;
    this.rendering = this.rendering
      .then(() => this.d.display.show(view, menu))
      .then(() => {
        if (screen !== this.lastScreen) {
          this.lastScreen = screen;
          this.log(`[lunas] screen=${screen}`);
        }
      })
      .catch((e: unknown) => console.error("[lunas] render failed", e));
    this.publish();
  }

  /** Resolves when every render queued so far reached the display (tests). */
  settled(): Promise<void> {
    return this.rendering;
  }

  private publish(): void {
    const s = this.snapshot();
    for (const fn of this.listeners) fn(s);
  }

  private setProblem(key: string | null): void {
    this.problem = key;
    this.publish();
  }

  private async savePrefs(patch: Partial<Prefs>): Promise<void> {
    const base = this.prefs ?? { deviceToken: null, streamToken: null, shopId: null, language: null, autoPay: null };
    this.prefs = { ...base, ...patch };
    await this.d.prefs.save(this.prefs);
  }

  /** Hold released (touch pad, ring or the preview's hold button): ends the recording and sends it. */
  release(): void {
    if (this.state.screen === "LISTEN") void this.finishListen();
  }

  private async startListen(): Promise<void> {
    const mic = this.d.mic;
    this.recording = true;
    const ok = mic ? await mic.start(() => void this.finishListen()) : false;
    if (!this.recording) {
      // Released or cancelled while the microphone was starting (a permission prompt): nothing to send.
      if (ok) void mic?.stop();
      return;
    }
    if (!ok) {
      this.recording = false;
      this.log("[lunas] voice=no-mic");
      this.dispatch({ type: "voice", amountNano: null });
      return;
    }
    this.log("[lunas] voice=listening");
    this.after("listen", this.d.settings.voiceMaxS * 1000, () => void this.finishListen());
  }

  /** Stops the microphone and asks the server what amount was said; anything but an amount reads "Didn't catch that". */
  private async finishListen(): Promise<void> {
    if (!this.recording) return;
    this.recording = false;
    this.clearTimer("listen");
    const pcm = (await this.d.mic?.stop()) ?? new Uint8Array();
    const token = this.prefs?.deviceToken;
    if (!token || pcm.byteLength < MIN_VOICE_BYTES) {
      this.log("[lunas] voice=too-short");
      this.dispatch({ type: "voice", amountNano: null });
      return;
    }
    try {
      const r = await this.d.api.voice(token, pcm);
      this.log(`[lunas] voice=${r.amountNano === null ? "none" : r.label ? "order" : "amount"}`);
      this.dispatch({ type: "voice", amountNano: r.amountNano === null ? null : BigInt(r.amountNano), label: r.label ?? null });
    } catch (e) {
      this.log(`[lunas] voice=error ${problemKey(e)}`);
      this.dispatch({ type: "voice", amountNano: null });
    }
  }

  private after(name: string, ms: number, fn: () => void): void {
    this.clearTimer(name);
    const cancel = this.d.clock.after(ms, () => {
      this.timers.delete(name);
      fn();
    });
    this.timers.set(name, cancel);
  }

  private clearTimer(name: string): void {
    this.timers.get(name)?.();
    this.timers.delete(name);
  }
}

/** Server error code → message key for the phone. Unknown failures read as a connection problem. */
export function problemKey(e: unknown): string {
  const code = (e as { code?: unknown }).code;
  switch (code) {
    case "demo_low_balance":
    case "demo_unavailable":
    case "rate_limited":
    case "amount_out_of_range":
    case "already_sent":
    case "demo_busy":
    case "demo_pay_failed":
      return `phone.problem.${code}`;
    default:
      return "phone.problem.connection";
  }
}
