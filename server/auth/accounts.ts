// v0.4: accounts and sessions. Passwords are scrypt-hashed with a per-account
// salt; the session token is a 32-byte random hex string stored in a cookie.

import crypto from 'node:crypto';
import type Database from 'better-sqlite3';

export const LOGIN_RE = /^[A-Za-z0-9_.-]{3,20}$/;
export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 72;
export const SESSION_COOKIE = 'tw_sid';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface Account {
  id: number;
  login: string;
  created_at: string;
  last_login_at: string | null;
  banned: boolean;
}

interface AccountRow {
  id: number;
  login: string;
  created_at: string;
  last_login_at: string | null;
  password_hash: string;
  salt: string;
}

export type RegisterError = 'invalid_login' | 'invalid_password' | 'login_taken';
export type RegisterResult = { ok: true; account: Account } | { ok: false; error: RegisterError };

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
}

export function countAccounts(db: Database.Database): number {
  return (db.prepare('SELECT COUNT(*) AS c FROM accounts').get() as { c: number }).c;
}

/**
 * Registers an account. The very first account adopts orphan characters
 * (account_id IS NULL) so a save created before v0.4 is not lost.
 */
export function registerAccount(
  db: Database.Database,
  login: unknown,
  password: unknown,
): RegisterResult {
  const name = typeof login === 'string' ? login.trim() : '';
  const pass = typeof password === 'string' ? password : '';
  if (!LOGIN_RE.test(name)) return { ok: false, error: 'invalid_login' };
  if (pass.length < PASSWORD_MIN || pass.length > PASSWORD_MAX) {
    return { ok: false, error: 'invalid_password' };
  }
  const existing = db
    .prepare('SELECT 1 AS f FROM accounts WHERE login = ?')
    .get(name);
  if (existing) return { ok: false, error: 'login_taken' };

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(pass, salt);
  const firstAccount = countAccounts(db) === 0;
  const run = db.transaction(() => {
    const res = db
      .prepare('INSERT INTO accounts (login, password_hash, salt) VALUES (?, ?, ?)')
      .run(name, hash, salt);
    if (firstAccount) {
      db.prepare('UPDATE characters SET account_id = ? WHERE account_id IS NULL').run(
        Number(res.lastInsertRowid),
      );
    }
    return Number(res.lastInsertRowid);
  });
  const id = run();
  const account = getAccountById(db, id);
  if (!account) return { ok: false, error: 'login_taken' };
  return { ok: true, account };
}

export function getAccountById(db: Database.Database, id: number): Account | null {
  const row = db
    .prepare('SELECT id, login, created_at, last_login_at, banned FROM accounts WHERE id = ?')
    .get(id) as
    | {
        id: number;
        login: string;
        created_at: string;
        last_login_at: string | null;
        banned: number;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    login: row.login,
    created_at: row.created_at,
    last_login_at: row.last_login_at,
    banned: Boolean(row.banned),
  };
}

/** Returns the account on a matching login/password pair, null otherwise. */
export function verifyCredentials(
  db: Database.Database,
  login: unknown,
  password: unknown,
): Account | 'banned' | null {
  const name = typeof login === 'string' ? login.trim() : '';
  const pass = typeof password === 'string' ? password : '';
  if (!name || !pass) return null;
  const row = db
    .prepare(
      'SELECT id, login, password_hash, salt, created_at, last_login_at, banned FROM accounts WHERE login = ?',
    )
    .get(name) as (AccountRow & { banned: number }) | undefined;
  if (!row) return null;
  const hash = hashPassword(pass, row.salt);
  if (!safeEqualHex(hash, row.password_hash)) return null;
  if (row.banned) return 'banned';
  db.prepare("UPDATE accounts SET last_login_at = datetime('now') WHERE id = ?").run(row.id);
  return {
    id: row.id,
    login: row.login,
    created_at: row.created_at,
    last_login_at: row.last_login_at,
    banned: false,
  };
}

export interface AdminAccountRow {
  id: number;
  login: string;
  created_at: string;
  last_login_at: string | null;
  banned: boolean;
  characters: number;
  sessions: number;
}

/** Console-only account listing with character/session counters. */
export function listAccountsAdmin(db: Database.Database): AdminAccountRow[] {
  const rows = db
    .prepare(
      `SELECT a.id, a.login, a.created_at, a.last_login_at, a.banned,
              (SELECT COUNT(*) FROM characters c WHERE c.account_id = a.id) AS characters,
              (SELECT COUNT(*) FROM sessions s WHERE s.account_id = a.id) AS sessions
       FROM accounts a ORDER BY a.id`,
    )
    .all() as Array<{
    id: number;
    login: string;
    created_at: string;
    last_login_at: string | null;
    banned: number;
    characters: number;
    sessions: number;
  }>;
  return rows.map((row) => ({ ...row, banned: Boolean(row.banned) }));
}

export type AccountAdminError = 'not_found' | 'invalid_password';

/** Console command: set a new password and invalidate all sessions. */
export function setAccountPassword(
  db: Database.Database,
  login: unknown,
  password: unknown,
): AccountAdminError | 'ok' {
  const name = typeof login === 'string' ? login.trim() : '';
  const pass = typeof password === 'string' ? password : '';
  if (pass.length < PASSWORD_MIN || pass.length > PASSWORD_MAX) return 'invalid_password';
  const row = db.prepare('SELECT id FROM accounts WHERE login = ?').get(name) as
    | { id: number }
    | undefined;
  if (!row) return 'not_found';
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(pass, salt);
  db.transaction(() => {
    db.prepare('UPDATE accounts SET password_hash = ?, salt = ? WHERE id = ?').run(
      hash,
      salt,
      row.id,
    );
    db.prepare('DELETE FROM sessions WHERE account_id = ?').run(row.id);
  })();
  return 'ok';
}

/** Console command: ban/unban an account; banning closes all sessions. */
export function setAccountBanned(
  db: Database.Database,
  login: unknown,
  banned: boolean,
): boolean {
  const name = typeof login === 'string' ? login.trim() : '';
  const row = db.prepare('SELECT id FROM accounts WHERE login = ?').get(name) as
    | { id: number }
    | undefined;
  if (!row) return false;
  db.transaction(() => {
    db.prepare('UPDATE accounts SET banned = ? WHERE id = ?').run(banned ? 1 : 0, row.id);
    if (banned) db.prepare('DELETE FROM sessions WHERE account_id = ?').run(row.id);
  })();
  return true;
}

/** Console command: kick all sessions of one account. */
export function clearAccountSessions(db: Database.Database, login: unknown): number | null {
  const name = typeof login === 'string' ? login.trim() : '';
  const row = db.prepare('SELECT id FROM accounts WHERE login = ?').get(name) as
    | { id: number }
    | undefined;
  if (!row) return null;
  return db.prepare('DELETE FROM sessions WHERE account_id = ?').run(row.id).changes;
}

export interface SessionInfo {
  account: Account;
  characterId: number | null;
}

export function createSession(db: Database.Database, accountId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  const cutoff = new Date(Date.now() - SESSION_TTL_MS).toISOString();
  db.prepare('DELETE FROM sessions WHERE last_seen_at < ?').run(cutoff);
  db.prepare('INSERT INTO sessions (token, account_id) VALUES (?, ?)').run(token, accountId);
  return token;
}

export function getSession(db: Database.Database, token: string | null): SessionInfo | null {
  if (!token) return null;
  const row = db
    .prepare('SELECT account_id, character_id FROM sessions WHERE token = ?')
    .get(token) as { account_id: number; character_id: number | null } | undefined;
  if (!row) return null;
  const account = getAccountById(db, row.account_id);
  if (!account || account.banned) return null;
  db.prepare("UPDATE sessions SET last_seen_at = datetime('now') WHERE token = ?").run(token);
  return { account, characterId: row.character_id };
}

export function deleteSession(db: Database.Database, token: string | null): void {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function setSessionCharacter(
  db: Database.Database,
  token: string,
  characterId: number | null,
): void {
  db.prepare('UPDATE sessions SET character_id = ? WHERE token = ?').run(characterId, token);
}

/** Parses a Cookie header into a plain object (no dependency on @fastify/cookie). */
export function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

export function sessionCookie(token: string, secure = false): string {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const secureFlag = secure ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureFlag}`;
}

export function clearedSessionCookie(secure = false): string {
  const secureFlag = secure ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`;
}
