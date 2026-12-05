// v0.11: mine catalog. The catalog is the source of truth for generated TZ
// mines; the 100-cell dungeon graph is derived from it deterministically so a
// save can be regenerated without hand-editing thousands of rooms.

import { z } from 'zod';
import { IdSchema } from './common';
import { BlockadeDangerBandSchema } from './blockades';

export const MineThemeSchema = z.enum([
  'spore',
  'bandit',
  'animal',
  'robot',
  'mixed',
]);
export type MineTheme = z.infer<typeof MineThemeSchema>;

export const MineCatalogEntrySchema = z.object({
  id: IdSchema,
  locationId: IdSchema,
  region: z.string().min(1),
  minLevel: z.number().int().min(1).max(10),
  dangerBand: BlockadeDangerBandSchema,
  theme: MineThemeSchema,
  mobIds: z.array(IdSchema).min(2).max(8),
  bossMobIds: z.array(IdSchema).min(1).max(8),
  lootItemIds: z.array(IdSchema).min(1).max(8),
  // Reuse a hand-authored dungeon (the two legacy mines) instead of generating
  // a new 100-cell graph for that location.
  existingDungeonId: IdSchema.optional(),
});
export type MineCatalogEntry = z.infer<typeof MineCatalogEntrySchema>;

export const MineCatalogFileSchema = z
  .object({
    version: z.string(),
    mines: z.array(MineCatalogEntrySchema).min(1),
  })
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    const locations = new Set<string>();
    for (const [i, mine] of file.mines.entries()) {
      if (ids.has(mine.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат mine.id: ${mine.id}`,
          path: ['mines', i, 'id'],
        });
      }
      ids.add(mine.id);
      if (locations.has(mine.locationId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Две шахты на локации ${mine.locationId}`,
          path: ['mines', i, 'locationId'],
        });
      }
      locations.add(mine.locationId);
    }
  });
export type MineCatalogFile = z.infer<typeof MineCatalogFileSchema>;

export interface MineCatalogRefs {
  locationIds: Set<string>;
  mobIds: Set<string>;
  itemIds: Set<string>;
  dungeonIds: Set<string>;
}

export function createMineCatalogFileSchema(refs: MineCatalogRefs) {
  return MineCatalogFileSchema.superRefine((file, ctx) => {
    for (const [i, mine] of file.mines.entries()) {
      if (!refs.locationIds.has(mine.locationId)) {
        ctx.addIssue({
          code: 'custom',
          message: `mine.${mine.id}: неизвестная locationId ${mine.locationId}`,
          path: ['mines', i, 'locationId'],
        });
      }
      for (const [j, mobId] of [...mine.mobIds, ...mine.bossMobIds].entries()) {
        if (!refs.mobIds.has(mobId)) {
          ctx.addIssue({
            code: 'custom',
            message: `mine.${mine.id}: неизвестный mobId ${mobId}`,
            path: ['mines', i, j < mine.mobIds.length ? 'mobIds' : 'bossMobIds', j % mine.mobIds.length],
          });
        }
      }
      for (const [j, itemId] of mine.lootItemIds.entries()) {
        if (!refs.itemIds.has(itemId)) {
          ctx.addIssue({
            code: 'custom',
            message: `mine.${mine.id}: неизвестный itemId ${itemId}`,
            path: ['mines', i, 'lootItemIds', j],
          });
        }
      }
      if (mine.existingDungeonId && !refs.dungeonIds.has(mine.existingDungeonId)) {
        ctx.addIssue({
          code: 'custom',
          message: `mine.${mine.id}: неизвестный existingDungeonId ${mine.existingDungeonId}`,
          path: ['mines', i, 'existingDungeonId'],
        });
      }
    }
  });
}
