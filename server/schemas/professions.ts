// v0.2-B2a: profession definitions (data/professions.json).
// The first choice is free; later changes are paid city services. Professions
// grant fixed bonus effects. Only the player has one; mobs never do.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const ProfessionEffectTypeSchema = z.enum([
  'travel_speed_mult',
  'encounter_reduction',
  'hit_bonus_flat',
  'repair_discount',
  'armor_bonus_flat',
  'crit_chance_flat',
  'ap_flat',
  'sell_price_mult',
  'buy_price_mult',
  'max_hp_flat',
  'heal_mult',
  'damage_mult',
  'loot_bonus_mult',
  'carry_capacity_mult',
  'psi_max_flat',
  'psi_damage_mult',
  'dodge_bonus_flat',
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
  // Some paths are late-game only (Engineer, Psionik). The API and the UI
  // both read this field, so the card note and the server gate cannot drift.
  minLevel: z.number().int().min(1).default(1),
  effects: z.array(ProfessionEffectSchema).min(1),
});
export type Profession = z.infer<typeof ProfessionSchema>;

export const ProfessionRespecSchema = z.object({
  baseCost: z.number().int().min(0).default(200),
  costPerLevel: z.number().int().min(0).default(100),
});

export const ProfessionsFileSchema = z
  .object({
    version: z.string(),
    respec: ProfessionRespecSchema.default({ baseCost: 200, costPerLevel: 100 }),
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
