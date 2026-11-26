// Display adapter for the Even Hub SDK bridge. Text screens share one 4-slot page (updated with textContainerUpgrade);
// PICK is a firmware list; PAID frames the main slot. Every create/rebuild carries the menu (an omitted menu clears it).
// WAITING and PAID with [lens] big_type: the hero page, a 576 x 144 bitmap band (two image containers, hero-paint.ts) over
// three text slots. A failed image update drops to the plain text page for the rest of the session (PRAHANTAR J2).
import {
  CreateStartUpPageContainer,
  ImageContainerProperty,
  ImageRawDataUpdate,
  ImageRawDataUpdateResult,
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
import { BAND, BAND_HALVES, HALF_WIDTH } from "./hero-paint.js";
import { HERO_SLOTS, LIST, LIST_HINT, PAID_FRAME, SLOTS, layoutKey, plainView, type LensView } from "./lens-view.js";
import type { LensHero } from "@lunas/shared";

interface Page {
  textObject: TextContainerProperty[];
  listObject: ListContainerProperty[];
  imageObject: ImageContainerProperty[];
  menuObject: MenuContainerProperty;
}

/** Encoded image bytes (PNG) for each band half, left to right (hero-bitmap.ts in the WebView). */
export type BandPainter = (hero: LensHero) => Promise<readonly Uint8Array[]>;

/** Image container IDs follow the text slots (1..4) so IDs stay unique on every page. */
const IMAGE_ID = 11;
const textSlots = (view: LensView) => (view.layout === "text" && view.hero ? HERO_SLOTS : SLOTS);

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
      imageObject: [],
      menuObject: menuObject(menu),
    };
  }
  const slots = textSlots(view);
  const textObject = slots.map(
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
  const imageObject = view.hero
    ? BAND_HALVES.map(
        (half, i) =>
          new ImageContainerProperty({
            containerID: IMAGE_ID + i,
            containerName: half.name,
            xPosition: BAND.x + half.x,
            yPosition: BAND.y,
            width: HALF_WIDTH,
            height: BAND.height,
          }),
      )
    : [];
  return { textObject, listObject: [], imageObject, menuObject: menuObject(menu) };
}

export class EvenDisplay implements Display {
  private key: string | null = null;
  private readonly shown = new Map<string, string>();
  private band: string | null = null;
  private bitmaps: boolean;

  constructor(
    private readonly bridge: EvenAppBridge,
    private readonly paintBand: BandPainter | null = null,
  ) {
    this.bitmaps = paintBand !== null;
  }

  async show(requested: LensView, menu: readonly string[]): Promise<void> {
    const view = this.bitmaps ? requested : plainView(requested);
    const key = layoutKey(view, menu);
    if (key !== this.key) {
      const p = page(view, menu);
      const count = p.textObject.length + p.listObject.length + p.imageObject.length;
      if (this.key === null) {
        const result = await this.bridge.createStartUpPageContainer(new CreateStartUpPageContainer({ containerTotalNum: count, ...p }));
        if (result !== StartUpPageCreateResult.success) throw new Error(`createStartUpPageContainer failed: ${String(result)}`);
      } else {
        const ok = await this.bridge.rebuildPageContainer(new RebuildPageContainer({ containerTotalNum: count, ...p }));
        if (!ok) throw new Error("rebuildPageContainer failed");
      }
      this.key = key;
      this.shown.clear();
      this.band = null;
      if (view.layout === "text") for (const s of textSlots(view)) this.shown.set(s.name, view.lines[s.name]);
      return this.sendBand(requested, view, menu);
    }
    if (view.layout !== "text") return;
    for (const [i, slot] of textSlots(view).entries()) {
      const content = view.lines[slot.name];
      if (this.shown.get(slot.name) === content) continue;
      await this.bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: slot.name, content }));
      this.shown.set(slot.name, content);
    }
    return this.sendBand(requested, view, menu);
  }

  /** Image containers are empty until data arrives; send the halves one after the other (never concurrently). */
  private async sendBand(requested: LensView, view: LensView, menu: readonly string[]): Promise<void> {
    if (view.layout !== "text" || !view.hero || !this.paintBand) return;
    const band = JSON.stringify(view.hero);
    if (band === this.band) return;
    try {
      const halves = await this.paintBand(view.hero);
      for (const [i, half] of BAND_HALVES.entries()) {
        const bytes = halves[i];
        if (!bytes) throw new Error(`band half ${half.name} missing`);
        const result = await this.bridge.updateImageRawData(
          new ImageRawDataUpdate({ containerID: IMAGE_ID + i, containerName: half.name, imageData: Array.from(bytes) }),
        );
        if (!ImageRawDataUpdateResult.isSuccess(result)) throw new Error(`updateImageRawData ${String(result)}`);
      }
      this.band = band;
    } catch (e) {
      // Plain text from now on: the same words, the main line in place of the band.
      console.warn("[lunas] big type off:", e instanceof Error ? e.message : String(e));
      this.bitmaps = false;
      return this.show(requested, menu);
    }
  }

  onEvent(handler: (event: HubEventLike) => void): void {
    this.bridge.onEvenHubEvent((event) => handler(event));
  }

  async requestExit(): Promise<void> {
    await this.bridge.shutDownPageContainer(1);
  }
}
