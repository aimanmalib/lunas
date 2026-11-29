// What each lens screen says (PRD §4.4). Every word comes from locales/<lang>.json; this file only chooses keys and fills slots.
// Testnet shops always name the asset "test GRAM" (REDTEAM R10); SIMULATED is added to the PAID line when the chain was not used.
import { t, type Messages } from "./i18n.js";
import type { LensState } from "./lens.js";
import type { Network } from "./matcher.js";
import { nanoToGram } from "./nano.js";

/** Glyphs from the documented lens set only (■ ● ○ ▶ ━ ─). */
export const GLYPH = { paid: "■", markerA: "●○", markerB: "○●" } as const;

export interface LensLines {
  readonly main: string;
  readonly second: string;
  readonly third: string;
  readonly hint: string;
}

export interface LensTextContext {
  readonly messages: Messages;
  readonly shopName: string;
  readonly network: Network;
  /** Server-synchronised now, ms; drives the countdown on WAITING. */
  readonly now: number;
  /** Alternates the live marker; the app advances it on a timer from config. */
  readonly tick: number;
  readonly today: { readonly count: number; readonly totalNano: bigint };
  /** Translated preset labels by amount, for the PICK list. */
  readonly presetLabels: ReadonlyMap<bigint, string>;
  /** Seconds the chain index runs late while it lags (ADR-0035); null or absent = current. Replaces the WAITING hint. */
  readonly lagS?: number | null;
}

export function assetLabel(messages: Messages, network: Network): string {
  return t(messages, network === "testnet" ? "asset.test" : "asset.main");
}

/** "0QAg…KZhK" → "0Q…KZhK": enough to recognise a sender without filling the lens. */
export function shortAddress(address: string): string {
  return address.length <= 8 ? address : `${address.slice(0, 2)}…${address.slice(-4)}`;
}

/** Seconds → "2:41". Never negative. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const lines = (main: string, second = "", third = "", hint = ""): LensLines => ({ main, second, third, hint });

function chargeLines(state: LensState, ctx: LensTextContext, asset: string): LensLines {
  const m = ctx.messages;
  const c = state.charge;
  if (!c) return lines(t(m, "screen.offline.sub"));
  const amount = nanoToGram(c.amountNano);
  const sub = t(m, "screen.waiting.sub", { code: c.code, left: clock((c.expiresAt - ctx.now) / 1000) });
  const marker = ctx.tick % 2 === 0 ? GLYPH.markerA : GLYPH.markerB;
  // A late index: the merchant must not hand over on the countdown alone (PRAHANTAR J12). Never shown over PAID.
  const late = ctx.lagS == null ? "" : t(m, "screen.waiting.late", { lag: ctx.lagS });
  switch (state.screen) {
    case "SEEN":
      return lines(t(m, "screen.seen.title"), sub, "", late);
    case "CANCEL":
      return lines(t(m, "screen.cancel.title"), t(m, "screen.waiting.title", { amount, asset }), "", t(m, "screen.confirm.hint"));
    case "SHORT":
      return lines(
        t(m, "screen.short.title", { paid: nanoToGram(c.receivedNano), amount }),
        t(m, "screen.short.sub", { rest: nanoToGram(c.amountNano - c.receivedNano) }),
        asset,
        t(m, "screen.short.hint"),
      );
    default:
      return lines(t(m, "screen.waiting.title", { amount, asset }), sub, marker, late || t(m, "screen.waiting.hint"));
  }
}

function paymentLines(state: LensState, ctx: LensTextContext, asset: string): LensLines {
  const m = ctx.messages;
  const p = state.payment;
  if (!p) return lines(t(m, "screen.ready.title"));
  const amount = nanoToGram(p.amountNano);
  const from = shortAddress(p.from);
  if (state.screen === "RECEIVED") {
    return lines(t(m, "screen.received.title", { amount, asset }), t(m, "screen.received.sub", { from }), "", t(m, "screen.paid.hint"));
  }
  // No latency on the lens: a per-payment figure would not be the measurement in docs/measured.md (ADR-0024).
  const sub = p.simulated
    ? t(m, "screen.paid.sub_simulated", { mode: t(m, "mode.simulated"), from })
    : t(m, "screen.paid.sub", { from });
  return lines(`${GLYPH.paid} ${t(m, "screen.paid.title", { amount, asset })}`, sub, "", t(m, "screen.paid.hint"));
}

/** Text for every screen except PICK, which is a list container (see pickItems). */
export function lensLines(state: LensState, ctx: LensTextContext): LensLines {
  const m = ctx.messages;
  const asset = assetLabel(m, ctx.network);
  switch (state.screen) {
    case "BOOT":
      return lines(t(m, "screen.boot.title"), t(m, "screen.boot.sub"));
    case "READY":
    case "PICK":
      return lines(
        t(m, "screen.ready.title"),
        t(m, "screen.ready.shop", { shop: ctx.shopName, network: t(m, `network.${ctx.network}`) }),
        t(m, "screen.ready.today", { count: ctx.today.count, total: nanoToGram(ctx.today.totalNano), asset }),
        t(m, state.voice ? "screen.ready.hint_voice" : "screen.ready.hint"),
      );
    case "LISTEN":
      return state.listenFailed
        ? lines(t(m, "screen.listen.fail"), "", "", t(m, "screen.listen.fail_hint"))
        : lines(t(m, "screen.listen.title"), t(m, "screen.listen.sub"));
    case "CONFIRM":
      return lines(t(m, "screen.confirm.title", { amount: nanoToGram(state.pending ?? 0n), asset }), state.pendingLabel ?? "", "", t(m, "screen.confirm.hint"));
    case "WAITING":
    case "SEEN":
    case "CANCEL":
    case "SHORT":
      return chargeLines(state, ctx, asset);
    case "PAID":
    case "RECEIVED":
      return paymentLines(state, ctx, asset);
    case "EXPIRED":
      return lines(t(m, "screen.expired.title"), t(m, "screen.expired.sub"), "", t(m, "screen.paid.hint"));
    case "OFFLINE":
      return lines(t(m, "screen.offline.title"), t(m, "screen.offline.sub"));
    case "PAIR":
      return lines(t(m, "screen.pair.title", { code: state.pairCode ?? "" }), t(m, "screen.pair.sub"), "", t(m, "screen.pair.hint"));
  }
}

/** The big-type band (PRAHANTAR J2): the decision word and the amount, drawn as a bitmap on the lens. */
export interface LensHero {
  /** "PAID" (decided: bright, large, framed) or "WAITING" (dim, small). */
  readonly word: string;
  readonly amount: string;
  readonly asset: string;
  readonly decided: boolean;
}

/** Only the two screens a shopkeeper glances at for the amount: an open charge and a matched payment. */
export function lensHero(state: LensState, ctx: LensTextContext): LensHero | null {
  const m = ctx.messages;
  const asset = assetLabel(m, ctx.network);
  if (state.screen === "WAITING" && state.charge) {
    return { word: t(m, "screen.waiting.word"), amount: nanoToGram(state.charge.amountNano), asset, decided: false };
  }
  if (state.screen === "PAID" && state.payment) {
    return { word: t(m, "screen.paid.word"), amount: nanoToGram(state.payment.amountNano), asset, decided: true };
  }
  return null;
}

/** PICK rows: presets (last used first), then "Say amount" only when voice is on (ADR-0024: no hint for a missing feature). */
export function pickItems(state: LensState, ctx: LensTextContext): string[] {
  const asset = assetLabel(ctx.messages, ctx.network);
  const rows = state.presets.map((amount) =>
    t(ctx.messages, "screen.pick.item", { label: ctx.presetLabels.get(amount) ?? "", amount: nanoToGram(amount), asset }),
  );
  return state.voice ? [...rows, t(ctx.messages, "screen.pick.say_amount")] : rows;
}

/** Words on a screen (lens rule: at most 14). Separators and glyphs such as "·" or "■" are not words. */
export function wordCount(text: LensLines): number {
  return Object.values(text)
    .flatMap((line) => line.split(/\s+/))
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
