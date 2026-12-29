# add-gauss-energy-weapons.py

Materialises the art-32 / v0.36 weapon table: 7 energy weapons and 4 gauss
(sniper-category) weapons with their stats, plus RU/EN i18n keys, one-use
recipes + scrolls for the tier-7/8 guns (`gauss_annihilator`, `plasma_cannon`,
`fusion_lance`), and shop stock rows for tiers 1-6 in `data/shops.json`.

- Outputs: `data/items.json`, `data/recipes.json`, `data/shops.json`,
  `data/i18n/{ru,en}.json`.
- Tier 7-8 guns are offer/caravan layer stock; their scrolls drop from bosses
  and golden NPCs (`rollRecipeDrops`), not shops.
- Weapon entry shape: `ammoType` is `energy` or `heavy`, gauss uses sniper
  category, spread 55/70/45 for energy/gauss/sniper-heavy, two-handed from
  energy tier 4.
- Recipe inputs for tier-7/8 guns hand-pinned so the craft-arbitrage test stays
  green (rare_crystal carries most of the value).
- Mostly idempotent: weapons/scrolls/shop stock are add-once, but existing
  tier-7/8 recipes get their inputs refreshed in place each run.
