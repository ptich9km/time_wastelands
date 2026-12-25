// v0.5: per-instance condition, repair and upgrades.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import {
  conditionRatio,
  effectiveWeapon,
  isCriticalCondition,
  plateResourceCost,
  repairCost,
  repairResourceCost,
  repairedMaxDurability,
  upgradeCost,
  upgradeResourceCost,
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

  // v1.86: services consume the materials of the item's own gate, and heavy
  // wear costs more than a top-up.
  it('repairs and upgrades demand the materials of the item gate', () => {
    const items = gameData.items.items;
    const pm = items.find((i) => i.id === 'pm_pistol'); // gate 3
    const sks = items.find((i) => i.id === 'sks'); // gate 7
    const vest = items.find((i) => i.id === 'fox_vest'); // gate 2, torso armor
    expect(pm && sks && vest).toBeTruthy();

    const bandOne = cfg.materialBands[0];
    const bandTwo = cfg.materialBands[1];
    const bandThree = cfg.materialBands[2];
    expect(cfg.materialBands.map((band) => band.minLevel)).toEqual([1, 7, 15]);

    // A lightly worn gate-3 pistol: exactly the band list, no multiplier.
    expect(repairResourceCost(pm!, { current: 78, max: 80 }, cfg)).toEqual(bandOne.repairWeapon);
    // ak74 is gate 16 → the third band.
    expect(repairResourceCost(ak, { current: 86, max: 90 }, cfg)).toEqual(bandThree.repairWeapon);

    // Wear multiplier: 90 missing at divisor 30 → three base sets.
    expect(repairResourceCost(ak, { current: 0, max: 90 }, cfg)).toEqual(
      bandThree.repairWeapon.map((entry) => ({ ...entry, qty: entry.qty * 3 })),
    );

    // Armor is sewn: the armor list, not the weapon list.
    expect(repairResourceCost(vest!, { current: 90, max: 104 }, cfg)).toEqual(bandOne.repairArmor);
    expect(repairResourceCost(vest!, { current: 50, max: 104 }, cfg)).toEqual(
      bandOne.repairArmor.map((entry) => ({ ...entry, qty: entry.qty * 2 })),
    );

    // Upgrades and plates take the gate materials too.
    expect(upgradeResourceCost(sks!, cfg)).toEqual(bandTwo.upgradeSlot);
    expect(plateResourceCost(ak, cfg)).toEqual(bandThree.plate);
  });
});
