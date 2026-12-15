// v0.44: local server administration. Backups and wipes are plain SQLite
// operations so the stdin console, scripts and tests share one implementation.

import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export const DEFAULT_BACKUP_DIR = path.resolve(
  process.env.BACKUP_DIR ?? 'backups',
);

/** Tables a characters-only backup keeps, besides anything with character_id. */
const CHARACTER_ROOT_TABLES = [
  'accounts',
  'sessions',
  'meta',
  'characters',
  'character_portraits',
];

/** Hard economy wipe: goods, money sinks and the simulated world. */
export const ECONOMY_TABLES = [
  'inventory',
  'bank_items',
  'craft_jobs',
  'character_contracts',
  'character_faction_contracts',
  'character_front_tokens',
  'battle_sessions',
  'battle_log',
  'dungeon_runs',
  'mission_runs',
  'shop_state',
  'shop_lots',
  'shop_buy_orders',
  'shop_offers',
  'caravans',
  'world_agents',
  'agent_items',
  'location_actors',
  'world_state',
  'blockade_intel',
  'world_feed',
  'world_activities',
  'location_pois',
  'mine_bosses',
  'faction_strategy',
  'location_strategy',
  'faction_relations',
  'character_home_city',
  'character_city_contribution',
  'character_city_history',
  'city_prosperity',
  'city_history',
];

/**
 * Hard economy wipe removes every item from characters that already turned in
 * the tutorial quest. Without their wake_up reward they would have no weapon
 * and no money to buy one, while the Arena requires an equipped weapon. Grant
 * the same basic kit again so those characters can re-enter the economy.
 */
export const ECONOMY_RECOVERY_KIT: Array<{
  itemId: string;
  qty: number;
  slot: string | null;
}> = [
  { itemId: 'rusty_pipe', qty: 1, slot: 'weapon' },
  { itemId: 'leather_jacket', qty: 1, slot: 'jacket' },
  { itemId: 'duffel_bag', qty: 1, slot: 'backpack' },
  { itemId: 'bandage', qty: 3, slot: null },
];

const ECONOMY_META_LIKES = [
  'shop_offer_last:%',
  'shop_offers_tick:%',
  'resource_dry:%',
  'poi_at:%',
  'actors_seed:%',
  'arena_last_start_at:%',
  'actor_gear_req_v044:%',
  'last_beggar_at:%',
  'agent_ambush:%',
  'city_prosperity_tick:%',
  'city_shop_depleted:%',
  'city_report:%',
];

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function quote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function ident(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function tableNames(db: Database.Database): string[] {
  return (
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as Array<{ name: string }>
  ).map((row) => row.name);
}

function hasColumn(db: Database.Database, table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${ident(table)})`).all() as Array<{
    name: string;
  }>;
  return rows.some((row) => row.name === column);
}

function characterTables(db: Database.Database): string[] {
  const keep = new Set(CHARACTER_ROOT_TABLES);
  for (const table of tableNames(db)) {
    if (hasColumn(db, table, 'character_id')) keep.add(table);
  }
  return [...keep];
}

export function ensureBackupDir(dir: string = DEFAULT_BACKUP_DIR): string {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Safe online snapshot of the whole database (WAL included). */
export function backupFull(
  db: Database.Database,
  dir: string = DEFAULT_BACKUP_DIR,
): string {
  ensureBackupDir(dir);
  const file = path.join(dir, `full-${stamp()}.db`);
  db.exec(`VACUUM INTO ${quote(file)}`);
  return file;
}

/** Snapshot containing accounts, characters and their progression/inventory. */
export function backupCharacters(
  db: Database.Database,
  dir: string = DEFAULT_BACKUP_DIR,
): string {
  ensureBackupDir(dir);
  const file = path.join(dir, `chars-${stamp()}.db`);
  db.exec(`VACUUM INTO ${quote(file)}`);

  const copy = new Database(file);
  try {
    const keep = new Set(characterTables(db));
    for (const table of tableNames(copy)) {
      if (!keep.has(table)) copy.exec(`DELETE FROM ${ident(table)}`);
    }
    copy.exec('VACUUM');
  } finally {
    copy.close();
  }
  return file;
}

function checkpoint(db: Database.Database): void {
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    // In-memory databases have no WAL file; the checkpoint is best effort.
  }
}

/** Full wipe: accounts survive, every character and world row is removed. */
export function wipeFull(db: Database.Database): void {
  db.pragma('foreign_keys = OFF');
  const run = db.transaction(() => {
    const protectedTables = new Set(['accounts']);
    for (const table of tableNames(db)) {
      if (protectedTables.has(table)) continue;
      db.exec(`DELETE FROM ${ident(table)}`);
    }
  });
  run();
  checkpoint(db);
}

/**
 * Hard economy wipe: accounts and character progression survive, but money,
 * goods, banks, contracts, run state, shops, bots and the world chronicle
 * start over. All sessions are terminated.
 */
export function wipeEconomy(db: Database.Database): void {
  db.pragma('foreign_keys = OFF');
  const run = db.transaction(() => {
    db.exec('DELETE FROM sessions');
    for (const table of ECONOMY_TABLES) {
      db.exec(`DELETE FROM ${ident(table)}`);
    }
    db.exec(
      'UPDATE characters SET money = 0, hp_current = MIN(hp_current, hp_max)',
    );
    // Characters who already claimed wake_up cannot repeat it; give them the
    // basic recovery kit (weapon + jacket + backpack + bandages) so a wipe
    // cannot leave them unable to fight or earn money. Characters who have
    // not turned it in still earn the kit through the tutorial quest.
    const stranded = db
      .prepare(
        `SELECT c.id FROM characters c
         WHERE EXISTS (
           SELECT 1 FROM character_quests q
           WHERE q.character_id = c.id
             AND q.quest_id = 'wake_up'
             AND q.status = 'turned_in'
         )`,
      )
      .all() as Array<{ id: number }>;
    const insertItem = db.prepare(
      `INSERT INTO inventory (character_id, item_id, qty, equipped_slot)
       VALUES (?, ?, ?, ?)`,
    );
    for (const row of stranded) {
      for (const entry of ECONOMY_RECOVERY_KIT) {
        insertItem.run(row.id, entry.itemId, entry.qty, entry.slot);
      }
    }
    for (const like of ECONOMY_META_LIKES) {
      db.prepare('DELETE FROM meta WHERE key LIKE ?').run(like);
    }
    db.prepare(
      "DELETE FROM meta WHERE key IN ('world_agents_tick_at', 'mine_boss_last_spawn_at', 'strategy_tick_at', 'neutral_garrison_v049_migrated')",
    ).run();
  });
  run();
  checkpoint(db);
}

/**
 * Restore accounts/characters from a `backupCharacters` file. World and shop
 * tables are left untouched; all sessions are terminated so clients log in
 * again against the restored accounts.
 */
export function restoreCharacters(
  db: Database.Database,
  backupPath: string,
): void {
  if (!fs.existsSync(backupPath)) {
    throw new Error(`backup not found: ${backupPath}`);
  }
  db.pragma('foreign_keys = OFF');
  db.prepare('ATTACH DATABASE ? AS restore').run(backupPath);
  try {
    const restoreTables = new Set(tableNames(db));
    const hasRestore = (table: string): boolean => {
      const row = db
        .prepare(
          "SELECT name FROM restore.sqlite_master WHERE type = 'table' AND name = ?",
        )
        .get(table) as { name: string } | undefined;
      return Boolean(row);
    };
    const tables = characterTables(db).filter(
      (table) => restoreTables.has(table) && hasRestore(table),
    );
    if (!hasRestore('accounts') || !hasRestore('characters')) {
      throw new Error('backup does not contain accounts/characters');
    }
    const copyTables = [
      ...new Set([
        'accounts',
        'characters',
        ...tables.filter(
          (table) => table !== 'sessions' && table !== 'meta',
        ),
      ]),
    ];
    const run = db.transaction(() => {
      db.exec('DELETE FROM sessions');
      for (const table of tables) {
        if (table === 'accounts' || table === 'sessions' || table === 'meta') {
          continue;
        }
        db.exec(`DELETE FROM main.${ident(table)}`);
      }
      db.exec('DELETE FROM main.accounts');
      for (const table of copyTables) {
        if (!hasRestore(table)) continue;
        db.exec(
          `INSERT INTO main.${ident(table)} SELECT * FROM restore.${ident(table)}`,
        );
      }
    });
    run();
  } finally {
    db.exec('DETACH DATABASE restore');
  }
  checkpoint(db);
}

export function save(db: Database.Database): void {
  db.pragma('wal_checkpoint(PASSIVE)');
}
