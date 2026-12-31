# server/api/world.ts

## Purpose
World map, location screen and travel REST API (Stage 3) — travel is where most arrival-time hazards roll.

## Exports
- `worldRoutes(app)` — `GET /api/world` (map), `GET /api/location/:id`, `POST /api/travel`.

## Map (`GET /api/world`)
- Fog-of-war: hidden cells expose only id/coords/sector. Visible locations carry controller, garrison/unrest, active siege (v1.72), blockade status, world event with danger-modified danger, battle, services, strategy.
- Lazy ticks run here: agent and strategy OOS ticks (the player's bubble is excluded from captures); revealed non-safe blockades are marked seen globally.

## Location (`GET /api/location/:id`)
- 403 `not_visible` when undiscovered. Materializes actors, location control, POIs (only at the current location), caravans, the merged "nearby" list (actors, agents, the character as display-only, LAN characters), active battles with `canJoin`/`mySide`/siege metadata, host heat and bounty.

## Travel (`POST /api/travel`)
- Guarded by battle/dungeon/mission blocks plus `canTravel` adjacency.
- Arrival hazards in priority order: hostile-city defenders, fixed blockade, territory-owner mass fight, `rollEncounter` (with faction support), raider actor ambush, agent/bounty ambush scaled by host heat, plain road encounter.
- Every path updates location, visit stats, fog and explore quests.

## Gotchas
- Map bounds are the explicit TZ rectangle `min -179 / max 180` (an even 360-grid starts at -179, not -180); blockade intel is global per server.
- Forced contract encounters and safe zones suppress encounters/ambushes; the character is moved to the target before the arrival battle is built.

v1.96.1: the payload includes `teleports` (full route list for client-side
route planning) and `characterLevel` (route danger markers on the map).

v1.99: the map payload carries live pressure flags — `bossHere` (a mine boss
is spawned in a dungeon at the location, via listMineBosses mapped through the
dungeon catalogue) and `caravanHere` (an active caravan, via
listAllActiveCaravans). Both are single cheap reads per /api/world call.
