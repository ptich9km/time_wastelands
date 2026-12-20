// v0.42: profession armor sets — data integrity, profession gate, set
// bonuses and the one-shot set blueprint that unlocks five recipes.

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import {
  addItem,
  canEquip,
  equipItem,
  getEquipped,
  getInventory,
} from '../server/db/inventory-repo';
import { claimCraft, craft } from '../server/game/entities/craft';
import { getKnownRecipeIds } from '../server/db/craft-repo';
import { getArmorSetBonuses } from '../server/game/entities/armor-set';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT, 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const ARMOR_SETS = gameData.armorSets!;
const SETS = ARMOR_SETS.sets;
const ITEMS = gameData.items.items;
const ITEM_BY_ID = new Map(ITEMS.map((item) => [item.id, item]));

function makeDb(profession: 'psionik' | 'engineer' | null = null): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: ITEMS,
  });
  const character = getCharacter(db)!;
  updateCharacter(db, {
    id: character.id,
    level: 6,
    profession: profession ?? undefined,
  } as Parameters<typeof updateCharacter>[1]);
  return db;
}

function equipSet(db: Database.Database, setId: string) {
  const set = SETS.find((entry) => entry.id === setId)!;
  const character = getCharacter(db)!;
  for (const itemId of set.items) {
    const row = addItem(db, itemId, 1, null, [], true, 'common');
    const result = equipItem(db, character, row.id, gameData);
    expect(result.ok, `${itemId}: ${JSON.stringify(result)}`).toBe(true);
  }
}

describe('v0.42 profession armor', () => {
  it('ships 42 profession sets with five profession-locked pieces each', () => {
    const professionSets = SETS.filter((set) => set.profession);
    expect(professionSets).toHaveLength(42);
    for (const professionId of [
      'psionik',
      'engineer',
      'stalker',
      'mercenary',
      'medic',
      'trader',
      'scavenger',
    ]) {
      expect(
        professionSets.filter((set) => set.profession === professionId),
        professionId,
      ).toHaveLength(6);
    }
    for (const set of professionSets) {
      for (const itemId of set.items) {
        expect(fs.existsSync(path.join(ROOT, 'client/assets/icons/equipment', `${itemId}.png`)), itemId).toBe(true);
      }
    }
    for (const set of professionSets) {
      expect(set.items).toHaveLength(5);
      expect(set.tiers).toHaveLength(3);
      for (const itemId of set.items) {
        const item = ITEM_BY_ID.get(itemId)!;
        expect(item.type).toBe('armor');
        if (item.type !== 'armor') throw new Error(`${itemId} is not armor`);
        expect(item.requirements.profession).toBe(set.profession);
        expect(item.setId).toBe(set.id);
      }
    }
  });

  it('gives every set part its own one-shot blueprint', () => {
    for (const set of SETS.filter((entry) => entry.profession)) {
      for (const itemId of set.items) {
        const blueprintId = `blueprint_${itemId}`;
        const blueprint = ITEM_BY_ID.get(blueprintId) as
          | { type: string; recipeId: string }
          | undefined;
        expect(blueprint, blueprintId).toBeTruthy();
        expect(blueprint!.type).toBe('recipe');
        expect(blueprint!.recipeId).toBe(`craft_${itemId}`);
        const recipe = gameData.recipes.recipes.find(
          (entry) => entry.id === blueprint!.recipeId,
        );
        expect(recipe, blueprint!.recipeId).toBeTruthy();
        expect(recipe!.requirements.profession).toBe(set.profession);
        expect(recipe!.output.itemId).toBe(itemId);
      }
    }
  });

  it('puts every part blueprint into a military-office reward', () => {
    const missionBlueprints = new Set(
      (gameData.missions?.missions ?? []).flatMap((mission) =>
        mission.rewards.items
          .map((entry) => entry.itemId)
          .filter((itemId) => itemId.startsWith('blueprint_')),
      ),
    );
    for (const set of SETS.filter((entry) => entry.profession)) {
      for (const itemId of set.items) {
        expect(missionBlueprints.has(`blueprint_${itemId}`), itemId).toBe(true);
      }
    }
  });

  it('rejects the wrong profession and accepts the right one', () => {
    const psiItem = ITEM_BY_ID.get('psi_l6_acolyte_head')!;
    const engineerItem = ITEM_BY_ID.get('eng_l6_mechanic_head')!;
    const none = makeDb(null);
    const noneCharacter = getCharacter(none)!;
    expect(canEquip(noneCharacter, psiItem)).toMatchObject({
      ok: false,
      missing: { profession: true },
    });

    const psi = makeDb('psionik');
    const psiCharacter = getCharacter(psi)!;
    expect(canEquip(psiCharacter, psiItem).ok).toBe(true);
    expect(canEquip(psiCharacter, engineerItem)).toMatchObject({
      ok: false,
      missing: { profession: true },
    });
  });

  it('applies psi set tiers at 3/4/5 pieces', () => {
    const db = makeDb('psionik');
    const set = SETS.find((entry) => entry.id === 'psi_l6_acolyte')!;
    const character = getCharacter(db)!;
    let equipped = 0;
    const equip = (count: number) => {
      for (let i = 0; i < count; i += 1) {
        const row = addItem(db, set.items[equipped], 1, null, [], true, 'common');
        equipped += 1;
        expect(equipItem(db, character, row.id, gameData).ok).toBe(true);
      }
    };

    equip(3);
    let bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.psiMaxFlat).toBe(8);
    expect(bonuses.psiDamageMult).toBe(1);

    equip(1);
    bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.psiDamageMult).toBeCloseTo(1.1);

    equip(1);
    bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.psiHealMult).toBeCloseTo(1.15);
  });

  it('applies engineer repair and upgrade discounts', () => {
    const db = makeDb('engineer');
    equipSet(db, 'eng_l6_mechanic');
    const bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.repairDiscount).toBeCloseTo(0.1);
    expect(bonuses.armorFlat).toBe(1);
    expect(bonuses.upgradeDiscount).toBeCloseTo(0.15);
  });

  it('spends only the blueprint of the crafted part', () => {
    const db = makeDb('psionik');
    const character = getCharacter(db)!;
    const blueprintId = 'blueprint_psi_l6_acolyte_head';
    const recipeId = 'craft_psi_l6_acolyte_head';
    const recipe = gameData.recipes.recipes.find((entry) => entry.id === recipeId)!;

    addItem(db, blueprintId, 1);
    for (const input of recipe.inputs) addItem(db, input.itemId, input.qty);
    expect(getKnownRecipeIds(db).has(recipeId)).toBe(false);

    const result = craft(db, character, recipeId, gameData.recipes.recipes, {
      items: ITEMS,
      now: 1_000,
    });
    expect(result.ok).toBe(true);
    expect(getInventory(db).some((row) => row.itemId === blueprintId)).toBe(false);
    const done = claimCraft(
      db,
      gameData.recipes.recipes,
      1_000 + recipe.craftTime * 1000 + 1,
      ITEMS,
    );
    expect(done.ok).toBe(true);
    expect(getInventory(db).some((row) => row.itemId === 'psi_l6_acolyte_head')).toBe(true);
    // A one-use scroll is consumed, not turned into a permanent recipe.
    expect(getKnownRecipeIds(db).has('craft_psi_l6_acolyte_head')).toBe(false);
    expect(getKnownRecipeIds(db).has('craft_psi_l6_acolyte_torso')).toBe(false);
  });
});
