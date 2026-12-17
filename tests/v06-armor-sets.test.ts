// v0.6 armor sets and instance quality: data integrity, quality scaling,
// full-set bonuses and the battle participant hand-off.

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, equipItem, getEquipped, getInventory } from '../server/db/inventory-repo';
import {
  canCraft,
  claimCraft,
  craft,
  getHeldRecipeIds,
} from '../server/game/entities/craft';
import { getArmorSetBonuses } from '../server/game/entities/armor-set';
import { buildPlayerParticipant } from '../server/game/battle/start';
import {
  qualityArmor,
  rollMilitaryQuality,
  rollQuality,
  QUALITY_ARMOR_MULT,
} from '../server/game/items/quality';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const ARMOR_SETS = gameData.armorSets!;
const SETS = ARMOR_SETS.sets;
const ITEMS = gameData.items.items;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: ITEMS,
  });
  return db;
}

function equipSet(db: Database.Database, setId: string, qualities: Array<'common' | 'blue' | 'yellow' | 'purple'>) {
  const set = SETS.find((entry) => entry.id === setId)!;
  const character = getCharacter(db)!;
  set.items.forEach((itemId, index) => {
    const row = addItem(db, itemId, 1, null, [], true, qualities[index] ?? 'common');
    const result = equipItem(db, character, row.id, gameData);
    expect(result.ok, `${setId}/${itemId}: ${JSON.stringify(result)}`).toBe(true);
  });
}

describe('v0.6 armor sets', () => {
  it('has 36 sets of five armor pieces, all linked back to their set', () => {
    expect(SETS).toHaveLength(36);
    const setItems = new Set<string>();
    for (const set of SETS) {
      expect(set.items).toHaveLength(5);
      const slots = new Set<string>();
      for (const itemId of set.items) {
        const item = ITEMS.find((entry) => entry.id === itemId)!;
        expect(item.type).toBe('armor');
        if (item.type !== 'armor') throw new Error(`${itemId} is not armor`);
        expect(item.setId).toBe(set.id);
        slots.add(item.slot);
        setItems.add(itemId);
      }
      expect(slots.size).toBe(5);
    }
    expect(setItems.size).toBe(180);
  });

  it('quality scales every armor zone', () => {
    const item = ITEMS.find((entry) => entry.id === 'colossus_armor')!;
    if (item.type !== 'armor') throw new Error('expected armor');
    for (const quality of ['blue', 'yellow', 'purple'] as const) {
      const scaled = qualityArmor(item.armor, quality);
      for (const zone of ['head', 'torso', 'arms', 'legs'] as const) {
        expect(scaled[zone]).toBe(Math.round(item.armor[zone] * QUALITY_ARMOR_MULT[quality]));
      }
    }
  });

  it('grants the full-set bonus and uses the weakest piece quality', () => {
    const db = makeDb();
    equipSet(db, 'scarecrow', ['blue', 'blue', 'blue', 'blue', 'common']);
    const bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.active).toHaveLength(1);
    expect(bonuses.active[0].id).toBe('scarecrow');
    expect(bonuses.active[0].quality).toBe('common');
    expect(bonuses.active[0].pieces).toBe(5);
    expect(bonuses.active[0].tiers.map((tier) => tier.pieces)).toEqual([3, 4, 5]);
    // Base +1 AGI, mixed set keeps the common value.
    expect(bonuses.stats.agi).toBe(1);

    const participant = buildPlayerParticipant(
      db,
      getCharacter(db)!,
      ITEMS,
      { id: 'player', side: 'player', hex: { q: 1, r: 1 } },
      ARMOR_SETS,
    );
    expect(participant.stats.agi).toBe(4);
    expect(participant.armorClass).toBe('light');
  });

  it('a fully blue set gets the extra point and reaches the battle stats', () => {
    const db = makeDb();
    equipSet(db, 'scarecrow', ['blue', 'blue', 'blue', 'blue', 'blue']);
    const bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.stats.agi).toBe(2);
    const participant = buildPlayerParticipant(
      db,
      getCharacter(db)!,
      ITEMS,
      { id: 'player', side: 'player', hex: { q: 1, r: 1 } },
      ARMOR_SETS,
    );
    expect(participant.stats.agi).toBe(5);
  });

  it('rolls the documented quality bands', () => {
    expect(rollQuality('boss', () => 0.1)).toBe('blue');
    expect(rollQuality('boss', () => 0.6)).toBe('yellow');
    expect(rollQuality('boss', () => 0.95)).toBe('purple');
    expect(rollQuality('golden', () => 0.1)).toBe('blue');
    expect(rollMilitaryQuality(0)).toBe('blue');
    expect(rollMilitaryQuality(5)).toBe('purple');
  });

  // v0.26: the catalog is shared by every workshop, so there is no per-NPC list.
  it('teaches L2-L4 from the workshop catalog and leaves L5-L8 for scrolls', () => {
    const trained = new Set(
      (gameData.training?.offers ?? []).map((entry) => entry.recipeId),
    );
    expect(trained.has('craft_scout_hood')).toBe(true);
    expect(trained.has('craft_assault_vest')).toBe(true);
    expect(trained.has('craft_operator_helmet')).toBe(false);
    const scrolls = ITEMS.filter((entry) => entry.type === 'recipe');
    // v0.36: 60 armour scrolls + 5 high-tier weapon scrolls + 131 faction
    // gun blueprints + 24 faction launcher blueprints; v0.98 adds 13 lab
    // energy/plasma/Gauss blueprints (10 new scroll items).
    expect(scrolls).toHaveLength(288);
    // This test is about the armour tier scrolls; faction blueprints live at
    // lower character gates, so scope the level check to armour outputs.
    const armorScrolls = scrolls.filter((scroll) => {
      if (scroll.type !== 'recipe') return false;
      const recipe = gameData.recipes.recipes.find((entry) => entry.id === scroll.recipeId);
      const output = ITEMS.find((entry) => entry.id === recipe?.output.itemId);
      return output?.type === 'armor';
    });
    // v0.38: +195 scrolls for the generated high-level armour variants.
    expect(armorScrolls).toHaveLength(120);
    for (const scroll of armorScrolls) {
      if (scroll.type !== 'recipe') throw new Error('expected recipe');
      const recipe = gameData.recipes.recipes.find((entry) => entry.id === scroll.recipeId)!;
      expect(recipe).toBeTruthy();
      expect(recipe.requirements.level).toBeGreaterThanOrEqual(5);
      expect(recipe.starter).toBe(false);
    }
  });

  it('a one-use scroll starts one craft and is consumed', () => {
    const db = makeDb();
    const character = getCharacter(db)!;
    const recipes = gameData.recipes.recipes;
    const recipe = recipes.find((entry) => entry.id === 'craft_operator_helmet')!;
    // v0.28: the recipe gate equals the armour's character-level gate.
    updateCharacter(db, { id: character.id, level: recipe.requirements.level });
    const levelFive = getCharacter(db)!;

    addItem(db, 'recipe_operator_helmet', 1);
    for (const input of recipe.inputs) addItem(db, input.itemId, input.qty);
    expect(getHeldRecipeIds(getInventory(db), ITEMS).has(recipe.id)).toBe(true);
    expect(canCraft(db, levelFive, recipe, getInventory(db), undefined, ITEMS).ok).toBe(true);

    const started = craft(db, levelFive, recipe.id, recipes, {
      items: ITEMS,
      now: 1_000,
    });
    expect(started.ok && started.mode).toBe('job');
    expect(getInventory(db).some((row) => row.itemId === 'recipe_operator_helmet')).toBe(false);

    const done = claimCraft(db, recipes, 1_000 + recipe.craftTime * 1000 + 1, ITEMS);
    expect(done.ok).toBe(true);
    expect(getInventory(db).some((row) => row.itemId === 'operator_helmet')).toBe(true);
  });

  it('unlocks the light tiers at 3, 4 and 5 pieces', () => {
    const db = makeDb();
    const set = SETS.find((entry) => entry.id === 'scarecrow')!;
    const character = getCharacter(db)!;
    let nextPiece = 0;
    const equipPieces = (count: number) => {
      for (let i = 0; i < count; i += 1) {
        const itemId = set.items[nextPiece];
        nextPiece += 1;
        const row = addItem(db, itemId, 1, null, [], true, 'common');
        expect(equipItem(db, character, row.id, gameData).ok).toBe(true);
      }
    };

    equipPieces(3);
    let bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.active[0].pieces).toBe(3);
    expect(bonuses.active[0].tiers.map((tier) => tier.pieces)).toEqual([3]);
    expect(bonuses.apFlat).toBe(1);
    expect(bonuses.dodgeFlat).toBe(0);
    expect(bonuses.stats.agi ?? 0).toBe(0);

    equipPieces(1);
    bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.active[0].pieces).toBe(4);
    expect(bonuses.apFlat).toBe(1);
    expect(bonuses.dodgeFlat).toBe(10);

    equipPieces(1);
    bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.active[0].pieces).toBe(5);
    expect(bonuses.stats.agi).toBe(1);
  });

  it('applies heavy HP and armor tiers to the battle participant', () => {
    const db = makeDb();
    equipSet(db, 'scrapper', ['common', 'common', 'common', 'common', 'common']);
    const bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.hpFlat).toBe(20);
    expect(bonuses.armorFlat).toBe(2);
    expect(bonuses.stats.end).toBe(1);

    const character = getCharacter(db)!;
    const participant = buildPlayerParticipant(
      db,
      character,
      ITEMS,
      { id: 'player', side: 'player', hex: { q: 1, r: 1 } },
      ARMOR_SETS,
    );
    // One END point adds 5 HP on top of the flat +20 heavy tier.
    expect(participant.hpMax).toBe(character.hp_max + 5 + 20);
    expect(participant.setArmorFlat).toBe(2);
    expect(participant.armorClass).toBe('heavy');
  });

  it('caps quality-scaled AP and stat tiers at +2', () => {
    const db = makeDb();
    equipSet(db, 'scarecrow', ['purple', 'purple', 'purple', 'purple', 'purple']);
    const bonuses = getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db));
    expect(bonuses.apFlat).toBe(2);
    expect(bonuses.stats.agi).toBe(2);
    // Dodge stays fixed for every quality.
    expect(bonuses.dodgeFlat).toBe(10);
  });

  it('keeps a set inactive below three pieces', () => {
    const db = makeDb();
    const set = SETS.find((entry) => entry.id === 'scarecrow')!;
    const character = getCharacter(db)!;
    for (const itemId of set.items.slice(0, 2)) {
      const row = addItem(db, itemId, 1, null, [], true, 'blue');
      expect(equipItem(db, character, row.id, gameData).ok).toBe(true);
    }
    expect(getArmorSetBonuses(db, ARMOR_SETS, getEquipped(db)).active).toHaveLength(0);
  });
});
