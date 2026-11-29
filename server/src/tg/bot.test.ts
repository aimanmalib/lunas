// The bot end to end against a fake Bot API: webhook secret, /start, /start shop_<id>, /pair, pasted address, /delete,
// receipts after PAID, and the Mini App pair claim with initData HMAC.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { t } from "@lunas/shared";
import { Address } from "@ton/core";
import { canonicalAddress } from "../address.js";
import { BOT_USERNAME, FAKE_TOKEN, fakeTelegram, signedInitData, textUpdate } from "../testing/fake-telegram.js";
import { DEMO_ADDRESS, config, en, harness, minNano, ms } from "../testing/harness.js";

const SECRET = "webhook-secret-for-tests_0123456789";
const CHAT = 555001;
// A testnet receiving address in the form a wallet shows (non-bounceable, test-only).
const MERCHANT = new Address(0, Buffer.alloc(32, 0x5c)).toString({ testOnly: true, bounceable: false, urlSafe: true });

type H = Awaited<ReturnType<typeof harness>>;
type Tg = Awaited<ReturnType<typeof fakeTelegram>>;
let tg: Tg;
let h: H;

beforeEach(async () => {
  tg = await fakeTelegram();
  h = await harness({ telegram: { apiRoot: tg.apiRoot, token: FAKE_TOKEN, webhookSecret: SECRET } });
});
afterEach(async () => {
  await h.app.close();
  await tg.close();
});

const hook = (update: unknown, secret: string | null = SECRET) =>
  h.app.inject({
    method: "POST",
    url: "/api/tg/webhook",
    headers: secret === null ? {} : { "x-telegram-bot-api-secret-token": secret },
    payload: update as object,
  });

const say = async (text: string, lang = "en") => {
  const before = tg.sent().length;
  const res = await hook(textUpdate(CHAT, text, lang));
  expect(res.statusCode).toBe(200);
  return tg.sent().slice(before);
};

const buttons = (call: { body: Record<string, unknown> } | undefined) =>
  ((call?.body["reply_markup"] as { inline_keyboard: { text: string; web_app?: { url: string } }[][] } | undefined)?.inline_keyboard ?? []).flat();

async function pairCode(auth: Record<string, string>): Promise<string> {
  const res = await h.app.inject({ method: "POST", url: "/api/pair/code", headers: auth });
  expect(res.statusCode).toBe(201);
  const body = res.json<{ code: string; bot: string }>();
  expect(body.code).toMatch(/^[0-9]{6}$/);
  expect(body.bot).toBe(config.telegram.bot_username);
  return body.code;
}

describe("webhook", () => {
  it("refuses a missing or wrong secret token and sends nothing", async () => {
    expect((await hook(textUpdate(CHAT, "/start"), null)).statusCode).toBe(401);
    expect((await hook(textUpdate(CHAT, "/start"), "wrong-secret-for-tests_0123456789")).statusCode).toBe(401);
    expect(tg.sent()).toHaveLength(0);
  });

  it("answers 503 on a host without a bot token", async () => {
    const bare = await harness();
    const res = await bare.app.inject({ method: "POST", url: "/api/tg/webhook", payload: textUpdate(CHAT, "/start") });
    expect(res.statusCode).toBe(503);
    await bare.app.close();
  });
});

describe("/start", () => {
  it("plain /start: intro in the user's language with a Mini App button to the demo", async () => {
    const [reply] = await say("/start", "ms");
    expect(reply?.body["text"]).toContain(t(ms, "bot.intro"));
    expect(buttons(reply)).toEqual([{ text: t(ms, "bot.button.demo"), web_app: { url: `${config.links.public_origin}/preview/` } }]);
  });

  it("/start shop_<id>: shop card with one Pay button that opens /p/<id> as a Mini App, never a demo wallet button", async () => {
    const d = await h.device();
    const [reply] = await say(`/start shop_${d.shop.id}`);
    expect(reply?.body["text"]).toContain(t(en, "bot.shop_testnet"));
    const b = buttons(reply);
    expect(b).toEqual([{ text: t(en, "bot.button.pay"), web_app: { url: `${config.links.public_origin}/p/${d.shop.id}` } }]);
    expect(JSON.stringify(reply?.body)).not.toContain(t(en, "pay.with_demo_wallet"));
  });

  it("/start shop_<unknown>: says the shop does not exist", async () => {
    const [reply] = await say("/start shop_nosuchshop");
    expect(reply?.body["text"]).toBe(t(en, "bot.shop_missing"));
    expect(buttons(reply)).toEqual([]);
  });
});

describe("/pair", () => {
  it("links the chat to the glasses' shop, tells the glasses, and the code works once", async () => {
    const d = await h.device();
    const events: string[] = [];
    h.bus.subscribe(d.shop.id, (e) => events.push(e.kind), "device");
    const code = await pairCode(d.auth);
    const [ok] = await say(`/pair ${code.slice(0, 3)} ${code.slice(3)}`);
    expect(ok?.body["text"]).toBe(t(en, "bot.pair.ok", { shop: config.demo.shop.name }));
    expect(h.store.chatsOf(d.shop.id)).toEqual([String(CHAT)]);
    expect(events).toContain("paired");
    const [again] = await say(`/pair ${code}`);
    expect(again?.body["text"]).toBe(t(en, "bot.pair.bad"));
  });

  it("refuses an expired code and a malformed one", async () => {
    const d = await h.device();
    const code = await pairCode(d.auth);
    h.advance(config.telegram.pair_code_ttl_s * 1000 + 1);
    expect((await say(`/pair ${code}`))[0]?.body["text"]).toBe(t(en, "bot.pair.bad"));
    expect((await say("/pair 12ab"))[0]?.body["text"]).toBe(t(en, "bot.pair.usage"));
    expect(h.store.chatsOf(d.shop.id)).toEqual([]);
  });

  it("limits guessing per chat", async () => {
    for (let i = 0; i < config.telegram.pair_claims_per_hour_chat; i += 1) await say("/pair 000001");
    expect((await say("/pair 000002"))[0]?.body["text"]).toBe(t(en, "bot.pair.limited"));
  });

  it("needs the glasses' device token to issue a code", async () => {
    expect((await h.app.inject({ method: "POST", url: "/api/pair/code" })).statusCode).toBe(401);
  });
});

describe("receipts", () => {
  it("PAID → receipt in the linked chat; with no glasses stream open it starts with 'Glasses app closed'", async () => {
    const d = await h.device();
    await say(`/pair ${await pairCode(d.auth)}`);
    const charge = (await d.charge(minNano)).json<{ code: string }>();
    const before = tg.sent().length;
    h.charges.apply({ hash: "fake-paid-1", to: DEMO_ADDRESS, from: `0:${"1".repeat(64)}`, network: "testnet", amountNano: minNano,
      comment: charge.code, final: true, at: h.now() });
    await vi_waitFor(() => tg.sent().length > before);
    const receipt = tg.sent().at(-1);
    expect(receipt?.body["chat_id"]).toBe(String(CHAT));
    const text = String(receipt?.body["text"]);
    expect(text.split("\n")[0]).toContain(t(en, "bot.receipt.glasses_closed").split(".")[0]);
    expect(text).toContain(`■ PAID`);
    expect(text).toContain(charge.code);
    expect(text).toContain(t(en, "bot.receipt.simulated")); // the fake chain is SIMULATED, so no explorer link
  });

  it("with the glasses stream open: no 'Glasses app closed' line; no receipt for a wrong code; none for unlinked shops", async () => {
    const d = await h.device();
    await say(`/pair ${await pairCode(d.auth)}`);
    const off = h.bus.subscribe(d.shop.id, () => undefined, "device");
    const charge = (await d.charge(minNano)).json<{ code: string }>();
    const before = tg.sent().length;
    h.charges.apply({ hash: "fake-wrong", to: DEMO_ADDRESS, from: `0:${"1".repeat(64)}`, network: "testnet", amountNano: minNano,
      comment: "ZZZZ", final: true, at: h.now() });
    h.charges.apply({ hash: "fake-paid-2", to: DEMO_ADDRESS, from: `0:${"1".repeat(64)}`, network: "testnet", amountNano: minNano,
      comment: charge.code, final: true, at: h.now() });
    await vi_waitFor(() => tg.sent().length > before);
    expect(tg.sent().slice(before)).toHaveLength(1);
    const text = String(tg.sent().at(-1)?.body["text"]);
    expect(text.startsWith("■ PAID")).toBe(true);
    off();
  });
});

describe("pasted address and /delete", () => {
  it("a pasted testnet address becomes the paired shop's unverified receiving address", async () => {
    const d = await h.device();
    expect((await say(MERCHANT))[0]?.body["text"]).toBe(t(en, "bot.address.no_shop"));
    await say(`/pair ${await pairCode(d.auth)}`);
    const [reply] = await say(MERCHANT);
    expect(reply?.body["text"]).toContain(t(en, "bot.address.ok", { shop: config.demo.shop.name, address: "" }).split(" ")[0]);
    expect(h.store.shop(d.shop.id)).toMatchObject({ mode: "testnet", network: "testnet", address: canonicalAddress(MERCHANT), addressVerified: false });
    const pub = (await h.app.inject({ method: "GET", url: `/api/shops/${d.shop.id}/public` })).json<{ shop: { addressVerified: boolean } }>();
    expect(pub.shop.addressVerified).toBe(false);
  });

  it("text that is not an address gets the help line", async () => {
    expect((await say("hello"))[0]?.body["text"]).toBe(t(en, "bot.help"));
  });

  it("/delete removes the chat's shops and their records; the glasses token stops working", async () => {
    const d = await h.device();
    await say(`/pair ${await pairCode(d.auth)}`);
    await d.charge(minNano);
    const [reply] = await say("/delete");
    expect(reply?.body["text"]).toBe(t(en, "bot.delete.done", { count: 1 }));
    expect(h.store.shop(d.shop.id)).toBeNull();
    expect((await d.state()).statusCode).toBe(401);
    expect((await say("/delete"))[0]?.body["text"]).toBe(t(en, "bot.delete.none"));
  });
});

describe("Mini App pair claim (initData HMAC)", () => {
  const fields = (id: number) => ({
    auth_date: String(Math.floor(h.now() / 1000) - 5),
    query_id: "AAE-test",
    user: JSON.stringify({ id, first_name: "Seller", language_code: "en" }),
  });
  const claim = (initData: string, code: string) =>
    h.app.inject({ method: "POST", url: "/api/pair/claim", payload: { initData, code } });

  it("a valid initData claims the code for that Telegram user", async () => {
    const d = await h.device();
    const res = await claim(signedInitData(fields(777001)), await pairCode(d.auth));
    expect(res.statusCode).toBe(200);
    expect(h.store.chatsOf(d.shop.id)).toEqual(["777001"]);
  });

  it("initData signed with another token is refused and the code stays unused", async () => {
    const d = await h.device();
    const code = await pairCode(d.auth);
    const res = await claim(signedInitData(fields(777001), "999:another-token"), code);
    expect(res.statusCode).toBe(401);
    expect(h.store.chatsOf(d.shop.id)).toEqual([]);
    expect(h.store.pairCodeTaken(code, h.now())).toBe(true);
  });
});

describe("pay page link to the bot", () => {
  it("public view carries the bot's shop link only when the bot runs", async () => {
    const d = await h.device();
    const pub = (await h.app.inject({ method: "GET", url: `/api/shops/${d.shop.id}/public` })).json<{ telegramUrl: string | null }>();
    expect(pub.telegramUrl).toBe(`https://t.me/${BOT_USERNAME}?start=shop_${d.shop.id}`);
    const bare = await harness();
    const d2 = await bare.device();
    const pub2 = (await bare.app.inject({ method: "GET", url: `/api/shops/${d2.shop.id}/public` })).json<{ telegramUrl: string | null }>();
    expect(pub2.telegramUrl).toBeNull();
    await bare.app.close();
  });
});

async function vi_waitFor(ok: () => boolean, ms = 2000): Promise<void> {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("timed out waiting for the fake Bot API");
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe("Telegram back office: /menu and /price (ADR-0047)", () => {
  async function paired() {
    const d = await h.device();
    const code = await pairCode(d.auth);
    await say(`/pair ${code}`);
    return d;
  }

  it("/menu lists the paired shop's items; without a paired shop it says how to pair", async () => {
    const [none] = await say("/menu");
    expect(none?.body["text"]).toBe(t(en, "bot.address.no_shop"));
    await paired();
    const [menu] = await say("/menu");
    const text = String(menu?.body["text"]);
    expect(text).toContain(t(en, "bot.menu.title", { shop: config.demo.shop.name }));
    expect(text).toContain(`${t(en, "preset.kopi_o")} · 0.02 test GRAM`);
  });

  it("/price adds an item, changes one by name, removes one with 0, and the glasses get the new list", async () => {
    const d = await paired();
    const events: string[] = [];
    h.bus.subscribe(d.shop.id, (e) => events.push(e.kind), "device");
    const [added] = await say("/price Nasi lemak 0.06");
    expect(String(added?.body["text"])).toContain("Nasi lemak · 0.06 test GRAM");
    expect(h.store.presets(d.shop.id).map((p) => p.amountNano)).toContain(60_000_000n);
    expect(events).toContain("state");
    await say(`/price ${t(en, "preset.kopi_o")} 0.04`);
    expect(h.store.presets(d.shop.id).find((p) => p.label === t(en, "preset.kopi_o"))?.amountNano).toBe(40_000_000n);
    const [removed] = await say("/price Nasi lemak 0");
    expect(removed?.body["text"]).toBe(t(en, "bot.price.removed", { name: "Nasi lemak", shop: config.demo.shop.name }));
    expect(h.store.presets(d.shop.id).some((p) => p.label === "Nasi lemak")).toBe(false);
  });

  it("refuses amounts outside the demo range, a second item at the same amount, a full list and a missing amount", async () => {
    const d = await paired();
    expect((await say("/price Nasi lemak 5"))[0]?.body["text"]).toBe(t(en, "bot.price.range", { min: config.demo.min_amount, max: config.demo.max_amount }));
    expect((await say("/price Nasi lemak 0.02"))[0]?.body["text"]).toBe(t(en, "bot.price.clash", { name: t(en, "preset.kopi_o"), amount: "0.02" }));
    expect((await say("/price Nasi"))[0]?.body["text"]).toBe(t(en, "bot.price.usage"));
    for (const [i, amount] of ["0.06", "0.07", "0.08"].entries()) await say(`/price Item${i} ${amount}`);
    expect(h.store.presets(d.shop.id)).toHaveLength(config.charge.max_presets);
    expect((await say("/price Extra 0.09"))[0]?.body["text"]).toBe(t(en, "bot.price.full", { max: config.charge.max_presets }));
    expect(minNano).toBe(10_000_000n);
  });
});
