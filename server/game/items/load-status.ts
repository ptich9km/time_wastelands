// v0.95: shared character load calculation. The inventory screen and world
// travel encounters must agree on when heavy gear starts to count as a weight
// debuff (above 50% effective load after the backpack reduction).

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Character } from '../entities/character';
import type { Item } from '../../schemas/items';
import { getInventory } from '../../db/inventory-repo';
import { getCharacterProfessionBonuses } from '../entities/profession';
import { getCharacterPerkBonuses } from '../entities/perk';
import { getBackpackBonus } from './capacity';
import { getCharacterStatsView } from '../entities/character-stats';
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
  gameData: Pick<GameData, 'items' | 'professions' | 'armorSets' | 'perks'>,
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
  const stats = getCharacterStatsView(db, character, gameData, now).stats;
  const backpack = getBackpackBonus(db, items);
  const maxWeight = carryCapacity(
    stats.str,
    professionBonuses.carryCapacityMult *
      getCharacterPerkBonuses(db, gameData.perks.perks).carryCapacityMult,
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
