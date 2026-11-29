#!/usr/bin/env python3
"""Pays Lunas charges through TON Connect from the pay page opened as a Telegram Mini App, and records it (ADR-0045).

A real Telegram account (MTProto through Telethon: an api_id/api_hash and an authorized session file) pairs a fresh demo shop
of the hosted browser preview with /pair. For each run the preview arms a charge with two taps, the account opens the shop
card's Pay button as a Mini App (Telegram signs the launch data, messages.requestWebView), and the pay page runs in Chromium
with that launch data and a stand-in for the Telegram app's event bridge (no Telegram app UI). In Telegram mode the page offers
only "Pay with wallet"; the TON Connect modal's Keeper entry gives the link that Keeper Web (a Testnet Account holding the
demo customer wallet) connects to and confirms. The lens turns PAID, and the receipt that reaches the account is recorded.
Finally /delete removes the shop, and the `telegram-mini-app` block of docs/measured.md is written.

Mainnet is never used: a run stops unless the TON Connect request asks for network -3 (testnet), the charge is on testnet and
Keeper shows its TESTNET badge. The mnemonic is read from state/secrets.env inside this process and errors are redacted; the
script never prints the account's id, phone, username or the launch data.

Usage: python3 scripts/telegram-mini-app-pay.py --session <telethon session> --api <json with api_id, api_hash>
         [--runs 3] [--base https://lunas.sasateguh.com] [--bot lunas_pay_bot] [--video DIR] [--no-write]
         [--device-model NAME --system-version V --app-version V]
Needs Telethon and Playwright (Chromium) in the same Python. Each run sends one real testnet transfer (test GRAM only)."""
import argparse
import asyncio
import importlib.util
import json
import secrets
import shutil
import sys
import tempfile
import time
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

from playwright.async_api import async_playwright
from telethon import TelegramClient, events
from telethon.tl.functions.messages import RequestWebViewRequest

SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS))
import wallet_web as ww  # noqa: E402

_spec = importlib.util.spec_from_file_location("ton_connect_web", SCRIPTS / "ton-connect-web.py")
tcw = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(tcw)

START, END = "<!-- telegram-mini-app:start", "<!-- telegram-mini-app:end -->"
PAID_MARK = "■ PAID"
TESTNET_ID = "-3"
# Stand-in for the Telegram app: telegram-web-app.js sends its events here instead of to a native bridge, and window.open is
# captured so the TON Connect link can be read instead of opening a new tab.
BRIDGE = """window.__tg = []; window.__opened = [];
window.TelegramWebviewProxy = { postEvent: function (t, d) { window.__tg.push([t, d]); } };
window.open = function (u) { window.__opened.push(String(u)); return null; };"""


def api(base, method, path, body=None, token=None):
    import urllib.error
    import urllib.request
    h = {"content-type": "application/json", "user-agent": "lunas-mini-app-pay/1.0"}
    if token:
        h["authorization"] = f"Bearer {token}"
    req = urllib.request.Request(base + path, method=method, headers=h, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


async def enabled(loc, seconds):
    for _ in range(seconds):
        if await loc.count() and await loc.last.is_enabled():
            return
        await asyncio.sleep(1)
    raise RuntimeError("button did not become enabled")


def button(pg, name):
    return pg.get_by_role("button", name=name, exact=True).locator("visible=true")


async def run(a, words, password):
    creds = json.load(open(a.api))
    device = {k: v for k, v in (("device_model", a.device_model), ("system_version", a.system_version),
                                ("app_version", a.app_version)) if v}
    client = TelegramClient(a.session, int(creds["api_id"]), creds["api_hash"], **device)
    await client.connect()
    if not await client.is_user_authorized():
        raise SystemExit("the Telegram session is not authorized")
    bot = await client.get_entity(a.bot)
    inbox = []

    async def _incoming(ev):
        inbox.append((time.time(), ev.message))
    client.add_event_handler(_incoming, events.NewMessage(chats=bot, incoming=True))

    async def reply(after, contains, timeout=60):
        end = time.time() + timeout
        while time.time() < end:
            for ts, m in inbox:
                if m.id > after and contains in (m.message or ""):
                    return ts, m
            await asyncio.sleep(0.2)
        raise RuntimeError(f"no reply containing {contains!r}")

    def last_id():
        return max([m.id for _, m in inbox] or [0])

    profile = Path(tempfile.mkdtemp(prefix="lunas-keeper-"))
    video = Path(a.video) if a.video else None
    rec = (lambda name: {"record_video_dir": str(video / name), "record_video_size": ww.VIEW}) if video else (lambda name: {})
    results, wallets = [], []
    try:
        async with async_playwright() as p:
            def setup():  # the Keeper import helpers are synchronous: they run in a thread with their own Playwright
                from playwright.sync_api import sync_playwright
                with sync_playwright() as sp:
                    ctx = sp.chromium.launch_persistent_context(str(profile), viewport=ww.VIEW)
                    tcw.import_testnet(ctx.pages[0], words, password)
                    ctx.close()
            await asyncio.to_thread(setup)
            print("telegram-mini-app-pay: Keeper Web ready (testnet account)", flush=True)
            wallet = await p.chromium.launch_persistent_context(str(profile), viewport=ww.VIEW, **rec("wallet"))
            pg = wallet.pages[0]
            await pg.goto(tcw.WALLET, wait_until="networkidle", timeout=60000)
            browser = await p.chromium.launch()
            lens_ctx = await browser.new_context(viewport=ww.VIEW, **rec("lens"))
            pv = await lens_ctx.new_page()
            await pv.goto(a.base + "/preview/", wait_until="load")
            await pv.wait_for_selector("#lens[data-screen=READY]", timeout=30000)
            if await pv.is_checked("#autopay"):
                await pv.click("label[for=autopay]")
            prefs = json.loads(await pv.evaluate("localStorage.getItem(['lunas', 'prefs', 'v1'].join('.'))") or "{}")
            token, shop = prefs["deviceToken"], prefs["shopId"]
            st, code = api(a.base, "POST", "/api/pair/code", {}, token)
            if st != 201:
                raise RuntimeError(f"pair code: HTTP {st}")
            sent = await client.send_message(bot, f"/pair {code['code']}")
            await reply(sent.id, "Paired")
            print("telegram-mini-app-pay: chat paired with the preview's shop", flush=True)
            await asyncio.sleep(2)
            pay_ctx = await browser.new_context(viewport=ww.VIEW, **rec("pay"))
            await pay_ctx.add_init_script(BRIDGE)
            dp = await pay_ctx.new_page()
            for i in range(a.runs):
                await pv.wait_for_selector("#lens[data-screen=READY]", timeout=30000)
                await asyncio.sleep(1.5)
                await pv.click("[data-input=tap]")
                await pv.wait_for_selector("#lens[data-screen=PICK]")
                await asyncio.sleep(1.2)
                await pv.click("[data-input=tap]")
                await pv.wait_for_selector("#lens[data-screen=WAITING]", timeout=10000)
                charge = ww.public(a.base, shop)["charge"]
                if charge["network"] != "testnet":
                    raise RuntimeError("charge is not on testnet")
                sent = await client.send_message(bot, f"/start shop_{shop}")
                _, card = await reply(sent.id, "Tap Pay")
                url = None
                for row in card.reply_markup.rows:
                    for b in row.buttons:
                        d = b.to_dict()
                        typ = d.get("type") if isinstance(d.get("type"), dict) else {}
                        u = d.get("url") or typ.get("url")
                        if u and u.startswith(a.base + "/p/"):
                            url = u
                if not url:
                    raise RuntimeError("no Pay button on the shop card")
                launch = await client(RequestWebViewRequest(peer=bot, bot=bot, platform="android", url=url))
                await dp.goto(launch.url, wait_until="networkidle")
                await asyncio.sleep(2)
                if not await dp.evaluate("Boolean(window.Telegram && Telegram.WebApp && Telegram.WebApp.initData)"):
                    raise RuntimeError("the pay page is not in Telegram mode")
                if await dp.get_by_text("Simulate a customer").count():
                    raise RuntimeError("the demo wallet button is shown inside Telegram")
                before = last_id()
                await dp.evaluate("window.__opened = []")
                await dp.get_by_role("button", name="Pay with wallet").click()
                await asyncio.sleep(3)
                if i == 0:
                    wallets = await dp.evaluate(
                        "(() => { const r = document.querySelector('#tc-widget-root') || document;"
                        " return [...r.querySelectorAll('button')].filter(b => b.offsetParent !== null)"
                        ".map(b => b.innerText.trim().split('\\n')[0]).filter(t => t && !/^(Sending|Pay with wallet|View all)/.test(t)); })()")
                    await dp.locator("button:visible", has_text="Keeper").first.click()
                    await asyncio.sleep(2.5)
                    links = [u for u in await dp.evaluate("window.__opened") if "ton-connect" in u]
                    if not links:
                        raise RuntimeError("TON Connect modal gave no Keeper link")
                    query = urllib.parse.urlsplit(links[0]).query
                    request = json.loads(urllib.parse.parse_qs(query)["r"][0])
                    if any(item.get("network") != TESTNET_ID for item in request.get("items", [])):
                        raise RuntimeError("TON Connect request is not for testnet")
                    await pg.goto(tcw.WALLET_CONNECT + query, wait_until="load", timeout=60000)
                    await enabled(button(pg, "Connect wallet"), 30)
                    await asyncio.sleep(1.5)
                    await button(pg, "Connect wallet").last.click()
                await enabled(button(pg, "Confirm"), 60)
                if "TESTNET" not in (await pg.locator("body").inner_text()).upper():
                    raise RuntimeError("Keeper does not show the TESTNET badge")
                await asyncio.sleep(1.5)
                sent_at = time.time()
                await button(pg, "Confirm").last.click()
                for _ in range(6):
                    await asyncio.sleep(1)
                    field = pg.locator("input[type=password]:visible")
                    if await field.count():
                        await field.first.fill(password)
                        sent_at = time.time()
                        await pg.keyboard.press("Enter")
                        break
                await pv.wait_for_selector("#lens[data-screen=PAID]", timeout=240000)
                paid_at = time.time()
                ts, receipt = await reply(before, PAID_MARK, 90)
                tx = (receipt.message or "").rsplit("/transaction/", 1)[-1].strip() if "/transaction/" in (receipt.message or "") else ""
                if f"code {charge['code']}" not in (receipt.message or ""):
                    raise RuntimeError("the receipt is for another charge")
                results.append({"n": i + 1, "seconds": round(paid_at - sent_at, 1), "message": receipt.id, "tx": tx,
                                "code": charge["code"], "receipt_vs_lens_s": round(ts - paid_at, 2)})
                print(f"telegram-mini-app-pay: PAID in {results[-1]['seconds']} s · receipt {receipt.id} · {tx[:12]}", flush=True)
                await pv.click("[data-input=tap]")  # PAID → READY for the next run
            for ctx in (wallet, pay_ctx, lens_ctx):
                await ctx.close()
            await browser.close()
    finally:
        try:
            sent = await client.send_message(bot, "/delete")
            await reply(sent.id, "Deleted", 30)
        except Exception as e:  # noqa: BLE001 — never hide the error that ended the run
            print(f"telegram-mini-app-pay: /delete not confirmed ({type(e).__name__}); send /delete by hand", file=sys.stderr)
        finally:
            await client.disconnect()
            shutil.rmtree(profile, ignore_errors=True)
    return results, wallets


def block(results, wallets, bot):
    at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    shown = ", ".join(wallets)[:160] or "–"
    lines = [
        f"{START} (generated by scripts/telegram-mini-app-pay.py; do not edit by hand) -->",
        "## Telegram Mini App: TON Connect payments from the pay page opened in Telegram mode",
        "",
        f"Measured {at} · a real Telegram account (the author's, through the MTProto client Telethon) paired a fresh demo shop of the"
        f" hosted browser preview with `/pair` in [@{bot}](https://t.me/{bot}). For each run the preview armed a charge with two"
        " taps, and the account opened the shop card's Pay button as a Mini App: Telegram signed the launch data"
        " (`messages.requestWebView`, platform `android`). The pay page ran in Chromium with that launch data and a stand-in for"
        " the Telegram app's event bridge, not inside the Telegram app. In Telegram mode the page offered only Pay with wallet;"
        f" the TON Connect modal listed: {shown}. Payer: Keeper Web, a Testnet Account holding the demo customer wallet"
        " (network -3 checked in every request). Time = from Confirm in Keeper to PAID on the browser preview of the lens."
        " Receipt = the message the account received; `/delete` removed the shop afterwards.",
        "",
        "| # | Result | Seconds | Receipt message | Transaction | Code |",
        "|---|---|---|---|---|---|",
    ]
    for r in results:
        tx = f"[{r['tx'][:10]}…](https://testnet.tonviewer.com/transaction/{r['tx']})" if r["tx"] else "–"
        lines.append(f"| {r['n']} | PAID | {r['seconds']} | {r['message']} | {tx} | `{r['code']}` |")
    lines.append(END)
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--session", required=True)
    ap.add_argument("--api", required=True)
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--base", default="https://lunas.sasateguh.com")
    ap.add_argument("--bot", default="lunas_pay_bot")
    ap.add_argument("--video")
    ap.add_argument("--no-write", action="store_true")
    ap.add_argument("--device-model")
    ap.add_argument("--system-version")
    ap.add_argument("--app-version")
    a = ap.parse_args()
    words = ww.read_secret("DEMO_CUSTOMER_MNEMONIC").split()
    password = secrets.token_urlsafe(12)
    try:
        results, wallets = asyncio.run(run(a, words, password))
    except Exception as e:  # noqa: BLE001 — the message may quote page text; it is redacted before it is printed
        print("telegram-mini-app-pay: " + ww.redact(f"{type(e).__name__}: {e}", words)[:600], file=sys.stderr)
        return 1
    if not a.no_write:
        ww.write_block(START, END, block(results, wallets, a.bot), after="<!-- telegram:end -->")
        print("wrote the telegram-mini-app block of docs/measured.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
