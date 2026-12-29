Pins spawn/encounter generation and its wiring into travel and battle start.

- `rollEncounter`: city and respawn-window suppress encounters, chance gating with injected RNG, pack scaling by mob level, mixed-group role replacement (off for level 1), empty spawn tables, elite chance.
- `applyElite` multiplies HP/attack with floors.
- API: travel creates a battle on encounter and sets respawn_at after a fight; elite participants carry `isElite` with boosted HP; default 16x8 battlefield when no map is passed; rareChanceBonus applies only to elites.

Fixtures: port-0 Fastify (character+world+battle routes), :memory: DB, deterministic RNG via `vi`.
