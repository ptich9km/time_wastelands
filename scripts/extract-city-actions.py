#!/usr/bin/env python3
"""Extract city action icons and hover frames from the Qwen atlases.

Reads the human-supplied source sheets from ``import/`` and writes runtime
96x96 RGBA sprites into ``client/assets/icons/ui/city/``. The Qwen sheets do not
use a perfectly regular row grid, so rows/columns are detected from the magenta
background projection instead of assuming equal cells. The static robot icon
is taken from a clean hover frame because Qwen watermarked the bottom-right
cell of the static atlas; the last hover robot frames are stripped of the
watermark blob under the feet.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
STATIC_SRC = ROOT / "import" / "city_actions_static_4x4.png"
HOVER_SRC = ROOT / "import" / "city_actions_hover_8x8.png"
OUT_DIR = ROOT / "client" / "assets" / "icons" / "ui" / "city"

KEYS = [
    "shop",
    "bank",
    "workshop",
    "missions",
    "arena",
    "contracts",
    "rest",
    "hospital",
    "dungeon",
    "expedition",
    "caravan",
    "garrison",
    "teleport",
    "prosperity",
    "patrol_crime",
    "city_robot",
]

CANVAS = 96
PADDING = 4
MAX_FIGURE = CANVAS - PADDING * 2


def runs(active: np.ndarray, max_gap: int = 0, min_width: int = 1) -> list[tuple[int, int]]:
    idx = np.where(active)[0]
    if len(idx) == 0:
        return []
    out: list[tuple[int, int]] = []
    start = prev = int(idx[0])
    for value in idx[1:]:
        value = int(value)
        if value - prev <= max_gap + 1:
            prev = value
        else:
            if prev - start + 1 >= min_width:
                out.append((start, prev))
            start = prev = value
    if prev - start + 1 >= min_width:
        out.append((start, prev))
    return out


def foreground_mask(rgb: np.ndarray) -> np.ndarray:
    a = rgb.astype(np.int16)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    background = (r > 180) & (g < 115) & (b > 115) & ((r - g) > 50) & ((b - g) > 40)
    return ~background


def corner_median(rgb: np.ndarray, patch: int = 12) -> np.ndarray:
    h, w = rgb.shape[:2]
    p = min(patch, h, w)
    corners = np.concatenate(
        [
            rgb[:p, :p].reshape(-1, 3),
            rgb[:p, -p:].reshape(-1, 3),
            rgb[-p:, :p].reshape(-1, 3),
            rgb[-p:, -p:].reshape(-1, 3),
        ]
    )
    return np.median(corners, axis=0).astype(np.float32)


def key_cell(cell: np.ndarray, ref: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    """Remove the magenta background and clean the anti-aliased rim."""
    a = cell.astype(np.float32)
    if ref is None:
        ref = corner_median(cell)
    dist = np.sqrt(((a - ref) ** 2).sum(axis=2))
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    magenta = (
        (g < 115) & (r > 150) & (b > 115) & ((r - g) > 45) & ((b - g) > 35)
    )
    low, high = 30.0, 95.0
    alpha = np.clip((dist - low) / (high - low), 0.0, 1.0)
    alpha[magenta] = 0.0
    safe = np.maximum(alpha[..., None], 1e-3)
    clean = np.where(
        alpha[..., None] >= 1.0,
        a,
        np.clip((a - (1.0 - alpha[..., None]) * ref) / safe, 0, 255),
    )
    # Remove magenta-tinted ground shadows and rim spill. Cyan/teal/yellow
    # icon interiors have R/G or B/G ratios that stay outside this mask.
    r1, g1, b1 = clean[..., 0], clean[..., 1], clean[..., 2]
    spill = (
        ((r1 - g1) > 22)
        & ((b1 - g1) > 12)
        & (r1 > 45)
        & (b1 > 35)
        & ((r1 - b1) > -30)
    )
    alpha = np.where(spill, 0.0, alpha)
    return clean.astype(np.uint8), (alpha * 255).astype(np.uint8)


def trim(rgba: np.ndarray, threshold: int = 32) -> np.ndarray | None:
    alpha = rgba[..., 3]
    ys, xs = np.where(alpha > threshold)
    if len(xs) == 0:
        return None
    return rgba[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]


def resize_premultiplied(rgba: np.ndarray, size: tuple[int, int]) -> Image.Image:
    arr = rgba.astype(np.float32)
    alpha = arr[..., 3:4] / 255.0
    premult = arr.copy()
    premult[..., :3] *= alpha
    channels = []
    for index in range(4):
        channel = Image.fromarray(
            np.clip(premult[..., index], 0, 255).astype(np.uint8), "L"
        )
        channels.append(channel.resize(size, Image.LANCZOS))
    resized = np.stack([np.array(ch) for ch in channels], axis=2).astype(np.float32)
    a = resized[..., 3:4]
    safe = np.maximum(a / 255.0, 1e-3)
    resized[..., :3] = np.clip(resized[..., :3] / safe, 0, 255)
    return Image.fromarray(resized.astype(np.uint8), "RGBA")


def centered_sprite(trimmed: np.ndarray, scale: float) -> Image.Image:
    w = max(1, int(round(trimmed.shape[1] * scale)))
    h = max(1, int(round(trimmed.shape[0] * scale)))
    resized = resize_premultiplied(trimmed, (w, h))
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.alpha_composite(resized, ((CANVAS - w) // 2, (CANVAS - h) // 2))
    return canvas


def remove_robot_watermark(rgba: np.ndarray) -> np.ndarray:
    """Mask the low-saturation Qwen logo blob under the robot feet."""
    out = rgba.copy()
    h = out.shape[0]
    clean = out[..., :3].astype(np.int16)
    sat = clean.max(axis=2) - clean.min(axis=2)
    mn = clean.min(axis=2)
    yy = np.arange(h)[:, None]
    mask = (yy > int(h * 0.80)) & (sat < 60) & (mn > 55) & (out[..., 3] > 40)
    out[..., 3] = np.where(mask, 0, out[..., 3])
    return out


def extract_static() -> None:
    rgb = np.array(Image.open(STATIC_SRC).convert("RGB"))
    mask = foreground_mask(rgb)
    rows = runs(mask.sum(axis=1) > 15, 0)
    cols = runs(mask.sum(axis=0) > 15, 0)
    if len(rows) != 4 or len(cols) != 4:
        raise RuntimeError(f"static atlas layout changed: {len(rows)} rows, {len(cols)} cols")
    row_bounds = [0] + [(rows[i][1] + rows[i + 1][0]) // 2 for i in range(3)] + [rgb.shape[0]]
    col_bounds = [0] + [(cols[i][1] + cols[i + 1][0]) // 2 for i in range(3)] + [rgb.shape[1]]
    ref = corner_median(rgb)
    for row in range(4):
        for col in range(4):
            key = KEYS[row * 4 + col]
            cell = rgb[row_bounds[row] : row_bounds[row + 1], col_bounds[col] : col_bounds[col + 1]]
            clean, alpha = key_cell(cell, ref)
            trimmed = trim(np.dstack([clean, alpha]))
            if trimmed is None:
                raise RuntimeError(f"empty static cell {key}")
            scale = min(MAX_FIGURE / trimmed.shape[1], MAX_FIGURE / trimmed.shape[0])
            centered_sprite(trimmed, scale).save(OUT_DIR / f"{key}.png")


def extract_hover() -> None:
    rgb = np.array(Image.open(HOVER_SRC).convert("RGB"))
    mask = foreground_mask(rgb)
    rows = runs(mask.sum(axis=1) > 15, 0)
    if len(rows) != 8:
        raise RuntimeError(f"hover atlas layout changed: {len(rows)} rows")
    ref = corner_median(rgb)
    for row_index, (y0, y1) in enumerate(rows):
        band = mask[y0 : y1 + 1]
        cols = runs(band.any(axis=0), 3, 8)
        if len(cols) != 8:
            raise RuntimeError(f"hover row {row_index}: expected 8 frames, got {len(cols)}")
        for pair in range(2):
            key = KEYS[row_index * 2 + pair]
            frames: list[np.ndarray] = []
            for frame in range(4):
                x0, x1 = cols[pair * 4 + frame]
                pad = 4
                cell = rgb[
                    max(0, y0 - pad) : min(rgb.shape[0], y1 + pad + 1),
                    max(0, x0 - pad) : min(rgb.shape[1], x1 + pad + 1),
                ]
                clean, alpha = key_cell(cell, ref)
                rgba = np.dstack([clean, alpha])
                if key == "city_robot" and frame >= 2:
                    rgba = remove_robot_watermark(rgba)
                trimmed = trim(rgba)
                if trimmed is None:
                    raise RuntimeError(f"empty hover cell {key} frame {frame}")
                frames.append(trimmed)
            max_w = max(frame.shape[1] for frame in frames)
            max_h = max(frame.shape[0] for frame in frames)
            scale = min(MAX_FIGURE / max_w, MAX_FIGURE / max_h)
            for frame_index, trimmed in enumerate(frames):
                sprite = centered_sprite(trimmed, scale)
                sprite.save(OUT_DIR / f"{key}_{frame_index}.png")
                if key == "city_robot" and frame_index == 0:
                    # Static robot cell in the source sheet carries a Qwen
                    # watermark, so use the clean first hover frame instead.
                    sprite.save(OUT_DIR / "city_robot.png")


def main() -> int:
    if not STATIC_SRC.exists() or not HOVER_SRC.exists():
        raise SystemExit("missing import/city_actions_* source sheets")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    extract_static()
    extract_hover()
    files = sorted(OUT_DIR.glob("*.png"))
    print(f"wrote {len(files)} sprites to {OUT_DIR}")
    for path in files:
        im = Image.open(path)
        if im.size != (CANVAS, CANVAS) or im.mode != "RGBA":
            raise SystemExit(f"bad sprite contract: {path} {im.size} {im.mode}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
