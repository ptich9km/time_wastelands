import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { displayStandingFromProgress } from '../game/entities/standing';
import { CREATION_POINTS } from '../game/entities/character';
import { STAT_POINTS_PER_LEVEL } from '../game/battle/formulas';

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

/**
 * v0.5-fix: the new growth curve needs up to `1 + value / curveDivisor` uses
 * (26 at the 100-point cap), so the old `CHECK (uses <= 9)` blocks progress on
 * databases created before the TZ-style model. Rebuild the table once without
 * that check; `value` keeps its 0..100 bound (the level-10 cap).
 */
function rebuildSkillsUsesCheck(db: Database.Database): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'skills'")
    .get() as { sql: string } | undefined;
  if (!row?.sql || !/uses\s*<=\s*9/.test(row.sql)) return;
  const sql = row.sql
    .replace(/,\s*CHECK \(uses >= 0 AND uses <= 9\)/g, '')
    .replace(/\s*CHECK \(uses >= 0 AND uses <= 9\)/g, '')
    .replace(/CREATE TABLE (?:IF NOT EXISTS )?["']?[\w]+["']?/, 'CREATE TABLE "skills__v5fix"');
  const run = db.transaction(() => {
    db.exec(sql);
    db.exec('INSERT INTO "skills__v5fix" SELECT * FROM "skills"');
    db.exec('DROP TABLE "skills"');
    db.exec('ALTER TABLE "skills__v5fix" RENAME TO "skills"');
  });
  run();
}

/**
 * v0.70: the unified skills table gained the cooking skill. Old databases carry
 * a CHECK constraint listing the original seven skill types, so SQLite cannot
 * insert cooking rows without rebuilding the table once.
 */
function rebuildSkillsCookingCheck(db: Database.Database): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'skills'")
    .get() as { sql: string } | undefined;
  if (!row?.sql || row.sql.includes("'cooking'")) return;
  const sql = row.sql
    .replace(
      /CHECK \(skill_type IN \([^)]*\)\)/,
      "CHECK (skill_type IN ('weapon_light','weapon_medium','weapon_heavy','weapon_sniper','weapon_melee','armor','medicine','cooking'))",
    )
    .replace(
      /CHECK \(value >= 0 AND value <= 100\)/,
      'CHECK (value >= 0 AND value <= 10000)',
    )
    .replace(/CREATE TABLE (?:IF NOT EXISTS )?["']?[\w]+["']?/, 'CREATE TABLE "skills__v070"');
  const run = db.transaction(() => {
    db.exec(sql);
    db.exec('INSERT INTO "skills__v070" SELECT * FROM "skills"');
    db.exec('DROP TABLE "skills"');
    db.exec('ALTER TABLE "skills__v070" RENAME TO "skills"');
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
  // v0.5-fix: the skill curve outgrew the old `uses <= 9` check.
  rebuildSkillsUsesCheck(db);
  // v0.70: old skill tables do not allow the cooking skill type.
  rebuildSkillsCookingCheck(db);
  db.exec(schema);

  // Existing databases predate later stages: CREATE TABLE IF NOT EXISTS does
  // not add new columns, so migrate them explicitly and only once.
  // v0.92: console ban flag on accounts.
  const accountColumns = new Set(
    (db.prepare("PRAGMA table_info('accounts')").all() as { name: string }[]).map((c) => c.name),
  );
  if (accountColumns.size > 0 && !accountColumns.has('banned')) {
    db.exec('ALTER TABLE accounts ADD COLUMN banned INTEGER NOT NULL DEFAULT 0');
  }
  // v1.x: parental control moved from characters to accounts so all characters
  // of one login share the enabled flag and difficulty. Old per-character
  // settings are migrated once into the owning account.
  if (accountColumns.size > 0 && !accountColumns.has('parental_control')) {
    db.exec('ALTER TABLE accounts ADD COLUMN parental_control INTEGER NOT NULL DEFAULT 0 CHECK (parental_control IN (0, 1))');
  }
  if (accountColumns.size > 0 && !accountColumns.has('difficulty_level')) {
    db.exec('ALTER TABLE accounts ADD COLUMN difficulty_level TEXT NULL');
  }
  // v1.74: PIN protecting the parental-control settings (scrypt hash + salt).
  if (accountColumns.size > 0 && !accountColumns.has('pc_pin_hash')) {
    db.exec('ALTER TABLE accounts ADD COLUMN pc_pin_hash TEXT NULL');
  }
  if (accountColumns.size > 0 && !accountColumns.has('pc_pin_salt')) {
    db.exec('ALTER TABLE accounts ADD COLUMN pc_pin_salt TEXT NULL');
  }
  const worldAgentColumns = new Set(
    (db.prepare("PRAGMA table_info('world_agents')").all() as { name: string }[]).map((c) => c.name),
  );
  if (worldAgentColumns.size > 0 && !worldAgentColumns.has('outlaw_until')) {
    db.exec('ALTER TABLE world_agents ADD COLUMN outlaw_until TEXT NULL');
  }
  // v1.72: role is added to old saves; the seed pass in ensureAgents only
  // writes roles for rows it creates, so the migration backfills existing rows
  // too (everyone starts as a civilian until the role seed runs).
  if (worldAgentColumns.size > 0 && !worldAgentColumns.has('role')) {
    db.exec("ALTER TABLE world_agents ADD COLUMN role TEXT NOT NULL DEFAULT 'civilian'");
  }
  // v1.76: boss kill counter for achievements; old saves start from zero.
  const playerStatsColumns = new Set(
    (db.prepare("PRAGMA table_info('player_stats')").all() as { name: string }[]).map((c) => c.name),
  );
  if (playerStatsColumns.size > 0 && !playerStatsColumns.has('boss_kills')) {
    db.exec('ALTER TABLE player_stats ADD COLUMN boss_kills INTEGER NOT NULL DEFAULT 0');
  }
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
  if (!characterColumns.has('last_regen_at')) {
    db.exec('ALTER TABLE characters ADD COLUMN last_regen_at TEXT NULL');
  }
  if (!characterColumns.has('outlaw_until')) {
    db.exec('ALTER TABLE characters ADD COLUMN outlaw_until TEXT NULL');
  }
  if (!characterColumns.has('parental_control')) {
    db.exec('ALTER TABLE characters ADD COLUMN parental_control INTEGER NOT NULL DEFAULT 0 CHECK (parental_control IN (0, 1))');
  }
  if (!characterColumns.has('difficulty_level')) {
    db.exec('ALTER TABLE characters ADD COLUMN difficulty_level TEXT NULL');
  }
  // v1.x: migrate old per-character parental settings into the owning account.
  // Runs after both the accounts and characters columns above exist, so an old
  // save cannot reference a missing column.
  {
    const done = db
      .prepare("SELECT value FROM meta WHERE key = 'pc_account_migrated'")
      .get() as { value: string } | undefined;
    if (!done) {
      const grown = db
        .prepare(
          `UPDATE accounts SET parental_control = 1
           WHERE EXISTS (
             SELECT 1 FROM characters c
             WHERE c.account_id = accounts.id AND c.parental_control = 1
           )`,
        )
        .run().changes;
      const diff = db
        .prepare(
          `UPDATE accounts SET difficulty_level = (
             SELECT c.difficulty_level FROM characters c
             WHERE c.account_id = accounts.id AND c.difficulty_level IS NOT NULL
             ORDER BY c.id LIMIT 1
           )
           WHERE difficulty_level IS NULL AND EXISTS (
             SELECT 1 FROM characters c
             WHERE c.account_id = accounts.id AND c.difficulty_level IS NOT NULL
           )`,
        )
        .run().changes;
      void grown;
      void diff;
      db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('pc_account_migrated', '1')").run();
    }
  }
  if (!characterColumns.has('perk_points')) {
    db.exec('ALTER TABLE characters ADD COLUMN perk_points INTEGER NOT NULL DEFAULT 0');
  }
  if (!characterColumns.has('stat_points')) {
    db.exec('ALTER TABLE characters ADD COLUMN stat_points INTEGER NOT NULL DEFAULT 0');
  }
  // v0.8: existing saves keep their current stats; grant the TZ free points
  // they would have received on levels already gained. The meta flag keeps the
  // grant one-time even when the column already existed before this patch.
  {
    const done = db
      .prepare("SELECT value FROM meta WHERE key = 'stat_points_v08_migrated'")
      .get() as { value: string } | undefined;
    if (!done) {
      db.exec('UPDATE characters SET stat_points = stat_points + 5 * MAX(0, level - 1)');
      db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('stat_points_v08_migrated', '1')").run();
    }
  }
  // v1.52: the v1.49 7/level top-up is rolled back once for existing saves;
  // the per-level stat grant is 6 now and no top-up is issued on new saves.
  {
    const done = db
      .prepare("SELECT value FROM meta WHERE key = 'stat_points_v149_rolled_back'")
      .get() as { value: string } | undefined;
    if (!done) {
      const granted = db
        .prepare("SELECT value FROM meta WHERE key = 'stat_points_v149_migrated'")
        .get() as { value: string } | undefined;
      if (granted) {
        db.exec(
          'UPDATE characters SET stat_points = MAX(0, stat_points - 7 * MAX(0, level - 1))',
        );
      }
      db.prepare(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('stat_points_v149_rolled_back', '1')",
      ).run();
    }
  }
  // v1.52: the per-level stat grant is 6. Existing saves leveled under the old
  // 5/level rate are topped up once to creation + 6 x (level - 1); characters
  // already above that budget keep what they have.
  {
    const done = db
      .prepare("SELECT value FROM meta WHERE key = 'stat_points_v152_migrated'")
      .get() as { value: string } | undefined;
    if (!done) {
      db.exec(
        `UPDATE characters
            SET stat_points = stat_points
              + (${CREATION_POINTS} + ${STAT_POINTS_PER_LEVEL} * MAX(0, level - 1))
              - (str + agi + int + end + per + intel + stat_points)
          WHERE str + agi + int + end + per + intel + stat_points
              < ${CREATION_POINTS} + ${STAT_POINTS_PER_LEVEL} * MAX(0, level - 1)`,
      );
      db.prepare(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('stat_points_v152_migrated', '1')",
      ).run();
    }
  }
  // v0.23: existing saves predate the backpack slot. Give every character
  // without one the bound starter duffel so the new pocket limit cannot lock
  // an old inventory out of crafting materials.
  {
    const done = db
      .prepare("SELECT value FROM meta WHERE key = 'backpack_v023_migrated'")
      .get() as { value: string } | undefined;
    if (!done) {
      const characters = db.prepare('SELECT id FROM characters').all() as { id: number }[];
      const insert = db.prepare(
        `INSERT INTO inventory (character_id, item_id, qty, equipped_slot)
         SELECT ?, 'duffel_bag', 1, 'backpack'
         WHERE NOT EXISTS (
           SELECT 1 FROM inventory
           WHERE character_id = ? AND (equipped_slot = 'backpack' OR item_id = 'duffel_bag')
         )`,
      );
      for (const character of characters) {
        insert.run(character.id, character.id);
      }
      db.prepare(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('backpack_v023_migrated', '1')",
      ).run();
    }
  }
  if (!characterColumns.has('profession')) {
    db.exec('ALTER TABLE characters ADD COLUMN profession TEXT NULL');
  }
  if (!characterColumns.has('psi_current')) {
    db.exec('ALTER TABLE characters ADD COLUMN psi_current INTEGER NOT NULL DEFAULT 0');
  }
  if (!characterColumns.has('psi_awakened')) {
    db.exec('ALTER TABLE characters ADD COLUMN psi_awakened INTEGER NOT NULL DEFAULT 0');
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
  // v1.02: X4-style standing curve. Old linear values become raw progress and
  // are re-read through the curve, so inflated old saves fall back to the new
  // scale while low/negative standings stay unchanged.
  {
    const reputationColumns = new Set(
      (db.prepare("PRAGMA table_info('character_reputation')").all() as { name: string }[]).map(
        (column) => column.name,
      ),
    );
    if (reputationColumns.size > 0 && !reputationColumns.has('progress')) {
      db.exec('ALTER TABLE character_reputation ADD COLUMN progress REAL NOT NULL DEFAULT 0');
      const rows = db
        .prepare('SELECT character_id, faction_id, value FROM character_reputation')
        .all() as Array<{ character_id: number; faction_id: string; value: number }>;
      const update = db.prepare(
        `UPDATE character_reputation
         SET value = ?, progress = ?
         WHERE character_id = ? AND faction_id = ?`,
      );
      for (const row of rows) {
        const progress = Number(row.value) || 0;
        const value = displayStandingFromProgress(progress, row.faction_id);
        update.run(value, progress, row.character_id, row.faction_id);
      }
    }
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
  if (!inventoryColumns.has('upgrade_damage')) {
    db.exec('ALTER TABLE inventory ADD COLUMN upgrade_damage INTEGER NOT NULL DEFAULT 0');
  }
  if (!inventoryColumns.has('rounds')) {
    db.exec('ALTER TABLE inventory ADD COLUMN rounds INTEGER NOT NULL DEFAULT 0');
  }
  if (!inventoryColumns.has('quality')) {
    db.exec("ALTER TABLE inventory ADD COLUMN quality TEXT NOT NULL DEFAULT 'common'");
  }
  if (!inventoryColumns.has('bound_to')) {
    db.exec('ALTER TABLE inventory ADD COLUMN bound_to TEXT NULL');
  }
  // Existing equipped gear is already owned by the character that wears it.
  db.exec(
    `UPDATE inventory
     SET bound_to = (SELECT name FROM characters WHERE characters.id = inventory.character_id)
     WHERE equipped_slot IS NOT NULL AND bound_to IS NULL`,
  );

  const bankColumns = new Set(
    (db.prepare("PRAGMA table_info('bank_items')").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (bankColumns.size > 0 && !bankColumns.has('quality')) {
    db.exec("ALTER TABLE bank_items ADD COLUMN quality TEXT NOT NULL DEFAULT 'common'");
  }
  if (bankColumns.size > 0 && !bankColumns.has('upgrade_damage')) {
    db.exec('ALTER TABLE bank_items ADD COLUMN upgrade_damage INTEGER NOT NULL DEFAULT 0');
  }
  if (bankColumns.size > 0 && !bankColumns.has('bound_to')) {
    db.exec('ALTER TABLE bank_items ADD COLUMN bound_to TEXT NULL');
  }

  const actorColumns = new Set(
    (db.prepare("PRAGMA table_info('location_actors')").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (!actorColumns.has('equipment_json')) {
    db.exec('ALTER TABLE location_actors ADD COLUMN equipment_json TEXT NULL');
  }
  if (!actorColumns.has('archetype')) {
    db.exec("ALTER TABLE location_actors ADD COLUMN archetype TEXT NOT NULL DEFAULT 'neutral'");
  }
  if (!actorColumns.has('profession')) {
    db.exec('ALTER TABLE location_actors ADD COLUMN profession TEXT NULL');
  }
  if (!actorColumns.has('respawn_at')) {
    db.exec('ALTER TABLE location_actors ADD COLUMN respawn_at TEXT NULL');
  }
  if (!actorColumns.has('xp')) {
    db.exec('ALTER TABLE location_actors ADD COLUMN xp INTEGER NOT NULL DEFAULT 0');
  }

  const dungeonRunColumns = new Set(
    (db.prepare("PRAGMA table_info('dungeon_runs')").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );  if (!dungeonRunColumns.has('cleared_json')) {
    db.exec("ALTER TABLE dungeon_runs ADD COLUMN cleared_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!dungeonRunColumns.has('boss_killed')) {
    db.exec('ALTER TABLE dungeon_runs ADD COLUMN boss_killed INTEGER NOT NULL DEFAULT 0');
  }
  if (!dungeonRunColumns.has('boss_loot_json')) {
    db.exec("ALTER TABLE dungeon_runs ADD COLUMN boss_loot_json TEXT NOT NULL DEFAULT '[]'");
  }

  // v0.31: the shop separates NPC stock from player supply and remembers who
  // sold the last unit.
  const shopColumns = new Set(
    (db.prepare("PRAGMA table_info('shop_state')").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (!shopColumns.has('player_stock')) {
    db.exec('ALTER TABLE shop_state ADD COLUMN player_stock INTEGER NOT NULL DEFAULT 0');
  }
  if (!shopColumns.has('seller_id')) {
    db.exec('ALTER TABLE shop_state ADD COLUMN seller_id INTEGER NULL');
  }
  if (!shopColumns.has('seller_name')) {
    db.exec('ALTER TABLE shop_state ADD COLUMN seller_name TEXT NULL');
  }
  const shopLotColumns = new Set(
    (db.prepare("PRAGMA table_info('shop_lots')").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (shopLotColumns.size > 0 && !shopLotColumns.has('meta_json')) {
    db.exec('ALTER TABLE shop_lots ADD COLUMN meta_json TEXT NULL');
  }

  // v0.26: a branching quest remembers the option picked on accept.
  const questColumns = new Set(
    (db.prepare("PRAGMA table_info('character_quests')").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (!questColumns.has('choice_id')) {
    db.exec('ALTER TABLE character_quests ADD COLUMN choice_id TEXT NULL');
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

  // v0.6 Spec-15: only one active contract per character. Older databases may
  // already contain duplicates because the rule used to live in the economy
  // layer only; close all but the newest active row before adding the index.
  const activeContracts = db
    .prepare(
      `SELECT character_id, contract_id FROM character_contracts
       WHERE status = 'active'
       ORDER BY character_id, accepted_at DESC, contract_id`,
    )
    .all() as Array<{ character_id: number; contract_id: string }>;
  const seenActive = new Set<number>();
  const closeContract = db.prepare(
    `UPDATE character_contracts SET status = 'completed', completed_at = datetime('now')
     WHERE character_id = ? AND contract_id = ? AND status = 'active'`,
  );
  for (const row of activeContracts) {
    if (!seenActive.has(row.character_id)) {
      seenActive.add(row.character_id);
      continue;
    }
    closeContract.run(row.character_id, row.contract_id);
  }
  db.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_character_contracts_active
     ON character_contracts(character_id) WHERE status = 'active'`,
  );

  // Created here, not in schema.sql: a pre-v0.4 characters table has no
  // account_id until the ALTER above runs.
  db.exec('CREATE INDEX IF NOT EXISTS idx_characters_account ON characters(account_id)');

  // v1.98: the death-keep perks (thrifty_person_1/2, stay_with_me) computed
  // a deathKeepRatio no death code ever read — they did nothing. Remove the
  // rows and refund the perk point so a taken-but-dead perk is not a loss.
  const refundDeadPerk = db.prepare(
    `UPDATE characters SET perk_points = perk_points + 1
     WHERE id IN (SELECT character_id FROM character_perks WHERE perk_id = ?)`,
  );
  const deleteDeadPerk = db.prepare('DELETE FROM character_perks WHERE perk_id = ?');
  for (const deadPerk of ['thrifty_person_1', 'thrifty_person_2', 'stay_with_me']) {
    refundDeadPerk.run(deadPerk);
    deleteDeadPerk.run(deadPerk);
  }
  return db;
}
