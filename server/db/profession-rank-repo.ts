// v0.6 Spec-15: per-character profession progression (profession points).

import type Database from 'better-sqlite3';
import { activeCharacterId } from './context';

export interface ProfessionRankRow {
  professionId: string;
  points: number;
  updatedAt: string;
}

export function getProfessionPoints(
  db: Database.Database,
  professionId: string,
): number {
  const row = db
    .prepare(
      `SELECT points FROM character_profession_rank
       WHERE character_id = ? AND profession_id = ?`,
    )
    .get(activeCharacterId(db), professionId) as { points: number } | undefined;
  return row?.points ?? 0;
}

export function listProfessionPoints(
  db: Database.Database,
): ProfessionRankRow[] {
  const rows = db
    .prepare(
      `SELECT profession_id, points, updated_at FROM character_profession_rank
       WHERE character_id = ? ORDER BY profession_id`,
    )
    .all(activeCharacterId(db)) as Array<{
      profession_id: string;
      points: number;
      updated_at: string;
    }>;
  return rows.map((row) => ({
    professionId: row.profession_id,
    points: row.points,
    updatedAt: row.updated_at,
  }));
}

export function setProfessionPoints(
  db: Database.Database,
  professionId: string,
  points: number,
): void {
  db.prepare(
    `INSERT INTO character_profession_rank (character_id, profession_id, points, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(character_id, profession_id) DO UPDATE SET
       points = excluded.points, updated_at = excluded.updated_at`,
  ).run(activeCharacterId(db), professionId, Math.max(0, Math.trunc(points)));
}

export function addProfessionPoints(
  db: Database.Database,
  professionId: string,
  delta: number,
  cap: number,
): number {
  const current = getProfessionPoints(db, professionId);
  const next = Math.min(Math.max(0, cap), current + Math.max(0, Math.trunc(delta)));
  setProfessionPoints(db, professionId, next);
  return next;
}
