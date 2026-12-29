# mission-store.ts

Operation-token store (v0.55): available only in a city hosting an enlistment office; sells supplies, never gear.

## Exports
- `missionStoreOffers(gameData)` — data-driven offers.
- `isMissionOffice(gameData, locationId)` — true when any mission declares this office location.
- `buyMissionStoreOffer(db, gameData, offerId)` — gates: offer exists, character at an office, enough tokens; then transaction: `spendMissionTokens` + `addItem` (unique-aware), capacity pre-checked via `canFitEntries`.

## Gotchas
- Gear scrolls come from `office-blueprints.ts`, not this store — supplies only.
