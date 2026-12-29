# reachability.ts

Runtime content reachability audit (v1.49): verifies every gear, consumable,
ammo and throwable definition has at least one live source, instead of
trusting a line in `data/shops.json`.

## Exports
- `interface UnreachableItem { itemId, type, reason }`.
- `itemSourceMap(gameData)` — builds `itemId -> Set<source>` from: shop stock (gear only if not event-only tier 7-8; `minigun` exempt), learnable recipes (training, quest start/reward/choice, one-use scrolls, cooking rank, faction/lab blueprints), mob loot, quest/mission rewards/stores.
- `auditUnreachableItems(gameData)` — items of audited types with an empty source set.
- `auditWorldContent(gameData)` — broader data sanity: non-city locations with empty `spawnTable`, mission rooms referencing unknown mobs, quests referencing unknown start recipes (skips `interludeOnly`).

## Gotchas
- A recipe counts as a source only when it is actually learnable somewhere.
- Event-only items (tier 7-8 gear) are excluded from the shop-source check via `isEventOnlyItem`.
