# cut-achievements-art.py

Cuts the Qwen achievements badge atlas (`import/achievements_badges_atlas_4x4.png`,
2048x2048 magenta 4x4 sheet) into 16 possible 96x96 RGBA icons in
`client/assets/icons/ui/achievements/` via `art_extraction/tools/sprite_tools.py cut-grid`.

- The last cell is the deliberate Qwen watermark slot: its lower band is first
  cleared to the panel background color (numpy median fill) before cutting, and
  it ships nothing (sprite_tools fails the run on empty cells otherwise).
- Only 7 frames are LIVE (combat, wealth, world, quests, craft, emblem, crown);
  the rest stay as cut reserve.
- Cleans old PNGs in the output dir before installing, then installs by exact
  name; a missing cut frame aborts with `SystemExit`.
- Uses `--despill-fringe` (not full despill) per the chroma-key rule.
- Idempotent: deterministic overwrite of the output directory.
