#!/usr/bin/env python3
"""Late chain index (ADR-0035): against a server on the fake chain with LUNAS_FAKE_INDEX_LAG_S set (> index_lag_warn_s),
the phone side of /preview/ and the pay page /p/<shop> show "TON testnet is running late", and a demo payment made while the
index lags still ends PAID on both. WebKit iPhone 13 and Chromium 320 px; fails on overflow or console errors.
Run through ~/ops/autopilot/bin/ujian-pelayar.sh.
Usage: late_shots.py <base_url> <out_dir>"""
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

LATE_WAIT_S = 40  # the index head is read every index_poll_s (10 s) once a charge is open
PAID_WAIT_S = 120


def main() -> int:
    base, out = sys.argv[1].rstrip("/"), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    bad: list[str] = []
    with sync_playwright() as p:
        setups = [
            ("webkit-iphone13", p.webkit, dict(p.devices["iPhone 13"])),
            ("chromium-320", p.chromium, {"viewport": {"width": 320, "height": 640}}),
        ]
        for name, engine, opts in setups:
            browser = engine.launch()
            ctx = browser.new_context(**opts)
            errors: list[str] = []

            def watch(page, label):
                page.on("console", lambda m: errors.append(f"{label}: {m.text}") if m.type == "error" else None)

            def overflow(page, label):
                over = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
                if over > 0:
                    bad.append(f"{name} {label}: overflow {over}px")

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
                bad.append(f"{name}: preview URL has no shop id")
                browser.close()
                continue
            pv.wait_for_selector(".phone__late:not([hidden])", timeout=LATE_WAIT_S * 1000)
            if "running late" not in pv.inner_text(".phone__late"):
                bad.append(f"{name}: phone late notice text")
            if "late" not in pv.inner_text(".mirror"):
                bad.append(f"{name}: lens mirror has no late line")
            overflow(pv, "preview late")
            pv.screenshot(path=str(out / f"late-preview-{name}.png"), full_page=True)

            pay = ctx.new_page()
            watch(pay, "pay")
            pay.goto(f"{base}/p/{shop.group(1)}", wait_until="load")
            pay.wait_for_selector(".ticket__late", timeout=LATE_WAIT_S * 1000)
            overflow(pay, "pay late")
            pay.screenshot(path=str(out / f"late-pay-{name}.png"), full_page=True)
            pay.get_by_role("button", name=re.compile("demo wallet")).click()
            pay.wait_for_selector(".paid__stamp", timeout=PAID_WAIT_S * 1000)
            pv.wait_for_selector("#lens[data-screen=PAID]", timeout=30000)
            pay.screenshot(path=str(out / f"late-pay-paid-{name}.png"), full_page=True)
            bad.extend(f"{name} console: {e}" for e in errors)
            browser.close()
    print("\n".join(bad) if bad else "late notice OK: preview + pay page show the lag, demo payment PAID while lagging")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
