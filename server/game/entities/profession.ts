// v0.2-B2a: profession core — lookup, aggregated bonuses and the one-time
// choice. Pure aggregation; only chooseProfession touches the database.

import type Database from 'better-sqlite3';
import { getCharacter as getCharacterRow, type CharacterRow } from '../../db/character-repo';
import { activeCharacterId } from '../../db/context';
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
  apFlat: number;
  sellPriceMult: number;
  buyPriceMult: number;
  maxHpFlat: number;
  healMult: number;
  damageMult: number;
  lootBonusMult: number;
  carryCapacityMult: number;
  psiMaxFlat: number;
}

export type ChooseProfessionError = 'already_chosen' | 'not_found';
export type ChooseProfessionResult =
  | { ok: true }
  | { ok: false; error: ChooseProfessionError };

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
    apFlat: 0,
    sellPriceMult: 1,
    buyPriceMult: 1,
    maxHpFlat: 0,
    healMult: 1,
    damageMult: 1,
    lootBonusMult: 1,
    carryCapacityMult: 1,
    psiMaxFlat: 0,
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
 * Assigns a profession to a character exactly once. The choice and the
 * derived HP/AP recalculation run in one transaction, and existing perk
 * bonuses are preserved through `recalcDerivedStats`.
 */
export function chooseProfession(
  db: Database.Database,
  character: Pick<CharacterRow, 'profession'>,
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

  const bonuses = getProfessionBonuses(professionId, professions);
  const apply = db.transaction(() => {
    db.prepare(
      `UPDATE characters SET profession = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(professionId, activeCharacterId(db));
    // v0.5-fix: choosing the psionik path immediately fills the new psi pool.
    const freshPsi = getCharacterRow(db);
    if (freshPsi) {
      db.prepare('UPDATE characters SET psi_current = ? WHERE id = ?').run(
        psiMaxFor(freshPsi),
        activeCharacterId(db),
      );
    }

    // Flat HP/AP effects live in the characters row, exactly like perk flats:
    // the UI and the battle then read the same effective maximum.
    if (bonuses.maxHpFlat !== 0 || bonuses.apFlat !== 0) {
      const fresh = getCharacterRow(db);
      if (fresh) {
        const derived = recalcDerivedStats(
          fresh,
          getCharacterPerkBonuses(db, perks),
          bonuses,
        );
        db.prepare(
          `UPDATE characters
           SET hp_max = ?, ap_max = ?, hp_current = ?, updated_at = datetime('now')
           WHERE id = ?`,
        ).run(derived.hp_max, derived.ap_max, derived.hp_current, activeCharacterId(db));
      }
    }
  });
  apply();
  return { ok: true };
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
  }
}
