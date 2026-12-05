// v0.11: TZ radiation, fixed blockades and 36 generated mines.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { worldRoutes } from '../server/api/world';
import { characterRoutes } from '../server/api/character';
import { loadI18n, setI18n } from '../server/i18n';
import { armorRadiationProtection, radiationDamage } from '../server/game/entities/radiation';
import { applyOnlineRegen } from '../server/game/entities/regeneration';
import type { Item } from '../server/schemas/items';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const MINES = gameData.mineCatalog!.mines;
const DUNGEONS = gameData.dungeons.dungeons;

let app: FastifyInstance | null = null;
let db: Database.Database | null = null;

afterEach(async () => {
  await app?.close();
  app = null;
  db?.close();
  db = null;
});

async function makeApp(locationId: string) {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Mine Tester',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  updateCharacter(db, {
    id: 1,
    level: 7,
    hp_current: 1,
    location_id: locationId,
    last_regen_at: new Date(Date.now() - 61_000).toISOString(),
  });
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  await app.register(characterRoutes);
  await app.register(worldRoutes);
  return app;
}

describe('v0.11 mines', () => {
  it('has 36 catalog entries and one 100-cell dungeon per mine location', () => {
    expect(MINES).toHaveLength(36);
    const locationIds = new Set(MINES.map((mine) => mine.locationId));
    expect(locationIds.size).toBe(36);
    const coords = new Set(
      gameData.world.locations
        .filter((loc) => locationIds.has(loc.id))
        .map((loc) => `${loc.coords.x},${loc.coords.y}`),
    );
    expect(coords.size).toBe(36);

    for (const mine of MINES) {
      const dungeons = DUNGEONS.filter((dungeon) => dungeon.locationId === mine.locationId);
      expect(dungeons, mine.id).toHaveLength(1);
      const dungeon = dungeons[0];
      expect(dungeon.kind).toBe('mine');
      expect(dungeon.rooms).toHaveLength(100);
      expect(dungeon.rooms[0].type).toBe('safe');
      expect(dungeon.rooms[0].neighbors.length).toBeGreaterThan(0);
    }
  });

  it('generates a 10x10 graph with unique numbering and reachable cells', () => {
    for (const mine of MINES) {
      const dungeon = DUNGEONS.find((entry) => entry.locationId === mine.locationId)!;
      const numbers = new Set(dungeon.rooms.map((room) => room.number));
      expect(numbers.size).toBe(100);
      const cells = new Set(dungeon.rooms.map((room) => `${room.gridX},${room.gridY}`));
      expect(cells.size).toBe(100);
      const seen = new Set<number>();
      const queue = [0];
      while (queue.length > 0) {
        const index = queue.shift()!;
        if (seen.has(index)) continue;
        seen.add(index);
        for (const next of dungeon.rooms[index].neighbors) queue.push(next);
      }
      expect(seen.size, dungeon.id).toBe(100);
    }
  });
});

describe('v0.11 radiation', () => {
  it('deals a range but never drops HP below 1', async () => {
    const server = await makeApp('haunted_mine_west');
    const res = await server.inject({ method: 'GET', url: '/api/character' });
    expect(res.statusCode).toBe(200);
    const body = res.json().character;
    expect(body.radiation.range).toEqual({ min: 1, max: 2 });
    expect(body.radiation.damage).toBeGreaterThanOrEqual(1);
  });

  it('clamps a lethal zone tick to 1 HP', () => {
    const local = openDb(':memory:');
    createCharacter(local, {
      name: 'Radiation Tester',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    updateCharacter(local, {
      id: 1,
      level: 1,
      hp_current: 1,
      last_regen_at: new Date(Date.now() - 61_000).toISOString(),
    });
    const character = local.prepare('SELECT * FROM characters WHERE id = 1').get() as never;
    const result = applyOnlineRegen(
      local,
      character,
      [],
      Date.now(),
      { radiation: { min: 100, max: 100 }, radiationProtection: 0, rng: () => 0 },
    );
    expect(result.character.hp_current).toBe(1);
    expect(result.radiationDamage).toBe(100);
    local.close();
  });

  it('applies percentage protection and the 100% immunity floor', () => {
    expect(radiationDamage({ min: 10, max: 10 }, 50, () => 0)).toBe(5);
    expect(radiationDamage({ min: 10, max: 10 }, 100, () => 0)).toBe(0);
  });

  it('uses explicit armor protection and a level fallback', () => {
    const explicit = {
      type: 'armor',
      level: 4,
      radiationProtection: 17,
    } as Item;
    const legacy = { type: 'armor', level: 4 } as Item;
    expect(armorRadiationProtection(explicit)).toBe(17);
    expect(armorRadiationProtection(legacy)).toBeGreaterThan(0);
  });
});

describe('v0.11 blockades', () => {
  it('starts a fixed blockade battle instead of a random encounter', async () => {
    const server = await makeApp('ash_road');
    const res = await server.inject({
      method: 'POST',
      url: '/api/travel',
      payload: { to: 'old_crossing' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.blockade.id).toBe('old_crossing_roadblock');
    expect(body.battle.context.blockadeId).toBe('old_crossing_roadblock');
    expect(body.battle.participants.filter((p: { kind: string }) => p.kind === 'mob')).toHaveLength(3);
    expect(body.toLocationId).toBe('old_crossing');
  });

  it('reports global blockade intel on the map', async () => {
    const server = await makeApp('ash_road');
    const res = await server.inject({ method: 'GET', url: '/api/world' });
    expect(res.statusCode).toBe(200);
    const oldCrossing = res.json().locations.find(
      (loc: { id: string }) => loc.id === 'old_crossing',
    );
    expect(oldCrossing.blockade.status).toBe('mobs');
    expect(oldCrossing.blockade.dangerBand).toBe('medium');
    expect(oldCrossing.radiation).toBeNull();
  });
});
