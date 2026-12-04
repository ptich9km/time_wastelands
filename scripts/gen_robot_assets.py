#!/usr/bin/env python3
"""Generate the placeholder robot-race atlas and helper portrait.

The final art contract lives in art_extraction/22-robot-race.md. This script
exists so the playable race has readable 48x48 runtime sprites without an
external image model. Sources are written to import/ (gitignored); the runtime
PNGs are cut with sprite_tools.py and committed separately.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "art_extraction" / "tools"))
import sprite_tools as st
IMPORT = ROOT / "import"
MAGENTA = (255, 0, 255, 255)
OUTLINE = (15, 12, 10, 255)

PANEL_W = 1024
PANEL_H = 682
ROBOTS = [
    "robot_integral",
    "robot_arduino",
    "robot_stm32",
    "robot_orange_pi",
    "robot_raspberry_pi",
    "robot_repka_pi",
]

PALETTES = {
    "robot_integral": ((196, 184, 154), (122, 59, 42), (58, 90, 58)),
    "robot_arduino": ((54, 132, 126), (36, 82, 78), (194, 122, 51)),
    "robot_stm32": ((54, 92, 156), (30, 54, 94), (194, 122, 51)),
    "robot_orange_pi": ((196, 112, 40), (118, 60, 20), (58, 90, 58)),
    "robot_raspberry_pi": ((154, 46, 68), (92, 26, 40), (194, 122, 51)),
    "robot_repka_pi": ((86, 132, 54), (48, 78, 32), (194, 122, 51)),
}


def rr(draw: ImageDraw.ImageDraw, box, radius, fill, outline=OUTLINE, width=8):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def wheel(draw, cx, cy, radius, fill):
    draw.ellipse(
        (cx - radius, cy - radius, cx + radius, cy + radius),
        fill=fill,
        outline=OUTLINE,
        width=8,
    )
    draw.ellipse(
        (cx - radius // 3, cy - radius // 3, cx + radius // 3, cy + radius // 3),
        fill=(58, 58, 58, 255),
        outline=OUTLINE,
        width=6,
    )


def draw_robot(kind: str, draw: ImageDraw.ImageDraw, cx: int, cy: int) -> None:
    body, dark, accent = PALETTES[kind]

    if kind == "robot_integral":
        rr(draw, (cx - 230, cy - 210, cx + 210, cy + 40), 34, body)
        rr(draw, (cx - 170, cy - 170, cx + 80, cy - 30), 16, (36, 54, 40, 255))
        rr(draw, (cx - 150, cy - 150, cx + 60, cy - 50), 10, (84, 130, 88, 255), width=4)
        rr(draw, (cx - 230, cy - 250, cx + 210, cy - 205), 18, dark)
        rr(draw, (cx + 90, cy - 160, cx + 185, cy - 40), 12, accent)
        wheel(draw, cx - 150, cy + 80, 72, dark)
        wheel(draw, cx + 110, cy + 80, 72, dark)
        rr(draw, (cx - 215, cy + 35, cx + 190, cy + 55), 10, OUTLINE, width=2)
        rr(draw, (cx - 205, cy - 20, cx - 140, cy + 30), 8, accent)
    elif kind == "robot_arduino":
        rr(draw, (cx - 160, cy - 140, cx + 160, cy + 100), 42, body)
        rr(draw, (cx - 110, cy - 195, cx + 110, cy - 130), 18, dark)
        draw.rectangle((cx - 82, cy - 178, cx + 78, cy - 146), fill=accent, outline=OUTLINE, width=6)
        draw.ellipse((cx - 54, cy - 80, cx - 20, cy - 46), fill=(220, 230, 220, 255), outline=OUTLINE, width=6)
        draw.ellipse((cx + 20, cy - 80, cx + 54, cy - 46), fill=(220, 230, 220, 255), outline=OUTLINE, width=6)
        rr(draw, (cx - 95, cy + 20, cx - 35, cy + 84), 12, dark)
        rr(draw, (cx + 35, cy + 20, cx + 95, cy + 84), 12, dark)
        wheel(draw, cx - 120, cy + 108, 44, dark)
        wheel(draw, cx + 120, cy + 108, 44, dark)
        draw.line((cx, cy - 195, cx, cy - 265), fill=OUTLINE, width=12)
        draw.ellipse((cx - 18, cy - 285, cx + 18, cy - 249), fill=accent, outline=OUTLINE, width=6)
    elif kind == "robot_stm32":
        rr(draw, (cx - 135, cy - 110, cx + 135, cy + 90), 28, body)
        rr(draw, (cx - 95, cy - 160, cx + 95, cy - 105), 14, dark)
        draw.rectangle((cx - 45, cy - 145, cx + 45, cy - 120), fill=accent, outline=OUTLINE, width=5)
        draw.ellipse((cx - 32, cy - 55, cx + 32, cy + 9), fill=(214, 224, 220, 255), outline=OUTLINE, width=6)
        for dx in (-100, -55, 55, 100):
            draw.line((cx + dx, cy + 80, cx + dx * 1.25, cy + 190), fill=OUTLINE, width=20)
            draw.line((cx + dx, cy + 80, cx + dx * 1.25, cy + 190), fill=dark, width=10)
    elif kind == "robot_orange_pi":
        draw.ellipse((cx - 170, cy - 170, cx + 170, cy + 170), fill=body, outline=OUTLINE, width=8)
        draw.ellipse((cx - 105, cy - 105, cx + 105, cy + 105), fill=dark, outline=OUTLINE, width=6)
        draw.ellipse((cx - 56, cy - 56, cx + 56, cy + 56), fill=accent, outline=OUTLINE, width=6)
        draw.ellipse((cx - 20, cy - 20, cx + 20, cy + 20), fill=(235, 235, 215, 255), outline=OUTLINE, width=5)
        draw.line((cx - 120, cy - 170, cx - 120, cy - 250), fill=OUTLINE, width=12)
        draw.line((cx + 120, cy - 170, cx + 120, cy - 250), fill=OUTLINE, width=12)
        wheel(draw, cx - 135, cy + 150, 54, dark)
        wheel(draw, cx + 135, cy + 150, 54, dark)
    elif kind == "robot_raspberry_pi":
        rr(draw, (cx - 190, cy - 150, cx + 190, cy + 120), 30, body)
        rr(draw, (cx - 150, cy - 205, cx + 150, cy - 140), 16, dark)
        draw.rectangle((cx - 100, cy - 190, cx + 100, cy - 154), fill=(34, 34, 34, 255), outline=OUTLINE, width=5)
        draw.ellipse((cx - 38, cy - 172, cx - 18, cy - 152), fill=accent, outline=OUTLINE, width=4)
        draw.ellipse((cx + 18, cy - 172, cx + 38, cy - 152), fill=(230, 230, 210, 255), outline=OUTLINE, width=4)
        rr(draw, (cx - 210, cy + 40, cx - 110, cy + 150), 30, dark)
        rr(draw, (cx + 110, cy + 40, cx + 210, cy + 150), 30, dark)
        draw.line((cx - 120, cy - 205, cx - 160, cy - 280), fill=OUTLINE, width=12)
        draw.line((cx + 120, cy - 205, cx + 160, cy - 280), fill=OUTLINE, width=12)
        draw.line((cx - 100, cy + 130, cx + 100, cy + 130), fill=OUTLINE, width=12)
    else:  # robot_repka_pi
        rr(draw, (cx - 210, cy - 100, cx + 180, cy + 90), 24, body)
        rr(draw, (cx - 160, cy - 155, cx + 100, cy - 95), 14, dark)
        draw.rectangle((cx - 120, cy - 140, cx + 55, cy - 110), fill=accent, outline=OUTLINE, width=5)
        draw.ellipse((cx - 70, cy - 55, cx - 20, cy - 5), fill=(230, 230, 210, 255), outline=OUTLINE, width=5)
        draw.ellipse((cx + 15, cy - 55, cx + 65, cy - 5), fill=(230, 230, 210, 255), outline=OUTLINE, width=5)
        rr(draw, (cx + 150, cy - 40, cx + 245, cy + 60), 18, accent)
        wheel(draw, cx - 140, cy + 115, 62, dark)
        wheel(draw, cx + 90, cy + 115, 62, dark)
        rr(draw, (cx - 220, cy + 20, cx - 160, cy + 70), 10, OUTLINE, width=2)


def make_atlas(path: Path) -> None:
    sheet = Image.new("RGBA", (PANEL_W * 2, PANEL_H * 3), MAGENTA)
    draw = ImageDraw.Draw(sheet)
    for index, name in enumerate(ROBOTS):
        col = index % 2
        row = index // 2
        cx = col * PANEL_W + PANEL_W // 2
        cy = row * PANEL_H + PANEL_H // 2 + 20
        draw_robot(name, draw, cx, cy)
    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(path)


def make_portrait(path: Path) -> None:
    sheet = Image.new("RGBA", (512, 512), MAGENTA)
    draw = ImageDraw.Draw(sheet)
    cx, cy = 256, 270
    body, dark, accent = PALETTES["robot_integral"]
    rr(draw, (cx - 180, cy - 180, cx + 180, cy + 150), 34, body)
    rr(draw, (cx - 130, cy - 130, cx + 80, cy + 20), 18, (36, 54, 40, 255))
    rr(draw, (cx - 110, cy - 110, cx + 55, cy - 5), 10, (84, 130, 88, 255), width=4)
    draw.ellipse((cx - 80, cy - 95, cx - 20, cy - 35), fill=(220, 230, 210, 255), outline=OUTLINE, width=6)
    draw.ellipse((cx + 5, cy - 95, cx + 65, cy - 35), fill=(220, 230, 210, 255), outline=OUTLINE, width=6)
    rr(draw, (cx - 190, cy - 225, cx + 190, cy - 175), 18, dark)
    draw.line((cx, cy - 225, cx, cy - 300), fill=OUTLINE, width=14)
    draw.ellipse((cx - 18, cy - 320, cx + 18, cy - 284), fill=accent, outline=OUTLINE, width=6)

    # The helper is a runtime NPC portrait, not an atlas source. Key the
    # magenta background here so a regenerated file never shows a magenta box.
    rgb = np.array(sheet.convert("RGB"))
    clean, alpha = st.sheet_alpha(rgb, st.corner_median(rgb))
    frame, _ = st.fit_frame(clean, alpha, (128, 128), 112, 119, align="center")
    path.parent.mkdir(parents=True, exist_ok=True)
    frame.save(path)


if __name__ == "__main__":
    IMPORT.mkdir(parents=True, exist_ok=True)
    make_atlas(IMPORT / "robot_race_atlas.png")
    make_portrait(IMPORT / "robot_helper_portrait.png")
    print("wrote", IMPORT / "robot_race_atlas.png")
    print("wrote", IMPORT / "robot_helper_portrait.png")
