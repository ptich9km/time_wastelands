// v0.23: hide -> thread -> rope, backpack cells and pocket limits.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { createCharacter } from '../server/game/entities/character';
import { craft } from '../server/game/entities/craft';
import { insertKnownRecipe } from '../server/db/craft-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  canCarryWithoutBackpack,
  canFitEntries,
  getBackpackBonus,
  getCapacityState,
  POCKET_CELLS,
} from '../server/game/items/capacity';
import { carryCapacity, loadApPenalty } from '../server/game/items/weight';
import { effectiveItemForDisplay } from '../server/game/items/display';
import { getShop } from '../server/db/shop-repo';
import { sellItem } from '../server/game/economy/shop';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

const items = gameData.items.items;
const recipes = gameData.recipes.recipes;
const byId = new Map(items.map((item) => [item.id, item]));

let db: Database.Database;
let character: ReturnType<typeof createCharacter>;

beforeEach(() => {
  db = openDb(':memory:');
  character = createCharacter(db, {
    name: 'Мешочник',
    startLocationId: 'zarya',
    items,
    newGame: true,
  });
});

afterEach(() => {
  db.close();
});

function addPocketGear(): void {
  addItem(db, 'rusty_pipe', 1);
  addItem(db, 'hunting_knife', 1);
  addItem(db, 'leather_jacket', 1);
  addItem(db, 'medkit', 1);
  addItem(db, 'bandage', 1);
}

describe('v0.23 backpack data', () => {
  // v0.26: the chain is taught by the workshop_basics quest, not for free.
  it('defines the textile and hide processing chain recipes', () => {
    const thread = recipes.find((recipe) => recipe.id === 'craft_thread')!;
    const rope = recipes.find((recipe) => recipe.id === 'craft_rope')!;
    const leather = recipes.find((recipe) => recipe.id === 'craft_leather')!;
    expect(thread.inputs).toEqual([{ itemId: 'plant_fiber', qty: 1 }]);
    expect(thread.output).toEqual({ itemId: 'thread', qty: 2 });
    expect(thread.starter).toBe(false);
    expect(leather.inputs).toEqual([
      { itemId: 'rat_pelt', qty: 1 },
      { itemId: 'resin', qty: 1 },
    ]);
    expect(leather.output).toEqual({ itemId: 'leather', qty: 1 });
    expect(rope.inputs).toEqual([{ itemId: 'thread', qty: 2 }]);
    expect(rope.output).toEqual({ itemId: 'rope', qty: 1 });
    expect(rope.starter).toBe(false);
    const basics = gameData.quests.quests.find(
      (quest) => quest.id === 'workshop_basics',
    )!;
    expect(basics.startRecipes).toEqual(
      expect.arrayContaining(['craft_thread', 'craft_leather', 'craft_rope', 'craft_bandage']),
    );
  });

  it('keeps every armor recipe on the textile chain', () => {
    const armorRecipes = recipes.filter(
      (recipe) => byId.get(recipe.output.itemId)?.type === 'armor',
    );
    expect(armorRecipes.length).toBeGreaterThan(100);
    for (const recipe of armorRecipes) {
      const ids = recipe.inputs.map((input) => input.itemId);
      expect(ids, recipe.id).toContain('thread');
      expect(ids, recipe.id).not.toContain('rat_pelt');
    }
    // Hides are now only a processing input (tanned into leather).
    const peltRecipes = recipes.filter((recipe) =>
      recipe.inputs.some((input) => input.itemId === 'rat_pelt'),
    );
    expect(peltRecipes.map((recipe) => recipe.id)).toEqual(['craft_leather']);
  });

  it('defines nine backpacks with icons and no armor fields', () => {
    const backpacks = items.filter(
      (item) => item.type === 'backpack' && !item.tags.includes('gm'),
    );
    expect(backpacks.map((item) => item.id)).toEqual([
      'duffel_bag',
      'canvas_backpack',
      'tactical_backpack',
      'assault_backpack',
      'hero_pack_struna',
      'hero_pack_platon',
      'hero_pack_givi',
      'hero_pack_motorola',
      'hero_pack_zubr',
    ]);
    for (const backpack of backpacks) {
      if (backpack.type !== 'backpack') throw new Error(backpack.id);
      expect(backpack.iconImage, backpack.id).toBeTruthy();
      expect('armor' in backpack, backpack.id).toBe(false);
      expect(backpack.backpack.cells).toBeGreaterThan(POCKET_CELLS);
    }
  });

  it('adds the starter duffel to wake_up and a backpack workshop quest', () => {
    const wakeUp = gameData.quests.quests.find((quest) => quest.id === 'wake_up')!;
    expect(wakeUp.rewards.items.some((item) => item.itemId === 'duffel_bag')).toBe(true);
    const workshop = gameData.quests.quests.find(
      (quest) => quest.id === 'workshop_backpack',
    )!;
    expect(workshop.objectives[0]).toMatchObject({
      type: 'fetch',
      targetId: 'canvas_backpack',
    });
  });
});

describe('v0.23 pocket and cell limits', () => {
  it('allows five pocket items and no sixth row', () => {
    addPocketGear();
    expect(getCapacityState(db, items).maxCells).toBe(POCKET_CELLS);
    expect(
      canFitEntries(db, [{ itemId: 'worn_boots', qty: 1 }], items),
    ).toEqual({ ok: false, error: 'inventory_full' });
  });

  it('a stack does not take a second cell', () => {
    addPocketGear();
    const before = getCapacityState(db, items).usedCells;
    expect(canFitEntries(db, [{ itemId: 'bandage', qty: 99 }], items)).toEqual({ ok: true });
    addItem(db, 'bandage', 99);
    expect(getCapacityState(db, items).usedCells).toBe(before);
  });

  it('blocks misc and recipe items without a backpack', () => {
    addPocketGear();
    expect(
      canFitEntries(db, [{ itemId: 'rat_pelt', qty: 1 }], items),
    ).toEqual({ ok: false, error: 'needs_backpack' });
    expect(
      canFitEntries(db, [{ itemId: 'recipe_ghillie_hood', qty: 1 }], items),
    ).toEqual({ ok: false, error: 'needs_backpack' });
  });

  it('a backpack adds cells and allows materials', () => {
    addPocketGear();
    addItem(db, 'duffel_bag', 1, 'backpack');
    const state = getCapacityState(db, items);
    expect(state.maxCells).toBe(POCKET_CELLS + 13);
    expect(state.backpack?.capacityKg).toBe(7);
    expect(canFitEntries(db, [{ itemId: 'rat_pelt', qty: 1 }], items)).toEqual({ ok: true });
    addItem(db, 'rat_pelt', 1);
    expect(getCapacityState(db, items).usedCells).toBe(6);
  });

  it('refuses to unequip the backpack while materials would be stranded', () => {
    addPocketGear();
    addItem(db, 'duffel_bag', 1, 'backpack');
    addItem(db, 'rat_pelt', 1);
    expect(canCarryWithoutBackpack(db, items)).toEqual({
      ok: false,
      error: 'backpack_in_use',
      usedCells: 7,
      maxCells: POCKET_CELLS,
    });
  });

  it('counts the removed bag as one of the five pockets', () => {
    addPocketGear();
    addItem(db, 'duffel_bag', 1, 'backpack');
    expect(canCarryWithoutBackpack(db, items)).toEqual({
      ok: false,
      error: 'backpack_in_use',
      usedCells: 6,
      maxCells: POCKET_CELLS,
    });
  });

  it('allows unequipping when four carried rows plus the bag fit', () => {
    addItem(db, 'rusty_pipe', 1);
    addItem(db, 'hunting_knife', 1);
    addItem(db, 'leather_jacket', 1);
    addItem(db, 'medkit', 1);
    addItem(db, 'duffel_bag', 1, 'backpack');
    const check = canCarryWithoutBackpack(db, items);
    expect(check.ok).toBe(true);
    expect(check.usedCells).toBe(5);
  });
});

describe('v0.23 backpack selling', () => {
  it('sells a spare backpack but refuses the only one', () => {
    const shop = getShop(gameData, 'zarya_shop')!;
    const first = addItem(db, 'duffel_bag', 1);
    expect(sellItem(db, gameData, shop.id, first.id)).toEqual({
      ok: false,
      error: 'last_backpack',
    });

    const spare = addItem(db, 'canvas_backpack', 1);
    const result = sellItem(db, gameData, shop.id, spare.id);
    expect(result.ok).toBe(true);
  });
});

describe('v0.23 backpack weight and quality', () => {
  it('adds capacity and reduces the AP load penalty', () => {
    expect(carryCapacity(3, 1, 7)).toBe(39);
    expect(loadApPenalty(39, 39)).toBe(5);
    expect(loadApPenalty(39, 39, 0.13)).toBe(4);
    expect(loadApPenalty(78, 39, 0.5)).toBe(5);
    expect(loadApPenalty(78, 39, 0)).toBe(10);
  });

  it('quality raises only the carried kilograms', () => {
    const duffel = byId.get('duffel_bag')!;
    const purple = effectiveItemForDisplay(
      duffel,
      undefined,
      'purple',
      gameData.battleConfig.itemCondition,
    );
    expect(purple.type).toBe('backpack');
    if (purple.type === 'backpack') {
      expect(purple.backpack.cells).toBe(13);
      expect(purple.backpack.capacityKg).toBe(10.5);
    }
  });

  it('reads the equipped quality into the capacity bonus', () => {
    addItem(db, 'duffel_bag', 1, 'backpack');
    db.prepare("UPDATE inventory SET quality = 'purple' WHERE equipped_slot = 'backpack'").run();
    const bonus = getBackpackBonus(db, items)!;
    expect(bonus.quality).toBe('purple');
    expect(bonus.capacityKg).toBe(10.5);
    expect(bonus.cells).toBe(13);
  });
});

describe('v0.23 crafting the chain', () => {
  it('turns plant fiber into thread and thread into rope', () => {
    addItem(db, 'duffel_bag', 1, 'backpack');
    insertKnownRecipe(db, 'craft_thread');
    insertKnownRecipe(db, 'craft_rope');
    addItem(db, 'plant_fiber', 1);
    const threadResult = craft(db, character, 'craft_thread', recipes, {
      world: gameData.world,
      items,
    });
    expect(threadResult.ok).toBe(true);
    expect(getInventory(db).find((row) => row.itemId === 'thread')?.qty).toBe(2);
    expect(getInventory(db).some((row) => row.itemId === 'plant_fiber')).toBe(false);

    const ropeResult = craft(db, character, 'craft_rope', recipes, {
      world: gameData.world,
      items,
    });
    expect(ropeResult.ok).toBe(true);
    expect(getInventory(db).find((row) => row.itemId === 'rope')?.qty).toBe(1);
  });

  it('turns a rat pelt into leather', () => {
    addItem(db, 'duffel_bag', 1, 'backpack');
    insertKnownRecipe(db, 'craft_leather');
    addItem(db, 'rat_pelt', 1);
    addItem(db, 'resin', 1);
    const result = craft(db, character, 'craft_leather', recipes, {
      world: gameData.world,
      items,
    });
    expect(result.ok).toBe(true);
    expect(getInventory(db).find((row) => row.itemId === 'leather')?.qty).toBe(1);
    expect(getInventory(db).some((row) => row.itemId === 'rat_pelt')).toBe(false);
  });
});
