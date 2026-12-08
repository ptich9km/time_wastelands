#!/usr/bin/env python3
"""Erase a baked generator watermark from a painted background.

Image models stamp their logo into the bottom-right corner of otherwise usable
backgrounds (the Qwen mark on `import/workshop_interior.png` sits over the drill
base). Cropping it away would cut the composition, and repainting by hand is not
reproducible, so this tool fills the marked pixels with a diffusion gradient
sampled from the surrounding artwork.

The fill is a boundary-conditioned blur: unknown pixels start as the mean of the
ring around the mask, then the image is blurred and the known pixels are pasted
back on every iteration. On a dark, low-detail corner this converges to a soft
gradient that disappears under the dimmed UI layer; on a busy area the result is
a visible smear, so always crop-check the output before shipping it.

Detection is deliberately narrow: low-saturation (grey logo) pixels above a luma
threshold inside a corner box. Pass `--box x0,y0,x1,y1` to override detection and
`--mask-preview out.png` to look at what will be filled.

Usage:
    py -3 art_extraction/tools/clean_watermark.py import/workshop_interior.png --out client/assets/craft/workshop_bg.png --size 1920x1080
    py -3 art_extraction/tools/clean_watermark.py in.png --mask-preview %TEMP%/mask.png --dry-run
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

DEFAULT_BOX_FRACTION = (0.72, 0.68, 1.0, 1.0)  # corner box in relative coords
LUMA_THRESHOLD = 95
SATURATION_THRESHOLD = 30
DILATE_PX = 6
BLUR_RADIUS = 10
ITERATIONS = 120


def parse_box(value: str, size: tuple[int, int]) -> tuple[int, int, int, int]:
    frac = [float(part) for part in value.split(",")]
    if len(frac) != 4:
        raise SystemExit("--box needs x0,y0,x1,y1 (fractions of the image)")
    width, height = size
    return (
        int(frac[0] * width),
        int(frac[1] * height),
        int(frac[2] * width),
        int(frac[3] * height),
    )


def detect_mask(rgb: np.ndarray, box: tuple[int, int, int, int]) -> np.ndarray:
    """Boolean mask of the grey watermark inside ``box``."""
    x0, y0, x1, y1 = box
    crop = rgb[y0:y1, x0:x1].astype(np.int16)
    luma = crop.mean(axis=2)
    saturation = crop.max(axis=2) - crop.min(axis=2)
    local = (luma > LUMA_THRESHOLD) & (saturation < SATURATION_THRESHOLD)
    mask = np.zeros(rgb.shape[:2], dtype=bool)
    mask[y0:y1, x0:x1] = local
    return mask


def dilate(mask: np.ndarray, radius: int) -> np.ndarray:
    out = mask.copy()
    for _ in range(radius):
        grown = out.copy()
        grown[1:, :] |= out[:-1, :]
        grown[:-1, :] |= out[1:, :]
        grown[:, 1:] |= out[:, :-1]
        grown[:, :-1] |= out[:, 1:]
        out = grown
    return out


def inpaint(rgb: np.ndarray, mask: np.ndarray, radius: int, iterations: int) -> np.ndarray:
    """Diffusion fill: blur the whole frame, keep known pixels, repeat."""
    known = ~mask
    filled = rgb.astype(np.float32).copy()
    # Seed the hole with the mean of its own boundary so the first blur is stable.
    boundary = dilate(mask, 3) & known
    seed = rgb[boundary].mean(axis=0) if boundary.any() else rgb.mean(axis=0)
    filled[mask] = seed
    base = Image.fromarray(np.clip(filled, 0, 255).astype(np.uint8), "RGB")
    for _ in range(iterations):
        blurred = np.array(base.filter(ImageFilter.GaussianBlur(radius)), dtype=np.float32)
        filled[mask] = blurred[mask]
        base = Image.fromarray(np.clip(filled, 0, 255).astype(np.uint8), "RGB")
    # Keep a little grain so the patch does not read as a plastic smudge.
    noise = np.random.default_rng(7).normal(0, 2.0, size=(int(mask.sum()), 3))
    filled[mask] = np.clip(filled[mask] + noise, 0, 255)
    out = rgb.astype(np.float32).copy()
    out[mask] = filled[mask]
    return np.clip(out, 0, 255).astype(np.uint8)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--out", type=Path, help="output PNG (default: overwrite nothing)")
    parser.add_argument("--size", default="", help="resize to WxH after cleaning, e.g. 1920x1080")
    parser.add_argument("--box", default="", help="detection box as x0,y0,x1,y1 fractions")
    parser.add_argument("--mask-preview", type=Path, help="write the detected mask as a PNG")
    parser.add_argument("--dry-run", action="store_true", help="only report the mask size")
    args = parser.parse_args()

    image = Image.open(args.image).convert("RGB")
    rgb = np.array(image)
    box = (
        parse_box(args.box, image.size)
        if args.box
        else parse_box(",".join(str(v) for v in DEFAULT_BOX_FRACTION), image.size)
    )
    mask = dilate(detect_mask(rgb, box), DILATE_PX)
    count = int(mask.sum())
    print(f"{args.image.name}: {count} px marked inside {box}")
    if args.mask_preview:
        preview = rgb.copy()
        preview[mask] = (255, 0, 255)
        Image.fromarray(preview, "RGB").save(args.mask_preview)
        print(f"mask preview -> {args.mask_preview}")
    if args.dry_run:
        return 0
    if not args.out:
        parser.error("--out is required unless --dry-run is set")
    if count == 0:
        raise SystemExit("nothing detected: pass --box with the watermark area")

    cleaned = inpaint(rgb, mask, BLUR_RADIUS, ITERATIONS)
    result = Image.fromarray(cleaned, "RGB")
    if args.size:
        width, height = (int(part) for part in args.size.lower().split("x"))
        result = result.resize((width, height), Image.LANCZOS)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    result.save(args.out)
    print(f"wrote {args.out} ({result.size[0]}x{result.size[1]})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
