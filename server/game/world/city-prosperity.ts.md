# city-prosperity.ts

City prosperity/crime state (v0.89) built on the strategic layer (faction supplies, location unrest/garrison). Real consequences: one favourite home city per character, contribution raises prosperity (home city 1.5x), prosperity unlocks extra craft materials on the shop shelves, last 7 game-day contributions stored for the graph.

## Exports
- Constants: `CITY_PERIOD_MS = 15 min` (one game day), `CITY_HISTORY_PERIODS = 7`, `CITY_HOME_BONUS = 1.5`, `CITY_PROSPERITY_GOODS` (resin/coal/steel_ingot/leather_medium/heavy_alloy/leather_heavy with prosperity thresholds).
- `isCityLocation`, `cityBaseline`, `ensureCityState` — lazy per-city state from strategy tables.
- `getHomeCityId` (defaults to AsyncLocalStorage character), `setHomeCity`.
- Contribution hooks: `recordCitySale` (resource sales), `recordCityCrimeDefense`, `recordCityCivicContribution`, `recordCityHostileAction` (crime up), `recordCityResourceLoss`, `recordCityShopDepletion`.
- Views/integration: `getCityProsperityView`, `applyCityProsperityStock(db, ...)` — adds prosperity goods as extra `shop_state` rows (bought as normal NPC stock), `shopCitySummary`, `homeCitySellBonus` (+10% resources in the home city), `listCityProsperity`, `cityStrategySummary`, `CityDailyReport`/`takeCityDailyReport`.

## Gotchas
- All state is timestamp-driven, ticked on reads — no background job.
- Prosperity rows are virtual stock: `shop.ts` treats them as valid supply without touching data/shops.json.
