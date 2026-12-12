import { z } from 'zod';
import { IdSchema } from './common';

// v0.55: the only sink for operation tokens. The offer list is data-driven so
// prices can be rebalanced without touching the API or the client.
export const MissionStoreOfferSchema = z.object({
  id: IdSchema,
  itemId: IdSchema,
  qty: z.number().int().min(1).max(50),
  price: z.number().int().min(1).max(10000),
});
export type MissionStoreOffer = z.infer<typeof MissionStoreOfferSchema>;

export const MissionStoreFileSchema = z
  .object({
    version: z.string(),
    offers: z.array(MissionStoreOfferSchema).min(1),
  })
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    for (const offer of file.offers) {
      if (ids.has(offer.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `mission-store: duplicate offer id ${offer.id}`,
        });
      }
      ids.add(offer.id);
    }
  });

export type MissionStoreFile = z.infer<typeof MissionStoreFileSchema>;
