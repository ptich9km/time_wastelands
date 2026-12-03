// v0.6: lightweight location presence based on recently active sessions. The
// game is a LAN server, so an account session that has talked to the server in
// the last few minutes is a reasonable "online at this location" signal.

import type Database from 'better-sqlite3';

export const PRESENCE_TTL_MINUTES = 10;

export interface PresentCharacter {
  id: number;
  name: string;
  level: number;
  profession: string | null;
  faction_id: string | null;
  hp_current: number;
  hp_max: number;
  last_seen_at: string;
}

/** Other characters online in the same location, newest session per character. */
export function listPresentCharacters(
  db: Database.Database,
  locationId: string,
  excludeCharacterId: number,
  ttlMinutes: number = PRESENCE_TTL_MINUTES,
): PresentCharacter[] {
  const cutoff = `-${Math.max(1, Math.floor(ttlMinutes))} minutes`;
  return db
    .prepare(
      `SELECT c.id, c.name, c.level, c.profession, c.faction_id,
              c.hp_current, c.hp_max, MAX(s.last_seen_at) AS last_seen_at
         FROM sessions s
         JOIN characters c ON c.id = s.character_id
        WHERE s.character_id IS NOT NULL
          AND s.character_id <> ?
          AND c.location_id = ?
          AND s.last_seen_at >= datetime('now', ?)
        GROUP BY c.id
        ORDER BY c.name COLLATE NOCASE`,
    )
    .all(excludeCharacterId, locationId, cutoff) as PresentCharacter[];
}
