#!/usr/bin/env python3
"""Cut a Qwen profession-armor sheet into 96x96 runtime icons.

Supports the slot-row layout: 6 columns are the six sets, rows are head,
torso, jacket, legs, boots, plus an empty reserve/watermark row. Rows are found
by alpha projection with a small row gap; each row picks the smallest column
gap that yields six figures, so split boots and close jackets both work.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "art_extraction" / "tools"))
import sprite_tools as st  # noqa: E402

SLOTS = ["head", "torso", "jacket", "legs", "boots"]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("image", type=Path)
    parser.add_argument("--sets", required=True, help="comma-separated 6 set ids")
    parser.add_argument("--out", type=Path, default=ROOT / "client/assets/icons/equipment")
    parser.add_argument("--canvas", type=int, default=96)
    parser.add_argument("--figure-h", type=int, default=88)
    parser.add_argument("--layout", choices=("slots", "rows"), default="slots")
    args = parser.parse_args()

    set_ids = [entry.strip() for entry in args.sets.split(",") if entry.strip()]
    if len(set_ids) != 6:
        raise SystemExit(f"expected 6 set ids, got {len(set_ids)}")
    rgb = np.array(Image.open(args.image).convert("RGB"))
    ref = st.corner_median(rgb)
    clean, alpha = st.sheet_alpha(rgb, ref, 45.0)
    clean, alpha = st.despill_magenta(clean, alpha, fringe_only=True)
    fg = alpha > 0.5

    height = rgb.shape[0]
    if args.layout == "slots":
        row_runs = [
            r
            for r in st.merge_runs(st._runs(fg.any(axis=1)), 4)
            if r[1] - r[0] + 1 >= 20
        ]
        if len(row_runs) < 5:
            raise SystemExit(f"expected 5 item rows, found {len(row_runs)}")
        row_runs = row_runs[:5]
        targets = [(r, False) for r in row_runs]
    else:
        # Six set rows; split at the projection minima near equal boundaries,
        # because long coats can touch the neighbouring row by a few pixels.
        row_sum = fg.sum(axis=1)
        boundaries = [0]
        for index in range(1, 6):
            nominal = round(height * index / 6)
            lo = max(boundaries[-1] + 40, nominal - 70)
            hi = min(height - 40, nominal + 70)
            cut = lo + int(np.argmin(row_sum[lo:hi]))
            boundaries.append(cut)
        boundaries.append(height)
        targets = [
            ((boundaries[i] + max(0, 0), boundaries[i + 1] - 1), True)
            for i in range(6)
        ]
    args.out.mkdir(parents=True, exist_ok=True)
    written = []
    for row_index, (bounds, row_mode) in enumerate(targets):
        y0, y1 = bounds
        band = fg[y0:y1 + 1]
        col_runs = None
        for gap in range(2, 96, 2):
            runs = [
                r
                for r in st.merge_runs(st._runs(band.any(axis=0)), gap)
                if r[1] - r[0] + 1 >= 12
            ]
            if len(runs) == 6:
                col_runs = runs
                break
        if col_runs is None:
            raise SystemExit(f"row {row_index + 1}: could not isolate 6 columns")
        for col_index, (x0, x1) in enumerate(col_runs[:5]):
            sub = band[:, x0:x1 + 1]
            ys = np.where(sub.any(axis=1))[0]
            yy0 = y0 + int(ys.min())
            yy1 = y0 + int(ys.max())
            frame, stats = st.fit_frame(
                clean[yy0:yy1 + 1, x0:x1 + 1],
                alpha[yy0:yy1 + 1, x0:x1 + 1],
                (args.canvas, args.canvas),
                args.figure_h,
                args.canvas - 2,
                align="center",
            )
            name = (
                f"{set_ids[row_index]}_{SLOTS[col_index]}"
                if row_mode
                else f"{set_ids[col_index]}_{SLOTS[row_index]}"
            )
            frame.save(args.out / f"{name}.png")
            written.append((name, stats["width"], stats["height"]))
    print(f"wrote {len(written)} icons to {args.out}")
    for name, w, h in written[:5]:
        print(f"  {name}: {w}x{h}")


if __name__ == "__main__":
    main()
