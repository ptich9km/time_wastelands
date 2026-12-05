// v0.11: world blockades. A blockade is a fixed group of mobs guarding a
// location. It is not a random road encounter: the same roster, danger band and
// location are shared by every character until the blockade is cleared.
//
// TZ reports danger as three literal bands (human-readable "Danger: 15 - 19
// HP/min"), so the data keeps the band instead of inventing a level gate.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const BlockadeDangerBandSchema = z.enum(['low', 'medium', 'high']);
export type BlockadeDangerBand = z.infer<typeof BlockadeDangerBandSchema>;

export const BlockadeSchema = z.object({
  id: IdSchema,
  locationId: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  dangerBand: BlockadeDangerBandSchema,
  mobIds: z.array(IdSchema).min(1).max(8),
});
export type Blockade = z.infer<typeof BlockadeSchema>;

export const BlockadesFileSchema = z
  .object({
    version: z.string(),
    blockades: z.array(BlockadeSchema),
  })
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    const locations = new Set<string>();
    for (const [i, blockade] of file.blockades.entries()) {
      if (ids.has(blockade.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат blockade.id: ${blockade.id}`,
          path: ['blockades', i, 'id'],
        });
      }
      ids.add(blockade.id);
      if (locations.has(blockade.locationId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Две блокады на локации ${blockade.locationId}`,
          path: ['blockades', i, 'locationId'],
        });
      }
      locations.add(blockade.locationId);
    }
  });
export type BlockadesFile = z.infer<typeof BlockadesFileSchema>;

export interface BlockadeRefs {
  locationIds: Set<string>;
  mobIds: Set<string>;
}

export function createBlockadesFileSchema(refs: BlockadeRefs) {
  return BlockadesFileSchema.superRefine((file, ctx) => {
    for (const [i, blockade] of file.blockades.entries()) {
      if (!refs.locationIds.has(blockade.locationId)) {
        ctx.addIssue({
          code: 'custom',
          message: `blockade.${blockade.id}: неизвестная locationId ${blockade.locationId}`,
          path: ['blockades', i, 'locationId'],
        });
      }
      for (const [j, mobId] of blockade.mobIds.entries()) {
        if (!refs.mobIds.has(mobId)) {
          ctx.addIssue({
            code: 'custom',
            message: `blockade.${blockade.id}: неизвестный mobId ${mobId}`,
            path: ['blockades', i, 'mobIds', j],
          });
        }
      }
    }
  });
}
