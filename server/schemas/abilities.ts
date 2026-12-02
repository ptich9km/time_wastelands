// v0.5-fix: psi ability definitions. The engine receives the subset allowed
// for the current character; data stays declarative so new abilities do not
// require another action type.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const AbilityTargetingSchema = z.enum(['self', 'participant']);
export const AbilityEffectSchema = z.object({
  kind: z.enum(['burn', 'blind', 'stun', 'shield']),
  durationRounds: z.number().int().min(1).max(20),
  damagePerRound: z.number().int().min(0).max(100).optional(),
  hitPenalty: z.number().int().min(0).max(100).optional(),
  damageReduction: z.number().int().min(0).max(90).optional(),
});

export const AbilitySchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  icon: z.string().min(1),
  targeting: AbilityTargetingSchema,
  costAp: z.number().int().min(0).max(100),
  costPsi: z.number().int().min(0).max(1000),
  range: z.number().int().min(0).max(50),
  cooldownRounds: z.number().int().min(0).max(50),
  damage: z.object({
    min: z.number().int().min(0),
    max: z.number().int().min(0),
  }).refine((value) => value.max >= value.min, 'damage.max >= damage.min').optional(),
  heal: z.object({
    min: z.number().int().min(0),
    max: z.number().int().min(0),
  }).refine((value) => value.max >= value.min, 'heal.max >= heal.min').optional(),
  cure: z.array(z.enum(['poison', 'bleed', 'stun', 'blind', 'burn'])).default([]),
  effect: AbilityEffectSchema.optional(),
}).superRefine((ability, ctx) => {
  if (
    !ability.damage &&
    !ability.heal &&
    ability.cure.length === 0 &&
    !ability.effect
  ) {
    ctx.addIssue({
      code: 'custom',
      message: `ability.${ability.id}: no damage/heal/cure/effect`,
      path: ['abilities'],
    });
  }
});

export const AbilitiesFileSchema = z.object({
  version: z.string(),
  abilities: z.array(AbilitySchema).min(1),
}).superRefine((data, ctx) => {
  const seen = new Set<string>();
  for (const [index, ability] of data.abilities.entries()) {
    if (seen.has(ability.id)) {
      ctx.addIssue({
        code: 'custom',
        message: `Дубликат ability.id: ${ability.id}`,
        path: ['abilities', index, 'id'],
      });
    }
    seen.add(ability.id);
  }
});

export type Ability = z.infer<typeof AbilitySchema>;
export type AbilitiesFile = z.infer<typeof AbilitiesFileSchema>;
