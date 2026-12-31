// v1.99.3: the blueprint index endpoint backs recipe-scroll tooltips outside
// the workbench: what the scroll makes, the output class, the level gate and
// the ingredient list.

import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { craftRoutes } from '../server/api/craft';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));

beforeAll(() => {
  setI18n(loadI18n(path.join(ROOT, 'data')));
});

async function makeApp() {
  const app = Fastify();
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Крафтер',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  await app.register(craftRoutes);
  return app;
}

describe('GET /api/craft/blueprints', () => {
  it('lists every recipe with output class, gate and inputs', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/api/craft/blueprints' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      recipes: Array<{
        recipeId: string;
        level: number;
        profession?: string;
        inputs: Array<{ qty: number; nameKey: string }>;
        output: { itemId: string; nameKey: string; type: string; weaponCategory?: string };
      }>;
    };
    expect(body.recipes.length).toBe(gameData.recipes.recipes.length);

    const scrollRecipe = gameData.items.items.find((item) => item.id === 'recipe_ghillie_hood');
    const entry = body.recipes.find((r) => r.recipeId === 'craft_ghillie_hood');
    expect(entry).toBeDefined();
    expect(entry!.level).toBe(scrollRecipe!.requirements.level);
    expect(entry!.output.itemId).toBe('ghillie_hood');
    expect(entry!.output.nameKey).toBe('item.ghillie_hood.name');
    expect(entry!.output.type).toBe('armor');
    expect(entry!.inputs.length).toBeGreaterThan(0);
    expect(entry!.inputs[0].qty).toBeGreaterThan(0);
    expect(entry!.inputs[0].nameKey).toMatch(/^item\./);
    await app.close();
  });

  it('carries the weapon category for weapon blueprints', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/api/craft/blueprints' });
    const body = res.json() as {
      recipes: Array<{ recipeId: string; output: { type: string; weaponCategory?: string } }>;
    };
    const weaponEntry = body.recipes.find((r) => r.output.type === 'weapon');
    expect(weaponEntry).toBeDefined();
    expect(weaponEntry!.output.weaponCategory).toBeTruthy();
    await app.close();
  });
});
