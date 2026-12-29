# server/db/agent-repo.ts

Purpose and role: v0.33 persistence for simulated players (`world_agents`) —
the row shape for producer/miner/killer archetypes used by the lazy world
simulation and the city siege.

## Exports

- Types: `AgentArchetype = 'producer' | 'miner' | 'killer'`;
  `AgentRole = 'trader' | 'veteran' | 'guard' | 'civilian' | 'patrol'` (v1.72);
  `WorldAgent` (camelCase: level/xp/hp/hpMax, locationId/homeId, factionId,
  wealth, gearTier, aggression, stamina, deadAt/respawnAt/lastTickAt,
  outlawUntil).
- `listAgents(db)`, `listAliveAgentsInLocation(db, locationId)`
  (`dead_at IS NULL`), `getAgent(db, id)`.
- `insertAgent(db, agent): number` — full-column insert, returns new id.
- `saveAgent(db, agent)` — full update; id and nameKey are not updatable.

## Gotchas

- `role` and `outlaw_until` were added by ALTER migrations; the row mapper
  defaults missing values (`role` → 'civilian', `outlawUntil` → null), so
  rows written before the columns exist still load.
- Death/respawn are timestamps on the row (`dead_at`, `respawn_at`) — there
  is no deletion; agents respawn via the simulation tick.
