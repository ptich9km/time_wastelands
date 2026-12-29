# gen-missing-level-mobs-art.py

v1.03: draws the 48x48 static sprites for the five new high-level mobs
(`cinder_dog`, `steel_ripper`, `spore_stalker`, `rust_titan`, `plague_wraith`)
into `client/assets/mobs/<id>.png`, procedurally with Pillow on a 4x canvas.

- No image model needed; each creature is hand-coded vector shapes with thick
  outlines, downsampled to the standard 48x48 mob sprite size.
- Single frame only: no animation clips (unlike `add-reserve-mob-species.py`,
  which writes full clip sets).
- Companion script to `add-missing-level-mobs.py` (the data half); golden and
  elite variants are built afterwards with
  `art_extraction/tools/gold_variant.py`.
- Idempotent overwrite.
