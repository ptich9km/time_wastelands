#!/usr/bin/env python3
"""Generate animated gathering cursors from existing runtime item icons.

Output: client/assets/cursors/gather/<key>_{far,blocked,ready_0..3}.png (32x32).
All cursors share the hotspot (2, 2) at the arrow tip.
"""
from pathlib import Path
from math import cos, sin, pi, radians
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "client" / "assets" / "cursors" / "gather"
SOURCES = {
    "wild_mushroom": ROOT / "client/assets/icons/loot/wild_mushroom.png",
    "wild_herbs": ROOT / "client/assets/icons/loot/wild_herbs.png",
    "wood": ROOT / "client/assets/icons/loot/wood.png",
    "crate": ROOT / "client/assets/obstacles/crate_metal.png",
}
S = 4  # supersampling
SIZE = 32 * S

OUTLINE = (15, 12, 10, 255)
GOLD = (242, 204, 114, 255)
GREEN = (151, 209, 116, 255)
RED = (224, 74, 58, 255)
DIM = (150, 142, 128, 255)
SHADOW = (8, 6, 5, 170)


def arrow_points(scale=S):
    pts = [(2, 2), (2, 21), (7.5, 16), (11, 24), (14.5, 22.5), (11, 14.5), (18, 14.5)]
    return [(x * scale, y * scale) for x, y in pts]


def draw_arrow(img):
    draw = ImageDraw.Draw(img)
    pts = arrow_points()
    # dark outline made by drawing a slightly thicker outline polygon
    draw.line(pts + [pts[0]], fill=OUTLINE, width=int(2.4 * S), joint="curve")
    draw.polygon(pts, fill=GOLD)
    # inner highlight facet
    inner = [(4.2, 5.2), (4.2, 15.2), (7.8, 12.2), (11.5, 20.6), (12.4, 20.2), (9.2, 12.6), (13.2, 12.6)]
    draw.polygon([(x * S, y * S) for x, y in inner], fill=(255, 236, 180, 255))


def paste_badge(img, icon_path, ring_color, glow_strength=0, sparkle_phase=None, blocked=False):
    cx, cy = 22 * S, 21 * S
    r = 8.2 * S
    # soft outer glow
    if glow_strength > 0:
        glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        gr = r + (1.5 + glow_strength * 2.2) * S
        gd.ellipse((cx - gr, cy - gr, cx + gr, cy + gr), fill=(ring_color[0], ring_color[1], ring_color[2], int(110 * glow_strength)))
        glow = glow.filter(ImageFilter.GaussianBlur(2.2 * S))
        img.alpha_composite(glow)
    draw = ImageDraw.Draw(img)
    # dark badge disc with outline ring
    draw.ellipse((cx - r - 1.1 * S, cy - r - 1.1 * S, cx + r + 1.1 * S, cy + r + 1.1 * S), fill=OUTLINE)
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(34, 28, 22, 245))
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), outline=ring_color, width=int(1.5 * S))
    # item icon
    icon = Image.open(icon_path).convert("RGBA")
    box = int(12.2 * S)
    icon = icon.resize((box, box), Image.Resampling.LANCZOS)
    if blocked:
        icon = ImageEnhance.Brightness(icon).enhance(0.6)
    bx = int(cx - box / 2)
    by = int(cy - box / 2)
    img.alpha_composite(icon, (bx, by))
    if blocked:
        x0, y0, x1, y1 = cx - 4.6 * S, cy - 4.6 * S, cx + 4.6 * S, cy + 4.6 * S
        draw.line((x0, y0, x1, y1), fill=OUTLINE, width=int(3.2 * S))
        draw.line((x0, y1, x1, y0), fill=OUTLINE, width=int(3.2 * S))
        draw.line((x0, y0, x1, y1), fill=RED, width=int(1.8 * S))
        draw.line((x0, y1, x1, y0), fill=RED, width=int(1.8 * S))
    # sparkles orbiting the badge on ready frames
    if sparkle_phase is not None:
        for i in range(4):
            ang = radians(sparkle_phase * 90 + i * 90 + 20)
            dist = r + 1.8 * S
            sx = cx + cos(ang) * dist
            sy = cy + sin(ang) * dist
            size = (1.7 if i % 2 == 0 else 1.25) * S
            points = [
                (sx, sy - size * 1.9),
                (sx + size * 0.55, sy - size * 0.55),
                (sx + size * 1.9, sy),
                (sx + size * 0.55, sy + size * 0.55),
                (sx, sy + size * 1.9),
                (sx - size * 0.55, sy + size * 0.55),
                (sx - size * 1.9, sy),
                (sx - size * 0.55, sy - size * 0.55),
            ]
            draw.polygon(points, fill=(255, 246, 190, 255) if i % 2 == 0 else GREEN)


def make_cursor(icon_path, state, frame=0):
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    # subtle drop shadow under the arrow
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    pts = arrow_points()
    sd.polygon([(x + 1.2 * S, y + 1.2 * S) for x, y in pts], fill=SHADOW)
    shadow = shadow.filter(ImageFilter.GaussianBlur(1.4 * S))
    img.alpha_composite(shadow)
    draw_arrow(img)
    if state == "far":
        paste_badge(img, icon_path, DIM, glow_strength=0)
    elif state == "blocked":
        paste_badge(img, icon_path, RED, glow_strength=0.25, blocked=True)
    else:
        # ready loop: pulse ring brightness and orbit sparkles
        pulse = [0.55, 0.85, 1.0, 0.8][frame % 4]
        ring = (
            int(120 + 120 * pulse),
            int(170 + 70 * pulse),
            int(95 + 50 * pulse),
            255,
        )
        paste_badge(img, icon_path, ring, glow_strength=pulse, sparkle_phase=frame)
    return img.resize((32, 32), Image.Resampling.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for key, icon_path in SOURCES.items():
        make_cursor(icon_path, "far").save(OUT / f"{key}_far.png")
        make_cursor(icon_path, "blocked").save(OUT / f"{key}_blocked.png")
        for frame in range(4):
            make_cursor(icon_path, "ready", frame).save(OUT / f"{key}_ready_{frame}.png")
    print(f"wrote {len(SOURCES) * 6} gathering cursor frames to {OUT}")


if __name__ == "__main__":
    main()
