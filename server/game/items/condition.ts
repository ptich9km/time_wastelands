// v0.5: per-instance weapon and armor condition.
// A repair restores the current durability but permanently lowers the
// instance's maximum; 10 repairs leave it at the configured floor (10% by
// default), where it still works but jams and loses accuracy/damage/range.

import type { ItemConditionConfig } from '../../schemas/battle_config';
import type { ArmorItem, Item, WeaponItem } from '../../schemas/items';
import { QUALITY_ARMOR_MULT, qualityArmor, normalizeQuality, type ItemQuality } from './quality';

export interface ItemCondition {
  current: number;
  max: number;
  base: number;
  accuracy: number;
  magazine: number;
  range: number;
  damage: number;
}

type Armor = Extract<Item, { type: 'armor' }>;
type ArmorSlot = keyof Armor['armor'];

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

export function conditionRatio(condition: Pick<ItemCondition, 'current' | 'base'>): number {
  return clamp(condition.current / Math.max(1, condition.base), 0, 1);
}

export function isCriticalCondition(
  condition: Pick<ItemCondition, 'current' | 'base'>,
  config: ItemConditionConfig,
): boolean {
  return conditionRatio(condition) < config.criticalRatio;
}

/**
 * Returns a copy of the weapon with the per-instance upgrades and the
 * critical-condition penalties applied. Never mutates the shared item
 * definition from data/items.json.
 */
export function effectiveWeapon(
  weapon: WeaponItem,
  condition: ItemCondition | undefined,
  config: ItemConditionConfig,
): WeaponItem {
  if (!condition) return weapon;
  const critical = isCriticalCondition(condition, config);
  // Melee upgrades sharpen/reinforce the weapon: each level adds a percentage
  // to both damage bounds (v0.78).
  const damageUpgradeMult =
    1 + (condition.damage * config.upgrades.damagePerLevel) / 100;
  const damageMult = (critical ? config.criticalDamageMult : 1) * damageUpgradeMult;
  const spreadMult = critical ? config.criticalSpreadMult : 1;
  const rangeDelta = critical ? config.criticalRangePenalty : 0;
  return {
    ...weapon,
    damage: {
      min: Math.max(1, Math.round(weapon.damage.min * damageMult)),
      max: Math.max(1, Math.round(weapon.damage.max * damageMult)),
    },
    spread: clamp(Math.round(weapon.spread * spreadMult), 0, 100),
    range: Math.max(1, weapon.range + condition.range - rangeDelta),
    charges:
      weapon.charges !== undefined ? weapon.charges + condition.magazine : undefined,
  };
}

export function weaponAccuracyBonus(
  condition: ItemCondition | undefined,
  config: ItemConditionConfig,
): number {
  if (!condition) return 0;
  return condition.accuracy * config.upgrades.accuracyPerLevel;
}

export function armorConditionValue(
  item: ArmorItem,
  zone: ArmorSlot,
  condition: ItemCondition | undefined,
  config: ItemConditionConfig,
  quality?: ItemQuality,
  damageType: 'physical' | 'energy' = 'physical',
): number {
  const base = damageType === 'energy'
    ? (item.energyArmor?.[zone] ?? item.armor[zone] ?? 0)
    : (item.armor[zone] ?? 0);
  const q = normalizeQuality(quality);
  const scaled = quality && q !== 'common'
    ? damageType === 'energy'
      ? Math.round(base * QUALITY_ARMOR_MULT[q])
      : qualityArmor(item.armor, quality)[zone]
    : base;
  if (!condition || scaled <= 0) return scaled;
  const mult = isCriticalCondition(condition, config) ? config.criticalDamageMult : 1;
  return Math.max(0, Math.round(scaled * mult));
}

export function repairCost(
  item: Item,
  condition: ItemCondition,
  config: ItemConditionConfig,
  discount = 0,
): number {
  const missing = Math.max(0, condition.max - condition.current);
  if (missing <= 0) return 0;
  const baseCost = item.price * config.repairCostFactor;
  const fraction = missing / Math.max(1, condition.max);
  return Math.max(10, Math.round(baseCost * fraction * (1 - clamp(discount, 0, 0.9))));
}

/**
 * The permanent maximum after one repair. The floor keeps the item usable at
 * the configured critical state instead of deleting it at 0.
 */
export function repairedMaxDurability(
  item: Item,
  condition: ItemCondition,
  config: ItemConditionConfig,
): number {
  const loss = Math.max(1, Math.round(item.durability * config.repairMaxLoss));
  const floor = Math.max(1, Math.round(item.durability * config.repairFloorRatio));
  return Math.max(floor, condition.max - loss);
}

export function upgradeCost(item: Item, level: number): number {
  return Math.max(25, Math.round(item.price * (0.15 + level * 0.1)));
}
