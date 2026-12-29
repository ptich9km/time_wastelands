# server/api/poi.ts

## Purpose
Procedural points of interest (v0.21). Reading a location materializes POIs in
`world/poi.ts`; searching one pays loot (cache) or starts an ambush battle.

## Exports
- `poiRoutes(app: FastifyInstance)` — registers `POST /api/pois/:id/search`.

## Behavior
- Cache: capacity check (`canFitEntries`), items added with unique flags, then
  `markPoiSearched` claims atomically — losing the claim race returns 409
  `poi_claimed` even after the fit check.
- Ambush: `startBattle` with `maxMobs: EVENT_PACK_MAX`, `skipLevelCheck`; the
  claim happens only after a successful battle start.

## Guards
- POI must be `active` at the character's location; an active battle is 409.

## Gotchas
- The claim is the concurrency token (compare-and-set in the repo); adding loot
  before claiming is safe because the claim failure aborts the response, but the
  cache path inserts items first — the claim is what decides the winner.
