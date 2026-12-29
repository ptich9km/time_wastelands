# shop-offers.ts

Legacy high-tier NPC offer rotation, retired in v1.51. Remaining live duty:
expiring leftover legacy offers into interceptable caravans (for old saves) and
the item-classification predicates other modules import.

## Exports
- `isEventOnlyItem(item)` — weapon/armor of tier >= 7 (`item.level` is the tier, 1-8): offer/caravan layer, never base stock.
- `ALWAYS_SHELF_ITEMS` / `isAlwaysShelfItem(item)` — legacy models sold on the normal counter despite tier tags (currently empty).
- `isVisibleBaseItem(gameData, shop, item)` — v1.51 trade basis: NPC counter sells only `resource`/`ingredient` tags and the four supplies (`chemicals`, `electronics`, `energy_cell`, `rare_crystal`).
- `isShopShelfGear()` — always false; NPC shops never generate gear offers.
- `expireShopOffers(db, gameData, now)` — expired offers become caravans on a connected road/waste location (prefers controller-faction territory; homeward when faction supplies < 30); guards scale by item tier; caravan TTL 2 h.
- `ensureShopOffers` (returns `[]`), `getShopOffers`, `getOfferForPurchase` (null), `listCaravans` — compatibility shims over the offer repo.

## Gotchas
- Caravan placement uses `effectiveControllerId` (strategic control overrides static owner).
- Expiry is lazy — runs on reads, transactional.
