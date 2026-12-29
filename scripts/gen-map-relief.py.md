# gen-map-relief.py

Generates a seamless 512x512 mid-gray hill-shade overlay for the world map:
`client/assets/textures/map/relief_shade.png` (RGB, tileable).

- Periodic height field built via FFT random phases with a 1/f^1.7 spectrum
  (fixed SEED 930093), low/mid frequencies only; lit from north-west.
- Output is neutral mid-gray for CSS `mix-blend-mode: soft-light`: light slopes
  brighten, lee slopes darken the biome tiles without touching their hues.
- Companion to `cut-map-biomes.py` (which produces the colour tiles it shades).
- Deterministic (fixed seeds), so idempotent.
