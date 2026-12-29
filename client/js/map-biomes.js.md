# map-biomes.js

Ground textures for the world map: four seamless 512x512 tiles cut from the biome atlas by `scripts/cut-map-biomes.py`.

Exports:
- `BIOME_TILES` — biome name → tile URL (`grass`, `dirt`, `desert`, `ash`).
- `BIOME_NAMES` — atlas order.
- `biomeTileUrl(biome)` — URL or null for unknown names.

The list is deliberately explicit so a missing file surfaces as a test failure instead of a silent 404 on the map screen.
