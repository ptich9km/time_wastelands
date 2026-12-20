// v1.49: paid stat/perk respec. Stats are refunded against the creation
// baseline (stats never auto-grow), perks refund only manually taken rows;
// rank-granted auto perks stay. Both paths re-run derived HP/AP math.
import type Database from 'better-sqlite3';
import {
  CREATION_POINTS,
  START_STATS,
  getCharacter,
  recalcDerivedStats,
  type Character,
  type StatKey,
} from './character';
import { updateCharacter } from '../../db/character-repo';
import { getCharacterPerkBonuses } from './perk';
import { getCharacterProfessionBonuses } from './profession';
import type { Perk } from '../../schemas/perks';
import type { Profession } from '../../schemas/professions';

export type RespecMode = 'stats' | 'perks';
export type RespecError = 'not_found' | 'invalid_mode' | 'not_enough_money';

export const RESPEC_COST_PER_LEVEL = 50;

export function respecCost(level: number): number {
  return RESPEC_COST_PER_LEVEL * Math.max(1, Math.floor(level));
}

export interface RespecResult {
  ok: true;
  character: Character;
  cost: number;
  refunded: number;
}

export function respecCharacter(
  db: Database.Database,
  mode: RespecMode,
  perks: Perk[],
  professions: Profession[],
): { ok: true; result: RespecResult } | { ok: false; error: RespecError } {
  return db.transaction(() => {
    const character = getCharacter(db);
    if (!character) return { ok: false as const, error: 'not_found' as const };
    const cost = respecCost(character.level);
    if (character.money < cost) {
      return { ok: false as const, error: 'not_enough_money' as const };
    }
    const perkBonuses = getCharacterPerkBonuses(db, perks);
    const professionBonuses = getCharacterProfessionBonuses(db, professions);
    let refunded = 0;
    let base: Character = {
      ...character,
      money: character.money - cost,
    };
    if (mode === 'stats') {
      const keys = Object.keys(START_STATS) as StatKey[];
      const total = keys.reduce((sum, key) => sum + character[key], 0);
      const spent = Math.max(0, total - CREATION_POINTS);
      refunded = spent;
      base = {
        ...base,
        ...START_STATS,
        stat_points: character.stat_points + spent,
      };
    } else if (mode === 'perks') {
      const autoIds = new Set(perks.filter((perk) => perk.autoGranted).map((perk) => perk.id));
      const taken = db
        .prepare('SELECT perk_id FROM character_perks WHERE character_id = ?')
        .all(character.id) as Array<{ perk_id: string }>;
      const removable = taken.filter((row) => !autoIds.has(row.perk_id));
      refunded = removable.length;
      const del = db.prepare(
        'DELETE FROM character_perks WHERE character_id = ? AND perk_id = ?',
      );
      for (const row of removable) del.run(character.id, row.perk_id);
      // Rebuild bonuses after deletions so flat HP/AP perks are actually removed.
      const freshPerks = getCharacterPerkBonuses(db, perks);
      const derived = recalcDerivedStats(
        { ...base, perk_points: character.perk_points + refunded },
        freshPerks,
        professionBonuses,
      );
      const updated = updateCharacter(db, {
        id: character.id,
        money: base.money,
        perk_points: derived.perk_points,
        hp_max: derived.hp_max,
        ap_max: derived.ap_max,
        hp_current: derived.hp_current,
      });
      if (!updated) return { ok: false as const, error: 'not_found' as const };
      return { ok: true as const, result: { ok: true as const, character: updated, cost, refunded } };
    } else {
      return { ok: false as const, error: 'invalid_mode' as const };
    }
    const derived = recalcDerivedStats(base, perkBonuses, professionBonuses);
    const updated = updateCharacter(db, {
      id: character.id,
      money: base.money,
      str: base.str,
      agi: base.agi,
      int: base.int,
      end: base.end,
      per: base.per,
      intel: base.intel,
      stat_points: base.stat_points,
      hp_max: derived.hp_max,
      ap_max: derived.ap_max,
      hp_current: derived.hp_current,
    });
    if (!updated) return { ok: false as const, error: 'not_found' as const };
    return { ok: true as const, result: { ok: true as const, character: updated, cost, refunded } };
  })();
}
