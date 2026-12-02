// Shared item stat formatting for the inventory, shop and character doll.
// Armor is stored as four hit-zone values (head/torso/arms/legs), while the
// character has five clothing slots; labels must never collapse into "0/3/1/0".

import { t } from './i18n.js';

export const ARMOR_ZONES = ['head', 'torso', 'arms', 'legs'];

/** "Голова 0 · Торс 3 · Руки 1 · Ноги 0" */
export function armorCoverageText(armor) {
  return ARMOR_ZONES
    .map((zone) => `${t(`ui.battle.zone.${zone}`)} ${armor?.[zone] ?? 0}`)
    .join(' · ');
}

/** "Урон 11–18 · ×2 · 10 ОД · 5 гекс." */
export function combatStatsText(item) {
  if (!item?.damage) return '';
  const parts = [t('ui.item.damage', { min: item.damage.min, max: item.damage.max })];
  if ((item.burst ?? 1) > 1) parts.push(t('ui.item.burst', { n: item.burst }));
  if (item.apCost) parts.push(t('ui.item.ap', { n: item.apCost }));
  if (item.range) parts.push(t('ui.item.range', { n: item.range }));
  return parts.join(' · ');
}

/** One compact line for a shop row or a doll slot. */
export function itemStatsText(item) {
  if (item?.type === 'armor' && item.armor) {
    const coverage = armorCoverageText(item.armor);
    const level = item.level ?? item.armorLevel;
    return level ? `${t('ui.item.level', { level })} · ${coverage}` : coverage;
  }
  if ((item?.type === 'weapon' || item?.type === 'throwable') && item.damage) {
    return combatStatsText(item);
  }
  return '';
}

/** Best equipped armor value per hit zone (layers overlap, they do not add). */
export function armorTotals(items) {
  const totals = { head: 0, torso: 0, arms: 0, legs: 0 };
  for (const item of items) {
    if (item?.type !== 'armor' || !item.armor) continue;
    for (const zone of ARMOR_ZONES) {
      totals[zone] = Math.max(totals[zone], item.armor[zone] ?? 0);
    }
  }
  return totals;
}
