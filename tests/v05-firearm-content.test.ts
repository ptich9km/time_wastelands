// v0.5 firearms: the 36 USSR/RF guns get cut icons and a combat profile
// anchored to the clone's AK-47 and PPSh-41.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import type { WeaponItem } from '../server/schemas/items';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

const FIREARMS = [
  'nagant_1895', 'tt_pistol', 'pm_pistol', 'aps_pistol', 'psm_pistol', 'gsh18',
  'pya', 'lebedev_pl15', 'ppsh41', 'pps43', 'bizon', 'pp2000', 'sr2m',
  'ak47', 'akm', 'ak74', 'aks74u', 'sks', 'svt40', 'an94', 'aek971', 'ak12',
  'a545', 'mosin', 'svd', 'svds', 'vss', 'osv96', 'rpk', 'pkm', 'pecheneg',
  'kord', 'nsv', 'toz34', 'saiga12', 'vepr12',
];

function item(id: string) {
  const found = gameData.items.items.find((i) => i.id === id);
  if (!found) throw new Error(`item ${id} not found`);
  return found;
}

function weapon(id: string): WeaponItem {
  const found = item(id);
  if (found.type !== 'weapon') throw new Error(`item ${id} is not a weapon`);
  return found;
}

describe('v0.5 firearms content', () => {
  it('ships a 96x96 icon for every firearm and points iconImage at it', () => {
    for (const id of FIREARMS) {
      const firearm = item(id);
      expect(firearm.iconImage, id).toBe(`/assets/icons/equipment/${id}.png`);
      const file = path.resolve('client', firearm.iconImage!.replace(/^\//, ''));
      expect(fs.existsSync(file), file).toBe(true);
      const png = fs.readFileSync(file);
      expect(png.subarray(1, 4).toString(), id).toBe('PNG');
      expect(png.readUInt32BE(16), id).toBe(96);
      expect(png.readUInt32BE(20), id).toBe(96);
    }
  });

  it('keeps the two balance anchors from the clone unchanged', () => {
    const ak = weapon('ak47');
    const ppsh = weapon('ppsh41');
    expect(ak.damage).toEqual({ min: 11, max: 18 });
    expect(ak.burst).toBe(2);
    expect(ak.range).toBe(6);
    expect(ak.pen).toBe(25);
    expect(ppsh.damage).toEqual({ min: 7, max: 12 });
    expect(ppsh.burst).toBe(4);
    expect(ppsh.range).toBe(4);
    expect(ppsh.pen).toBe(14);
  });

  it('tags the whole Soviet set with the faction id and real-market anchors', () => {
    for (const id of FIREARMS) {
      expect(weapon(id).tags, id).toContain('faction:soviet');
    }
    expect(weapon('ak47').price).toBe(1100);
    expect(weapon('ppsh41').price).toBe(2500);
    expect(weapon('mosin').price).toBe(450);
    expect(weapon('svd').price).toBe(3800);
  });

  it('keeps every firearm inside the engine contract', () => {
    const apCost = { light: 8, medium: 10, heavy: 15, sniper: 18, melee: 8, flare: 6, energy: 9 };
    for (const id of FIREARMS) {
      const firearm = weapon(id);
      expect(firearm.damage.min, id).toBeGreaterThan(0);
      expect(firearm.damage.max, id).toBeGreaterThan(firearm.damage.min);
      expect(firearm.range, id).toBeGreaterThanOrEqual(2);
      expect(firearm.range, id).toBeLessThanOrEqual(12);
      expect(firearm.burst ?? 1, id).toBeGreaterThanOrEqual(1);
      expect(firearm.burst ?? 1, id).toBeLessThanOrEqual(5);
      expect(firearm.charges, id).toBeGreaterThan(0);
      expect(firearm.apCost, id).toBe(apCost[firearm.weaponCategory]);
      expect(firearm.sniper, id).toBe(firearm.weaponCategory === 'sniper');
    }
  });

  it('has RU and EN name/description keys for every firearm', () => {
    for (const lang of ['ru', 'en'] as const) {
      const dict = gameData.i18n[lang];
      for (const id of FIREARMS) {
        const firearm = item(id);
        expect(dict[firearm.nameKey], `${lang}:${firearm.nameKey}`).toBeTruthy();
        expect(dict[firearm.descriptionKey], `${lang}:${firearm.descriptionKey}`).toBeTruthy();
      }
    }
  });
});
