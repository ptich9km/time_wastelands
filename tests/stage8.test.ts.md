Pins the shop economy core: pricing, restock, buy/sell and the shop REST API.

- Pricing: base x mult x inflation; sell at 50% with trend bonus; rat_pelt floor rounding.
- Restock: empty state seeds base qty, fresh timestamps are untouched, stale windows recalculate stock/inflation/trend.
- buy/sell: full money/stock/inflation accounting, structured error codes, sell never exceeds the current buy price (arbitrage guard), partial ammo packs sell proportionally, equipped gear is not sellable.
- API: shop payload includes resource shelf plus player/AI lots, world-event price multiplier is included in the charge, `not_in_city`/404 guards.

Fixtures: port-0 Fastify (character+world+shop+npc routes), :memory: DB, fake timers via `vi` for restock windows.
