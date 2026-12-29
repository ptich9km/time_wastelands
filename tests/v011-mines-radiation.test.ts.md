Pins v0.11 mines, radiation damage and road blockades.

- Mines data: 36 catalog entries, one 100-cell (10x10) dungeon per mine location, unique cell numbering, all cells reachable.
- Radiation: random-range damage never drops HP below 1, lethal zone ticks clamp to 1, percentage protection with a 100% immunity floor, explicit armor protection with a level fallback.
- Blockades: a fixed blockade battle replaces the random encounter; global blockade intel appears on the map.

Fixtures: port-0 Fastify (world+character routes), :memory: DB, fs-loaded data.
