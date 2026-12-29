# server/api/shop.ts

## Purpose
Shop REST API (Stage 8): catalog with live prices, buy and sell, plus the
player lot market (v0.34) and standing buy orders.

## Exports
- `shopRoutes(app)` — under `/api/shop/:shopId`: `GET` (catalog), `POST /buy`,
  `POST /sell`, `GET /lots?itemId=`, `GET /orders`, `POST /orders`,
  `DELETE /orders/:orderId`.

## Pricing invariants
- The displayed price is the cheapest *payable* source: NPC stock only counts
  when the shelf really has the item (v1.63) — otherwise a lot-only item could
  advertise a discounted NPC price while `buyItem` charged the lot price.
- Buy price comes from the shared `getShopBuyContext` (perks, profession, world
  event, faction control) so the catalog cannot drift from `buyItem()`.
- The catalog merges NPC stock, live state rows, event offers and any item a
  player sold that the shop never stocked; NPC-tier visibility goes through
  `isVisibleBaseItem`. Selling stacks repeats the atomic single-unit
  `sellItem` N times; sell rates are exact quotes for stocked items.

## Gotchas
- Order cancel refunds only `remaining * price`; the local `db_transaction`
  helper keeps the money+order write atomic.
