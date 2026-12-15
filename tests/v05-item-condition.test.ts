// v0.5: per-instance condition, repair and upgrades.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import {
  conditionRatio,
  effectiveWeapon,
  isCriticalCondition,
  repairCost,
  repairedMaxDurability,
  upgradeCost,
  weaponAccuracyBonus,
  type ItemCondition,
} from '../server/game/items/condition';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
const cfg = gameData.battleConfig.itemCondition;
const ak = gameData.items.items.find((i) => i.id === 'ak74');
if (!ak || ak.type !== 'weapon') throw new Error('ak74 missing');

function condition(current: number, max = ak!.durability): ItemCondition {
  return { current, max, base: 100, accuracy: 0, magazine: 0, range: 0, damage: 0 };
}

describe('v0.5 item condition', () => {
  it('full condition changes nothing', () => {
    const effective = effectiveWeapon(ak, condition(100), cfg);
    expect(effective.damage).toEqual(ak.damage);
    expect(effective.spread).toBe(ak.spread);
    expect(effective.range).toBe(ak.range);
  });

  it('critical condition lowers damage, spread and range', () => {
    const effective = effectiveWeapon(ak, condition(10), cfg);
    expect(isCriticalCondition(condition(10), cfg)).toBe(true);
    expect(effective.damage.max).toBeLessThan(ak.damage.max);
    expect(effective.spread).toBeLessThan(ak.spread);
    expect(effective.range).toBe(ak.range - cfg.criticalRangePenalty);
  });

  it('upgrades add magazine, range and accuracy', () => {
    const upgraded: ItemCondition = {
      ...condition(100),
      accuracy: 3,
      magazine: 2,
      range: 2,
    };
    const effective = effectiveWeapon(ak, upgraded, cfg);
    expect(effective.charges).toBe((ak.charges ?? 0) + 2);
    expect(effective.range).toBe(ak.range + 2);
    expect(upgraded.accuracy).toBe(3);
    expect(weaponAccuracyBonus(upgraded, cfg)).toBe(3 * cfg.upgrades.accuracyPerLevel);
  });

  it('ten repairs leave the permanent maximum at the critical floor', () => {
    let current: ItemCondition = condition(0);
    for (let i = 0; i < 10; i++) {
      const nextMax = repairedMaxDurability(ak, current, cfg);
      current = { ...current, current: nextMax, max: nextMax };
    }
    expect(current.max).toBe(Math.round(ak.durability * cfg.repairFloorRatio));
    expect(conditionRatio(current)).toBeLessThan(cfg.criticalRatio);
  });

  it('repair and upgrade costs grow with damage and level', () => {
    expect(repairCost(ak, condition(0), cfg)).toBeGreaterThan(
      repairCost(ak, condition(90), cfg),
    );
    expect(upgradeCost(ak, 2)).toBeGreaterThan(upgradeCost(ak, 0));
  });
});
