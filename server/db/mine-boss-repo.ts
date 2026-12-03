// v0.6: persistent mine bosses. A boss is spawned into a random eligible cell
// by the GM event and stays there across runs and server restarts until a
// player kills it.

import type Database from 'better-sqlite3';
import type { Dungeon } from '../schemas/dungeons';

export interface MineBoss {
  dungeonId: string;
  roomIndex: number;
  mobIds: string[];
  packSize: number;
  spawnedAt: string;
}

interface MineBossRow {
  dungeon_id: string;
  room_index: number;
  mob_ids_json: string;
  pack_size: number;
  spawned_at: string;
}

function parseMobIds(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string')
      : [];
  } catch {
    return [];
  }
}

function rowToBoss(row: MineBossRow): MineBoss {
  return {
    dungeonId: row.dungeon_id,
    roomIndex: row.room_index,
    mobIds: parseMobIds(row.mob_ids_json),
    packSize: Math.max(1, row.pack_size),
    spawnedAt: row.spawned_at,
  };
}

export function getMineBoss(
  db: Database.Database,
  dungeonId: string,
): MineBoss | null {
  const row = db
    .prepare(
      `SELECT dungeon_id, room_index, mob_ids_json, pack_size, spawned_at
       FROM mine_bosses WHERE dungeon_id = ?`,
    )
    .get(dungeonId) as MineBossRow | undefined;
  return row ? rowToBoss(row) : null;
}

export function listMineBosses(db: Database.Database): MineBoss[] {
  const rows = db
    .prepare(
      `SELECT dungeon_id, room_index, mob_ids_json, pack_size, spawned_at
       FROM mine_bosses ORDER BY spawned_at DESC`,
    )
    .all() as MineBossRow[];
  return rows.map(rowToBoss);
}

/**
 * Spawns one boss into a random non-entrance cell. Existing bosses are returned
 * unchanged so two GM ticks cannot create a second boss in the same mine.
 * Returns null when the mine has no boss config or no eligible cell.
 */
export function spawnMineBoss(
  db: Database.Database,
  dungeon: Dungeon,
  rng: () => number = Math.random,
): MineBoss | null {
  if (dungeon.kind !== 'mine' || !dungeon.mine?.boss) return null;
  const existing = getMineBoss(db, dungeon.id);
  if (existing) return existing;

  const boss = dungeon.mine.boss;
  const eligible = dungeon.rooms
    .map((room, index) => ({ room, index }))
    .filter(
      (entry) =>
        entry.index > 0 &&
        entry.room.type !== 'safe' &&
        entry.room.depth >= boss.minDepth,
    );
  // A misconfigured minDepth must not make the event fire with no boss.
  const candidates =
    eligible.length > 0
      ? eligible
      : dungeon.rooms
          .map((room, index) => ({ room, index }))
          .filter((entry) => entry.index > 0 && entry.room.type !== 'safe');
  if (candidates.length === 0) return null;

  const picked = candidates[Math.floor(rng() * candidates.length)];
  db.prepare(
    `INSERT INTO mine_bosses (dungeon_id, room_index, mob_ids_json, pack_size, spawned_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(dungeon_id) DO NOTHING`,
  ).run(
    dungeon.id,
    picked.index,
    JSON.stringify(boss.mobIds),
    boss.packSize,
    new Date().toISOString(),
  );
  return getMineBoss(db, dungeon.id);
}

/** Removes the boss after a confirmed kill. False means it was already gone. */
export function clearMineBoss(
  db: Database.Database,
  dungeonId: string,
): boolean {
  const result = db
    .prepare('DELETE FROM mine_bosses WHERE dungeon_id = ?')
    .run(dungeonId);
  return result.changes > 0;
}
