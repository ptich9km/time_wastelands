// v0.16: active abilities are declarative. A character sees only the subset
// unlocked by level, profession and prerequisites (server/game/entities/ability.ts).
// The engine still receives plain Ability objects, so a new ability never
// requires a new action type.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const AbilitySourceSchema = z.enum(['psi', 'profession']);
export type AbilitySource = z.infer<typeof AbilitySourceSchema>;

export const AbilityTargetingSchema = z.enum(['self', 'participant', 'hex']);
export const AbilityEffectSchema = z.object({
  kind: z.enum([
    'burn', 'blind', 'stun', 'shield', 'poison', 'panic', 'cover',
    'crit', 'heal_boost', 'adrenaline', 'stealth',
  ]),
  durationRounds: z.number().int().min(1).max(20),
  damagePerRound: z.number().int().min(0).max(100).optional(),
  hitPenalty: z.number().int().min(0).max(100).optional(),
  damageReduction: z.number().int().min(0).max(90).optional(),
  // Negative AP applied at the start of a mob turn (Viper bite).
  apPenalty: z.number().int().min(0).max(20).optional(),
  // Immediate AP grant (Run!).
  apGain: z.number().int().min(0).max(20).optional(),
  // Multiplies the next consumable heal (Double Action Medkit).
  healMultiplier: z.number().min(1).max(4).optional(),
});

// Dynamic battlefield objects. Only barricades for now: the obstacle type
// already exists in ObstacleSchema and the client renders it from battle state.
export const AbilityTerrainSchema = z.object({
  type: z.literal('barricade'),
  ttlRounds: z.number().int().min(1).max(20),
  blocksLos: z.boolean().default(false),
  blocksMove: z.boolean().default(true),
  blocksMelee: z.boolean().default(true),
  image: z.string().min(1).optional(),
});

export const AbilitySchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  icon: z.string().min(1),
  iconImage: z.string().optional(),
  source: AbilitySourceSchema.default('psi'),
  // Required for source "profession"; ignored for psi.
  profession: IdSchema.optional(),
  unlockLevel: z.number().int().min(1).max(100).default(1),
  // Prerequisite ability id; the unlock check also verifies its own gates.
  requiresAbility: IdSchema.optional(),
  targeting: AbilityTargetingSchema,
  costAp: z.number().int().min(0).max(100),
  costPsi: z.number().int().min(0).max(1000),
  range: z.number().int().min(0).max(50),
  radius: z.number().int().min(0).max(3).default(0),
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
  terrain: AbilityTerrainSchema.optional(),
}).superRefine((ability, ctx) => {
  if (
    !ability.damage &&
    !ability.heal &&
    ability.cure.length === 0 &&
    !ability.effect &&
    !ability.terrain
  ) {
    ctx.addIssue({
      code: 'custom',
      message: `ability.${ability.id}: no damage/heal/cure/effect/terrain`,
      path: ['abilities'],
    });
  }
  if (ability.source === 'profession' && !ability.profession) {
    ctx.addIssue({
      code: 'custom',
      message: `ability.${ability.id}: source "profession" requires profession`,
      path: ['abilities'],
    });
  }
  if (ability.targeting === 'hex' && ability.radius < 1) {
    ctx.addIssue({
      code: 'custom',
      message: `ability.${ability.id}: hex targeting requires radius >= 1`,
      path: ['abilities'],
    });
  }
  if (ability.source === 'psi' && ability.costPsi <= 0) {
    ctx.addIssue({
      code: 'custom',
      message: `ability.${ability.id}: psi ability requires costPsi > 0`,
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
  for (const [index, ability] of data.abilities.entries()) {
    if (!ability.requiresAbility) continue;
    const prerequisite = data.abilities.find((entry) => entry.id === ability.requiresAbility);
    if (!prerequisite) {
      ctx.addIssue({
        code: 'custom',
        message: `ability.${ability.id}: неизвестная requiresAbility ${ability.requiresAbility}`,
        path: ['abilities', index, 'requiresAbility'],
      });
      continue;
    }
    if (ability.unlockLevel < prerequisite.unlockLevel) {
      ctx.addIssue({
        code: 'custom',
        message: `ability.${ability.id}: unlockLevel ниже, чем у предпосылки`,
        path: ['abilities', index, 'unlockLevel'],
      });
    }
  }
});

export type Ability = z.infer<typeof AbilitySchema>;
export type AbilitiesFile = z.infer<typeof AbilitiesFileSchema>;
