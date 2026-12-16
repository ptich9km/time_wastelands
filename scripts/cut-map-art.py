#!/usr/bin/env python3
"""Cut the Qwen world-map atlases into runtime terrain stamps and location icons.

Sources (human originals, kept untouched in `import/`):

  * `import/map_terrain_atlas_4x4.png`   16 terrain stamps
  * `import/map_locations_atlas_4x4.png` 16 location icons

Both are 2048x2048 magenta-background 4x4 sheets. The bottom-right cell of
each sheet carries the Qwen watermark over the lower part of the art, so that
cell's lower rows are cleared to the panel background before cutting. Panels
are then extracted with `art_extraction/tools/sprite_tools.py cut-grid`
(`--despill-fringe`, never full `--despill`) into 192x192 RGBA frames:

  client/assets/map/terrain/<name>.png
  client/assets/map/locations/<key>.png

Usage:
    py -3 scripts/cut-map-art.py
"""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SPRITE_TOOLS = ROOT / "art_extraction" / "tools" / "sprite_tools.py"

CANVAS = 192
FIGURE_H = 184
GRID = 4
PANEL = 512

TERRAIN_NAMES = [
    "mountains",
    "pine_forest",
    "dead_trees",
    "hills",
    "rocks",
    "crater",
    "dunes",
    "desert_scrub",
    "ash_mound",
    "mesa",
    "rubble",
    "grass_flowers",
    "oak_tree",
    "bushes",
    "reed_pool",
    "burnt_stumps",
]

LOCATION_KEYS = [
    "city_neutral",
    "city_soviet",
    "city_usa",
    "city_europe",
    "city_china",
    "caravan_stop",
    "mine_headframe",
    "mine_pit",
    "mine_cave",
    "ruins_factory",
    "ruins_house",
    "camp_tents",
    "waste_barrels",
    "shack",
    "ruins_arch",
    "road_post",
]

JOBS = [
    {
        "source": "import/map_terrain_atlas_4x4.png",
        "out": "client/assets/map/terrain",
        "names": TERRAIN_NAMES,
        # Watermark row inside the last terrain cell (stumps / roots start above it).
        "last_cell_cut_y": 342,
    },
    {
        "source": "import/map_locations_atlas_4x4.png",
        "out": "client/assets/map/locations",
        "names": LOCATION_KEYS,
        # Watermark row inside the last location cell (dirt mound base).
        "last_cell_cut_y": 352,
    },
]


def clean_last_cell(source: Path, cut_y: int, target: Path) -> None:
    """Clear the watermark band in the bottom-right cell to panel background."""
    image = Image.open(source).convert("RGB")
    array = np.array(image)
    cell = array[PANEL * (GRID - 1) : PANEL * GRID, PANEL * (GRID - 1) : PANEL * GRID]
    # Sample the flat magenta from the top-left corner of that same cell.
    background = np.median(cell[4:20, 4:20].reshape(-1, 3), axis=0).astype(np.uint8)
    cell[cut_y:, :, :] = background
    array[PANEL * (GRID - 1) : PANEL * GRID, PANEL * (GRID - 1) : PANEL * GRID] = cell
    Image.fromarray(array, "RGB").save(target)


def run_cut(source: Path, out_dir: Path, names: list[str]) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    # Keep runtime directories clean of stale frames from earlier atlases.
    for old in out_dir.glob("*.png"):
        old.unlink()
    command = [
        sys.executable,
        str(SPRITE_TOOLS),
        "cut-grid",
        str(source),
        "--out",
        str(out_dir),
        "--cols",
        str(GRID),
        "--rows",
        str(GRID),
        "--names",
        ",".join(names),
        "--canvas-w",
        str(CANVAS),
        "--canvas-h",
        str(CANVAS),
        "--figure-h",
        str(FIGURE_H),
        "--align",
        "center",
        "--despill-fringe",
    ]
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        sys.stderr.write(result.stdout)
        sys.stderr.write(result.stderr)
        raise SystemExit(result.returncode)
    # cut-grid writes analysis metadata next to the frames; runtime only needs PNGs.
    for meta in ("_report.json", "_contact.png"):
        extra = out_dir / meta
        if extra.exists():
            extra.unlink()
    missing = [name for name in names if not (out_dir / f"{name}.png").exists()]
    if missing:
        raise SystemExit(f"missing frames in {out_dir}: {missing}")


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="tw-map-art-") as temp_dir:
        for job in JOBS:
            source = ROOT / job["source"]
            if not source.exists():
                raise SystemExit(f"missing source atlas: {source}")
            cleaned = Path(temp_dir) / f"cleaned_{source.name}"
            clean_last_cell(source, job["last_cell_cut_y"], cleaned)
            out_dir = ROOT / job["out"]
            run_cut(cleaned, out_dir, job["names"])
            print(f"cut {len(job['names'])} frames -> {job['out']} ({CANVAS}x{CANVAS})")


if __name__ == "__main__":
    main()
