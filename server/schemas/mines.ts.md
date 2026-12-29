# mines.ts

Zod schemas for data/mine-catalog.json (v0.11): the source of
truth for generated TZ mines. The 100-cell dungeon graph is
derived deterministically from a catalog entry
(server/game/dungeons/mine-generator), so saves regenerate
without hand-authored rooms.

Exports:
- `MineThemeSchema` — spore, bandit, animal, robot, mixed.
- `MineCatalogEntrySchema` — id, locationId, region, minLevel
  (1-10), dangerBand (reuses BlockadeDangerBandSchema), theme,
  2-8 mobIds, bossMobIds, lootItemIds, optional
  `existingDungeonId` to reuse a hand-authored legacy mine instead
  of generating a new graph.
- `MineCatalogFileSchema` — unique ids, one mine per location.
- `createMineCatalogFileSchema(refs)` — reference-aware variant
  for the loader; checks location/mob/item ids and the referenced
  dungeon id.
- Types `MineCatalogEntry`, `MineCatalogFile`, `MineTheme`.
