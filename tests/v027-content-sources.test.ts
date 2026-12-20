// v0.27: content reachability.
//
// Two invariants that the v0.26 workshop audit found broken:
//   1. every recipe must have a learning source (training catalog, quest or a
//      one-shot scroll item);
//   2. every weapon, backpack and consumable must be obtainable somewhere
//      (shop stock, recipe output, mob loot, mission/quest reward, contract
//      cargo or dungeon room).
//
// Both are data-only checks: they fail before the game ships dead content.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

const items = gameData.items.items;
const byId = new Map(items.map((item) => [item.id, item]));

/** Recipes the workshop training tab can teach. */
const trainingRecipes = new Set(
  (gameData.training?.offers ?? []).map((offer) => offer.recipeId),
);

/** Recipes handed over when a quest is accepted, awarded or chosen. */
const questRecipes = new Set<string>();
for (const quest of gameData.quests.quests) {
  for (const recipeId of quest.startRecipes) questRecipes.add(recipeId);
  for (const recipeId of quest.rewards.recipes) questRecipes.add(recipeId);
  for (const option of quest.choice?.options ?? []) {
    for (const recipeId of option.recipeIds) questRecipes.add(recipeId);
  }
}

/** One-use scroll items; they drop from bosses and golden NPCs. */
const scrollRecipes = new Set(
  items.filter((item) => item.type === 'recipe').map((item) => item.recipeId),
);

/** Every item id that any system can put into the player's hands. */
const obtainable = new Set<string>();
for (const shop of gameData.shops.shops) {
  for (const entry of shop.stock) obtainable.add(entry.itemId);
}
for (const recipe of gameData.recipes.recipes) obtainable.add(recipe.output.itemId);
for (const mob of gameData.mobs.mobs) {
  for (const entry of [...mob.loot.guaranteed, ...mob.loot.rare]) {
    obtainable.add(entry.itemId);
  }
}
for (const mission of gameData.missions?.missions ?? []) {
  for (const entry of mission.rewards.items) obtainable.add(entry.itemId);
}
for (const quest of gameData.quests.quests) {
  for (const entry of quest.rewards.items) obtainable.add(entry.itemId);
}
for (const contract of gameData.contracts?.contracts ?? []) {
  for (const entry of contract.rewards?.items ?? []) obtainable.add(entry.itemId);
  if (contract.cargo) obtainable.add(contract.cargo.itemId);
}
for (const dungeon of gameData.dungeons.dungeons) {
  for (const room of dungeon.rooms) {
    for (const entry of room.guaranteedLoot ?? []) obtainable.add(entry.itemId);
  }
  for (const entry of dungeon.mine?.crateLoot ?? []) obtainable.add(entry.itemId);
}
for (const offer of gameData.missionStore?.offers ?? []) obtainable.add(offer.itemId);
for (const offer of [...(gameData.libraryBlueprints?.offers ?? []), ...(gameData.factionBlueprints?.offers ?? []), ...(gameData.labBlueprints?.offers ?? [])]) {
  obtainable.add(offer.itemId);
  const recipe = gameData.recipes.recipes.find((entry) => entry.id === offer.recipeId);
  if (recipe) obtainable.add(recipe.output.itemId);
}

describe('v0.27 recipe sources', () => {
  it('every recipe can be learned from training, a quest or a scroll', () => {
    const orphans: string[] = [];
    for (const recipe of gameData.recipes.recipes) {
      // v0.70: cooking recipes are learned from the cooking skill rank.
      const reachable =
        recipe.requirements.cooking !== undefined ||
        trainingRecipes.has(recipe.id) ||
        questRecipes.has(recipe.id) ||
        scrollRecipes.has(recipe.id);
      if (!reachable) orphans.push(recipe.id);
    }
    expect(orphans).toEqual([]);
  });

  it('the seven backpack recipes are one-use office blueprints', () => {
    for (const recipeId of [
      'craft_tactical_backpack',
      'craft_assault_backpack',
      'craft_hero_pack_struna',
      'craft_hero_pack_platon',
      'craft_hero_pack_givi',
      'craft_hero_pack_motorola',
      'craft_hero_pack_zubr',
    ]) {
      expect(trainingRecipes.has(recipeId), recipeId).toBe(false);
      expect(scrollRecipes.has(recipeId), recipeId).toBe(true);
    }
  });

  it('the psi awakening quest teaches all three psi kit recipes', () => {
    const quest = gameData.quests.quests.find((entry) => entry.id === 'psi_awakening');
    expect(quest).toBeDefined();
    expect(quest!.rewards.recipes).toEqual(
      expect.arrayContaining([
        'craft_psi_kit',
        'craft_psi_kit_fine',
        'craft_psi_kit_perfect',
      ]),
    );
    const perfect = gameData.recipes.recipes.find(
      (entry) => entry.id === 'craft_psi_kit_perfect',
    );
    expect(perfect?.output).toEqual({ itemId: 'psi_kit_perfect', qty: 1 });
    expect(perfect?.inputs.map((input) => input.itemId)).toEqual(
      expect.arrayContaining(['psi_kit_fine', 'rare_crystal']),
    );
  });
});

describe('v0.27 item sources', () => {
  // Recipe scrolls are excluded on purpose: they are not stocked anywhere and
  // drop dynamically from bosses/golden NPCs (rollRecipeDrops), so a static
  // source check cannot see them. `gm_backpack` is a GM test-service item.
  const STATIC_ONLY_EXCEPTIONS = new Set(['gm_backpack']);

  it('every weapon, backpack and consumable is obtainable', () => {
    const orphans = items
      .filter((item) =>
        ['weapon', 'backpack', 'consumable'].includes(item.type) &&
        !STATIC_ONLY_EXCEPTIONS.has(item.id),
      )
      .filter((item) => !obtainable.has(item.id))
      .map((item) => `${item.id} (${item.type})`);
    expect(orphans).toEqual([]);
  });

  it('the four legacy guns have one-use office blueprints and no shop shelf', () => {
    for (const weaponId of ['sawnoff', 'sniper_rifle', 'machine_gun', 'minigun']) {
      expect(scrollRecipes.has(`craft_${weaponId}`), weaponId).toBe(true);
      const shopsSelling = gameData.shops.shops.filter((shop) =>
        shop.stock.some((entry) => entry.itemId === weaponId),
      );
      expect(shopsSelling.length, weaponId).toBe(0);
    }
  });

  it('the orphan medical goods are reachable', () => {
    for (const itemId of ['big_medkit', 'stimulant']) {
      expect(byId.get(itemId)?.type, itemId).toBe('consumable');
      expect(obtainable.has(itemId), itemId).toBe(true);
    }
  });
});
