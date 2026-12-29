# mine-generator.ts

v0.11 deterministic TimeZero-style mine generator: every generated mine is a
10×10 graph of exactly 100 cells. Same catalog entry always produces the same
layout, room numbers and mob packs.

- `generatedDungeonId(entry)` — `mine_<entry.id>` unless `existingDungeonId` is
  set (existing dungeons are never regenerated).
- `generateMineDungeons(catalog)` → `Dungeon[]` — skips `existingDungeonId`
  entries. Per entry:
  - graph = seeded FNV-1a hash + mulberry32 → DFS spanning tree (guaranteed
    reachability) + ~18% extra edges for corridor loops;
  - `depthsFromEntrance` — BFS depth from cell 0, clamped 0..40;
  - rooms: entrance is `safe`, all others `combat` with the entry's mobIds and
    `packSize` = min(8, base + ceil(depth/2)); stable numbers 1000 + mineIndex×100
    + cell index; gridX/gridY kept for the map view;
  - mine tuning by danger band (levelPerDepth/hpPerLevel/damagePerLevel/
    statPerLevel) — consumed by `scaleMobForMine` in `battle/mine.ts`;
  - crate chance/loot ladder and a boss config (minDepth 2, guaranteed stimpack,
    army_tag and the entry's loot items).

Pure, seed-derived — no RNG state, no DB.
