// v0.6 economy: crafting must not be a money printer. The same vendor rule
// used by the shop is applied here, so adding a cheap recipe or raising a gear
// price cannot silently reopen buy -> craft -> sell.
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import {
  vendorBaseValue,
  vendorSellValue,
  vendorTypeMultiplier,
} from '../server/game/economy/vendor';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const items = new Map(gameData.items.items.map((item) => [item.id, item]));

describe('v0.6 crafting arbitrage guard', () => {
  it('no recipe pays more than the nominal value of its inputs', () => {
    for (const recipe of gameData.recipes.recipes) {
      const inputValue = recipe.inputs.reduce(
        (sum, entry) => sum + (items.get(entry.itemId)?.price ?? 0) * entry.qty,
        0,
      );
      const output = items.get(recipe.output.itemId);
      expect(output, recipe.id).toBeTruthy();
      const outputValue = vendorSellValue(output!) * recipe.output.qty;
      expect(outputValue, recipe.id).toBeLessThanOrEqual(inputValue);
    }
  });

  it('keeps weapons and armor out of the currency loop', () => {
    const weapon = items.get('ak47')!;
    expect(vendorTypeMultiplier(weapon)).toBe(0.16);
    expect(vendorBaseValue(weapon)).toBe(Math.floor(weapon.price * 0.16));
    expect(vendorSellValue(weapon)).toBe(Math.floor(weapon.price * 0.08));
    expect(vendorTypeMultiplier(items.get('medkit')!)).toBe(1);
  });

  it('the AP ammo conversion cannot be bought from the shop and sold for profit', () => {
    const recipe = gameData.recipes.recipes.find((entry) => entry.id === 'craft_ammo_ap')!;
    const medium = items.get('ammo_medium')!;
    const ap = items.get('ammo_ap')!;
    const boughtMedium = recipe.inputs
      .filter((entry) => entry.itemId === 'ammo_medium')
      .reduce((sum, entry) => sum + medium.price * entry.qty, 0);
    expect(vendorSellValue(ap)).toBeLessThanOrEqual(boughtMedium);
  });
});
