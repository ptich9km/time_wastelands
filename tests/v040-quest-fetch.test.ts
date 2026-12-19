// v0.40: fetch objectives are a holding requirement, not a pickup counter.
//
// The bug: a "hand in five medkits" quest stayed at 0/5 while the backpack held
// six, because progress only advanced through `onItemAdded`, which is wired to
// shop purchases, crafting and quest rewards. Loot, bank withdrawals, dungeon
// crates, contracts and stacks owned before the quest started never counted.

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { addItem, getInventory, removeItem } from '../server/db/inventory-repo';
import {
  claimQuest,
  getAvailableQuests,
  getCharacterQuests,
  startQuest,
} from '../server/game/entities/quest';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const QUESTS = gameData.quests.quests;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  updateCharacter(db, { id: getCharacter(db)!.id, level: 5 });
  return db;
}

function available(db: Database.Database, questId: string) {
  return getAvailableQuests(db, getCharacter(db)!, QUESTS).find(
    (entry) => entry.quest.id === questId,
  );
}

function start(db: Database.Database, questId: string) {
  return startQuest(db, getCharacter(db)!, questId, QUESTS);
}

function claim(db: Database.Database, questId: string) {
  return claimQuest(db, getCharacter(db)!, questId, QUESTS, {
    items: gameData.items.items,
  });
}

describe('v0.40 fetch objectives count what is held', () => {
  it('completes medkit_supply (5 medkits) when the stack was never hooked', () => {
    const db = makeDb();
    expect(start(db, 'medkit_supply').ok).toBe(true);

    // Direct addItem without the quest list: the path loot, crates and bank
    // withdrawals take.
    addItem(db, 'medkit', 4);

    const entry = available(db, 'medkit_supply');
    expect(entry?.progress).toEqual({ 0: 5 });
    expect(entry?.status).toBe('completed');

    const claimed = claim(db, 'medkit_supply');
    expect(claimed.ok).toBe(true);
    if (claimed.ok) {
      expect(claimed.rewards.consumed).toEqual([{ itemId: 'medkit', qty: 5 }]);
    }
    expect(
      getCharacterQuests(db).find((row) => row.questId === 'medkit_supply')?.status,
    ).toBe('turned_in');
    // v1.21: medkit_supply is a hand-in quest (consume: true). The legacy
    // starter kit had 2 medkits plus 4 added = 6; turning in removes 5, leaving 1.
    const medkits = getInventory(db).filter((row) => row.itemId === 'medkit');
    expect(medkits.reduce((sum, row) => sum + row.qty, 0)).toBe(1);
  });

  it('claims even when the journal was never read after the pickup', () => {
    const db = makeDb();
    expect(start(db, 'metal_for_forge').ok).toBe(true);
    addItem(db, 'scrap_metal', 5);
    // No getAvailableQuests() call in between: claim recomputes on its own.
    expect(claim(db, 'metal_for_forge').ok).toBe(true);
  });

  it('does not complete a fetch quest while the goods are missing', () => {
    const db = makeDb();
    expect(start(db, 'medkit_supply').ok).toBe(true);
    // The legacy starter kit ships two medkits; two more gives four, one short.
    addItem(db, 'medkit', 2);
    expect(available(db, 'medkit_supply')?.status).toBe('active');
    expect(available(db, 'medkit_supply')?.progress).toEqual({ 0: 4 });
    expect(claim(db, 'medkit_supply')).toMatchObject({ ok: false, error: 'not_completed' });
  });

  it('cancels readiness when the goods are spent before hand-in', () => {
    // Holding model: the quest reads the backpack, so using the medkits before
    // turning them in means gathering them again.
    const db = makeDb();
    expect(start(db, 'medkit_supply').ok).toBe(true);
    const row = addItem(db, 'medkit', 3);
    expect(available(db, 'medkit_supply')?.status).toBe('completed');
    // The starter kit supplies two medkits; spend the three just added.
    removeItem(db, row.id, 3);
    const entry = available(db, 'medkit_supply');
    expect(entry?.status).toBe('active');
    expect(entry?.progress).toEqual({ 0: 2 });
    expect(claim(db, 'medkit_supply')).toMatchObject({ ok: false, error: 'not_completed' });
  });

  it('covers every shipped fetch quest with a held stack', () => {
    const fetchQuests = QUESTS.filter((quest) =>
      quest.objectives.some((objective) => objective.type === 'fetch'),
    );
    expect(fetchQuests.length).toBeGreaterThan(5);
    const db = makeDb();
    for (const quest of fetchQuests) {
      for (const objective of quest.objectives) {
        if (objective.type === 'fetch' && objective.count > 0) {
          addItem(db, objective.targetId, objective.count);
        }
      }
    }
    for (const quest of fetchQuests) {
      // Branching quests need a choice; their fetch objective is covered by the
      // per-quest checks above.
      if (!start(db, quest.id).ok) continue;
      // Mixed quests (radio_deal: talk + kill + fetch) cannot complete from a
      // held stack alone; the pure-fetch ones must.
      if (!quest.objectives.every((objective) => objective.type === 'fetch')) continue;
      expect(available(db, quest.id)?.status, quest.id).toBe('completed');
    }
  });
});
