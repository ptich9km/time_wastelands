# cut-map-biomes.py

Turns `import/atlas_map_biomes.png` (2x2 sheet of 1024x1024 ground textures:
grass, dirt, desert, ash; art_extraction/37) into four seamless 512x512 RGB
map tiles in `client/assets/textures/map/biome_<name>.png`.

- Watermark: the ash panel's bottom-right rectangle is replaced with a patch
  of the same panel, feather-blended (no visible edge).
- Seamlessness: raw panels measured 8-23/255 cross-seam error; each panel is
  cross-faded with a half-tile-rolled copy so borders wrap by construction.
  The cost is a soft ghosting band along borders — check the 2x2 `--preview`.
- Prints seam dx/dy before -> after per tile; `--skip-seamless` keeps raw
  panels for debugging.
- Output has no alpha: the map draws colour fills and markers on top.
- Deterministic and idempotent.
