// Screen loop. This slice: BOOT then READY, double tap asks for the system exit dialog.
// Every screen change prints one `[lunas] screen=<NAME>` line: simulator tests assert on it.
import type { Messages } from "@lunas/shared";
import type { Display } from "./display.js";
import { screenText, type ScreenContext, type ScreenName } from "./screens.js";

export interface App {
  readonly screen: () => ScreenName;
}

export async function startApp(display: Display, messages: Messages, ctx: ScreenContext, log = console.info): Promise<App> {
  let current: ScreenName = "BOOT";
  const go = async (next: ScreenName): Promise<void> => {
    await display.show(screenText(next, messages, ctx));
    current = next;
    log(`[lunas] screen=${next}`);
  };
  display.onInput((input) => {
    if (input === "double_click") {
      log("[lunas] exit=requested");
      void display.requestExit();
    }
  });
  await go("BOOT");
  await go("READY");
  return { screen: () => current };
}
