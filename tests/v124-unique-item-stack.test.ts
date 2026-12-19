// v1.39: unique equipment must never become a qty > 1 row. Loot aggregates
// equal item ids across defeated mobs; grantLoot/addItem split those rows, the
// boot migration repairs old saves, and capacity counts every copy.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { canFitEntries } from '../server/game/items/capacity';
import { splitUniqueStacks } from '../server/game/items/migrate-stacks';
import { buildBattleState } from '../server/game/battle/start';
import { syncAfterBattle } from '../server/game/battle/sync';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const cfg = gameData.battleConfig;

function makeDb(newGame = false): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Уникальный',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
    newGame,
  });
  return db;
}

function rowsByItem(db: Database.Database, itemId: string) {
  return getInventory(db).filter((row) => row.itemId === itemId);
}

describe('unique equipment stacks', () => {
  it('keeps one special drop from two defeated mobs instead of duplicating gear', () => {
    const db = makeDb();
    const scout = gameData.mobs.mobs.find((mob) => mob.id === 'bandit_scout')!;
    const lootScout = {
      ...scout,
      loot: {
        guaranteed: [{ itemId: 'worn_boots', weight: 1, qty: [1, 1] as [number, number] }],
        rare: [],
      },
    };
    const state = buildBattleState(
      db,
      gameData.world,
      getCharacter(db)!,
      [lootScout, lootScout],
      'ru',
      gameData.items.items,
      [false, false],
      cfg,
    );
    const participants = state.participants.map((participant) =>
      participant.kind === 'mob' ? { ...participant, hp: 0 } : participant,
    );
    const victory = {
      ...state,
      participants,
      status: 'victory' as const,
      phase: 'finished' as const,
    };
    syncAfterBattle({
      db,
      state: victory,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: cfg,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang: 'ru',
      rng: () => 0.99,
    });
    const boots = rowsByItem(db, 'worn_boots');
    expect(boots).toHaveLength(1);
    expect(boots.every((row) => row.qty === 1)).toBe(true);
  });

  it('addItem splits a unique qty > 1 request into single rows', () => {
    const db = makeDb();
    addItem(db, 'worn_boots', 2, null, [], true, 'blue');
    const boots = rowsByItem(db, 'worn_boots');
    expect(boots).toHaveLength(2);
    expect(boots.map((row) => row.qty)).toEqual([1, 1]);
    expect(boots.every((row) => row.quality === 'blue')).toBe(true);
  });

  it('capacity counts each copy of unique gear even when qty is aggregated', () => {
    const db = makeDb(true);
    for (let i = 0; i < 4; i += 1) {
      addItem(db, 'worn_boots', 1, null, [], true);
    }
    expect(canFitEntries(db, [{ itemId: 'worn_boots', qty: 1 }], gameData.items.items).ok).toBe(true);
    expect(canFitEntries(db, [{ itemId: 'worn_boots', qty: 2 }], gameData.items.items)).toEqual({
      ok: false,
      error: 'inventory_full',
    });
  });

  it('repairs existing aggregated unique rows in inventory and bank', () => {
    const db = makeDb(true);
    const character = getCharacter(db)!;
    db.prepare(
      `INSERT INTO inventory
         (character_id, item_id, qty, equipped_slot, durability, durability_max,
          upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality)
       VALUES (?, 'worn_boots', 2, 'boots', 80, 90, 0, 0, 0, 0, 0, 'blue')`,
    ).run(character.id);
    db.prepare(
      `INSERT INTO bank_items
         (character_id, item_id, qty, durability, durability_max,
          upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality)
       VALUES (?, 'worn_boots', 2, NULL, NULL, 0, 0, 0, 0, 0, 'common')`,
    ).run(character.id);

    expect(splitUniqueStacks(db, gameData.items.items)).toBe(2);

    const inventory = rowsByItem(db, 'worn_boots');
    expect(inventory).toHaveLength(2);
    expect(inventory.every((row) => row.qty === 1)).toBe(true);
    expect(inventory.filter((row) => row.equippedSlot === 'boots')).toHaveLength(1);
    expect(inventory.every((row) => row.quality === 'blue')).toBe(true);
    expect(inventory.every((row) => row.durability === 80 && row.durabilityMax === 90)).toBe(true);

    const bank = db
      .prepare(`SELECT qty, quality FROM bank_items WHERE character_id = ? AND item_id = 'worn_boots'`)
      .all(character.id) as Array<{ qty: number; quality: string }>;
    expect(bank).toHaveLength(2);
    expect(bank.every((row) => row.qty === 1 && row.quality === 'common')).toBe(true);
  });
});
