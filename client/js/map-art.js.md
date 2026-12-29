# map-art.js

Illustrated world-map art: terrain stamps and location icons as transparent PNGs cut from Qwen atlases (`scripts/cut-map-art.py`). Placement is deterministic (hash-seeded) so the same map always renders identically and tests can reason about it.

Exports:
- `TERRAIN_STAMP_SIZE` / `TERRAIN_STAMPS` / `BIOME_STAMPS` / `BIOME_BLOBS` — stamp footprints, asset URLs and per-biome pools (repeating a name raises its chance).
- `biomeAtPoint(x, y)` — default biome field for decor placement.
- `LOCATION_ICON_KEYS` / `LOCATION_ICONS` / `LOCATION_ICON_OVERRIDES` — location icon assets and per-location overrides.
- `hashText(text)`, `locationArtKey(loc)` — deterministic seed per location.
- `locationIconUrl(loc)` — icon URL with override handling.
- `buildTerrainDecor(locations, bounds, biomeAt)` — full decor list (stamp, position, flip) from location coordinates.

Gotcha: the map screen must not randomize outside this module, or determinism (and tests) break.
