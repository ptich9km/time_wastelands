// v1.72: international launchers.
//
// The launcher roster is faction-tagged, so neutral NPCs could not carry one.
// rpg_inter / javelin_inter are neutral copies of the RPG-7 and the Javelin:
// same combat numbers and price, no faction tag, reputation 0, and a one-use
// blueprint instead of a training offer (gear never goes through training).

import { describe, expect, it } from 'vitest';
import { loadGameData } from '../server/schemas/loader';
import { pickLauncherForLevel } from '../server/game/battle/mob-munitions';

const gameData = loadGameData('./data');
const byId = new Map(gameData.items.items.map((item) => [item.id, item]));

describe('v1.72 international launchers', () => {
  it('adds neutral RPG-7 and Javelin copies', () => {
    for (const [id, source] of [
      ['rpg_inter', 'rpg7'],
      ['javelin_inter', 'javelin'],
    ] as const) {
      const item = byId.get(id);
      const original = byId.get(source);
      expect(item, id).toBeTruthy();
      expect(original, source).toBeTruthy();
      expect(item!.type).toBe('weapon');
      expect(item!.tags.some((tag) => tag.startsWith('faction:'))).toBe(false);
      expect(item!.tags).toContain('launcher');
      expect(item!.type === 'weapon' ? item!.factionRep ?? 0 : 0).toBe(0);
      if (item!.type === 'weapon' && original!.type === 'weapon') {
        expect(item!.damage).toEqual(original!.damage);
        expect(item!.range).toBe(original!.range);
        expect(item!.pen).toBe(original!.pen);
        expect(item!.ammoType).toBe(original!.ammoType);
        expect(item!.price).toBe(original!.price);
      }
      expect(item!.iconImage).toBe(`/assets/icons/equipment/${id}.png`);
    }
  });

  it('ships a workshop recipe and a one-use blueprint for each copy', () => {
    const recipeIds = new Set(gameData.recipes.recipes.map((recipe) => recipe.id));
    const recipeScrolls = gameData.items.items.filter((item) => item.type === 'recipe');
    for (const id of ['rpg_inter', 'javelin_inter']) {
      expect(recipeIds.has(`craft_${id}`)).toBe(true);
      const blueprint = recipeScrolls.find((item) => item.recipeId === `craft_${id}`);
      expect(blueprint, id).toBeTruthy();
      expect(blueprint!.tags).toContain('one_shot');
      expect(blueprint!.tags.some((tag) => tag.startsWith('faction:'))).toBe(false);
    }
  });

  it('never sells gear recipes through the training catalog', () => {
    const trainingIds = new Set(
      (gameData.training?.offers ?? []).map((offer) => offer.recipeId),
    );
    expect(trainingIds.has('craft_rpg_inter')).toBe(false);
    expect(trainingIds.has('craft_javelin_inter')).toBe(false);
  });

  it('lets a neutral launcher pick prefer the international copy', () => {
    const launcher = pickLauncherForLevel(gameData.items.items, 22, {
      factionId: null,
      maxStr: 20,
    });
    expect(launcher).toBeTruthy();
    expect(launcher!.tags.some((tag) => tag.startsWith('faction:'))).toBe(false);
  });
});
