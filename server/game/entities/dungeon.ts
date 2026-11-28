// v0.2-C2a: dungeon run rules — entering, room progression, completion and
// exit. No combat logic lives here: the API starts a normal battle for a room
// and the player advances manually after a victory.

import type Database from 'better-sqlite3';
import type { Character } from './character';
import type { Dungeon, DungeonLootEntry, DungeonRoom } from '../../schemas/dungeons';
import { getActiveBattleForCharacter } from '../../db/battle-repo';
import { getCharacter as getCharacterRow } from '../../db/character-repo';
import { addItem } from '../../db/inventory-repo';
import type { BattleState } from '../battle/state';

export type DungeonRunStatus = 'active' | 'completed' | 'failed';

export interface DungeonRun {
  id: number;
  dungeonId: string;
  currentRoom: number;
  status: DungeonRunStatus;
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
  started_at: string;
  finished_at: string | null;
}

function rowToRun(row: RunRow): DungeonRun {
  return {
    id: row.id,
    dungeonId: row.dungeon_id,
    currentRoom: row.current_room,
    status: row.status,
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
      `SELECT id, dungeon_id, current_room, status, started_at, finished_at
       FROM dungeon_runs WHERE id = ?`,
    )
    .get(id) as RunRow | undefined;
  return row ? rowToRun(row) : null;
}

export function getActiveRun(db: Database.Database): DungeonRun | null {
  const row = db
    .prepare(
      `SELECT id, dungeon_id, current_room, status, started_at, finished_at
       FROM dungeon_runs WHERE character_id = 1 AND status = 'active'
       ORDER BY id DESC LIMIT 1`,
    )
    .get() as RunRow | undefined;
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
  if (getActiveBattleForCharacter(db)) {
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
       VALUES (1, ?, 0, 'active')`,
    )
    .run(dungeonId);
  const run = getRunById(db, Number(info.lastInsertRowid));
  if (!run) return { ok: false, error: 'not_found' };
  return { ok: true, run, room: dungeon.rooms[0] };
}

export interface DungeonCompletionRewards {
  items: DungeonLootEntry[];
  xp: number;
  money: number;
}

export type NextRoomResult =
  | { ok: true; run: DungeonRun; room: DungeonRoom }
  | {
      ok: true;
      completed: true;
      run: DungeonRun;
      rewards: DungeonCompletionRewards;
    }
  | { ok: false; error: DungeonError };

export function nextRoom(
  db: Database.Database,
  run: DungeonRun,
  dungeons: Dungeon[],
): NextRoomResult {
  const dungeon = getDungeon(run.dungeonId, dungeons);
  if (!dungeon) return { ok: false, error: 'not_found' };
  if (run.status !== 'active') return { ok: false, error: 'not_active' };

  const next = run.currentRoom + 1;
  if (next >= dungeon.rooms.length) {
    const character = getCharacterRow(db);
    const done = completeDungeon(db, run, dungeon, character);
    if (!done.ok) return done;
    return { ok: true, completed: true, run: done.run, rewards: done.rewards };
  }

  db.prepare('UPDATE dungeon_runs SET current_room = ? WHERE id = ?').run(next, run.id);
  return { ok: true, run: { ...run, currentRoom: next }, room: dungeon.rooms[next] };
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
): CompleteDungeonResult {
  return db.transaction((): CompleteDungeonResult => {
    const fresh = getRunById(db, run.id);
    if (!fresh || fresh.status !== 'active') return { ok: false, error: 'not_active' };

    const boss = dungeon.rooms[dungeon.rooms.length - 1];
    const items = (boss.guaranteedLoot ?? []).map((entry) => ({ ...entry }));
    for (const entry of items) {
      addItem(db, entry.itemId, entry.qty);
    }

    const updated = exitDungeon(db, fresh, 'completed');
    return { ok: true, run: updated, rewards: { items, xp: 0, money: 0 } };
  })();
}

/**
 * v0.2-C2a: true when the battle belongs to the given run and room. Used by
 * the API to decide whether the current room was already cleared and by sync
 * to keep the overworld respawn timer out of instanced dungeon rooms.
 */
export function isDungeonBattle(
  db: Database.Database,
  state: BattleState,
  dungeons: Dungeon[],
): boolean {
  const run = getActiveRun(db);
  if (!run) return false;
  const dungeon = getDungeon(run.dungeonId, dungeons);
  if (!dungeon) return false;
  if (dungeon.locationId !== state.context.locationId) return false;
  if (state.context.dungeonRunId !== undefined) {
    return state.context.dungeonRunId === run.id;
  }
  return true;
}

/**
 * True when the current room already has a won battle for this run. The
 * battle state carries dungeonRunId/dungeonRoom, so no extra column is needed.
 */
export function isRoomCleared(db: Database.Database, run: DungeonRun): boolean {
  const rows = db
    .prepare(
      `SELECT status, state_json FROM battle_sessions
       WHERE character_id = 1 AND status = 'victory'
       ORDER BY rowid DESC LIMIT 20`,
    )
    .all() as Array<{ status: string; state_json: string }>;

  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.state_json) as {
        context?: { dungeonRunId?: number; dungeonRoom?: number };
      };
      if (
        parsed.context?.dungeonRunId === run.id &&
        parsed.context?.dungeonRoom === run.currentRoom
      ) {
        return true;
      }
    } catch {
      // A corrupt row cannot mark a room as cleared.
    }
  }
  return false;
}
