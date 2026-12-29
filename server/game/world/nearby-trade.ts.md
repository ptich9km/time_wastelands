# nearby-trade.ts

Nearby trader/miner trade offers (v0.95/v1.19): traders sell ammo and medicine at a markup; miners apply economic pressure — they buy resources above base price and buy back cheaper.

## Exports
- Constants: `ACTOR_TRADE_WINDOW_MS = 15 min`, item id lists, `TRADER_MARKUP = 1.5`, `MINER_SELL_PRICE_MULT = 1.15`, `MINER_BUY_PRICE_MULT = 0.6`.
- `isAmmoItem`, `isMedicineItem` (consumable non-food), `isResourceItem`.
- `serializeTradeOffer`, `actorTradeOffers(db, gameData, actor)` — per-window stock stored in `meta` (lightweight); `consumeActorTradeOffer` — decrement and sell.
- `playerResourceSellItems(db, gameData)` — the player's sellable resources priced for the miner; `sellResourceToMiner(db, gameData, ...)` — `SellResourceResult`.

## Gotchas
- Miner resource buy price is capped by `minimumShopBuyPrice` — the same no-arbitrage ceiling as shops.
- Actors use `meta` window stock; world agents use their real `agent_items` rows (agents.ts).
