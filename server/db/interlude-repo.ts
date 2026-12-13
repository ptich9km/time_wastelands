// v0.61: persisted interlude offers. One row is one card handed to the
// player; the row keeps the choice and the resolution so the server never
// trusts the client and a reconnect can restore the offer.

import type Database from 'better-sqlite3';

export type InterludeStatus = 'offered' | 'accepted' | 'declined' | 'expired';

export interface PlayerEvent {
  id: number;
  characterId: number;
  templateId: string;
  status: InterludeStatus;
  payload: Record<string, unknown>;
  choiceId: string | null;
  createdAt: string;
  expiresAt: string;
  resolvedAt: string | null;
}

interface PlayerEventRow {
  id: number;
  character_id: number;
  template_id: string;
  status: InterludeStatus;
  payload_json: string;
  choice_id: string | null;
  created_at: string;
  expires_at: string;
  resolved_at: string | null;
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

function rowToEvent(row: PlayerEventRow): PlayerEvent {
  return {
    id: row.id,
    characterId: row.character_id,
    templateId: row.template_id,
    status: row.status,
    payload: parsePayload(row.payload_json),
    choiceId: row.choice_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    resolvedAt: row.resolved_at,
  };
}

export interface CreateInterludeInput {
  characterId: number;
  templateId: string;
  payload: Record<string, unknown>;
  createdAt: string;
  expiresAt: string;
}

export function createInterlude(
  db: Database.Database,
  input: CreateInterludeInput,
): PlayerEvent {
  const info = db
    .prepare(
      `INSERT INTO player_events
         (character_id, template_id, status, payload_json, created_at, expires_at)
       VALUES (?, ?, 'offered', ?, ?, ?)`,
    )
    .run(
      input.characterId,
      input.templateId,
      JSON.stringify(input.payload),
      input.createdAt,
      input.expiresAt,
    );
  const event = getInterlude(db, Number(info.lastInsertRowid));
  if (!event) throw new Error('interlude insert failed');
  // Keep the table as a bounded history; offers are disposable.
  db.prepare(
    'DELETE FROM player_events WHERE id <= (SELECT MAX(id) - 400 FROM player_events)',
  ).run();
  return event;
}

export function getInterlude(
  db: Database.Database,
  id: number,
): PlayerEvent | null {
  const row = db
    .prepare('SELECT * FROM player_events WHERE id = ?')
    .get(id) as PlayerEventRow | undefined;
  return row ? rowToEvent(row) : null;
}

/** The single card currently on screen for a character, if any. */
export function getOpenInterlude(
  db: Database.Database,
  characterId: number,
  now: string,
): PlayerEvent | null {
  const row = db
    .prepare(
      `SELECT * FROM player_events
       WHERE character_id = ? AND status = 'offered' AND expires_at > ?
       ORDER BY id DESC LIMIT 1`,
    )
    .get(characterId, now) as PlayerEventRow | undefined;
  return row ? rowToEvent(row) : null;
}

export function expireInterludes(
  db: Database.Database,
  characterId: number,
  now: string,
): number {
  const result = db
    .prepare(
      `UPDATE player_events SET status = 'expired', resolved_at = ?
       WHERE character_id = ? AND status = 'offered' AND expires_at <= ?`,
    )
    .run(now, characterId, now);
  return result.changes;
}

export function resolveInterlude(
  db: Database.Database,
  id: number,
  status: Exclude<InterludeStatus, 'offered'>,
  choiceId: string | null,
  now: string,
): PlayerEvent | null {
  const result = db
    .prepare(
      `UPDATE player_events
       SET status = ?, choice_id = ?, resolved_at = ?
       WHERE id = ? AND status = 'offered'`,
    )
    .run(status, choiceId, now, id);
  return result.changes > 0 ? getInterlude(db, id) : null;
}

/** How many cards were handed out to this character since `since`. */
export function countOffersSince(
  db: Database.Database,
  characterId: number,
  since: string,
): number {
  const row = db
    .prepare(
      'SELECT COUNT(*) AS total FROM player_events WHERE character_id = ? AND created_at >= ?',
    )
    .get(characterId, since) as { total: number };
  return row.total;
}

/** Newest offer timestamp per template, used for per-card cooldowns. */
export function lastOfferedAt(
  db: Database.Database,
  characterId: number,
): Map<string, string> {
  const rows = db
    .prepare(
      `SELECT template_id, MAX(created_at) AS last_at
       FROM player_events WHERE character_id = ?
       GROUP BY template_id`,
    )
    .all(characterId) as Array<{ template_id: string; last_at: string }>;
  return new Map(rows.map((row) => [row.template_id, row.last_at]));
}
