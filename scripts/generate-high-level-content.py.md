# generate-high-level-content.py

v0.12 high-level content generator (the origin of the later-removed variant
sets): armor sets, weapons, mobs, locations and perks for levels ~9+, with
names sourced from the TZ client `design.xml` (`import/temp/design.xml`, or
extracted on the fly from the TZ archive zip in `import/`). Stats are
normalized to the project schema; icons are cloned from template items of the
same class/category (no new art).

- Outputs: `data/items.json`, `armor-sets.json`, `shops.json`, `mobs.json`,
  `world.json`, `perks.json` (bumps versions), `data/i18n/{ru,en}.json`
  (sorted keys).
- Idempotent by replacement: previously generated ids/keys are replaced, not
  duplicated.
- Full-regeneration pipeline: this script, then `retier-equipment.py`, then
  `normalize-variant-armor.py` (variant armor was on the old 9-21 curve).
- Historical note: the generated tz_l* items were removed by
  `remove-tz-content.py`; the script is kept as reference for the pipeline
  order. Do not recreate the retired tz_* generator line.
