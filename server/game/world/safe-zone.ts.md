# safe-zone.ts

Safe-zone sectors (v0.51) and city civil peace (v1.72).

## Exports
- `safeZoneLocationIds(gameData)` — location ids in sectors flagged `safeZone`.
- `isCivilianPeaceLocation(gameData, locationId)` — true for every city: no fights against residents inside a town.
- `isSafeZoneLocation(gameData, locationId)` — sector safe zones OR any city.

## Gotchas
- Civil peace does NOT remove a city from the strategic capture pool: sieges are the explicit exception — the siege route opts out of this check on purpose. Arena/office/interludes keep their own allowances.
- Keep `safeZoneLocationIds` sector-only (faction strategy depends on it); tests pin cities as safe zones.
