# cut-map-art.py

Cuts two Qwen world-map atlases (`import/map_terrain_atlas_4x4.png` and
`import/map_locations_atlas_4x4.png`, 2048x2048 magenta 4x4 sheets) into
192x192 RGBA frames:

- `client/assets/map/terrain/<name>.png` — 16 terrain stamps;
- `client/assets/map/locations/<key>.png` — 16 location icons.

- The bottom-right cell of each sheet has the Qwen watermark cleared to the
  panel magenta (per-job `last_cell_cut_y`) before cutting.
- Uses `sprite_tools.py cut-grid` with `--despill-fringe` (never full
  `--despill`); deletes `_report.json` / `_contact.png` metadata afterwards
  and fails if any named frame is missing.
- Reads `import/` only; deterministic and idempotent.
