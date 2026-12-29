# faction.ts

Faction façade (v0.5/v0.6): re-exports faction/guild data (`FACTIONS`, `GUILDS`, `PATROL_MOBS`, types from `data/factions`) plus patrol scaling and road encounters.

## Exports
- `scalePatrolMob(mob, level)` — base level-4 patrol scaled to the location band (up to 22): stats scale linearly, attack ~mult^0.9, penetration +1.5/level, army_tag loot scales, launcher equipment by level.
- `getPatrolMob(id, level?)`, `getPatrolMobs()`.
- `getFaction`, `getTerritorialFaction`, `getGuild`, `isGuildFaction`, `getGuildByContactNpc`, `factionIdOfTags(tags)`.
- `FactionState`, `getFactionStates(db)` — per-faction standing/membership view for the client; territorial `member` mirrors the real membership and `candidate` (v1.96) marks a taken-but-not-joined enlistment chain.
- `recordFactionAttack(db, ...)` — attack consequences (heat, feed).
- `ROAD_ENCOUNTER_CHANCE = 0.22`, `rollRoadEncounter(...)`, `forcedRoadEncounter(factionId)`, `findRoadEncounterNpc(...)` — road patrol encounters; heat raises the chance via `heatEncounterChance`.

## Gotchas
- Guilds share the reputation table but are not territorial; standing is X4-logarithmic (see `standing.ts`).
- Patrol NPCs go through `withNpcEndAndHp` (player stat system) and `deriveMobMunitions`.
