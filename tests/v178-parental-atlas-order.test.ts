import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WORD_BANK } from '../server/game/parental-control/words';

// Two more 2048x2048 1:1 sheets (4x4, 15 pictures + 1 watermark cell each)
// cover all 26 SVG-only picture keys at the child's difficulty 1_1 plus the
// four most frequent SVG-only keys from later grades. The sheets themselves
// are ordered in art_extraction/66 and cut by scripts/cut-parental-atlases.py;
// WORD_ART must be extended in the same change as the cut PNGs so pictureHtml
// never points at a missing file.

const EXPECTED_SHEETS: Record<string, string[]> = {
  'pc_words_atlas5_4x4.png': [
    'house', 'cat', 'forest', 'wolf',
    'mushroom', 'bridge', 'window', 'table',
    'chair', 'bread', 'water', 'sea',
    'field', 'river', 'mountain',
  ],
  'pc_words_atlas6_4x4.png': [
    'moon', 'fish', 'snow', 'smoke',
    'fox', 'ice', 'tree', 'owl',
    'key', 'sky', 'nut', 'book',
    'factory', 'school', 'car',
  ],
};

const CUT_SCRIPT = fs.readFileSync('scripts/cut-parental-atlases.py', 'utf8');
const ORDER_DOC = fs.readFileSync('art_extraction/66-parental-atlas5-6-order.md', 'utf8');
const PICTURES_JS = fs.readFileSync('client/js/screens/parental-control/pictures.js', 'utf8');
const WORDS_DIR = 'client/assets/parental/words/';

function cellsFor(sheet: string): Array<string | null> {
  const start = CUT_SCRIPT.indexOf(`"${sheet}": {`);
  expect(start, `missing sheet ${sheet} in cut script`).toBeGreaterThan(-1);
  const cellsStart = CUT_SCRIPT.indexOf('"cells": [', start);
  const cellsEnd = CUT_SCRIPT.indexOf('],', cellsStart);
  const body = CUT_SCRIPT.slice(cellsStart + '"cells": ['.length, cellsEnd);
  return [...body.matchAll(/"([a-z_]+)"|None/g)].map((m) => m[1] ?? null);
}

describe('v1.78 parental atlas order (30 pictures, 2 square sheets)', () => {
  it('defines two 4x4 sheets with 15 keys and a watermark cell each', () => {
    const all: string[] = [];
    for (const [sheet, expected] of Object.entries(EXPECTED_SHEETS)) {
      const cells = cellsFor(sheet);
      expect(cells).toHaveLength(16);
      expect(cells[15]).toBeNull();
      expect(cells.slice(0, 15)).toEqual(expected);
      all.push(...expected);
    }
    expect(new Set(all).size).toBe(30);
  });

  it('covers every pictureKey used by difficulty 1_1 (3-4 letter words)', () => {
    const all = Object.values(EXPECTED_SHEETS).flat();
    const grade1 = new Set(
      WORD_BANK.filter((entry) => entry.word.length >= 3 && entry.word.length <= 4).map(
        (entry) => entry.pictureKey,
      ),
    );
    const painted = new Set(
      [...PICTURES_JS.slice(PICTURES_JS.indexOf('const WORD_ART')).matchAll(/'([a-z_]+)'/g)].map(
        (m) => m[1],
      ),
    );
    for (const key of grade1) {
      if (!painted.has(key)) expect(all, `${key} is still SVG at 1_1`).toContain(key);
    }
  });

  it('keeps every ordered key in the server word bank and the order document', () => {
    const bank = new Set(WORD_BANK.map((entry) => entry.pictureKey));
    for (const key of Object.values(EXPECTED_SHEETS).flat()) {
      expect(bank.has(key), `${key} missing from WORD_BANK`).toBe(true);
      expect(ORDER_DOC, `${key} missing from order doc`).toContain(key);
    }
    expect(ORDER_DOC).toContain('2048×2048');
    expect(ORDER_DOC).toContain('1:1');
    expect(ORDER_DOC).toContain('4×4');
    expect(ORDER_DOC).toContain('#FF00FF');
  });

  it('wires WORD_ART only together with the cut 96x96 PNGs', () => {
    const wordArtBody = PICTURES_JS.slice(PICTURES_JS.indexOf('const WORD_ART'));
    const painted = new Set([...wordArtBody.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]));
    for (const key of Object.values(EXPECTED_SHEETS).flat()) {
      const hasFile = fs.existsSync(`${WORDS_DIR}${key}.png`);
      expect(painted.has(key), `${key} wired without PNG`).toBe(hasFile);
    }
  });
});
