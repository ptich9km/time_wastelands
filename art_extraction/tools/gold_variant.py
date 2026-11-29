#!/usr/bin/env python3
"""Build golden (and, as a fallback, elite) mob variants from base sprites.

The original game's golden monsters were palette swaps, so this tool recolours
an existing sprite instead of asking an image model for a second drawing: the
silhouette stays pixel-identical, every mob gets the same gold, and no identity
drift is possible.

Pipeline note: run it only after `sprite_tools.py cut` has produced the base
`<mob>.png` files. The output is a real asset (`<mob>_golden.png`), not a CSS
filter, so the client and the tests can treat it like any other sprite.

`--preset elite` writes `<mob>_elite.png` with a red ramp. Use it only when a
generated elite panel drifted from its base or the atlas slot is unusable.

Usage:
    py -3 art_extraction/tools/gold_variant.py
    py -3 art_extraction/tools/gold_variant.py --dir client/assets/mobs --force
    py -3 art_extraction/tools/gold_variant.py --only pipe_rat,rat_elder
    py -3 art_extraction/tools/gold_variant.py --preset elite --only spore_hound
    py -3 art_extraction/tools/gold_variant.py --preview %TEMP%/golden_preview.png
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image

# Bright-bronze ramp: dark body stays readable, highlights read as metal.
GOLD_RAMP = [
    (0.00, (52, 30, 8)),
    (0.30, (108, 62, 12)),
    (0.55, (176, 112, 32)),
    (0.78, (232, 178, 72)),
    (1.00, (255, 242, 176)),
]
GOLD_RIM = (255, 236, 150)

# Elite fallback: used only when a generated elite panel drifts from its base.
ELITE_RAMP = [
    (0.00, (40, 10, 10)),
    (0.30, (96, 20, 20)),
    (0.55, (158, 44, 40)),
    (0.78, (208, 84, 72)),
    (1.00, (255, 168, 148)),
]
ELITE_RIM = (255, 120, 96)

PRESETS = {
    "gold": {"suffix": "_golden", "ramp": GOLD_RAMP, "rim": GOLD_RIM},
    "elite": {"suffix": "_elite", "ramp": ELITE_RAMP, "rim": ELITE_RIM},
}
RIM_MIX = 0.55

SKIP_SUFFIXES = ("_elite", "_golden")


def ramp_color(luma: np.ndarray, ramp: list[tuple[float, tuple[int, int, int]]]) -> np.ndarray:
    """Map luma (0..1) through a colour ramp; returns an HxWx3 float array."""
    out = np.zeros(luma.shape + (3,), dtype=np.float32)
    for i in range(len(ramp) - 1):
        p0, c0 = ramp[i]
        p1, c1 = ramp[i + 1]
        band = (luma >= p0) & (luma <= p1)
        if not band.any():
            continue
        t = ((luma[band] - p0) / max(p1 - p0, 1e-6))[:, None]
        c0a = np.array(c0, dtype=np.float32)
        c1a = np.array(c1, dtype=np.float32)
        out[band] = c0a + (c1a - c0a) * t
    # Anything outside the ramp (should not happen) clamps to the ends.
    out[luma < ramp[0][0]] = ramp[0][1]
    out[luma > ramp[-1][0]] = ramp[-1][1]
    return out


def alpha_edge(mask: np.ndarray) -> np.ndarray:
    """Pixels inside the body that touch a transparent neighbour (4-neighbour)."""
    eroded = mask.copy()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        shifted = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
        # np.roll wraps around; the border must not count as a neighbour.
        if dy == 1:
            shifted[0, :] = False
        elif dy == -1:
            shifted[-1, :] = False
        elif dx == 1:
            shifted[:, 0] = False
        else:
            shifted[:, -1] = False
        eroded &= shifted
    return mask & ~eroded


def goldenize(path: Path, preset: dict) -> Image.Image:
    rgba = np.array(Image.open(path).convert("RGBA"), dtype=np.float32)
    rgb, alpha = rgba[..., :3], rgba[..., 3]

    luma = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]) / 255.0
    body = alpha > 12
    # Stretch the body luminance before the ramp: without this the mid-tones
    # collapse into one bronze blob and the silhouette detail disappears at
    # 48x48. Percentiles, not min/max, so one bright pixel cannot flatten it.
    if body.any():
        lo, hi = np.percentile(luma[body], (2, 98))
        if hi - lo < 0.05:
            lo, hi = float(luma[body].min()), float(luma[body].max())
        luma = np.clip((luma - lo) / max(hi - lo, 1e-3), 0.0, 1.0)
    gold = ramp_color(luma, preset["ramp"])
    edge = alpha_edge(alpha > 127)
    rim = np.array(preset["rim"], dtype=np.float32)
    gold[edge] = gold[edge] * (1.0 - RIM_MIX) + rim * RIM_MIX

    out = np.zeros_like(rgba)
    out[..., :3] = np.clip(gold, 0, 255)
    out[..., 3] = alpha
    # Fully transparent pixels must stay clean RGBA(0,0,0,0): magenta remover
    # and the browser both behave better without coloured ghosts.
    out[~body] = 0
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def build_preview(pairs: list[tuple[Path, Path]], out_path: Path) -> None:
    """Base row above the golden row, at real 48x48 scale."""
    if not pairs:
        return
    sample = Image.open(pairs[0][0])
    cell_w, cell_h = sample.size
    cols = len(pairs)
    sheet = Image.new("RGBA", (cell_w * cols, cell_h * 2), (42, 36, 32, 255))
    for i, (base, golden) in enumerate(pairs):
        sheet.alpha_composite(Image.open(base).convert("RGBA"), (i * cell_w, 0))
        sheet.alpha_composite(Image.open(golden).convert("RGBA"), (i * cell_w, cell_h))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    print(f"preview: {out_path} ({cols} columns, base on top, golden below)")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dir",
        default="client/assets/mobs",
        help="folder with base sprites (default: client/assets/mobs)",
    )
    parser.add_argument("--only", default="", help="comma-separated mob ids")
    parser.add_argument("--force", action="store_true", help="overwrite existing variant files")
    parser.add_argument("--preview", default="", help="write a contact sheet to this path")
    parser.add_argument(
        "--preset",
        default="gold",
        choices=sorted(PRESETS),
        help="gold (golden mobs) or elite (red fallback when a Kimi panel drifts)",
    )
    args = parser.parse_args()

    root = Path(args.dir)
    if not root.is_dir():
        print(f"error: {root} is not a directory", file=sys.stderr)
        return 2

    preset = PRESETS[args.preset]
    only = {part.strip() for part in args.only.split(",") if part.strip()}
    written: list[tuple[Path, Path]] = []
    skipped = 0

    for path in sorted(root.glob("*.png")):
        if path.stem.endswith(SKIP_SUFFIXES):
            continue
        if only and path.stem not in only:
            continue
        target = path.with_name(f"{path.stem}{preset['suffix']}.png")
        if target.exists() and not args.force:
            skipped += 1
            continue
        goldenize(path, preset).save(target)
        written.append((path, target))
        print(f"{args.preset}: {target}")

    print(f"done: {len(written)} written, {skipped} skipped (use --force)")
    if args.preview and written:
        build_preview(written, Path(args.preview))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
