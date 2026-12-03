import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

// v0.6 armor sets: a set is exactly five armor pieces, one per paper-doll slot.
// The bonus is applied only when all five are equipped. Quality improves the
// numeric value later, but the data always stores the base value.
export const ArmorSetStatSchema = z.enum(['str', 'agi', 'int', 'end', 'per', 'intel']);

export const ArmorSetBonusSchema = z
  .object({
    type: z.enum(['stat', 'armor', 'poison_resist']),
    stat: ArmorSetStatSchema.optional(),
    value: z.number().int().min(1).max(3),
  })
  .superRefine((bonus, ctx) => {
    if (bonus.type === 'stat' && !bonus.stat) {
      ctx.addIssue({ code: 'custom', message: 'stat bonus requires stat', path: ['stat'] });
    }
    if (bonus.type !== 'stat' && bonus.stat) {
      ctx.addIssue({ code: 'custom', message: 'stat is only allowed for type=stat', path: ['stat'] });
    }
  });

export const ArmorSetSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  level: z.number().int().min(1).max(8),
  weightClass: z.enum(['light', 'medium', 'heavy']),
  bonus: ArmorSetBonusSchema,
  items: z.array(IdSchema).length(5),
});

export const ArmorSetsFileSchema = z
  .object({
    version: z.string(),
    sets: z.array(ArmorSetSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const setIds = new Set<string>();
    const itemIds = new Set<string>();
    for (const [index, set] of data.sets.entries()) {
      if (setIds.has(set.id)) {
        ctx.addIssue({ code: 'custom', message: `Дубликат set id: ${set.id}`, path: ['sets', index, 'id'] });
      }
      setIds.add(set.id);
      for (const itemId of set.items) {
        if (itemIds.has(itemId)) {
          ctx.addIssue({
            code: 'custom',
            message: `Предмет ${itemId} входит в два сета`,
            path: ['sets', index, 'items'],
          });
        }
        itemIds.add(itemId);
      }
    }
  });

export type ArmorSet = z.infer<typeof ArmorSetSchema>;
export type ArmorSetsFile = z.infer<typeof ArmorSetsFileSchema>;
