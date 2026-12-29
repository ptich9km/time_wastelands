# hostile-city.ts

Hostile faction cities (v0.72): a character of an enemy faction cannot walk into a faction city peacefully — guards and local faction members attack on arrival. Neutrals and allies enter freely.

## Exports
- `isFactionHostile(a, b)` — true only for two distinct territorial factions that are not allies.
- `hostileCityController(db, gameData, character, location)` — controller id when the city is hostile to the character, else null (uses `effectiveControllerId`).
- `HostileCityDefenders`, `buildHostileCityDefenders(db, gameData, character, location, controllerId)` — two city guards of the controller plus up to two local faction actors; v1.49: scaled to the intruder's level (world 1-22 band), never below the city minimum — the old upper-band scaling pinned capitals to level 3.

## Gotchas
- Cities remain safe zones otherwise: this module only supplies the defender pack for the sanctioned ambush on entry.
