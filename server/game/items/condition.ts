// v0.5: per-instance weapon and armor condition.
// A repair restores the current durability but permanently lowers the
// instance's maximum; 10 repairs leave it at the configured floor (10% by
// default), where it still works but jams and loses accuracy/damage/range.

import type { ItemConditionConfig } from '../../schemas/battle_config';
import type { ArmorItem, Item, WeaponItem } from '../../schemas/items';
import { QUALITY_ARMOR_MULT, qualityArmor, normalizeQuality, type ItemQuality } from './quality';
import { specialVariantState, weaponUpgradeFamily } from './upgrades';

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
  const family = weaponUpgradeFamily(weapon);
  const critical = isCriticalCondition(condition, config);
  // v1.70: family-specific slots. Melee sharpening and the energy damage
  // lens/accumulator both live in `damage`; the energy range lens/accelerator
  // lives in `accuracy`. Firearms use `accuracy` as muzzle accuracy.
  const damageLevel =
    family === 'melee' || family === 'laser' || family === 'plasma'
      ? Math.max(0, condition.damage)
      : 0;
  const specialRangeLevel =
    family === 'laser' || family === 'plasma'
      ? specialVariantState(condition).range
      : 0;
  const magazineLevel =
    family === 'firearm' || family === 'laser' || family === 'plasma'
      ? Math.max(0, condition.magazine)
      : 0;
  const scopeLevel = family === 'melee' ? 0 : Math.max(0, condition.range);
  const damageUpgradeMult =
    1 + (damageLevel * config.upgrades.damagePerLevel) / 100;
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
    range: Math.max(
      1,
      weapon.range +
        scopeLevel * config.upgrades.rangePerLevel +
        specialRangeLevel * config.upgrades.rangePerLevel -
        rangeDelta,
    ),
    charges:
      weapon.charges !== undefined
        ? weapon.charges + magazineLevel * config.upgrades.magazinePerLevel
        : undefined,
  };
}

export function weaponAccuracyBonus(
  condition: ItemCondition | undefined,
  config: ItemConditionConfig,
  weapon?: Pick<WeaponItem, 'weaponCategory' | 'tags'>,
): number {
  if (!condition) return 0;
  // Without a weapon argument assume a firearm (legacy callers/tests). Energy
  // weapons store their range-boost variant in `accuracy`, so it must never
  // leak into hit chance.
  if (weapon && weaponUpgradeFamily(weapon) !== 'firearm') return 0;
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
  // v1.96.2: three-band armor condition — green (>= worn ratio) is full
  // strength, yellow is a light penalty, red is a heavy one. Bands are config
  // values (battle.json), not code constants.
  const ratio = conditionRatio(condition);
  const mult =
    ratio >= config.armorWornRatio
      ? 1
      : ratio >= config.armorDamagedRatio
        ? config.armorWornMult
        : config.armorDamagedMult;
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

/**
 * v1.86: material cost of a city service, scaled by the item's character gate.
 *
 * Repair used to charge one flat scrap_metal and one upgrade slot one scrap
 * plus one polymer, whatever the item was. Since durability wear is permanent
 * (signature rule), service is the one always-needed sink in the game — with a
 * flat price it could never absorb the resource flow that level 7+ combat
 * produces, so stacks only grew. The band table in `battle.json`
 * (`itemCondition.materialBands`) gives each gate its own materials, and the
 * wear multiplier makes heavily damaged gear cost more than a top-up.
 */
export interface ResourceCost {
  itemId: string;
  qty: number;
}

/** The last band whose `minLevel` the item gate reached. */
export function materialBand(gate: number, config: ItemConditionConfig) {
  const bands = config.materialBands ?? [];
  if (bands.length === 0) return null;
  const sorted = [...bands].sort((a, b) => a.minLevel - b.minLevel);
  let chosen = sorted[0]!;
  for (const band of sorted) {
    if (gate >= band.minLevel) chosen = band;
  }
  return chosen;
}

function scaledCosts(entries: ResourceCost[], multiplier: number): ResourceCost[] {
  return entries.map((entry) => ({ itemId: entry.itemId, qty: Math.max(1, entry.qty * multiplier) }));
}

/** Soft goods (armor, backpacks) are sewn; hard goods (weapons) are machined. */
function isSewnItem(item: Item): boolean {
  return item.type === 'armor' || item.type === 'backpack';
}

/**
 * Materials for one repair of this instance. The multiplier is
 * ×⌈missing durability / repairWearDivisor⌉, so a piece brought back from half
 * broken costs more than a top-up.
 */
export function repairResourceCost(
  item: Item,
  condition: Pick<ItemCondition, 'current' | 'max'>,
  config: ItemConditionConfig,
): ResourceCost[] {
  const band = materialBand(item.requirements?.level ?? 1, config);
  const entries = band
    ? isSewnItem(item) ? band.repairArmor : band.repairWeapon
    : (config.repairResources ?? []);
  if (entries.length === 0) return [];
  const missing = Math.max(0, condition.max - condition.current);
  const multiplier = Math.max(1, Math.ceil(missing / (config.repairWearDivisor ?? 30)));
  return scaledCosts(entries, multiplier);
}

/** Materials for the next upgrade level of a weapon slot. */
export function upgradeResourceCost(item: Item, config: ItemConditionConfig): ResourceCost[] {
  const band = materialBand(item.requirements?.level ?? 1, config);
  return band ? band.upgradeSlot : (config.upgradeResources ?? []);
}

/** Materials for installing or re-rolling one armor plate. */
export function plateResourceCost(item: Item, config: ItemConditionConfig): ResourceCost[] {
  const band = materialBand(item.requirements?.level ?? 1, config);
  return band ? band.plate : (config.upgradeResources ?? []);
}
