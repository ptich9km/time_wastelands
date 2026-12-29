# server/api/lab.ts

## Purpose
Integral research laboratory shop tab (v0.98): one-use weapon scrolls bought
with guild reputation + front tokens instead of money.

## Exports
- `labRoutes(app: FastifyInstance)` — registers:
  - `GET /api/lab` — money, front tokens (flat map and per-guild map), guild
    faction states, serialized blueprint offers.
  - `POST /api/lab/blueprints/buy { itemId }` — delegates to `labBlueprintBuy`.

## Serialization
- Each offer carries scroll/output item definitions, guild name/icon, required
  reputation, token price, owned tokens and standing, materials, and `canBuy`
  with the blocking `reason` (`not_in_city`, `reputation`, `not_enough_tokens`).

## Interactions
- `game/entities/lab-blueprints` owns pricing and purchase; `faction-front`
  supplies the token balances.

## Gotchas
- Unlike the library, offers require reputation AND tokens; the reason field
  tells the client which one is missing.
