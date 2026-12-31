// v1.99.1: crafting grants character XP (arcade + light grind) and the kill
// XP clamp no longer rockets a low-level character up levels off one big boss.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import { getKnownRecipeIds, insertKnownRecipe } from '../server/db/craft-repo';
import { claimCraft, craft, CRAFT_XP_PER_LEVEL } from '../server/game/entities/craft';
import { xpForKill } from '../server/game/battle/formulas';
import { loadGameData, type GameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData: GameData = loadGameData(DATA_DIR);
const RECIPES = gameData.recipes.recipes;
const AMMO = 'craft_ammo_light';

// Same progression deps the craft API route builds.
const progression = {
  levelTable: gameData.levelTable,
  xpConfig: gameData.battleConfig.xp,
};

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Крафтер',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, level: 2, money: 1000 });
  insertKnownRecipe(db, AMMO);
  return db;
}

/** Stocks the ammo recipe inputs. */
function stock(db: Database.Database, times: number): void {
  for (const input of RECIPES.find((r) => r.id === AMMO)!.inputs) {
    addItem(db, input.itemId, input.qty * times);
  }
}

describe('craft XP', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('instant craft pays 60 × recipe level per made item', () => {
    stock(db, 1);
    const before = getCharacter(db)!;
    const result = craft(db, before, AMMO, RECIPES, { items: gameData.items.items, progression });
    expect(result.ok).toBe(true);
    if (!result.ok || result.mode !== 'instant') return;
    expect(result.xpGained).toBe(CRAFT_XP_PER_LEVEL * 1 * 1);
    expect(getCharacter(db)!.xp).toBe(before.xp + result.xpGained!);
    expect(result.levelUp).toBeFalsy();
  });

  it('a batch pays per item actually made', () => {
    stock(db, 3);
    const before = getCharacter(db)!;
    const result = craft(db, before, AMMO, RECIPES, { items: gameData.items.items, progression, qty: 3 });
    if (!result.ok || result.mode !== 'instant') return;
    expect(result.crafted).toBe(3);
    expect(result.xpGained).toBe(CRAFT_XP_PER_LEVEL * 3);
    expect(getCharacter(db)!.xp).toBe(before.xp + result.xpGained!);
  });

  it('crafting near a threshold levels the character up', () => {
    stock(db, 40);
    // Park XP just under the level-3 threshold so one craft crosses it.
    const threshold = 600 * 2;
    updateCharacter(db, { id: 1, xp: threshold - 60 });
    const before = getCharacter(db)!;
    const result = craft(db, before, AMMO, RECIPES, { items: gameData.items.items, progression, qty: 2 });
    if (!result.ok || result.mode !== 'instant') return;
    expect(result.levelUp).toBe(true);
    expect(result.newLevel).toBeGreaterThan(before.level);
    const after = getCharacter(db)!;
    expect(after.level).toBe(result.newLevel);
    expect(after.xp).toBeLessThan(600 * after.level);
  });

  it('a timed job pays its XP at claim, not at start', () => {
    const jobRecipe = RECIPES.find((r) => r.id === 'craft_spore_antidote')!;
    expect(jobRecipe.craftTime).toBeGreaterThan(0);
    insertKnownRecipe(db, jobRecipe.id);
    for (const input of jobRecipe.inputs) {
      addItem(db, input.itemId, input.qty);
    }
    const before = getCharacter(db)!;
    const started = craft(db, before, jobRecipe.id, RECIPES, {
      world: gameData.world,
      items: gameData.items.items,
      progression,
    });
    expect({ ok: started.ok, err: (started as { error?: string }).error }).toEqual({ ok: true, err: undefined });
    if (!started.ok) return;
    // Starting the job must not pay.
    expect((started as { xpGained?: number }).xpGained).toBeUndefined();
    expect(getCharacter(db)!.xp).toBe(before.xp);

    const claimed = claimCraft(
      db,
      RECIPES,
      Date.now() + jobRecipe.craftTime * 1000 + 1000,
      gameData.items.items,
      gameData.quests.quests,
      undefined,
      progression,
    );
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect((claimed as { xpGained?: number }).xpGained).toBe(CRAFT_XP_PER_LEVEL * jobRecipe.requirements.level);
    expect(getCharacter(db)!.xp).toBe(before.xp + CRAFT_XP_PER_LEVEL * jobRecipe.requirements.level);
  });

  it('without progression deps no XP is granted (old callers stay intact)', () => {
    stock(db, 1);
    const before = getCharacter(db)!;
    const result = craft(db, before, AMMO, RECIPES, { items: gameData.items.items });
    if (!result.ok || result.mode !== 'instant') return;
    expect(result.xpGained).toBeUndefined();
    expect(getCharacter(db)!.xp).toBe(before.xp);
  });

  it('kill XP clamp is no longer a ×5 rocket for low-level boss killers', () => {
    const cfg = gameData.battleConfig.xp;
    // A level-1 character killing a level-22 boss gets a mild bonus at most.
    const xp = xpForKill({ mobHp: 700, mobLevel: 22, playerLevel: 1, config: cfg });
    expect(xp).toBeLessThanOrEqual(700 * cfg.levelDiffClampMax);
    expect(xp).toBe(Math.floor(700 * cfg.levelDiffClampMax));
    // Grinding far weaker mobs is penalized, not zeroed.
    const weak = xpForKill({ mobHp: 18, mobLevel: 1, playerLevel: 10, config: cfg });
    expect(weak).toBe(Math.floor(18 * cfg.levelDiffClampMin));
    expect(getKnownRecipeIds(db).has(AMMO)).toBe(true);
  });
});
