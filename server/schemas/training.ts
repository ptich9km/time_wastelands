// v0.26: workshop training catalog (data/training.json).
//
// Recipe learning moved out of the NPC dialog and into the workshop: one city
// workshop catalog is shown on the «Обучение» tab, so the same offer list is
// used in every city. Prices live here, not on the recipe, so the catalog can
// be repriced without touching the recipe data.

import { z } from 'zod';
import { IdSchema } from './common';

export const TrainingOfferSchema = z.object({
  recipeId: IdSchema,
  // 0 = the workshop teaches it for free (level-1 weapon recipes).
  price: z.number().int().min(0),
});
export type TrainingOffer = z.infer<typeof TrainingOfferSchema>;

export const TrainingFileSchema = z
  .object({
    version: z.string(),
    offers: z.array(TrainingOfferSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const [i, offer] of data.offers.entries()) {
      if (seen.has(offer.recipeId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат training.recipeId: ${offer.recipeId}`,
          path: ['offers', i, 'recipeId'],
        });
      }
      seen.add(offer.recipeId);
    }
  });

export type TrainingFile = z.infer<typeof TrainingFileSchema>;
