// v1.75: every word-bank picture key must have a dedicated inline SVG drawing.
// The client falls back to a neutral gift box for unknown keys, so a typo in
// the bank would silently show the wrong picture to a solving kid.

import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { WORD_BANK, CONNECT_EXTRA_WORDS } from '../server/game/parental-control/words';
import {
  PICTURES,
  hasDedicatedPicture,
  hasPaintedPicture,
  paintedPictureUrl,
  pictureHtml,
} from '../client/js/screens/parental-control/pictures.js';

const WORDS_DIR = new URL('../client/assets/parental/words/', import.meta.url).pathname;

describe('v1.75 word bank pictures', () => {
  it('has a dedicated drawing for every bank word', () => {
    for (const entry of [...WORD_BANK, ...CONNECT_EXTRA_WORDS]) {
      expect(hasDedicatedPicture(entry.pictureKey), `${entry.word} → ${entry.pictureKey}`).toBe(true);
      expect(PICTURES[entry.pictureKey]).toContain('<');
    }
  });

  it('never falls back to the gift box in the word pool', () => {
    const keys = new Set(Object.keys(PICTURES));
    expect(keys.has('gift')).toBe(true);
    for (const entry of WORD_BANK) {
      expect(entry.pictureKey === 'gift', `${entry.word} uses the fallback key`).toBe(false);
    }
  });
});

describe('v1.75 painted picture sprites', () => {
  it('ships a 96x96 PNG for every painted picture key and only those', () => {
    const files = new Set(readdirSync(WORDS_DIR));
    expect(files.size).toBeGreaterThanOrEqual(48);
    for (const entry of [...WORD_BANK, ...CONNECT_EXTRA_WORDS]) {
      const painted = hasPaintedPicture(entry.pictureKey);
      expect(files.has(`${entry.pictureKey}.png`), `${entry.pictureKey} file/paint mismatch`).toBe(painted);
    }
    for (const file of files) {
      const png = readFileSync(`${WORDS_DIR}${file}`);
      // PNG signature + IHDR width/height at the fixed offsets.
      expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      expect(png.readUInt32BE(16)).toBe(96);
      expect(png.readUInt32BE(20)).toBe(96);
    }
  });

  it('renders the painted sprite when available and SVG otherwise', () => {
    expect(pictureHtml('ball')).toContain('/assets/parental/words/ball.png');
    expect(pictureHtml('ball')).toContain('pc-picture-img');
    expect(hasPaintedPicture('gift')).toBe(false);
    expect(existsSync(`${WORDS_DIR}gift.png`)).toBe(false);
    expect(pictureHtml('gift')).toContain('<svg');
  });

  it('keeps sprite URLs stable', () => {
    expect(paintedPictureUrl('watermelon')).toBe('/assets/parental/words/watermelon.png');
  });
});

