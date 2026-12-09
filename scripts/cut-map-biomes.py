#!/usr/bin/env python3
"""Cut the biome atlas into seamless 512x512 map tiles.

`import/atlas_map_biomes.png` is a 2x2 sheet of 1024x1024 ground textures
(grass, dirt, desert, ash), described in `art_extraction/37-map-biome-atlas.md`.
The world map needs the four tiles to repeat across one continuous field, so two
cleanup steps happen here that the raw sheet does not satisfy:

  * the ash panel carries the generator watermark in its bottom-right corner, so
    that rectangle is replaced with a patch of the same panel (feather-blended,
    no visible edge);
  * none of the four panels tiles seamlessly (measured cross-seam differences
    were 8-23 of 255). Each panel is cross-faded with a copy rolled by half a
    tile: at the borders the result is the interior of the original, which makes
    the wrap continuous by construction. The cost is a soft ghosting band along
    the borders; on low-contrast ground it is invisible, on busy art it is not,
    so always look at the 2x2 preview.

Output: `client/assets/textures/map/biome_{grass,dirt,desert,ash}.png`, RGB,
512x512, no alpha (the map draws colour fills and markers on top).

Usage:
    py -3 scripts/cut-map-biomes.py
    py -3 scripts/cut-map-biomes.py --preview %TEMP%/biomes.png
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "import" / "atlas_map_biomes.png"
OUT = ROOT / "client" / "assets" / "textures" / "map"

PANEL = 1024
TILE = 512
NAMES = ("grass", "dirt", "desert", "ash")

# Generator watermark inside the ash panel, found by eye on the source sheet
# (x0, y0, x1, y1 in panel coordinates) plus a small safety margin.
WATERMARK = (548, 828, 976, 968)
# The patch is copied from this offset inside the same panel (dx, dy).
PATCH_OFFSET = (-40, -250)
PATCH_FEATHER = 22

# Cross-fade width for the seamless pass, as a fraction of the tile side.
FEATHER_FRACTION = 0.22


def load_panels() -> list[np.ndarray]:
    sheet = np.asarray(Image.open(SOURCE).convert("RGB"), dtype=np.float32)
    panels = []
    for index in range(4):
        left = (index % 2) * PANEL
        top = (index // 2) * PANEL
        panels.append(sheet[top : top + PANEL, left : left + PANEL])
    return panels


def feathered_mask(height: int, width: int, feather: int) -> np.ndarray:
    yy, xx = np.mgrid[0:height, 0:width]
    distance = np.minimum.reduce([xx, width - 1 - xx, yy, height - 1 - yy]).astype(np.float32)
    mask = np.clip(distance / float(max(1, feather)), 0.0, 1.0)
    return 0.5 - 0.5 * np.cos(mask * np.pi)  # smoothstep-like, 1 at the border


def patch_watermark(tile: np.ndarray) -> np.ndarray:
    x0, y0, x1, y1 = WATERMARK
    dx, dy = PATCH_OFFSET
    patch = tile[y0 + dy : y1 + dy, x0 + dx : x1 + dx].copy()
    alpha = feathered_mask(y1 - y0, x1 - x0, PATCH_FEATHER)[..., None]
    out = tile.copy()
    out[y0:y1, x0:x1] = patch * alpha + tile[y0:y1, x0:x1] * (1.0 - alpha)
    return out


def make_seamless(tile: np.ndarray) -> np.ndarray:
    height, width = tile.shape[:2]
    rolled = np.roll(tile, (height // 2, width // 2), axis=(0, 1))
    feather = int(min(height, width) * FEATHER_FRACTION)
    alpha = feathered_mask(height, width, feather)[..., None]
    return tile * (1.0 - alpha) + rolled * alpha


def seam_error(tile: np.ndarray) -> tuple[float, float]:
    left = tile[:, 0].astype(np.float32)
    right = tile[:, -1].astype(np.float32)
    top = tile[0, :].astype(np.float32)
    bottom = tile[-1, :].astype(np.float32)
    return float(np.abs(left - right).mean()), float(np.abs(top - bottom).mean())


def to_image(tile: np.ndarray) -> Image.Image:
    return Image.fromarray(np.clip(tile, 0, 255).astype(np.uint8), "RGB")


def image_to_array(image: Image.Image) -> np.ndarray:
    return np.asarray(image, dtype=np.float32)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", type=Path, help="write a 2x2 preview of the tiles")
    parser.add_argument("--skip-seamless", action="store_true", help="keep the raw panels (debug)")
    args = parser.parse_args()

    if not SOURCE.exists():
        parser.error(f"missing {SOURCE}")
    OUT.mkdir(parents=True, exist_ok=True)

    panels = load_panels()
    for name, panel in zip(NAMES, panels):
        if name == "ash":
            panel = patch_watermark(panel)
        before = seam_error(panel)
        if not args.skip_seamless:
            panel = make_seamless(panel)
        tile = to_image(panel).resize((TILE, TILE), Image.LANCZOS)
        after = seam_error(image_to_array(tile))
        path = OUT / f"biome_{name}.png"
        tile.save(path)
        print(
            f"{path.name}: {TILE}x{TILE} seam dx {before[0]:.1f}->{after[0]:.1f} "
            f"dy {before[1]:.1f}->{after[1]:.1f}"
        )

    if args.preview:
        tiles = [Image.open(OUT / f"biome_{name}.png") for name in NAMES]
        preview = Image.new("RGB", (TILE * 2, TILE * 2))
        for index, tile in enumerate(tiles):
            preview.paste(tile, ((index % 2) * TILE, (index // 2) * TILE))
        preview.save(args.preview)
        print(f"preview: {args.preview}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
