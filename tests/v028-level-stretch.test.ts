// v0.28: the 22-level equipment stretch.
//
// Equipment keeps its 8 tiers, but two numbers that used to be the same are now
// separate: `item.level` is the tier (shop bands, assortment, drop pools) and
// `gateOf(item)` is the character level needed to wear the item.
// Armour is class-staggered over three character levels per tier after the
// first; weapons use a per-category ladder, so pistols end at 6 while rifles
// run to 22.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { getShop } from '../server/db/shop-repo';
import {
  isEventOnlyItem,
  isVisibleBaseItem,
} from '../server/game/economy/shop-offers';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

const items = gameData.items.items;
const byId = new Map(items.map((item) => [item.id, item]));
const sets = gameData.armorSets?.sets ?? [];
const tierOf = (item: unknown): number => (item as { level?: number }).level ?? 0;
const gateOf = (item: unknown): number =>
  (item as { requirements?: { level?: number } }).requirements?.level ?? 0;

function armorGate(tier: number, weightClass: 'light' | 'medium' | 'heavy'): number {
  if (tier === 1) return 1;
  if (weightClass === 'light') return 3 * tier - 4;
  if (weightClass === 'medium') return 3 * tier - 3;
  return 3 * tier - 2;
}

describe('v0.28 armour stretch', () => {
  it('gates every set item by tier and weight class', () => {
    expect(sets.length).toBe(63);
    for (const set of sets) {
      expect(set.level, set.id).toBeGreaterThanOrEqual(1);
      expect(set.level, set.id).toBeLessThanOrEqual(8);
      const gate = armorGate(set.level, set.weightClass);
      for (const itemId of set.items) {
        const item = byId.get(itemId)!;
        expect(item.type, itemId).toBe('armor');
        expect(tierOf(item), itemId).toBe(set.level);
        expect(gateOf(item), itemId).toBe(gate);
      }
    }
  });

  it('lets a level-1 character wear all three tier-1 classes', () => {
    for (const weightClass of ['light', 'medium', 'heavy'] as const) {
      expect(armorGate(1, weightClass)).toBe(1);
    }
    const tierOne = sets.filter((set) => set.level === 1);
    expect(tierOne.map((set) => set.weightClass).sort()).toEqual([
      'heavy',
      'light',
      'medium',
    ]);
  });

  it('reaches the tier-8 heavy set only at character level 22', () => {
    expect(armorGate(8, 'light')).toBe(20);
    expect(armorGate(8, 'medium')).toBe(21);
    expect(armorGate(8, 'heavy')).toBe(22);
  });

  it('folds the imported 9-21 content into tiers 6-8 as alternatives', () => {
    const tiers = [...new Set(sets.map((set) => set.level))].sort((a, b) => a - b);
    expect(tiers).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const tier of [6, 7, 8]) {
      for (const weightClass of ['light', 'medium', 'heavy'] as const) {
        const count = sets.filter(
          (set) => set.level === tier && set.weightClass === weightClass,
        ).length;
        expect(count, `tier ${tier} ${weightClass}`).toBeGreaterThan(1);
      }
    }
  });
});

describe('v0.28 weapon ladder', () => {
  const weapons = items.filter((item) => item.type === 'weapon');
  const byCategory = (category: string) =>
    weapons.filter((item) => item.weaponCategory === category);

  it('keeps every weapon on a tier 1-8 and a character level 1-22', () => {
    for (const weapon of weapons) {
      expect(tierOf(weapon), weapon.id).toBeGreaterThanOrEqual(1);
      expect(tierOf(weapon), weapon.id).toBeLessThanOrEqual(8);
      expect(gateOf(weapon), weapon.id).toBeGreaterThanOrEqual(1);
      expect(gateOf(weapon), weapon.id).toBeLessThanOrEqual(22);
    }
    expect(Math.max(...weapons.map((weapon) => gateOf(weapon)))).toBe(22);
  });

  it('ends the ordinary light (pistol) line at character level 6', () => {
    // Imported TZ late-game pistols are explicit exceptions: their stats are
    // from TZ levels 15/20, so they keep a late character gate instead of the
    // ordinary pistol ladder.
    const exceptions = new Set(['tz_l15_praetorian_lw_7', 'tz_l20_wasp']);
    const light = byCategory('light').filter((weapon) => !exceptions.has(weapon.id));
    expect(light.length).toBeGreaterThan(10);
    expect(Math.max(...light.map((weapon) => gateOf(weapon)))).toBe(6);
    expect(gateOf(gameData.items.items.find((w) => w.id === 'tz_l15_praetorian_lw_7')!)).toBe(19);
    expect(gateOf(gameData.items.items.find((w) => w.id === 'tz_l20_wasp')!)).toBe(22);
  });

  it('starts snipers at 4 and heavy guns at 6 (improvised gear exempt)', () => {
    const nonPrehistoric = (category: string) =>
      byCategory(category).filter((weapon) => !weapon.tags.includes('prehistoric'));
    // The ladder floor is 4, but the only tier-1 sniper is the improvised bone
    // rifle, so the first bought sniper (mosin, tier 2) lands at 6.
    expect(Math.min(...nonPrehistoric('sniper').map((weapon) => gateOf(weapon)))).toBe(6);
    // v0.36 fills the heavy ladder with real tier-1 launchers, so the first
    // bought heavy weapon is the RPG-2 at character level 6.
    expect(Math.min(...nonPrehistoric('heavy').map((weapon) => gateOf(weapon)))).toBe(6);
    // The energy branch is gated by its own ladder (6/8/11/13/15/17/20/22). The
    // Gauss/plasma set filled tiers 2-5, so the cheapest energy gun is now the
    // tier-2 pistol at character level 8 instead of the old tier-7 plasma pistol.
    for (const weapon of byCategory('energy')) {
      expect(gateOf(weapon), weapon.id).toBeGreaterThanOrEqual(6);
    }
    expect(Math.min(...byCategory('energy').map((weapon) => gateOf(weapon)))).toBe(8);
  });

  it('runs rifles to the level cap and melee to the last imported tier', () => {
    expect(Math.max(...byCategory('medium').map((weapon) => gateOf(weapon)))).toBe(22);
    expect(Math.max(...byCategory('melee').map((weapon) => gateOf(weapon)))).toBe(16);
  });

  it('keeps the improvised tutorial weapons usable at level 1', () => {
    const prehistoric = weapons.filter((weapon) => weapon.tags.includes('prehistoric'));
    expect(prehistoric).toHaveLength(4);
    for (const weapon of prehistoric) {
      expect(gateOf(weapon), weapon.id).toBe(1);
    }
  });
});

describe('v0.28 recipes and tiers', () => {
  it('gates every armour-set and weapon recipe at the item gate', () => {
    for (const recipe of gameData.recipes.recipes) {
      const output = byId.get(recipe.output.itemId)!;
      const gated =
        (output.type === 'armor' && output.setId) ||
        (output.type === 'weapon' && !output.tags.includes('prehistoric'));
      if (!gated) continue;
      expect(recipe.requirements.level, recipe.id).toBe(gateOf(output));
    }
  });

  it('gives recipe scrolls the same gate as their recipe', () => {
    const recipes = new Map(gameData.recipes.recipes.map((recipe) => [recipe.id, recipe]));
    const scrolls = items.filter((item) => item.type === 'recipe');
    // 60 armour scrolls + 5 high-tier weapon scrolls + 131 faction gun
    // blueprints + 24 faction launcher blueprints (v0.36).
    expect(scrolls.length).toBe(218);
    for (const scroll of scrolls) {
      const recipe = recipes.get(scroll.recipeId);
      expect(recipe, scroll.id).toBeDefined();
      expect(gateOf(scroll), scroll.id).toBe(gateOf(recipe!));
    }
  });
});

describe('v0.28 shop tiers', () => {
  it('treats tiers 7-8 as event stock and 1-6 as base stock', () => {
    const tierItem = (tier: number) =>
      items.find((item) => item.type === 'armor' && item.level === tier)!;
    for (const tier of [1, 2, 3, 4, 5, 6]) {
      expect(isEventOnlyItem(tierItem(tier)), `tier ${tier}`).toBe(false);
    }
    for (const tier of [7, 8]) {
      expect(isEventOnlyItem(tierItem(tier)), `tier ${tier}`).toBe(true);
    }
  });

  it('seeds only tier-1 gear on the NPC counter', () => {
    // v0.31: tiers 2+ appear only as player supply, so the base counter is
    // tier 1 regardless of the city band.
    const tierOne = items.find((item) => item.type === 'armor' && item.level === 1)!;
    const tierTwo = items.find((item) => item.type === 'armor' && item.level === 2)!;
    const tierFour = items.find((item) => item.type === 'armor' && item.level === 4)!;
    const weaponTierTwo = items.find((item) => item.type === 'weapon' && item.level === 2)!;
    const consumable = items.find(
      (item) => item.type === 'consumable' && tierOf(item) === 0,
    )!;
    for (const shopId of ['zarya_shop', 'pepel_shop', 'soviet_base_shop', 'rusty_key_shop']) {
      const shop = getShop(gameData, shopId)!;
      expect(isVisibleBaseItem(gameData, shop, tierOne), `${shopId}: tier 1`).toBe(true);
      expect(isVisibleBaseItem(gameData, shop, tierTwo), `${shopId}: tier 2`).toBe(false);
      expect(isVisibleBaseItem(gameData, shop, tierFour), `${shopId}: tier 4`).toBe(false);
      expect(isVisibleBaseItem(gameData, shop, weaponTierTwo), `${shopId}: weapon`).toBe(false);
      expect(isVisibleBaseItem(gameData, shop, consumable), `${shopId}: consumable`).toBe(true);
    }
  });
});
