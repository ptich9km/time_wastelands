#!/usr/bin/env python3
"""Generates 96x96 armor plate icons for asbestos, titanium and lead plates."""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "client/assets/icons/plates"


def plate(kind: str, size: int = 96) -> Image.Image:
    scale = 4
    canvas = size * scale
    img = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    cx, cy = canvas // 2, canvas // 2
    w = max(3, canvas // 34)
    outline = (12, 15, 20)

    palette = {
        "asbestos": {
            "fill": (196, 196, 186),
            "edge": (116, 120, 116),
            "hi": (232, 231, 218),
            "accent": (98, 106, 108),
        },
        "titanium": {
            "fill": (78, 128, 160),
            "edge": (42, 76, 102),
            "hi": (170, 230, 244),
            "accent": (110, 245, 255),
        },
        "lead": {
            "fill": (74, 78, 84),
            "edge": (38, 41, 46),
            "hi": (146, 152, 160),
            "accent": (232, 194, 74),
        },
    }[kind]

    glow = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((cx - canvas * 0.32, cy - canvas * 0.32, cx + canvas * 0.32, cy + canvas * 0.32), fill=(*palette["accent"], 55 if kind != "asbestos" else 25))
    glow = glow.filter(ImageFilter.GaussianBlur(canvas * 0.06))
    img.alpha_composite(glow)
    draw = ImageDraw.Draw(img)

    # Chunky shield-ish plate silhouette with clipped corners.
    x0, y0 = cx - canvas * 0.28, cy - canvas * 0.32
    x1, y1 = cx + canvas * 0.28, cy + canvas * 0.30
    cut = canvas * 0.07
    shape = [
        (x0 + cut, y0),
        (x1 - cut, y0),
        (x1, y0 + cut),
        (x1, y1 - cut),
        (x1 - cut, y1),
        (x0 + cut, y1),
        (x0, y1 - cut),
        (x0, y0 + cut),
    ]
    draw.polygon(shape, fill=palette["fill"])
    draw.line(shape + [shape[0]], fill=outline, width=w)
    inner = [
        (x0 + canvas * 0.05, y0 + canvas * 0.055),
        (x1 - canvas * 0.05, y0 + canvas * 0.055),
        (x1 - canvas * 0.05, y1 - canvas * 0.055),
        (x0 + canvas * 0.05, y1 - canvas * 0.055),
    ]
    draw.line(inner + [inner[0]], fill=palette["edge"], width=max(2, canvas // 70))

    if kind == "asbestos":
        # Layered wavy fibre bands.
        for i in range(5):
            yy = y0 + canvas * (0.11 + i * 0.105)
            pts = []
            for step in range(9):
                xx = x0 + canvas * 0.08 + (x1 - x0 - canvas * 0.16) * step / 8
                damp = canvas * 0.018 * (1 if step % 2 else -1)
                pts.append((xx, yy + damp))
            draw.line(pts, fill=palette["edge"], width=max(2, canvas // 55))
        # Corner bolts.
        for bx, by in ((x0 + canvas * 0.11, y0 + canvas * 0.11), (x1 - canvas * 0.11, y0 + canvas * 0.11), (x0 + canvas * 0.11, y1 - canvas * 0.11), (x1 - canvas * 0.11, y1 - canvas * 0.11)):
            r = canvas * 0.022
            draw.ellipse((bx - r, by - r, bx + r, by + r), fill=palette["hi"], outline=outline, width=max(1, w // 2))
    elif kind == "titanium":
        # Energy hex/trefoil-like core.
        r = canvas * 0.12
        pts = []
        import math
        for i in range(6):
            a = math.pi / 3 * i + math.pi / 6
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        draw.polygon(pts, fill=(24, 46, 62), outline=outline, width=max(2, w // 2))
        draw.line(pts + [pts[0]], fill=palette["accent"], width=max(2, canvas // 70))
        for angle in (0, 60, 120):
            import math
            a = math.radians(angle)
            dx, dy = math.cos(a) * canvas * 0.175, math.sin(a) * canvas * 0.175
            draw.line([(cx - dx, cy - dy), (cx + dx, cy + dy)], fill=palette["hi"], width=max(2, canvas // 75))
        # Rivets.
        for bx, by in ((x0 + canvas * 0.10, cy), (x1 - canvas * 0.10, cy), (cx, y0 + canvas * 0.10), (cx, y1 - canvas * 0.10)):
            r = canvas * 0.022
            draw.ellipse((bx - r, by - r, bx + r, by + r), fill=palette["hi"], outline=outline, width=max(1, w // 2))
    else:
        # Hazard stripe + radiation trefoil.
        bar_y0, bar_y1 = y0 + canvas * 0.075, y0 + canvas * 0.155
        draw.rectangle((x0 + canvas * 0.06, bar_y0, x1 - canvas * 0.06, bar_y1), fill=palette["accent"])
        for i in range(-2, 9):
            sx = x0 + canvas * 0.06 + i * canvas * 0.065
            draw.polygon([(sx, bar_y1), (sx + canvas * 0.035, bar_y1), (sx + canvas * 0.075, bar_y0), (sx + canvas * 0.04, bar_y0)], fill=(24, 26, 30))
        # Trefoil: centre dot + three blades.
        cy2 = cy + canvas * 0.055
        rad = canvas * 0.135
        draw.ellipse((cx - rad * 0.22, cy2 - rad * 0.22, cx + rad * 0.22, cy2 + rad * 0.22), fill=palette["accent"], outline=outline, width=max(1, w // 2))
        import math
        for angle in (-90, 30, 150):
            a = math.radians(angle)
            bx = cx + math.cos(a) * rad * 0.55
            by = cy2 + math.sin(a) * rad * 0.55
            draw.pieslice((cx - rad, cy2 - rad, cx + rad, cy2 + rad), angle - 26, angle + 26, fill=palette["accent"], outline=outline, width=max(1, w // 2))

    return img.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for kind in ("asbestos", "titanium", "lead"):
        plate(kind).save(OUT / f"{kind}.png")
    print("Generated armor plate icons.")


if __name__ == "__main__":
    main()
