// v0.4: character creation with a stat allocation and gender, and the
// level-up rule that keeps a custom allocation intact.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import {
  CREATION_MAX,
  CREATION_POINTS,
  createCharacter,
  getCharacter,
  normalizeCreationStats,
} from '../server/game/entities/character';
import { applyLevelUp } from '../server/game/battle/formulas';
import { getInventory } from '../server/db/inventory-repo';
import { getCharacterPortrait } from '../server/db/portrait-repo';

const gameData = loadGameData(path.resolve('data'));
const START = gameData.world.startLocationId;

function makeDb(): Database.Database {
  return openDb(':memory:');
}

describe('v0.4 starting stat allocation', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('defaults to the reference build when stats are omitted', () => {
    const character = createCharacter(db, {
      name: 'База',
      startLocationId: START,
      items: gameData.items.items,
    });
    expect([character.str, character.agi, character.int, character.end, character.per, character.intel])
      .toEqual([3, 3, 3, 3, 0, 0]);
    expect(character.hp_max).toBe(65);
    expect(character.ap_max).toBe(21);
    expect(character.gender).toBe('male');
    expect(character.portrait).toBe('male_wanderer');
    expect(character.perk_points).toBe(1);
  });

  it('stores a custom allocation and derives HP/AP from endurance', () => {
    const character = createCharacter(db, {
      name: 'Танк',
      startLocationId: START,
      items: gameData.items.items,
      gender: 'female',
      stats: { str: 5, agi: 2, int: 2, end: 3, per: 0, intel: 0 },
    });
    expect([character.str, character.agi, character.int, character.end]).toEqual([5, 2, 2, 3]);
    expect(character.hp_max).toBe(65);
    expect(character.ap_max).toBe(21);
    expect(character.gender).toBe('female');
    expect(character.portrait).toBe('female_scavenger');
    expect(character.hp_current).toBe(65);
  });

  it('endurance drives the maxima at creation', () => {
    const character = createCharacter(db, {
      name: 'Выносливый',
      startLocationId: START,
      items: gameData.items.items,
      stats: { str: 1, agi: 1, int: 1, end: 8, per: 1, intel: 0 },
    });
    expect(character.hp_max).toBe(50 + 5 * 8);
    expect(character.ap_max).toBe(15 + 2 * 8);
    expect(character.hp_current).toBe(character.hp_max);
  });

  it('rejects a wrong total, an out-of-range stat and non-integers', () => {
    const bad = [
      { str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 1 }, // 13 points
      { str: 2, agi: 2, int: 2, end: 2, per: 2, intel: 2 }, // 12 points but str/agi/int/end below budget? total is fine, min ok
      { str: 9, agi: 1, int: 1, end: 1, per: 0, intel: 0 }, // above CREATION_MAX
      { str: 3.5, agi: 2.5, int: 2, end: 2, per: 1, intel: 1 },
      { str: 3, agi: 3, int: 3, end: 3, per: 0 }, // missing stat
    ];
    expect(normalizeCreationStats(bad[0]).ok).toBe(false);
    expect(normalizeCreationStats(bad[2]).ok).toBe(false);
    expect(normalizeCreationStats(bad[3]).ok).toBe(false);
    expect(normalizeCreationStats(bad[4]).ok).toBe(false);
    // The second entry is actually a legal 12-point build.
    expect(normalizeCreationStats(bad[1]).ok).toBe(true);
    expect(() =>
      createCharacter(db, {
        name: 'Кривой',
        startLocationId: START,
        items: gameData.items.items,
        stats: bad[0],
      }),
    ).toThrow(/invalid_stats/);
  });

  it('accepts the maximum single-stat investment inside the budget', () => {
    const stats = { str: CREATION_MAX, agi: 1, int: 1, end: 1, per: 1, intel: 0 };
    const total = stats.str + stats.agi + stats.int + stats.end + stats.per + stats.intel;
    expect(total).toBe(CREATION_POINTS);
    const character = createCharacter(db, {
      name: 'Силач',
      startLocationId: START,
      items: gameData.items.items,
      stats,
    });
    expect(character.str).toBe(CREATION_MAX);
  });

  it('rejects an unknown gender', () => {
    expect(() =>
      createCharacter(db, {
        name: 'Пол',
        startLocationId: START,
        items: gameData.items.items,
        gender: 'robot',
      }),
    ).toThrow(/invalid_gender/);
  });

  it('stores a chosen portrait and rejects unknown or opposite-gender ids', () => {
    const chosen = createCharacter(db, {
      name: 'Лицо',
      startLocationId: START,
      items: gameData.items.items,
      gender: 'female',
      portrait: 'female_medic',
    });
    expect(chosen.portrait).toBe('female_medic');
    expect(() =>
      createCharacter(db, {
        name: 'Чужое',
        startLocationId: START,
        gender: 'female',
        portrait: 'male_bandit',
      }),
    ).toThrow(/invalid_portrait/);
    expect(() =>
      createCharacter(db, {
        name: 'НетЛица',
        startLocationId: START,
        portrait: 'unknown_face',
      }),
    ).toThrow(/invalid_portrait/);
  });

  it('stores a cropped custom photo and rejects a non-128 PNG', () => {
    const png = fs.readFileSync(path.resolve('client/assets/portraits/male_miner.png'));
    const dataUrl = `data:image/png;base64,${png.toString('base64')}`;
    const character = createCharacter(db, {
      name: 'Фотограф',
      startLocationId: START,
      items: gameData.items.items,
      portrait: 'male_miner',
      customPortrait: dataUrl,
    });
    expect(character.has_custom_portrait).toBe(1);
    expect(getCharacterPortrait(db, character.id)?.equals(png)).toBe(true);

    const icon = fs.readFileSync(path.resolve('client/assets/icons/actions/hit.png'));
    expect(() =>
      createCharacter(db, {
        name: 'Мелкий',
        startLocationId: START,
        customPortrait: `data:image/png;base64,${icon.toString('base64')}`,
      }),
    ).toThrow(/invalid_portrait_image/);
  });

  it('a custom allocation survives levelling', () => {
    const character = createCharacter(db, {
      name: 'Стрелок',
      startLocationId: START,
      items: gameData.items.items,
      stats: { str: 1, agi: 6, int: 4, end: 1, per: 0, intel: 0 },
    });
    const levelable = {
      str: character.str,
      agi: character.agi,
      int: character.int,
      end: character.end,
      per: character.per,
      intel: character.intel,
      hp: character.hp_current,
      hpMax: character.hp_max,
      apMax: character.ap_max,
      level: character.level,
      perkPoints: character.perk_points, statPoints: 0,
    };
    const up = applyLevelUp({
      character: levelable,
      newLevel: 2,
      levelTable: gameData.levelTable,
    });
    // v0.8: stats stay; the level-up grants five points to spend manually.
    expect([up.character.str, up.character.agi, up.character.int, up.character.end])
      .toEqual([1, 6, 4, 1]);
    expect(up.character.statPoints).toBe(5);
    // The reference build still lands exactly on the table row.
    const base = applyLevelUp({
      character: { str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 0, hp: 65, hpMax: 65, apMax: 21, level: 1, perkPoints: 0, statPoints: 0 },
      newLevel: 2,
      levelTable: gameData.levelTable,
    });
    expect([base.character.str, base.character.agi, base.character.int, base.character.end])
      .toEqual([3, 3, 3, 3]);
    expect(base.character.hpMax).toBe(65);
  });

  it('the created character is persisted with the allocation and starter kit', () => {
    const character = createCharacter(db, {
      name: 'Стартер',
      startLocationId: START,
      items: gameData.items.items,
      stats: { str: 2, agi: 2, int: 2, end: 6, per: 0, intel: 0 },
    });
    const stored = getCharacter(db, character.id)!;
    expect([stored.str, stored.agi, stored.int, stored.end]).toEqual([2, 2, 2, 6]);
    expect(getInventory(db).length).toBe(4);
  });
});
