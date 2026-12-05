// v0.11: fixed world blockades. Intel is global for the whole save: a blockade
// once seen is known to every character, and a victory clears it permanently.

import type Database from 'better-sqlite3';
import type { Blockade, BlockadesFile } from '../../schemas/blockades';

export type BlockadeStatus = 'unknown' | 'mobs' | 'safe';

interface BlockadeIntelRow {
  blockade_id: string;
  status: BlockadeStatus;
  seen_at: string | null;
  cleared_at: string | null;
}

export function blockadeForLocation(
  file: BlockadesFile | undefined,
  locationId: string,
): Blockade | null {
  return file?.blockades.find((entry) => entry.locationId === locationId) ?? null;
}

export function getBlockadeStatus(
  db: Database.Database,
  blockadeId: string,
): BlockadeStatus {
  const row = db
    .prepare('SELECT status FROM blockade_intel WHERE blockade_id = ?')
    .get(blockadeId) as Pick<BlockadeIntelRow, 'status'> | undefined;
  return row?.status ?? 'unknown';
}

export function markBlockadeSeen(db: Database.Database, blockadeId: string): void {
  db.prepare(
    `INSERT INTO blockade_intel (blockade_id, status, seen_at)
     VALUES (?, 'mobs', datetime('now'))
     ON CONFLICT(blockade_id) DO UPDATE SET
       status = CASE WHEN blockade_intel.status = 'safe' THEN 'safe' ELSE 'mobs' END,
       seen_at = COALESCE(blockade_intel.seen_at, datetime('now')),
       updated_at = datetime('now')`,
  ).run(blockadeId);
}

export function markBlockadeCleared(db: Database.Database, blockadeId: string): void {
  db.prepare(
    `INSERT INTO blockade_intel (blockade_id, status, seen_at, cleared_at)
     VALUES (?, 'safe', datetime('now'), datetime('now'))
     ON CONFLICT(blockade_id) DO UPDATE SET
       status = 'safe',
       seen_at = COALESCE(blockade_intel.seen_at, datetime('now')),
       cleared_at = COALESCE(blockade_intel.cleared_at, datetime('now')),
       updated_at = datetime('now')`,
  ).run(blockadeId);
}
