// v0.21: set tier preview for inventory tooltips and the character paper doll.
// The workbench already renders the same lines from its own data; this helper
// keeps the two screens using the same wording.

import { t } from './i18n.js';

/**
 * @typedef {object} ArmorSetTier
 * @property {string} type
 * @property {number} value
 * @property {number} pieces
 */

/**
 * @typedef {object} ArmorSetLike
 * @property {string} [id]
 * @property {string} [stat]
 * @property {string} [weightClass]
 * @property {ArmorSetTier[]} [tiers]
 * @property {string[]} [items]
 */

/**
 * @typedef {object} ArmorSetsCatalog
 * @property {ArmorSetLike[]} [sets]
 * @property {Record<string, ArmorSetTier[]>} [tiers]
 */

/**
 * @typedef {object} ArmorSetTierEntry
 * @property {string} text
 * @property {number} pieces
 * @property {boolean} active
 */

/**
 * @typedef {object} ArmorSetPreviewEntry
 * @property {'summary' | 'tier'} kind
 * @property {string} text
 * @property {number} [pieces]
 * @property {boolean} [active]
 */

/**
 * @param {ArmorSetLike | null | undefined} set
 * @param {ArmorSetsCatalog | null | undefined} armorSets
 * @param {number} [equippedPieces]
 * @returns {ArmorSetTierEntry[]}
 */
export function setTierEntries(set, armorSets, equippedPieces = 0) {
  // Without a set there is no weight class to look up, so nothing to render.
  if (!set) return [];
  const tiers = set.tiers
    ?? (set.weightClass ? armorSets?.tiers?.[set.weightClass] : undefined)
    ?? [];
  return tiers.map((tier) => {
    const effect = tier.type === 'stat'
      ? t(`ui.stat.${set.stat}`)
      : t(`ui.set.bonus.${tier.type}`);
    let value = `+${tier.value}`;
    if (tier.type === 'psi_damage_mult' || tier.type === 'psi_heal_mult') {
      value = `+${Math.round((tier.value - 1) * 100)}%`;
    } else if (tier.type === 'repair_discount' || tier.type === 'upgrade_discount') {
      value = `−${Math.round(tier.value * 100)}%`;
    }
    return {
      text: t('ui.set.tier', {
        pieces: tier.pieces,
        effect: `${value} ${effect}`,
      }),
      pieces: tier.pieces,
      active: equippedPieces >= tier.pieces,
    };
  });
}

/**
 * @param {ArmorSetLike | null | undefined} set
 * @param {ArmorSetsCatalog | null | undefined} armorSets
 * @param {number} [equippedPieces]
 * @returns {string[]}
 */
export function setTierLines(set, armorSets, equippedPieces = 0) {
  return setTierEntries(set, armorSets, equippedPieces).map((entry) => entry.text);
}

/**
 * Preview entries with a separate summary line and active state for each tier.
 * @param {ArmorSetLike | null | undefined} set
 * @param {ArmorSetsCatalog | null | undefined} armorSets
 * @param {number} equippedPieces
 * @param {number} [totalPieces]
 * @returns {ArmorSetPreviewEntry[]}
 */
export function setPreviewEntries(set, armorSets, equippedPieces, totalPieces = 5) {
  if (!set) return [];
  return [
    {
      kind: 'summary',
      text: t('ui.craft.set_bonus.equipped', { have: equippedPieces, total: totalPieces }),
    },
    ...setTierEntries(set, armorSets, equippedPieces).map((entry) => ({
      kind: /** @type {'tier'} */ ('tier'),
      ...entry,
    })),
  ];
}

/**
 * @param {ArmorSetLike | null | undefined} set
 * @param {ArmorSetsCatalog | null | undefined} armorSets
 * @param {number} equippedPieces
 * @param {number} [totalPieces]
 * @returns {string[]}
 */
export function setPreviewLines(set, armorSets, equippedPieces, totalPieces = 5) {
  return setPreviewEntries(set, armorSets, equippedPieces, totalPieces).map(
    (entry) => entry.text,
  );
}

/**
 * @param {ArmorSetsCatalog | null | undefined} armorSets
 * @param {string | null | undefined} setId
 * @returns {ArmorSetLike | null}
 */
export function setById(armorSets, setId) {
  if (!armorSets || !setId) return null;
  return (armorSets.sets ?? []).find((entry) => entry.id === setId) ?? null;
}
