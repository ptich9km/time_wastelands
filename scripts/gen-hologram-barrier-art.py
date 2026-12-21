#!/usr/bin/env python3
"""Generates the holographic barrier item/obstacle art and extra upgrade icons.

The images are drawn at 4x and downsampled with Lanczos so the 96x96 item icon
and 48x48 obstacle sprite stay crisp in the inventory and on the hex field.
No external source atlas is required; this script is deterministic and safe to
re-run.
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
EQUIPMENT = ROOT / "client/assets/icons/equipment"
OBSTACLES = ROOT / "client/assets/obstacles"
UPGRADES = ROOT / "client/assets/icons/upgrades"


def downscale(img: Image.Image, size: int) -> Image.Image:
    return img.resize((size, size), Image.Resampling.LANCZOS)


def barrier_base(size: int, wall_scale: float = 0.78) -> Image.Image:
    """Draws a projector base with a translucent hex-grid hologram wall."""
    scale = 4
    canvas = size * scale
    img = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    cx, cy = canvas // 2, canvas // 2

    # Ground glow underneath the projector.
    glow = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse(
        (cx - canvas * 0.34, cy + canvas * 0.20, cx + canvas * 0.34, cy + canvas * 0.36),
        fill=(0, 220, 255, 80),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(canvas * 0.05))
    img.alpha_composite(glow)
    draw = ImageDraw.Draw(img)

    # Hologram wall panel (trapezoid for a slight perspective).
    left = cx - canvas * 0.30 * wall_scale
    right = cx + canvas * 0.30 * wall_scale
    top = cy - canvas * 0.30
    bottom = cy + canvas * 0.22
    wall = [
        (left + canvas * 0.06, top),
        (right - canvas * 0.06, top),
        (right, bottom),
        (left, bottom),
    ]
    wall_layer = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    wd = ImageDraw.Draw(wall_layer)
    wd.polygon(wall, fill=(0, 190, 230, 110))
    # Bright border.
    wd.line(wall + [wall[0]], fill=(120, 245, 255, 230), width=max(2, canvas // 70))
    # Horizontal scan lines.
    for i in range(1, 7):
        y = top + (bottom - top) * i / 7
        wd.line([(left + 4, y), (right - 4, y)], fill=(90, 230, 255, 120), width=max(1, canvas // 150))
    # Hex-like diamond lattice.
    step = max(10, canvas // 12)
    for row, y in enumerate(range(int(top) + step // 2, int(bottom), step)):
        offset = (step // 2) if row % 2 else 0
        for x in range(int(left) + offset, int(right), step):
            if x < left or x > right:
                continue
            pts = [
                (x, y - step * 0.52),
                (x + step * 0.45, y),
                (x, y + step * 0.52),
                (x - step * 0.45, y),
            ]
            wd.line(pts + [pts[0]], fill=(150, 250, 255, 150), width=max(1, canvas // 180))
    wall_layer = wall_layer.filter(ImageFilter.GaussianBlur(canvas * 0.006))
    img.alpha_composite(wall_layer)
    draw = ImageDraw.Draw(img)

    # Projector base: chunky metal pedestal with cyan emitter strip.
    base_w = canvas * (0.24 if size >= 64 else 0.28)
    base_h = canvas * 0.16
    bx0, by0 = cx - base_w, bottom - canvas * 0.03
    bx1, by1 = cx + base_w, bottom + base_h
    draw.rounded_rectangle(
        (bx0, by0, bx1, by1),
        radius=canvas * 0.035,
        fill=(42, 48, 58, 255),
        outline=(15, 18, 24, 255),
        width=max(2, canvas // 80),
    )
    draw.rounded_rectangle(
        (bx0 + canvas * 0.025, by0 + canvas * 0.025, bx1 - canvas * 0.025, by1 - canvas * 0.025),
        radius=canvas * 0.02,
        outline=(95, 112, 128, 255),
        width=max(1, canvas // 140),
    )
    # Emitter bulbs.
    for fx in (0.28, 0.72):
        ex = bx0 + (bx1 - bx0) * fx
        ey = by0 + (by1 - by0) * 0.48
        r = canvas * 0.035
        draw.ellipse((ex - r, ey - r, ex + r, ey + r), fill=(130, 250, 255, 255), outline=(0, 90, 120, 255), width=max(1, canvas // 120))
    # Cyan strip across the base.
    draw.rounded_rectangle(
        (bx0 + base_w * 0.28, by0 - canvas * 0.018, bx1 - base_w * 0.28, by0 + canvas * 0.012),
        radius=canvas * 0.01,
        fill=(80, 235, 255, 255),
    )
    # Small side cables/pylons (chunky silhouette).
    for side in (-1, 1):
        px = cx + side * base_w * 0.78
        draw.rounded_rectangle(
            (px - canvas * 0.025, by0 - canvas * 0.06, px + canvas * 0.025, by1 - canvas * 0.01),
            radius=canvas * 0.015,
            fill=(64, 74, 88, 255),
            outline=(20, 24, 30, 255),
            width=max(1, canvas // 120),
        )
    return downscale(img, size)


def extra_icon(kind: str, quality: int, size: int = 96) -> Image.Image:
    scale = 4
    canvas = size * scale
    img = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    cx, cy = canvas // 2, canvas // 2
    rim = [
        [(120, 132, 148), (174, 184, 196), (224, 232, 240)],
        [(176, 104, 54), (208, 146, 78), (240, 204, 132)],
        [(96, 190, 206), (150, 232, 240), (230, 250, 252)],
    ][quality - 1]
    accent = [
        (205, 170, 80),
        (90, 185, 225),
        (110, 245, 255),
    ][quality - 1]
    dark = (28, 33, 42)
    outline = (10, 13, 18)
    w = max(3, canvas // 36)

    # Soft glow behind the object.
    glow = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((cx - canvas * 0.30, cy - canvas * 0.30, cx + canvas * 0.30, cy + canvas * 0.30), fill=(*accent, 45))
    glow = glow.filter(ImageFilter.GaussianBlur(canvas * 0.06))
    img.alpha_composite(glow)
    draw = ImageDraw.Draw(img)

    if kind == "battery":
        # Two chunky cells side-by-side with terminals.
        for offset in (-0.16, 0.16):
            x = cx + canvas * offset
            bw, bh = canvas * 0.115, canvas * 0.25
            draw.rounded_rectangle((x - bw, cy - bh * 0.75, x + bw, cy + bh), radius=canvas * 0.025, fill=(48, 57, 70), outline=outline, width=w)
            draw.rounded_rectangle((x - bw * 0.45, cy - bh * 1.02, x + bw * 0.45, cy - bh * 0.72), radius=canvas * 0.012, fill=rim[1], outline=outline, width=w)
            for i in range(quality + 1):
                yy = cy - bh * 0.42 + i * bh * 0.30
                draw.rounded_rectangle((x - bw * 0.65, yy, x + bw * 0.65, yy + bh * 0.16), radius=canvas * 0.012, fill=accent)
    elif kind == "lens":
        r = canvas * 0.26
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=rim[1], outline=outline, width=w)
        draw.ellipse((cx - r * 0.78, cy - r * 0.78, cx + r * 0.78, cy + r * 0.78), fill=rim[0], outline=outline, width=max(2, w // 2))
        draw.ellipse((cx - r * 0.58, cy - r * 0.58, cx + r * 0.58, cy + r * 0.58), fill=(30, 92, 112), outline=accent, width=w)
        draw.ellipse((cx - r * 0.32, cy - r * 0.42, cx + r * 0.05, cy - r * 0.10), fill=(210, 250, 255, 230))
        for dx, dy in ((-0.36, 0.0), (0.36, 0.0), (0.0, -0.36), (0.0, 0.36)):
            px, py = cx + canvas * dx, cy + canvas * dy
            draw.rectangle((px - canvas * 0.03, py - canvas * 0.03, px + canvas * 0.03, py + canvas * 0.03), fill=accent, outline=outline, width=max(1, w // 2))
    elif kind == "accelerator":
        # Coil barrel with energy rings.
        draw.rounded_rectangle((cx - canvas * 0.25, cy - canvas * 0.09, cx + canvas * 0.27, cy + canvas * 0.09), radius=canvas * 0.04, fill=dark, outline=outline, width=w)
        for i in range(quality + 2):
            x = cx - canvas * 0.18 + i * canvas * 0.11
            draw.rounded_rectangle((x, cy - canvas * 0.17, x + canvas * 0.045, cy + canvas * 0.17), radius=canvas * 0.02, fill=rim[(i + quality) % 3], outline=outline, width=max(2, w // 2))
        draw.ellipse((cx + canvas * 0.19, cy - canvas * 0.07, cx + canvas * 0.33, cy + canvas * 0.07), fill=accent, outline=outline, width=max(2, w // 2))
        draw.rectangle((cx - canvas * 0.30, cy - canvas * 0.04, cx - canvas * 0.24, cy + canvas * 0.04), fill=rim[1], outline=outline, width=max(1, w // 2))
    else:  # accumulator
        # Capacitor cylinder with glowing core.
        draw.rounded_rectangle((cx - canvas * 0.15, cy - canvas * 0.25, cx + canvas * 0.15, cy + canvas * 0.25), radius=canvas * 0.06, fill=dark, outline=outline, width=w)
        draw.rounded_rectangle((cx - canvas * 0.10, cy - canvas * 0.20, cx + canvas * 0.10, cy + canvas * 0.20), radius=canvas * 0.04, fill=(42, 48, 58), outline=rim[1], width=max(2, w // 2))
        core = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
        cd = ImageDraw.Draw(core)
        cd.ellipse((cx - canvas * 0.075, cy - canvas * 0.15, cx + canvas * 0.075, cy + canvas * 0.15), fill=(*accent, 210))
        core = core.filter(ImageFilter.GaussianBlur(canvas * 0.015))
        img.alpha_composite(core)
        draw = ImageDraw.Draw(img)
        draw.ellipse((cx - canvas * 0.045, cy - canvas * 0.10, cx + canvas * 0.045, cy + canvas * 0.10), fill=(255, 244, 190, 220))
        for yy in (cy - canvas * 0.25, cy + canvas * 0.21):
            draw.rounded_rectangle((cx - canvas * 0.12, yy, cx + canvas * 0.12, yy + canvas * 0.04), radius=canvas * 0.015, fill=rim[2] if quality >= 2 else rim[1], outline=outline, width=max(2, w // 2))

    return downscale(img, size)


def main() -> None:
    EQUIPMENT.mkdir(parents=True, exist_ok=True)
    OBSTACLES.mkdir(parents=True, exist_ok=True)
    UPGRADES.mkdir(parents=True, exist_ok=True)
    barrier_base(96).save(EQUIPMENT / "hologram_barrier.png")
    barrier_base(48, wall_scale=0.92).save(OBSTACLES / "holo_barrier.png")
    for kind in ("battery", "lens", "accelerator", "accumulator"):
        for quality in (1, 2, 3):
            extra_icon(kind, quality).save(UPGRADES / f"{kind}_{quality}.png")
    print("Generated hologram barrier art and extra upgrade icons.")


if __name__ == "__main__":
    main()
