#!/usr/bin/env python3
"""Pages slice check against a running Lunas server on the FAKE chain (every PAID is SIMULATED).
For WebKit iPhone 13, Chromium 320 px and Chromium 1280 px:
  preview: READY → tap → PICK → tap → WAITING (auto-pay off), then the pay page /p/<shop> pays with the demo wallet
  → "Paid" on the pay page and PAID on the preview canvas;
  Telegram Mini App (fake Telegram object with initData): Pay with wallet present, demo wallet button NOT in the DOM (R3);
  landing, privacy, terms in EN and BM.
Fails on horizontal overflow (checked after scrolling), touch targets under 44 px tall, console errors or failed same-origin requests.
External requests are stubbed or blocked, so the check needs no network. Run through ~/ops/autopilot/bin/ujian-pelayar.sh.
On the real testnet chain (hosted demo) the paid receipt must link to the explorer instead of saying SIMULATED; pass one
setup name as a third argument to keep a live run small (each run sends one real testnet transfer from the demo wallet).
Usage: pay_flow.py <base_url> <out_dir> [webkit-iphone13|chromium-320|chromium-1280]"""
import json
import re
import urllib.request
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

TG_STUB = "window.Telegram = {WebApp: {initData: %s, initDataUnsafe: {user: {language_code: 'en'}}, ready() {}, expand() {}}};"
STATIC = ["/", "/ms/", "/privacy", "/ms/privacy", "/terms", "/ms/terms"]
# Controls a finger must hit (WCAG 2.5.5 / Apple HIG 44 pt). Inline links inside running text are exempt.
TARGETS = "button, [role=button], label[for], nav a, .lang, .primary, .way__link, .phone__link, .pv__brand"
MIN_TARGET_PX = 44
SMALL_TARGETS = """([sel, min]) => [...document.querySelectorAll(sel)].flatMap((el) => {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") return [];
  return r.height < min ? [`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`] : [];
})"""


def main() -> int:
    base, out = sys.argv[1].rstrip("/"), Path(sys.argv[2])
    only = sys.argv[3] if len(sys.argv) > 3 else None
    out.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(base + "/api/health", timeout=10) as r:
        simulated = bool(json.load(r)["simulated"])
    bad: list[str] = []
    with sync_playwright() as p:
        setups = [
            ("webkit-iphone13", p.webkit, dict(p.devices["iPhone 13"])),
            ("chromium-320", p.chromium, {"viewport": {"width": 320, "height": 640}}),
            ("chromium-1280", p.chromium, {"viewport": {"width": 1280, "height": 800}}),
        ]
        for name, engine, opts in setups:
            if only and name != only:
                continue
            browser = engine.launch()

            def context(init_data: str):
                ctx = browser.new_context(**opts)

                def route(r):
                    url = r.request.url
                    if url.startswith(base):
                        return r.continue_()
                    if "telegram.org/js/telegram-web-app.js" in url:
                        return r.fulfill(content_type="text/javascript", body=TG_STUB % repr(init_data))
                    return r.abort()

                ctx.route("**/*", route)
                return ctx

            def watch(page, label):
                def on_console(m):
                    if m.type == "error":
                        bad.append(f"{name} {label}: console {m.text}")

                def on_failed(r):
                    if r.url.startswith(base) and "/stream" not in r.url:
                        bad.append(f"{name} {label}: failed {r.url}")

                page.on("console", on_console)
                page.on("requestfailed", on_failed)

            def overflow(page, label):
                page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                over = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
                page.evaluate("window.scrollTo(0, 0)")
                if over > 0:
                    bad.append(f"{name} {label}: overflow {over}px")
                for small in page.evaluate(SMALL_TARGETS, [TARGETS, MIN_TARGET_PX]):
                    bad.append(f"{name} {label}: touch target under {MIN_TARGET_PX}px: {small}")

            ctx = context("")
            pv = ctx.new_page()
            watch(pv, "preview")
            pv.goto(base + "/preview/", wait_until="load")
            pv.wait_for_selector("#lens[data-screen=READY]", timeout=15000)
            if pv.is_checked("#autopay"):
                pv.click("label[for=autopay]")
            pv.click("[data-input=tap]")
            pv.wait_for_selector("#lens[data-screen=PICK]")
            pv.click("[data-input=tap]")
            pv.wait_for_selector("#lens[data-screen=WAITING]", timeout=10000)
            shop = re.search(r"/preview/([A-Za-z0-9_-]+)", pv.url)
            if not shop:
                bad.append(f"{name}: preview URL has no shop id ({pv.url})")
                browser.close()
                continue
            shop_id = shop.group(1)
            overflow(pv, "preview")
            pv.screenshot(path=str(out / f"preview-waiting-{name}.png"), full_page=True)

            pay = ctx.new_page()
            watch(pay, "pay")
            pay.goto(f"{base}/p/{shop_id}", wait_until="load")
            demo = pay.get_by_role("button", name=re.compile("demo wallet"))
            demo.wait_for(timeout=10000)
            if pay.get_by_role("button", name="Pay with wallet").count() != 1:
                bad.append(f"{name}: pay page has no Pay with wallet button")
            overflow(pay, "pay open")
            pay.screenshot(path=str(out / f"pay-open-{name}.png"), full_page=True)
            demo.click()
            pay.wait_for_selector(".paid__stamp", timeout=60000)
            receipt = pay.inner_text(".paid")
            if simulated and "SIMULATED" not in receipt:
                bad.append(f"{name}: fake-chain payment not labelled SIMULATED on the pay page")
            if not simulated and ("SIMULATED" in receipt or pay.locator("a.paid__link").count() != 1):
                bad.append(f"{name}: real testnet payment without an explorer link (or labelled SIMULATED)")
            overflow(pay, "pay paid")
            pay.screenshot(path=str(out / f"pay-paid-{name}.png"), full_page=True)
            pv.wait_for_selector("#lens[data-screen=PAID]", timeout=60000)
            pv.screenshot(path=str(out / f"preview-paid-{name}.png"), full_page=True)

            # Next charge for the Telegram check: PAID → tap (READY) → tap (PICK) → tap (WAITING).
            pv.click("[data-input=tap]")
            pv.wait_for_selector("#lens[data-screen=READY]")
            pv.click("[data-input=tap]")
            pv.wait_for_selector("#lens[data-screen=PICK]")
            pv.click("[data-input=tap]")
            pv.wait_for_selector("#lens[data-screen=WAITING]", timeout=10000)
            tg_ctx = context("query_id=AAE&user=%7B%7D&auth_date=1&hash=00")
            tg = tg_ctx.new_page()
            watch(tg, "telegram")
            tg.goto(f"{base}/p/{shop_id}", wait_until="load")
            tg.get_by_role("button", name="Pay with wallet").wait_for(timeout=10000)
            if tg.locator(".btn--demo").count() != 0 or "demo wallet" in tg.inner_text("body").lower():
                bad.append(f"{name}: demo wallet button rendered inside Telegram (R3)")
            if not tg.evaluate("document.documentElement.classList.contains('tg')"):
                bad.append(f"{name}: Telegram theme class missing")
            overflow(tg, "telegram")
            tg.screenshot(path=str(out / f"pay-telegram-{name}.png"), full_page=True)
            tg_ctx.close()

            for path in STATIC:
                page = ctx.new_page()
                label = path.strip("/").replace("/", "-") or "en"
                watch(page, label)
                page.goto(base + path, wait_until="load")
                overflow(page, label)
                page.screenshot(path=str(out / f"page-{label}-{name}.png"), full_page=True)
                page.close()
            ctx.close()
            browser.close()
    print("\n".join(bad) if bad else "pay flow OK: preview → pay page → PAID, no demo button in Telegram, no overflow, no console errors")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
