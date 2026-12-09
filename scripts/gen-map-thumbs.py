#!/usr/bin/env python3
"""Build the 160x90 map thumbnails from the battle backgrounds.

The world map shows every POI as a small rectangular tile; drawing 42 full
2048x820 PNGs at once is far too heavy, and the JPEG tiles total ~170 KB. Each
thumbnail is named after the backdrop file, so a shared mine-family backdrop
produces one thumbnail that every mine of that family reuses.

Replaces `gen-map-thumbs.sh`: ffmpeg is not part of the project toolchain here,
Pillow already is.

Usage:
    py -3 scripts/gen-map-thumbs.py
    py -3 scripts/gen-map-thumbs.py --check
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "client" / "assets" / "battle-bg"
OUT = ROOT / "client" / "assets" / "map-thumbs"

THUMB = (160, 90)
QUALITY = 82


def make_thumb(source: Path, target: Path) -> None:
    with Image.open(source) as image:
        rgb = image.convert("RGB")
        # Same framing as the old ffmpeg pass: fill the frame, then centre-crop.
        scale = max(THUMB[0] / rgb.width, THUMB[1] / rgb.height)
        resized = rgb.resize(
            (max(THUMB[0], round(rgb.width * scale)), max(THUMB[1], round(rgb.height * scale))),
            Image.LANCZOS,
        )
        left = (resized.width - THUMB[0]) // 2
        top = (resized.height - THUMB[1]) // 2
        resized.crop((left, top, left + THUMB[0], top + THUMB[1])).save(
            target, quality=QUALITY, optimize=True
        )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="report stale or missing thumbnails")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    built = 0
    stale: list[str] = []
    for source in sorted(SOURCE.glob("*.png")):
        target = OUT / f"{source.stem}.jpg"
        if args.check:
            if not target.exists() or target.stat().st_mtime < source.stat().st_mtime:
                stale.append(source.stem)
            continue
        make_thumb(source, target)
        built += 1

    if args.check:
        print(f"map thumbs: {len(stale)} stale or missing")
        for name in stale:
            print(f"  {name}")
        return 1 if stale else 0

    total = sum(path.stat().st_size for path in OUT.glob("*.jpg"))
    print(f"map thumbs: {built} files, {total / 1024:.0f} KB in client/assets/map-thumbs")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
