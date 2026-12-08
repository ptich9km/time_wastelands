#!/usr/bin/env python3
"""Add a 1 px light rim to a dark game icon so it separates from dark panels.

Some generated icons are honest to their reference but are dark-on-dark: the
stalker pair (black binoculars + steel knife) has almost no contrast against the
`#1a1614` slot and panel background at 32x32, and in the nearby rail it is drawn
at 16 px, where the binocular bodies dissolve completely. Repainting the source
would lose the art, so this tool only grows the silhouette by one pixel of a
light outline, the same trick `gold_variant.py` uses for golden mobs.

The output is a real asset, not a CSS filter: the client and the tests treat it
like any other 32x32 PNG. Everything stays inside the original canvas (the
figure is width-limited to 26 px, so one extra ring still leaves 2 px margins).

Usage:
    py -3 art_extraction/tools/icon_rim.py client/assets/icons/professions/stalker.png
    py -3 art_extraction/tools/icon_rim.py --dir client/assets/icons/professions
    py -3 art_extraction/tools/icon_rim.py --only stalker,trader
    py -3 art_extraction/tools/icon_rim.py --color 226,210,176 --alpha 150 in.png
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image

DEFAULT_COLOR = (226, 210, 176)  # bone, matches the palette anchor
DEFAULT_ALPHA = 150
ALPHA_CUTOFF = 0.25


def dilate(mask: np.ndarray) -> np.ndarray:
    """Grow a boolean mask by one pixel (4-neighbour), no wraparound."""
    out = mask.copy()
    out[1:, :] |= mask[:-1, :]
    out[:-1, :] |= mask[1:, :]
    out[:, 1:] |= mask[:, :-1]
    out[:, :-1] |= mask[:, 1:]
    return out


def add_rim(image: Image.Image, color=DEFAULT_COLOR, alpha: int = DEFAULT_ALPHA) -> Image.Image:
    """Return a copy of ``image`` with a 1 px light outline outside the figure."""
    sheet = np.array(image.convert("RGBA"), dtype=np.uint8)
    base_alpha = sheet[..., 3] > int(ALPHA_CUTOFF * 255)
    ring = dilate(base_alpha) & ~base_alpha
    if not ring.any():
        return image.convert("RGBA")
    out = sheet.copy()
    out[ring, 0:3] = color
    out[ring, 3] = alpha
    return Image.fromarray(out, "RGBA")


def process(path: Path, color, alpha: int, dry_run: bool) -> str:
    original = Image.open(path)
    rimmed = add_rim(original, color, alpha)
    if rimmed.size != original.size:
        raise SystemExit(f"{path}: rim changed the canvas ({original.size} -> {rimmed.size})")
    if not dry_run:
        rimmed.save(path)
    return f"{path.name}: {original.size[0]}x{original.size[1]} rimmed" + (" (dry run)" if dry_run else "")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="*", type=Path, help="PNG files to rim")
    parser.add_argument("--dir", type=Path, help="rim every *.png in this directory")
    parser.add_argument("--only", default="", help="comma-separated file stems, used with --dir")
    parser.add_argument("--color", default=",".join(str(c) for c in DEFAULT_COLOR))
    parser.add_argument("--alpha", type=int, default=DEFAULT_ALPHA)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    color = tuple(int(part) for part in args.color.split(","))
    if len(color) != 3:
        parser.error("--color needs R,G,B")

    targets = list(args.files)
    if args.dir:
        wanted = {name.strip() for name in args.only.split(",") if name.strip()}
        for path in sorted(args.dir.glob("*.png")):
            if wanted and path.stem not in wanted:
                continue
            targets.append(path)
    if not targets:
        parser.error("nothing to do: pass files, --dir or both")

    for path in targets:
        print(process(path, color, args.alpha, args.dry_run))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
