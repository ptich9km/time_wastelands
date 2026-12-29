# library-blueprints.ts

City library one-use blueprint catalog (v1.51): scrolls for character-level 1-6 weapons and armor that are neither faction gear nor Integral tech. Price paid in army tags (`characters.money`).

## Exports
- `LibraryBlueprintError` — 'not_found' | 'not_in_city' | 'not_enough_money' | 'inventory_full' | 'needs_backpack'.
- `libraryBlueprintOffers(gameData)` — data-driven offers.
- `libraryBlueprintItemIds` / `libraryBlueprintRecipeIds(gameData)` — ids owned by the library, used to exclude them from other content pools.
- `libraryBlueprintBuy(db, gameData, itemId)` — city-only gate, money check, capacity check, then a transaction: debit money, add the scroll instance; re-reads the character inside the transaction to avoid races.

## Gotchas
- Scrolls are one-use recipe sources — consumed by `craft()`.
