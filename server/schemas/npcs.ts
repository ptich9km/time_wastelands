// Stage 8: named NPC definitions (data/npcs.json).

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

// v0.3: recipes a trainer NPC sells. The price lives here, not on the recipe,
// so the same recipe could be taught in several places later.
export const NpcTrainingEntrySchema = z.object({
  recipeId: IdSchema,
  // Free entries are used by city heads for the four level-1 weapon recipes.
  price: z.number().int().min(0),
});
export type NpcTrainingEntry = z.infer<typeof NpcTrainingEntrySchema>;

export const NpcSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  locationId: IdSchema,
  role: z.string().min(1), // UI icon hint (blacksmith / medic / miner)
  portrait: z.string().min(1).optional(),
  dialogueKeys: z.array(I18nKey).min(1),
  rumorKeys: z.array(I18nKey).default([]),
  training: z.array(NpcTrainingEntrySchema).default([]),
  // v0.6 Spec-15: profession master and guild contact markers.
  professionId: IdSchema.optional(),
  guildId: IdSchema.optional(),
});

export const NpcsFileSchema = z
  .object({
    version: z.string(),
    npcs: z.array(NpcSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const [i, npc] of data.npcs.entries()) {
      if (seen.has(npc.id)) {
        ctx.addIssue({ code: 'custom', message: `Дубликат npc.id: ${npc.id}`, path: ['npcs', i, 'id'] });
      }
      seen.add(npc.id);
      const recipes = new Set<string>();
      for (const [j, entry] of npc.training.entries()) {
        if (recipes.has(entry.recipeId)) {
          ctx.addIssue({
            code: 'custom',
            message: `npc.${npc.id}: дубликат training.recipeId ${entry.recipeId}`,
            path: ['npcs', i, 'training', j, 'recipeId'],
          });
        }
        recipes.add(entry.recipeId);
      }
    }
  });

export type Npc = z.infer<typeof NpcSchema>;
export type NpcsFile = z.infer<typeof NpcsFileSchema>;
