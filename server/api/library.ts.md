# server/api/library.ts

## Purpose
City library shop tab (v1.51): one-use recipe scrolls for level 1-6 weapons and
armor, bought for money.

## Exports
- `libraryRoutes(app: FastifyInstance)` — registers:
  - `GET /api/library` — money + serialized blueprint offers.
  - `POST /api/library/blueprints/buy { itemId }` — delegates to
    `libraryBlueprintBuy`; response carries refreshed money, inventory and offers.

## Serialization
- Each offer embeds the scroll and output item definitions (weapon damage/range
  or armor values), resolved required level, recipe materials with name keys,
  and `canBuy` plus the blocking `reason` (`not_in_city`, `not_enough_money`).

## Interactions
- `game/entities/library-blueprints` owns pricing and the purchase; this route
  only renders and guards.

## Gotchas
- Buying requires standing in a city; offers list everywhere but with a reason.
