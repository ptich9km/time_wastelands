// v0.40: the paper doll sums armor layers.
//
// `armorTotals` is what the character sheet paints next to the figure; the
// server's `equipment.armorValue` (covered by v040-armor-layers.test.ts) must
// produce the same numbers, so both are pinned against the game data.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { armorTotals } from '../client/js/item-stats.js';

const ROOT = path.resolve(__dirname, '..');
const items = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'data/items.json'), 'utf8'),
).items;
const byId = new Map(items.map((item) => [item.id, item]));

describe('v0.40 paper-doll armor totals', () => {
  it('sums a coat and a vest instead of taking the best piece', () => {
    const equipped = [byId.get('drifter_coat'), byId.get('drifter_vest')];
    expect(armorTotals(equipped)).toEqual({
      head: 0,
      torso: 25,
      arms: 10,
      legs: 6,
    });
  });

  it('sums every slot of a full set', () => {
    const equipped = ['drifter_cap', 'drifter_vest', 'drifter_coat', 'drifter_trousers', 'drifter_boots']
      .map((id) => byId.get(id));
    expect(armorTotals(equipped)).toEqual({
      head: 8,
      torso: 25,
      arms: 10,
      legs: 14,
    });
  });

  it('ignores non-armor items', () => {
    const equipped = [byId.get('drifter_vest'), byId.get('rusty_pipe'), null];
    expect(armorTotals(equipped)).toEqual({ head: 0, torso: 14, arms: 4, legs: 0 });
  });
});
