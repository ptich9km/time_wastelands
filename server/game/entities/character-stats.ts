// Single loader for effective character stats. Every server rule that checks
// or displays STR/AGI/INT/END/PER/INTEL uses this instead of the raw DB row,
// so equipment, armor-set and food bonuses are never ignored.

import type Database from 'better-sqlite3';
import type { Character } from './character';
import type { ArmorSetsFile } from '../../schemas/armor-sets';
import type { Item } from '../../schemas/items';
import { getEquipped } from '../../db/inventory-repo';
import { getArmorSetBonuses, type ArmorSetBonuses } from './armor-set';
import { getFoodBuffBonuses, type FoodBuffBonuses } from './food-buffs';
import {
  computeEffectiveStatTotals,
  equippedStatBonuses,
  type StatBonusTotals,
  type StatBreakdown,
} from '../items/stat-bonuses';

export interface CharacterStatsSource {
  items?: { items: Item[] };
  armorSets?: ArmorSetsFile;
}

export interface CharacterStatsView {
  stats: StatBonusTotals;
  statBreakdown: StatBreakdown;
  gear: StatBonusTotals;
  setBonuses: ArmorSetBonuses;
  foodBuff: FoodBuffBonuses;
}

export function getCharacterStatsView(
  db: Database.Database,
  character: Character,
  gameData: CharacterStatsSource,
  now: number = Date.now(),
): CharacterStatsView {
  const items = gameData.items?.items ?? [];
  const equipped = getEquipped(db);
  const gear = equippedStatBonuses(equipped, items);
  const setBonuses = getArmorSetBonuses(db, gameData.armorSets, equipped);
  const foodBuff = getFoodBuffBonuses(db, character.id, items, now);
  const { stats, statBreakdown } = computeEffectiveStatTotals(
    character,
    gear,
    setBonuses.stats,
    foodBuff.stats,
  );
  return { stats, statBreakdown, gear, setBonuses, foodBuff };
}
