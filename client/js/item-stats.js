// Shared item stat formatting for the inventory, shop and character doll.
// Armor is stored as four hit-zone values (head/torso/arms/legs), while the
// character has five clothing slots; labels must never collapse into "0/3/1/0".

import { t } from './i18n.js';

/**
 * @typedef {'head' | 'torso' | 'arms' | 'legs'} ArmorZone
 * @typedef {Record<ArmorZone, number>} ArmorValues
 * @typedef {object} ItemLike
 * @property {string} [id]
 * @property {string} [type]
 * @property {number} [level]
 * @property {number} [armorLevel]
 * @property {{ level?: number }} [requirements]
 * @property {Partial<ArmorValues>} [armor]
 * @property {{ min: number, max: number }} [damage]
 * @property {number} [burst]
 * @property {number} [apCost]
 * @property {number} [range]
 * @property {number} [charges]
 * @property {number} [pellets]
 * @property {string[]} [tags]
 * @property {string} [weaponCategory]
 * @property {Partial<ArmorValues>} [energyArmor]
 * @property {number} [radiationProtection]
 * @property {{ cells: number, capacityKg: number, loadReduction?: number }} [backpack]
 */

/** @type {ArmorZone[]} */
export const ARMOR_ZONES = ['head', 'torso', 'arms', 'legs'];

/**
 * Character level required to wear the item (not the 1-8 shop tier).
 * @param {ItemLike | null | undefined} item
 * @returns {number}
 */
export function requiredLevel(item) {
  const value = item?.requirements?.level ?? item?.level;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * True when the character's level is below the item's required wear level.
 * @param {ItemLike | null | undefined} item
 * @param {number | null | undefined} characterLevel
 * @returns {boolean}
 */
export function isOverLevel(item, characterLevel) {
  const need = requiredLevel(item);
  const level = Number(characterLevel);
  return need > 0 && Number.isFinite(level) && level > 0 && need > level;
}

/**
 * "Голова 0 · Торс 3 · Руки 1 · Ноги 0"
 * @param {Partial<ArmorValues> | null | undefined} armor
 * @param {Partial<ArmorValues> | null | undefined} [baseArmor]
 * @returns {string}
 */
export function armorCoverageText(armor, baseArmor = null) {
  return ARMOR_ZONES
    .map((zone) => {
      const value = armor?.[zone] ?? 0;
      return `${t(`ui.battle.zone.${zone}`)} ${value}${statDelta(value, baseArmor?.[zone])}`;
    })
    .join(' · ');
}

/**
 * Compact signed delta for a single stat: " (+1)", " (-2)", or "".
 * @param {number} value
 * @param {number | null | undefined} base
 * @returns {string}
 */
export function statDelta(value, base) {
  if (typeof base !== 'number' || !Number.isFinite(base) || !Number.isFinite(value) || value === base) {
    return '';
  }
  const delta = value - base;
  return ` (${delta > 0 ? '+' : ''}${delta})`;
}

/**
 * @param {number} min
 * @param {number} max
 * @param {number | null | undefined} baseMin
 * @param {number | null | undefined} baseMax
 * @returns {string}
 */
function damageDelta(min, max, baseMin, baseMax) {
  if (typeof baseMin !== 'number' || typeof baseMax !== 'number') return '';
  if (!Number.isFinite(baseMin) || !Number.isFinite(baseMax)) return '';
  const dMin = min - baseMin;
  const dMax = max - baseMax;
  if (dMin === 0 && dMax === 0) return '';
  if (dMin === dMax) return ` (${dMin > 0 ? '+' : ''}${dMin})`;
  return ` (${dMin > 0 ? '+' : ''}${dMin}/${dMax > 0 ? '+' : ''}${dMax})`;
}

/**
 * @param {number} min
 * @param {number} max
 * @param {number | null | undefined} baseMin
 * @param {number | null | undefined} baseMax
 * @returns {string}
 */
export function damageDeltaText(min, max, baseMin, baseMax) {
  return damageDelta(min, max, baseMin, baseMax);
}

/**
 * "Урон 11–18 · ×2 · 10 ОД · 5 гекс."
 * @param {ItemLike | null | undefined} item
 * @param {ItemLike | null | undefined} [baseItem]
 * @returns {string}
 */
export function combatStatsText(item, baseItem = null) {
  if (!item?.damage) return '';
  const parts = [
    `${t('ui.item.damage', { min: item.damage.min, max: item.damage.max })}${
      baseItem?.damage
        ? damageDelta(item.damage.min, item.damage.max, baseItem.damage.min, baseItem.damage.max)
        : ''
    }`,
  ];
  if ((item.burst ?? 1) > 1) parts.push(t('ui.item.burst', { n: item.burst ?? 0 }));
  if ((item.pellets ?? 1) > 1) parts.push(t('ui.item.pellets', { n: item.pellets ?? 1 }));
  if (item.apCost) parts.push(t('ui.item.ap', { n: item.apCost }));
  if (item.range) {
    parts.push(
      `${t('ui.item.range', { n: item.range })}${statDelta(item.range, baseItem?.range)}`,
    );
  }
  const tags = item.tags ?? [];
  if (tags.includes('plasma')) parts.push(t('ui.item.ammo_effect.plasma'));
  else if (tags.includes('gauss')) parts.push(t('ui.item.ammo_effect.gauss'));
  else if (tags.includes('laser')) parts.push(t('ui.item.ammo_effect.laser'));
  return parts.join(' · ');
}

/**
 * Backpack cells, capacity and load reduction in one compact line.
 * @param {ItemLike | null | undefined} item
 * @param {ItemLike | null | undefined} [baseItem]
 * @returns {string}
 */
export function backpackStatsText(item, baseItem = null) {
  if (item?.type !== 'backpack' || !item.backpack) return '';
  const capacity = `${t('ui.item.backpack.capacity', {
    kg: item.backpack.capacityKg,
  })}${statDelta(item.backpack.capacityKg, baseItem?.backpack?.capacityKg)}`;
  return [
    t('ui.item.level', { level: item.level ?? 0 }),
    t('ui.item.backpack.cells', { n: item.backpack.cells }),
    capacity,
    t('ui.item.backpack.load', {
      percent: Math.round((item.backpack.loadReduction ?? 0) * 100),
    }),
  ].join(' · ');
}

/**
 * One compact line for a shop row or a doll slot.
 * @param {ItemLike | null | undefined} item
 * @param {ItemLike | null | undefined} [baseItem]
 * @returns {string}
 */
export function itemStatsText(item, baseItem = null) {
  if (item?.type === 'backpack') {
    return backpackStatsText(item, baseItem);
  }
  if (item?.type === 'armor' && item.armor) {
    const coverage = armorCoverageText(item.armor, baseItem?.armor);
    const level = requiredLevel(item) || item.armorLevel;
    const parts = [level ? `${t('ui.item.level', { level })} · ${coverage}` : coverage];
    if (item.energyArmor) {
      parts.push(
        `${t('ui.item.energy_armor')} ${armorCoverageText(item.energyArmor, baseItem?.energyArmor)}`,
      );
    }
    if (item.radiationProtection !== undefined) {
      parts.push(t('ui.item.radiation_armor', { n: item.radiationProtection }));
    }
    return parts.join(' · ');
  }
  if ((item?.type === 'weapon' || item?.type === 'throwable') && item.damage) {
    return combatStatsText(item, baseItem);
  }
  return '';
}

/**
 * True when an instance is above its raw definition (green UI marker).
 * @param {ItemLike | null | undefined} item
 * @param {ItemLike | null | undefined} baseItem
 * @returns {boolean}
 */
export function statBuffed(item, baseItem) {
  if (!item || !baseItem) return false;
  if (item.type === 'weapon') {
    if ((item.range ?? 0) > (baseItem.range ?? 0)) return true;
    if ((item.charges ?? 0) > (baseItem.charges ?? 0)) return true;
    if ((item.damage?.max ?? 0) > (baseItem.damage?.max ?? 0)) return true;
    if ((item.damage?.min ?? 0) > (baseItem.damage?.min ?? 0)) return true;
    return false;
  }
  if (item.type === 'armor') {
    return ARMOR_ZONES.some(
      (zone) =>
        (item.armor?.[zone] ?? 0) > (baseItem.armor?.[zone] ?? 0) ||
        (item.energyArmor?.[zone] ?? 0) > (baseItem.energyArmor?.[zone] ?? 0),
    ) || (item.radiationProtection ?? 0) > (baseItem.radiationProtection ?? 0);
  }
  if (item.type === 'backpack') {
    return (item.backpack?.capacityKg ?? 0) > (baseItem.backpack?.capacityKg ?? 0);
  }
  return false;
}

/**
 * True when an instance is below its raw definition (red UI marker).
 * @param {ItemLike | null | undefined} item
 * @param {ItemLike | null | undefined} baseItem
 * @returns {boolean}
 */
export function statDebuffed(item, baseItem) {
  if (!item || !baseItem) return false;
  if (item.type === 'weapon') {
    if ((item.range ?? 0) < (baseItem.range ?? 0)) return true;
    if ((item.charges ?? 0) < (baseItem.charges ?? 0)) return true;
    if ((item.damage?.max ?? 0) < (baseItem.damage?.max ?? 0)) return true;
    if ((item.damage?.min ?? 0) < (baseItem.damage?.min ?? 0)) return true;
    return false;
  }
  if (item.type === 'armor') {
    return ARMOR_ZONES.some(
      (zone) =>
        (item.armor?.[zone] ?? 0) < (baseItem.armor?.[zone] ?? 0) ||
        (item.energyArmor?.[zone] ?? 0) < (baseItem.energyArmor?.[zone] ?? 0),
    ) || (item.radiationProtection ?? 0) < (baseItem.radiationProtection ?? 0);
  }
  if (item.type === 'backpack') {
    return (item.backpack?.capacityKg ?? 0) < (baseItem.backpack?.capacityKg ?? 0);
  }
  return false;
}

/**
 * v0.40: armor layers add up. A coat over a vest protects with both, matching
 * the engine (`zoneArmorValue` sums the same effective values) and TimeZero:
 * every piece that covers a zone contributes, instead of the old best-piece
 * model where four of the five slots were cosmetic.
 */
/**
 * @param {ItemLike[]} items
 * @returns {ArmorValues}
 */
export function armorTotals(items) {
  /** @type {ArmorValues} */
  const totals = { head: 0, torso: 0, arms: 0, legs: 0 };
  for (const item of items) {
    if (item?.type !== 'armor' || !item.armor) continue;
    for (const zone of ARMOR_ZONES) {
      totals[zone] += item.armor[zone] ?? 0;
    }
  }
  return totals;
}
