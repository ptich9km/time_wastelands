# complete-variant-sources.py

v0.38: finishes the folded variant sets (`tz_l*` items, 39 armor sets + 39
weapons moved onto tiers 6-8) by adding prices, recipes, one-use scrolls and
i18n. Run after `normalize-variant-armor.py`.

- Pricing: armor priced against the base set of the same tier/class/slot;
  weapons against the category/tier damage-scaled median. Both keep a 0-8%
  within-tier premium (2% per step).
- Recipes are modeled on the base item's recipe (same inputs/time) with the
  variant's character gate; inputs are topped up so
  `vendor-output <= input-value` holds (arbitrage guard).
- Scrolls (`recipe_<item>`) reuse the shared `scroll_uncommon/rare/epic.png`
  icons and drop via `rollRecipeDrops`.
- Outputs: `data/items.json`, `data/recipes.json`, `data/i18n/{ru,en}.json`.
- Idempotent: existing generated recipes/scrolls are updated in place.
- Note: this is the historical completion pass for tz_* items; the tz_*
  generators themselves are retired and must not be recreated.
