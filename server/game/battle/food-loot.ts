// v0.70: ingredient drops from defeated NPCs. Human NPCs also carry a rare
// cooked dish; animals and spore creatures drop their own wasteland food.

import type { Mob } from '../../schemas/mobs';

export interface FoodLootDrop {
  itemId: string;
  qty: number;
}

const DISHES = ['mushroom_stew', 'root_flatbread', 'herb_tea', 'meat_stew'] as const;

export function rollFoodDrops(
  mob: Mob,
  rng: () => number,
  options: { isGolden?: boolean } = {},
): FoodLootDrop[] {
  const tags = new Set(mob.tags);
  const isHuman = tags.has('human') || tags.has('humanoid');
  const isAnimal = tags.has('animal') || tags.has('insect') || tags.has('rodent') || tags.has('bear') || tags.has('dog');
  const isSpore = tags.has('spore');
  const isRobot = tags.has('robot') || tags.has('construct');
  if (isRobot && !isHuman && !isAnimal && !isSpore) return [];

  const drops: FoodLootDrop[] = [];
  // Each defeated mob drops at most one ingredient stack, so a fight cannot
  // flood the backpack with eight different food items.
  const pool = isHuman
    ? ['clean_water', 'wild_herbs', 'edible_roots', 'wasteland_berries', 'mutant_egg', 'wild_mushroom']
    : isAnimal
      ? ['raw_meat', 'fat_grubs', 'wasteland_berries', 'wild_mushroom', 'edible_roots']
      : isSpore
        ? ['wild_mushroom', 'wild_herbs', 'edible_roots', 'wasteland_berries', 'fat_grubs']
        : [];
  if (pool.length > 0 && rng() < 0.75) {
    const itemId = pool[Math.floor(rng() * pool.length)] ?? pool[0];
    const qty = rng() < 0.25 ? 2 : 1;
    drops.push({ itemId, qty });
  }
  // A cooked dish is a rare human NPC drop.
  if (isHuman) {
    const dishChance = options.isGolden ? 0.16 : 0.04;
    if (rng() < dishChance) {
      drops.push({ itemId: DISHES[Math.floor(rng() * DISHES.length)] ?? DISHES[0], qty: 1 });
    }
  }
  if (tags.has('boss_candidate') || options.isGolden) {
    // Bosses and golden variants carry a richer basket.
    drops.push({ itemId: 'wild_mushroom', qty: 2 });
  }
  return drops;
}
