#!/usr/bin/env python3
"""Cut the Qwen achievements badge atlas into 16 runtime 96x96 RGBA icons.

Source: `import/achievements_badges_atlas_4x4.png` (2048x2048 magenta 4x4
sheet). The last cell must be plain magenta (watermark slot); its lower band
is cleared to the panel background before cutting. Frames go to
`client/assets/icons/ui/achievements/`.

Usage:
    python3 scripts/cut-achievements-art.py
"""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SPRITE_TOOLS = ROOT / "art_extraction" / "tools" / "sprite_tools.py"

CANVAS = 96
FIGURE_H = 88
GRID = 4
PANEL = 512

# Runtime ids used by client/js/screens/achievements.js. Row 4 slot 15 is the
# deliberately empty magenta cell (Qwen watermark slot) and ships nothing.
NAMES = [
    "combat",
    "wealth",
    "world",
    "quests",
    "service",
    "craft",
    "padlock",
    "crown",
    "wreath_bronze",
    "wreath_silver",
    "wreath_gold",
    "torch",
    "boot",
    "handshake",
    "emblem",
    # Slot 16 is the deliberately empty magenta cell (Qwen watermark slot);
    # it is not listed because sprite_tools fails the run on empty cells.
]

# Only these frames are installed; the rest stay as cut reserve.
LIVE = {"combat", "wealth", "world", "quests", "craft", "emblem", "crown"}

SOURCE = ROOT / "import" / "achievements_badges_atlas_4x4.png"
OUT_DIR = ROOT / "client" / "assets" / "icons" / "ui" / "achievements"


def clean_last_cell(source: Path, cut_y: int, target: Path) -> None:
    image = Image.open(source).convert("RGB")
    array = np.array(image)
    cell = array[PANEL * (GRID - 1) : PANEL * GRID, PANEL * (GRID - 1) : PANEL * GRID]
    background = np.median(cell[4:20, 4:20].reshape(-1, 3), axis=0).astype(np.uint8)
    cell[cut_y:, :, :] = background
    array[PANEL * (GRID - 1) : PANEL * GRID, PANEL * (GRID - 1) : PANEL * GRID] = cell
    Image.fromarray(array, "RGB").save(target)


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"missing source atlas: {SOURCE}")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="tw-achievements-art-") as temp_dir:
        cleaned = Path(temp_dir) / "cleaned.png"
        clean_last_cell(SOURCE, 400, cleaned)
        cut_dir = Path(temp_dir) / "frames"
        command = [
            sys.executable,
            str(SPRITE_TOOLS),
            "cut-grid",
            str(cleaned),
            "--out",
            str(cut_dir),
            "--cols",
            str(GRID),
            "--rows",
            str(GRID),
            "--names",
            ",".join(NAMES),
            "--canvas-w",
            str(CANVAS),
            "--canvas-h",
            str(CANVAS),
            "--figure-h",
            str(FIGURE_H),
            "--align",
            "center",
            "--despill-fringe",
        ]
        result = subprocess.run(command, capture_output=True, text=True)
        if result.returncode != 0:
            sys.stderr.write(result.stdout)
            sys.stderr.write(result.stderr)
            raise SystemExit(result.returncode)
        for old in OUT_DIR.glob("*.png"):
            old.unlink()
        installed = []
        for name in NAMES:
            src = cut_dir / f"{name}.png"
            if not src.exists():
                raise SystemExit(f"missing cut frame: {name}")
            if name in LIVE:
                (OUT_DIR / f"{name}.png").write_bytes(src.read_bytes())
                installed.append(name)
    print(f"cut {len(installed)} achievements icons -> {OUT_DIR.relative_to(ROOT)} ({CANVAS}x{CANVAS})")


if __name__ == "__main__":
    main()
