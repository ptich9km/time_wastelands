// v0.2-C2a: dungeon run rules — entering, room progression, completion and
// exit. No combat logic lives here: the API starts a normal battle for a room
// and battle sync advances the run after a victory.

import type Database from 'better-sqlite3';
import type { Character } from './character';
import type { Item } from '../../schemas/items';
import { canFitEntries } from '../items/capacity';
import { isUniqueItem } from '../items/unique';
import type { Dungeon, DungeonLootEntry, DungeonRoom } from '../../schemas/dungeons';
import { getActiveBattleForParticipant } from '../../db/battle-repo';
import { addItem } from '../../db/inventory-repo';
import { activeCharacterId } from '../../db/context';
import type { BattleState } from '../battle/state';

export type DungeonRunStatus = 'active' | 'completed' | 'failed';

export interface DungeonRun {
  id: number;
  dungeonId: string;
  currentRoom: number;
  status: DungeonRunStatus;
  // v0.6: cleared mine cells. Empty for classic linear dungeons.
  clearedRooms: number[];
  // v0.6: whether this run killed the mine boss, plus the loot to replay on
  // the result screen. Both stay false/empty for classic dungeons.
  bossKilled: boolean;
  bossLoot: DungeonLootEntry[];
  startedAt: string;
  finishedAt: string | null;
}

export type DungeonError =
  | 'not_found'
  | 'level'
  | 'not_in_location'
  | 'already_in_dungeon'
  | 'active_battle'
  | 'no_active_run'
  | 'not_active';

interface RunRow {
  id: number;
  dungeon_id: string;
  current_room: number;
  status: DungeonRunStatus;
  cleared_json: string | null;
  boss_killed: number;
  boss_loot_json: string | null;
  started_at: string;
  finished_at: string | null;
}

function parseCleared(value: string | null): number[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is number => Number.isInteger(entry) && entry >= 0)
      : [];
  } catch {
    return [];
  }
}

function parseLoot(value: string | null): DungeonLootEntry[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is DungeonLootEntry =>
        entry !== null &&
        typeof entry === 'object' &&
        typeof entry.itemId === 'string' &&
        Number.isInteger(entry.qty) &&
        entry.qty > 0,
    );
  } catch {
    return [];
  }
}

function rowToRun(row: RunRow): DungeonRun {
  return {
    id: row.id,
    dungeonId: row.dungeon_id,
    currentRoom: row.current_room,
    status: row.status,
    clearedRooms: parseCleared(row.cleared_json),
    bossKilled: row.boss_killed === 1,
    bossLoot: parseLoot(row.boss_loot_json),
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export function getDungeon(dungeonId: string, dungeons: Dungeon[]): Dungeon | null {
  return dungeons.find((dungeon) => dungeon.id === dungeonId) ?? null;
}

export function getRunById(db: Database.Database, id: number): DungeonRun | null {
  const row = db
    .prepare(
      `SELECT id, dungeon_id, current_room, status, cleared_json, boss_killed,
              boss_loot_json, started_at, finished_at
       FROM dungeon_runs WHERE id = ?`,
    )
    .get(id) as RunRow | undefined;
  return row ? rowToRun(row) : null;
}

export function getActiveRun(db: Database.Database): DungeonRun | null {
  const row = db
    .prepare(
      `SELECT id, dungeon_id, current_room, status, cleared_json, boss_killed,
              boss_loot_json, started_at, finished_at
       FROM dungeon_runs WHERE character_id = ? AND status = 'active'
       ORDER BY id DESC LIMIT 1`,
    )
    .get(activeCharacterId(db)) as RunRow | undefined;
  return row ? rowToRun(row) : null;
}

/**
 * v0.2-C2b-fix: newest run of any status. GET /api/dungeon/current needs it to
 * report the just-finished run (the completion screen has no other source),
 * while every rule still works against getActiveRun.
 */
export function getLatestRun(db: Database.Database): DungeonRun | null {
  const row = db
    .prepare(
      `SELECT id, dungeon_id, current_room, status, cleared_json, boss_killed,
              boss_loot_json, started_at, finished_at
       FROM dungeon_runs WHERE character_id = ?
       ORDER BY id DESC LIMIT 1`,
    )
    .get(activeCharacterId(db)) as RunRow | undefined;
  return row ? rowToRun(row) : null;
}

export type CanEnterResult = { ok: true } | { ok: false; error: DungeonError };

/**
 * v0.2-C2a: a character may enter only from the dungeon entrance, at or above
 * its minimum level, without another run and without an active battle.
 */
export function canEnter(
  db: Database.Database,
  character: Character,
  dungeon: Dungeon,
): CanEnterResult {
  if (character.location_id !== dungeon.locationId) {
    return { ok: false, error: 'not_in_location' };
  }
  if (character.level < dungeon.minLevel) {
    return { ok: false, error: 'level' };
  }
  if (getActiveRun(db)) {
    return { ok: false, error: 'already_in_dungeon' };
  }
  if (getActiveBattleForParticipant(db, character.id)) {
    return { ok: false, error: 'active_battle' };
  }
  return { ok: true };
}

export type EnterDungeonResult =
  | { ok: true; run: DungeonRun; room: DungeonRoom }
  | { ok: false; error: DungeonError };

export function enterDungeon(
  db: Database.Database,
  character: Character,
  dungeonId: string,
  dungeons: Dungeon[],
): EnterDungeonResult {
  const dungeon = getDungeon(dungeonId, dungeons);
  if (!dungeon) return { ok: false, error: 'not_found' };

  const check = canEnter(db, character, dungeon);
  if (!check.ok) return check;

  const info = db
    .prepare(
      `INSERT INTO dungeon_runs (character_id, dungeon_id, current_room, status)
       VALUES (?, ?, 0, 'active')`,
    )
    .run(activeCharacterId(db), dungeonId);
  const run = getRunById(db, Number(info.lastInsertRowid));
  if (!run) return { ok: false, error: 'not_found' };
  return { ok: true, run, room: dungeon.rooms[0] };
}

export interface DungeonCompletionRewards {
  items: DungeonLootEntry[];
  overflow?: DungeonLootEntry[];
  xp: number;
  money: number;
}

export function exitDungeon(
  db: Database.Database,
  run: DungeonRun,
  status: 'completed' | 'failed',
): DungeonRun {
  db.prepare(
    `UPDATE dungeon_runs SET status = ?, finished_at = ?
     WHERE id = ? AND status = 'active'`,
  ).run(status, new Date().toISOString(), run.id);
  return getRunById(db, run.id) ?? {
    ...run,
    status,
    finishedAt: new Date().toISOString(),
  };
}

/** Marks one mine cell as cleared. Idempotent; classic dungeons ignore it. */
export function markDungeonRoomCleared(
  db: Database.Database,
  run: DungeonRun,
  roomIndex: number,
): DungeonRun | null {
  if (run.clearedRooms.includes(roomIndex)) return run;
  const cleared = [...run.clearedRooms, roomIndex].sort((a, b) => a - b);
  db.prepare(
    `UPDATE dungeon_runs SET cleared_json = ?
     WHERE id = ? AND status = 'active'`,
  ).run(JSON.stringify(cleared), run.id);
  return getRunById(db, run.id);
}

/** Marks the mine boss killed and records its payout for the result screen. */
export function markDungeonBossKilled(
  db: Database.Database,
  run: DungeonRun,
  loot: DungeonLootEntry[],
): DungeonRun | null {
  db.prepare(
    `UPDATE dungeon_runs SET boss_killed = 1, boss_loot_json = ?
     WHERE id = ? AND status = 'active'`,
  ).run(JSON.stringify(loot), run.id);
  return getRunById(db, run.id);
}

/** TZ mines leave through the entrance; retreat keeps cleared-cell state. */
export function retreatDungeon(
  db: Database.Database,
  run: DungeonRun,
): DungeonRun | null {
  db.prepare(
    `UPDATE dungeon_runs SET current_room = 0 WHERE id = ? AND status = 'active'`,
  ).run(run.id);
  return getRunById(db, run.id);
}

/** Moves a mine run to an adjacent cell without touching cleared state. */
export function moveDungeonRoom(
  db: Database.Database,
  run: DungeonRun,
  roomIndex: number,
): DungeonRun | null {
  db.prepare(
    `UPDATE dungeon_runs SET current_room = ? WHERE id = ? AND status = 'active'`,
  ).run(roomIndex, run.id);
  return getRunById(db, run.id);
}

export type CompleteDungeonResult =
  | { ok: true; run: DungeonRun; rewards: DungeonCompletionRewards }
  | { ok: false; error: DungeonError };

/**
 * Grants the last (boss) room's guaranteed loot once and closes the run.
 * A run that is no longer active cannot pay out a second time.
 */
export function completeDungeon(
  db: Database.Database,
  run: DungeonRun,
  dungeon: Dungeon,
  _character: Character | null,
  items: Item[] = [],
): CompleteDungeonResult {
  return db.transaction((): CompleteDungeonResult => {
    const fresh = getRunById(db, run.id);
    if (!fresh || fresh.status !== 'active') return { ok: false, error: 'not_active' };

    const boss = dungeon.rooms[dungeon.rooms.length - 1];
    const loot = (boss.guaranteedLoot ?? []).map((entry) => ({ ...entry }));
    const granted: DungeonLootEntry[] = [];
    const overflow: DungeonLootEntry[] = [];
    for (const entry of loot) {
      const fit = canFitEntries(db, [entry], items);
      if (!fit.ok) {
        overflow.push(entry);
        continue;
      }
      const def = items.find((item) => item.id === entry.itemId);
      addItem(db, entry.itemId, entry.qty, null, [], isUniqueItem(def));
      granted.push(entry);
    }

    const updated = exitDungeon(db, fresh, 'completed');
    return {
      ok: true,
      run: updated,
      rewards: { items: granted, overflow: overflow.length > 0 ? overflow : undefined, xp: 0, money: 0 },
    };
  })();
}

/**
 * v0.2-C2b-fix: a battle belongs to a dungeon only when it carries the run id.
 * The old location heuristic turned every overworld encounter at a dungeon
 * entrance into a dungeon fight and skipped its respawn timer.
 */
export function isDungeonBattle(state: BattleState): boolean {
  return state.context.dungeonRunId !== undefined;
}
