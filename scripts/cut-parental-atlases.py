#!/usr/bin/env python3
"""Cut the parental-control mini-game atlases into runtime sprites.

Sources (import/, gitignored):
  pc_words_atlas1_4x4.png, pc_words_atlas2_4x4.png, pc_words_atlas4_4x4.png
  pc_words_atlas5_4x4.png, pc_words_atlas6_4x4.png
  pc_tiles_rewards_atlas_4x4.png

Each sheet is a 4x4 grid of 512px cells on a magenta/crimson key background.
For object cells the background is removed by a flood fill from the cell
border using the cell's own corner color as reference, so purple/magenta-tinted
interiors survive. Boundary pixels get a fringe despill (R/B pulled toward G)
to kill the magenta halo. Full-bleed painted scenes (listed in SCENE_CELLS,
including sheet 5's poster cells and sheet 6's sky) stay opaque. Output is
96x96 PNG in client/assets/parental/. Pass sheet filenames as arguments to cut
only those sheets; with no arguments all sheets in SHEETS are required.

Cells listed last in a sheet carry the faint Qwen watermark; pass --mask to
inpaint its corner before cutting.
"""

from __future__ import annotations

import sys
from collections import deque
from pathlib import Path

from PIL import Image, ImageFilter

BLUR = ImageFilter.GaussianBlur(3)

ROOT = Path(__file__).resolve().parent.parent
IMPORT = ROOT / "import"
OUT = ROOT / "client" / "assets" / "parental"
CELL = 512
TARGET = 96

SHEETS: dict[str, dict[str, list[str]]] = {
    "pc_words_atlas1_4x4.png": {
        "dir": "words",
        "cells": [
            "ball", "juice", "soup", "onion",
            "beetle", "whale", "sword", "flower",
            "clock", "cheese", "honey", "crayfish",
            "umbrella", "cake", "rose", "snake",
        ],
    },
    "pc_words_atlas2_4x4.png": {
        "dir": "words",
        "cells": [
            "toad", "duck", "goose", "melon",
            "skirt", "soap", "cloud", "zebra",
            "sled", "pumpkin", "plum", "watermelon",
            "doll", "hare", "banana", "giraffe",
        ],
    },
    "pc_words_atlas4_4x4.png": {
        "dir": "words",
        "cells": [
            "boar", "nest", "stone", "rocket",
            "envelope", "paper", "cucumber", "swamp",
            "space", "swing", "crown", "ship",
            "train", "tomato", "drum", "desert",
        ],
    },
    "pc_words_atlas5_4x4.png": {
        "dir": "words",
        "cells": [
            "house", "cat", "forest", "wolf",
            "mushroom", "bridge", "window", "table",
            "chair", "bread", "water", "sea",
            "field", "river", "mountain", None,
        ],
    },
    "pc_words_atlas6_4x4.png": {
        "dir": "words",
        "cells": [
            "moon", "fish", "snow", "smoke",
            "fox", "ice", "tree", "owl",
            "key", "sky", "nut", "book",
            "factory", "school", "car", None,
        ],
    },
    "pc_tiles_rewards_atlas_4x4.png": {
        "dir": "tiles",
        # None = keep the sheet slot (digits 1..10 there) but ship nothing:
        # glyphs must never be baked into art — the child has to READ the
        # digit/letter, not memorize which color means which value. The game
        # paints text digits over tile_blank.png instead.
        "cells": [
            None, None, None, None,
            None, None, None, None,
            None, None, "tile_blank", "star",
            "medal", "gift", "chest", "pyramid_blocks",
        ],
    },
}


def is_background(px: tuple[int, int, int], corner: tuple[int, int, int]) -> bool:
    """Close to this cell's own flat background color.

    The sheets drift from #FF00FF toward crimson between cells, so the
    reference is sampled from the cell corners instead of hardcoded.
    """
    return sum(abs(px[i] - corner[i]) for i in range(3)) < 110 and max(
        abs(px[i] - corner[i]) for i in range(3)
    ) < 60


def remove_background(cell: Image.Image) -> Image.Image:
    rgba = cell.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    corners = [px[2, 2], px[w - 3, 2], px[2, h - 3], px[w - 3, h - 3]]
    corner = tuple(sum(c[i] for c in corners) // 4 for i in range(3))

    bg = [[False] * w for _ in range(h)]
    queue: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            queue.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            queue.append((x, y))
    while queue:
        x, y = queue.popleft()
        if x < 0 or y < 0 or x >= w or y >= h or bg[y][x]:
            continue
        if not is_background(px[x, y][:3], corner):
            continue
        bg[y][x] = True
        queue.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))

    # The Qwen watermark letters are enclosed non-background islands sitting
    # on the background. Absorb small ones in the lower half; big islands are
    # the actual art and stay.
    visited = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if bg[y][x] or visited[y][x]:
                continue
            comp: list[tuple[int, int]] = []
            stack = [(x, y)]
            touched_bottom = False
            while stack:
                cx, cy = stack.pop()
                if cx < 0 or cy < 0 or cx >= w or cy >= h or visited[cy][cx] or bg[cy][cx]:
                    continue
                visited[cy][cx] = True
                comp.append((cx, cy))
                if cy > h * 0.55:
                    touched_bottom = True
                stack.extend(((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)))
            if touched_bottom and len(comp) < 2500:
                for cx, cy in comp:
                    bg[cy][cx] = True

    for y in range(h):
        for x in range(w):
            if bg[y][x]:
                px[x, y] = (0, 0, 0, 0)
                continue
            r, g, b, a = px[x, y]
            # Fringe despill: neutralize the pink halo on surviving pixels.
            if r > g + 35 and b > g + 15:
                px[x, y] = (min(r, g + 22), g, min(b, g + 14), a)
    return rgba


def strip_watermark_ghosts(cell: Image.Image) -> Image.Image:
    """Erase desaturated grey watermark ink in the bottom strip.

    Applied only to the four last cells (where Qwen stamps its name). The
    watermark is low-saturation grey; the local art there is saturated
    yellow/green, so a small saturation spread is a safe ghost test.
    """
    rgba = cell.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    y0 = int(h * 0.70)
    for y in range(y0, h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            spread = max(r, g, b) - min(r, g, b)
            # Grey ink or white ink blended over the crimson background:
            # both carry red dominance with blue above green, which the
            # local yellow/green art never has.
            grey = spread < 45 and r > 110
            pink = r > 120 and r > g + 20 and b > g + 10
            if grey or pink:
                px[x, y] = (0, 0, 0, 0)
    return rgba


def inpaint_bottom_band(cell: Image.Image) -> Image.Image:
    """Full-bleed scene cells: stretch the clean band above the watermark
    down over it and blur the seam."""
    w, h = cell.size
    y0 = int(h * 0.74)
    band = cell.crop((0, y0 - 60, w, y0)).resize((w, h - y0)).filter(BLUR)
    cell.paste(band, (0, y0))
    return cell


# Full-bleed scene cells: no chroma key, the whole cell stays opaque. They
# get the watermark covered by the band above it instead.
SCENE_CELLS = {
    "space", "swamp", "desert",
    # Sheet 5 is painted as full-bleed Soviet poster scenes with multi-band
    # backgrounds, so chroma keying would eat into the objects themselves.
    "house", "cat", "forest", "wolf", "mushroom", "bridge", "window", "table",
    "chair", "bread", "water", "sea", "field", "river", "mountain",
    # Sheet 6's sky fills the cell with clouds, leaving no flat key background.
    "sky",
}


def cut_single(src_path: str, out_path: str, mode: str) -> None:
    """Cut one standalone 2048x2048 picture (regenerated cell replacement).

    mode: 'object' (chroma key + watermark strip cleanup) or 'scene'
    (opaque, band inpaint for the watermark).
    """
    cell = Image.open(src_path).convert("RGB")
    assert cell.size == (2048, 2048), f"{src_path}: {cell.size}"
    if mode == "scene":
        cell = inpaint_bottom_band(cell)
        cell.resize((TARGET, TARGET), Image.LANCZOS).save(out_path)
    else:
        cell = strip_watermark_ghosts(cell)
        cell = remove_background(cell).resize((TARGET, TARGET), Image.LANCZOS)
        cell.save(out_path)
    print(f"{src_path} -> {out_path} ({mode})")


def cut() -> None:
    if len(sys.argv) >= 5 and sys.argv[1] == "--single":
        cut_single(sys.argv[2], sys.argv[3], sys.argv[4])
        return
    selected = sys.argv[1:]
    for sheet, spec in SHEETS.items():
        if selected and sheet not in selected:
            continue
        src = Image.open(IMPORT / sheet).convert("RGB")
        assert src.size == (2048, 2048), f"{sheet}: {src.size}"
        out_dir = OUT / spec["dir"]
        out_dir.mkdir(parents=True, exist_ok=True)
        for index, name in enumerate(spec["cells"]):
            if name is None:
                continue
            col, row = index % 4, index // 4
            cell = src.crop((col * CELL, row * CELL, (col + 1) * CELL, (row + 1) * CELL))
            if name in SCENE_CELLS:
                # Full-bleed painted scene: keep it opaque, no chroma key.
                if index == 15:
                    cell = inpaint_bottom_band(cell)
                out = out_dir / f"{name}.png"
                cell.resize((TARGET, TARGET), Image.LANCZOS).save(out)
                continue
            # Object cells: the last cell of a sheet carries the Qwen
            # watermark; erase its grey ink over the art before the chroma
            # key and the island fill.
            if index == 15:
                cell = strip_watermark_ghosts(cell)
            cell = remove_background(cell).resize((TARGET, TARGET), Image.LANCZOS)
            out = out_dir / f"{name}.png"
            cell.save(out)
        print(f"{sheet}: {len(spec['cells'])} cells -> {out_dir}")


if __name__ == "__main__":
    cut()
