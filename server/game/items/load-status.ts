// v0.95: shared character load calculation. The inventory screen and world
// travel encounters must agree on when heavy gear starts to count as a weight
// debuff (above 50% effective load after the backpack reduction).

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Character } from '../entities/character';
import type { Item } from '../../schemas/items';
import { getEquipped, getInventory } from '../../db/inventory-repo';
import { getCharacterProfessionBonuses } from '../entities/profession';
import { getArmorSetBonuses } from '../entities/armor-set';
import { getFoodBuffBonuses } from '../entities/food-buffs';
import { equippedStatBonuses } from './stat-bonuses';
import { getBackpackBonus } from './capacity';
import { carryCapacity, inventoryWeight, loadApPenalty } from './weight';

export interface CharacterLoadStatus {
  usedWeight: number;
  maxWeight: number;
  loadRatio: number;
  apPenalty: number;
  /** True while the weight debuff (battle AP penalty) is active. */
  overweight: boolean;
}

export function getCharacterLoadStatus(
  db: Database.Database,
  gameData: Pick<GameData, 'items' | 'professions' | 'armorSets'>,
  character: Character,
  now: number = Date.now(),
): CharacterLoadStatus {
  const items = (gameData.items?.items ?? []) as Item[];
  const rows = getInventory(db);
  const itemById = new Map(items.map((item) => [item.id, item]));
  const usedWeight = inventoryWeight(rows, itemById);
  const professionBonuses = getCharacterProfessionBonuses(
    db,
    gameData.professions?.professions ?? [],
  );
  const gear = equippedStatBonuses(getEquipped(db), items);
  const setBonuses = getArmorSetBonuses(db, gameData.armorSets);
  const foodBuff = getFoodBuffBonuses(db, character.id, items, now);
  const backpack = getBackpackBonus(db, items);
  const maxWeight = carryCapacity(
    character.str + gear.str + (setBonuses.stats.str ?? 0) + foodBuff.stats.str,
    professionBonuses.carryCapacityMult,
    backpack?.capacityKg ?? 0,
  );
  const loadRatio = maxWeight > 0 ? usedWeight / maxWeight : 0;
  const apPenalty = loadApPenalty(
    usedWeight,
    maxWeight,
    backpack?.loadReduction ?? 0,
  );
  return {
    usedWeight,
    maxWeight,
    loadRatio,
    apPenalty,
    overweight: apPenalty > 0,
  };
}
