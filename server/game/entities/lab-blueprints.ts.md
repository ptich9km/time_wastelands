# lab-blueprints.ts

Integral Institute lab one-use blueprints (v0.98) for energy, plasma and Gauss guns. Purchase is one combined transaction: army tags + reputation in the blueprint's interest circle, paid with front tokens.

## Exports
- `LabBlueprintError` — 'not_found' | 'not_in_city' | 'reputation' | 'not_enough_tokens' | 'inventory_full' | 'needs_backpack'.
- `labBlueprintOffers(gameData)` — data-driven offers.
- `labBlueprintItemIds` / `labBlueprintRecipeIds(gameData)` — scroll/recipe ids owned by the lab; used to keep them OUT of other pools (shop, office rotation, loot drops — see content-source invariants).
- `isLabWeapon(item)` — energy or gauss-tagged weapon family.
- `labBlueprintBuy(db, gameData, itemId)` — city-only gate, circle reputation check, `spendFrontTokens` + money in one transaction, capacity check, adds the scroll instance.

## Gotchas
- Lab blueprints stay out of `rollRecipeDrops`; the id sets here are the enforcement source.
