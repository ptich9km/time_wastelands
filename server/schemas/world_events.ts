import { z } from 'zod';
import { IdSchema, I18nKey } from './common';
import { LocationTypeSchema } from './world';

export const WorldEventToneSchema = z.enum(['calm', 'danger', 'loot', 'mystery']);

export const WorldEventSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  weight: z.number().positive(),
  tone: WorldEventToneSchema.default('calm'),
  locationTypes: z.array(LocationTypeSchema).default([]),
  minDanger: z.number().int().min(0).max(100).default(0),
  maxDanger: z.number().int().min(0).max(100).default(100),
  // Effects are read by the location/shop layers. 1 means no change.
  shopPriceMult: z.number().min(0.5).max(2).default(1),
  dangerMod: z.number().int().min(-50).max(50).default(0),
});

export const WorldEventsFileSchema = z
  .object({
    version: z.string(),
    events: z.array(WorldEventSchema).min(1),
    // Real-time length of one event window. All locations rotate together.
    windowMinutes: z.number().int().min(1).default(30),
  })
  .superRefine((data, ctx) => {
    const ids = new Set<string>();
    for (const [i, event] of data.events.entries()) {
      if (ids.has(event.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate world event id: ${event.id}`,
          path: ['events', i, 'id'],
        });
      }
      ids.add(event.id);
    }
  });

export type WorldEvent = z.infer<typeof WorldEventSchema>;
export type WorldEventsFile = z.infer<typeof WorldEventsFileSchema>;
