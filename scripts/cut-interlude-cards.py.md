# cut-interlude-cards.py

Cuts `import/interlude_cards.png` into interlude card art. The sheet is a
2048x2048 4x4 atlas of full-bleed painted illustrations, NOT a chroma sprite
sheet: `sprite_tools cut-grid` would key the corner colour out and shred the
art, so this script plain-crops 512px cells with PIL and keeps RGB pixels.

- All 16 cells land in `import/interlude_cards/` as a working copy; only the 8
  live cards plus the 3 promoted reserve landscapes (open_road, ruins,
  junkyard — see `add-interlude-reserve.py`) go to
  `client/assets/interludes/<artId>.png`, matching `artId` in
  `data/interludes.json`. Cell 16 is the generator watermark.
- Asserts the sheet is square 4x4 with 512px cells; aborts otherwise.
- Layout documented in `art_extraction/44-interlude-cards.md`.
- Writes into `import/interlude_cards/` (a subfolder it creates) but never
  touches the original sheet; deterministic and idempotent.
