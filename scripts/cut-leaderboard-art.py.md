# cut-leaderboard-art.py

Cuts the Qwen leaderboard/timer icon atlas (`import/leaderboard_icons_atlas_4x4.png`,
2048x2048 magenta 4x4 sheet) into 16 runtime 96x96 RGBA icons in
`client/assets/icons/ui/leaderboard/` via `sprite_tools.py cut-grid`
(`--despill-fringe`).

- The bottom-right compass cell carries the Qwen watermark over its lower band;
  that band is cleared to the panel magenta (numpy median fill) before cutting.
- Cleans old PNGs in the output dir, then installs all 16 named frames;
  a missing cut frame aborts with `SystemExit`.
- Reads `import/` only; deterministic and idempotent.
