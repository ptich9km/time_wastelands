# setup-lab-blueprints.py

Sets up the Integral Institute lab as the ONLY source for the 13
energy/plasma/Gauss weapons: one-use blueprints bought with army tags plus a
circle reputation gate (`data/lab-blueprints.json`: price, guild, rep, series).

- Cleanup so the lab stays exclusive: strips those weapons from every shop
  stock, removes the two old training offers, and removes direct weapon/scroll
  drops from all mob loot tables.
- Adds 8 missing recipes and all 13 notebook scroll items; writes missing
  RU/EN recipe/scroll strings.
- Outputs: `data/items.json`, `data/recipes.json`, `data/shops.json`,
  `data/training.json`, `data/mobs.json`, `data/i18n/{ru,en}.json`,
  `data/lab-blueprints.json` (rewritten whole).
- Pipeline position: after `add-gauss-energy-weapons.py`, before
  `gen-notebook-blueprints.py` (which renders the scroll pages).
- Idempotent: recipes/scrolls added once; the strip passes are stable filters.
