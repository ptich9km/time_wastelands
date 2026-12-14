// v0.2-C6a: crafting recipe definitions (data/recipes.json).
// Structural validation lives here; item/profession references are checked by
// createRecipesFileSchema, which the loader feeds the other data files into.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const RecipeRequirementsSchema = z.object({
  level: z.number().int().min(1).default(1),
  profession: IdSchema.optional(),
  // v0.70: cooking skill rank (1 = 0..9 points, 2 = 10..19, ...). Recipes with
  // this field are learned automatically when the cooking skill reaches it.
  cooking: z.number().int().min(1).max(20).optional(),
});
export type RecipeRequirements = z.infer<typeof RecipeRequirementsSchema>;

export const RecipeInputSchema = z.object({
  itemId: IdSchema,
  qty: z.number().int().min(1),
});
export type RecipeInput = z.infer<typeof RecipeInputSchema>;

export const RecipeOutputSchema = z.object({
  itemId: IdSchema,
  qty: z.number().int().min(1),
});
export type RecipeOutput = z.infer<typeof RecipeOutputSchema>;

export const RecipeSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  requirements: RecipeRequirementsSchema.default({ level: 1 }),
  // v0.5: prehistoric recipes use all four resource types.
  // v0.23: clothing now carries metal/electronics plus thread and rope.
  inputs: z.array(RecipeInputSchema).min(1).max(6),
  output: RecipeOutputSchema,
  // v0.3: seconds of real-time work at the workbench. 0 = instant.
  craftTime: z.number().int().min(0).default(0),
  // v0.3: starter recipes are known from the first workbench visit; all other
  // recipes must be bought from a trainer NPC.
  starter: z.boolean().default(false),
});
export type Recipe = z.infer<typeof RecipeSchema>;

export const RecipesFileSchema = z
  .object({
    version: z.string(),
    recipes: z.array(RecipeSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const [i, recipe] of data.recipes.entries()) {
      if (seen.has(recipe.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `дубликат recipe.id: ${recipe.id}`,
          path: ['recipes', i, 'id'],
        });
      }
      seen.add(recipe.id);
    }
  });

export type RecipesFile = z.infer<typeof RecipesFileSchema>;

export interface RecipeRefs {
  itemIds: Set<string>;
  professionIds: Set<string>;
}

/** Reference-aware schema used by the loader at startup. */
export function createRecipesFileSchema(refs: RecipeRefs) {
  return RecipesFileSchema.superRefine((data, ctx) => {
    for (const [i, recipe] of data.recipes.entries()) {
      for (const [j, input] of recipe.inputs.entries()) {
        if (!refs.itemIds.has(input.itemId)) {
          ctx.addIssue({
            code: 'custom',
            message: `recipe.${recipe.id}: неизвестный input.itemId ${input.itemId}`,
            path: ['recipes', i, 'inputs', j, 'itemId'],
          });
        }
      }
      if (!refs.itemIds.has(recipe.output.itemId)) {
        ctx.addIssue({
          code: 'custom',
          message: `recipe.${recipe.id}: неизвестный output.itemId ${recipe.output.itemId}`,
          path: ['recipes', i, 'output', 'itemId'],
        });
      }
      if (
        recipe.requirements.profession !== undefined &&
        !refs.professionIds.has(recipe.requirements.profession)
      ) {
        ctx.addIssue({
          code: 'custom',
          message: `recipe.${recipe.id}: неизвестная profession ${recipe.requirements.profession}`,
          path: ['recipes', i, 'requirements', 'profession'],
        });
      }
    }
  });
}
