# setup-trade-basis.py

Signature economic foundation pass (run FIRST in the content pipeline, before
`gen-notebook-blueprints.py`): rebuilds the resource-shop trade basis and the
four one-use recipe distribution networks.

- `ensure_recipe_and_scroll()` gives every craftable weapon/armor/backpack a
  recipe (inputs sized so vendor-output <= input value; arbitrage guard) plus
  a one-use `recipe_<item>` scroll.
- Distribution: Library sells level 1-6 general scrolls; faction bases sell
  faction weapon/armor scrolls for rep + front tokens (tier token/rep tables);
  remaining recipes rotate at enlistment offices; the Integral Lab sells
  energy/plasma/Gauss scrolls for circle rep + tokens.
- Rewrites shop stock to the basic resources/supplies list only (drops
  `starterWeaponId`); training keeps ONLY non-gear recipes (+ incendiary ammo
  and throwing knife if missing).
- Copies/maintains icon paths under `client/assets/icons/{equipment,loot}/`.
- Outputs: items.json, recipes.json, armor-sets.json, training.json,
  shops.json, i18n/{ru,en}.json.
- Re-runnable: recipes/scrolls/offers are ensured (added once, kept in sync);
  supports the content-source invariants pinned by tests.
