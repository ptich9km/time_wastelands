// v0.8: quest objectives must say where to go, not only what to do.

import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { questRoutes } from '../server/api/quest';

const gameData = loadGameData(path.resolve(__dirname, '..', 'data'));
let db: Database.Database | null = null;
let app: FastifyInstance | null = null;

afterEach(async () => {
  await app?.close();
  app = null;
  db?.close();
  db = null;
});

describe('v0.8 quest target metadata', () => {
  it('tells the player which mine entrance to reach', async () => {
    db = openDb(':memory:');
    createCharacter(db, {
      name: 'Разведчик',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    updateCharacter(db, { id: 1, level: 2 });
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(questRoutes);

    const first = await app.inject({ method: 'GET', url: '/api/quests' });
    const mine = first.json().available.find(
      (quest: { questId: string }) => quest.questId === 'mine_scout',
    );
    expect(mine.objectives[0]).toMatchObject({
      targetId: 'mine_entrance',
      targetNameKey: 'location.mine_entrance.name',
      targetLocationId: 'mine_entrance',
      targetLocationNameKey: 'location.mine_entrance.name',
      targetHere: false,
    });
    expect(mine.requirements.level).toBe(2);
    expect(mine.giverHere).toBe(false);

    const wake = first.json().available.find(
      (quest: { questId: string }) => quest.questId === 'wake_up',
    );
    expect(wake.giverHere).toBe(true);
    expect(wake.giverLocationId).toBe('zarya');
    expect(wake.giverLocationNameKey).toBe('location.zarya.name');

    updateCharacter(db, { id: 1, location_id: 'mine_entrance' });
    const atMine = await app.inject({ method: 'GET', url: '/api/quests' });
    const mineAgain = atMine.json().available.find(
      (quest: { questId: string }) => quest.questId === 'mine_scout',
    );
    expect(mineAgain.objectives[0].targetHere).toBe(true);
  });

  it('completes an explore quest taken at its own target location', async () => {
    db = openDb(':memory:');
    createCharacter(db, {
      name: 'Разведчик',
      startLocationId: 'soviet_base',
      items: gameData.items.items,
    });
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(questRoutes);

    const start = await app.inject({
      method: 'POST',
      url: '/api/quests/start',
      payload: { questId: 'faction_intro_soviet' },
    });
    expect(start.statusCode).toBe(200);
    const taken = start.json().completed.find(
      (quest: { questId: string }) => quest.questId === 'faction_intro_soviet',
    );
    expect(taken?.status).toBe('completed');
    expect(taken?.progress).toEqual({ 0: 1 });
  });
});
