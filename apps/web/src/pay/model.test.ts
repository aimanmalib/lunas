import { describe, expect, it } from "vitest";
import { chainId, errorKey, inTelegram, lateNotice, payOptions, pickLang, screenOf, shopIdFrom, showOffline, timeLeft } from "./model.js";
import type { ChargeView, PublicView } from "./model.js";

const shop = { id: "abc23", name: "Shop", mode: "demo", network: "testnet" } as const;
const charge: ChargeView = {
  id: "c1",
  code: "K7QM",
  amountNano: "20000000",
  receivedNano: "0",
  restNano: "20000000",
  status: "open",
  network: "testnet",
  address: "kQ-fixture",
  expiresAt: 1_000_000,
  payload: "te6c",
};
const view = (over: Partial<PublicView> = {}): PublicView => ({
  shop,
  charge: null,
  paid: null,
  simulated: false,
  online: true,
  serverTime: 0,
  telegramUrl: null,
  ...over,
});
const paid = { chargeId: "c1", amountNano: "20000000", code: "K7QM", hash: "ab", explorerUrl: "https://x.test/transaction/ab", at: 1 };

describe("screenOf", () => {
  it("follows the shop: loading, missing, nothing, open, sent, expired, paid", () => {
    expect(screenOf(null, null)).toBe("loading");
    expect(screenOf("not_found", null)).toBe("not_found");
    expect(screenOf(view(), null)).toBe("nothing");
    expect(screenOf(view({ charge }), null)).toBe("open");
    expect(screenOf(view({ charge }), "c1")).toBe("sent");
    expect(screenOf(view({ charge }), "other")).toBe("open");
    expect(screenOf(view({ charge: { ...charge, status: "expired" } }), "c1")).toBe("expired");
    expect(screenOf(view({ paid }), "c1")).toBe("paid");
    // A newer open charge wins over the last receipt.
    expect(screenOf(view({ charge: { ...charge, id: "c2" }, paid }), "c1")).toBe("open");
  });
});

describe("payOptions (R3: no demo wallet inside Telegram)", () => {
  it("offers TON Connect always and the demo wallet only for a demo shop outside Telegram", () => {
    expect(payOptions(shop, false)).toEqual({ wallet: true, demo: true, telegram: null });
    expect(payOptions(shop, true)).toEqual({ wallet: true, demo: false, telegram: null });
    expect(payOptions({ ...shop, mode: "merchant" }, false)).toEqual({ wallet: true, demo: false, telegram: null });
  });

  it("links to the bot only outside Telegram and only when the server gives a bot link", () => {
    const url = "https://t.me/example_bot?start=shop_x";
    expect(payOptions(shop, false, url).telegram).toBe(url);
    expect(payOptions(shop, true, url).telegram).toBeNull();
    expect(payOptions(shop, false, null).telegram).toBeNull();
  });

  it("detects a Mini App by Telegram initData only", () => {
    expect(inTelegram({})).toBe(false);
    expect(inTelegram({ Telegram: { WebApp: { initData: "" } } })).toBe(false);
    expect(inTelegram({ Telegram: { WebApp: { initData: "query_id=1&hash=ff" } } })).toBe(true);
  });
});

describe("small helpers", () => {
  it("picks the language: query, then Telegram, then browser, else English", () => {
    expect(pickLang("ms", "en", "en-US")).toBe("ms");
    expect(pickLang(null, "ms", "en-US")).toBe("ms");
    expect(pickLang(null, undefined, "ms-MY")).toBe("ms");
    expect(pickLang(null, "fr", "de-DE")).toBe("en");
    expect(pickLang("xx", undefined, "ms")).toBe("ms");
  });

  it("formats time left, maps networks, paths and errors", () => {
    expect(timeLeft(61_000)).toBe("1:01");
    expect(timeLeft(-5)).toBe("0:00");
    expect(chainId("testnet")).toBe("-3");
    expect(chainId("mainnet")).toBe("-239");
    expect(shopIdFrom("/p/abc23")).toBe("abc23");
    expect(shopIdFrom("/p/abc23/")).toBe("abc23");
    expect(shopIdFrom("/p/")).toBeNull();
    expect(shopIdFrom("/p/a b")).toBeNull();
    expect(errorKey("rate_limited")).toBe("pay.error.rate_limited");
    expect(errorKey("weird")).toBe("pay.error.other");
  });
});

describe("showOffline", () => {
  it("says reconnecting only while there is a shop to reconnect to", () => {
    expect(showOffline(null, false)).toBe(true);
    expect(showOffline(view(), false)).toBe(true);
    expect(showOffline(view(), true)).toBe(false);
    expect(showOffline("not_found", false)).toBe(false);
  });
});

describe("lateNotice (ADR-0035)", () => {
  it("shows the lag only while the index lags and a charge is still waiting", () => {
    const lagging = view({ lag: { lagS: 83, lagging: true } });
    expect(lateNotice(lagging, "open")).toBe(83);
    expect(lateNotice(lagging, "sent")).toBe(83);
    expect(lateNotice(lagging, "paid")).toBeNull();
    expect(lateNotice(view({ lag: { lagS: 3, lagging: false } }), "open")).toBeNull();
    expect(lateNotice(view(), "open")).toBeNull();
    expect(lateNotice("not_found", "not_found")).toBeNull();
  });

  it("names the new demo pay errors instead of the generic one", () => {
    expect(errorKey("demo_busy")).toBe("pay.error.demo_busy");
    expect(errorKey("demo_pay_failed")).toBe("pay.error.demo_pay_failed");
  });
});
