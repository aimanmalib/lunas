#!/usr/bin/env python3
"""Pays Lunas charges through TON Connect from Keeper Web on a testnet account and records it (PRAHANTAR JB2a, ADR-0039).

Keeper Web (web.keeperwallet.com; wallet.tonkeeper.com redirects there, app id `tonkeeper` in the TON Connect wallet list)
is the browser wallet this script can drive without the owner. One browser run:
  1. setup (not recorded): imports the demo customer wallet as a Keeper "Testnet Account" in a throwaway profile;
  2. recorded: left = Keeper Web, middle = the Lunas pay page /p/<shop>, right = the Lunas browser preview of the lens.
     The preview opens a charge; the pay page's "Pay with wallet" opens the TON Connect modal; "Keeper" gives the
     universal link, whose "Sign in with Keeper Web" target is opened in the wallet tab; the wallet connects, shows the
     transfer the page asks for (shop address, amount, code as comment) and the customer confirms; the lens shows PAID.
     Later runs reuse the TON Connect session: the pay page sends the request, the wallet only confirms;
  3. writes the `ton-connect` block in docs/measured.md and a side-by-side MP4 (ffmpeg) to the output folder.

Mainnet is never used: every run stops unless the wallet shows its TESTNET badge, the charge is on testnet and the
TON Connect request asks for network -3 (testnet). The mnemonic is read from state/secrets.env inside this process,
never printed or passed in argv; the profile and its random password are deleted at the end. Errors are redacted.

Usage: python3 scripts/ton-connect-web.py [--runs N] [--out dalaman/jb2] [--base https://lunas.sasateguh.com]
Run it through ~/ops/autopilot/bin/ujian-pelayar.sh. Each run sends one real testnet transfer (test GRAM only)."""
import json
import sys
import time
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

import wallet_web as ww

WALLET = "https://wallet.tonkeeper.com/"
WALLET_CONNECT = "https://web.keeperwallet.com/ton-connect?"
WALLET_SETTINGS = "https://web.keeperwallet.com/settings"
TESTNET_ID = "-3"
VIEW = ww.VIEW
START, END = "<!-- ton-connect:start", "<!-- ton-connect:end -->"
# window.open is captured so the TON Connect universal link can be read instead of opening a new tab.
HOOK = "window.__opened = []; window.open = function (u) { window.__opened.push(String(u)); return null; };"


def button(pg, name: str):
    return pg.get_by_role("button", name=name, exact=True).locator("visible=true")


def wait_enabled(loc, seconds: int = 40) -> None:
    for _ in range(seconds):
        if loc.count() and loc.last.is_enabled():
            return
        time.sleep(1)
    raise RuntimeError("button did not become enabled")


def testnet_shown(pg, seconds: int = 1) -> bool:
    """True once the wallet header shows Keeper's TESTNET badge (the wallet view loads its account a few seconds late)."""
    for _ in range(seconds):
        if "TESTNET" in pg.locator("body").inner_text():
            return True
        pg.wait_for_timeout(1000)
    return False


def import_testnet(pg, words: list[str], password: str) -> None:
    """Keeper's Import Existing Wallet → Testnet Account; keeps only the wallet version that holds the demo funds."""
    start = pg.get_by_text("Import Existing Wallet")
    for attempt in range(3):  # the start screen sometimes never renders on the first load
        try:  # load errors (net::ERR_NETWORK_CHANGED) count as a failed attempt too
            pg.goto(WALLET, wait_until="load", timeout=60000)
            start.wait_for(timeout=30000)
            break
        except Exception:  # noqa: BLE001
            if attempt == 2:
                raise
    pg.wait_for_timeout(1500)
    start.click()
    pg.wait_for_timeout(2000)
    pg.get_by_text("Testnet Account").click()
    pg.wait_for_timeout(2500)
    pg.locator("input:visible").first.fill(" ".join(words))
    pg.wait_for_timeout(1500)
    for _ in range(2):  # recovery phrase, then Choose Wallets (enabled once balances load)
        wait_enabled(button(pg, "Continue"))
        button(pg, "Continue").last.click()
        pg.wait_for_timeout(4000)
    for _ in range(6):  # password, then the welcome sheets
        fields = pg.locator("input[type=password]:visible")
        for k in range(fields.count()):
            fields.nth(k).fill(password)
        for name in ("Continue", "Later"):
            if button(pg, name).count():
                button(pg, name).last.click()
                pg.wait_for_timeout(2500)
    if not testnet_shown(pg, 30):
        raise RuntimeError("Keeper does not show the TESTNET badge")
    # Keeper prices test GRAM in USD by default; GRAM as display currency keeps a dollar figure off every recorded frame.
    pg.goto(WALLET_SETTINGS, wait_until="load", timeout=60000)
    currency = pg.get_by_text("Currency", exact=True).first
    currency.wait_for(timeout=30000)
    for _ in range(4):  # the "Try multichain wallet" promo sheet can open over Settings
        pg.wait_for_timeout(2000)
        if button(pg, "Later").count():
            button(pg, "Later").last.click()
    currency.click(timeout=30000)
    pg.wait_for_timeout(1500)
    pg.get_by_text("GRAM", exact=True).locator("visible=true").last.click()
    pg.wait_for_timeout(1500)


def no_fiat(pg) -> None:
    if "$" in pg.locator("body").inner_text():
        raise RuntimeError("Keeper shows a dollar figure (display currency is not GRAM)")


def ton_connect_link(dp) -> str:
    """Clicks Pay with wallet → Keeper in the TON Connect modal and returns the universal link it tried to open."""
    dp.get_by_role("button", name="Pay with wallet").click()
    dp.wait_for_timeout(3000)
    dp.locator("button:visible", has_text="Keeper").first.click()
    dp.wait_for_timeout(2000)
    links = [u for u in dp.evaluate("window.__opened") if u.startswith("https://app.tonkeeper.com/ton-connect?")]
    if not links:
        raise RuntimeError("TON Connect modal gave no Keeper link")
    request = json.loads(parse_qs(urlsplit(links[0]).query)["r"][0])
    if any(item.get("network") != TESTNET_ID for item in request.get("items", [])):
        raise RuntimeError("TON Connect request is not for testnet")
    return links[0]


def confirm(pg, password: str) -> float:
    """Waits for Keeper's Confirm transaction sheet, confirms it (and the password if asked); returns the send time."""
    wait_enabled(button(pg, "Confirm"), 60)
    if not testnet_shown(pg):
        raise RuntimeError("Keeper does not show the TESTNET badge")
    no_fiat(pg)
    pg.wait_for_timeout(1500)
    sent_at = time.time()
    button(pg, "Confirm").last.click()
    for _ in range(6):
        pg.wait_for_timeout(1000)
        field = pg.locator("input[type=password]:visible")
        if field.count():
            field.first.fill(password)
            sent_at = time.time()
            pg.keyboard.press("Enter")
            break
    return sent_at


def pay_once(pg, dp, pv, base: str, password: str, first: bool) -> dict:
    shop, charge = ww.open_charge(pv, base)
    dp.goto(f"{base}/p/{shop}", wait_until="networkidle")
    dp.wait_for_timeout(1500)
    if first:
        link = ton_connect_link(dp)
        pg.goto(WALLET_CONNECT + urlsplit(link).query, wait_until="load", timeout=60000)
        wait_enabled(button(pg, "Connect wallet"), 30)
        pg.wait_for_timeout(1500)
        button(pg, "Connect wallet").last.click()
    else:
        dp.get_by_role("button", name="Pay with wallet").click()
    return ww.settle(pv, base, shop, charge, confirm(pg, password))


def block(results: list[dict]) -> str:
    return "\n".join([
        f"{START} (generated by scripts/ton-connect-web.py; do not edit by hand) -->",
        "## TON Connect from a browser wallet (Keeper Web, testnet account)",
        "",
        f"Measured {results[0]['at']} · signer `keeper-web` (Keeper Web at web.keeperwallet.com, where wallet.tonkeeper.com"
        f" redirects; Testnet Account holding the demo customer wallet `{results[0]['from']}`). Paid through TON Connect from"
        " the Lunas pay page: Pay with wallet, Keeper in the TON Connect modal, the wallet connects and confirms the transfer"
        " the page asks for (shop address, amount, code as comment, network testnet). Gram Wallet through TON Connect is not"
        " measured here (ADR-0039).",
        "Time = from the moment the transfer is sent (Confirm in Keeper, or its password when it asks) to PAID on the Lunas"
        " browser preview of the lens. These times hold when the TON Center testnet index is current (see Index lag below).",
        "",
        *ww.rows(results),
        END,
    ])


def measure(args, words: list[str], password: str, profile, video_dir) -> tuple[list[dict], dict[str, float]]:
    results: list[dict] = []
    with sync_playwright() as p:
        setup = p.chromium.launch_persistent_context(str(profile), viewport=VIEW)
        import_testnet(setup.pages[0], words, password)
        setup.close()

        t0 = time.time()
        wallet = p.chromium.launch_persistent_context(str(profile), viewport=VIEW, record_video_dir=str(video_dir / "wallet"),
                                                      record_video_size=VIEW)
        pg = wallet.pages[0]
        pg.goto(WALLET, wait_until="networkidle", timeout=60000)
        if not testnet_shown(pg, 45):
            raise RuntimeError("Keeper does not show the TESTNET badge")
        no_fiat(pg)
        browser = p.chromium.launch()
        offsets = {"wallet": 0.0, "pay": time.time() - t0}
        pay = browser.new_context(viewport=VIEW, record_video_dir=str(video_dir / "pay"), record_video_size=VIEW)
        pay.add_init_script(HOOK)
        dp = pay.new_page()
        offsets["lens"] = time.time() - t0
        pv = browser.new_context(viewport=VIEW, record_video_dir=str(video_dir / "lens"), record_video_size=VIEW).new_page()
        for i in range(args.runs):
            results.append(pay_once(pg, dp, pv, args.base, password, first=i == 0))
            print(f"ton-connect-web: PAID in {results[-1]['seconds']} s · {results[-1]['explorer']}")
        for context in (wallet, pay, pv.context):  # closing each context finishes its video file
            context.close()
        browser.close()
    return results, offsets


if __name__ == "__main__":
    publish = lambda results: ww.write_block(START, END, block(results), after="<!-- gram-wallet-web:end -->")  # noqa: E731
    sys.exit(ww.run("ton-connect-web", "jb2", 3, measure, publish))
