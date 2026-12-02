import { z } from 'zod';
import { IdSchema, I18nKey } from './common';
import { LocationTypeSchema } from './world';

// v0.6-LANb: the AI game master picks a directive from this list. Events are
// intentionally declarative: the director chooses them, the server broadcasts
// them, and later stages can attach mechanical effects without changing the
// selection layer.
export const GmEventToneSchema = z.enum(['calm', 'danger', 'loot', 'mystery']);

export const GmEventSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  weight: z.number().positive(),
  tone: GmEventToneSchema.default('calm'),
  // Empty locationTypes means "any location type".
  locationTypes: z.array(LocationTypeSchema).default([]),
  minDanger: z.number().int().min(0).max(100).default(0),
  maxDanger: z.number().int().min(0).max(100).default(100),
  minPartySize: z.number().int().min(1).default(1),
  maxPartySize: z.number().int().min(1).max(5).default(5),
  // The director avoids repeating an event for this many picks.
  cooldown: z.number().int().min(0).default(2),
}).refine((event) => event.minDanger <= event.maxDanger, 'minDanger <= maxDanger')
  .refine((event) => event.minPartySize <= event.maxPartySize, 'minPartySize <= maxPartySize');

export const GmEventsFileSchema = z.object({
  version: z.string(),
  events: z.array(GmEventSchema).min(1),
}).superRefine((data, ctx) => {
  const ids = new Set<string>();
  for (const [i, event] of data.events.entries()) {
    if (ids.has(event.id)) {
      ctx.addIssue({ code: 'custom', message: `Дубликат gm event id: ${event.id}`, path: ['events', i, 'id'] });
    }
    ids.add(event.id);
  }
});

export type GmEvent = z.infer<typeof GmEventSchema>;
export type GmEventsFile = z.infer<typeof GmEventsFileSchema>;
