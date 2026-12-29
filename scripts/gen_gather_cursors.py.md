# gen_gather_cursors.py

Generates animated gathering cursors from existing runtime item icons into
`client/assets/cursors/gather/`: per source key (`wild_mushroom`, `wild_herbs`,
`wood`, `crate`) it writes `_far`, `_blocked` and `_ready_0..3` frames (6
32x32 PNGs each, 24 total).

- Gold arrow with a shared hotspot (2, 2); a badge disc carries the item icon:
  dim ring when far, red ring when blocked, pulsing green ring + orbiting
  sparkles for the 4-frame ready loop.
- Sources must already exist (loot icons + `obstacles/crate_metal.png`);
  missing files make Pillow fail.
- Idempotent overwrite; rerun after replacing any source icon.
