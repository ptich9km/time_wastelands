# cut-helper-art.py

Cuts the Qwen helper-guide atlas (`import/helper_guide_atlas_4x4.png`,
2048x2048 magenta 4x4 sheet) into 16 runtime 96x96 guide icons in
`client/assets/icons/ui/guide/` (quest/contract/mechanics icons).

- The bottom-right cell carries the Qwen watermark over its lower band; that
  band is cleared to the panel magenta (numpy median fill) before cutting.
- Cuts into a temp dir first and cleans stale PNGs before installing, with
  `helper_robot.png` kept in the whitelist so it survives re-runs.
- Uses `sprite_tools.py cut-grid` with `--despill-fringe`; missing frames
  abort with `SystemExit`.
- Reads `import/` only; deterministic and idempotent.
