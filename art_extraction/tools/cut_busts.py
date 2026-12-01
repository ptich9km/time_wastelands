"""Cut a portrait atlas into tighter head-and-shoulders busts.

`cut-grid` fits each figure by height. That is right for full-body sprites, but
generated portrait panels often contain a head plus a long chest, so a plain
height fit shrinks the face to roughly half the size of the older NPC
portraits. This cutter trims every cell figure to a roughly square window from
the top of the head (keeping the face and shoulders, dropping the chest) and
then fits it to the shared 128x128 portrait contract.

Usage:
    py -3 art_extraction/tools/cut_busts.py import/atlas17_npc.png ^
        --out import/portraits_reserve --cols 4 --rows 2 ^
        --names soviet_quartermaster,usa_quartermaster,europe_quartermistress,china_quartermaster,reserve_caravan_guard,reserve_surgeon,reserve_spore_hermit,reserve_radio_operator
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image

import sprite_tools as st


def cut_busts(
    path: Path,
    out: Path,
    names: list[str],
    cols: int,
    rows: int,
    canvas: tuple[int, int] = (128, 128),
    figure_h: int = 112,
    feet_y: int = 119,
    aspect: float = 1.05,
    tol: float = 45.0,
) -> list[str]:
    rgb = np.array(Image.open(path).convert("RGB"))
    ref = st.corner_median(rgb)
    clean, alpha = st.sheet_alpha(rgb, ref, tol)
    cell_h, cell_w = rgb.shape[0] // rows, rgb.shape[1] // cols
    if len(names) > cols * rows:
        raise ValueError(f"expected at most {cols * rows} names, got {len(names)}")
    names = names + [""] * (cols * rows - len(names))
    out.mkdir(parents=True, exist_ok=True)
    written: list[str] = []
    for index, name in enumerate(names):
        if not name:
            continue
        cx, cy = index % cols, index // cols
        gx, gy = cx * cell_w, cy * cell_h
        cell_alpha = alpha[gy:gy + cell_h, gx:gx + cell_w]
        boxes = st.component_boxes(cell_alpha > 0.5, min_ratio=0.0005)
        if not boxes:
            print(f"WARNING {name}: cell {cx},{cy} is empty (grid misaligned?)")
            continue
        biggest = max(box["area"] for box in boxes)
        keep = [box for box in boxes if box["area"] >= biggest * 0.05]
        x0 = min(box["x0"] for box in keep)
        x1 = max(box["x1"] for box in keep)
        y0 = min(box["y0"] for box in keep)
        y1 = max(box["y1"] for box in keep)
        width = x1 - x0 + 1
        height = y1 - y0 + 1
        crop_h = min(height, round(width * aspect))
        crop = clean[gy + y0:gy + y0 + crop_h, gx + x0:gx + x1 + 1]
        crop_alpha = alpha[gy + y0:gy + y0 + crop_h, gx + x0:gx + x1 + 1]
        frame, stats = st.fit_frame(crop, crop_alpha, canvas, figure_h, feet_y)
        frame.save(out / f"{name}.png")
        written.append(name)
        print(
            f"{name}: source {width}x{height} -> crop {width}x{crop_h} "
            f"-> {stats['width']}x{stats['height']} -> {out / (name + '.png')}"
        )
    print(f"wrote {len(written)} busts to {out}")
    return written


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--cols", type=int, required=True)
    parser.add_argument("--rows", type=int, required=True)
    parser.add_argument("--names", required=True, help="comma-separated names, row-major")
    parser.add_argument("--canvas-w", type=int, default=128)
    parser.add_argument("--canvas-h", type=int, default=128)
    parser.add_argument("--figure-h", type=int, default=112)
    parser.add_argument("--feet-y", type=int, default=119)
    parser.add_argument("--aspect", type=float, default=1.05,
                        help="crop height = source width * aspect")
    args = parser.parse_args()
    names = [name.strip() for name in args.names.split(",") if name.strip()]
    written = cut_busts(
        args.image,
        args.out,
        names,
        args.cols,
        args.rows,
        (args.canvas_w, args.canvas_h),
        args.figure_h,
        args.feet_y,
        args.aspect,
    )
    return 0 if written else 1


if __name__ == "__main__":
    raise SystemExit(main())
