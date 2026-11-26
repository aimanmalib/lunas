// Client for the simulator automation API (evenhub-simulator --automation-port). Used by tests/sim only.
import { PNG } from "pngjs";

export interface ConsoleEntry {
  readonly id: number;
  readonly level: string;
  readonly message: string;
}

export function simApi(): string {
  const api = process.env["LUNAS_SIM_API"];
  if (api === undefined || api === "") throw new Error("LUNAS_SIM_API is not set: run tests/sim through scripts/sim.sh flow");
  return api;
}

export async function frame(api: string): Promise<PNG> {
  const res = await fetch(`${api}/screenshot/glasses`);
  if (!res.ok) throw new Error(`screenshot: HTTP ${res.status}`);
  return PNG.sync.read(Buffer.from(await res.arrayBuffer()));
}

/** Pixels with alpha above zero: lit pixels on the lens. */
export function litPixels(png: PNG): number {
  let lit = 0;
  for (let i = 3; i < png.data.length; i += 4) if ((png.data[i] ?? 0) > 0) lit += 1;
  return lit;
}

export async function input(api: string, action: string): Promise<void> {
  const res = await fetch(`${api}/input`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action }),
  });
  if (!res.ok) throw new Error(`input ${action}: HTTP ${res.status}`);
}

export async function consoleEntries(api: string): Promise<ConsoleEntry[]> {
  const res = await fetch(`${api}/console`);
  if (!res.ok) throw new Error(`console: HTTP ${res.status}`);
  const body = (await res.json()) as { entries: ConsoleEntry[] };
  return body.entries;
}

export async function waitFor<T>(probe: () => Promise<T | undefined>, timeoutMs: number, stepMs = 200): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`waitFor: nothing after ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, stepMs));
  }
}

/**
 * Simulator shell noise, not the app: when the app loads from a remote https URL, the simulator's Tauri webview first tries its
 * ipc:// custom protocol, logs "[fetch] Load failed ipc://localhost/<command>" and falls back to postMessage (it warns so).
 * Measured on simulator 0.9.5 against https://lunas.sasateguh.com/g2/; the app still reaches READY. Only this exact shape is ignored.
 */
const SHELL_NOISE = /^\[fetch\] Load failed ipc:\/\/localhost\/[a-z_]+$/;

/** Console errors the app is responsible for: error level, uncaught errors and unhandled rejections. */
export function appErrors(entries: readonly ConsoleEntry[]): ConsoleEntry[] {
  return entries.filter(
    (e) => (e.level === "error" && !SHELL_NOISE.test(e.message)) || e.message.startsWith("[uncaught]") || e.message.startsWith("[unhandledrejection]"),
  );
}
