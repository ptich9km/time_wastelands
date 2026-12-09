// v0.29: every profession has real 32x32 PNG art, no emoji-only rows.
// The textile atlas (art_extraction/30-textile-profession-icons.md) closed the
// last three professions and replaced the procedural thread/rope placeholders.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROFESSION_ICON_IMAGES, PROFESSION_ICONS } from '../client/js/profession-icons.js';

const PROFESSION_IDS = [
  'stalker',
  'engineer',
  'trader',
  'medic',
  'mercenary',
  'scavenger',
  'psionik',
];

const clientFile = (url) => path.resolve(url.replace(/^\//, 'client/'));

/** Read the IHDR width/height of a PNG without decoding it. */
function pngSize(png) {
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe('profession icons', () => {
  it('ships a PNG for every profession', () => {
    expect(Object.keys(PROFESSION_ICON_IMAGES).sort()).toEqual([...PROFESSION_IDS].sort());
    for (const id of PROFESSION_IDS) {
      const url = PROFESSION_ICON_IMAGES[id];
      expect(url, id).toBe(`/assets/icons/professions/${id}.png`);
      const file = clientFile(url);
      expect(fs.existsSync(file), `${id} png`).toBe(true);
      const png = fs.readFileSync(file);
      expect(png.subarray(1, 4).toString()).toBe('PNG');
      expect(pngSize(png), id).toEqual([32, 32]);
    }
  });

  it('keeps an emoji fallback for every profession', () => {
    for (const id of PROFESSION_IDS) {
      expect(PROFESSION_ICONS[id], id).toBeTruthy();
    }
  });

  it('points thread and rope at the cut textile icons', () => {
    const items = JSON.parse(
      fs.readFileSync(path.resolve('data/items.json'), 'utf8'),
    ).items;
    for (const id of ['thread', 'rope']) {
      const item = items.find((entry) => entry.id === id);
      expect(item, id).toBeTruthy();
      const file = clientFile(item.iconImage);
      expect(fs.existsSync(file), `${id} png`).toBe(true);
      // v0.39: re-cut from the same textile sheet at the 96 px gear canvas.
      expect(pngSize(fs.readFileSync(file)), id).toEqual([96, 96]);
    }
  });
});
