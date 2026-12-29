# garrison.ts

Local garrison materialization (v0.48): the strategic layer stores one aggregate `garrison` number; this module turns it into a resolvable battle squad (captain + guards) and writes captures back to `location_strategy`.

## Exports
- `GARRISON_MAX_SQUAD = 6`; `garrisonSquadSize(strength)` — ceil(strength/12), clamped 1..6.
- `garrisonMobId(locationId, index)` — synthetic but stable ids.
- `buildGarrisonMobs(gameData, location, controllerId, strength)` — faction patrol mobs scaled to the location's upper level band (neutral controller -> militia from bandit_brute); HP via the player stat system (`npcHpBonus`).
- `garrisonMobsForState(...)` — reconstructs identical definitions for every action and for loot/XP sync, so the engine resolves mobs without the data roster.
- `applyGarrisonDefeat` / `applyGarrisonVictory(db, ...)` — adjust strategy garrison strength, controller flip, feed events.

## Gotchas
- Roster is rebuilt per action, never persisted — keep ids stable or sync breaks.
