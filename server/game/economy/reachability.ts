// v1.49: runtime content reachability audit. It checks that every gear,
// consumable, ammo and throwable definition has at least one live source
// (visible shop stock, craft recipe, loot, quest/mission reward, store or
// blueprint) instead of trusting that a line in data/shops.json is reachable.

import type { GameData } from '../../schemas/loader';
import type { Item } from '../../schemas/items';
import { isEventOnlyItem } from './shop-offers';

export interface UnreachableItem {
  itemId: string;
  type: string;
  reason: string;
}

const AUDITED_TYPES = new Set(['weapon', 'armor', 'backpack', 'consumable', 'ammo', 'throwable']);

function isShelfItem(item: Item): boolean {
  if (item.type !== 'weapon' && item.type !== 'armor' && item.type !== 'backpack') return true;
  if (item.id === 'minigun') return true;
  return !isEventOnlyItem(item);
}

export function itemSourceMap(gameData: GameData): Map<string, Set<string>> {
  const items = gameData.items.items;
  const byId = new Map(items.map((item) => [item.id, item]));
  const sources = new Map<string, Set<string>>();
  for (const item of items) sources.set(item.id, new Set());
  const add = (itemId: string, source: string) => {
    const entry = sources.get(itemId);
    if (entry) entry.add(source);
  };
  for (const shop of gameData.shops.shops) {
    for (const entry of shop.stock) {
      const item = byId.get(entry.itemId);
      if (item && isShelfItem(item)) add(entry.itemId, `shop:${shop.id}`);
    }
  }
  // A recipe is a real source only when it can actually be learned: workshop
  // training, quest reward/choice, one-use scroll, blueprint, or cooking rank.
  const learnableRecipes = new Set<string>();
  for (const offer of gameData.training?.offers ?? []) learnableRecipes.add(offer.recipeId);
  for (const recipe of gameData.recipes.recipes) {
    if (recipe.requirements.cooking !== undefined) learnableRecipes.add(recipe.id);
  }
  for (const item of items) {
    if (item.type === 'recipe' && 'recipeId' in item && typeof item.recipeId === 'string') {
      learnableRecipes.add(item.recipeId);
    }
  }
  for (const offer of gameData.factionBlueprints?.offers ?? []) learnableRecipes.add(offer.recipeId);
  for (const offer of gameData.labBlueprints?.offers ?? []) learnableRecipes.add(offer.recipeId);
  for (const quest of gameData.quests.quests) {
    for (const recipeId of quest.startRecipes ?? []) learnableRecipes.add(recipeId);
    for (const recipeId of quest.rewards.recipes ?? []) learnableRecipes.add(recipeId);
    for (const option of quest.choice?.options ?? []) {
      for (const recipeId of option.recipeIds ?? []) learnableRecipes.add(recipeId);
    }
  }
  for (const recipe of gameData.recipes.recipes) {
    if (learnableRecipes.has(recipe.id)) add(recipe.output.itemId, `recipe:${recipe.id}`);
  }
  for (const offer of gameData.training?.offers ?? []) {
    const recipe = gameData.recipes.recipes.find((entry) => entry.id === offer.recipeId);
    if (recipe) add(recipe.output.itemId, 'training');
  }
  for (const mob of gameData.mobs.mobs) {
    for (const entry of [...mob.loot.guaranteed, ...mob.loot.rare]) {
      add(entry.itemId, `loot:${mob.id}`);
    }
  }
  for (const quest of gameData.quests.quests) {
    for (const entry of quest.rewards.items) add(entry.itemId, `quest:${quest.id}`);
    for (const recipeId of quest.startRecipes ?? []) {
      const recipe = gameData.recipes.recipes.find((entry) => entry.id === recipeId);
      if (recipe) add(recipe.output.itemId, `quest:${quest.id}`);
    }
    for (const option of quest.choice?.options ?? []) {
      for (const recipeId of option.recipeIds ?? []) {
        const recipe = gameData.recipes.recipes.find((entry) => entry.id === recipeId);
        if (recipe) add(recipe.output.itemId, `quest:${quest.id}`);
      }
    }
  }
  for (const mission of gameData.missions?.missions ?? []) {
    for (const entry of [...mission.kit, ...mission.rewards.items]) {
      add(entry.itemId, `mission:${mission.id}`);
    }
  }
  for (const offer of gameData.missionStore?.offers ?? []) {
    add(offer.itemId, 'mission_store');
  }
  for (const offer of gameData.factionBlueprints?.offers ?? []) {
    add(offer.itemId, 'faction_blueprint');
    const recipe = gameData.recipes.recipes.find((entry) => entry.id === offer.recipeId);
    if (recipe) add(recipe.output.itemId, 'faction_blueprint');
  }
  for (const offer of gameData.labBlueprints?.offers ?? []) {
    add(offer.itemId, 'lab_blueprint');
    const recipe = gameData.recipes.recipes.find((entry) => entry.id === offer.recipeId);
    if (recipe) add(recipe.output.itemId, 'lab_blueprint');
  }
  return sources;
}

export function auditItemReachability(gameData: GameData): UnreachableItem[] {
  const sources = itemSourceMap(gameData);
  const missing: UnreachableItem[] = [];
  for (const item of gameData.items.items) {
    if (!AUDITED_TYPES.has(item.type)) continue;
    if (item.tags.includes('gm') || item.id.startsWith('gm_')) continue;
    if ((item.tags ?? []).includes('resource')) continue;
    if ((item.tags ?? []).includes('ingredient')) continue;
    if ((item.tags ?? []).includes('currency')) continue;
    // Recipes/scrolls are sources themselves, not end products.
    if (item.type === 'recipe') continue;
    if ((sources.get(item.id)?.size ?? 0) === 0) {
      missing.push({
        itemId: item.id,
        type: item.type,
        reason: 'no shop stock, recipe, loot, quest, mission or blueprint source',
      });
    }
  }
  return missing;
}

export function auditWorldContent(gameData: GameData): string[] {
  const issues: string[] = [];
  const nonCityEmpty = gameData.world.locations.filter(
    (location) => location.type !== 'city' && location.spawnTable.length === 0,
  );
  for (const location of nonCityEmpty) {
    issues.push(`location.${location.id}: empty spawnTable`);
  }
  for (const mission of gameData.missions?.missions ?? []) {
    for (const room of mission.rooms) {
      for (const mobId of room.mobIds) {
        if (!gameData.mobs.mobs.some((mob) => mob.id === mobId)) {
          issues.push(`mission.${mission.id}: unknown mob ${mobId}`);
        }
      }
    }
  }
  for (const quest of gameData.quests.quests) {
    if (quest.interludeOnly) continue;
    for (const recipeId of quest.startRecipes ?? []) {
      if (!gameData.recipes.recipes.some((recipe) => recipe.id === recipeId)) {
        issues.push(`quest.${quest.id}: unknown start recipe ${recipeId}`);
      }
    }
  }
  return issues;
}
