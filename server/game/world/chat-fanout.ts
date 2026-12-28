// v1.90: chat delivery. Resolves a channel scope to the connected characters
// and pushes the line over /ws/player. Persistence lives in chat-repo; this
// module only decides who hears the message right now.

import type Database from 'better-sqlite3';
import { isCharacterConnected, pushToCharacter } from '../../ws/player';

export interface ChatFanoutMessage {
  id: number | null;
  channel: 'local' | 'faction';
  locationId?: string | null;
  factionId?: string | null;
  fromCharacterId: number | null;
  fromName?: string | null;
  fromNameKey?: string | null;
  body?: string | null;
  createdAt: string;
  bot?: { template: string; params: Record<string, string | number> } | null;
  /** Clickable `{player}` target for bot lines (help calls, threats). */
  link?: { characterId?: number; name?: string } | null;
}

/** Connected characters whose `characters` row matches the channel scope. */
export function chatRecipients(
  db: Database.Database,
  message: ChatFanoutMessage,
): number[] {
  let ids: number[] = [];
  if (message.channel === 'local') {
    const rows = db
      .prepare('SELECT id FROM characters WHERE location_id = ?')
      .all(message.locationId ?? '') as Array<{ id: number }>;
    ids = rows.map((row) => row.id);
  } else {
    const rows = db
      .prepare('SELECT id FROM characters WHERE faction_id = ?')
      .all(message.factionId ?? '') as Array<{ id: number }>;
    ids = rows.map((row) => row.id);
  }
  return ids.filter(
    (id) => id !== message.fromCharacterId && isCharacterConnected(id),
  );
}

/** Push one chat line to every connected recipient of its channel. */
export function fanoutChat(
  db: Database.Database,
  message: ChatFanoutMessage,
): number {
  const recipients = chatRecipients(db, message);
  for (const characterId of recipients) {
    pushToCharacter(characterId, { type: 'chat', message });
  }
  return recipients.length;
}
