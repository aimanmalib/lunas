#!/usr/bin/env python3
"""Checks the Lunas Telegram bot from a real Telegram account and records it (ADR-0042).

Needs a Telegram user account reached through MTProto with Telethon: an api_id/api_hash (my.telegram.org) and an authorized
session file. The script never prints or writes the account's id, phone, username or the Mini App launch data.

One run against the hosted demo:
  1. /start: the bot's intro with its "Try the demo" Mini App button;
  2. a fresh demo shop (POST /api/devices, what the glasses do on first launch) and a 6-digit code (POST /api/pair/code, the
     glasses' Pair shop screen), then /pair <code> in the chat;
  3. glasses app open (its event stream held): a charge, the demo customer wallet pays it on TON testnet, PAID on the stream,
     then the receipt in the chat;
  4. glasses app closed (stream dropped): the same again, and the receipt must start with "Glasses app closed";
  5. /start shop_<id>: the shop card and its Pay button (a Mini App). Telegram signs launch data for that button
     (messages.requestWebView); POST /api/pair/claim must accept it, and refuse it once one field is altered;
  6. with --shot: a charge is opened and the pay page is loaded with that launch data in WebKit at iPhone 13 size. Inside
     Telegram the page must offer only "Pay with wallet" (TON Connect), never the demo wallet button (R3). Screenshot saved;
  7. /delete: the shop and its records are removed. The `telegram` block of docs/measured.md is written.
  Between 3 and 4: /menu, then /price adds an item that the glasses' state lists, and /price … 0 removes it (ADR-0047).

Usage: python3 scripts/telegram-real-chat.py --session <telethon session file> --api <json file with api_id and api_hash>
         [--base https://lunas.sasateguh.com] [--bot lunas_pay_bot] [--shot docs/screens/telegram-mini-app.png]
         [--shot-python python3] [--no-write] [--device-model NAME --system-version V --app-version V]
Telethon must be importable by the Python running this script; --shot needs Playwright (with WebKit) in --shot-python.
Each run sends two real testnet transfers from the demo customer wallet (test GRAM only)."""
import argparse
import asyncio
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from telethon import TelegramClient, events
from telethon.tl.functions.messages import RequestWebViewRequest

UA = "lunas-telegram-check/1.0"
MEASURED = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "measured.md")
START, END = "<!-- telegram:start", "<!-- telegram:end -->"
PAID_MARK = "■ PAID"

# Runs in --shot-python: reads the Mini App URL (with its launch data) from stdin, never from argv.
SHOT = r"""
import sys
from playwright.sync_api import sync_playwright
url, out = sys.stdin.read(), sys.argv[1]
with sync_playwright() as p:
    b = p.webkit.launch()
    ctx = b.new_context(**p.devices["iPhone 13"])
    pg = ctx.new_page()
    pg.goto(url, wait_until="load")
    pg.get_by_role("button", name="Pay with wallet").first.wait_for(timeout=30000)
    pg.wait_for_timeout(1500)
    tg = pg.evaluate("Boolean(window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData)")
    demo = pg.get_by_text("Simulate a customer").count()
    pg.screenshot(path=out)
    b.close()
print(f"{int(tg)} {demo}")
"""


def note(log, **kw):
    kw.setdefault("t", round(time.time(), 3))
    log.append(kw)
    print(json.dumps(kw, ensure_ascii=False), flush=True)


class Api:
    def __init__(self, base):
        self.base = base.rstrip("/")

    def __call__(self, method, path, body=None, token=None):
        h = {"content-type": "application/json", "user-agent": UA}
        if token:
            h["authorization"] = f"Bearer {token}"
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.base + path, method=method, headers=h, data=data)
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.status, json.loads(r.read() or b"null")
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"null")

    def demo_pay(self, shop_id):
        st, b = 0, None
        for _ in range(8):  # the previous demo transfer may still be landing: the server answers demo_busy, try again
            st, b = self("POST", "/api/demo/pay", {"shopId": shop_id})
            if not (st == 503 and (b or {}).get("error") == "demo_busy"):
                break
            time.sleep(6)
        return st, b


class Stream(threading.Thread):
    """The glasses' event stream. While it is open the server counts the glasses app as open for the shop."""

    def __init__(self, url):
        super().__init__(daemon=True)
        self.url, self.events, self.resp, self.stop = url, [], None, False

    def run(self):
        req = urllib.request.Request(self.url, headers={"accept": "text/event-stream", "user-agent": UA})
        try:
            self.resp = urllib.request.urlopen(req, timeout=300)
            kind = None
            for raw in self.resp:
                if self.stop:
                    break
                line = raw.decode().rstrip("\n")
                if line.startswith("event: "):
                    kind = line[7:]
                elif line.startswith("data: ") and kind:
                    self.events.append((time.time(), kind))
                    kind = None
        except Exception:  # closing the response from close() ends the read with an error; nothing to report
            pass

    def close(self):
        self.stop = True
        try:
            if self.resp:
                self.resp.close()
        except Exception:
            pass

    def wait(self, kind, after, timeout):
        end = time.time() + timeout
        while time.time() < end:
            for ts, k in self.events:
                if k == kind and ts >= after:
                    return ts
            time.sleep(0.1)
        return None


def tx_hash(text):
    m = re.search(r"/transaction/([0-9a-f]{64})", text or "")
    return m.group(1) if m else None


def write_block(lines):
    doc = open(MEASURED, encoding="utf-8").read()
    block = "\n".join(lines)
    pat = re.compile(re.escape(START) + r"[\s\S]*?" + re.escape(END))
    if pat.search(doc):
        doc = pat.sub(lambda _m: block, doc)
    elif "<!-- ton-connect:end -->" in doc:
        doc = doc.replace("<!-- ton-connect:end -->", "<!-- ton-connect:end -->\n\n" + block, 1)
    else:
        doc = doc.rstrip() + "\n\n" + block + "\n"
    with open(MEASURED, "w", encoding="utf-8") as f:
        f.write(doc)


async def run(a):
    api, log = Api(a.base), []
    creds = json.load(open(a.api))
    # The same device name as the session's own client, so the account's Devices list keeps showing one known session.
    device = {k: v for k, v in (("device_model", a.device_model), ("system_version", a.system_version),
                                ("app_version", a.app_version)) if v}
    client = TelegramClient(a.session, int(creds["api_id"]), creds["api_hash"], **device)
    await client.connect()
    if not await client.is_user_authorized():
        raise SystemExit("the Telegram session is not authorized")
    bot = await client.get_entity(a.bot)
    inbox = []

    @client.on(events.NewMessage(chats=bot, incoming=True))
    async def _incoming(ev):
        inbox.append((time.time(), ev.message))

    async def reply(after_id, contains, timeout=40):
        end = time.time() + timeout
        while time.time() < end:
            for ts, m in inbox:
                if m.id > after_id and contains in (m.message or ""):
                    return ts, m
            await asyncio.sleep(0.2)
        raise SystemExit(f"no reply containing {contains!r} within {timeout} s")

    def last_id():
        return max([m.id for _, m in inbox] or [0])

    def buttons(m):
        out = []
        for row in getattr(m.reply_markup, "rows", None) or []:
            for b in row.buttons:
                d = b.to_dict()
                typ = d.get("type") if isinstance(d.get("type"), dict) else {}
                out.append({"kind": typ.get("_") or d.get("_"), "text": d.get("text"), "url": d.get("url") or typ.get("url")})
        return out

    rows = []

    # 1. /start
    s = await client.send_message(bot, "/start")
    ts, m = await reply(s.id, "Lunas")
    b = buttons(m)
    note(log, step="start", message_id=m.id, buttons=b)
    rows.append(("`/start`", f"intro and a Mini App button \"{b[0]['text']}\" to `/preview/`" if b else "intro", m.id,
                 f"{ts - s.date.timestamp():.1f} s after sending"))

    # 2. fresh demo shop + pair code (what the glasses do), 3. /pair
    st, dev = api("POST", "/api/devices", {"locale": "en"})
    assert st == 201, (st, dev)
    token, shop_id = dev["deviceToken"], dev["shop"]["id"]
    st, pc = api("POST", "/api/pair/code", {}, token)
    assert st == 201, (st, pc)
    s = await client.send_message(bot, f"/pair {pc['code']}")
    ts, m = await reply(s.id, "Paired")
    note(log, step="pair", message_id=m.id, text=m.message)
    rows.append(("`/pair` with the 6-digit code from the glasses' Pair shop screen", f"\"{m.message}\"", m.id,
                 f"{ts - s.date.timestamp():.1f} s after sending"))

    # 3b. Telegram back office (ADR-0047): /menu, /price adds an item the glasses' list then shows, /price … 0 removes it
    s = await client.send_message(bot, "/menu")
    ts, m = await reply(s.id, "what the glasses offer")
    note(log, step="menu", message_id=m.id)
    rows.append(("`/menu`", "the shop's items with their amounts", m.id, f"{ts - s.date.timestamp():.1f} s after sending"))
    s = await client.send_message(bot, "/price Nasi lemak 0.06")
    ts, m = await reply(s.id, "Nasi lemak")
    st, state = api("GET", "/api/state", None, token)
    on_lens = any(p.get("label") == "Nasi lemak" and p.get("amountNano") == "60000000" for p in (state or {}).get("presets", []))
    note(log, step="price_add", message_id=m.id, on_lens=on_lens)
    assert on_lens, "the glasses' preset list does not show the new item"
    rows.append(("`/price Nasi lemak 0.06`", "the updated menu; the glasses' state (`/api/state`) lists Nasi lemak at 0.06", m.id,
                 f"{ts - s.date.timestamp():.1f} s after sending"))
    s = await client.send_message(bot, "/price Nasi lemak 0")
    ts, m = await reply(s.id, "Removed")
    st, state = api("GET", "/api/state", None, token)
    gone = not any(p.get("label") == "Nasi lemak" for p in (state or {}).get("presets", []))
    note(log, step="price_remove", message_id=m.id, gone=gone)
    assert gone
    rows.append(("`/price Nasi lemak 0`", f"\"{m.message}\"", m.id, f"{ts - s.date.timestamp():.1f} s after sending"))

    # 4. glasses open
    stream = Stream(f"{api.base}/api/stream?t={dev['streamToken']}")
    stream.start()
    time.sleep(2)
    t0 = time.time()
    before = last_id()
    st, ch = api("POST", "/api/charges", {"amountNano": "20000000"}, token)
    assert st == 201, (st, ch)
    st, pay = api.demo_pay(shop_id)
    assert st == 202, (st, pay)
    paid_ts = stream.wait("paid", t0, 150)
    assert paid_ts, "no PAID on the glasses stream"
    ts, m = await reply(before, PAID_MARK, 90)
    open_tx = tx_hash(m.message)
    note(log, step="receipt_open", message_id=m.id, charge_to_paid_s=round(paid_ts - t0, 1),
         paid_to_receipt_s=round(ts - paid_ts, 2), text=m.message)
    rows.append((f"Glasses app open: charge {ch['code']}, 0.02 test GRAM, paid by the demo customer wallet",
                 "receipt `■ PAID 0.02 test GRAM` with the shop, code, payer and transfer link", m.id,
                 f"{ts - paid_ts:.2f} s after PAID reached the glasses stream"))

    # 5. glasses closed
    stream.close()
    time.sleep(4)
    before = last_id()
    t1 = time.time()
    st, ch2 = api("POST", "/api/charges", {"amountNano": "30000000"}, token)
    assert st == 201, (st, ch2)
    st, pay2 = api.demo_pay(shop_id)
    assert st == 202, (st, pay2)
    ts, m = await reply(before, "Glasses app closed", 150)
    assert m.message.startswith("Glasses app closed"), m.message
    closed_tx = tx_hash(m.message)
    note(log, step="receipt_closed", message_id=m.id, charge_to_receipt_s=round(ts - t1, 1), text=m.message)
    rows.append((f"Glasses app closed: charge {ch2['code']}, 0.03 test GRAM, paid the same way",
                 "receipt that starts `Glasses app closed. Received 0.03 test GRAM.`", m.id,
                 f"{ts - t1:.1f} s after the charge was opened (chain time included)"))

    # 6. shop card + Mini App launch data signed by Telegram
    s = await client.send_message(bot, f"/start shop_{shop_id}")
    ts, m = await reply(s.id, "Tap Pay")
    pay_btn = [x for x in buttons(m) if (x["url"] or "").startswith(api.base + "/p/")]
    assert pay_btn, "no Pay button"
    rows.append(("`/start shop_<id>` (the link a shop shares)", f"shop card and a Mini App button \"{pay_btn[0]['text']}\" to `/p/<id>`",
                 m.id, f"{ts - s.date.timestamp():.1f} s after sending"))
    res = await client(RequestWebViewRequest(peer=bot, bot=bot, platform="android", url=pay_btn[0]["url"]))
    frag = urllib.parse.parse_qs(urllib.parse.urlsplit(res.url).fragment)
    init_data = frag["tgWebAppData"][0]
    keys = sorted(urllib.parse.parse_qs(init_data).keys())
    st, pc2 = api("POST", "/api/pair/code", {}, token)
    st_ok, claim = api("POST", "/api/pair/claim", {"initData": init_data, "code": pc2["code"]})
    altered = re.sub(r"auth_date=(\d)", lambda mm: "auth_date=" + str((int(mm.group(1)) + 1) % 10), init_data, count=1)
    st_bad, bad = api("POST", "/api/pair/claim", {"initData": altered, "code": pc2["code"]})
    note(log, step="mini_app", launch_keys=keys, platform=frag.get("tgWebAppPlatform", ["?"])[0],
         version=frag.get("tgWebAppVersion", ["?"])[0], claim=st_ok, altered=st_bad, altered_error=(bad or {}).get("error"))
    assert st_ok == 200 and st_bad == 401, (st_ok, st_bad)
    rows.append(("Pay button opened as a Mini App: Telegram signs the launch data (`messages.requestWebView`, platform "
                 f"`{frag.get('tgWebAppPlatform', ['?'])[0]}`, Mini App version {frag.get('tgWebAppVersion', ['?'])[0]})",
                 f"`POST /api/pair/claim` with that launch data: HTTP {st_ok}. The same data with one digit of `auth_date` "
                 f"changed: HTTP {st_bad} `{(bad or {}).get('error')}`", "–", "–"))

    shot_note = None
    if a.shot:
        st, ch3 = api("POST", "/api/charges", {"amountNano": "20000000"}, token)
        assert st == 201, (st, ch3)
        out = os.path.abspath(a.shot)
        r = subprocess.run([a.shot_python, "-c", SHOT, out], input=res.url, capture_output=True, text=True, timeout=180)
        api("POST", f"/api/charges/{ch3['id']}/cancel", {}, token)
        if r.returncode != 0:
            raise SystemExit("screenshot failed: " + (r.stderr or "")[-400:].replace(init_data, "<launch data>"))
        tg, demo = (int(x) for x in r.stdout.split()[-2:])
        note(log, step="mini_app_shot", telegram_mode=bool(tg), demo_buttons=demo, file=os.path.relpath(out))
        assert tg == 1 and demo == 0, (tg, demo)
        shot_note = os.path.relpath(out, os.path.dirname(os.path.abspath(MEASURED)))
        rows.append(("The pay page loaded with that launch data in WebKit at iPhone 13 size, charge open",
                     "Telegram mode on: \"Pay with wallet\" (TON Connect) only, no demo wallet button "
                     f"([screenshot]({shot_note}))", "–", "–"))

    # 7. /delete
    s = await client.send_message(bot, "/delete")
    ts, m = await reply(s.id, "Deleted")
    note(log, step="delete", message_id=m.id, text=m.message)
    rows.append(("`/delete`", f"\"{m.message}\"", m.id, f"{ts - s.date.timestamp():.1f} s after sending"))
    await client.disconnect()

    if a.no_write:
        return
    now = time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime())
    lines = [
        f"{START} (generated by scripts/telegram-real-chat.py; do not edit by hand) -->",
        "## Telegram: pairing, receipts and the Mini App in a real chat",
        "",
        f"Measured {now} · a real Telegram account (the author's), reached from an MTProto client (Telethon) on the server, "
        f"in a private chat with [@{a.bot}](https://t.me/{a.bot}) on the hosted demo. The glasses side is the server API the "
        "glasses app calls (a fresh demo shop, its Pair shop code, its event stream). Two real testnet transfers from the demo "
        "customer wallet. Message = the message id the account received. Times are taken on the server that runs the "
        "Telegram client.",
        "",
        "| Step | What arrived | Message | Time |",
        "|---|---|---|---|",
    ]
    for step, what, mid, when in rows:
        lines.append(f"| {step} | {what.replace('|', '/').replace(chr(10), ' ')} | {mid} | {when} |")
    lines += [
        "",
        "Transfers: "
        + " · ".join(f"[{h[:10]}…](https://testnet.tonviewer.com/transaction/{h})" for h in (open_tx, closed_tx) if h)
        + ". The bot never decides a payment: a receipt is sent only for a `paid` or `received` event the matcher already "
        "decided (ADR-0025).",
        END,
    ]
    write_block(lines)
    print("wrote the telegram block of docs/measured.md")


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--session", required=True)
    p.add_argument("--api", required=True)
    p.add_argument("--base", default="https://lunas.sasateguh.com")
    p.add_argument("--bot", default="lunas_pay_bot")
    p.add_argument("--shot")
    p.add_argument("--shot-python", default="python3")
    p.add_argument("--no-write", action="store_true")
    p.add_argument("--device-model")
    p.add_argument("--system-version")
    p.add_argument("--app-version")
    asyncio.run(run(p.parse_args()))


if __name__ == "__main__":
    sys.exit(main())
