# server/db/shop-lot-repo.ts

Purpose and role: v0.34 player/agent shop lots (`shop_lots`) and standing buy
orders (`shop_buy_orders`). NPC stock stays in `shop_state`; anything put on
the counter by a player or agent becomes a lot with its own price. A seller
bringing goods to a buy order fills the best order instead of adding a lot.
Lots are persistent — never deleted on a timer (standing decision #1).

## Exports

- `interface ShopLot` — shopId, itemId, sellerId/sellerName, qty, price,
  optional `metaJson` (serialized InventoryInstanceMeta preserving condition,
  upgrades, quality, partial rounds), createdAt.
- `interface ShopBuyOrder` — buyer (character OR agent), qty, remaining,
  price.
- `listLots(db, shopId, itemId?)` — cheapest first.
- `insertLot(db, lot): number`; `takeFromLot(db, lotId, qty)` — decrements
  or deletes the row at zero.
- `consumeLots(db, shopId, itemId, qty): { cost, consumed }` — transactional
  greedy fill of the cheapest lots first; `consumed < qty` tells the caller
  to fall back to NPC stock.
- `lotSummary(db, shopId): Map<itemId, { qty, bestPrice, sellers }>` — the
  catalog's per-item aggregate (best-price lot + distinct seller count).
- Orders: `listOrders` (highest price first, remaining > 0), `insertOrder`,
  `takeFromOrder` (deletes when remaining hits 0), `getOrder`, `removeOrder`,
  `bestOrder(db, shopId, itemId, excludeCharacterId?)` — the best open order
  a seller may fill, optionally excluding the buyer himself.

## Gotchas

- `sellers` counts distinct `COALESCE(seller_id, -1)` — seller-less rows
  count as one pseudo-seller.
- Order fill accounting (`remaining`) is the caller's responsibility;
  `takeFromOrder` only applies the decrement.
