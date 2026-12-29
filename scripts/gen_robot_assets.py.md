# gen_robot_assets.py

Generates the placeholder robot-race art so the playable race has readable
sprites without an image model (final contract: art_extraction/22).

- Writes two sources into `import/` (gitignored): a 3x3-panel
  `robot_race_atlas.png` (six chassis: integral, arduino, stm32, orange_pi,
  raspberry_pi, repka_pi, drawn procedurally with per-chassis palettes) and
  `robot_helper_portrait.png` (128x128, magenta keyed in-place via
  sprite_tools so no magenta box can ship).
- Sources are then cut into runtime 48x48 PNGs by `sprite_tools.py cut-grid`
  in a separate step and committed.
- Deterministic; safe to re-run. Writes only into `import/` + its own outputs;
  no `data/` changes.
