# add-international-launchers.py

Adds neutral "international" copies of the faction rocket launchers:
`rpg_inter` (from `rpg7`) and `javelin_inter` (from `javelin`) — same combat
numbers, but faction tags stripped, `factionRep: 0` and an `international` tag
so any faction can use them.

- Outputs: `data/items.json` (weapons + `recipe_*` one-use scrolls),
  `data/recipes.json` (craft recipes), `data/i18n/{ru,en}.json`.
- Also normalizes throw ranges (frag/smoke/flash 4, molotov 3 + burn) and
  launcher ranges by tier (7 at tier 1 up to 12 at tier 8), applied every run.
- Recipe inputs sized from the vendor-value guard (>= 8% of output price);
  existing recipes get inputs refreshed each run so the arbitrage guard holds.
- Icons: expects per-item PNGs (`/assets/icons/equipment/<id>.png`) copied by
  the operator; the script only points at the paths.
- Idempotent except for the range normalization, which is a stable overwrite.
