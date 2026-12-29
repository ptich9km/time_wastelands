# mine-boss-tick.ts

Solo-visible mine bosses (v0.8): before this, the only spawn path was the co-op lobby GM tick, so single-player saves could go days without a boss. Lazy tick keeps the chronicle honest without a background worker.

## Exports
- `MINE_BOSS_SPAWN_INTERVAL_MS = 90 min`.
- `ensureMineBossTick(db, dungeons, now, rng?)` — spawns at most one boss in the whole world, only when none is active and the interval passed (`meta` key `mine_boss_last_spawn_at`); picks a random mine dungeon with a boss definition, writes a feed event, returns the boss.

## Gotchas
- Called from read paths (feed, mine list); `rng` injectable for deterministic tests.
