// v0.6 armor quality: the same item definition can be an instance of four
// qualities. Crafted and shop gear stays common; boss/golden/military sources
// roll blue, yellow or purple and scale both the armor values and the set bonus.

import type { ZoneArmor } from '../../schemas/common';

export const ITEM_QUALITIES = ['common', 'blue', 'yellow', 'purple'] as const;
export type ItemQuality = (typeof ITEM_QUALITIES)[number];

export const QUALITY_ARMOR_MULT: Record<ItemQuality, number> = {
  common: 1,
  blue: 1.15,
  yellow: 1.3,
  purple: 1.5,
};

/** Added to the numeric set bonus. Purple is the chase tier, not the baseline. */
export const QUALITY_BONUS_ADD: Record<ItemQuality, number> = {
  common: 0,
  blue: 1,
  yellow: 2,
  purple: 3,
};

export const QUALITY_RANK: Record<ItemQuality, number> = {
  common: 0,
  blue: 1,
  yellow: 2,
  purple: 3,
};

export function isItemQuality(value: unknown): value is ItemQuality {
  return typeof value === 'string' && (ITEM_QUALITIES as readonly string[]).includes(value);
}

export function normalizeQuality(value: unknown): ItemQuality {
  return isItemQuality(value) ? value : 'common';
}

/** Effective armor per hit zone for one instance. */
export function qualityArmor(armor: ZoneArmor, quality: ItemQuality): ZoneArmor {
  const mult = QUALITY_ARMOR_MULT[quality];
  if (mult === 1) return { ...armor };
  return {
    head: Math.round(armor.head * mult),
    torso: Math.round(armor.torso * mult),
    arms: Math.round(armor.arms * mult),
    legs: Math.round(armor.legs * mult),
  };
}

export type QualitySource = 'boss' | 'golden' | 'military';

/** One roll per armor drop. Military rewards use a rank instead of this table. */
export function rollQuality(source: QualitySource, rng: () => number = Math.random): ItemQuality {
  const roll = rng();
  if (source === 'boss') {
    return roll < 0.5 ? 'blue' : roll < 0.85 ? 'yellow' : 'purple';
  }
  if (source === 'golden') {
    return roll < 0.55 ? 'blue' : roll < 0.9 ? 'yellow' : 'purple';
  }
  return roll < 0.4 ? 'blue' : roll < 0.9 ? 'yellow' : 'purple';
}

/** Enlistment-office rank 0..5. Higher ranks never drop below yellow at 4+. */
export function rollMilitaryQuality(rank: number, rng: () => number = Math.random): ItemQuality {
  if (rank >= 5) return 'purple';
  if (rank >= 4) return rng() < 0.7 ? 'yellow' : 'purple';
  if (rank >= 2) return rng() < 0.6 ? 'yellow' : 'blue';
  return 'blue';
}
