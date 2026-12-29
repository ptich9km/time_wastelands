Pins progression: level table, `applyLevelUp`, weapon skills and their API surface.

- level_table: hp/ap from endurance, cumulative perk points, contiguous 1..10 coverage, schema rejects a corrupted row.
- applyLevelUp: 6 free stat points per level, perk point deltas, mission bonus points preserved, multi-level jumps, no-op at cap.
- Weapon skills: 8 rows at creation, first point immediately, rising curve cost, level-cap stop, Swift Learner multiplier, skillBonus as a cap fraction feeding hitChance.
- API: character payload exposes perks/skills; a successful hit trains the skill, a miss does not.

Fixtures: port-0 Fastify, :memory: DB, fs-loaded level table, deterministic RNG for hit/miss.
