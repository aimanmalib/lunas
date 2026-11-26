// The one small interface the app logic talks to (ADR-0001). Adapters: Even Hub SDK (glasses) and, in tests, a fake.
import type { HubEventLike } from "./events.js";
import type { LensView } from "./lens-view.js";

export interface Display {
  /** First call builds the page; later calls update text in place, or rebuild when the layout or menu changed. */
  show(view: LensView, menu: readonly string[]): Promise<void>;
  onEvent(handler: (event: HubEventLike) => void): void;
  /** Ask the system for the exit dialog (glasses: shutDownPageContainer(1)). */
  requestExit(): Promise<void>;
}
