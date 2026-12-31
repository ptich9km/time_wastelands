import { z } from 'zod';
import { IdSchema, I18nKey } from './common';
import { ArtSchema } from './art';

export const LocationTypeSchema = z.enum(['city', 'waste', 'ruins', 'mine', 'road', 'camp']);
export const ConnectionTypeSchema = z.enum(['plain', 'road']);
export const AnomalyTypeSchema = z.enum(['spore_low', 'rot_low']);

export const ConnectionSchema = z.object({
  to: IdSchema,
  type: ConnectionTypeSchema.default('plain'),
});

// v0.11: radiation is a per-location HP/minute range, matching the TZ client
// string "Danger: %s - %s HP/min". Radiation cannot reduce HP below 1.
export const RadiationRangeSchema = z
  .object({
    min: z.number().int().min(0).max(100),
    max: z.number().int().min(0).max(100),
  })
  .refine((range) => range.max >= range.min, 'radiation.max >= radiation.min');
export type RadiationRange = z.infer<typeof RadiationRangeSchema>;

export const SpawnEntrySchema = z.object({
  mobId: IdSchema,
  weight: z.number().positive(),
  min: z.number().int().min(0).default(0),
  max: z.number().int().min(1).default(1),
}).refine(s => s.max >= s.min, 'spawn.max >= spawn.min');

export const LocationSchema = z.object({
  id: IdSchema,
  type: LocationTypeSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  ambientKeys: z.array(I18nKey).min(1).max(10),
  // v0.10: TimeZero-style world coordinates. The rectangle starts at
  // (-179, -179) in the top-left and ends at (180, 180) bottom-right.
  coords: z.object({
    x: z.number().int().min(-179).max(180),
    y: z.number().int().min(-179).max(180),
  }),
  dangerLevel: z.number().int().min(0).max(100),
  levelRange: z.tuple([z.number().int().min(1), z.number().int().min(1)])
    .refine(([a, b]) => b >= a, 'levelRange: [min, max], max >= min'),
  connections: z.array(ConnectionSchema).min(1),
  spawnTable: z.array(SpawnEntrySchema).default([]),
  // v1.99.6: elite group zone — every spawned mob is elite (x2 HP/damage/XP),
  // golden variants are disabled, and the spawn.eliteZoneDrop loot rolls.
  eliteZone: z.boolean().default(false),
  cover: z.boolean().default(false),
  anomaly: AnomalyTypeSchema.optional(),
  art: ArtSchema,
  shopId: IdSchema.optional(),
  npcIds: z.array(IdSchema).default([]),
  // v0.5: a non-city trade post (caravan_stop) can still host a workshop.
  crafting: z.boolean().default(false),
  // v0.26: a trade post may also run a bank; cities always do.
  bank: z.boolean().default(false),
  // v0.6: a trade post can host an enlistment office without becoming a full
  // city (and accidentally gaining bank/rest/heal services).
  missionOffice: z.boolean().default(false),
  // v0.6-LAN3: faction that controls the location. Reputation with it changes
  // shop prices and feeds the world-event context. v0.6 Spec-15: a free city
  // has no controller.
  controllingFaction: z.string().nullable().optional(),
  // v0.11: radiated wasteland/mine. Omitted means a safe location.
  radiation: RadiationRangeSchema.optional(),
  // v0.6 Spec-15: free city / faction base / contract board flags.
  freeCity: z.boolean().default(false),
  factionBase: z.string().optional(),
  contractBoard: z.boolean().default(false),
});

export const WorldFileSchema = z.object({
  version: z.string(),
  size: z.object({
    width: z.number().int().min(1).max(400),
    height: z.number().int().min(1).max(400),
  }),
  startLocationId: IdSchema,
  locations: z.array(LocationSchema).min(1),
}).superRefine((world, ctx) => {
  const ids = new Set<string>();
  const coords = new Map<string, string>();
  for (const [i, loc] of world.locations.entries()) {
    if (ids.has(loc.id)) {
      ctx.addIssue({ code: 'custom', message: `Дубликат location.id: ${loc.id}`, path: ['locations', i, 'id'] });
    }
    ids.add(loc.id);
    // v0.10: coordinates are absolute TZ coordinates (-179..180), validated by
    // LocationSchema; `size` is the display rectangle, not an origin.
    const key = `${loc.coords.x},${loc.coords.y}`;
    if (coords.has(key)) {
      ctx.addIssue({ code: 'custom', message: `Координаты заняты: ${coords.get(key)} и ${loc.id}`, path: ['locations', i, 'coords'] });
    }
    coords.set(key, loc.id);
  }

  // связи: двусторонние и существующие
  for (const [i, loc] of world.locations.entries()) {
    for (const [j, conn] of loc.connections.entries()) {
      const target = world.locations.find(l => l.id === conn.to);
      if (!target) {
        ctx.addIssue({ code: 'custom', message: `Связь в несуществующую локацию: ${loc.id} → ${conn.to}`, path: ['locations', i, 'connections', j] });
        continue;
      }
      const back = target.connections.some(c => c.to === loc.id);
      if (!back) {
        ctx.addIssue({ code: 'custom', message: `Асимметричная связь: ${loc.id} → ${target.id}`, path: ['locations', i, 'connections', j] });
      }
      // v0.10: connections are roads across the 360×360 map, not grid
      // adjacency. The pair itself is the travel contract.
    }
  }

  if (!ids.has(world.startLocationId)) {
    ctx.addIssue({ code: 'custom', message: `startLocationId не найден: ${world.startLocationId}`, path: ['startLocationId'] });
  }
});

export type Location = z.infer<typeof LocationSchema>;
export type WorldFile = z.infer<typeof WorldFileSchema>;
