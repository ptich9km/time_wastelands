// v1.05: every high-level mob has telegraphed abilities and bosses get phases.

import path from 'node:path';
import { describe, expect, it, beforeAll } from 'vitest';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(ROOT);
const mobs = gameData.mobs.mobs;
let dicts: ReturnType<typeof loadI18n>;

beforeAll(() => {
  dicts = loadI18n(ROOT);
  setI18n(dicts);
});

describe('v1.05 high-level mob abilities', () => {
  it('gives every level 9+ mob at least one telegraphed ability', () => {
    const high = mobs.filter((mob) => mob.level >= 9);
    expect(high.length).toBeGreaterThan(20);
    for (const mob of high) {
      expect(mob.abilities.length, mob.id).toBeGreaterThan(0);
      for (const ability of mob.abilities) {
        expect(ability.telegraph, `${mob.id}.${ability.id}`).toBe(true);
        expect(ability.apCost, `${mob.id}.${ability.id}`).toBeGreaterThan(0);
      }
    }
  });

  it('gives every boss candidate a phase ability', () => {
    const bosses = mobs.filter((mob) => mob.level >= 9 && mob.tags.includes('boss_candidate'));
    expect(bosses.length).toBeGreaterThan(0);
    for (const boss of bosses) {
      expect(
        boss.abilities.some((ability) => ability.phase > 0),
        boss.id,
      ).toBe(true);
    }
  });

  it('keeps mob ability ids unique inside each mob', () => {
    for (const mob of mobs) {
      const ids = mob.abilities.map((ability) => ability.id);
      expect(new Set(ids).size, mob.id).toBe(ids.length);
    }
  });

  it('localises every mob ability in RU and EN', () => {
    for (const mob of mobs) {
      for (const ability of mob.abilities) {
        for (const lang of ['ru', 'en'] as const) {
          expect(dicts[lang][ability.nameKey as keyof typeof dicts.ru], `${lang}:${ability.nameKey}`).toBeTruthy();
          if (ability.descriptionKey) {
            expect(dicts[lang][ability.descriptionKey as keyof typeof dicts.ru], `${lang}:${ability.descriptionKey}`).toBeTruthy();
          }
        }
      }
    }
  });
});
