// v0.63: procedural expeditions. The offered run is generated from a seed and
// a small pool of modifiers; the server stores only the accepted run, so a
// refreshed offer list stays stable for the whole window without extra rows.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const ExpeditionEffectSchema = z
  .object({
    extraMobs: z.number().int().min(0).max(4).default(0),
    /** Raises the allowed mob level band of the picker. */
    levelBonus: z.number().int().min(0).max(6).default(0),
    eliteFirst: z.boolean().default(false),
    goldenFirst: z.boolean().default(false),
    /** Multiplies the final completion payout only. */
    moneyMult: z.number().min(0.4).max(2.5).default(1),
  })
  .prefault({});

export const ExpeditionModifierSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  effects: ExpeditionEffectSchema,
});

export const ExpeditionRewardsSchema = z.object({
  baseMoney: z.number().int().min(0),
  moneyPerLevel: z.number().int().min(0),
  moneyPerDanger: z.number().int().min(0),
});

export const ExpeditionsFileSchema = z
  .object({
    version: z.string(),
    /** Battles in one run. */
    rooms: z.number().int().min(1).max(5).default(3),
    /** Offers shown at once. */
    offerCount: z.number().int().min(1).max(4).default(3),
    rewards: ExpeditionRewardsSchema,
    modifiers: z.array(ExpeditionModifierSchema).min(3),
  })
  .superRefine((data, ctx) => {
    const ids = new Set<string>();
    for (const [index, modifier] of data.modifiers.entries()) {
      if (ids.has(modifier.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат expedition modifier id: ${modifier.id}`,
          path: ['modifiers', index, 'id'],
        });
      }
      ids.add(modifier.id);
    }
  });

export type ExpeditionModifier = z.infer<typeof ExpeditionModifierSchema>;
export type ExpeditionEffect = z.infer<typeof ExpeditionEffectSchema>;
export type ExpeditionRewards = z.infer<typeof ExpeditionRewardsSchema>;
export type ExpeditionsFile = z.infer<typeof ExpeditionsFileSchema>;
