# add-faction-blueprints.py

Adds faction one-shot weapon blueprints (v0.32): for every faction-tagged weapon
of tier 3+ it appends a `craft_<weapon>` recipe, a `recipe_<weapon>` one-use
scroll item, RU/EN i18n keys for both, and an offer row in
`data/faction-blueprints.json` (front-token price + reputation gate per tier).

- Inputs: `data/items.json`, `data/recipes.json`, `data/i18n/{ru,en}.json`.
- Outputs: those same files plus `data/faction-blueprints.json` (rewritten in full).
- Recipe inputs are sized from the vendor-arbitrage guard: inputs must be worth
  at least 8% of the weapon price (asserted, fails loudly if the loop opens).
- Idempotent: existing recipes, items and i18n keys are left untouched; offers
  are regenerated each run and sorted by faction/tier.
- Token price table: tier 3 -> 3 tokens up to tier 8 -> 25; rep gates 0..40.
- Schema limit: recipes allow up to 6 inputs; builder produces at most 4.
