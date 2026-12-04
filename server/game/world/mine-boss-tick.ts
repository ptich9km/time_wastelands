// v0.8: solo-visible mine bosses. Before this, the only spawn path was the
// co-op lobby GM tick, so a single-player save could go days without a boss.
// This lazy tick keeps the chronicle honest without a background worker.

import type Database from 'better-sqlite3';
import type { Dungeon } from '../../schemas/dungeons';
import { listMineBosses, spawnMineBoss, type MineBoss } from '../../db/mine-boss-repo';
import { addFeedEvent } from '../../db/feed-repo';

export const MINE_BOSS_SPAWN_INTERVAL_MS = 90 * 60 * 1000;
const LAST_SPAWN_META_KEY = 'mine_boss_last_spawn_at';

function lastSpawnAt(db: Database.Database): number {
  const row = db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(LAST_SPAWN_META_KEY) as { value: string } | undefined;
  const value = row ? Number(row.value) : 0;
  return Number.isFinite(value) ? value : 0;
}

function markSpawn(db: Database.Database, now: number): void {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(
    LAST_SPAWN_META_KEY,
    String(now),
  );
}

/**
 * Spawns at most one boss in the whole world, and only when none is active
 * and the interval has passed. Called from read paths (feed, mine list), so it
 * needs no timer and stays deterministic under tests via `rng`.
 */
export function ensureMineBossTick(
  db: Database.Database,
  dungeons: Dungeon[],
  now = Date.now(),
  rng: () => number = Math.random,
): MineBoss | null {
  if (listMineBosses(db).length > 0) return null;
  if (now - lastSpawnAt(db) < MINE_BOSS_SPAWN_INTERVAL_MS) return null;
  const mines = dungeons.filter(
    (dungeon) => dungeon.kind === 'mine' && dungeon.mine?.boss !== undefined,
  );
  if (mines.length === 0) return null;
  const dungeon = mines[Math.floor(rng() * mines.length)] ?? mines[0];
  const boss = spawnMineBoss(db, dungeon, rng);
  if (!boss) return null;
  markSpawn(db, now);
  addFeedEvent(db, 'mine_boss_spawned', {
    dungeonId: dungeon.id,
    dungeonNameKey: dungeon.nameKey,
    bossNameKey: dungeon.mine?.boss?.nameKey ?? null,
  });
  return boss;
}
