// v0.26: workshop overhaul — recipes come from quests and the workshop
// training tab, the four weapon quests became one branching quest, the level-1
// armor quest branches by class, and every city has the full service set.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { getKnownRecipeIds } from '../server/db/craft-repo';
import { craft, ensureStarterRecipes } from '../server/game/entities/craft';
import {
  claimQuest,
  getAvailableQuests,
  onItemAdded,
  onKill,
  onTalk,
  startQuest,
} from '../server/game/entities/quest';
import { craftRoutes } from '../server/api/craft';
import { battleRoutes } from '../server/api/battle';
import { worldRoutes } from '../server/api/world';
import { bankRoutes } from '../server/api/bank';
import { questRoutes } from '../server/api/quest';
import { registerAccount } from '../server/auth/accounts';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData: GameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const QUESTS = gameData.quests.quests;

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Мастер',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
});

afterEach(() => {
  db.close();
});

function character() {
  return getCharacter(db)!;
}

function count(itemId: string): number {
  return getInventory(db)
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

function questRow(questId: string) {
  return getAvailableQuests(db, character(), QUESTS).find(
    (entry) => entry.quest.id === questId,
  )!;
}

// Walks the prologue so the workshop chain is open.
function finishPrologue(): void {
  startQuest(db, character(), 'wake_up', QUESTS);
  onTalk(db, 'koval', QUESTS);
  claimQuest(db, character(), 'wake_up', QUESTS, { items: gameData.items.items });
  startQuest(db, character(), 'arena_trial', QUESTS);
  onKill(db, 'pipe_rat', 1, QUESTS);
  claimQuest(db, character(), 'arena_trial', QUESTS, { items: gameData.items.items });
}

// Prologue + the basics quest (craft rope) so the branching quests unlock.
function finishBasics(): void {
  finishPrologue();
  startQuest(db, character(), 'workshop_basics', QUESTS);
  addItem(db, 'plant_fiber', 1);
  craft(db, character(), 'craft_thread', gameData.recipes.recipes, {
    world: gameData.world,
    items: gameData.items.items,
    quests: QUESTS,
  });
  craft(db, character(), 'craft_rope', gameData.recipes.recipes, {
    world: gameData.world,
    items: gameData.items.items,
    quests: QUESTS,
  });
  expect(questRow('workshop_basics').status).toBe('completed');
  const claimed = claimQuest(db, character(), 'workshop_basics', QUESTS, {
    items: gameData.items.items,
  });
  expect(claimed.ok).toBe(true);
}

describe('v0.26 no starter recipes', () => {
  it('a fresh character knows nothing until a quest hands recipes over', () => {
    ensureStarterRecipes(db, gameData.recipes.recipes);
    expect([...getKnownRecipeIds(db)]).toEqual([]);
  });

  it('workshop_basics grants the textile, medical, ammo and psi recipes', () => {
    finishPrologue();
    expect(startQuest(db, character(), 'workshop_basics', QUESTS).ok).toBe(true);

    const known = getKnownRecipeIds(db);
    for (const recipeId of [
      'craft_thread',
      'craft_leather',
      'craft_rope',
      'craft_bandage',
      'craft_medkit',
      'craft_leather_jacket',
      'craft_ammo_light',
      'craft_ammo_medium',
      'craft_ammo_heavy',
      'craft_duffel_bag',
    ]) {
      expect(known.has(recipeId), recipeId).toBe(true);
    }
    // v0.26: psi kits belong to the psi awakening quest, not the basics.
    expect(known.has('craft_psi_kit')).toBe(false);
  });

  it('bandage is craftable from one thread', () => {
    ensureStarterRecipes(db, gameData.recipes.recipes);
    expect(startQuest(db, character(), 'wake_up', QUESTS).ok).toBe(true);
    onTalk(db, 'koval', QUESTS);
    claimQuest(db, character(), 'wake_up', QUESTS, { items: gameData.items.items });
    startQuest(db, character(), 'arena_trial', QUESTS);
    onKill(db, 'pipe_rat', 1, QUESTS);
    claimQuest(db, character(), 'arena_trial', QUESTS, { items: gameData.items.items });
    startQuest(db, character(), 'workshop_basics', QUESTS);

    addItem(db, 'thread', 1);
    const result = craft(db, character(), 'craft_bandage', gameData.recipes.recipes, {
      world: gameData.world,
      items: gameData.items.items,
      quests: QUESTS,
    });
    expect(result.ok).toBe(true);
    expect(count('bandage')).toBeGreaterThanOrEqual(1);
    expect(count('thread')).toBe(0);
  });
});

describe('v0.26 branching quests', () => {
  it('requires a valid choice and grants only the picked weapon recipe', () => {
    finishBasics();

    expect(startQuest(db, character(), 'workshop_weapon', QUESTS)).toEqual({
      ok: false,
      error: 'choice_required',
    });
    expect(
      startQuest(db, character(), 'workshop_weapon', QUESTS, { choiceId: 'railgun' }),
    ).toEqual({ ok: false, error: 'invalid_choice' });

    expect(
      startQuest(db, character(), 'workshop_weapon', QUESTS, { choiceId: 'pipe_carbine' }).ok,
    ).toBe(true);

    const known = getKnownRecipeIds(db);
    expect(known.has('craft_pipe_carbine')).toBe(true);
    expect(known.has('craft_bone_pistol')).toBe(false);

    const row = questRow('workshop_weapon');
    expect(row.choiceId).toBe('pipe_carbine');
    expect(row.status).toBe('active');
  });

  it('tracks the chosen item only, not the other options', () => {
    finishBasics();
    startQuest(db, character(), 'workshop_weapon', QUESTS, { choiceId: 'bone_sniper' });

    // A different weapon does not feed the objective.
    addItem(db, 'bone_pistol', 1);
    onItemAdded(db, 'bone_pistol', 1, QUESTS);
    expect(questRow('workshop_weapon').status).toBe('active');
    expect(questRow('workshop_weapon').progress[0] ?? 0).toBe(0);

    addItem(db, 'bone_sniper', 1);
    onItemAdded(db, 'bone_sniper', 1, QUESTS);
    expect(questRow('workshop_weapon').status).toBe('completed');
  });

  it('the armor quest hands out the full set of the chosen class', () => {
    finishBasics();
    db.prepare('UPDATE characters SET level = 2 WHERE id = ?').run(character().id);

    expect(
      startQuest(db, character(), 'workshop_armor', QUESTS, { choiceId: 'heavy' }).ok,
    ).toBe(true);
    const known = getKnownRecipeIds(db);
    for (const recipeId of [
      'craft_scrapper_helmet',
      'craft_scrapper_vest',
      'craft_scrapper_coat',
      'craft_scrapper_trousers',
      'craft_scrapper_boots',
    ]) {
      expect(known.has(recipeId), recipeId).toBe(true);
    }
    expect(known.has('craft_scarecrow_coat')).toBe(false);

    const row = questRow('workshop_armor');
    expect(row.choiceId).toBe('heavy');
    expect(row.quest.objectives[0].targetId).toBe('scarecrow_coat');
    // The API-facing objective is resolved through the pick.
    addItem(db, 'scrapper_coat', 1);
    onItemAdded(db, 'scrapper_coat', 1, QUESTS);
    expect(questRow('workshop_armor').status).toBe('completed');
  });

  it('the backpack quest teaches the canvas pack and the duffel bag', () => {
    finishBasics();
    db.prepare('UPDATE characters SET level = 2 WHERE id = ?').run(character().id);

    expect(startQuest(db, character(), 'workshop_backpack', QUESTS).ok).toBe(true);
    const known = getKnownRecipeIds(db);
    expect(known.has('craft_canvas_backpack')).toBe(true);
    expect(known.has('craft_duffel_bag')).toBe(true);
  });

  it('psi awakening teaches the psi kit recipes on turn-in', () => {
    db.prepare('UPDATE characters SET level = 6 WHERE id = ?').run(character().id);
    startQuest(db, character(), 'psi_awakening', QUESTS);
    onKill(db, 'spore_priest', 1, QUESTS);
    expect(questRow('psi_awakening').status).toBe('completed');
    claimQuest(db, character(), 'psi_awakening', QUESTS, { items: gameData.items.items });
    const known = getKnownRecipeIds(db);
    expect(known.has('craft_psi_kit')).toBe(true);
    expect(known.has('craft_psi_kit_fine')).toBe(true);
  });
});

describe('v0.26 workshop training tab', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(craftRoutes);
  });

  afterEach(async () => {
    await app.close();
  });

  it('lists the same catalog in every workshop location', async () => {
    for (const locationId of ['zarya', 'pepel', 'rusty_key', 'soviet_base', 'caravan_stop']) {
      db.prepare('UPDATE characters SET location_id = ? WHERE id = ?').run(
        locationId,
        character().id,
      );
      const res = await app.inject({ method: 'GET', url: '/api/craft' });
      expect(res.statusCode, locationId).toBe(200);
      const training = res.json().training;
      // v0.27: 71 offers + the seven backpack recipes that had no source.
      expect(training.length, locationId).toBe(94);
      expect(
        training.find((entry: { recipeId: string }) => entry.recipeId === 'craft_bone_pistol')
          ?.price,
        locationId,
      ).toBe(0);
    }
  });

  it('rejects training outside a workshop', async () => {
    db.prepare('UPDATE characters SET location_id = ? WHERE id = ?').run(
      'ash_road',
      character().id,
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/craft/train',
      payload: { recipeId: 'craft_ammo_light' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('not_in_city');
  });

  it('charges the catalog price once and marks the recipe known', async () => {
    db.prepare('UPDATE characters SET money = 100 WHERE id = ?').run(character().id);
    const train = await app.inject({
      method: 'POST',
      url: '/api/craft/train',
      payload: { recipeId: 'craft_ammo_light' },
    });
    expect(train.statusCode).toBe(200);
    expect(train.json().character.money).toBe(75);
    expect(getKnownRecipeIds(db).has('craft_ammo_light')).toBe(true);

    const again = await app.inject({
      method: 'POST',
      url: '/api/craft/train',
      payload: { recipeId: 'craft_ammo_light' },
    });
    expect(again.statusCode).toBe(400);
    expect(again.json().error).toBe('already_known');
  });
});

describe('v0.26 quest API shape', () => {
  it('serializes the branching choice, the recipes and the picked objective', async () => {
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(questRoutes);

    finishBasics();
    const before = await app.inject({ method: 'GET', url: '/api/quests' });
    expect(before.statusCode).toBe(200);
    const offer = before
      .json()
      .available.find((entry: { questId: string }) => entry.questId === 'workshop_weapon');
    expect(offer.choice.options).toHaveLength(4);
    expect(offer.choice.options[0].recipeNameKeys).toEqual(['recipe.craft_bone_pistol.name']);
    expect(offer.startRecipeNameKeys).toEqual([]);

    const started = await app.inject({
      method: 'POST',
      url: '/api/quests/start',
      payload: { questId: 'workshop_weapon', choiceId: 'bone_sniper' },
    });
    expect(started.statusCode).toBe(200);
    const taken = started
      .json()
      .active.find((entry: { questId: string }) => entry.questId === 'workshop_weapon');
    expect(taken.chosenChoiceId).toBe('bone_sniper');
    expect(taken.objectives[0].targetId).toBe('bone_sniper');
    expect(taken.objectives[0].descriptionKey).toBe('quest.workshop_weapon.obj.bone_sniper');

    const missing = await app.inject({
      method: 'POST',
      url: '/api/quests/start',
      payload: { questId: 'workshop_armor' },
    });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error).toBe('choice_required');
    await app.close();
  });
});

describe('v0.26 city services', () => {
  it('every city has a shop, bank, hospital, workshop and arena', async () => {
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(worldRoutes);

    const res = await app.inject({ method: 'GET', url: '/api/world' });
    expect(res.statusCode).toBe(200);
    const cities = res
      .json()
      .locations.filter((location: { type: string }) => location.type === 'city');
    expect(cities.length).toBeGreaterThanOrEqual(4);
    for (const city of cities) {
      expect(city.services.shop, `${city.id}: shop`).toBe(true);
      expect(city.services.bank, `${city.id}: bank`).toBe(true);
      expect(city.services.hospital, `${city.id}: hospital`).toBe(true);
      expect(city.services.workshop, `${city.id}: workshop`).toBe(true);
      expect(city.services.arena, `${city.id}: arena`).toBe(true);
    }
    await app.close();
  });

  it('the China capital caravan_stop is a full city hub', async () => {
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(worldRoutes);
    await app.register(bankRoutes);

    const res = await app.inject({ method: 'GET', url: '/api/world' });
    const caravan = res
      .json()
      .locations.find((location: { id: string }) => location.id === 'caravan_stop');
    expect(caravan.type).toBe('city');
    expect(caravan.services.bank).toBe(true);
    expect(caravan.services.workshop).toBe(true);
    expect(caravan.services.hospital).toBe(true);
    expect(caravan.services.arena).toBe(true);

    db.prepare('UPDATE characters SET location_id = ? WHERE id = ?').run(
      'caravan_stop',
      character().id,
    );
    const bank = await app.inject({ method: 'GET', url: '/api/bank' });
    expect(bank.statusCode).toBe(200);
    await app.close();
  });

  it('the arena works in any city and refuses a road', async () => {
    expect(registerAccount(db, 'tester', 'secret1').ok).toBe(true);
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(battleRoutes);

    // An arena fight needs a weapon in hand.
    const pipe = addItem(db, 'rusty_pipe', 1, 'weapon');

    db.prepare('UPDATE characters SET location_id = ? WHERE id = ?').run(
      'pepel',
      character().id,
    );
    const inPepel = await app.inject({
      method: 'POST',
      url: '/api/battle/start',
      payload: { mobIds: ['pipe_rat'] },
    });
    expect(inPepel.statusCode).toBe(201);

    await app.inject({
      method: 'POST',
      url: `/api/battle/${inPepel.json().battleId}/abandon`,
    });
    db.prepare('UPDATE meta SET value = ? WHERE key = ?').run(
      new Date(0).toISOString(),
      `arena_last_start_at:${character().id}`,
    );

    db.prepare('UPDATE characters SET location_id = ? WHERE id = ?').run(
      'ash_road',
      character().id,
    );
    const onRoad = await app.inject({
      method: 'POST',
      url: '/api/battle/start',
      payload: { mobIds: ['pipe_rat'] },
    });
    expect(onRoad.statusCode).toBe(400);
    expect(onRoad.json().error).toBe('not_in_arena');
    expect(pipe.id).toBeGreaterThan(0);
    await app.close();
  });
});
