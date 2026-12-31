// v0.2-B1a: perk system core — taken perks, availability and aggregated
// bonuses. Pure aggregation; only takePerk touches the database.

import type Database from 'better-sqlite3';
import { getCharacter as getCharacterRow, type CharacterRow } from '../../db/character-repo';
import { activeCharacterId } from '../../db/context';
import type { Perk, PerkEffect } from '../../schemas/perks';
import type { ProfessionBonuses } from './profession';
import { recalcDerivedStats } from './character';

export type PerkCharacter = Pick<
  CharacterRow,
  | 'level'
  | 'str'
  | 'agi'
  | 'int'
  | 'end'
  | 'per'
  | 'intel'
  | 'perk_points'
> & {
  // v0.6: computed by the enlistment-office/psi systems, not columns.
  militaryRank?: number;
  psiUnlocked?: boolean;
  // Effective totals (base + equipment + armor set + food), filled by the API
  // so stat requirements respect gear bonuses.
  effectiveStats?: Partial<Record<'str' | 'agi' | 'int' | 'end' | 'per' | 'intel', number>>;
};

export type PerkUnavailableReason =
  | 'level'
  | 'stats'
  | 'previous'
  | 'no_points'
  | 'taken'
  | 'rank'
  | 'psi';

export interface AvailablePerk {
  perk: Perk;
  isTaken: boolean;
  canTake: boolean;
  reason?: PerkUnavailableReason;
}

export type TakePerkError = 'not_found' | 'taken' | 'requirements' | 'no_points';
export type TakePerkResult = { ok: true } | { ok: false; error: TakePerkError };

export interface PerkBonuses {
  maxHpFlat: number;
  apFlat: number;
  hitBonusFlat: number;
  damageMult: number;
  critChanceFlat: number;
  dodgeBonusFlat: number;
  armorBonusFlat: number;
  sellPriceMult: number;
  buyPriceMult: number;
  xpBonusMult: number;
  initiativeBonusFlat: number;
  // v0.5-fix: Swift Learner multiplies skill training speed (1 = normal).
  skillGrowthMult: number;
  // v0.6 Reborn perk port. Weapon maps are keyed by weapon category.
  weaponDamageMin: Record<string, number>;
  weaponDamageMax: Record<string, number>;
  weaponHit: Record<string, number>;
  weaponRange: Record<string, number>;
  goldenChanceBonus: number;
  monsterDamageMult: number;
  mineResourceMult: number;
  poisonResistMin: number;
  poisonResistMax: number;
  poisonImmune: boolean;
  psiHealMult: number;
  psiDamageMult: number;
  firearmDamageMult: number;
  meleeMaxDamage: boolean;
  encounterSizeMult: number;
  resourceQtyMult: number;
  // v0.10: out-of-battle regeneration multiplier (1 = base 2 x level/min).
  regenMult: number;
  // v0.11: additive percentage protection from radiation, capped by caller.
  radiationResist: number;
  // v1.98: build diversification. Weapon AP discount map is keyed by category.
  carryCapacityMult: number;
  medicineHealMult: number;
  foodHealMult: number;
  weaponApDiscount: Record<string, number>;
  // v1.99.5: Demolitionist multiplier for grenade/molotov/rocket explosives.
  explosiveDamageMult: number;
}

const STAT_KEYS = ['str', 'agi', 'int', 'end', 'per', 'intel'] as const;

export function getCharacterPerks(
  db: Database.Database,
  characterId = activeCharacterId(db),
): string[] {
  const rows = db
    .prepare('SELECT perk_id FROM character_perks WHERE character_id = ? ORDER BY perk_id')
    .all(characterId) as { perk_id: string }[];
  return rows.map((row) => row.perk_id);
}

/**
 * Returns every perk with its state for this character.
 * Reason priority is deliberate: a taken perk and a missing prerequisite are
 * reported before level/stats, because those are the blockers the player must
 * resolve first on a tier tree (see the B1a acceptance example for iron_grip).
 */
export function getAvailablePerks(
  db: Database.Database,
  character: PerkCharacter,
  perks: Perk[],
): AvailablePerk[] {
  const taken = new Set(getCharacterPerks(db, activeCharacterId(db)));

  return perks.map((perk) => {
    const isTaken = taken.has(perk.id);
    if (isTaken) {
      return { perk, isTaken: true, canTake: false, reason: 'taken' };
    }

    const req = perk.requirements;
    const missingPrevious = req.previousPerks.some((id) => !taken.has(id));
    if (missingPrevious) {
      return { perk, isTaken: false, canTake: false, reason: 'previous' };
    }
    if (req.rank !== undefined && (character.militaryRank ?? 0) < req.rank) {
      return { perk, isTaken: false, canTake: false, reason: 'rank' };
    }
    if (req.psi && !character.psiUnlocked) {
      return { perk, isTaken: false, canTake: false, reason: 'psi' };
    }
    if (perk.autoGranted) {
      // Ranks grant these directly; a manual take would consume a point.
      return { perk, isTaken: false, canTake: false, reason: 'rank' };
    }
    if (character.level < req.level) {
      return { perk, isTaken: false, canTake: false, reason: 'level' };
    }
    const statsOk = STAT_KEYS.every((key) => {
      const need = req[key];
      const have = character.effectiveStats?.[key] ?? character[key];
      return need === undefined || have >= need;
    });
    if (!statsOk) {
      return { perk, isTaken: false, canTake: false, reason: 'stats' };
    }
    if (character.perk_points <= 0) {
      return { perk, isTaken: false, canTake: false, reason: 'no_points' };
    }
    return { perk, isTaken: false, canTake: true };
  });
}

/**
 * Spends one perk point on `perkId`. Validation and both writes run inside a
 * single transaction so the taken-perk row and the point balance cannot drift.
 */
export function takePerk(
  db: Database.Database,
  character: PerkCharacter,
  perkId: string,
  perks: Perk[],
  // v0.2-B2a: profession flats must survive the perk recalculation.
  professionBonuses: Pick<ProfessionBonuses, 'maxHpFlat' | 'apFlat'> = {
    maxHpFlat: 0,
    apFlat: 0,
  },
): TakePerkResult {
  const perk = perks.find((p) => p.id === perkId);
  if (!perk) return { ok: false, error: 'not_found' };

  const taken = getCharacterPerks(db, activeCharacterId(db));
  if (taken.includes(perkId)) return { ok: false, error: 'taken' };
  if (perk.autoGranted) return { ok: false, error: 'requirements' };

  // The caller's character row may be stale: the point balance is what the
  // transaction must protect, so read it fresh before validating.
  const characterId = activeCharacterId(db);
  const row = db
    .prepare('SELECT perk_points FROM characters WHERE id = ?')
    .get(characterId) as { perk_points: number } | undefined;
  const current: PerkCharacter = { ...character, perk_points: row?.perk_points ?? 0 };

  const available = getAvailablePerks(db, current, perks).find((a) => a.perk.id === perkId);
  if (!available) return { ok: false, error: 'not_found' };
  if (available.reason === 'no_points') return { ok: false, error: 'no_points' };
  if (!available.canTake) return { ok: false, error: 'requirements' };

  const apply = db.transaction(() => {
    db.prepare('INSERT INTO character_perks (character_id, perk_id) VALUES (?, ?)').run(characterId, perkId,
    );
    db.prepare(
      'UPDATE characters SET perk_points = perk_points - 1, updated_at = datetime(\'now\') WHERE id = ?',
    ).run(characterId);

    // v0.2-B1a-fix: flat HP/AP perks live in the characters row, so the UI and
    // the battle read the same effective maximum. The new perk row is already
    // visible inside this transaction.
    const fresh = getCharacterRow(db);
    if (fresh) {
      const derived = recalcDerivedStats(fresh, getCharacterPerkBonuses(db, perks), professionBonuses);
      db.prepare(
        `UPDATE characters
         SET hp_max = ?, ap_max = ?, hp_current = ?, updated_at = datetime('now')
         WHERE id = ?`,
      ).run(derived.hp_max, derived.ap_max, derived.hp_current, characterId);
    }
  });
  apply();
  return { ok: true };
}

/** Aggregated effect values of the taken perks. Multipliers default to 1. */
export function getPerkBonuses(perkIds: string[], perks: Perk[]): PerkBonuses {
  const bonuses: PerkBonuses = {
    maxHpFlat: 0,
    apFlat: 0,
    hitBonusFlat: 0,
    damageMult: 1,
    critChanceFlat: 0,
    dodgeBonusFlat: 0,
    armorBonusFlat: 0,
    sellPriceMult: 1,
    buyPriceMult: 1,
    xpBonusMult: 1,
    initiativeBonusFlat: 0,
    skillGrowthMult: 1,
    weaponDamageMin: {},
    weaponDamageMax: {},
    weaponHit: {},
    weaponRange: {},
    goldenChanceBonus: 0,
    monsterDamageMult: 1,
    mineResourceMult: 1,
    poisonResistMin: 0,
    poisonResistMax: 0,
    poisonImmune: false,
    psiHealMult: 1,
    psiDamageMult: 1,
    firearmDamageMult: 1,
    meleeMaxDamage: false,
    encounterSizeMult: 1,
    resourceQtyMult: 1,
    regenMult: 1,
    radiationResist: 0,
    carryCapacityMult: 1,
    medicineHealMult: 1,
    foodHealMult: 1,
    weaponApDiscount: {},
    explosiveDamageMult: 1,
  };

  const byId = new Map(perks.map((perk) => [perk.id, perk]));
  for (const id of perkIds) {
    const perk = byId.get(id);
    if (!perk) continue;
    for (const effect of perk.effects) {
      addEffect(bonuses, effect);
    }
  }
  // v1.03: trade perks multiply per effect, so the full chain used to reach
  // buy ×0.36 and sell ×3.9 before the shop no-arbitrage cap. Cap the stack:
  // at most -50% on purchases and +50% on the base sell rate.
  bonuses.buyPriceMult = Math.max(PERK_BUY_MULT_FLOOR, bonuses.buyPriceMult);
  bonuses.sellPriceMult = Math.min(PERK_SELL_MULT_CEIL, bonuses.sellPriceMult);
  return bonuses;
}

/** Trade perk stack limits (v1.03 balance pass). */
export const PERK_BUY_MULT_FLOOR = 0.5;
export const PERK_SELL_MULT_CEIL = 1.5;

function addWeaponEffect(
  bonuses: PerkBonuses,
  effect: PerkEffect,
): void {
  const category = effect.category ?? 'light';
  switch (effect.type) {
    case 'weapon_ap_discount': {
      bonuses.weaponApDiscount[category] =
        (bonuses.weaponApDiscount[category] ?? 0) + effect.value;
      return;
    }
    case 'weapon_damage_bonus': {
      const max = effect.valueMax ?? effect.value;
      bonuses.weaponDamageMin[category] = (bonuses.weaponDamageMin[category] ?? 0) + effect.value;
      bonuses.weaponDamageMax[category] = (bonuses.weaponDamageMax[category] ?? 0) + max;
      break;
    }
    case 'weapon_hit_bonus':
      bonuses.weaponHit[category] = (bonuses.weaponHit[category] ?? 0) + effect.value;
      break;
    case 'weapon_range_bonus':
      bonuses.weaponRange[category] = (bonuses.weaponRange[category] ?? 0) + effect.value;
      break;
    default:
      break;
  }
}

function addEffect(bonuses: PerkBonuses, effect: PerkEffect): void {
  const { type, value } = effect;
  switch (type) {
    // v0.6 weapon-scoped effects need `category` and `valueMax`.
    case 'weapon_damage_bonus':
    case 'weapon_hit_bonus':
    case 'weapon_range_bonus':
    case 'weapon_ap_discount':
      addWeaponEffect(bonuses, effect);
      return;
    case 'golden_chance_bonus':
      bonuses.goldenChanceBonus += value;
      break;
    case 'monster_damage_mult':
      bonuses.monsterDamageMult *= value;
      break;
    case 'mine_resource_mult':
      bonuses.mineResourceMult *= value;
      break;
    case 'poison_resist_flat':
      bonuses.poisonResistMin += value;
      bonuses.poisonResistMax += effect.valueMax ?? value;
      break;
    case 'poison_immune':
      bonuses.poisonImmune = true;
      break;
    // Ranked percentage effects use the highest rank instead of multiplying:
    // Reborn ranks replace the previous value, they do not stack.
    case 'psi_heal_mult':
      bonuses.psiHealMult = Math.max(bonuses.psiHealMult, value);
      break;
    case 'psi_damage_mult':
      bonuses.psiDamageMult = Math.max(bonuses.psiDamageMult, value);
      break;
    case 'firearm_damage_mult':
      bonuses.firearmDamageMult *= value;
      break;
    case 'melee_max_damage':
      bonuses.meleeMaxDamage = true;
      break;
    case 'encounter_size_mult':
      bonuses.encounterSizeMult *= value;
      break;
    case 'resource_qty_mult':
      bonuses.resourceQtyMult *= value;
      break;
    case 'regen_mult':
      // Rank chains replace the previous value, they do not stack.
      bonuses.regenMult = Math.max(bonuses.regenMult, value);
      break;
    case 'carry_capacity_mult':
      bonuses.carryCapacityMult *= value;
      break;
    case 'medicine_heal_mult':
      bonuses.medicineHealMult *= value;
      break;
    case 'food_heal_mult':
      bonuses.foodHealMult *= value;
      break;
    // v1.99.5: Demolitionist ranks stack multiplicatively (two ranks = 1.15 ×
    // 1.15 style stacking matches the trade perk family).
    case 'explosive_damage_mult':
      bonuses.explosiveDamageMult *= value;
      break;
    case 'radiation_resist':
      bonuses.radiationResist += value;
      break;
    case 'max_hp_flat':
      bonuses.maxHpFlat += value;
      break;
    case 'ap_flat':
      bonuses.apFlat += value;
      break;
    case 'hit_bonus_flat':
      bonuses.hitBonusFlat += value;
      break;
    case 'crit_chance_flat':
      bonuses.critChanceFlat += value;
      break;
    case 'dodge_bonus_flat':
      bonuses.dodgeBonusFlat += value;
      break;
    case 'armor_bonus_flat':
      bonuses.armorBonusFlat += value;
      break;
    case 'initiative_bonus_flat':
      bonuses.initiativeBonusFlat += value;
      break;
    case 'damage_mult':
      bonuses.damageMult *= value;
      break;
    case 'sell_price_mult':
      bonuses.sellPriceMult *= value;
      break;
    case 'buy_price_mult':
      bonuses.buyPriceMult *= value;
      break;
    case 'xp_bonus_mult':
      bonuses.xpBonusMult *= value;
      break;
    case 'skill_growth_mult':
      // Ranked: Swift Learner III (+25%) replaces I/II, it does not multiply.
      bonuses.skillGrowthMult = Math.max(bonuses.skillGrowthMult, value);
      break;
  }
}

/** Convenience: bonuses for the taken perks of the single character. */
export function getCharacterPerkBonuses(
  db: Database.Database,
  perks: Perk[],
): PerkBonuses {
  return getPerkBonuses(getCharacterPerks(db), perks);
}
