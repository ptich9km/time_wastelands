// v0.11: out-of-battle radiation.
//
// TZ radiation is a per-minute HP range shown as "Danger: min - max HP/min".
// Armor and perks provide percentage protection. Radiation may bring a
// character down to 1 HP but must never kill them; that is a deliberate
// difference from the original client's radiation-death message.

import type Database from 'better-sqlite3';
import type { Item } from '../../schemas/items';
import type { RadiationRange } from '../../schemas/world';
import type { Perk } from '../../schemas/perks';
import { getEquipped } from '../../db/inventory-repo';
import { QUALITY_ARMOR_MULT, normalizeQuality, type ItemQuality } from '../items/quality';
import { getCharacterPerks, getPerkBonuses } from './perk';
import { armorPlateRadiationProtection } from '../items/armor-plates';

/** Fallback for the 131 legacy armor rows that predate the explicit field. */
export function armorRadiationProtection(
  item: Item,
  quality: ItemQuality = 'common',
): number {
  if (item.type !== 'armor') return 0;
  const base = item.radiationProtection !== undefined
    ? item.radiationProtection
    : Math.min(20, Math.max(1, Math.round(1 + item.level * 1.2)));
  const mult = QUALITY_ARMOR_MULT[normalizeQuality(quality)] ?? 1;
  return Math.max(0, Math.round(base * mult));
}

export function getRadiationProtection(
  db: Database.Database,
  items: Item[],
  perks: Perk[],
): number {
  const byId = new Map(items.map((item) => [item.id, item]));
  let gear = 0;
  for (const row of getEquipped(db)) {
    const item = byId.get(row.itemId);
    if (!item) continue;
    gear += armorRadiationProtection(item, row.quality);
    if (item.type === 'armor') {
      gear += armorPlateRadiationProtection({
        accuracy: row.upgradeAccuracy,
        magazine: row.upgradeMagazine,
        range: row.upgradeRange,
      });
    }
  }
  const taken = getCharacterPerks(db);
  const perk = getPerkBonuses(taken, perks).radiationResist;
  return Math.max(0, Math.min(100, Math.round(gear + perk)));
}

export function radiationDamage(
  range: RadiationRange | undefined,
  protection: number,
  rng: () => number = Math.random,
): number {
  if (!range || range.max <= 0 || protection >= 100) return 0;
  const min = Math.max(0, Math.min(range.min, range.max));
  const max = Math.max(min, range.max);
  const raw = min + Math.floor(rng() * (max - min + 1));
  if (raw <= 0) return 0;
  return Math.max(1, Math.round(raw * (1 - protection / 100)));
}
