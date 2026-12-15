#!/usr/bin/env python3
"""Temporary 96x96 melee damage-upgrade icons (quality I-III).

The slot shows a sharpened, reinforced blade: quality I is a clean whetted
edge, II adds a notched spine and steel reinforcement, III adds heavy
trauma spikes and a brass guard. Replace with the generated atlas when ready.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "client" / "assets" / "icons" / "upgrades"
S = 4
SIZE = 96 * S

OUTLINE = (18, 15, 12, 255)
STEEL = (94, 100, 104, 255)
STEEL_DARK = (48, 53, 57, 255)
STEEL_LIGHT = (156, 164, 166, 255)
EDGE = (226, 232, 228, 255)
RUST = (120, 76, 48, 255)
GRIP = (92, 58, 38, 255)
GRIP_DARK = (52, 33, 22, 255)
OLIVE = (83, 89, 61, 255)
BRASS = (178, 137, 66, 255)
BRASS_DARK = (108, 78, 34, 255)
AMBER = (240, 170, 76, 255)
CYAN = (110, 212, 228, 255)


def p(points):
    return [(x * S, y * S) for x, y in points]


def poly(draw, points, fill, outline=OUTLINE, width=2):
    draw.polygon(p(points), fill=fill, outline=outline, width=width * S)


def line(draw, points, fill, width=2):
    draw.line(p(points), fill=fill, width=width * S, joint="curve")


def ellipse(draw, box, fill, outline=OUTLINE, width=2):
    draw.ellipse([v * S for v in box], fill=fill if fill else None,
                 outline=outline, width=width * S)


def make_icon(quality):
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    blade = STEEL if quality == 1 else (66, 87, 108, 255) if quality == 2 else (132, 142, 150, 255)
    blade_dark = STEEL_DARK if quality == 1 else (38, 53, 70, 255) if quality == 2 else (74, 82, 90, 255)
    guard = BRASS if quality >= 2 else STEEL_LIGHT

    # Grip and guard.
    poly(d, [(29, 65), (38, 73), (16, 92), (7, 84)], GRIP_DARK)
    poly(d, [(29, 65), (36, 72), (15, 90), (10, 85)], GRIP if quality == 1 else OLIVE)
    for i in range(4):
        ox = i * 4
        line(d, [(15 + ox, 78 - ox), (23 + ox, 86 - ox)], GRIP_DARK, 2)
    poly(d, [(26, 60), (36, 52), (48, 66), (38, 75)], guard, outline=OUTLINE if quality < 3 else BRASS_DARK)
    if quality >= 2:
        line(d, [(32, 60), (42, 70)], BRASS_DARK if quality == 3 else STEEL_LIGHT, 2)

    # Blade spine with optional teeth/spikes.
    spine = [(35, 53), (72, 23), (89, 12)]
    if quality >= 2:
        # notches along the upper spine
        spine = [(39, 49), (48, 41), (41, 52), (57, 29), (50, 41), (66, 21), (61, 32), (76, 18)]
    if quality == 3:
        # bulky trauma spikes on the back edge
        spine = [(35, 51), (43, 34), (48, 43), (57, 24), (61, 35), (71, 16), (74, 27), (86, 11)]
    poly(d, spine + [(89, 12), (76, 35), (48, 69), (39, 72)], blade)
    # Bevel / sharpened edge.
    edge = [(88, 14), (77, 34), (49, 67), (45, 68)]
    line(d, edge, EDGE if quality < 3 else AMBER, 3 if quality < 3 else 4)
    line(d, [(50, 46), (78, 23)], STEEL_LIGHT if quality < 3 else (230, 238, 240, 200), 2)
    if quality == 1:
        # fresh whetstone marks / sparks
        line(d, [(66, 33), (72, 39)], EDGE, 2)
        line(d, [(72, 29), (77, 35)], EDGE, 2)
        ellipse(d, (70, 20, 73, 23), CYAN, outline=None)
    elif quality == 2:
        # reinforcing plate on the blade root
        poly(d, [(42, 58), (52, 49), (59, 57), (49, 66)], STEEL_LIGHT)
        ellipse(d, (48, 54, 52, 58), STEEL_DARK, outline=OUTLINE, width=1)
    else:
        # heavy guard plate, glowing runes/sparks
        poly(d, [(38, 55), (47, 47), (56, 58), (47, 66)], BRASS)
        ellipse(d, (47, 51, 51, 55), BRASS_DARK, outline=OUTLINE, width=1)
        for x, y in ((80, 22), (85, 16), (73, 16)):
            ellipse(d, (x, y, x + 2.6, y + 2.6), AMBER, outline=None)
    return img.resize((96, 96), Image.Resampling.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for q in (1, 2, 3):
        image = make_icon(q)
        image.save(OUT / f"melee_{q}.png", optimize=True)
        print(f"wrote {OUT / f'melee_{q}.png'}")


if __name__ == "__main__":
    main()
