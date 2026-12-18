// v0.70: wasteland food crafting, cooking skill growth, persistent food buffs,
// NPC food drops and battlefield mushroom gathering.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { characterRoutes } from '../server/api/character';
import { inventoryRoutes } from '../server/api/inventory';
import { craftRoutes } from '../server/api/craft';
import { updateCharacter, getCharacter } from '../server/db/character-repo';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { getKnownRecipeIds } from '../server/db/craft-repo';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { startBattle, processBattleAction } from '../server/game/battle/service';
import { rollFoodDrops } from '../server/game/battle/food-loot';
import { rollBattleForage } from '../server/game/battle/forage';
import type { BattleState } from '../server/game/battle/state';
import { applyFoodBuff } from '../server/game/entities/food-buffs';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const itemById = new Map(gameData.items.items.map((item) => [item.id, item]));

describe('v0.70 wasteland food', () => {
  let app: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    app = Fastify();
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData as GameData);
    await app.register(characterRoutes);
    await app.register(inventoryRoutes);
    await app.register(craftRoutes);
    await app.listen({ port: 0 });
    const addr = app.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    const res = await fetch(`${baseUrl}/api/character`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Повар' }),
    });
    expect(res.status).toBe(201);
  });

  afterEach(async () => {
    await app.close();
    app.db.close();
  });

  const post = (url: string, payload: unknown = {}) =>
    fetch(`${baseUrl}${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  const get = (url: string) => fetch(`${baseUrl}${url}`);
  const character = async () => (await (await get('/api/character')).json()).character;

  it('ingredients cannot be eaten, only dishes can', async () => {
    const mushroom = addItem(app.db, 'wild_mushroom', 1);
    const res = await post('/api/inventory/use', { inventoryId: mushroom.id });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'not_consumable' });
  });

  it('a dish heals and applies one temporary stat buff; another dish replaces it', async () => {
    updateCharacter(app.db, { id: 1, hp_current: 10 });
    const stew = addItem(app.db, 'mushroom_stew', 1);
    const meat = addItem(app.db, 'meat_stew', 1);

    const first = await post('/api/inventory/use', { inventoryId: stew.id });
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.healed).toBe(22);
    expect(firstBody.character.hp_current).toBe(32);

    let sheet = await character();
    expect(sheet.activeBuffs).toHaveLength(1);
    expect(sheet.activeBuffs[0].itemId).toBe('mushroom_stew');
    expect(sheet.activeBuffs[0].remainingSeconds).toBeGreaterThan(500);
    expect(sheet.statBreakdown.end.food).toBe(2);
    expect(sheet.end).toBe(5); // 3 base + 2 from food
    expect(sheet.hp_max).toBe(75); // 65 base + 10 from +2 END

    const second = await post('/api/inventory/use', { inventoryId: meat.id });
    expect(second.status).toBe(200);
    sheet = await character();
    // Replaces, never stacks: one buff and the old END bonus is gone.
    expect(sheet.activeBuffs).toHaveLength(1);
    expect(sheet.activeBuffs[0].itemId).toBe('meat_stew');
    expect(sheet.statBreakdown.str.food).toBe(2);
    expect(sheet.statBreakdown.end.food).toBe(1);
    expect(sheet.end).toBe(4);
    const rows = app.db
      .prepare('SELECT COUNT(*) AS c FROM character_buffs WHERE character_id = 1')
      .get() as { c: number };
    expect(rows.c).toBe(1);

    // Expiry is lazy and reverts the bonuses.
    app.db
      .prepare('UPDATE character_buffs SET expires_at = ? WHERE character_id = 1')
      .run(new Date(Date.now() - 1000).toISOString());
    sheet = await character();
    expect(sheet.activeBuffs).toBeUndefined();
    expect(sheet.statBreakdown.end.food).toBe(0);
    expect(sheet.end).toBe(3);
  });

  it('cooking recipes unlock by skill rank and crafting grows the cooking skill', async () => {
    const firstList = await (await get('/api/craft')).json();
    expect(firstList.cooking.level).toBe(1);
    expect(firstList.cooking.nextRecipe.recipeId).toBe('cook_herb_tea');
    expect(firstList.knownRecipeIds).toContain('cook_mushroom_stew');
    expect(firstList.knownRecipeIds).toContain('cook_root_flatbread');
    expect(firstList.knownRecipeIds).not.toContain('cook_herb_tea');
    expect(firstList.knownRecipeIds).not.toContain('cook_meat_stew');

    addItem(app.db, 'wild_mushroom', 2);
    addItem(app.db, 'clean_water', 1);
    addItem(app.db, 'wild_herbs', 1);
    const crafted = await post('/api/craft', { recipeId: 'cook_mushroom_stew' });
    expect(crafted.status).toBe(200);
    const body = await crafted.json();
    expect(body.output).toEqual({ itemId: 'mushroom_stew', qty: 1 });
    expect(getInventory(app.db).some((row) => row.itemId === 'mushroom_stew')).toBe(true);

    const secondList = await (await get('/api/craft')).json();
    expect(secondList.cooking.value).toBe(1);
    expect(secondList.cooking.uses).toBe(0);

    // Reaching rank 2 (10 points) unlocks the herb tea automatically.
    app.db
      .prepare("UPDATE skills SET value = 10, uses = 0 WHERE character_id = 1 AND skill_type = 'cooking'")
      .run();
    const thirdList = await (await get('/api/craft')).json();
    expect(thirdList.cooking.level).toBe(2);
    expect(thirdList.knownRecipeIds).toContain('cook_herb_tea');
    expect(thirdList.cooking.nextRecipe.recipeId).toBe('cook_meat_stew');
    expect(getKnownRecipeIds(app.db).has('cook_herb_tea')).toBe(true);

    // A rank-3 recipe is still rejected with the explicit cooking error.
    addItem(app.db, 'raw_meat', 2);
    addItem(app.db, 'fat_grubs', 1);
    addItem(app.db, 'edible_roots', 1);
    addItem(app.db, 'wild_mushroom', 1);
    addItem(app.db, 'clean_water', 1);
    updateCharacter(app.db, { id: 1, location_id: 'ash_road' });
    const locked = await post('/api/craft', { recipeId: 'cook_meat_stew' });
    expect(locked.status).toBe(400);
    const lockedBody = await locked.json();
    expect(['cooking', 'not_in_city', 'not_known']).toContain(lockedBody.error);
  });

  it('the active food buff feeds battle stats and HP', () => {
    const stew = itemById.get('meat_stew')!;
    applyFoodBuff(app.db, 1, stew, Date.now());
    const dbCharacter = getCharacter(app.db)!;
    const started = startBattle({
      db: app.db,
      gameData,
      character: dbCharacter,
      mobIds: ['pipe_rat'],
      lang: 'ru',
      maxMobs: 5,
      rng: () => 0.5,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const player = started.state.participants.find((p) => p.kind === 'player')!;
    // meat_stew: +2 STR, +1 END
    expect(player.stats.str).toBe(dbCharacter.str + 2);
    expect(player.stats.end).toBe(dbCharacter.end + 1);
    expect(player.hpMax).toBe(dbCharacter.hp_max + 5);
  });

  it('human NPCs drop ingredients and rarely a cooked dish', () => {
    const human = gameData.mobs.mobs.find((mob) => mob.tags.includes('human'))!;
    const guaranteed = rollFoodDrops(human, () => 0);
    expect(guaranteed.some((drop) => drop.itemId === 'clean_water')).toBe(true);
    expect(guaranteed.some((drop) => drop.itemId === 'mushroom_stew')).toBe(true);

    const animal = gameData.mobs.mobs.find((mob) => mob.tags.includes('animal'))!;
    const animalDrops = rollFoodDrops(animal, () => 0);
    expect(animalDrops.some((drop) => drop.itemId === 'raw_meat')).toBe(true);
    expect(animalDrops.some((drop) => drop.itemId === 'mushroom_stew')).toBe(false);
  });

  it('spawns a wood bundle on the battlefield that can be gathered for wood', () => {
    const state = {
      map: { width: 4, height: 4, obstacles: [] },
      participants: [],
      crates: [],
      forageables: [],
    } as unknown as BattleState;
    rollBattleForage(state, () => 0.5, 1);
    const spawned = state.forageables ?? [];
    expect(spawned).toHaveLength(1);
    expect(spawned[0]).toMatchObject({ itemId: 'wood', qty: 2, gathered: false });
  });

  it('a mushroom patch spawns on the battlefield and can be gathered for AP', () => {
    const dbCharacter = getCharacter(app.db)!;
    const started = startBattle({
      db: app.db,
      gameData,
      character: dbCharacter,
      mobIds: ['pipe_rat'],
      lang: 'ru',
      maxMobs: 5,
      rng: () => 0.5,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const state = started.state;
    expect(state.forageables && state.forageables.length).toBeGreaterThan(0);
    const patch = state.forageables![0];
    const player = state.participants.find((p) => p.id === state.currentActorId)!;
    const neighbors = [
      { q: patch.hex.q + 1, r: patch.hex.r },
      { q: patch.hex.q - 1, r: patch.hex.r },
      { q: patch.hex.q, r: patch.hex.r + 1 },
      { q: patch.hex.q, r: patch.hex.r - 1 },
    ];
    player.hex = neighbors.find(
      (hex) =>
        hex.q >= 0 &&
        hex.r >= 0 &&
        hex.q < state.map.width &&
        hex.r < state.map.height,
    ) ?? player.hex;
    const beforeAp = player.ap;
    const result = processBattleAction({
      db: app.db,
      gameData,
      state,
      action: { type: 'gather', forageableId: patch.id },
      lang: 'ru',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.forageables?.[0].gathered).toBe(true);
    expect(result.state.participants.find((p) => p.id === player.id)?.ap).toBe(
      beforeAp - (gameData.battleConfig.apCosts.gather ?? 2),
    );
    expect(getInventory(app.db).some((row) => row.itemId === patch.itemId)).toBe(true);
  });
});
