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

// v0.88: graded material drops. Base RESOURCE_IDS keeps the old five rolls and
// pity keys; metal/leather spreads add higher-grade items on top.
export const GRADED_METAL_IDS = ['scrap_metal', 'steel_ingot', 'heavy_alloy'] as const;
export const GRADED_LEATHER_IDS = ['leather', 'leather_medium', 'leather_heavy'] as const;
export const CRAFT_MATERIAL_IDS = [
  'leather_medium',
  'leather_heavy',
  'steel_ingot',
  'heavy_alloy',
  'resin',
  'coal',
] as const;
export const ALL_RESOURCE_ITEM_IDS = [
  ...RESOURCE_IDS,
  ...CRAFT_MATERIAL_IDS,
  'leather',
] as const;
export type MaterialDropId =
  | ResourceId
  | (typeof GRADED_METAL_IDS)[number]
  | (typeof GRADED_LEATHER_IDS)[number];

export interface ResourceDrop {
  itemId: MaterialDropId;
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

/** Band index: 0 = levels 1..6, 1 = 7..14, 2 = 15+. */
function materialBand(level: number): 0 | 1 | 2 {
  if (level <= 6) return 0;
  if (level <= 14) return 1;
  return 2;
}

/**
 * Metal quality spread. Low-level mobs mostly drop scrap; mid-level mobs add
 * steel; high-level mobs spread between all three grades. Danger (elite,
 * golden, boss) shifts mass upward.
 */
export function metalGradeFor(
  level: number,
  danger = 0,
  rng: () => number = Math.random,
): (typeof GRADED_METAL_IDS)[number] {
  const band = materialBand(level);
  const hazard = Math.min(0.35, danger * 0.04);
  const heavyBase = band === 0 ? 0.02 : band === 1 ? 0.05 : 0.25;
  const steelBase = band === 0 ? 0.10 : band === 1 ? 0.30 : 0.45;
  const heavy = Math.min(0.6, heavyBase + hazard * 0.2);
  const steel = Math.min(0.7 - heavy, steelBase + hazard * 0.5);
  const scrap = Math.max(0.05, 1 - steel - heavy);
  const total = scrap + steel + heavy;
  const roll = rng() * total;
  if (roll < scrap) return GRADED_METAL_IDS[0];
  if (roll < scrap + steel) return GRADED_METAL_IDS[1];
  return GRADED_METAL_IDS[2];
}

/** Leather grade follows the mob's level band (simple / medium / heavy). */
export function leatherGradeFor(
  level: number,
  danger = 0,
  rng: () => number = Math.random,
): (typeof GRADED_LEATHER_IDS)[number] {
  let band = materialBand(level);
  if (band < 2 && danger >= 5 && rng() < 0.25) band += 1;
  return GRADED_LEATHER_IDS[band];
}

function isLeatherMob(mob: Mob): boolean {
  const tags = mob.tags;
  return (
    tags.includes('animal') ||
    tags.includes('insect') ||
    tags.includes('rodent') ||
    tags.includes('bear') ||
    tags.includes('dog')
  );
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
    if (itemId === 'scrap_metal') {
      // v0.88: metal drops carry the quality spread.
      drops.push({
        itemId: metalGradeFor(mob.level, danger, rng),
        qty: Math.max(1, qty),
      });
    } else {
      drops.push({ itemId, qty: Math.max(1, qty) });
    }
  }
  // v0.88: animals also yield hides/leather of their level band; higher
  // grades are not craft-only.
  if (isLeatherMob(mob)) {
    const leatherChance = Math.min(
      0.7,
      (0.35 + mob.level * 0.01 + danger * 0.02) * dropMult,
    );
    if (rng() < leatherChance) {
      const grade = leatherGradeFor(mob.level, danger, rng);
      const leatherQty = 1 + Math.floor((mob.level + danger) / 9);
      drops.push({ itemId: grade, qty: Math.max(1, leatherQty) });
    }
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
