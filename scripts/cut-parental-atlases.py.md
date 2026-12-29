# cut-parental-atlases.py

Cuts the parental-control mini-game atlases (five `pc_words_atlas*` word
sheets + `pc_tiles_rewards_atlas_4x4.png`, 4x4 grids of 512px cells on a
magenta/crimson key) into 96x96 PNGs in `client/assets/parental/words/` (and
other per-sheet subdirs).

- Object cells: background removed by a flood fill from the cell border using
  the cell's own corner colour, so purple/magenta-tinted interiors survive;
  boundary pixels get a fringe despill (R/B pulled toward G) to kill the halo.
- Full-bleed painted scenes (`SCENE_CELLS`, incl. sheet 5 poster cells and
  sheet 6 sky) stay opaque — no chroma key.
- Last cell of each sheet carries the faint Qwen watermark: `--mask` inpaints
  its corner before cutting.
- Usage: pass sheet filenames as arguments to cut only those sheets; with no
  arguments all sheets in `SHEETS` are required (missing source aborts).
- Idempotent (overwrites output PNGs); never writes into `import/`.
