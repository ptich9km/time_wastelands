// v0.21: the stalker ambush activity brings a friendly NPC, and ordinary
// locations materialize searchable points of interest.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { activityRoutes } from '../server/api/activities';
import { poiRoutes } from '../server/api/poi';
import { getActivity } from '../server/db/activity-repo';
import { createActivityFromTemplate } from '../server/game/world/activities';
import { getPatrolMob } from '../server/game/entities/faction';
import { ensureLocationPois } from '../server/game/world/poi';
import { loadGameData } from '../server/schemas/loader';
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

describe('v0.21 event ally', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(activityRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('puts a friendly stalker on the player side of the ambush activity', async () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.9);
    try {
      const template = gameData.activities!.templates.find(
        (entry) => entry.id === 'solo_stalker_ambush',
      )!;
      const location = gameData.world.locations.find((entry) => entry.id === 'coal_pit')!;
      const activity = createActivityFromTemplate(db, template, location);

      const res = await app.inject({
        method: 'POST',
        url: `/api/activities/${activity.id}/join`,
        payload: { lang: 'ru' },
      });
      expect(res.statusCode).toBe(200);
      const battle = res.json().battle;
      const ally = battle.participants.find(
        (participant: { refId: string; side?: string }) =>
          participant.refId === 'stalker_ally',
      );
      expect(ally).toBeTruthy();
      expect(ally.side).toBe('player');
      expect(ally.kind).toBe('mob');
      expect(battle.turnOrder).toContain(ally.id);
      expect(getActivity(db, activity.id)?.status).toBe('claimed');
      // v1.93: not a trap roll — no trap line in the opening log.
      expect(battle.log.some((entry: { text?: string }) => entry.text?.includes('ловушк'))).toBe(false);
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('v1.93: a trapped rescue has no ally, extra enemies and a trap log line', async () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      const template = gameData.activities!.templates.find(
        (entry) => entry.id === 'solo_stalker_ambush',
      )!;
      const location = gameData.world.locations.find((entry) => entry.id === 'coal_pit')!;
      const activity = createActivityFromTemplate(db, template, location);

      const res = await app.inject({
        method: 'POST',
        url: `/api/activities/${activity.id}/join`,
        payload: { lang: 'ru' },
      });
      expect(res.statusCode).toBe(200);
      const battle = res.json().battle;
      expect(
        battle.participants.some(
          (participant: { refId: string }) => participant.refId === 'stalker_ally',
        ),
      ).toBe(false);
      // mock 0.1 also rolls the 1-16 pack at materialization → 1, trap adds
      // trapExtraMobs 2 → 3 enemies, within the 1-16 event cap.
      const enemies = battle.participants.filter(
        (participant: { kind: string }) => participant.kind === 'mob',
      );
      expect(enemies.length).toBe(3);
      expect(
        battle.log.some((entry: { text?: string }) => entry.text?.includes('ловушк')),
      ).toBe(true);
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('v1.93: the ally holds ground (guard profile never retreats or advances)', () => {
    const template = gameData.activities!.templates.find(
      (entry) => entry.id === 'solo_stalker_ambush',
    )!;
    expect(template.allyMobIds).toContain('stalker_ally');
    const stalker = getPatrolMob('stalker_ally');
    expect(stalker?.ai).toBe('guard');
    expect(gameData.battleConfig.ai.guard?.approach).toBe(false);
  });
});

describe('v0.21 points of interest', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(poiRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('picks POI fiction by terrain: roads, mines and ruins differ', () => {
    const character = getCharacter(db)!;
    const road = {
      ...gameData.world.locations.find((entry) => entry.id === 'old_crossing')!,
      dangerLevel: 45,
    };
    const mine = {
      ...gameData.world.locations.find((entry) => entry.id === 'coal_pit')!,
      dangerLevel: 45,
    };
    const roadPois = ensureLocationPois({
      db,
      character,
      location: road,
      now: 1_900_000_000_000,
      rng: () => 0.1,
    });
    const minePois = ensureLocationPois({
      db,
      character,
      location: mine,
      now: 1_900_000_100_000,
      rng: () => 0.1,
    });
    const roadSites = new Set([
      'abandoned', 'road_wreck', 'road_cache', 'tire_pile', 'tracks',
    ]);
    const mineSites = new Set([
      'mine_collapse', 'mine_cart', 'mine_cache', 'mine_gas', 'mine_tracks',
    ]);
    expect(roadPois.length).toBeGreaterThan(0);
    expect(minePois.length).toBeGreaterThan(0);
    expect(roadPois.every((poi) => roadSites.has(poi.siteKey))).toBe(true);
    expect(minePois.every((poi) => mineSites.has(poi.siteKey))).toBe(true);
  });

  it('retires a road POI whose site belongs to another terrain', () => {
    const character = getCharacter(db)!;
    const road = gameData.world.locations.find((entry) => entry.id === 'old_crossing')!;
    db.prepare(
      `INSERT INTO location_pois
         (character_id, location_id, kind, site_key, loot_json, mob_ids_json,
          pack_size, status, created_at)
       VALUES (?, ?, 'cache', 'ruin', '[]', '[]', 1, 'active', ?)`,
    ).run(character.id, road.id, new Date().toISOString());
    const pois = ensureLocationPois({
      db,
      character,
      location: road,
      now: Date.now(),
      rng: () => 0.1,
    });
    expect(pois.some((poi) => poi.siteKey === 'ruin')).toBe(false);
  });

  it('materializes a hidden cache and pays loot on search', async () => {
    const character = getCharacter(db)!;
    const location = gameData.world.locations.find((entry) => entry.id === 'coal_pit')!;
    const pois = ensureLocationPois({
      db,
      character,
      location,
      now: 1_900_000_000_000,
      rng: () => 0.99,
    });
    expect(pois.length).toBeGreaterThan(0);
    const poi = pois[0];
    expect(poi.kind).toBe('cache');

    const res = await app.inject({
      method: 'POST',
      url: `/api/pois/${poi.id}/search`,
      payload: { lang: 'ru' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.outcome).toBe('cache');
    expect(body.loot.length).toBeGreaterThan(0);
    expect(body.character).toBeTruthy();

    const again = await app.inject({
      method: 'POST',
      url: `/api/pois/${poi.id}/search`,
      payload: { lang: 'ru' },
    });
    expect(again.statusCode).toBe(400);
  });

  it('starts an ambush battle instead of paying loot', async () => {
    const character = getCharacter(db)!;
    const location = gameData.world.locations.find((entry) => entry.id === 'coal_pit')!;
    const pois = ensureLocationPois({
      db,
      character,
      location,
      now: 1_900_000_000_000,
      rng: () => 0,
    });
    const poi = pois.find((entry) => entry.kind === 'ambush');
    expect(poi).toBeTruthy();

    const res = await app.inject({
      method: 'POST',
      url: `/api/pois/${poi!.id}/search`,
      payload: { lang: 'ru' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.outcome).toBe('ambush');
    expect(body.battle.status).toBe('active');
    expect(body.battleId).toBeTruthy();
  });
});
