"""Portable sprite-sheet extraction helpers.

Only Pillow and numpy are required. Run with: py -3 sprite_tools.py <command> ...
All comments and messages are kept in English by project convention.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

MAGENTA = np.array([255.0, 0.0, 255.0], dtype=np.float32)

CANVAS_W, CANVAS_H = 64, 64
FIGURE_H = 54
FEET_Y = 62
EDGE_MIN = 3
FEET_TOL = 14
MIN_GAP = 28
MIN_RATIO = 0.36
ROW_TOL = 50


# ---------------------------------------------------------------- segmentation

def magenta_mask(a: np.ndarray) -> np.ndarray:
    """Flat magenta detector; R and B are equal, so r-b cannot be used."""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (g < 110) & (r > 140) & (b > 140) & ((r - g) > 50)


def corner_median(a: np.ndarray, patch: int = 24) -> np.ndarray:
    """Background colour estimated from four corner patches."""
    h, w = a.shape[:2]
    p = min(patch, h, w)
    corners = np.concatenate([
        a[:p, :p].reshape(-1, 3), a[:p, -p:].reshape(-1, 3),
        a[-p:, :p].reshape(-1, 3), a[-p:, -p:].reshape(-1, 3)])
    return np.median(corners, axis=0).astype(np.float32)


def flood_border(seed: np.ndarray) -> np.ndarray:
    """4-connected flood fill from every pixel on the canvas border."""
    h, w = seed.shape
    seen = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if seed[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if seed[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and seed[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))
    return seen


def sheet_alpha(rgb: np.ndarray, ref: np.ndarray, tol: float = 45.0,
                dark_magenta_key: bool = True):
    """Extract alpha and unmixed RGB from a sheet on a magenta background.

    Only the anti-aliased rim is unmixed. Interior pixels are opaque by
    definition, and the old version ran the projection on them too: any pixel
    brighter than the sheet average projected to alpha < 1 and then got divided
    by it, which pushed colours away from magenta — i.e. it tinted the whole
    sprite green and crushed blue. The matte is now a distance ratio against a
    robust object-to-background distance, and the interior keeps its own colour.
    """
    a = rgb.astype(np.float32)
    dist = np.sqrt(((a - ref) ** 2).sum(axis=2))
    dark_magenta = ((a[..., 1] < a[..., 2] - 25) & ((a[..., 0] - a[..., 1]) > 60)
                    & ((a[..., 0] - a[..., 2]) > -20))
    near = (dist <= tol) | (dark_magenta_key & dark_magenta)
    seen = flood_border(near)
    core = (~seen) & (~near)
    alpha = core.astype(np.float32)
    if int(core.sum()) > 8:
        # Object-to-background distance: the 80th percentile of opaque pixels is
        # far enough from the key colour to act as the "fully covered" mark.
        d_ref = max(float(np.percentile(dist[core], 80)), 1.0)
        alpha = np.clip(dist / d_ref, 0.0, 1.0)
        alpha[seen] = 0.0
        alpha[core] = 1.0
        tt = np.maximum(alpha[..., None], 1e-3)
        # alpha == 1 in the interior, so (a - 0 * ref) / 1 leaves colours as is.
        clean = np.clip((a - (1.0 - tt) * ref) / tt, 0, 255)
    else:
        clean = a.copy()
    return clean, alpha


def despill_magenta(clean: np.ndarray, alpha: np.ndarray,
                    fringe_only: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """Drop magenta-tinted shadow and fringe left by a dark chroma background.

    Some generators return a dark magenta (#BC406C-ish) instead of #FF00FF,
    and the prop shadow blends into it. The shadow shares the magenta hue at
    every brightness, so a colour-distance key alone keeps a purple halo.
    Any pixel where both R and B sit clearly above G is a chroma/shadow pixel,
    not a wasteland prop colour (rust has high R but low B).
    """
    a = clean.astype(np.int16)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    magenta = ((r - g > 22) & (b - g > 10) & (r > 45) & (b > 30)
               & ((r - b) > -20))
    if fringe_only:
        # Violet/plasma interiors are opaque: only the anti-aliased rim is
        # background bleed. A full pass would punch holes through the cores.
        magenta &= alpha < 0.5
    out_alpha = alpha.copy()
    out_alpha[magenta] = 0.0
    return clean, out_alpha


def neutralize_red_ground(clean: np.ndarray, alpha: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Remove the pink/magenta cast from baked dirt and shadow around a prop.

    The image generators often paint a ground shadow onto the chroma backdrop.
    The result is opaque reddish-brown, so the magenta matte and ``--despill``
    alone leave a pink rim when the prop is composited over a dark scene.
    Neutralize low-saturation red-brown pixels while keeping saturated flags
    and rust (their blue channel is far below green) intact.
    """
    out = clean.copy()
    r, g, b = out[..., 0].astype(np.int16), out[..., 1].astype(np.int16), out[..., 2].astype(np.int16)
    ground = (alpha > 0) & (g > 40) & ((r - g) > 10) & ((b - g) > -20)
    out[..., 0] = np.where(ground, np.minimum(255, g + 7), r).astype(np.uint8)
    out[..., 2] = np.where(ground, np.maximum(0, g - 5), b).astype(np.uint8)
    return out, alpha


def label_components(mask: np.ndarray) -> tuple[np.ndarray, int]:
    """4-connected component labelling with an explicit stack."""
    m = mask > 0.35
    h, w = m.shape
    labels = np.zeros((h, w), dtype=np.int32)
    count = 0
    for y in range(h):
        for x in range(w):
            if not m[y, x] or labels[y, x]:
                continue
            count += 1
            stack = [(y, x)]
            labels[y, x] = count
            while stack:
                cy, cx = stack.pop()
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and m[ny, nx] and not labels[ny, nx]:
                        labels[ny, nx] = count
                        stack.append((ny, nx))
    return labels, count


def component_boxes(mask: np.ndarray, min_ratio: float = 0.08) -> list[dict]:
    """Bounding boxes of components heavier than a fraction of the largest."""
    labels, count = label_components(mask)
    if count == 0:
        return []
    areas = np.bincount(labels.ravel(), minlength=count + 1)
    areas[0] = 0
    cutoff = max(1.0, float(areas.max()) * min_ratio)
    boxes = []
    for i in range(1, count + 1):
        if areas[i] < cutoff:
            continue
        ys, xs = np.where(labels == i)
        boxes.append({"y0": int(ys.min()), "y1": int(ys.max()),
                      "x0": int(xs.min()), "x1": int(xs.max()),
                      "area": int(areas[i])})
    boxes.sort(key=lambda b: (b["y0"], b["x0"]))
    return boxes


def rows_by_feet(boxes: list[dict], tol: float = ROW_TOL) -> list[list[dict]]:
    """Group components by their feet line, not by vertical overlap."""
    rows: list[dict] = []
    for b in sorted(boxes, key=lambda t: t["y1"]):
        best, best_d = None, None
        for row in rows:
            d = abs(b["y1"] - row["feet"])
            if d <= tol and (best_d is None or d < best_d):
                best, best_d = row, d
        if best is None:
            rows.append({"feet": b["y1"], "boxes": [b]})
        else:
            n = len(best["boxes"])
            best["feet"] = int((best["feet"] * n + b["y1"]) / (n + 1))
            best["boxes"].append(b)
    return [row["boxes"] for row in rows]


def body_height(alpha: np.ndarray) -> int:
    """Height of the solid figure; thin staffs and tails do not count."""
    widths = (alpha > 0.5).sum(axis=1)
    if widths.max() <= 0:
        return 0
    keep = np.where(widths >= 0.25 * widths.max())[0]
    return int(keep[-1] - keep[0] + 1) if keep.size else 0


# ------------------------------------------------------------------- transform

def resize_premultiplied(rgba: np.ndarray, size: tuple[int, int],
                         resample=Image.Resampling.BOX) -> np.ndarray:
    """Premultiply, resize, unpremultiply; keeps magenta out of clean pixels."""
    arr = rgba.astype(np.float32)
    a = arr[..., 3:4] / 255.0
    premul = np.concatenate([arr[..., :3] * a, arr[..., 3:4]], axis=2)
    small = np.array(Image.fromarray(np.clip(premul, 0, 255).astype(np.uint8), "RGBA")
                     .resize(size, resample)).astype(np.float32)
    a2 = small[..., 3:4] / 255.0
    rgb = np.where(a2 > 0.002, small[..., :3] / np.maximum(a2, 1e-3), 0.0)
    return np.concatenate([np.clip(rgb, 0, 255), small[..., 3:4]], axis=2)


def drop_small_fragments(rgba: np.ndarray, min_ratio: float = 0.15) -> int:
    """Remove fragments created by the resize itself, after downscaling."""
    mask = rgba[..., 3] > 32
    labels, count = label_components(mask)
    if count <= 1:
        return 0
    areas = np.bincount(labels.ravel(), minlength=count + 1)
    areas[0] = 0
    keep = areas >= areas.max() * min_ratio
    keep[0] = False
    removed = int(np.count_nonzero(mask & ~keep[labels]))
    rgba[~keep[labels], 3] = 0
    return removed


def fit_frame(clean: np.ndarray, alpha: np.ndarray,
              canvas: tuple[int, int] = (CANVAS_W, CANVAS_H),
              figure_h: int = FIGURE_H, feet_y: int = FEET_Y,
              resample=Image.Resampling.BOX, align: str = "bottom"):
    """Scale to the figure contract and paste with the feet on the baseline.

    ``align="center"`` is for item icons: horizontal weapons are width-limited,
    so bottom alignment would leave most of the 32x32 cell empty above them.
    """
    h = body_height(alpha)
    ys, xs = np.where(alpha > 0.5)
    if h <= 0:
        h = int(ys.max() - ys.min() + 1) if ys.size else 1
    w = int(xs.max() - xs.min() + 1) if xs.size else 1
    # Keep the required margin on both sides of the exported frame.
    max_w = canvas[0] - 2 * EDGE_MIN
    scale = min(figure_h / float(h), max_w / float(w))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    src = np.dstack([np.clip(clean, 0, 255), np.clip(alpha * 255.0, 0, 255)])
    small = resize_premultiplied(src, (nw, nh), resample)
    a = small[..., 3:4] / 255.0
    a = np.where(a < 0.25, 0.0, np.minimum(1.0, a * 1.35))
    small[..., 3:4] = np.clip(a * 255.0, 0, 255).astype(np.float32)
    removed = drop_small_fragments(small)
    cell = Image.new("RGBA", canvas, (0, 0, 0, 0))
    frame = Image.fromarray(np.clip(small, 0, 255).astype(np.uint8), "RGBA")
    y = (canvas[1] - nh) // 2 if align == "center" else feet_y - nh
    cell.paste(frame, ((canvas[0] - nw) // 2, y), frame)
    return cell, {"width": nw, "height": nh, "fragments_removed": removed}


# ---------------------------------------------------------------------- checks

def _runs(active: np.ndarray) -> list[tuple[int, int]]:
    runs: list[tuple[int, int]] = []
    start = -1
    for x, v in enumerate(active):
        if v and start < 0:
            start = x
        elif not v and start >= 0:
            runs.append((start, x - 1))
            start = -1
    if start >= 0:
        runs.append((start, len(active) - 1))
    return runs


def merge_runs(runs: list[tuple[int, int]], max_gap: int = 12) -> list[tuple[int, int]]:
    """Join runs separated by a tiny gap (detached muzzle flash, thin prop)."""
    if not runs:
        return []
    merged = [list(runs[0])]
    for start, end in runs[1:]:
        if start - merged[-1][1] - 1 <= max_gap:
            merged[-1][1] = end
        else:
            merged.append([start, end])
    return [(start, end) for start, end in merged]


def preflight(path: Path, expect: int = 4, min_gap: int = MIN_GAP,
              feet_tol: int = FEET_TOL, edge_min: int = EDGE_MIN,
              min_ratio: float = MIN_RATIO, min_figure_h: int = 0) -> dict:
    """Check a raw sheet before paying for the rest of a batch."""
    a = np.array(Image.open(path).convert("RGB")).astype(np.float32)
    bgm = magenta_mask(a)
    fg = ~bgm
    h, w = fg.shape
    lines: list[str] = []
    checks: dict[str, bool] = {}

    bg_pixels = a[bgm]
    spread = float(bg_pixels.std(axis=0).max()) if bg_pixels.size else 999.0
    checks["background"] = bool(bg_pixels.size) and spread < 26
    lines.append(f"background: {bgm.mean()*100:.0f}% of canvas, channel sd={spread:.1f}")

    cols = fg.sum(axis=0)
    runs = _runs(cols >= 3)
    if min_figure_h > 0:
        kept = []
        for x0, x1 in runs:
            ys, _ = np.where(fg[:, x0:x1 + 1])
            if ys.size and int(ys.max() - ys.min() + 1) >= min_figure_h:
                kept.append((x0, x1))
        runs = kept
    gaps = [runs[i + 1][0] - runs[i][1] - 1 for i in range(len(runs) - 1)]
    checks["figures"] = len(runs) == expect
    checks["gaps"] = (not gaps) or min(gaps) >= min_gap
    lines.append(f"figures: {len(runs)} (expected {expect}), gaps: {gaps or '-'}")

    shadow_max, feet, pads, ratios = 0.0, [], [], []
    for x0, x1 in runs:
        ys, _ = np.where(fg[:, x0:x1 + 1])
        if ys.size == 0:
            continue
        foot = int(ys.max())
        feet.append(foot)
        pads.append((x0, int(ys.min()), w - 1 - x1, h - 1 - foot))
        band = a[foot + 3:foot + 26, x0:x1 + 1]
        if band.size:
            dark = (band[..., 0] < 140) & (band[..., 1] < 110)
            shadow_max = max(shadow_max, float(dark.sum()) / dark.size)
        sub = fg[:, x0:x1 + 1]
        yy, xx = np.where(sub)
        if yy.size:
            cw = int(xx.max() - xx.min() + 1)
            ch = int(yy.max() - yy.min() + 1)
            ratios.append(cw / max(1, ch))
    checks["shadow"] = shadow_max < 0.06
    lines.append(f"shadow: worst band {shadow_max*100:.0f}% dark pixels")

    spread_feet = (max(feet) - min(feet)) if feet else 999
    checks["feet_line"] = spread_feet <= feet_tol
    lines.append(f"feet line: spread {spread_feet}px (max {feet_tol})")

    edge = min((min(p) for p in pads), default=0)
    checks["edge"] = bool(pads) and edge >= edge_min
    lines.append(f"edge margin: worst {edge}px (min {edge_min})")

    worst_ratio = min(ratios, default=0.0)
    checks["thickness"] = bool(ratios) and worst_ratio >= min_ratio
    lines.append(f"thickness: worst w/h {worst_ratio:.2f} (min {min_ratio:.2f})")

    ok = all(checks.values())
    for line in lines:
        print("  " + line)
    failed = [k for k, v in checks.items() if not v]
    print(f"PREFLIGHT {'PASS' if ok else 'FAIL'}" + (f"; failed: {', '.join(failed)}" if failed else ""))
    return {"ok": ok, "checks": checks, "lines": lines, "figures": len(runs)}


def layout_report(path: Path) -> dict:
    """Measure the real panel layout of a raw sheet."""
    a = np.array(Image.open(path).convert("RGB")).astype(np.float32)
    fg = ~magenta_mask(a)
    runs = _runs(fg.sum(axis=0) >= 3)
    gaps = [runs[i + 1][0] - runs[i][1] - 1 for i in range(len(runs) - 1)]
    rows = fg.sum(axis=1) >= 5
    bands = _runs(rows)
    print(f"columns: {len(runs)}, bands: {len(bands)}")
    print(f"gaps: {gaps or '-'}")
    print(f"bands y: {bands}")
    for i, (x0, x1) in enumerate(runs):
        ys, _ = np.where(fg[:, x0:x1 + 1])
        if ys.size:
            print(f"  panel {i}: x={x0}..{x1} y={ys.min()}..{ys.max()} "
                  f"margins L={x0} R={a.shape[1]-1-x1} T={ys.min()} B={a.shape[0]-1-ys.max()}")
    return {"columns": len(runs), "gaps": gaps, "bands": bands}


# ------------------------------------------------------------------ utilities

def contact_sheet(paths: list[Path], out: Path, columns: int = 4,
                  cell: int = 128) -> None:
    """Build a nearest-neighbour contact sheet over a checkerboard."""
    if not paths:
        raise ValueError("no input frames")
    rows = (len(paths) + columns - 1) // columns
    sheet = Image.new("RGB", (columns * cell, rows * cell), (32, 32, 32))
    draw = ImageDraw.Draw(sheet)
    tile = max(4, cell // 8)
    for ry in range(rows):
        for rx in range(columns):
            for ty in range(0, cell, tile):
                for tx in range(0, cell, tile):
                    base = 190 if ((tx // tile + ty // tile) % 2 == 0) else 140
                    draw.rectangle((rx * cell + tx, ry * cell + ty,
                                    rx * cell + tx + tile, ry * cell + ty + tile),
                                   fill=(base, base, base))
    for i, path in enumerate(paths):
        img = Image.open(path).convert("RGBA")
        img.thumbnail((cell - 8, cell - 8), Image.Resampling.NEAREST)
        x = (i % columns) * cell + (cell - img.width) // 2
        y = (i // columns) * cell + (cell - img.height) // 2
        sheet.paste(img, (x, y), img)
        draw.text(((i % columns) * cell + 3, (i // columns) * cell + 3), str(i), fill=(255, 80, 80))
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)
    print(f"contact sheet: {out} ({len(paths)} frames)")


def check_frames(directory: Path, expect: int = 4,
                 canvas: tuple[int, int] = (CANVAS_W, CANVAS_H),
                 figure_h: int = FIGURE_H, edge_min: int = EDGE_MIN,
                 height_jitter: int = 6) -> bool:
    """Check exported frames: count, size, margins and height stability."""
    paths = sorted(p for p in directory.glob("*.png") if not p.name.startswith("_"))
    ok = True
    if expect and len(paths) != expect:
        print(f"FAIL frame count: {len(paths)} (expected {expect})")
        ok = False
    heights = []
    for path in paths:
        img = Image.open(path).convert("RGBA")
        if img.size != canvas:
            print(f"FAIL size: {path.name} {img.size} (expected {canvas})")
            ok = False
        a = np.array(img)[..., 3] > 32
        ys, xs = np.where(a)
        if not ys.size:
            print(f"FAIL empty frame: {path.name}")
            ok = False
            continue
        margins = (xs.min(), ys.min(), img.width - 1 - xs.max(), img.height - 1 - ys.max())
        if min(margins) < edge_min:
            print(f"FAIL edge margin {min(margins)}px: {path.name}")
            ok = False
        heights.append(int(ys.max() - ys.min() + 1))
    if heights and (max(heights) - min(heights)) > height_jitter:
        print(f"FAIL height jitter: {min(heights)}..{max(heights)}px "
              f"(max {height_jitter}, target {figure_h})")
        ok = False
    print(f"CHECK {'PASS' if ok else 'FAIL'}: {len(paths)} frames in {directory}")
    return ok


def cut_sheet(path: Path, out: Path, prefix: str = "frame", panels: int = 4,
              canvas: tuple[int, int] = (CANVAS_W, CANVAS_H),
              figure_h: int = FIGURE_H, feet_y: int = FEET_Y,
              min_figure_h: int = 8, tol: float = 45.0,
              min_component_ratio: float = 0.08, align: str = "bottom") -> dict:
    """Detect panels, extract them and export contract-sized RGBA frames."""
    rgb = np.array(Image.open(path).convert("RGB"))
    ref = corner_median(rgb)
    clean, alpha = sheet_alpha(rgb, ref, tol)
    boxes = component_boxes(alpha, min_component_ratio)
    boxes = [b for b in boxes if b["y1"] - b["y0"] + 1 >= min_figure_h]
    rows = rows_by_feet(boxes)
    if not rows:
        raise ValueError(f"no figures found in {path}")
    row = max(rows, key=lambda r: sum(b["area"] for b in r))
    row.sort(key=lambda b: b["x0"])
    print(f"cut: {len(row)} panels from row y={min(b['y0'] for b in row)}.."
          f"{max(b['y1'] for b in row)}")
    if panels and len(row) != panels:
        print(f"WARNING expected {panels} panels, found {len(row)}")

    out.mkdir(parents=True, exist_ok=True)
    report = []
    for i, b in enumerate(row):
        clean_crop = clean[b["y0"]:b["y1"] + 1, b["x0"]:b["x1"] + 1]
        alpha_crop = alpha[b["y0"]:b["y1"] + 1, b["x0"]:b["x1"] + 1]
        frame, stats = fit_frame(clean_crop, alpha_crop, canvas, figure_h, feet_y,
                                 align=align)
        name = f"{prefix}_{i:02d}.png"
        frame.save(out / name)
        report.append({"file": name, "source_box": [b["x0"], b["y0"], b["x1"], b["y1"]], **stats})
    meta = {"source": str(path), "background_rgb": ref.tolist(),
            "canvas": list(canvas), "figure_height": figure_h, "feet_y": feet_y,
            "frames": report}
    (out / "_report.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    contact_sheet(sorted(out.glob("*.png")), out / "_contact.png")
    print(f"wrote {len(report)} frames to {out}")
    return meta


def cut_grid(path: Path, out: Path, names: list[str], cols: int, rows: int,
             canvas: tuple[int, int] = (CANVAS_W, CANVAS_H),
             figure_h: int = FIGURE_H, feet_y: int = FEET_Y,
             tol: float = 45.0, min_ratio: float = 0.03,
             keep_ratio: float = 0.05, align: str = "bottom",
             despill: bool = False, neutralize_ground: bool = False,
             despill_fringe: bool = False, keep_magenta: bool = False) -> dict:
    """Cut a fixed grid atlas cell by cell, writing ``<name>.png`` per cell.

    ``cut_sheet`` follows the widest row of figures, which is right for single
    strip sheets but wrong for multi-row grids (atlases 8A/8B/9 are 4x3, 4x2 and
    4x5). Here the cell is the unit: every cell gets its own alpha extraction,
    small detached fragments are dropped, and the remaining figure is fitted to
    the same canvas contract. Empty cells are skipped, so trailing slots need no
    placeholder names beyond the list itself.
    """
    rgb = np.array(Image.open(path).convert("RGB"))
    if len(names) > cols * rows:
        raise ValueError(f"expected at most {cols * rows} names, got {len(names)}")
    # Trailing cells may stay unnamed: atlas 8A has 10 figures in 12 cells.
    names = names + [""] * (cols * rows - len(names))
    cell_h, cell_w = rgb.shape[0] // rows, rgb.shape[1] // cols
    out.mkdir(parents=True, exist_ok=True)
    written = []
    empty = []
    for index, name in enumerate(names):
        if not name:
            continue
        cx, cy = index % cols, index // cols
        cell = rgb[cy * cell_h:(cy + 1) * cell_h, cx * cell_w:(cx + 1) * cell_w]
        ref = corner_median(cell)
        clean, alpha = sheet_alpha(cell, ref, tol, dark_magenta_key=not keep_magenta)
        if despill:
            clean, alpha = despill_magenta(clean, alpha)
        elif despill_fringe:
            clean, alpha = despill_magenta(clean, alpha, fringe_only=True)
        if neutralize_ground:
            clean, alpha = neutralize_red_ground(clean, alpha)
        boxes = component_boxes(alpha > 0.5, min_ratio=min_ratio)
        if not boxes:
            print(f"WARNING {name}: cell {cx},{cy} is empty (grid misaligned?)")
            empty.append(name)
            continue
        biggest = max(b["area"] for b in boxes)
        keep = [b for b in boxes if b["area"] >= biggest * keep_ratio]
        x0 = min(b["x0"] for b in keep)
        y0 = min(b["y0"] for b in keep)
        x1 = max(b["x1"] for b in keep)
        y1 = max(b["y1"] for b in keep)
        frame, stats = fit_frame(clean[y0:y1 + 1, x0:x1 + 1],
                                 alpha[y0:y1 + 1, x0:x1 + 1],
                                 canvas, figure_h, feet_y, align=align)
        frame.save(out / f"{name}.png")
        written.append({"name": name, "cell": [cx, cy], **stats})
        print(f"{name}: {stats['width']}x{stats['height']} -> {out / (name + '.png')}")
    meta = {"source": str(path), "cols": cols, "rows": rows,
            "canvas": list(canvas), "figure_height": figure_h,
            "feet_y": feet_y, "align": align, "frames": written, "empty": empty}
    print(f"wrote {len(written)} frames to {out}")
    return meta


def cut_rows(path: Path, out: Path, names: list[str], rows: int,
             canvas: tuple[int, int] = (CANVAS_W, CANVAS_H),
             figure_h: int = FIGURE_H, feet_y: int = FEET_Y,
             tol: float = 45.0, max_gap: int = 12,
             align: str = "bottom",
             despill_fringe: bool = False,
             row_gap: int = 4) -> dict:
    """Cut a multi-row atlas by projected row/column gaps, not fixed cells.

    Fixed-grid cells fail when the generated figures are not aligned to the
    nominal grid: a neighbour's arm enters the cell and becomes part of the
    bounding box, so the real figure is squeezed. This cutter splits the sheet
    into horizontal bands first, then splits every band on empty columns. It is
    the right command for 6x6 player atlases; ``cut-grid`` stays for older
    atlases whose cells are genuinely aligned.
    """
    if rows <= 0 or len(names) % rows != 0:
        raise ValueError(f"names must be divisible by rows, got {len(names)} and {rows}")
    cols = len(names) // rows
    rgb = np.array(Image.open(path).convert("RGB"))
    ref = corner_median(rgb)
    clean, alpha = sheet_alpha(rgb, ref, tol)
    if despill_fringe:
        clean, alpha = despill_magenta(clean, alpha, fringe_only=True)
    fg = alpha > 0.5

    row_runs = [r for r in merge_runs(_runs(fg.any(axis=1)), row_gap)
                if r[1] - r[0] + 1 >= 20]
    if len(row_runs) != rows:
        raise ValueError(f"expected {rows} rows, found {len(row_runs)} in {path}")

    out.mkdir(parents=True, exist_ok=True)
    written = []
    for row_index, (y0, y1) in enumerate(row_runs):
        band = fg[y0:y1 + 1]
        col_runs = [r for r in merge_runs(_runs(band.any(axis=0)), max_gap)
                    if r[1] - r[0] + 1 >= 8]
        if len(col_runs) != cols:
            raise ValueError(
                f"row {row_index + 1}: expected {cols} columns, found {len(col_runs)}"
            )
        for col_index, (x0, x1) in enumerate(col_runs):
            sub = band[:, x0:x1 + 1]
            ys = np.where(sub.any(axis=1))[0]
            yy0 = y0 + int(ys.min())
            yy1 = y0 + int(ys.max())
            frame, stats = fit_frame(
                clean[yy0:yy1 + 1, x0:x1 + 1],
                alpha[yy0:yy1 + 1, x0:x1 + 1],
                canvas, figure_h, feet_y,
                align=align,
            )
            name = names[row_index * cols + col_index]
            file = f"{name}.png"
            frame.save(out / file)
            written.append({"name": name, "row": row_index + 1,
                            "column": col_index + 1,
                            "source_box": [x0, yy0, x1, yy1], **stats})
            print(f"{name}: {stats['width']}x{stats['height']} -> {out / file}")
    print(f"wrote {len(written)} frames to {out}")
    return {"source": str(path), "rows": rows, "columns": cols,
            "canvas": list(canvas), "figure_height": figure_h,
            "feet_y": feet_y, "frames": written}


def bake_shadow(paths: list[Path], dx: int, dy: int, blur: int,
                alpha: float = 0.55) -> int:
    """Composite a soft drop shadow under each sprite, in place.

    The runtime CSS carried `filter: drop-shadow(...)` on every map stamp and
    marker; repaint of 300+ filtered images every frame was measurable. The
    shadow is baked into the PNG once, and the CSS filter is removed. Shadows
    stay inside the frame because the sprite never fills the full canvas.
    """
    from PIL import ImageFilter
    changed = 0
    for path in expand_inputs(paths):
        img = Image.open(path).convert("RGBA")
        alpha_ch = img.getchannel("A")
        shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
        black = Image.new("RGBA", img.size, (0, 0, 0, int(255 * alpha)))
        shadow.paste(black, (dx, dy), alpha_ch)
        if blur > 0:
            shadow = shadow.filter(ImageFilter.GaussianBlur(blur))
        # Shadow under the sprite: composite shadow first, then the sprite.
        out = Image.alpha_composite(shadow, img)
        out.save(path)
        changed += 1
    return changed


def expand_inputs(paths: list[Path]) -> list[Path]:
    """Expand shell-style wildcards for native-callers that do not glob."""
    out: list[Path] = []
    for path in paths:
        text = str(path)
        if any(ch in text for ch in "*?["):
            parent = path.parent if str(path.parent) else Path(".")
            out.extend(sorted(parent.glob(path.name)))
        else:
            out.append(path)
    return [p for p in out if not p.name.startswith("_")]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Portable sprite-sheet extraction helpers")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("preflight", help="check a raw sheet before cutting")
    p.add_argument("image", type=Path)
    p.add_argument("--panels", type=int, default=4)
    p.add_argument("--min-gap", type=int, default=MIN_GAP)
    p.add_argument("--min-ratio", type=float, default=MIN_RATIO)
    p.add_argument("--min-figure-h", type=int, default=0)

    p = sub.add_parser("layout", help="measure the real panel grid")
    p.add_argument("image", type=Path)

    p = sub.add_parser("cut", help="cut panels into contract-sized PNG frames")
    p.add_argument("image", type=Path)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--prefix", default="frame")
    p.add_argument("--panels", type=int, default=4)
    p.add_argument("--canvas-w", type=int, default=CANVAS_W)
    p.add_argument("--canvas-h", type=int, default=CANVAS_H)
    p.add_argument("--figure-h", type=int, default=FIGURE_H)
    p.add_argument("--feet-y", type=int, default=FEET_Y)
    p.add_argument("--min-figure-h", type=int, default=8)
    p.add_argument("--tol", type=float, default=45.0)
    p.add_argument("--align", choices=("bottom", "center"), default="bottom")

    p = sub.add_parser("cut-rows", help="cut a multi-row atlas by projected gaps")
    p.add_argument("image", type=Path)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--rows", type=int, required=True)
    p.add_argument("--names", required=True,
                   help="comma-separated file names, row-major")
    p.add_argument("--canvas-w", type=int, default=CANVAS_W)
    p.add_argument("--canvas-h", type=int, default=CANVAS_H)
    p.add_argument("--figure-h", type=int, default=FIGURE_H)
    p.add_argument("--feet-y", type=int, default=FEET_Y)
    p.add_argument("--tol", type=float, default=45.0)
    p.add_argument("--gap", type=int, default=12,
                   help="merge gaps up to this many pixels inside one figure")
    p.add_argument("--row-gap", type=int, default=4,
                   help="vertical gap allowed between separate rows")
    p.add_argument("--align", choices=("bottom", "center"), default="bottom")
    p.add_argument("--despill-fringe", action="store_true",
                   help="clear only semi-transparent magenta fringe")

    p.add_argument("--keep-magenta-object", action="store_true",
                   help="disable the dark-magenta heuristic: sheets whose "
                        "objects are themselves bright pink (psi brains)")

    p = sub.add_parser("cut-grid", help="cut a fixed multi-row grid cell by cell")
    p.add_argument("image", type=Path)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--cols", type=int, required=True)
    p.add_argument("--rows", type=int, required=True)
    p.add_argument("--names", required=True,
                   help="comma-separated file names, one per cell, row-major")
    p.add_argument("--canvas-w", type=int, default=CANVAS_W)
    p.add_argument("--canvas-h", type=int, default=CANVAS_H)
    p.add_argument("--figure-h", type=int, default=FIGURE_H)
    p.add_argument("--feet-y", type=int, default=FEET_Y)
    p.add_argument("--tol", type=float, default=45.0)
    p.add_argument("--align", choices=("bottom", "center"), default="bottom")
    p.add_argument("--keep-magenta-object", action="store_true",
                   help="disable the dark-magenta heuristic: sheets whose "
                        "objects are themselves bright pink (psi brains)")
    p.add_argument("--despill", action="store_true",
                   help="remove magenta-tinted shadow/fringe (dark chroma atlases)")
    p.add_argument("--despill-fringe", action="store_true",
                   help="clear only semi-transparent magenta fringe; keeps opaque "
                        "violet/plasma interiors intact")
    p.add_argument("--neutralize-ground", action="store_true",
                   help="neutralize baked red-brown ground/shadow fringe")

    p = sub.add_parser("check", help="validate exported frames")
    p.add_argument("directory", type=Path)
    p.add_argument("--expect", type=int, default=4)
    p.add_argument("--canvas-w", type=int, default=CANVAS_W)
    p.add_argument("--canvas-h", type=int, default=CANVAS_H)
    p.add_argument("--figure-h", type=int, default=FIGURE_H)
    p.add_argument("--edge-min", type=int, default=EDGE_MIN)
    p.add_argument("--height-jitter", type=int, default=6)

    p = sub.add_parser("sheet", help="build a contact sheet from PNG frames")
    p.add_argument("images", type=Path, nargs="+")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--columns", type=int, default=4)
    p.add_argument("--cell", type=int, default=128)

    p = sub.add_parser("bake-shadow",
                       help="bake a soft drop shadow into sprites, in place")
    p.add_argument("images", type=Path, nargs="+")
    p.add_argument("--dx", type=int, default=2)
    p.add_argument("--dy", type=int, default=3)
    p.add_argument("--blur", type=int, default=2)
    p.add_argument("--alpha", type=float, default=0.55)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "preflight":
        result = preflight(args.image, args.panels, args.min_gap,
                           min_ratio=args.min_ratio, min_figure_h=args.min_figure_h)
        return 0 if result["ok"] else 1
    if args.command == "layout":
        layout_report(args.image)
        return 0
    if args.command == "cut":
        cut_sheet(args.image, args.out, args.prefix, args.panels,
                  (args.canvas_w, args.canvas_h), args.figure_h, args.feet_y,
                  args.min_figure_h, args.tol, align=args.align)
        return 0
    if args.command == "cut-rows":
        names = [n.strip() for n in args.names.split(",") if n.strip()]
        cut_rows(args.image, args.out, names, args.rows,
                 (args.canvas_w, args.canvas_h), args.figure_h, args.feet_y,
                 args.tol, args.gap, align=args.align,
                 despill_fringe=getattr(args, "despill_fringe", False),
                 row_gap=getattr(args, "row_gap", 4))
        return 0
    if args.command == "cut-grid":
        names = [n.strip() for n in args.names.split(",") if n.strip()]
        meta = cut_grid(args.image, args.out, names, args.cols, args.rows,
                        (args.canvas_w, args.canvas_h), args.figure_h, args.feet_y,
                        args.tol, align=args.align, despill=args.despill,
                        despill_fringe=getattr(args, "despill_fringe", False),
                        neutralize_ground=args.neutralize_ground,
                        keep_magenta=getattr(args, "keep_magenta_object", False))
        return 1 if meta["empty"] else 0
    if args.command == "check":
        ok = check_frames(args.directory, args.expect,
                          (args.canvas_w, args.canvas_h), args.figure_h,
                          args.edge_min, args.height_jitter)
        return 0 if ok else 1
    if args.command == "sheet":
        images = expand_inputs(args.images)
        if not images:
            print("FAIL no frames matched the input pattern")
            return 1
        contact_sheet(images, args.out, args.columns, args.cell)
        return 0
    if args.command == "bake-shadow":
        changed = bake_shadow(args.images, args.dx, args.dy, args.blur, args.alpha)
        print(f"bake-shadow: {changed} file(s)")
        return 0 if changed else 1
    return 2


if __name__ == "__main__":
    sys.exit(main())
