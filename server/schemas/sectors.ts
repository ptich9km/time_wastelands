import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

// v0.51: named map sectors group the existing locations without adding new
// ones. The central sector is the free city: it cannot be captured and hostile
// combat cannot start there (the Arena is training, not a battle).
export const SectorKindSchema = z.enum(['central', 'neutral', 'faction', 'frontier']);

export const SectorSchema = z
  .object({
    id: IdSchema,
    nameKey: I18nKey,
    kind: SectorKindSchema,
    // Set only for kind "faction"; must match a faction id.
    factionId: IdSchema.optional(),
    // Set only for kind "neutral": the teleport hub of that sector.
    hubLocationId: IdSchema.optional(),
    // Hostile battles and captures are rejected inside a safe zone.
    safeZone: z.boolean().default(false),
    capturable: z.boolean().default(true),
  })
  .superRefine((sector, ctx) => {
    if (sector.kind === 'faction' && !sector.factionId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `sectors.${sector.id}: kind "faction" requires factionId`,
      });
    }
    if (sector.kind !== 'faction' && sector.factionId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `sectors.${sector.id}: factionId is only valid for kind "faction"`,
      });
    }
    if (sector.kind === 'neutral' && !sector.hubLocationId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `sectors.${sector.id}: kind "neutral" requires hubLocationId`,
      });
    }
    if (sector.kind === 'central') {
      if (!sector.safeZone) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `sectors.${sector.id}: the central sector must be a safe zone`,
        });
      }
      if (sector.capturable) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `sectors.${sector.id}: the central sector cannot be capturable`,
        });
      }
    }
  });

export const SectorsFileSchema = z
  .object({
    version: z.string(),
    sectors: z.array(SectorSchema).min(1),
    // Every world location is assigned to exactly one sector.
    assignments: z.record(IdSchema, IdSchema),
  })
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    for (const sector of file.sectors) {
      if (ids.has(sector.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `sectors: duplicate sector id ${sector.id}`,
        });
      }
      ids.add(sector.id);
    }
    for (const [locationId, sectorId] of Object.entries(file.assignments)) {
      if (!ids.has(sectorId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `sectors.assignments.${locationId}: unknown sector ${sectorId}`,
        });
      }
    }
  });

export type Sector = z.infer<typeof SectorSchema>;
export type SectorsFile = z.infer<typeof SectorsFileSchema>;
