# bake-map-ground.py

Bakes the world-map ground (radial wash + dirt tile + three biome tile layers
masked by blurred BIOME_BLOBS ellipses + soft-light relief shade) into the
single static texture `client/assets/textures/map/ground_baked.png`.

## Why

The runtime used to rasterize that stack as SVG layers with an SVG
`feGaussianBlur` and a CSS `filter: blur()` / `mix-blend-mode`, re-rasterized
on every repaint (the marker animation invalidates paint ~6x/s) — measured as
an FPS drop from 60 to 37 on the map screen. The baked texture turns the whole
ground into one plain image.

## Inputs and re-runs

- `client/js/map-art.js` `BIOME_BLOBS` is parsed with a regex — the literal
  shape (`[cx, cy, rx, ry]` tuples, biomes at 2-space indent) must stay intact.
- Biome/relief textures: `client/assets/textures/map/biome_*.png`,
  `relief_shade.png`.
- Re-run after changing blobs or textures: `python3 scripts/bake-map-ground.py`.
  Idempotent: always rebuilds from sources, safe to run repeatedly.
- Scale: 4 texture px per world unit → 1436×1436 PNG (~2.9 MB).

## Client side

`client/js/screens/map.js` draws `.map-ground` (the baked image) plus a
per-refresh canvas-rasterized territory wash (`.map-territory-image`) — that
wash is dynamic (faction control changes), so it is baked into an offscreen
canvas at runtime, not into the static texture.
