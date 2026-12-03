// v0.6: append-only world chronicle. The feed is read-only for players; server
// systems append GM events and mine-boss milestones.

import type Database from 'better-sqlite3';

export interface WorldFeedEvent {
  id: number;
  kind: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

interface FeedRow {
  id: number;
  kind: string;
  payload_json: string;
  created_at: string;
}

function parsePayload(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function addFeedEvent(
  db: Database.Database,
  kind: string,
  payload: Record<string, unknown> = {},
): void {
  db.prepare(
    'INSERT INTO world_feed (kind, payload_json, created_at) VALUES (?, ?, ?)',
  ).run(kind, JSON.stringify(payload), new Date().toISOString());
  // The chronicle is a window into recent activity, not an audit log.
  db.prepare(
    'DELETE FROM world_feed WHERE id <= (SELECT MAX(id) - 500 FROM world_feed)',
  ).run();
}

export function listFeedEvents(
  db: Database.Database,
  limit = 40,
): WorldFeedEvent[] {
  const rows = db
    .prepare(
      `SELECT id, kind, payload_json, created_at
       FROM world_feed ORDER BY id DESC LIMIT ?`,
    )
    .all(Math.max(1, Math.min(200, limit))) as FeedRow[];
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    payload: parsePayload(row.payload_json),
    createdAt: row.created_at,
  }));
}
