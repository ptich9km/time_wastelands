# cut-vfx-atlas.py

Cuts `import/VFX-atlas.png` (2048x2048, 4x4 flat magenta) into 16 projectile
animation frames `client/assets/fx/projectiles/{rocket,laser,plasma,railgun}_1..4.png`
(192x96 canvas, figure-h 84, center aligned).

- Watermark: the Qwen mark sits under the last railgun frame on the flat
  magenta strip; a geometric strip paste (1540,1860)-(2048,2048) fills it with
  magenta before cutting. A luma mask would eat the bright steel body, so no
  content-aware cleanup is attempted.
- Uses full `--despill` (not fringe-only): this sheet is flat magenta, so the
  chroma-key trap with violet interiors does not apply here.
- Cuts into a temp dir, then copies frames to the output; missing source
  aborts with `SystemExit`.
- Idempotent and deterministic.
