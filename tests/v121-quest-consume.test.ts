// v1.21: hand-in fetch quests consume the required items on turn-in; craft
// tutorial quests keep the crafted item. A failed reward fit rolls back.

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter } from '../server/db/character-repo';
import { addItem, getInventory } from '../server/db/inventory-repo';
import {
  claimQuest,
  onKill,
  onTalk,
  startQuest,
} from '../server/game/entities/quest';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const QUESTS = gameData.quests.quests;

function makeDb(newGame = true): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
    newGame,
  });
  return db;
}

function total(db: Database.Database, itemId: string): number {
  return getInventory(db)
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

function markTurnedIn(db: Database.Database, ids: string[]): void {
  const characterId = getCharacter(db)!.id;
  const stmt = db.prepare(
    `INSERT INTO character_quests
       (character_id, quest_id, status, progress_json, choice_id, completed_at, turned_in_at)
     VALUES (?, ?, 'turned_in', '{}', NULL, datetime('now'), datetime('now'))`,
  );
  for (const id of ids) stmt.run(characterId, id);
}

describe('v1.21 hand-in fetch quests consume required items', () => {
  it('radio_deal (rare_crystal) removes the crystal on turn-in', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    expect(startQuest(db, character, 'radio_deal', QUESTS, { fromInterlude: true })).toEqual({ ok: true });
    onTalk(db, 'broker', QUESTS);
    onKill(db, 'bandit_scout', 3, QUESTS);
    addItem(db, 'rare_crystal', 1);
    const before = total(db, 'rare_crystal');

    const result = claimQuest(db, character, 'radio_deal', QUESTS, {
      items: gameData.items.items,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rewards.consumed).toEqual([{ itemId: 'rare_crystal', qty: 1 }]);
    }
    expect(before).toBe(1);
    expect(total(db, 'rare_crystal')).toBe(0);
  });

  it('quarry_supply consumes both electronics and the crystal', () => {
    const db = makeDb();
    markTurnedIn(db, ['quarry_hunt']);
    const character = getCharacter(db)!;
    db.prepare('UPDATE characters SET level = 15 WHERE id = ?').run(character.id);
    const leveled = getCharacter(db)!;
    expect(startQuest(db, leveled, 'quarry_supply', QUESTS)).toEqual({ ok: true });
    addItem(db, 'electronics', 5);
    addItem(db, 'rare_crystal', 1);
    const result = claimQuest(db, leveled, 'quarry_supply', QUESTS, {
      items: gameData.items.items,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rewards.consumed).toEqual([
        { itemId: 'electronics', qty: 5 },
        { itemId: 'rare_crystal', qty: 1 },
      ]);
    }
    expect(total(db, 'electronics')).toBe(0);
    expect(total(db, 'rare_crystal')).toBe(0);
  });

  it('keeps the crafted item for the workshop craft tutorials', () => {
    const db = makeDb(false);
    markTurnedIn(db, ['wake_up', 'arena_trial', 'workshop_basics']);
    const character = getCharacter(db)!;
    expect(
      startQuest(db, character, 'workshop_weapon', QUESTS, { choiceId: 'bone_pistol' }),
    ).toEqual({ ok: true });
    addItem(db, 'bone_pistol', 1, null, [], true);
    const result = claimQuest(db, character, 'workshop_weapon', QUESTS, {
      items: gameData.items.items,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rewards.consumed).toBeUndefined();
    expect(total(db, 'bone_pistol')).toBe(1);
  });

  it('rolls back consumption when the reward does not fit', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    expect(startQuest(db, character, 'radio_deal', QUESTS, { fromInterlude: true })).toEqual({ ok: true });
    onTalk(db, 'broker', QUESTS);
    onKill(db, 'bandit_scout', 3, QUESTS);

    // No backpack: five pocket-eligible rows fill all pocket cells. The
    // stackable ammo_medium reward needs a new cell once ammo_medium is absent.
    addItem(db, 'ammo_light', 1);
    addItem(db, 'ammo_heavy', 1);
    addItem(db, 'ammo_energy', 1);
    addItem(db, 'medkit', 1);
    addItem(db, 'pipe_carbine', 1, null, [], true);
    addItem(db, 'rare_crystal', 1); // direct grant bypasses the pocket check

    const result = claimQuest(db, character, 'radio_deal', QUESTS, {
      items: gameData.items.items,
    });
    expect(result).toMatchObject({ ok: false, error: 'inventory_full' });
    // The failed transaction restored the crystal consumed before the check.
    expect(total(db, 'rare_crystal')).toBe(1);
    expect(total(db, 'ammo_medium')).toBe(0);
  });

  it('marks hand-in quests consume and keeps craft tutorials non-consuming', () => {
    const quest = (id: string) => QUESTS.find((entry) => entry.id === id)!;
    for (const id of [
      'workshop_basics',
      'workshop_weapon',
      'workshop_armor',
      'workshop_backpack',
    ]) {
      for (const objective of quest(id).objectives) {
        if (objective.type === 'fetch') expect(objective.consume, id).toBeUndefined();
      }
    }
    for (const id of [
      'medkit_for_vera',
      'metal_for_forge',
      'medkit_supply',
      'strange_spores',
      'soviet_iron',
      'usa_supply',
      'europe_medicine',
      'china_steel',
      'facility_core',
      'quarry_supply',
      'radio_deal',
    ]) {
      const fetchObjectives = quest(id).objectives.filter((o) => o.type === 'fetch');
      expect(fetchObjectives.length, id).toBeGreaterThan(0);
      for (const objective of fetchObjectives) expect(objective.consume, id).toBe(true);
    }
  });
});
