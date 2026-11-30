// v0.4: custom player portraits stay in the database, never in client/assets.

import type Database from 'better-sqlite3';

export function saveCharacterPortrait(
  db: Database.Database,
  characterId: number,
  image: Buffer,
): void {
  db.prepare(
    `INSERT INTO character_portraits (character_id, image)
     VALUES (?, ?)
     ON CONFLICT(character_id) DO UPDATE SET
       image = excluded.image,
       updated_at = datetime('now')`,
  ).run(characterId, image);
}

export function getCharacterPortrait(
  db: Database.Database,
  characterId: number,
): Buffer | null {
  const row = db
    .prepare('SELECT image FROM character_portraits WHERE character_id = ?')
    .get(characterId) as { image: Buffer } | undefined;
  return row?.image ?? null;
}
