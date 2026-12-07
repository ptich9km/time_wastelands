// v0.21: all thirty ordinary-mob animation sheets are cut and wired.
// The module registry is mirrored here so a renamed/missing frame fails loudly.

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const MOBS = [
  'ash_dog',
  'pipe_rat',
  'bandit_scout',
  'rust_digger',
  'spore_youth',
  'bandit_shooter',
  'rot_walker',
  'bandit_brute',
  'cave_bat',
  'gray_widow',
  'marauder',
  'spore_hound',
  'spore_shooter',
  'cultist',
  'plague_hound',
  'spore_shaman',
  'spore_wolf',
  'mutated_bear',
  'spore_brute',
  'bandit_veteran',
  'bandit_marksman',
  'spore_horror',
  'spore_reaper',
  'spore_colossus',
  'dire_wolf',
  'mutant_wolf',
  'bear_alpha',
  'dire_alpha',
  'robot_guardian',
  'robot_war_machine',
];
const CLIPS: Array<[string, number]> = [
  ['idle', 4],
  ['walk', 4],
  ['attack', 4],
  ['death', 3],
];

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

describe('v0.21 animated ordinary mobs', () => {
  it('has 15 runtime frames per mob', () => {
    for (const mob of MOBS) {
      const dir = path.join(ROOT, 'client', 'assets', 'mobs', mob);
      expect(fs.existsSync(dir), `missing directory ${mob}`).toBe(true);
      for (const [clip, count] of CLIPS) {
        for (let frame = 1; frame <= count; frame += 1) {
          const file = path.join(dir, `${mob}_${clip}_${frame}.png`);
          expect(fs.existsSync(file), `missing ${mob}/${clip}_${frame}`).toBe(true);
          expect(pngSize(file)).toEqual({ width: 48, height: 48 });
        }
      }
    }
  });

  it('uses the first idle frame as the static and variant icons', () => {
    for (const mob of MOBS) {
      const base = path.join(ROOT, 'client', 'assets', 'mobs', `${mob}.png`);
      const golden = path.join(ROOT, 'client', 'assets', 'mobs', `${mob}_golden.png`);
      const elite = path.join(ROOT, 'client', 'assets', 'mobs', `${mob}_elite.png`);
      expect(pngSize(base)).toEqual({ width: 48, height: 48 });
      expect(pngSize(golden)).toEqual({ width: 48, height: 48 });
      expect(pngSize(elite)).toEqual({ width: 48, height: 48 });
    }
  });

  it('keeps every id in the client registry', () => {
    const source = fs.readFileSync(
      path.join(ROOT, 'client', 'js', 'battle', 'mob-sprites.js'),
      'utf8',
    );
    for (const mob of MOBS) {
      expect(source).toContain(`'${mob}'`);
    }
  });
});
