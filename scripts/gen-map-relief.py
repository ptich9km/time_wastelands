#!/usr/bin/env python3
"""Generate a seamless hill-shade overlay for the world map.

The four biome tiles give the ground its colour, but read flat. This script
builds a periodic height field (FFT random phases with a 1/f^1.7 spectrum),
lights it from the north-west and writes a mid-gray soft-light overlay:

    client/assets/textures/map/relief_shade.png  (512x512 RGB, tileable)

On the map the image is stretched across the whole 360x360 field with
`mix-blend-mode: soft-light`, so light slopes brighten and lee slopes darken
the ground textures without touching their hues.

Usage:
    py -3 scripts/gen-map-relief.py
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "client" / "assets" / "textures" / "map" / "relief_shade.png"

SIZE = 512
SEED = 930_093
RELIEF_STRENGTH = 0.46


def periodic_height(size: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.fftfreq(size)[None, :]
    radius = np.sqrt(fx * fx + fy * fy)
    radius[0, 0] = 1.0
    amplitude = 1.0 / np.power(radius, 1.7)
    amplitude[0, 0] = 0.0
    # Keep only low/mid frequencies; high frequencies turn into noise.
    amplitude[radius > 0.11] = 0.0
    phases = rng.uniform(0.0, 2.0 * np.pi, size=(size, size))
    spectrum = amplitude * np.exp(1j * phases)
    height = np.real(np.fft.ifft2(spectrum))
    height -= height.mean()
    peak = np.abs(height).max() or 1.0
    return height / peak


def hillshade(height: np.ndarray, strength: float) -> np.ndarray:
    # Periodic central differences.
    dzdx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dzdy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    # Light comes from the upper-left (north-west): x grows right, y grows down.
    slope = -(dzdx - dzdy)
    norm = np.tanh(slope * 26.0)
    # Mid-gray is neutral for soft-light; highlights and shadows sit around it.
    return 0.5 + norm * strength * 0.5


def main() -> None:
    height = periodic_height(SIZE, SEED)
    shade = hillshade(height, RELIEF_STRENGTH)
    grain = np.random.default_rng(SEED + 1).normal(0.0, 0.008, size=(SIZE, SIZE))
    value = np.clip(shade + grain, 0.0, 1.0)
    gray = (value * 255.0).astype(np.uint8)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.dstack([gray, gray, gray]), "RGB").save(OUT)
    print(f"wrote {OUT.relative_to(ROOT)} ({SIZE}x{SIZE})")


if __name__ == "__main__":
    main()
