// v0.6: mine graph, depth scaling and battlefield crates.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getInventory } from '../server/db/inventory-repo';
import {
  enterDungeon,
  getActiveRun,
  getDungeon,
  getRunById,
  moveDungeonRoom,
  retreatDungeon,
} from '../server/game/entities/dungeon';
import { startBattle, processBattleAction } from '../server/game/battle/service';
import { scaleMobForMine, minePack } from '../server/game/battle/mine';
import { dungeonRoutes } from '../server/api/dungeon';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { DungeonsFileSchema, type DungeonsFile } from '../server/schemas/dungeons';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

const DUNGEONS = gameData.dungeons.dungeons;
const MINE = getDungeon('coal_pit_mine', DUNGEONS)!;

function fileCopy(): DungeonsFile {
  return JSON.parse(JSON.stringify(gameData.dungeons)) as DungeonsFile;
}

function makeDb(level = 3, location = 'coal_pit'): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Шахтёр',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, level, location_id: location });
  return db;
}

function countItem(db: Database.Database, itemId: string): number {
  return getInventory(db)
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

function enterMine(db: Database.Database) {
  const character = getCharacter(db)!;
  const result = enterDungeon(db, character, MINE.id, DUNGEONS);
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe('mine data and schema', () => {
  it('is a 10×10 graph with a safe entrance and increasing packs', () => {
    expect(MINE.kind).toBe('mine');
    expect(MINE.rooms).toHaveLength(100);
    expect(MINE.rooms[0]).toMatchObject({ type: 'safe', depth: 0, number: 900, neighbors: [1, 10] });
    expect(MINE.rooms[99]).toMatchObject({ type: 'combat', depth: 18, number: 999, packSize: 8 });
    expect(MINE.mine?.boss?.mobIds.length).toBeGreaterThan(0);
  });

  it('rejects an asymmetric graph', () => {
    const file = fileCopy();
    const mine = file.dungeons.find((entry) => entry.id === 'coal_pit_mine')!;
    mine.rooms[1].neighbors = [0, 2];
    const result = DungeonsFileSchema.safeParse(file);
    expect(result.success).toBe(false);
  });

  it('rejects a mine without a safe entrance', () => {
    const file = fileCopy();
    const mine = file.dungeons.find((entry) => entry.id === 'coal_pit_mine')!;
    mine.rooms[0].type = 'combat';
    mine.rooms[0].mobIds = ['pipe_rat'];
    const result = DungeonsFileSchema.safeParse(file);
    expect(result.success).toBe(false);
  });
});

describe('depth scaling', () => {
  it('raises level, hp and damage but leaves the base template untouched', () => {
    const base = gameData.mobs.mobs.find((mob) => mob.id === 'pipe_rat')!;
    const scaled = scaleMobForMine(base, 5, MINE.mine!);
    expect(scaled.level).toBe(base.level + 2);
    expect(scaled.hp).toBeGreaterThan(base.hp);
    expect(scaled.attack.max).toBeGreaterThan(base.attack.max);
    expect(base.level).toBe(1);
  });

  it('expands a cell pool to the requested pack size', () => {
    expect(minePack(MINE.rooms[1])).toEqual(['pipe_rat', 'cave_bat']);
    expect(minePack(MINE.rooms[4])).toHaveLength(4);
    expect(minePack(MINE.rooms[99])).toHaveLength(8);
  });
});

describe('mine run graph', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = makeDb();
  });

  afterEach(() => db.close());

  it('enters at cell 0 and moves into an uncleared cell to start its fight', () => {
    const entered = enterMine(db);
    expect(entered.run.currentRoom).toBe(0);
    expect(entered.run.clearedRooms).toEqual([]);

    const character = getCharacter(db)!;
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: minePack(MINE.rooms[1]),
      lang: 'ru',
      maxMobs: MINE.mine!.maxMobs,
      skipLevelCheck: true,
      mine: { depth: MINE.rooms[1].depth, config: MINE.mine! },
      dungeonRun: { id: entered.run.id, room: 1, dungeonId: MINE.id },
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.state.context.mine).toMatchObject({ depth: 1 });
    const mobs = started.state.participants.filter((p) => p.kind === 'mob');
    expect(mobs).toHaveLength(2);
    expect(mobs.every((mob) => (mob.mobLevel ?? 0) >= 1)).toBe(true);

    const moved = moveDungeonRoom(db, entered.run, 1)!;
    expect(moved.currentRoom).toBe(1);
  });

  it('the deepest cell can field eight scaled NPCs', () => {
    const character = getCharacter(db)!;
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: minePack(MINE.rooms[99]),
      lang: 'ru',
      maxMobs: MINE.mine!.maxMobs,
      skipLevelCheck: true,
      mine: { depth: MINE.rooms[99].depth, config: MINE.mine! },
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const mobs = started.state.participants.filter((p) => p.kind === 'mob');
    expect(mobs).toHaveLength(8);
    expect(mobs.every((mob) => (mob.mobLevel ?? 0) >= 6)).toBe(true);
  });

  it('retreat returns to cell 0 without losing cleared cells', () => {
    const entered = enterMine(db);
    db.prepare('UPDATE dungeon_runs SET cleared_json = ? WHERE id = ?').run(
      JSON.stringify([0, 1]),
      entered.run.id,
    );
    const moved = moveDungeonRoom(db, entered.run, 1)!;
    const back = retreatDungeon(db, moved)!;
    expect(back.currentRoom).toBe(0);
    expect(back.clearedRooms).toEqual([0, 1]);
  });
});

describe('battlefield crate', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = makeDb();
  });

  afterEach(() => db.close());

  it('spawns only when rolled and awards loot only after opening', () => {
    const character = getCharacter(db)!;
    const config = { ...MINE.mine!, crateChance: 1 };
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: ['pipe_rat'],
      lang: 'ru',
      maxMobs: 8,
      skipLevelCheck: true,
      mine: { depth: 1, config },
      rng: () => 0,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const state = started.state;
    const crate = state.crates?.[0];
    expect(crate).toBeTruthy();
    if (!crate) return;
    expect(crate.opened).toBe(false);

    const before = countItem(db, crate.itemId);
    // Merely spawning the crate must not pay the player.
    expect(before).toBe(0);
    const player = state.participants.find((p) => p.kind === 'player')!;
    const moved = {
      ...state,
      participants: state.participants.map((p) =>
        p.id === player.id ? { ...p, hex: crate.hex } : p,
      ),
    };
    const result = processBattleAction({
      db,
      gameData,
      state: moved,
      action: { type: 'openCrate', crateId: crate.id },
      lang: 'ru',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.crates?.[0].opened).toBe(true);
    expect(countItem(db, crate.itemId)).toBe(before + crate.qty);
    expect(result.logEntries.some((entry) => entry.text.includes('Ящик'))).toBe(true);
  });

  it('does not open a crate from range', () => {
    const character = getCharacter(db)!;
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: ['pipe_rat'],
      lang: 'ru',
      maxMobs: 8,
      skipLevelCheck: true,
      mine: { depth: 1, config: { ...MINE.mine!, crateChance: 1 } },
      rng: () => 0,
    });
    if (!started.ok) throw new Error(started.error);
    const crate = started.state.crates![0];
    const player = started.state.participants.find((p) => p.kind === 'player')!;
    const result = processBattleAction({
      db,
      gameData,
      state: {
        ...started.state,
        participants: started.state.participants.map((p) =>
          p.id === player.id ? { ...p, hex: { q: 15, r: 7 } } : p,
        ),
      },
      action: { type: 'openCrate', crateId: crate.id },
      lang: 'ru',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('crate_out_of_range');
  });
});

describe('mine REST API', () => {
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

  it('catalog exposes the mine graph and hides mob ids', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/dungeons' });
    const mine = res.json().dungeons.find((entry: { id: string }) => entry.id === MINE.id);
    expect(mine.kind).toBe('mine');
    expect(mine.rooms).toHaveLength(100);
    expect(mine.rooms[0]).toMatchObject({
      type: 'safe',
      depth: 0,
      number: 900,
      neighbors: [1, 10],
    });
    expect(mine.rooms[0].mobIds).toBeUndefined();
  });

  it('next is rejected for a mine; move starts the adjacent cell fight', async () => {
    await post('/api/dungeon/enter', { dungeonId: MINE.id });
    const next = await post('/api/dungeon/next');
    expect(next.statusCode).toBe(400);
    expect(next.json().error).toBe('use_move');

    const move = await post('/api/dungeon/move', { room: 1, lang: 'ru' });
    expect(move.statusCode).toBe(200);
    expect(move.json().run.currentRoom).toBe(1);
    expect(move.json().battle.status).toBe('active');
    expect(
      move.json().battle.participants.filter((p: { kind: string }) => p.kind === 'mob'),
    ).toHaveLength(2);
  });

  it('a mine cannot be exited away from cell 0; retreat restores the entrance', async () => {
    await post('/api/dungeon/enter', { dungeonId: MINE.id });
    db.prepare('UPDATE dungeon_runs SET current_room = 1 WHERE status = ?').run('active');
    const blocked = await post('/api/dungeon/exit');
    expect(blocked.statusCode).toBe(400);
    expect(blocked.json().error).toBe('not_at_entrance');

    const retreat = await post('/api/dungeon/retreat');
    expect(retreat.statusCode).toBe(200);
    expect(retreat.json().run.currentRoom).toBe(0);
    expect((await post('/api/dungeon/exit')).statusCode).toBe(200);
  });

  it('cleared cells stay cleared on the run', async () => {
    const enter = await post('/api/dungeon/enter', { dungeonId: MINE.id });
    const runId = enter.json().run.id as number;
    db.prepare('UPDATE dungeon_runs SET cleared_json = ? WHERE id = ?').run(
      JSON.stringify([0, 1]),
      runId,
    );
    const current = await app.inject({ method: 'GET', url: '/api/dungeon/current' });
    expect(current.json().run.clearedRooms).toEqual([0, 1]);
    expect(getRunById(db, runId)!.clearedRooms).toEqual([0, 1]);
    expect(getActiveRun(db)!.currentRoom).toBe(0);
  });
});
