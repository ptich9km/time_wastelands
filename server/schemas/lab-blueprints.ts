// v0.98: Integral research laboratory blueprint catalog.
//
// Energy, plasma and Gauss weapons are not tied to a territorial faction.
// Their one-use blueprints are sold only in the Institute shop tab for circle
// reputation plus circle tokens earned through circle contracts.

import { z } from 'zod';
import { IdSchema } from './common';

export const LabBlueprintOfferSchema = z.object({
  itemId: IdSchema,
  recipeId: IdSchema,
  weaponId: IdSchema,
  tier: z.number().int().min(1).max(8),
  tokenPrice: z.number().int().min(1),
  guildId: IdSchema,
  reputation: z.number().int().min(0).max(40),
  series: z.enum(['energy', 'plasma', 'gauss']),
});
export type LabBlueprintOffer = z.infer<typeof LabBlueprintOfferSchema>;

export const LabBlueprintsFileSchema = z
  .object({
    version: z.string(),
    offers: z.array(LabBlueprintOfferSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seenItems = new Set<string>();
    const seenWeapons = new Set<string>();
    for (const [i, offer] of data.offers.entries()) {
      if (seenItems.has(offer.itemId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат labBlueprints.itemId: ${offer.itemId}`,
          path: ['offers', i, 'itemId'],
        });
      }
      seenItems.add(offer.itemId);
      if (seenWeapons.has(offer.weaponId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат labBlueprints.weaponId: ${offer.weaponId}`,
          path: ['offers', i, 'weaponId'],
        });
      }
      seenWeapons.add(offer.weaponId);
    }
  });

export type LabBlueprintsFile = z.infer<typeof LabBlueprintsFileSchema>;
