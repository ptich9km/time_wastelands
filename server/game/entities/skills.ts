// v0.2-B3/B4: unified skills (stage 9 weapon skills + armor + medicine).
// v0.5-fix: TZ/Reborn scale. A skill is an absolute point pool (ЕН) whose cap
// is `level × pointsPerLevel`: level 1 → 10, level 10 → 100. Only the share of
// the cap matters, so levelling up raises the cap and the sheet percentage
// drops until the skill is trained again (same as TimeZero).
//
// Growth follows a WoW-like curve: the first points cost one or two uses, the
// last points near the cap cost dozens (`1 + floor(value / curveDivisor)`), so
// maxing a weapon skill at the endgame means really committing to that weapon.

import type Database from 'better-sqlite3';
import { activeCharacterId } from '../../db/context';
import type { SkillConfig } from '../../schemas/battle_config';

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
  'cooking',
] as const;
export type SkillType = (typeof SKILL_TYPES)[number];

export interface SkillRow {
  skillType: SkillType;
  value: number;
  uses: number;
}

// v0.5-fix: display shape for the character sheet. The client must not hardcode
// battle.json numbers, so the server resolves the cap, the percentage of it,
// the uses needed for the next point and the actual effect.
export interface SkillView extends SkillRow {
  cap: number;
  percent: number;
  need: number;
  maxed: boolean;
  bonus: number;
  // Weapon rows only: extra max damage share (0..maxDamageBonus).
  damageBonus?: number;
}

// Maps a weapon category to its skill type. Flare guns train the light-weapon
// skill and energy weapons the heavy-weapon skill; the DB keeps its original
// seven skill rows so old saves do not need a migration.
export function getWeaponSkillType(weaponCategory: WeaponCategory): SkillType {
  if (weaponCategory === 'flare') return 'weapon_light';
  if (weaponCategory === 'energy') return 'weapon_heavy';
  return `weapon_${weaponCategory}` as SkillType;
}

// --- Scale helpers (pure) ---

/** Maximum useful skill points at this character level. */
export function skillCap(level: number, config: SkillConfig): number {
  return Math.max(config.pointsPerLevel, Math.floor(level) * config.pointsPerLevel);
}

/** Share of the cap actually trained, 0..1. Values above the cap clamp to 1. */
export function skillRatio(value: number, cap: number): number {
  if (cap <= 0) return 0;
  return Math.min(1, Math.max(0, value / cap));
}

/** Uses needed for the next point. Rises linearly with the current value. */
export function skillUsesForNext(value: number, config: SkillConfig): number {
  return 1 + Math.floor(Math.max(0, value) / config.curveDivisor);
}

/** Weapon effect at the given progress: 0..config.maxBonus, rounded. */
export function skillBonus(value: number, level: number, config: SkillConfig): number {
  return Math.round(config.maxBonus * skillRatio(value, skillCap(level, config)));
}

/** Armor/medicine flat effect: absolute points, kept from the old balance. */
export function skillFlatBonus(value: number, config: SkillConfig): number {
  return Math.round(Math.max(0, value) * config.bonusPerPoint);
}

/**
 * v0.38: armor skill is level-scaled, not absolute. The old `value * 0.5`
 * curve gave a level-10 character +50 armor (more than any tier-1/2 set), so
 * a level-1 weapon could barely scratch a level-1 vest. At a full cap the
 * bonus is `armorBonusPerLevel * level`; values above the level cap clamp.
 */
export function skillArmorBonus(
  value: number,
  level: number,
  config: SkillConfig,
): number {
  const cap = skillCap(level, config);
  const max = (config.armorBonusPerLevel ?? 0) * Math.max(1, level);
  return Math.round(max * skillRatio(value, cap));
}

/** Weapon damage multiplier: 1.0 at zero skill, 1 + maxDamageBonus at the cap. */
export function skillDamageMultiplier(
  value: number,
  level: number,
  config: SkillConfig,
): number {
  return 1 + config.maxDamageBonus * skillRatio(value, skillCap(level, config));
}

// --- DB helpers ---

function characterLevel(db: Database.Database): number {
  const row = db
    .prepare('SELECT level FROM characters WHERE id = ?')
    .get(activeCharacterId(db)) as { level: number } | undefined;
  return row?.level ?? 1;
}

// Skill value in points; 0 when the row does not exist yet.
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

/**
 * One successful use: `uses + 1`; when the counter reaches the current cost the
 * skill gains a point and the counter resets. Growth stops at the level cap
 * (values above it can only come from quest rewards in TZ and stay untouched).
 */
export function incrementSkill(
  db: Database.Database,
  skillType: SkillType,
  config: SkillConfig,
  // v0.5-fix: Swift Learner multiplies training speed (1 = normal). The cost is
  // divided, so at 1.2 the skill reaches the next point in ~17% fewer uses.
  growthMult = 1,
): { value: number; uses: number; need: number; maxed: boolean } {
  return db.transaction(() => {
    const characterId = activeCharacterId(db);
    const row = db
      .prepare('SELECT value, uses FROM skills WHERE character_id = ? AND skill_type = ?')
      .get(characterId, skillType) as { value: number; uses: number } | undefined;
    const stored = row?.value ?? 0;
    const cap = skillCap(characterLevel(db), config);
    if (stored >= cap) {
      return { value: stored, uses: row?.uses ?? 0, need: 0, maxed: true };
    }
    let value = stored;
    let uses = (row?.uses ?? 0) + 1;
    const need = Math.max(
      1,
      Math.round(skillUsesForNext(stored, config) / Math.max(0.1, growthMult)),
    );
    if (uses >= need) {
      uses = 0;
      value = Math.min(cap, stored + 1);
    }
    db.prepare(
      `INSERT INTO skills (character_id, skill_type, value, uses)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (character_id, skill_type)
       DO UPDATE SET value = excluded.value, uses = excluded.uses`,
    ).run(characterId, skillType, value, uses);
    return { value, uses, need, maxed: value >= cap };
  })();
}

/**
 * Rows for the character sheet: cap, percent of cap, cost of the next point and
 * the resolved effect. Weapon skills add accuracy points and up to
 * `maxDamageBonus` damage, armor adds flat armor, medicine adds heal HP.
 */
export function getSkillsView(
  db: Database.Database,
  level: number,
  config: {
    weapon: SkillConfig;
    armor: SkillConfig;
    medicine: SkillConfig;
    cooking?: SkillConfig;
  },
): SkillView[] {
  return getAllSkills(db).map((row) => {
    const cfg =
      row.skillType === 'armor'
        ? config.armor
        : row.skillType === 'medicine'
          ? config.medicine
          : row.skillType === 'cooking'
            ? (config.cooking ?? config.weapon)
            : config.weapon;
    const cap = skillCap(level, cfg);
    const maxed = row.value >= cap;
    const isWeapon = row.skillType.startsWith('weapon_');
    const view: SkillView = {
      ...row,
      cap,
      percent: Math.round(skillRatio(row.value, cap) * 100),
      need: maxed ? 0 : skillUsesForNext(row.value, cfg),
      maxed,
      bonus: isWeapon
        ? skillBonus(row.value, level, cfg)
        : row.skillType === 'armor'
          ? skillArmorBonus(row.value, level, cfg)
          : row.skillType === 'cooking'
            ? cookingSkillLevel(row.value)
            : skillFlatBonus(row.value, cfg),
    };
    if (isWeapon) {
      view.damageBonus = Number(
        (cfg.maxDamageBonus * skillRatio(row.value, cap)).toFixed(3),
      );
    }
    return view;
  });
}

// v0.70: cooking skill rank. Each 10 points is one rank; recipes unlock at a
// rank and the craft screen shows the points toward the next rank.
export const COOKING_LEVEL_STEP = 10;
export function cookingSkillLevel(value: number): number {
  return 1 + Math.max(0, Math.floor(value / COOKING_LEVEL_STEP));
}

/** Level-scaled armor bonus for the battle pipeline and the skill sheet. */
export function getSkillArmorBonus(
  db: Database.Database,
  level: number,
  config: SkillConfig,
): number {
  return skillArmorBonus(getSkill(db, 'armor'), level, config);
}

// Flat bonus derived from an armor/medicine skill (absolute per-point curve).
export function getSkillFlatBonus(
  db: Database.Database,
  skillType: SkillType,
  config: SkillConfig,
): number {
  return skillFlatBonus(getSkill(db, skillType), config);
}

// Called on character creation: 8 rows (5 weapon skills + armor + medicine + cooking).
export function initSkills(db: Database.Database): void {
  const characterId = activeCharacterId(db);
  const insert = db.prepare(
    'INSERT OR IGNORE INTO skills (character_id, skill_type, value, uses) VALUES (?, ?, 0, 0)',
  );
  for (const skillType of SKILL_TYPES) {
    insert.run(characterId, skillType);
  }
}
