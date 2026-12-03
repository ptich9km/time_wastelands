// v0.2-C2a: dungeon definitions (data/dungeons.json).
// Structural validation lives here; references to locations, mobs, items and
// i18n keys are checked by createDungeonsFileSchema / loader.crossValidate.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const DungeonRoomTypeSchema = z.enum(['combat', 'boss', 'safe']);
export type DungeonRoomType = z.infer<typeof DungeonRoomTypeSchema>;

export const DungeonKindSchema = z.enum(['dungeon', 'mine']).default('dungeon');
export type DungeonKind = z.infer<typeof DungeonKindSchema>;

export const DungeonLootEntrySchema = z.object({
  itemId: IdSchema,
  qty: z.number().int().min(1),
});
export type DungeonLootEntry = z.infer<typeof DungeonLootEntrySchema>;

// v0.6: mine progression is a graph of cells. Depth drives the mob level and
// pack size; every cell also lists its neighbours so the player walks the
// adit instead of pressing a single "next room" button.
export const DungeonRoomSchema = z
  .object({
    type: DungeonRoomTypeSchema,
    // A mine entrance (safe cell) has no mobs; combat/boss cells require a pool.
    mobIds: z.array(IdSchema).max(8).default([]),
    nameKey: I18nKey,
    guaranteedLoot: z.array(DungeonLootEntrySchema).min(1).optional(),
    depth: z.number().int().min(0).max(40).default(0),
    neighbors: z.array(z.number().int().min(0)).default([]),
    packSize: z.number().int().min(1).max(8).optional(),
    // TZ-style mine room number and grid position for the map renderer.
    number: z.number().int().min(0).max(99999).optional(),
    gridX: z.number().int().min(0).max(63).optional(),
    gridY: z.number().int().min(0).max(63).optional(),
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

export const DungeonMineCrateEntrySchema = z
  .object({
    itemId: IdSchema,
    weight: z.number().positive(),
    minQty: z.number().int().min(1).max(20).default(1),
    maxQty: z.number().int().min(1).max(20).default(1),
  })
  .superRefine((entry, ctx) => {
    if (entry.maxQty < entry.minQty) {
      ctx.addIssue({
        code: 'custom',
        message: 'maxQty не может быть меньше minQty',
        path: ['maxQty'],
      });
    }
  });
export type DungeonMineCrateEntry = z.infer<typeof DungeonMineCrateEntrySchema>;

export const DungeonMineBossSchema = z.object({
  // A mine boss is not tied to a fixed room. The game master rolls one eligible
  // cell when the mine event fires, and the row persists until the boss dies.
  mobIds: z.array(IdSchema).min(1).max(8),
  packSize: z.number().int().min(1).max(8).default(1),
  minDepth: z.number().int().min(0).max(40).default(1),
  nameKey: I18nKey,
  guaranteedLoot: z.array(DungeonLootEntrySchema).min(1),
});
export type DungeonMineBoss = z.infer<typeof DungeonMineBossSchema>;

export const DungeonMineConfigSchema = z.object({
  // Depth is measured in cells from the entrance. The player level does not
  // cap this: a deep cell may deliberately outlevel the character.
  levelPerDepth: z.number().min(0).max(5).default(1),
  hpPerLevel: z.number().min(0).max(2).default(0.15),
  damagePerLevel: z.number().min(0).max(2).default(0.12),
  statPerLevel: z.number().min(0).max(2).default(0.5),
  maxMobs: z.number().int().min(1).max(8).default(8),
  crateChance: z.number().min(0).max(1).default(0.35),
  crateLoot: z.array(DungeonMineCrateEntrySchema).min(1),
  // Optional so a future mine can be pure exploration; both current mines
  // define it and expose it to the GM boss event.
  boss: DungeonMineBossSchema.optional(),
});
export type DungeonMineConfig = z.infer<typeof DungeonMineConfigSchema>;

function reachableRooms(rooms: DungeonRoom[]): Set<number> {
  const seen = new Set<number>();
  const queue = [0];
  while (queue.length > 0) {
    const index = queue.shift()!;
    if (seen.has(index) || !rooms[index]) continue;
    seen.add(index);
    for (const next of rooms[index].neighbors) queue.push(next);
  }
  return seen;
}

export const DungeonSchema = z
  .object({
    id: IdSchema,
    nameKey: I18nKey,
    descriptionKey: I18nKey,
    locationId: IdSchema,
    minLevel: z.number().int().min(1),
    kind: DungeonKindSchema,
    mine: DungeonMineConfigSchema.optional(),
    rooms: z.array(DungeonRoomSchema).min(1).max(256),
  })
  .superRefine((dungeon, ctx) => {
    if (dungeon.kind === 'mine') {
      if (!dungeon.mine) {
        ctx.addIssue({
          code: 'custom',
          message: `dungeon.${dungeon.id}: kind=mine требует блок mine`,
          path: ['mine'],
        });
      }
      if (dungeon.rooms[0]?.type !== 'safe') {
        ctx.addIssue({
          code: 'custom',
          message: `dungeon.${dungeon.id}: вход шахты должен быть safe`,
          path: ['rooms', 0, 'type'],
        });
      }
      if (reachableRooms(dungeon.rooms).size !== dungeon.rooms.length) {
        ctx.addIssue({
          code: 'custom',
          message: `dungeon.${dungeon.id}: не все клетки шахты достижимы`,
          path: ['rooms'],
        });
      }
      for (const [i, room] of dungeon.rooms.entries()) {
        if (room.type === 'safe' && room.mobIds.length > 0) {
          ctx.addIssue({
            code: 'custom',
            message: `dungeon.${dungeon.id}: safe-клетка не может иметь мобов`,
            path: ['rooms', i, 'mobIds'],
          });
        }
        if (room.type !== 'safe' && room.mobIds.length === 0) {
          ctx.addIssue({
            code: 'custom',
            message: `dungeon.${dungeon.id}: боевая клетка требует mobIds`,
            path: ['rooms', i, 'mobIds'],
          });
        }
        if (room.neighbors.length === 0 && dungeon.rooms.length > 1) {
          ctx.addIssue({
            code: 'custom',
            message: `dungeon.${dungeon.id}: клетка ${i} не имеет соседей`,
            path: ['rooms', i, 'neighbors'],
          });
        }
        for (const next of room.neighbors) {
          if (next < 0 || next >= dungeon.rooms.length || next === i) {
            ctx.addIssue({
              code: 'custom',
              message: `dungeon.${dungeon.id}: некорректный сосед ${next} у клетки ${i}`,
              path: ['rooms', i, 'neighbors'],
            });
            continue;
          }
          if (!dungeon.rooms[next].neighbors.includes(i)) {
            ctx.addIssue({
              code: 'custom',
              message: `dungeon.${dungeon.id}: связь ${i}→${next} несимметрична`,
              path: ['rooms', i, 'neighbors'],
            });
          }
        }
      }
    } else {
      if (dungeon.mine) {
        ctx.addIssue({
          code: 'custom',
          message: `dungeon.${dungeon.id}: блок mine допустим только для kind=mine`,
          path: ['mine'],
        });
      }
      for (const [i, room] of dungeon.rooms.entries()) {
        if (room.type === 'safe') {
          ctx.addIssue({
            code: 'custom',
            message: `dungeon.${dungeon.id}: safe-клетка допустима только в шахте`,
            path: ['rooms', i, 'type'],
          });
        }
        if (room.mobIds.length === 0) {
          ctx.addIssue({
            code: 'custom',
            message: `dungeon.${dungeon.id}: комната без mobIds`,
            path: ['rooms', i, 'mobIds'],
          });
        }
      }
    }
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

      // v0.2-C2a: classic dungeons always end in a boss room. Mines do not:
      // their boss is spawned dynamically into an eligible cell by the GM.
      if (dungeon.kind !== 'mine') {
        const last = dungeon.rooms[dungeon.rooms.length - 1];
        if (last.type !== 'boss') {
          ctx.addIssue({
            code: 'custom',
            message: `dungeon.${dungeon.id}: последняя комната должна быть boss`,
            path: ['dungeons', i, 'rooms', dungeon.rooms.length - 1, 'type'],
          });
        }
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
      for (const [j, loot] of (dungeon.mine?.crateLoot ?? []).entries()) {
        if (!refs.itemIds.has(loot.itemId)) {
          ctx.addIssue({
            code: 'custom',
            message: `dungeon.${dungeon.id}: неизвестный itemId ящика ${loot.itemId}`,
            path: ['dungeons', i, 'mine', 'crateLoot', j, 'itemId'],
          });
        }
      }
      const boss = dungeon.mine?.boss;
      if (boss) {
        for (const [j, mobId] of boss.mobIds.entries()) {
          if (!refs.mobIds.has(mobId)) {
            ctx.addIssue({
              code: 'custom',
              message: `dungeon.${dungeon.id}: неизвестный mobId босса ${mobId}`,
              path: ['dungeons', i, 'mine', 'boss', 'mobIds', j],
            });
          }
        }
        for (const [j, loot] of boss.guaranteedLoot.entries()) {
          if (!refs.itemIds.has(loot.itemId)) {
            ctx.addIssue({
              code: 'custom',
              message: `dungeon.${dungeon.id}: неизвестный itemId босса ${loot.itemId}`,
              path: ['dungeons', i, 'mine', 'boss', 'guaranteedLoot', j, 'itemId'],
            });
          }
        }
      }
    }
  });
}
