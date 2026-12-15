#!/usr/bin/env python3
"""Generate the three weapon-upgrade attachment icons.

Output: client/assets/icons/upgrades/{magazine,scope,muzzle}.png (96x96 RGBA).
They are shown in the workshop upgrade schematic: taped magazines for magazine
capacity, an optic for range, a muzzle device for accuracy.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "client" / "assets" / "icons" / "upgrades"
S = 4
SIZE = 96 * S

OUTLINE = (18, 15, 12, 255)
GUNMETAL = (74, 78, 81, 255)
GUNMETAL_DARK = (43, 46, 49, 255)
GUNMETAL_LIGHT = (113, 119, 122, 255)
OLIVE = (85, 91, 62, 255)
OLIVE_DARK = (55, 60, 42, 255)
TAPE = (190, 178, 140, 245)
TAPE_DARK = (133, 122, 89, 255)
RUST = (118, 73, 48, 255)
LENS = (92, 158, 178, 255)
LENS_GLOW = (190, 235, 240, 255)
HIGHLIGHT = (220, 224, 218, 180)


def p(points):
    return [(x * S, y * S) for x, y in points]


def polygon(draw, points, fill, outline=OUTLINE, width=2):
    draw.polygon(p(points), fill=fill, outline=outline, width=width * S)


def line(draw, points, fill, width=2):
    draw.line(p(points), fill=fill, width=width * S, joint="curve")


def ellipse(draw, box, fill, outline=OUTLINE, width=2):
    draw.ellipse([v * S for v in box], fill=fill, outline=outline, width=width * S)


def magazine_sprite():
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # Slightly curved box magazine, top-left to bottom-right.
    body = [
        (30, 18), (43, 17), (44, 28), (46, 43), (49, 58), (54, 76),
        (45, 82), (38, 80), (34, 65), (31, 48), (28, 31),
    ]
    polygon(d, body, GUNMETAL_DARK)
    inset = [
        (33, 23), (41, 22), (42, 31), (44, 45), (47, 59), (50, 72),
        (45, 76), (41, 74), (38, 61), (35, 47), (32, 32),
    ]
    polygon(d, inset, GUNMETAL, outline=None)
    # feed lips and floor plate
    polygon(d, [(29, 16), (44, 15), (45, 21), (30, 22)], GUNMETAL_LIGHT)
    polygon(d, [(45, 75), (55, 74), (56, 82), (45, 84)], GUNMETAL_LIGHT)
    # ribs
    for y in (31, 40, 49, 58, 67):
        line(d, [(33 + (y - 31) * 0.08, y), (43 + (y - 31) * 0.18, y - 2)], (28, 30, 32, 210), 2)
    # a little rust and highlight
    line(d, [(37, 28), (35, 46)], (145, 101, 70, 190), 2)
    line(d, [(39, 27), (38, 40)], HIGHLIGHT, 2)
    return img


def taped_magazines():
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    left = magazine_sprite().rotate(8, resample=Image.Resampling.BICUBIC, center=(48 * S, 48 * S))
    right = magazine_sprite().rotate(-7, resample=Image.Resampling.BICUBIC, center=(48 * S, 48 * S))
    img.alpha_composite(left, (-10 * S, 0))
    img.alpha_composite(right, (10 * S, 0))
    d = ImageDraw.Draw(img)
    # Duct tape wrapped across both magazines.
    tape = [(20, 43), (76, 40), (78, 56), (22, 59)]
    polygon(d, tape, TAPE, outline=TAPE_DARK, width=2)
    for x in (32, 45, 58, 70):
        line(d, [(x, 43), (x + 1, 58)], (146, 135, 100, 170), 2)
    line(d, [(23, 47), (75, 44)], (226, 215, 177, 170), 2)
    # A torn tape end.
    polygon(d, [(76, 41), (84, 47), (77, 52)], TAPE, outline=TAPE_DARK, width=1)
    return img


def scope_icon():
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # Mount bases and rings.
    polygon(d, [(25, 57), (39, 57), (39, 72), (32, 75), (24, 71)], GUNMETAL_DARK)
    polygon(d, [(57, 57), (71, 57), (72, 72), (64, 75), (57, 71)], GUNMETAL_DARK)
    # Main tube.
    polygon(d, [(12, 38), (82, 35), (84, 57), (12, 60)], GUNMETAL_DARK)
    polygon(d, [(15, 41), (79, 38), (80, 53), (15, 56)], OLIVE)
    # Objective bell and eyepiece.
    polygon(d, [(6, 33), (20, 32), (21, 64), (7, 64)], GUNMETAL)
    polygon(d, [(78, 36), (89, 35), (91, 59), (79, 58)], GUNMETAL)
    ellipse(d, (7, 36, 18, 61), LENS, outline=OUTLINE, width=2)
    ellipse(d, (80, 39, 89, 56), (47, 74, 88, 255), outline=OUTLINE, width=2)
    line(d, [(11, 42), (13, 54)], LENS_GLOW, 1)
    # Adjustment turrets.
    polygon(d, [(47, 33), (57, 32), (58, 24), (48, 25)], GUNMETAL)
    polygon(d, [(52, 25), (58, 24), (60, 19), (54, 20)], GUNMETAL_LIGHT)
    # Rings over the tube.
    polygon(d, [(24, 36), (32, 35), (32, 60), (23, 60)], GUNMETAL_LIGHT)
    polygon(d, [(57, 35), (65, 34), (66, 59), (57, 60)], GUNMETAL_LIGHT)
    # Highlights and screws.
    line(d, [(19, 43), (78, 40)], HIGHLIGHT, 2)
    for x, y in ((27, 63), (61, 63)):
        ellipse(d, (x, y, x + 4, y + 4), GUNMETAL_LIGHT, outline=OUTLINE, width=1)
    return img


def muzzle_icon():
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # Barrel stub.
    polygon(d, [(7, 43), (54, 43), (54, 56), (7, 56)], GUNMETAL_DARK)
    polygon(d, [(7, 38), (55, 38), (55, 49), (7, 49)], GUNMETAL)
    line(d, [(10, 41), (52, 41)], HIGHLIGHT, 2)
    # Muzzle brake body.
    polygon(d, [(51, 31), (85, 33), (88, 43), (84, 62), (51, 64)], GUNMETAL_DARK)
    polygon(d, [(54, 35), (83, 37), (85, 44), (81, 59), (54, 60)], GUNMETAL)
    # Top/bottom ports.
    for x in (60, 69, 78):
        polygon(d, [(x, 37), (x + 6, 37), (x + 5, 43), (x - 1, 43)], GUNMETAL_DARK)
        polygon(d, [(x - 1, 55), (x + 6, 55), (x + 5, 60), (x - 2, 60)], GUNMETAL_DARK)
    # Thread and front crown.
    for y in range(45, 55, 3):
        line(d, [(55, y), (83, y + 1)], (32, 34, 37, 200), 1)
    polygon(d, [(86, 33), (90, 35), (91, 60), (85, 62)], GUNMETAL_LIGHT)
    ellipse(d, (85, 43, 91, 52), (20, 20, 20, 255), outline=OUTLINE, width=1)
    # Heat stain and highlight.
    line(d, [(58, 39), (76, 40)], (139, 91, 53, 160), 2)
    line(d, [(57, 58), (79, 56)], (30, 32, 33, 180), 2)
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, image in (
        ("magazine", taped_magazines()),
        ("scope", scope_icon()),
        ("muzzle", muzzle_icon()),
    ):
        image = image.resize((96, 96), Image.Resampling.LANCZOS)
        image.save(OUT / f"{name}.png", optimize=True)
        print(f"wrote {OUT / f'{name}.png'}")


if __name__ == "__main__":
    main()
