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

const WEAPON_CHANCE = 0.15;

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

  // Gear reward: a clothing part of (player level - 1); rarely a weapon.
  const targetLevel = Math.max(1, characterLevel - 1);
  const gate = (item: Item) => levelOf(item) <= targetLevel + 1;
  const armorPool = items.filter((i) => i.type === 'armor' && gate(i));
  const weaponPool = items.filter((i) => i.type === 'weapon' && gate(i));
  const wantWeapon = weaponPool.length > 0 && rng() < WEAPON_CHANCE;
  const basePool = wantWeapon ? weaponPool : armorPool.length ? armorPool : weaponPool;
  const pool = closestByLevel(basePool, targetLevel);
  if (pool.length && canFitEntries(db, [{ itemId: pool[0].id, qty: 1 }], items).ok) {
    const pick = pool[Math.floor(rng() * pool.length)];
    addItem(db, pick.id, 1, null, [], true);
    reward.item = serializeItem(pick, 1);
  } else if (pool.length) {
    reward.overflow = true;
  }
  return reward;
}
