// v0.2-C2a: dungeon definitions (data/dungeons.json).
// Structural validation lives here; references to locations, mobs, items and
// i18n keys are checked by createDungeonsFileSchema / loader.crossValidate.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const DungeonRoomTypeSchema = z.enum(['combat', 'boss']);
export type DungeonRoomType = z.infer<typeof DungeonRoomTypeSchema>;

export const DungeonLootEntrySchema = z.object({
  itemId: IdSchema,
  qty: z.number().int().min(1),
});
export type DungeonLootEntry = z.infer<typeof DungeonLootEntrySchema>;

export const DungeonRoomSchema = z
  .object({
    type: DungeonRoomTypeSchema,
    mobIds: z.array(IdSchema).min(1).max(5),
    nameKey: I18nKey,
    guaranteedLoot: z.array(DungeonLootEntrySchema).min(1).optional(),
  })
  .superRefine((room, ctx) => {
    // v0.2-C2a: only the boss carries guaranteed loot.
    if (room.guaranteedLoot && room.type !== 'boss') {
      ctx.addIssue({
        code: 'custom',
        message: 'guaranteedLoot допустим только в комнате типа boss',
        path: ['guaranteedLoot'],
      });
    }
  });
export type DungeonRoom = z.infer<typeof DungeonRoomSchema>;

export const DungeonSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  locationId: IdSchema,
  minLevel: z.number().int().min(1),
  rooms: z.array(DungeonRoomSchema).min(1).max(7),
});
export type Dungeon = z.infer<typeof DungeonSchema>;

export const DungeonsFileSchema = z
  .object({
    version: z.string(),
    dungeons: z.array(DungeonSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const [i, dungeon] of data.dungeons.entries()) {
      if (seen.has(dungeon.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат dungeon.id: ${dungeon.id}`,
          path: ['dungeons', i, 'id'],
        });
      }
      seen.add(dungeon.id);

      // v0.2-C2a: the last room is always the boss room.
      const last = dungeon.rooms[dungeon.rooms.length - 1];
      if (last.type !== 'boss') {
        ctx.addIssue({
          code: 'custom',
          message: `dungeon.${dungeon.id}: последняя комната должна быть boss`,
          path: ['dungeons', i, 'rooms', dungeon.rooms.length - 1, 'type'],
        });
      }
    }
  });
export type DungeonsFile = z.infer<typeof DungeonsFileSchema>;

export interface DungeonRefs {
  locationIds: Set<string>;
  mobIds: Set<string>;
  itemIds: Set<string>;
}

/**
 * Reference-aware schema used by the loader at startup: the entrance
 * location, every room mob and every guaranteed loot item must exist.
 */
export function createDungeonsFileSchema(refs: DungeonRefs) {
  return DungeonsFileSchema.superRefine((data, ctx) => {
    for (const [i, dungeon] of data.dungeons.entries()) {
      if (!refs.locationIds.has(dungeon.locationId)) {
        ctx.addIssue({
          code: 'custom',
          message: `dungeon.${dungeon.id}: неизвестная locationId ${dungeon.locationId}`,
          path: ['dungeons', i, 'locationId'],
        });
      }
      for (const [j, room] of dungeon.rooms.entries()) {
        for (const [k, mobId] of room.mobIds.entries()) {
          if (!refs.mobIds.has(mobId)) {
            ctx.addIssue({
              code: 'custom',
              message: `dungeon.${dungeon.id}: неизвестный mobId ${mobId}`,
              path: ['dungeons', i, 'rooms', j, 'mobIds', k],
            });
          }
        }
        for (const [k, loot] of (room.guaranteedLoot ?? []).entries()) {
          if (!refs.itemIds.has(loot.itemId)) {
            ctx.addIssue({
              code: 'custom',
              message: `dungeon.${dungeon.id}: неизвестный itemId ${loot.itemId}`,
              path: ['dungeons', i, 'rooms', j, 'guaranteedLoot', k, 'itemId'],
            });
          }
        }
      }
    }
  });
}
