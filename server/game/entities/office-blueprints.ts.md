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

v1.99.5: the 3 backpack blueprints (canvas/tactical/assault) are guaranteed in
every office restock batch, on top of the random 4-5 sample (which excludes
them). User-priced rule via `officeBlueprintPriceFor`: operation tokens =
recipe requirement level × 3, army tags (money) = level × 150 — canvas 6/300,
tactical 12/600, assault 18/900. Generic scrolls keep `officeBlueprintPrices`.

Adjustment after review: the guaranteed batch is tactical + assault only —
canvas comes from the level-2 quest chain, duffel is a free starter reward
(also excluded from the random pool). Hero packs (struna/platon/givi/
motorola/zubr, levels 8-18) are one-time mission rewards; their scrolls drop
from mobs and stay out of office pricing changes.
