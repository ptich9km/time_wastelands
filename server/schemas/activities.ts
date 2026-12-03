// v0.6: scenario-master activity templates. A template is a declarative
// activity; the world activity generator picks one and materializes it in the
// database. Solo battles carry a mob pack, server events are informational.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';
import { LocationTypeSchema } from './world';

export const ActivityKindSchema = z.enum(['solo_battle', 'server_event']);
export const ActivityScopeSchema = z.enum(['solo', 'server']);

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
    packSize: z.number().int().min(1).max(8).default(1),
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
