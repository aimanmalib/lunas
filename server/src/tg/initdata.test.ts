import { describe, expect, it } from "vitest";
import { FAKE_TOKEN as TOKEN, signedInitData } from "../testing/fake-telegram.js";
import { verifyInitData } from "./initdata.js";

const NOW = Date.UTC(2026, 10, 27, 3, 0, 0);

const user = JSON.stringify({ id: 777001, first_name: "Seller", language_code: "ms" });
const fresh = { auth_date: String(Math.floor(NOW / 1000) - 60), query_id: "AAE-test", user, signature: "sig-test" };

describe("verifyInitData (Mini App HMAC, PRD §4.6)", () => {
  it("accepts data signed with the bot token and returns the user", () => {
    const r = verifyInitData(signedInitData(fresh), TOKEN, 86_400, NOW);
    expect(r).toEqual({ ok: true, user: { id: 777001, languageCode: "ms" }, authDate: Number(fresh.auth_date) });
  });

  it("refuses data signed with another token", () => {
    expect(verifyInitData(signedInitData(fresh, "999:other-token"), TOKEN, 86_400, NOW)).toEqual({ ok: false, reason: "bad_hash" });
  });

  it("refuses a changed field after signing", () => {
    const tampered = signedInitData(fresh).replace("777001", "777002");
    expect(verifyInitData(tampered, TOKEN, 86_400, NOW)).toEqual({ ok: false, reason: "bad_hash" });
  });

  it("refuses old data, a missing hash and a repeated field", () => {
    const old = { ...fresh, auth_date: String(Math.floor(NOW / 1000) - 86_401) };
    expect(verifyInitData(signedInitData(old), TOKEN, 86_400, NOW)).toEqual({ ok: false, reason: "too_old" });
    expect(verifyInitData(`user=${encodeURIComponent(user)}`, TOKEN, 86_400, NOW)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyInitData(`${signedInitData(fresh)}&user=x`, TOKEN, 86_400, NOW)).toEqual({ ok: false, reason: "malformed" });
  });

  it("refuses signed data without a user", () => {
    const noUser = { auth_date: fresh.auth_date, query_id: fresh.query_id };
    expect(verifyInitData(signedInitData(noUser), TOKEN, 86_400, NOW)).toEqual({ ok: false, reason: "no_user" });
  });
});
