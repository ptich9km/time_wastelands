# travel.ts

Travel rules (Stage 3): travel is instant; `baseTimeMs` only drives the client's "on the way" animation.

## Exports
- `TravelError` ('not_adjacent' | 'no_connection' | 'unknown_location'), `TravelCheck`.
- `canTravel(world, character, targetId)` — adjacency must exist in BOTH directions (forward and back); a one-way connection is `no_connection`.
- `TravelOptions`, `getTravelOptions(db, world, character, targetId, travelSpeedMult)` — chebyshev distance, road 900 ms / plain 1500 ms divided by the profession speed multiplier, `canQuick` when the target was visited before (world_state).

## Gotchas
- Bidirectional connection check is intentional — the map is undirected in practice; ambush/encounter rolls happen in the API, not here.
