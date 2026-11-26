// What the lens shows, as data: a text page (4 slots) or the PICK list. Pure, tested without the SDK.
// Lens rules (docs/DESIGN.md): at most 3 content lines plus 1 hint, main line brightness 4, secondary 2, hint 1,
// exactly one event-capture container. Text comes from locales/<lang>.json through @lunas/shared, never from code.
import {
  lensHero,
  lensLines,
  pickItems,
  t,
  type LensHero,
  type LensLines,
  type LensState,
  type LensTextContext,
  type MenuItem,
  type Messages,
} from "@lunas/shared";

export const LENS = { width: 576, height: 288 } as const;

/** Text slots. One layout for every text screen, so most screen changes are in-place text updates. */
export const SLOTS = [
  { name: "main", x: 24, y: 36, width: 528, height: 64, brightness: 4, capture: true },
  { name: "second", x: 24, y: 108, width: 528, height: 48, brightness: 2, capture: false },
  { name: "third", x: 24, y: 160, width: 528, height: 48, brightness: 2, capture: false },
  { name: "hint", x: 24, y: 228, width: 528, height: 40, brightness: 1, capture: false },
] as const;

/** Text under the big-type band (hero page): the band replaces the main slot; the second line takes event capture. */
export const HERO_SLOTS = [
  { name: "second", x: 24, y: 160, width: 528, height: 36, brightness: 2, capture: true },
  { name: "third", x: 24, y: 196, width: 528, height: 32, brightness: 2, capture: false },
  { name: "hint", x: 24, y: 228, width: 528, height: 40, brightness: 1, capture: false },
] as const;

/** PICK: a firmware list (it scrolls itself and reports the chosen row) above the hint slot. */
export const LIST = { name: "pick", x: 24, y: 16, width: 528, height: 204, capture: true } as const;
export const LIST_HINT = { name: "hint", x: 24, y: 228, width: 528, height: 40, brightness: 1 } as const;

/** PAID is framed (PRD §4.4): a border on the main slot. Values are firmware greyscale levels and pixels. */
export const PAID_FRAME = { borderWidth: 2, borderColor: 15, borderRadius: 6, paddingLength: 6 } as const;

export type LensView =
  | {
      readonly layout: "text";
      readonly framed: boolean;
      readonly lines: LensLines;
      /** The big-type band (WAITING, PAID) when [lens] big_type is on; `lines.main` stays as the plain-text fallback. */
      readonly hero?: LensHero;
    }
  | { readonly layout: "list"; readonly items: readonly string[]; readonly hint: string };

export function lensView(state: LensState, ctx: LensTextContext, bigType = false): LensView {
  if (state.screen === "PICK") {
    return { layout: "list", items: pickItems(state, ctx), hint: t(ctx.messages, "screen.pick.hint") };
  }
  const view = { layout: "text", framed: state.screen === "PAID", lines: lensLines(state, ctx) } as const;
  const hero = bigType ? lensHero(state, ctx) : null;
  return hero ? { ...view, hero } : view;
}

/** The same screen without the band: what the glasses show when the bitmap could not be sent. */
export function plainView(view: LensView): LensView {
  if (view.layout !== "text" || !view.hero) return view;
  return { layout: "text", framed: view.framed, lines: view.lines };
}

/** Same layout = text can be updated in place; a different key = the page is rebuilt (always with the menu). */
export function layoutKey(view: LensView, menu: readonly string[]): string {
  const page = view.layout === "list" ? `list:${view.items.join("\u0001")}` : view.hero ? "text:hero" : `text:${view.framed ? "framed" : "plain"}`;
  return `${page}|menu:${menu.join("\u0001")}`;
}

export function menuLabels(messages: Messages, menu: readonly MenuItem[]): string[] {
  return menu.map((item) => t(messages, `menu.${item}`));
}
