// v1.72: city siege runs.
//
// A siege is a short chain of rooms like a mission, but it is fought against a
// captured city instead of an enlistment-office operation. The city's whole
// civil population (traders, veterans, guards) and its patrol group join the
// garrison, so the whole defending roster is rebuilt from the run and the
// location on every action.

import type Database from 'better-sqlite3';
import { activeCharacterId } from './context';

export type SiegeRunStatus = 'active' | 'completed' | 'failed';

export interface SiegeRun {
  id: number;
  characterId: number;
  locationId: string;
  controllerId: string | null;
  currentRoom: number;
  rooms: number;
  status: SiegeRunStatus;
  createdAt: string;
}

interface SiegeRow {
  id: number;
  character_id: number;
  location_id: string;
  controller_id: string | null;
  current_room: number;
  rooms: number;
  status: SiegeRunStatus;
  created_at: string;
}

const COLUMNS =
  'id, character_id, location_id, controller_id, current_room, rooms, status, created_at';

function toRun(row: SiegeRow): SiegeRun {
  return {
    id: row.id,
    characterId: row.character_id,
    locationId: row.location_id,
    controllerId: row.controller_id,
    currentRoom: row.current_room,
    rooms: row.rooms,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function getSiegeRunById(
  db: Database.Database,
  id: number,
): SiegeRun | null {
  const row = db
    .prepare(`SELECT ${COLUMNS} FROM siege_runs WHERE id = ?`)
    .get(id) as SiegeRow | undefined;
  return row ? toRun(row) : null;
}

export function getActiveSiegeRun(db: Database.Database): SiegeRun | null {
  const row = db
    .prepare(
      `SELECT ${COLUMNS} FROM siege_runs
       WHERE character_id = ? AND status = 'active'
       ORDER BY id DESC LIMIT 1`,
    )
    .get(activeCharacterId(db)) as SiegeRow | undefined;
  return row ? toRun(row) : null;
}

export function insertSiegeRun(
  db: Database.Database,
  run: {
    characterId: number;
    locationId: string;
    controllerId: string | null;
    rooms: number;
  },
): SiegeRun {
  const info = db
    .prepare(
      `INSERT INTO siege_runs (character_id, location_id, controller_id, current_room, rooms, status)
       VALUES (?, ?, ?, 0, ?, 'active')`,
    )
    .run(run.characterId, run.locationId, run.controllerId, run.rooms);
  const created = getSiegeRunById(db, Number(info.lastInsertRowid));
  if (!created) throw new Error('siege run insert failed');
  return created;
}

export function advanceSiegeRoom(db: Database.Database, runId: number): void {
  db.prepare(
    `UPDATE siege_runs SET current_room = current_room + 1
     WHERE id = ? AND status = 'active'`,
  ).run(runId);
}

export function finishSiegeRun(
  db: Database.Database,
  runId: number,
  status: 'completed' | 'failed',
): void {
  db.prepare(
    `UPDATE siege_runs SET status = ?
     WHERE id = ? AND status = 'active'`,
  ).run(status, runId);
}
