Pins location actors (seeded local NPCs) comprehensively.

- Seeding: a deterministic cast with mixed factions, random faction gear dropped for real, gear capped and real armor passed into the mob, burst counts carried, over-level gear repaired once on the next ensure.
- Battle integration: actors map to battle mobs with their own names, are listed on the location API, and attacking starts a fight; same-faction mates join, neutrals never do; corsair ambushes prefer farms; weaker actors refuse lone ambushes but bring a mate.
- Population: configured total actor count, 1-10 people per location with 1-3 faction members, level-scaled clothes/ammo/medkits for stubs, respawn after a random timer, dead marking after a won battle; lazy simulated actor leveling grants XP, advances level/HP/gear, skips dead actors and respects the level cap; recently active LAN characters appear in the same location.

Fixtures: port-0 Fastify (world+actor routes), :memory: DB, fs-loaded data/i18n.
