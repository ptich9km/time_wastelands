import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

export function openDb(dbFile: string): Database.Database {
  const db = new Database(dbFile);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  const schema = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql'),
    'utf8',
  );
  db.exec(schema);

  // Existing databases predate later stages: CREATE TABLE IF NOT EXISTS does
  // not add new columns, so migrate them explicitly and only once.
  const characterColumns = new Set(
    (db.prepare("PRAGMA table_info('characters')").all() as { name: string }[]).map((c) => c.name),
  );
  if (!characterColumns.has('last_rest_at')) {
    db.exec('ALTER TABLE characters ADD COLUMN last_rest_at TEXT NULL');
  }
  if (!characterColumns.has('perk_points')) {
    db.exec('ALTER TABLE characters ADD COLUMN perk_points INTEGER NOT NULL DEFAULT 0');
  }
  if (!characterColumns.has('profession')) {
    db.exec('ALTER TABLE characters ADD COLUMN profession TEXT NULL');
  }

  // v0.2-B3: the stage 9 weapon_skills table moved into the unified skills
  // table. Idempotent: a database migrated before has no weapon_skills left.
  const tableExists = (name: string): boolean =>
    db
      .prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(name) !== undefined;
  if (tableExists('weapon_skills')) {
    db.transaction(() => {
      const count = (db.prepare('SELECT COUNT(*) AS c FROM skills').get() as { c: number }).c;
      if (count === 0) {
        db.exec(
          `INSERT INTO skills (character_id, skill_type, value, uses)
           SELECT character_id, 'weapon_' || weapon_category, skill, MIN(hits, 9)
           FROM weapon_skills`,
        );
      }
      db.exec('DROP TABLE weapon_skills');
    })();
  }

  const columns = new Set(
    (db.prepare("PRAGMA table_info('battle_sessions')").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (!columns.has('synced_at')) {
    db.exec('ALTER TABLE battle_sessions ADD COLUMN synced_at TEXT NULL');
  }
  if (!columns.has('rewards_json')) {
    db.exec('ALTER TABLE battle_sessions ADD COLUMN rewards_json TEXT NULL');
  }
  return db;
}
