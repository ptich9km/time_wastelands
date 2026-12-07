// v0.21: the combat HP maximum includes END from equipment and armor sets, not
// just the persisted characters.hp_max. Out-of-battle healing must use the same
// ceiling or a full set tank is told "full HP" while the sheet still shows a
// gap.
//
// This is display/healing only: it never rewrites characters.hp_max, so
// removing a set drops the ceiling back without corrupting the saved row.

import type Database from 'better-sqlite3';
import type { ArmorSetsFile } from '../../schemas/armor-sets';
import type { Item } from '../../schemas/items';
import type { Character } from '../entities/character';
import { calcHpMax } from '../entities/character';
import { getArmorSetBonuses } from '../entities/armor-set';
import { getEquipped } from '../../db/inventory-repo';
import { equippedStatBonuses } from './stat-bonuses';

export function effectiveHpMax(
  db: Database.Database,
  character: Pick<Character, 'end' | 'hp_max'>,
  items: Item[],
  armorSets?: ArmorSetsFile,
): number {
  const gear = equippedStatBonuses(getEquipped(db), items);
  const setBonuses = getArmorSetBonuses(db, armorSets);
  const end = character.end + gear.end + (setBonuses.stats.end ?? 0);
  return character.hp_max + (calcHpMax(end) - calcHpMax(character.end)) + setBonuses.hpFlat;
}
