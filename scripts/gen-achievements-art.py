#!/usr/bin/env python3
"""v1.76: procedural achievement badge icons (96x96 RGBA).

The built-in image model had no balance, so this follows the gen_robot_assets.py
placeholder path: chunky painted shapes with thick outlines drawn via Pillow.
Regenerate with `.tools/node`-independent python3 — only Pillow is required.
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "client" / "assets" / "icons" / "ui" / "achievements"

SIZE = 96
OUTLINE = (43, 32, 18, 255)
BRASS = (216, 181, 69, 255)
BRASS_DARK = (154, 116, 66, 255)
STEEL = (185, 193, 204, 255)
RED = (216, 67, 58, 255)
WOOD = (122, 84, 46, 255)
WOOD_DARK = (87, 58, 32, 255)
PARCH = (232, 214, 172, 255)
GREEN = (61, 143, 61, 255)


def canvas() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img, "RGBA")


def outline(draw: ImageDraw.ImageDraw, shape: str, fill, width: int = 3, **kwargs) -> None:
    """Draw a shape twice: a thick dark outline under the fill."""
    draw.width = width + 4
    getattr(draw, shape)(fill=OUTLINE, **kwargs)
    draw.width = width
    getattr(draw, shape)(fill=fill, **kwargs)


def crossed_swords() -> Image.Image:
    img, d = canvas()
    # Two thick diagonal blades crossing behind a small red star.
    for mirror in (False, True):
        pts = [(22, 16), (30, 12), (74, 74), (70, 82)] if not mirror else \
              [(74, 16), (66, 12), (22, 74), (26, 82)]
        outline(d, "polygon", STEEL, 3, xy=pts)
    # Guards
    for cx in (30, 66):
        outline(d, "rectangle", BRASS_DARK, 3, xy=(cx - 10, 60, cx + 2, 68))
    # Star
    star = [(48, 34), (52, 44), (63, 44), (54, 51), (58, 62), (48, 55), (38, 62), (42, 51), (33, 44), (44, 44)]
    outline(d, "polygon", RED, 3, xy=star)
    return img


def coin_chest() -> Image.Image:
    img, d = canvas()
    # Stack of three chunky coins.
    for i, y in enumerate((52, 64, 76)):
        outline(d, "ellipse", BRASS if i % 2 == 0 else BRASS_DARK, 3, xy=(22, y, 74, y + 18))
    # Coin glint
    d.rectangle((34, 58, 38, 68), fill=PARCH)
    # Sack behind
    outline(d, "ellipse", WOOD, 3, xy=(30, 10, 78, 56))
    outline(d, "rectangle", WOOD_DARK, 3, xy=(44, 6, 64, 18))
    return img


def level_chevrons() -> Image.Image:
    img, d = canvas()
    # Three upward chevrons: the level ladder.
    for i in range(3):
        y = 58 - i * 18
        outline(d, "polygon", BRASS if i == 2 else (BRASS_DARK if i == 1 else STEEL), 3,
                xy=[(20, y + 14), (48, y), (76, y + 14), (76, y + 6), (48, y - 8), (20, y + 6)])
    return img


def map_compass() -> Image.Image:
    img, d = canvas()
    # Folded map: three panels.
    outline(d, "polygon", PARCH, 3, xy=[(12, 30), (36, 22), (36, 74), (12, 80)])
    outline(d, "polygon", PARCH, 3, xy=[(36, 22), (62, 30), (62, 80), (36, 74)])
    outline(d, "polygon", PARCH, 3, xy=[(62, 30), (86, 22), (86, 74), (62, 80)])
    d.line([(20, 46), (34, 40), (48, 50), (58, 44)], fill=RED, width=4)
    # Compass disc pinned on top.
    outline(d, "ellipse", BRASS, 3, xy=(40, 44, 76, 80))
    d.polygon([(58, 50), (62, 62), (54, 62)], fill=RED)
    d.polygon([(58, 74), (54, 62), (62, 62)], fill=OUTLINE)
    return img


def scroll_seal() -> Image.Image:
    img, d = canvas()
    outline(d, "rectangle", PARCH, 3, xy=(16, 22, 80, 74))
    outline(d, "rectangle", (214, 192, 144, 255), 3, xy=(16, 22, 26, 74))
    outline(d, "rectangle", (214, 192, 144, 255), 3, xy=(70, 22, 80, 74))
    for y in (36, 48, 60):
        d.rectangle((30, y, 58, y + 4), fill=WOOD_DARK)
    # Wax seal
    outline(d, "ellipse", RED, 3, xy=(56, 56, 82, 82))
    d.polygon([(69, 62), (73, 69), (65, 69)], fill=PARCH)
    return img


def hammer_anvil() -> Image.Image:
    img, d = canvas()
    # Anvil body
    outline(d, "polygon", STEEL, 3, xy=[(12, 58), (78, 58), (70, 68), (56, 68), (56, 76), (40, 76), (40, 68), (22, 68)])
    # Hammer head + handle
    outline(d, "rectangle", (90, 90, 96, 255), 3, xy=(28, 24, 66, 40))
    outline(d, "rectangle", WOOD, 3, xy=(44, 40, 52, 60))
    # Sparks
    d.ellipse((70, 44, 78, 52), fill=BRASS)
    d.ellipse((20, 44, 26, 50), fill=BRASS)
    return img


def emblem() -> Image.Image:
    img, d = canvas()
    # Rosette: layered star on a disc with ribbon tails.
    outline(d, "polygon", RED, 3, xy=[(38, 70), (48, 58), (58, 70), (52, 86), (44, 86)])
    outline(d, "ellipse", BRASS, 3, xy=(22, 12, 74, 64))
    star = [(48, 20), (52, 32), (64, 32), (55, 40), (58, 52), (48, 45), (38, 52), (41, 40), (32, 32), (44, 32)]
    d.polygon(star, fill=PARCH)
    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    icons = {
        "combat": crossed_swords(),
        "wealth": coin_chest(),
        "character": level_chevrons(),
        "world": map_compass(),
        "quests": scroll_seal(),
        "craft": hammer_anvil(),
        "emblem": emblem(),
    }
    for name, img in icons.items():
        img.save(OUT / f"{name}.png")
    print(f"wrote {len(icons)} icons to {OUT}")


if __name__ == "__main__":
    main()
