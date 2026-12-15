#!/usr/bin/env python3
"""Generate squared-paper blueprint icons and pen sketches for recipes.

Post-apocalyptic recipes are not fantasy scrolls: a blueprint is a torn page
from a squared notebook with a ballpoint-pen sketch of the item the recipe
produces. The script derives the sketch from the output item's runtime icon, so
every one-shot scroll gets its own page instead of sharing four rarity icons.

Outputs:
  * client/assets/icons/sketches/<itemId>.png — 96x96 ink sketch on transparency
    for every recipe output (used by the expanded blueprint card);
  * client/assets/icons/loot/scroll_<outputId>.png — 96x96 notebook page with
    the same sketch for every one-shot recipe item, and updates data/items.json
    `iconImage` accordingly;
  * client/assets/craft/notebook_paper.png — 256x256 tileable squared-paper
    background for the expanded blueprint card.

The pass is deterministic and idempotent. Rerun it after adding recipes or
changing an output icon.
"""

from __future__ import annotations

import hashlib
import json
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CLIENT = ROOT / "client"
SKETCH_DIR = CLIENT / "assets" / "icons" / "sketches"
LOOT_DIR = CLIENT / "assets" / "icons" / "loot"
PAPER_PATH = CLIENT / "assets" / "craft" / "notebook_paper.png"

SIZE = 96
SCALE = 4
CANVAS = SIZE * SCALE

SKETCH_INK = (30, 48, 82)

STYLES = {
    "uncommon": {
        "paper": (228, 218, 192),
        "grid": (96, 128, 160),
        "margin": (174, 92, 82),
        "ink": (28, 52, 92),
    },
    "rare": {
        "paper": (222, 212, 186),
        "grid": (90, 122, 154),
        "margin": (170, 88, 80),
        "ink": (20, 44, 82),
    },
    "epic": {
        "paper": (231, 219, 186),
        "grid": (112, 126, 142),
        "margin": (168, 82, 72),
        "ink": (98, 46, 34),
    },
    "blueprint": {
        "paper": (214, 213, 194),
        "grid": (84, 108, 130),
        "margin": (150, 84, 78),
        "ink": (32, 46, 68),
    },
}


def seed_for(name: str) -> int:
    return int(hashlib.sha256(name.encode("utf-8")).hexdigest()[:12], 16)


def rotate_point(x: float, y: float, cx: float, cy: float, angle: float) -> tuple[float, float]:
    radians = math.radians(angle)
    cos_a = math.cos(radians)
    sin_a = math.sin(radians)
    dx = x - cx
    dy = y - cy
    return cx + dx * cos_a - dy * sin_a, cy + dx * sin_a + dy * cos_a


def make_notebook_tile() -> Image.Image:
    """256x256 seamless squared-paper tile for the CSS background."""
    size = 256
    cell = 16
    rng = np.random.default_rng(721072)
    base = np.zeros((size, size, 3), dtype=np.float32)
    base[..., 0] = 232
    base[..., 1] = 223
    base[..., 2] = 200
    noise = rng.normal(0, 3.2, (size, size, 1)).astype(np.float32)
    base = np.clip(base + noise, 0, 255)
    image = Image.fromarray(base.astype(np.uint8), "RGB")
    draw = ImageDraw.Draw(image, "RGBA")
    grid = (118, 144, 168, 110)
    for offset in range(0, size, cell):
        draw.line([(offset, 0), (offset, size)], fill=grid, width=1)
        draw.line([(0, offset), (size, offset)], fill=grid, width=1)
    # Subtle paper fibers so the repeating tile does not look like flat CSS.
    fiber = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    fdraw = ImageDraw.Draw(fiber)
    frng = random.Random(941)
    for _ in range(70):
        x = frng.randrange(size)
        y = frng.randrange(size)
        length = frng.randrange(6, 22)
        fdraw.line(
            [(x, y), (x + length, y + frng.choice([-1, 0, 1]))],
            fill=(120, 104, 76, 16),
            width=1,
        )
    image = Image.alpha_composite(image.convert("RGBA"), fiber).convert("RGB")
    return image


def make_page(style_name: str, seed: int) -> Image.Image:
    """Draw one rotated squared-paper page at 4x resolution."""
    style = STYLES[style_name]
    rnd = random.Random(seed)
    page = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    margin = 26
    fold = 44
    cx = cy = CANVAS / 2
    angle = rnd.uniform(-4.5, 4.5)

    def rot(points: list[tuple[float, float]]) -> list[tuple[float, float]]:
        return [rotate_point(x, y, cx, cy, angle) for x, y in points]

    outline = rot(
        [
            (margin, margin),
            (CANVAS - margin, margin),
            (CANVAS - margin, CANVAS - margin - fold),
            (CANVAS - margin - fold, CANVAS - margin),
            (margin, CANVAS - margin),
        ]
    )
    draw = ImageDraw.Draw(page)
    draw.polygon(outline, fill=style["paper"] + (255,))
    draw.line(outline + [outline[0]], fill=(112, 98, 76, 255), width=2, joint="curve")

    mask = Image.new("L", (CANVAS, CANVAS), 0)
    ImageDraw.Draw(mask).polygon(outline, fill=255)

    grid = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(grid)
    cell = 40
    grid_color = style["grid"] + (118,)
    for x in range(margin + 10, CANVAS - margin - 4, cell):
        gdraw.line(rot([(x, margin), (x, CANVAS - margin)]), fill=grid_color, width=2)
    for y in range(margin + 10, CANVAS - margin - 4, cell):
        gdraw.line(rot([(margin, y), (CANVAS - margin, y)]), fill=grid_color, width=2)
    margin_x = margin + 0.14 * (CANVAS - 2 * margin)
    gdraw.line(
        rot([(margin_x, margin), (margin_x, CANVAS - margin)]),
        fill=style["margin"] + (150,),
        width=3,
    )
    grid.putalpha(Image.composite(grid.getchannel("A"), Image.new("L", (CANVAS, CANVAS), 0), mask))
    page.alpha_composite(grid)

    # Folded bottom-right corner.
    fold_outline = rot(
        [
            (CANVAS - margin, CANVAS - margin - fold),
            (CANVAS - margin - fold, CANVAS - margin),
            (CANVAS - margin - fold, CANVAS - margin - fold),
        ]
    )
    draw = ImageDraw.Draw(page)
    fold_color = tuple(max(0, channel - 24) for channel in style["paper"])
    draw.polygon(fold_outline, fill=fold_color + (255,))
    draw.line(fold_outline + [fold_outline[0]], fill=(112, 98, 76, 255), width=2)

    # Style accents: tape, coffee ring, staples. Kept subtle at 96 px.
    if style_name == "rare":
        tape = rot(
            [
                (margin + 28, margin - 14),
                (margin + 150, margin - 14),
                (margin + 150, margin + 40),
                (margin + 28, margin + 40),
            ]
        )
        overlay = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
        ImageDraw.Draw(overlay).polygon(tape, fill=(214, 196, 150, 120))
        page.alpha_composite(overlay)
    elif style_name == "epic":
        overlay = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
        odraw = ImageDraw.Draw(overlay)
        odraw.ellipse(
            [CANVAS - margin - 150, CANVAS - margin - 130, CANVAS - margin + 6, CANVAS - margin + 26],
            outline=(126, 86, 52, 54),
            width=5,
        )
        page.alpha_composite(overlay)
    elif style_name == "blueprint":
        draw = ImageDraw.Draw(page)
        for offset in (44, 72):
            staple = rot(
                [
                    (margin - 8, margin + offset),
                    (margin + 22, margin + offset + 3),
                ]
            )
            draw.line(staple, fill=(98, 98, 94, 230), width=5)

    # Paper grain: apply only where the page is opaque.
    array = np.array(page).astype(np.int16)
    noise_rng = np.random.default_rng(seed % (2**32))
    noise = noise_rng.normal(0, 4.0, (CANVAS, CANVAS, 1)).astype(np.int16)
    mask_array = np.array(mask, dtype=np.int16)[..., None] / 255.0
    array[..., :3] = np.clip(array[..., :3] + noise * mask_array, 0, 255)
    page = Image.fromarray(array.astype(np.uint8), "RGBA")
    return page


def render_sketch(
    icon_path: Path,
    ink: tuple[int, int, int],
    seed: int,
    size: int = CANVAS,
    opacity: float = 1.0,
) -> Image.Image:
    """Convert a runtime item icon into a chunky ballpoint-pen sketch."""
    rnd = random.Random(seed)
    inner = int(size * 0.8)
    icon = Image.open(icon_path).convert("RGBA")
    icon = ImageOps.contain(icon, (inner, inner), Image.Resampling.LANCZOS)
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    layer.alpha_composite(icon, ((size - icon.width) // 2, (size - icon.height) // 2))

    arr = np.array(layer).astype(np.float32) / 255.0
    alpha = arr[..., 3]
    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]

    def gradient(channel: np.ndarray) -> np.ndarray:
        gx = np.abs(np.roll(channel, -1, 1) - np.roll(channel, 1, 1))
        gy = np.abs(np.roll(channel, -1, 0) - np.roll(channel, 1, 0))
        return np.clip(gx + gy, 0.0, 1.0)

    edge = np.clip(gradient(lum) * 3.2 + gradient(alpha) * 2.4, 0.0, 1.0)
    edge_image = Image.fromarray((edge * 255).astype(np.uint8), "L")
    edge_image = edge_image.filter(ImageFilter.MaxFilter(5))
    edge = np.asarray(edge_image).astype(np.float32) / 255.0

    shade = np.clip((0.82 - lum) * 1.35, 0.0, 1.0)
    # Light fill keeps silhouettes readable; edges provide the pen outlines.
    ink_alpha = alpha * (0.10 + 0.34 * shade) + edge * 0.96 * alpha
    ink_alpha = np.clip(ink_alpha, 0.0, 1.0)
    jitter_rng = np.random.default_rng(seed % (2**32))
    jitter = 0.82 + jitter_rng.random(ink_alpha.shape) * 0.36
    ink_alpha = np.clip(ink_alpha * jitter * opacity, 0.0, 1.0)

    out = np.zeros((size, size, 4), dtype=np.uint8)
    out[..., 0] = ink[0]
    out[..., 1] = ink[1]
    out[..., 2] = ink[2]
    out[..., 3] = (ink_alpha * 242).astype(np.uint8)
    sketch = Image.fromarray(out, "RGBA")
    if rnd.random() < 0.5:
        sketch = sketch.rotate(
            -rnd.uniform(1.5, 3.5),
            resample=Image.Resampling.BICUBIC,
            center=(size / 2, size / 2),
        )
    else:
        sketch = sketch.rotate(
            rnd.uniform(1.5, 3.5),
            resample=Image.Resampling.BICUBIC,
            center=(size / 2, size / 2),
        )
    return sketch


def style_of(scroll: dict) -> str:
    tags = scroll.get("tags") or []
    if "blueprint" in tags or any(str(tag).startswith("faction:") for tag in tags):
        return "blueprint"
    rarity = scroll.get("rarity", "uncommon")
    return rarity if rarity in STYLES else "uncommon"


def main() -> None:
    items_payload = json.loads((DATA / "items.json").read_text(encoding="utf-8"))
    recipes_payload = json.loads((DATA / "recipes.json").read_text(encoding="utf-8"))
    items = {item["id"]: item for item in items_payload["items"]}
    recipes = {recipe["id"]: recipe for recipe in recipes_payload["recipes"]}

    SKETCH_DIR.mkdir(parents=True, exist_ok=True)
    LOOT_DIR.mkdir(parents=True, exist_ok=True)
    PAPER_PATH.parent.mkdir(parents=True, exist_ok=True)
    make_notebook_tile().save(PAPER_PATH, optimize=True)

    outputs = sorted({recipe["output"]["itemId"] for recipe in recipes.values()})
    for item_id in outputs:
        item = items[item_id]
        icon_url = item.get("iconImage")
        if not icon_url:
            raise SystemExit(f"recipe output {item_id} has no iconImage")
        icon_path = CLIENT / icon_url.lstrip("/")
        if not icon_path.exists():
            raise SystemExit(f"missing output icon for {item_id}: {icon_path}")
        seed = seed_for(item_id)
        sketch = render_sketch(icon_path, SKETCH_INK, seed, size=CANVAS)
        sketch.resize((SIZE, SIZE), Image.Resampling.LANCZOS).save(
            SKETCH_DIR / f"{item_id}.png", optimize=True
        )

    changed = 0
    scroll_count = 0
    for item in items_payload["items"]:
        if item.get("type") != "recipe":
            continue
        recipe = recipes.get(item.get("recipeId"))
        if not recipe:
            raise SystemExit(f"recipe item {item['id']} points at an unknown recipe")
        scroll_count += 1
        output_id = recipe["output"]["itemId"]
        style = style_of(item)
        seed = seed_for(item["id"])
        page = make_page(style, seed)
        icon_path = CLIENT / items[output_id]["iconImage"].lstrip("/")
        sketch = render_sketch(icon_path, STYLES[style]["ink"], seed + 17, size=CANVAS)
        page.alpha_composite(sketch)
        page.resize((SIZE, SIZE), Image.Resampling.LANCZOS).save(
            LOOT_DIR / f"scroll_{output_id}.png", optimize=True
        )
        target = f"/assets/icons/loot/scroll_{output_id}.png"
        if item.get("iconImage") != target:
            item["iconImage"] = target
            changed += 1

    # The four old shared parchment icons are no longer referenced by data.
    for stale in ("scroll_uncommon", "scroll_rare", "scroll_epic", "scroll_blueprint"):
        stale_path = LOOT_DIR / f"{stale}.png"
        if stale_path.exists():
            stale_path.unlink()

    (DATA / "items.json").write_text(
        json.dumps(items_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"sketches: {len(outputs)}; scroll pages: {scroll_count}; "
        f"iconImage updated: {changed}"
    )


if __name__ == "__main__":
    main()
