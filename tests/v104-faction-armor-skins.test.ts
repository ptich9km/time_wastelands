// v1.04: Qwen animation atlases for the five new mobs and faction armor skins.

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { runWithCharacter } from '../server/db/context';
import { buildBattleState } from '../server/game/battle/start';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT, 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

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

describe('v1.04 Qwen mob animations for the five new monsters', () => {
  const NEW_MOBS = ['cinder_dog', 'steel_ripper', 'spore_stalker', 'rust_titan', 'plague_wraith'];
  const CLIPS: Array<[string, number]> = [
    ['idle', 4],
    ['walk', 4],
    ['attack', 4],
    ['death', 3],
  ];

  it('ships 15 48x48 frames per new mob', () => {
    for (const mob of NEW_MOBS) {
      for (const [clip, count] of CLIPS) {
        for (let frame = 1; frame <= count; frame += 1) {
          const file = path.join(ROOT, 'client', 'assets', 'mobs', mob, `${mob}_${clip}_${frame}.png`);
          expect(fs.existsSync(file), file).toBe(true);
          expect(pngSize(file), file).toEqual({ width: 48, height: 48 });
        }
      }
      expect(pngSize(path.join(ROOT, 'client', 'assets', 'mobs', `${mob}.png`))).toEqual({
        width: 48,
        height: 48,
      });
    }
  });

  it('keeps their Qwen originals in import/', () => {
    for (const mob of NEW_MOBS) {
      const file = path.join(ROOT, 'import', `atlas_mob_${mob}.png`);
      if (!fs.existsSync(file)) continue;
      expect(pngSize(file), file).toEqual({ width: 2048, height: 2048 });
    }
  });
});

describe('v1.04 faction armor animation atlases', () => {
  const FACTIONS = ['soviet', 'usa', 'europe', 'china'];
  const TIERS = ['light', 'medium', 'heavy'];
  // v1.04 bundle: 5 columns x 6 rows (30 frames), 5 frames per clip.
  const CLIP_FILES = [
    'player_idle',
    'player_walk',
    'player_shoot',
    'player_shoot_crouch',
    'player_melee',
    'player_death',
  ];

  it('ships 30 128x128 frames (5x6) for every faction x class skin', () => {
    for (const faction of FACTIONS) {
      for (const tier of TIERS) {
        const dir = path.join(ROOT, 'client', 'assets', `player_${faction}_${tier}`);
        expect(fs.existsSync(dir), dir).toBe(true);
        for (const clip of CLIP_FILES) {
          for (let frame = 1; frame <= 5; frame += 1) {
            const file = path.join(dir, `${clip}_${frame}.png`);
            expect(fs.existsSync(file), file).toBe(true);
            expect(pngSize(file), file).toEqual({ width: 128, height: 128 });
          }
        }
        for (let frame = 1; frame <= 5; frame += 1) {
          const crouch = path.join(dir, `player_crouch_${frame}.png`);
          expect(fs.existsSync(crouch), crouch).toBe(true);
        }
      }
    }
  });
});

describe('v1.04 faction skins belong to patrols, not the player', () => {
  it('does not copy characters.faction_id onto the player participant', () => {
    const db = openDb(':memory:');
    const character = createCharacter(db, {
      name: 'Фракционер',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
      newGame: true,
    });
    db.prepare('UPDATE characters SET faction_id = ? WHERE id = ?').run('soviet', character.id);
    const updated = { ...character, faction_id: 'soviet' };
    const mob = gameData.mobs.mobs.find((entry) => entry.id === 'pipe_rat')!;
    const state = runWithCharacter(character.id, () =>
      buildBattleState(
        db,
        gameData.world,
        updated,
        [mob],
        'ru',
        gameData.items.items,
        [],
        gameData.battleConfig,
      ),
    );
    const player = state.participants.find((p) => p.kind === 'player')!;
    expect(player.factionId).toBeUndefined();
    db.close();
  });

  it('gives faction patrol mobs their faction and armor class skin', async () => {
    const { buildMobParticipant } = await import('../server/game/battle/start');
    const { getPatrolMob } = await import('../server/game/entities/faction');
    const light = buildMobParticipant(getPatrolMob('soviet_patrol')!, 'mob_1', { q: 1, r: 1 });
    expect(light.isHuman).toBe(true);
    expect(light.factionId).toBe('soviet');
    expect(light.armorClass).toBe('light');
    const heavy = buildMobParticipant(getPatrolMob('china_patrol', 14)!, 'mob_2', { q: 1, r: 1 });
    expect(heavy.factionId).toBe('china');
    expect(heavy.armorClass).toBe('heavy');
  });
});
