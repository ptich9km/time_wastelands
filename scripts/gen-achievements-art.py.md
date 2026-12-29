# gen-achievements-art.py

v1.76: procedurally draws 7 achievement badge icons (96x96 RGBA) with Pillow
(chunky painted shapes, thick outlines): combat, wealth, character, world,
quests, craft, emblem -> `client/assets/icons/ui/achievements/`.

- Placeholder path following `gen_robot_assets.py`: used when the image model
  output had no balance; only Pillow is required.
- Outputs overlap with `cut-achievements-art.py` (same directory): whichever
  runs last wins for the shared names (combat, wealth, world, quests, craft,
  emblem).
- Pure generation, no inputs, no data/ changes; idempotent overwrite.
