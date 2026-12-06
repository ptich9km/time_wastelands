#!/usr/bin/env python3
"""Trim and normalize CCO weapon SFX into small runtime MP3s.

Sources stay in import/ (gitignored):
  import/Prepared SFX Library/  - OpenGameArt "The Free Firearm Sound Library" (CCO)
  import/Gunreload/             - OpenGameArt "Gun reload sounds" (CCO)

Runtime files go to client/assets/audio/sfx/weapons/ (committed).
The fire masters are 96 kHz / 24-bit / stereo with long room tails. We take a
short window around the first shot, mix to mono, resample to 44.1 kHz, apply a
short fade, normalize the peak to 0.92 and encode a compact MP3.

Requires numpy and soundfile:
  python -m pip install soundfile

Usage:
  python scripts/gen_weapon_sfx.py
  python scripts/gen_weapon_sfx.py --check
"""
from __future__ import annotations

import argparse
import sys
import wave
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
FIRE_SRC = ROOT / "import" / "Prepared SFX Library"
RELOAD_SRC = ROOT / "import" / "Gunreload"
OUT = ROOT / "client" / "assets" / "audio" / "sfx" / "weapons"

# name -> (relative source, start seconds, duration seconds)
FIRE = {
    "pistol": ("1911/A_42P.wav", 0.85, 1.10),
    "rifle": ("AK-47/C_28P.wav", 0.55, 1.10),
    "carbine": ("AR-15/D_32P.wav", 0.62, 1.10),
    "smg": ("PPSh/P_22P.wav", 1.05, 1.30),
    "sniper": ("Mosin Nagant/M_21P.wav", 0.95, 1.50),
    "shotgun": ("Model 12/K_17P.wav", 0.85, 1.20),
    "mg": ("AK-47/C_27P.wav", 0.20, 1.80),
}

RELOAD = {
    "reload_pistol": "gunreload1.wav",
    "reload_rifle": "assaultriflereload1.wav",
    "reload_shotgun": "shotguncock.wav",
}


def read_pcm(path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(path), "rb") as src:
        channels = src.getnchannels()
        width = src.getsampwidth()
        rate = src.getframerate()
        raw = src.readframes(src.getnframes())
    if width == 3:
        b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
        value = (
            b[:, 0].astype(np.int32)
            | (b[:, 1].astype(np.int32) << 8)
            | (b[:, 2].astype(np.int32) << 16)
        )
        value = np.where(value >= 1 << 23, value - (1 << 24), value)
        data = value.astype(np.float32) / 8388608.0
    elif width == 2:
        data = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    else:
        raise SystemExit(f"{path}: unsupported sample width {width}")
    return data.reshape(-1, channels).mean(axis=1), rate


def write_mono_mp3(path: Path, data: np.ndarray, rate: int) -> None:
    sf.write(str(path), data, rate, format="MP3", subtype="MPEG_LAYER_III")


def fire_clip(rel: str, start: float, duration: float) -> tuple[np.ndarray, int]:
    data, rate = read_pcm(FIRE_SRC / rel)
    a = int(start * rate)
    b = min(len(data), int((start + duration) * rate))
    clip = data[a:b].copy()
    fade_in = int(0.005 * rate)
    fade_out = int(0.03 * rate)
    if len(clip) > fade_in:
        clip[:fade_in] *= np.linspace(0.0, 1.0, fade_in)
    if len(clip) > fade_out:
        clip[-fade_out:] *= np.linspace(1.0, 0.0, fade_out)
    target = 44100
    out_len = int(round(len(clip) * target / rate))
    clip = np.interp(
        np.linspace(0.0, len(clip) - 1, out_len),
        np.arange(len(clip)),
        clip,
    )
    peak = float(np.abs(clip).max()) or 1.0
    return clip / peak * 0.92, target


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="verify files exist")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    expected: list[Path] = []

    for name, (rel, start, duration) in FIRE.items():
        target = OUT / f"{name}.mp3"
        expected.append(target)
        if args.check:
            continue
        data, rate = fire_clip(rel, start, duration)
        write_mono_mp3(target, data, rate)
        print(f"{name}: {len(data) / rate:.2f}s, {target.stat().st_size // 1024} KB")

    for name, rel in RELOAD.items():
        target = OUT / f"{name}.mp3"
        expected.append(target)
        if args.check:
            continue
        data, rate = read_pcm(RELOAD_SRC / rel)
        peak = float(np.abs(data).max()) or 1.0
        write_mono_mp3(target, data / peak * 0.9, rate)
        print(f"{name}: {len(data) / rate:.2f}s, {target.stat().st_size // 1024} KB")

    missing = [p for p in expected if not p.exists()]
    if missing:
        for path in missing:
            print(f"missing {path.relative_to(ROOT)}", file=sys.stderr)
        return 1
    if args.check:
        print(f"ok: {len(expected)} weapon sfx files")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
