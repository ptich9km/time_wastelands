// v0.2-B2a: profession definitions (data/professions.json).
// A profession is chosen once, after character creation (in a city) and grants
// a fixed set of bonus effects. Only the player has a profession; mobs never do.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const ProfessionEffectTypeSchema = z.enum([
  'travel_speed_mult',
  'encounter_reduction',
  'hit_bonus_flat',
  'repair_discount',
  'armor_bonus_flat',
  'ap_flat',
  'sell_price_mult',
  'buy_price_mult',
  'max_hp_flat',
  'heal_mult',
  'damage_mult',
  'loot_bonus_mult',
  'carry_capacity_mult',
  'psi_max_flat',
]);
export type ProfessionEffectType = z.infer<typeof ProfessionEffectTypeSchema>;

export const ProfessionEffectSchema = z.object({
  type: ProfessionEffectTypeSchema,
  value: z.number().finite(),
});

export const ProfessionSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  effects: z.array(ProfessionEffectSchema).min(1),
});
export type Profession = z.infer<typeof ProfessionSchema>;

export const ProfessionsFileSchema = z
  .object({
    version: z.string(),
    professions: z.array(ProfessionSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const [i, profession] of data.professions.entries()) {
      if (seen.has(profession.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат profession.id: ${profession.id}`,
          path: ['professions', i, 'id'],
        });
      }
      seen.add(profession.id);
    }
  });

export type ProfessionsFile = z.infer<typeof ProfessionsFileSchema>;
