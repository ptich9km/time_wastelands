// MCP test API: deterministic helpers must stay isolated behind the plugin
// registration in server/index.ts (MCP_TEST_API=1).

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { getWorldState } from '../server/db/world-repo';
import { createCharacter } from '../server/game/entities/character';
import { testingRoutes } from '../server/api/testing';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

setI18n(loadI18n(DATA_DIR));

describe('MCP test API', () => {
  let app: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    app = Fastify();
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData);
    await app.register(testingRoutes);
    await app.listen({ port: 0 });
    const address = app.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
    createCharacter(app.db, {
      name: 'Тестовый',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
  });

  afterEach(async () => {
    await app.close();
    app.db.close();
  });

  const post = (url: string, payload: unknown = {}) =>
    fetch(`${baseUrl}${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

  it('GET /api/testing/status reports character, DB and empty battle state', async () => {
    const res = await fetch(`${baseUrl}/api/testing/status`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.mode).toBe('mcp-test');
    expect(body.accountMode).toBe(false);
    expect(body.character).toMatchObject({
      name: 'Тестовый',
      level: 1,
      locationId: gameData.world.startLocationId,
    });
    expect(body.activeBattle).toBeNull();
    expect(body.cooldowns).toEqual({ arenaRemainingMs: 0, restRemainingMs: 0 });
    expect(body.counts.items).toBe(gameData.items.items.length);
  });

  it('POST /api/testing/teleport changes location and reveals the map', async () => {
    const res = await post('/api/testing/teleport', { locationId: 'ash_road' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.location.id).toBe('ash_road');
    expect(getCharacter(app.db)!.location_id).toBe('ash_road');
    expect(getWorldState(app.db, 'ash_road')?.lastVisitedAt).not.toBeNull();

    const status = await fetch(`${baseUrl}/api/testing/status`).then((r) => r.json());
    expect(status.character.locationId).toBe('ash_road');
  });

  it('POST /api/testing/teleport rejects unknown locations and active battles', async () => {
    const unknown = await post('/api/testing/teleport', { locationId: 'no_such_place' });
    expect(unknown.status).toBe(400);
    expect((await unknown.json()).error).toBe('unknown_location');

    expect((await post('/api/testing/battle', { mobIds: ['pipe_rat'] })).status).toBe(201);
    const blocked = await post('/api/testing/teleport', { locationId: 'ash_road' });
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error).toBe('battle_already_active');
  });

  it('POST /api/testing/cooldowns/clear removes all test cooldowns', async () => {
    const character = getCharacter(app.db)!;
    app.db
      .prepare('INSERT INTO meta (key, value) VALUES (?, ?)')
      .run(`arena_last_start_at:${character.id}`, new Date().toISOString());
    app.db
      .prepare('INSERT INTO meta (key, value) VALUES (?, ?)')
      .run(`last_beggar_at:${character.id}`, new Date().toISOString());
    updateCharacter(app.db, { id: character.id, last_rest_at: new Date().toISOString() });

    const before = await fetch(`${baseUrl}/api/testing/status`).then((r) => r.json());
    expect(before.cooldowns.arenaRemainingMs).toBeGreaterThan(0);
    expect(before.cooldowns.restRemainingMs).toBeGreaterThan(0);

    const res = await post('/api/testing/cooldowns/clear');
    expect(res.status).toBe(200);
    expect((await res.json()).cleared).toEqual(['arena', 'rest', 'beggar']);

    const after = await fetch(`${baseUrl}/api/testing/status`).then((r) => r.json());
    expect(after.cooldowns).toEqual({ arenaRemainingMs: 0, restRemainingMs: 0 });
    expect(getCharacter(app.db)!.last_rest_at).toBeNull();
  });

  it('POST /api/testing/battle starts arbitrary mobs and enforces one active fight', async () => {
    const res = await post('/api/testing/battle', {
      mobIds: ['pipe_rat', 'ash_dog'],
      maxMobs: 3,
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.battleId).toBeTruthy();
    expect(body.state.participants).toHaveLength(3);

    const status = await fetch(`${baseUrl}/api/testing/status`).then((r) => r.json());
    expect(status.activeBattle.id).toBe(body.battleId);
    expect(status.activeBattle.participants).toHaveLength(3);

    const second = await post('/api/testing/battle', { mobIds: ['pipe_rat'] });
    expect(second.status).toBe(409);
    expect((await second.json()).error).toBe('battle_already_active');
  });

  it('POST /api/testing/activity materializes a scenario template', async () => {
    const res = await post('/api/testing/activity', {
      templateId: 'solo_stalker_ambush',
      locationId: 'coal_pit',
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.activity).toMatchObject({
      templateId: 'solo_stalker_ambush',
      scope: 'solo',
      kind: 'solo_battle',
      locationId: 'coal_pit',
    });
    expect(body.activity.mobIds.length).toBeGreaterThan(0);

    const unknown = await post('/api/testing/activity', {
      templateId: 'no_such_template',
      locationId: 'coal_pit',
    });
    expect(unknown.status).toBe(400);
    expect((await unknown.json()).error).toBe('unknown_template');
  });

  it('POST /api/testing/battle rejects unknown mobs', async () => {
    const res = await post('/api/testing/battle', { mobIds: ['no_such_mob'] });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('unknown_mob');
  });
});
