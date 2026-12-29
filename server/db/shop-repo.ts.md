# server/db/shop-repo.ts

Purpose and role: Stage 8 — NPC shop state (`shop_state`): stock, inflation,
daily trend item, periodic restock. Player supply is stored IN THE SAME ROWS
(`player_stock`) but is permanent and never touched by NPC restocks.

## Exports

- `interface ShopStateRow` — itemId, stock (total), playerStock, sellerId/
  sellerName (last player seller, for the "sold by" label), inflation, trend,
  restockedAt.
- `RESTOCK_MS = 15 * 60 * 1000` — one "game day".
- `getShopState(db, shopId)`.
- `upsertShopState(db, shopId, itemId, state)` — writes ONLY the NPC side;
  `player_stock` and seller columns survive the conflict update.
- `addPlayerStock(db, shopId, itemId, qty, sellerId, sellerName)` — grows
  both `stock` and `player_stock`; creates the row even for items the shop
  never stocks.
- `setShopStock(db, shopId, itemId, stock, playerStock)` — playerStock
  clamped to stock.
- `getShop(gameData, shopId)` — definitions live in gameData.
- `needsRestock(db, shop, now?)` — true unless every row is fresher than
  RESTOCK_MS (or the shop was never initialized).
- `restockIfNeeded(db, shop, now?, rng?)` — resets stock to `baseQty +
  existing playerStock`, inflation 0, picks one random trend item, stamps
  `restocked_at`; also refreshes the timestamp of prosperity-gated rows that
  are not in `shop.stock` (v0.89) so `needsRestock` can settle.
- `getPrice(basePrice, shopMultiplier, inflation)` — round.
- `getSellPrice(basePrice, isTrend, stock?, baseQty?)` — floor of 50% base
  (70% trend) times a narrow saturation factor (0.75–1.15: surplus pays
  less, near-empty pays more); the factor alone cannot create arbitrage —
  `sellItem` still caps at the local buy price.
- `increaseInflation(db, shopId, itemId, amount = 0.5)` — clamped 0..50.

## Gotchas

- `parseDbTime` treats SQLite `datetime('now')` values (no timezone) as UTC
  by inserting `T`/`Z`; mixing formats is handled, but writers should prefer
  ISO.
- Tests that pin base prices must pass `worldEvents: undefined` game data —
  the rotating event's `shopPriceMult` shifts prices otherwise.
