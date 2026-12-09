#!/usr/bin/env python3
"""Crop the 13 location backdrops to the 2048x820 battle-frame contract.

`art_extraction/38-missing-location-backdrops.md` asks for wide 2.5:1 frames, but
the model returned 2048x2048 squares with the horizon in the upper band and a
generator watermark in the bottom-right corner. The playable band is the top
2.5:1 slice: horizon at ~15% of the frame, ground below, and the watermark sits
far below the crop. Nothing is rescaled, only cropped, so the art stays 1:1.

The nine mine families are shared: 33 mine locations point at them through
`LOCATION_BACKDROP_FAMILY` in `client/js/battle/backgrounds.js`, so the repo
carries 13 images instead of 33 copies (~2.4 MB each).

Usage:
    py -3 scripts/cut-location-backdrops.py
    py -3 scripts/cut-location-backdrops.py --preview %TEMP%/backdrops.png
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "import"
OUT = ROOT / "client" / "assets" / "battle-bg"

WIDTH, HEIGHT = 2048, 820
# Vertical offset of the crop inside the square source. 0 keeps the horizon,
# which the generator placed in the top band; positive values push it down.
CROP_TOP = 0

FAMILIES = (
    "mine_rocky_steppe",
    "mine_forest_collapsed",
    "mine_flooded_forest",
    "mine_desert_adit",
    "mine_sandstone_oasis",
    "mine_industrial_toxic",
    "mine_northern_pine",
    "mine_burned_keep",
    "mine_desert_tomb",
    "dead_facility",
    "obsidian_quarry",
    "sunken_city",
    "hell_gate",
)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", type=Path, help="write a contact sheet of the crops")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    crops = []
    for family in FAMILIES:
        source = SOURCE / f"backdrop_{family}.png"
        if not source.exists():
            print(f"[skip] {source.name} is missing")
            continue
        with Image.open(source) as image:
            if image.width != WIDTH:
                print(f"[warn] {source.name}: {image.width}x{image.height}, expected {WIDTH}px wide")
            frame = image.convert("RGB").crop((0, CROP_TOP, WIDTH, CROP_TOP + HEIGHT))
            frame.save(OUT / f"{family}.png", optimize=True)
            crops.append((family, frame))
            print(f"{family}.png: {frame.width}x{frame.height}")

    if args.preview and crops:
        scale = 512
        thumb_h = round(HEIGHT * scale / WIDTH)
        sheet = Image.new("RGB", (scale, thumb_h * len(crops)), (18, 15, 13))
        for index, (_name, frame) in enumerate(crops):
            sheet.paste(frame.resize((scale, thumb_h), Image.LANCZOS), (0, index * thumb_h))
        sheet.save(args.preview)
        print(f"preview: {args.preview}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
