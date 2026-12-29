# add-missing-level-mobs.py

v1.03: adds five high-level mobs (`cinder_dog` 11, `steel_ripper` 13,
`spore_stalker` 17, `rust_titan` 21, `plague_wraith` 24) to fill empty level
slots, with stats, loot tables, elite multipliers and RU/EN i18n.

- Also wires spawns: adds rows to `spawnTable` of matching `data/world.json`
  locations and appends `cinder_dog` to four mine pools in
  `data/mine-catalog.json`.
- Outputs: `data/mobs.json`, `data/i18n/{ru,en}.json`, `data/world.json`,
  `data/mine-catalog.json`.
- Idempotent: mobs, i18n values, spawn rows and mine pools are only added when
  missing; existing entries keep their values (i18n is overwritten only when
  the stored value differs).
- Sprites come separately from `gen-missing-level-mobs-art.py` plus
  `art_extraction/tools/gold_variant.py` — this script does not touch assets.
