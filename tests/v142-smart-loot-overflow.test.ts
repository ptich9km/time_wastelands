// v1.42: general smart loot (owned gear is not dropped again, one special
// drop per battle) and mission-reward reservation so a full backpack cannot
// swallow the promised mission item.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { buildBattleState } from '../server/game/battle/start';
import { syncAfterBattle } from '../server/game/battle/sync';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const ITEMS = gameData.items.items;
const CFG = gameData.battleConfig;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Смарт',
    startLocationId: 'soviet_base',
    items: ITEMS,
    newGame: true,
  });
  const character = getCharacter(db)!;
  updateCharacter(db, {
    id: character.id,
    level: 4,
    location_id: 'soviet_base',
    money: 1000,
  });
  return db;
}

function syncMobs(
  db: Database.Database,
  mobIds: string[],
  extra: Partial<Parameters<typeof syncAfterBattle>[0]> = {},
) {
  const character = getCharacter(db)!;
  const mobs = mobIds.map(
    (id) => gameData.mobs.mobs.find((mob) => mob.id === id)!,
  );
  const state = buildBattleState(
    db,
    gameData.world,
    character,
    mobs,
    'ru',
    ITEMS,
    mobs.map(() => false),
    CFG,
  );
  const victory = {
    ...state,
    participants: state.participants.map((participant) =>
      participant.kind === 'mob' ? { ...participant, hp: 0 } : participant,
    ),
    status: 'victory' as const,
    phase: 'finished' as const,
  };
  return syncAfterBattle({
    db,
    state: victory,
    items: ITEMS,
    mobs: gameData.mobs.mobs,
    config: CFG,
    levelTable: gameData.levelTable,
    world: gameData.world,
    lang: 'ru',
    rng: () => 0.99,
    perks: gameData.perks.perks,
    professions: gameData.professions.professions,
    quests: gameData.quests.quests,
    ...extra,
  });
}

describe('v1.42 smart loot and mission reward overflow', () => {
  it('drops at most one boot from a scout pair and none while one is owned', () => {
    const db = makeDb();
    syncMobs(db, ['bandit_scout', 'bandit_scout']);
    const count = () =>
      getInventory(db)
        .filter((row) => row.itemId === 'worn_boots')
        .reduce((sum, row) => sum + row.qty, 0);
    expect(count()).toBe(1);
    syncMobs(db, ['bandit_scout', 'bandit_scout']);
    expect(count()).toBe(1);
  });

  it('reserves backpack room for the mission reward when battle loot would fill it', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    // Existing stacks merge the mission supplies; fill the remaining 23 cells
    // down to one free cell so an unreserved battle-loot stack would block the hood.
    addItem(db, 'canvas_backpack', 1, 'backpack', [], true);
    addItem(db, 'medkit', 1);
    addItem(db, 'ammo_light', 1);
    for (let index = 0; index < 20; index += 1) {
      addItem(db, 'leather_jacket', 1, null, [], true);
    }
    const mission = gameData.missions!.missions.find(
      (entry) => entry.id === 'clear_warehouse',
    )!;
    db.prepare(
      `INSERT INTO mission_runs (character_id, mission_id, current_room, status)
       VALUES (?, ?, ?, 'active')`,
    ).run(character.id, mission.id, mission.rooms.length - 1);
    const run = db
      .prepare("SELECT id FROM mission_runs WHERE character_id = ? AND status = 'active'")
      .get(character.id) as { id: number };

    const brute = gameData.mobs.mobs.find((mob) => mob.id === 'bandit_brute')!;
    const state = buildBattleState(
      db,
      gameData.world,
      character,
      [brute, brute],
      'ru',
      ITEMS,
      [false, false],
      CFG,
    );
    state.context.missionId = mission.id;
    state.context.missionRunId = run.id;
    state.context.missionRoom = mission.rooms.length - 1;
    state.context.missionWave = 0;
    state.context.missionWaveTotal = 1;
    const victory = {
      ...state,
      participants: state.participants.map((participant) =>
        participant.kind === 'mob' ? { ...participant, hp: 0 } : participant,
      ),
      status: 'victory' as const,
      phase: 'finished' as const,
    };
    const result = syncAfterBattle({
      db,
      state: victory,
      items: ITEMS,
      mobs: gameData.mobs.mobs,
      config: CFG,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang: 'ru',
      rng: () => 0.99,
      perks: gameData.perks.perks,
      professions: gameData.professions.professions,
      quests: gameData.quests.quests,
      missions: gameData.missions!.missions,
      armorSets: gameData.armorSets?.sets ?? [],
    });
    const hood = getInventory(db).find((row) => row.itemId === 'fox_hood');
    expect(hood?.qty).toBe(1);
    expect(result.rewards.loot.some((entry) => entry.itemId === 'fox_hood')).toBe(true);
    expect(
      (result.rewards.overflow ?? []).some((entry) => entry.itemId === 'fox_hood'),
    ).toBe(false);
    expect(db.prepare("SELECT status FROM mission_runs WHERE id = ?").get(run.id)).toEqual({
      status: 'completed',
    });
  });
});
