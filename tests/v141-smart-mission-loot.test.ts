// v1.45: MMO-style loot restored. Missions pay their full authored reward list,
// and battle drops are dungeon-raid RNG: duplicates and already-owned pieces
// are normal, and mission completion no longer suppresses mob special drops.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getInventory, addItem } from '../server/db/inventory-repo';
import {
  acceptMission,
  completeMission,
  getMissionRunById,
} from '../server/game/entities/mission';
import { buildBattleState } from '../server/game/battle/start';
import { syncAfterBattle } from '../server/game/battle/sync';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const ITEMS = gameData.items.items;
const BY_ID = new Map(ITEMS.map((item) => [item.id, item]));
const SPECIAL_TYPES = new Set(['weapon', 'armor', 'backpack', 'recipe']);

function makeDb(profession: string | null = null): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Loot',
    startLocationId: 'soviet_base',
    items: ITEMS,
    newGame: true,
  });
  const character = getCharacter(db)!;
  updateCharacter(db, {
    id: character.id,
    level: 5,
    profession: profession ?? undefined,
    location_id: 'soviet_base',
    money: 1000,
  });
  addItem(db, 'canvas_backpack', 1, 'backpack', [], true);
  return db;
}

function specialEntries(entries: Array<{ itemId: string }>) {
  return entries.filter((entry) => {
    const def = BY_ID.get(entry.itemId);
    return Boolean(def && SPECIAL_TYPES.has(def.type));
  });
}

function syncMobs(db: Database.Database, mobIds: string[]) {
  const character = getCharacter(db)!;
  const mobs = mobIds.map((id) => gameData.mobs.mobs.find((mob) => mob.id === id)!);
  const state = buildBattleState(
    db,
    gameData.world,
    character,
    mobs,
    'ru',
    ITEMS,
    mobs.map(() => false),
    gameData.battleConfig,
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
    config: gameData.battleConfig,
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
}

describe('v1.45 MMO-style loot (no smart filter)', () => {
  it('grants all authored items of clear_ash_road on completion', () => {
    const db = makeDb();
    addItem(db, 'rusty_pipe', 1, 'weapon', [], true);
    const mission = gameData.missions!.missions.find((entry) => entry.id === 'clear_ash_road')!;
    const accepted = acceptMission(db, getCharacter(db)!, mission, 2, ITEMS);
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    const done = completeMission(db, mission, accepted.run, 2, ITEMS);
    expect(done.ok).toBe(true);
    if (!done.ok) return;

    expect(done.rewards.items).toEqual(mission.rewards.items);
    const inventory = getInventory(db);
    for (const entry of mission.rewards.items) {
      const rows = inventory.filter((row) => row.itemId === entry.itemId);
      expect(rows.length, entry.itemId).toBeGreaterThan(0);
    }
  });

  it('allows duplicate gear drops across battles, including already owned pieces', () => {
    const db = makeDb();
    syncMobs(db, ['bandit_scout', 'bandit_scout']);
    const count = () =>
      getInventory(db)
        .filter((row) => row.itemId === 'worn_boots')
        .reduce((sum, row) => sum + row.qty, 0);
    expect(count()).toBe(2);
    syncMobs(db, ['bandit_scout', 'bandit_scout']);
    expect(count()).toBe(4);
  });

  it('keeps mob special drops during mission completion instead of suppressing them', () => {
    const db = makeDb();
    const mission = gameData.missions!.missions.find((entry) => entry.id === 'clear_ash_road')!;
    const character = getCharacter(db)!;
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
      gameData.battleConfig,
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
      config: gameData.battleConfig,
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
    const lootSpecials = specialEntries(result.rewards.loot);
    // Battle drops still include the brutes' canvas_pants while the mission
    // also pays out its full reward list (armor + profession blueprints).
    expect(lootSpecials.some((entry) => entry.itemId === 'canvas_pants')).toBe(true);
    expect(lootSpecials.some((entry) => entry.itemId === 'caravaner_vest')).toBe(true);
    const missionBlueprints = mission.rewards.items.filter((entry) =>
      entry.itemId.startsWith('blueprint_'),
    ).length;
    expect(lootSpecials.filter((entry) => entry.itemId.startsWith('blueprint_')).length).toBe(
      missionBlueprints,
    );
    expect(getMissionRunById(db, run.id)?.status).toBe('completed');
  });
});
