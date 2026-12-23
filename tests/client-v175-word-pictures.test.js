// v1.75: every word-bank picture key must have a dedicated inline SVG drawing.
// The client falls back to a neutral gift box for unknown keys, so a typo in
// the bank would silently show the wrong picture to a solving kid.

import { describe, expect, it } from 'vitest';
import { WORD_BANK, CONNECT_EXTRA_WORDS } from '../server/game/parental-control/words';
import { PICTURES, hasDedicatedPicture } from '../client/js/screens/parental-control/pictures.js';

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
