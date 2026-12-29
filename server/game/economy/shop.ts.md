# shop.ts

Buy/sell core (Stage 8). HTTP-free; the API layer maps `BuyError`/`SellError`
to statuses. Central place for every price multiplier.

## Exports (pricing)
- `getShopBuyContext(db, gameData, shop)` — folds perk, profession, import-activity discount, faction-control reputation mult (±15%, standing cap 40 mapped to 0.15/40), strategic shortage (+10/+20% when supplies < 30/< 10) and military rank (2%/rank, cap 10%) into one context, so catalog and charge can never diverge.
- `getShopBuyPrice(shop, item, state, ctx)` — base price x shop multiplier x inflation x context mults.
- `minimumShopBuyPrice(db, gameData, item)` — cheapest shelf price across all shops; no-arbitrage cap for trades and AI standing orders.
- `getShopSellContext` / `getShopSellPrice` — sell rate 50% base; weapons/armor/backpack pass through the 16% vendor multiplier (effective 8%), stock saturation via `getSellPrice`.
- `getShopImportInfo`, `ensureImportStock` — the import event is a regular server activity; shop reads its template for discount/stock bonus so panel and shop agree.

## Exports (transactions)
- `canBuy(character, item, state, price, effectiveStats?)` — stock/money/requirement gate.
- `buyItem(db, gameData, shopId, itemId, qty)` — NPC stock + player/AI lots + prosperity rows all count as supply; gear buys create inventory instances.
- `sellItem(db, gameData, shopId, inventoryId)` — rejects bound items, equipped items, the last backpack, empty ammo packs; partial ammo packs sell proportionally; a standing buy order beats the shelf only when it pays more AND the buyer has room (checked in the buyer's `runWithCharacter`); payout is hard-capped at the current buy price (no stacked-discount arbitrage); home-city resource sale +10%, still capped; records city sale/depletion.

## Gotchas
- Sell path must call `prepareShopStock` (not just `restockIfNeeded`) or displayed 70% and paid 50% can disagree.
- Instance meta (durability, upgrades, rounds, quality) survives market transfers.
