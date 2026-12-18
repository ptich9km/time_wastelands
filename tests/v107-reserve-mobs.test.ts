// v1.07: five reserve species from art_extraction/24 section 5 are wired with
// data, spawns, i18n, animated runtime sprites and boss mechanics.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
// @ts-expect-error client JS modules are not part of the server tsconfig
import { MOB_IDS } from '../client/js/battle/mob-sprites.js';
// @ts-expect-error client JS modules are not part of the server tsconfig
import { BOSS_IDS } from '../client/js/battle/boss-sprites.js';

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const gameData = loadGameData(DATA_DIR);
const dicts = loadI18n(DATA_DIR);
setI18n(dicts);

const RESERVE = ['rad_slug', 'tunnel_worm', 'scrap_drone', 'ghoul_stalker', 'hive_matriarch'];
const ORDINARY = ['rad_slug', 'tunnel_worm', 'scrap_drone', 'ghoul_stalker'];

function pngSize(file: string): { width: number; height: number } {
  const head = Buffer.alloc(24);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, head, 0, 24, 0);
  } finally {
    fs.closeSync(fd);
  }
  expect(head.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

describe('v1.07 reserve mob species data', () => {
  it('has all five mobs with localized names and descriptions', () => {
    for (const id of RESERVE) {
      const mob = gameData.mobs.mobs.find((entry) => entry.id === id);
      expect(mob, id).toBeDefined();
      expect(mob?.nameKey).toBe(`mob.${id}.name`);
      expect(mob?.descriptionKey).toBe(`mob.${id}.desc`);
      for (const lang of ['ru', 'en'] as const) {
        expect(dicts[lang][`mob.${id}.name` as keyof typeof dicts.ru], `${lang}:${id}`).toBeTruthy();
        expect(dicts[lang][`mob.${id}.desc` as keyof typeof dicts.ru], `${lang}:${id}`).toBeTruthy();
      }
    }
  });

  it('spawns each species in at least one fitting location', () => {
    for (const id of RESERVE) {
      const mob = gameData.mobs.mobs.find((entry) => entry.id === id)!;
      const locations = gameData.world.locations.filter((loc) =>
        loc.spawnTable.some((row) => row.mobId === id),
      );
      expect(locations.length, id).toBeGreaterThan(0);
      for (const loc of locations) {
        expect(mob.level, `${id}@${loc.id}`).toBeGreaterThanOrEqual(loc.levelRange[0]);
        expect(mob.level, `${id}@${loc.id}`).toBeLessThanOrEqual(loc.levelRange[1]);
      }
    }
  });

  it('hive_matriarch is a real telegraphed phase boss', () => {
    const queen = gameData.mobs.mobs.find((entry) => entry.id === 'hive_matriarch')!;
    expect(queen.tags).toContain('boss_candidate');
    expect(queen.abilities.length).toBeGreaterThan(0);
    expect(queen.abilities.some((ability) => ability.phase > 0)).toBe(true);
    expect(queen.hp).toBeGreaterThan(400);
  });
});

describe('v1.07 reserve mob runtime art', () => {
  it('ships base and golden 48x48 icons for every species', () => {
    for (const id of RESERVE) {
      expect(pngSize(path.join(ROOT, 'client', 'assets', 'mobs', `${id}.png`)), id).toEqual({
        width: 48,
        height: 48,
      });
      expect(pngSize(path.join(ROOT, 'client', 'assets', 'mobs', `${id}_golden.png`)), id).toEqual({
        width: 48,
        height: 48,
      });
    }
  });

  it('wires four ordinary species as animated 4x4 mobs', () => {
    for (const id of ORDINARY) {
      expect(MOB_IDS).toContain(id);
      for (const [clip, count] of [['idle', 4], ['walk', 4], ['attack', 4], ['death', 3]] as const) {
        for (let frame = 1; frame <= count; frame += 1) {
          const file = path.join(ROOT, 'client', 'assets', 'mobs', id, `${id}_${clip}_${frame}.png`);
          expect(fs.existsSync(file), file).toBe(true);
          expect(pngSize(file), file).toEqual({ width: 48, height: 48 });
        }
      }
    }
  });

  it('wires hive_matriarch as a 6x6 192x192 boss', () => {
    expect(BOSS_IDS).toContain('hive_matriarch');
    for (const [clip, count] of [['idle', 6], ['walk', 6], ['attack', 6], ['special', 6], ['phase', 6], ['death', 5]] as const) {
      for (let frame = 1; frame <= count; frame += 1) {
        const file = path.join(
          ROOT,
          'client',
          'assets',
          'bosses',
          'hive_matriarch',
          `hive_matriarch_${clip}_${frame}.png`,
        );
        expect(fs.existsSync(file), file).toBe(true);
        expect(pngSize(file), file).toEqual({ width: 192, height: 192 });
      }
    }
  });

  it('gives scrap_drone the robot laser ability through its robot tag', () => {
    const drone = gameData.mobs.mobs.find((entry) => entry.id === 'scrap_drone')!;
    expect(drone.tags).toContain('robot');
    expect(drone.abilities.some((ability) => ability.kind === 'laser')).toBe(true);
  });
});
