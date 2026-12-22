// v0.61: interlude cards. An interlude is a short, authored situation the
// world pushes into the player's session (robbers, a patrol, a trapped
// stalker). It is not a battle and not a quest: the player picks one of two or
// three answers and the server applies the consequences.
//
// The file is deliberately declarative: conditions decide when a card may
// appear, choices carry requirements and effects. The selector in
// server/game/world/interludes.ts is pure, so the whole thing is testable
// without a server.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';
import { LocationTypeSchema } from './world';

/** A faction reference: a concrete id, or a keyword resolved at runtime. */
export const FactionRefSchema = z.union([
  z.literal('controller'),
  z.literal('own'),
  IdSchema,
]);

export const InterludeRequirementSchema = z
  .object({
    money: z.number().int().min(0).optional(),
    level: z.number().int().min(1).max(22).optional(),
    itemId: IdSchema.optional(),
    reputation: z
      .object({
        faction: FactionRefSchema,
        min: z.number().int().min(-100).max(100),
      })
      .optional(),
  })
  .default({});

// A fight can be a fixed mob list or a code-level patrol of the current
// controller. Patrol definitions live in server/data/factions.ts, not in
// data/mobs.json, so they cannot be referenced by id from the data file.
export const InterludeBattleSchema = z
  .object({
    mobIds: z.array(IdSchema).max(8).default([]),
    patrolFaction: FactionRefSchema.optional(),
    packSize: z.number().int().min(1).max(8).default(2),
  })
  .refine((battle) => battle.mobIds.length > 0 || Boolean(battle.patrolFaction), {
    message: 'battle: нужен mobIds или patrolFaction',
  });

export type InterludeBattle = z.infer<typeof InterludeBattleSchema>;

export interface InterludeEffect {
  money?: number;
  resourcePercent?: number;
  consumeItem?: string;
  reputation?: { faction: string; amount: number };
  heat?: number;
  items: { itemId: string; qty: number }[];
  openPoi: boolean;
  loseOwnedLocation: boolean;
  startQuest?: string;
  battle?: InterludeBattle;
  chance?: number;
  chanceEffects: InterludeEffect[];
}

export const InterludeEffectSchema: z.ZodType<InterludeEffect> = z
  .object({
    money: z.number().int().optional(),
    resourcePercent: z.number().min(0).max(100).optional(),
    /** A held item the answer spends before the effects apply. */
    consumeItem: IdSchema.optional(),
    reputation: z
      .object({
        faction: FactionRefSchema,
        amount: z.number().int().min(-100).max(100),
      })
      .optional(),
    heat: z.number().int().min(-10).max(10).optional(),
    items: z
      .array(
        z.object({
          itemId: IdSchema,
          qty: z.number().int().min(1).max(99),
        }),
      )
      .max(4)
      .default([]),
    /** Materialise a hidden point of interest at the current location. */
    openPoi: z.boolean().default(false),
    /** The mutiny answer: the faction loses the captured location. */
    loseOwnedLocation: z.boolean().default(false),
    /** v0.65: the answer opens a real quest journal entry (radio follow-up). */
    startQuest: IdSchema.optional(),
    battle: InterludeBattleSchema.optional(),
    /**
     * v1.72: a surprise rider on the answer. The roll happens once on pick and
     * adds the nested effects on a hit. The chance is never shown to the player
     * — the card keeps its hidden weight.
     */
    chance: z.number().min(0).max(100).optional(),
    chanceEffects: z.array(z.lazy(() => InterludeEffectSchema)).max(2).default([]),
  })
  .prefault({});

export const InterludeChoiceSchema = z.object({
  id: IdSchema,
  labelKey: I18nKey,
  /** One line explaining the cost before the click. */
  hintKey: I18nKey,
  requires: InterludeRequirementSchema,
  effects: InterludeEffectSchema,
});

export const InterludeConditionsSchema = z
  .object({
    locationTypes: z.array(LocationTypeSchema).default([]),
    sectors: z.array(IdSchema).default([]),
    safeZone: z.enum(['any', 'yes', 'no']).default('any'),
    minDanger: z.number().int().min(0).max(100).default(0),
    maxDanger: z.number().int().min(0).max(100).default(100),
    controller: z.enum(['any', 'own', 'foreign', 'neutral']).default('any'),
    minHeat: z.number().int().min(0).max(100).default(0),
    minCarriedValue: z.number().int().min(0).default(0),
    inMine: z.boolean().default(false),
    minMineDepth: z.number().int().min(0).max(20).default(0),
    ownedLocation: z
      .object({ minUnrest: z.number().int().min(0).max(100) })
      .optional(),
    nearCaravan: z.boolean().default(false),
    minReputation: z
      .object({ faction: FactionRefSchema, min: z.number().int() })
      .optional(),
  })
  .prefault({});

export const InterludeTemplateSchema = z
  .object({
    id: IdSchema,
    titleKey: I18nKey,
    bodyKey: I18nKey,
    /** Art id: client/assets/interludes/<artId>.png. */
    artId: IdSchema,
    weight: z.number().positive(),
    cooldownMinutes: z.number().int().min(1).max(1440).default(60),
    expiresMinutes: z.number().int().min(1).max(60).default(10),
    conditions: InterludeConditionsSchema,
    choices: z.array(InterludeChoiceSchema).min(2).max(4),
  })
  .superRefine((template, ctx) => {
    if (template.conditions.minDanger > template.conditions.maxDanger) {
      ctx.addIssue({
        code: 'custom',
        message: `interlude.${template.id}: minDanger > maxDanger`,
        path: ['conditions', 'minDanger'],
      });
    }
    const ids = new Set<string>();
    for (const [index, choice] of template.choices.entries()) {
      if (ids.has(choice.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `interlude.${template.id}: дубликат choice id ${choice.id}`,
          path: ['choices', index, 'id'],
        });
      }
      ids.add(choice.id);
    }
  });

export const InterludesFileSchema = z
  .object({
    version: z.string(),
    interludes: z.array(InterludeTemplateSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const ids = new Set<string>();
    for (const [index, template] of data.interludes.entries()) {
      if (ids.has(template.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат interlude id: ${template.id}`,
          path: ['interludes', index, 'id'],
        });
      }
      ids.add(template.id);
    }
  });

export type InterludeTemplate = z.infer<typeof InterludeTemplateSchema>;
export type InterludeChoice = z.infer<typeof InterludeChoiceSchema>;
export type InterludeConditions = z.infer<typeof InterludeConditionsSchema>;
export type InterludeRequirement = z.infer<typeof InterludeRequirementSchema>;
export type InterludesFile = z.infer<typeof InterludesFileSchema>;
