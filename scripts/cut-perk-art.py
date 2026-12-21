#!/usr/bin/env python3
"""Cut generated perk art into runtime assets.

- import/perk_branches_atlas_3x2.png (3x2 grid, 2048x2048) -> five 512x768
  branch backdrops in client/assets/perks/.
- import/perk_icon_atlas_4x4.png (4x4 grid, 2048x2048, magenta) -> sixteen
  64x64 RGBA icons in client/assets/icons/perks/ via sprite_tools cut-grid.

Idempotent; rerun after replacing either source atlas.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BACKDROP_SRC = ROOT / "import" / "perk_branches_atlas_3x2.png"
ICON_SRC = ROOT / "import" / "perk_icon_atlas_4x4.png"
BACKDROP_OUT = ROOT / "client" / "assets" / "perks"
ICON_OUT = ROOT / "client" / "assets" / "icons" / "perks"
SPRITE_TOOLS = ROOT / "art_extraction" / "tools" / "sprite_tools.py"

BACKDROP_NAMES = [
    ["combat", "survival", "social"],
    ["military", "psi", None],
]
# Cell 4,4 (skull) carries the Qwen watermark and is intentionally unused;
# monster damage falls back to the existing kill contract icon.
ICON_NAMES = [
    "crossed_swords", "crosshair", "burst", "lightning",
    "shield", "heart", "coin", "book",
    "rifle", "axe", "medkit", "boot",
    "psi", "backpack", "pickaxe",
]


def cut_backdrops() -> None:
    if not BACKDROP_SRC.exists():
        print(f"skip backdrops: {BACKDROP_SRC} missing")
        return
    BACKDROP_OUT.mkdir(parents=True, exist_ok=True)
    image = Image.open(BACKDROP_SRC).convert("RGB")
    if image.size != (2048, 2048):
        raise SystemExit(f"backdrop atlas must be 2048x2048, got {image.size}")
    xs = [0, 683, 1366, 2048]
    ys = [0, 1024, 2048]
    for row in range(2):
        for col in range(3):
            name = BACKDROP_NAMES[row][col]
            if not name:
                continue
            tile = image.crop((xs[col], ys[row], xs[col + 1], ys[row + 1]))
            tile = tile.resize((512, 768), Image.Resampling.LANCZOS)
            out = BACKDROP_OUT / f"bg_{name}.png"
            tile.save(out, optimize=True)
            print(f"{name}: {out.relative_to(ROOT)}")


def cut_icons() -> None:
    if not ICON_SRC.exists():
        print(f"skip icons: {ICON_SRC} missing")
        return
    ICON_OUT.mkdir(parents=True, exist_ok=True)
    for stale in ICON_OUT.glob("*.png"):
        stale.unlink()
    subprocess.run(
        [
            sys.executable,
            str(SPRITE_TOOLS),
            "cut-grid",
            str(ICON_SRC),
            "--out",
            str(ICON_OUT),
            "--cols",
            "4",
            "--rows",
            "4",
            "--names",
            ",".join(ICON_NAMES),
            "--canvas-w",
            "64",
            "--canvas-h",
            "64",
            "--figure-h",
            "58",
            "--align",
            "center",
            "--despill-fringe",
        ],
        check=True,
    )


if __name__ == "__main__":
    cut_backdrops()
    cut_icons()
