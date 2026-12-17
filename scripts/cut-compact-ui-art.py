#!/usr/bin/env python3
"""Cut the Qwen compact-UI icon atlas into 15 runtime 32x32 RGBA icons.

Source: `import/ui_compact_icons_atlas_4x4.png` (2048x2048 magenta 4x4
sheet). Panel 16 is the reserved watermark cell and is not cut. Frames go to
`client/assets/icons/ui/compact/`.

Usage:
    py -3 scripts/cut-compact-ui-art.py
"""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPRITE_TOOLS = ROOT / "art_extraction" / "tools" / "sprite_tools.py"

CANVAS = 32
FIGURE_H = 28
GRID = 4

NAMES = [
    "shop_regular",
    "shop_faction",
    "shop_office",
    "faction_header",
    "lobby_header",
    "perks_header",
    "branch_combat",
    "branch_survival",
    "branch_social",
    "branch_military",
    "branch_psi",
    "wallet",
    "office_store",
    "office_blueprint",
    "faction_tokens",
]

SOURCE = ROOT / "import" / "ui_compact_icons_atlas_4x4.png"
OUT_DIR = ROOT / "client" / "assets" / "icons" / "ui" / "compact"


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"missing source atlas: {SOURCE}")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="tw-compact-ui-art-") as temp_dir:
        cut_dir = Path(temp_dir) / "frames"
        command = [
            sys.executable,
            str(SPRITE_TOOLS),
            "cut-grid",
            str(SOURCE),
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
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        for old in OUT_DIR.glob("*.png"):
            old.unlink()
        for name in NAMES:
            src = cut_dir / f"{name}.png"
            if not src.exists():
                raise SystemExit(f"missing cut frame: {name}")
            (OUT_DIR / f"{name}.png").write_bytes(src.read_bytes())
    print(f"cut {len(NAMES)} compact UI icons -> {OUT_DIR.relative_to(ROOT)} ({CANVAS}x{CANVAS})")


if __name__ == "__main__":
    main()
