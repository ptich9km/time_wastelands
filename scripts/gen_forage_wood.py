#!/usr/bin/env python3
"""Generate a 64x64 battlefield forage prop for a wood bundle.

The prop matches the art doc 48 chunky style and lives in
client/assets/forage/wood.png. Drawn at 4x and downsampled with Lanczos.
"""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "client" / "assets" / "forage" / "wood.png"
S = 4
SIZE = 64 * S
OUTLINE = (24, 16, 12, 255)


def scaled(pts):
    return [(x * S, y * S) for x, y in pts]


def main() -> None:
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    def rect(x0, y0, x1, y1, fill, radius=4):
        d.rounded_rectangle(
            (x0 * S, y0 * S, x1 * S, y1 * S),
            radius=radius * S,
            fill=fill,
            outline=OUTLINE,
            width=3 * S,
        )

    def ell(cx, cy, rx, ry, fill, outline=OUTLINE, width=3):
        d.ellipse(
            ((cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S),
            fill=fill,
            outline=outline,
            width=width * S,
        )

    # Ground shadow under the bundle.
    ell(32, 52, 23, 5, (8, 6, 5, 110), outline=(0, 0, 0, 0), width=0)
    # Three thick logs stacked in a bundle (two on the bottom, one on top).
    logs = [
        (9, 33, 52, 46, (112, 68, 38, 255)),
        (13, 22, 55, 35, (126, 78, 44, 255)),
        (8, 12, 50, 25, (142, 90, 50, 255)),
    ]
    for x0, y0, x1, y1, fill in logs:
        rect(x0, y0, x1, y1, fill, radius=5)
        # lighter top facet and cut end rings
        d.line(scaled([(x0 + 4, y0 + 4), (x1 - 6, y0 + 4)]), fill=(190, 136, 82, 255), width=2 * S)
        ell(x0 + 4, (y0 + y1) / 2, 4.2, 4.2, (202, 160, 104, 255))
        ell(x0 + 4, (y0 + y1) / 2, 1.8, 1.8, (122, 78, 44, 255), width=2)
    # Rope binding around the middle.
    rect(26, 10, 32, 49, (196, 168, 102, 255), radius=2)
    d.line(scaled([(27, 13), (31, 46)]), fill=(118, 94, 54, 255), width=2 * S)
    d.line(scaled([(30, 13), (27, 46)]), fill=(232, 206, 140, 255), width=S)
    # A couple of stubby twigs / bark chips.
    d.line(scaled([(12, 18), (7, 13)]), fill=OUTLINE, width=4 * S)
    d.line(scaled([(12, 18), (7, 13)]), fill=(120, 76, 42, 255), width=2 * S)
    d.line(scaled([(53, 42), (58, 47)]), fill=OUTLINE, width=4 * S)
    d.line(scaled([(53, 42), (58, 47)]), fill=(120, 76, 42, 255), width=2 * S)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.resize((64, 64), Image.Resampling.LANCZOS).save(OUT)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
