// v0.6 armor sets: a full five-piece set grants one small bonus. Quality is an
// instance property, so a mixed set uses its LOWEST quality for the set bonus;
// one purple piece must not upgrade four common pieces.

import type Database from 'better-sqlite3';
import type { ArmorSet } from '../../schemas/armor-sets';
import type { Item } from '../../schemas/items';
import { getEquipped, type EquippedEntry } from '../../db/inventory-repo';
import { qualityArmor } from '../items/quality';
import {
  QUALITY_BONUS_ADD,
  QUALITY_RANK,
  normalizeQuality,
  type ItemQuality,
} from '../items/quality';

export type ArmorSetStat = 'str' | 'agi' | 'int' | 'end' | 'per' | 'intel';

export type ArmorWeightClass = 'light' | 'medium' | 'heavy';

export interface ActiveArmorSet {
  id: string;
  nameKey: string;
  quality: ItemQuality;
  weightClass: ArmorWeightClass;
  type: 'stat' | 'armor' | 'poison_resist';
  stat?: ArmorSetStat;
  value: number;
}

export interface ArmorSetBonuses {
  active: ActiveArmorSet[];
  stats: Partial<Record<ArmorSetStat, number>>;
  armorFlat: number;
  poisonResist: number;
}

const STAT_CAP = 4;
const FLAT_CAP = 6;

export function emptyArmorSetBonuses(): ArmorSetBonuses {
  return { active: [], stats: {}, armorFlat: 0, poisonResist: 0 };
}

/**
 * Reads the equipped rows and returns every completed set. Callers pass the
 * loaded `data/armor-sets.json`; an empty/undefined catalog is a no-op so old
 * test fixtures keep working.
 */
export function getArmorSetBonuses(
  db: Database.Database,
  sets: ArmorSet[] = [],
  equipped: EquippedEntry[] = getEquipped(db),
): ArmorSetBonuses {
  const result = emptyArmorSetBonuses();
  if (sets.length === 0) return result;

  const byItem = new Map<string, ArmorSet>();
  for (const set of sets) {
    for (const itemId of set.items) byItem.set(itemId, set);
  }

  const pieces = new Map<string, EquippedEntry[]>();
  for (const entry of equipped) {
    const set = byItem.get(entry.itemId);
    if (!set) continue;
    const list = pieces.get(set.id) ?? [];
    list.push(entry);
    pieces.set(set.id, list);
  }

  for (const set of sets) {
    const rows = pieces.get(set.id) ?? [];
    if (rows.length !== set.items.length) continue;
    // A mixed set takes the weakest instance. All five is the requirement.
    const quality = rows.reduce<ItemQuality>((lowest, row) => {
      const q = normalizeQuality(row.quality);
      return QUALITY_RANK[q] < QUALITY_RANK[lowest] ? q : lowest;
    }, 'purple');
    const value = Math.min(
      set.bonus.type === 'stat' ? STAT_CAP : FLAT_CAP,
      set.bonus.value + QUALITY_BONUS_ADD[quality],
    );
    result.active.push({
      id: set.id,
      nameKey: set.nameKey,
      quality,
      weightClass: set.weightClass,
      type: set.bonus.type,
      ...(set.bonus.stat ? { stat: set.bonus.stat as ArmorSetStat } : {}),
      value,
    });
    if (set.bonus.type === 'stat' && set.bonus.stat) {
      const stat = set.bonus.stat as ArmorSetStat;
      result.stats[stat] = (result.stats[stat] ?? 0) + value;
    } else if (set.bonus.type === 'armor') {
      result.armorFlat += value;
    } else {
      result.poisonResist += value;
    }
  }
  return result;
}

/**
 * Visual weight class for the player armor atlases. A completed set is
 * authoritative; loose armor falls back to the best torso value.
 */
export function resolveArmorClass(
  equipped: EquippedEntry[],
  items: Item[],
  bonuses: ArmorSetBonuses,
): ArmorWeightClass | null {
  if (bonuses.active.length > 0) return bonuses.active[0].weightClass;
  const byId = new Map(items.map((item) => [item.id, item]));
  let torso = 0;
  let armorPieces = 0;
  let heavyTag = false;
  let lightTag = false;
  for (const entry of equipped) {
    if (entry.slot === 'weapon') continue;
    const item = byId.get(entry.itemId);
    if (!item || item.type !== 'armor') continue;
    armorPieces += 1;
    heavyTag ||= item.tags.includes('heavy');
    lightTag ||= item.tags.includes('light') || item.tags.includes('stealth');
    torso = Math.max(torso, qualityArmor(item.armor, entry.quality).torso);
  }
  if (armorPieces === 0) return null;
  if (heavyTag) return 'heavy';
  if (lightTag) return 'light';
  if (torso >= 80) return 'heavy';
  if (torso >= 30) return 'medium';
  return 'light';
}

