// Lens screens as data: which text goes in which slot at which brightness. Pure, tested without the SDK.
// Lens rules (docs/DESIGN.md): at most 3 content lines plus 1 hint, main line brightness 4, secondary 2, hint 1,
// exactly one event-capture container. Text comes from locales/<lang>.json, never from code.
import { t, type Messages } from "@lunas/shared";

export type ScreenName = "BOOT" | "READY";

/** Slot geometry on the 576 x 288 lens. One layout for every text screen, so changing screens is an in-place text update. */
export const LENS = { width: 576, height: 288 } as const;
export const SLOTS = [
  { name: "main", x: 24, y: 36, width: 528, height: 64, brightness: 4, capture: true },
  { name: "second", x: 24, y: 108, width: 528, height: 48, brightness: 2, capture: false },
  { name: "third", x: 24, y: 160, width: 528, height: 48, brightness: 2, capture: false },
  { name: "hint", x: 24, y: 228, width: 528, height: 40, brightness: 1, capture: false },
] as const;

export type SlotName = (typeof SLOTS)[number]["name"];
export type ScreenText = Readonly<Record<SlotName, string>>;

export interface ScreenContext {
  readonly shopName: string;
}

export function screenText(screen: ScreenName, messages: Messages, ctx: ScreenContext): ScreenText {
  switch (screen) {
    case "BOOT":
      return { main: t(messages, "screen.boot.title"), second: t(messages, "screen.boot.sub"), third: "", hint: "" };
    case "READY":
      return {
        main: t(messages, "screen.ready.title"),
        second: t(messages, "screen.ready.shop", { shop: ctx.shopName, network: t(messages, "network.testnet") }),
        third: t(messages, "asset.test"),
        hint: t(messages, "screen.ready.hint"),
      };
  }
}

/** Words on a screen (lens rule: at most 14). Separators such as "·" are not words. */
export function wordCount(text: ScreenText): number {
  return Object.values(text)
    .flatMap((line) => line.split(/\s+/))
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
