#!/usr/bin/env python3
"""Phone side + landing screenshots in WebKit (iPhone 13) and Chromium at 320 px, light and dark; fails on horizontal overflow.
Run through ~/ops/autopilot/bin/ujian-pelayar.sh after `npx vite build --config tests/visual/vite.config.ts`.
Usage: shots.py <out_dir>"""
import functools
import http.server
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parent / "dist"
VIEWS = ["landing", "ready", "waiting", "paid", "problem"]


def serve() -> tuple[http.server.ThreadingHTTPServer, int]:
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args: object) -> None:
            pass

    handler = functools.partial(Quiet, directory=str(DIST))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def main() -> int:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    srv, port = serve()
    failures: list[str] = []
    with sync_playwright() as p:
        setups = [
            ("webkit-iphone13", p.webkit, dict(p.devices["iPhone 13"])),
            ("chromium-320", p.chromium, {"viewport": {"width": 320, "height": 720}, "device_scale_factor": 2}),
        ]
        for name, engine, opts in setups:
            browser = engine.launch()
            for scheme in ("light", "dark"):
                ctx = browser.new_context(**opts, color_scheme=scheme)
                page = ctx.new_page()
                errors: list[str] = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                for view in VIEWS:
                    for lang in ("en", "ms") if view in ("waiting", "landing") else ("en",):
                        page.goto(f"http://127.0.0.1:{port}/phone.html?view={view}&lang={lang}")
                        page.wait_for_selector("body[data-ready='1']", timeout=10_000)
                        page.wait_for_timeout(150)
                        sw, cw = page.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]")
                        if sw > cw:
                            failures.append(f"{name}/{scheme}/{view}/{lang}: scrollWidth {sw} > clientWidth {cw}")
                        page.screenshot(path=str(out / f"phone-{name}-{scheme}-{view}-{lang}.png"), full_page=True)
                if errors:
                    failures.append(f"{name}/{scheme}: page errors {errors}")
                ctx.close()
            browser.close()
    srv.shutdown()
    for f in failures:
        print("FAIL", f)
    print(f"shots: {len(list(out.glob('phone-*.png')))} files, {len(failures)} failures")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
