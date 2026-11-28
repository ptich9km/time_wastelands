// v0.2-C2a: dungeon framework — data/schema, run rules, REST API, battle
// integration (manual room advance, defeat ends the run).

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { getInventory } from '../server/db/inventory-repo';
import { buildBattleState } from '../server/game/battle/start';
import { syncAfterBattle } from '../server/game/battle/sync';
import { getBattle, getActiveBattleForCharacter, updateBattleState, createBattle } from '../server/db/battle-repo';
import {
  canEnter,
  completeDungeon,
  enterDungeon,
  exitDungeon,
  getActiveRun,
  getDungeon,
  nextRoom,
} from '../server/game/entities/dungeon';
import { dungeonRoutes } from '../server/api/dungeon';
import { battleRoutes } from '../server/api/battle';
import { loadGameData, type GameData } from '../server/schemas/loader';
import {
  createDungeonsFileSchema,
  DungeonsFileSchema,
  type DungeonsFile,
} from '../server/schemas/dungeons';
import { loadI18n, setI18n } from '../server/i18n';
import * as spawn from '../server/game/world/spawn';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

const DUNGEONS = gameData.dungeons.dungeons;
const DEEP_MINE = getDungeon('deep_mine_dungeon', DUNGEONS)!;

function refs() {
  return {
    locationIds: new Set(gameData.world.locations.map((l) => l.id)),
    mobIds: new Set(gameData.mobs.mobs.map((m) => m.id)),
    itemIds: new Set(gameData.items.items.map((i) => i.id)),
  };
}

function fileCopy(): DungeonsFile {
  return JSON.parse(JSON.stringify(gameData.dungeons)) as DungeonsFile;
}

function makeDb(level = 2, location = 'mine_entrance'): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, level, location_id: location });
  return db;
}

function winBattle(db: Database.Database, battleId: string) {
  const state = getBattle(db, battleId)!;
  const participants = state.participants.map((p) =>
    p.kind === 'mob' ? { ...p, hp: 0 } : p,
  );
  const victory = { ...state, participants, status: 'victory' as const, phase: 'finished' as const };
  updateBattleState(db, victory);
  const result = syncAfterBattle({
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
    dungeons: gameData.dungeons.dungeons,
  });
  return { victory, result };
}

function loseBattle(db: Database.Database, battleId: string) {
  const state = getBattle(db, battleId)!;
  const participants = state.participants.map((p) =>
    p.kind === 'player' ? { ...p, hp: 0 } : p,
  );
  const defeat = { ...state, participants, status: 'defeat' as const, phase: 'finished' as const };
  updateBattleState(db, defeat);
  return syncAfterBattle({
    db,
    state: defeat,
    items: gameData.items.items,
    mobs: gameData.mobs.mobs,
    config: gameData.battleConfig,
    levelTable: gameData.levelTable,
    world: gameData.world,
    lang: 'ru',
    perks: gameData.perks.perks,
    professions: gameData.professions.professions,
    quests: gameData.quests.quests,
  });
}

describe('data/dungeons.json + schemas', () => {
  it('загружает 2 подземелья, i18n-ключи есть в обоих языках', () => {
    expect(DUNGEONS.length).toBe(2);
    for (const dungeon of DUNGEONS) {
      expect(gameData.i18n.ru[dungeon.nameKey]).toBeTruthy();
      expect(gameData.i18n.en[dungeon.nameKey]).toBeTruthy();
      expect(gameData.i18n.ru[dungeon.descriptionKey]).toBeTruthy();
      expect(gameData.i18n.en[dungeon.descriptionKey]).toBeTruthy();
      for (const room of dungeon.rooms) {
        expect(gameData.i18n.ru[room.nameKey]).toBeTruthy();
        expect(gameData.i18n.en[room.nameKey]).toBeTruthy();
      }
    }
  });

  it('последняя комната не boss → ошибка схемы', () => {
    const file = fileCopy();
    file.dungeons[0].rooms[2].type = 'combat';
    const result = DungeonsFileSchema.safeParse(file);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes('boss'))).toBe(true);
    }
  });

  it('guaranteedLoot у combat-комнаты → ошибка схемы', () => {
    const file = fileCopy();
    file.dungeons[0].rooms[0].guaranteedLoot = [{ itemId: 'medkit', qty: 1 }];
    const result = DungeonsFileSchema.safeParse(file);
    expect(result.success).toBe(false);
  });

  it('crossValidate: несуществующая locationId → ошибка', () => {
    const file = fileCopy();
    file.dungeons[0].locationId = 'no_such_place';
    const result = createDungeonsFileSchema(refs()).safeParse(file);
    expect(result.success).toBe(false);
  });

  it('crossValidate: несуществующий mobId → ошибка', () => {
    const file = fileCopy();
    file.dungeons[0].rooms[0].mobIds = ['ghost_rat'];
    const result = createDungeonsFileSchema(refs()).safeParse(file);
    expect(result.success).toBe(false);
  });
});

describe('canEnter', () => {
  it('level < minLevel → level', () => {
    const db = makeDb(1, 'mine_entrance');
    const character = getCharacter(db)!;
    expect(canEnter(db, character, DEEP_MINE)).toEqual({ ok: false, error: 'level' });
    db.close();
  });

  it('персонаж не в локации подземелья → not_in_location', () => {
    const db = makeDb(5, 'zarya');
    const character = getCharacter(db)!;
    expect(canEnter(db, character, DEEP_MINE)).toEqual({
      ok: false,
      error: 'not_in_location',
    });
    db.close();
  });

  it('уже есть активный run → already_in_dungeon', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    expect(enterDungeon(db, character, DEEP_MINE.id, DUNGEONS).ok).toBe(true);
    expect(canEnter(db, character, DEEP_MINE)).toEqual({
      ok: false,
      error: 'already_in_dungeon',
    });
    db.close();
  });

  it('активный бой без run → active_battle', () => {
    const db = makeDb();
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
    expect(canEnter(db, character, DEEP_MINE)).toEqual({
      ok: false,
      error: 'active_battle',
    });
    db.close();
  });
});

describe('dungeon runs', () => {
  it('enterDungeon: run active, current_room 0', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    const result = enterDungeon(db, character, DEEP_MINE.id, DUNGEONS);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected enter');
    expect(result.run.status).toBe('active');
    expect(result.run.currentRoom).toBe(0);
    expect(result.room).toEqual(DEEP_MINE.rooms[0]);
    const row = db.prepare('SELECT current_room FROM dungeon_runs WHERE id = ?').get(result.run.id) as {
      current_room: number;
    };
    expect(row.current_room).toBe(0);
    db.close();
  });

  it('nextRoom: комната 0 → 1', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    const entered = enterDungeon(db, character, DEEP_MINE.id, DUNGEONS);
    if (!entered.ok) throw new Error('expected enter');
    const result = nextRoom(db, entered.run, DUNGEONS);
    expect(result.ok).toBe(true);
    if (!result.ok || 'completed' in result) throw new Error('expected room');
    expect(result.run.currentRoom).toBe(1);
    expect(result.room).toEqual(DEEP_MINE.rooms[1]);
    db.close();
  });

  it('nextRoom: последняя комната → completed + награды', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    const entered = enterDungeon(db, character, DEEP_MINE.id, DUNGEONS);
    if (!entered.ok) throw new Error('expected enter');
    db.prepare('UPDATE dungeon_runs SET current_room = 2 WHERE id = ?').run(entered.run.id);

    const result = nextRoom(db, { ...entered.run, currentRoom: 2 }, DUNGEONS);
    expect(result.ok).toBe(true);
    if (!result.ok || !('completed' in result)) throw new Error('expected completed');
    expect(result.run.status).toBe('completed');
    expect(result.run.finishedAt).not.toBeNull();
    expect(result.rewards.items).toEqual([
      { itemId: 'medkit', qty: 2 },
      { itemId: 'army_tag', qty: 5 },
    ]);
    db.close();
  });

  it('completeDungeon: гарантированный лут начислен ровно один раз', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    const entered = enterDungeon(db, character, DEEP_MINE.id, DUNGEONS);
    if (!entered.ok) throw new Error('expected enter');
    const count = (itemId: string) =>
      getInventory(db)
        .filter((row) => row.itemId === itemId)
        .reduce((sum, row) => sum + row.qty, 0);
    const beforeMedkit = count('medkit');
    const beforeTags = count('army_tag');

    const done = completeDungeon(db, entered.run, DEEP_MINE, character);
    expect(done.ok).toBe(true);
    expect(count('medkit')).toBe(beforeMedkit + 2);
    expect(count('army_tag')).toBe(beforeTags + 5);

    const again = completeDungeon(db, entered.run, DEEP_MINE, character);
    expect(again).toEqual({ ok: false, error: 'not_active' });
    expect(count('medkit')).toBe(beforeMedkit + 2);
    db.close();
  });

  it('exitDungeon: status failed, HP не меняется', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    const entered = enterDungeon(db, character, DEEP_MINE.id, DUNGEONS);
    if (!entered.ok) throw new Error('expected enter');
    const hpBefore = getCharacter(db)!.hp_current;

    const closed = exitDungeon(db, entered.run, 'failed');
    expect(closed.status).toBe('failed');
    expect(closed.finishedAt).not.toBeNull();
    expect(getActiveRun(db)).toBeNull();
    expect(getCharacter(db)!.hp_current).toBe(hpBefore);
    db.close();
  });
});

describe('battle integration', () => {
  it('после победы в комнате run остаётся active и сдвигается вперёд', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    const entered = enterDungeon(db, character, DEEP_MINE.id, DUNGEONS);
    if (!entered.ok) throw new Error('expected enter');
    const mobs = DEEP_MINE.rooms[0].mobIds.map(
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
    // Simulate the API link: the room battle belongs to run 0 / room 0.
    state.context.dungeonRunId = entered.run.id;
    state.context.dungeonRoom = 0;
    createBattle(db, state);

    const rollSpy = vi.spyOn(spawn, 'rollEncounter');
    winBattle(db, state.id);

    expect(rollSpy).not.toHaveBeenCalled();
    expect(getActiveBattleForCharacter(db)).toBeNull();
    const run = getActiveRun(db)!;
    expect(run.status).toBe('active');
    // v0.2-C2b-fix: sync advances the run instead of leaving a client hint.
    expect(run.currentRoom).toBe(1);
    db.close();
  });

  it('после поражения в подземелье run → failed', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    const entered = enterDungeon(db, character, DEEP_MINE.id, DUNGEONS);
    if (!entered.ok) throw new Error('expected enter');
    const mobs = DEEP_MINE.rooms[0].mobIds.map(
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
    createBattle(db, state);

    loseBattle(db, state.id);

    expect(getActiveRun(db)).toBeNull();
    const row = db
      .prepare('SELECT status FROM dungeon_runs WHERE id = ?')
      .get(entered.run.id) as { status: string };
    expect(row.status).toBe('failed');
    expect(getCharacter(db)!.location_id).toBe(gameData.world.startLocationId);
    db.close();
  });
});

describe('dungeon REST API', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(battleRoutes);
    await app.register(dungeonRoutes);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
    db.close();
  });

  const post = (url: string, payload: unknown = {}) =>
    app.inject({ method: 'POST', url, payload: payload as Record<string, unknown> });

  it('GET /api/dungeon/current → null без активного run', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/dungeon/current' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('null');
  });

  it('enter → current; next запускает бой комнаты 0 без сдвига', async () => {
    const enter = await post('/api/dungeon/enter', { dungeonId: 'deep_mine_dungeon' });
    expect(enter.statusCode).toBe(200);
    const entered = enter.json();
    expect(entered.run.status).toBe('active');
    expect(entered.run.currentRoom).toBe(0);

    const current = await app.inject({ method: 'GET', url: '/api/dungeon/current' });
    expect(current.json().run.currentRoom).toBe(0);

    const next = await post('/api/dungeon/next');
    expect(next.statusCode).toBe(200);
    const body = next.json();
    expect(body.run.currentRoom).toBe(0);
    expect(body.battle.status).toBe('active');
    const mobs = body.battle.participants.filter(
      (p: { kind: string }) => p.kind === 'mob',
    );
    expect(mobs).toHaveLength(2);
    expect(mobs.every((p: { refId: string }) => p.refId === 'pipe_rat')).toBe(true);
  });

  it('полный проход: sync сдвигает run, босс завершает забег', async () => {
    const enter = await post('/api/dungeon/enter', { dungeonId: 'deep_mine_dungeon' });
    expect(enter.statusCode).toBe(200);

    // Room 0: two pipe rats — the win itself advances the run to room 1.
    const first = (await post('/api/dungeon/next')).json();
    expect(first.run.currentRoom).toBe(0);
    winBattle(db, first.battle.id);
    const afterFirst = (await app.inject({ method: 'GET', url: '/api/dungeon/current' })).json();
    expect(afterFirst.run.currentRoom).toBe(1);

    // Room 1: spore youth + pipe rat.
    const second = (await post('/api/dungeon/next')).json();
    expect(second.run.currentRoom).toBe(1);
    expect(second.room.mobIds).toEqual(['spore_youth', 'pipe_rat']);
    winBattle(db, second.battle.id);

    // Room 2: boss rat elder.
    const third = (await post('/api/dungeon/next')).json();
    expect(third.run.currentRoom).toBe(2);
    expect(third.room.type).toBe('boss');
    winBattle(db, third.battle.id);

    // v0.2-C2b-fix: the boss win completes the run inside sync and pays loot.
    const current = (await app.inject({ method: 'GET', url: '/api/dungeon/current' })).json();
    expect(current.run.status).toBe('completed');
    expect(current.rewards.items).toEqual([
      { itemId: 'medkit', qty: 2 },
      { itemId: 'army_tag', qty: 5 },
    ]);
    const inventory = getInventory(db);
    expect(inventory.some((row) => row.itemId === 'army_tag')).toBe(true);

    // Nothing left to start.
    const done = await post('/api/dungeon/next');
    expect(done.statusCode).toBe(400);
    expect(done.json()).toEqual({ error: 'already_completed' });
  });

  it('next при активном бою → 400 active_battle', async () => {
    await post('/api/dungeon/enter', { dungeonId: 'deep_mine_dungeon' });
    const first = await post('/api/dungeon/next');
    expect(first.statusCode).toBe(200);

    const again = await post('/api/dungeon/next');
    expect(again.statusCode).toBe(400);
    expect(again.json()).toEqual({ error: 'active_battle' });
  });

  it('exit → status failed, HP не восстановлено', async () => {
    await post('/api/dungeon/enter', { dungeonId: 'deep_mine_dungeon' });
    const hpBefore = getCharacter(db)!.hp_current;
    const res = await post('/api/dungeon/exit');
    expect(res.statusCode).toBe(200);
    expect(res.json().character.hp_current).toBe(hpBefore);
    expect(getActiveRun(db)).toBeNull();
  });

  it('enter вне локации → 400 not_in_location', async () => {
    updateCharacter(db, { id: 1, location_id: 'zarya' });
    const res = await post('/api/dungeon/enter', { dungeonId: 'deep_mine_dungeon' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'not_in_location' });
  });
});
