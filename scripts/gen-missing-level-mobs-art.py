#!/usr/bin/env python3
"""v1.03: procedural 48x48 sprites for the five new high-level mobs.

No external image model is required: each creature is drawn on a 4x canvas
and downsampled to the 48x48 runtime size used by every mob sprite. Golden and
elite variants are built afterwards with art_extraction/tools/gold_variant.py.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "client" / "assets" / "mobs"
S = 4  # supersampling factor
W = 48 * S

OUTLINE = (18, 14, 12, 255)


def canvas() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def save(img: Image.Image, mob_id: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    small = img.resize((48, 48), Image.Resampling.LANCZOS)
    small.save(OUT / f"{mob_id}.png")


def poly(d: ImageDraw.ImageDraw, pts, fill, outline=OUTLINE, width=9):
    scaled = [(x * S, y * S) for x, y in pts]
    d.polygon(scaled, fill=fill)
    d.line(scaled + [scaled[0]], fill=outline, width=width, joint="curve")


def ell(d: ImageDraw.ImageDraw, cx, cy, rx, ry, fill, outline=OUTLINE, width=9):
    d.ellipse(
        ((cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S),
        fill=fill,
        outline=outline,
        width=width,
    )


def rect(d: ImageDraw.ImageDraw, x0, y0, x1, y1, fill, outline=OUTLINE, width=9, radius=3):
    d.rounded_rectangle(
        (x0 * S, y0 * S, x1 * S, y1 * S),
        radius=radius * S,
        fill=fill,
        outline=outline,
        width=width,
    )


def line(d: ImageDraw.ImageDraw, pts, fill, width=7):
    scaled = [(x * S, y * S) for x, y in pts]
    d.line(scaled, fill=fill, width=width, joint="curve")


def cinder_dog() -> Image.Image:
    img, d = canvas()
    fur = (66, 48, 44, 255)
    dark = (38, 28, 28, 255)
    ember = (238, 122, 42, 255)
    hot = (255, 206, 92, 255)
    # tail
    poly(d, [(34, 26), (41, 20), (45, 12), (41, 22), (36, 30)], dark)
    # back legs
    poly(d, [(29, 30), (35, 30), (36, 43), (31, 43)], dark)
    poly(d, [(17, 31), (23, 31), (22, 44), (17, 44)], dark)
    # body
    ell(d, 24, 26, 15, 8, fur)
    # spiky back ridge
    for i, x in enumerate([14, 20, 26, 32]):
        poly(d, [(x - 2, 20), (x, 14 + (i % 2) * 2), (x + 3, 20)], dark, width=6)
    # front legs
    poly(d, [(33, 31), (39, 31), (40, 44), (35, 44)], fur)
    poly(d, [(10, 31), (16, 31), (15, 44), (10, 44)], fur)
    # chest embers
    poly(d, [(36, 24), (42, 26), (40, 32), (35, 31)], ember, width=5)
    # head
    ell(d, 39, 21, 7, 6, fur)
    poly(d, [(43, 19), (47, 22), (43, 25)], dark, width=6)
    # ears
    poly(d, [(35, 16), (37, 10), (40, 16)], dark, width=6)
    poly(d, [(41, 16), (44, 11), (45, 18)], dark, width=6)
    # eye + mouth glow
    ell(d, 41, 20, 1.3, 1.3, hot, outline=ember, width=3)
    line(d, [(44, 24), (47, 24)], hot, width=5)
    # ember stripes
    line(d, [(18, 22), (22, 26)], ember, width=5)
    line(d, [(26, 21), (29, 25)], ember, width=5)
    return img


def steel_ripper() -> Image.Image:
    img, d = canvas()
    steel = (108, 126, 142, 255)
    dark = (52, 64, 78, 255)
    light = (172, 190, 204, 255)
    hazard = (236, 190, 48, 255)
    red = (232, 64, 52, 255)
    # legs
    rect(d, 15, 33, 21, 45, dark, radius=2)
    rect(d, 27, 33, 33, 45, dark, radius=2)
    rect(d, 13, 42, 22, 46, steel, radius=2)
    rect(d, 26, 42, 35, 46, steel, radius=2)
    # torso
    rect(d, 15, 18, 33, 35, steel, radius=6)
    rect(d, 19, 22, 29, 31, dark, radius=3)
    # hazard chest stripe + core
    line(d, [(18, 33), (30, 33)], hazard, width=4)
    ell(d, 24, 26, 2.2, 2.2, red, outline=red, width=2)
    # shoulders
    ell(d, 13, 21, 6, 6, dark)
    ell(d, 35, 21, 6, 6, dark)
    # saw blades instead of hands
    for cx, cy, r in [(8, 29, 6), (40, 29, 6)]:
        pts = []
        import math

        for i in range(16):
            ang = i * math.pi / 8
            radius = r if i % 2 == 0 else r - 2.2
            pts.append((cx + math.cos(ang) * radius, cy + math.sin(ang) * radius))
        poly(d, pts, light, width=6)
        ell(d, cx, cy, 1.8, 1.8, dark, width=4)
    # head
    rect(d, 19, 9, 29, 18, steel, radius=4)
    rect(d, 20, 12, 28, 14.5, red, outline=dark, width=4, radius=1)
    # antenna
    line(d, [(24, 9), (24, 5)], hazard, width=5)
    ell(d, 24, 4, 1.4, 1.4, hazard, outline=dark, width=3)
    return img


def spore_stalker() -> Image.Image:
    img, d = canvas()
    body = (58, 42, 82, 255)
    dark = (34, 24, 52, 255)
    cap = (156, 74, 176, 255)
    spot = (224, 176, 236, 255)
    glow = (128, 236, 92, 255)
    # cloak / legs
    poly(d, [(15, 30), (33, 30), (37, 45), (29, 42), (24, 46), (19, 42), (12, 45)], dark)
    # torso hunched
    ell(d, 24, 27, 10, 9, body)
    # long arms with claws
    poly(d, [(15, 23), (9, 31), (4, 37), (8, 38), (14, 32), (18, 27)], body)
    poly(d, [(33, 23), (39, 31), (44, 37), (40, 39), (34, 32), (30, 27)], body)
    line(d, [(5, 37), (3, 41)], glow, width=4)
    line(d, [(8, 38), (8, 42)], glow, width=4)
    line(d, [(43, 38), (45, 42)], glow, width=4)
    line(d, [(40, 39), (40, 43)], glow, width=4)
    # spore sacs on the back
    ell(d, 13, 22, 4, 4, glow, outline=dark, width=5)
    ell(d, 10, 28, 3, 3, glow, outline=dark, width=5)
    # neck and mushroom cap head
    rect(d, 21, 10, 27, 19, body, width=7, radius=2)
    d.pieslice(
        (11 * S, 2 * S, 37 * S, 22 * S),
        start=180,
        end=360,
        fill=cap,
        outline=OUTLINE,
        width=9,
    )
    line(d, [(12, 12), (36, 12)], dark, width=7)
    for sx, sy, r in [(17, 8, 1.7), (24, 6, 2), (30, 9, 1.5), (21, 11, 1.2), (28, 11, 1.1)]:
        ell(d, sx, sy, r, r, spot, outline=cap, width=2)
    # glowing eyes under the cap
    ell(d, 21, 16, 1.6, 1.6, glow, outline=dark, width=3)
    ell(d, 27, 16, 1.6, 1.6, glow, outline=dark, width=3)
    return img


def rust_titan() -> Image.Image:
    img, d = canvas()
    rust = (158, 86, 44, 255)
    dark = (84, 44, 26, 255)
    steel = (122, 104, 88, 255)
    cyan = (86, 224, 230, 255)
    hot = (255, 176, 64, 255)
    # heavy legs
    rect(d, 12, 32, 22, 46, dark, radius=3)
    rect(d, 26, 32, 36, 46, dark, radius=3)
    rect(d, 9, 42, 23, 46, rust, radius=2)
    rect(d, 25, 42, 39, 46, rust, radius=2)
    # back exhaust pipes
    rect(d, 10, 8, 15, 22, steel, radius=3)
    rect(d, 33, 8, 38, 22, steel, radius=3)
    ell(d, 12, 7, 2.2, 2.2, hot, outline=dark, width=4)
    ell(d, 36, 7, 2.2, 2.2, hot, outline=dark, width=4)
    # giant torso
    rect(d, 11, 15, 37, 35, rust, radius=8)
    rect(d, 16, 19, 32, 31, dark, radius=5)
    # core
    ell(d, 24, 25, 4, 4, cyan, outline=dark, width=5)
    ell(d, 24, 25, 1.6, 1.6, (222, 255, 255, 255), outline=cyan, width=2)
    # shoulder plates
    ell(d, 10, 18, 8, 8, steel)
    ell(d, 38, 18, 8, 8, steel)
    line(d, [(4, 19), (14, 14)], hot, width=4)
    line(d, [(44, 19), (34, 14)], hot, width=4)
    # arms
    rect(d, 3, 22, 12, 38, dark, radius=4)
    rect(d, 36, 22, 45, 38, dark, radius=4)
    rect(d, 3, 34, 13, 41, rust, radius=3)
    rect(d, 35, 34, 45, 41, rust, radius=3)
    # clamp claw on right arm
    poly(d, [(41, 40), (46, 45), (41, 47), (37, 43)], steel, width=5)
    # sunken head
    rect(d, 18, 10, 30, 18, steel, radius=4)
    rect(d, 19, 13, 29, 15.5, cyan, outline=dark, width=3, radius=1)
    return img


def plague_wraith() -> Image.Image:
    img, d = canvas()
    robe = (30, 62, 58, 255)
    dark = (16, 34, 34, 255)
    glow = (156, 242, 96, 255)
    pale = (198, 232, 188, 255)
    # spectral aura wisps
    ell(d, 12, 39, 5, 3, (72, 140, 86, 160), outline=(0, 0, 0, 0), width=1)
    ell(d, 36, 38, 5, 3, (72, 140, 86, 160), outline=(0, 0, 0, 0), width=1)
    # tattered robe body
    poly(d, [(24, 12), (36, 24), (40, 38), (34, 44), (30, 39), (26, 46), (21, 40), (16, 45), (11, 38), (14, 25)], robe)
    # hood shadow
    poly(d, [(15, 20), (24, 8), (33, 20), (30, 28), (18, 28)], dark, width=7)
    # inner face shadow
    ell(d, 24, 20, 6, 5, (8, 18, 18, 255), width=5)
    # glowing eyes
    ell(d, 21.5, 19.5, 1.8, 1.8, glow, outline=glow, width=2)
    ell(d, 26.5, 19.5, 1.8, 1.8, glow, outline=glow, width=2)
    # gas-mask mouth
    ell(d, 24, 24.5, 2.6, 2.0, pale, outline=dark, width=3)
    # skeletal hands
    line(d, [(14, 29), (8, 33)], pale, width=5)
    line(d, [(8, 33), (5, 30)], pale, width=4)
    line(d, [(8, 33), (5, 36)], pale, width=4)
    line(d, [(34, 29), (40, 33)], pale, width=5)
    line(d, [(40, 33), (43, 30)], pale, width=4)
    line(d, [(40, 33), (43, 36)], pale, width=4)
    # chest spores
    ell(d, 24, 33, 2.2, 2.2, glow, outline=dark, width=3)
    ell(d, 20, 37, 1.3, 1.3, glow, outline=dark, width=2)
    ell(d, 29, 36, 1.4, 1.4, glow, outline=dark, width=2)
    # torn hem glow lines
    line(d, [(18, 39), (17, 43)], glow, width=3)
    line(d, [(33, 39), (34, 43)], glow, width=3)
    return img


MOBS = {
    "cinder_dog": cinder_dog,
    "steel_ripper": steel_ripper,
    "spore_stalker": spore_stalker,
    "rust_titan": rust_titan,
    "plague_wraith": plague_wraith,
}


def main() -> None:
    for mob_id, draw_fn in MOBS.items():
        save(draw_fn(), mob_id)
        print(f"wrote {mob_id}.png")


if __name__ == "__main__":
    main()
