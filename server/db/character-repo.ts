// Character repository. Prepared statements; "end" is always in double quotes.

import type Database from 'better-sqlite3';
import { activeCharacterId } from './context';

export interface CharacterRow {
  id: number;
  account_id: number | null;
  name: string;
  level: number;
  xp: number;
  str: number;
  agi: number;
  int: number;
  end: number;
  per: number;
  intel: number;
  hp_current: number;
  hp_max: number;
  ap_max: number;
  money: number;
  location_id: string;
  faction_id: string | null;
  gender: string;
  portrait: string;
  has_custom_portrait: number;
  perk_points: number;
  stat_points: number;
  profession: string | null;
  psi_current: number;
  psi_awakened: number;
  last_rest_at: string | null;
  last_regen_at: string | null;
  outlaw_until: string | null;
  parental_control: number;
  difficulty_level: string | null;
  created_at: string;
  updated_at: string;
}

const SELECT_SQL = `
  SELECT id, account_id, name, level, xp, str, agi, int, "end", per, intel,
         hp_current, hp_max, ap_max, money, location_id, faction_id, gender, portrait,
         EXISTS (SELECT 1 FROM character_portraits cp WHERE cp.character_id = characters.id)
           AS has_custom_portrait,
         perk_points, stat_points, profession, psi_current, psi_awakened, last_rest_at, last_regen_at,
         outlaw_until, parental_control, difficulty_level, created_at, updated_at
  FROM characters WHERE id = ?
`;

/**
 * The character for the current request. Without an explicit id the request
 * context (or, outside a request, the oldest character) decides.
 */
export function getCharacter(
  db: Database.Database,
  characterId?: number,
): CharacterRow | null {
  const id = characterId ?? activeCharacterId(db);
  if (!id) return null;
  const row = db.prepare(SELECT_SQL).get(id) as CharacterRow | undefined;
  return row ?? null;
}

export interface CharacterSummary {
  id: number;
  name: string;
  level: number;
  hp_current: number;
  hp_max: number;
  money: number;
  location_id: string;
  faction_id: string | null;
  gender: string;
  portrait: string;
  has_custom_portrait: number;
  created_at: string;
}

const SUMMARY_SQL = `
  SELECT id, name, level, hp_current, hp_max, money, location_id, faction_id, gender, portrait,
         EXISTS (SELECT 1 FROM character_portraits cp WHERE cp.character_id = characters.id)
           AS has_custom_portrait,
         created_at
  FROM characters
`;

export function listCharacters(db: Database.Database, accountId: number | null): CharacterSummary[] {
  if (accountId === null) {
    return (db.prepare(`${SUMMARY_SQL} WHERE account_id IS NULL ORDER BY id`).all() as CharacterSummary[]);
  }
  return (db
    .prepare(`${SUMMARY_SQL} WHERE account_id = ? ORDER BY id`)
    .all(accountId) as CharacterSummary[]);
}

export function countCharacters(db: Database.Database, accountId: number | null): number {
  const row = (accountId === null
    ? db.prepare('SELECT COUNT(*) AS c FROM characters WHERE account_id IS NULL').get()
    : db.prepare('SELECT COUNT(*) AS c FROM characters WHERE account_id = ?').get(accountId)) as {
    c: number;
  };
  return row.c;
}

export interface InsertCharacterInput {
  name: string;
  str: number;
  agi: number;
  int: number;
  end: number;
  per: number;
  intel: number;
  hp_current: number;
  hp_max: number;
  ap_max: number;
  money: number;
  location_id: string;
  faction_id?: string | null;
  gender: string;
  portrait: string;
}

export function insertCharacter(
  db: Database.Database,
  c: InsertCharacterInput,
  accountId: number | null,
): CharacterRow {
  // v1.74: every new character inherits the account-wide parental control
  // setting and difficulty, so a gated account gates all of its characters.
  let inherited: { parental_control: number; difficulty_level: string | null } = {
    parental_control: 0,
    difficulty_level: null,
  };
  if (accountId) {
    const row = db
      .prepare('SELECT parental_control, difficulty_level FROM accounts WHERE id = ?')
      .get(accountId) as { parental_control: number; difficulty_level: string | null } | undefined;
    if (row) {
      inherited = { parental_control: row.parental_control, difficulty_level: row.difficulty_level };
    }
  }
  const res = db
    .prepare(
      `INSERT INTO characters
         (account_id, name, str, agi, int, "end", per, intel,
          hp_current, hp_max, ap_max, money, location_id, gender, portrait,
          parental_control, difficulty_level)
       VALUES
         (@account_id, @name, @str, @agi, @int, @end, @per, @intel,
          @hp_current, @hp_max, @ap_max, @money, @location_id, @gender, @portrait,
          @parental_control, @difficulty_level)`,
    )
    .run({ ...c, end: c.end, account_id: accountId, ...inherited });
  return getCharacter(db, Number(res.lastInsertRowid))!;
}

export function updateCharacter(
  db: Database.Database,
  c: Partial<Omit<CharacterRow, 'id' | 'account_id' | 'created_at' | 'updated_at'>> & {
    id: number;
  },
): CharacterRow {
  const fields: Record<string, string> = {
    name: 'name', level: 'level', xp: 'xp', str: 'str', agi: 'agi',
    int: 'int', end: '"end"', per: 'per', intel: 'intel',
    hp_current: 'hp_current', hp_max: 'hp_max', ap_max: 'ap_max',
    money: 'money', location_id: 'location_id', portrait: 'portrait', perk_points: 'perk_points',
    stat_points: 'stat_points',
    faction_id: 'faction_id',
    profession: 'profession', psi_current: 'psi_current', psi_awakened: 'psi_awakened', last_rest_at: 'last_rest_at',
    last_regen_at: 'last_regen_at',
    outlaw_until: 'outlaw_until',
    parental_control: 'parental_control',
    difficulty_level: 'difficulty_level',
  };
  const sets: string[] = [];
  const params: Record<string, unknown> = { id: c.id };
  for (const [key, col] of Object.entries(fields)) {
    if (key in c) {
      sets.push(`${col} = @${key}`);
      params[key] = (c as Record<string, unknown>)[key];
    }
  }
  if (sets.length === 0) return getCharacter(db, c.id)!;
  sets.push(`updated_at = datetime('now')`);
  db.prepare(`UPDATE characters SET ${sets.join(', ')} WHERE id = @id`).run(params);
  return getCharacter(db, c.id)!;
}

// Character-scoped tables. Deletion is explicit because foreign keys are off
// on existing databases (the legacy schema could not enable them safely).
const CHILD_TABLES = [
  'inventory',
  'character_portraits',
  'skills',
  'character_perks',
  'character_quests',
  'dungeon_runs',
  'recipes_known',
  'craft_jobs',
  'bank_items',
  'character_contracts',
  'mission_runs',
  'character_missions',
  'character_mission_tokens',
  'character_reputation',
  'character_faction_contracts',
  'character_guild_memberships',
  'character_profession_rank',
  'location_actors',
  // v0.51: location_pois has character_id but no foreign key, so the cascade
  // never covered it. It is the only table where the manual list matters.
  'location_pois',
  'character_buffs',
  'character_home_city',
  'character_city_contribution',
  'character_city_history',
  'agent_bounties',
] as const;

/** Deletes the character and every row scoped to it, in one transaction. */
export function deleteCharacter(db: Database.Database, characterId: number): boolean {
  const exists = db.prepare('SELECT 1 AS f FROM characters WHERE id = ?').get(characterId);
  if (!exists) return false;
  const run = db.transaction(() => {
    db.prepare(
      'DELETE FROM battle_log WHERE battle_id IN (SELECT id FROM battle_sessions WHERE character_id = ?)',
    ).run(characterId);
    db.prepare('DELETE FROM battle_sessions WHERE character_id = ?').run(characterId);
    for (const table of CHILD_TABLES) {
      db.prepare(`DELETE FROM ${table} WHERE character_id = ?`).run(characterId);
    }
    db.prepare('DELETE FROM characters WHERE id = ?').run(characterId);
  });
  run();
  return true;
}
