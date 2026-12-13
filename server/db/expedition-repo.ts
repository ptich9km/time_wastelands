// v0.63: persisted expedition runs (one active per character).

import type Database from 'better-sqlite3';

export type ExpeditionStatus = 'active' | 'completed' | 'failed';

export interface ExpeditionRun {
  id: number;
  characterId: number;
  locationId: string;
  modifierIds: string[];
  roomsTotal: number;
  cleared: number;
  rewardMoney: number;
  status: ExpeditionStatus;
  startedAt: string;
  finishedAt: string | null;
}

interface RunRow {
  id: number;
  character_id: number;
  location_id: string;
  modifier_ids_json: string;
  rooms_total: number;
  cleared: number;
  reward_money: number;
  status: ExpeditionStatus;
  started_at: string;
  finished_at: string | null;
}

function parseIds(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string')
      : [];
  } catch {
    return [];
  }
}

function rowToRun(row: RunRow): ExpeditionRun {
  return {
    id: row.id,
    characterId: row.character_id,
    locationId: row.location_id,
    modifierIds: parseIds(row.modifier_ids_json),
    roomsTotal: row.rooms_total,
    cleared: row.cleared,
    rewardMoney: row.reward_money,
    status: row.status,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export function createExpeditionRun(
  db: Database.Database,
  input: {
    characterId: number;
    locationId: string;
    modifierIds: string[];
    roomsTotal: number;
    rewardMoney: number;
    now?: number;
  },
): ExpeditionRun {
  const nowIso = new Date(input.now ?? Date.now()).toISOString();
  const info = db
    .prepare(
      `INSERT INTO expedition_runs
         (character_id, location_id, modifier_ids_json, rooms_total, cleared,
          reward_money, status, started_at)
       VALUES (?, ?, ?, ?, 0, ?, 'active', ?)`,
    )
    .run(
      input.characterId,
      input.locationId,
      JSON.stringify(input.modifierIds),
      input.roomsTotal,
      input.rewardMoney,
      nowIso,
    );
  const run = getExpeditionRun(db, Number(info.lastInsertRowid));
  if (!run) throw new Error('expedition insert failed');
  db.prepare(
    'DELETE FROM expedition_runs WHERE id <= (SELECT MAX(id) - 120 FROM expedition_runs)',
  ).run();
  return run;
}

export function getExpeditionRun(
  db: Database.Database,
  id: number,
): ExpeditionRun | null {
  const row = db.prepare('SELECT * FROM expedition_runs WHERE id = ?').get(id) as
    | RunRow
    | undefined;
  return row ? rowToRun(row) : null;
}

export function getActiveExpeditionRun(
  db: Database.Database,
  characterId: number,
): ExpeditionRun | null {
  const row = db
    .prepare(
      "SELECT * FROM expedition_runs WHERE character_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1",
    )
    .get(characterId) as RunRow | undefined;
  return row ? rowToRun(row) : null;
}

export function advanceExpeditionRun(
  db: Database.Database,
  id: number,
  cleared: number,
  now = Date.now(),
): ExpeditionRun | null {
  const nowIso = new Date(now).toISOString();
  const run = getExpeditionRun(db, id);
  if (!run || run.status !== 'active') return run;
  if (cleared >= run.roomsTotal) {
    db.prepare(
      `UPDATE expedition_runs
       SET cleared = ?, status = 'completed', finished_at = ?
       WHERE id = ?`,
    ).run(cleared, nowIso, id);
  } else {
    db.prepare('UPDATE expedition_runs SET cleared = ? WHERE id = ?').run(
      cleared,
      id,
    );
  }
  return getExpeditionRun(db, id);
}

export function failExpeditionRun(
  db: Database.Database,
  id: number,
  now = Date.now(),
): void {
  db.prepare(
    `UPDATE expedition_runs SET status = 'failed', finished_at = ?
     WHERE id = ? AND status = 'active'`,
  ).run(new Date(now).toISOString(), id);
}
