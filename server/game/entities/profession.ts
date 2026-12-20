// v0.2-B2a: profession core — lookup, aggregated bonuses, the first choice and
// paid changes. Pure aggregation; the write helpers touch the database.

import type Database from 'better-sqlite3';
import { getCharacter as getCharacterRow, type CharacterRow } from '../../db/character-repo';
import type { Perk } from '../../schemas/perks';
import type { Profession, ProfessionEffectType } from '../../schemas/professions';
import { recalcDerivedStats } from './character';
import { getCharacterPerkBonuses } from './perk';
import { psiMaxFor } from './psi';

export interface ProfessionBonuses {
  travelSpeedMult: number;
  encounterReduction: number;
  hitBonusFlat: number;
  repairDiscount: number;
  armorBonusFlat: number;
  critChanceFlat: number;
  apFlat: number;
  sellPriceMult: number;
  buyPriceMult: number;
  maxHpFlat: number;
  healMult: number;
  damageMult: number;
  lootBonusMult: number;
  carryCapacityMult: number;
  psiMaxFlat: number;
  psiDamageMult: number;
  dodgeBonusFlat: number;
}

export type ChooseProfessionError = 'already_chosen' | 'not_found' | 'level' | 'psi';
export type ChooseProfessionResult =
  | { ok: true }
  | { ok: false; error: ChooseProfessionError };

export type ChangeProfessionError =
  | 'not_chosen'
  | 'not_found'
  | 'same_profession'
  | 'not_enough_money'
  | 'level'
  | 'psi';
export type ChangeProfessionResult =
  | { ok: true }
  | { ok: false; error: ChangeProfessionError };

export interface ProfessionRespec {
  baseCost: number;
  costPerLevel: number;
}

/** Respec price grows with level so it stays a real money sink. */
export function getProfessionChangeCost(
  level: number,
  respec: ProfessionRespec,
): number {
  return Math.max(
    0,
    Math.trunc(respec.baseCost + respec.costPerLevel * Math.max(1, level)),
  );
}

/** Looks a profession up by id; a null id (not chosen) yields null. */
export function getProfession(
  professionId: string | null,
  professions: Profession[],
): Profession | null {
  if (professionId === null) return null;
  return professions.find((profession) => profession.id === professionId) ?? null;
}

/**
 * Aggregated effect values of one profession. Flat values default to 0 and
 * multipliers to 1; an unknown or empty id yields neutral bonuses.
 */
export function getProfessionBonuses(
  professionId: string | null,
  professions: Profession[],
): ProfessionBonuses {
  const bonuses: ProfessionBonuses = {
    travelSpeedMult: 1,
    encounterReduction: 0,
    hitBonusFlat: 0,
    repairDiscount: 0,
    armorBonusFlat: 0,
    critChanceFlat: 0,
    apFlat: 0,
    sellPriceMult: 1,
    buyPriceMult: 1,
    maxHpFlat: 0,
    healMult: 1,
    damageMult: 1,
    lootBonusMult: 1,
    carryCapacityMult: 1,
    psiMaxFlat: 0,
    psiDamageMult: 1,
    dodgeBonusFlat: 0,
  };

  const profession = getProfession(professionId, professions);
  if (!profession) return bonuses;
  for (const effect of profession.effects) {
    addEffect(bonuses, effect.type, effect.value);
  }
  return bonuses;
}

/** Bonuses of the profession stored on the single character row. */
export function getCharacterProfessionBonuses(
  db: Database.Database,
  professions: Profession[],
): ProfessionBonuses {
  const character = getCharacterRow(db);
  return getProfessionBonuses(character?.profession ?? null, professions);
}

/**
 * Writes the profession and re-derives every stored value it affects. The
 * recalculation always runs, not only when the new profession has flat HP/AP:
 * leaving medic must remove the old +10 HP. `charge` is the respec fee; the
 * first choice passes zero.
 */
function applyProfession(
  db: Database.Database,
  professionId: string,
  professions: Profession[],
  perks: Perk[],
  charge: number,
): void {
  const bonuses = getProfessionBonuses(professionId, professions);
  const current = getCharacterRow(db);
  if (!current) return;
  db.prepare(
    `UPDATE characters
     SET profession = ?, money = money - ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(professionId, charge, current.id);

  const fresh = getCharacterRow(db, current.id);
  if (!fresh) return;
  const derived = recalcDerivedStats(
    fresh,
    getCharacterPerkBonuses(db, perks),
    bonuses,
  );
  // The psi pool follows the new profession immediately: psionik gets its
  // larger cap, other paths fall back to the normal one.
  db.prepare(
    `UPDATE characters
     SET hp_max = ?, ap_max = ?, hp_current = ?, psi_current = ?,
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    derived.hp_max,
    derived.ap_max,
    derived.hp_current,
    psiMaxFor(fresh),
    fresh.id,
  );
}

/**
 * Assigns a profession to a character exactly once. The choice and the
 * derived HP/AP recalculation run in one transaction, and existing perk
 * bonuses are preserved through `recalcDerivedStats`.
 */
export function chooseProfession(
  db: Database.Database,
  character: Pick<CharacterRow, 'profession' | 'level' | 'psi_awakened'>,
  professionId: string,
  professions: Profession[],
  perks: Perk[] = [],
): ChooseProfessionResult {
  if (character.profession !== null) {
    return { ok: false, error: 'already_chosen' };
  }
  const profession = getProfession(professionId, professions);
  if (!profession) {
    return { ok: false, error: 'not_found' };
  }
  if (character.level < profession.minLevel) {
    return { ok: false, error: 'level' };
  }
  // v1.49: psionik requires the psi_awakening quest like every psi path.
  if (profession.id === 'psionik' && character.psi_awakened !== 1) {
    return { ok: false, error: 'psi' };
  }
  return db.transaction((): ChooseProfessionResult => {
    const fresh = getCharacterRow(db);
    if (fresh?.profession !== null) {
      return { ok: false, error: 'already_chosen' };
    }
    const freshProfession = getProfession(professionId, professions);
    if (!fresh || !freshProfession) {
      return { ok: false, error: 'not_found' };
    }
    if (fresh.level < freshProfession.minLevel) {
      return { ok: false, error: 'level' };
    }
    if (freshProfession.id === 'psionik' && fresh.psi_awakened !== 1) {
      return { ok: false, error: 'psi' };
    }
    applyProfession(db, professionId, professions, perks, 0);
    return { ok: true };
  })();
}

/**
 * Replaces an already chosen profession. The API layer enforces the city and
 * no-active-run conditions; this function owns the transactional fee and the
 * derived-stat recalculation.
 */
export function changeProfession(
  db: Database.Database,
  character: Pick<CharacterRow, 'profession' | 'level' | 'psi_awakened'>,
  professionId: string,
  professions: Profession[],
  perks: Perk[] = [],
  cost = 0,
): ChangeProfessionResult {
  if (character.profession === null) {
    return { ok: false, error: 'not_chosen' };
  }
  if (character.profession === professionId) {
    return { ok: false, error: 'same_profession' };
  }
  const profession = getProfession(professionId, professions);
  if (!profession) {
    return { ok: false, error: 'not_found' };
  }
  if (character.level < profession.minLevel) {
    return { ok: false, error: 'level' };
  }
  if (profession.id === 'psionik' && character.psi_awakened !== 1) {
    return { ok: false, error: 'psi' };
  }
  const fee = Math.max(0, Math.trunc(cost));
  return db.transaction((): ChangeProfessionResult => {
    const fresh = getCharacterRow(db);
    if (!fresh || fresh.profession === null) {
      return { ok: false, error: 'not_chosen' };
    }
    if (fresh.profession === professionId) {
      return { ok: false, error: 'same_profession' };
    }
    const freshProfession = getProfession(professionId, professions);
    if (!freshProfession) {
      return { ok: false, error: 'not_found' };
    }
    if (fresh.level < freshProfession.minLevel) {
      return { ok: false, error: 'level' };
    }
    if (freshProfession.id === 'psionik' && fresh.psi_awakened !== 1) {
      return { ok: false, error: 'psi' };
    }
    if (fresh.money < fee) {
      return { ok: false, error: 'not_enough_money' };
    }
    applyProfession(db, professionId, professions, perks, fee);
    return { ok: true };
  })();
}

function addEffect(
  bonuses: ProfessionBonuses,
  type: ProfessionEffectType,
  value: number,
): void {
  switch (type) {
    case 'travel_speed_mult':
      bonuses.travelSpeedMult *= value;
      break;
    case 'encounter_reduction':
      bonuses.encounterReduction += value;
      break;
    case 'hit_bonus_flat':
      bonuses.hitBonusFlat += value;
      break;
    case 'repair_discount':
      bonuses.repairDiscount += value;
      break;
    case 'armor_bonus_flat':
      bonuses.armorBonusFlat += value;
      break;
    case 'crit_chance_flat':
      bonuses.critChanceFlat += value;
      break;
    case 'ap_flat':
      bonuses.apFlat += value;
      break;
    case 'sell_price_mult':
      bonuses.sellPriceMult *= value;
      break;
    case 'buy_price_mult':
      bonuses.buyPriceMult *= value;
      break;
    case 'max_hp_flat':
      bonuses.maxHpFlat += value;
      break;
    case 'heal_mult':
      bonuses.healMult *= value;
      break;
    case 'damage_mult':
      bonuses.damageMult *= value;
      break;
    case 'loot_bonus_mult':
      bonuses.lootBonusMult *= value;
      break;
    case 'carry_capacity_mult':
      bonuses.carryCapacityMult *= value;
      break;
    case 'psi_max_flat':
      bonuses.psiMaxFlat += value;
      break;
    case 'psi_damage_mult':
      bonuses.psiDamageMult *= value;
      break;
    case 'dodge_bonus_flat':
      bonuses.dodgeBonusFlat += value;
      break;
  }
}
