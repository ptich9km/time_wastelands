// v0.3: the balance simulation must use legal characters, not level-1 heroes
// with endgame perks. These tests pin the level table, the legal builds and the
// dungeon runner's shape.

import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  LEGAL_PERK_BUILDS,
  PERK_BUILD,
  applyPerkBuild,
  makeFighter,
  simulateDungeon,
} from '../server/scripts/sim';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const PERKS = gameData.perks.perks;
const PERK_BY_ID = new Map(PERKS.map((perk) => [perk.id, perk]));
const STAT_KEYS = ['str', 'agi', 'int', 'end', 'per', 'intel'] as const;

beforeAll(() => {
  setI18n(loadI18n(DATA_DIR));
});

describe('legal perk builds', () => {
  it('every build fits the cumulative perk points of its level', () => {
    for (const [levelKey, perkIds] of Object.entries(LEGAL_PERK_BUILDS)) {
      const level = Number(levelKey);
      const row = gameData.levelTable.levels.find((r) => r.level === level);
      expect(row, `level ${level}`).toBeDefined();
      expect(perkIds.length, `level ${level}`).toBeLessThanOrEqual(row!.perkPoints);
    }
  });

  it('every pick satisfies level, stat and previous-perk requirements', () => {
    for (const [levelKey, perkIds] of Object.entries(LEGAL_PERK_BUILDS)) {
      const level = Number(levelKey);
      const row = gameData.levelTable.levels.find((r) => r.level === level)!;
      perkIds.forEach((id, index) => {
        const perk = PERK_BY_ID.get(id);
        expect(perk, `level ${level}: unknown perk ${id}`).toBeDefined();
        expect(perk!.requirements.level, `${id}.level`).toBeLessThanOrEqual(level);
        for (const stat of STAT_KEYS) {
          const need = perk!.requirements[stat];
          if (need !== undefined) {
            expect(row[stat], `${id}.${stat} at level ${level}`).toBeGreaterThanOrEqual(need);
          }
        }
        for (const previous of perk!.requirements.previousPerks) {
          expect(perkIds.slice(0, index), `${id} needs ${previous}`).toContain(previous);
        }
      });
    }
  });

  it('the legacy five-perk reference build is legal from level 6', () => {
    const row = gameData.levelTable.levels.find((r) => r.level === 6)!;
    expect(PERK_BUILD.length).toBeLessThanOrEqual(row.perkPoints);
    for (const id of PERK_BUILD) {
      expect(PERK_BY_ID.get(id)!.requirements.level).toBeLessThanOrEqual(6);
    }
  });
});

describe('makeFighter', () => {
  it('level 6 uses the level table stats, HP/AP and perk points', () => {
    const row = gameData.levelTable.levels.find((r) => r.level === 6)!;
    const db = openDb(':memory:');
    const fighter = makeFighter(db, 6);
    db.close();

    expect(fighter.level).toBe(row.level);
    expect(fighter.str).toBe(row.str);
    expect(fighter.agi).toBe(row.agi);
    expect(fighter.end).toBe(row.end);
    expect(fighter.hp_max).toBe(row.hpMax);
    expect(fighter.ap_max).toBe(row.apMax);
    expect(fighter.perk_points).toBe(row.perkPoints);
  });

  it('perks are applied on top of the level base without double-counting HP', () => {
    const row = gameData.levelTable.levels.find((r) => r.level === 6)!;
    const db = openDb(':memory:');
    const fighter = makeFighter(db, 6);
    const applied = applyPerkBuild(db, fighter, LEGAL_PERK_BUILDS[6]);
    db.close();

    expect(applied.bonuses.maxHpFlat).toBe(10);
    expect(applied.bonuses.apFlat).toBe(3);
    expect(applied.fighter.hp_max).toBe(row.hpMax + 10);
    expect(applied.fighter.ap_max).toBe(row.apMax + 3);
  });
});

describe('simulateDungeon', () => {
  it('runs every room of a real dungeon and returns per-run counters', () => {
    const dungeon = gameData.dungeons.dungeons.find((d) => d.id === 'institute_9_lab');
    expect(dungeon).toBeDefined();
    const db = openDb(':memory:');
    const fighter = makeFighter(db, 5);
    const applied = applyPerkBuild(db, fighter, LEGAL_PERK_BUILDS[5]);
    const result = simulateDungeon(db, applied.fighter, dungeon!, 1, applied.bonuses);
    db.close();

    expect(result.rooms).toHaveLength(1);
    expect(result.rounds).toHaveLength(1);
    expect(result.rooms[0]).toBeGreaterThanOrEqual(0);
    expect(result.rooms[0]).toBeLessThanOrEqual(dungeon!.rooms.length);
    expect(result.rounds[0]).toBeGreaterThan(0);
  });
});
