#!/usr/bin/env python3
"""Bake the world-map ground into a single static texture.

The map screen used to rasterize the ground as: radial gradient base + dirt
tile pattern + three biome tile layers masked by SVG-feGaussianBlur'd ellipse
blobs + relief overlay with mix-blend-mode: soft-light. Every repaint of that
stack (triggered 6x/second by the marker animation) re-ran all of the filters
on the GPU/CPU, which was measurable as an FPS drop on integrated graphics.

This script composites the exact same stack once, offline, into
`client/assets/textures/map/ground_baked.png`. The client then draws one
plain <image>. The single source of truth for the blob layout is
`client/js/map-art.js` (BIOME_BLOBS) — it is parsed from the file, not
duplicated here.

Re-run after changing BIOME_BLOBS or replacing the biome/relief textures.

Note: the source of BIOME_BLOBS is parsed with a regex over the JS object
literal; keep the literal shape (`[cx, cy, rx, ry]` tuples) intact.
"""

from __future__ import annotations

import re
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART_JS = ROOT / "client/js/map-art.js"
TILE_DIR = ROOT / "client/assets/textures/map"
OUT = TILE_DIR / "ground_baked.png"

# World viewBox: x in [-179, 180], y in [-179, 180] (see map.js svg setup).
WORLD_MIN = -179.0
WORLD_SPAN = 359.0
SCALE = 4  # texture px per world unit -> 1436 px canvas
SIZE = int(WORLD_SPAN * SCALE)

# Radial terrain wash from map.js `#map-terrain` gradient.
GRAD_CENTER = (0.38, 0.34)
GRAD_RADIUS = 0.82
GRAD_STOPS = [(0.0, (0x4A, 0x40, 0x31)), (0.38, (0x2D, 0x27, 0x20)), (1.0, (0x1A, 0x16, 0x12))]

# SVG filter blur radius in world units (map-biome-blur stdDeviation).
BLUR_WORLD = 17.0


def parse_blobs() -> dict[str, list[tuple[float, float, float, float]]]:
    text = ART_JS.read_text(encoding="utf-8")
    match = re.search(r"export const BIOME_BLOBS = \{(.*?)\n\};", text, re.S)
    if not match:
        raise SystemExit(f"BIOME_BLOBS not found in {ART_JS}")
    blobs: dict[str, list[tuple[float, float, float, float]]] = {}
    for biome, body in re.findall(r"(\w+): \[(.*?)\n  \]", match.group(1), re.S):
        tuples = re.findall(r"\[\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\]", body)
        blobs[biome] = [tuple(float(v) for v in t) for t in tuples]
    return blobs


def radial_gradient() -> np.ndarray:
    """The `#map-terrain` radial wash, as an RGB canvas."""
    yy, xx = np.mgrid[0:SIZE, 0:SIZE]
    cx, cy = GRAD_CENTER[0] * SIZE, GRAD_CENTER[1] * SIZE
    t = np.hypot(xx - cx, yy - cy) / (GRAD_RADIUS * SIZE * 0.7071)
    t = np.clip(t, 0.0, 1.0)
    out = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    for (t0, c0), (t1, c1) in zip(GRAD_STOPS, GRAD_STOPS[1:]):
        seg = np.clip((t - t0) / (t1 - t0), 0.0, 1.0)
        c0a = np.array(c0, dtype=np.float32)
        c1a = np.array(c1, dtype=np.float32)
        out += seg[..., None] * (c1a - c0a)[None, None, :]
    out += np.array(GRAD_STOPS[0][1], dtype=np.float32)[None, None, :]
    return out


def tile_pattern(tile_name: str) -> np.ndarray:
    """Tile stretched to the map.js pattern size (2 cells across), repeated.

    patternW = (WORLD_SPAN / 12) * 2 world units, matching map.js.
    """
    tile = Image.open(TILE_DIR / tile_name).convert("RGB")
    tile_px = int(round(WORLD_SPAN / 12 * 2 * SCALE))
    tile = tile.resize((tile_px, tile_px), Image.LANCZOS)
    out = Image.new("RGB", (SIZE, SIZE))
    for y in range(0, SIZE, tile_px):
        for x in range(0, SIZE, tile_px):
            out.paste(tile, (x, y))
    return np.asarray(out, dtype=np.float32)


def biome_mask(blobs: list[tuple[float, float, float, float]]) -> np.ndarray:
    """White blurred ellipses on black, in texture px (SVG feGaussianBlur)."""
    from PIL import ImageDraw, ImageFilter

    mask = Image.new("L", (SIZE, SIZE), 0)
    draw = ImageDraw.Draw(mask)
    for cx, cy, rx, ry in blobs:
        x = (cx - WORLD_MIN) * SCALE
        y = (cy - WORLD_MIN) * SCALE
        rx_px = rx * SCALE
        ry_px = ry * SCALE
        draw.ellipse((x - rx_px, y - ry_px, x + rx_px, y + ry_px), fill=255)
    # Feather 3 sigma like the browser filter region (-20%..140%) does.
    return np.asarray(mask.filter(ImageFilter.GaussianBlur(BLUR_WORLD * SCALE)), dtype=np.float32) / 255.0


def soft_light(base: np.ndarray, top: np.ndarray) -> np.ndarray:
    """W3C soft-light per channel; base/top RGB float arrays in 0..1."""
    a = base / 255.0
    b = top / 255.0
    out = np.where(b <= 0.5, 2 * a * b + a * a * (1 - 2 * b), 2 * a * (1 - b) + np.sqrt(np.clip(a, 0, 1)) * (2 * b - 1))
    return out


def main() -> None:
    blobs = parse_blobs()
    print(f"BIOME_BLOBS: {', '.join(f'{k}={len(v)}' for k, v in blobs.items())}")

    ground = radial_gradient()

    # v0.93 ground: the dirt tile is the visible base under the biome blobs.
    dirt = tile_pattern("biome_dirt.png")
    ground = ground * 0.35 + dirt * 0.65

    for biome, ellipses in blobs.items():
        tile = tile_pattern(f"biome_{biome}.png")
        mask = biome_mask(ellipses)[..., None]
        ground = ground * (1 - mask) + tile * mask

    relief_img = Image.open(TILE_DIR / "relief_shade.png").convert("RGBA")
    relief_img = relief_img.resize((SIZE, SIZE), Image.LANCZOS)
    relief = np.asarray(relief_img, dtype=np.float32)
    strength = relief[..., 3:4] / 255.0
    blended = soft_light(ground, relief[..., :3]) * 255.0
    ground = ground * (1 - strength) + blended * strength

    Image.fromarray(np.clip(ground, 0, 255).astype(np.uint8), "RGB").save(OUT, optimize=True)
    kb = OUT.stat().st_size // 1024
    print(f"OK {OUT.relative_to(ROOT)} {SIZE}x{SIZE}, {kb} KB")


if __name__ == "__main__":
    main()
