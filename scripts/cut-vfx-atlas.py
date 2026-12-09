#!/usr/bin/env python3
"""Cut `import/VFX-atlas.png` into runtime projectile frames.

The generated sheet is 2048x2048, 4x4, flat magenta. The Qwen watermark sits
under the last railgun frame; fill only that bottom strip with magenta before
cutting, otherwise the component finder includes the logo and shrinks the slug.

Output: client/assets/fx/projectiles/{rocket,laser,plasma,railgun}_1..4.png
Run: python3 scripts/cut-vfx-atlas.py
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "import" / "VFX-atlas.png"
CUTTER = ROOT / "art_extraction" / "tools" / "sprite_tools.py"
OUT = ROOT / "client" / "assets" / "fx" / "projectiles"

NAMES = [
    "rocket_1", "rocket_2", "rocket_3", "rocket_4",
    "laser_1", "laser_2", "laser_3", "laser_4",
    "plasma_1", "plasma_2", "plasma_3", "plasma_4",
    "railgun_1", "railgun_2", "railgun_3", "railgun_4",
]


def main() -> int:
    if not SOURCE.exists():
        raise SystemExit(f"missing source: {SOURCE}")
    image = Image.open(SOURCE).convert("RGB")
    # The mark is grey/pink on the flat magenta strip below the last slug; a
    # luma mask also eats the bright steel body, so use a geometric strip.
    image.paste((255, 0, 255), (1540, 1860, 2048, 2048))
    with tempfile.TemporaryDirectory(prefix="vfx-atlas-") as tmp:
        cleaned = Path(tmp) / "VFX-atlas-cut.png"
        frames = Path(tmp) / "frames"
        image.save(cleaned)
        subprocess.run(
            [
                sys.executable,
                str(CUTTER),
                "cut-grid",
                str(cleaned),
                "--out",
                str(frames),
                "--cols",
                "4",
                "--rows",
                "4",
                "--names",
                ",".join(NAMES),
                "--canvas-w",
                "192",
                "--canvas-h",
                "96",
                "--figure-h",
                "84",
                "--align",
                "center",
                "--despill",
            ],
            check=True,
        )
        OUT.mkdir(parents=True, exist_ok=True)
        for name in NAMES:
            shutil.copy2(frames / f"{name}.png", OUT / f"{name}.png")
    print(f"wrote {len(NAMES)} frames to {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
