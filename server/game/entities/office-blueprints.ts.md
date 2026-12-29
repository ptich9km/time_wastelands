# office-blueprints.ts

Rotating one-use blueprints at enlistment offices (v0.65): the gear side of the office (the static mission store sells supplies only).

## Exports
- Constants: restock every 120-240 real minutes, 4-5 scrolls per batch.
- `OfficeBlueprint` row type, `OfficeBlueprintError`.
- `officeBlueprintPrices(tier)` — money = 120 + tier*120, tokens = 2 + tier*2.
- `officeBlueprintTier(gameData, itemId)` — tier of the OUTPUT weapon/armor (scroll rows carry no level).
- `officeBlueprintPool(gameData)` — scroll pool excluding lab and library blueprints (no double-listing).
- `ensureOfficeBlueprints(db, gameData, now, rng)` — lazy restock: on expiry the previous batch is DELETED outright — an unbought blueprint is gone, no accumulating shelf.
- `listOfficeBlueprints`, `buyOfficeBlueprint(db, gameData, itemId)` — costs BOTH army tags and operation tokens, one combined transaction, capacity-checked.

## Gotchas
- Stock is global per office, not per character.
