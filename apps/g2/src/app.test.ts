import { describe, expect, it } from "vitest";
import { startApp } from "./app.js";
import type { Display } from "./display.js";
import type { Input } from "./events.js";
import type { ScreenText } from "./screens.js";

class FakeDisplay implements Display {
  readonly frames: ScreenText[] = [];
  exits = 0;
  private handler: ((input: Input) => void) | undefined;
  async show(text: ScreenText): Promise<void> {
    this.frames.push(text);
  }
  onInput(handler: (input: Input) => void): void {
    this.handler = handler;
  }
  async requestExit(): Promise<void> {
    this.exits += 1;
  }
  press(input: Input): void {
    this.handler?.(input);
  }
}

const messages = { "screen.boot.title": "B", "screen.ready.title": "R" };

describe("startApp", () => {
  it("shows BOOT then READY and logs each screen", async () => {
    const display = new FakeDisplay();
    const lines: string[] = [];
    const app = await startApp(display, messages, { shopName: "S" }, (l) => lines.push(l));
    expect(display.frames.map((f) => f.main)).toEqual(["B", "R"]);
    expect(lines).toEqual(["[lunas] screen=BOOT", "[lunas] screen=READY"]);
    expect(app.screen()).toBe("READY");
  });

  it("asks for the system exit dialog on double click only", async () => {
    const display = new FakeDisplay();
    await startApp(display, messages, { shopName: "S" }, () => undefined);
    display.press("click");
    expect(display.exits).toBe(0);
    display.press("double_click");
    expect(display.exits).toBe(1);
  });
});
