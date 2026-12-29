# mass-fight.ts

Mass-fight encounter rolls (v0.95): bandit/monster packs escalate into larger mixed groups on travel; non-city territory of a hostile controller (or anyone, when the player is an outlaw) can field a bigger owner patrol.

## Exports
- Chances: territory 0.18, bandit/monster 0.22 (+danger bonus up to 0.15, factor 0.002, cap 0.4), `OWNER_MASS_FIGHT_MIN_MOBS = 3`.
- `territoryMassFightChance(params)` — zero for safe targets, forced encounters, cities, own/ally controllers; v1.48: own faction and allies never send an owner patrol even against an outlaw.
- `banditMonsterMassFightChance(location, params)`.
- `buildTerritoryMassFightMobs(controllerId, location, ...)` — owner patrol scaled to the location band via `getPatrolMob`.

## Gotchas
- Pure probability + mob assembly; the travel API owns the actual roll.
