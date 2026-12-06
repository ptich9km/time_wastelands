// v0.21: set tier preview for inventory tooltips and the character paper doll.
// The workbench already renders the same lines from its own data; this helper
// keeps the two screens using the same wording.

import { t } from './i18n.js';

export function setTierLines(set, armorSets) {
  const tiers = armorSets?.tiers?.[set?.weightClass] ?? [];
  return tiers.map((tier) => {
    const effect = tier.type === 'stat'
      ? t(`ui.stat.${set.stat}`)
      : t(`ui.set.bonus.${tier.type}`);
    return t('ui.set.tier', {
      pieces: tier.pieces,
      effect: `+${tier.value} ${effect}`,
    });
  });
}

export function setPreviewLines(set, armorSets, equippedPieces, totalPieces = 5) {
  if (!set) return [];
  return [
    t('ui.craft.set_bonus.equipped', { have: equippedPieces, total: totalPieces }),
    ...setTierLines(set, armorSets),
  ];
}

export function setById(armorSets, setId) {
  if (!armorSets || !setId) return null;
  return (armorSets.sets ?? []).find((entry) => entry.id === setId) ?? null;
}
