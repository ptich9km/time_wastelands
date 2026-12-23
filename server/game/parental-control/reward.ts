import type Database from 'better-sqlite3';
import { addItem } from '../../db/inventory-repo';
import { canFitEntries } from '../items/capacity';
import type { Item } from '../../schemas/items';

export interface ParentalReward {
  resources: Array<{ itemId: string; qty: number; nameKey: string; iconImage?: string }>;
  item: { itemId: string; qty: number; nameKey: string; iconImage?: string } | null;
  overflow: boolean;
}

const BASE_RESOURCES = ['scrap_metal', 'polymer', 'wood', 'sulfur', 'thread'] as const;

const WEAPON_CHANCE = 0.02;
const ARMOR_CHANCE = 0.1;

function levelOf(item: Item): number {
  return item.requirements?.level ?? 1;
}

/** Items whose gate is closest to the target level (exact matches first). */
function closestByLevel(pool: Item[], targetLevel: number): Item[] {
  if (!pool.length) return pool;
  const best = Math.min(...pool.map((item) => Math.abs(levelOf(item) - targetLevel)));
  return pool.filter((item) => Math.abs(levelOf(item) - targetLevel) === best);
}

function serializeItem(item: Item, qty: number) {
  return {
    itemId: item.id,
    qty,
    nameKey: item.nameKey,
    iconImage: item.iconImage,
  };
}

export function grantParentalReward(
  db: Database.Database,
  items: Item[],
  characterLevel: number,
  rng: () => number = Math.random,
): ParentalReward {
  const reward: ParentalReward = { resources: [], item: null, overflow: false };

  // Raw craft resources: 2 distinct kinds, 2-4 units each.
  const chosen = new Set<string>();
  while (chosen.size < 2) {
    chosen.add(BASE_RESOURCES[Math.floor(rng() * BASE_RESOURCES.length)]);
  }
  const resourceEntries = [...chosen].map((itemId) => ({
    itemId,
    qty: 2 + Math.floor(rng() * 3),
  }));
  if (canFitEntries(db, resourceEntries, items).ok) {
    for (const entry of resourceEntries) {
      const item = items.find((i) => i.id === entry.itemId);
      if (!item) continue;
      addItem(db, entry.itemId, entry.qty);
      reward.resources.push(serializeItem(item, entry.qty));
    }
  } else {
    reward.overflow = true;
  }

  // Gear gift is rare (v1.75): 2% of solved tasks gift a weapon, another 10%
  // an armor piece; every other solution pays only the resources above. Gear
  // stays level appropriate: closest to (player level - 1). No armor-to-weapon
  // fallback — each band keeps its own chance.
  const targetLevel = Math.max(1, characterLevel - 1);
  const gate = (item: Item) => levelOf(item) <= targetLevel + 1;
  const roll = rng();
  const wantWeapon = roll < WEAPON_CHANCE;
  const wantArmor = !wantWeapon && roll < WEAPON_CHANCE + ARMOR_CHANCE;
  const basePool = wantWeapon
    ? items.filter((i) => i.type === 'weapon' && gate(i))
    : wantArmor
      ? items.filter((i) => i.type === 'armor' && gate(i))
      : [];
  const pool = closestByLevel(basePool, targetLevel);
  if (pool.length) {
    if (canFitEntries(db, [{ itemId: pool[0].id, qty: 1 }], items).ok) {
      const gift = pool[Math.floor(rng() * pool.length)];
      addItem(db, gift.id, 1, null, [], true);
      reward.item = serializeItem(gift, 1);
    } else {
      reward.overflow = true;
    }
  }
  return reward;
}
