# agent-heat.ts

Host heat (v1.19): persistent pressure meter rising from hostile actions, decaying over time. Feeds ambush odds, pack size and guild bounties.

## Exports
- `HOST_HEAT_MAX = 100`, `HOST_HEAT_DECAY_PER_HOUR = 10`, `BOUNTY_HEAT_THRESHOLD = 50`.
- `HostHeatState { value, stored, outlaw, decayPerHour }` — effective value adds a temporary outlaw modifier over the decayed stored heat.
- `getHostHeat(db, characterId, now)`, `addHostHeat`, `setHostHeat` — stored in `meta` as `agent_host_heat:<id>` (JSON value + updatedAt); decay computed on read (lazy); legacy plain-number rows tolerated.
- `heatAmbushMultiplier(heat)`, `heatPackBonus(heat)` — simulation inputs.

## Gotchas
- Character-scope key in `meta`, not a dedicated table; read-path decay means no timer.
