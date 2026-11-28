#!/usr/bin/env python3
"""Pays a Lunas charge from Gram Wallet web (wallet.ton.org) in testnet mode and records it (PRAHANTAR J1, ADR-0026).

What it does, in one browser run:
  1. setup (not recorded): imports the demo customer wallet into a throwaway profile, switches Gram Wallet to Testnet
     (Settings, version label x5, Developer Options), imports it again on testnet;
  2. recorded: left = Gram Wallet, right = the Lunas browser preview of the lens. The preview opens a charge, the customer
     types the shop address, the amount and the 4-character code as the comment in Gram Wallet's Send screen, confirms
     with the profile password, and the lens shows PAID;
  3. writes the `gram-wallet-web` block in docs/measured.md and a side-by-side MP4 (ffmpeg) to the output folder.

Gram Wallet web has no TON Connect entry (no QR scanner in the web build, links open as tabs), so this is a plain
transfer with the code as comment, not TON Connect. Mainnet is never used: the run stops unless the wallet shows
"Testnet Version". The mnemonic is read from state/secrets.env inside this process, never printed or passed in argv;
the profile and its random password are deleted at the end. Error text is redacted before it is printed.

Usage: python3 scripts/gram-wallet-web.py [--runs N] [--out dalaman/j1] [--base https://lunas.sasateguh.com]
Run it through ~/ops/autopilot/bin/ujian-pelayar.sh. Each run sends one real testnet transfer (test GRAM only)."""
import re
import sys
import time

from playwright.sync_api import sync_playwright

import wallet_web as ww

WALLET = "https://wallet.ton.org/"
VIEW = ww.VIEW
START, END = "<!-- gram-wallet-web:start", "<!-- gram-wallet-web:end -->"
SCROLL_ALL = r"""() => { for (const e of document.querySelectorAll('*')) {
  if (e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; } }"""
FILLED = "() => [...document.querySelectorAll('input[id^=import-mnemonic-]')].filter(i => i.value && i.offsetParent).length"


def visible(pg, selector: str):
    return pg.locator(selector).locator("visible=true")


def button(pg, name):
    return pg.get_by_role("button", name=name).locator("visible=true")


def import_phrase(pg, words: list[str], password: str) -> None:
    button(pg, "Import Existing Wallet").first.click()
    pg.wait_for_timeout(1500)
    button(pg, re.compile("Secret Words")).first.click()
    pg.wait_for_timeout(1500)
    for _ in range(14):
        if visible(pg, "#import-mnemonic-0").count() and pg.evaluate(FILLED) == 0:
            visible(pg, "#import-mnemonic-0").first.fill(" ".join(words))
            pg.wait_for_timeout(800)
            if pg.evaluate(FILLED) < len(words):
                for i, w in enumerate(words):
                    visible(pg, f"#import-mnemonic-{i}").first.fill(w)
            button(pg, "Continue").first.click()
        elif button(pg, "Use Password").count():
            button(pg, "Use Password").first.click()
        elif visible(pg, "#second-password").count():
            visible(pg, "#first-password").first.fill(password)
            visible(pg, "#second-password").first.fill(password)
            button(pg, "Continue").first.click()
        elif pg.get_by_text("Insecure Password").count():
            button(pg, "Continue").first.click()
        elif visible(pg, "input[type=password]").count():
            visible(pg, "input[type=password]").first.fill(password)
            button(pg, "Confirm").first.click()
        elif button(pg, "Open Wallet").count():
            button(pg, "Open Wallet").first.click()
            pg.wait_for_timeout(4000)
            return
        elif pg.get_by_label("Settings").count() and not visible(pg, "input").count():
            return
        pg.wait_for_timeout(3000)
    raise RuntimeError("Gram Wallet import did not finish")


def switch_to_testnet(pg) -> None:
    pg.get_by_label("Settings").first.click()
    pg.wait_for_timeout(2000)
    pg.evaluate(SCROLL_ALL)
    pg.wait_for_timeout(800)
    version = pg.get_by_text(re.compile(r"^Gram Wallet \d+\.\d+")).first
    for _ in range(6):
        version.dispatch_event("click")
        pg.wait_for_timeout(300)
    button(pg, "Mainnet").first.click()
    pg.wait_for_timeout(1000)
    pg.get_by_text("Testnet", exact=True).first.click()
    pg.wait_for_timeout(4000)


def pay_once(pg, pv, base: str, password: str) -> dict:
    shop, charge = ww.open_charge(pv, base)
    amount = f"{int(charge['amountNano']) / 1e9:.9f}".rstrip("0").rstrip(".")
    if not pg.get_by_text("Testnet Version").count():
        raise RuntimeError("Gram Wallet is not in testnet mode")
    button(pg, re.compile(r"^Send$")).first.click()
    pg.wait_for_timeout(1500)
    pg.get_by_placeholder("Wallet address or domain").press_sequentially(charge["address"], delay=15)
    pg.wait_for_timeout(600)
    pg.get_by_label("Amount").first.press_sequentially(amount, delay=80)
    pg.wait_for_timeout(500)
    visible(pg, "textarea").first.press_sequentially(charge["code"], delay=120)
    pg.wait_for_timeout(1000)
    pg.get_by_role("button", name=re.compile(r"^Send GRAM$")).click()
    pg.wait_for_timeout(2500)
    # Gram Wallet asks for the password after Confirm unless it is still unlocked from a recent send; the transfer counts
    # as sent at the last action that releases it (password Enter, or Confirm when no password is asked).
    sent_at, done = None, False
    for _ in range(12):
        pwd = visible(pg, "input[type=password]")
        if pwd.count():
            pwd.first.press_sequentially(password, delay=20)
            pg.wait_for_timeout(400)
            sent_at = time.time()
            pg.keyboard.press("Enter")
            done = True
            break
        if pg.get_by_text("Sent", exact=True).locator("visible=true").count() and sent_at is not None:
            done = True
            break
        confirm = pg.get_by_role("button", name="Confirm", exact=True).locator("visible=true")
        if confirm.count():
            pg.wait_for_timeout(800)
            try:
                confirm.last.click(timeout=4000)
            except Exception:  # an animating sheet can cover the button for a moment
                confirm.last.dispatch_event("click")
            sent_at = time.time()
        pg.wait_for_timeout(1500)
    if not done:
        raise RuntimeError("Gram Wallet did not send (no password prompt, no Sent sheet)")
    result = ww.settle(pv, base, shop, charge, sent_at)
    button(pg, "Close").first.click()
    pg.wait_for_timeout(1500)
    return result


def block(results: list[dict]) -> str:
    return "\n".join([
        f"{START} (generated by scripts/gram-wallet-web.py; do not edit by hand) -->",
        "## Gram Wallet itself (web, testnet mode)",
        "",
        f"Measured {results[0]['at']} · signer `gram-wallet-web` (Gram Wallet web at wallet.ton.org, Testnet mode, holding the"
        f" demo customer wallet `{results[0]['from']}`). Paid from Gram Wallet's Send screen: shop address, amount and the"
        " code typed as the comment. Not TON Connect: the web build has no TON Connect entry (ADR-0026).",
        "Time = from the moment the transfer is sent in Gram Wallet (password entered, or Confirm while the wallet is still"
        " unlocked from the previous send) to PAID on the Lunas browser preview of the lens. These times hold when the TON Center testnet index is current (see Index lag below).",
        "",
        *ww.rows(results),
        END,
    ])


def measure(args, words: list[str], password: str, profile, video_dir) -> tuple[list[dict], dict[str, float]]:
    results: list[dict] = []
    with sync_playwright() as p:
        setup = p.chromium.launch_persistent_context(str(profile), viewport=VIEW)
        pg = setup.pages[0]
        pg.goto(WALLET, wait_until="networkidle", timeout=60000)
        pg.wait_for_timeout(3000)
        import_phrase(pg, words, password)
        switch_to_testnet(pg)
        import_phrase(pg, words, password)
        setup.close()

        t_wallet = time.time()
        wallet = p.chromium.launch_persistent_context(str(profile), viewport=VIEW, record_video_dir=str(video_dir / "wallet"),
                                                      record_video_size=VIEW)
        pg = wallet.pages[0]
        pg.goto(WALLET, wait_until="networkidle", timeout=60000)
        browser = p.chromium.launch()
        offsets = {"wallet": 0.0, "lens": time.time() - t_wallet}
        lens = browser.new_context(viewport=VIEW, record_video_dir=str(video_dir / "lens"), record_video_size=VIEW)
        pv = lens.new_page()
        for _ in range(args.runs):
            results.append(pay_once(pg, pv, args.base, password))
            print(f"gram-wallet-web: PAID in {results[-1]['seconds']} s · {results[-1]['explorer']}")
        wallet.close()
        lens.close()
        browser.close()
    return results, offsets


if __name__ == "__main__":
    sys.exit(ww.run("gram-wallet-web", "j1", 1, measure, lambda results: ww.write_block(START, END, block(results))))
