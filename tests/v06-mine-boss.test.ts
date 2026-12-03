// v0.6: dynamic mine bosses. The GM spawns one into an eligible cell, it
// persists across runs/restarts, and only a real kill clears it.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getInventory } from '../server/db/inventory-repo';
import { getBattle, updateBattleState } from '../server/db/battle-repo';
import {
  clearMineBoss,
  getMineBoss,
  spawnMineBoss,
} from '../server/db/mine-boss-repo';
import { dungeonRoutes } from '../server/api/dungeon';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { GmEventsFileSchema } from '../server/schemas/gm-events';
import { pickGmEvent } from '../server/game/gm/director';
import { loadI18n, setI18n } from '../server/i18n';
import {
  enterDungeon,
  getActiveRun,
  getDungeon,
  getRunById,
  moveDungeonRoom,
  retreatDungeon,
} from '../server/game/entities/dungeon';
import { mineBossPack } from '../server/game/battle/mine';
import { listFeedEvents } from '../server/db/feed-repo';
import { syncAfterBattle } from '../server/game/battle/sync';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

const DUNGEONS = gameData.dungeons.dungeons;
const MINE = getDungeon('coal_pit_mine', DUNGEONS)!;

function makeDb(level = 10): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Шахтёр',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, level, location_id: 'coal_pit' });
  return db;
}

function countItem(db: Database.Database, itemId: string): number {
  return getInventory(db)
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

function winBattle(db: Database.Database, battleId: string) {
  const state = getBattle(db, battleId)!;
  const participants = state.participants.map((p) =>
    p.kind === 'mob' ? { ...p, hp: 0 } : p,
  );
  const victory = {
    ...state,
    participants,
    status: 'victory' as const,
    phase: 'finished' as const,
  };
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

const bossEventData = GmEventsFileSchema.parse({
  version: '1.0',
  events: [
    {
      id: 'test_mine_boss',
      nameKey: 'gm.event.mine_boss_awakening.name',
      descriptionKey: 'gm.event.mine_boss_awakening.desc',
      weight: 1,
      tone: 'danger',
      locationTypes: ['mine'],
      effect: 'spawn_mine_boss',
    },
  ],
});

describe('dynamic mine boss persistence', () => {
  it('spawns one boss into an eligible cell and keeps it until cleared', () => {
    const db = makeDb();
    const boss = spawnMineBoss(db, MINE, () => 0.999);
    expect(boss).not.toBeNull();
    expect(boss!.mobIds.length).toBeGreaterThan(0);
    expect(MINE.rooms[boss!.roomIndex].depth).toBeGreaterThanOrEqual(
      MINE.mine!.boss!.minDepth,
    );
    expect(getMineBoss(db, MINE.id)).toEqual(boss);

    // A second event must return the same boss instead of stacking another.
    expect(spawnMineBoss(db, MINE, () => 0)).toEqual(boss);
    expect(clearMineBoss(db, MINE.id)).toBe(true);
    expect(getMineBoss(db, MINE.id)).toBeNull();
    expect(clearMineBoss(db, MINE.id)).toBe(false);
    db.close();
  });

  it('the GM skips the boss event without a mine or while one is active', () => {
    const base = {
      partySize: 1,
      locationType: 'mine' as const,
      dangerLevel: 30,
      recentEventIds: [],
    };
    expect(pickGmEvent(bossEventData, base, () => 0)).toBeNull();
    expect(
      pickGmEvent(
        bossEventData,
        { ...base, mineDungeonId: MINE.id, hasMineBoss: true },
        () => 0,
      ),
    ).toBeNull();
    expect(
      pickGmEvent(
        bossEventData,
        { ...base, mineDungeonId: MINE.id, hasMineBoss: false },
        () => 0,
      )?.id,
    ).toBe('test_mine_boss');
  });
});

describe('mine boss in a run', () => {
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

  it('forces the boss fight even in a cleared cell and pays its loot once', async () => {
    const character = getCharacter(db)!;
    const entered = enterDungeon(db, character, MINE.id, DUNGEONS);
    if (!entered.ok) throw new Error(entered.error);

    const boss = spawnMineBoss(db, MINE, () => 0.999)!;
    const neighbor = MINE.rooms[boss.roomIndex].neighbors[0];
    moveDungeonRoom(db, entered.run, neighbor);
    // Pretend the cell was cleared earlier in this run: the boss must still
    // start a fight and must still pay out on death.
    db.prepare('UPDATE dungeon_runs SET cleared_json = ? WHERE id = ?').run(
      JSON.stringify([boss.roomIndex]),
      entered.run.id,
    );

    const catalogBefore = await app.inject({ method: 'GET', url: '/api/dungeons' });
    const mineBefore = catalogBefore
      .json()
      .dungeons.find((entry: { id: string }) => entry.id === MINE.id);
    expect(mineBefore.activeBoss).toMatchObject({
      roomIndex: boss.roomIndex,
      nameKey: MINE.mine!.boss!.nameKey,
    });

    const moved = await post('/api/dungeon/move', { room: boss.roomIndex });
    expect(moved.statusCode).toBe(200);
    const body = moved.json();
    const battleMobs = body.battle.participants
      .filter((p: { kind: string }) => p.kind === 'mob')
      .map((p: { refId: string }) => p.refId);
    expect(battleMobs).toEqual(mineBossPack(boss));

    const beforeLoot = new Map(
      MINE.mine!.boss!.guaranteedLoot.map((entry) => [
        entry.itemId,
        countItem(db, entry.itemId),
      ]),
    );
    winBattle(db, body.battle.id);

    expect(getMineBoss(db, MINE.id)).toBeNull();
    expect(listFeedEvents(db)[0]).toMatchObject({
      kind: 'mine_boss_killed',
      payload: { dungeonId: MINE.id, killer: 'Шахтёр' },
    });
    const run = getRunById(db, entered.run.id)!;
    expect(run.bossKilled).toBe(true);
    expect(run.bossLoot).toEqual(MINE.mine!.boss!.guaranteedLoot);
    for (const entry of MINE.mine!.boss!.guaranteedLoot) {
      // The boss mob's own loot may add the same item, so this is a floor.
      expect(countItem(db, entry.itemId)).toBeGreaterThanOrEqual(
        (beforeLoot.get(entry.itemId) ?? 0) + entry.qty,
      );
    }

    // The run only becomes "completed" when leaving through the entrance.
    const back = retreatDungeon(db, run)!;
    expect(back.currentRoom).toBe(0);
    const exit = await post('/api/dungeon/exit');
    expect(exit.statusCode).toBe(200);
    expect(exit.json().completed).toBe(true);
    expect(exit.json().rewards.items).toEqual(MINE.mine!.boss!.guaranteedLoot);
    expect(getActiveRun(db)).toBeNull();

    const current = await app.inject({ method: 'GET', url: '/api/dungeon/current' });
    expect(current.json().rewards.items).toEqual(
      MINE.mine!.boss!.guaranteedLoot,
    );
  });
});
