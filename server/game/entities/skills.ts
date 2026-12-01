// v0.2-B3/B4: unified skills (stage 9 weapon skills + armor + medicine).
// Every skill grows by +1 value per 10 uses (0..100); the counter `uses`
// persists the progress towards the next point.

import type Database from 'better-sqlite3';
import { activeCharacterId } from '../../db/context';

export const WEAPON_CATEGORIES = [
  'light', 'medium', 'heavy', 'sniper', 'melee', 'flare', 'energy',
] as const;
export type WeaponCategory = (typeof WEAPON_CATEGORIES)[number];

export const SKILL_TYPES = [
  'weapon_light',
  'weapon_medium',
  'weapon_heavy',
  'weapon_sniper',
  'weapon_melee',
  'armor',
  'medicine',
] as const;
export type SkillType = (typeof SKILL_TYPES)[number];

export interface SkillRow {
  skillType: SkillType;
  value: number;
  uses: number;
}

const MAX_VALUE = 100;

// Maps a weapon category to its skill type. Flare guns train the light-weapon
// skill and energy weapons the heavy-weapon skill; the DB keeps its original
// seven skill rows so old saves do not need a migration.
export function getWeaponSkillType(weaponCategory: WeaponCategory): SkillType {
  if (weaponCategory === 'flare') return 'weapon_light';
  if (weaponCategory === 'energy') return 'weapon_heavy';
  return `weapon_${weaponCategory}` as SkillType;
}

// Skill value (0..100); 0 when the row does not exist yet.
export function getSkill(db: Database.Database, skillType: SkillType): number {
  const row = db
    .prepare('SELECT value FROM skills WHERE character_id = ? AND skill_type = ?')
    .get(activeCharacterId(db), skillType) as { value: number } | undefined;
  return row?.value ?? 0;
}

export function getSkillUses(db: Database.Database, skillType: SkillType): number {
  const row = db
    .prepare('SELECT uses FROM skills WHERE character_id = ? AND skill_type = ?')
    .get(activeCharacterId(db), skillType) as { uses: number } | undefined;
  return row?.uses ?? 0;
}

// All 7 skills in display order; missing rows read as 0/0 (lazy defaults for
// characters created before v0.2-B3).
export function getAllSkills(db: Database.Database): SkillRow[] {
  const rows = db
    .prepare('SELECT skill_type, value, uses FROM skills WHERE character_id = ?')
    .all(activeCharacterId(db)) as { skill_type: SkillType; value: number; uses: number }[];
  const byType = new Map(rows.map((r) => [r.skill_type, r]));
  return SKILL_TYPES.map((skillType) => {
    const row = byType.get(skillType);
    return { skillType, value: row?.value ?? 0, uses: row?.uses ?? 0 };
  });
}

// One use: uses += 1; every `usesPerLevel` uses → value += 1 (clamped to 100)
// and the counter resets. Returns the new row value.
export function incrementSkill(
  db: Database.Database,
  skillType: SkillType,
  usesPerLevel = 10,
): { value: number; uses: number } {
  return db.transaction(() => {
    const characterId = activeCharacterId(db);
    const row = db
      .prepare('SELECT value, uses FROM skills WHERE character_id = ? AND skill_type = ?')
      .get(characterId, skillType) as { value: number; uses: number } | undefined;
    let value = row?.value ?? 0;
    let uses = (row?.uses ?? 0) + 1;
    if (uses >= usesPerLevel) {
      uses = 0;
      value = Math.min(MAX_VALUE, value + 1);
    }
    db.prepare(
      `INSERT INTO skills (character_id, skill_type, value, uses)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (character_id, skill_type)
       DO UPDATE SET value = excluded.value, uses = excluded.uses`,
    ).run(characterId, skillType, value, uses);
    return { value, uses };
  })();
}

// Bonus "level" of a skill: 0..10 (one point per 10 skill value).
export function getSkillBonus(skillValue: number): number {
  return Math.floor(skillValue / 10);
}

// Flat bonus derived from a skill: level × perLevel (armor points, HP, ...).
export function getSkillFlatBonus(
  db: Database.Database,
  skillType: SkillType,
  bonusPerLevel: number,
): number {
  return getSkillBonus(getSkill(db, skillType)) * bonusPerLevel;
}

// Called on character creation: 7 rows (5 weapon skills + armor + medicine).
export function initSkills(db: Database.Database): void {
  const characterId = activeCharacterId(db);
  const insert = db.prepare(
    'INSERT OR IGNORE INTO skills (character_id, skill_type, value, uses) VALUES (?, ?, 0, 0)',
  );
  for (const skillType of SKILL_TYPES) {
    insert.run(characterId, skillType);
  }
}
