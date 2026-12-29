# add-profession-armor.py

Generates the 42 profession armor sets (7 professions x 6 levels, gates 6-21):
each set yields 10 armor items (5 slots, two grades), 5 recipes and 5 one-shot
blueprints, plus rows in `data/armor-sets.json` and RU/EN i18n.

- Outputs: `data/items.json`, `data/recipes.json`, `data/armor-sets.json`,
  `data/missions.json`, `data/i18n/{ru,en}.json`.
- Regeneration strategy: removes all previously generated ids (profession
  prefixes `psi_l`, `eng_l`, ...; `craft_...`, `blueprint_...`) before the
  pass, so re-running is safe after editing the design table.
- Blueprint distribution: round-robin over authored missions of the matching
  level band (appended to mission rewards in `missions.json`).
- Icons are produced separately (art_extraction/40 and 62); this script does
  not touch assets.
- Set bonuses/tiers live in the `TIERS` table keyed by profession.
