"""Shared parts of the browser-wallet measurements (scripts/gram-wallet-web.py, scripts/ton-connect-web.py).

Each measuring script drives one wallet; this module opens the charge on the Lunas browser preview, checks the PAID record
against the server and TON Center testnet, writes the script's block in docs/measured.md, stacks the recordings into one
MP4 and runs the whole thing with a throwaway profile, a random password and redacted errors."""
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
from typing import Callable

ROOT = Path(__file__).resolve().parent.parent
TONCENTER = "https://testnet.toncenter.com/api/v3/transactions?hash="
VIEW = {"width": 420, "height": 860}
PAID_WAIT_MS = 180_000
UA = {"User-Agent": "lunas-measure/1.0"}  # TON Center answers 403 to urllib's default agent
TABLE = ["| # | Result | Seconds | Transaction | Code |", "|---|---|---|---|---|"]


def read_secret(key: str) -> str:
    for line in (ROOT / "state" / "secrets.env").read_text().splitlines():
        if line.startswith(key + "="):
            return line.split("=", 1)[1].strip().strip("'\"")
    raise SystemExit(f"wallet-web: {key} missing in state/secrets.env")


def redact(text: str, words: list[str]) -> str:
    """Drops every line that quotes a fill() argument or a word of the phrase, so no secret reaches the terminal."""
    keep = [ln for ln in text.splitlines() if "fill(" not in ln and not any(re.search(rf"\b{re.escape(w)}\b", ln) for w in words)]
    return "\n".join(keep[:12])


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


def open_charge(pv, base: str) -> tuple[str, dict]:
    """Browser preview: back to READY (autopay off), two taps to an armed charge; returns the shop id and the testnet charge."""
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
    return shop, charge


def settle(pv, base: str, shop: str, charge: dict, sent_at: float) -> dict:
    """Waits for PAID on the lens, then checks the server record and the transaction on chain; returns the result row."""
    pv.wait_for_selector("#lens[data-screen=PAID]", timeout=PAID_WAIT_MS)
    seconds = round(time.time() - sent_at, 1)
    pv.wait_for_timeout(4000)
    paid = public(base, shop)["paid"]
    if not paid or paid["code"] != charge["code"]:
        raise RuntimeError("server has no PAID record for this charge")
    tx = chain_tx(paid["hash"])
    if tx["comment"] != charge["code"] or tx["to"] != charge["address"]:
        raise RuntimeError("transaction on chain does not match the charge")
    return {"code": charge["code"], "amountNano": charge["amountNano"], "seconds": seconds, "hash": paid["hash"],
            "explorer": paid["explorerUrl"], "from": tx["from"], "at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")}


def rows(results: list[dict]) -> list[str]:
    return TABLE + [f"| {i} | PAID | {r['seconds']} | [{r['hash'][:10]}…]({r['explorer']}) | `{r['code']}` |"
                    for i, r in enumerate(results, 1)]


def write_block(start: str, end: str, new: str, after: str | None = None) -> None:
    """Replaces the block between start and end in docs/measured.md, or inserts it after `after` (else at the end)."""
    path = ROOT / "docs" / "measured.md"
    text = path.read_text()
    if start in text:
        text = re.sub(re.escape(start) + r".*?" + re.escape(end), lambda _: new, text, flags=re.S)
    elif after and after + "\n" in text:
        text = text.replace(after + "\n", after + "\n\n" + new + "\n", 1)
    else:
        text = text.rstrip("\n") + "\n\n" + new + "\n"
    path.write_text(text)


def stack(video_dir: Path, offsets: dict[str, float], out: Path) -> None:
    """Side by side, left to right in `offsets` order; each recording is padded at the start by its offset in seconds."""
    names = list(offsets)
    pads = [f"[{i}:v]tpad=start_duration={offsets[n]:.2f}:start_mode=clone[v{i}]" for i, n in enumerate(names)]
    graph = ";".join(pads) + ";" + "".join(f"[v{i}]" for i in range(len(names))) + f"hstack=inputs={len(names)}:shortest=1,format=yuv420p[v]"
    cmd = ["nice", "ffmpeg", "-loglevel", "error", "-y"]
    for n in names:
        cmd += ["-i", str(next((video_dir / n).glob("*.webm")))]
    subprocess.run(cmd + ["-filter_complex", graph, "-map", "[v]", "-c:v", "libx264", "-crf", "23", "-r", "25", str(out)], check=True)


Measure = Callable[[argparse.Namespace, list[str], str, Path, Path], tuple[list[dict], dict[str, float]]]


def run(name: str, out_default: str, runs_default: int, measure: Measure, publish: Callable[[list[dict]], None]) -> int:
    """Parses --runs/--out/--base, gives `measure` the phrase, a random password, a profile and a video folder (both deleted
    afterwards), then writes the block (`publish`), the stacked MP4 and the run log. Errors are printed redacted."""
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=runs_default)
    ap.add_argument("--out", default=str(ROOT / "dalaman" / out_default))
    ap.add_argument("--base", default="https://lunas.sasateguh.com")
    args = ap.parse_args()
    args.base = args.base.rstrip("/")
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    words = read_secret("DEMO_CUSTOMER_MNEMONIC").split()
    password = "Lw!7#" + secrets.token_urlsafe(16) + "Zq$3"
    profile = Path(tempfile.mkdtemp(prefix=f"lunas-{name}-"))
    video_dir = Path(tempfile.mkdtemp(prefix=f"lunas-{name}-video-"))
    try:
        results, offsets = measure(args, words, password, profile, video_dir)
        publish(results)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M")
        mp4 = out / f"{name}-{stamp}.mp4"
        stack(video_dir, offsets, mp4)
        (out / f"{name}-{stamp}.json").write_text(json.dumps(results, indent=1))
        print(f"{name}: {len(results)} PAID → docs/measured.md · video {mp4}")
        return 0
    except Exception as e:  # noqa: BLE001 — print a redacted reason, never a raw Playwright call log
        print(f"{name}: FAILED " + type(e).__name__ + ": " + redact(str(e), words), file=sys.stderr)
        return 1
    finally:
        shutil.rmtree(profile, ignore_errors=True)
        shutil.rmtree(video_dir, ignore_errors=True)
