# siege.ts

City siege (v1.72): a city is a safe zone, so a fight inside needs an explicit siege — a chain of rooms like a mission. Defenders: the strategic garrison spread over rooms, the civil population (traders, veterans, guards) and at least one patrol group; the last room always holds a level-22 garrison captain.

## Exports
- Constants: `SIEGE_ROOM_SIZE = 6`, `SIEGE_CAPTAIN_LEVEL = 22`, `SIEGE_MAX_ROOMS = 7`; re-export `GARRISON_MAX_SQUAD`.
- `siegeRoomCount(garrisonStrength)` — garrison rooms (ceil/12) + 1 population room, minimum 2, capped 7.
- `siegeMobId(locationId, room, index)` — stable synthetic ids.
- `cityDefenders(db, locationId)` — living agents with defender roles; `cityPatrolGroup(db, location)` — one patrol group per city.
- `buildSiegeRoomMobs(db, gameData, location, room, ...)` — assembles the room roster (garrison via `buildGarrisonMobs`, citizens via `agentToMob`, patrol).
- `siegeMobsForState(...)` — rebuilds the same roster from a battle state for sync.

## Gotchas
- The roster is rebuilt from the run and location on every action — no persistence; ids must stay stable.
- Victory flips control through the strategy layer.
