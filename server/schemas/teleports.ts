import { z } from 'zod';
import { IdSchema } from './common';

// v0.38: paid teleport network. Pads are ordinary POIs placed 3-5 graph steps
// away from the neutral start city; a jump lands 3-5 steps away from the
// faction base, never inside the city, so arrival does not start a massacre.
export const TeleportRouteSchema = z.object({
  id: IdSchema,
  from: IdSchema,
  to: IdSchema,
  factionId: IdSchema,
  // Small fee charged in characters.money (army tags in the UI).
  fee: z.number().int().min(1).max(10000),
});

export const TeleportsFileSchema = z
  .object({
    version: z.string(),
    routes: z.array(TeleportRouteSchema).min(1),
  })
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    const pairs = new Set<string>();
    for (const route of file.routes) {
      if (ids.has(route.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `teleports: duplicate route id ${route.id}`,
        });
      }
      ids.add(route.id);
      if (route.from === route.to) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `teleports.${route.id}: from and to are the same location`,
        });
      }
      const pair = `${route.from}->${route.to}`;
      if (pairs.has(pair)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `teleports.${route.id}: duplicate ${pair}`,
        });
      }
      pairs.add(pair);
    }
  });

export type TeleportRoute = z.infer<typeof TeleportRouteSchema>;
export type TeleportsFile = z.infer<typeof TeleportsFileSchema>;
