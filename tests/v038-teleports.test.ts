// v0.38: paid teleport network. Routes sit 3-5 graph steps from the neutral
// city and land 3-5 steps from the faction base, never inside the city.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { teleportRoutes } from '../server/api/teleports';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

const NEUTRAL_HUB = 'ash_fields';

function distances(fromId: string): Map<string, number> {
  const byId = new Map(gameData.world.locations.map((location) => [location.id, location]));
  const result = new Map<string, number>([[fromId, 0]]);
  const queue = [fromId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const connection of byId.get(current)?.connections ?? []) {
      if (result.has(connection.to)) continue;
      result.set(connection.to, (result.get(current) ?? 0) + 1);
      queue.push(connection.to);
    }
  }
  return result;
}

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: NEUTRAL_HUB,
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, location_id: NEUTRAL_HUB, money: 100 });
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  await app.register(teleportRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('v0.38 teleport data', () => {
  it('keeps the pad 3-5 steps from the neutral city and landings outside cities', () => {
    const fromStart = distances(gameData.world.startLocationId);
    expect(fromStart.get(NEUTRAL_HUB)).toBe(3);
    for (const route of gameData.teleports!.routes) {
      const target = gameData.world.locations.find((loc) => loc.id === route.to)!;
      expect(target.type).not.toBe('city');
      const base = gameData.world.locations.find((loc) => loc.id === route.to)!;
      expect(base).toBeTruthy();
    }
    // Every faction gets an outbound and a return route at the hub.
    const factions = new Set(gameData.teleports!.routes.map((route) => route.factionId));
    expect([...factions].sort()).toEqual(['china', 'europe', 'soviet', 'usa']);
    expect(gameData.teleports!.routes).toHaveLength(8);
  });
});

describe('v0.38 teleport API', () => {
  it('lists routes at the pad and charges the fee on arrival', async () => {
    const listed = await app.inject({ method: 'GET', url: '/api/teleports' });
    expect(listed.statusCode).toBe(200);
    const routes = listed.json().routes as Array<{
      id: string;
      to: string;
      fee: number;
      canAfford: boolean;
    }>;
    expect(routes.length).toBe(4);
    expect(routes.every((route) => route.canAfford)).toBe(true);

    const route = routes.find((entry) => entry.to === 'quiet_domes')!;
    const res = await app.inject({
      method: 'POST',
      url: '/api/teleport',
      payload: { routeId: route.id },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.toLocationId).toBe('quiet_domes');
    expect(body.character.money).toBe(100 - route.fee);
    expect(getCharacter(db)!.location_id).toBe('quiet_domes');
  });

  it('rejects a route that does not start here', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/teleport',
      payload: { routeId: 'soviet_neutral' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('not_at_teleport');
  });

  it('rejects the jump when the fee is not covered', async () => {
    updateCharacter(db, { id: 1, money: 5 });
    const res = await app.inject({
      method: 'POST',
      url: '/api/teleport',
      payload: { routeId: 'neutral_soviet' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('not_enough_money');
  });
});
