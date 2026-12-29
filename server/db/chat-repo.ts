// v1.90: persistence for the player chat. Only human messages are stored;
// the table is a rolling window, not an audit log.

import type Database from 'better-sqlite3';

export type ChatChannel = 'local' | 'faction';

export interface ChatRow {
  id: number;
  channel: ChatChannel;
  locationId: string | null;
  factionId: string | null;
  fromCharacterId: number | null;
  fromName: string | null;
  body: string;
  createdAt: string;
}

interface ChatDbRow {
  id: number;
  channel: string;
  location_id: string | null;
  faction_id: string | null;
  guild_id: string | null;
  from_character_id: number | null;
  from_name: string | null;
  body: string;
  created_at: string;
}

export interface NewChatMessage {
  channel: ChatChannel;
  locationId?: string | null;
  factionId?: string | null;
  fromCharacterId?: number | null;
  fromName?: string | null;
  body: string;
}

/** Rolling window: keep at most this many rows across all channels. */
export const CHAT_KEEP_ROWS = 2000;

/**
 * Messages older than this vanish: the chat mirrors the room's live
 * conversation (bot lines are never stored), so a morning greeting must not
 * resurface in the evening. Cleanup runs on every send; reads filter too.
 */
export const CHAT_MAX_AGE_MS = 2 * 60 * 60 * 1000;

function toRow(row: ChatDbRow): ChatRow {
  return {
    id: row.id,
    channel: row.channel as ChatChannel,
    locationId: row.location_id,
    factionId: row.faction_id,
    fromCharacterId: row.from_character_id,
    fromName: row.from_name,
    body: row.body,
    createdAt: row.created_at,
  };
}

export function addChatMessage(
  db: Database.Database,
  message: NewChatMessage,
): ChatRow {
  const createdAt = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO chat_messages
         (channel, location_id, faction_id, guild_id, from_character_id, from_name, body, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`,
    )
    .run(
      message.channel,
      message.locationId ?? null,
      message.factionId ?? null,
      message.fromCharacterId ?? null,
      message.fromName ?? null,
      message.body,
      createdAt,
    );
  // The chat is a window into the conversation, not an archive: drop rows
  // past the row cap and rows older than the age window.
  db.prepare(
    'DELETE FROM chat_messages WHERE id <= (SELECT MAX(id) - ? FROM chat_messages)',
  ).run(CHAT_KEEP_ROWS);
  db.prepare('DELETE FROM chat_messages WHERE created_at < ?').run(
    new Date(Date.now() - CHAT_MAX_AGE_MS).toISOString(),
  );
  return {
    id: Number(result.lastInsertRowid),
    channel: message.channel,
    locationId: message.locationId ?? null,
    factionId: message.factionId ?? null,
    fromCharacterId: message.fromCharacterId ?? null,
    fromName: message.fromName ?? null,
    body: message.body,
    createdAt,
  };
}

export function listChatMessages(
  db: Database.Database,
  channel: ChatChannel,
  scope: { locationId?: string | null; factionId?: string | null },
  limit = 50,
): ChatRow[] {
  const column = channel === 'local' ? 'location_id' : 'faction_id';
  const value = channel === 'local' ? scope.locationId : scope.factionId;
  const rows = db
    .prepare(
      `SELECT id, channel, location_id, faction_id,
              from_character_id, from_name, body, created_at
       FROM chat_messages
       WHERE channel = ? AND ${column} = ? AND created_at >= ?
       ORDER BY id DESC LIMIT ?`,
    )
    .all(
      channel,
      value ?? '',
      new Date(Date.now() - CHAT_MAX_AGE_MS).toISOString(),
      Math.max(1, Math.min(200, limit)),
    ) as ChatDbRow[];
  return rows.reverse().map(toRow);
}
