// v0.2-C2b-fix: dungeon UI follow-ups — run locks, strict dungeon-battle
// detection, server-side room advance, catalog endpoint and client helpers.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { getInventory } from '../server/db/inventory-repo';
import { getWorldState } from '../server/db/world-repo';
import { buildBattleState } from '../server/game/battle/start';
import { abandonBattle } from '../server/game/battle/service';
import { syncAfterBattle } from '../server/game/battle/sync';
import {
  createBattle,
  getBattle,
  getActiveBattleForCharacter,
  updateBattleState,
} from '../server/db/battle-repo';
import {
  enterDungeon,
  getActiveRun,
  getDungeon,
  getLatestRun,
  isDungeonBattle,
} from '../server/game/entities/dungeon';
import { dungeonRoutes } from '../server/api/dungeon';
import { worldRoutes } from '../server/api/world';
import { characterRoutes } from '../server/api/character';
import { inventoryRoutes } from '../server/api/inventory';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

const DUNGEONS = gameData.dungeons.dungeons;
const CLASSIC = getDungeon('pine_forest_cave', DUNGEONS)!;

function makeDb(location = 'pine_forest'): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, level: 6, location_id: location });
  return db;
}

function enter(db: Database.Database, dungeonId = 'pine_forest_cave') {
  const character = getCharacter(db)!;
  const result = enterDungeon(db, character, dungeonId, DUNGEONS);
  if (!result.ok) throw new Error(`enter failed: ${result.error}`);
  return result.run;
}

function roomBattle(db: Database.Database, runId: number, room: number) {
  const character = getCharacter(db)!;
  const dungeon = getDungeon('pine_forest_cave', DUNGEONS)!;
  const mobs = dungeon.rooms[room].mobIds.map(
    (id) => gameData.mobs.mobs.find((m) => m.id === id)!,
  );
  const state = buildBattleState(
    db,
    gameData.world,
    character,
    mobs,
    'ru',
    gameData.items.items,
    [],
    gameData.battleConfig,
  );
  state.context.dungeonRunId = runId;
  state.context.dungeonRoom = room;
  createBattle(db, state);
  return state;
}

function win(db: Database.Database, battleId: string) {
  const state = getBattle(db, battleId)!;
  const participants = state.participants.map((p) =>
    p.kind === 'mob' ? { ...p, hp: 0 } : p,
  );
  const victory = { ...state, participants, status: 'victory' as const, phase: 'finished' as const };
  updateBattleState(db, victory);
  return syncAfterBattle({
    db,
    state: victory,
    items: gameData.items.items,
    mobs: gameData.mobs.mobs,
    config: gameData.battleConfig,
    levelTable: gameData.levelTable,
    world: gameData.world,
    lang: 'ru',
    perks: gameData.perks.perks,
    professions: gameData.professions.professions,
    quests: gameData.quests.quests,
    dungeons: DUNGEONS,
  });
}

function countItem(db: Database.Database, itemId: string): number {
  return getInventory(db)
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

describe('run locks: travel / rest / heal / use', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(characterRoutes);
    await app.register(inventoryRoutes);
    await app.register(worldRoutes);
    await app.register(dungeonRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  const post = (url: string, payload: unknown = {}) =>
    app.inject({ method: 'POST', url, payload: payload as Record<string, unknown> });

  it('travel с активным run → 400 active_dungeon_run', async () => {
    enter(db);
    const res = await post('/api/travel', { to: 'zarya' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'active_dungeon_run' });
  });

  it('rest с активным run → 400 active_dungeon_run', async () => {
    enter(db);
    const res = await post('/api/character/rest');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'active_dungeon_run' });
  });

  it('heal с активным run → 400 active_dungeon_run', async () => {
    enter(db);
    const res = await post('/api/character/heal');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'active_dungeon_run' });
  });

  it('use аптечки в подземелье разрешён → 200', async () => {
    enter(db);
    updateCharacter(db, { id: 1, hp_current: 10 });
    const medkit = getInventory(db).find((row) => row.itemId === 'medkit')!;
    const res = await post('/api/inventory/use', { inventoryId: medkit.id });
    expect(res.statusCode).toBe(200);
    expect(res.json().healed).toBeGreaterThan(0);
    expect(res.json().character.hp_current).toBeGreaterThan(10);
  });
});

describe('isDungeonBattle: strict run id', () => {
  it('обычный бой у mine_entrance не считается подземельным и респавнит локацию', () => {
    const db = makeDb('mine_entrance');
    const character = getCharacter(db)!;
    const mob = gameData.mobs.mobs.find((m) => m.id === 'pipe_rat')!;
    const state = buildBattleState(
      db,
      gameData.world,
      character,
      [mob],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    createBattle(db, state);

    expect(isDungeonBattle(state)).toBe(false);
    abandonBattle({ db, gameData, state, lang: 'ru' });
    expect(getWorldState(db, 'mine_entrance')?.respawnAt).toBeTruthy();
    db.close();
  });

  it('бой комнаты подземелья → true и таймер респавна не трогается', () => {
    const db = makeDb();
    const run = enter(db);
    const state = roomBattle(db, run.id, 0);

    expect(isDungeonBattle(state)).toBe(true);
    abandonBattle({ db, gameData, state, lang: 'ru' });
    expect(getWorldState(db, 'mine_entrance')?.respawnAt ?? null).toBeNull();
    db.close();
  });
});

describe('auto-advance in syncAfterBattle', () => {
  it('победа в комнате 0 → current_room 1', () => {
    const db = makeDb();
    const run = enter(db);
    const state = roomBattle(db, run.id, 0);
    win(db, state.id);

    expect(getActiveRun(db)!.currentRoom).toBe(1);
    db.close();
  });

  it('победа в комнате 1 → current_room 2', () => {
    const db = makeDb();
    const run = enter(db);
    db.prepare('UPDATE dungeon_runs SET current_room = 1 WHERE id = ?').run(run.id);
    const state = roomBattle(db, run.id, 1);
    win(db, state.id);

    expect(getActiveRun(db)!.currentRoom).toBe(2);
    db.close();
  });

  it('победа в boss → completed, лут начислен, run закрыт', () => {
    const db = makeDb();
    const run = enter(db);
    db.prepare('UPDATE dungeon_runs SET current_room = 2 WHERE id = ?').run(run.id);
    const beforeMedkit = countItem(db, 'medkit');
    const state = roomBattle(db, run.id, 2);
    const result = win(db, state.id);

    expect(getActiveRun(db)).toBeNull();
    expect(getLatestRun(db)!.status).toBe('completed');
    expect(countItem(db, 'medkit')).toBe(beforeMedkit + 2);
    expect(result.rewards.loot).toEqual(
      expect.arrayContaining([
        { itemId: 'medkit', qty: 2 },
        { itemId: 'rat_pelt', qty: 5 },
      ]),
    );
    db.close();
  });

  it('повторный sync той же победы не сдвигает run второй раз', () => {
    const db = makeDb();
    const run = enter(db);
    const state = roomBattle(db, run.id, 0);
    win(db, state.id);
    win(db, state.id);

    expect(getActiveRun(db)!.currentRoom).toBe(1);
    db.close();
  });
});

describe('dungeon REST: /next and /current after the fix', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(dungeonRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  const post = (url: string, payload: unknown = {}) =>
    app.inject({ method: 'POST', url, payload: payload as Record<string, unknown> });

  it('/next после победы в комнате 0 → бой комнаты 1', async () => {
    await post('/api/dungeon/enter', { dungeonId: 'pine_forest_cave' });
    const first = (await post('/api/dungeon/next')).json();
    win(db, first.battle.id);

    const second = await post('/api/dungeon/next');
    expect(second.statusCode).toBe(200);
    expect(second.json().run.currentRoom).toBe(1);
    expect(second.json().room.mobIds).toEqual(CLASSIC.rooms[1].mobIds);
    expect(second.json().battle.status).toBe('active');
  });

  it('GET /current после boss → status completed + награды', async () => {
    await post('/api/dungeon/enter', { dungeonId: 'pine_forest_cave' });
    db.prepare('UPDATE dungeon_runs SET current_room = 2').run();
    const boss = (await post('/api/dungeon/next')).json();
    win(db, boss.battle.id);

    const res = await app.inject({ method: 'GET', url: '/api/dungeon/current' });
    expect(res.statusCode).toBe(200);
    expect(res.json().run.status).toBe('completed');
    expect(res.json().rewards.items).toEqual([
      { itemId: 'medkit', qty: 2 },
      { itemId: 'rat_pelt', qty: 5 },
    ]);
  });

  it('/next после boss → 400 already_completed', async () => {
    await post('/api/dungeon/enter', { dungeonId: 'pine_forest_cave' });
    db.prepare('UPDATE dungeon_runs SET current_room = 2').run();
    const boss = (await post('/api/dungeon/next')).json();
    win(db, boss.battle.id);

    const res = await post('/api/dungeon/next');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'already_completed' });
  });

  it('GET /api/dungeons → 7 подземелий, без mobIds', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/dungeons' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.dungeons).toHaveLength(41);
    for (const dungeon of body.dungeons) {
      if (dungeon.kind === 'mine') {
        expect(dungeon.roomsCount).toBeGreaterThanOrEqual(4);
        expect(dungeon.roomsCount).toBeLessThanOrEqual(256);
      } else {
        expect(dungeon.roomsCount).toBeGreaterThanOrEqual(3);
        expect(dungeon.roomsCount).toBeLessThanOrEqual(4);
      }
      expect(dungeon.bossNameKey).toBeTruthy();
      expect(dungeon.rooms).toHaveLength(dungeon.roomsCount);
      for (const room of dungeon.rooms) {
        expect(room).not.toHaveProperty('mobIds');
        expect(room).not.toHaveProperty('guaranteedLoot');
      }
      expect(dungeon).not.toHaveProperty('mobIds');
      expect(dungeon).not.toHaveProperty('guaranteedLoot');
    }
    expect(body.dungeons[0]).toMatchObject({
      id: 'deep_mine_dungeon',
      locationId: 'mine_entrance',
      minLevel: 2,
    });
  });

  it('GET /current без run → null', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/dungeon/current' });
    expect(res.body).toBe('null');
  });
});

describe('dungeon API without a character', () => {
  it('POST /enter → 404 no_character', async () => {
    const db = openDb(':memory:');
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(dungeonRoutes);

    const res = await app.inject({
      method: 'POST',
      url: '/api/dungeon/enter',
      payload: { dungeonId: 'pine_forest_cave' },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'no_character' });

    await app.close();
    db.close();
  });
});
