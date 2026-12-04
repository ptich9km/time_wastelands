// v0.8: profession bonuses and the real inventory weight/AP penalty.

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { getProfessionBonuses } from '../server/game/entities/profession';
import {
  carryCapacity,
  loadApPenalty,
} from '../server/game/items/weight';

const gameData = loadGameData(path.resolve(__dirname, '..', 'data'));
const PROFESSIONS = gameData.professions.professions;

describe('v0.8 profession bonuses', () => {
  it('gives psionik a psi-power bonus instead of a carry penalty', () => {
    const bonuses = getProfessionBonuses('psionik', PROFESSIONS);
    expect(bonuses.psiMaxFlat).toBe(6);
    expect(bonuses.psiDamageMult).toBeCloseTo(1.1, 10);
    expect(bonuses.carryCapacityMult).toBe(1);
  });

  it('gives trader +15 HP and stalks dodge instead of a dead travel stat', () => {
    expect(getProfessionBonuses('trader', PROFESSIONS).maxHpFlat).toBe(15);
    const stalker = getProfessionBonuses('stalker', PROFESSIONS);
    expect(stalker.travelSpeedMult).toBe(1);
    expect(stalker.dodgeBonusFlat).toBe(5);
    expect(stalker.hitBonusFlat).toBe(3);
  });

  it('scavenger carry bonus is now part of the real capacity formula', () => {
    expect(getProfessionBonuses('scavenger', PROFESSIONS).carryCapacityMult).toBe(1.2);
    expect(carryCapacity(3, 1.2)).toBe(Math.round((20 + 12) * 1.2));
  });
});

describe('v0.8 weight penalty', () => {
  it('uses kilograms and starts at 32 for STR 3', () => {
    expect(carryCapacity(3)).toBe(32);
    expect(carryCapacity(8)).toBe(52);
  });

  it('applies no penalty up to 50% and grows up to 10 AP', () => {
    expect(loadApPenalty(16, 32)).toBe(0);
    expect(loadApPenalty(20, 32)).toBe(2);
    expect(loadApPenalty(32, 32)).toBe(5);
    expect(loadApPenalty(64, 32)).toBe(10);
  });
});
