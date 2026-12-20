// v0.3: combat_stim content and wiring — item shape, shop availability and
// both dictionaries. Battle behavior lives in engine tests.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

const stim = gameData.items.items.find((item) => item.id === 'combat_stim');
const zarya = gameData.shops.shops.find((shop) => shop.id === 'zarya_shop')!;

describe('combat_stim data', () => {
  it('is a cheap consumable with a 3-round AP buff', () => {
    expect(stim).toBeDefined();
    expect(stim!.type).toBe('consumable');
    expect(stim!.price).toBeLessThanOrEqual(50);
    if (stim!.type !== 'consumable') throw new Error('fixture');
    expect(stim!.effect.buff).toEqual({ apBonus: 6 });
    expect(stim!.effect.durationRounds).toBe(3);
    expect(stim!.effect.cure).toEqual([]);
  });

  it('is sold at the enlistment office supply store', () => {
    expect(
      (gameData.missionStore?.offers ?? []).some((offer) => offer.itemId === 'combat_stim'),
    ).toBe(true);
    expect(zarya.stock.some((entry) => entry.itemId === 'combat_stim')).toBe(false);
  });

  it('has RU and EN name/description keys', () => {
    for (const lang of ['ru', 'en'] as const) {
      const dict = gameData.i18n[lang];
      expect(dict[stim!.nameKey], `${lang}:${stim!.nameKey}`).toBeTruthy();
      expect(dict[stim!.descriptionKey], `${lang}:${stim!.descriptionKey}`).toBeTruthy();
      expect(dict['battle.log.buff'], `${lang}:battle.log.buff`).toBeTruthy();
    }
  });
});
