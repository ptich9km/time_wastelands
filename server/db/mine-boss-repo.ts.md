# server/db/mine-boss-repo.ts

Purpose and role: v0.6 persistent mine bosses (`mine_bosses`, one row per
dungeon). A boss is spawned into a random eligible cell by a GM event and
stays there across runs and restarts until a player kills it.

## Exports

- `interface MineBoss { dungeonId, roomIndex, mobIds, packSize, spawnedAt }`.
- `getMineBoss(db, dungeonId)`, `listMineBosses(db)` (newest spawns first).
- `spawnMineBoss(db, dungeon, rng = Math.random): MineBoss | null` —
  requires `dungeon.kind === 'mine'` and a boss config; returns the existing
  boss unchanged (two GM ticks cannot double-spawn; `ON CONFLICT DO NOTHING`
  backs that up). Eligible rooms: index > 0, non-safe, depth >= minDepth —
  falls back to all non-entrance non-safe rooms when minDepth is
  misconfigured, so the event never fires with no boss.
- `clearMineBoss(db, dungeonId): boolean` — false when already gone.

## Gotchas

- Room index, not id, is stored; the dungeon definition is the source of
  truth for room layout at spawn AND fight time.
- `mobIds`/`packSize` come from `dungeon.mine.boss`; corrupt JSON degrades to
  `[]`.
