# world.ts

Zod schemas for data/world.json: the location graph every other
data file references.

Exports:
- `LocationTypeSchema` (city/waste/ruins/mine/road/camp),
  `ConnectionTypeSchema`, `AnomalyTypeSchema`.
- `RadiationRangeSchema` — per-location HP/min danger band
  (TZ-style "Danger: X-Y HP/min"); omitted = safe location.
- `SpawnEntrySchema` — weighted mobId with min/max counts.
- `LocationSchema` — id, type, i18n keys, ambient keys, TZ
  coordinates in [-179..180] (the `size` field is just the display
  rectangle), dangerLevel, levelRange tuple, connections, spawn
  table, art block (art.ts), optional shopId, npcIds, service
  flags (crafting/bank/missionOffice), `controllingFaction`,
  `radiation`, and Spec-15 flags (`freeCity`, `factionBase`,
  `contractBoard`).
- `WorldFileSchema` — unique ids, unique coordinates, symmetric
  existing connections (roads across the 360x360 map, not grid
  adjacency), startLocationId must exist.
- Types `Location`, `WorldFile`, `RadiationRange`, etc.

v1.99.6: `LocationSchema.eliteZone` (default false) marks elite group zones:
all spawns elite, no golden, `spawn.eliteZoneDrop` loot applies.
