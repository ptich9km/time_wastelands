// v0.5: a new character starts naked in the wastes and earns the first gear
// through the Koval chain / Arena trial; the Arena itself pays no tags.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { equipItem, getInventory } from '../server/db/inventory-repo';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { claimQuest, getAvailableQuests, onKill, onTalk, startQuest } from '../server/game/entities/quest';
import { craft } from '../server/game/entities/craft';
import { addItem } from '../server/db/inventory-repo';
import { registerAccount } from '../server/auth/accounts';
import { battleRoutes } from '../server/api/battle';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Найдёныш',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
    newGame: true,
  });
});

afterEach(() => {
  db.close();
});

function count(itemId: string): number {
  return getInventory(db)
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

describe('v0.5 new-game chain', () => {
  it('starts with no inventory and no money', () => {
    expect(getInventory(db)).toEqual([]);
    expect(getCharacter(db)!.money).toBe(0);
  });

  it('wake_up gives the jacket, pipe and bandages, arena_trial gives no tags', () => {
    expect(startQuest(db, getCharacter(db)!, 'wake_up', gameData.quests.quests).ok).toBe(true);
    onTalk(db, 'koval', gameData.quests.quests);
    const wake = claimQuest(db, getCharacter(db)!, 'wake_up', gameData.quests.quests);
    expect(wake.ok).toBe(true);
    expect(count('leather_jacket')).toBe(1);
    expect(count('rusty_pipe')).toBe(1);
    expect(count('bandage')).toBe(3);
    expect(getCharacter(db)!.money).toBe(0);

    expect(startQuest(db, getCharacter(db)!, 'arena_trial', gameData.quests.quests).ok).toBe(true);
    onKill(db, 'pipe_rat', 1, gameData.quests.quests);
    const arena = claimQuest(db, getCharacter(db)!, 'arena_trial', gameData.quests.quests);
    expect(arena.ok).toBe(true);
    expect(getCharacter(db)!.money).toBe(0);
    expect(count('army_tag')).toBe(0);
  });

  it('the four faction starter pistols cost 50 tags', () => {
    for (const id of ['nagant_1895', 'm1911a1', 'luger_p08', 'type54']) {
      const item = gameData.items.items.find((entry) => entry.id === id);
      expect(item?.type, id).toBe('weapon');
      if (item?.type === 'weapon') {
        expect(item.price, id).toBe(50);
        expect(item.factionRep, id).toBe(0);
      }
    }
  });
});

describe('v0.5 prehistoric workshop chain', () => {
  // v1.49: the branching workshop_weapon quest is the only source of the
  // chosen level-1 weapon recipe; it is no longer duplicated in the catalog.
  it('the workshop training catalog does not duplicate the four weapon choice recipes', () => {
    const offers = gameData.training?.offers ?? [];
    for (const recipeId of [
      'craft_bone_pistol',
      'craft_pipe_carbine',
      'craft_scrap_hand_cannon',
      'craft_bone_sniper',
    ]) {
      expect(offers.find((entry) => entry.recipeId === recipeId), recipeId).toBeUndefined();
    }
  });

  it('grants the chosen weapon recipe and completes the workshop quest', () => {
    const quests = gameData.quests.quests;
    const character = getCharacter(db)!;
    startQuest(db, character, 'wake_up', quests);
    onTalk(db, 'koval', quests);
    claimQuest(db, character, 'wake_up', quests, { items: gameData.items.items });
    startQuest(db, getCharacter(db)!, 'arena_trial', quests);
    onKill(db, 'pipe_rat', 1, quests);
    claimQuest(db, getCharacter(db)!, 'arena_trial', quests);

    // v0.26: the basics quest teaches the textile chain the rope objective needs.
    expect(startQuest(db, getCharacter(db)!, 'workshop_basics', quests).ok).toBe(true);
    addItem(db, 'plant_fiber', 1);
    expect(
      craft(db, getCharacter(db)!, 'craft_thread', gameData.recipes.recipes, {
        world: gameData.world,
        items: gameData.items.items,
        quests,
      }).ok,
    ).toBe(true);
    expect(
      craft(db, getCharacter(db)!, 'craft_rope', gameData.recipes.recipes, {
        world: gameData.world,
        items: gameData.items.items,
        quests,
      }).ok,
    ).toBe(true);
    const basics = getAvailableQuests(db, getCharacter(db)!, quests)
      .find((entry) => entry.quest.id === 'workshop_basics')!;
    expect(basics.status).toBe('completed');
    claimQuest(db, getCharacter(db)!, 'workshop_basics', quests, {
      items: gameData.items.items,
    });

    for (const [itemId, qty] of [
      ['scrap_metal', 2],
      ['polymer', 1],
      ['wood', 1],
      ['sulfur', 1],
      ['leather', 1],
    ] as const) {
      addItem(db, itemId, qty);
    }

    // The weapon recipe is unknown until the branching quest hands it over.
    expect(
      craft(db, getCharacter(db)!, 'craft_bone_pistol', gameData.recipes.recipes, {
        world: gameData.world,
        items: gameData.items.items,
        quests,
      }).ok,
    ).toBe(false);

    expect(
      startQuest(db, getCharacter(db)!, 'workshop_weapon', quests, {
        choiceId: 'bone_pistol',
      }).ok,
    ).toBe(true);
    const crafted = craft(db, getCharacter(db)!, 'craft_bone_pistol', gameData.recipes.recipes, {
      world: gameData.world,
      items: gameData.items.items,
      quests,
    });
    expect(crafted.ok).toBe(true);
    expect(count('bone_pistol')).toBe(1);
    const quest = getAvailableQuests(db, getCharacter(db)!, quests)
      .find((entry) => entry.quest.id === 'workshop_weapon')!;
    expect(quest.status).toBe('completed');
    expect(quest.choiceId).toBe('bone_pistol');
    expect(quest.quest.objectives[0].targetId).toBe('bone_pistol');
  });
});

describe('v0.5 Arena server rules', () => {
  it('is repeatable in Zarya with an equipped weapon, no active trial required', async () => {
    expect(registerAccount(db, 'tester', 'secret1').ok).toBe(true);
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(battleRoutes);

    const start = (mobIds: string[]) =>
      app.inject({ method: 'POST', url: '/api/battle/start', payload: { mobIds } });

    const quests = gameData.quests.quests;
    startQuest(db, getCharacter(db)!, 'wake_up', quests);
    onTalk(db, 'koval', quests);
    claimQuest(db, getCharacter(db)!, 'wake_up', quests, { items: gameData.items.items });
    // arena_trial stays available but is deliberately not started: the Arena
    // must not be gated by the one-time reward quest.

    // The pipe is in the backpack, not equipped.
    expect((await start(['pipe_rat'])).json().error).toBe('no_weapon');

    const pipe = getInventory(db).find((row) => row.itemId === 'rusty_pipe')!;
    equipItem(db, getCharacter(db)!, pipe.id, gameData);

    expect((await start(['ash_dog'])).json().error).toBe('invalid_arena_mob');

    db.prepare("UPDATE characters SET location_id = 'ash_road' WHERE id = ?").run(getCharacter(db)!.id);
    expect((await start(['pipe_rat'])).json().error).toBe('not_in_arena');
    db.prepare("UPDATE characters SET location_id = 'zarya' WHERE id = ?").run(getCharacter(db)!.id);

    const first = await start(['pipe_rat']);
    expect(first.statusCode).toBe(201);
    expect((await start(['pipe_rat'])).statusCode).toBe(409);

    // Close the first fight and clear the cooldown to prove a second Arena run.
    await app.inject({
      method: 'POST',
      url: `/api/battle/${first.json().battleId}/abandon`,
    });
    db.prepare('UPDATE meta SET value = ? WHERE key = ?').run(
      new Date(0).toISOString(),
      `arena_last_start_at:${getCharacter(db)!.id}`,
    );
    const second = await start(['pipe_rat']);
    expect(second.statusCode).toBe(201);
    expect(second.json().battleId).not.toBe(first.json().battleId);
    await app.close();
  });
});
