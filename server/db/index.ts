import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

// Tables that carried the single-character constraints before v0.4.
const LEGACY_TABLES = [
  'characters',
  'inventory',
  'battle_sessions',
  'skills',
  'character_perks',
  'character_quests',
  'dungeon_runs',
  'recipes_known',
  'craft_jobs',
] as const;

/**
 * v0.4: SQLite cannot drop a CHECK constraint, so every table that still says
 * `CHECK (id = 1)` / `CHECK (character_id = 1)` is rebuilt from its own DDL
 * with the constraint stripped. Column order is unchanged, so `SELECT *`
 * copies the data as is. Caller re-applies the schema afterwards for indexes.
 */
function rebuildLegacySinglePlayerTables(db: Database.Database): void {
  const lookup = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?");
  const pending: Array<{ name: string; sql: string }> = [];
  for (const name of LEGACY_TABLES) {
    const row = lookup.get(name) as { sql: string } | undefined;
    if (!row?.sql) continue;
    if (!/CHECK \((?:id|character_id) = 1\)/.test(row.sql)) continue;
    let sql = row.sql
      .replace(/id INTEGER PRIMARY KEY CHECK \(id = 1\)/g, 'id INTEGER PRIMARY KEY AUTOINCREMENT')
      .replace(/\s*CHECK \(id = 1\)/g, '')
      .replace(/\s*CHECK \(character_id = 1\)/g, '')
      .replace(/character_id INTEGER NOT NULL DEFAULT 1/g, 'character_id INTEGER NOT NULL');
    sql = sql.replace(
      /CREATE TABLE (?:IF NOT EXISTS )?["']?[\w]+["']?/,
      `CREATE TABLE "${name}__v4"`,
    );
    pending.push({ name, sql });
  }
  if (pending.length === 0) return;
  const run = db.transaction(() => {
    for (const { name, sql } of pending) {
      db.exec(sql);
      db.exec(`INSERT INTO "${name}__v4" SELECT * FROM "${name}"`);
      db.exec(`DROP TABLE "${name}"`);
      db.exec(`ALTER TABLE "${name}__v4" RENAME TO "${name}"`);
    }
  });
  run();
}

export function openDb(dbFile: string): Database.Database {
  const db = new Database(dbFile);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  const schema = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql'),
    'utf8',
  );
  db.exec(schema);

  // v0.4: databases created before accounts carry CHECK (id = 1) /
  // CHECK (character_id = 1), which SQLite cannot drop in place. Rebuild those
  // tables from their own DDL with the constraint stripped, then re-apply the
  // schema so the indexes dropped with the old tables come back.
  rebuildLegacySinglePlayerTables(db);
  db.exec(schema);

  // Existing databases predate later stages: CREATE TABLE IF NOT EXISTS does
  // not add new columns, so migrate them explicitly and only once.
  const characterColumns = new Set(
    (db.prepare("PRAGMA table_info('characters')").all() as { name: string }[]).map((c) => c.name),
  );
  if (!characterColumns.has('account_id')) {
    db.exec('ALTER TABLE characters ADD COLUMN account_id INTEGER NULL');
    db.exec('CREATE INDEX IF NOT EXISTS idx_characters_account ON characters(account_id)');
  }
  if (!characterColumns.has('last_rest_at')) {
    db.exec('ALTER TABLE characters ADD COLUMN last_rest_at TEXT NULL');
  }
  if (!characterColumns.has('perk_points')) {
    db.exec('ALTER TABLE characters ADD COLUMN perk_points INTEGER NOT NULL DEFAULT 0');
  }
  if (!characterColumns.has('profession')) {
    db.exec('ALTER TABLE characters ADD COLUMN profession TEXT NULL');
  }
  if (!characterColumns.has('psi_current')) {
    db.exec('ALTER TABLE characters ADD COLUMN psi_current INTEGER NOT NULL DEFAULT 0');
  }
  if (!characterColumns.has('gender')) {
    db.exec("ALTER TABLE characters ADD COLUMN gender TEXT NOT NULL DEFAULT 'male'");
  }
  if (!characterColumns.has('faction_id')) {
    db.exec('ALTER TABLE characters ADD COLUMN faction_id TEXT NULL');
  }
  if (!characterColumns.has('portrait')) {
    db.exec("ALTER TABLE characters ADD COLUMN portrait TEXT NOT NULL DEFAULT 'male_wanderer'");
    // Old female characters must not inherit the male default portrait.
    db.exec("UPDATE characters SET portrait = 'female_scavenger' WHERE gender = 'female'");
  }

  // v0.2-B3: the stage 9 weapon_skills table moved into the unified skills
  // table. Idempotent: a database migrated before has no weapon_skills left.
  const tableExists = (name: string): boolean =>
    db
      .prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(name) !== undefined;
  // v0.5: the workshop quests were briefly named kitchen_* and forge_*.
  // Rename old rows once, guarded by a marker so a future legitimate quest id
  // cannot be deleted by the cleanup pass.
  if (tableExists('character_quests')) {
    const workshopMarker = db
      .prepare("SELECT value FROM meta WHERE key = 'quest_ids_workshop_v1'")
      .get() as { value: string } | undefined;
    if (!workshopMarker) {
      db.exec(
        "UPDATE OR IGNORE character_quests SET quest_id = REPLACE(quest_id, 'kitchen_', 'workshop_') WHERE quest_id LIKE 'kitchen_%'",
      );
      db.exec(
        "UPDATE OR IGNORE character_quests SET quest_id = REPLACE(quest_id, 'forge_', 'workshop_') WHERE quest_id LIKE 'forge_%'",
      );
      db.exec("DELETE FROM character_quests WHERE quest_id LIKE 'kitchen_%' OR quest_id LIKE 'forge_%'");
      db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('quest_ids_workshop_v1', '1')").run();
    }
  }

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

  const inventoryColumns = new Set(
    (db.prepare("PRAGMA table_info('inventory')").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (!inventoryColumns.has('durability')) {
    db.exec('ALTER TABLE inventory ADD COLUMN durability INTEGER NULL');
  }
  if (!inventoryColumns.has('durability_max')) {
    db.exec('ALTER TABLE inventory ADD COLUMN durability_max INTEGER NULL');
  }
  if (!inventoryColumns.has('upgrade_accuracy')) {
    db.exec('ALTER TABLE inventory ADD COLUMN upgrade_accuracy INTEGER NOT NULL DEFAULT 0');
  }
  if (!inventoryColumns.has('upgrade_magazine')) {
    db.exec('ALTER TABLE inventory ADD COLUMN upgrade_magazine INTEGER NOT NULL DEFAULT 0');
  }
  if (!inventoryColumns.has('upgrade_range')) {
    db.exec('ALTER TABLE inventory ADD COLUMN upgrade_range INTEGER NOT NULL DEFAULT 0');
  }
  if (!inventoryColumns.has('rounds')) {
    db.exec('ALTER TABLE inventory ADD COLUMN rounds INTEGER NOT NULL DEFAULT 0');
  }

  const actorColumns = new Set(
    (db.prepare("PRAGMA table_info('location_actors')").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (!actorColumns.has('equipment_json')) {
    db.exec('ALTER TABLE location_actors ADD COLUMN equipment_json TEXT NULL');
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
  // Created here, not in schema.sql: a pre-v0.4 characters table has no
  // account_id until the ALTER above runs.
  db.exec('CREATE INDEX IF NOT EXISTS idx_characters_account ON characters(account_id)');
  return db;
}
