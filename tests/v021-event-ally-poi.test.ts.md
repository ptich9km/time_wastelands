Pins activity ally participants and location POI generation.

- Event ally: the ambush activity places a friendly stalker on the player side; the v1.93 trapped rescue variant has no ally, extra enemies and a trap log line; the ally uses the guard profile (never advances or retreats).
- POIs: fiction selection by terrain (roads vs mines vs ruins differ), a road POI whose site belongs to other terrain retires, a hidden cache materializes and pays loot on search, some POIs start an ambush battle instead of paying.

Fixtures: port-0 Fastify (activity+poi routes), :memory: DB, deterministic RNG via `vi`.
