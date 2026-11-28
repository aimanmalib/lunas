#!/usr/bin/env python3
"""Render the raster brand files the landing ships (apps/web/public): favicon-32.png, icon-180.png (TON Connect manifest
icon, apple-touch-icon) and og.png (1200 x 630 link preview). Host tool, run by hand after the mark changes:
`python3 brand/render.py`. `python3 brand/render.py --logo 512 <out.png>` writes only an opaque square logo (submission forms
that ask for an image). Pillow + DejaVu fonts. Colours = docs/DESIGN.md tokens. Words = locales/en.json."""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "apps/web/public"
INK, TILE, PAPER, MUTED, AMBER, LENS = "#0E0F0C", "#17181B", "#F4F1EA", "#9A9890", "#F2B33D", "#3CFA44"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans{}.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono{}.ttf"
words = json.loads((ROOT / "locales/en.json").read_text())


def mark(size: int) -> Image.Image:
    """brand/logo.svg drawn at 8x then reduced, so edges stay smooth without an SVG renderer."""
    s = size * 8 / 64
    img = Image.new("RGBA", (size * 8, size * 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, 64 * s - 1, 64 * s - 1], radius=14 * s, fill=TILE)
    d.rounded_rectangle([10 * s, 18 * s, 54 * s, 46 * s], radius=8 * s, outline=PAPER, width=round(3 * s))
    pts = [(22 * s, 32.5 * s), (29 * s, 39.5 * s), (42 * s, 25.5 * s)]
    d.line(pts, fill=AMBER, width=round(5 * s), joint="curve")
    for x, y in (pts[0], pts[-1]):
        r = 2.5 * s
        d.ellipse([x - r, y - r, x + r, y + r], fill=AMBER)
    return img.resize((size, size), Image.LANCZOS)


def og() -> Image.Image:
    w, h = 1200, 630
    img = Image.new("RGB", (w, h), INK)
    d = ImageDraw.Draw(img)
    img.paste(mark(96), (80, 80), mark(96))
    d.text((200, 98), words["app.name"], font=ImageFont.truetype(FONT.format("-Bold"), 56), fill=PAPER)
    tag = ImageFont.truetype(FONT.format(""), 36)
    y = 250
    for line in words["app.tagline"].split(". "):
        d.text((80, y), line.rstrip(".") + ".", font=tag, fill=PAPER)
        y += 52
    d.text((80, 520), words["web.og_note"], font=ImageFont.truetype(FONT.format(""), 26), fill=MUTED)
    # The lens: what the merchant sees, green on black, framed PAID.
    lx, ly, lw, lh = 800, 230, 320, 180
    d.rounded_rectangle([lx, ly, lx + lw, ly + lh], radius=18, fill="#000000", outline="#2A2C30", width=2)
    mono = ImageFont.truetype(MONO.format("-Bold"), 64)
    tw = d.textlength("PAID", font=mono)
    d.rectangle([lx + (lw - tw) / 2 - 22, ly + 38, lx + (lw + tw) / 2 + 22, ly + 124], outline=LENS, width=3)
    d.text((lx + (lw - tw) / 2, ly + 46), "PAID", font=mono, fill=LENS)
    return img


def logo(size: int) -> Image.Image:
    """The mark on an opaque square in the tile colour, so a form that crops to a circle or drops alpha still shows it."""
    img = Image.new("RGB", (size, size), TILE)
    m = mark(size)
    img.paste(m, (0, 0), m)
    return img


if __name__ == "__main__":
    import sys

    if sys.argv[1:2] == ["--logo"]:
        size, dest = int(sys.argv[2]), Path(sys.argv[3])
        logo(size).save(dest, optimize=True)
        print("rendered", dest.name, f"{size}x{size}")
        sys.exit(0)
    OUT.mkdir(parents=True, exist_ok=True)
    mark(32).save(OUT / "favicon-32.png", optimize=True)
    mark(180).save(OUT / "icon-180.png", optimize=True)
    og().save(OUT / "og.png", optimize=True)
    (OUT / "favicon.svg").write_text((ROOT / "brand/logo.svg").read_text())
    print("rendered", *(p.name for p in sorted(OUT.glob("*.png"))))
