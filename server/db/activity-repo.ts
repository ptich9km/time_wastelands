// v0.6: persisted scenario-master activities. The generator writes them, the
// right-rail panel reads them, and a solo battle is claimed atomically.

import type Database from 'better-sqlite3';

export type ActivityStatus = 'active' | 'claimed' | 'expired';
export type ActivityKind = 'solo_battle' | 'server_event';
export type ActivityScope = 'solo' | 'server';

export interface WorldActivity {
  id: number;
  templateId: string;
  kind: ActivityKind;
  scope: ActivityScope;
  locationId: string;
  titleKey: string;
  descriptionKey: string;
  mobIds: string[];
  packSize: number;
  status: ActivityStatus;
  claimedBy: number | null;
  createdAt: string;
  expiresAt: string;
  resolvedAt: string | null;
}

interface ActivityRow {
  id: number;
  template_id: string;
  kind: ActivityKind;
  scope: ActivityScope;
  location_id: string;
  title_key: string;
  description_key: string;
  mob_ids_json: string;
  pack_size: number;
  status: ActivityStatus;
  claimed_by: number | null;
  created_at: string;
  expires_at: string;
  resolved_at: string | null;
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

function rowToActivity(row: ActivityRow): WorldActivity {
  return {
    id: row.id,
    templateId: row.template_id,
    kind: row.kind,
    scope: row.scope,
    locationId: row.location_id,
    titleKey: row.title_key,
    descriptionKey: row.description_key,
    mobIds: parseMobIds(row.mob_ids_json),
    packSize: Math.max(1, row.pack_size),
    status: row.status,
    claimedBy: row.claimed_by,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    resolvedAt: row.resolved_at,
  };
}

export interface CreateActivityInput {
  templateId: string;
  kind: ActivityKind;
  scope: ActivityScope;
  locationId: string;
  titleKey: string;
  descriptionKey: string;
  mobIds: string[];
  packSize: number;
  createdAt: string;
  expiresAt: string;
}

export function createActivity(
  db: Database.Database,
  input: CreateActivityInput,
): WorldActivity {
  const info = db
    .prepare(
      `INSERT INTO world_activities
         (template_id, kind, scope, location_id, title_key, description_key,
          mob_ids_json, pack_size, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    )
    .run(
      input.templateId,
      input.kind,
      input.scope,
      input.locationId,
      input.titleKey,
      input.descriptionKey,
      JSON.stringify(input.mobIds),
      input.packSize,
      input.createdAt,
      input.expiresAt,
    );
  const activity = getActivity(db, Number(info.lastInsertRowid));
  if (!activity) throw new Error('activity insert failed');
  // Keep the activity table as a bounded working set.
  db.prepare(
    'DELETE FROM world_activities WHERE id <= (SELECT MAX(id) - 200 FROM world_activities)',
  ).run();
  return activity;
}

export function getActivity(
  db: Database.Database,
  id: number,
): WorldActivity | null {
  const row = db
    .prepare('SELECT * FROM world_activities WHERE id = ?')
    .get(id) as ActivityRow | undefined;
  return row ? rowToActivity(row) : null;
}

export function listActiveActivities(
  db: Database.Database,
  now: string,
): WorldActivity[] {
  const rows = db
    .prepare(
      `SELECT * FROM world_activities
       WHERE status = 'active' AND expires_at > ?
       ORDER BY id DESC`,
    )
    .all(now) as ActivityRow[];
  return rows.map(rowToActivity);
}

export function getActiveActivityByTemplate(
  db: Database.Database,
  templateId: string,
  locationId: string,
  now: string,
): WorldActivity | null {
  const row = db
    .prepare(
      `SELECT * FROM world_activities
       WHERE template_id = ? AND location_id = ? AND status = 'active'
         AND expires_at > ?
       ORDER BY id DESC LIMIT 1`,
    )
    .get(templateId, locationId, now) as ActivityRow | undefined;
  return row ? rowToActivity(row) : null;
}

export function claimActivity(
  db: Database.Database,
  id: number,
  characterId: number,
  now: string,
): WorldActivity | null {
  const result = db
    .prepare(
      `UPDATE world_activities
       SET status = 'claimed', claimed_by = ?, resolved_at = ?
       WHERE id = ? AND status = 'active' AND expires_at > ?`,
    )
    .run(characterId, now, id, now);
  return result.changes > 0 ? getActivity(db, id) : null;
}

export function releaseActivity(
  db: Database.Database,
  id: number,
  characterId: number,
): void {
  db.prepare(
    `UPDATE world_activities
     SET status = 'active', claimed_by = NULL, resolved_at = NULL
     WHERE id = ? AND status = 'claimed' AND claimed_by = ?`,
  ).run(id, characterId);
}

export function expireActivities(
  db: Database.Database,
  now: string,
): number {
  const result = db
    .prepare(
      `UPDATE world_activities SET status = 'expired', resolved_at = ?
       WHERE status = 'active' AND expires_at <= ?`,
    )
    .run(now, now);
  return result.changes;
}
