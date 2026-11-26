// Display adapter for the Even Hub SDK bridge. Text screens share one 4-slot page (updated with textContainerUpgrade);
// PICK is a firmware list; PAID frames the main slot. Every create/rebuild carries the menu (an omitted menu clears it).
import {
  CreateStartUpPageContainer,
  ListContainerProperty,
  ListItemContainerProperty,
  MenuContainerProperty,
  MenuItemProperty,
  RebuildPageContainer,
  StartUpPageCreateResult,
  TextContainerProperty,
  TextContainerUpgrade,
  type EvenAppBridge,
} from "@evenrealities/even_hub_sdk";
import type { Display } from "./display.js";
import type { HubEventLike } from "./events.js";
import { LIST, LIST_HINT, PAID_FRAME, SLOTS, layoutKey, type LensView } from "./lens-view.js";

interface Page {
  textObject: TextContainerProperty[];
  listObject: ListContainerProperty[];
  menuObject: MenuContainerProperty;
}

function menuObject(menu: readonly string[]): MenuContainerProperty {
  return new MenuContainerProperty({ menuItems: menu.map((itemName, i) => new MenuItemProperty({ itemName, itemID: i + 1 })) });
}

function page(view: LensView, menu: readonly string[]): Page {
  if (view.layout === "list") {
    return {
      listObject: [
        new ListContainerProperty({
          containerID: 1,
          containerName: LIST.name,
          xPosition: LIST.x,
          yPosition: LIST.y,
          width: LIST.width,
          height: LIST.height,
          isEventCapture: 1,
          itemContainer: new ListItemContainerProperty({
            itemCount: view.items.length,
            itemWidth: 0,
            isItemSelectBorderEn: 1,
            itemName: [...view.items],
          }),
        }),
      ],
      textObject: [
        new TextContainerProperty({
          containerID: 2,
          containerName: LIST_HINT.name,
          xPosition: LIST_HINT.x,
          yPosition: LIST_HINT.y,
          width: LIST_HINT.width,
          height: LIST_HINT.height,
          textColor: LIST_HINT.brightness,
          isEventCapture: 0,
          content: view.hint,
        }),
      ],
      menuObject: menuObject(menu),
    };
  }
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
        content: view.lines[slot.name],
        ...(view.framed && slot.name === "main" ? PAID_FRAME : {}),
      }),
  );
  return { textObject, listObject: [], menuObject: menuObject(menu) };
}

export class EvenDisplay implements Display {
  private key: string | null = null;
  private readonly shown = new Map<string, string>();

  constructor(private readonly bridge: EvenAppBridge) {}

  async show(view: LensView, menu: readonly string[]): Promise<void> {
    const key = layoutKey(view, menu);
    if (key !== this.key) {
      const p = page(view, menu);
      const count = p.textObject.length + p.listObject.length;
      if (this.key === null) {
        const result = await this.bridge.createStartUpPageContainer(new CreateStartUpPageContainer({ containerTotalNum: count, ...p }));
        if (result !== StartUpPageCreateResult.success) throw new Error(`createStartUpPageContainer failed: ${String(result)}`);
      } else {
        const ok = await this.bridge.rebuildPageContainer(new RebuildPageContainer({ containerTotalNum: count, ...p }));
        if (!ok) throw new Error("rebuildPageContainer failed");
      }
      this.key = key;
      this.shown.clear();
      if (view.layout === "text") for (const s of SLOTS) this.shown.set(s.name, view.lines[s.name]);
      return;
    }
    if (view.layout !== "text") return;
    for (const [i, slot] of SLOTS.entries()) {
      const content = view.lines[slot.name];
      if (this.shown.get(slot.name) === content) continue;
      await this.bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: slot.name, content }));
      this.shown.set(slot.name, content);
    }
  }

  onEvent(handler: (event: HubEventLike) => void): void {
    this.bridge.onEvenHubEvent((event) => handler(event));
  }

  async requestExit(): Promise<void> {
    await this.bridge.shutDownPageContainer(1);
  }
}
