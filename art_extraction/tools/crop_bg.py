#!/usr/bin/env python3
"""Crop a generated background to the runtime contract 2048x816 (2.5:1).

Steps: strip pure-black letterbox bars, centre-crop the height to a 2.5:1 band,
then Lanczos-resize to 2048x820.

Usage:
    python art_extraction/tools/crop_bg.py import/bg_generated/hunter_camp_x.png \
        --out client/assets/battle-bg/hunter_camp.png
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image

TARGET_W, TARGET_H = 2048, 816  # existing hand-made backgrounds are 2048x816
BLACK = 18


def strip_bars(im: Image.Image) -> Image.Image:
    """Drop near-black rows/columns that models add as fake letterboxing."""
    w, h = im.size
    px = im.convert("RGB").load()

    def row_dark(y: int) -> bool:
        return all(sum(px[x, y]) <= BLACK * 3 for x in range(0, w, max(1, w // 64)))

    def col_dark(x: int) -> bool:
        return all(sum(px[x, y]) <= BLACK * 3 for y in range(0, h, max(1, h // 64)))

    top = 0
    while top < h - 1 and row_dark(top):
        top += 1
    bottom = h
    while bottom > top + 1 and row_dark(bottom - 1):
        bottom -= 1
    left = 0
    while left < w - 1 and col_dark(left):
        left += 1
    right = w
    while right > left + 1 and col_dark(right - 1):
        right -= 1
    return im.crop((left, top, right, bottom))


def to_contract(im: Image.Image) -> Image.Image:
    w, h = im.size
    if w / h > TARGET_W / TARGET_H:
        new_w = round(h * TARGET_W / TARGET_H)
        left = (w - new_w) // 2
        im = im.crop((left, 0, left + new_w, h))
    else:
        new_h = round(w * TARGET_H / TARGET_W)
        top = (h - new_h) // 2
        im = im.crop((0, top, w, top + new_h))
    return im.resize((TARGET_W, TARGET_H), Image.LANCZOS)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("--out", required=True)
    ap.add_argument("--no-strip", action="store_true", help="skip letterbox trimming")
    args = ap.parse_args()

    im = Image.open(args.src)
    before = im.size
    if not args.no_strip:
        im = strip_bars(im)
    im = to_contract(im)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    im.save(out, optimize=True)
    print(f"{before} -> {im.size} -> {out}")


if __name__ == "__main__":
    main()
