#!/usr/bin/env python3
"""v0.88: runtime icons for the new graded crafting materials."""

from pathlib import Path
from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
LOOT = ROOT / "client" / "assets" / "icons" / "loot"

def tint(src: str, dst: str, rgb: tuple[float, float, float], bright: float = 1.0) -> None:
    image = Image.open(LOOT / src).convert("RGBA")
    r, g, b, a = image.split()
    r = r.point(lambda v: max(0, min(255, int(v * rgb[0]))))
    g = g.point(lambda v: max(0, min(255, int(v * rgb[1]))))
    b = b.point(lambda v: max(0, min(255, int(v * rgb[2]))))
    image = Image.merge("RGBA", (r, g, b, a))
    if bright != 1.0:
        image = ImageEnhance.Brightness(image).enhance(bright)
    image.save(LOOT / dst, optimize=True)

def main() -> None:
    tint("leather.png", "leather_medium.png", (1.18, 1.08, 0.92), 1.08)
    tint("leather.png", "leather_heavy.png", (0.74, 0.62, 0.52), 0.86)
    tint("scrap_metal.png", "steel_ingot.png", (0.82, 0.94, 1.16), 1.1)
    tint("scrap_metal.png", "heavy_alloy.png", (0.88, 0.74, 0.58), 0.82)
    tint("wood.png", "resin.png", (1.22, 0.82, 0.34), 1.08)
    tint("wood.png", "coal.png", (0.34, 0.34, 0.36), 0.68)
    for name in ("leather_medium", "leather_heavy", "steel_ingot", "heavy_alloy", "resin", "coal"):
        img = Image.open(LOOT / f"{name}.png")
        assert img.size == (96, 96), (name, img.size)
    print("icons ok")

if __name__ == "__main__":
    main()
