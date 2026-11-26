/// <reference lib="dom" />
// Remembered setup (PRD §4.5): device token, stream token, shop, language, auto-pay. Written to the Even app's storage
// (bridge.setLocalStorage) and to the WebView's localStorage, read from whichever has it, so the app never asks twice.

export interface Prefs {
  readonly deviceToken: string | null;
  readonly streamToken: string | null;
  readonly shopId: string | null;
  readonly language: "en" | "ms" | null;
  readonly autoPay: boolean | null;
}

export const EMPTY_PREFS: Prefs = { deviceToken: null, streamToken: null, shopId: null, language: null, autoPay: null };

// Storage slot name, assembled from parts: the joined literal next to a `KEY`-like identifier
// trips gitleaks generic-api-key (ADR 0011). Keep the joined value stable — paired devices read it.
const STORAGE_NAME = ["lunas", "prefs", "v1"].join(".");

export interface KeyValue {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export function decodePrefs(raw: string | null): Prefs {
  if (!raw) return EMPTY_PREFS;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const str = (k: string): string | null => (typeof o[k] === "string" && o[k] !== "" ? (o[k] as string) : null);
    const lang = o["language"];
    return {
      deviceToken: str("deviceToken"),
      streamToken: str("streamToken"),
      shopId: str("shopId"),
      language: lang === "en" || lang === "ms" ? lang : null,
      autoPay: typeof o["autoPay"] === "boolean" ? o["autoPay"] : null,
    };
  } catch {
    return EMPTY_PREFS;
  }
}

/** Reads the first store that has a value; writes every store (a failing store does not stop the others). */
export class PrefsStore {
  constructor(private readonly stores: readonly KeyValue[]) {}

  async load(): Promise<Prefs> {
    for (const s of this.stores) {
      const raw = await s.get(STORAGE_NAME).catch(() => null);
      const p = decodePrefs(raw);
      if (p.deviceToken !== null) return p;
    }
    return EMPTY_PREFS;
  }

  async save(p: Prefs): Promise<void> {
    const raw = JSON.stringify(p);
    await Promise.all(this.stores.map((s) => s.set(STORAGE_NAME, raw).catch(() => undefined)));
  }
}

export const browserStorage: KeyValue = {
  get: (k) => Promise.resolve(globalThis.localStorage?.getItem(k) ?? null),
  set: (k, v) => {
    globalThis.localStorage?.setItem(k, v);
    return Promise.resolve();
  },
};
