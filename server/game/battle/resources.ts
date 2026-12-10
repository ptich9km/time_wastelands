// v0.5: common wasteland resources. Every defeated mob rolls each type
// independently; the quantity grows with mob level and danger (bosses/elites/
// ranged/human/spore tags), not with a fixed loot table.

import type { Mob } from '../../schemas/mobs';

export const RESOURCE_IDS = [
  'scrap_metal',
  'polymer',
  'wood',
  'sulfur',
  'plant_fiber',
] as const;
export type ResourceId = (typeof RESOURCE_IDS)[number];

export interface ResourceDrop {
  itemId: ResourceId;
  qty: number;
}

export interface ResourceRollOptions {
  isElite?: boolean;
  isGolden?: boolean;
  // v0.6: Skillfull digger raises the chance in mines (1.05 = +5%).
  dropMultiplier?: number;
}

export type ResourceStreaks = Record<ResourceId, number>;

// After this many won fights without a given resource, the next victory forces
// one unit of it. Four Arena fights with zero wood is exactly the dry streak
// this prevents while keeping individual fights random.
export const RESOURCE_DRY_LIMIT = 3;

export function emptyResourceStreaks(): ResourceStreaks {
  return {
    scrap_metal: 0,
    polymer: 0,
    wood: 0,
    sulfur: 0,
    plant_fiber: 0,
  };
}

/** Rough danger rating used only for resource quantity/chance. */
export function mobDanger(mob: Mob, options: ResourceRollOptions = {}): number {
  let danger = 0;
  if (mob.tags.includes('boss_candidate')) danger += 4;
  if (mob.tags.includes('elite_candidate')) danger += 2;
  if (mob.tags.includes('human')) danger += 1;
  if (mob.tags.includes('ranged')) danger += 1;
  if (mob.tags.includes('spore')) danger += 1;
  if (options.isElite) danger += 2;
  if (options.isGolden) danger += 3;
  return danger;
}

function biasFor(id: ResourceId, mob: Mob): number {
  const tags = mob.tags;
  switch (id) {
    case 'scrap_metal':
      return tags.includes('human') || tags.includes('mutant') ? 0.1 : 0.02;
    case 'polymer':
      return tags.includes('human') || tags.includes('spore') ? 0.08 : 0.02;
    case 'wood':
      return tags.includes('animal') || tags.includes('human') ? 0.06 : 0.01;
    case 'sulfur':
      return tags.includes('spore') ? 0.12 : 0.01;
    case 'plant_fiber':
      // Common weeds and cloth scraps show up around animals and humans.
      return tags.includes('animal') || tags.includes('human') ? 0.1 : 0.03;
  }
}

function pickWeightedResource(mob: Mob, rng: () => number): ResourceId {
  const weights = RESOURCE_IDS.map((itemId) => ({
    itemId,
    weight: 0.1 + biasFor(itemId, mob),
  }));
  const total = weights.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = rng() * total;
  for (const entry of weights) {
    roll -= entry.weight;
    if (roll < 0) return entry.itemId;
  }
  return weights[weights.length - 1].itemId;
}

/**
 * Rolls resource drops for one defeated mob. Each resource is an independent
 * roll; the same mob can drop none, one, or several types. If every roll fails,
 * the mob still yields one random resource — Arena rats and patrol NPCs must
 * not be pelt-only dead ends.
 */
export function rollResourceDrops(
  mob: Mob,
  rng: () => number,
  options: ResourceRollOptions = {},
): ResourceDrop[] {
  const danger = mobDanger(mob, options);
  const baseChance = Math.min(
    0.7,
    0.1 + mob.level * 0.015 + danger * 0.025,
  );
  const minQty = 1 + Math.floor((mob.level + danger) / 5);
  const maxQty = Math.min(8, minQty + 1 + Math.floor(danger / 4));
  const drops: ResourceDrop[] = [];
  const dropMult = Math.max(0, options.dropMultiplier ?? 1);
  for (const itemId of RESOURCE_IDS) {
    const chance = Math.min(0.85, (baseChance + biasFor(itemId, mob)) * dropMult);
    if (rng() >= chance) continue;
    const qty = minQty + Math.floor(rng() * (maxQty - minQty + 1));
    drops.push({ itemId, qty: Math.max(1, qty) });
  }
  // Pity roll: keeps "only a rat pelt" from happening while staying random.
  if (drops.length === 0) {
    drops.push({ itemId: pickWeightedResource(mob, rng), qty: 1 });
  }
  return drops;
}

/**
 * Updates the per-resource dry streak from one victory's loot and returns the
 * forced drops. A resource present in the loot resets to zero; every absent
 * resource advances by one and at RESOURCE_DRY_LIMIT yields exactly one unit.
 * The caller persists the mutated streak map.
 */
export function applyResourcePity<T extends { itemId: string; qty: number }>(
  loot: readonly T[],
  streaks: ResourceStreaks,
): ResourceDrop[] {
  const present = new Set(loot.map((entry) => entry.itemId));
  const forced: ResourceDrop[] = [];
  for (const itemId of RESOURCE_IDS) {
    if (present.has(itemId)) {
      streaks[itemId] = 0;
      continue;
    }
    streaks[itemId] += 1;
    if (streaks[itemId] >= RESOURCE_DRY_LIMIT) {
      forced.push({ itemId, qty: 1 });
      streaks[itemId] = 0;
    }
  }
  return forced;
}
