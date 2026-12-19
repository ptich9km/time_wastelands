// v1.41: missions use smart loot: minor supplies are granted as listed, but
// only one major reward (weapon / armor / backpack / one-use blueprint) per
// completion, profession-appropriate, and only one special battle drop.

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
  missionSmartRewardEntries,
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
    name: 'Смарт',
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
  return db;
}

function specialEntries(entries: Array<{ itemId: string }>) {
  return entries.filter((entry) => {
    const def = BY_ID.get(entry.itemId);
    return Boolean(def && SPECIAL_TYPES.has(def.type));
  });
}

describe('v1.41 smart mission loot', () => {
  it('grants only one major reward from clear_ash_road and keeps supplies', () => {
    const db = makeDb();
    addItem(db, 'rusty_pipe', 1, 'weapon', [], true);
    const mission = gameData.missions!.missions.find((entry) => entry.id === 'clear_ash_road')!;
    const accepted = acceptMission(db, getCharacter(db)!, mission, 2, ITEMS);
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    const done = completeMission(db, mission, accepted.run, 2, ITEMS);
    expect(done.ok).toBe(true);
    if (!done.ok) return;

    const specials = specialEntries(done.rewards.items);
    expect(specials).toHaveLength(1);
    expect(specials[0]!.itemId).toBe('caravaner_vest');
    expect(done.rewards.items.map((entry) => entry.itemId)).toEqual([
      'medkit',
      'ammo_medium',
      'caravaner_vest',
    ]);
    const inventory = getInventory(db);
    expect(inventory.filter((row) => row.itemId.startsWith('blueprint_'))).toHaveLength(0);
    expect(inventory.find((row) => row.itemId === 'caravaner_vest')?.qty).toBe(1);
    expect(inventory.filter((row) => row.itemId === 'ammo_medium')).toHaveLength(1);
  });

  it('filters profession blueprints and rotates the chosen major reward per completion', () => {
    const mission = gameData.missions!.missions.find((entry) => entry.id === 'rescue_hostages')!;
    const psionik = { profession: 'psionik' } as const;
    const picks = [0, 1, 2, 3].map((completedBefore) =>
      specialEntries(missionSmartRewardEntries(mission, psionik, completedBefore, ITEMS)),
    );
    for (const pick of picks) expect(pick).toHaveLength(1);
    expect(new Set(picks.map((pick) => pick[0]!.itemId)).size).toBeGreaterThan(1);
    for (const pick of picks) {
      expect(pick[0]!.itemId).not.toContain('_eng_');
      if (pick[0]!.itemId.startsWith('blueprint_')) {
        expect(pick[0]!.itemId).toContain('_psi_');
      }
    }
    const noProfession = missionSmartRewardEntries(
      mission,
      { profession: null },
      0,
      ITEMS,
    );
    expect(SPECIAL_TYPES.has(BY_ID.get(specialEntries(noProfession)[0]!.itemId)!.type)).toBe(true);
    for (const entry of specialEntries(noProfession)) {
      expect(BY_ID.get(entry.itemId)!.requirements?.profession).toBeUndefined();
    }
  });

  it('suppresses special mob drops when the mission completion pays a major reward', () => {
    const db = makeDb();
    const mission = gameData.missions!.missions.find((entry) => entry.id === 'clear_ash_road')!;
    const character = getCharacter(db)!;
    // Final room already reached: the mission will pay out in this sync.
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
    expect(lootSpecials).toHaveLength(1);
    expect(lootSpecials[0]!.itemId).toBe('caravaner_vest');
    expect(result.rewards.loot.some((entry) => entry.itemId === 'canvas_pants')).toBe(false);
    expect(getMissionRunById(db, run.id)?.status).toBe('completed');
    const inventorySpecials = specialEntries(
      getInventory(db).map((row) => ({ itemId: row.itemId })),
    );
    expect(inventorySpecials).toHaveLength(1);
  });
});
