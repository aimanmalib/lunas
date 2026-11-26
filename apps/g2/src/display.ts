// The one small interface the app logic talks to (ADR-0001). Adapters: Even Hub SDK (this slice) and a browser canvas (later).
import type { Input } from "./events.js";
import type { ScreenText } from "./screens.js";

export interface Display {
  /** First call builds the page; later calls update text in place. */
  show(text: ScreenText): Promise<void>;
  onInput(handler: (input: Input) => void): void;
  /** Ask the system for the exit dialog (glasses: shutDownPageContainer(1)). */
  requestExit(): Promise<void>;
}
