#!/usr/bin/env python3
"""Cut `import/interlude_cards.png` into runtime interlude card art.

The sheet is a 2048x2048 4x4 atlas of full-bleed painted illustrations, not a
sprite sheet: there is no chroma key, no transparent background and nothing to
fit into a canvas contract. `sprite_tools.py cut-grid` would key the corner
colour out and shred the illustration, so this script plain-crops the cells and
keeps the RGB pixels untouched.

Cells 1-8 are the live cards; the layout is documented in
`art_extraction/44-interlude-cards.md`. The delivered sheet also painted cells
9-15 (unrequested, kept as reserve scenes) and cell 16 carries the generator
watermark, so only the eight live cells are shipped to `client/assets/interludes/`.

Output:
    import/interlude_cards/<name>.png       all cut cells (working copy)
    client/assets/interludes/<artId>.png    the eight cards the client loads

Usage:
    py -3 scripts/cut-interlude-cards.py
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "import" / "interlude_cards.png"
WORK = ROOT / "import" / "interlude_cards"
OUT = ROOT / "client" / "assets" / "interludes"

# Row-major names. The first eight are the live cards and match `artId` in
# `data/interludes.json`; the rest stay source-only.
NAMES = [
    "01_robbers", "02_patrol", "03_caravan_help", "04_wounded_stalker",
    "05_mutiny", "06_radio_voice", "07_smuggler", "08_mine_collapse",
    "09_open_road", "10_ruins", "11_junkyard", "12_mountain_pass",
    "13_barrels", "14_overpass", "15_railroad", "16_watermark",
]
LIVE = 8
RUNTIME = [
    "robbers", "patrol", "caravan_help", "wounded_stalker",
    "mutiny", "radio_voice", "smuggler", "mine_collapse",
    # Promoted reserve landscapes (scripts/add-interlude-reserve.py).
    "open_road", "ruins", "junkyard",
]
CELL = 512


def main() -> int:
    if not SOURCE.exists():
        raise SystemExit(f"missing source: {SOURCE}")
    sheet = Image.open(SOURCE).convert("RGB")
    if sheet.width != sheet.height or sheet.width % 4 != 0:
        raise SystemExit(f"expected a square 4x4 sheet, got {sheet.size}")
    cell = sheet.width // 4
    if cell != CELL:
        raise SystemExit(f"expected {CELL}px cells, got {cell}px")

    WORK.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    for index, name in enumerate(NAMES):
        cx, cy = index % 4, index // 4
        crop = sheet.crop((cx * cell, cy * cell, (cx + 1) * cell, (cy + 1) * cell))
        crop.save(WORK / f"{name}.png")
        if index < LIVE or name.split("_", 1)[1] in RUNTIME:
            art_id = name.split("_", 1)[1]
            crop.save(OUT / f"{art_id}.png")
            print(f"{art_id}: {crop.width}x{crop.height} -> {OUT.relative_to(ROOT)}")

    live = {path.stem for path in OUT.glob("*.png")}
    print(f"wrote {len(live)} runtime cards to {OUT.relative_to(ROOT)}: {', '.join(sorted(live))}")
    print(f"wrote {len(NAMES)} working cells to {WORK.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
