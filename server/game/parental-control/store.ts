import type Database from 'better-sqlite3';
import { randomUUID, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { generateChallenge, verifyChallengeAnswer, type ChallengePayload, type GameType } from './generate';
import { difficultySpec, parseDifficulty, type DifficultyKey } from './difficulty';

export interface ParentalSettings {
  enabled: boolean;
  difficulty: DifficultyKey;
}

// v1.74: PIN format — 4 to 8 digits, so a child cannot trivially guess it and
// a parent can still type it comfortably.
export function isValidPinFormat(pin: unknown): pin is string {
  return typeof pin === 'string' && /^[0-9]{4,8}$/.test(pin);
}

function accountPinRow(
  db: Database.Database,
  accountId: number,
): { pc_pin_hash: string | null; pc_pin_salt: string | null } | undefined {
  return db
    .prepare('SELECT pc_pin_hash, pc_pin_salt FROM accounts WHERE id = ?')
    .get(accountId) as { pc_pin_hash: string | null; pc_pin_salt: string | null } | undefined;
}

export function hasAccountPin(db: Database.Database, accountId: number): boolean {
  const row = accountPinRow(db, accountId);
  return Boolean(row?.pc_pin_hash && row?.pc_pin_salt);
}

function hashPin(pin: string, salt: string): string {
  return scryptSync(pin, salt, 32).toString('hex');
}

export function setAccountPin(db: Database.Database, accountId: number, pin: string): void {
  if (!isValidPinFormat(pin)) throw new Error('invalid_pin');
  const salt = randomBytes(16).toString('hex');
  db.prepare('UPDATE accounts SET pc_pin_hash = ?, pc_pin_salt = ? WHERE id = ?').run(
    hashPin(pin, salt),
    salt,
    accountId,
  );
}

export function verifyAccountPin(db: Database.Database, accountId: number, pin: unknown): boolean {
  const row = accountPinRow(db, accountId);
  if (!row?.pc_pin_hash || !row?.pc_pin_salt) return false;
  if (typeof pin !== 'string') return false;
  const expected = Buffer.from(row.pc_pin_hash, 'hex');
  const actual = Buffer.from(hashPin(pin, row.pc_pin_salt), 'hex');
  const ok = expected.length === actual.length && timingSafeEqual(expected, actual);
  if (ok) resetPinAttempts(accountId);
  return ok;
}

// Failed PIN attempts are limited per account so the settings cannot be
// brute-forced from a child's device. Kept in memory: a server restart clears
// the counter, which is acceptable for a local family server.
const PIN_MAX_ATTEMPTS = 8;
const PIN_ATTEMPT_WINDOW_MS = 10 * 60 * 1000;
const pinAttempts = new Map<number, { count: number; resetAt: number }>();

export function pinLockedFor(accountId: number, now = Date.now()): boolean {
  const entry = pinAttempts.get(accountId);
  if (!entry) return false;
  if (entry.resetAt <= now) {
    pinAttempts.delete(accountId);
    return false;
  }
  return entry.count >= PIN_MAX_ATTEMPTS;
}

export function recordPinFailure(accountId: number, now = Date.now()): void {
  const entry = pinAttempts.get(accountId);
  if (!entry || entry.resetAt <= now) {
    pinAttempts.set(accountId, { count: 1, resetAt: now + PIN_ATTEMPT_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

export function resetPinAttempts(accountId: number): void {
  pinAttempts.delete(accountId);
}

function accountSettings(db: Database.Database, accountId: number): ParentalSettings {
  const row = db
    .prepare('SELECT parental_control, difficulty_level FROM accounts WHERE id = ?')
    .get(accountId) as { parental_control: number; difficulty_level: string | null } | undefined;
  return {
    enabled: row?.parental_control === 1,
    difficulty: parseDifficulty(row?.difficulty_level),
  };
}

function characterSettings(db: Database.Database, characterId: number): ParentalSettings {
  const row = db
    .prepare('SELECT parental_control, difficulty_level FROM characters WHERE id = ?')
    .get(characterId) as { parental_control: number; difficulty_level: string | null } | undefined;
  return {
    enabled: row?.parental_control === 1,
    difficulty: parseDifficulty(row?.difficulty_level),
  };
}

export function getSettings(db: Database.Database, accountId: number | null, characterId: number | null): ParentalSettings {
  if (accountId) return accountSettings(db, accountId);
  if (characterId) return characterSettings(db, characterId);
  return { enabled: false, difficulty: '1_1' };
}

export function setSettings(
  db: Database.Database,
  accountId: number | null,
  characterId: number | null,
  patch: { enabled?: boolean; difficulty?: string },
): ParentalSettings {
  if (accountId) {
    if (patch.enabled !== undefined) {
      db.prepare('UPDATE accounts SET parental_control = ? WHERE id = ?').run(patch.enabled ? 1 : 0, accountId);
    }
    if (patch.difficulty !== undefined && difficultySpec(patch.difficulty).key === patch.difficulty) {
      db.prepare('UPDATE accounts SET difficulty_level = ? WHERE id = ?').run(patch.difficulty, accountId);
    }
    // Legacy copies on characters follow the account-wide setting so the
    // character payload and zero-account fallbacks stay consistent.
    if (patch.enabled !== undefined || patch.difficulty !== undefined) {
      const account = accountSettings(db, accountId);
      db.prepare('UPDATE characters SET parental_control = ?, difficulty_level = ? WHERE account_id = ?').run(
        account.enabled ? 1 : 0,
        account.difficulty,
        accountId,
      );
    }
    return accountSettings(db, accountId);
  }
  if (characterId) {
    if (patch.enabled !== undefined) {
      db.prepare('UPDATE characters SET parental_control = ? WHERE id = ?').run(patch.enabled ? 1 : 0, characterId);
    }
    if (patch.difficulty !== undefined) {
      db.prepare('UPDATE characters SET difficulty_level = ? WHERE id = ?').run(patch.difficulty, characterId);
    }
    return characterSettings(db, characterId);
  }
  return { enabled: false, difficulty: '1_1' };
}

export function recentSignatures(db: Database.Database, accountId: number, limit = 12): string[] {
  const rows = db
    .prepare('SELECT signature FROM parental_control_history WHERE account_id = ? ORDER BY id DESC LIMIT ?')
    .all(accountId, limit) as { signature: string }[];
  return rows.map((r) => r.signature);
}

/**
 * v1.80: how long an issued-but-unsolved task stays resumable. Reloading the
 * page used to destroy the overlay and with it the only copy of the task, so a
 * child could skip homework by pressing F5. The row already lives in
 * `parental_control_challenges` with `solved_at IS NULL`; this window only keeps
 * a task from yesterday from resurfacing.
 */
export const PC_RESUME_WINDOW_MS = 60 * 60 * 1000;

export interface PendingChallenge {
  token: string;
  gameType: GameType;
  difficulty: DifficultyKey;
  payload: ChallengePayload;
}

/** The newest task handed to this character that was never answered. */
export function findPendingChallenge(
  db: Database.Database,
  accountId: number,
  characterId: number,
  now = Date.now(),
): PendingChallenge | null {
  const row = db
    .prepare(
      `SELECT token, game_type, difficulty, payload_json, created_at
       FROM parental_control_challenges
       WHERE account_id = ? AND character_id = ? AND solved_at IS NULL
       ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    )
    .get(accountId, characterId) as
    | {
        token: string;
        game_type: string;
        difficulty: string;
        payload_json: string;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  const created = Date.parse(row.created_at);
  if (!Number.isFinite(created) || now - created > PC_RESUME_WINDOW_MS) return null;
  let payload: ChallengePayload;
  try {
    payload = JSON.parse(row.payload_json) as ChallengePayload;
  } catch {
    return null;
  }
  return {
    token: row.token,
    gameType: row.game_type as GameType,
    difficulty: parseDifficulty(row.difficulty),
    payload,
  };
}

/** An earned pass that no gated action has spent yet (single-use rows). */
export function findUnusedPass(
  db: Database.Database,
  accountId: number,
  characterId: number,
): string | null {
  const row = db
    .prepare(
      `SELECT token FROM parental_control_passes
       WHERE account_id = ? AND character_id = ? AND used_at IS NULL
       ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    )
    .get(accountId, characterId) as { token: string } | undefined;
  return row?.token ?? null;
}

export function issueChallenge(
  db: Database.Database,
  accountId: number,
  characterId: number,
  difficulty: DifficultyKey,
  gameType?: GameType,
  rng?: () => number,
): { token: string; gameType: GameType; difficulty: DifficultyKey; payload: ChallengePayload } {
  const recent = recentSignatures(db, accountId, 12);
  const challenge = generateChallenge({ difficulty, gameType, recentSignatures: recent, rng });
  const token = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO parental_control_challenges (token, account_id, character_id, difficulty, game_type, signature, payload_json, answer_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    token,
    accountId,
    characterId,
    challenge.difficulty,
    challenge.gameType,
    challenge.signature,
    JSON.stringify(challenge.payload),
    JSON.stringify(challenge.answer),
    now,
  );
  db.prepare(
    `INSERT INTO parental_control_history (account_id, game_type, signature, created_at) VALUES (?, ?, ?, ?)`,
  ).run(accountId, challenge.gameType, challenge.signature, now);
  return {
    token,
    gameType: challenge.gameType,
    difficulty: challenge.difficulty,
    payload: challenge.payload,
  };
}

export function verifyChallenge(
  db: Database.Database,
  accountId: number,
  characterId: number,
  token: string,
  answer: unknown,
): { ok: boolean; passToken?: string } {
  const row = db
    .prepare('SELECT * FROM parental_control_challenges WHERE token = ?')
    .get(token) as
    | { token: string; account_id: number; character_id: number; answer_json: string; solved_at: string | null }
    | undefined;
  if (!row || row.account_id !== accountId || row.character_id !== characterId) return { ok: false };
  if (row.solved_at) return { ok: false };
  let expected: unknown;
  try {
    expected = JSON.parse(row.answer_json);
  } catch {
    return { ok: false };
  }
  const ok = verifyChallengeAnswer(expected, answer);
  if (!ok) return { ok: false };
  const now = new Date().toISOString();
  db.prepare('UPDATE parental_control_challenges SET solved_at = ? WHERE token = ?').run(now, token);
  const passToken = randomUUID();
  db.prepare(
    `INSERT INTO parental_control_passes (token, account_id, character_id, challenge_token, created_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(passToken, accountId, characterId, token, now);
  return { ok: true, passToken };
}

export function isPassValid(db: Database.Database, accountId: number, characterId: number, passToken: string): boolean {
  const row = db
    .prepare('SELECT * FROM parental_control_passes WHERE token = ?')
    .get(passToken) as { account_id: number; character_id: number; used_at: string | null } | undefined;
  if (!row || row.account_id !== accountId || row.character_id !== characterId) return false;
  return row.used_at === null;
}

export function consumePass(db: Database.Database, passToken: string): void {
  db.prepare('UPDATE parental_control_passes SET used_at = ? WHERE token = ?').run(new Date().toISOString(), passToken);
}

export function passBelongsTo(db: Database.Database, passToken: string, accountId: number, characterId: number): boolean {
  return isPassValid(db, accountId, characterId, passToken);
}