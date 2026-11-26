// Build-time settings from config/lunas.toml (house rule 3: change them there, not in code). vite.config.ts reads the file and
// injects one JSON object; this module checks its shape so a broken config fails the build test, not the glasses.
import { MENU_ITEMS, type MenuItem } from "@lunas/shared";

export interface Settings {
  /** Where the API lives. Defaults to links.public_origin; local runs override with LUNAS_API_ORIGIN at build time. */
  readonly apiOrigin: string;
  readonly publicOrigin: string;
  readonly markerS: number;
  readonly bridgeWaitMs: number;
  readonly streamOfflineAfterS: number;
  readonly menu: readonly MenuItem[];
  readonly autoPayDelayS: number;
  /** Hold-to-speak and the "Say amount" row; off until voice input exists (ADR-0024). */
  readonly voice: boolean;
  readonly voiceMaxS: number;
  /** WAITING and PAID as a big-type bitmap band (PRAHANTAR J2); off = the plain text page everywhere. */
  readonly bigType: boolean;
  readonly simulatorPackage: string;
}

const isPositive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const isOrigin = (s: unknown): s is string => typeof s === "string" && /^https?:\/\/[^/\s]+$/.test(s);

export function parseSettings(raw: unknown): Settings {
  const r = (raw ?? {}) as Record<string, unknown>;
  const fail = (key: string): never => {
    throw new Error(`lunas settings: ${key} is missing or invalid (config/lunas.toml)`);
  };
  if (!isOrigin(r["apiOrigin"])) fail("apiOrigin");
  if (!isOrigin(r["publicOrigin"])) fail("publicOrigin");
  for (const k of ["markerS", "bridgeWaitMs", "streamOfflineAfterS", "autoPayDelayS", "voiceMaxS"]) if (!isPositive(r[k])) fail(k);
  const menu = r["menu"];
  if (!Array.isArray(menu) || menu.length === 0 || menu.length > 5 || !menu.every((m) => (MENU_ITEMS as readonly unknown[]).includes(m))) {
    fail("menu");
  }
  if (typeof r["voice"] !== "boolean") fail("voice");
  if (typeof r["bigType"] !== "boolean") fail("bigType");
  if (typeof r["simulatorPackage"] !== "string" || r["simulatorPackage"] === "") fail("simulatorPackage");
  return r as unknown as Settings;
}

/** From the parsed TOML (shape checked above). Kept here so the build and the test use the same mapping. */
export function settingsFromToml(toml: Record<string, unknown>, apiOverride: string | undefined, simulatorPackage: string): Settings {
  const get = (section: string): Record<string, unknown> => (toml[section] ?? {}) as Record<string, unknown>;
  const lens = get("lens");
  const demo = get("demo");
  const voice = get("voice");
  const links = get("links");
  return parseSettings({
    apiOrigin: apiOverride || links["public_origin"],
    // A local build (LUNAS_API_ORIGIN) serves its own pay page and landing, so links follow the API there.
    publicOrigin: apiOverride || links["public_origin"],
    markerS: lens["marker_s"],
    bridgeWaitMs: lens["bridge_wait_ms"],
    streamOfflineAfterS: lens["stream_offline_after_s"],
    menu: lens["menu"],
    autoPayDelayS: demo["auto_pay_delay_s"],
    voice: voice["enabled"],
    voiceMaxS: voice["max_seconds"],
    bigType: lens["big_type"],
    simulatorPackage,
  });
}
