// v1.51: city library one-use recipe catalog.
//
// The library sells one-use blueprints for character-level 1-6 weapons and
// armor that do not belong to a territorial faction or the Integral Institute.
// Prices are paid in army tags.

import { z } from 'zod';
import { IdSchema } from './common';

export const LibraryBlueprintOfferSchema = z.object({
  itemId: IdSchema,
  recipeId: IdSchema,
  outputId: IdSchema,
  tier: z.number().int().min(1).max(8),
  price: z.number().int().min(1),
});
export type LibraryBlueprintOffer = z.infer<typeof LibraryBlueprintOfferSchema>;

export const LibraryBlueprintsFileSchema = z
  .object({
    version: z.string(),
    offers: z.array(LibraryBlueprintOfferSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seenItems = new Set<string>();
    const seenOutputs = new Set<string>();
    for (const [i, offer] of data.offers.entries()) {
      if (seenItems.has(offer.itemId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат libraryBlueprints.itemId: ${offer.itemId}`,
          path: ['offers', i, 'itemId'],
        });
      }
      seenItems.add(offer.itemId);
      if (seenOutputs.has(offer.outputId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат libraryBlueprints.outputId: ${offer.outputId}`,
          path: ['offers', i, 'outputId'],
        });
      }
      seenOutputs.add(offer.outputId);
    }
  });

export type LibraryBlueprintsFile = z.infer<typeof LibraryBlueprintsFileSchema>;
