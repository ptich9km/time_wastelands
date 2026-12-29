# cut-perk-art.py

Cuts the perk art sources into runtime assets:
- `import/perk_branches_atlas_3x3` grid (2048x2048, 3x2 layout) -> five
  512x768 branch backdrops (`bg_<branch>.png`) in `client/assets/perks/`,
  plain PIL crop + LANCZOS resize.
- `import/perk_icon_atlas_4x4.png` (magenta sheet) -> fifteen 64x64 RGBA icons
  in `client/assets/icons/perks/` via `sprite_tools.py cut-grid`
  (`--despill-fringe`); stale PNGs are wiped before the cut.

- Cell 4,4 (skull) carries the Qwen watermark and is intentionally unused;
  monster damage falls back to the existing kill contract icon.
- Missing source atlases are skipped with a note (backdrops and icons are
  independent).
- Idempotent; rerun after replacing either source atlas.
