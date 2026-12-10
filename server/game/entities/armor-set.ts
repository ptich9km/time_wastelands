// v0.6 armor sets: every set has five pieces and grants tiered bonuses.
// v0.9: the tiers unlock at 3/4/5 equipped pieces of the SAME set. Quality is an
// instance property, so a mixed set uses its LOWEST quality for the bonus; the
// per-piece armor values still scale with their own quality.

import type Database from 'better-sqlite3';
import type {
  ArmorSet,
  ArmorSetStat,
  ArmorSetTierType,
  ArmorSetsFile,
} from '../../schemas/armor-sets';
import type { Item } from '../../schemas/items';
import { getEquipped, type EquippedEntry } from '../../db/inventory-repo';
import { qualityArmor } from '../items/quality';
import { QUALITY_RANK, normalizeQuality, type ItemQuality } from '../items/quality';

export type ArmorSetStatKey = ArmorSetStat;

export type ArmorWeightClass = 'light' | 'medium' | 'heavy';

export interface ActiveArmorSetTier {
  pieces: 3 | 4 | 5;
  type: ArmorSetTierType;
  stat?: ArmorSetStatKey;
  value: number;
}

export interface ActiveArmorSet {
  id: string;
  nameKey: string;
  quality: ItemQuality;
  weightClass: ArmorWeightClass;
  /** Equipped pieces of this set (0..5). */
  pieces: number;
  /** Tiers earned at the current piece count. */
  tiers: ActiveArmorSetTier[];
}

export interface ArmorSetBonuses {
  active: ActiveArmorSet[];
  stats: Partial<Record<ArmorSetStatKey, number>>;
  armorFlat: number;
  poisonResist: number;
  hpFlat: number;
  apFlat: number;
  dodgeFlat: number;
  // v0.42 profession sets. Multipliers default to 1, discounts to 0.
  psiMaxFlat: number;
  psiDamageMult: number;
  psiHealMult: number;
  repairDiscount: number;
  upgradeDiscount: number;
}

export function emptyArmorSetBonuses(): ArmorSetBonuses {
  return {
    active: [],
    stats: {},
    armorFlat: 0,
    poisonResist: 0,
    hpFlat: 0,
    apFlat: 0,
    dodgeFlat: 0,
    psiMaxFlat: 0,
    psiDamageMult: 1,
    psiHealMult: 1,
    repairDiscount: 0,
    upgradeDiscount: 0,
  };
}

// Only AP and the five-piece stat scale with quality, and they cap at +2 so a
// purple set stays inside the documented +1..+2 band. HP, dodge and armor are
// fixed because the armor pieces themselves already scale with quality.
const QUALITY_TIER_TYPES = new Set<ArmorSetTierType>(['ap', 'stat']);
const QUALITY_TIER_MAX = 2;

function tierValue(type: ArmorSetTierType, base: number, quality: ItemQuality): number {
  if (!QUALITY_TIER_TYPES.has(type) || quality === 'common') return base;
  return Math.min(QUALITY_TIER_MAX, base + 1);
}

/**
 * Reads the equipped rows and returns every set with at least three pieces.
 * Callers pass the loaded `data/armor-sets.json`; an empty/undefined catalog is
 * a no-op so old test fixtures keep working.
 */
export function getArmorSetBonuses(
  db: Database.Database,
  data?: ArmorSetsFile,
  equipped: EquippedEntry[] = getEquipped(db),
): ArmorSetBonuses {
  const result = emptyArmorSetBonuses();
  if (!data || data.sets.length === 0) return result;

  const byItem = new Map<string, ArmorSet>();
  for (const set of data.sets) {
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

  for (const set of data.sets) {
    const rows = pieces.get(set.id) ?? [];
    if (rows.length < 3) continue;
    // A mixed set takes the weakest equipped piece. All five is not required.
    const quality = rows.reduce<ItemQuality>((lowest, row) => {
      const q = normalizeQuality(row.quality);
      return QUALITY_RANK[q] < QUALITY_RANK[lowest] ? q : lowest;
    }, 'purple');
    const template = set.tiers ?? data.tiers[set.weightClass];
    const tiers: ActiveArmorSetTier[] = [];
    for (const tier of template) {
      if (tier.pieces > rows.length) continue;
      const value = tierValue(tier.type, tier.value, quality);
      tiers.push({
        pieces: tier.pieces,
        type: tier.type,
        ...(tier.type === 'stat' ? { stat: set.stat } : {}),
        value,
      });
      if (tier.type === 'stat') {
        result.stats[set.stat] = (result.stats[set.stat] ?? 0) + value;
      } else if (tier.type === 'armor') {
        result.armorFlat += value;
      } else if (tier.type === 'hp') {
        result.hpFlat += value;
      } else if (tier.type === 'ap') {
        result.apFlat += value;
      } else if (tier.type === 'dodge') {
        result.dodgeFlat += value;
      } else if (tier.type === 'psi_max_flat') {
        result.psiMaxFlat += value;
      } else if (tier.type === 'psi_damage_mult') {
        result.psiDamageMult *= value;
      } else if (tier.type === 'psi_heal_mult') {
        result.psiHealMult *= value;
      } else if (tier.type === 'repair_discount') {
        result.repairDiscount += value;
      } else if (tier.type === 'upgrade_discount') {
        result.upgradeDiscount += value;
      }
    }
    result.active.push({
      id: set.id,
      nameKey: set.nameKey,
      quality,
      weightClass: set.weightClass,
      pieces: rows.length,
      tiers,
    });
  }
  return result;
}

/**
 * Visual weight class for the player armor atlases. A partially completed set
 * is authoritative from three pieces; loose armor falls back to the best torso.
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
