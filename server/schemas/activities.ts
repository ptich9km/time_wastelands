// v0.6: scenario-master activity templates. A template is a declarative
// activity; the world activity generator picks one and materializes it in the
// database. Solo battles carry a mob pack, server events are informational.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';
import { LocationTypeSchema } from './world';

export const ActivityKindSchema = z.enum(['solo_battle', 'server_event']);
export const ActivityScopeSchema = z.enum(['solo', 'server']);

export const ShopImportSchema = z.object({
  discountPercent: z.number().min(0).max(90).default(10),
  stockBonus: z.number().int().min(1).max(20).default(2),
});

export const ActivityTemplateSchema = z
  .object({
    id: IdSchema,
    kind: ActivityKindSchema,
    scope: ActivityScopeSchema,
    titleKey: I18nKey,
    descriptionKey: I18nKey,
    weight: z.number().positive(),
    durationMinutes: z.number().int().min(1).max(240).default(15),
    locationTypes: z.array(LocationTypeSchema).default([]),
    minDanger: z.number().int().min(0).max(100).default(0),
    maxDanger: z.number().int().min(0).max(100).default(100),
    mobIds: z.array(IdSchema).max(8).default([]),
    // v0.21: friendly NPCs that join the player's side. Only code-level patrol
    // definitions are allowed here, so an activity cannot reference an asset
    // mob that was not meant to fight for the player.
    allyMobIds: z.array(IdSchema).max(2).default([]),
    packSize: z.number().int().min(1).max(16).default(1),
    // v1.93: chance the "rescue" is a fake. A trapped activity joins with no
    // allies and `trapExtraMobs` additional enemies instead.
    trapChance: z.number().min(0).max(0.5).optional(),
    trapExtraMobs: z.number().int().min(0).max(8).default(2),
    // v0.6 economy: a server event may restock and discount a city shop once
    // per restock window. The shop reads these values from the template.
    shopImport: ShopImportSchema.optional(),
  })
  .superRefine((template, ctx) => {
    if (template.kind === 'solo_battle') {
      if (template.scope !== 'solo') {
        ctx.addIssue({
          code: 'custom',
          message: `activity.${template.id}: solo_battle требует scope=solo`,
          path: ['scope'],
        });
      }
      if (template.mobIds.length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: `activity.${template.id}: solo_battle требует mobIds`,
          path: ['mobIds'],
        });
      }
    } else {
      if (template.scope !== 'server') {
        ctx.addIssue({
          code: 'custom',
          message: `activity.${template.id}: server_event требует scope=server`,
          path: ['scope'],
        });
      }
      if (template.mobIds.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: `activity.${template.id}: server_event не может иметь mobIds`,
          path: ['mobIds'],
        });
      }
    }
    if (template.minDanger > template.maxDanger) {
      ctx.addIssue({
        code: 'custom',
        message: `activity.${template.id}: minDanger > maxDanger`,
        path: ['minDanger'],
      });
    }
    if (template.shopImport && template.kind !== 'server_event') {
      ctx.addIssue({
        code: 'custom',
        message: `activity.${template.id}: shopImport доступен только server_event`,
        path: ['shopImport'],
      });
    }
  });

export const ActivitiesFileSchema = z
  .object({
    version: z.string(),
    templates: z.array(ActivityTemplateSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const ids = new Set<string>();
    for (const [i, template] of data.templates.entries()) {
      if (ids.has(template.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат activity template id: ${template.id}`,
          path: ['templates', i, 'id'],
        });
      }
      ids.add(template.id);
    }
  });

export type ActivityTemplate = z.infer<typeof ActivityTemplateSchema>;
export type ActivitiesFile = z.infer<typeof ActivitiesFileSchema>;
