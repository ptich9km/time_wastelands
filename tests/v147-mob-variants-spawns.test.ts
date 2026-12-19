// v1.47: every mob has golden/elite art and a spawn table entry, golden and
// elite variants double both HP and damage, and expedition variants apply real
// stats (including mobs without a per-mob elite block).

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { buildBattleState } from '../server/game/battle/start';
import { loadI18n, setI18n } from '../server/i18n';
import { loadGameData } from '../server/schemas/loader';
import { spawnConfigGolden } from '../server/schemas/battle_config';
import { applyElite, applyGolden } from '../server/game/world/spawn';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const GOLDEN = spawnConfigGolden(gameData.battleConfig.spawn);

function pngSize(file: string): { width: number; height: number } {
  const head = Buffer.alloc(24);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, head, 0, 24, 0);
  } finally {
    fs.closeSync(fd);
  }
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

describe('v1.47 mob variant art and spawn coverage', () => {
  it('gives every mob base, golden and elite 48x48 sprites', () => {
    for (const mob of gameData.mobs.mobs) {
      for (const suffix of ['', '_golden', '_elite']) {
        const file = path.join(ROOT, 'client', 'assets', 'mobs', `${mob.id}${suffix}.png`);
        expect(fs.existsSync(file), `${mob.id}${suffix}`).toBe(true);
        expect(pngSize(file), `${mob.id}${suffix}`).toEqual({ width: 48, height: 48 });
      }
    }
  });

  it('places every mob in at least one fitting location spawn table', () => {
    for (const mob of gameData.mobs.mobs) {
      const locations = gameData.world.locations.filter((location) =>
        location.spawnTable.some((row) => row.mobId === mob.id),
      );
      expect(locations.length, `${mob.id} has no spawn table entry`).toBeGreaterThan(0);
      for (const location of locations) {
        expect(mob.level, `${mob.id}@${location.id}`).toBeGreaterThanOrEqual(location.levelRange[0]);
        expect(mob.level, `${mob.id}@${location.id}`).toBeLessThanOrEqual(location.levelRange[1]);
      }
    }
  });

  it('doubles HP and damage for both golden and elite variants of every mob', () => {
    expect(GOLDEN.hpMult).toBe(2);
    expect(GOLDEN.dmgMult).toBe(2);
    for (const mob of gameData.mobs.mobs) {
      const golden = applyGolden(mob, true, GOLDEN);
      expect(golden.hp, `${mob.id} golden hp`).toBe(Math.max(1, Math.round(mob.hp * 2)));
      expect(golden.attack.min, `${mob.id} golden min`).toBe(Math.max(0, Math.floor(mob.attack.min * 2)));
      expect(golden.attack.max, `${mob.id} golden max`).toBe(Math.max(0, Math.floor(mob.attack.max * 2)));

      const elite = applyElite(mob, true);
      expect(elite.hp, `${mob.id} elite hp`).toBe(Math.floor(mob.hp * 2));
      expect(elite.attack.min, `${mob.id} elite min`).toBe(Math.floor(mob.attack.min * 2));
      expect(elite.attack.max, `${mob.id} elite max`).toBe(Math.floor(mob.attack.max * 2));
    }
  });

  it('applies double stats to expedition elite/golden participants without an elite block', () => {
    const rat = gameData.mobs.mobs.find((mob) => mob.id === 'pipe_rat')!;
    expect(rat.elite).toBeUndefined();
    for (const variant of ['elite', 'golden'] as const) {
      const db = openDb(':memory:');
      const character = createCharacter(db, {
        name: 'Variant',
        startLocationId: 'ash_fields',
        items: gameData.items.items,
        newGame: true,
      });
      const state = buildBattleState(
        db,
        gameData.world,
        character,
        [rat],
        'ru',
        gameData.items.items,
        variant === 'elite' ? [true] : [],
        gameData.battleConfig,
        0,
        variant === 'golden' ? [true] : [],
      );
      const mob = state.participants.find((participant) => participant.kind === 'mob')!;
      expect(mob.hpMax, variant).toBe(rat.hp * 2);
      if (variant === 'elite') expect(mob.isElite, variant).toBe(true);
      else expect(mob.isGolden, variant).toBe(true);
      db.close();
    }
  });
});
