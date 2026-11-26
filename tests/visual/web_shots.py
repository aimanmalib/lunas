#!/usr/bin/env python3
"""Landing and preview screenshots from a running server: WebKit iPhone 13, Chromium 320 px and 1440 px; /, /ms/, /preview/.
Every <details> is opened first, so folded tables count. Fails on horizontal overflow, touch targets under 44 px (same rule
as pay_flow.py), console errors or a failed request. Run through ~/ops/autopilot/bin/ujian-pelayar.sh.
Usage: web_shots.py <base_url> <out_dir>"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

from pay_flow import MIN_TARGET_PX, SMALL_TARGETS, TARGETS

PAGES = {"en": "/", "ms": "/ms/", "preview": "/preview/"}


def main() -> int:
    base, out = sys.argv[1].rstrip("/"), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    bad: list[str] = []
    with sync_playwright() as p:
        setups = [
            ("webkit-iphone13", p.webkit, dict(p.devices["iPhone 13"])),
            ("chromium-320", p.chromium, {"viewport": {"width": 320, "height": 640}}),
            ("chromium-1440", p.chromium, {"viewport": {"width": 1440, "height": 900}}),
        ]
        for name, engine, opts in setups:
            browser = engine.launch()
            ctx = browser.new_context(**opts)
            for lang, path in PAGES.items():
                page = ctx.new_page()
                errors: list[str] = []
                page.on("console", lambda m, e=errors: e.append(m.text) if m.type == "error" else None)
                page.on("requestfailed", lambda r, e=errors: e.append(f"failed {r.url}"))
                page.goto(base + path, wait_until="networkidle")
                page.evaluate("document.querySelectorAll('details').forEach((d) => { d.open = true; })")
                page.evaluate("window.scrollTo(0, 400)")
                over = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
                if over > 0:
                    bad.append(f"{name} {lang}: overflow {over}px")
                for small in page.evaluate(SMALL_TARGETS, [TARGETS, MIN_TARGET_PX]):
                    bad.append(f"{name} {lang}: touch target under {MIN_TARGET_PX}px: {small}")
                bad.extend(f"{name} {lang}: {e}" for e in errors)
                page.evaluate("window.scrollTo(0, 0)")
                page.screenshot(path=str(out / f"web-{lang}-{name}.png"), full_page=True)
                page.close()
            browser.close()
    print("\n".join(bad) if bad else "web shots OK: no overflow, no small targets, no console errors")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
