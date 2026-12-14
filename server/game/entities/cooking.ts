// v0.70: cooking skill progression and recipe learning. Recipes with a
// `requirements.cooking` rank are learned automatically when the character's
// cooking skill reaches that rank; the craft menu shows progress and the next
// unlock.

import type Database from 'better-sqlite3';
import { insertKnownRecipe } from '../../db/craft-repo';
import type { Recipe } from '../../schemas/recipes';
import type { SkillConfig } from '../../schemas/battle_config';
import {
  COOKING_LEVEL_STEP,
  cookingSkillLevel,
  getSkill,
  getSkillUses,
  skillCap,
  skillUsesForNext,
} from './skills';

export const DEFAULT_COOKING_CONFIG: SkillConfig = {
  pointsPerLevel: 10,
  curveDivisor: 4,
  maxBonus: 0,
  maxDamageBonus: 0,
  bonusPerPoint: 0,
  armorBonusPerLevel: 0,
};

export interface CookingSummary {
  value: number;
  uses: number;
  cap: number;
  percent: number;
  level: number;
  nextLevelValue: number;
  need: number;
  maxed: boolean;
  // First locked cooking recipe, if any.
  nextRecipe: { recipeId: string; nameKey: string; requiredLevel: number } | null;
  learnedRecipes: string[];
}

export function isCookingRecipe(recipe: Recipe): boolean {
  return recipe.requirements.cooking !== undefined;
}

/** Learns every cooking recipe whose rank the current skill already meets. */
export function ensureCookingRecipes(
  db: Database.Database,
  recipes: Recipe[],
): string[] {
  const value = getSkill(db, 'cooking');
  const level = cookingSkillLevel(value);
  const learned: string[] = [];
  for (const recipe of recipes) {
    const needed = recipe.requirements.cooking;
    if (needed === undefined || needed > level) continue;
    const result = insertKnownRecipe(db, recipe.id);
    if (result) learned.push(recipe.id);
  }
  return learned;
}

export function cookingSummary(
  db: Database.Database,
  characterLevel: number,
  recipes: Recipe[],
  config: SkillConfig = DEFAULT_COOKING_CONFIG,
): CookingSummary {
  const value = getSkill(db, 'cooking');
  const uses = getSkillUses(db, 'cooking');
  const cap = skillCap(characterLevel, config);
  const level = cookingSkillLevel(value);
  const maxed = value >= cap;
  const nextLevelValue = level * COOKING_LEVEL_STEP;
  const unlocked = recipes
    .filter((recipe) => recipe.requirements.cooking !== undefined)
    .sort((a, b) => (a.requirements.cooking! - b.requirements.cooking!));
  const nextRecipe = unlocked.find(
    (recipe) => recipe.requirements.cooking! > level,
  );
  return {
    value,
    uses,
    cap,
    percent: cap > 0 ? Math.round(Math.min(1, value / cap) * 100) : 0,
    level,
    nextLevelValue: Math.min(nextLevelValue, Math.max(cap, value)),
    need: maxed ? 0 : skillUsesForNext(value, config),
    maxed,
    nextRecipe: nextRecipe
      ? {
          recipeId: nextRecipe.id,
          nameKey: nextRecipe.nameKey,
          requiredLevel: nextRecipe.requirements.cooking!,
        }
      : null,
    learnedRecipes: unlocked
      .filter((recipe) => recipe.requirements.cooking! <= level)
      .map((recipe) => recipe.id),
  };
}
