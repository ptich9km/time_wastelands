#!/usr/bin/env python3
"""Normalise over-elongated weapon icons to a readable icon aspect.

The Gauss/heavy and energy atlases came back with weapons drawn at roughly
3.5-6:1 (a long thin barrel in a wide panel). The cutter honours the sprite
contract (width capped to the canvas), so those figures land as slivers — a 5 px
tall bar is not an icon. Every shipped firearm icon is about 1.3-1.7:1
(AK-47 26x18 at the old 32 px canvas, 78x54 at the 96 px one).

This tool stretches the figure vertically until it reaches `--max-aspect`
(default 1.6), keeping the width. That is a deliberate distortion of the supplied
art: it makes the receiver, magazine and muzzle readable, but the weapon stops
being proportionally truthful. Prefer re-generating the sheet with a chunky
composition; use this only when the art is otherwise staying.

The output canvas defaults to the input size, so the pass works at 32 px, 96 px
or anything else without a flag. It is idempotent: after one run the aspect no
longer exceeds the cap.

Usage:
    py -3 art_extraction/tools/thicken_icons.py --dir client/assets/icons/equipment --only gauss_rifle,gauss_scout
    py -3 art_extraction/tools/thicken_icons.py --dir import/energy_plasma --max-aspect 1.6 --dry-run
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image

ALPHA_CUTOFF = 40


def figure_box(image: Image.Image) -> tuple[int, int, int, int] | None:
    alpha = np.array(image.convert("RGBA"))[..., 3]
    ys, xs = np.where(alpha > ALPHA_CUTOFF)
    if not len(xs):
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def thicken(
    image: Image.Image,
    max_aspect: float,
    canvas_size: tuple[int, int] | None = None,
) -> tuple[Image.Image, str]:
    """Return the normalised icon plus a one-line report.

    ``canvas_size`` defaults to the input size, so a 32x32 icon keeps its old
    behaviour and a 96x96 re-cut keeps the bigger frame.
    """
    source = image.convert("RGBA")
    box = figure_box(source)
    if box is None:
        return source, "empty"
    width = box[2] - box[0]
    height = box[3] - box[1]
    aspect = width / float(height)
    if aspect <= max_aspect:
        return source, f"{width}x{height} aspect {aspect:.2f} kept"
    target_h = max(1, int(round(width / max_aspect)))
    figure = source.crop(box).resize((width, target_h), Image.LANCZOS)
    canvas = Image.new("RGBA", canvas_size or source.size, (0, 0, 0, 0))
    canvas.paste(figure, ((canvas.width - width) // 2, (canvas.height - target_h) // 2), figure)
    return canvas, f"{width}x{height} aspect {aspect:.2f} -> {width}x{target_h}"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="*", type=Path)
    parser.add_argument("--dir", type=Path)
    parser.add_argument("--only", default="", help="comma-separated file stems for --dir")
    parser.add_argument("--max-aspect", type=float, default=1.6)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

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
        result, note = thicken(Image.open(path), args.max_aspect)
        if not args.dry_run and note.endswith(("kept",)) is False:
            result.save(path)
        print(f"{path.name}: {note}{' (dry run)' if args.dry_run else ''}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
