// v0.6: scenario-master activities — generator, API and solo battle join.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { activityRoutes } from '../server/api/activities';
import { ensureWorldActivities } from '../server/game/world/activities';
import {
  getActivity,
  listActiveActivities,
} from '../server/db/activity-repo';
import { getActiveBattleForParticipant } from '../server/db/battle-repo';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

function makeDb(location = 'coal_pit'): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, level: 6, location_id: location });
  return db;
}

describe('scenario-master activity generator', () => {
  it('creates one solo activity at the current location and one server event', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    const activities = ensureWorldActivities({
      db,
      character,
      world: gameData.world,
      data: gameData.activities,
      now: 1_800_000_000_000,
      rng: () => 0,
    });
    const solo = activities.filter((entry) => entry.scope === 'solo');
    const server = activities.filter((entry) => entry.scope === 'server');
    expect(solo).toHaveLength(1);
    expect(solo[0].locationId).toBe('coal_pit');
    expect(solo[0].kind).toBe('solo_battle');
    expect(solo[0].mobIds.length).toBeGreaterThan(0);
    expect(server).toHaveLength(1);
    expect(server[0].kind).toBe('server_event');
    expect(listActiveActivities(db, new Date(1_800_000_000_000).toISOString()))
      .toHaveLength(2);
    db.close();
  });

  it('expires old activities and respects the solo cooldown', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    const first = ensureWorldActivities({
      db,
      character,
      world: gameData.world,
      data: gameData.activities,
      now: 1_800_000_000_000,
      rng: () => 0,
    });
    const solo = first.find((entry) => entry.scope === 'solo')!;
    expect(solo).toBeTruthy();

    const again = ensureWorldActivities({
      db,
      character,
      world: gameData.world,
      data: gameData.activities,
      now: 1_800_000_030_000,
      rng: () => 0,
    });
    expect(again.filter((entry) => entry.scope === 'solo')).toHaveLength(1);

    const later = ensureWorldActivities({
      db,
      character,
      world: gameData.world,
      data: gameData.activities,
      now: 1_800_000_200_000,
      rng: () => 0,
    });
    expect(later.filter((entry) => entry.scope === 'solo')).toHaveLength(1);
    db.close();
  });
});

describe('GET /api/activities + join', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(activityRoutes);
  });

  afterEach(async () => {
    delete process.env.GM_API_TOKEN;
    await app.close();
    db.close();
  });

  const post = (url: string, payload: unknown = {}) =>
    app.inject({ method: 'POST', url, payload: payload as Record<string, unknown> });

  it('returns the solo and server activities and starts a solo battle', async () => {
    const listed = await app.inject({ method: 'GET', url: '/api/activities' });
    expect(listed.statusCode).toBe(200);
    const body = listed.json();
    expect(body.activities.length).toBeGreaterThanOrEqual(2);
    const solo = body.activities.find(
      (entry: { scope: string; kind: string }) =>
        entry.scope === 'solo' && entry.kind === 'solo_battle',
    );
    expect(solo).toBeTruthy();
    expect(solo.locationId).toBe('coal_pit');
    expect(solo.titleKey).toContain('activity.');

    const joined = await post(`/api/activities/${solo.id}/join`, { lang: 'ru' });
    expect(joined.statusCode).toBe(200);
    const joinedBody = joined.json();
    expect(joinedBody.battle.status).toBe('active');
    const mobs = joinedBody.battle.participants.filter(
      (participant: { kind: string }) => participant.kind === 'mob',
    );
    expect(mobs.length).toBeGreaterThan(0);
    expect(getActivity(db, solo.id)?.status).toBe('claimed');
    expect(getActiveBattleForParticipant(db, 1)).not.toBeNull();

    const after = await app.inject({ method: 'GET', url: '/api/activities' });
    expect(
      after.json().activities.some(
        (entry: { id: number }) => entry.id === solo.id,
      ),
    ).toBe(false);
  });

  it('lets an external GM/MCP token materialize a template', async () => {
    process.env.GM_API_TOKEN = 'test-gm-token';
    const unauthorized = await app.inject({
      method: 'POST',
      url: '/api/gm/activities',
      payload: { templateId: 'server_caravan', locationId: 'ash_road' },
    });
    expect(unauthorized.statusCode).toBe(401);

    const res = await app.inject({
      method: 'POST',
      url: '/api/gm/activities',
      headers: { 'x-gm-token': 'test-gm-token' },
      payload: { templateId: 'server_caravan', locationId: 'ash_road' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().activity).toMatchObject({
      templateId: 'server_caravan',
      scope: 'server',
      locationId: 'ash_road',
    });
  });

  it('rejects a solo activity when the character is elsewhere', async () => {
    const listed = (await app.inject({
      method: 'GET',
      url: '/api/activities',
    })).json();
    const solo = listed.activities.find(
      (entry: { scope: string }) => entry.scope === 'solo',
    );
    updateCharacter(db, { id: 1, location_id: 'zarya' });
    const res = await post(`/api/activities/${solo.id}/join`, { lang: 'ru' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'activity_unavailable' });
    expect(getActivity(db, solo.id)?.status).toBe('active');
  });
});
