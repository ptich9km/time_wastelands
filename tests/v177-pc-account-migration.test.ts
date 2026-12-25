import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { openDb } from '../server/db/index';

// v1.x moved the parental-control flag from characters to accounts. openDb
// copies any per-character setting into the owning account once, guarded by the
// `pc_account_migrated` meta flag. These cases pin that the copy pass runs
// AFTER both the accounts and characters columns are migrated, so an old save
// that has neither column no longer crashes openDb (the column it reads was not
// yet created).

const ACCOUNT_COLS = ['parental_control', 'difficulty_level', 'pc_pin_hash', 'pc_pin_salt'];
const CHAR_COLS = ['parental_control', 'difficulty_level'];

function freshSchemaDb(): string {
  const tmp = path.join('.tools', `pc_migration_${process.pid}_${Math.random().toString(36).slice(2)}.db`);
  const schema = fs.readFileSync(path.join('server', 'db', 'schema.sql'), 'utf8');
  const db = new Database(tmp);
  db.exec(schema);
  db.close();
  return tmp;
}

function removeColumn(tmp: string, table: string, column: string): void {
  const db = new Database(tmp);
  const cols = (db.prepare(`PRAGMA table_info('${table}')`).all() as { name: string }[]).map(
    (c) => c.name,
  );
  if (cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
  }
  db.close();
}

function cleanup(tmp: string): void {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(tmp + suffix);
    } catch {
      /* ignore */
    }
  }
}

describe('v1.x parental-control account migration', () => {
  it('openDb succeeds when an old save lacks every parental column', () => {
    const tmp = freshSchemaDb();
    try {
      const db0 = new Database(tmp);
      db0.exec("INSERT INTO accounts (login,password_hash,salt) VALUES ('olduser','x','y')");
      const acc = db0.prepare('SELECT id FROM accounts').get() as { id: number };
      db0.exec(
        `INSERT INTO characters (account_id,name,level,hp_current,hp_max,ap_max,location_id)
         VALUES (${acc.id},'OldChar',5,50,50,15,'zarya')`,
      );
      db0.exec("DELETE FROM meta WHERE key = 'pc_account_migrated'");
      db0.close();
      for (const c of ACCOUNT_COLS) removeColumn(tmp, 'accounts', c);
      for (const c of CHAR_COLS) removeColumn(tmp, 'characters', c);

      const db = openDb(tmp);
      const accCols = new Set(
        (db.prepare("PRAGMA table_info('accounts')").all() as { name: string }[]).map((c) => c.name),
      );
      const charCols = new Set(
        (db.prepare("PRAGMA table_info('characters')").all() as { name: string }[]).map((c) => c.name),
      );
      for (const c of ACCOUNT_COLS) expect(accCols.has(c)).toBe(true);
      for (const c of CHAR_COLS) expect(charCols.has(c)).toBe(true);
      const flag = db
        .prepare("SELECT value FROM meta WHERE key = 'pc_account_migrated'")
        .get() as { value: string } | undefined;
      expect(flag?.value).toBe('1');
      db.close();
    } finally {
      cleanup(tmp);
    }
  });

  it('copies a legacy per-character setting into the owning account', () => {
    const tmp = freshSchemaDb();
    try {
      const db0 = new Database(tmp);
      db0.exec("INSERT INTO accounts (login,password_hash,salt) VALUES ('pcuser','x','y')");
      const acc = db0.prepare('SELECT id FROM accounts').get() as { id: number };
      db0.exec(
        `INSERT INTO characters (account_id,name,level,hp_current,hp_max,ap_max,location_id,parental_control,difficulty_level)
         VALUES (${acc.id},'KidChar',3,40,40,15,'zarya',1,'2_1')`,
      );
      db0.exec("DELETE FROM meta WHERE key = 'pc_account_migrated'");
      db0.close();

      const db = openDb(tmp);
      const row = db
        .prepare('SELECT parental_control, difficulty_level FROM accounts WHERE login = ?')
        .get('pcuser') as { parental_control: number; difficulty_level: string };
      expect(row.parental_control).toBe(1);
      expect(row.difficulty_level).toBe('2_1');
      db.close();
    } finally {
      cleanup(tmp);
    }
  });
});
