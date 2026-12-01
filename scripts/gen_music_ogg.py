#!/usr/bin/env python3
"""Convert WAV music masters to loop-friendly OGG Vorbis for the browser.

WAV masters stay in import/music/ (gitignored). Runtime files go to
client/assets/audio/music/ and are committed with the game.

Usage:
  python3 scripts/gen_music_ogg.py
  python3 scripts/gen_music_ogg.py --check
  python3 scripts/gen_music_ogg.py --ffmpeg /usr/bin/ffmpeg
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "import" / "music"
OUT = ROOT / "client" / "assets" / "audio" / "music"
QUALITY = "4"  # ~128 kbps Vorbis, the same target as the Mirotok pipeline

MAP = {
    "Ural Wasteland1.wav": "ural_wasteland_1.ogg",
    "Ural Drift1.wav": "ural_drift_1.ogg",
    "Ural Wasteland2.wav": "ural_wasteland_2.ogg",
    "Ural Drift2.wav": "ural_drift_2.ogg",
    "Ural Winter.wav": "ural_winter.ogg",
    "Ural Drift3.wav": "ural_drift_3.ogg",
}


def find_ffmpeg(explicit: str) -> str:
    if explicit:
        return explicit
    env = os.environ.get("FFMPEG", "").strip()
    if env:
        return env
    found = shutil.which("ffmpeg")
    if found:
        return found
    sys.exit("ffmpeg не найден: передай --ffmpeg или задай FFMPEG")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--ffmpeg", default="")
    args = ap.parse_args()

    missing = [name for name in MAP if not (SRC / name).exists()]
    if missing:
        print("нет WAV-мастеров:")
        for name in missing:
            print(f"  {name}")
        return 1
    print(f"мастеров на месте: {len(MAP)}")
    if args.check:
        return 0

    ffmpeg = find_ffmpeg(args.ffmpeg)
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for src_name, dst_name in MAP.items():
        target = OUT / dst_name
        cmd = [
            ffmpeg,
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(SRC / src_name),
            "-vn",
            "-map_metadata",
            "-1",
            "-c:a",
            "libvorbis",
            "-q:a",
            QUALITY,
            str(target),
        ]
        subprocess.run(cmd, check=True)
        size = target.stat().st_size
        total += size
        print(f"  {dst_name}: {size / 1_048_576:.2f} MB")
    print(f"итого: {total / 1_048_576:.2f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
