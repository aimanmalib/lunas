// Display adapter for the Even Hub SDK bridge.
import {
  CreateStartUpPageContainer,
  StartUpPageCreateResult,
  TextContainerProperty,
  TextContainerUpgrade,
  type EvenAppBridge,
} from "@evenrealities/even_hub_sdk";
import type { Display } from "./display.js";
import { resolveInput, type Input } from "./events.js";
import { SLOTS, type ScreenText } from "./screens.js";

export class EvenDisplay implements Display {
  private built = false;
  private readonly shown = new Map<string, string>();

  constructor(private readonly bridge: EvenAppBridge) {}

  async show(text: ScreenText): Promise<void> {
    if (!this.built) {
      const textObject = SLOTS.map(
        (slot, i) =>
          new TextContainerProperty({
            containerID: i + 1,
            containerName: slot.name,
            xPosition: slot.x,
            yPosition: slot.y,
            width: slot.width,
            height: slot.height,
            textColor: slot.brightness,
            isEventCapture: slot.capture ? 1 : 0,
            content: text[slot.name],
          }),
      );
      const result = await this.bridge.createStartUpPageContainer(
        new CreateStartUpPageContainer({ containerTotalNum: textObject.length, textObject }),
      );
      if (result !== StartUpPageCreateResult.success) throw new Error(`createStartUpPageContainer failed: ${String(result)}`);
      this.built = true;
      for (const slot of SLOTS) this.shown.set(slot.name, text[slot.name]);
      return;
    }
    for (const [i, slot] of SLOTS.entries()) {
      const content = text[slot.name];
      if (this.shown.get(slot.name) === content) continue;
      await this.bridge.textContainerUpgrade(
        new TextContainerUpgrade({ containerID: i + 1, containerName: slot.name, content }),
      );
      this.shown.set(slot.name, content);
    }
  }

  onInput(handler: (input: Input) => void): void {
    this.bridge.onEvenHubEvent((event) => {
      const input = resolveInput(event);
      if (input !== null) handler(input);
    });
  }

  async requestExit(): Promise<void> {
    await this.bridge.shutDownPageContainer(1);
  }
}
