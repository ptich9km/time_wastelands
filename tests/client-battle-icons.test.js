// v0.53: battle HUD icons and aim cursors (art_extraction/43).
//
// The weapons overlay and the character card load them by URL from CSS, so a
// missing or mis-sized file silently shows an empty box. Pin the contract here:
// 32x32 RGBA PNGs under client/assets/icons/ui and client/assets/cursors.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');

/** Reads width/height from the PNG IHDR chunk without an image library. */
function pngSize(file) {
  const head = Buffer.alloc(24);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, head, 0, 24, 0);
  } finally {
    fs.closeSync(fd);
  }
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

const HUD_ICONS = [
  'damage',
  'range',
  'penetration',
  'ap',
  'magazine',
  'reserve_ammo',
  'caliber',
  'leave_battle',
  'sound_on',
  'sound_off',
  'skip_turn',
  'stance',
];

const CURSORS = ['neutral', 'head', 'torso', 'arms', 'legs', 'blocked'];

describe('v0.53 battle HUD art', () => {
  it('ships every weapon and action icon at 32x32', () => {
    for (const name of HUD_ICONS) {
      const file = path.join(ROOT, 'client', 'assets', 'icons', 'ui', `${name}.png`);
      expect(fs.existsSync(file), name).toBe(true);
      expect(pngSize(file), name).toEqual({ width: 32, height: 32 });
    }
  });

  it('ships every aim cursor at 32x32', () => {
    for (const name of CURSORS) {
      const file = path.join(ROOT, 'client', 'assets', 'cursors', `aim_${name}.png`);
      expect(fs.existsSync(file), name).toBe(true);
      expect(pngSize(file), name).toEqual({ width: 32, height: 32 });
    }
  });

  it('wires the cursors and the overlay icons in the stylesheet', () => {
    const css = fs.readFileSync(path.join(ROOT, 'client', 'css', 'style.css'), 'utf8');
    for (const zone of ['head', 'torso', 'arms', 'legs']) {
      expect(css, zone).toContain(`/assets/cursors/aim_${zone}.png`);
    }
    for (const name of ['damage', 'range', 'penetration', 'ap', 'magazine']) {
      expect(css, name).toContain(`/assets/icons/ui/${name}.png`);
    }
  });
});
