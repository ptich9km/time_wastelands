# caravans.ts

Caravans carry expired high-tier shop offers out of a shop; intercepting one is
a normal road battle whose victory grants the carried item once.

## Exports
- `interface CaravanView extends CaravanRow { nameKey }` — caravan plus item display key.
- `expireCaravans(db, gameData, now)` — thin wrapper over `expireShopOffers`.
- `listCaravansAt(db, gameData, locationId, now)` / `listAllCaravans(...)` — expire first, then map rows to views with `nameKey`.
- `getCaravanForAttack(db, id)` — returns the row only when `status === 'active'`.
- `claimCaravan(db, items, caravanId, characterId, factionId?)` — called from battle sync; pays the item exactly once and marks the caravan `robbed`; already robbed/escaped pays nothing.

## Data flow / gotchas
- Lazy lifecycle: expiry happens on reads (list/expire), no background job.
- v0.49: a captured caravan feeds the capturer's faction stockpile (+5 supplies, +3 scrap/polymer) even if the physical item does not fit; the convoy is always consumed.
- Capacity failure still marks `robbed` — the loss is explicit in the result, never silent inventory corruption.
