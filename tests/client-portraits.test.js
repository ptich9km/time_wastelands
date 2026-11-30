// v0.4: the client picker, the server validator and the cut sprites must agree.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FEMALE_PORTRAITS as CLIENT_FEMALE,
  MALE_PORTRAITS as CLIENT_MALE,
  portraitImage,
} from '../client/js/portraits.js';
import {
  FEMALE_PORTRAITS as SERVER_FEMALE,
  MALE_PORTRAITS as SERVER_MALE,
  PORTRAIT_IDS,
} from '../server/game/entities/character.ts';

describe('character portraits', () => {
  it('uses the same eight ids on the client and the server', () => {
    expect([...CLIENT_FEMALE]).toEqual([...SERVER_FEMALE]);
    expect([...CLIENT_MALE]).toEqual([...SERVER_MALE]);
    expect([...CLIENT_FEMALE, ...CLIENT_MALE]).toEqual([...PORTRAIT_IDS]);
  });

  it('ships a 128x128 sprite for every id', () => {
    for (const id of PORTRAIT_IDS) {
      const file = path.resolve(portraitImage(id).replace(/^\//, 'client/'));
      expect(fs.existsSync(file), id).toBe(true);
      const png = fs.readFileSync(file);
      expect(png.subarray(1, 4).toString()).toBe('PNG');
      expect(png.readUInt32BE(16)).toBe(128);
      expect(png.readUInt32BE(20)).toBe(128);
    }
  });

  it('names all portraits in both dictionaries', () => {
    const read = (lang) =>
      JSON.parse(fs.readFileSync(path.resolve(`data/i18n/${lang}.json`), 'utf8'));
    const ru = read('ru');
    const en = read('en');
    for (const id of PORTRAIT_IDS) {
      const key = `ui.portrait.${id}`;
      expect(ru[key], `${key} in ru.json`).toBeTruthy();
      expect(en[key], `${key} in en.json`).toBeTruthy();
    }
  });
});
