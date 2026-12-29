# migrate-crafting-grades.py

v0.88 migration to graded crafting materials: adds `leather_medium`,
`leather_heavy`, `steel_ingot`, `heavy_alloy`, `resin`, `coal`; splits wood
into resin and coal; moves coal into ammo/explosive recipes; resin becomes a
tanning additive; scales recipe demand.

- Outputs: `data/items.json`, `data/recipes.json`, `data/training.json`,
  `data/quests.json`, `data/i18n/{ru,en}.json`.
- Icons (`/assets/icons/loot/<id>.png`) are referenced but produced by the
  icon pipeline separately.
- Docstring claims idempotence ("exits without touching data if the new items
  already exist") — trust but verify: it appends recipe/i18n updates keyed by
  absence, so re-running on current data should be a no-op, but check the diff
  before committing.
- Run once after the old crafting data is in place.
