// v0.5: the US/Europe/China arsenals use the same spec-11 model as the Soviet
// set; these anchors pin the hand-checked points and the engine contract.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import type { WeaponItem } from '../server/schemas/items';

const gameData = loadGameData(path.resolve(__dirname, '..', 'data'));

function weapon(id: string): WeaponItem {
  const item = gameData.items.items.find((entry) => entry.id === id);
  if (!item || item.type !== 'weapon') throw new Error(`not a weapon: ${id}`);
  return item;
}

describe('v0.5 non-Soviet weapon balance', () => {
  it('fixes the obvious template errors', () => {
    const m1911 = weapon('m1911a1');
    expect(m1911.damage).toEqual({ min: 10, max: 14 });
    expect(m1911.burst).toBe(1);
    expect(m1911.charges).toBe(7);
    expect(m1911.pen).toBe(14);

    const m9 = weapon('m9');
    expect(m9.charges).toBe(15);
    expect(m9.damage).toEqual({ min: 11, max: 16 });
    expect(m9.burst).toBe(1);

    expect(weapon('hi_power').charges).toBe(13);
    expect(weapon('hi_power').burst).toBe(1);
    expect(weapon('m45a1').burst).toBe(1);
  });

  it('uses real rate-of-fire for burst and real magazines', () => {
    expect(weapon('thompson').burst).toBe(3);
    expect(weapon('m3_grease').burst).toBe(2);
    expect(weapon('p90').burst).toBe(4);
    expect(weapon('p90').charges).toBe(50);
    expect(weapon('m16a1').burst).toBe(3);
    expect(weapon('m16a4').charges).toBe(30);
    expect(weapon('m82a1').burst).toBe(1);
    expect(weapon('m82a1').charges).toBe(10);
  });

  it('keeps the heavy/sniper anchors inside the spec corridors', () => {
    expect(weapon('m82a1').damage).toEqual({ min: 34, max: 56 });
    expect(weapon('m82a1').range).toBe(12);
    expect(weapon('m82a1').pen).toBe(68);
    expect(weapon('m82a1').ammoType).toBe('heavy');

    expect(weapon('qbu10').damage).toEqual({ min: 34, max: 56 });
    expect(weapon('qbu10').ammoType).toBe('heavy');
    expect(weapon('awm').damage).toEqual({ min: 21, max: 36 });
    expect(weapon('type56_1').burst).toBe(2);
    expect(weapon('type56').burst).toBe(1);
  });

  it('keeps every faction firearm inside the engine contract', () => {
    const apCost = { light: 8, medium: 10, heavy: 15, sniper: 18, melee: 8, flare: 6, energy: 9 };
    for (const faction of ['soviet', 'usa', 'europe', 'china']) {
      const weapons = gameData.items.items.filter(
        (item) => item.type === 'weapon' && item.tags.includes(`faction:${faction}`),
      );
      expect(weapons, faction).toHaveLength(44);
      for (const item of weapons) {
        if (item.type !== 'weapon') continue;
        expect(item.damage.min, item.id).toBeGreaterThan(0);
        expect(item.damage.max, item.id).toBeGreaterThan(item.damage.min);
        expect(item.range, item.id).toBeGreaterThanOrEqual(2);
        expect(item.range, item.id).toBeLessThanOrEqual(12);
        expect(item.burst ?? 1, item.id).toBeGreaterThanOrEqual(1);
        expect(item.burst ?? 1, item.id).toBeLessThanOrEqual(5);
        expect(item.charges, item.id).toBeGreaterThan(0);
        expect(item.apCost, item.id).toBe(apCost[item.weaponCategory]);
        expect(item.sniper, item.id).toBe(item.weaponCategory === 'sniper');
      }
    }
  });
});
