#!/usr/bin/env python3
"""Voice end to end in the browser preview (ADR-0046), written to the `voice-preview` block of docs/measured.md.

Chromium's fake microphone plays a recorded amount (a WAV: the clip with silence around it, so the pause rule ends the
recording), the preview's "Say amount" button starts listening, the lens goes LISTEN → CONFIRM with the amount the server
heard, one tap opens the charge, "Simulate a customer (testnet)" pays it with a real TON testnet transfer, and the lens shows
PAID. Every run uses a fresh demo shop. With --frames DIR the lens canvas is saved about 8 times a second (for the video).

With --block voice-order and an order clip ("two teh tarik", ADR-0048) the run also records what the lens named on CONFIRM.

Usage: python3 scripts/voice-preview.py <clips folder with manifest.json> [--runs 3] [--base https://lunas.sasateguh.com]
         [--frames DIR] [--phrase "five cents"] [--voice NAME] [--block voice-preview|voice-order] [--no-write]
Each run sends one real testnet transfer from the demo customer wallet (test GRAM only)."""
import argparse
import base64
import json
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
MEASURED = ROOT / "docs" / "measured.md"
BLOCKS = {
    "voice-preview": "## Voice end to end in the browser preview",
    "voice-order": "## Voice order by item name, end to end in the browser preview",
}
VIEW = {"width": 1280, "height": 900}


def padded_wav(pcm: Path, out: Path) -> None:
    """Raw 16 kHz PCM → WAV with 0.6 s of silence before and 2.5 s after (the fake microphone loops the file)."""
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", "16000", "-ac", "1", "-i", str(pcm),
                    "-af", "adelay=600|600,apad=pad_dur=2.5", "-ar", "48000", "-ac", "1", str(out)], check=True)


def screen(pg) -> str:
    return pg.get_attribute("#lens", "data-screen") or ""


def wait_screen(pg, name: str, seconds: float) -> float:
    end = time.time() + seconds
    while time.time() < end:
        if screen(pg) == name:
            return time.time()
        pg.wait_for_timeout(50)
    raise RuntimeError(f"lens never showed {name} (last {screen(pg)})")


def one_run(p, base: str, wav: Path, frames: Path | None, n: int) -> dict:
    browser = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
                                      f"--use-file-for-fake-audio-capture={wav}", "--autoplay-policy=no-user-gesture-required"])
    ctx = browser.new_context(viewport=VIEW, permissions=["microphone"])
    pg = ctx.new_page()
    pg.goto(f"{base}/preview/", wait_until="load")
    wait_screen(pg, "READY", 30)
    if pg.is_checked("#autopay"):
        pg.click("label[for=autopay]")
    saved, stop = [], {"v": False}

    def grab() -> None:
        if not frames:
            return
        url = pg.evaluate("document.getElementById('lens').toDataURL('image/png')")
        f = frames / f"run{n}-{len(saved):04d}.png"
        f.write_bytes(base64.b64decode(url.split(",", 1)[1]))
        saved.append({"t": round(time.time() - t0, 3), "f": f.name, "screen": screen(pg)})

    t0 = time.time()
    pg.wait_for_timeout(800)
    said = time.time()
    pg.click("[data-say]")
    wait_screen(pg, "LISTEN", 5)
    end = time.time() + 25
    while screen(pg) == "LISTEN" and time.time() < end:
        grab()
        pg.wait_for_timeout(120)
    if screen(pg) != "CONFIRM":
        raise RuntimeError(f"no amount heard (lens {screen(pg)}: {pg.get_attribute('#lens', 'aria-label')})")
    heard_at = time.time()
    label = pg.get_attribute("#lens", "aria-label") or ""
    amount = re.search(r"Charge ([0-9.]+) test GRAM", label)
    named = re.search(r"\b(\d+ x [^.]+|Kopi O|Teh tarik|Roti bakar)\.", label)
    for _ in range(8):
        grab()
        pg.wait_for_timeout(120)
    pg.click("[data-input=tap]")
    wait_screen(pg, "WAITING", 15)
    pg.get_by_role("button", name=re.compile("Simulate a customer")).first.click()
    end = time.time() + 180
    while screen(pg) != "PAID" and time.time() < end:
        grab()
        pg.wait_for_timeout(150)
    if screen(pg) != "PAID":
        raise RuntimeError("never PAID")
    for _ in range(12):
        grab()
        pg.wait_for_timeout(120)
    prefs = json.loads(pg.evaluate("localStorage.getItem(['lunas', 'prefs', 'v1'].join('.'))") or "{}")
    req = urllib.request.Request(f"{base}/api/state", headers={"authorization": f"Bearer {prefs.get('deviceToken', '')}",
                                                               "user-agent": "lunas-voice-preview/1.0"})
    with urllib.request.urlopen(req, timeout=20) as r:
        last = json.loads(r.read()).get("lastPaid") or {}
    ctx.close()
    browser.close()
    return {"n": n, "amount": amount.group(1) if amount else "?", "named": named.group(1) if named else "", "heard_s": round(heard_at - said, 1),
            "tx": last.get("hash") or "", "frames": saved}


def block(results: list[dict], phrase: str, voice: str, name: str) -> str:
    at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    order = name == "voice-order"
    rows = [f"| {r['n']} | {r['amount']} test GRAM | " + (f"{r['named'] or '–'} | " if order else "") + f"{r['heard_s']} | PAID | "
            + (f"[{r['tx'][:10]}…](https://testnet.tonviewer.com/transaction/{r['tx']})" if r["tx"] else "–") + " |" for r in results]
    return "\n".join([
        f"<!-- {name}:start (generated by scripts/voice-preview.py; do not edit by hand) -->",
        BLOCKS[name],
        "",
        f"Measured {at} · the hosted browser preview in Chromium, whose fake microphone played a text-to-speech clip of"
        f" \"{phrase}\" ({voice}) with silence around it. \"Say amount\" started listening, the pause rule ended the recording, the"
        " server read the "
        + ("order from the demo menu (H5b path), the lens showed `CONFIRM` with the item named under the amount" if order
           else "amount (H5 path), the lens showed `CONFIRM`") + ", one tap opened the charge and \"Simulate a customer"
        " (testnet)\" paid it. Heard = from pressing Say amount to `CONFIRM` (includes the clip, the pause and speech to text).",
        "",
        "| # | Amount on the lens | Named on the lens | Heard (s) | Result | Transaction |" if order
        else "| # | Amount on the lens | Heard (s) | Result | Transaction |",
        "|---|---|---|---|---|---|" if order else "|---|---|---|---|---|",
        *rows,
        f"<!-- {name}:end -->",
    ])


def write_block(new: str, name: str) -> None:
    doc = MEASURED.read_text()
    pat = re.compile(re.escape(f"<!-- {name}:start") + r"[\s\S]*?" + re.escape(f"<!-- {name}:end -->"))
    doc = pat.sub(lambda _m: new, doc) if pat.search(doc) else doc.rstrip() + "\n\n" + new + "\n"
    MEASURED.write_text(doc)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("clips")
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--base", default="https://lunas.sasateguh.com")
    ap.add_argument("--frames")
    ap.add_argument("--phrase", default="five cents")
    ap.add_argument("--voice")
    ap.add_argument("--block", default="voice-preview", choices=sorted(BLOCKS))
    ap.add_argument("--no-write", action="store_true")
    a = ap.parse_args()
    clips = json.loads((Path(a.clips) / "manifest.json").read_text())
    clip = next(c for c in clips if c["phrase"] == a.phrase and (a.voice is None or c["voice_name"] == a.voice))
    frames = Path(a.frames) if a.frames else None
    if frames:
        frames.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "say.wav"
        padded_wav(Path(a.clips) / clip["file_pcm"], wav)
        results = []
        with sync_playwright() as p:
            for i in range(a.runs):
                results.append(one_run(p, a.base, wav, frames, i + 1))
                print(f"voice-preview: {results[-1]['amount']} heard in {results[-1]['heard_s']} s, PAID {results[-1]['tx'][:12]}", flush=True)
    if frames:
        (frames / "frames.json").write_text(json.dumps([f for r in results for f in r["frames"]], indent=1))
    if not a.no_write:
        write_block(block(results, clip["phrase"], clip["voice_name"], a.block), a.block)
        print(f"wrote the {a.block} block of docs/measured.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
