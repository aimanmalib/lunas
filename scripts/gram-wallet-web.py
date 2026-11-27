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
import argparse
import json
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
WALLET = "https://wallet.ton.org/"
TONCENTER = "https://testnet.toncenter.com/api/v3/transactions?hash="
VIEW = {"width": 420, "height": 860}
PAID_WAIT_MS = 180_000
UA = {"User-Agent": "lunas-measure/1.0"}  # TON Center answers 403 to urllib's default agent
START, END = "<!-- gram-wallet-web:start", "<!-- gram-wallet-web:end -->"
SCROLL_ALL = r"""() => { for (const e of document.querySelectorAll('*')) {
  if (e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; } }"""
FILLED = "() => [...document.querySelectorAll('input[id^=import-mnemonic-]')].filter(i => i.value && i.offsetParent).length"


def read_secret(key: str) -> str:
    for line in (ROOT / "state" / "secrets.env").read_text().splitlines():
        if line.startswith(key + "="):
            return line.split("=", 1)[1].strip().strip("'\"")
    raise SystemExit(f"gram-wallet-web: {key} missing in state/secrets.env")


def redact(text: str, words: list[str]) -> str:
    """Drops every line that quotes a fill() argument or a word of the phrase, so no secret reaches the terminal."""
    keep = [ln for ln in text.splitlines() if "fill(" not in ln and not any(re.search(rf"\b{re.escape(w)}\b", ln) for w in words)]
    return "\n".join(keep[:12])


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


def public(base: str, shop: str) -> dict:
    with urllib.request.urlopen(urllib.request.Request(f"{base}/api/shops/{shop}/public", headers=UA), timeout=15) as r:
        return json.load(r)


def chain_tx(tx_hash: str) -> dict:
    """Source, destination and comment of the transaction as TON Center testnet reports it."""
    for _ in range(5):
        with urllib.request.urlopen(urllib.request.Request(TONCENTER + tx_hash, headers=UA), timeout=20) as r:
            d = json.load(r)
        if d.get("transactions"):
            t, book = d["transactions"][0], d.get("address_book", {})
            msg = t["in_msg"]
            name = lambda raw: book.get(raw, {}).get("user_friendly", raw)  # noqa: E731
            return {"from": name(msg.get("source")), "to": name(t["account"]),
                    "comment": ((msg.get("message_content") or {}).get("decoded") or {}).get("comment")}
        time.sleep(2)
    raise RuntimeError("transaction not found on TON Center testnet")


def pay_once(pg, pv, base: str, password: str) -> dict:
    if "/preview/" not in pv.url:
        pv.goto(base + "/preview/", wait_until="load")
    pv.wait_for_selector("#lens[data-screen]", timeout=15000)
    if pv.get_attribute("#lens", "data-screen") == "PAID":  # previous run: "tap: next" returns to READY
        pv.click("[data-input=tap]")
    pv.wait_for_selector("#lens[data-screen=READY]", timeout=15000)
    if pv.is_checked("#autopay"):
        pv.click("label[for=autopay]")
    pv.wait_for_timeout(1500)
    pv.click("[data-input=tap]")
    pv.wait_for_selector("#lens[data-screen=PICK]")
    pv.wait_for_timeout(1200)
    pv.click("[data-input=tap]")
    pv.wait_for_selector("#lens[data-screen=WAITING]", timeout=10000)
    shop = re.search(r"/preview/([A-Za-z0-9_-]+)", pv.url).group(1)
    charge = public(base, shop)["charge"]
    if charge["network"] != "testnet":
        raise RuntimeError("charge is not on testnet")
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
    pv.wait_for_selector("#lens[data-screen=PAID]", timeout=PAID_WAIT_MS)
    seconds = round(time.time() - sent_at, 1)
    pv.wait_for_timeout(4000)
    paid = public(base, shop)["paid"]
    if not paid or paid["code"] != charge["code"]:
        raise RuntimeError("server has no PAID record for this charge")
    tx = chain_tx(paid["hash"])
    if tx["comment"] != charge["code"] or tx["to"] != charge["address"]:
        raise RuntimeError("transaction on chain does not match the charge")
    button(pg, "Close").first.click()
    pg.wait_for_timeout(1500)
    return {"code": charge["code"], "amountNano": charge["amountNano"], "seconds": seconds, "hash": paid["hash"],
            "explorer": paid["explorerUrl"], "from": tx["from"], "at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")}


def block(results: list[dict]) -> str:
    rows = [f"| {i} | PAID | {r['seconds']} | [{r['hash'][:10]}…]({r['explorer']}) | `{r['code']}` |" for i, r in enumerate(results, 1)]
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
        "| # | Result | Seconds | Transaction | Code |",
        "|---|---|---|---|---|",
        *rows,
        END,
    ])


def write_block(results: list[dict]) -> None:
    path = ROOT / "docs" / "measured.md"
    text = path.read_text()
    new = block(results)
    if START in text:
        text = re.sub(re.escape(START) + r".*?" + re.escape(END), lambda _: new, text, flags=re.S)
    else:
        text = text.rstrip("\n") + "\n\n" + new + "\n"
    path.write_text(text)


def side_by_side(video_dir: Path, offset_s: float, out: Path) -> None:
    left, right = next((video_dir / "wallet").glob("*.webm")), next((video_dir / "lens").glob("*.webm"))
    graph = f"[1:v]tpad=start_duration={offset_s:.2f}:start_mode=clone[r];[0:v][r]hstack=inputs=2:shortest=1,format=yuv420p[v]"
    subprocess.run(["nice", "ffmpeg", "-loglevel", "error", "-y", "-i", str(left), "-i", str(right), "-filter_complex", graph,
                    "-map", "[v]", "-c:v", "libx264", "-crf", "23", "-r", "25", str(out)], check=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=1)
    ap.add_argument("--out", default=str(ROOT / "dalaman" / "j1"))
    ap.add_argument("--base", default="https://lunas.sasateguh.com")
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    words = read_secret("DEMO_CUSTOMER_MNEMONIC").split()
    password = "Lw!7#" + secrets.token_urlsafe(16) + "Zq$3"
    profile = Path(tempfile.mkdtemp(prefix="lunas-gw-"))
    video_dir = Path(tempfile.mkdtemp(prefix="lunas-gw-video-"))
    results: list[dict] = []
    try:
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
            t_lens = time.time()
            lens = browser.new_context(viewport=VIEW, record_video_dir=str(video_dir / "lens"), record_video_size=VIEW)
            pv = lens.new_page()
            for _ in range(args.runs):
                results.append(pay_once(pg, pv, args.base.rstrip("/"), password))
                print(f"gram-wallet-web: PAID in {results[-1]['seconds']} s · {results[-1]['explorer']}")
            wallet.close()
            lens.close()
            browser.close()
        write_block(results)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M")
        mp4 = out / f"gram-wallet-web-{stamp}.mp4"
        side_by_side(video_dir, t_lens - t_wallet, mp4)
        (out / f"gram-wallet-web-{stamp}.json").write_text(json.dumps(results, indent=1))
        print(f"gram-wallet-web: {len(results)} PAID → docs/measured.md · video {mp4.relative_to(ROOT) if mp4.is_relative_to(ROOT) else mp4}")
        return 0
    except Exception as e:  # noqa: BLE001 — print a redacted reason, never a raw Playwright call log
        print("gram-wallet-web: FAILED " + type(e).__name__ + ": " + redact(str(e), words), file=sys.stderr)
        return 1
    finally:
        shutil.rmtree(profile, ignore_errors=True)
        shutil.rmtree(video_dir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
