// v0.6: read-only world chronicle API.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { feedRoutes } from '../server/api/feed';
import { addFeedEvent, listFeedEvents } from '../server/db/feed-repo';
import { spawnMineBoss } from '../server/db/mine-boss-repo';
import { getDungeon } from '../server/game/entities/dungeon';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

const DUNGEONS = gameData.dungeons.dungeons;
const MINE = getDungeon('coal_pit_mine', DUNGEONS)!;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, level: 5, location_id: 'zarya' });
  return db;
}

describe('world feed repository', () => {
  it('keeps the newest entries first', () => {
    const db = makeDb();
    addFeedEvent(db, 'gm_event', { nameKey: 'a', descriptionKey: 'b' });
    addFeedEvent(db, 'mine_boss_killed', { killer: 'Странник' });
    const events = listFeedEvents(db);
    expect(events.map((entry) => entry.kind)).toEqual([
      'mine_boss_killed',
      'gm_event',
    ]);
    expect(events[0].payload.killer).toBe('Странник');
    db.close();
  });
});

describe('GET /api/feed', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(feedRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('returns live world events, active bosses and the chronicle', async () => {
    const boss = spawnMineBoss(db, MINE, () => 0.999)!;
    addFeedEvent(db, 'mine_boss_spawned', {
      dungeonId: MINE.id,
      dungeonNameKey: MINE.nameKey,
      bossNameKey: MINE.mine!.boss!.nameKey,
    });

    const res = await app.inject({ method: 'GET', url: '/api/feed' });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.now).toBeTruthy();
    expect(body.world.length).toBeGreaterThan(0);
    expect(body.world[0].event.nameKey).toBeTruthy();
    expect(body.world[0].event.descriptionKey).toBeTruthy();
    expect(body.world[0].windowEnd).toBeTruthy();
    expect(body.bosses).toEqual([
      expect.objectContaining({
        dungeonId: MINE.id,
        dungeonNameKey: MINE.nameKey,
        bossNameKey: MINE.mine!.boss!.nameKey,
      }),
    ]);
    expect(body.bosses[0]).not.toHaveProperty('roomIndex');
    // v0.33: simulated players write to the chronicle too, so the mine event is
    // not necessarily the newest row.
    expect(
      body.events.find((event: { kind: string }) => event.kind === 'mine_boss_spawned'),
    ).toMatchObject({
      kind: 'mine_boss_spawned',
      payload: { dungeonId: MINE.id },
    });
    expect(boss.roomIndex).toBeGreaterThan(0);
  });
});
