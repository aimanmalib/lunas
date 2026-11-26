// Telegram Mini App initData check (PRD §4.6, §4.10): HMAC-SHA256 over the sorted fields with a key derived from the bot token.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app — every field except `hash` is signed.
import { createHmac, timingSafeEqual } from "node:crypto";

export interface TelegramUser {
  readonly id: number;
  readonly languageCode: string | null;
}

export type InitDataResult =
  | { readonly ok: true; readonly user: TelegramUser; readonly authDate: number }
  | { readonly ok: false; readonly reason: "malformed" | "bad_hash" | "too_old" | "no_user" };

const HASH = /^[0-9a-f]{64}$/;

/** The signature a valid initData string carries for these fields (exported for tests that build their own initData). */
export function initDataHash(fields: ReadonlyMap<string, string>, botToken: string): string {
  const check = [...fields.entries()]
    .filter(([k]) => k !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  return createHmac("sha256", secret).update(check).digest("hex");
}

/** Checks the signature first, then age, then the user field. `nowMs` is injected so tests pin the clock. */
export function verifyInitData(initData: string, botToken: string, maxAgeS: number, nowMs: number): InitDataResult {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const fields = new Map<string, string>();
  for (const [k, v] of params) {
    if (fields.has(k)) return { ok: false, reason: "malformed" };
    fields.set(k, v);
  }
  const hash = fields.get("hash");
  if (!hash || !HASH.test(hash)) return { ok: false, reason: "malformed" };
  const want = Buffer.from(initDataHash(fields, botToken), "hex");
  if (!timingSafeEqual(want, Buffer.from(hash, "hex"))) return { ok: false, reason: "bad_hash" };

  const authDate = Number(fields.get("auth_date"));
  if (!Number.isInteger(authDate) || authDate <= 0) return { ok: false, reason: "malformed" };
  if (nowMs / 1000 - authDate > maxAgeS) return { ok: false, reason: "too_old" };

  let user: unknown;
  try {
    user = JSON.parse(fields.get("user") ?? "null");
  } catch {
    return { ok: false, reason: "no_user" };
  }
  const u = user as { id?: unknown; language_code?: unknown } | null;
  if (!u || typeof u.id !== "number" || !Number.isSafeInteger(u.id)) return { ok: false, reason: "no_user" };
  return {
    ok: true,
    user: { id: u.id, languageCode: typeof u.language_code === "string" ? u.language_code : null },
    authDate,
  };
}
