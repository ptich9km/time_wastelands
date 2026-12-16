// v0.90: every city has a helper robot whose NPC dialog carries the full city
// prosperity and contribution view (the same card shown in the right rail).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { npcRoutes } from '../server/api/npc';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Горожанин',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData as GameData);
  await app.register(npcRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('v0.90 city helper robots', () => {
  it('places a robot helper in every city location', () => {
    const cities = gameData.world.locations.filter((loc) => loc.type === 'city');
    expect(cities.length).toBeGreaterThanOrEqual(4);
    const npcById = new Map(gameData.npcs.npcs.map((npc) => [npc.id, npc]));
    for (const city of cities) {
      const robotId = city.npcIds.find(
        (id) => npcById.get(id)?.role === 'robot',
      );
      expect(robotId, `${city.id}: robot helper`).toBeTruthy();
      expect(npcById.get(robotId!)?.locationId).toBe(city.id);
    }
  });

  it('returns the city prosperity view in the robot dialog', async () => {
    const npcById = new Map(gameData.npcs.npcs.map((npc) => [npc.id, npc]));
    const cities = gameData.world.locations.filter((loc) => loc.type === 'city');
    for (const city of cities) {
      const robotId = city.npcIds.find(
        (id) => npcById.get(id)?.role === 'robot',
      )!;
      const res = await app.inject({
        method: 'GET',
        url: `/api/npc/${robotId}?lang=ru`,
      });
      expect(res.statusCode, robotId).toBe(200);
      const body = res.json();
      expect(body.npc.role).toBe('robot');
      expect(body.city?.locationId).toBe(city.id);
      expect(body.city?.contribution).toMatchObject({
        points: expect.any(Number),
        soldValue: expect.any(Number),
        crimeWins: expect.any(Number),
      });
      expect(Array.isArray(body.city?.history)).toBe(true);
      expect(body.cityLocation?.id).toBe(city.id);
      expect(body.cityLocation?.isCurrent).toBe(city.id === 'zarya');
    }
  });

  it('does not attach city data to ordinary city NPCs', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/npc/koval?lang=ru' });
    expect(res.statusCode).toBe(200);
    expect(res.json().city).toBeUndefined();
  });
});
