// v0.32: faction one-shot weapon blueprints (data/faction-blueprints.json).
//
// Faction shops do not sell ready weapons above tier 2: they sell a one-use
// recipe scroll for front tokens, the currency earned by killing that faction's
// enemy. The loader cross-validates every offer against items/recipes/factions.

import { z } from 'zod';
import { IdSchema } from './common';

export const FactionBlueprintOfferSchema = z
  .object({
    factionId: IdSchema,
    // The scroll item the player receives (type "recipe").
    itemId: IdSchema,
    recipeId: IdSchema,
    // The output the recipe builds; kept here so the loader can cross-check.
    weaponId: IdSchema.optional(),
    armorId: IdSchema.optional(),
    tier: z.number().int().min(1).max(8),
    tokenPrice: z.number().int().min(1),
    reputation: z.number().int().min(0),
  })
  .superRefine((offer, ctx) => {
    if (Boolean(offer.weaponId) === Boolean(offer.armorId)) {
      ctx.addIssue({
        code: 'custom',
        message: `blueprints.${offer.itemId}: нужен ровно один из weaponId/armorId`,
      });
    }
  });
export type FactionBlueprintOffer = z.infer<typeof FactionBlueprintOfferSchema>;

export const FactionBlueprintsFileSchema = z
  .object({
    version: z.string(),
    offers: z.array(FactionBlueprintOfferSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const [i, offer] of data.offers.entries()) {
      if (seen.has(offer.itemId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат blueprints.itemId: ${offer.itemId}`,
          path: ['offers', i, 'itemId'],
        });
      }
      seen.add(offer.itemId);
    }
  });

export type FactionBlueprintsFile = z.infer<typeof FactionBlueprintsFileSchema>;
