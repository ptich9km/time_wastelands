# 57. World map relief, terrain stamps and location icons (v0.93)

The world map stopped being a flat 12x12 biome matrix. It now reads as an
illustrated pseudo-relief field: soft masked biome blobs over a dirt base,
a seamless hill-shade overlay, deterministic terrain stamps and hand-painted
location icons with faction flags.

## Sources (human originals, `import/`)

Both sheets were generated in Qwen chat (`Qwen-Image 3.0`, 1:1) on flat
magenta, 2048x2048 RGBA, and downloaded to `import/`:

- `import/map_terrain_atlas_4x4.png`
- `import/map_locations_atlas_4x4.png`

### Terrain atlas prompt (4x4, 16 stamps)

```text
Game asset atlas: 16 hand-painted cartoon RPG world-map terrain stamps arranged in a strict 4x4 grid of equal square cells, each stamp centered in its own cell with clear empty margin, on a flat solid #FF00FF magenta background. Chunky bold silhouettes, dark brown outlines, rich saturated colors, top-down three-quarter illustrated game map style, painted shading, no text, no labels, no grid lines, no frames, no watermark, no purple colors inside the art. Row 1: (1) grey rocky mountain range with three snowy peaks, (2) dense pine forest cluster of six chunky evergreen trees, (3) grove of three dead leafless trees with twisted dark branches, (4) cluster of three rounded grassy green hills. Row 2: (5) brown wasteland boulder outcrop, (6) dark scorched impact crater with rubble ring, (7) cluster of golden sand dunes, (8) clump of desert scrub bushes with a green cactus. Row 3: (9) dark volcanic ash mound with cracked ground, (10) red-rock canyon mesa, (11) patch of scattered grey rubble and pebbles, (12) patch of tall grass with small yellow flowers. Row 4: (13) single large oak tree with wide crown, (14) three leafy bushes, (15) small muddy pool with reeds, (16) cluster of burnt tree stumps. Every stamp must have a complete silhouette, thick shapes, readable at small size, no thin lines. Square 2048x2048 image.
```

Row-major names:
`mountains, pine_forest, dead_trees, hills, rocks, crater, dunes,
desert_scrub, ash_mound, mesa, rubble, grass_flowers, oak_tree, bushes,
reed_pool, burnt_stumps`.

### Location icon atlas prompt (4x4, 16 icons)

```text
Create ONE 2048x2048 PNG game world-map icon sprite sheet, exact 4x4 grid, 16 equal 512x512 cells, flat solid magenta #FF00FF background. Hand-painted cartoon RPG map location icons, top-down three-quarter view, chunky silhouettes, dark outlines, warm colors, no purple, no text, labels, grid lines, shadows or watermark, each centered. Row 1: neutral trade city; red-brick industrial city; blue-roof stone city; teal-roof old town. Row 2: gold pagoda palace city; caravan trade post with tents and wagons; wooden mine headframe with pulley; open-pit quarry with crane. Row 3: cave mine entrance; ruined factory; ruined small houses; camp of tents with campfire. Row 4: radioactive waste barrels with green glow; roadside gas station shack; ancient stone arch ruins; wooden road signpost with watchtower.
```

Row-major keys:
`city_neutral, city_soviet, city_usa, city_europe, city_china,
caravan_stop, mine_headframe, mine_pit, mine_cave, ruins_factory,
ruins_house, camp_tents, waste_barrels, shack, ruins_arch, road_post`.

## Cutting

`scripts/cut-map-art.py` clears the Qwen watermark band in the last cell of
each sheet, then calls `art_extraction/tools/sprite_tools.py cut-grid` with
`--canvas-w 192 --canvas-h 192 --figure-h 184 --align center
--despill-fringe`. Output:

- `client/assets/map/terrain/<name>.png` — 192x192 RGBA
- `client/assets/map/locations/<key>.png` — 192x192 RGBA

```bash
py -3 scripts/cut-map-art.py
```

## Relief overlay and map wiring

- `scripts/gen-map-relief.py` builds a seamless 512x512 hill-shade overlay
  from a periodic FFT height field (NW light) into
  `client/assets/textures/map/relief_shade.png`, drawn over the field with
  `mix-blend-mode: soft-light`.
- `client/js/map-art.js` owns the stamp lists, biome blobs
  (`BIOME_BLOBS` / `biomeAtPoint`), deterministic stamp scatter
  (`buildTerrainDecor`) and location icon mapping (`locationArtKey`).
  Scatter builds clustered features on a 9x9 grid — groves of 3-7 trees,
  mountain ranges of 3-5 peaks, hills with trees, rock/ash groves, ponds,
  dune fields — from shuffled per-biome bags, plus small filler accents
  (~385 stamps total).
- `client/js/screens/map.js` paints the dirt base + three blurred masked
  biome layers, relief, stamps, curved road paths and 68px art markers with a
  faction flag. The old 12x12 `.map-cell` nodes stay in the DOM as metadata
  only (`opacity: 0`).
- `tests/v093-map-art.test.js` pins the 32 PNGs at 192x192 RGBA, the relief
  overlay, icon mapping over the real world data, and stamp placement
  clearance; `tests/client-map.test.js` covers the DOM hooks.
