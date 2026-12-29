# add-real-launchers.py

v0.36: replaces the five fictional launchers (`rpg_light`, `rpg_standard`,
`rpg_heavy`, `rocket_lance`, `siege_launcher`) with 32 real models, eight per
faction (RPG series, M79/LAW/Mk153, PANZERFAUST, Type 69...), mapped to heavy
tiers 1-8 via a per-tier stat ladder. Also adds the missing `gauss_magnum`
(tier 6, character level 16).

- Outputs: `data/items.json`, `data/recipes.json`, `data/shops.json`,
  `data/training.json` (workshop training offers), `data/i18n/{ru,en}.json`.
- Tier 1-2 launchers are shop stock (NPC seed zeroed above tier 1); tiers 3-8
  get one-use blueprints — run `add-faction-blueprints.py` afterwards.
- Recipe inputs sized from the vendor-value guard (>= 8% of output price).
- Idempotent: existing launchers, recipes and i18n keys are left alone.
- Bumps `items.json` version to 3.3.
